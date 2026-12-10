"use client";

import { useState } from "react";

import { errorText } from "./format";

export type ActionState =
  | { kind: "idle" }
  | { kind: "busy"; what: string }
  | { kind: "done"; what: string; txHash?: string }
  | { kind: "failed"; message: string };

/** Run one wallet action at a time and keep its outcome for display. */
export function useAction() {
  const [state, setState] = useState<ActionState>({ kind: "idle" });
  const run = async (what: string, done: string, fn: () => Promise<string | void>) => {
    setState({ kind: "busy", what });
    try {
      const txHash = (await fn()) ?? undefined;
      setState({ kind: "done", what: done, txHash });
    } catch (e) {
      setState({ kind: "failed", message: errorText(e) });
    }
  };
  return { state, run, busy: state.kind === "busy", reset: () => setState({ kind: "idle" }) };
}
