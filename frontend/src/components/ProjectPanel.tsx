"use client";

import Link from "next/link";

import type { Project } from "contractstage-off-chain";

import { StageBar } from "@/components/StageBar";
import { Stories } from "@/components/Stories";
import { amount, day, STATUS_LABEL } from "@/lib/format";
import { mediaFor } from "@/lib/media";

import styles from "./panel.module.css";

export type Entry = { name: string; location: string; summary: string; milestoneNames: string[] } | undefined;

// Open raises first, then sites under way, delivered and stopped.
const ORDER: Record<string, number> = { Raising: 0, Building: 1, Completed: 2, Failed: 3 };

export const sortProjects = (list: Project[]) =>
  [...list].sort((a, b) => (ORDER[a.datum.status] ?? 9) - (ORDER[b.datum.status] ?? 9));

export const paidStages = (p: Project) => (p.datum.status === "Completed" ? p.datum.milestones.length : p.datum.next);

/** How far a project has come: raised so far while it raises, paid to the site after. */
export function progressOf(project: Project) {
  const d = project.datum;
  const goal = Number(d.goal) || 1;
  const paidOut = d.milestones.slice(0, paidStages(project)).reduce((s, m) => s + Number(m.amount), 0);
  const pct = Math.round(((d.status === "Raising" ? Number(d.raised) : paidOut) / goal) * 100);
  const label =
    d.status === "Raising"
      ? "of the goal raised"
      : d.status === "Failed"
        ? "paid out before the stop"
        : "of the goal paid to the site";
  return { pct, label };
}

export function nextDate(project: Project) {
  const d = project.datum;
  return d.status === "Raising"
    ? `Raise closes ${day(d.raiseDeadline)}`
    : d.status === "Building" && d.milestones[d.next]
      ? `Next stage due ${day(d.milestones[d.next].deadline)}`
      : d.status === "Completed"
        ? "All stages paid"
        : "Refunds open";
}

/** A project as a wide panel: its pictures in sequence, its progress and its stages. */
export function ProjectPanel({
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
  const { pct, label } = progressOf(project);

  return (
    <li className={styles.panel}>
      <Link href={`/projects/${d.id}`} className={styles.panelMedia} tabIndex={-1} aria-hidden="true" data-motion="reveal">
        <Stories shots={[media.cover, ...media.gallery].slice(0, 4)} muted={media.muted} sizes="(min-width: 900px) 84rem, 100vw" />
        <span className={`status chip ${d.status}`}>{STATUS_LABEL[d.status]}</span>
        <span className={styles.index}>{String(index).padStart(2, "0")}</span>
      </Link>
      <div className={styles.panelBody} data-rise>
        <div className={styles.panelLead}>
          <h3>
            <Link href={`/projects/${d.id}`}>{name.title}</Link>
          </h3>
          <p className="muted">{[name.kind, entry?.location].filter(Boolean).join(" in ")}</p>
          <p className={styles.when}>{nextDate(project)}</p>
          <div className={styles.progress}>
            <p className={`num ${styles.pct}`}>{pct}%</p>
            <p className={styles.pctLabel}>{label}</p>
          </div>
          <div data-fill>
            <StageBar project={project} names={entry?.milestoneNames} />
          </div>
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
