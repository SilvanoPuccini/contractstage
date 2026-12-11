import styles from "./marquee.module.css";

// A strip of live facts that runs right to left. The list is drawn twice so
// the loop has no seam; the copy is hidden from screen readers.
export function Marquee({ items, label }: { items: string[]; label: string }) {
  if (items.length === 0) return null;
  return (
    <section className={`bleed ${styles.strip}`} aria-label={label}>
      <div className={styles.track}>
        <ul className={styles.run}>
          {items.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
        <ul className={styles.run} aria-hidden="true">
          {items.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
