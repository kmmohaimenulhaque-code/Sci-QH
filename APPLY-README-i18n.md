# Sci-QH full i18n patch

Curated content now fully translated: 148 topic names + 515 entry titles,
explanations and classical notes in fr, ar, es, pt, de, ru, zh, hi, ur, bn,
id, ja. Lazy per-language files in public/locales/, cached offline by the
service worker after first use. Corpus/Complete Library entries remain
English with the localised honest label. Agent translation; native-speaker
review pending.

Stacks with sci-qh-bundle-android-map.zip in either order (different files,
conflicts unlikely; both touch nothing in common except possibly App.tsx
context lines, apply this one last if unsure).

```bash
cd ~/"Desktop/SCI QH/Sci-QH"
unzip -o ~/Downloads/sci-qh-full-i18n.zip
npm install && npm run validate:data && npm test && npm run build
git add -A
git commit -m "Full i18n: curated content translated in 12 languages"
git push origin main
```
Hard-refresh after Vercel redeploys.
