# Verification report

## 20 December 2026

Tests ran on Windows with Node.js 24.22.3 and headless Chrome. Browser tests used disposable contexts. The [screenshots](screenshots/) show the tested interface.

| Run | Result | What it checks |
| --- | --- | --- |
| [Node TAP](unit-results.txt) | 95 passed, 0 skipped | Geometry, connected components, mirrored cuts, history, profiles, layers, rotation, collision, cloth, worker replay, guides, image tracing, export helpers, templates, server and offline asset manifest |
| [Isolated browser](ui-results.json) | 15 passed | Local routes under `https://studio.test`, in-memory storage and a synthetic camera stream. Includes pending cuts, Escape during worker processing, undo, redo, lessons, import and export |
| Native browser | Passed | Real server, IndexedDB reload, two saved products from a straight cut, library search, JSON, image planning and offline reload |
| 3D and tools | 8 groups passed | Panel resizing, compact controls, mat switching, GLB header and file length, camera settings, PNG download, soft mode, angle editing, playback, reference plane, targeted cutting, freehand smoothing, zoom, editing contrast, pending tools, radial pattern, revision rollback, tracing, 8192 × 8192 PNG, A4 layout and offline reopening of a six-face model |

Additional touch-emulation checks covered widths of 320, 390, 720, 768, 1024, 1280, 1440 and 1920 CSS pixels. Each opened the 3D example, changed display options, returned to 2D and measured a polygon without page-level horizontal overflow.

The freehand check draws a noisy curve with 161 mouse samples, changes smoothing from 60% to 0% and back, then verifies the same path, constant minimum stroke width across zoom levels and a single confirmed cut. Separate Chrome checks simulated a pen with coalesced events and a 390 px touch screen. Releasing the pointer left the path pending and cancellation left the timeline unchanged.

### Geometry checks

- Freehand tests cover jitter, repeated samples, endpoint preservation, an 8192-point stroke, round end caps, retracing, contours, crossings and an edge-to-edge cut. The fold preview reuses merged contours to avoid exposing triangulation edges.
- A single 20 × 20 mm cut through four layers removes 1600 mm² from a 200 × 200 mm sheet. Cutting one selected face of a 90° fold removes 400 mm².
- A 20 × 20 mm region projected onto a panel tilted at 60° cuts 800 mm² of original paper. A panel viewed edge-on is skipped. This also covers pre-existing 2D commands replayed after changing an earlier fold.
- A regression exercises 30 holes through four layers and checks the recovered material area and outlines. The rigid rotation tests span −180° to 180°. Soft-paper tests cover pinned points, gravity, the floor and unmodified source coordinates.

At 1366 × 768 the default example now has a 410 px tall editor viewport, up from 305 px. The revised layout was checked at 320, 375, 768, 1024, 1280, 1366, 1440 and 1920 px widths. Automated axe checks on the main editor, library, 3D view and rectangle controls passed after the views settled. This covers a subset of accessibility checks.

## Rendering measurements

The [draw-submission benchmark](performance.json) used an ANGLE Direct3D 11 **Intel UHD** adapter, a 2560 × 1600 browser viewport and device scale factor 1. It counts animation frames containing WebGL draw calls after 20 warm-up frames. The adaptive renderer changes its drawing-buffer resolution while interacting.

| Scenario | Draw frames | Average frames/s | p95 interval | Final drawing buffer |
| --- | ---: | ---: | ---: | ---: |
| Orbit the default flower | 180 / 180 | 162 | 6.2 ms | 1333 × 1387 |
| Adjust one fold on a fresh sheet | 180 / 180 | 162 | 6.2 ms | 1555 × 1540 |

These short runs measure JavaScript issuing WebGL commands. GPU completion time, monitor presentation, heavy scenes, continuous soft simulation and performance on an RTX 4070 require separate measurement. The targets of 120 FPS during orbit and 60 FPS while editing depend on device and workload.

### Stability run

A 30-minute run on a development build completed 94 cycles of changing camera presets and switching to 2D and back. Every sample had one 3D canvas and zero uncaught page errors. Reported JS heap ranged from 9.2 to 12.9 MB, with 12.1 MB at the first sample and 11.4 MB at the last. The cycle includes idle pauses. Its on-demand frame counter is unsuitable for measuring continuous rotation speed. This check cannot rule out GPU memory leaks. Final changes to cancellation, history replay and rendering were covered by the shorter suites.

## Reproduction

Run `npm test`. For browser checks install Python Playwright. Set `CHROMIUM_PATH` to use an existing Chrome executable or install Chromium with Playwright. Start `node server.mjs` in another terminal. `ORI_BASE_URL` overrides the default `http://127.0.0.1:5173`.

```bash
python -m pip install playwright
python -m playwright install chromium
python -X utf8 tests/browser_isolated.py
python -X utf8 tests/browser_smoke.py
python -X utf8 tests/browser_studio.py
python -X utf8 tests/browser_performance.py
```

For an additional stability run, set `ORI_SOAK_SECONDS` to `1800` before starting `browser_performance.py`. Local output goes to `artifacts/`.

## Remaining validation

- Physical camera, pressure pens, permission changes and actual mobile devices.
- Printer margins and the physical length of the 50 mm calibration mark. The browser suite checks the generated print layout.
- Firefox, Safari, private browsing, storage quota exhaustion, cross-tab writes and installed PWA updates.
- Mechanical feasibility of sample lessons, very short contact intervals, accurate material response and soft self-contact.
