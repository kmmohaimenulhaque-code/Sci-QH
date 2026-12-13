import type { MsgKey } from "./i18n";

export type GemCategory =
  | "quarantine"
  | "optics"
  | "metrology"
  | "calendars"
  | "hygiene"
  | "agriculture"
  | "animal-behaviour"
  | "materials"
  | "lesser-embryology";

export interface LesserKnownGem {
  id: string;
  category: GemCategory;
  categoryKey: MsgKey;
}

export type Wave1Gem = LesserKnownGem;

/**
 * Explicit blocklist of famous, widely repeated concordist/apologetic staples
 * that must NEVER appear in the Lesser-Known Signs pool.
 */
export const FAMOUS_REPEAT_BLOCKLIST: readonly string[] = [
  "astro-expanding-heaven",
  "astro-heavens-earth-joined",
  "chemistry-iron-sent-down",
  "eng-iron-copper-barrier",
  "chemistry-iron-blocks-copper",
  "geo-mountains-firm",
  "physics-mountains-like-clouds",
  "chemistry-salinity-barrier",
  "geo-two-seas-barrier",
  "chemistry-two-seas-barrier-rahman",
  "chemistry-two-seas-fresh-and-salt",
  "chemistry-honey-chemistry",
  "med-honey-abdomen",
  "biology-bee-honey-nahl",
  "chemistry-water-life",
  "physics-creatures-from-water",
  "biology-embryology-stages",
  "biology-creation-in-womb",
  "biology-embryology-hajj-stages",
  "biology-embryology-ghafir-stages",
  "med-stages-in-womb",
  "neuro-forelock",
];

/**
 * Expanded Wave-2 Lesser-Known Signs pool: 24 curated entries from the
 * verified 515 corpus across 9 categories (zero extended/unvetted entries,
 * zero famous-repeat blocklist entries).
 */
export const LESSER_KNOWN_GEMS: LesserKnownGem[] = [
  // Quarantine (1)
  { id: "med-quarantine-plague", category: "quarantine", categoryKey: "gemQuarantine" },
  // Optics (3)
  { id: "physics-shadow-lengthening", category: "optics", categoryKey: "gemOptics" },
  { id: "physics-vision-returns", category: "optics", categoryKey: "gemOptics" },
  { id: "physics-darknesses-and-light", category: "optics", categoryKey: "gemOptics" },
  // Metrology (3)
  { id: "physics-balance-mizan", category: "metrology", categoryKey: "gemMetrology" },
  { id: "physics-full-measure-justice", category: "metrology", categoryKey: "gemMetrology" },
  { id: "eng-armour-coats", category: "metrology", categoryKey: "gemMetrology" },
  // Calendars (3)
  { id: "maths-moon-stages-reckoning", category: "calendars", categoryKey: "gemCalendars" },
  { id: "maths-twelve-months", category: "calendars", categoryKey: "gemCalendars" },
  { id: "maths-crescent-sighting", category: "calendars", categoryKey: "gemCalendars" },
  // Hygiene (3)
  { id: "eco-stagnant-water", category: "hygiene", categoryKey: "gemHygiene" },
  { id: "med-siwak", category: "hygiene", categoryKey: "gemHygiene" },
  { id: "med-stomach-thirds", category: "hygiene", categoryKey: "gemHygiene" },
  // Agriculture (3)
  { id: "eco-planting-tree", category: "agriculture", categoryKey: "gemAgriculture" },
  { id: "biology-winds-pollinating-hijr", category: "agriculture", categoryKey: "gemAgriculture" },
  { id: "biology-pollinated-palms", category: "agriculture", categoryKey: "gemAgriculture" },
  // Animal Behaviour (3)
  { id: "biology-birds-wings-mulk", category: "animal-behaviour", categoryKey: "gemAnimalBehaviour" },
  { id: "biology-bird-young-returned", category: "animal-behaviour", categoryKey: "gemAnimalBehaviour" },
  { id: "biology-ant-colony-burned", category: "animal-behaviour", categoryKey: "gemAnimalBehaviour" },
  // Materials (3)
  { id: "chemistry-clay-like-pottery", category: "materials", categoryKey: "gemMaterials" },
  { id: "chemistry-salt-dissolved-in-water", category: "materials", categoryKey: "gemMaterials" },
  { id: "eng-be-stones-or-iron", category: "materials", categoryKey: "gemMaterials" },
  // Lesser Embryology — hedged reflection only (2)
  { id: "biology-mixed-drop-insan", category: "lesser-embryology", categoryKey: "gemLesserEmbryology" },
  { id: "med-womb-darknesses", category: "lesser-embryology", categoryKey: "gemLesserEmbryology" },
];

/** Compatible alias for Wave 1 callers. */
export const WAVE1_GEMS: LesserKnownGem[] = LESSER_KNOWN_GEMS;

const GEM_MAP = new Map(LESSER_KNOWN_GEMS.map((g) => [g.id, g]));

export function getLesserKnownGem(entryId: string): LesserKnownGem | undefined {
  return GEM_MAP.get(entryId);
}

export function isLesserKnownGem(entryId: string): boolean {
  return GEM_MAP.has(entryId);
}

/** Compatible alias preserved from r3. */
export const getWave1Gem = getLesserKnownGem;
export const isWave1Gem = isLesserKnownGem;
