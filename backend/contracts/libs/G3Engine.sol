// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint8} from "@fhevm/solidity/lib/FHE.sol";
import {CardSampler} from "./CardSampler.sol";
import {GameTypes} from "./GameTypes.sol";
import {SnapEngine} from "./SnapEngine.sol";

library G3Engine {
    error DeadlineViolation();
    error InvalidTarget();
    error InvalidSnap();
    error InvalidProof();
    error PendingState();
    error TransferState();
    error Unauthorized();
    error WrongPhase();

    uint8 private constant VOID_CARD = type(uint8).max;
    uint8 private constant DRAWN_CARD_SLOT = type(uint8).max;
    uint64 private constant PUBLIC_PROOF_RECOVERY = 120;

    event PublicDisclosureRequested(
        uint256 indexed gameId,
        uint64 indexed requestId,
        GameTypes.PendingKind kind,
        uint8 handleCount,
        bytes32 handle0,
        bytes32 handle1
    );
    event DiscardPublished(uint256 indexed gameId, uint32 version, uint8 cardId, uint8 rank);
    event PendingOperationRecovered(uint256 indexed gameId, GameTypes.PendingKind kind, uint64 requestId);
    event SnapValidationRequested(
        uint256 indexed gameId,
        uint64 indexed requestId,
        uint8 indexed snapperSeat,
        uint8 targetSeat,
        uint8 targetSlot,
        uint32 targetInstanceId,
        uint32 expectedDiscardVersion,
        bytes32 cardHandle,
        bytes32 matchHandle
    );
    event SnapResolved(
        uint256 indexed gameId,
        uint64 indexed requestId,
        uint8 indexed snapperSeat,
        uint8 targetSeat,
        uint8 targetSlot,
        uint32 targetInstanceId,
        uint32 discardVersion,
        uint8 discardedCardId,
        bool correct
    );
    event SnapTransferRequested(
        uint256 indexed gameId,
        uint8 indexed snapperSeat,
        uint8 indexed targetSeat,
        uint8 targetSlot,
        uint64 deadline
    );
    event SnapTransferCompleted(
        uint256 indexed gameId,
        uint8 indexed snapperSeat,
        uint8 indexed targetSeat,
        uint8 sourceSlot,
        uint32 sourceInstanceId,
        uint8 targetSlot,
        bool timedOut
    );
    event PenaltiesQueued(uint256 indexed gameId, uint8 indexed seat, uint64 requestId);
    event PenaltiesAssigned(uint256 indexed gameId, uint8 indexed seat, uint8 firstSlot, uint8 secondSlot);
    event SnapWindowClosed(uint256 indexed gameId, uint64 decisionDeadline);
    event TurnSkipped(uint256 indexed gameId, uint8 skippedSeat, uint8 nextSeat);
    event PowerResolved(uint256 indexed gameId, uint8 indexed seat, uint8 power);

    function requestSnap(
        uint256 gameId,
        GameTypes.Game storage game,
        SnapEngine.State storage snapState,
        mapping(uint8 => SnapEngine.Slot[]) storage hands,
        uint8 snapperSeat,
        uint8 targetSeat,
        uint8 targetSlot,
        uint32 targetInstanceId,
        uint32 expectedDiscardVersion,
        uint64 remaining
    ) public {
        if (
            game.phase != GameTypes.Phase.NORMAL_SNAP &&
            game.phase != GameTypes.Phase.FINAL_SNAP
        ) revert WrongPhase();
        if (block.timestamp > game.deadline) revert DeadlineViolation();
        if (!game.hasDiscard || expectedDiscardVersion != game.discardVersion) revert InvalidSnap();
        if (targetSlot >= hands[targetSeat].length) revert InvalidTarget();
        SnapEngine.Slot storage target = hands[targetSeat][targetSlot];
        if (!target.occupied || target.instanceId != targetInstanceId) revert InvalidTarget();
        if (targetSeat != snapperSeat && SnapEngine.occupiedCount(hands[snapperSeat]) == 0) {
            revert InvalidTarget();
        }

        (uint64 requestId, bytes32 cardHandle, bytes32 matchHandle) = SnapEngine.request(
            snapState,
            target,
            snapperSeat,
            targetSeat,
            targetSlot,
            targetInstanceId,
            expectedDiscardVersion,
            game.discardRank,
            uint8(game.phase),
            remaining
        );
        game.phase = GameTypes.Phase.SNAP_VALIDATION;
        game.recoveryDeadline = uint64(block.timestamp) + PUBLIC_PROOF_RECOVERY;
        game.lastProgressAt = uint64(block.timestamp);
        emit SnapValidationRequested(
            gameId,
            requestId,
            snapperSeat,
            targetSeat,
            targetSlot,
            targetInstanceId,
            expectedDiscardVersion,
            cardHandle,
            matchHandle
        );
    }

    function resolveSnap(
        uint256 gameId,
        GameTypes.Game storage game,
        SnapEngine.State storage snapState,
        mapping(uint8 => SnapEngine.Slot[]) storage hands,
        bytes calldata cleartexts,
        bytes calldata proof,
        uint64 transferDuration
    ) public {
        if (game.phase != GameTypes.Phase.SNAP_VALIDATION) revert PendingState();
        SnapEngine.PendingInfo memory pending = SnapEngine.pending(snapState);
        SnapEngine.Resolution memory result = SnapEngine.resolve(
            snapState,
            hands[pending.targetSeat],
            game.discardVersion,
            cleartexts,
            proof
        );

        game.topDiscard = result.cardHandle;
        game.hasDiscard = true;
        game.discardCardId = result.revealedCard;
        game.discardRank = result.revealedCard % 13;
        game.discardVersion++;
        game.recoveryDeadline = 0;
        game.lastProgressAt = uint64(block.timestamp);
        emit DiscardPublished(gameId, game.discardVersion, result.revealedCard, game.discardRank);
        emit SnapResolved(
            gameId,
            result.requestId,
            result.snapperSeat,
            result.targetSeat,
            result.targetSlot,
            result.targetInstanceId,
            game.discardVersion,
            result.revealedCard,
            result.matches
        );

        if (result.matches && result.snapperSeat != result.targetSeat) {
            game.phase = GameTypes.Phase.AWAITING_SNAP_TRANSFER;
            game.deadline = uint64(block.timestamp) + transferDuration;
            emit SnapTransferRequested(
                gameId,
                result.snapperSeat,
                result.targetSeat,
                result.targetSlot,
                game.deadline
            );
        } else if (result.matches) {
            game.phase = GameTypes.Phase(result.resumePhase);
            game.deadline = uint64(block.timestamp) + result.savedRemainder;
        } else {
            _queuePenalties(
                gameId,
                game,
                result.snapperSeat,
                GameTypes.Phase(result.resumePhase),
                result.savedRemainder
            );
        }
    }

    function recoverPendingSnap(
        uint256 gameId,
        GameTypes.Game storage game,
        SnapEngine.State storage snapState
    ) public {
        if (game.phase != GameTypes.Phase.SNAP_VALIDATION) revert PendingState();
        if (game.recoveryDeadline == 0 || block.timestamp < game.recoveryDeadline) {
            revert DeadlineViolation();
        }
        SnapEngine.PendingInfo memory pending = SnapEngine.pending(snapState);
        uint64 remaining = SnapEngine.cancel(snapState);
        uint64 requestId = snapState.requestId;
        game.recoveryDeadline = 0;
        _resume(game, GameTypes.Phase(pending.resumePhase), remaining);
        emit PendingOperationRecovered(gameId, GameTypes.PendingKind.SNAP, requestId);
    }

    function resolvePenalties(
        uint256 gameId,
        GameTypes.Game storage game,
        mapping(uint8 => SnapEngine.Slot[]) storage hands,
        uint8 seat,
        GameTypes.Phase resumePhase,
        uint64 savedRemainder,
        bool valid
    ) public {
        if (valid) {
            _assignPenalties(gameId, game, hands[seat], seat, resumePhase, savedRemainder);
        } else {
            _queuePenalties(gameId, game, seat, resumePhase, savedRemainder);
        }
    }

    function retryPenalties(
        uint256 gameId,
        GameTypes.Game storage game,
        uint8 seat,
        GameTypes.Phase resumePhase,
        uint64 savedRemainder
    ) public {
        _queuePenalties(gameId, game, seat, resumePhase, savedRemainder);
    }

    function transferByChoice(
        uint256 gameId,
        GameTypes.Game storage game,
        SnapEngine.State storage snapState,
        mapping(uint8 => SnapEngine.Slot[]) storage hands,
        uint8 callerSeat,
        uint8 sourceSlot,
        uint32 sourceInstanceId
    ) public {
        if (game.phase != GameTypes.Phase.AWAITING_SNAP_TRANSFER) revert TransferState();
        SnapEngine.TransferContext memory context = SnapEngine.transferContext(snapState);
        if (callerSeat != context.snapperSeat) revert Unauthorized();
        if (block.timestamp > game.deadline) revert DeadlineViolation();
        if (sourceSlot >= hands[context.snapperSeat].length) revert InvalidTarget();
        SnapEngine.Slot storage source = hands[context.snapperSeat][sourceSlot];
        if (!source.occupied || source.instanceId != sourceInstanceId) revert InvalidTarget();
        SnapEngine.Slot storage destination = hands[context.targetSeat][context.targetSlot];
        if (destination.occupied || destination.instanceId != context.targetInstanceId) {
            revert InvalidTarget();
        }
        uint32 movedInstance = SnapEngine.transferByChoice(snapState, source, destination);
        if (movedInstance != sourceInstanceId) revert InvalidTarget();
        game.phase = GameTypes.Phase(context.resumePhase);
        game.deadline = uint64(block.timestamp) + context.savedRemainder;
        game.lastProgressAt = uint64(block.timestamp);
        emit SnapTransferCompleted(
            gameId,
            context.snapperSeat,
            context.targetSeat,
            sourceSlot,
            sourceInstanceId,
            context.targetSlot,
            false
        );
    }

    function transferByTimeout(
        uint256 gameId,
        GameTypes.Game storage game,
        SnapEngine.State storage snapState,
        mapping(uint8 => SnapEngine.Slot[]) storage hands,
        bytes calldata cleartexts,
        bytes calldata proof
    ) public {
        if (game.phase != GameTypes.Phase.AWAITING_SNAP_TRANSFER) revert TransferState();
        if (block.timestamp < game.deadline) revert DeadlineViolation();
        SnapEngine.TransferContext memory context = SnapEngine.transferContext(snapState);
        SnapEngine.Slot[] storage sourceHand = hands[context.snapperSeat];
        if (
            context.targetSlot >= hands[context.targetSeat].length
        ) revert InvalidTarget();
        SnapEngine.Slot storage destination = hands[context.targetSeat][context.targetSlot];
        if (destination.occupied || destination.instanceId != context.targetInstanceId) {
            revert InvalidTarget();
        }
        (uint8 sourceSlot, uint32 sourceInstanceId, ) = SnapEngine.transferByTimeout(
            snapState,
            sourceHand,
            destination,
            cleartexts,
            proof
        );
        game.phase = GameTypes.Phase(context.resumePhase);
        game.deadline = uint64(block.timestamp) + context.savedRemainder;
        game.lastProgressAt = uint64(block.timestamp);
        emit SnapTransferCompleted(
            gameId,
            context.snapperSeat,
            context.targetSeat,
            sourceSlot,
            sourceInstanceId,
            context.targetSlot,
            true
        );
    }

    function transferSelector(SnapEngine.State storage snapState) public view returns (bytes32) {
        return SnapEngine.selectorHandle(snapState);
    }

    function continueAfterSnapWindow(
        GameTypes.Game storage game,
        uint8[] storage order,
        uint64 turnDuration,
        uint64 finalSnapDuration
    ) public {
        if (game.phase != GameTypes.Phase.CABO_DECISION) revert WrongPhase();
        if (block.timestamp > game.deadline) revert DeadlineViolation();
        _advanceTurn(game, order, turnDuration, finalSnapDuration);
    }

    function resolveTimeout(
        uint256 gameId,
        GameTypes.Game storage game,
        uint8[] storage order,
        uint64 turnDuration,
        uint64 normalSnapDuration,
        uint64 caboDuration,
        uint64 finalSnapDuration
    ) public {
        if (block.timestamp < game.deadline) revert DeadlineViolation();
        if (game.phase == GameTypes.Phase.INITIAL_PEEK) {
            game.phase = GameTypes.Phase.AWAITING_DRAW;
            game.deadline = uint64(block.timestamp) + turnDuration;
            game.recoveryDeadline = 0;
            game.lastProgressAt = uint64(block.timestamp);
        } else if (game.phase == GameTypes.Phase.AWAITING_DRAW) {
            uint8 skippedSeat = game.activeSeat;
            _advanceTurn(game, order, turnDuration, finalSnapDuration);
            emit TurnSkipped(gameId, skippedSeat, game.activeSeat);
        } else if (game.phase == GameTypes.Phase.AWAITING_DECISION) {
            if (!game.drawnExists) {
                uint8 skippedSeat = game.activeSeat;
                _advanceTurn(game, order, turnDuration, finalSnapDuration);
                emit TurnSkipped(gameId, skippedSeat, game.activeSeat);
            } else {
                _queueTimedDiscard(gameId, game);
            }
        } else if (game.phase == GameTypes.Phase.CARD_POWER) {
            uint8 power = game.currentPower;
            game.powerUsed = true;
            game.currentPower = 0;
            game.queenPairReady = false;
            game.phase = GameTypes.Phase.NORMAL_SNAP;
            game.deadline = uint64(block.timestamp) + normalSnapDuration;
            game.lastProgressAt = uint64(block.timestamp);
            emit PowerResolved(gameId, game.activeSeat, power);
        } else if (game.phase == GameTypes.Phase.NORMAL_SNAP) {
            if (game.caboCalled) {
                _advanceTurn(game, order, turnDuration, finalSnapDuration);
            } else {
                game.phase = GameTypes.Phase.CABO_DECISION;
                game.deadline = uint64(block.timestamp) + caboDuration;
                game.lastProgressAt = uint64(block.timestamp);
                emit SnapWindowClosed(gameId, game.deadline);
            }
        } else if (game.phase == GameTypes.Phase.CABO_DECISION) {
            _advanceTurn(game, order, turnDuration, finalSnapDuration);
        } else {
            revert WrongPhase();
        }
    }

    function _queueTimedDiscard(uint256 gameId, GameTypes.Game storage game) private {
        euint8 card = game.drawnCard;
        FHE.allowThis(card);
        FHE.makePubliclyDecryptable(card);
        GameTypes.Pending storage pending = game.pending;
        if (pending.kind != GameTypes.PendingKind.NONE) revert PendingState();
        pending.kind = GameTypes.PendingKind.DISCARD;
        pending.requestId = ++game.nextRequestId;
        pending.handle0 = card;
        pending.seat = game.activeSeat;
        pending.slot = DRAWN_CARD_SLOT;
        pending.instanceId = game.drawnInstanceId;
        pending.resumePhase = GameTypes.Phase.AWAITING_DECISION;
        pending.savedRemainder = 0;
        game.phase = GameTypes.Phase.PENDING_DISCLOSURE;
        game.recoveryDeadline = uint64(block.timestamp) + PUBLIC_PROOF_RECOVERY;
        game.lastProgressAt = uint64(block.timestamp);
        emit PublicDisclosureRequested(
            gameId,
            pending.requestId,
            GameTypes.PendingKind.DISCARD,
            1,
            FHE.toBytes32(card),
            bytes32(0)
        );
    }

    function _queuePenalties(
        uint256 gameId,
        GameTypes.Game storage game,
        uint8 seat,
        GameTypes.Phase resumePhase,
        uint64 savedRemainder
    ) private {
        (euint8[2] memory cards, ebool allValid) = CardSampler.samplePair();
        game.pendingPenaltyCards = cards;
        FHE.makePubliclyDecryptable(allValid);
        GameTypes.Pending storage pending = game.pending;
        if (pending.kind != GameTypes.PendingKind.NONE) revert PendingState();
        pending.kind = GameTypes.PendingKind.PENALTIES;
        pending.requestId = ++game.nextRequestId;
        pending.flag = allValid;
        pending.seat = seat;
        pending.resumePhase = resumePhase;
        pending.savedRemainder = savedRemainder;
        game.phase = GameTypes.Phase.PENDING_DISCLOSURE;
        game.recoveryDeadline = uint64(block.timestamp) + PUBLIC_PROOF_RECOVERY;
        game.lastProgressAt = uint64(block.timestamp);
        emit PenaltiesQueued(gameId, seat, pending.requestId);
        emit PublicDisclosureRequested(
            gameId,
            pending.requestId,
            GameTypes.PendingKind.PENALTIES,
            1,
            FHE.toBytes32(allValid),
            bytes32(0)
        );
    }

    function _assignPenalties(
        uint256 gameId,
        GameTypes.Game storage game,
        SnapEngine.Slot[] storage hand,
        uint8 seat,
        GameTypes.Phase resumePhase,
        uint64 savedRemainder
    ) private {
        euint8 firstCard = game.pendingPenaltyCards[0];
        euint8 secondCard = game.pendingPenaltyCards[1];
        delete game.pendingPenaltyCards;
        uint8 firstSlot = _assignPenalty(game, hand, firstCard);
        uint8 secondSlot = _assignPenalty(game, hand, secondCard);
        game.phase = resumePhase;
        game.deadline = uint64(block.timestamp) + savedRemainder;
        game.recoveryDeadline = 0;
        game.lastProgressAt = uint64(block.timestamp);
        emit PenaltiesAssigned(gameId, seat, firstSlot, secondSlot);
    }

    function _assignPenalty(
        GameTypes.Game storage game,
        SnapEngine.Slot[] storage hand,
        euint8 card
    ) private returns (uint8 slot) {
        uint256 index;
        while (index < hand.length && hand[index].occupied) index++;
        if (index == hand.length) {
            if (index >= type(uint8).max) revert InvalidTarget();
            hand.push();
        }
        SnapEngine.Slot storage target = hand[index];
        target.card = card;
        target.instanceId = ++game.nextInstanceId;
        target.occupied = true;
        slot = uint8(index);
    }

    function _advanceTurn(
        GameTypes.Game storage game,
        uint8[] storage order,
        uint64 turnDuration,
        uint64 finalSnapDuration
    ) private {
        uint8 count = uint8(order.length);
        uint8 currentIndex;
        for (uint8 i = 0; i < count; i++) {
            if (order[i] == game.activeSeat) {
                currentIndex = i;
                break;
            }
        }
        if (game.caboCalled) {
            if (game.finalTurnsRemaining == 0) revert WrongPhase();
            game.finalTurnsRemaining--;
            if (game.finalTurnsRemaining == 0) {
                game.phase = GameTypes.Phase.FINAL_SNAP;
                game.deadline = uint64(block.timestamp) + finalSnapDuration;
                _clearTurn(game);
                game.lastProgressAt = uint64(block.timestamp);
                return;
            }
            for (uint8 offset = 1; offset <= count; offset++) {
                uint8 candidate = order[(currentIndex + offset) % count];
                if (candidate != game.caboCallerSeat) {
                    game.activeSeat = candidate;
                    break;
                }
            }
        } else {
            game.activeSeat = order[(currentIndex + 1) % count];
        }
        game.phase = GameTypes.Phase.AWAITING_DRAW;
        game.deadline = uint64(block.timestamp) + turnDuration;
        _clearTurn(game);
        game.lastProgressAt = uint64(block.timestamp);
    }

    function _clearTurn(GameTypes.Game storage game) private {
        game.drawnExists = false;
        game.currentPower = 0;
        game.powerUsed = false;
        game.queenPairReady = false;
    }

    function _resume(
        GameTypes.Game storage game,
        GameTypes.Phase phase,
        uint64 savedRemainder
    ) private {
        game.phase = phase;
        game.deadline = uint64(block.timestamp) + savedRemainder;
        game.recoveryDeadline = 0;
        game.lastProgressAt = uint64(block.timestamp);
    }
}
