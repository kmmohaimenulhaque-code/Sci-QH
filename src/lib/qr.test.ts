import { describe, expect, it } from "vitest";
import { encodeToFrames, parseFrame, reassembleFrames } from "./qr";
import { buildPackage, serializePackage } from "./package";
import type { Entry } from "./types";

describe("QR chunk / reassemble", () => {
  it("round-trips a small payload in a single frame, byte-identical", () => {
    const text = "Ayat & Science — বাংলা — QS1 test payload";
    const frames = encodeToFrames(text, { sessionId: "a4f9c1" });
    expect(frames).toHaveLength(1);
    expect(frames[0]).toMatch(/^QS1\|a4f9c1\|1\|1\|[A-Za-z0-9_-]+$/);
    const result = reassembleFrames(frames);
    expect(result.ok).toBe(true);
    expect(result.text).toBe(text);
  });

  it("round-trips a large package across many frames, any order, with duplicates", async () => {
    const entry: Entry = {
      id: "big-entry", type: "ayah",
      topicPath: ["biology", "human-body", "embryology"],
      title: "Big entry", strength: "reflection",
      explanation: "Lorem ipsum dolor sit amet, consectetur adipiscing elit. ".repeat(60),
      scienceCitations: Array.from({ length: 20 }, (_, i) => `Citation number ${i} with some length to it.`),
      relatedIds: [],
      ayah: { surah: 23, ayahFrom: 12, ayahTo: 14, surahName: "Al-Mu'minun" },
      reviewerStatus: "pending",
    };
    const pkg = await buildPackage([entry], "card", "Big");
    const text = serializePackage(pkg);
    const frames = encodeToFrames(text, { chunkSize: 120, sessionId: "beef01" });
    expect(frames.length).toBeGreaterThan(3);
    frames.forEach((f, i) => {
      const parsed = parseFrame(f);
      expect(parsed?.index).toBe(i + 1);
      expect(parsed?.total).toBe(frames.length);
    });
    const shuffled = [...frames].reverse();
    shuffled.push(frames[0]); // duplicate tolerated
    const result = reassembleFrames(shuffled);
    expect(result.ok).toBe(true);
    expect(result.text).toBe(text);
  });

  // Deterministic pseudo-random text that does not compress to one frame.
  const noisy = Array.from({ length: 900 }, (_, i) =>
    String.fromCharCode(33 + ((i * 2654435761) % 90))).join("");

  it("accepts frames pasted as one whitespace-separated blob", () => {
    const frames = encodeToFrames(noisy, { chunkSize: 60, sessionId: "s1" });
    expect(frames.length).toBeGreaterThan(2);
    const result = reassembleFrames([frames.join("\n")]);
    expect(result.ok).toBe(true);
    expect(result.text).toBe(noisy);
  });

  it("reports missing frames honestly", () => {
    const frames = encodeToFrames(noisy, { chunkSize: 60, sessionId: "s2" });
    const result = reassembleFrames(frames.slice(1));
    expect(result.ok).toBe(false);
    expect(result.missing).toEqual([1]);
    expect(result.error).toMatch(/Missing frame 1/);
  });

  it("rejects mixed sessions and garbage", () => {
    const a = encodeToFrames("hello world hello", { chunkSize: 8, sessionId: "aaa" });
    const b = encodeToFrames("hello world hello", { chunkSize: 8, sessionId: "bbb" });
    expect(reassembleFrames([a[0], b[1]]).ok).toBe(false);
    expect(reassembleFrames(["not a frame"]).ok).toBe(false);
    expect(parseFrame("QS1|only|three")).toBeNull();
    expect(parseFrame("QS2|s|1|1|abc")).toBeNull();
  });

  it("rejects a corrupted payload", () => {
    const frames = encodeToFrames("integrity matters here", { sessionId: "c0ffee" });
    const parts = frames[0].split("|");
    parts[4] = "AAAA" + parts[4].slice(4); // corrupt the payload chunk, not the header
    const corrupted = parts.join("|");
    expect(reassembleFrames([corrupted]).ok).toBe(false);
  });
});
