import type { GearApi } from "@gear-js/api";
export const networks = {
  "gear-dev": {
    url: "ws://127.0.0.1:19944",
    genesis:
      "0xd6409f9c999de2fee1f4c8787fecab2533d8ff20fe7649614ed80415b9cc7129",
    chain: "Development",
    runtime: "vara-testnet",
    kind: "Development",
  },
  testnet: {
    url: "wss://testnet.vara.network",
    genesis:
      "0x525639f713f397dcf839bd022cd821f367ebcf179de7b9253531f8adbe5436d6",
    chain: "Vara Network Testnet",
    runtime: "vara",
    kind: "Live",
  },
  mainnet: {
    url: "wss://rpc.vara.network",
    genesis:
      "0xfe1b4c55fd4d668101126434206571a7838a8b6b93a6d1b95d607e78e6c53763",
    chain: "Vara Network",
    runtime: "vara",
    kind: "Live",
  },
} as const;
export function transferable(
  free: bigint,
  reserved: bigint,
  frozen: bigint,
  ed: bigint,
) {
  if ([free, reserved, frozen, ed].some((x) => x < 0n))
    throw Error("Invalid balance");
  const floor = frozen - reserved > ed ? frozen - reserved : ed;
  return free > floor ? free - floor : 0n;
}
export const vara = (n: bigint) =>
  (n / 1000000000000n).toLocaleString("en-US") +
  "." +
  String(n % 1000000000000n)
    .padStart(12, "0")
    .replace(/0{1,10}$/, "") +
  " VARA";
export async function identity(api: GearApi, name: keyof typeof networks) {
  const pin = networks[name],
    { system, chain } = api.rpc;
  const [genesis, title, kind, health, props] = await Promise.all([
    chain.getBlockHash(0),
    system.chain(),
    system.chainType(),
    system.health(),
    system.properties(),
  ]);
  const info = health.toJSON(),
    asset = JSON.parse(JSON.stringify(props));
  if (
    api.genesisHash.toHex() !== pin.genesis ||
    genesis.toHex() !== pin.genesis ||
    String(title) !== pin.chain ||
    String(kind) !== pin.kind ||
    api.specName !== pin.runtime ||
    info.isSyncing !== false ||
    (name === "gear-dev"
      ? Number(info.peers) !== 0
      : !(Number(info.peers) > 0)) ||
    (name === "mainnet" &&
      (String(asset.tokenSymbol) !== "VARA" ||
        String(asset.tokenDecimals) !== "12"))
  )
    throw Error("Network identity or health check failed");
}
export async function observe(api: GearApi, address: string) {
  await identity(api, "mainnet");
  const { chain } = api.rpc,
    hash = await chain.getFinalizedHead(),
    header = await chain.getHeader(hash);
  if (
    header.hash.toHex() !== hash.toHex() ||
    (await chain.getBlockHash(header.number.toNumber())).toHex() !==
      hash.toHex()
  )
    throw Error("Unverified header");
  const state = await api.at(hash);
  const time = (await state.query.timestamp.now()).toNumber();
  if (!Number.isSafeInteger(time) || Math.abs(Date.now() - time) > 120000)
    throw Error("Stale finalized head");
  const block = {
    height: header.number.toNumber(),
    hash: hash.toHex(),
    time,
    version: api.specVersion,
    address,
  };
  if (!address) return { ...block, balance: undefined };
  const { free, reserved, frozen } = (await state.query.system.account(address))
    .data;
  const ed = state.consts.balances.existentialDeposit.toBigInt();
  return {
    ...block,
    balance: vara(
      transferable(free.toBigInt(), reserved.toBigInt(), frozen.toBigInt(), ed),
    ),
  };
}
