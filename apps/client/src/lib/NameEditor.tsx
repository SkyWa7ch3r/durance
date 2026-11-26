import { useState, type SubmitEvent } from "react";

export function NameEditor({
  current,
  save,
  label = "Change name",
  variant = "host",
}: {
  current: string;
  save: (name: string) => Promise<unknown>;
  label?: string;
  variant?: "host" | "phone";
}) {
  const phone = variant === "phone";
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await save(name.trim());
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  if (!editing) {
    return (
      <button
        type="button"
        className={
          phone
            ? "flex min-h-11 items-center text-base font-semibold text-quiz-sky"
            : "text-sm underline"
        }
        onClick={() => {
          setName(current);
          setError(null);
          setEditing(true);
        }}
      >
        {label}
      </button>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      className={`flex flex-wrap items-center gap-2 ${phone ? "justify-center" : ""}`}
    >
      <input
        className={
          phone
            ? "h-12 w-52 rounded-xl border-2 border-white/35 bg-quiz-panel px-4 text-lg text-white focus:border-quiz-sky"
            : "rounded border px-2 py-1"
        }
        value={name}
        maxLength={40}
        autoFocus
        onChange={(e) => setName(e.target.value)}
      />
      <button
        type="submit"
        className={
          phone
            ? "h-12 rounded-xl bg-quiz-blue px-5 font-semibold text-white disabled:bg-white/12 disabled:text-quiz-muted"
            : "rounded border px-2 py-1 text-sm"
        }
        disabled={busy || !name.trim() || name.trim() === current}
      >
        Save
      </button>
      <button
        type="button"
        className={
          phone
            ? "min-h-11 px-2 font-semibold text-quiz-muted"
            : "text-sm underline"
        }
        onClick={() => setEditing(false)}
      >
        Cancel
      </button>
      {error && (
        <span
          className={`w-full text-sm ${phone ? "text-red-300" : "text-red-600"}`}
        >
          {error}
        </span>
      )}
    </form>
  );
}
