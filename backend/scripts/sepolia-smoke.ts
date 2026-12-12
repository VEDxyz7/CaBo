import hre, { ethers } from "hardhat";
import {
  FIXED_UNDERLYING_ADDRESS,
  SMOKE_STATE_PATH,
  DEPLOYMENT_PATH,
  getRealTokenContract,
  isLocalMode,
  loadJson,
  publicDecryptHandles,
  requireAddress,
  requireRpcUrl,
  safeError,
  saveJson,
  sendContractTx,
  userDecryptEuint,
  waitGameDeadline,
} from "./sepolia-common";
import { sanitizeDiagnosticError } from "./sepolia-diagnose-core";

type SmokeState = {
  network: "hardhat" | "sepolia";
  gameId: string | null;
  step: string;
  gameAddress: string | null;
  tokenAddress: string | null;
  stakeBaseUnits: string;
  walletAddresses: string[];
  beforeBalances?: string[];
};

const initialState: SmokeState = {
  network: isLocalMode() ? "hardhat" : "sepolia",
  gameId: null,
  step: "initialized",
  gameAddress: null,
  tokenAddress: null,
  stakeBaseUnits: "1000000",
  walletAddresses: [],
};

let state = loadJson<SmokeState>(SMOKE_STATE_PATH, initialState);

function advance(step: string, extra: Partial<SmokeState> = {}) {
  state = { ...state, step, ...extra };
  saveJson(SMOKE_STATE_PATH, state);
  console.log(JSON.stringify({ stateSaved: true, step, gameId: state.gameId }));
}

async function waitDeadline(game: any, gameId: bigint, label: string): Promise<void> {
  return waitGameDeadline(game, gameId, label);
}

async function publicDecrypt(handles: readonly string[]) {
  return publicDecryptHandles(handles);
}

async function resolvePending(
  game: any,
  gameId: bigint,
  kind: "funding" | "starter" | "deal" | "draw" | "discard" | "chunk",
) {
  if (kind === "funding") return;
  if (kind === "chunk") return;
  const pending = await game.getPendingDisclosure(gameId);
  const proof = await publicDecrypt([pending.handle0]);
  await sendContractTx("resolveDisclosure", game, "resolveDisclosure", [
    gameId,
    proof.abiEncodedClearValues,
    proof.decryptionProof,
  ]);
  return proof;
}

async function deployLocal(): Promise<{ token: any; game: any; libraries: Record<string, string>; signers: any[] }> {
  await hre.fhevm.initializeCLIApi();
  const signers = await ethers.getSigners();
  const tokenFactory = await ethers.getContractFactory("MockERC7984");
  const token = await tokenFactory.deploy();
  await token.waitForDeployment();

  const samplerFactory = await ethers.getContractFactory("CardSampler");
  const sampler = await samplerFactory.deploy();
  await sampler.waitForDeployment();
  const snapFactory = await ethers.getContractFactory("SnapEngine");
  const snap = await snapFactory.deploy();
  await snap.waitForDeployment();
  const powerFactory = await ethers.getContractFactory("PowerEngine");
  const power = await powerFactory.deploy();
  await power.waitForDeployment();
  const g3Factory = await ethers.getContractFactory("G3Engine", {
    libraries: { CardSampler: await sampler.getAddress(), SnapEngine: await snap.getAddress() },
  });
  const g3 = await g3Factory.deploy();
  await g3.waitForDeployment();
  const g2Factory = await ethers.getContractFactory("G2Engine", {
    libraries: { CardSampler: await sampler.getAddress(), G3Engine: await g3.getAddress(), PowerEngine: await power.getAddress() },
  });
  const g2 = await g2Factory.deploy();
  await g2.waitForDeployment();
  const g4Factory = await ethers.getContractFactory("G4Engine");
  const g4 = await g4Factory.deploy();
  await g4.waitForDeployment();
  const libraries = {
    CardSampler: await sampler.getAddress(),
    SnapEngine: await snap.getAddress(),
    PowerEngine: await power.getAddress(),
    G3Engine: await g3.getAddress(),
    G2Engine: await g2.getAddress(),
    G4Engine: await g4.getAddress(),
  };
  const factory = await ethers.getContractFactory("CaboGame", {
    libraries: {
      SnapEngine: libraries.SnapEngine,
      G3Engine: libraries.G3Engine,
      PowerEngine: libraries.PowerEngine,
      G2Engine: libraries.G2Engine,
      G4Engine: libraries.G4Engine,
    },
  });
  const game = await factory.deploy(await token.getAddress(), 1_000_000n, 1_000_000_000n);
  await game.waitForDeployment();
  await hre.fhevm.assertCoprocessorInitialized(token, "MockERC7984");
  await hre.fhevm.assertCoprocessorInitialized(game, "CaboGame");
  return { token, game, libraries, signers };
}

async function getOrDeployLocalSignerSetup(): Promise<{
  token: any;
  game: any;
  signers: any[];
}> {
  if (isLocalMode()) {
    await hre.fhevm.initializeCLIApi();
    if (state.gameAddress && state.tokenAddress) {
      const [gameCode, tokenCode] = await Promise.all([
        ethers.provider.getCode(state.gameAddress),
        ethers.provider.getCode(state.tokenAddress),
      ]);
      if (gameCode !== "0x" && tokenCode !== "0x") {
        return {
          token: await ethers.getContractAt("MockERC7984", state.tokenAddress),
          game: await ethers.getContractAt("CaboGame", state.gameAddress),
          signers: await ethers.getSigners(),
        };
      }
    }
    const deployed = await deployLocal();
    state.tokenAddress = await deployed.token.getAddress();
    state.gameAddress = await deployed.game.getAddress();
    state.walletAddresses = deployed.signers.slice(0, 3).map((signer: any) => signer.address);
    saveJson(SMOKE_STATE_PATH, state);
    return deployed;
  }

  const rpcUrl = requireRpcUrl();
  const deployment = loadJson<any>(DEPLOYMENT_PATH, null);
  if (!deployment?.gameAddress) throw new Error("Sepolia deployment is missing; run sepolia:deploy first");
  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const privateKey = process.env.PRIVATE_KEY?.trim();
  const player1Key = process.env.PLAYER1_PRIVATE_KEY?.trim();
  if (!privateKey || !player1Key) throw new Error("PRIVATE_KEY and PLAYER1_PRIVATE_KEY are required");
  const creator = new ethers.Wallet(privateKey, provider);
  const player1 = new ethers.Wallet(player1Key, provider);
  const tokenAddress = requireAddress(deployment.tokenAddress, "Deployment token address");
  const gameAddress = requireAddress(deployment.gameAddress, "Deployment game address");
  if ((await provider.getCode(gameAddress)) === "0x") throw new Error("Deployed CaboGame bytecode missing");
  const game = await ethers.getContractAt("CaboGame", gameAddress, creator);
  const token = getRealTokenContract(tokenAddress, player1);
  state.tokenAddress = tokenAddress;
  state.gameAddress = gameAddress;
  state.walletAddresses = [creator.address, player1.address];
  saveJson(SMOKE_STATE_PATH, state);
  return { token, game, signers: [creator, player1] };
}

async function decodeBoolean(proof: { clearValues?: object; abiEncodedClearValues: string }): Promise<boolean> {
  if (proof.clearValues) {
    const value = Object.values(proof.clearValues)[0];
    if (typeof value === "boolean") return value;
  }
  return ethers.AbiCoder.defaultAbiCoder().decode(["bool"], proof.abiEncodedClearValues)[0] as boolean;
}

async function resolveFunding(
  game: any,
  gameId: bigint,
  seat: number,
): Promise<void> {
  const handle = await game.getFundingValidityHandle(gameId, seat);
  const proof = await publicDecrypt([handle]);
  const valid = await decodeBoolean(proof);
  await sendContractTx("confirmFunding", game, "confirmFunding", [
    gameId,
    seat,
    proof.abiEncodedClearValues,
    proof.decryptionProof,
  ]);
  console.log(JSON.stringify({ function: "confirmFunding", fundingExactStake: valid }));
}

async function dealSeat(game: any, gameId: bigint): Promise<void> {
  for (let attempt = 0; attempt < 12; attempt++) {
    await sendContractTx("dealBatch", game, "dealBatch", [gameId]);
    const pending = await game.getPendingDisclosure(gameId);
    const proof = await publicDecrypt([pending.handle0]);
    const valid = await decodeBoolean(proof);
    await sendContractTx("resolveDisclosure(dealBatch)", game, "resolveDisclosure", [
      gameId,
      proof.abiEncodedClearValues,
      proof.decryptionProof,
    ]);
    if (valid) return;
  }
  throw new Error("deal batch rejection sampler did not produce valid cards");
}

async function resolveStarter(game: any, gameId: bigint, seatCount: number): Promise<number> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const pending = await game.getPendingDisclosure(gameId);
    const proof = await publicDecrypt([pending.handle0]);
    const starter = ethers.AbiCoder.defaultAbiCoder().decode(["uint256"], proof.abiEncodedClearValues)[0] as bigint;
    await sendContractTx("resolveStarter", game, "resolveStarter", [
      gameId,
      proof.abiEncodedClearValues,
      proof.decryptionProof,
    ]);
    if (starter < BigInt(seatCount)) return Number(starter);
  }
  throw new Error("starter rejection sampler did not produce a valid seat");
}

async function resolveDraw(game: any, gameId: bigint): Promise<void> {
  for (let attempt = 0; attempt < 12; attempt++) {
    const pending = await game.getPendingDisclosure(gameId);
    const proof = await publicDecrypt([pending.handle0]);
    const valid = await decodeBoolean(proof);
    await sendContractTx("resolveDisclosure(draw)", game, "resolveDisclosure", [
      gameId,
      proof.abiEncodedClearValues,
      proof.decryptionProof,
    ]);
    if (valid) return;
  }
  throw new Error("draw rejection sampler did not produce a valid card");
}

async function resolveDiscard(game: any, gameId: bigint): Promise<void> {
  const pending = await game.getPendingDisclosure(gameId);
  const proof = await publicDecrypt([pending.handle0]);
  await sendContractTx("resolveDisclosure(discard)", game, "resolveDisclosure", [
    gameId,
    proof.abiEncodedClearValues,
    proof.decryptionProof,
  ]);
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
        console.log(JSON.stringify({
          function: "claimRefund(abandon)",
          seat,
          beforeBalance: state.beforeBalances?.[seat] ?? null,
          afterBalance: afterBalance.toString(),
        }));
      }
    }
    advance("abandoned-stale-game", { gameId: null });
    return { abandoned: true, timedOut: false };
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

async function completeActiveTurn(game: any, gameId: bigint, players: any[]): Promise<void> {
  let stateRow = await game.getGameState(gameId);
  let phase = Number(stateRow.phase);
  const activeSeat = Number(stateRow.activeSeat);
  const activePlayer = players[activeSeat];

  if (phase === 4) {
    await sendContractTx("drawCard", game.connect(activePlayer), "drawCard", [gameId]);
    phase = Number((await game.getGameState(gameId)).phase);
  }
  if (phase === 6) {
    const pending = await game.getPendingDisclosure(gameId);
    const kind = Number(pending.kind);
    if (kind === 7 || kind === 9) {
      await resolveDraw(game, gameId);
    } else if (kind === 2) {
      await resolveDiscard(game, gameId);
    }
    phase = Number((await game.getGameState(gameId)).phase);
  }
  if (phase === 5) {
    await sendContractTx("discardCard", game.connect(activePlayer), "discardCard", [gameId]);
    await resolveDiscard(game, gameId);
    phase = Number((await game.getGameState(gameId)).phase);
  }
  if (phase === 7) {
    await sendContractTx("skipPower", game.connect(activePlayer), "skipPower", [gameId]);
    phase = Number((await game.getGameState(gameId)).phase);
  }
  if (phase === 8) {
    await waitDeadline(game, gameId, "normalSnap");
    await sendContractTx("resolveTimeout(normalSnap)", game, "resolveTimeout", [gameId]);
  }
}

async function closeFinalSnap(game: any, gameId: bigint): Promise<void> {
  await waitDeadline(game, gameId, "finalSnap");
  await sendContractTx("resolveTimeout(finalSnap)", game, "resolveTimeout", [gameId]);
}

async function main(): Promise<void> {
  const local = isLocalMode();
  const setup = await getOrDeployLocalSignerSetup();
  const { token, game, signers } = setup;
  const players = signers.slice(0, 2);
  const creator = players[0];

  if (local) {
    const stake = 1_000_000n;
    state.stakeBaseUnits = stake.toString();
    const gameAddress = await game.getAddress();
    for (const player of players) {
      await sendContractTx("mint", token, "mint", [player.address, stake]);
      const block = await ethers.provider.getBlock("latest");
      await sendContractTx("setOperator", token.connect(player), "setOperator", [
        gameAddress,
        BigInt(block!.timestamp) + 3600n,
      ]);
    }
  } else {
    const decimals = Number(await token.decimals());
    const stake = 10n ** BigInt(decimals);
    state.stakeBaseUnits = stake.toString();
    const deployment = loadJson<any>(DEPLOYMENT_PATH, null);
    const wrapperAddress = requireAddress(deployment.tokenAddress, "Deployment token address");
    const underlyingAddress = requireAddress(FIXED_UNDERLYING_ADDRESS, "Underlying token address");
    const underlying = new ethers.Contract(underlyingAddress, [
      "function mint(address,uint256)",
      "function approve(address,uint256) returns (bool)",
      "function allowance(address,address) view returns (uint256)",
    ], ethers.provider);
    const gameAddress = await game.getAddress();
    for (const player of players) {
      const underlyingSigner = underlying.connect(player) as any;
      await sendContractTx("mintUnderlying", underlyingSigner, "mint", [player.address, stake]);
      await sendContractTx("approveUnderlying", underlyingSigner, "approve", [wrapperAddress, stake]);
      const wrapperSigner = new ethers.Contract(wrapperAddress, [
        "function wrap(address,uint256)",
        "function setOperator(address,uint48)",
        "function isOperator(address,address) view returns (bool)",
      ], player) as any;
      await sendContractTx("wrap", wrapperSigner, "wrap", [player.address, stake]);
      const block = await ethers.provider.getBlock("latest");
      await sendContractTx("setOperator", wrapperSigner, "setOperator", [
        gameAddress,
        BigInt(block!.timestamp) + 3600n,
      ]);
    }
  }

  if (!state.beforeBalances || state.beforeBalances.length !== players.length) {
    const tokenAddress = await token.getAddress();
    const beforeBalances: string[] = [];
    for (const player of players) {
      const handle = await token.confidentialBalanceOf(player.address);
      const clear = await userDecryptEuint("euint64", handle, tokenAddress, player);
      beforeBalances.push(clear.toString());
    }
    state.beforeBalances = beforeBalances;
    saveJson(SMOKE_STATE_PATH, state);
    console.log(JSON.stringify({ function: "beforeBalances", balances: beforeBalances }));
  }

  let gameId = state.gameId ? BigInt(state.gameId) : null;
  if (gameId) {
    const resumeCheck = await checkAndHandleExpiredOrStale(token, game, gameId, players, await token.getAddress());
    if (resumeCheck.abandoned) {
      gameId = null;
    }
  }
  if (!gameId) {
    await sendContractTx("createGame", game.connect(creator), "createGame", [
      { maxPlayers: 2, stake: BigInt(state.stakeBaseUnits), preset: 2 },
    ]);
    const nextId = await game.nextGameId();
    gameId = nextId - 1n;
    state.gameId = gameId.toString();
    advance("game-created", { gameId: gameId.toString() });
  }

  const phase = Number((await game.getGameState(gameId)).phase);
  if (phase === 0) {
    const seatedWallets = new Set<string>();
    for (let seat = 0; seat < players.length; seat++) {
      const seatInfo = await game.getSeat(gameId, seat);
      const wallet = String(seatInfo.wallet ?? seatInfo[0]).toLowerCase();
      if (wallet !== ethers.ZeroAddress.toLowerCase()) seatedWallets.add(wallet);
    }
    for (let index = 0; index < players.length; index++) {
      if (seatedWallets.has(players[index].address.toLowerCase())) {
        console.log(JSON.stringify({ function: "joinGame", skipped: true, reason: "already-seated", seatIndex: index }));
        continue;
      }
      await sendContractTx("joinGame", game.connect(players[index]), "joinGame", [gameId]);
      advance(`joined-seat-${index}`, { gameId: gameId.toString() });
    }
  }

  for (let seat = 0; seat < players.length; seat++) {
    const status = Number(await game.getFundingStatus(gameId, seat));
    if (status === 1) await resolveFunding(game, gameId, seat);
    else if (status !== 2) {
      throw new Error(`Seat ${seat} funding is in unexpected status ${status}`);
    }
  }
  advance("funding-confirmed", { gameId: gameId.toString() });

  let phaseNow = Number((await game.getGameState(gameId)).phase);
  if (phaseNow === 0) {
    await sendContractTx("startGame", game.connect(creator), "startGame", [gameId]);
    phaseNow = Number((await game.getGameState(gameId)).phase);
  }

  if (phaseNow === 1) {
    while (Number((await game.getGameState(gameId)).phase) === 1) {
      await dealSeat(game, gameId);
    }
    phaseNow = Number((await game.getGameState(gameId)).phase);
  }

  if (phaseNow === 2) {
    const starter = await resolveStarter(game, gameId, players.length);
    console.log(JSON.stringify({ function: "resolveStarter", starterSeat: starter }));
    advance("starter-resolved", { gameId: gameId.toString() });
    phaseNow = Number((await game.getGameState(gameId)).phase);
  }

  if (phaseNow === 3) {
    for (let seat = 0; seat < players.length; seat++) {
      if (!(await game.ready(gameId, seat))) {
        await sendContractTx("markReady", game.connect(players[seat]), "markReady", [gameId]);
      }
    }
    advance("initial-peek-complete", { gameId: gameId.toString() });
    phaseNow = Number((await game.getGameState(gameId)).phase);
  }

  const endgameBefore = await game.getEndgameState(gameId);
  if (!endgameBefore.caboCalled && phaseNow >= 4 && phaseNow <= 11) {
    if (phaseNow !== 11) {
      await completeActiveTurn(game, gameId, players);
    }
    if (Number((await game.getGameState(gameId)).phase) === 11) {
      const caboSeat = Number((await game.getGameState(gameId)).activeSeat);
      await sendContractTx("callCabo", game.connect(players[caboSeat]), "callCabo", [gameId]);
      advance("cabo-called", { gameId: gameId.toString() });
    }
  }

  for (let turn = 0; turn < players.length && Number((await game.getGameState(gameId)).phase) < 12; turn++) {
    await completeActiveTurn(game, gameId, players);
  }

  if (Number((await game.getGameState(gameId)).phase) === 12) {
    advance("final-snap-opened", { gameId: gameId.toString() });
    await closeFinalSnap(game, gameId);
  }

  if (Number((await game.getGameState(gameId)).phase) !== 13 && Number((await game.getGameState(gameId)).phase) !== 14) {
    throw new Error("Smoke game did not reach FINAL_REVEAL");
  }
  if (Number((await game.getGameState(gameId)).phase) === 13) {
    const progress = await game.getFinalRevealProgress(gameId);
    for (let chunkIndex = 0; chunkIndex < Number(progress.chunkCount); chunkIndex++) {
      const chunk = await game.getFinalRevealChunk(gameId, chunkIndex);
      const proof = await publicDecrypt(chunk.handles);
      await sendContractTx("resolveFinalRevealChunk", game, "resolveFinalRevealChunk", [
        gameId,
        chunkIndex,
        chunk.requestId,
        proof.abiEncodedClearValues,
        proof.decryptionProof,
      ]);
    }
    advance("final-reveal-complete", { gameId: gameId.toString() });
  }

  const results = await game.getFinalRevealResults(gameId);
  const winners = results[2].map((winner: boolean, seat: number) => ({ seat, winner })).filter((row: any) => row.winner);
  for (const row of winners) {
    try {
      await sendContractTx("claimPayout", game.connect(players[row.seat]), "claimPayout", [gameId]);
    } catch (error) {
      const decoded = (error as { decoded?: string[] })?.decoded ?? [];
      if (!decoded.includes("PayoutAlreadyClaimed") && !/PayoutAlreadyClaimed/i.test(safeError(error))) {
        throw error;
      }
    }
  }
  advance("payout-claimed", { gameId: gameId.toString() });

  const refundStart = Date.now();
  try {
    await sendContractTx("claimRefund", game.connect(players[0]), "claimRefund", [gameId]);
    console.log(JSON.stringify({ function: "claimRefund", success: true, latencyMs: Date.now() - refundStart }));
  } catch (error) {
    const decoded = (error as { decoded?: string[] })?.decoded ?? [];
    const expectedWrongPhase = decoded.includes("WrongPhase") || /WrongPhase/i.test(safeError(error));
    console.log(JSON.stringify({
      function: "claimRefund",
      success: false,
      latencyMs: Date.now() - refundStart,
      expectedWrongPhase,
      error: safeError(error),
    }));
  }

  const tokenAddress = await token.getAddress();
  const stake = BigInt(state.stakeBaseUnits);
  const beforeBalances = (state.beforeBalances ?? []).map((value) => BigInt(value));
  const afterBalances: bigint[] = [];
  for (const player of players) {
    const handle = await token.confidentialBalanceOf(player.address);
    afterBalances.push(await userDecryptEuint("euint64", handle, tokenAddress, player));
  }
  const payouts = results[3].map((value: bigint) => BigInt(value));
  const balanceDeltas = afterBalances.map((after, index) => (after - (beforeBalances[index] ?? 0n)).toString());
  const expectedDeltas = players.map((_, index) => (payouts[index] - stake).toString());
  const beforeTotal = beforeBalances.reduce((acc, value) => acc + value, 0n);
  const afterTotal = afterBalances.reduce((acc, value) => acc + value, 0n);
  if (beforeBalances.length === players.length) {
    for (let index = 0; index < players.length; index++) {
      if (balanceDeltas[index] !== expectedDeltas[index]) {
        throw new Error(`Balance delta mismatch for seat ${index}: expected ${expectedDeltas[index]}, got ${balanceDeltas[index]}`);
      }
    }
    if (afterTotal !== beforeTotal) {
      throw new Error(`Total token supply not conserved across players: before=${beforeTotal}, after=${afterTotal}`);
    }
  }

  const ethBalances: Record<string, string> = {};
  for (const [index, player] of players.entries()) {
    ethBalances[`wallet${index + 1}`] = ethers.formatEther(await ethers.provider.getBalance(player.address));
  }
  const escrowBalanceHandle = await token.confidentialBalanceOf(await game.getAddress());
  console.log(JSON.stringify({
    final: {
      gameId: gameId.toString(),
      gamePhase: Number((await game.getGameState(gameId)).phase),
      winners: winners.map((row: any) => row.seat),
      payouts: payouts.map((value: bigint) => value.toString()),
      beforeBalances: beforeBalances.map((value) => value.toString()),
      afterBalances: afterBalances.map((value) => value.toString()),
      balanceDeltas,
      expectedDeltas,
      totalConserved: afterTotal === beforeTotal,
      ethBalances,
      escrowConfidentialBalanceHandle: escrowBalanceHandle,
      escrowBalanceDecryption: "skipped (contract address holds ACL, not user-decryptable by deployer)",
    },
  }, null, 2));
  advance("completed", { gameId: gameId.toString() });
}

main().catch((error: unknown) => {
  const txHash = typeof error === "object" && error !== null && "hash" in error ? String((error as any).hash) : null;
  const report: Record<string, unknown> = {
    stopped: true,
    step: state.step,
    gameId: state.gameId,
    txHash,
    error: sanitizeDiagnosticError(error),
  };
  if (state.gameAddress && state.gameId) {
    void ethers.getContractAt("CaboGame", state.gameAddress)
      .then(async (game) => {
        const gameState = await game.getGameState(BigInt(state.gameId!));
        report.gameState = {
          phase: Number(gameState.phase),
          seatCount: Number(gameState.seatCount),
          activeSeat: Number(gameState.activeSeat),
        };
      })
      .catch(() => undefined)
      .finally(() => {
        console.error(JSON.stringify(report));
        saveJson(SMOKE_STATE_PATH, state);
        process.exitCode = 1;
      });
    return;
  }
  console.error(JSON.stringify(report));
  saveJson(SMOKE_STATE_PATH, state);
  process.exitCode = 1;
});
