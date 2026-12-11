import type { CSSProperties } from "react";

import styles from "./litwords.module.css";

// A sentence whose words light up one after another as it crosses the
// screen. Pure CSS (a scroll-driven animation); where a browser does not
// support it, or motion is reduced, the sentence is simply fully lit.
export function LitWords({ text, className }: { text: string; className?: string }) {
  const words = text.split(" ");
  return (
    <p className={`${styles.lit} ${className ?? ""}`}>
      {words.map((w, i) => (
        <span key={i} style={{ "--i": i, "--n": words.length } as CSSProperties}>
          {w}
          {i < words.length - 1 ? " " : ""}
        </span>
      ))}
    </p>
  );
}
