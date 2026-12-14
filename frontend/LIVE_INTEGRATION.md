# CABO live adapter reference

The existing gameplay and mock-token adapters connect the shared frontend to the verified Sepolia deployment. This guide specifies actual interfaces, transaction ordering, progress and gas limits. The [frontend README](README.md) covers setup, recovery and manual multiplayer testing.

Use only freely issued mock cUSDT and Sepolia test ETH for gas. Backend/Solidity and ABI files remain the live authority; practice outcomes never authorize blockchain actions.

The adapters are UI-independent:
- [src/lib/web3/token.ts](src/lib/web3/token.ts)
- [src/lib/web3/zama.ts](src/lib/web3/zama.ts)
- [src/game/adapters/live.ts](src/game/adapters/live.ts)
- [src/game/cards.ts](src/game/cards.ts)

Addresses are never hardcoded in components/adapters. `readLiveConfig` imports `backend/deployments/sepolia.json`; a legacy address argument must match that configuration. Only the optional public RPC URL is supplied through the environment.

---

## 1. Deployed Sepolia Configuration & Presets

- **Game and token addresses:** read `gameAddress` and `tokenAddress` from [the deployment JSON](../backend/deployments/sepolia.json), chainId `11155111`. The verified underlying/registry identities and dependency runtime hashes are in `src/lib/web3/multiplayer-policy.json`; do not infer or hardcode them in components/adapters. Token setup is connected to the verified demo.
- **Recommended live preset:** `preset = 2` ("Demo": peek `30 s`, action+power `90 s`, normal snap `45 s`, CABO decision `30 s`, snap transfer `30 s`, final snap `90 s`).

---

## 2. Adapter Functions & Call Order

### A. Wallet, Token & FHE Setup (`token.ts`, `zama.ts`)
1. Connect wallet via `discoverWallets` + `connectWallet` (`src/lib/web3/wallet.ts`), ensuring Sepolia (`11155111`).
2. Create FHE client: `createZamaFheClient({ wallet })`.
3. `verifyTokenConfiguration(wallet.provider, tokenConfig)` — checks Sepolia, bytecode, `cUSDTMock` symbol, `ERC-7984` interface, decimals, rate, and registry.
4. `acquireMockTokens(wallet, tokenConfig, wholeTokenAmount)` — `mint` → `approve` (resets non-zero allowance first) → `wrap`.
5. `grantGameOperatorApproval(wallet, tokenConfig, gameAddress, 3600)` — sets 1-hour `setOperator` window and verifies `isOperator`.
6. `readConfidentialTokenBalance(wallet, tokenConfig, (h, addr) => zamaClient.userDecryptHandles(addr, [h]).then(m => m.get(h)!))` — reads `confidentialBalanceOf(address)` and user-decrypts via EIP-712 signature.

### B. Lobby & Funding (`live.ts`)
1. `createGame(stakeBaseUnits, maxPlayers, 2)` → parses `GameCreated` for `gameId`.
2. `joinGame(gameId)` → pulls stake via `confidentialTransferFrom` and creates `FundingStatus.PENDING` (`1`).
3. `confirmFunding(gameId, seat)` → reads `getFundingValidityHandle`, calls `fheClient.publicDecrypt`, submits `confirmFunding`.
4. `leaveLobby(gameId)` (optional before `startGame`) → refunds stake immediately (`FundingStatus.REFUNDED`).
5. `startGame(gameId)` (creator only, all joined seats `CONFIRMED`) → enters `DEALING`.
6. `dealBatch(gameId)` + `resolveDisclosure(gameId)` (repeat per seat until `phase === STARTER_PENDING`).
7. `resolveStarter(gameId)` → enters `INITIAL_PEEK`.
8. `markReady(gameId)` (each player after bottom-two `userDecrypt`).

### C. Turn Actions, Powers, Snaps & Endgame (`live.ts`)
- **Turn:** `drawCard(gameId)` → `resolveDisclosure(gameId)` (via `executeWithAutoResolve`) → `discardCard(gameId)` or `replaceCard(gameId, slot, instanceId)` → `resolveDisclosure(gameId)`.
- **Powers (`CARD_POWER`):** `peekOwnCard`, `peekOpponentCard`, `blindSwap`, `queenPeek` + `queenSwap`, or `skipPower`.
- **Snaps (`NORMAL_SNAP` / `FINAL_SNAP`):**
  - `snapOwnCard(gameId, ownSeat, slot, instanceId, expectedDiscardVersion)` → `resolveDisclosure(gameId)` (also resolves `PENALTIES` if wrong).
  - `snapOpponentCard(gameId, targetSeat, slot, instanceId, expectedDiscardVersion)` → `resolveDisclosure(gameId)` → if correct, enters `AWAITING_SNAP_TRANSFER`: call `transferSnappedCard(gameId, sourceSlot, sourceInstanceId)` or `resolveSnapTransferTimeout(gameId)` after deadline.
- **Post-snap / Endgame:** `callCabo(gameId)` or `endTurn(gameId)` (`continueAfterSnapWindow`), `submitExpiredTimeout(gameId)` (permissionless timeout/recovery/abandon router), `resolveAllFinalRevealChunks(gameId)`, `claimPayout(gameId)`, `claimRefund(gameId)` (if `ABANDONED`).

---

## 3. Explicit Gas Limits & Expected Sepolia Latencies

Wallet `eth_estimateGas` values are too low for FHEVM calls. `computeLiveGasLimit` computes `max(estimate * 1.5, minGas)` capped at `floor(block.gasLimit * 0.95)`:

| Operation | Minimum `gasLimit` | Expected Sepolia Latency |
| --- | ---: | --- |
| `createGame` | 1,000,000 | 5–26 s (1–2 blocks) |
| `joinGame` | 4,000,000 | 5–26 s |
| `confirmFunding` | 1,500,000 | 4–8 s decrypt + 5–26 s tx |
| `dealBatch` | 10,000,000 | 5–26 s |
| `resolveDisclosure` (standard) | 2,000,000 | 4–8 s decrypt + 5–26 s tx |
| `resolveDisclosure` (snap) | 6,200,000 | 4–8 s decrypt + 5–26 s tx |
| `drawCard` | 3,300,000 | 5–26 s |
| `replaceCard` | 2,000,000 | 5–26 s |
| `snap` | 2,500,000 | 5–26 s |
| `blindSwap` / `queenSwap` / `transferSnappedCard` | 1,000,000 | 5–26 s |
| `resolveTimeout` (standard) / `resolveStarter` / `recoverPendingOperation` | 1,500,000 | 5–26 s |
| `resolveTimeout` (finalSnap) | 9,000,000 | 5–26 s |
| `leaveLobby` / `claimRefund` | 1,650,000 | 5–26 s |
| `claimPayout` | 2,000,000 | 5–26 s |
| `resolveFinalRevealChunk` | 2,000,000 | 4–8 s decrypt + 5–26 s tx |
| `startGame` / `markReady` / `discardCard` / `skipPower` / `callCabo` / `continueAfterSnapWindow` / `abandonGame` / peek powers | 500,000 | 5–26 s |

---

## 4. Auto-Resolver Progress States (`executeWithAutoResolve`)

`AutoResolveProgress.stage` emits:
- `"sent"` — action runner entered; this precedes the wallet request, not proof of submission
- `"confirming"` — incoming implementation emits this after `runAction` returns (`txHash` available). Because its transaction helper already waits for a receipt, this callback is late; the current session uses actual `onTransactionState` wallet/submitted/confirmed events to render the receipt wait.
- `"decrypting"` — calling Zama relayer `publicDecrypt` for pending handles (`pendingKind`, `attempt`)
- `"resolving"` — submitting `resolveDisclosure` or `resolveStarter` proof transaction
- `"done"` — contract exited pending disclosure/starter phases
- `"failed"` — any step reverted or was rejected (`error` populated)

---

## 5. Error Decoding (Custom Errors by Name)

Decode revert data with `gameInterface.parseError(data)` (`src/lib/web3/contracts.ts`):
- `DeadlineViolation()`: submitted after action/snap deadline, or before timeout/abandon deadline.
- `WrongPhase()`: action not valid in the current `Phase`.
- `InvalidConfiguration()`: invalid `maxPlayers`, `stake`, or `preset > 2`.
- `InvalidSeatState()`: duplicate join, already ready, or empty seat.
- `FundingNotConfirmed()`: `startGame` called before all seats are `CONFIRMED`.
- `PendingState()`: `getPendingDisclosure` called when `PendingKind.NONE`, or action blocked by pending proof.
- `InvalidProof()`: forged/mismatched `decryptionProof` or cleartext.
- `InvalidSnap()` / `InvalidTarget()` / `InvalidPower()` / `DrawState()` / `TransferState()` / `Unauthorized()` / `PayoutAlreadyClaimed()`.
- FHE host errors: `HCUTransactionLimitExceeded()`, `HCUTransactionDepthLimitExceeded()`.

---

## 6. Card Mapping (`src/game/cards.ts`)

- `cardFromId(id)`: `rank = CARD_RANKS[id % 13]` (`0 = "A"`, `1..9 = "2".."10"`, `10 = "J"`, `11 = "Q"`, `12 = "K"`), `suit = CARD_SUITS[Math.floor(id / 13)]` (`0 = "spades"`, `1 = "clubs"`, `2 = "hearts"`, `3 = "diamonds"`).
- Maps directly to `cardFaceArt(identity)` in `src/lib/card-art.ts`: `/cinematic/cards/faces-v3/${rank}-${suit}.svg`.
- `scoreFromId(id)`: Ace `1`, 2–10 face value, J `11`, Q `12`, Black Kings (`12`, `25`) `13`, Red Kings (`38`, `51`) `-2`.

---

## 7. Shared Type Integration

1. `GameView.mode` now supports `"preview" | "practice" | "live"`.
2. Non-economic optional live fields include `preset`, `maxPlayers`, creator, block number/timestamp, deadlines, pending resolution, transaction progress and spectator status. Existing `PlayerView.wallet` and stable seat/slot identities are reused. Stake, pot and funding metadata are not exposed to the shared UI.
3. `ResultView` retains signed score, rank and winner. The reader maps finalized on-chain results by seat; mock-token allocation metadata stays separate from score/rank results.
4. `PRESET_CLOCKS` records the documented presets, but live countdown duration comes from `getDurations`; its remaining time comes from the mined block timestamp and absolute deadline. Practice and preview retain their existing clocks.
5. `PreviewAction.next` remains required for storyboards. Read-only live projections return an empty actions array. Interactive commands use `MultiplayerAction` and current phase/actor checks in `multiplayer-actions.ts`; no fake storyboard destination is used for live operations.

---

## 8. Browser WASM & Optional `next.config.ts` Diff

`@zama-fhe/relayer-sdk@0.4.1` WASM assets are copied into `public/tfhe_bg.wasm` and `public/kms_lib_bg.wasm`, and `src/lib/web3/zama.ts` passes `{ tfheParams: "/tfhe_bg.wasm", kmsParams: "/kms_lib_bg.wasm" }` to `initSDK(...)`.

Single-threaded initialization works without `COOP`/`COEP` headers. If you want `SharedArrayBuffer` for multi-threaded WASM workers, apply this diff to `next.config.ts`:

```diff
 const nextConfig: NextConfig = {
   /* existing config */
+  async headers() {
+    return [
+      {
+        source: "/(.*)",
+        headers: [
+          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
+          { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
+        ],
+      },
+    ];
+  },
 };
```

## 9. Live Sepolia E2E Script (`npm run live:e2e`)

The incoming full-flow driver includes token funding and payout claims. It is retained only for offline mocked compatibility tests. Its network CLI is disabled by default; do not run it against Sepolia.

The supported smoke test is public and read-only:

```sh
SEPOLIA_RPC_URL=https://sepolia.drpc.org LIVE_GAME_ID=1 npm run live:e2e -- --read-only
```

No wallet keys, signatures, token approvals or transactions are used. The CLI reads all addresses from the deployment configuration. Progress callbacks and explicit gas limits are wired to the verified mock-token demo controls. The CLI remains read-only; manual signed testing uses the wallet UI.

## 10. Payout confirmation and RPC compatibility

Final reveal completion allocates mock tokens; it does not automatically transfer them. Each winning wallet explicitly calls `claimPayout` and pays Sepolia test ETH gas. The UI uses mined, game-scoped `PayoutClaimed` events to show individual/all-winner completion and blocks repeat claims. It shows contract-provided amounts separately from shared score/rank results. The event scanner adapts to RPC range limits without omitting history; unavailable/pruned history fails closed. See [the 2026-12-15 evidence and verification limits](README.md#verification-and-build).
