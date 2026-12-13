import { describe, expect, it } from "vitest";
import {
  ayahsForSurah, formatBytes, gradeBucket, parseLibraryManifest, searchLibraryHadith,
  type LibraryAyah, type LibraryHadith,
} from "./library";

const card = (over: Partial<LibraryHadith>): LibraryHadith => ({
  i: "h-1", en: "The reward of deeds depends upon intentions", ar: "إنما الأعمال بالنيات",
  r: [["bukhari", 1, 1, [], "https://sunnah.com/bukhari:1"]],
  t: "no-topic-auto", q: "qaf-unchecked", ...over,
});

describe("parseLibraryManifest", () => {
  const good = {
    version: 1, generatedAt: "2026-12-13T00:00:00Z", totalHadith: 33426, totalAyahs: 6236,
    totalBytes: 10, totalGzipBytes: 5,
    packs: [{ id: "bukhari", kind: "hadith", file: "bukhari.json", count: 7257,
      bytes: 10, gzipBytes: 5, sha256: "a".repeat(64) }],
  };
  it("accepts a valid manifest", () => {
    expect(parseLibraryManifest(good).packs[0].count).toBe(7257);
  });
  it("rejects bad checksum shape", () => {
    const bad = structuredClone(good);
    bad.packs[0].sha256 = "xyz";
    expect(() => parseLibraryManifest(bad)).toThrow(/sha256/);
  });
  it("rejects missing packs", () => {
    expect(() => parseLibraryManifest({ ...good, packs: [] })).toThrow();
  });
});

describe("gradeBucket", () => {
  it("ungraded when no grades", () => expect(gradeBucket(card({}))).toBe("ungraded"));
  it("sahih wins", () => {
    const c = card({ r: [["nasai", 1, 1, [["Al-Albani", "Sahih"], ["X", "Daif"]], "u"]] });
    expect(gradeBucket(c)).toBe("sahih");
  });
  it("daif flagged", () => {
    const c = card({ r: [["ibnmajah", 1, 1, [["Al-Albani", "Daif"]], "u"]] });
    expect(gradeBucket(c)).toBe("daif");
  });
});

describe("searchLibraryHadith", () => {
  const cards = [
    card({}),
    card({ i: "h-2", en: "Eclipse prayer and the sun", t: "qaf-verified",
      tp: [["astronomy", "solar-system-mechanics", "eclipses"]],
      r: [["muslim", "901a", 901, [["Muslim", "Sahih"]], "https://sunnah.com/muslim:901a"]] }),
    card({ i: "h-3", en: "Honey is a cure", tp: [["medicine", "therapeutics-and-pharmacology", "honey"]] }),
  ];
  it("text search", () => {
    expect(searchLibraryHadith(cards, { q: "eclipse sun" }).total).toBe(1);
  });
  it("reference search", () => {
    expect(searchLibraryHadith(cards, { q: "bukhari 1" }).results[0].i).toBe("h-1");
  });
  it("book + topic + tier filters", () => {
    expect(searchLibraryHadith(cards, { book: "muslim", topic: "science", tier: "qaf-verified" }).total).toBe(1);
    expect(searchLibraryHadith(cards, { topic: "no-topic" }).total).toBe(1);
  });
  it("grade filter and limit", () => {
    const r = searchLibraryHadith(cards, { grade: "sahih" }, 1);
    expect(r.total).toBe(1);
    expect(searchLibraryHadith(cards, {}, 2).results).toHaveLength(2);
  });
});

describe("ayahsForSurah + formatBytes", () => {
  const ayahs: LibraryAyah[] = [
    { k: "2:2", t: "no-topic-auto", q: "qaf-unchecked", u: "https://quran.com/2:2" },
    { k: "2:1", t: "no-topic-auto", q: "qaf-unchecked", u: "https://quran.com/2:1" },
    { k: "1:1", t: "no-topic-auto", q: "qaf-unchecked", u: "https://quran.com/1:1" },
  ];
  it("filters and sorts", () => {
    expect(ayahsForSurah(ayahs, 2).map((a) => a.k)).toEqual(["2:1", "2:2"]);
  });
  it("formats sizes", () => {
    expect(formatBytes(12_050_000)).toBe("11.5 MB");
    expect(formatBytes(500)).toBe("500 B");
  });
});
