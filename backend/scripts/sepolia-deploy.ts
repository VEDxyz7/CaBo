import { ethers } from "hardhat";
import {
  DEPLOYMENT_PATH,
  FIXED_TOKEN_ADDRESS,
  computeBufferedGasLimit,
  isLocalMode,
  loadJson,
  safeError,
  saveJson,
} from "./sepolia-common";

async function deployContract(factory: any, ...args: any[]): Promise<any> {
  const signer = await ethers.provider.getSigner();
  const deployTx = await factory.getDeployTransaction(...args);
  const estimated = await signer.estimateGas(deployTx);
  const gasLimit = await computeBufferedGasLimit("deploy", estimated, ethers.provider);
  const contract = await factory.deploy(...args, { gasLimit });
  await contract.waitForDeployment();
  return contract;
}

async function deployLibraries(): Promise<Record<string, string>> {
  const sampler = await deployContract(await ethers.getContractFactory("CardSampler"));
  const snap = await deployContract(await ethers.getContractFactory("SnapEngine"));
  const power = await deployContract(await ethers.getContractFactory("PowerEngine"));
  const g3 = await deployContract(
    await ethers.getContractFactory("G3Engine", {
      libraries: { CardSampler: await sampler.getAddress(), SnapEngine: await snap.getAddress() },
    }),
  );
  const g2 = await deployContract(
    await ethers.getContractFactory("G2Engine", {
      libraries: {
        CardSampler: await sampler.getAddress(),
        G3Engine: await g3.getAddress(),
        PowerEngine: await power.getAddress(),
      },
    }),
  );
  const g4 = await deployContract(await ethers.getContractFactory("G4Engine"));

  return {
    CardSampler: await sampler.getAddress(),
    SnapEngine: await snap.getAddress(),
    PowerEngine: await power.getAddress(),
    G3Engine: await g3.getAddress(),
    G2Engine: await g2.getAddress(),
    G4Engine: await g4.getAddress(),
  };
}

async function main(): Promise<void> {
  const local = isLocalMode();
  const network = await ethers.provider.getNetwork();
  if (network.chainId !== (local ? 31337n : 11155111n)) {
    throw new Error(`Unexpected chain ID ${network.chainId}`);
  }

  let tokenAddress: string;
  let minStake: bigint;
  let maxStake: bigint;
  if (local) {
    const token = await deployContract(await ethers.getContractFactory("MockERC7984"));
    tokenAddress = await token.getAddress();
    minStake = 1_000_000n;
    maxStake = 1_000_000_000n;
  } else {
    tokenAddress = FIXED_TOKEN_ADDRESS;
    const token = new ethers.Contract(tokenAddress, [
      "function decimals() view returns (uint8)",
    ], ethers.provider);
    const decimals = Number(await token.decimals());
    if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) {
      throw new Error("Invalid cUSDT decimals");
    }
    minStake = 10n ** BigInt(decimals);
    maxStake = 1000n * (10n ** BigInt(decimals));
  }

  const libraries = await deployLibraries();
  const factory = await ethers.getContractFactory("CaboGame", {
    libraries: {
      SnapEngine: libraries.SnapEngine,
      G3Engine: libraries.G3Engine,
      PowerEngine: libraries.PowerEngine,
      G2Engine: libraries.G2Engine,
      G4Engine: libraries.G4Engine,
    },
  });

  const deploymentTx = await factory.getDeployTransaction(tokenAddress, minStake, maxStake);
  const signer = await ethers.provider.getSigner();
  const estimatedGas = await signer.estimateGas(deploymentTx);
  const gasLimit = await computeBufferedGasLimit("deploy", estimatedGas, ethers.provider);
  const game = await factory.deploy(tokenAddress, minStake, maxStake, { gasLimit });
  await game.waitForDeployment();
  const gameAddress = await game.getAddress();
  const gameDeployment = game.deploymentTransaction();
  const gameReceipt = gameDeployment ? await gameDeployment.wait(1) : null;
  if (!gameDeployment || !gameReceipt || gameReceipt.status !== 1) throw new Error("CaboGame deployment failed");
  if ((await ethers.provider.getCode(gameAddress)) === "0x") throw new Error("CaboGame bytecode missing");

  const previous = loadJson<any>(DEPLOYMENT_PATH, null);
  const superseded: Array<{ address: string; txHash: string | null; date: string | null }> = Array.isArray(previous?.superseded)
    ? [...previous.superseded]
    : [];
  if (previous?.gameAddress && previous.gameAddress.toLowerCase() !== gameAddress.toLowerCase()) {
    superseded.push({
      address: previous.gameAddress,
      txHash: previous.gameTxHash ?? null,
      date: previous.deployedAt ?? null,
    });
  }

  const record = {
    chainId: Number(network.chainId),
    network: local ? "hardhat" : "sepolia",
    deployedAt: new Date().toISOString(),
    tokenAddress,
    minStake: minStake.toString(),
    maxStake: maxStake.toString(),
    gameAddress,
    gameTxHash: gameDeployment.hash,
    gameBlock: gameReceipt.blockNumber,
    gameGasUsed: gameReceipt.gasUsed.toString(),
    gameEstimatedGas: estimatedGas.toString(),
    libraries,
    ...(superseded.length > 0 ? { superseded } : {}),
  };
  saveJson(DEPLOYMENT_PATH, record);
  console.log(JSON.stringify(record, null, 2));
}

main().catch((error: unknown) => {
  console.error(safeError(error));
  process.exitCode = 1;
});
