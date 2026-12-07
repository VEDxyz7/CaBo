# Draft contract interface

**PROVISIONAL — requires approval from both Developer A and Developer B.** These are conceptual operations, not Solidity signatures, ABI definitions, implemented functions or promises of a particular Zama API. See O14 in [DECISIONS.md](DECISIONS.md). All phases and event names below are proposals; rules and unresolved questions remain controlling.

## Shared model proposals

| Model | Suggested content | Visibility / constraints |
| --- | --- | --- |
| `GameId` | Unique game reference | Public; exact type TBD |
| `PlayerSeat` | Wallet, stable seat/order | Public; minimum two at start, MVP two to four proposed; bounds O07 |
| `CardIdentity` | Rank and suit, convertible to signed value | Encrypted while hidden; 52 possible identities; encoding TBD |
| `CardInstanceId` | Distinct occurrence reference | Must distinguish unlimited identical identities; public exposure/tracking review required |
| `SlotRef` | Player/seat plus stable slot ID | Public occupancy; no compaction; expanded-slot allocation TBD |
| `EncryptedCard` | Encrypted identity reference and contract access | Not plaintext and not automatically readable by owner |
| `TurnContext` | Turn sequence, active seat, phase, deadline | Public; stale actions must be rejected |
| `DiscardTarget` | Verified public identity plus target sequence/reference | Public; absent initially; old versions invalid for snaps |
| `PowerContext` | Eligible power, selected pair if applicable, progress | No unauthorized plaintext; exact target visibility reviewed before approval |
| `PendingAction` | Action/request ID, game/turn, handles, expected result kind, lifecycle | Binds proofs and prevents replay; deadline policy O04 |
| `CaboContext` | Caller and remaining final-turn schedule | Public; exactly one final turn for each other player |
| `GameResult` | Final remaining cards, signed totals, rankings | Public only after final reveal; ties O06 |

Proposed phase vocabulary: `Lobby`, `InitialPeek`, `AwaitDraw`, `AwaitDecision`, `PendingDisclosure`, `Power`, `NormalSnap`, `FinalSnap`, `FinalReveal`, `Finished`. Additional pending substates will be required for some FHE operations. CABO modifies the final-turn schedule; its exact permitted call phase is O03.

## Common operation contract

- **Inputs:** mutating operations identify their game and relevant current action/turn context. Use occupied slot and card-instance references where needed; exact version fields are O14. Never trust a client-supplied plaintext identity, score, match boolean or ownership claim.
- **Authorization:** enforce wallet membership, active-player privileges and explicit viewing permission in the contract. Getters cannot keep public storage secret through caller checks alone. Public metadata remains observable.
- **Results:** a transaction receipt or event conveys public progress, not a private card. Private values are obtained through an authorized decryption flow. Output entries below describe logical results rather than Solidity return tuples.
- **Verification:** contract retains encrypted computation access. A proposed pending/complete lifecycle binds each decryption proof to the intended chain/contract, game, action, handle/result kind and applicable state. Follow exact official proof-verification requirements during implementation.
- **Failures:** reject wrong game/phase/caller, stale context, empty or mismatched targets, duplicate consumption and replay. Expired actions follow the approved timeout policy rather than an invented generic rule. Reverts must not partially apply a gameplay outcome.
- **Events:** names below are draft public metadata events. Never include hidden identities or private peek values. `DiscardPublished`, snap outcome details and `GameFinalized` may contain only appropriately verified public results. Pending-request completion/recovery operations and events still need design under O04/O14.

## Lobby and setup

### `createGame`

- **Purpose / caller / phase:** create a lobby; a prospective player; no existing game required. Creator seating policy is part of O14.
- **Inputs:** proposed configuration such as allowed turn-duration mode and supported capacity, subject to O07/O10. No monetary amount.
- **Public / private outputs:** game ID, configuration and lobby metadata; no cards or private results.
- **Transition / events:** create `Lobby`; proposed `GameCreated`. **Failures:** unsupported configuration or invalid membership policy. **Async:** no card decryption required.

### `joinGame`

- **Purpose / caller / phase:** add a player to a `Lobby`; joining wallet.
- **Inputs:** game ID and any approved join parameters; room admission policy remains part of O14.
- **Public / private outputs:** seat, membership and order; no hidden card result.
- **Transition / events:** append a seat while retaining `Lobby`; proposed `PlayerJoined`. **Failures:** duplicate membership, started game, capacity/admission violation. **Async:** no decryption required.

### `startGame`

- **Purpose / caller / phase:** begin a lobby with at least two players; who may start is not finalized in O14.
- **Inputs:** game ID and agreed readiness/configuration context.
- **Public / private outputs:** occupancy, initial phase and random starter once established; bottom-two results only through each player's authorized private flow; top two stay hidden.
- **Transition / events:** generate four independent encrypted cards per player, retain contract access, authorize bottom-two peeks, enter `InitialPeek`; proposed `GameStarted` and setup-progress metadata. **Failures:** insufficient players, repeated start, unauthorized starter, setup/randomness failure. **Async:** encrypted randomness and selective user decryption required; initial-peek completion O12 and algorithm O08 are open.

## Normal turn

### `drawCard`

- **Purpose / caller / phase:** draw once; active player in `AwaitDraw`.
- **Inputs:** game ID and turn context.
- **Public / private outputs:** draw/action progress metadata; card identity privately accessible only to active player, with contract computation access retained.
- **Transition / events:** create independent encrypted draw and move toward `AwaitDecision`; proposed `CardDrawn` without plaintext. **Failures:** duplicate draw, wrong player/phase, invalid timing, random-generation failure. **Async:** encrypted generation and private decryption; delayed view and expiry O04/O08/O10.

### `discardCard`

- **Purpose / caller / phase:** directly discard the current draw; active player in `AwaitDecision`.
- **Inputs:** game ID and pending draw/action reference; any later proof submission shape is O14.
- **Public / private outputs:** verified public discard identity and target; no additional private result.
- **Transition / events:** enter `PendingDisclosure`; only after proof verification accept target and enable eligible optional power or `NormalSnap`. Proposed `DiscardRequested`, then `DiscardPublished`. **Failures:** no draw, duplicate consumption, invalid/stale proof or action. **Async:** proof-verified public decryption required before target acceptance.

### `replaceCard`

- **Purpose / caller / phase:** place draw in one occupied own slot; active player in `AwaitDecision`.
- **Inputs:** game ID, draw/action reference and occupied own `SlotRef`/instance context.
- **Public / private outputs:** verified displaced-card discard and occupancy/movement metadata; incoming card stays private under existing draw permission.
- **Transition / events:** pending displaced-card publication, then complete replacement in the same slot and enter `NormalSnap`; displaced card grants no power. Proposed `ReplacementRequested`, `CardReplaced`, `DiscardPublished`. **Failures:** empty/foreign slot, stale instance, consumed draw, invalid proof. **Async:** displaced-card public reveal and verification required; commit/locking details are O14.

## Optional powers

Each operation below additionally requires an eligible **directly discarded drawn card**, a current unconsumed power context and valid occupied targets. Replaced and snapped cards never authorize these powers.

### `peekOwnCard`

- **Purpose / caller / phase:** use 7/8 power; active player in `Power`.
- **Inputs:** game ID, power context, one occupied own slot/instance.
- **Public / private outputs:** power-progress metadata; selected identity privately to active player only, not an ordinary public function result.
- **Transition / events:** grant authorized access, resolve/consume power and proceed toward `NormalSnap`; proposed `PeekAuthorized`, `PowerResolved`. **Failures:** wrong power, foreign/empty target, reuse. **Async:** private user decryption; whether completion/acknowledgement is tracked is O04/O14.

### `peekOpponentCard`

- **Purpose / caller / phase:** use 9/10 power; active player in `Power`.
- **Inputs:** game ID, power context and one occupied opponent slot/instance.
- **Public / private outputs:** authorization metadata; identity privately to active player only.
- **Transition / events:** authorize peek and consume power toward `NormalSnap`; proposed `PeekAuthorized`, `PowerResolved`. **Failures:** own, empty or stale target; wrong/reused power. **Async:** private decryption, with pending completion/timeout policy undecided.

### `blindSwap`

- **Purpose / caller / phase:** use Jack power; active player in `Power`.
- **Inputs:** two occupied slot/instance references belonging to different players; either may be caller's.
- **Public / private outputs:** reviewed movement metadata; no newly revealed identity and no new recipient viewing permission.
- **Transition / events:** exchange ownership/slot references, consume power, proceed toward `NormalSnap`; proposed `CardsSwapped`, `PowerResolved`. **Failures:** same player, empty/stale slots, wrong/reused power. **Async:** no new card decryption required; retain contract access and prior permissions as supported by verified APIs.

### `queenPeek`

- **Purpose / caller / phase:** use Queen to privately view a pair; active player in `Power` before Queen peek.
- **Inputs:** two occupied cards from different players; either may be active player's.
- **Public / private outputs:** pair/context authorization metadata subject to tracking review; both identities privately to active player only.
- **Transition / events:** bind pair to power context, grant private access, enter pending/optional-swap substage; proposed `QueenPeekAuthorized`. **Failures:** same player, missing/stale target, wrong/repeated power. **Async:** two private results, whose completion and expiry handling are O04/O14.

### `queenSwap`

- **Purpose / caller / phase:** optionally exchange the previously peeked Queen pair; active player in eligible Queen continuation.
- **Inputs:** game ID and bound Queen context, not an arbitrary new pair.
- **Public / private outputs:** reviewed movement metadata; no new private result or automatic access for recipients.
- **Transition / events:** swap that pair, consume power, proceed toward `NormalSnap`; proposed `CardsSwapped`, `PowerResolved`. **Failures:** no eligible completed peek context, changed pair/state, repeat. **Async:** earlier private peek completion must be handled by approved policy; swap itself needs no new reveal.

### `skipPower`

- **Purpose / caller / phase:** decline an optional power or Queen swap; active player in a skippable `Power` substage.
- **Inputs:** game ID and power context.
- **Public / private outputs:** skip/progress metadata; no new card result.
- **Transition / events:** close power and enter `NormalSnap`; proposed `PowerSkipped`. **Failures:** no skippable power, wrong/stale stage, duplicate closure. **Async:** no new decryption; outstanding-request behavior is O04.

## Snapping

Proposed P01: only one unresolved snap at a time. O05 must settle eligibility, ordering, stale targets, locking and expiry. The current verified target must exist. The comparison result is encrypted; its handling cannot assume an ordinary Solidity boolean.

### `snapOwnCard`

- **Purpose / caller / phase:** throw one own card against current rank; eligible player (including CABO caller) during `NormalSnap` or `FinalSnap`.
- **Inputs:** game ID, current target context/version, occupied own slot and card instance.
- **Public / private outputs:** verified thrown identity, correctness and new target; penalties stay encrypted and unseen even to their recipient.
- **Transition / events:** resolve comparison and thrown-card proof; remove own card and leave hole; on wrong snap add two independent unseen penalties; accept thrown card as new target in either case; stay in window if permitted by clock. Proposed `SnapRequested`, `SnapResolved`, `DiscardPublished`, `PenaltyAssigned` on wrong snap. **Failures:** absent/stale target, empty/foreign/consumed card, competing pending action under adopted policy, invalid proof. **Async:** encrypted rank comparison, verified public result and thrown-card publication; wrong snap also encrypted random generation. O04/O05/O08 govern recovery.

### `snapOpponentCard`

- **Purpose / caller / phase:** throw an opponent's card; eligible nonempty-hand player during `NormalSnap` or `FinalSnap`.
- **Inputs:** game ID, target context/version, occupied opponent slot/instance; transfer-source selection and its timing remain O01–O02, so no final argument list exists.
- **Public / private outputs:** verified thrown identity, correctness, new target, occupancy and required transfer/penalty metadata; no automatic recipient access to transfer or penalties.
- **Transition / events:** remove thrown opponent card; if correct, transfer one snapper card into that vacated slot and leave source hole; if wrong, leave opponent hole, transfer none and add two unseen penalties to snapper. Both outcomes publish throw as target. Proposed `SnapRequested`, `SnapResolved`, `DiscardPublished`, `CardTransferred` or `PenaltyAssigned`. **Failures:** empty snapper hand, own/empty/stale target card, invalid source under approved policy, stale discard, pending-action conflict, bad proof. **Async:** same comparison/publication/randomness requirements as own snap; all-or-nothing gameplay commitment and failure recovery need O14 design.

## Turn progression and endgame

### `callCabo`

- **Purpose / caller / phase:** once-only final-round call by active player after their turn actions; exact phase relative to `NormalSnap` remains O03.
- **Inputs:** game ID and turn context.
- **Public / private outputs:** caller and final-turn schedule; no private result.
- **Transition / events:** set caller, prevent further caller turns, schedule exactly one final turn for every other player in cyclic order; proposed `CaboCalled`. **Failures:** already called, nonactive caller, premature or late call under approved timing. **Async:** no new decryption; cannot bypass unresolved required action processing.

### `endTurn`

- **Purpose / caller / phase:** close a completed normal turn and advance; proposed active player or permissionless resolver once conditions hold, requiring O14 approval. Closing conditions and early-window behavior are O10.
- **Inputs:** game ID and completed turn context.
- **Public / private outputs:** next seat/phase/deadline or final-window state; no private card result.
- **Transition / events:** advance cyclic order or final-turn roster; after last noncaller final turn's normal snap stage, enter separate `FinalSnap`. Proposed `TurnEnded`, `TurnStarted` or `FinalSnapOpened`. **Failures:** unfinished required action, open window not closable, pending request or stale context. **Async:** no new reveal in ordinary progression; pending actions must follow O04.

### `handleTimeout`

- **Purpose / caller / phase:** advance an expired actionable phase; permissionless resolver proposed, not finalized. Needs an actual transaction.
- **Inputs:** game ID and expired phase/turn/request context as approved.
- **Public / private outputs:** timeout/progress metadata; an automatic discard becomes public only after verified reveal; no new private penalty/peek exposure.
- **Transition / events:** skip no-draw turn, auto-discard undecided draw, skip unused powers, or close expired normal/final window; no AFK forfeiture. Proposed `TimeoutHandled` plus resulting action/phase events. **Failures:** not expired, stale/handled context, invalid request completion. **Async:** auto-discard may require public decryption; all pending-request expiry cases are O04/O10, not resolved by this operation name.

### `finalizeGame`

- **Purpose / caller / phase:** complete results after separate final window closes; permissionless resolver proposed. Eligible states are final-window closure and `FinalReveal`, exact split O14.
- **Inputs:** game ID, final-state context, and appropriately bound reveal proof material through a mechanism still to be designed.
- **Public / private outputs:** all remaining identities, signed totals and approved rankings; no still-hidden final hand cards after completion.
- **Transition / events:** enter/continue `FinalReveal`; only after all required proofs verify publish authoritative scores and enter `Finished`. Proposed `FinalRevealRequested`, `GameFinalized`. **Failures:** premature closure, unresolved gameplay action, missing/invalid/replayed proof, stale final snapshot, repeated completion. **Async:** verified public decryption required; batching/retry/partial-reveal recovery and tie convention remain open design dependencies.

## Read operations

### `getGameState`

- **Purpose / caller / phase:** read public game state; any reader, any existing-game phase.
- **Inputs:** game ID; pagination/filter detail O14.
- **Public / private outputs:** seats, active player, phase, deadlines, occupancy/counts, verified top discard, CABO context, pending public progress and finalized results; no hidden identities or private peek results.
- **Transition / events:** none; view/read operation. **Failures:** unknown game or invalid query shape. **Async:** no decryption required for public projection; frontend may need fresh reads while requests are pending.

### `getPlayerHand`

- **Purpose / caller / phase:** read hand topology and permitted encrypted references; public metadata may be read by anyone in any existing-game phase.
- **Inputs:** game ID, player/seat and proposed pagination.
- **Public / private outputs:** stable occupied/empty slots and counts; any encrypted-reference exposure needs tracking review. Plaintext private values are a separate explicitly authorized decryption flow, **not an owner-wide hand getter**. Final cards are public only after final reveal.
- **Transition / events:** none. **Failures:** unknown game/player or invalid query. **Async:** read itself needs no public decryption; authorized private viewing may independently require user decryption. Wallet ownership of a hand does not authorize every card.

## Frontend and contract responsibilities

The frontend signs user intent, shows pending states, requests only authorized private values, displays errors and restores confirmed state after reconnection. It must not pass unverified client results as authority. The contract enforces all rules, ACLs, instance/slot integrity, deadlines, CABO schedule and proof acceptance. The relayer and proof-completion path do not replace these checks.

Both developers must settle O01–O05/O10/O12/O14 before depending on affected signatures. Approve event payloads with a confidentiality review; define idempotence, request identifiers, replay domain, completion permissions, error reporting and behavior after partial failure. No exact completion ABI or SDK call is chosen in this document.
