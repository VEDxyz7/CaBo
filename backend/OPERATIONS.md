# Operations and reproducibility

## Local verification

```sh
cd backend
npm ci
npm run compile
npm test
npx tsc --noEmit
```

Default network: Hardhat/FHEVM mock, chain 31337. Local checks need no real wallet credentials. Keep `package-lock.json`, compiler settings, all libraries/test harnesses and exported ABIs. TypeChain bindings and artifacts regenerate during compile. `npm run export:abi` rewrites SDK export files and is a deliberate maintenance operation, not required to run the frontend; review any generated ABI diff before copying it into the frontend.

## Sepolia configuration

`deployments/sepolia.json` records chain, game/wrapper/library addresses, deployment block/transaction, compiler deployment evidence and stake bounds. The frontend imports it directly. Verified underlying/registry identities and reviewed runtime hashes live in `../frontend/src/lib/web3/multiplayer-policy.json`. Do not infer an underlying token from a name or copy deployment addresses into components.

The public browser path needs no secret. Optional public reads:

```sh
cd ../frontend
SEPOLIA_RPC_URL=https://sepolia.drpc.org LIVE_GAME_ID=1 npm run live:e2e -- --read-only
```

The read-only CLI does not read wallet keys or submit transactions. Local `.env` examples are placeholders for developers who independently choose to run backend deployment/smoke tools. Never commit actual credentials, run journals or secret RPC keys. Do not deploy as part of normal setup/testing.

## Available backend tools

| Script family | Purpose |
| --- | --- |
| `verify:token`, `sepolia:check-env`, `sepolia:preflight` | Configuration, account/gas and deployment preflight checks |
| `sepolia:diagnose` | Read-only diagnosis; preserve its core module and tests |
| `sepolia:deploy`, `deploy:sepolia` | Explicit deployment entry points; not part of local setup |
| `sepolia:smoke`, `sepolia:smoke2` | Existing two-player/testnet lifecycle drivers |
| `sepolia:smoke3` | 3/4-player funding, powers/snaps/transfer timeout, CABO, chunked reveal, claims and confidential-balance conservation |
| `sepolia:abandon` | Explicit abandonment/refund maintenance driver |

Some scripts send transactions. Network execution requires the operator’s separate intent, funded Sepolia accounts and locally managed credentials; this repository cleanup runs none. The `:local` variants target local contracts; inspect each script’s documented environment and setup before invoking it. `SMOKE3_PLAYERS=3` selects three players; default is four. Local test-only sources and exported ABI directories are retained for these tools.

## Gas and clocks

FHE execution can exceed wallet estimates. The live adapter uses `min(max(estimate × 1.5, operation floor), 95% of block gas limit)` and passes an explicit gas limit. `../frontend/src/game/adapters/live.ts` is authoritative; old observed-gas tables are not defaults.

Important current floors: create 1M, join 4M, deal batch 10M, draw 3.3M, snap disclosure 6.2M, final-snap timeout **9M**, final reveal chunk 2M and payout claim 2M. Token helpers also use buffered explicit limits. A gas limit is a ceiling, not a measured transaction cost.

Demo preset 2 uses 30/90/45/30/30/90 seconds for initial peek, action/power, snaps, CABO, transfer and final snaps. Read durations and deadlines from the contract. Each proof/action may take 5–60 seconds on Sepolia and may require a follow-up wallet confirmation. Resolvers must preserve operation order and retry only current unresolved proof stages.

## Evidence and remaining measurements

- Deployment metadata records game deployment transaction `0x5a81e4523e1af18d5c45d36493b050a35a9774f22435cc2d56d1154cf1f9b652`, block 12321024.
- Existing game 1 finalized with two players, scores 29/26, ranks 2/1 and 1/1 verified reveal chunks.
- Its winner’s 2,000,000-base-unit mock allocation was claimed in transaction `0x62366ea84fac314c73eb31ead4309b7f21922a55a2ecdc2cad427e3a3e841f70`, receipt status 1, block 12321083.
- Public reads and connected native Chrome showed the existing claim complete on 2026-12-15. No new network transaction was submitted during frontend verification or repository cleanup.
- Frontend automated verification includes 255 tests with prepared funded 2/3/4-player flows through reveal and claim. These do not establish new live multiwallet execution.
- Comprehensive live HCU/sampler resource measurements, proof/relayer latency benchmarks and independently verified private balance conservation remain unrecorded.

For manual match acceptance, use the [frontend test procedure](../frontend/README.md#manual-multiplayer-test). Record actual player count, game ID, hashes, reveal completion and each winner’s claim. A real-person 3-minute pitch should demonstrate that flow, distinguish public/private views and explain the cryptographic role. Keep synthetic test footage labelled as such.
