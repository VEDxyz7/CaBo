# Architecture

Status: G2–G4 contract slices and the W1 wallet/token helper slice have local implementations and tests; G5 wallet-to-game E2E is not implemented. Local tests cover proof-gated sampling, K=12 exhaustion/retry, 2–4-player setup, all six powers, versioned snaps, hole-first penalties, delayed transfers, CABO/final turns, chunked final reveal, signed scoring/ranks, payouts/refunds and selected ACL boundaries. The locally linked `CaboGame` runtime is 22,775 bytes, 1,801 bytes below the EVM limit. The implementation is unaudited; local FHE mocks are not live confidentiality evidence. Live Sepolia token configuration, paid-game, public-decrypt, HCU and latency checks remain pending.

## Authority and team boundaries

**Solidity with Zama FHE is the sole authoritative game engine**, locally tested and later deployed to Ethereum Sepolia. Do not build a complete TypeScript game engine or port duplicate rules later. The contract decides legality, slots/ownership, phases/clocks, verified discards, snapshots, scores and rankings. Frontend hints, animations, countdowns and optimistic state do not authorize a transition.

A owns rules, frontend/UI/UX, mock states/adapters and gameplay testing. B owns Solidity logic, FHE/randomness, decryption permissions, contract security/deployment and confidential token integration. A also owns token frontend components. Both agree on interfaces, game phases, events and models before extensive dependent implementation and integrate each available contract feature progressively. Do not modify the other workspace without approval.

TypeScript supports components, shared/view models, UI state, contract interactions, prepared mock snapshots and test harnesses. A mock may select scripted fixtures or pending/error states, not execute a complete second rules engine or author live outcomes. Player projections expose only permitted values; plaintext fixtures are not cryptographic security.

## Stack and development flow

| Concern | Planned tools / boundary |
| --- | --- |
| UI/shared models/mock states | `frontend/`; Next.js, React, TypeScript, Tailwind CSS |
| Contract interaction | Wagmi, Viem, RainbowKit, compatible testnet wallet |
| FHE/private results | Zama FHEVM and Relayer SDK; exact versions/APIs to verify |
| Authoritative engine | `contracts/`; Solidity, Hardhat; TypeScript may drive tests of Solidity |
| Paid-game token boundary | Immutable Sepolia ERC-7984 cUSDTMock; entry escrow, refunds and winner payouts only |
| Network/hosting | Ethereum Sepolia / Vercel; no deployment performed |

Frontend versions are already pinned. Blockchain/FHE/token versions remain unselected; verify against [Zama documentation](https://docs.zama.org/protocol) and [ERC-7984](https://eips.ethereum.org/EIPS/eip-7984) before later implementation. No backend/database is initially required without a clear need.

No frontend application or wallet UI exists in this checkout. Only approved W1 helpers are present in `frontend/src/lib/web3/`; they do not depend on a deployed game and have not submitted any wallet or token transaction.

```mermaid
flowchart LR
    UI[Game UI] --> Adapter[Game adapter]
    Adapter --> Mock[Prepared mock scenarios]
    Adapter --> Chain[Blockchain adapter]
    Chain --> Wallet[Wallet and contract interactions]
    Wallet --> Game[Authoritative Sepolia Solidity game]
    Game --> FHE[Zama encrypted computation and ACLs]
    Chain --> Relayer[Authorized private decryption]
    Relayer --> UI
    Game --> Public[Confirmed public projection]
    Public --> UI
    TokenUI[Separate mock cUSDT components] --> TokenAdapter[Separate token adapter]
    TokenAdapter --> Token[Sepolia ERC-7984 mock token]
```

No game transition depends on token balances/transfers. Token callbacks/results must not mutate game entry, scores or rankings. Mock scenarios stay separate from real sessions. Local contract tests exercise the actual Solidity engine; simulated FHE alone does not prove real selective decryption security. Validate supported local tooling early, then real flows on Sepolia.

## State and public/private boundaries

| State | Required meaning / visibility |
| --- | --- |
| Game/seat/turn | Public ID, 2–4 players, cyclic seat order, active player, phase, deadlines and readiness |
| Slots/card instances | Public occupancy/counts and stable references; distinct instances for identical identities; penalties refill holes before appending |
| Hidden identities | Encrypted; retained contract access, explicit rule-authorized viewer permissions; owner has no blanket access |
| Initial peek | Simultaneous 15-second phase; only bottom two per viewer; Ready flags/expiry end it, UI hides faces without erasing knowledge/permissions |
| Clock context | One contract-controlled pause slot, saved remaining time, verified public proof, 10-second private-view grace and 120-second recovery |
| Discard | Verified public identity plus monotonically increasing version; requests name expected version |
| Pending snap | Snapper, selected occupied instance/destination, target version, request/result context and source window; other snaps blocked |
| Transfer | `AWAITING_SNAP_TRANSFER`, reserved opponent hole, snapper, extra 10-second selection deadline and saved enclosing snap budget |
| Powers | Eligible drawn-discard power and bound target/pair; private values never in public events |
| CABO | Caller and exactly one remaining final turn per other player; caller may snap but never turn again |
| Final reveal | Frozen remaining-card snapshot, verified/unresolved results and one-shot finalization; retries preserve verified results |
| Results | Public final identities, signed totals, competition ranks/shared winners; no CABO advantage |
| Funding and settlement | Public fixed stake/pot/claims; private transferred-amount handle and funding-validity proof; token calls isolated in escrow |

IDs/encodings, typed models and storage layout remain O14. Public handles/movements may permit tracking. Swaps/transfers change ownership without new viewing access. Penalties remain unseen; hole refill must not display the previous occupant's cached plaintext as the new card.

## Approved semantic state machine

Labels express required stages; exact Solidity enum encoding and completion functions remain draft. `AWAITING_SNAP_TRANSFER` is a required intermediate phase. The resume choice below is a routing marker, not a required additional contract phase.

```mermaid
stateDiagram-v2
    [*] --> LOBBY
    LOBBY --> INITIAL_PEEK: Deal encrypted cards and choose uniform starter
    INITIAL_PEEK --> AWAITING_DRAW: All Ready or initial peek expires
    AWAITING_DRAW --> AWAITING_DECISION: Private draw
    AWAITING_DECISION --> PENDING_DISCLOSURE: Discard or replace
    PENDING_DISCLOSURE --> CARD_POWER: Verified direct discard with power
    PENDING_DISCLOSURE --> NORMAL_SNAP: Verified discard without eligible power
    CARD_POWER --> NORMAL_SNAP: Use or skip power
    NORMAL_SNAP --> SNAP_VALIDATION: Admit valid current-version request
    FINAL_SNAP --> SNAP_VALIDATION: Admit valid current-version request
    SNAP_VALIDATION --> AWAITING_SNAP_TRANSFER: Correct opponent snap and verified throw
    SNAP_VALIDATION --> ResumeSnap: Own snap or incorrect opponent snap resolved
    AWAITING_SNAP_TRANSFER --> ResumeSnap: Chosen source or random timeout transfer
    state ResumeSnap <<choice>>
    ResumeSnap --> NORMAL_SNAP: Resume saved normal budget
    ResumeSnap --> FINAL_SNAP: Resume saved final budget
    NORMAL_SNAP --> CABO_DECISION: Window completes and no pending action
    CABO_DECISION --> AWAITING_DRAW: Call or continue and another turn remains
    CABO_DECISION --> FINAL_SNAP: Last noncaller final turn completes
    FINAL_SNAP --> FINAL_REVEAL: Window closes and pending gameplay resolved
    FINAL_REVEAL --> FINAL_REVEAL: Retry unresolved results only
    FINAL_REVEAL --> FINISHED: All proofs verified and results committed once
    FINISHED --> [*]
```

CABO is callable only in the post-normal-snap `CABO_DECISION` stage, once, by the active player. It changes the final-turn schedule. Normal final turns use the same action/power/snap stages; no second CABO call is possible. No-draw timeout skips directly to the next player without snaps/CABO; CABO decision expiry continues; after a prior CABO call the decision stage is skipped.

## Clock and asynchronous request lifecycle

Choose standard 15/40/15/5/10/60 or relaxed 30/60/25/10/15/60 seconds for initial peek, action/power, normal snaps, CABO/continue, transfer selection and final snaps. Early action/power completion starts snaps immediately. Public-proof stages save one pause remainder and restore it only after verification. Private views get at most ten seconds of grace; recovery is 120 seconds; inactivity abandonment is available after 1,800 seconds without progress.

A valid public-proof request pauses its relevant clock and verified resolution resumes saved remaining time. The workflow uses one pause slot. Private viewing cannot be observed by the contract and receives at most ten seconds of bounded grace, ending on the player's next state-changing action or at that bound. Transfer selection uses its own clock. Clients cannot pause/extend clocks. Inactivity abandonment starts after 1,800 seconds without phase/turn progress; exact enforcement remains subject to gate tests.

Public-proof stages use a single contract-controlled paused-remainder slot and bounded recovery of 120 seconds. Private views get at most ten seconds of contract-bounded grace, ending on next player action or expiry. Any account can submit valid timeout resolution after the applicable deadline; contract checks phase, eligibility and legitimate pause/recovery state. No automatic scheduler execution is assumed.

## Snap processing and publication

1. Check window, expected discard version, target occupancy/instance and nonempty snapper hand for an opponent snap. Invalid/stale requests reject without state change or gameplay penalty.
2. Admit one request in accepted transaction order, blocking other snaps during validation. Bind proof/result context to its game/turn/action/handle/version.
3. Compare encrypted rank through a verified resolution path; verify public throw identity before publishing a new target/version. An encrypted boolean is not a Solidity boolean.
4. Correct own snap removes source; wrong snap removes throw and adds two unseen independent penalties. Wrong opponent snap leaves its destination empty and never enters transfer.
5. Correct opponent snap discards the opponent card, reserves its hole and enters `AWAITING_SNAP_TRANSFER`. Source selection occurs afterward, from an occupied snapper slot. Give 10 seconds; on expiry any valid timeout submitter triggers random occupied-card selection. Transfer grants no new recipient access, leaves source empty and resumes remaining snap time.

Multi-transaction pending states require secure reservations/idempotence, not a claim the entire snap-plus-transfer is one atomic transaction. Penalties fill holes first in ascending index. The encrypted selector is pre-drawn for transfer timeout; starter and sampling implementations still require verification and testing.

## Frontend integration and UI

Required screens remain landing/tutorial/lobby/create-join/table/overlays/results. Add initial Ready/peek countdown, 40/15/5 phase timers, validation/transfer overlays with ten-second selection, paused/recovery indicators, discard versions/stale errors, shared ranks and partial-final-reveal progress. Preserve stable slots, expandable hands and per-viewer knowledge. Show clear pending/rejected transaction and pending decryption states, refresh confirmed state and restore on reconnect/account changes.

Mock fixtures may illustrate these states without a general engine. Key private results by card instance/request/viewer rather than a slot that can change occupant. Wallet UI must show stake, bounded operator approval, funding-pending/rejected states and payout/refund claims; never reveal balances or actual transferred amounts. Final visual design remains O13.

## Paid cUSDTMock escrow

Workflow-v3 supersedes the earlier free-to-play/O11 text. The game uses one immutable ERC-7984 cUSDTMock deployment on Sepolia. A creator chooses a fixed per-game stake; each seat pays it after granting the game a short operator allowance. Escrow confirms only a proof-verified encrypted equality flag, never a balance or transferred amount. Lobby exit and inactivity abandonment refund the stored actual transfer exactly once. At verified finalization, competition-rank-1 winners split the public pot equally; remainder base units go one each to the lowest winning seat indices. Non-winners receive nothing.

All token calls stay in `Escrow`; card/game transition rules never branch on token balances. The user-supplied candidate pair is wrapper `0x7c5BF43B851c1dff1a4feE8dB225b87f2C223639` and underlying `0x9b5Cd13b8eFbB58Dc25A05CF411D8056058aDFfF`. The recorded read-only Sepolia check instead queried wrapper `0x4E7B06D78965594eB5EF5414c357ca21E1554491`, underlying `0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0`, and registry `0x2f0750Bbb0A246059d80e94c454586a7F27a128e`; it does not verify the candidate pair's registry mapping. Sepolia ETH pays gas; no mainnet or real funds. No deployment or paid-game transaction has been performed.

## Remaining gates

Use the [blocker matrix](DECISIONS.md#implementation-blocker-matrix): secure pauses/recovery, max hand strategy, uniform sampling/retry exhaustion, random selectors, deterministic hole order, demo values, final-reveal batching, token configuration and exact shared interfaces. Gameplay policies are finalized; do not relabel them as unresolved. Confidentiality, proof verification, stale/invalid rejection, no duplicate removal and competition scoring remain mandatory acceptance conditions.
