# Product scope and backlog

## Product thesis

Make it possible to experiment on virtual paper, see the result immediately, and turn the experiment into a reproducible lesson for real paper. Support both traditional folding and cutting-based paper craft, but distinguish their tool requirements and limitations.

The phrase "two screens" is implemented as two synchronized panes on desktop and two stacked panes on a small viewport. Separate windows or external-monitor projection are not included.

## Delivered in 0.1

| User need | Implementation | Boundary |
|---|---|---|
| Fold paper | Infinite straight crease, selected side, 180-degree reflection | All layers on that side; no arbitrary-angle 3D fold |
| Cut and preview | Convex subtraction across all layers; folded/unfolded view | No freehand curves or layer-selective cuts |
| Back / Next | Undo / redo cursor with branch confirmation | Commands cannot yet be reordered in place |
| Save lesson | IndexedDB library, notes, JSON import/export | Local origin only, no account |
| Replay in real life | Step thumbnails, next-operation highlight, manual teaching mode, timed playback | Discrete states, no continuous 3D folding animation |
| Image or camera | Local thresholded silhouette planner | High-contrast 2D shapes; pixel-grid approximation, not AI recognition |
| Alignment tools | Grid, snapping, centre references, margin guides, rulers, angle lock, measurement | Margin is advisory; no automatic physical-feasibility checking |
| Share result | SVG/PNG image and JSON lesson | SVG is not a verified laser/CNC toolpath |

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

### P1 - Make real-world lessons dependable

1. A verified lesson catalogue with difficulty, tools, paper size, estimated time, photographs, authorship and licensing.
2. Print-ready step sheets and 1:1 cut templates with a calibration square; validate printer scaling rather than assuming it.
3. Crop, rotation, background cleanup and vector contours for the image route. Preserve narrow bridges, detect disconnected pieces and distinguish scissors-only paths from internal knife/punch cuts.
4. Editable step parameters, reorder with downstream revalidation, named history checkpoints and Save As. Preserve previous versions instead of silently overwriting them.
5. Per-layer selection, visible stack order, and explicit retained-versus-discarded cut regions. Prevent ambiguous instructions.
6. Keyboard-accessible numeric cut tools, large touch targets, left-handed instructions, and colour-independent fold symbols.
7. Tests on Chrome/Edge/Firefox/Safari, iOS/Android camera permissions, real IndexedDB persistence, quota failures and offline reload.

### P2 - A useful AI-assisted route

Use the image as a **retrieval query first**. Segment the subject, retrieve several verified lessons, rerank by visible silhouette and structural features, and show the closest candidates. Explain uncertainty and differences. Never present an embedding score as a calibrated probability of successful folding.

For supported families of shapes, let a constrained planner adjust parameters of an existing recipe. Validate the resulting geometry and material connectivity before presenting the lesson. Text generation can explain a verified operation sequence; it should not invent an unvalidated sequence and label it physically correct.

A future backend could own an image-embedding service and a versioned lesson catalogue. Images must be opt-in uploads with retention controls, not silently sent to an external provider. No provider, model or API contract is selected in 0.1.

### P3 - General 3D origami

Introduce a facet/crease graph with mountain/valley assignments, arbitrary fold angles, per-layer constraints, collision detection, self-intersection warnings and contact handling. Use a 3D renderer for presentation, but treat physics and inverse-design search as separate engineering work. Add validated 3D lessons incrementally, beginning with a small family of folds.

## Additional product ideas

A hands-free teaching mode with a configurable dwell or voice command; an optional progress camera to compare the user's current step to a verified reference; a classroom view that mirrors the tutor's step; community lesson remixing with attribution; a gallery of cuts and paper material presets; accessibility options for reduced motion and speech narration.

These are proposals, not implemented features. Accounts, cloud sync, collaboration, AR overlays, AI object recognition and real-time 3D physics are intentionally outside the delivered version.

## Architecture alternatives and risks

- **Current native web approach:** minimal setup, offline-friendly local computation, straightforward geometry tests. Trade-off: manual UI state management becomes costly as the product expands.
- **React/TypeScript web client:** better component boundaries and compile-time contracts for a growing product. Trade-off: added build/dependency maintenance. Keep the geometry engine independent either way.
- **Native mobile app:** tighter camera integration and touch performance. Trade-off: separate release pipelines and increased platform testing. A responsive web version should validate the core interaction first.

Key risks are physical feasibility, excessive fragmentation, near-degenerate floating-point cuts, browser memory, poor input-image contrast, misleading AI expectations, accidental local data loss and copyrighted lesson content. Build the catalogue and validation process with these risks explicit.
