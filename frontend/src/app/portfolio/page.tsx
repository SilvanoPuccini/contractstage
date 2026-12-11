"use client";

import Link from "next/link";

import { refundAmount } from "contractstage-off-chain";

import { Outcome } from "@/components/Outcome";
import { useChain } from "@/lib/chain";
import { amount } from "@/lib/format";
import { useAction } from "@/lib/useAction";
import { useBalances } from "@/lib/useBalances";

import styles from "./portfolio.module.css";

export default function Portfolio() {
  const { config, contract, wallet, projects, submit } = useChain();
  const balances = useBalances();
  const action = useAction();

  if (wallet === null || contract === null) {
    return (
      <div className="form">
        <h1>Portfolio</h1>
        <p className="muted">Connect a wallet to see your shares and your test tUSD.</p>
      </div>
    );
  }

  const tusd = balances?.[contract.tusdUnit] ?? 0n;
  const held = (projects ?? [])
    .map((p) => ({ p, shares: balances?.[contract.shareUnit(p.datum.id)] ?? 0n }))
    .filter((h) => h.shares > 0n);

  return (
    <div className="form" style={{ gap: "var(--space-5)" }}>
      <header className="form">
        <h1>Portfolio</h1>
        <p className="muted">
          One share is one tUSD invested in a project. Your shares live in your wallet and prove what you own; if a
          project stops, you hand them back to receive your part of what is left in its trust.
        </p>
      </header>

      <section className="form" aria-labelledby="tusd">
        <h2 id="tusd">Test stablecoin</h2>
        <p>
          You hold <strong className="num">{amount(tusd)} tUSD</strong>. tUSD exists only on test networks so you can try{" "}
          <span className="notranslate" translate="no">
            ContractStage
          </span>
          ; on mainnet a project raises in a real stablecoin.
        </p>
        {config.network !== "mainnet" && (
          <div>
            <button
              disabled={action.busy}
              onClick={() =>
                void action.run("Minting test tUSD", "Minted 10,000 tUSD", async () =>
                  submit(await contract.mintTestUsd(10_000n, wallet.api)),
                )
              }
            >
              Get 10,000 test tUSD
            </button>
          </div>
        )}
        <Outcome state={action.state} />
      </section>

      <section aria-labelledby="shares">
        <h2 id="shares" className={styles.sectionTitle}>
          Your shares
        </h2>
        {held.length === 0 && (
          <p className="muted">
            No shares yet. <Link href="/projects">Pick a project that is raising</Link>.
          </p>
        )}
        <ol className={styles.list}>
          {held.map(({ p, shares }) => {
            const d = p.datum;
            const name = config.catalog[d.id]?.name ?? `Project ${d.id.slice(0, 8)}`;
            const part = d.shares > 0n ? Number((shares * 10_000n) / d.shares) / 100 : 0;
            return (
              <li key={d.id}>
                <Link href={`/projects/${d.id}`} className={styles.item}>
                  <div className={styles.what}>
                    <h3>{name}</h3>
                    <span className={`status ${d.status}`}>{d.status}</span>
                  </div>
                  <dl className={styles.facts}>
                    <div>
                      <dt>Shares</dt>
                      <dd className="num">{amount(shares)}</dd>
                    </div>
                    <div>
                      <dt>Your part</dt>
                      <dd className="num">{part}%</dd>
                    </div>
                    <div>
                      <dt>{d.status === "Failed" ? "Refund available" : "Stages released"}</dt>
                      <dd className="num">
                        {d.status === "Failed"
                          ? `${amount(refundAmount(shares, p.vault, d.shares))} tUSD`
                          : `${d.next} of ${d.milestones.length}`}
                      </dd>
                    </div>
                  </dl>
                </Link>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
