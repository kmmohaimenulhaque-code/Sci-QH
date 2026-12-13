# Ayat & Science (Sci-QH)

Quran verses and Hadith from the six books, arranged by **science topics and
nested subcategories** — physics, chemistry, maths, biology, neuroscience and
more — each with a short, careful explanation, science citations, and an
honest strength label (`direct-mention`, `clear-allusion`, or `reflection`).
No concordist overclaiming: where a verse invites reflection rather than
stating a result, the card says so.

Offline-first, free, no ads, no sign-in. Share any card, topic, or whole
collection as a `.qscience` package file or as chunked QR codes that work
device-to-device with no server in between.

Built for the **BuildGood Ramadan Global Buildathon — Quran track**.

## Screenshots

| Home, daily card | Topic, corpus + gold seal |
|---|---|
| ![Home daily card](docs/screenshots/home-daily.png) | ![Topic corpus](docs/screenshots/topic-corpus.png) |

| Settings, 13 languages | Arabic RTL home |
|---|---|
| ![Settings 13 languages](docs/screenshots/settings-13-languages.png) | ![Arabic RTL home](docs/screenshots/arabic-rtl-home.png) |

| Prayer anchors + Ramadan map | Complete Library |
|---|---|
| ![Notifications and map](docs/screenshots/settings-notifications-map.png) | ![Complete Library](docs/screenshots/vault-library-card.png) |

![Library browse and search](docs/screenshots/library-page.png)

_Screenshots coming with the first tagged release._

## Features

- **Science taxonomy** — sciences → subcategories → topics, each topic holding
  dedicated ayah and hadith cards with explanations and citations.
- **Ayah cards** — Uthmani Arabic plus English/Bengali translation, hydrated
  at runtime from the Quran Foundation Content API through our backend proxy
  and cached on-device (Content Sync, 7-day refresh, ETag revalidation).
  **Raw Quran text is never bundled in this repo or the installers.**
- **Hadith cards** — parallel reports from the six books deduplicated into one
  card, with grade and grader attribution, sourced from the public-domain
  fawazahmed0/hadith-api dataset via jsDelivr.
- **Offline-first** — after first sync, browsing, search, and sharing work
  with no connection.
- **`.qscience` sharing + chunked QR** — export a card/topic/collection as a
  checksummed package file, or split it across QR codes for offline transfer.
  Adapted from the author's BIZSIM.tm (MIT) — declared reuse, see below.
  Exports contain only curation metadata, explanations, `surah:ayah` pointers
  and public-domain hadith payloads — never Quran Foundation text. The
  receiving device hydrates ayah text from its own synced cache.
- **Cross-platform** — web (Vercel), Windows, macOS (Intel + Apple Silicon),
  Linux, and Android via Tauri v2, from one codebase.

## Data sources & licences

| Source | What it provides | Licence / terms |
| --- | --- | --- |
| [Quran Foundation Content API](https://api-docs.quran.foundation) | **All Quran text and translations** (Uthmani script, Saheeh International EN, Bengali), chapter metadata, Content Sync | Quran Foundation API terms. Mandatory for the BuildGood Quran track. Accessed only through the confidential backend proxy in `api/quran/`; credentials are server-side env vars, never in the client. Text is cached on-device per Content Sync rules and refreshed every 7 days; it is not redistributed or bundled. |
| [fawazahmed0/hadith-api](https://github.com/fawazahmed0/hadith-api) via jsDelivr | Hadith Arabic/English text for the six books | Unlicense (public domain) |
| BIZSIM.tm (author's own project) | `.qscience` package format + chunked-QR transfer pattern | MIT — **declared reuse** for BuildGood (pre-event code, adapted) |
| Fonts | UI and Arabic typefaces bundled in `public/` | SIL Open Font License (OFL) — see font files for notices |
| Sci-QH code & curation | Taxonomy, explanations, lesson titles, app code | MIT — see [LICENSE](LICENSE) |

Curation method, sources, and review status: [docs/CURATION.md](docs/CURATION.md).

Qaf AI was used only as a curation research aid during development. It is
**not** a Quran text source, and no Qaf key exists in this repo or client.

Quran ID sign-in is intentionally excluded (no accounts, nothing leaves the
device except API reads). It may return later as an optional toggle for
bookmarks sync; it is not required for any feature.

## Architecture

```
┌─────────────────────────────┐        ┌──────────────────────────────┐
│ Client (web / Tauri shell)  │        │ Vercel serverless proxy      │
│  React + Vite SPA           │  GET   │  api/quran/[...path].js      │
│  IndexedDB: synced ayah     │ ─────► │  holds QF_CLIENT_SECRET,     │
│  cache, hadith cache,       │ /api/  │  OAuth2 client_credentials,  │
│  collections                │ quran/ │  granular content scopes     │
└──────────────┬──────────────┘        └──────────────┬───────────────┘
               │ jsDelivr (client-side)               │ x-auth-token +
               ▼                                      ▼ x-client-id
   fawazahmed0/hadith-api               Quran Foundation Content API
   (Unlicense, no proxy needed)         apis.quran.foundation/content/api/v4
```

Proxy endpoints (same-origin):

- `GET /api/quran/status` → `{configured, environment}`
- `GET /api/quran/verses?surah=23&from=12&to=14&lang=en|bn` → normalized
  `{verses:[{surah, ayah, arabic, translation, lang}]}`
- `GET /api/quran/sync?keys=23:12,23:13,...&lang=en|bn` → verses-batch sync
  for the seed ayah set, with a content-hash `ETag` (send `If-None-Match` to
  revalidate; `304` when unchanged).

When credentials are not configured, `status` reports
`environment: "unconfigured"` and `verses`/`sync` return
`503 {error: "qf_not_configured"}` — the app degrades honestly (hadith and
curation still work; ayah text shows a clear "not yet provisioned" state)
instead of bundling text or faking it.

## Setup

```bash
npm install
npm run dev          # Vite dev server on http://localhost:1420
```

The dev server proxies `/api` to `localhost:3000`. To run the Quran proxy
locally, use the Vercel CLI in a second terminal:

```bash
cp .env.example .env.local   # fill in QF credentials (see below)
npx vercel dev               # serves the SPA + /api/quran/* on :3000
```

Without credentials the app still runs; ayah text stays in the honest
unconfigured state described above.

### Quran Foundation provisioning

1. Create a **Backend/server app** in the Quran Foundation Developer Console
   (via https://api-docs.quran.foundation). A browser/mobile (public) client
   gets no Content scope — it must call this backend proxy.
2. Enable the **Client Credentials** grant. New backend clients receive the
   granular scopes `content.quran.read`, `content.translations.read`,
   `content.tafsirs.read`, `content.audio.read`, `content.metadata.read`,
   `content.sync.read` (older credentials hold legacy `content`; the proxy
   tries granular first and falls back once on `invalid_scope`).
3. New apps start in **pre-live**: `apis-prelive.quran.foundation` serves
   **Surahs 1–2 only**. Use it for development (`QF_ENV=prelive`).
4. For the full 114 surahs, use the production credentials with
   `QF_ENV=production` (`apis.quran.foundation`).
5. Set the env vars (locally in `.env.local`, in production in Vercel
   Project Settings → Environment Variables). See [.env.example](.env.example):
   `QF_CLIENT_ID`, `QF_CLIENT_SECRET`, `QF_ENV`, `QF_TRANSLATION_EN`
   (default `20` = Saheeh International), `QF_TRANSLATION_BN` (empty =
   auto-resolve the first Bengali translation from the live catalog; pin it
   once verified).

Never put the client secret in any `VITE_`-prefixed variable or client code.

## Build & release

```bash
npm run build        # typecheck + Vite production build -> dist/
npm run typecheck
npm run validate:data
npm test
npm run tauri dev    # desktop shell (needs Rust + platform deps)
```

Releases are tag-driven. Pushing `v0.1.0` builds Windows (NSIS `.exe` +
`.msi`), macOS Intel + Apple Silicon (`.dmg`), Linux (`.AppImage` + `.deb`),
and Android (`.apk`), and attaches everything plus `SHA256SUMS.txt` to a
GitHub Release:

```bash
git tag v0.1.0
git push origin v0.1.0
```

Signing (Android keystore, Apple Developer ID + notarization, Windows
Authenticode) is wired from GitHub secrets with a clearly-labelled unsigned
fallback per platform. Full instructions: [docs/SIGNING.md](docs/SIGNING.md).

## BuildGood notes

- **Quran track compliance:** all Quran content comes from the mandatory
  Quran Foundation APIs (Content API through the backend proxy + Content
  Sync). No Quran text is bundled, scraped, or sourced from Qaf or any other
  provider. Quran ID is not used because the app has no sign-in.
- **Declared reuse:** the `.qscience` package + chunked-QR sharing pattern is
  adapted from the author's pre-event BIZSIM.tm (MIT). Everything else —
  taxonomy, curation, app — was built for this event. Quran-Board is a
  separate pre-existing app and is not reused or submitted here.
- **Freeze rule:** the submitted app and code are frozen as submitted;
  post-deadline fixes go in later releases, not into the judged build.

## Licence

MIT for code, see [LICENSE](LICENSE). CC BY 4.0 for the curation layer
(taxonomy, classifications, explanations), see [LICENSE-DATA.md](LICENSE-DATA.md).
Quran text and translations remain under Quran Foundation terms and are
served at runtime, never bundled. Hadith dataset: Unlicense.
Security reports: see [SECURITY.md](SECURITY.md).
