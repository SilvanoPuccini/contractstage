// Configuration the server hands to the browser: public data only.

export type CatalogEntry = {
  name: string;
  location: string;
  summary: string;
  milestoneNames: string[];
};

export type PublicConfig = {
  network: string;
  devnet: boolean;
  settings: { policyId: string; tokenName: string; address: string } | null;
  catalog: Record<string, CatalogEntry>;
  /** The issuer's demo co-signing desk: on when ISSUER_MNEMONIC is set. */
  issuerDesk: boolean;
  /** What is missing before the app can read the chain, if anything. */
  problem: string | null;
};

const EXPLORERS: Record<string, string> = {
  preprod: "https://preprod.cardanoscan.io",
  preview: "https://preview.cardanoscan.io",
  mainnet: "https://cardanoscan.io",
};

export function explorerTx(network: string, hash: string): string | null {
  const base = EXPLORERS[network];
  return base ? `${base}/transaction/${hash}` : null;
}
