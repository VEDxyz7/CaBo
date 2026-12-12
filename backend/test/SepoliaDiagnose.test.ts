import { expect } from "chai";
import { Interface, ZeroAddress, id, type Provider } from "ethers";
import { ethers } from "hardhat";
import {
  decodeRevert,
  loadInterfaces,
  replayCallAtParentBlock,
} from "../scripts/sepolia-diagnose-core";
import {
  computeBufferedGasLimit,
  printTx,
} from "../scripts/sepolia-common";

describe("Sepolia transaction diagnosis", function () {
  const interfaces = loadInterfaces();

  it("classifies HCU failures using the selector and decodes token/library custom errors", function () {
    const hcuData = new Interface(["error HCUTransactionLimitExceeded()"])
      .encodeErrorResult("HCUTransactionLimitExceeded", []);
    const hcu = decodeRevert(hcuData, interfaces);
    expect(hcu.selector).to.equal(id("HCUTransactionLimitExceeded()").slice(0, 10));
    expect(hcu.hcuClassification).to.equal("HCU_TRANSACTION_LIMIT_EXCEEDED");
    expect(hcu.decoded[0]?.name).to.equal("HCUTransactionLimitExceeded");

    const receiver = "0x0000000000000000000000000000000000000001";
    const tokenData = new Interface(["error ERC7984InvalidReceiver(address)"])
      .encodeErrorResult("ERC7984InvalidReceiver", [receiver]);
    const token = decodeRevert(tokenData, interfaces);
    expect(token.decoded[0]?.name).to.equal("ERC7984InvalidReceiver");
    expect(token.decoded[0]?.args[0]).to.equal(receiver);
    expect(token.decoded[0]?.sources).to.include("ERC7984");

    const libraryData = new Interface(["error InvalidTransfer()"])
      .encodeErrorResult("InvalidTransfer", []);
    const library = decodeRevert(libraryData, interfaces);
    expect(library.decoded[0]?.name).to.equal("InvalidTransfer");
    expect(library.decoded[0]?.sources).to.include("SnapEngine");
  });

  it("replays the original call at the preceding block and captures revert data", async function () {
    const data = new Interface(["error HCUTransactionDepthLimitExceeded()"])
      .encodeErrorResult("HCUTransactionDepthLimitExceeded", []);
    let capturedBlock: number | undefined;
    let capturedCall: Record<string, unknown> | undefined;
    const provider = {
      call: async (call: Record<string, unknown>) => {
        capturedCall = call;
        capturedBlock = Number(call.blockTag);
        throw { data };
      },
    } as unknown as Provider;
    const result = await replayCallAtParentBlock(provider, {
      from: "0x0000000000000000000000000000000000000001",
      to: "0x0000000000000000000000000000000000000002",
      data: "0x12345678",
      value: 7n,
      gasLimit: 100_000n,
    }, 12320394, interfaces);

    expect(capturedBlock).to.equal(12320393);
    expect(capturedCall).to.include({
      from: "0x0000000000000000000000000000000000000001",
      to: "0x0000000000000000000000000000000000000002",
      data: "0x12345678",
      value: 7n,
      gasLimit: 100_000n,
    });
    expect(result.outcome).to.equal("reverted");
    expect(result.revertData).to.equal(data);
    expect(result.hcuClassification).to.equal("HCU_TRANSACTION_DEPTH_LIMIT_EXCEEDED");
  });

  it("automatically replays a mined local failure without dumping its receipt", async function () {
    const tokenFactory = await ethers.getContractFactory("MockERC7984");
    const token = await tokenFactory.deploy();
    await token.waitForDeployment();
    const [signer] = await ethers.getSigners();
    const tokenAddress = await token.getAddress();
    const invalidMint = await token.mint.populateTransaction(ZeroAddress, 1n);

    const output: string[] = [];
    const originalLog = console.log;
    console.log = (...values: unknown[]) => output.push(values.map(String).join(" "));
    let failedHash: string | undefined;
    try {
      await printTx("mint", () => signer.sendTransaction({
        to: tokenAddress,
        data: invalidMint.data,
        gasLimit: 500_000n,
      }));
    } catch (error) {
      if (typeof error === "object" && error !== null && "hash" in error) {
        failedHash = String((error as { hash: unknown }).hash);
      }
    } finally {
      console.log = originalLog;
    }

    expect(failedHash).to.match(/^0x[0-9a-f]{64}$/i);
    const outputText = output.join("\n");
    expect(outputText).to.include("ERC7984InvalidReceiver");
    expect(outputText).to.match(/"outcome":\s*"reverted"/);
    expect(outputText).to.match(/"failureKind":\s*"revert"/);
    expect(outputText).not.to.include('"receipt":');
  });

  it("applies 1.5x buffer, per-function minimums, and block gas cap, and detects out-of-gas", async function () {
    const joinLimit = await computeBufferedGasLimit("joinGame", 1_900_000n);
    expect(joinLimit).to.equal(4_000_000n);

    const largeLimit = await computeBufferedGasLimit("joinGame", 3_000_000n);
    expect(largeLimit).to.equal(4_500_000n);

    const cappedLimit = await computeBufferedGasLimit("joinGame", 50_000_000n);
    const block = await ethers.provider.getBlock("latest");
    expect(cappedLimit).to.equal((block!.gasLimit * 95n) / 100n);

    const output: string[] = [];
    const originalLog = console.log;
    console.log = (...values: unknown[]) => output.push(values.map(String).join(" "));
    try {
      await printTx("joinGame", async () => ({
        hash: "0x" + "11".repeat(32),
        gasLimit: 1_910_535n,
        wait: async () => ({ status: 0, gasUsed: 1_910_535n }),
      }), {
        provider: {
          getTransaction: async () => null,
          getTransactionReceipt: async () => null,
        } as unknown as Provider,
      });
      expect.fail("Expected out-of-gas printTx to throw");
    } catch {
      // expected
    } finally {
      console.log = originalLog;
    }

    const outputText = output.join("\n");
    expect(outputText).to.match(/"failureKind":\s*"out_of_gas"/);
    expect(outputText).to.match(/"outOfGas":\s*true/);
    expect(outputText).to.match(/"gasLimit":\s*"1910535"/);
    expect(outputText).to.match(/"gasUsed":\s*"1910535"/);
  });
});
