import { artifacts, ethers } from "hardhat";
import type { Provider } from "ethers";
import {
  FIXED_REGISTRY_ADDRESS,
  FIXED_TOKEN_ADDRESS,
  FIXED_UNDERLYING_ADDRESS,
  isLocalMode,
  requireRpcUrl,
  safeError,
} from "./sepolia-common";

type AddressSource = "env" | "default";

function effectiveAddress(envName: string, defaultValue: string): { address: string; source: AddressSource } {
  const configured = process.env[envName]?.trim();
  const value = configured || defaultValue;
  if (!/^0x[0-9a-fA-F]{40}$/.test(value) || !ethers.isAddress(value)) {
    throw new Error(`${envName} must be a valid 20-byte EVM address`);
  }
  return { address: ethers.getAddress(value), source: configured ? "env" : "default" };
}

async function main(): Promise<void> {
  const local = isLocalMode();
  let chainId: bigint;
  const tokenConfig = {
    cUSDTMock: effectiveAddress("CUSDT_MOCK_ADDRESS", FIXED_TOKEN_ADDRESS),
    underlying: effectiveAddress("CUSDT_UNDERLYING_ADDRESS", FIXED_UNDERLYING_ADDRESS),
    registry: effectiveAddress("CUSDT_WRAPPER_REGISTRY_ADDRESS", FIXED_REGISTRY_ADDRESS),
  };
  let provider: Provider;

  if (local) {
    chainId = (await ethers.provider.getNetwork()).chainId;
    provider = ethers.provider;
  } else {
    const rpcUrl = requireRpcUrl();
    provider = new ethers.JsonRpcProvider(rpcUrl);
    chainId = (await provider.getNetwork()).chainId;
  }

  if (chainId !== (local ? 31337n : 11155111n)) {
    throw new Error(`Unexpected chain ID ${chainId}`);
  }

  const signers = local ? await ethers.getSigners() : [];
  const deployer = local
    ? await signers[0].getAddress()
    : process.env.PRIVATE_KEY?.trim()
      ? new ethers.Wallet(process.env.PRIVATE_KEY.trim()).address
      : null;
  if (!deployer) throw new Error("Deployer wallet is required to check its ETH balance");
  const deployerBalance = await provider.getBalance(deployer);
  const minimumBalance = ethers.parseEther("0.05");
  if (deployerBalance < minimumBalance) {
    throw new Error(`Deployer ${deployer} has less than 0.05 ETH`);
  }

  const resolvedTokenConfig = {
    cUSDTMock: tokenConfig.cUSDTMock.address,
    underlying: tokenConfig.underlying.address,
    registry: tokenConfig.registry.address,
  };

  let tokenCheck: unknown = { status: "skipped-local" };
  let registryLookup: unknown = {
    status: "skipped-local",
    registered: null,
    wrapperAddress: null,
    isConfidentialTokenValid: null,
  };
  if (!local) {
    const addresses = [
      resolvedTokenConfig.cUSDTMock,
      resolvedTokenConfig.underlying,
      resolvedTokenConfig.registry,
    ];
    const code = await Promise.all(addresses.map((address) => provider.getCode(address)));
    if (code.some((value) => value === "0x")) {
      throw new Error("One or more configured token addresses has no contract code");
    }
    const token = new ethers.Contract(resolvedTokenConfig.cUSDTMock, [
      "function symbol() view returns (string)",
      "function decimals() view returns (uint8)",
      "function rate() view returns (uint256)",
      "function underlying() view returns (address)",
      "function supportsInterface(bytes4) view returns (bool)",
    ], provider);
    const registry = new ethers.Contract(resolvedTokenConfig.registry, [
      "function getConfidentialTokenAddress(address) view returns (bool,address)",
      "function isConfidentialTokenValid(address) view returns (bool)",
    ], provider);
    const [symbol, decimals, rate, reportedUnderlying, supports] = await Promise.all([
      token.symbol(), token.decimals(), token.rate(), token.underlying(),
      token.supportsInterface("0x4958f2a4"),
    ]);
    const [registered, registeredAddress] = await registry.getConfidentialTokenAddress(resolvedTokenConfig.underlying);
    const valid = await registry.isConfidentialTokenValid(resolvedTokenConfig.cUSDTMock);
    registryLookup = {
      registered: Boolean(registered),
      wrapperAddress: ethers.getAddress(registeredAddress),
      isConfidentialTokenValid: Boolean(valid),
    };
    if (symbol !== "cUSDTMock" ||
        ethers.getAddress(reportedUnderlying) !== resolvedTokenConfig.underlying ||
        !supports || !registered ||
        ethers.getAddress(registeredAddress) !== resolvedTokenConfig.cUSDTMock || !valid) {
      throw new Error("Configured cUSDTMock pair/registry validation failed");
    }
    tokenCheck = { symbol, decimals: Number(decimals), rate: rate.toString(), supportsERC7984: supports };
  }

  const samplerArtifact = await artifacts.readArtifact("CardSampler");
  const caboArtifact = await artifacts.readArtifact("CaboGame");
  console.log(JSON.stringify({
    chainId: Number(chainId),
    deployerAddress: deployer,
    deployerEthBalance: ethers.formatEther(deployerBalance),
    tokenConfig: {
      cUSDTMock: `${resolvedTokenConfig.cUSDTMock} (${tokenConfig.cUSDTMock.source})`,
      underlying: `${resolvedTokenConfig.underlying} (${tokenConfig.underlying.source})`,
      registry: `${resolvedTokenConfig.registry} (${tokenConfig.registry.source})`,
    },
    tokenCheck,
    registryLookup,
    localDryRun: {
      CardSampler: {
        creationBytes: (samplerArtifact.bytecode.length - 2) / 2,
        deployedBytes: (samplerArtifact.deployedBytecode.length - 2) / 2,
      },
      CaboGame: {
        creationBytes: (caboArtifact.bytecode.length - 2) / 2,
        deployedBytes: (caboArtifact.deployedBytecode.length - 2) / 2,
      },
    },
  }, null, 2));
}

main().catch((error: unknown) => {
  console.error(safeError(error));
  process.exitCode = 1;
});
