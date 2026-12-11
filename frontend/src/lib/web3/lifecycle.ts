import type { TransactionResponse } from "ethers";
export type TransactionState = { stage: "idle" | "wallet" | "submitted" | "confirmed" | "rejected" | "error"; hash?: string; message?: string };
/** Infrastructure only. No live action is wired to this runner until the scope/deployment gates clear. */
export async function trackTransaction(request: () => Promise<TransactionResponse>, update: (state: TransactionState) => void, refresh: () => Promise<void>): Promise<void> {
  update({ stage: "wallet" });
  try {
    const transaction = await request();
    update({ stage: "submitted", hash: transaction.hash });
    const receipt = await transaction.wait(1);
    if (!receipt || receipt.status !== 1) throw new Error("Transaction did not confirm successfully.");
    await refresh();
    update({ stage: "confirmed", hash: transaction.hash });
  } catch (error) {
    const rejected = typeof error === "object" && error !== null && "code" in error && (error.code === 4001 || error.code === "ACTION_REJECTED");
    update({ stage: rejected ? "rejected" : "error", message: rejected ? "Wallet request rejected. No confirmed move was made." : "Unable to confirm this operation. Refresh the contract before retrying." });
  }
}
