#!/usr/bin/env node
// Validates src/data/entries.json against src/data/taxonomy.json and the
// Entry contract in src/lib/types.ts. No dependencies beyond Node stdlib.
// Exit code 0 = valid (counts printed), 1 = validation errors (listed).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const taxonomy = JSON.parse(readFileSync(join(root, "src/data/taxonomy.json"), "utf8"));
const data = JSON.parse(readFileSync(join(root, "src/data/entries.json"), "utf8"));

const errors = [];
const err = (id, msg) => errors.push(`${id}: ${msg}`);

// Build set of valid topic paths: "science/subcategory/topic"
const validPaths = new Set();
const scienceIds = [];
for (const sci of taxonomy.sciences ?? []) {
  scienceIds.push(sci.id);
  for (const sub of sci.subcategories ?? []) {
    for (const topic of sub.topics ?? []) {
      validPaths.add(`${sci.id}/${sub.id}/${topic.id}`);
    }
  }
}
if (scienceIds.length === 0) errors.push("taxonomy: no sciences found");

const STRENGTHS = new Set(["direct-mention", "clear-allusion", "reflection"]);
const CANONICAL_BOOKS = new Set([
  "Sahih al-Bukhari",
  "Sahih Muslim",
  "Sunan Abi Dawud",
  "Jami` at-Tirmidhi",
  "Sunan an-Nasa'i",
  "Sunan Ibn Majah",
]);
const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// Arabic script block. Ayah entries must never bundle Quran Arabic text;
// hadith entries may carry public-domain Arabic, so this is ayah-only.
const ARABIC_SCRIPT = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
const FORBIDDEN_AYAH_KEYS = new Set(["arabic", "english", "text", "translation", "transliteration"]);

if (data.version !== 1) errors.push(`entries.json: version must be 1, got ${JSON.stringify(data.version)}`);
const entries = data.entries;
if (!Array.isArray(entries) || entries.length === 0) {
  errors.push("entries.json: entries must be a non-empty array");
}

const ids = new Set();
for (const e of entries ?? []) {
  const id = typeof e?.id === "string" && e.id ? e.id : "<missing id>";
  if (!KEBAB.test(id)) err(id, "id must be kebab-case");
  if (ids.has(id)) err(id, "duplicate id");
  ids.add(id);
}

function checkNoBundledQuranText(id, value, path) {
  if (typeof value === "string") {
    if (ARABIC_SCRIPT.test(value)) {
      err(id, `bundled Arabic text found at ${path} (ayah entries are surah:ayah pointers only)`);
    }
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => checkNoBundledQuranText(id, v, `${path}[${i}]`));
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      if (FORBIDDEN_AYAH_KEYS.has(k)) {
        err(id, `forbidden key "${k}" at ${path} (no bundled Quran text/translation in ayah entries)`);
      }
      checkNoBundledQuranText(id, v, `${path}.${k}`);
    }
  }
}

function sentenceCount(text) {
  return text.split(/[.!?]+/).map((s) => s.trim()).filter(Boolean).length;
}

const perScience = new Map(scienceIds.map((s) => [s, { ayah: 0, hadith: 0 }]));

for (const e of entries ?? []) {
  const id = e?.id ?? "<missing id>";
  if (e.type !== "ayah" && e.type !== "hadith") err(id, `type must be "ayah" or "hadith", got ${JSON.stringify(e.type)}`);
  if (!STRENGTHS.has(e.strength)) err(id, `strength must be one of ${[...STRENGTHS].join(", ")}, got ${JSON.stringify(e.strength)}`);
  if (typeof e.title !== "string" || !e.title.trim()) err(id, "title must be a non-empty string");
  if (e.reviewerStatus !== "verified" && e.reviewerStatus !== "pending") {
    err(id, `reviewerStatus must be "verified" or "pending", got ${JSON.stringify(e.reviewerStatus)}`);
  }

  // topicPath
  if (!Array.isArray(e.topicPath) || e.topicPath.length !== 3 || e.topicPath.some((p) => typeof p !== "string")) {
    err(id, "topicPath must be [scienceId, subcategoryId, topicId]");
  } else if (!validPaths.has(e.topicPath.join("/"))) {
    err(id, `topicPath ${e.topicPath.join("/")} does not exist in taxonomy.json`);
  } else if (e.type === "ayah" || e.type === "hadith") {
    perScience.get(e.topicPath[0])[e.type] += 1;
  }

  // explanation: 2-4 sentences, no concordist overclaim
  if (typeof e.explanation !== "string" || !e.explanation.trim()) {
    err(id, "explanation must be a non-empty string");
  } else {
    const n = sentenceCount(e.explanation);
    if (n < 2 || n > 4) err(id, `explanation must be 2-4 sentences, found ${n}`);
    if (/\bproves?\b[^.]*\b(theory|evolution|big bang|science)\b/i.test(e.explanation)) {
      err(id, 'explanation contains a concordist overclaim ("proves ... theory/science"); reframe as connection/reflection');
    }
  }

  // science citations
  if (!Array.isArray(e.scienceCitations) || e.scienceCitations.length === 0 ||
      e.scienceCitations.some((c) => typeof c !== "string" || !c.trim())) {
    err(id, "scienceCitations must be a non-empty array of non-empty strings");
  }
  if (e.classicalNote !== undefined && (typeof e.classicalNote !== "string" || !e.classicalNote.trim())) {
    err(id, "classicalNote, when present, must be a non-empty string naming its source");
  }

  // relatedIds resolve (checked after id set is complete, below)
  if (!Array.isArray(e.relatedIds)) err(id, "relatedIds must be an array");

  // ayah / hadith payload exclusivity
  if (e.type === "ayah") {
    if (e.hadith !== undefined) err(id, "ayah entry must not carry a hadith payload");
    const a = e.ayah;
    if (!a || typeof a !== "object") {
      err(id, "ayah entry must carry an ayah pointer {surah, ayahFrom, ayahTo, surahName}");
    } else {
      if (!Number.isInteger(a.surah) || a.surah < 1 || a.surah > 114) err(id, `ayah.surah must be an integer 1-114, got ${JSON.stringify(a.surah)}`);
      if (!Number.isInteger(a.ayahFrom) || a.ayahFrom < 1) err(id, `ayah.ayahFrom must be a positive integer, got ${JSON.stringify(a.ayahFrom)}`);
      if (!Number.isInteger(a.ayahTo) || a.ayahTo < a.ayahFrom) err(id, `ayah.ayahTo must be an integer >= ayahFrom, got ${JSON.stringify(a.ayahTo)}`);
      if (Number.isInteger(a.ayahFrom) && Number.isInteger(a.ayahTo) && a.ayahTo - a.ayahFrom > 50) {
        err(id, `ayah range ${a.ayahFrom}-${a.ayahTo} spans more than 50 ayat; split or narrow it`);
      }
      if (typeof a.surahName !== "string" || !a.surahName.trim()) err(id, "ayah.surahName must be a non-empty string");
    }
    checkNoBundledQuranText(id, e, "entry");
  }
  if (e.type === "hadith") {
    if (e.ayah !== undefined) err(id, "hadith entry must not carry an ayah pointer");
    const h = e.hadith;
    if (!h || typeof h !== "object" || !Array.isArray(h.references) || h.references.length === 0) {
      err(id, "hadith entry must carry hadith.references with at least one reference");
    } else {
      h.references.forEach((r, i) => {
        const at = `hadith.references[${i}]`;
        if (!CANONICAL_BOOKS.has(r.book)) err(id, `${at}.book must be a canonical book name, got ${JSON.stringify(r.book)}`);
        if (typeof r.number !== "string" || !r.number.trim()) err(id, `${at}.number (sunnah.com-aligned) must be a non-empty string`);
        if (typeof r.datasetEdition !== "string" || !/^(eng|ara)-[a-z]+$/.test(r.datasetEdition)) {
          err(id, `${at}.datasetEdition must be a fawazahmed0 edition key like "eng-bukhari", got ${JSON.stringify(r.datasetEdition)}`);
        }
        if (!Number.isInteger(r.datasetNumber) || r.datasetNumber < 1) err(id, `${at}.datasetNumber must be a positive integer`);
        if (typeof r.grade !== "string" || !r.grade.trim()) err(id, `${at}.grade must be a non-empty string`);
        if (typeof r.gradedBy !== "string" || !r.gradedBy.trim()) err(id, `${at}.gradedBy must name who graded it`);
        if (typeof r.grade === "string" && /\b(daif|mawdu)\b/i.test(r.grade)) {
          err(id, `${at}.grade "${r.grade}" is weak/fabricated; seed entries must not present weak hadith as evidence`);
        }
      });
      for (const k of ["arabic", "english"]) {
        if (h[k] !== undefined && (typeof h[k] !== "string" || !h[k].trim())) {
          err(id, `hadith.${k}, when present, must be a non-empty string`);
        }
      }
    }
  }
}

// relatedIds resolution
for (const e of entries ?? []) {
  if (!Array.isArray(e.relatedIds)) continue;
  const seen = new Set();
  for (const rid of e.relatedIds) {
    if (rid === e.id) err(e.id, "relatedIds must not include the entry itself");
    if (seen.has(rid)) err(e.id, `relatedIds contains duplicate "${rid}"`);
    seen.add(rid);
    if (!ids.has(rid)) err(e.id, `relatedId "${rid}" does not resolve to an entry`);
  }
}

// every science populated
for (const [sci, counts] of perScience) {
  if (counts.ayah + counts.hadith === 0) errors.push(`science "${sci}" has no entries`);
}

if (errors.length > 0) {
  console.error(`validate-data: ${errors.length} error(s):`);
  for (const m of errors) console.error(`  - ${m}`);
  process.exit(1);
}

let totalAyah = 0;
let totalHadith = 0;
console.log("validate-data: OK");
console.log(`  total entries: ${entries.length}`);
for (const sci of scienceIds) {
  const c = perScience.get(sci);
  totalAyah += c.ayah;
  totalHadith += c.hadith;
  console.log(`  ${sci.padEnd(18)} ${String(c.ayah + c.hadith).padStart(3)}  (ayah ${c.ayah}, hadith ${c.hadith})`);
}
console.log(`  by type: ayah ${totalAyah}, hadith ${totalHadith}`);
console.log(`  with classicalNote: ${entries.filter((e) => e.classicalNote).length}`);
