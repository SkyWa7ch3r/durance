export type MediaKind = "audio" | "video" | "image" | "youtube";

export function mediaKind(m: {
  mime: string | null;
  youtubeId: string | null;
}): MediaKind {
  if (m.youtubeId) return "youtube";
  if (m.mime?.startsWith("audio/")) return "audio";
  if (m.mime?.startsWith("image/")) return "image";
  return "video";
}

const ID = /^[A-Za-z0-9_-]{11}$/;

// Accepts watch, youtu.be, embed, shorts and live links, or a bare 11-character id.
export function youtubeIdFrom(input: string): string | null {
  const text = input.trim();
  if (ID.test(text)) return text;

  let url: URL;
  try {
    url = new URL(text.includes("://") ? text : `https://${text}`);
  } catch {
    return null;
  }

  const host = url.hostname.replace(/^(www|m|music)\./, "");
  let candidate: string | null = null;

  if (host === "youtu.be") {
    candidate = url.pathname.split("/")[1] ?? null;
  } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (url.pathname === "/watch") {
      candidate = url.searchParams.get("v");
    } else {
      const [, section, id] = url.pathname.split("/");
      if (["embed", "shorts", "live", "v"].includes(section ?? ""))
        candidate = id ?? null;
    }
  }

  return candidate && ID.test(candidate) ? candidate : null;
}
