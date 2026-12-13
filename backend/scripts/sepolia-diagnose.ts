import {
  diagnoseTransaction,
  getDiagnosticProvider,
  sanitizeDiagnosticError,
} from "./sepolia-diagnose-core";

async function main(): Promise<void> {
  const transactionHash = process.argv[2];
  if (!transactionHash) {
    throw new Error("Usage: npm run sepolia:diagnose -- <txHash>");
  }
  const rpcUrl = process.env.SEPOLIA_RPC_URL;
  if (!rpcUrl) throw new Error("SEPOLIA_RPC_URL is required");
  if (!/^https?:\/\//i.test(rpcUrl)) throw new Error("SEPOLIA_RPC_URL must be HTTP or HTTPS");
  const provider = getDiagnosticProvider(rpcUrl);
  try {
    const network = await provider.getNetwork();
    if (network.chainId !== 11155111n) {
      throw new Error(`Expected Sepolia chain 11155111, received ${network.chainId}`);
    }
    await diagnoseTransaction(provider, transactionHash);
  } finally {
    provider.destroy();
  }
}

main().catch((error: unknown) => {
  console.error(sanitizeDiagnosticError(error));
  process.exitCode = 1;
});
