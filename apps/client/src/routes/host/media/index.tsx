import { useRef, useState, type SubmitEvent } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { api } from "../../../lib/orpc";

export const Route = createFileRoute("/host/media/")({
  loader: () => api.media.readMany(),
  component: Media,
});

const megabytes = (n: number | null) =>
  n === null ? "" : `${(n / 1024 / 1024).toFixed(1)} MB`;

function Media() {
  const items = Route.useLoaderData();
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>) {
    setError(null);
    setBusy(true);
    try {
      await action();
      await router.invalidate();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  function onUpload(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = fileInput.current?.files?.[0];
    if (!file) return;
    return run(async () => {
      await api.media.upload({ file });
      if (fileInput.current) fileInput.current.value = "";
    });
  }

  function onAddLink(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    return run(async () => {
      await api.media.addYoutube({ url: link });
      setLink("");
    });
  }

  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">Media</h1>

      <div className="flex flex-wrap items-end gap-6">
        <form onSubmit={onUpload} className="flex items-end gap-2">
          <label className="flex flex-col gap-1">
            Upload audio or video
            <input
              ref={fileInput}
              type="file"
              accept="audio/*,.opus,video/*,image/*"
              className="rounded border px-3 py-2"
            />
          </label>
          <button
            type="submit"
            className="rounded border px-3 py-2"
            disabled={busy}
          >
            {busy ? "Working…" : "Upload"}
          </button>
        </form>

        <form onSubmit={onAddLink} className="flex items-end gap-2">
          <label className="flex flex-col gap-1">
            Or add a YouTube link
            <input
              className="w-80 rounded border px-3 py-2"
              placeholder="https://www.youtube.com/watch?v=…"
              value={link}
              onChange={(e) => setLink(e.target.value)}
            />
          </label>
          <button
            type="submit"
            className="rounded border px-3 py-2"
            disabled={busy || !link.trim()}
          >
            Add
          </button>
        </form>
      </div>

      {error && <p className="text-red-600">{error}</p>}
      {items.length === 0 && (
        <p className="text-neutral-500">Nothing uploaded yet.</p>
      )}

      <ul className="flex flex-col gap-6">
        {items.map((item) => (
          <li key={item.id} className="flex flex-col gap-2">
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="font-semibold">{item.filename}</span>
              <span className="text-sm text-neutral-500">
                {item.kind} {megabytes(item.size)} · used by {item.usedBy}{" "}
                {item.usedBy === 1 ? "question" : "questions"}
              </span>
              <button
                type="button"
                className="text-sm underline"
                disabled={busy}
                onClick={() =>
                  confirm(`Delete "${item.filename}"?`) &&
                  run(async () => {
                    await api.media.delete({ id: item.id });
                  })
                }
              >
                Delete
              </button>
            </div>

            {item.kind === "audio" && item.file && (
              <audio
                controls
                preload="metadata"
                src={`/media/${item.file}`}
                className="w-full max-w-md"
              />
            )}
            {item.kind === "video" && item.file && (
              <video
                controls
                preload="metadata"
                src={`/media/${item.file}`}
                className="w-full max-w-md"
              />
            )}
            {item.kind === "youtube" && (
              <iframe
                className="aspect-video w-full max-w-md"
                src={`https://www.youtube-nocookie.com/embed/${item.youtubeId}`}
                title={item.filename}
                allowFullScreen
              />
            )}
            {item.kind === "image" && item.file && (
              <img
                src={`/media/${item.file}`}
                alt={item.filename}
                className="max-h-64 max-w-md object-contain"
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
