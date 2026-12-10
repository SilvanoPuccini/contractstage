import type { Project } from "contractstage-off-chain";

import styles from "./stagebar.module.css";

// One segment per stage, its width the share of the goal it unlocks. Paid
// stages are filled; the stage in progress is hatched; while raising, the
// money collected fills the bar from the left.
export function StageBar({ project, names }: { project: Project; names?: string[] }) {
  const d = project.datum;
  const goal = Number(d.goal) || 1;
  const raisedPct = Math.min(100, (Number(d.raised) / goal) * 100);
  return (
    <div className={styles.bar} role="img" aria-label={describe(project)}>
      {d.status === "Raising" ? (
        <span className={styles.raised} style={{ width: `${raisedPct}%` }} />
      ) : (
        d.milestones.map((m, i) => {
          const state =
            i < d.next || d.status === "Completed"
              ? styles.paid
              : i === d.next && d.status === "Building"
                ? styles.current
                : d.status === "Failed"
                  ? styles.stopped
                  : styles.planned;
          return (
            <span
              key={i}
              className={`${styles.segment} ${state}`}
              style={{ flexGrow: Number(m.amount) / goal }}
              title={names?.[i]}
            />
          );
        })
      )}
    </div>
  );
}

function describe(project: Project): string {
  const d = project.datum;
  if (d.status === "Raising") return `${Math.round((Number(d.raised) / (Number(d.goal) || 1)) * 100)}% of the goal raised`;
  return `${d.status === "Completed" ? d.milestones.length : d.next} of ${d.milestones.length} stages paid`;
}
