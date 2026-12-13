// Sci-QH — Quran Foundation Content API confidential backend proxy.
// Plain JS, zero dependencies, global fetch (Node 18+ / Vercel Functions).
//
// Why a proxy: Quran Foundation Content APIs are server-side only for
// confidential (backend) clients. The client_secret must NEVER ship in the
// browser/mobile bundle. This function holds it (env only), mints an
// OAuth2 client_credentials token, and returns normalized verses.
//
// Verified against Quran Foundation docs (2026-12-13, api-docs.quran.com /
// api-docs.quran.foundation):
//   - Token: POST {authBase}/oauth2/token, HTTP Basic client_id:client_secret,
//     form body grant_type=client_credentials&scope=...
//     production authBase = https://oauth2.quran.foundation
//     prelive    authBase = https://prelive-oauth2.quran.foundation
//   - Content base: production https://apis.quran.foundation/content/api/v4
//                   prelive    https://apis-prelive.quran.foundation/content/api/v4
//   - Prelive dataset = Surahs 1-2 only; production = full 114.
//   - New backend clients get granular scopes (content.quran.read,
//     content.translations.read, content.tafsirs.read, content.audio.read,
//     content.metadata.read, content.sync.read, ...); older credentials hold
//     legacy `content`. Requesting an ungranted scope -> invalid_scope.
//     => We request granular first, fall back once to legacy `content`.
//   - Per-request headers: x-auth-token: <token>, x-client-id: <client_id>.
//   - Verses: GET /verses/by_range?from=23:12&to=23:14&fields=text_uthmani
//     &translations=<resourceId>  (also /verses/by_chapter/{n}, /verses/by_key/{k})
//   - English translation resource 20 = Saheeh International (verified).
//   - The other 12 app languages (fr ar es pt de ru zh hi ur bn id ja):
//     ids are resolved live from GET /resources/translations?language=<xx>
//     and cached 24h (negative results 1h). A candidate id below is used
//     ONLY if it appears in that language's live list, so a stale/wrong
//     candidate can never serve another language's text; otherwise the
//     first listed translation for the language wins. Env override per
//     language: QF_TRANSLATION_<LANG> (e.g. QF_TRANSLATION_UR=97).
//   - If Quran Foundation lists no translation for a language, the proxy
//     returns the English translation with translationLang="en" and
//     fallback=true so the client labels it honestly. Never faked.
//
// Client contract (same-origin only, no CORS wildcard):
//   GET /api/quran/status
//     -> 200 {configured, environment: "production"|"prelive"|"unconfigured"}
//   GET /api/quran/verses?surah=23&from=12&to=14&lang=<13 app languages>
//     -> 200 {verses:[{surah,ayah,arabic,translation,lang}], lang,
//             translationLang, translationId, fallback, environment}
//   GET /api/quran/sync?keys=23:12,23:13,2:255&lang=<lang>
//     -> 200 {verses:[...], etag, syncedAt, lang, translationLang,
//             translationId, fallback, environment}  (ETag / 304 aware)
//        Verses-batch sync: the full Content Resource Sync snapshot API
//        (resources filter, snapshot_url mutations, quran_core:1) is real but
//        its snapshot payloads are resource-shaped, not verse-shaped, and
//        quran_core was still pending licensing approval in the docs we
//        checked. Until that is confirmed with live credentials, sync is an
//        honest batch fetch of exactly the seed ayah keys the client asks
//        for, with a content-hash ETag so the client can revalidate cheaply
//        on its 7-day refresh cycle. No raw Quran text is bundled in the repo.
//   Unconfigured (no QF_CLIENT_ID/QF_CLIENT_SECRET):
//     status -> 200 configured:false; verses/sync -> 503 qf_not_configured.

import { createHash } from "node:crypto";

// Request only the scopes this proxy actually calls: asking for an
// ungranted extra scope fails the whole token request (invalid_scope).
const GRANULAR_SCOPES = [
  "content.quran.read",
  "content.translations.read",
  "content.metadata.read",
].join(" ");

const ENVS = {
  production: {
    authBase: "https://oauth2.quran.foundation",
    apiBase: "https://apis.quran.foundation/content/api/v4",
  },
  prelive: {
    authBase: "https://prelive-oauth2.quran.foundation",
    apiBase: "https://apis-prelive.quran.foundation/content/api/v4",
  },
};

const CACHE_CONTROL =
  "public, s-maxage=604800, stale-while-revalidate=86400"; // 7-day sync cadence

// The 13 app languages (Settings picker). Values are the language codes
// Quran Foundation expects on /resources/translations?language=.
const SUPPORTED_LANGS = [
  "en", "fr", "ar", "fa", "es", "pt", "de", "ru", "zh", "hi", "ur", "bn", "id", "ja",
];

// Candidate translation resource ids (Quran.com/QF catalogue). Each is
// honoured ONLY when the live /resources/translations list for that exact
// language contains it — see resolveTranslation(). English 20 (Saheeh
// International) is verified; the rest are preferences, not assumptions.
const CANDIDATE_TRANSLATION_IDS = {
  en: "20", // Saheeh International (verified)
  fr: "31", // Muhammad Hamidullah
  ar: "91", // Al-Muyassar (Arabic tafsir-style rendering, if listed)
  fa: "29", // Makarem Shirazi / Persian (resolved live via QF /resources/translations)
  es: "83", // Spanish (candidate)
  pt: "43", // Samir El-Hayek (candidate)
  de: "27", // Bubenheim & Elyas
  ru: "45", // Elmir Kuliev
  zh: "56", // Ma Jian (Simplified Chinese, candidate)
  hi: "122", // Hindi (candidate)
  ur: "97", // Urdu (candidate)
  bn: "161", // Taisirul Quran (candidate)
  id: "33", // Indonesian Ministry of Religious Affairs
  ja: "35", // Japanese (candidate)
};

function config() {
  const clientId = ((process.env.QF_CLIENT_ID || "").trim()).trim();
  const clientSecret = ((process.env.QF_CLIENT_SECRET || "").trim()).trim();
  const envName = (process.env.QF_ENV || "prelive").toLowerCase();
  const environment = envName === "production" ? "production" : "prelive";
  return {
    clientId,
    clientSecret,
    configured: Boolean(clientId && clientSecret),
    environment,
    ...ENVS[environment],
    // Per-language env pins, e.g. QF_TRANSLATION_BN. English defaults to
    // the verified Saheeh International id; others resolve live if unset.
    translationOverrides: Object.fromEntries(
      SUPPORTED_LANGS.map((l) => [l, process.env[`QF_TRANSLATION_${l.toUpperCase()}`] || ""]),
    ),
  };
}

// ---- token cache (module scope; survives warm invocations) ----
let tokenCache = { token: null, expiresAt: 0, scopeMode: null };
// lang -> { id: string|null, expiresAt } resolved translation ids.
const translationCache = new Map();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchWith429Backoff(url, init, retries = 2) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, init);
    if (res.status !== 429 || attempt >= retries) return res;
    const retryAfter = Number(res.headers.get("retry-after"));
    const waitMs = Number.isFinite(retryAfter) && retryAfter > 0
      ? Math.min(retryAfter * 1000, 5000)
      : Math.min(500 * 2 ** attempt, 5000);
    await sleep(waitMs);
  }
}

async function requestToken(cfg, scope) {
  const basic = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString("base64");
  const res = await fetchWith429Backoff(`${cfg.authBase}/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: new URLSearchParams({ grant_type: "client_credentials", scope }),
  });
  const data = await res.json().catch(() => ({}));
  return { res, data };
}

async function getToken(cfg) {
  if (tokenCache.token && Date.now() < tokenCache.expiresAt - 30_000) {
    return tokenCache.token;
  }
  // Granular scopes for new backend clients; legacy `content` fallback for
  // older credentials (docs: requesting an ungranted scope -> invalid_scope).
  const modes = tokenCache.scopeMode
    ? [tokenCache.scopeMode]
    : [GRANULAR_SCOPES, "content.quran.read", "content"];
  let lastError = null;
  for (const scope of modes) {
    const { res, data } = await requestToken(cfg, scope);
    if (res.ok && data.access_token) {
      tokenCache = {
        token: data.access_token,
        expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000,
        scopeMode: scope,
      };
      return tokenCache.token;
    }
    lastError = { status: res.status, error: data.error || "token_request_failed" };
    if (data.error !== "invalid_scope") break; // only scope mismatch retries
  }
  const err = new Error("qf_token_failed");
  err.upstreamStatus = lastError?.status;
  err.upstreamError = lastError?.error;
  throw err;
}

async function qfGet(cfg, path) {
  const token = await getToken(cfg);
  const res = await fetchWith429Backoff(`${cfg.apiBase}${path}`, {
    headers: {
      "x-auth-token": token,
      "x-client-id": cfg.clientId,
      Accept: "application/json",
    },
  });
  if (res.status === 401) tokenCache = { token: null, expiresAt: 0, scopeMode: tokenCache.scopeMode };
  return res;
}

/**
 * Resolve the Quran Foundation translation id for a language.
 * Returns { id, translationLang, fallback }: when no translation exists
 * for the language, id is the English one and fallback=true.
 * Resolution order: env pin -> cached -> live /resources/translations
 * (candidate id if present in that language's list, else first listed).
 */
async function resolveTranslation(cfg, lang) {
  const pinned = cfg.translationOverrides[lang];
  if (pinned) return { id: pinned, translationLang: lang, fallback: false };
  if (lang === "en") {
    return { id: CANDIDATE_TRANSLATION_IDS.en, translationLang: "en", fallback: false };
  }
  const cached = translationCache.get(lang);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.id
      ? { id: cached.id, translationLang: lang, fallback: false }
      : englishFallback();
  }
  let id = null;
  try {
    const res = await qfGet(cfg, `/resources/translations?language=${lang}`);
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      const list = Array.isArray(data.translations)
        ? data.translations
        : Array.isArray(data.data) ? data.data : [];
      const ids = list
        .map((entry) => (entry && entry.id != null ? String(entry.id) : null))
        .filter(Boolean);
      const candidate = CANDIDATE_TRANSLATION_IDS[lang];
      id = candidate && ids.includes(candidate) ? candidate : ids[0] ?? null;
    }
  } catch {
    id = null; // resolution failure -> honest English fallback below
  }
  translationCache.set(lang, {
    id,
    // Cache hits a day; misses only an hour so a newly added QF
    // translation is picked up without a redeploy.
    expiresAt: Date.now() + (id ? 24 : 1) * 3600 * 1000,
  });
  return id ? { id, translationLang: lang, fallback: false } : englishFallback();
}

function englishFallback() {
  return { id: CANDIDATE_TRANSLATION_IDS.en, translationLang: "en", fallback: true };
}

function stripHtml(text) {
  return String(text || "")
    .replace(/<sup[^>]*>.*?<\/sup>/gi, "") // footnote markers
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeVerse(v, lang) {
  const [surah, ayah] = String(v.verse_key || "").split(":").map(Number);
  const translation = Array.isArray(v.translations) && v.translations[0]
    ? stripHtml(v.translations[0].text)
    : "";
  return {
    surah: surah || v.chapter_id || null,
    ayah: ayah || v.verse_number || null,
    arabic: v.text_uthmani || "",
    translation,
    lang,
  };
}

async function fetchRange(cfg, surah, from, to, resolved) {
  const translationId = resolved.id;
  const lang = resolved.translationLang;
  const params = new URLSearchParams({
    from: `${surah}:${from}`,
    to: `${surah}:${to}`,
    fields: "text_uthmani",
    per_page: String(Math.min(to - from + 1, 300)),
  });
  if (translationId) params.set("translations", translationId);
  let res = await qfGet(cfg, `/verses/by_range?${params}`);
  if (!res.ok && (res.status === 400 || res.status === 404)) {
    // Fallback shape: whole chapter page, filtered client-side here.
    const p2 = new URLSearchParams({
      fields: "text_uthmani",
      per_page: "300",
      page: "1",
    });
    if (translationId) p2.set("translations", translationId);
    res = await qfGet(cfg, `/verses/by_chapter/${surah}?${p2}`);
    if (!res.ok) return { res, verses: null };
    const data = await res.json().catch(() => ({}));
    const all = (data.verses || []).map((v) => normalizeVerse(v, lang));
    return { res, verses: all.filter((v) => v.ayah >= from && v.ayah <= to) };
  }
  if (!res.ok) return { res, verses: null };
  const data = await res.json().catch(() => ({}));
  return { res, verses: (data.verses || []).map((v) => normalizeVerse(v, lang)) };
}

function sendJson(res, status, body, extraHeaders = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  // Same-origin only: no Access-Control-Allow-Origin wildcard. The SPA and
  // Tauri shell call this through their own origin / configured API base.
  for (const [k, v] of Object.entries(extraHeaders)) res.setHeader(k, v);
  res.end(JSON.stringify(body));
}

const isIntIn = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;

export default async function handler(req, res) {
  const cfg = config();
  const url = new URL(req.url, "http://localhost");
  const route = url.pathname.replace(/^\/api\/quran\/?/, "").replace(/\/$/, "");

  if (req.method !== "GET") {
    return sendJson(res, 405, { error: "method_not_allowed" });
  }

  if (route === "status" || route === "") {
    return sendJson(res, 200, {
      configured: cfg.configured,
      environment: cfg.configured ? cfg.environment : "unconfigured",
      surahScope: cfg.configured
        ? (cfg.environment === "production" ? "114 surahs" : "2 surahs (prelive)")
        : "unconfigured",
      cachePolicy: CACHE_CONTROL,
      supportedLanguages: SUPPORTED_LANGS,
    }, { "Cache-Control": "no-store" });
  }

  if (route !== "verses" && route !== "sync") {
    return sendJson(res, 404, { error: "not_found", message: `Unknown route: ${route}` });
  }

  if (!cfg.configured) {
    return sendJson(res, 503, {
      error: "qf_not_configured",
      message:
        "Quran Foundation credentials are not configured on the server " +
        "(QF_CLIENT_ID / QF_CLIENT_SECRET). Quran text is served only via " +
        "the Quran Foundation Content API; see README provisioning steps.",
      environment: "unconfigured",
    }, { "Cache-Control": "no-store" });
  }

  const requestedLang = (url.searchParams.get("lang") || "en").toLowerCase();
  const lang = SUPPORTED_LANGS.includes(requestedLang) ? requestedLang : "en";

  try {
    if (route === "verses") {
      const surah = Number(url.searchParams.get("surah"));
      const from = Number(url.searchParams.get("from"));
      const to = Number(url.searchParams.get("to") || from);
      if (!isIntIn(surah, 1, 114) || !isIntIn(from, 1, 286) ||
          !isIntIn(to, from, 286) || to - from > 50) {
        return sendJson(res, 400, {
          error: "invalid_params",
          message: "Expected surah 1-114, from>=1, to>=from, range <= 51 ayahs.",
        });
      }
      const resolved = await resolveTranslation(cfg, lang);
      const { res: upstream, verses } = await fetchRange(cfg, surah, from, to, resolved);
      if (!verses) {
        return sendJson(res, upstream.status === 429 ? 429 : 502, {
          error: "qf_upstream_error",
          message: `Quran Foundation Content API returned HTTP ${upstream.status}.`,
          environment: cfg.environment,
        }, { "Cache-Control": "no-store" });
      }
      const body = {
        verses,
        lang,
        translationLang: resolved.translationLang,
        translationId: resolved.id,
        fallback: resolved.fallback,
        environment: cfg.environment,
      };
      const etag = `"${createHash("sha256").update(JSON.stringify(body)).digest("hex")}"`;
      if (req.headers["if-none-match"] === etag) {
        res.statusCode = 304;
        res.setHeader("ETag", etag);
        res.setHeader("Cache-Control", CACHE_CONTROL);
        return res.end();
      }
      return sendJson(res, 200, body, { "Cache-Control": CACHE_CONTROL, ETag: etag });
    }

    // route === "sync": verses-batch sync for the client's seed ayah set.
    const keysRaw = url.searchParams.get("keys") || "";
    const keys = keysRaw.split(",").map((k) => k.trim()).filter(Boolean);
    if (keys.length === 0 || keys.length > 300) {
      return sendJson(res, 400, {
        error: "invalid_params",
        message: "Expected ?keys=23:12,23:13,... (1-300 keys).",
      });
    }
    const parsed = [];
    for (const key of keys) {
      const m = /^(\d{1,3}):(\d{1,3})$/.exec(key);
      if (!m || !isIntIn(Number(m[1]), 1, 114) || !isIntIn(Number(m[2]), 1, 286)) {
        return sendJson(res, 400, {
          error: "invalid_params",
          message: `Invalid verse key: ${key}`,
        });
      }
      parsed.push({ surah: Number(m[1]), ayah: Number(m[2]) });
    }
    // Group consecutive ayahs of the same surah into range fetches.
    parsed.sort((a, b) => a.surah - b.surah || a.ayah - b.ayah);
    const groups = [];
    for (const p of parsed) {
      const last = groups[groups.length - 1];
      if (last && last.surah === p.surah && p.ayah <= last.to + 1) {
        last.to = Math.max(last.to, p.ayah);
      } else groups.push({ surah: p.surah, from: p.ayah, to: p.ayah });
    }
    const wanted = new Set(parsed.map((p) => `${p.surah}:${p.ayah}`));
    const resolved = await resolveTranslation(cfg, lang);
    const verses = [];
    for (const g of groups) {
      const { res: upstream, verses: got } = await fetchRange(cfg, g.surah, g.from, g.to, resolved);
      if (!got) {
        return sendJson(res, upstream.status === 429 ? 429 : 502, {
          error: "qf_upstream_error",
          message: `Quran Foundation Content API returned HTTP ${upstream.status}.`,
          environment: cfg.environment,
        }, { "Cache-Control": "no-store" });
      }
      verses.push(...got.filter((v) => wanted.has(`${v.surah}:${v.ayah}`)));
    }
    const etag = `"${createHash("sha256")
      .update(JSON.stringify({ verses, lang, translationId: resolved.id, env: cfg.environment }))
      .digest("hex")}"`;
    if (req.headers["if-none-match"] === etag) {
      res.statusCode = 304;
      res.setHeader("ETag", etag);
      res.setHeader("Cache-Control", CACHE_CONTROL);
      return res.end();
    }
    return sendJson(res, 200, {
      verses,
      etag,
      syncedAt: new Date().toISOString(),
      lang,
      translationLang: resolved.translationLang,
      translationId: resolved.id,
      fallback: resolved.fallback,
      environment: cfg.environment,
      mode: "verses-batch",
    }, { "Cache-Control": CACHE_CONTROL, ETag: etag });
  } catch (err) {
    // Never log secrets or tokens; error class only.
    console.error("quran proxy error:", err?.message || "unknown");
    return sendJson(res, 502, {
      error: "qf_upstream_error",
      message: "Could not reach the Quran Foundation Content API.",
      // Non-secret upstream diagnosis: invalid_client = wrong/mismatched
      // credential pair or prelive pair used with QF_ENV=production;
      // invalid_scope = scopes not granted to this app.
      upstreamStatus: err?.upstreamStatus || null,
      upstreamError: err?.upstreamError || null,
      environment: cfg.environment,
    }, { "Cache-Control": "no-store" });
  }
}
