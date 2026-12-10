import { getAddress } from "ethers";
import {
  assertSepoliaChainId,
  DEFAULT_OPERATOR_APPROVAL_SECONDS,
  SEPOLIA_CHAIN_ID,
} from "./wallet";

export { assertSepoliaChainId, DEFAULT_OPERATOR_APPROVAL_SECONDS, SEPOLIA_CHAIN_ID };

export const TIMING_PRESETS = Object.freeze({
  standard: Object.freeze({
    initialPeek: 15,
    action: 40,
    normalSnap: 15,
    caboDecision: 5,
    transferSelection: 10,
    finalSnap: 60,
  }),
  relaxed: Object.freeze({
    initialPeek: 30,
    action: 60,
    normalSnap: 25,
    caboDecision: 10,
    transferSelection: 15,
    finalSnap: 60,
  }),
});

export interface CaboChainConfig {
  readonly chainId: typeof SEPOLIA_CHAIN_ID;
  readonly gameAddress: string | null;
  readonly tokenAddress: string | null;
  readonly underlyingAddress: string | null;
  readonly wrapperRegistryAddress: string | null;
  readonly operatorApprovalSeconds: typeof DEFAULT_OPERATOR_APPROVAL_SECONDS;
  readonly timingPresets: typeof TIMING_PRESETS;
  readonly gameStatus: "not-deployed" | "configured-unverified";
  readonly tokenStatus: "not-configured" | "candidate-unverified";
}

function optionalAddress(value: string | undefined, label: string): string | null {
  if (value === undefined || value.trim() === "") return null;
  if (!/^0x[0-9a-fA-F]{40}$/.test(value)) {
    throw new Error(`${label} must be a 20-byte EVM address`);
  }
  return getAddress(value);
}

export function readChainConfig(env: Record<string, string | undefined>): CaboChainConfig {
  const gameAddress = optionalAddress(env.GAME_ADDRESS, "GAME_ADDRESS");
  const tokenAddress = optionalAddress(env.CUSDT_MOCK_ADDRESS, "CUSDT_MOCK_ADDRESS");
  const underlyingAddress = optionalAddress(
    env.CUSDT_UNDERLYING_ADDRESS,
    "CUSDT_UNDERLYING_ADDRESS",
  );
  const wrapperRegistryAddress = optionalAddress(
    env.CUSDT_WRAPPER_REGISTRY_ADDRESS,
    "CUSDT_WRAPPER_REGISTRY_ADDRESS",
  );

  return {
    chainId: SEPOLIA_CHAIN_ID,
    gameAddress,
    tokenAddress,
    underlyingAddress,
    wrapperRegistryAddress,
    operatorApprovalSeconds: DEFAULT_OPERATOR_APPROVAL_SECONDS,
    timingPresets: TIMING_PRESETS,
    gameStatus: gameAddress === null ? "not-deployed" : "configured-unverified",
    tokenStatus:
      tokenAddress === null || underlyingAddress === null || wrapperRegistryAddress === null
        ? "not-configured"
        : "candidate-unverified",
  };
}
