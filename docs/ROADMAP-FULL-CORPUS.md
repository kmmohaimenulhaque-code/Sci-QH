# Roadmap: sorting the full corpus

Vision: every Quran ayah (6,236) and every hadith in the six books
(Bukhari ~7,563, Muslim ~7,563 incl. repeats, Abu Dawud ~5,274,
Tirmidhi ~3,956, Nasa'i ~5,761, Ibn Majah ~4,341; ~34k reports before
dedupe) classified into the 12-science / 49-subcategory / 148-topic
taxonomy, or honestly marked "no science topic" (most ayahs/hadith are
law, worship, history, ethics — forcing them into science topics would
be concordism and is explicitly out of scope).

## Principles (non-negotiable)

1. Quran text is never bundled or redistributed. Classification data
   stores surah:ayah pointers only; text hydrates from Quran
   Foundation Content API / Content Sync on the user's device.
2. Hadith text comes from fawazahmed0/hadith-api (Unlicense), fetched
   and verified per report; grades always bound to gradedBy; Daif/Mawdu
   never presented as evidence.
3. Strength labels on every card: direct-mention / clear-allusion /
   reflection. "No topic" is a valid, common outcome.
4. No unsafe medical advice; remedies framed historically with modern
   evidence caveats.
5. Qaf AI is a research/verification aid (classical tafsir and
   commentary grounding), never the Quran text source.

## Pipeline

### Phase 1 — Corpus ingestion (pointers + hadith metadata)
- Ayahs: generate 6,236 pointer records (surah, ayah, surahName,
  juz/page metadata from Quran Foundation chapter metadata).
- Hadith: mirror fawazahmed0 editions (eng+ara, six books) into a
  build-time cache; extract number, arabicnumber, grades, chapter.
  Estimated raw size: 60-120 MB JSON; never shipped whole — see
  Phase 4 packaging.
- Dedupe parallel reports across books into one card with
  references[] (matn similarity + narrator chain heuristics, human
  spot-check). Expected unique cards: ~18-22k.

### Phase 2 — Batch classification
- Classifier (LLM) proposes per item: topicPath candidates (0-3),
  strength, one-line rationale, confidence. Prompt includes taxonomy
  definitions and the anti-concordism rules; "no topic" encouraged.
- Throughput: ~6,236 ayahs + ~20k hadith cards. At 50 items/batch
  with structured output, ~525 batches. Cost/time depends on model;
  run offline, cache every proposal with model+prompt version for
  reproducibility.
- Deterministic pre-filters first (keyword maps for water, stars,
  plants, animals, body, numbers...) to route obvious candidates and
  shrink LLM load; filters propose, never decide.

### Phase 3 — Human review gates (the real bottleneck)
- Gate A (auto-accept): none. Nothing ships unreviewed.
- Gate B (single reviewer): high-confidence direct-mention with
  classical tafsir support.
- Gate C (two reviewers + Qaf classical check): clear-allusion,
  anything medical, embryology, cosmology, anything a reviewer flags.
- Sampling QA: random 5% of accepted + 5% of "no topic" re-reviewed;
  target <2% misclassification before release.
- Reviewer tooling: queue UI showing pointer, hydrated text (from
  reviewer's own QF sync), proposal, Qaf passages side by side;
  accept / reassign / reject / no-topic in one keystroke.
- Honest sizing: at 60 items/hour/reviewer, 26k items ≈ 430
  reviewer-hours. This is a community project, not a weekend.

### Phase 4 — Packaging & delivery
- Ship classification index only: pointer + topicPath + strength +
  short explanation. Estimated 8-15 MB compressed for full corpus;
  split per-science packs for lazy download, .qscience-compatible.
- Hadith text: bundle seed set; full books lazy-fetched from CDN
  (Unlicense) into IndexedDB, or per-book offline packs.
- Versioned data releases with changelog; app pins data version;
  corrections flow through GitHub issues with reference + rationale.

### Phase 5 — Qaf verification sampling
- Qaf Pro/Max allowance is the constraint (searches/week). Budget:
  verify 100% of Gate C, sample 10% of Gate B, re-verify on dispute.
- Cache Qaf passage IDs in curation metadata (not passage text) so
  notes are auditable without redistributing library content.

## Milestones
1. v0.2: 500-600 curated entries, all 148 topics covered (this build).
2. v0.3: ayah-pointer index for all 6,236 with proposals, review UI.
3. v0.4: hadith dedupe + proposals for Bukhari+Muslim.
4. v1.0: full six books classified, QA sampling passed, per-science packs.
