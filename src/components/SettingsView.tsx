import { useEffect, useState } from "react";
import { href } from "../lib/router";
import type { Settings, SyncMeta } from "../lib/store";
import { getSyncMeta } from "../lib/store";
import { LANGUAGES, fmtDateTime, fmtDecimal, t, type LangCode } from "../lib/i18n";
import { UiIcon } from "./icons";
import { PrayerNotifySettings } from "./PrayerNotifySettings";
import type { PrayerNotifyState } from "../lib/usePrayerNotify";
import { THEMES, type ThemeId } from "../lib/theme";

interface Props {
  settings: Settings;
  onSettingsChange: (s: Settings) => void;
  pn: PrayerNotifyState;
  theme?: ThemeId;
  onThemeChange?: (t: ThemeId) => void;
}

/**
 * Dedicated Settings screen: 13-language picker (applies app-wide at once,
 * persisted, RTL for العربية/اردو), existing display option (Arabic font
 * size), sync-status shortcut to the Vault, and a disabled Notifications
 * row (coming soon — not built).
 */
export function SettingsView({ settings, onSettingsChange, pn, theme = "obsidian", onThemeChange }: Props) {
  const lang = settings.lang;
  const [meta, setMeta] = useState<SyncMeta | null>(null);

  useEffect(() => {
    getSyncMeta().then(setMeta).catch(() => undefined);
  }, []);

  const syncLine = !meta
    ? t(lang, "syncChecking")
    : meta.status === "unconfigured"
      ? t(lang, "syncUnconfigured")
      : meta.lastSyncAt
        ? t(lang, "syncedOnly", { date: fmtDateTime(lang, new Date(meta.lastSyncAt)) })
        : t(lang, "notSyncedYet");

  return (
    <section className="vault-view settings-view">
      <h1 className="vault-title">{t(lang, "settingsTitle")}</h1>
      <p className="share-sheet__sub vault-subtitle">{t(lang, "settingsSub")}</p>

      <div className="panel vault-card">
        <h2>{t(lang, "language")}</h2>
        <p className="muted">{t(lang, "languageSub")}</p>
        {([
          { tierKey: "langTierReviewed" as const, items: LANGUAGES.filter((l) => l.code === "en" || l.code === "bn") },
          { tierKey: "langTierCommunity" as const, items: LANGUAGES.filter((l) => l.code !== "en" && l.code !== "bn") },
        ]).map(({ tierKey, items }) => (
          <div key={tierKey} className="language-tier-group">
            <div className="science-box__label">{t(lang, tierKey)}</div>
            <div className="language-list" role="radiogroup" aria-label={`${t(lang, "language")} — ${t(lang, tierKey)}`}>
              {items.map((metaLang) => {
                const active = metaLang.code === lang;
                return (
                  <button
                    key={metaLang.code}
                    role="radio"
                    aria-checked={active}
                    className={`language-row${active ? " is-active" : ""}`}
                    onClick={() => onSettingsChange({ ...settings, lang: metaLang.code as LangCode })}
                  >
                    <span className="language-row__names">
                      <span className="language-row__native" lang={metaLang.code} dir={metaLang.dir}>
                        {metaLang.nativeName}
                      </span>
                      <span className="language-row__english">{metaLang.englishName}</span>
                    </span>
                    {active && (
                      <span className="gold-check"><UiIcon name="check" size={18} /></span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        <p className="muted">{t(lang, "ayahTranslationNote")}</p>
        <p className="muted">{t(lang, "dariTajikRoadmap")}</p>
        <p className="muted">
          <a href="https://github.com/kmmohaimenulhaque-code/sci-qh/issues" target="_blank" rel="noreferrer">
            {t(lang, "reportCorrection")} ↗
          </a>
        </p>
      </div>

      {onThemeChange && (
        <div className="panel vault-card">
          <h2>{t(lang, "themeHeading")}</h2>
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
          <a className="btn-outline-gold btn-block" href={href.keepsake}>
            {t(lang, "keepsakeTitle")}
          </a>
        </div>
      )}

      <div className="panel vault-card">
        <h2>{t(lang, "display")}</h2>
        <div className="vault-row vault-row--slider">
          <span>
            {t(lang, "arabicFontSize")}
            <span className="muted block">
              {t(lang, "arabicFontSizeSub", { size: fmtDecimal(lang, settings.arabicSizeRem) })}
            </span>
          </span>
          <input
            type="range" min={1.2} max={2.6} step={0.05} value={settings.arabicSizeRem}
            aria-label={t(lang, "arabicFontSize")} className="gold-range"
            onChange={(e) => onSettingsChange({ ...settings, arabicSizeRem: Number(e.target.value) })}
          />
        </div>
        <p className="arabic-preview" dir="rtl" lang="ar" aria-hidden="true">ع</p>
        <hr className="hairline" />
        <label className="vault-row">
          <span>
            {t(lang, "showExtendedTiers")}
            <span className="muted block">{t(lang, "showExtendedTiersSub")}</span>
          </span>
          <input
            type="checkbox"
            className="gold-toggle"
            checked={Boolean(settings.showExtendedTiers)}
            onChange={(e) => onSettingsChange({ ...settings, showExtendedTiers: e.target.checked })}
          />
        </label>
      </div>

      <div className="panel vault-card">
        <h2>{t(lang, "syncStatus")}</h2>
        <p className="muted">{syncLine}</p>
        <p className="muted">{t(lang, "syncStatusSub")}</p>
        <a className="btn-outline-gold btn-block" href={href.vault}>
          <UiIcon name="vault" size={16} /> {t(lang, "openVault")}
        </a>
      </div>

      <PrayerNotifySettings settings={settings} onSettingsChange={onSettingsChange} pn={pn} />

      <div className="panel vault-card">
        <p className="no-accounts-pill">
          <UiIcon name="lock" size={14} /> {t(lang, "noAccounts")}
        </p>
      </div>
    </section>
  );
}
