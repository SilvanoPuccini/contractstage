"use client";

import { scroll } from "motion";
import { type ReactNode, useEffect, useRef, useState } from "react";

import styles from "./opening.module.css";

type Mode = "still" | "loop" | "scrub";

// The opening of the home page: a film of a finished tower that opens out of
// a rounded card (CSS, so it runs before any script) and, on a desktop with a
// mouse, plays forward and back with the scroll while the section is pinned.
// Elsewhere the film loops; with reduced motion or data saving only its
// poster shows. The words on top are the same in every case.
export function Opening({ src, poster, children }: { src: string; poster: string; children: ReactNode }) {
  const section = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [mode, setMode] = useState<Mode>("still");

  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    if (still || saving) return;
    const desktop = window.matchMedia("(min-width: 900px) and (pointer: fine)").matches;
    setMode(desktop ? "scrub" : "loop");
  }, []);

  useEffect(() => {
    const v = video.current;
    if (!v || mode === "still") return;
    v.muted = true;
    if (mode === "loop") {
      void v.play().catch(() => undefined);
      return;
    }

    // Scrub: the scroll sets where the film should be; each frame moves it a
    // little of the way there, so fast scrolling still looks like footage.
    const el = section.current!;
    let wanted = 0;
    let frame = 0;
    const tick = () => {
      if (v.duration && Math.abs(v.currentTime - wanted) > 0.01) {
        v.currentTime += (wanted - v.currentTime) * 0.12;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    const stop = scroll(
      (progress: number) => {
        if (v.duration) wanted = progress * (v.duration - 0.05);
        el.style.setProperty("--progress", progress.toFixed(4));
        el.style.setProperty("--late", Math.max(0, (progress - 0.55) / 0.45).toFixed(4));
      },
      { target: el, offset: ["start start", "end end"] },
    );
    return () => {
      cancelAnimationFrame(frame);
      stop();
    };
  }, [mode]);

  return (
    <section ref={section} className={`bleed opening ${styles.opening} ${mode === "scrub" ? styles.scrub : ""}`}>
      <div className={styles.scene}>
        <div className={styles.card}>
          {mode === "still" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className={styles.film} src={poster} alt="" aria-hidden="true" />
          ) : (
            <video
              ref={video}
              className={styles.film}
              poster={poster}
              muted
              playsInline
              loop={mode === "loop"}
              autoPlay={mode === "loop"}
              preload="auto"
              aria-hidden="true"
            >
              <source src={src} type="video/mp4" />
            </video>
          )}
          <div className={styles.veil} aria-hidden="true" />
          <PlanLines />
        </div>
        <div className={`frame ${styles.words}`}>{children}</div>
      </div>
    </section>
  );
}

// Thin drawing lines over the film, as on a set of plans: a setting-out
// frame with corner ticks and a dimension line along the base.
function PlanLines() {
  return (
    <svg className={styles.plan} viewBox="0 0 1000 600" preserveAspectRatio="none" aria-hidden="true">
      <g fill="none" stroke="currentColor" vectorEffect="non-scaling-stroke">
        <rect x="40" y="70" width="920" height="470" vectorEffect="non-scaling-stroke" />
        <path d="M40 40v20M20 70h10M960 40v20M970 70h10M40 550v20M20 540h10M960 550v20M970 540h10" vectorEffect="non-scaling-stroke" />
        <path d="M640 70v470" strokeDasharray="4 6" vectorEffect="non-scaling-stroke" />
      </g>
    </svg>
  );
}
