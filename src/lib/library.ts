// Complete Library: optional download of EVERYTHING — all 33,426 deduped
// hadith cards of the six books + classification of all 6,236 ayahs —
// split into per-book packs under public/packs/complete/ with a manifest
// (sha256 + sizes). Install verifies each pack's checksum before storing
// anything from it, streams progress, and lands in IndexedDB for full
// offline browse/search. No Quran text rides in packs: ayahs are pointers
// that hydrate through the Quran Foundation proxy. Hadith text is from the
// fawazahmed0/hadith-api dataset (Unlicense). Tier labels stay honest:
// qaf-verified means a classical passage was found, not human review.
import { verifyChecksum } from "./corpus";
import {
  clearLibrary, countLibrary, getAllLibraryAyahs, getAllLibraryHadith,
  kvGet, kvPut, putLibraryAyahs, putLibraryHadith,
} from "./store";

export const LIBRARY_BOOKS = [
  "bukhari", "muslim", "abudawud", "tirmidhi", "nasai", "ibnmajah",
] as const;
export type LibraryBook = (typeof LIBRARY_BOOKS)[number];

export type ReviewTier = "qaf-verified" | "qaf-sampled" | "auto-classified" | "no-topic-auto";

/** Compact hadith card as shipped in packs (short keys = smaller download). */
export interface LibraryHadith {
  i: string;
  en: string;
  ar: string;
  /** references: [book, number, arabicNumber, [[grader, grade]], sourceUrl] */
  r: [string, number | string, number | string | null, [string, string][], string][];
  t: ReviewTier;
  q: string;
  s?: string; // strength
  tp?: string[][]; // topic paths
  cs?: string[]; // classical source titles
}

/** Compact ayah classification pointer (no Quran text). */
export interface LibraryAyah {
  k: string; // "surah:ayah"
  t: ReviewTier;
  q: string;
  u: string; // quran.com sourceUrl
  tp?: string[][];
  s?: string;
  r?: string; // rationale
  cs?: string[];
}

export interface LibraryPackEntry {
  id: string;
  kind: "hadith" | "ayah";
  file: string;
  count: number;
  bytes: number;
  gzipBytes: number;
  sha256: string;
}

export interface LibraryManifest {
  version: 1;
  generatedAt: string;
  totalHadith: number;
  totalAyahs: number;
  totalBytes: number;
  totalGzipBytes: number;
  packs: LibraryPackEntry[];
}

export interface LibraryInstallRecord {
  installedAt: string;
  manifestGeneratedAt: string;
  hadith: number;
  ayahs: number;
  bytes: number;
}

const INSTALLED_KEY = "library:installed";
const SHA256_HEX = /^[0-9a-f]{64}$/i;

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function parseLibraryManifest(raw: unknown): LibraryManifest {
  if (!isObj(raw)) throw new Error("library manifest: not an object");
  if (raw.version !== 1) throw new Error("library manifest: unsupported version");
  if (!Array.isArray(raw.packs) || raw.packs.length === 0) {
    throw new Error("library manifest: packs missing");
  }
  const packs = raw.packs.map((p, i) => {
    if (!isObj(p)) throw new Error(`library manifest packs[${i}]: not an object`);
    if (typeof p.id !== "string" || typeof p.file !== "string") {
      throw new Error(`library manifest packs[${i}]: missing id/file`);
    }
    if (p.kind !== "hadith" && p.kind !== "ayah") {
      throw new Error(`library manifest packs[${i}]: bad kind`);
    }
    for (const k of ["count", "bytes", "gzipBytes"] as const) {
      if (typeof p[k] !== "number" || (p[k] as number) < 0) {
        throw new Error(`library manifest packs[${i}]: ${k} must be a number`);
      }
    }
    if (typeof p.sha256 !== "string" || !SHA256_HEX.test(p.sha256)) {
      throw new Error(`library manifest packs[${i}]: sha256 must be 64 hex chars`);
    }
    return p as unknown as LibraryPackEntry;
  });
  return { ...(raw as unknown as LibraryManifest), packs };
}

function libraryBaseUrl(baseUrl?: string): string {
  const base = baseUrl ?? `${import.meta.env.BASE_URL ?? "/"}packs/complete/`;
  return base.endsWith("/") ? base : `${base}/`;
}

export async function fetchLibraryManifest(
  opts?: { baseUrl?: string; fetchFn?: typeof fetch },
): Promise<LibraryManifest> {
  const fetchFn = opts?.fetchFn ?? fetch;
  const res = await fetchFn(`${libraryBaseUrl(opts?.baseUrl)}manifest.json`);
  if (!res.ok) throw new Error(`library manifest: HTTP ${res.status}`);
  return parseLibraryManifest(await res.json());
}

export interface LibraryProgress {
  packId: string;
  packIndex: number;
  packTotal: number;
  loadedBytes: number;
  totalBytes: number;
}

/**
 * Download + install the whole Complete Library. Each pack is checksum
 * verified before anything from it is stored; a failed pack aborts the
 * install and clears partial data, so the library is never half-present
 * labelled as complete. Progress streams per chunk where supported.
 */
export async function installLibrary(
  opts?: {
    baseUrl?: string;
    fetchFn?: typeof fetch;
    onProgress?: (p: LibraryProgress) => void;
  },
): Promise<LibraryInstallRecord> {
  const fetchFn = opts?.fetchFn ?? fetch;
  const base = libraryBaseUrl(opts?.baseUrl);
  const manifest = await fetchLibraryManifest(opts);
  let loaded = 0;
  try {
    for (const [index, pack] of manifest.packs.entries()) {
      const res = await fetchFn(`${base}${pack.file}`);
      if (!res.ok) throw new Error(`library pack ${pack.id}: HTTP ${res.status}`);
      let bytes: Uint8Array;
      if (res.body && typeof res.body.getReader === "function") {
        const reader = res.body.getReader();
        const chunks: Uint8Array[] = [];
        let size = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            size += value.length;
            opts?.onProgress?.({
              packId: pack.id, packIndex: index, packTotal: manifest.packs.length,
              loadedBytes: loaded + size, totalBytes: manifest.totalBytes,
            });
          }
        }
        bytes = new Uint8Array(size);
        let off = 0;
        for (const c of chunks) { bytes.set(c, off); off += c.length; }
      } else {
        bytes = new Uint8Array(await res.arrayBuffer());
      }
      loaded += bytes.length;
      opts?.onProgress?.({
        packId: pack.id, packIndex: index, packTotal: manifest.packs.length,
        loadedBytes: loaded, totalBytes: manifest.totalBytes,
      });
      if (!(await verifyChecksum(bytes, pack.sha256))) {
        throw new Error(`library pack ${pack.id}: checksum mismatch, nothing installed`);
      }
      const parsed = JSON.parse(new TextDecoder().decode(bytes)) as {
        pack: string; items: unknown[];
      };
      if (parsed.pack !== pack.id || !Array.isArray(parsed.items)) {
        throw new Error(`library pack ${pack.id}: bad contents`);
      }
      if (pack.kind === "hadith") {
        await putLibraryHadith(parsed.items as LibraryHadith[]);
      } else {
        await putLibraryAyahs(parsed.items as LibraryAyah[]);
      }
    }
  } catch (err) {
    await clearLibrary();
    await kvPut(INSTALLED_KEY, null);
    throw err;
  }
  const counts = await countLibrary();
  const record: LibraryInstallRecord = {
    installedAt: new Date().toISOString(),
    manifestGeneratedAt: manifest.generatedAt,
    hadith: counts.hadith,
    ayahs: counts.ayahs,
    bytes: manifest.totalBytes,
  };
  await kvPut(INSTALLED_KEY, record);
  return record;
}

export async function libraryInstallRecord(): Promise<LibraryInstallRecord | null> {
  return (await kvGet<LibraryInstallRecord | null>(INSTALLED_KEY)) ?? null;
}

export async function removeLibrary(): Promise<void> {
  await clearLibrary();
  await kvPut(INSTALLED_KEY, null);
}

export async function loadLibraryHadith(): Promise<LibraryHadith[]> {
  return getAllLibraryHadith<LibraryHadith>();
}
export async function loadLibraryAyahs(): Promise<LibraryAyah[]> {
  return getAllLibraryAyahs<LibraryAyah>();
}

/* ---------------- search / filter (pure, unit-tested) ---------------- */

export type GradeBucket = "sahih" | "hasan" | "daif" | "other" | "ungraded";

export function gradeBucket(card: LibraryHadith): GradeBucket {
  const grades = card.r.flatMap((r) => r[3].map((g) => g[1].toLowerCase()));
  if (grades.length === 0) return "ungraded";
  if (grades.some((g) => g.includes("sahih"))) return "sahih";
  if (grades.some((g) => g.includes("hasan"))) return "hasan";
  if (grades.some((g) => g.includes("daif") || g.includes("mawdu"))) return "daif";
  return "other";
}

export interface LibraryFilter {
  q?: string;
  book?: string; // "all" or book id
  grade?: GradeBucket | "all";
  topic?: "all" | "science" | "no-topic";
  tier?: ReviewTier | "all";
}

function norm(s: string): string {
  return s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function searchLibraryHadith(
  cards: LibraryHadith[],
  filter: LibraryFilter,
  limit = 100,
): { total: number; results: LibraryHadith[] } {
  const q = norm(filter.q ?? "");
  const terms = q ? q.split(" ") : [];
  const results: LibraryHadith[] = [];
  let total = 0;
  for (const c of cards) {
    if (filter.book && filter.book !== "all" && !c.r.some((r) => r[0] === filter.book)) continue;
    if (filter.grade && filter.grade !== "all" && gradeBucket(c) !== filter.grade) continue;
    if (filter.topic === "science" && !c.tp?.length) continue;
    if (filter.topic === "no-topic" && c.tp?.length) continue;
    if (filter.tier && filter.tier !== "all" && c.t !== filter.tier) continue;
    if (terms.length) {
      const hay = norm(
        `${c.en} ${c.r.map((r) => `${r[0]} ${r[1]}`).join(" ")} ${(c.tp ?? []).flat().join(" ")}`,
      );
      const arHay = c.ar;
      if (!terms.every((t) => hay.includes(t) || arHay.includes(t))) continue;
    }
    total++;
    if (results.length < limit) results.push(c);
  }
  return { total, results };
}

export function ayahsForSurah(ayahs: LibraryAyah[], surah: number): LibraryAyah[] {
  return ayahs
    .filter((a) => Number(a.k.split(":")[0]) === surah)
    .sort((a, b) => Number(a.k.split(":")[1]) - Number(b.k.split(":")[1]));
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
