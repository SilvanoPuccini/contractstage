"use client";

import { useId, useState } from "react";

import { milestoneFee, type Project, refundAmount } from "contractstage-off-chain";

import { amount } from "@/lib/format";

import styles from "./simulator.module.css";

type Option = { project: Project; title: string; stages: string[] };

const PRESETS = [500, 1_000, 5_000, 10_000];

// Investment simulator on a real project's terms, read from its datum: what
// an amount buys, what part of each stage it pays for, and what would come
// back if the site stopped before each stage. It uses the same rounding as
// the validator (refunds and fees round down), so the figures are the ones
// the chain would produce for a fully raised project.
export function Simulator({ options }: { options: Option[] }) {
  const ids = useId();
  const [pick, setPick] = useState(0);
  const [typed, setTyped] = useState("1000");
  const option = options[Math.min(pick, options.length - 1)];
  if (!option) return null;

  const d = option.project.datum;
  const goal = d.goal > 0n ? d.goal : 1n;
  const whole = /^\d{1,15}$/.test(typed.trim()) ? BigInt(typed.trim()) : 0n;
  const units = whole > goal ? goal : whole;
  const partPct = (Number(units) / Number(goal)) * 100;
  const room = d.status === "Raising" ? d.goal - d.raised : null;

  let before = goal;
  const rows = d.milestones.map((m, i) => {
    const back = units > 0n ? refundAmount(units, before, goal) : 0n;
    before -= m.amount;
    return {
      name: option.stages[i] ?? `Stage ${i + 1}`,
      released: m.amount,
      yours: (units * m.amount) / goal,
      fee: milestoneFee(m.amount, d.feeBps),
      back,
    };
  });

  return (
    <div className={styles.sim}>
      <div className={styles.inputs}>
        <label htmlFor={`${ids}-p`}>Project</label>
        <select id={`${ids}-p`} value={pick} onChange={(e) => setPick(Number(e.target.value))}>
          {options.map((o, i) => (
            <option key={o.project.datum.id} value={i}>
              {o.title}
            </option>
          ))}
        </select>

        <label htmlFor={`${ids}-a`}>You invest, tUSD</label>
        <input
          id={`${ids}-a`}
          inputMode="numeric"
          value={typed}
          onChange={(e) => setTyped(e.target.value.replace(/[^\d]/g, ""))}
          className="num"
        />
        <div className={styles.presets} role="group" aria-label="Common amounts">
          {PRESETS.filter((v) => BigInt(v) <= goal).map((v) => (
            <button
              key={v}
              type="button"
              className="secondary"
              aria-pressed={whole === BigInt(v)}
              onClick={() => setTyped(String(v))}
            >
              {amount(v)}
            </button>
          ))}
        </div>
        {whole > goal && <p className={styles.note}>Capped at the goal, {amount(goal)} tUSD.</p>}
        {room !== null && units > room && (
          <p className={styles.note}>Only {amount(room)} tUSD of this raise is still open.</p>
        )}
      </div>

      {/* Figures are marked translate="no": a page translator would otherwise
          replace them with copies that no longer update as the amount changes. */}
      <div className={styles.outputs} aria-live="polite">
        <dl className={styles.figures}>
          <div>
            <dt>Shares you receive</dt>
            <dd className="num" translate="no">{amount(units)}</dd>
          </div>
          <div>
            <dt>Your part of the project</dt>
            <dd className="num" translate="no">{partPct < 0.01 && units > 0n ? "<0.01" : partPct.toFixed(2)}%</dd>
          </div>
          <div>
            <dt>Platform fee per stage</dt>
            <dd className="num" translate="no">{(d.feeBps / 100).toFixed(d.feeBps % 100 === 0 ? 0 : 2)}%</dd>
          </div>
        </dl>
        <table className={styles.table}>
          <caption>
            Stage by stage, for a fully raised project. The fee comes out of the developer&apos;s payment, not your
            share.
          </caption>
          <thead>
            <tr>
              <th scope="col">Stage</th>
              <th scope="col">Paid to the site</th>
              <th scope="col">Your part</th>
              <th scope="col">Stops before it: you get back</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <th scope="row">
                  <span className={styles.index}>{String(i + 1).padStart(2, "0")}</span> {r.name}
                </th>
                <td className="num" translate="no">{amount(r.released)}</td>
                <td className="num" translate="no">{amount(r.yours)}</td>
                <td className="num" translate="no">{amount(r.back)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
