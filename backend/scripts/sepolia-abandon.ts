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
  safeError,
  saveJson,
  sendContractTx,
  userDecryptEuint,
  waitUntilTimestamp,
} from "./sepolia-common";
import { sanitizeDiagnosticError } from "./sepolia-diagnose-core";

const ABANDON_STATE_PATH = resolve(
  __dirname,
  isLocalMode() ? "../abandon-state.local.json" : "../abandon-state.json",
);

type AbandonState = {
  network: "hardhat" | "sepolia";
  gameAddress: string | null;
  tokenAddress: string | null;
  gameId: string | null;
  step: string;
  stakeBaseUnits: string;
  beforeBalance: string | null;
};

const initialState: AbandonState = {
  network: isLocalMode() ? "hardhat" : "sepolia",
  gameAddress: null,
  tokenAddress: null,
  gameId: null,
  step: "initialized",
  stakeBaseUnits: "1000000",
  beforeBalance: null,
};

let state = loadJson<AbandonState>(ABANDON_STATE_PATH, initialState);

function saveState(step: string, extra: Partial<AbandonState> = {}) {
  state = { ...state, step, ...extra };
  saveJson(ABANDON_STATE_PATH, state);
  console.log(JSON.stringify({ stateSaved: true, step, gameId: state.gameId }));
}

async function setupEnv(): Promise<{ token: any; game: any; player: any; gameAddress: string; tokenAddress: string }> {
  if (isLocalMode()) {
    await hre.fhevm.initializeCLIApi();
    if (state.gameAddress && state.tokenAddress) {
      const [gameCode, tokenCode] = await Promise.all([
        ethers.provider.getCode(state.gameAddress),
        ethers.provider.getCode(state.tokenAddress),
      ]);
      if (gameCode !== "0x" && tokenCode !== "0x") {
        const [player] = await ethers.getSigners();
        return {
          token: await ethers.getContractAt("MockERC7984", state.tokenAddress),
          game: await ethers.getContractAt("CaboGame", state.gameAddress),
          player,
          gameAddress: state.gameAddress,
          tokenAddress: state.tokenAddress,
        };
      }
    }
    await hre.fhevm.initializeCLIApi();
    const [player] = await ethers.getSigners();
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
    const gameAddress = await game.getAddress();
    const tokenAddress = await token.getAddress();
    saveState("deployed-local", { gameAddress, tokenAddress });
    return { token, game, player, gameAddress, tokenAddress };
  }

  const deployment = loadJson<any>(DEPLOYMENT_PATH, null);
  if (!deployment?.gameAddress) throw new Error("Sepolia deployment is missing; run sepolia:deploy first");
  const rpcUrl = process.env.SEPOLIA_RPC_URL?.trim();
  if (!rpcUrl) throw new Error("SEPOLIA_RPC_URL is required");
  const pk = process.env.PRIVATE_KEY?.trim();
  if (!pk) throw new Error("PRIVATE_KEY is required");
  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const player = new ethers.Wallet(pk, provider);
  const gameAddress = requireAddress(deployment.gameAddress, "Deployment game address");
  const tokenAddress = requireAddress(deployment.tokenAddress, "Deployment token address");
  const game = await ethers.getContractAt("CaboGame", gameAddress, player);
  const token = getRealTokenContract(tokenAddress, player);
  saveState("connected-sepolia", { gameAddress, tokenAddress });
  return { token, game, player, gameAddress, tokenAddress };
}

async function main(): Promise<void> {
  const { token, game, player, gameAddress, tokenAddress } = await setupEnv();
  const decimals = Number(await token.decimals());
  const stake = 10n ** BigInt(decimals);
  state.stakeBaseUnits = stake.toString();

  if (!state.gameId) {
    if (isLocalMode()) {
      await sendContractTx("mint", token, "mint", [player.address, stake]);
      const block = await ethers.provider.getBlock("latest");
      await sendContractTx("setOperator", token.connect(player), "setOperator", [
        gameAddress,
        BigInt(block!.timestamp) + 3600n,
      ]);
    } else {
      const underlyingAddress = requireAddress(FIXED_UNDERLYING_ADDRESS, "Underlying token address");
      const underlying = new ethers.Contract(underlyingAddress, [
        "function mint(address,uint256)",
        "function approve(address,uint256) returns (bool)",
      ], player);
      await sendContractTx("mintUnderlying", underlying, "mint", [player.address, stake]);
      await sendContractTx("approveUnderlying", underlying, "approve", [tokenAddress, stake]);
      await sendContractTx("wrap", token, "wrap", [player.address, stake]);
      const block = await player.provider.getBlock("latest");
      await sendContractTx("setOperator", token, "setOperator", [
        gameAddress,
        BigInt(block!.timestamp) + 3600n,
      ]);
    }

    const beforeBalance = await userDecryptEuint(
      "euint64",
      await token.confidentialBalanceOf(player.address),
      tokenAddress,
      player,
    );
    await sendContractTx("createGame", game.connect(player), "createGame", [
      { maxPlayers: 2, stake, preset: 2 },
    ]);
    const gameId = (await game.nextGameId()) - 1n;
    saveState("game-created", {
      gameId: gameId.toString(),
      beforeBalance: beforeBalance.toString(),
    });
  }

  const gameId = BigInt(state.gameId!);
  let stateRow = await game.getGameState(gameId);
  let phase = Number(stateRow.phase);

  if (phase === 0) {
    const seatInfo = await game.getSeat(gameId, 0);
    const wallet0 = String(seatInfo.wallet ?? seatInfo[0]).toLowerCase();
    if (wallet0 === ethers.ZeroAddress.toLowerCase()) {
      await sendContractTx("joinGame", game.connect(player), "joinGame", [gameId]);
      saveState("joined-seat-0");
    }

    const fundingStatus = Number(await game.getFundingStatus(gameId, 0));
    if (fundingStatus === 1) {
      const handle = await game.getFundingValidityHandle(gameId, 0);
      const proof = await publicDecryptHandles([handle]);
      await sendContractTx("confirmFunding", game, "confirmFunding", [
        gameId,
        0,
        proof.abiEncodedClearValues,
        proof.decryptionProof,
      ]);
      saveState("funding-confirmed");
    }

    stateRow = await game.getGameState(gameId);
    const lastProgressAt = BigInt(stateRow.lastProgressAt);
    const abandonTarget = lastProgressAt + 1803n;
    const provider = (game.runner?.provider ?? ethers.provider) as typeof ethers.provider;
    await waitUntilTimestamp(provider, abandonTarget, "abandonAfterSeconds (1800s)");
    await sendContractTx("abandonGame", game.connect(player), "abandonGame", [gameId]);
    saveState("abandoned");
    phase = Number((await game.getGameState(gameId)).phase);
  }

  if (phase !== 15) {
    throw new Error(`Expected ABANDONED (15), got phase ${phase}`);
  }

  const fundingStatus = Number(await game.getFundingStatus(gameId, 0));
  if (fundingStatus !== 4) {
    await sendContractTx("claimRefund", game.connect(player), "claimRefund", [gameId]);
    saveState("refund-claimed");
  }

  const afterFundingStatus = Number(await game.getFundingStatus(gameId, 0));
  if (afterFundingStatus !== 4) {
    throw new Error(`Expected FundingStatus.REFUNDED (4), got ${afterFundingStatus}`);
  }

  const afterBalance = await userDecryptEuint(
    "euint64",
    await token.confidentialBalanceOf(player.address),
    tokenAddress,
    player,
  );
  if (state.beforeBalance !== null && afterBalance !== BigInt(state.beforeBalance)) {
    throw new Error(`Abandon refund mismatch: before=${state.beforeBalance}, after=${afterBalance}`);
  }

  console.log(JSON.stringify({
    abandonCompleted: true,
    gameId: gameId.toString(),
    phase: Number((await game.getGameState(gameId)).phase),
    fundingStatus: afterFundingStatus,
    beforeBalance: state.beforeBalance,
    afterBalance: afterBalance.toString(),
  }, null, 2));
  saveState("completed");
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
  saveJson(ABANDON_STATE_PATH, state);
  process.exitCode = 1;
});
