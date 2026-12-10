// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint8, euint64} from "@fhevm/solidity/lib/FHE.sol";

library SnapEngine {
    error PendingState();
    error InvalidTarget();
    error InvalidProof();
    error InvalidTransfer();

    enum PendingKind {
        NONE,
        SNAP
    }

    struct Slot {
        euint8 card;
        uint32 instanceId;
        bool occupied;
    }

    struct PendingInfo {
        uint64 requestId;
        bytes32 cardHandle;
        bytes32 matchHandle;
        uint8 snapperSeat;
        uint8 targetSeat;
        uint8 targetSlot;
        uint32 targetInstanceId;
        uint32 expectedVersion;
        uint8 resumePhase;
        uint64 savedRemainder;
    }

    struct Resolution {
        uint8 revealedCard;
        bool matches;
        euint8 cardHandle;
        uint64 requestId;
        uint8 snapperSeat;
        uint8 targetSeat;
        uint8 targetSlot;
        uint32 targetInstanceId;
        uint8 resumePhase;
        uint64 savedRemainder;
    }

    struct TransferContext {
        uint8 snapperSeat;
        uint8 targetSeat;
        uint8 targetSlot;
        uint32 targetInstanceId;
        uint8 resumePhase;
        uint64 savedRemainder;
    }

    struct State {
        PendingKind pendingKind;
        uint64 nextRequestId;
        uint64 requestId;
        euint8 pendingCard;
        ebool pendingMatch;
        euint64 transferSelector;
        uint8 snapperSeat;
        uint8 targetSeat;
        uint8 targetSlot;
        uint8 resumePhase;
        uint32 targetInstanceId;
        uint32 expectedVersion;
        uint64 savedRemainder;
        bool transferPending;
    }

    function request(
        State storage state,
        Slot storage target,
        uint8 snapperSeat,
        uint8 targetSeat,
        uint8 targetSlot,
        uint32 targetInstanceId,
        uint32 expectedVersion,
        uint8 discardRank,
        uint8 resumePhase,
        uint64 savedRemainder
    ) public returns (uint64 requestId, bytes32 cardHandle, bytes32 matchHandle) {
        if (state.pendingKind != PendingKind.NONE || state.transferPending) revert PendingState();

        euint8 encryptedRank = FHE.rem(target.card, uint8(13));
        ebool matches = FHE.eq(encryptedRank, discardRank);
        FHE.allowThis(target.card);
        FHE.allowThis(matches);
        FHE.makePubliclyDecryptable(target.card);
        FHE.makePubliclyDecryptable(matches);

        if (snapperSeat != targetSeat) {
            state.transferSelector = FHE.randEuint64();
            FHE.allowThis(state.transferSelector);
            FHE.makePubliclyDecryptable(state.transferSelector);
        }

        state.pendingCard = target.card;
        state.pendingMatch = matches;
        state.pendingKind = PendingKind.SNAP;
        state.requestId = ++state.nextRequestId;
        state.snapperSeat = snapperSeat;
        state.targetSeat = targetSeat;
        state.targetSlot = targetSlot;
        state.targetInstanceId = targetInstanceId;
        state.expectedVersion = expectedVersion;
        state.resumePhase = resumePhase;
        state.savedRemainder = savedRemainder;

        return (
            state.requestId,
            FHE.toBytes32(target.card),
            FHE.toBytes32(matches)
        );
    }

    function pending(State storage state) public view returns (PendingInfo memory info) {
        if (state.pendingKind == PendingKind.NONE) revert PendingState();
        info.requestId = state.requestId;
        info.cardHandle = FHE.toBytes32(state.pendingCard);
        info.matchHandle = FHE.toBytes32(state.pendingMatch);
        info.snapperSeat = state.snapperSeat;
        info.targetSeat = state.targetSeat;
        info.targetSlot = state.targetSlot;
        info.targetInstanceId = state.targetInstanceId;
        info.expectedVersion = state.expectedVersion;
        info.resumePhase = state.resumePhase;
        info.savedRemainder = state.savedRemainder;
    }

    function resolve(
        State storage state,
        Slot[] storage targetHand,
        uint32 currentVersion,
        bytes calldata abiEncodedCleartexts,
        bytes calldata decryptionProof
    ) public returns (Resolution memory result) {
        if (state.pendingKind != PendingKind.SNAP) revert PendingState();
        if (state.expectedVersion != currentVersion) revert InvalidTarget();
        if (abiEncodedCleartexts.length != 64) revert InvalidProof();

        bytes32[] memory handles = new bytes32[](2);
        handles[0] = FHE.toBytes32(state.pendingCard);
        handles[1] = FHE.toBytes32(state.pendingMatch);
        FHE.checkSignatures(handles, abiEncodedCleartexts, decryptionProof);
        (result.revealedCard, result.matches) = abi.decode(abiEncodedCleartexts, (uint8, bool));
        if (result.revealedCard >= 52) revert InvalidProof();

        Slot storage target = targetHand[state.targetSlot];
        if (!target.occupied || target.instanceId != state.targetInstanceId) revert InvalidTarget();

        result.cardHandle = state.pendingCard;
        result.requestId = state.requestId;
        result.snapperSeat = state.snapperSeat;
        result.targetSeat = state.targetSeat;
        result.targetSlot = state.targetSlot;
        result.targetInstanceId = state.targetInstanceId;
        result.resumePhase = state.resumePhase;
        result.savedRemainder = state.savedRemainder;

        target.occupied = false;
        state.pendingCard = euint8.wrap(bytes32(0));
        state.pendingMatch = ebool.wrap(bytes32(0));
        state.pendingKind = PendingKind.NONE;

        if (result.matches && result.snapperSeat != result.targetSeat) {
            state.transferPending = true;
        } else {
            state.transferSelector = euint64.wrap(bytes32(0));
        }
    }

    function cancel(State storage state) public returns (uint64 savedRemainder) {
        if (state.pendingKind != PendingKind.SNAP) revert PendingState();
        savedRemainder = state.savedRemainder;
        state.pendingCard = euint8.wrap(bytes32(0));
        state.pendingMatch = ebool.wrap(bytes32(0));
        state.transferSelector = euint64.wrap(bytes32(0));
        state.pendingKind = PendingKind.NONE;
    }

    function transferContext(
        State storage state
    ) public view returns (TransferContext memory context) {
        if (!state.transferPending) revert InvalidTransfer();
        context.snapperSeat = state.snapperSeat;
        context.targetSeat = state.targetSeat;
        context.targetSlot = state.targetSlot;
        context.targetInstanceId = state.targetInstanceId;
        context.resumePhase = state.resumePhase;
        context.savedRemainder = state.savedRemainder;
    }

    function selectorHandle(State storage state) public view returns (bytes32) {
        if (!state.transferPending) revert InvalidTransfer();
        return FHE.toBytes32(state.transferSelector);
    }

    function transferByChoice(
        State storage state,
        Slot storage source,
        Slot storage destination
    ) public returns (uint32 sourceInstanceId) {
        if (!state.transferPending) revert InvalidTransfer();
        if (!source.occupied || destination.occupied) revert InvalidTarget();

        sourceInstanceId = source.instanceId;
        destination.card = source.card;
        destination.instanceId = source.instanceId;
        destination.occupied = true;
        source.occupied = false;
        source.instanceId = 0;
        state.transferSelector = euint64.wrap(bytes32(0));
        state.transferPending = false;
    }

    function transferByTimeout(
        State storage state,
        Slot[] storage sourceHand,
        Slot storage destination,
        bytes calldata abiEncodedCleartexts,
        bytes calldata decryptionProof
    ) public returns (uint8 sourceSlot, uint32 sourceInstanceId, uint64 selectorValue) {
        if (!state.transferPending) revert InvalidTransfer();
        if (abiEncodedCleartexts.length != 32 || destination.occupied) revert InvalidProof();

        bytes32[] memory handles = new bytes32[](1);
        handles[0] = FHE.toBytes32(state.transferSelector);
        FHE.checkSignatures(handles, abiEncodedCleartexts, decryptionProof);
        selectorValue = abi.decode(abiEncodedCleartexts, (uint64));

        uint256 sourceCount;
        for (uint256 i = 0; i < sourceHand.length; i++) {
            if (sourceHand[i].occupied) sourceCount++;
        }
        if (sourceCount == 0) revert InvalidTransfer();

        uint256 selectedOrdinal = selectorValue % sourceCount;
        uint256 ordinal;
        for (uint8 i = 0; i < sourceHand.length; i++) {
            if (sourceHand[i].occupied) {
                if (ordinal == selectedOrdinal) {
                    sourceSlot = i;
                    sourceInstanceId = sourceHand[i].instanceId;
                    destination.card = sourceHand[i].card;
                    destination.instanceId = sourceHand[i].instanceId;
                    destination.occupied = true;
                    sourceHand[i].occupied = false;
                    sourceHand[i].instanceId = 0;
                    state.transferSelector = euint64.wrap(bytes32(0));
                    state.transferPending = false;
                    return (sourceSlot, sourceInstanceId, selectorValue);
                }
                ordinal++;
            }
        }
        revert InvalidTransfer();
    }

    function occupiedCount(Slot[] storage hand) public view returns (uint256 count) {
        for (uint256 i = 0; i < hand.length; i++) {
            if (hand[i].occupied) count++;
        }
    }
}
