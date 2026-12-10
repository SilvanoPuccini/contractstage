import { core, deserializeAddress } from "@meshsdk/core";

import type { TxShape } from "./issuer-policy";

/** Finds the address of a spent output, or undefined when it does not exist. */
export type ResolveAddress = (txHash: string, index: number) => Promise<string | undefined>;

const keyHashOf = (address: string): string | null => {
  try {
    return deserializeAddress(address).pubKeyHash || null;
  } catch {
    return null;
  }
};

/**
 * Reads what the issuer desk's policy looks at from a transaction's CBOR.
 * Throws when the CBOR is not a transaction or an input cannot be resolved.
 */
export async function txShape(txHex: string, resolve: ResolveAddress): Promise<TxShape> {
  const body = core.deserializeTx(txHex).body();

  const addressOf = async (input: { transactionId(): unknown; index(): bigint }) => {
    const address = await resolve(String(input.transactionId()), Number(input.index()));
    if (address === undefined) throw new Error("An input could not be resolved.");
    return address;
  };

  const inputAddresses: string[] = [];
  for (const input of body.inputs().values()) inputAddresses.push(await addressOf(input));
  const collateralAddresses: string[] = [];
  for (const input of body.collateral()?.values() ?? []) collateralAddresses.push(await addressOf(input));

  return {
    // A key hash is a Hash object: value() is its hex (toString() is not).
    requiredSigners: (body.requiredSigners()?.values() ?? []).map((k) => k.value()),
    spentKeyHashes: [...inputAddresses, ...collateralAddresses].map(keyHashOf),
    inputAddresses,
    outputAddresses: body.outputs().map((o) => o.address().toBech32()),
    mint: [...(body.mint()?.entries() ?? [])].map(([assetId, quantity]) => ({
      policyId: String(assetId).slice(0, 56),
      assetName: String(assetId).slice(56),
      quantity,
    })),
    withdrawals: body.withdrawals()?.size ?? 0,
    certificates: body.certs()?.size() ?? 0,
  };
}
