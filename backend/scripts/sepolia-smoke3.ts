import hre, { ethers } from "hardhat";
import { resolve } from "node:path";
import {
  DEPLOYMENT_PATH,
  FIXED_UNDERLYING_ADDRESS,
  getRealTokenContract,
  isLocalMode,
  loadJson,
  publicDecryptHandles,
  requireAddress,
  requireRpcUrl,
  safeError,
  saveJson,
  sendRobustContractTx,
  userDecryptEuint,
  waitGameDeadline,
  withTransientRetry,
} from "./sepolia-common";
import { sanitizeDiagnosticError } from "./sepolia-diagnose-core";

const SMOKE3_STATE_PATH = resolve(
  __dirname,
  isLocalMode() ? "../smoke3-state.local.json" : "../smoke3-state.json",
);

function parsePlayerCount(): number {
  const raw = process.env.SMOKE3_PLAYERS?.trim();
  if (!raw) return 4;
  if (raw === "3" || raw === "4") return Number(raw);
  throw new Error(`SMOKE3_PLAYERS must be 3 or 4 (received ${raw})`);
}

type Smoke3State = {
  network: "hardhat" | "sepolia";
  playersCount: number;
  gameAddress: string | null;
  tokenAddress: string | null;
  gameId: string | null;
  step: string;
  stakeBaseUnits: string;
  walletAddresses: string[];
  beforeBalances: string[];
  turnsTaken: number;
  seatsActed: number[];
  replaceHit: boolean;
  powerHit: boolean;
  ownSnapHit: boolean;
  snapTransferTimeoutHit: boolean;
};

const PLAYERS_N = parsePlayerCount();

const initialState: Smoke3State = {
  network: isLocalMode() ? "hardhat" : "sepolia",
  playersCount: PLAYERS_N,
  gameAddress: null,
  tokenAddress: null,
  gameId: null,
  step: "initialized",
  stakeBaseUnits: "1000000",
  walletAddresses: [],
  beforeBalances: [],
  turnsTaken: 0,
  seatsActed: [],
  replaceHit: false,
  powerHit: false,
  ownSnapHit: false,
  snapTransferTimeoutHit: false,
};

let state = loadJson<Smoke3State>(SMOKE3_STATE_PATH, initialState);
if (state.playersCount !== PLAYERS_N && !state.gameId) {
  state.playersCount = PLAYERS_N;
}

function saveState(step: string, extra: Partial<Smoke3State> = {}) {
  state = { ...state, step, ...extra };
  saveJson(SMOKE3_STATE_PATH, state);
  console.log(JSON.stringify({
    stateSaved: true,
    step,
    gameId: state.gameId,
    turnsTaken: state.turnsTaken,
    replaceHit: state.replaceHit,
    powerHit: state.powerHit,
    ownSnapHit: state.ownSnapHit,
    snapTransferTimeoutHit: state.snapTransferTimeoutHit,
  }));
}

async function setupEnv(): Promise<{ token: any; game: any; players: any[]; gameAddress: string; tokenAddress: string }> {
  if (isLocalMode()) {
    await hre.fhevm.initializeCLIApi();
    if (state.gameAddress && state.tokenAddress) {
      const [gameCode, tokenCode] = await Promise.all([
        ethers.provider.getCode(state.gameAddress),
        ethers.provider.getCode(state.tokenAddress),
      ]);
      if (gameCode !== "0x" && tokenCode !== "0x") {
        const signers = await ethers.getSigners();
        return {
          token: await ethers.getContractAt("MockERC7984", state.tokenAddress),
          game: await ethers.getContractAt("CaboGame", state.gameAddress),
          players: signers.slice(0, PLAYERS_N),
          gameAddress: state.gameAddress,
          tokenAddress: state.tokenAddress,
        };
      }
    }
    const signers = await ethers.getSigners();
    const token = await (await ethers.getContractFactory("MockERC7984")).deploy();
    await token.waitForDeployment();
    const sampler = await (await ethers.getContractFactory("CardSampler")).deploy();
    await sampler.waitForDeployment();
    const snap = await (await ethers.getContractFactory("SnapEngine")).deploy();
    await snap.waitForDeployment();
    const power = await (await ethers.getContractFactory("PowerEngine")).deploy();
    await power.waitForDeployment();
    const g3 = await (
      await ethers.getContractFactory("G3Engine", {
        libraries: { CardSampler: await sampler.getAddress(), SnapEngine: await snap.getAddress() },
      })
    ).deploy();
    await g3.waitForDeployment();
    const g2 = await (
      await ethers.getContractFactory("G2Engine", {
        libraries: {
          CardSampler: await sampler.getAddress(),
          G3Engine: await g3.getAddress(),
          PowerEngine: await power.getAddress(),
        },
      })
    ).deploy();
    await g2.waitForDeployment();
    const g4 = await (await ethers.getContractFactory("G4Engine")).deploy();
    await g4.waitForDeployment();
    const game = await (
      await ethers.getContractFactory("CaboGame", {
        libraries: {
          SnapEngine: await snap.getAddress(),
          G3Engine: await g3.getAddress(),
          PowerEngine: await power.getAddress(),
          G2Engine: await g2.getAddress(),
          G4Engine: await g4.getAddress(),
        },
      })
    ).deploy(await token.getAddress(), 1_000_000n, 1_000_000_000n);
    await game.waitForDeployment();
    await hre.fhevm.assertCoprocessorInitialized(token, "MockERC7984");
    await hre.fhevm.assertCoprocessorInitialized(game, "CaboGame");

    const players = signers.slice(0, PLAYERS_N);
    const gameAddress = await game.getAddress();
    const tokenAddress = await token.getAddress();
    saveState("deployed-local", {
      gameAddress,
      tokenAddress,
      walletAddresses: players.map((p: any) => p.address),
    });
    return { token, game, players, gameAddress, tokenAddress };
  }

  const rpcUrl = requireRpcUrl();
  const deployment = loadJson<any>(DEPLOYMENT_PATH, null);
  if (!deployment?.gameAddress) throw new Error("Sepolia deployment is missing; run sepolia:deploy first");

  const keyNames = ["PRIVATE_KEY", "PLAYER1_PRIVATE_KEY", "PLAYER3_PRIVATE_KEY"];
  if (PLAYERS_N === 4) keyNames.push("PLAYER4_PRIVATE_KEY");

  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const players = keyNames.map((envName) => {
    const raw = process.env[envName]?.trim();
    if (!raw) throw new Error(`${envName} is required for SMOKE3_PLAYERS=${PLAYERS_N}`);
    return new ethers.Wallet(raw, provider);
  });

  const minEth = ethers.parseEther("0.01");
  for (let i = 0; i < players.length; i++) {
    const bal = await provider.getBalance(players[i].address);
    console.log(JSON.stringify({
      walletCheck: `player${i + 1}`,
      address: players[i].address,
      ethBalance: ethers.formatEther(bal),
    }));
    if (bal < minEth) {
      throw new Error(
        `Player ${i + 1} (${players[i].address}) has ${ethers.formatEther(bal)} ETH, needs >= 0.01 Sepolia ETH`,
      );
    }
  }

  const gameAddress = requireAddress(deployment.gameAddress, "Deployment game address");
  const tokenAddress = requireAddress(deployment.tokenAddress, "Deployment token address");
  if ((await provider.getCode(gameAddress)) === "0x") throw new Error("Deployed CaboGame bytecode missing");
  const game = await ethers.getContractAt("CaboGame", gameAddress, players[0]);
  const token = getRealTokenContract(tokenAddress, players[0]);
  saveState("connected-sepolia", {
    gameAddress,
    tokenAddress,
    walletAddresses: players.map((p) => p.address),
  });
  return { token, game, players, gameAddress, tokenAddress };
}

async function decodeBoolean(proof: { clearValues?: object; abiEncodedClearValues: string }): Promise<boolean> {
  if (proof.clearValues) {
    const value = Object.values(proof.clearValues)[0];
    if (typeof value === "boolean") return value;
  }
  return ethers.AbiCoder.defaultAbiCoder().decode(["bool"], proof.abiEncodedClearValues)[0] as boolean;
}

async function resolveDisclosureLoop(
  game: any,
  gameId: bigint,
  label: string,
  retryOnFalse = false,
  maxAttempts = 12,
): Promise<boolean> {
  for (let i = 0; i < maxAttempts; i++) {
    const pending: any = await withTransientRetry(`${label}:pending`, () => game.getPendingDisclosure(gameId));
    const handles = Number(pending.handleCount) === 2 ? [pending.handle0, pending.handle1] : [pending.handle0];
    const proof = await withTransientRetry(`${label}:decrypt`, () => publicDecryptHandles(handles));
    await sendRobustContractTx(label, game, "resolveDisclosure", [
      gameId,
      proof.abiEncodedClearValues,
      proof.decryptionProof,
    ]);
    if (!retryOnFalse || handles.length !== 1) return true;
    if (await decodeBoolean(proof)) return true;
  }
  return false;
}

async function checkAndHandleExpiredOrStale(
  token: any,
  game: any,
  gameId: bigint,
  players: any[],
  tokenAddress: string,
): Promise<{ abandoned: boolean; timedOut: boolean }> {
  const provider = (game.runner?.provider ?? ethers.provider) as typeof ethers.provider;
  const latestBlock: any = await withTransientRetry("getBlock", () => provider.getBlock("latest"));
  const now = BigInt(latestBlock!.timestamp);
  const stateRow: any = await withTransientRetry("getGameState", () => game.getGameState(gameId));
  const phase = Number(stateRow.phase);
  const lastProgressAt = BigInt(stateRow.lastProgressAt);
  const deadline = BigInt(stateRow.deadline);

  if (phase < 14 && lastProgressAt > 0n && now >= lastProgressAt + 1800n) {
    console.log(JSON.stringify({
      resumeBranch: "stale-game-abandon",
      gameId: gameId.toString(),
      phase,
      lastProgressAt: lastProgressAt.toString(),
      latestBlockTimestamp: now.toString(),
    }));
    await sendRobustContractTx("abandonGame", game, "abandonGame", [gameId]);
    for (let seat = 0; seat < PLAYERS_N; seat++) {
      const seatInfo = await game.getSeat(gameId, seat);
      const wallet = String(seatInfo.wallet ?? seatInfo[0]).toLowerCase();
      if (wallet === ethers.ZeroAddress.toLowerCase()) continue;
      const fundingStatus = Number(await game.getFundingStatus(gameId, seat));
      if (fundingStatus === 1 || fundingStatus === 2 || fundingStatus === 3) {
        const player = players.find((p) => p.address.toLowerCase() === wallet);
        if (!player) continue;
        await sendRobustContractTx("claimRefund(abandon)", game.connect(player), "claimRefund", [gameId]);
        const afterBalance = await withTransientRetry("userDecrypt:refund", () =>
          userDecryptEuint("euint64", token.confidentialBalanceOf(player.address), tokenAddress, player),
        );
        console.log(JSON.stringify({
          function: "claimRefund(abandon)",
          seat,
          beforeBalance: state.beforeBalances[seat] ?? null,
          afterBalance: afterBalance.toString(),
        }));
      }
    }
    saveState("abandoned-stale-game", { gameId: null, beforeBalances: [] });
    return { abandoned: true, timedOut: false };
  }

  if (phase === 10 && deadline > 0n && now >= deadline) {
    console.log(JSON.stringify({
      resumeBranch: "expired-deadline-timeout",
      gameId: gameId.toString(),
      phase,
      deadline: deadline.toString(),
      latestBlockTimestamp: now.toString(),
    }));
    const selector = await game.getSnapTransferSelector(gameId);
    const proof = await withTransientRetry("decrypt:transferSelector", () => publicDecryptHandles([selector]));
    await sendRobustContractTx("resolveSnapTransferTimeout(expired)", game, "resolveSnapTransferTimeout", [
      gameId,
      proof.abiEncodedClearValues,
      proof.decryptionProof,
    ]);
    return { abandoned: false, timedOut: true };
  }

  if ([3, 4, 5, 7, 8, 11, 12].includes(phase) && deadline > 0n && now >= deadline) {
    console.log(JSON.stringify({
      resumeBranch: "expired-deadline-timeout",
      gameId: gameId.toString(),
      phase,
      deadline: deadline.toString(),
      latestBlockTimestamp: now.toString(),
    }));
    await sendRobustContractTx("resolveTimeout(expired)", game, "resolveTimeout", [gameId]);
    return { abandoned: false, timedOut: true };
  }

  return { abandoned: false, timedOut: false };
}

type KnownSlot = { slot: number; instanceId: number; cardId: number; rank: number };

async function firstOccupiedSlot(game: any, gameId: bigint, seat: number): Promise<{ slot: number; instanceId: number } | null> {
  const hand = await game.getPlayerHand(gameId, seat);
  for (let slot = 0; slot < hand.length; slot++) {
    if (hand[slot].occupied) {
      return { slot, instanceId: Number(hand[slot].instanceId) };
    }
  }
  return null;
}

function computeExpectedPayouts(scores: readonly number[], stake: bigint, n: number): bigint[] {
  const activeScores = scores.slice(0, n);
  const minScore = Math.min(...activeScores);
  const winnerSeats = activeScores
    .map((score, seat) => ({ score, seat }))
    .filter((row) => row.score === minScore)
    .map((row) => row.seat);
  const pot = BigInt(n) * stake;
  const baseShare = pot / BigInt(winnerSeats.length);
  const remainder = Number(pot % BigInt(winnerSeats.length));
  const expected = Array.from({ length: n }, () => 0n);
  winnerSeats.forEach((seat, idx) => {
    expected[seat] = baseShare + (idx < remainder ? 1n : 0n);
  });
  return expected;
}

async function main(): Promise<void> {
  const { token, game, players, gameAddress, tokenAddress } = await setupEnv();
  const decimals = Number(await token.decimals());
  const stake = 10n ** BigInt(decimals);
  state.stakeBaseUnits = stake.toString();

  if (state.gameId) {
    const resumeCheck = await checkAndHandleExpiredOrStale(
      token,
      game,
      BigInt(state.gameId),
      players,
      tokenAddress,
    );
    if (resumeCheck.abandoned) {
      state.gameId = null;
    }
  }

  if (!state.gameId) {
    if (isLocalMode()) {
      for (const player of players) {
        await sendRobustContractTx("mint", token, "mint", [player.address, stake]);
        const block = await ethers.provider.getBlock("latest");
        await sendRobustContractTx("setOperator", token.connect(player), "setOperator", [
          gameAddress,
          BigInt(block!.timestamp) + 3600n,
        ]);
      }
    } else {
      const underlyingAddress = requireAddress(FIXED_UNDERLYING_ADDRESS, "Underlying token address");
      const underlying = new ethers.Contract(underlyingAddress, [
        "function mint(address,uint256)",
        "function approve(address,uint256) returns (bool)",
      ], players[0]);
      for (const player of players) {
        const u = underlying.connect(player) as any;
        await sendRobustContractTx("mintUnderlying", u, "mint", [player.address, stake]);
        await sendRobustContractTx("approveUnderlying", u, "approve", [tokenAddress, stake]);
        const w = token.connect(player) as any;
        await sendRobustContractTx("wrap", w, "wrap", [player.address, stake]);
        const block = await player.provider.getBlock("latest");
        await sendRobustContractTx("setOperator", w, "setOperator", [
          gameAddress,
          BigInt(block!.timestamp) + 3600n,
        ]);
      }
    }

    const beforeBalances: string[] = [];
    for (const player of players) {
      const handle = await token.confidentialBalanceOf(player.address);
      const bal = await withTransientRetry("userDecrypt:before", () =>
        userDecryptEuint("euint64", handle, tokenAddress, player),
      );
      beforeBalances.push(bal.toString());
    }
    saveState("before-balances-recorded", { beforeBalances });

    await sendRobustContractTx("createGame", game.connect(players[0]), "createGame", [
      { maxPlayers: PLAYERS_N, stake, preset: 2 },
    ]);
    const gameId = (await game.nextGameId()) - 1n;
    saveState("game-created", { gameId: gameId.toString() });
  }

  const gameId = BigInt(state.gameId!);
  let phase = Number((await game.getGameState(gameId)).phase);

  if (phase === 0) {
    const seatedWallets = new Set<string>();
    for (let seat = 0; seat < PLAYERS_N; seat++) {
      const seatInfo = await game.getSeat(gameId, seat);
      const wallet = String(seatInfo.wallet ?? seatInfo[0]).toLowerCase();
      if (wallet !== ethers.ZeroAddress.toLowerCase()) seatedWallets.add(wallet);
    }
    for (let i = 0; i < PLAYERS_N; i++) {
      if (seatedWallets.has(players[i].address.toLowerCase())) continue;
      await sendRobustContractTx(`joinGame(${i})`, game.connect(players[i]), "joinGame", [gameId]);
    }
    for (let seat = 0; seat < PLAYERS_N; seat++) {
      const status = Number(await game.getFundingStatus(gameId, seat));
      if (status === 1) {
        const handle = await game.getFundingValidityHandle(gameId, seat);
        const proof = await withTransientRetry(`decrypt:funding(${seat})`, () => publicDecryptHandles([handle]));
        await sendRobustContractTx(`confirmFunding(${seat})`, game, "confirmFunding", [
          gameId,
          seat,
          proof.abiEncodedClearValues,
          proof.decryptionProof,
        ]);
      }
    }
    await sendRobustContractTx("startGame", game.connect(players[0]), "startGame", [gameId]);
    saveState("started");
    phase = Number((await game.getGameState(gameId)).phase);
  }

  if (phase === 1) {
    while (Number((await game.getGameState(gameId)).phase) === 1) {
      await sendRobustContractTx("dealBatch", game, "dealBatch", [gameId]);
      await resolveDisclosureLoop(game, gameId, "resolveDisclosure(dealBatch)", true);
    }
    phase = Number((await game.getGameState(gameId)).phase);
  }

  if (phase === 2) {
    for (let attempt = 0; attempt < 20; attempt++) {
      const pending = await game.getPendingDisclosure(gameId);
      const proof = await withTransientRetry("decrypt:starter", () => publicDecryptHandles([pending.handle0]));
      const starter = ethers.AbiCoder.defaultAbiCoder().decode(["uint256"], proof.abiEncodedClearValues)[0] as bigint;
      await sendRobustContractTx("resolveStarter", game, "resolveStarter", [
        gameId,
        proof.abiEncodedClearValues,
        proof.decryptionProof,
      ]);
      if (starter < BigInt(PLAYERS_N)) break;
    }
    saveState("starter-resolved");
    phase = Number((await game.getGameState(gameId)).phase);
  }

  const knownBySeat = new Map<number, Map<number, KnownSlot>>();
  for (let s = 0; s < PLAYERS_N; s++) knownBySeat.set(s, new Map());

  const refreshBottomTwoKnown = async () => {
    for (let seat = 0; seat < PLAYERS_N; seat++) {
      const hand = await game.getPlayerHand(gameId, seat);
      for (const slot of [2, 3]) {
        if (hand[slot]?.occupied && !knownBySeat.get(seat)!.has(slot)) {
          try {
            const cardId = Number(
              await withTransientRetry(`userDecrypt:bottom(${seat},${slot})`, () =>
                userDecryptEuint("euint8", hand[slot].card, gameAddress, players[seat]),
              ),
            );
            knownBySeat.get(seat)!.set(slot, {
              slot,
              instanceId: Number(hand[slot].instanceId),
              cardId,
              rank: cardId % 13,
            });
          } catch {
            // Ignore if ACL not available
          }
        }
      }
    }
  };

  if (phase === 3) {
    await refreshBottomTwoKnown();
    for (let seat = 0; seat < PLAYERS_N; seat++) {
      if (!(await game.ready(gameId, seat))) {
        await sendRobustContractTx(`markReady(${seat})`, game.connect(players[seat]), "markReady", [gameId]);
      }
    }
    saveState("initial-peek-complete");
    phase = Number((await game.getGameState(gameId)).phase);
  } else if (phase >= 4 && phase < 14) {
    await refreshBottomTwoKnown();
  }

  // Play turns: wrap through all N seats, hit replace, power, own snap, and opponent snap transfer timeout
  const maxTurns = 24;
  for (let turn = 0; turn < maxTurns && phase >= 4 && phase < 12; turn++) {
    const expiry = await checkAndHandleExpiredOrStale(token, game, gameId, players, tokenAddress);
    if (expiry.abandoned) throw new Error("Game abandoned unexpectedly during active run");

    let stateRow = await game.getGameState(gameId);
    phase = Number(stateRow.phase);
    if (phase >= 12) break;

    const activeSeat = Number(stateRow.activeSeat);
    const activePlayer = players[activeSeat];
    if (!state.seatsActed.includes(activeSeat)) {
      state.seatsActed = [...state.seatsActed, activeSeat];
    }

    if (phase === 4) {
      await sendRobustContractTx("drawCard", game.connect(activePlayer), "drawCard", [gameId]);
      state.turnsTaken += 1;
      saveState("turn-drawn");
      phase = Number((await game.getGameState(gameId)).phase);
    }

    if (phase === 6) {
      const pending = await game.getPendingDisclosure(gameId);
      const kind = Number(pending.kind);
      const isSample = kind === 7 || kind === 9 || kind === 6 || kind === 8;
      await resolveDisclosureLoop(game, gameId, "resolveDisclosure(pending)", isSample);
      phase = Number((await game.getGameState(gameId)).phase);
    }

    if (phase === 5) {
      const [drawnHandle] = await game.connect(activePlayer).getDrawnCard(gameId);
      const drawnCardId = Number(
        await withTransientRetry("userDecrypt:drawn", () =>
          userDecryptEuint("euint8", drawnHandle, gameAddress, activePlayer),
        ),
      );
      const drawnRank = drawnCardId % 13;
      const isPowerCard = drawnRank >= 6 && drawnRank <= 11;

      if (!state.powerHit && isPowerCard) {
        await sendRobustContractTx("discardCard(power)", game.connect(activePlayer), "discardCard", [gameId]);
        await resolveDisclosureLoop(game, gameId, "resolveDisclosure(discard)", false);
      } else if (!state.replaceHit) {
        const ownSlot = await firstOccupiedSlot(game, gameId, activeSeat);
        if (ownSlot) {
          await sendRobustContractTx("replaceCard", game.connect(activePlayer), "replaceCard", [
            gameId,
            ownSlot.slot,
            ownSlot.instanceId,
          ]);
          await resolveDisclosureLoop(game, gameId, "resolveDisclosure(replace)", false);
          const hand = await game.getPlayerHand(gameId, activeSeat);
          knownBySeat.get(activeSeat)!.set(ownSlot.slot, {
            slot: ownSlot.slot,
            instanceId: Number(hand[ownSlot.slot].instanceId),
            cardId: drawnCardId,
            rank: drawnRank,
          });
          saveState("hit-replace", { replaceHit: true });
        } else {
          await sendRobustContractTx("discardCard", game.connect(activePlayer), "discardCard", [gameId]);
          await resolveDisclosureLoop(game, gameId, "resolveDisclosure(discard)", false);
        }
      } else {
        await sendRobustContractTx("discardCard", game.connect(activePlayer), "discardCard", [gameId]);
        await resolveDisclosureLoop(game, gameId, "resolveDisclosure(discard)", false);
      }
      phase = Number((await game.getGameState(gameId)).phase);
    }

    if (phase === 7) {
      const currentPower = Number((await game.getGameState(gameId)).currentPower);
      const oppSeat = (activeSeat + 1) % PLAYERS_N;
      const ownSlot = await firstOccupiedSlot(game, gameId, activeSeat);
      const oppSlot = await firstOccupiedSlot(game, gameId, oppSeat);
      if (!state.powerHit && (currentPower === 7 || currentPower === 8) && ownSlot) {
        await sendRobustContractTx("peekOwnCard", game.connect(activePlayer), "peekOwnCard", [
          gameId,
          ownSlot.slot,
          ownSlot.instanceId,
        ]);
        const hand = await game.getPlayerHand(gameId, activeSeat);
        const cardId = Number(
          await withTransientRetry("userDecrypt:peekOwn", () =>
            userDecryptEuint("euint8", hand[ownSlot.slot].card, gameAddress, activePlayer),
          ),
        );
        knownBySeat.get(activeSeat)!.set(ownSlot.slot, {
          slot: ownSlot.slot,
          instanceId: ownSlot.instanceId,
          cardId,
          rank: cardId % 13,
        });
        saveState("hit-power", { powerHit: true });
      } else if (!state.powerHit && (currentPower === 9 || currentPower === 10) && oppSlot) {
        await sendRobustContractTx("peekOpponentCard", game.connect(activePlayer), "peekOpponentCard", [
          gameId,
          oppSeat,
          oppSlot.slot,
          oppSlot.instanceId,
        ]);
        const hand = await game.getPlayerHand(gameId, oppSeat);
        const cardId = Number(
          await withTransientRetry("userDecrypt:peekOpp", () =>
            userDecryptEuint("euint8", hand[oppSlot.slot].card, gameAddress, activePlayer),
          ),
        );
        knownBySeat.get(oppSeat)!.set(oppSlot.slot, {
          slot: oppSlot.slot,
          instanceId: oppSlot.instanceId,
          cardId,
          rank: cardId % 13,
        });
        saveState("hit-power", { powerHit: true });
      } else if (!state.powerHit && currentPower === 11 && ownSlot && oppSlot) {
        await sendRobustContractTx("blindSwap", game.connect(activePlayer), "blindSwap", [
          gameId,
          activeSeat,
          ownSlot.slot,
          ownSlot.instanceId,
          oppSeat,
          oppSlot.slot,
          oppSlot.instanceId,
        ]);
        knownBySeat.get(activeSeat)!.delete(ownSlot.slot);
        knownBySeat.get(oppSeat)!.delete(oppSlot.slot);
        saveState("hit-power", { powerHit: true });
      } else if (!state.powerHit && currentPower === 12 && ownSlot && oppSlot) {
        await sendRobustContractTx("queenPeek", game.connect(activePlayer), "queenPeek", [
          gameId,
          activeSeat,
          ownSlot.slot,
          ownSlot.instanceId,
          oppSeat,
          oppSlot.slot,
          oppSlot.instanceId,
        ]);
        await sendRobustContractTx("queenSwap", game.connect(activePlayer), "queenSwap", [gameId]);
        knownBySeat.get(activeSeat)!.delete(ownSlot.slot);
        knownBySeat.get(oppSeat)!.delete(oppSlot.slot);
        saveState("hit-power", { powerHit: true });
      } else {
        await sendRobustContractTx("skipPower", game.connect(activePlayer), "skipPower", [gameId]);
      }
      phase = Number((await game.getGameState(gameId)).phase);
    }

    if (phase === 8) {
      stateRow = await game.getGameState(gameId);
      const discardRank = Number(stateRow.discardRank);
      const discardVersion = stateRow.discardVersion;

      // D. Snap-transfer TIMEOUT path on an opponent's known matching card
      if (!state.snapTransferTimeoutHit) {
        let triggered = false;
        for (let snapperSeat = 0; snapperSeat < PLAYERS_N && !triggered; snapperSeat++) {
          const snapperOwn = await firstOccupiedSlot(game, gameId, snapperSeat);
          if (!snapperOwn) continue;
          for (let oppSeat = 0; oppSeat < PLAYERS_N && !triggered; oppSeat++) {
            if (oppSeat === snapperSeat) continue;
            const oppHand = await game.getPlayerHand(gameId, oppSeat);
            const oppMatch = Array.from(knownBySeat.get(oppSeat)!.values()).find(
              (k) => k.rank === discardRank && oppHand[k.slot]?.occupied && Number(oppHand[k.slot].instanceId) === k.instanceId,
            );
            if (!oppMatch) continue;
            await sendRobustContractTx("snap(opponentForTimeout)", game.connect(players[snapperSeat]), "snap", [
              gameId,
              oppSeat,
              oppMatch.slot,
              oppMatch.instanceId,
              discardVersion,
            ]);
            await resolveDisclosureLoop(game, gameId, "resolveDisclosure(snap)", false);
            knownBySeat.get(oppSeat)!.delete(oppMatch.slot);
            const afterSnapPhase = Number((await game.getGameState(gameId)).phase);
            if (afterSnapPhase === 10) {
              // Deliberately do NOT call transferSnappedCard; wait deadline + 3s and call resolveSnapTransferTimeout from a non-involved seat
              await waitGameDeadline(game, gameId, "snapTransferTimeout");
              const selector = await game.getSnapTransferSelector(gameId);
              const proof = await withTransientRetry("decrypt:transferSelector", () =>
                publicDecryptHandles([selector]),
              );
              const nonInvolvedSeat = Array.from({ length: PLAYERS_N }, (_, s) => s).find(
                (s) => s !== snapperSeat && s !== oppSeat,
              ) ?? snapperSeat;
              await sendRobustContractTx(
                "resolveSnapTransferTimeout",
                game.connect(players[nonInvolvedSeat]),
                "resolveSnapTransferTimeout",
                [gameId, proof.abiEncodedClearValues, proof.decryptionProof],
              );
              const phaseAfterTimeout = Number((await game.getGameState(gameId)).phase);
              if (phaseAfterTimeout !== 8) {
                throw new Error(`Expected NORMAL_SNAP (8) after resolveSnapTransferTimeout, got ${phaseAfterTimeout}`);
              }
              saveState("hit-snapTransferTimeout", { snapTransferTimeoutHit: true });
              triggered = true;
            }
          }
        }
      }

      // C. Correct own snap
      stateRow = await game.getGameState(gameId);
      if (Number(stateRow.phase) === 8 && !state.ownSnapHit) {
        const currentRank = Number(stateRow.discardRank);
        const currentVersion = stateRow.discardVersion;
        for (let seat = 0; seat < PLAYERS_N; seat++) {
          const hand = await game.getPlayerHand(gameId, seat);
          const ownMatch = Array.from(knownBySeat.get(seat)!.values()).find(
            (k) => k.rank === currentRank && hand[k.slot]?.occupied && Number(hand[k.slot].instanceId) === k.instanceId,
          );
          if (!ownMatch) continue;
          await sendRobustContractTx("snap(own)", game.connect(players[seat]), "snap", [
            gameId,
            seat,
            ownMatch.slot,
            ownMatch.instanceId,
            currentVersion,
          ]);
          await resolveDisclosureLoop(game, gameId, "resolveDisclosure(snap)", false);
          knownBySeat.get(seat)!.delete(ownMatch.slot);
          if (Number((await game.getGameState(gameId)).phase) === 8) {
            saveState("hit-ownSnap", { ownSnapHit: true });
          }
          break;
        }
      }

      if (Number((await game.getGameState(gameId)).phase) === 8) {
        await waitGameDeadline(game, gameId, "normalSnap");
        await sendRobustContractTx("resolveTimeout(normalSnap)", game, "resolveTimeout", [gameId]);
      }
      phase = Number((await game.getGameState(gameId)).phase);
    }

    if (phase === 11) {
      const endgame = await game.getEndgameState(gameId);
      const allSeatsWrapped = state.seatsActed.length >= PLAYERS_N;
      const readyToCabo =
        !endgame.caboCalled &&
        allSeatsWrapped &&
        state.replaceHit &&
        state.powerHit &&
        state.ownSnapHit &&
        state.snapTransferTimeoutHit;
      if (readyToCabo) {
        const caboSeat = Number((await game.getGameState(gameId)).activeSeat);
        await sendRobustContractTx("callCabo", game.connect(players[caboSeat]), "callCabo", [gameId]);
        saveState("cabo-called");
      } else {
        const currentSeat = Number((await game.getGameState(gameId)).activeSeat);
        await sendRobustContractTx("continueAfterSnapWindow", game.connect(players[currentSeat]), "continueAfterSnapWindow", [gameId]);
      }
      phase = Number((await game.getGameState(gameId)).phase);
    }
  }

  // Verify all required scenario goals were hit
  if (!state.snapTransferTimeoutHit || !state.ownSnapHit || !state.replaceHit || !state.powerHit) {
    throw new Error(
      `Scenario requirements incomplete: replace=${state.replaceHit}, power=${state.powerHit}, ownSnap=${state.ownSnapHit}, snapTransferTimeout=${state.snapTransferTimeoutHit}, seatsActed=${state.seatsActed.length}/${PLAYERS_N}`,
    );
  }
  if (state.seatsActed.length < PLAYERS_N) {
    throw new Error(`Turn order did not wrap through all ${PLAYERS_N} seats (acted: ${state.seatsActed.join(",")})`);
  }

  if (phase === 12) {
    await waitGameDeadline(game, gameId, "finalSnap");
    await sendRobustContractTx("resolveTimeout(finalSnap)", game, "resolveTimeout", [gameId]);
    saveState("final-snap-closed");
    phase = Number((await game.getGameState(gameId)).phase);
  }

  if (phase === 13) {
    const progress = await game.getFinalRevealProgress(gameId);
    for (let chunkIndex = 0; chunkIndex < Number(progress.chunkCount); chunkIndex++) {
      const chunk = await game.getFinalRevealChunk(gameId, chunkIndex);
      if (Boolean(chunk.verified)) continue;
      const proof = await withTransientRetry(`decrypt:finalChunk(${chunkIndex})`, () =>
        publicDecryptHandles(chunk.handles),
      );
      await sendRobustContractTx(`resolveFinalRevealChunk(${chunkIndex})`, game, "resolveFinalRevealChunk", [
        gameId,
        chunkIndex,
        chunk.requestId,
        proof.abiEncodedClearValues,
        proof.decryptionProof,
      ]);
    }
    saveState("final-reveal-complete");
  }

  const results = await game.getFinalRevealResults(gameId);
  const scores = results[0].slice(0, PLAYERS_N).map((v: bigint) => Number(v));
  const ranks = results[1].slice(0, PLAYERS_N).map((v: bigint) => Number(v));
  const winners = results[2].slice(0, PLAYERS_N).map((v: boolean) => Boolean(v));
  const onChainPayouts = results[3].slice(0, PLAYERS_N).map((v: bigint) => BigInt(v));

  const expectedPayouts = computeExpectedPayouts(scores, stake, PLAYERS_N);
  for (let i = 0; i < PLAYERS_N; i++) {
    if (onChainPayouts[i] !== expectedPayouts[i]) {
      throw new Error(`Payout mismatch for seat ${i}: onChain=${onChainPayouts[i]}, expected=${expectedPayouts[i]}`);
    }
  }

  for (let seat = 0; seat < PLAYERS_N; seat++) {
    if (!winners[seat]) continue;
    try {
      await sendRobustContractTx(`claimPayout(${seat})`, game.connect(players[seat]), "claimPayout", [gameId]);
    } catch (error) {
      const decoded = (error as { decoded?: string[] })?.decoded ?? [];
      if (!decoded.includes("PayoutAlreadyClaimed") && !/PayoutAlreadyClaimed/i.test(safeError(error))) {
        throw error;
      }
    }
  }
  saveState("payouts-claimed");

  const tableRows: Array<{
    player: string;
    before: string;
    after: string;
    delta: string;
    expectedDelta: string;
    score: number;
    rank: number;
    winner: boolean;
  }> = [];
  let sumDelta = 0n;
  for (let i = 0; i < PLAYERS_N; i++) {
    const handle = await token.confidentialBalanceOf(players[i].address);
    const afterBal = await withTransientRetry(`userDecrypt:after(${i})`, () =>
      userDecryptEuint("euint64", handle, tokenAddress, players[i]),
    );
    const beforeBal = BigInt(state.beforeBalances[i]);
    const delta = afterBal - beforeBal;
    const expectedDelta = expectedPayouts[i] - stake;
    sumDelta += delta;
    tableRows.push({
      player: `seat-${i} (${players[i].address})`,
      before: beforeBal.toString(),
      after: afterBal.toString(),
      delta: delta.toString(),
      expectedDelta: expectedDelta.toString(),
      score: scores[i],
      rank: ranks[i],
      winner: winners[i],
    });
    if (delta !== expectedDelta) {
      console.table(tableRows);
      throw new Error(`Balance delta mismatch for seat ${i}: delta=${delta}, expected=${expectedDelta}`);
    }
  }

  console.table(tableRows);
  const conserved = sumDelta === 0n;
  if (!conserved) {
    throw new Error(`Conservation check failed: sum(deltas) = ${sumDelta}`);
  }

  saveState("completed");
  console.log(JSON.stringify({
    smoke3Completed: true,
    players: PLAYERS_N,
    gameId: gameId.toString(),
    snapTransferTimeoutHit: state.snapTransferTimeoutHit,
    conserved,
  }));
}

main().catch((error: unknown) => {
  const txHash = typeof error === "object" && error !== null && "hash" in error ? String((error as any).hash) : null;
  console.error(JSON.stringify({
    stopped: true,
    step: state.step,
    gameId: state.gameId,
    txHash,
    error: sanitizeDiagnosticError(error),
  }));
  saveJson(SMOKE3_STATE_PATH, state);
  process.exitCode = 1;
});
