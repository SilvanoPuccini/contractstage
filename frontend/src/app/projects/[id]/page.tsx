"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

import { milestoneFee, type Project, refundAmount } from "contractstage-off-chain";

import { Elevation } from "@/components/Elevation";
import { ProjectActions } from "@/components/ProjectActions";
import { useChain } from "@/lib/chain";
import { amount, moment, short } from "@/lib/format";

import styles from "./project.module.css";

export default function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const { config, contract, projects, version } = useChain();
  const [project, setProject] = useState<Project | null | undefined>(undefined);

  useEffect(() => {
    const listed = projects?.find((p) => p.datum.id === id);
    if (listed) {
      setProject(listed);
      return;
    }
    if (contract === null) return;
    let live = true;
    contract
      .getProject(id)
      .then((p) => live && setProject(p ?? null))
      .catch(() => live && setProject(null));
    return () => {
      live = false;
    };
  }, [id, contract, projects, version]);

  if (project === undefined) return <p className="muted">Reading the chain…</p>;
  if (project === null) {
    return (
      <div className={styles.missing}>
        <h1>No live project with this id</h1>
        <p>It may have been closed: a finished project burns its token and leaves the chain state. </p>
        <Link href="/">See the live projects</Link>
      </div>
    );
  }

  const d = project.datum;
  const entry = config.catalog[d.id];
  const names = d.milestones.map((_, i) => entry?.milestoneNames[i] ?? `Stage ${i + 1}`);
  const now = Date.now();

  return (
    <article className={styles.page}>
      <header className={styles.head}>
        <p className="muted">{entry?.location ?? "Location not published by the issuer"}</p>
        <h1>{entry?.name ?? `Project ${d.id.slice(0, 8)}`}</h1>
        {entry?.summary && <p className={styles.summary}>{entry.summary}</p>}
        <span className={`status ${d.status}`}>{d.status}</span>
      </header>

      <div className={styles.body}>
        <section className={styles.drawing} aria-labelledby="stages">
          <h2 id="stages" className="visually-hidden">
            Stages
          </h2>
          <Elevation project={project} width={420} height={Math.max(300, 90 * d.milestones.length)} labels={names} />
          <ol className={styles.stages}>
            {d.milestones.map((m, i) => {
              const released = i < d.next;
              const missed = !released && d.status !== "Completed" && now > m.deadline;
              return (
                <li key={i} className={released ? styles.released : missed ? styles.missed : undefined}>
                  <span className={styles.stageName}>
                    {i + 1}. {names[i]}
                  </span>
                  <span className="num">{amount(m.amount)} tUSD</span>
                  <span className="num">
                    {released ? "Released" : missed ? "Missed" : "Due"} {released ? "" : moment(m.deadline)}
                  </span>
                  {released && i === d.next - 1 && d.evidence && (
                    <span className={`hash ${styles.evidence}`}>Evidence {short(d.evidence, 12)}</span>
                  )}
                </li>
              );
            })}
          </ol>
          <p className="muted" style={{ fontSize: "var(--step--1)" }}>
            Each stage pays {100 - d.feeBps / 100}% to the developer and {d.feeBps / 100}% to the platform, when the
            developer and the verifier both sign before its deadline.
          </p>
        </section>

        <aside className={styles.side}>
          <dl className={styles.facts}>
            <div>
              <dt>In the vault</dt>
              <dd className="num">{amount(project.vault)} tUSD</dd>
            </div>
            <div>
              <dt>Raised</dt>
              <dd className="num">
                {amount(d.raised)} of {amount(d.goal)}
              </dd>
            </div>
            <div>
              <dt>Shares outstanding</dt>
              <dd className="num">{amount(d.shares)}</dd>
            </div>
            <div>
              <dt>{d.status === "Raising" ? "Raise closes" : "Raise deadline"}</dt>
              <dd className="num">{moment(d.raiseDeadline)}</dd>
            </div>
          </dl>

          <ProjectActions project={project} names={names} />

          <details className={styles.ledger}>
            <summary>On-chain record</summary>
            <dl>
              <dt>Project id</dt>
              <dd className="hash">{d.id}</dd>
              <dt>Issuer key</dt>
              <dd className="hash">{d.issuer.hash}</dd>
              <dt>Developer key</dt>
              <dd className="hash">{d.developer.hash}</dd>
              <dt>Verifier key</dt>
              <dd className="hash">{d.verifier.hash}</dd>
              <dt>Payout address</dt>
              <dd className="hash">{d.payout}</dd>
              <dt>Platform fee</dt>
              <dd>
                {d.feeBps} basis points (next stage:{" "}
                {d.milestones[d.next] ? `${amount(milestoneFee(d.milestones[d.next]!.amount, d.feeBps))} tUSD` : "none"})
              </dd>
              {d.status === "Failed" && d.shares > 0n && (
                <>
                  <dt>Refund per 1,000 shares</dt>
                  <dd>{amount(refundAmount(1000n, project.vault, d.shares))} tUSD</dd>
                </>
              )}
              <dt>Held at</dt>
              <dd className="hash">
                {project.utxo.input.txHash}#{project.utxo.input.outputIndex}
              </dd>
            </dl>
          </details>
        </aside>
      </div>
    </article>
  );
}
