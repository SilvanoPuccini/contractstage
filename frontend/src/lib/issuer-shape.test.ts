import { describe, expect, it } from "vitest";

import fixture from "./fixtures/invest-tx.json";
import { refusal } from "./issuer-policy";
import { txShape } from "./issuer-shape";

// The preprod deployment (README, off-chain/deployments/preprod.json).
const ctx = {
  issuerKeyHash: "0c1e8baaf6bd260d98ddf523dcde70d9ae3af755a93838ea8e315925",
  projectAddress: "addr_test1wzqfg62fd5umwd2he78pt9p38uqzg3c896nlkg4wqcesyncqkf78p",
  projectPolicyId: "809469496d39b73557cf8e1594313f002447072ea7fb22ae0633024f",
};
const resolve = async (hash: string, index: number) =>
  (fixture.inputAddresses as Record<string, string>)[`${hash}#${index}`];

describe("issuer desk: reading a real investment", () => {
  it("reads the required signers, inputs, mint and outputs", async () => {
    const shape = await txShape(fixture.cbor, resolve);
    expect(shape.requiredSigners).toContain(ctx.issuerKeyHash);
    expect(shape.inputAddresses.filter((a) => a === ctx.projectAddress)).toHaveLength(1);
    expect(shape.mint).toEqual([
      { policyId: ctx.projectPolicyId, assetName: "535ac9fb8680afd4ab853945eb56eedecfe272529f69d037fd0d7c54ba", quantity: 1500n },
    ]);
    expect(shape.outputAddresses).toContain(ctx.projectAddress);
    expect(shape.spentKeyHashes).not.toContain(ctx.issuerKeyHash);
    expect(shape.withdrawals).toBe(0);
    expect(shape.certificates).toBe(0);
  });

  it("co-signs it", async () => {
    expect(refusal(await txShape(fixture.cbor, resolve), ctx)).toBeNull();
  });

  it("refuses it for another issuer", async () => {
    expect(refusal(await txShape(fixture.cbor, resolve), { ...ctx, issuerKeyHash: "00".repeat(28) })).toMatch(
      /issuer's signature/,
    );
  });

  it("fails when an input cannot be resolved", async () => {
    await expect(txShape(fixture.cbor, async () => undefined)).rejects.toThrow(/could not be resolved/);
  });

  it("fails on bytes that are not a transaction", async () => {
    await expect(txShape("deadbeef", resolve)).rejects.toThrow();
  });
});
