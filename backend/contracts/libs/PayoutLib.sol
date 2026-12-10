// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

library PayoutLib {
    function totalPot(uint256 playerCount, uint256 stake) internal pure returns (uint256) {
        require(playerCount <= 4, "too many");
        require(stake <= type(uint64).max, "stake");
        unchecked {
            uint256 pot = playerCount * stake;
            require(pot <= type(uint64).max, "pot overflow");
            return pot;
        }
    }

    function ranks(int16[] memory scores) internal pure returns (uint8[] memory rankOutput) {
        uint256 n = scores.length;
        rankOutput = new uint8[](n);
        for (uint256 i = 0; i < n; i++) {
            uint8 rank = 1;
            for (uint256 j = 0; j < n; j++) {
                if (scores[j] < scores[i]) rank++;
            }
            rankOutput[i] = rank;
        }
    }

    function winners(uint8[] memory rankInput) internal pure returns (uint8[] memory winners_) {
        uint256 count;
        for (uint256 i = 0; i < rankInput.length; i++) if (rankInput[i] == 1) count++;
        winners_ = new uint8[](count);
        uint256 k;
        for (uint256 i = 0; i < rankInput.length; i++) if (rankInput[i] == 1) winners_[k++] = uint8(i);
    }

    function splitPot(uint256 pot, uint256 winnerCount) internal pure returns (uint64 winnerPayout, uint64 remainder) {
        require(winnerCount > 0, "no winners");
        unchecked {
            uint256 share = pot / winnerCount;
            uint256 rem = pot % winnerCount;
            require(share <= type(uint64).max, "payout overflow");
            winnerPayout = uint64(share);
            remainder = uint64(rem);
        }
    }
}
