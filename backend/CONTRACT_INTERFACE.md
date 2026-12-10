# Contract interface and ABI status

**G2–G4 compiled local ABI — not deployed or used by a frontend app.** The local ABI implements the lobby/basic-action, G3 snap/clock and G4 endgame/settlement slices described below. G5 wallet-to-game E2E is not implemented. Gameplay semantics in [GAME_RULES.md](GAME_RULES.md) are authoritative; exported ABI files reflect local compilation, not a deployed or externally approved interface.

## Authority and common agreement

The constructor is `CaboGame(address tokenAddress, uint64 minimumStake, uint64 maximumStake)` and accepts only local Hardhat (31337) or Sepolia (11155111). The immutable ERC-7984 token must pass on-chain interface support checks. `createGame(Config)` selects a per-game fixed stake. `joinGame(gameId)` pulls the stake and stores the encrypted actual transfer; any account can submit the proof to `confirmFunding`. `startGame` requires every seated player to have proof-confirmed exact funding. `leaveLobby` and post-abandonment `claimRefund` refund the stored transfer once. Final rank-1 payouts are claimed through escrow after verified finalization.

The G2 implementation uses these public operations:

```solidity
createGame(Config) returns (uint256 gameId)
joinGame(uint256 gameId)
confirmFunding(uint256 gameId, uint8 seat, bytes abiEncodedCleartexts, bytes decryptionProof)
leaveLobby(uint256 gameId)
startGame(uint256 gameId)
dealBatch(uint256 gameId)
resolveStarter(uint256 gameId, bytes abiEncodedCleartexts, bytes decryptionProof)
markReady(uint256 gameId)
beginPlay(uint256 gameId)
drawCard(uint256 gameId)
discardCard(uint256 gameId)
replaceCard(uint256 gameId, uint8 slot, uint32 instanceId)
resolveDisclosure(uint256 gameId, bytes abiEncodedCleartexts, bytes decryptionProof)
recoverPendingOperation(uint256 gameId)
peekOwnCard(uint256 gameId, uint8 slot, uint32 instanceId)
peekOpponentCard(uint256 gameId, uint8 targetSeat, uint8 slot, uint32 instanceId)
blindSwap(uint256 gameId, uint8 seatA, uint8 slotA, uint32 instanceA, uint8 seatB, uint8 slotB, uint32 instanceB)
queenPeek(uint256 gameId, uint8 seatA, uint8 slotA, uint32 instanceA, uint8 seatB, uint8 slotB, uint32 instanceB)
queenSwap(uint256 gameId)
skipPower(uint256 gameId)
reportVoid(uint256 gameId, uint8 seat, uint8 slot, uint32 instanceId)
reportVoidDraw(uint256 gameId, uint32 instanceId)
```

The G3 implementation adds these public operations:

```solidity
snap(uint256 gameId, uint8 targetSeat, uint8 targetSlot, uint32 targetInstanceId, uint32 expectedDiscardVersion)
transferSnappedCard(uint256 gameId, uint8 sourceSlot, uint32 sourceInstanceId)
getSnapTransferSelector(uint256 gameId) view returns (bytes32)
resolveSnapTransferTimeout(uint256 gameId, bytes abiEncodedCleartexts, bytes decryptionProof)
continueAfterSnapWindow(uint256 gameId)
resolveTimeout(uint256 gameId)
```

`resolveDisclosure` also resolves pending snap validation and penalty-validity proofs; `recoverPendingOperation` can cancel stale snap validation after the configured recovery deadline. Snaps bind to the expected public discard version and occupied target instance. Correct opponent snaps reserve the target hole and require a separate source choice or permissionless encrypted-selector timeout resolution. Wrong snaps publish the throw and queue two hidden penalties; existing holes are filled in ascending order before appending. The ABI is generated locally by `npm run export:abi`.

The G4 implementation adds:

```solidity
callCabo(uint256 gameId)
abandonGame(uint256 gameId)
claimRefund(uint256 gameId)
resolveFinalRevealChunk(uint256 gameId, uint8 chunkIndex, uint64 requestId, bytes abiEncodedClearValues, bytes decryptionProof)
claimPayout(uint256 gameId)
getEndgameState(uint256 gameId) view returns (bool caboCalled, uint8 caboCallerSeat, uint8 finalTurnsRemaining)
getFinalRevealChunk(uint256 gameId, uint8 chunkIndex) view returns (uint64 requestId, bool verified, bytes32[] handles)
getFinalRevealProgress(uint256 gameId) view returns (uint16 cardCount, uint8 chunkCount, uint8 verifiedChunkCount, bool finalized)
getFinalRevealResults(uint256 gameId) view returns (int32[4] scores, uint8[4] ranks, bool[4] winners, uint64[4] payouts)
getRevealedCard(uint256 gameId, uint16 cardIndex) view returns (uint8 seat, uint8 slot, uint32 instanceId, uint8 cardId)
```

`resolveTimeout` closes the final snap window after its deadline. It freezes occupied slots, makes their handles publicly decryptable and assigns request IDs to chunks of at most eight. Each chunk proof is checked against exactly those handles and static 32-byte ABI words; verified chunks cannot be overwritten or replayed. Final scores use the approved card encoding (suit `cardId / 13`, rank `cardId % 13`), signed values and competition ranks. Once every chunk verifies, public payout amounts become claimable; `abandonGame` becomes permissionless after 1,800 seconds without progress and each seated player may claim the exact stored transfer once.

Reads also include `getFundingStatus`, `getFundingValidityHandle`, `getPendingDisclosure`, `getGameState`, `getSeat`, `getSeatOrder`, `getPlayerHand`, `getDrawnCard`, and `getDurations`. `getPlayerHand` returns encrypted handles and slot metadata, never plaintext. `getDrawnCard` is active-player-only. The compiled ABI is the local signature source, not a deployment claim.

Develop the sole engine directly in Solidity/Zama FHE, not a complete TypeScript engine to port later. A supplies rules/scenarios, frontend/UI, prepared mock states/adapters and tests; B supplies Solidity/FHE/randomness/ACL/security/deployment and token integration. A builds token components. Both agree on the boundary before extensive work and integrate available features progressively.

TypeScript models/interactions/test harnesses can drive the Solidity engine and assert approved expected results. Mock adapters return prepared player projections/pending states; they do not compute live outcomes or become a general second rules simulator.

## Shared models and approved stage semantics

| Conceptual model | Required meaning / visibility |
| --- | --- |
| Game/seat/turn references | Unique game, stable cyclic seats, active player; MVP 2–4; exact encoding draft |
| Card identity/instance | Encrypted rank/suit; 52 identities, independent 1/52 samples; distinct occurrences even for duplicates |
| Slot reference | Stable player/slot ID plus occupied instance context; holes refill for penalties before appending; no reordering |
| Encrypted card/access | Contract computation access; explicit authorized viewer, never owner-wide access |
| Initial peek/readiness | Four encrypted cards each, bottom-two authorization, simultaneous 15-second phase, Ready flags or expiry |
| Clock/request context | Stage/configured budget, saved remainder, pending operation, verified completion/recovery; exact mechanism open |
| Discard target | Verified public identity with monotonically increasing version; snap supplies expected version |
| Snap/transfer context | Snapper, occupied opponent instance, prior discard version, verified outcome, reserved destination, originating normal/final window and saved remainder; later source selection |
| Power/Queen context | Drawn-discard eligibility, target(s), bound pair/progress; no private values in public events |
| CABO/final-turn context | Once-only post-snap call; caller excluded from turns, one final turn per other player |
| Final reveal/results | Frozen remaining-card snapshot, verified/unresolved proof state, signed totals, competition ranks/shared winners and finalized flag |
| Funding/settlement | Immutable Sepolia cUSDTMock, public fixed stake/pot/validity flag/payout, private actual-transfer handle; only escrow calls the token |

Semantic stages: `LOBBY`, `DEALING`, `STARTER_PENDING`, `INITIAL_PEEK`, `AWAITING_DRAW`, `AWAITING_DECISION`, `PENDING_DISCLOSURE`, `CARD_POWER`, `NORMAL_SNAP`, `SNAP_VALIDATION`, `AWAITING_SNAP_TRANSFER`, `CABO_DECISION`, `FINAL_SNAP`, `FINAL_REVEAL`, `FINISHED`, and terminal `ABANDONED`. Exact enum representation is implementation detail; approved semantic stages are required.

Select the standard 15/40/15/5/10/60-second or relaxed 30/60/25/10/15/60-second preset at creation. Early action completion starts snaps immediately. Public-proof stages save one pause remainder and restore it only after verification. Private viewing gets at most ten seconds of grace; recovery is 120 seconds; abandonment is available after 1,800 seconds without progress.

## Common operation contract

- Inputs carry game/action/turn context and stable slot/instance context where relevant. Snaps must name expected discard version. Never accept a client plaintext identity/match/score/ownership claim as authority.
- Validate authorization, phase, deadline, occupancy and identity/version before admission. Invalid/stale requests cause no state change or gameplay penalty; valid wrong-rank snaps apply the approved penalties.
- Only one admitted snap is pending, in accepted blockchain transaction order. Block other snaps during validation/transfer. Public target publication and encrypted comparison resolution require verified results, not ordinary branching on encrypted booleans.
- Bind request/proof context to network/contract/game/action/turn/handle/result/version as supported by official APIs. Reject unrelated/reused results and duplicate effects. Retain contract computation access.
- Private outputs below describe authorized decryption results, never public Solidity plaintext returns/events. Event names are proposed; hidden values never appear in public payloads.
- Any account may submit a valid timeout after the applicable deadline; contract verifies eligibility, phase and legitimate pause/recovery context. A user Ready/callback is not automatically proof of private SDK completion.
- Funding requires a short operator approval and an exact-stake pull. Store the returned encrypted actual-transfer handle; publicly verify only the encrypted equality flag. Never emit or return balances or transferred amounts.
- After final reveal proofs verify, split the public pot among all rank-1 seats equally; distribute remainder units one each in ascending winning seat order. Refund exactly the stored transfer once on lobby leave or abandonment.

## Lobby and setup operations

### `createGame`

- **Caller/phase/purpose:** prospective player creates a paid-game lobby.
- **Inputs:** `Config { maxPlayers, stake, preset }`, with `maxPlayers` from 2–4, preset 0/1 and stake in the constructor's configured base-unit bounds. **Outputs:** monotonically assigned game ID and public configuration.
- **Transition/events:** new `LOBBY`; draft `GameCreated`. **Failures:** invalid configuration/admission policy. **Async:** none for cards.

### `joinGame`

- **Caller/phase/purpose:** joining wallet in `LOBBY`, after setting the game as a short-lived ERC-7984 operator.
- **Inputs:** game ID; escrow pulls the public game stake using the player's short-lived ERC-7984 operator approval. **Outputs:** public seat and funding-pending status; no transferred amount or private card.
- **Transition/events:** add seat and store the encrypted amount actually transferred; publish only the encrypted exact-stake validity flag for public proof; draft `PlayerJoined` and `FundingPending`. **Failures:** duplicate, started/full lobby, expired operator approval or token failure. **Async:** any account may submit the proof to `confirmFunding`.

### `confirmFunding`

- **Caller/phase/purpose:** any account while a seat's funding flag is pending.
- **Inputs:** ABI-encoded boolean and proof; the contract reconstructs the handle from stored funding state.
- **Outputs/transition:** verified `true` marks the seat confirmed; verified `false` rejects funding while retaining the actual-transfer handle for exact refund. The amount itself is never disclosed.
- **Failures:** wrong/replayed handle, malformed result, invalid proof or non-pending seat.

### `startGame`

- **Caller/phase/purpose:** creator in `LOBBY`, with 2–4 participants whose funding is proof-confirmed.
- **Inputs:** game ID only; caller cannot choose starter or card identities.
- **Transition/events:** enters `DEALING`; `dealBatch` samples four encrypted candidates per seated player and grants only slots 2/3 to that player after a public proof confirms the batch validity flag. A false validity flag queues a fresh K=12 batch; no candidate identity is disclosed before commitment. After all seats are dealt, the contract queues a bounded-random starter request; `resolveStarter` verifies the public proof and resamples out-of-range values. A valid starter opens the simultaneous 15-second `INITIAL_PEEK`.
- **Failures/async:** insufficient players, unconfirmed funding, non-creator, repeated start or invalid phase; deal validity and starter proofs are separate asynchronous steps.

### `markReady` and `beginPlay`

- **Caller/phase/purpose:** a seated player may acknowledge readiness during `INITIAL_PEEK`; anyone may call `beginPlay` after its deadline.
- **Transition:** all players Ready or expiry starts the first `AWAITING_DRAW` action budget. Ready does not prove private SDK completion or revoke permissions.

### `recoverPendingOperation`

- **Caller/phase/purpose:** permissionless recovery after the stored 120-second proof deadline for a pending starter/disclosure operation.
- **Transition:** starter requests are replaced with a fresh random request. A timed-out deal/sample-validity request is discarded and fresh candidates are queued; other pending disclosures restore the saved phase and remaining clock without applying the unresolved action.
- **Failures:** no recoverable pending operation or recovery deadline not reached.

## Normal actions

### `drawCard`

- **Caller/phase/purpose:** active player in `AWAITING_DRAW`, draw once within the combined 40-second budget.
- **Inputs:** game/turn context. **Outputs:** public request/progress; identity private to active player.
- **Transition/events:** an independent encrypted draw first enters `PENDING_DISCLOSURE`; a public proof checks only its encrypted validity boolean. On true, the card is committed and authorized to the active player in `AWAITING_DECISION`; on false, a fresh K=12 sample is queued. The identity is never included in the validity proof. **Failures:** repeat/wrong caller/phase/expired context or invalid proof. **Async:** public validity proof, then private viewing; expired proof requests use bounded recovery.

### `discardCard`

- **Caller/phase/purpose:** active player, `AWAITING_DECISION`, directly discard current draw.
- **Inputs:** game/draw/action reference. **Outputs:** verified public discard and new version; no new private result.
- **Transition/events:** `PENDING_DISCLOSURE`, then eligible `CARD_POWER` or immediately `NORMAL_SNAP`; draft `DiscardRequested`/`DiscardPublished`. **Failures/async:** missing/consumed draw, bad context/proof; proof-verified public disclosure before target acceptance.

### `replaceCard`

- **Caller/phase/purpose:** active player, `AWAITING_DECISION`, replace occupied own slot.
- **Inputs:** draw and occupied slot/instance context. **Outputs:** verified public displaced card/new version; draw remains under prior private permission.
- **Transition/events:** pending disclosure then replace in same slot → `NORMAL_SNAP`; no displaced power; draft `ReplacementRequested`/`CardReplaced`/`DiscardPublished`.
- **Failures/async:** empty/foreign/stale slot, consumed draw or bad proof; verified public displaced-card reveal required. Commit/pending details remain O14.

## Optional powers

These require an eligible directly discarded drawn card and unconsumed power context, valid occupied targets and the combined action/power budget. All may be skipped. No displaced/snapped-card power.

### `peekOwnCard`

- **Caller/phase:** active player, `CARD_POWER`, 7/8. **Inputs:** power context and occupied own instance.
- **Outputs:** private identity to caller, public authorization/progress only. **Transition/events:** consume power, proceed to `NORMAL_SNAP`; draft `PeekAuthorized`/`PowerResolved`.
- **Failures/async:** wrong power/caller/target/reuse; private viewing has at most ten seconds of contract-bounded grace.

### `peekOpponentCard`

- **Caller/phase:** active player, `CARD_POWER`, 9/10. **Inputs:** occupied opponent instance/power context.
- **Outputs:** identity private to caller. **Transition/events:** consume power toward `NORMAL_SNAP`; draft `PeekAuthorized`/`PowerResolved`.
- **Failures/async:** own/empty/stale target, wrong/reused power; private decryption, valid clock pause/recovery under O04 design.

### `blindSwap`

- **Caller/phase:** active player, `CARD_POWER`, Jack. **Inputs:** occupied instances from two different players, either may be caller.
- **Outputs:** reviewed public movement metadata; no new reveal/recipient permission. **Transition/events:** swap references/ownership, consume power → `NORMAL_SNAP`; draft `CardsSwapped`/`PowerResolved`.
- **Failures/async:** same-player/empty/stale target or wrong/reused power; no new card decryption required.

### `queenPeek`

- **Caller/phase:** active player, `CARD_POWER`, Queen. **Inputs:** two occupied instances belonging to different players; either may be caller.
- **Outputs:** both private identities to caller; no unauthorized public values. **Transition/events:** bind pair, authorize view and optional-swap continuation; draft `QueenPeekAuthorized`.
- **Failures/async:** same-player/empty/stale targets or wrong/repeated power; private results and bounded-view-grace policy apply.

### `queenSwap`

- **Caller/phase:** active player in eligible Queen continuation. **Inputs:** original bound pair/context, not new targets.
- **Outputs:** movement metadata only, no new recipient viewing access. **Transition/events:** exchange pair, consume power → `NORMAL_SNAP`; draft `CardsSwapped`/`PowerResolved`.
- **Failures/async:** missing/invalid bound context, changed pair/repeat; no new reveal, prior peek lifecycle must satisfy approved secure flow.

### `skipPower`

- **Caller/phase:** active player in skippable `CARD_POWER`/Queen continuation. **Inputs:** current context.
- **Outputs:** public skip/progress, no card value. **Transition/events:** close power → immediate `NORMAL_SNAP`; draft `PowerSkipped`.
- **Failures/async:** no power, wrong stage/repeat; no new decryption. Public-proof stages use the single saved-remainder pause slot.

The following describes the approved semantic boundary. The current local ABI exposes a single `snap(...)` entrypoint for own/opponent targets, followed by `resolveDisclosure(...)`; it does not use the conceptual names in the headings as function selectors.

## Sequential snaps and delayed transfer

### `snapOwnCard`

- **Caller/phase:** eligible player including CABO caller, `NORMAL_SNAP` or `FINAL_SNAP`; no pending snap/transfer.
- **Inputs:** expected discard version, occupied own slot/instance and window context. **Outputs:** verified public throw/outcome/new version; wrong-snap penalties stay hidden.
- **Transition/events:** admit → `SNAP_VALIDATION`, block other snaps; correct removes source, wrong removes source and adds two unseen independent penalties using hole-first allocation; both publish throw as target. Resume saved window; draft `SnapRequested`/`SnapResolved`/`DiscardPublished`/`PenaltyAssigned`.
- **Failures/async:** no target, stale version, invalid instance/slot, wrong phase or conflicting pending action reject without gameplay penalty. Encrypted rank result and public throw proof must verify; sampling/exhaustion for penalties remains O08.

### `snapOpponentCard`

- **Caller/phase:** eligible nonempty-hand player in normal/final snaps with no pending snap/transfer.
- **Inputs:** expected discard version, occupied opponent slot/instance and window context; **no transfer source selected yet**.
- **Outputs:** verified throw/outcome/version; pending destination/transfer metadata if correct; hidden penalties if wrong.
- **Transition/events:** admit and block snaps in `SNAP_VALIDATION`. Correct: remove/publish throw, reserve destination, enter `AWAITING_SNAP_TRANSFER`, pause saved snap budget and open extra ten-second source selection. Wrong: remove/publish throw, leave opponent hole, assign two unseen penalties, no transfer. Draft `SnapRequested`/`SnapResolved`/`DiscardPublished`/`SnapTransferRequired` or `PenaltyAssigned`.
- **Failures/async:** empty snapper hand, own/empty/stale opponent target, stale discard or conflict reject without state/penalty. Verify rank outcome/throw disclosure; subsequent transfer is separate, not an atomic source bundled into this request.

## Turn progression and endgame

### `callCabo`

- **Caller/phase:** active player only, `CABO_DECISION` after completed normal snaps and before next turn; once per game.
- **Inputs:** game/turn context. **Outputs:** caller and final-turn schedule, no private data.
- **Transition/events:** set caller, remove their future turns, schedule one final turn per other player; draft `CaboCalled`. **Failures:** earlier phase, pending snap/transfer, nonactive caller, repeat or expired stage. **Async:** none; cannot bypass pending gameplay.

### `endTurn`

- **Caller/phase:** normal continue/advance authorization jointly specified under O14; `CABO_DECISION` after valid call/continue. Expired resolution is permissionless through `handleTimeout`.
- **Inputs:** completed turn/context. **Outputs:** next seat/phase/deadline or final window, no private result.
- **Transition/events:** advance cyclic/final-turn roster or open separate 60-second `FINAL_SNAP` after last final turn; draft `TurnEnded`/`TurnStarted`/`FinalSnapOpened`.
- **Failures/async:** unfinished action/window/transfer or stale context; no new reveal. No-draw skips directly to the next player; CABO expiry continues; after CABO, skip the decision stage.

### `handleTimeout`

- **Caller/phase:** **any account** after applicable eligible deadline, with contract checks of phase, deadline and valid pauses/recovery.
- **Inputs:** game/stage/turn/request context. **Outputs:** public recovery/progress metadata; no unauthorized plaintext.
- **Transition/events:** retained no-draw skip, undecided-draw auto-discard, unused-power skip, expired window closure; transfer expiry randomly selects occupied snapper source, moves it into reserved hole without new ACL and resumes saved snap time. No forfeiture. Draft `TimeoutHandled` and resulting action/transfer events.
- **Failures/async:** early/wrong-phase/stale/already handled calls reject; auto-discard requires verified public disclosure. Transfer timeout uses the pre-drawn selector; recovery is bounded to 120 seconds.

### `finalizeGame`

- **Caller/phase:** after separate final snap closure and resolved gameplay, in eligible final-reveal context; exact non-timeout completion authorization O14. Deadline-resolution transactions are permissionless.
- **Inputs:** fixed final snapshot/request and appropriately bound reveal proofs through agreed entrypoints.
- **Outputs:** remaining public cards, signed totals, competition ranks/shared winners and public payouts after verification.
- **Transition/events:** freeze the final snapshot; verify chunks of eight once each; retry unresolved chunks only; after all chunks verify, compute scores/ranks/payouts and commit once → `FINISHED`. Draft `FinalRevealProgress`/`GameFinalized`/`PayoutAssigned`.
- **Failures/async:** premature, unresolved gameplay, wrong snapshot, invalid/unrelated/replayed proof, overwritten verified result or duplicate finalization reject. Refund/payout claims transfer the stored encrypted amount through escrow and are one-time.

## Read operations

### `getGameState`

- **Caller/phase:** any reader, any existing phase. **Inputs:** game/query context.
- **Outputs:** public seats/ready/active phase, configured budgets/deadlines/pause/recovery metadata, occupancy/counts, verified target/version, pending snap/transfer, CABO/final progress and final verified results; no hidden identities.
- **Transition/events:** none. **Failures/async:** unknown/invalid query; no decryption needed for public projection, refresh while requests are pending.

### `getPlayerHand`

- **Caller/phase:** any reader may access public topology in any existing-game phase. **Inputs:** game/player/query.
- **Outputs:** stable slots/occupancy/counts and reviewed encrypted references; private values via separately authorized decryption only, **never owner-wide plaintext access**. Final cards public after final reveal.
- **Transition/events:** none. **Failures/async:** invalid game/player/query; read itself no decryption, authorized viewer flow may be asynchronous. Handle exposure requires tracking review.

## Additional conceptual continuations — names not approved ABI

| Needed continuation | Authorized caller / phase | Inputs, outputs and transition | Failures / async |
| --- | --- | --- | --- |
| `markReady` (draft) | Seated player in `INITIAL_PEEK` | Game/seat context; public Ready acknowledgement, no card plaintext; all Ready may start random starter before expiry; draft `PlayerReady` | Wrong seat/stage/repeat policy O14; acknowledgement is not proof of private SDK completion |
| `completeSnapTransfer` (draft) | Pending snapper in `AWAITING_SNAP_TRANSFER`, within selection budget | Pending snap and occupied own source; face-down move to reserved opponent hole, source empty, no new ACL, resume saved window; draft `SnapTransferCompleted` | Wrong actor/stale source/destination/context; no new card reveal; exact completion/request mechanics O14 |
| Verified request/reveal completion and retry | Secure caller/evidence rules designed by B and jointly agreed | Bound request/proof context; verified progress, pause resume or retry of unresolved results | Invalid/stale/unrelated proof, overwrite/replay denied; recovery duration/exhaustion not yet chosen |

These continuations are required capabilities, not independently finalized signatures. A standard user call cannot arbitrarily announce decryption complete or extend a timer.

## ERC-7984 cUSDTMock escrow boundary

Workflow-v3 authorizes cUSDTMock for paid-game entry escrow, exact refunds and winner payouts. The constructor pins one verified Sepolia ERC-7984 address. Token calls remain inside `Escrow`; the game never reads a private balance to decide gameplay. Operator approvals are short and not amount-limited, so the client must warn the player and use the minimum practical expiry.

The candidate user-supplied wrapper is `0x7c5BF43B851c1dff1a4feE8dB225b87f2C223639` and underlying is `0x9b5Cd13b8eFbB58Dc25A05CF411D8056058aDFfF`. The recorded read-only Sepolia output queried wrapper `0x4E7B06D78965594eB5EF5414c357ca21E1554491`, underlying `0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0`, and registry `0x2f0750Bbb0A246059d80e94c454586a7F27a128e`; it does not verify the candidate pair's registry mapping. No token/game deployment or paid-game transaction is claimed by this workspace.

## Joint review and handover

Approve remaining [technical blockers](DECISIONS.md#implementation-blocker-matrix) before affected implementation. Preserve finalized phases/outcomes while settling representations, secure completion, bounded recovery, capacity/sampling, selectors, retries and token configuration. A provides per-viewer UI fixtures and gameplay scenarios; B verifies contract/FHE mechanics. Integrate each feature progressively; mocks must not patch authoritative live state. All public events remain confidentiality-reviewed drafts until both developers agree.
