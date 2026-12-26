// In-memory gTest only. No node, signing key or network.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { hex, keyedCreate, templates, decode } from "../sdk.ts";
import { verifyPulse } from "./pulse.ts";
const cwd = process.argv[2] || ".";
const command = hex(
  keyedCreate(templates[1].plan, new Uint8Array(16).fill(17)),
).slice(2);
const rows = [];
for (const billions of [
  20, 34, 36, 38, 40, 41, 42, 43, 44, 45, 50, 60, 75, 100, 300,
]) {
  const text = execFileSync(
    "./target/debug/examples/lab",
    [billions + ":" + command, "15"],
    { cwd, encoding: "utf8" },
  );
  const events = [];
  let spent;
  for (const line of text.trim().split("\n")) {
    const [type, h, i, message, raw] = line.split(" ");
    assert.notEqual(type, "failed");
    if (type === "event")
      events.push({ block: +h, ordinal: +i, message, raw: "0x" + raw });
    if (type === "end") spent = +i;
  }
  const phases = events.map(
    (e) => decode(Buffer.from(e.raw.slice(2), "hex")).phase,
  );
  if (phases.at(-1) === "Done") verifyPulse(events, 0);
  if (billions >= 42) assert.equal(phases.at(-1), "Done");
  if (billions <= 20) assert.equal(phases.at(-1), "Unfunded");
  rows.push({
    billions,
    spent,
    phases,
    events: billions === 42 ? events : undefined,
  });
}
console.log(JSON.stringify(rows, null, 2));
