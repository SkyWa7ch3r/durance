import type { ReactNode } from "react";
import type { LayoutNode, Widget } from "@quiz/db/customSchemas";
import type { PublicQuestion } from "@quiz/api";

export function MediaView({ media }: { media: PublicQuestion["media"] }) {
  if (!media) {
    return (
      <div className="grid h-full place-items-center text-neutral-500">
        no media
      </div>
    );
  }
  if (media.kind === "image" && media.file) {
    return (
      <img
        src={`/media/${media.file}`}
        alt=""
        className="h-full w-full object-contain"
      />
    );
  }
  // audio, video and YouTube get a real player in the playback step
  return (
    <div className="grid h-full place-items-center text-neutral-500">
      {media.kind}
    </div>
  );
}

export function LayoutView({
  node,
  renderWidget,
}: {
  node: LayoutNode;
  renderWidget: (widget: Widget) => ReactNode;
}) {
  if (node.type === "widget") {
    return (
      <div className="h-full min-h-0 min-w-0 overflow-auto border p-3">
        {renderWidget(node.widget)}
      </div>
    );
  }

  return (
    <div
      className={`flex h-full ${node.direction === "row" ? "flex-row" : "flex-col"}`}
    >
      {node.children.map((child, i) => (
        <div
          key={i}
          className="min-h-0 min-w-0"
          style={{ flexBasis: `${child.size}%` }}
        >
          <LayoutView node={child.node} renderWidget={renderWidget} />
        </div>
      ))}
    </div>
  );
}

export function AnswerGrid({
  options,
  columns,
  correctIds,
  selectedIds,
  onPick,
}: {
  options: { id: string; text: string }[];
  columns: number;
  correctIds?: string[] | null; // set during the reveal
  selectedIds?: string[]; // what this player picked
  onPick?: (id: string) => void; // present while answers are open
}) {
  const count = options.length;
  if (count === 0) return null;

  const cols = Math.min(columns, count);
  const rows = Math.ceil(count / cols);
  const lastSpan = cols - ((count - 1) % cols); // the last cell fills a short final row

  return (
    <div
      className="@container grid h-full gap-2"
      style={{
        gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
        gridTemplateRows: `repeat(${rows}, 1fr)`,
      }}
    >
      {options.map((o, i) => {
        const outcome = !correctIds
          ? ""
          : correctIds.includes(o.id)
            ? "border-4 font-bold"
            : "opacity-40";
        const picked = selectedIds?.includes(o.id) ? "bg-neutral-200" : "";
        const className = `flex items-center justify-center rounded border px-3 py-2 text-center ${outcome} ${picked}`;
        const style = {
          fontSize: `clamp(1rem, calc(100cqw / ${cols} / 9), 2.5rem)`,
          overflowWrap: "anywhere" as const,
          gridColumn: i === count - 1 ? `span ${lastSpan}` : undefined,
        };

        return onPick ? (
          <button
            key={o.id}
            type="button"
            className={`${className} cursor-pointer`}
            style={style}
            onClick={() => onPick(o.id)}
          >
            {o.text}
          </button>
        ) : (
          <div key={o.id} className={className} style={style}>
            {o.text}
          </div>
        );
      })}
    </div>
  );
}
