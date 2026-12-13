import { describe, expect, it } from "vitest";
import type { Entry } from "./types";
import {
  mergeEntries,
  parseManifest,
  parsePackFile,
  sha256HexBytes,
  verifyChecksum,
} from "./corpus";

// Well-known sha256 test vector for "abc".
const SHA256_ABC = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

function entry(id: string, tier?: Entry["tier"]): Entry {
  return {
    id,
    type: "ayah",
    topicPath: ["physics", "mechanics-and-motion", "equilibrium-and-balance"],
    title: id,
    strength: "reflection",
    explanation: "…",
    scienceCitations: [],
    relatedIds: [],
    ayah: { surah: 55, ayahFrom: 7, ayahTo: 9, surahName: "Ar-Rahman" },
    reviewerStatus: tier === undefined || tier === "curated" ? "verified" : "pending",
    ...(tier ? { tier } : {}),
  };
}

describe("verifyChecksum", () => {
  it("accepts bytes matching the expected sha256", async () => {
    const bytes = new TextEncoder().encode("abc");
    expect(await sha256HexBytes(bytes)).toBe(SHA256_ABC);
    expect(await verifyChecksum(bytes, SHA256_ABC)).toBe(true);
    expect(await verifyChecksum(bytes.buffer as ArrayBuffer, SHA256_ABC.toUpperCase())).toBe(true);
  });

  it("rejects tampered bytes and malformed expected hashes", async () => {
    const bytes = new TextEncoder().encode("abd");
    expect(await verifyChecksum(bytes, SHA256_ABC)).toBe(false);
    expect(await verifyChecksum(bytes, "not-a-hash")).toBe(false);
    expect(await verifyChecksum(bytes, "")).toBe(false);
  });
});

describe("mergeEntries", () => {
  it("dedupes by id and appends genuinely new entries in order", () => {
    const merged = mergeEntries(
      [entry("a"), entry("b", "qaf-verified")],
      [entry("b", "qaf-verified"), entry("c", "auto-classified")],
    );
    expect(merged.map((e) => e.id)).toEqual(["a", "b", "c"]);
  });

  it("curated existing entry wins over an incoming corpus entry with the same id", () => {
    const curated = entry("x");
    const merged = mergeEntries([curated], [entry("x", "qaf-verified")]);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toBe(curated);
  });

  it("incoming curated entry wins over an existing corpus entry with the same id", () => {
    const curated = entry("x", "curated");
    const merged = mergeEntries([entry("x", "auto-classified")], [curated]);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toBe(curated);
  });

  it("keeps the existing entry on a same-tier tie", () => {
    const first = entry("x", "qaf-sampled");
    const merged = mergeEntries([first], [entry("x", "qaf-verified")]);
    expect(merged[0]).toBe(first);
  });
});

describe("parseManifest", () => {
  const good = {
    version: 1,
    generatedAt: "2026-12-13T00:00:00.000Z",
    packs: [
      {
        science: "physics",
        file: "physics.json",
        ayahs: 48,
        hadith: 48,
        total: 96,
        bytes: 146814,
        sha256: SHA256_ABC,
      },
    ],
  };

  it("parses a well-formed manifest", () => {
    const manifest = parseManifest(good);
    expect(manifest.version).toBe(1);
    expect(manifest.packs).toHaveLength(1);
    expect(manifest.packs[0]).toMatchObject({ science: "physics", total: 96, sha256: SHA256_ABC });
  });

  it("rejects bad version, missing packs and bad checksums", () => {
    expect(() => parseManifest({ ...good, version: 2 })).toThrow(/version/);
    expect(() => parseManifest({ version: 1, generatedAt: good.generatedAt })).toThrow(/packs/);
    expect(() =>
      parseManifest({ ...good, packs: [{ ...good.packs[0], sha256: "xyz" }] }),
    ).toThrow(/sha256/);
    expect(() => parseManifest(null)).toThrow(/not an object/);
  });
});

describe("parsePackFile", () => {
  it("parses a pack and rejects entries without a topic triple", () => {
    const pack = parsePackFile({
      version: 1,
      science: "physics",
      entries: [entry("corpus-ayah-55-7-physics", "qaf-verified")],
    });
    expect(pack.entries).toHaveLength(1);
    expect(() =>
      parsePackFile({
        version: 1,
        science: "physics",
        entries: [{ id: "bad", type: "ayah", topicPath: ["physics"] }],
      }),
    ).toThrow(/topicPath/);
  });
});
