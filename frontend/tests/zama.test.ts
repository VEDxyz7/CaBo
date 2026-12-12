import { describe, expect, it, vi } from "vitest";
import { createDecryptionGateway, type DecryptionContext } from "@/lib/web3/fhe";
import { createZamaFheClient, type RelayerSdkWebModule } from "@/lib/web3/zama";
import type { ConnectedWallet } from "@/lib/web3/wallet";

const CONTRACT = "0xcD3e964f3168f1BD3018FC44323Df1A4F1b703Ae";
const VIEWER = "0xE1321c60812850A77d8a72858a8777C20076E5EB";
const HANDLE_A = ("0x" + "11".repeat(32)) as `0x${string}`;
const HANDLE_B = ("0x" + "22".repeat(32)) as `0x${string}`;

function makeWalletAndSdk() {
  const publicDecryptMock = vi.fn(async (handles: readonly string[]) => ({
    clearValues: { [handles[0]]: true },
    abiEncodedClearValues: ("0x" + "00".repeat(31) + "01") as `0x${string}`,
    decryptionProof: ("0x" + "aa".repeat(64)) as `0x${string}`,
  }));

  const userDecryptMock = vi.fn(async () => ({
    [HANDLE_A]: 12n,
    [HANDLE_B]: 38n,
  }));

  const sdk: RelayerSdkWebModule = {
    initSDK: vi.fn(async () => true),
    SepoliaConfig: { relayerUrl: "https://relayer.testnet.zama.org", gatewayChainId: 10901 },
    createInstance: vi.fn(async () => ({
      publicDecrypt: publicDecryptMock,
      generateKeypair: () => ({ publicKey: "pub_hex", privateKey: "priv_hex" }),
      createEIP712: (_pk: string, addresses: readonly string[], start: number, days: number) => ({
        domain: { name: "Decryption", chainId: 11155111 },
        types: { UserDecryptRequestVerification: [{ name: "publicKey", type: "bytes" }] },
        message: { addresses, start, days },
      }),
      userDecrypt: userDecryptMock,
    })),
  };

  const wallet = {
    info: { uuid: "u", name: "Mock", icon: "", rdns: "mock" },
    address: VIEWER,
    provider: { getNetwork: vi.fn(async () => ({ chainId: 11_155_111n })) },
    signer: {
      getAddress: vi.fn(async () => VIEWER),
      signTypedData: vi.fn(async () => "0xdeadbeef"),
    },
    eip1193Provider: { request: vi.fn() },
  } as unknown as ConnectedWallet;

  return { wallet, sdk, publicDecryptMock, userDecryptMock };
}

describe("zama relayer-sdk web client", () => {
  it("initializes SDK once and performs publicDecrypt with proof and clearValues", async () => {
    const { wallet, sdk } = makeWalletAndSdk();
    const client = createZamaFheClient({ wallet, sdk });
    const full = await client.publicDecryptWithClear([HANDLE_A]);
    expect(full.clearValues[HANDLE_A]).toBe(true);
    expect(full.abiEncodedClearValues).toMatch(/^0x/);
    expect(full.decryptionProof).toMatch(/^0x/);

    const portResult = await createDecryptionGateway(client).publicDisclosure([HANDLE_A]);
    expect(portResult.abiEncodedClearValues).toBe(full.abiEncodedClearValues);
    expect(sdk.initSDK).toHaveBeenCalledTimes(1);
    expect(sdk.createInstance).toHaveBeenCalledTimes(1);
  });

  it("performs EIP-712 signed userDecrypt for permitted handles", async () => {
    const { wallet, sdk, userDecryptMock } = makeWalletAndSdk();
    const client = createZamaFheClient({ wallet, sdk });
    const gateway = createDecryptionGateway(client);
    const context: DecryptionContext = {
      chainId: 11155111,
      contract: CONTRACT,
      gameId: 1n,
      viewer: VIEWER,
      requestId: 1n,
    };
    const result = await gateway.privateView({
      context,
      handles: [HANDLE_A, HANDLE_B],
      permittedHandles: new Set([HANDLE_A, HANDLE_B]),
    });
    expect(result.get(HANDLE_A)).toBe(12n);
    expect(result.get(HANDLE_B)).toBe(38n);
    expect(userDecryptMock).toHaveBeenCalledWith(
      [
        { handle: HANDLE_A, contractAddress: CONTRACT },
        { handle: HANDLE_B, contractAddress: CONTRACT },
      ],
      "priv_hex",
      "pub_hex",
      "deadbeef",
      [CONTRACT],
      VIEWER,
      expect.any(Number),
      1,
    );
  });

  it("rejects mismatched viewer or non-Sepolia network", async () => {
    const { wallet, sdk } = makeWalletAndSdk();
    const client = createZamaFheClient({ wallet, sdk });
    await expect(
      client.privateDecrypt(
        {
          chainId: 11155111,
          contract: CONTRACT,
          gameId: 1n,
          viewer: "0x630f2D0a9BdbBCEDf42E228BcCcfa047aCCaFE85",
          requestId: 1n,
        },
        [HANDLE_A],
      ),
    ).rejects.toThrow("does not match");
  });
});
