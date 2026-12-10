"use client";

import Link from "next/link";

import type { Project } from "contractstage-off-chain";

import { Building, typologyOf } from "@/components/Building";
import { StageBar } from "@/components/StageBar";
import { useChain } from "@/lib/chain";
import { amount, day, splitName, STATUS_LABEL } from "@/lib/format";

import styles from "./home.module.css";

export default function Home() {
  const { config, projects, error } = useChain();
  const entryOf = (p: Project) => config.catalog[p.datum.id];
  const nameOf = (p: Project) => entryOf(p)?.name ?? `Project ${p.datum.id.slice(0, 8)}`;
  const typeOf = (p: Project) => typologyOf(entryOf(p)?.name, entryOf(p)?.summary, p.datum.id);

  const list = projects ?? [];
  const featured = list.find((p) => p.datum.status === "Building") ?? list[0];
  const held = list.reduce((sum, p) => sum + p.vault, 0n);
  const paidStages = list.reduce(
    (sum, p) => sum + (p.datum.status === "Completed" ? p.datum.milestones.length : p.datum.next),
    0,
  );

  return (
    <>
      <section className={styles.hero}>
        <div className={`frame ${styles.heroFrame}`}>
          <div className={styles.pitch}>
            <h1>Invest in buildings that are paid for one stage at a time.</h1>
            <p className={styles.lede}>
              Your money waits in an on-chain trust. The developer is paid a stage only when they and an independent
              inspector both sign. If a stage runs late, the project stops and every investor takes back their share.
            </p>
            <div className={styles.cta}>
              <a className={`button ${styles.light}`} href="#projects">
                See the projects
              </a>
              <a className={`button ${styles.outline}`} href="#how">
                How the trust works
              </a>
            </div>
          </div>

          {featured && (
            <Link href={`/projects/${featured.datum.id}`} className={styles.plate}>
              <div className={styles.plateImage}>
                <Building project={featured} typology={typeOf(featured)} />
              </div>
              <div className={styles.caption}>
                <span className={styles.captionName}>{splitName(nameOf(featured)).title}</span>
                <span>
                  {STATUS_LABEL[featured.datum.status]}, {featured.datum.next} of {featured.datum.milestones.length}{" "}
                  stages paid
                </span>
              </div>
            </Link>
          )}
        </div>
      </section>

      {error && <p className="notice error">{error}</p>}

      {projects !== null && list.length > 0 && (
        <dl className={styles.kpis} aria-label={`ContractStage on Cardano ${config.network}`}>
          <div>
            <dt>Projects</dt>
            <dd className="num">{list.length}</dd>
          </div>
          <div>
            <dt>Held in trust</dt>
            <dd className="num">{amount(held)} tUSD</dd>
          </div>
          <div>
            <dt>Stages paid after inspection</dt>
            <dd className="num">{paidStages}</dd>
          </div>
          <div>
            <dt>Network</dt>
            <dd>Cardano {config.network}</dd>
          </div>
        </dl>
      )}

      <section aria-labelledby="projects" className={styles.projects}>
        <div className={styles.sectionHead}>
          <h2 id="projects">Projects</h2>
          <p className="muted">Live from the chain. Each drawing shows how far the building has got.</p>
        </div>

        {projects === null && !error && <p className="muted">Reading the chain…</p>}
        {projects?.length === 0 && (
          <p className="muted">
            No live projects yet. <Link href="/issue">Issue the first one</Link>.
          </p>
        )}

        <ol className={styles.grid}>
          {list.map((p) => {
            const d = p.datum;
            const next = d.milestones[d.next];
            const entry = entryOf(p);
            return (
              <li key={d.id}>
                <Link href={`/projects/${d.id}`} className={styles.listing}>
                  <div className={styles.image}>
                    <Building project={p} typology={typeOf(p)} />
                  </div>
                  <div className={styles.listingBody}>
                    <div className={styles.listingHead}>
                      <div>
                        <h3>{splitName(nameOf(p)).title}</h3>
                        <p className="muted">
                          {[splitName(nameOf(p)).kind, entry?.location ?? "Location not published"]
                            .filter(Boolean)
                            .join(", ")}
                        </p>
                      </div>
                      <span className={`status ${d.status}`}>{STATUS_LABEL[d.status]}</span>
                    </div>
                    <StageBar project={p} names={entry?.milestoneNames} />
                    <dl className={styles.facts}>
                      <div>
                        <dt>Raised</dt>
                        <dd className="num">
                          {amount(d.raised)} <span className={styles.of}>of {amount(d.goal)}</span>
                        </dd>
                      </div>
                      <div>
                        <dt>In trust</dt>
                        <dd className="num">{amount(p.vault)} tUSD</dd>
                      </div>
                      <div>
                        <dt>
                          {d.status === "Raising"
                            ? "Raise closes"
                            : d.status === "Failed"
                              ? "Refunded"
                              : next
                                ? "Next stage due"
                                : "Stages paid"}
                        </dt>
                        <dd className="num">
                          {d.status === "Raising"
                            ? day(d.raiseDeadline)
                            : d.status === "Failed"
                              ? `${amount(d.raised - d.shares)} of ${amount(d.raised)}`
                              : next
                                ? day(next.deadline)
                                : `${d.milestones.length} of ${d.milestones.length}`}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </Link>
              </li>
            );
          })}
        </ol>
      </section>

      <section id="how" aria-labelledby="how-title" className={styles.how}>
        <h2 id="how-title">How the trust works</h2>
        <ol className={styles.steps}>
          <li>
            <span className={styles.stepNo}>1</span>
            <h3>You invest</h3>
            <p>
              You fund a project in a stablecoin and receive one share per unit. The issuer checks who you are before it
              co-signs the investment.
            </p>
          </li>
          <li>
            <span className={styles.stepNo}>2</span>
            <h3>Each stage is inspected, then paid</h3>
            <p>
              The trust pays the developer one stage at a time, only with the developer&apos;s and an independent
              inspector&apos;s signatures. Nobody can move the money alone, not even the platform.
            </p>
          </li>
          <li>
            <span className={styles.stepNo}>3</span>
            <h3>A late stage stops the project</h3>
            <p>
              If a stage misses its deadline, anyone can stop the project. Every investor then burns their shares and
              takes back their part of what is left in the trust.
            </p>
          </li>
        </ol>
      </section>
    </>
  );
}
