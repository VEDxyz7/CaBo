# CABO

A confidential multiplayer memory and strategy card game for the **Zama Developer Program Mainnet Season 5 — Confidential Gaming**.

**Status: repository initialization and documentation only.** There is no application, local engine, smart contract, dependency installation, test suite or deployment yet. Implementation requires approval for the next phase.

## The game and the problem

Players begin with four face-down cards in a 2×2 grid and privately view only their bottom two. On each turn they draw, discard or replace a card, and may use a discarded drawn card's power. Players can snap matching ranks to reduce their hands and call CABO to trigger the final round. The lowest final total wins; an empty hand scores zero and negative totals are valid.

A transparent blockchain would expose unseen cards and undermine memory, private peeks and blind swaps. CABO uses Zama Fully Homomorphic Encryption (FHE) to keep card identities encrypted while the contract performs authorized game operations. Players receive selective viewing permissions rather than access to their entire hand. Ownership determines scoring, not permission to decrypt. Previously learned information cannot be erased.

## MVP scope

- Recommended two to four players; rules require at least two and impose no fixed maximum players or hand size. Practical limits remain open.
- Infinite random deck: each opening, drawn and penalty card is independently sampled uniformly from 52 identities; unlimited duplicates are allowed.
- Stable slots with empty holes, expandable hands, optional powers, sequential snap processing proposed, CABO endgame and public final scores.
- Standard 60-second turn including action, power and normal snaps; configurable 20-second demo turn; separate final snap window normally 60 seconds. Detailed timing choices remain open.
- **Free-to-play:** no entry fee, staking, escrow, deposits, refunds or monetary prize pool. Sepolia testnet ETH pays transaction gas. cUSDT is not a core gameplay dependency.
- Final target: Ethereum Sepolia, with the contract as the authoritative source of game state and a Vercel-hosted frontend.

An optional isolated mock confidential-token demo is an open decision; it must not affect outcomes or introduce stakes.

## Planned technology stack

| Area | Planned tools |
| --- | --- |
| Frontend | Next.js, React, TypeScript, Tailwind CSS |
| Contracts and FHE | Solidity, Hardhat, Zama FHEVM, Zama Relayer SDK |
| Wallet and contract integration | Wagmi, Viem, RainbowKit, MetaMask-compatible testnet wallets |
| Network and delivery | Ethereum Sepolia, Git/GitHub, Vercel |

No dependency versions have been selected. Verify compatibility and exact APIs against official documentation before implementation. A backend or database is not required for the initial MVP unless a concrete need is identified.

## Repository structure

```text
CABO/                       # This repository root (current directory: CaBo)
├── AGENTS.md                # Permanent coding-agent instructions
├── README.md                # Project overview and status
├── .gitignore               # Build output, secrets and temporary-file exclusions
├── docs/
│   ├── GAME_RULES.md         # Complete rules and gameplay examples
│   ├── ARCHITECTURE.md       # State, authority, flows and adapters
│   ├── IMPLEMENTATION_PLAN.md # Parallel roadmap and acceptance gates
│   ├── CONTRACT_INTERFACE.md # Draft operations, models and events
│   ├── SECURITY.md           # Threat model, safeguards and test scenarios
│   └── DECISIONS.md          # Confirmed, proposed and open decisions
├── frontend/
│   └── .gitkeep
└── contracts/
    └── .gitkeep
```

## Working together

Developer A owns rules clarification, the local TypeScript reference engine, frontend, mock interactions and gameplay demo. Developer B owns contracts, FHE, randomness, permissions, wallet/SDK integration, security and Sepolia deployment. Both approve shared interfaces and collaborate on integration and end-to-end testing. Read [AGENTS.md](AGENTS.md) before making changes; do not modify the other developer's workspace without approval.

Start with [game rules](docs/GAME_RULES.md) and [decisions](docs/DECISIONS.md), then review the [architecture](docs/ARCHITECTURE.md), [draft interface](docs/CONTRACT_INTERFACE.md), [security requirements](docs/SECURITY.md) and [implementation plan](docs/IMPLEMENTATION_PLAN.md). Open questions are not implementation defaults.

## Official resources

- [Official Season 5 Confidential Gaming challenge](https://www.zama.org/post/zama-developer-program-mainnet-season-5-confidential-gaming)
- [Zama Protocol documentation](https://docs.zama.org/protocol)

The challenge page confirms a game on Zama deployed to Sepolia, a smart contract and frontend, documentation and submission materials. See the implementation plan for the submission checklist. Event rewards do not imply player stakes or an in-game token requirement. Official resources were reviewed on 2026-12-08; recheck them before submission.
