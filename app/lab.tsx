"use client";
import { useState, useEffect } from "react";
import {
  hex,
  keyedCreate,
  targetCommand,
  control,
  readRecord,
  actions,
  reconcile,
  emergencyPause,
  type Plan,
  type history,
} from "../sdk";
export type PageData = Awaited<ReturnType<typeof history>>;
type Lab = PageData & {
  halted: boolean;
  pausedByHalt: number[];
  gas: number;
  failures: string[];
  records: (ReturnType<typeof readRecord> & { block: number })[];
};
export const transitions: Record<string, number[]> = {
  Queued: [1, 3, 4, 6],
  Paused: [2, 3, 4],
  Pending: [5],
  Unfunded: [2, 3, 4],
  Unknown: [11],
  Failed: [3],
};
export function useLab() {
  const [data, set] = useState<Lab>(),
    [log, save] = useState<string[]>([]),
    [busy, b] = useState(false),
    [error, err] = useState("");
  async function play(next: string[]) {
    b(true);
    err("");
    try {
      const res = await fetch("/api/lab", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(next),
      });
      if (!res.ok) throw Error(await res.text());
      const value: Lab = await res.json();
      set(value);
      save(next);
      localStorage.setItem("chronos.lab.v2", JSON.stringify(next));
    } catch (e) {
      err(String(e));
    } finally {
      b(false);
    }
  }
  useEffect(() => {
    try {
      if (process.env.NEXT_PUBLIC_SHOWCASE === "1") return;
      const prev = JSON.parse(localStorage.getItem("chronos.lab.v2") || "[]");
      if (prev.length) play(prev);
    } catch {}
  }, []);
  return { data, log, busy, error, play };
}
export function LabPanel({
  session,
  p,
  gas,
  valid,
}: {
  session: ReturnType<typeof useLab>;
  p: Plan;
  gas: number;
  valid: boolean;
}) {
  const { data, log, busy, error, play } = session;
  const [blocks, advance] = useState(5),
    [slot, select] = useState(p.slot ?? 0);
  useEffect(() => select(p.slot ?? 0), [p.slot]);
  const jobs =
    data?.events.filter(
      (r, i, a) => i === a.findIndex((e) => r.job === e.job),
    ) ?? [];
  const halted = data?.halted ?? false;
  const active = jobs.filter(
    (r) => !["Cancelled", "Failed", "Done"].includes(r.phase),
  );
  const occupied =
    p.slot !== undefined && active.some((r) => r.slot === p.slot);
  const send = (bytes: Uint8Array) =>
    play([...log, gas + ":" + hex(bytes).slice(2)]);
  const ok = Number.isInteger(gas) && gas >= 10 && gas <= 750;
  const record = data?.records.at(-1);
  return (
    <div className="lab">
      <small>Isolated gTest · compiled Wasm · no wallet</small>
      <p>
        Commands advance one local block. The session replays from this
        browser’s log. No external effects.
      </p>
      <fieldset disabled={busy}>
        <div className="tools">
          <button
            className="primary"
            disabled={
              !valid ||
              !ok ||
              halted ||
              occupied ||
              active.length >= 16 ||
              jobs.length >= 128
            }
            onClick={() =>
              send(keyedCreate(p, crypto.getRandomValues(new Uint8Array(16))))
            }
          >
            Schedule locally
          </button>
          <button disabled={!ok} onClick={() => send(emergencyPause(!halted))}>
            {halted ? "Lift pause" : "Emergency pause"}
          </button>
          <label>
            Blocks
            <input
              type="number"
              min={1}
              max={750}
              value={blocks}
              onChange={(ev) => advance(+ev.target.value)}
            />
          </label>
          <button
            disabled={!Number.isInteger(blocks) || blocks < 1 || blocks > 750}
            onClick={() => play([...log, String(blocks)])}
          >
            Advance blocks
          </button>
          <button
            disabled={!log.length && !error}
            onClick={() => {
              if (confirm("Clear this local Wasm session?")) play([]);
            }}
          >
            Reset lab
          </button>
        </div>
        <p>
          {active.length}/16 active · {jobs.length}/128 lifetime ·{" "}
          {halted
            ? "Paused globally. Lift pause before resuming individual jobs."
            : "Dispatch enabled"}
          {occupied ? " · Slot already active. Choose another resource." : ""}
        </p>
        <output>{busy ? "Replaying compiled contracts…" : error}</output>
        {data && (
          <p>
            Block {data.height} · {data.gas.toLocaleString()} gTest gas across
            session · {log.length}/64 commands
          </p>
        )}
        {data?.failures.map((f) => (
          <output key={f}>{f}</output>
        ))}
        {jobs
          .map((r) =>
            data!.pausedByHalt.includes(r.job) ? { ...r, phase: "Paused" } : r,
          )
          .map((r) => (
            <div className="jobrow" key={r.job}>
              <b>
                #{r.job} · {r.phase}
              </b>{" "}
              <span>
                Step {r.step + 1} / {r.remaining} calls left{" "}
                {r.slot != null ? " / Slot " + r.slot : ""}{" "}
                {["Queued", "Pending"].includes(r.phase)
                  ? " / Height " + r.due
                  : ""}
              </span>
              {[...(transitions[r.phase] ?? []), 7].map((n) => (
                <button
                  key={n}
                  disabled={
                    !ok ||
                    (halted && [2, 4].includes(n)) ||
                    (n === 4 &&
                      (!Number.isInteger(p.delay) ||
                        p.delay < 1 ||
                        p.delay > 255)) ||
                    (n === 6 && data!.height + 1 <= r.due + 32) ||
                    (n === 5 && data!.height + 1 < r.due)
                  }
                  onClick={() =>
                    send(
                      n === 11 ? reconcile(r.job) : control(n, r.job, p.delay),
                    )
                  }
                >
                  {n === 11 ? "Reconcile" : actions[n]}
                  {n === 4 ? " +" + p.delay : ""}
                </button>
              ))}
            </div>
          ))}
        <div className="tools">
          <label>
            Target slot
            <input
              type="number"
              value={slot}
              min={0}
              max={31}
              onChange={(ev) => select(+ev.target.value)}
            />
          </label>
          {["Read record", "Vote yes", "Vote no"].map((name, i) => (
            <button
              key={name}
              disabled={!ok || !Number.isInteger(slot) || slot < 0 || slot > 31}
              onClick={() =>
                send(targetCommand(slot, i === 0 ? undefined : i === 1))
              }
            >
              {name}
            </button>
          ))}
        </div>
        {record && (
          <details open>
            <summary>Last record read · block {record.block}</summary>
            <pre>{JSON.stringify(record, null, 2)}</pre>
          </details>
        )}
      </fieldset>
      <a href="#observatory/local">View local timeline ↗</a>
    </div>
  );
}
