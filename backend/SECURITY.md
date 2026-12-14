# Security and verification boundaries

CABO is a Sepolia prototype, not an audited or production-ready financial application. These notes consolidate the confidentiality requirements and known implementation findings. The deployed source is preserved; documentation is not a fix or proof of security.

## Confidentiality model

- Card identities remain encrypted until an authorized private view or required public disclosure. Ownership does not grant viewing permission. Keep contract computation access to encrypted values and grant players only rule-authorized ACLs.
- Initial bottom-two views, draws and peeks are separate authorizations. Blind swaps, transfers and penalties must not automatically authorize recipients. Existing ACLs and human memory can persist; FHE does not prevent collusion, sharing or all metadata inference.
- Seats, occupied slots, instance IDs, phases, deadlines, discard versions and verified public outcomes are public. Handle/instance movement may reveal relationships even when values remain encrypted. Final cards and scores are intentionally public after reveal.
- The frontend checks game/viewer/handle/instance/phase before requesting or displaying private values. It clears private display on stale state, Ready, applicable transitions, account/network changes and disconnect. Plaintext maps, keys and private proofs are not persisted or logged. Browser-local practice is not cryptographic protection.

## Proofs and state transitions

Public decryption is permanent for a handle once enabled. Before accepting clear results, Solidity verifies signatures over the intended handles, enforces the pending operation/state and rejects invalid lengths, IDs, stale instances/versions and duplicate resolution. Encrypted booleans cannot be treated as plaintext booleans.

The final snapshot binds game/seat/slot/instance, chunks verify once, and finalization cannot run twice. Frontend scores never replace those verified results. A submitted move is not an optimistic success: clients wait for receipts and read confirmed state. Refresh recovers the original transaction hash rather than automatically resending. Different clients can still race; stale transactions can revert and consume test gas.

## Randomness and liveness

Card sampling uses bounded encrypted candidates with validity proofs and resampling, not modulo bias or a fallback identity. Starter selection rejects out-of-range samples. Distribution tests supplement rather than prove the cryptographic randomness assumptions. Exhaustion/retry, malicious interruption and operational FHE resource limits require continued analysis.

Live deadlines and pauses belong to the contract. Client timers are presentation only. Permissionless timeout methods require actual eligibility and transactions. Public-proof, transfer and nested pause paths must preserve remaining budgets rather than reset or double-count them. Private SDK completion is not independently observable on-chain.

## Known deployed-contract findings

| Finding | Consequence / current boundary |
| --- | --- |
| Disclosure cancellation | A cancelled public disclosure can leave an occupied card’s handle publicly decryptable. The UI does not expose cancellation, but direct contract callers remain possible. |
| Repeated void reports | Repeated contract requests can pause/stall play. The UI does not expose these calls; contract-level liveness remains unresolved. |
| Slot-index boundary | `uint8` slot indexing can prevent assigning penalties to very large hands. Do not describe the deployed game as safely unbounded or silently drop cards. |
| Transaction ordering and latency | Snap priority follows accepted transactions; gas/network latency affect play. This is not ordering-fairness or MEV resistance. |
| RPC history | Permission/claim reconstruction requires authentic historical logs. Range limits are handled; pruned history and RPC failures fail closed. Recent reorg replacement is bounded and is not a finality guarantee. |
| Token proxy configuration | Runtime/metadata/registry checks establish compatibility with the reviewed deployment, not an audit or assurance against future proxy upgrades. |

A zero-entry game is also unsupported by the configured positive-minimum constructor; the demo intentionally uses valueless mock-token funding. Removing a control from the UI cannot remove its contract risks.

## Mock-token permissions

The immutable game token must match the configured Sepolia wrapper, underlying and registry. Verify code, metadata, ERC-7984 support, decimals, rate and mapping before token operations. Frontend addresses come from configuration; chain ID and runtime checks precede writes. Every supported game transaction retains the adapter’s explicit FHE gas limit.

Mock mint/approval/wrap and game operator authorization are separate confirmations. Operator permission is time-limited (one hour in the UI) and is not amount-limited. Funding uses a proof of encrypted exact-transfer equality. Refunds use the stored actual transfer once; winners claim contract-calculated allocations once. Gameplay cards, move legality and scores do not depend on private wallet balances.

Public allocations and mined claims are distinct from privately decrypting the recipient’s balance. A successful claim receipt does not mean an independent observer inspected that confidential balance. No private keys are requested by the frontend. Environment files, wallet secrets and run journals stay untracked. Use only Sepolia test ETH and valueless mock cUSDT.

## What the tests establish

Local Hardhat/FHE mock tests exercise phase/actor guards, instance/version checks, replay rejection, sampler retries, powers/snaps/transfers, timers, final reveal, signed rankings and escrow behavior. Frontend tests cover projection isolation, wallet changes, SDK boundaries, duplicate prevention, interruption/recovery and prepared 2/3/4-player receipt sequences, alongside practice regressions.

Existing Sepolia game 1 and its successful mock-token claim were read and shown in the connected UI. A new signed frontend match with 3/4 wallets, live confidential balance conservation, comprehensive HCU/relayer latency measurements, malicious-client testing and independent audit remain outstanding. Do not infer them from mocked tests or the historical two-player claim. See [operations and evidence](OPERATIONS.md).
