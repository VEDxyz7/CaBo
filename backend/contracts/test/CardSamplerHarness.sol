// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint8} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {CardSampler} from "../libs/CardSampler.sol";

contract CardSamplerHarness is ZamaEthereumConfig {
    euint8 private result;
    euint8[] private batchResults;

    function evaluate(uint8[12] calldata candidates) external {
        euint8[12] memory encrypted;
        for (uint256 i = 0; i < candidates.length; i++) {
            encrypted[i] = FHE.asEuint8(candidates[i]);
        }
        result = CardSampler.firstValid(encrypted);
        FHE.makePubliclyDecryptable(result);
    }

    function evaluateK1(uint8 candidate) external {
        euint8 encrypted = FHE.asEuint8(candidate);
        result = FHE.select(
            FHE.lt(encrypted, uint8(52)),
            encrypted,
            FHE.asEuint8(255)
        );
        FHE.makePubliclyDecryptable(result);
    }

    function evaluateK1Batch(uint8[] calldata candidates) external {
        require(candidates.length <= 8, "batch too large");
        delete batchResults;
        for (uint256 i = 0; i < candidates.length; i++) {
            euint8 candidate = FHE.asEuint8(candidates[i]);
            euint8 selected = FHE.select(
                FHE.lt(candidate, uint8(52)),
                candidate,
                FHE.asEuint8(255)
            );
            FHE.makePubliclyDecryptable(selected);
            batchResults.push(selected);
        }
    }

    function getBatchResults() external view returns (euint8[] memory) {
        return batchResults;
    }

    function getResult() external view returns (euint8) {
        return result;
    }
}
