import { useEffect, useMemo, useRef, useState } from "react";
import type { Entry } from "../lib/types";
import { fmtNum, t, type LangCode } from "../lib/i18n";
import { href } from "../lib/router";
import { entryReference } from "../lib/taxonomy";
import { entryTitle, useLocaleContent } from "../lib/locale-content";
import { rolloverDateKey } from "../lib/engage";
import {
  MAX_NOTE_LENGTH,
  buildKeepsakeJsonBackup,
  buildKeepsakeMarkdown,
  clearKeepsakeAndNotes,
  currentKeepsakeNight,
  deleteEntryNote,
  getKeepsakeStartDate,
  groupKeepsakeByNight,
  loadAllNotes,
  loadKeepsakeItems,
  removeFromKeepsake,
  setEntryNote,
  setKeepsakeStartDate,
  type KeepsakeItem,
  type KeepsakeNotes,
} from "../lib/keepsake";
import { THEMES, type ThemeId } from "../lib/theme";
import { pioneerName, pioneersForEntry, usePioneerLocale } from "../lib/pioneers";

interface Props {
  entries: Entry[];
  readIds: string[];
  lang: LangCode;
  theme: ThemeId;
  onThemeChange: (t: ThemeId) => void;
}

function downloadText(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function KeepsakeView({ entries, readIds, lang, theme, onThemeChange }: Props) {
  const locale = useLocaleContent(lang);
  const pioneerLoc = usePioneerLocale(lang);
  const [items, setItems] = useState<KeepsakeItem[]>(() => loadKeepsakeItems());
  const [notes, setNotes] = useState<KeepsakeNotes>(() => loadAllNotes());
  const [startDate, setStartDate] = useState<string>(() => getKeepsakeStartDate());
  const [savedNoticeId, setSavedNoticeId] = useState<string | null>(null);
  const timers = useRef<Record<string, number>>({});

  // Also include readIds / noted entries automatically on current night if not already present
  const effectiveItems = useMemo(() => {
    const out = [...items];
    const seen = new Set(out.map((x) => x.id));
    const night = currentKeepsakeNight(new Date(), startDate);
    const today = rolloverDateKey(new Date(), 4);
    for (const id of new Set([...readIds, ...Object.keys(notes)])) {
      if (!seen.has(id)) {
        out.push({ id, night, addedDay: today });
        seen.add(id);
      }
    }
    return out;
  }, [items, readIds, notes, startDate]);

  const groups = useMemo(
    () => groupKeepsakeByNight(entries, effectiveItems, notes),
    [entries, effectiveItems, notes],
  );

  useEffect(() => {
    return () => {
      for (const id of Object.keys(timers.current)) {
        window.clearTimeout(timers.current[id]);
      }
    };
  }, []);

  const handleNoteChange = (id: string, val: string) => {
    const bounded = val.slice(0, MAX_NOTE_LENGTH);
    setNotes((prev) => ({ ...prev, [id]: bounded }));
    if (timers.current[id]) window.clearTimeout(timers.current[id]);
    timers.current[id] = window.setTimeout(() => {
      setEntryNote(id, bounded);
      setSavedNoticeId(id);
    }, 250);
  };

  const handleDeleteNote = (id: string) => {
    setNotes(deleteEntryNote(id));
  };

  const handleRemoveItem = (id: string) => {
    setItems(removeFromKeepsake(id));
  };

  const handleStartDate = (val: string) => {
    setStartDate(val);
    setKeepsakeStartDate(val);
  };

  const handleDeleteAll = () => {
    if (!window.confirm(t(lang, "keepsakeDeleteConfirm"))) return;
    clearKeepsakeAndNotes();
    setItems([]);
    setNotes({});
    setStartDate("");
  };

  const todayKey = rolloverDateKey(new Date(), 4);

  return (
    <section className="keepsake-view">
      <div className="no-print">
        <a className="link-gold" href={href.home}>← {t(lang, "navHome")}</a>
      </div>

      <header className="keepsake-print-header">
        <h1 className="lesson-title">{t(lang, "keepsakeTitle")}</h1>
        <p className="muted">{t(lang, "keepsakeSub")}</p>
        <p className="muted keepsake-print-meta">
          {startDate
            ? `${startDate} · ${t(lang, "keepsakeNightLabel", { n: currentKeepsakeNight(new Date(), startDate) })}`
            : `${t(lang, "keepsakeNightLabel", { n: 1 })}–${fmtNum(lang, 30)}`}
        </p>
      </header>

      <div className="panel keepsake-privacy no-print">
        <p className="muted">{t(lang, "keepsakePrivacy")}</p>
      </div>

      <div className="panel no-print keepsake-controls">
        <div className="keepsake-row">
          <label className="muted" htmlFor="keepsake-start-date">{t(lang, "keepsakeStartDate")}</label>
          <div className="tonight-deck__actions">
            <input
              id="keepsake-start-date"
              type="date"
              className="halaqah-input"
              value={startDate}
              onChange={(e) => handleStartDate(e.target.value)}
            />
            {startDate && (
              <button type="button" className="chip" onClick={() => handleStartDate("")}>
                {t(lang, "keepsakeStartDateClear")}
              </button>
            )}
          </div>
        </div>

        <div className="keepsake-row">
          <span className="muted">{t(lang, "themeHeading")}</span>
          <div className="filter-row">
            {THEMES.map(({ id }) => (
              <button
                key={id}
                type="button"
                className={`filter-pill${theme === id ? " is-active" : ""}`}
                onClick={() => onThemeChange(id)}
              >
                {t(lang, id === "obsidian" ? "themeObsidian" : id === "calm" ? "themeCalm" : "themeIvory")}
              </button>
            ))}
          </div>
        </div>

        <div className="tonight-deck__actions">
          <button type="button" className="btn-gold" onClick={() => window.print()}>
            {t(lang, "keepsakePrint")}
          </button>
          <button
            type="button"
            className="btn-outline-gold"
            onClick={() =>
              downloadText(
                buildKeepsakeMarkdown(groups, lang),
                `ayat-science-keepsake-${todayKey}.md`,
                "text/markdown;charset=utf-8",
              )
            }
          >
            {t(lang, "keepsakeExportMd")}
          </button>
          <button
            type="button"
            className="btn-outline-gold"
            onClick={() =>
              downloadText(
                buildKeepsakeJsonBackup(effectiveItems, notes),
                `ayat-science-keepsake-${todayKey}.json`,
                "application/json;charset=utf-8",
              )
            }
          >
            {t(lang, "keepsakeExportJson")}
          </button>
          <button type="button" className="btn-outline-gold" onClick={handleDeleteAll}>
            {t(lang, "keepsakeDeleteAll")}
          </button>
        </div>
      </div>

      {groups.length === 0 ? (
        <div className="panel empty-state">
          <p className="muted">{t(lang, "keepsakeEmpty")}</p>
        </div>
      ) : (
        groups.map((g) => (
          <section key={g.night} className="panel keepsake-night">
            <h2 className="keepsake-night__title">
              {t(lang, "keepsakeNightLabel", { n: g.night })}
            </h2>
            <div className="keepsake-entries">
              {g.entries.map(({ entry, note }) => {
                const ref0 = entry.hadith?.references[0];
                const isExplicit = items.some((x) => x.id === entry.id);
                return (
                  <article key={entry.id} className="keepsake-entry">
                    <div className="halaqah-item__head">
                      <span className="ref-badge" dir="auto">{entryReference(entry, lang)}</span>
                      {ref0?.grade && (
                        <span className="strength-badge strength-badge--grade">
                          <bdi>{ref0.grade} · {t(lang, "gradedBy", { scholar: ref0.gradedBy })}</bdi>
                        </span>
                      )}
                    </div>
                    <h3 className="keepsake-entry__title">
                      <a href={href.entry(entry.id)}>{entryTitle(locale, entry)}</a>
                    </h3>
                    {pioneersForEntry(entry).length > 0 && (
                      <div className="related-chips no-print">
                        {pioneersForEntry(entry).slice(0, 3).map((p) => (
                          <a key={p.id} className="chip" href={href.pioneers(p.id)}>
                            {pioneerName(p, pioneerLoc)}
                          </a>
                        ))}
                      </div>
                    )}
                    <div className="keepsake-note-box">
                      <label className="muted no-print" htmlFor={`note-${entry.id}`}>
                        {t(lang, "keepsakeNoteLabel")}
                      </label>
                      <textarea
                        id={`note-${entry.id}`}
                        className="halaqah-input keepsake-textarea no-print"
                        rows={3}
                        maxLength={MAX_NOTE_LENGTH}
                        value={note}
                        placeholder={t(lang, "keepsakeNotePlaceholder")}
                        onChange={(e) => handleNoteChange(entry.id, e.target.value)}
                      />
                      {note.trim() && (
                        <p className="keepsake-note-print print-only" dir="auto">{note}</p>
                      )}
                      <div className="tonight-deck__actions no-print">
                        {savedNoticeId === entry.id && (
                          <span className="muted">{t(lang, "keepsakeNoteSaved")}</span>
                        )}
                        {note.trim() && (
                          <button type="button" className="chip" onClick={() => handleDeleteNote(entry.id)}>
                            {t(lang, "keepsakeNoteDelete")}
                          </button>
                        )}
                        {isExplicit && (
                          <button type="button" className="chip" onClick={() => handleRemoveItem(entry.id)}>
                            {t(lang, "keepsakeRemove")}
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ))
      )}

      <footer className="keepsake-footer">
        <p className="scope-line">{t(lang, "scopeLine")}</p>
        <p className="muted">
          <a href="https://github.com/kmmohaimenulhaque-code/sci-qh/issues" target="_blank" rel="noreferrer">
            github.com/kmmohaimenulhaque-code/sci-qh/issues
          </a>
        </p>
      </footer>
    </section>
  );
}
