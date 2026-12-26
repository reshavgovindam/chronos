type Hash = `0x${string}`;
import { networks, identity } from "./network";
export function hash(value?: string): Hash {
  if (!value || !/^0x[0-9a-f]{64}$/.test(value))
    throw Error("Missing testnet deployment pins");
  return value as Hash;
}
export function gasLimit(min: bigint, limit: bigint) {
  const padded = (min * 12n + 9n) / 10n;
  if (limit < padded || limit <= 0n)
    throw Error("Gas ceiling below estimate plus 20% margin");
  return limit;
}
export async function review(address: string, raw: string, requested?: number) {
  const profile = process.env.NEXT_PUBLIC_NETWORK;
  if (
    process.env.NEXT_PUBLIC_SHOWCASE === "1" ||
    (profile !== "gear-dev" && profile !== "testnet")
  )
    throw Error("Transactions disabled for this profile");
  const endpoint = networks[profile].url;
  const program = hash(process.env.NEXT_PUBLIC_PROGRAM),
    genesis = hash(process.env.NEXT_PUBLIC_GENESIS),
    code = hash(process.env.NEXT_PUBLIC_CODE);
  if (
    genesis !== networks[profile].genesis ||
    !/^0x(?:08[0-9a-f]{46,92}|0[123567b][0-7][0-9a-f]|04[0-7][0-9a-f][0-9a-f]{2}|f00[01])$/.test(
      raw,
    ) ||
    raw.length % 2
  )
    throw Error("Invalid network or command");
  const { GearApi, decodeAddress } = await import("@gear-js/api");
  const api = await GearApi.create({ providerAddress: endpoint });
  try {
    await identity(api, profile);
    const version = api.specVersion;
    if (
      api.genesisHash.toHex() !== genesis ||
      (await api.program.codeId(program)) !== code
    )
      throw Error("Deployment mismatch");
    const sender = hash(decodeAddress(address));
    const payload = raw as Hash;
    const estimate = await api.program.calculateGas.handle(
      sender,
      program,
      payload,
      0,
    );
    const max = BigInt(process.env.NEXT_PUBLIC_GAS || 0);
    const requestedGas =
      requested === undefined ? max : BigInt(requested) * 1000000000n;
    if (requestedGas > max) throw Error("Limit exceeds operator ceiling");
    const gas = gasLimit(estimate.min_limit.toBigInt(), requestedGas);
    const tx = api.message.send({
      destination: program,
      payload,
      gasLimit: gas,
      value: 0,
      keepAlive: true,
    });
    const fee = (await tx.paymentInfo(address)).partialFee.toString();
    const expires = Date.now() + 120000;
    let used = false,
      closed = false;
    const method = tx.method.toHex();
    async function recheck() {
      if (closed || Date.now() >= expires)
        throw Error("Review transaction again");
      await identity(api, profile as "gear-dev" | "testnet");
      if (
        closed ||
        version !== api.specVersion ||
        (await api.program.codeId(program)) !== code ||
        method !== tx.method.toHex()
      )
        throw Error("Network changed during review");
    }
    return {
      genesis,
      fee,
      gas: String(gas),
      program,
      raw,
      address,
      profile,
      version,
      minimum: String(estimate.min_limit),
      close: () => {
        closed = true;
        return api.disconnect();
      },
      async submit() {
        if (used || Date.now() >= expires)
          throw Error("Review transaction again");
        used = true;
        await recheck();
        if ((await tx.paymentInfo(address)).partialFee.toString() !== fee)
          throw Error("Fee changed. Review again");
        const { web3FromAddress } = await import("@polkadot/extension-dapp");
        const { signer } = await web3FromAddress(address);
        return new Promise<string>((resolve, reject) => {
          let off: (() => void) | undefined,
            done = false;
          const timer = setTimeout(
            () => finish("Finality unknown. Inspect receipts before retrying."),
            180000,
          );
          function finish(message: string) {
            if (done) return;
            done = true;
            clearTimeout(timer);
            off?.();
            resolve(message);
          }
          tx.signAndSend(
            address,
            {
              signer: {
                signPayload: (payload) => {
                  if (
                    closed ||
                    done ||
                    Date.now() >= expires ||
                    payload.genesisHash !== genesis ||
                    payload.method !== method ||
                    decodeAddress(payload.address) !== sender
                  )
                    throw Error("Expired or inconsistent wallet request");
                  if (!signer.signPayload)
                    throw Error("Extension cannot sign payloads");
                  return signer.signPayload(payload).then(async (signature) => {
                    await recheck();
                    if (done || Date.now() >= expires)
                      throw Error("Wallet review expired");
                    return signature;
                  });
                },
              },
            },
            (r) => {
              if (r.isError || r.internalError)
                return finish("Submission uncertain. Check finalized history.");
              if (!r.status.isFinalized) return;
              if (r.dispatchError)
                return finish(
                  "Dispatch failed · " + r.dispatchError.toString(),
                );
              const queued = r.events.find(
                ({ event }) =>
                  event.section === "gear" &&
                  event.method === "MessageQueued" &&
                  event.data[1]?.toHex() === sender &&
                  event.data[2]?.toHex() === program,
              );
              finish(
                queued
                  ? "Finalized queue message " +
                      queued.event.data[0].toHex() +
                      " · block " +
                      r.status.asFinalized.toHex() +
                      " · transaction " +
                      r.txHash.toHex() +
                      " · verify execution in Observatory"
                  : "Finalized without queue confirmation. Inspect before retrying.",
              );
            },
          ).then(
            (unsub) => {
              off = unsub;
              if (done) off();
            },
            (err) => {
              clearTimeout(timer);
              reject(err);
            },
          );
        });
      },
    };
  } catch (err) {
    await api.disconnect();
    throw err;
  }
}
