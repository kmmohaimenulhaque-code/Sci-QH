import { useMemo, useRef, useState } from "react";
import type { Entry, QSciencePackage } from "../lib/types";
import {
  applyImport, parsePackageText, previewImport, type ConflictChoice,
} from "../lib/package";
import { isFrameText, reassembleFrames } from "../lib/qr";
import { BrandMark, UiIcon } from "./icons";

interface Props {
  existing: Entry[];
  onImported: (merged: Entry[], summary: string) => Promise<void> | void;
}

type Tab = "file" | "paste" | "scan";

/**
 * Mockup 05 import: File (.qscience) / Paste (JSON or QS1 frames) tabs,
 * integrity banner, pack summary, non-overwriting preview with
 * new / duplicate / conflict counts and per-conflict choices.
 * Camera scanning is intentionally not faked — paste/file only.
 */
export function ImportPreview({ existing, onImported }: Props) {
  const [tab, setTab] = useState<Tab>("file");
  const [pkg, setPkg] = useState<QSciencePackage | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [pasteText, setPasteText] = useState("");
  const [mode, setMode] = useState<"new-only" | "review">("new-only");
  const [choices, setChoices] = useState<Record<string, ConflictChoice>>({});
  const [done, setDone] = useState<string | null>(null);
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
    setDone(`Done — ${added} new ${added === 1 ? "entry" : "entries"} added, ${replaced} replaced by your choice, ${skipped} skipped. Nothing was overwritten without your confirmation.`);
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
      <h1 className="lesson-title">Import Data Pack</h1>
      <p className="share-sheet__sub">Offline Import &amp; Preview</p>

      <div className="segmented" role="tablist" aria-label="Import method">
        <button role="tab" aria-selected={tab === "scan"} className={tab === "scan" ? "is-active" : ""} onClick={() => setTab("scan")}>Scan QR</button>
        <button role="tab" aria-selected={tab === "file"} className={tab === "file" ? "is-active" : ""} onClick={() => setTab("file")}>File (.qscience)</button>
        <button role="tab" aria-selected={tab === "paste"} className={tab === "paste" ? "is-active" : ""} onClick={() => setTab("paste")}>Paste</button>
      </div>

      {tab === "scan" && (
        <div className="panel share-panel">
          <p>Camera scanning is not built into this version — nothing here pretends otherwise.</p>
          <p className="muted">
            Ask the sender to share the <strong>.qscience file</strong>, or copy the QR frame text
            (<code>QS1|…</code> lines) and paste it under the Paste tab. Frames can arrive in any order.
          </p>
        </div>
      )}

      {tab === "file" && (
        <div className="panel share-panel">
          <p>Choose a <code>.qscience</code> pack received offline. It is validated on this device; nothing is uploaded.</p>
          <input
            ref={fileRef} type="file" accept=".qscience,application/json,text/plain"
            className="visually-hidden" aria-label="Choose .qscience file"
            onChange={(e) => onFile(e.target.files?.[0])}
          />
          <button className="btn-gold" onClick={() => fileRef.current?.click()}>
            <UiIcon name="upload" size={18} /> Choose .qscience File
          </button>
        </div>
      )}

      {tab === "paste" && (
        <div className="panel share-panel">
          <label className="field-label" htmlFor="paste-pack">Paste package JSON or QS1 QR frames (one per line)</label>
          <textarea
            id="paste-pack" className="paste-area" rows={8} value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={'QS1|a4f9c1|1|5|…\nQS1|a4f9c1|2|5|…'}
          />
          <button className="btn-gold" disabled={!pasteText.trim()} onClick={() => ingest(pasteText)}>
            Validate &amp; Preview
          </button>
        </div>
      )}

      {errors.length > 0 && (
        <div className="notice notice--error" role="alert">
          <strong>Import refused.</strong>
          <ul>{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
        </div>
      )}
      {done && <p className="notice notice--ok">{done}</p>}

      {pkg && preview && (
        <>
          <div className="integrity-banner">
            <UiIcon name="shield" size={22} />
            <span><strong>Integrity Check Passed</strong> · Validated Offline</span>
          </div>

          <div className="panel pack-summary">
            <span className="pack-summary__mark"><BrandMark size={44} /></span>
            <div>
              <h2 className="pack-summary__title">{pkg.scopeLabel}</h2>
              <p className="muted">
                {ayahCount} Ayah Links · {hadithCount} Hadith · {pkg.entries.length} entries
              </p>
              <p className="muted">
                Scope: {pkg.scope} · Exported {new Date(pkg.exportedAt).toLocaleString()}
              </p>
              <p className="muted">Format: .qscience pack (SHA-256 verified)</p>
            </div>
          </div>

          <div className="notice">
            <UiIcon name="info" size={18} /> Existing entries will not be overwritten without confirmation.
          </div>

          <div className="preview-counts">
            <span className="ref-badge">{preview.newEntries.length} new</span>
            <span className="strength-badge">{preview.duplicates.length} already present</span>
            <span className="strength-badge">{preview.conflicts.length} conflict{preview.conflicts.length === 1 ? "" : "s"}</span>
          </div>

          <h2 className="section-label">Import Preference</h2>
          <label className={`radio-row${mode === "new-only" ? " is-active" : ""}`}>
            <input type="radio" name="import-mode" checked={mode === "new-only"} onChange={() => setMode("new-only")} />
            Add new entries only (Recommended)
          </label>
          <label className={`radio-row${mode === "review" ? " is-active" : ""}`}>
            <input type="radio" name="import-mode" checked={mode === "review"} onChange={() => setMode("review")} />
            Review &amp; merge individually
          </label>

          {mode === "review" && preview.conflicts.length > 0 && (
            <div className="conflict-list">
              {preview.conflicts.map(({ incoming, existing: current }) => (
                <div key={incoming.id} className="panel conflict-row">
                  <strong>{incoming.title}</strong>
                  <p className="muted">Yours: “{current.title}” · Incoming differs in content.</p>
                  <div className="lang-toggle">
                    <button
                      className={(choices[incoming.id] ?? "keep") === "keep" ? "is-active" : ""}
                      onClick={() => setChoices({ ...choices, [incoming.id]: "keep" })}
                    >Keep mine</button>
                    <button
                      className={choices[incoming.id] === "replace" ? "is-active" : ""}
                      onClick={() => setChoices({ ...choices, [incoming.id]: "replace" })}
                    >Replace</button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="import-actions">
            <button className="btn-outline-gold" onClick={() => { setPkg(null); setErrors([]); }}>Cancel</button>
            <button className="btn-gold" onClick={confirmImport} disabled={importable === 0}>
              Import {importable} {importable === 1 ? "Entry" : "Entries"}
            </button>
          </div>
          {importable === 0 && (
            <p className="muted">Nothing new to import — every entry is already on this device.</p>
          )}
        </>
      )}
    </section>
  );
}
