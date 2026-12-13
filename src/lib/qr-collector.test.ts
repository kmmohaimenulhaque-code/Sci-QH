import { describe, expect, it } from "vitest";
import { FrameCollector } from "./qr-collector";
import { encodeToFrames } from "./qr";

const payload = JSON.stringify({ format: "qscience", note: Array.from({length:400},(_,i)=>`w${(i*7919)%104729}`).join(" ") });

describe("FrameCollector (camera chunk collection)", () => {
  it("collects out-of-order frames and completes with exact payload", () => {
    const frames = encodeToFrames(payload, { chunkSize: 120, sessionId: "abc123" });
    expect(frames.length).toBeGreaterThan(2);
    const c = new FrameCollector();
    const shuffled = [...frames].reverse();
    let last = c.add(shuffled[0]);
    expect(last.status).toBe("accepted");
    expect(last.received).toBe(1);
    expect(last.total).toBe(frames.length);
    expect(last.missing).toHaveLength(frames.length - 1);
    for (const f of shuffled.slice(1)) last = c.add(f);
    expect(last.status).toBe("complete");
    expect(last.text).toBe(payload);
    expect(last.missing).toEqual([]);
  });

  it("tolerates duplicates without double-counting", () => {
    const frames = encodeToFrames(payload, { chunkSize: 120, sessionId: "abc123" });
    const c = new FrameCollector();
    expect(c.add(frames[0]).status).toBe("accepted");
    const dup = c.add(frames[0]);
    expect(dup.status).toBe("duplicate");
    expect(dup.received).toBe(1);
  });

  it("ignores frames from a wrong session", () => {
    const a = encodeToFrames(payload, { chunkSize: 120, sessionId: "aaaaaa" });
    const b = encodeToFrames(payload, { chunkSize: 120, sessionId: "bbbbbb" });
    const c = new FrameCollector();
    c.add(a[0]);
    const wrong = c.add(b[1]);
    expect(wrong.status).toBe("wrong-session");
    expect(wrong.received).toBe(1);
  });

  it("reports missing frame numbers precisely", () => {
    const frames = encodeToFrames(payload, { chunkSize: 120, sessionId: "abc123" });
    const c = new FrameCollector();
    c.add(frames[0]);
    const u = c.add(frames[2]);
    expect(u.missing).toContain(2);
    expect(u.missing).not.toContain(1);
    expect(u.missing).not.toContain(3);
  });

  it("flags a tampered chunk (same index, different payload) and keeps the first", () => {
    const frames = encodeToFrames(payload, { chunkSize: 120, sessionId: "abc123" });
    const c = new FrameCollector();
    c.add(frames[0]);
    const parts = frames[0].split("|");
    parts[4] = (parts[4][0] === "A" ? "B" : "A") + parts[4].slice(1);
    const u = c.add(parts.join("|"));
    expect(u.status).toBe("conflict");
    expect(u.received).toBe(1);
    // Original set still completes cleanly afterwards.
    let last = u;
    for (const f of frames.slice(1)) last = c.add(f);
    expect(last.status).toBe("complete");
    expect(last.text).toBe(payload);
  });

  it("rejects non-QS1 garbage as invalid", () => {
    const c = new FrameCollector();
    expect(c.add("https://example.com").status).toBe("invalid");
    expect(c.add("QS1|broken").status).toBe("invalid");
    expect(c.received).toBe(0);
  });

  it("accepts a single-frame raw .qscience JSON payload", () => {
    const c = new FrameCollector();
    const u = c.add(payload);
    expect(u.status).toBe("complete");
    expect(u.text).toBe(payload);
  });

  it("single QS1 frame completes immediately", () => {
    const frames = encodeToFrames("small", { sessionId: "abc123" });
    expect(frames).toHaveLength(1);
    const c = new FrameCollector();
    const u = c.add(frames[0]);
    expect(u.status).toBe("complete");
    expect(u.text).toBe("small");
  });

  it("reset clears session so a new share can start", () => {
    const a = encodeToFrames(payload, { chunkSize: 120, sessionId: "aaaaaa" });
    const b = encodeToFrames(payload, { chunkSize: 120, sessionId: "bbbbbb" });
    const c = new FrameCollector();
    c.add(a[0]);
    c.reset();
    expect(c.add(b[0]).status).toBe("accepted");
  });
});
