"use client";

import { useState } from "react";

import { addWitnesses } from "@meshsdk/core";
import { type Project, refundAmount } from "contractstage-off-chain";

import { Outcome } from "@/components/Outcome";
import { issuerDesk, type Signer, useChain } from "@/lib/chain";
import { amount, short } from "@/lib/format";
import { useAction } from "@/lib/useAction";
import { useBalances } from "@/lib/useBalances";

import styles from "./actions.module.css";

/** SHA-256 of a file's bytes, or of a text, as hex. */
async function sha256Hex(input: File | string): Promise<string> {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : new Uint8Array(await input.arrayBuffer());
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const whole = (s: string) => (/^\d+$/.test(s.trim()) ? BigInt(s.trim()) : null);

/**
 * What the connected wallet can do with this project right now. Every role
 * check here is a convenience: the validator enforces the same rules.
 */
export function ProjectActions({ project, names }: { project: Project; names: string[] }) {
  const { config, contract, wallet, submit, provider } = useChain();
  const balances = useBalances();
  const action = useAction();
  const d = project.datum;
  const now = Date.now();
  const next = d.milestones[d.next];

  const [investAmount, setInvestAmount] = useState("1000");
  const [evidenceText, setEvidenceText] = useState("");
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [partial, setPartial] = useState<string | null>(null);
  const [cosignTx, setCosignTx] = useState("");
  const [refundShares, setRefundShares] = useState("");

  if (contract === null) return null;

  if (wallet === null) {
    return (
      <section className={styles.panel}>
        <h2>Take part</h2>
        <p className="muted">Connect a Cardano wallet set to {config.network} to invest, sign a stage or claim a refund.</p>
      </section>
    );
  }

  const isIssuer = d.issuer.type === "key" && d.issuer.hash === wallet.keyHash;
  const isDeveloper = d.developer.type === "key" && d.developer.hash === wallet.keyHash;
  const isVerifier = d.verifier.type === "key" && d.verifier.hash === wallet.keyHash;
  const stable = balances?.[d.stablePolicy + d.stableName] ?? 0n;
  const shares = balances?.[contract.shareUnit(d.id)] ?? 0n;

  const panels: React.ReactNode[] = [];

  // ------------------------------------------------------------ raising
  if (d.status === "Raising") {
    const room = d.goal - d.raised;
    const value = whole(investAmount);
    const cosigners: Signer[] | null = isIssuer ? [] : config.issuerDesk ? [issuerDesk(wallet.address)] : null;
    const open = now < d.raiseDeadline;
    panels.push(
      <section key="invest" className={styles.panel}>
        <h2>Invest</h2>
        <p className="muted">
          You pay tUSD into the vault and receive the same number of shares. The issuer co-signs every investment after
          its KYC check{config.issuerDesk && !isIssuer ? "; its desk answers automatically on this network" : ""}.
        </p>
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            if (value === null || cosigners === null) return;
            void action.run("Investing", `Invested ${amount(value)} tUSD`, async () =>
              submit(await contract.invest(project, value, wallet.api), cosigners),
            );
          }}
        >
          <div className="row">
            <label>
              Amount in tUSD (up to {amount(room)})
              <input inputMode="numeric" value={investAmount} onChange={(e) => setInvestAmount(e.target.value)} />
            </label>
            <button
              type="submit"
              disabled={action.busy || !open || value === null || value <= 0n || value > room || value > stable || cosigners === null}
            >
              Invest
            </button>
          </div>
          <p className={styles.hint}>
            You hold {amount(stable)} tUSD.{" "}
            {stable === 0n && <>Get test tUSD on your <a href="/portfolio">portfolio</a>.</>}
          </p>
          {cosigners === null && (
            <p className={styles.hint}>
              The issuer&apos;s co-signing desk is not running in this app (ISSUER_MNEMONIC), so only the issuer can invest
              here.
            </p>
          )}
          {!open && <p className={styles.hint}>The raise closed on its deadline.</p>}
        </form>
      </section>,
    );
    if (d.raised === d.goal || now > d.raiseDeadline) {
      panels.push(
        <section key="close-raise" className={styles.panel}>
          <h2>Close the raise</h2>
          <p className="muted">
            {d.raised === d.goal
              ? "The goal is met: closing starts construction and the first stage."
              : "The deadline passed without the goal: closing fails the project and opens refunds."}{" "}
            Anyone can do it.
          </p>
          <button
            disabled={action.busy}
            onClick={() =>
              void action.run("Closing the raise", "Raise closed", async () =>
                submit(await contract.closeRaise(project, wallet.api)),
              )
            }
          >
            Close the raise
          </button>
        </section>,
      );
    }
  }

  // ------------------------------------------------------------ building
  if (d.status === "Building" && next) {
    const stage = names[d.next];
    if (isDeveloper) {
      const evidence = evidenceFile ?? (evidenceText.trim() || null);
      panels.push(
        <section key="release" className={styles.panel}>
          <h2>Release stage {d.next + 1}: {stage}</h2>
          <p className="muted">
            Pays {amount(next.amount)} tUSD, less the platform fee, to the developer&apos;s account fixed at issue. Attach the inspection report:
            only its fingerprint (SHA-256) goes on-chain.
          </p>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              if (evidence === null) return;
              void action.run("Signing the release", isVerifier ? `Stage ${d.next + 1} released` : "Signed. Send it to the verifier", async () => {
                const hash = await sha256Hex(evidence);
                const built = await contract.release(project, hash, wallet.api);
                if (isVerifier) return submit(built);
                await built.sign({ signers: [wallet.api] });
                setPartial(built.partialTx);
              });
            }}
          >
            <label>
              Inspection report (file)
              <input type="file" onChange={(e) => setEvidenceFile(e.target.files?.[0] ?? null)} />
            </label>
            <label>
              Or a reference text
              <input value={evidenceText} onChange={(e) => setEvidenceText(e.target.value)} placeholder="Inspection report CN-002" />
            </label>
            <button type="submit" disabled={action.busy || evidence === null || now > next.deadline}>
              {isVerifier ? "Sign and release" : "Sign for the verifier"}
            </button>
          </form>
          {partial && (
            <label>
              Signed by you. Send this to the verifier, who co-signs it on this page:
              <textarea readOnly value={partial} onFocus={(e) => e.target.select()} />
            </label>
          )}
        </section>,
      );
    }
    if (isVerifier && !isDeveloper) {
      panels.push(
        <section key="cosign" className={styles.panel}>
          <h2>Co-sign stage {d.next + 1}: {stage}</h2>
          <p className="muted">
            Paste the release the developer signed. Check the inspection before you sign: your signature releases{" "}
            {amount(next.amount)} tUSD.
          </p>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              void action.run("Co-signing the release", `Stage ${d.next + 1} released`, async () => {
                const tx = cosignTx.trim();
                const witness = await wallet.api.signTx(tx, true);
                const full = await addWitnesses(tx, witness);
                return provider.submitTx(full);
              });
            }}
          >
            <textarea value={cosignTx} onChange={(e) => setCosignTx(e.target.value)} placeholder="84a4…" />
            <button type="submit" disabled={action.busy || !/^[0-9a-f]+$/.test(cosignTx.trim())}>
              Co-sign and release
            </button>
          </form>
        </section>,
      );
    }
    if (now > next.deadline) {
      panels.push(
        <section key="fail" className={styles.panel}>
          <h2>Stage {d.next + 1} missed its deadline</h2>
          <p className="muted">Anyone can mark the project failed. Investors can then take back their share of the vault.</p>
          <button
            disabled={action.busy}
            onClick={() =>
              void action.run("Marking the project failed", "Project marked failed", async () =>
                submit(await contract.markFailed(project, wallet.api)),
              )
            }
          >
            Mark the project failed
          </button>
        </section>,
      );
    }
  }

  // ------------------------------------------------------------ failed
  if (d.status === "Failed" && shares > 0n) {
    const burn = whole(refundShares || shares.toString()) ?? 0n;
    const back = burn > 0n && burn <= d.shares ? refundAmount(burn, project.vault, d.shares) : 0n;
    panels.push(
      <section key="refund" className={styles.panel}>
        <h2>Claim your refund</h2>
        <p className="muted">
          You hold {amount(shares)} shares. Burning them returns your part of the vault. This works even if the platform
          is paused, and needs no one else&apos;s signature.
        </p>
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            void action.run("Claiming the refund", `Refunded ${amount(back)} tUSD`, async () =>
              submit(await contract.refund(project, burn, wallet.api)),
            );
          }}
        >
          <div className="row">
            <label>
              Shares to hand back
              <input inputMode="numeric" value={refundShares || shares.toString()} onChange={(e) => setRefundShares(e.target.value)} />
            </label>
            <button type="submit" disabled={action.busy || burn <= 0n || burn > shares}>
              Refund {amount(back)} tUSD
            </button>
          </div>
        </form>
      </section>,
    );
  }

  // ------------------------------------------------------------ close
  const finished = d.status === "Completed" || (d.status === "Failed" && d.shares === 0n);
  if (finished && isIssuer) {
    panels.push(
      <section key="close" className={styles.panel}>
        <h2>Close the project</h2>
        <p className="muted">Burns the project token and returns the ADA it held. The record stays on-chain.</p>
        <button
          disabled={action.busy}
          onClick={() =>
            void action.run("Closing the project", "Project closed", async () => submit(await contract.close(project, wallet.api)))
          }
        >
          Close the project
        </button>
      </section>,
    );
  }

  const roles = [isIssuer && "issuer", isDeveloper && "developer", isVerifier && "verifier", shares > 0n && "investor"].filter(Boolean);

  return (
    <div className={`${styles.stack} notranslate`} translate="no">
      <p className={styles.hint}>
        Connected as {short(wallet.keyHash)}
        {roles.length > 0 ? `: ${roles.join(", ")} of this project.` : "."}
        {shares > 0n && ` You hold ${amount(shares)} shares.`}
      </p>
      {panels.length > 0 ? panels : <p className="muted">Nothing to do on this project with this wallet right now.</p>}
      <Outcome state={action.state} />
    </div>
  );
}
