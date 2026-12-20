# Verification report

## Executed

Environment: Node.js 22.16.0; Chromium headless; 1440 x 1100 desktop and 390 x 844 mobile viewports. Screenshots are from the actual application renderer, not design mockups.

### 43 Node tests passed

Run with `npm test`. These execute the actual geometry, lesson engine, planner and static server modules. No geometry implementation is mocked.

Coverage includes area conservation, clipping, reflection inverses, double reflection, original-material preservation, through-layer cutting, unfold after cuts, non-mutating snapshots, deterministic replay, history branching, invalid JSON, malicious metadata, invalid geometry, self-intersecting/repeated-loop cutters, all four templates, silhouette alpha/threshold handling, mask symmetry, connected components and exact target-cell reproduction. One property-style test checks 150 deterministic random rectangle cuts.

Five tests start a real local HTTP server and verify app delivery, MIME type, security headers, refusal to expose non-app files, refusal of mutation methods and availability of all cached app-shell assets.

Full TAP output: `unit-results.txt`.

### 13 isolated-browser scenarios passed

The authoring environment's Chromium blocks navigation to HTTP, HTTPS and file URLs, including localhost. To inspect the UI without claiming a native-origin run, the test harness injects local HTML, CSS and ES modules into a blank page using data URLs.

**Important:** the isolated harness replaces the storage module with an in-memory adapter. Its camera test uses a generated MediaStream from a Canvas. Production source code still uses IndexedDB and getUserMedia. No real camera or true origin-backed IndexedDB durability was verified in this harness.

Scenarios:

1. Default template, both paper views and timeline render.
2. Vertical/horizontal quick folds, undo and redo.
3. Drag-cut through four folded layers removes the expected area.
4. An edit after undo replaces the redo branch after confirmation.
5. Save and library UI with the in-memory storage adapter.
6. Read-only learning mode and timed playback.
7. Notes display as text, not HTML.
8. The local image example generates a real silhouette cut lesson.
9. JSON, SVG and PNG export actual nonempty files.
10. Invalid import leaves the current lesson intact; valid import round-trips.
11. Camera capture wiring and stream cleanup with a simulated stream and audio disabled.
12. Mobile controls and no page-level horizontal overflow at 390px.
13. No uncaught JavaScript errors in the tested interactions.

Machine-readable results: `ui-results.json`.

To reproduce these isolated tests, install the optional Python Playwright dependency and its browser in your own environment:

```bash
python -m pip install playwright
python -m playwright install chromium
python tests/browser_isolated.py
```

`CHROMIUM_PATH` can specify an already installed Chromium executable. Output goes to `artifacts/isolated-ui/`.

## Supplied but NOT executed here

`tests/browser_smoke.py` is a native-origin test. It requires `npm run dev` running in another terminal and a browser environment permitted to access localhost:

```bash
python tests/browser_smoke.py
```

It is intended to check real IndexedDB persistence across reload, the saved lesson library, the app-origin service worker and offline reload. These behaviors need validation on the target environment; inclusion of the script is not evidence that they have passed here.

## Still needs target-device validation

- Physical camera hardware, permission denial/revocation, HTTPS on mobile and camera switching.
- Native IndexedDB across browser restarts, private browsing, quota exhaustion, concurrent tabs and abrupt shutdown.
- Service-worker lifecycle, PWA installation and offline reload.
- Firefox, Safari, iOS and Android device behavior; keyboard/screen-reader accessibility audit.
- Long lessons near complexity limits, low-memory phones and near-degenerate geometry.
- Physical feasibility, collision/contact, retained-paper connectivity and safe step sequencing for real paper.

This report does not claim production readiness or end-to-end physical origami correctness.
