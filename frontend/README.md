# CABO frontend

The canonical Next.js application shares its cards, table, selections, clocks and results across live Sepolia games, local practice and developer previews. [Project overview](../README.md) · [adapter interface](LIVE_INTEGRATION.md) · [practice behavior](PRACTICE.md) · [asset credits](ASSETS.md).

## Setup

Node 24.12+ in the 24.x line, npm 11+:

```sh
cd frontend
npm ci --engine-strict --strict-peer-deps
npm run dev
```

Open http://localhost:3000. If occupied, use `npm run dev -- --port 3001`. Root `backend/` must be present: configuration imports `../backend/deployments/sepolia.json`. No database or separate application server is required.

| Route | Purpose |
| --- | --- |
| `/` | Cinematic Three.js landing with static/reduced-motion fallback |
| `/play` | Independent local practice with 1–3 bots, difficulty and clock options |
| `/lobby` | Connected multiplayer; prepared preview when no wallet is connected |
| `/live?game=ID` | Verified connected multiplayer or public inspection |
| `/preview` | Prepared developer scenarios; never blockchain outcomes |
| `/how-to-play` | Player-facing rules and Demo clock explanation |

Wallet integration uses EIP-6963 discovery and ethers, without Wagmi/RainbowKit. Reconnection uses already-authorized accounts; account/network/disconnect events dispose the session and private display. Private values are neither persisted nor logged. Public game IDs, wallet-provider preference and wallet/chain-scoped pending transaction hashes support recovery.

For wallet-free public reads, set `NEXT_PUBLIC_SEPOLIA_RPC_URL` to a public HTTP(S) endpoint, for example `https://sepolia.drpc.org`. It is browser-visible. `.env.example` contains no credentials. Wallets need Sepolia test ETH for gas; practice and public reads send no transactions.

## Manual multiplayer test

Use 2–4 separate profiles/wallets on Sepolia. No keys or recovery phrases are entered into the website or scripts.

1. Connect at `/lobby`. Get 5 freely issued demo cUSDT: confirm mint, exact underlying approval and wrap. A pre-existing allowance adds a reset transaction. Optionally request your own confidential balance through a scoped signature.
2. Authorize the configured demo game for one hour. The permission expires and is not amount-limited; the UI requests it separately.
3. The creator chooses 2/3/4 seats and creates a lobby, then joins it. Creation does not automatically seat the creator. Every seat uses 1 mock cUSDT. Join follows the stored funding-validity handle through public decryption and `confirmFunding`; confirm its follow-up wallet prompt.
4. Share the numeric game ID or `/live?game=ID` URL. Other wallets join and confirm funding. Verify identical seats/status across profiles. Pending proofs can be resumed; rejected funding requires leaving, getting tokens and rejoining.
5. Start as creator once at least two occupied seats are funded. Confirm per-seat dealing and starter proof prompts. Each player explicitly requests the authorized initial bottom-two view, then chooses Ready to hide it.
6. Draw, request the authorized private draw, discard or replace an occupied slot. Exercise 7/8 and 9/10 peeks, Jack blind swaps and Queen peek/swap/keep. Verify recipients of blind transfers get no blanket view.
7. Test correct/wrong own/opponent snaps, current discard-version races, unseen penalties and the separate transfer selection. Allow action/transfer deadlines to expire and verify timeout prompts, rejection and retry.
8. Refresh during FHE and resume pending proofs. Refresh after broadcast and recover the original receipt. Test wallet/account/network changes and temporary RPC loss. Original actions must never replay automatically.
9. Call CABO in the post-snap decision stage. Finish every remaining final turn and final snaps. Verify every reveal chunk before scores, including four-player games and shared winners.
10. Each winning wallet chooses **Claim demo tokens** and confirms the transaction. The panel lists contract-provided allocations and claim states; **Mock-token payouts complete** appears only after every winner’s mined claim event. Private balances need a separate authorized request. Return to the lobby and repeat for each player count.

These are valueless test tokens. There is no purchase, redemption, bridge, cash-out or mainnet flow. The frontend does not initiate abandonment; existing abandoned games can expose the contract’s mock refund method.

## State, privacy and recovery

`src/game/live/session.ts` coordinates transport rather than implementing rules. Confirmed snapshots supply cards, phases, scores and allocations. Actions use `live.ts`, preserve explicit gas limits and recheck deployment compatibility before every follow-up transaction. One operation runs per session. Current phase/actor/slot/instance/discard-version checks prevent stale UI submissions; Solidity is final authority.

Progress comes from actual wallet, submission, receipt, decryption and resolver callbacks, without synthetic percentages. Public proofs continue through `executeWithAutoResolve`; final reveal processes every required chunk. A submitted hash is recovered rather than resent. If an RPC fails before returning a hash, inspect wallet activity and synchronize before deliberately retrying.

Event reconstruction binds grants to game, viewer, encrypted handle and instance. Initial faces display only before Ready in initial peek; power faces are scoped to their current context; a private draw is fetched only for the active viewer. Ownership does not grant decryption. Hide/phase changes/disposal clear displayed plaintext, without claiming to revoke historical ACLs or erase memory.

The log reader handles provider range limits without skipping blocks, replaces recent blocks for reorg handling and isolates concurrent games. Lobby funding uses getters without unnecessary history scans. Pruned history fails closed rather than inventing permissions or unpaid claims.

Live countdowns derive from mined block timestamps and on-chain deadlines. Local interpolation only smooths rendering. Eligible timeouts recheck chain state and request a wallet transaction. Only one automatic attempt is made per game/phase/deadline/request identity; manual retry remains available. Separate clients can race and stale transactions can revert and cost test gas.

## Verification and build

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm start
SEPOLIA_RPC_URL=https://sepolia.drpc.org LIVE_GAME_ID=1 npm run live:e2e -- --read-only
```

The E2E CLI is public-read-only and never accesses wallet keys. Its retained full-flow driver is exercised by offline fixtures. Automated multiplayer coverage uses literal confirmed snapshots/receipts, not a second live rules engine or proof of real FHE security. The suite contains 255 cases, including 180 seeded practice matches within its practice regression cases.

Actual recorded evidence: Sepolia game 1 finalized at the configured deployment and its 2-mock-cUSDT claim has receipt status 1 at block 12321083. On 2026-12-15 the public reader and connected native Chrome UI reconstructed **Mock-token payouts complete**. No new signed multiwallet match, private recipient-balance check or network transaction was performed by the integration agent. See [the root README](../README.md#sepolia-deployment) for the transaction link.

Production uses Next.js Webpack. Repository roots are explicit so backend and frontend lockfiles can coexist. SDK 0.4.1 initializes with the two versioned public WASM files; single-threaded execution does not require COOP/COEP headers. A known SDK worker circular-chunk warning remains. Hosting must include the traced backend deployment configuration and both WASM resources. No deployment is performed by these checks.

## Source map and optional visual checks

- `src/game/practice/`: local rules authority, projections, bots and browser driver.
- `src/game/adapters/`: live transport, permission/event reconstruction and action eligibility; preview snapshots remain separate.
- `src/lib/web3/`: deployment policy, ethers wallet, contracts, token, FHE and SDK boundaries.
- `src/components/`: shared table/cards/results, live/practice clients and cinematic scene.
- `tests/`: Vitest/jsdom unit, state-projection, controller and regression tests.
- `public/`: current card art, environment/material assets and WASM; source font notices remain beside fonts.

Retained visual tools are optional and use the pinned Playwright dependency, locally installed Chrome and a running app. From `frontend/`, set `CABO_QA_URL=http://localhost:3000` when running `scripts/qa-cinematic.mjs`, `qa-scroll-input.mjs` or `qa-final-art.mjs`; outputs go to ignored `references/`. `record-cinematic.mjs` also needs ffmpeg. `capture-cinematic-posters.mjs` writes shipped poster files and is not part of the normal build or cleanup verification. Checked-in optimized assets make a normal build independent of those tools or image-generation services.
