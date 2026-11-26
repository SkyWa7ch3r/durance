import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { prisma } from ".";
import { username } from "better-auth/plugins";
import { AsyncLocalStorage } from "node:async_hooks";
import { randomInt, timingSafeEqual } from "node:crypto";
import { APIError } from "better-auth/api";

// Set only while completeSetup creates the first account. Nothing else can create users.
const setupScope = new AsyncLocalStorage<true>();

export const auth = betterAuth({
  emailAndPassword: {
    enabled: true,
  },
  plugins: [username()],
  baseURL: {
    allowedHosts: (process.env.ALLOWED_HOSTS ?? "")
      .split(",")
      .map((o) => o.trim()),
  },
  user: {
    modelName: "AuthUser",
  },
  session: {
    modelName: "AuthSession",
  },
  account: {
    modelName: "AuthAccount",
  },
  verification: {
    modelName: "AuthVerification",
  },
  databaseHooks: {
    user: {
      create: {
        before: async () => {
          console.log("hook: user create", {
            inSetup: !!setupScope.getStore(),
          });
          if (!setupScope.getStore() || (await prisma.authUser.count()) > 0) {
            throw new APIError("FORBIDDEN", { message: "Sign-up is closed" });
          }
        },
      },
    },
  },
  advanced: {
    database: {
      joins: true,
    },
  },
  database: prismaAdapter(prisma, {
    provider: "sqlite",
  }),
});

// ---------- First-run setup ----------

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no look-alikes
let setupCode: string | null = null;
let wrongGuesses = 0;

function announce() {
  setupCode = Array.from(
    { length: 8 },
    () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)],
  ).join("");
  wrongGuesses = 0;
  console.log(
    `\nFirst-run setup: open /setup and enter the code ${setupCode}\n`,
  );
}

export const setupNeeded = async () => (await prisma.authUser.count()) === 0;

// Call once on boot. Prints a code if there's no host account yet.
export async function prepareSetup() {
  if (await setupNeeded()) announce();
}

export async function completeSetup(
  input: {
    code: string;
    username: string;
    password: string;
  },
  headers: Headers,
) {
  if (!(await setupNeeded())) return "done" as const;
  if (!setupCode) {
    announce();
    return "bad-code" as const;
  }

  const given = Buffer.from(input.code.trim().toUpperCase());
  const expected = Buffer.from(setupCode);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    if (++wrongGuesses >= 5) announce(); // a fresh code, so guessing never gets anywhere
    return "bad-code" as const;
  }

  await setupScope.run(true, () =>
    auth.api.signUpEmail({
      headers,
      body: {
        email: "host@quiz.local", // Better Auth needs one, and with a single host it's a placeholder
        name: input.username,
        username: input.username,
        password: input.password,
      },
    }),
  );
  setupCode = null;
  return "ok" as const;
}
