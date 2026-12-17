# Glentree Serenity — 3D Interactive Villa Community Tour

**Premium 3 & 4 BHK Triplex Villas @ Nadergul, Hyderabad** · by Glentree Homes — *Built on Promise*

A local, production-grade 3D master plan and villa tour: 184 G+2 triplex villas on the digitized
18-acre master plan, both clubhouses, the waterfall entrance, five themed parks, 23 legend amenities,
the cycling track, a sun/dusk lighting study, street-walk mode and walk-through villa interiors.

## Run locally

```powershell
npm install
```

```powershell
npm run dev
```

Open http://localhost:5173. Everything loads from `/public` — no network, CDN or backend.

| Command              | What it does |
| -------------------- | ------------ |
| `npm run dev`        | Vite dev server on port 5173 |
| `npm run build`      | Type-check (`tsc --noEmit`) + production build into `dist/` |
| `npm run preview`    | Serve the production build on port 4173 |
| `npm run typecheck`  | TypeScript only |
| `npm run data`       | Regenerate `/public/data/*.json` from the digitized master plan (`scripts/generate-data.mjs`) |

## Data

`scripts/generate-data.mjs` holds the master plan digitization (plan points → meters, 0.67 m/pt,
North = −Z, 1 unit = 1 m) and writes:

| File | Contents |
| ---- | -------- |
| `villas.json` | 184 villas (plot numbers 1–185; the plan has no #107) with typology, plot, facing, BHK, GF/FF/SF areas, status, position, rotation, footprint |
| `parks.json` | Sahavas, Veer Garden, Aranya, Ekaanth, Ananda Vana |
| `amenities.json` | Legend items 01–23 |
| `clubhouses.json` | Club Serene (29,479 Sft.) and Veranda Pavilion (12,866 Sft.) with offerings |
| `roads.json` | 150-ft, 120-ft, 60-ft master plan roads, 40-ft and 30-ft internal roads, cycling loop |
| `site.json` | Compound wall, gate, feature wall, future development parcels, lake |
| `connectivity.json`, `specifications.json` | Brochure drive times, specifications, RERA / HMDA numbers |
| `cameraPresets.json`, `panoramas.json`, `floorplans.json` | Camera shots, eye-level spots, room schedules |

Brochure typologies are matched exactly (V200E 15, V200W 20, V267E 25, V267W 26, V300E 19, V300W 20);
the remaining 59 irregular corner plots use their master plan sizes with indicative built-up areas.
Villa statuses are mock values.

## Floor plan images (optional)

Drop `<typologyId>_<gf|ff|sf>.<png|jpg|webp>` (e.g. `V300E_gf.png`), or `<200|267|300>_<floor>` to share
across facings, into `/public/floorplans/`; the villa Details panel shows them. The app only requests
files that exist (a Vite plugin scans the folder), so nothing 404s.

## Interior QA walker (development only)

In `npm run dev`, the browser console has `__houseQA`: `await __houseQA.run(__houseQA.representatives())`
walks every ring, corner and direction of the villa types and stores the report in `window.__houseQAReport`.
It is not part of the production build.

## Project info

TS RERA No. P02400010707 · HMDA Permit No. 012013/LO/HMDA/3194/SMD/2024 · Architecture by VAC Architects ·
IGBC Gold Pre-Certified (Proposed) · Glentree Villas LLP
