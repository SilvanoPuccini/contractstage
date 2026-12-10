import { describe, expect, it } from "vitest";

import { refusal, type DeskContext, type TxShape } from "./issuer-policy";

const ctx: DeskContext = {
  issuerKeyHash: "aa".repeat(28),
  projectAddress: "addr_test1_project",
  projectPolicyId: "bb".repeat(28),
};
const id = "cc".repeat(28);
const investor = "dd".repeat(28);

// A well-formed investment: the investor's UTxO and the project are spent, the
// project continues, and shares are minted.
const invest: TxShape = {
  requiredSigners: [investor, ctx.issuerKeyHash],
  spentKeyHashes: [investor, null, investor],
  inputAddresses: ["addr_test1_investor", ctx.projectAddress],
  outputAddresses: [ctx.projectAddress, "addr_test1_investor"],
  mint: [{ policyId: ctx.projectPolicyId, assetName: `53${id}`, quantity: 2500n }],
  withdrawals: 0,
  certificates: 0,
};

describe("issuer desk policy", () => {
  it("co-signs an investment", () => {
    expect(refusal(invest, ctx)).toBeNull();
  });

  it("refuses a transaction that does not ask for the issuer", () => {
    expect(refusal({ ...invest, requiredSigners: [investor] }, ctx)).toMatch(/issuer's signature/);
  });

  it("refuses to spend the issuer's own funds, as input or collateral", () => {
    expect(refusal({ ...invest, spentKeyHashes: [...invest.spentKeyHashes, ctx.issuerKeyHash] }, ctx)).toMatch(
      /issuer's own funds/,
    );
  });

  it("refuses withdrawals and certificates", () => {
    expect(refusal({ ...invest, withdrawals: 1 }, ctx)).toMatch(/Withdrawals/);
    expect(refusal({ ...invest, certificates: 1 }, ctx)).toMatch(/certificates/);
  });

  it("refuses a project creation (no project input, NFT minted)", () => {
    const create: TxShape = {
      ...invest,
      inputAddresses: ["addr_test1_attacker"],
      mint: [{ policyId: ctx.projectPolicyId, assetName: `4e${id}`, quantity: 1n }],
    };
    expect(refusal(create, ctx)).toMatch(/exactly one project/);
    // Even with a project spent alongside, the NFT mint gives it away.
    expect(refusal({ ...create, inputAddresses: invest.inputAddresses }, ctx)).toMatch(/Only project shares/);
  });

  it("refuses a close (NFT burned, nothing minted)", () => {
    expect(refusal({ ...invest, mint: [] }, ctx)).toMatch(/mints project shares/);
    expect(
      refusal({ ...invest, mint: [{ policyId: ctx.projectPolicyId, assetName: `4e${id}`, quantity: -1n }] }, ctx),
    ).toMatch(/Only project shares/);
  });

  it("refuses share burns and other policies", () => {
    expect(
      refusal({ ...invest, mint: [{ policyId: ctx.projectPolicyId, assetName: `53${id}`, quantity: -5n }] }, ctx),
    ).toMatch(/not burned/);
    expect(
      refusal({ ...invest, mint: [...invest.mint, { policyId: "ee".repeat(28), assetName: "", quantity: 1n }] }, ctx),
    ).toMatch(/another policy/);
  });

  it("refuses two projects in one transaction", () => {
    expect(refusal({ ...invest, inputAddresses: [...invest.inputAddresses, ctx.projectAddress] }, ctx)).toMatch(
      /exactly one project/,
    );
  });

  it("refuses a transaction that pays nothing back to the project", () => {
    expect(refusal({ ...invest, outputAddresses: ["addr_test1_investor"] }, ctx)).toMatch(/not an investment/);
  });
});
