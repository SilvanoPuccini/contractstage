import { existsSync } from "node:fs";

import { config as loadDotenv } from "dotenv";
import { type BuiltTx, deserializeAddress, MeshWallet, YaciProvider } from "@meshsdk/core";
import { describe, expect, it } from "vitest";

import { ContractStage, hasBundledBlueprint, type Project, TUSD_NAME } from "./contract.js";
import type { Credential } from "./datum.js";
import { resolveNetwork, waitForTx, waitUntil } from "./node.js";
import { chainTime, launchSettings, ProtocolSettings } from "./settings.js";

// End-to-end test against a real local devnet (Yaci DevKit), with a distinct
// wallet per role: the issuer (also Settings owner and fee treasury), the
// developer (also the payout address), the verifier and an investor.
//
//   A  happy path: create, invest twice up to the goal, close the raise,
//      release both milestones (developer + verifier sign; the fee goes to the
//      treasury), close.
//   B  missed milestone: funded, then its first deadline passes. While the
//      protocol is PAUSED it is marked failed and refunded pro rata, and closed.
//   C  pause: investing in a raising project is rejected while paused.
//
// Gated like the template's test: it runs only when a devnet is up
// (INDEXER_URL) and the on-chain blueprint was built; otherwise it skips.

for (const path of ["../.env", ".env.local", ".env"]) {
  if (existsSync(path)) loadDotenv({ path, override: false });
}

const indexerUrl = (process.env.INDEXER_URL ?? "").trim();
const adminUrl = (process.env.YACI_ADMIN_URL ?? "http://localhost:10000").trim();
const canRun = indexerUrl !== "" && hasBundledBlueprint();
const requireDevnet = (process.env.CARDANO_INIT_REQUIRE_DEVNET ?? "").trim() !== "";

if (requireDevnet && indexerUrl !== "" && !hasBundledBlueprint()) {
  describe("ContractStage on a Yaci devnet", () => {
    it("must run under CARDANO_INIT_REQUIRE_DEVNET (devnet is live)", () => {
      throw new Error("Devnet is live but no bundled blueprint — build the on-chain component first.");
    });
  });
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function poll<T>(fn: () => Promise<T>, ok: (v: T) => boolean, tries = 60): Promise<T> {
  for (let i = 0; i < tries; i++) {
    const value = await fn();
    if (ok(value)) return value;
    await wait(1000);
  }
  throw new Error("timed out waiting for the devnet");
}

type Party = { wallet: MeshWallet; address: string; key: Credential };

(canRun ? describe : describe.skip)("ContractStage on a Yaci devnet", () => {
  it("runs the project lifecycle with separate keys per role", async () => {
    const provider = new YaciProvider(indexerUrl, adminUrl);

    const party = async (): Promise<Party> => {
      const brewed = MeshWallet.brew();
      const words = Array.isArray(brewed) ? brewed : String(brewed).split(" ");
      const wallet = new MeshWallet({
        networkId: 0,
        fetcher: provider,
        submitter: provider,
        key: { type: "mnemonic", words },
      });
      await wallet.init();
      const address = await wallet.getChangeAddress();
      await provider.addressTopup(address, "10"); // collateral
      await provider.addressTopup(address, "10000");
      await poll(() => provider.fetchAddressUTxOs(address), (u) => u.length >= 2);
      return { wallet, address, key: { type: "key", hash: deserializeAddress(address).pubKeyHash } };
    };
    const issuer = await party();
    const developer = await party();
    const verifier = await party();
    const investor = await party();

    const network = await resolveNetwork(
      {
        network: "preview",
        networkId: 0,
        provider: { kind: "yaci", url: indexerUrl, adminUrl },
        mnemonic: [],
      },
      provider,
    );

    /** Sign with every given party (the payer first), submit, wait. */
    const run = async (built: BuiltTx, payer: Party, ...cosigners: Party[]) => {
      await built.sign({ signers: [payer.wallet, ...cosigners.map((p) => p.wallet)] });
      expect(built.missing).toEqual([]);
      await built.submit();
      await waitForTx(provider, built.txHash, payer.address);
    };

    // Settings: not paused, 2 % fee to the issuer's address.
    const launch = await launchSettings({
      provider,
      wallet: issuer.wallet,
      network,
      params: { feeBps: 200, treasury: issuer.address },
    });
    await run(launch.built, issuer);
    const settings = new ProtocolSettings({ provider, wallet: issuer.wallet, network, deployment: launch.deployment });
    const contract = new ContractStage({ provider, network, settings: settings.ref });
    const tusd = contract.tusdUnit;
    const balance = async (address: string, unit: string) =>
      (await provider.fetchAddressUTxOs(address)).reduce(
        (sum, u) => sum + BigInt(u.output.amount.find((a) => a.unit === unit)?.quantity ?? "0"),
        0n,
      );
    const reload = async (id: string): Promise<Project> => {
      const project = await contract.getProject(id);
      expect(project, `project ${id} should be live`).toBeDefined();
      return project!;
    };

    // The investor gets test stablecoins.
    await run(await contract.mintTestUsd(30_000n, investor.wallet), investor);
    expect(await balance(investor.address, tusd)).toBe(30_000n);

    const now = await chainTime(provider);
    const terms = (raiseDeadline: number, m1: number, m2: number) => ({
      issuer: issuer.key,
      developer: developer.key,
      verifier: verifier.key,
      payout: developer.address,
      stable: { policyId: contract.tusdPolicyId, assetName: TUSD_NAME },
      raiseDeadline,
      milestones: [
        { amount: 6_000n, deadline: m1 },
        { amount: 4_000n, deadline: m2 },
      ],
    });
    const hour = 3_600_000;

    // ---------------------------------------------------------------- B (setup)
    // Created first so its first deadline has passed by the time we need it.
    const b = await contract.create(terms(now + 60_000, now + 90_000, now + hour), issuer.wallet);
    await run(b.built, issuer);
    await run(await contract.invest(await reload(b.id), 10_000n, investor.wallet), investor, issuer);
    await run(await contract.closeRaise(await reload(b.id), developer.wallet), developer);
    expect((await reload(b.id)).datum.status).toBe("Building");

    // ---------------------------------------------------------------- A
    const a = await contract.create(terms(now + hour, now + 2 * hour, now + 3 * hour), issuer.wallet);
    await run(a.built, issuer);
    let project = await reload(a.id);
    expect(project.datum).toMatchObject({ status: "Raising", goal: 10_000n, feeBps: 200 });

    // Investing needs the issuer's (KYC) signature.
    const unsigned = await contract.invest(project, 6_000n, investor.wallet);
    await unsigned.sign({ signers: [investor.wallet] });
    expect(unsigned.missing.map((k) => k.keyHash)).toContain(issuer.key.hash);

    await run(await contract.invest(project, 6_000n, investor.wallet), investor, issuer);
    await run(await contract.invest(await reload(a.id), 4_000n, investor.wallet), investor, issuer);
    project = await reload(a.id);
    expect(project.vault).toBe(10_000n);
    expect(await balance(investor.address, contract.shareUnit(a.id))).toBe(10_000n);

    await run(await contract.closeRaise(project, developer.wallet), developer);
    project = await reload(a.id);
    expect(project.datum.status).toBe("Building");

    // Milestone 1: developer and verifier sign; 2 % goes to the treasury.
    const treasuryBefore = await balance(issuer.address, tusd);
    await run(await contract.release(project, "a1".repeat(32), developer.wallet), developer, verifier);
    expect(await balance(developer.address, tusd)).toBe(5_880n);
    expect((await balance(issuer.address, tusd)) - treasuryBefore).toBe(120n);
    project = await reload(a.id);
    expect(project.datum).toMatchObject({ next: 1, evidence: "a1".repeat(32), status: "Building" });
    expect(project.vault).toBe(4_000n);

    // Milestone 2 completes the project; the vault is empty.
    await run(await contract.release(project, "a2".repeat(32), developer.wallet), developer, verifier);
    project = await reload(a.id);
    expect(project.datum.status).toBe("Completed");
    expect(project.vault).toBe(0n);
    expect(await balance(developer.address, tusd)).toBe(5_880n + 3_920n);

    await run(await contract.close(project, issuer.wallet), issuer);
    expect(await contract.getProject(a.id)).toBeUndefined();

    // ---------------------------------------------------------------- C (setup)
    const c = await contract.create(terms(now + hour, now + 2 * hour, now + 3 * hour), issuer.wallet);
    await run(c.built, issuer);

    // ---------------------------------------------------------------- pause
    const proposal = await settings.proposePaused(true);
    await run(proposal.built, issuer);
    await waitUntil(provider, proposal.applyAfter);
    await run(await settings.apply(), issuer);
    expect((await settings.read()).params.paused).toBe(true);

    // C: no new investment while paused.
    await expect(contract.invest(await reload(c.id), 1_000n, investor.wallet)).rejects.toThrow();

    // B: the first milestone was missed. Fail it and refund, while paused.
    await waitUntil(provider, now + 90_000 + 2_000);
    await run(await contract.markFailed(await reload(b.id), investor.wallet), investor);
    expect((await reload(b.id)).datum.status).toBe("Failed");

    const before = await balance(investor.address, tusd);
    await run(await contract.refund(await reload(b.id), 4_000n, investor.wallet), investor);
    await run(await contract.refund(await reload(b.id), 6_000n, investor.wallet), investor);
    expect((await balance(investor.address, tusd)) - before).toBe(10_000n);
    expect(await balance(investor.address, contract.shareUnit(b.id))).toBe(0n);
    project = await reload(b.id);
    expect(project.datum.shares).toBe(0n);
    expect(project.vault).toBe(0n);

    await run(await contract.close(project, issuer.wallet), issuer);
    expect(await contract.getProject(b.id)).toBeUndefined();
  }, 900_000);
});
