import { toBeHex, zeroPadValue, type Log, type Provider } from "ethers";
import { SEPOLIA_DEPLOYMENT } from "@/lib/web3/config";
import { gameInterface, type ConfirmedGame, type Handle } from "@/lib/web3/contracts";

/** Rebuild viewer grants/Queen continuation and transfer actor from the ABI's actual events.
 * Event metadata is encrypted/public; it never contains cached private plaintext. */
export function createLiveContextReader(provider: Provider, address: string) {
  let gameKey = "", scanned = SEPOLIA_DEPLOYMENT.gameBlock - 1;
  let logs: Log[] = [];
  let range = 2000, generation = 0;
  return async (game: ConfirmedGame, viewer: string): Promise<NonNullable<ConfirmedGame["liveContext"]>> => {
    // Lobby funding comes from getters; private grants/claims do not exist before start.
    if (game.phase === "LOBBY") return contextFromLogs([], viewer, game);
    if (gameKey !== game.gameId.toString() || game.blockNumber < scanned) {
      gameKey = game.gameId.toString(); scanned = SEPOLIA_DEPLOYMENT.gameBlock - 1; logs = [];
      generation++;
    }
    const currentGeneration = generation;
    // Keep the last two blocks replaceable so recent reorgs do not duplicate event context.
    const from = Math.max(SEPOLIA_DEPLOYMENT.gameBlock, scanned - 1);
    const next = logs.filter(log => log.blockNumber < from);
    for (let start = from; start <= game.blockNumber;) {
      const size = Math.min(range, game.blockNumber - start + 1);
      try {
        next.push(...await provider.getLogs({ address, topics: [null, zeroPadValue(toBeHex(game.gameId), 32)], fromBlock: start, toBlock: start + size - 1 }));
        start += size;
      } catch (error) {
        const smaller = smallerLogRange(error, size);
        if (smaller === null) throw error;
        range = Math.min(range, smaller);
      }
    }
    next.sort((a, b) => a.blockNumber - b.blockNumber || a.index - b.index);
    // Concurrent polling/actions must not replace another game's cache or rewind it.
    if (generation === currentGeneration && game.blockNumber >= scanned) { logs = next; scanned = game.blockNumber; }
    return contextFromLogs(next, viewer, game);
  };
}
function smallerLogRange(error: unknown, size: number): number | null {
  if (size <= 1) return null;
  const messages = (value: unknown, depth = 0): string => {
    if (typeof value === "string") return value;
    if (!value || typeof value !== "object" || depth > 4) return "";
    const row = value as Record<string, unknown>;
    return ["message", "shortMessage", "responseBody", "body", "info", "error"].map(key => messages(row[key], depth + 1)).join(" ");
  };
  const message = messages(error);
  if (!/ranges? over [\d,]+ blocks|block range.*(?:limit|exceed|large|support)|limited to [\d,]+ blocks|too many (?:results|logs)|query returned more than|response size exceeded/i.test(message)) return null;
  const limit = /(?:ranges? over|limited to) ([\d,]+) blocks/i.exec(message);
  const advertised = limit ? Number(limit[1].replaceAll(",", "")) : 0;
  return advertised > 0 && advertised < size ? advertised : Math.max(1, Math.floor(size / 2));
}
export function contextFromLogs(logs: readonly Pick<Log, "topics" | "data" | "transactionHash">[], viewer: string, game?: ConfirmedGame): NonNullable<ConfirmedGame["liveContext"]> {
  const claimedSeats = new Set<number>();
  const authorizations = new Map<string, { handle: Handle; instanceId: string }>();
  let currentPeek: { handle: Handle; instanceId: string }[] = [];
  const drawInstances = new Set<string>();
  const viewerSeat = game?.seats.find(seat => seat.wallet.toLowerCase() === viewer.toLowerCase())?.seat;
  let queenPairReady = false;
  let transferSeat: number | undefined;
  let pairTx = "", pairCount = 0;
  for (const log of logs) {
    let event;
    try { event = gameInterface.parseLog({ topics: [...log.topics], data: log.data }); } catch { continue; }
    if (!event) continue;
    if (game && event.args.gameId !== game.gameId) continue;
    if (["DiscardPublished", "PowerResolved", "CardDrawn", "TurnSkipped"].includes(event.name)) { queenPairReady = false; pairCount = 0; pairTx = ""; if (event.name !== "PowerResolved") currentPeek = []; }
    if (event.name === "CardDrawn" && Number(event.args.seat) === viewerSeat) drawInstances.add(String(event.args.instanceId));
    if (event.name === "CardResampled" && Number(event.args.seat) === viewerSeat && Number(event.args.slot) === 255) drawInstances.add(String(event.args.newInstanceId));
    if (event.name === "ViewAuthorized" && String(event.args.viewer).toLowerCase() === viewer.toLowerCase()) {
      const grant = { handle: String(event.args.handle) as Handle, instanceId: String(event.args.instanceId) };
      authorizations.set(`${grant.handle}:${grant.instanceId}`, grant);
      currentPeek.push(grant);
      if (pairTx !== log.transactionHash) { pairCount = 0; pairTx = log.transactionHash; }
      queenPairReady = ++pairCount === 2;
    }
    if (event.name === "PayoutClaimed") claimedSeats.add(Number(event.args.seat));
    if (event.name === "SnapTransferRequested") transferSeat = Number(event.args.snapperSeat);
    if (event.name === "SnapTransferCompleted") transferSeat = undefined;
  }
  for (const seat of game?.seats ?? []) for (const slot of seat.slots) if (slot.occupied && drawInstances.has(String(slot.instanceId))) {
    authorizations.set(`${slot.handle}:${slot.instanceId}`, { handle: slot.handle, instanceId: String(slot.instanceId) });
  }
  const player = game?.seats.find(seat => seat.seat === viewerSeat);
  const visibleAuthorizations = game?.phase === "INITIAL_PEEK" && player && !player.ready
    ? [...authorizations.values()].filter(grant => player.slots.some(slot => slot.occupied && (slot.slot === 2 || slot.slot === 3) && slot.handle === grant.handle && String(slot.instanceId) === grant.instanceId))
    : game && ["CARD_POWER", "NORMAL_SNAP"].includes(game.phase) && game.activeSeat === viewerSeat ? currentPeek : [];
  return { viewer, claimedSeats: [...claimedSeats], visibleAuthorizations, authorizations: [...authorizations.values()], queenPairReady, ...(transferSeat === undefined ? {} : { transferSeat }) };
}
