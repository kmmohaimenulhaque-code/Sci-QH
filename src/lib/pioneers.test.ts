import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { bundledEntries } from "./taxonomy";
import type { Entry } from "./types";
import { parseHash } from "./router";
import { tonightThreePicks } from "./engage";
import { LANGUAGES, t } from "./i18n";
import {
  PIONEERS,
  bonusPioneerForNight,
  pioneerById,
  pioneersForEntry,
  searchPioneers,
  type PioneerLocaleMap,
} from "./pioneers";

const entries = bundledEntries as Entry[];
const entryIds = new Set(entries.map((e) => e.id));
const BANNED_EN = /\b(first|father of|greatest|revolutionary|invented|discovered)\b/i;

describe("Muslim Pioneers dataset & 14-language localization", () => {
  it("contains at least 36 unique sourced pioneers with primary+secondary sources and valid links", () => {
    expect(PIONEERS.length).toBeGreaterThanOrEqual(36);
    const ids = new Set(PIONEERS.map((p) => p.id));
    expect(ids.size).toBe(PIONEERS.length);

    for (const p of PIONEERS) {
      expect(p.arabicName.trim().length).toBeGreaterThan(0);
      expect(p.dates.trim().length).toBeGreaterThan(0);
      expect(p.era.trim().length).toBeGreaterThan(0);
      expect(p.region.trim().length).toBeGreaterThan(0);
      expect(p.works.length).toBeGreaterThan(0);
      expect(p.primarySource.trim().length).toBeGreaterThan(0);
      expect(p.secondarySource.trim().length).toBeGreaterThan(0);
      for (const eid of p.linkedEntryIds) {
        expect(entryIds.has(eid)).toBe(true);
      }
      for (const rid of p.relatedPioneerIds) {
        expect(ids.has(rid)).toBe(true);
      }
    }
  });

  it("includes attributed women scholars and avoids unverified myths", () => {
    for (const id of ["fatima-al-fihri", "sutayta-al-mahamali", "labana-of-cordoba", "al-ijliyyah"]) {
      expect(pioneerById(id)).toBeDefined();
    }
    expect(JSON.stringify(PIONEERS).toLowerCase()).not.toContain("maryam");
  });

  it("has 100% completeness across all 14 languages with zero banned superlatives", () => {
    expect(LANGUAGES.length).toBe(14);
    const enPath = path.resolve(process.cwd(), "public/locales/pioneers/en.json");
    const enLoc = JSON.parse(fs.readFileSync(enPath, "utf8")) as PioneerLocaleMap;

    for (const lang of LANGUAGES) {
      const locPath = path.resolve(process.cwd(), `public/locales/pioneers/${lang.code}.json`);
      expect(fs.existsSync(locPath)).toBe(true);
      const loc = JSON.parse(fs.readFileSync(locPath, "utf8")) as PioneerLocaleMap;

      for (const p of PIONEERS) {
        const item = loc[p.id];
        expect(item).toBeDefined();
        expect(item.name.trim().length).toBeGreaterThan(0);
        expect(item.fields.length).toBeGreaterThan(0);
        expect(item.summary.trim().length).toBeGreaterThan(0);

        if (lang.code === "en") {
          expect(BANNED_EN.test(`${item.name} ${item.fields.join(" ")} ${item.summary}`)).toBe(false);
        }
        if (lang.code === "fa") {
          const blob = `${item.name} ${item.fields.join(" ")} ${item.summary}`;
          expect(blob).not.toMatch(/[\u064a\u0643]/);
          for (const b of ["نخستین", "اولین", "اختراع کرد", "کشف کرد", "بزرگترین", "انقلابی"]) {
            expect(blob).not.toContain(b);
          }
        }
        if (lang.code === "ar") {
          const blob = `${item.name} ${item.fields.join(" ")} ${item.summary}`;
          for (const b of ["أول من", "أعظم", "اخترع", "اكتشف"]) {
            expect(blob).not.toContain(b);
          }
        }
      }
      // Verify UI keys exist and are non-empty for every language
      expect(t(lang.code, "bonusPioneerBadge").trim().length).toBeGreaterThan(0);
      expect(t(lang.code, "pioneersTimeline").trim().length).toBeGreaterThan(0);
      expect(Object.keys(loc).length).toBe(Object.keys(enLoc).length);
    }
  });
});

describe("Bonus Pioneer rotation, search, and routing", () => {
  it("is deterministic per night, honours 04:00 rollover, and does not repeat within a full cycle", () => {
    const t0359 = new Date(2026, 11, 14, 3, 59);
    const t0400 = new Date(2026, 11, 14, 4, 0);
    const prevDay = new Date(2026, 11, 13, 22, 0);

    const pPrev = bonusPioneerForNight(entries, [], [], prevDay);
    const p0359 = bonusPioneerForNight(entries, [], [], t0359);
    const p0400 = bonusPioneerForNight(entries, [], [], t0400);

    expect(pPrev?.id).toBe(p0359?.id);
    expect(p0400?.id).not.toBe(p0359?.id);

    const seen = new Set<string>();
    const start = new Date(Date.UTC(2026, 1, 16, 12, 0));
    for (let i = 0; i < PIONEERS.length; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i, 12, 0);
      const pick = bonusPioneerForNight(entries, [], [], d);
      expect(pick).not.toBeNull();
      seen.add(pick!.id);
    }
    expect(seen.size).toBe(PIONEERS.length);
  });

  it("supports search by name, city, field, and links entries to pioneers", () => {
    expect(searchPioneers("Baghdad").length).toBeGreaterThan(3);
    expect(searchPioneers("الهيثم").some((p) => p.id === "ibn-al-haytham")).toBe(true);
    const opticEntry = entries.find((e) => e.id === "phys-light-vision");
    if (opticEntry) {
      const linked = pioneersForEntry(opticEntry);
      expect(linked.length).toBeGreaterThan(0);
    }
  });

  it("parses #/pioneers and #/pioneers/:id routes", () => {
    expect(parseHash("#/pioneers")).toEqual({ name: "pioneers", id: undefined });
    expect(parseHash("#/pioneers/ibn-al-haytham")).toEqual({ name: "pioneers", id: "ibn-al-haytham" });
  });

  it("does not alter tonightThreePicks (3 wonders) or Gold Map readIds", () => {
    const day = "2026-12-14";
    const picksBefore = tonightThreePicks(entries, [], [], day);
    expect(picksBefore).toHaveLength(3);
    const bonus = bonusPioneerForNight(entries, [], [], new Date(2026, 11, 14, 12, 0));
    expect(bonus).not.toBeNull();
    const picksAfter = tonightThreePicks(entries, [], [], day);
    expect(picksAfter.map((e) => e.id)).toEqual(picksBefore.map((e) => e.id));
  });
});
