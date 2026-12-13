// Ramadan notification anchors + psychology layer.
//
// Anchors are local notifications scheduled from cached prayer times:
//   Suhoor Fajr-45m · Fajr card Fajr+20m · Iftar Maghrib-15m ·
//   Taraweeh Isha+90m · Last-third (opt-in, last 10 nights of Ramadan).
// Cap: max 4/day in Ramadan (last-third replaces Taraweeh), taper outside
// Ramadan to 1/day Fajr card + Friday hadith. Sound is suppressed inside
// the ±10m quiet window around prayer times. Permission is requested only
// from an explicit Settings toggle or after the first completed card —
// never on install.
//
// Web reality, stated honestly in the UI: browsers cannot guarantee
// delivery while the app is fully closed (no push server by design), so
// the scheduler arms timers whenever the app/PWA is alive and re-arms on
// visibility/online. In Tauri the notification plugin is used when present.
import type { Entry } from "./types";
import { addDays, dateInTz, wallTimeToEpoch, type DayTimes } from "./prayer";
import { kvGet, kvPut } from "./store";

export type AnchorId = "suhoor" | "fajr" | "iftar" | "taraweeh" | "lastThird";
export type SoundChoice = "signature" | "beep" | "silent";

export interface NotifyPrefs {
  enabled: boolean;
  anchors: Record<AnchorId, boolean>;
  sound: SoundChoice;
  /** Anchor picker (implementation intention) completed. */
  onboarded: boolean;
}

export interface AnchorEvent {
  id: AnchorId;
  /** Epoch ms to fire. */
  at: number;
  date: string; // location-tz date the anchor belongs to
  /** Sound suppressed (quiet window / silent choice applied later). */
  quiet: boolean;
  hijriDay: number;
  hijriMonth: number;
}

export const MAX_PER_DAY_RAMADAN = 4;

const MIN = 60_000;

function prayerEpochs(day: DayTimes, tz: string): Record<string, number> {
  return {
    fajr: wallTimeToEpoch(day.date, day.fajr, tz),
    sunrise: wallTimeToEpoch(day.date, day.sunrise, tz),
    dhuhr: wallTimeToEpoch(day.date, day.dhuhr, tz),
    asr: wallTimeToEpoch(day.date, day.asr, tz),
    maghrib: wallTimeToEpoch(day.date, day.maghrib, tz),
    isha: wallTimeToEpoch(day.date, day.isha, tz),
  };
}

export function isRamadan(day: DayTimes): boolean {
  return day.hijriMonth === 9;
}
export function isLastTenNights(day: DayTimes): boolean {
  return day.hijriMonth === 9 && day.hijriDay >= 21;
}

/** Last-third start: Maghrib + 2/3 of (next Fajr - Maghrib). */
export function lastThirdStart(day: DayTimes, nextDay: DayTimes | undefined, tz: string): number {
  const maghrib = wallTimeToEpoch(day.date, day.maghrib, tz);
  const fajrNext = nextDay
    ? wallTimeToEpoch(nextDay.date, nextDay.fajr, tz)
    : wallTimeToEpoch(addDays(day.date, 1), day.fajr, tz);
  return Math.round(maghrib + (2 / 3) * (fajrNext - maghrib));
}

/**
 * Pure anchor schedule for a set of cached days. `now` filters past events
 * when provided. Weekday for the Friday taper is taken in `tz`.
 */
export function buildAnchorSchedule(
  days: DayTimes[],
  prefs: NotifyPrefs,
  tz: string,
  now?: number,
): AnchorEvent[] {
  if (!prefs.enabled) return [];
  const events: AnchorEvent[] = [];
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  sorted.forEach((day, idx) => {
    const p = prayerEpochs(day, tz);
    const ramadan = isRamadan(day);
    const weekday = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" })
      .format(new Date(p.dhuhr));
    const wanted: { id: AnchorId; at: number }[] = [];
    if (ramadan) {
      if (prefs.anchors.suhoor) wanted.push({ id: "suhoor", at: p.fajr - 45 * MIN });
      if (prefs.anchors.fajr) wanted.push({ id: "fajr", at: p.fajr + 20 * MIN });
      if (prefs.anchors.iftar) wanted.push({ id: "iftar", at: p.maghrib - 15 * MIN });
      const lastThird = prefs.anchors.lastThird && isLastTenNights(day);
      if (lastThird) {
        wanted.push({ id: "lastThird", at: lastThirdStart(day, sorted[idx + 1], tz) });
      } else if (prefs.anchors.taraweeh) {
        wanted.push({ id: "taraweeh", at: p.isha + 90 * MIN });
      }
    } else {
      // Taper: one Fajr card daily, Friday hadith in the evening.
      if (prefs.anchors.fajr) wanted.push({ id: "fajr", at: p.fajr + 20 * MIN });
      if (weekday === "Fri" && prefs.anchors.taraweeh) {
        wanted.push({ id: "taraweeh", at: p.isha + 90 * MIN });
      }
    }
    const capped = wanted
      .sort((a, b) => a.at - b.at)
      .slice(0, ramadan ? MAX_PER_DAY_RAMADAN : 2);
    for (const w of capped) {
      const quiet = Object.values(p).some((t) => Math.abs(w.at - t) <= 10 * MIN);
      events.push({
        id: w.id, at: w.at, date: day.date, quiet,
        hijriDay: day.hijriDay, hijriMonth: day.hijriMonth,
      });
    }
  });
  return events
    .filter((e) => now == null || e.at > now)
    .sort((a, b) => a.at - b.at);
}

/* ---------------- streak + Ramadan map (psychology) ---------------- */

export interface ProgressState {
  /** Location-tz dates (YYYY-MM-DD) with a completed card. */
  completedDates: string[];
  /** Hijri year the map belongs to (Ramadan of that year). */
  mapHijriYear: number | null;
  /** Ramadan day numbers (1-30) completed, for the gold map. */
  mapDays: number[];
}

export const DEFAULT_PROGRESS: ProgressState = {
  completedDates: [], mapHijriYear: null, mapDays: [],
};

const PROGRESS_KEY = "notifyProgress";

export async function loadProgress(): Promise<ProgressState> {
  return (await kvGet<ProgressState>(PROGRESS_KEY)) ?? { ...DEFAULT_PROGRESS };
}

/** Nightly 04:00 local-time rollover: 00:00–03:59 counts toward the previous night. */
export function rolloverDateInTz(now: Date, tz: string, rolloverHour = 4): string {
  const shifted = new Date(now.getTime() - rolloverHour * 3_600_000);
  return dateInTz(shifted, tz);
}

export async function recordCardCompletion(
  tz: string,
  today?: DayTimes | null,
  now = new Date(),
): Promise<ProgressState> {
  const state = await loadProgress();
  const date = rolloverDateInTz(now, tz);
  if (!state.completedDates.includes(date)) state.completedDates.push(date);
  if (today && isRamadan(today)) {
    if (state.mapHijriYear !== today.hijriYear) {
      state.mapHijriYear = today.hijriYear;
      state.mapDays = [];
    }
    if (!state.mapDays.includes(today.hijriDay)) state.mapDays.push(today.hijriDay);
  }
  await kvPut(PROGRESS_KEY, state);
  return state;
}

/**
 * Streak ending today (or yesterday, still alive) with one mercy miss
 * forgiven per rolling 7 days — forgiving streaks retain, strict ones
 * cause quit-after-miss.
 */
export function streakWithMercy(completedDates: string[], today: string): number {
  const done = new Set(completedDates);
  let streak = 0;
  let mercyUsedAt: string | null = null;
  let cursor = done.has(today) ? today : addDays(today, -1);
  if (!done.has(cursor)) return 0;
  for (let i = 0; i < 400; i++) {
    if (done.has(cursor)) {
      streak++;
    } else if (mercyUsedAt == null || daysBetween(mercyUsedAt, cursor) >= 7) {
      mercyUsedAt = cursor; // forgiven miss, streak survives but does not grow
    } else {
      break;
    }
    cursor = addDays(cursor, -1);
  }
  return streak;
}

function daysBetween(a: string, b: string): number {
  const pa = Date.parse(`${a}T00:00:00Z`);
  const pb = Date.parse(`${b}T00:00:00Z`);
  return Math.abs(Math.round((pa - pb) / 86_400_000));
}

/* ---------------- card of the day (personalised, on-device) ---------------- */

function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Deterministic daily pick. Bookmarked sciences are weighted up (interest
 * inferred on-device only). Every ~5th day is a "deep cut": direct-mention
 * with a classical note — variable reward, predictable timing.
 */
export function pickCardOfDay(
  entries: Entry[],
  date: string,
  anchor: AnchorId,
  bookmarks: string[],
): Entry | null {
  if (entries.length === 0) return null;
  const wantType = anchor === "taraweeh" || anchor === "lastThird" ? "hadith" : "ayah";
  let pool = entries.filter((e) => e.type === wantType);
  if (pool.length === 0) pool = entries;
  const seed = hashSeed(`${date}:${anchor}`);
  const deepCut = seed % 5 === 0;
  if (deepCut) {
    const deep = pool.filter((e) => e.strength === "direct-mention" && e.classicalNote);
    if (deep.length > 0) pool = deep;
  }
  const favSciences = new Set(
    entries.filter((e) => bookmarks.includes(e.id)).map((e) => e.topicPath[0]),
  );
  const weighted: Entry[] = [];
  for (const e of pool) {
    weighted.push(e);
    if (favSciences.has(e.topicPath[0])) weighted.push(e, e); // 3x weight
  }
  return weighted[seed % weighted.length];
}

export function isDeepCutDay(date: string, anchor: AnchorId): boolean {
  return hashSeed(`${date}:${anchor}`) % 5 === 0;
}

/* ---------------- sound pack (WebAudio synth, no assets) ---------------- */

// Same motif (E5 -> G5 -> B5 pluck + chime tail), three energies.
const VARIANTS: Record<"fajr" | "iftar" | "taraweeh", { gain: number; gap: number; bright: number }> = {
  fajr: { gain: 0.12, gap: 0.22, bright: 0.4 },     // softest, slow attack
  iftar: { gain: 0.2, gap: 0.16, bright: 0.7 },      // warm
  taraweeh: { gain: 0.22, gap: 0.12, bright: 1 },    // bright
};

export function playAnchorSound(
  choice: SoundChoice,
  anchor: AnchorId,
  ctx?: AudioContext,
): void {
  if (choice === "silent") return;
  try {
    const ac = ctx ?? new AudioContext();
    const t0 = ac.currentTime + 0.02;
    if (choice === "beep") {
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.15, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.35);
      osc.connect(g).connect(ac.destination);
      osc.start(t0); osc.stop(t0 + 0.4);
      return;
    }
    const v = VARIANTS[anchor === "suhoor" || anchor === "fajr" ? "fajr"
      : anchor === "iftar" ? "iftar" : "taraweeh"];
    const notes = [659.25, 783.99, 987.77]; // E5 G5 B5
    notes.forEach((freq, i) => {
      const start = t0 + i * v.gap;
      // Pluck: triangle fundamental + sine harmonic, fast decay.
      for (const [type, mult, amp] of [["triangle", 1, 1], ["sine", 2, 0.35 * v.bright]] as const) {
        const osc = ac.createOscillator();
        const g = ac.createGain();
        osc.type = type;
        osc.frequency.value = freq * mult;
        g.gain.setValueAtTime(0.0001, start);
        g.gain.exponentialRampToValueAtTime(v.gain * amp, start + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 1.1);
        osc.connect(g).connect(ac.destination);
        osc.start(start); osc.stop(start + 1.2);
      }
    });
  } catch {
    /* audio unavailable — notification itself still shows */
  }
}

/* ---------------- delivery (web Notification / Tauri plugin) ---------------- */

export type PermissionState = "granted" | "denied" | "default" | "unsupported";

interface TauriInternals {
  invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
}
function tauri(): TauriInternals | null {
  const w = window as unknown as { __TAURI_INTERNALS__?: TauriInternals };
  return w.__TAURI_INTERNALS__ ?? null;
}

export function notificationPermission(): PermissionState {
  if (tauri()) return "default"; // resolved async in request/show paths
  if (typeof Notification === "undefined") return "unsupported";
  return Notification.permission;
}

/** Only ever called from an explicit user gesture (toggle / prompt). */
export async function requestNotificationPermission(): Promise<PermissionState> {
  const t = tauri();
  if (t) {
    try {
      const granted = await t.invoke("plugin:notification|is_permission_granted");
      if (granted === true) return "granted";
      const res = await t.invoke("plugin:notification|request_permission");
      return res === "granted" ? "granted" : "denied";
    } catch {
      return "unsupported";
    }
  }
  if (typeof Notification === "undefined") return "unsupported";
  return Notification.requestPermission();
}

export async function showAnchorNotification(opts: {
  title: string;
  body: string;
  url: string; // hash deep link, e.g. #/entry/<id>
  silent: boolean;
  sound: SoundChoice;
  anchor: AnchorId;
}): Promise<boolean> {
  const t = tauri();
  if (t) {
    try {
      await t.invoke("plugin:notification|notify", {
        options: { title: opts.title, body: opts.body },
      });
      if (!opts.silent) playAnchorSound(opts.sound, opts.anchor);
      return true;
    } catch {
      /* fall through to web path */
    }
  }
  if (typeof Notification === "undefined" || Notification.permission !== "granted") {
    return false;
  }
  const payload: NotificationOptions = {
    body: opts.body,
    tag: `sci-qh-${opts.anchor}`,
    silent: opts.silent || opts.sound === "silent",
    data: { url: opts.url },
  };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(opts.title, payload);
    else new Notification(opts.title, payload);
  } catch {
    try { new Notification(opts.title, payload); } catch { return false; }
  }
  // Signature synth plays when the app is alive; a closed-app notification
  // uses the OS sound (silent:false above) — stated in Settings copy.
  if (!opts.silent) playAnchorSound(opts.sound, opts.anchor);
  return true;
}

/* ---------------- scheduler (timers while app/PWA alive) ---------------- */

let timers: ReturnType<typeof setTimeout>[] = [];

export function armScheduler(
  events: AnchorEvent[],
  fire: (e: AnchorEvent) => void,
  now = Date.now(),
): void {
  clearScheduler();
  // Arm the next 48h; re-armed on open/visibility/online/settings change.
  for (const e of events) {
    const delay = e.at - now;
    if (delay <= 0 || delay > 48 * 3600_000) continue;
    timers.push(setTimeout(() => fire(e), delay));
  }
}

export function clearScheduler(): void {
  timers.forEach(clearTimeout);
  timers = [];
}
