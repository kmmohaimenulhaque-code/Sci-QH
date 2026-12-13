import { describe, expect, it } from "vitest";
import type { Entry } from "./types";
import {
  applyImport, buildPackage, canonicalJSON, parsePackageText,
  previewImport, serializePackage, validatePackage, verifyChecksum,
} from "./package";

const ayahEntry: Entry = {
  id: "embryology-stages",
  type: "ayah",
  topicPath: ["biology", "human-body", "embryology"],
  title: "Stages of creation",
  strength: "clear-allusion",
  explanation: "Successive stages of development in the womb.",
  scienceCitations: ["Moore & Persaud, The Developing Human."],
  classicalNote: "Classical commentators read the stages sequentially (Ibn Kathir).",
  relatedIds: ["forty-days"],
  ayah: { surah: 23, ayahFrom: 12, ayahTo: 14, surahName: "Al-Mu'minun" },
  reviewerStatus: "verified",
};

const hadithEntry: Entry = {
  id: "forty-days",
  type: "hadith",
  topicPath: ["biology", "human-body", "embryology"],
  title: "Gathered for forty days",
  strength: "clear-allusion",
  explanation: "Early development gathered in the womb.",
  scienceCitations: [],
  relatedIds: ["embryology-stages"],
  hadith: {
    references: [{
      book: "Sahih al-Bukhari", number: "3208", datasetEdition: "eng-bukhari",
      datasetNumber: 3208, grade: "Sahih", gradedBy: "Sahih al-Bukhari (agreed upon)",
    }],
    english: "Public-domain translation placeholder.",
  },
  reviewerStatus: "verified",
};

describe("package round-trip", () => {
  it("builds, serializes, parses and verifies byte-identical entries", async () => {
    const pkg = await buildPackage([ayahEntry, hadithEntry], "topic", "Biology — Embryology");
    expect(pkg.format).toBe("qscience");
    expect(pkg.checksum).toMatch(/^[0-9a-f]{64}$/);
    expect(await verifyChecksum(pkg)).toBe(true);

    const parsed = await parsePackageText(serializePackage(pkg));
    expect(parsed.ok).toBe(true);
    expect(parsed.pkg?.entries).toEqual([ayahEntry, hadithEntry]);
    expect(canonicalJSON(parsed.pkg?.entries)).toBe(canonicalJSON([ayahEntry, hadithEntry]));
  });

  it("strips unknown fields on export so Quran text can never ride along", async () => {
    const dirty = { ...ayahEntry, rawQuranText: "should not ship" } as Entry;
    const pkg = await buildPackage([dirty], "card", "One card");
    expect(serializePackage(pkg)).not.toContain("should not ship");
    expect(pkg.entries[0]).toEqual(ayahEntry);
  });
});

describe("checksum tamper rejection", () => {
  it("rejects a package whose entries were edited after export", async () => {
    const pkg = await buildPackage([ayahEntry], "card", "One card");
    const tampered = JSON.parse(serializePackage(pkg));
    tampered.entries[0].explanation = "Edited after export.";
    const result = await parsePackageText(JSON.stringify(tampered));
    expect(result.ok).toBe(false);
    expect(result.errors.join(" ")).toMatch(/checksum/i);
  });

  it("rejects malformed JSON and wrong format", async () => {
    expect((await parsePackageText("not json")).ok).toBe(false);
    expect(validatePackage({ format: "other", entries: [] }).ok).toBe(false);
  });
});

describe("Quran-text smuggling guard", () => {
  it("rejects entries carrying Quran text fields", async () => {
    const pkg = await buildPackage([ayahEntry], "card", "One card");
    const smuggled = JSON.parse(serializePackage(pkg));
    smuggled.entries[0].ayah.arabic = "smuggled text";
    const result = validatePackage(smuggled);
    expect(result.ok).toBe(false);
    expect(result.errors.join(" ")).toMatch(/never Quran text|only surah\/ayah pointers/);
  });

  it("rejects invalid schema (bad strength, out-of-range surah)", async () => {
    const pkg = await buildPackage([ayahEntry], "card", "One card");
    const bad = JSON.parse(serializePackage(pkg));
    bad.entries[0].strength = "proof";
    bad.entries[0].ayah.surah = 200;
    expect(validatePackage(bad).ok).toBe(false);
  });
});

describe("import preview diff", () => {
  it("classifies new / duplicate / conflict", async () => {
    const changed = { ...hadithEntry, explanation: "A different explanation." };
    const brandNew = { ...ayahEntry, id: "brand-new-entry" };
    const pkg = await buildPackage([ayahEntry, changed, brandNew], "topic", "Mixed");
    const preview = previewImport(pkg, [ayahEntry, hadithEntry]);
    expect(preview.newEntries.map((e) => e.id)).toEqual(["brand-new-entry"]);
    expect(preview.duplicates.map((e) => e.id)).toEqual(["embryology-stages"]);
    expect(preview.conflicts.map((c) => c.incoming.id)).toEqual(["forty-days"]);
  });

  it("never overwrites a conflict without an explicit replace choice", async () => {
    const changed = { ...hadithEntry, explanation: "A different explanation." };
    const pkg = await buildPackage([changed], "card", "Changed");

    const kept = applyImport([hadithEntry], pkg);
    expect(kept.replaced).toBe(0);
    expect(kept.merged[0].explanation).toBe(hadithEntry.explanation);

    const replaced = applyImport([hadithEntry], pkg, { "forty-days": "replace" });
    expect(replaced.replaced).toBe(1);
    expect(replaced.merged[0].explanation).toBe("A different explanation.");
  });

  it("adds new entries and skips duplicates", async () => {
    const pkg = await buildPackage([ayahEntry, hadithEntry], "topic", "Both");
    const result = applyImport([ayahEntry], pkg);
    expect(result.added).toBe(1);
    expect(result.skipped).toBe(1);
    expect(result.merged).toHaveLength(2);
  });
});
