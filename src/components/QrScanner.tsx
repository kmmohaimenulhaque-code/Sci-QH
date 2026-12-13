import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { FrameCollector, type CollectorUpdate } from "../lib/qr-collector";
import { fmtNum, t, type LangCode } from "../lib/i18n";

interface Props {
  lang: LangCode;
  onComplete: (packageText: string) => void;
  onCancel: () => void;
}

type ScanError = "denied" | "no-camera" | "insecure" | "unsupported" | "generic";

/** Distinguish truly insecure context from an in-app webview that simply
 * does not expose getUserMedia (common on iOS: GitHub/other app browsers).
 * The site can be HTTPS and still have no camera API in that webview. */
export function classifyCameraSupport(
  isSecureContext: boolean,
  hasGetUserMedia: boolean,
): "ok" | "insecure" | "unsupported" {
  if (!isSecureContext) return "insecure";
  if (!hasGetUserMedia) return "unsupported";
  return "ok";
}

/** BarcodeDetector is not in TS DOM lib everywhere; type it narrowly. */
interface DetectedBarcode { rawValue?: string }
interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<DetectedBarcode[]>;
}
declare global {
  interface Window {
    BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike;
  }
}

/**
 * Live camera QR scanner. Rear camera preferred on mobile, webcam on
 * desktop. Decodes QS1 chunk frames continuously (BarcodeDetector where
 * available, jsQR fallback), collects out-of-order frames, and hands the
 * reassembled package text to the existing import preview flow.
 */
export function QrScanner({ lang, onComplete, onCancel }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const collectorRef = useRef(new FrameCollector());
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef(0);
  const doneRef = useRef(false);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [error, setError] = useState<ScanError | null>(null);
  const [starting, setStarting] = useState(true);
  const [progress, setProgress] = useState<CollectorUpdate | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);

  useEffect(() => {
    let cancelled = false;
    doneRef.current = false;

    async function start() {
      setStarting(true);
      setError(null);
      const support = classifyCameraSupport(
        window.isSecureContext,
        Boolean(navigator.mediaDevices?.getUserMedia),
      );
      if (support !== "ok") {
        setError(support);
        setStarting(false);
        return;
      }
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      } catch (e) {
        if (cancelled) return;
        const name = e instanceof DOMException ? e.name : "";
        setError(name === "NotAllowedError" || name === "SecurityError" ? "denied"
          : name === "NotFoundError" || name === "OverconstrainedError" ? "no-camera" : "generic");
        setStarting(false);
        return;
      }
      if (cancelled) {
        stream.getTracks().forEach((tr) => tr.stop());
        return;
      }
      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      const caps = (track?.getCapabilities?.() ?? {}) as { torch?: boolean };
      setTorchSupported(Boolean(caps.torch));
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play().catch(() => undefined);
      setStarting(false);

      const detector: BarcodeDetectorLike | null = window.BarcodeDetector
        ? new window.BarcodeDetector({ formats: ["qr_code"] })
        : null;
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      let lastDecode = 0;

      const loop = async (now: number) => {
        if (cancelled || doneRef.current) return;
        rafRef.current = requestAnimationFrame(loop);
        if (now - lastDecode < 120 || video.readyState < 2 || !video.videoWidth) return;
        lastDecode = now;
        let raw: string | null = null;
        try {
          if (detector) {
            const codes = await detector.detect(video);
            raw = codes[0]?.rawValue ?? null;
          } else if (ctx) {
            const scale = Math.min(1, 960 / video.videoWidth);
            canvas.width = Math.round(video.videoWidth * scale);
            canvas.height = Math.round(video.videoHeight * scale);
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
            raw = jsQR(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" })?.data ?? null;
          }
        } catch {
          raw = null;
        }
        if (!raw || cancelled || doneRef.current) return;
        const update = collectorRef.current.add(raw);
        if (update.status === "complete" && update.text) {
          doneRef.current = true;
          setProgress(update);
          setNote(t(lang, "scanCompleteNote"));
          stopStream();
          onComplete(update.text);
          return;
        }
        if (update.status === "wrong-session") setNote(t(lang, "scanWrongSession"));
        else if (update.status === "conflict") setNote(t(lang, "scanConflict"));
        else if (update.status === "accepted") setNote(null);
        if (update.total > 0) setProgress(update);
      };
      rafRef.current = requestAnimationFrame(loop);
    }

    function stopStream() {
      cancelAnimationFrame(rafRef.current);
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }

    void start();
    return () => {
      cancelled = true;
      stopStream();
    };
    // Restart the stream when the user flips camera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facing]);

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  }

  function reset() {
    collectorRef.current.reset();
    setProgress(null);
    setNote(null);
  }

  const missingList = progress && progress.missing.length > 0 && progress.missing.length <= 24
    ? progress.missing.map((n) => fmtNum(lang, n)).join(", ")
    : null;

  return (
    <div className="panel share-panel qr-scanner">
      <p>{t(lang, "scanHint")}</p>
      {error ? (
        <p className="notice notice--error" role="alert">
          {t(lang, error === "denied" ? "scanDenied" : error === "no-camera" ? "scanNoCamera" : error === "unsupported" ? "scanUnsupported" : "scanInsecure")}
        </p>
      ) : (
        <div className="qr-scanner__viewfinder">
          <video ref={videoRef} playsInline muted aria-label={t(lang, "scanWithCamera")} />
          {starting && <p className="qr-scanner__starting">{t(lang, "scanStarting")}</p>}
        </div>
      )}
      {progress && progress.total > 0 && (
        <>
          <p className="qr-scanner__progress" role="status">
            {t(lang, "scanProgress", { r: progress.received, n: progress.total })}
          </p>
          <progress
            className="qr-scanner__bar"
            value={progress.received}
            max={progress.total}
            aria-label={t(lang, "scanProgress", { r: progress.received, n: progress.total })}
          />
          {missingList && (
            <p className="muted">{t(lang, "scanMissing", { list: missingList })}</p>
          )}
        </>
      )}
      {note && <p className="muted" role="status">{note}</p>}
      <div className="qr-scanner__controls">
        {torchSupported && !error && (
          <button className="btn-outline-gold" onClick={toggleTorch} aria-pressed={torchOn}>
            {t(lang, "scanTorch")}
          </button>
        )}
        {!error && (
          <button
            className="btn-outline-gold"
            onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))}
          >
            {t(lang, "scanSwitchCamera")}
          </button>
        )}
        {progress && progress.received > 0 && (
          <button className="btn-outline-gold" onClick={reset}>{t(lang, "scanReset")}</button>
        )}
        <button className="btn-gold" onClick={onCancel}>{t(lang, "scanStop")}</button>
      </div>
    </div>
  );
}
