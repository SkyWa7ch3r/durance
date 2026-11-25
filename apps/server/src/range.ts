export type ByteRange = { start: number; end: number };

// "full" = send the whole file, which also covers a missing, malformed or multi-part header.
export function parseRange(
  header: string | undefined,
  size: number,
): ByteRange | "full" | "unsatisfiable" {
  if (!header) return "full";
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return "full";

  const [, from, to] = match;
  if (from === "" && to === "") return "full";

  let start: number;
  let end: number;
  if (from === "") {
    // "-500" means the last 500 bytes
    const last = Number(to);
    if (last === 0) return "unsatisfiable";
    start = Math.max(0, size - last);
    end = size - 1;
  } else {
    start = Number(from);
    end = to === "" ? size - 1 : Math.min(Number(to), size - 1);
  }

  return start >= size || start > end ? "unsatisfiable" : { start, end };
}
