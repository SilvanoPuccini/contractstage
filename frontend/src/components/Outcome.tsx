"use client";

import { useChain } from "@/lib/chain";
import { explorerTx } from "@/lib/public-config";
import type { ActionState } from "@/lib/useAction";

/** What happened to the last action: in progress, confirmed (with a link) or failed. */
export function Outcome({ state }: { state: ActionState }) {
  const { config } = useChain();
  if (state.kind === "idle") return null;
  if (state.kind === "busy") {
    return (
      <p className="notice" role="status">
        {state.what}… Confirm in your wallet, then wait for the block (about 20 seconds).
      </p>
    );
  }
  if (state.kind === "failed") {
    return (
      <p className="notice error" role="alert">
        {state.message}
      </p>
    );
  }
  const link = state.txHash ? explorerTx(config.network, state.txHash) : null;
  return (
    <p className="notice ok" role="status">
      {state.what}.{" "}
      {state.txHash &&
        (link ? (
          <a href={link} target="_blank" rel="noreferrer">
            View the transaction
          </a>
        ) : (
          <span className="hash">{state.txHash}</span>
        ))}
    </p>
  );
}
