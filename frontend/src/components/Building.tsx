import { type ReactElement, useId } from "react";

import type { Project } from "contractstage-off-chain";

// A project drawn as an architectural elevation of its building, in the
// state the chain says it is in:
//   Raising    the empty site behind hoarding, the design drawn in line
//   Building   finished floors up to the released stages, bare concrete and a
//              crane for the stage being built, the rest still in line
//   Completed  the finished building, a few windows lit
//   Failed     the site stopped: what was built stays, no crane, fenced off
// Released money maps to floors: a stage worth 40 % of the goal builds 40 %
// of the floors.

export type Typology = "tower" | "midrise" | "classic" | "townhouses";

/** A typology from the issuer's listing, or from the id when it says nothing. */
export function typologyOf(name = "", summary = "", id = ""): Typology {
  const text = `${name} ${summary}`.toLowerCase();
  if (/townhouse|row house|houses/.test(text)) return "townhouses";
  if (/retrofit|19[0-9]0s|heritage|loft/.test(text)) return "classic";
  if (/tower|apartments/.test(text)) return "tower";
  if (/phase|block|mid-rise/.test(text)) return "midrise";
  const n = parseInt(id.slice(0, 2) || "0", 16) || 0;
  return (["tower", "midrise", "classic", "townhouses"] as const)[n % 4]!;
}

type Props = {
  project: Project;
  typology: Typology;
  /** Accessible description; a default is built from the project state. */
  title?: string;
  className?: string;
};

const W = 800;
const H = 500;
const GROUND = 456;

const C = {
  skyTop: "#b9c9d0",
  skyLow: "#e9ece8",
  city: "#cfd7d6",
  sidewalk: "#d6d3ca",
  curb: "#a9a69c",
  street: "#4b5452",
  stone: "#e7e2d7",
  stoneShade: "#d3ccbe",
  stoneDark: "#bdb4a3",
  frame: "#283234",
  bronze: "#8f6c41",
  glassTop: "#8ea5af",
  glassLow: "#41586250",
  glassSolid: "#4c626b",
  lit: "#f1d9a6",
  concrete: "#cbc7be",
  concreteDark: "#aaa59a",
  void: "#4d5557",
  scaffold: "#94876d",
  crane: "#c9a03e",
  craneLine: "#6a5626",
  ghost: "#26403b",
  hoarding: "#23403a",
  stopped: "#80857f",
  leafDark: "#3d5a4b",
  leafLight: "#5f7f69",
  trunk: "#5b4a3a",
  roof: "#3b4546",
};

type Spec = {
  width: number;
  floors: number; // above the ground floor
  floorH: number;
  groundH: number;
  bays: number;
  units?: number; // townhouses
};

const SPECS: Record<Typology, Spec> = {
  tower: { width: 270, floors: 15, floorH: 23.5, groundH: 40, bays: 6 },
  midrise: { width: 430, floors: 7, floorH: 38, groundH: 48, bays: 9 },
  classic: { width: 372, floors: 5, floorH: 46, groundH: 58, bays: 7 },
  townhouses: { width: 470, floors: 1, floorH: 64, groundH: 70, bays: 2, units: 4 },
};

function rng(seed: string) {
  let a = parseInt(seed.slice(0, 8) || "1", 16) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Level = { i: number; y: number; h: number };

export function Building({ project, typology, title, className }: Props) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const d = project.datum;
  const spec = SPECS[typology];
  const rand = rng(d.id);
  const goal = Number(d.goal) || 1;
  const done =
    d.status === "Completed"
      ? 1
      : d.milestones.slice(0, d.next).reduce((a, m) => a + Number(m.amount), 0) / goal;
  const nextShare =
    d.status === "Building" && d.milestones[d.next] ? Number(d.milestones[d.next]!.amount) / goal : 0;

  const levels: Level[] = [];
  {
    let y = GROUND;
    for (let i = 0; i <= spec.floors; i++) {
      const h = i === 0 ? spec.groundH : spec.floorH;
      y -= h;
      levels.push({ i, y, h });
    }
  }
  const total = levels.length + (typology === "townhouses" ? 1 : 0); // the roof is a level
  const roofH = 62;
  const top = levels[levels.length - 1]!.y - (typology === "classic" ? 16 : typology === "townhouses" ? roofH : 8);

  let finished = Math.floor(done * total + 1e-9);
  let structure = finished;
  if (d.status === "Building") {
    structure = Math.min(total, Math.max(finished + 1, Math.ceil((done + nextShare) * total - 1e-9)));
  } else if (d.status === "Failed" && d.raised >= d.goal) {
    // The stage that was never finished: half of its floors stand in concrete.
    const stalled = d.milestones[d.next] ? Number(d.milestones[d.next]!.amount) / goal : 0;
    structure = Math.min(total, finished + Math.max(1, Math.round(stalled * total * 0.5)));
  }
  if (d.status === "Completed") finished = structure = total;

  const left = (W - spec.width) / 2;
  const right = left + spec.width;
  const site = d.status !== "Completed";
  const built = structure > 0;
  const crane = d.status === "Building";

  const describe =
    title ??
    {
      Raising: "The empty site behind hoarding, with the planned building drawn in outline.",
      Building: `Under construction: ${finished} of ${total} levels finished, ${structure - finished} in structure, a crane on site.`,
      Completed: "The finished building.",
      Failed: "A stopped construction site, fenced off.",
    }[d.status];

  const ids = {
    sky: `sky${uid}`,
    glass: `glass${uid}`,
    sheen: `sheen${uid}`,
    clip: `clip${uid}`,
  };

  // ------------------------------------------------------------- background
  // Two layers of distant city, the far one paler.
  const city: ReactElement[] = [];
  [
    { fill: "#d9dfdd", min: 90, spread: 150, key: "far" },
    { fill: C.city, min: 30, spread: 100, key: "near" },
  ].forEach((layer) => {
    let x = -10;
    let k = 0;
    while (x < W) {
      const w = 30 + rand() * 64;
      const h = layer.min + rand() * layer.spread;
      city.push(<rect key={`${layer.key}${k++}`} x={x} y={GROUND - h} width={w} height={h} fill={layer.fill} />);
      x += w + rand() * 8;
    }
  });

  // ------------------------------------------------------------- facade
  const bayW = spec.width / spec.bays;

  function glass(x: number, y: number, w: number, h: number, key: string, lit = false) {
    return <rect key={key} x={x} y={y} width={w} height={h} fill={lit ? C.lit : `url(#${ids.glass})`} />;
  }

  function finishedLevel(l: Level): ReactElement {
    const { i, y, h } = l;
    const parts: ReactElement[] = [];
    const litChance = d.status === "Completed" ? 0.28 : 0.08;

    if (typology === "tower") {
      if (i === 0) {
        parts.push(<rect key="b" x={left} y={y} width={spec.width} height={h} fill={C.frame} />);
        for (let b = 0; b < spec.bays; b++) {
          parts.push(glass(left + b * bayW + 3, y + 6, bayW - 6, h - 6, `g${b}`, rand() < 0.5));
        }
        parts.push(<rect key="c" x={left + bayW * 2 - 6} y={y + 2} width={bayW * 2 + 12} height={5} fill={C.bronze} />);
      } else {
        const band = Math.max(3, h * 0.16);
        parts.push(<rect key="s" x={left} y={y} width={spec.width} height={band} fill={C.stone} />);
        for (let b = 0; b < spec.bays; b++) {
          parts.push(glass(left + b * bayW + 1, y + band, bayW - 2, h - band, `g${b}`, rand() < litChance));
          parts.push(<line key={`m${b}`} x1={left + b * bayW} x2={left + b * bayW} y1={y + band} y2={y + h} stroke={C.frame} strokeWidth={1.5} />);
        }
        // Balconies with glass railings on the central bays.
        parts.push(
          <rect key="r" x={left + bayW - 4} y={y + h - h * 0.42} width={bayW * (spec.bays - 2) + 8} height={h * 0.42} fill="#ffffff" opacity={0.22} />,
          <line key="rt" x1={left + bayW - 4} x2={left + bayW * (spec.bays - 1) + 4} y1={y + h - h * 0.42} y2={y + h - h * 0.42} stroke="#ffffff" strokeOpacity={0.7} strokeWidth={1} />,
        );
        // Stone piers at the corners.
        parts.push(
          <rect key="pl" x={left} y={y} width={9} height={h} fill={C.stoneShade} />,
          <rect key="pr" x={right - 9} y={y} width={9} height={h} fill={C.stoneShade} />,
        );
      }
    }

    if (typology === "midrise") {
      parts.push(<rect key="b" x={left} y={y} width={spec.width} height={h} fill={i === 0 ? C.frame : C.stone} />);
      for (let b = 0; b < spec.bays; b++) {
        if (i === 0) {
          parts.push(glass(left + b * bayW + 3, y + 10, bayW - 6, h - 10, `g${b}`, rand() < 0.45));
        } else {
          const ww = bayW * 0.56;
          const wh = h * 0.6;
          const wx = left + b * bayW + (bayW - ww) / 2;
          const wy = y + h * 0.2;
          parts.push(
            glass(wx, wy, ww, wh, `g${b}`, rand() < litChance),
            <rect key={`f${b}`} x={wx} y={wy} width={ww} height={wh} fill="none" stroke={C.bronze} strokeWidth={1.4} />,
            <rect key={`s${b}`} x={wx - 2} y={wy + wh} width={ww + 4} height={2.5} fill={C.stoneDark} />,
          );
        }
      }
      if (i === 0) parts.push(<rect key="a" x={left} y={y} width={spec.width} height={7} fill={C.bronze} />);
      else parts.push(<line key="l" x1={left} x2={right} y1={y} y2={y} stroke={C.stoneShade} strokeWidth={1.5} />);
    }

    if (typology === "classic") {
      parts.push(<rect key="b" x={left} y={y} width={spec.width} height={h} fill={i === 0 ? C.stoneShade : C.stone} />);
      if (i === 0) {
        for (let r = 1; r < 5; r++) {
          parts.push(<line key={`r${r}`} x1={left} x2={right} y1={y + (h * r) / 5} y2={y + (h * r) / 5} stroke={C.stoneDark} strokeWidth={1} />);
        }
      }
      for (let b = 0; b < spec.bays; b++) {
        const ww = bayW * (i === 0 ? 0.6 : 0.44);
        const wh = h * (i === 0 ? 0.7 : 0.62);
        const wx = left + b * bayW + (bayW - ww) / 2;
        const wy = y + h - wh - (i === 0 ? 0 : h * 0.14);
        if (i === 0) {
          const arch = `M${wx},${wy + wh} V${wy + ww / 2} A${ww / 2},${ww / 2} 0 0 1 ${wx + ww},${wy + ww / 2} V${wy + wh} Z`;
          parts.push(<path key={`a${b}`} d={arch} fill={rand() < 0.4 ? C.lit : C.glassSolid} stroke={C.stoneDark} strokeWidth={2} />);
        } else {
          parts.push(
            <rect key={`h${b}`} x={wx - 3} y={wy - 6} width={ww + 6} height={4} fill={C.stoneDark} />,
            glass(wx, wy, ww, wh, `g${b}`, rand() < litChance),
            <line key={`t${b}`} x1={wx} x2={wx + ww} y1={wy + wh * 0.33} y2={wy + wh * 0.33} stroke="#f4f1ea" strokeWidth={1.2} />,
            <line key={`v${b}`} x1={wx + ww / 2} x2={wx + ww / 2} y1={wy} y2={wy + wh} stroke="#f4f1ea" strokeWidth={1.2} />,
          );
        }
        if (i > 0 && b > 0 && b % 2 === 1) {
          parts.push(<rect key={`p${b}`} x={left + b * bayW - 3} y={y} width={6} height={h} fill={C.stoneShade} />);
        }
      }
      if (i > 0) parts.push(<rect key="c" x={left - 3} y={y + h - 4} width={spec.width + 6} height={4} fill={C.stoneShade} />);
    }

    if (typology === "townhouses") {
      const units = spec.units!;
      const uw = spec.width / units;
      const tones = ["#b98068", "#cbbca5", "#8f9b93", "#b9a58a"];
      for (let u = 0; u < units; u++) {
        const ux = left + u * uw;
        parts.push(<rect key={`u${u}`} x={ux} y={y} width={uw} height={h} fill={tones[u % tones.length]} />);
        if (i === 0) {
          const door = { w: uw * 0.2, h: h * 0.68 };
          parts.push(
            <rect key={`d${u}`} x={ux + uw * 0.14} y={y + h - door.h} width={door.w} height={door.h} fill={C.hoarding} />,
            <rect key={`dc${u}`} x={ux + uw * 0.1} y={y + h - door.h - 5} width={door.w + uw * 0.08} height={4} fill={C.frame} />,
            glass(ux + uw * 0.46, y + h * 0.22, uw * 0.42, h * 0.56, `w${u}`, rand() < litChance + 0.1),
            <rect key={`wf${u}`} x={ux + uw * 0.46} y={y + h * 0.22} width={uw * 0.42} height={h * 0.56} fill="none" stroke={C.frame} strokeWidth={1.4} />,
          );
        } else {
          for (let b = 0; b < 2; b++) {
            const wx = ux + uw * (0.14 + b * 0.42);
            parts.push(
              glass(wx, y + h * 0.2, uw * 0.3, h * 0.58, `w${u}${b}`, rand() < litChance),
              <rect key={`wf${u}${b}`} x={wx} y={y + h * 0.2} width={uw * 0.3} height={h * 0.58} fill="none" stroke={C.frame} strokeWidth={1.4} />,
            );
          }
        }
        parts.push(<line key={`pw${u}`} x1={ux} x2={ux} y1={y} y2={y + h} stroke={C.frame} strokeOpacity={0.5} strokeWidth={1.5} />);
      }
      parts.push(<rect key="band" x={left} y={y} width={spec.width} height={3} fill={C.stoneShade} />);
    }

    return <g key={`f${i}`}>{parts}</g>;
  }

  function structureLevel(l: Level): ReactElement {
    const { i, y, h } = l;
    const parts: ReactElement[] = [
      <rect key="v" x={left + 4} y={y} width={spec.width - 8} height={h} fill={C.void} opacity={0.82} />,
      <rect key="s" x={left} y={y} width={spec.width} height={Math.max(4, h * 0.14)} fill={C.concrete} />,
    ];
    const cols = typology === "townhouses" ? spec.units! * 2 : spec.bays;
    const step = spec.width / cols;
    for (let c = 0; c <= cols; c++) {
      parts.push(<rect key={`c${c}`} x={Math.min(right - 6, left + c * step - 3)} y={y} width={6} height={h} fill={C.concreteDark} />);
    }
    return <g key={`s${i}`}>{parts}</g>;
  }

  function ghostLevel(l: Level): ReactElement {
    const { i, y, h } = l;
    const parts: ReactElement[] = [
      <g key="r" opacity={0.2}>
        {finishedLevel(l)}
      </g>,
      <rect key="o" x={left} y={y} width={spec.width} height={h} fill="none" stroke={C.ghost} strokeOpacity={0.45} strokeWidth={1} strokeDasharray="5 4" />,
    ];
    const cols = typology === "townhouses" ? spec.units! * 2 : spec.bays;
    const step = spec.width / cols;
    for (let c = 1; c < cols; c++) {
      parts.push(
        <line key={`g${c}`} x1={left + c * step} x2={left + c * step} y1={y + 3} y2={y + h - 3} stroke={C.ghost} strokeOpacity={0.2} strokeWidth={1} strokeDasharray="2 4" />,
      );
    }
    return <g key={`o${i}`}>{parts}</g>;
  }

  const body: ReactElement[] = [];
  levels.forEach((l) => {
    if (l.i < finished) body.push(finishedLevel(l));
    else if (l.i < structure) body.push(structureLevel(l));
    else body.push(ghostLevel(l));
  });

  // Crown: parapet, cornice or roofs, in the state of the top level.
  const topY = levels[levels.length - 1]!.y;
  const crownState = finished >= total ? "done" : structure >= total ? "structure" : "ghost";
  const crown: ReactElement[] = [];
  if (typology === "townhouses") {
    const uw = spec.width / spec.units!;
    for (let u = 0; u < spec.units!; u++) {
      const ux = left + u * uw;
      const path = `M${ux - 2},${topY} L${ux + uw / 2},${topY - roofH} L${ux + uw + 2},${topY} Z`;
      crown.push(
        crownState === "done" ? (
          <path key={`r${u}`} d={path} fill={C.roof} />
        ) : crownState === "structure" ? (
          <path key={`r${u}`} d={path} fill="none" stroke={C.trunk} strokeWidth={2} />
        ) : (
          <path key={`r${u}`} d={path} fill="none" stroke={C.ghost} strokeOpacity={0.42} strokeDasharray="5 4" />
        ),
      );
    }
  } else if (crownState === "done") {
    if (typology === "classic") {
      crown.push(
        <rect key="c1" x={left - 8} y={topY - 12} width={spec.width + 16} height={8} fill={C.stoneShade} />,
        <rect key="c2" x={left - 4} y={topY - 16} width={spec.width + 8} height={4} fill={C.stone} />,
        <rect key="c3" x={left - 4} y={topY - 4} width={spec.width + 8} height={4} fill={C.stoneDark} />,
      );
    } else {
      crown.push(
        <rect key="p" x={left - 2} y={topY - 8} width={spec.width + 4} height={8} fill={typology === "tower" ? C.frame : C.stoneShade} />,
      );
      if (typology === "tower") {
        crown.push(<rect key="m" x={left + spec.width * 0.3} y={topY - 22} width={spec.width * 0.4} height={14} fill={C.stoneShade} />);
      }
    }
  }

  // Scaffolding over the levels in structure.
  const scaffold: ReactElement[] = [];
  if (structure > finished && d.status === "Building") {
    const from = levels[Math.min(finished, levels.length - 1)]!;
    const lastIdx = Math.min(structure, levels.length) - 1;
    const to = levels[Math.max(lastIdx, finished)]!;
    const y0 = to.y - 6;
    const y1 = from.y + from.h;
    for (let x = left - 6; x <= right + 6; x += 22) {
      scaffold.push(<line key={`sv${x}`} x1={x} x2={x} y1={y0} y2={y1} stroke={C.scaffold} strokeWidth={1.2} />);
    }
    for (let y = y1; y >= y0; y -= 14) {
      scaffold.push(<line key={`sh${y}`} x1={left - 6} x2={right + 6} y1={y} y2={y} stroke={C.scaffold} strokeWidth={1} />);
    }
    scaffold.push(
      <rect key="net" x={left - 6} y={y0} width={spec.width + 12} height={y1 - y0} fill="#7f9a8c" opacity={0.18} />,
    );
  }

  // Tower crane beside the building.
  const craneEls: ReactElement[] = [];
  if (crane) {
    const mx = right + 34;
    const mTop = Math.max(36, top - 46);
    const jibL = left + 20;
    const jibR = mx + 46;
    for (let y = GROUND; y > mTop + 10; y -= 14) {
      craneEls.push(
        <line key={`z${y}`} x1={mx - 5} y1={y} x2={mx + 5} y2={y - 14} stroke={C.craneLine} strokeWidth={0.9} />,
      );
    }
    const hookX = left + spec.width * 0.45;
    const workY = levels[Math.min(structure, levels.length) - 1]?.y ?? GROUND;
    craneEls.push(
      <rect key="m1" x={mx - 6} y={mTop} width={2.5} height={GROUND - mTop} fill={C.crane} />,
      <rect key="m2" x={mx + 3.5} y={mTop} width={2.5} height={GROUND - mTop} fill={C.crane} />,
      <rect key="cab" x={mx - 9} y={mTop - 4} width={18} height={12} fill={C.crane} stroke={C.craneLine} strokeWidth={1} />,
      <rect key="jib" x={jibL} y={mTop - 12} width={jibR - jibL} height={6} fill={C.crane} />,
      <line key="jl" x1={jibL} y1={mTop - 9} x2={jibR} y2={mTop - 9} stroke={C.craneLine} strokeWidth={0.8} />,
      <polygon key="apex" points={`${mx - 4},${mTop - 12} ${mx},${mTop - 34} ${mx + 4},${mTop - 12}`} fill={C.crane} />,
      <line key="t1" x1={mx} y1={mTop - 34} x2={jibL + 30} y2={mTop - 12} stroke={C.craneLine} strokeWidth={0.9} />,
      <line key="t2" x1={mx} y1={mTop - 34} x2={jibR - 6} y2={mTop - 12} stroke={C.craneLine} strokeWidth={0.9} />,
      <rect key="cw" x={jibR - 22} y={mTop - 6} width={18} height={12} fill={C.concreteDark} />,
      <rect key="tr" x={hookX - 5} y={mTop - 6} width={10} height={5} fill={C.craneLine} />,
      <line key="h" x1={hookX} y1={mTop - 1} x2={hookX} y2={workY - 26} stroke={C.craneLine} strokeWidth={0.8} />,
      <rect key="load" x={hookX - 14} y={workY - 26} width={28} height={6} fill={C.concreteDark} />,
    );
  }

  // Hoarding along the site.
  const hoarding: ReactElement[] = [];
  if (site) {
    const color = d.status === "Failed" ? C.stopped : C.hoarding;
    hoarding.push(
      <rect key="h" x={left - 38} y={GROUND - 22} width={spec.width + 76} height={22} fill={color} />,
      <rect key="hb" x={left - 38} y={GROUND - 22} width={spec.width + 76} height={2.5} fill={C.bronze} />,
    );
    for (let x = left - 38 + 46; x < right + 38; x += 46) {
      hoarding.push(<line key={`hp${x}`} x1={x} x2={x} y1={GROUND - 19} y2={GROUND} stroke="#000" strokeOpacity={0.14} strokeWidth={1} />);
    }
    if (d.status === "Failed") {
      for (let x = left - 30; x < right + 30; x += 18) {
        hoarding.push(
          <line key={`x${x}`} x1={x} y1={GROUND - 4} x2={x + 10} y2={GROUND - 14} stroke="#d9d4c8" strokeOpacity={0.35} strokeWidth={3} />,
        );
      }
    }
  }

  // Trees: behind the hoarding at the sides, in front once delivered.
  const trees: ReactElement[] = [];
  const spots =
    d.status === "Completed"
      ? [left - 58, left - 20, right + 22, right + 62, left + spec.width * 0.18, left + spec.width * 0.82]
      : [left - 64, right + 66, 40, W - 40];
  spots.forEach((x, k) => {
    const s = 0.8 + rand() * 0.5;
    const r = 18 * s;
    const ty = GROUND - 26 * s;
    trees.push(
      <g key={`t${k}`}>
        <rect x={x - 2} y={ty} width={4} height={GROUND - ty} fill={C.trunk} />
        <circle cx={x} cy={ty - r * 0.6} r={r} fill={C.leafDark} />
        <circle cx={x - r * 0.55} cy={ty - r * 0.2} r={r * 0.72} fill={C.leafLight} />
        <circle cx={x + r * 0.5} cy={ty - r * 0.05} r={r * 0.66} fill={C.leafDark} opacity={0.9} />
      </g>,
    );
  });

  const buildingTop = built || d.status === "Completed" ? (levels[Math.max(0, structure - 1)]?.y ?? GROUND) : GROUND;

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMax slice"
      role="img"
      aria-label={describe}
      className={className}
      style={{ display: "block", width: "100%", height: "100%" }}
    >
      <defs>
        <linearGradient id={ids.sky} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={C.skyTop} />
          <stop offset="1" stopColor={C.skyLow} />
        </linearGradient>
        <linearGradient id={ids.glass} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={C.glassTop} />
          <stop offset="1" stopColor={C.glassSolid} />
        </linearGradient>
        <linearGradient id={ids.sheen} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0.35" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.16" />
          <stop offset="0.62" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={`sun${uid}`} cx="0.18" cy="0.12" r="0.6">
          <stop offset="0" stopColor="#fbf3e2" stopOpacity="0.85" />
          <stop offset="1" stopColor="#fbf3e2" stopOpacity="0" />
        </radialGradient>
        <clipPath id={ids.clip}>
          <rect x={left} y={buildingTop} width={spec.width} height={GROUND - buildingTop} />
        </clipPath>
      </defs>

      <rect width={W} height={H} fill={`url(#${ids.sky})`} />
      <rect width={W} height={H} fill={`url(#sun${uid})`} />
      <g opacity={0.75}>{city}</g>

      {/* Sun shadow cast to the right. */}
      {built && (
        <polygon
          points={`${right},${GROUND} ${right + 60},${GROUND + 12} ${left + 60},${GROUND + 12} ${left},${GROUND}`}
          fill="#000"
          opacity={0.12}
        />
      )}

      {craneEls}
      <g>{body}</g>
      <g>{crown}</g>
      {finished > 0 && (
        <rect
          x={left}
          y={buildingTop}
          width={spec.width}
          height={GROUND - buildingTop}
          fill={`url(#${ids.sheen})`}
          clipPath={`url(#${ids.clip})`}
        />
      )}
      {scaffold}

      <rect x={0} y={GROUND} width={W} height={12} fill={C.sidewalk} />
      <rect x={0} y={GROUND + 12} width={W} height={2} fill={C.curb} />
      <rect x={0} y={GROUND + 14} width={W} height={H - GROUND - 14} fill={C.street} />
      {Array.from({ length: 12 }, (_, k) => (
        <rect key={`lane${k}`} x={k * 72 + 10} y={GROUND + 28} width={36} height={2} fill="#c9c6bb" opacity={0.45} />
      ))}

      {trees}
      {hoarding}
    </svg>
  );
}
