"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

import { milestoneFee, type Project, refundAmount } from "contractstage-off-chain";

import { Photo } from "@/components/Photo";
import { ProjectActions } from "@/components/ProjectActions";
import { StageBar } from "@/components/StageBar";
import { useChain } from "@/lib/chain";
import { amount, day, short, splitName, STATUS_LABEL } from "@/lib/format";
import { mediaFor } from "@/lib/media";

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
        <Link href="/projects">See the live projects</Link>
      </div>
    );
  }

  const d = project.datum;
  const entry = config.catalog[d.id];
  const names = d.milestones.map((_, i) => entry?.milestoneNames[i] ?? `Stage ${i + 1}`);
  const now = Date.now();

  const media = mediaFor(project, entry);
  const name = splitName(entry?.name ?? `Project ${d.id.slice(0, 8)}`);

  return (
    <article className={styles.page}>
      <header className={`bleed opening ${styles.opening}`}>
        <Photo
          className={styles.cover}
          motion="shrink"
          shot={media.cover}
          muted={media.muted}
          sizes="100vw"
          priority
        />
        <div className={styles.veil} aria-hidden="true" />
        <div className={`frame ${styles.openingText}`}>
          <Link href="/projects" className={styles.back}>
            All projects
          </Link>
          <span className={`status chip ${d.status}`}>{STATUS_LABEL[d.status]}</span>
          <h1>{name.title}</h1>
          <p className={styles.kind}>
            {[name.kind, entry?.location ?? "Location not published by the issuer"].filter(Boolean).join(" in ")}
          </p>
        </div>
      </header>

      <div className={styles.body}>
        <div className={styles.main}>
          {entry?.summary && <p className={styles.summary}>{entry.summary}</p>}

          {media.gallery.length > 0 && (
            <section aria-labelledby="gallery" className={styles.section}>
              <h2 id="gallery">{media.muted ? "Where the works stopped" : d.status === "Completed" ? "As delivered" : "When it is finished"}</h2>
              <div className={styles.gallery}>
                <Photo shot={media.gallery[0]!} muted={media.muted} motion="reveal" sizes="(min-width: 1100px) 52rem, 100vw" />
                {media.gallery.length > 1 && (
                  <div
                    className={styles.rest}
                    style={{ gridTemplateColumns: `repeat(${(media.gallery.length - 1) % 3 === 0 ? 3 : Math.min(2, media.gallery.length - 1)}, minmax(0, 1fr))` }}
                  >
                    {media.gallery.slice(1).map((s) => (
                      <Photo key={s.src} shot={s} muted={media.muted} motion="reveal" sizes="(min-width: 1100px) 26rem, 50vw" />
                    ))}
                  </div>
                )}
              </div>
              <p className={styles.note}>Images are illustrative, not photographs of this site.</p>
            </section>
          )}

          {media.site.length > 0 && (
            <section aria-labelledby="site" className={styles.section}>
              <h2 id="site">On site</h2>
              <p className="muted">
                {names[d.next] ?? "The next stage"} is under way. It is paid only when the developer and the inspector
                both sign that it is done, before {d.milestones[d.next] ? day(d.milestones[d.next]!.deadline) : "its deadline"}.
              </p>
              <div className={styles.site}>
                {media.site.slice(0, 2).map((s) => (
                  <Photo key={s.src} shot={s} motion="reveal" sizes="(min-width: 1100px) 26rem, 50vw" />
                ))}
              </div>
            </section>
          )}

          <section className={styles.section} aria-labelledby="stages">
            <h2 id="stages">Stages</h2>
            <div data-fill>
              <StageBar project={project} names={names} />
            </div>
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
                        <span className={`hash ${styles.evidence}`}>Inspection report sealed on-chain: {short(d.evidence, 12)}</span>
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
              <dt>Investors&apos; shares</dt>
              <dd className="num">{amount(d.shares)}</dd>
            </div>
            <div>
              <dt>{d.status === "Raising" ? "Raise closes" : "Raise deadline"}</dt>
              <dd className="num">{day(d.raiseDeadline)}</dd>
            </div>
          </dl>

          <ProjectActions project={project} names={names} />

          <details className={styles.ledger}>
            <summary>Check this trust yourself</summary>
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
                {d.feeBps / 100}% of each stage (next stage:{" "}
                {d.milestones[d.next] ? `${amount(milestoneFee(d.milestones[d.next]!.amount, d.feeBps))} tUSD` : "none"})
              </dd>
              {d.status === "Failed" && d.shares > 0n && (
                <>
                  <dt>Refund per 1,000 shares</dt>
                  <dd>{amount(refundAmount(1000n, project.vault, d.shares))} tUSD</dd>
                </>
              )}
              <dt>Latest transaction</dt>
              <dd className="hash">
                <a
                  href={`https://${config.network === "mainnet" ? "" : `${config.network}.`}cardanoscan.io/transaction/${project.utxo.input.txHash}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {short(project.utxo.input.txHash, 12)}, on Cardanoscan
                </a>
              </dd>
            </dl>
          </details>
        </aside>
      </div>
    </article>
  );
}
