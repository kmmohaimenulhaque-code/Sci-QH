import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import entriesData from "../data/entries.json";
import taxonomyData from "../data/taxonomy.json";
import type { LocaleContent } from "./locale-content";

const LANGS = ["fr", "ar", "fa", "es", "pt", "de", "ru", "zh", "hi", "ur", "bn", "id", "ja"];
const entries = (entriesData as { entries: { id: string; classicalNote?: string }[] }).entries;
const topicIds = (
  taxonomyData as {
    sciences: { subcategories: { topics: { id: string }[] }[] }[];
  }
).sciences.flatMap((s) => s.subcategories.flatMap((c) => c.topics.map((t) => t.id)));

describe("curated locale content completeness", () => {
  it("has 148 topics and 515 curated entries", () => {
    expect(topicIds).toHaveLength(148);
    expect(entries).toHaveLength(515);
  });

  for (const lang of LANGS) {
    it(`${lang}: every topic and entry translated, classicalNote parity`, () => {
      const raw = readFileSync(join(process.cwd(), "public", "locales", `${lang}.json`), "utf8");
      const data = JSON.parse(raw) as LocaleContent;
      expect(Object.keys(data.topics).sort()).toEqual([...topicIds].sort());
      for (const id of topicIds) expect(data.topics[id]?.trim().length).toBeGreaterThan(0);
      expect(Object.keys(data.entries).sort()).toEqual(entries.map((e) => e.id).sort());
      for (const e of entries) {
        const loc = data.entries[e.id];
        expect(loc.title.trim().length).toBeGreaterThan(0);
        expect(loc.explanation.trim().length).toBeGreaterThan(0);
        expect(Boolean(loc.classicalNote)).toBe(Boolean(e.classicalNote));
      }
    });
  }
});
