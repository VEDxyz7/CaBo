# Frontend–backend integration — 2026-12-14

> **Historical first integration report.** PR #4 and PR #5 have since been merged by the user. The interactive frontend follow-up is documented in [MULTIPLAYER.md](MULTIPLAYER.md); the latest user-authorized valueless mock-token demo passes its deployment checks. Counts, disconnected controls and Git/PR status below describe the earlier 184-test pass, not current capabilities.

## Scope and PR status

Applicable resources from [PR #4](https://github.com/VEDxyz7/CaBo/pull/4), head `96b376c` (`backend-work` → `main`), were imported into the existing `frontend` working tree **before dependency installation**. Git HEAD remains `b1711ff`; no commit, GitHub merge, push or deployment was made. The upstream PR remains open as reviewed.

Imported: live/token/Zama adapters, card mapping, SDK 0.4.1 and incoming lockfile, both WASM files, E2E harness and mocked tests, deployment JSON and relevant integration documentation. Incoming Solidity edits, backend scripts/tests/package changes and deletion of `backend/frontend/` were not applied. No existing backend, contract, ABI, practice-engine, landing-page, visual asset or untracked reference/prompt file was edited.

## Actual supported functionality

`/live` uses `createLiveReadAdapter` in the incoming `live.ts` module. Its capability set exposes only `gameAddress` and `readGameState`; it accepts a provider rather than a signer and returns no transaction functions. The existing single-block reader is reused and extended rather than creating another incompatible game representation.

- Public reads use a connected ethers wallet provider, or an optional public Sepolia HTTP RPC. Chain 11155111 and contract code are checked.
- Every snapshot's state, seats, hands, deadlines, pending request, reveal progress, final results and public cards are read at one block tag. Events and 12-second polling resynchronize without speculative outcomes. Read failures retain an explicitly stale public snapshot, clear private faces and expose retry/reconnect guidance.
- Existing game-table, playing-card, player-seat, countdown, status-panel and results components render actual 2–4-player topology. Spectators are not labelled as a player. Lobby create/join/start remain disabled; `/lobby` stays an explicitly labelled developer preview and links to live inspection.
- `GameView.mode` includes `live`; optional non-economic metadata includes preset, capacity, creator, block/time/deadlines, pending resolution, transaction progress and spectator status. Existing `ResultView` score/rank/winner fields receive finalized chain results; sparse seat IDs, signed scores and shared ranks are handled. No payout fields enter player-facing results.
- The incoming Zama client is connected for explicit **initial bottom-two private viewing only**. It requests only the connected seat's occupied slots 2/3 during `INITIAL_PEEK`; the relayer's ACL remains authoritative. Top cards, unknown penalty/transfer cards and other players' identities remain hidden. This read-only client cannot grant new peek permissions or display a private draw.
- Private-view progress reports SDK/WASM initialization, wallet signature wait, authorized private decryption, completion and safe failure. Duplicate requests are disabled. A late result is discarded after an account, game, phase, handle or session change; the phase/handles are checked again against chain state after decryption. Plaintext is not persisted or logged.
- Public game ID survives refresh through the URL and local storage. Only wallet-provider preference is remembered. Previously authorized wallets reconnect via `eth_accounts`; account, chain and disconnect events invalidate the session. `wallet.ts` itself is unchanged. No Wagmi/RainbowKit is installed.
- Local practice remains independent and wallet-free; its engine, bots, difficulty, player selection, powers, snaps/transfers, timers and scoring were preserved.

## Mandatory funding blocks gameplay

Public deployment reads confirmed chain 11155111, deployed game bytecode, `minStake() = 1000000`, `maxStake() = 1000000000`, and Demo durations `[30,90,45,30,30,90]`. These match the imported deployment JSON. Contract guards inspected in the incoming source enforce positive stake at creation, pull stake at join and require confirmed funding before start.

Consequently there is no supported free-to-play game write path on this deployment. The application does **not** expose acquisition/wrapping, game operator approval, staking/funding, pot/payout fields, payout/refund claims, create/join/start, gameplay moves, timeout/recovery, or final-reveal resolution transactions. No transactions were sent, including on Sepolia. The existing `executeWithAutoResolve`, explicit gas minima, timeout router and final chunk resolver are preserved in the incoming backend toolkit and tested offline; they are deliberately not connected to funded-game controls. Their presence does not mean live games are playable here.

The `live:e2e` CLI refuses its original economic flow before accessing wallet keys. It supports only `--read-only` with `SEPOLIA_RPC_URL` and `LIVE_GAME_ID`. The legacy full-flow exported driver is retained only for the teammate's offline mocked regression test; it must not be used against a network under this scope.

All deployment addresses are read from `backend/deployments/sepolia.json`; no addresses are hardcoded in components/adapters. The JSON supplies no underlying-token/registry addresses, so their old script defaults were removed rather than inferred. No standalone token UI was added.

## Clocks and final reveal

The phase mapping is initial peek 30, combined draw/action/power 90, normal snap 45, CABO decision 30, snap-transfer selection 30, final snap 90 seconds for preset 2. Actual durations come from `getDurations`, never a locally selected preset budget.

Countdowns interpolate from the confirmed block timestamp and absolute on-chain deadline using monotonic elapsed time. Pending FHE phases show a paused gameplay clock; refresh restores the actual remaining time. Stale/offline snapshots or lack of a fresh block beyond 36 seconds show the clock as unavailable. Local expiry never advances the phase or submits a transaction.

Timeout/recovery deadlines and pending request IDs remain in the live model. The incoming `submitExpiredTimeout` also routes to abandonment/refund-related state; it is not a safe free-to-play bypass. No client automatically submits it, so there are no competing/duplicate timeout submissions from this application.

Final progress reads the contract's chunk counts (no assumption of one chunk or two players). Scores/cards are fetched only after finalized `FINISHED` state; results are never displayed prematurely. No final card value or score is calculated from relayer output or the practice engine.

## Verification

| Check | Actual result |
| --- | --- |
| Strict incoming lockfile install | `npm ci --engine-strict --strict-peer-deps` passed; SDK remains exactly 0.4.1 |
| TypeScript | `npm run typecheck` passed |
| ESLint | `npm run lint` passed with zero warnings |
| Frontend tests | 184 tests across 18 files passed, including existing practice tests and incoming offline adapter/token/FHE tests |
| Integration tests | Single-block reads, 2/3/4-player rendering, all Demo clock mappings, pending recovery metadata, partial/final reveals, negative/shared ranks, authorized view filtering, changed instances, delayed/failed decryptions, duplicate prevention, disconnect/offline/RPC recovery and wallet restoration/events |
| Card encoding | All 52 identities and score values verified; both existing face and body SVG files exist for every ID (104 asset paths) |
| Production build | Next.js 16.5.1 Webpack build passed; all existing routes retained |
| Dependency audit | `npm audit` reported zero vulnerabilities |
| Sepolia public smoke | Game 1: preset 2, 2 players, finished, 1/1 verified reveal chunks, seat 0 score 29/rank 2 and seat 1 score 26/rank 1; zero transactions |
| Next WASM serving | Both endpoints returned HTTP 200 with `application/wasm`; served bytes match incoming SDK files byte-for-byte (SHA-256 checked) |
| Real SDK browser check | Pinned SDK browser bundle initialized both WASMs, created a real Sepolia-configured SDK instance and generated an ephemeral decryption keypair in Chrome; no key material displayed, signatures requested or transactions sent |
| Isolation headers | Real SDK initialization succeeded with `crossOriginIsolated: false`; COOP/COEP were not added |
| Browser review | Production Chrome: actual game 1 cards/results, refresh restoration, desktop and 390×844 live rendering; four-player practice initial peek/Ready, bots and private draw at 390×844 |
| Preservation | Git diff confirms no tracked backend/Solidity, ABI, landing, visual-asset or practice-engine changes; prior untracked references/images/prompts remain |

Public smoke example observed at Sepolia block 12330862; subsequent Chrome polling rendered later confirmed blocks. These are public-read checks, not a new multiwallet gameplay test or proof of all contract security properties.

## Compatibility fixes and remaining limits

- Explicit `turbopack.root` and `outputFileTracingRoot` point to the repository, allowing the deployment JSON import and removing Next's multiple-lockfile warning. Backend lockfiles are retained.
- RPC and private errors are sanitized; they never display raw provider/relayer error objects or confidential data. React Strict Mode creates/disposes the read provider through an effect rather than reusing a destroyed provider.
- Result rendering now locates players by seat ID, rather than assuming dense array indexes. Public spectators have no false "you" indicator.
- The incoming auto-resolver emits `confirming` after its action helper has already awaited the receipt. This legacy callback is not used as a live transaction-wait indicator here; future write integration must use actual `onTransactionState` events for that interval. No transaction progress is fabricated for read-only operations.
- The pinned SDK's self-referencing worker helpers produce a **Webpack circular worker-chunk warning** (`403`/`784` in this build). Compilation succeeds. No dependency code or worker configuration was patched; single-threaded WASM initialization without isolation headers was verified. This is a retained compatibility warning, not a failed build.
- npm marks SDK 0.4.1 and existing ESLint 9 deprecated. The explicitly requested SDK version and the existing dependency pins were preserved; no unrelated upgrades were made.
- Chrome's existing wallet extension emitted content-script warnings; global cinematic resource preloads also emitted unused-preload warnings on non-landing routes. No landing/preload redesign was performed. The inspected console had no application JavaScript exception, but this was not a pristine extension-free browser run.
- Browser SDK validation used the installed SDK's browser bundle and matching public WASM bytes in a temporary local diagnostic page. The application web-module import compiles in production and private-view integration is covered by mocks. No real account signature/private decryption or multiwallet live gameplay was exercised.
- Wallet/account/network-change and live 3/4-player asynchronous states were verified with mocks; real signed operations and transaction races were not tested, because this task prohibits network transactions and the deployed game is funded.
- H2 cancellation disclosure, H3 repeated void-report liveness, H4 capacity, private-view timing and large-hand costs remain backend review concerns. Incoming end-to-end reports do not independently resolve them. The preserved local Solidity predates incoming Demo support; deployed Demo values were independently read from the actual contract.

A free-to-play contract deployment, reviewed permissions/recovery/security behavior and explicit authorization for network tests are needed before enabling gameplay. This integration does not silently amend game rules or repair backend contract behavior in React.

## Local commands

```sh
cd /Users/vedparikh/Desktop/CaBo/frontend
npm ci --engine-strict --strict-peer-deps
npm run dev -- --hostname 127.0.0.1
```

Practice: `http://127.0.0.1:3000/play`. For public live reads without a wallet, start instead with:

```sh
NEXT_PUBLIC_SEPOLIA_RPC_URL=https://ethereum-sepolia-rpc.publicnode.com npm run dev -- --hostname 127.0.0.1
```

Live inspection: `http://127.0.0.1:3000/live?game=1`. Addresses require no environment variables.

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm start -- --hostname 127.0.0.1
SEPOLIA_RPC_URL=https://ethereum-sepolia-rpc.publicnode.com LIVE_GAME_ID=1 npm run live:e2e -- --read-only
```

A public RPC URL is browser-visible and may have rate limits; use a suitable public endpoint without embedding private credentials. Configure `NEXT_PUBLIC_SEPOLIA_RPC_URL` before a production build if that build should support wallet-free reads. Practice needs no RPC configuration.

## File inventory

Added incoming resources:

- `backend/deployments/sepolia.json`
- `docs/INTEGRATION_NOTES.md`
- `frontend/LIVE_INTEGRATION.md`
- `frontend/public/{tfhe_bg.wasm,kms_lib_bg.wasm}`
- `frontend/scripts/{live-e2e.ts,run-live-e2e.mjs}`
- `frontend/src/game/{cards.ts,adapters/live.ts}`
- `frontend/src/lib/web3/{token.ts,zama.ts}`
- `frontend/tests/{cards-mapping,live-adapter,live-e2e,token,zama}.test.ts`

Added integration-specific files:

- `frontend/INTEGRATION_STATUS.md`
- `frontend/src/game/adapters/live-view.ts`
- `frontend/src/components/game/live-clock.tsx`
- `frontend/tests/live-read.test.ts`
- `frontend/tests/live-view.test.tsx`
- `frontend/tests/live-ui.test.tsx`
- `frontend/tests/wallet-session.test.tsx`

Modified:

- Root `AGENTS.md`, `README.md`; the six existing canonical `docs/*.md` rules/architecture/security/interface/decisions/plan documents
- `frontend/{.env.example,README.md,next.config.ts,package.json,package-lock.json}`
- `frontend/src/game/types.ts`
- `frontend/src/lib/web3/{config.ts,contracts.ts}`
- `frontend/src/components/layout/wallet-control.tsx`
- `frontend/src/components/game/{live-client,lobby-client,game-table,results,status-panel}.tsx`
- `frontend/tests/{page.test.tsx,web3.test.ts}`

Working tree is intentionally uncommitted on `frontend`. Existing `PHOTO-2026-12-11-08-33-12.jpg`, `code.md`, `prompt.md`, `skill.md`, `frontend/.taste-skill/` and `frontend/references/` remain untracked and preserved.
