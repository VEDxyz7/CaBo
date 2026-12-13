# Decisions and remaining technical work

> **Integration status — 2026-12-14:** [Current capabilities and evidence](../frontend/INTEGRATION_STATUS.md) supersede historical implementation-status statements below. Practice is implemented; PR #4 frontend resources and deployment JSON are integrated without Solidity/ABI changes. Real Sepolia reads, shared table/results and scoped initial private views are connected. Mandatory staking/payouts in the deployed contract block free-to-play gameplay, so all application game transactions (including timeout/reveal/recovery writes) remain disabled. Sepolia ETH pays blockchain gas; local practice needs none. The original gameplay rules and unresolved security findings remain in force.


> **Practice scope update — 2026-12-11:** The user explicitly authorized a complete local TypeScript engine for offline, free-to-play bot matches. Earlier no-TypeScript-engine language below remains applicable to authoritative on-chain gameplay, not this separate practice mode. Approved gameplay semantics remain unchanged. Practice-only conventions and current implementation evidence are in [the practice guide](../frontend/PRACTICE.md); historical implementation-status statements below are not current verification.

Status: approved rules and technical decision register. Cinematic UI and practice are implemented. PR #4 resources support real Sepolia inspection; game writes remain blocked by deployed funding/payout requirements. This integration does not resolve remaining contract security decisions.

## Authority and status

**Finalized** means explicitly approved behavior. **Policy finalized / details open** means the behavior is fixed but its mechanism/parameters need agreement. **Open** means no answer; **proposed convention** awaits confirmation. Do not silently resolve any remainder.

[GAME_RULES.md](GAME_RULES.md) is canonical gameplay; [SECURITY.md](SECURITY.md) defines safeguards. Both developers agree on interfaces, phases, events and models before extensive implementation. Conceptual API proposals below do not override the unchanged ABI or incoming adapter implementation. Report document conflicts; game-rule changes require user approval.

## Confirmed baseline

| ID | Confirmed decision |
| --- | --- |
| C01 | Lowest signed total wins; empty hand zero, red King -2; competition ties/shared winners follow O06. |
| C02 | Four initial slots, bottom-two peek, uniform random starter, cyclic order, initially empty discard; O12 fixes setup timing. |
| C03 | Infinite independent uniform sampling over 52 identities, unlimited duplicates; exact sampler/exhaustion remains O08 technical work. |
| C04 | Stable slots, no compaction; MVP 2–4 players, zero minimum hand, no approved hand maximum. F01 penalties fill holes first. |
| C05 | Ownership and viewing permission independent; transfers grant no automatic access; knowledge cannot be erased. |
| C06 | Powers only on directly discarded drawn cards, all optional; no displaced/snapped powers. |
| C07 | Snap rank ignores suit; every accepted throw becomes target; invalid/stale requests differ from valid wrong matches. |
| C08 | CABO once at own post-snap decision; caller gets no more turns but may snap; each other player gets one final turn, then separate final snaps/reveal. |
| C09 | Standard clocks: initial peek 15, action/power 40, normal snap 15, CABO decision 5, additional transfer 10, final snap 60 seconds; approved pauses apply. Demo preset 2 is 30/90/45/30/30/90 seconds, confirmed through deployment reads. |
| C10 | AFK skip/no draw, auto-discard undecided draw, skip unused powers, close expired windows; no forfeit. Any eligible timeout may be submitted by any account; no automatic execution. |
| C11 | Free gameplay; included standalone Sepolia mock cUSDT has no wagering/entry/staking/escrow/outcome-payout connection. No mainnet tokens or real funds; Sepolia ETH for gas. |
| C12 | Solidity/Zama FHE is the sole engine locally and on Sepolia; no complete TypeScript engine or later port. |
| C13 | A rules/frontend/UI/mocks/gameplay tests; B Solidity/FHE/randomness/permissions/security/deployment. Early joint boundary agreement and progressive parallel integration. No backend/database without clear need. |
| C14 | Original initialization was docs/placeholders only; historical phase scope, not current gameplay specification. |
| C15 | Phase 2A approved the existing scaffold/tooling/temporary page only; historical checks do not prove game/token functionality or security. |
| C16 | Direct Solidity architecture superseded the reference-engine plan. TypeScript serves components/models/UI state/interactions/prepared mocks/test harnesses. |
| C17 | Historical 2026-12-08 scope was documentation only. The 2026-12-14 request authorizes applicable frontend integration and verification, with no Solidity/ABI edits, economic flows, transactions, deployment, commits or pushes. |

## O01–O14 decision register

| ID | Status | Approved outcome / remaining detail | Responsibility |
| --- | --- | --- | --- |
| O01 | Finalized | After correct opponent validation, snapper chooses an occupied own source in `AWAITING_SNAP_TRANSFER`; fill opponent hole, empty source, no new recipient decryption access. | A + B |
| O02 | Finalized | No pre-validation source selection. Additional 10 seconds; on timeout, transaction randomly selects an occupied source. Block snaps and resume remaining window. No empty-hand opponent snaps; no transfer on incorrect snaps. | B mechanics; A UI |
| O03 | Finalized | Draw → action → use/skip power → complete normal snaps → CABO/continue → advance. Call only after snaps, before next turn. | A + B |
| O04 | Policy finalized; technical details open | Valid pending decryptions pause clocks; verified completion resumes remaining time. B designs secure initiation/completion/recovery; bounded duration follows Sepolia testing. No arbitrary client pause; SDK private completion is not automatically observable. | B leads; joint lifecycle |
| O05 | Finalized | Sequential accepted transaction order, monotonic discard versions, expected-version requests, occupancy/identity/version checks; block during validation/transfers; stale requests have no state change or gameplay penalty. | A + B |
| O06 | Finalized | Competition ranks 1, 1, 3, 4; equal totals share ranks, lowest totals share victory; no caller advantage. | A + B |
| O07 | Partially finalized | MVP 2–4, starting hand 4, minimum hand 0, infinite duplicates. Maximum hand size pending discussion; no silent cap or excess-penalty loss. | B capacity; joint agreement |
| O08 | Distribution finalized; method open | Every opening/drawn/penalty identity independently has probability 1/52. B chooses encrypted sampling/retry exhaustion; never a biased fallback. | B leads |
| O09 | Finalized; observation ongoing | Wrong throw stays public; two unseen penalties; opponent hole empty, no transfer. Intentional wrong snaps accepted and assessed during gameplay testing; no unapproved mitigation. | A + B |
| O10 | Standard timing finalized; Demo preset 2 added | 40 action/power + 15 snaps + 5 decision = max 60 base seconds (Standard, `preset == 0`: 15/40/15/5/10/60); Relaxed (`preset == 1`: 30/60/25/10/15/60); Demo (`preset == 2`: 30/90/45/30/30/90), approved 2026-12-12 by the project owner because Sepolia ~12 s blocks and 5–26 s confirmation latency make 5–15 s windows unplayable. | A + B |
| O11 | Finalized scope; implementation open | Include standalone Sepolia mock cUSDT using ERC-7984: confidential balance displays and transfers, testnet only. No mainnet/real funds or gameplay wagering/entry/staking/escrow/outcome payouts. Sepolia ETH gas; never fabricate token addresses. | B integration; A frontend |
| O12 | Finalized | Four encrypted cards; simultaneous 15-second bottom-two peek; all Ready or expiry starts random starter; hide UI faces without claiming permission revocation/forgetting. | A + B; O04 completion design |
| O13 | Open | Final frontend design remains Developer A's; green/navy/gold responsive table is temporary direction. | A, B on integration |
| O14 | Open technical agreement | Jointly finalize Solidity signatures/events/models/encrypted types/decryption flows, errors and security before extensive dependent implementation. | A + B |

The final O11 revision **supersedes earlier optional-token wording** in the request. Inclusion is decided; implementation is not authorized now. Prioritize confidential gameplay while delivering the independent token feature. [ERC-7984](https://eips.ethereum.org/EIPS/eip-7984) is currently a Draft; verify supported implementations/versions before coding. The imported deployment configuration now records the wrapper token address; its economic helpers remain disconnected.

## Follow-up gaps F01–F05

| ID | Status | Approved behavior / remaining detail |
| --- | --- | --- |
| F01 | Policy finalized; convention pending | Fill empty slots before appending required penalty slots; preserve occupied positions, no compaction/reordering, penalties hidden/no automatic access. Deterministic multiple-hole order required; ascending index proposed, awaiting confirmation. |
| F02 | Policy finalized; method pending | Uniform participant starter via verifiable on-chain randomness; creator cannot choose. B validates implementation. |
| F03 | Authorization finalized | Any account may submit a valid timeout after applicable deadline; contract checks eligibility, phase, deadline and legitimate pause/recovery state. |
| F04 | Rejection finalized | Invalid/stale targets cause no state change or gameplay penalty. Valid accepted wrong-rank snaps still have their specified outcomes. |
| F05 | Recovery policy finalized; mechanism pending | Retry unresolved reveals without changing verified results; prevent duplicate finalization, inconsistent scores and unrelated-proof replay. Batching/proof tracking remain technical work. |

## Implementation blocker matrix

Only **remaining details** are blockers. Finalized gameplay is not still open. Classifications apply to affected work, not every task; future independent approved work may proceed.

| Reference | Remaining detail / gate | Blocks |
| --- | --- | --- |
| O01/O02/O03/O05/O06/O09/O12 | Gameplay finalized; technical dependencies under O04/O14. O09 testing does not authorize rule changes. | No unresolved gameplay blocker |
| O04 + T01 | Secure request/completion/pause accounting, bounded recovery duration after Sepolia tests, exhaustion outcomes, nested pauses and late proofs | Both |
| O07 | Maximum hand size/cost strategy without silently dropping penalties | Both for capacity-dependent work |
| O08 | Uniform encrypted sampler and retry exhaustion | Contract; integration errors joint |
| O10 | Accelerated demo values and configuration validation | Both for demo settings; standard values fixed |
| O11 + T03 | Verified Sepolia token source/address, compatible ERC-7984/FHE version, mock supply/access and private balance/transfer flows | Both for standalone token feature; neither for game entry/outcomes |
| O13 | Final design | Frontend |
| O14 | Exact game/token boundaries, ABI/events/models/encrypted types/decryption/proof flows | Both before extensive dependent work |
| F01 | Confirm deterministic empty-slot ordering; ascending index proposed | Both for exact allocation agreement |
| F02 + T04 | Verifiable uniform starter method and random occupied-card transfer-timeout selector | Contract; interface/errors joint |
| F03/F04 | Timeout authorization and invalid-target rules finalized | No unresolved policy blocker; O14 technical checks |
| F05 | Final snapshot/proof tracking, batching/retry/idempotent completion | Both for reveal/results integration |
| T02 | Exact routing of no-draw AFK skip, five-second decision expiry and continue-only stage after CABO already called | Both for these progression branches |

## Technical concerns requiring agreement

- **T01:** SDK private completion is not automatically observable. Define secure evidence, IDs, saved clock budgets and bounded recovery, including exhaustion/race/late-proof outcomes. No new recovery duration, cancellation or rollback outcome is selected here.
- **T02:** Retained no-draw skips and new staged timing need explicit timeout edges. Define CABO-decision expiry and the continue-only stage after an existing call. Do not invent automatic CABO, reset snap time or change final-turn counts.
- **T03:** Token inclusion does not identify a contract or authorize deployment. B verifies supported Sepolia mock ERC-7984 source/address/network, test-only supply/access and private permissions/flows with A. No mainnet wrapping/redemption, real funds or gameplay payouts.
- **T04:** Uniform starter policy is fixed; implementation and random occupied-card timeout selection need supported secure randomness resistant to submitter choice. No distribution beyond the approved random-selection requirement is silently imposed on transfer selection.
- Pauses/transfers make 60 seconds a base-clock bound, not wall-clock maximum. Several accepted transfers may extend a window; never reset remaining budgets or double-count nested pauses.
- Public handle tracking remains a security concern. Ready/UI hiding proves neither private completion nor forgetting.
- Hole-first penalties supersede wording implying holes remain empty forever. Existing IDs/occupied positions remain stable; ascending hole order still needs confirmation.

## Proposal disposition

P01 sequential snaps is finalized by O05; P02 MVP 2–4 by O07; P03 shared ranks is finalized as competition ranking by O06. P04 final visuals remain O13. P05 exact encodings/interfaces remain O14 drafts; required semantic phases and `AWAITING_SNAP_TRANSFER` behavior are approved. Ascending hole order remains proposed under F01.

## Decision log

| Date | Entry | Authority / disposition |
| --- | --- | --- |
| 2026-12-08 | Original register and Phase 2A scaffold | Historical baseline/checks; later explicit decisions supersede earlier proposals. No historical frontend check establishes token/game implementation. |
| 2026-12-08 | C16 direct Solidity/FHE and parallel frontend work | User-confirmed; no complete TypeScript game engine. |
| 2026-12-08 | Approved gameplay O01–O12 and F01–F05 recorded | Fixed transfer/order, CABO timing, clock policies, competition ranks, player limits, initial peek and follow-up policies. Technical remainders retained; O13/O14 open. |
| 2026-12-08 | Final O11 includes Sepolia ERC-7984 mock cUSDT | Supersedes optional wording; B integration/A frontend, standalone balances/transfers, no gameplay economy/mainnet/real funds. No address/functionality claimed. |
| 2026-12-08 | Blockers and T01–T04 recorded | Planning review, not independent resolution of remaining choices. |
| 2026-12-12 | Added `preset == 2` ("Demo": `[30, 90, 45, 30, 30, 90]`) | Approved by the project owner. Sepolia ~12 s blocks and 5–26 s confirmation latency make 5–15 s windows unplayable; presets 0 and 1 remain unchanged and preset ≥ 3 reverts with `InvalidConfiguration()`. |

Future entries record actual approvers, rationale, evidence and affected docs. Never fabricate ABI approval, addresses, deployment or test results.
