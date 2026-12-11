import { BrowserProvider, getAddress } from "ethers";
import type { Eip1193Provider, Eip6963ProviderInfo, JsonRpcSigner } from "ethers";

export const SEPOLIA_CHAIN_ID = 11_155_111n;
export const SEPOLIA_CHAIN_ID_HEX = "0xaa36a7";
// Adapted from backend/frontend/src/lib/web3/wallet.ts. No token/operator flow is imported.

export interface EventedEip1193Provider extends Eip1193Provider {
  on?: (event: string, listener: (...args: unknown[]) => void) => unknown;
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => unknown;
}

export interface DiscoveredWallet {
  readonly info: Eip6963ProviderInfo;
  readonly provider: EventedEip1193Provider;
}

export interface ConnectedWallet {
  readonly info: Eip6963ProviderInfo;
  readonly address: string;
  readonly provider: BrowserProvider;
  readonly signer: JsonRpcSigner;
  readonly eip1193Provider: EventedEip1193Provider;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isEip1193Provider(value: unknown): value is EventedEip1193Provider {
  return isRecord(value) && typeof value.request === "function";
}

function readAnnouncement(event: Event): DiscoveredWallet | null {
  if (!(event instanceof CustomEvent) || !isRecord(event.detail)) return null;

  const { info, provider } = event.detail;
  if (
    !isRecord(info) ||
    typeof info.uuid !== "string" ||
    typeof info.name !== "string" ||
    typeof info.icon !== "string" ||
    typeof info.rdns !== "string" ||
    !isEip1193Provider(provider)
  ) {
    return null;
  }

  return {
    info: {
      uuid: info.uuid,
      name: info.name,
      icon: info.icon,
      rdns: info.rdns,
    },
    provider,
  };
}

export function assertSepoliaChainId(value: string | number | bigint): void {
  let chainId: bigint;
  if (typeof value === "bigint") {
    chainId = value;
  } else if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) throw new TypeError("Chain ID must be a safe integer");
    chainId = BigInt(value);
  } else {
    chainId = BigInt(value);
  }

  if (chainId !== SEPOLIA_CHAIN_ID) {
    throw new Error(`Unsupported chain ${chainId}; CABO is Sepolia-only`);
  }
}

export async function discoverWallets(timeoutMs = 300): Promise<DiscoveredWallet[]> {
  if (typeof window === "undefined") {
    throw new Error("Wallet discovery is available only in a browser");
  }
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1) {
    throw new RangeError("Wallet discovery timeout must be a positive integer");
  }

  const wallets = new Map<string, DiscoveredWallet>();
  const onAnnouncement = (event: Event): void => {
    const wallet = readAnnouncement(event);
    if (wallet !== null) wallets.set(wallet.info.uuid, wallet);
  };

  window.addEventListener("eip6963:announceProvider", onAnnouncement);
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  await new Promise<void>((resolve) => window.setTimeout(resolve, timeoutMs));
  window.removeEventListener("eip6963:announceProvider", onAnnouncement);

  return [...wallets.values()];
}

export async function connectWallet(wallet: DiscoveredWallet): Promise<ConnectedWallet> {
  const accounts: unknown = await wallet.provider.request({ method: "eth_requestAccounts" });
  if (!Array.isArray(accounts) || typeof accounts[0] !== "string") {
    throw new Error("The selected wallet did not return an account");
  }
  return createConnectedWallet(wallet, accounts[0]);
}

export async function createConnectedWallet(
  wallet: DiscoveredWallet,
  account: string,
): Promise<ConnectedWallet> {
  const chainId: unknown = await wallet.provider.request({ method: "eth_chainId" });
  if (typeof chainId !== "string") {
    throw new Error("The selected wallet returned an invalid chain ID");
  }
  assertSepoliaChainId(chainId);

  const address = getAddress(account);
  const provider = new BrowserProvider(wallet.provider, "any");
  const signer = await provider.getSigner(address);
  return {
    info: wallet.info,
    address,
    provider,
    signer,
    eip1193Provider: wallet.provider,
  };
}

export async function requestSepoliaNetwork(wallet: DiscoveredWallet): Promise<void> {
  await wallet.provider.request({
    method: "wallet_switchEthereumChain",
    params: [{ chainId: SEPOLIA_CHAIN_ID_HEX }],
  });
  const chainId: unknown = await wallet.provider.request({ method: "eth_chainId" });
  if (typeof chainId !== "string") {
    throw new Error("The selected wallet returned an invalid chain ID after switching");
  }
  assertSepoliaChainId(chainId);
}
