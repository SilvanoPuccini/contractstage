import { describe, expect, it } from "vitest";

import { ContractStage, getBundledValidators, hasBundledBlueprint } from "./contract.js";
import { type SettingsDeployment, settingsRefFor } from "./settings.js";

// Offline: script parameterisation and address derivation are pure. The
// provider is never called by the constructor.
const bundled = hasBundledBlueprint();

const deployment = (outputIndex: number): SettingsDeployment => ({
  seedUtxo: { txHash: "00".repeat(32), outputIndex },
  authKeyHash: "00".repeat(28),
  applyDelay: 0,
});

const contractFor = (outputIndex: number) =>
  new ContractStage({
    provider: {} as never,
    network: "preprod",
    settings: settingsRefFor(deployment(outputIndex), 0),
  });

(bundled ? describe : describe.skip)("ContractStage scripts", () => {
  it("finds the project and tUSD validators in the blueprint", () => {
    const { project, tusd } = getBundledValidators();
    expect(project.length).toBeGreaterThan(0);
    expect(tusd.length).toBeGreaterThan(0);
  });

  it("derives a policy id and a preprod script address", () => {
    const contract = contractFor(0);
    expect(contract.policyId).toMatch(/^[0-9a-f]{56}$/);
    expect(contract.address.startsWith("addr_test1w")).toBe(true);
    expect(contract.tusdUnit).toBe(`${contract.tusdPolicyId}74555344`);
  });

  it("binds the project script to its Settings instance", () => {
    expect(contractFor(0).policyId).not.toBe(contractFor(1).policyId);
    expect(contractFor(0).tusdPolicyId).toBe(contractFor(1).tusdPolicyId);
  });

  it("uses distinct units for the NFT and the shares", () => {
    const contract = contractFor(0);
    expect(contract.shareUnit("aa")).toBe(`${contract.policyId}53aa`);
  });
});
