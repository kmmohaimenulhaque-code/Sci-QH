# Sci-QH Full v2 — Complete Library (apply guide)

Full codebase in one tree: 515 curated entries + science packs +
**Complete Library** optional download (all 33,426 hadith cards of the
six books + classification of all 6,236 ayahs), 13 languages RTL +
native numerals, prayer/notification anchors, camera QR, daily card,
shelves, seals, share-card image, error boundaries, privacy/export.

Complete Library packs live in `public/packs/complete/` (per-book JSON +
ayahs.json + manifest.json with SHA-256, raw/gzip sizes, counts).
Download is ~11.5 MB gzipped (57.2 MB raw). Install verifies each
pack checksum before storing in IndexedDB; browse/search/filter by
book, grade, science-topic vs no-topic, and review tier; ayahs browse
by surah and hydrate Arabic/translation via the Quran Foundation proxy
(no Quran text bundled). Hadith text: fawazahmed0/hadith-api
(Unlicense). Tier labels honest: qaf-verified = classical passage
found, NOT human review.

## Apply (terminal, in your cloned repo)

```bash
cd ~/"Desktop/SCI QH/Sci-QH"
unzip -o ~/Downloads/sci-qh-full-v2.zip
npm install
npm run validate:data
npm test
npm run build
git add -A
git commit -m "Sci-QH v0.3.0: Complete Library optional pack, full corpus offline"
git push origin main
git tag v0.3.0
git push origin v0.3.0
```

Single unzip suffices; no incremental zips needed. Vercel redeploys on
push. Env vars unchanged. Tag fires the release workflow.

Regenerate library packs (needs full-corpus dist-v3 sibling checkout):
`node scripts/build-complete-library.mjs`
