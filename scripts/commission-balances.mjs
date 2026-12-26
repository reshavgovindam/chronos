// Read-only balance deltas across the observed local run, including gas refunds.
import { GearApi } from "@gear-js/api";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { localRPC, admit } from "./network.mjs";
const { env, anchor, transactions, head } = JSON.parse(
  readFileSync("reports/commission/finalized.json"),
);
const api = await GearApi.create({ providerAddress: localRPC });
try {
  const net = await admit(api, env);
  assert.equal(net.mode, "gear-dev");
  const hash = async (n) => (await api.rpc.chain.getBlockHash(n)).toHex();
  assert.equal(await hash(1), anchor);
  assert.equal(await hash(head.height), head.finalized);
  const checkpoints = [];
  for (const n of [
    transactions[0].block - 1,
    ...transactions.map((t) => t.block),
    head.height,
    net.height,
  ]) {
    const at = await hash(n),
      state = await api.at(at);
    const account = async (id) => {
      const { free, reserved, frozen } = (await state.query.system.account(id))
        .data;
      return {
        free: String(free),
        reserved: String(reserved),
        frozen: String(frozen),
      };
    };
    checkpoints.push({
      block: n,
      at,
      owner: await account(env.OWNER),
      registry: await account(env.TARGET),
      scheduler: await account(env.PROGRAM),
    });
  }
  const total = (c) => BigInt(c.owner.free) + BigInt(c.owner.reserved);
  const delta = total(checkpoints[0]) - total(checkpoints.at(-1));
  console.log(
    JSON.stringify(
      {
        localOnly: true,
        baseUnitsPerToken: "1000000000000",
        ownerBalanceDecrease: String(delta),
        checkpoints,
      },
      null,
      2,
    ),
  );
} finally {
  await api.disconnect();
}
