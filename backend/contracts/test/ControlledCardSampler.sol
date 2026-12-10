// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint8} from "@fhevm/solidity/lib/FHE.sol";

contract ControlledCardSampler {
    bytes32 private constant BATCH_COUNTER_SLOT =
        keccak256("cabo.test.controlled-card-sampler.batch-counter");

    uint8 private immutable drawCardValue;
    uint8 private immutable dealCardValue;
    uint8 private immutable tiedWinnerCount;
    bool private immutable drawIsValid;
    bool private immutable batchIsValid;
    bool private immutable repeatFirstThreeDealCards;

    constructor(
        uint8 drawCardValue_,
        uint8 dealCardValue_,
        bool drawIsValid_,
        bool batchIsValid_,
        bool repeatFirstThreeDealCards_,
        uint8 tiedWinnerCount_
    ) {
        drawCardValue = drawCardValue_;
        dealCardValue = dealCardValue_;
        tiedWinnerCount = tiedWinnerCount_;
        drawIsValid = drawIsValid_;
        batchIsValid = batchIsValid_;
        repeatFirstThreeDealCards = repeatFirstThreeDealCards_;
    }

    function sample() external returns (euint8 card) {
        card = _freshEncrypted(drawCardValue);
        FHE.allowThis(card);
    }

    function sampleWithValidity() external returns (euint8 card, ebool valid) {
        card = _freshEncrypted(drawCardValue);
        valid = FHE.asEbool(drawIsValid);
        FHE.allowThis(card);
        FHE.allowThis(valid);
    }

    function sampleBatch() external returns (euint8[4] memory cards, ebool allValid) {
        uint8 batchIndex = _nextBatchIndex();
        uint8 rank = tiedWinnerCount == 0
            ? dealCardValue % 13
            : (batchIndex < tiedWinnerCount ? 0 : 1);
        uint8 suit = (dealCardValue / 13 + batchIndex) % 4;
        for (uint8 i = 0; i < cards.length; i++) {
            uint8 offset = repeatFirstThreeDealCards && i < 3 ? 0 : i;
            uint8 cardRank = tiedWinnerCount == 0 ? (rank + offset) % 13 : rank;
            cards[i] = _freshEncrypted(suit * 13 + cardRank);
            FHE.allowThis(cards[i]);
        }
        allValid = FHE.asEbool(batchIsValid);
        FHE.allowThis(allValid);
    }

    function samplePair() external returns (euint8[2] memory cards, ebool allValid) {
        for (uint8 i = 0; i < cards.length; i++) {
            cards[i] = _freshEncrypted(dealCardValue + 20 + i);
            FHE.allowThis(cards[i]);
        }
        allValid = FHE.asEbool(batchIsValid);
        FHE.allowThis(allValid);
    }

    function _nextBatchIndex() private returns (uint8 index) {
        bytes32 slot = BATCH_COUNTER_SLOT;
        assembly {
            index := sload(slot)
            sstore(slot, add(index, 1))
        }
    }

    function _freshEncrypted(uint8 value) private returns (euint8) {
        euint8 noise = FHE.randEuint8(2);
        euint8 encryptedZero = FHE.mul(noise, uint8(0));
        return FHE.add(FHE.asEuint8(value), encryptedZero);
    }
}
