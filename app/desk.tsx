"use client";
import { useEffect, useState } from "react";

import { attachRequest, hex } from "../sdk";
import { review } from "./wallet";
type Quote = Awaited<ReturnType<typeof review>>;
export function Desk({
  room,
  address,
  payload,
  gas,
}: {
  room: number;
  address: string;
  payload: string;
  gas: number;
}) {
  const [quote, q] = useState<Quote>(),
    [status, s] = useState(""),
    [busy, b] = useState(false);
  useEffect(
    () => () => {
      quote?.close();
    },
    [quote, address, payload, gas],
  );
  async function prepare() {
    b(true);
    s("Checking pinned deployment and fees…");
    q(undefined);
    try {
      let raw = payload;
      if (raw.startsWith("0x00") || raw.startsWith("0x0a")) {
        raw = withIntent(address, payload);
      }
      q(await review(address, raw, gas));
      s("");
    } catch (err) {
      s(String(err));
    } finally {
      b(false);
    }
  }
  async function sign() {
    if (!quote) return;
    b(true);
    s("Awaiting wallet and finality…");
    try {
      s(await quote.submit());
    } catch (err) {
      s(String(err) + " · check history before retrying");
    } finally {
      q(undefined);
      b(false);
    }
  }
  return (
    <div hidden={room !== 2} className="desk">
      <div hidden={room !== 2}>
        <h2>Development / authorization</h2>
        {process.env.NEXT_PUBLIC_PROGRAM &&
        ["testnet", "gear-dev"].includes(
          process.env.NEXT_PUBLIC_NETWORK || "",
        ) ? (
          <button
            disabled={
              !address ||
              !payload ||
              busy ||
              !Number.isInteger(gas) ||
              gas < 10 ||
              gas > 750
            }
            onClick={prepare}
          >
            Review transaction
          </button>
        ) : (
          <p>Signing offline · development deployment pins absent</p>
        )}
        {!address && process.env.NEXT_PUBLIC_PROGRAM && (
          <p>
            Connect a wallet and select the operator account to review fees.
          </p>
        )}
        {quote && (
          <div>
            <p>
              {quote.profile} · runtime {quote.version} · genesis{" "}
              {quote.genesis} · scheduler {quote.program} · sender{" "}
              {quote.address}
            </p>
            <p>
              Zero value · minimum {quote.minimum} · gas limit {quote.gas} ·
              estimated inclusion fee {quote.fee} base units plus gas
            </p>
            <p>{quote.raw}</p>
            <p>
              Review expires in two minutes. Finalized queue inclusion still
              requires an execution receipt.
            </p>
            <button
              disabled={
                busy ||
                address !== quote.address ||
                String(gas * 1e9) !== quote.gas ||
                !quote.raw.endsWith(payload.slice(2)) ||
                !payload ||
                !(
                  quote.raw === payload ||
                  ("0x" + quote.raw.slice(36) === payload &&
                    quote.raw.startsWith("0x08"))
                )
              }
              onClick={sign}
            >
              Authorize in wallet ↗
            </button>
          </div>
        )}
        <output role="status">{status}</output>
      </div>
    </div>
  );
}
export function withIntent(address: string, payload: string) {
  const storage = "chronos.intent." + address + "." + payload;
  let key = localStorage.getItem(storage);
  if (!key) {
    key = hex(crypto.getRandomValues(new Uint8Array(16))).slice(2);
    localStorage.setItem(storage, key);
  }
  return attachRequest(payload, key);
}
