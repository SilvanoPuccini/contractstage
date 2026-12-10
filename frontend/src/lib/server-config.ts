import "server-only";

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { config as loadDotenv } from "dotenv";
import { settingsRefFor } from "contractstage-off-chain";

import snapshot from "./deployment.snapshot.json";

// Server-side configuration. Secrets (the Demeter key, the issuer's demo
// mnemonic) are read here and never sent to the browser.
//
// Read in this order, without overriding what is already set:
//   frontend/.env.local   your secrets (see .env.example)
//   ../.env               the project's shared connection seam: CARDANO_NETWORK,
//                         and INDEXER_URL when a local devnet is running

for (const file of [".env.local", "../.env"]) {
  if (existsSync(file)) loadDotenv({ path: file, override: false, quiet: true });
}

export type Network = "preview" | "preprod" | "mainnet";

export type ChainUpstream = { url: string; headers: Record<string, string>; devnet: boolean };

export function network(): Network {
  const value = (process.env.CARDANO_NETWORK ?? "preprod").trim();
  if (value !== "preview" && value !== "preprod" && value !== "mainnet") {
    throw new Error(`CARDANO_NETWORK must be preview, preprod or mainnet (got "${value}")`);
  }
  return value;
}

/**
 * Where chain queries go: a local devnet (INDEXER_URL in ../.env), else a
 * Blockfrost-compatible API: Demeter by default (DEMETER_API_KEY), or Blockfrost
 * itself when BLOCKFROST_PROJECT_ID is set.
 */
export function upstream(): ChainUpstream | { error: string } {
  const indexer = (process.env.INDEXER_URL ?? "").trim();
  if (indexer) return { url: indexer.replace(/\/$/, ""), headers: {}, devnet: true };
  const net = network();
  const blockfrost = (process.env.BLOCKFROST_PROJECT_ID ?? "").trim();
  if (blockfrost) {
    return {
      url: `https://cardano-${net}.blockfrost.io/api/v0`,
      headers: { project_id: blockfrost },
      devnet: false,
    };
  }
  const demeter = (process.env.DEMETER_API_KEY ?? "").trim();
  if (!demeter) {
    return { error: "Set DEMETER_API_KEY (or BLOCKFROST_PROJECT_ID) in frontend/.env.local." };
  }
  return {
    url: `https://cardano-${net}.blockfrost-m1.demeter.run/api/v0`,
    headers: { "dmtr-api-key": demeter },
    devnet: false,
  };
}

/** Public deployment data: the Settings instance and the seeded demo projects. */
export type Deployment = {
  network: string;
  settings: { policyId: string; tokenName: string; address: string } | null;
  catalog: Record<string, { name: string; location: string; summary: string; milestoneNames: string[] }>;
};

const offChain = (...parts: string[]) => path.resolve(process.cwd(), "..", "off-chain", ...parts);

export function deployment(): Deployment {
  const isDevnet = (process.env.INDEXER_URL ?? "").trim() !== "";
  const name = isDevnet ? "devnet" : network();
  const seeded = offChain("deployments", `${name}.json`);
  const catalog: Deployment["catalog"] = {};
  let settings: Deployment["settings"] = null;
  const launched = offChain(`settings.${name}.json`);
  if (existsSync(launched)) {
    settings = settingsRefFor(JSON.parse(readFileSync(launched, "utf-8")), name === "mainnet" ? 1 : 0);
  }
  if (existsSync(seeded)) {
    const record = JSON.parse(readFileSync(seeded, "utf-8"));
    for (const p of record.projects ?? []) {
      catalog[p.id] = { name: p.name, location: p.location, summary: p.summary, milestoneNames: p.milestoneNames };
    }
  }
  // A hosted deployment does not ship ../off-chain: use the build-time
  // snapshot (scripts/snapshot-deployment.mjs), checked against the contract.
  const snap = (
    snapshot as unknown as Record<
      string,
      { settings: Parameters<typeof settingsRefFor>[0]; catalog: Deployment["catalog"] } | undefined
    >
  )[name];
  if (settings === null && snap) {
    settings = settingsRefFor(snap.settings, name === "mainnet" ? 1 : 0);
    if (Object.keys(catalog).length === 0) Object.assign(catalog, snap.catalog);
  }
  return { network: name, settings, catalog };
}

/** Whether the demo issuer co-signing service is configured. */
export function issuerEnabled(): boolean {
  return (process.env.ISSUER_MNEMONIC ?? "").trim() !== "";
}

/** Everything the browser may know. */
export function publicConfig(): import("./public-config").PublicConfig {
  const up = upstream();
  const d = deployment();
  const problem =
    "error" in up
      ? up.error
      : d.settings === null
        ? `No Settings deployment for ${d.network}: run \`just -f off-chain/Justfile settings-init\`.`
        : null;
  return {
    network: d.network === "devnet" ? network() : d.network,
    devnet: !("error" in up) && up.devnet,
    settings: d.settings,
    catalog: d.catalog,
    issuerDesk: issuerEnabled(),
    problem,
  };
}
