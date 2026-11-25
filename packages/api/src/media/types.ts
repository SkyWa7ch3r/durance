// extension → mime type: the single list of formats the app accepts
export const MEDIA_TYPES = {
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  wav: "audio/wav",
  ogg: "audio/ogg",
  weba: "audio/webm",
  flac: "audio/flac",
  opus: "audio/ogg; codecs=opus",
  mp4: "video/mp4",
  webm: "video/webm",
  ogv: "video/ogg",
  mov: "video/quicktime",
  jpg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
} as const;

export type MediaExtension = keyof typeof MEDIA_TYPES;

export const isMediaExtension = (s: string): s is MediaExtension =>
  Object.hasOwn(MEDIA_TYPES, s);

// Alternative spellings of an extension we already list
const ALIASES = new Map([["jpeg", "jpg"]]);

export function extensionOf(filename: string) {
  const dot = filename.lastIndexOf(".");
  if (dot === -1) return null;
  const ext = filename.slice(dot + 1).toLowerCase();
  return ALIASES.get(ext) ?? ext;
}

export const extensionForMime = (mime: string) =>
  (Object.keys(MEDIA_TYPES) as MediaExtension[]).find(
    (e) => MEDIA_TYPES[e] === mime,
  ) ?? null;
