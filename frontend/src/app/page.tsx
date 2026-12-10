"use client";

import Link from "next/link";

import type { Project } from "contractstage-off-chain";

import { Elevation } from "@/components/Elevation";
import { useChain } from "@/lib/chain";
import { amount, day } from "@/lib/format";

import styles from "./home.module.css";

export default function Home() {
  const { config, projects, error } = useChain();
  const nameOf = (p: Project) => config.catalog[p.datum.id]?.name ?? `Project ${p.datum.id.slice(0, 8)}`;

  return (
    <>
      <section className={styles.hero}>
        <div className={styles.pitch}>
          <h1>Money for a building, released stage by stage.</h1>
          <p className={styles.lede}>
            Investors fund the construction in a stablecoin. The money waits in an on-chain vault and is paid to the
            developer one stage at a time, only when the developer and an independent inspector both sign. If a stage
            misses its deadline, anyone can stop the project and every investor takes back their share.
          </p>
        </div>
        <div className={styles.skyline} aria-label="Live projects">
          {(projects ?? []).slice(0, 6).map((p) => {
            const tallest = Math.max(...(projects ?? []).map((q) => Number(q.datum.goal)), 1);
            const height = Math.round(110 + 190 * Math.sqrt(Number(p.datum.goal) / tallest));
            return (
              <Link key={p.datum.id} href={`/projects/${p.datum.id}`} className={styles.tower}>
                <Elevation project={p} width={78} height={height} />
                <span className={styles.towerName}>{nameOf(p).split(" — ")[0]}</span>
              </Link>
            );
          })}
        </div>
      </section>

      {error && <p className="notice error">{error}</p>}

      <section aria-labelledby="projects">
        <h2 id="projects" className={styles.sectionTitle}>
          Projects on {config.devnet ? "the devnet" : config.network}
        </h2>
        {projects === null && !error && <p className="muted">Reading the chain…</p>}
        {projects?.length === 0 && (
          <p className="muted">
            No live projects yet. <Link href="/issue">Issue the first one</Link>.
          </p>
        )}
        <ol className={styles.list}>
          {(projects ?? []).map((p) => {
            const d = p.datum;
            const next = d.milestones[d.next];
            const entry = config.catalog[d.id];
            return (
              <li key={d.id}>
                <Link href={`/projects/${d.id}`} className={styles.item}>
                  <div className={styles.thumb}>
                    <Elevation project={p} width={56} height={84} />
                  </div>
                  <div className={styles.what}>
                    <h3>{nameOf(p)}</h3>
                    <p className="muted">{entry?.location ?? "Location not published"}</p>
                    <span className={`status ${d.status}`}>{d.status}</span>
                  </div>
                  <dl className={styles.facts}>
                    <div>
                      <dt>Raised</dt>
                      <dd className="num">
                        {amount(d.raised)} of {amount(d.goal)}
                      </dd>
                    </div>
                    <div>
                      <dt>In the vault</dt>
                      <dd className="num">{amount(p.vault)}</dd>
                    </div>
                    <div>
                      <dt>
                        {d.status === "Raising"
                          ? "Raise closes"
                          : d.status === "Failed"
                            ? "Shares refunded"
                            : next
                              ? "Next stage due"
                              : "Stages"}
                      </dt>
                      <dd className="num">
                        {d.status === "Raising"
                          ? day(d.raiseDeadline)
                          : d.status === "Failed"
                            ? `${amount(d.raised - d.shares)} of ${amount(d.raised)}`
                            : next
                              ? day(next.deadline)
                              : `${d.next} of ${d.milestones.length} released`}
                      </dd>
                    </div>
                  </dl>
                </Link>
              </li>
            );
          })}
        </ol>
      </section>
    </>
  );
}
