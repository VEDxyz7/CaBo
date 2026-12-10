// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint8} from "@fhevm/solidity/lib/FHE.sol";
import {CardSampler} from "./CardSampler.sol";
import {GameTypes} from "./GameTypes.sol";
import {G3Engine} from "./G3Engine.sol";
import {PowerEngine} from "./PowerEngine.sol";
import {SnapEngine} from "./SnapEngine.sol";

library G2Engine {
    error InvalidDisclosure();
    error InvalidProof();
    error InvalidTarget();
    error PendingState();
    error WrongPhase();

    uint8 private constant VOID_CARD = type(uint8).max;
    uint8 private constant DRAWN_CARD_SLOT = type(uint8).max;
    uint64 private constant PUBLIC_PROOF_RECOVERY = 120;

    struct DisclosureData {
        GameTypes.PendingKind kind;
        GameTypes.Phase resumePhase;
        uint8 seat;
        uint8 slot;
        uint8 revealedCard;
        uint32 instanceId;
        uint64 savedRemainder;
        uint64 requestId;
        euint8 cardHandle;
        bool drawIsValid;
        bool validCard;
    }

    event DealProgress(uint256 indexed gameId, uint8 indexed dealtSeat, uint8 dealtPlayers);
    event DealBatchRetryRequested(uint256 indexed gameId, uint8 indexed seat, uint64 requestId);
    event StarterRequested(uint256 indexed gameId, uint64 indexed requestId, bytes32 handle);
    event StarterResampleRequested(uint256 indexed gameId, uint64 previousRequestId, uint64 requestId);
    event GameStarted(uint256 indexed gameId, uint8 starterSeat);
    event InitialPeekOpened(uint256 indexed gameId, uint64 deadline);
    event PublicDisclosureRequested(
        uint256 indexed gameId,
        uint64 indexed requestId,
        GameTypes.PendingKind kind,
        uint8 handleCount,
        bytes32 handle0,
        bytes32 handle1
    );
    event DiscardPublished(uint256 indexed gameId, uint32 version, uint8 cardId, uint8 rank);
    event CardDrawn(uint256 indexed gameId, uint8 indexed seat, uint32 instanceId);
    event CardReplaced(uint256 indexed gameId, uint8 indexed seat, uint8 slot, uint32 instanceId);
    event CardResampled(
        uint256 indexed gameId,
        uint8 indexed seat,
        uint8 slot,
        uint32 oldInstanceId,
        uint32 newInstanceId
    );
    event VoidReportRejected(uint256 indexed gameId, uint64 indexed requestId);
    event ViewAuthorized(uint256 indexed gameId, address indexed viewer, uint32 instanceId, bytes32 handle);

    function dealBatch(
        uint256 gameId,
        GameTypes.Game storage game,
        uint8[] storage order
    ) public {
        if (game.phase != GameTypes.Phase.DEALING) revert WrongPhase();
        if (game.nextDealIndex >= game.seatCount) revert WrongPhase();
        _queueDealBatch(gameId, game, order[game.nextDealIndex]);
    }

    function resolveStarter(
        uint256 gameId,
        GameTypes.Game storage game,
        uint8[] storage order,
        uint64 peekDuration,
        bytes calldata cleartexts,
        bytes calldata proof
    ) public {
        GameTypes.Pending storage pending = game.pending;
        if (
            game.phase != GameTypes.Phase.STARTER_PENDING ||
            pending.kind != GameTypes.PendingKind.STARTER
        ) revert PendingState();
        if (cleartexts.length != 32) revert InvalidProof();
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = FHE.toBytes32(pending.handle0);
        FHE.checkSignatures(handles, cleartexts, proof);
        uint8 selected = abi.decode(cleartexts, (uint8));
        uint64 previousRequestId = pending.requestId;
        delete game.pending;
        game.recoveryDeadline = 0;
        if (selected >= game.seatCount) {
            _requestStarter(gameId, game);
            emit StarterResampleRequested(gameId, previousRequestId, game.pending.requestId);
            return;
        }
        game.activeSeat = order[selected];
        game.phase = GameTypes.Phase.INITIAL_PEEK;
        game.deadline = uint64(block.timestamp) + peekDuration;
        game.lastProgressAt = uint64(block.timestamp);
        emit GameStarted(gameId, game.activeSeat);
        emit InitialPeekOpened(gameId, game.deadline);
    }

    function resolveDisclosure(
        uint256 gameId,
        GameTypes.Game storage game,
        mapping(uint8 => address) storage wallets,
        mapping(uint8 => SnapEngine.Slot[]) storage hands,
        uint64 snapDuration,
        bytes calldata cleartexts,
        bytes calldata proof
    ) public {
        GameTypes.Pending storage pending = game.pending;
        if (game.phase != GameTypes.Phase.PENDING_DISCLOSURE) revert PendingState();
        DisclosureData memory data;
        data.kind = pending.kind;
        if (!_isSupported(data.kind)) revert InvalidDisclosure();
        (data.revealedCard, data.drawIsValid, data.validCard) = _decodeProof(
            pending,
            data.kind,
            cleartexts,
            proof
        );
        data.seat = pending.seat;
        data.slot = pending.slot;
        data.instanceId = pending.instanceId;
        data.savedRemainder = pending.savedRemainder;
        data.resumePhase = pending.resumePhase;
        data.requestId = pending.requestId;
        data.cardHandle = pending.handle0;
        delete game.pending;
        game.recoveryDeadline = 0;

        if (data.kind == GameTypes.PendingKind.DEAL_BATCH) {
            if (data.validCard) {
                _commitDealBatch(gameId, game, wallets, hands, data.seat);
            } else {
                _queueDealBatch(gameId, game, data.seat);
                emit DealBatchRetryRequested(gameId, data.seat, game.pending.requestId);
            }
            return;
        }
        if (data.kind == GameTypes.PendingKind.PENALTIES) {
            G3Engine.resolvePenalties(
                gameId,
                game,
                hands,
                data.seat,
                data.resumePhase,
                data.savedRemainder,
                data.validCard
            );
            return;
        }
        if (
            data.kind == GameTypes.PendingKind.DRAW_CARD ||
            data.kind == GameTypes.PendingKind.RESAMPLE_HAND ||
            data.kind == GameTypes.PendingKind.RESAMPLE_DRAW
        ) {
            if (!data.validCard) {
                _queueSample(
                    gameId,
                    game,
                    data.kind,
                    data.seat,
                    data.slot,
                    data.instanceId,
                    data.resumePhase,
                    data.savedRemainder
                );
            } else {
                _commitSample(
                    gameId,
                    game,
                    wallets,
                    hands,
                    data.kind,
                    data.seat,
                    data.slot,
                    data.instanceId,
                    data.resumePhase,
                    data.savedRemainder
                );
            }
            return;
        }
        if (
            data.kind == GameTypes.PendingKind.VOID_HAND ||
            data.kind == GameTypes.PendingKind.VOID_DRAW
        ) {
            _resolveVoidReport(gameId, game, hands, data);
            return;
        }
        if (data.kind == GameTypes.PendingKind.DISCARD) {
            _resolveDiscard(gameId, game, snapDuration, data);
            return;
        }
        if (data.kind == GameTypes.PendingKind.REPLACE) {
            _resolveReplace(gameId, game, hands, snapDuration, data);
            return;
        }
        revert InvalidDisclosure();
    }

    function _decodeProof(
        GameTypes.Pending storage pending,
        GameTypes.PendingKind kind,
        bytes calldata cleartexts,
        bytes calldata proof
    ) private returns (uint8 revealedCard, bool drawIsValid, bool validCard) {
        drawIsValid = true;
        if (_isFlagKind(kind)) {
            if (cleartexts.length != 32) revert InvalidProof();
            bytes32[] memory handles = new bytes32[](1);
            handles[0] = FHE.toBytes32(pending.flag);
            FHE.checkSignatures(handles, cleartexts, proof);
            validCard = abi.decode(cleartexts, (bool));
        } else if (kind == GameTypes.PendingKind.REPLACE) {
            if (cleartexts.length != 64) revert InvalidProof();
            bytes32[] memory handles = new bytes32[](2);
            handles[0] = FHE.toBytes32(pending.handle0);
            handles[1] = FHE.toBytes32(pending.flag);
            FHE.checkSignatures(handles, cleartexts, proof);
            (revealedCard, drawIsValid) = abi.decode(cleartexts, (uint8, bool));
        } else {
            if (cleartexts.length != 32) revert InvalidProof();
            bytes32[] memory handles = new bytes32[](1);
            handles[0] = FHE.toBytes32(pending.handle0);
            FHE.checkSignatures(handles, cleartexts, proof);
            revealedCard = abi.decode(cleartexts, (uint8));
        }
    }

    function _resolveVoidReport(
        uint256 gameId,
        GameTypes.Game storage game,
        mapping(uint8 => SnapEngine.Slot[]) storage hands,
        DisclosureData memory data
    ) private {
        if (data.validCard) {
            _resume(game, data.resumePhase, data.savedRemainder);
            emit VoidReportRejected(gameId, data.requestId);
            return;
        }
        if (data.kind == GameTypes.PendingKind.VOID_HAND) {
            _requireSlot(game, hands, data.seat, data.slot, data.instanceId);
            _queueSample(
                gameId,
                game,
                GameTypes.PendingKind.RESAMPLE_HAND,
                data.seat,
                data.slot,
                data.instanceId,
                data.resumePhase,
                data.savedRemainder
            );
        } else {
            if (!game.drawnExists || game.drawnInstanceId != data.instanceId) revert InvalidTarget();
            _queueSample(
                gameId,
                game,
                GameTypes.PendingKind.RESAMPLE_DRAW,
                data.seat,
                data.slot,
                data.instanceId,
                data.resumePhase,
                data.savedRemainder
            );
        }
    }

    function _resolveDiscard(
        uint256 gameId,
        GameTypes.Game storage game,
        uint64 snapDuration,
        DisclosureData memory data
    ) private {
        if (data.revealedCard == VOID_CARD) {
            _queueSample(
                gameId,
                game,
                GameTypes.PendingKind.RESAMPLE_DRAW,
                game.activeSeat,
                DRAWN_CARD_SLOT,
                game.drawnInstanceId,
                GameTypes.Phase.AWAITING_DECISION,
                data.savedRemainder
            );
            return;
        }
        game.drawnExists = false;
        _publishDiscard(gameId, game, data.cardHandle, data.revealedCard);
        uint8 cardValue = (data.revealedCard % 13) + 1;
        if (cardValue >= 7 && cardValue <= 12) {
            game.currentPower = cardValue;
            game.powerUsed = false;
            game.phase = GameTypes.Phase.CARD_POWER;
            game.deadline = uint64(block.timestamp) + data.savedRemainder;
        } else {
            game.phase = GameTypes.Phase.NORMAL_SNAP;
            game.deadline = uint64(block.timestamp) + snapDuration;
        }
    }

    function _resolveReplace(
        uint256 gameId,
        GameTypes.Game storage game,
        mapping(uint8 => SnapEngine.Slot[]) storage hands,
        uint64 snapDuration,
        DisclosureData memory data
    ) private {
        if (!data.drawIsValid && data.revealedCard != VOID_CARD) revert InvalidDisclosure();
        SnapEngine.Slot storage target = _requireSlot(
            game,
            hands,
            data.seat,
            data.slot,
            data.instanceId
        );
        if (!data.drawIsValid) {
            _queueSample(
                gameId,
                game,
                GameTypes.PendingKind.RESAMPLE_DRAW,
                game.activeSeat,
                DRAWN_CARD_SLOT,
                game.drawnInstanceId,
                GameTypes.Phase.AWAITING_DECISION,
                data.savedRemainder
            );
            return;
        }
        if (data.revealedCard == VOID_CARD) {
            _queueSample(
                gameId,
                game,
                GameTypes.PendingKind.RESAMPLE_HAND,
                data.seat,
                data.slot,
                data.instanceId,
                GameTypes.Phase.AWAITING_DECISION,
                data.savedRemainder
            );
            return;
        }
        target.card = game.drawnCard;
        target.instanceId = game.drawnInstanceId;
        target.occupied = true;
        game.drawnExists = false;
        _publishDiscard(gameId, game, data.cardHandle, data.revealedCard);
        game.phase = GameTypes.Phase.NORMAL_SNAP;
        game.deadline = uint64(block.timestamp) + snapDuration;
        game.lastProgressAt = uint64(block.timestamp);
        emit CardReplaced(gameId, data.seat, data.slot, target.instanceId);
    }

    function queueDraw(uint256 gameId, GameTypes.Game storage game, uint8 seat) public {
        _queueSample(
            gameId,
            game,
            GameTypes.PendingKind.DRAW_CARD,
            seat,
            DRAWN_CARD_SLOT,
            0,
            game.phase,
            _remaining(game.deadline)
        );
    }

    function retryStarter(uint256 gameId, GameTypes.Game storage game) public {
        _requestStarter(gameId, game);
    }

    function retryDealBatch(
        uint256 gameId,
        GameTypes.Game storage game,
        uint8 seat
    ) public {
        _queueDealBatch(gameId, game, seat);
    }

    function retrySample(
        uint256 gameId,
        GameTypes.Game storage game,
        GameTypes.PendingKind kind,
        uint8 seat,
        uint8 slot,
        uint32 instanceId,
        GameTypes.Phase resumePhase,
        uint64 savedRemainder
    ) public {
        _queueSample(gameId, game, kind, seat, slot, instanceId, resumePhase, savedRemainder);
    }

    function resumePending(
        GameTypes.Game storage game,
        GameTypes.Phase phase,
        uint64 savedRemainder
    ) public {
        _resume(game, phase, savedRemainder);
    }

    function queueDiscard(
        uint256 gameId,
        GameTypes.Game storage game,
        uint8 seat
    ) public {
        _queueDisclosure(
            gameId,
            game,
            GameTypes.PendingKind.DISCARD,
            game.drawnCard,
            ebool.wrap(bytes32(0)),
            seat,
            DRAWN_CARD_SLOT,
            game.drawnInstanceId
        );
    }

    function queueReplace(
        uint256 gameId,
        GameTypes.Game storage game,
        SnapEngine.Slot storage target,
        uint8 seat,
        uint8 slot,
        uint32 instanceId,
        uint64 remaining
    ) public {
        ebool drawIsValid = FHE.lt(game.drawnCard, uint8(52));
        euint8 safeDiscard = FHE.select(drawIsValid, target.card, FHE.asEuint8(VOID_CARD));
        FHE.allowThis(safeDiscard);
        FHE.makePubliclyDecryptable(safeDiscard);
        FHE.allowThis(drawIsValid);
        FHE.makePubliclyDecryptable(drawIsValid);
        GameTypes.Pending storage pending = game.pending;
        _initializePending(game, pending, GameTypes.PendingKind.REPLACE);
        pending.handle0 = safeDiscard;
        pending.flag = drawIsValid;
        pending.seat = seat;
        pending.slot = slot;
        pending.instanceId = instanceId;
        pending.resumePhase = game.phase;
        pending.savedRemainder = remaining;
        _startProofWait(game);
        emit PublicDisclosureRequested(
            gameId,
            pending.requestId,
            GameTypes.PendingKind.REPLACE,
            2,
            FHE.toBytes32(safeDiscard),
            FHE.toBytes32(drawIsValid)
        );
    }

    function queueVoidReport(
        uint256 gameId,
        GameTypes.Game storage game,
        GameTypes.PendingKind kind,
        euint8 card,
        uint8 seat,
        uint8 slot,
        uint32 instanceId
    ) public {
        ebool isValidCard = FHE.lt(card, uint8(52));
        FHE.allowThis(isValidCard);
        FHE.makePubliclyDecryptable(isValidCard);
        GameTypes.Pending storage pending = game.pending;
        _initializePending(game, pending, kind);
        pending.flag = isValidCard;
        pending.seat = seat;
        pending.slot = slot;
        pending.instanceId = instanceId;
        pending.resumePhase = game.phase;
        pending.savedRemainder = _remaining(game.deadline);
        _startProofWait(game);
        emit PublicDisclosureRequested(
            gameId,
            pending.requestId,
            kind,
            1,
            FHE.toBytes32(isValidCard),
            bytes32(0)
        );
    }

    function _queueDealBatch(uint256 gameId, GameTypes.Game storage game, uint8 seat) private {
        (euint8[4] memory cards, ebool allValid) = CardSampler.sampleBatch();
        game.pendingDealCards = cards;
        FHE.makePubliclyDecryptable(allValid);
        GameTypes.Pending storage pending = game.pending;
        _initializePending(game, pending, GameTypes.PendingKind.DEAL_BATCH);
        pending.flag = allValid;
        pending.seat = seat;
        pending.resumePhase = GameTypes.Phase.DEALING;
        _startProofWait(game);
        emit PublicDisclosureRequested(
            gameId,
            pending.requestId,
            GameTypes.PendingKind.DEAL_BATCH,
            1,
            FHE.toBytes32(allValid),
            bytes32(0)
        );
    }

    function _commitDealBatch(
        uint256 gameId,
        GameTypes.Game storage game,
        mapping(uint8 => address) storage wallets,
        mapping(uint8 => SnapEngine.Slot[]) storage hands,
        uint8 seat
    ) private {
        address wallet = wallets[seat];
        for (uint8 slot = 0; slot < 4; slot++) {
            euint8 card = game.pendingDealCards[slot];
            uint32 instanceId = ++game.nextInstanceId;
            hands[seat].push(SnapEngine.Slot({card: card, instanceId: instanceId, occupied: true}));
            if (slot >= 2) {
                FHE.allow(card, wallet);
                emit ViewAuthorized(gameId, wallet, instanceId, FHE.toBytes32(card));
            }
        }
        delete game.pendingDealCards;
        game.nextDealIndex++;
        game.lastProgressAt = uint64(block.timestamp);
        emit DealProgress(gameId, seat, game.nextDealIndex);
        if (game.nextDealIndex == game.seatCount) {
            _requestStarter(gameId, game);
        } else {
            game.phase = GameTypes.Phase.DEALING;
        }
    }

    function _requestStarter(uint256 gameId, GameTypes.Game storage game) private {
        uint8 upperBound = _nextPowerOfTwo(game.seatCount);
        euint8 candidate = FHE.randEuint8(upperBound);
        FHE.allowThis(candidate);
        FHE.makePubliclyDecryptable(candidate);
        GameTypes.Pending storage pending = game.pending;
        _initializePending(game, pending, GameTypes.PendingKind.STARTER);
        pending.handle0 = candidate;
        game.phase = GameTypes.Phase.STARTER_PENDING;
        game.recoveryDeadline = uint64(block.timestamp) + PUBLIC_PROOF_RECOVERY;
        game.lastProgressAt = uint64(block.timestamp);
        emit StarterRequested(gameId, pending.requestId, FHE.toBytes32(candidate));
    }

    function _queueSample(
        uint256 gameId,
        GameTypes.Game storage game,
        GameTypes.PendingKind kind,
        uint8 seat,
        uint8 slot,
        uint32 instanceId,
        GameTypes.Phase resumePhase,
        uint64 savedRemainder
    ) private {
        (euint8 card, ebool valid) = CardSampler.sampleWithValidity();
        game.pendingSampleCard = card;
        FHE.makePubliclyDecryptable(valid);
        GameTypes.Pending storage pending = game.pending;
        _initializePending(game, pending, kind);
        pending.flag = valid;
        pending.seat = seat;
        pending.slot = slot;
        pending.instanceId = instanceId;
        pending.resumePhase = resumePhase;
        pending.savedRemainder = savedRemainder;
        _startProofWait(game);
        emit PublicDisclosureRequested(
            gameId,
            pending.requestId,
            kind,
            1,
            FHE.toBytes32(valid),
            bytes32(0)
        );
    }

    function _commitSample(
        uint256 gameId,
        GameTypes.Game storage game,
        mapping(uint8 => address) storage wallets,
        mapping(uint8 => SnapEngine.Slot[]) storage hands,
        GameTypes.PendingKind kind,
        uint8 seat,
        uint8 slot,
        uint32 instanceId,
        GameTypes.Phase resumePhase,
        uint64 savedRemainder
    ) private {
        euint8 card = game.pendingSampleCard;
        game.pendingSampleCard = euint8.wrap(bytes32(0));
        if (kind == GameTypes.PendingKind.DRAW_CARD) {
            game.drawnCard = card;
            game.drawnInstanceId = ++game.nextInstanceId;
            game.drawnExists = true;
            FHE.allow(card, wallets[seat]);
            game.phase = GameTypes.Phase.AWAITING_DECISION;
            game.deadline = uint64(block.timestamp) + savedRemainder;
            game.lastProgressAt = uint64(block.timestamp);
            emit CardDrawn(gameId, seat, game.drawnInstanceId);
        } else if (kind == GameTypes.PendingKind.RESAMPLE_DRAW) {
            if (!game.drawnExists || game.drawnInstanceId != instanceId) revert InvalidTarget();
            game.drawnCard = card;
            game.drawnInstanceId = ++game.nextInstanceId;
            FHE.allow(card, wallets[seat]);
            emit CardResampled(gameId, seat, DRAWN_CARD_SLOT, instanceId, game.drawnInstanceId);
            _resume(game, resumePhase, savedRemainder);
        } else {
            SnapEngine.Slot storage target = _requireSlot(game, hands, seat, slot, instanceId);
            uint32 newId = PowerEngine.replaceInvalidHandCard(game, target, card);
            emit CardResampled(gameId, seat, slot, instanceId, newId);
            _resume(game, resumePhase, savedRemainder);
        }
    }

    function _queueDisclosure(
        uint256 gameId,
        GameTypes.Game storage game,
        GameTypes.PendingKind kind,
        euint8 card,
        ebool flag,
        uint8 seat,
        uint8 slot,
        uint32 instanceId
    ) private {
        FHE.allowThis(card);
        FHE.makePubliclyDecryptable(card);
        GameTypes.Pending storage pending = game.pending;
        _initializePending(game, pending, kind);
        pending.handle0 = card;
        pending.flag = flag;
        pending.seat = seat;
        pending.slot = slot;
        pending.instanceId = instanceId;
        pending.resumePhase = game.phase;
        pending.savedRemainder = _remaining(game.deadline);
        _startProofWait(game);
        emit PublicDisclosureRequested(
            gameId,
            pending.requestId,
            kind,
            1,
            FHE.toBytes32(card),
            bytes32(0)
        );
    }

    function _publishDiscard(
        uint256 gameId,
        GameTypes.Game storage game,
        euint8 cardHandle,
        uint8 revealedCard
    ) private {
        game.topDiscard = cardHandle;
        game.hasDiscard = true;
        game.discardCardId = revealedCard;
        game.discardRank = revealedCard % 13;
        game.discardVersion++;
        game.lastProgressAt = uint64(block.timestamp);
        emit DiscardPublished(gameId, game.discardVersion, revealedCard, game.discardRank);
    }

    function _requireSlot(
        GameTypes.Game storage game,
        mapping(uint8 => SnapEngine.Slot[]) storage hands,
        uint8 seat,
        uint8 slot,
        uint32 instanceId
    ) private view returns (SnapEngine.Slot storage target) {
        if (seat >= game.maxPlayers || slot >= hands[seat].length) revert InvalidTarget();
        target = hands[seat][slot];
        if (!target.occupied || target.instanceId != instanceId) revert InvalidTarget();
    }

    function _startProofWait(GameTypes.Game storage game) private {
        game.phase = GameTypes.Phase.PENDING_DISCLOSURE;
        game.recoveryDeadline = uint64(block.timestamp) + PUBLIC_PROOF_RECOVERY;
        game.lastProgressAt = uint64(block.timestamp);
    }

    function _initializePending(
        GameTypes.Game storage game,
        GameTypes.Pending storage pending,
        GameTypes.PendingKind kind
    ) private {
        if (pending.kind != GameTypes.PendingKind.NONE) revert PendingState();
        pending.kind = kind;
        pending.requestId = ++game.nextRequestId;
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

    function _isSupported(GameTypes.PendingKind kind) private pure returns (bool) {
        return kind != GameTypes.PendingKind.NONE &&
            kind != GameTypes.PendingKind.STARTER &&
            kind != GameTypes.PendingKind.SNAP;
    }

    function _isFlagKind(GameTypes.PendingKind kind) private pure returns (bool) {
        return kind == GameTypes.PendingKind.VOID_HAND ||
            kind == GameTypes.PendingKind.VOID_DRAW ||
            kind == GameTypes.PendingKind.DEAL_BATCH ||
            kind == GameTypes.PendingKind.DRAW_CARD ||
            kind == GameTypes.PendingKind.RESAMPLE_HAND ||
            kind == GameTypes.PendingKind.RESAMPLE_DRAW ||
            kind == GameTypes.PendingKind.PENALTIES;
    }

    function _remaining(uint64 deadline) private view returns (uint64) {
        if (block.timestamp >= deadline) return 0;
        return uint64(deadline - block.timestamp);
    }

    function _nextPowerOfTwo(uint8 value) private pure returns (uint8 result) {
        result = 1;
        while (result < value) result <<= 1;
    }
}
