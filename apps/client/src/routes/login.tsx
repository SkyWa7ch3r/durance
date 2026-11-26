import { useState, type SubmitEvent } from "react";
import { createFileRoute, useRouter, redirect } from "@tanstack/react-router";
import { authClient } from "../lib/auth";
import { api } from "../lib/orpc";

export const Route = createFileRoute("/login")({
  // Only accept a path on this site, so a crafted link can't send you somewhere else after login
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => ({
    redirect:
      typeof search.redirect === "string" &&
      search.redirect.startsWith("/") &&
      !search.redirect.startsWith("//")
        ? search.redirect
        : undefined,
  }),
  component: Login,
  beforeLoad: async () => {
    if ((await api.setup.status()).needed) throw redirect({ to: "/setup" });
  },
});

function Login() {
  const { redirect } = Route.useSearch();
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const { error } = await authClient.signIn.username({
        username,
        password,
      });
      if (error) {
        setError(error.message ?? "Sign-in failed");
        return;
      }
      router.history.push(redirect ?? "/host");
    } catch {
      setError("Couldn't reach the server");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-bold">Host sign-in</h1>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          Username
          <input
            className="rounded border px-3 py-2"
            value={username}
            autoComplete="username"
            onChange={(e) => setUsername(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1">
          Password
          <input
            type="password"
            className="rounded border px-3 py-2"
            value={password}
            autoComplete="current-password"
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && <p className="text-red-600">{error}</p>}
        <button
          type="submit"
          className="rounded border px-3 py-2"
          disabled={busy || !username.trim() || !password}
        >
          Sign in
        </button>
      </form>
    </main>
  );
}
