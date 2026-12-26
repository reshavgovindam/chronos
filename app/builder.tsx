"use client";
import {
  ReactFlow,
  Background,
  Controls,
  Position,
  Handle,
  MarkerType,
} from "@xyflow/react";
import { useState, useRef } from "react";
import {
  create,
  validate,
  preview,
  templates,
  operations,
  type Plan,
  type Step,
} from "../sdk";
export type Layout = Record<number, { x: number; y: number }>;
type Snapshot = { p: Plan; pos: Layout; t: number };
const types = {
  action: ({ data }: { data: { label: string } }) => (
    <div className="action">
      <Handle type="target" position={Position.Left} />
      {data.label}
      <span>
        T<br />F
      </span>
      {["1", "2"].map((id, i) => (
        <Handle
          type="source"
          key={id}
          id={id}
          position={Position.Right}
          style={{ top: i ? "72%" : "28%" }}
        />
      ))}
    </div>
  ),
};
export function Timing({ p, change }: { p: Plan; change: (p: Plan) => void }) {
  return (
    <div className="timing">
      {(["delay", "runs", "budget", "slot"] as const).map((key, n) =>
        key === "slot" && p.slot === undefined ? null : (
          <label key={key}>
            {["Block interval", "Cycles", "Dispatch cap", "Record slot"][n]}
            <input
              type="number"
              min={key === "slot" ? 0 : 1}
              max={[255, 8, 32, 31][n]}
              value={p[key]}
              onChange={(ev) => change({ ...p, [key]: +ev.target.value })}
            />
          </label>
        ),
      )}
    </div>
  );
}
export function Builder({
  doc,
  apply,
  schedule,
}: {
  doc: Snapshot;
  apply: (d: Snapshot) => void;
  schedule: () => void;
}) {
  const { p, pos, t } = doc,
    { steps } = p;
  const [i, pick] = useState(0),
    [past, undo] = useState<Snapshot[]>([]),
    [future, redo] = useState<Snapshot[]>([]),
    [filter, search] = useState(""),
    [note, notify] = useState("");
  const file = useRef<HTMLInputElement>(null),
    drag = useRef<Snapshot | null>(null);
  function commit(next: Snapshot, index = i, previous = doc) {
    undo([...past.slice(-39), previous]);
    redo([]);
    apply(next);
    pick(Math.min(index, next.p.steps.length - 1));
    notify("");
  }
  function travel(back: boolean) {
    const stack = back ? past : future;
    if (!stack.length) return;
    apply(stack.at(-1)!);
    pick(0);
    notify("");
    undo(back ? past.slice(0, -1) : [...past, doc]);
    redo(back ? [...future, doc] : future.slice(0, -1));
  }
  function edit(index: number, k: number, v: number) {
    const next = structuredClone(p);
    next.steps[index][k] = v;
    if (next.steps.some(([op]) => op >= 6)) next.slot ??= 0;
    commit({ ...doc, p: next }, index);
  }
  function add(op: number) {
    const next = structuredClone(p);
    if (op >= 6) next.slot ??= 0;
    next.steps.at(-1)![1] = steps.length;
    next.steps.push([op, 255, 255]);
    commit({ ...doc, p: next }, steps.length);
  }
  function remove() {
    const remap = (d: number) =>
      d === 255 || d === i ? 255 : d > i ? d - 1 : d;
    const remaining = steps
      .filter((_, n) => n !== i)
      .map(([op, y, n]): Step => [op, remap(y), remap(n)]);
    commit(
      { ...doc, pos: {}, p: { ...p, steps: remaining } },
      Math.max(0, i - 1),
    );
  }
  const { errors, warnings } = validate(p);
  const result = errors.length ? null : preview(p);
  async function importFile(f: File) {
    try {
      if (f.size > 65536) throw Error("Maximum size 64 KiB");
      const original = JSON.parse(await f.text()),
        plan = original.p ?? original;
      create(plan);
      const layout: Layout = {};
      for (const [id, v] of Object.entries(original.pos ?? {}) as [
        string,
        { x: number; y: number },
      ][]) {
        if (
          !/^[0-7]$/.test(id) ||
          ![v.x, v.y].every((n) => Number.isFinite(n) && Math.abs(n) < 10000)
        )
          throw Error("Invalid canvas position");
        layout[+id] = { x: v.x, y: v.y };
      }
      commit(
        {
          p: plan,
          pos: layout,
          t:
            Number.isInteger(original.t) && templates[original.t]
              ? original.t
              : t,
        },
        0,
      );
      notify("Imported and validated");
    } catch (err) {
      notify("Import failed · " + String(err));
    }
  }
  function download() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" }),
    );
    link.download = "chronos-workflow.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return (
    <div className="work">
      <div className="tools">
        <select
          aria-label="Template"
          value={t}
          onChange={(e) => {
            const n = +e.target.value;
            commit({ p: templates[n].plan, t: n, pos: {} }, 0);
          }}
        >
          {templates.map(({ name }, n) => (
            <option key={name} value={n}>
              {name}
            </option>
          ))}
        </select>
        <button disabled={!past.length} onClick={() => travel(true)}>
          Undo
        </button>
        <button disabled={!future.length} onClick={() => travel(false)}>
          Redo
        </button>
        <input
          hidden
          ref={file}
          type="file"
          accept=".json"
          onChange={(ev) => {
            const f = ev.target.files?.[0];
            if (f) importFile(f);
            ev.target.value = "";
          }}
        />
        <button onClick={() => file.current?.click()}>Import</button>
        <button disabled={!!errors.length} onClick={download}>
          Export JSON
        </button>
        <button onClick={() => commit({ ...doc, pos: {} })}>Auto layout</button>
        <button
          className="primary"
          disabled={!!errors.length}
          onClick={schedule}
        >
          Schedule workflow ↗
        </button>
      </div>
      <output>{note}</output>
      <div className="editor">
        <div className="palette">
          <small>Node library</small>
          <input
            type="search"
            placeholder="Find an action"
            aria-label="Find an action"
            value={filter}
            onChange={(ev) => search(ev.target.value)}
          />
          {operations.map(
            (op, k) =>
              op.toLowerCase().includes(filter.toLowerCase()) && (
                <button
                  key={op}
                  disabled={steps.length === 8}
                  onClick={() => add(k)}
                >
                  ＋ {op}
                </button>
              ),
          )}
        </div>
        <article>
          <div className="graph">
            <ReactFlow
              key={t + "-" + steps.length}
              fitView
              fitViewOptions={{ padding: 0.2 }}
              nodeTypes={types}
              nodes={steps.map(([op], n) => ({
                type: "action",
                id: String(n),
                position: pos[n] ?? {
                  x: 230 * Math.ceil(n / 2),
                  y: n === 0 ? 92 : n % 2 ? 0 : 184,
                },
                data: { label: n + 1 + " / " + operations[op] },
                selected: i === n,
              }))}
              edges={steps.flatMap((step, n) =>
                step
                  .slice(1)
                  .flatMap((d, k) =>
                    d === 255
                      ? []
                      : [
                          {
                            id: n + "-" + k,
                            source: String(n),
                            sourceHandle: String(k + 1),
                            target: String(d),
                            label: k ? "F" : "T",
                            markerEnd: { type: MarkerType.ArrowClosed },
                          },
                        ],
                  ),
              )}
              deleteKeyCode={null}
              onNodeClick={(_, node) => pick(+node.id)}
              onNodeDragStart={() => {
                drag.current = doc;
              }}
              onNodeDrag={(_, node) =>
                apply({ ...doc, pos: { ...pos, [node.id]: node.position } })
              }
              onNodeDragStop={(_, node) => {
                commit(
                  { ...doc, pos: { ...pos, [node.id]: node.position } },
                  +node.id,
                  drag.current ?? doc,
                );
                drag.current = null;
              }}
              isValidConnection={(c) => Number(c.source) < Number(c.target)}
              onConnect={(c) =>
                edit(+c.source, Number(c.sourceHandle), +c.target)
              }
              onEdgeDoubleClick={(_, edge) =>
                edit(+edge.source, Number(edge.sourceHandle), 255)
              }
            >
              <Background />
              <Controls showInteractive={false} />
            </ReactFlow>
          </div>
          <p>
            Drag T or F to a later node. Double-click a route to end that
            branch.
          </p>
          <p role="status">
            {errors.length
              ? errors.join(" · ")
              : "Validated · " + steps.length + "/8 steps"}{" "}
            {warnings.join(" · ")}
          </p>
        </article>
        <div className="inspector">
          <small>Inspector / step {i + 1}</small>
          <select
            aria-label="Operation"
            value={steps[i][0]}
            onChange={(ev) => edit(i, 0, +ev.target.value)}
          >
            {operations.map((name, k) => (
              <option key={name} value={k}>
                {name}
              </option>
            ))}
          </select>
          {[1, 2].map((k) => (
            <label key={k}>
              {k === 1 ? "True" : "False"}
              <select
                value={steps[i][k]}
                onChange={(ev) => edit(i, k, +ev.target.value)}
              >
                <option value="255">End</option>
                {steps.map(
                  (_, n) =>
                    n > i && (
                      <option key={n} value={n}>
                        Step {n + 1}
                      </option>
                    ),
                )}
              </select>
            </label>
          ))}
          <button disabled={steps.length === 8} onClick={() => add(0)}>
            ＋ Append step
          </button>
          <button disabled={steps.length === 1} onClick={remove}>
            Delete step
          </button>
          <hr />
          <Timing p={p} change={(next) => commit({ ...doc, p: next })} />
        </div>
      </div>
      <p>
        LOCAL REHEARSAL · {result?.state ?? "Check inputs"} · fresh record, no
        votes, ideal block delivery
      </p>
      <div className="line">
        {result?.rows.map((r, n) => (
          <button key={n} onClick={() => pick(r.index)}>
            +{r.time} blk
            <br />
            {operations[steps[r.index][0]]} · {r.result}
          </button>
        ))}
      </div>
    </div>
  );
}
