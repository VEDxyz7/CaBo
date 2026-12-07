# Decisions and open questions

Status: initialization baseline, recorded 2026-12-08 from the project brief. No implementation or joint interface approval has occurred.

## How to read this register

- **Established rule:** specified gameplay requirement, canonical in [GAME_RULES.md](GAME_RULES.md).
- **Agreed revision / clarification:** an explicit scope or behavior agreement in the brief; preserve it.
- **Proposed implementation choice:** candidate approach, requiring review before adoption.
- **Open question:** no final answer exists. Listing candidates or acceptance needs does not authorize one.

Do not infer a decision from a mock, diagram or conceptual function name. Developer A and Developer B must approve shared interface decisions; game-rule changes additionally require explicit user approval. If documents conflict, report the conflict instead of silently choosing. Record future approvals, dates, rationale and affected documents here.

## Confirmed baseline

| ID | Classification | Decision and reason |
| --- | --- | --- |
| C01 | Established rule | Lowest signed total wins; empty hand is zero, red Kings are -2; memory and strategy determine outcomes. |
| C02 | Established rule | Minimum two players; four initial slots, bottom-two initial peek, random starter, fixed cyclic order, initially empty discard. |
| C03 | Agreed revision | Infinite independent uniform sampling over 52 identities with unlimited duplicates; avoids finite-deck bookkeeping. Uniformity still requires a verified implementation (O08). |
| C04 | Established rule | No rule-level maximum players or hand size; stable slots retain holes and penalties can expand hands. Operational limits remain O07. |
| C05 | Agreed clarification | Ownership and decryption permissions are independent; transfers grant no automatic access, and prior knowledge cannot be erased. Necessary for blind swaps. |
| C06 | Established rule | Powers only on directly discarded drawn cards; all optional. Snaps and displaced cards do not activate powers. |
| C07 | Established rule | Snap rank matching ignores suit; all accepted throws become the target, including wrong snaps. Four snap outcomes are fixed by the rules. |
| C08 | Established rule | CABO once, own turn after actions; caller gets no more turns but may snap; each other player gets one final turn, followed by a separate final snap window and public reveal. |
| C09 | Agreed revision | Turn clock is 60 seconds total including normal snaps; demo turn configurable to 20 seconds; separate final snap window normally 60 seconds. |
| C10 | Agreed revision | AFK: skip no-draw turns, discard undecided draws, skip unused powers, close expired snaps; no automatic forfeiture. Advancing on-chain requires a transaction. |
| C11 | Agreed scope | Free-to-play: no monetary entry, staking, escrow, funding checks, prizes, deposits or refunds. Sepolia ETH is for gas; cUSDT is not core. |
| C12 | Agreed architecture | Final Sepolia contract is authoritative. Local TypeScript engine and mock adapter support parallel work but are not cryptographically secure or final authorities. |
| C13 | Agreed architecture | Separate frontend and contract workspaces; both developers approve models/interfaces and test integration. No separate backend/database initially without a clear need. |
| C14 | Agreed scope | Initialization creates documentation and placeholders only. No code, dependency versions, installations, contracts or deployment in this task. |

The full rules, not this compact index, specify gameplay outcomes.

## Proposed choices — not approved implementation defaults

| ID | Proposal | Rationale and dependency |
| --- | --- | --- |
| P01 | Process snaps sequentially; allow only one unresolved snap action | Makes evolving targets and asynchronous proof completion easier to reason about; still needs O04–O05 and liveness review. |
| P02 | Support two to four players in the first MVP | Focuses testing and UI effort; enforceable bounds and capacity must be decided under O07. |
| P03 | Shared rankings for equal scores | Treat equal totals equally; competition versus dense ranking and display remain O06. |
| P04 | Premium card-table UI, dark green/navy/gold, smooth animation and confidentiality indicators | Proposed visual direction, responsive on desktop/mobile; final design O13. |
| P05 | Conceptual phases, models, adapter methods and events in architecture/interface docs | Coordinate parallel development; not finalized Solidity signatures, storage layouts or API commitments (O14). |

## Open questions

All items below have status **OPEN**. Suggested owners coordinate a decision; they do not have an implicit approved answer.

| ID | Question | Required clarification / impact | Suggested owners |
| --- | --- | --- | --- |
| O01 | How is the replacement card selected after a correct opponent snap? | Who selects which occupied snapper slot, and how that choice is represented and validated. | A + B |
| O02 | Must the replacement card be selected before snap validation? | Interaction with hidden rank comparison, pending actions, locking and failed snaps. | A + B |
| O03 | Exactly when can CABO be called relative to the normal snap window? | Precise phase, call deadline and transition to the final-turn roster; no timing assumption in UI or contract. | A + B |
| O04 | What happens to pending decryption requests when a turn expires? | Cancellation, completion, retries, late proofs and timeout authority; preserve safety and liveness. | B + A |
| O05 | How are simultaneous or stale snap attempts handled? | Evaluate P01, transaction ordering, reservations, pending comparisons, target versions, rejection and window expiry. | B + A |
| O06 | What exact tie-ranking convention applies? | Shared ranking proposed; decide competition/dense or another explicit convention and result display. | A + B |
| O07 | What practical on-chain limits apply to players and hand sizes? | Gas/storage/FHE costs, expanded hands, penalty capacity and behavior at limits without silently changing rules. | B + A |
| O08 | How are encrypted cards sampled uniformly, including retry exhaustion? | Verify APIs, rejection/mapping approach, distribution, retry policy and failure recovery; no silent biased fallback. | B |
| O09 | Can intentional wrong opponent snaps be abused? | Assess arbitrary removal of opponents' cards, including red Kings, versus two-card penalties; any rule change requires approval. | A + B |
| O10 | How is the 60-second turn allocated among action, power and snap phases? | Minimum/remaining snap time, early completion, no-draw skips and asynchronous latency; demo behavior must be coherent. | A + B |
| O11 | Include an isolated mock-token demonstration? | Confirm time and hackathon requirements first; independent of outcomes and player stakes, never a core dependency. | A + B |
| O12 | How is the initial peek timed, and how does the first turn begin? | Reveal acknowledgement, AFK setup and delayed private access without leaking other cards. | A + B |
| O13 | What is the final frontend design? | Approve layouts, interaction detail, responsiveness, expanded slots and accessibility; P04 is only direction. | A, with B on integration |
| O14 | What are the final contract signatures and events? | Jointly approve encoding, inputs/outputs, ACL calls, verification completion, phases, events and read models. | A + B |

Any additional implementation gap must be recorded before it is treated as behavior. Examples needing specification work include stable IDs for newly allocated penalty slots, starter-randomness details, timeout transaction submission, cancellation of invalid target choices, and partial final-reveal recovery. These are follow-up design tasks, not new confirmed rules.

## Decision log

| Date | Entry | Authority / result |
| --- | --- | --- |
| 2026-12-08 | Recorded C01–C14, P01–P05 and O01–O14 | Project brief is the baseline; proposals remain unapproved and questions remain open. |
| 2026-12-08 | Reviewed official challenge and Protocol documentation entry page | Sepolia and submission scope recorded in the plan; no dependency versions or exact FHE APIs selected. |

Future entries should include the question ID, approved outcome, approvers, reason, alternatives considered and documents/tests to update. Do not prefill approvals or claim open items were resolved by this initialization.
