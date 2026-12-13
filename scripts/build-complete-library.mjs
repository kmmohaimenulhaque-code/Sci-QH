// Build Complete Library packs from the full-corpus dist-v3 output.
// Usage: node scripts/build-complete-library.mjs [corpusDistDir]
// Default corpus dir: ../sci-qh-full-corpus/dist-v3 (sibling checkout).
// Output: public/packs/complete/{bukhari,muslim,abudawud,tirmidhi,nasai,
// ibnmajah,ayahs}.json + manifest.json (sha256 + raw/gzip bytes + counts).
// No Quran text is bundled: ayahs are classification pointers only and
// hydrate through the Quran Foundation proxy. Hadith text is from the
// fawazahmed0/hadith-api dataset (Unlicense).
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const corpusDir = process.argv[2] ?? join(root, "..", "sci-qh-full-corpus", "dist-v3");
const outDir = join(root, "public", "packs", "complete");
mkdirSync(outDir, { recursive: true });

const BOOKS = ["bukhari", "muslim", "abudawud", "tirmidhi", "nasai", "ibnmajah"];

const cards = JSON.parse(readFileSync(join(corpusDir, "hadith-cards.json"), "utf8")).cards;
const ayahs = JSON.parse(readFileSync(join(corpusDir, "ayah-classification.json"), "utf8")).items;

// Compact card shape (short keys keep the download small; see src/lib/library.ts):
// i id, en/ar text, r references [book, number, arabicNumber, [[grader, grade]], url],
// t reviewTier, q qafStatus, s strength, tp topic paths, cs classical source titles.
function compactCard(c) {
  const out = {
    i: c.id,
    en: c.textEn,
    ar: c.textAr,
    r: c.references.map((r) => [
      r.book,
      r.number,
      r.arabicNumber ?? null,
      (r.grades ?? []).map((g) => [g.name, g.grade]),
      r.sourceUrl,
    ]),
    t: c.reviewTier,
    q: c.qafStatus,
  };
  if (c.strength) out.s = c.strength;
  if (c.topics?.length) out.tp = c.topics;
  if (c.classicalSources?.length) out.cs = c.classicalSources.map((s) => s.title);
  return out;
}

function compactAyah(a) {
  const out = { k: a.key, t: a.reviewTier, q: a.qafStatus, u: a.sourceUrl };
  if (a.topics?.length) out.tp = a.topics;
  if (a.strength) out.s = a.strength;
  if (a.rationale) out.r = a.rationale;
  if (a.classicalSources?.length) out.cs = a.classicalSources.map((s) => s.title);
  return out;
}

const packs = [];
function writePack(id, kind, items) {
  const body = JSON.stringify({ version: 1, pack: id, kind, items });
  const bytes = Buffer.byteLength(body);
  const sha256 = createHash("sha256").update(body).digest("hex");
  const gzipBytes = gzipSync(body, { level: 9 }).length;
  writeFileSync(join(outDir, `${id}.json`), body);
  packs.push({ id, kind, file: `${id}.json`, count: items.length, bytes, gzipBytes, sha256 });
  console.log(`${id}: ${items.length} items, ${(bytes / 1e6).toFixed(2)} MB raw, ${(gzipBytes / 1e6).toFixed(2)} MB gzip`);
}

for (const book of BOOKS) {
  const items = cards.filter((c) => c.references[0]?.book === book).map(compactCard);
  writePack(book, "hadith", items);
}
writePack("ayahs", "ayah", ayahs.map(compactAyah));

const manifest = {
  version: 1,
  generatedAt: new Date().toISOString(),
  totalHadith: cards.length,
  totalAyahs: ayahs.length,
  totalBytes: packs.reduce((n, p) => n + p.bytes, 0),
  totalGzipBytes: packs.reduce((n, p) => n + p.gzipBytes, 0),
  packs,
};
writeFileSync(join(outDir, "manifest.json"), JSON.stringify(manifest, null, 1));
console.log(
  `TOTAL: ${manifest.totalHadith} hadith + ${manifest.totalAyahs} ayahs, ` +
    `${(manifest.totalBytes / 1e6).toFixed(2)} MB raw, ${(manifest.totalGzipBytes / 1e6).toFixed(2)} MB gzip`,
);
