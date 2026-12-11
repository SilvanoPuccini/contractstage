"use client";

import Link from "next/link";

import type { Project } from "contractstage-off-chain";

import { LitWords } from "@/components/LitWords";
import { Marquee } from "@/components/Marquee";
import { Opening } from "@/components/Opening";
import { Photo } from "@/components/Photo";
import { type Entry, nextDate, paidStages, progressOf, sortProjects } from "@/components/ProjectPanel";
import { SectionHead } from "@/components/SectionHead";
import { Simulator } from "@/components/Simulator";
import { StageBar } from "@/components/StageBar";
import { useChain } from "@/lib/chain";
import { amount, day, splitName, STATUS_LABEL } from "@/lib/format";
import { mediaFor } from "@/lib/media";

import styles from "./home.module.css";

// The home page says what ContractStage is and how it protects an investor,
// shows one open project as an example, and leads to the full list on
// /projects. Every figure comes from the chain.
export default function Home() {
  const { config, projects, error } = useChain();
  const entryOf = (p: Project): Entry => config.catalog[p.datum.id];
  const nameOf = (p: Project) => splitName(entryOf(p)?.name ?? `Project ${p.datum.id.slice(0, 8)}`);

  const list = sortProjects(projects ?? []);
  const held = list.reduce((sum, p) => sum + p.vault, 0n);
  const stagesPaid = list.reduce((sum, p) => sum + paidStages(p), 0);
  const featured = list[0];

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
        <p className="label">Construction trusts on Cardano</p>
        <h1 className={styles.giant}>Buildings paid for one stage at a time.</h1>
        <div className={styles.heroFoot}>
          <div className={styles.pitch}>
            <p className={styles.lede}>
              <span className="wide-only">
                <Name /> lets you invest in real-estate projects whose money waits in a trust on Cardano and reaches
                the site only after an independent inspector signs off each stage.
              </span>
              <span className="phone-only">Your money waits in a trust on Cardano until each stage is inspected.</span>
            </p>
            <div className={styles.cta}>
              <Link className="button" href="/projects">
                See the projects
              </Link>
              <a className={`button secondary ${styles.glass}`} href="#how">
                How it works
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

      <Marquee items={marquee} label="Live from the chain" />

      {error && <p className="notice error">{error}</p>}

      <section className={styles.manifesto} aria-label="What ContractStage is">
        <LitWords
          className={styles.manifestoText}
          text="Your money waits in a trust on Cardano. The developer is paid one stage at a time, only after an independent inspector signs that the work is done. If a stage runs late, the project stops and every investor takes back their share."
        />
      </section>

      <section id="how" className={styles.section} aria-labelledby="how-title">
        <SectionHead num="01" label="How it works" id="how-title" title="Your money waits." turn="The work gets paid.">
          <p>
            Three parties, one set of rules written into Cardano: the investors who fund the building, the developer who
            builds it and the independent inspector who certifies each stage.
          </p>
        </SectionHead>
        <div className={styles.how}>
          <div className={styles.howPhoto} data-motion="reveal">
            <Photo
              shot={{ src: "site-team", alt: "Inspector, developer and architect reviewing drawings on site" }}
              sizes="(min-width: 900px) 40rem, 100vw"
            />
          </div>
          <ol className={styles.steps}>
            <li data-rise>
              <h3>You invest</h3>
              <p>
                Connect a Cardano wallet and fund a project in a stablecoin. The issuer checks who you are and co-signs
                the investment, and you receive one share for every dollar.
              </p>
            </li>
            <li data-rise>
              <h3>Each stage is inspected, then paid</h3>
              <p>
                The trust pays the developer one stage at a time, only with the developer&apos;s and the independent
                inspector&apos;s signatures. Nobody can move the money alone, not even the platform.
              </p>
            </li>
            <li data-rise>
              <h3>A late stage stops the project</h3>
              <p>
                If a stage misses its deadline, anyone can stop the project. You then hand back your shares and receive
                your part of what is still in the trust, in one transaction.
              </p>
            </li>
          </ol>
        </div>
      </section>

      <section id="trust" className={styles.section} aria-labelledby="why-title">
        <SectionHead num="02" label="Why it is safe" id="why-title" title="Nobody can move" turn="the money alone.">
          <p>
            The rules are written into the trust on Cardano, not into a company policy. The platform cannot pay itself
            early, a developer cannot skip an inspection, and a stalled site cannot keep your money.
          </p>
        </SectionHead>
        <ol className={styles.reasons}>
          <li>
            <h3>Two keys for every payment</h3>
            <p>
              A stage is paid only with the developer&apos;s and the inspector&apos;s signatures, to the account fixed
              when the project was issued.
            </p>
          </li>
          <li>
            <h3>Deadlines that enforce themselves</h3>
            <p>Once a stage is late, anyone can stop the project. No committee has to agree, no one has to be asked.</p>
          </li>
          <li>
            <h3>Refunds to the last unit</h3>
            <p>
              Investors hand back their shares and receive their exact part of what is left in the trust. The
              arithmetic always leaves enough to pay every one of them.
            </p>
          </li>
          <li>
            <h3>Every payment in public</h3>
            <p>
              Each investment, payment and refund is written to Cardano&apos;s public ledger. You, your accountant or
              anyone else can check it without asking us.
            </p>
          </li>
        </ol>
      </section>

      {featured && (
        <section id="featured" className={styles.section} aria-labelledby="featured-title">
          <SectionHead num="03" label="On offer now" id="featured-title" title="One project," turn="up close.">
            <p>
              An example of what you can invest in today. Every project here is presented like this, with its
              stages, its deadlines and its trust, live from the chain.
            </p>
          </SectionHead>
          <Featured project={featured} name={nameOf(featured)} entry={entryOf(featured)} total={list.length} />
        </section>
      )}

      {list.length > 0 && (
        <section id="simulator" className={styles.section} aria-labelledby="sim-title">
          <SectionHead num="04" label="Calculator" id="sim-title" title="Run the numbers" turn="before you sign.">
            <p>
              Pick a project and an amount. The figures come from its terms on Cardano and are calculated exactly as the
              trust will pay them.
            </p>
          </SectionHead>
          <Simulator
            options={list.map((p) => ({
              project: p,
              title: nameOf(p).title,
              stages: entryOf(p)?.milestoneNames ?? [],
            }))}
          />
        </section>
      )}

      <section className={`bleed ${styles.closing}`} aria-labelledby="dev-title">
        <Photo
          className={styles.closingPhoto}
          motion="parallax"
          shot={{ src: "signing", alt: "A developer signing a contract" }}
          sizes="100vw"
        />
        <div className={`frame ${styles.closingText}`}>
          <p className="label">
            <span className="labelNum">05</span>
            For developers
          </p>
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
            <a className={`button secondary ${styles.glass}`} href="#faq">
              Questions first
            </a>
          </div>
        </div>
      </section>

      <section id="faq" className={styles.section} aria-labelledby="faq-title">
        <div className={styles.faq}>
          <div className={styles.faqHead}>
            <p className="label">
              <span className="labelNum">06</span>
              Questions
            </p>
            <h2 id="faq-title">
              Before <span className="turn">you invest.</span>
            </h2>
          </div>
          <div className={styles.questions}>
            {FAQ.map((q, i) => (
              <details key={i} name="faq" open={i === 0}>
                <summary>
                  <span>{q.q}</span>
                </summary>
                <p>{q.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

const FAQ = [
  {
    q: "What happens if the works fall behind?",
    a: "Every stage has a deadline written into the trust. Once one passes unpaid, anyone can mark the project as stopped, and every investor can then hand back their shares and take their part of what is still in the trust.",
  },
  {
    q: "Can the platform or the developer take the money early?",
    a: "No. The trust only releases the next stage, only before its deadline, only to the account fixed when the project was issued, and only with both the developer's and the independent inspector's signatures. The platform holds none of those keys.",
  },
  {
    q: "How does the platform make money?",
    a: "A fee on each stage released, fixed in the project's terms when it is issued and never above 10%. If a project stops, no further fee is ever paid.",
  },
  {
    q: "Do I need an account?",
    a: "Your Cardano wallet is your account. You connect it, and every transaction you make is signed with its key, which only you hold. That signature is what proves an investment is yours: no username, no password, and nobody else can move your shares.",
  },
  {
    q: "How do I prove what I own?",
    a: "When you invest, the trust sends shares of that project to your wallet, one share per dollar invested. They sit next to your other assets and show in your portfolio here. The investment itself is a public transaction on Cardano, with a receipt anyone can look up.",
  },
  {
    q: "If my money builds the works, how can it be refunded?",
    a: "Because it is not handed over all at once. The trust pays the developer one stage at a time, and only after inspection. If the works stop, the stages already built have been paid for, and the money for the stages that were never built is still in the trust. That is what is returned, to every investor in proportion to their shares. The calculator above shows the figure, stage by stage.",
  },
  {
    q: "Why do I need to be approved?",
    a: "Selling shares in a building is a regulated offer. The issuer co-signs each investment after checking who is investing, so the trust only ever holds money from approved investors.",
  },
  {
    q: "Can I invest real money today?",
    a: "Not yet. This is the pilot: it runs on Cardano's test network with tUSD, a test dollar with no value, so every step can be tried without risk. The projects and photographs are illustrative.",
  },
];

/** The product's name: never put through a page translator. */
function Name() {
  return (
    <span className="notranslate name" translate="no">
      ContractStage
    </span>
  );
}


/** The featured project: a large picture with two smaller ones, and its terms beside them. */
function Featured({
  project,
  name,
  entry,
  total,
}: {
  project: Project;
  name: { title: string; kind: string | null };
  entry: Entry;
  total: number;
}) {
  const d = project.datum;
  const media = mediaFor(project, entry);
  const { pct, label } = progressOf(project);
  const [a, b] = media.gallery;
  return (
    <article className={styles.featured}>
      <Link href={`/projects/${d.id}`} className={styles.featuredPhotos} tabIndex={-1} aria-hidden="true">
        <span className={styles.featuredMain} data-motion="reveal">
          <Photo shot={media.cover} muted={media.muted} sizes="(min-width: 900px) 46rem, 100vw" />
        </span>
        {a && (
          <span data-motion="reveal">
            <Photo shot={a} muted={media.muted} sizes="(min-width: 900px) 23rem, 50vw" />
          </span>
        )}
        {b && (
          <span data-motion="reveal">
            <Photo shot={b} muted={media.muted} sizes="(min-width: 900px) 23rem, 50vw" />
          </span>
        )}
      </Link>
      <div className={styles.featuredBody} data-rise>
        <span className={`status chip ${d.status}`}>{STATUS_LABEL[d.status]}</span>
        <h3>
          <Link href={`/projects/${d.id}`}>{name.title}</Link>
        </h3>
        <p className="muted">{[name.kind, entry?.location].filter(Boolean).join(" in ")}</p>
        {entry?.summary && <p className={styles.summary}>{entry.summary}</p>}
        <div className={styles.progress}>
          <p className={`num ${styles.pct}`}>{pct}%</p>
          <p className={styles.pctLabel}>{label}</p>
        </div>
        <div data-fill>
          <StageBar project={project} names={entry?.milestoneNames} />
        </div>
        <dl className={styles.terms}>
          <div>
            <dt>Goal, tUSD</dt>
            <dd className="num">{amount(d.goal)}</dd>
          </div>
          <div>
            <dt>Stages</dt>
            <dd className="num">{d.milestones.length}</dd>
          </div>
          <div>
            <dt>{d.status === "Raising" ? "Raise closes" : "Next"}</dt>
            <dd className="num">{d.status === "Raising" ? day(d.raiseDeadline) : nextDate(project)}</dd>
          </div>
        </dl>
        <div className={styles.cta}>
          <Link className="button" href={`/projects/${d.id}`}>
            {d.status === "Raising" ? "View the project and invest" : "View the project"}
          </Link>
          <Link className="button secondary" href="/projects">
            See all {total} projects
          </Link>
        </div>
      </div>
    </article>
  );
}
