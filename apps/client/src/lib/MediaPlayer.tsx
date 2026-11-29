import { useEffect, useRef, useState, type RefObject } from "react";
import type { PublicQuestion, SessionState } from "@durance/api";

type Media = NonNullable<PublicQuestion["media"]>;
type Playback = SessionState["playback"];

const panel =
  "h-full overflow-hidden rounded-panel border border-quiz-line bg-quiz-panel";

export function MediaPlayer({
  media,
  playback,
}: {
  media: Media | null;
  playback: Playback;
}) {
  if (!media) {
    return (
      <div className={`${panel} grid place-items-center text-quiz-muted`}>
        no media
      </div>
    );
  }
  if (media.kind === "image") {
    return media.file ? (
      <div className={panel}>
        <img
          src={`/media/${media.file}`}
          alt=""
          className="h-full w-full object-contain"
        />
      </div>
    ) : null;
  }
  if (media.kind === "youtube") {
    return media.youtubeId ? (
      <div className={panel}>
        <YouTubePlayer
          key={media.id}
          id={media.youtubeId}
          playback={playback}
        />
      </div>
    ) : null;
  }
  return media.file ? (
    <div className={panel}>
      <ElementPlayer
        key={media.id}
        kind={media.kind}
        file={media.file}
        playback={playback}
      />
    </div>
  ) : null;
}

function ElementPlayer({
  kind,
  file,
  playback,
}: {
  kind: "audio" | "video";
  file: string;
  playback: Playback;
}) {
  const element = useRef<HTMLMediaElement | null>(null);
  const seen = useRef(playback.restarts);
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    const el = element.current;
    if (!el) return;

    if (playback.restarts !== seen.current) {
      seen.current = playback.restarts;
      el.currentTime = 0;
    }

    if (playback.status === "playing") {
      if (el.ended) el.currentTime = 0;
      el.play().then(
        () => setBlocked(false),
        () => setBlocked(true), // the browser refused: show a button to click instead
      );
    } else {
      el.pause();
    }
  }, [playback.status, playback.rev, playback.restarts]);

  const setRef = (node: HTMLMediaElement | null) => {
    element.current = node;
  };
  const src = `/media/${file}`;

  return (
    <div className="relative flex h-full flex-col">
      {kind === "audio" ? (
        <>
          <Waveform element={element} file={file} />
          <audio ref={setRef} src={src} preload="auto" />
        </>
      ) : (
        <video
          ref={setRef}
          src={src}
          preload="auto"
          playsInline
          className="h-full w-full object-contain"
        />
      )}
      {blocked && (
        <button
          type="button"
          className="absolute inset-0 grid place-items-center bg-quiz-dark/80 text-4xl font-semibold"
          onClick={() =>
            void element.current?.play().then(() => setBlocked(false))
          }
        >
          Click to play
        </button>
      )}
    </div>
  );
}

// ---------- the waveform ----------

const PEAK_COUNT = 600;
const MAX_DECODE_BYTES = 25 * 1024 * 1024; // bigger files skip the waveform and show a progress line

type Peaks = { values: Float32Array; duration: number };

const cache = new Map<string, Promise<Peaks | null>>();
const peaksFor = (file: string) => {
  let peaks = cache.get(file);
  if (!peaks) {
    peaks = loadPeaks(file);
    cache.set(file, peaks);
  }
  return peaks;
};

async function loadPeaks(file: string): Promise<Peaks | null> {
  try {
    const res = await fetch(`/media/${file}`);
    if (
      !res.ok ||
      Number(res.headers.get("content-length") ?? 0) > MAX_DECODE_BYTES
    )
      return null;

    const buffer = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(
      await res.arrayBuffer(),
    );
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) =>
      buffer.getChannelData(c),
    );
    const per = Math.max(1, Math.floor(buffer.length / PEAK_COUNT));
    const values = new Float32Array(PEAK_COUNT);

    for (let i = 0; i < PEAK_COUNT; i++) {
      const start = i * per;
      const end = Math.min(buffer.length, start + per);
      const step = Math.max(1, Math.floor((end - start) / 400)); // a sample of each slice is enough
      let sum = 0;
      let seen = 0;
      for (const data of channels) {
        for (let j = start; j < end; j += step) {
          sum += data[j] * data[j];
          seen++;
        }
      }
      values[i] = seen > 0 ? Math.sqrt(sum / seen) : 0; // how loud the slice is, not its single highest sample
    }

    // Scale so the loud passages reach the top and the quiet ones stay short
    const sorted = [...values].sort((a, b) => a - b);
    const reference = sorted[Math.floor(sorted.length * 0.97)] || 1;
    for (let i = 0; i < PEAK_COUNT; i++)
      values[i] = Math.min(1, values[i] / reference);

    return { values, duration: buffer.duration };
  } catch {
    return null;
  }
}

const fmt = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

function Waveform({
  element,
  file,
}: {
  element: RefObject<HTMLMediaElement | null>;
  file: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [peaks, setPeaks] = useState<Peaks | null | undefined>(undefined); // undefined = still decoding
  const [elapsed, setElapsed] = useState(0);
  const [total, setTotal] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    let live = true;
    void peaksFor(file).then((p) => live && setPeaks(p));
    return () => {
      live = false;
    };
  }, [file]);

  // The round button mirrors what the clip is really doing, which the host controls
  useEffect(() => {
    const media = element.current;
    if (!media) return;
    const sync = () => setPlaying(!media.paused && !media.ended);
    const events = ["play", "pause", "ended"] as const;
    for (const e of events) media.addEventListener(e, sync);
    sync();
    return () => {
      for (const e of events) media.removeEventListener(e, sync);
    };
  }, [element]);

  useEffect(() => {
    const media = element.current;
    const surface = canvas.current;
    const paint = surface?.getContext("2d");
    if (!media || !surface || !paint) return;

    const shown = { elapsed: -1, total: -1 };
    let frame = 0;

    const draw = () => {
      const scale = window.devicePixelRatio || 1;
      const w = Math.round(surface.clientWidth * scale);
      const h = Math.round(surface.clientHeight * scale);
      if (surface.width !== w || surface.height !== h) {
        surface.width = w;
        surface.height = h;
      }

      const length =
        peaks?.duration ??
        (Number.isFinite(media.duration) ? media.duration : 0);
      const progress = length > 0 ? Math.min(1, media.currentTime / length) : 0;

      const second = Math.floor(media.currentTime);
      if (second !== shown.elapsed) {
        shown.elapsed = second;
        setElapsed(second);
      }
      if (length !== shown.total) {
        shown.total = length;
        setTotal(length);
      }

      paint.clearRect(0, 0, w, h);

      if (peaks === null) {
        // Too big or undecodable: a plain progress line
        paint.fillStyle = "rgba(255,255,255,0.35)";
        paint.fillRect(0, h / 2 - 3 * scale, w, 6 * scale);
        paint.fillStyle = "#8fd0ea";
        paint.fillRect(0, h / 2 - 3 * scale, w * progress, 6 * scale);
      } else {
        // 10px bars with 4px gaps, spread over the full width, square-ended and mirrored on a centre line
        const bar = 10 * scale;
        const gap = 4 * scale;
        const n = Math.max(24, Math.floor((w + gap) / (bar + gap)));
        const pitch = (w + gap) / n;
        const barWidth = pitch - gap;

        for (let i = 0; i < n; i++) {
          let level = 0; // still decoding: a flat row of short ticks
          if (peaks) {
            const from = Math.floor((i * peaks.values.length) / n);
            const to = Math.max(
              from + 1,
              Math.floor(((i + 1) * peaks.values.length) / n),
            );
            let sum = 0;
            for (let j = from; j < to; j++) sum += peaks.values[j] ** 2;
            level = Math.sqrt(sum / (to - from)) ** 1.3; // extra contrast between loud and quiet
          }

          const height = Math.max(3 * scale, h * level);
          paint.fillStyle =
            (i + 0.5) / n <= progress ? "#8fd0ea" : "rgba(255,255,255,0.35)";
          paint.fillRect(i * pitch, (h - height) / 2, barWidth, height);
        }
      }

      frame = requestAnimationFrame(draw);
    };
    draw();

    return () => cancelAnimationFrame(frame);
  }, [element, peaks]);

  return (
    <div className="flex min-h-0 flex-1 items-center gap-10 px-11">
      <div className="grid aspect-square h-1/2 min-h-12 shrink-0 place-items-center rounded-full bg-quiz-blue">
        <svg
          viewBox="0 0 24 24"
          className="size-[43%]"
          fill="#ffffff"
          aria-hidden="true"
        >
          {playing ? (
            <path d="M7 5h4v14H7zM13 5h4v14h-4z" />
          ) : (
            <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" />
          )}
        </svg>
      </div>
      <canvas
        ref={canvas}
        role="img"
        aria-label="Audio waveform"
        className="h-5/6 min-w-0 flex-1"
      />
      <div className="flex w-37.5 shrink-0 flex-col gap-1.5 tabular-nums">
        <div className="text-[44px] leading-none font-bold">{fmt(elapsed)}</div>
        {total > 0 && (
          <div className="text-2xl leading-none text-quiz-muted">
            of {fmt(total)}
          </div>
        )}
      </div>
    </div>
  );
}

function YouTubePlayer({ id, playback }: { id: string; playback: Playback }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const seen = useRef(playback.restarts);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!ready) return;
    const send = (func: string, args: unknown[] = []) =>
      frame.current?.contentWindow?.postMessage(
        JSON.stringify({ event: "command", func, args }),
        "https://www.youtube-nocookie.com",
      );

    if (playback.restarts !== seen.current) {
      seen.current = playback.restarts;
      send("seekTo", [0, true]);
    }
    send(playback.status === "playing" ? "playVideo" : "pauseVideo");
  }, [ready, playback.status, playback.rev, playback.restarts]);

  const origin = encodeURIComponent(window.location.origin);

  return (
    <iframe
      ref={frame}
      className="h-full w-full"
      src={`https://www.youtube-nocookie.com/embed/${id}?enablejsapi=1&rel=0&playsinline=1&origin=${origin}`}
      title="YouTube video"
      allow="autoplay; encrypted-media; fullscreen"
      allowFullScreen
      // the player needs a moment after loading before it listens for commands
      onLoad={() => setTimeout(() => setReady(true), 800)}
    />
  );
}
