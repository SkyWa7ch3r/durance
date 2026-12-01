import { useEffect, useRef, useState, type ReactNode } from "react";
import type { LayoutNode, Widget } from "@durance/db/customSchemas";

export function LayoutView({
  node,
  renderWidget,
  bare,
  gap = "",
}: {
  node: LayoutNode;
  renderWidget: (widget: Widget) => ReactNode;
  bare?: boolean; // no border or padding, for the projector
  gap?: string; // a Tailwind gap class between boxes
}) {
  if (node.type === "widget") {
    return (
      <div
        className={
          bare
            ? "h-full min-h-0 min-w-0"
            : "h-full min-h-0 min-w-0 overflow-auto border p-3"
        }
      >
        {renderWidget(node.widget)}
      </div>
    );
  }

  return (
    <div
      className={`flex h-full ${node.direction === "row" ? "flex-row" : "flex-col"} ${gap}`}
    >
      {node.children.map((child, i) => (
        <div
          key={i}
          className="min-h-0 min-w-0"
          style={{ flexBasis: `${child.size}%` }}
        >
          <LayoutView
            node={child.node}
            renderWidget={renderWidget}
            bare={bare}
            gap={gap}
          />
        </div>
      ))}
    </div>
  );
}

// A two-option choice whose options are True and False gets two big letterless tiles
export function isTrueFalse(options: { text: string }[]) {
  if (options.length !== 2) return false;
  const [a, b] = options.map((o) => o.text.trim().toLowerCase()).sort();
  return a === "false" && b === "true";
}

export function AnswerGrid({
  options,
  columns,
  correctIds,
  selectedIds,
  onPick,
  counts,
  compact,
}: {
  options: { id: string; text: string }[];
  columns: number;
  correctIds?: string[] | null; // set during the reveal
  selectedIds?: string[]; // what this player picked
  onPick?: (id: string) => void; // present while answers are open
  counts?: Record<string, number>; // how many players picked each option, at the reveal
  compact?: boolean; // phone tiles: 56 to 96px high, with the design's smaller type
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false); // phone only: some tiles are below the fold

  useEffect(() => {
    const el = scroller.current;
    if (!el || !compact) return;
    const check = () =>
      setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 4);
    check();
    el.addEventListener("scroll", check, { passive: true });
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => {
      el.removeEventListener("scroll", check);
      observer.disconnect();
    };
  }, [compact, options.length]);

  const count = options.length;
  if (count === 0) return null;

  const trueFalse = isTrueFalse(options);
  const stretch = !compact || trueFalse; // everything else fills the box
  const cols = Math.min(columns, count);
  const rows = Math.ceil(count / cols);
  const lastSpan = cols - ((count - 1) % cols); // the last tile fills a short final row
  const vertical = cols >= 4 && !trueFalse && !compact; // four across: letter on top, text underneath

  const revealed = !!correctIds;
  const answered = !!selectedIds && selectedIds.length > 0;
  const closed = !onPick && answered && !revealed; // answers are locked in

  return (
    <div className="@container relative h-full min-h-0">
      <div
        ref={scroller}
        className={`grid gap-3 ${
          stretch
            ? "h-full @min-[640px]:gap-5"
            : "max-h-full content-start overflow-y-auto pb-2 [scrollbar-color:var(--color-quiz-sky)_transparent] [scrollbar-width:thin]"
        }`}
        style={{
          gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
          gridTemplateRows: stretch
            ? `repeat(${rows}, minmax(0, 1fr))`
            : `repeat(${rows}, minmax(3.5rem, 6rem))`,
        }}
      >
        {options.map((o, i) => {
          const right = !!correctIds?.includes(o.id);
          const chosen = !!selectedIds?.includes(o.id);
          const tile = right
            ? "bg-quiz-sky text-quiz-dark"
            : !revealed && chosen
              ? "bg-white text-quiz-dark"
              : "bg-quiz-blue text-white";
          const chip =
            right || (!revealed && chosen)
              ? "bg-quiz-blue text-white"
              : "bg-white text-quiz-dark";
          const dim =
            (revealed && !right) || (closed && !chosen) ? "opacity-45" : "";
          const ring =
            revealed && chosen && !right ? "ring-4 ring-quiz-sky" : "";
          const shape = compact
            ? "items-center gap-4 rounded-[18px] px-4"
            : vertical
              ? "flex-col justify-between rounded-tile p-[0.9em]"
              : "items-center gap-[0.7em] rounded-tile px-[0.8em] py-[0.3em]";
          const className = `flex min-h-0 min-w-0 ${shape} ${tile} ${dim} ${ring}`;
          const divisor = trueFalse ? 7 : vertical ? 8 : 15;
          const style = {
            fontSize: compact
              ? "1.25rem"
              : `clamp(1rem, calc(100cqw / ${cols} / ${divisor}), ${trueFalse ? "4rem" : vertical ? "2.25rem" : "2rem"})`,
            overflowWrap: "anywhere" as const,
            gridColumn: i === count - 1 ? `span ${lastSpan}` : undefined,
          };

          const body = (
            <>
              {!trueFalse && (
                <span
                  className={`grid shrink-0 place-items-center font-bold ${chip} ${
                    compact
                      ? "size-10 rounded-xl text-xl"
                      : "aspect-square h-[1.9em] max-h-full rounded-[0.5em]" // never taller than the tile
                  }`}
                >
                  {String.fromCharCode(65 + i)}
                </span>
              )}
              <span
                className={`font-semibold leading-[1.12] ${
                  trueFalse
                    ? "min-w-0 flex-1 text-center"
                    : vertical
                      ? "line-clamp-4 w-full text-left"
                      : "line-clamp-2 min-w-0 flex-1 text-left"
                }`}
              >
                {o.text}
              </span>
              {counts && (
                <span className="shrink-0 pl-2 font-bold tabular-nums">
                  {counts[o.id] ?? 0}
                </span>
              )}
            </>
          );

          return onPick ? (
            <button
              key={o.id}
              type="button"
              aria-pressed={chosen}
              className={`${className} cursor-pointer transition hover:brightness-110`}
              style={style}
              onClick={() => onPick(o.id)}
            >
              {body}
            </button>
          ) : (
            <div key={o.id} className={className} style={style}>
              {body}
            </div>
          );
        })}
      </div>

      {compact && more && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex h-16 items-end justify-center bg-linear-to-t from-quiz-dark to-transparent pb-1">
          <span className="rounded-full bg-quiz-sky px-3 py-1 text-xs font-bold text-quiz-dark">
            More answers ↓
          </span>
        </div>
      )}
    </div>
  );
}
