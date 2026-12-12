// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint8} from "@fhevm/solidity/lib/FHE.sol";
import {Escrow} from "./Escrow.sol";
import {SnapEngine} from "./libs/SnapEngine.sol";
import {GameTypes} from "./libs/GameTypes.sol";
import {G3Engine} from "./libs/G3Engine.sol";
import {G4Engine} from "./libs/G4Engine.sol";
import {PowerEngine} from "./libs/PowerEngine.sol";
import {G2Engine} from "./libs/G2Engine.sol";

contract CaboGame is Escrow {
    error UnsupportedChain();
    error InvalidConfiguration();
    error WrongPhase();
    error Unauthorized();
    error InvalidSeatState();
    error FundingNotConfirmed();
    error InvalidProof();
    error InvalidState();
    error DeadlineViolation();
    error DrawState();
    error InvalidPower();
    error InvalidTarget();
    error PendingState();
    error UnknownGame();
    error InvalidDisclosure();
    error InvalidSnap();
    error TransferState();
    error NotWinner();
    error PayoutAlreadyClaimed();
    error PotTooLarge();

    struct Config {
        uint8 maxPlayers;
        uint64 stake;
        uint8 preset;
    }

    uint8 private constant DRAWN_CARD_SLOT = type(uint8).max;

    uint256 public nextGameId = 1;
    mapping(uint256 => GameTypes.Game) private games;
    mapping(uint256 => mapping(uint8 => address)) private seats;
    mapping(uint256 => mapping(uint8 => bool)) public ready;
    mapping(uint256 => mapping(uint8 => SnapEngine.Slot[])) private hands;
    mapping(uint256 => uint8[]) private seatOrder;
    mapping(uint256 => uint64[6]) private durations;
    mapping(uint256 => SnapEngine.State) private snapStates;
    mapping(uint256 => G4Engine.State) private endgameStates;

    event GameCreated(uint256 indexed gameId, address indexed creator, uint64 stake, uint8 maxPlayers, uint8 preset);
    event Joined(uint256 indexed gameId, uint8 indexed seat, address indexed wallet);
    event Left(uint256 indexed gameId, uint8 indexed seat);
    event GameStartRequested(uint256 indexed gameId);
    event DealProgress(uint256 indexed gameId, uint8 indexed dealtSeat, uint8 dealtPlayers);
    event DealBatchRetryRequested(uint256 indexed gameId, uint8 indexed seat, uint64 requestId);
    event StarterRequested(uint256 indexed gameId, uint64 indexed requestId, bytes32 handle);
    event StarterResampleRequested(uint256 indexed gameId, uint64 previousRequestId, uint64 requestId);
    event GameStarted(uint256 indexed gameId, uint8 starterSeat);
    event InitialPeekOpened(uint256 indexed gameId, uint64 deadline);
    event PlayerReady(uint256 indexed gameId, uint8 indexed seat);
    event CardDrawn(uint256 indexed gameId, uint8 indexed seat, uint32 instanceId);
    event PublicDisclosureRequested(
        uint256 indexed gameId,
        uint64 indexed requestId,
        GameTypes.PendingKind kind,
        uint8 handleCount,
        bytes32 handle0,
        bytes32 handle1
    );
    event DiscardPublished(uint256 indexed gameId, uint32 version, uint8 cardId, uint8 rank);
    event CardReplaced(uint256 indexed gameId, uint8 indexed seat, uint8 slot, uint32 instanceId);
    event CardResampled(
        uint256 indexed gameId,
        uint8 indexed seat,
        uint8 slot,
        uint32 oldInstanceId,
        uint32 newInstanceId
    );
    event VoidReportRejected(uint256 indexed gameId, uint64 indexed requestId);
    event PendingOperationRecovered(uint256 indexed gameId, GameTypes.PendingKind kind, uint64 requestId);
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
    event Abandoned(uint256 indexed gameId);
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

    constructor(address tokenAddress, uint64 minimumStake, uint64 maximumStake)
        Escrow(tokenAddress, minimumStake, maximumStake)
    {
        if (block.chainid != 11155111 && block.chainid != 31337) revert UnsupportedChain();
    }

    function createGame(Config calldata config) external returns (uint256 gameId) {
        if (config.maxPlayers < 2 || config.maxPlayers > 4) revert InvalidConfiguration();
        if (config.stake < minStake || config.stake > maxStake) revert InvalidConfiguration();
        if (config.preset > 2 || block.timestamp > type(uint64).max) revert InvalidConfiguration();

        gameId = nextGameId++;
        GameTypes.Game storage game = games[gameId];
        game.creator = msg.sender;
        game.stake = config.stake;
        game.maxPlayers = config.maxPlayers;
        game.preset = config.preset;
        game.lastProgressAt = uint64(block.timestamp);
        game.phase = GameTypes.Phase.LOBBY;
        _setDurations(gameId, config.preset);

        emit GameCreated(gameId, msg.sender, config.stake, config.maxPlayers, config.preset);
    }

    function joinGame(uint256 gameId) external nonReentrant {
        GameTypes.Game storage game = _game(gameId);
        if (game.phase != GameTypes.Phase.LOBBY) revert WrongPhase();
        if (_seatOfOrEmpty(gameId, msg.sender) != type(uint8).max) revert InvalidSeatState();

        uint8 seat = type(uint8).max;
        for (uint8 i = 0; i < game.maxPlayers; i++) {
            if (seats[gameId][i] == address(0)) {
                seat = i;
                break;
            }
        }
        if (seat == type(uint8).max) revert InvalidSeatState();

        seats[gameId][seat] = msg.sender;
        game.seatCount++;
        _pullStake(gameId, seat, msg.sender, game.stake);
        game.lastProgressAt = uint64(block.timestamp);
        emit Joined(gameId, seat, msg.sender);
    }

    function leaveLobby(uint256 gameId) external nonReentrant {
        GameTypes.Game storage game = _game(gameId);
        if (game.phase != GameTypes.Phase.LOBBY) revert WrongPhase();
        uint8 seat = _seatOf(gameId, msg.sender);

        _refund(gameId, seat, msg.sender);
        delete seats[gameId][seat];
        delete ready[gameId][seat];
        game.seatCount--;
        game.lastProgressAt = uint64(block.timestamp);
        emit Left(gameId, seat);
    }

    function startGame(uint256 gameId) external {
        GameTypes.Game storage game = _game(gameId);
        if (msg.sender != game.creator) revert Unauthorized();
        if (game.phase != GameTypes.Phase.LOBBY) revert WrongPhase();
        if (game.seatCount < 2 || game.seatCount > game.maxPlayers) revert InvalidConfiguration();

        delete seatOrder[gameId];
        for (uint8 seat = 0; seat < game.maxPlayers; seat++) {
            if (seats[gameId][seat] != address(0)) {
                if (funding[gameId][seat].status != FundingStatus.CONFIRMED) revert FundingNotConfirmed();
                seatOrder[gameId].push(seat);
            }
        }
        if (seatOrder[gameId].length != game.seatCount) revert InvalidState();
        if (uint256(game.stake) * game.seatCount > type(uint64).max) revert PotTooLarge();

        game.phase = GameTypes.Phase.DEALING;
        game.nextDealIndex = 0;
        game.lastProgressAt = uint64(block.timestamp);
        emit GameStartRequested(gameId);
    }

    function dealBatch(uint256 gameId) external {
        GameTypes.Game storage game = _game(gameId);
        G2Engine.dealBatch(gameId, game, seatOrder[gameId]);
    }

    function resolveStarter(
        uint256 gameId,
        bytes calldata abiEncodedCleartexts,
        bytes calldata decryptionProof
    ) external {
        GameTypes.Game storage game = _game(gameId);
        G2Engine.resolveStarter(
            gameId,
            game,
            seatOrder[gameId],
            _duration(gameId, 0),
            abiEncodedCleartexts,
            decryptionProof
        );
    }

    function markReady(uint256 gameId) external {
        GameTypes.Game storage game = _game(gameId);
        if (game.phase != GameTypes.Phase.INITIAL_PEEK) revert WrongPhase();
        uint8 seat = _seatOf(gameId, msg.sender);
        if (ready[gameId][seat]) revert InvalidSeatState();

        ready[gameId][seat] = true;
        game.lastProgressAt = uint64(block.timestamp);
        emit PlayerReady(gameId, seat);

        bool allReady = true;
        for (uint256 i = 0; i < seatOrder[gameId].length; i++) {
            if (!ready[gameId][seatOrder[gameId][i]]) {
                allReady = false;
                break;
            }
        }
        if (allReady) _beginPlay(gameId, game);
    }

    function beginPlay(uint256 gameId) external {
        GameTypes.Game storage game = _game(gameId);
        if (game.phase != GameTypes.Phase.INITIAL_PEEK) revert WrongPhase();
        if (block.timestamp < game.deadline) revert DeadlineViolation();
        _beginPlay(gameId, game);
    }

    function drawCard(uint256 gameId) external {
        GameTypes.Game storage game = _game(gameId);
        if (game.phase != GameTypes.Phase.AWAITING_DRAW) revert WrongPhase();
        if (seats[gameId][game.activeSeat] != msg.sender) revert Unauthorized();
        if (block.timestamp > game.deadline) revert DeadlineViolation();
        if (game.drawnExists) revert DrawState();

        G2Engine.queueDraw(gameId, game, game.activeSeat);
    }

    function discardCard(uint256 gameId) external {
        GameTypes.Game storage game = _game(gameId);
        if (game.phase != GameTypes.Phase.AWAITING_DECISION) revert WrongPhase();
        if (seats[gameId][game.activeSeat] != msg.sender) revert Unauthorized();
        if (block.timestamp > game.deadline) revert DeadlineViolation();
        if (!game.drawnExists) revert DrawState();

        G2Engine.queueDiscard(gameId, game, game.activeSeat);
    }

    function replaceCard(uint256 gameId, uint8 slot, uint32 instanceId) external {
        GameTypes.Game storage game = _game(gameId);
        if (game.phase != GameTypes.Phase.AWAITING_DECISION) revert WrongPhase();
        if (seats[gameId][game.activeSeat] != msg.sender) revert Unauthorized();
        if (block.timestamp > game.deadline) revert DeadlineViolation();
        if (!game.drawnExists) revert DrawState();

        SnapEngine.Slot storage target = _slot(gameId, game.activeSeat, slot, instanceId);
        G2Engine.queueReplace(
            gameId,
            game,
            target,
            game.activeSeat,
            slot,
            instanceId,
            _remaining(game.deadline)
        );
    }

    function resolveDisclosure(
        uint256 gameId,
        bytes calldata abiEncodedCleartexts,
        bytes calldata decryptionProof
    ) external {
        GameTypes.Game storage game = _game(gameId);
        if (game.phase == GameTypes.Phase.SNAP_VALIDATION) {
            G3Engine.resolveSnap(
                gameId,
                game,
                snapStates[gameId],
                hands[gameId],
                abiEncodedCleartexts,
                decryptionProof,
                _duration(gameId, 4)
            );
        } else {
            G2Engine.resolveDisclosure(
                gameId,
                game,
                seats[gameId],
                hands[gameId],
                _duration(gameId, 2),
                abiEncodedCleartexts,
                decryptionProof
            );
        }
    }

    function recoverPendingOperation(uint256 gameId) external {
        GameTypes.Game storage game = _game(gameId);
        if (game.phase == GameTypes.Phase.SNAP_VALIDATION) {
            G3Engine.recoverPendingSnap(gameId, game, snapStates[gameId]);
            return;
        }
        GameTypes.PendingKind kind = game.pending.kind;
        if (!(
            (game.phase == GameTypes.Phase.STARTER_PENDING && kind == GameTypes.PendingKind.STARTER) ||
                (game.phase == GameTypes.Phase.PENDING_DISCLOSURE && kind != GameTypes.PendingKind.NONE)
        )) revert PendingState();
        if (!(
            game.recoveryDeadline != 0 && block.timestamp >= game.recoveryDeadline
        )) revert DeadlineViolation();

        GameTypes.Phase resumePhase = game.pending.resumePhase;
        uint64 savedRemainder = game.pending.savedRemainder;
        uint64 requestId = game.pending.requestId;
        uint8 seat = game.pending.seat;
        uint8 slot = game.pending.slot;
        uint32 instanceId = game.pending.instanceId;
        delete game.pending;
        game.recoveryDeadline = 0;

        if (kind == GameTypes.PendingKind.STARTER) {
            G2Engine.retryStarter(gameId, game);
        } else if (kind == GameTypes.PendingKind.DEAL_BATCH) {
            G2Engine.retryDealBatch(gameId, game, seat);
        } else if (kind == GameTypes.PendingKind.PENALTIES) {
            G3Engine.retryPenalties(gameId, game, seat, resumePhase, savedRemainder);
        } else if (
            kind == GameTypes.PendingKind.DRAW_CARD ||
            kind == GameTypes.PendingKind.RESAMPLE_HAND ||
            kind == GameTypes.PendingKind.RESAMPLE_DRAW
        ) {
            G2Engine.retrySample(gameId, game, kind, seat, slot, instanceId, resumePhase, savedRemainder);
        } else {
            G2Engine.resumePending(game, resumePhase, savedRemainder);
        }
        emit PendingOperationRecovered(gameId, kind, requestId);
    }

    function peekOwnCard(uint256 gameId, uint8 slot, uint32 instanceId) external {
        GameTypes.Game storage game = _game(gameId);
        if (game.phase != GameTypes.Phase.CARD_POWER) revert WrongPhase();
        if (seats[gameId][game.activeSeat] != msg.sender) revert Unauthorized();
        if (game.currentPower != 7 && game.currentPower != 8) revert InvalidPower();
        if (game.powerUsed || block.timestamp > game.deadline) revert DeadlineViolation();

        SnapEngine.Slot storage target = _slot(gameId, game.activeSeat, slot, instanceId);
        PowerEngine.peek(gameId, game, target, msg.sender, _duration(gameId, 2));
    }

    function peekOpponentCard(
        uint256 gameId,
        uint8 targetSeat,
        uint8 slot,
        uint32 instanceId
    ) external {
        GameTypes.Game storage game = _game(gameId);
        if (game.phase != GameTypes.Phase.CARD_POWER) revert WrongPhase();
        if (seats[gameId][game.activeSeat] != msg.sender) revert Unauthorized();
        if (game.currentPower != 9 && game.currentPower != 10) revert InvalidPower();
        if (game.powerUsed || block.timestamp > game.deadline) revert DeadlineViolation();
        if (targetSeat == game.activeSeat || seats[gameId][targetSeat] == address(0)) revert InvalidTarget();

        SnapEngine.Slot storage target = _slot(gameId, targetSeat, slot, instanceId);
        PowerEngine.peek(gameId, game, target, msg.sender, _duration(gameId, 2));
    }

    function blindSwap(
        uint256 gameId,
        uint8 seatA,
        uint8 slotA,
        uint32 instanceA,
        uint8 seatB,
        uint8 slotB,
        uint32 instanceB
    ) external {
        GameTypes.Game storage game = _game(gameId);
        if (game.phase != GameTypes.Phase.CARD_POWER) revert WrongPhase();
        if (seats[gameId][game.activeSeat] != msg.sender) revert Unauthorized();
        if (game.currentPower != 11 || game.powerUsed) revert InvalidPower();
        if (block.timestamp > game.deadline) revert DeadlineViolation();
        if (seatA == seatB) revert InvalidTarget();

        SnapEngine.Slot storage a = _slot(gameId, seatA, slotA, instanceA);
        SnapEngine.Slot storage b = _slot(gameId, seatB, slotB, instanceB);
        PowerEngine.blindSwap(
            gameId,
            game,
            a,
            b,
            seatA,
            slotA,
            instanceA,
            seatB,
            slotB,
            instanceB,
            _duration(gameId, 2)
        );
    }

    function queenPeek(
        uint256 gameId,
        uint8 seatA,
        uint8 slotA,
        uint32 instanceA,
        uint8 seatB,
        uint8 slotB,
        uint32 instanceB
    ) external {
        GameTypes.Game storage game = _game(gameId);
        if (game.phase != GameTypes.Phase.CARD_POWER) revert WrongPhase();
        if (seats[gameId][game.activeSeat] != msg.sender) revert Unauthorized();
        if (game.currentPower != 12 || game.powerUsed || game.queenPairReady) revert InvalidPower();
        if (block.timestamp > game.deadline) revert DeadlineViolation();
        if (seatA == seatB) revert InvalidTarget();

        SnapEngine.Slot storage a = _slot(gameId, seatA, slotA, instanceA);
        SnapEngine.Slot storage b = _slot(gameId, seatB, slotB, instanceB);
        PowerEngine.queenPeek(
            gameId,
            game,
            a,
            b,
            msg.sender,
            seatA,
            slotA,
            instanceA,
            seatB,
            slotB,
            instanceB
        );
    }

    function queenSwap(uint256 gameId) external {
        GameTypes.Game storage game = _game(gameId);
        if (game.phase != GameTypes.Phase.CARD_POWER) revert WrongPhase();
        if (seats[gameId][game.activeSeat] != msg.sender) revert Unauthorized();
        if (game.currentPower != 12 || game.powerUsed || !game.queenPairReady) revert InvalidPower();
        if (block.timestamp > game.deadline) revert DeadlineViolation();

        SnapEngine.Slot storage a = _slot(gameId, game.queenSeatA, game.queenSlotA, game.queenInstanceA);
        SnapEngine.Slot storage b = _slot(gameId, game.queenSeatB, game.queenSlotB, game.queenInstanceB);
        PowerEngine.queenSwap(
            gameId,
            game,
            a,
            b,
            _duration(gameId, 2)
        );
    }

    function skipPower(uint256 gameId) external {
        GameTypes.Game storage game = _game(gameId);
        if (game.phase != GameTypes.Phase.CARD_POWER) revert WrongPhase();
        if (seats[gameId][game.activeSeat] != msg.sender) revert Unauthorized();
        if (game.powerUsed || block.timestamp > game.deadline) revert InvalidPower();
        PowerEngine.finish(gameId, game, _duration(gameId, 2));
    }

    function reportVoid(uint256 gameId, uint8 seat, uint8 slot, uint32 instanceId) external {
        GameTypes.Game storage game = _game(gameId);
        _requireReportablePhase(game);
        SnapEngine.Slot storage target = _slot(gameId, seat, slot, instanceId);
        if (!FHE.isAllowed(target.card, msg.sender)) revert Unauthorized();
        G2Engine.queueVoidReport(
            gameId,
            game,
            GameTypes.PendingKind.VOID_HAND,
            target.card,
            seat,
            slot,
            instanceId
        );
    }

    function reportVoidDraw(uint256 gameId, uint32 instanceId) external {
        GameTypes.Game storage game = _game(gameId);
        _requireReportablePhase(game);
        if (!game.drawnExists || instanceId != game.drawnInstanceId) revert InvalidTarget();
        if (seats[gameId][game.activeSeat] != msg.sender) revert Unauthorized();
        if (!FHE.isAllowed(game.drawnCard, msg.sender)) revert Unauthorized();
        G2Engine.queueVoidReport(
            gameId,
            game,
            GameTypes.PendingKind.VOID_DRAW,
            game.drawnCard,
            game.activeSeat,
            DRAWN_CARD_SLOT,
            instanceId
        );
    }

    function snap(
        uint256 gameId,
        uint8 targetSeat,
        uint8 targetSlot,
        uint32 targetInstanceId,
        uint32 expectedDiscardVersion
    ) external {
        GameTypes.Game storage game = _game(gameId);
        uint8 snapperSeat = _seatOf(gameId, msg.sender);
        if (targetSeat >= game.maxPlayers || seats[gameId][targetSeat] == address(0)) {
            revert InvalidTarget();
        }
        G3Engine.requestSnap(
            gameId,
            game,
            snapStates[gameId],
            hands[gameId],
            snapperSeat,
            targetSeat,
            targetSlot,
            targetInstanceId,
            expectedDiscardVersion,
            _remaining(game.deadline)
        );
    }

    function transferSnappedCard(
        uint256 gameId,
        uint8 sourceSlot,
        uint32 sourceInstanceId
    ) external {
        GameTypes.Game storage game = _game(gameId);
        G3Engine.transferByChoice(
            gameId,
            game,
            snapStates[gameId],
            hands[gameId],
            _seatOf(gameId, msg.sender),
            sourceSlot,
            sourceInstanceId
        );
    }

    function getSnapTransferSelector(uint256 gameId) external view returns (bytes32) {
        return G3Engine.transferSelector(snapStates[gameId]);
    }

    function resolveSnapTransferTimeout(
        uint256 gameId,
        bytes calldata abiEncodedCleartexts,
        bytes calldata decryptionProof
    ) external {
        GameTypes.Game storage game = _game(gameId);
        G3Engine.transferByTimeout(
            gameId,
            game,
            snapStates[gameId],
            hands[gameId],
            abiEncodedCleartexts,
            decryptionProof
        );
    }

    function continueAfterSnapWindow(uint256 gameId) external {
        GameTypes.Game storage game = _game(gameId);
        if (_seatOf(gameId, msg.sender) != game.activeSeat) revert Unauthorized();
        G3Engine.continueAfterSnapWindow(
            game,
            seatOrder[gameId],
            _duration(gameId, 1),
            _duration(gameId, 5)
        );
    }

    function resolveTimeout(uint256 gameId) external {
        GameTypes.Game storage game = _game(gameId);
        if (game.phase == GameTypes.Phase.FINAL_SNAP) {
            G4Engine.closeFinalSnapWindow(
                gameId,
                game,
                endgameStates[gameId],
                hands[gameId],
                seatOrder[gameId]
            );
        } else {
            G3Engine.resolveTimeout(
                gameId,
                game,
                seatOrder[gameId],
                _duration(gameId, 1),
                _duration(gameId, 2),
                _duration(gameId, 3),
                _duration(gameId, 5)
            );
            if (game.phase == GameTypes.Phase.FINAL_SNAP) emit FinalSnapOpened(gameId, game.deadline);
        }
    }

    function callCabo(uint256 gameId) external {
        GameTypes.Game storage game = _game(gameId);
        G4Engine.callCabo(
            gameId,
            game,
            _seatOf(gameId, msg.sender),
            seatOrder[gameId],
            _duration(gameId, 1)
        );
    }

    function abandonGame(uint256 gameId) external {
        G4Engine.abandonGame(gameId, _game(gameId));
    }

    function claimRefund(uint256 gameId) external nonReentrant {
        GameTypes.Game storage game = _game(gameId);
        if (game.phase != GameTypes.Phase.ABANDONED) revert WrongPhase();
        uint8 seat = _seatOf(gameId, msg.sender);
        _refund(gameId, seat, msg.sender);
    }

    function resolveFinalRevealChunk(
        uint256 gameId,
        uint8 chunkIndex,
        uint64 requestId,
        bytes calldata abiEncodedClearValues,
        bytes calldata decryptionProof
    ) external {
        G4Engine.resolveFinalRevealChunk(
            gameId,
            _game(gameId),
            endgameStates[gameId],
            chunkIndex,
            requestId,
            abiEncodedClearValues,
            decryptionProof
        );
    }

    function getFinalRevealChunk(
        uint256 gameId,
        uint8 chunkIndex
    ) external view returns (uint64 requestId, bool verified, bytes32[] memory handles) {
        _game(gameId);
        return G4Engine.getFinalRevealChunk(endgameStates[gameId], chunkIndex);
    }

    function getFinalRevealProgress(
        uint256 gameId
    ) external view returns (uint16 cardCount, uint8 chunkCount, uint8 verifiedChunkCount, bool finalized) {
        _game(gameId);
        return G4Engine.getProgress(endgameStates[gameId]);
    }

    function getEndgameState(
        uint256 gameId
    ) external view returns (bool caboCalled, uint8 caboCallerSeat, uint8 finalTurnsRemaining) {
        GameTypes.Game storage game = _game(gameId);
        return (game.caboCalled, game.caboCallerSeat, game.finalTurnsRemaining);
    }

    function getFinalRevealResults(
        uint256 gameId
    )
        external
        view
        returns (
            int32[4] memory scores,
            uint8[4] memory ranks,
            bool[4] memory winners,
            uint64[4] memory payouts
        )
    {
        _game(gameId);
        return G4Engine.getResults(endgameStates[gameId]);
    }

    function getRevealedCard(
        uint256 gameId,
        uint16 cardIndex
    ) external view returns (uint8 seat, uint8 slot, uint32 instanceId, uint8 cardId) {
        _game(gameId);
        return G4Engine.getRevealedCard(endgameStates[gameId], cardIndex);
    }

    function claimPayout(uint256 gameId) external nonReentrant {
        GameTypes.Game storage game = _game(gameId);
        uint8 seat = _seatOf(gameId, msg.sender);
        uint64 amount = G4Engine.claimPayout(
            gameId,
            game,
            endgameStates[gameId],
            seat
        );
        _payPublicAmount(msg.sender, amount);
    }

    function getPendingDisclosure(
        uint256 gameId
    ) external view returns (GameTypes.PendingKind kind, uint64 requestId, uint8 handleCount, bytes32 handle0, bytes32 handle1) {
        GameTypes.Game storage game = _game(gameId);
        if (game.phase == GameTypes.Phase.SNAP_VALIDATION) {
            SnapEngine.PendingInfo memory info = SnapEngine.pending(snapStates[gameId]);
            return (
                GameTypes.PendingKind.SNAP,
                info.requestId,
                2,
                info.cardHandle,
                info.matchHandle
            );
        }
        GameTypes.Pending storage pending = game.pending;
        if (pending.kind == GameTypes.PendingKind.NONE) revert PendingState();

        kind = pending.kind;
        requestId = pending.requestId;
        if (kind == GameTypes.PendingKind.REPLACE) {
            handleCount = 2;
            handle0 = FHE.toBytes32(pending.handle0);
            handle1 = FHE.toBytes32(pending.flag);
        } else if (
            kind == GameTypes.PendingKind.VOID_HAND ||
            kind == GameTypes.PendingKind.VOID_DRAW ||
            kind == GameTypes.PendingKind.DEAL_BATCH ||
            kind == GameTypes.PendingKind.DRAW_CARD ||
            kind == GameTypes.PendingKind.RESAMPLE_HAND ||
            kind == GameTypes.PendingKind.RESAMPLE_DRAW ||
            kind == GameTypes.PendingKind.PENALTIES
        ) {
            handleCount = 1;
            handle0 = FHE.toBytes32(pending.flag);
        } else {
            handleCount = 1;
            handle0 = FHE.toBytes32(pending.handle0);
        }
    }

    function getGameState(
        uint256 gameId
    )
        external
        view
        returns (
            address creator,
            uint8 seatCount,
            uint8 maxPlayers,
            uint8 activeSeat,
            uint64 stakeAmount,
            uint8 preset,
            GameTypes.Phase phase,
            uint64 deadline,
            uint64 recoveryDeadline,
            uint32 discardVersion,
            uint8 discardCardId,
            uint8 discardRank,
            bool hasDiscard,
            uint8 currentPower,
            uint64 lastProgressAt
        )
    {
        GameTypes.Game storage game = _game(gameId);
        return (
            game.creator,
            game.seatCount,
            game.maxPlayers,
            game.activeSeat,
            game.stake,
            game.preset,
            game.phase,
            game.deadline,
            game.recoveryDeadline,
            game.discardVersion,
            game.discardCardId,
            game.discardRank,
            game.hasDiscard,
            game.currentPower,
            game.lastProgressAt
        );
    }

    function getSeat(uint256 gameId, uint8 seat) external view returns (address wallet, FundingStatus status) {
        GameTypes.Game storage game = _game(gameId);
        if (seat >= game.maxPlayers) revert InvalidSeatState();
        return (seats[gameId][seat], funding[gameId][seat].status);
    }

    function getSeatOrder(uint256 gameId) external view returns (uint8[] memory) {
        _game(gameId);
        return seatOrder[gameId];
    }

    function getPlayerHand(uint256 gameId, uint8 seat) external view returns (SnapEngine.Slot[] memory) {
        GameTypes.Game storage game = _game(gameId);
        if (seat >= game.maxPlayers || seats[gameId][seat] == address(0)) revert InvalidSeatState();
        return hands[gameId][seat];
    }

    function getDrawnCard(uint256 gameId) external view returns (euint8 card, uint32 instanceId) {
        GameTypes.Game storage game = _game(gameId);
        if (seats[gameId][game.activeSeat] != msg.sender) revert Unauthorized();
        if (!game.drawnExists) revert DrawState();
        return (game.drawnCard, game.drawnInstanceId);
    }

    function getDurations(uint256 gameId) external view returns (uint64[6] memory) {
        _game(gameId);
        return durations[gameId];
    }

    function _beginPlay(uint256 gameId, GameTypes.Game storage game) private {
        game.phase = GameTypes.Phase.AWAITING_DRAW;
        game.deadline = uint64(block.timestamp) + _duration(gameId, 1);
        game.recoveryDeadline = 0;
        game.lastProgressAt = uint64(block.timestamp);
    }

    function _requireReportablePhase(GameTypes.Game storage game) private view {
        if (
            game.phase == GameTypes.Phase.LOBBY ||
                game.phase == GameTypes.Phase.DEALING ||
                game.phase == GameTypes.Phase.STARTER_PENDING ||
                game.phase == GameTypes.Phase.PENDING_DISCLOSURE ||
                game.phase == GameTypes.Phase.SNAP_VALIDATION ||
                game.phase == GameTypes.Phase.AWAITING_SNAP_TRANSFER ||
                game.phase == GameTypes.Phase.FINISHED ||
                game.phase == GameTypes.Phase.ABANDONED
        ) revert WrongPhase();
    }

    function _slot(
        uint256 gameId,
        uint8 seat,
        uint8 slot,
        uint32 instanceId
    ) private view returns (SnapEngine.Slot storage target) {
        GameTypes.Game storage game = _game(gameId);
        if (seat >= game.maxPlayers || seats[gameId][seat] == address(0)) revert InvalidTarget();
        if (slot >= hands[gameId][seat].length) revert InvalidTarget();
        target = hands[gameId][seat][slot];
        if (!target.occupied || target.instanceId != instanceId) revert InvalidTarget();
    }

    function _seatOf(uint256 gameId, address wallet) private view returns (uint8) {
        uint8 seat = _seatOfOrEmpty(gameId, wallet);
        if (seat == type(uint8).max) revert InvalidSeatState();
        return seat;
    }

    function _seatOfOrEmpty(uint256 gameId, address wallet) private view returns (uint8) {
        GameTypes.Game storage game = games[gameId];
        for (uint8 seat = 0; seat < game.maxPlayers; seat++) {
            if (seats[gameId][seat] == wallet && wallet != address(0)) return seat;
        }
        return type(uint8).max;
    }

    function _game(uint256 gameId) private view returns (GameTypes.Game storage game) {
        game = games[gameId];
        if (game.creator == address(0)) revert UnknownGame();
    }

    function _setDurations(uint256 gameId, uint8 preset) private {
        if (preset == 0) {
            durations[gameId] = [uint64(15), 40, 15, 5, 10, 60];
        } else if (preset == 1) {
            durations[gameId] = [uint64(30), 60, 25, 10, 15, 60];
        } else {
            durations[gameId] = [uint64(30), 90, 45, 30, 30, 90];
        }
    }

    function _duration(uint256 gameId, uint8 index) private view returns (uint64) {
        return durations[gameId][index];
    }

    function _remaining(uint64 deadline) private view returns (uint64) {
        if (deadline <= block.timestamp) return 0;
        return deadline - uint64(block.timestamp);
    }

}
