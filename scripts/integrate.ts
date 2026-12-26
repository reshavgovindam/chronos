// External caller. Launch Next with CHRONOS_LAB=1 on loopback.
import {
  practical,
  keyedCreate,
  hex,
  targetCommand,
  readRecord,
  decode,
} from "../sdk.ts";
import assert from "node:assert/strict";
const origin = "http://127.0.0.1:3000";
const bytes = keyedCreate(
  practical[0].plan,
  crypto.getRandomValues(new Uint8Array(16)),
);
const query = "30:" + hex(targetCommand(0)).slice(2);
const response = await fetch(origin + "/api/lab", {
  method: "POST",
  headers: { origin, "content-type": "application/json" },
  body: JSON.stringify(["300:" + hex(bytes).slice(2), "5", query, "5", query]),
});
assert.equal(response.status, 200);
const { events, records, failures, height, gas } = await response.json();
assert.deepEqual(failures, []);
assert.equal(records[0].member, true);
assert.equal(records[1].member, false);
assert.equal(decode(Buffer.from(events[0].raw.slice(2), "hex")).phase, "Done");
console.log({
  height,
  gas,
  active: records[0].member,
  expired: !records[1].member,
  phase: events[0].phase,
});
