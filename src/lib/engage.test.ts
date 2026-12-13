import { describe, expect, it } from "vitest";
import type { Entry } from "./types";
import {
  chunkKeys, dailyPick, ramadanArc, relatedChain, sealFor, shelfProgress,
} from "./engage";

function entry(id: string, path: [string, string, string], extra: Partial<Entry> = {}): Entry {
  return {
    id, type: "ayah", topicPath: path, title: id, strength: "direct-mention",
    explanation: "x", scienceCitations: [], relatedIds: [],
    ayah: { surah: 1, ayahFrom: 1, ayahTo: 1, surahName: "Al-Fatihah" },
    reviewerStatus: "verified", ...extra,
  };
}

const entries = [
  entry("a", ["physics", "light", "shadows"]),
  entry("b", ["physics", "light", "shadows"], { tier: "auto-classified" }),
  entry("c", ["biology", "body", "heart"]),
  entry("d", ["physics", "heat", "fire"]),
];

describe("dailyPick", () => {
  it("is deterministic for same day/inputs", () => {
    expect(dailyPick(entries, [], [], "2026-12-13")?.id)
      .toBe(dailyPick(entries, [], [], "2026-12-13")?.id);
  });
  it("deprioritises read cards", () => {
    const pick = dailyPick(entries, [], ["a", "b", "c"], "2026-12-13");
    expect(pick?.id).toBe("d");
  });
  it("returns null on empty", () => {
    expect(dailyPick([], [], [])).toBeNull();
  });
});

describe("relatedChain", () => {
  it("puts same-topic first and excludes self", () => {
    const chain = relatedChain(entries[0], entries, []);
    expect(chain[0].id).toBe("b");
    expect(chain.map((e) => e.id)).not.toContain("a");
  });
});

describe("seals and shelves", () => {
  it("seal complete only when all read", () => {
    expect(sealFor(entries, ["a"], ["physics", "light", "shadows"]).complete).toBe(false);
    expect(sealFor(entries, ["a", "b"], ["physics", "light", "shadows"]).complete).toBe(true);
  });
  it("shelf progress counts per science", () => {
    const shelves = shelfProgress(entries, ["a", "c"]);
    expect(shelves.find((s) => s.scienceId === "physics")).toMatchObject({ total: 3, read: 1 });
  });
});

describe("ramadanArc", () => {
  it("maps hijri dates", () => {
    expect(ramadanArc(9, 3)).toBe("beginning");
    expect(ramadanArc(9, 15)).toBe("middle");
    expect(ramadanArc(9, 27)).toBe("last-ten");
    expect(ramadanArc(10, 1)).toBe("eid");
    expect(ramadanArc(4, 4)).toBe("outside");
  });
});

describe("chunkKeys sync batching", () => {
  it("chunks >300 keys", () => {
    const keys = Array.from({ length: 571 }, (_, i) => `k${i}`);
    const chunks = chunkKeys(keys, 300);
    expect(chunks.map((c) => c.length)).toEqual([300, 271]);
  });
});
