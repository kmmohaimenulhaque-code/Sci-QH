// Chunked QR transfer: zlib/deflate with Adler-32 integrity (fflate) + base64url, framed as
// `QS1|session|i|n|chunk` (1-based i). Small payloads fit a single frame.
import { unzlibSync, zlibSync } from "fflate";
import QRCode from "qrcode";

export const QR_PREFIX = "QS1";
/** Base64url chars per frame — comfortably scannable at QR error level M. */
export const DEFAULT_CHUNK_SIZE = 700;
export const MAX_FRAMES = 250;

export function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    bin += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function base64UrlToBytes(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function newSessionId(): string {
  const buf = new Uint8Array(3);
  crypto.getRandomValues(buf);
  return [...buf].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Encode arbitrary text into one or more QS1 frames. */
export function encodeToFrames(
  text: string,
  opts: { chunkSize?: number; sessionId?: string } = {},
): string[] {
  const chunkSize = opts.chunkSize ?? DEFAULT_CHUNK_SIZE;
  const session = opts.sessionId ?? newSessionId();
  const compressed = zlibSync(new TextEncoder().encode(text), { level: 9 });
  const payload = bytesToBase64Url(compressed);
  const chunks: string[] = [];
  for (let i = 0; i < payload.length; i += chunkSize) chunks.push(payload.slice(i, i + chunkSize));
  if (chunks.length === 0) chunks.push("");
  if (chunks.length > MAX_FRAMES) {
    throw new Error(`Payload too large for QR transfer (${chunks.length} frames, max ${MAX_FRAMES}). Use a .qscience file instead.`);
  }
  return chunks.map((chunk, i) => `${QR_PREFIX}|${session}|${i + 1}|${chunks.length}|${chunk}`);
}

export interface ParsedFrame { session: string; index: number; total: number; chunk: string }

export function parseFrame(frame: string): ParsedFrame | null {
  const parts = frame.trim().split("|");
  if (parts.length !== 5 || parts[0] !== QR_PREFIX) return null;
  const index = Number(parts[2]);
  const total = Number(parts[3]);
  if (!parts[1] || !Number.isInteger(index) || !Number.isInteger(total)) return null;
  if (total < 1 || total > MAX_FRAMES || index < 1 || index > total) return null;
  if (!/^[A-Za-z0-9_-]*$/.test(parts[4])) return null;
  return { session: parts[1], index, total, chunk: parts[4] };
}

export function isFrameText(text: string): boolean {
  return text.trim().split(/\s+/).some((t) => t.startsWith(`${QR_PREFIX}|`));
}

export interface ReassembleResult {
  ok: boolean;
  text?: string;
  received: number;
  total: number;
  missing: number[];
  error?: string;
}

/** Reassemble frames (any order, duplicates tolerated) back to the original text. */
export function reassembleFrames(frames: string[]): ReassembleResult {
  const parsed: ParsedFrame[] = [];
  for (const f of frames) {
    // A pasted blob may contain several frames separated by whitespace/newlines.
    for (const token of f.trim().split(/\s+/)) {
      if (!token) continue;
      const p = parseFrame(token);
      if (!p) return { ok: false, received: 0, total: 0, missing: [], error: `Not a valid QS1 frame: "${token.slice(0, 24)}…"` };
      parsed.push(p);
    }
  }
  if (parsed.length === 0) return { ok: false, received: 0, total: 0, missing: [], error: "No QR frames found." };
  const { session, total } = parsed[0];
  const byIndex = new Map<number, string>();
  for (const p of parsed) {
    if (p.session !== session || p.total !== total) {
      return { ok: false, received: byIndex.size, total, missing: [], error: "Frames come from different QR sessions — paste frames from one share only." };
    }
    const prev = byIndex.get(p.index);
    if (prev !== undefined && prev !== p.chunk) {
      return { ok: false, received: byIndex.size, total, missing: [], error: `Frame ${p.index} arrived with two different payloads.` };
    }
    byIndex.set(p.index, p.chunk);
  }
  const missing: number[] = [];
  for (let i = 1; i <= total; i++) if (!byIndex.has(i)) missing.push(i);
  if (missing.length) {
    return { ok: false, received: byIndex.size, total, missing, error: `Missing frame${missing.length > 1 ? "s" : ""} ${missing.join(", ")} of ${total}.` };
  }
  try {
    const payload = Array.from({ length: total }, (_, i) => byIndex.get(i + 1)!).join("");
    const bytes = unzlibSync(base64UrlToBytes(payload));
    return { ok: true, text: new TextDecoder().decode(bytes), received: total, total, missing: [] };
  } catch {
    return { ok: false, received: byIndex.size, total, missing: [], error: "Frames reassembled but payload is corrupted (decompression failed)." };
  }
}

/** Render one frame as a QR data URL (ivory on obsidian-friendly colours). */
export async function frameToQrDataUrl(frame: string, size = 320): Promise<string> {
  return QRCode.toDataURL(frame, {
    errorCorrectionLevel: "M",
    width: size,
    margin: 2,
    color: { dark: "#14100a", light: "#f4ece0" },
  });
}
