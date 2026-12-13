import { Component, useEffect, useState, type ReactNode } from "react";
import type { Entry } from "../lib/types";
import { href } from "../lib/router";
import { fmtNum, t, type LangCode } from "../lib/i18n";
import { scienceName } from "../lib/i18n-taxonomy";
import { entryExplanation, entryTitle, useLocaleContent } from "../lib/locale-content";
import { taxonomy } from "../lib/taxonomy";
import {
  dailyPick, hijriToday, ramadanArc, sealFor, shelfProgress, tomorrowPick,
} from "../lib/engage";

/** Bulletproof: one broken route/card never kills the whole app. */
export class ErrorBoundary extends Component<
  { lang: LangCode; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    const { lang } = this.props;
    return (
      <div className="panel empty-state" role="alert">
        <h2 className="lesson-title">{t(lang, "errorTitle")}</h2>
        <p className="muted">{t(lang, "errorBody")}</p>
        <button className="btn-gold" onClick={() => this.setState({ failed: false })}>
          {t(lang, "retry")}
        </button>
      </div>
    );
  }
}

export function RamadanArcBanner({ lang }: { lang: LangCode }) {
  const hijri = hijriToday();
  if (!hijri) return null;
  const arc = ramadanArc(hijri.month, hijri.day);
  if (arc === "outside") return null;
  const key = arc === "beginning" ? "ramadanBeginning"
    : arc === "middle" ? "ramadanMiddle"
    : arc === "last-ten" ? "ramadanLastTen" : "eidLanding";
  return (
    <div className="panel arc-banner" role="status">
      <span aria-hidden="true">☪</span> {t(lang, key)}
    </div>
  );
}

export function DailyHero({ entries, bookmarks, readIds, lang }: {
  entries: Entry[]; bookmarks: string[]; readIds: string[]; lang: LangCode;
}) {
  const locale = useLocaleContent(lang);
  const pick = dailyPick(entries, bookmarks, readIds);
  const tomorrow = tomorrowPick(entries, bookmarks, readIds);
  if (!pick) return null;
  return (
    <section className="panel daily-hero" aria-label={t(lang, "dailyCard")}>
      <div className="science-box__label">{t(lang, "dailyCard")}</div>
      <h2 className="daily-hero__title">{entryTitle(locale, pick)}</h2>
      <p className="muted">{t(lang, "dailyCardSub")}</p>
      <p className="daily-hero__excerpt">{entryExplanation(locale, pick)}</p>
      <a className="btn-gold" href={href.entry(pick.id)}>{t(lang, "openCard")}</a>
      {tomorrow && tomorrow.id !== pick.id && (
        <p className="muted tomorrow-teaser">
          {t(lang, "tomorrowTeaser")}: {entryTitle(locale, tomorrow)}
        </p>
      )}
    </section>
  );
}

export function Shelves({ entries, readIds, lang, onInstallPack, installedPacks }: {
  entries: Entry[]; readIds: string[]; lang: LangCode;
  onInstallPack?: (scienceId: string) => Promise<void>;
  installedPacks?: string[];
}) {
  const shelves = shelfProgress(entries, readIds);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const visibleSciences = showAll ? taxonomy.sciences : taxonomy.sciences.slice(0, 6);
  return (
    <section className="panel shelves" aria-label={t(lang, "shelves")}>
      <div className="science-box__label">{t(lang, "shelves")}</div>
      {error && <p className="pending-note" role="alert">{error}</p>}
      <div className="shelf-grid">
        {visibleSciences.map((science) => {
          const shelf = shelves.find((s) => s.scienceId === science.id);
          const installed = installedPacks?.includes(science.id);
          return (
            <div key={science.id} className="shelf">
              <a href={href.science(science.id)} className="shelf__name">
                {scienceName(lang, science.id, science.name)}
              </a>
              <div className="shelf__bar" role="progressbar"
                aria-valuenow={shelf?.pct ?? 0} aria-valuemin={0} aria-valuemax={100}
                aria-label={scienceName(lang, science.id, science.name)}>
                <span style={{ width: `${shelf?.pct ?? 0}%` }} />
              </div>
              <span className="muted shelf__meta">
                {t(lang, "shelfProgress", { done: shelf?.read ?? 0, total: shelf?.total ?? 0 })}
                {" · "}<bdi dir="ltr" className="bidi-num">{fmtNum(lang, shelf?.pct ?? 0)}%</bdi>
              </span>
              {onInstallPack && !installed && (
                <button
                  className="chip shelf__install" disabled={busy === science.id}
                  onClick={async () => {
                    setBusy(science.id); setError(null);
                    try { await onInstallPack(science.id); }
                    catch { setError(t(lang, "packChecksumError")); }
                    finally { setBusy(null); }
                  }}
                >
                  {busy === science.id ? t(lang, "packInstalling") : t(lang, "installPack")}
                </button>
              )}
              {installed && <span className="chip is-active">{t(lang, "packInstalled")}</span>}
            </div>
          );
        })}
      </div>
      {taxonomy.sciences.length > 6 && (
        <button type="button" className="btn-outline-gold btn-block" onClick={() => setShowAll((v) => !v)}>
          {showAll ? t(lang, "showFewerShelves") : t(lang, "showAllShelves", { n: taxonomy.sciences.length })}
        </button>
      )}
      <p className="muted">{t(lang, "offlinePackNote")}</p>
    </section>
  );
}

export function SealBadge({ entries, readIds, pathPrefix, lang, scope }: {
  entries: Entry[]; readIds: string[]; pathPrefix: string[];
  lang: LangCode; scope: "topic" | "subcategory";
}) {
  const seal = sealFor(entries, readIds, pathPrefix);
  if (seal.total === 0) return null;
  return (
    <p className={`seal-row${seal.complete ? " is-complete" : ""}`} role="status">
      <span className="seal-medal" aria-hidden="true">{seal.complete ? "✦" : "○"}</span>
      {seal.complete
        ? t(lang, scope === "topic" ? "topicComplete" : "subcategoryComplete")
        : `${t(lang, "shelfProgress", { done: seal.done, total: seal.total })}`}
    </p>
  );
}

export function PrivacyPanel({ lang, onExportAll }: {
  lang: LangCode; onExportAll: () => void;
}) {
  return (
    <section className="panel" aria-label={t(lang, "privacy")}>
      <div className="science-box__label">{t(lang, "privacy")}</div>
      <p className="muted">{t(lang, "privacyBody")}</p>
      <button className="btn-outline-gold" onClick={onExportAll}>
        {t(lang, "exportAllData")}
      </button>
    </section>
  );
}

/** Read-state hook: persisted read entry ids (seals/shelves/daily). */
export function useReadIds(): [string[], (id: string) => void] {
  const [readIds, setReadIds] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem("sci-qh-read") ?? "[]"); }
    catch { return []; }
  });
  const markRead = (id: string) => {
    setReadIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      try { localStorage.setItem("sci-qh-read", JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };
  useEffect(() => {
    import("../lib/store").then(({ kvGet }) =>
      kvGet<string[]>("readIds").then((saved) => {
        if (saved && saved.length > readIds.length) setReadIds(saved);
      }).catch(() => undefined),
    ).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return [readIds, markRead];
}
