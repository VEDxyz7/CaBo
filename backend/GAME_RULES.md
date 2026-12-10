# CABO game rules

Status: approved gameplay specification. Local Solidity/FHE implementations and tests now cover G2–G4, including snaps, clocks, endgame, chunked reveal and settlement. G5 wallet end-to-end, live Sepolia money-flow/confidentiality, HCU/latency measurements and audit remain pending. Workflow-v3's paid-game override supersedes the earlier free-play section. [DECISIONS.md](DECISIONS.md) records remaining technical gates. Solidity with Zama FHE is the sole engine; TypeScript is integration/UI code, not a second game engine.

## 1. Objective, players and setup

Finish with the lowest signed remaining-hand total. An empty hand scores zero; negative totals are valid. Equal scores share standard competition ranks (1, 1, 3, 4). Multiple players may win. The CABO caller receives no advantage or tiebreaker.

- MVP minimum players: 2; maximum: 4.
- Starting hand: four face-down cards in a 2×2 grid. Minimum hand size: zero.
- No maximum hand size is approved. Never silently cap hands or drop penalties; measure gas and chunked reveal costs at 16/32/64 slots before proposing a cap.
- Select the starter uniformly among participants using verifiable on-chain randomness. The room creator cannot choose. Subsequent turns follow fixed cyclic seat order, excluding the CABO caller from further turns.
- Discard starts empty. No snapping without a valid verified target.

### Initial peek — finalized O12

Deal four encrypted cards per player, retaining contract computation access. Begin a simultaneous 15-second initial peek phase. In the 2×2 grid, slots 2 and 3 are the bottom row; each player may privately view only those cards and click Ready after viewing them. Begin normal play when all players are ready or the initial peek deadline expires. Hide all cards in the UI; the uniformly selected, proof-verified random starter begins.

Ready is a player acknowledgement, not automatic proof of private SDK completion. Temporary face-up UI visibility, cryptographic permissions and acquired knowledge are distinct: turning cards face down does not revoke access or erase memory. Private viewing gets at most ten seconds of contract-bounded grace, ending on the player's next state-changing action or at the bound.

## 2. Infinite deck and stable slots

Every opening, drawn and penalty card is independently and uniformly sampled from the 52 rank-and-suit identities: each has probability **1/52**. Unlimited duplicates are allowed; there is no finite shoe, depletion or recycling. Distinguish each card occurrence even if identities match. Use power-of-two bounded encrypted candidates and rejection sampling with a void sentinel; never use a biased fallback. Default K is 12; measure K=8, 12 and 16 on Sepolia. A void card is resampled in place with a new instance and no ACL.

Slots have stable identities. Removal leaves a hole until a rule explicitly fills it. Never compact or reorder a hand. Normal replacement fills the selected occupied slot; a correct opponent snap fills the opponent hole through the later transfer.

### Penalty allocation — finalized F01 policy

Two penalties fill existing empty slots first. If there are insufficient holes, append only the additional slots required. If all slots are occupied, append two. Preserve every occupied slot position. Penalties remain hidden and grant no automatic recipient decryption permission.

Fill the lowest-index empty slot first, then continue in ascending slot order; append only if holes are exhausted. This is the Workflow-v3 default; include it in the G2 handover to Developer A.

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

The encoded identity is `cardId = 13 * suitIndex + rankIndex`: suit indices 0–3 are Spades, Clubs, Hearts, Diamonds; rank indices 0–12 are Ace, 2–10, Jack, Queen, King. Thus King indices 0/1 score 13 and 2/3 score -2.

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

Empty-hand opponent snaps are disallowed. Incorrect snaps have no transfer phase. Pre-draw an encrypted selector when a correct opponent snap is admitted; on timeout, publicly verify it and choose modulo the occupied source count. Record the bounded modulo bias; no timeout submitter chooses the source.

## 8. CABO and endgame — finalized O03/O06

CABO is callable once per game by the active player only **after normal snaps and before the next turn**, in the five-second CABO-or-continue stage. The caller gets no further turns but may snap. Every other player receives exactly one final turn in cyclic order, with normal actions, powers and snaps.

After the last final turn completes, open a separate **60-second final snap window**, also supporting sequential validation and transfer windows. After it closes and pending gameplay resolves, freeze the remaining ownership/slot snapshot for public final reveal. Verify all remaining identities, calculate signed totals, and rank lowest first.

Ties use **1, 1, 3, 4** competition ranking. All lowest-score players win; caller status grants no advantage. Empty hand is zero, not an automatic early win.

Freeze the final occupied-card snapshot and reveal in chunks of eight. Store each verified chunk once; retry only unresolved chunks, preserve verified results, then compute scores/ranks and finalize exactly once. Reject unrelated/replayed proofs.

## 9. Clocks, pauses and AFK handling

| Stage | Standard active gameplay duration |
| --- | --- |
| Simultaneous initial peek | 15 seconds; may end when all Ready |
| Draw + discard/replace + optional power together | Maximum 40 seconds |
| Normal snap window | 15 seconds |
| CABO or continue | 5 seconds |
| Correct opponent-snap transfer selection | Additional 10 seconds per transfer |
| Separate final snap window | 60 seconds |

Start snaps immediately after early action/power completion; do not add unused action time to snaps. Select one of two presets at game creation: standard 15/40/15/5/10/60 seconds, or relaxed 30/60/25/10/15/60 seconds in the same table order. The base turn clock excludes approved pauses and transfer windows.

Use one contract-controlled paused-remainder slot for public-proof stages; save on entry and restore only after proof verification. A private view cannot be observed by the contract, so its bounded grace is at most 10 seconds and ends on the player's next state-changing action or at that deadline. Transfer selection uses its own clock.

Recovery is bounded to 120 seconds. If no phase/turn progress occurs for 1,800 seconds, any account may call `abandonGame`; each stake becomes refundable. Clients cannot pause or extend deadlines. Private SDK completion and Ready claims are not on-chain evidence.

Retain AFK outcomes: no draw means skip the turn and the next player starts immediately with no snap window or CABO option; an undecided draw is auto-discarded through verified publication; unused powers are skipped and expired windows close. A CABO-decision expiry continues, never auto-calls CABO. After CABO has been called, skip the CABO-decision stage. No forfeiture.

Any account may submit timeout resolution after the applicable deadline. The contract checks eligibility, phase and deadline including legitimate pause/recovery state. Time passing does not execute a contract automatically.

## 10. Gameplay examples

- **Power gating:** directly discard a drawn 7 to optionally peek at an own card. Replace a slot with that 7 and displace a Queen: no Queen power.
- **Wrong versus stale:** target 8♣ is version 12. A valid accepted 3♠ throw is wrong, becomes the new versioned discard and causes two unseen penalties. A later request still expecting version 12 is stale: reject without state change or gameplay penalty.
- **Transfer:** Arun correctly snaps Bea's Jack with six snap seconds left. After verification, he gets ten seconds to select an occupied source; other snaps are blocked. Transfer without new viewing permission, then resume six snap seconds. On expiry, a valid timeout transaction randomly selects a source.
- **Penalty holes:** one hole plus two penalties means refill the lowest-index hole and append one slot. Preserve occupied positions.
- **CABO and ties:** call only after normal snaps. After all other final turns and the separate final window, totals -1, -1, 0, 5 yield ranks 1, 1, 3, 4; both -1 players win.
- **Remembering:** moving a previously peeked card does not erase knowledge; its new owner receives no automatic right to decrypt an unknown incoming card.

## 11. Paid-game escrow and cUSDTMock

Workflow-v3 supersedes the earlier free-play rule. At game creation the creator selects a fixed stake within constructor-defined bounds. Every player must fund that same amount using the immutable Sepolia ERC-7984 cUSDTMock. The contract stores the encrypted amount actually transferred and publicly verifies only whether it equals the stake; it does not disclose balances or transferred amounts. The game starts only after every seated player is confirmed.

The public pot is player count × stake. After final card reveals and score/rank proofs verify, all competition-rank-1 winners split the full pot equally. Remainder base units go one each to the lowest winning seat indices. There is no house fee or non-winner payout. A player leaving the lobby receives the exact stored transfer back once; inactivity abandonment makes every seat's transfer refundable once. Token calls remain confined to escrow and never affect game rules.

Use Sepolia test tokens only; Sepolia ETH pays gas. Do not use mainnet tokens or real funds. The separately user-supplied candidate pair is wrapper `0x7c5BF43B851c1dff1a4feE8dB225b87f2C223639` and underlying `0x9b5Cd13b8eFbB58Dc25A05CF411D8056058aDFfF`; the previously reported read-only check was for a different wrapper (`0x4E7B06D78965594eB5EF5414c357ca21E1554491`) and underlying (`0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0`) with registry `0x2f0750Bbb0A246059d80e94c454586a7F27a128e`. That result does not verify the candidate pair's registry mapping. No game deployment or money-loop transaction has been performed.

See [DECISIONS.md](DECISIONS.md) for unresolved technical details and proposed conventions. Finalized rules must not be reopened silently by mocks or ABI drafts.
