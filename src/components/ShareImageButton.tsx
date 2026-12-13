import { useState } from "react";
import { renderShareCardPng, type ShareCardEntry } from "../lib/share-image";
import { UiIcon } from "./icons";

export interface ShareImageButtonProps extends ShareCardEntry {
  /** Button text when the platform can share files (Web Share API). */
  label: string;
  /** Button text when sharing is unavailable and the card downloads instead. */
  downloadLabel: string;
  className?: string;
}

type Status = "idle" | "working" | "error";

/** True when this browser can hand a PNG file to the native share sheet. */
function canShareFiles(): boolean {
  if (typeof navigator === "undefined") return false;
  if (typeof navigator.share !== "function") return false;
  if (typeof navigator.canShare !== "function") return false;
  try {
    const probe = new File([""], "share-card.png", { type: "image/png" });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

function fileNameFor(title: string, reference: string): string {
  const asciiRef = reference
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u09E6-\u09EF]/g, (d) => String(d.charCodeAt(0) - 0x09e6));
  const slug = `${title} ${asciiRef}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56)
    .replace(/-+$/g, "");
  return `ayat-science-${slug || "card"}.png`;
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Give the browser a beat to start the download before revoking.
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Renders the matte-gold share card PNG on click, then shares it via the
 * Web Share API (with the file attached) where available, otherwise
 * downloads it. Cancelling the native share sheet does not fall through
 * to a download.
 */
export function ShareImageButton({
  title,
  reference,
  arabic,
  body,
  badges,
  scopeLine,
  label,
  downloadLabel,
  className = "btn-outline-gold",
}: ShareImageButtonProps) {
  const [status, setStatus] = useState<Status>("idle");
  const [shareable] = useState<boolean>(canShareFiles);
  const working = status === "working";
  const text = shareable ? label : downloadLabel;

  async function onClick() {
    if (working) return;
    setStatus("working");
    try {
      const blob = await renderShareCardPng({
        title,
        reference,
        arabic,
        body,
        badges,
        scopeLine,
      });
      const fileName = fileNameFor(title, reference);

      if (shareable) {
        const file = new File([blob], fileName, { type: "image/png" });
        try {
          await navigator.share({ files: [file], title, text: reference });
          setStatus("idle");
          return;
        } catch (err) {
          // User dismissed the share sheet: respect that, don't download.
          if (err instanceof DOMException && err.name === "AbortError") {
            setStatus("idle");
            return;
          }
          // Any other share failure falls through to a plain download.
        }
      }

      downloadBlob(blob, fileName);
      setStatus("idle");
    } catch (err) {
      console.error("Share card failed:", err);
      setStatus("error");
    }
  }

  return (
    <button
      type="button"
      className={className}
      onClick={onClick}
      disabled={working}
      aria-busy={working}
      aria-label={`${text}: ${title}`}
      data-state={status}
    >
      <UiIcon name={shareable ? "share" : "download"} size={16} />
      {working ? `${text}…` : text}
    </button>
  );
}
