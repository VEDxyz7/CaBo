# Draft contract interface

> **Integration status — 2026-12-14:** [Current capabilities and evidence](../frontend/INTEGRATION_STATUS.md) supersede historical implementation-status statements below. Practice is implemented; PR #4 frontend resources and deployment JSON are integrated without Solidity/ABI changes. Real Sepolia reads, shared table/results and scoped initial private views are connected. Mandatory staking/payouts in the deployed contract block free-to-play gameplay, so all application game transactions (including timeout/reveal/recovery writes) remain disabled. Sepolia ETH pays blockchain gas; local practice needs none. The original gameplay rules and unresolved security findings remain in force.


> **Practice scope update — 2026-12-11:** The user explicitly authorized a complete local TypeScript engine for offline, free-to-play bot matches. Earlier no-TypeScript-engine language below remains applicable to authoritative on-chain gameplay, not this separate practice mode. Approved gameplay semantics remain unchanged. Practice-only conventions and current implementation evidence are in [the practice guide](../frontend/PRACTICE.md); historical implementation-status statements below are not current verification.

**Conceptual interface reference.** Exact implemented signatures are in the unchanged `frontend/src/lib/web3/abi/cabo-game.json` and incoming [LIVE_INTEGRATION.md](../frontend/LIVE_INTEGRATION.md). The semantic proposals below do not override that implementation. Gameplay policy is finalized; funded contract entry remains incompatible with it.

## Authority and common agreement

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
| Token projection | Separate Sepolia mock cUSDT address/network and authorized confidential balance/transfer context; no gameplay dependency |

Semantic stages: `LOBBY`, `INITIAL_PEEK`, `AWAITING_DRAW`, `AWAITING_DECISION`, `PENDING_DISCLOSURE`, `CARD_POWER`, `NORMAL_SNAP`, `SNAP_VALIDATION`, `AWAITING_SNAP_TRANSFER`, `CABO_DECISION`, `FINAL_SNAP`, `FINAL_REVEAL`, `FINISHED`. Exact enum representation/additional request substates are O14; the intermediate transfer and post-snap CABO behavior are not optional proposals.

Standard active budgets (`preset == 0`) are initial peek 15, action/draw/power together 40, normal snap 15, CABO decision 5, additional transfer selection 10 and final snap 60 seconds. Relaxed (`preset == 1`) uses 30/60/25/10/15/60. Demo (`preset == 2`, approved 2026-12-12 by the project owner because Sepolia ~12 s blocks and 5–26 s confirmation latency make 5–15 s windows unplayable) uses 30/90/45/30/30/90; `preset >= 3` reverts with `InvalidConfiguration()`. Early action completion starts snaps. Valid pending decryptions pause/resume remaining time; transfers pause the enclosing snap clock while a separate selector runs. Secure observability and bounded recovery duration/mechanics remain O04/T01.

## Common operation contract

- Inputs carry game/action/turn context and stable slot/instance context where relevant. Snaps must name expected discard version. Never accept a client plaintext identity/match/score/ownership claim as authority.
- Validate authorization, phase, deadline, occupancy and identity/version before admission. Invalid/stale requests cause no state change or gameplay penalty; valid wrong-rank snaps apply the approved penalties.
- Only one admitted snap is pending, in accepted blockchain transaction order. Block other snaps during validation/transfer. Public target publication and encrypted comparison resolution require verified results, not ordinary branching on encrypted booleans.
- Bind request/proof context to network/contract/game/action/turn/handle/result/version as supported by official APIs. Reject unrelated/reused results and duplicate effects. Retain contract computation access.
- Private outputs below describe authorized decryption results, never public Solidity plaintext returns/events. Event names are proposed; hidden values never appear in public payloads.
- Any account may submit a valid timeout after the applicable deadline; contract verifies eligibility, phase and legitimate pause/recovery context. A user Ready/callback is not automatically proof of private SDK completion.

## Lobby and setup operations

### `createGame`

- **Caller/phase/purpose:** prospective player creates a lobby; creator seating/start-authority details remain O14.
- **Inputs:** supported configuration and durations; no fee/token/funding input. **Outputs:** public game/configuration metadata, no private card.
- **Transition/events:** new `LOBBY`; draft `GameCreated`. **Failures:** invalid configuration/admission policy. **Async:** none for cards.

### `joinGame`

- **Caller/phase/purpose:** joining wallet, `LOBBY`, reserve a seat.
- **Inputs:** game/join context. **Outputs:** public seat/order; no private card.
- **Transition/events:** add seat while lobby; draft `PlayerJoined`. **Failures:** duplicate, started/full lobby (max four), invalid admission. **Async:** none.

### `startGame`

- **Caller/phase/purpose:** authorized starter under jointly agreed policy, `LOBBY`, with 2–4 participants.
- **Inputs:** game/readiness/config context, never chosen card identities or chosen starting seat. **Outputs:** public occupancy/starter/phase; only each viewer's bottom-two private results.
- **Transition/events:** sample four encrypted cards each, retain contract access, select uniform starter using verifiable on-chain randomness, enter simultaneous 15-second `INITIAL_PEEK`; draft `GameStarted`/`InitialPeekOpened`.
- **Failures/async:** insufficient players, repeat, unauthorized caller or failed sampling; encrypted generation/selective viewing required. Initial-peek exit is all Ready or deadline, with secure request/pause design O04/O14.

## Normal actions

### `drawCard`

- **Caller/phase/purpose:** active player in `AWAITING_DRAW`, draw once within the combined 40-second budget.
- **Inputs:** game/turn context. **Outputs:** public request/progress; identity private to active player.
- **Transition/events:** independent encrypted draw → `AWAITING_DECISION`; draft `CardDrawn` without plaintext. **Failures:** repeat/wrong caller/phase/expired context or sampler failure. **Async:** private viewing; valid pauses/recovery require secure O04 mechanism.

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
- **Failures/async:** wrong power/caller/target/reuse; private viewing with securely designed pending/completion flow O04/O14.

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
- **Failures/async:** same-player/empty/stale targets or wrong/repeated power; private results and secure completion/pause mechanics O04/O14.

### `queenSwap`

- **Caller/phase:** active player in eligible Queen continuation. **Inputs:** original bound pair/context, not new targets.
- **Outputs:** movement metadata only, no new recipient viewing access. **Transition/events:** exchange pair, consume power → `NORMAL_SNAP`; draft `CardsSwapped`/`PowerResolved`.
- **Failures/async:** missing/invalid bound context, changed pair/repeat; no new reveal, prior peek lifecycle must satisfy approved secure flow.

### `skipPower`

- **Caller/phase:** active player in skippable `CARD_POWER`/Queen continuation. **Inputs:** current context.
- **Outputs:** public skip/progress, no card value. **Transition/events:** close power → immediate `NORMAL_SNAP`; draft `PowerSkipped`.
- **Failures/async:** no power, wrong stage/repeat; no new decryption. Existing pending-request cancellation/recovery mechanics remain O04/O14.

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
- **Failures/async:** unfinished action/window/transfer or stale context; no new reveal. T02 retains exact no-draw/decision-expiry/continue-only routing as a technical clarification.

### `handleTimeout`

- **Caller/phase:** **any account** after applicable eligible deadline, with contract checks of phase, deadline and valid pauses/recovery.
- **Inputs:** game/stage/turn/request context. **Outputs:** public recovery/progress metadata; no unauthorized plaintext.
- **Transition/events:** retained no-draw skip, undecided-draw auto-discard, unused-power skip, expired window closure; transfer expiry randomly selects occupied snapper source, moves it into reserved hole without new ACL and resumes saved snap time. No forfeiture. Draft `TimeoutHandled` and resulting action/transfer events.
- **Failures/async:** early/wrong-phase/stale/already handled calls reject; auto-discard may require verified public disclosure and transfer fallback requires supported random selection. Secure bounded decryption recovery/exhaustion O04/T01 and T02 routing still need design.

### `finalizeGame`

- **Caller/phase:** after separate final snap closure and resolved gameplay, in eligible final-reveal context; exact non-timeout completion authorization O14. Deadline-resolution transactions are permissionless.
- **Inputs:** fixed final snapshot/request and appropriately bound reveal proofs through agreed entrypoints.
- **Outputs:** remaining public cards, signed totals and competition ranks/shared winners after verification; no token payout.
- **Transition/events:** `FINAL_REVEAL`; retry unresolved results only, retain verified data; after all required results, commit once → `FINISHED`. Draft `FinalRevealRequested`/`FinalRevealProgress`/`GameFinalized`.
- **Failures/async:** premature, unresolved gameplay, wrong snapshot, invalid/unrelated/replayed proof, overwritten verified result or duplicate finalization reject. Verified public decryption required; exact batching/completion ABI remains O14/F05.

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

These continuations are required capabilities, not independently approved signatures. A standard user call cannot arbitrarily announce decryption complete or extend a timer.

## Separate ERC-7984 mock cUSDT boundary

Latest O11 includes an additional Ethereum Sepolia mock cUSDT feature: confidential balance displays and standalone transfers, with B integration and A frontend. Use [ERC-7984](https://eips.ethereum.org/EIPS/eip-7984); its confidential balance/transfer amounts are represented through confidential references, not ordinary public balance values. Exact supported Zama types/proofs/signatures must be verified and jointly approved, not copied into the game interface spec as finalized APIs.

| Capability | Caller / inputs | Permitted outputs and lifecycle |
| --- | --- | --- |
| Test-token configuration/read | Verified Sepolia network/address supplied later; no address invented now | Public metadata and explicit test-only status; no real-fund/mainnet path |
| Confidential balance display | Authorized viewer and account/context through supported ACL/decryption flow | Private balance for permitted viewer, public pending/error metadata only |
| Standalone transfer | Authorized holder under agreed token policy; recipient, confidential amount/proof/context | Separate token transaction, confirmed actual result/authorized private updates; no game phase, entry or score transition |

These are feature requirements, not new Solidity function names or approved token ABI. Supply/access policy, address/source, proof/view permissions and transfer errors remain O11/O14/T03. No wagering, entry fees, staking, escrow or game-outcome payouts. No mainnet tokens or real funds. Sepolia ETH pays gas. No token holding or transfer is necessary to play, and no token functionality is implemented by this task.

## Joint review and handover

Approve remaining [technical blockers](DECISIONS.md#implementation-blocker-matrix) before affected implementation. Preserve finalized phases/outcomes while settling representations, secure completion, bounded recovery, capacity/sampling, selectors, retries and token configuration. A provides per-viewer UI fixtures and gameplay scenarios; B verifies contract/FHE mechanics. Integrate each feature progressively; mocks must not patch authoritative live state. All public events remain confidentiality-reviewed drafts until both developers agree.
