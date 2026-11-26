import { useState, type SubmitEvent } from "react";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { api } from "../lib/orpc";

export const Route = createFileRoute("/setup")({
  beforeLoad: async () => {
    if (!(await api.setup.status()).needed) throw redirect({ to: "/login" });
  },
  component: Setup,
});

function Setup() {
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== confirm) {
      setError("The passwords don't match");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await api.setup.create({ code, username, password });
      await navigate({ to: "/login" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-bold">Create the host account</h1>
      <p className="text-sm text-neutral-500">
        The setup code is printed in the server's terminal.
      </p>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          Setup code
          <input
            className="rounded border px-3 py-2 uppercase"
            value={code}
            autoComplete="off"
            onChange={(e) => setCode(e.target.value)}
          />
        </label>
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
          Password (8 characters or more)
          <input
            type="password"
            className="rounded border px-3 py-2"
            value={password}
            autoComplete="new-password"
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1">
          Repeat the password
          <input
            type="password"
            className="rounded border px-3 py-2"
            value={confirm}
            autoComplete="new-password"
            onChange={(e) => setConfirm(e.target.value)}
          />
        </label>
        {error && <p className="text-red-600">{error}</p>}
        <button
          type="submit"
          className="rounded border px-3 py-2"
          disabled={
            busy ||
            !code.trim() ||
            username.trim().length < 3 ||
            password.length < 8
          }
        >
          Create account
        </button>
      </form>
    </main>
  );
}
