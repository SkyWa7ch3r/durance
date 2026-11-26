import { createAuthClient } from "better-auth/react";
import { usernameClient } from "better-auth/client/plugins";

export const authClient = createAuthClient({
  baseURL: window.location.origin, // same-origin, through the Vite proxy in dev
  plugins: [usernameClient()],
});
