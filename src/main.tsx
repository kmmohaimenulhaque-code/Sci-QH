import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { applyDocumentLang, isLangCode, storedLang } from "./lib/i18n";
import { applyDocumentTheme, storedTheme } from "./lib/theme";
import "./styles/tokens.css";
import "./styles/components.css";
import "./styles/app.css";

// Correct lang/dir before first paint (?lang= deep link, else saved mirror).
{
  const linked = new URLSearchParams(window.location.search).get("lang");
  applyDocumentLang(isLangCode(linked) ? linked : storedLang() ?? "en");
  applyDocumentTheme(storedTheme());
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Offline-first: precache the app shell in production builds only.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  });
}
