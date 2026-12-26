"use client";
import { Mainnet } from "./mainnet";
import recording from "./recording.json";
import { Desk, withIntent } from "./desk";
import { Builder, Timing } from "./builder";
import { LabPanel, useLab, transitions, type PageData } from "./lab";
import { Explorer } from "./explorer";
import "./workspace.css";
import { Landing, rooms, Seal } from "./art";
import { useEffect, useState } from "react";
import {
  preview,
  actions,
  reconcile,
  emergencyPause,
  templates,
  operations,
  create,
  hex,
  control,
  history,
  validate,
} from "../sdk";
const showcase = process.env.NEXT_PUBLIC_SHOWCASE === "1";
export default function Studio() {
  const [p, set] = useState(templates[0].plan),
    [t, choose] = useState(0),
    [accounts, list] = useState<string[]>([]),
    [wallet, w] = useState(""),
    [job, j] = useState(0),
    [act, a] = useState(0),
    [status, s] = useState(""),
    [pos, move] = useState<Record<number, { x: number; y: number }>>({});
  const [room, r] = useState(0),
    [ready, loaded] = useState(false);
  useEffect(() => {
    function sync() {
      const hash = location.hash.slice(1).split("/")[0];
      r(
        Math.max(
          0,
          rooms.findIndex((x) => x.toLowerCase() === hash),
        ),
      );
      s("");
      if (hash !== "installation")
        window.scrollTo({ top: 0, behavior: "instant" });
    }
    sync();
    window.addEventListener("hashchange", sync);
    try {
      const draft = JSON.parse(localStorage.getItem("chronos.score") || "null");
      if (
        draft &&
        Number.isInteger(draft.t) &&
        templates[draft.t] &&
        draft.pos
      ) {
        create(draft.p);
        set(draft.p);
        choose(draft.t);
        move(draft.pos);
      }
    } catch {}
    loaded(true);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  useEffect(() => {
    if (ready)
      try {
        create(p);
        localStorage.setItem("chronos.score", JSON.stringify({ p, t, pos }));
      } catch {}
  }, [p, t, pos, ready]);
  function load(n: number) {
    choose(n);
    set(templates[n].plan);

    move({});
    a(0);
  }
  const session = useLab();
  const [networkJobs, jobs] = useState<PageData>();
  const [notice, report] = useState("");
  const [gas, limit] = useState(300);
  const steps = p.steps;
  const ticks = Math.min(
    10,
    p.budget,
    p.runs * steps.reduce((n, [op]) => n + ([2, 17].includes(op) ? 3 : 1), 0),
  );
  async function run(fn: () => Promise<string>) {
    try {
      s(await fn());
    } catch (err) {
      s(String(err));
    }
  }
  let payload = "";
  try {
    payload = hex(
      act === 11
        ? reconcile(job)
        : act === 240 || act === 241
          ? emergencyPause(act === 240)
          : act
            ? control(act, job, p.delay)
            : create(p),
    );
  } catch {}
  return (
    <main className={room ? "internal" : ""}>
      <header>
        <a href="#exhibition" className="brand">
          <Seal />
          CHRONOS
        </a>
        <nav>
          {rooms.slice(1).map((name, n) => (
            <a
              aria-current={room === n + 1 ? "page" : undefined}
              key={name}
              href={"#" + name.toLowerCase()}
            >
              {name}
            </a>
          ))}
        </nav>
        {showcase ? (
          <a href="https://github.com/reshavgovindam/chronos">
            Demo · Source ↗
          </a>
        ) : (
          <button
            onClick={() =>
              run(async () => {
                const ext = await import("@polkadot/extension-dapp");
                await ext.web3Enable("Chronos");
                const options = (await ext.web3Accounts()).map(
                  (x) => x.address,
                );
                list(options);
                w("");
                const account = options[0];
                if (!account) throw Error("No authorized extension account");
                if (options.length > 1) return "Choose a signing account below";
                w(account);
                return account;
              })
            }
          >
            {wallet ? wallet.slice(0, 10) + "…" : "Connect wallet ↗"}
          </button>
        )}
      </header>
      {showcase && (
        <output role="note">
          Public demo · Workflows run in local simulation. Mainnet transactions
          are disabled. Observatory and Archive show a recorded local Wasm run.
        </output>
      )}
      {showcase && <Mainnet />}
      <output role="status">{status}</output>
      {accounts.length > 0 && (
        <div className="tools">
          <label>
            Signing account{" "}
            <select
              style={{ maxWidth: "75vw" }}
              value={wallet}
              onChange={(e) => w(e.target.value)}
            >
              <option value="">Choose account</option>
              {accounts.map((addr) => (
                <option key={addr}>{addr}</option>
              ))}
            </select>
          </label>
          <button
            onClick={() => {
              list([]);
              w("");
              s("Account cleared in CHRONOS");
            }}
          >
            Disconnect
          </button>
        </div>
      )}
      {room === 0 ? (
        <Landing />
      ) : (
        <div className="mast">
          <div>
            <small>CHRONOS　 /　 ROOM 0{room}</small>
            <h1>
              {rooms[room]}
              <span>.</span>
            </h1>
          </div>
          <Seal variant={room} />
        </div>
      )}
      {room === 1 && (
        <Builder
          doc={{ p, t, pos }}
          apply={(doc) => {
            set(doc.p);
            move(doc.pos);
            choose(doc.t);
          }}
          schedule={() => {
            a(0);
            location.hash = "scheduler";
          }}
        />
      )}
      {room === 2 && (
        <div className="work">
          <div className="schedule">
            <div>
              <small>Current draft · based on</small>
              <h2>{templates[t].name}</h2>
              <p>{steps.map(([op]) => operations[op]).join(" / ")}</p>
              <a href="#studio">Edit in Studio ↗</a>
            </div>
            <Timing p={p} change={set} />
            <div>
              <label>
                Gas limit · billions
                <input
                  type="number"
                  min="10"
                  max="750"
                  value={gas}
                  onChange={(ev) => limit(+ev.target.value)}
                />
              </label>
              <p>
                Initial reservation estimate · {ticks * 26} billion gas for up
                to {ticks} calls, excluding overhead.{" "}
                {gas <= ticks * 26
                  ? "Selected limit cannot cover the reservation and overhead."
                  : ""}{" "}
                16 active jobs · 128 lifetime IDs · 32 resource slots. Funding
                covers up to 10 calls per window at 26 billion reserved gas per
                tick. Resume an underfunded job to refill. Up to {p.budget * 5}{" "}
                billion gas allocated to target calls per plan, plus scheduler
                overhead. Resume may require fresh funding.
              </p>
            </div>
          </div>
          {!payload && (
            <output>
              Invalid inputs. Use 1–255 blocks, 1–8 cycles, 1–32 dispatches and
              a valid job ID.
            </output>
          )}
          {showcase ? (
            <div className="lab">
              <small>Unsigned draft · local simulation only</small>
              {!validate(p).errors.length && (
                <details>
                  <summary>Simulate current workflow</summary>
                  <p>{preview(p).state} · simulated from empty state</p>
                  {preview(p).rows.map((step, i) => (
                    <p key={i}>
                      Block {step.time} · {operations[p.steps[step.index][0]]} ·{" "}
                      {step.result}
                    </p>
                  ))}
                </details>
              )}
              <p>
                Editing this plan does not change the recorded Membership expiry
                example.
              </p>
              <a href="#observatory">Explore five recorded receipts ↗</a>
            </div>
          ) : (
            <LabPanel
              session={session}
              p={p}
              gas={gas}
              valid={!validate(p).errors.length}
            />
          )}
          {!showcase && (
            <>
              {" "}
              <h2>Network commands</h2>
              <div className="tools">
                <button onClick={() => a(240)}>Prepare emergency pause</button>
                <button onClick={() => a(241)}>Prepare lift pause</button>
              </div>
              <p>
                Pausing stops queued work. Pending effects can settle. Resume
                individual jobs after lifting the pause.
              </p>
              <div className="tools">
                <button
                  onClick={async () => {
                    jobs(undefined);
                    report("Checking index…");
                    try {
                      const next = await history("", undefined, {
                        view: "jobs",
                      });
                      const pin = process.env.NEXT_PUBLIC_PROGRAM;
                      if (
                        pin &&
                        next.network !== process.env.NEXT_PUBLIC_GENESIS! + pin
                      )
                        throw Error("Network mismatch");
                      jobs(next);
                      report(
                        "Latest per job at finalized cursor " + next.height,
                      );
                    } catch (err) {
                      report(String(err));
                    }
                  }}
                >
                  Load indexed jobs
                </button>
                {notice}
              </div>
              {networkJobs?.events.map((row) => (
                <div className="jobrow" key={row.job}>
                  <b>
                    #{row.job} · {row.phase}
                  </b>
                  <span title={row.owner}>
                    {row.owner.slice(0, 12)}… · {row.remaining} calls left
                  </span>
                  {[...(transitions[row.phase] ?? []), 7].map((op) => (
                    <button
                      key={op}
                      disabled={
                        (op === 5 && networkJobs.height < row.due) ||
                        (op === 6 && networkJobs.height <= row.due + 32)
                      }
                      onClick={() => {
                        a(op);
                        j(row.job);
                      }}
                    >
                      Prepare {op === 11 ? "Reconcile" : actions[op]}
                    </button>
                  ))}
                </div>
              ))}
            </>
          )}
          <footer>
            <div>
              UNSIGNED MESSAGE
              <select
                aria-label="Network command"
                value={act}
                onChange={(ev) => a(+ev.target.value)}
              >
                <option value={11}>Reconcile</option>
                <option value={240}>Emergency pause</option>
                <option value={241}>Lift pause</option>
                {actions.map((x, k) => (
                  <option value={k} key={x}>
                    {x}
                  </option>
                ))}
              </select>
            </div>
            <label>
              Job
              <input
                type="number"
                min="0"
                max="127"
                value={job}
                onChange={(ev) => {
                  j(+ev.target.value);
                }}
              />
            </label>
            <code>{payload}</code>
            <button
              disabled={!payload}
              onClick={() =>
                run(async () => {
                  const message =
                    act === 0 ? withIntent(wallet, payload) : payload;
                  await navigator.clipboard.writeText(message);
                  return message === payload
                    ? "Payload copied"
                    : "Keyed command copied · " + message;
                })
              }
            >
              {act === 0 ? "Copy keyed command" : "Copy hex"}
            </button>
          </footer>
          <p>
            {act === 0
              ? showcase
                ? "Copy wraps the plan in a keyed command. Nothing is submitted."
                : "The hex above is the inner plan. Copy and wallet review wrap it in a keyed command. Connect first for the same request ID."
              : ""}{" "}
            Reschedule uses the block interval above. Block intervals are
            relative. Finalization and execution can occur later.
          </p>
        </div>
      )}
      {!showcase && (
        <Desk room={room} address={wallet} payload={payload} gas={gas} />
      )}
      {(room === 3 || room === 4) && (
        <Explorer
          key={room}
          archive={room === 4}
          local={showcase ? recording : session.data}
        />
      )}
      {room === 5 && (
        <div className="library">
          {templates
            .map(({ plan, name }, n) => ({ plan, name, n }))
            .sort((a, b) => Number(b.n >= 8) - Number(a.n >= 8))
            .map(({ plan, name, n }) => (
              <a key={name} href="#studio" onClick={() => load(n)}>
                <small>{String(n + 1).padStart(2, "0")}</small>
                <Seal variant={n} />
                <div>
                  <h2>{name}</h2>
                  {plan.slot != null && (
                    <small>
                      {plan.steps.map(([op]) => operations[op]).join(" → ")}
                    </small>
                  )}
                </div>
                <span>
                  {plan.slot == null ? "Diagnostic" : "Record " + plan.slot} ·{" "}
                  {plan.steps.length} steps / {plan.runs} cycles
                </span>
                ↗
              </a>
            ))}
        </div>
      )}
      {room === 6 && (
        <div className="manual">
          {[
            [
              "Lab",
              "Run a membership expiry against the local compiled contracts.",
              "node --experimental-strip-types scripts/integrate.ts",
            ],
            [
              "Bind",
              "Encode one-time scheduler authorization for the registry. Replace the argument with the scheduler actor ID.",
              'npm run cli -- bind "$SCHEDULER_ID"',
            ],
            [
              "Vote",
              "Encode an affirmative vote for an open ballot in record 2. Send to the registry.",
              "npm run cli -- vote 2 yes",
            ],
            [
              "Rehearse",
              "Preview the conditional counter locally.",
              "npm run cli -- preview 0",
            ],
            [
              "Encode",
              "Inspect the inner plan. Creating a job requires a unique 16-byte request ID.",
              "npm run cli -- encode 0",
            ],
            [
              "Control",
              "Prepare a pause for job zero. Only the creator can authorize it.",
              "npm run cli -- control 1 0",
            ],
            [
              "Read",
              "Request the latest finalized receipts from this instance.",
              "/api/events?job=0",
            ],
          ].map(([name, desc, cmd]) => (
            <div key={name}>
              <h2>{name}</h2>
              <p>{desc}</p>
              <code>{cmd}</code>
              <button
                onClick={() =>
                  run(async () => {
                    await navigator.clipboard.writeText(cmd);
                    return "Copied " + name;
                  })
                }
              >
                Copy
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="credit">
        CHRONOS　 /　 Reshav Govindam <a href="#exhibition">Exhibition ↑</a>
      </div>
    </main>
  );
}
