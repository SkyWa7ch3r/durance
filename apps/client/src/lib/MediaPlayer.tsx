import { useEffect, useRef, useState, type RefObject } from "react";
import type { PublicQuestion, SessionState } from "@quiz/api";

type Media = NonNullable<PublicQuestion["media"]>;
type Playback = SessionState["playback"];

// One audio context for the whole page: browsers cap how many can exist, and a single one
// sidesteps creating a second source from the same element when React re-runs effects.
let shared: AudioContext | null = null;
const analysers = new WeakMap<HTMLMediaElement, AnalyserNode>();

function analyserFor(element: HTMLMediaElement) {
  shared ??= new AudioContext();
  let analyser = analysers.get(element);
  if (!analyser) {
    analyser = shared.createAnalyser();
    analyser.fftSize = 256;
    shared.createMediaElementSource(element).connect(analyser);
    analyser.connect(shared.destination);
    analysers.set(element, analyser);
  }
  return { context: shared, analyser };
}

// Call from a real click or key press. Audio routed through the context stays silent until then.
export function unlockAudio() {
  shared ??= new AudioContext();
  void shared.resume();
}

export function MediaPlayer({
  media,
  playback,
}: {
  media: Media | null;
  playback: Playback;
}) {
  if (!media) {
    return (
      <div className="grid h-full place-items-center text-neutral-500">
        no media
      </div>
    );
  }
  if (media.kind === "image") {
    return media.file ? (
      <img
        src={`/media/${media.file}`}
        alt=""
        className="h-full w-full object-contain"
      />
    ) : null;
  }
  if (media.kind === "youtube") {
    return media.youtubeId ? (
      <YouTubePlayer key={media.id} id={media.youtubeId} playback={playback} />
    ) : null;
  }
  return media.file ? (
    <ElementPlayer
      key={media.id}
      kind={media.kind}
      file={media.file}
      playback={playback}
    />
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
      if (kind === "audio") void analyserFor(el).context.resume();
      el.play().then(
        () => setBlocked(false),
        () => setBlocked(true), // the browser refused: show a button to click instead
      );
    } else {
      el.pause();
    }
  }, [playback.status, playback.rev, playback.restarts, kind]);

  const setRef = (node: HTMLMediaElement | null) => {
    element.current = node;
  };
  const src = `/media/${file}`;

  return (
    <div className="relative flex h-full flex-col">
      {kind === "audio" ? (
        <>
          <Histogram element={element} />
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
          className="absolute inset-0 grid place-items-center bg-white/80 text-2xl"
          onClick={() => {
            const el = element.current;
            if (!el) return;
            if (kind === "audio") unlockAudio();
            void el.play().then(() => setBlocked(false));
          }}
        >
          Click to play
        </button>
      )}
    </div>
  );
}

function Histogram({
  element,
}: {
  element: RefObject<HTMLMediaElement | null>;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const media = element.current;
    const surface = canvas.current;
    if (!media || !surface) return;

    const { analyser } = analyserFor(media);
    const bins = new Uint8Array(analyser.frequencyBinCount);
    const used = Math.floor(bins.length * 0.65); // the top end is mostly empty
    const paint = surface.getContext("2d");
    const colour = getComputedStyle(surface).color;
    let frame = 0;

    const draw = () => {
      const scale = window.devicePixelRatio || 1;
      const w = Math.round(surface.clientWidth * scale);
      const h = Math.round(surface.clientHeight * scale);
      if (surface.width !== w || surface.height !== h) {
        surface.width = w;
        surface.height = h;
      }

      analyser.getByteFrequencyData(bins);
      if (paint) {
        paint.clearRect(0, 0, w, h);
        paint.fillStyle = colour;
        const slot = w / used;
        for (let i = 0; i < used; i++) {
          const barHeight = Math.max(2 * scale, (bins[i] / 255) * h);
          paint.fillRect(
            i * slot + scale,
            h - barHeight,
            Math.max(1, slot - 2 * scale),
            barHeight,
          );
        }
      }
      frame = requestAnimationFrame(draw);
    };
    draw();

    return () => cancelAnimationFrame(frame);
  }, [element]);

  return (
    <canvas ref={canvas} className="min-h-0 w-full flex-1 text-neutral-700" />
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
