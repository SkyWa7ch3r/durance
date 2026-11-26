import { useState, type SubmitEvent } from "react";

export function NameEditor({
  current,
  save,
  label = "Change name",
}: {
  current: string;
  save: (name: string) => Promise<unknown>;
  label?: string;
}) {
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
        className="text-sm underline"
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
    <form onSubmit={onSubmit} className="flex flex-wrap items-center gap-2">
      <input
        className="rounded border px-2 py-1"
        value={name}
        maxLength={40}
        autoFocus
        onChange={(e) => setName(e.target.value)}
      />
      <button
        type="submit"
        className="rounded border px-2 py-1 text-sm"
        disabled={busy || !name.trim() || name.trim() === current}
      >
        Save
      </button>
      <button
        type="button"
        className="text-sm underline"
        onClick={() => setEditing(false)}
      >
        Cancel
      </button>
      {error && <span className="text-sm text-red-600">{error}</span>}
    </form>
  );
}
