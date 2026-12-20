# Verification report

## 20 December 2026

Tests ran on Windows with Node.js 24.22.3 and headless Chrome. Browser tests used disposable contexts. The [screenshots](screenshots/) show the tested interface.

| Run | Result | What it checks |
| --- | --- | --- |
| [Node TAP](unit-results.txt) | 115 passed, 0 skipped | Geometry, connected components, mirrored cuts, history, profiles, layers, rotation, collision, cloth, worker replay, guides, image tracing, export helpers, templates, server and offline asset manifest |
| [Isolated browser](ui-results.json) | 15 passed | Local routes under `https://studio.test`, in-memory storage and a synthetic camera stream. Includes pending cuts, Escape during worker processing, undo, redo, lessons, import and export |
| Native browser | Passed | Real server, IndexedDB reload, two saved products from a straight cut, library search, JSON, image planning and offline reload |
| 3D and tools | 12 groups passed | Layer inspection, directional opening, new 3D creases, picking and cancelling an older crease, drawing directly on paper, panel resizing, compact controls, mat switching, GLB header and file length, camera settings, PNG download, soft mode, angle editing, playback, reference plane, targeted cutting, freehand smoothing, zoom, editing contrast, pending tools, radial pattern, revision rollback, tracing, 8192 × 8192 PNG, A4 layout and offline reopening of a six-face model |
| Vector editor and projects | 5 groups passed | Multi-stroke fill and nested holes, PNG comparison after reload, A3 calibration layout, layered SVG, DXF and ZIP integrity, folders and tags, trash and restore, archive import, textured GLB, direct painting, repair, draft and conflict recovery |

Chrome checks for this release covered the fill controls at 320, 390, 768, 1024, 1366 and 1440 CSS pixels. No page-level horizontal overflow was observed. Automated axe checks on the default workspace, wide-stroke preview, dark mode, dark library and 390 px controls returned no violations for the tested WCAG tags. Earlier touch-emulation checks covered widths of 320, 390, 720, 768, 1024, 1280, 1440 and 1920 CSS pixels. Each opened the 3D example, changed display options, returned to 2D and measured a polygon without page-level horizontal overflow.

The freehand check draws a noisy curve with 161 mouse samples, changes smoothing from 60% to 0% and back, then verifies the same path, constant minimum stroke width across zoom levels and a single confirmed cut. Separate Chrome checks simulated a pen with coalesced events and a 390 px touch screen. Releasing the pointer left the path pending and cancellation left the timeline unchanged.

### Geometry checks

- Version 3 tests include a 0.4 mm suggested join, a figure eight, crossings, overlapping strokes, nested holes, different end caps, selection operations, material coordinates after folding, thin bridges, single and multi-layer repair, DXF line trimming and indexed ray hits against a 2048-triangle panel.
- Freehand tests cover jitter, repeated samples, endpoint preservation, an 8192-point stroke, round end caps, retracing, contours, crossings and an edge-to-edge cut. The fold preview reuses merged contours to avoid exposing triangulation edges.
- Both opening orders on the cut flower preserve all material polygons and the remaining fold angle. The layer count at a solid point drops from four to two to one. The tests also cover a severed hinge, a partially bent crossing axis, older lesson upgrades, invalid identifiers, worker replay and a tilted six-panel model.
- A single 20 × 20 mm cut through four layers removes 1600 mm² from a 200 × 200 mm sheet. Cutting one selected face of a 90° fold removes 400 mm².
- A 20 × 20 mm region projected onto a panel tilted at 60° cuts 800 mm² of original paper. A panel viewed edge-on is skipped. This also covers pre-existing 2D commands replayed after changing an earlier fold.
- A regression exercises 30 holes through four layers and checks the recovered material area and outlines. The rigid rotation tests span −180° to 180°. Soft-paper tests cover pinned points, gravity, the floor and unmodified source coordinates.

A separate Chrome check exercised 11 drawing tools on a face tilted to 55°. Each produced a pending overlay. Escape returned to the single fold step. The 2D, 3D and rectangle views fit the page width at 320, 375, 768, 1024, 1280, 1440 and 1920 CSS pixels. Automated axe checks covered the main editor at 375 and 1440 px, the 3D view at 320 and 1440 px and the rectangle controls at 1440 px. No violations were reported for the tested WCAG tags. These checks cover a subset of accessibility requirements.

## Rendering measurements## Rendering measurements

The [draw-submission benchmark](performance.json) used an ANGLE Direct3D 11 **Intel UHD** adapter, a 2560 × 1600 browser viewport and device scale factor 1. It counts animation frames containing WebGL draw calls after 20 warm-up frames. The adaptive renderer changes its drawing-buffer resolution while interacting.

| Scenario | Draw frames | Average frames/s | p95 interval | Final drawing buffer |
| --- | ---: | ---: | ---: | ---: |
| Orbit the default flower | 180 / 180 | 161 | 6.2 ms | 1939 × 1431 |
| Adjust one fold on a fresh sheet | 180 / 180 | 139 | 12.2 ms | 2088 × 1541 |

These short runs measure JavaScript issuing WebGL commands. GPU completion time, monitor presentation, heavy scenes, continuous soft simulation and performance on an RTX 4070 require separate measurement. The targets of 120 FPS during orbit and 60 FPS while editing depend on device and workload.

### Stability run

A 30-minute run on an earlier development build completed 94 cycles of changing camera presets and switching to 2D and back. Every sample had one 3D canvas and zero uncaught page errors. Reported JS heap ranged from 9.2 to 12.9 MB, with 12.1 MB at the first sample and 11.4 MB at the last. The cycle includes idle pauses. Its on-demand frame counter is unsuitable for measuring continuous rotation speed. This check cannot rule out GPU memory leaks. Final changes to cancellation, history replay and rendering were covered by the shorter suites.

## Reproduction

Run `npm test`. For browser checks install Python Playwright. Set `CHROMIUM_PATH` to use an existing Chrome executable or install Chromium with Playwright. Start `node server.mjs` in another terminal. `ORI_BASE_URL` overrides the default `http://127.0.0.1:5173`.

```bash
python -m pip install playwright
python -m playwright install chromium
python -X utf8 tests/browser_isolated.py
python -X utf8 tests/browser_smoke.py
python -X utf8 tests/browser_studio.py
python -X utf8 tests/browser_vector.py
python -X utf8 tests/browser_performance.py
```

For an additional stability run, set `ORI_SOAK_SECONDS` to `1800` before starting `browser_performance.py`. Local output goes to `artifacts/`.

## Remaining validation

- Physical camera, pressure pens, permission changes and actual mobile devices.
- Printer margins and the physical length of the 50 mm calibration mark. The browser suite checks the generated print layout.
- Firefox, Safari, private browsing, storage quota exhaustion, concurrent draft edits and installed PWA updates.
- Mechanical feasibility of sample lessons, very short contact intervals, accurate material response and soft self-contact.
