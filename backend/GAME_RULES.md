# CABO rules and on-chain lifecycle

This describes the deployed game’s mechanics. Solidity remains authoritative; frontend eligibility hints do not authorize moves. [Practice-only clock/bot conventions](../frontend/PRACTICE.md) apply only to offline matches. Implementation and security limits are documented separately in [SECURITY.md](SECURITY.md).

## Cards, players and knowledge

Games have 2–4 players, four initial cards each and a minimum hand size of zero. Every opening, draw and penalty identity is independently sampled from 52 possibilities; duplicate identities are allowed. Each occurrence has a distinct instance ID. Slots are stable: removal leaves a hole, never compacts the hand, and later penalties fill ascending holes before appending required slots. The contract’s finite slot-index boundary remains a technical limit.

| Identity | Score |
| --- | ---: |
| Ace | 1 |
| 2–10 | Face value |
| Jack / Queen | 11 / 12 |
| Black King | 13 |
| Red King | −2 |

Empty hands score zero. Card ID `id` encodes rank `id % 13` (Ace through King) and suit `floor(id / 13)` (Spades, Clubs, Hearts, Diamonds).

Ownership and permission to view are independent. Initially each player may decrypt only their bottom two. Draws and peeks grant explicit access; penalties, blind swaps and snap transfers grant no automatic recipient access. Turning a face down does not erase knowledge or revoke a previous ACL.

## Setup and turns

1. The creator selects 2–4-seat capacity, fixed mock-token stake within deployment bounds and a timing preset. Every participant, including the creator, joins separately.
2. All occupied seats must have proof-confirmed funding before the creator starts.
3. Deal one encrypted batch per player; validity proofs reject/resample invalid batches. Select a starter with encrypted on-chain randomness and reject out-of-range selections.
4. The initial peek is simultaneous. All Ready acknowledgements or its deadline start the chosen player. Ready is not proof of private SDK completion.
5. The active player draws privately, then discards the draw or replaces an occupied own slot. Replacement publishes the displaced card. Discarding the drawn card can enable its optional power.
6. Completing/skipping a power opens normal snaps, followed by the active player’s CABO/continue decision. Continue advances cyclically.

| Discarded draw | Power |
| --- | --- |
| 7 / 8 | Privately peek an occupied own card |
| 9 / 10 | Privately peek an occupied opponent card |
| Jack | Blindly swap occupied cards belonging to different players |
| Queen | Privately inspect a fixed pair, then swap or keep that same pair |

Targets include current instance IDs. A later change cannot silently substitute a new target for a previously selected card.

## Snaps and transfers

Snaps compare **rank**, not suit, against the current top discard. Requests carry its expected monotonically increasing discard version and exact target seat/slot/instance. Invalid, stale or empty targets revert without gameplay penalties; accepted transaction order determines priority. A pending comparison or transfer blocks competing snaps.

- Correct own snap: remove the matched card; its public throw becomes the next discard.
- Correct opponent snap: remove their matched card, reserve the destination hole and enter `AWAITING_SNAP_TRANSFER`. The snapper must have an occupied own source and selects it only after validation. Transfer that source into the reserved opponent hole, leave the own source empty, grant no new viewing permission, and resume the saved snap budget.
- Transfer expiry: any account can submit the required encrypted random selector proof; the contract chooses a valid occupied source.
- Incorrect snap: the thrown card becomes public/current discard and the snapper receives two unseen penalties. An incorrect opponent throw leaves that opponent hole empty and transfers nothing.

Penalty validity is proved before assignment; no hidden card value is published solely because it is a penalty. Deliberately wrong snaps remain possible under the implemented rules.

## CABO, reveal and results

Only the active player may call CABO once, after normal snaps and before continuing. The caller takes no more turns but may still snap. Every other participant gets exactly one final turn, then all players receive a separate final snap window.

After final snaps and pending gameplay resolve, freeze the occupied-card snapshot. Public decryption proofs verify chunks of up to eight bound to request IDs and instances. Retry unverified chunks; never overwrite verified results or finalize twice. Results appear only after every chunk verifies.

Lowest signed total wins. Equal totals share competition ranks (1,1,3,4); the caller has no tie advantage. All rank-1 winners split the public mock-token pot equally, with remainder base units assigned in ascending winning-seat order. Each winner signs a separate claim. A successful `PayoutClaimed` receipt establishes the claim; finalization merely makes it available.

## Timers and recovery

Durations in seconds, in contract order:

| Preset | Initial peek | Action/power | Normal snaps | CABO | Transfer | Final snaps |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Standard (0) | 15 | 40 | 15 | 5 | 10 | 60 |
| Relaxed (1) | 30 | 60 | 25 | 10 | 15 | 60 |
| Demo (2) | 30 | 90 | 45 | 30 | 30 | 90 |

The frontend uses Demo. Live eligibility derives from block time and on-chain deadlines; local rendering cannot extend them. Valid public-proof stages save the enclosing budget. Transfer selection pauses and then resumes the saved normal/final snap window. Contract-controlled private-view grace and pending-operation recovery are bounded; client completion callbacks cannot arbitrarily pause a clock.

Any account may submit a supported timeout after its deadline. The contract validates phase/pause state; no autonomous blockchain execution or AFK forfeiture is implied. A no-draw expiry skips the turn; an undecided draw discards without invoking its power; a CABO decision expiry continues. The adapter routes transfer expiry through its selector proof and pending operations through the actual recovery interface.

After 1,800 seconds without progress the contract permits permissionless abandonment. Each seated player can reclaim their stored transferred amount once; leaving during the lobby also refunds it. The current frontend does not initiate abandonment or expose every recovery/void-report method. Disclosure cancellation and repeated pauses retain the risks described in [the security notes](SECURITY.md).

## Test-token scope

The configured Sepolia game requires positive funding. Its mock cUSDT is freely issued and has no real-money value. Funding proofs reveal only exact-payment validity; confidential balances remain separately authorized. Public stakes, funding status and finalized allocations are intentionally observable. No mainnet tokens, purchases, redemption or cash-out are provided. Offline practice has no token requirement.
