import { existsSync, readFileSync } from "node:fs";

import { deserializeAddress, type BuiltTx } from "@meshsdk/core";
import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils";

import { getBundledValidators, hasBundledBlueprint, type Project, TUSD_NAME } from "./contract.js";
import { type Credential, milestoneFee } from "./datum.js";
import {
  type ChainProvider,
  createContractStageFromEnv,
  createWalletFromEnv,
  deploymentFile,
  type ContractStageEnv,
  loadDeployment,
  loadEnv,
  resolveNetwork,
  saveDeployment,
  topupOnDevnet,
  waitForTx,
  waitUntil,
} from "./node.js";
import { DEFAULT_FEE_BPS, launchSettings } from "./settings.js";

// Runnable entry point for `just dev` / `npm start` and the operator commands
// in ./Justfile. It submits real transactions when the blueprint is bundled
// and the required environment variables are present (see .env.example), and
// degrades to guidance otherwise.
//
// The demo commands use ONE wallet (MNEMONIC) for every role: issuer,
// developer, verifier, payout and investor. That keeps a preprod demo to a
// single funded key. The protocol itself takes a distinct key per role; the
// devnet integration test (contract.integration.test.ts) uses four wallets.
//
// Amounts are whole units of the project's stablecoin (tUSD has no decimals).

const usage = `Commands:
  status                                   blueprint, environment, settings, projects
  settings-init [applyDelayMs] [feeBps]    launch the Settings instance
  pause | unpause                          propose + apply the pause flag
  fee <bps>                                propose + apply a new platform fee
  faucet <amount>                          mint TEST-ONLY tUSD to your wallet
  create-demo [raiseMin] [m1Min] [m2Min]   create a 10,000 tUSD demo project
  projects                                 list live projects
  invest <projectId> <amount>              invest tUSD, receive shares
  close-raise <projectId>                  Building if funded, else Failed
  release <projectId> <evidence>           release the next milestone
  mark-failed <projectId>                  after a missed milestone deadline
  refund <projectId> <amount>              burn shares, take the pro-rata refund
  close <projectId>                        burn the NFT of a finished project`;

function requireEnv(): ContractStageEnv {
  if (!hasBundledBlueprint()) {
    throw new Error("No blueprint bundled. Build on-chain first: just -f ../on-chain/Justfile build");
  }
  const env = loadEnv();
  if (!env.ok) {
    throw new Error(`Missing required configuration: ${env.missing.join(", ")}. See .env.example.`);
  }
  return env.env;
}

async function connect() {
  const env = requireEnv();
  const file = deploymentFile(env);
  const deployment = loadDeployment(file);
  if (deployment === null) {
    throw new Error(`No Settings instance (${file} missing). Launch one first: just settings-init`);
  }
  const connected = await createContractStageFromEnv({ env, deployment });
  const address = await connected.wallet.getChangeAddress();
  return { ...connected, address };
}

/** Sign with the wallet (payer and every role key), submit, wait. */
async function submit(
  built: BuiltTx,
  provider: ChainProvider,
  address: string,
  what: string,
): Promise<string> {
  await built.sign();
  await built.submit();
  await waitForTx(provider, built.txHash, address);
  console.log(`${what}\n  tx: ${built.txHash}`);
  return built.txHash;
}

const fmt = (ms: number) => new Date(ms).toISOString();

function describe(project: Project): string {
  const d = project.datum;
  const lines = [
    `Project ${d.id}`,
    `  status:   ${d.status}${d.status === "Building" ? ` (next milestone ${d.next + 1}/${d.milestones.length})` : ""}`,
    `  raised:   ${d.raised} / ${d.goal} (raise closes ${fmt(d.raiseDeadline)})`,
    `  vault:    ${project.vault}   shares: ${d.shares}   fee: ${d.feeBps / 100}%`,
    ...d.milestones.map(
      (m, i) =>
        `  ${i < d.next ? "✓" : "·"} milestone ${i + 1}: ${m.amount} by ${fmt(m.deadline)}`,
    ),
  ];
  if (d.evidence) lines.push(`  evidence: ${d.evidence}`);
  return lines.join("\n");
}

async function printStatus(): Promise<void> {
  if (!hasBundledBlueprint()) {
    console.log("No blueprint bundled.");
    console.log("Build the on-chain component first:  just -f ../on-chain/Justfile build");
    return;
  }
  const { project, tusd } = getBundledValidators();
  console.log("Bundled on-chain blueprint:");
  console.log(`  project (mint + spend): ${project.length / 2} bytes`);
  console.log(`  tusd    (test mint):    ${tusd.length / 2} bytes\n`);

  const env = loadEnv();
  if (!env.ok) {
    console.log("To submit transactions, set the following (see .env.example):");
    for (const key of env.missing) console.log(`  - ${key}`);
    return;
  }
  const deployment = loadDeployment(deploymentFile(env.env));
  if (deployment === null) {
    console.log("Environment ready. No Settings instance yet; launch one with: just settings-init");
    return;
  }
  const { settings, contract } = await createContractStageFromEnv({ env: env.env, deployment });
  try {
    const { params, pending } = await settings.read();
    console.log(`Settings ${settings.ref.policyId}`);
    console.log(`  paused: ${params.paused}   fee: ${params.feeBps} bps   treasury: ${params.treasury}`);
    if (pending) {
      console.log(`  pending: ${JSON.stringify(pending.params)} (apply after ${fmt(pending.applyAfter)})`);
    }
    console.log(`Project script ${contract.policyId}\n  address: ${contract.address}`);
    console.log(`tUSD policy ${contract.tusdPolicyId}\n`);
    for (const p of await contract.listProjects()) console.log(describe(p));
  } catch (err) {
    console.log(err instanceof Error ? err.message : String(err));
  }
}

async function settingsInit(applyDelay: number, feeBps: number): Promise<void> {
  const env = requireEnv();
  const { wallet, provider } = await createWalletFromEnv(env);
  const address = await wallet.getChangeAddress();
  if (await topupOnDevnet(provider, address, "10000")) {
    console.log(`Funded ${address.slice(0, 20)}… from the devnet faucet.`);
  }
  const { built, deployment } = await launchSettings({
    provider,
    wallet,
    network: await resolveNetwork(env, provider),
    applyDelay,
    params: { feeBps },
  });
  await submit(built, provider, address, `Settings launched: not paused, fee ${feeBps} bps, treasury = your wallet.`);
  const file = deploymentFile(env);
  saveDeployment(deployment, file);
  console.log(`  saved to ${file}; the project script is bound to it.`);
}

async function changeSettings(change: { paused?: boolean; feeBps?: number }): Promise<void> {
  const { settings, provider, address } = await connect();
  const state = await settings.read();
  const target = { ...state.params, ...change };
  const same = (p: typeof target) => p.paused === target.paused && p.feeBps === target.feeBps;

  let applyAfter: number;
  if (state.pending && same(state.pending.params)) {
    applyAfter = state.pending.applyAfter;
    console.log("That change is already proposed; applying it.");
  } else if (same(state.params) && state.pending === null) {
    console.log("Nothing to change.");
    return;
  } else {
    const proposal = await settings.propose(change);
    await submit(proposal.built, provider, address, `Proposed ${JSON.stringify(change)}.`);
    applyAfter = proposal.applyAfter;
  }
  console.log(`Waiting until ${fmt(applyAfter)} to apply it…`);
  await waitUntil(provider, applyAfter);
  await submit(await settings.apply(), provider, address, `Applied ${JSON.stringify(change)}.`);
}

async function faucet(amount: bigint): Promise<void> {
  const { contract, wallet, provider, address } = await connect();
  if (await topupOnDevnet(provider, address, "10000")) {
    console.log(`Funded ${address.slice(0, 20)}… from the devnet faucet.`);
  }
  await submit(await contract.mintTestUsd(amount, wallet), provider, address, `Minted ${amount} tUSD (test only).`);
}

async function createDemo(raiseMin: number, m1Min: number, m2Min: number): Promise<void> {
  const { contract, wallet, provider, address } = await connect();
  const key = deserializeAddress(address).pubKeyHash;
  const me: Credential = { type: "key", hash: key };
  const now = Date.now();
  const raiseDeadline = now + raiseMin * 60_000;
  const { built, id } = await contract.create(
    {
      issuer: me,
      developer: me,
      verifier: me,
      payout: address,
      stable: { policyId: contract.tusdPolicyId, assetName: TUSD_NAME },
      raiseDeadline,
      milestones: [
        { amount: 6_000n, deadline: raiseDeadline + m1Min * 60_000 },
        { amount: 4_000n, deadline: raiseDeadline + (m1Min + m2Min) * 60_000 },
      ],
    },
    wallet,
  );
  await submit(built, provider, address, "Demo project created (you hold every role).");
  console.log(`  project id: ${id}`);
}

async function withProject(id: string) {
  const connected = await connect();
  const project = await connected.contract.getProject(id);
  if (project === undefined) throw new Error(`No live project ${id}`);
  return { ...connected, project };
}

/** A 64-hex hash as is; otherwise the SHA-256 of a file's bytes or of the text. */
function evidenceHash(input: string): string {
  if (/^[0-9a-f]{64}$/.test(input)) return input;
  const bytes = existsSync(input) ? readFileSync(input) : utf8ToBytes(input);
  return bytesToHex(sha256(bytes));
}

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);
  const need = (n: number, usageLine: string) => {
    if (args.length < n) throw new Error(`usage: ${usageLine}`);
  };
  const amount = (s: string | undefined) => {
    if (!s || !/^\d+$/.test(s)) throw new Error(`Not a whole amount: ${s}`);
    return BigInt(s);
  };

  switch (command) {
    case undefined:
    case "status":
      return printStatus();
    case "settings-init": {
      const delay = Number(args[0] ?? "0");
      const fee = Number(args[1] ?? DEFAULT_FEE_BPS);
      if (!Number.isSafeInteger(delay) || delay < 0 || !Number.isSafeInteger(fee)) {
        throw new Error("usage: settings-init [applyDelayMs] [feeBps]");
      }
      return settingsInit(delay, fee);
    }
    case "pause":
      return changeSettings({ paused: true });
    case "unpause":
      return changeSettings({ paused: false });
    case "fee":
      need(1, "fee <bps>");
      return changeSettings({ feeBps: Number(amount(args[0])) });
    case "faucet":
      need(1, "faucet <amount>");
      return faucet(amount(args[0]));
    case "create-demo":
      return createDemo(Number(args[0] ?? 10), Number(args[1] ?? 30), Number(args[2] ?? 30));
    case "projects": {
      const { contract } = await connect();
      const projects = await contract.listProjects();
      if (projects.length === 0) console.log("No live projects.");
      for (const p of projects) console.log(describe(p));
      return;
    }
    case "invest": {
      need(2, "invest <projectId> <amount>");
      const { contract, wallet, provider, address, project } = await withProject(args[0]!);
      const n = amount(args[1]);
      await submit(await contract.invest(project, n, wallet), provider, address, `Invested ${n}; received ${n} shares.`);
      return;
    }
    case "close-raise": {
      need(1, "close-raise <projectId>");
      const { contract, wallet, provider, address, project } = await withProject(args[0]!);
      await submit(await contract.closeRaise(project, wallet), provider, address, "Raise closed.");
      return;
    }
    case "release": {
      need(2, "release <projectId> <evidence: hash, file or text>");
      const { contract, wallet, provider, address, project } = await withProject(args[0]!);
      const milestone = project.datum.milestones[project.datum.next];
      const hash = evidenceHash(args[1]!);
      await submit(await contract.release(project, hash, wallet), provider, address, `Milestone ${project.datum.next + 1} released.`);
      if (milestone) console.log(`  fee: ${milestoneFee(milestone.amount, project.datum.feeBps)}   evidence: ${hash}`);
      return;
    }
    case "mark-failed": {
      need(1, "mark-failed <projectId>");
      const { contract, wallet, provider, address, project } = await withProject(args[0]!);
      await submit(await contract.markFailed(project, wallet), provider, address, "Project marked failed; refunds are open.");
      return;
    }
    case "refund": {
      need(2, "refund <projectId> <amount>");
      const { contract, wallet, provider, address, project } = await withProject(args[0]!);
      const n = amount(args[1]);
      await submit(await contract.refund(project, n, wallet), provider, address, `Refunded ${n} shares.`);
      return;
    }
    case "close": {
      need(1, "close <projectId>");
      const { contract, wallet, provider, address, project } = await withProject(args[0]!);
      await submit(await contract.close(project, wallet), provider, address, "Project closed.");
      return;
    }
    default:
      throw new Error(`Unknown command "${command}".\n${usage}`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
