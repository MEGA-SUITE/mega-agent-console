# 3D Engineering Studio: design and implementation plan

## Intent
An immersive, inspectable 3D view of the three equipment families the suite designs (heat exchanger, shop
tank, site tank), entered from the module cards or the sidebar and left without losing anything on the page
underneath. It is illustrative. It never reads from, writes to or feeds an engineering calculation, API,
drawing or job.

## What the codebase already gives us
| Fact | Consequence |
|---|---|
| React 19 + Vite, `three` 0.186, `@react-three/fiber` 9 and `drei` 10 are already dependencies | No new runtime dependency. Lazy chunk only. |
| No router: `App.tsx` keeps `page`, `workspaceModule`, `selectedJobId` in state | The studio is an **overlay**, not a page. The page below stays mounted, so scroll, forms and filters survive. |
| CSP: `connect-src 'self' blob:`, `script-src 'self' 'wasm-unsafe-eval'` | Models, textures and decoder are self-hosted. meshopt (inline wasm) is fine; Draco from a CDN is not. |
| `ambientBus` has a motion preference and suspend reasons | Same preference controls studio motion; the ambient layer pauses while the studio is open. |
| `hx-bem-2pass.glb` exists | It is a BEM unit without cover, tie rods or spacers and is used by the landing page. It stays untouched. |
| Suite references: GA drawing 25-005-GAD-EX-1405 (ID 920, L 3000), Shop Tank form defaults, Site Tank form defaults (675 m3, H/D 1.15, 1500 courses, 15 deg cone) | Proportions come from these. No company CAD (STEP/IGES/Inventor) was found in the repositories. |

## Approaches considered
1. **Procedural three.js geometry in the browser** (as in `gaGeometry.ts`): smallest download, but bevels, weld
   beads and hollow solids cost start-up time on every visit. Rejected for quality.
2. **Downloaded CAD assets**: licence and configuration mismatches, no control of the part hierarchy. Rejected.
3. **Blender-built geometry from versioned scripts, exported to GLB (chosen)**: bevelled closed solids, one node
   per component, repeatable, reviewable in git. Tube, bolt and similar repeats are instanced.

## Equipment configurations
**Heat exchanger: TEMA AEM.** Channel with removable flat cover (A), one-pass shell (E), fixed-tubesheet bonnet (M).
It is the one coherent arrangement containing every requested part (channel, cover, bonnet, two tube sheets,
baffles, tie rods) and matches the suite's fixed-tubesheet practice. In a real AEM unit the tube sheets are
welded to the shell, so the bundle cannot be pulled. The exploded view therefore says which separations are
*bolted joints* and which are *welded joints shown in fabrication order*.

**Shop tank.** Vertical vessel, torispherical heads, pipe-leg supports, two shell courses, manway with davit,
nozzles with pads, lifting lugs, dip pipe, vortex breaker.

**Site tank.** Cone-roof tank: seven courses with staggered vertical seams, annular and bottom plates, sector
roof plates on rafters and a central drum, curb angle, helical stair, roof platform and handrail, shell and
roof manholes, nozzles, vents, anchor chairs, ring-beam foundation.

## Architecture
```
scripts/studio-models/*.py      Blender source (geometry + component manifest)
scripts/studio-models/build.mjs raw GLB -> meshopt GLB in public/studio/
src/studio/
  StudioHost.tsx     light: overlay state, card transition, history, focus; always loaded
  StudioApp.tsx      lazy: toolbar, tree, info panel, bottom dock
  scene/             lazy: canvas, model, camera rig, lighting, effects, materials
  core/              pure, unit tested: timeline, explode, visibility, quality, manifest
  manifests/*.json   generated with the models
```
- Rendering is on demand: a frame is drawn only while something changes.
- Section view clips closed solids and paints back faces as a flat cut face, so walls read as solid metal.
- Leaving disposes geometry, textures, environment, render targets and the WebGL context.

## Exploded view rules
- Every component has a direction, a distance and a time window; position is a pure function of one slider
  value. That makes every animation reversible, interruptible and scrubbable by construction.
- Axial parts keep their order at every slider value (unit tested), and nothing passes through the floor.

## Phases and gates
1. Shell: overlay, sidebar entry, card action, fallback. Gate: tests, focus/Escape/back/scroll restore.
2. Heat exchanger. Gate: visual check from several angles, sectioned and exploded.
3. Shop tank. Same gate.
4. Site tank. Same gate.
5. Entrance, exit and assembly motion, reduced motion, skipping.
6. Quality presets, disposal, regression suite, production build under the real CSP.

## Not in scope
Per-job geometry (the GA 3D view already does that), engineering values, any API or calculation change.

## Results (22 Dec 2026)
All six gates passed on an RTX 4050 laptop GPU in Chrome 147.

- 426 tests, type-check, lint and `npm run build` pass. The studio also runs from the production build under the real CSP.
- Opening takes about 3 s including the animation (local server). Nothing 3D is requested before the studio is opened.
- Median frame while orbiting at 1600x900: exchanger 25 ms, shop tank 17 ms, site tank 25 ms. Idle draws no frames.
- Every close releases its WebGL context. About 0.6 MB of heap per visit remains, held inside react-three-fiber.
- Rebuild a model: `node scripts/studio-models/build.mjs hx|shop|site|textures --raw <folder>` (needs Blender 5.3).

Not checked: Iris Xe or other weak GPUs, Firefox, Safari, real touch devices.
