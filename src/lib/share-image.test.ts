import { describe, expect, it } from "vitest";
import { excerpt, wrapText, type MeasureContext } from "./share-image";

/** Deterministic mock: every character (incl. spaces) is 10 units wide. */
const ctx: MeasureContext = {
  measureText: (text: string) => ({ width: Array.from(text).length * 10 }),
};

describe("wrapText", () => {
  it("keeps text that fits on one line", () => {
    expect(wrapText(ctx, "golden light", 200)).toEqual(["golden light"]);
  });

  it("wraps greedily at word boundaries", () => {
    // 11 chars per line: "the heavens" (11), then "and the" / "earth".
    expect(wrapText(ctx, "the heavens and the earth", 110)).toEqual([
      "the heavens",
      "and the",
      "earth",
    ]);
  });

  it("accepts a line exactly as wide as maxWidth", () => {
    expect(wrapText(ctx, "abcde fghij", 110)).toEqual(["abcde fghij"]);
    expect(wrapText(ctx, "abcde fghij", 109)).toEqual(["abcde", "fghij"]);
  });

  it("collapses runs of whitespace", () => {
    expect(wrapText(ctx, "  light   upon\tlight  ", 500)).toEqual([
      "light upon light",
    ]);
  });

  it("honours explicit newlines and keeps blank lines", () => {
    expect(wrapText(ctx, "first line\n\nsecond line", 500)).toEqual([
      "first line",
      "",
      "second line",
    ]);
  });

  it("hard-breaks a single word wider than maxWidth", () => {
    expect(wrapText(ctx, "abcdefghijklmno", 50)).toEqual([
      "abcde",
      "fghij",
      "klmno",
    ]);
  });

  it("lets following words join the last chunk of a broken word", () => {
    expect(wrapText(ctx, "abcdefgh ij", 50)).toEqual(["abcde", "fgh", "ij"]);
    expect(wrapText(ctx, "abcdefg hi", 50)).toEqual(["abcde", "fg hi"]);
  });

  it("flushes the current line before an over-wide word", () => {
    expect(wrapText(ctx, "hi abcdefghij", 50)).toEqual([
      "hi",
      "abcde",
      "fghij",
    ]);
  });

  it("wraps Arabic words by measured width", () => {
    // Each word is 3 chars = 30 units; two words + space = 70 > 60.
    expect(wrapText(ctx, "نور على نور على", 60)).toEqual([
      "نور",
      "على",
      "نور",
      "على",
    ]);
  });

  it("returns [] for empty text or non-positive width", () => {
    expect(wrapText(ctx, "", 100)).toEqual([]);
    expect(wrapText(ctx, "   \n  ", 100)).toEqual([]);
    expect(wrapText(ctx, "hello", 0)).toEqual([]);
    expect(wrapText(ctx, "hello", -10)).toEqual([]);
  });
});

describe("excerpt", () => {
  it("returns short text unchanged, whitespace normalised", () => {
    expect(excerpt("  Light   upon\nlight ", 100)).toBe("Light upon light");
  });

  it("returns text exactly at the limit unchanged", () => {
    expect(excerpt("1234567890", 10)).toBe("1234567890");
  });

  it("truncates at a word boundary with an ellipsis", () => {
    const result = excerpt("the heavens and the earth were joined", 20);
    expect(result).toBe("the heavens and…");
    expect(result.length).toBeLessThanOrEqual(20);
  });

  it("never exceeds maxChars", () => {
    const long = "word ".repeat(50).trim();
    for (const max of [2, 3, 7, 25, 100]) {
      expect(excerpt(long, max).length).toBeLessThanOrEqual(max);
    }
  });

  it("hard-cuts when there is no usable word boundary", () => {
    expect(excerpt("abcdefghijklmnop", 8)).toBe("abcdefg…");
    // A tiny first word must not waste the whole budget.
    expect(excerpt("a verylongwordindeed", 10)).toBe("a verylon…");
  });

  it("strips trailing punctuation before the ellipsis", () => {
    expect(excerpt("hello, world upon world", 11)).toBe("hello…");
  });

  it("handles degenerate limits", () => {
    expect(excerpt("hello world", 0)).toBe("");
    expect(excerpt("hello world", -5)).toBe("");
    expect(excerpt("hello world", 1)).toBe("…");
    expect(excerpt("", 10)).toBe("");
  });
});
