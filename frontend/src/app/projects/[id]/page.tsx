"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

import { milestoneFee, type Project, refundAmount } from "contractstage-off-chain";

import { Building, typologyOf } from "@/components/Building";
import { ProjectActions } from "@/components/ProjectActions";
import { StageBar } from "@/components/StageBar";
import { useChain } from "@/lib/chain";
import { amount, day, short, splitName, STATUS_LABEL } from "@/lib/format";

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

  const typology = typologyOf(entry?.name, entry?.summary, d.id);
  const name = splitName(entry?.name ?? `Project ${d.id.slice(0, 8)}`);

  return (
    <article className={styles.page}>
      <Link href="/" className={styles.back}>
        All projects
      </Link>
      <header className={styles.head}>
        <div className={styles.title}>
          <h1>{name.title}</h1>
          <p className={styles.kind}>
            {[name.kind, entry?.location ?? "Location not published by the issuer"].filter(Boolean).join(", ")}
          </p>
        </div>
        <span className={`status ${d.status}`}>{STATUS_LABEL[d.status]}</span>
      </header>

      <div className={styles.body}>
        <div className={styles.main}>
          <div className={styles.render}>
            <Building project={project} typology={typology} />
          </div>
          {entry?.summary && <p className={styles.summary}>{entry.summary}</p>}

          <section className={styles.stagesSection} aria-labelledby="stages">
            <h2 id="stages">Stages</h2>
            <StageBar project={project} names={names} />
            <ol className={styles.stages}>
              {d.milestones.map((m, i) => {
                const released = i < d.next || d.status === "Completed";
                const current = i === d.next && d.status === "Building";
                const missed = !released && d.status !== "Raising" && now > m.deadline;
                const state = released
                  ? styles.released
                  : missed
                    ? styles.missed
                    : current
                      ? styles.current
                      : undefined;
                return (
                  <li key={i} className={state}>
                    <span className={styles.stageNo}>{i + 1}</span>
                    <div className={styles.stageWhat}>
                      <span className={styles.stageName}>{names[i]}</span>
                      <span className={styles.stageState}>
                        {released
                          ? "Paid after inspection"
                          : missed
                            ? `Missed its deadline, ${day(m.deadline)}`
                            : current
                              ? `In progress, due ${day(m.deadline)}`
                              : `Due ${day(m.deadline)}`}
                      </span>
                      {released && i === d.next - 1 && d.evidence && (
                        <span className={`hash ${styles.evidence}`}>Inspection evidence {short(d.evidence, 12)}</span>
                      )}
                    </div>
                    <span className={`num ${styles.stageAmount}`}>{amount(m.amount)} tUSD</span>
                  </li>
                );
              })}
            </ol>
            <p className={styles.note}>
              Each stage pays {100 - d.feeBps / 100}% to the developer and {d.feeBps / 100}% to the platform, when the
              developer and the inspector both sign before its deadline.
            </p>
          </section>
        </div>

        <aside className={styles.side}>
          <dl className={styles.facts}>
            <div>
              <dt>In trust</dt>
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
              <dd className="num">{day(d.raiseDeadline)}</dd>
            </div>
          </dl>

          <ProjectActions project={project} names={names} />

          <details className={styles.ledger}>
            <summary>On-chain record of this trust</summary>
            <dl>
              <dt>Project id</dt>
              <dd className="hash">{d.id}</dd>
              <dt>Issuer key</dt>
              <dd className="hash">{d.issuer.hash}</dd>
              <dt>Developer key</dt>
              <dd className="hash">{d.developer.hash}</dd>
              <dt>Inspector key</dt>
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
