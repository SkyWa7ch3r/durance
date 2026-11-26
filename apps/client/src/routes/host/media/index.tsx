import { useRef, useState, type SubmitEvent } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { api } from "../../../lib/orpc";

export const Route = createFileRoute("/host/media/")({
  loader: () => api.media.readMany(),
  component: Media,
});

type Item = Awaited<ReturnType<typeof api.media.readMany>>[number];

const KIND_LABEL: Record<Item["kind"], string> = {
  audio: "Audio",
  video: "Video",
  image: "Image",
  youtube: "YouTube link",
};

const megabytes = (n: number | null) =>
  n === null ? "" : ` · ${(n / 1024 / 1024).toFixed(1)} MB`;

// A fixed pattern per file, so each audio row looks different. Decorative, not the real waveform.
function bars(seed: string, n = 40) {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return Array.from({ length: n }, () => {
    h = (h * 1664525 + 1013904223) >>> 0;
    return 12 + (h % 32);
  });
}

function Media() {
  const items = Route.useLoaderData();
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState("");
  const [over, setOver] = useState(false);
  const [uploading, setUploading] = useState<{
    name: string;
    index: number;
    total: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function upload(files: File[]) {
    if (files.length === 0 || uploading) return;
    setError(null);
    const failed: string[] = [];
    for (const [i, file] of files.entries()) {
      setUploading({ name: file.name, index: i + 1, total: files.length });
      try {
        await api.media.upload({ file });
      } catch (e) {
        failed.push(
          `${file.name}: ${e instanceof Error ? e.message : "failed"}`,
        );
      }
    }
    setUploading(null);
    if (fileInput.current) fileInput.current.value = "";
    if (failed.length > 0) setError(failed.join(" · "));
    await router.invalidate();
  }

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

  function onAddLink(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    return run(async () => {
      await api.media.addYoutube({ url: link });
      setLink("");
    });
  }

  return (
    <section className="flex flex-col gap-7">
      <div className="flex flex-col gap-2">
        <h1 className="text-[40px] font-extrabold tracking-tight">Media</h1>
        <p className="text-lg text-quiz-muted">
          Upload audio, video and images, or add a YouTube link. Questions pick
          from this library.
        </p>
      </div>

      <div className="flex items-stretch gap-6">
        <section
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            void upload([...e.dataTransfer.files]);
          }}
          className={`flex min-w-0 flex-[1.4_1_520px] flex-col items-center justify-center gap-3.5 rounded-card border-2 border-dashed border-quiz-sky p-7 text-center transition-colors ${
            over ? "bg-quiz-sky/20" : "bg-quiz-sky/8"
          }`}
        >
          <svg
            viewBox="0 0 24 24"
            className="size-12 text-quiz-sky"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 16V4M7 9l5-5 5 5M4 20h16" />
          </svg>
          <div className="text-[22px] font-bold">Drop files here to upload</div>
          <div className="text-base text-quiz-muted">
            Audio, video and images. Uploading the same file again keeps one
            copy.
          </div>
          <input
            ref={fileInput}
            type="file"
            multiple
            accept="audio/*,.opus,video/*,image/*"
            className="hidden"
            onChange={(e) => void upload([...(e.target.files ?? [])])}
          />
          <button
            type="button"
            className="btn btn-primary"
            disabled={!!uploading}
            onClick={() => fileInput.current?.click()}
          >
            Choose files
          </button>
          {uploading && (
            <div className="flex w-full flex-col gap-2" role="status">
              <div className="flex justify-between gap-4 text-[15px]">
                <span className="min-w-0 truncate font-semibold">
                  {uploading.name}
                </span>
                <span className="shrink-0 text-quiz-muted">
                  Uploading {uploading.index} of {uploading.total}
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-white/14">
                <div
                  className="h-2.5 animate-pulse rounded-full bg-quiz-sky"
                  style={{
                    width: `${Math.round(((uploading.index - 0.5) / uploading.total) * 100)}%`,
                  }}
                />
              </div>
            </div>
          )}
        </section>

        <form
          onSubmit={onAddLink}
          className="card flex min-w-0 flex-[1_1_360px] flex-col justify-center gap-4 p-7"
        >
          <h2 className="text-[22px] font-bold">Add a YouTube link</h2>
          <div className="flex w-full flex-col gap-2">
            <label htmlFor="yt" className="text-[15px] font-semibold">
              Link
            </label>
            <input
              id="yt"
              className="field"
              placeholder="https://www.youtube.com/watch?v=…"
              value={link}
              onChange={(e) => setLink(e.target.value)}
            />
            <div className="text-[15px] text-quiz-muted">
              watch and youtu.be links both work.
            </div>
            <div>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={busy || !link.trim()}
              >
                Add link
              </button>
            </div>
          </div>
        </form>
      </div>

      {error && (
        <p role="alert" className="text-red-300">
          {error}
        </p>
      )}

      <section className="card overflow-hidden p-0">
        <div className="flex items-center justify-between px-6 py-5">
          <h2 className="text-[22px] font-bold">Library</h2>
          <span className="text-[15px] text-quiz-muted">
            {items.length} {items.length === 1 ? "item" : "items"}
          </span>
        </div>
        {items.length === 0 ? (
          <p className="px-6 pb-6 text-quiz-muted">Nothing uploaded yet.</p>
        ) : (
          <ul className="flex flex-col">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex min-h-26 items-center gap-6 border-t border-quiz-line px-6 py-4"
              >
                <Thumb item={item} />
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="truncate text-/[19px] text-[19px] font-bold">
                    {item.filename}
                  </div>
                  <div className="text-[15px] text-quiz-muted">
                    {KIND_LABEL[item.kind]}
                    {megabytes(item.size)}
                  </div>
                  <div className="text-[15px] text-quiz-muted">
                    {item.usedBy === 0
                      ? "Not used yet"
                      : `Used by ${item.usedBy} ${item.usedBy === 1 ? "question" : "questions"}`}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-outline"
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
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}

// ---------- the thumbnail ----------

function Thumb({ item }: { item: Item }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const src = item.file ? `/media/${item.file}` : undefined;

  const box =
    "flex h-18 w-[280px] shrink-0 items-center gap-3 overflow-hidden rounded-control border border-quiz-line bg-quiz-dark px-3";
  const circle =
    "grid size-9 shrink-0 place-items-center rounded-full bg-quiz-blue";
  const play = (
    <svg
      viewBox="0 0 24 24"
      className="size-4"
      fill="#ffffff"
      aria-hidden="true"
    >
      <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" />
    </svg>
  );
  const pause = (
    <svg
      viewBox="0 0 24 24"
      className="size-4"
      fill="#ffffff"
      aria-hidden="true"
    >
      <path d="M7 5h4v14H7zM13 5h4v14h-4z" />
    </svg>
  );

  if (item.kind === "audio" && src) {
    const heights = bars(item.id);
    return (
      <div className={box}>
        <button
          type="button"
          aria-label={
            playing ? `Pause ${item.filename}` : `Play ${item.filename}`
          }
          className={circle}
          onClick={() => {
            const el = audio.current;
            if (!el) return;
            if (el.paused) void el.play();
            else el.pause();
          }}
        >
          {playing ? pause : play}
        </button>
        <div
          className="flex h-12 flex-1 items-center gap-0.5"
          aria-hidden="true"
        >
          {heights.map((h, i) => (
            <div
              key={i}
              className={`flex-1 rounded-sm ${i < 15 ? "bg-quiz-sky" : "bg-white/35"}`}
              style={{ height: h }}
            />
          ))}
        </div>
        <audio
          ref={audio}
          src={src}
          preload="none"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
        />
      </div>
    );
  }

  if (item.kind === "video" && src) {
    return (
      <div className={box}>
        <a
          href={src}
          target="_blank"
          rel="noreferrer"
          aria-label={`Open ${item.filename}`}
          className={circle}
        >
          {play}
        </a>
        <video
          src={`${src}#t=0.1`}
          preload="metadata"
          muted
          className="h-12 min-w-0 flex-1 rounded-lg object-cover"
        />
      </div>
    );
  }

  if (item.kind === "image" && src) {
    return (
      <div className={box}>
        <img src={src} alt="" className="h-14 w-full rounded-lg object-cover" />
      </div>
    );
  }

  return (
    <div className={box}>
      <span className={circle}>{play}</span>
      <span className="min-w-0 flex-1 truncate text-[15px] text-quiz-muted">
        youtu.be/{item.youtubeId}
      </span>
    </div>
  );
}
