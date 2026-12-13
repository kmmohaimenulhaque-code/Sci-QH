export type ThemeId = "obsidian" | "calm" | "ivory";

export const DEFAULT_THEME: ThemeId = "obsidian";
export const THEME_STORAGE_KEY = "sci-qh-theme";

export const THEMES: { id: ThemeId }[] = [
  { id: "obsidian" },
  { id: "calm" },
  { id: "ivory" },
];

export function isThemeId(v: unknown): v is ThemeId {
  return v === "obsidian" || v === "calm" || v === "ivory";
}

export function storedTheme(): ThemeId {
  try {
    const v = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeId(v) ? v : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function persistTheme(theme: ThemeId): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    /* ignore private-mode storage errors */
  }
}

export function applyDocumentTheme(theme: ThemeId): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = theme;
}
