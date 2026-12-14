import { Interface, keccak256, ZeroAddress } from "ethers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import review from "@/lib/web3/multiplayer-policy.json";
import { SEPOLIA_DEPLOYMENT } from "@/lib/web3/config";
import { gameInterface } from "@/lib/web3/contracts";
const token = vi.hoisted(() => ({ verify: vi.fn() }));
vi.mock("@/lib/web3/token", async original => ({ ...await original<typeof import("@/lib/web3/token")>(), verifyTokenConfiguration: token.verify }));
import { verifyMultiplayerDeployment } from "@/lib/web3/multiplayer-policy";
const underlying = new Interface(["function name() view returns(string)", "function symbol() view returns(string)"]);
beforeEach(() => token.verify.mockResolvedValue({ decimals: 6, underlyingDecimals: 6, rate: 1n }));
function fixture() {
  const state = { chainId: 11155111n, symbol: "USDTMock", associatedToken: SEPOLIA_DEPLOYMENT.tokenAddress, minimum: 1000000n, maximum: 1000000000n, code: "0x6080" };
  const provider = {
    getNetwork: async () => ({ chainId: state.chainId }), getBlock: async () => ({ number: 1 }), getCode: vi.fn(async () => state.code),
    call: vi.fn(async (tx: { to: string; data: string }) => {
      if (tx.to.toLowerCase() === review.underlyingAddress.toLowerCase()) {
        const parsed = underlying.parseTransaction(tx)!;
        return underlying.encodeFunctionResult(parsed.name, [parsed.name === "name" ? "Tether USD (Mock)" : state.symbol]);
      }
      const parsed = gameInterface.parseTransaction(tx)!;
      return gameInterface.encodeFunctionResult(parsed.name, [parsed.name === "minStake" ? state.minimum : parsed.name === "maxStake" ? state.maximum : state.associatedToken]);
    }),
  };
  const hash = keccak256("0x6080");
  return { provider, state, policy: { ...review, reviewedRuntimeCodeHash: hash, wrapperRuntimeCodeHash: hash, underlyingRuntimeCodeHash: hash, registryRuntimeCodeHash: hash } };
}
describe("verified mock-token mode", () => {
  it("enables the configured valueless Sepolia simulation with its exact minimum and token association", async () => {
    const f = fixture(); const result = await verifyMultiplayerDeployment(f.provider as never, f.policy);
    expect(result).toMatchObject({ enabled: true, mode: "mock-token", stakeBaseUnits: 1000000n });
    expect(token.verify).toHaveBeenCalledWith(f.provider, expect.objectContaining({ wrapperAddress: SEPOLIA_DEPLOYMENT.tokenAddress, underlyingAddress: review.underlyingAddress, registryAddress: review.registryAddress }));
  });
  it.each(["chain", "identity", "association", "runtime", "minimum"])("blocks a changed %s", async mismatch => {
    const f = fixture();
    if (mismatch === "chain") f.state.chainId = 1n;
    if (mismatch === "identity") f.state.symbol = "USDT";
    if (mismatch === "association") f.state.associatedToken = ZeroAddress;
    if (mismatch === "runtime") f.state.code = "0x6081";
    if (mismatch === "minimum") f.state.minimum = 10000000n;
    if (mismatch === "chain") await expect(verifyMultiplayerDeployment(f.provider as never, f.policy)).rejects.toThrow("Sepolia-only");
    else expect((await verifyMultiplayerDeployment(f.provider as never, f.policy)).enabled).toBe(false);
  });
  it("fails closed on failed registry/interface verification", async () => {
    const f = fixture(); token.verify.mockRejectedValueOnce(new Error("Registry mismatch"));
    await expect(verifyMultiplayerDeployment(f.provider as never, f.policy)).rejects.toThrow("Registry mismatch");
  });
});
