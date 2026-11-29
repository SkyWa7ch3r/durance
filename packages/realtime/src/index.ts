import { Server } from "socket.io";
import {
  loadMe,
  loadSession,
  onChanged,
  participantForToken,
  projectState,
  isHost,
  type Audience,
  type Me,
  type SessionContext,
  type SessionState,
} from "@durance/api";

export type Role = Audience;

type Payload = { state: SessionState; me: Me | null };

export interface ServerToClientEvents {
  state: (payload: Payload) => void;
}
// Commands and answers go through oRPC, so clients send nothing over the socket.
export type ClientToServerEvents = Record<string, never>;

interface SocketData {
  sessionId: string;
  role: Role;
  participantId?: string;
}

const roomOf = (sessionId: string) => `session:${sessionId}`;

async function payloadFor(
  ctx: SessionContext,
  data: SocketData,
): Promise<Payload> {
  const me =
    data.role === "player" && data.participantId
      ? await loadMe(ctx, data.participantId)
      : null;
  return { state: projectState(ctx, data.role), me };
}

export function attachRealtime(
  httpServer: ConstructorParameters<typeof Server>[0],
) {
  const io = new Server<
    ClientToServerEvents,
    ServerToClientEvents,
    Record<string, never>,
    SocketData
  >(httpServer);

  io.use(async (socket, next) => {
    try {
      const { sessionId, role, token } = socket.handshake.auth as {
        sessionId?: string;
        role?: string;
        token?: string;
      };
      if (
        !sessionId ||
        (role !== "screen" && role !== "player" && role !== "host")
      ) {
        return next(new Error("Bad handshake"));
      }
      if (role === "host") {
        // Socket.IO hands over the raw Node headers, which Better Auth needs as a Headers object
        const headers = new Headers();
        for (const [name, value] of Object.entries(socket.handshake.headers)) {
          if (typeof value === "string") headers.set(name, value);
          else if (Array.isArray(value))
            for (const v of value) headers.append(name, v);
        }
        if (!(await isHost(headers))) return next(new Error("Unauthorised"));
      }
      if (role === "player") {
        const player = token ? await participantForToken(token) : null;
        if (!player || player.sessionId !== sessionId)
          return next(new Error("Unknown player"));
        socket.data.participantId = player.id;
      }
      socket.data.sessionId = sessionId;
      socket.data.role = role;
      next();
    } catch (e) {
      next(e instanceof Error ? e : new Error("Handshake failed"));
    }
  });

  // A fresh connection, including every reconnect, gets the full current state.
  io.on("connection", async (socket) => {
    try {
      await socket.join(roomOf(socket.data.sessionId));
      const ctx = await loadSession(socket.data.sessionId);
      if (ctx) socket.emit("state", await payloadFor(ctx, socket.data));
    } catch (e) {
      console.error("realtime connect failed", e);
    }
  });

  onChanged(async (sessionId) => {
    try {
      const ctx = await loadSession(sessionId);
      if (!ctx) return;
      for (const socket of await io.in(roomOf(sessionId)).fetchSockets()) {
        socket.emit("state", await payloadFor(ctx, socket.data));
      }
    } catch (e) {
      console.error("realtime push failed", e);
    }
  });

  return io;
}
