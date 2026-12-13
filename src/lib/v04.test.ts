import { describe, expect, it } from "vitest";
import { bundledEntries, normalizeArabicPersian, searchEntries } from "./taxonomy";
import {
  buildFridayIcs,
  fridayTafakkurPick,
  isFridayInRollover,
  rolloverDateKey,
  tonightThreePicks,
} from "./engage";
import { WAVE1_GEMS, isWave1Gem } from "./gems";
import { PIONEERS, pioneerName, pioneerSummary } from "./pioneers";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { LocaleContent } from "./locale-content";

describe("v0.4.x P1a-P4 features", () => {
  it("normalises Arabic/Persian variants and searches Farsi locale content", () => {
    expect(normalizeArabicPersian("كيميايي")).toBe("کیمیایی");
    const fa = JSON.parse(
      readFileSync(join(process.cwd(), "public", "locales", "fa.json"), "utf8"),
    ) as LocaleContent;
    const res = searchEntries(bundledEntries, "قرنطینه", fa);
    expect(res.some((e) => e.id === "med-quarantine-plague")).toBe(true);
  });

  it("P1b: all 6 Wave-1 Lesser-Known Signs exist in the 515 corpus", () => {
    const ids = new Set(bundledEntries.map((e) => e.id));
    expect(WAVE1_GEMS.length).toBeGreaterThanOrEqual(6);
    for (const g of WAVE1_GEMS) {
      expect(ids.has(g.id)).toBe(true);
    }
  });

  it("P2: rolloverDateKey uses 04:00 AM boundary and tonightThreePicks returns 3 deterministic distinct-science picks", () => {
    const before4 = new Date(2026, 11, 14, 3, 59, 0);
    const after4 = new Date(2026, 11, 14, 4, 0, 0);
    expect(rolloverDateKey(before4)).toBe("2026-12-13");
    expect(rolloverDateKey(after4)).toBe("2026-12-14");

    const picksA = tonightThreePicks(bundledEntries, [], [], "2026-12-14");
    const picksB = tonightThreePicks(bundledEntries, [], [], "2026-12-14");
    expect(picksA).toHaveLength(3);
    expect(picksA.map((p) => p.id)).toEqual(picksB.map((p) => p.id));
    expect(new Set(picksA.map((p) => p.topicPath[0])).size).toBe(3);
    expect(isWave1Gem(picksA[2].id)).toBe(true);
  });

  it("P3: Friday Tafakkur rollover and .ics generation", () => {
    // 2026-12-18 is a Friday
    const friMorning = new Date(2026, 11, 18, 8, 0, 0);
    const friBefore4 = new Date(2026, 11, 18, 2, 30, 0); // still Thursday night before 04:00
    expect(isFridayInRollover(friMorning)).toBe(true);
    expect(isFridayInRollover(friBefore4)).toBe(false);

    const pick = fridayTafakkurPick(bundledEntries, friMorning);
    expect(pick).not.toBeNull();
    expect(isWave1Gem(pick!.id)).toBe(true);
    const wedMorning = new Date(Date.UTC(2026, 11, 16, 8, 30, 0));
    const ics = buildFridayIcs(pick!, wedMorning);
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("DTSTAMP:20261216T083000Z");
    expect(ics).toContain("DTSTART:20261218T090000");
    expect(ics).toContain("RRULE:FREQ=WEEKLY;BYDAY=FR");
  });

  it("P4: Pioneers drawer has >= 36 attributed figures and zero banned superlatives", () => {
    expect(PIONEERS.length).toBeGreaterThanOrEqual(36);
    const banned = ["invented", "first ever", "father of", "predicted", "maryam al-asturlabi"];
    for (const p of PIONEERS) {
      const text = `${pioneerName(p)} ${pioneerSummary(p)}`.toLowerCase();
      for (const b of banned) {
        expect(text).not.toContain(b);
      }
    }
  });
});
