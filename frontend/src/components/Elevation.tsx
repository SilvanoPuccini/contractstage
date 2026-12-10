import type { Project } from "contractstage-off-chain";

// A project drawn as a building in elevation. Each milestone is a floor, its
// height in proportion to the money it unlocks, from the ground up. A released
// floor is poured concrete; the next one is formwork (dashed, in plan ink);
// the rest are planned. While raising, the money collected rises from the
// ground as a fill; a failed project shows its unbuilt floors struck through.

type Props = {
  project: Project;
  width?: number;
  height?: number;
  labels?: string[];
  title?: string;
};

const COLORS = {
  poured: "#4a5257",
  pouredEdge: "#1e2326",
  plan: "#2448c8",
  planned: "#8c9290",
  raising: "#c98a00",
  failed: "#b42318",
  ground: "#1e2326",
};

export function Elevation({ project, width = 160, height = 220, labels, title }: Props) {
  const { datum } = project;
  const goal = Number(datum.goal) || 1;
  const big = labels !== undefined;
  const left = big ? 8 : 6;
  const bodyWidth = big ? width * 0.46 : width - 12;
  const top = big ? 18 : 10;
  const ground = height - (big ? 22 : 14);
  const usable = ground - top;
  const minFloor = big ? 34 : 14;
  const raw = datum.milestones.map((m) => Math.max((Number(m.amount) / goal) * usable, minFloor));
  const scale = usable / raw.reduce((a, b) => a + b, 0);
  const floors = raw.map((h) => h * scale);

  let y = ground;
  const rects = floors.map((h, i) => {
    y -= h;
    return { i, y, h };
  });

  const raisedFraction = datum.status === "Raising" ? Number(datum.raised) / goal : 0;
  const fillHeight = usable * raisedFraction;
  const describe =
    title ??
    `${datum.milestones.length} stages, ${datum.next} released, status ${datum.status.toLowerCase()}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      role="img"
      aria-label={describe}
      style={{ display: "block", maxWidth: width }}
    >
      <defs>
        <pattern id={`hatch-${datum.id}`} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="8" stroke={COLORS.failed} strokeWidth="1.5" />
        </pattern>
      </defs>

      {raisedFraction > 0 && (
        <rect x={left} y={ground - fillHeight} width={bodyWidth} height={fillHeight} fill={COLORS.raising} opacity={0.28} />
      )}

      {rects.map(({ i, y: fy, h }) => {
        const released = i < datum.next;
        const isNext = i === datum.next && datum.status === "Building";
        const failed = datum.status === "Failed" && !released;
        return (
          <g key={i}>
            <rect
              x={left}
              y={fy}
              width={bodyWidth}
              height={h}
              fill={released ? COLORS.poured : failed ? `url(#hatch-${datum.id})` : "none"}
              stroke={released ? COLORS.pouredEdge : failed ? COLORS.failed : isNext ? COLORS.plan : COLORS.planned}
              strokeWidth={isNext ? 2 : 1.5}
              strokeDasharray={released || failed ? undefined : isNext ? "6 3" : "2 3"}
            />
            {released &&
              Array.from({ length: Math.max(1, Math.floor(h / (big ? 26 : 11))) - 1 }, (_, k) => {
                const ly = fy + ((k + 1) * h) / Math.max(1, Math.floor(h / (big ? 26 : 11)));
                return <line key={`s${k}`} x1={left} x2={left + bodyWidth} y1={ly} y2={ly} stroke="#d7d9d6" strokeOpacity={0.35} strokeWidth={1} />;
              })}
            {released &&
              Array.from({ length: big ? 5 : 3 }, (_, k) => {
                const cols = big ? 5 : 3;
                const wx = left + ((k + 0.5) * bodyWidth) / cols;
                return (
                  <line key={`w${k}`} x1={wx} x2={wx} y1={fy + 3} y2={fy + h - 3} stroke="#d7d9d6" strokeOpacity={0.3} strokeWidth={big ? 6 : 3} />
                );
              })}
            {big && (
              <text
                x={left + bodyWidth + 14}
                y={fy + h / 2}
                dominantBaseline="middle"
                fontSize="13"
                fontWeight={i === datum.next ? 700 : 500}
                fill={released ? COLORS.pouredEdge : failed ? COLORS.failed : isNext ? COLORS.plan : "#4a5257"}
              >
                {i + 1}. {labels?.[i] ?? `Stage ${i + 1}`}
              </text>
            )}
          </g>
        );
      })}

      <line x1={0} y1={ground} x2={width} y2={ground} stroke={COLORS.ground} strokeWidth={2.5} />
      {big && (
        <text x={left} y={height - 4} fontSize="12" fill="#4a5257">
          ground level
        </text>
      )}
    </svg>
  );
}
