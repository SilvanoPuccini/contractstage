"use client";

import { useEffect, useState } from "react";

import { useChain } from "./chain";

/**
 * The connected wallet's holdings, by unit (policy id + hex asset name), read
 * from its change address. Re-read after every confirmed transaction.
 */
export function useBalances(): Record<string, bigint> | null {
  const { wallet, provider, version } = useChain();
  const [balances, setBalances] = useState<Record<string, bigint> | null>(null);

  useEffect(() => {
    if (wallet === null) {
      setBalances(null);
      return;
    }
    let live = true;
    provider
      .fetchAddressUTxOs(wallet.address)
      .then((utxos) => {
        const totals: Record<string, bigint> = {};
        for (const u of utxos) {
          for (const a of u.output.amount) totals[a.unit] = (totals[a.unit] ?? 0n) + BigInt(a.quantity);
        }
        if (live) setBalances(totals);
      })
      .catch(() => live && setBalances({}));
    return () => {
      live = false;
    };
  }, [wallet, provider, version]);

  return balances;
}
