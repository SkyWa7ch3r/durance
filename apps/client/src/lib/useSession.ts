import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import type { Me, SessionState } from "@durance/api";
import type {
  ClientToServerEvents,
  Role,
  ServerToClientEvents,
} from "@durance/realtime";

export function useSession(sessionId: string, role: Role, token?: string) {
  const [state, setState] = useState<SessionState | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [connected, setConnected] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const offset = useRef(0); // server clock minus this device's clock

  useEffect(() => {
    const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io({
      auth: { sessionId, role, token },
    });
    socket.on("connect", () => setConnected(true));
    socket.on("disconnect", () => setConnected(false));
    socket.on("state", (payload) => {
      offset.current = Date.parse(payload.state.now) - Date.now();
      setNow(Date.now());
      setState(payload.state);
      setMe(payload.me);
    });
    return () => {
      socket.close();
    };
  }, [sessionId, role, token]);

  const closesAt = state?.closesAt ?? null;
  useEffect(() => {
    if (!closesAt) return;
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [closesAt]);

  const secondsLeft = closesAt
    ? Math.max(
        0,
        Math.ceil((Date.parse(closesAt) - (now + offset.current)) / 1000),
      )
    : null;

  return { state, me, connected, secondsLeft };
}
