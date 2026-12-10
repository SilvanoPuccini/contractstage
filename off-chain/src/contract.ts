import {
  applyParamsToScript,
  type BuiltTx,
  guard,
  type IFetcher,
  type ISubmitter,
  mConStr0,
  mint,
  type NetworkInput,
  networkConfig,
  output,
  referenceInput,
  resolveScriptHash,
  spend,
  stringToHex,
  TxBuilder,
  type TxWallet,
  type UTxO,
  validity,
} from "@meshsdk/core";

import { bundledBlueprint } from "./blueprint.generated.js";
import {
  type Credential,
  decodeProjectDatum,
  milestoneFee,
  MintRedeemer,
  type Milestone,
  nftName,
  projectDatumData,
  type ProjectDatum,
  projectId,
  type ProtocolParams,
  refundAmount,
  shareName,
  SpendRedeemer,
} from "./datum.js";
import { decodeSettings } from "./settings.js";

// Core, framework-agnostic bindings for the ContractStage `project` validator
// (on-chain/validators/project.ak; spec/contractstage.md). No Node-only
// dependencies, so it is safe to import in a browser frontend as well as a
// backend. The on-chain blueprint is bundled in at build time from
// ../blueprint/plutus.json (see scripts/bundle-blueprint.mjs).
//
// One script is both the minting policy (project NFT, investor shares) and the
// spending validator (the project UTxO, which holds the NFT, the stablecoin
// vault and the datum). Every method returns a built, UNSIGNED transaction:
// `await built.sign({ signers: [...] })` then `await built.submit()`. A
// transaction that needs a key other than the payer's (the issuer's on an
// investment, the developer's and verifier's on a release) lists it in
// `built.missing` until that key has signed.

/** Plutus language version the on-chain validators are compiled to. */
export const LANGUAGE_VERSION = "V3" as const;

/**
 * Shape of the CIP-57 blueprint produced by the on-chain `aiken build`. Only
 * the fields this library reads are named.
 */
export type Blueprint = {
  validators: { title: string; compiledCode: string; [key: string]: unknown }[];
  [key: string]: unknown;
};

/** The compiled validators ContractStage needs. */
export type ContractStageValidators = {
  /** `project` (mint + spend), not yet parameterised. */
  project: string;
  /** `tusd`: the test-only stablecoin policy. */
  tusd: string;
};

// Aiken prefixes validator titles with their module name, e.g.
// "project.project.spend". Match on the "<validator>.<purpose>" suffix.
export function findValidator(blueprint: Blueprint, suffix: string): string {
  const validator = blueprint.validators.find(
    (v) => v.title === suffix || v.title.endsWith(`.${suffix}`),
  );
  if (!validator) {
    const known = blueprint.validators.map((v) => v.title).join(", ");
    throw new Error(`Validator "${suffix}" not found in blueprint. Available: ${known}`);
  }
  return validator.compiledCode;
}

export function getValidators(blueprint: Blueprint): ContractStageValidators {
  return {
    project: findValidator(blueprint, "project.spend"),
    tusd: findValidator(blueprint, "tusd.mint"),
  };
}

export { bundledBlueprint };

/** Whether a blueprint was bundled into this build. */
export function hasBundledBlueprint(): boolean {
  return bundledBlueprint !== null;
}

/** The validators bundled at build time. Throws if none was bundled. */
export function getBundledValidators(): ContractStageValidators {
  if (bundledBlueprint === null) {
    throw new Error(
      "No blueprint was bundled into this build. Build the on-chain component " +
        "(its `just build` writes ../blueprint/plutus.json), then run the " +
        "off-chain `just build`.",
    );
  }
  return getValidators(bundledBlueprint);
}

/**
 * Where the contracts read the chain and send transactions. Every Mesh
 * provider (BlockfrostProvider, YaciProvider, ...) is both. Give a MeshWallet
 * the same provider object: its UTxO reads are cached for 10 s, and a submit
 * clears that cache.
 */
export type ContractStageProvider = IFetcher & ISubmitter;

/** The Settings instance: its NFT (policy id + hex name) and address. */
export type SettingsRef = {
  policyId: string;
  tokenName: string;
  address: string;
};

/** The UTxO holding the settings NFT, or undefined if it isn't on chain. */
export async function findSettingsUtxo(
  fetcher: IFetcher,
  settings: SettingsRef,
): Promise<UTxO | undefined> {
  const utxos = await fetcher.fetchAddressUTxOs(
    settings.address,
    settings.policyId + settings.tokenName,
  );
  return utxos.find((u) => u.output.plutusData !== undefined);
}

/** The asset name of the test stablecoin, "tUSD", in hex. */
export const TUSD_NAME = stringToHex("tUSD");

/** Lovelace locked in a new project UTxO; covers the datum as it grows. */
export const PROJECT_LOVELACE = 5_000_000n;

/**
 * How long a transaction stays valid when nothing else bounds it. It must
 * outlast block production (about 20 s on public networks) plus submission.
 */
export const TX_TTL_MS = 180_000;

/**
 * Margin kept before a deadline: the upper bound of a validity range is
 * rounded to a slot, and the validator wants it strictly before the deadline.
 */
const DEADLINE_MARGIN_MS = 5_000;

/** The terms a new project is created with. */
export type ProjectTerms = {
  issuer: Credential;
  developer: Credential;
  verifier: Credential;
  /** Where released milestones are paid (bech32). */
  payout: string;
  /** The stablecoin: policy id and hex asset name. */
  stable: { policyId: string; assetName: string };
  /** Last moment (POSIX ms) to invest. */
  raiseDeadline: number;
  /** In order; deadlines strictly increasing and after `raiseDeadline`. */
  milestones: Milestone[];
};

/** A project UTxO and its decoded datum. */
export type Project = {
  utxo: UTxO;
  datum: ProjectDatum;
  /** Stablecoin held in the vault. */
  vault: bigint;
};

export type ContractStageInput = {
  provider: ContractStageProvider;
  /** "preview", "preprod", "mainnet", or a devnet's `customNetwork(...)`. */
  network: NetworkInput;
  /** The Settings instance the `project` script is bound to. */
  settings: SettingsRef;
  /**
   * The chain's current time (POSIX ms). Validity ranges start here. Default:
   * the latest block's time from the provider.
   */
  now?: () => Promise<number>;
  /**
   * How long transactions stay valid (ms), when no deadline bounds them
   * sooner. Default `TX_TTL_MS`. Raise it when a second party co-signs later,
   * e.g. a verifier signing a release from another wallet.
   */
  ttlMs?: number;
};

/** A required signature, when the credential is a key. */
const keyGuard = (credential: Credential, label: string) =>
  credential.type === "key" ? [guard.pubKey({ keyHash: credential.hash, label })] : [];

function quantityOf(utxo: UTxO, unit: string): bigint {
  return BigInt(utxo.output.amount.find((a) => a.unit === unit)?.quantity ?? "0");
}

export class ContractStage {
  readonly provider: ContractStageProvider;
  readonly settings: SettingsRef;
  readonly networkId: number;
  /** The `project` script, parameterised by the Settings NFT. */
  readonly projectScript: string;
  /** Policy id of project NFTs and shares (= the project script hash). */
  readonly policyId: string;
  /** Address of every project UTxO. */
  readonly address: string;
  /** The test-only stablecoin policy and its policy id. */
  readonly tusdScript: string;
  readonly tusdPolicyId: string;
  private readonly builder: TxBuilder;
  private readonly now: () => Promise<number>;
  private readonly ttlMs: number;

  constructor(input: ContractStageInput) {
    this.provider = input.provider;
    this.settings = input.settings;
    this.networkId = networkConfig(input.network).networkId;
    this.builder = new TxBuilder({ network: input.network, provider: input.provider });
    this.ttlMs = input.ttlMs ?? TX_TTL_MS;
    this.now =
      input.now ??
      (async () => {
        const block = await input.provider.get("blocks/latest");
        return Number(block.time) * 1000;
      });

    const validators = getBundledValidators();
    this.projectScript = applyParamsToScript(validators.project, [
      input.settings.policyId,
      input.settings.tokenName,
    ]);
    this.policyId = resolveScriptHash(this.projectScript, LANGUAGE_VERSION);
    this.address = this.builder.scriptAddress({
      code: this.projectScript,
      version: LANGUAGE_VERSION,
    });
    // A blueprint's compiledCode is CBOR once; a transaction carries the
    // script CBOR-wrapped twice, which applyParamsToScript produces. Without
    // parameters we still pass it through, or the policy id computed here
    // differs from the one the builder mints under.
    this.tusdScript = applyParamsToScript(validators.tusd, []);
    this.tusdPolicyId = resolveScriptHash(this.tusdScript, LANGUAGE_VERSION);
  }

  private get script() {
    return { code: this.projectScript, version: LANGUAGE_VERSION };
  }

  // ------------------------------------------------------------- reading

  /** The Settings UTxO and the protocol parameters it holds. */
  async protocol(): Promise<{ utxo: UTxO; params: ProtocolParams }> {
    const utxo = await findSettingsUtxo(this.provider, this.settings);
    if (utxo === undefined) {
      throw new Error(`Settings UTxO not found at ${this.settings.address}.`);
    }
    return {
      utxo,
      params: decodeSettings(utxo.output.plutusData!, this.networkId).state.params,
    };
  }

  /** Decode a project UTxO. Throws if it is not one. */
  toProject(utxo: UTxO): Project {
    if (utxo.output.plutusData === undefined) throw new Error("Not a project UTxO: no datum");
    const datum = decodeProjectDatum(utxo.output.plutusData, this.networkId);
    if (quantityOf(utxo, this.policyId + nftName(datum.id)) !== 1n) {
      throw new Error("Not a project UTxO: missing its NFT");
    }
    return { utxo, datum, vault: quantityOf(utxo, datum.stablePolicy + datum.stableName) };
  }

  /** Every live project. UTxOs without a project NFT (spam) are ignored. */
  async listProjects(): Promise<Project[]> {
    const utxos = await this.provider.fetchAddressUTxOs(this.address);
    return utxos.flatMap((utxo) => {
      try {
        return [this.toProject(utxo)];
      } catch {
        return [];
      }
    });
  }

  /** The live project with this id, or undefined once it is closed. */
  async getProject(id: string): Promise<Project | undefined> {
    const utxos = await this.provider.fetchAddressUTxOs(
      this.address,
      this.policyId + nftName(id),
    );
    return utxos.length === 1 ? this.toProject(utxos[0]!) : undefined;
  }

  /** The unit (policy id + hex name) of a project's investor shares. */
  shareUnit(id: string): string {
    return this.policyId + shareName(id);
  }

  /** The unit of the test stablecoin. */
  get tusdUnit(): string {
    return this.tusdPolicyId + TUSD_NAME;
  }

  // ------------------------------------------------------------- parts

  private spendProject(project: Project, redeemer: ReturnType<typeof SpendRedeemer.close>) {
    return spend.plutus({
      utxo: project.utxo,
      script: this.script,
      redeemer: { data: redeemer },
      datum: "inline",
      label: "project",
    });
  }

  /** The continuing project output: same lovelace and NFT, new vault and datum. */
  private continueProject(project: Project, datum: ProjectDatum, vault: bigint) {
    const stableUnit = datum.stablePolicy + datum.stableName;
    return output({
      address: this.address,
      value: {
        lovelace: quantityOf(project.utxo, "lovelace"),
        [this.policyId + nftName(datum.id)]: 1n,
        ...(vault > 0n ? { [stableUnit]: vault } : {}),
      },
      datum: { type: "inline", data: projectDatumData(datum) },
      label: "project",
    });
  }

  /** A validity range from the chain's now until before `deadline`. */
  private async before(deadline: number) {
    const now = await this.now();
    const until = Math.min(now + this.ttlMs, deadline - DEADLINE_MARGIN_MS);
    if (until <= now) throw new Error("The deadline has passed (or is too close)");
    return validity({ from: now, until, label: "window" });
  }

  /** A validity range that starts strictly after `deadline`. */
  private async after(deadline: number) {
    const now = await this.now();
    if (now <= deadline) throw new Error("The deadline has not passed yet");
    return validity({ from: now, until: now + this.ttlMs, label: "window" });
  }

  // ------------------------------------------------------------- transactions

  /**
   * Create a project: spend a payer UTxO as the one-shot seed, mint the
   * project NFT and lock it with the initial datum. The issuer must sign; the
   * fee is copied from Settings. Returns the transaction and the project id.
   */
  async create(terms: ProjectTerms, payer: TxWallet): Promise<{ built: BuiltTx; id: string }> {
    const { utxo: settingsUtxo, params } = await this.protocol();
    const { utxos } = await this.builder.readPayer(payer);
    const seed = utxos[0];
    if (seed === undefined) throw new Error("No UTxOs found in the payer's wallet");

    const id = projectId(seed);
    const datum: ProjectDatum = {
      id,
      issuer: terms.issuer,
      developer: terms.developer,
      verifier: terms.verifier,
      payout: terms.payout,
      stablePolicy: terms.stable.policyId,
      stableName: terms.stable.assetName,
      goal: terms.milestones.reduce((sum, m) => sum + m.amount, 0n),
      raiseDeadline: terms.raiseDeadline,
      milestones: terms.milestones,
      feeBps: params.feeBps,
      next: 0,
      raised: 0n,
      shares: 0n,
      status: "Raising",
      evidence: null,
    };

    const built = await this.builder.build(
      [
        spend.pubKey({ utxo: seed, label: "seed" }),
        mint.plutus({
          script: this.script,
          redeemer: { data: MintRedeemer.create(seed) },
          assets: { [nftName(id)]: 1n },
        }),
        output({
          address: this.address,
          value: { lovelace: PROJECT_LOVELACE, [this.policyId + nftName(id)]: 1n },
          datum: { type: "inline", data: projectDatumData(datum) },
          label: "project",
        }),
        referenceInput({ utxo: settingsUtxo, label: "settings" }),
        ...keyGuard(terms.issuer, "issuer"),
      ],
      { payer },
    );
    return { built, id };
  }

  /**
   * Invest `amount` stablecoin: the payer (the investor) moves it into the
   * vault and receives the same number of shares. The issuer must co-sign
   * (its KYC approval). Only while raising and before the raise deadline.
   */
  async invest(project: Project, amount: bigint, investor: TxWallet): Promise<BuiltTx> {
    const { datum } = project;
    if (datum.status !== "Raising") throw new Error("The project is not raising");
    if (amount <= 0n || datum.raised + amount > datum.goal) {
      throw new Error(`Invest between 1 and ${datum.goal - datum.raised}`);
    }
    const { utxo: settingsUtxo } = await this.protocol();
    const next = { ...datum, raised: datum.raised + amount, shares: datum.shares + amount };
    return this.builder.build(
      [
        this.spendProject(project, SpendRedeemer.invest(amount)),
        mint.plutus({
          script: this.script,
          redeemer: { data: MintRedeemer.delegate() },
          assets: { [shareName(datum.id)]: amount },
        }),
        this.continueProject(project, next, project.vault + amount),
        referenceInput({ utxo: settingsUtxo, label: "settings" }),
        await this.before(datum.raiseDeadline),
        ...keyGuard(datum.issuer, "issuer"),
      ],
      { payer: investor },
    );
  }

  /**
   * Close the raise: Building if the goal was met (any time), otherwise
   * Failed, once the raise deadline has passed. Anyone can submit it.
   */
  async closeRaise(project: Project, payer: TxWallet): Promise<BuiltTx> {
    const { datum } = project;
    if (datum.status !== "Raising") throw new Error("The project is not raising");
    const funded = datum.raised === datum.goal;
    const status = funded ? "Building" : "Failed";
    return this.builder.build(
      [
        this.spendProject(project, SpendRedeemer.closeRaise()),
        this.continueProject(project, { ...datum, status }, project.vault),
        ...(funded ? [] : [await this.after(datum.raiseDeadline)]),
      ],
      { payer },
    );
  }

  /**
   * Release the next milestone: pay it, minus the platform fee, to the payout
   * address, and the fee to the treasury. The developer AND the verifier must
   * sign, before the milestone's deadline. `evidence` is the 32-byte hash (hex)
   * of the milestone's evidence (inspection report, photos, invoices).
   */
  async release(project: Project, evidence: string, payer: TxWallet): Promise<BuiltTx> {
    const { datum } = project;
    const milestone = datum.milestones[datum.next];
    if (datum.status !== "Building" || milestone === undefined) {
      throw new Error("No milestone to release");
    }
    if (!/^[0-9a-f]{64}$/.test(evidence)) throw new Error("Evidence must be a 32-byte hex hash");
    const { utxo: settingsUtxo, params } = await this.protocol();

    const stableUnit = datum.stablePolicy + datum.stableName;
    const fee = milestoneFee(milestone.amount, datum.feeBps);
    const net = milestone.amount - fee;
    const last = datum.next + 1 === datum.milestones.length;
    const next: ProjectDatum = {
      ...datum,
      next: datum.next + 1,
      evidence,
      status: last ? "Completed" : "Building",
    };
    const payments =
      params.treasury === datum.payout || fee === 0n
        ? [output({ address: datum.payout, value: { [stableUnit]: params.treasury === datum.payout ? milestone.amount : net }, label: "payout" })]
        : [
            output({ address: datum.payout, value: { [stableUnit]: net }, label: "payout" }),
            output({ address: params.treasury, value: { [stableUnit]: fee }, label: "fee" }),
          ];

    return this.builder.build(
      [
        this.spendProject(project, SpendRedeemer.release(evidence)),
        this.continueProject(project, next, project.vault - milestone.amount),
        ...payments,
        referenceInput({ utxo: settingsUtxo, label: "settings" }),
        await this.before(milestone.deadline),
        ...keyGuard(datum.developer, "developer"),
        ...keyGuard(datum.verifier, "verifier"),
      ],
      { payer },
    );
  }

  /**
   * Mark the project failed once the next milestone's deadline has passed
   * without a release. Anyone can submit it; it works while paused.
   */
  async markFailed(project: Project, payer: TxWallet): Promise<BuiltTx> {
    const { datum } = project;
    const milestone = datum.milestones[datum.next];
    if (datum.status !== "Building" || milestone === undefined) {
      throw new Error("The project is not building");
    }
    return this.builder.build(
      [
        this.spendProject(project, SpendRedeemer.markFailed()),
        this.continueProject(project, { ...datum, status: "Failed" }, project.vault),
        await this.after(milestone.deadline),
      ],
      { payer },
    );
  }

  /**
   * Refund a failed project: burn `amount` of the payer's shares and take the
   * pro-rata part of the vault. Needs no signature but the share holder's, no
   * Settings, and works while paused.
   */
  async refund(project: Project, amount: bigint, investor: TxWallet): Promise<BuiltTx> {
    const { datum } = project;
    if (datum.status !== "Failed") throw new Error("The project has not failed");
    if (amount <= 0n || amount > datum.shares) {
      throw new Error(`Refund between 1 and ${datum.shares}`);
    }
    const paid = refundAmount(amount, project.vault, datum.shares);
    return this.builder.build(
      [
        this.spendProject(project, SpendRedeemer.refund(amount)),
        mint.plutus({
          script: this.script,
          redeemer: { data: MintRedeemer.delegate() },
          assets: { [shareName(datum.id)]: -amount },
        }),
        this.continueProject(
          project,
          { ...datum, shares: datum.shares - amount },
          project.vault - paid,
        ),
      ],
      { payer: investor },
    );
  }

  /**
   * Close a finished project (Completed, or Failed with every share refunded):
   * burn its NFT and recover the locked ADA. The issuer must sign.
   */
  async close(project: Project, payer: TxWallet): Promise<BuiltTx> {
    const { datum } = project;
    const done =
      datum.status === "Completed" || (datum.status === "Failed" && datum.shares === 0n);
    if (!done) throw new Error("Only a completed or fully refunded project can be closed");
    return this.builder.build(
      [
        this.spendProject(project, SpendRedeemer.close()),
        mint.plutus({
          script: this.script,
          redeemer: { data: MintRedeemer.delegate() },
          assets: { [nftName(datum.id)]: -1n },
        }),
        ...keyGuard(datum.issuer, "issuer"),
      ],
      { payer },
    );
  }

  /** Mint `amount` of the TEST-ONLY stablecoin to the payer. Never on mainnet. */
  async mintTestUsd(amount: bigint, payer: TxWallet): Promise<BuiltTx> {
    if (this.networkId === 1) throw new Error("tUSD is a test asset: not on mainnet");
    return this.builder.build(
      [
        mint.plutus({
          script: { code: this.tusdScript, version: LANGUAGE_VERSION },
          redeemer: { data: mConStr0([]) },
          assets: { [TUSD_NAME]: amount },
        }),
      ],
      { payer },
    );
  }
}
