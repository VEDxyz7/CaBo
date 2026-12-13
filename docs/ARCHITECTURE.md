# Architecture

> **Integration status — 2026-12-14:** [Current capabilities and evidence](../frontend/INTEGRATION_STATUS.md) supersede historical implementation-status statements below. Practice is implemented; PR #4 frontend resources and deployment JSON are integrated without Solidity/ABI changes. Real Sepolia reads, shared table/results and scoped initial private views are connected. Mandatory staking/payouts in the deployed contract block free-to-play gameplay, so all application game transactions (including timeout/reveal/recovery writes) remain disabled. Sepolia ETH pays blockchain gas; local practice needs none. The original gameplay rules and unresolved security findings remain in force.


> **Practice scope update — 2026-12-11:** The user explicitly authorized a complete local TypeScript engine for offline, free-to-play bot matches. Earlier no-TypeScript-engine language below remains applicable to authoritative on-chain gameplay, not this separate practice mode. Approved gameplay semantics remain unchanged. Practice-only conventions and current implementation evidence are in [the practice guide](../frontend/PRACTICE.md); historical implementation-status statements below are not current verification.

Status: implemented cinematic frontend and separate practice engine; Sepolia read integration uses the existing ethers wallet layer and incoming Relayer SDK 0.4.1. Exact supported interfaces are in the unchanged ABI and LIVE_INTEGRATION.md. Security/recovery changes still require backend coordination.

## Authority and team boundaries

**Solidity with Zama FHE is the sole authoritative game engine**, locally tested and later deployed to Ethereum Sepolia. Do not build a complete TypeScript game engine or port duplicate rules later. The contract decides legality, slots/ownership, phases/clocks, verified discards, snapshots, scores and rankings. Frontend hints, animations, countdowns and optimistic state do not authorize a transition.

A owns rules, frontend/UI/UX, mock states/adapters and gameplay testing. B owns Solidity logic, FHE/randomness, decryption permissions, contract security/deployment and confidential token integration. A also owns token frontend components. Both agree on interfaces, game phases, events and models before extensive dependent implementation and integrate each available contract feature progressively. Do not modify the other workspace without approval.

TypeScript supports components, shared/view models, UI state, contract interactions, prepared mock snapshots and test harnesses. A mock may select scripted fixtures or pending/error states, not execute a complete second rules engine or author live outcomes. Player projections expose only permitted values; plaintext fixtures are not cryptographic security.

## Stack and development flow

| Concern | Planned tools / boundary |
| --- | --- |
| UI/shared models/mock states | `frontend/`; Next.js, React, TypeScript, Tailwind CSS |
| Contract interaction | Existing ethers 6.17 wallet/signers, EIP-6963 discovery and Sepolia-only providers |
| FHE/private results | Zama FHEVM and incoming Relayer SDK 0.4.1; deployment-specific verification in the integration report |
| Authoritative engine | `backend/contracts/`; Solidity, Hardhat; TypeScript may drive tests of Solidity |
| Included standalone token feature | Sepolia ERC-7984 mock cUSDT; confidential balance displays and transfers |
| Network/hosting | Ethereum Sepolia / Vercel; no deployment performed |

Frontend versions are already pinned. The incoming Relayer SDK is pinned at 0.4.1; verify future version changes against [Zama documentation](https://docs.zama.org/protocol) and [ERC-7984](https://eips.ethereum.org/EIPS/eip-7984) before later implementation. No backend/database is initially required without a clear need.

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
| Clock context | Configured budget, saved remaining time, valid pending request and bounded recovery; exact storage/verification O04/O14 |
| Discard | Verified public identity plus monotonically increasing version; requests name expected version |
| Pending snap | Snapper, selected occupied instance/destination, target version, request/result context and source window; other snaps blocked |
| Transfer | `AWAITING_SNAP_TRANSFER`, reserved opponent hole, snapper, extra 10-second selection deadline and saved enclosing snap budget |
| Powers | Eligible drawn-discard power and bound target/pair; private values never in public events |
| CABO | Caller and exactly one remaining final turn per other player; caller may snap but never turn again |
| Final reveal | Frozen remaining-card snapshot, verified/unresolved results and one-shot finalization; retries preserve verified results |
| Results | Public final identities, signed totals, competition ranks/shared winners; no CABO advantage |
| Token | Separate test-only encrypted balance/transfer state; never a gameplay prerequisite or outcome |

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

CABO is callable only in the post-normal-snap `CABO_DECISION` stage, once, by the active player. It changes the final-turn schedule. Normal final turns use the same action/power/snap stages; no second CABO call is possible. Exact continue-only/expiry routing and no-draw AFK branches remain T02, so the diagram does not invent their timeout edges.

## Clock and asynchronous request lifecycle

Standard budgets: initial peek 15 seconds; action/draw/power together at most 40; normal snaps 15; CABO/continue 5; transfer selection additional 10; separate final snaps 60. Early action/power completion starts the normal snap budget immediately. All durations configurable; Demo preset 2 uses 30/90/45/30/30/90 seconds. Base turn maximum 60 excludes approved pauses and transfer windows.

A valid pending decryption pauses its relevant clock and completion resumes saved remaining time. Transfer selection pauses the enclosing normal/final snap clock, not its own separate selection budget. Nested valid decryption pauses must not double-count elapsed time or restart budgets. Only the secure contract-recognized request/completion mechanism may control this; a client promise or private SDK callback is not automatically proof to the contract.

B must specify secure evidence, request IDs and bounded recovery; its duration follows Sepolia latency tests. Recovery-exhaustion outcome and races/late proofs remain O04/T01. Any account can submit valid timeout resolution after the applicable deadline; contract checks phase, eligibility and legitimate pause/recovery state. No automatic scheduler execution is assumed.

## Snap processing and publication

1. Check window, expected discard version, target occupancy/instance and nonempty snapper hand for an opponent snap. Invalid/stale requests reject without state change or gameplay penalty.
2. Admit one request in accepted transaction order, blocking other snaps during validation. Bind proof/result context to its game/turn/action/handle/version.
3. Compare encrypted rank through a verified resolution path; verify public throw identity before publishing a new target/version. An encrypted boolean is not a Solidity boolean.
4. Correct own snap removes source; wrong snap removes throw and adds two unseen independent penalties. Wrong opponent snap leaves its destination empty and never enters transfer.
5. Correct opponent snap discards the opponent card, reserves its hole and enters `AWAITING_SNAP_TRANSFER`. Source selection occurs afterward, from an occupied snapper slot. Give 10 seconds; on expiry any valid timeout submitter triggers random occupied-card selection. Transfer grants no new recipient access, leaves source empty and resumes remaining snap time.

Multi-transaction pending states require secure reservations/idempotence, not a claim the entire snap-plus-transfer is one atomic transaction. Penalties fill holes first; deterministic hole ordering still awaits confirmation. Exact random timeout selector and uniform starter/sampling implementations remain technical work.

## Frontend integration and UI

Required screens remain landing/tutorial/lobby/create-join/table/overlays/results. Add initial Ready/peek countdown, 40/15/5 phase timers, validation/transfer overlays with ten-second selection, paused/recovery indicators, discard versions/stale errors, shared ranks and partial-final-reveal progress. Preserve stable slots, expandable hands and per-viewer knowledge. Show clear pending/rejected transaction and pending decryption states, refresh confirmed state and restore on reconnect/account changes.

Mock fixtures may illustrate these states without a general engine. Key private results by card instance/request/viewer rather than a slot that can change occupant. Token balance/transfer components are a separate testnet section with clear mock labeling; no token action appears as a game entry requirement. Final visual design remains O13.

## Standalone mock cUSDT feature — revised O11

Include ERC-7984 mock cUSDT on Ethereum Sepolia with confidential balance displays and standalone transfers. B handles confidential token integration; A its components. It is included project scope, independent of free gameplay. Sepolia ETH pays gas; no wagering, entry fees, staking, escrow or game-outcome token payouts. No mainnet tokens or real funds.

No address is selected or fabricated. Verify network, supported implementation, mock supply/access and permissions before integration; token APIs/flows remain joint technical design under O11/O14/T03. No game contract token prerequisite, outcome hook or payout flow is authorized.

## Remaining gates

Use the [blocker matrix](DECISIONS.md#implementation-blocker-matrix): secure pauses/recovery, max hand strategy, uniform sampling/retry exhaustion, random selectors, deterministic hole order, final-reveal batching, token configuration and exact shared interfaces. Gameplay policies are finalized; do not relabel them as unresolved. Confidentiality, proof verification, stale/invalid rejection, no duplicate removal and competition scoring remain mandatory acceptance conditions.
