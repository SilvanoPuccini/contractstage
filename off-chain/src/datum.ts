import {
  type Data,
  deserializeAddress,
  deserializeDatum,
  mConStr,
  mConStr0,
  mConStr1,
  serializeAddressObj,
} from "@meshsdk/core";
import { blake2b } from "@noble/hashes/blake2b";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils";

// Plutus data encoding of the ContractStage types (on-chain/lib/contractstage).
// Everything here is pure: no provider, no wallet, safe in a browser. Data is
// built in Mesh's format (`mConStr*`, hex strings for bytes, bigint for
// integers) and read back from the JSON form `deserializeDatum` returns.

/** A payment credential: a verification key hash or a script hash. */
export type Credential = { type: "key" | "script"; hash: string };

/** One construction milestone: the stablecoin it unlocks and its deadline. */
export type Milestone = { amount: bigint; deadline: number };

export type Status = "Raising" | "Building" | "Failed" | "Completed";
export const STATUSES: readonly Status[] = ["Raising", "Building", "Failed", "Completed"];

/** The project datum, as `project.ak` stores it in the project UTxO. */
export type ProjectDatum = {
  /** blake2b-224 of the seed output reference (see `projectId`). */
  id: string;
  /** The regulated issuer: co-signs every investment (KYC) and closes. */
  issuer: Credential;
  /** The developer: co-signs every milestone release. */
  developer: Credential;
  /** The independent verifier (site inspector): co-signs every release. */
  verifier: Credential;
  /** Where released milestones are paid (bech32). */
  payout: string;
  /** The stablecoin the project raises in. */
  stablePolicy: string;
  /** Hex asset name of the stablecoin. */
  stableName: string;
  /** Stablecoin to raise; equals the sum of the milestones. */
  goal: bigint;
  /** Last moment (POSIX ms) to invest. */
  raiseDeadline: number;
  milestones: Milestone[];
  /** Platform fee in basis points, copied from Settings at creation. */
  feeBps: number;
  /** Index of the next milestone to release. */
  next: number;
  /** Stablecoin invested so far. */
  raised: bigint;
  /** Shares outstanding (one share per stablecoin unit invested). */
  shares: bigint;
  status: Status;
  /** Hash of the evidence of the last released milestone. */
  evidence: string | null;
};

/** The protocol-wide parameters stored in the Settings UTxO. */
export type ProtocolParams = {
  /** Stops Create, Invest and Release. Never blocks refunds. */
  paused: boolean;
  /** Fee for new projects, in basis points (at most 1000). */
  feeBps: number;
  /** Where platform fees are paid (bech32). */
  treasury: string;
};

// ---------------------------------------------------------------- ids, names

/**
 * The project id: blake2b-224 of the seed's transaction id followed by its
 * output index as 2 big-endian bytes (`types.project_id` on-chain).
 */
export function projectId(seed: { txHash: string; outputIndex: number }): string {
  if (!Number.isInteger(seed.outputIndex) || seed.outputIndex < 0 || seed.outputIndex > 0xffff) {
    throw new Error(`Seed output index out of range: ${seed.outputIndex}`);
  }
  const index = new Uint8Array([seed.outputIndex >> 8, seed.outputIndex & 0xff]);
  const bytes = new Uint8Array([...hexToBytes(seed.txHash), ...index]);
  return bytesToHex(blake2b(bytes, { dkLen: 28 }));
}

/** Hex asset name of a project's NFT: "N" ++ id. */
export const nftName = (id: string) => `4e${id}`;
/** Hex asset name of a project's investor shares: "S" ++ id. */
export const shareName = (id: string) => `53${id}`;

/** Stablecoin returned for burning `amount` shares of a failed project. */
export function refundAmount(amount: bigint, vault: bigint, shares: bigint): bigint {
  if (shares <= 0n) throw new Error("No shares outstanding");
  return (amount * vault) / shares;
}

/** Platform fee taken from a released milestone (floor). */
export const milestoneFee = (amount: bigint, feeBps: number) =>
  (amount * BigInt(feeBps)) / 10_000n;

// ---------------------------------------------------------------- encoding

const option = (value: Data | null): Data => (value === null ? mConStr1([]) : mConStr0([value]));

export function credentialData(credential: Credential): Data {
  return credential.type === "key" ? mConStr0([credential.hash]) : mConStr1([credential.hash]);
}

/** A bech32 address as a Plutus `Address`. Pointer addresses are not supported. */
export function addressData(bech32: string): Data {
  const a = deserializeAddress(bech32);
  const payment = a.pubKeyHash
    ? mConStr0([a.pubKeyHash])
    : a.scriptHash
      ? mConStr1([a.scriptHash])
      : null;
  if (payment === null) throw new Error(`Address has no payment credential: ${bech32}`);
  const stake = a.stakeCredentialHash
    ? mConStr0([mConStr0([mConStr0([a.stakeCredentialHash])])])
    : a.stakeScriptCredentialHash
      ? mConStr0([mConStr0([mConStr1([a.stakeScriptCredentialHash])])])
      : mConStr1([]);
  return mConStr0([payment, stake]);
}

export function projectDatumData(d: ProjectDatum): Data {
  return mConStr0([
    d.id,
    credentialData(d.issuer),
    credentialData(d.developer),
    credentialData(d.verifier),
    addressData(d.payout),
    d.stablePolicy,
    d.stableName,
    d.goal,
    BigInt(d.raiseDeadline),
    d.milestones.map((m) => mConStr0([m.amount, BigInt(m.deadline)])),
    BigInt(d.feeBps),
    BigInt(d.next),
    d.raised,
    d.shares,
    mConStr(STATUSES.indexOf(d.status), []),
    option(d.evidence),
  ]);
}

/** `ContractStageSettings { params: Params { pause_protocol, fee_bps, treasury } }`. */
export function protocolParamsData(p: ProtocolParams): Data {
  return mConStr0([
    mConStr0([p.paused ? mConStr1([]) : mConStr0([]), BigInt(p.feeBps), addressData(p.treasury)]),
  ]);
}

/** Mint redeemers of the `project` policy. */
export const MintRedeemer = {
  create: (seed: { txHash: string; outputIndex: number }): Data =>
    mConStr0([mConStr0([seed.txHash, BigInt(seed.outputIndex)])]),
  delegate: (): Data => mConStr1([]),
};

/** Spend redeemers of the `project` validator. */
export const SpendRedeemer = {
  invest: (amount: bigint): Data => mConStr(0, [amount]),
  closeRaise: (): Data => mConStr(1, []),
  release: (evidence: string): Data => mConStr(2, [evidence]),
  markFailed: (): Data => mConStr(3, []),
  refund: (amount: bigint): Data => mConStr(4, [amount]),
  close: (): Data => mConStr(5, []),
};

// ---------------------------------------------------------------- decoding

/** Plutus data in the JSON form `deserializeDatum` returns. */
export type PlutusJson = {
  constructor?: number | bigint;
  fields?: PlutusJson[];
  int?: number | bigint;
  bytes?: string;
  list?: PlutusJson[];
};

function constr(value: PlutusJson | undefined, what: string): { index: number; fields: PlutusJson[] } {
  const index = value?.constructor;
  if ((typeof index !== "number" && typeof index !== "bigint") || !Array.isArray(value?.fields)) {
    throw new Error(`Malformed ${what}`);
  }
  return { index: Number(index), fields: value.fields };
}

function int(value: PlutusJson | undefined, what: string): bigint {
  if (typeof value?.int !== "number" && typeof value?.int !== "bigint") {
    throw new Error(`Malformed ${what}`);
  }
  return BigInt(value.int);
}

function bytes(value: PlutusJson | undefined, what: string): string {
  if (typeof value?.bytes !== "string") throw new Error(`Malformed ${what}`);
  return value.bytes;
}

function credential(value: PlutusJson | undefined): Credential {
  const { index, fields } = constr(value, "credential");
  return { type: index === 0 ? "key" : "script", hash: bytes(fields[0], "credential hash") };
}

function address(value: PlutusJson | undefined, networkId: number): string {
  constr(value, "address");
  return serializeAddressObj(value as Parameters<typeof serializeAddressObj>[0], networkId);
}

/** Decode a project UTxO's inline datum (CBOR hex). */
export function decodeProjectDatum(datumCbor: string, networkId: number): ProjectDatum {
  const { fields: f } = constr(deserializeDatum<PlutusJson>(datumCbor), "project datum");
  if (f.length !== 16) throw new Error("Malformed project datum");
  const status = constr(f[14], "status").index;
  const evidence = constr(f[15], "evidence");
  return {
    id: bytes(f[0], "id"),
    issuer: credential(f[1]),
    developer: credential(f[2]),
    verifier: credential(f[3]),
    payout: address(f[4], networkId),
    stablePolicy: bytes(f[5], "stable policy"),
    stableName: bytes(f[6], "stable name"),
    goal: int(f[7], "goal"),
    raiseDeadline: Number(int(f[8], "raise deadline")),
    milestones: (f[9]?.list ?? []).map((m) => {
      const { fields } = constr(m, "milestone");
      return { amount: int(fields[0], "amount"), deadline: Number(int(fields[1], "deadline")) };
    }),
    feeBps: Number(int(f[10], "fee")),
    next: Number(int(f[11], "next")),
    raised: int(f[12], "raised"),
    shares: int(f[13], "shares"),
    status: STATUSES[status] ?? (() => { throw new Error("Malformed status"); })(),
    evidence: evidence.index === 0 ? bytes(evidence.fields[0], "evidence") : null,
  };
}

/** Decode a Settings value (`ContractStageSettings`). */
export function decodeProtocolParams(value: PlutusJson | undefined, networkId: number): ProtocolParams {
  const outer = constr(value, "settings value");
  const { fields } = constr(outer.fields[0], "settings params");
  if (outer.index !== 0 || fields.length !== 3) {
    throw new Error("Settings value is not a ContractStageSettings record");
  }
  const flag = constr(fields[0], "pause flag").index;
  if (flag !== 0 && flag !== 1) throw new Error("Settings value is not a ContractStageSettings record");
  return {
    paused: flag === 1,
    feeBps: Number(int(fields[1], "fee")),
    treasury: address(fields[2], networkId),
  };
}
