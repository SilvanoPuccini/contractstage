"use client";

import { useEffect } from "react";

/** Shown instead of a blank page when something on a page throws. */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <section style={{ padding: "8rem 0 4rem", maxWidth: "40rem" }}>
      <h1>This page stopped working.</h1>
      <p className="muted">
        Your money is safe: nothing is sent without your signature. If a page translator is on, turn it off for this
        site and try again.
      </p>
      <p className="mono notranslate" translate="no" style={{ wordBreak: "break-word" }}>
        {error.message || "Unknown error"}
      </p>
      <div className="row" style={{ gap: "1rem", marginTop: "1.5rem" }}>
        <button type="button" onClick={() => reset()}>
          Try again
        </button>
        <button type="button" onClick={() => window.location.reload()}>
          Reload the page
        </button>
      </div>
    </section>
  );
}
