# Implementation plan

Status: roadmap only. **Only M0 initialization is in scope now.** No later milestone may begin until the user approves the next phase. No dependencies, contracts, engine, tests or deployments have been created by this task.

Prioritize one complete playable confidential game over optional features. Developer A and Developer B work in parallel after approval, with shared integration checkpoints. Neither modifies the other's workspace without approval. Dates and effort estimates are not promised here.

## Responsibilities and coordination

| Owner | Primary work | Shared obligations |
| --- | --- | --- |
| Developer A | Rules and ambiguity resolution, TypeScript reference engine, mock adapter, UI/UX and animation, gameplay tests and demo | Approve data models/interface, pair on wallet/SDK UX, integration and end-to-end testing |
| Developer B | Solidity/Hardhat, FHE, encrypted randomness, ACLs and decryption, authoritative state machine, wallet/SDK integration, security and Sepolia | Explain contract constraints, approve interface with A, integrate and validate gameplay |

Read the relevant specifications before work. Keep [DECISIONS.md](DECISIONS.md) current. Both developers approve shared interfaces; game-rule changes need explicit user approval. A mock implementation does not resolve an open decision by precedent.

## Milestones, dependencies and acceptance

| Milestone | Owners / dependencies | Deliverable and acceptance criteria |
| --- | --- | --- |
| M0 — Initialization | Both; current task | Requested Markdown files, `.gitignore`, empty tracked workspace placeholders, Git initialized only if absent; verify links/consistency and show tree/status. No code, packages, versions, commits, pushes or deployment. |
| M1 — Rules and integration baseline | A + B; approval after M0 | Resolve blocking decisions for the next slice; agree provisional public/private models, stable IDs and adapter lifecycle. Record explicit approvals and exact invariants. Unresolved items remain visible. |
| M2 — Minimal FHE proof of concept | B; next-phase approval and official API/version verification; parallel with M3 | Demonstrate encrypted generation, contract computation access, selective user decryption and verified public disclosure. Multiple-wallet tests deny unauthorized access. No owner-wide hand ACL. Document sampling/exhaustion behavior or block production use until resolved. |
| M3 — Local TypeScript reference engine | A; approved rules for each implemented slice, M1 models; parallel with M2 | Pure game logic separate from UI; deterministic/test-controlled fixtures; stable holes, expanded hands, duplicate instances, all snap outcomes, CABO and signed scores. Tests cover behavior; mock player projections expose only permitted values. Explicitly label local security limits. |
| M4 — Frontend with mock adapter | A; M1/M3 slices | Landing/tutorial/lobby/create-join/table/overlays/results, all required interactions and viewpoints; desktop/mobile layout, pending/error states, timers and restored state. Provisional visual direction requires O13 approval; no claim of live FHE. |
| M5 — Authoritative contracts | B; M1/M2 plus decisions for each slice | Complete state machine, setup, draw, replacement/discard publication, powers, snaps, timeout recovery, CABO, final window/reveal/scoring. Authorization, proof/replay and gameplay tests pass; no plaintext hidden-card shortcuts. |
| M6 — Progressive integration | A + B; approved interfaces and completed M4/M5 slices | Replace mock paths incrementally with blockchain adapter; wallet/SDK flows, confirmed state, pending decryption, rejected transactions and reconnect recovery work. Contract is sole authority. |
| M7 — End-to-end and security validation | Both; M6 complete | Full multiplayer rounds in local supported FHE test environment, all rule/security scenarios and multiwallet denial tests; resolve or disclose material issues and prove liveness with AFK/disconnected player. No implementation success inferred only from documentation. |
| M8 — Sepolia, frontend and submission | B deployment lead, A demo lead; M7, verified current official requirements and explicit deployment authorization | Deploy and verify actual network/addresses, host frontend on Vercel, complete full multiwallet Sepolia game, record limitations, produce required submission materials. Never invent deployment results. |

M2 starts immediately in the approved implementation phase rather than waiting for the UI. A functional UI cannot compensate for unproven selective decryption or an infeasible reveal path.

```mermaid
flowchart LR
    Init[M0 Documentation] --> Approval[User approves next phase]
    Approval --> Shared[M1 Rules and shared interface]
    Shared --> FHE[M2 FHE proof of concept]
    Shared --> Engine[M3 Reference engine]
    Engine --> UI[M4 Mock frontend]
    FHE --> Contracts[M5 Contracts]
    UI --> Integration[M6 Progressive integration]
    Contracts --> Integration
    Integration --> Test[M7 End-to-end and security]
    Test --> Ship[M8 Authorized deployment and submission]
```

## Decision gates

- **Before initial setup:** O07 practical limits, O08 encrypted sampling and O12 initial peek transition. A synthetic local fixture may support UI work but cannot settle on-chain randomness or confidentiality.
- **Before clock/endgame implementation:** O03 CABO call timing, O04 pending-decryption expiry and O10 shared clock allocation. Resolve O06 before final numeric ranking behavior.
- **Before opponent snaps:** O01 exchange selection, O02 selection timing, O05 ordering/staleness and O09 abuse review. Evaluate proposed sequential P01 with asynchronous proof delays and cost.
- **Before integrated ABI reliance:** O14 shared models, signatures, events, completion mechanisms and error semantics jointly approved. Draft function names alone are insufficient.
- **Before frontend design signoff:** O13 interaction and visual design, including mobile, empty slots and expanded hands.
- **Before optional scope:** O11 token demonstration confirmed useful, feasible and independent of game outcomes/stakes. It is not a blocker for core game delivery.

These gates do not authorize guessing unresolved rules. Work on independent approved slices may continue while a question is open.

## FHE feasibility checklist for M2

1. Verify current official Solidity/FHEVM, Hardhat, SDK and network compatibility; record selected versions only in the implementation phase.
2. Generate encrypted card identities without exposing hidden values; analyze uniform 52-identity mapping and exhaustion/retry behavior. Verify encrypted random starting-seat selection as well.
3. Retain contract access, grant one explicit viewer access, and prove another wallet is denied. Include a hand owner denied access to an unseen own card.
4. Move a card between owners without granting the new owner decryption permission. Document permission persistence and handle tracking.
5. Privately view an authorized card and publicly reveal a designated discard through the supported proof-verified path. Reject mismatched/reused proofs.
6. Demonstrate the encrypted rank-comparison lifecycle needed by snaps; never branch directly on an encrypted boolean. Measure latency/cost and use it to resolve O04/O05/O10.

If a required guarantee cannot be demonstrated, record the limitation and resolve the design before implementing dependent gameplay.

## Progressive game and integration slices

1. Lobby, seating, encrypted setup, initial authorized peeks, starter and read projection.
2. One complete normal turn: private draw, direct discard or occupied-slot replacement, verified target publication and next turn.
3. Powers: 7/8 own peek, 9/10 opponent peek, Jack blind swap, Queen pair peek/optional swap, and skip.
4. All four snap outcomes, unseen penalties, stable holes, transfer permissions, sequential chains and stale-target handling under approved decisions.
5. CABO schedule, final turns, separate final snap window, verified final reveal, signed totals and approved ties.
6. Timers, AFK recovery, pending-request recovery, reconnection and failure UX across every preceding slice.

Each slice includes tests and documentation updates. Timers and asynchronous states should shape interfaces early even if broader recovery testing occurs later. Do not postpone proof/ACL checks as optional hardening.

## Validation strategy

Developer A tests the local engine with deterministic fixtures and checks every player-facing projection. Developer B tests contract authorization, valid/invalid transitions, proof integrity, randomness assumptions and all rule outcomes. Both compare the same approved scenarios across mock and on-chain adapters and run full rounds with distinct wallets.

Use the scenario matrix in [SECURITY.md](SECURITY.md), including negative scores, empty hands, duplicate identities, unbounded-rule versus practical-capacity behavior, all powers, wrong opponent snaps, AFK and delayed proofs. Verify transaction confirmation, user rejection, reverts, lost events, reconnects and finalization recovery. Record actual results and material limitations; do not claim a local mock proves cryptographic confidentiality.

The complete-game gate requires a full round from lobby through final verified rankings, with no manual plaintext state edits or alternate frontend authority. The final Sepolia run must demonstrate real FHE privacy, not just hidden card graphics.

## Deployment and submission checklist — future work

Recheck the [official Season 5 announcement](https://www.zama.org/post/zama-developer-program-mainnet-season-5-confidential-gaming) before submission. As reviewed on 2026-12-08, it calls for a Zama game deployed on Sepolia, contract plus frontend, clear documentation, a three-minute real-person video pitch and an X introduction post. It excludes AI-generated pitch video/voice and lists the deadline as December 14, 2026 at 23:59 AOE. These are external requirements, not a claim of submission or authorization to publish.

After tests pass and deployment is authorized:

- Deploy actual contracts to Sepolia, record genuine addresses/network/tool versions and verify the deployment using the supported tools.
- Configure only necessary public frontend settings; keep private credentials outside Git and the browser bundle. Supply safe environment examples when needed.
- Deploy the frontend to Vercel and validate it against the actual contract with multiple wallets, including wrong-network and recovery flows.
- Update README with real setup instructions, reproducible tests, deployment links and honest feature/limitation status.
- Prepare the human pitch, gameplay capture, documentation and submission links. Prepare social copy for review; publishing/submitting requires explicit authorization. No messages or posts are sent in this task.

The event's cUSDT rewards are separate from CABO's player economy. No player fee, stake, escrow, funding verification, prize pool, deposit or refund is included. Optional mock-token work must remain isolated and cannot delay the playable game.

## M0 completion boundary

For this task, inspect existing files, initialize Git only when needed, create the requested documentation and placeholders, check internal consistency and ignore patterns, display the repository tree and Git status, and stop. Do not proceed to M1–M8, install packages, commit, push or deploy without further instruction.
