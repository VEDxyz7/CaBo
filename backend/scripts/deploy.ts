import { ethers } from "hardhat";

async function main() {
  const network = await ethers.provider.getNetwork();
  if (network.chainId !== 11155111n) {
    throw new Error(`Refusing deployment on chain ${network.chainId}; expected Sepolia`);
  }

  const tokenAddress = process.env.CUSDT_MOCK_ADDRESS;
  if (!tokenAddress) throw new Error("CUSDT_MOCK_ADDRESS is required");
  if (!/^0x[0-9a-fA-F]{40}$/.test(tokenAddress) || !ethers.isAddress(tokenAddress)) {
    throw new Error("CUSDT_MOCK_ADDRESS must be a valid 20-byte address");
  }

  const minimumStakeText = process.env.MIN_GAME_STAKE_USDT;
  const maximumStakeText = process.env.MAX_GAME_STAKE_USDT;
  if (!minimumStakeText || !maximumStakeText) {
    throw new Error("MIN_GAME_STAKE_USDT and MAX_GAME_STAKE_USDT are required");
  }
  if (!/^[0-9]+$/.test(minimumStakeText) || !/^[0-9]+$/.test(maximumStakeText)) {
    throw new Error("Stake bounds must be unsigned integer base units");
  }

  const minimumStake = BigInt(minimumStakeText);
  const maximumStake = BigInt(maximumStakeText);
  const uint64Max = (1n << 64n) - 1n;
  if (minimumStake === 0n || minimumStake > maximumStake || maximumStake > uint64Max) {
    throw new Error("Stake bounds must satisfy 0 < minimum <= maximum <= uint64 max");
  }

  const tokenCode = await ethers.provider.getCode(tokenAddress);
  if (tokenCode === "0x") throw new Error("CUSDT_MOCK_ADDRESS has no contract code");

  const samplerFactory = await ethers.getContractFactory("CardSampler");
  const sampler = await samplerFactory.deploy();
  await sampler.waitForDeployment();

  const snapFactory = await ethers.getContractFactory("SnapEngine");
  const snapEngine = await snapFactory.deploy();
  await snapEngine.waitForDeployment();

  const powerFactory = await ethers.getContractFactory("PowerEngine");
  const powerEngine = await powerFactory.deploy();
  await powerEngine.waitForDeployment();

  const g3Factory = await ethers.getContractFactory("G3Engine", {
    libraries: {
      CardSampler: await sampler.getAddress(),
      SnapEngine: await snapEngine.getAddress(),
    },
  });
  const g3Engine = await g3Factory.deploy();
  await g3Engine.waitForDeployment();

  const g2Factory = await ethers.getContractFactory("G2Engine", {
    libraries: {
      CardSampler: await sampler.getAddress(),
      G3Engine: await g3Engine.getAddress(),
      PowerEngine: await powerEngine.getAddress(),
    },
  });
  const g2Engine = await g2Factory.deploy();
  await g2Engine.waitForDeployment();

  const g4Factory = await ethers.getContractFactory("G4Engine");
  const g4Engine = await g4Factory.deploy();
  await g4Engine.waitForDeployment();

  const factory = await ethers.getContractFactory("CaboGame", {
    libraries: {
      SnapEngine: await snapEngine.getAddress(),
      G3Engine: await g3Engine.getAddress(),
      PowerEngine: await powerEngine.getAddress(),
      G2Engine: await g2Engine.getAddress(),
      G4Engine: await g4Engine.getAddress(),
    },
  });
  const game = await factory.deploy(tokenAddress, minimumStake, maximumStake);
  await game.waitForDeployment();
  console.log("CardSampler:", await sampler.getAddress());
  console.log("SnapEngine:", await snapEngine.getAddress());
  console.log("PowerEngine:", await powerEngine.getAddress());
  console.log("G3Engine:", await g3Engine.getAddress());
  console.log("G2Engine:", await g2Engine.getAddress());
  console.log("G4Engine:", await g4Engine.getAddress());
  console.log("CaboGame:", await game.getAddress());
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
