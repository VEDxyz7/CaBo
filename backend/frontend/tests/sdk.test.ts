import { describe, expect, it } from "vitest";
import {
  assertSepoliaChainId,
  readChainConfig,
  SEPOLIA_CHAIN_ID,
} from "../src/lib/web3/chain-config";
import { toTokenBaseUnits } from "../src/lib/web3/token-flow";

describe("Sepolia SDK configuration", () => {
  it("accepts the Sepolia chain ID in decimal and hexadecimal form", () => {
    expect(() => assertSepoliaChainId(SEPOLIA_CHAIN_ID)).not.toThrow();
    expect(() => assertSepoliaChainId("0xaa36a7")).not.toThrow();
  });

  it("rejects unsupported or unsafe chain IDs", () => {
    expect(() => assertSepoliaChainId(1)).toThrow("Sepolia-only");
    expect(() => assertSepoliaChainId(Number.MAX_SAFE_INTEGER + 1)).toThrow("safe integer");
  });

  it("does not claim unverified or undeployed addresses", () => {
    expect(readChainConfig({})).toEqual({
      chainId: SEPOLIA_CHAIN_ID,
      gameAddress: null,
      tokenAddress: null,
      underlyingAddress: null,
      wrapperRegistryAddress: null,
      operatorApprovalSeconds: 3600,
      timingPresets: {
        standard: {
          initialPeek: 15,
          action: 40,
          normalSnap: 15,
          caboDecision: 5,
          transferSelection: 10,
          finalSnap: 60,
        },
        relaxed: {
          initialPeek: 30,
          action: 60,
          normalSnap: 25,
          caboDecision: 10,
          transferSelection: 15,
          finalSnap: 60,
        },
      },
      gameStatus: "not-deployed",
      tokenStatus: "not-configured",
    });
  });

  it("rejects malformed candidate addresses", () => {
    expect(() => readChainConfig({ CUSDT_MOCK_ADDRESS: "0x1234" })).toThrow(
      "20-byte EVM address",
    );
  });

  it("converts user-entered token amounts using verified token decimals", () => {
    expect(toTokenBaseUnits("10", 6)).to.equal(10_000_000n);
    expect(toTokenBaseUnits("1.234567", 6)).to.equal(1_234_567n);
    expect(() => toTokenBaseUnits("1.0000001", 6)).toThrow();
    expect(() => toTokenBaseUnits("0", 6)).toThrow("greater than zero");
  });
});
