// setup.tsx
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
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== confirmation) {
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

  const input = (
    id: string,
    label: string,
    value: string,
    set: (v: string) => void,
    extra = {},
  ) => (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-[15px] font-semibold">
        {label}
      </label>
      <input
        id={id}
        className="field"
        value={value}
        onChange={(e) => set(e.target.value)}
        {...extra}
      />
    </div>
  );

  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <form
        onSubmit={onSubmit}
        className="card flex w-full max-w-sm flex-col gap-5 p-8"
      >
        <div className="flex flex-col gap-2">
          <div className="text-[13px] font-bold tracking-[0.08em] text-quiz-sky uppercase">
            First run
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight">
            Create the host account
          </h1>
          <p className="text-sm text-quiz-muted">
            The setup code is printed in the server's terminal.
          </p>
        </div>
        {input("code", "Setup code", code, setCode, { autoComplete: "off" })}
        {input("username", "Username", username, setUsername, {
          autoComplete: "username",
        })}
        {input(
          "password",
          "Password (8 characters or more)",
          password,
          setPassword,
          {
            type: "password",
            autoComplete: "new-password",
          },
        )}
        {input(
          "confirmation",
          "Repeat the password",
          confirmation,
          setConfirmation,
          {
            type: "password",
            autoComplete: "new-password",
          },
        )}
        {error && (
          <p role="alert" className="text-red-300">
            {error}
          </p>
        )}
        <button
          type="submit"
          className="btn btn-primary h-14 text-lg"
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
