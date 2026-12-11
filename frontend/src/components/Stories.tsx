"use client";

import { inView } from "motion";
import { useEffect, useRef } from "react";

import type { Shot } from "@/lib/media";

import { Photo } from "./Photo";
import styles from "./stories.module.css";

const HOLD = 3.6; // seconds each photograph stays
const CURTAIN = 0.3; // part of that time the next one takes to come up

// A project's photographs shown one after another, like stories: each rises
// over the last as a curtain and drifts slowly closer, and a row of small bars
// marks which one is showing. It only runs while it is on screen. Without
// JavaScript, or with reduced motion, the first photograph simply stays.
export function Stories({ shots, muted, sizes, className }: { shots: Shot[]; muted?: boolean; sizes: string; className?: string }) {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = root.current;
    const n = shots.length;
    if (!box || n < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const frames = Array.from(box.querySelectorAll<HTMLElement>(`.${styles.frame}`));
    const ticks = Array.from(box.querySelectorAll<HTMLElement>(`.${styles.tick} i`));
    const clamp = (x: number) => Math.min(1, Math.max(0, x));

    let t = CURTAIN; // start with the first photograph fully up
    let raf = 0;
    let last = 0;
    let showing = false;

    const paint = () => {
      const k = Math.floor(t) % n;
      const u = t - Math.floor(t);
      const prev = (k - 1 + n) % n;
      frames.forEach((f, i) => {
        const img = f.firstElementChild as HTMLElement | null;
        if (i === k) {
          f.style.zIndex = "2";
          f.style.clipPath = `inset(${((1 - clamp(u / CURTAIN)) * 100).toFixed(2)}% 0% 0% 0%)`;
          if (img) img.style.transform = `scale(${(1.08 - 0.08 * u).toFixed(4)})`;
        } else if (i === prev) {
          f.style.zIndex = "1";
          f.style.clipPath = "inset(0% 0% 0% 0%)";
        } else {
          f.style.zIndex = "0";
          f.style.clipPath = "inset(100% 0% 0% 0%)";
        }
      });
      ticks.forEach((b, i) => {
        b.style.transform = `scaleX(${i < k ? 1 : i === k ? u.toFixed(3) : 0})`;
      });
    };

    const step = (now: number) => {
      if (showing && last) t = (t + (now - last) / 1000 / HOLD) % n;
      last = showing ? now : 0;
      paint();
      raf = requestAnimationFrame(step);
    };
    box.classList.add(styles.live);
    raf = requestAnimationFrame(step);
    const stop = inView(box, () => {
      showing = true;
      return () => {
        showing = false;
      };
    });
    return () => {
      cancelAnimationFrame(raf);
      stop();
      box.classList.remove(styles.live);
      frames.forEach((f) => {
        f.style.clipPath = "";
        f.style.zIndex = "";
        const img = f.firstElementChild as HTMLElement | null;
        if (img) img.style.transform = "";
      });
      ticks.forEach((b) => (b.style.transform = ""));
    };
  }, [shots.length]);

  return (
    <div ref={root} className={`${styles.stories} ${className ?? ""}`}>
      {shots.map((s, i) => (
        <div key={s.src} className={styles.frame} aria-hidden={i > 0 ? true : undefined}>
          <Photo shot={s} muted={muted} sizes={sizes} />
        </div>
      ))}
      {shots.length > 1 && (
        <div className={styles.ticks} aria-hidden="true">
          {shots.map((s) => (
            <span key={s.src} className={styles.tick}>
              <i />
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
