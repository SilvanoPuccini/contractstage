// The ContractStage mark: the initials C and S either side of an art deco
// skyscraper, on a ground line. The letters are Bodoni Moda Bold (SIL Open
// Font License) turned into outlines, so the mark never depends on a font
// loading. The favicon (src/app/icon.svg) is the same drawing on a dark tile.
const PARTS: { d: string; transform?: string }[] = [
    { d: "M815 -20Q592 -20 430.5 80Q269 180 182 354Q95 528 95 750Q95 973 182 1146.5Q269 1320 430.5 1420Q592 1520 815 1520Q908 1520 987.5 1488.5Q1067 1457 1130 1400L1290 1500H1324V1059H1283Q1246 1183 1181.5 1275.5Q1117 1368 1029.5 1419Q942 1470 835 1470Q724 1470 648.5 1409.5Q573 1349 528.5 1246.5Q484 1144 464.5 1015.5Q445 887 445 750Q445 614 464.5 485.5Q484 357 528.5 254Q573 151 648.5 90.5Q724 30 835 30Q934 30 1009.5 61.5Q1085 93 1141.5 149Q1198 205 1238 280Q1278 355 1304 441H1345V0H1309L1161 106Q1096 47 1009 13.5Q922 -20 815 -20Z", transform: "translate(5.439 45.688) scale(0.01558 -0.01558)" },
    { d: "M635 -29Q524 -29 440 6.5Q356 42 294 103L132 -20H96V451H136Q163 369 204.5 290.5Q246 212 304 149Q362 86 440 48.5Q518 11 621 11Q716 11 785 45Q854 79 891 140.5Q928 202 928 285Q928 366 884.5 421Q841 476 769.5 515.5Q698 555 612 590.5Q526 626 440.5 667Q355 708 283 766.5Q211 825 167.5 910.5Q124 996 124 1120Q124 1245 186 1334.5Q248 1424 350 1472Q452 1520 569 1520Q658 1520 734.5 1491.5Q811 1463 871 1408L1030 1520H1063V1069H1024Q984 1196 922.5 1287.5Q861 1379 776.5 1428.5Q692 1478 584 1478Q465 1478 401 1418Q337 1358 337 1260Q337 1187 380 1136.5Q423 1086 494 1047Q565 1008 650.5 971.5Q736 935 821 891.5Q906 848 977 787.5Q1048 727 1091 640.5Q1134 554 1134 430Q1134 290 1068 187Q1002 84 889 27.5Q776 -29 635 -29Z", transform: "translate(36.113 45.551) scale(0.01549 -0.01549)" },
    { d: "M31.55 4h.9v7.2h-.9z" },
    { d: "M30.6 11h2.8v4h-2.8z" },
    { d: "M29.4 15h5.2v4.8h-5.2z" },
    { d: "M28.2 19.6h2.05V46H28.2zM31.02 19.6h1.96V46h-1.96zM33.75 19.6h2.05V46h-2.05z" },
    { d: "M7 50.2h50v1.1H7z" },
];

export function Mark({ size = 40, className }: { size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="4 2 56 52"
      aria-hidden="true"
      focusable="false"
      fill="currentColor"
    >
      {PARTS.map((p, i) => (
        <path key={i} d={p.d} transform={p.transform} />
      ))}
    </svg>
  );
}
