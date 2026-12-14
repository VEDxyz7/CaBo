# CABO

A confidential memory and strategy card game using Solidity and Zama FHE on Ethereum Sepolia. Lowest signed card total wins; red Kings score −2, empty hands score zero, and tied players share competition ranks.

**Interactive multiplayer:** the existing screens now support the configured Sepolia **valueless mock-cUSDT simulation**, including test-token setup, 2–4-player lobbies, gameplay, automatic FHE resolution, clocks, recovery and final test-token allocation claims. The user explicitly authorized this test-only flow. See [verification limits and manual multiplayer testing](frontend/MULTIPLAYER.md). PR #4, #5 and #6 are merged in the local repository.

**Current status:** the cinematic frontend and complete offline bot practice remain playable. PR #4's applicable frontend adapters, Relayer SDK 0.4.1, WASM resources and deployment configuration are integrated in the `frontend` working tree. `/live` reads real Sepolia games into the existing table and results components. The contract requires confirmed mock-token funding; the frontend now supports that requirement. Public deployment checks pass; a real signed multiwallet match has not been performed in this task.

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
NEXT_PUBLIC_SEPOLIA_RPC_URL=https://sepolia.drpc.org npm run dev -- --hostname 127.0.0.1
```

Open `http://127.0.0.1:3000/live?game=1`. Alternatively, connect a Sepolia wallet and use its existing ethers provider. Public reads send no transaction. Blockchain transactions require **Sepolia ETH for gas**. Never provide wallet keys or recovery phrases. Public RPC configuration is browser-visible; do not use secret credentials.

Game and wrapper addresses come from [backend/deployments/sepolia.json](backend/deployments/sepolia.json); verified underlying/registry identities and reviewed runtime hashes are in [the Sepolia demo policy](frontend/src/lib/web3/multiplayer-policy.json). Components/adapters contain no deployment addresses. The deployment has preset 2 clocks, read from `getDurations`: initial peek 30, action/power 90, normal snaps 45, CABO decision 30, transfer selection 30, final snaps 90 seconds. Countdown rendering derives from confirmed block timestamps and contract deadlines.

## Authorities and current boundaries

- **Live:** Solidity/FHE is authoritative for state, permissions, transitions, reveals and results. `/live` renders confirmed topology, seats, clocks, pending FHE requests, verified reveal chunks and finished scores/cards. Interactive commands use the existing adapter. Initial cards, draws and power peeks use viewer-scoped SDK decryption; ownership alone never authorizes a view.
- **Practice:** the separately authorized complete TypeScript engine lives in `frontend/src/game/practice/`. It never supplies live blockchain outcomes. Knowledge-limited bots and local projections are not cryptographic secrecy.
- **Preview:** `/preview` remains a developer storyboard. `/lobby` opens live multiplayer for a connected wallet and preserves the existing preview without one.
- **Test tokens:** freely mint/wrap 5 mock cUSDT, authorize the game for one hour, fund each seat with 1 mock token, and claim contract-calculated final mock-token allocations. Tokens have no real-money value; no purchase, redemption, bridge, cash-out or mainnet flow is provided. Practice remains free and independent.

Wallet integration remains ethers-based EIP-6963 discovery. Already-authorized sessions can reconnect without a new account request; account, chain and disconnect events invalidate the live session and private display state. No Wagmi or RainbowKit is installed.

The merged backend and ABI are preserved in this follow-up. Multiplayer uses the existing ethers wallet/signers and SDK 0.4.1; no new contract methods are introduced. Sepolia chain, runtime hashes, mock-token identities, registry association and stake checks precede every supported transaction. The configured deployment passes these checks.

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
SEPOLIA_RPC_URL=https://sepolia.drpc.org LIVE_GAME_ID=1 npm run live:e2e -- --read-only
```

The CLI remains public-read-only and never reads wallet keys. Use the wallet UI for manual demo matches; automated multiplayer tests use scripted RPC fixtures.

The production build uses Next.js Webpack. Explicit repository roots resolve the multiple-lockfile warning without deleting backend lockfiles. Single-threaded SDK initialization works without COOP/COEP headers. The pinned SDK currently emits a Webpack worker chunk cycle warning; see [verification limits](frontend/INTEGRATION_STATUS.md).

## Rules and collaboration

Read [AGENTS.md](AGENTS.md), [game rules](docs/GAME_RULES.md), [decisions](docs/DECISIONS.md), [architecture](docs/ARCHITECTURE.md), [contract interface](docs/CONTRACT_INTERFACE.md), [security](docs/SECURITY.md) and [implementation plan](docs/IMPLEMENTATION_PLAN.md). The latest user authorization permits the valueless Sepolia mock-token simulation; earlier non-wagering-only scope statements are historical. Practice rules and gameplay mechanics remain unchanged.

Developer A owns the frontend and rules; Developer B owns Solidity/FHE/security/deployment. Both coordinate integration. No backend database, deployment, commit, push or blockchain transaction was performed in this integration task.
