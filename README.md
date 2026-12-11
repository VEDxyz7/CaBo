# CABO

A confidential multiplayer memory and strategy card game for the **Zama Developer Program Mainnet Season 5 — Confidential Gaming**.

**Status: fully playable local bot practice implemented; live gameplay remains blocked.** Open `/play` in the canonical root `frontend/` application, choose 1–3 bots, difficulty and timer mode, then play from a randomized deal through final scoring. No wallet is required. See [practice guide](frontend/PRACTICE.md) and [frontend run instructions](frontend/README.md). Scripted scenarios remain separate developer tools at `/preview`.

## Two explicitly separate authorities

The Solidity contracts using Zama FHE remain the authoritative engine for future on-chain games. The merged implementation is in `backend/`; mandatory funding conflicts with approved free-to-play scope, and H2–H4 confidentiality/liveness/capacity findings remain unresolved. No verified live deployment or FHE integration is claimed.

On 2026-12-11 the user explicitly authorized a complete local TypeScript engine for **offline, free-to-play bot practice**. It is isolated in `frontend/src/game/practice/`, uses real randomized cards and dynamic rules, and never supplies blockchain state or outcomes. Local player projections and knowledge-limited bots are not cryptographic secrecy. Earlier documentation prohibiting a complete TypeScript engine is superseded only for this practice mode.

Both developers still coordinate live interfaces, phases, events and models. Original approved gameplay semantics remain in `docs/`; unresolved contract decisions are not silently resolved by practice conventions.

## The game and the problem

Players begin with four face-down cards in a 2×2 grid and privately view only their bottom two. On each turn they draw, discard or replace a card, and may use a discarded drawn card's power. Players can snap matching ranks to reduce their hands and call CABO to trigger the final round. The lowest final total wins; an empty hand scores zero and negative totals are valid.

A transparent blockchain would expose unseen cards and undermine memory, private peeks and blind swaps. CABO uses Zama Fully Homomorphic Encryption (FHE) to keep card identities encrypted while the contract performs authorized game operations. Players receive selective viewing permissions rather than access to their entire hand. Ownership determines scoring, not permission to decrypt. Previously learned information cannot be erased.

## MVP scope

- MVP supports 2–4 players, four starting cards and minimum hand size zero. Maximum hand size remains technical discussion; no silent cap or dropped excess penalties.
- Infinite random deck: each opening/drawn/penalty identity independently has probability 1/52; unlimited duplicates. Starter is uniform via verifiable on-chain randomness, never creator-selected.
- Stable slots, no compaction/reordering. Penalties fill holes first and append only required slots; multiple-hole ordering remains a minor convention awaiting confirmation.
- Simultaneous 15-second bottom-two initial peek; all Ready or expiry begins normal play. UI hiding does not revoke permissions or erase knowledge.
- Sequential accepted-order snaps, monotonic discard versions and no-penalty invalid/stale rejection. Correct opponent snaps enter `AWAITING_SNAP_TRANSFER`: select an own occupied source afterward, with ten seconds or a random timeout transfer, no new viewing permission and saved snap time resumed.
- Standard base turn: 40 seconds action/power, 15 normal snaps, 5 CABO/continue. CABO only after normal snaps, before next turn. Separate final snaps: 60 seconds. Valid decryption pauses and extra transfer windows extend wall time; configurable accelerated values remain open.
- Verified final reveal, signed scores and competition ties (1, 1, 3, 4), with shared winners and no caller advantage. Retry unresolved reveals without overwriting verified results or finalizing twice.
- **Free-to-play:** no wagering, entry fees, staking, escrow or game-outcome token payouts. Sepolia ETH pays gas; tokens never gate entry or outcomes.
- Final target: Ethereum Sepolia, with the contract as the authoritative source of game state and a Vercel-hosted frontend.

## Included Sepolia mock cUSDT feature

Latest O11 includes an additional standalone **ERC-7984 mock cUSDT** demonstration on Ethereum Sepolia: confidential balance displays and standalone transfers. Developer B handles confidential token integration and Developer A the corresponding frontend components. Keep confidential gameplay the priority and keep token state/flows independent of game entry, moves, scores and rankings.

Testnet demonstrations only: no mainnet tokens or real funds, no wagering, entry fees, staking, escrow or outcome-linked payouts. Sepolia ETH pays gas. No token address is selected or fabricated; a genuine supported Sepolia configuration must be verified before later integration. Token code is not implemented. The [ERC-7984 specification](https://eips.ethereum.org/EIPS/eip-7984) currently carries Draft status; exact compatible implementation/versions and private flows remain technical work.

## Planned technology stack

| Area | Planned tools |
| --- | --- |
| Frontend | Next.js, React, TypeScript, Tailwind CSS |
| Contracts and FHE | Solidity, Hardhat, Zama FHEVM, Zama Relayer SDK |
| Additional token feature | ERC-7984 mock cUSDT on Ethereum Sepolia; confidential balances and standalone transfers |
| Wallet and contract integration | Wagmi, Viem, RainbowKit, MetaMask-compatible testnet wallets |
| Network and delivery | Ethereum Sepolia, Git/GitHub, Vercel |

Frontend dependencies are pinned in [frontend/package.json](frontend/package.json) and [frontend/package-lock.json](frontend/package-lock.json). The canonical frontend uses ethers 6.17 for wallet and contract reads; it does not install the unused imported Wagmi/RainbowKit/Zama React stack. Zama live decryption remains an unwired typed client boundary pending backend fixes, verified configuration and compatible SDK validation. A separate server/database is not included.

## Run the frontend

Use Node.js 24.12 or later in the 24.x line and npm 11 or later. No environment variables, wallet or API credentials are needed for the interactive preview.

```sh
cd frontend
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Play opens a local lobby; [the table preview](http://localhost:3000/preview) offers selectable scripted examples and player perspectives. [Live status](http://localhost:3000/live) explains the blockers and optionally reads configured public contract state. No game transaction is enabled.

```sh
npm test              # One-shot Vitest run
npm run test:watch    # Vitest watch mode
npm run typecheck    # Generate Next route types, then TypeScript checking
npm run lint         # ESLint, zero warnings allowed
npm run build        # Production build
npm start            # Serve the production build
```

Production builds use Next.js's supported `--webpack` option: Turbopack's CSS worker requires a local port that this development sandbox blocks. The standard `npm run build` command includes this setting; development uses Next's default bundler.

The setup follows the official [Next.js installation](https://nextjs.org/docs/app/getting-started/installation), [Next.js Vitest guide](https://nextjs.org/docs/app/guides/testing/vitest), [Tailwind Next.js guide](https://tailwindcss.com/docs/installation/framework-guides/nextjs) and [Next.js ESLint guide](https://nextjs.org/docs/app/api-reference/config/eslint), checked on 2026-12-08. jsdom 27.4 is pinned for the installed Node 24.12 runtime; newer jsdom releases require a newer Node patch. ESLint 9 is pinned because Next's bundled React/import/accessibility plugins do not yet declare ESLint 10 support. npm marks ESLint 9 deprecated; revisit this when those plugins support a maintained major. No force or legacy-peer-dependency flags are used in the final dependency tree. Frontend package compatibility does not yet establish future Zama SDK compatibility.

Historical Phase 2A verification on 2026-12-08 (not evidence for the current implementation; current frontend checks are recorded in `frontend/README.md`):

| Check | Result |
| --- | --- |
| Clean lockfile install | `npm ci --engine-strict --strict-peer-deps` succeeded |
| Tests | `npm test`: 2 landing-page tests passed |
| Type checking | `npm run typecheck` passed |
| Lint | `npm run lint` passed with zero warnings |
| Production build | `npm run build` passed using Webpack; `/` is statically prerendered |
| Dependency audit | `npm audit`: zero reported vulnerabilities; not a security audit of gameplay |
| Visual review | Compiled static HTML/CSS reviewed in Safari at widths 1440 and 390; mobile section navigation verified |
| Live server smoke test | Blocked: sandbox denied binding `127.0.0.1:3000` (`EPERM`); no HTTP response or live hydration validation claimed |

The static visual QA copy was temporary and is not application source. `next-env.d.ts` and `.next/` are generated by Next's dev/build/type-generation commands and are ignored by Git.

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
│   ├── public/
│   │   ├── cards/.gitkeep
│   │   └── assets/.gitkeep
│   ├── src/
│   │   ├── app/             # page.tsx, layout.tsx and globals.css
│   │   ├── components/
│   │   │   ├── ui/.gitkeep
│   │   │   ├── game/.gitkeep
│   │   │   └── layout/      # Site header and footer
│   │   ├── game/adapters/.gitkeep
│   │   ├── hooks/.gitkeep
│   │   ├── lib/.gitkeep
│   │   └── types/.gitkeep
│   ├── tests/               # Landing-page checks and Vitest setup
│   ├── package.json
│   ├── package-lock.json
│   ├── tsconfig.json
│   ├── next-env.d.ts
│   ├── next.config.ts
│   ├── postcss.config.mjs
│   ├── eslint.config.mjs
│   └── vitest.config.ts
├── contracts/
│   └── .gitkeep              # Original empty contract workspace
└── backend/                  # Merged Solidity/Hardhat project; preserved
    ├── contracts/            # Actual contracts, libraries and ABI exports
    ├── frontend/             # Imported app/helper copy; not canonical
    ├── test/
    └── scripts/
```

## Working together

Developer A owns game rules, frontend/UI/UX, mocks, gameplay testing/demo and mock-token frontend components. Developer B owns authoritative Solidity logic, FHE/randomness/permissions, security, wallet/SDK integration, deployment and confidential token integration. Both agree on interfaces/phases/events/models/encrypted types/decryption flows before extensive dependent work, then integrate features progressively. Read [AGENTS.md](AGENTS.md) first; do not modify the other workspace without approval.

Start with [game rules](docs/GAME_RULES.md) and [decisions](docs/DECISIONS.md), then review the [architecture](docs/ARCHITECTURE.md), [draft interface](docs/CONTRACT_INTERFACE.md), [security requirements](docs/SECURITY.md) and [implementation plan](docs/IMPLEMENTATION_PLAN.md). Open questions are not implementation defaults.

## Official resources

- [Official Season 5 Confidential Gaming challenge](https://www.zama.org/post/zama-developer-program-mainnet-season-5-confidential-gaming)
- [Zama Protocol documentation](https://docs.zama.org/protocol)
- [ERC-7984 confidential fungible token specification](https://eips.ethereum.org/EIPS/eip-7984)

The challenge page confirms a game on Zama deployed to Sepolia, a smart contract and frontend, documentation and submission materials. See the implementation plan for the submission checklist. Event rewards do not imply player stakes or an in-game token requirement. Official resources were reviewed on 2026-12-08; recheck them before submission.
