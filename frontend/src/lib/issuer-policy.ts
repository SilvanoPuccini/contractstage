// The issuer desk's signing policy, as a pure function so it can be tested.
//
// The issuer's key authorizes three project actions on-chain: Create, Invest
// and Close. The desk exists for one of them only, Invest (the KYC gate), so
// it co-signs a transaction only when its shape is an investment and nothing
// else:
//   1. it asks for the issuer's signature (required signers);
//   2. nothing locked by the issuer's key is spent, as input or collateral;
//   3. it has no withdrawals and no certificates;
//   4. it spends exactly one input at the project address;
//   5. it mints only project shares, in positive amounts, and nothing else:
//      no project NFT (Create mints one, Close burns one), no share burns
//      (Refund), no other policy;
//   6. it pays back into the project address.
// The validator still checks every amount and the project state; the desk
// only makes sure its signature cannot be reused for another action.

export type MintEntry = { policyId: string; assetName: string; quantity: bigint };

export type TxShape = {
  requiredSigners: string[];
  /** The payment key hash of each spent input and collateral input (null for a script address). */
  spentKeyHashes: (string | null)[];
  /** The address of each spent (non-collateral) input. */
  inputAddresses: string[];
  outputAddresses: string[];
  mint: MintEntry[];
  withdrawals: number;
  certificates: number;
};

export type DeskContext = { issuerKeyHash: string; projectAddress: string; projectPolicyId: string };

/** Share token names start with "S" (0x53), see off-chain/src/datum.ts. */
const SHARE_PREFIX = "53";

/** Why the desk refuses to sign, or null when it signs. */
export function refusal(tx: TxShape, ctx: DeskContext): string | null {
  if (!tx.requiredSigners.includes(ctx.issuerKeyHash)) {
    return "The transaction does not ask for the issuer's signature.";
  }
  if (tx.spentKeyHashes.some((k) => k === ctx.issuerKeyHash)) {
    return "The transaction spends the issuer's own funds.";
  }
  if (tx.withdrawals > 0 || tx.certificates > 0) {
    return "Withdrawals and certificates are never co-signed.";
  }
  if (tx.inputAddresses.filter((a) => a === ctx.projectAddress).length !== 1) {
    return "An investment spends exactly one project.";
  }
  if (tx.mint.length === 0) return "An investment mints project shares.";
  for (const entry of tx.mint) {
    if (entry.policyId !== ctx.projectPolicyId) return "The transaction mints tokens of another policy.";
    if (!entry.assetName.startsWith(SHARE_PREFIX)) return "Only project shares may be minted.";
    if (entry.quantity <= 0n) return "Shares may only be minted, not burned.";
  }
  if (!tx.outputAddresses.includes(ctx.projectAddress)) {
    return "The transaction is not an investment in a ContractStage project.";
  }
  return null;
}
