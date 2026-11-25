import { join } from "node:path";
import { extensionForMime } from "./types";

export const mediaDir = () => process.env.MEDIA_DIR ?? "./data/media";
export const pathFor = (file: string) => join(mediaDir(), file);

// Files are named by content hash plus extension, so a URL never points at different bytes.
export function fileNameOf(m: { hash: string | null; mime: string | null }) {
  const ext = m.mime ? extensionForMime(m.mime) : null;
  return m.hash && ext ? `${m.hash}.${ext}` : null;
}
