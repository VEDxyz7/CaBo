import type { ConnectedWallet } from "@/lib/web3/wallet";
import { gameInterface, readConfirmedGame, type ConfirmedGame, type Handle } from "@/lib/web3/contracts";
import { readLiveConfig } from "@/lib/web3/config";
import { verifyMultiplayerDeployment, demoTokenConfiguration, type MultiplayerCapability } from "@/lib/web3/multiplayer-policy";
import { createZamaFheClient, type ZamaFheClient } from "@/lib/web3/zama";
import { createDecryptionGateway } from "@/lib/web3/fhe";
import { createLiveLobbyAdapter, type AutoResolveProgress, type LiveTxResult } from "@/game/adapters/live";
import { createLiveContextReader } from "@/game/adapters/live-context";
import { assertAction, timeoutEligible, viewerSeat, type MultiplayerAction } from "@/game/adapters/multiplayer-actions";
import { acquireMockTokens, grantGameOperatorApproval, readConfidentialTokenBalance, readGameOperatorStatus, type TokenOperationOptions } from "@/lib/web3/token";
import type { TransactionState } from "@/lib/web3/lifecycle";
import demoPolicy from "@/lib/web3/multiplayer-policy.json";
import type { Selection } from "@/game/types";

export type MultiplayerStage = "idle" | "checking" | "wallet" | "submitted" | "confirming" | "computing" | "decrypting" | "private-decryption" | "resolving" | "synchronizing" | "done" | "failed" | "rejected";
export const MULTIPLAYER_PROGRESS: Record<MultiplayerStage, string> = {
  idle: "Ready", checking: "Checking deployment compatibility", wallet: "Waiting for wallet confirmation", submitted: "Transaction submitted", confirming: "Waiting for transaction confirmation", computing: "Waiting for FHE processing", decrypting: "Waiting for public decryption", "private-decryption": "Waiting for authorized private decryption", resolving: "Resolving the action", synchronizing: "Synchronizing game state", done: "Action completed", failed: "Action interrupted · synchronize before retrying", rejected: "Wallet request rejected",
};
export interface MultiplayerState {
  capability: MultiplayerCapability | null; game: ConfirmedGame | null;
  stage: MultiplayerStage; busy: boolean; stale: boolean; error: string; txHash?: string;
  privateCards: ReadonlyMap<Handle, bigint>;
  demo?: { operatorApproved?: boolean; balance?: bigint; step?: string };
}
export interface SessionDependencies {
  verify?: () => Promise<MultiplayerCapability>;
  read?: (gameId: bigint) => Promise<ConfirmedGame>;
  context?: (game: ConfirmedGame, viewer: string) => Promise<NonNullable<ConfirmedGame["liveContext"]>>;
  fhe?: ZamaFheClient;
  tokenOperations?: {
    acquire: typeof acquireMockTokens; approve: typeof grantGameOperatorApproval;
    balance: typeof readConfidentialTokenBalance; operator: typeof readGameOperatorStatus;
  };
}
/** One wallet/game session; all decisions stay in Solidity. Test dependencies are never URL/env flags. */
export class MultiplayerSession {
  private state: MultiplayerState = { capability: null, game: null, stage: "idle", busy: false, stale: false, error: "", privateCards: new Map() };
  private listeners = new Set<() => void>();
  private active = true;
  private readRevision = 0;
  private lastAutomaticTimeout = "";
  private readonly adapter;
  private readonly fhe;
  private readonly tokenOperations;
  private readonly address = readLiveConfig({}).gameAddress!;
  private readonly contextReader;
  private readonly journalKey;
  private transactionGameId: bigint | null | undefined;
  constructor(readonly wallet: ConnectedWallet, private readonly deps: SessionDependencies = {}) {
    this.tokenOperations = deps.tokenOperations ?? { acquire: acquireMockTokens, approve: grantGameOperatorApproval, balance: readConfidentialTokenBalance, operator: readGameOperatorStatus };
    this.journalKey = `cabo-pending:11155111:${this.address}:${wallet.address.toLowerCase()}`;
    this.contextReader = deps.context ?? createLiveContextReader(wallet.provider, this.address);
    this.fhe = deps.fhe ?? createZamaFheClient({ wallet, onPrivateProgress: stage => this.patch({ stage: stage === "wallet" ? "wallet" : "private-decryption" }) });
    this.adapter = createLiveLobbyAdapter({ wallet, fheClient: this.fhe, disableAbandonment: true,
      beforeTransaction: async () => { this.assertActive(); await this.requireCompatible(); this.assertActive(); },
      onTransactionState: this.transactionUpdate,
    });
  }
  private transactionUpdate = (tx: TransactionState) => {
        this.assertActive();
        if (tx.stage === "wallet") this.patch({ stage: "wallet" });
        if (tx.stage === "submitted") {
          this.patch({ stage: "submitted", txHash: tx.hash });
          queueMicrotask(() => { if (this.state.stage === "submitted") this.patch({ stage: "confirming" }); });
          this.savePending(tx.hash);
        }
        if (tx.stage === "confirmed") { this.savePending(); this.patch({ stage: "synchronizing" }); }
        if (tx.stage === "rejected" || tx.stage === "error") this.patch({ stage: tx.stage === "rejected" ? "rejected" : "failed" });
  };
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  dispose() { this.active = false; this.readRevision++; this.state = { ...this.state, privateCards: new Map(), demo: undefined }; this.listeners.clear(); }
  returnToLobby() {
    if (this.state.busy || this.pending()) return;
    this.readRevision++;
    this.patch({ game: null, privateCards: new Map(), stage: "idle", error: "", stale: false, txHash: undefined });
  }
  clearPrivate() { this.patch({ privateCards: new Map() }); }
  offline() { this.readRevision++; this.patch({ stale: true, privateCards: new Map(), demo: undefined, error: "Connection interrupted. Reconnect to synchronize confirmed state." }); }
  private assertActive() { if (!this.active) throw new Error("Wallet session changed."); }
  private patch(update: Partial<MultiplayerState>) {
    if (!this.active) return;
    this.state = { ...this.state, ...update }; this.listeners.forEach(listener => listener());
  }
  private savePending(hash?: string) {
    try { if (hash) localStorage.setItem(this.journalKey, JSON.stringify({ hash, gameId: this.transactionGameId === undefined ? this.state.game?.gameId.toString() ?? null : this.transactionGameId?.toString() ?? null })); else localStorage.removeItem(this.journalKey); } catch { /* Chain pending phases still permit recovery without storage. */ }
  }
  private pending(): { hash: string; gameId: string | null } | null {
    try {
      const value = JSON.parse(localStorage.getItem(this.journalKey) ?? "null");
      return value && /^0x[0-9a-f]{64}$/i.test(value.hash) ? value : null;
    } catch { return null; }
  }
  private async requireCompatible() {
    const capability = await (this.deps.verify?.() ?? verifyMultiplayerDeployment(this.wallet.provider));
    this.assertActive(); this.patch({ capability });
    if (!capability.enabled) throw new Error(capability.reason);
  }
  async check() {
    try { this.patch({ stage: "checking" }); await this.requireCompatible(); await this.refreshDemoOperator(); this.patch({ stage: "idle", error: "" }); }
    catch { this.patch({ stage: "idle", error: this.state.capability?.reason ?? "Unable to verify deployment. Check Sepolia connectivity." }); }
  }
  async refresh(gameId: bigint): Promise<ConfirmedGame> {
    this.assertActive(); const revision = ++this.readRevision;
    if (!this.state.busy) this.patch({ stage: "synchronizing" });
    try {
      const game = await (this.deps.read?.(gameId) ?? readConfirmedGame(this.wallet.provider, this.address, gameId, this.wallet.address));
      game.liveContext = await this.contextReader(game, this.wallet.address);
      if (!this.active || revision !== this.readRevision) return game;
      const changedGame = this.state.game?.gameId !== gameId;
      this.patch({ game, stale: false, error: "", ...(!this.state.busy ? { stage: "idle" as const } : {}), ...(changedGame || this.state.game?.phase !== game.phase || this.state.game?.activeSeat !== game.activeSeat ? { privateCards: new Map() } : {}) });
      return game;
    } catch {
      if (revision === this.readRevision) this.patch({ stale: true, ...(!this.state.busy ? { stage: "failed" as const } : {}), privateCards: new Map(), error: "Unable to synchronize this game. Check Sepolia connectivity and retry." });
      throw new Error("Confirmed game synchronization failed.");
    }
  }
  private progress = (progress: AutoResolveProgress) => {
    // Wallet/receipt timing comes from the actual transaction callback, not the legacy late "confirming" event.
    if (progress.stage === "decrypting") this.patch({ stage: "decrypting" });
    if (progress.stage === "resolving") this.patch({ stage: "resolving" });
    if (progress.stage === "failed" && this.state.stage !== "rejected") this.patch({ stage: "failed" });
  };
  private async exclusive(work: () => Promise<void>) {
    if (this.state.busy) return false;
    this.assertActive(); this.patch({ busy: true, stage: "checking", error: "" });
    try {
      if (this.pending()) throw new Error("A submitted transaction needs recovery first.");
      await this.requireCompatible(); this.assertActive();
      await work(); this.assertActive(); this.patch({ stage: "done" }); return true;
    } catch {
      const operationError = this.state.error;
      this.patch({ stage: this.state.stage === "rejected" ? "rejected" : "failed", error: operationError || (this.state.capability?.enabled ? "The operation was interrupted or the game changed. Synchronize, then resume pending FHE or retry the current action. Submitted transactions are never automatically sent again." : this.state.capability?.reason ?? "Deployment verification failed.") });
      const message = this.state.error;
      if (this.state.game && !this.pending()) {
        try { await this.refresh(this.state.game.gameId); } catch { /* Keep safe failure state. */ }
      }
      this.patch({ error: message });
      return false;
    } finally { this.transactionGameId = undefined; this.patch({ busy: false }); }
  }
  async create(maxPlayers: number): Promise<bigint | null> {
    let id: bigint | null = null;
    await this.exclusive(async () => {
      if (![2, 3, 4].includes(maxPlayers)) throw new Error("Invalid seat count.");
      this.transactionGameId = null;
      const stake = this.state.capability?.mode === "mock-token" ? this.state.capability.stakeBaseUnits : 0n;
      if (stake === undefined) throw new Error("Demo stake is not configured.");
      const result = await this.adapter.createGame(stake, maxPlayers, 2);
      if (result.gameId === null) throw new Error("GameCreated was not found; synchronize before retrying.");
      id = result.gameId; this.patch({ stage: "synchronizing" }); await this.refresh(id);
    });
    return id;
  }
  async act(id: MultiplayerAction, selections: readonly Selection[] = []) {
    return this.exclusive(async () => {
      const previous = this.state.game;
      if (!previous || this.state.stale) throw new Error("Load a confirmed game first.");
      const game = await this.refresh(previous.gameId);
      if (id === "snap" && game.discardVersion !== previous.discardVersion) throw new Error("Snap target changed.");
      assertAction(game, this.wallet.address, id, selections);
      this.transactionGameId = game.gameId;
      const gameId = game.gameId, a = selections[0], b = selections[1];
      const ownSeat = viewerSeat(game, this.wallet.address)?.seat;
      let run: (() => Promise<LiveTxResult>) | undefined;
      switch (id) {
        case "join": {
          if (this.state.capability?.mode === "mock-token" && !await this.refreshDemoOperator()) {
            this.patch({ error: "Approve the one-hour demo-game operator before joining. Use only the configured mock tokens." });
            throw new Error("Demo operator is not authorized.");
          }
          run = () => this.adapter.joinGame(gameId); break;
        }
        case "funding":
          for (const seat of game.seats.filter(seat => seat.fundingStatus === 1)) {
            if (await this.adapter.readSeatFundingStatus(gameId, seat.seat) === "PENDING") {
              this.patch({ stage: "decrypting" }); await this.adapter.confirmFunding(gameId, seat.seat);
            }
          }
          break;
        case "leave": run = () => this.adapter.leaveLobby(gameId); break;
        case "claim": run = () => this.adapter.claimPayout(gameId); break;
        case "refund": run = () => this.adapter.claimRefund(gameId); break;
        case "start": run = () => this.adapter.startGame(gameId); break;
        case "deal": run = () => this.adapter.dealBatch(gameId); break;
        case "ready": this.clearPrivate(); run = () => this.adapter.markReady(gameId); break;
        case "draw": run = () => this.adapter.drawCard(gameId); break;
        case "discard": run = () => this.adapter.discardCard(gameId); break;
        case "replace": run = () => this.adapter.replaceCard(gameId, a.slot, Number(a.instanceId)); break;
        case "peek-own": run = () => this.adapter.peekOwnCard(gameId, a.slot, Number(a.instanceId)); break;
        case "peek-opponent": run = () => this.adapter.peekOpponentCard(gameId, a.seat, a.slot, Number(a.instanceId)); break;
        case "blind-swap": case "queen-peek": run = () => this.adapter[id === "blind-swap" ? "blindSwap" : "queenPeek"](gameId, a.seat, a.slot, Number(a.instanceId), b.seat, b.slot, Number(b.instanceId)); break;
        case "queen-swap": run = () => this.adapter.queenSwap(gameId); break;
        case "skip": run = () => this.adapter.skipPower(gameId); break;
        case "snap": run = () => this.adapter[a.seat === ownSeat ? "snapOwnCard" : "snapOpponentCard"](gameId, a.seat, a.slot, Number(a.instanceId), Number(game.discardVersion)); break;
        case "transfer": run = () => this.adapter.transferSnappedCard(gameId, a.slot, Number(a.instanceId)); break;
        case "cabo": run = () => this.adapter.callCabo(gameId); break;
        case "continue": run = () => this.adapter.endTurn(gameId); break;
        case "timeout": run = () => this.adapter.submitExpiredTimeout(gameId); break;
        case "resume": await this.adapter.resumePending(gameId, this.progress); break;
        case "reveal": await this.adapter.resolveAllFinalRevealChunks(gameId, this.progress, async () => { await this.refresh(gameId); }); break;
      }
      if (run) await this.adapter.executeWithAutoResolve(gameId, id, run, this.progress);
      this.patch({ stage: "synchronizing" });
      let updated = await this.refresh(gameId);
      if (id === "join" && this.state.capability?.mode === "mock-token") {
        const seat = viewerSeat(updated, this.wallet.address);
        if (seat?.fundingStatus === 1) {
          this.patch({ stage: "decrypting" });
          await this.adapter.confirmFunding(gameId, seat.seat);
          updated = await this.refresh(gameId);
        }
      }
      if ((id === "join" || id === "funding") && viewerSeat(updated, this.wallet.address)?.fundingStatus === 3) {
        this.patch({ error: "Test-token funding was rejected. Leave this lobby, get demo tokens and rejoin; no real funds are involved." });
        throw new Error("Demo funding rejected.");
      }
      if (["join", "claim", "refund", "leave"].includes(id) && this.state.demo) this.patch({ demo: { ...this.state.demo, balance: undefined } });
      // Deal one seat per FHE batch, preserving resumability and explicit adapter gas limits.
      if (id === "start" || id === "deal") {
        for (let seat = 0; updated.phase === "DEALING" && seat < updated.maxPlayers; seat++) {
          await this.adapter.executeWithAutoResolve(gameId, "dealBatch", () => this.adapter.dealBatch(gameId), this.progress);
          updated = await this.refresh(gameId);
        }
      }
      if (updated.phase === "FINAL_REVEAL" && id !== "reveal") {
        await this.adapter.resolveAllFinalRevealChunks(gameId, this.progress, async () => { await this.refresh(gameId); });
        await this.refresh(gameId);
      }
    });
  }
  private tokenOptions(): TokenOperationOptions {
    return {
      beforeTransaction: async () => { this.assertActive(); await this.requireCompatible(); this.assertActive(); },
      onTransactionState: this.transactionUpdate,
      onStep: step => this.patch({ demo: { ...this.state.demo, step } }),
    };
  }
  private async refreshDemoOperator(): Promise<boolean> {
    if (this.state.capability?.mode !== "mock-token") return false;
    const operatorApproved = await this.tokenOperations.operator(this.wallet.provider, demoTokenConfiguration(), this.wallet.address, this.address);
    this.patch({ demo: { ...this.state.demo, operatorApproved } });
    return operatorApproved;
  }
  async getDemoTokens() {
    return this.exclusive(async () => {
      if (this.state.capability?.mode !== "mock-token") throw new Error("Mock-token mode is required.");
      this.transactionGameId = null;
      await this.tokenOperations.acquire(this.wallet, demoTokenConfiguration(), demoPolicy.demoMintWholeTokens, this.tokenOptions());
      this.patch({ demo: { ...this.state.demo, balance: undefined, step: undefined } });
    });
  }
  async approveDemoOperator() {
    return this.exclusive(async () => {
      if (this.state.capability?.mode !== "mock-token") throw new Error("Mock-token mode is required.");
      this.transactionGameId = null;
      await this.tokenOperations.approve(this.wallet, demoTokenConfiguration(), this.address, 3600, this.tokenOptions());
      await this.refreshDemoOperator(); this.patch({ demo: { ...this.state.demo, step: undefined } });
    });
  }
  async viewDemoBalance() {
    if (this.state.busy) return false;
    this.patch({ busy: true, stage: "private-decryption", error: "" });
    try {
      await this.requireCompatible();
      if (this.state.capability?.mode !== "mock-token") throw new Error("Mock-token mode is required.");
      const result = await this.tokenOperations.balance(this.wallet, demoTokenConfiguration(), async (handle, address) => {
        const clear = await this.fhe.userDecryptHandles(address, [handle]);
        const balance = clear.get(handle); if (balance === undefined) throw new Error("Private balance unavailable.");
        return balance;
      });
      this.assertActive(); this.patch({ demo: { ...this.state.demo, balance: result.balance }, stage: "done" }); return true;
    } catch { this.patch({ stage: "failed", error: "Private test-token balance is unavailable or its signature was declined." }); return false; }
    finally { this.patch({ busy: false }); }
  }
  async viewAuthorized() {
    if (this.state.busy || !this.state.game) return false;
    this.patch({ busy: true, stage: "private-decryption", error: "" });
    const id = this.state.game.gameId;
    try {
      const game = await this.refresh(id);
      const grants = game.liveContext?.viewer?.toLowerCase() === this.wallet.address.toLowerCase() ? game.liveContext.visibleAuthorizations ?? [] : [];
      const occupied = game.seats.flatMap(seat => seat.slots.filter(slot => slot.occupied));
      const handles = occupied.filter(slot => grants.some(grant => grant.handle === slot.handle && grant.instanceId === String(slot.instanceId))).map(slot => slot.handle);
      if (game.drawnCard) handles.push(game.drawnCard.handle);
      if (!handles.length) throw new Error("No authorized cards.");
      const cards = await createDecryptionGateway(this.fhe).privateView({ context: { chainId: 11155111, contract: this.address, gameId: id, viewer: this.wallet.address, requestId: BigInt(game.blockNumber) }, handles: [...new Set(handles)], permittedHandles: new Set(handles) });
      this.assertActive();
      const latest = await this.refresh(id);
      if (latest.phase !== game.phase || latest.discardVersion !== game.discardVersion || latest.activeSeat !== game.activeSeat || latest.deadline !== game.deadline) throw new Error("Private context advanced.");
      this.patch({ privateCards: cards, stage: "done" }); return true;
    } catch { this.patch({ privateCards: new Map(), stage: "failed", error: "Private view declined, unavailable or changed. Synchronize and request it again." }); return false; }
    finally { this.patch({ busy: false }); }
  }
  async recoverTransaction() {
    const pending = this.pending();
    if (!pending || this.state.busy) return;
    this.patch({ busy: true, stage: "confirming", txHash: pending.hash });
    try {
      const receipt = await this.wallet.provider.waitForTransaction(pending.hash, 1, 120_000);
      this.assertActive();
      if (!receipt) throw new Error("Receipt not available.");
      this.savePending();
      let gameId = pending.gameId ? BigInt(pending.gameId) : null;
      if (gameId === null && receipt.status === 1) for (const log of receipt.logs) {
        try { if (log.address.toLowerCase() !== this.address.toLowerCase()) continue; const parsed = gameInterface.parseLog({ topics: [...log.topics], data: log.data }); if (parsed?.name === "GameCreated" && String(parsed.args.creator).toLowerCase() === this.wallet.address.toLowerCase()) gameId = BigInt(parsed.args.gameId); } catch { /* Ignore unrelated logs. */ }
      }
      if (gameId !== null) await this.refresh(gameId);
      this.patch({ demo: this.state.demo ? { ...this.state.demo, balance: undefined, step: undefined } : undefined, stage: receipt.status === 1 ? "done" : "failed", error: receipt.status === 1 ? "" : "Submitted transaction reverted. State has been synchronized." });
    } catch { this.patch({ stage: "failed", error: "Transaction confirmation is still unknown. Check the submitted hash and recover again; no replacement was sent." }); }
    finally { this.patch({ busy: false }); }
  }
  hasPendingTransaction() { return Boolean(this.pending()); }
  async automaticTimeout() {
    const game = this.state.game;
    if (!game || this.state.busy || this.state.stale || !this.state.capability?.enabled || !timeoutEligible(game) || this.pending()) return;
    const key = `${game.gameId}:${game.phase}:${game.deadline}:${game.recoveryDeadline}:${game.pendingResolution?.requestId}`;
    if (this.lastAutomaticTimeout === key) return;
    this.lastAutomaticTimeout = key;
    await this.act("timeout");
  }
}
