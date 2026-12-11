# CABO visual refinement — 2026-12-11

Kind: gaming. Existing authored palette and continuous-world topology are retained; the explicit user brief takes precedence over template section/deal recipes.

## Direction before implementation

Product: a memory and strategy card game with local bot practice.
Character: quiet, tactile, deliberate.
World: a weathered mountain library with walnut, emerald felt, ivory stock and aged brass.
Moments: the tower approach and the same four physical cards on the chamber table.
Signature: the existing diamond-C monogram, shared by the world and playable cards.

## Prioritized audit

1. Loading: CSS `.cine-poster` displays unrelated alpine scenery while canvas initialization builds a tower. The initial camera also races font/layout/scroll restoration; late material loads can invalidate compiled shaders. Replace the poster with a captured exact authored frame, wait for all critical maps + fonts + shader warmup, resample restored scroll immediately before reveal. No minimum loading timer.
2. Geometry: card center at y19.09 is only .0025 above felt y19.0875; center-axis rotation sweeps the .84 length through the table. Compute support height from the complete orientation and physical card bounds, preserve contact clearance. Also separate both crossing swap paths.
3. Fidelity: hard sine ridges, untextured cliffs, thin repeated foliage, identical rectangular books, open cone lamps and tinted transparent hourglass are inconsistent with the stone tower. Replace with smooth multi-scale terrain and rocky maps, branched conifers with needle cutouts, bound books and trims, lathed brass/linen lamps, continuous curved glass and sand.
4. Materials/light: broad uniform brass, no furniture grain continuity, dark felt, repetitious masonry; excessive wall-light hotspots. Improve coherent roughness/bump maps, causal wear, warm light falloff and contact grounding.
5. Composition: repeated left headings obscure the chamber arch and cards; permanent labels compete with subjects. Remove user-listed labels/rails/arrows/progress and redundant scene explanations. Compose a few short lines in real negative space, not seven identical blocks.
6. Application: unrelated sans headings, old striped/oval card backs, saturated table, repeated slogans/eyebrows, rounded setup/dashboard panels and purple avatars. Unify serif display, neutral ink, emerald materials, shared card art, restrained controls, natural labels, readable actions and scores.
7. Independent findings: the card face depicts one pip for every gameplay number; generated scenery is stretched over a huge flat plane; hourglass sand sits outside the glass profile; metallic shelf edges look like rails; the tabletop and chair arrangement occlude some intermediate views. Verify fixes at intermediate poses, not only endpoints.

## Refinement contract

One renderer, scene, perspective camera and world coordinate system. Preserve all seven narrative beats and native reversible scroll. Preserve `src/game/`, `src/lib/web3/`, backend, contracts and rules. UI projection and action wiring remain; copy/material/components may change. No economic functionality.

Target desktop ≤160 draw calls / ≤850k triangles; mobile ≤90 calls / ≤300k triangles; DPR caps 1.75 /1.25. First transfer target ≤6 MiB desktop, ≤4 MiB phone. Measure actual limits after rendering.

## Pass ledger

- Pass 0: native Chrome audit of tower, window approach, chamber and practice; isolated Chrome captures all seven scenes, intermediate flip/exchange frames and every route at 1440/390 in `references/refinement/before/`. All twelve collages revisited in `references/refinement/collage-audit.webp`; their original individual crop manifest remains canonical.
- Passes 1–5: append actual changes and browser evidence after each implemented pass.

Unslop by Damir Sokolovsky, https://heydamir.design/unslop, CC BY 4.0. No skill source is copied into the product.

## Pass 1 — geometry, materials and asset decisions

Generated individual highland scenery, fir branch with true alpha, walnut, baize and schist. The highland plate was rejected for runtime after testing its resolution/projection. Selected a CC0 8192×4096 cloudy mountain panorama instead; optimized 6K desktop /3K mobile sky wraps one sphere, so rectangle edges cannot enter the camera frustum. No background switching. Generated fir branches texture three instanced branched tree prototypes; seeded placement follows the actual terrain height field. Replaced sine-strip terrain with multi-octave continuous terrain and stratified rock maps.

Added six book-binding designs, page blocks, variable heights/thickness/lean/gaps, actual cover boards, timber shelves, turnings, upholstered chairs and brass studs. Rebuilt the lamp with a curved rolled shade, warm lining and turned foot. Hourglass now has a single continuous curved glass profile, physical transmission/refraction, turned brass pillars and sand inside its two chambers. Added linear normal maps from authored height differences. These are derived maps, not scanned PBR measurements.

Shared card art is `/cinematic/cards/cabo-back-v2.webp` and 52 original precise rank/suit SVGs. Both canvas meshes and gameplay load these same assets. Gameplay adds readable corner indexes at small screen sizes. Hidden identities never receive a face URL. No game authority changed.

## Pass 2 — geometry and loading correctness

`cardSupportHeight` computes the full XYZ orientation's vertical support. All eight conservative card bounds remain at least 6 mm above y19.0875 throughout sampled flips/spirals. Two crossing exchange paths have distinct lift arcs. Tests sample every intermediate pose and crossing footprints.

Loading no longer presents the unrelated mountain photograph. Complete critical materials, fonts and representative exterior/interior/face/transmission shaders are warmed before the first visible real frame. Loading does not impose a minimum duration. Exact camera state is resampled immediately before reveal. Responsive opening posters are actual renderer captures; browser reloads can use a same-size snapshot of the current exact scroll state saved on pagehide, with no server, upload or retained private game data. Snapshot failure falls back to a quiet matching palette, never the unrelated landscape. Current scene/camera is restored before reveal.

## Pass 3 — typography and copy

Removed visible chapter numbers, rail, progress line, scroll prompt, stage labels, arrows, repeated detail paragraphs, local-play landing badges, permanent motion label and decorative footer slogans. An icon-only motion control remains keyboard accessible, honors system preference and appears on hover/focus. The window passage gets no visible heading. Other compositions follow actual subject placement: tower left, chamber right, deal low left, exchange upper center, spiral upper left, final centered above the table. Contrast uses local scrims rather than boxed copy panels. The final four-card beat and play/rules actions remain.

## Pass 4 — application system

One serif display family and one existing interface family; ivory/champagne controls, neutral ink, emerald baize and the shared card art. Flat setup controls, concise instructions, toned player identities, physical tabletop proportions, readable selection/focus states, consistent dialogs/results/rules/lobby/live/error/loading screens. Wallet connection is available on the live-status screen; bot practice still requires none. All action handlers, projections, game engine, clocks and bot logic are preserved.

Independent browser findings fixed during refinement: a poster layer occluded the ready canvas; an initially too-small scenery plane exposed its edge; the first radial tabletop layout unnecessarily expanded three auto rows; small physical-card indices needed an accessible UI size; the floor's studio-environment reflection was too bright. These were corrected before final evidence.

## Pass 5 — production browser assessment

The final world was captured at 25 forward scroll positions at each of 1440×900, 1366×768, 768×1024 and 390×844: **100 frames**, including intermediate window entry, flips, exchanges, rising cards and settlement. Four reverse flip compositions were compared against their forward camera samples (maximum difference <.001 world unit at the settling tolerance). Minimum sampled conservative card clearance was .006 world unit. No complete reference collage is requested at runtime.

All eight application destinations were captured at every size: setup, lobby, rules, live status, Queen example, snap example, shared results and 404 (**32 route checks**). Every application route had zero cinematic canvases and no horizontal overflow. Bot counts, all difficulties, standard clocks, lobby guests and optional wallet discovery dialog were exercised. Wallets were not connected; no signing or transactions were requested.

Two complete **real randomized local matches**, one at 1440 and one at 390, reached final ranks through visible Ready/draw/replacement/snap-window/CABO/final-reveal controls. Each rematched and exercised restart cancellation and exit. No seeded fake browser outcome or game-state injection was used. The prepared developer examples separately exercised Queen private pair/swap and validated opponent-snap transfer at both sizes, including preserved hidden recipient identities. These examples remain labelled previews. Three-player starts were captured too; a 320px four-player table retains 44px opponent cards, and a twelve-digit joined lobby ID wraps without overflow.

Independent defects caught and corrected in these passes: terrain strip edges and stretched cliff UVs; fir trunk/foliage proportions; hourglass sand outside its glass profile; repeated unbound books; card pips with wrong counts; a ready poster covering the actual canvas; overbright timber reflections; oversized tabletop grid rows; pile captions touching the player's cards; empty private-draw placeholders taking space; a nonfocused offscreen skip link exposed by full-page capture; old page/result entrance opacity; and unnecessary shadow draws for every book spine. Rock now uses world-space triplanar albedo and normal projection. Turned props use curvature-appropriate subdivisions, with lower phone detail. Hero props continue casting contact shadows.

See [the evidence index](references/refinement/INDEX.md), [world comparison](references/refinement/comparisons/world-before-after.webp), [application comparison](references/refinement/comparisons/application-before-after.webp), [100-frame and route report](references/refinement/after/report.json), [interaction report](references/refinement/after/interactions-report.json) and [recorded forward/reverse journey](references/refinement/after/journey-forward-reverse.mp4). The 1440×900, 30fps recording is 33.87 seconds; real capture timestamps retain held frames rather than synthesizing intermediate geometry. Comparison sheets are documentation only.

## Continuous architecture and camera ledger

The existing persistent perspective renderer, scene and authored Catmull–Rom camera/target paths are retained. Native scroll supplies normalized progress; geometry, physical card poses, FOV, fog, lighting and copy all sample it deterministically. The scene graph contains the one tower's actual open window, upper-floor chamber and original table. Exterior geometry is culled after the camera turns away. This refinement adds branched instancing, realistic material maps, bound furnishings and responsive prop detail without replacing spatial travel with images.

| Beat | Camera motion retained/refined |
| --- | --- |
| Tower | Wide three-quarter establishing view; forward dolly and rising look target |
| Window | Align with the physical arched aperture, continue through the same wall |
| Chamber | Continuous curved pan around the room, tilt down and descend toward its table |
| Deal | Close approach and roughly 30-degree table orbit; bottom two cards lift and reveal |
| Exchange | Sideways tracking push follows the two distinct elevated card paths |
| Misdirection | Pull back, orbit and crane above the four-card helix; chamber remains visible |
| Final | Resolve into a top-down view and settle on the same four slots and table |

## Measured performance

These are isolated local Chrome observations at DPR 1, not physical-device or public-network guarantees. Render CPU measures submission around `renderer.render`; it does **not** measure GPU execution. Triangle counts include transmission/shadow passes. Cinematic transfer counts image resources, including the opening poster, not all JS/fonts/HTML.

| Viewport | First world ready | Image transfer | Draw calls | Peak all-pass triangles | CPU submission p95 | RAF p95 | CLS |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1440×900 | 1,195ms | 4.84 MiB | 46–122 | 1,001,580 | 3.6ms | 16.8ms | 0 |
| 1366×768 | 1,112ms | 4.81 MiB | 46–122 | 1,001,580 | 3.4ms | 16.8ms | 0 |
| 768×1024 | 1,046ms | 4.79 MiB | 46–118 | 999,052 | 3.3ms | 16.8ms | 0 |
| 390×844 | 664ms | 3.11 MiB | 46–73 | 283,908 | 2.7ms | 16.8ms | 0 |

The desktop all-pass triangle peak near the window exceeds the initial 850k target; transfer and draw-count targets are met. Phone targets are met. This is retained explicitly rather than calling every budget passed. The 6K sky alone estimates 96 MiB decoded with mipmaps, plus other textures and render targets; GPU memory was not instrumented. The phone uses a 3K sky, lower terrain/tree/prop geometry, 1024px shadows and simpler glass. DPR caps are 1.75 desktop /1.25 phone, with sustained-cost adaptation. Gameplay loads no world renderer.

Final loading-only QA after responsive poster preloads: cold cache at 6 Mbps /150ms latency reached the real world in **9,273ms**; cached refresh in **1,036ms**. No artificial minimum timer. The initial paint is the matching quiet palette until the exact-scene poster bytes arrive. Refresh snapshots at progress .28, .475 and .81 applied successfully; scroll deviations were 0, .000062 and 0. Canvas reveal is held until critical materials, fonts and representative shaders are ready. Resize retained .80992 progress. Reduced-motion, forced fallback, actual WebGL context loss and JavaScript-disabled story flow were checked. [Final loading report](references/refinement/loading-final/report.json).

## Assets and capabilities actually used

- `build-threejs-scroll-worlds`: world bible, KAGE anatomy/implementation references, persistent scene, shared anchors, scroll conductor, geometry and QA.
- `taste-skill:design-taste-frontend`: editorial composition, type/layout system, responsive treatment and final checker.
- `unslop`: copy removal, visual/token review; attribution above.
- `imagegen` + `image_gen__imagegen`: five actual individual generations. Fir cutout, walnut, baize and schist are used; highland plate retained as reference only after rejection. Original prompts/output filenames: [asset ledger](public/cinematic/generated/REFINEMENT-ASSETS.md).
- All twelve original collages re-inspected, with the earlier **123 extracted individual frames /30 purpose-organized studies** retained as references. No additional collage extraction was needed for runtime; close subjects use regenerated maps, precise SVG artwork and real geometry.
- One CC0 Poly Haven cloudy panorama, adapted to a continuous sphere. No sourced third-party model; no generated 2D image claimed as a 3D model.
- `mcp__cua_repl.js`: native Chrome reference/current-site inspection. Direct browser attachment was unavailable; later foreground focus changes interrupted native scrolling. Installed Chrome through Playwright supplied repeatable viewport, native wheel-input, screenshots and full-match verification. Sharp processed assets; Three.js generated actual geometry; ffmpeg recorded the rendered journey.
- `threejs-landscape` and `threejs-towers` were unavailable and were not used. No new dependency was added in this refinement. The selected delivery inventory contains 17 raster variants and 104 card SVG variants, 6,039,789 bytes in total across both desktop/mobile alternatives; [dimensions and hashes](references/refinement/asset-manifest.json). Only the appropriate variants load, not this complete inventory.

## Verification and limits

`npm run typecheck`, `npm run lint` (zero warnings), all **126 tests in nine files**, `npm run build` and `git diff --check` pass. Geometry tests sample all eight card bounds over 1,001 progress values and test exchange separation; existing complete-match, power, snap, timer and privacy-projection coverage remains. [Preservation check](references/refinement/preservation.json): **98/98 files unchanged** across backend, contracts, canonical docs, game/engine/projection files and Web3 library. Presentation-only copy assertions changed with the UI.

The world remains procedural environmental art rather than scanned/film-grade assets. Dense forest silhouettes and masonry still show repetition at some angles; there are six binding designs rather than individually scanned books. The card-only exchange deliberately avoids poor human hand geometry. Desktop glass uses real transmission; mobile uses a cheaper reflection/alpha treatment. No depth-of-field pass is used; card legibility and responsiveness take priority.

Safari, Firefox, actual phones, thermal/battery behavior and GPU execution were not profiled. The headless tab switch left `visibilityState` visible, so it verifies state retention but **does not establish actual background-tab suspension**. Native focus interference prevented an uninterrupted final native scroll pass. Error-boundary styling/copy was refined but a real application exception was not deliberately injected; 404 and WebGL failure were exercised. Four expected console 404s in the route sweep came from the deliberately missing-page route; canceled icon requests occurred during rapid navigation. There were no application JavaScript exceptions, shader errors or missing cinematic asset requests in these runs.

## Exact local commands

```sh
cd /Users/vedparikh/Desktop/CaBo/frontend
npm run dev -- --hostname 127.0.0.1 --port 3004
# Or production; stop a previous server on the same port before restarting:
npm run build
npm start -- --hostname 127.0.0.1 --port 3005
```

In a second terminal:

```sh
cd /Users/vedparikh/Desktop/CaBo/frontend
npm run typecheck
npm run lint
npm test
CABO_QA_URL=http://127.0.0.1:3005 node scripts/qa-refinement.mjs
CABO_QA_URL=http://127.0.0.1:3005 node scripts/qa-refinement-interactions.mjs
CABO_QA_URL=http://127.0.0.1:3005 node scripts/qa-scroll-input.mjs
CABO_QA_URL=http://127.0.0.1:3005 CABO_QA_OUT=references/refinement/loading-final node scripts/qa-refinement.mjs --loading-only
CABO_QA_URL=http://127.0.0.1:3005 CABO_QA_OUT=references/refinement/after node scripts/record-cinematic.mjs
node scripts/compare-refinement.mjs
```

No install is necessary in the current workspace. See the frontend README for clean-checkout Node/npm requirements. To regenerate the opening posters after a future scene change, run `CABO_QA_URL=http://127.0.0.1:3004 node scripts/capture-cinematic-posters.mjs` against a fresh dev render before the next production build.

Git remains on `frontend`; prior unrelated changes are preserved. [Exact Git status](references/refinement/git-status.txt). No commit, push or deployment was performed.

### Final accessibility correction

The supplementary visual review exposed a genuine no-JavaScript defect: the loading selector's `visibility:hidden` survived the initial noscript layout override. Section counts alone had missed it. The override now explicitly restores visibility, pointer access and normal flow, including the window heading's clip reset; fallback spacing is shorter. The QA script now requires all **seven accessible headings**, not just seven section nodes. The corrected development render was visually inspected; the rebuilt production browser test then confirmed all seven headings and captured the corrected fallback.

Actual mouse-wheel input passed slow forward travel, a fast jump to 1 and fast reverse to 0 at 1440 and 390. After exact convergence, render counts stay unchanged while idle. A 24-character unbroken player name was also checked at 320px without horizontal overflow.

The normal Play CTA was also clicked through client navigation at 1440 and 390. Both runs reached playable setup, detached the old canvas and confirmed `WebGLRenderingContext.isContextLost() === true` after disposal. This checks actual route cleanup rather than only counting canvases after full-document navigation. [Navigation report](references/refinement/after/navigation-report.json). Reproduce with `node scripts/qa-refinement-navigation.mjs` against the production server.

## Supplementary Taste gate —final result

```text
GATE: ERROR (consistency.mjs timed out)
```

The final production run's consistency process reached its 420-second watchdog. The separate layout check completed, with **zero open failures after one documented waiver**: `container`, target `page`, the generic requirement for `.wrap`. This page intentionally has a full-width persistent world; navigation and copy have independently authored responsive gutters. No kit/checker file was changed, and no content was hidden from it. [Original gate result and history](references/refinement/.taste-skill/gate.json), [exact waiver](references/refinement/.taste-skill/waivers.json).

This is **not a design-gate pass**. Consistency checks that timed out remain unverified by that checker; the independent visual, route, wheel-input, loading and complete-match evidence is reported separately above. The earlier run reported the same wrapper finding and timeout; the actual no-JavaScript visibility defect was fixed and verified in the final production browser run.

The invoked [Taste SKILL.md](/Users/vedparikh/.codex/plugins/cache/taste-skill/taste-skill/2.5.1/skills/taste-skill/SKILL.md) explicitly says: “put the line in the report and finish; do not rerun.” This applies to `GATE: ERROR`; the timed-out checker was not run again after that result. No user approval or deployment step is pending.

The production preview remains running at `http://127.0.0.1:3005`; the task-owned development server on 3004 was stopped after verification. The development command above can start it again.
