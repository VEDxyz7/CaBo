# CABO

A confidential memory and strategy card game using Solidity and Zama FHE on Ethereum Sepolia. Lowest signed card total wins; red Kings score −2, empty hands score zero, and tied players share competition ranks.

**Current status:** the cinematic frontend and complete offline bot practice remain playable. PR #4's applicable frontend adapters, Relayer SDK 0.4.1, WASM resources and deployment configuration are integrated in the `frontend` working tree. `/live` reads real Sepolia games into the existing table and results components. **Live gameplay is blocked by mandatory contract stakes and outcome-linked payouts.** No funding, operator approval, payout, game-action or timeout transaction UI is enabled.

See [current integration status and verification](frontend/INTEGRATION_STATUS.md), [adapter interfaces](frontend/LIVE_INTEGRATION.md), [frontend documentation](frontend/README.md) and [practice guide](frontend/PRACTICE.md).

## Run locally

Node 24.12+ in the 24.x line and npm 11+:

```sh
cd frontend
npm ci --engine-strict --strict-peer-deps
npm run dev -- --hostname 127.0.0.1
```

Open `http://127.0.0.1:3000/play` for offline practice with 1–3 bots, difficulty selection, card powers, snaps/transfers and final scoring. No wallet, network or gas is required for local practice.

For public Sepolia inspection without a wallet:

```sh
NEXT_PUBLIC_SEPOLIA_RPC_URL=https://ethereum-sepolia-rpc.publicnode.com npm run dev -- --hostname 127.0.0.1
```

Open `http://127.0.0.1:3000/live?game=1`. Alternatively, connect a Sepolia wallet and use its existing ethers provider. Public reads send no transaction. Supported future blockchain transactions require **Sepolia ETH for gas**. Never provide wallet keys or recovery phrases. Public RPC configuration is browser-visible; do not use secret credentials.

All contract addresses come from [backend/deployments/sepolia.json](backend/deployments/sepolia.json). Components/adapters contain no deployment addresses. The deployment has preset 2 clocks, read from `getDurations`: initial peek 30, action/power 90, normal snaps 45, CABO decision 30, transfer selection 30, final snaps 90 seconds. Countdown rendering derives from confirmed block timestamps and contract deadlines.

## Authorities and current boundaries

- **Live:** Solidity/FHE is authoritative for state, permissions, transitions, reveals and results. `/live` exposes a read-only capability set, including confirmed topology, seats, clocks, pending FHE requests, verified reveal chunks and finished scores/cards. Authorized initial bottom-two viewing uses the incoming SDK on explicit request; ownership alone never authorizes a view.
- **Practice:** the separately authorized complete TypeScript engine lives in `frontend/src/game/practice/`. It never supplies live blockchain outcomes. Knowledge-limited bots and local projections are not cryptographic secrecy.
- **Preview:** `/preview` and `/lobby` remain developer storyboards. Their guests, outcomes and clocks are prepared examples.
- **Economy:** no staking, entry fees, escrow or outcome-linked payouts are exposed. Incoming token helpers are retained for compatibility and offline tests; they are not imported by application screens. A standalone token demonstration remains a separate feature, unconnected here.

Wallet integration remains ethers-based EIP-6963 discovery. Already-authorized sessions can reconnect without a new account request; account, chain and disconnect events invalidate the live session and private display state. No Wagmi or RainbowKit is installed.

The incoming PR also changes Solidity and removes the old `backend/frontend/` copy. Those changes were deliberately **not** applied: this task preserves backend/Solidity/ABI files and local reference assets. Only its deployment JSON was added under `backend/`. The unchanged local Solidity predates Demo preset 2; the deployment's actual clock values were checked through public reads. This working-tree integration is not a GitHub merge or a commit.

## Verification and production

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm start -- --hostname 127.0.0.1
```

Public adapter smoke check, without keys or transactions:

```sh
SEPOLIA_RPC_URL=https://ethereum-sepolia-rpc.publicnode.com LIVE_GAME_ID=1 npm run live:e2e -- --read-only
```

The original full-flow script includes funding and claims; its network CLI is disabled. Do not run the retained legacy driver against a network. Tests use mocks only.

The production build uses Next.js Webpack. Explicit repository roots resolve the multiple-lockfile warning without deleting backend lockfiles. Single-threaded SDK initialization works without COOP/COEP headers. The pinned SDK currently emits a Webpack worker chunk cycle warning; see [verification limits](frontend/INTEGRATION_STATUS.md).

## Rules and collaboration

Read [AGENTS.md](AGENTS.md), [game rules](docs/GAME_RULES.md), [decisions](docs/DECISIONS.md), [architecture](docs/ARCHITECTURE.md), [contract interface](docs/CONTRACT_INTERFACE.md), [security](docs/SECURITY.md) and [implementation plan](docs/IMPLEMENTATION_PLAN.md). Gameplay policy and implementation status are distinct: the deployed contract's funding dependency does not amend approved free-to-play rules.

Developer A owns the frontend and rules; Developer B owns Solidity/FHE/security/deployment. Both coordinate integration. No backend database, deployment, commit, push or blockchain transaction was performed in this integration task.
