import QRCode from "qrcode";
import type { Entry } from "./types";
import { base64UrlToBytes, bytesToBase64Url } from "./qr";

export const HALAQAH_MIN_ENTRIES = 2;
export const HALAQAH_MAX_ENTRIES = 10;

export interface HalaqahStarterPack {
  id: string;
  titleEn: string;
  titleBn: string;
  titleFa: string;
  entryIds: string[];
}

export const STARTER_HALAQAH_PACKS: HalaqahStarterPack[] = [
  {
    id: "light-and-balance",
    titleEn: "Light, Shadows & Balance",
    titleBn: "আলো, ছায়া ও ভারসাম্য",
    titleFa: "نور، سایه‌ها و تعادل",
    entryIds: [
      "physics-shadow-lengthening",
      "physics-vision-returns",
      "physics-darknesses-and-light",
      "physics-balance-mizan",
      "physics-full-measure-justice",
    ],
  },
  {
    id: "living-stewardship",
    titleEn: "Living World & Stewardship",
    titleBn: "জীবজগৎ ও পরিবেশ সুরক্ষা",
    titleFa: "جهان زنده و امانت‌داری",
    entryIds: [
      "eco-planting-tree",
      "biology-winds-pollinating-hijr",
      "biology-pollinated-palms",
      "biology-birds-wings-mulk",
      "biology-bird-young-returned",
      "eco-stagnant-water",
    ],
  },
  {
    id: "time-quarantine-matter",
    titleEn: "Timekeeping, Quarantine & Matter",
    titleBn: "সময়, কোয়ারেন্টাইন ও পদার্থ",
    titleFa: "تقویم، قرنطینه و ماده",
    entryIds: [
      "med-quarantine-plague",
      "maths-moon-stages-reckoning",
      "maths-twelve-months",
      "maths-crescent-sighting",
      "chemistry-clay-like-pottery",
      "chemistry-salt-dissolved-in-water",
    ],
  },
];

interface WirePack {
  t: string;
  ids: string[];
}

/** Encode lesson pack title (UTF-8 safe for Bangla/Arabic/Farsi) + ordered entry IDs into a URL-safe token. */
export function encodeHalaqahPack(title: string, ids: string[]): string {
  const cleanIds = [...new Set(ids.map((id) => id.trim()).filter(Boolean))].slice(0, HALAQAH_MAX_ENTRIES);
  const payload: WirePack = { t: title.trim() || "Halaqah Pack", ids: cleanIds };
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  return bytesToBase64Url(bytes);
}

export interface DecodedHalaqahPack {
  ok: boolean;
  title: string;
  entries: Entry[];
  invalidIds: string[];
  oversized: boolean;
  empty: boolean;
}

/** Decode a URL pack token against known entries, skipping invalid IDs safely. */
export function decodeHalaqahPack(token: string, allEntries: Entry[]): DecodedHalaqahPack {
  if (!token || !token.trim()) {
    return { ok: false, title: "", entries: [], invalidIds: [], oversized: false, empty: true };
  }
  try {
    const bytes = base64UrlToBytes(token.trim());
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Partial<WirePack>;
    const rawIds = Array.isArray(parsed.ids) ? parsed.ids.filter((x): x is string => typeof x === "string") : [];
    const deduped = [...new Set(rawIds.map((x) => x.trim()).filter(Boolean))];
    const oversized = deduped.length > HALAQAH_MAX_ENTRIES;
    const bounded = deduped.slice(0, HALAQAH_MAX_ENTRIES);

    const byId = new Map(allEntries.map((e) => [e.id, e]));
    const resolved: Entry[] = [];
    const invalidIds: string[] = [];
    for (const id of bounded) {
      const hit = byId.get(id);
      if (hit) resolved.push(hit);
      else invalidIds.push(id);
    }

    const title = typeof parsed.t === "string" && parsed.t.trim() ? parsed.t.trim() : "Halaqah Pack";
    const empty = resolved.length === 0;
    return {
      ok: !empty,
      title,
      entries: resolved,
      invalidIds,
      oversized,
      empty,
    };
  } catch {
    return { ok: false, title: "", entries: [], invalidIds: [], oversized: false, empty: true };
  }
}

export function halaqahShareUrl(title: string, ids: string[], origin = "https://sciqh.vercel.app"): string {
  const token = encodeHalaqahPack(title, ids);
  const base = origin.replace(/\/$/, "");
  return `${base}/#/halaqah/${token}`;
}

/** Generate a local QR code PNG data URL for any Halaqah pack URL (zero network calls). */
export async function generateHalaqahQrDataUrl(url: string): Promise<string> {
  return QRCode.toDataURL(url, {
    errorCorrectionLevel: "M",
    width: 280,
    margin: 2,
    color: { dark: "#0a0a0c", light: "#f4ece0" },
  });
}
