import { admit } from "./network.mjs";
// No signer, submission or key material. One stage per invocation.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { GearApi, generateCodeHash, generateProgramId } from "@gear-js/api";
import { check, endpoint, genesis } from "./testnet-health.mjs";
import { bindScheduler, hex, keyedCreate, templates } from "../sdk.ts";

function pin(value, bytes = 32) {
  assert.match(value ?? "", new RegExp("^0x[0-9a-f]{" + bytes * 2 + "}$"));
  assert.notEqual(value, "0x" + "00".repeat(bytes));
  return value;
}
export function plan(stage, env) {
  assert(["probe", "chronos", "bind", "pulse"].includes(stage));
  const owner = pin(env.OWNER);
  const read = (name) =>
    readFileSync("target/wasm32v1-none/release/" + name + ".wasm");
  const targetCode = generateCodeHash(read("probe"));
  const code = generateCodeHash(read("chronos"));
  const targetSalt = pin(env.TARGET_SALT, 20);
  const target = generateProgramId(targetCode, targetSalt);
  const salt = pin(env.PROGRAM_SALT, 20);
  const actor = generateProgramId(code, salt);
  assert.notEqual(target, actor);
  if (stage === "probe")
    return {
      owner,
      actor: target,
      codeId: targetCode,
      salt: targetSalt,
      payload: actor,
    };
  assert.equal(pin(env.TARGET), target, "Unexpected registry ID");
  const base = { owner, target, targetCode, actor, codeId: code };
  if (stage === "chronos") return { ...base, salt, payload: target + "01" };
  assert.equal(pin(env.PROGRAM), actor, "Unexpected scheduler ID");
  if (stage === "bind")
    return { ...base, destination: target, payload: hex(bindScheduler(actor)) };
  return {
    ...base,
    destination: actor,
    payload: hex(
      keyedCreate(
        templates[1].plan,
        Buffer.from(pin(env.REQUEST_ID, 16).slice(2), "hex"),
      ),
    ),
  };
}
export async function prepare(api, stage, env) {
  if (env.CHRONOS_NETWORK === "gear-dev") await admit(api, env);
  else assert.equal(api.genesisHash.toHex(), genesis);
  const details = plan(stage, env);
  const {
    owner,
    actor,
    codeId,
    salt,
    payload,
    target,
    targetCode,
    destination,
  } = details;
  if (target) assert.equal(await api.program.codeId(target), targetCode);
  const estimates = api.program.calculateGas;
  let estimate, build;
  if (destination) {
    assert.equal(await api.program.codeId(actor), codeId);
    if (stage === "pulse") {
      const at = (await api.rpc.chain.getFinalizedHead()).toHex();
      const reply = await api.message.calculateReply({
        origin: owner,
        destination: target,
        payload: "0xf9",
        value: 0,
        gasLimit: 5_000_000_000n,
        at,
      });
      assert(
        reply.code.isSuccess && reply.payload.toHex() === "0x01",
        "Registry binding unconfirmed at finalized head",
      );
    }
    estimate = await estimates.handle(owner, destination, payload, 0);
    build = (gasLimit) =>
      api.message.send({
        destination,
        payload,
        value: 0,
        keepAlive: true,
        gasLimit,
      });
  } else {
    assert(
      !(await api.program.exists(actor)),
      "Actor already exists. Reconcile first.",
    );
    const existing = await api.code.exists(codeId);
    const code = readFileSync(
      "target/wasm32v1-none/release/" + stage + ".wasm",
    );
    assert.equal(generateCodeHash(code), codeId);
    estimate = existing
      ? await estimates.initCreate(owner, codeId, payload, 0)
      : await estimates.initUpload(owner, code, payload, 0);
    build = (gasLimit) => {
      const args = {
        initPayload: payload,
        salt,
        value: 0,
        keepAlive: true,
        gasLimit,
      };
      const result = existing
        ? api.program.create({ ...args, codeId })
        : api.program.upload({ ...args, code });
      assert.equal(result.programId, actor);
      return result.extrinsic;
    };
  }
  const min = estimate.min_limit.toBigInt();
  const padded = (min * 12n + 9n) / 10n;
  const floor =
    stage === "pulse"
      ? 42_000_000_000n
      : stage === "bind"
        ? 12_000_000_000n
        : 0n;
  const margin = padded > floor ? padded : floor;
  assert(min > 0n);
  if (!env.GAS)
    return {
      stage,
      ...details,
      minimum: String(min),
      withMargin: String(margin),
      status: "Estimate only. Set GAS for this stage.",
    };
  assert.match(env.GAS, /^[1-9][0-9]*$/);
  const gas = BigInt(env.GAS);
  assert(gas >= margin, "Below estimate plus 20 percent");
  const tx = build(gas);
  assert.equal(tx.isSigned, false);
  const unsigned = tx.toHex(),
    call = tx.method.toHex();
  const inclusionFee = (await tx.paymentInfo(owner)).partialFee.toString();
  return {
    stage,
    ...details,
    genesis: api.genesisHash.toHex(),
    specVersion: api.runtimeVersion.specVersion.toString(),
    finalizedHead: (await api.rpc.chain.getFinalizedHead()).toHex(),
    minimum: String(min),
    gas: env.GAS,
    value: "0",
    keepAlive: true,
    inclusionFee,
    method: tx.method.method,
    call,
    unsigned,
  };
}
if (import.meta.main) {
  const stage = process.argv[2];
  const env = process.env;
  assert.equal(env.GENESIS, genesis);
  assert.equal(env.RPC, endpoint);
  await import("./preflight.mjs");
  plan(stage, env);
  await check(endpoint);
  const api = await GearApi.create({ providerAddress: endpoint });
  try {
    console.log(JSON.stringify(await prepare(api, stage, env), null, 2));
  } finally {
    await api.disconnect();
  }
}
