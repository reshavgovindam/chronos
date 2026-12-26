"use client";
import { useState, useEffect, useRef } from "react";
import { history, operations, phases, decode } from "../sdk";
import type { PageData } from "./lab";
const showcase = process.env.NEXT_PUBLIC_SHOWCASE === "1";
type Row = PageData["events"][number];
function diagnostic(r: Row, height: number) {
  if (r.phase === "Queued")
    return height > r.due + 32
      ? "Wake overdue · recover after checking owner snapshot"
      : "Due " + r.due;
  if (r.phase === "Pending")
    return height >= r.due
      ? "Expired · reconcile before replacement"
      : "Reply deadline #" + r.due;
  return (
    {
      Unknown: "Uncertain effect · do not replay",
      Failed: "Dispatch or retry limit reached",
      Unfunded: "Resume with additional gas",
      Paused: "Resume or reschedule",
      Done: "Cycles completed",
      Cancelled: "Future work stopped",
    } as Record<string, string>
  )[r.phase];
}
function inspect(r: Row) {
  if (!r.raw) return "Legacy projection · raw bytes unavailable";
  try {
    if (!/^0x(?:[a-f0-9]{2})+$/.test(r.raw)) throw Error();
    const receipt = decode(
      Uint8Array.from(r.raw.slice(2).match(/../g)!, (byte) =>
        parseInt(byte, 16),
      ),
    );
    return Object.entries(receipt).every(([k, v]) => r[k as keyof Row] === v)
      ? "Decoded bytes match indexed fields"
      : "Receipt mismatch";
  } catch {
    return "Malformed receipt";
  }
}
export function Explorer({
  local,
  archive,
}: {
  local?: PageData;
  archive: boolean;
}) {
  const [source, select] = useState(() =>
      showcase ||
      (typeof location !== "undefined" && location.hash.endsWith("/local"))
        ? "local"
        : "final",
    ),
    [job, j] = useState("0"),
    [all, a] = useState(source === "local"),
    [live, l] = useState(false),
    [page, set] = useState<PageData>(),
    [q, search] = useState(""),
    [phase, f] = useState(""),
    [fault, err] = useState(""),
    [stamp, time] = useState(""),
    [loading, busy] = useState(false);
  const ticket = useRef(0);
  const isLab = source === "local";
  async function read(more = false) {
    const token = ++ticket.current;
    busy(true);
    try {
      const last = more ? page?.events.at(-1) : null;
      const data = await history("", all ? undefined : Number(job), {
        phase,
        q,
        before: last ? last.block + "-" + last.ordinal : undefined,
      });
      if (token !== ticket.current) return;
      const pin = process.env.NEXT_PUBLIC_PROGRAM;
      if (
        (pin && data.network !== process.env.NEXT_PUBLIC_GENESIS! + pin) ||
        (last && page?.network !== data.network)
      ) {
        set(undefined);
        err("Network mismatch · check genesis and scheduler pins.");
        return;
      }
      set(last ? { ...data, events: [...page!.events, ...data.events] } : data);
      time(new Date().toLocaleTimeString());
      err("");
    } catch {
      if (token === ticket.current)
        err(
          "Index unavailable · no confirmed finalized feed. Check RPC, cursor and database.",
        );
    } finally {
      if (token === ticket.current) busy(false);
    }
  }
  useEffect(() => {
    ticket.current++;
    set(undefined);
    err("");
    busy(false);
    time("");
    if (live && !isLab) read();
    const timer = live && !isLab ? setInterval(() => read(), 6000) : undefined;
    return () => {
      ticket.current++;
      clearInterval(timer);
    };
  }, [live, isLab, all, job, phase, q]);
  const data = isLab ? local : page;
  const rows = (data?.events ?? []).filter(
    (r) =>
      (all || r.job === +job) &&
      (!phase || phase === r.phase) &&
      [r.block, r.owner, r.raw, r.blockHash, r.message]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  const latest = rows.filter(
    (r, i) => rows.findIndex((e) => e.job === r.job) === i,
  );
  return (
    <div className="work">
      <div className="tools">
        <select
          value={source}
          aria-label="Event source"
          disabled={showcase}
          onChange={(ev) => select(ev.target.value)}
        >
          {!showcase && <option value="final">Finalized index</option>}
          <option value="local">
            {showcase ? "Recorded local Wasm" : "Local Wasm session"}
          </option>
        </select>
        <label>
          Job ID
          <input
            type="number"
            min={0}
            max={127}
            disabled={all}
            value={job}
            onChange={(ev) => j(ev.target.value)}
          />
        </label>
        <button onClick={() => a(!all)}>
          {all ? "Filter by job" : "All jobs"}
        </button>
        <select
          aria-label="Phase"
          value={phase}
          onChange={(ev) => f(ev.target.value)}
        >
          <option value="">Every phase</option>
          {phases.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <input
          type="search"
          aria-label="Search receipts"
          placeholder="Block, owner, hash or bytes"
          maxLength={140}
          value={q}
          onChange={(ev) => search(ev.target.value)}
        />
        {archive && rows.length > 0 && (
          <button
            onClick={() => {
              const link = document.createElement("a");
              link.href = URL.createObjectURL(
                new Blob(
                  [
                    JSON.stringify(
                      {
                        source: showcase
                          ? "recorded local gTest / Membership expiry"
                          : source,
                        height: data?.height,
                        network: data?.network,
                        receipts: rows,
                      },
                      null,
                      2,
                    ),
                  ],
                  { type: "application/json" },
                ),
              );
              link.download = "chronos-receipts.json";
              link.click();
              setTimeout(() => URL.revokeObjectURL(link.href), 1000);
            }}
          >
            Export receipts
          </button>
        )}
        {!isLab && (
          <>
            <button disabled={loading} onClick={() => read()}>
              Inspect job ↗
            </button>
            {!archive && (
              <button onClick={() => l(!live)}>
                {live ? "Stop monitoring" : "Monitor live"}
              </button>
            )}
          </>
        )}
      </div>
      <div className="stream">
        <small>
          {isLab
            ? showcase
              ? "RECORDED GTEST / MEMBERSHIP EXPIRY"
              : "GTEST / LOCAL REPLAY"
            : live
              ? "FINALIZED INDEX / POLLING EVERY 6 S"
              : "FINALIZED INDEX / MANUAL"}
        </small>
        <p>
          {fault ||
            (loading
              ? "Reading projection…"
              : !data
                ? isLab
                  ? "Run a session in Scheduler."
                  : "No connection verified. Inspect a job to query the index."
                : "Block " +
                  data.height +
                  " · " +
                  rows.length +
                  " matching receipts · " +
                  latest.length +
                  " jobs in view" +
                  (isLab ? "" : " · last fetched " + stamp))}
        </p>
        {data?.network && (
          <details>
            <summary>Indexed chain and program</summary>
            <p>
              Genesis {data.network.slice(0, 66)} · Program{" "}
              {data.network.slice(66)} · Cursor {data.hash}
            </p>
          </details>
        )}
      </div>
      {!data && !isLab && (
        <div className="guide">
          <h2>{archive ? "Verify a receipt" : "Follow a workflow"}</h2>
          <p>
            {archive
              ? "Find an owner, block height, hash or encoded receipt. Open an event to compare its stored bytes against decoded fields. Search applies to all indexed history."
              : "Start monitoring to poll the index every six seconds. The cursor is the last processed finalized block. A successful read does not guarantee the index is caught up."}
          </p>
          {local ? (
            <button
              onClick={() => {
                select("local");
                a(true);
              }}
            >
              Open local replay · {local.events.length} receipts
            </button>
          ) : (
            <a href="#scheduler">Run a local Wasm session ↗</a>
          )}
        </div>
      )}
      {data && (
        <>
          <p>
            {fault ? "Stale results · " : ""}Newest first ·{" "}
            {
              latest.filter((r) =>
                ["Unfunded", "Failed", "Unknown"].includes(r.phase),
              ).length
            }{" "}
            jobs need review in this selection
          </p>
          {!archive && rows.length > 0 && (
            <>
              <small>Dispatches remaining · oldest to newest</small>
              <div className="trace">
                {[...rows].reverse().map((r) => (
                  <span
                    key={r.block + "-" + r.ordinal}
                    style={{ height: 2 + r.remaining * 1.75 + "px" }}
                    title={"#" + r.block + " · " + r.remaining}
                  />
                ))}
              </div>
            </>
          )}
          {rows.map((r) => (
            <details className="receipt" key={r.block + "-" + r.ordinal}>
              <summary>
                #{r.block}.{r.ordinal} · Job {r.job} · <b>{r.phase}</b> · Step{" "}
                {r.step + 1} · {r.remaining} dispatches left ·{" "}
                {diagnostic(r, data.height)}
              </summary>
              <p>
                {inspect(r)} · This checks encoding only. Verify the event
                independently against its source.
              </p>
              <p>
                Owner {r.owner} · Generation {r.epoch} · {r.runs} cycles left ·{" "}
                {r.retries} retries
              </p>
              {r.slot != null && (
                <p>
                  Slot {r.slot} · Interval {r.interval} · Last dispatch{" "}
                  {operations[r.operation] ?? "None"} · Result{" "}
                  {["False", "True", "Busy"][r.outcome] ??
                    (r.outcome === 255 ? "No result" : "Uncertain")}
                </p>
              )}
              <code>
                Block hash {r.blockHash ?? "Unavailable"}
                <br />
                Message {r.message ?? "Unavailable"}
                <br />
                {r.raw}
              </code>
            </details>
          ))}
          {!live &&
            !isLab &&
            data.events.length > 0 &&
            data.events.length % 200 === 0 && (
              <button disabled={loading} onClick={() => read(true)}>
                Load older receipts
              </button>
            )}
        </>
      )}
    </div>
  );
}
