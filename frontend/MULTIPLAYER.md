# Interactive Sepolia multiplayer

The user explicitly authorized live gameplay with **freely minted, valueless mock cUSDT** and Sepolia test ETH for gas. This supersedes the earlier non-wagering-only frontend restriction. The configured deployment passes public compatibility checks; a replacement contract is unnecessary for this simulation. No real-money purchases, redemption, bridges, cash-out or mainnet flow is included.

PR #4, #5 and #6 are merged in the local repository. Branch `frontend`, HEAD `211d82c`; this integration remains uncommitted. No commit, push, merge, hosting, deployment or blockchain transaction was performed by the agent.

## Why live mode was read-only

The previous frontend scope prohibited all game-linked token operations. Its default write guard, read-only capability set, empty live action projection and preview-only lobby deliberately disconnected create/join/start and gameplay. The earlier integration also lacked authorized draw/power projection, FHE continuation, timeout submission and final reveal controls.

The actual contract requires `minStake() = 1000000` base units, `maxStake() = 1000000000`, token operator permission and confirmed seat funding before start. Its constructor rejects zero minimum stake; editing a frontend flag or passing zero cannot bypass this requirement. The authorized demo now uses exactly **1 mock cUSDT per seat** through the real interfaces.

## Connected existing screens and adapters

Connected `/lobby` and `/live` use the existing premium header/footer, lobby/table/seat styles, card artwork, table, countdown, selection/confirmation dialogs and finalized results. Without a wallet, local practice and developer previews remain available. Public inspection is retained when connected compatibility checks fail. No cinematic, CSS, typography, Three.js, card-art, practice-engine or bot changes were made; user-facing lobby/rules descriptions were corrected.

| UI operation | Existing implementation |
| --- | --- |
| Get 5 demo cUSDT | `acquireMockTokens`: mock-underlying mint, allowance reset if needed, exact approval, wrap |
| Authorize demo game for one hour | `grantGameOperatorApproval`, capped at 3600 seconds |
| View own confidential balance | `readConfidentialTokenBalance`, owner-scoped SDK signature/decryption; zero handles need no decrypt |
| Create 2/3/4-seat Demo lobby | `createGame(1000000n, maxPlayers, 2)` |
| Join and prove seat funding | `joinGame`, public exact-funding proof, `confirmFunding` |
| Recover another pending funding proof | `readSeatFundingStatus`, `confirmFunding`; contract remains final authority |
| Leave lobby / abandoned refund | `leaveLobby` / `claimRefund`, returning only mock tokens |
| Start | `startGame`; every occupied seat must have confirmed funding |
| Deal / select random starter | Per-seat `dealBatch`, `executeWithAutoResolve`, starter proof resolution |
| Initial view / Ready | Viewer-scoped private SDK decryption, `markReady` |
| Draw / discard / replace | `drawCard`, `discardCard`, `replaceCard`, automatic proof continuation |
| 7/8 / 9/10 | `peekOwnCard` / `peekOpponentCard` |
| Jack / Queen | `blindSwap`, `queenPeek`, `queenSwap`, `skipPower` |
| Own/opponent snap | `snapOwnCard` / `snapOpponentCard`, exact slot/instance/discard version |
| Post-validation transfer | `transferSnappedCard`; actor recovered from actual events |
| CABO / continue | `callCabo`, `endTurn` |
| Expired phase / recovery | `submitExpiredTimeout`, abandonment disabled, actual deadlines rechecked |
| Refresh recovery | Original receipt recovery; `resumePending` for real pending proofs without resending the move |
| Final reveal | `resolveAllFinalRevealChunks`, confirmed progress after each chunk |
| Results / allocation | Final on-chain scores/ranks/cards; winning connected seat can `claimPayout` for mock tokens once |
| Return to lobby | Clear selected game and navigate to the existing lobby |

## Deployment checks and configuration

Game/wrapper addresses come from `backend/deployments/sepolia.json`. The verified underlying and registry addresses, runtime hashes and fixed demo amounts are in `src/lib/web3/multiplayer-policy.json`, taken from the backend source and checked against public chain reads. Components/adapters contain no deployment addresses. ABI, Solidity and deployment JSON are unchanged.

Before the first operation **and every follow-up transaction**, verify Sepolia chain ID, deployed game code/hash, game-to-wrapper association, registry registration/validity, mock token name/symbol, six decimals, 1:1 wrapping rate, dependency runtime hashes and min/max stake bounds. Any mismatch disables writes. Chain ID is also supplied on transaction requests, preventing a network-switch race from signing a mainnet request. No URL, local-storage or environment flag bypasses the gate; test injection is offline-only.

The token proxy runtime checks identify the configured proxy code; these are compatibility checks, not a security audit or assurance against future proxy implementation changes. Existing backend disclosure-cancellation, repeated-pause and hand-capacity findings remain. Their recovery/void-report calls are not exposed.

All game transactions retain `live.ts` explicit gas limits, including PR #6's **9,000,000 final-snap timeout floor**. Token helpers retain explicit buffered gas. Sepolia test ETH is required for every confirmed transaction, even though mock tokens are valueless.

## Progress, interruption and synchronization

`MultiplayerSession` is a wallet-scoped transport/controller, not another game engine. It computes no cards, scores, powers, snap outcome or phase transition. All displayed outcomes come from confirmed snapshots; offline tests use prepared snapshots and receipt sequences.

Actual transaction callbacks drive wallet confirmation, submission, receipt wait and synchronization. Auto-resolver callbacks drive public-decryption and follow-up-resolution stages; the old late `confirming` callback is not presented as a receipt wait. Private SDK callbacks report signing and private decryption. No artificial percentages are used.

One operation is allowed per session at a time. Before a move, the controller reloads the game, validates actor/phase/deadline and exact selected instances, and rejects a changed snap version. A changed table invalidates open selections and confirmation buttons. Contract authorization remains final.

A submitted transaction hash and public game ID are journaled under chain/contract/account scope. Refresh offers **Recover submitted transaction**, waits for its original receipt and never resends it. A recovered create receipt can recover the actual `GameCreated` ID. Pending on-chain FHE phases expose **Resume FHE resolution**. Private values, handles-to-plaintext maps, keys and proofs are never persisted or logged.

Wallet/account/network changes dispose the session and invalidate further follow-up submissions and private display. Offline/RPC failures mark the snapshot stale, hide private cards and require confirmed synchronization. If a wallet/RPC failure occurs before returning any hash, the frontend cannot prove whether the wallet broadcast a transaction: inspect wallet activity and synchronize before manually retrying. No automatic retry of an original move occurs.

## Private card permissions

The reader uses the actual `getDrawnCard` getter with the connected viewer as `from`, pinned to the same mined block. It requests this only for the active seated viewer in `AWAITING_DECISION`.

For refresh/reconnect, the context reader incrementally scans real `ViewAuthorized`, `CardDrawn`, `CardResampled`, `DiscardPublished`, `PowerResolved` and snap-transfer events from the configured deployment block. Requests and projection bind encrypted handle **and** card instance **and** viewer. Ownership never grants a view; penalties and blind transfers do not get new access.

Historical ACL grants are distinguished from currently displayable faces. Initial faces are displayable only in the initial peek before the viewer marks Ready; current-turn power faces require their corresponding view events; the current draw requires its authorized getter. Unrelated historical initial/power faces do not reappear in later phases. Ready, turn/phase changes, Hide, stale synchronization and session disposal clear private display state. Existing permissions and human knowledge may persist; no erasure is claimed.

Queen continuation and the transfer actor are recovered from actual events because the unchanged ABI has no dedicated getters for these fields. RPC log access is therefore a compatibility requirement. Missing/failed context reads fail closed rather than guessing private permission or a transfer actor.

## Clocks, timeouts and concurrent clients

Live clocks retain the existing block-timestamp/deadline implementation. Demo durations are read from `getDurations`: 30/90/45/30/30/90 seconds. Local interpolation is rendering only and never authorizes a timeout.

With **Automatically request eligible expired-phase resolution** selected, fresh confirmed expired phases call `submitExpiredTimeout`. This can prompt the wallet and costs Sepolia ETH. It runs only on an enabled compatible deployment, with no pending operation/receipt or stale snapshot. The adapter re-reads the latest block/phase/deadline before dispatching. Abandonment is disabled in this frontend path.

Only one automatic attempt is made per exact game/phase/deadline/request identity, so a declined wallet request cannot cause repeated prompts. Manual timeout/resume buttons remain available after synchronization. Concurrent clients may still race on-chain: stale transactions can revert and consume gas; confirmed state is refreshed, never replaced by an optimistic success or penalty. There is no cross-wallet distributed lock.

After public proof processing, pending request ID/kind are rechecked before resolving. Final reveals skip verified chunks, tolerate a chunk already verified by another client, and refresh progress after each receipt. Final-snap timeout automatically continues through reveal chunks; reconnect can explicitly resume remaining chunks. Final results are shown only after finalized `FINISHED` state.

## Verification and limits

- **240 tests across 23 files pass**, including all original 184 cases. TypeScript, zero-warning ESLint, `git diff --check` and the Next.js Webpack production build pass. One original wallet test now awaits listener registration, retaining its assertions; obsolete blocked-route/error text expectations were updated.
- Prepared RPC receipts exercise 2/3/4-player create/join/start/deal, all powers/Queen continuation, draws/replacements/discards, own/opponent snaps, penalties/transfers, CABO, final timeouts/chunks and signed/shared rankings. They are literal snapshots, not a second live rules engine.
- Additional tests cover mock-token mint/approve/wrap and actual lifecycle callbacks, Sepolia chain binding, one-hour operator limits, own balance decryption/zero handles, funding rejection/recovery, exit/refund/claim, changed deployment checks, wallet rejection, duplicate prevention, relayer failure, refresh receipt recovery and concurrent resolution. Screen tests cover funding setup confirmations/private balance and removing a confirmed winner claim.
- Production HTTP checks returned 200 for `/`, `/play`, `/lobby`, `/live`, `/how-to-play` and `/preview`. Both served WASM files successfully compiled with `WebAssembly.compile` (4,746,902 and 648,861 bytes).
- All 52 card mappings remain covered. SDK **0.4.1**, WASM bytes, wallet architecture and dependencies are unchanged. The build retains the existing SDK worker circular-chunk warning (403/784).
- **Actual public Sepolia verification:** compatibility enabled at block **12335852**, mock-token mode, stake `1000000`. Public game 1 smoke at block **12335851** returned `FINISHED`, Demo preset, 2 players, 1/1 verified reveal chunks, scores 29/26 and ranks 2/1. **Zero transactions were sent.**
- Native Chrome production inspection connected MetaMask on Sepolia, passed the actual deployment gate, displayed the 1-mock-token seat requirement and enabled setup/create controls. No token permission or transaction was signed.
- Actual signed mint/wrap, operator approval, game funding, multiwallet gameplay, private card/balance decryption and concurrent timeout transactions have not been exercised by the agent. Mocked tests and public reads do not establish successful real multiplayer/FHE execution.
- Publicnode previously returned inconsistent block-tagged reads. Use an RPC with consistent mined-block reads and historical logs; `https://sepolia.drpc.org` passed the public checks here.

## Run locally

Node 24.12+ in the 24.x line and npm 11+:

```sh
cd /Users/vedparikh/Desktop/CaBo/frontend
npm ci --engine-strict --strict-peer-deps
npm run dev -- --hostname 127.0.0.1
```

Open `http://127.0.0.1:3000/play` for independent practice or `/lobby` for connected multiplayer. If port 3000 is already occupied, append `--port 3001`. Optional wallet-free public reads require a public, browser-visible RPC:

```sh
NEXT_PUBLIC_SEPOLIA_RPC_URL=https://sepolia.drpc.org npm run dev -- --hostname 127.0.0.1
```

Checks and public smoke:

```sh
npm test
npm run typecheck
npm run lint
npm run build
npm start -- --hostname 127.0.0.1
SEPOLIA_RPC_URL=https://sepolia.drpc.org LIVE_GAME_ID=1 npm run live:e2e -- --read-only
```

The CLI remains read-only and never accesses wallet keys. Use the wallet UI for signed manual matches. Automated tests submit no network transactions.

## Manual multiplayer testing

1. Use **2–4 separate browser profiles/wallets on Sepolia**, each with test ETH for gas. Open `/lobby` and connect MetaMask. Never enter keys or recovery phrases into the site or scripts.
2. On each wallet, choose **Get 5 demo cUSDT**, confirm the explanatory dialog, then approve each mint/underlying-approval/wrap transaction in the wallet. An existing nonzero allowance adds a reset transaction. These tokens are freely issued and have no real-money value. Use **View private demo balance** only when you want to sign the owner-scoped balance request.
3. Choose **Authorize demo game · 1 hour** and confirm the explicit mock-token permission. Renew it before joining if it expires.
4. The creator selects 2/3/4 seats and creates the lobby. Creation does not seat the creator: they must also choose **Join game**. The fixed seat amount is 1 mock cUSDT. The join operation follows funding through public decryption and `confirmFunding`; confirm its second wallet prompt.
5. Share the numeric game ID or `/live?game=ID` URL. Other wallets open it and join. Verify identical seat/funding status on every screen. If interrupted, synchronize and choose **Confirm pending test-token funding**. Rejected funding requires leaving, acquiring tokens and rejoining; do not repeatedly join an occupied seat.
6. Once at least two occupied seats are funded, the creator starts. Check per-seat dealing, FHE/proof continuation and starter selection wallet prompts. No initial private values should appear automatically.
7. Each seated player requests **View authorized cards privately**, signs the scoped request and sees only their initial bottom two. Choose **Ready · hide my cards**; other profiles remain hidden.
8. The active player draws, confirms the transaction/proof continuation and privately requests the authorized draw. Discard or select an occupied own slot for replacement. Check turn/phase updates in every profile.
9. Exercise 7/8 own peeks, 9/10 opponent peeks, Jack blind swap and Queen pair peek/swap/keep. Only the authorized viewer may see private faces; blind swaps and penalties grant no blanket access.
10. Exercise correct/wrong own/opponent snaps, discard-version races, unseen penalties and the separate transfer source choice. Let action/transfer deadlines expire; check actual block-based timeout prompts, rejection without repeated prompts and manual retry.
11. Refresh during FHE and choose **Resume FHE resolution**. Refresh after submission and recover the original receipt. Change accounts/networks, temporarily disconnect RPC and reconnect; private values clear and moves never automatically replay.
12. Call CABO in its post-snap decision phase. Complete every remaining player's final turn and final snaps. In four-player games verify all additional reveal chunks before results. Confirm signed scores, ties and rankings.
13. Each winning seat may **Claim demo tokens**; its button disappears after the confirmed claim. Claims contain only the contract-calculated mock allocation. Leave a lobby to return mock funding; an already-abandoned game exposes the existing mock refund method. This frontend does not initiate abandonment.
14. Return to the multiplayer lobby and repeat for 2, 3 and 4 players. Record actual transaction hashes, FHE timings and errors before declaring the live demo verified.

## Hosting and recording readiness

The frontend builds for hosting, practice and the interactive mock-token demo. No replacement contract is required by the frontend gate. Actual multiwallet signed gameplay remains the acceptance step before recording or claiming a completed live match. Existing contract security/latency limits are not resolved by this frontend integration. Nothing was committed, pushed or deployed.

## Files and preservation

Added: `src/components/game/multiplayer-client.tsx`; `src/game/adapters/live-context.ts`, `multiplayer-actions.ts`; `src/game/live/session.ts`; `src/lib/web3/multiplayer-policy.ts`, `multiplayer-policy.json`; multiplayer helpers/controller/policy/UI tests; this guide.

Modified: live/lobby clients and user-facing rules copy; `live.ts`, `live-view.ts`; web3 config/contracts/token/lifecycle; relevant read/wallet/page/token tests and the read-only CLI description; root/frontend README, AGENTS and integration/architecture/security/rules/decision/plan documentation. Test-token allocation metadata stays separate from shared score/rank models.

Backend/Solidity, ABI, deployment JSON, wallet.ts, Zama implementation, WASM/resources, package manifests/lockfiles, cinematic source/styles/assets and practice engine/bots are preserved. Existing untracked images, prompts, `.taste-skill/` and `references/` are preserved. Git remains on `frontend`, HEAD `211d82c`, with uncommitted integration changes; the user's merged PR #6 and its 9M gas fix are retained.
