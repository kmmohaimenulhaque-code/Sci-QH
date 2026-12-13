import { beforeEach, describe, expect, it } from "vitest";
import { bundledEntries } from "./taxonomy";
import { encodeHalaqahPack, halaqahShareUrl } from "./halaqah";
import {
  MAX_NOTE_LENGTH,
  addToKeepsake,
  buildKeepsakeJsonBackup,
  buildKeepsakeMarkdown,
  clearKeepsakeAndNotes,
  currentKeepsakeNight,
  deleteEntryNote,
  getEntryNote,
  groupKeepsakeByNight,
  isInKeepsake,
  loadAllNotes,
  loadKeepsakeItems,
  removeFromKeepsake,
  setEntryNote,
  setKeepsakeStartDate,
} from "./keepsake";
import { DEFAULT_THEME, isThemeId, persistTheme, storedTheme } from "./theme";

// Simple in-memory localStorage polyfill for Node Vitest environment
const memStorage = (() => {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => { store.clear(); },
  };
})();

describe("Wave 3: Keepsake, Private Notes, Themes & Export", () => {
  beforeEach(() => {
    memStorage.clear();
    Object.defineProperty(globalThis, "window", {
      value: { localStorage: memStorage },
      configurable: true,
    });
  });

  it("note CRUD, persistence, and max length clamping", () => {
    setEntryNote("med-quarantine-plague", "Private reflection on quarantine.");
    expect(getEntryNote("med-quarantine-plague")).toBe("Private reflection on quarantine.");
    expect(loadAllNotes()["med-quarantine-plague"]).toBe("Private reflection on quarantine.");

    const longText = "a".repeat(MAX_NOTE_LENGTH + 500);
    setEntryNote("physics-shadow-lengthening", longText);
    expect(getEntryNote("physics-shadow-lengthening").length).toBe(MAX_NOTE_LENGTH);

    deleteEntryNote("med-quarantine-plague");
    expect(getEntryNote("med-quarantine-plague")).toBe("");
  });

  it("keepsake add/remove and 30-night grouping with 04:00 rollover", () => {
    setKeepsakeStartDate("2026-12-10");
    // Dec 14 at 03:30 AM -> rolls back to Dec 13 -> Night 4 (Dec 10 = Night 1)
    const before4 = new Date(2026, 11, 14, 3, 30, 0);
    const after4 = new Date(2026, 11, 14, 4, 30, 0);
    expect(currentKeepsakeNight(before4)).toBe(4);
    expect(currentKeepsakeNight(after4)).toBe(5);

    addToKeepsake("med-quarantine-plague", before4);
    addToKeepsake("physics-shadow-lengthening", after4);
    expect(isInKeepsake("med-quarantine-plague")).toBe(true);
    expect(loadKeepsakeItems()).toHaveLength(2);

    setEntryNote("med-quarantine-plague", "Note for night 4");
    const groups = groupKeepsakeByNight(bundledEntries, loadKeepsakeItems(), loadAllNotes());
    expect(groups.map((g) => g.night)).toEqual([4, 5]);
    expect(groups[0].entries[0].note).toBe("Note for night 4");

    removeFromKeepsake("physics-shadow-lengthening");
    expect(isInKeepsake("physics-shadow-lengthening")).toBe(false);
  });

  it("notes never leak into Halaqah or share URLs", () => {
    const secretNote = "MY_PRIVATE_RAMADAN_NOTE_XYZ";
    setEntryNote("med-quarantine-plague", secretNote);
    const token = encodeHalaqahPack("Study Circle", ["med-quarantine-plague", "physics-shadow-lengthening"]);
    const url = halaqahShareUrl("Study Circle", ["med-quarantine-plague", "physics-shadow-lengthening"]);
    expect(token).not.toContain(secretNote);
    expect(url).not.toContain(secretNote);
    expect(Buffer.from(token, "base64url").toString("utf8")).not.toContain(secretNote);
  });

  it("clearKeepsakeAndNotes deletes all local keepsake data", () => {
    addToKeepsake("med-quarantine-plague");
    setEntryNote("med-quarantine-plague", "Keep this private");
    setKeepsakeStartDate("2026-12-10");
    clearKeepsakeAndNotes();
    expect(loadKeepsakeItems()).toEqual([]);
    expect(loadAllNotes()).toEqual({});
  });

  it("theme persistence and unchanged obsidian default", () => {
    expect(DEFAULT_THEME).toBe("obsidian");
    expect(storedTheme()).toBe("obsidian");
    persistTheme("calm");
    expect(storedTheme()).toBe("calm");
    persistTheme("ivory");
    expect(storedTheme()).toBe("ivory");
    expect(isThemeId("unknown")).toBe(false);
  });

  it("Markdown and JSON exports include notes, scope line, grade attribution, and plain-text footer", () => {
    addToKeepsake("med-quarantine-plague", new Date(2026, 11, 14, 10, 0, 0), 3);
    setEntryNote("med-quarantine-plague", "Hadith reflection note");
    const groups = groupKeepsakeByNight(bundledEntries, loadKeepsakeItems(), loadAllNotes());
    const md = buildKeepsakeMarkdown(groups, "en", new Date(2026, 11, 14, 10, 0, 0));
    expect(md).toContain("Night 3");
    expect(md).toContain("Hadith reflection note");
    expect(md).toContain("Graded by");
    expect(md).toContain("Parallel for reflection — not scientific proof.");
    expect(md).toContain("github.com/kmmohaimenulhaque-code/sci-qh/issues");

    const jsonStr = buildKeepsakeJsonBackup(loadKeepsakeItems(), loadAllNotes());
    const parsed = JSON.parse(jsonStr);
    expect(parsed.format).toBe("sci-qh-keepsake-v1");
    expect(parsed.notes["med-quarantine-plague"]).toBe("Hadith reflection note");
    expect(parsed.corrections).toBe("github.com/kmmohaimenulhaque-code/sci-qh/issues");
  });
});
