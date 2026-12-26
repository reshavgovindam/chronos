"use client";
import { useEffect, useState, useRef } from "react";
import { networks, observe } from "./network";
type Snapshot = Awaited<ReturnType<typeof observe>>;
type Account = {
  address: string;
  meta: { name?: string; source: string; genesisHash?: string | null };
};
export function Mainnet() {
  const [accounts, setAccounts] = useState<Account[]>([]),
    [address, select] = useState(""),
    [note, status] = useState(""),
    [busy, setBusy] = useState(false),
    [tick, refresh] = useState(0);
  const [head, setHead] = useState<Snapshot>(),
    [error, failed] = useState(false);
  const generation = useRef(0),
    unsubscribe = useRef<() => void>(() => {});
  useEffect(
    () => () => {
      generation.current++;
      unsubscribe.current();
    },
    [],
  );
  function disconnect() {
    generation.current++;
    unsubscribe.current();
    unsubscribe.current = () => {};
    setBusy(false);
    setAccounts([]);
    select("");
    setHead(undefined);
    status("Disconnected in CHRONOS. Manage site permissions in your wallet.");
  }
  async function connect() {
    const id = ++generation.current;
    unsubscribe.current();
    unsubscribe.current = () => {};
    setBusy(true);
    status("Allow account access in your extension.");
    try {
      const ext = await import("@polkadot/extension-dapp");
      const enabled = await ext.web3Enable("CHRONOS · read-only");
      if (!enabled.length) throw Error();
      const apply = (list: Account[]) => {
        if (generation.current !== id) return;
        const options = list
          .filter(
            (a) =>
              a.address.length !== 42 &&
              (!a.meta.genesisHash ||
                a.meta.genesisHash === networks.mainnet.genesis),
          )
          .filter(
            (a, i, l) => l.findIndex((x) => x.address === a.address) === i,
          );
        setAccounts(options);
        select((prev) =>
          options.some((a) => a.address === prev)
            ? prev
            : options.length === 1
              ? options[0].address
              : "",
        );
        status(
          options.length
            ? ""
            : "No compatible accounts shared. Check your extension permissions.",
        );
      };
      const opts = { ss58Format: 137, genesisHash: networks.mainnet.genesis };
      apply(await ext.web3Accounts(opts));
      if (generation.current !== id) return;
      const stop = await ext.web3AccountsSubscribe(apply, opts);
      if (generation.current === id) unsubscribe.current = stop;
      else stop();
    } catch {
      if (generation.current === id) {
        setAccounts([]);
        select("");
        status(
          "No wallet connected. Install or unlock a compatible Substrate extension and allow account access.",
        );
      }
    } finally {
      if (generation.current === id) setBusy(false);
    }
  }
  useEffect(() => {
    let closed = false,
      api: import("@gear-js/api").GearApi | undefined,
      timer: ReturnType<typeof setTimeout>,
      timeout: ReturnType<typeof setTimeout>;
    setHead(undefined);
    failed(false);
    async function poll() {
      timeout = setTimeout(() => {
        if (!closed) {
          failed(true);
          setHead(undefined);
          void api?.disconnect();
          closed = true;
        }
      }, 25000);
      try {
        if (!api) {
          const { GearApi } = await import("@gear-js/api");
          if (closed) return;
          api = new GearApi({ providerAddress: networks.mainnet.url });
          await api.isReadyOrError;
          if (closed) {
            void api.disconnect();
            return;
          }
        }
        if (closed) return;
        const result = await observe(api, address);
        if (!closed) {
          setHead(result);
          failed(false);
        }
      } catch {
        if (!closed) {
          setHead(undefined);
          failed(true);
          void api?.disconnect();
          api = undefined;
        }
      } finally {
        clearTimeout(timeout);
        if (!closed) timer = setTimeout(poll, 8000);
      }
    }
    void poll();
    return () => {
      closed = true;
      clearTimeout(timer);
      clearTimeout(timeout);
      void api?.disconnect();
    };
  }, [address, tick]);
  const current = head?.address === address ? head : undefined;
  return (
    <section
      aria-label="Vara Mainnet"
      style={{
        borderBottom: "var(--hair)",
        padding: "0.7rem 0",
        overflowWrap: "anywhere",
      }}
    >
      <div className="tools">
        <strong>Vara Mainnet · read only</strong>
        <span role="status">
          {current
            ? "Verified · finalized #" + current.height.toLocaleString("en-US")
            : error
              ? "Live data unavailable"
              : "Verifying network…"}
        </span>
        {error && (
          <button onClick={() => refresh((x) => x + 1)}>Retry network</button>
        )}
        {accounts.length ? (
          <>
            <label>
              Account{" "}
              <select
                aria-label="Vara account"
                value={address}
                style={{ maxWidth: "min(68vw,24rem)" }}
                onChange={(e) => select(e.target.value)}
              >
                <option value="">Choose account</option>
                {accounts.map((a) => (
                  <option key={a.address} value={a.address}>
                    {a.meta.name || a.meta.source} · {a.address}
                  </option>
                ))}
              </select>
            </label>
            <button onClick={disconnect}>Disconnect</button>
          </>
        ) : (
          <button onClick={busy ? disconnect : connect}>
            {busy ? "Cancel connection" : "Connect wallet ↗"}
          </button>
        )}
      </div>
      {note && <p role="status">{note}</p>}
      {address && (
        <p>
          {address}
          <br />
          <strong>Transferable · {current?.balance ?? "Unavailable"}</strong> ·
          keeps account alive, before fees
        </p>
      )}
      <details>
        <summary>Network details &amp; privacy</summary>
        <p>
          Only network data and the selected account balance are live. Your
          public address is queried directly through {networks.mainnet.url}. No
          signatures or transactions. Disconnect clears the selection.
        </p>
        <p>Expected genesis · {networks.mainnet.genesis}</p>
        {current && (
          <p>
            Runtime {current.version} · {new Date(current.time).toISOString()} ·
            finalized hash {current.hash}
          </p>
        )}
      </details>
    </section>
  );
}
