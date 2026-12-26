import { it, expect } from "vitest";
import { templates, create, preview, decode, control } from "../sdk";
it("recipes", () =>
  expect(templates.map((t) => preview(t.plan).state)).toEqual([
    "Done",
    "Done",
    "Done",
    "Done",
    "Done",
    "Failed",
    "Unknown",
    "Done",
    "Done",
    "Done",
    "Done",
    "Done",
    "Done",
    "Done",
    "Done",
  ]));
it("rejects cycles and malformed messages", () => {
  expect(() =>
    create({ ...templates[0].plan, steps: [[1, 0, 255]] }),
  ).toThrow();
  expect(() => decode(new Uint8Array(17))).toThrow();
  expect(() => control(9, 1)).toThrow();
});
it("backoff", () =>
  expect(preview(templates[5].plan).rows.map((r) => r.time)).toEqual([
    5, 7, 11,
  ]));
import { gasLimit, hash } from "../app/wallet";
import { keyedCreate } from "../sdk";
it("checks deployment pins", () => {
  expect(() => hash("0xbad")).toThrow();
  expect(() => hash()).toThrow();
  expect(hash("0x" + "aa".repeat(32))).toHaveLength(66);
});
it("requires gas headroom with integer rounding", () => {
  expect(() => gasLimit(11n, 13n)).toThrow();
  expect(gasLimit(11n, 14n)).toBe(14n);
});
it("restricts request IDs", () => {
  const p = templates[0].plan;
  expect(() => keyedCreate(p, new Uint8Array(15))).toThrow();
  expect(keyedCreate(p, new Uint8Array(16)).slice(17)).toEqual(create(p));
});
it("rejects invalid bounds before byte truncation", () => {
  for (const delay of [0, 256, 1.5, NaN])
    expect(() => create({ ...templates[0].plan, delay })).toThrow();
});
it("reads unsigned little endian receipt heights", () => {
  const event = decode(
    Uint8Array.from([67, 72, 1, 0, 2, 0, 1, 0, 0, 3, 0, 0, 128, 2, 0, 0, 0]),
  );
  expect(event.due).toBe(2147483651);
  expect(event.phase).toBe("Pending");
});
import { vi } from "vitest";
import { review } from "../app/wallet";
it("checks destination, zero value, wallet handoff and finalized queue status with an isolated adapter", async () => {
  const pin = networks["gear-dev"].genesis;
  vi.stubEnv("NEXT_PUBLIC_NETWORK", "gear-dev");
  vi.stubEnv("NEXT_PUBLIC_GENESIS", pin);
  vi.stubEnv("NEXT_PUBLIC_PROGRAM", pin);
  vi.stubEnv("NEXT_PUBLIC_CODE", pin);
  vi.stubEnv("NEXT_PUBLIC_GAS", "100");
  const disconnect = vi.fn(),
    off = vi.fn();
  const signPayload = vi.fn(async () => ({ signature: "fixture" }));
  let method = "0x0100",
    destination = pin;
  const send = vi.fn(() => ({
    method: { toHex: () => "0x0100" },
    paymentInfo: async () => ({ partialFee: 5 }),
    signAndSend: async (
      _a: string,
      options: { signer: { signPayload: (p: unknown) => Promise<unknown> } },
      cb: (result: unknown) => void,
    ) => {
      await options.signer.signPayload({
        address: _a,
        genesisHash: pin,
        method,
      });
      cb({
        txHash: { toHex: () => pin },
        status: { isFinalized: true, asFinalized: { toHex: () => pin } },
        events: [
          {
            event: {
              section: "gear",
              method: "MessageQueued",
              data: [pin, pin, destination].map((value) => ({
                toHex: () => value,
              })),
            },
          },
        ],
      });
      return off;
    },
  }));
  const api = {
    specName: "vara-testnet",
    specVersion: 20200,
    rpc: {
      chain: { getBlockHash: async () => ({ toHex: () => pin }) },
      system: {
        chain: async () => "Development",
        chainType: async () => "Development",
        health: async () => ({
          toJSON: () => ({ isSyncing: false, peers: 0 }),
        }),
        properties: async () => ({}),
      },
    },
    genesisHash: { toHex: () => pin },
    program: {
      codeId: async () => pin,
      calculateGas: {
        handle: async () => ({ min_limit: { toBigInt: () => 50n } }),
      },
    },
    message: { send },
    disconnect,
  };
  vi.doMock("@gear-js/api", () => ({
    GearApi: { create: async () => api },
    decodeAddress: () => pin,
  }));
  vi.doMock("@polkadot/extension-dapp", () => ({
    web3FromAddress: async () => ({ signer: { signPayload } }),
  }));
  try {
    const quote = await review("mock", "0x0100");
    expect(send).toHaveBeenCalledWith({
      destination: pin,
      payload: "0x0100",
      value: 0,
      keepAlive: true,
      gasLimit: 100n,
    });
    expect(await quote.submit()).toContain("Finalized queue message");
    await expect(quote.submit()).rejects.toThrow("Review transaction again");
    await quote.close();
    expect(off).toHaveBeenCalledOnce();
    vi.stubEnv("NEXT_PUBLIC_CODE", "0x" + "22".repeat(32));
    await expect(review("mock", "0x0100")).rejects.toThrow(
      "Deployment mismatch",
    );
    expect(send).toHaveBeenCalledOnce();
    vi.stubEnv("NEXT_PUBLIC_CODE", pin);
    method = "0x0200";
    const altered = await review("mock", "0x0100");
    await expect(altered.submit()).rejects.toThrow("inconsistent");
    await altered.close();
    expect(signPayload).toHaveBeenCalledOnce();
    method = "0x0100";
    destination = "0x" + "33".repeat(32);
    const unrelated = await review("mock", "0x0100");
    expect(await unrelated.submit()).toContain("without queue confirmation");
    await unrelated.close();
  } finally {
    vi.unstubAllEnvs();
    vi.doUnmock("@gear-js/api");
    vi.doUnmock("@polkadot/extension-dapp");
  }
});
import { practical, readRecord, targetCommand, validate } from "../sdk";
import { readFileSync } from "node:fs";
it("matches every practical Wasm fixture", () => {
  expect(
    practical.map((x) => Array.from(create(x.plan)).join(" ")).join("\n") +
      "\n",
  ).toBe(readFileSync("tests/practical.txt", "utf8"));
  expect(preview(practical[6].plan).rows.map((r) => r.result)).toEqual([
    "True",
    "Busy",
    "True",
  ]);
});
it("rejects invalid resources, damaged receipts and illegal routes", () => {
  for (const slot of [-1, 32, 1.1]) expect(() => targetCommand(slot)).toThrow();
  expect(() => readRecord(new Uint8Array(32))).toThrow();
  expect(() => decode(new Uint8Array(21))).toThrow();
  expect(
    validate({ ...templates[0].plan, steps: [[0, 0, 255]] }).errors,
  ).toHaveLength(1);
  expect(
    validate({
      ...templates[0].plan,
      steps: [
        [0, 255, 255],
        [1, 255, 255],
      ],
    }).warnings,
  ).toHaveLength(1);
});
import { bindScheduler, attachRequest, hex } from "../sdk";
it("matches wallet and SDK keyed payloads and rejects blank scheduler bindings", () => {
  const k = new Uint8Array(16);
  const p = practical[0].plan;
  expect(attachRequest(hex(create(p)), hex(k).slice(2))).toEqual(
    hex(keyedCreate(p, k)),
  );
  expect(() => bindScheduler("0x" + "00".repeat(32))).toThrow();
  expect(bindScheduler("0x" + "11".repeat(32))).toHaveLength(33);
  expect(targetCommand(2, true)).toEqual(new Uint8Array([251, 2, 1]));
});
import { verifyPulse } from "../scripts/pulse";
it("requires a complete ordered single pulse and rejects early or duplicated execution", () => {
  const rows = [
    "0x4348010000000103006900000001000000",
    "0x4348010002000102008900000001000000",
    "0x4348010003000002008900000001000000",
  ].map((raw, i) => ({
    raw,
    block: i ? 105 : 100,
    ordinal: i,
    message: String(i),
  }));
  expect(verifyPulse(rows, 0)[2].phase).toBe("Done");
  expect(() => verifyPulse(rows.slice(1), 0)).toThrow();
  expect(() => verifyPulse([...rows, rows[2]], 0)).toThrow();
  expect(() => verifyPulse(rows, 1)).toThrow();
  expect(() =>
    verifyPulse([rows[0], { ...rows[1], block: 104 }, rows[2]], 0),
  ).toThrow();
});
import { emergencyPause, capacityQuery, bindingQuery, reconcile } from "../sdk";
it("gates recovery and bounded refill", () => {
  expect(hex(emergencyPause(true))).toBe("0xf001");
  expect(hex(emergencyPause(false))).toBe("0xf000");
  expect(hex(capacityQuery())).toBe("0xf100");
  expect(hex(bindingQuery())).toBe("0xf9");
  expect(hex(reconcile(127))).toBe("0x0b7f");
  expect(() => reconcile(128)).toThrow();
  expect(
    preview({
      delay: 2,
      runs: 6,
      budget: 12,
      steps: [
        [0, 1, 255],
        [3, 255, 255],
      ],
    }).state,
  ).toBe("Unfunded");
});

import { networks, transferable, vara, identity } from "../app/network";
it("refuses public and Mainnet transaction paths before provider access", async () => {
  for (const profile of ["mainnet", "unknown", ""]) {
    vi.stubEnv("NEXT_PUBLIC_NETWORK", profile);
    await expect(review("address", "0xf001")).rejects.toThrow("disabled");
  }
  vi.stubEnv("NEXT_PUBLIC_NETWORK", "gear-dev");
  vi.stubEnv("NEXT_PUBLIC_SHOWCASE", "1");
  await expect(review("address", "0xf001")).rejects.toThrow("disabled");
  vi.unstubAllEnvs();
});
it("keeps the deposit and handles overlapping holds using integer balances", () => {
  expect(transferable(10n, 2n, 7n, 1n)).toBe(5n);
  expect(transferable(10n, 0n, 0n, 1n)).toBe(9n);
  expect(transferable(3n, 0n, 8n, 1n)).toBe(0n);
  expect(vara(1234567890123n)).toBe("1.234567890123 VARA");
});
it("rejects chain switches and unhealthy peers", async () => {
  let peers = 5,
    genesis: string = networks.mainnet.genesis;
  const api = {
    specName: "vara",
    genesisHash: { toHex: () => networks.mainnet.genesis },
    rpc: {
      chain: { getBlockHash: async () => ({ toHex: () => genesis }) },
      system: {
        chain: async () => "Vara Network",
        chainType: async () => "Live",
        health: async () => ({ toJSON: () => ({ peers, isSyncing: false }) }),
        properties: async () => ({
          tokenSymbol: ["VARA"],
          tokenDecimals: [12],
        }),
      },
    },
  } as unknown as Parameters<typeof identity>[0];
  await identity(api, "mainnet");
  genesis = networks.testnet.genesis;
  await expect(identity(api, "mainnet")).rejects.toThrow();
  genesis = networks.mainnet.genesis;
  peers = 0;
  await expect(identity(api, "mainnet")).rejects.toThrow();
});
import { limit } from "../app/rate";
it("bounds concurrent API use and recovers in the next interval", () => {
  const allowed = limit(3, 1000);
  expect([1, 2, 3, 4].map(() => allowed(1000))).toEqual([
    true,
    true,
    true,
    false,
  ]);
  expect(allowed(2000)).toBe(true);
});
