import { Contract, getAddress, parseUnits } from "ethers";
import type { BrowserProvider } from "ethers";
import {
  DEFAULT_OPERATOR_APPROVAL_SECONDS,
  assertSepoliaChainId,
  SEPOLIA_CHAIN_ID,
} from "./wallet";
import type { ConnectedWallet } from "./wallet";

const ERC7984_INTERFACE_ID = "0x4958f2a4";
const MAX_OPERATOR_APPROVAL_SECONDS = DEFAULT_OPERATOR_APPROVAL_SECONDS;
const UINT48_MAX = (1n << 48n) - 1n;

const wrapperAbi = [
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function rate() view returns (uint256)",
  "function underlying() view returns (address)",
  "function supportsInterface(bytes4) view returns (bool)",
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

function requireAddress(value: string, label: string): string {
  if (!/^0x[0-9a-fA-F]{40}$/.test(value)) {
    throw new Error(`${label} must be a 20-byte EVM address`);
  }
  return getAddress(value);
}

function requireConnectedAccount(wallet: ConnectedWallet): Promise<void> {
  return wallet.signer.getAddress().then((signerAddress) => {
    if (getAddress(signerAddress) !== getAddress(wallet.address)) {
      throw new Error("Connected signer does not match the selected wallet account");
    }
  });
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

export async function verifyTokenConfiguration(
  provider: BrowserProvider,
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
  const mintTransaction = await underlying.mint(wallet.address, amount);
  const mintTransactionHash = await waitForSuccess(mintTransaction);

  const currentAllowance = BigInt(
    await underlying.allowance(wallet.address, verified.wrapperAddress),
  );
  let resetApprovalTransactionHash: string | undefined;
  if (currentAllowance !== 0n) {
    const resetTransaction = await underlying.approve(verified.wrapperAddress, 0n);
    resetApprovalTransactionHash = await waitForSuccess(resetTransaction);
  }

  const approvalTransaction = await underlying.approve(verified.wrapperAddress, amount);
  const approvalTransactionHash = await waitForSuccess(approvalTransaction);
  const wrapTransaction = await wrapper.wrap(wallet.address, amount);
  const wrapTransactionHash = await waitForSuccess(wrapTransaction);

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
  const approvalTransaction = await wrapper.setOperator(gameAddress, expiresAt);
  const transactionHash = await waitForSuccess(approvalTransaction);
  if ((await wrapper.isOperator(wallet.address, gameAddress)) !== true) {
    throw new Error("The wrapper did not confirm the game operator approval");
  }
  return { expiresAt, transactionHash };
}

async function waitForSuccess(transaction: {
  readonly hash: string;
  wait(): Promise<{ readonly status: number | null } | null>;
}): Promise<string> {
  const receipt = await transaction.wait();
  if (receipt === null || receipt.status !== 1) {
    throw new Error(`Transaction ${transaction.hash} was not confirmed successfully`);
  }
  return transaction.hash;
}

export { SEPOLIA_CHAIN_ID };
