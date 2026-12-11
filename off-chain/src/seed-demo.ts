import { existsSync, mkdirSync, writeFileSync } from "node:fs";

import {
  type BuiltTx,
  deserializeAddress,
  MeshWallet,
  output,
  TxBuilder,
} from "@meshsdk/core";
import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils";

import { TUSD_NAME, type Project } from "./contract.js";
import type { Credential, Milestone } from "./datum.js";
import {
  createContractStageFromEnv,
  deploymentFile,
  loadDeployment,
  loadEnv,
  topupOnDevnet,
  waitForTx,
  waitUntil,
} from "./node.js";
import { chainTime } from "./settings.js";

// Seeds a network with demo projects, one per state, and records what it did
// in deployments/<network>.json (public chain data: addresses, policy ids,
// project ids, transaction hashes). Run once, after `just settings-init`:
//
//   just seed-demo
//
// Roles use separate keys, derived from MNEMONIC as accounts 0..3, so every
// transaction shows its real signers: issuer (account 0, also the Settings
// owner and fee treasury), developer (1, also the payout address), verifier (2)
// and investor (3). Account 0 funds the others with ADA.

const DAY = 86_400_000;
const ts = (iso: string) => Date.parse(iso);

type Role = { wallet: MeshWallet; address: string; key: Credential };

/** Off-chain catalog entry: what the issuer publishes about each project. */
type CatalogEntry = {
  name: string;
  location: string;
  summary: string;
  milestoneNames: string[];
};

async function main(): Promise<void> {
  const loaded = loadEnv();
  if (!loaded.ok) throw new Error(`Missing configuration: ${loaded.missing.join(", ")}`);
  const env = loaded.env;
  const deployment = loadDeployment(deploymentFile(env));
  if (deployment === null) throw new Error("Launch Settings first: just settings-init");
  const outDir = "deployments";
  const outFile = `${outDir}/${env.provider.kind === "yaci" ? "devnet" : env.network}.json`;
  if (existsSync(outFile) && !process.argv.includes("--force")) {
    throw new Error(`${outFile} exists; this network is already seeded (--force to seed again).`);
  }

  const { contract, provider, network, wallet: issuerWallet } = await createContractStageFromEnv({ env, deployment });
  const role = async (accountIndex: number): Promise<Role> => {
    const wallet =
      accountIndex === 0
        ? issuerWallet
        : new MeshWallet({
            networkId: env.networkId,
            fetcher: provider,
            submitter: provider,
            key: { type: "mnemonic", words: env.mnemonic },
            accountIndex,
          });
    await wallet.init();
    const address = await wallet.getChangeAddress();
    return { wallet, address, key: { type: "key", hash: deserializeAddress(address).pubKeyHash } };
  };
  const issuer = await role(0);
  const developer = await role(1);
  const verifier = await role(2);
  const investor = await role(3);

  const txs: Record<string, string> = {};
  const run = async (label: string, built: BuiltTx, payer: Role, ...cosigners: Role[]) => {
    await built.sign({ signers: [payer.wallet, ...cosigners.map((r) => r.wallet)] });
    await built.submit();
    await waitForTx(provider, built.txHash, payer.address);
    txs[label] = built.txHash;
    console.log(`${label.padEnd(28)} ${built.txHash}`);
  };

  // Fund the other roles with ADA (fees, collateral, min-UTxO).
  if (await topupOnDevnet(provider, issuer.address, "10000")) {
    await waitUntil(provider, (await chainTime(provider)) + 3_000);
  }
  const builder = new TxBuilder({ network, provider });
  await run(
    "fund roles",
    await builder.build(
      [developer, verifier, investor].map((r) =>
        output({ address: r.address, value: { lovelace: 60_000_000n } }),
      ),
      { payer: issuer.wallet },
    ),
    issuer,
  );
  await run("mint tUSD", await contract.mintTestUsd(1_000_000n, investor.wallet), investor);

  const terms = (raiseDeadline: number, milestones: Milestone[]) => ({
    issuer: issuer.key,
    developer: developer.key,
    verifier: verifier.key,
    payout: developer.address,
    stable: { policyId: contract.tusdPolicyId, assetName: TUSD_NAME },
    raiseDeadline,
    milestones,
  });
  const evidence = (text: string) => bytesToHex(sha256(utf8ToBytes(text)));
  const catalog: Record<string, CatalogEntry> = {};

  const create = async (key: string, entry: CatalogEntry, t: ReturnType<typeof terms>) => {
    const { built, id } = await contract.create(t, issuer.wallet);
    await run(`${key}: create`, built, issuer);
    catalog[id] = entry;
    return id;
  };
  const reload = async (id: string): Promise<Project> => {
    const project = await contract.getProject(id);
    if (project === undefined) throw new Error(`project ${id} not found`);
    return project;
  };
  const invest = async (key: string, id: string, amount: bigint) =>
    run(`${key}: invest ${amount}`, await contract.invest(await reload(id), amount, investor.wallet), investor, issuer);
  const fund = async (key: string, id: string) => {
    const project = await reload(id);
    await invest(key, id, project.datum.goal);
    await run(`${key}: close raise`, await contract.closeRaise(await reload(id), developer.wallet), developer);
  };
  const release = async (key: string, id: string, report: string) => {
    const project = await reload(id);
    await run(
      `${key}: release ${project.datum.next + 1}`,
      await contract.release(project, evidence(report), developer.wallet),
      developer,
      verifier,
    );
  };

  const now = await chainTime(provider);

  // 1. Raising, partly funded, open well into 2027.
  const raising = await create(
    "raising",
    {
      name: "Altos del Río — Tower B",
      location: "Rosario, Santa Fe",
      summary: "24 apartments on the Paraná riverfront. Raising for structure and envelope.",
      milestoneNames: ["Foundations", "Structure", "Envelope and finishes"],
    },
    terms(ts("2027-03-31T23:59:59Z"), [
      { amount: 30_000n, deadline: ts("2027-06-30T23:59:59Z") },
      { amount: 45_000n, deadline: ts("2027-10-31T23:59:59Z") },
      { amount: 45_000n, deadline: ts("2028-02-29T23:59:59Z") },
    ]),
  );
  await invest("raising", raising, 42_500n);

  // 2. Building: funded, first milestone released.
  const building = await create(
    "building",
    {
      name: "Casa Nogal — 8 townhouses",
      location: "Córdoba, Córdoba",
      summary: "Eight two-storey townhouses. Foundations certified; structure in progress.",
      milestoneNames: ["Foundations", "Structure", "Finishes"],
    },
    terms(now + 7 * DAY, [
      { amount: 20_000n, deadline: ts("2027-04-30T23:59:59Z") },
      { amount: 25_000n, deadline: ts("2027-08-31T23:59:59Z") },
      { amount: 15_000n, deadline: ts("2027-12-31T23:59:59Z") },
    ]),
  );
  await fund("building", building);
  await release("building", building, "Casa Nogal - foundations - inspection report CN-001");

  // 3. Completed: both milestones released.
  const completed = await create(
    "completed",
    {
      name: "Lofts La Perla — Retrofit",
      location: "Mar del Plata, Buenos Aires",
      summary: "Retrofit of a 1940s seafront building into 6 lofts. Delivered.",
      milestoneNames: ["Demolition and structure", "Finishes and delivery"],
    },
    terms(now + 7 * DAY, [
      { amount: 18_000n, deadline: ts("2027-03-31T23:59:59Z") },
      { amount: 12_000n, deadline: ts("2027-06-30T23:59:59Z") },
    ]),
  );
  await fund("completed", completed);
  await release("completed", completed, "Patio Palermo - structure - inspection report PP-001");
  await release("completed", completed, "Patio Palermo - final delivery - certificate PP-002");

  // 4. Failed: the first milestone is missed, then refunds open. Its deadlines
  // are minutes away, so the script waits for them.
  const failedRaise = (await chainTime(provider)) + 6 * 60_000;
  const failedM1 = failedRaise + 4 * 60_000;
  const failed = await create(
    "failed",
    {
      name: "Mirador Sur — Phase 1",
      location: "Mendoza, Mendoza",
      summary: "Missed its first milestone: the project failed and investors are refunded pro rata.",
      milestoneNames: ["Foundations", "Structure"],
    },
    terms(failedRaise, [
      { amount: 10_000n, deadline: failedM1 },
      { amount: 15_000n, deadline: failedM1 + 30 * DAY },
    ]),
  );
  await fund("failed", failed);
  console.log(`Waiting for the missed deadline (${new Date(failedM1).toISOString()})…`);
  await waitUntil(provider, failedM1 + 5_000);
  await run("failed: mark failed", await contract.markFailed(await reload(failed), investor.wallet), investor);
  await run("failed: refund 10000", await contract.refund(await reload(failed), 10_000n, investor.wallet), investor);

  const record = {
    network: env.provider.kind === "yaci" ? "devnet" : env.network,
    seededAt: new Date().toISOString(),
    settings: { ...contract.settings, deployment },
    project: { scriptHash: contract.policyId, policyId: contract.policyId, address: contract.address },
    tusd: { policyId: contract.tusdPolicyId, assetName: TUSD_NAME, unit: contract.tusdUnit },
    roles: {
      issuer: issuer.address,
      developer: developer.address,
      verifier: verifier.address,
      investor: investor.address,
    },
    projects: Object.entries(catalog).map(([id, entry]) => ({ id, ...entry })),
    transactions: txs,
  };
  mkdirSync(outDir, { recursive: true });
  writeFileSync(outFile, `${JSON.stringify(record, null, 2)}\n`);
  console.log(`Recorded in ${outFile}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
