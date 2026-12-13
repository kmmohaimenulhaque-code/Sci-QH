import type { Entry } from "./types";
import { rolloverDateKey } from "./engage";
import { entryReference } from "./taxonomy";
import { t, type LangCode } from "./i18n";

export const KEEPSAKE_ITEMS_KEY = "sci-qh-keepsake-items";
export const KEEPSAKE_NOTES_KEY = "sci-qh-keepsake-notes";
export const KEEPSAKE_START_KEY = "sci-qh-keepsake-start";
export const MAX_NOTE_LENGTH = 4000;

export interface KeepsakeItem {
  id: string;
  /** Night 1..30 */
  night: number;
  /** Rollover date key YYYY-MM-DD when added */
  addedDay: string;
}

export type KeepsakeNotes = Record<string, string>;

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, val: string): void {
  try {
    window.localStorage.setItem(key, val);
  } catch {
    /* ignore */
  }
}

function safeRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export function getKeepsakeStartDate(): string {
  return safeGet(KEEPSAKE_START_KEY) ?? "";
}

export function setKeepsakeStartDate(dateStr: string): void {
  const clean = dateStr.trim();
  if (!clean) safeRemove(KEEPSAKE_START_KEY);
  else safeSet(KEEPSAKE_START_KEY, clean);
}

/**
 * Compute Night 1..30 using 04:00 local rollover. If an optional user-set
 * Ramadan start date (YYYY-MM-DD) is configured, compute day offset from it;
 * otherwise map smoothly into 1..30 based on day-of-month or read count.
 */
export function currentKeepsakeNight(now: Date = new Date(), startDateStr: string = getKeepsakeStartDate()): number {
  const todayKey = rolloverDateKey(now, 4);
  if (/^\d{4}-\d{2}-\d{2}$/.test(startDateStr)) {
    const startMs = Date.parse(`${startDateStr}T00:00:00Z`);
    const todayMs = Date.parse(`${todayKey}T00:00:00Z`);
    if (Number.isFinite(startMs) && Number.isFinite(todayMs)) {
      const diffDays = Math.floor((todayMs - startMs) / 86400000);
      if (diffDays >= 0 && diffDays < 30) return diffDays + 1;
      if (diffDays >= 30) return 30;
      return 1;
    }
  }
  const day = Number(todayKey.slice(8, 10)) || 1;
  return ((day - 1) % 30) + 1;
}

export function loadKeepsakeItems(): KeepsakeItem[] {
  const raw = safeGet(KEEPSAKE_ITEMS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is KeepsakeItem =>
        Boolean(x) &&
        typeof x.id === "string" &&
        typeof x.night === "number" &&
        x.night >= 1 &&
        x.night <= 30 &&
        typeof x.addedDay === "string",
    );
  } catch {
    return [];
  }
}

export function saveKeepsakeItems(items: KeepsakeItem[]): void {
  safeSet(KEEPSAKE_ITEMS_KEY, JSON.stringify(items));
}

export function addToKeepsake(
  id: string,
  now: Date = new Date(),
  nightOverride?: number,
): KeepsakeItem[] {
  const items = loadKeepsakeItems();
  if (items.some((x) => x.id === id)) return items;
  const night = Math.min(30, Math.max(1, nightOverride ?? currentKeepsakeNight(now)));
  const next: KeepsakeItem[] = [...items, { id, night, addedDay: rolloverDateKey(now, 4) }];
  saveKeepsakeItems(next);
  return next;
}

export function removeFromKeepsake(id: string): KeepsakeItem[] {
  const next = loadKeepsakeItems().filter((x) => x.id !== id);
  saveKeepsakeItems(next);
  return next;
}

export function isInKeepsake(id: string): boolean {
  return loadKeepsakeItems().some((x) => x.id === id);
}

export function loadAllNotes(): KeepsakeNotes {
  const raw = safeGet(KEEPSAKE_NOTES_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: KeepsakeNotes = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string" && v.trim()) {
        out[k] = v.slice(0, MAX_NOTE_LENGTH);
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function getEntryNote(id: string): string {
  return loadAllNotes()[id] ?? "";
}

export function setEntryNote(id: string, text: string): KeepsakeNotes {
  const notes = loadAllNotes();
  const trimmed = text.slice(0, MAX_NOTE_LENGTH);
  if (!trimmed.trim()) {
    delete notes[id];
  } else {
    notes[id] = trimmed;
  }
  safeSet(KEEPSAKE_NOTES_KEY, JSON.stringify(notes));
  return notes;
}

export function deleteEntryNote(id: string): KeepsakeNotes {
  const notes = loadAllNotes();
  delete notes[id];
  safeSet(KEEPSAKE_NOTES_KEY, JSON.stringify(notes));
  return notes;
}

export function clearKeepsakeAndNotes(): void {
  safeRemove(KEEPSAKE_ITEMS_KEY);
  safeRemove(KEEPSAKE_NOTES_KEY);
  safeRemove(KEEPSAKE_START_KEY);
}

export interface NightGroup {
  night: number;
  entries: { entry: Entry; item: KeepsakeItem; note: string }[];
}

/** Group keepsake items + any extra read/noted entries by Night 1..30. */
export function groupKeepsakeByNight(
  entries: Entry[],
  items: KeepsakeItem[],
  notes: KeepsakeNotes,
): NightGroup[] {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const map = new Map<number, { entry: Entry; item: KeepsakeItem; note: string }[]>();

  for (const item of items) {
    const entry = byId.get(item.id);
    if (!entry) continue;
    const list = map.get(item.night) ?? [];
    list.push({ entry, item, note: notes[item.id] ?? "" });
    map.set(item.night, list);
  }

  return [...map.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([night, list]) => ({ night, entries: list }));
}

/** Build a private Markdown export of the Ramadan Study Keepsake. */
export function buildKeepsakeMarkdown(
  groups: NightGroup[],
  lang: LangCode,
  now: Date = new Date(),
): string {
  const dateStr = rolloverDateKey(now, 4);
  const lines: string[] = [
    `# ${t(lang, "keepsakeTitle")}`,
    "",
    `${t(lang, "keepsakePrivacy")}`,
    `Exported: ${dateStr}`,
    "",
    t(lang, "scopeLine"),
    "",
  ];

  for (const g of groups) {
    lines.push(`## Night ${g.night}`);
    lines.push("");
    for (const { entry, note } of g.entries) {
      const ref = entryReference(entry, lang);
      const ref0 = entry.hadith?.references[0];
      const gradeStr = ref0?.grade
        ? ` — ${ref0.grade} (${t(lang, "gradedBy", { scholar: ref0.gradedBy })})`
        : "";
      lines.push(`- **${entry.title}** (${ref}${gradeStr})`);
      if (note.trim()) {
        lines.push(`  - Note: ${note.trim().replace(/\r?\n/g, " ")}`);
      }
    }
    lines.push("");
  }

  lines.push("Corrections: github.com/kmmohaimenulhaque-code/sci-qh/issues");
  return lines.join("\n");
}

/** Build a private JSON backup of the Ramadan Study Keepsake. */
export function buildKeepsakeJsonBackup(
  items: KeepsakeItem[],
  notes: KeepsakeNotes,
  now: Date = new Date(),
): string {
  return JSON.stringify(
    {
      format: "sci-qh-keepsake-v1",
      exportedAt: rolloverDateKey(now, 4),
      scopeLine: "Parallel for reflection — not scientific proof.",
      corrections: "github.com/kmmohaimenulhaque-code/sci-qh/issues",
      startDate: getKeepsakeStartDate() || null,
      items,
      notes,
    },
    null,
    2,
  );
}
