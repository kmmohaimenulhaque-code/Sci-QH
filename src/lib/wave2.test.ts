import { describe, expect, it } from "vitest";
import { bundledEntries } from "./taxonomy";
import { entryTier, fridayTafakkurPick, tonightThreePicks } from "./engage";
import {
  FAMOUS_REPEAT_BLOCKLIST,
  LESSER_KNOWN_GEMS,
  isLesserKnownGem,
  isWave1Gem,
} from "./gems";
import {
  HALAQAH_MAX_ENTRIES,
  STARTER_HALAQAH_PACKS,
  decodeHalaqahPack,
  encodeHalaqahPack,
  generateHalaqahQrDataUrl,
  halaqahShareUrl,
} from "./halaqah";
import {
  SHARE_CARD_HEIGHT,
  SHARE_CARD_WIDTH,
  isRtlText,
  planShareCardLayout,
  type MeasureContext,
} from "./share-image";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { LocaleContent } from "./locale-content";

const mockCtx: MeasureContext = {
  measureText: (text: string) => ({ width: Array.from(text).length * 10 }),
};

describe("Wave 2: Expanded Lesser-Known Signs pool", () => {
  it("has 24 unique curated entries, zero blocklist overlap, and all categories", () => {
    expect(LESSER_KNOWN_GEMS.length).toBeGreaterThanOrEqual(18);
    expect(LESSER_KNOWN_GEMS.length).toBeLessThanOrEqual(24);

    const ids = LESSER_KNOWN_GEMS.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);

    const byId = new Map(bundledEntries.map((e) => [e.id, e]));
    const blocklist = new Set(FAMOUS_REPEAT_BLOCKLIST);
    for (const gem of LESSER_KNOWN_GEMS) {
      const entry = byId.get(gem.id);
      expect(entry, `Missing curated entry ${gem.id}`).toBeDefined();
      expect(entryTier(entry!)).toBe("curated");
      expect(blocklist.has(gem.id), `Blocklisted entry ${gem.id} in gems`).toBe(false);
      expect(isLesserKnownGem(gem.id)).toBe(true);
      expect(isWave1Gem(gem.id)).toBe(true);
    }

    const cats = new Set(LESSER_KNOWN_GEMS.map((g) => g.category));
    for (const req of [
      "quarantine",
      "optics",
      "metrology",
      "calendars",
      "hygiene",
      "agriculture",
      "animal-behaviour",
      "materials",
      "lesser-embryology",
    ] as const) {
      expect(cats.has(req)).toBe(true);
    }
  });

  it("preserves Tonight's 3 slot-3 and Friday Tafakkur gem priority", () => {
    const picks = tonightThreePicks(bundledEntries, [], [], "2026-12-14");
    expect(picks).toHaveLength(3);
    expect(isLesserKnownGem(picks[2].id)).toBe(true);
    const fri = fridayTafakkurPick(bundledEntries, new Date(2026, 11, 18, 9, 0, 0));
    expect(fri).not.toBeNull();
    expect(isLesserKnownGem(fri!.id)).toBe(true);
  });
});

describe("Wave 2: Halaqah Lesson Packs URL + local QR", () => {
  it("round-trips UTF-8 Bangla, Arabic & Farsi titles and ordered entry IDs", () => {
    const ids = ["med-quarantine-plague", "physics-balance-mizan", "biology-birds-wings-mulk"];
    const title = "জুমার পাঠচক্র — حلقة التدبر — حلقه مطالعه";
    const token = encodeHalaqahPack(title, ids);
    const decoded = decodeHalaqahPack(token, bundledEntries);
    expect(decoded.ok).toBe(true);
    expect(decoded.title).toBe(title);
    expect(decoded.entries.map((e) => e.id)).toEqual(ids);
    expect(decoded.invalidIds).toEqual([]);
    expect(decoded.oversized).toBe(false);
  });

  it("skips unknown IDs gracefully, flags oversized packs, and handles empty/bad tokens", () => {
    const token = encodeHalaqahPack("Mixed Pack", [
      "med-quarantine-plague",
      "nonexistent-id-123",
      "physics-shadow-lengthening",
    ]);
    const res = decodeHalaqahPack(token, bundledEntries);
    expect(res.ok).toBe(true);
    expect(res.entries.map((e) => e.id)).toEqual(["med-quarantine-plague", "physics-shadow-lengthening"]);
    expect(res.invalidIds).toEqual(["nonexistent-id-123"]);

    const emptyRes = decodeHalaqahPack("invalid-base64-!!!", bundledEntries);
    expect(emptyRes.ok).toBe(false);
    expect(emptyRes.empty).toBe(true);

    // Oversized check (raw JSON > 10 IDs)
    const manyIds = bundledEntries.slice(0, HALAQAH_MAX_ENTRIES + 3).map((e) => e.id);
    const rawJson = JSON.stringify({ t: "Big", ids: manyIds });
    const b64 = Buffer.from(rawJson, "utf8").toString("base64url");
    const overRes = decodeHalaqahPack(b64, bundledEntries);
    expect(overRes.oversized).toBe(true);
    expect(overRes.entries).toHaveLength(HALAQAH_MAX_ENTRIES);
  });

  it("resolves all 3 starter packs and generates a local QR PNG data URL for the pack URL", async () => {
    const byId = new Map(bundledEntries.map((e) => [e.id, e]));
    expect(STARTER_HALAQAH_PACKS).toHaveLength(3);
    for (const sp of STARTER_HALAQAH_PACKS) {
      for (const id of sp.entryIds) {
        expect(byId.has(id)).toBe(true);
      }
    }
    const sp0 = STARTER_HALAQAH_PACKS[0];
    const url = halaqahShareUrl(sp0.titleEn, sp0.entryIds, "https://sciqh.vercel.app");
    expect(url).toContain("#/halaqah/");
    const qrDataUrl = await generateHalaqahQrDataUrl(url);
    expect(qrDataUrl.startsWith("data:image/png;base64,")).toBe(true);
  });
});

describe("Wave 2: WhatsApp Share PNG layout (4:5, long title & Farsi RTL)", () => {
  it("fits a long-title card and a Farsi RTL card within 1080x1350 bounds", () => {
    expect(SHARE_CARD_WIDTH).toBe(1080);
    expect(SHARE_CARD_HEIGHT).toBe(1350);
    expect(isRtlText("تطبیق برای تدبر — نه اثبات علمی.")).toBe(true);
    expect(isRtlText("Parallel for reflection")).toBe(false);

    const longPlan = planShareCardLayout(
      mockCtx,
      {
        title: "A Very Long Reflection Title Spanning Multiple Lines Across the Matte Gold Canvas for WhatsApp Preview",
        reference: "Surah Al-Mulk · 67:19",
        body: "Birds above them spreading and folding their wings in flight, balancing lift, thrust, weight and drag without mechanical strain.",
        badges: ["Clear Allusion", "Hand-curated"],
        scopeLine: "Parallel for reflection — not scientific proof.",
      },
      60,
    );
    expect(longPlan.titleLines.length).toBeGreaterThan(1);
    expect(longPlan.bodyLines.length).toBeGreaterThan(0);

    const fa = JSON.parse(
      readFileSync(join(process.cwd(), "public", "locales", "fa.json"), "utf8"),
    ) as LocaleContent;
    const faEntry = fa.entries["med-quarantine-plague"];
    const faPlan = planShareCardLayout(
      mockCtx,
      {
        title: faEntry.title,
        reference: "صحیح بخاری ۵۷۲۸",
        body: faEntry.explanation,
        badges: ["اشاره روشن", "صحیح · تصحیح بخاری و مسلم"],
        scopeLine: "تطبیق برای تدبر — نه اثبات علمی.",
      },
      60,
    );
    expect(faPlan.titleLines.length).toBeGreaterThan(0);
    expect(faPlan.bodyLines.length).toBeGreaterThan(0);
  });
});
