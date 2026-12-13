# Sci-QH v0.3.2 fix patch

Fixes: CSP blocking prayer/geocoding/IP/fonts + camera/geolocation
Permissions-Policy; duplicate prayer error; share-card truncation (full
text, fonts shrink); camera in-app-webview message (13 languages);
Android SDK workflow hardening; version 0.3.2 everywhere.

```bash
cd ~/"Desktop/SCI QH/Sci-QH"
unzip -o ~/Downloads/sci-qh-fix-v0.3.2.zip
npm install
npm run validate:data && npm test && npm run build
git add -A
git commit -m "Sci-QH v0.3.2: CSP prayer fix, share card full text, camera webview message, Android workflow"
git push origin main
git tag v0.3.2 && git push origin v0.3.2
```

Vercel redeploys on push. Hard-refresh sciqh.vercel.app after deploy
(old service worker may serve the previous build once).
