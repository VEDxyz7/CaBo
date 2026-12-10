# CABO

A confidential multiplayer memory and strategy card game for the **Zama Developer Program Mainnet Season 5 — Confidential Gaming**.

**Status: G2–G4 contract slices and the W1 wallet/token helper slice have local implementations and tests; G5 wallet end-to-end is not implemented.** The Solidity contracts include paid lobby funding/refunds, proof-gated dealing and draws, starter selection, initial peek, discard/replace, all six power values, bounded proof recovery, versioned snaps, hidden hole-first penalties, delayed opponent-card transfers, clocks/timeouts, CABO/final turns, final snap, chunked public reveal, signed scoring/ranks and escrow payout/refund claims. New W1 helpers live only in `frontend/src/lib/web3/`; there is no frontend app or wallet UI. The implementation is unaudited; local FHE mocks do not establish live confidentiality. Live paid-game, public-decrypt, HCU and latency checks remain pending. The fresh read-only Sepolia output in the latest handover covers wrapper `0x4E7B06D78965594eB5EF5414c357ca21E1554491` and underlying `0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0`, not the separate user-supplied `0x7c5…` / `0x9b5…` candidate pair.

Latest local checks: `npx hardhat compile --force` compiled 29 Solidity files; `npm test` passed 33 tests; `npx tsc --noEmit` passed; `npm run export:abi` generated the local ABI with game status `not-deployed` and token status `not-configured`. The linked-library dry run used only Hardhat chain 31337; `CaboGame` runtime is 22,775 bytes (1,801 bytes below the 24,576-byte EVM limit), with a local deployment gas estimate of 6,133,908. These local checks are not Sepolia deployment or confidentiality evidence.

## Game engine and parallel development

The Solidity contracts, using Zama FHE, are the **sole authoritative game engine**, from local contract development through Sepolia deployment. Develop that engine directly in Solidity; no complete off-chain TypeScript engine will be built or later rewritten.

TypeScript is for frontend components, shared data models, UI state, contract interactions, mock game states/adapters and tests. Frontend development may use prepared scenarios to render private/public views and pending/error states while contract features are built in parallel. Mocks do not implement a second rules engine, provide real confidentiality or decide live game outcomes.

Both developers must agree on interfaces, phases, events and data models before extensive implementation. Integrate individual contract features as they become available, rather than waiting for a finished frontend or complete contract. The [decision blocker matrix](DECISIONS.md#implementation-blocker-matrix) identifies which affected features need clarification; independent approved work need not wait for every question.

## The game and the problem

Players begin with four face-down cards in a 2×2 grid and privately view only their bottom two. On each turn they draw, discard or replace a card, and may use a discarded drawn card's power. Players can snap matching ranks to reduce their hands and call CABO to trigger the final round. The lowest final total wins; an empty hand scores zero and negative totals are valid.

A transparent blockchain would expose unseen cards and undermine memory, private peeks and blind swaps. CABO uses Zama Fully Homomorphic Encryption (FHE) to keep card identities encrypted while the contract performs authorized game operations. Players receive selective viewing permissions rather than access to their entire hand. Ownership determines scoring, not permission to decrypt. Previously learned information cannot be erased.

## MVP scope

- MVP supports 2–4 players, four starting cards and minimum hand size zero. There is no hand-size cap and no penalty may be dropped; measure growth/reveal costs at 16/32/64 slots.
- Infinite random deck: each opening/drawn/penalty identity independently has probability 1/52; unlimited duplicates. Starter is uniform via verifiable on-chain randomness, never creator-selected.
- Stable slots, no compaction/reordering. Penalties fill the lowest-index holes first and append only required slots, per the finalized F01 policy.
- Simultaneous 15-second bottom-two initial peek; all Ready or expiry begins normal play. UI hiding does not revoke permissions or erase knowledge.
- Sequential accepted-order snaps, monotonic discard versions and no-penalty invalid/stale rejection. Correct opponent snaps enter `AWAITING_SNAP_TRANSFER`: select an own occupied source afterward, with ten seconds or a random timeout transfer, no new viewing permission and saved snap time resumed.
- Standard/relaxed timing presets: 15/40/15/5/10/60 or 30/60/25/10/15/60 seconds for initial peek, action/power, normal snaps, CABO/continue, transfer selection and final snaps. Private viewing grace is at most 10 seconds; public-proof pause recovery is 120 seconds.
- Verified final reveal, signed scores and competition ties (1, 1, 3, 4), with shared winners and no caller advantage. Retry unresolved reveals without overwriting verified results or finalizing twice.
- **Paid-game economy:** creator-set fixed stake; every player contributes the same stake; the pot is the player count times the stake; equal rank-1 winners split the pot, with remainder units going to the lowest seat index among winners.
- Final target: Ethereum Sepolia, with the contract as the authoritative source of game state and a Vercel-hosted frontend.

## Approved paid-game economy

Workflow-v3 supersedes the earlier free-to-play documents. Each game has a creator-selected fixed stake within constructor-defined bounds. Players approve the game as an ERC-7984 operator for a short window; the escrow module pulls exactly the configured stake and confirms funding only after a proof verifies the encrypted equality flag. The transfer amount and token balances remain confidential. After verified final scoring, all competition-rank-1 winners share the public pot equally, with remainder base units assigned one each by ascending winning seat. Lobby leave and inactivity abandonment refund each player's stored transferred amount once. Game legality and scoring do not depend on wallet balances.

Use Ethereum Sepolia, the verified cUSDTMock wrapper and Sepolia ETH for gas only. Do not use mainnet tokens or real funds. The initial malformed Workflow.pdf address strings were superseded by the user-provided addresses and those addresses passed read-only on-chain checks. The Sepolia money loop remains pending.

## Planned technology stack

| Area | Planned tools |
| --- | --- |
| Frontend | Next.js, React, TypeScript, Tailwind CSS |
| Contracts and FHE | Solidity, Hardhat, Zama FHEVM, Zama Relayer SDK |
| Paid-game economy | Immutable Sepolia ERC-7984 cUSDTMock escrow, exact refunds and rank-1 payouts |
| Wallet and contract integration | Wagmi, Viem, RainbowKit, MetaMask-compatible testnet wallets |
| Network and delivery | Ethereum Sepolia, Git/GitHub, Vercel |

Frontend implementation remains Developer A's separate workspace and is not present in this checkout. Blockchain/FHE APIs must match the installed Zama types and current official documentation. A backend/database is not included.

## Frontend status

No frontend application or wallet UI is included in this checkout. The approved integration directory contains W1 wallet selection/connection re-exports, Sepolia enforcement, configured token/registry preflight, mock mint/approve/wrap helpers and short-lived game-operator approval. No wallet connection or token transaction was performed. Historical frontend initialization results are not evidence of current gameplay, live FHE or escrow behavior.

## Run backend checks

```sh
npm run compile
npm test
npx tsc --noEmit
npm run export:abi
```

`export:abi` writes compiled ABIs and a Sepolia chain config with no fabricated addresses. Never run deployment scripts without separate authorization and user-provided, funded Sepolia credentials in an ignored `.env`.

## Current workspace structure

```text
Zama/
├── AGENTS.md, README.md, GAME_RULES.md, DECISIONS.md
├── ARCHITECTURE.md, CONTRACT_INTERFACE.md, SECURITY.md, IMPLEMENTATION_PLAN.md
├── INTEGRATION_NOTES.md
├── contracts/
│   ├── CaboGame.sol, Escrow.sol
│   ├── test/                 # Test-only ERC-7984 token
│   ├── libs/
│   └── sdk/                 # Wallet helpers and exported ABIs/config
├── frontend/src/lib/web3/    # Approved W1 wallet and token integration helpers only
├── scripts/                 # Deployment, token verification, ABI export
├── test/
├── types/                   # Generated Hardhat/TypeChain declarations
├── hardhat.config.ts
└── package.json
```

## Wallet and contract integration

The W1 wallet helpers list EIP-6963 injected wallets and connect only after explicit selection, enforce Sepolia, and expose preflight checks for configured wrapper/underlying/registry addresses. Test-token mint/wrap calls require a verified 1:1 wrapper rate and matching decimals; game operator approval is separate, capped at one hour, and requires deployed code. No address is hard-coded. The local game ABI is undeployed, and G5 wallet-to-game integration remains pending.

## Working together

Developer A owns game rules, frontend/UI/UX, mocks, gameplay testing/demo and mock-token frontend components. Developer B owns authoritative Solidity logic, FHE/randomness/permissions, security, wallet/SDK integration, deployment and confidential token integration. Both agree on interfaces/phases/events/models/encrypted types/decryption flows before extensive dependent work, then integrate features progressively. Read [AGENTS.md](AGENTS.md) first; do not modify the other workspace without approval.

Start with [game rules](GAME_RULES.md) and [decisions](DECISIONS.md), then review the [architecture](ARCHITECTURE.md), [draft interface](CONTRACT_INTERFACE.md), [security requirements](SECURITY.md) and [implementation plan](IMPLEMENTATION_PLAN.md). Open questions are not implementation defaults.

## Official resources

- [Official Season 5 Confidential Gaming challenge](https://www.zama.org/post/zama-developer-program-mainnet-season-5-confidential-gaming)
- [Zama Protocol documentation](https://docs.zama.org/protocol)
- [ERC-7984 confidential fungible token specification](https://eips.ethereum.org/EIPS/eip-7984)

The challenge page confirms a game on Zama deployed to Sepolia, a smart contract and frontend, documentation and submission materials. Workflow-v3 separately requires in-game cUSDTMock stakes, escrow, refunds and payouts on Sepolia; event rewards and game stakes are distinct. See the implementation plan for the submission checklist and recheck official resources before submission.
