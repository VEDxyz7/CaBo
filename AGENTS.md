# CABO — coding-agent instructions

@/Users/vedparikh/.codex/RTK.md

## Purpose and current scope

CABO is a confidential multiplayer memory and strategy card game for the Zama Developer Program Mainnet Season 5 — Confidential Gaming. Players seek the lowest card-value total. Zama FHE protects hidden cards and selective information access. The final game must run on Ethereum Sepolia with the contract as the authoritative game engine.

This repository is in **initialization and documentation only**. Do not implement application code, initialize Next.js or Hardhat, install packages, select dependency versions, write contracts, generate wallets, or deploy until the user explicitly approves the next phase. Documented features are not implemented features.

## Team ownership

| Workspace / concern | Primary owner | Responsibilities |
| --- | --- | --- |
| `frontend/`, game rules and local reference engine | Developer A | Rules clarification, TypeScript engine, UI/UX, animations, mocks, gameplay tests and demo |
| `contracts/`, blockchain and FHE | Developer B | Solidity, Hardhat, encrypted randomness, ACLs, decryption, on-chain state, security and Sepolia deployment |
| Integration boundary and `docs/` | Both | Shared models, operation interfaces, wallet/SDK integration, documentation and end-to-end tests |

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

- Keep `frontend/` and `contracts/` empty except for `.gitkeep` during initialization.
- Keep documentation precise, linked and internally consistent. Prefer one canonical explanation with links over duplicated specifications.
- Label established rules, agreed revisions, proposed implementation choices and unresolved decisions explicitly.
- Before implementation, verify compatible toolchain versions and exact FHE APIs against [official Zama documentation](https://docs.zama.org/protocol). No versions are selected yet.
- Keep secrets, private keys, credentials and real environment files out of Git. Only safe, placeholder-only examples such as `.env.example` may be tracked.
- Do not fabricate deployment addresses, API credentials, test results or implementation status.
- A separate backend/database is outside the initial architecture unless a concrete need is documented and approved.

## Gameplay changes

- Do not change game rules without explicit approval. Do not resolve open design decisions silently.
- Preserve stable card-slot identities, permanent holes after removal, and expanded hands; do not compact or reorder slots automatically.
- Maintain the infinite independent 52-identity sampling model, including unlimited duplicates and valid negative scores.
- Require meaningful tests for gameplay changes: reference-engine tests, contract state/authorization tests, and integration tests as appropriate. Update affected documentation in the same change.
- Keep the local engine a reference prototype. The final frontend must not override contract state or maintain a competing authoritative engine.
- Both developers must approve final shared models, signatures and events before integration depends on them.

## Confidentiality and safety constraints

- Ownership and viewing permission are independent. Owning a card does not authorize decrypting it.
- Retain contract computation access to encrypted cards. Grant player access only for rule-authorized draws or peeks; initial access is to the bottom two cards only.
- Blind swaps and snap transfers must not automatically grant recipient access. Existing permissions and human knowledge may persist; do not claim FHE erases memory.
- Do not expose unauthorized plaintext in UI state, event payloads, logs, APIs or mock player views. A local mock is not cryptographically secure.
- Verify public decryption proofs before accepting discards, comparison results or final reveals as authoritative. Encrypted booleans are not Solidity booleans.
- Bind decryption results to the intended game/action/state, reject replay and stale targets, and prevent repeated actions and duplicate removal.
- Investigate handle/state-transition tracking risks. Finalize uniform encrypted sampling and retry exhaustion before production use; never silently use a biased fallback.
- Preserve the free-to-play scope: no entry fees, stakes, escrow, deposits, refunds or monetary prizes. Sepolia ETH is for gas only. cUSDT is not a core dependency.

## Completion discipline

State what was actually changed and verified. Do not claim documentation proves an implementation works. For this initialization task, verify the requested files, Markdown consistency, repository tree and Git status; stop without implementation, commits, pushes or deployment.
