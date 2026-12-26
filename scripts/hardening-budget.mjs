// All quantities use chain base units and upward rounding of the buffer.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const load = (name) =>
  JSON.parse(readFileSync("reports/hardening/" + name + ".json"));
const commission = process.argv.includes("--commission");
const chain = commission
    ? JSON.parse(readFileSync("reports/commission/mainnet.json"))
    : load("mainnet"),
  local = load("estimator"),
  sweep = load("pulse");
const ed = BigInt(chain.ed),
  price = BigInt(chain.price),
  unit = 10n ** 12n;
assert.equal(String(chain.properties.tokenDecimals), "12");
assert.equal(String(chain.properties.tokenSymbol), "VARA");
assert(
  chain.last.height > chain.first.height &&
    local.last.height > local.first.height,
);
const dec = (n) =>
  (n < 0n ? "-" : "") +
  String((n < 0n ? -n : n) / unit) +
  "." +
  String((n < 0n ? -n : n) % unit).padStart(12, "0");
const rows = chain.quotes.filter((q) =>
  ["probe", "chronos", "bind", "pulse"].includes(q.label),
);
assert.equal(new Set(rows.map((r) => r.label)).size, 4);
assert.equal(rows.length, 4);
if (commission) {
  const { transactions } = JSON.parse(
    readFileSync("reports/commission/finalized.json"),
  );
  for (const q of rows) {
    const t = transactions.find((t) => t.stage === q.label);
    assert.equal(q.limit, t.gas);
    assert(
      t.reply.code.success && BigInt(q.limit) * 5n >= 6n * BigInt(t.minimum),
    );
  }
}
const pulse = rows.find((r) => r.label === "pulse");
assert(
  BigInt(pulse.limit) * 5n >= 6n * BigInt(local.results.pulseAdapter.min_limit),
);
assert(
  sweep.some(
    (s) =>
      s.billions * 1e9 === Number(pulse.limit) &&
      s.phases.join() === "Queued,Pending,Done",
  ),
);
for (const artifact of chain.artifacts)
  assert(
    !artifact.exists &&
      readFileSync("reports/wasm.sha256", "utf8").includes(
        artifact.sha +
          "  target/wasm32v1-none/release/" +
          artifact.name +
          ".wasm",
      ),
  );
const total = (fn) => rows.reduce((n, r) => n + fn(r), 0n);
const fees = total((r) => BigInt(r.fee)),
  gas = total((r) => BigInt(r.limit) * price);
const gross = fees + gas + 3n * ed,
  buffer = (fees + gas + 4n) / 5n;
console.log(
  JSON.stringify(
    {
      denomination: "VARA",
      fees: dec(fees),
      gasCaps: dec(gas),
      pulseReservationIncluded: dec(26000000000n * price),
      twoProgramDepositsAndWallet: dec(3n * ed),
      gross: dec(gross),
      buffer: dec(buffer),
      withBuffer: dec(gross + buffer),
      shortfallVsSeven: dec(gross + buffer - 7n * unit),
    },
    null,
    2,
  ),
);
