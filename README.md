# Sci-QH

**Science in the Quran — offline-first, signed, shareable knowledge packages.**

Sci-QH is a progressive web app (and optional Tauri desktop shell) that lets you explore curated scientific reflections linked to Quranic verses, import/export signed packages, and work fully offline.

## Features

- Offline-first PWA with service worker caching
- Curated entries linking science topics to Quranic ayat
- Taxonomy-driven browsing and search
- Signed package import/export (QR + file)
- Quran verse lookup via Quran Foundation API (with local fallback)
- Optional Tauri desktop build

## Quick start

```bash
npm install
npm run dev
```

Open http://localhost:5173

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Vite dev server |
| `npm run build` | Production build |
| `npm run preview` | Preview production build |
| `npm test` | Run tests |
| `npm run validate-data` | Validate entries + taxonomy |

## Environment

Copy `.env.example` to `.env.local` and set Quran Foundation credentials if you want live verse data beyond the bundled samples.

## Documentation

- [Curation guidelines](docs/CURATION.md)
- [Package signing](docs/SIGNING.md)

## License

MIT
