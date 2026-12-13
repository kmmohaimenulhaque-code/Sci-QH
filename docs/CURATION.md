# Sci-QH Curation Guidelines

How entries in `src/data/entries.json` are proposed, verified and graded.
The data contract is `src/lib/types.ts`; the topic tree is
`src/data/taxonomy.json` (12 sciences, 49 subcategories, 148 topics).
Run `node scripts/validate-data.mjs` (or `npm run validate:data`) after
every edit. It must pass before anything ships.

## The one-sentence rule

Sci-QH presents **connections and reflections** between revelation and the
natural world. It never claims a verse or hadith "proves" a scientific
theory, and it never bends either the text or the science to force a match.

## Entry anatomy

Each entry is one card: a stable kebab `id`, a `topicPath`
`[scienceId, subcategoryId, topicId]` that exists in the taxonomy, a short
`title`, a mandatory `strength` label, a 2–4 sentence plain-language
`explanation`, at least one checkable `scienceCitations` entry, optional
`classicalNote`, `relatedIds` that resolve, and a `reviewerStatus`.

### Ayah entries are pointers, never text

An ayah entry carries only `{surah, ayahFrom, ayahTo, surahName}`.
**No Quran Arabic, translation or transliteration is ever bundled** in
`entries.json`, in `.qscience` packages, or in QR payloads. This is a
Quran Foundation terms requirement and a BuildGood rule: Quran text
hydrates at runtime from the device's own Quran Foundation Content Sync
cache. The validator rejects Arabic script and text-like keys anywhere in
an ayah entry.

### Hadith entries carry public-domain text, verified live

Hadith Arabic and English text comes from the
[fawazahmed0/hadith-api](https://github.com/fawazahmed0/hadith-api)
dataset (Unlicense / public domain), served via jsDelivr. Every reference
must be fetched and read before it is added:

1. Find the edition key in
   `https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions.json`
   (for example `eng-bukhari`, `ara-muslim`, `eng-tirmidhi`).
2. Fetch the individual hadith
   `.../editions/{edition}/{datasetNumber}.json` in both English and
   Arabic editions and confirm the text exists and is actually on topic.
3. Store `datasetEdition` + `datasetNumber` (the lookup key), the
   sunnah.com-aligned `number`, the canonical `book` name, and `grade`
   with `gradedBy`.

Numbering caution: `datasetNumber` is the dataset's sequential index and
is **not** always the sunnah.com number. For Sahih Muslim especially, the
sunnah.com number comes from the dataset's `arabicnumber` field, where a
`.01` suffix maps to the lettered form `a`, `.02` to `b`, and so on
(example: dataset 6723, arabicnumber 2643.01 → Muslim 2643a). Always
record both numbers; never assume they are equal.

Parallel reports of the same hadith (for example Bukhari + Muslim) are
deduplicated into **one** entry whose `hadith.references` array lists each
report. The displayed Arabic/English text is taken from the first
reference's editions, trimmed only if extremely long, with an ellipsis
marking the trim.

### Grading

- Sahih al-Bukhari and Sahih Muslim reports are recorded as
  `grade: "Sahih"`, `gradedBy: "<book> collection"`, because inclusion in
  those collections is the grading; the dataset returns no per-hadith
  grades for them.
- For the Sunan and Jami`, use a grade the dataset actually returns,
  naming the grader (the seed set uses Al-Albani where available).
- **Weak (Daif) or fabricated (Mawdu) hadith are never presented as
  evidence.** The validator rejects them. If graders disagree and a
  respected grader marks a report weak, prefer a stronger parallel report
  or drop the entry; never silently pick the flattering grade.

## Strength labels (mandatory, honest)

| Label | Meaning | Example |
|---|---|---|
| `direct-mention` | The text explicitly names the phenomenon, practice or quantity. | 57:25 names iron; the quarantine hadith states movement restriction. |
| `clear-allusion` | The text describes something that clearly corresponds to the science, in pre-modern language, without naming the modern concept. | 23:12–14 staged creation in the womb; 24:40 layered darkness in a deep sea. |
| `reflection` | A thematic or moral resonance that invites thought; the text is not describing the science. | 24:35 light imagery and optics; 96:15–16 forelock and prefrontal control. |

When in doubt, label **down**, not up. A `reflection` honestly labelled is
worth more than a `direct-mention` that a knowledgeable reader would
dispute. Note known translation debates in the explanation itself (the
seed set does this for 51:47, "expanding").

## Explanations

- 2–4 plain-language sentences. A curious teenager should follow it.
- State what the text says, state what the science says, then state the
  connection with its limits. The third move is where honesty lives.
- Never write "this verse proves that theory", "science has confirmed the
  Quran", or similar concordist overclaims. The validator flags the
  crudest forms; reviewers catch the rest.
- Medical entries report narrations; they do not prescribe. Honey, siwak
  and similar cards must leave treatment decisions to clinicians and must
  not present a remedy as a cure-all.
- Counts and quantities in texts (for example "three hundred and sixty
  joints") are reported as narrated, with a note where modern counting
  conventions differ.

## Science citations

Every entry carries at least one real, checkable citation: a textbook
(OpenStax, Campbell Biology, Kandel's Principles of Neural Science), an
institution (NASA, NOAA, USGS, WHO, UNEP, UNESCO), or a named journal
article. **No fabricated DOIs, no invented page numbers, no citation you
have not confirmed exists.** If you cannot source the science claim, the
entry does not ship.

## Classical notes and the Qaf research aid

`classicalNote` grounds a card in tafsir or hadith commentary and must
name its source (work, author, volume/page where known). During seed
curation, classical sources were located with the Qaf AI search over its
classical Arabic library, under the user's authorisation. Qaf is a
**research aid only**:

- It does **not** satisfy BuildGood's Quran Foundation rule and must
  never be cited as the source of Quran text.
- Notes paraphrase the classical discussion in our own words; Quran text
  returned inside search results is never copied into data files.
- No API key ever appears in repository files, docs or packages.

## Banned moves

1. **Forced concordism** — stretching Arabic wording, cherry-picking a
   translation, or mis-stating the science to manufacture a match.
2. **Weak hadith as sahih** — upgrading grades, hiding grader
   disagreement, or citing a report you have not read in the dataset.
3. **Unsourced science** — claims with no textbook/institution behind
   them, or citations invented to look scholarly.
4. **Unlicensed text** — bundling Quran Arabic/translation anywhere, or
   hadith text from a source whose licence is unknown. Hadith text here
   is fawazahmed0 (Unlicense) only.
5. **Invented references** — a surah:ayah or hadith number from memory
   that was not verified. If you cannot verify an entry, drop it.
6. **Unsafe advice** — presenting historical remedies or practices as
   instructions where modern guidance says otherwise. (The seed set
   dropped the house-fly hadith card for exactly this reason: whatever
   its authenticity, a card must not read as advice to dip a fly in a
   drink.)

## Workflow for a new entry

1. **Propose**: pick a taxonomy topic, draft title, strength label and
   explanation, and name the science citation.
2. **Verify the text**: ayah pointer checked against the surah/ayah
   numbering; hadith fetched live from the dataset in English and Arabic
   and read in full.
3. **Verify the science**: open the cited source and confirm it supports
   the claim as worded.
4. **Ground classically** where practical: find a tafsir/commentary
   reference and record it in `classicalNote`.
5. **Validate**: `node scripts/validate-data.mjs` passes; counts per
   science stay balanced (seed target 5–9 per science, mixed types).
6. **Review**: a second reader checks strength label honesty and banned
   moves, then flips `reviewerStatus` to `verified`. Unreviewed cards
   stay `pending` and are not presented as verified in the app.

## Data sources and licences

| Source | Used for | Licence / terms |
|---|---|---|
| Quran Foundation Content Sync | Quran Arabic/translation at runtime only | Quran Foundation terms; text never bundled or redistributed by Sci-QH |
| fawazahmed0/hadith-api (jsDelivr) | Hadith Arabic/English text, grades, numbering | Unlicense (public domain) |
| Qaf AI classical library | Locating tafsir/commentary for `classicalNote` | Research aid under user authorisation; not a text source |
| Taxonomy + explanations + citations | Original curation metadata | Project's own work; shareable in `.qscience` packages |

## Seed set provenance (v1)

72 entries, 6 per science, 49 ayah pointers and 23 hadith cards covering
31 verified references. Every hadith reference was fetched individually
from the jsDelivr CDN in both `eng-*` and `ara-*` editions during
curation (editions used: eng/ara-bukhari, eng/ara-muslim,
eng/ara-abudawud, eng/ara-tirmidhi, eng/ara-ibnmajah). 21 entries carry a
Qaf-grounded `classicalNote`. Dropped during curation: the water-wastage
hadith (Ibn Majah 425, graded Daif by all dataset graders), the honest
merchant hadith (Ibn Majah 2139, Daif), the house-fly card (unsafe-advice
rule above), and the Muslim introduction isnad statement (not present as
a numbered hadith in the dataset; replaced by Bukhari 108 on fabricating
against the Prophet ﷺ).
