import type { MsgKey } from "./i18n";

export type GemCategory =
  | "quarantine"
  | "optics"
  | "metrology"
  | "calendars"
  | "hygiene"
  | "agriculture";

export interface Wave1Gem {
  id: string;
  category: GemCategory;
  categoryKey: MsgKey;
}

/**
 * Wave 1 Lesser-Known Signs: 6 curated entries from the existing verified
 * 515 corpus (attributed grades only, no invented claims or blocklisted staples).
 */
export const WAVE1_GEMS: Wave1Gem[] = [
  { id: "med-quarantine-plague", category: "quarantine", categoryKey: "gemQuarantine" },
  { id: "physics-shadow-lengthening", category: "optics", categoryKey: "gemOptics" },
  { id: "physics-balance-mizan", category: "metrology", categoryKey: "gemMetrology" },
  { id: "maths-moon-stages-reckoning", category: "calendars", categoryKey: "gemCalendars" },
  { id: "eco-stagnant-water", category: "hygiene", categoryKey: "gemHygiene" },
  { id: "eco-planting-tree", category: "agriculture", categoryKey: "gemAgriculture" },
];

const GEM_MAP = new Map(WAVE1_GEMS.map((g) => [g.id, g]));

export function getWave1Gem(entryId: string): Wave1Gem | undefined {
  return GEM_MAP.get(entryId);
}

export function isWave1Gem(entryId: string): boolean {
  return GEM_MAP.has(entryId);
}
