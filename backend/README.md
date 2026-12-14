# CABO contracts

The authoritative Solidity/FHE game runs on Ethereum Sepolia. The application frontend is in [`../frontend`](../frontend); this directory contains contracts, test harnesses, exported SDK/ABIs, Hardhat tooling and verified deployment configuration. There is no backend HTTP service or database.

## Local checks

```sh
cd backend
npm ci
npm run compile
npm test
npx tsc --noEmit
```

Use the repository’s Node 24.x/npm 11 toolchain. The default Hardhat network is local, chain 31337, with the FHEVM mock. Local tests require no Sepolia account or wallet secret. Generated bindings, cache and artifacts are ignored; compilation regenerates them. All 41 backend tests pass. Local mocks verify contract behavior rather than production cryptography.

## Contract structure

| Source | Responsibility |
| --- | --- |
| `contracts/CaboGame.sol` | External interface, phase/actor validation and linked-engine coordination |
| `contracts/Escrow.sol` | Immutable ERC-7984 token, exact-funding proof, refunds and mock payouts |
| `contracts/libs/CardSampler.sol` | Bounded encrypted candidates and validity-checked rejection sampling |
| `G2Engine`, `G3Engine`, `G4Engine` | Deal/draw/disclosure, turn/snap clocks and final rounds/reveals/results |
| `PowerEngine`, `SnapEngine`, `GameTypes`, `PayoutLib` | Powers, comparisons/transfers and shared types/utilities |
| `contracts/test/` | Test-only tokens and controlled sampling harnesses |
| `contracts/sdk/` | Backend SDK exports, legacy chain helper and ABI exports used by integration checks |

The live frontend reads addresses from [`deployments/sepolia.json`](deployments/sepolia.json), not the legacy SDK’s optional environment defaults. ABI files remain versioned in both SDK and frontend for independent consumers and synchronization tests. They are necessary exports, not disposable duplicate implementations.

The compiler is Solidity 0.8.27, Cancun EVM, via IR with optimizer runs 1. Keep these settings, linked library addresses, exported ABIs and both dependency lockfiles for reproducibility. The recorded generated `fhevmTemp` configuration is retained; it is not another authored game implementation.

## Integration

The client connects an ethers signer, verifies the configured Sepolia wrapper/underlying/registry, obtains freely issued mock tokens and grants short-lived game operator permission. `joinGame` pulls the configured amount; proof of the encrypted equality flag must confirm funding before the creator starts.

Each deal/draw batch may queue encrypted validity proofs and resampling. Clients read the pending request, obtain public decryption and submit verified proof material. Peeks grant viewer-specific ACLs; blind transfers do not. Final reveal freezes the remaining instances and verifies chunks of up to eight before computing scores/ranks/allocations. Winners explicitly call `claimPayout`; finalization alone is not payment.

Use the exact [frontend adapter interface and gas limits](../frontend/LIVE_INTEGRATION.md). The actual ABI/source overrides old conceptual method proposals. [Game rules](GAME_RULES.md), [security boundaries](SECURITY.md) and [operations/reproducibility](OPERATIONS.md) contain the maintained technical reference. `Workflow.pdf` preserves the original requirements source; current implemented interfaces and verified configuration take precedence over its historical address/status examples.

## Deployment and evidence

The game and linked-library addresses, deployment block/transaction and stake bounds are in [`deployments/sepolia.json`](deployments/sepolia.json). The constructor requires positive minimum stake: this deployment cannot run zero-funded seats. The UI uses 1 valueless mock cUSDT per seat, Demo preset 2, with Sepolia test ETH for gas.

An existing two-player round and successful 2-mock-cUSDT claim were verified through public chain reads and the connected frontend on 2026-12-15. New frontend-driven 3/4-player signed rounds, independent confidential balance conservation and comprehensive HCU/latency measurements remain to be demonstrated. Backend contract security findings remain unresolved; no audit or mainnet readiness is claimed.
