// Only the built-in development pair. No wallet, endpoint or arbitrary calls accepted.
import { GearApi, decodeAddress } from "@gear-js/api";
import { createTestPairs } from "@polkadot/keyring/testingPairs";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { localRPC, localGenesis, admit } from "./network.mjs";
import { prepare, plan } from "./prepare-release.mjs";
import "./preflight.mjs";
assert.equal(process.argv[2], "--isolated-dev");
const file = "target/live/commissioning.json";
const api = await GearApi.create({ providerAddress: localRPC });
const { alice } = createTestPairs();
const random = (n) => "0x" + randomBytes(n).toString("hex");
const env = {
  RPC: localRPC,
  GENESIS: localGenesis,
  CHRONOS_NETWORK: "gear-dev",
  OWNER: decodeAddress(alice.address),
};
const hash = async (n) => (await api.rpc.chain.getBlockHash(n)).toHex();
try {
  await admit(api, env);
  const record = existsSync(file)
    ? JSON.parse(readFileSync(file))
    : {
        anchor: await hash(1),
        TARGET_SALT: random(20),
        PROGRAM_SALT: random(20),
        REQUEST_ID: random(16),
        transactions: [],
      };
  const save = () =>
    writeFileSync(file, JSON.stringify(record, null, 2) + "\n");
  assert(!record.pending, "Reconcile uncertain submission before continuing");
  Object.assign(env, {
    TARGET_SALT: record.TARGET_SALT,
    PROGRAM_SALT: record.PROGRAM_SALT,
    REQUEST_ID: record.REQUEST_ID,
  });
  env.TARGET = plan("probe", env).actor;
  env.PROGRAM = plan("chronos", env).actor;
  record.env = env;
  async function check() {
    const net = await admit(api, env);
    assert.equal(net.mode, "gear-dev");
    assert.equal(await hash(0), localGenesis);
    assert.equal(await hash(1), record.anchor);
    assert.equal(await hash(net.height), net.finalized);
    const rt = await api.rpc.state.getRuntimeVersion(net.finalized);
    assert.equal(rt.specName.toString(), "vara-testnet");
    assert.equal(rt.specVersion.toNumber(), 20200);
    const prev = record.transactions.at(-1);
    if (prev) {
      assert(prev.block <= net.height);
      assert.equal(await hash(prev.block), prev.hash);
    }
    return net;
  }
  async function send(stage, tx, destination, payload, minimum, gas) {
    assert(!tx.isSigned && tx.method.section === "gear");
    assert(
      ["uploadProgram", "createProgram", "sendMessage"].includes(
        tx.method.method,
      ),
    );
    const offset = tx.method.method === "sendMessage" ? 1 : 2;
    assert.equal(tx.args[offset].toHex(), payload);
    assert.equal(tx.args[offset + 2].toString(), "0");
    assert.equal(tx.args[offset + 1].toString(), gas);
    assert(BigInt(gas) <= 300000000000n);
    const identity = await check();
    record.pending = stage;
    save();
    const r = await new Promise((resolve, reject) => {
      let off;
      const timer = setTimeout(() => {
        off?.();
        reject(Error("Unknown finality"));
      }, 90000);
      tx.signAndSend(alice, (r) => {
        if (r.isError || r.dispatchError || r.internalError) {
          clearTimeout(timer);
          off?.();
          reject(Error(String(r.dispatchError || r.status)));
          return;
        }
        if (!r.status.isFinalized) return;
        clearTimeout(timer);
        off?.();
        resolve(r);
      }).then(
        (stop) => (off = stop),
        (e) => {
          clearTimeout(timer);
          reject(e);
        },
      );
    });
    const h = r.status.asFinalized,
      block = (await api.rpc.chain.getHeader(h)).number.toNumber();
    assert.equal(await hash(block), h.toHex());
    const q = r.events.find((x) => x.event.method === "MessageQueued")?.event
      .data;
    assert.equal(q[1].toHex(), env.OWNER);
    assert.equal(q[2].toHex(), destination);
    const event = {
      stage,
      identity,
      minimum,
      gas,
      payload,
      destination,
      block,
      hash: h.toHex(),
      tx: r.txHash.toHex(),
      queue: q[0].toHex(),
      fee: r.events
        .find((x) => x.event.method === "TransactionFeePaid")
        ?.event.data[1].toString(),
    };
    record.transactions.push(event);
    delete record.pending;
    save();
    console.log(stage, block, minimum, gas);
  }
  const done = (stage) => record.transactions.some((t) => t.stage === stage);
  for (const [stage, cap] of [
    ["probe", "2000000000"],
    ["chronos", "2000000000"],
    ["bind", "15000000000"],
    ["pulse", "42000000000"],
  ]) {
    if (done(stage)) continue;
    const { unsigned, minimum, actor, payload, destination } = await prepare(
      api,
      stage,
      { ...env, GAS: cap },
    );
    await send(
      stage,
      api.tx(unsigned),
      destination ?? actor,
      payload,
      minimum,
      cap,
    );
  }
  const create = (id, bytes) =>
    "0x08" + id.repeat(16) + Buffer.from(bytes).toString("hex");
  const checkpoint = (slot, delay, runs) => [
    10,
    slot,
    0,
    delay,
    runs,
    runs,
    14,
    255,
    255,
  ];
  const repeat = create("41", checkpoint(3, 3, 3));
  for (const [stage, payload] of [
    ["repeat", repeat],
    ["park", create("42", checkpoint(4, 24, 1))],
    ["halt", "0xf001"],
    ["snapshot", "0x0702"],
    ["unhalt", "0xf000"],
    ["resume", "0x0202"],
    ["cancelJob", create("43", checkpoint(5, 12, 1))],
    ["cancel", "0x0303"],
    ["uncertain", create("44", [0, 1, 1, 1, 5, 255, 255])],
    ["reconcile", "0x0b04"],
    ["resumeRepeat", "0x0201"],
    ["continuous", create("45", checkpoint(6, 2, 3))],
    ["lowGas", create("46", checkpoint(7, 2, 1))],
    ["refill", "0x0206"],
  ]) {
    if (done(stage)) continue;
    const minimum = (
      await api.program.calculateGas.handle(env.OWNER, env.PROGRAM, payload, 0)
    ).min_limit.toBigInt();
    const gas = stage === "lowGas" ? 20000000000n : (minimum * 13n + 9n) / 10n;
    const tx = api.tx.gear.sendMessage(env.PROGRAM, payload, gas, 0, true);
    await send(stage, tx, env.PROGRAM, payload, String(minimum), String(gas));
  }
  if (!done("duplicate")) {
    const reply = await api.message.calculateReply({
      origin: env.OWNER,
      destination: env.PROGRAM,
      payload: repeat,
      value: 0,
      gasLimit: 42000000000n,
      at: (await check()).finalized,
    });
    assert(reply.code.isError);
    await send(
      "duplicate",
      api.tx.gear.sendMessage(env.PROGRAM, repeat, 42000000000n, 0, true),
      env.PROGRAM,
      repeat,
      null,
      "42000000000",
    );
  }
} finally {
  await api.disconnect();
}
