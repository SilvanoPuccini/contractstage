import { deserializeAddress, serializeData } from "@meshsdk/core";
import { settingsDatumToData } from "@contracts-library/meshjs";
import { describe, expect, it } from "vitest";

import {
  decodeProjectDatum,
  milestoneFee,
  nftName,
  projectDatumData,
  type ProjectDatum,
  projectId,
  protocolParamsData,
  refundAmount,
  shareName,
} from "./datum.js";
import { decodeSettings } from "./settings.js";

// Offline: datum encoding, ids and arithmetic are pure.

// A preprod base address (key payment + key stake) and an enterprise one.
const BASE =
  "addr_test1qzug0sgszlez8lazkp2qfhwsht4wkcgvrcpzh9p9urrkh9y66z09lradux73uuv943qw9zn6hlfzdyguevpfddpddemsq9z3u4";
const KEY = deserializeAddress(BASE).pubKeyHash;

const DATUM: ProjectDatum = {
  id: projectId({ txHash: "ab".repeat(32), outputIndex: 1 }),
  issuer: { type: "key", hash: "a1".repeat(28) },
  developer: { type: "key", hash: "d1".repeat(28) },
  verifier: { type: "script", hash: "e1".repeat(28) },
  payout: BASE,
  stablePolicy: "55".repeat(28),
  stableName: "74555344",
  goal: 10_000n,
  raiseDeadline: 1_700_000_000_000,
  milestones: [
    { amount: 6_000n, deadline: 1_700_000_100_000 },
    { amount: 4_000n, deadline: 1_700_000_200_000 },
  ],
  feeBps: 200,
  next: 1,
  raised: 10_000n,
  shares: 10_000n,
  status: "Building",
  evidence: "e0".repeat(32),
};

const toCbor = (data: Parameters<typeof serializeData>[0]) => serializeData(data, "Mesh");

describe("project id", () => {
  // Same vectors as `project_id_vector_*` in on-chain/lib/contractstage/types.ak.
  it("matches the on-chain derivation", () => {
    expect(projectId({ txHash: "ab".repeat(32), outputIndex: 1 })).toBe(
      "a027f2cb2f780f04bb32ea3167cb95f2ee0b3286a8e4e4a3b3f7f19e",
    );
    expect(projectId({ txHash: "00".repeat(32), outputIndex: 258 })).toBe(
      "2c3ae487e0b37e7d97a65435c3e1b7d4bce6d1d4adb4f90f57cf0385",
    );
  });

  it("rejects an output index that does not fit in 2 bytes", () => {
    expect(() => projectId({ txHash: "00".repeat(32), outputIndex: 65_536 })).toThrow();
  });

  it("names the NFT and the shares with distinct prefixes", () => {
    expect(nftName("aa")).toBe("4eaa");
    expect(shareName("aa")).toBe("53aa");
  });
});

describe("project datum", () => {
  it("round-trips through CBOR", () => {
    expect(decodeProjectDatum(toCbor(projectDatumData(DATUM)), 0)).toEqual(DATUM);
  });

  it.each(["Raising", "Failed", "Completed"] as const)("round-trips status %s", (status) => {
    const datum = { ...DATUM, status, evidence: null };
    expect(decodeProjectDatum(toCbor(projectDatumData(datum)), 0)).toEqual(datum);
  });

  it("encodes the address as a Plutus Address", () => {
    const cbor = toCbor(projectDatumData(DATUM));
    // The payout's payment key hash is in the datum.
    expect(cbor).toContain(KEY);
  });

  it("rejects data that is not a project datum", () => {
    expect(() => decodeProjectDatum(toCbor(protocolParamsData({ paused: false, feeBps: 1, treasury: BASE })), 0)).toThrow(
      /Malformed/,
    );
  });
});

describe("settings value", () => {
  it.each([true, false])("round-trips paused = %s with a pending change", (paused) => {
    const current = { paused, feeBps: 200, treasury: BASE };
    const next = { paused: !paused, feeBps: 300, treasury: BASE };
    const cbor = toCbor(
      settingsDatumToData({
        current: protocolParamsData(current),
        next: protocolParamsData(next),
        nextApply: 1_700_000_000_000,
      }),
    );
    expect(decodeSettings(cbor, 0).state).toEqual({
      params: current,
      pending: { params: next, applyAfter: 1_700_000_000_000 },
    });
  });

  it("decodes a datum with no pending proposal", () => {
    const params = { paused: false, feeBps: 0, treasury: BASE };
    const cbor = toCbor(
      settingsDatumToData({ current: protocolParamsData(params), next: null, nextApply: null }),
    );
    expect(decodeSettings(cbor, 0).state).toEqual({ params, pending: null });
  });
});

describe("arithmetic (mirrors project.ak)", () => {
  it("takes the fee in basis points, rounded down", () => {
    expect(milestoneFee(6_000n, 200)).toBe(120n);
    expect(milestoneFee(99n, 200)).toBe(1n);
    expect(milestoneFee(49n, 200)).toBe(0n);
  });

  it("refunds pro rata, rounded down, and drains the vault exactly", () => {
    let vault = 3_333n;
    let shares = 10_000n;
    for (const burn of [1_000n, 4_000n, 5_000n]) {
      const paid = refundAmount(burn, vault, shares);
      vault -= paid;
      shares -= burn;
    }
    expect(shares).toBe(0n);
    expect(vault).toBe(0n);
  });
});
