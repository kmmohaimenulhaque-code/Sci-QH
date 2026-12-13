// Live camera chunk collector: feeds decoded QR strings one at a time and
// tracks progress toward a complete QS1 session. Pure logic, unit-tested;
// the camera component only supplies strings.
import { parseFrame, reassembleFrames } from "./qr";

export type CollectorStatus =
  | "accepted"        // new frame stored, more needed
  | "duplicate"       // same frame seen again, ignored
  | "wrong-session"   // frame from a different share, ignored
  | "conflict"        // same index, different payload (tampered/misread), first kept
  | "invalid"         // not a QS1 frame and not a package payload
  | "complete"        // all frames collected and payload reassembled
  | "corrupted";      // all frames collected but payload failed integrity

export interface CollectorUpdate {
  status: CollectorStatus;
  received: number;
  total: number;
  missing: number[];
  /** Reassembled package text when status === "complete". */
  text?: string;
}

export class FrameCollector {
  private session: string | null = null;
  private total = 0;
  private byIndex = new Map<number, string>();
  private done = false;

  reset(): void {
    this.session = null;
    this.total = 0;
    this.byIndex.clear();
    this.done = false;
  }

  get received(): number {
    return this.byIndex.size;
  }

  get expectedTotal(): number {
    return this.total;
  }

  missing(): number[] {
    const out: number[] = [];
    for (let i = 1; i <= this.total; i++) if (!this.byIndex.has(i)) out.push(i);
    return out;
  }

  private update(status: CollectorStatus, text?: string): CollectorUpdate {
    return { status, received: this.received, total: this.total, missing: this.missing(), text };
  }

  /** Feed one decoded QR string. */
  add(raw: string): CollectorUpdate {
    const text = raw.trim();
    if (this.done) return this.update("duplicate");
    const frame = parseFrame(text);
    if (!frame) {
      // Single-frame raw package payload (a .qscience JSON in one QR).
      if (text.startsWith("{") && text.includes("qscience")) {
        this.done = true;
        this.total = 1;
        this.byIndex.set(1, text);
        return this.update("complete", text);
      }
      return this.update("invalid");
    }
    if (this.session === null) {
      this.session = frame.session;
      this.total = frame.total;
    } else if (frame.session !== this.session || frame.total !== this.total) {
      return this.update("wrong-session");
    }
    const prev = this.byIndex.get(frame.index);
    if (prev !== undefined) {
      return this.update(prev === frame.chunk ? "duplicate" : "conflict");
    }
    this.byIndex.set(frame.index, frame.chunk);
    if (this.byIndex.size < this.total) return this.update("accepted");
    // Complete set: reassemble through the same integrity path as paste.
    const frames = Array.from({ length: this.total }, (_, i) =>
      `QS1|${this.session}|${i + 1}|${this.total}|${this.byIndex.get(i + 1)}`);
    const result = reassembleFrames(frames);
    if (!result.ok || !result.text) return this.update("corrupted");
    this.done = true;
    return this.update("complete", result.text);
  }
}
