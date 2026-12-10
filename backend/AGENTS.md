# CABO — coding-agent instructions

## Workflow-v3 superseding authority

The attached `Workflow.pdf` supersedes prior documentation-only and free-to-play instructions. The backend implementation must use Solidity/FHE, Sepolia, cUSDTMock escrow, payouts and refunds. Do not modify frontend files outside a separate approved directory. Do not deploy, invent addresses or create wallets/private keys.

@/Users/vedparikh/.codex/RTK.md

## Purpose and current scope

CABO is a confidential multiplayer memory and strategy card game for the Zama Developer Program Mainnet Season 5 — Confidential Gaming. Players seek the lowest card-value total. Develop the sole authoritative game engine directly in Solidity with Zama FHE, targeting Ethereum Sepolia. Do not build a complete off-chain TypeScript engine or a second implementation of the rules to port later.

**Current task: workflow-v3 G4 backend gate.** G2 and G3 have local contract coverage. Complete CABO/final turns, final snaps, proof-checked chunked reveals, scoring, payouts, abandonment/refunds and locally tested W1 helpers. Report actual evidence and blockers, then stop before G5 until this gate is reported and the user authorizes the next milestone. Keep frontend changes confined to the specifically approved new `frontend/src/lib/web3/` directory. Update documentation that conflicts with the paid-game workflow. Do not deploy, generate/store/print private keys, commit or push. Do not invent addresses or claim unrun tests.

Phase 2A frontend initialization is historical. Workflow-v3 approves backend and wallet/SDK implementation through milestone gates; stop and report at each gate. Sepolia deployment, private-key use and public release still require separate authorization. Documented or planned features are not implemented features.

## Team ownership

| Workspace / concern | Primary owner | Responsibilities |
| --- | --- | --- |
| `frontend/` and game rules | Developer A | Rules clarification, frontend, UI/UX, animations, mock states/adapters, gameplay testing/demo and mock cUSDT frontend components |
| `contracts/`, blockchain and FHE | Developer B | Authoritative Solidity game logic, Hardhat, Zama FHE, encrypted randomness, decryption permissions, contract security/deployment and confidential mock-token integration |
| Integration boundary and root Markdown docs | Both | Agree on contract interfaces, game phases, events and data models before extensive implementation; integrate features progressively, document and test end to end |

Developer A understands the game thoroughly and has limited blockchain experience. Developer B has blockchain experience. Explain integration expectations plainly. Developer B leads wallet and Zama SDK integration in coordination with Developer A's frontend.

Do not modify the other developer's workspace without their explicit approval. Cross-workspace work requires coordination; do not assume a shared filesystem grants that approval. Preserve unrelated files and uncommitted changes. Do not commit or push unless requested.

## Read before coding

Read this file and the relevant documents before changing behavior:

1. [README.md](README.md): purpose, scope and status.
2. [GAME_RULES.md](GAME_RULES.md): established gameplay rules and examples.
3. [DECISIONS.md](DECISIONS.md): decision status and unresolved questions.
4. [ARCHITECTURE.md](ARCHITECTURE.md): authority, state boundaries and integration.
5. [CONTRACT_INTERFACE.md](CONTRACT_INTERFACE.md): provisional operations and models.
6. [SECURITY.md](SECURITY.md): confidentiality constraints and test requirements.
7. [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md): sequence and acceptance criteria.

These documents are the source of truth. The game rules define behavior; the decision register records which choices are still open; architectural and interface proposals cannot override either. If documents conflict, report the exact conflict and obtain clarification before implementing the affected behavior. Do not silently choose a rule.

## Repository conventions

- Keep work on the existing checkout and branch; do not initialize or switch repositories. Keep unused frontend directories with `.gitkeep`; leave existing frontend application files unchanged except the approved new integration directory.
- Keep documentation precise, linked and internally consistent. Prefer one canonical explanation with links over duplicated specifications.
- Label established rules, agreed revisions, proposed implementation choices and unresolved decisions explicitly.
- Verify frontend versions against official framework/tool documentation and package engine/peer requirements; pin direct dependencies and preserve `frontend/package-lock.json`. Blockchain/FHE versions remain unselected and must be checked against [official Zama documentation](https://docs.zama.org/protocol) in their approved implementation phase. Frontend initialization does not establish future SDK compatibility.
- Keep secrets, private keys, credentials and real environment files out of Git. Only safe, placeholder-only examples such as `.env.example` may be tracked.
- Do not fabricate deployment addresses, API credentials, test results or implementation status.
- A separate backend/database is outside the initial architecture unless a concrete need is documented and approved.

## Gameplay changes

- Do not change game rules without explicit approval. Do not resolve open design decisions silently.
- Preserve stable card-slot identities and occupied positions; never compact/reorder. Penalties fill existing holes first in ascending index, then append only required slots; they remain hidden without automatic decryption access.
- Maintain the infinite independent 52-identity sampling model, including unlimited duplicates and valid negative scores.
- Require meaningful tests for gameplay changes: tests exercising the Solidity engine, contract state/authorization tests, UI/viewer-projection tests and integration tests as appropriate. Update affected documentation in the same change. Test scenarios and expected outcomes do not require a duplicate rules engine.
- Use TypeScript for components, shared data models, presentation/UI state, contract interactions, mock states/adapters and test harnesses. Do not implement complete dealing, action validation, power/snap resolution, turn progression or scoring as a second off-chain game engine.
- Mock adapters may select prepared scenario snapshots and simulate pending/error UI states. They must not become a general rules simulator or live-state authority. Mock player views must honor the same public/private projection boundary; mocks are not cryptographic protection.
- Solidity enforces all game transitions and outcomes in local contract tests and on Sepolia. The frontend renders contract state; input hints, disabled controls and optimistic UI do not authorize an action or decide a result.
- Both developers must agree on contract interfaces, game phases, events and public/private data models before extensive implementation. Approve each feature's signatures, errors and asynchronous lifecycle before depending on them; integrate individual contract features as they become available.
- Use the scoped blocker matrix in [DECISIONS.md](DECISIONS.md). Do not silently settle a question in mock fixtures or let one feature's unresolved detail block independent work unnecessarily.

## Finalized gameplay and remaining mechanisms

- MVP supports 2–4 players, four starting cards and zero minimum hand size. There is no hand cap or dropped penalty; measure growth/reveal cost at 16/32/64 slots. Opening/draw/penalty identities independently have probability 1/52; use the approved K=12 rejection sampler and never a biased fallback.
- Uniformly choose the starter among participants using verifiable on-chain randomness; creator cannot choose. Initial bottom-two peek is simultaneous for 15 seconds; all Ready or expiry starts the random starter. Hiding UI faces is not permission revocation, forgetting or proof of private SDK completion.
- Standard/relaxed presets: initial peek/action-power/normal snaps/CABO decision/transfer/final snaps are 15/40/15/5/10/60 or 30/60/25/10/15/60 seconds. Early action/power completion starts snaps.
- CABO only after normal snaps and before next turn, once, by active player. Caller gets no more turns but can snap; each other player gets exactly one final turn before separate final snaps/reveal. Competition ties are 1, 1, 3, 4 with shared winners and no caller advantage.
- Snaps follow accepted blockchain transaction order with monotonically increasing discard versions and expected-version requests. Validate occupancy and identity/version; reject invalid/stale requests without state changes or gameplay penalties. Block other snaps during validation and transfers.
- Correct opponent snaps enter `AWAITING_SNAP_TRANSFER` after validation/discard. Only then select an occupied own source; after ten seconds a valid timeout randomly selects it. Transfer into the reserved opponent hole without new viewing access, empty source, resume saved normal/final snap time. No empty-hand opponent snap; wrong opponent snaps transfer nothing.
- Retain wrong-snap outcomes: thrown card public/new target, two unseen penalties, opponent hole empty if applicable. Intentional wrong snaps are accepted and assessed during gameplay testing; do not add unapproved mitigations.
- Public-proof stages use one contract-controlled paused-remainder slot. Private-view grace is at most 10 seconds, ending on next player action or the bound; recovery is 120 seconds. No phase/turn progress for 1,800 seconds permits permissionless abandonment/refunds. Client callbacks cannot pause or extend clocks.
- Any account may submit eligible timeout resolution after the applicable deadline; contract verifies phase, eligibility and deadline/pause state. No automatic execution or AFK forfeiture. No-draw skips directly to the next player without snaps/CABO; CABO decision expiry continues; after CABO call the decision stage is skipped.
- Freeze final reveal, verify chunks of eight once, retry unresolved chunks only, and prevent duplicate finalization, inconsistent scores and unrelated-proof replay.

## Approved paid-game economy

The Workflow-v3 override replaces earlier free-to-play/O11 wording. Each game uses the immutable ERC-7984 cUSDTMock configured at deployment. The creator selects one fixed stake within constructor-defined bounds; every seated wallet pays exactly that stake through a short-lived operator approval. Funding remains pending until a public proof verifies the encrypted transferred-amount equality flag. Never expose the transferred amount or a token balance. At completion, all competition-rank-1 winners split the public pot equally; remainder base units go one each to the lowest winning seat indices. Non-winners receive nothing. `leaveLobby` and inactivity abandonment refund each player's stored transferred amount exactly once. Token calls remain confined to the escrow module; gameplay never branches on token balances.

Use Ethereum Sepolia and test tokens only; Sepolia ETH pays gas. Do not use mainnet tokens or real funds. Verify wrapper, underlying, registry and ERC-7984 support on-chain before configuring an address. The workflow's supplied address strings must pass strict 20-byte validation and on-chain checks; never repair or guess an invalid address.

## Confidentiality and safety constraints

- Ownership and viewing permission are independent. Owning a card does not authorize decrypting it.
- Retain contract computation access to encrypted cards. Grant player access only for rule-authorized draws or peeks; initial access is to the bottom two cards only.
- Blind swaps and snap transfers must not automatically grant recipient access. Existing permissions and human knowledge may persist; do not claim FHE erases memory.
- Do not expose unauthorized plaintext in UI state, event payloads, logs, APIs or mock player views. A local mock is not cryptographically secure.
- Verify public decryption proofs before accepting discards, comparison results or final reveals as authoritative. Encrypted booleans are not Solidity booleans.
- Bind decryption results to the intended game/action/state, reject replay and stale targets, and prevent repeated actions and duplicate removal.
- Investigate handle/state-transition tracking risks. Finalize uniform encrypted sampling and retry exhaustion before production use; never silently use a biased fallback.
- Keep confidential balances and card identities private. Public stakes, pot, funding-validity flags, ranks and payouts are intentionally public under Workflow-v3. Escrow cannot authorize game actions, reveal cards or alter scoring. Never add mainnet tokens or real funds.

## Completion discipline

State what actually changed and was verified. Do not claim documentation proves implementation works or that a local FHE mock proves live confidentiality. At each workflow gate, report exact test output, unverified behaviors, remaining decisions and handover. Never deploy or use private keys without explicit authorization. Preserve unrelated files and uncommitted work; show Git status when available and do not commit or push unless requested.
