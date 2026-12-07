# Security and confidentiality

Status: requirements and threat model, **not an audit or implemented protection**. No contracts or application exist yet. Resolve related open decisions in [DECISIONS.md](DECISIONS.md) before implementing the affected flow. Verify exact FHE types, ACL operations, randomness and proof-verification APIs against [official Zama documentation](https://docs.zama.org/protocol).

## Assets and threat model

Protect hidden card identities, authorized peek results, draw privacy, game-state integrity, fair sampling, correct scores and game liveness. The MVP has no player funds, deposits, stakes, escrow or monetary payout to protect. Sepolia testnet ETH is needed for gas only.

Assume players can inspect transactions, public storage, events, encrypted handles, browser state, logs and source code; submit arbitrary calls outside the UI; use multiple wallets; retry or reorder transactions; and retain/share information they have learned. A player may act maliciously, go AFK, disconnect or refuse to help progress the game. Requests and relayer responses may be delayed or fail. Permissioned decryption does not prevent an authorized player from sharing plaintext with someone else.

The final system relies on the selected Zama protocol, network and proof-verification security assumptions. Document those assumptions after version/API verification; do not claim stronger guarantees or a completed security assessment now.

## Public/private boundary

| Public information | Private until authorized reveal |
| --- | --- |
| Game ID, wallets/seats, active player and phase | Initially unseen cards |
| Turn deadlines, occupied/empty slots and card counts | Bottom-two initial peek results |
| Verified discard identity and current snap target | Privately drawn card |
| CABO caller and final-turn progress | Own/opponent peek results and Queen pair values |
| Final cards, signed scores and rankings after reveal | Unrevealed penalty cards |

Only the top discard is the current snap target; prior public reveals cannot become secret again. Events, APIs, telemetry, error messages, caches and frontend stores must not leak unauthorized plaintext. Public metadata may legitimately reveal activity without revealing identity; event payloads still need review for inference and tracking.

## Ownership versus decryption permission

The contract must retain computation access to every encrypted card it needs to manipulate or score. A player's ownership of a card determines its hand and final score, not permission to decrypt it.

- Initial setup authorizes bottom-two cards only, never the top two or full hand.
- Draw grants viewing access to the active player for that draw only.
- 7/8, 9/10 and Queen powers grant only the explicitly allowed viewer/target access.
- Blind swaps exchange ownership/slot references without new recipient viewing access.
- A correct opponent snap transfers a face-down card without new recipient access.
- Penalty cards must not become readable merely because they are assigned to a recipient.
- Previously granted access may persist. Prior knowledge cannot be erased; a UI turning a card face down is not permission revocation or forgetting.

Evaluate exact ACL lifetimes and persistence through verified APIs. Do not promise revocation that the selected mechanism cannot enforce. If public handles or stable references allow tracking a previously known card through a swap, document the consequence and evaluate whether it exceeds intended memory mechanics. No unreviewed rerandomization or handle-hiding solution is assumed.

## Authoritative state and transaction ordering

The contract, not the UI or local engine, validates membership, active turn, phase, occupied slot, instance identity, power eligibility, current target and deadline. The same card cannot be removed twice or used as both a committed old instance and a new slot occupant.

Proposed controls, subject to O14, include game/turn/action sequences, target versions and explicit pending-action states. Reject stale targets rather than comparing to a discard that has already changed. Bind Queen swap to the original peeked pair. Do not let a second draw, repeated power, repeat CABO or duplicate timeout apply twice.

Sequential snap processing is proposed (P01), not settled. O05 must define accepted ordering, pending reservations, failure recovery and expiry. Transaction order may advantage one player; the implementation must not promise simultaneous fairness. A caller or front-runner must not be able to use stale proofs to remove another instance, steal a private peek or overwrite a newer target.

An incorrect but accepted snap is a game action with penalties and a new discard; a rejected invalid/stale call is not a wrong snap. Preserve this distinction in contract logic, tests and UI.

## Asynchronous decryption and proof verification

- Treat encrypted rank comparisons as encrypted results, never ordinary Solidity booleans.
- A client-supplied identity or match claim is not authoritative. Verify public decryption results using the official mechanism before publishing a discard as the next target or applying a dependent snap outcome.
- Bind each request and result to the intended contract/network, game, action, encrypted handles/result type and valid state, in accordance with the protocol's verification format. Never invent a substitute proof scheme.
- Prevent old result reuse across actions, games, card instances, turns or final snapshots; reject consumed, mismatched and invalid proofs. Define safe retries without repeated side effects.
- Do not grant a private viewer general authority to publish arbitrary hidden cards. Public-decryption eligibility itself must follow the game lifecycle.
- Authoritative final scoring waits for the required verified final reveals. Partial, failed or late reveal recovery requires explicit design; a frontend total is not a contract result.

Exact request/completion entrypoints, allowed completion callers, atomic state commitment and cancellation are O14. Pending requests at timeout are O04. Until these are decided, neither a callback name nor a timer implies a finalized protocol.

## Randomness and scoring fairness

All opening cards, draws and penalties must be independent samples uniformly distributed across 52 identities with unlimited duplicates. The starting player must also be random, with its exact implementation documented before coding. Players must not supply a favorable identity or choose among revealed candidates.

Simple modulo reduction of an incompatible random range may be biased. O08 must specify the encrypted sampling method, retry limits, exhaustion behavior and recovery after examining supported APIs and costs. Never silently fall back to biased mapping or publicly reveal rejected hidden candidates. Check whether retries, failure signals or timing leak information or enable selective aborts. Distribution tests complement analysis; they do not prove cryptographic fairness.

Score red Kings as -2 and black Kings as 13; use a representation that preserves signed totals without underflow, overflow or unsigned reinterpretation. Practical hand-size bounds O07 affect arithmetic and gas assumptions. Tie ranking is O06; do not implement an arbitrary tiebreaker.

## Timeouts and liveness

The standard 60-second clock includes action, optional power and normal snapping; the demo turn is configurable to 20 seconds. The separate final window normally lasts 60 seconds. Do not silently allocate a fresh 60 seconds to each normal subphase.

AFK behavior is skip if no draw, discard an undecided draw, skip unused powers and close expired windows, without automatic forfeiture. The automatic discard still requires verified publication. Smart contracts need a transaction to progress after expiration; no timer runs by itself.

Specify who can submit progression transactions, transaction cost expectations and how the UI offers recovery. A permissionless timeout/finalization caller is only proposed. Test with the active player disconnected. O04/O10 must resolve pending decryptions, minimum remaining snap opportunity, early completion and late proofs without locking the game indefinitely or revealing unrelated cards. Practical limits must address penalty expansion and final-reveal cost; do not silently cap hands in violation of the rules.

## Frontend and operational handling

- Keep public state, private knowledge and pending requests distinct. Key private results to the correct game/wallet/card instance, not a slot that may now hold another card.
- On reconnection or account/network change, restore confirmed state and prevent one wallet's private values from appearing in another wallet's view. Specify cache lifecycle before implementation.
- Display wallet rejection, reverted transaction, delayed decryption and pending publication clearly. Never show a speculative identity as confirmed public state.
- Test all player perspectives in mock mode; hidden test data must not reach unauthorized player-facing projections. Local plaintext fixtures are not real confidentiality.
- Never create or expose private keys in repository files, screenshots, demos or logs. Use reviewed placeholder-only environment examples. `.gitignore` helps but does not detect every secret.
- Do not fabricate addresses or credentials. Record real deployment/network details only after actual deployment and verification in the approved phase.

## Required future security and gameplay scenarios

These are acceptance requirements for later implementation, not tests run in this initialization task.

| Area | Required scenarios |
| --- | --- |
| Initial access | Bottom-two authorized only; top-two and other hands denied; unrelated wallet denied; delayed initial peek follows O12 |
| Draw access | Only active draw viewer; no second draw; outsider/other player cannot decrypt |
| Powers | Correct rank gating; skip every power; reject same-player Jack/Queen pairs, empty targets and repeated powers; Queen swaps only peeked pair |
| Permission transfer | Blind swap and snap transfer grant no new access; prior allowed knowledge may persist; recipient cannot read an unknown transfer |
| Normal actions | Replace occupied own slot only; displaced power does not activate; empty hand can only discard draw |
| Snap outcomes | Correct/wrong × own/opponent matrix; right transfers/holes; two unseen penalties on wrong; empty-hand opponent snap denied; snapped power never activates |
| Snap sequencing | No target initially; every accepted throw updates target; rank ignores suit; sequential chains; stale/duplicate/competing attempts follow approved policy |
| Proofs and replay | Invalid, altered, wrong-handle, wrong-game, wrong-action, old-state and reused results rejected; repeated completion has no duplicate effects |
| Timeouts | No-draw skip, undecided-draw discard, unused-power skip, normal/final closure, no forfeiture; pending and late proofs follow approved O04 policy |
| CABO | Own-turn/once-only restriction, approved call timing, caller never turns again but can snap, exactly one turn per other seat, distinct final window |
| Scoring | Empty hand 0; red King -2; black King 13; negative totals; ties per O06; only remaining owned cards count |
| Slots and capacity | Holes never compact; duplicate identities remain distinct; expanded penalties preserve earlier slots; approved limit behavior and finalization cost |
| Randomness | Document distribution analysis and exhaustion policy; independence for opening/draw/penalty generation; no player-chosen outcomes |
| Liveness and UX | Disconnect, reconnect, wallet rejection, wrong network, delayed relayer, failed proof, resolver retry and lost event synchronization |
| Information leakage | Events, browser state, logs, APIs and mock projections; public handle/transition tracking; account-switch cache isolation |
| Abuse | Intentional wrong opponent snap, collusion, ordering advantages and repeated costly actions; record residual risks without changing rules silently |

## Known limitations and open risk

No implementation has been validated or audited. Local prototypes cannot enforce adversarial secrecy. Public occupancy, timing, transactions and movement can expose metadata. Authorized users can remember and share cards. Network/relayer latency and gas funding affect liveness. Infinite logical hands need practical implementation limits that remain undecided. Intentional wrong opponent snaps may be strategically abusive under the established rule. FHE does not solve transaction ordering, UI integrity, human collusion or forgetting.

Complete the FHE proof of concept and unauthorized-wallet tests early; do not defer feasibility or confidentiality validation until frontend integration.
