# Architecture and engineering decisions

## Runtime

The Node server delivers a static application. Native ES modules manage the UI, the SVG workbench, IndexedDB, and a module worker. The service worker caches the shell, worker and bundled libraries. A 2D session can run without initializing WebGL. Opening 3D loads `scene.js` and its Three.js bundle. The checked-in bundles are built by `scripts/vendor.mjs` from the lockfile. License information lives in `THIRD_PARTY.txt`.

## Document and geometry

Each operation addresses millimetres on the sheet or a chosen face. `engine.js` validates commands and applies them to immutable material geometry. Every piece stores its original polygon and an affine matrix for the flat view. A spatial pose adds two basis vectors and an origin. The original coordinates survive folding, cutting, simulation and unfolding. Export uses them for full-size flat patterns.

- Plain 180° folds use the original reflection path for compatibility with version 1 lessons.
- `space.js` clips coplanar faces against the crease and links adjacent panels along shared material edges. A rigid rotation carries the moving assembly around the hinge. A connection that would tear the sheet is rejected. Each split generates face identifiers derived from the parent.
- `joints.js` records the moving descendants and material axis of each fold. Version 2 `refold` commands reference an earlier `foldUid` and set an absolute signed angle. After a cut, shared contours define the surviving seams. Connected groups turn around their own straight axes. A severed hinge or a bent axis blocks the operation. Full unfold retires the active hinges.
- A version 3 `pleat` step stores the ordered hinge IDs and a percentage of their original signed angles. It requires 2–23 parallel hinges with nested or disjoint moving assemblies. Child rotations run before parent rotations. The preview computes one pose per face and reuses the meshes and textures. Collision checks run on the settled preview pose. Zero percent keeps the hinges available for refolding. Replaying against a different set of hinges fails validation during compilation.
- `atlas.js` indexes projected polygons by grid cell and orders face hits by depth. The preview worker computes the material removed on each face. `scene-overlay.js` maps the same cut and crease guides to the camera. Pointer input uses the starting face plane throughout a stroke.
- `contact.js` tests moving triangles against a tree of stationary bounding boxes. Samples along the rotation are at most 2° apart. Six bisection steps refine the first detected crossing. Markers are advisory. The test can miss brief contacts and does not solve physical contact forces.
- `profiles.js` projects eligible faces onto the working plane. Edge-on faces have no projected area. The front-layer option compares depth across the projected polygons. Polygon clipping produces the selected inside or outside material, then earcut triangulates it and inverse projection returns each vertex to sheet coordinates. `boundaries.js` removes interior edges when reconstructing contours.
- `scene.js` draws the rigid assemblies with front and back surfaces, rims and shadows. During a fold preview it updates transforms and reuses meshes. Automatic quality targets frame intervals of 8.33 ms for orbiting and 16.67 ms for angle changes. It reduces resolution under load and restores detailed shading after input stops.
- `cloth.js` drives an optional visual mesh with XPBD distance constraints, bending springs and a fixed 1/120 second step. Pinning and deformation never update lesson coordinates. Simulation starts from the current design when a step changes.

## Intersecting creases in version 4

`network.js` clips finite crease segments to material contours, splits them at intersections and builds a constrained Delaunay triangulation. Flooding across edges without a crease identifies panels. A segment with a free end can bend a connected panel. The solver refines the mesh around free tips and restricts local motion to the specified radius. A network begins on an unfolded design. Existing paint and cutouts stay in their original sheet coordinates.

`crease` adds one or more segments. A `splitId` replaces a crease with independently editable segments. `foldGroup` changes signed target angles. `pin` fixes vertices in the current pose and `lockAngle` captures the measured dihedral angle. The solver seeds rigid rotations along a spanning forest and relaxes dihedral and XPBD edge constraints. Strongly inconsistent cycles can reuse the previous pose as a starting point. The editor reports residual strain, actual angles and triangle intersections at rest. It allows intersections and rejects unstable solutions or conflicts with locked angles.

`network-editor.js` coalesces input and waits for a settled result before enabling Apply. The worker retains the last immutable preview source. Unchanged connectivity stays on both sides of the worker boundary. `network-mesh.js` updates dynamic WebGL buffers and refits the picking tree only on demand. Run `npm run benchmark:network` to measure triangulation and preview computation independently of the renderer.

`surface-cut.js` fixes the knife plane at the first pick and compares triangle depths in that frame. Each clipped region maps back to sheet coordinates by barycentric interpolation. A `surfaceCut` step stores these resolved regions, so replay after editing an earlier angle keeps the cut in place on the sheet. Remeshing samples the old pose at new vertices. Edge-on triangles have no projected area. The optional soft-paper simulation stays separate from design coordinates.

## Vector artwork

The drawing workspace maintains an undo stack independent of the lesson. The worker splits edges at crossings, walks directed edges to recover bounded cells and subtracts nested rings. Small endpoint bridges are provisional until a region is applied. Caps, dash patterns, pressure and wave offsets produce polygons in millimetres. The confirmed polygons are the replay source.

Version 3 adds optional sketch paths, layer names, lock and visibility flags and stroke settings to profile, paint and repair steps. Paint projects a mask onto eligible visible material and maps it back to original sheet coordinates. Cuts clip pigment on both sides. SVG uses vector intersections. WebGL and GLB use separate front and back textures up to 2048 pixels on the long edge. A rigid panel with at least 64 triangles uses a local bounding volume hierarchy for ray hits. Simulation uses a separate deforming mesh.

Repair intersects the requested area with missing original material. Folded faces reuse their stored pre-cut footprint. A new fold retires that footprint. Full unfolding restores access to the whole original sheet. Repair restores blank paper. Thin-bridge detection samples nearby opposing edges across remaining material and is advisory.

## Responsiveness

`tasks.js` sends compilation, cut previews, image processing and contact checks to a worker with a local fallback. Serial numbers prevent canceled cut results from updating the document. `cache.js` keeps a checkpoint every ten steps and a bounded cache of recent frames. A spatial hash speeds up snapping. SVG overlays update independently of the paper paths. Timeline and library thumbnails render as they approach the viewport.

## Command history and storage

Version 2 adds step IDs, optional disabled steps, material settings, signed angles, working planes, target faces and cut profiles. Version 1 imports remain supported. Editing history compiles the proposed sequence before applying it. Restoring a library version clears the current save ID.

A lesson contains `schemaVersion`, `title`, `paper`, `operations`, and `cursor`. The history stores commands rather than UI screenshots. The current geometry is derived by replay. Editing after an undo confirms before discarding the redo branch. Loading an invalid lesson compiles it before replacing the active document.

Saved library records have an independent UUID and timestamp. Imported JSON cannot set a library UUID. A document-generation token prevents an asynchronous Save from attaching the old document's ID to a newly opened document. IndexedDB transaction completion, not request success, is the save boundary. Draft writes are serialized and debounced by 350 ms. Browser shutdown may interrupt a transaction: explicit JSON export is the portable backup.

IndexedDB and cache storage are origin-scoped. Tabs do not collaboratively synchronize. Each draft has its own key as well as a last-opened pointer. Two tabs editing the same draft can still overwrite its autosave. Saving a library record compares its timestamp in the write transaction and offers a copy on conflict. A portable .ori package contains library records, soft-deleted items and drafts. Import validates lessons before adding independent copies in one transaction.

## Image-to-lesson algorithms

`photo.js` and `trace.js` provide crop, rotation, foreground edits and vector tracing on a 320 × 320 working image. The vector path extracts contours and holes, simplifies paths, filters small features and reports fragile or detached regions. It emits cut profiles. A separate grid mode follows these steps.

1. Decode a local PNG/JPEG/WebP/BMP, composite alpha against white and scale it into a 320px preview.
2. Classify foreground by luminance threshold, with an optional inversion.
3. Crop to the detected foreground bounds and fit the subject into a square grid with padding.
4. Optionally replace each left/right cell pair by their logical OR. This deliberately changes asymmetric shapes.
5. If symmetric, fold the right half onto the left half. Otherwise, do not fold.
6. Merge background cells greedily into rectangles; emit one through-layer cut for each rectangle.
7. Emit an unfold operation for the symmetric route. Replay through the same engine.

The grid has 12, 16, 20 or 24 cells per side. The output matches the **normalized grid mask**, not the original image's fine detail. No similarity score or AI confidence is fabricated. Four-connected components warn about disconnected pieces in the raster result. Manual cut separation uses connected components on the original sheet. Internal holes can require a craft knife or punch; the sequence is not proven to be scissors-only or optimized for safe handling.

## Security and privacy

No network upload path exists for images or camera frames. Camera access is requested only after a user action, requests no microphone, and stops its tracks on capture, dialog close, visibility loss or page exit. A request-generation token closes a stream that arrives after the dialog has already closed. Hardware capture and browser permission handling still require testing on target devices.

User titles and notes use textContent. Exported SVG contains generated paths and allowlisted colors, not imported SVG markup. JSON is allowlisted and validated; code is never evaluated from lesson data. Imported documents are bounded by file size, operation count, coordinate range, per-state pieces, per-cutter vertices and an aggregate snapshot vertex budget. A compressed image can still be expensive to decode before the 24 MP check; production should add pre-decode dimension checks or sandboxed decoding.

The static server defaults to loopback. It serves only known app files and flat `src/*.js` paths. It rejects mutation methods and provides CSP, MIME sniffing protection, a restrictive camera/microphone policy, and no-referrer. The bundled server is intended for local use, not direct Internet production hosting. Deployment needs HTTPS and an appropriate production static host/reverse proxy.

## Limits

The complexity limits cover steps, polygons and accumulated vertices across replay. Expensive operations may still queue behind other worker tasks. Devices with constrained graphics memory can lower the 3D quality or use the SVG workbench. Very large PNG files need memory for the final surface even when individual tiles are rendered separately.

## Reference materials consulted

These are design references, not code copied into this project and not a claim that their algorithms are implemented here.

- MDN camera API and secure-context requirements: `https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia`
- MDN IndexedDB transactions and lifecycle: `https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB`
- Origami Simulator distinguishes simultaneous crease-pattern simulation from a sequential tutorial: `https://origamisimulator.org/`
- TreeMaker computes crease patterns for origami bases from structured specifications: `https://langorigami.com/article/treemaker/`
- Demaine's fold-and-cut problem and algorithms: `https://erikdemaine.org/foldcut/`

The raster rectangle planner does **not** implement the straight-skeleton or disk-packing fold-and-one-cut algorithms.
