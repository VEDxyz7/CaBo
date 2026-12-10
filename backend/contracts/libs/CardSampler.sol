// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint8} from "@fhevm/solidity/lib/FHE.sol";

library CardSampler {
    function sample() public returns (euint8) {
        euint8[12] memory candidates;
        for (uint256 i = 0; i < candidates.length; i++) {
            candidates[i] = FHE.randEuint8(64);
        }
        return firstValid(candidates);
    }

    function firstValid(euint8[12] memory candidates) internal returns (euint8 card) {
        card = candidates[0];
        for (uint256 i = 1; i < candidates.length; i++) {
            euint8 candidate = candidates[i];
            ebool candidateValid = FHE.lt(candidate, FHE.asEuint8(52));
            ebool cardValid = FHE.lt(card, FHE.asEuint8(52));
            card = FHE.select(cardValid, card, FHE.select(candidateValid, candidate, FHE.asEuint8(255)));
        }
        FHE.allowThis(card);
    }

    function sampleWithValidity() public returns (euint8 card, ebool valid) {
        card = sample();
        valid = FHE.lt(card, uint8(52));
        FHE.allowThis(valid);
    }

    function sampleBatch() public returns (euint8[4] memory cards, ebool allValid) {
        allValid = FHE.asEbool(true);
        for (uint256 i = 0; i < cards.length; i++) {
            cards[i] = sample();
            allValid = FHE.and(allValid, FHE.lt(cards[i], uint8(52)));
        }
        FHE.allowThis(allValid);
    }

    function samplePair() public returns (euint8[2] memory cards, ebool allValid) {
        allValid = FHE.asEbool(true);
        for (uint256 i = 0; i < cards.length; i++) {
            cards[i] = sample();
            allValid = FHE.and(allValid, FHE.lt(cards[i], uint8(52)));
        }
        FHE.allowThis(allValid);
    }
}
