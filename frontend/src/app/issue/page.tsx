"use client";

import Link from "next/link";
import { useState } from "react";

import { deserializeAddress } from "@meshsdk/core";
import { type Credential, TUSD_NAME } from "contractstage-off-chain";

import { Outcome } from "@/components/Outcome";
import { saveLocalCatalog, useChain } from "@/lib/chain";
import { amount } from "@/lib/format";
import { useAction } from "@/lib/useAction";

type Stage = { name: string; amount: string; due: string };

const inDays = (days: number) => {
  const d = new Date(Date.now() + days * 86_400_000);
  d.setSeconds(0, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

/** A key hash, or the payment key of an address. */
function keyOf(input: string, fallback: string): Credential {
  const value = input.trim();
  if (value === "") return { type: "key", hash: fallback };
  if (/^[0-9a-f]{56}$/.test(value)) return { type: "key", hash: value };
  const { pubKeyHash } = deserializeAddress(value);
  if (!pubKeyHash) throw new Error(`Not a key hash or a key address: ${value}`);
  return { type: "key", hash: pubKeyHash };
}

export default function Issue() {
  const { contract, wallet, submit } = useChain();
  const action = useAction();
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [developer, setDeveloper] = useState("");
  const [verifier, setVerifier] = useState("");
  const [payout, setPayout] = useState("");
  const [raiseCloses, setRaiseCloses] = useState(inDays(7));
  const [stages, setStages] = useState<Stage[]>([
    { name: "Foundations", amount: "4000", due: inDays(30) },
    { name: "Structure", amount: "6000", due: inDays(60) },
  ]);
  const [created, setCreated] = useState<string | null>(null);

  const goal = stages.reduce((sum, s) => sum + (/^\d+$/.test(s.amount) ? BigInt(s.amount) : 0n), 0n);
  const update = (i: number, change: Partial<Stage>) =>
    setStages((list) => list.map((s, j) => (j === i ? { ...s, ...change } : s)));

  if (wallet === null || contract === null) {
    return (
      <div className="form">
        <h1>Issue a project</h1>
        <p className="muted">
          Connect a wallet. The wallet that issues a project is its issuer: it approves every investment and closes the
          project at the end.
        </p>
      </div>
    );
  }

  return (
    <div className="form" style={{ gap: "var(--space-5)", maxWidth: "52rem" }}>
      <header className="form">
        <h1>Issue a project</h1>
        <p className="muted">
          You are the issuer. Name the developer who builds, the verifier who certifies each stage, and the stages the
          money is released in. Leave a role empty to hold it yourself, which is the quickest way to try every step. The
          raise is in test tUSD; the platform fee is read from the protocol settings.
        </p>
      </header>

      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void action.run("Creating the project", "Project created", async () => {
            const terms = {
              issuer: { type: "key" as const, hash: wallet.keyHash },
              developer: keyOf(developer, wallet.keyHash),
              verifier: keyOf(verifier, wallet.keyHash),
              payout: payout.trim() || wallet.address,
              stable: { policyId: contract.tusdPolicyId, assetName: TUSD_NAME },
              raiseDeadline: new Date(raiseCloses).getTime(),
              milestones: stages.map((s) => ({ amount: BigInt(s.amount), deadline: new Date(s.due).getTime() })),
            };
            const { built, id } = await contract.create(terms, wallet.api);
            const hash = await submit(built);
            saveLocalCatalog(id, {
              name: name.trim() || `Project ${id.slice(0, 8)}`,
              location: location.trim() || "Location not published",
              summary: "",
              milestoneNames: stages.map((s, i) => s.name.trim() || `Stage ${i + 1}`),
            });
            setCreated(id);
            return hash;
          });
        }}
      >
        <fieldset className="form" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="visually-hidden">The project</legend>
          <div className="row">
            <label>
              Name (kept in this browser, not on-chain)
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Edificio Las Lomas" />
            </label>
            <label>
              Location
              <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Salta, Salta" />
            </label>
          </div>
        </fieldset>

        <fieldset className="form" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend style={{ fontWeight: 800, fontSize: "var(--step-1)", marginBottom: "var(--space-2)" }}>Who signs</legend>
          <label>
            Developer&apos;s wallet address (leave empty to use yours)
            <input value={developer} onChange={(e) => setDeveloper(e.target.value)} />
          </label>
          <label>
            Independent inspector&apos;s wallet address (leave empty to use yours)
            <input value={verifier} onChange={(e) => setVerifier(e.target.value)} />
          </label>
          <label>
            Where each paid stage is sent (leave empty to use your address)
            <input value={payout} onChange={(e) => setPayout(e.target.value)} />
          </label>
        </fieldset>

        <fieldset className="form" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend style={{ fontWeight: 800, fontSize: "var(--step-1)", marginBottom: "var(--space-2)" }}>
            Raise and stages
          </legend>
          <label style={{ maxWidth: "20rem" }}>
            Raise closes
            <input type="datetime-local" value={raiseCloses} onChange={(e) => setRaiseCloses(e.target.value)} />
          </label>
          <ol className="form" style={{ paddingLeft: "1.2rem", margin: 0 }}>
            {stages.map((s, i) => (
              <li key={i}>
                <div className="row">
                  <label>
                    Stage
                    <input value={s.name} onChange={(e) => update(i, { name: e.target.value })} />
                  </label>
                  <label>
                    tUSD
                    <input inputMode="numeric" value={s.amount} onChange={(e) => update(i, { amount: e.target.value })} />
                  </label>
                  <label>
                    Due by
                    <input type="datetime-local" value={s.due} onChange={(e) => update(i, { due: e.target.value })} />
                  </label>
                  <button
                    type="button"
                    className="secondary"
                    disabled={stages.length === 1}
                    onClick={() => setStages((list) => list.filter((_, j) => j !== i))}
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ol>
          <div>
            <button
              type="button"
              className="secondary"
              disabled={stages.length >= 12}
              onClick={() =>
                setStages((list) => [...list, { name: `Stage ${list.length + 1}`, amount: "1000", due: inDays(30 * (list.length + 1)) }])
              }
            >
              Add a stage
            </button>
          </div>
          <p className="muted">
            Goal: <strong className="num">{amount(goal)} tUSD</strong>, the sum of the stages. Each stage must be due after
            the raise closes and after the stage before it; at most 12 stages.
          </p>
        </fieldset>

        <div>
          <button type="submit" disabled={action.busy || goal <= 0n}>
            Create the project
          </button>
        </div>
      </form>

      <Outcome state={action.state} />
      {created && (
        <p>
          <Link href={`/projects/${created}`}>Open the new project</Link>
        </p>
      )}
    </div>
  );
}
