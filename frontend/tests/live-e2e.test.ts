import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Interface } from "ethers";
import { describe, expect, it, vi } from "vitest";
import { gameAbi } from "@/lib/web3/contracts";
import type { ConnectedWallet } from "@/lib/web3/wallet";
import type { ZamaFheClient } from "@/lib/web3/zama";
import { createLiveLobbyAdapter } from "@/game/adapters/live";
import { redactSecrets, runLiveE2E, withNonceAwareRetry } from "../scripts/live-e2e";

const GAME = "0xcD3e964f3168f1BD3018FC44323Df1A4F1b703Ae";
const P1 = "0xE1321c60812850A77d8a72858a8777C20076E5EB";
const P2 = "0x630f2D0a9BdbBCEDf42E228BcCcfa047aCCaFE85";
const HANDLE = ("0x" + "11".repeat(32)) as `0x${string}`;

describe("live-e2e harness", () => {
  it("redacts RPC URLs and private keys", () => {
    const out = redactSecrets("failed at https://eth-sepolia.g.alchemy.com/v2/secretkey with 0xabc", {
      SEPOLIA_RPC_URL: "https://eth-sepolia.g.alchemy.com/v2/secretkey",
      PLAYER1_PRIVATE_KEY: "0xabc",
    });
    expect(out).not.toContain("secretkey");
    expect(out).not.toContain("0xabc");
    expect(out).toContain("[REDACTED]");
  });

  it("retries transient RPC errors with nonce checks", async () => {
    const provider = {
      getTransactionCount: vi
        .fn()
        .mockResolvedValueOnce(5)
        .mockResolvedValueOnce(5)
        .mockResolvedValueOnce(5),
    };
    const fn = vi
      .fn()
      .mockRejectedValueOnce(new Error("NETWORK_ERROR: 503"))
      .mockResolvedValueOnce("ok");

    const res = await withNonceAwareRetry("testCall", provider as never, P1, fn, 3, 1);
    expect(res).toBe("ok");
    expect(fn).toHaveBeenCalledTimes(2);
    expect(provider.getTransactionCount).toHaveBeenCalledWith(P1, "pending");
  });

  it("drives a full 2-player game through adapters using mocked provider and relayer", async () => {
    const iface = new Interface(gameAbi);
    const createdLog = iface.encodeEventLog("GameCreated", [1n, P1, 1_000_000n, 2, 2]);
    let phase = 0;
    let activeSeat = 0;
    let turnStep = 0;

    const provider = {
      getNetwork: vi.fn(async () => ({ chainId: 11_155_111n })),
      getCode: vi.fn(async () => "0x6080"),
      getBlock: vi.fn(async () => ({ number: 100, timestamp: 1_700_000_100, gasLimit: 30_000_000n })),
      getTransactionCount: vi.fn(async () => 1),
      estimateGas: vi.fn(async () => 500_000n),
      call: vi.fn(async (tx: { to?: string; data: string }) => {
        const sel = tx.data.slice(0, 10);
        const tokenIface = new Interface([
          "function symbol() view returns (string)",
          "function decimals() view returns (uint8)",
          "function rate() view returns (uint256)",
          "function underlying() view returns (address)",
          "function supportsInterface(bytes4) view returns (bool)",
          "function confidentialBalanceOf(address) view returns (bytes32)",
          "function getConfidentialTokenAddress(address) view returns (bool,address)",
          "function isConfidentialTokenValid(address) view returns (bool)",
        ]);
        const wrapper = "0x4E7B06D78965594eB5EF5414c357ca21E1554491";
        const underlying = "0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0";
        if (sel === tokenIface.getFunction("symbol")!.selector) return tokenIface.encodeFunctionResult("symbol", ["cUSDTMock"]);
        if (sel === tokenIface.getFunction("decimals")!.selector) return tokenIface.encodeFunctionResult("decimals", [6]);
        if (sel === tokenIface.getFunction("rate")!.selector) return tokenIface.encodeFunctionResult("rate", [1n]);
        if (sel === tokenIface.getFunction("underlying")!.selector) return tokenIface.encodeFunctionResult("underlying", [underlying]);
        if (sel === tokenIface.getFunction("supportsInterface")!.selector) return tokenIface.encodeFunctionResult("supportsInterface", [true]);
        if (sel === tokenIface.getFunction("confidentialBalanceOf")!.selector) return tokenIface.encodeFunctionResult("confidentialBalanceOf", [HANDLE]);
        if (sel === tokenIface.getFunction("getConfidentialTokenAddress")!.selector) return tokenIface.encodeFunctionResult("getConfidentialTokenAddress", [true, wrapper]);
        if (sel === tokenIface.getFunction("isConfidentialTokenValid")!.selector) return tokenIface.encodeFunctionResult("isConfidentialTokenValid", [true]);
        if (sel === iface.getFunction("getGameState")!.selector) {
          return iface.encodeFunctionResult("getGameState", [
            P1,
            phase === 0 ? 0 : 2,
            2,
            activeSeat,
            1_000_000n,
            2,
            phase,
            phase >= 8 ? 1_700_000_050n : 1_700_000_200n,
            0n,
            1,
            0,
            0,
            false,
            0,
            1_700_000_000n,
          ]);
        }
        if (sel === iface.getFunction("getDurations")!.selector) {
          return iface.encodeFunctionResult("getDurations", [[30n, 90n, 45n, 30n, 30n, 90n]]);
        }
        if (sel === iface.getFunction("getSeat")!.selector) {
          return iface.encodeFunctionResult("getSeat", [phase === 0 ? "0x0000000000000000000000000000000000000000" : P1, 1]);
        }
        if (sel === iface.getFunction("getFundingStatus")!.selector) {
          return iface.encodeFunctionResult("getFundingStatus", [1]);
        }
        if (sel === iface.getFunction("getFundingValidityHandle")!.selector) {
          return iface.encodeFunctionResult("getFundingValidityHandle", [HANDLE]);
        }
        if (sel === iface.getFunction("getPendingDisclosure")!.selector) {
          return iface.encodeFunctionResult("getPendingDisclosure", [7, 1n, 1, HANDLE, "0x" + "00".repeat(32)]);
        }
        if (sel === iface.getFunction("ready")!.selector) {
          return iface.encodeFunctionResult("ready", [false]);
        }
        if (sel === iface.getFunction("getPlayerHand")!.selector) {
          return iface.encodeFunctionResult("getPlayerHand", [[{ card: HANDLE, instanceId: 1n, occupied: true }]]);
        }
        if (sel === iface.getFunction("getFinalRevealProgress")!.selector) {
          return iface.encodeFunctionResult("getFinalRevealProgress", [8, 1, phase === 14 ? 1 : 0, phase === 14]);
        }
        if (sel === iface.getFunction("getFinalRevealChunk")!.selector) {
          return iface.encodeFunctionResult("getFinalRevealChunk", [1n, false, [HANDLE]]);
        }
        if (sel === iface.getFunction("getFinalRevealResults")!.selector) {
          return iface.encodeFunctionResult("getFinalRevealResults", [
            [10n, 20n, 0n, 0n],
            [1n, 2n, 0n, 0n],
            [true, false, false, false],
            [2_000_000n, 0n, 0n, 0n],
          ]);
        }
        throw new Error(`Unexpected call ${sel}`);
      }),
      getTransactionReceipt: vi.fn(async (hash: string) => ({
        hash,
        status: 1,
        logs: [
          {
            address: GAME,
            topics: createdLog.topics,
            data: createdLog.data,
            blockNumber: 100,
            blockHash: "0x" + "00".repeat(32),
            transactionHash: hash,
            index: 0,
            transactionIndex: 0,
          },
        ],
        blockNumber: 100,
        blockHash: "0x" + "00".repeat(32),
        index: 0,
        from: P1,
        to: GAME,
        gasUsed: 200_000n,
        cumulativeGasUsed: 200_000n,
        gasPrice: 1n,
        type: 2,
        logsBloom: "0x" + "00".repeat(256),
      })),
    };

    const makeWallet = (address: string) => {
      let n = 0;
      return {
        info: { uuid: address, name: "Mock", icon: "", rdns: "mock" },
        address,
        provider,
        signer: {
          provider,
          getAddress: vi.fn(async () => address),
          sendTransaction: vi.fn(async (tx: { data: string }) => {
            n += 1;
            const fnName = iface.parseTransaction({ data: tx.data })?.name;
            if (fnName === "startGame") phase = 1;
            else if (fnName === "dealBatch") phase = 2;
            else if (fnName === "resolveStarter") phase = 3;
            else if (fnName === "markReady" && turnStep === 0) { turnStep = 1; }
            else if (fnName === "markReady" && turnStep === 1) { phase = 4; }
            else if (fnName === "drawCard") phase = 5;
            else if (fnName === "replaceCard" || fnName === "discardCard" || fnName === "snap") phase = 8;
            else if (fnName === "resolveTimeout" && phase === 8) phase = 11;
            else if (fnName === "continueAfterSnapWindow") { activeSeat = 1; phase = 4; }
            else if (fnName === "callCabo") phase = 12;
            else if (fnName === "resolveTimeout" && phase === 12) phase = 13;
            else if (fnName === "resolveFinalRevealChunk") phase = 14;
            const hash = `0x${String(n).padStart(64, "0")}`;
            return { hash, wait: vi.fn(async () => provider.getTransactionReceipt(hash)) };
          }),
        },
        eip1193Provider: { request: vi.fn() },
      } as unknown as ConnectedWallet;
    };

    const makeFhe = (): ZamaFheClient => ({
      publicDecrypt: vi.fn(async () => ({
        abiEncodedClearValues: ("0x" + "00".repeat(31) + "01") as `0x${string}`,
        decryptionProof: ("0x" + "bb".repeat(64)) as `0x${string}`,
      })),
      publicDecryptWithClear: vi.fn(),
      privateDecrypt: vi.fn(),
      userDecryptHandles: vi.fn(async () => new Map([[HANDLE, 1_000_000n]])),
    });

    const w1 = makeWallet(P1);
    const w2 = makeWallet(P2);
    const f1 = makeFhe();
    const f2 = makeFhe();
    const a1 = createLiveLobbyAdapter({ wallet: w1, fheClient: f1, gameAddress: GAME });
    const a2 = createLiveLobbyAdapter({ wallet: w2, fheClient: f2, gameAddress: GAME });

    const dir = mkdtempSync(join(tmpdir(), "live-e2e-"));
    try {
      const result = await runLiveE2E({
        provider: provider as never,
        wallets: [w1, w2],
        fheClients: [f1, f2],
        adapters: [a1, a2],
        tokenConfig: {
          wrapperAddress: "0x4E7B06D78965594eB5EF5414c357ca21E1554491",
          underlyingAddress: "0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0",
          registryAddress: "0x2f0750Bbb0A246059d80e94c454586a7F27a128e",
        },
        gameAddress: GAME,
        statePath: join(dir, "state.json"),
        skipTokenSetup: true,
        pollMs: 1,
      });
      expect(result.step).toBe("completed");
      expect(result.replacedOnce).toBe(true);
      expect(result.snappedOnce).toBe(true);
      expect(result.caboCalled).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
