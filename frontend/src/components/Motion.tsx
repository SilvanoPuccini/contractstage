"use client";

import { animate, inView, scroll } from "motion";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { useChain } from "@/lib/chain";

const EASE = [0.22, 1, 0.36, 1] as const;

// The page's motion layer, applied to HTML that is already complete. Nothing
// here hides text or starts from transparent: it moves photographs, frames
// and bars. Elements opt in with a data attribute:
//   data-motion="reveal"    the photograph is uncovered by a curtain on entering
//   data-motion="parallax"  the photograph drifts slower than the page
//   data-motion="shrink"    a full-bleed cover folds into a card as it leaves
//   data-rise               a block rises a little into place on entering
//   data-fill               a progress bar fills on entering
// With reduced motion, none of it runs.
export function Motion() {
  const pathname = usePathname();
  const { projects } = useChain();

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const undo: (() => void)[] = [];
    const all = <T extends HTMLElement>(selector: string) => Array.from(document.querySelectorAll<T>(selector));

    for (const el of all("[data-motion='reveal']")) {
      undo.push(
        inView(
          el,
          () => {
            const a = animate(el, { clipPath: ["inset(14% 6% 0% 6%)", "inset(0% 0% 0% 0%)"] }, { duration: 1.3, ease: EASE });
            undo.push(() => a.stop());
          },
          { amount: 0.15 },
        ),
      );
    }

    for (const el of all("[data-rise]")) {
      undo.push(
        inView(
          el,
          () => {
            animate(el, { y: [32, 0] }, { duration: 0.8, ease: EASE });
          },
          { margin: "0px 0px -10% 0px" },
        ),
      );
    }

    for (const el of all("[data-fill]")) {
      undo.push(
        inView(
          el,
          () => {
            animate(el, { clipPath: ["inset(0% 100% 0% 0%)", "inset(0% 0% 0% 0%)"] }, { duration: 1.6, ease: EASE });
          },
          { amount: 0.6 },
        ),
      );
    }

    for (const el of all("[data-motion='parallax']")) {
      const box = el.parentElement;
      if (!box) continue;
      undo.push(
        scroll(animate(el, { y: ["-8%", "8%"], scale: [1.15, 1.15] }, { ease: "linear" }), {
          target: box,
          offset: ["start end", "end start"],
        }),
      );
    }

    for (const el of all("[data-motion='shrink']")) {
      const section = el.closest("section, header") ?? el.parentElement;
      if (!section) continue;
      undo.push(
        scroll(
          animate(
            el,
            { clipPath: ["inset(0% 0% 0% 0% round 0px)", "inset(6% 4% 10% 4% round 28px)"], scale: [1, 0.96] },
            { ease: "linear" },
          ),
          { target: section, offset: ["start start", "end start"] },
        ),
      );
    }

    return () => {
      undo.forEach((f) => f());
      for (const el of all("[data-motion], [data-rise], [data-fill]")) {
        el.style.clipPath = "";
        el.style.transform = "";
      }
    };
  }, [pathname, projects]);

  return null;
}
