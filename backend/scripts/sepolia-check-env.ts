import { ethers } from "hardhat";
import { JsonRpcProvider, Wallet } from "ethers";
import {
  FIXED_REGISTRY_ADDRESS,
  FIXED_TOKEN_ADDRESS,
  FIXED_UNDERLYING_ADDRESS,
  isLocalMode,
  requireRpcUrl,
  safeError,
} from "./sepolia-common";

async function main(): Promise<void> {
  const local = isLocalMode();
  console.log(`SEPOLIA_RPC_URL=${local ? "LOCAL MODE" : process.env.SEPOLIA_RPC_URL?.trim() ? "SET" : "MISSING"}`);

  const tokenAddresses = [
    ["CUSDT_MOCK_ADDRESS", "CUSDT_MOCK_ADDRESS", FIXED_TOKEN_ADDRESS],
    ["CUSDT_UNDERLYING_ADDRESS", "CUSDT_UNDERLYING_ADDRESS", FIXED_UNDERLYING_ADDRESS],
    ["CUSDT_WRAPPER_REGISTRY_ADDRESS", "CUSDT_WRAPPER_REGISTRY_ADDRESS", FIXED_REGISTRY_ADDRESS],
  ] as const;
  for (const [label, envName, defaultAddress] of tokenAddresses) {
    const configured = process.env[envName]?.trim();
    const address = configured || defaultAddress;
    console.log(`${label}=${ethers.getAddress(address)} (${configured ? "env" : "default"})`);
  }

  const walletRows: { addressLabel: string; balanceLabel: string; address: string | null }[] = [];
  if (local) {
    const signers = await ethers.getSigners();
    for (const [index, addressLabel, balanceLabel] of [
      [0, "DEPLOYER_ADDRESS", "DEPLOYER_ETH_BALANCE"],
      [1, "PLAYER1_ADDRESS", "PLAYER1_ETH_BALANCE"],
      [2, "PLAYER2_ADDRESS", "PLAYER2_ETH_BALANCE"],
    ] as const) {
      walletRows.push({
        addressLabel,
        balanceLabel,
        address: signers[index] ? await signers[index].getAddress() : null,
      });
    }
  } else {
    const keyRows = [
      ["PRIVATE_KEY", "DEPLOYER_ADDRESS", "DEPLOYER_ETH_BALANCE"],
      ["PLAYER1_PRIVATE_KEY", "PLAYER1_ADDRESS", "PLAYER1_ETH_BALANCE"],
      ["PLAYER2_PRIVATE_KEY", "PLAYER2_ADDRESS", "PLAYER2_ETH_BALANCE"],
    ] as const;
    for (const [keyName, addressLabel, balanceLabel] of keyRows) {
      const key = process.env[keyName]?.trim();
      let address: string | null = null;
      if (key) {
        try {
          address = new Wallet(key).address;
        } catch {
          console.log(`${addressLabel}=INVALID`);
        }
      }
      walletRows.push({ addressLabel, balanceLabel, address });
    }
  }

  let provider: JsonRpcProvider | typeof ethers.provider | null = null;
  if (local) {
    provider = ethers.provider;
  } else if (process.env.SEPOLIA_RPC_URL?.trim()) {
    try {
      provider = new JsonRpcProvider(requireRpcUrl());
    } catch {
      provider = null;
    }
  }

  for (const row of walletRows) {
    const address = row.address;
    let balance = address ? "UNAVAILABLE" : "MISSING";
    if (provider && address) {
      try {
        balance = ethers.formatEther(await provider.getBalance(address));
      } catch (error) {
        balance = `ERROR:${safeError(error).slice(0, 120)}`;
      }
    }
    if (address) console.log(`${row.addressLabel}=${address}`);
    else console.log(`${row.addressLabel}=MISSING`);
    console.log(`${row.balanceLabel}=${balance}`);
  }
}

main().catch((error: unknown) => {
  console.error(safeError(error));
  process.exitCode = 1;
});
