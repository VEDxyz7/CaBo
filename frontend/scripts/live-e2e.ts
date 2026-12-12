import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Contract, JsonRpcProvider, Wallet, getAddress } from "ethers";
import type { Eip1193Provider, Provider } from "ethers";
import { readLiveConfig } from "../src/lib/web3/config";
import { gameAbi } from "../src/lib/web3/contracts";
import type { ConnectedWallet } from "../src/lib/web3/wallet";
import {
  acquireMockTokens,
  grantGameOperatorApproval,
  readConfidentialTokenBalance,
  verifyTokenConfiguration,
  type TokenConfiguration,
} from "../src/lib/web3/token";
import {
  createZamaFheClient,
  type RelayerSdkWebModule,
  type ZamaFheClient,
} from "../src/lib/web3/zama";
import {
  createLiveLobbyAdapter,
  type AutoResolveProgress,
  type LiveTxResult,
} from "../src/game/adapters/live";

const DEFAULT_SEPOLIA_GAME = "0xcD3e964f3168f1BD3018FC44323Df1A4F1b703Ae";
const DEFAULT_TOKEN_CONFIG: TokenConfiguration = {
  wrapperAddress: "0x4E7B06D78965594eB5EF5414c357ca21E1554491",
  underlyingAddress: "0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0",
  registryAddress: "0x2f0750Bbb0A246059d80e94c454586a7F27a128e",
};
const STATE_PATH = resolve(process.cwd(), "live-e2e-state.json");

export interface LiveE2EState {
  gameId: string | null;
  step: string;
  beforeBalances: string[];
  replacedOnce: boolean;
  snappedOnce: boolean;
  caboCalled: boolean;
}

const INITIAL_STATE: LiveE2EState = {
  gameId: null,
  step: "initialized",
  beforeBalances: [],
  replacedOnce: false,
  snappedOnce: false,
  caboCalled: false,
};

export function redactSecrets(
  text: string,
  env: Record<string, string | undefined> = process.env,
): string {
  let out = text;
  for (const key of ["SEPOLIA_RPC_URL", "PLAYER1_PRIVATE_KEY", "PLAYER2_PRIVATE_KEY"]) {
    const val = env[key]?.trim();
    if (val) out = out.split(val).join("[REDACTED]");
  }
  return out.replace(/https?:\/\/[^/\s"'`]+/gi, "https://[REDACTED]");
}

function isTransientRpcError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return /TIMEOUT|NETWORK_ERROR|SERVER_ERROR|ECONNRESET|ETIMEDOUT|429|502|503|rate limit|temporarily unavailable/i.test(
    msg,
  );
}

export async function withNonceAwareRetry<T>(
  label: string,
  provider: Provider,
  signerAddress: string,
  fn: () => Promise<T>,
  maxRetries = 3,
  retryDelayMs = 2000,
): Promise<T> {
  const initialNonce = await provider.getTransactionCount(signerAddress, "latest");
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (!isTransientRpcError(error) || attempt === maxRetries) {
        throw error;
      }
      const pendingNonce = await provider.getTransactionCount(signerAddress, "pending");
      const latestNonce = await provider.getTransactionCount(signerAddress, "latest");
      console.log(
        JSON.stringify({
          retry: label,
          attempt,
          initialNonce,
          latestNonce,
          pendingNonce,
          error: redactSecrets(error instanceof Error ? error.message : String(error)),
        }),
      );
      if (pendingNonce > latestNonce) {
        await new Promise((r) => setTimeout(r, retryDelayMs * 2));
      } else {
        await new Promise((r) => setTimeout(r, retryDelayMs));
      }
    }
  }
  throw lastError;
}

export async function waitUntilBlockTimestamp(
  provider: Provider,
  targetTimestamp: bigint,
  label: string,
  pollMs = 4000,
): Promise<void> {
  while (true) {
    const block = await provider.getBlock("latest");
    const now = BigInt(block?.timestamp ?? 0);
    if (now >= targetTimestamp) {
      console.log(JSON.stringify({ waiting: label, ready: true, now: now.toString() }));
      return;
    }
    const remaining = Number(targetTimestamp - now);
    console.log(
      JSON.stringify({
        waiting: label,
        ready: false,
        now: now.toString(),
        target: targetTimestamp.toString(),
        remainingSeconds: remaining,
      }),
    );
    await new Promise((r) => setTimeout(r, Math.min(pollMs, Math.max(1000, remaining * 1000))));
  }
}

async function logTxMetrics(
  provider: Provider,
  label: string,
  fn: () => Promise<LiveTxResult>,
): Promise<LiveTxResult> {
  const start = Date.now();
  const res = await fn();
  const receipt = await provider.getTransactionReceipt(res.txHash).catch(() => null);
  console.log(
    JSON.stringify({
      step: label,
      txHash: res.txHash,
      gasLimit: res.gasLimit.toString(),
      gasUsed: receipt?.gasUsed?.toString() ?? null,
      latencyMs: Date.now() - start,
    }),
  );
  return res;
}

function loadState(path: string): LiveE2EState {
  if (!existsSync(path)) return { ...INITIAL_STATE };
  return JSON.parse(readFileSync(path, "utf8")) as LiveE2EState;
}

function saveState(path: string, state: LiveE2EState): void {
  writeFileSync(path, `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

function makeConnectedWallet(
  wallet: Wallet,
  provider: JsonRpcProvider,
): ConnectedWallet {
  const eip1193Provider: Eip1193Provider = {
    request: async ({ method, params }) =>
      provider.send(method, Array.isArray(params) ? params : []),
  };
  return {
    info: { uuid: wallet.address, name: "NodeWallet", icon: "", rdns: "node.wallet" },
    address: getAddress(wallet.address),
    provider: provider as unknown as ConnectedWallet["provider"],
    signer: wallet as unknown as ConnectedWallet["signer"],
    eip1193Provider: eip1193Provider as ConnectedWallet["eip1193Provider"],
  };
}

export interface LiveE2EDeps {
  readonly provider: Provider;
  readonly wallets: readonly [ConnectedWallet, ConnectedWallet];
  readonly fheClients: readonly [ZamaFheClient, ZamaFheClient];
  readonly adapters: readonly [
    ReturnType<typeof createLiveLobbyAdapter>,
    ReturnType<typeof createLiveLobbyAdapter>,
  ];
  readonly tokenConfig: TokenConfiguration;
  readonly gameAddress: string;
  readonly statePath?: string;
  readonly skipTokenSetup?: boolean;
  readonly pollMs?: number;
}

export async function runLiveE2E(deps: LiveE2EDeps): Promise<LiveE2EState> {
  const statePath = deps.statePath ?? STATE_PATH;
  const pollMs = deps.pollMs ?? 4000;
  let state = loadState(statePath);
  const save = (next: Partial<LiveE2EState>) => {
    state = { ...state, ...next };
    saveState(statePath, state);
  };

  const progressLogger = (progress: AutoResolveProgress) => {
    console.log(JSON.stringify({ autoResolve: progress }));
  };

  const { provider, wallets, fheClients, adapters, tokenConfig, gameAddress } = deps;
  const game = new Contract(gameAddress, gameAbi, provider);

  if (!deps.skipTokenSetup && !state.gameId) {
    const verified = await verifyTokenConfiguration(provider, tokenConfig);
    console.log(JSON.stringify({ tokenVerified: true, decimals: verified.decimals }));
    for (let i = 0; i < 2; i++) {
      const acq = await withNonceAwareRetry(`acquireMockTokens(${i})`, provider, wallets[i].address, () =>
        acquireMockTokens(wallets[i], tokenConfig, "1"),
      );
      console.log(JSON.stringify({ seat: i, mintTx: acq.mintTransactionHash, wrapTx: acq.wrapTransactionHash }));
      const op = await withNonceAwareRetry(`grantOperator(${i})`, provider, wallets[i].address, () =>
        grantGameOperatorApproval(wallets[i], tokenConfig, gameAddress, 3600),
      );
      console.log(JSON.stringify({ seat: i, operatorTx: op.transactionHash, expiresAt: op.expiresAt.toString() }));
    }
  }

  if (!state.beforeBalances.length) {
    const balances: string[] = [];
    for (let i = 0; i < 2; i++) {
      const bal = await readConfidentialTokenBalance(wallets[i], tokenConfig, (h, addr) =>
        fheClients[i].userDecryptHandles(addr, [h]).then((m) => m.get(h)!),
      );
      balances.push(bal.balance.toString());
    }
    save({ beforeBalances: balances });
  }

  if (!state.gameId) {
    const created = await withNonceAwareRetry("createGame", provider, wallets[0].address, () =>
      adapters[0].createGame(1_000_000n, 2, 2),
    );
    if (!created.gameId) throw new Error("createGame did not emit GameCreated gameId");
    save({ gameId: created.gameId.toString(), step: "game-created" });
  }

  const gameId = BigInt(state.gameId!);
  const lobby = await adapters[0].readLobbyState(gameId);

  if (lobby.phase === "LOBBY") {
    for (let i = 0; i < 2; i++) {
      if (!lobby.seats.some((s) => s.wallet.toLowerCase() === wallets[i].address.toLowerCase())) {
        await withNonceAwareRetry(`joinGame(${i})`, provider, wallets[i].address, () =>
          logTxMetrics(provider, `joinGame(${i})`, () => adapters[i].joinGame(gameId)),
        );
      }
    }
    for (let seat = 0; seat < 2; seat++) {
      const status = await adapters[0].readSeatFundingStatus(gameId, seat);
      if (status === "PENDING") {
        await withNonceAwareRetry(`confirmFunding(${seat})`, provider, wallets[0].address, () =>
          logTxMetrics(provider, `confirmFunding(${seat})`, () => adapters[0].confirmFunding(gameId, seat)),
        );
      }
    }
    await withNonceAwareRetry("startGame", provider, wallets[0].address, () =>
      logTxMetrics(provider, "startGame", () => adapters[0].startGame(gameId)),
    );
    save({ step: "started" });
  }

  let stateRow = await game.getGameState(gameId);
  while (Number(stateRow.phase) === 1) {
    await adapters[0].executeWithAutoResolve(
      gameId,
      "dealBatch",
      () => logTxMetrics(provider, "dealBatch", () => adapters[0].dealBatch(gameId)),
      progressLogger,
    );
    stateRow = await game.getGameState(gameId);
  }

  if (Number(stateRow.phase) === 2) {
    await adapters[0].executeWithAutoResolve(
      gameId,
      "resolveStarter",
      () => logTxMetrics(provider, "resolveStarter", () => adapters[0].resolveStarter(gameId)),
      progressLogger,
    );
    stateRow = await game.getGameState(gameId);
  }

  if (Number(stateRow.phase) === 3) {
    for (let seat = 0; seat < 2; seat++) {
      const ready = Boolean(await game.ready(gameId, seat));
      if (!ready) {
        await logTxMetrics(provider, `markReady(${seat})`, () => adapters[seat].markReady(gameId));
      }
    }
    save({ step: "initial-peek-done" });
  }

  for (let turn = 0; turn < 6; turn++) {
    stateRow = await game.getGameState(gameId);
    const phase = Number(stateRow.phase);
    if (phase >= 12) break;

    const latestBlock = await provider.getBlock("latest");
    const now = BigInt(latestBlock?.timestamp ?? 0);
    const deadline = BigInt(stateRow.deadline);
    if (deadline > 0n && now >= deadline && [3, 4, 5, 7, 8, 10, 11].includes(phase)) {
      const timedOut = await adapters[0].submitExpiredTimeout(gameId);
      console.log(JSON.stringify({ resumedTimeout: timedOut.action, txHash: timedOut.txHash }));
      continue;
    }

    const activeSeat = Number(stateRow.activeSeat);
    if (phase === 4) {
      await adapters[activeSeat].executeWithAutoResolve(
        gameId,
        "drawCard",
        () => logTxMetrics(provider, "drawCard", () => adapters[activeSeat].drawCard(gameId)),
        progressLogger,
      );
      stateRow = await game.getGameState(gameId);
    }

    if (Number(stateRow.phase) === 5) {
      if (!state.replacedOnce) {
        const hand = (await game.getPlayerHand(gameId, activeSeat)) as Array<{
          instanceId: bigint;
          occupied: boolean;
        }>;
        const slot = hand.findIndex((s) => s.occupied);
        if (slot >= 0) {
          await adapters[activeSeat].executeWithAutoResolve(
            gameId,
            "replaceCard",
            () =>
              logTxMetrics(provider, "replaceCard", () =>
                adapters[activeSeat].replaceCard(gameId, slot, Number(hand[slot].instanceId)),
              ),
            progressLogger,
          );
          save({ replacedOnce: true });
        }
      } else {
        await adapters[activeSeat].executeWithAutoResolve(
          gameId,
          "discardCard",
          () => logTxMetrics(provider, "discardCard", () => adapters[activeSeat].discardCard(gameId)),
          progressLogger,
        );
      }
      stateRow = await game.getGameState(gameId);
    }

    if (Number(stateRow.phase) === 7) {
      await logTxMetrics(provider, "skipPower", () => adapters[activeSeat].skipPower(gameId));
      stateRow = await game.getGameState(gameId);
    }

    if (Number(stateRow.phase) === 8 && !state.snappedOnce) {
      const hand = (await game.getPlayerHand(gameId, activeSeat)) as Array<{
        instanceId: bigint;
        occupied: boolean;
      }>;
      const slot = hand.findIndex((s) => s.occupied);
      if (slot >= 0) {
        await adapters[activeSeat].executeWithAutoResolve(
          gameId,
          "snapOwnCard",
          () =>
            logTxMetrics(provider, "snapOwnCard", () =>
              adapters[activeSeat].snapOwnCard(
                gameId,
                activeSeat,
                slot,
                Number(hand[slot].instanceId),
                Number(stateRow.discardVersion),
              ),
            ),
          progressLogger,
        );
        save({ snappedOnce: true });
      }
      stateRow = await game.getGameState(gameId);
    }

    if (Number(stateRow.phase) === 8) {
      await waitUntilBlockTimestamp(provider, BigInt(stateRow.deadline) + 3n, "normalSnap", pollMs);
      const res = await adapters[0].submitExpiredTimeout(gameId);
      console.log(JSON.stringify({ closedNormalSnap: res.action, txHash: res.txHash }));
      stateRow = await game.getGameState(gameId);
    }

    if (Number(stateRow.phase) === 11) {
      if (!state.caboCalled && state.replacedOnce && state.snappedOnce) {
        await logTxMetrics(provider, "callCabo", () => adapters[activeSeat].callCabo(gameId));
        save({ caboCalled: true });
      } else {
        await logTxMetrics(provider, "endTurn", () => adapters[activeSeat].endTurn(gameId));
      }
    }
  }

  stateRow = await game.getGameState(gameId);
  if (Number(stateRow.phase) === 12) {
    await waitUntilBlockTimestamp(provider, BigInt(stateRow.deadline) + 3n, "finalSnap", pollMs);
    const res = await adapters[0].submitExpiredTimeout(gameId);
    console.log(JSON.stringify({ closedFinalSnap: res.action, txHash: res.txHash }));
  }

  stateRow = await game.getGameState(gameId);
  if (Number(stateRow.phase) === 13) {
    await adapters[0].resolveAllFinalRevealChunks(gameId);
  }

  const finalState = await adapters[0].readFinalRevealState(gameId);
  if (finalState.results) {
    for (let seat = 0; seat < 2; seat++) {
      if (finalState.results.winners[seat]) {
        await logTxMetrics(provider, `claimPayout(${seat})`, () => adapters[seat].claimPayout(gameId));
      }
    }
  }

  save({ step: "completed" });
  return state;
}

export async function main() {
  const rpcUrl = process.env.SEPOLIA_RPC_URL?.trim();
  const pk1 = process.env.PLAYER1_PRIVATE_KEY?.trim();
  const pk2 = process.env.PLAYER2_PRIVATE_KEY?.trim();
  if (!rpcUrl || !pk1 || !pk2) {
    throw new Error("SEPOLIA_RPC_URL, PLAYER1_PRIVATE_KEY, and PLAYER2_PRIVATE_KEY are required");
  }
  const config = readLiveConfig({
    NEXT_PUBLIC_GAME_ADDRESS: process.env.NEXT_PUBLIC_GAME_ADDRESS || DEFAULT_SEPOLIA_GAME,
    NEXT_PUBLIC_SEPOLIA_RPC_URL: rpcUrl,
  });
  const gameAddress = config.gameAddress!;
  const provider = new JsonRpcProvider(rpcUrl);
  const wallet1 = makeConnectedWallet(new Wallet(pk1, provider), provider);
  const wallet2 = makeConnectedWallet(new Wallet(pk2, provider), provider);

  const sdk = (await import("@zama-fhe/relayer-sdk/node")) as unknown as RelayerSdkWebModule;
  const fhe1 = createZamaFheClient({ wallet: wallet1, sdk, network: rpcUrl });
  const fhe2 = createZamaFheClient({ wallet: wallet2, sdk, network: rpcUrl });
  const adapter1 = createLiveLobbyAdapter({ wallet: wallet1, fheClient: fhe1, gameAddress });
  const adapter2 = createLiveLobbyAdapter({ wallet: wallet2, fheClient: fhe2, gameAddress });

  const finalState = await runLiveE2E({
    provider,
    wallets: [wallet1, wallet2],
    fheClients: [fhe1, fhe2],
    adapters: [adapter1, adapter2],
    tokenConfig: DEFAULT_TOKEN_CONFIG,
    gameAddress,
  });
  console.log(JSON.stringify({ liveE2ECompleted: true, step: finalState.step, gameId: finalState.gameId }));
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isEntrypoint) {
  main().catch((error: unknown) => {
    console.error(redactSecrets(error instanceof Error ? error.message : String(error)));
    process.exitCode = 1;
  });
}
