# CABO frontend

Root `frontend/` is the canonical Next.js application. The imported `backend/frontend/`, backend documents and all Solidity files are preserved. The primary experience is a **fully playable local bot practice mode** at `/play`, with a complete TypeScript engine expressly authorized for this mode. Solidity/FHE remains authoritative for future on-chain play. See [the practice guide](PRACTICE.md), [earlier visual design notes](DESIGN.md) and [the cinematic landing world](CINEMATIC.md) and [the earlier full-site refinement report](REFINEMENT.md) and [the final frontend pass with browser evidence](FINAL-PASS.md). This application presents approved **free-to-play** CABO; it contains no stake, operator approval, escrow or outcome-payout interface.

## Run locally

Use Node 24.12+ in the 24.x line and npm 11+.

```sh
cd frontend
npm ci --engine-strict --strict-peer-deps
npm run dev -- --hostname 127.0.0.1
```

Open **`http://127.0.0.1:3000/play`** to play. Choose 1–3 bots, Easy/Medium/Hard and casual/standard clocks. No wallet, RPC, environment file or token is required. Restart, rematch and exit are implemented; matches are ephemeral in this tab.

| Route | Experience |
| --- | --- |
| `/` | The Emerald Chamber: one continuous scroll-controlled Three.js tower, window, chamber and card-table journey |
| `/play` | Randomized complete matches against 1–3 automatic bots, setup, difficulty, clocks and rematch |
| `/lobby` | Historical developer lobby. Create/join a **local example** room; configure 2–4 seats, add prepared guests, copy room ID and start a scenario |
| `/preview` | Separate developer storyboards: scenario selection, viewer switching and presentation clocks |
| `/preview?scenario=setup` | Deal, starter, initial peek and Ready walkthrough |
| `/preview?scenario=power-12` | Queen pair selection, private peek and swap/keep choice |
| `/preview?scenario=snap-opponent` | Snap validation followed by a separate transfer choice |
| `/preview?scenario=ties` | Prepared results with negative scores, an empty hand and shared ranks |
| `/how-to-play` | Accessible rules with visual cards and links into examples |
| `/live` | Honest integration status and optional configured public contract reads |

**Only `/preview`** is a finite storyboard, **not a playable rules simulator, networked multiplayer service or cryptographically secure game**. Select highlighted example targets, confirm/cancel selections, advance prepared outcomes, switch player perspective, pause the local clock or restart. A source choice is offered only after the prepared correct-opponent result. The timeout example uses a fixed authored outcome; it does not generate randomness. Other players' final turns are explicitly skipped forward through authored snapshots.

Clocks use the standard 15/40/15/5/10/60-second budgets. Some frames start with a specified remaining budget, such as nine saved snap seconds. Reaching zero never calculates a result or advances game state. The walkthrough controls can still be used after preview-clock expiry. Initial Ready and changing a face-down display do not imply permission revocation or erased knowledge.

## Scenarios

All 24 scenarios are available in the table selector:

- `two`, `three`, `four`: corresponding table layouts and guided draw-to-results path.
- `setup`: encrypted dealing, random-starter presentation, bottom-two peek and Ready.
- `draw`: private draw, direct discard or confirmed replacement.
- `power-7`, `power-8`, `power-9`, `power-10`, `power-11`, `power-12`: all six power values and skip controls.
- `snap-own`, `snap-own-wrong`, `snap-opponent`, `snap-opponent-wrong`: all four snap outcomes, public throw, hidden penalties and stable holes.
- `transfer`: post-validation source selection or timeout example; resume nine saved seconds.
- `expanded`: eight slots, including stable holes; the hand scrolls without compacting positions.
- `pending`: simulated wallet confirmation/rejection, submission, confirmation and computation.
- `decryption`: recovery presentation, public disclosure and retry.
- `stale`: rejection without penalties, then refreshed target.
- `timeout`: elapsed transfer selection requiring an explicit resolution example.
- `cabo`: post-snap call/continue, caller exclusion, final turns, final snaps and reveal. The final snap supports a transfer continuation that resumes 32 saved seconds.
- `reveal`: partial chunk verification and remaining-result retry.
- `ties`: prepared scores −1, −1, 0, 5 and ranks 1, 1, 3, 4.

Each perspective receives a separately projected `GameView`. Hidden card objects have only `{ visibility: "hidden" }`; identity is absent from their DOM, labels and player-facing props. Fixture plaintext remains inspectable in application source/bundle. That is why mock privacy is **not encryption**.

## Structure

```text
src/
├── app/
│   ├── page.tsx, layout.tsx, globals.css, polish.css, not-found.tsx
│   ├── error.tsx, loading.tsx, icon.svg, fonts/
│   ├── play/page.tsx
│   ├── lobby/page.tsx
│   ├── preview/page.tsx
│   ├── how-to-play/page.tsx
│   └── live/page.tsx
├── components/
│   ├── game/
│   │   ├── playing-card.tsx, game-table.tsx, countdown.tsx
│   │   ├── practice-client.tsx
│   │   ├── preview-client.tsx, lobby-client.tsx, live-client.tsx
│   │   └── results.tsx, status-panel.tsx
│   ├── landing/card-scene.tsx, landing-motion.tsx
│   ├── layout/site-header.tsx, site-footer.tsx, wallet-control.tsx
│   └── ui/icon.tsx, modal.tsx, brand-mark.tsx
├── game/types.ts
├── game/practice/        # engine, bot policies, observations, timers and controller
├── game/adapters/preview.ts
└── lib/web3/
    ├── wallet.ts
    ├── config.ts
    ├── contracts.ts
    ├── lifecycle.ts
    ├── fhe.ts
    └── abi/cabo-game.json
tests/
├── setup.ts
├── page.test.tsx
├── cards.test.tsx
├── preview.test.tsx
├── timers.test.tsx
├── web3.test.ts
├── landing-motion.test.tsx
├── practice-engine.test.ts
└── practice-ui.test.tsx
```

`preview.ts` selects authored frames; it does not implement dealing, power/snap correctness, scoring, sampling, penalty allocation or general turn progression. Results are literal fixtures. Public topology/target snapshots persist between authored frames. UI eligibility and actor checks are presentation hints, never contract authorization.

## Reuse and dependencies

- Header/footer and the original emerald/navy/gold direction were evolved in the canonical app.
- EIP-6963 discovery, explicit connection and Sepolia verification were adapted from `backend/frontend/src/lib/web3/wallet.ts`. Token approval/acquisition helpers were not imported.
- The game ABI was copied verbatim from `backend/contracts/sdk/abi/cabo-game.json`; a test detects drift.
- The missing direct wallet dependency is now pinned as `ethers@6.17.0`. Its `ws` dependency is overridden to patched `8.23.0`; no force/legacy-peer flags were used. The final dependency audit must be rerun when versions change.
- Next 16.5.1, React 19.3.1, TypeScript 5.9.3, Tailwind 4.3.5 and existing ESLint/Vitest infrastructure are retained. TypeScript targets ES2022 for native bigint support.
- No additional UI, animation, font, icon or image package is needed. Cards, backs, textures and motion are local CSS/SVG. No remote asset requests are required.

Framework behavior was checked against the installed Next guides in `node_modules/next/dist/docs/app/getting-started/server-and-client-components.md` and `app/guides/testing/vitest.md`. The pinned jsdom version supports the current Node patch; the newer guide's suggested runtime does not justify an unrelated upgrade.

Wallet wrapping was checked against [official ethers BrowserProvider documentation](https://docs.ethers.org/v6/api/providers/#BrowserProvider). Public decryption semantics were checked against [official Zama public decryption documentation](https://docs.zama.org/protocol/solidity-guides/smart-contract/oracle): public access is permanent, and receiving Solidity must verify returned proofs with `FHE.checkSignatures`.

The backend lockfile selects FHE Solidity 0.11.1, Hardhat plugin 0.4.2 and Relayer SDK 0.4.1. The imported frontend separately declares Zama SDK/React SDK 3.9.2. Those different packages/version lines are not automatically interchangeable. They are **not installed or instantiated in the canonical frontend**. `fhe.ts` is an injected client port, not a claim that any specific SDK combination works live. Version-specific private signing/permit construction and public-decrypt calls remain B/A integration work after the live gates clear.

## Live boundary

Connecting a wallet is implemented and always initiated by the user. Discovery never requests accounts automatically. Account, chain or disconnect events invalidate the session; preview perspectives are independent of a connected wallet. No private plaintext is persisted, logged or written to browser storage.

For optional public reads, copy the placeholder-only `.env.example` to a local ignored environment file, supply an actual Sepolia RPC and game address, then restart Next. Public configuration is browser-visible; never include secrets. `/live` offers an explicit read button and labels configuration as **unverified**.

`readConfirmedGame` checks chain 11155111 and contract-code presence, anchors calls to a single mined block, and returns encrypted handles/topology plus public state. It includes lobby seats before `seatOrder` is populated. Events trigger a confirmed refresh; polling also covers source transitions without dedicated events. RPC/read failures never return mock data.

`lifecycle.ts` provides wallet/submitted/confirmed/rejected/error handling for future authorized calls. `encodeGameplayOperation` uses exact ABI names such as `snap`, `transferSnappedCard` and `resolveFinalRevealChunk`. It only encodes data; no signer submission is wired to it. No economic operation is included in the typed gameplay-operation union.

`fhe.ts` accepts a separately supplied real client. Private requests are scoped by chain/contract/game/viewer/request and filtered by permitted handles, with the relayer/on-chain ACL remaining authoritative. Public cleartext/proof output remains provisional until contract verification. There is no default decryption client, fake proof, private completion callback or local fallback into live state.

### Remaining backend gates

| Finding | Live impact |
| --- | --- |
| H1 mandatory funding/payouts | Free-to-play create/join/start cannot use the current contract. No bypass or economic UI is supplied. |
| H2 disclosure cancellation | Publicly decryptable data may remain in occupied cards. No cancellation/recovery transaction is exposed. |
| H3 repeated void reports | Game clocks can be stalled. No void-report action is exposed. |
| H4 capacity boundary | Large-hand penalties can fail at the uint8 slot limit. Preview expansion does not repair contract capacity. |
| Private timing/recovery | Contract private-view grace is absent; transfer-proof recovery is incomplete. Preview pauses are not live guarantees. |
| Deployment/SDK/HCU | No independently verified game deployment, live decryption, proof lifecycle or growth-cost result is claimed. |

Networked multiplayer play, live game writes, actual Zama decryption and the independent confidential-token balance/transfer feature remain unconnected. No contract was modified or deployed. The root gameplay rules remain unchanged; backend documents claiming a paid-game override are not adopted.

## Verification

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm audit
```

The production script uses Next's Webpack build. `npm start -- --hostname 127.0.0.1` serves the completed build; do not run dev and production servers on the same port simultaneously.

Tests cover public/private card rendering, absent hidden identities, stable slots/expanded hands, 2–4-player perspective layouts, action/selection/confirmation flows, six powers, snaps/transfers, saved-clock presentation, partial reveals, shared results, lobby interaction, configuration guards, ABI synchronization, wallet discovery, transaction receipt states and the injected decryption boundary. They test presentation, not a second rules engine or real FHE security.

Browser review uses actual Chrome desktop and a 390×844 responsive viewport. Extension-origin wallet warnings are separate from application output. Native dialog/focus behavior is browser behavior; jsdom uses a small dialog presentation shim for interaction tests. A unit-test pass alone does not establish real multiwallet or SDK operation.

Historical preview verification (2026-12-10, before bot practice): strict TypeScript, ESLint with zero warnings, all 51 Vitest tests and the Next.js Webpack production build passed. All 29 production HTTP smoke checks returned 200, covering the main routes, icon and every preview scenario. `npm audit` reported zero vulnerabilities after the pinned `ws` fix. Desktop and 390×844 mobile Chrome layouts were visually inspected. The browser had wallet-extension warnings and a DevTools CSP/eval issue; a pristine extension-free browser run has not been established. No application runtime error appeared in the inspected console messages. Live RPC, wallet signing and Zama services were not exercised. The temporary verification server was stopped after review.

Current bot-practice implementation and verification are documented in [PRACTICE.md](PRACTICE.md). Practice adds no dependencies and does not import the blockchain adapter. It shares card/table/results components with developer previews.

Practice verification (2026-12-11): strict TypeScript and ESLint passed; all 117 tests passed, including 180 randomized bot-only matches and complete human-interface matches against 1, 2 and 3 bots. Practice-specific UI tests execute every power and snap outcome through the real engine, plus transfer countdown/resume and selection cancellation. Desktop Chrome gameplay and a 1366×768 responsive viewport were inspected; a clean incognito console showed only development information. Current mobile CSS has not yet received a complete uninterrupted browser review. See [PRACTICE.md](PRACTICE.md) for mode conventions and remaining limitations.

Visual polish verification: TypeScript, ESLint, all 121 tests and the production build pass. The original engine, bot policies, Web3 boundary and existing tests are unchanged in this presentation pass. Four motion tests cover progressive enhancement, keyboard visibility, reduced-motion preferences and animation cleanup. Desktop and 390×844 mobile landing content and practice setup were inspected; this pass does not claim a new complete mobile match review. See [DESIGN.md](DESIGN.md) for assets, motion and performance decisions. No dependencies were added.

## Cinematic landing — 2026-12-11

The home route is now **The Emerald Chamber**, a persistent Three.js scene with a reversible seven-chapter camera journey. The tower, open window, library chamber, circular table and four card props share one coordinate system. Play still opens the unchanged local engine at `/play`; no on-chain functionality is implied. See [CINEMATIC.md](CINEMATIC.md) for the world/camera/material ledgers, generated asset prompts, QA evidence and limitations.

Added pinned `three@0.187.0`, `@types/three@0.187.0` and QA-only `playwright@1.66.0`. Existing local fonts are retained. Reference extraction uses the existing Next/Sharp dependency. No source models or runtime collages are loaded.

```sh
node scripts/process-cinematic-references.mjs
npm run build
npm start -- --hostname 127.0.0.1 --port 3005
# In another terminal, using the installed Google Chrome:
CABO_QA_URL=http://127.0.0.1:3005 node scripts/qa-cinematic.mjs
```

Application checks pass: typecheck, zero-warning lint, all 124 tests and production build. Final rendered QA results are recorded in [CINEMATIC.md](CINEMATIC.md); this section does not replace the historical practice or visual-polish verification above. No commit, push, deployment or blockchain transaction.

## Full-site quality refinement —2026-12-11

The current [refinement report](REFINEMENT.md) supersedes earlier visual QA counts and limits. It records regenerated material/vegetation assets, continuous terrain, bound library props, curved glass, physical card clearance, restored loading frames and one shared design/card system across all routes. The gameplay engine and backend are preserved. Current checks: 126 tests, typecheck, zero-warning lint and production build. Production Chrome evidence includes four viewport sizes, 100 world positions, every application route, desktop/mobile complete local matches and tight-layout interaction checks. [Evidence index](references/refinement/INDEX.md).
