import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

// Regression guard: the live prayer fetch failed while online because the
// CSP connect-src omitted api.aladhan.com (and geocoding/IP/fonts), and
// Permissions-Policy disabled camera/geolocation outright.
const root = join(__dirname, "..", "..");
const vercel = JSON.parse(readFileSync(join(root, "vercel.json"), "utf8"));
const headers: { key: string; value: string }[] = vercel.headers.flatMap(
  (h: { headers: { key: string; value: string }[] }) => h.headers,
);
const csp = headers.find((h) => h.key === "Content-Security-Policy")?.value ?? "";
const permissions =
  headers.find((h) => h.key === "Permissions-Policy")?.value ?? "";

function directive(name: string): string {
  return csp.split(";").map((d) => d.trim())
    .find((d) => d.startsWith(name)) ?? "";
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !name.endsWith(".test.ts") ? [path] : [];
  });
}

describe("CSP allows every external origin the app fetches", () => {
  it("connect-src covers prayer, geocoding, IP, hadith and Quran APIs", () => {
    const connect = directive("connect-src");
    for (const origin of [
      "https://api.aladhan.com",
      "https://geocoding-api.open-meteo.com",
      "https://ipwho.is",
      "https://cdn.jsdelivr.net",
      "https://apis.quran.foundation",
    ]) {
      expect(connect).toContain(origin);
    }
  });

  it("every https origin fetched in src is in connect-src or a link", () => {
    const connect = directive("connect-src");
    const linkOnly = ["https://quran.com", "https://sunnah.com", "https://example.com"];
    const origins = new Set<string>();
    for (const file of sourceFiles(join(root, "src"))) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(/fetch(?:Fn)?\(\s*[`"'](https:\/\/[a-z0-9.-]+)/gi)) {
        origins.add(m[1]);
      }
      for (const m of text.matchAll(/const base = "(https:\/\/[a-z0-9.-]+)"/gi)) {
        origins.add(m[1]);
      }
    }
    for (const origin of origins) {
      if (linkOnly.includes(origin)) continue;
      expect(connect, `${origin} must be allowed by CSP`).toContain(origin);
    }
  });

  it("fonts are allowed and camera/geolocation are not disabled", () => {
    expect(directive("style-src")).toContain("https://fonts.googleapis.com");
    expect(directive("font-src")).toContain("https://fonts.gstatic.com");
    expect(permissions).toContain("camera=(self)");
    expect(permissions).toContain("geolocation=(self)");
  });
});
