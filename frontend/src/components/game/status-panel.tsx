import type { Lifecycle } from "@/game/types";
import { Icon } from "../ui/icon";
const labels: Record<Lifecycle, string> = { idle: "Ready for your move", wallet: "Awaiting wallet confirmation", submitted: "Transaction submitted", confirmed: "Transaction confirmed", computing: "Encrypted computation pending", "private-decryption": "Private decryption pending", disclosure: "Public disclosure pending", validation: "Snap validation pending", "final-reveal": "Final reveal pending", timeout: "Timeout · resolution required", rejected: "Request rejected", recovery: "Recovery required" };
export function StatusPanel({ status, simulated = true }: { status: Lifecycle; simulated?: boolean }) {
  return <div className={`operation-status status-${status}`} role="status"><Icon name={status === "rejected" || status === "recovery" ? "info" : status === "idle" || status === "confirmed" ? "check" : "layers"}/><span>{labels[status]}{simulated && status !== "idle" && <small>Simulated state · no transaction or decryption performed</small>}</span>{!["idle", "rejected", "confirmed", "recovery", "timeout"].includes(status) && <span className="spinner" aria-hidden="true"/>}</div>;
}
