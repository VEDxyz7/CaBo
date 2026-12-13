# Implementation plan

> **Integration status — 2026-12-14:** [Current capabilities and evidence](../frontend/INTEGRATION_STATUS.md) supersede historical implementation-status statements below. Practice is implemented; PR #4 frontend resources and deployment JSON are integrated without Solidity/ABI changes. Real Sepolia reads, shared table/results and scoped initial private views are connected. Mandatory staking/payouts in the deployed contract block free-to-play gameplay, so all application game transactions (including timeout/reveal/recovery writes) remain disabled. Sepolia ETH pays blockchain gas; local practice needs none. The original gameplay rules and unresolved security findings remain in force.


> **Practice scope update — 2026-12-11:** The user explicitly authorized a complete local TypeScript engine for offline, free-to-play bot matches. Earlier no-TypeScript-engine language below remains applicable to authoritative on-chain gameplay, not this separate practice mode. Approved gameplay semantics remain unchanged. Practice-only conventions and current implementation evidence are in [the practice guide](../frontend/PRACTICE.md); historical implementation-status statements below are not current verification.

Status: cinematic frontend and complete local practice are implemented. Applicable PR #4 resources now support Sepolia inspection; mandatory funding remains a gameplay blocker. This roadmap is a historical acceptance framework. Current evidence is in the integration report.

## Architecture and responsibilities

Implement the sole game engine directly in Solidity with Zama FHE. No complete off-chain TypeScript engine or later rewrite. TypeScript serves UI/shared models/interactions, prepared mock states/adapters and test harnesses that exercise Solidity rather than a second rules oracle.

A owns rules/frontend/UI/UX/mocks/gameplay testing and token components. B owns Solidity/FHE/randomness/permissions/security/deployment and confidential token integration. Both agree on contract interfaces, semantic phases, events/models and private/proof lifecycle before extensive dependent work, then integrate each available feature progressively. Workspaces remain separate unless approved.

Confidential gameplay is the delivery priority. Include an additional independent **Sepolia ERC-7984 mock cUSDT** feature with confidential balances and standalone transfers. It does not gate game entry, move legality, scores or rankings. No wagering/entry fees/staking/escrow/outcome payouts, mainnet tokens or real funds. Sepolia ETH pays gas.

## Milestones and acceptance gates — future authorized work

| Milestone | Owner / dependency | Acceptance |
| --- | --- | --- |
| M0 / Phase 2A | Historical docs and frontend scaffold | Existing Next.js/tooling/temporary landing page only. Prior tests/typecheck/lint/Webpack build are recorded in README; live server check was sandbox-blocked. No game/token implementation inferred. |
| M1 — Shared boundary | Both, before extensive dependent implementation | Preserve approved rules; agree exact game/token interfaces, models, events, encrypted types and request/proof errors. Separate finalized policy from remaining mechanisms. |
| M2 — FHE proof of concept | B, parallel with A models/fixtures | Contract retains access; authorized viewing works and unrelated wallets are denied; verified discard and encrypted comparison demonstrated. Analyze independent 1/52 sampler/retry exhaustion and verifiable uniform starter. Measure real Sepolia latency before recovery duration selection. |
| M3 — Frontend fixtures/models | A, agreed per-feature boundary, parallel with M2/M5 | Prepared per-viewer snapshots for Ready/initial peek, timers, validation/transfer, wrong/stale outcomes, paused/recovery states and partial reveal; stable slots/hole refill/shared ranks. No complete rules simulator. |
| M4 — Frontend feature slices | A, M1/M3 per feature | Required screens/interactions and responsive design, pending/rejection/reconnect UX, mock token components separately labeled; exact final design O13 remains open. |
| M5 — Solidity/FHE engine slices | B, M1/M2 and affected technical gates | Approved game rules, phased clocks, snap versions/transfer continuation, permissionless timeout checks, no new owner ACL, verified reveals and one-shot signed results/ranks, with tests per slice. |
| M6 — Progressive integration | Both, each available M4/M5 feature | Connect available contract reads/actions immediately; verify confirmation/decryption/recovery and refresh. Do not wait for all UI/contracts; never patch real state with a mock result. |
| M7 — Complete-game/security gate | Both, tests throughout M2–M6 | Full rounds of actual Solidity game, distinct wallets, AFK/late proof/retry cases, shared winners; test all SECURITY scenarios and unresolved-mechanism decisions before dependent release. |
| M8 — Additional mock cUSDT feature | B integration + A components, supported Sepolia token and joint boundary | Verify genuine test-token source/address, ERC-7984/FHE compatibility, mock supply/access and private flows. Confidential balance display and standalone transfers tested; token unavailable/empty balance cannot block gameplay. No fabricated addresses/mainnet/real-fund paths. |
| M9 — Authorized deployment/submission | Both after appropriate tests and separate deployment authorization | Real Sepolia engine and included token demonstration verified, frontend hosted, addresses/results honestly recorded; full human demo and current submission checklist. No deployment in this task. |

```mermaid
flowchart LR
    Shared[Joint boundary and remaining technical decisions] --> FHE[FHE proof of concept]
    Shared --> Mock[UI models and prepared fixtures]
    FHE --> Engine[Solidity engine slices]
    Mock --> UI[Frontend slices]
    Engine --> Integrate[Integrate each available feature]
    UI --> Integrate
    Integrate --> Tests[Feature tests and full-round gate]
    Tests -->|Next feature or correction| Integrate
    Shared --> Token[Separate Sepolia mock cUSDT feature]
    Tests --> Release[Authorized deployment and submission]
    Token --> Release
```

The token branch is included scope but has no arrow into game legality/results. Prioritize a complete confidential game while implementing the additional demonstration independently. No new TypeScript engine milestone exists.

## Remaining decision gates

Use [DECISIONS.md](DECISIONS.md#implementation-blocker-matrix), not the superseded all-open list. O01/O02/O03/O05/O06/O09/O12 and F03/F04 policies are finalized. O04 pause policy, O07 player bounds, O08 distribution, O10 standard timing, O11 included scope and F01/F02/F05 policies also have fixed behavior with specific technical remainders.

- Joint O14 boundary before extensive dependent work; exact ABI/events/types/decryption flows still need approval.
- B verifies sampler/exhaustion, creator-independent uniform starter and random occupied-card timeout selector; no biased fallback.
- B designs secure request/completion and bounded recovery, measures Sepolia latency and jointly settles exhaustion/late-proof behavior. Never equate private SDK completion with on-chain evidence.
- Joint maximum-hand/cost strategy without dropped penalties; confirm deterministic hole order (ascending index is still a proposal).
- Joint remaining clock/progression details: configurable accelerated demo values, nested pause accounting and T02 no-draw/CABO-decision expiry/continue-only edges. Standard 40/15/5, additional transfer 10, initial peek 15 and final snap 60 are fixed.
- Joint immutable verified-result tracking/retry batching for final reveal. Do not alter verified results or finalize twice.
- A final UI design; B/A verified test-token configuration and confidential flows. No token address supplied or selected by these docs.

## Progressive game slices

1. Lobby for 2–4; four encrypted cards; uniform on-chain starter; simultaneous 15-second bottom-two peek and Ready/expiry; UI hiding distinct from persistent permission/knowledge.
2. Combined 40-second draw/action/power budget; verified versioned discard; early completion immediately starts normal 15-second snaps.
3. Optional powers and skips with rule-authorized private access, pair-bound Queen swap, no power from replacement/snapping.
4. Sequential expected-version snapping: invalid/stale rejection without penalty, all accepted throw outcomes, hidden hole-first penalties. Block during validation.
5. Correct opponent continuation: verified throw → `AWAITING_SNAP_TRANSFER` → ten-second occupied-source selection or random timeout transfer. No new ACL; block snaps; resume saved normal/final snap remainder.
6. Five-second post-snap CABO/continue, exact final-turn roster, separate 60-second final snaps, frozen final reveal snapshot, unresolved-only retries, signed totals and competition ranks/shared winners.
7. Permissionless timeout/recovery and reconnect/error UX across all stages. No AFK forfeiture; settle T02 before its dependent transitions.

Each slice includes contract/state/privacy tests, matching UI fixture projections and progressive integration. B executes rules only in Solidity; A supplies scenarios/expected results rather than a second engine. The independent token slice uses separate models/adapters/components and never changes game outcomes.

## Validation and implementation evidence

Apply the complete scenario table in [SECURITY.md](SECURITY.md): unauthorized peeks, no automatic transfer/penalty ACLs, monotonic target versions, concurrent/stale/invalid distinction, delayed source selection, permissionless random timeout, exact saved-clock resume, bounded pause recovery, hole-first expansion, signed competition ties and partial-reveal idempotence. Test intentional wrong snaps under accepted rules, not an invented mitigation.

Local FHE mocks are not real confidentiality proof. Verify actual selective decryption and request behavior on Sepolia, measuring latency before choosing recovery duration. Test token confidentiality/authorization, standalone transfer results, unsupported networks, address verification and independence from game availability/results. All durations configurable, with accelerated values approved before final demo.

No application tests are rerun or implemented for this documentation-only revision. README retains historical Phase 2A evidence separately; never claim documented game/token features are implemented.

## Deployment and submission — future authorization

Recheck the [official challenge](https://www.zama.org/post/zama-developer-program-mainnet-season-5-confidential-gaming) before submission; preserve the Sepolia contract/frontend/documentation and human pitch requirements recorded in the existing project baseline. The earlier reviewed announcement listed a three-minute real-person video pitch, X introduction and December 14, 2026 23:59 AOE deadline; reverify current external requirements before publishing/submitting.

After explicit deployment authorization and checks, record genuine network/addresses/versions, host the frontend, verify full multiwallet play and the standalone Sepolia token demonstration. Keep secrets outside Git/browser output, provide placeholder-only environment examples when actually needed, and document limitations. Human pitch/social/submission publication requires authorization; no posts or messages are sent now. Event rewards are separate from the mock token and never imply player stakes or game payouts.

## Blockchain developer handover

- Build Solidity/FHE authority with the approved phases, versioned public discard and strict occupied-instance guards. Keep ownership/ACL independent.
- Implement post-validation transfer continuation and ten-second random-timeout source; permissionless timeout eligibility and saved snap-budget resume are required.
- Preserve 15 initial / 40 action-power / 15 snaps / 5 decision / extra 10 transfer / 60 final budgets, verified pauses and bounded recovery. Private SDK completion is not automatically contract-observable; measure Sepolia and settle O04/T01/T02 mechanisms with A.
- Verify independent 1/52 generation, uniform verifiable starter, no biased exhaustion and no silent hand cap. Penalties refill holes then append; ascending-hole order still needs confirmation.
- Freeze/retry final reveal safely and produce competition ranks with shared winners; never alter verified results or finalize twice.
- Deliver additional ERC-7984 Sepolia mock cUSDT balances/standalone transfers with A's UI, verified address only and no mainnet/real funds/game coupling. Finalize exact types/ABI/events/flows jointly before dependent implementation.

## Completion boundary

The current task integrates applicable frontend resources on `frontend`, preserves the finalized cinematic UI, local practice, all prior untracked assets, backend/Solidity and ABI files, and records actual verification. Do not commit, push, deploy or send network transactions.
