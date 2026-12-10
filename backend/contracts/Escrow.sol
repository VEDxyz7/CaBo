// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC165} from "@openzeppelin/contracts/interfaces/IERC165.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

abstract contract Escrow is ZamaEthereumConfig, ReentrancyGuard {
    IERC7984 public immutable token;
    uint64 public immutable minStake;
    uint64 public immutable maxStake;

    enum FundingStatus {
        NONE,
        PENDING,
        CONFIRMED,
        REJECTED,
        REFUNDED
    }

    struct Funding {
        FundingStatus status;
        euint64 transferred;
        ebool exactStake;
        uint64 requestId;
    }

    mapping(uint256 => mapping(uint8 => Funding)) internal funding;
    mapping(uint256 => uint64) private nextFundingRequestId;

    event FundingPending(
        uint256 indexed gameId,
        uint8 indexed seat,
        uint64 requestId,
        bytes32 exactStakeHandle
    );
    event FundingConfirmed(uint256 indexed gameId, uint8 indexed seat);
    event FundingRejected(uint256 indexed gameId, uint8 indexed seat);
    event RefundClaimed(uint256 indexed gameId, uint8 indexed seat);

    constructor(address tokenAddress, uint64 minimumStake, uint64 maximumStake) {
        require(tokenAddress != address(0) && tokenAddress.code.length != 0, "invalid token");
        require(minimumStake != 0 && minimumStake <= maximumStake, "invalid stake bounds");
        require(
            IERC165(tokenAddress).supportsInterface(type(IERC7984).interfaceId),
            "token is not ERC7984"
        );

        token = IERC7984(tokenAddress);
        minStake = minimumStake;
        maxStake = maximumStake;
    }

    function _pullStake(
        uint256 gameId,
        uint8 seat,
        address player,
        uint64 stakeAmount
    ) internal {
        require(stakeAmount >= minStake && stakeAmount <= maxStake, "stake out of bounds");
        require(
            funding[gameId][seat].status == FundingStatus.NONE ||
                funding[gameId][seat].status == FundingStatus.REFUNDED,
            "funding already exists"
        );

        euint64 requested = FHE.asEuint64(stakeAmount);
        FHE.allowThis(requested);
        FHE.allowTransient(requested, address(token));
        euint64 transferred = token.confidentialTransferFrom(player, address(this), requested);
        FHE.allowThis(transferred);

        ebool exactStake = FHE.eq(transferred, stakeAmount);
        FHE.allowThis(exactStake);
        FHE.makePubliclyDecryptable(exactStake);

        uint64 requestId = ++nextFundingRequestId[gameId];
        funding[gameId][seat] = Funding({
            status: FundingStatus.PENDING,
            transferred: transferred,
            exactStake: exactStake,
            requestId: requestId
        });

        emit FundingPending(gameId, seat, requestId, FHE.toBytes32(exactStake));
    }

    function confirmFunding(
        uint256 gameId,
        uint8 seat,
        bytes calldata abiEncodedCleartexts,
        bytes calldata decryptionProof
    ) external {
        Funding storage entry = funding[gameId][seat];
        require(entry.status == FundingStatus.PENDING, "funding not pending");
        require(abiEncodedCleartexts.length == 32, "invalid cleartext");

        bytes32[] memory handles = new bytes32[](1);
        handles[0] = FHE.toBytes32(entry.exactStake);
        FHE.checkSignatures(handles, abiEncodedCleartexts, decryptionProof);

        bool paidExactly = abi.decode(abiEncodedCleartexts, (bool));
        entry.status = paidExactly ? FundingStatus.CONFIRMED : FundingStatus.REJECTED;
        if (paidExactly) {
            emit FundingConfirmed(gameId, seat);
        } else {
            emit FundingRejected(gameId, seat);
        }
    }

    function getFundingStatus(uint256 gameId, uint8 seat) external view returns (FundingStatus) {
        return funding[gameId][seat].status;
    }

    function getFundingValidityHandle(uint256 gameId, uint8 seat) external view returns (ebool) {
        Funding storage entry = funding[gameId][seat];
        require(entry.status == FundingStatus.PENDING, "funding not pending");
        return entry.exactStake;
    }

    function _refund(uint256 gameId, uint8 seat, address player) internal {
        Funding storage entry = funding[gameId][seat];
        require(
            entry.status == FundingStatus.PENDING ||
                entry.status == FundingStatus.CONFIRMED ||
                entry.status == FundingStatus.REJECTED,
            "refund unavailable"
        );

        entry.status = FundingStatus.REFUNDED;
        FHE.allowTransient(entry.transferred, address(token));
        token.confidentialTransfer(player, entry.transferred);
        emit RefundClaimed(gameId, seat);
    }

    function _payPublicAmount(address player, uint64 amount) internal {
        euint64 encryptedAmount = FHE.asEuint64(amount);
        FHE.allowThis(encryptedAmount);
        FHE.allowTransient(encryptedAmount, address(token));
        token.confidentialTransfer(player, encryptedAmount);
    }
}
