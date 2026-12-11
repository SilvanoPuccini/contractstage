"use client";

import { animate, scroll } from "motion";
import { type ReactNode, useEffect, useRef, useState } from "react";

import styles from "./opening.module.css";

// The opening of the home page: a film of a finished building that plays
// once on its own and rests on its last frame, under the lines of a floor plan that draw themselves once (CSS, so
// they run before any script). As the page scrolls on, the film folds into a
// card. With reduced motion or data saving only the poster shows; the words
// on top are the same in every case.
export function Opening({ src, poster, children }: { src: string; poster: string; children: ReactNode }) {
  const section = useRef<HTMLElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [moving, setMoving] = useState(false);

  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    setMoving(!still && !saving);
  }, []);

  useEffect(() => {
    if (!moving || !card.current || !section.current) return;
    const el = card.current;
    const stop = scroll(
      animate(
        el,
        { clipPath: ["inset(0% 0% 0% 0% round 0px)", "inset(6% 4% 10% 4% round 28px)"], scale: [1, 0.96] },
        { ease: "linear" },
      ),
      { target: section.current, offset: ["start start", "end start"] },
    );
    return () => {
      stop();
      el.style.clipPath = "";
      el.style.transform = "";
    };
  }, [moving]);

  return (
    <section ref={section} className={`bleed opening ${styles.opening}`}>
      <div ref={card} className={styles.card}>
        {moving ? (
          <video className={styles.film} poster={poster} muted playsInline autoPlay preload="auto" aria-hidden="true">
            <source src={src} type="video/mp4" />
          </video>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img className={styles.film} src={poster} alt="" aria-hidden="true" />
        )}
        <div className={styles.veil} aria-hidden="true" />
        <Plan />
      </div>
      <div className={`frame ${styles.words}`}>{children}</div>
    </section>
  );
}

// A floor plan in thin lines: outer walls, partitions, door swings and the
// dimension lines around it. Each stroke draws once, one after another.
function Plan() {
  const strokes = [
    "M140 780 H1460 V150 H140 Z",
    "M140 470 H620 M620 150 V780 M1020 150 V560 H1460",
    "M820 560 V780 M1020 560 H820",
    "M620 300 a120 120 0 0 1 -120 120 M1020 400 a90 90 0 0 0 90 90 M820 690 a70 70 0 0 1 70 -70",
  ];
  return (
    <svg className={styles.plan} viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {strokes.map((d, i) => (
        <path key={i} d={d} pathLength={1} style={{ animationDelay: `${0.4 + i * 0.35}s` }} />
      ))}
      <path className={styles.dim} d="M80 110 H1520 M80 840 H1520 M80 90 V860 M1520 90 V860" />
    </svg>
  );
}
