import assert from "node:assert/strict";
import { decode } from "../sdk.ts";

export function verifyPulse(
  events: { block: number; ordinal: number; raw: string; message: string }[],
  job: number,
) {
  const rows = events.map((event) => {
    assert.match(event.raw, /^0x434801[0-9a-f]{28}$/);
    return { ...event, ...decode(Buffer.from(event.raw.slice(2), "hex")) };
  });
  assert.deepEqual(
    rows.map((r) => r.phase),
    ["Queued", "Pending", "Done"],
  );
  assert.deepEqual(
    rows.map((r) => r.remaining),
    [3, 2, 2],
  );
  assert.deepEqual(
    rows.map((r) => r.runs),
    [1, 1, 0],
  );
  const [q, p, d] = rows;
  assert.equal(new Set(rows.map((r) => r.message)).size, 3);
  for (const r of rows) {
    assert.equal(r.job, job);
    assert.equal(r.epoch, 1);
    assert.equal(r.step, 0);
    assert.equal(r.retries, 0);
  }
  assert.equal(q.due, q.block + 5);
  assert(p.block >= q.due);
  assert.equal(p.due, p.block + 32);
  assert.equal(d.due, p.due);
  assert(d.block > p.block || (d.block === p.block && d.ordinal > p.ordinal));
  return rows;
}
