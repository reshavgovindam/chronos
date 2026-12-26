import assert from "node:assert/strict";
import { plan, prepare } from "../scripts/prepare-release.mjs";
import { genesis } from "../scripts/testnet-health.mjs";
const env = {
  OWNER: "0x" + "11".repeat(32),
  TARGET_SALT: "0x" + "22".repeat(20),
  PROGRAM_SALT: "0x" + "33".repeat(20),
  REQUEST_ID: "0x" + "44".repeat(16),
};
const probe = plan("probe", env);
env.TARGET = probe.actor;
const scheduler = plan("chronos", env);
env.PROGRAM = scheduler.actor;
assert.equal(probe.payload, scheduler.actor);
assert.equal(scheduler.payload, env.TARGET + "01");
assert.equal(plan("bind", env).payload, "0xfd" + env.PROGRAM.slice(2));
assert.equal(
  plan("pulse", env).payload,
  "0x08" + env.REQUEST_ID.slice(2) + "0005010300ffff",
);
assert.throws(() => plan("bind", { ...env, PROGRAM: env.TARGET }));
const estimate = async () => ({ min_limit: { toBigInt: () => 51n } });
function mock(method, args) {
  assert.equal(args.value, 0);
  assert.equal(args.keepAlive, true);
  assert.equal(
    args.gasLimit,
    method === "sendMessage"
      ? args.payload.startsWith("0xfd")
        ? 12000000000n
        : 42000000000n
      : 62n,
  );
  return {
    isSigned: false,
    toHex: () => "fixture",
    method: { method, toHex: () => "fixture" },
    paymentInfo: async () => ({ partialFee: 5 }),
  };
}
const api = {
  genesisHash: { toHex: () => genesis },
  runtimeVersion: { specVersion: 1 },
  rpc: {
    chain: { getFinalizedHead: async () => ({ toHex: () => "fixture" }) },
  },
  code: { exists: async (id) => id === scheduler.codeId },
  program: {
    codeId: async (id) =>
      id === probe.actor ? probe.codeId : scheduler.codeId,
    exists: async () => false,
    calculateGas: {
      initUpload: estimate,
      initCreate: estimate,
      handle: estimate,
    },
    upload: (args) => ({
      programId: probe.actor,
      extrinsic: mock("uploadProgram", args),
    }),
    create: (args) => ({
      programId: scheduler.actor,
      extrinsic: mock("createProgram", args),
    }),
  },
  message: {
    calculateReply: async ({ at, destination, payload }) => {
      assert.equal(at, "fixture");
      assert.equal(destination, env.TARGET);
      assert.equal(payload, "0xf9");
      return { code: { isSuccess: true }, payload: { toHex: () => "0x01" } };
    },
    send: (args) => mock("sendMessage", args),
  },
};
for (const [stage, method] of Object.entries({
  probe: "uploadProgram",
  chronos: "createProgram",
  bind: "sendMessage",
  pulse: "sendMessage",
})) {
  const gas =
    stage === "bind" ? "12000000000" : stage === "pulse" ? "42000000000" : "62";
  assert.equal((await prepare(api, stage, env)).withMargin, gas);
  await assert.rejects(prepare(api, stage, { ...env, GAS: "61" }));
  assert.equal(
    (await prepare(api, stage, { ...env, GAS: gas })).method,
    method,
  );
}
await assert.rejects(
  prepare({ ...api, genesisHash: { toHex: () => env.OWNER } }, "probe", env),
);
await assert.rejects(
  prepare(
    {
      ...api,
      message: {
        calculateReply: async () => ({
          code: { isSuccess: true },
          payload: { toHex: () => "0x00" },
        }),
      },
    },
    "pulse",
    env,
  ),
  /unconfirmed/,
);
console.log(
  "PASS offline stage payloads, actor pins, mock fees, gas margin and genesis rejection",
);
