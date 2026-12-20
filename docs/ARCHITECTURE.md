# Architecture and engineering decisions

## Chosen architecture

A browser-only application built with native ES modules, SVG and Canvas, with a small Node.js static server. There are no third-party runtime dependencies, remote fonts, tracking, external image requests or AI API calls. Business state stays in the browser. Static serving is not an application API.

The first product slice is **flat folding and cutting**, not unconstrained origami simulation. Native modules keep the first version easy to run and audit. An alternative for a larger team is React + TypeScript for the UI and a worker-owned geometry engine; that adds tooling but improves large UI refactors. The geometry and lesson command model are already separated so the UI can be replaced without rewriting the mathematical model.

## Data flow

```text
Pointer / numeric input / image planner
                 |
                 v
Validated operation (fold | cut | unfold)
                 |
                 v
Immutable geometry state -> editor SVG + product SVG
                 |
                 v
Command timeline + cursor -> replay / teaching mode
                 |
                 v
IndexedDB draft + lessons / portable versioned JSON
```

`geometry.js` has no DOM or storage imports. `engine.js` consumes plain data and does not mutate prior snapshots. `planner.js` creates the same operations as manual editing. `view.js` renders validated numeric geometry. `app.js` owns interaction and asynchronous lifecycle management. `storage.js` resolves writes only on transaction completion.

## Geometry invariant

A material piece stores an original-sheet polygon and an invertible affine matrix:

```js
{
  polygon: [[x0, y0], [x1, y1], [x2, y2]],
  matrix: [a, b, c, d, tx, ty]
}
```

Coordinates are millimetres, with x rightwards and y downwards. The working position of each vertex is `(a*x + c*y + tx, b*x + d*y + ty)`.

1. **Fold:** clip every world-space convex piece against the crease line. Keep the stationary side. Reflect the moving side by 180-degree flat folding; compose the reflection with its existing matrix. Move the reflected group above or below the stationary group according to valley/mountain intent. This is only a display-stack approximation.
2. **Cut:** subtract a convex cutter from every material piece in world space. Decompose the remainder into convex pieces and inverse-transform those pieces to their original sheet coordinates. Each overlapping layer is cut, not just the visible top layer.
3. **Unfold:** set each surviving piece's transform to identity. Missing original material stays missing.
4. **Preview:** render original polygons for an unfolded product or transformed polygons for the current folded product.

Convex subtraction visits each cutter edge, collecting the portion outside that edge and continuing with the inside portion. Cutters supplied by the UI are rectangles, triangles, or a 32-sided ellipse approximation. Imported JSON also permits validated convex polygons up to 64 vertices. Concave, self-intersecting and repeated-loop cutters are rejected.

The epsilon is `1e-7` in the geometry layer; this is a floating-point model, not exact arithmetic. Tests check area conservation, inverse transforms and mirrored holes. Pieces preserve area through folds. Cuts strictly decrease area; cuts removing all material or touching no material are rejected.

## Command history and storage

A lesson contains `schemaVersion`, `title`, `paper`, `operations`, and `cursor`. The history stores commands rather than UI screenshots. The current geometry is derived by replay. Editing after an undo confirms before discarding the redo branch. Loading an invalid lesson compiles it before replacing the active document.

Saved library records have an independent UUID and timestamp. Imported JSON cannot set a library UUID. A document-generation token prevents an asynchronous Save from attaching the old document's ID to a newly opened document. IndexedDB transaction completion, not request success, is the save boundary. Draft writes are serialized and debounced by 350 ms. Browser shutdown may interrupt a transaction: explicit JSON export is the portable backup.

IndexedDB and cache storage are origin-scoped. Tabs do not collaboratively synchronize. Multiple tabs can overwrite the single current draft; library records use last successful writer. Conflict detection and multi-tab ownership are future work.

## Image-to-lesson algorithm

1. Decode a local PNG/JPEG/WebP/BMP, composite alpha against white and scale it into a 320px preview.
2. Classify foreground by luminance threshold, with an optional inversion.
3. Crop to the detected foreground bounds and fit the subject into a square grid with padding.
4. Optionally replace each left/right cell pair by their logical OR. This deliberately changes asymmetric shapes.
5. If symmetric, fold the right half onto the left half. Otherwise, do not fold.
6. Merge background cells greedily into rectangles; emit one through-layer cut for each rectangle.
7. Emit an unfold operation for the symmetric route. Replay through the same engine.

The grid has 12, 16, 20 or 24 cells per side. The output matches the **normalized grid mask**, not the original image's fine detail. No similarity score or AI confidence is fabricated. Four-connected components warn about disconnected pieces in the raster result. Connectivity of general manually edited geometry is not validated. Internal holes can require a craft knife or punch; the sequence is not proven to be scissors-only or optimized for safe handling.

## Security and privacy

No network upload path exists for images or camera frames. Camera access is requested only after a user action, requests no microphone, and stops its tracks on capture, dialog close, visibility loss or page exit. A request-generation token closes a stream that arrives after the dialog has already closed. Hardware capture and browser permission handling still require testing on target devices.

User titles and notes use textContent. Exported SVG contains generated paths and allowlisted colors, not imported SVG markup. JSON is allowlisted and validated; code is never evaluated from lesson data. Imported documents are bounded by file size, operation count, coordinate range, per-state pieces, per-cutter vertices and an aggregate snapshot vertex budget. A compressed image can still be expensive to decode before the 24 MP check; production should add pre-decode dimension checks or sandboxed decoding.

The static server defaults to loopback. It serves only known app files and flat `src/*.js` paths. It rejects mutation methods and provides CSP, MIME sniffing protection, a restrictive camera/microphone policy, and no-referrer. The bundled server is intended for local use, not direct Internet production hosting. Deployment needs HTTPS and an appropriate production static host/reverse proxy.

## Limits and next scaling steps

The engine is synchronous. Approximate cost grows with operations, material pieces, and cutter edges. Snapshot caching and SVG timeline thumbnails increase memory use as a lesson grows. The current limits are a guard, not a guarantee of responsiveness on every phone.

Move compilation, image segmentation and planning into a Web Worker before raising limits. Add checkpointed replay instead of retaining every complete state, virtualize timeline thumbnails, and benchmark low-memory phones. For general 3D folding, introduce a crease/facet graph, constraint solver, collision handling and verified per-layer selections; adding Three.js rendering alone does not solve these problems.

## Reference materials consulted

These are design references, not code copied into this project and not a claim that their algorithms are implemented here.

- MDN camera API and secure-context requirements: `https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia`
- MDN IndexedDB transactions and lifecycle: `https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB`
- Origami Simulator distinguishes simultaneous crease-pattern simulation from a sequential tutorial: `https://origamisimulator.org/`
- TreeMaker computes crease patterns for origami bases from structured specifications: `https://langorigami.com/article/treemaker/`
- Demaine's fold-and-cut problem and algorithms: `https://erikdemaine.org/foldcut/`

The raster rectangle planner does **not** implement the straight-skeleton or disk-packing fold-and-one-cut algorithms.
