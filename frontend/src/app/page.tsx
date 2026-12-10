"use client";

import Link from "next/link";

import type { Project } from "contractstage-off-chain";

import { Film } from "@/components/Film";
import { Photo } from "@/components/Photo";
import { StageBar } from "@/components/StageBar";
import { useChain } from "@/lib/chain";
import { amount, day, splitName, STATUS_LABEL } from "@/lib/format";
import { mediaFor } from "@/lib/media";

import styles from "./home.module.css";

const SECURITY = "https://github.com/SilvanoPuccini/contractstage/blob/main/docs/SECURITY.md";

type Entry = { name: string; location: string; summary: string; milestoneNames: string[] } | undefined;

export default function Home() {
  const { config, projects, error } = useChain();
  const entryOf = (p: Project): Entry => config.catalog[p.datum.id];
  const nameOf = (p: Project) => splitName(entryOf(p)?.name ?? `Project ${p.datum.id.slice(0, 8)}`);

  // Open raises first, then sites under way, delivered and stopped.
  const ORDER = { Raising: 0, Building: 1, Completed: 2, Failed: 3 } as Record<string, number>;
  const list = [...(projects ?? [])].sort((a, b) => (ORDER[a.datum.status] ?? 9) - (ORDER[b.datum.status] ?? 9));
  const featured =
    list.find((p) => p.datum.status === "Raising") ?? list.find((p) => p.datum.status === "Building") ?? list[0];
  const held = list.reduce((sum, p) => sum + p.vault, 0n);
  const paidStages = list.reduce(
    (sum, p) => sum + (p.datum.status === "Completed" ? p.datum.milestones.length : p.datum.next),
    0,
  );

  return (
    <>
      <section className={`bleed opening ${styles.hero}`} aria-labelledby="hero-title">
        <Film className={styles.film} src="/video/tower-walkthrough.mp4" poster="/video/tower-walkthrough.webp" />
        <div className={styles.veil} aria-hidden="true" />
        <div className={`frame ${styles.heroText}`}>
          <h1 id="hero-title" className={styles.giant}>
            Invest in buildings paid for one stage at a time.
          </h1>
          <div className={styles.heroFoot}>
            <div className={styles.pitch}>
              <p className={styles.lede}>
                Your money waits in an on-chain trust. The developer is paid a stage only when they and an independent
                inspector both sign. If a stage runs late, the project stops and every investor takes back their share.
              </p>
              <div className={styles.cta}>
                <a className={`button ${styles.light}`} href="#projects">
                  See the projects
                </a>
                <a className={`button ${styles.glass}`} href="#how">
                  How the trust works
                </a>
              </div>
            </div>
            {projects !== null && list.length > 0 && (
              <dl className={styles.figures} aria-label={`ContractStage on Cardano ${config.network}`}>
                <div>
                  <dt>Projects on-chain</dt>
                  <dd className="num">{list.length}</dd>
                </div>
                <div>
                  <dt>Held in trust, tUSD</dt>
                  <dd className="num">{amount(held)}</dd>
                </div>
                <div>
                  <dt>Stages paid after inspection</dt>
                  <dd className="num">{paidStages}</dd>
                </div>
              </dl>
            )}
          </div>
        </div>
      </section>

      {error && <p className="notice error">{error}</p>}

      {featured && (
        <FeaturedProject project={featured} name={nameOf(featured)} entry={entryOf(featured)} network={config.network} />
      )}

      <section id="projects" aria-labelledby="projects-title" className={styles.projects}>
        <div className={styles.head}>
          <h2 id="projects-title">Projects</h2>
          <p className="muted">
            Read live from Cardano {config.network}: every figure on these cards is the state of the trust on-chain right
            now.
          </p>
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
            const name = nameOf(p);
            const media = mediaFor(p, entry);
            return (
              <li key={d.id}>
                <Link href={`/projects/${d.id}`} className={styles.card}>
                  <div className={styles.cardImage}>
                    <Photo shot={media.cover} muted={media.muted} sizes="(min-width: 900px) 42rem, 100vw" />
                    <span className={`status chip ${d.status}`}>{STATUS_LABEL[d.status]}</span>
                  </div>
                  <div className={styles.cardBody}>
                    <div>
                      <h3>{name.title}</h3>
                      <p className="muted">
                        {[name.kind, entry?.location ?? "Location not published"].filter(Boolean).join(" in ")}
                      </p>
                    </div>
                    <StageBar project={p} names={entry?.milestoneNames} />
                    <dl className={styles.facts}>
                      <div>
                        <dt>Raised, tUSD</dt>
                        <dd className="num">
                          {amount(d.raised)} <span className={styles.of}>of {amount(d.goal)}</span>
                        </dd>
                      </div>
                      <div>
                        <dt>In trust, tUSD</dt>
                        <dd className="num">{amount(p.vault)}</dd>
                      </div>
                      <div>
                        <dt>
                          {d.status === "Raising"
                            ? "Raise closes"
                            : d.status === "Failed"
                              ? "Refunded, tUSD"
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
        <div className={styles.howImage}>
          <Photo
            shot={{ src: "site-team", alt: "Inspector, developer and architect reviewing drawings on site" }}
            sizes="(min-width: 900px) 40rem, 100vw"
          />
        </div>
        <div className={styles.howText}>
          <h2 id="how-title">How the trust works</h2>
          <ol className={styles.steps}>
            <li>
              <h3>You invest</h3>
              <p>
                You fund a project in a stablecoin and receive one share per unit. The issuer checks who you are before
                it co-signs the investment.
              </p>
            </li>
            <li>
              <h3>Each stage is inspected, then paid</h3>
              <p>
                The trust pays the developer one stage at a time, only with the developer&apos;s and an independent
                inspector&apos;s signatures. Nobody can move the money alone, not even the platform.
              </p>
            </li>
            <li>
              <h3>A late stage stops the project</h3>
              <p>
                If a stage misses its deadline, anyone can stop the project. Every investor then burns their shares and
                takes back their part of what is left in the trust.
              </p>
            </li>
          </ol>
        </div>
      </section>

      <section className={`bleed ${styles.guard}`} aria-labelledby="guard-title">
        <div className="frame">
          <div className={styles.guardHead}>
            <h2 id="guard-title">Nobody can move the money alone.</h2>
            <p>
              The rules live in a Cardano validator, not in a company policy. The platform cannot pay itself early, a
              developer cannot skip an inspection, and a stalled site cannot keep your money.
            </p>
          </div>
          <ul className={styles.guarantees}>
            <li>
              <h3>Two keys for every payment</h3>
              <p>
                A stage is paid only with the developer&apos;s and the inspector&apos;s signatures, to the payout address
                fixed at issue.
              </p>
            </li>
            <li>
              <h3>Deadlines enforce themselves</h3>
              <p>Once a stage is late, anyone can stop the project. No committee has to agree.</p>
            </li>
            <li>
              <h3>Refunds to the last unit</h3>
              <p>
                Investors burn shares and take back their exact part of what is left, rounded in the trust&apos;s favour.
              </p>
            </li>
            <li>
              <h3>Attacked before launch</h3>
              <p>
                26 attack properties throw thousands of random forged transactions at the validator on every test run.{" "}
                <a href={SECURITY}>Read the security model</a>.
              </p>
            </li>
          </ul>
        </div>
      </section>

      <section className={styles.developers} aria-labelledby="dev-title">
        <div className={styles.devText}>
          <h2 id="dev-title">Raising for your next building?</h2>
          <p className="muted">
            Set the stages, the inspector and the deadlines. Investors watch the money land in the trust and leave it only
            as the work is certified. The platform earns a fee on each stage it releases, and nothing before.
          </p>
          <div>
            <Link className="button" href="/issue">
              Issue a project
            </Link>
          </div>
        </div>
        <div className={styles.devImage}>
          <Photo shot={{ src: "signing", alt: "A developer signing a contract" }} sizes="(min-width: 900px) 36rem, 100vw" />
        </div>
      </section>
    </>
  );
}

function FeaturedProject({
  project,
  name,
  entry,
  network,
}: {
  project: Project;
  name: { title: string; kind: string | null };
  entry: Entry;
  network: string;
}) {
  const d = project.datum;
  const media = mediaFor(project, entry);
  const raisedPct = Math.round((Number(d.raised) / (Number(d.goal) || 1)) * 100);
  return (
    <section className={styles.featured} aria-labelledby="featured-title">
      <Link href={`/projects/${d.id}`} className={styles.featuredMedia} aria-hidden="true" tabIndex={-1}>
        <Photo className={styles.featuredCover} shot={media.cover} muted={media.muted} sizes="(min-width: 900px) 52rem, 100vw" priority />
        {media.gallery.slice(0, 2).map((s) => (
          <Photo key={s.src} shot={s} muted={media.muted} sizes="(min-width: 900px) 18rem, 50vw" />
        ))}
      </Link>
      <div className={styles.featuredBody}>
        <span className={`status ${d.status}`}>{STATUS_LABEL[d.status]}</span>
        <h2 id="featured-title">{name.title}</h2>
        <p className={styles.featuredKind}>{[name.kind, entry?.location].filter(Boolean).join(" in ")}</p>
        {entry?.summary && <p className="muted">{entry.summary}</p>}
        <div className={styles.progress}>
          <StageBar project={project} names={entry?.milestoneNames} />
          <p className="num">
            {d.status === "Raising"
              ? `${raisedPct}% of the goal raised`
              : `${d.status === "Completed" ? d.milestones.length : d.next} of ${d.milestones.length} stages paid`}
          </p>
        </div>
        <dl className={styles.featuredFacts}>
          <div>
            <dt>Goal, tUSD</dt>
            <dd className="num">{amount(d.goal)}</dd>
          </div>
          <div>
            <dt>Stages</dt>
            <dd className="num">{d.milestones.length}</dd>
          </div>
          <div>
            <dt>{d.status === "Raising" ? "Raise closes" : "In trust, tUSD"}</dt>
            <dd className="num">{d.status === "Raising" ? day(d.raiseDeadline) : amount(project.vault)}</dd>
          </div>
        </dl>
        <div>
          <Link className="button" href={`/projects/${d.id}`}>
            {d.status === "Raising" ? "View the project and invest" : "View the project"}
          </Link>
        </div>
        <p className={styles.small}>On Cardano {network}. Images are illustrative.</p>
      </div>
    </section>
  );
}
