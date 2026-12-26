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
  const [open, setOpen] = useState(false);
  const [copy, setCopy] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => setCopy(""), [address, open]);
  useEffect(() => {
    if (!open) return;
    function outside(e: Event) {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        toggle.current?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const short = (value: string) => value.slice(0, 6) + "…" + value.slice(-5);
  const block = current
    ? "#" + current.height.toLocaleString("en-US")
    : error
      ? "Offline"
      : "Checking…";
  return (
    <div className="vara" ref={root} role="region" aria-label="Vara Mainnet">
      <button
        className="vara-toggle"
        ref={toggle}
        aria-expanded={open}
        aria-controls="vara-panel"
        onClick={() => setOpen(!open)}
      >
        <span className="vara-head">
          <b>Vara · Read only</b>
          <span>
            {current ? "Finalized " : ""}
            {block}
          </span>
        </span>
        <span className="vara-id">
          <b>
            {address
              ? short(address)
              : accounts.length
                ? "Choose account"
                : "Connect wallet"}
          </b>
          {address && (
            <span>
              {current?.balance ?? (error ? "Unavailable" : "Loading…")}
            </span>
          )}
        </span>
        <span aria-hidden="true">{open ? "▴" : "▾"}</span>
      </button>
      <div id="vara-panel" hidden={!open}>
        <div className="vara-row">
          <strong>Vara Mainnet</strong>
          <b>Read only</b>
        </div>
        <div className="vara-row" role="status">
          {current
            ? "Verified · finalized " + block
            : error
              ? "Live data unavailable"
              : "Verifying network…"}
          {error && (
            <button onClick={() => refresh((x) => x + 1)}>Retry</button>
          )}
        </div>
        {accounts.length ? (
          <>
            <label>
              Account
              <select
                aria-label="Vara account"
                value={address}
                onChange={(e) => select(e.target.value)}
              >
                <option value="">Choose account</option>
                {accounts.map((a) => (
                  <option key={a.address} value={a.address}>
                    {(a.meta.name || a.meta.source).slice(0, 16)} ·{" "}
                    {short(a.address)}
                  </option>
                ))}
              </select>
            </label>
            {address && (
              <>
                <strong>
                  Transferable ·{" "}
                  {current?.balance ?? (error ? "Unavailable" : "Loading…")}
                </strong>
                <div>Before fees, keeping the account alive</div>
                <p className="vara-address">{address}</p>
              </>
            )}
            <div className="vara-row">
              {address && (
                <button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(address);
                      setCopy("Copied");
                    } catch {
                      setCopy("Select the address above to copy manually.");
                    }
                  }}
                >
                  Copy address
                </button>
              )}
              <button onClick={disconnect}>Disconnect</button>
            </div>
            {copy && <div role="status">{copy}</div>}
          </>
        ) : (
          <>
            <p>
              Share a public address to view your balance. No signatures or
              transactions.
            </p>
            <button className="primary" onClick={busy ? disconnect : connect}>
              {busy ? "Cancel connection" : "Connect wallet ↗"}
            </button>
          </>
        )}
        {note && <p role="status">{note}</p>}
        <details>
          <summary>Network details &amp; privacy</summary>
          <p>
            Only network data and the selected account balance are live. Your
            public address is queried directly through {networks.mainnet.url}.
            Disconnect clears the selection.
          </p>
          <p>Expected genesis · {networks.mainnet.genesis}</p>
          {current && (
            <p>
              Runtime {current.version} · {new Date(current.time).toISOString()}{" "}
              · finalized hash {current.hash}
            </p>
          )}
        </details>
        <a href="https://github.com/reshavgovindam/chronos">Demo · Source ↗</a>
      </div>
    </div>
  );
}
