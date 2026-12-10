# Decisions and remaining technical work

Status: Workflow-v3 paid-game override accepted 2026-12-09. G2–G4 and W1 helper slices have local implementations and tests; G5 wallet-to-game E2E and the code audit remain pending. The recorded read-only Sepolia output is for wrapper `0x4E7B06D78965594eB5EF5414c357ca21E1554491` / underlying `0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0`, not the separate user-supplied `0x7c5…` / `0x9b5…` candidate pair. Neither local tests nor that read-only query establish live gameplay or confidentiality.

## Authority and status

**Workflow-v3 override (2026-12-09):** The project is a paid testnet game. Players escrow a creator-set cUSDTMock stake. The pot equals seat count times stake. All competition-rank-1 winners split the pot equally; remainder units go to the lowest seat indices. Lobby leave and abandonment refund exactly paid stakes once. This override supersedes any earlier free-to-play wording.

**Finalized** means explicitly approved behavior. **Policy finalized / details open** means the behavior is fixed but its mechanism/parameters need agreement. **Open** means no answer; **proposed convention** awaits confirmation. Do not silently resolve any remainder.

[GAME_RULES.md](GAME_RULES.md) is canonical gameplay; [SECURITY.md](SECURITY.md) defines safeguards. Both developers agree on interfaces, phases, events and models before extensive implementation. This register approves no ABI, encrypted type, SDK flow or deployment. Report document conflicts; game-rule changes require user approval.

## Confirmed baseline

| ID | Confirmed decision |
| --- | --- |
| C01 | Lowest signed total wins; empty hand zero, red King -2; competition ties/shared winners follow O06. |
| C02 | Four initial slots, bottom-two peek, uniform random starter, cyclic order, initially empty discard; O12 fixes setup timing. |
| C03 | Infinite independent uniform sampling over 52 identities, unlimited duplicates; O08 rejection-sampler policy is approved and requires HCU/exhaustion tests. |
| C04 | Stable slots, no compaction; MVP 2–4 players, zero minimum hand, no approved hand maximum. F01 penalties fill holes first. |
| C05 | Ownership and viewing permission independent; transfers grant no automatic access; knowledge cannot be erased. |
| C06 | Powers only on directly discarded drawn cards, all optional; no displaced/snapped powers. |
| C07 | Snap rank ignores suit; every accepted throw becomes target; invalid/stale requests differ from valid wrong matches. |
| C08 | CABO once at own post-snap decision; caller gets no more turns but may snap; each other player gets one final turn, then separate final snaps/reveal. |
| C09 | Standard clocks: initial peek 15, action/power 40, normal snap 15, CABO decision 5, additional transfer 10, final snap 60 seconds; approved pauses apply. Accelerated demo values not selected. |
| C10 | AFK skip/no draw, auto-discard undecided draw, skip unused powers, close expired windows; no forfeit. Any eligible timeout may be submitted by any account; no automatic execution. |
| C11 | Workflow-v3 supersedes the earlier free-play rule: each game has an equal fixed cUSDTMock stake, escrowed pot, rank-1 payouts and exact lobby-leave/abandonment refunds. Testnet only; no mainnet tokens or real funds; Sepolia ETH pays gas. |
| C12 | Solidity/Zama FHE is the sole engine locally and on Sepolia; no complete TypeScript engine or later port. |
| C13 | A rules/frontend/UI/mocks/gameplay tests; B Solidity/FHE/randomness/permissions/security/deployment. Early joint boundary agreement and progressive parallel integration. No backend/database without clear need. |
| C14 | Original initialization was docs/placeholders only; historical phase scope, not current gameplay specification. |
| C15 | Phase 2A approved the existing scaffold/tooling/temporary page only; historical checks do not prove game/token functionality or security. |
| C16 | Direct Solidity architecture superseded the reference-engine plan. TypeScript serves components/models/UI state/interactions/prepared mocks/test harnesses. |
| C17 | Workflow-v3 explicitly authorizes Solidity/FHE backend and wallet/SDK work, overrides the prior docs-only scope, and sets milestone stop gates. No deployment, private-key generation, commit or push. |
| C18 | Paid-game override: fixed per-game stake; proof-verified confidential funding; public rank-1 pot split; exact one-time refunds on lobby leave or inactivity abandonment. |

## O01–O14 decision register

| ID | Status | Approved outcome / remaining detail | Responsibility |
| --- | --- | --- | --- |
| O01 | Finalized | After correct opponent validation, snapper chooses an occupied own source in `AWAITING_SNAP_TRANSFER`; fill opponent hole, empty source, no new recipient decryption access. | A + B |
| O02 | Finalized | No pre-validation source selection. Additional 10 seconds; on timeout, transaction randomly selects an occupied source. Block snaps and resume remaining window. No empty-hand opponent snaps; no transfer on incorrect snaps. | B mechanics; A UI |
| O03 | Finalized | Draw → action → use/skip power → complete normal snaps → CABO/continue → advance. Call only after snaps, before next turn. | A + B |
| O04 | Workflow-v3 defaults approved | One contract-controlled pause slot for public-proof stages; private viewing gets at most 10 seconds, ending on next player action or bound; recovery is 120 seconds; inactivity abandonment after 1,800 seconds without progress. | B implements and tests |
| O05 | Finalized | Sequential accepted transaction order, monotonic discard versions, expected-version requests, occupancy/identity/version checks; block during validation/transfers; stale requests have no state change or gameplay penalty. | A + B |
| O06 | Finalized | Competition ranks 1, 1, 3, 4; equal totals share ranks, lowest totals share victory; no caller advantage. | A + B |
| O07 | Finalized | MVP 2–4, starting hand 4, minimum hand 0, no cap or dropped penalties. Chunk final reveal by eight; measure gas at 16/32/64 slots. | B |
| O08 | Distribution and algorithm finalized; local K=12 exhaustion/retry tests complete | Use 12 rejection-sampling candidates from uniform encrypted values in [0,64), sentinel 255 on exhaustion; no biased fallback. K=8/12/16 HCU and latency measurements require a verified Sepolia setup. | B |
| O09 | Finalized; observation ongoing | Wrong throw stays public; two unseen penalties; opponent hole empty, no transfer. Intentional wrong snaps accepted and assessed during gameplay testing; no unapproved mitigation. | A + B |
| O10 | Two presets finalized | Standard 15/40/15/5/10/60 seconds; relaxed 30/60/25/10/15/60. Select at creation; measure relaxed preset. | B; notify A |
| O11 | Superseded by Workflow-v3; candidate pair still requires verification | Use immutable Sepolia ERC-7984 cUSDTMock for paid-game stake escrow, refunds and winner payouts; token calls are isolated in Escrow. The recorded check confirms a different wrapper/underlying/registry pair, not the user-supplied candidate pair. | B |
| O12 | Finalized | Four encrypted cards; slots 2 and 3 are bottom row; simultaneous 15-second peek; all Ready or expiry starts proof-verified random starter; UI hiding does not revoke permissions or erase knowledge. | A + B; notify A |
| O13 | Open | Final frontend design remains Developer A's; green/navy/gold responsive table is temporary direction. | A, B on integration |
| O14 | Local G2–G4 ABI implemented; integration review remains | The compiled ABI now exposes the approved phases, endgame queries, chunk resolution and claims. Review exact signatures/events/types and async proof handling before frontend dependency; no deployment or joint frontend integration is implied. | B, with A handover |

Workflow-v3's paid-game override supersedes C11/O11 free-play and standalone-token wording. The project requires escrow, payouts and refunds using cUSDTMock. The initial Workflow.pdf address strings were invalid. The read-only Sepolia verification covered a separate wrapper/underlying/registry pair, not the user-supplied candidate pair. No deployment or paid-game transaction has occurred.

## Follow-up gaps F01–F05

| ID | Status | Approved behavior / remaining detail |
| --- | --- | --- |
| F01 | Finalized by Workflow-v3; locally implemented/tested | Fill lowest-index empty slots first, then append only needed slots; preserve occupied positions, no compaction/reordering, hidden penalties/no automatic access. |
| F02 | Finalized by Workflow-v3 | Uniform starter uses encrypted power-of-two bounded randomness for participant count, then proof-verified public reveal; resample values outside participant range. |
| F03 | Authorization finalized | Any account may submit a valid timeout after applicable deadline; contract checks eligibility, phase, deadline and legitimate pause/recovery state. |
| F04 | Rejection finalized | Invalid/stale targets cause no state change or gameplay penalty. Valid accepted wrong-rank snaps still have their specified outcomes. |
| F05 | Finalized by Workflow-v3; locally implemented/tested | Freeze final snapshot; reveal in chunks of eight, store each verified chunk once, retry unresolved chunks only, then score and finalize once. |

## Implementation blocker matrix

Only **remaining details** are blockers. Finalized gameplay is not still open. Classifications apply to affected work, not every task; future independent approved work may proceed.

| Reference | Remaining detail / gate | Blocks |
| --- | --- | --- |
| O01/O02/O03/O05/O06/O09/O12 | Gameplay finalized; implementation/tests remain. O09 testing does not authorize rule changes. | No unresolved gameplay blocker |
| O04 + T01 | One contract-controlled pause slot; public proofs pause until verified. Private viewing gets at most 10 seconds, ending on next player action or bound. Recovery is 120 seconds; abandonment after 1,800 seconds without progress. Validate implementation and race behavior. | Both |
| O07 | Maximum hand size/cost strategy without silently dropping penalties | Both for capacity-dependent work |
| O08 | Uniform encrypted sampler and retry exhaustion | Local contract/tests complete; live HCU/latency measurement remains blocked on Sepolia configuration |
| O10 | Preset validation and measurement | Standard 15/40/15/5/10/60 seconds; relaxed 30/60/25/10/15/60 seconds. Measure relaxed preset before final demo. |
| O11 + T03 | Wrapper/underlying/registry addresses verified read-only; money-loop test awaits deployment authorization | Live escrow transactions only; continue local backend work |
| O13 | Final design | Frontend |
| O14 | Exact game/token boundaries, ABI/events/models/encrypted types/decryption/proof flows | Both before extensive dependent work |
| F01 | Lowest-index hole first accepted by Workflow-v3 | Include in the G2 handover to A |
| F02 + T04 | Uniform starter via bounded power-of-two randomness and proof; transfer selector pre-draws encrypted `euint64`, then uses verified public value modulo occupied count (document bounded modulo bias) | Contract; test caller cannot influence pick |
| F03/F04 | Timeout authorization and invalid-target rules finalized | No unresolved policy blocker; O14 technical checks |
| F05 | Final snapshot/proof tracking, batching/retry/idempotent completion | Both for reveal/results integration |
| T02 | Workflow-v3 routing accepted: no draw skips directly to next player without snaps/CABO; CABO decision expiry continues; after CABO call skip the decision stage | Include in the G2 handover to A |

## Technical concerns requiring agreement

- **T01:** Use one paused-remainder slot, 10-second private-view grace, 120-second recovery and 1,800-second inactivity abandonment. Private completion is not on-chain evidence. Test expiry, nested operations and late proofs.
- **T02:** No-draw skips directly to the next player without snaps/CABO; CABO decision expiry continues; after a prior CABO call the decision stage is skipped. Do not reset snap time or change final-turn counts.
- **T03:** The candidate Sepolia ERC-7984 wrapper is `0x7c5BF43B851c1dff1a4feE8dB225b87f2C223639` with underlying `0x9b5Cd13b8eFbB58Dc25A05CF411D8056058aDFfF`. The recorded read-only query was for wrapper `0x4E7B06D78965594eB5EF5414c357ca21E1554491`, underlying `0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0`, registry `0x2f0750Bbb0A246059d80e94c454586a7F27a128e`; it does not confirm the candidate pair. No mainnet or real funds.
- **T04:** Starter uses bounded power-of-two encrypted randomness and verified reveal. Correct-opponent snap pre-draws the encrypted selector; timeout reveals/verifies it and chooses modulo occupied count. Test non-influence and record the specified bounded modulo bias.
- Pauses/transfers make 60 seconds a base-clock bound, not wall-clock maximum. Several accepted transfers may extend a window; never reset remaining budgets or double-count nested pauses.
- Public handle tracking remains a security concern. Ready/UI hiding proves neither private completion nor forgetting.
- Hole-first penalties supersede wording implying holes remain empty forever. Existing IDs/occupied positions remain stable; fill holes in ascending index order.

## Proposal disposition

P01 sequential snaps is finalized by O05; P02 MVP 2–4 by O07; P03 shared ranks is finalized as competition ranking by O06. Workflow-v3 fixes ascending hole order, two timing presets, chunk size eight, the bounded pause/recovery defaults, and paid-game escrow rules. Exact ABI/encrypted types remain subject to gate review. P04 final visuals remain O13.

## Decision log

| Date | Entry | Authority / disposition |
| --- | --- | --- |
| 2026-12-08 | Original register and Phase 2A scaffold | Historical baseline/checks; later explicit decisions supersede earlier proposals. No historical frontend check establishes token/game implementation. |
| 2026-12-08 | C16 direct Solidity/FHE and parallel frontend work | User-confirmed; no complete TypeScript game engine. |
| 2026-12-08 | Approved gameplay O01–O12 and F01–F05 recorded | Fixed transfer/order, CABO timing, clock policies, competition ranks, player limits, initial peek and follow-up policies. Technical remainders retained; O13/O14 open. |
| 2026-12-08 | Final O11 includes Sepolia ERC-7984 mock cUSDT | Historical decision; superseded by Workflow-v3 paid-game escrow override. |
| 2026-12-08 | Blockers and T01–T04 recorded | Planning review, not independent resolution of remaining choices. |
| 2026-12-09 | Workflow-v3 override accepted | Paid cUSDTMock escrow/payout/refund rules and G1 scope supersede prior free-play/O11 and documentation-only wording. |
| 2026-12-09 | Workflow-v3 implementation defaults accepted | Pause/recovery/abandonment limits, timing presets, chunk size, random selection and ascending-hole order recorded. At that point the Workflow.pdf wrapper and registry strings failed 20-byte checks; later user-supplied wrapper/underlying addresses superseded them. |

Future entries record actual approvers, rationale, evidence and affected docs. Never fabricate ABI approval, addresses, deployment or test results.
