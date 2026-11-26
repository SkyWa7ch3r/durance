import { Fragment, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Group, Panel, Separator } from "react-resizable-panels";
import { DragDropProvider, useDraggable, useDroppable } from "@dnd-kit/react";
import { pointerIntersection } from "@dnd-kit/collision";
import {
  autoParticipant,
  moveWidget,
  presets,
  shapeOf,
  stacked,
  withSizes,
  type LayoutNode,
  type Widget,
  type Zone,
} from "../../../lib/layout";
import { api } from "../../../lib/orpc";

export const Route = createFileRoute("/host/layouts/")({
  loader: () => api.layout.readMany(),
  component: Layouts,
});

type Layout = Awaited<ReturnType<typeof api.layout.readMany>>[number];
type Content = Pick<
  Layout,
  | "projector"
  | "participant"
  | "projectorColumns"
  | "participantColumns"
  | "mobileColumns"
>;
type View = "projector" | "participant";

const contentOf = (l: Layout): Content => ({
  projector: l.projector,
  participant: l.participant,
  projectorColumns: l.projectorColumns,
  participantColumns: l.participantColumns,
  mobileColumns: l.mobileColumns,
});

const fresh = (projector: LayoutNode): Content => ({
  projector,
  participant: autoParticipant(projector),
  projectorColumns: 1,
  participantColumns: 1,
  mobileColumns: 1,
});

const snapshot = (l: Layout) => JSON.stringify([l.name, contentOf(l)]);

const LABEL: Record<Widget, string> = {
  question: "Question",
  answers: "Answers",
  media: "Media",
};

function Layouts() {
  const initial = Route.useLoaderData();
  const [layouts, setLayouts] = useState<Layout[]>(initial); // what's on screen
  const [saved, setSaved] = useState<Layout[]>(initial); // what the server has
  const [selectedId, setSelectedId] = useState(initial[0]?.id);
  const [view, setView] = useState<View>("projector");
  const [presetName, setPresetName] = useState(Object.keys(presets)[0] ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isDirty = (l: Layout) => {
    const server = saved.find((s) => s.id === l.id);
    return !server || snapshot(server) !== snapshot(l);
  };

  async function run(action: () => Promise<void>) {
    setError(null);
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  const create = (name: string, content: Content) =>
    run(async () => {
      const created = await api.layout.create({ name, ...content });
      setLayouts((ls) => [...ls, created]);
      setSaved((ls) => [...ls, created]);
      setSelectedId(created.id);
      setView("projector");
    });

  const selected = layouts.find((l) => l.id === selectedId) ?? layouts[0];
  const dirty = !!selected && isDirty(selected);

  // Functional updates, because a single drag can report several resize events at once
  const patch = (fn: (l: Layout) => Layout) =>
    setLayouts((ls) => ls.map((l) => (l.id === selected?.id ? fn(l) : l)));
  const update = (changes: Partial<Content & Pick<Layout, "name">>) =>
    patch((l) => ({ ...l, ...changes }));
  const editProjector = (fn: (t: LayoutNode) => LayoutNode) =>
    patch((l) => ({ ...l, projector: fn(l.projector) }));
  const editParticipant = (fn: (t: LayoutNode) => LayoutNode) =>
    patch((l) => ({ ...l, participant: fn(l.participant) }));

  const save = () =>
    run(async () => {
      if (!selected) return;
      const server = await api.layout.update({
        id: selected.id,
        name: selected.name,
        ...contentOf(selected),
      });
      setSaved((ls) => ls.map((l) => (l.id === server.id ? server : l)));
    });

  const remove = () =>
    run(async () => {
      if (!selected) return;
      await api.layout.delete({ id: selected.id });
      const rest = layouts.filter((l) => l.id !== selected.id);
      setLayouts(rest);
      setSaved((ls) => ls.filter((l) => l.id !== selected.id));
      setSelectedId(rest[0]?.id);
    });

  const columns =
    view === "projector"
      ? selected?.projectorColumns
      : selected?.participantColumns;

  return (
    <section className="flex flex-col gap-7">
      <div className="flex items-end justify-between gap-6">
        <div className="flex flex-col gap-2">
          <h1 className="text-[40px] font-extrabold tracking-tight">Layouts</h1>
          <p className="text-lg text-quiz-muted">
            Named arrangements that questions point at. Duplicate one to fork
            it.
          </p>
        </div>
        <div className="flex items-end gap-3">
          <div className="flex w-[260px] flex-col gap-2">
            <label htmlFor="preset" className="text-[15px] font-semibold">
              Start from preset
            </label>
            <select
              id="preset"
              className="field"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
            >
              {Object.keys(presets).map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !presetName}
            onClick={() =>
              create("Untitled layout", fresh(presets[presetName]))
            }
          >
            New layout
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="text-red-300">
          {error}
        </p>
      )}

      {!selected ? (
        <p className="text-quiz-muted">
          No layouts yet. Pick a preset above and press New layout.
        </p>
      ) : (
        <div className="flex items-start gap-6">
          <section className="card flex w-[260px] shrink-0 flex-col gap-3.5 p-5">
            <h2 className="text-[22px] font-bold">Your layouts</h2>
            <ul className="flex flex-col gap-2">
              {layouts.map((l) => (
                <li key={l.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(l.id);
                      setView("projector");
                    }}
                    className={`flex w-full items-center rounded-[14px] px-4 py-2 text-left text-base font-semibold ${
                      l.id === selected.id
                        ? "border-2 border-white bg-quiz-blue"
                        : "border border-quiz-line hover:bg-white/8"
                    }`}
                  >
                    <span className="min-w-0 flex-1 truncate">{l.name}</span>
                    {isDirty(l) && <span aria-label="Unsaved changes"> •</span>}
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className="card flex min-w-[440px] flex-1 flex-col gap-[18px] p-6">
            <div className="flex items-end gap-4">
              <div className="flex w-full flex-col gap-2">
                <label htmlFor="lname" className="text-[15px] font-semibold">
                  Name
                </label>
                <input
                  id="lname"
                  className="field"
                  value={selected.name}
                  onChange={(e) => update({ name: e.target.value })}
                />
              </div>
              <button
                type="button"
                className="btn btn-outline"
                disabled={busy}
                onClick={() =>
                  create(`${selected.name} copy`, contentOf(selected))
                }
              >
                Duplicate
              </button>
              <button
                type="button"
                className="btn btn-outline"
                disabled={busy}
                onClick={() =>
                  confirm(`Delete "${selected.name}"?`) && remove()
                }
              >
                Delete
              </button>
            </div>

            <div role="tablist" aria-label="Arrangement" className="flex gap-2">
              {(["projector", "participant"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  role="tab"
                  aria-selected={view === v}
                  onClick={() => setView(v)}
                  className={`h-11 rounded-control px-5 text-base font-bold ${
                    view === v
                      ? "bg-white text-quiz-dark"
                      : "border-2 border-white/35 hover:bg-white/8"
                  }`}
                >
                  {v === "projector" ? "Projector" : "Participant"}
                </button>
              ))}
            </div>

            <p className="text-[15px] text-quiz-muted">
              Drag a divider to resize. Drag a box onto another to swap them, or
              onto an edge to place it beside. Sizes stay with their positions.
            </p>

            <Canvas
              key={`${selected.id}:${view}`}
              node={
                view === "projector" ? selected.projector : selected.participant
              }
              columns={columns ?? 1}
              onEdit={view === "projector" ? editProjector : editParticipant}
            />

            <div className="flex items-end gap-4">
              <div className="flex w-40 flex-col gap-2">
                <label htmlFor="cols" className="text-[15px] font-semibold">
                  Answer columns
                </label>
                <select
                  id="cols"
                  className="field"
                  value={columns}
                  onChange={(e) =>
                    update(
                      view === "projector"
                        ? { projectorColumns: Number(e.target.value) }
                        : { participantColumns: Number(e.target.value) },
                    )
                  }
                >
                  {[1, 2, 3, 4].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
              {view === "participant" && (
                <div className="flex w-40 flex-col gap-2">
                  <label
                    htmlFor="phone-cols"
                    className="text-[15px] font-semibold"
                  >
                    Phone columns
                  </label>
                  <select
                    id="phone-cols"
                    className="field"
                    value={selected.mobileColumns}
                    onChange={(e) =>
                      update({ mobileColumns: Number(e.target.value) })
                    }
                  >
                    {[1, 2, 3, 4].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || !dirty}
                onClick={save}
              >
                Save layout
              </button>
              {dirty && (
                <span className="pb-3 text-sm text-quiz-muted">
                  Unsaved changes
                </span>
              )}
            </div>
          </section>

          <section className="card flex w-[320px] shrink-0 flex-col gap-[22px] p-6">
            <h2 className="text-[22px] font-bold">Previews</h2>
            <Wireframe
              label="Projector"
              size="desktop 1280 × 720"
              node={selected.projector}
              width={292}
              height={164}
            />
            <Wireframe
              label="Participant"
              size="desktop"
              node={selected.participant}
              width={292}
              height={164}
            />
            <Wireframe
              label="Participant"
              size="mobile 390 × 844"
              node={stacked(selected.participant)}
              width={110}
              height={238}
            />
            <p className="text-sm text-quiz-muted">
              Mobile stacks the participant arrangement into one column.
            </p>
          </section>
        </div>
      )}
    </section>
  );
}

// ---------- the previews ----------

function Wire({ node }: { node: LayoutNode }) {
  if (node.type === "widget") {
    return (
      <div className="min-h-0 min-w-0 flex-1 rounded border border-quiz-blue bg-quiz-blue/70 px-1 py-0.5 text-[10px]">
        {LABEL[node.widget]}
      </div>
    );
  }
  return (
    <div
      className={`flex min-h-0 min-w-0 flex-1 gap-1 ${node.direction === "row" ? "flex-row" : "flex-col"}`}
    >
      {node.children.map((child, i) => (
        <div
          key={i}
          className="flex min-h-0 min-w-0"
          style={{ flex: `${child.size} 1 0` }}
        >
          <Wire node={child.node} />
        </div>
      ))}
    </div>
  );
}

function Wireframe({
  label,
  size,
  node,
  width,
  height,
}: {
  label: string;
  size: string;
  node: LayoutNode;
  width: number;
  height: number;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="text-[15px] font-bold">
        {label} <span className="font-medium text-quiz-muted">{size}</span>
      </div>
      <div
        className="flex rounded-lg border border-quiz-line bg-quiz-dark p-1.5"
        style={{ width, height }}
      >
        <Wire node={node} />
      </div>
    </div>
  );
}

// ---------- the editor ----------

function Canvas({
  node,
  columns,
  onEdit,
}: {
  node: LayoutNode;
  columns: number;
  onEdit: (fn: (t: LayoutNode) => LayoutNode) => void;
}) {
  return (
    <div className="h-[430px] rounded-2xl border bg-quiz-dark p-3.5">
      <DragDropProvider
        onDragEnd={({ operation, canceled }) => {
          const { source, target } = operation;
          if (canceled || !source || !target) return;
          const [targetWidget, zone] = String(target.id).split(":") as [
            Widget,
            Zone,
          ];
          onEdit((t) => moveWidget(t, source.id as Widget, targetWidget, zone));
        }}
      >
        <EditNode
          key={shapeOf(node)}
          node={node}
          path={[]}
          columns={columns}
          onSizes={(path, sizes) => onEdit((t) => withSizes(t, path, sizes))}
        />
      </DragDropProvider>
    </div>
  );
}

function EditNode({
  node,
  path,
  size,
  columns,
  onSizes,
}: {
  node: LayoutNode;
  path: number[];
  size?: number; // this box's share of its parent split, in percent
  columns: number;
  onSizes: (path: number[], sizes: number[]) => void;
}) {
  if (node.type === "widget") {
    return (
      <WidgetBox
        key={node.widget}
        widget={node.widget}
        size={size}
        columns={columns}
      />
    );
  }

  const row = node.direction === "row";

  return (
    <Group
      orientation={row ? "horizontal" : "vertical"}
      className="h-full w-full"
      onLayoutChanged={(layout) =>
        onSizes(
          path,
          node.children.map((_, i) => layout[[...path, i].join("-")]),
        )
      }
    >
      {node.children.map((child, i) => (
        <Fragment key={i}>
          {i > 0 && (
            <Separator
              aria-label="Drag to resize"
              className={`flex shrink-0 items-center justify-center ${row ? "w-5" : "h-5"}`}
            >
              <div
                className={`rounded-full bg-quiz-sky ${row ? "h-14 w-1.5" : "h-1.5 w-14"}`}
              />
            </Separator>
          )}
          <Panel
            id={[...path, i].join("-")}
            defaultSize={`${child.size}%`}
            minSize="10%"
            className="h-full"
          >
            <EditNode
              node={child.node}
              path={[...path, i]}
              size={child.size}
              columns={columns}
              onSizes={onSizes}
            />
          </Panel>
        </Fragment>
      ))}
    </Group>
  );
}

const ZONE_CLASS: Record<Zone, string> = {
  center: "inset-[25%]",
  left: "left-0 top-0 h-full w-1/4",
  right: "right-0 top-0 h-full w-1/4",
  top: "left-1/4 top-0 h-1/4 w-1/2",
  bottom: "bottom-0 left-1/4 h-1/4 w-1/2",
};

function WidgetBox({
  widget,
  size,
  columns,
}: {
  widget: Widget;
  size?: number;
  columns: number;
}) {
  const draggable = useDraggable({ id: widget });

  return (
    <div className="relative h-full min-h-0 min-w-0">
      <div
        ref={draggable.ref}
        className={`flex h-full cursor-grab items-start justify-between gap-2 rounded-control border-2 border-quiz-blue bg-quiz-blue/55 px-3 py-2.5 ${
          draggable.isDragging ? "opacity-60" : ""
        }`}
      >
        <span className="flex items-center gap-2 text-base font-bold">
          <svg
            viewBox="0 0 16 16"
            className="size-4 fill-current opacity-70"
            aria-hidden="true"
          >
            {[3, 8, 13].map((y) =>
              [5, 11].map((x) => (
                <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" />
              )),
            )}
          </svg>
          {LABEL[widget]}
        </span>
        <span className="text-[13px] text-[#d9d4d1]">
          {size !== undefined && `${Math.round(size)}%`}
          {widget === "answers" &&
            ` · ${columns} ${columns === 1 ? "column" : "columns"}`}
        </span>
      </div>
      {(Object.keys(ZONE_CLASS) as Zone[]).map((zone) => (
        <DropZone key={zone} widget={widget} zone={zone} />
      ))}
    </div>
  );
}

function DropZone({ widget, zone }: { widget: Widget; zone: Zone }) {
  const droppable = useDroppable({
    id: `${widget}:${zone}`,
    collisionDetector: pointerIntersection,
  });

  return (
    <div
      ref={droppable.ref}
      className={`pointer-events-none absolute ${ZONE_CLASS[zone]} ${
        droppable.isDropTarget ? "bg-quiz-sky/30" : ""
      }`}
    />
  );
}
