import { Contract, getAddress, keccak256, type Provider } from "ethers";
import policy from "./multiplayer-policy.json";
import { readLiveConfig, SEPOLIA_DEPLOYMENT } from "./config";
import { gameAbi } from "./contracts";
import { verifyTokenConfiguration, type TokenConfiguration } from "./token";
import { assertSepoliaChainId } from "./wallet";
export interface MultiplayerPolicy {
  nonWagering: boolean; reviewedRuntimeCodeHash: string | null; mode?: string;
  underlyingAddress?: string; registryAddress?: string;
  wrapperRuntimeCodeHash?: string; underlyingRuntimeCodeHash?: string; registryRuntimeCodeHash?: string;
  demoStakeBaseUnits?: string;
}
export interface MultiplayerCapability { enabled: boolean; reason: string; blockNumber: number; mode?: "mock-token" | "non-wagering"; stakeBaseUnits?: bigint }
export function demoTokenConfiguration(review: MultiplayerPolicy = policy): TokenConfiguration {
  if (!review.underlyingAddress || !review.registryAddress) throw new Error("Mock-token configuration is incomplete.");
  return { wrapperAddress: getAddress(SEPOLIA_DEPLOYMENT.tokenAddress), underlyingAddress: getAddress(review.underlyingAddress), registryAddress: getAddress(review.registryAddress) };
}
/** Chain, deployment, token association, mock identities, registry and runtime checks precede writes.
 * This mode is only the user's valueless Sepolia simulation; there is no mainnet switch. */
export async function verifyMultiplayerDeployment(provider: Provider, review: MultiplayerPolicy = policy): Promise<MultiplayerCapability> {
  assertSepoliaChainId((await provider.getNetwork()).chainId);
  const address = readLiveConfig({}).gameAddress!;
  const block = await provider.getBlock("latest");
  if (!block) throw new Error("Sepolia block unavailable.");
  const code = await provider.getCode(address, block.number);
  if (code === "0x") throw new Error("Configured deployment has no contract code.");
  const contract = new Contract(address, gameAbi, provider);
  const minimum = BigInt(await contract.minStake({ blockTag: block.number }));
  const matchesGame = review.reviewedRuntimeCodeHash?.toLowerCase() === keccak256(code).toLowerCase();
  if (review.mode === "mock-token") {
    const config = demoTokenConfiguration(review);
    const [maximum, tokenAddress, token, wrapperCode, underlyingCode, registryCode] = await Promise.all([
      contract.maxStake({ blockTag: block.number }), contract.token({ blockTag: block.number }), verifyTokenConfiguration(provider, config),
      provider.getCode(config.wrapperAddress, block.number), provider.getCode(config.underlyingAddress, block.number), provider.getCode(config.registryAddress, block.number),
    ]);
    const underlying = new Contract(config.underlyingAddress, ["function name() view returns(string)", "function symbol() view returns(string)"], provider);
    const [name, symbol] = await Promise.all([underlying.name({ blockTag: block.number }), underlying.symbol({ blockTag: block.number })]);
    const stake = BigInt(review.demoStakeBaseUnits ?? "0");
    const enabled = Boolean(matchesGame && getAddress(String(tokenAddress)) === config.wrapperAddress
      && token.decimals === 6 && token.underlyingDecimals === 6 && token.rate === 1n && name === "Tether USD (Mock)" && symbol === "USDTMock"
      && keccak256(wrapperCode) === review.wrapperRuntimeCodeHash && keccak256(underlyingCode) === review.underlyingRuntimeCodeHash && keccak256(registryCode) === review.registryRuntimeCodeHash
      && stake === minimum && stake > 0n && stake <= BigInt(maximum));
    return { enabled, blockNumber: block.number, mode: "mock-token", stakeBaseUnits: stake,
      reason: enabled ? "Sepolia mock-cUSDT simulation verified. Test tokens have no real-money value; Sepolia test ETH pays gas." : "Demo deployment or mock-token configuration changed. Live writes are disabled until the configured test contracts match." };
  }
  if (minimum !== 0n) return { enabled: false, blockNumber: block.number, reason: "This deployment requires funded seats. A zero-stake policy cannot enable it." };
  const enabled = review.nonWagering && matchesGame;
  return { enabled: Boolean(enabled), blockNumber: block.number, mode: "non-wagering", stakeBaseUnits: 0n, reason: enabled ? "Verified non-wagering Sepolia deployment. Sepolia ETH pays gas." : "Zero stake detected; the implementation still needs a matching runtime review." };
}
export async function requireMultiplayerDeployment(provider: Provider): Promise<void> {
  const capability = await verifyMultiplayerDeployment(provider);
  if (!capability.enabled) throw new Error(capability.reason);
}
