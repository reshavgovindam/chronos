export type Step = [number, number, number];
export type Plan = {
  delay: number;
  runs: number;
  budget: number;
  slot?: number;
  steps: Step[];
};
export const operations = [
  "Confirm",
  "Reject condition",
  "Busy",
  "Increment",
  "Is count even?",
  "Invalid receipt",
  "Grant membership",
  "Expire membership",
  "Start cooldown",
  "Restore ability",
  "Open ballot",
  "Finalize vote",
  "Seal permit",
  "Release permit",
  "Write checkpoint",
  "Membership active?",
  "Start maintenance",
  "Recover service",
];
export const phases = [
  "Queued",
  "Paused",
  "Pending",
  "Done",
  "Failed",
  "Unknown",
  "Cancelled",
  "Unfunded",
];
export const actions = [
  "Create",
  "Pause",
  "Resume",
  "Cancel",
  "Reschedule",
  "Expire pending",
  "Recover missed wake",
  "Snapshot",
];
function range(n: number, min: number, max: number) {
  if (!Number.isInteger(n) || n < min || n > max)
    throw Error("Expected integer " + min + "–" + max);
  return n;
}
export function create(p: Plan) {
  if (
    !Array.isArray(p.steps) ||
    p.steps.some((n) => !Array.isArray(n) || n.length !== 3)
  )
    throw Error("Each node requires an operation and two edges");
  range(p.steps.length, 1, 8);
  return Uint8Array.from([
    ...(p.slot === undefined ? [] : [10, range(p.slot, 0, 31)]),
    0,
    range(p.delay, 1, 255),
    range(p.runs, 1, 8),
    range(p.budget, 1, 32),
    ...p.steps.flatMap(([op, t, f], i) => [
      range(op, 0, p.slot === undefined ? 5 : 17),
      ...[t, f].map((n) =>
        n === 255 ? n : range(n, i + 1, p.steps.length - 1),
      ),
    ]),
  ]);
}
export function control(action: number, id: number, delay?: number) {
  return Uint8Array.from([
    range(action, 1, 7),
    range(id, 0, 127),
    ...(action === 4 ? [range(delay!, 1, 255)] : []),
  ]);
}
export function hex(b: Uint8Array) {
  return "0x" + Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");
}
export function decode(b: Uint8Array) {
  if (
    !(
      (b.length === 17 && b[2] === 1) ||
      (b.length === 21 && b[2] === 2 && b[17] < 32 && b[18] > 0)
    ) ||
    b[0] !== 67 ||
    b[1] !== 72 ||
    b[3] > 127 ||
    b[5] > 7 ||
    b[6] > 8 ||
    b[7] > 32 ||
    b[8] > 2 ||
    !phases[b[4]]
  )
    throw Error("Invalid receipt");
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return {
    job: b[3],
    slot: b[17],
    interval: b[18],
    operation: b[19],
    outcome: b[20],
    phase: phases[b[4]],
    step: b[5],
    runs: b[6],
    remaining: b[7],
    retries: b[8],
    due: v.getUint32(9, true),
    epoch: v.getUint32(13, true),
  };
}
function recipe(
  name: string,
  steps: Step[],
  runs = 1,
): { name: string; plan: Plan } {
  return {
    name,
    plan: {
      delay: 5,
      runs,
      budget: Math.min(32, steps.length * runs * 3),
      steps,
    },
  };
}
function workflow(name: string, slot: number, steps: Step[], runs = 1) {
  const item = recipe(name, steps, runs);
  item.plan.slot = slot;
  return item;
}
export const practical = [
  workflow("Membership expiry", 0, [
    [6, 1, 255],
    [7, 255, 255],
  ]),
  workflow("Gaming cooldown", 1, [
    [8, 1, 255],
    [9, 255, 255],
  ]),
  workflow("Governance ballot", 2, [
    [10, 1, 255],
    [11, 2, 255],
    [14, 255, 255],
  ]),
  workflow("Recurring checkpoints", 3, [[14, 255, 255]], 4),
  workflow("Permit time lock", 4, [
    [12, 1, 255],
    [13, 255, 255],
  ]),
  workflow("Conditional access", 5, [
    [15, 1, 2],
    [14, 255, 255],
    [6, 255, 255],
  ]),
  workflow("Service recovery", 6, [
    [16, 1, 255],
    [17, 255, 255],
  ]),
];
export const templates = [
  recipe("Conditional counter", [
    [4, 1, 2],
    [3, 255, 255],
    [0, 255, 255],
  ]),
  recipe("Single pulse", [[0, 255, 255]]),
  recipe("Recurring pulse", [[0, 255, 255]], 4),
  recipe("Double increment", [
    [3, 1, 255],
    [3, 255, 255],
  ]),
  recipe("Fallback route", [
    [1, 255, 1],
    [0, 255, 255],
  ]),
  recipe("Backoff drill", [[2, 255, 255]]),
  recipe("Uncertain receipt", [[5, 255, 255]]),
  recipe(
    "Parity monitor",
    [
      [3, 1, 255],
      [4, 2, 255],
      [0, 255, 255],
    ],
    3,
  ),
  ...practical,
];
export function preview(p: Plan) {
  create(p);
  let time = 0,
    count = 0,
    index = 0,
    retry = 0,
    runs = p.runs;
  let member = 0,
    cooldown = 0,
    ballot = 0,
    lock = 0,
    maintenance = 0;
  const rows = [];
  for (let left = p.budget; left > 0; left--) {
    if (rows.length === 10) return { rows, state: "Unfunded" };
    time += retry ? 2 ** retry : p.delay;
    const [op, t, f] = p.steps[index];
    if (op === 3) count++;
    let yes = op === 4 ? count % 2 === 0 : op !== 1;
    const until = time + p.delay;
    switch (op) {
      case 6:
        member = until;
        break;
      case 7:
        yes = member > 0 && time >= member;
        if (yes) member = 0;
        break;
      case 8:
        yes = cooldown <= time;
        if (yes) cooldown = until;
        break;
      case 9:
        yes = cooldown > 0 && time >= cooldown;
        if (yes) cooldown = 0;
        break;
      case 10:
        yes = !ballot;
        if (yes) ballot = until;
        break;
      case 11:
        yes = false;
        break;
      case 12:
        yes = !lock;
        if (yes) lock = until;
        break;
      case 13:
        yes = lock > 0 && time >= lock;
        if (yes) lock = -1;
        break;
      case 15:
        yes = time < member;
        break;
      case 16:
        yes = !maintenance;
        if (yes) maintenance = until + 2;
        break;
      case 17:
        yes = maintenance > 0 && time >= maintenance;
        if (yes) maintenance = 0;
        break;
    }
    const busy = op === 2 || (op === 17 && maintenance > time);
    rows.push({
      time,
      index,
      result: op === 5 ? "Unknown" : busy ? "Busy" : yes ? "True" : "False",
    });
    if (op === 5) return { rows, state: "Unknown" };
    if (busy) {
      if (++retry > 2) break;
      continue;
    }
    retry = 0;
    index = yes ? t : f;
    if (index === 255) {
      if (!--runs) return { rows, state: "Done" };
      index = 0;
    }
  }
  return { rows, state: "Failed" };
}
export async function history(
  base: string,
  job?: number,
  filter: { phase?: string; q?: string; before?: string; view?: "jobs" } = {},
) {
  const params = new URLSearchParams();
  if (job !== undefined) params.set("job", String(range(job, 0, 127)));
  for (const [key, value] of Object.entries(filter))
    if (value) params.set(key, value);
  const r = await fetch(
    base + "/api/events" + (params.size ? "?" + params : ""),
    { cache: "no-store" },
  );
  if (!r.ok) throw Error("Finalized index unavailable");
  return r.json() as Promise<{
    height: number;
    network?: string;
    hash?: string;
    events: (ReturnType<typeof decode> & {
      block: number;
      owner: string;
      ordinal: number;
      raw?: string;
      blockHash?: string;
      message?: string;
    })[];
  }>;
}
export function keyedCreate(plan: Plan, key: Uint8Array) {
  if (key.length !== 16) throw Error("Expected 16-byte request ID");
  return Uint8Array.from([8, ...key, ...create(plan)]);
}
export function validate(plan: Plan) {
  const errors: string[] = [],
    warnings: string[] = [];
  try {
    create(plan);
  } catch (err) {
    errors.push(String(err));
    return { errors, warnings };
  }
  const seen = new Set<number>([0]);
  for (const [i, [, y, n]] of plan.steps.entries()) {
    if (!seen.has(i)) warnings.push("Step " + (i + 1) + " is unreachable");
    else {
      seen.add(y);
      seen.add(n);
    }
  }
  if (plan.budget < plan.runs)
    warnings.push("Dispatch cap cannot cover all cycles");
  if (
    plan.slot !== undefined &&
    plan.steps.some(([op]) => op === 10 || op === 12) &&
    plan.runs > 1
  )
    warnings.push("Ballots and permits can open only once per slot");
  return { errors, warnings };
}
export function targetCommand(slot: number, vote?: boolean) {
  range(slot, 0, 31);
  return Uint8Array.from(
    vote === undefined ? [252, slot] : [251, slot, Number(vote)],
  );
}
export function readRecord(b: Uint8Array) {
  if (b.length !== 32 || b[0] !== 82 || b[1] !== 1)
    throw Error("Invalid record");
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return {
    member: !!b[2],
    abilityReady: !!b[3],
    ballot: ["Unused", "Open", "Passed", "Rejected"][b[4]],
    yes: b[5],
    votes: b[6],
    released: !!b[7],
    membershipExpiry: view.getUint32(8, true),
    cooldownEnd: view.getUint32(12, true),
    voteDeadline: view.getUint32(16, true),
    unlockAt: view.getUint32(20, true),
    checkpoint: view.getUint32(24, true),
    maintenanceEnd: view.getUint32(28, true),
  };
}
export function bindScheduler(actor: string) {
  if (!/^0x[0-9a-fA-F]{64}$/.test(actor) || /^0x0+$/.test(actor))
    throw Error("Expected a nonzero 32-byte scheduler ID");
  return Uint8Array.from([
    253,
    ...actor
      .slice(2)
      .match(/../g)!
      .map((b) => parseInt(b, 16)),
  ]);
}
export function attachRequest(payload: string, key: string) {
  if (
    !/^0x(?:00|0a)(?:[\da-f]{2})+$/.test(payload) ||
    !/^([\da-f]{2}){16}$/.test(key)
  )
    throw Error("Invalid create payload or request ID");
  return "0x08" + key + payload.slice(2);
}

export const emergencyPause = (halt: boolean) =>
  Uint8Array.of(240, halt ? 1 : 0);
export const capacityQuery = () => Uint8Array.of(241, 0);
export const bindingQuery = () => Uint8Array.of(249);
export const reconcile = (job: number) => Uint8Array.of(11, range(job, 0, 127));
