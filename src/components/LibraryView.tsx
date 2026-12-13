import { useEffect, useMemo, useState } from "react";
import {
  LIBRARY_BOOKS, ayahsForSurah, fetchLibraryManifest, formatBytes, gradeBucket,
  installLibrary, libraryInstallRecord, loadLibraryAyahs, loadLibraryHadith,
  removeLibrary, searchLibraryHadith,
  type GradeBucket, type LibraryAyah, type LibraryHadith, type LibraryInstallRecord,
  type LibraryManifest, type ReviewTier,
} from "../lib/library";
import { href } from "../lib/router";
import { hydrateAyah, type HydrationResult } from "../lib/quran";
import { fmtNum, t, type LangCode } from "../lib/i18n";
import { UiIcon } from "./icons";

const BOOK_NAMES: Record<string, string> = {
  bukhari: "Sahih al-Bukhari", muslim: "Sahih Muslim", abudawud: "Sunan Abi Dawud",
  tirmidhi: "Jami' at-Tirmidhi", nasai: "Sunan an-Nasa'i", ibnmajah: "Sunan Ibn Majah",
};

/** Vault card: Complete Library size/counts, install w/ progress, remove. */
export function CompleteLibraryCard({ lang }: { lang: LangCode }) {
  const [manifest, setManifest] = useState<LibraryManifest | null>(null);
  const [record, setRecord] = useState<LibraryInstallRecord | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    libraryInstallRecord().then(setRecord).catch(() => setRecord(null));
    fetchLibraryManifest().then(setManifest).catch(() => setManifest(null));
  }, []);

  async function onInstall() {
    setBusy(true); setError(null); setProgress(0);
    try {
      const rec = await installLibrary({
        onProgress: (p) => setProgress(p.totalBytes ? p.loadedBytes / p.totalBytes : 0),
      });
      setRecord(rec);
    } catch (e) {
      setError(
        e instanceof Error && e.message.includes("checksum")
          ? t(lang, "libraryChecksumError")
          : t(lang, "libraryConnectError"),
      );
    } finally {
      setBusy(false); setProgress(null);
    }
  }

  async function onRemove() {
    setBusy(true);
    await removeLibrary();
    setRecord(null);
    setBusy(false);
  }

  const size = manifest ? formatBytes(manifest.totalGzipBytes) : "…";
  return (
    <div className="panel vault-card">
      <h2>{t(lang, "libraryTitle")}</h2>
      <p className="muted">{t(lang, "librarySub")}</p>
      <p className="muted">
        {manifest
          ? t(lang, "libraryCounts", { h: manifest.totalHadith, a: manifest.totalAyahs, size })
          : t(lang, "librarySize", { size })}
      </p>
      <p className="muted">{t(lang, "libraryTierNote")}</p>
      {error && <p className="muted" role="alert">{error}</p>}
      {record ? (
        <>
          <p className="vault-row">
            <span>{t(lang, "libraryInstalled")} · {fmtNum(lang, record.hadith)} + {fmtNum(lang, record.ayahs)}</span>
            <span className="gold-check"><UiIcon name="check" size={16} /></span>
          </p>
          <a className="btn-outline-gold btn-block" href={href.library}>
            <UiIcon name="book" size={16} /> {t(lang, "libraryOpen")}
          </a>
          <button className="btn-outline-gold btn-block" onClick={onRemove} disabled={busy}>
            {t(lang, "libraryRemove")}
          </button>
        </>
      ) : (
        <button className="btn-outline-gold btn-block" onClick={onInstall} disabled={busy}>
          <UiIcon name="download" size={16} />{" "}
          {progress !== null
            ? <span className="bidi-num" dir="ltr">{t(lang, "libraryDownloading", { pct: `${fmtNum(lang, Math.round(progress * 100))}%` })}</span>
            : t(lang, "libraryDownload")}
        </button>
      )}
      {progress !== null && (
        <div className="pack-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}>
          <div style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
      )}
    </div>
  );
}

function TierBadge({ tier }: { tier: ReviewTier }) {
  return <span className={`strength-badge tier-badge tier-badge--${tier}`}>{tier}</span>;
}

function HadithLibraryCard({ card, lang }: { card: LibraryHadith; lang: LangCode }) {
  const [open, setOpen] = useState(false);
  const bucket = gradeBucket(card);
  return (
    <article className="entry-card">
      <div className="entry-card__header">
        <span className="ref-badge">
          {card.r.map((r) => `${BOOK_NAMES[r[0]] ?? r[0]} ${fmtNum(lang, Number(r[1]) || 0)}`).join(" · ")}
        </span>
        <span className="entry-card__badges">
          {bucket !== "ungraded" && (
            <span className="strength-badge strength-badge--grade">{bucket.toUpperCase()}</span>
          )}
          <TierBadge tier={card.t} />
        </span>
      </div>
      <p dir="rtl" lang="ar" className="arabic-text">{open ? card.ar : `${card.ar.slice(0, 220)}…`}</p>
      <p>{open ? card.en : `${card.en.slice(0, 320)}…`}</p>
      {card.tp?.length ? <p className="muted">{card.tp.map((p) => p.join(" › ")).join(" · ")}</p> : null}
      {open && card.r.map((r, i) => (
        <p key={i} className="muted">
          <a href={r[4]} target="_blank" rel="noreferrer">{BOOK_NAMES[r[0]] ?? r[0]} {String(r[1])}</a>
          {r[3].length ? ` — ${r[3].map((g) => `${g[1]} (${g[0]})`).join(", ")}` : ""}
        </p>
      ))}
      {open && card.cs?.length ? <p className="muted">{card.cs.join(" · ")}</p> : null}
      <button className="btn-outline-gold" onClick={() => setOpen(!open)}>
        {open ? "−" : "+"}
      </button>
    </article>
  );
}

function AyahRow({ ayah, lang }: { ayah: LibraryAyah; lang: LangCode }) {
  const [hydration, setHydration] = useState<HydrationResult | null>(null);
  const [surah, num] = ayah.k.split(":").map(Number);
  async function onTap() {
    if (hydration) { setHydration(null); return; }
    setHydration(await hydrateAyah({ surah, ayahFrom: num, ayahTo: num, surahName: "" }, lang));
  }
  return (
    <div className="panel">
      <button className="btn-outline-gold" onClick={onTap}>
        {fmtNum(lang, surah)}:{fmtNum(lang, num)}
      </button>{" "}
      <TierBadge tier={ayah.t} />{" "}
      {ayah.tp?.length
        ? <span className="muted">{ayah.tp.map((p) => p.join(" › ")).join(" · ")}</span>
        : <span className="muted">{t(lang, "libraryNoTopic")}</span>}{" "}
      <a href={ayah.u} target="_blank" rel="noreferrer">quran.com</a>
      {!hydration && <p className="muted">{t(lang, "libraryTapAyah")}</p>}
      {hydration?.verses.map((v) => (
        <div key={v.ayah}>
          <p dir="rtl" lang="ar" className="arabic-text">{v.arabic}</p>
          <p>{v.translation}</p>
        </div>
      ))}
      {hydration && hydration.verses.length === 0 && <p className="muted">{hydration.message}</p>}
      {ayah.r && <p className="muted">{ayah.r}</p>}
    </div>
  );
}

/** Full library browse/search once installed; install card otherwise. */
export function LibraryView({ lang }: { lang: LangCode }) {
  const [record, setRecord] = useState<LibraryInstallRecord | null>(null);
  const [cards, setCards] = useState<LibraryHadith[]>([]);
  const [ayahs, setAyahs] = useState<LibraryAyah[]>([]);
  const [tab, setTab] = useState<"hadith" | "ayahs">("hadith");
  const [q, setQ] = useState("");
  const [book, setBook] = useState("all");
  const [grade, setGrade] = useState<GradeBucket | "all">("all");
  const [topic, setTopic] = useState<"all" | "science" | "no-topic">("all");
  const [tier, setTier] = useState<ReviewTier | "all">("all");
  const [surah, setSurah] = useState(1);
  const [limit, setLimit] = useState(50);

  useEffect(() => {
    (async () => {
      const rec = await libraryInstallRecord();
      setRecord(rec);
      if (rec) {
        setCards(await loadLibraryHadith());
        setAyahs(await loadLibraryAyahs());
      }
    })();
  }, []);

  const found = useMemo(
    () => searchLibraryHadith(cards, { q, book, grade, topic, tier }, limit),
    [cards, q, book, grade, topic, tier, limit],
  );
  const surahAyahs = useMemo(() => ayahsForSurah(ayahs, surah), [ayahs, surah]);

  if (!record) {
    return (
      <section>
        <h1 className="lesson-title">{t(lang, "libraryTitle")}</h1>
        <CompleteLibraryCard lang={lang} />
      </section>
    );
  }

  const select = (
    label: string, value: string, set: (v: string) => void, options: [string, string][],
  ) => (
    <label className="muted">
      {label}{" "}
      <select value={value} onChange={(e) => { set(e.target.value); setLimit(50); }}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );

  return (
    <section>
      <h1 className="lesson-title">{t(lang, "libraryTitle")}</h1>
      <p className="muted">
        {t(lang, "libraryCounts", {
          h: record.hadith, a: record.ayahs, size: formatBytes(record.bytes),
        })} · {t(lang, "libraryTierNote")}
      </p>
      <div className="filter-row" role="group">
        <button className={`filter-pill${tab === "hadith" ? " is-active" : ""}`}
          onClick={() => setTab("hadith")}>{t(lang, "filterHadith")}</button>
        <button className={`filter-pill${tab === "ayahs" ? " is-active" : ""}`}
          onClick={() => setTab("ayahs")}>{t(lang, "libraryBrowseAyahs")}</button>
      </div>

      {tab === "hadith" ? (
        <>
          <div className="search-bar">
            <UiIcon name="search" size={18} />
            <input type="search" value={q} placeholder={t(lang, "librarySearchPlaceholder")}
              aria-label={t(lang, "librarySearchPlaceholder")}
              onChange={(e) => { setQ(e.target.value); setLimit(50); }} />
          </div>
          <div className="filter-row">
            {select(t(lang, "libraryAllBooks"), book, setBook,
              [["all", t(lang, "libraryAllBooks")],
               ...LIBRARY_BOOKS.map((b) => [b, BOOK_NAMES[b]] as [string, string])])}
            {select(t(lang, "libraryGrade"), grade, (v) => setGrade(v as GradeBucket | "all"),
              [["all", t(lang, "filterAll")], ["sahih", "Sahih"], ["hasan", "Hasan"],
               ["daif", "Daif"], ["other", "—"], ["ungraded", "—"]])}
            {select(t(lang, "libraryTopicFilter"), topic, (v) => setTopic(v as typeof topic),
              [["all", t(lang, "filterAll")], ["science", t(lang, "libraryScienceOnly")],
               ["no-topic", t(lang, "libraryNoTopic")]])}
            {select(t(lang, "libraryTier"), tier, (v) => setTier(v as ReviewTier | "all"),
              [["all", t(lang, "filterAll")], ["qaf-verified", "qaf-verified"],
               ["qaf-sampled", "qaf-sampled"], ["auto-classified", "auto-classified"],
               ["no-topic-auto", "no-topic-auto"]])}
          </div>
          <p className="muted result-count">
            {t(lang, "libraryShowing", { shown: found.results.length, total: found.total })}
          </p>
          {found.total === 0
            ? <div className="panel empty-state"><p>{t(lang, "libraryNoResults")}</p></div>
            : found.results.map((c) => <HadithLibraryCard key={c.i} card={c} lang={lang} />)}
          {found.total > found.results.length && (
            <button className="btn-outline-gold btn-block" onClick={() => setLimit(limit + 50)}>
              {t(lang, "libraryShowing", { shown: found.results.length, total: found.total })} +
            </button>
          )}
        </>
      ) : (
        <>
          <div className="filter-row">
            {select(t(lang, "libraryBrowseAyahs"), String(surah),
              (v) => setSurah(Number(v)),
              Array.from({ length: 114 }, (_, i) =>
                [String(i + 1), t(lang, "librarySurah", { n: i + 1 })] as [string, string]))}
          </div>
          {surahAyahs.map((a) => <AyahRow key={a.k} ayah={a} lang={lang} />)}
        </>
      )}
    </section>
  );
}
