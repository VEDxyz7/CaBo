# CABO Live Frontend Integration Guide

For Developer A. All adapters are UI-agnostic and live in:
- [src/lib/web3/token.ts](src/lib/web3/token.ts)
- [src/lib/web3/zama.ts](src/lib/web3/zama.ts)
- [src/game/adapters/live.ts](src/game/adapters/live.ts)
- [src/game/cards.ts](src/game/cards.ts)

Addresses are never hardcoded in components: `live.ts` reads `NEXT_PUBLIC_GAME_ADDRESS` via `readLiveConfig` in `src/lib/web3/config.ts`.

---

## 1. Deployed Sepolia Configuration & Presets

- **Game contract (`CaboGame`):** `0xcD3e964f3168f1BD3018FC44323Df1A4F1b703Ae` (Sepolia chainId `11155111`)
- **Token (`cUSDTMock` ERC-7984 wrapper):** `0x4E7B06D78965594eB5EF5414c357ca21E1554491` (6 decimals)
- **Underlying mock USDT:** `0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0`
- **Wrapper registry:** `0x2f0750Bbb0A246059d80e94c454586a7F27a128e`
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
| `resolveTimeout` (finalSnap) | 5,700,000 | 5–26 s |
| `leaveLobby` / `claimRefund` | 1,650,000 | 5–26 s |
| `claimPayout` | 2,000,000 | 5–26 s |
| `resolveFinalRevealChunk` | 2,000,000 | 4–8 s decrypt + 5–26 s tx |
| `startGame` / `markReady` / `discardCard` / `skipPower` / `callCabo` / `continueAfterSnapWindow` / `abandonGame` / peek powers | 500,000 | 5–26 s |

---

## 4. Auto-Resolver Progress States (`executeWithAutoResolve`)

`AutoResolveProgress.stage` emits:
- `"sent"` — action transaction submitted to wallet/RPC
- `"confirming"` — waiting for action receipt (`txHash` available)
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

## 7. Type Mismatches in `src/game/types.ts` & `src/game/adapters/preview.ts`

1. **`GameView.mode`** (`types.ts:21`): typed as `"preview" | "practice"`, omitting `"live"` (whereas `ConfirmedGame.mode` in `contracts.ts:10` is `"live"`). **Fix:** widen to `"preview" | "practice" | "live"`.
2. **Lobby & funding metadata missing from `GameView` / `PlayerView`** (`types.ts:7-43`): no `stake`, `pot`, `preset`, `maxPlayers`, or per-seat `fundingStatus`. **Fix:** add optional `stake?: bigint`, `preset?: number`, `maxPlayers?: number`, and `fundingStatus?: FundingStatus` on `PlayerView`.
3. **`ResultView` missing payout fields** (`types.ts:19`): only `{ seat, score, rank, winner }`, no `payout` or `payoutClaimed`. **Fix:** add optional `payout?: bigint` and `payoutClaimed?: boolean`.
4. **Hardcoded Standard clocks** (`types.ts:45` `STANDARD_CLOCKS`, `preview.ts:36` `clocks`): only `preset 0` (`15/40/15/5/10/60`), no `preset 1` (Relaxed) or `preset 2` (Demo `30/90/45/30/30/90`). **Fix:** add `PRESET_CLOCKS` keyed by `0 | 1 | 2` and read live `durations` from `getDurations(gameId)`.
5. **`PreviewAction` coupled to storyboard frames** (`types.ts:10-18`): requires `next: string` frame ID. **Fix:** allow `next?: string` or introduce a `LiveAction` union for on-chain operations.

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

Run `SEPOLIA_RPC_URL=... PLAYER1_PRIVATE_KEY=... PLAYER2_PRIVATE_KEY=... npm run live:e2e` from `frontend/` to drive a full 2-player `preset: 2` game on Sepolia through `token.ts`, `zama.ts`, and `live.ts` (resumable via `live-e2e-state.json`).
