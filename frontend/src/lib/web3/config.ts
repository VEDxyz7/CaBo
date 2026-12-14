import { getAddress } from "ethers";
import deployment from "../../../../backend/deployments/sepolia.json";

export const SEPOLIA_DEPLOYMENT = deployment;
export const LIVE_BLOCKERS = [
  { id: "H1", title: "Mock-token funding required", detail: "The configured Sepolia demo requires confirmed valueless mock-cUSDT seat funding; it does not support zero-entry games." },
  { id: "H2", title: "Disclosure cancellation can expose cards", detail: "A cancelled public disclosure can leave an occupied card publicly decryptable. No recovery transaction is offered here." },
  { id: "H3", title: "Repeated void reports can stall play", detail: "The backend permits repeated pauses through void-report requests. This app does not expose those calls." },
  { id: "H4", title: "Hand capacity needs resolution", detail: "The current uint8 slot boundary can prevent assigning penalties to large hands." },
] as const;
export interface LiveConfig { gameAddress: string | null; rpcUrl: string | null; deploymentVerified: false; writesEnabled: false }
export function readLiveConfig(env: Record<string, string | undefined>): LiveConfig {
  const value = env.NEXT_PUBLIC_GAME_ADDRESS?.trim() || deployment.gameAddress;
  let gameAddress: string | null = null;
  if (value) {
    if (!/^0x[\da-fA-F]{40}$/.test(value) || /^0x0{40}$/i.test(value)) throw new Error("Game address must be a nonzero 20-byte address.");
    gameAddress = getAddress(value);
  }
  const rpcUrl = env.NEXT_PUBLIC_SEPOLIA_RPC_URL?.trim() || null;
  if (rpcUrl && !/^https?:\/\//.test(rpcUrl)) throw new Error("The read-only RPC URL must use HTTP or HTTPS.");
  if (deployment.chainId !== 11155111) throw new Error("Deployment configuration must target Sepolia.");
  if (gameAddress !== getAddress(deployment.gameAddress)) throw new Error("Game address must match backend/deployments/sepolia.json.");
  return { gameAddress, rpcUrl, deploymentVerified: false, writesEnabled: false };
}
export function assertLiveWritesAllowed(capability?: { enabled: boolean }): void {
  if (capability?.enabled) return;
  throw new Error("Live writes require verified Sepolia deployment and mock-token compatibility. Preview never sends transactions.");
}
