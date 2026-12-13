import { describe, expect, it } from "vitest";
import {
  LANGUAGES, STRINGS, fmtAyahRef, fmtNum, isLangCode, isRtl, t, tCount,
} from "./i18n";
import { SCIENCE_IDS, SUBCATEGORY_IDS, scienceName, subcategoryName } from "./i18n-taxonomy";
import { taxonomy } from "./taxonomy";

describe("14 app languages", () => {
  it("has exactly the 14 required languages in picker order", () => {
    expect(LANGUAGES.map((l) => l.nativeName)).toEqual([
      "English", "Français", "العربية", "فارسی", "Español", "Português", "Deutsch",
      "Русский", "普通话", "हिन्दी", "اردو", "বাংলা", "Bahasa Indonesia", "日本語",
    ]);
  });

  it("every dictionary carries every English key, non-empty", () => {
    const keys = Object.keys(STRINGS.en);
    expect(keys.length).toBeGreaterThan(100);
    for (const { code } of LANGUAGES) {
      expect(Object.keys(STRINGS[code]).sort()).toEqual([...keys].sort());
      for (const key of keys) {
        expect(STRINGS[code][key as keyof typeof STRINGS.en].length).toBeGreaterThan(0);
      }
    }
  });

  it("placeholders match English in every language", () => {
    const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const { code } of LANGUAGES) {
      for (const key of Object.keys(STRINGS.en) as (keyof typeof STRINGS.en)[]) {
        expect(placeholders(STRINGS[code][key]), `${code}.${key}`)
          .toEqual(placeholders(STRINGS.en[key]));
      }
    }
  });

  it("Arabic, Farsi and Urdu are RTL", () => {
    expect(LANGUAGES.filter((l) => isRtl(l.code)).map((l) => l.code)).toEqual(["ar", "fa", "ur"]);
  });

  it("validates language codes", () => {
    expect(isLangCode("ur")).toBe(true);
    expect(isLangCode("xx")).toBe(false);
    expect(isLangCode(undefined)).toBe(false);
  });
});

describe("native numerals", () => {
  it("formats counts in native digits where standard", () => {
    expect(fmtNum("bn", 515)).toBe("৫১৫");
    expect(fmtNum("ar", 515)).toBe("٥١٥");
    expect(fmtNum("hi", 515)).toBe("५१५");
    expect(fmtNum("ur", 515)).toBe("۵۱۵");
    expect(fmtNum("fa", 515)).toBe("۵۱۵");
    expect(fmtNum("en", 515)).toBe("515");
  });

  it("formats ayah refs with native numerals", () => {
    expect(fmtAyahRef("bn", 55, 7, 9)).toBe("৫৫:৭–৯");
    expect(fmtAyahRef("ar", 2, 255, 255)).toBe("٢:٢٥٥");
    expect(fmtAyahRef("en", 23, 12, 14)).toBe("23:12–14");
  });

  it("t() formats numeric params, tCount picks singular", () => {
    expect(t("bn", "entriesOnDevice", { n: 515 })).toContain("৫১৫");
    expect(tCount("en", "resultsCount", 1)).toBe("1 result");
    expect(tCount("en", "resultsCount", 3)).toBe("3 results");
  });
});

describe("taxonomy labels", () => {
  it("covers all 12 sciences and 49 subcategories in every non-English language", () => {
    expect(SCIENCE_IDS).toHaveLength(12);
    expect(SUBCATEGORY_IDS).toHaveLength(49);
    for (const { code } of LANGUAGES) {
      if (code === "en") continue;
      for (const science of taxonomy.sciences) {
        expect(scienceName(code, science.id, science.name)).not.toBe(science.name);
        for (const sub of science.subcategories) {
          expect(subcategoryName(code, sub.id, sub.name)).not.toBe(sub.name);
        }
      }
    }
  });
});
