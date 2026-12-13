// .qscience package build / validate / preview / merge.
// Pure, unit-testable functions. Exports contain ONLY curation metadata,
// explanations, surah:ayah pointers and public-domain hadith payloads.
// Any entry smuggling Quran text is rejected on import and stripped on export.
import type { Entry, HadithRef, QSciencePackage, Strength } from "./types";

export type PackageScope = QSciencePackage["scope"];

const STRENGTHS: Strength[] = ["direct-mention", "clear-allusion", "reflection"];
const SCOPES: PackageScope[] = ["card", "topic", "subcategory", "science", "collection"];

// Field names that would carry Quran Foundation text. Hadith arabic/english
// (public domain) live under entry.hadith and are allowed; anything Quranic
// at entry level or inside entry.ayah is not.
const FORBIDDEN_KEYS = new Set([
  "rawqurantext", "qurantext", "quran", "ayahtext", "versetext", "verse",
  "arabictext", "uthmani", "textuthmani", "translation", "translations",
  "tafsirtext", "sahihinternational",
]);
const AYAH_ALLOWED = new Set(["surah", "ayahfrom", "ayahto", "surahname"]);

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function isStr(v: unknown): v is string { return typeof v === "string"; }
function isNum(v: unknown): v is number { return typeof v === "number" && Number.isFinite(v); }

/** Deterministic JSON: object keys sorted recursively. */
export function canonicalJSON(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonicalJSON).join(",")}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJSON(obj[k])}`).join(",")}}`;
}

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function checksumEntries(entries: Entry[]): Promise<string> {
  return sha256Hex(canonicalJSON(entries));
}

/** Deep-copy an entry keeping only contract fields (drops anything else). */
export function stripEntry(entry: Entry): Entry {
  const out: Entry = {
    id: entry.id,
    type: entry.type,
    topicPath: [...entry.topicPath] as Entry["topicPath"],
    title: entry.title,
    strength: entry.strength,
    explanation: entry.explanation,
    scienceCitations: [...entry.scienceCitations],
    relatedIds: [...entry.relatedIds],
    reviewerStatus: entry.reviewerStatus,
  };
  if (entry.classicalNote !== undefined) out.classicalNote = entry.classicalNote;
  if (entry.type === "ayah" && entry.ayah) {
    out.ayah = {
      surah: entry.ayah.surah,
      ayahFrom: entry.ayah.ayahFrom,
      ayahTo: entry.ayah.ayahTo,
      surahName: entry.ayah.surahName,
    };
  }
  if (entry.type === "hadith" && entry.hadith) {
    out.hadith = {
      references: entry.hadith.references.map((r) => ({ ...r })),
      ...(entry.hadith.arabic !== undefined ? { arabic: entry.hadith.arabic } : {}),
      ...(entry.hadith.english !== undefined ? { english: entry.hadith.english } : {}),
    };
  }
  return out;
}

export async function buildPackage(
  entries: Entry[],
  scope: PackageScope,
  scopeLabel: string,
  exportedAt: string = new Date().toISOString(),
): Promise<QSciencePackage> {
  const clean = entries.map(stripEntry);
  return {
    format: "qscience",
    formatVersion: 1,
    exportedAt,
    scope,
    scopeLabel,
    entries: clean,
    checksum: await checksumEntries(clean),
  };
}

export function serializePackage(pkg: QSciencePackage): string {
  return JSON.stringify(pkg, null, 2);
}

export interface ValidationResult {
  ok: boolean;
  pkg?: QSciencePackage;
  errors: string[];
}

function sanitizeHadithRef(raw: unknown, path: string, errors: string[]): HadithRef | null {
  if (!isObj(raw)) { errors.push(`${path}: reference must be an object`); return null; }
  const { book, number, datasetEdition, datasetNumber, grade, gradedBy } = raw;
  if (!isStr(book) || !book) errors.push(`${path}.book: required string`);
  if (!isStr(number) || !number) errors.push(`${path}.number: required string`);
  if (!isStr(datasetEdition) || !datasetEdition) errors.push(`${path}.datasetEdition: required string`);
  if (!isNum(datasetNumber)) errors.push(`${path}.datasetNumber: required number`);
  if (!isStr(grade) || !grade) errors.push(`${path}.grade: required string`);
  if (!isStr(gradedBy) || !gradedBy) errors.push(`${path}.gradedBy: required string`);
  if (errors.length) return null;
  return {
    book: book as string, number: number as string,
    datasetEdition: datasetEdition as string, datasetNumber: datasetNumber as number,
    grade: grade as string, gradedBy: gradedBy as string,
  };
}

/** Validate + sanitise one raw entry. Returns null (and pushes errors) if bad. */
export function sanitizeEntry(raw: unknown, path = "entry"): { entry: Entry | null; errors: string[] } {
  const errors: string[] = [];
  if (!isObj(raw)) return { entry: null, errors: [`${path}: must be an object`] };

  // Compliance guard: reject smuggled Quran text anywhere it does not belong.
  for (const key of Object.keys(raw)) {
    if (FORBIDDEN_KEYS.has(key.toLowerCase())) {
      errors.push(`${path}.${key}: Quran text must never be bundled; it hydrates locally via Content Sync`);
    }
  }
  if (isObj(raw.ayah)) {
    for (const key of Object.keys(raw.ayah)) {
      if (!AYAH_ALLOWED.has(key.toLowerCase())) {
        errors.push(`${path}.ayah.${key}: only surah/ayah pointers may be exported, never Quran text`);
      }
    }
  }
  if (raw.type === "ayah" && isObj(raw.hadith)) errors.push(`${path}: ayah entry must not carry a hadith payload`);
  if (raw.type === "hadith" && raw.ayah !== undefined) errors.push(`${path}: hadith entry must not carry an ayah pointer`);

  const id = raw.id;
  if (!isStr(id) || !/^[a-z0-9][a-z0-9-_]*$/i.test(id)) errors.push(`${path}.id: required kebab id`);
  if (raw.type !== "ayah" && raw.type !== "hadith") errors.push(`${path}.type: must be "ayah" or "hadith"`);
  const tp = raw.topicPath;
  if (!Array.isArray(tp) || tp.length !== 3 || !tp.every((x) => isStr(x) && x.length > 0)) {
    errors.push(`${path}.topicPath: must be [scienceId, subcategoryId, topicId]`);
  }
  if (!isStr(raw.title) || !raw.title.trim()) errors.push(`${path}.title: required`);
  if (!STRENGTHS.includes(raw.strength as Strength)) errors.push(`${path}.strength: invalid`);
  if (!isStr(raw.explanation) || !raw.explanation.trim()) errors.push(`${path}.explanation: required`);
  if (!Array.isArray(raw.scienceCitations) || !raw.scienceCitations.every(isStr)) {
    errors.push(`${path}.scienceCitations: must be string[]`);
  }
  if (raw.classicalNote !== undefined && !isStr(raw.classicalNote)) errors.push(`${path}.classicalNote: must be string`);
  if (!Array.isArray(raw.relatedIds) || !raw.relatedIds.every(isStr)) errors.push(`${path}.relatedIds: must be string[]`);
  if (raw.reviewerStatus !== "verified" && raw.reviewerStatus !== "pending") {
    errors.push(`${path}.reviewerStatus: must be "verified" or "pending"`);
  }
  if (errors.length) return { entry: null, errors };

  const entry: Entry = {
    id: id as string,
    type: raw.type as Entry["type"],
    topicPath: [...(tp as string[])] as Entry["topicPath"],
    title: (raw.title as string).trim(),
    strength: raw.strength as Strength,
    explanation: raw.explanation as string,
    scienceCitations: [...(raw.scienceCitations as string[])],
    relatedIds: [...(raw.relatedIds as string[])],
    reviewerStatus: raw.reviewerStatus as Entry["reviewerStatus"],
  };
  if (isStr(raw.classicalNote)) entry.classicalNote = raw.classicalNote;

  if (entry.type === "ayah") {
    const a = raw.ayah;
    if (!isObj(a)) return { entry: null, errors: [`${path}.ayah: required for ayah entries`] };
    if (!isNum(a.surah) || a.surah < 1 || a.surah > 114) errors.push(`${path}.ayah.surah: 1-114`);
    if (!isNum(a.ayahFrom) || a.ayahFrom < 1) errors.push(`${path}.ayah.ayahFrom: >= 1`);
    if (!isNum(a.ayahTo) || (isNum(a.ayahFrom) && a.ayahTo < a.ayahFrom)) errors.push(`${path}.ayah.ayahTo: >= ayahFrom`);
    if (!isStr(a.surahName) || !a.surahName) errors.push(`${path}.ayah.surahName: required`);
    if (errors.length) return { entry: null, errors };
    entry.ayah = {
      surah: a.surah as number, ayahFrom: a.ayahFrom as number,
      ayahTo: a.ayahTo as number, surahName: a.surahName as string,
    };
  } else {
    const h = raw.hadith;
    if (!isObj(h) || !Array.isArray(h.references) || h.references.length === 0) {
      return { entry: null, errors: [`${path}.hadith.references: at least one reference required`] };
    }
    const refs: HadithRef[] = [];
    h.references.forEach((r, i) => {
      const ref = sanitizeHadithRef(r, `${path}.hadith.references[${i}]`, errors);
      if (ref) refs.push(ref);
    });
    if (h.arabic !== undefined && !isStr(h.arabic)) errors.push(`${path}.hadith.arabic: must be string`);
    if (h.english !== undefined && !isStr(h.english)) errors.push(`${path}.hadith.english: must be string`);
    if (errors.length) return { entry: null, errors };
    entry.hadith = {
      references: refs,
      ...(isStr(h.arabic) ? { arabic: h.arabic } : {}),
      ...(isStr(h.english) ? { english: h.english } : {}),
    };
  }
  return { entry, errors: [] };
}

/** Validate a parsed package object (schema only; checksum checked separately). */
export function validatePackage(raw: unknown): ValidationResult {
  const errors: string[] = [];
  if (!isObj(raw)) return { ok: false, errors: ["Package must be a JSON object"] };
  if (raw.format !== "qscience") errors.push('format: must be "qscience"');
  if (raw.formatVersion !== 1) errors.push("formatVersion: must be 1");
  if (!isStr(raw.exportedAt)) errors.push("exportedAt: required ISO timestamp");
  if (!SCOPES.includes(raw.scope as PackageScope)) errors.push("scope: invalid");
  if (!isStr(raw.scopeLabel)) errors.push("scopeLabel: required");
  if (!isStr(raw.checksum) || !/^[0-9a-f]{64}$/i.test(raw.checksum)) errors.push("checksum: required sha-256 hex");
  if (!Array.isArray(raw.entries)) errors.push("entries: must be an array");
  if (errors.length) return { ok: false, errors };

  const entries: Entry[] = [];
  const seen = new Set<string>();
  (raw.entries as unknown[]).forEach((e, i) => {
    const { entry, errors: errs } = sanitizeEntry(e, `entries[${i}]`);
    errors.push(...errs);
    if (entry) {
      if (seen.has(entry.id)) errors.push(`entries[${i}]: duplicate id "${entry.id}" inside package`);
      seen.add(entry.id);
      entries.push(entry);
    }
  });
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    errors: [],
    pkg: {
      format: "qscience", formatVersion: 1,
      exportedAt: raw.exportedAt as string,
      scope: raw.scope as PackageScope,
      scopeLabel: raw.scopeLabel as string,
      entries,
      checksum: (raw.checksum as string).toLowerCase(),
    },
  };
}

export async function verifyChecksum(pkg: QSciencePackage): Promise<boolean> {
  return (await checksumEntries(pkg.entries)) === pkg.checksum.toLowerCase();
}

/** Parse + validate + checksum-verify package JSON text. */
export async function parsePackageText(text: string): Promise<ValidationResult> {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, errors: ["Not valid JSON"] }; }
  const result = validatePackage(raw);
  if (!result.ok || !result.pkg) return result;
  if (!(await verifyChecksum(result.pkg))) {
    return { ok: false, errors: ["Checksum mismatch — package was modified or corrupted. Import refused."] };
  }
  return result;
}

export interface ImportPreview {
  newEntries: Entry[];
  duplicates: Entry[]; // same id, identical content
  conflicts: { incoming: Entry; existing: Entry }[]; // same id, different content
}

export function previewImport(pkg: QSciencePackage, existing: Entry[]): ImportPreview {
  const byId = new Map(existing.map((e) => [e.id, e]));
  const preview: ImportPreview = { newEntries: [], duplicates: [], conflicts: [] };
  for (const incoming of pkg.entries) {
    const current = byId.get(incoming.id);
    if (!current) preview.newEntries.push(incoming);
    else if (canonicalJSON(stripEntry(current)) === canonicalJSON(incoming)) preview.duplicates.push(incoming);
    else preview.conflicts.push({ incoming, existing: current });
  }
  return preview;
}

export type ConflictChoice = "keep" | "replace";

/**
 * Merge a package into existing entries. New entries are added, duplicates
 * skipped, and conflicts are NEVER overwritten unless the user explicitly
 * chose "replace" for that id.
 */
export function applyImport(
  existing: Entry[],
  pkg: QSciencePackage,
  choices: Record<string, ConflictChoice> = {},
): { merged: Entry[]; added: number; replaced: number; skipped: number } {
  const preview = previewImport(pkg, existing);
  const byId = new Map(existing.map((e) => [e.id, e]));
  let added = 0, replaced = 0, skipped = preview.duplicates.length;
  for (const e of preview.newEntries) { byId.set(e.id, e); added++; }
  for (const { incoming } of preview.conflicts) {
    if (choices[incoming.id] === "replace") { byId.set(incoming.id, incoming); replaced++; }
    else skipped++;
  }
  return { merged: [...byId.values()], added, replaced, skipped };
}
