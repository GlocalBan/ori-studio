# Verification report

## Test run on 20 December 2026

Tested with Node.js 24.22.3 and headless Chrome on Windows. The screenshots in `screenshots/` come from the application at 1440 × 1100 and an emulated 390 × 844 viewport.

### 60 Node tests passed

Run with `npm test`. These execute the actual geometry, lesson engine, planner and static server modules. No geometry implementation is mocked.

Coverage includes area conservation, clipping, reflection inverses, double reflection, original-material preservation, through-layer cutting, unfold after cuts, non-mutating snapshots, deterministic replay, history branching, invalid JSON, malicious metadata, invalid geometry, self-intersecting/repeated-loop cutters, the five templates, disconnected pieces, region selection, folded creases, flap projection and rotated cutter resizing, silhouette alpha/threshold handling, mask symmetry, connected components and exact target-cell reproduction. One property-style test checks 150 deterministic random rectangle cuts.

Five tests start a real local HTTP server and verify app delivery, MIME type, security headers, refusal to expose non-app files, refusal of mutation methods and availability of all cached app-shell assets.

Full TAP output: `unit-results.txt`.

### 14 isolated-browser scenarios passed

The isolated harness loads local HTML, CSS and ES modules in a blank page. It uses an in-memory adapter for storage and a generated MediaStream for camera tests. See [the recorded scenarios](ui-results.json) for the full list. They include opening the flower template, previewing both sides of a cut, canceling the dialog without applying it, cutting through four layers, playback, history, import, export and the mobile layout.

To reproduce these isolated tests, install the optional Python Playwright dependency and its browser in your own environment:

```bash
python -m pip install playwright
python -m playwright install chromium
python -X utf8 tests/browser_isolated.py
```

`CHROMIUM_PATH` can specify an already installed Chromium executable. Output goes to `artifacts/isolated-ui/`.

## Native-origin browser test passed

Run `npm run dev` in a separate terminal and then run `python -X utf8 tests/browser_smoke.py`. Set `ORI_BASE_URL` to use a different address.

The test ran against the local Node server in a fresh Chrome context. It verified playback, folding, palette changes across undo and redo, IndexedDB reload, two saved products from a straight cut, accent-insensitive search, image planning, JSON download and offline reload through the service worker.

Additional browser checks covered moving, resizing and rotating all three shape tools, editing polygon vertices, selecting a third piece, opening a two-product split on an emulated touch screen, printing to PDF, SVG with creases and a 4096 × 4096 PNG. Automated axe checks on the desktop workspace and library reported no WCAG 2.0 or 2.1 A/AA violations in the rules tested.

## Still needs target-device validation

- Physical camera hardware, permission denial/revocation, HTTPS on mobile and camera switching.
- Native IndexedDB across browser restarts, private browsing, quota exhaustion, concurrent tabs and abrupt shutdown.
- Service-worker updates, PWA installation and offline reload on physical mobile devices.
- Firefox, Safari, iOS and Android device behavior; keyboard/screen-reader accessibility audit.
- Long lessons near complexity limits, low-memory phones and near-degenerate geometry.
- Physical feasibility, collision/contact, retained-paper connectivity and safe step sequencing for real paper.

This report does not claim production readiness or end-to-end physical origami correctness.
