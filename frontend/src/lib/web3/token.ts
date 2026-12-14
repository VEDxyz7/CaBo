import { Contract, ZeroHash, getAddress, parseUnits } from "ethers";
import type { Provider } from "ethers";
import {
  assertSepoliaChainId,
  SEPOLIA_CHAIN_ID,
} from "./wallet";
import type { ConnectedWallet } from "./wallet";
import type { Handle } from "./contracts";
import { trackTransaction, type TransactionState } from "./lifecycle";
import type { TransactionResponse } from "ethers";
export interface TokenOperationOptions {
  beforeTransaction?: () => Promise<void>;
  onTransactionState?: (state: TransactionState) => void;
  onStep?: (step: "mint" | "reset-approval" | "approve" | "wrap" | "operator") => void;
}
async function sendTokenTransaction(options: TokenOperationOptions, step: Parameters<NonNullable<TokenOperationOptions["onStep"]>>[0], request: () => Promise<TransactionResponse>) {
  await options.beforeTransaction?.(); options.onStep?.(step);
  let hash: string | undefined, failure: string | undefined;
  await trackTransaction(request, state => {
    if (state.hash) hash = state.hash;
    if (state.stage === "error" || state.stage === "rejected") failure = state.message ?? "Test-token transaction interrupted.";
    options.onTransactionState?.(state);
  }, async () => undefined);
  if (failure || !hash) throw new Error(failure ?? "Test-token transaction was not confirmed.");
  return hash;
}

export const DEFAULT_OPERATOR_APPROVAL_SECONDS = 3600;
const ERC7984_INTERFACE_ID = "0x4958f2a4";
const MAX_OPERATOR_APPROVAL_SECONDS = DEFAULT_OPERATOR_APPROVAL_SECONDS;
const UINT48_MAX = (1n << 48n) - 1n;

const wrapperAbi = [
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function rate() view returns (uint256)",
  "function underlying() view returns (address)",
  "function supportsInterface(bytes4) view returns (bool)",
  "function confidentialBalanceOf(address) view returns (bytes32)",
  "function wrap(address,uint256)",
  "function setOperator(address,uint48)",
  "function isOperator(address,address) view returns (bool)",
  "function getConfidentialTokenAddress(address) view returns (bool,address)",
  "function isConfidentialTokenValid(address) view returns (bool)",
];

const underlyingAbi = [
  "function decimals() view returns (uint8)",
  "function mint(address,uint256)",
  "function approve(address,uint256) returns (bool)",
  "function allowance(address,address) view returns (uint256)",
];

export interface TokenConfiguration {
  readonly wrapperAddress: string;
  readonly underlyingAddress: string;
  readonly registryAddress: string;
}

export interface VerifiedTokenConfiguration extends TokenConfiguration {
  readonly decimals: number;
  readonly underlyingDecimals: number;
  readonly rate: bigint;
}

export interface MockTokenAcquisition {
  readonly amount: bigint;
  readonly mintTransactionHash: string;
  readonly approvalTransactionHash: string;
  readonly wrapTransactionHash: string;
  readonly resetApprovalTransactionHash?: string;
}

export interface UserDecryptHandleFn {
  (handle: Handle, contractAddress: string): Promise<bigint>;
}

function requireAddress(value: string, label: string): string {
  if (!/^0x[0-9a-fA-F]{40}$/.test(value)) {
    throw new Error(`${label} must be a 20-byte EVM address`);
  }
  return getAddress(value);
}

async function requireConnectedAccount(wallet: ConnectedWallet): Promise<void> {
  const signerAddress = await wallet.signer.getAddress();
  if (getAddress(signerAddress) !== getAddress(wallet.address)) {
    throw new Error("Connected signer does not match the selected wallet account");
  }
}

export function toTokenBaseUnits(amount: string, decimals: number): bigint {
  if (!Number.isSafeInteger(decimals) || decimals < 0 || decimals > 255) {
    throw new RangeError("Token decimals must be an integer from 0 to 255");
  }
  if (!/^[0-9]+(?:\.[0-9]+)?$/.test(amount)) {
    throw new TypeError("Token amount must be a non-negative decimal string");
  }

  const baseUnits = parseUnits(amount, decimals);
  if (baseUnits <= 0n) {
    throw new RangeError("Token amount must be greater than zero");
  }
  return baseUnits;
}

async function bufferedGasLimit(
  provider: Provider,
  estimateFn: (() => Promise<bigint>) | undefined,
  minGas: bigint,
): Promise<bigint> {
  let estimate = 0n;
  if (typeof estimateFn === "function") {
    try {
      estimate = BigInt(await estimateFn());
    } catch {
      estimate = 0n;
    }
  }
  const buffered = (estimate * 3n + 1n) / 2n;
  const target = buffered > minGas ? buffered : minGas;
  const block = await provider.getBlock("latest");
  if (block && block.gasLimit > 0n) {
    const cap = (block.gasLimit * 95n) / 100n;
    return target < cap ? target : cap;
  }
  return target;
}

export async function verifyTokenConfiguration(
  provider: Provider,
  configuration: TokenConfiguration,
): Promise<VerifiedTokenConfiguration> {
  assertSepoliaChainId((await provider.getNetwork()).chainId);
  const wrapperAddress = requireAddress(configuration.wrapperAddress, "Wrapper address");
  const underlyingAddress = requireAddress(configuration.underlyingAddress, "Underlying address");
  const registryAddress = requireAddress(configuration.registryAddress, "Registry address");

  for (const [address, label] of [
    [wrapperAddress, "cUSDTMock wrapper"],
    [underlyingAddress, "underlying token"],
    [registryAddress, "wrapper registry"],
  ] as const) {
    if ((await provider.getCode(address)) === "0x") {
      throw new Error(`No contract code at the configured ${label} address`);
    }
  }

  const wrapper = new Contract(wrapperAddress, wrapperAbi, provider);
  const underlying = new Contract(underlyingAddress, underlyingAbi, provider);
  const registry = new Contract(registryAddress, wrapperAbi, provider);
  const [symbol, decimalsValue, rateValue, reportedUnderlying, supportsERC7984, underlyingDecimalsValue] =
    await Promise.all([
      wrapper.symbol(),
      wrapper.decimals(),
      wrapper.rate(),
      wrapper.underlying(),
      wrapper.supportsInterface(ERC7984_INTERFACE_ID),
      underlying.decimals(),
    ]);

  const decimals = Number(decimalsValue);
  const underlyingDecimals = Number(underlyingDecimalsValue);
  const rate = BigInt(rateValue);
  if (symbol !== "cUSDTMock") {
    throw new Error(`Unexpected wrapper symbol: ${String(symbol)}`);
  }
  if (getAddress(String(reportedUnderlying)) !== underlyingAddress) {
    throw new Error("Wrapper underlying does not match the configured underlying address");
  }
  if (supportsERC7984 !== true) {
    throw new Error("Configured wrapper does not report ERC-7984 support");
  }
  if (!Number.isSafeInteger(decimals) || !Number.isSafeInteger(underlyingDecimals) || rate <= 0n) {
    throw new Error("Configured wrapper returned invalid decimals or rate");
  }

  const [registered, registryWrapper] = await registry.getConfidentialTokenAddress(
    underlyingAddress,
  );
  const registryValid = await registry.isConfidentialTokenValid(wrapperAddress);
  if (
    registered !== true ||
    getAddress(String(registryWrapper)) !== wrapperAddress ||
    registryValid !== true
  ) {
    throw new Error("Wrapper registry does not confirm the configured cUSDTMock");
  }

  return {
    wrapperAddress,
    underlyingAddress,
    registryAddress,
    decimals,
    underlyingDecimals,
    rate,
  };
}

export async function acquireMockTokens(
  wallet: ConnectedWallet,
  configuration: TokenConfiguration,
  wholeTokenAmount: string,
  options: TokenOperationOptions = {},
): Promise<MockTokenAcquisition> {
  await requireConnectedAccount(wallet);
  const verified = await verifyTokenConfiguration(wallet.provider, configuration);
  if (verified.rate !== 1n || verified.decimals !== verified.underlyingDecimals) {
    throw new Error(
      "Automatic mint-and-wrap requires a verified 1:1 wrapper rate and matching token decimals",
    );
  }

  const amount = toTokenBaseUnits(wholeTokenAmount, verified.decimals);
  const underlying = new Contract(verified.underlyingAddress, underlyingAbi, wallet.signer);
  const wrapper = new Contract(verified.wrapperAddress, wrapperAbi, wallet.signer);

  const mintGas = await bufferedGasLimit(
    wallet.provider,
    () => underlying.mint.estimateGas(wallet.address, amount),
    300_000n,
  );
  const mintTransactionHash = await sendTokenTransaction(options, "mint", () => underlying.mint(wallet.address, amount, { gasLimit: mintGas, chainId: SEPOLIA_CHAIN_ID }));

  const currentAllowance = BigInt(
    await underlying.allowance(wallet.address, verified.wrapperAddress),
  );
  let resetApprovalTransactionHash: string | undefined;
  if (currentAllowance !== 0n) {
    const resetGas = await bufferedGasLimit(
      wallet.provider,
      () => underlying.approve.estimateGas(verified.wrapperAddress, 0n),
      300_000n,
    );
    resetApprovalTransactionHash = await sendTokenTransaction(options, "reset-approval", () => underlying.approve(verified.wrapperAddress, 0n, { gasLimit: resetGas, chainId: SEPOLIA_CHAIN_ID }));
  }

  const approveGas = await bufferedGasLimit(
    wallet.provider,
    () => underlying.approve.estimateGas(verified.wrapperAddress, amount),
    300_000n,
  );
  const approvalTransactionHash = await sendTokenTransaction(options, "approve", () => underlying.approve(verified.wrapperAddress, amount, { gasLimit: approveGas, chainId: SEPOLIA_CHAIN_ID }));

  const wrapGas = await bufferedGasLimit(
    wallet.provider,
    () => wrapper.wrap.estimateGas(wallet.address, amount),
    1_500_000n,
  );
  const wrapTransactionHash = await sendTokenTransaction(options, "wrap", () => wrapper.wrap(wallet.address, amount, { gasLimit: wrapGas, chainId: SEPOLIA_CHAIN_ID }));

  return {
    amount,
    mintTransactionHash,
    approvalTransactionHash,
    wrapTransactionHash,
    ...(resetApprovalTransactionHash === undefined ? {} : { resetApprovalTransactionHash }),
  };
}

export async function grantGameOperatorApproval(
  wallet: ConnectedWallet,
  configuration: TokenConfiguration,
  gameAddressValue: string,
  approvalSeconds = DEFAULT_OPERATOR_APPROVAL_SECONDS,
  options: TokenOperationOptions = {},
): Promise<{ readonly expiresAt: bigint; readonly transactionHash: string }> {
  await requireConnectedAccount(wallet);
  const verified = await verifyTokenConfiguration(wallet.provider, configuration);
  const gameAddress = requireAddress(gameAddressValue, "Game address");
  if (
    !Number.isSafeInteger(approvalSeconds) ||
    approvalSeconds < 1 ||
    approvalSeconds > MAX_OPERATOR_APPROVAL_SECONDS
  ) {
    throw new RangeError(
      `Operator approval must be between 1 and ${MAX_OPERATOR_APPROVAL_SECONDS} seconds`,
    );
  }
  if ((await wallet.provider.getCode(gameAddress)) === "0x") {
    throw new Error("No deployed game contract at the configured address");
  }

  const latestBlock = await wallet.provider.getBlock("latest");
  if (latestBlock === null) {
    throw new Error("Unable to read the latest Sepolia block timestamp");
  }
  const expiresAt = BigInt(latestBlock.timestamp + approvalSeconds);
  if (expiresAt > UINT48_MAX) {
    throw new RangeError("Operator approval expiry exceeds uint48");
  }

  const wrapper = new Contract(verified.wrapperAddress, wrapperAbi, wallet.signer);
  const operatorGas = await bufferedGasLimit(
    wallet.provider,
    () => wrapper.setOperator.estimateGas(gameAddress, expiresAt),
    300_000n,
  );
  const transactionHash = await sendTokenTransaction(options, "operator", () => wrapper.setOperator(gameAddress, expiresAt, { gasLimit: operatorGas, chainId: SEPOLIA_CHAIN_ID }));
  if ((await wrapper.isOperator(wallet.address, gameAddress)) !== true) {
    throw new Error("The wrapper did not confirm the game operator approval");
  }
  return { expiresAt, transactionHash };
}

export async function readConfidentialTokenBalance(
  wallet: ConnectedWallet,
  configuration: TokenConfiguration,
  userDecryptBalance: UserDecryptHandleFn,
): Promise<{ readonly handle: Handle; readonly balance: bigint; readonly decimals: number }> {
  await requireConnectedAccount(wallet);
  const verified = await verifyTokenConfiguration(wallet.provider, configuration);
  const wrapper = new Contract(verified.wrapperAddress, wrapperAbi, wallet.provider);
  const handle = String(await wrapper.confidentialBalanceOf(wallet.address)) as Handle;
  const balance = handle === ZeroHash ? 0n : await userDecryptBalance(handle, verified.wrapperAddress);
  return { handle, balance, decimals: verified.decimals };
}

export async function readGameOperatorStatus(provider: Provider, configuration: TokenConfiguration, owner: string, game: string): Promise<boolean> {
  assertSepoliaChainId((await provider.getNetwork()).chainId);
  return Boolean(await new Contract(configuration.wrapperAddress, wrapperAbi, provider).isOperator(getAddress(owner), getAddress(game)));
}

export { SEPOLIA_CHAIN_ID };
