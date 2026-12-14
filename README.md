# CABO

A confidential multiplayer card game of memory, deduction and misdirection, built with Zama FHE on Ethereum Sepolia. Two to four players try to finish with the lowest card total while most cards remain hidden—even from their owners.

- **Demo website:** TODO — add public URL
- **3-minute pitch:** TODO — add real-person video URL
- **Project introduction:** TODO — add X post URL

## How to play

1. Start with four face-down cards. Privately learn your bottom two and remember them.
2. Draw a card, then discard it or replace one of your cards. Discarded draws can grant peeks or swaps: 7/8 peek at your own card, 9/10 at an opponent’s, Jack swaps blindly, and Queen peeks at a pair before an optional swap.
3. Snap a card matching the current discard’s rank to reduce a hand. Correct opponent snaps require a separate transfer; incorrect snaps add unseen penalties.
4. Call **CABO** after your normal snap window. Every other player gets one final turn, followed by final snaps and a verified reveal.
5. Lowest signed total wins. Red Kings score −2, empty hands score zero, and ties share competition ranks: 1, 1, 3, 4.

The deck samples identities independently, so duplicates are possible. Slots remain stable when cards leave a hand. [Full rules](backend/GAME_RULES.md).

## Why the cards must stay confidential

CABO depends on incomplete knowledge. A player can own a card without knowing it, learn an opponent’s card through a power, or receive a blind transfer without permission to view it. Making the hands public would remove the memory challenge, turn private peeks into redundant actions and reveal the information behind blind swaps. Hiding card faces in a browser cannot protect plaintext stored on a transparent blockchain.

The contracts hold card identities as encrypted FHE values and perform encrypted sampling-validity and rank comparisons. Zama access controls grant decryption only for authorized initial views, draws and powers. Ownership and viewing permission are separate. Public disclosure proofs are checked on-chain before the corresponding transition is accepted.

| Confidential | Intentionally public |
| --- | --- |
| Unrevealed card identities; confidential token balances | Seats, occupied slots, card-instance IDs, phases and deadlines |
| Authorized private draws and peeks | Discards, verified public outcomes and finalized cards/scores |
| Encrypted token transfer amounts | Fixed demo stake, funding-validity result and final allocations |

Blind swaps and transfers grant no new viewing permission. Existing knowledge and permissions can persist; FHE does not erase memory or prevent collusion.

## Randomness and fairness

Cards use on-chain FHE random candidates with rejection sampling over the 52 identities. A bounded batch can fail: it produces an invalid sentinel, and proof-checked validity drives resampling rather than a biased fallback. Starter selection similarly rejects out-of-range samples. The creator cannot select the starter or supply card values.

Contracts validate the game phase, actor, occupied slot, card instance and discard version. Public decryption proofs are bound to the current pending operation; final reveal chunks verify once before scoring. Snap priority follows accepted transaction order. These properties rely on the deployed contracts and Zama protocol, not the practice engine, and are not a claim of an independent security audit.

## Architecture

```mermaid
flowchart TD
    Browser[Next.js frontend · shared table and cards]
    Wallet[MetaMask / EIP-6963 wallet · ethers]
    Adapter[Live adapter · synchronization and FHE continuation]
    Game[CaboGame + linked libraries · Sepolia]
    Zama[Zama FHEVM and Relayer SDK]
    Token[ERC-7984 mock cUSDT]
    Practice[Independent local practice engine and bots]
    Browser --> Wallet
    Browser --> Adapter
    Adapter --> Wallet
    Wallet --> Game
    Adapter --> Zama
    Game <--> Zama
    Game --> Token
    Browser --> Practice
```

Solidity controls live transitions, permissions and results. The frontend renders confirmed state and submits actions with explicit FHE gas limits. Local practice uses an independent TypeScript engine that never supplies blockchain outcomes. No application server or database is required.

| Frontend | Contracts and tooling |
| --- | --- |
| Next.js 16.5.1, React 19.3.1, TypeScript, Tailwind CSS, Three.js | Solidity 0.8.27, Hardhat 2.28.6, FHEVM Hardhat plugin 0.4.2 |
| ethers 6.17.0, Zama Relayer SDK **0.4.1**, Vitest | ethers 6.16.0, OpenZeppelin confidential contracts 0.5.3, Chai |

## Sepolia deployment

Addresses are loaded from [backend/deployments/sepolia.json](backend/deployments/sepolia.json). Verified token dependencies and runtime hashes are recorded in [the frontend deployment policy](frontend/src/lib/web3/multiplayer-policy.json).

| Item | Configuration |
| --- | --- |
| Network | Ethereum Sepolia · chain ID 11155111 |
| Game | [`0xcD3e964f3168f1BD3018FC44323Df1A4F1b703Ae`](https://sepolia.etherscan.io/address/0xcD3e964f3168f1BD3018FC44323Df1A4F1b703Ae) |
| Mock cUSDT wrapper | [`0x4E7B06D78965594eB5EF5414c357ca21E1554491`](https://sepolia.etherscan.io/address/0x4E7B06D78965594eB5EF5414c357ca21E1554491) |
| Demo seat funding | 1 mock cUSDT · 1,000,000 base units · 6 decimals |
| Demo clocks | Peek 30s · action 90s · snaps 45s · CABO 30s · transfer 30s · final snaps 90s |

The application verifies the chain, game/token association, runtime hashes, mock-token metadata and registry before writes. Test tokens are freely issued and have no real-money value. Sepolia test ETH pays transaction gas.

**Recorded evidence:** two-player game 1 finished with scores 29/26, ranks 2/1 and all reveal chunks verified. Its winner’s [2-mock-cUSDT claim](https://sepolia.etherscan.io/tx/0x62366ea84fac314c73eb31ead4309b7f21922a55a2ecdc2cad427e3a3e841f70) succeeded at block 12321083. Public reads and the connected browser confirmed this history on 2026-12-15. New frontend-driven 3/4-player matches and independent confidential recipient-balance verification remain outstanding.

## Run locally

Use **Node.js 24.12+ within the 24.x line** and **npm 11+**. Keep both repository directories: the frontend imports the backend deployment JSON.

```sh
cd frontend
npm ci --engine-strict --strict-peer-deps
npm run dev
```

Open **http://localhost:3000**. `/play` runs local practice without a wallet. `/lobby` opens multiplayer after a Sepolia wallet connects. Each player gets demo cUSDT, authorizes the game for one hour, then creates/joins the same numeric game ID and confirms funding. The creator must also join before starting. Use separate browser profiles for multiple local players. Every winning wallet explicitly claims its allocation after finalization; finishing alone does not transfer tokens.

For public inspection without a wallet, set the optional, browser-visible RPC:

```sh
NEXT_PUBLIC_SEPOLIA_RPC_URL=https://sepolia.drpc.org npm run dev
```

Open `/live?game=1`. Never put wallet keys or secret API credentials in frontend variables. [Frontend setup, recovery and manual testing](frontend/README.md).

## Tests and production build

From the repository root:

```sh
npm --prefix frontend run typecheck
npm --prefix frontend run lint
npm --prefix frontend test
npm --prefix frontend run build
```

Serve the production build with `npm --prefix frontend start`. Check contracts separately:

```sh
cd backend
npm ci
npm run compile
npm test
npx tsc --noEmit
```

Verification passes **255 frontend tests** and **41 backend tests**, covering all 52 card mappings, practice/bots, prepared 2/3/4-player flows, authorization/proofs, clocks, recovery, scoring and mock-token claims. Local FHE mocks and prepared RPC tests do not prove live confidentiality. [Backend operations and verification](backend/OPERATIONS.md).

## Repository

```text
frontend/   Next.js application, practice/live adapters, tests, assets and frontend docs
backend/    Solidity contracts, exported SDK/ABIs, Hardhat tests, scripts and deployment JSON
README.md   Project overview and submission entry point
.gitignore  Local files, secrets and generated outputs
```

## Status and limitations

- Implemented: cinematic landing, independent practice/bots, wallet connection, mock-token setup/funding, live actions and powers, snaps/transfers, CABO, timeout/FHE recovery, chunked reveal, rankings and explicit winner claims.
- Confirmed: frontend checks/build and existing Sepolia two-player finalization/claim. A new signed multiwallet frontend match, especially 3/4 players, remains a manual acceptance step before presenting it as fully demonstrated.
- Testnet operations can take 5–60 seconds and require multiple wallet confirmations. Historical log access is required; range limits are handled, but a pruned RPC can prevent permission/claim reconstruction.
- Known contract limitations include disclosure-cancellation confidentiality risk, repeated void-report pauses and a finite slot-index boundary. The interface does not expose the cancellation/void-report calls; this does not remove contract-level risks. See [security boundaries](backend/SECURITY.md).
- The pinned SDK produces a known worker-chunk build warning. No independent audit, comprehensive live HCU/latency benchmark, mainnet readiness or real-money use is claimed.

[Asset attribution and bundled font licenses](frontend/ASSETS.md) are preserved with the delivered artwork.

## Submission

Built for [Zama Developer Program Mainnet Season 5 — Confidential Gaming](https://www.zama.org/post/zama-developer-program-mainnet-season-5-confidential-gaming). The official criteria cover gameplay/UX, confidentiality, fairness, functionality, demo quality and code quality. Before submitting, replace the demo/video/X placeholders and record a complete Sepolia round. The required 3-minute pitch must feature a real person; AI-generated video or voice is not accepted.
