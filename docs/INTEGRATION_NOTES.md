# Integration Notes

**Application scope:** use [the current integration report](../frontend/INTEGRATION_STATUS.md). Incoming transaction instructions below are backend reference only; no funded-game transactions are exposed. `live.ts` gas minimums take precedence over the older observed-gas table (including dealBatch 10M, drawCard 3.3M and final-snap timeout 5.7M).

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
