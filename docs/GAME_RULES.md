# CABO game rules

> **Integration status — 2026-12-14:** [Current capabilities and evidence](../frontend/INTEGRATION_STATUS.md) supersede historical implementation-status statements below. Practice is implemented; PR #4 frontend resources and deployment JSON are integrated without Solidity/ABI changes. Real Sepolia reads, shared table/results and scoped initial private views are connected. Mandatory staking/payouts in the deployed contract block free-to-play gameplay, so all application game transactions (including timeout/reveal/recovery writes) remain disabled. Sepolia ETH pays blockchain gas; local practice needs none. The original gameplay rules and unresolved security findings remain in force.


> **Practice scope update — 2026-12-11:** The user explicitly authorized a complete local TypeScript engine for offline, free-to-play bot matches. Earlier no-TypeScript-engine language below remains applicable to authoritative on-chain gameplay, not this separate practice mode. Approved gameplay semantics remain unchanged. Practice-only conventions and current implementation evidence are in [the practice guide](../frontend/PRACTICE.md); historical implementation-status statements below are not current verification.

Status: canonical approved gameplay specification. Local practice is implemented as a separately authorized TypeScript engine. Solidity/FHE is authoritative for Sepolia games; its funding dependency remains incompatible with these free-to-play rules. [DECISIONS.md](DECISIONS.md) separates policy from technical remainders.

## 1. Objective, players and setup

Finish with the lowest signed remaining-hand total. An empty hand scores zero; negative totals are valid. Equal scores share standard competition ranks (1, 1, 3, 4). Multiple players may win. The CABO caller receives no advantage or tiebreaker.

- MVP minimum players: 2; maximum: 4.
- Starting hand: four face-down cards in a 2×2 grid. Minimum hand size: zero.
- Maximum hand size remains a technical discussion, not an approved cap. Never silently cap hands or drop penalties that exceed a cap.
- Select the starter uniformly among participants using verifiable on-chain randomness. The room creator cannot choose. Subsequent turns follow fixed cyclic seat order, excluding the CABO caller from further turns.
- Discard starts empty. No snapping without a valid verified target.

### Initial peek — finalized O12

Deal four encrypted cards per player, retaining contract computation access. Begin a simultaneous 15-second initial peek phase. Each player may privately view only their bottom two cards and click Ready after viewing them. Begin normal play when all players are ready or the initial peek deadline expires. Hide all cards in the UI; the random starter begins.

Ready is a player acknowledgement, not automatic proof of private SDK completion. Temporary face-up UI visibility, cryptographic permissions and acquired knowledge are distinct: turning cards face down does not revoke access or erase memory. Valid pending-decryption pauses require the secure mechanism still to be designed under O04/O14.

## 2. Infinite deck and stable slots

Every opening, drawn and penalty card is independently and uniformly sampled from the 52 rank-and-suit identities: each has probability **1/52**. Unlimited duplicates are allowed; there is no finite shoe, depletion or recycling. Distinguish each card occurrence even if identities match. Developer B must finalize the encrypted sampler and retry-exhaustion behavior; no biased fallback is allowed.

Slots have stable identities. Removal leaves a hole until a rule explicitly fills it. Never compact or reorder a hand. Normal replacement fills the selected occupied slot; a correct opponent snap fills the opponent hole through the later transfer.

### Penalty allocation — finalized F01 policy

Two penalties fill existing empty slots first. If there are insufficient holes, append only the additional slots required. If all slots are occupied, append two. Preserve every occupied slot position. Penalties remain hidden and grant no automatic recipient decryption permission.

Multiple-hole order must be deterministic. **Ascending slot index is proposed and awaits confirmation.** Empty slots are stable positions, not a prohibition on this explicit refill rule.

Only the top discard is displayed as the current target. Earlier public reveals remain observable in blockchain history.

## 3. Card values

| Card | Value |
| --- | ---: |
| Ace | 1 |
| 2–10 | Face value |
| Jack | 11 |
| Queen | 12 |
| Black King: Spades or Clubs | 13 |
| Red King: Hearts or Diamonds | -2 |

Suit affects King scoring, never snap rank matching.

## 4. Normal turn order

1. Draw one random card and privately view it.
2. Discard the draw or replace an occupied own slot.
3. Use or skip an eligible optional power.
4. Complete normal snapping, including pending validation/transfer resolution.
5. Call CABO or continue in the post-snap decision stage.
6. Advance, or open the separate final snap window after the last final turn.

| Action | Result | Power eligibility |
| --- | --- | --- |
| Direct discard | Draw becomes verified public top discard | May use its power or skip |
| Replace occupied own slot | Draw enters that slot; displaced card becomes verified public discard | Displaced card activates no power |

An empty-hand player can only discard the draw. Replacement cannot target an empty or opponent slot. Verify public disclosure before accepting a target. CABO cannot be called before/during normal snaps, during pending validation/transfer, or after the next turn begins.

## 5. Optional powers

Only directly discarded drawn cards activate powers. All powers may be skipped; displaced and snapped cards activate none.

| Discarded draw | Power | Targets |
| --- | --- | --- |
| 7 or 8 | Privately peek at one own card | One occupied own slot |
| 9 or 10 | Privately peek at one opponent card | One occupied slot belonging to another player |
| Jack | Blind-swap two cards | Two different players; either may be active; no new reveal |
| Queen | Privately peek at two cards, then optionally swap that pair | Two different players; either may be active |
| Ace–6 and Kings | None | Continue to normal snaps |

Results are private to the authorized viewer. Queen swap is bound to the peeked pair. Invalid/empty targets are rejected without state changes or gameplay penalties; powers can be skipped.

## 6. Ownership and viewing permission

Ownership determines hand membership and final scoring, not permission to view.

- Retain contract computation access to encrypted cards.
- Authorize only rule-permitted initial bottom-two peeks, draws and power peeks; never a whole hand solely through ownership.
- Swaps and snap transfers move ownership/slot references without new recipient viewing permission.
- Prior permissions may persist; prior knowledge cannot be erased.
- Penalty recipients receive no automatic viewing permission.

Public encrypted handles and movements may enable tracking; encryption does not conceal all metadata.

## 7. Sequential snapping — finalized O05

During normal or final snaps, eligible players may throw an occupied selected card matching the **current verified discard rank**; suit is irrelevant. Process requests sequentially in accepted blockchain transaction order. Discard states have monotonically increasing versions; a snap references the expected version. Validate occupancy and card identity/version before accepting it.

Reject invalid/stale requests without state changes or gameplay penalties. They are not incorrect rank matches. Block other snaps during pending validation and opponent transfers. Encrypted comparison results are not ordinary Solidity booleans; use a proof-verified resolution path.

| Accepted snap | Thrown-card/opponent outcome | Snapper outcome |
| --- | --- | --- |
| Correct own | Remove own card; publish it as top discard | Source slot empty |
| Correct opponent | Remove opponent card; publish it; enter `AWAITING_SNAP_TRANSFER` | Choose and transfer an occupied own card afterward |
| Incorrect own | Remove thrown own card; keep it face up as top discard | Two unseen independent random penalties |
| Incorrect opponent | Remove opponent card; keep it face up as top discard; opponent hole stays empty | Two unseen independent random penalties; no transfer |

Every accepted throw becomes the new discard and advances its version, correct or not. Multiple consecutive snaps are allowed against the then-current version. Snapped cards activate no power. Intentional wrong snaps are accepted under current rules and assessed during gameplay testing; no unapproved mitigation or forfeit.

### Correct opponent snap — finalized O01/O02

1. A nonempty-hand snapper selects an opponent occupied slot and submits against the expected discard version. No transfer source is selected before validation.
2. Validate rank and verify public disclosure. If correct, discard the opponent card and enter `AWAITING_SNAP_TRANSFER`, retaining the vacated destination and snap context.
3. Block other snaps and pause the remaining snap-window clock. Give the snapper an **additional 10-second selection window** to choose an occupied own card.
4. Transfer it face down into the opponent hole; leave its source empty. Change ownership without new recipient decryption permission.
5. On selection expiry, any account may submit a valid timeout transaction. The contract randomly selects an occupied own card and transfers it with the same invariants.
6. Resume the **remaining** normal/final snap time, never a fresh full window.

Empty-hand opponent snaps are disallowed. Incorrect snaps have no transfer phase. Exact timeout randomness and pending-request recovery are technical work; do not replace random selection with an unapproved deterministic choice.

## 8. CABO and endgame — finalized O03/O06

CABO is callable once per game by the active player only **after normal snaps and before the next turn**, in the five-second CABO-or-continue stage. The caller gets no further turns but may snap. Every other player receives exactly one final turn in cyclic order, with normal actions, powers and snaps.

After the last final turn completes, open a separate **60-second final snap window**, also supporting sequential validation and transfer windows. After it closes and pending gameplay resolves, freeze the remaining ownership/slot snapshot for public final reveal. Verify all remaining identities, calculate signed totals, and rank lowest first.

Ties use **1, 1, 3, 4** competition ranking. All lowest-score players win; caller status grants no advantage. Empty hand is zero, not an automatic early win.

Retry unresolved final reveals without altering verified results. Prevent duplicate finalization, inconsistent scores and unrelated-proof replay. Commit authoritative final scores/rankings only after all required results verify.

## 9. Clocks, pauses and AFK handling

| Stage | Standard active gameplay duration |
| --- | --- |
| Simultaneous initial peek | 15 seconds; may end when all Ready |
| Draw + discard/replace + optional power together | Maximum 40 seconds |
| Normal snap window | 15 seconds |
| CABO or continue | 5 seconds |
| Correct opponent-snap transfer selection | Additional 10 seconds per transfer |
| Separate final snap window | 60 seconds |

Start snaps immediately after early action/power completion; do not add unused action time to snaps. The standard base turn maximum is 60 seconds **excluding approved pauses and additional transfer windows**, not a wall-clock bound. Presets: `0` Standard (`15/40/15/5/10/60`), `1` Relaxed (`30/60/25/10/15/60`), and `2` Demo (`30/90/45/30/30/90`, approved 2026-12-12 by the project owner because Sepolia ~12 s blocks and 5–26 s confirmation latency make 5–15 s windows unplayable).

Valid pending decryption pauses the relevant clock; verified completion resumes its remaining budget. Transfers pause the enclosing snap clock while the separate selection clock runs. Apply valid decryption pauses securely if relevant during a transfer; never double-count nested pauses or restart saved budgets.

Require bounded pending-operation recovery. Exact recovery duration follows Sepolia latency tests. Developer B must securely verify initiation/completion/recovery; clients cannot arbitrarily pause or extend deadlines. **Private SDK completion is not automatically observable by the contract**. Ready/user claims alone do not prove it.

Retain AFK outcomes: no draw means skip turn; undecided draw means auto-discard; skip unused powers as appropriate and close expired windows; no automatic forfeiture. Auto-discard still needs verified publication. Precise no-draw skip routing and post-snap decision-expiry edges remain clarification T02; no new default branch is selected here.

Any account may submit timeout resolution after the applicable deadline. The contract checks eligibility, phase and deadline including legitimate pause/recovery state. Time passing does not execute a contract automatically.

## 10. Gameplay examples

- **Power gating:** directly discard a drawn 7 to optionally peek at an own card. Replace a slot with that 7 and displace a Queen: no Queen power.
- **Wrong versus stale:** target 8♣ is version 12. A valid accepted 3♠ throw is wrong, becomes the new versioned discard and causes two unseen penalties. A later request still expecting version 12 is stale: reject without state change or gameplay penalty.
- **Transfer:** Arun correctly snaps Bea's Jack with six snap seconds left. After verification, he gets ten seconds to select an occupied source; other snaps are blocked. Transfer without new viewing permission, then resume six snap seconds. On expiry, a valid timeout transaction randomly selects a source.
- **Penalty holes:** one hole plus two penalties means refill the hole and append one slot. Preserve occupied positions; multiple-hole order still awaits confirmation.
- **CABO and ties:** call only after normal snaps. After all other final turns and the separate final window, totals -1, -1, 0, 5 yield ranks 1, 1, 3, 4; both -1 players win.
- **Remembering:** moving a previously peeked card does not erase knowledge; its new owner receives no automatic right to decrypt an unknown incoming card.

## 11. Project economy and token demonstration

Gameplay is free-to-play: no wagering, entry fees, staking, escrow, funding verification or outcome-linked token payouts. Scores/rankings are game outcomes; Sepolia ETH pays gas.

Latest O11 includes an additional **Ethereum Sepolia mock cUSDT demonstration using ERC-7984**, with confidential balance displays and standalone transfers. It is independent of gameplay; no token holding/transfer is required to play. No mainnet tokens or real funds. B owns token integration; A owns its frontend components. The deployment JSON contains a token address; standalone token functionality is not connected in this frontend. Never fabricate missing configuration.

See [DECISIONS.md](DECISIONS.md) for unresolved technical details and proposed conventions. Finalized rules must not be reopened silently by mocks or ABI drafts.
