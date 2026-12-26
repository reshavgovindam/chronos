// Read-only quotation. No wallet, signature provider, dispatch or submission.
import { GearApi, generateCodeHash, generateProgramId } from "@gear-js/api";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
const endpoint = "wss://rpc.vara.network",
  genesis =
    "0xfe1b4c55fd4d668101126434206571a7838a8b6b93a6d1b95d607e78e6c53763";
// Quote byte lengths only. Never send the private candidate to a public RPC.
const local = JSON.parse(
  readFileSync("reports/hardening/estimator.json"),
).results;
const commissioning = process.argv.includes("--commission");
const api = await GearApi.create({ providerAddress: endpoint });
const origin = "0x" + "11".repeat(32);
const out = {
  basis:
    "Zero-filled upload size proxies, local initialization estimates, unsigned paymentInfo",
  endpoint,
  genesis,
  at: new Date().toISOString(),
  artifacts: [],
  quotes: [],
};
try {
  assert.equal(api.genesisHash.toHex(), genesis);
  assert.equal(String(await api.rpc.system.chain()), "Vara Network");
  assert.equal(String(await api.rpc.system.chainType()), "Live");
  assert.equal(api.specName, "vara");
  out.properties = JSON.parse(
    JSON.stringify(await api.rpc.system.properties()),
  );
  assert.equal(String(out.properties.tokenSymbol), "VARA");
  assert.equal(String(out.properties.tokenDecimals), "12");
  out.health = (await api.rpc.system.health()).toJSON();
  assert(!out.health.isSyncing && out.health.peers > 0);
  out.runtime = api.specVersion;
  out.ed = api.consts.balances.existentialDeposit.toString();
  out.price = api.valuePerGas.toString();
  out.blockLimit = api.blockGasLimit.toString();
  out.scheduler = Object.fromEntries(
    Object.entries(api.consts.gearScheduler).map(([k, v]) => [k, v.toString()]),
  );
  const head = async () => {
    const hash = await api.rpc.chain.getFinalizedHead(),
      h = await api.rpc.chain.getHeader(hash);
    assert.equal(hash.toHex(), h.hash.toHex());
    assert.equal(
      (await api.rpc.chain.getBlockHash(h.number)).toHex(),
      hash.toHex(),
    );
    const time = (await api.query.timestamp.now.at(hash)).toNumber();
    assert(Math.abs(Date.now() - time) < 120000);
    return {
      height: h.number.toNumber(),
      hash: hash.toHex(),
      time: new Date(time).toISOString(),
    };
  };
  out.first = await head();
  async function fee(label, tx, limit) {
    assert(!tx.isSigned);
    // Polkadot.js queryInfo uses a placeholder for encoded length. No keypair exists.
    const info = await tx.paymentInfo(origin, { nonce: 0 });
    out.quotes.push({
      label,
      limit: limit.toString(),
      fee: info.partialFee.toString(),
      callBytes: tx.method.encodedLength,
    });
  }
  let target, program;
  const root = process.argv[2] || ".",
    sums = readFileSync(root + "/reports/wasm.sha256", "utf8");
  for (const name of ["probe", "chronos"]) {
    const path = "target/wasm32v1-none/release/" + name + ".wasm";
    const bytes = readFileSync(root + "/" + path);
    const sha = createHash("sha256").update(bytes).digest("hex");
    assert(sums.includes(sha + "  " + path));
    const id = generateCodeHash(bytes),
      salt = "0x" + "22".repeat(20),
      actor = generateProgramId(id, salt);
    const payload = target ? target + "01" : "0x" + "44".repeat(32);
    if (name === "probe") target = actor;
    else program = actor;
    const exists = await api.code.exists(id);
    const entry = { name, bytes: bytes.length, sha, id, exists };
    out.artifacts.push(entry);
    assert(!exists);
    entry.localGas = local[name === "probe" ? "registry" : "scheduler"];
    const limit = commissioning
      ? 2000000000n
      : BigInt(entry.localGas.min_limit) * 2n;
    const tx = exists
      ? api.tx.gear.createProgram(id, salt, payload, limit, 0, true)
      : api.tx.gear.uploadProgram(
          Array(bytes.length).fill(0),
          salt,
          payload,
          limit,
          0,
          true,
        );
    await fee(name, tx, limit);
  }
  for (const [label, to, payload, gas] of [
    [
      "bind",
      target,
      "0xfd" + program.slice(2),
      commissioning ? 15000000000n : 12000000000n,
    ],
    [
      "pulse",
      program,
      "0x08" + "33".repeat(16) + "0005010300ffff",
      42000000000n,
    ],
    [
      "pulse60",
      program,
      "0x08" + "33".repeat(16) + "0005010300ffff",
      60000000000n,
    ],
  ]) {
    await fee(label, api.tx.gear.sendMessage(to, payload, gas, 0, true), gas);
  }
  await wait(11000);
  out.last = await head();
  assert(out.last.height > out.first.height);
  assert.equal(api.specVersion, out.runtime);
  console.log(JSON.stringify(out, null, 2));
} finally {
  await api.disconnect();
}
