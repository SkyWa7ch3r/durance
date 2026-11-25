import { createFileRoute } from "@tanstack/react-router";
import {
  moveWidget,
  presets,
  shapeOf,
  withSizes,
  stacked,
  answerColumnsOf,
  withAnswerColumns,
  type LayoutNode,
  type Widget,
  type Zone,
} from "../../../lib/layout";
import { Fragment, useState, createContext, useContext } from "react";
import { Group, Panel, Separator } from "react-resizable-panels";
import { DragDropProvider, useDraggable, useDroppable } from "@dnd-kit/react";
import { pointerIntersection } from "@dnd-kit/collision";
import { api } from "../../../lib/orpc";

export const Route = createFileRoute("/host/layouts/")({
  loader: () => api.layout.readMany(),
  component: Layouts,
});

const sample = {
  quizTitle: "End of year quiz",
  category: "General knowledge",
  prompt: "What does HTTP status 418 mean?",
  options: ["I'm a teapot", "Not found", "Gone", "Bad gateway"],
  index: 3,
  total: 40,
  seconds: 30,
};

type Layout = Awaited<ReturnType<typeof api.layout.readMany>>[number];

const snapshot = (l: Layout) =>
  JSON.stringify([
    l.name,
    l.desktop,
    l.mobile,
    l.desktopColumns,
    l.mobileColumns,
  ]);

function Layouts() {
  const initial = Route.useLoaderData();
  const [layouts, setLayouts] = useState<Layout[]>(initial); // what's on screen
  const [saved, setSaved] = useState<Layout[]>(initial); // what the server has
  const [selectedId, setSelectedId] = useState(initial[0]?.id);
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

  const create = (
    name: string,
    desktop: LayoutNode,
    mobile: LayoutNode | null,
    columns = { desktop: 1, mobile: 1 },
  ) =>
    run(async () => {
      const created = await api.layout.create({
        name,
        desktop,
        mobile,
        desktopColumns: columns.desktop,
        mobileColumns: columns.mobile,
      });
      setLayouts((ls) => [...ls, created]);
      setSaved((ls) => [...ls, created]);
      setSelectedId(created.id);
    });

  if (layouts.length === 0) {
    return (
      <section className="flex flex-col gap-4">
        <h1 className="text-2xl font-bold">Layouts</h1>
        <p className="text-neutral-500">No layouts yet. Start from a preset:</p>
        <div className="flex gap-2">
          {Object.entries(presets).map(([name, tree]) => (
            <button
              key={name}
              type="button"
              className="rounded border px-3 py-2"
              disabled={busy}
              onClick={() => create(name, tree, null)}
            >
              {name}
            </button>
          ))}
        </div>
        {error && <p className="text-red-600">{error}</p>}
      </section>
    );
  }

  const selected = layouts.find((l) => l.id === selectedId) ?? layouts[0];
  const dirty = isDirty(selected);

  const update = (
    patch: Partial<
      Pick<
        Layout,
        "name" | "desktop" | "mobile" | "desktopColumns" | "mobileColumns"
      >
    >,
  ) =>
    setLayouts((ls) =>
      ls.map((l) => (l.id === selected.id ? { ...l, ...patch } : l)),
    );

  // Functional updates, because a single drag can report several resize events at once
  const editDesktop = (fn: (t: LayoutNode) => LayoutNode) =>
    setLayouts((ls) =>
      ls.map((l) =>
        l.id === selected.id ? { ...l, desktop: fn(l.desktop) } : l,
      ),
    );

  const editMobile = (fn: (t: LayoutNode) => LayoutNode) =>
    setLayouts((ls) =>
      ls.map((l) =>
        l.id === selected.id && l.mobile ? { ...l, mobile: fn(l.mobile) } : l,
      ),
    );

  const save = () =>
    run(async () => {
      const server = await api.layout.update({
        id: selected.id,
        name: selected.name,
        desktop: selected.desktop,
        mobile: selected.mobile,
        desktopColumns: selected.desktopColumns,
        mobileColumns: selected.mobileColumns,
      });
      setSaved((ls) => ls.map((l) => (l.id === server.id ? server : l)));
    });

  const remove = () =>
    run(async () => {
      await api.layout.delete({ id: selected.id });
      const rest = layouts.filter((l) => l.id !== selected.id);
      setLayouts(rest);
      setSaved((ls) => ls.filter((l) => l.id !== selected.id));
      setSelectedId(rest[0]?.id);
    });

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">Layouts</h1>

      <div className="flex flex-wrap items-center gap-2">
        {layouts.map((l) => (
          <button
            key={l.id}
            type="button"
            className={`rounded border px-3 py-1 ${l.id === selected.id ? "border-2 font-semibold" : ""}`}
            onClick={() => setSelectedId(l.id)}
          >
            {l.name}
            {isDirty(l) && " •"}
          </button>
        ))}
        <button
          type="button"
          className="rounded border px-3 py-1"
          disabled={busy}
          onClick={() =>
            create("Untitled layout", presets["Three columns"], null)
          }
        >
          + New
        </button>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1">
          Name
          <input
            className="rounded border px-3 py-2"
            value={selected.name}
            onChange={(e) => update({ name: e.target.value })}
          />
        </label>
        <button
          type="button"
          className="rounded border px-3 py-2"
          disabled={busy || !dirty}
          onClick={save}
        >
          Save
        </button>
        {dirty && (
          <span className="py-2 text-sm text-neutral-500">Unsaved changes</span>
        )}
        <button
          type="button"
          className="rounded border px-3 py-2"
          disabled={busy}
          onClick={() =>
            create(`${selected.name} copy`, selected.desktop, selected.mobile, {
              desktop: selected.desktopColumns,
              mobile: selected.mobileColumns,
            })
          }
        >
          Duplicate
        </button>
        <button
          type="button"
          className="rounded border px-3 py-2"
          disabled={busy}
          onClick={() => confirm(`Delete "${selected.name}"?`) && remove()}
        >
          Delete
        </button>
      </div>

      {error && <p className="text-red-600">{error}</p>}

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-md flex-1 flex-col gap-1">
          <p className="text-sm text-neutral-500">Desktop</p>
          <ColumnPicker
            value={selected.desktopColumns}
            onChange={(n) => update({ desktopColumns: n })}
          />
          <Canvas
            key={selected.id}
            node={selected.desktop}
            columns={selected.desktopColumns}
            className="aspect-video w-full"
            onEdit={editDesktop}
          />
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-3">
            <p className="text-sm text-neutral-500">
              Mobile {selected.mobile ? "(custom)" : "(auto-stacked)"}
            </p>
            {selected.mobile ? (
              <button
                type="button"
                className="rounded border px-2 py-0.5 text-sm"
                onClick={() => update({ mobile: null })}
              >
                Reset to auto-stack
              </button>
            ) : (
              <button
                type="button"
                className="rounded border px-2 py-0.5 text-sm"
                onClick={() => update({ mobile: stacked(selected.desktop) })}
              >
                Customise
              </button>
            )}
          </div>
          <ColumnPicker
            value={selected.mobileColumns}
            onChange={(n) => update({ mobileColumns: n })}
          />
          <Canvas
            key={`${selected.id}:mobile`}
            node={selected.mobile ?? stacked(selected.desktop)}
            columns={selected.mobileColumns}
            className="aspect-390/844 h-[75dvh]"
            onEdit={selected.mobile ? editMobile : undefined}
          />
        </div>
      </div>
    </section>
  );
}

function Canvas({
  node,
  columns,
  className,
  onEdit,
}: {
  node: LayoutNode;
  columns: number;
  className: string;
  onEdit?: (fn: (t: LayoutNode) => LayoutNode) => void;
}) {
  return (
    <AnswerColumns.Provider value={columns}>
      <div className={`border ${className}`}>
        <div className="flex h-full flex-col">
          <header className="shrink-0 border-b px-4 py-2">
            <span className="font-semibold">{sample.quizTitle}</span> ·{" "}
            {sample.category}
          </header>
          <div className="min-h-0 flex-1">
            {onEdit ? (
              <DragDropProvider
                onDragEnd={({ operation, canceled }) => {
                  const { source, target } = operation;
                  if (canceled || !source || !target) return;
                  const [targetWidget, zone] = String(target.id).split(":") as [
                    Widget,
                    Zone,
                  ];
                  onEdit((t) =>
                    moveWidget(t, source.id as Widget, targetWidget, zone),
                  );
                }}
              >
                <EditNode
                  key={shapeOf(node)}
                  node={node}
                  path={[]}
                  onSizes={(path, sizes) =>
                    onEdit((t) => withSizes(t, path, sizes))
                  }
                />
              </DragDropProvider>
            ) : (
              <Node node={node} />
            )}
          </div>
          <footer className="shrink-0 border-t px-4 py-2 text-sm">
            Question {sample.index} of {sample.total} · {sample.seconds}s
          </footer>
        </div>
      </div>
    </AnswerColumns.Provider>
  );
}

function ColumnPicker({
  value,
  onChange,
}: {
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="flex items-center gap-1 text-sm">
      <span className="text-neutral-500">Answer columns</span>
      {[1, 2, 3, 4].map((n) => (
        <button
          key={n}
          type="button"
          className={`rounded border px-2 py-0.5 ${value === n ? "border-2 font-semibold" : ""}`}
          onClick={() => onChange(n)}
        >
          {n}
        </button>
      ))}
    </div>
  );
}

function Node({ node }: { node: LayoutNode }) {
  if (node.type === "widget") {
    return (
      <div className="h-full min-h-0 min-w-0 overflow-auto border p-3">
        <WidgetView widget={node.widget} />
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
          <Node node={child.node} />
        </div>
      ))}
    </div>
  );
}

const AnswerColumns = createContext(1);

function WidgetView({ widget }: { widget: Widget }) {
  const columns = useContext(AnswerColumns);
  switch (widget) {
    case "question":
      return (
        <p className="flex h-full place-content-center items-center text-2xl font-semibold">
          {sample.prompt}
        </p>
      );
    case "media":
      return (
        <div className="grid h-full place-items-center text-neutral-500">
          media goes here
        </div>
      );
    case "answers": {
      const count = sample.options.length;
      const cols = Math.min(columns, count);
      const rows = Math.ceil(count / cols);
      const lastSpan = cols - ((count - 1) % cols); // the last cell fills a short final row

      return (
        <div
          className="@container grid h-full gap-8 p-8"
          style={{
            gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${rows}, 1fr)`,
          }}
        >
          {sample.options.map((o, i) => (
            <div
              key={o}
              className="flex items-center justify-center rounded-xl border px-3 py-2 text-center"
              style={{
                fontSize: `clamp(1rem, calc(100cqw / ${cols} / 9), 1.25rem)`,
                overflowWrap: "anywhere",
                gridColumn: i === count - 1 ? `span ${lastSpan}` : undefined,
              }}
            >
              {o}
            </div>
          ))}
        </div>
      );
    }
  }
}

function EditNode({
  node,
  path,
  onSizes,
}: {
  node: LayoutNode;
  path: number[];
  onSizes: (path: number[], sizes: number[]) => void;
}) {
  if (node.type === "widget") {
    return <WidgetBox key={node.widget} widget={node.widget} />;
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
              className={`shrink-0 bg-neutral-300 hover:bg-neutral-500 ${row ? "w-1" : "h-1"}`}
            />
          )}
          <Panel
            id={[...path, i].join("-")}
            defaultSize={`${child.size}%`}
            minSize="10%"
            className="h-full"
          >
            <EditNode node={child.node} path={[...path, i]} onSizes={onSizes} />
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

function WidgetBox({ widget }: { widget: Widget }) {
  const draggable = useDraggable({ id: widget });

  return (
    <div className="relative h-full min-h-0 min-w-0">
      <div
        ref={draggable.ref}
        className={`h-full cursor-grab overflow-auto border p-3 ${draggable.isDragging ? "opacity-60" : ""}`}
      >
        <WidgetView widget={widget} />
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
        droppable.isDropTarget ? "bg-neutral-400/40" : ""
      }`}
    />
  );
}
