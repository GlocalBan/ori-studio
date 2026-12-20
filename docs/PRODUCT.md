# Product scope and backlog

## Product thesis

Make it possible to experiment on virtual paper, see the result immediately, and turn the experiment into a reproducible lesson for real paper. Support both traditional folding and cutting-based paper craft, but distinguish their tool requirements and limitations.

The phrase "two screens" is implemented as two synchronized panes on desktop and two stacked panes on a small viewport. Separate windows or external-monitor projection are not included.

## Delivered in version 3

| Workflow | Available | Scope |
| --- | --- | --- |
| Fill | Multi-stroke sketches, nested regions, pressure, boolean operations, front and back colour | Confirmed strokes remain editable as source paths. Repairs restore unpainted material. |
| Organize | Named stroke layers, folders, tags, favourites, trash, draft recovery and .ori backups | Browser storage remains local to the origin. |
| Fold | Default 2D, optional 3D, direct crease drawing, reopening individual folds, signed angles, collision warnings | Crossings allowed. Linked faces must stay connected. |
| Cut | Direct drawing on 2D and 3D faces, lines, editable paths, freehand, Bézier, shapes, symmetry, patterns, inside/outside and separate products | Normal projection onto a chosen working plane. Targets include unlocked, first or checked layers. |
| Inspect | Grid, snap, rulers, angled guides, length, angle, area, stack depth, layer separation, cut masks, camera presets | Display spacing and paper deformation leave design dimensions unchanged. |
| Simulate | Material presets, thickness, stiffness, gravity, drag and pins | Qualitative preview, resets with the step. |
| Teach | Seven examples, notes, timeline, step playback, 3D rotation, printed instructions | Physical feasibility needs a real paper trial. |
| Revise | Edit, disable, reorder, compare, save separately and restore with downstream validation | IndexedDB and portable JSON, local to the browser. |
| Trace | Image or camera, crop, rotate, mask brush, threshold, vector outlines or grid | High contrast works best. |
| Export | Layered SVG, DXF, SVG sequence ZIP, PNG up to 8192 px, textured GLB, tiled A4 and A3 patterns with 50 mm calibration | Verify print scale and any machine cutting workflow separately. |

## Acceptance criteria for the current slice

- Two half-folds followed by a 20 x 20 mm cut remove four 20 x 20 mm regions from a 200 x 200 mm original sheet.
- Back restores the previous geometry; Next restores the same deterministic geometry.
- An edit after Back confirms replacement of the redo branch.
- Save preserves the whole timeline, not only the current playback prefix.
- Invalid JSON does not replace the currently open lesson.
- The silhouette planner reproduces its normalized target grid at every cell centre.
- A camera stream is stopped when capture or the image dialog ends.
- The core UI fits a 390px viewport without page-level horizontal overflow.

## Prioritized additions

### P1 - Validate real-world use

1. Review lessons on real paper, add difficulty, required tools, duration, photographs, authorship and licensing.
2. Verify print alignment across printers, narrow bridge warnings, fold reachability and handling of internal cutouts.
3. Test desktop and mobile browsers with native camera, keyboard, screen readers, storage limits and offline upgrades.

### P2 - A useful AI-assisted route

Use the image as a **retrieval query first**. Segment the subject, retrieve several verified lessons, rerank by visible silhouette and structural features, and show the closest candidates. Explain uncertainty and differences. Never present an embedding score as a calibrated probability of successful folding.

For supported families of shapes, let a constrained planner adjust parameters of an existing recipe. Validate the resulting geometry and material connectivity before presenting the lesson. Text generation can explain a verified operation sequence; it should not invent an unvalidated sequence and label it physically correct.

A future backend could own an image-embedding service and a versioned lesson catalogue. Images must be opt-in uploads with retention controls, not silently sent to an external provider. No provider, model or API contract is selected in 0.1.

### P3 - Extend the physical model

Evaluate continuous collision detection, self-contact for the flexible mesh, simultaneous crease networks and physical material calibration against measured samples.

## Additional product ideas

A hands-free teaching mode with a configurable dwell or voice command; an optional progress camera to compare the user's current step to a verified reference; a classroom view that mirrors the tutor's step; community lesson remixing with attribution; a gallery of cuts and paper material presets; accessibility options for reduced motion and speech narration.

These are proposals, not implemented features. Accounts, cloud sync, collaboration, AR overlays, AI object recognition and inverse origami design are intentionally outside the delivered version.

## Architecture alternatives and risks

- **Current native web approach:** minimal setup, offline-friendly local computation, straightforward geometry tests. Trade-off: manual UI state management becomes costly as the product expands.
- **React/TypeScript web client:** better component boundaries and compile-time contracts for a growing product. Trade-off: added build/dependency maintenance. Keep the geometry engine independent either way.
- **Native mobile app:** tighter camera integration and touch performance. Trade-off: separate release pipelines and increased platform testing. A responsive web version should validate the core interaction first.

Key risks are physical feasibility, excessive fragmentation, near-degenerate floating-point cuts, browser memory, poor input-image contrast, misleading AI expectations, accidental local data loss and copyrighted lesson content. Build the catalogue and validation process with these risks explicit.
