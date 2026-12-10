# Implementation plan

Status: G2–G4 contract slices and the W1 wallet/token helper slice have local implementations and tests; G5 wallet-to-game E2E, audit and live Sepolia validation remain pending. The local suite covers paid lobby funding/refunds, K=12 exhaustion/retries, 2–4-player setup, powers, versioned snaps, hidden hole-first penalties, delayed transfers/saved clocks, CABO/final turns, proof-checked reveal, signed scoring/ranks, payout claims and abandonment refunds. No deployment, wallet connection or token transaction is claimed.

## Architecture and responsibilities

Implement the sole game engine directly in Solidity with Zama FHE. No complete off-chain TypeScript engine or later rewrite. TypeScript serves UI/shared models/interactions, prepared mock states/adapters and test harnesses that exercise Solidity rather than a second rules oracle.

A owns rules/frontend/UI/UX/mocks/gameplay testing and token components. B owns Solidity/FHE/randomness/permissions/security/deployment and confidential token integration. Both agree on contract interfaces, semantic phases, events/models and private/proof lifecycle before extensive dependent work, then integrate each available feature progressively. Workspaces remain separate unless approved.

The game is paid: creator-selected fixed cUSDTMock stake, exact proof-verified funding, escrow, equal rank-1 pot split and exact one-time lobby/abandonment refunds. All token calls stay inside Escrow; the game never branches on balances. Use Sepolia test tokens and Sepolia ETH for gas only, never mainnet tokens or real funds.

## Milestones and acceptance gates

| Milestone | Owner / dependency | Acceptance |
| --- | --- | --- |
| G1 — Feasibility and wallet W1 | B; local helper slice implemented, live feasibility pending | EIP-6963 discovery/selection, Sepolia enforcement, configured token/registry preflight, test-token mint/approve/wrap and short-lived operator-approval helpers exist. No wallet action was performed. The recorded live read-only check was for a different wrapper/underlying pair than the supplied candidate addresses; live ACL/proof flow and sampler HCU/latency remain pending. |
| G2 — Lobby and basic actions | B; local implementation/tests complete; read-only token verification reported; live feasibility pending | Escrowed lobby, exact funding proof/refunds, dealing/starter/peek, draw/discard/replace, powers and bounded proof recovery are implemented and locally tested. Money-loop, public-decrypt, HCU and latency checks remain pending. |
| G3 — Snaps and clocks | B; implemented locally and contract-tested; live FHE behavior pending | Versioned snaps, proof-gated throw validation, hole-first hidden penalties, delayed correct-snap transfer, encrypted-selector timeout transfer, exact saved-time resumption, timeout routes and stale-validation recovery. Deployment-level pause/latency validation remains later work. |
| G4 — Endgame and settlement | B; implemented locally and contract-tested; live behavior pending | CABO schedule, final snaps, chunked verified reveal, signed scoring/ranks, payout claims, permissionless inactivity abandonment and exact refunds. Stop before G5 until this local gate is reported and the user authorizes the next milestone. |
| G5 — Wallet end-to-end | B, after stable ABI and G4 | Multiwallet Sepolia paid game, reconnect/account/chain changes, full proof lifecycle, claim and refund; separate authorization required before deployment. |
| M0 / Phase 2A | Historical docs/scaffold only | No frontend application or wallet UI exists in this checkout. Only the newly approved W1 integration helpers are in `frontend/src/lib/web3/`. Historical checks do not prove current game/token functionality. |
| M1 — Shared boundary | Both, before extensive dependent implementation | Preserve approved rules; agree exact game/token interfaces, models, events, encrypted types and request/proof errors. Separate finalized policy from remaining mechanisms. |
| M2 — FHE proof of concept | B, parallel with A models/fixtures | Contract retains access; authorized viewing works and unrelated wallets are denied; verified discard and encrypted comparison demonstrated. Analyze independent 1/52 sampler/retry exhaustion and verifiable uniform starter. Measure real Sepolia latency before recovery duration selection. |
| M3 — Frontend fixtures/models | A, agreed per-feature boundary, parallel with M2/M5 | Prepared per-viewer snapshots for Ready/initial peek, timers, validation/transfer, wrong/stale outcomes, paused/recovery states and partial reveal; stable slots/hole refill/shared ranks. No complete rules simulator. |
| M4 — Frontend feature slices | A, M1/M3 per feature | Required screens/interactions and responsive design, pending/rejection/reconnect UX, mock token components separately labeled; exact final design O13 remains open. |
| M5 — Solidity/FHE engine slices | B, M1/M2 and affected technical gates | Approved game rules, phased clocks, snap versions/transfer continuation, permissionless timeout checks, no new owner ACL, verified reveals and one-shot signed results/ranks, with tests per slice. |
| M6 — Progressive integration | Both, each available M4/M5 feature | Connect available contract reads/actions immediately; verify confirmation/decryption/recovery and refresh. Do not wait for all UI/contracts; never patch real state with a mock result. |
| M7 — Complete-game/security gate | Both, tests throughout M2–M6 | Full rounds of actual Solidity game, distinct wallets, AFK/late proof/retry cases, shared winners; test all SECURITY scenarios and unresolved-mechanism decisions before dependent release. |
| M8 — Escrow integration | B, after token address verification | Wrapper/underlying/registry passed read-only checks. Validate exact funding, refunds and payouts in a live paid-game only after the G5 deployment authorization. |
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

Escrow is required for entry and settlement but cannot authorize gameplay or decide card outcomes. No TypeScript rules-engine milestone exists.

## Remaining decision gates

Use [DECISIONS.md](DECISIONS.md#implementation-blocker-matrix), not the superseded all-open list. Workflow-v3 fixes the paid-game economy, pause/recovery defaults, player bounds, exact sampler policy, both timing presets, hole order, starter/transfer random selection and chunked reveal.

- Agree the ABI/events/types/decryption lifecycle before Developer A depends on the local draft; W1 helpers exist but no frontend UI or contract integration has started.
- Complete distribution/exhaustion analysis for the sampler, creator-independent uniform starter and pre-drawn random occupied-card timeout selector; document the bounded selector bias.
- Joint maximum-hand/gas strategy without dropped penalties; measure 16/32/64-slot reveal costs.
- Test one-slot pause accounting, 10-second private-view grace, 120-second recovery and 1,800-second abandonment.
- G4 chunk-of-eight reveal, scoring and claim mechanics are implemented locally; measure growth/reveal cost at 16/32/64 slots and validate live proofs before release.
- A final UI design; the recorded read-only check does not verify the separate user-supplied candidate wrapper/underlying/registry mapping. Live money-loop validation awaits separately authorized deployment.

## Progressive game slices

1. Lobby for 2–4; four encrypted cards; uniform on-chain starter; simultaneous 15-second bottom-two peek and Ready/expiry; UI hiding distinct from persistent permission/knowledge.
2. Combined 40-second draw/action/power budget; verified versioned discard; early completion immediately starts normal 15-second snaps.
3. Optional powers and skips with rule-authorized private access, pair-bound Queen swap, no power from replacement/snapping.
4. **Locally implemented/tested:** sequential expected-version snapping, proof-validated throws, hidden hole-first penalties and snap exclusion during validation.
5. **Locally implemented/tested:** correct-opponent continuation through `AWAITING_SNAP_TRANSFER`, separate occupied-source selection or encrypted-selector timeout transfer, no new recipient ACL, and resumption of the saved snap remainder. Live proof timing and exhaustive pause/recovery behavior remain unverified.
6. **Locally implemented/tested:** five-second post-snap CABO/continue, exact final-turn roster, separate 60-second final snaps, frozen final reveal snapshot, chunk-of-eight proof-verified cards, signed totals, competition ranks/shared winners and one-time payout claims.
7. **Locally implemented/tested:** G2–G4 timeout/recovery routes, permissionless inactivity abandonment and exact one-time refunds. G5 reconnect/error UX and live FHE behavior remain future work. No AFK forfeiture; preserve the approved T02 routing.

Each slice includes contract/state/privacy tests, matching UI fixture projections and progressive integration. B executes rules only in Solidity; A supplies scenarios/expected results rather than a second engine. Escrow has separate funding state but cannot alter gameplay outcomes.

## Validation and implementation evidence

Apply the complete scenario table in [SECURITY.md](SECURITY.md): unauthorized peeks, no automatic transfer/penalty ACLs, monotonic target versions, concurrent/stale/invalid distinction, delayed source selection, permissionless random timeout, exact saved-clock resume, bounded pause recovery, hole-first expansion, signed competition ties and partial-reveal idempotence. Test intentional wrong snaps under accepted rules, not an invented mitigation.

Latest local G2–G4/W1 evidence: `npx hardhat compile --force` compiled 29 Solidity files; `npm test` reported 33 passing; `npx tsc --noEmit` passed; `npm run export:abi` exported the local ABI with `not-deployed`/`not-configured` status. `npx hardhat run scripts/dry-run-deploy.ts` succeeded on local chain 31337; `CaboGame` runtime measured 22,775 bytes (1,801 bytes below the 24,576-byte limit) and local deployment gas estimate was 6,133,908. Tests cover sampling/retries, funding/refunds, 2–4-player setup, powers, stale/forged snap proofs, multi-hole penalties, transfers and saved clocks, CABO timing/final-turn order, final-window snaps, chunked reveal/replay rejection, signed scores/ranks, payout remainder/claims and abandonment refunds. These local checks do not prove live game confidentiality or paid-game behavior.

Local FHE mocks are not proof of live confidentiality. Verify ACL denial, public-decrypt proof binding, funding and card disclosures on Sepolia only after valid addresses and funded keys are available. Measure sampler HCU at K=8/12/16 and proof latency. Test exact stake, underfunding/refund, pot conservation, wrong-chain rejection and wallet changes. Standard and relaxed timing presets are fixed in Workflow-v3.

G2 validation and every later gate must record actual outputs. Never claim documented game/token features are implemented or treat a local FHE mock as proof of live confidentiality.

## Deployment and submission — future authorization

Recheck the [official challenge](https://www.zama.org/post/zama-developer-program-mainnet-season-5-confidential-gaming) before submission; preserve the Sepolia contract/frontend/documentation and human pitch requirements recorded in the existing project baseline. The earlier reviewed announcement listed a three-minute real-person video pitch, X introduction and December 14, 2026 23:59 AOE deadline; reverify current external requirements before publishing/submitting.

After separate explicit deployment authorization and checks, record genuine network/addresses/versions, host the frontend, verify full multiwallet paid play, funding, claims and refunds. Keep secrets outside Git/browser output, provide placeholder-only environment examples, and document limitations. Human pitch/social/submission publication requires authorization; no posts or messages are sent now.

## Blockchain developer handover

- Build Solidity/FHE authority with the approved phases, versioned public discard and strict occupied-instance guards. Keep ownership/ACL independent.
- Implement post-validation transfer continuation and ten-second random-timeout source; permissionless timeout eligibility and saved snap-budget resume are required.
- Preserve standard 15/40/15/5/10/60 and relaxed 30/60/25/10/15/60 budgets; use one public-proof pause slot, ten-second private-view grace, 120-second recovery and 1,800-second abandonment.
- Verify independent 1/52 generation, uniform verifiable starter, no biased exhaustion and no silent hand cap. Penalties fill ascending-index holes then append.
- Freeze/retry final reveal safely and produce competition ranks with shared winners; never alter verified results or finalize twice.
- Keep all ERC-7984 calls in escrow: exact per-game funding, proof-verified validity flag, one-time exact refunds and rank-1 payout claims. The user-supplied candidate pair is distinct from the wrapper/underlying/registry checked in the recorded read-only Sepolia output; verify the exact candidate mapping before any future deployment. Live money-loop verification remains pending.

## Completion boundary

G4 and the W1 helper slice are implemented and tested locally; this report is the G4 gate handover. Stop before G5 until the user authorizes that milestone. Do not deploy, generate keys, commit or push. The frontend application remains absent; only the approved new `frontend/src/lib/web3/` integration directory was added.
