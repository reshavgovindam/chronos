import { GearApi } from "@gear-js/api";
import { localRPC, localGenesis, admit } from "./network.mjs";
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
const api = await GearApi.create({ providerAddress: localRPC });
const check = () =>
  admit(api, {
    CHRONOS_NETWORK: "gear-dev",
    GENESIS: localGenesis,
    RPC: localRPC,
  });
try {
  const first = await check(),
    results = {};
  for (const [name, path, payload] of [
    ["registry", "target/wasm32v1-none/release/probe", "22".repeat(32)],
    [
      "scheduler",
      "target/wasm32v1-none/release/chronos",
      "22".repeat(32) + "01",
    ],
    [
      "pulseAdapter",
      "target/live/fixture",
      "08" + "33".repeat(16) + "0005010300ffff",
    ],
    [
      "repeatAdapter",
      "target/live/fixture",
      "08" + "33".repeat(16) + "0005040c00ffff",
    ],
  ]) {
    const gas = await api.program.calculateGas.initUpload(
      "0x" + "11".repeat(32),
      readFileSync(path + ".wasm"),
      "0x" + payload,
      0,
    );
    results[name] = gas.toJSON();
    console.error(name, results[name]);
  }
  await wait(8500);
  const last = await check();
  assert(last.height > first.height);
  console.log(JSON.stringify({ first, last, results }, null, 2));
} finally {
  await api.disconnect();
}
