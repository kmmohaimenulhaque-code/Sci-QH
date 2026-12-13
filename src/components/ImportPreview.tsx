import { useMemo, useRef, useState } from "react";
import type { Entry, QSciencePackage } from "../lib/types";
import {
  applyImport, parsePackageText, previewImport, type ConflictChoice,
} from "../lib/package";
import { isFrameText, reassembleFrames } from "../lib/qr";
import { BrandMark, UiIcon } from "./icons";
import { QrScanner } from "./QrScanner";
import { fmtDateTime, t, tCount, type LangCode } from "../lib/i18n";

interface Props {
  existing: Entry[];
  lang: LangCode;
  onImported: (merged: Entry[], summary: string) => Promise<void> | void;
}

type Tab = "file" | "paste" | "scan";

/**
 * Mockup 05 import: File (.qscience) / Paste (JSON or QS1 frames) tabs,
 * integrity banner, pack summary, non-overwriting preview with
 * new / duplicate / conflict counts and per-conflict choices.
 * Camera scanning (live QS1 chunk collection), file, and paste all feed
 * the same preview flow.
 */
export function ImportPreview({ existing, lang, onImported }: Props) {
  const [tab, setTab] = useState<Tab>("file");
  const [scanning, setScanning] = useState(false);
  const [pkg, setPkg] = useState<QSciencePackage | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [pasteText, setPasteText] = useState("");
  const [mode, setMode] = useState<"new-only" | "review">("new-only");
  const [choices, setChoices] = useState<Record<string, ConflictChoice>>({});
  const [done, setDone] = useState<{ added: number; replaced: number; skipped: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const preview = useMemo(
    () => (pkg ? previewImport(pkg, existing) : null),
    [pkg, existing],
  );

  async function ingest(text: string) {
    setDone(null);
    setChoices({});
    let packageText = text.trim();
    if (isFrameText(packageText)) {
      const result = reassembleFrames([packageText]);
      if (!result.ok || !result.text) {
        setPkg(null);
        setErrors([result.error ?? "Could not reassemble QR frames."]);
        return;
      }
      packageText = result.text;
    }
    const result = await parsePackageText(packageText);
    if (!result.ok || !result.pkg) {
      setPkg(null);
      setErrors(result.errors);
      return;
    }
    setErrors([]);
    setPkg(result.pkg);
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    ingest(await file.text());
  }

  async function confirmImport() {
    if (!pkg || !preview) return;
    const effectiveChoices = mode === "review" ? choices : {};
    const { merged, added, replaced, skipped } = applyImport(existing, pkg, effectiveChoices);
    await onImported(merged, `Imported ${added} new, replaced ${replaced}, skipped ${skipped}.`);
    setDone({ added, replaced, skipped });
    setPkg(null);
    setPasteText("");
  }

  const ayahCount = pkg?.entries.filter((e) => e.type === "ayah").length ?? 0;
  const hadithCount = pkg?.entries.filter((e) => e.type === "hadith").length ?? 0;
  const importable = preview
    ? preview.newEntries.length +
      (mode === "review" ? preview.conflicts.filter((c) => choices[c.incoming.id] === "replace").length : 0)
    : 0;

  return (
    <section className="import-view">
      <h1 className="lesson-title">{t(lang, "importTitle")}</h1>
      <p className="share-sheet__sub">{t(lang, "importSub")}</p>

      <div className="segmented" role="tablist" aria-label={t(lang, "importMethod")}>
        <button role="tab" aria-selected={tab === "scan"} className={tab === "scan" ? "is-active" : ""} onClick={() => setTab("scan")}>{t(lang, "scanQr")}</button>
        <button role="tab" aria-selected={tab === "file"} className={tab === "file" ? "is-active" : ""} onClick={() => setTab("file")}>{t(lang, "fileTab")}</button>
        <button role="tab" aria-selected={tab === "paste"} className={tab === "paste" ? "is-active" : ""} onClick={() => setTab("paste")}>{t(lang, "paste")}</button>
      </div>

      {tab === "scan" && (scanning ? (
        <QrScanner
          lang={lang}
          onCancel={() => setScanning(false)}
          onComplete={(text) => { setScanning(false); void ingest(text); }}
        />
      ) : (
        <div className="panel share-panel">
          <p>{t(lang, "scanBody1")}</p>
          <button className="btn-gold" onClick={() => setScanning(true)}>
            {t(lang, "scanWithCamera")}
          </button>
          <p className="muted">{t(lang, "scanBody2")}</p>
        </div>
      ))}

      {tab === "file" && (
        <div className="panel share-panel">
          <p>{t(lang, "choosePackBody")}</p>
          <input
            ref={fileRef} type="file" accept=".qscience,application/json,text/plain"
            className="visually-hidden" aria-label={t(lang, "chooseFileAria")}
            onChange={(e) => onFile(e.target.files?.[0])}
          />
          <button className="btn-gold" onClick={() => fileRef.current?.click()}>
            <UiIcon name="upload" size={18} /> {t(lang, "chooseFile")}
          </button>
        </div>
      )}

      {tab === "paste" && (
        <div className="panel share-panel">
          <label className="field-label" htmlFor="paste-pack">{t(lang, "pasteLabel")}</label>
          <textarea
            id="paste-pack" className="paste-area" rows={8} value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={'QS1|a4f9c1|1|5|…\nQS1|a4f9c1|2|5|…'}
          />
          <button className="btn-gold" disabled={!pasteText.trim()} onClick={() => ingest(pasteText)}>
            {t(lang, "validatePreview")}
          </button>
        </div>
      )}

      {errors.length > 0 && (
        <div className="notice notice--error" role="alert">
          <strong>{t(lang, "importRefused")}</strong>
          <ul>{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
        </div>
      )}
      {done && <p className="notice notice--ok">{t(lang, "importDone", done)}</p>}

      {pkg && preview && (
        <>
          <div className="integrity-banner">
            <UiIcon name="shield" size={22} />
            <span><strong>{t(lang, "integrityPassed")}</strong></span>
          </div>

          <div className="panel pack-summary">
            <span className="pack-summary__mark"><BrandMark size={44} /></span>
            <div>
              <h2 className="pack-summary__title">{pkg.scopeLabel}</h2>
              <p className="muted">
                {t(lang, "packCounts", { a: ayahCount, h: hadithCount, n: pkg.entries.length })}
              </p>
              <p className="muted">
                {t(lang, "packScope", { scope: pkg.scope, date: fmtDateTime(lang, new Date(pkg.exportedAt)) })}
              </p>
              <p className="muted">{t(lang, "packFormat")}</p>
            </div>
          </div>

          <div className="notice">
            <UiIcon name="info" size={18} /> {t(lang, "noOverwrite")}
          </div>

          <div className="preview-counts">
            <span className="ref-badge">{t(lang, "newCount", { n: preview.newEntries.length })}</span>
            <span className="strength-badge">{t(lang, "alreadyPresent", { n: preview.duplicates.length })}</span>
            <span className="strength-badge">{tCount(lang, "conflictsCount", preview.conflicts.length)}</span>
          </div>

          <h2 className="section-label">{t(lang, "importPreference")}</h2>
          <label className={`radio-row${mode === "new-only" ? " is-active" : ""}`}>
            <input type="radio" name="import-mode" checked={mode === "new-only"} onChange={() => setMode("new-only")} />
            {t(lang, "addNewOnly")}
          </label>
          <label className={`radio-row${mode === "review" ? " is-active" : ""}`}>
            <input type="radio" name="import-mode" checked={mode === "review"} onChange={() => setMode("review")} />
            {t(lang, "reviewMerge")}
          </label>

          {mode === "review" && preview.conflicts.length > 0 && (
            <div className="conflict-list">
              {preview.conflicts.map(({ incoming, existing: current }) => (
                <div key={incoming.id} className="panel conflict-row">
                  <strong>{incoming.title}</strong>
                  <p className="muted">{t(lang, "yoursIncoming", { title: current.title })}</p>
                  <div className="lang-toggle">
                    <button
                      className={(choices[incoming.id] ?? "keep") === "keep" ? "is-active" : ""}
                      onClick={() => setChoices({ ...choices, [incoming.id]: "keep" })}
                    >{t(lang, "keepMine")}</button>
                    <button
                      className={choices[incoming.id] === "replace" ? "is-active" : ""}
                      onClick={() => setChoices({ ...choices, [incoming.id]: "replace" })}
                    >{t(lang, "replace")}</button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="import-actions">
            <button className="btn-outline-gold" onClick={() => { setPkg(null); setErrors([]); }}>{t(lang, "cancel")}</button>
            <button className="btn-gold" onClick={confirmImport} disabled={importable === 0}>
              {tCount(lang, "importEntries", importable)}
            </button>
          </div>
          {importable === 0 && (
            <p className="muted">{t(lang, "nothingNew")}</p>
          )}
        </>
      )}
    </section>
  );
}
