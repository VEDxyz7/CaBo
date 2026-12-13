# Security and confidentiality

> **Integration status — 2026-12-14:** [Current capabilities and evidence](../frontend/INTEGRATION_STATUS.md) supersede historical implementation-status statements below. Practice is implemented; PR #4 frontend resources and deployment JSON are integrated without Solidity/ABI changes. Real Sepolia reads, shared table/results and scoped initial private views are connected. Mandatory staking/payouts in the deployed contract block free-to-play gameplay, so all application game transactions (including timeout/reveal/recovery writes) remain disabled. Sepolia ETH pays blockchain gas; local practice needs none. The original gameplay rules and unresolved security findings remain in force.


> **Practice scope update — 2026-12-11:** The user explicitly authorized a complete local TypeScript engine for offline, free-to-play bot matches. Earlier no-TypeScript-engine language below remains applicable to authoritative on-chain gameplay, not this separate practice mode. Approved gameplay semantics remain unchanged. Practice-only conventions and current implementation evidence are in [the practice guide](../frontend/PRACTICE.md); historical implementation-status statements below are not current verification.

Status: requirements/threat model, **not a security audit**. Frontend/practice and backend contracts exist; read-only Sepolia integration is implemented. Full contract confidentiality/liveness/capacity assurances remain unverified. Verify exact FHE APIs and supported ERC-7984 implementation during later authorized work using [Zama documentation](https://docs.zama.org/protocol) and [ERC-7984](https://eips.ethereum.org/EIPS/eip-7984).

## Threat model and isolation

Protect hidden identities, authorized peeks/draws, state integrity, uniform randomness, signed results, liveness and confidential test-token balances/amounts. Assume malicious players inspect storage, transactions, handles, events, browser data/logs and source, submit arbitrary calls, race/replay requests, disconnect or retain/share learned data. Relayer/proof requests can be delayed or fail. Encryption does not solve collusion, ordering fairness or forgetting.

Game entry/outcomes never depend on tokens: no wagering, fees, staking, escrow, deposits, funding verification or outcome-linked payouts. The included ERC-7984 mock cUSDT feature is Sepolia-only, with standalone balances/transfers; no mainnet tokens, real funds, wrapping or redemption. Sepolia ETH pays gas. Test-token bugs/unavailability must not alter legal moves, scores or rankings.

B owns token/game security and integration; A owns player-facing projections/components. No addresses/keys/deployment status may be fabricated. Exact token source, mock supply/access and private transfer flows remain O11/O14/T03 technical work.

## Public/private boundary

| Public metadata / authorized public results | Private until an authorized disclosure |
| --- | --- |
| Game ID, seats, current player, phase, readiness, deadlines/pause state | Initially unseen identities and bottom-two peek results |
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
- Enforce bounded recovery with its exact duration chosen after Sepolia latency measurements. Define exhausted recovery, retries, late results and pause nesting under O04/T01; no unapproved fallback, indefinite lock or automatic player forfeit.
- Do not publicly decrypt unrelated hidden cards to prove a private peek completed. Public eligibility must itself follow game rules.
- Freeze the final remaining-card snapshot after the final snap window and resolved gameplay. Retry only unresolved reveals; preserve verified results. Publish authoritative scores/ranks once all required results verify, preventing duplicate finalization and inconsistent totals.

Final-reveal batching/request tracking and exact completion entrypoints remain O14/F05, not chosen API calls. Failed proof delivery must not authorize a different card/result or overwrite verified data.

## Randomness and capacity

Opening/drawn/penalty cards are independent uniform 52-identity samples, each probability 1/52, with unlimited duplicates. B must validate the encrypted sampler, retry limits and exhaustion behavior; no silent modulo bias/fallback. Do not reveal rejected hidden candidates or let a player select favorable samples. Distribution tests supplement, not replace, the fairness analysis.

Select the starter uniformly from participating players through verifiable on-chain randomness; creator cannot choose. Timeout transfer chooses a random occupied snapper card; specify the supported method and prevent resolver bias without independently selecting an unapproved policy. Test source eligibility at commitment and completion.

No maximum hand cap is approved. Resolve gas/storage/final-reveal strategy without discarding excess penalties. Penalties refill holes before appending only needed slots, preserving occupied positions. Ascending hole order remains proposed. Score red Kings -2/black Kings 13 using safe signed arithmetic. Competition ties are fixed as 1, 1, 3, 4; caller gets no special advantage.

## Timeouts and liveness

Standard active budgets: initial peek 15; draw/action/power 40 total; normal snaps 15; CABO/continue 5; transfer additional 10; final snaps 60 seconds. Early action completion starts snaps immediately. All durations configurable; Demo preset 2 is 30/90/45/30/30/90. Approved pauses/transfers extend wall time beyond the 60-second base turn.

Pause the enclosing snap budget during transfer while the ten-second source selector runs. Secure valid pending decryption can pause its relevant budget; avoid nested double-counting and budget resets. Sequential transfers can extend total elapsed time; test both safety and eventual progress.

Any account may resolve a valid timeout after the applicable deadline; verify phase, eligibility and deadline/pause/recovery context. Smart contracts need a transaction; clocks do not execute automatically. Retain no-draw skip, auto-discard undecided draw, unused-power skip, expired-window closure and no forfeiture. T02 must specify exact no-draw/CABO-decision expiry edges without invented automatic CABO or final-turn changes. Automatic discard still requires proof-verified publication.

## Token-specific safeguards

Confidential mock-token balance display and standalone transfers use the supported ERC-7984/Zama authorization flow; balance ownership does not authorize disclosure to every viewer. Do not treat an encrypted balance/amount handle as plaintext. Bind proofs to intended token contract/network/action and verify actual confirmed transfer outcomes rather than assuming a requested amount was moved. Exact permissions, amount encoding and transfer/error semantics need implementation-specific review.

Keep token/game permissions and adapters separate. Never require the game contract to be a token operator or provide it a stake/payout path. Restrict network configuration to Ethereum Sepolia; reject unsupported/mainnet configuration for the demonstration. Record only a genuinely verified test-token address later; do not insert a plausible placeholder address. Test unauthorized reads/transfers, replay, wallet/network changes and unavailable token/relayer paths. No public balance/amount logs or hidden coupling to game results.

## Required future security and gameplay scenarios

These are future acceptance tests, not tests run in this documentation task.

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
| Timeout eligibility | Any account after valid deadline; reject early/wrong-phase/consumed calls; retained AFK outcomes without forfeiture; T02-approved routing |
| CABO/results | Only post-snap call, once, exact noncaller final-turn count, caller snaps/no turns, separate final window, signed totals/zero hand and competition ranks/shared winners |
| Final reveal | Partial retries preserve verified results; final snapshot fixed, no duplicate completion or unrelated-proof reuse; scores/ranks committed consistently once |
| Randomness | Independent 1/52 distribution analysis, exhaustion policy, uniform starter, unbiased-by-submitter random transfer source, no hidden candidate leaks |
| Frontend | Correct per-viewer fixtures, pending/rejection/proof errors, reconnect/account-switch isolation, no speculative public target or unauthorized plaintext |
| Token isolation | Sepolia-only confidential test balances/transfers, authorized viewing/spending, actual transfer confirmation, replay/network failures; no game dependency/payout/mainnet/real funds |
| Abuse/metadata | Intentional wrong snaps accepted/tested, transaction ordering, collusion, public-handle tracking and repeated valid-pause/transfer liveness costs |

## Known limitations

Frontend tests and public deployment reads do not constitute a contract security audit or validation of every gameplay/token invariant. Local plaintext/FHE mocks are not proof of live confidentiality. Authorized viewers can remember/share data; public metadata can be tracked. Gas, hand growth, relayer latency and sequential extra windows affect liveness. Secure observability of private completion, recovery exhaustion and T02 branches need design. ERC-7984 implementation/version support and token configuration must be verified before coding. None of these concerns authorizes changing approved rules or adding real funds.
