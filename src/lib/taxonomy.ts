import taxonomyJson from "../data/taxonomy.json";
import entriesJson from "../data/entries.json";
import type { Entry, EntriesFile, Science, Subcategory, Taxonomy, Topic } from "./types";
import { fmtAyahRef, fmtRefNumber, t, type LangCode } from "./i18n";

export const taxonomy = taxonomyJson as Taxonomy;
export const bundledEntries: Entry[] = (entriesJson as EntriesFile).entries;

export function findScience(id: string): Science | undefined {
  return taxonomy.sciences.find((s) => s.id === id);
}
export function findSubcategory(science: Science, id: string): Subcategory | undefined {
  return science.subcategories.find((s) => s.id === id);
}
export function findTopic(sub: Subcategory, id: string): Topic | undefined {
  return sub.topics.find((t) => t.id === id);
}

export interface PathNames { science?: Science; subcategory?: Subcategory; topic?: Topic }
export function resolvePath([scienceId, subId, topicId]: [string, string, string]): PathNames {
  const science = findScience(scienceId);
  const subcategory = science ? findSubcategory(science, subId) : undefined;
  const topic = subcategory ? findTopic(subcategory, topicId) : undefined;
  return { science, subcategory, topic };
}

export interface Counts { ayahs: number; hadith: number; total: number }
export function countEntries(entries: Entry[], pred: (e: Entry) => boolean): Counts {
  let ayahs = 0, hadith = 0;
  for (const e of entries) if (pred(e)) (e.type === "ayah" ? ayahs++ : hadith++);
  return { ayahs, hadith, total: ayahs + hadith };
}
export const scienceCounts = (entries: Entry[], scienceId: string) =>
  countEntries(entries, (e) => e.topicPath[0] === scienceId);
export const subcategoryCounts = (entries: Entry[], scienceId: string, subId: string) =>
  countEntries(entries, (e) => e.topicPath[0] === scienceId && e.topicPath[1] === subId);
export const topicCounts = (entries: Entry[], scienceId: string, subId: string, topicId: string) =>
  countEntries(entries, (e) => e.topicPath[0] === scienceId && e.topicPath[1] === subId && e.topicPath[2] === topicId);

/** Localised reference, e.g. "Surah Ar-Rahman ৫৫:৭" in Bengali numerals.
 *  Surah/book names are proper names and stay as curated. */
export function entryReference(e: Entry, lang: LangCode = "en"): string {
  if (e.type === "ayah" && e.ayah) {
    const ref = fmtAyahRef(lang, e.ayah.surah, e.ayah.ayahFrom, e.ayah.ayahTo);
    return t(lang, "surahNameRef", { name: e.ayah.surahName, ref });
  }
  if (e.hadith) {
    return e.hadith.references
      .map((r) => `${r.book} ${fmtRefNumber(lang, r.number)}`)
      .join(" · ");
  }
  return e.title;
}

export const STRENGTH_LABEL: Record<Entry["strength"], string> = {
  "direct-mention": "Direct Mention",
  "clear-allusion": "Clear Allusion",
  reflection: "Reflection",
};

export function strengthLabel(lang: LangCode, strength: Entry["strength"]): string {
  return t(
    lang,
    strength === "direct-mention"
      ? "strengthDirect"
      : strength === "clear-allusion"
        ? "strengthClear"
        : "strengthReflection",
  );
}

/** Search references, keywords, topics, titles, explanations, citations. */
export function searchEntries(entries: Entry[], query: string): Entry[] {
  const q = query.trim().toLowerCase();
  if (!q) return entries;
  const terms = q.split(/\s+/);
  return entries.filter((e) => {
    const { science, subcategory, topic } = resolvePath(e.topicPath);
    const haystack = [
      e.title, e.explanation, e.classicalNote ?? "", entryReference(e),
      science?.name ?? "", subcategory?.name ?? "", topic?.name ?? "",
      e.ayah ? `${e.ayah.surah}:${e.ayah.ayahFrom} ${e.ayah.surahName}` : "",
      e.hadith ? e.hadith.references.map((r) => `${r.book} ${r.number} ${r.grade}`).join(" ") : "",
      ...e.scienceCitations,
    ].join(" ").toLowerCase();
    return terms.every((t) => haystack.includes(t));
  });
}
