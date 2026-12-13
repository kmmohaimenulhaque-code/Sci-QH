// Lazy per-language curated content: 148 topic names + 515 curated entry
// titles/explanations/classical notes, translated into the 12 non-English
// UI languages. Files live in public/locales/<lang>.json, fetched on first
// use of that language and runtime-cached by the service worker for
// offline use. Corpus/library entries are NOT in these files; they stay
// English with the localised honest label in the UI.
import { useEffect, useState } from "react";
import type { LangCode } from "./i18n";
import type { Entry } from "./types";

export interface LocaleEntry {
  title: string;
  explanation: string;
  classicalNote?: string;
}
export interface LocaleContent {
  topics: Record<string, string>;
  entries: Record<string, LocaleEntry>;
}

const cache = new Map<LangCode, LocaleContent | null>();
const inflight = new Map<LangCode, Promise<LocaleContent | null>>();

export function loadLocaleContent(lang: LangCode): Promise<LocaleContent | null> {
  if (lang === "en") return Promise.resolve(null);
  if (cache.has(lang)) return Promise.resolve(cache.get(lang) ?? null);
  const pending = inflight.get(lang);
  if (pending) return pending;
  const p = fetch(`/locales/${lang}.json`)
    .then((r) => (r.ok ? (r.json() as Promise<LocaleContent>) : null))
    .catch(() => null)
    .then((data) => {
      cache.set(lang, data);
      inflight.delete(lang);
      return data;
    });
  inflight.set(lang, p);
  return p;
}

/** React hook: returns locale content for lang, null while loading/English. */
export function useLocaleContent(lang: LangCode): LocaleContent | null {
  const [content, setContent] = useState<LocaleContent | null>(
    () => cache.get(lang) ?? null,
  );
  useEffect(() => {
    let cancelled = false;
    if (lang === "en") {
      setContent(null);
      return;
    }
    loadLocaleContent(lang).then((data) => {
      if (!cancelled) setContent(data);
    });
    return () => {
      cancelled = true;
    };
  }, [lang]);
  return content;
}

export function topicName(
  content: LocaleContent | null,
  id: string,
  fallback: string,
): string {
  return content?.topics[id] ?? fallback;
}

export function entryTitle(content: LocaleContent | null, entry: Entry): string {
  return content?.entries[entry.id]?.title ?? entry.title;
}

export function entryExplanation(
  content: LocaleContent | null,
  entry: Entry,
): string {
  return content?.entries[entry.id]?.explanation ?? entry.explanation;
}

export function entryClassicalNote(
  content: LocaleContent | null,
  entry: Entry,
): string | undefined {
  return content?.entries[entry.id]?.classicalNote ?? entry.classicalNote;
}

/** True when this entry's content is translated in the loaded locale. */
export function isTranslated(
  content: LocaleContent | null,
  entry: Entry,
): boolean {
  return Boolean(content?.entries[entry.id]);
}
