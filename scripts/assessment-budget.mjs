// Integer-only funding model. No RPC or account access.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const read = (name) =>
  JSON.parse(readFileSync("reports/live/" + name + ".json"));
const chain = read("mainnet"),
  local = read("development");
const ed = BigInt(chain.ed),
  price = BigInt(chain.price);
const unit = 10n ** 12n;
const decimal = (n) => n / unit + "." + String(n % unit).padStart(12, "0");
assert.equal(String(chain.properties.tokenDecimals), "12");
assert.equal(chain.price, local.price);
assert(chain.last.height > chain.first.height);
const q = Object.fromEntries(chain.quotes.map((v) => [v.label, v]));
const cap = (t) => BigInt(t.limit) * price,
  fee = (t) => BigInt(t.fee);
const uploads = chain.artifacts.reduce(
  (s, a) => s + BigInt(a.gas.min_limit) * price,
  0n,
);
const bind =
  BigInt(local.transactions.find((t) => t.stage === "bind").minimum) * price;
const init = fee(q.probe) + fee(q.chronos) + uploads + 3n * ed;
const result = {
  twoUploadsAtMinimumWithWallet: decimal(init),
  bindGasProxy: decimal(bind),
  scenarios: {},
};
for (const label of ["pulse60", "pulse"]) {
  const stages = [q.probe, q.chronos, q.bind, q[label]];
  const fees = stages.reduce((s, t) => s + fee(t), 0n);
  const gas = stages.reduce((s, t) => s + cap(t), 0n);
  const funds = fees + gas + 3n * ed;
  const safety = (fees + gas + 4n) / 5n;
  const sequential = 3n * ed + fees + uploads + bind + cap(q[label]);
  assert(fees + 3n * ed > 7n * unit);
  result.scenarios[label] = {
    fees: decimal(fees),
    gasCaps: decimal(gas),
    depositsPlusWallet: decimal(3n * ed),
    gross: decimal(funds),
    sequentialAfterEstimatedRefunds: decimal(sequential),
    buffer: decimal(safety),
    withBuffer: decimal(funds + safety),
    shortfallVsSeven: decimal(funds + safety - 7n * unit),
  };
}
console.log(JSON.stringify(result, null, 2));
