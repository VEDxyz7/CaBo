# Integration notes

The backend uses `CaboGame` as the sole rules authority. The approved `frontend/src/lib/web3/` directory now contains W1 integration helpers; there is still no frontend app or wallet UI. Developer A owns the screens and should:

- let the player choose an injected wallet from the EIP-6963 wallet list; never silently select the first provider;
- connect to Ethereum Sepolia only and block writes on other chains;
- read token decimals/rate from the verified deployment; never assume six decimals;
- use the underlying mock token to mint and shield cUSDTMock, then request the shortest practical operator allowance (one hour by default; the permission is not amount-limited);
- show the public per-game stake and pot, but never show/log token balances or actual transferred amounts;
- show `funding pending` until any client submits the public proof for the stored encrypted exact-stake validity flag; explain rejected funding and refund availability;
- provide post-finish payout claims and lobby-leave/abandonment refund claims;
- submit public proofs for disclosures;
- refresh contract state after confirmations;
- never infer private cards or payout eligibility in the browser.

`wallet.ts` re-exports EIP-6963 wallet discovery and explicit account connection from `contracts/sdk/wallet.ts`. `token-flow.ts` checks Sepolia, bytecode, wrapper symbol/underlying/rate/decimals, ERC-7984 support and registry mapping before any token helper can send a transaction. `acquireMockTokens` requires 1:1 wrapper rate plus matching decimals and explicitly calls mock mint, exact underlying approval and wrap. `grantGameOperatorApproval` is separate, checks deployed game code, uses a chain timestamp, and caps the operator window at one hour. No helper has been called against a wallet; there is no address default or token-balance read.

## Current G2–G4 contract boundary

The G2–G4 contract ABI is generated locally, not deployed or integrated by a frontend app. The constructor takes the ERC-7984 token address and minimum/maximum stake in base units. `createGame({ maxPlayers, stake, preset })` opens the lobby; each player calls `joinGame(gameId)`, then waits for the public proof of the encrypted exact-stake flag and a confirmed `FundingStatus`. The proof is submitted through `confirmFunding(gameId, seat, abiEncodedCleartexts, decryptionProof)`. Only the creator can call `startGame`.

**Sampling lifecycle for integration:** `dealBatch(gameId)` and `drawCard(gameId)` enter `PENDING_DISCLOSURE`. Read `getPendingDisclosure`; for `DEAL_BATCH`, `DRAW_CARD`, `RESAMPLE_HAND`, and `RESAMPLE_DRAW`, the single public-decryption handle is an encrypted validity boolean, not a card identity. Submit the proof through `resolveDisclosure`. A true result commits the sampled card(s); false re-queues a fresh K=12 sample, and the UI should continue waiting for the next pending request. Never treat a sentinel or an unverified candidate as a card. Deal cards enter the hand only after the validity proof succeeds; starter proof resolution follows the completed deal. `getPendingDisclosure` returns kind, monotonically increasing request ID, handle count and handles in proof order.

**G3 snap lifecycle:** in normal snap windows, a seated player calls `snap(gameId, targetSeat, targetSlot, targetInstanceId, expectedDiscardVersion)`. Read the emitted validation request and submit its proof through `resolveDisclosure`. Rejected stale/invalid requests do not create a gameplay penalty. Successful throws increment the public discard version. A correct opponent snap enters `AWAITING_SNAP_TRANSFER`; the snapper then calls `transferSnappedCard(gameId, sourceSlot, sourceInstanceId)`, or any account may submit the encrypted selector proof through `resolveSnapTransferTimeout` after the transfer deadline. The transfer moves no viewing permission to the recipient. Wrong snaps queue two validity-checked encrypted penalties; `PenaltiesAssigned` identifies assigned slots, not card identities. `resolveTimeout(gameId)` is permissionless after supported stage deadlines; CABO decision expiry continues to the next turn. `continueAfterSnapWindow(gameId)` is the active player's continue action before its decision deadline. `recoverPendingOperation(gameId)` can cancel stale snap validation after its recovery deadline.

**G4 endgame lifecycle:** after normal snaps, the active player may call `callCabo(gameId)` once or the CABO decision can expire into the next turn. The caller has no further turns; each other seat receives one final turn before `FINAL_SNAP`. After the final snap deadline, `resolveTimeout(gameId)` freezes the occupied-card snapshot and opens chunks of up to eight. Read `getFinalRevealChunk`, verify the exact returned handles through the public-decrypt SDK, and submit its `requestId`, ABI-encoded clear values and proof to `resolveFinalRevealChunk`. Verified chunks cannot be overwritten; final results/ranks/payouts become available only after all chunks verify. Winners separately call `claimPayout(gameId)`. Any account can call `abandonGame(gameId)` after 1,800 seconds without progress; each seated player claims the stored actual transfer via `claimRefund(gameId)` once.

Public ABI exports are compiled locally and are not evidence of deployment. Local FHE mock tests are not evidence of live confidentiality. G5 wallet-to-game E2E and real Sepolia public-decrypt/funding/payout/refund flows remain unverified.

The user-supplied candidate wrapper is `0x7c5BF43B851c1dff1a4feE8dB225b87f2C223639` and underlying is `0x9b5Cd13b8eFbB58Dc25A05CF411D8056058aDFfF`. The recorded read-only Sepolia output instead checked wrapper `0x4E7B06D78965594eB5EF5414c357ca21E1554491`, underlying `0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0`, and registry `0x2f0750Bbb0A246059d80e94c454586a7F27a128e`; it does not verify the candidate pair. A paid Sepolia money-loop has not been run; no deployment or transaction was performed.

No separate backend/database is included.
