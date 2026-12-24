# DAWRA TN — Testing Report

Four layers of verification, from HTTP contract to deck pixels. All
results below were produced against the live **workspace** through
the real API, browser and build chain.

---

## 1 · Backend API suite — `backend/test/run-tests.js`

Self-contained (no external test framework). Starts its own server if one
is not already running, authenticates as admin, and walks the whole
platform.

```powershell
cd backend
node test/run-tests.js
```

**Latest run: 108 / 108 checks passed — AI service LIVE (real model output).**

| # | Section | What it proves |
|---|---|---|
| 1 | Service health | `/api/health` ok; `/api/config` reports maps mode; **API key never appears in a response** |
| 2 | Authentication & authorisation | wrong password → 401; missing token → 401; admin/manager/operator roles enforced (operator creating an order → 403); registration creates business + admin; password change validates the current password |
| 3 | Order management | list/filter/search/pagination; create computes depot distance; detail returns timeline; field validation (400 + `details.field`); the **controlled status workflow** — `pending → scheduled → in_progress → delivered` allowed, `scheduled → delivered` blocked, invalid status rejected |
| 4 | Customers & operators | CRUD + role gates |
| 5 | Dashboard | summary KPIs present, savings carry a `disclaimer`, activity feed shape |
| 6 | AI delay prediction | what-if predict returns probability + risk band + factors + `source`; `status`/`model`/`eda` proxy the Python service; backfill persists; insights aggregate; **fallback source is labelled when the service is down** |
| 7 | Route optimisation | candidates endpoint; `POST /api/routes/optimize` returns manual-vs-optimised comparison with savings marked as estimate; brute force vs 2-opt vs nearest-neighbour benchmark; stop reordering; persistence |
| 8 | Delivery scheduling | day view, week view, assign/unassign, conflict detection, suggestions |
| 9 | Delivery tracking | overview/mine/history/events, status transitions append timestamped events |
| 10 | Historical data | paged listing, stats, CSV validate → import (row-level accept/reject report), clean (dupe/impossible-value report), export, clear; role gates |
| 11 | Performance analytics | overview + KPIs + dataset endpoints return consistent aggregates |
| 12 | Admin & Development Journey | users CRUD (admin-only), business/settings, notifications read state, **all four pitstops with objectives/activities/deliverables/validation/evidence, in order, progress updatable by admin, operator blocked from methodology edits (403)** |

Exit code 0 only when every check passes, so it can gate CI.

## 2 · SPA serving check — `backend/test/check-spa.js`

Verifies the built frontend is actually served by the API process:

```powershell
cd backend
node test/check-spa.js
```

Checks: `/` returns the SPA HTML, hashed JS/CSS assets return 200,
client-side routes (`/orders`, `/optimizer`, …) fall back to `index.html`,
and `/api/config` reports the active maps mode (`google` with a key, `demo`
without one).

## 3 · Frontend build test

```powershell
cd frontend
npm test        # = vite build
```

A non-zero exit on any compile or import error. Latest: build clean
(63 modules, ~2.7 s).

## 4 · Design-system audit (UI)

```powershell
node C:\path\to\avoid-ai-design\scripts\detect.mjs frontend\src
```

Static scan for generic-AI design tells (missing focus styles, emoji
icons, sparkle glyphs, loaded-but-unused fonts, needless blur, glow
shadows…).

| Run | Result |
|---|---|
| Before the UI pass | 44 findings (0 P0 · 36 P1 · 8 P2) |
| After the UI pass | **6 findings (0 P0 · 0 P1 · 6 P2, exit 0)** |

The 6 remaining P2s are documented deliberate choices in file headers
(`avoid-ai-design-ignore-file`): the tracked-caps eyebrow is the brand
signature, backdrop blur only on genuinely layered surfaces (sticky
topbar, modal scrim, map badge), and `Outfit` is loaded in `index.html`
for the whole app.

Runtime UI verification: logged in through the real browser, all 12
pages render with **zero console errors**; icons are a single hand-drawn
inline-SVG set (`AppIcon.vue`), no emoji anywhere.

## 5 · AI model evaluation — `ai-service/reports/MODEL_EVALUATION.md`

Not a unit test — an honest evaluation on a held-out slice:

- 601 cleaned rows (28.1 % delay rate); **chronological split,
  no shuffle**: train 480 → test 121.
- RandomForest (chosen): **ROC-AUC 0.7945 · PR-AUC 0.6648 · F1 0.6813 ·
  Accuracy 0.7603 · Recall 0.8158**; confusion `[[61, 22], [7, 31]]`.
- Compared against LogisticRegression (ROC-AUC 0.8101, F1 0.6154) and
  GradientBoosting (0.7942 / 0.6000); DummyClassifier baseline 0.5000.
- Duration head (Ridge): MAE 4.65 min, R² 0.909.
- Explanations: per-prediction linear surrogate, fit R² = 0.98.
- Deliberately simple: ~4.2 s training, no hyperparameter search — so the
  model can be retrained on new data inside the product
  (`POST /api/predictions/backfill`, `POST /retrain`).

## 6 · Presentation QA — `presentation/`

```powershell
cd presentation
python build_deck.py        # builds the 14-slide .pptx
python qa_deck.py           # bounds, ≥8 pt fonts, text-overflow estimate, dark/light tone per slide
powershell -File export_pdf.ps1   # PowerPoint → PDF (14 pages, 960×540 pt) + PNG renders
python verify_renders.py    # pixel checks on the rendered slides
```

Latest: `QA clean: 14 slides, 13.333×7.500in` and
`renders verified: tones, panels, screenshot areas, progress bar OK`.

Deck screenshots are produced by `tools/capture.js` (Playwright,
headless Edge): each capture is **paired with a DOM assertion** — if the
expected content is not on the page the shot is rejected — and a text
sidecar is written next to every PNG so slide claims can be audited
without trusting an image viewer.

---

## Known limitations (stated, not hidden)

- **Figure provenance.** The workspace, historical dataset and every
  derived figure are read from the live database and model artifacts;
  estimates are labelled in the UI, the API (`disclaimer` fields) and
  the deck.
- **Maps mode.** With `GOOGLE_MAPS_API_KEY` the app uses Google Maps
  tiles and the Routes API (New) road matrix; without it, the map
  component switches to a clearly labelled local road model.
- **Non-blocking data repair.** District casing inconsistencies in
  historical rows are normalised at read time (test types them `repair`,
  informational).
- **No browser-visual regression suite.** Page rendering is verified by
  build + console-error pass + screenshot DOM assertions, not by
  pixel-diffing UI states.
