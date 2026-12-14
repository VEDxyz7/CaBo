import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { SEPOLIA_DEPLOYMENT, assertLiveWritesAllowed, readLiveConfig } from "@/lib/web3/config";
import { assertSepoliaChainId, discoverWallets } from "@/lib/web3/wallet";
import { gameAbi, gameInterface, encodeGameplayOperation } from "@/lib/web3/contracts";
import { createDecryptionGateway, privateContextKey, type DecryptionContext, type FheClientPort } from "@/lib/web3/fhe";
import { trackTransaction, type TransactionState } from "@/lib/web3/lifecycle";
import type { TransactionResponse } from "ethers";
describe("live integration boundary", () => {
  it("loads the deployment configuration and never enables live writes", () => {
    expect(readLiveConfig({})).toEqual({ gameAddress: SEPOLIA_DEPLOYMENT.gameAddress, rpcUrl: null, deploymentVerified: false, writesEnabled: false });
    expect(() => assertLiveWritesAllowed()).toThrow("verified Sepolia deployment");
    expect(() => readLiveConfig({ NEXT_PUBLIC_GAME_ADDRESS: "0x1234" })).toThrow();
    expect(() => readLiveConfig({ NEXT_PUBLIC_GAME_ADDRESS: "0x0000000000000000000000000000000000000000" })).toThrow();
  });
  it("uses the exact inspected backend ABI rather than conceptual names", () => {
    const source = JSON.parse(readFileSync(resolve(process.cwd(), "../backend/contracts/sdk/abi/cabo-game.json"), "utf8")) as { abi: unknown };
    expect(gameAbi).toEqual(source.abi);
    expect(gameInterface.getFunction("snap")?.format()).toBe("snap(uint256,uint8,uint8,uint32,uint32)");
    expect(gameInterface.getFunction("snapOwnCard")).toBeNull();
    const encoded = encodeGameplayOperation({ name: "snap", args: [BigInt(1), 1, 0, 42, 7] });
    expect(gameInterface.decodeFunctionData("snap", encoded).map(String)).toEqual(["1", "1", "0", "42", "7"]);
  });
  it("accepts only Sepolia network IDs", () => {
    expect(() => assertSepoliaChainId("0xaa36a7")).not.toThrow();
    expect(() => assertSepoliaChainId(1)).toThrow("Sepolia-only");
    expect(() => assertSepoliaChainId(Number.MAX_SAFE_INTEGER + 1)).toThrow();
  });
  it("discovers explicitly announced wallets without requesting accounts", async () => {
    const request = vi.fn();
    const announce = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: { info: { uuid: "test-wallet", name: "Test wallet", icon: "", rdns: "test.wallet" }, provider: { request } } }));
    window.addEventListener("eip6963:requestProvider", announce);
    try { const found = await discoverWallets(1); expect(found[0].info.uuid).toBe("test-wallet"); expect(request).not.toHaveBeenCalled(); } finally { window.removeEventListener("eip6963:requestProvider", announce); }
  });
  it("tracks actual submitted/confirmed receipts and refreshes before reporting completion", async () => {
    const states: TransactionState[] = [];
    const refresh = vi.fn(async () => { expect(states.at(-1)?.stage).toBe("submitted"); });
    const transaction = { hash: "actual-test-response", wait: vi.fn(async () => ({ status: 1 })) } as unknown as TransactionResponse;
    await trackTransaction(async () => transaction, state => states.push(state), refresh);
    expect(states.map(state => state.stage)).toEqual(["wallet", "submitted", "confirmed"]);
    expect(refresh).toHaveBeenCalledOnce();
  });
  it("does not report failed receipts or rejected requests as confirmed", async () => {
    const update = vi.fn(); const refresh = vi.fn();
    await trackTransaction(async () => { throw { code: 4001 }; }, update, refresh);
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ stage: "rejected" }));
    expect(refresh).not.toHaveBeenCalled();
    const transaction = { hash: "failed-test-response", wait: async () => ({ status: 0 }) } as unknown as TransactionResponse;
    await trackTransaction(async () => transaction, update, refresh);
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ stage: "error" }));
  });
});
describe("FHE client port", () => {
  const context: DecryptionContext = { chainId: 11155111, contract: "0xAbC", gameId: BigInt(1), viewer: "0xDEF", requestId: BigInt(2) };
  const handle = "0x1234" as const;
  it("rejects unauthorized private requests before contacting an injected client", async () => {
    const client: FheClientPort = { publicDecrypt: vi.fn(), privateDecrypt: vi.fn() };
    await expect(createDecryptionGateway(client).privateView({ context, handles: [handle], permittedHandles: new Set() })).rejects.toThrow("unauthorized handle");
    expect(client.privateDecrypt).not.toHaveBeenCalled();
  });
  it("returns only requested permitted handles and rejects invalid identities", async () => {
    const client: FheClientPort = { publicDecrypt: vi.fn(), privateDecrypt: vi.fn(async () => new Map([[handle, BigInt(51)], ["0x5678" as const, BigInt(0)]])) };
    const result = await createDecryptionGateway(client).privateView({ context, handles: [handle], permittedHandles: new Set([handle]) });
    expect([...result]).toEqual([[handle, BigInt(51)]]);
    client.privateDecrypt = vi.fn(async () => new Map([[handle, BigInt(255)]]));
    await expect(createDecryptionGateway(client).privateView({ context, handles: [handle], permittedHandles: new Set([handle]) })).rejects.toThrow("Invalid private card");
  });
  it("keeps public proof output provisional and scopes private context by wallet/game/request", async () => {
    const proof = { abiEncodedClearValues: "0x01" as const, decryptionProof: "0x02" as const };
    const client: FheClientPort = { publicDecrypt: vi.fn(async () => proof), privateDecrypt: vi.fn() };
    expect(await createDecryptionGateway(client).publicDisclosure([handle])).toEqual(proof);
    expect(privateContextKey(context)).not.toBe(privateContextKey({ ...context, viewer: "0x123" }));
    expect(privateContextKey(context)).not.toBe(privateContextKey({ ...context, gameId: BigInt(3) }));
  });
});
