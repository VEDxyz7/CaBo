import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import hre, { ethers } from "hardhat";
import { FhevmType } from "@fhevm/hardhat-plugin";
import type { InterfaceAbi, Provider, Signer } from "ethers";
import {
  decodeRevert,
  diagnoseTransaction,
  findRevertData,
  loadInterfaces,
  sanitizeDiagnosticError,
} from "./sepolia-diagnose-core";

export const FIXED_TOKEN_ADDRESS = "0x4E7B06D78965594eB5EF5414c357ca21E1554491";
export const FIXED_UNDERLYING_ADDRESS = "0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0";
export const FIXED_REGISTRY_ADDRESS = "0x2f0750Bbb0A246059d80e94c454586a7F27a128e";
export const SMOKE_STATE_PATH = resolve(
  __dirname,
  process.env.LOCAL === "1" ? "../smoke-state.local.json" : "../smoke-state.json",
);
export const DEPLOYMENT_PATH = resolve(
  __dirname,
  process.env.LOCAL === "1" ? "../deployments/local.json" : "../deployments/sepolia.json",
);

export const MIN_GAS_LIMITS: Record<string, bigint> = {
  mint: 300_000n,
  mintUnderlying: 300_000n,
  approveUnderlying: 300_000n,
  wrap: 1_500_000n,
  setOperator: 300_000n,
  createGame: 1_000_000n,
  joinGame: 4_000_000n,
  leaveLobby: 1_500_000n,
  confirmFunding: 1_500_000n,
  startGame: 500_000n,
  dealBatch: 5_000_000n,
  resolveDisclosure: 2_000_000n,
  resolveStarter: 1_500_000n,
  markReady: 500_000n,
  drawCard: 2_500_000n,
  discardCard: 500_000n,
  replaceCard: 2_000_000n,
  peekOwnCard: 500_000n,
  peekOpponentCard: 500_000n,
  blindSwap: 1_000_000n,
  queenPeek: 500_000n,
  queenSwap: 1_000_000n,
  skipPower: 500_000n,
  snap: 2_500_000n,
  transferSnappedCard: 1_000_000n,
  resolveSnapTransferTimeout: 1_500_000n,
  resolveTimeout: 1_500_000n,
  resolveTimeoutFinalSnap: 5_700_000n,
  callCabo: 500_000n,
  continueAfterSnapWindow: 500_000n,
  resolveFinalRevealChunk: 2_000_000n,
  claimPayout: 2_000_000n,
  claimRefund: 1_650_000n,
  abandonGame: 500_000n,
  deploy: 500_000n,
};

export function getMinGasLimit(functionName: string): bigint {
  if (functionName in MIN_GAS_LIMITS) return MIN_GAS_LIMITS[functionName];
  const baseName = functionName.split("(")[0];
  return MIN_GAS_LIMITS[baseName] ?? 500_000n;
}

export async function computeBufferedGasLimit(
  functionName: string,
  estimate: bigint,
  provider: Provider = ethers.provider,
): Promise<bigint> {
  const block = await provider.getBlock("latest");
  const blockGasLimit = block?.gasLimit ?? 30_000_000n;
  const maxGasLimit = (blockGasLimit * 95n) / 100n;
  const buffered = (estimate * 3n + 1n) / 2n;
  const minGas = getMinGasLimit(functionName);
  const target = buffered > minGas ? buffered : minGas;
  return target < maxGasLimit ? target : maxGasLimit;
}

export async function estimateBufferedGasLimit(
  functionName: string,
  estimateFn: () => Promise<bigint>,
  provider: Provider = ethers.provider,
): Promise<bigint> {
  const estimate = await estimateFn();
  return computeBufferedGasLimit(functionName, estimate, provider);
}

export function isLocalMode(): boolean {
  return process.env.LOCAL === "1";
}

export function redactText(text: string): string {
  let result = text;
  for (const name of [
    "SEPOLIA_RPC_URL",
    "PRIVATE_KEY",
    "PLAYER1_PRIVATE_KEY",
    "PLAYER2_PRIVATE_KEY",
  ]) {
    const value = process.env[name];
    if (value) result = result.split(value).join("[REDACTED]");
  }
  return result.replace(/https?:\/\/[^/\s]+/gi, "https://[REDACTED]");
}

export function safeError(error: unknown): string {
  if (error instanceof Error) return redactText(error.message);
  return redactText(String(error));
}

export function requireAddress(value: string, label: string): string {
  if (!/^0x[0-9a-fA-F]{40}$/i.test(value) || !ethers.isAddress(value)) {
    throw new Error(`${label} must be a 20-byte EVM address`);
  }
  return ethers.getAddress(value);
}

export function requireRpcUrl(): string {
  const value = process.env.SEPOLIA_RPC_URL;
  if (!value) throw new Error("SEPOLIA_RPC_URL is required");
  if (!/^https?:\/\//i.test(value)) throw new Error("SEPOLIA_RPC_URL must be HTTP or HTTPS");
  return value;
}

export function loadJson<T>(path: string, fallback: T): T {
  if (!existsSync(path)) return fallback;
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    throw new Error(`Unable to read JSON state: ${path}`);
  }
}

export function saveJson(path: string, value: unknown): void {
  mkdirSync(resolve(path, ".."), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

type TxLike = {
  hash: string;
  gasLimit?: bigint;
  wait(confirmations?: number): Promise<{ status?: number | null; gasUsed?: bigint } | null>;
};

export type PrintTxOptions = {
  estimateGas?: () => Promise<bigint>;
  gasLimit?: bigint;
  provider?: Provider;
};

function extractTxHash(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const record = error as Record<string, unknown>;
  for (const candidate of [
    record.hash,
    record.transactionHash,
    (record.receipt as Record<string, unknown> | undefined)?.hash,
    (record.transaction as Record<string, unknown> | undefined)?.hash,
  ]) {
    if (typeof candidate === "string" && /^0x[0-9a-fA-F]{64}$/.test(candidate)) {
      return candidate;
    }
  }
  return null;
}

function classifyFailure(
  gasUsed: bigint | null | undefined,
  gasLimit: bigint | null | undefined,
  error: unknown,
): { failureKind: "out_of_gas" | "revert"; outOfGas: boolean; hcuClassification: string | null; decoded: string[] } {
  const outOfGas =
    gasUsed !== null &&
    gasUsed !== undefined &&
    gasLimit !== null &&
    gasLimit !== undefined &&
    gasUsed === gasLimit;
  const revertData = findRevertData(error);
  const decodedInfo = decodeRevert(revertData, loadInterfaces());
  return {
    failureKind: outOfGas ? "out_of_gas" : "revert",
    outOfGas,
    hcuClassification: decodedInfo.hcuClassification,
    decoded: decodedInfo.decoded.map((item) => item.name),
  };
}

export async function printTx(
  functionName: string,
  request: (gasLimit?: bigint) => Promise<TxLike>,
  options: PrintTxOptions = {},
): Promise<{ hash: string; gasUsed: bigint | null; gasLimit: bigint | null; status: number | null }> {
  const start = Date.now();
  const provider = options.provider ?? ethers.provider;
  let resolvedGasLimit: bigint | null = options.gasLimit ?? null;
  if (resolvedGasLimit === null && options.estimateGas) {
    try {
      resolvedGasLimit = await estimateBufferedGasLimit(functionName, options.estimateGas, provider);
    } catch (error) {
      const classification = classifyFailure(null, null, error);
      console.log(JSON.stringify({
        function: functionName,
        txHash: null,
        gasLimit: null,
        gasUsed: null,
        failureKind: classification.failureKind,
        outOfGas: false,
        hcuClassification: classification.hcuClassification,
        decoded: classification.decoded,
        success: false,
        latencyMs: Date.now() - start,
        error: sanitizeDiagnosticError(error),
      }));
      const enriched = (error instanceof Error ? error : new Error(sanitizeDiagnosticError(error))) as Error & {
        decoded?: string[];
        hcuClassification?: string | null;
      };
      enriched.decoded = classification.decoded;
      enriched.hcuClassification = classification.hcuClassification;
      throw enriched;
    }
  }

  let tx: TxLike;
  try {
    tx = await request(resolvedGasLimit ?? undefined);
  } catch (error) {
    const txHash = extractTxHash(error);
    const receipt = txHash ? await provider.getTransactionReceipt(txHash).catch(() => null) : null;
    const txRecord = txHash ? await provider.getTransaction(txHash).catch(() => null) : null;
    const effectiveGasLimit = txRecord?.gasLimit ?? resolvedGasLimit;
    const gasUsed = receipt?.gasUsed ?? null;
    const classification = classifyFailure(gasUsed, effectiveGasLimit, error);
    console.log(JSON.stringify({
      function: functionName,
      txHash,
      gasLimit: effectiveGasLimit?.toString() ?? null,
      gasUsed: gasUsed?.toString() ?? null,
      failureKind: classification.failureKind,
      outOfGas: classification.outOfGas,
      hcuClassification: classification.hcuClassification,
      decoded: classification.decoded,
      success: false,
      latencyMs: Date.now() - start,
      error: sanitizeDiagnosticError(error),
    }));
    if (txHash) {
      await replayFailure(txHash, provider);
      const failure = new Error(`Transaction ${txHash} failed: ${sanitizeDiagnosticError(error)}`) as Error & { hash?: string };
      failure.hash = txHash;
      throw failure;
    }
    throw error;
  }

  const effectiveGasLimit = tx.gasLimit ?? resolvedGasLimit;
  let receipt: { status?: number | null; gasUsed?: bigint } | null;
  try {
    receipt = await tx.wait(1);
  } catch (error) {
    receipt = await provider.getTransactionReceipt(tx.hash).catch(() => null);
    const gasUsed = receipt?.gasUsed ?? null;
    const classification = classifyFailure(gasUsed, effectiveGasLimit, error);
    console.log(JSON.stringify({
      function: functionName,
      txHash: tx.hash,
      gasLimit: effectiveGasLimit?.toString() ?? null,
      gasUsed: gasUsed?.toString() ?? null,
      failureKind: classification.failureKind,
      outOfGas: classification.outOfGas,
      hcuClassification: classification.hcuClassification,
      decoded: classification.decoded,
      success: false,
      latencyMs: Date.now() - start,
      error: sanitizeDiagnosticError(error),
    }));
    await replayFailure(tx.hash, provider);
    const failure = new Error(`Transaction ${tx.hash} failed: ${sanitizeDiagnosticError(error)}`) as Error & { hash?: string };
    failure.hash = tx.hash;
    throw failure;
  }

  if (!receipt) {
    console.log(JSON.stringify({
      function: functionName,
      txHash: tx.hash,
      gasLimit: effectiveGasLimit?.toString() ?? null,
      gasUsed: null,
      failureKind: "revert",
      outOfGas: false,
      success: false,
      latencyMs: Date.now() - start,
      error: "Transaction receipt is unavailable",
    }));
    await replayFailure(tx.hash, provider);
    const failure = new Error(`Transaction ${tx.hash} has no receipt`) as Error & { hash?: string };
    failure.hash = tx.hash;
    throw failure;
  }
  const status = receipt.status === null || receipt.status === undefined ? null : Number(receipt.status);
  if (status !== 1) {
    const gasUsed = receipt.gasUsed ?? null;
    const classification = classifyFailure(gasUsed, effectiveGasLimit, null);
    console.log(JSON.stringify({
      function: functionName,
      txHash: tx.hash,
      gasLimit: effectiveGasLimit?.toString() ?? null,
      gasUsed: gasUsed?.toString() ?? null,
      failureKind: classification.failureKind,
      outOfGas: classification.outOfGas,
      success: false,
      latencyMs: Date.now() - start,
      error: classification.outOfGas
        ? "Transaction ran out of gas (gasUsed == gasLimit)"
        : "Transaction receipt status was not successful",
    }));
    await replayFailure(tx.hash, provider);
    const failure = new Error(`Transaction ${tx.hash} was not successful`) as Error & { hash?: string };
    failure.hash = tx.hash;
    throw failure;
  }
  console.log(JSON.stringify({
    function: functionName,
    txHash: tx.hash,
    gasLimit: effectiveGasLimit?.toString() ?? null,
    gasUsed: receipt.gasUsed?.toString() ?? null,
    gas: receipt.gasUsed?.toString() ?? null,
    success: true,
    latencyMs: Date.now() - start,
  }));
  return { hash: tx.hash, gasUsed: receipt.gasUsed ?? null, gasLimit: effectiveGasLimit ?? null, status };
}

async function replayFailure(transactionHash: string, provider: Provider = ethers.provider): Promise<void> {
  try {
    await diagnoseTransaction(provider, transactionHash);
  } catch (error) {
    console.log(JSON.stringify({
      automaticReplay: false,
      txHash: transactionHash,
      error: sanitizeDiagnosticError(error),
    }));
  }
}

export async function sendContractTx(
  label: string,
  contract: any,
  method: string,
  args: readonly unknown[] = [],
) {
  return printTx(
    label,
    (gasLimit) => contract[method](...args, gasLimit ? { gasLimit } : {}),
    {
      estimateGas: () => contract[method].estimateGas(...args),
    },
  );
}

function isTransientRpcError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return /Connect Timeout|TIMEOUT|NETWORK_ERROR|SERVER_ERROR|ECONNRESET|ETIMEDOUT|EAI_AGAIN|429|500|502|503|504|rate limit|temporarily unavailable/i.test(
    msg,
  );
}

export async function withTransientRetry<T>(
  label: string,
  fn: () => Promise<T>,
  maxTries = 6,
  baseDelayMs = 1500,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxTries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (!isTransientRpcError(error) || attempt === maxTries) {
        throw error;
      }
      const delayMs = baseDelayMs * (2 ** (attempt - 1));
      console.log(JSON.stringify({
        retry: label,
        attempt,
        maxTries,
        delayMs,
        error: sanitizeDiagnosticError(error),
      }));
      await new Promise((resolveDelay) => setTimeout(resolveDelay, delayMs));
    }
  }
  throw lastError;
}

export async function sendRobustContractTx(
  label: string,
  contract: any,
  method: string,
  args: readonly unknown[] = [],
  signerAddress?: string,
  maxTries = 6,
  baseDelayMs = 1500,
): Promise<{ hash: string; gasUsed: bigint | null; gasLimit: bigint | null; status: number | null }> {
  const runner = contract.runner as (Signer & { address?: string; getAddress?: () => Promise<string> }) | null;
  const provider = (runner?.provider ?? ethers.provider) as Provider;
  const resolvedAddress =
    signerAddress ??
    runner?.address ??
    (typeof runner?.getAddress === "function" ? await runner.getAddress() : null);

  const initialNonce = resolvedAddress
    ? await provider.getTransactionCount(resolvedAddress, "latest")
    : null;
  let lastTxHash: string | null = null;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxTries; attempt++) {
    if (attempt > 1 && resolvedAddress && initialNonce !== null) {
      const latestNonce = await provider.getTransactionCount(resolvedAddress, "latest");
      if (latestNonce > initialNonce) {
        if (lastTxHash) {
          const receipt = await provider.getTransactionReceipt(lastTxHash).catch(() => null);
          const txRecord = await provider.getTransaction(lastTxHash).catch(() => null);
          if (receipt && Number(receipt.status) === 1) {
            console.log(JSON.stringify({
              function: label,
              txHash: lastTxHash,
              recoveredByNonce: true,
              nonce: initialNonce,
              gasLimit: txRecord?.gasLimit?.toString() ?? null,
              gasUsed: receipt.gasUsed?.toString() ?? null,
              success: true,
            }));
            return {
              hash: lastTxHash,
              gasUsed: receipt.gasUsed ?? null,
              gasLimit: txRecord?.gasLimit ?? null,
              status: 1,
            };
          }
        }
        throw new Error(
          `Nonce already advanced for ${resolvedAddress} (${initialNonce} -> ${latestNonce}) during ${label}; refusing to double-send`,
        );
      }
    }

    try {
      return await printTx(
        label,
        (gasLimit) => contract[method](...args, gasLimit ? { gasLimit } : {}),
        {
          estimateGas: () => contract[method].estimateGas(...args),
          provider,
        },
      );
    } catch (error) {
      lastError = error;
      if (typeof error === "object" && error !== null && "hash" in error && typeof (error as { hash?: unknown }).hash === "string") {
        lastTxHash = (error as { hash: string }).hash;
      }
      if (!isTransientRpcError(error) || attempt === maxTries) {
        throw error;
      }
      const delayMs = baseDelayMs * (2 ** (attempt - 1));
      console.log(JSON.stringify({
        retryTx: label,
        attempt,
        maxTries,
        delayMs,
        initialNonce,
        error: sanitizeDiagnosticError(error),
      }));
      await new Promise((resolveDelay) => setTimeout(resolveDelay, delayMs));
    }
  }
  throw lastError;
}

const ERC7984_ARTIFACT_PATH = resolve(
  __dirname,
  "../artifacts/@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol/ERC7984.json",
);

export function getRealTokenContract(tokenAddress: string, runner: Signer | Provider) {
  const artifact = JSON.parse(readFileSync(ERC7984_ARTIFACT_PATH, "utf8")) as { abi: InterfaceAbi };
  const wrapperExtraAbi = [
    "function decimals() view returns (uint8)",
    "function wrap(address,uint256)",
    "function underlying() view returns (address)",
    "function rate() view returns (uint256)",
    "function mint(address,uint256)",
  ];
  const mergedAbi = [
    ...(Array.isArray(artifact.abi) ? artifact.abi : []),
    ...new ethers.Interface(wrapperExtraAbi).fragments.map((fragment) => JSON.parse(fragment.format("json"))),
  ] as InterfaceAbi;
  return new ethers.Contract(tokenAddress, mergedAbi, runner);
}

let cachedSepoliaRelayer: any = null;

async function getSepoliaRelayerInstance() {
  if (cachedSepoliaRelayer) return cachedSepoliaRelayer;
  const rpcUrl = requireRpcUrl();
  const { createInstance, SepoliaConfig } = await import("@zama-fhe/relayer-sdk/node");
  cachedSepoliaRelayer = await createInstance({ ...SepoliaConfig, network: rpcUrl, chainId: 11155111 });
  return cachedSepoliaRelayer;
}

export async function publicDecryptHandles(handles: readonly string[]) {
  const start = Date.now();
  let result: { abiEncodedClearValues: `0x${string}`; decryptionProof: `0x${string}`; clearValues?: object };
  if (isLocalMode()) {
    result = await hre.fhevm.publicDecrypt([...handles]);
  } else {
    const instance = await getSepoliaRelayerInstance();
    result = await instance.publicDecrypt([...handles]);
  }
  console.log(JSON.stringify({
    function: "publicDecrypt",
    handles: handles.length,
    success: true,
    latencyMs: Date.now() - start,
  }));
  return result;
}

export async function userDecryptEuint(
  fheType: "euint8" | "euint64",
  handle: string,
  contractAddress: string,
  signer: Signer & { address: string },
): Promise<bigint> {
  const start = Date.now();
  let value: bigint;
  if (isLocalMode()) {
    value = await hre.fhevm.userDecryptEuint(
      fheType === "euint8" ? FhevmType.euint8 : FhevmType.euint64,
      handle,
      contractAddress,
      signer as any,
    );
  } else {
    const instance = await getSepoliaRelayerInstance();
    const { publicKey, privateKey } = instance.generateKeypair();
    const startTimestamp = Math.floor(Date.now() / 1000);
    const durationDays = 1;
    const contractAddresses = [ethers.getAddress(contractAddress)];
    const eip712 = instance.createEIP712(publicKey, contractAddresses, startTimestamp, durationDays);
    const signature = await signer.signTypedData(
      eip712.domain,
      { UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification },
      eip712.message,
    );
    const results = await instance.userDecrypt(
      [{ handle, contractAddress: contractAddresses[0] }],
      privateKey,
      publicKey,
      signature.replace(/^0x/, ""),
      contractAddresses,
      ethers.getAddress(signer.address),
      startTimestamp,
      durationDays,
    );
    const raw = results[handle as `0x${string}`] ?? Object.values(results)[0];
    value = BigInt(raw as bigint | number | string);
  }
  console.log(JSON.stringify({
    function: "userDecrypt",
    fheType,
    success: true,
    latencyMs: Date.now() - start,
  }));
  return value;
}

export async function waitUntilTimestamp(
  provider: Provider,
  targetTimestamp: bigint,
  label: string,
): Promise<void> {
  if (isLocalMode()) {
    const latest = await provider.getBlock("latest");
    const now = BigInt(latest!.timestamp);
    if (now < targetTimestamp) {
      await hre.network.provider.send("evm_increaseTime", [Number(targetTimestamp - now)]);
      await hre.network.provider.send("evm_mine");
    }
    return;
  }

  while (true) {
    const latest = await provider.getBlock("latest");
    const now = BigInt(latest!.timestamp);
    if (now >= targetTimestamp) {
      console.log(JSON.stringify({
        waiting: label,
        ready: true,
        targetTimestamp: targetTimestamp.toString(),
        latestBlockTimestamp: now.toString(),
      }));
      return;
    }
    const remainingSeconds = Number(targetTimestamp - now);
    console.log(JSON.stringify({
      waiting: label,
      ready: false,
      targetTimestamp: targetTimestamp.toString(),
      latestBlockTimestamp: now.toString(),
      remainingSeconds,
    }));
    await new Promise((resolve) => setTimeout(resolve, Math.min(4000, Math.max(1000, remainingSeconds * 1000))));
  }
}

export async function waitGameDeadline(game: any, gameId: bigint, label: string): Promise<void> {
  const provider = (game.runner?.provider ?? ethers.provider) as Provider;
  const stateRow = await game.getGameState(gameId);
  const deadline = BigInt(stateRow.deadline);
  await waitUntilTimestamp(provider, deadline + 3n, label);
}

