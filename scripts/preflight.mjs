import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { generateCodeHash } from "@gear-js/api";
const ids = {};
const checksums = readFileSync("reports/wasm.sha256", "utf8")
  .trim()
  .split("\n");
for (const name of ["chronos", "probe"]) {
  const path = "target/wasm32v1-none/release/" + name + ".wasm";
  const bytes = readFileSync(path);
  const digest = createHash("sha256").update(bytes).digest("hex");
  assert(checksums.includes(digest + "  " + path), "Artifact mismatch " + name);
  ids[name] = generateCodeHash(bytes);
  console.log(name, "code ID", ids[name]);
  const module = new WebAssembly.Module(bytes);
  const imports = WebAssembly.Module.imports(module);
  assert(!imports.some((i) => i.name === "gr_gas_available"));
  const exported = WebAssembly.Module.exports(module).map((e) => e.name);
  assert(imports.every((item) => item.module === "env"));
  assert(imports.some((item) => item.kind === "memory"));
  for (const n of ["init", "handle", "handle_reply"])
    assert(exported.includes(n));
  if (name === "chronos")
    for (const n of [
      "gr_reserve_gas",
      "gr_reservation_send",
      "gr_reply_deposit",
      "gr_reply_to",
    ])
      assert(imports.some((item) => item.name === n));
  console.log(
    name,
    bytes.length,
    "bytes · verified imports, entry points and local digest",
    digest,
  );
}
if (process.argv.includes("--network") || process.argv.includes("--pulse")) {
  const { RPC, GENESIS, PROGRAM, CODE, TARGET, TARGET_CODE, START } =
    process.env;
  assert.equal(RPC, "wss://testnet.vara.network");
  for (const id of [GENESIS, PROGRAM, CODE, TARGET, TARGET_CODE])
    assert(/^0x[0-9a-f]{64}$/.test(id || ""));
  assert.notEqual(PROGRAM, TARGET);
  assert.equal(CODE, ids.chronos);
  assert.equal(TARGET_CODE, ids.probe);
  assert(Number.isSafeInteger(+START) && +START > 0);
  const { GearApi } = await import("@gear-js/api");
  const api = await GearApi.create({ providerAddress: RPC });
  try {
    assert.equal(api.genesisHash.toHex(), GENESIS);
    assert.equal(await api.program.codeId(PROGRAM), CODE);
    assert.equal(await api.program.codeId(TARGET), TARGET_CODE);
    const finalized = await api.rpc.chain.getFinalizedHead();
    const head = await api.rpc.chain.getHeader(finalized);
    assert(head.number.toNumber() >= +START);
    const start = await api.rpc.chain.getBlockHash(+START);
    const events = await (await api.at(start)).query.system.events();
    console.log(
      "Read-only pins matched, finalized head",
      head.number.toString(),
      "archive records at start",
      events.length,
    );
    if (process.argv.includes("--pulse")) {
      const { OWNER, JOB, FROM, TO, QUEUE, TX } = process.env;
      for (const value of [OWNER, QUEUE, TX])
        assert.match(value || "", /^0x[0-9a-f]{64}$/);
      assert(/^\d{1,3}$/.test(JOB) && +JOB < 128);
      assert(
        Number.isSafeInteger(+FROM) &&
          Number.isSafeInteger(+TO) &&
          +FROM >= +START &&
          +FROM <= +TO &&
          +TO - +FROM <= 128 &&
          +TO <= head.number.toNumber(),
      );
      const { verifyPulse } = await import("./pulse.ts");
      const rows = [];
      let parent,
        queued = false;
      for (let block = +FROM; block <= +TO; block++) {
        const hash = await api.rpc.chain.getBlockHash(block);
        const header = await api.rpc.chain.getHeader(hash);
        assert.equal(header.number.toNumber(), block);
        assert.equal(header.hash.toHex(), hash.toHex());
        if (parent) assert.equal(header.parentHash.toHex(), parent);
        parent = hash.toHex();
        const records = await (await api.at(hash)).query.system.events();
        for (const [ordinal, { event, phase }] of Array.from(
          records,
        ).entries()) {
          if (event.section !== "gear") continue;
          if (
            event.method === "MessageQueued" &&
            event.data[0].toHex() === QUEUE
          ) {
            assert.equal(block, +FROM);
            assert.equal(event.data[1].toHex(), OWNER);
            assert.equal(event.data[2].toHex(), PROGRAM);
            assert(phase.isApplyExtrinsic);
            const signed = await api.rpc.chain.getBlock(hash);
            const tx =
              signed.block.extrinsics[phase.asApplyExtrinsic.toNumber()];
            assert.equal(tx.hash.toHex(), TX);
            assert.equal(tx.method.section, "gear");
            assert.equal(tx.method.method, "sendMessage");
            assert.equal(tx.args[0].toHex(), PROGRAM);
            assert.match(
              tx.args[1].toHex(),
              /^0x08[0-9a-f]{32}0005010300ffff$/,
            );
            assert.equal(tx.args[3].toString(), "0");
            queued = true;
          }
          if (event.method !== "UserMessageSent") continue;
          const m = event.data[0];
          if (m.source.toHex() !== PROGRAM || m.destination.toHex() !== OWNER)
            continue;
          const raw = m.payload.toHex();
          if (
            !raw.startsWith("0x4348") ||
            parseInt(raw.slice(8, 10), 16) !== +JOB
          )
            continue;
          assert(queued);
          rows.push({
            block,
            ordinal,
            blockHash: parent,
            raw,
            message: m.id.toHex(),
          });
        }
      }
      assert(queued);
      console.log(
        JSON.stringify(
          {
            GENESIS,
            PROGRAM,
            OWNER,
            QUEUE,
            TX,
            finalized: finalized.toHex(),
            receipts: verifyPulse(rows, +JOB),
          },
          null,
          2,
        ),
      );
    }
  } finally {
    await api.disconnect();
  }
} else
  console.log(
    "Offline checks only. No RPC, deployment, signing or network verification.",
  );
