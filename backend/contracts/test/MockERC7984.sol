// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";

contract MockERC7984 is ZamaEthereumConfig, ERC7984 {
    ebool private lastBalanceIsZero;

    constructor() ERC7984("Test cUSDTMock", "tcUSDT", "") {}

    function mint(address recipient, uint64 amount) external {
        euint64 encryptedAmount = FHE.asEuint64(amount);
        FHE.allowThis(encryptedAmount);
        _mint(recipient, encryptedAmount);
    }

    function exposeBalanceIsZero(address account) external {
        lastBalanceIsZero = FHE.eq(confidentialBalanceOf(account), uint64(0));
        FHE.allowThis(lastBalanceIsZero);
        FHE.makePubliclyDecryptable(lastBalanceIsZero);
    }

    function getLastBalanceIsZero() external view returns (ebool) {
        return lastBalanceIsZero;
    }
}
