// login.tsx
import { useState, type SubmitEvent } from "react";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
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
  beforeLoad: async () => {
    if ((await api.setup.status()).needed) throw redirect({ to: "/setup" });
  },
  component: Login,
});

function Login() {
  const { redirect: back } = Route.useSearch();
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
      router.history.push(back ?? "/host");
    } catch {
      setError("Couldn't reach the server");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <form
        onSubmit={onSubmit}
        className="card flex w-full max-w-sm flex-col gap-5 p-8"
      >
        <div className="flex flex-col gap-2">
          <div className="text-[13px] font-bold tracking-[0.08em] text-quiz-sky uppercase">
            Quiz host
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight">Sign in</h1>
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="username" className="text-[15px] font-semibold">
            Username
          </label>
          <input
            id="username"
            className="field"
            value={username}
            autoComplete="username"
            onChange={(e) => setUsername(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="password" className="text-[15px] font-semibold">
            Password
          </label>
          <input
            id="password"
            type="password"
            className="field"
            value={password}
            autoComplete="current-password"
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {error && (
          <p role="alert" className="text-red-300">
            {error}
          </p>
        )}
        <button
          type="submit"
          className="btn btn-primary h-14 text-lg"
          disabled={busy || !username.trim() || !password}
        >
          Sign in
        </button>
      </form>
    </main>
  );
}
