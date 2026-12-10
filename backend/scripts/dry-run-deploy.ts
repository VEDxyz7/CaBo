import { artifacts, ethers } from "hardhat";

const EVM_RUNTIME_LIMIT = 24_576;
const LOCAL_MIN_STAKE = 1_000_000n;
const LOCAL_MAX_STAKE = 1_000_000_000n;
const DEMO_STAKE = 10_000_000n;

async function main(): Promise<void> {
  const network = await ethers.provider.getNetwork();
  if (network.chainId !== 31337n) {
    throw new Error(`Dry run is local-only; received chain ${network.chainId}`);
  }

  const [localSigner] = await ethers.getSigners();
  const tokenFactory = await ethers.getContractFactory("MockERC7984");
  const localToken = await tokenFactory.deploy();
  await localToken.waitForDeployment();

  const samplerArtifact = await artifacts.readArtifact("CardSampler");
  const samplerFactory = await ethers.getContractFactory("CardSampler");
  const samplerDeployTx = await samplerFactory.getDeployTransaction();
  const samplerEstimatedGas = await localSigner.estimateGas(samplerDeployTx);
  const sampler = await samplerFactory.deploy();
  await sampler.waitForDeployment();

  const snapArtifact = await artifacts.readArtifact("SnapEngine");
  const snapFactory = await ethers.getContractFactory("SnapEngine");
  const snapDeployTx = await snapFactory.getDeployTransaction();
  const snapEstimatedGas = await localSigner.estimateGas(snapDeployTx);
  const snapEngine = await snapFactory.deploy();
  await snapEngine.waitForDeployment();

  const powerArtifact = await artifacts.readArtifact("PowerEngine");
  const powerFactory = await ethers.getContractFactory("PowerEngine");
  const powerDeployTx = await powerFactory.getDeployTransaction();
  const powerEstimatedGas = await localSigner.estimateGas(powerDeployTx);
  const powerEngine = await powerFactory.deploy();
  await powerEngine.waitForDeployment();

  const g3Artifact = await artifacts.readArtifact("G3Engine");
  const g3Factory = await ethers.getContractFactory("G3Engine", {
    libraries: {
      CardSampler: await sampler.getAddress(),
      SnapEngine: await snapEngine.getAddress(),
    },
  });
  const g3DeployTx = await g3Factory.getDeployTransaction();
  const g3EstimatedGas = await localSigner.estimateGas(g3DeployTx);
  const g3Engine = await g3Factory.deploy();
  await g3Engine.waitForDeployment();

  const g2Artifact = await artifacts.readArtifact("G2Engine");
  const g2Factory = await ethers.getContractFactory("G2Engine", {
    libraries: {
      CardSampler: await sampler.getAddress(),
      G3Engine: await g3Engine.getAddress(),
      PowerEngine: await powerEngine.getAddress(),
    },
  });
  const g2DeployTx = await g2Factory.getDeployTransaction();
  const g2EstimatedGas = await localSigner.estimateGas(g2DeployTx);
  const g2Engine = await g2Factory.deploy();
  await g2Engine.waitForDeployment();

  const g4Artifact = await artifacts.readArtifact("G4Engine");
  const g4Factory = await ethers.getContractFactory("G4Engine");
  const g4DeployTx = await g4Factory.getDeployTransaction();
  const g4EstimatedGas = await localSigner.estimateGas(g4DeployTx);
  const g4Engine = await g4Factory.deploy();
  await g4Engine.waitForDeployment();

  const gameArtifact = await artifacts.readArtifact("CaboGame");
  const gameFactory = await ethers.getContractFactory("CaboGame", {
    libraries: {
      SnapEngine: await snapEngine.getAddress(),
      G3Engine: await g3Engine.getAddress(),
      PowerEngine: await powerEngine.getAddress(),
      G2Engine: await g2Engine.getAddress(),
      G4Engine: await g4Engine.getAddress(),
    },
  });
  const gameDeployTx = await gameFactory.getDeployTransaction(
    await localToken.getAddress(),
    LOCAL_MIN_STAKE,
    LOCAL_MAX_STAKE,
  );
  const gameEstimatedGas = await localSigner.estimateGas(gameDeployTx);

  console.log(
    JSON.stringify(
      {
        mode: "local Hardhat dry run; no Sepolia transactions",
        chainId: network.chainId.toString(),
        contracts: {
          CardSampler: {
            size: describeSize(samplerArtifact),
            constructorArguments: [],
            estimatedDeploymentGas: samplerEstimatedGas.toString(),
          },
          SnapEngine: {
            size: describeSize(snapArtifact),
            constructorArguments: [],
            estimatedDeploymentGas: snapEstimatedGas.toString(),
          },
          PowerEngine: {
            size: describeSize(powerArtifact),
            constructorArguments: [],
            estimatedDeploymentGas: powerEstimatedGas.toString(),
          },
          G3Engine: {
            size: describeSize(g3Artifact),
            constructorArguments: [],
            estimatedDeploymentGas: g3EstimatedGas.toString(),
          },
          G2Engine: {
            size: describeSize(g2Artifact),
            constructorArguments: [],
            estimatedDeploymentGas: g2EstimatedGas.toString(),
          },
          G4Engine: {
            size: describeSize(g4Artifact),
            constructorArguments: [],
            estimatedDeploymentGas: g4EstimatedGas.toString(),
          },
          CaboGame: {
            size: describeSize(gameArtifact),
            constructorArguments: [
              await localToken.getAddress(),
              LOCAL_MIN_STAKE.toString(),
              LOCAL_MAX_STAKE.toString(),
            ],
            constructorArgumentsNote:
              "local test token with accepted 1/1,000 whole-cUSDT bounds at 6 decimals",
            demoStakeBaseUnits: DEMO_STAKE.toString(),
            estimatedDeploymentGas: gameEstimatedGas.toString(),
          },
        },
        sepDeploymentConfiguration: {
          wrapper: process.env.CUSDT_MOCK_ADDRESS ?? null,
          underlying: process.env.CUSDT_UNDERLYING_ADDRESS ?? null,
          registry: process.env.CUSDT_WRAPPER_REGISTRY_ADDRESS ?? null,
          note: "addresses are reported separately; the local estimate uses MockERC7984",
        },
      },
      null,
      2,
    ),
  );
}

function describeSize(artifact: { bytecode: string; deployedBytecode: string }) {
  const creationBytes = (artifact.bytecode.length - 2) / 2;
  const runtimeBytes = (artifact.deployedBytecode.length - 2) / 2;
  return {
    creationBytes,
    runtimeBytes,
    runtimeLimitBytes: EVM_RUNTIME_LIMIT,
    nearRuntimeLimit: runtimeBytes >= EVM_RUNTIME_LIMIT * 0.9,
  };
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
