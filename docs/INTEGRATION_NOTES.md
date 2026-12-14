# Integration Notes

The current [multiplayer frontend guide](../frontend/MULTIPLAYER.md) supersedes historical application-status statements. Gameplay plus user-authorized valueless mock-cUSDT setup/funding/claims are connected and tested with local RPC fixtures. The configured contract passes public Sepolia compatibility checks; it still requires confirmed mock-token funding and is not zero-entry. Existing ABI and gas limits are retained.

**Application scope:** use [the current multiplayer guide](../frontend/MULTIPLAYER.md). Incoming instructions below are backend references; wallet UI exposes only the verified Sepolia mock-token simulation. `live.ts` gas minimums take precedence over the older observed-gas table (including dealBatch 10M, drawCard 3.3M and final-snap timeout 9M).

For general contract boundary and token-flow notes, see [backend/INTEGRATION_NOTES.md](../backend/INTEGRATION_NOTES.md).

## Timer Presets (Demo `preset == 2` added 2026-12-12)

Approved by the project owner on 2026-12-12 because Sepolia ~12 s blocks and 5–26 s confirmation latency make 5–15 s windows unplayable:

| Preset | Name | Peek | Action+Power | Normal Snap | CABO Decision | Snap Transfer | Final Snap |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `0` | Standard | 15 s | 40 s | 15 s | 5 s | 10 s | 60 s |
| `1` | Relaxed | 30 s | 60 s | 25 s | 10 s | 15 s | 60 s |
| `2` | Demo | 30 s | 90 s | 45 s | 30 s | 30 s | 90 s |

`preset >= 3` reverts with `InvalidConfiguration()`. Use `preset: 2` for live Sepolia demos and smoke runs.

## Gas limits: set explicitly, wallets' estimates are too low for FHE calls

Wallets' and ethers' raw `eth_estimateGas` values are frequently too low for FHEVM calls on Sepolia because coprocessor/FHE operations and state transitions can consume more gas on-chain than the RPC's dry-run estimate. For example, on Sepolia:
- `joinGame` (seat 0) succeeded with `2,211,226` gas.
- `joinGame` (seat 1) failed out-of-gas at `1,910,535` gas when sent with an unbuffered estimate, even though an `eth_call` replay at the parent block succeeded.

**Required rule for frontend and scripts:**
- Never send raw `eth_estimateGas` results for contract writes.
- Compute `gasLimit = min(max(estimate * 1.5, minGasForFunction), floor(block.gasLimit * 0.95))`.
- Specifically, `joinGame` must use at least `4,000,000` gas, and `dealBatch` at least `5,000,000` gas.

### Observed gas per function

| Function | Local (`LOCAL=1` Hardhat) | Sepolia (observed) | Configured minimum `gasLimit` |
| --- | --- | --- | --- |
| `CaboGame` deploy | ~5,100,000 | 36,007,361 (est. 43,553,161) | `estimate * 1.5` (capped < block limit) |
| `mint` (MockERC7984) | 272,042 – 284,679 | — | 300,000 |
| `setOperator` | 46,275 | — | 300,000 |
| `createGame` | 145,350 | 586,450 | 1,000,000 |
| `joinGame` | 546,096 – 605,088 | 2,211,226 (seat 0); OOG at 1,910,535 (seat 1) | 4,000,000 |
| `confirmFunding` | 94,412 – 94,424 | — | 1,500,000 |
| `startGame` | 111,482 | — | 500,000 |
| `dealBatch` | 3,961,528 – 3,978,628 | — | 5,000,000 |
| `resolveDisclosure` (dealBatch) | 393,839 – 495,944 | — | 2,000,000 |
| `resolveStarter` | 122,537 | — | 1,500,000 |
| `markReady` | 67,732 – 76,006 | — | 500,000 |
| `drawCard` | 1,119,306 | — | 2,500,000 |
| `resolveDisclosure` (draw) | 161,783 – 178,871 | — | 2,000,000 |
| `discardCard` | 160,222 | — | 500,000 |
| `resolveDisclosure` (discard) | 123,523 – 140,623 | — | 2,000,000 |
| `skipPower` | 49,138 | — | 500,000 |
| `resolveTimeout` (normalSnap) | 47,296 – 60,431 | — | 1,500,000 |
| `callCabo` | 81,098 | — | 500,000 |
| `resolveTimeout` (finalSnap) | 923,924 | — | 1,500,000 |
| `resolveFinalRevealChunk` | 365,173 | — | 2,000,000 |
| `claimPayout` | 397,166 | — | 1,500,000 |
| `claimRefund` | — (reverted `WrongPhase` as expected) | — | 1,500,000 |

Note: Local Hardhat FHEVM gas is significantly lower than Sepolia for FHE calls (`joinGame` ~0.55–0.61M locally vs 2.21M+ on Sepolia), so always apply the Sepolia minimums and `1.5x` buffer when submitting live transactions.

## 3-4 player run (`sepolia:smoke3`)

Exercises a full 3- or 4-player `preset: 2` (Demo) game end-to-end: token mint/wrap/1h-operator, `createGame`, `joinGame`, `confirmFunding`, `startGame`, `dealBatch` x N, `resolveStarter`, `markReady` x N, turn rotation across all N seats (`drawCard`, `replaceCard`, `discardCard`, power card, correct own snap), a deliberate opponent snap-transfer timeout (`resolveSnapTransferTimeout` from a non-involved seat after `deadline + 3s`), `callCabo`, final turns, `FINAL_SNAP` timeout, chunked `FINAL_REVEAL`, `claimPayout` for all rank-1 winners, and user-decrypted `cUSDTMock` balance conservation (`sum(deltas) === 0`).

- **Commands (from `backend/`):**
  - Check env & `>= 0.01` Sepolia ETH balances: `npm run sepolia:check-env`
  - Run on Sepolia (`N=4` default): `npm run sepolia:smoke3` (or `SMOKE3_PLAYERS=3 npm run sepolia:smoke3`)
  - Run locally against Hardhat node (`LOCAL=1`): `npm run sepolia:smoke3:local`
- **Env vars:**
  - `SEPOLIA_RPC_URL`
  - `PRIVATE_KEY` (Player 1 / creator, seat 0)
  - `PLAYER1_PRIVATE_KEY` (Player 2, seat 1)
  - `PLAYER3_PRIVATE_KEY` (Player 3, seat 2)
  - `PLAYER4_PRIVATE_KEY` (Player 4, seat 3; optional when `SMOKE3_PLAYERS=3`)
  - `SMOKE3_PLAYERS` (`3` or `4`, default `4`)
- **Expected duration:** ~15–20 s locally (`LOCAL=1`); ~8–15 minutes on Sepolia depending on block times, relayer latency, and the 30 s snap-transfer + 90 s final-snap waits.

### Observed gas for `N=3` and `N=4`

| Function | `N=3` Local (`LOCAL=1`) | `N=4` Local (`LOCAL=1`) | Sepolia |
| --- | ---: | ---: | --- |
| `createGame` | 145,397 | 145,397 | pending |
| `joinGame` | 548,466 – 607,458 | 491,136 – 551,502 | pending |
| `confirmFunding` | 94,412 – 94,424 | 94,412 – 94,424 | pending |
| `startGame` | 117,029 | 122,576 | pending |
| `dealBatch` (per seat) | 3,961,528 – 3,978,628 | 3,961,528 | pending |
| `resolveDisclosure(dealBatch)` | 393,839 – 496,006 | 393,839 – 495,994 | pending |
| `resolveStarter` | 122,537 | 122,537 | pending |
| `markReady` | 67,732 – 81,252 | 67,732 – 86,498 | pending |
| `drawCard` | 1,119,306 | 1,119,306 | pending |
| `resolveDisclosure(draw)` | 161,771 – 178,883 | 161,783 – 178,871 | pending |
| `discardCard` | 160,222 | 160,222 | pending |
| `replaceCard` | 262,411 | 262,411 | pending |
| `resolveDisclosure(replace)` | 140,089 | 140,113 | pending |
| `peekOpponentCard` | 99,275 | 99,263 | pending |
| `snap` (own / opponent) | 236,692 / 374,017 | 236,692 / 374,363 | pending |
| `resolveDisclosure(snap)` | 149,454 – 152,644 | 149,466 – 152,656 | pending |
| `resolveSnapTransferTimeout` | 146,917 | 146,277 | pending |
| `resolveTimeout(normalSnap)` | 47,296 – 60,366 | 47,296 – 61,456 | pending |
| `continueAfterSnapWindow` | 61,940 – 64,855 | 59,025 – 67,770 | pending |
| `callCabo` | 78,205 | 83,991 | pending |
| `resolveTimeout(finalSnap)` | 1,106,599 | 1,449,394 | pending |
| `resolveFinalRevealChunk` (2 chunks) | 235,404 – 304,174 | 235,416 – 359,473 | pending |
| `claimPayout` | 397,166 | 397,166 | pending |

