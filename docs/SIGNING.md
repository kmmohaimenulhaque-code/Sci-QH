# Signing & release secrets

Every signing secret is **optional**. The release workflow
(`.github/workflows/release.yml`) checks whether each secret is present:

- Present → that platform is signed (and, on macOS, notarized).
- Absent → that platform still builds and ships, labelled **UNSIGNED** in the
  release notes (Android falls back to a debug-signed APK named
  `...-android-UNSIGNED.apk`). Missing secrets never fail the release.

Add secrets in GitHub: **repo → Settings → Secrets and variables → Actions →
New repository secret**. Never commit signing material; `.gitignore` already
blocks `*.keystore`, `*.jks`, `keystore.properties`, `*.p12`, `*.pfx`.

| Secret | Platform | Required for |
| --- | --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Android | Signed release APK |
| `ANDROID_KEYSTORE_PASSWORD` | Android | Signed release APK |
| `ANDROID_KEY_ALIAS` | Android | Signed release APK |
| `ANDROID_KEY_PASSWORD` | Android | Signed release APK |
| `APPLE_CERTIFICATE` | macOS | Developer ID signing |
| `APPLE_CERTIFICATE_PASSWORD` | macOS | Developer ID signing |
| `APPLE_SIGNING_IDENTITY` | macOS | Developer ID signing |
| `APPLE_ID` | macOS | Notarization |
| `APPLE_PASSWORD` | macOS | Notarization (app-specific password) |
| `APPLE_TEAM_ID` | macOS | Notarization |
| `WINDOWS_CERTIFICATE` | Windows | Authenticode signing |
| `WINDOWS_CERTIFICATE_PASSWORD` | Windows | Authenticode signing |
| `TAURI_SIGNING_PRIVATE_KEY` | Updater (optional) | Signed auto-updates |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Updater (optional) | Signed auto-updates |

## Android

Create a release keystore once, keep it backed up somewhere safe (losing it
means you can never update the app on the Play Store under the same listing):

```bash
keytool -genkeypair -v \
  -keystore release.keystore \
  -alias sciqh \
  -keyalg RSA -keysize 2048 -validity 10000
```

Then add the four secrets:

```bash
# ANDROID_KEYSTORE_BASE64 (Linux)
base64 -w0 release.keystore
# macOS: base64 -i release.keystore | tr -d '\n'
```

- `ANDROID_KEYSTORE_BASE64` — output of the command above.
- `ANDROID_KEYSTORE_PASSWORD` — keystore password you set.
- `ANDROID_KEY_ALIAS` — e.g. `sciqh`.
- `ANDROID_KEY_PASSWORD` — key password (often the same as the keystore one).

The workflow decodes the keystore into `src-tauri/gen/android/`, writes
`keystore.properties`, and patches `app/build.gradle.kts` with a `release`
signing config if the generated template does not already read it.

**Unsigned fallback:** debug-signed APK, installable by sideloading, not
acceptable for the Play Store, and it cannot upgrade a release-signed install.

### Android project generation

`src-tauri/gen/android` is generated, not hand-written, and is gitignored.
The release workflow runs `npm run tauri android init` automatically if it is
missing. Locally:

```bash
npm run tauri android init   # once; needs JDK 17 + Android SDK/NDK
npm run tauri android dev    # run on device/emulator
npm run tauri android build -- --apk
```

## macOS (signing + notarization)

Requires a paid **Apple Developer Program** membership ($99/year).

1. In Xcode (Settings → Accounts → Manage Certificates) or the Apple
   Developer portal, create a **Developer ID Application** certificate.
2. Export it from Keychain Access as a `.p12` with a password.
3. Add secrets:
   - `APPLE_CERTIFICATE` — base64 of the `.p12`
     (`base64 -i cert.p12 | tr -d '\n'`).
   - `APPLE_CERTIFICATE_PASSWORD` — the `.p12` export password.
   - `APPLE_SIGNING_IDENTITY` — e.g.
     `Developer ID Application: Your Name (TEAMID)`.
   - `APPLE_ID` — your Apple ID email.
   - `APPLE_PASSWORD` — an **app-specific password** from
     appleid.apple.com (Sign-In and Security → App-Specific Passwords),
     not your account password.
   - `APPLE_TEAM_ID` — 10-character Team ID from the Developer portal.

`tauri-action` imports the certificate, signs, submits for notarization, and
staples the ticket when all of these are present.

**Unsigned fallback:** `.dmg` still ships; Gatekeeper blocks first launch and
users must right-click → Open. Fine for testing, poor for public release.

## Windows (Authenticode)

Options, cheapest first:

1. **Azure Trusted Signing** (Microsoft's managed service, ~$10/month, no
   hardware token): identity validation, then sign in CI with the
   `azure/trusted-signing-action` or `signtool` + the Trusted Signing dlib.
   This workflow does not yet wire Azure Trusted Signing; if you adopt it,
   replace the certificate-import step with that action. Note: certificates
   are short-lived and SmartScreen reputation builds quickly.
2. **OV code-signing certificate** from a CA (Sectigo, DigiCert, SSL.com…):
   since June 2023 these are issued on hardware tokens / cloud HSMs, so a
   plain `.pfx` export may not be available. Ask the CA about CI signing.
3. **EV certificate**: instant SmartScreen reputation, hardware token,
   most expensive.
4. **Self-signed `.pfx`** (free, testing only): SmartScreen still warns.

For a `.pfx`-based certificate, add:

```powershell
# WINDOWS_CERTIFICATE (base64 of the .pfx)
[Convert]::ToBase64String([IO.File]::ReadAllBytes("cert.pfx"))
```

- `WINDOWS_CERTIFICATE` — base64 of the `.pfx`.
- `WINDOWS_CERTIFICATE_PASSWORD` — its password.

The workflow imports it into the runner's certificate store and passes
`bundle.windows.certificateThumbprint` (SHA-256, DigiCert timestamp) to the
Tauri bundler, so both the NSIS `.exe` and the `.msi` are signed.

**Unsigned fallback:** installers still ship; SmartScreen shows
"Windows protected your PC" and users choose More info → Run anyway.

## Tauri updater signing (optional, future)

If/when the in-app updater is enabled, generate a keypair once:

```bash
npm run tauri signer generate -- -w ~/.tauri/sciqh.key
```

Put the public key in `tauri.conf.json` (`plugins.updater.pubkey`) and add
`TAURI_SIGNING_PRIVATE_KEY` (contents of the private key file) plus
`TAURI_SIGNING_PRIVATE_KEY_PASSWORD` as secrets. The release workflow already
forwards these to `tauri-action`. Losing this key means existing installs
cannot verify future updates, so back it up.

## Cutting a release

```bash
git tag v0.1.0
git push origin v0.1.0
```

or run **Actions → Release → Run workflow** with a version input. The
workflow builds Windows (`.exe` + `.msi`), macOS Intel + Apple Silicon
(`.dmg`), Linux (`.AppImage` + `.deb`), and Android (`.apk`), attaches them
to a GitHub Release with generated notes, and adds `SHA256SUMS.txt`.
