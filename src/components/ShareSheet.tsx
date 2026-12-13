import { useEffect, useMemo, useRef, useState } from "react";
import type { Entry, QSciencePackage } from "../lib/types";
import { buildPackage, serializePackage, type PackageScope } from "../lib/package";
import { encodeToFrames, frameToQrDataUrl } from "../lib/qr";
import { UiIcon } from "./icons";
import { fmtNum, t, tCount, type LangCode } from "../lib/i18n";

interface Props {
  entries: Entry[];
  lang: LangCode;
  scope: PackageScope;
  scopeLabel: string;
  /** Deep link back to this view, e.g. "#/s/biology/human-body/embryology". */
  deepLinkPath: string;
}

type Tab = "qr" | "file" | "link";

/**
 * Mockup 04 share sheet: QR Sequence / .qscience File / Deep Link tabs,
 * animated QR frame player (auto-advance + manual, frame i/n, progress
 * segments, speed toggle), gold download button.
 */
export function ShareSheet({ entries, lang, scope, scopeLabel, deepLinkPath }: Props) {
  const [tab, setTab] = useState<Tab>("qr");
  const [pkg, setPkg] = useState<QSciencePackage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<"packageCopied" | "deepLinkCopied" | "copyFailed" | null>(null);

  useEffect(() => {
    let cancelled = false;
    buildPackage(entries, scope, scopeLabel)
      .then((p) => { if (!cancelled) setPkg(p); })
      .catch((e) => { if (!cancelled) setError(String(e)); });
    return () => { cancelled = true; };
  }, [entries, scope, scopeLabel]);

  const packageText = useMemo(() => (pkg ? serializePackage(pkg) : ""), [pkg]);
  const sizeKb = packageText ? Math.max(1, Math.round(new Blob([packageText]).size / 1024)) : 0;

  const frames = useMemo<string[]>(() => {
    if (!packageText) return [];
    try { return encodeToFrames(packageText); } catch { return []; }
  }, [packageText]);
  const qrTooLarge = !!packageText && frames.length === 0;

  const deepLink = `${window.location.origin}${window.location.pathname}${deepLinkPath}`;

  async function copy(text: string, label: "packageCopied" | "deepLinkCopied") {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
    } catch {
      setCopied("copyFailed");
    }
    window.setTimeout(() => setCopied(null), 2500);
  }

  function download() {
    if (!pkg) return;
    const blob = new Blob([packageText], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${scopeLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "ayat-science"}.qscience`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="share-sheet">
      <h1 className="lesson-title">{t(lang, "shareTitle", { name: scopeLabel })}</h1>
<p className="share-sheet__sub">{tCount(lang, "shareSub", entries.length)}</p>

      <div className="segmented" role="tablist" aria-label={t(lang, "shareMethod")}>
        <button role="tab" aria-selected={tab === "qr"} className={tab === "qr" ? "is-active" : ""} onClick={() => setTab("qr")}>{t(lang, "qrSequence")}</button>
        <button role="tab" aria-selected={tab === "file"} className={tab === "file" ? "is-active" : ""} onClick={() => setTab("file")}>{t(lang, "qscienceFile")}</button>
        <button role="tab" aria-selected={tab === "link"} className={tab === "link" ? "is-active" : ""} onClick={() => setTab("link")}>{t(lang, "deepLink")}</button>
      </div>

      {error && <p className="notice notice--error">{error}</p>}
      {!pkg && !error && <p className="notice">{t(lang, "preparingPackage")}</p>}

      {pkg && tab === "qr" && (
        qrTooLarge ? (
<p className="notice notice--error">{t(lang, "qrTooLarge")}</p>
        ) : (
          <QrPlayer frames={frames} lang={lang} />
        )
      )}

      {pkg && tab === "file" && (
        <div className="panel share-panel">
          <p>{t(lang, "packBody", { size: sizeKb, n: entries.length })}</p>
          <p className="muted">{t(lang, "checksum")} <code className="mono-break">{pkg.checksum}</code></p>
          <button className="btn-outline-gold" onClick={() => copy(packageText, "packageCopied")}>
            <UiIcon name="copy" size={16} /> {t(lang, "copyPackageJson")}
          </button>
        </div>
      )}

      {pkg && tab === "link" && (
        <div className="panel share-panel">
          <p>{t(lang, "deepLinkBody")}</p>
          <p className="mono-break">{deepLink}</p>
          <button className="btn-outline-gold" onClick={() => copy(deepLink, "deepLinkCopied")}>
            <UiIcon name="link" size={16} /> {t(lang, "copyDeepLink")}
          </button>
        </div>
      )}

      <p className="share-sheet__note">{t(lang, "shareNote")}</p>
      {copied && <p className="notice notice--ok">{t(lang, copied)}</p>}
      <button className="btn-gold" onClick={download} disabled={!pkg}>
        <UiIcon name="download" size={18} /> {t(lang, "downloadPack", { size: sizeKb })}
      </button>
    </section>
  );
}

/** Animated chunked-QR player: auto-advance, prev/next, pause, 1x/2x. */
export function QrPlayer({ frames, lang }: { frames: string[]; lang: LangCode }) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(frames.length > 1);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [dataUrl, setDataUrl] = useState<string>("");
  const timer = useRef<number | null>(null);

  useEffect(() => { setIndex(0); setPlaying(frames.length > 1); }, [frames]);

  useEffect(() => {
    let cancelled = false;
    if (frames[index]) {
      frameToQrDataUrl(frames[index]).then((url) => { if (!cancelled) setDataUrl(url); });
    }
    return () => { cancelled = true; };
  }, [frames, index]);

  useEffect(() => {
    if (!playing || frames.length < 2) return;
    timer.current = window.setInterval(
      () => setIndex((i) => (i + 1) % frames.length),
      speed === 1 ? 900 : 450,
    );
    return () => { if (timer.current) window.clearInterval(timer.current); };
  }, [playing, speed, frames.length]);

  if (frames.length === 0) return null;
  const frame = frames[index];
  const header = frame.split("|").slice(0, 4).join("|");

  return (
    <div className="qr-frame">
      <div className="qr-canvas-wrap">
        {dataUrl
          ? <img src={dataUrl} alt={t(lang, "qrFrameAlt", { i: index + 1, n: frames.length })} width={260} height={260} />
          : <div className="qr-placeholder">{t(lang, "renderingQr")}</div>}
      </div>
      <div className="qr-meta">
        <span>{t(lang, "frameOf", { i: index + 1, n: frames.length })}</span>
        <span className="ref-badge">{header}|…</span>
      </div>
      <div
        className="qr-progress"
        style={{ gridTemplateColumns: `repeat(${Math.min(frames.length, 24)}, 1fr)` }}
        aria-hidden="true"
      >
        {frames.slice(0, 24).map((_, i) => (
          <span key={i} className={`qr-progress__seg${i === index % 24 ? " is-active" : ""}`} />
        ))}
      </div>
      <div className="qr-controls">
        <button className="icon-btn" aria-label={t(lang, "prevFrame")}
          onClick={() => setIndex((index - 1 + frames.length) % frames.length)}>
          <UiIcon name="chevL" />
        </button>
        <button className="qr-play-btn" aria-label={playing ? t(lang, "pause") : t(lang, "play")}
          onClick={() => setPlaying((p) => !p)} disabled={frames.length < 2}>
          <UiIcon name={playing ? "pause" : "play"} size={22} />
        </button>
        <button className="icon-btn" aria-label={t(lang, "nextFrame")}
          onClick={() => setIndex((index + 1) % frames.length)}>
          <UiIcon name="chevR" />
        </button>
        <button className="speed-pill" onClick={() => setSpeed(speed === 1 ? 2 : 1)}
          aria-label={t(lang, "toggleSpeed")}>{fmtNum(lang, speed)}x</button>
      </div>
      <p className="muted qr-hint">
{frames.length === 1 ? t(lang, "qrHintOne") : t(lang, "qrHintMany")}
      </p>
    </div>
  );
}
