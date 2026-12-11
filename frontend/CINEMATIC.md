> Current visual implementation and measurements: [REFINEMENT.md](REFINEMENT.md). The earlier material/asset/QA report below is retained as historical evidence and is superseded by that refinement report.

# The Emerald Chamber

Kind: gaming. CABO is a free local memory and strategy card game; Play CABO opens `/play`, Learn the rules opens `/how-to-play`. Live FHE gameplay remains pending at `/live`.

## Direction and source review

Travel from a mountain ridge through the illuminated window of one stone tower, descend into its library chamber, and follow four physical cards from their first peek through a blind exchange and suspended spiral back to the same table.

Native scroll is the only story clock. Camera, cards, practicals, fog and DOM copy resolve from the same reversible normalized progress. No wheel interception, timed deal, image sequence or chapter background replacement.

Product: memory and strategy for players practicing against bots. Character: watchful, secretive, tactile. World: a weathered mountain library with emerald leather, walnut, brass and ivory. Moments: the window passage and four cards rising from the table. Signature: a fine diamond surrounding the CABO C.

The supplied `code.md` (9,868 lines), `skill.md` and `prompt.md` are in the repository root, not frontend. Their exact-KAGE-embed instructions are superseded by the user's original-CABO-world brief. Studied renderer setup, shared procedural surface libraries, architectural bracket detail, instanced foliage, separate camera/target curves, anchor measurement, mobile pullback and disposal. No KAGE pictures, brand, copy, audio or source runtime is shipped. Source: https://threeui.com/landing-pages/kage-landing-page.

Existing-page audit: the CSS card fan has no navigable environment; separate panels interrupt space; repeating eyebrows, four feature cards and decorative orbits distribute emphasis. Replace only the home route. Preserve existing global/game presentation and gameplay code.

Taste Skill informs equal interface edges, local fonts, button feedback and readable copy. Its random template/palette dealers, section limits, prohibition on scroll cards and browser-tool restriction conflict with the explicitly authored seven-chapter brief. The user's cinematic and CUA verification requirements take precedence. Unslop's approval pause is waived by the user's explicit implementation authorization; its three-render limit is superseded by mandatory multi-frame QA.

## World bible

- Scale: one unit = one metre. Tower footprint 12 × 13 m, chamber floor y=18 m. Front window z=6.5 m; aperture x=±1.5 m, y=19.5–24 m. Table center `[0,19,-1.4]`, radius 2.45 m.
- Shape: stepped masonry, deep reveals, segmented arches, buttresses, turrets, slate roofs. Rounded edges reserved for furniture and cards. No toy proportions.
- Palette: sky `#172a29`, stone `#62635a`, forest `#152c23`, emerald `#123e30`, walnut `#322118`, brass `#b79961`, ivory `#f0e5cc`, practical amber `#efbd77`.
- Lens: 36–58° exterior/threshold, 38–48° cards, 45° overhead. No roll. Paired position/target curves with extra waypoints inside the aperture to prevent wall cutting.
- Materials: generated emerald leather color texture; authored ivory card faces and crisp gold monogram; procedural stone color/bump, slate, wood grain and felt. Color maps sRGB, bump/roughness data linear. Wear follows joints and edges.
- Lighting: cool sky fill, one directional exterior key, warm chamber practicals and one shadowed table spotlight. ACES filmic output; environment reflections; restrained atmospheric depth. No full-frame bloom/DOF by default.
- Motion: native-scroll exact progress, render damping 8 s⁻¹, no ambient camera or card clock. Reduced motion chooses composed still chapters and stops ambient updates. No pointer camera offset at the threshold.
- Copy: supplied short cinematic lines; existing Onest interface and Instrument Serif display, weights 400/500. No feature panels. Fixed Play link and rules link, 44px minimum targets, visible focus.

## Scene graph and anchors

```text
one WebGLRenderer / one PerspectiveCamera / one Scene
  environment: distant generated matte / real mountain meshes / cliff / instanced trees
  tower: masonry shell / buttresses / roof / turrets / same open arched window
  chamber (inside tower): stone floor / ribs / bookshelves / sconces / curtains
    originalTable: walnut pedestal / brass rails / emerald felt
      originalCards[4]: stable identities / rounded solid edges / separate front and back
      brassLamp / hourglass / books
  atmosphere: depth fog / sparse dust
DOM: semantic chapters / fixed quiet navigation / chapter rail / loading and fallback
```

| Chapter | Scroll | Camera movement | Landmark and seam | Copy |
| --- | --- | --- | --- | --- |
| Tower | 0–16% | Wide dolly, rising target | tower on cliff, forest foreground | CABO; A game of memory, mystery and misdirection |
| Window | 16–32% | Forward approach and physical aperture passage | deep arch occludes exterior; no scene swap | Follow the light |
| Chamber | 32–44% | Lateral room reveal, tilt and descent | continuous interior, original table | Some things are meant to remain hidden |
| Deal | 44–59% | Close orbit about 30° | four stable 2×2 slots; bottom two reveal | Four cards. Two known. Two hidden. |
| Exchange | 59–72% | Sideways tracking and push-in | two face-down card paths, no poor human model | One move changes everything |
| Misdirection | 72–90% | Backwards orbit, crane upward | same four cards form a controlled 3D helix | Remember. Deduce. Misdirect. |
| Final reveal | 90–100% | Resolve overhead and descend | original table and deliberate four-card arrangement | CABO; Master the unknown |

Camera waypoints, responsive overrides and named anchors live in `src/components/landing/cinematic/world-spec.ts`; these numeric constants are canonical. Cards are illustrative props with no practice or blockchain imports.

## Assets, loading and interaction ledgers

All twelve original collages were visually inspected. The first ten supply materials, lighting, card and prop references. The final two (`05.34.47`, `05.34.54`) supply tower, chamber and narrative framing; `05.34.38` is an additional annotated story board. Individual crops and exact bounds are recorded by `scripts/process-cinematic-references.mjs` in `references/cinematic/extracted/manifest.json`. Embedded labels and frame gutters are excluded. Crops are small composition studies, rejected as runtime hero textures. No complete collage is served by the landing route.

Generated single assets, final prompts and source provenance are recorded in `public/cinematic/generated/ASSETS.md`. Generated landscapes are distant 2D scenery only; all tower, room, table, props and moving cards are real 3D geometry. No generated image is claimed as a model. No externally sourced model or unverified license is used.

Critical: procedural architecture, sky/mountain plate, smallest material maps and semantic shell. Maps arrive asynchronously as separate tracked resources; procedural materials remain if an image fails. All essential maps are prefetched on entry because their combined desktop transfer is about 1.2 MiB, so spatial region streaming is unnecessary for this compact scene. Initial poster and readable DOM persist until the first real frame. Loading labels count six completed resources, including the procedural geometry group, not a fake timer. All resources stay resident for reverse scrolling; total asset size is small enough to avoid streaming discontinuities.

Interactions are real DOM links: Play CABO → `/play`; Learn the rules → `/how-to-play`; chapter rail → authored anchors; motion control → composed stills. Scroll owns the route. No invisible 3D hit targets. Fallback retains every chapter and all links; context loss reveals it.

## Budget and lifecycle

Targets, not measured claims: desktop DPR ≤1.75, mobile ≤1.25; one shadowed light; <160 desktop / <100 mobile draw calls after batching; <300k visible triangles; initial assets <3 MB. Instanced foliage and masonry, merged static geometry, frustum culling. Lower DPR after sustained frame misses. Render only while progress is settling or resources/viewport change; pause on document hidden. Dispose geometry, materials, textures, environment target, renderer and RAF; remove all observers and event/media listeners on route exit.

## Verification

Application commands from `frontend`: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`; local preview `npm run dev -- --hostname 127.0.0.1 --port 3004`.

QA evidence, actual metrics and remaining gaps are appended after browser review. No deployment, commit, push or blockchain action is part of this task.

Design refinement uses Unslop by Damir Sokolovsky (https://heydamir.design/unslop), CC BY 4.0. Skill attribution is retained here; no skill source is copied into product UI.

## Final production evidence — 2026-12-11

Production preview: http://127.0.0.1:3005. The checked build uses Next 16.5.1, React 19.3.1 and Three 0.187.0. No deployment occurred.

- `npm run typecheck`: pass; `npm run lint`: pass with zero warnings; `npm test`: 124/124 pass across 9 files; `npm run build`: pass, all existing routes retained. `git diff --check`: pass.
- Added pinned runtime `three@0.187.0`, development types `@types/three@0.187.0` and QA-only `playwright@1.66.0`. No other direct dependency was added. Source extraction uses the existing Sharp package from Next's locked dependency tree.
- Final browser: Chrome 158.0.8127.108. 44 forward captures at 0, 10, 20, 26, 30, 35, 50, 65, 80, 90 and 100%, across 1440×900, 1366×768, 768×1024 and 390×844. Four reverse captures. No console errors, warnings, failed requests or horizontal overflow in the production sweep. One canvas throughout the landing route.
- Reverse return at 50% differs by less than 0.0007 world units in camera position (settling tolerance); pure card-pose samples are identical by direction in unit tests. A separate aperture-clearance test samples the camera curve through the facade.
- The chamber camera turns toward the entrance from inside, exposing the same arch, curtains and distant physical ridges before descending toward the original table. Background plates are fixed distant world geometry on both sides, never selected or crossfaded by chapter.
- Play CTA was clicked, a randomized local practice match was started, and its initial Ready action was reached. Learn the rules was clicked and loaded the existing tutorial. Both routes had zero canvases. This browser smoke test does not claim a newly completed manual match; existing complete-match engine/UI tests remain passing.
- Keyboard Tab reaches the visible skip link first; Enter focuses `main-content`. Reduced motion resolves to a composed chapter. Width/orientation resize preserved mid-chapter progress within 0.0001. Actual `WEBGL_lose_context` entered the readable fallback. A deliberately failed limestone request kept the world usable with its procedural material. With JavaScript disabled, all seven story sections remain in document flow.
- CUA/native Chrome opened the actual page and tested forward scrolling. A browser-tab attachment was unavailable (`Browser is not available: chrome`). Foreground tab changes interrupted later native actions; repeatable viewport and full-journey verification therefore used isolated headless Chrome through Playwright. No claim of an uninterrupted native-browser full-match review.

[All screenshots and auxiliary evidence](references/cinematic/qa/INDEX.md) · [machine measurements](references/cinematic/qa/report.json) · [forward/reverse recording](references/cinematic/qa/journey-forward-reverse.mp4).

### Measured local rendering

These are local, unthrottled headless Chrome observations at DPR 1, not guarantees for physical phones or a public network. First-ready is the compiled first real scene frame measured from navigation; asset transfer is cinematic image resources only, not the whole application bundle. Render CPU is submission time around `renderer.render`, not GPU execution time. RAF p95 measures cadence during camera settling.

| Viewport | First ready | Image transfer | Draw calls | Max triangles | CPU submission p95 | RAF p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1440×900 | 461 ms | 1.20 MiB | 59–62 | 280,628 | 2.6 ms | 16.8 ms |
| 1366×768 | 409 ms | 1.20 MiB | 59–62 | 280,628 | 2.9 ms | 16.8 ms |
| 768×1024 | 401 ms | 1.20 MiB | 59–62 | 280,628 | 2.2 ms | 16.8 ms |
| 390×844 | 394 ms | 1.10 MiB | 55–62 | 224,228 | 2.4 ms | 16.8 ms |

The frame stops rendering once the camera settles. Shared geometry/material disposal, event cleanup and context release run on route exit. The runtime reports 18 textures in the measured scene. Decoded GPU memory and GPU execution time were not independently profiled. Mobile uses lower foliage density, 1024px shadows and DPR ≤1.25; desktop uses 2048px shadows and DPR ≤1.75. No bloom chain, SSAO or depth-of-field pass is included.

### Assets and remaining visual limits

Three individual images were actually generated with the built-in image tool: distant alpine dusk, embossed emerald leather and weathered limestone. Selected optimized assets are in `public/cinematic/environment/` and `public/cinematic/textures/`; exact prompts and provenance are in [ASSETS.md](public/cinematic/generated/ASSETS.md). Six deployed image files total about 1.23 MiB including both environment sizes. All 12 collages remain unchanged; 123 individual crops and 30 purpose-organized studies remain reference-only. No complete collage or small reference crop is a runtime background.

Architecture, foliage, chairs, books, lamp, hourglass, cards and terrain are original procedural geometry. They are not scanned assets or generated 3D models. Card-only exchange deliberately replaces human hands. Terrain, furniture and repeated books retain a procedural look at close range; the authored world is not a photogrammetry environment. Physical-device GPU/thermal/battery behavior, Safari/Firefox and interrupted hidden-tab restoration were not exhaustively tested. The no-JavaScript/WebGL fallback is a semantic static story, not an equivalent cinematic renderer.

### Design diagnostics

The supplementary Taste template gate returned **`GATE: FAIL 33 (round 1 of 3)`**, with no waivers, on a development-server run. This is not reported as a pass. Its complete original findings remain in [gate.json](references/cinematic/qa/.taste-skill/gate.json).

Findings: shader-lint 5; copy-headline 1; copy-fact 1; contrast 2; text-contrast 10; focus-ring 1; focus-visible 1; moment-none 1; hidden-content 2; hero-screen 1; section-height 1; one-section 3; container-edges 2; same-action 1; container 1. Five nonblocking warnings concern headline category, heading scale, effect-kind metadata, share metadata and numbered copy.

The real navigation-contrast and main-focus-outline issues were corrected after that capture. The native focus finding targeted Next's development badge, which is absent from the verified production screenshots. The shader lint flags Three's own GLSL include/built-in/type tokens (`common`, `gl_DrawID`, `sampler3D`, `sampler2DShadow`), while the real WebGL2 shader compile/render run is clean. Other findings mostly require the kit's `.wrap`/one-screen section/dealt-moment recipe or treat inactive/fading chapter copy as permanently visible text. Those prescriptions conflict with the explicitly requested persistent world and supplied copy. No kit or checker file was changed, no findings were hidden, and the design gate was not rerun to claim a pass.

### Scope and preservation

This task changed only the home route, added isolated cinematic source/CSS/assets/scripts/docs and camera tests, updated landing-route assertions and added the three pinned dependencies/lockfile entries. Original landing helpers remain available but are no longer used by `/`. No gameplay, bot, wallet, shared table/card/result, global style, backend or Solidity file was changed by this task. SHA-256 comparison against the task-start snapshot confirms all 115 recorded preservation files are unchanged. The existing dirty `frontend` branch and unrelated uncommitted work are retained. [Full Git status](references/cinematic/qa/git-status.txt). No commit, push, deployment or blockchain transaction.

Skills actually used: build-threejs-scroll-worlds (world bible, real-time architecture, KAGE anatomy, QA references), Taste Skill, Unslop and imagegen. Tools: built-in `image_gen__imagegen`, `mcp__cua_repl.js`, local shell/patch/image inspection, web reference checks, Sharp, Playwright/Chrome and ffmpeg. Unslop attribution: Damir Sokolovsky, https://heydamir.design/unslop, CC BY 4.0.

### Repeat locally

```sh
cd frontend
npm ci --engine-strict --strict-peer-deps
npm run typecheck
npm run lint
npm test
npm run build
npm start -- --hostname 127.0.0.1 --port 3005
# In a second terminal (installed Google Chrome required):
CABO_QA_URL=http://127.0.0.1:3005 node scripts/qa-cinematic.mjs
# Optional recording (installed ffmpeg required):
CABO_QA_URL=http://127.0.0.1:3005 node scripts/record-cinematic.mjs
```
