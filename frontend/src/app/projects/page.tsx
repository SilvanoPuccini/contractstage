"use client";

import Link from "next/link";

import type { Project } from "contractstage-off-chain";

import { Photo } from "@/components/Photo";
import { type Entry, ProjectPanel, sortProjects } from "@/components/ProjectPanel";
import { useChain } from "@/lib/chain";
import { amount, splitName } from "@/lib/format";

import panel from "@/components/panel.module.css";
import styles from "./projects.module.css";

// Every building offered through ContractStage, read live from its trust on
// Cardano: open raises first, then sites under way, delivered and stopped.
export default function Projects() {
  const { config, projects, error } = useChain();
  const entryOf = (p: Project): Entry => config.catalog[p.datum.id];
  const nameOf = (p: Project) => splitName(entryOf(p)?.name ?? `Project ${p.datum.id.slice(0, 8)}`);
  const list = sortProjects(projects ?? []);
  const count = (s: string) => list.filter((p) => p.datum.status === s).length;
  const held = list.reduce((sum, p) => sum + p.vault, 0n);

  return (
    <>
      <section className={`bleed opening ${styles.hero}`} aria-labelledby="projects-title">
        <Photo
          className={styles.heroPhoto}
          motion="shrink"
          priority
          shot={{ src: "site-inspection", alt: "" }}
          sizes="100vw"
        />
        <div className={`frame ${styles.heroText}`}>
          <p className="label">
            <span className="labelNum">{String(list.length).padStart(2, "0")}</span>
            Projects on Cardano {config.network}
          </p>
          <h1 id="projects-title" className={styles.title}>
            Buildings you can <span className="turn">invest in.</span>
          </h1>
          <div className={styles.heroFoot}>
            <p>
              <span className="wide-only">
                Each project is its own trust. The figures on this page are read from it right now: what has been
                raised, what has been paid to the site, and what is still waiting for the next inspection.
              </span>
              <span className="phone-only">Each project is its own trust, read live from Cardano.</span>
            </p>
            {list.length > 0 && (
              <dl className={styles.figures}>
                <div>
                  <dt>Raising now</dt>
                  <dd className="num">{count("Raising")}</dd>
                </div>
                <div>
                  <dt>Under construction</dt>
                  <dd className="num">{count("Building")}</dd>
                </div>
                <div>
                  <dt>Held in trust, tUSD</dt>
                  <dd className="num">{amount(held)}</dd>
                </div>
              </dl>
            )}
          </div>
        </div>
      </section>

      <section className={styles.list} aria-label="Projects">
        {error && <p className="notice error">{error}</p>}
        {projects === null && !error && <p className="muted">Reading the chain…</p>}
        {projects?.length === 0 && (
          <p className="muted">
            No projects yet. <Link href="/issue">Issue the first one</Link>.
          </p>
        )}
        <ol className={panel.panels}>
          {list.map((p, i) => (
            <ProjectPanel key={p.datum.id} index={i + 1} project={p} name={nameOf(p)} entry={entryOf(p)} />
          ))}
        </ol>
        <p className={styles.note}>
          Pilot on Cardano&apos;s test network: tUSD has no value, and the projects and photographs are illustrative.
        </p>
      </section>
    </>
  );
}
