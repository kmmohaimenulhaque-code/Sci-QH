// Shared data contracts for Sci-QH. Data files in src/data conform to these.

export type Strength = "direct-mention" | "clear-allusion" | "reflection";

export interface Topic {
  id: string;
  name: string;
}

export interface Subcategory {
  id: string;
  name: string;
  topics: Topic[];
}

export interface Science {
  id: string;
  name: string;
  icon: string; // key into the icon set in components/icons.tsx
  subcategories: Subcategory[];
}

export interface Taxonomy {
  version: number;
  sciences: Science[];
}

export interface AyahRef {
  surah: number; // 1-114
  ayahFrom: number;
  ayahTo: number; // >= ayahFrom; equal for a single ayah
  surahName: string; // transliterated name, e.g. "Al-Mu'minun"
  // NOTE: no Arabic/translation text is ever bundled. Text is hydrated at
  // runtime from the device's own Quran Foundation Content Sync cache.
}

export interface HadithRef {
  book: string; // canonical: "Sahih al-Bukhari" | "Sahih Muslim" | "Sunan Abi Dawud" | "Jami` at-Tirmidhi" | "Sunan an-Nasa'i" | "Sunan Ibn Majah"
  number: string; // sunnah.com-aligned reference, may be lettered e.g. "2643a"
  datasetEdition: string; // fawazahmed0 edition key, e.g. "eng-bukhari"
  datasetNumber: number; // lookup key in that edition
  grade: string; // e.g. "Sahih"
  sourceUrl?: string; // sunnah.com canonical link
  gradedBy: string; // scholar/publisher attribution for the grade
}

export interface Entry {
  id: string; // stable kebab id, unique
  type: "ayah" | "hadith";
  topicPath: [string, string, string]; // [scienceId, subcategoryId, topicId]
  title: string; // short lesson title
  strength: Strength;
  explanation: string; // 2-4 plain-language sentences, no concordist overclaim
  scienceCitations: string[]; // plain-text citations for the science claims
  classicalNote?: string; // tafsir/commentary grounding, with source named
  relatedIds: string[];
  ayah?: AyahRef; // present iff type === "ayah"
  hadith?: {
    references: HadithRef[]; // parallel reports deduped into one card
    arabic?: string; // public-domain (Unlicense) text from fawazahmed0
    english?: string; // public-domain (Unlicense) text from fawazahmed0
  };
  reviewerStatus: "verified" | "pending";
  /** Provenance tier. Absent = curated 515. Corpus items are labelled
   *  honestly: qaf-verified = classical passage found (NOT human review). */
  tier?: "curated" | "qaf-verified" | "qaf-sampled" | "auto-classified";
  canonicalId?: string; // corpus dedupe id across science packs
  sourceUrl?: string; // quran.com / sunnah.com source hyperlink
}

export interface EntriesFile {
  version: number;
  entries: Entry[];
}

// .qscience package format (adapted from BIZSIM.tm, MIT). Exports contain
// ONLY curation metadata, explanations, surah:ayah pointers and
// public-domain hadith payloads. Never Quran Foundation text.
export interface QSciencePackage {
  format: "qscience";
  formatVersion: 1;
  exportedAt: string; // ISO timestamp
  scope: "card" | "topic" | "subcategory" | "science" | "collection";
  scopeLabel: string;
  entries: Entry[];
  checksum: string; // sha-256 hex of canonical JSON of entries
}
