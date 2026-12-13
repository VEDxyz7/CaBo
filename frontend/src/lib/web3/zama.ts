import { getAddress } from "ethers";
import type { Eip1193Provider } from "ethers";
import type { Handle } from "./contracts";
import type { DecryptionContext, FheClientPort, PublicDisclosure } from "./fhe";
import { assertSepoliaChainId, SEPOLIA_CHAIN_ID, type ConnectedWallet } from "./wallet";

export type ClearValue = bigint | boolean | string;

export interface RelayerPublicDecryptResult {
  readonly clearValues: Readonly<Record<string, ClearValue>>;
  readonly abiEncodedClearValues: Handle;
  readonly decryptionProof: Handle;
}

export interface RelayerEip712TypedData {
  readonly domain: Record<string, unknown>;
  readonly types: {
    readonly UserDecryptRequestVerification: Array<{ name: string; type: string }>;
  };
  readonly message: Record<string, unknown>;
}

export interface RelayerInstance {
  publicDecrypt(handles: readonly string[]): Promise<RelayerPublicDecryptResult>;
  generateKeypair(): { readonly publicKey: string; readonly privateKey: string };
  createEIP712(
    publicKey: string,
    contractAddresses: readonly string[],
    startTimestamp: number,
    durationDays: number,
  ): RelayerEip712TypedData;
  userDecrypt(
    handles: ReadonlyArray<{ readonly handle: string; readonly contractAddress: string }>,
    privateKey: string,
    publicKey: string,
    signature: string,
    contractAddresses: readonly string[],
    userAddress: string,
    startTimestamp: number,
    durationDays: number,
  ): Promise<Readonly<Record<string, ClearValue>>>;
}

export interface RelayerSdkInitOptions {
  readonly tfheParams?: string | URL;
  readonly kmsParams?: string | URL;
  readonly thread?: number;
}

export interface RelayerSdkWebModule {
  initSDK?: (options?: RelayerSdkInitOptions) => Promise<boolean | void>;
  createInstance(config: Record<string, unknown>): Promise<RelayerInstance>;
  SepoliaConfig: Record<string, unknown>;
}

export interface ZamaClientOptions {
  readonly wallet: ConnectedWallet;
  readonly sdk?: RelayerSdkWebModule;
  readonly network?: Eip1193Provider | string;
  readonly durationDays?: number;
  readonly onPrivateProgress?: (stage: "wallet" | "decrypting") => void;
  readonly wasmUrls?: {
    readonly tfheParams?: string | URL;
    readonly kmsParams?: string | URL;
  };
}

export interface ZamaFheClient extends FheClientPort {
  initialize?(): Promise<void>;
  publicDecryptWithClear(handles: readonly Handle[]): Promise<RelayerPublicDecryptResult>;
  userDecryptHandles(contractAddress: string, handles: readonly Handle[]): Promise<ReadonlyMap<Handle, bigint>>;
}

async function resolveBrowserRelayerSdk(injected?: RelayerSdkWebModule): Promise<RelayerSdkWebModule> {
  if (injected) return injected;
  const globalSdk = (globalThis as { relayerSDK?: RelayerSdkWebModule }).relayerSDK;
  if (globalSdk && typeof globalSdk.createInstance === "function" && globalSdk.SepoliaConfig) {
    return globalSdk;
  }
  if (typeof window !== "undefined") {
    const mod = await import("@zama-fhe/relayer-sdk/web");
    return mod as unknown as RelayerSdkWebModule;
  }
  throw new Error(
    "Zama relayer-sdk web module is unavailable; load @zama-fhe/relayer-sdk/web or inject sdk",
  );
}

export function createZamaFheClient(options: ZamaClientOptions): ZamaFheClient {
  const { wallet } = options;
  const durationDays = options.durationDays ?? 1;
  if (!Number.isSafeInteger(durationDays) || durationDays < 1 || durationDays > 30) {
    throw new RangeError("User decrypt EIP-712 durationDays must be between 1 and 30");
  }

  let sdkInitialized = false;
  let instancePromise: Promise<RelayerInstance> | null = null;

  const getInstance = async (): Promise<RelayerInstance> => {
    assertSepoliaChainId((await wallet.provider.getNetwork()).chainId);
    if (!instancePromise) {
      instancePromise = (async () => {
        const sdk = await resolveBrowserRelayerSdk(options.sdk);
        if (!sdkInitialized && typeof sdk.initSDK === "function") {
          const initOptions =
            options.wasmUrls ??
            (typeof window !== "undefined" && !options.sdk
              ? { tfheParams: "/tfhe_bg.wasm", kmsParams: "/kms_lib_bg.wasm" }
              : undefined);
          await (initOptions ? sdk.initSDK(initOptions) : sdk.initSDK());
          sdkInitialized = true;
        }
        return sdk.createInstance({
          ...sdk.SepoliaConfig,
          network: options.network ?? wallet.eip1193Provider,
          chainId: Number(SEPOLIA_CHAIN_ID),
        });
      })().catch((error: unknown) => {
        instancePromise = null;
        throw error;
      });
    }
    return instancePromise;
  };

  const publicDecryptWithClear = async (handles: readonly Handle[]): Promise<RelayerPublicDecryptResult> => {
    if (!handles.length) {
      throw new Error("A public decryption request needs at least one handle");
    }
    const instance = await getInstance();
    return instance.publicDecrypt([...handles]);
  };

  const publicDecrypt = async (handles: readonly Handle[]): Promise<PublicDisclosure> => {
    const result = await publicDecryptWithClear(handles);
    return {
      abiEncodedClearValues: result.abiEncodedClearValues,
      decryptionProof: result.decryptionProof,
    };
  };

  const userDecryptHandles = async (
    contractAddressValue: string,
    handles: readonly Handle[],
  ): Promise<ReadonlyMap<Handle, bigint>> => {
    if (!handles.length) {
      throw new Error("A private decryption request needs at least one handle");
    }
    const contractAddress = getAddress(contractAddressValue);
    const signerAddress = getAddress(await wallet.signer.getAddress());
    if (signerAddress !== getAddress(wallet.address)) {
      throw new Error("Connected signer does not match the selected wallet account");
    }

    const instance = await getInstance();
    const { publicKey, privateKey } = instance.generateKeypair();
    const startTimestamp = Math.floor(Date.now() / 1000);
    const contractAddresses = [contractAddress];
    const eip712 = instance.createEIP712(publicKey, contractAddresses, startTimestamp, durationDays);
    options.onPrivateProgress?.("wallet");
    const signature = await wallet.signer.signTypedData(
      eip712.domain,
      { UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification },
      eip712.message,
    );

    const pairs = handles.map((handle) => ({ handle, contractAddress }));
    options.onPrivateProgress?.("decrypting");
    const results = await instance.userDecrypt(
      pairs,
      privateKey,
      publicKey,
      signature.replace(/^0x/, ""),
      contractAddresses,
      signerAddress,
      startTimestamp,
      durationDays,
    );

    const mapped = new Map<Handle, bigint>();
    for (const handle of handles) {
      const raw = results[handle];
      if (raw === undefined) {
        throw new Error("Private decryption returned an incomplete result");
      }
      mapped.set(handle, typeof raw === "boolean" ? (raw ? 1n : 0n) : BigInt(raw));
    }
    return mapped;
  };

  const privateDecrypt = async (
    context: DecryptionContext,
    handles: readonly Handle[],
  ): Promise<ReadonlyMap<Handle, bigint>> => {
    assertSepoliaChainId(context.chainId);
    if (getAddress(context.viewer) !== getAddress(wallet.address)) {
      throw new Error("Decryption context viewer does not match the connected wallet");
    }
    return userDecryptHandles(context.contract, handles);
  };

  return {
    initialize: async () => { await getInstance(); },
    publicDecrypt,
    publicDecryptWithClear,
    privateDecrypt,
    userDecryptHandles,
  };
}
