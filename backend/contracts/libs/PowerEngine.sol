// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint8} from "@fhevm/solidity/lib/FHE.sol";
import {GameTypes} from "./GameTypes.sol";
import {SnapEngine} from "./SnapEngine.sol";

library PowerEngine {
    event ViewAuthorized(uint256 indexed gameId, address indexed viewer, uint32 instanceId, bytes32 handle);
    event PowerResolved(uint256 indexed gameId, uint8 indexed seat, uint8 power);
    event CardsSwapped(
        uint256 indexed gameId,
        uint8 seatA,
        uint8 slotA,
        uint32 instanceA,
        uint8 seatB,
        uint8 slotB,
        uint32 instanceB
    );

    function peek(
        uint256 gameId,
        GameTypes.Game storage game,
        SnapEngine.Slot storage target,
        address viewer,
        uint64 snapDuration
    ) public {
        FHE.allow(target.card, viewer);
        emit ViewAuthorized(gameId, viewer, target.instanceId, FHE.toBytes32(target.card));
        finish(gameId, game, snapDuration);
    }

    function blindSwap(
        uint256 gameId,
        GameTypes.Game storage game,
        SnapEngine.Slot storage a,
        SnapEngine.Slot storage b,
        uint8 seatA,
        uint8 slotA,
        uint32 instanceA,
        uint8 seatB,
        uint8 slotB,
        uint32 instanceB,
        uint64 snapDuration
    ) public {
        (a.card, b.card) = (b.card, a.card);
        (a.instanceId, b.instanceId) = (b.instanceId, a.instanceId);
        emit CardsSwapped(gameId, seatA, slotA, instanceA, seatB, slotB, instanceB);
        finish(gameId, game, snapDuration);
    }

    function queenPeek(
        uint256 gameId,
        GameTypes.Game storage game,
        SnapEngine.Slot storage a,
        SnapEngine.Slot storage b,
        address viewer,
        uint8 seatA,
        uint8 slotA,
        uint32 instanceA,
        uint8 seatB,
        uint8 slotB,
        uint32 instanceB
    ) public {
        FHE.allow(a.card, viewer);
        FHE.allow(b.card, viewer);
        game.queenPairReady = true;
        game.queenSeatA = seatA;
        game.queenSeatB = seatB;
        game.queenSlotA = slotA;
        game.queenSlotB = slotB;
        game.queenInstanceA = instanceA;
        game.queenInstanceB = instanceB;
        emit ViewAuthorized(gameId, viewer, instanceA, FHE.toBytes32(a.card));
        emit ViewAuthorized(gameId, viewer, instanceB, FHE.toBytes32(b.card));
    }

    function queenSwap(
        uint256 gameId,
        GameTypes.Game storage game,
        SnapEngine.Slot storage a,
        SnapEngine.Slot storage b,
        uint64 snapDuration
    ) public {
        uint8 seatA = game.queenSeatA;
        uint8 slotA = game.queenSlotA;
        uint32 instanceA = game.queenInstanceA;
        uint8 seatB = game.queenSeatB;
        uint8 slotB = game.queenSlotB;
        uint32 instanceB = game.queenInstanceB;
        (a.card, b.card) = (b.card, a.card);
        (a.instanceId, b.instanceId) = (b.instanceId, a.instanceId);
        emit CardsSwapped(gameId, seatA, slotA, instanceA, seatB, slotB, instanceB);
        finish(gameId, game, snapDuration);
    }

    function finish(
        uint256 gameId,
        GameTypes.Game storage game,
        uint64 snapDuration
    ) public {
        uint8 power = game.currentPower;
        game.powerUsed = true;
        game.currentPower = 0;
        game.queenPairReady = false;
        game.phase = GameTypes.Phase.NORMAL_SNAP;
        game.deadline = uint64(block.timestamp) + snapDuration;
        game.lastProgressAt = uint64(block.timestamp);
        emit PowerResolved(gameId, game.activeSeat, power);
    }

    function replaceInvalidHandCard(
        GameTypes.Game storage game,
        SnapEngine.Slot storage target,
        euint8 replacement
    ) public returns (uint32 newInstanceId) {
        uint32 oldInstanceId = target.instanceId;
        if (
            game.queenPairReady &&
            (oldInstanceId == game.queenInstanceA || oldInstanceId == game.queenInstanceB)
        ) {
            game.queenPairReady = false;
        }
        target.card = replacement;
        target.instanceId = ++game.nextInstanceId;
        target.occupied = true;
        return target.instanceId;
    }
}
