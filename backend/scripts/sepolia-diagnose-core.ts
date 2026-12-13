import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  Contract,
  Interface,
  JsonRpcProvider,
  id,
  type Provider,
  type InterfaceAbi,
} from "ethers";

const ROOT = resolve(__dirname, "..");
const DEPLOYMENT_PATH = resolve(ROOT, "deployments/sepolia.json");
const GAME_ABI_PATH = resolve(ROOT, "artifacts/contracts/CaboGame.sol/CaboGame.json");
const TOKEN_ABI_PATH = resolve(
  ROOT,
  "artifacts/@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol/ERC7984.json",
);

const PHASES = [
  "LOBBY",
  "DEALING",
  "STARTER_PENDING",
  "INITIAL_PEEK",
  "AWAITING_DRAW",
  "AWAITING_DECISION",
  "PENDING_DISCLOSURE",
  "CARD_POWER",
  "NORMAL_SNAP",
  "SNAP_VALIDATION",
  "AWAITING_SNAP_TRANSFER",
  "CABO_DECISION",
  "FINAL_SNAP",
  "FINAL_REVEAL",
  "FINISHED",
  "ABANDONED",
] as const;

const FUNDING_STATUSES = ["NONE", "PENDING", "CONFIRMED", "REJECTED", "REFUNDED"] as const;

const ABI_PATHS = [
  ["CaboGame", "artifacts/contracts/CaboGame.sol/CaboGame.json"],
  ["Escrow", "artifacts/contracts/Escrow.sol/Escrow.json"],
  ["CardSampler", "artifacts/contracts/libs/CardSampler.sol/CardSampler.json"],
  ["SnapEngine", "artifacts/contracts/libs/SnapEngine.sol/SnapEngine.json"],
  ["PowerEngine", "artifacts/contracts/libs/PowerEngine.sol/PowerEngine.json"],
  ["G3Engine", "artifacts/contracts/libs/G3Engine.sol/G3Engine.json"],
  ["G2Engine", "artifacts/contracts/libs/G2Engine.sol/G2Engine.json"],
  ["G4Engine", "artifacts/contracts/libs/G4Engine.sol/G4Engine.json"],
  ["ERC7984", "artifacts/@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol/ERC7984.json"],
  ["IERC7984", "artifacts/@openzeppelin/confidential-contracts/interfaces/IERC7984.sol/IERC7984.json"],
  ["FHE", "artifacts/@fhevm/solidity/lib/FHE.sol/FHE.json"],
  ["IKMSVerifier", "artifacts/@fhevm/solidity/lib/FHE.sol/IKMSVerifier.json"],
  ["IACL", "artifacts/@fhevm/solidity/lib/Impl.sol/IACL.json"],
  ["IFHEVMExecutor", "artifacts/@fhevm/solidity/lib/Impl.sol/IFHEVMExecutor.json"],
  ["IInputVerifier", "artifacts/@fhevm/solidity/lib/Impl.sol/IInputVerifier.json"],
  ["ZamaConfig", "artifacts/@fhevm/solidity/config/ZamaConfig.sol/ZamaConfig.json"],
] as const;

const FHE_HOST_ERRORS = [
  "error HCUTransactionLimitExceeded()",
  "error HCUTransactionDepthLimitExceeded()",
  "error CallerMustBeFHEVMExecutorContract()",
  "error UnsupportedOperation()",
  "error OnlyScalarOperationsAreSupported()",
  "error ACLNotAllowed(bytes32,address)",
  "error DivisionByZero()",
  "error IncompatibleTypes()",
  "error InvalidByteLength(uint8,uint256)",
  "error InvalidType()",
  "error IsNotScalar()",
  "error NotPowerOfTwo()",
  "error ScalarByteIsNotBoolean()",
  "error SecondOperandIsNotScalar()",
  "error UnsupportedType()",
  "error UpperBoundAboveMaxTypeValue()",
  "error DeserializingDecryptionProofFail()",
  "error EmptyDecryptionProof()",
  "error KMSInvalidSigner(address)",
  "error KMSSignatureThresholdNotReached(uint256)",
  "error KMSZeroSignature()",
  "error InvalidKMSSignatures()",
  "error SenderNotAllowedToUseHandle(bytes32,address)",
  "error ZamaProtocolUnsupported()",
];

const HCU_SELECTORS = new Map<string, string>([
  [id("HCUTransactionLimitExceeded()").slice(0, 10), "HCU_TRANSACTION_LIMIT_EXCEEDED"],
  [id("HCUTransactionDepthLimitExceeded()").slice(0, 10), "HCU_TRANSACTION_DEPTH_LIMIT_EXCEEDED"],
]);

type DeploymentRecord = {
  chainId?: number;
  gameAddress?: string;
  tokenAddress?: string;
  gameBlock?: number;
};

function readJson(path: string): Record<string, unknown> {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  } catch {
    throw new Error(`Unable to load required JSON file: ${path}`);
  }
}

function redactUrl(value: string): string {
  return value.replace(/https?:\/\/[^/\s"'`]+/gi, "https://[REDACTED]");
}

function compactError(error: unknown): string {
  if (typeof error === "object" && error !== null) {
    const record = error as Record<string, unknown>;
    const candidate = record.shortMessage ?? record.reason ?? record.message;
    if (typeof candidate === "string") return redactUrl(candidate).slice(0, 240);
  }
  return redactUrl(String(error)).slice(0, 240);
}

export function loadInterfaces(): { name: string; iface: Interface }[] {
  const interfaces: { name: string; iface: Interface }[] = ABI_PATHS.map(([name, relativePath]) => {
    const artifact = readJson(resolve(ROOT, relativePath));
    if (!Array.isArray(artifact.abi)) throw new Error(`Missing ABI in ${relativePath}`);
    return { name, iface: new Interface(artifact.abi as InterfaceAbi) };
  });
  interfaces.push({ name: "FHE host errors", iface: new Interface(FHE_HOST_ERRORS) });
  interfaces.push({ name: "Solidity built-in errors", iface: new Interface([
    "error Error(string)",
    "error Panic(uint256)",
  ]) });
  return interfaces;
}

export function findRevertData(error: unknown): string | null {
  const seen = new Set<object>();
  const visit = (value: unknown, depth: number): string | null => {
    if (depth > 6 || value === null || value === undefined) return null;
    if (typeof value === "string") {
      return /^0x[0-9a-fA-F]{8,}$/.test(value) ? value : null;
    }
    if (typeof value !== "object" || seen.has(value)) return null;
    seen.add(value);
    const record = value as Record<string, unknown>;
    for (const key of ["data", "result", "returnData", "error", "info", "cause"]) {
      const found = visit(record[key], depth + 1);
      if (found) return found;
    }
    return null;
  };
  return visit(error, 0);
}

function printable(value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map(printable);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, printable(item)]),
    );
  }
  return value;
}

export function decodeRevert(data: string | null, interfaces: { name: string; iface: Interface }[]) {
  if (!data) return { selector: null, hcuClassification: null, decoded: [], unmatched: true };
  const selector = data.slice(0, 10).toLowerCase();
  const decoded: { name: string; args: unknown[]; sources: string[] }[] = [];
  for (const { name: source, iface } of interfaces) {
    try {
      const parsed = iface.parseError(data);
      if (!parsed) continue;
      const args = Array.from(parsed.args, printable);
      const existing = decoded.find((item) =>
        item.name === parsed.name && JSON.stringify(item.args) === JSON.stringify(args),
      );
      if (existing) existing.sources.push(source);
      else decoded.push({ name: parsed.name, args, sources: [source] });
    } catch {
      // Try the same selector against the remaining linked-contract and protocol ABIs.
    }
  }
  return {
    selector,
    hcuClassification: HCU_SELECTORS.get(selector) ?? null,
    decoded,
    unmatched: decoded.length === 0,
  };
}

export async function replayCallAtParentBlock(
  provider: Provider,
  tx: {
    from: string;
    to: string | null;
    data: string;
    value: bigint;
    gasLimit: bigint;
  },
  blockNumber: number,
  interfaces = loadInterfaces(),
) {
  const replayBlock = Math.max(0, blockNumber - 1);
  try {
    await provider.call({
      from: tx.from,
      to: tx.to ?? undefined,
      data: tx.data,
      value: tx.value,
      gasLimit: tx.gasLimit,
      blockTag: replayBlock,
    });
    return {
      method: "eth_call" as const,
      blockNumber: replayBlock,
      sameFromToDataValue: true,
      outcome: "succeeded" as const,
      revertData: null,
      ...decodeRevert(null, interfaces),
      message: null,
    };
  } catch (error) {
    const revertData = findRevertData(error);
    return {
      method: "eth_call" as const,
      blockNumber: replayBlock,
      sameFromToDataValue: true,
      outcome: "reverted" as const,
      revertData,
      ...decodeRevert(revertData, interfaces),
      message: compactError(error),
    };
  }
}

function paddedAddress(address: string): string {
  return `0x${address.toLowerCase().replace(/^0x/, "").padStart(64, "0")}`;
}

function fundingName(status: bigint | number): string {
  return FUNDING_STATUSES[Number(status)] ?? `UNKNOWN_${status.toString()}`;
}

export async function diagnoseTransaction(
  provider: Provider,
  transactionHash: string,
): Promise<void> {
  if (!/^0x[0-9a-fA-F]{64}$/.test(transactionHash)) {
    throw new Error("Transaction hash must be 32 bytes");
  }
  const tx = await provider.getTransaction(transactionHash);
  if (!tx) throw new Error("Transaction was not found by the configured RPC");
  const receipt = await provider.getTransactionReceipt(transactionHash);
  if (!receipt) throw new Error("Transaction receipt was not found");
  const interfaces = loadInterfaces();
  const block = await provider.getBlock(receipt.blockNumber);
  if (!block) throw new Error("Transaction block was not found");
  const replayBlock = receipt.blockNumber > 0 ? receipt.blockNumber - 1 : 0;
  const replayResult = await replayCallAtParentBlock(provider, tx, receipt.blockNumber, interfaces);

  const gasLimit = tx.gasLimit;
  const isSuccess = Number(receipt.status) === 1;
  const outOfGas = !isSuccess && receipt.gasUsed === gasLimit;
  const transactionReport = {
    hash: tx.hash,
    status: Number(receipt.status),
    failureKind: isSuccess ? "success" : outOfGas ? "out_of_gas" : "revert",
    outOfGas,
    blockNumber: receipt.blockNumber,
    blockTimestamp: block.timestamp,
    gasLimit: gasLimit.toString(),
    gasUsed: receipt.gasUsed.toString(),
    from: tx.from,
    to: tx.to,
    value: tx.value.toString(),
  };
  const replayReport = {
    ...replayResult,
  };

  try {
  const deployment = readJson(DEPLOYMENT_PATH) as DeploymentRecord;
  if (!deployment.gameAddress || !deployment.tokenAddress) {
    throw new Error("Deployment record needs gameAddress and tokenAddress");
  }
  const gameArtifact = readJson(GAME_ABI_PATH);
  const tokenArtifact = readJson(TOKEN_ABI_PATH);
  const game = new Contract(deployment.gameAddress, gameArtifact.abi as InterfaceAbi, provider);
  const token = new Contract(deployment.tokenAddress, tokenArtifact.abi as InterfaceAbi, provider);
  const latestBlock = await provider.getBlock("latest");
  if (!latestBlock) throw new Error("Unable to read the latest block");

  const stateResult = await game.getGameState(1n, { blockTag: latestBlock.number });
  const maxPlayers = Number(stateResult.maxPlayers ?? stateResult[2]);
  const seatRows: { seat: number; wallet: string; fundingStatus: string; fundingPending: boolean }[] = [];
  for (let seat = 0; seat < maxPlayers; seat++) {
    const result = await game.getSeat(1n, seat, { blockTag: latestBlock.number });
    const wallet = String(result.wallet ?? result[0]);
    const fundingStatus = BigInt(result.status ?? result[1]);
    seatRows.push({
      seat,
      wallet,
      fundingStatus: fundingName(fundingStatus),
      fundingPending: fundingStatus === 1n,
    });
  }

  let pending: unknown;
  try {
    const result = await game.getPendingDisclosure(1n, { blockTag: latestBlock.number });
    const kind = Number(result.kind ?? result[0]);
    pending = {
      kind,
      requestId: String(result.requestId ?? result[1]),
      handleCount: Number(result.handleCount ?? result[2]),
      isPending: kind !== 0,
    };
  } catch (error) {
    const revertData = findRevertData(error);
    pending = {
      readError: compactError(error),
      ...decodeRevert(revertData, interfaces),
    };
  }

  const players = [...new Set([
    ...seatRows.map((row) => row.wallet),
    tx.from,
  ].filter((address) => /^0x[0-9a-fA-F]{40}$/.test(address) &&
    address.toLowerCase() !== "0x0000000000000000000000000000000000000000"))].slice(0, 2);
  const operatorInterface = new Interface(tokenArtifact.abi as InterfaceAbi);
  const operatorEvent = operatorInterface.getEvent("OperatorSet");
  if (!operatorEvent) throw new Error("ERC7984 ABI is missing OperatorSet");
  const gameAddress = deployment.gameAddress;
  const fromBlock = Number(deployment.gameBlock ?? Math.max(0, receipt.blockNumber - 5_000));
  let operatorLogs: Awaited<ReturnType<Provider["getLogs"]>> = [];
  try {
    operatorLogs = await provider.getLogs({
      address: deployment.tokenAddress,
      fromBlock,
      toBlock: receipt.blockNumber,
      topics: [operatorEvent.topicHash, null, paddedAddress(gameAddress)],
    });
  } catch {
    operatorLogs = [];
  }

  const operatorEvents = new Map<string, { until: string; blockNumber: number; logIndex: number }>();
  for (const log of operatorLogs) {
    try {
      const parsed = operatorInterface.parseLog(log);
      if (!parsed) continue;
      const holder = String(parsed.args.holder).toLowerCase();
      const operator = String(parsed.args.operator).toLowerCase();
      if (operator !== gameAddress.toLowerCase()) continue;
      const previous = operatorEvents.get(holder);
      if (!previous || log.blockNumber > previous.blockNumber ||
          (log.blockNumber === previous.blockNumber && log.index > previous.logIndex)) {
        operatorEvents.set(holder, {
          until: String(parsed.args.until),
          blockNumber: log.blockNumber,
          logIndex: log.index,
        });
      }
    } catch {
      // Ignore unrelated or malformed token logs.
    }
  }

  const operatorRows = [];
  for (const player of players) {
    let activeAtFailureBlock: boolean | null = null;
    try {
      activeAtFailureBlock = await token.isOperator(player, gameAddress, {
        blockTag: receipt.blockNumber,
      });
    } catch {
      activeAtFailureBlock = null;
    }
    const event = operatorEvents.get(player.toLowerCase());
    const expiry = event ? BigInt(event.until) : null;
    operatorRows.push({
      player,
      isOperatorAtFailedBlock: activeAtFailureBlock,
      latestOperatorExpiry: expiry?.toString() ?? null,
      expiryBlockTimestamp: block.timestamp,
      expiryComparisonAtFailedBlock: expiry === null
        ? "not-found-in-OperatorSet-logs"
        : expiry >= BigInt(block.timestamp) ? "not-expired" : "expired",
    });
  }

  const phaseNumber = Number(stateResult.phase ?? stateResult[6]);
  const readOnlyState = {
      sampledAtBlock: latestBlock.number,
      gameId: "1",
      phase: PHASES[phaseNumber] ?? `UNKNOWN_${phaseNumber}`,
      phaseNumber,
      seatCount: Number(stateResult.seatCount ?? stateResult[1]),
      maxPlayers,
      seats: seatRows,
      pending,
      operators: operatorRows,
  };
  console.log(JSON.stringify({
    transaction: transactionReport,
    replay: replayReport,
    readOnlyState,
  }, null, 2));
  } catch (error) {
    console.log(JSON.stringify({
      transaction: transactionReport,
      replay: replayReport,
      readOnlyState: { readError: compactError(error) },
    }, null, 2));
  }
}

export function sanitizeDiagnosticError(error: unknown): string {
  return compactError(error);
}

export function getDiagnosticProvider(rpcUrl: string): JsonRpcProvider {
  return new JsonRpcProvider(rpcUrl);
}
