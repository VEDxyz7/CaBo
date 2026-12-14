import { describe, expect, it, vi } from "vitest";
import {
  acquireMockTokens,
  grantGameOperatorApproval,
  readConfidentialTokenBalance,
  toTokenBaseUnits,
  verifyTokenConfiguration,
  type TokenConfiguration,
} from "@/lib/web3/token";
import type { ConnectedWallet } from "@/lib/web3/wallet";

const WRAPPER = "0x4E7B06D78965594eB5EF5414c357ca21E1554491";
const UNDERLYING = "0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0";
const REGISTRY = "0x2f0750Bbb0A246059d80e94c454586a7F27a128e";
const GAME = "0xcD3e964f3168f1BD3018FC44323Df1A4F1b703Ae";
const PLAYER = "0xE1321c60812850A77d8a72858a8777C20076E5EB";

const CONFIG: TokenConfiguration = {
  wrapperAddress: WRAPPER,
  underlyingAddress: UNDERLYING,
  registryAddress: REGISTRY,
};

function makeMockWallet(options?: {
  chainId?: bigint;
  allowance?: bigint;
  balanceHandle?: string;
}) {
  const chainId = options?.chainId ?? 11_155_111n;
  const allowance = options?.allowance ?? 0n;
  const balanceHandle = options?.balanceHandle ?? ("0x" + "ab".repeat(32));

  const txCall = (hash: string) => ({
    hash,
    wait: vi.fn(async () => ({ status: 1 })),
  });

  const sentData: string[] = [];

  const provider = {
    getNetwork: vi.fn(async () => ({ chainId })),
    getCode: vi.fn(async () => "0x6080"),
    getBlock: vi.fn(async () => ({ timestamp: 1_700_000_000, gasLimit: 30_000_000n })),
    getTransactionReceipt: vi.fn(async (hash: string) => ({
      hash,
      status: 1,
      logs: [],
      blockNumber: 1,
      blockHash: "0x" + "00".repeat(32),
      index: 0,
      from: PLAYER,
      to: WRAPPER,
      gasUsed: 100_000n,
      cumulativeGasUsed: 100_000n,
      gasPrice: 1n,
      type: 2,
      logsBloom: "0x" + "00".repeat(256),
    })),
    call: vi.fn(async (tx: { to: string; data: string }) => {
      const to = tx.to.toLowerCase();
      const selector = tx.data.slice(0, 10);
      const { Interface } = await import("ethers");
      if (to === WRAPPER.toLowerCase()) {
        const iface = new Interface([
          "function symbol() view returns (string)",
          "function decimals() view returns (uint8)",
          "function rate() view returns (uint256)",
          "function underlying() view returns (address)",
          "function supportsInterface(bytes4) view returns (bool)",
          "function isOperator(address,address) view returns (bool)",
          "function confidentialBalanceOf(address) view returns (bytes32)",
        ]);
        if (selector === iface.getFunction("symbol")!.selector) return iface.encodeFunctionResult("symbol", ["cUSDTMock"]);
        if (selector === iface.getFunction("decimals")!.selector) return iface.encodeFunctionResult("decimals", [6]);
        if (selector === iface.getFunction("rate")!.selector) return iface.encodeFunctionResult("rate", [1n]);
        if (selector === iface.getFunction("underlying")!.selector) return iface.encodeFunctionResult("underlying", [UNDERLYING]);
        if (selector === iface.getFunction("supportsInterface")!.selector) return iface.encodeFunctionResult("supportsInterface", [true]);
        if (selector === iface.getFunction("isOperator")!.selector) return iface.encodeFunctionResult("isOperator", [true]);
        if (selector === iface.getFunction("confidentialBalanceOf")!.selector) return iface.encodeFunctionResult("confidentialBalanceOf", [balanceHandle]);
      }
      if (to === UNDERLYING.toLowerCase()) {
        const iface = new Interface([
          "function decimals() view returns (uint8)",
          "function allowance(address,address) view returns (uint256)",
        ]);
        if (selector === iface.getFunction("decimals")!.selector) return iface.encodeFunctionResult("decimals", [6]);
        if (selector === iface.getFunction("allowance")!.selector) return iface.encodeFunctionResult("allowance", [allowance]);
      }
      if (to === REGISTRY.toLowerCase()) {
        const iface = new Interface([
          "function getConfidentialTokenAddress(address) view returns (bool,address)",
          "function isConfidentialTokenValid(address) view returns (bool)",
        ]);
        if (selector === iface.getFunction("getConfidentialTokenAddress")!.selector) {
          return iface.encodeFunctionResult("getConfidentialTokenAddress", [true, WRAPPER]);
        }
        if (selector === iface.getFunction("isConfidentialTokenValid")!.selector) {
          return iface.encodeFunctionResult("isConfidentialTokenValid", [true]);
        }
      }
      throw new Error(`Unexpected call to ${tx.to} (${selector})`);
    }),
    estimateGas: vi.fn(async () => 200_000n),
  };

  let txCounter = 0;
  const signer = {
    provider,
    getAddress: vi.fn(async () => PLAYER),
    sendTransaction: vi.fn(async (tx: { data: string }) => {
      sentData.push(tx.data);
      txCounter += 1;
      return txCall(`0x${String(txCounter).padStart(64, "0")}`);
    }),
  };

  const wallet = {
    info: { uuid: "u", name: "Mock", icon: "", rdns: "mock" },
    address: PLAYER,
    provider,
    signer,
    eip1193Provider: { request: vi.fn() },
  } as unknown as ConnectedWallet;

  return { wallet, provider, signer, sentData };
}

describe("token web3 helper", () => {
  it("reports each real mint/approve/wrap transaction and rechecks compatibility before signing", async () => {
    const { wallet, signer } = makeMockWallet();
    const beforeTransaction = vi.fn(async () => undefined);
    const stages: string[] = [], steps: string[] = [];
    await acquireMockTokens(wallet, CONFIG, "5", {
      beforeTransaction, onStep: step => steps.push(step), onTransactionState: state => stages.push(state.stage),
    });
    expect(steps).toEqual(["mint", "approve", "wrap"]);
    expect(stages).toEqual(["wallet", "submitted", "confirmed", "wallet", "submitted", "confirmed", "wallet", "submitted", "confirmed"]);
    expect(beforeTransaction).toHaveBeenCalledTimes(3);
    for (const [request] of signer.sendTransaction.mock.calls) expect(request).toMatchObject({ chainId: 11155111n, gasLimit: expect.any(BigInt) });
  });
  it("stops token setup after a rejected wallet request", async () => {
    const { wallet, signer } = makeMockWallet();
    signer.sendTransaction.mockRejectedValueOnce(Object.assign(new Error("Declined"), { code: 4001 }));
    const stages: string[] = [];
    await expect(acquireMockTokens(wallet, CONFIG, "5", { onTransactionState: state => stages.push(state.stage) })).rejects.toThrow("Wallet request rejected");
    expect(stages).toEqual(["wallet", "rejected"]);
    expect(signer.sendTransaction).toHaveBeenCalledTimes(1);
  });
  it("skips decryption for an uninitialized zero balance handle", async () => {
    const { wallet } = makeMockWallet({ balanceHandle: "0x" + "00".repeat(32) });
    const decrypt = vi.fn(async () => 99n);
    expect((await readConfidentialTokenBalance(wallet, CONFIG, decrypt)).balance).toBe(0n);
    expect(decrypt).not.toHaveBeenCalled();
  });
  it("converts whole/decimal amounts using on-chain decimals", () => {
    expect(toTokenBaseUnits("1", 6)).toBe(1_000_000n);
    expect(toTokenBaseUnits("2.5", 6)).toBe(2_500_000n);
    expect(() => toTokenBaseUnits("0", 6)).toThrow();
    expect(() => toTokenBaseUnits("-1", 6)).toThrow();
  });

  it("verifies Sepolia token configuration and rejects non-Sepolia chains", async () => {
    const { provider } = makeMockWallet();
    const verified = await verifyTokenConfiguration(provider as never, CONFIG);
    expect(verified.decimals).toBe(6);
    expect(verified.rate).toBe(1n);

    const wrongChain = makeMockWallet({ chainId: 1n });
    await expect(verifyTokenConfiguration(wrongChain.provider as never, CONFIG)).rejects.toThrow("Sepolia-only");
  });

  it("mints, resets non-zero allowance, approves, and wraps with buffered gas", async () => {
    const { wallet, sentData } = makeMockWallet({ allowance: 500n });
    const result = await acquireMockTokens(wallet, CONFIG, "2");
    expect(result.amount).toBe(2_000_000n);
    expect(result.resetApprovalTransactionHash).toBeDefined();
    expect(sentData).toHaveLength(4);
  });

  it("grants 1-hour operator approval capped at 3600s", async () => {
    const { wallet } = makeMockWallet();
    await expect(grantGameOperatorApproval(wallet, CONFIG, GAME, 7200)).rejects.toThrow("between 1 and 3600");
    const res = await grantGameOperatorApproval(wallet, CONFIG, GAME, 3600);
    expect(res.expiresAt).toBe(1_700_003_600n);
    expect(res.transactionHash).toMatch(/^0x0+1$/);
  });

  it("reads confidentialBalanceOf handle and user-decrypts player balance", async () => {
    const handle = ("0x" + "cd".repeat(32)) as `0x${string}`;
    const { wallet } = makeMockWallet({ balanceHandle: handle });
    const decrypt = vi.fn(async () => 5_000_000n);
    const res = await readConfidentialTokenBalance(wallet, CONFIG, decrypt);
    expect(res).toEqual({ handle, balance: 5_000_000n, decimals: 6 });
    expect(decrypt).toHaveBeenCalledWith(handle, WRAPPER);
  });
});
