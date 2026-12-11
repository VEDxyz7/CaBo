# CABO visual polish

This presentation pass uses the supplied root `code.md`, `skill.md`, `prompt.md` and [Kage reference](https://threeui.com/landing-pages/kage-landing-page). The user's CABO adaptation request takes precedence over the reference bundle's instructions for an exact Kyoto-page embed.

## Design adaptation

The reference's dark depth, warm/cool lighting, measured typography, numbered chapter rhythm, staggered visual panels, pointer-responsive composition and gradual reveals inform the CABO design. CABO keeps its emerald table, dark navy background, restrained gold, readable playing cards and explicit local/on-chain distinction.

The hero is an original composition using the existing `PlayingCard` component, native CSS perspective, an engraved table platform and an event-driven pointer tilt. It contains four illustrative cards, not a game snapshot or active player state. No Kage temple copy, scene images, audio, iframe or Three.js runtime is imported. Existing game logic is not involved in visual motion.

Shared typography, logo, buttons, forms, headers, card backs, table colors, rules, integration panels and results use the same visual language. The practice table's seat/pile/hand geometry and gameplay handlers are preserved. The only practice-component markup change is the shared brand SVG.

## Assets and performance

- Self-hosted Onest variable Latin WOFF2 (33,808 bytes) and Instrument Serif normal/italic Latin WOFF2 (15,040 / 15,684 bytes): about 63 KiB total.
- Fonts retrieved from the [Google Fonts CSS service](https://fonts.googleapis.com/css2?family=Onest:wght@300..700&display=swap); Instrument Serif uses its corresponding family endpoint. SIL Open Font License files are retained beside them, sourced from the official [Onest](https://github.com/google/fonts/tree/main/ofl/onest) and [Instrument Serif](https://github.com/google/fonts/tree/main/ofl/instrumentserif) repositories.
- `next/font/local` supplies metric-adjusted fallbacks and `font-display: swap`; body font is applied explicitly. Display fonts load when needed. Browser use and production builds need no external font service.
- No new npm dependency. No WebGL context, continuously running JavaScript render loop, remote images or autoplay audio.
- Pointer updates coalesce to one animation frame and apply CSS transforms only. Decorative motion pauses off-screen and while the tab is hidden. Observers, listeners and queued frames are released on unmount.
- Reduced motion disables decorative movement. Editorial content remains visible without JavaScript/observer support; keyboard focus reveals staged content immediately. Motion never changes game phases or budgets.

## Initial review (before the refinement audit)

Run `npm run dev -- --hostname 127.0.0.1` from `frontend/` and inspect `/`, `/play`, `/how-to-play`, `/live` and `/preview`. Start a three-bot match to review the shared game styling. Existing practice controls, rules, bot policies, randomness, timers, decryption boundaries and tests are retained.

Automated checks: TypeScript, ESLint, the complete Vitest suite and a Next.js production build. New motion tests check fallback visibility, reduced-motion changes, keyboard focus, off-screen/tab suspension and resource cleanup. Existing randomized match and human-interface tests remain part of the suite.

Native Chrome review covered the desktop landing hero and the 390×844 mobile hero, chapter navigation, editorial content, card gallery and practice setup. The profile contains MetaMask content-script warnings and a DevTools issue; these are not evidence of application failure. A clean production browser console is reviewed separately when available. HTTP route checks do not substitute for visual review or gameplay tests.

## Refinement audit — 2026-12-11

This follow-up uses **unslop** by [Damir Sokolovsky](https://heydamir.design/unslop) (CC BY 4.0) and **design-taste-frontend 2.5.1**. The user's refinement brief takes precedence over the skills' new-site palette/layout dealers, mandatory replacement visuals and full-screen section recipes. Existing Kage-inspired composition, Onest/Instrument Serif, engraved medallion, card fan, emerald felt and gold are retained. No generated image, new font or dependency is introduced.

Direction: CABO for memory/strategy players; quiet, watchful and tactile; a late-night felt table; visual emphasis on the cards and playable table; the engraved CABO medallion and numbered chapter rhythm as the signature.

Audit findings and the nine passes:

1. **Spacing:** normalize panel padding to 24/32px, grouped gaps to 16/24px, rules sections to 40/64px and controls to a 44px minimum. Mobile hero art follows its copy in document flow rather than relying on fixed top offsets. Preserve gameplay slot order and table grid geometry.
2. **Color:** raise low-contrast supporting text within the existing ink/emerald/bone palette. Keep gold for actions and selected state; reduce the existing hero texture and remove status-dot glow. Retain the established table lighting/material.
3. **Icons:** retain the existing shared line-icon family and use the engraved brand mark on loading, error and not-found surfaces.
4. **Copy:** shorten repeated power links and normalize landing labels to sentence case. Keep gameplay instructions, timing, privacy boundaries, integration blockers and routes intact.
5. **Type:** readable 11–14px labels/controls, 13–16px supporting copy, tabular numbers. Preserve the existing display serif and deliberate italic brand lines. Restore line breaks on mobile rules headings so adjacent words cannot join; keep power rank pairs on one line.
6. **Layout:** keep all sections in their original order and preserve the staggered card gallery. Make the mobile hero flow, footer and wrapped navigation respond to their content. Keep the existing playable table composition.
7. **Details:** align 6px controls, 8px compact panels and 12px large panels; retain visible keyboard focus. Scope the landing integration note to its owning component so it no longer changes lobby/status notices.
8. **Visuals:** retain CABO's real card components; no replacement artwork or additional decoration. Error/loading/not-found use the same brand mark as the application.
9. **Motion:** shorten entrances and feedback, reduce button/gallery hover travel to 2px, remove idle card breathing/particle/cue loops, retain card flips, game feedback and the existing pointer-responsive hero. Reduced-motion behavior remains in place.

Gameplay, bot policy, sampling, adapters, wallet code and contracts are outside this presentation pass. Existing game and browser-motion tests are retained unchanged.

### Refinement verification

- Existing checks: `npm test` **121/121**, `npm run lint`, `npm run typecheck`, `npm run build` and `git diff --check` pass. The existing suite includes randomized complete bot matches, privacy projections, powers/snaps/transfers, clock behavior, restart/exit and motion lifecycle coverage.
- Browser-rendered production screenshots reviewed for `/`, `/play`, `/how-to-play`, `/live`, `/lobby` and `/preview` at 1440 and 390px. Also reviewed the 404 page at 390px, shared-winner and expanded-hand scenarios at 390px, and the complete landing page at 1024, 820, 768 and 320px. Images are local QA artifacts in `/tmp/cabo-polish-qa/`; no site is published.
- The browser review covers the rendered route layouts and the prepared four-seat developer table. Loading/error branding was checked in source and by the production build; no artificial application exception was injected. A fresh complete practice match was not manually played through in this follow-up; the existing gameplay/UI tests cover that behavior. Live wallet/decryption/transactions remain unconfigured or blocked as the UI states.
- No package or lockfile changes in this pass. SHA-256 comparison against the task-start snapshot confirms backend, contracts, game components, engines, adapters, web3 code and tests were preserved. All previous unrelated uncommitted work remains. No commit, push, deployment or blockchain transaction.

### Design gate scope and findings

The first design gate returned `GATE: FAIL 62 (round 1 of 3)`. This is an additional design-recipe checker, separate from the passing application checks. It caught focus arriving during a fade: focused reveal containers now become fully visible with no transition. The 320px gallery cards also receive more room below their chapter indices, and the hero's divider ink has higher contrast.

Most remaining categories conflict with the requested preservation of the existing design: card fans are deliberately angled and overlap; chapter navigation includes descriptions; the gallery is staggered; headings retain the editorial brand voice; sections/footer do not use the skill's mandatory one-screen tiles or its `.wrap` framework; quiet existing scroll reveals and the large closing heading remain. Decorative engraved card-back lettering is not functional body text. These were visually reviewed rather than replaced to satisfy the new-site recipe. No checker files were edited, no findings were hidden and no waivers were submitted. The gate is not reported as passed. Full machine findings remain in `.taste-skill/gate.json` and `.taste-skill/gate/consistency/report.json`.

Performance checker: asset-transfer, font-byte, blocking-time, WebGL and layout-shift budgets pass at 1440/390px; measured CLS is 0.000 in all six runs. Its summary is **4 FAIL, 2 WARN**, not a performance pass. Both widths count `next/font`'s generated metric fallback faces as two extra font families (the app still uses the same two chosen families and three WOFF2 files, 63.9 KiB). Both also report `/%23g` as a broken image request: the checker's CSS-background URL regex reads the nested inline SVG `filter='url(%23g)'` as an image URL, then its own `size()` probe requests it (`scripts/perf.mjs`, CSS background audit). The stylesheet contains a valid self-contained SVG data URL. The JavaScript parsed-size warning concerns the retained framework/application bundle; no dependency was added. The skill's scripts were not changed to suppress these results.

The second design gate returned `GATE: FAIL 61 (round 2 of 3)`. The remaining focus findings were traced to document-level smooth scrolling during rapid Tab navigation: the checker probes after 60ms while a distant target is still moving into view. Keyboard-visible focus now disables smooth scrolling at the root, in addition to bypassing reveal transitions. Table slot numbers and the hand caption also use solid secondary ink for readability on felt. These are presentation changes only.

Final design result: **`GATE: OPEN 57 (rounds used up)`**, with **no waivers**. The final report contains no `focus-visible` or `focus-hidden` failures, and the 320px sweep reports no failures. It retains two tap-size warnings: the brand link (31px high) and the scroll cue (24px high); neither collides with a neighbouring target. The 57 retained design-recipe findings are grouped below; every individual finding, its selector, explanation and suggested recipe change is recorded in [the machine report](.taste-skill/gate.json). This is not a gate pass.

| Check | Open findings |
| --- | ---: |
| `container` | 1 |
| `container-edges` | 7 |
| `contrast` | 1 |
| `copy-fact` | 1 |
| `copy-headings` | 1 |
| `copy-two-fragment` | 1 |
| `empty-area` | 1 |
| `heading-scale` | 1 |
| `hero-screen` | 1 |
| `moment-none` | 1 |
| `nav` | 5 |
| `no-visual` | 3 |
| `off-grid` | 2 |
| `one-heading` | 1 |
| `one-section` | 2 |
| `row-lines` | 2 |
| `scroll-reveal` | 10 |
| `section-air` | 1 |
| `section-height` | 4 |
| `spill` | 3 |
| `split-pair` | 3 |
| `text-only` | 1 |
| `tilt` | 3 |
| `top-stagger` | 1 |

Final application changes are confined to `src/app/polish.css`, landing presentation strings, the shared footer and error/loading/not-found branding, plus this audit. Generated design diagnostics live under `.taste-skill/`. The final production build passes; the complete existing test suite, lint and typecheck pass as recorded above. Local production preview: `http://127.0.0.1:3002/`. No deployment, commit or push.
