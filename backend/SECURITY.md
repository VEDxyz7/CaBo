# Security and confidentiality

Status: requirements/threat model, **not an audit**. Local FHE-mock tests cover funding/refunds, card ACLs, draw/discard/replacement proofs, proof recovery, K=12 exhaustion/retry, all six power values, G3 snap/penalty/transfer/timeout paths, and G4 CABO/final turns/reveal/scoring/payout/refund paths. These tests do not establish live confidentiality or complete-game security. G5 wallet-to-game E2E and live paid-game escrow/public-decrypt/HCU/latency checks are pending. The recorded read-only Sepolia output covers a different wrapper/underlying pair than the separately user-supplied candidate pair. Verify exact FHE APIs and supported ERC-7984 implementation against [Zama documentation](https://docs.zama.org/protocol) and [ERC-7984](https://eips.ethereum.org/EIPS/eip-7984).

## Threat model and isolation

Protect hidden identities, authorized peeks/draws, state integrity, uniform randomness, signed results, liveness and confidential test-token balances/amounts. Assume malicious players inspect storage, transactions, handles, events, browser data/logs and source, submit arbitrary calls, race/replay requests, disconnect or retain/share learned data. Relayer/proof requests can be delayed or fail. Encryption does not solve collusion, ordering fairness or forgetting.

The paid-game contract escrows a fixed public stake in cUSDTMock. Entry is confirmed only by a public proof of an encrypted exact-stake validity flag; the actual transferred amount remains encrypted. The game never branches on balances. Ranks and payouts are public; only rank-1 seats receive the equal pot split. Lobby exit and inactivity abandonment refund the stored actual transfer exactly once. Sepolia ETH pays gas; mainnet tokens and real funds are out of scope.

B owns token/game security and integration; A owns player-facing projections/components. No addresses/keys/deployment status may be fabricated. The user-supplied candidate wrapper is `0x7c5BF43B851c1dff1a4feE8dB225b87f2C223639` and underlying is `0x9b5Cd13b8eFbB58Dc25A05CF411D8056058aDFfF`. The recorded read-only check queried wrapper `0x4E7B06D78965594eB5EF5414c357ca21E1554491`, underlying `0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0`, and registry `0x2f0750Bbb0A246059d80e94c454586a7F27a128e`; it does not verify the candidate pair's registry mapping. No game deployment or transaction has been performed.

## Public/private boundary

| Public metadata / authorized public results | Private until an authorized disclosure |
| --- | --- |
| Game ID, seats, public stake/pot/payouts, funding-validity flags, current player, phase, readiness, deadlines/pause state | Initially unseen identities and bottom-two peek results |
| Occupancy/counts, stable references, pending action/version context | Private draws and self/opponent/Queen peeks |
| Verified current discard and monotonic discard version, CABO caller | Unrevealed penalties and transferred unknown cards |
| Final cards/results after final window and verified reveal | Mock-token balance/transfer plaintext outside explicitly authorized viewers |

Public history cannot become secret again. Do not leak unauthorized plaintext through events, frontend state, logs, telemetry, errors or APIs. Public handles/transactions/movement can expose metadata and enable tracking; review those in the design.

## Ownership and decryption access

Retain contract computation access. Initial access is bottom two only; later draws and power peeks authorize explicit viewers. No owner-wide hand decryption. Blind swaps and snap transfers change ownership/slots without new recipient access. Penalties grant none, including when they refill a previously known hole.

Existing access may persist and learned information cannot be erased. Initial Ready and turning UI faces down neither revoke cryptographic access nor prove private SDK completion. Key cached values by game/wallet/card instance/request, never assume the previous slot occupant's plaintext describes the replacement. Evaluate exact ACL persistence and handle tracking against supported APIs; do not promise unsupported revocation.

## Sequential actions, versions and multi-step snaps

The Solidity/FHE contract is the sole engine. Enforce 2–4 players, active turn, phase, occupied target, card instance/version, draw/power consumption and CABO schedule. Use accepted blockchain transaction order for snaps and monotonically increasing discard versions. Require expected version; invalid/stale requests revert/reject without game-state changes or gameplay penalties. A valid wrong-rank throw is accepted gameplay and keeps its specified penalties.

Block other snaps during validation and `AWAITING_SNAP_TRANSFER`. A correct opponent snap publishes/removes its throw before later source selection: preserve destination, snapper and source-window context across transactions. The source must be an occupied snapper card selected only after validation. The transfer grants no new recipient access, leaves source empty and resumes saved snap time. Timeout after ten seconds uses random occupied-card selection, never a submitter-chosen card. Prevent destination reuse, stale source substitution, duplicate removal/transfer, reentrancy and repeated timeout effects.

Do not claim multi-transaction snap/transfer is wholly atomic. Apply each valid stage once with reserved references and explicit recovery. Do not advance to CABO/new turns/final reveal while required snap work remains pending. Bind Queen swap to the peeked pair; no repeated draws, powers, CABO calls or finalization.

## Decryption proofs, pauses and recovery

- Encrypted comparisons are encrypted results, not ordinary Solidity booleans.
- Verify public decryption before accepting the new discard/target or authoritative snap outcome; never trust client plaintext/match claims.
- Bind results to network/contract, game, turn/action/request, encrypted handles/result kind, expected version and valid state using the official verification mechanism. Reject unrelated, altered, stale or replayed proofs.
- Valid pending operations pause the relevant gameplay clock; verified completion resumes remaining time. A private SDK result is not automatically observable on-chain. B must define secure initiation/completion evidence and prevent arbitrary client pause/extension.
- Enforce one contract-controlled public-proof pause slot, at most ten seconds of private-view grace, 120-second recovery and 1,800-second inactivity abandonment. Test recovery expiry, late results and nested operations; no client-controlled extension or automatic player forfeit.
- Do not publicly decrypt unrelated hidden cards to prove a private peek completed. Public eligibility must itself follow game rules.
- Freeze the final remaining-card snapshot after the final snap window and resolved gameplay. Retry only unresolved reveals; preserve verified results. Publish authoritative scores/ranks once all required results verify, preventing duplicate finalization and inconsistent totals.

Final-reveal batching/request tracking and completion entrypoints are implemented in the local ABI; review that ABI before client integration. This does not establish that live public-decrypt proofs work. Failed proof delivery must not authorize a different card/result or overwrite verified data.

## Randomness and capacity

Opening/drawn/penalty cards are independent uniform 52-identity samples, each probability 1/52, with unlimited duplicates. B must validate the encrypted sampler, retry limits and exhaustion behavior; no silent modulo bias/fallback. Do not reveal rejected hidden candidates or let a player select favorable samples. Distribution tests supplement, not replace, the fairness analysis.

Select the starter uniformly from participating players through verifiable on-chain randomness; creator cannot choose. Timeout transfer chooses a random occupied snapper card; specify the supported method and prevent resolver bias without independently selecting an unapproved policy. Test source eligibility at commitment and completion.

No maximum hand cap is approved. Resolve gas/storage/final-reveal strategy without discarding excess penalties. Penalties refill holes before appending only needed slots, preserving occupied positions in ascending hole order as finalized by Workflow-v3. Score red Kings -2/black Kings 13 using safe signed arithmetic. Competition ties are fixed as 1, 1, 3, 4; caller gets no special advantage.

## Timeouts and liveness

Select one approved preset at game creation: standard initial peek 15, draw/action/power 40 total, normal snaps 15, CABO/continue 5, transfer selection 10, final snaps 60 seconds; or relaxed 30/60/25/10/15/60. Early action completion starts snaps immediately. No other duration values are configured. Approved pauses/transfers extend wall time beyond the base clock.

Pause the enclosing snap budget during transfer while the ten-second source selector runs. Secure valid pending decryption can pause its relevant budget; avoid nested double-counting and budget resets. Sequential transfers can extend total elapsed time; test both safety and eventual progress.

Any account may resolve a valid timeout after the applicable deadline; verify phase, eligibility and deadline/pause/recovery context. Smart contracts need a transaction; clocks do not execute automatically. No draw skips directly to the next player without snaps/CABO; undecided draw is proof-verified auto-discard; CABO decision expiry continues; after CABO call the decision stage is skipped. No forfeiture.

## Token-specific safeguards

The escrow module is the only game component that calls ERC-7984. Store the encrypted amount actually transferred and verify a separately encrypted `actual == stake` flag with a public proof. Never emit, return or log the actual amount or any balance. Since confidential transfer may move less than requested, refunds use the stored actual-transfer handle, not the requested stake.

Keep token calls in escrow and gameplay state separate. The player grants the game a short, explicit ERC-7984 operator allowance; warn that the permission is not amount-limited and use the smallest practical expiry. Restrict configuration to Ethereum Sepolia. Strictly validate token, underlying and registry addresses and verify bytecode, metadata, wrapper mapping and ERC-7984 support before use. The currently supplied wrapper and underlying are valid 20-byte addresses; recheck registry mapping before any future deployment. Test unauthorized/replayed proofs, wrong chain, wallet changes and unavailable token/relayer paths. No public balance/amount logs.

## Required future security and gameplay scenarios

This is the remaining acceptance matrix, not a claim that every scenario has been implemented or tested. Local tests now cover selected G2–G4 rows, including forged snap/final-reveal proof rejection, duplicate chunk rejection, exact transfer-clock restoration, multi-hole penalty allocation, competition scoring/payouts and abandonment refunds. Unlisted scenarios, G5 UI/wallet E2E, adversarial/live-network checks and audit remain outstanding.

| Area | Required scenarios |
| --- | --- |
| Setup | 2–4 player bound; four encrypted cards; uniform creator-independent starter; simultaneous 15-second peek; Ready/all-ready/expiry; bottom-two only; UI hiding does not imply revoked access |
| Viewing | Own unseen top cards/penalties denied; unrelated wallet denied; draws and power peeks limited to their authorized viewer |
| Powers/actions | All optional power targets/ranks, skip, occupied own replacement only, empty-hand discard only; no replaced/snapped powers; Queen bound pair |
| Snaps | Four outcomes, suit-independent rank, accepted wrong throw remains target, unseen penalties, no wrong-opponent transfer, empty-hand opponent denial |
| Versions/rejection | Current versions accepted, old versions/empty or changed instances rejected without state/penalty; sequential accepted ordering, no duplicate removals |
| Transfers | Post-validation-only source selection, reserved destination, blocked concurrent snaps, ten-second selection/permissionless random timeout, no new ACL, exact remaining snap time resumes |
| Slot allocation | Refill holes first, append only needed slots, occupied positions stable, hidden new instances not old cached values; confirmed deterministic order and no dropped excess penalties |
| Clocks/recovery | 40/15/5, early snap start, extra ten-second windows, final 60; verified pause/resume, no client extension, nested pauses, latency-derived recovery, retry/exhaustion/late-proof cases |
| Timeout eligibility | Any account after valid deadline; reject early/wrong-phase/consumed calls; approved no-draw/CABO expiry routes; no forfeiture |
| CABO/results | Only post-snap call, once, exact noncaller final-turn count, caller snaps/no turns, separate final window, signed totals/zero hand and competition ranks/shared winners |
| Final reveal | Partial retries preserve verified results; final snapshot fixed, no duplicate completion or unrelated-proof reuse; scores/ranks committed consistently once |
| Randomness | Independent 1/52 distribution analysis, exhaustion policy, uniform starter, unbiased-by-submitter random transfer source, no hidden candidate leaks |
| Frontend | Correct per-viewer fixtures, pending/rejection/proof errors, reconnect/account-switch isolation, no speculative public target or unauthorized plaintext |
| Token/escrow | Sepolia-only paid entry, exact encrypted funding-validity proof, exact one-time refunds, rank-1 pot payout, replay/network failures; no mainnet/real funds |
| Abuse/metadata | Intentional wrong snaps accepted/tested, transaction ordering, collusion, public-handle tracking and repeated valid-pause/transfer liveness costs |

## Known limitations

The G2–G4 implementation is not audited. `CardSampler` uses 12 candidates and returns sentinel `255` only when all candidates are rejected. Before a sampled batch, draw or penalty enters game state, the contract requests public decryption of an encrypted validity flag only; an invalid result never commits an invalid candidate. Local tests do not establish live FHE security or deployment behavior. Authorized viewers can remember/share data; public metadata can be tracked. Production gas, hand growth, HCU and relayer latency remain unmeasured. G5 wallet integration and live token verification remain outstanding. None of these concerns authorizes changing approved rules or adding real funds.
