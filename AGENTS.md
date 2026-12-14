# CABO — coding-agent instructions

@/Users/vedparikh/.codex/RTK.md

## Purpose and current scope

CABO is a confidential multiplayer memory and strategy card game for the Zama Developer Program Mainnet Season 5 — Confidential Gaming. Players seek the lowest card-value total. Develop the authoritative **on-chain** game engine directly in Solidity with Zama FHE, targeting Ethereum Sepolia. The user explicitly authorized a separate complete TypeScript engine for free-to-play offline bot practice on 2026-12-11. That local engine must never supply live blockchain outcomes or replace contract authorization.

**Current task: complete the interactive valueless Sepolia mock-cUSDT multiplayer frontend on the existing `frontend` branch.** Root `frontend/` is canonical. A complete local TypeScript game engine, knowledge-limited bots, randomized full matches, practice UI, tests and frontend checks are explicitly authorized. Reuse shared cards/table/results; keep practice authority separate from `src/lib/web3/`. Preserve all backend and Solidity files. Do not introduce real-money/mainnet functionality, deploy, submit blockchain transactions from agent tools, commit or push. Wallet UI may support the user-authorized valueless Sepolia simulation.

The prior prohibition on a complete TypeScript engine is superseded **only for local practice**. Prepared scenarios remain developer tools, not the primary game. Original approved gameplay rules remain the baseline. Practice-only conventions for unresolved mechanisms (hole order, timeout routing and casual clocks) are documented in [frontend/PRACTICE.md](frontend/PRACTICE.md); they do not finalize on-chain decisions. Solidity/FHE remains authoritative for future on-chain gameplay. Live integration blockers remain explicit. The 2026-12-14 request authorizes existing UI integration and public Sepolia reads, but prohibits network transactions, economic flows, Solidity/ABI edits, commits, pushes and deployment. The latest explicit user clarification supersedes the earlier non-wagering-only restriction solely for freely minted, non-redeemable mock cUSDT on Sepolia. Connect token mint/approval/wrap, one-hour operator approval, confirmed seat funding and contract-calculated final mock-token allocations using existing adapters. No purchases, redemption, bridges, cash-out or mainnet are authorized. Recheck chain/code/minimum, reviewed runtime hashes, token identities and registry association before all transactions. See [multiplayer guide](frontend/MULTIPLAYER.md). See [integration status](frontend/INTEGRATION_STATUS.md).

## Team ownership

| Workspace / concern | Primary owner | Responsibilities |
| --- | --- | --- |
| `frontend/` and game rules | Developer A | Rules clarification, frontend, UI/UX, animations, mock states/adapters, gameplay testing/demo and mock cUSDT frontend components |
| `contracts/`, blockchain and FHE | Developer B | Authoritative Solidity game logic, Hardhat, Zama FHE, encrypted randomness, decryption permissions, contract security/deployment and confidential mock-token integration |
| Integration boundary and `docs/` | Both | Agree on contract interfaces, game phases, events and data models before extensive implementation; integrate features progressively, document and test end to end |

Developer A understands the game thoroughly and has limited blockchain experience. Developer B has blockchain experience. Explain integration expectations plainly. Developer B leads wallet and Zama SDK integration in coordination with Developer A's frontend.

Do not modify the other developer's workspace without their explicit approval. Cross-workspace work requires coordination; do not assume a shared filesystem grants that approval. Preserve unrelated files and uncommitted changes. Do not commit or push unless requested.

## Read before coding

Read this file and the relevant documents before changing behavior:

1. [README.md](README.md): purpose, scope and status.
2. [docs/GAME_RULES.md](docs/GAME_RULES.md): established gameplay rules and examples.
3. [docs/DECISIONS.md](docs/DECISIONS.md): decision status and unresolved questions.
4. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): authority, state boundaries and integration.
5. [docs/CONTRACT_INTERFACE.md](docs/CONTRACT_INTERFACE.md): provisional operations and models.
6. [docs/SECURITY.md](docs/SECURITY.md): confidentiality constraints and test requirements.
7. [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md): sequence and acceptance criteria.

These documents are the source of truth. The game rules define behavior; the decision register records which choices are still open; architectural and interface proposals cannot override either. If documents conflict, report the exact conflict and obtain clarification before implementing the affected behavior. Do not silently choose a rule.

## Repository conventions

- Keep this frontend task on the existing `frontend` branch. Preserve unused placeholders, backend files and Solidity contracts. Only the explicitly authorized valueless Sepolia simulation may use mock-token funding/claims; no real-money wagering flows.
- Keep documentation precise, linked and internally consistent. Prefer one canonical explanation with links over duplicated specifications.
- Label established rules, agreed revisions, proposed implementation choices and unresolved decisions explicitly.
- Verify frontend versions against official framework/tool documentation and package engine/peer requirements; pin direct dependencies and preserve `frontend/package-lock.json`. Retain the incoming `@zama-fhe/relayer-sdk@0.4.1`; use the existing ethers wallet architecture, with no Wagmi/RainbowKit. Blockchain/FHE version changes must be checked against [official Zama documentation](https://docs.zama.org/protocol) in their approved implementation phase. Frontend initialization does not establish future SDK compatibility.
- Keep secrets, private keys, credentials and real environment files out of Git. Only safe, placeholder-only examples such as `.env.example` may be tracked.
- Do not fabricate deployment addresses, API credentials, test results or implementation status.
- A separate backend/database is outside the initial architecture unless a concrete need is documented and approved.

## Gameplay changes

- Do not change game rules without explicit approval. Do not resolve open design decisions silently.
- Preserve stable card-slot identities and occupied positions; never compact/reorder. Removal leaves a hole until an explicit rule fills it. Penalties fill existing holes first, then append only required slots; they remain hidden without automatic decryption access. Ascending hole index is proposed, awaiting confirmation.
- Maintain the infinite independent 52-identity sampling model, including unlimited duplicates and valid negative scores.
- Require meaningful tests for gameplay changes: tests exercising the Solidity engine, contract state/authorization tests, UI/viewer-projection tests and integration tests as appropriate. Update affected documentation in the same change. Test scenarios and expected outcomes do not require a duplicate rules engine.
- Use TypeScript for components, shared data models, presentation/UI state, contract interactions, mock states/adapters and test harnesses. A complete engine implementing these operations is now authorized in `frontend/src/game/practice/` solely for offline practice; never use it as live-state authority.
- Mock adapters may select prepared scenario snapshots and simulate pending/error UI states. They must not become a general rules simulator or live-state authority. Mock player views must honor the same public/private projection boundary; mocks are not cryptographic protection.
- Solidity enforces on-chain game transitions and outcomes in contract tests and on Sepolia. The separate practice engine enforces only local bot matches. The frontend renders contract state; input hints, disabled controls and optimistic UI do not authorize an action or decide a result.
- Both developers must agree on contract interfaces, game phases, events and public/private data models before extensive implementation. Approve each feature's signatures, errors and asynchronous lifecycle before depending on them; integrate individual contract features as they become available.
- Use the scoped blocker matrix in `docs/DECISIONS.md`. Do not silently settle a question in mock fixtures or let one feature's unresolved detail block independent work unnecessarily.

## Finalized gameplay and remaining mechanisms

- MVP supports 2–4 players, four starting cards and zero minimum hand size. Maximum hand size remains pending technical discussion; no silent cap or discarded excess penalties. Opening/draw/penalty identities independently have probability 1/52; B must finalize sampling/exhaustion with no biased fallback.
- Uniformly choose the starter among participants using verifiable on-chain randomness; creator cannot choose. Initial bottom-two peek is simultaneous for 15 seconds; all Ready or expiry starts the random starter. Hiding UI faces is not permission revocation, forgetting or proof of private SDK completion.
- Standard active budgets: draw/action/power together 40 seconds, normal snaps 15, post-snap CABO/continue 5; additional transfer selection 10; final snaps 60. Early action/power completion starts snaps. All configurable; Demo preset 2 uses 30/90/45/30/30/90 seconds. Base 60-second turn excludes approved pauses/transfers.
- CABO only after normal snaps and before next turn, once, by active player. Caller gets no more turns but can snap; each other player gets exactly one final turn before separate final snaps/reveal. Competition ties are 1, 1, 3, 4 with shared winners and no caller advantage.
- Snaps follow accepted blockchain transaction order with monotonically increasing discard versions and expected-version requests. Validate occupancy and identity/version; reject invalid/stale requests without state changes or gameplay penalties. Block other snaps during validation and transfers.
- Correct opponent snaps enter `AWAITING_SNAP_TRANSFER` after validation/discard. Only then select an occupied own source; after ten seconds a valid timeout randomly selects it. Transfer into the reserved opponent hole without new viewing access, empty source, resume saved normal/final snap time. No empty-hand opponent snap; wrong opponent snaps transfer nothing.
- Retain wrong-snap outcomes: thrown card public/new target, two unseen penalties, opponent hole empty if applicable. Intentional wrong snaps are accepted and assessed during gameplay testing; do not add unapproved mitigations.
- Valid pending decryptions pause relevant clocks; verified completion resumes remaining budgets with bounded recovery. B must design secure observability and choose recovery duration after Sepolia latency tests. Private SDK completion is not automatically on-chain evidence; clients cannot arbitrarily pause/extend deadlines. Nested pauses must not reset/double-count clocks.
- Any account may submit eligible timeout resolution after the applicable deadline; contract verifies phase, eligibility and deadline/pause state. No automatic execution or AFK forfeiture. Exact no-draw/post-snap expiry routes remain T02.
- Retry unresolved final reveals while retaining verified results; prevent duplicate finalization, inconsistent scores and unrelated-proof replay. Exact types/ABI/events/decryption flows remain joint O14 work.

## Included standalone token feature — latest O11

Include Ethereum Sepolia mock cUSDT using ERC-7984, with confidential balance displays and standalone transfers in its separately validated integration slice. B owns confidential token integration; A its frontend components. Use only testnet demonstrations and Sepolia ETH for gas; no mainnet tokens or real funds. Earlier standalone-only restrictions are superseded for the user-authorized valueless Sepolia demo: this deployed contract requires mock-token funding and calculates final mock allocations. Offline practice remains independent and free. Read game/wrapper addresses from `backend/deployments/sepolia.json`; verified underlying/registry identities and runtime hashes live in `frontend/src/lib/web3/multiplayer-policy.json`. Never hardcode addresses in components/adapters or infer token identities. Keep card/balance permissions separate. The latest user clarification authorizes this mock simulation only; backend paid-game documents cannot authorize real funds.

## Confidentiality and safety constraints

- Ownership and viewing permission are independent. Owning a card does not authorize decrypting it.
- Retain contract computation access to encrypted cards. Grant player access only for rule-authorized draws or peeks; initial access is to the bottom two cards only.
- Blind swaps and snap transfers must not automatically grant recipient access. Existing permissions and human knowledge may persist; do not claim FHE erases memory.
- Do not expose unauthorized plaintext in UI state, event payloads, logs, APIs or mock player views. A local mock is not cryptographically secure.
- Verify public decryption proofs before accepting discards, comparison results or final reveals as authoritative. Encrypted booleans are not Solidity booleans.
- Bind decryption results to the intended game/action/state, reject replay and stale targets, and prevent repeated actions and duplicate removal.
- Investigate handle/state-transition tracking risks. Finalize uniform encrypted sampling and retry exhaustion before production use; never silently use a biased fallback.
- Preserve free offline practice. The explicitly authorized Sepolia mock-token simulation may fund seats and return/allocate valueless mock tokens using existing contract methods. Never add real-money prizes, mainnet tokens, purchases, redemption, bridges or cash-out. Sepolia test ETH is for gas.

## Completion discipline

Report actual frontend features, files, dependencies, routes/scenarios, checks and browser QA limits. Keep preview and live status distinct. Verify backend/Solidity files and prior uncommitted work are preserved. Show Git status. Do not commit, push or deploy.
