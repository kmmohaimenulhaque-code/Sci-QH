import { useEffect, useState } from "react";
import type { Entry } from "../lib/types";
import { href } from "../lib/router";
import { entryReference, STRENGTH_LABEL } from "../lib/taxonomy";
import { hydrateAyah, type HydrationResult, type Lang } from "../lib/quran";
import { UiIcon } from "./icons";

interface Props {
  entry: Entry;
  lang: Lang;
  onLangChange: (lang: Lang) => void;
  related: Entry[];
  bookmarked: boolean;
  onToggleBookmark: (id: string) => void;
}

/**
 * Mockup 03 entry card: reference badge, strength pill, RTL Arabic slot,
 * English/বাংলা toggle, science explanation box, citations, classical note,
 * related chips, share/bookmark. Ayah text hydrates from the device cache /
 * Content Sync proxy; until then an honest placeholder, never fake text.
 */
export function EntryCard({ entry, lang, onLangChange, related, bookmarked, onToggleBookmark }: Props) {
  const [hydration, setHydration] = useState<HydrationResult | null>(null);
  const [showSources, setShowSources] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (entry.type === "ayah" && entry.ayah) {
      setHydration(null);
      hydrateAyah(entry.ayah, lang).then((r) => { if (!cancelled) setHydration(r); });
    }
    return () => { cancelled = true; };
  }, [entry, lang]);

  const grade = entry.hadith?.references[0]?.grade;

  return (
    <article className="entry-card">
      <div className="entry-card__header">
        <span className="ref-badge">
          {entry.type === "ayah" && entry.ayah
            ? `SURAH ${entry.ayah.surah} : ${entry.ayah.ayahFrom}${entry.ayah.ayahTo !== entry.ayah.ayahFrom ? `–${entry.ayah.ayahTo}` : ""}`
            : entryReference(entry)}
        </span>
        <span className="entry-card__badges">
          {grade && (
            <span className="strength-badge strength-badge--grade">
              <UiIcon name="star" size={12} /> {grade.toUpperCase()}
              {entry.reviewerStatus === "verified" ? " (VERIFIED)" : ""}
            </span>
          )}
          <span className="strength-badge">{STRENGTH_LABEL[entry.strength]}</span>
        </span>
      </div>

      <h3 className="entry-card__title">{entry.title}</h3>
      {entry.type === "ayah" && entry.ayah && (
        <p className="entry-card__subref">Surah {entry.ayah.surahName} · {entry.ayah.surah}:{entry.ayah.ayahFrom}
          {entry.ayah.ayahTo !== entry.ayah.ayahFrom ? `–${entry.ayah.ayahTo}` : ""}</p>
      )}

      {entry.type === "ayah" ? (
        <>
          {hydration === null ? (
            <div className="arabic-placeholder">Checking this device's Content Sync cache…</div>
          ) : hydration.state === "ready" ? (
            <>
              <div className="arabic-block" dir="rtl" lang="ar">
                {hydration.verses.map((v) => (
                  <span key={v.ayah}>{v.arabic} <span className="ayah-marker">۝{v.ayah}</span> </span>
                ))}
              </div>
              <div className="lang-toggle" role="group" aria-label="Translation language">
                <button className={lang === "en" ? "is-active" : ""} onClick={() => onLangChange("en")}>English</button>
                <button className={lang === "bn" ? "is-active" : ""} onClick={() => onLangChange("bn")}>বাংলা</button>
              </div>
              {hydration.verses.some((v) => v.translation) ? (
                <p className={`translation-text${lang === "bn" ? " is-bengali" : ""}`}>
                  {hydration.verses.map((v) => v.translation).filter(Boolean).join(" ")}
                </p>
              ) : (
                <p className="translation-text translation-text--missing">
                  {lang === "bn" ? "বাংলা অনুবাদ এখনো সিঙ্ক হয়নি।" : "Translation not synced for this language yet."}
                </p>
              )}
            </>
          ) : (
            <div className="arabic-placeholder">
              <span className="arabic-placeholder__title">
                {hydration.state === "unconfigured"
                  ? "Ayah text not synced yet"
                  : hydration.state === "offline"
                    ? "Offline — ayah not on this device yet"
                    : "Ayah text not synced yet"}
              </span>
              <span>{hydration.message}</span>
              <span className="arabic-placeholder__note">
                Quran text is never bundled or shared in packs; it syncs to your own device via Quran Foundation Content Sync.
              </span>
            </div>
          )}
        </>
      ) : (
        <>
          {entry.hadith?.arabic ? (
            <div className="arabic-block" dir="rtl" lang="ar">{entry.hadith.arabic}</div>
          ) : (
            <div className="arabic-placeholder">
              <span className="arabic-placeholder__title">Reference only in this entry</span>
              <span>Arabic text is not bundled with this card; the references above are exact.</span>
            </div>
          )}
          {entry.hadith?.english && <p className="translation-text">{entry.hadith.english}</p>}
          {entry.hadith && (
            <ul className="hadith-refs">
              {entry.hadith.references.map((r) => (
                <li key={`${r.book}-${r.number}`}>
                  {r.book} {r.number} — {r.grade} ({r.gradedBy})
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <div className="science-box">
        <div className="science-box__label">Science Explanation</div>
        <p className="science-box__body">{entry.explanation}</p>
        {(entry.scienceCitations.length > 0 || entry.classicalNote) && (
          <>
            <button className="link-gold" onClick={() => setShowSources((s) => !s)}>
              Sources &amp; Scholarly Note {showSources ? "↑" : "→"}
            </button>
            {showSources && (
              <div className="sources">
                {entry.scienceCitations.length > 0 && (
                  <ul>{entry.scienceCitations.map((c, i) => <li key={i}>{c}</li>)}</ul>
                )}
                {entry.classicalNote && <p className="classical-note">{entry.classicalNote}</p>}
              </div>
            )}
          </>
        )}
      </div>

      {entry.reviewerStatus === "pending" && (
        <p className="pending-note">Reviewer status: pending — treat as a draft curation.</p>
      )}

      {related.length > 0 && (
        <div>
          <div className="related-label">Related Entries</div>
          <div className="related-chips">
            {related.map((r) => (
              <a key={r.id} className="related-chip" href={href.entry(r.id)}>{r.title}</a>
            ))}
          </div>
        </div>
      )}

      <div className="entry-card__actions">
        <a className="btn-outline-gold" href={href.shareCard(entry.id)}>
          <UiIcon name="share" size={16} /> Share
        </a>
        <button
          className={`btn-outline-gold${bookmarked ? " is-active" : ""}`}
          onClick={() => onToggleBookmark(entry.id)}
          aria-pressed={bookmarked}
        >
          <UiIcon name="bookmark" size={16} /> {bookmarked ? "Saved" : "Bookmark"}
        </button>
      </div>
    </article>
  );
}
