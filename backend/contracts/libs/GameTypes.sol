// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {ebool, euint8} from "@fhevm/solidity/lib/FHE.sol";
import {SnapEngine} from "./SnapEngine.sol";

library GameTypes {
    enum Phase {
        LOBBY,
        DEALING,
        STARTER_PENDING,
        INITIAL_PEEK,
        AWAITING_DRAW,
        AWAITING_DECISION,
        PENDING_DISCLOSURE,
        CARD_POWER,
        NORMAL_SNAP,
        SNAP_VALIDATION,
        AWAITING_SNAP_TRANSFER,
        CABO_DECISION,
        FINAL_SNAP,
        FINAL_REVEAL,
        FINISHED,
        ABANDONED
    }

    enum PendingKind {
        NONE,
        STARTER,
        DISCARD,
        REPLACE,
        VOID_HAND,
        VOID_DRAW,
        DEAL_BATCH,
        DRAW_CARD,
        RESAMPLE_HAND,
        RESAMPLE_DRAW,
        SNAP,
        PENALTIES
    }

    struct Pending {
        PendingKind kind;
        uint64 requestId;
        euint8 handle0;
        ebool flag;
        uint8 seat;
        uint8 slot;
        uint32 instanceId;
        Phase resumePhase;
        uint64 savedRemainder;
    }

    struct Game {
        address creator;
        uint64 stake;
        uint64 lastProgressAt;
        uint64 deadline;
        uint64 recoveryDeadline;
        uint64 nextRequestId;
        uint32 discardVersion;
        uint32 nextInstanceId;
        uint8 maxPlayers;
        uint8 seatCount;
        uint8 activeSeat;
        uint8 preset;
        uint8 nextDealIndex;
        uint8 discardCardId;
        uint8 discardRank;
        uint8 currentPower;
        bool hasDiscard;
        bool drawnExists;
        bool powerUsed;
        bool queenPairReady;
        uint8 queenSeatA;
        uint8 queenSeatB;
        uint8 queenSlotA;
        uint8 queenSlotB;
        uint32 queenInstanceA;
        uint32 queenInstanceB;
        euint8 topDiscard;
        euint8 drawnCard;
        euint8 pendingSampleCard;
        euint8[4] pendingDealCards;
        euint8[2] pendingPenaltyCards;
        uint32 drawnInstanceId;
        Phase phase;
        Pending pending;
        bool caboCalled;
        uint8 caboCallerSeat;
        uint8 finalTurnsRemaining;
    }
}
