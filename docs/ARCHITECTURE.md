# Architecture

Status: planned architecture only. Phase names, data models and transitions below are **proposals** requiring joint review (P05/O14). They express the established rules without selecting exact Zama APIs, Solidity signatures, storage layout or dependency versions.

## Authority and development boundaries

Developer A builds a local TypeScript reference engine and the frontend in `frontend/`. Developer B builds contracts and FHE integration in `contracts/`. Both agree on the public read model, permitted private views, action lifecycle and interface. Do not modify the other workspace without approval.

The local engine helps validate rules and develop UI against a mock adapter. It may internally hold plaintext test fixtures, but each player-facing mock projection exposes only that player's authorized information. It is not cryptographically secure. A shared browser process cannot provide real adversarial multiplayer confidentiality.

In the final product, the Sepolia contract alone decides legal actions, ownership, slot occupancy, turn order, deadlines, discards, CABO state and outcomes. The frontend renders confirmed state and requests actions. It may validate inputs for UX but cannot override contract decisions or run a conflicting authoritative engine.

## Planned stack and repository boundaries

| Concern | Planned location / tools |
| --- | --- |
| Local reference engine, adapters, UI | `frontend/`; TypeScript, Next.js, React, Tailwind CSS |
| Wallet and reads/writes | Wagmi, Viem, RainbowKit, MetaMask-compatible testnet wallets |
| Private decryption integration | Zama Relayer SDK; Developer B leads integration with A |
| Contracts and tests | `contracts/`; Solidity, Hardhat, Zama FHEVM |
| Authoritative network | Ethereum Sepolia |
| Frontend hosting | Vercel |
| Specifications | `docs/` |

Versions are intentionally unselected. Verify compatibility using [official Zama documentation](https://docs.zama.org/protocol) before implementation. No backend or database is required initially. Any future indexing or relay service needs a concrete reason and must not become an alternate authority or hold unauthorized plaintext.

```mermaid
flowchart LR
    UI[React game table] --> Adapter[Shared game adapter boundary]
    Adapter --> Mock[Mock adapter]
    Mock --> Local[Local TypeScript reference engine]
    Adapter --> Chain[Blockchain adapter]
    Chain --> Wallet[Wallet signing and Viem or Wagmi]
    Wallet --> Contract[Authoritative Sepolia game contract]
    Chain --> Relayer[Zama relayer and authorized decryption flow]
    Contract --> FHE[Zama encrypted computation and access control]
    Relayer --> Private[Viewer-specific private results]
    Private --> UI
    Contract --> Public[Confirmed public read model]
    Public --> UI
```

The mock and blockchain paths are development alternatives behind one boundary. The local engine is not consulted to settle on-chain actions.

## Proposed state and identity model

| State category | Examples | Visibility / constraints |
| --- | --- | --- |
| Game metadata | Game ID, seats/wallets, active seat, phase, deadlines, turn/action sequence | Public |
| Slot topology | Stable slot IDs, occupied/empty flags, card count | Public; no compaction; operational bounds O07 |
| Hidden card instances | Encrypted identity, contract computation access, selective viewer permissions | Encrypted; owner alone has no viewing entitlement |
| Temporary draw | Encrypted card reference, owner/action context, pending decision | Plaintext private to active player; lifecycle metadata may be public |
| Discard | Verified public identity, current target reference/version | Public only after proof-verified publication |
| Power context | Power eligibility, chosen targets, Queen pair, completion status | Public metadata must not include unauthorized peek values; exact target disclosure to review |
| Pending requests | Request/action ID, expected handles, context, deadline/status | Metadata only; bind responses to the intended action |
| CABO and final turns | Caller, final-turn roster/progress | Public; caller excluded from further turns |
| Results | Remaining final cards, signed totals, rankings | Public after final window and verified reveal; tie convention O06 |

Use distinct conceptual `CardInstanceId`, `SlotId`, `GameId` and `ActionId`. Infinite sampling can produce identical identities, so rank/suit cannot identify a unique card occurrence. Exact encodings, suit ordering and ID generation are O14. Slot IDs remain stable across removals; a swapped or transferred card moves between references without automatically changing viewing permissions.

Public encrypted handles and movement metadata may enable tracking even without plaintext leakage. A known handle moving into another hand can preserve actionable knowledge. Evaluate this under O14 and the security review; do not assume encryption conceals all relationships.

## Information flows

1. **Setup:** join seats, start, create four encrypted cards per player, establish contract computation access, select a random starter, authorize only bottom-two initial peeks. Initial-peek deadlines and transition are O12.
2. **Draw:** contract validates turn and samples an encrypted identity; only active player is authorized to privately view that draw. The adapter reflects transaction and private-decryption progress separately.
3. **Discard or replacement:** request the intended public reveal for the drawn/displaced card. Verify the public result against the intended encrypted card and action before accepting the new top discard. Pending state prevents reuse or removal races.
4. **Power:** authorize the specified private peek, or move two card references without granting new access for a blind swap. Queen binds a subsequent optional swap to the same peeked pair.
5. **Snap:** validate eligibility, current target and selected occupied instance. Compare encrypted rank with the verified target rank. Resolve the encrypted comparison through a documented, proof-verified path before applying the appropriate transfer/penalty outcome. Verify the thrown card's public identity before updating the target.
6. **Endgame:** track one final turn for each noncaller; finish the last normal snap stage, then run the separate final window. After closure, verify remaining card reveals, compute signed scores and rank using the approved convention.

Contract-side encrypted computation and proof-verified publication are distinct operations. An encrypted boolean cannot drive an ordinary Solidity `if` as though it were plaintext. Exact comparison and public-decryption mechanisms must be verified during the FHE proof of concept.

## Proposed state machine

```mermaid
stateDiagram-v2
    [*] --> Lobby
    Lobby --> InitialPeek: Start and encrypted setup
    InitialPeek --> AwaitDraw: Initial peek completion policy TBD
    AwaitDraw --> AwaitDecision: Draw
    AwaitDecision --> PendingDisclosure: Discard or replace
    PendingDisclosure --> Power: Verified discard with eligible power
    PendingDisclosure --> NormalSnap: Verified discard without power
    Power --> NormalSnap: Power resolves or is skipped
    NormalSnap --> AwaitDraw: Turn finishes and another turn remains
    NormalSnap --> FinalSnap: Last noncaller final turn completes
    FinalSnap --> FinalReveal: Separate final window closes
    FinalReveal --> Finished: All required reveals verified and scored
    Finished --> [*]
```

This is a conceptual happy path, not an executable transition specification. CABO is a once-only state flag and final-turn schedule change; its precise call point is O03, so the diagram intentionally does not place a CABO edge. Final-turn actions use the same turn phases. Peek/snap requests may require additional pending substates. Any request-completion mechanism or public-proof submission entrypoint is part of O14, not an implemented interface.

Timeout recovery must support the agreed no-draw skip, undecided-draw discard, unused-power skip and expired-window closure without forfeiture. It can bypass parts of the happy path, but cannot bypass proof verification or duplicate-removal checks. O04/O10 must define exact pending-request and clock transitions before this machine is finalized. A block timestamp reaching a deadline only enables a transition; a transaction must execute it.

## Frontend adapter approach

Proposed adapter responsibilities:

- Read public game state and project a viewer's authorized private knowledge separately.
- Submit actions using game, turn, slot, instance and target context as agreed in O14.
- Expose distinct states for wallet approval, submitted transaction, confirmed/reverted transaction, awaiting decryption, proof completion and recovered failure.
- Refresh confirmed state after receipts/events, reconnects and wallet/network changes. Events assist synchronization; authoritative reads confirm it.
- Preserve empty slots and expanded hands, pending overlays, remaining clocks and current verified snap target.
- Keep old private results associated with the original instance/request, never with a slot now containing a different card. Previously learned information may remain, but it cannot be mistaken for permission to view the replacement.

The exact adapter method names are not finalized. Shared fixtures should exercise mock and chain projections against the same rules. Mock identities and plaintext test fixtures must never be presented as live cryptographic protection.

## UI requirements

Proposed screens: landing page, how-to-play tutorial, lobby, create/join room, multiplayer table, card-action overlays, and final results/rankings. The interface must handle different player perspectives, hidden/visible cards, stable holes, expanded hands, turn timers, draw/discard/replace, peek/swap, snapping, CABO, pending transactions, pending decryption, clear errors, reconnection and state restoration.

Dark green, navy and gold, a premium table feel, smooth card motion and visible confidentiality indicators are proposed only (P04/O13). Animation must follow confirmed or clearly pending action states. It must not reveal unauthorized card faces or show a pending discard as a valid snap target.

## Integration gates

Before replacing a mock path, both developers approve its models, phases, signatures, failure behavior, public events and private-result handling. Test with multiple wallets including a deliberately unauthorized one. Include stale state, reverted transactions, lost connections, delayed proofs and timeouts. Signed scoring must support -2 Kings and negative totals. Practical limits must accommodate the agreed rules or receive explicit approval for a rule change.

There are no stakes, token balances, escrow states or payout flows in this architecture. The optional mock-token demonstration (O11) would be isolated from game state and outcomes.
