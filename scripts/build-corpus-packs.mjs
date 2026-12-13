#!/usr/bin/env node
// Build downloadable corpus packs (public/packs/<science>.json + manifest.json)
// from the full-corpus dist-v3 source packs.
//
// Usage: node scripts/build-corpus-packs.mjs [sourcePacksDir] [outDir]
//   sourcePacksDir  default: ../sci-qh-full-corpus/dist-v3/packs (relative to repo root)
//   outDir          default: public/packs (relative to repo root)
//
// Each source pack is { science, ayahs[], hadith[] }. The same ayah/hadith may
// appear in several science packs with different topics, so output entries are
// per-pack copies: `id` is suffixed with the science and `canonicalId` keeps
// the cross-pack identity. Output entries match the app Entry type
// (src/lib/types.ts) plus tier / sourceUrl / canonicalId. No Quran text is
// bundled — ayahs are surah:ayah pointers only; hadith text is public domain
// (fawazahmed0, Unlicense) and kept in full.
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceDir = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(repoRoot, "../sci-qh-full-corpus/dist-v3/packs");
const outDir = process.argv[3]
  ? path.resolve(process.argv[3])
  : path.join(repoRoot, "public", "packs");

const STRENGTHS = new Set(["direct-mention", "clear-allusion", "reflection"]);
const TIERS = new Set(["qaf-verified", "qaf-sampled", "auto-classified"]);
// Canonical book names must match the HadithRef contract in src/lib/types.ts.
const BOOK_NAMES = {
  bukhari: "Sahih al-Bukhari",
  muslim: "Sahih Muslim",
  abudawud: "Sunan Abi Dawud",
  tirmidhi: "Jami` at-Tirmidhi",
  nasai: "Sunan an-Nasa'i",
  ibnmajah: "Sunan Ibn Majah",
};

let subcategoryOnlyTopics = 0;

function fail(msg) {
  throw new Error(msg);
}

/** First clause of the rationale, kept short; falls back when unusable. */
function titleFromRationale(rationale, fallback) {
  const clause = String(rationale ?? "")
    .split(/[.;:]\s/)[0]
    .replace(/[.\s]+$/, "")
    .trim();
  if (clause.length < 8) return fallback;
  if (clause.length <= 64) return clause;
  const cut = clause.slice(0, 64);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 32 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

/**
 * Topic triple for this science (first matching topic). A few source entries
 * are classified only to subcategory level ([science, subcategory]); those are
 * padded with the subcategory id as topic id so science/subcategory listings
 * and search still find them, without inventing a topic they were not filed
 * under. They simply do not appear on a specific topic page.
 */
function topicPathFor(entry, science, label) {
  const topics = Array.isArray(entry.topics) ? entry.topics : [];
  const match = topics.find((t) => Array.isArray(t) && t[0] === science && t.length >= 2);
  if (!match) fail(`${label}: no topic for science "${science}" in ${JSON.stringify(topics)}`);
  if (match.length >= 3) return [match[0], match[1], match[2]];
  subcategoryOnlyTopics++;
  return [match[0], match[1], match[1]];
}

function tierFor(entry) {
  return TIERS.has(entry.reviewTier) ? entry.reviewTier : "auto-classified";
}

function strengthFor(entry, label) {
  if (!STRENGTHS.has(entry.strength)) fail(`${label}: unknown strength ${JSON.stringify(entry.strength)}`);
  return entry.strength;
}

function classicalNoteFor(entry) {
  const first = Array.isArray(entry.classicalSources) ? entry.classicalSources[0] : undefined;
  return first && typeof first.title === "string" && first.title ? first.title : undefined;
}

function baseEntry(entry, science, label) {
  const out = {
    topicPath: topicPathFor(entry, science, label),
    strength: strengthFor(entry, label),
    explanation: String(entry.rationale ?? ""),
    scienceCitations: [],
    relatedIds: [],
    reviewerStatus: "pending",
    tier: tierFor(entry),
  };
  const note = classicalNoteFor(entry);
  if (note) out.classicalNote = note;
  if (typeof entry.sourceUrl === "string" && entry.sourceUrl) out.sourceUrl = entry.sourceUrl;
  return out;
}

function ayahEntry(raw, science) {
  const m = /^(\d{1,3}):(\d{1,3})$/.exec(String(raw.key ?? ""));
  if (!m) fail(`${science}: bad ayah key ${JSON.stringify(raw.key)}`);
  const surah = Number(m[1]);
  const ayah = Number(m[2]);
  if (surah < 1 || surah > 114 || ayah < 1) fail(`${science}: ayah key out of range ${raw.key}`);
  const canonicalId = `corpus-ayah-${surah}-${ayah}`;
  return {
    id: `${canonicalId}-${science}`,
    canonicalId,
    type: "ayah",
    title: titleFromRationale(raw.rationale, `Surah ${surah}:${ayah}`),
    ...baseEntry(raw, science, `${science} ayah ${raw.key}`),
    // UI renders "Surah {name} · {ref}" and the package validator requires a
    // non-empty name; the corpus carries no transliterated names, so use the
    // surah number form rather than bundling a name table here.
    ayah: { surah, ayahFrom: ayah, ayahTo: ayah, surahName: `Surah ${surah}` },
  };
}

function hadithReference(raw, label) {
  const book = BOOK_NAMES[raw.book];
  if (!book) fail(`${label}: unknown hadith book ${JSON.stringify(raw.book)}`);
  // Dataset grades shape (verified against dist-v3): [{ name, grade }, ...],
  // often empty. Accept graded_by/gradedBy spellings too, defensively.
  const firstGrade = Array.isArray(raw.grades) ? raw.grades[0] : undefined;
  const ref = {
    book,
    number: String(raw.number),
    datasetEdition: `eng-${raw.book}`,
    datasetNumber:
      typeof raw.number === "number" ? raw.number : Number.parseInt(String(raw.number), 10),
    grade: firstGrade?.grade || "Ungraded in dataset",
    gradedBy: firstGrade?.graded_by || firstGrade?.gradedBy || firstGrade?.name || "dataset",
  };
  if (typeof raw.sourceUrl === "string" && raw.sourceUrl) ref.sourceUrl = raw.sourceUrl;
  return ref;
}

function hadithEntry(raw, science) {
  if (typeof raw.id !== "string" || !raw.id) fail(`${science}: hadith without id`);
  const label = `${science} hadith ${raw.id}`;
  const references = (Array.isArray(raw.references) ? raw.references : []).map((r) =>
    hadithReference(r, label),
  );
  if (references.length === 0) fail(`${label}: no references`);
  const entry = {
    id: `${raw.id}-${science}`,
    canonicalId: raw.id,
    type: "hadith",
    title: titleFromRationale(raw.rationale, `${references[0].book} ${references[0].number}`),
    ...baseEntry(raw, science, label),
    hadith: {
      references,
      arabic: String(raw.textAr ?? ""),
      english: String(raw.textEn ?? ""),
    },
  };
  if (!entry.sourceUrl && references[0].sourceUrl) entry.sourceUrl = references[0].sourceUrl;
  return entry;
}

async function main() {
  let files;
  try {
    files = (await readdir(sourceDir)).filter((f) => f.endsWith(".json")).sort();
  } catch {
    fail(`source packs dir not readable: ${sourceDir}\nPass it explicitly: node scripts/build-corpus-packs.mjs <sourcePacksDir>`);
  }
  if (files.length === 0) fail(`no .json packs in ${sourceDir}`);
  await mkdir(outDir, { recursive: true });

  const manifestPacks = [];
  const canonicalAyahs = new Set();
  const canonicalHadith = new Set();
  let totalEntries = 0;

  for (const file of files) {
    const raw = JSON.parse(await readFile(path.join(sourceDir, file), "utf8"));
    const science = raw.science;
    if (typeof science !== "string" || !science) fail(`${file}: missing science`);
    const ayahs = (raw.ayahs ?? []).map((a) => ayahEntry(a, science));
    const hadith = (raw.hadith ?? []).map((h) => hadithEntry(h, science));
    const entries = [...ayahs, ...hadith];

    const ids = new Set();
    for (const e of entries) {
      if (ids.has(e.id)) fail(`${science}: duplicate entry id ${e.id}`);
      ids.add(e.id);
      (e.type === "ayah" ? canonicalAyahs : canonicalHadith).add(e.canonicalId);
    }

    // Compact JSON (fetched over the wire); no timestamp inside the pack so
    // rebuilds are byte-identical and the manifest checksum stays stable.
    const bytes = Buffer.from(JSON.stringify({ version: 1, science, entries }), "utf8");
    const outFile = `${science}.json`;
    await writeFile(path.join(outDir, outFile), bytes);
    manifestPacks.push({
      science,
      file: outFile,
      ayahs: ayahs.length,
      hadith: hadith.length,
      total: entries.length,
      bytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    });
    totalEntries += entries.length;
    console.log(
      `${science.padEnd(18)} ayahs=${String(ayahs.length).padStart(4)} hadith=${String(hadith.length).padStart(4)} total=${String(entries.length).padStart(4)} bytes=${bytes.length}`,
    );
  }

  const manifest = { version: 1, generatedAt: new Date().toISOString(), packs: manifestPacks };
  await writeFile(path.join(outDir, "manifest.json"), `${JSON.stringify(manifest, null, 1)}\n`, "utf8");

  const totalBytes = manifestPacks.reduce((n, p) => n + p.bytes, 0);
  console.log(
    `\n${manifestPacks.length} packs, ${totalEntries} entries (${totalBytes} bytes) -> ${path.relative(repoRoot, outDir)}/`,
  );
  console.log(
    `unique canonical: ${canonicalAyahs.size} ayahs + ${canonicalHadith.size} hadith = ${canonicalAyahs.size + canonicalHadith.size}`,
  );
  if (subcategoryOnlyTopics > 0) {
    console.log(
      `note: ${subcategoryOnlyTopics} entries were classified only to subcategory level; topicPath padded with the subcategory id (visible in science/subcategory lists + search, not on a topic page).`,
    );
  }
}

main().catch((err) => {
  console.error(`build-corpus-packs: ${err.message}`);
  process.exit(1);
});
