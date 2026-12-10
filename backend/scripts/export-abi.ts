import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { artifacts } from "hardhat";
import { readChainConfig } from "../contracts/sdk/chain-config";

async function main(): Promise<void> {
  const outputDirectory = resolve(__dirname, "../contracts/sdk/abi");
  await mkdir(outputDirectory, { recursive: true });

  const [gameArtifact, tokenArtifact] = await Promise.all([
    artifacts.readArtifact("CaboGame"),
    artifacts.readArtifact("IERC7984"),
  ]);
  const chainConfig = readChainConfig(process.env);
  const jsonChainConfig = { ...chainConfig, chainId: Number(chainConfig.chainId) };

  await Promise.all([
    writeFile(
      resolve(outputDirectory, "cabo-game.json"),
      `${JSON.stringify({ abi: gameArtifact.abi }, null, 2)}\n`,
      "utf8",
    ),
    writeFile(
      resolve(outputDirectory, "erc7984.json"),
      `${JSON.stringify({ abi: tokenArtifact.abi }, null, 2)}\n`,
      "utf8",
    ),
    writeFile(
      resolve(outputDirectory, "chain-config.json"),
      `${JSON.stringify(jsonChainConfig, null, 2)}\n`,
      "utf8",
    ),
  ]);

  console.log(`Exported compiled ABIs to ${outputDirectory}`);
  console.log(`Game status: ${chainConfig.gameStatus}; token status: ${chainConfig.tokenStatus}`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
