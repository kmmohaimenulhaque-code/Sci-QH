# Security Policy

## Supported versions

| Version | Supported |
|---|---|
| Latest release (v0.3.x and later) | Yes |
| Older releases | No, please update |

The live web app at https://sciqh.vercel.app always runs the latest
supported version.

## Reporting a vulnerability

Please report security issues **privately**, do not open a public issue.

- Preferred: GitHub private vulnerability reporting on this repository
  (Security tab, "Report a vulnerability").
- Include: affected version or URL, steps to reproduce, impact, and a
  proof of concept if you have one. Screenshots help.

We aim to acknowledge reports within **72 hours** and to ship a fix or a
mitigation plan within **14 days** for confirmed high-severity issues.
Credit is given in the release notes unless you ask otherwise.

## Safe harbour

Good-faith security research on your own installation or account is
welcome. Please do not access other people's data, degrade the live
service, or exfiltrate credentials. Testing the public API proxy with
reasonable request volumes is fine.

## Scope and design notes

Sci-QH is offline-first with no user accounts and no tracking.
Personalisation, bookmarks, streaks, and collections stay on-device.

Areas we especially want reports on:

- The Quran Foundation proxy (`api/quran/`): credential handling, scope
  enforcement, cache behaviour. Client credentials live only in server
  environment variables and must never reach the browser, the repo, or
  exported packages.
- Package import (`.qscience` files and chunked QR): checksum
  verification, sanitisation, parser robustness against malformed or
  hostile payloads, never-overwrite merge guarantees.
- Pack downloads: SHA-256 manifest verification before anything is
  stored.
- Camera QR scanning: permission handling and payload validation.
- Notification and prayer-time fetching: response validation.

Out of scope: vulnerabilities in third-party services themselves
(Quran Foundation, Aladhan, Vercel, jsDelivr), social engineering, and
issues requiring physical access to an unlocked device.

## Data integrity

Quran text is fetched only from the Quran Foundation Content API and is
never bundled in the app, in packages, or in this repository. Hadith
text comes from the Unlicense fawazahmed0 dataset with grades and
source links preserved. Every entry carries a review tier
(hand-curated, qaf-verified, qaf-sampled, auto-collected); tiers are
labelled honestly in the UI and are not a claim of human scholarly
review.
