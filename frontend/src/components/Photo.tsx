import type { CSSProperties } from "react";

import { type Shot, srcSet } from "@/lib/media";

type Props = {
  shot: Shot;
  /** The `sizes` attribute: how wide the picture is drawn. */
  sizes: string;
  className?: string;
  priority?: boolean;
  muted?: boolean;
  style?: CSSProperties;
  /** A scroll effect the page's motion layer applies (see Motion.tsx). */
  motion?: "reveal" | "parallax" | "shrink";
};

// A photograph from /photos at the width the layout needs. Plain <img>: the
// files are already WebP at two widths, so there is nothing to optimise.
export function Photo({ shot, sizes, className, priority, muted, style, motion }: Props) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={className}
      data-motion={motion}
      src={`/photos/${shot.src}-1600.webp`}
      srcSet={srcSet(shot.src)}
      sizes={sizes}
      alt={shot.alt}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
      style={{ ...(muted ? { filter: "grayscale(1) contrast(.92)" } : {}), ...style }}
    />
  );
}
