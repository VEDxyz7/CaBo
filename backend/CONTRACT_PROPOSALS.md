# Contract proposals

This file records proposals only. The workflow PDF is authoritative for policy conflicts; the compiled G2 ABI in [CONTRACT_INTERFACE.md](CONTRACT_INTERFACE.md) supersedes this earlier sketch for currently implemented operations.

## Deployed unit

No unit is deployed. The G2 draft has `CaboGame` lobby/basic-action state and `Escrow` funding/refund custody. G3 snaps/clocks and G4 final scoring/ranks/payouts/abandonment are not implemented. `PayoutLib` is not wired into the G2 contract.

## Superseded pre-G2 ABI sketch

The old operation list below is not implemented and must not be used by clients:

- `createGame(preset)`, `joinLobby(gameId)`, `joinAndFund(gameId, externalAmount, proof)`
- `confirmFunding(gameId, seat, handles, cleartexts, proof)`, `discardCard(gameId, rank)`
- `snapOwnCard`, `callCabo`, `endTurn`, `finalizeGame`, `assignPayout`, `claimPayout`, `abandonGame`

See [CONTRACT_INTERFACE.md](CONTRACT_INTERFACE.md) for the actual G2 signatures and remaining integration gate. No deployed address or final frontend ABI is implied.
