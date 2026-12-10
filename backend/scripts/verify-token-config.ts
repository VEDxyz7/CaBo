import { ethers } from "hardhat";

async function main() {
  const chainId = (await ethers.provider.getNetwork()).chainId;
  if (chainId !== 11155111n) throw new Error("verification is Sepolia-only");

  const tokenAddress = getRequiredAddress("CUSDT_MOCK_ADDRESS");
  const underlyingAddress = getRequiredAddress("CUSDT_UNDERLYING_ADDRESS");
  const registryAddress = getRequiredAddress("CUSDT_WRAPPER_REGISTRY_ADDRESS");

  await requireContractCode(tokenAddress, "cUSDTMock");
  await requireContractCode(underlyingAddress, "underlying token");
  await requireContractCode(registryAddress, "wrapper registry");

  const token = new ethers.Contract(
    tokenAddress,
    [
      "function name() view returns (string)",
      "function symbol() view returns (string)",
      "function decimals() view returns (uint8)",
      "function rate() view returns (uint256)",
      "function underlying() view returns (address)",
      "function supportsInterface(bytes4) view returns (bool)",
    ],
    ethers.provider,
  );
  const [name, symbol, decimals] = await Promise.all([
    token.name(),
    token.symbol(),
    token.decimals(),
  ]);
  const [rate, tokenUnderlying, supportsERC7984] = await Promise.all([
    token.rate(),
    token.underlying(),
    token.supportsInterface("0x4958f2a4"),
  ]);

  if (symbol !== "cUSDTMock") {
    throw new Error(`Unexpected cUSDTMock symbol: ${symbol}`);
  }
  if (ethers.getAddress(tokenUnderlying) !== underlyingAddress) {
    throw new Error("cUSDTMock underlying does not match CUSDT_UNDERLYING_ADDRESS");
  }
  if (!supportsERC7984) {
    throw new Error("Configured token does not report ERC-7984 support");
  }

  const registry = new ethers.Contract(
    registryAddress,
    [
      "function getConfidentialTokenAddress(address) view returns (bool,address)",
      "function isConfidentialTokenValid(address) view returns (bool)",
    ],
    ethers.provider,
  );
  const [registered, valid] = await Promise.all([
    registry.getConfidentialTokenAddress(underlyingAddress),
    registry.isConfidentialTokenValid(tokenAddress),
  ]);
  if (!registered[0] || ethers.getAddress(registered[1]) !== tokenAddress || !valid) {
    throw new Error("Wrapper registry does not confirm the configured cUSDTMock");
  }

  console.log({
    chainId: Number(chainId),
    tokenAddress,
    name,
    symbol,
    decimals,
    rate: rate.toString(),
    underlyingAddress,
    registryAddress,
    supportsERC7984,
  });
}

function getRequiredAddress(name: string): string {
  const value = process.env[name];
  if (value === undefined) throw new Error(`${name} is required`);
  if (!/^0x[0-9a-fA-F]{40}$/.test(value)) {
    throw new Error(`${name} must be a 20-byte EVM address`);
  }
  return ethers.getAddress(value);
}

async function requireContractCode(address: string, label: string): Promise<void> {
  const code = await ethers.provider.getCode(address);
  if (code === "0x") throw new Error(`No contract code at the configured ${label} address`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
