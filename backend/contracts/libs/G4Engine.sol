// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint8} from "@fhevm/solidity/lib/FHE.sol";
import {GameTypes} from "./GameTypes.sol";
import {SnapEngine} from "./SnapEngine.sol";

library G4Engine {
    error WrongPhase();
    error Unauthorized();
    error DeadlineViolation();
    error InvalidDisclosure();
    error InvalidTarget();
    error AlreadyFinalized();
    error NotWinner();
    error PayoutAlreadyClaimed();
    error PotTooLarge();

    uint64 private constant ABANDONMENT_DELAY = 1_800;
    uint8 private constant REVEAL_CHUNK_SIZE = 8;

    struct FinalCard {
        euint8 encryptedCard;
        uint8 seat;
        uint8 slot;
        uint32 instanceId;
    }

    struct State {
        bool snapshotFrozen;
        bool finalized;
        uint8 chunkCount;
        uint8 verifiedChunkCount;
        uint8 winnerCount;
        uint8[] activeSeats;
        FinalCard[] cards;
        uint8[] revealedCardIds;
        uint64[] chunkRequestIds;
        bool[] chunkVerified;
        int32[4] scores;
        uint8[4] ranks;
        bool[4] winners;
        uint64[4] payouts;
        bool[4] payoutClaimed;
    }

    event CaboCalled(uint256 indexed gameId, uint8 indexed callerSeat, uint8 finalTurns);
    event FinalSnapOpened(uint256 indexed gameId, uint64 deadline);
    event FinalRevealStarted(uint256 indexed gameId, uint16 cardCount, uint8 chunkCount);
    event FinalRevealChunkRequested(
        uint256 indexed gameId,
        uint8 indexed chunkIndex,
        uint64 requestId,
        uint8 handleCount
    );
    event FinalCardRevealed(
        uint256 indexed gameId,
        uint16 indexed cardIndex,
        uint8 indexed seat,
        uint8 slot,
        uint32 instanceId,
        uint8 cardId
    );
    event FinalRevealChunkVerified(uint256 indexed gameId, uint8 indexed chunkIndex);
    event GameFinalized(uint256 indexed gameId, uint8 winnerCount, uint64 pot);
    event SeatResult(uint256 indexed gameId, uint8 indexed seat, int32 score, uint8 rank);
    event PayoutAvailable(uint256 indexed gameId, uint8 indexed seat, uint64 amount);
    event PayoutClaimed(uint256 indexed gameId, uint8 indexed seat, uint64 amount);
    event Abandoned(uint256 indexed gameId);

    function callCabo(
        uint256 gameId,
        GameTypes.Game storage game,
        uint8 callerSeat,
        uint8[] storage order,
        uint64 turnDuration
    ) public {
        if (game.phase != GameTypes.Phase.CABO_DECISION) revert WrongPhase();
        if (block.timestamp > game.deadline) revert DeadlineViolation();
        if (callerSeat != game.activeSeat) revert Unauthorized();
        if (game.caboCalled || order.length < 2) revert WrongPhase();

        game.caboCalled = true;
        game.caboCallerSeat = callerSeat;
        game.finalTurnsRemaining = uint8(order.length - 1);
        for (uint256 offset = 1; offset <= order.length; offset++) {
            uint8 candidate = order[(uint256(_orderIndex(order, callerSeat)) + offset) % order.length];
            if (candidate != callerSeat) {
                game.activeSeat = candidate;
                break;
            }
        }
        _startTurn(game, turnDuration);
        emit CaboCalled(gameId, callerSeat, game.finalTurnsRemaining);
    }

    function closeFinalSnapWindow(
        uint256 gameId,
        GameTypes.Game storage game,
        State storage state,
        mapping(uint8 => SnapEngine.Slot[]) storage hands,
        uint8[] storage order
    ) public {
        if (game.phase != GameTypes.Phase.FINAL_SNAP) revert WrongPhase();
        if (block.timestamp < game.deadline) revert DeadlineViolation();
        if (state.snapshotFrozen) revert AlreadyFinalized();

        state.snapshotFrozen = true;
        delete state.activeSeats;
        delete state.cards;
        delete state.revealedCardIds;
        delete state.chunkRequestIds;
        delete state.chunkVerified;

        for (uint256 i = 0; i < order.length; i++) {
            uint8 seat = order[i];
            state.activeSeats.push(seat);
            SnapEngine.Slot[] storage hand = hands[seat];
            for (uint256 slotIndex = 0; slotIndex < hand.length; slotIndex++) {
                SnapEngine.Slot storage slot = hand[slotIndex];
                if (!slot.occupied) continue;
                FHE.allowThis(slot.card);
                FHE.makePubliclyDecryptable(slot.card);
                state.cards.push(
                    FinalCard({
                        encryptedCard: slot.card,
                        seat: seat,
                        slot: uint8(slotIndex),
                        instanceId: slot.instanceId
                    })
                );
                state.revealedCardIds.push(0);
            }
        }

        uint256 chunks = (state.cards.length + REVEAL_CHUNK_SIZE - 1) / REVEAL_CHUNK_SIZE;
        if (chunks > type(uint8).max) revert InvalidTarget();
        state.chunkCount = uint8(chunks);
        game.phase = GameTypes.Phase.FINAL_REVEAL;
        game.deadline = 0;
        game.lastProgressAt = uint64(block.timestamp);

        for (uint8 chunkIndex = 0; chunkIndex < state.chunkCount; chunkIndex++) {
            uint256 start = uint256(chunkIndex) * REVEAL_CHUNK_SIZE;
            uint8 handleCount = uint8(_min(REVEAL_CHUNK_SIZE, state.cards.length - start));
            uint64 requestId = ++game.nextRequestId;
            state.chunkRequestIds.push(requestId);
            state.chunkVerified.push(false);
            emit FinalRevealChunkRequested(gameId, chunkIndex, requestId, handleCount);
        }

        emit FinalRevealStarted(gameId, uint16(state.cards.length), state.chunkCount);
        if (state.chunkCount == 0) _finalize(gameId, game, state);
    }

    function getFinalRevealChunk(
        State storage state,
        uint8 chunkIndex
    ) public view returns (uint64 requestId, bool verified, bytes32[] memory handles) {
        if (!state.snapshotFrozen || chunkIndex >= state.chunkCount) revert InvalidTarget();
        uint256 start = uint256(chunkIndex) * REVEAL_CHUNK_SIZE;
        uint256 count = _min(REVEAL_CHUNK_SIZE, state.cards.length - start);
        handles = new bytes32[](count);
        for (uint256 i = 0; i < count; i++) {
            handles[i] = FHE.toBytes32(state.cards[start + i].encryptedCard);
        }
        return (state.chunkRequestIds[chunkIndex], state.chunkVerified[chunkIndex], handles);
    }

    function resolveFinalRevealChunk(
        uint256 gameId,
        GameTypes.Game storage game,
        State storage state,
        uint8 chunkIndex,
        uint64 requestId,
        bytes calldata cleartexts,
        bytes calldata proof
    ) public {
        if (game.phase != GameTypes.Phase.FINAL_REVEAL) revert WrongPhase();
        if (!state.snapshotFrozen || state.finalized || chunkIndex >= state.chunkCount) {
            revert InvalidDisclosure();
        }
        if (state.chunkVerified[chunkIndex] || state.chunkRequestIds[chunkIndex] != requestId) {
            revert InvalidDisclosure();
        }

        uint256 start = uint256(chunkIndex) * REVEAL_CHUNK_SIZE;
        uint256 count = _min(REVEAL_CHUNK_SIZE, state.cards.length - start);
        if (cleartexts.length != count * 32) revert InvalidDisclosure();
        bytes32[] memory handles = new bytes32[](count);
        for (uint256 i = 0; i < count; i++) {
            handles[i] = FHE.toBytes32(state.cards[start + i].encryptedCard);
        }
        FHE.checkSignatures(handles, cleartexts, proof);

        for (uint256 i = 0; i < count; i++) {
            uint256 cardValue;
            assembly {
                cardValue := calldataload(add(cleartexts.offset, mul(i, 32)))
            }
            if (cardValue >= 52) revert InvalidDisclosure();
            uint256 cardIndex = start + i;
            FinalCard storage card = state.cards[cardIndex];
            state.revealedCardIds[cardIndex] = uint8(cardValue);
            emit FinalCardRevealed(
                gameId,
                uint16(cardIndex),
                card.seat,
                card.slot,
                card.instanceId,
                uint8(cardValue)
            );
        }

        state.chunkVerified[chunkIndex] = true;
        state.verifiedChunkCount++;
        game.lastProgressAt = uint64(block.timestamp);
        emit FinalRevealChunkVerified(gameId, chunkIndex);
        if (state.verifiedChunkCount == state.chunkCount) _finalize(gameId, game, state);
    }

    function abandonGame(uint256 gameId, GameTypes.Game storage game) public {
        if (
            game.phase == GameTypes.Phase.FINISHED ||
            game.phase == GameTypes.Phase.ABANDONED
        ) revert WrongPhase();
        if (block.timestamp < uint256(game.lastProgressAt) + ABANDONMENT_DELAY) {
            revert DeadlineViolation();
        }
        game.phase = GameTypes.Phase.ABANDONED;
        game.deadline = 0;
        game.recoveryDeadline = 0;
        game.lastProgressAt = uint64(block.timestamp);
        emit Abandoned(gameId);
    }

    function claimPayout(
        uint256 gameId,
        GameTypes.Game storage game,
        State storage state,
        uint8 seat
    ) public returns (uint64 amount) {
        if (game.phase != GameTypes.Phase.FINISHED || !state.finalized) revert WrongPhase();
        if (seat >= game.maxPlayers || !state.winners[seat]) revert NotWinner();
        if (state.payoutClaimed[seat]) revert PayoutAlreadyClaimed();
        state.payoutClaimed[seat] = true;
        amount = state.payouts[seat];
        emit PayoutClaimed(gameId, seat, amount);
    }

    function getProgress(State storage state)
        public
        view
        returns (uint16 cardCount, uint8 chunkCount, uint8 verifiedChunkCount, bool finalized)
    {
        return (
            uint16(state.cards.length),
            state.chunkCount,
            state.verifiedChunkCount,
            state.finalized
        );
    }

    function getResults(State storage state)
        public
        view
        returns (int32[4] memory scores, uint8[4] memory ranks, bool[4] memory winners, uint64[4] memory payouts)
    {
        if (!state.finalized) revert WrongPhase();
        return (state.scores, state.ranks, state.winners, state.payouts);
    }

    function getRevealedCard(State storage state, uint16 cardIndex)
        public
        view
        returns (uint8 seat, uint8 slot, uint32 instanceId, uint8 cardId)
    {
        if (
            !state.snapshotFrozen ||
            cardIndex >= state.cards.length ||
            !state.chunkVerified[uint8(uint256(cardIndex) / REVEAL_CHUNK_SIZE)]
        ) revert InvalidTarget();
        FinalCard storage card = state.cards[cardIndex];
        return (card.seat, card.slot, card.instanceId, state.revealedCardIds[cardIndex]);
    }

    function _finalize(uint256 gameId, GameTypes.Game storage game, State storage state) private {
        if (state.finalized) revert AlreadyFinalized();
        int32 lowestScore;
        bool hasLowest;

        for (uint256 i = 0; i < state.cards.length; i++) {
            FinalCard storage card = state.cards[i];
            state.scores[card.seat] += _score(state.revealedCardIds[i]);
        }
        for (uint256 i = 0; i < state.activeSeats.length; i++) {
            uint8 seat = state.activeSeats[i];
            if (!hasLowest || state.scores[seat] < lowestScore) {
                lowestScore = state.scores[seat];
                hasLowest = true;
            }
        }

        uint8 winners;
        for (uint256 i = 0; i < state.activeSeats.length; i++) {
            uint8 seat = state.activeSeats[i];
            uint8 lowerCount;
            for (uint256 j = 0; j < state.activeSeats.length; j++) {
                if (state.scores[state.activeSeats[j]] < state.scores[seat]) lowerCount++;
            }
            state.ranks[seat] = lowerCount + 1;
            if (state.scores[seat] == lowestScore) {
                state.winners[seat] = true;
                winners++;
            }
        }
        if (winners == 0) revert InvalidDisclosure();

        uint256 totalPot = uint256(game.stake) * state.activeSeats.length;
        if (totalPot > type(uint64).max) revert PotTooLarge();
        uint64 baseShare = uint64(totalPot / winners);
        uint8 remainder = uint8(totalPot % winners);
        for (uint8 seatIndex = 0; seatIndex < game.maxPlayers; seatIndex++) {
            if (!state.winners[seatIndex]) continue;
            state.payouts[seatIndex] = baseShare;
            if (remainder > 0) {
                state.payouts[seatIndex]++;
                remainder--;
            }
        }

        state.winnerCount = winners;
        state.finalized = true;
        game.phase = GameTypes.Phase.FINISHED;
        game.deadline = 0;
        game.lastProgressAt = uint64(block.timestamp);
        for (uint256 i = 0; i < state.activeSeats.length; i++) {
            uint8 seat = state.activeSeats[i];
            emit SeatResult(gameId, seat, state.scores[seat], state.ranks[seat]);
            if (state.winners[seat]) emit PayoutAvailable(gameId, seat, state.payouts[seat]);
        }
        emit GameFinalized(gameId, winners, uint64(totalPot));
    }

    function _score(uint8 cardId) private pure returns (int32) {
        uint8 rankIndex = cardId % 13;
        if (rankIndex == 12) return cardId / 13 < 2 ? int32(13) : int32(-2);
        if (rankIndex == 0) return 1;
        if (rankIndex <= 9) return int32(uint32(rankIndex + 1));
        if (rankIndex == 10) return 11;
        return 12;
    }

    function _startTurn(GameTypes.Game storage game, uint64 turnDuration) private {
        game.phase = GameTypes.Phase.AWAITING_DRAW;
        game.deadline = uint64(block.timestamp) + turnDuration;
        game.recoveryDeadline = 0;
        game.drawnExists = false;
        game.currentPower = 0;
        game.powerUsed = false;
        game.queenPairReady = false;
        game.lastProgressAt = uint64(block.timestamp);
    }

    function _orderIndex(uint8[] storage order, uint8 seat) private view returns (uint256) {
        for (uint256 i = 0; i < order.length; i++) {
            if (order[i] == seat) return i;
        }
        revert InvalidTarget();
    }

    function _min(uint256 a, uint256 b) private pure returns (uint256) {
        return a < b ? a : b;
    }
}
