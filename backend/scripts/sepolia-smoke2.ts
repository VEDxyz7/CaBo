import hre, { ethers } from "hardhat";
import {
  DEPLOYMENT_PATH,
  FIXED_UNDERLYING_ADDRESS,
  getRealTokenContract,
  isLocalMode,
  loadJson,
  publicDecryptHandles,
  requireAddress,
  safeError,
  saveJson,
  sendContractTx,
  userDecryptEuint,
  waitGameDeadline,
} from "./sepolia-common";
import { sanitizeDiagnosticError } from "./sepolia-diagnose-core";
import { resolve } from "node:path";

const SMOKE2_STATE_PATH = resolve(
  __dirname,
  isLocalMode() ? "../smoke2-state.local.json" : "../smoke2-state.json",
);

type HitPaths = {
  replaceCard: boolean;
  correctOwnSnap: boolean;
  wrongSnap: boolean;
  correctOpponentSnapWithTransfer: boolean;
  peekOwn7or8: boolean;
  peekOpponent9or10: boolean;
  jackBlindSwap: boolean;
  queenPeekAndSwap: boolean;
  leaveLobbyRefund: boolean;
};

type Smoke2State = {
  network: "hardhat" | "sepolia";
  gameAddress: string | null;
  tokenAddress: string | null;
  stakeBaseUnits: string;
  walletAddresses: string[];
  currentGameId: string | null;
  currentGameBeforeBalances?: string[];
  leaveLobbyGameId: string | null;
  gamesAttempted: number;
  step: string;
  hitPaths: HitPaths;
};

const initialState: Smoke2State = {
  network: isLocalMode() ? "hardhat" : "sepolia",
  gameAddress: null,
  tokenAddress: null,
  stakeBaseUnits: "1000000",
  walletAddresses: [],
  currentGameId: null,
  leaveLobbyGameId: null,
  gamesAttempted: 0,
  step: "initialized",
  hitPaths: {
    replaceCard: false,
    correctOwnSnap: false,
    wrongSnap: false,
    correctOpponentSnapWithTransfer: false,
    peekOwn7or8: false,
    peekOpponent9or10: false,
    jackBlindSwap: false,
    queenPeekAndSwap: false,
    leaveLobbyRefund: false,
  },
};

let state = loadJson<Smoke2State>(SMOKE2_STATE_PATH, initialState);

function saveState(step: string, extra: Partial<Smoke2State> = {}) {
  state = { ...state, step, ...extra };
  saveJson(SMOKE2_STATE_PATH, state);
  console.log(JSON.stringify({ stateSaved: true, step, currentGameId: state.currentGameId, hitPaths: state.hitPaths }));
}

function allGameplayPathsHit(hit: HitPaths): boolean {
  return (
    hit.replaceCard &&
    hit.correctOwnSnap &&
    hit.wrongSnap &&
    hit.correctOpponentSnapWithTransfer &&
    hit.peekOwn7or8 &&
    hit.peekOpponent9or10 &&
    hit.jackBlindSwap &&
    hit.queenPeekAndSwap
  );
}

async function deployLocal(): Promise<{ token: any; game: any; signers: any[] }> {
  await hre.fhevm.initializeCLIApi();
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
  return { token, game, signers };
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
          players: signers.slice(0, 2),
          gameAddress: state.gameAddress,
          tokenAddress: state.tokenAddress,
        };
      }
    }
    const deployed = await deployLocal();
    const players = deployed.signers.slice(0, 2);
    const gameAddress = await deployed.game.getAddress();
    const tokenAddress = await deployed.token.getAddress();
    saveState("deployed-local", {
      gameAddress,
      tokenAddress,
      walletAddresses: players.map((p: any) => p.address),
    });
    return { token: deployed.token, game: deployed.game, players, gameAddress, tokenAddress };
  }

  const deployment = loadJson<any>(DEPLOYMENT_PATH, null);
  if (!deployment?.gameAddress) throw new Error("Sepolia deployment is missing; run sepolia:deploy first");
  const rpcUrl = process.env.SEPOLIA_RPC_URL?.trim();
  if (!rpcUrl) throw new Error("SEPOLIA_RPC_URL is required");
  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const pk0 = process.env.PRIVATE_KEY?.trim();
  const pk1 = process.env.PLAYER1_PRIVATE_KEY?.trim();
  if (!pk0 || !pk1) throw new Error("PRIVATE_KEY and PLAYER1_PRIVATE_KEY are required");
  const players = [new ethers.Wallet(pk0, provider), new ethers.Wallet(pk1, provider)];
  const gameAddress = requireAddress(deployment.gameAddress, "Deployment game address");
  const tokenAddress = requireAddress(deployment.tokenAddress, "Deployment token address");
  const game = await ethers.getContractAt("CaboGame", gameAddress, players[0]);
  const token = getRealTokenContract(tokenAddress, players[0]);
  saveState("connected-sepolia", {
    gameAddress,
    tokenAddress,
    walletAddresses: players.map((p) => p.address),
  });
  return { token, game, players, gameAddress, tokenAddress };
}

async function ensureFundedAndOperator(token: any, gameAddress: string, tokenAddress: string, players: any[], stake: bigint) {
  if (isLocalMode()) {
    for (const player of players) {
      await sendContractTx("mint", token, "mint", [player.address, stake]);
      const block = await ethers.provider.getBlock("latest");
      await sendContractTx("setOperator", token.connect(player), "setOperator", [
        gameAddress,
        BigInt(block!.timestamp) + 3600n,
      ]);
    }
    return;
  }
  const underlyingAddress = requireAddress(FIXED_UNDERLYING_ADDRESS, "Underlying token address");
  const underlying = new ethers.Contract(underlyingAddress, [
    "function mint(address,uint256)",
    "function approve(address,uint256) returns (bool)",
  ], players[0]);
  for (const player of players) {
    const u = underlying.connect(player) as any;
    await sendContractTx("mintUnderlying", u, "mint", [player.address, stake]);
    await sendContractTx("approveUnderlying", u, "approve", [tokenAddress, stake]);
    const w = token.connect(player) as any;
    await sendContractTx("wrap", w, "wrap", [player.address, stake]);
    const block = await player.provider.getBlock("latest");
    await sendContractTx("setOperator", w, "setOperator", [
      gameAddress,
      BigInt(block!.timestamp) + 3600n,
    ]);
  }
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
    const pending = await game.getPendingDisclosure(gameId);
    const handles = Number(pending.handleCount) === 2 ? [pending.handle0, pending.handle1] : [pending.handle0];
    const proof = await publicDecryptHandles(handles);
    await sendContractTx(label, game, "resolveDisclosure", [
      gameId,
      proof.abiEncodedClearValues,
      proof.decryptionProof,
    ]);
    if (!retryOnFalse || handles.length !== 1) return true;
    const valid = await decodeBoolean(proof);
    if (valid) return true;
  }
  return false;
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

async function checkAndHandleExpiredOrStale(
  token: any,
  game: any,
  gameId: bigint,
  players: any[],
  tokenAddress: string,
): Promise<{ abandoned: boolean; timedOut: boolean }> {
  const provider = (game.runner?.provider ?? ethers.provider) as typeof ethers.provider;
  const latestBlock = await provider.getBlock("latest");
  const now = BigInt(latestBlock!.timestamp);
  const stateRow = await game.getGameState(gameId);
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
    await sendContractTx("abandonGame", game, "abandonGame", [gameId]);
    const maxPlayers = Number(stateRow.maxPlayers);
    for (let seat = 0; seat < maxPlayers; seat++) {
      const seatInfo = await game.getSeat(gameId, seat);
      const wallet = String(seatInfo.wallet ?? seatInfo[0]).toLowerCase();
      if (wallet === ethers.ZeroAddress.toLowerCase()) continue;
      const fundingStatus = Number(await game.getFundingStatus(gameId, seat));
      if (fundingStatus === 1 || fundingStatus === 2 || fundingStatus === 3) {
        const player = players.find((p) => p.address.toLowerCase() === wallet);
        if (!player) continue;
        await sendContractTx("claimRefund(abandon)", game.connect(player), "claimRefund", [gameId]);
        const afterBalance = await userDecryptEuint(
          "euint64",
          await token.confidentialBalanceOf(player.address),
          tokenAddress,
          player,
        );
        const beforeBalance = state.currentGameBeforeBalances?.[seat];
        if (beforeBalance !== undefined && afterBalance !== BigInt(beforeBalance)) {
          throw new Error(`Abandon refund mismatch for seat ${seat}: before=${beforeBalance}, after=${afterBalance}`);
        }
        console.log(JSON.stringify({
          function: "claimRefund(abandon)",
          seat,
          beforeBalance: beforeBalance ?? null,
          afterBalance: afterBalance.toString(),
        }));
      }
    }
    saveState("abandoned-stale-game", { currentGameId: null, currentGameBeforeBalances: undefined });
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
    const proof = await publicDecryptHandles([selector]);
    await sendContractTx("resolveSnapTransferTimeout(expired)", game, "resolveSnapTransferTimeout", [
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
    await sendContractTx("resolveTimeout(expired)", game, "resolveTimeout", [gameId]);
    return { abandoned: false, timedOut: true };
  }

  return { abandoned: false, timedOut: false };
}

async function playOneGame(
  token: any,
  game: any,
  players: any[],
  gameAddress: string,
  tokenAddress: string,
  stake: bigint,
): Promise<void> {
  let gameId = state.currentGameId ? BigInt(state.currentGameId) : null;
  if (!gameId) {
    await ensureFundedAndOperator(token, gameAddress, tokenAddress, players, stake);
    const beforeBalances: string[] = [];
    for (const player of players) {
      const bal = await userDecryptEuint(
        "euint64",
        await token.confidentialBalanceOf(player.address),
        tokenAddress,
        player,
      );
      beforeBalances.push(bal.toString());
    }
    await sendContractTx("createGame", game.connect(players[0]), "createGame", [
      { maxPlayers: 2, stake, preset: 2 },
    ]);
    gameId = (await game.nextGameId()) - 1n;
    saveState("smoke2-game-created", {
      currentGameId: gameId.toString(),
      currentGameBeforeBalances: beforeBalances,
      gamesAttempted: state.gamesAttempted + 1,
    });
  }

  const resumeCheck = await checkAndHandleExpiredOrStale(token, game, gameId, players, tokenAddress);
  if (resumeCheck.abandoned) return;

  let phase = Number((await game.getGameState(gameId)).phase);
  if (phase === 0) {
    const seatedWallets = new Set<string>();
    for (let seat = 0; seat < players.length; seat++) {
      const seatInfo = await game.getSeat(gameId, seat);
      const wallet = String(seatInfo.wallet ?? seatInfo[0]).toLowerCase();
      if (wallet !== ethers.ZeroAddress.toLowerCase()) seatedWallets.add(wallet);
    }
    for (let i = 0; i < players.length; i++) {
      if (!seatedWallets.has(players[i].address.toLowerCase())) {
        await sendContractTx("joinGame", game.connect(players[i]), "joinGame", [gameId]);
      }
    }
    for (let seat = 0; seat < players.length; seat++) {
      const status = Number(await game.getFundingStatus(gameId, seat));
      if (status === 1) {
        const handle = await game.getFundingValidityHandle(gameId, seat);
        const proof = await publicDecryptHandles([handle]);
        await sendContractTx("confirmFunding", game, "confirmFunding", [
          gameId,
          seat,
          proof.abiEncodedClearValues,
          proof.decryptionProof,
        ]);
      }
    }
    await sendContractTx("startGame", game.connect(players[0]), "startGame", [gameId]);
    phase = Number((await game.getGameState(gameId)).phase);
  }

  if (phase === 1) {
    while (Number((await game.getGameState(gameId)).phase) === 1) {
      await sendContractTx("dealBatch", game, "dealBatch", [gameId]);
      await resolveDisclosureLoop(game, gameId, "resolveDisclosure(dealBatch)", true);
    }
    phase = Number((await game.getGameState(gameId)).phase);
  }

  if (phase === 2) {
    for (let attempt = 0; attempt < 20; attempt++) {
      const pending = await game.getPendingDisclosure(gameId);
      const proof = await publicDecryptHandles([pending.handle0]);
      const starter = ethers.AbiCoder.defaultAbiCoder().decode(["uint256"], proof.abiEncodedClearValues)[0] as bigint;
      await sendContractTx("resolveStarter", game, "resolveStarter", [
        gameId,
        proof.abiEncodedClearValues,
        proof.decryptionProof,
      ]);
      if (starter < 2n) break;
    }
    phase = Number((await game.getGameState(gameId)).phase);
  }

  // Known cards per seat (from bottom-two initial peek + draws/peeks)
  const knownBySeat: Map<number, Map<number, KnownSlot>> = new Map([
    [0, new Map()],
    [1, new Map()],
  ]);

  const refreshBottomTwoKnown = async () => {
    for (let seat = 0; seat < 2; seat++) {
      const hand = await game.getPlayerHand(gameId, seat);
      for (const slot of [2, 3]) {
        if (hand[slot]?.occupied && !knownBySeat.get(seat)!.has(slot)) {
          try {
            const cardId = Number(await userDecryptEuint("euint8", hand[slot].card, gameAddress, players[seat]));
            knownBySeat.get(seat)!.set(slot, {
              slot,
              instanceId: Number(hand[slot].instanceId),
              cardId,
              rank: cardId % 13,
            });
          } catch {
            // Ignore if ACL not available for this slot
          }
        }
      }
    }
  };

  if (phase === 3) {
    await refreshBottomTwoKnown();
    for (let seat = 0; seat < 2; seat++) {
      if (!(await game.ready(gameId, seat))) {
        await sendContractTx("markReady", game.connect(players[seat]), "markReady", [gameId]);
      }
    }
    phase = Number((await game.getGameState(gameId)).phase);
  } else if (phase >= 4 && phase < 14) {
    await refreshBottomTwoKnown();
  }

  // Play turns until game finishes or all paths hit + CABO finishes
  for (let turn = 0; turn < 14 && phase >= 4 && phase < 12; turn++) {
    const turnExpiryCheck = await checkAndHandleExpiredOrStale(token, game, gameId, players, tokenAddress);
    if (turnExpiryCheck.abandoned) return;
    let stateRow = await game.getGameState(gameId);
    phase = Number(stateRow.phase);
    if (phase >= 12) break;
    const activeSeat = Number(stateRow.activeSeat);
    const oppSeat = activeSeat === 0 ? 1 : 0;
    const activePlayer = players[activeSeat];

    if (phase === 4) {
      await sendContractTx("drawCard", game.connect(activePlayer), "drawCard", [gameId]);
      phase = Number((await game.getGameState(gameId)).phase);
    }
    if (phase === 6) {
      const pending = await game.getPendingDisclosure(gameId);
      const kind = Number(pending.kind);
      if (kind === 7 || kind === 9 || kind === 6 || kind === 8) {
        await resolveDisclosureLoop(game, gameId, "resolveDisclosure(draw)", true);
      } else {
        await resolveDisclosureLoop(game, gameId, "resolveDisclosure(pending)", false);
      }
      phase = Number((await game.getGameState(gameId)).phase);
    }

    if (phase === 5) {
      const [drawnHandle] = await game.connect(activePlayer).getDrawnCard(gameId);
      const drawnCardId = Number(await userDecryptEuint("euint8", drawnHandle, gameAddress, activePlayer));
      const drawnRank = drawnCardId % 13;
      const needsPower =
        ((drawnRank === 6 || drawnRank === 7) && !state.hitPaths.peekOwn7or8) ||
        ((drawnRank === 8 || drawnRank === 9) && !state.hitPaths.peekOpponent9or10) ||
        (drawnRank === 10 && !state.hitPaths.jackBlindSwap) ||
        (drawnRank === 11 && !state.hitPaths.queenPeekAndSwap);

      const ownSlot = await firstOccupiedSlot(game, gameId, activeSeat);
      if (!needsPower && !state.hitPaths.replaceCard && ownSlot) {
        await sendContractTx("replaceCard", game.connect(activePlayer), "replaceCard", [
          gameId,
          ownSlot.slot,
          ownSlot.instanceId,
        ]);
        await resolveDisclosureLoop(game, gameId, "resolveDisclosure(replace)");
        const updatedHand = await game.getPlayerHand(gameId, activeSeat);
        knownBySeat.get(activeSeat)!.set(ownSlot.slot, {
          slot: ownSlot.slot,
          instanceId: Number(updatedHand[ownSlot.slot].instanceId),
          cardId: drawnCardId,
          rank: drawnRank,
        });
        state.hitPaths.replaceCard = true;
        saveState("hit-replaceCard");
      } else {
        await sendContractTx("discardCard", game.connect(activePlayer), "discardCard", [gameId]);
        await resolveDisclosureLoop(game, gameId, "resolveDisclosure(discard)");
      }
      phase = Number((await game.getGameState(gameId)).phase);
    }

    if (phase === 7) {
      const currentPower = Number((await game.getGameState(gameId)).currentPower);
      const ownSlot = await firstOccupiedSlot(game, gameId, activeSeat);
      const oppSlot = await firstOccupiedSlot(game, gameId, oppSeat);
      if ((currentPower === 7 || currentPower === 8) && !state.hitPaths.peekOwn7or8 && ownSlot) {
        await sendContractTx("peekOwnCard", game.connect(activePlayer), "peekOwnCard", [
          gameId,
          ownSlot.slot,
          ownSlot.instanceId,
        ]);
        const hand = await game.getPlayerHand(gameId, activeSeat);
        const cardId = Number(await userDecryptEuint("euint8", hand[ownSlot.slot].card, gameAddress, activePlayer));
        knownBySeat.get(activeSeat)!.set(ownSlot.slot, {
          slot: ownSlot.slot,
          instanceId: ownSlot.instanceId,
          cardId,
          rank: cardId % 13,
        });
        state.hitPaths.peekOwn7or8 = true;
        saveState("hit-peekOwn7or8");
      } else if ((currentPower === 9 || currentPower === 10) && !state.hitPaths.peekOpponent9or10 && oppSlot) {
        await sendContractTx("peekOpponentCard", game.connect(activePlayer), "peekOpponentCard", [
          gameId,
          oppSeat,
          oppSlot.slot,
          oppSlot.instanceId,
        ]);
        const hand = await game.getPlayerHand(gameId, oppSeat);
        const cardId = Number(await userDecryptEuint("euint8", hand[oppSlot.slot].card, gameAddress, activePlayer));
        knownBySeat.get(oppSeat)!.set(oppSlot.slot, {
          slot: oppSlot.slot,
          instanceId: oppSlot.instanceId,
          cardId,
          rank: cardId % 13,
        });
        state.hitPaths.peekOpponent9or10 = true;
        saveState("hit-peekOpponent9or10");
      } else if (currentPower === 11 && !state.hitPaths.jackBlindSwap && ownSlot && oppSlot) {
        await sendContractTx("blindSwap", game.connect(activePlayer), "blindSwap", [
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
        state.hitPaths.jackBlindSwap = true;
        saveState("hit-jackBlindSwap");
      } else if (currentPower === 12 && !state.hitPaths.queenPeekAndSwap && ownSlot && oppSlot) {
        await sendContractTx("queenPeek", game.connect(activePlayer), "queenPeek", [
          gameId,
          activeSeat,
          ownSlot.slot,
          ownSlot.instanceId,
          oppSeat,
          oppSlot.slot,
          oppSlot.instanceId,
        ]);
        await sendContractTx("queenSwap", game.connect(activePlayer), "queenSwap", [gameId]);
        knownBySeat.get(activeSeat)!.delete(ownSlot.slot);
        knownBySeat.get(oppSeat)!.delete(oppSlot.slot);
        state.hitPaths.queenPeekAndSwap = true;
        saveState("hit-queenPeekAndSwap");
      } else {
        await sendContractTx("skipPower", game.connect(activePlayer), "skipPower", [gameId]);
      }
      phase = Number((await game.getGameState(gameId)).phase);
    }

    if (phase === 8) {
      stateRow = await game.getGameState(gameId);
      const discardRank = Number(stateRow.discardRank);
      const discardVersion = stateRow.discardVersion;

      // 1) Try correct own snap if needed & known
      if (!state.hitPaths.correctOwnSnap) {
        for (const seat of [0, 1]) {
          const hand = await game.getPlayerHand(gameId, seat);
          const match = Array.from(knownBySeat.get(seat)!.values()).find(
            (k) => k.rank === discardRank && hand[k.slot]?.occupied && Number(hand[k.slot].instanceId) === k.instanceId,
          );
          if (match) {
            await sendContractTx("snap(correctOwn)", game.connect(players[seat]), "snap", [
              gameId,
              seat,
              match.slot,
              match.instanceId,
              discardVersion,
            ]);
            await resolveDisclosureLoop(game, gameId, "resolveDisclosure(snap)");
            knownBySeat.get(seat)!.delete(match.slot);
            if (Number((await game.getGameState(gameId)).phase) === 8) {
              state.hitPaths.correctOwnSnap = true;
              saveState("hit-correctOwnSnap");
            }
            break;
          }
        }
      }

      // 2) Try correct opponent snap + transfer if needed & known
      stateRow = await game.getGameState(gameId);
      if (Number(stateRow.phase) === 8 && !state.hitPaths.correctOpponentSnapWithTransfer) {
        const currentRank = Number(stateRow.discardRank);
        const currentVersion = stateRow.discardVersion;
        for (const snapperSeat of [0, 1]) {
          const opp = snapperSeat === 0 ? 1 : 0;
          const snapperOwnSlot = await firstOccupiedSlot(game, gameId, snapperSeat);
          const oppHand = await game.getPlayerHand(gameId, opp);
          const oppMatch = Array.from(knownBySeat.get(opp)!.values()).find(
            (k) => k.rank === currentRank && oppHand[k.slot]?.occupied && Number(oppHand[k.slot].instanceId) === k.instanceId,
          );
          if (snapperOwnSlot && oppMatch) {
            await sendContractTx("snap(correctOpponent)", game.connect(players[snapperSeat]), "snap", [
              gameId,
              opp,
              oppMatch.slot,
              oppMatch.instanceId,
              currentVersion,
            ]);
            await resolveDisclosureLoop(game, gameId, "resolveDisclosure(snap)");
            knownBySeat.get(opp)!.delete(oppMatch.slot);
            if (Number((await game.getGameState(gameId)).phase) === 10) {
              const sourceSlot = await firstOccupiedSlot(game, gameId, snapperSeat);
              if (sourceSlot) {
                await sendContractTx("transferSnappedCard", game.connect(players[snapperSeat]), "transferSnappedCard", [
                  gameId,
                  sourceSlot.slot,
                  sourceSlot.instanceId,
                ]);
                knownBySeat.get(snapperSeat)!.delete(sourceSlot.slot);
                state.hitPaths.correctOpponentSnapWithTransfer = true;
                saveState("hit-correctOpponentSnapWithTransfer");
              }
            }
            break;
          }
        }
      }

      // 3) Try wrong snap (penalty) if needed
      stateRow = await game.getGameState(gameId);
      if (Number(stateRow.phase) === 8 && !state.hitPaths.wrongSnap) {
        const currentRank = Number(stateRow.discardRank);
        const currentVersion = stateRow.discardVersion;
        const hand0 = await game.getPlayerHand(gameId, 0);
        const nonMatch = Array.from(knownBySeat.get(0)!.values()).find(
          (k) => k.rank !== currentRank && hand0[k.slot]?.occupied && Number(hand0[k.slot].instanceId) === k.instanceId,
        );
        const fallback = await firstOccupiedSlot(game, gameId, 0);
        const target = nonMatch ?? fallback;
        if (target) {
          await sendContractTx("snap(wrong)", game.connect(players[0]), "snap", [
            gameId,
            0,
            target.slot,
            target.instanceId,
            currentVersion,
          ]);
          await resolveDisclosureLoop(game, gameId, "resolveDisclosure(snap)");
          knownBySeat.get(0)!.delete(target.slot);
          const afterSnapPhase = Number((await game.getGameState(gameId)).phase);
          if (afterSnapPhase === 6) {
            await resolveDisclosureLoop(game, gameId, "resolveDisclosure(penalties)");
            state.hitPaths.wrongSnap = true;
            saveState("hit-wrongSnap");
          } else if (afterSnapPhase === 8) {
            state.hitPaths.correctOwnSnap = true;
            saveState("hit-correctOwnSnap");
          }
        }
      }

      // Close normal snap window
      if (Number((await game.getGameState(gameId)).phase) === 8) {
        await waitGameDeadline(game, gameId, "normalSnap");
        await sendContractTx("resolveTimeout(normalSnap)", game, "resolveTimeout", [gameId]);
      }
      phase = Number((await game.getGameState(gameId)).phase);
    }

    if (phase === 11) {
      const endgame = await game.getEndgameState(gameId);
      if (!endgame.caboCalled && allGameplayPathsHit(state.hitPaths)) {
        const caboSeat = Number((await game.getGameState(gameId)).activeSeat);
        await sendContractTx("callCabo", game.connect(players[caboSeat]), "callCabo", [gameId]);
      } else {
        await waitGameDeadline(game, gameId, "caboDecision");
        await sendContractTx("resolveTimeout(caboDecision)", game, "resolveTimeout", [gameId]);
      }
      phase = Number((await game.getGameState(gameId)).phase);
    }
  }

  // Finish game if it reached FINAL_SNAP / FINAL_REVEAL
  if (phase === 12) {
    await waitGameDeadline(game, gameId, "finalSnap");
    await sendContractTx("resolveTimeout(finalSnap)", game, "resolveTimeout", [gameId]);
    phase = Number((await game.getGameState(gameId)).phase);
  }
  if (phase === 13) {
    const progress = await game.getFinalRevealProgress(gameId);
    for (let chunkIndex = 0; chunkIndex < Number(progress.chunkCount); chunkIndex++) {
      const chunk = await game.getFinalRevealChunk(gameId, chunkIndex);
      const proof = await publicDecryptHandles(chunk.handles);
      await sendContractTx("resolveFinalRevealChunk", game, "resolveFinalRevealChunk", [
        gameId,
        chunkIndex,
        chunk.requestId,
        proof.abiEncodedClearValues,
        proof.decryptionProof,
      ]);
    }
    const results = await game.getFinalRevealResults(gameId);
    const winners = results[2].map((w: boolean, seat: number) => ({ seat, w })).filter((r: any) => r.w);
    for (const row of winners) {
      await sendContractTx("claimPayout", game.connect(players[row.seat]), "claimPayout", [gameId]);
    }
  }

  saveState("smoke2-game-finished", { currentGameId: null, currentGameBeforeBalances: undefined });
}

async function runLeaveLobbyRefund(
  token: any,
  game: any,
  players: any[],
  gameAddress: string,
  tokenAddress: string,
  stake: bigint,
): Promise<void> {
  if (state.hitPaths.leaveLobbyRefund) return;
  await ensureFundedAndOperator(token, gameAddress, tokenAddress, [players[0]], stake);
  const beforeBalance = await userDecryptEuint(
    "euint64",
    await token.confidentialBalanceOf(players[0].address),
    tokenAddress,
    players[0],
  );
  await sendContractTx("createGame(leaveLobby)", game.connect(players[0]), "createGame", [
    { maxPlayers: 2, stake, preset: 2 },
  ]);
  const leaveGameId = (await game.nextGameId()) - 1n;
  saveState("leaveLobby-created", { leaveLobbyGameId: leaveGameId.toString() });

  await sendContractTx("joinGame(leaveLobby)", game.connect(players[0]), "joinGame", [leaveGameId]);
  await sendContractTx("leaveLobby", game.connect(players[0]), "leaveLobby", [leaveGameId]);
  const fundingStatus = Number(await game.getFundingStatus(leaveGameId, 0));
  if (fundingStatus !== 4) {
    throw new Error(`Expected FundingStatus.REFUNDED (4) after leaveLobby, got ${fundingStatus}`);
  }
  const afterBalance = await userDecryptEuint(
    "euint64",
    await token.confidentialBalanceOf(players[0].address),
    tokenAddress,
    players[0],
  );
  if (afterBalance !== beforeBalance) {
    throw new Error(`leaveLobby refund balance mismatch: before=${beforeBalance}, after=${afterBalance}`);
  }
  state.hitPaths.leaveLobbyRefund = true;
  saveState("hit-leaveLobbyRefund");
}

async function main(): Promise<void> {
  const { token, game, players, gameAddress, tokenAddress } = await setupEnv();
  const decimals = Number(await token.decimals());
  const stake = 10n ** BigInt(decimals);
  state.stakeBaseUnits = stake.toString();

  while (!allGameplayPathsHit(state.hitPaths) && state.gamesAttempted < 15) {
    await playOneGame(token, game, players, gameAddress, tokenAddress, stake);
  }

  await runLeaveLobbyRefund(token, game, players, gameAddress, tokenAddress, stake);

  console.log(JSON.stringify({
    smoke2Completed: allGameplayPathsHit(state.hitPaths) && state.hitPaths.leaveLobbyRefund,
    gamesAttempted: state.gamesAttempted,
    hitPaths: state.hitPaths,
  }, null, 2));
  saveState("completed");
}

main().catch((error: unknown) => {
  const txHash = typeof error === "object" && error !== null && "hash" in error ? String((error as any).hash) : null;
  console.error(JSON.stringify({
    stopped: true,
    step: state.step,
    currentGameId: state.currentGameId,
    txHash,
    hitPaths: state.hitPaths,
    error: sanitizeDiagnosticError(error),
  }));
  saveJson(SMOKE2_STATE_PATH, state);
  process.exitCode = 1;
});
