"use client";

import Link from "next/link";

import type { Project } from "contractstage-off-chain";

import { LitWords } from "@/components/LitWords";
import { Marquee } from "@/components/Marquee";
import { Opening } from "@/components/Opening";
import { Photo } from "@/components/Photo";
import { Simulator } from "@/components/Simulator";
import { StageBar } from "@/components/StageBar";
import { useChain } from "@/lib/chain";
import { amount, day, splitName, STATUS_LABEL } from "@/lib/format";
import { mediaFor } from "@/lib/media";

import styles from "./home.module.css";

const SECURITY = "https://github.com/SilvanoPuccini/contractstage/blob/main/docs/SECURITY.md";

type Entry = { name: string; location: string; summary: string; milestoneNames: string[] } | undefined;

// Open raises first, then sites under way, delivered and stopped.
const ORDER: Record<string, number> = { Raising: 0, Building: 1, Completed: 2, Failed: 3 };

const paidStages = (p: Project) => (p.datum.status === "Completed" ? p.datum.milestones.length : p.datum.next);

export default function Home() {
  const { config, projects, error } = useChain();
  const entryOf = (p: Project): Entry => config.catalog[p.datum.id];
  const nameOf = (p: Project) => splitName(entryOf(p)?.name ?? `Project ${p.datum.id.slice(0, 8)}`);

  const list = [...(projects ?? [])].sort((a, b) => (ORDER[a.datum.status] ?? 9) - (ORDER[b.datum.status] ?? 9));
  const held = list.reduce((sum, p) => sum + p.vault, 0n);
  const stagesPaid = list.reduce((sum, p) => sum + paidStages(p), 0);

  const facts = list.flatMap((p) => {
    const title = nameOf(p).title;
    const d = p.datum;
    switch (d.status) {
      case "Raising":
        return [`${title}: ${Math.round((Number(d.raised) / (Number(d.goal) || 1)) * 100)}% raised`];
      case "Building":
        return [`${title}: ${d.next} of ${d.milestones.length} stages paid`];
      case "Completed":
        return [`${title}: delivered`];
      default:
        return [`${title}: stopped, refunds open`];
    }
  });
  const marquee =
    list.length > 0
      ? [...facts, "Two signatures for every payment", "A late stage opens refunds", `${amount(held)} tUSD held in trust`]
      : [];

  return (
    <>
      <Opening src="/video/tower-walkthrough.mp4" poster="/video/tower-walkthrough.webp">
        <h1 className={styles.giant}>Buildings paid for one stage at a time.</h1>
        <div className={styles.heroFoot}>
          <div className={styles.pitch}>
            <p className={styles.lede}>
              Invest in real-estate projects whose money waits in a trust on Cardano and reaches the site only after an
              independent inspector signs off each stage.
            </p>
            <div className={styles.cta}>
              <a className="button" href="#projects">
                See the projects
              </a>
              <a className={`button secondary ${styles.glass}`} href="#simulator">
                Run the numbers
              </a>
            </div>
          </div>
          {list.length > 0 && (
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
                <dd className="num">{stagesPaid}</dd>
              </div>
            </dl>
          )}
        </div>
      </Opening>

      <div className={styles.after}>
        <Marquee items={marquee} label="Live from the chain" />

        {error && <p className="notice error">{error}</p>}

        <section className={styles.manifesto} aria-label="What ContractStage is">
          <LitWords
            className={styles.manifestoText}
            text="Your money waits in a trust on Cardano. The developer is paid one stage at a time, only after an independent inspector signs that the work is done. If a stage runs late, the project stops and every investor takes back their share."
          />
        </section>

        <section id="projects" className={styles.section} aria-labelledby="projects-title">
          <header className={styles.head}>
            <h2 id="projects-title">
              Projects <span className="turn">on-chain.</span>
            </h2>
            <p className="muted">
              Read live from Cardano {config.network}. Every figure below is the state of the trust right now, not a
              brochure.
            </p>
          </header>

          {projects === null && !error && <p className="muted">Reading the chain…</p>}
          {projects?.length === 0 && (
            <p className="muted">
              No live projects yet. <Link href="/issue">Issue the first one</Link>.
            </p>
          )}

          <ol className={styles.panels}>
            {list.map((p, i) => (
              <Panel key={p.datum.id} index={i + 1} project={p} name={nameOf(p)} entry={entryOf(p)} />
            ))}
          </ol>
        </section>

        <section className={styles.section} aria-labelledby="why-title">
          <header className={styles.head}>
            <h2 id="why-title">
              Paid only for <span className="turn">what stands.</span>
            </h2>
            <p className="muted">
              The rules live in a Cardano validator, not in a company policy. The platform cannot pay itself early, a
              developer cannot skip an inspection, and a stalled site cannot keep your money.
            </p>
          </header>
          <ol className={styles.reasons}>
            <li>
              <h3>Two keys for every payment</h3>
              <p>
                A stage is paid only with the developer&apos;s and the inspector&apos;s signatures, to the payout address
                fixed when the project was issued.
              </p>
            </li>
            <li>
              <h3>Deadlines that enforce themselves</h3>
              <p>Once a stage is late, anyone can stop the project. No committee has to agree, no one has to be asked.</p>
            </li>
            <li>
              <h3>Refunds to the last unit</h3>
              <p>
                Investors burn their shares and take back their exact part of what is left, rounded in the trust&apos;s
                favour so it can always pay everyone.
              </p>
            </li>
            <li>
              <h3>Attacked before launch</h3>
              <p>
                26 attack properties throw thousands of random forged transactions at the validator on every test run.{" "}
                <a href={SECURITY}>Read the security model</a>.
              </p>
            </li>
          </ol>
        </section>

        {list.length > 0 && (
          <section id="simulator" className={styles.section} aria-labelledby="sim-title">
            <header className={styles.head}>
              <h2 id="sim-title">
                Run the numbers <span className="turn">before you sign.</span>
              </h2>
              <p className="muted">
                Pick a project and an amount. The figures come from its terms on-chain, with the same rounding the
                validator uses.
              </p>
            </header>
            <Simulator
              options={list.map((p) => ({
                project: p,
                title: nameOf(p).title,
                stages: entryOf(p)?.milestoneNames ?? [],
              }))}
            />
          </section>
        )}

        <section className={styles.section} aria-labelledby="steps-title">
          <header className={styles.head}>
            <h2 id="steps-title">
              Three steps <span className="turn">to your share.</span>
            </h2>
          </header>
          <ol className={styles.steps}>
            <li>
              <h3>Get approved</h3>
              <p>
                Connect a Cardano wallet. The issuer checks who you are and co-signs your investments: a regulated raise,
                not an anonymous pool.
              </p>
            </li>
            <li>
              <h3>Invest in the stablecoin</h3>
              <p>
                Your units go into the project&apos;s trust and you receive one share for each. Nobody can spend them
                until the raise closes and the first stage is certified.
              </p>
            </li>
            <li>
              <h3>Watch every stage</h3>
              <p>
                Each payment to the site lands on-chain with the inspector&apos;s evidence. If a stage misses its
                deadline, you claim your refund yourself, in one transaction.
              </p>
            </li>
          </ol>
        </section>

        <section className={styles.section} aria-labelledby="faq-title">
          <div className={styles.faq}>
            <h2 id="faq-title">
              Before <span className="turn">you invest.</span>
            </h2>
            <div className={styles.questions}>
              {FAQ.map((q, i) => (
                <details key={i} name="faq" open={i === 0}>
                  <summary>{q.q}</summary>
                  <p>{q.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className={`bleed ${styles.closing}`} aria-labelledby="dev-title">
          <Photo
            className={styles.closingPhoto}
            shot={{ src: "signing", alt: "A developer signing a contract" }}
            sizes="100vw"
          />
          <div className={`frame ${styles.closingText}`}>
            <h2 id="dev-title">
              Raising for <span className="turn">your next building?</span>
            </h2>
            <p>
              Set the stages, the inspector and the deadlines. Investors watch the money land in the trust and leave it
              only as the work is certified. The platform earns a fee on each stage it releases, and nothing before.
            </p>
            <div className={styles.cta}>
              <Link className="button" href="/issue">
                Issue a project
              </Link>
              <a className={`button secondary ${styles.glass}`} href={SECURITY}>
                Read the security model
              </a>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}

const FAQ = [
  {
    q: "What happens if the works fall behind?",
    a: "Every stage has a deadline written into the trust. Once one passes unpaid, anyone can mark the project as stopped, and every investor can then burn their shares and take back their part of what is still in the trust.",
  },
  {
    q: "Can the platform or the developer take the money early?",
    a: "No. The validator only releases the next stage, only before its deadline, only to the payout address fixed at issue, and only with both the developer's and the independent inspector's signatures. The platform holds none of those keys.",
  },
  {
    q: "How does ContractStage make money?",
    a: "A fee on each stage released, fixed in the project's terms when it is issued and capped at 10% by the validator. If a project stops, no further fee is ever paid.",
  },
  {
    q: "Why do I need to be approved?",
    a: "Selling shares in a building is a regulated offer. The issuer co-signs each investment after checking who is investing, so the trust only ever holds money from approved investors.",
  },
  {
    q: "Is this real money?",
    a: "Not yet. The trust runs on Cardano's preprod test network with tUSD, a test stablecoin with no value, and the photographs are illustrative.",
  },
];

function Panel({
  index,
  project,
  name,
  entry,
}: {
  index: number;
  project: Project;
  name: { title: string; kind: string | null };
  entry: Entry;
}) {
  const d = project.datum;
  const media = mediaFor(project, entry);
  const goal = Number(d.goal) || 1;
  const paidOut = d.milestones.slice(0, paidStages(project)).reduce((s, m) => s + Number(m.amount), 0);
  const pct = Math.round(((d.status === "Raising" ? Number(d.raised) : paidOut) / goal) * 100);
  const pctLabel =
    d.status === "Raising"
      ? "of the goal raised"
      : d.status === "Failed"
        ? "paid out before the stop"
        : "of the goal paid to the site";

  return (
    <li className={styles.panel}>
      <Link href={`/projects/${d.id}`} className={styles.panelMedia} tabIndex={-1} aria-hidden="true">
        <Photo shot={media.cover} muted={media.muted} sizes="(min-width: 900px) 84rem, 100vw" />
        <span className={`status chip ${d.status}`}>{STATUS_LABEL[d.status]}</span>
        <span className={styles.index}>{String(index).padStart(2, "0")}</span>
      </Link>
      <div className={styles.panelBody}>
        <div className={styles.panelLead}>
          <h3>
            <Link href={`/projects/${d.id}`}>{name.title}</Link>
          </h3>
          <p className="muted">{[name.kind, entry?.location].filter(Boolean).join(" in ")}</p>
          <p className={styles.when}>
            {d.status === "Raising"
              ? `Raise closes ${day(d.raiseDeadline)}`
              : d.status === "Building" && d.milestones[d.next]
                ? `Next stage due ${day(d.milestones[d.next].deadline)}`
                : d.status === "Completed"
                  ? "All stages paid"
                  : "Refunds open"}
          </p>
          <div className={styles.progress}>
            <p className={`num ${styles.pct}`}>{pct}%</p>
            <p className={styles.pctLabel}>{pctLabel}</p>
          </div>
          <StageBar project={project} names={entry?.milestoneNames} />
          <Link className={styles.more} href={`/projects/${d.id}`}>
            {d.status === "Raising" ? "View the project and invest" : "View the project"}
          </Link>
        </div>
        <table className={styles.stages}>
          <thead>
            <tr>
              <th scope="col">Stage</th>
              <th scope="col">tUSD</th>
              <th scope="col">Due</th>
              <th scope="col">State</th>
            </tr>
          </thead>
          <tbody>
            {d.milestones.map((m, i) => {
              const state =
                i < paidStages(project)
                  ? "Paid"
                  : d.status === "Failed"
                    ? "Stopped"
                    : i === d.next && d.status === "Building"
                      ? "In progress"
                      : "Planned";
              return (
                <tr key={i}>
                  <th scope="row">{entry?.milestoneNames[i] ?? `Stage ${i + 1}`}</th>
                  <td className="num">{amount(m.amount)}</td>
                  <td className="num">{day(m.deadline)}</td>
                  <td className={styles[`state${state.replace(" ", "")}`]}>{state}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </li>
  );
}
