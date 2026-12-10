import type { Project } from "contractstage-off-chain";

// Photography for the project pages. The issuer publishes a name and a
// summary off-chain; from them we pick a set of images for the kind of
// building. Every image is illustrative (AI-generated), never a photograph of
// the actual site, and the pages say so.

export type Typology = "tower" | "midrise" | "classic" | "townhouses";

export type Shot = { src: string; alt: string };

const shot = (src: string, alt: string): Shot => ({ src, alt });

export function typologyOf(name = "", summary = "", id = ""): Typology {
  const text = `${name} ${summary}`.toLowerCase();
  if (/townhouse|row house|houses/.test(text)) return "townhouses";
  if (/retrofit|19[0-9]0s|heritage|loft/.test(text)) return "classic";
  if (/tower|apartments/.test(text)) return "tower";
  if (/phase|block|mid-rise/.test(text)) return "midrise";
  const n = parseInt(id.slice(0, 2) || "0", 16) || 0;
  return (["tower", "midrise", "classic", "townhouses"] as const)[n % 4]!;
}

const FINISHED: Record<Typology, { cover: Shot; gallery: Shot[] }> = {
  tower: {
    cover: shot("tower-street", "A slim residential tower of glass and pale stone above a tree-lined street"),
    gallery: [
      shot("tower-lobby", "Double-height lobby with stone floors and timber panelling"),
      shot("tower-living", "Show flat living room with floor-to-ceiling windows over the city"),
      shot("tower-rooftop", "Rooftop pool and sun deck"),
      shot("tower-kitchen", "Show flat kitchen with a stone island"),
      shot("tower-bedroom", "Show flat bedroom with a full-height window"),
    ],
  },
  midrise: {
    cover: shot("midrise-street", "A six-storey apartment block with deep balconies"),
    gallery: [
      shot("midrise-living", "Living room with a light sofa and a balcony door"),
      shot("midrise-kitchen", "Open white kitchen with a breakfast bar"),
      shot("midrise-bedroom", "Bedroom with the bed made and a tall window"),
      shot("midrise-entrance", "Front door opening onto the living room"),
    ],
  },
  classic: {
    cover: shot("loft-double-height", "Double-height loft with a floating timber stair and a wall of glass"),
    gallery: [
      shot("loft-entrance", "Entrance hall looking into the loft"),
      shot("loft-kitchen", "Open kitchen in pale marble"),
      shot("keys", "A set of keys on a table, ready for handover"),
    ],
  },
  townhouses: {
    cover: shot("townhouse-dusk", "Two-storey modern house at dusk with a garden in front"),
    gallery: [
      shot("townhouse-living", "Living and dining room opening onto the garden"),
      shot("townhouse-kitchen", "Kitchen with white units and a timber counter"),
      shot("townhouse-hall", "Entrance hall with a timber stair"),
      shot("townhouse-bedroom", "Main bedroom with a double bed"),
    ],
  },
};

const SITE: Shot[] = [
  shot("site-inspection", "Site manager and inspector checking progress on the works"),
  shot("site-team", "Inspector, developer and architect reviewing drawings on site"),
];

const STOPPED: { cover: Shot; gallery: Shot[] } = {
  cover: shot("plans-model", "A house model on top of the floor plans, never built"),
  gallery: [
    shot("site-empty", "An empty shell, works halted"),
    shot("site-workshop", "A site workbench left unattended"),
  ],
};

export type Media = {
  typology: Typology;
  cover: Shot;
  /** Finished renders of the building, or what was left of it. */
  gallery: Shot[];
  /** Photographs of the works; only for projects that are under way. */
  site: Shot[];
  /** Grey the pictures out: the project stopped. */
  muted: boolean;
};

export function mediaFor(project: Project, catalog?: { name: string; summary: string }): Media {
  const typology = typologyOf(catalog?.name, catalog?.summary, project.datum.id);
  if (project.datum.status === "Failed") return { typology, ...STOPPED, site: [], muted: true };
  const set = FINISHED[typology];
  return {
    typology,
    cover: set.cover,
    gallery: set.gallery,
    site: project.datum.status === "Building" ? SITE : [],
    muted: false,
  };
}

/** srcset for a photo kept as 800 and 1600 px WebP under /photos. */
export const srcSet = (name: string) => `/photos/${name}-800.webp 800w, /photos/${name}-1600.webp 1600w`;
