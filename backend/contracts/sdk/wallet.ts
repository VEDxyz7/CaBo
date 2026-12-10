import { BrowserProvider, getAddress } from "ethers";
import type { Eip1193Provider, Eip6963ProviderInfo, JsonRpcSigner } from "ethers";
import { assertSepoliaChainId, SEPOLIA_CHAIN_ID_HEX } from "./chain-config";

export interface DiscoveredWallet {
  readonly info: Eip6963ProviderInfo;
  readonly provider: Eip1193Provider;
}

export interface ConnectedWallet {
  readonly address: string;
  readonly provider: BrowserProvider;
  readonly signer: JsonRpcSigner;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isEip1193Provider(value: unknown): value is Eip1193Provider {
  return isRecord(value) && typeof value.request === "function";
}

function readAnnouncement(event: Event): DiscoveredWallet | null {
  if (!(event instanceof CustomEvent) || !isRecord(event.detail)) {
    return null;
  }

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
    if (wallet !== null) {
      wallets.set(wallet.info.uuid, wallet);
    }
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

  const chainId: unknown = await wallet.provider.request({ method: "eth_chainId" });
  if (typeof chainId !== "string") {
    throw new Error("The selected wallet returned an invalid chain ID");
  }
  assertSepoliaChainId(chainId);

  const address = getAddress(accounts[0]);
  const provider = new BrowserProvider(wallet.provider, "any");
  const signer = await provider.getSigner(address);

  return { address, provider, signer };
}

export async function requestSepoliaNetwork(wallet: DiscoveredWallet): Promise<void> {
  await wallet.provider.request({
    method: "wallet_switchEthereumChain",
    params: [{ chainId: SEPOLIA_CHAIN_ID_HEX }],
  });
}
