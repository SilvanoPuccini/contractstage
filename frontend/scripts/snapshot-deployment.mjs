// Copies the public deployment data (Settings instance, demo catalog) from
// ../off-chain into src/lib/deployment.snapshot.json, so the app also works
// where ../off-chain is not shipped with the server (a hosted deployment).
//
// It also checks that the project script compiled from this checkout has the
// script hash recorded for each network, so a hosted app can never point at a
// different contract than the one deployed. Runs before dev, build and
// typecheck (npm "pre" hooks).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const offChain = (...parts) => resolve(here, "..", "..", "off-chain", ...parts);
const out = resolve(here, "..", "src", "lib", "deployment.snapshot.json");

const snapshot = {};
for (const network of ["preview", "preprod", "mainnet"]) {
  const settingsFile = offChain(`settings.${network}.json`);
  if (!existsSync(settingsFile)) continue;
  const record = existsSync(offChain("deployments", `${network}.json`))
    ? JSON.parse(readFileSync(offChain("deployments", `${network}.json`), "utf-8"))
    : null;
  snapshot[network] = {
    settings: JSON.parse(readFileSync(settingsFile, "utf-8")),
    scriptHash: record?.project?.scriptHash ?? null,
    catalog: Object.fromEntries(
      (record?.projects ?? []).map((p) => [
        p.id,
        { name: p.name, location: p.location, summary: p.summary, milestoneNames: p.milestoneNames },
      ]),
    ),
  };
}

// Check the compiled contract against the recorded deployment, when the
// off-chain library has been built with a blueprint.
let lib = null;
try {
  lib = await import("contractstage-off-chain");
} catch {
  console.log("snapshot: off-chain library not built yet; script hash not checked.");
}
if (lib?.hasBundledBlueprint?.()) {
  for (const [network, entry] of Object.entries(snapshot)) {
    if (entry.scriptHash === null) continue;
    const settings = lib.settingsRefFor(entry.settings, network === "mainnet" ? 1 : 0);
    const contract = new lib.ContractStage({ provider: {}, network, settings });
    if (contract.policyId !== entry.scriptHash) {
      console.error(
        `snapshot: the compiled project script (${contract.policyId}) is not the one deployed on ${network} (${entry.scriptHash}).`,
      );
      process.exit(1);
    }
    console.log(`snapshot: ${network} project script ${entry.scriptHash} matches the compiled contract.`);
  }
}

writeFileSync(out, JSON.stringify(snapshot, null, 2) + "\n");
console.log(`snapshot: wrote ${Object.keys(snapshot).join(", ") || "no networks"}.`);
