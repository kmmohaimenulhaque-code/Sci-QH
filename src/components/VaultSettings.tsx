import { useEffect, useState } from "react";
import type { Entry } from "../lib/types";
import { href } from "../lib/router";
import {
  daysUntilRefresh, fetchQuranStatus, syncNow, type QuranStatus,
} from "../lib/quran";
import {
  countCachedVerses, getSyncMeta, type Settings, type SyncMeta,
} from "../lib/store";
import { UiIcon } from "./icons";

interface Props {
  entries: Entry[];
  settings: Settings;
  onSettingsChange: (s: Settings) => void;
}

/**
 * Mockup 06 Offline Vault & Settings: Content Sync status with 7-day
 * countdown, Sync now, portable full collection export/import, language
 * and Arabic size controls. Honest unconfigured/offline states.
 */
export function VaultSettings({ entries, settings, onSettingsChange }: Props) {
  const [meta, setMeta] = useState<SyncMeta | null>(null);
  const [status, setStatus] = useState<QuranStatus | null>(null);
  const [cachedCount, setCachedCount] = useState<number | null>(null);
  const [syncing, setSyncing] = useState(false);

  async function refresh() {
    const [m, s, c] = await Promise.all([getSyncMeta(), fetchQuranStatus(), countCachedVerses()]);
    setMeta(m); setStatus(s); setCachedCount(c);
  }
  useEffect(() => { refresh(); }, []);

  async function onSync() {
    setSyncing(true);
    const m = await syncNow();
    setMeta(m);
    setCachedCount(await countCachedVerses());
    setSyncing(false);
  }

  const hadithCount = entries.filter((e) => e.type === "hadith").length;
  const ayahCount = entries.filter((e) => e.type === "ayah").length;
  const countdown = meta ? daysUntilRefresh(meta) : null;

  const syncLine = !meta
    ? "Checking sync state…"
    : meta.status === "unconfigured"
      ? "Quran Foundation credentials are not configured yet — ayah text cannot sync until the server is set up."
      : meta.lastSyncAt
        ? `Synced ${new Date(meta.lastSyncAt).toLocaleString()}${countdown !== null ? ` · refresh due in ${countdown} day${countdown === 1 ? "" : "s"} (7-day cycle)` : ""}`
        : "Not synced yet — connect once and tap Sync Now.";

  return (
    <section className="vault-view">
      <h1 className="vault-title">Offline Vault &amp; Settings</h1>
      <p className="share-sheet__sub vault-subtitle">LOCAL VAULT &amp; ARCHIVE</p>

      <div className="panel vault-card">
        <div className="vault-card__head">
          <h2>{cachedCount && cachedCount > 0 ? "Offline Ready" : "Vault"}</h2>
          <span className="pill-offline">{navigator.onLine ? "Online" : "Offline"}</span>
        </div>
        <p>Quran Foundation Content Sync</p>
        <p className="muted">{syncLine}</p>
        {status && <p className="muted">{status.message}</p>}
        {meta?.message && meta.status === "error" && <p className="muted">{meta.message}</p>}
        <p className="muted">
          {cachedCount === null ? "Counting cached verses…" : `${cachedCount} verse translation${cachedCount === 1 ? "" : "s"} cached on this device.`}
        </p>
        <button className="btn-outline-gold btn-block" onClick={onSync} disabled={syncing}>
          <UiIcon name="sync" size={16} /> {syncing ? "Syncing…" : "Sync Now"}
        </button>
        <hr className="hairline" />
        <p className="vault-row">
          <span>Hadith entries on device: {hadithCount} · Ayah links: {ayahCount}</span>
          <span className="gold-check"><UiIcon name="check" size={16} /></span>
        </p>
      </div>

      <div className="panel vault-card">
        <h2>Portable Full Collection</h2>
        <p className="muted">Offline Data Transfer (.qscience)</p>
        <a className="btn-outline-gold btn-block" href={href.shareCollection}>
          <UiIcon name="upload" size={16} /> Export Full .qscience Pack
        </a>
        <a className="btn-outline-gold btn-block" href={href.import}>
          <UiIcon name="download" size={16} /> Import Backup Pack
        </a>
      </div>

      <div className="panel vault-card">
        <h2>Language &amp; Typography</h2>
        <div className="vault-row">
          <span>Translation</span>
          <span className="lang-toggle">
            <button className={settings.lang === "en" ? "is-active" : ""}
              onClick={() => onSettingsChange({ ...settings, lang: "en" })}>English</button>
            <button className={settings.lang === "bn" ? "is-active" : ""}
              onClick={() => onSettingsChange({ ...settings, lang: "bn" })}>বাংলা</button>
          </span>
        </div>
        <hr className="hairline" />
        <div className="vault-row vault-row--slider">
          <span>
            Arabic Font Size
            <span className="muted block">{settings.arabicSizeRem.toFixed(2)}rem · Traditional Arabic</span>
          </span>
          <input
            type="range" min={1.2} max={2.6} step={0.05} value={settings.arabicSizeRem}
            aria-label="Arabic font size" className="gold-range"
            onChange={(e) => onSettingsChange({ ...settings, arabicSizeRem: Number(e.target.value) })}
          />
        </div>
        <p className="arabic-preview" dir="rtl" lang="ar" aria-hidden="true">ع</p>
        <p className="no-accounts-pill">
          <UiIcon name="lock" size={14} /> No Accounts · No Tracking · No Ads
        </p>
      </div>
    </section>
  );
}
