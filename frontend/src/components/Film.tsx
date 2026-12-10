"use client";

import { useEffect, useRef, useState } from "react";

// A silent looping film behind the opening. Decoration only: until it can
// play, and for anyone who asked for reduced motion or is saving data, the
// poster stands in and every word on top reads the same.
export function Film({ src, poster, className }: { src: string; poster: string; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [play, setPlay] = useState(false);

  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    if (!still && !saving) setPlay(true);
  }, []);

  useEffect(() => {
    const video = ref.current;
    if (!play || !video) return;
    video.muted = true;
    void video.play().catch(() => undefined);
  }, [play]);

  if (!play) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className={className} src={poster} alt="" aria-hidden="true" />;
  }
  return (
    <video ref={ref} className={className} poster={poster} muted loop playsInline autoPlay preload="auto" aria-hidden="true">
      <source src={src} type="video/mp4" />
    </video>
  );
}
