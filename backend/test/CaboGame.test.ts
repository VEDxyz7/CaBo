import { FhevmType } from "@fhevm/hardhat-plugin";
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { expect } from "chai";
import { randomBytes } from "node:crypto";
import { ethers } from "hardhat";
import * as hre from "hardhat";

const GAME_ID = 1n;
const STAKE = 100n;

type SamplerControl = {
  drawCardValue: number;
  dealCardValue?: number;
  drawIsValid?: boolean;
  batchIsValid?: boolean;
  repeatFirstThreeDealCards?: boolean;
  tiedWinnerCount?: number;
};

async function deployFixture(
  balances = [1_000n, 1_000n, 1_000n, 1_000n],
  samplerControl?: SamplerControl,
  maxPlayers = 2,
  stakeAmount = STAKE
) {
  const signers = await ethers.getSigners();
  const creator = signers[0];
  const players = signers.slice(1, maxPlayers + 1);
  const [alice, bob] = players;
  const tokenFactory = await ethers.getContractFactory("MockERC7984");
  const token = await tokenFactory.deploy();
  await token.waitForDeployment();

  let samplerAddress: string;
  if (samplerControl) {
    const samplerFactory = await ethers.getContractFactory("ControlledCardSampler");
    const sampler = await samplerFactory.deploy(
      samplerControl.drawCardValue,
      samplerControl.dealCardValue ?? 5,
      samplerControl.drawIsValid ?? true,
      samplerControl.batchIsValid ?? true,
      samplerControl.repeatFirstThreeDealCards ?? false,
      samplerControl.tiedWinnerCount ?? 0
    );
    await sampler.waitForDeployment();
    samplerAddress = await sampler.getAddress();
  } else {
    const samplerFactory = await ethers.getContractFactory("CardSampler");
    const sampler = await samplerFactory.deploy();
    await sampler.waitForDeployment();
    samplerAddress = await sampler.getAddress();
  }

  const snapFactory = await ethers.getContractFactory("SnapEngine");
  const snapEngine = await snapFactory.deploy();
  await snapEngine.waitForDeployment();

  const powerFactory = await ethers.getContractFactory("PowerEngine");
  const powerEngine = await powerFactory.deploy();
  await powerEngine.waitForDeployment();

  const g3Factory = await ethers.getContractFactory("G3Engine", {
    libraries: {
      CardSampler: samplerAddress,
      SnapEngine: await snapEngine.getAddress(),
    },
  });
  const g3Engine = await g3Factory.deploy();
  await g3Engine.waitForDeployment();

  const g2Factory = await ethers.getContractFactory("G2Engine", {
    libraries: {
      CardSampler: samplerAddress,
      G3Engine: await g3Engine.getAddress(),
      PowerEngine: await powerEngine.getAddress(),
    },
  });
  const g2Engine = await g2Factory.deploy();
  await g2Engine.waitForDeployment();

  const g4Factory = await ethers.getContractFactory("G4Engine");
  const g4Engine = await g4Factory.deploy();
  await g4Engine.waitForDeployment();

  const gameFactory = await ethers.getContractFactory("CaboGame", {
    libraries: {
      SnapEngine: await snapEngine.getAddress(),
      G3Engine: await g3Engine.getAddress(),
      PowerEngine: await powerEngine.getAddress(),
      G2Engine: await g2Engine.getAddress(),
      G4Engine: await g4Engine.getAddress(),
    },
  });
  const game = await gameFactory.deploy(await token.getAddress(), 10n, 1_000n);
  await game.waitForDeployment();
  const gameAddress = await game.getAddress();
  await hre.fhevm.assertCoprocessorInitialized(token, "MockERC7984");
  await hre.fhevm.assertCoprocessorInitialized(game, "CaboGame");

  for (const [index, player] of players.entries()) {
    await token.mint(player.address, balances[index] ?? 1_000n);
    const block = await ethers.provider.getBlock("latest");
    await token.connect(player).setOperator(gameAddress, BigInt(block!.timestamp) + 3_600n);
  }

  await game.createGame({ maxPlayers, stake: stakeAmount, preset: 0 });
  return { creator, alice, bob, players, token, game, gameAddress };
}

async function prepareActiveTurn(fixture: Awaited<ReturnType<typeof deployFixture>>) {
  const { players, game } = fixture;
  for (const player of players) {
    await game.connect(player).joinGame(GAME_ID);
  }
  for (let seat = 0; seat < players.length; seat++) {
    await confirmFunding(game, seat);
  }
  await game.startGame(GAME_ID);
  for (let seat = 0; seat < players.length; seat++) {
    await dealNextBatch(game);
  }
  await resolveStarter(game, players.length);
  for (const player of players) {
    await game.connect(player).markReady(GAME_ID);
  }

  const activeSeat = Number((await game.getGameState(GAME_ID)).activeSeat);
  return {
    activeSeat,
    activePlayer: players[activeSeat],
    otherPlayer: players[(activeSeat + 1) % players.length],
  };
}

async function prepareNormalSnap(drawCardValue = 5, repeatFirstThreeDealCards = false) {
  const fixture = await deployFixture([1_000n, 1_000n], {
    drawCardValue,
    dealCardValue: 5,
    repeatFirstThreeDealCards,
  });
  const active = await prepareActiveTurn(fixture);
  await drawCard(fixture.game, active.activePlayer);
  await fixture.game.connect(active.activePlayer).discardCard(GAME_ID);
  const pending = await fixture.game.getPendingDisclosure(GAME_ID);
  const proof = await publicDecrypt(pending.handle0);
  await fixture.game.resolveDisclosure(
    GAME_ID,
    proof.abiEncodedClearValues,
    proof.decryptionProof
  );
  expect((await fixture.game.getGameState(GAME_ID)).phase).to.equal(8n);
  return { ...fixture, ...active };
}

async function completeActiveTurn(
  fixture: Awaited<ReturnType<typeof deployFixture>>
) {
  const { game, players } = fixture;
  const activeSeat = Number((await game.getGameState(GAME_ID)).activeSeat);
  const activePlayer = players[activeSeat];
  await drawCard(game, activePlayer);
  await game.connect(activePlayer).discardCard(GAME_ID);
  const proof = await publicDecrypt((await game.getPendingDisclosure(GAME_ID)).handle0);
  await game.resolveDisclosure(GAME_ID, proof.abiEncodedClearValues, proof.decryptionProof);
}

async function enterFinalSnap(
  fixture: Awaited<ReturnType<typeof deployFixture>>
) {
  const { creator, game, players } = fixture;
  await completeActiveTurn(fixture);
  await time.increase(16);
  await game.connect(creator).resolveTimeout(GAME_ID);
  expect((await game.getGameState(GAME_ID)).phase).to.equal(11n);

  const callerSeat = Number((await game.getGameState(GAME_ID)).activeSeat);
  const seatOrder = (await game.getSeatOrder(GAME_ID)).map(Number);
  const finalTurnSeats: number[] = [];
  await game.connect(players[callerSeat]).callCabo(GAME_ID);
  expect((await game.getEndgameState(GAME_ID)).caboCallerSeat).to.equal(BigInt(callerSeat));

  let state = await game.getGameState(GAME_ID);
  for (let turn = 0; state.phase === 4n && turn < 4; turn++) {
    finalTurnSeats.push(Number(state.activeSeat));
    await completeActiveTurn(fixture);
    await time.increase(16);
    await game.connect(creator).resolveTimeout(GAME_ID);
    state = await game.getGameState(GAME_ID);
  }
  expect(state.phase).to.equal(12n);
  return {
    callerSeat,
    seatOrder,
    finalTurnSeats,
    expectedFinalTurnSeats: Array.from(
      { length: seatOrder.length - 1 },
      (_, index) => seatOrder[(seatOrder.indexOf(callerSeat) + index + 1) % seatOrder.length]
    ),
  };
}

async function enterFinalReveal(
  fixture: Awaited<ReturnType<typeof deployFixture>>
) {
  const endgame = await enterFinalSnap(fixture);
  const { creator, game } = fixture;
  await time.increase(61);
  await game.connect(creator).resolveTimeout(GAME_ID);
  expect((await game.getGameState(GAME_ID)).phase).to.equal(13n);
  return endgame;
}

async function finalizeAllRevealChunks(
  game: Awaited<ReturnType<typeof deployFixture>>["game"]
) {
  const progress = await game.getFinalRevealProgress(GAME_ID);
  for (let chunkIndex = 0; chunkIndex < Number(progress.chunkCount); chunkIndex++) {
    const chunk = await game.getFinalRevealChunk(GAME_ID, chunkIndex);
    const proof = await hre.fhevm.publicDecrypt(chunk.handles);
    await game.resolveFinalRevealChunk(
      GAME_ID,
      chunkIndex,
      chunk.requestId,
      proof.abiEncodedClearValues,
      proof.decryptionProof
    );
  }
}

async function resolveSnapProof(
  game: Awaited<ReturnType<typeof deployFixture>>["game"]
) {
  const pending = await game.getPendingDisclosure(GAME_ID);
  expect(pending.kind).to.equal(10n);
  expect(pending.handleCount).to.equal(2n);
  const proof = await hre.fhevm.publicDecrypt([pending.handle0, pending.handle1]);
  await game.resolveDisclosure(
    GAME_ID,
    proof.abiEncodedClearValues,
    proof.decryptionProof
  );
  return ethers.AbiCoder.defaultAbiCoder().decode(
    ["uint8", "bool"],
    proof.abiEncodedClearValues
  );
}

async function publicDecrypt(handle: string) {
  return hre.fhevm.publicDecrypt([handle]);
}

async function expectConfidentialBalanceZero(
  token: Awaited<ReturnType<typeof deployFixture>>["token"],
  account: string
) {
  await token.exposeBalanceIsZero(account);
  const proof = await publicDecrypt(await token.getLastBalanceIsZero());
  expect(Object.values(proof.clearValues)[0]).to.equal(true);
}

async function assertSampleProofRejected(
  game: Awaited<ReturnType<typeof deployFixture>>["game"],
  proof: Awaited<ReturnType<typeof publicDecrypt>>,
  valid: boolean
) {
  const forgedCleartext = ethers.AbiCoder.defaultAbiCoder().encode(["bool"], [!valid]);
  await expect(
    game.resolveDisclosure(GAME_ID, forgedCleartext, proof.decryptionProof)
  ).to.be.reverted;
  expect((await game.getGameState(GAME_ID)).phase).to.equal(6n);
}

async function resolvePendingDealBatch(
  game: Awaited<ReturnType<typeof deployFixture>>["game"],
  rejectForgedProof = false,
  gameId = GAME_ID
) {
  let forgedProofChecked = false;
  for (let attempt = 0; attempt < 10; attempt++) {
    const pending = await game.getPendingDisclosure(gameId);
    expect(pending.kind).to.equal(6n);
    const proof = await publicDecrypt(pending.handle0);
    const [valid] = ethers.AbiCoder.defaultAbiCoder().decode(["bool"], proof.abiEncodedClearValues);
    if (rejectForgedProof && !forgedProofChecked) {
      await assertSampleProofRejected(game, proof, valid);
      forgedProofChecked = true;
    }
    await game.resolveDisclosure(gameId, proof.abiEncodedClearValues, proof.decryptionProof);
    if (valid) return;
  }
  throw new Error("deal batch rejection sampler did not produce four valid cards");
}

async function dealNextBatch(
  game: Awaited<ReturnType<typeof deployFixture>>["game"],
  gameId = GAME_ID
) {
  await game.dealBatch(gameId);
  await resolvePendingDealBatch(game, false, gameId);
}

async function drawCard(
  game: Awaited<ReturnType<typeof deployFixture>>["game"],
  player: HardhatEthersSigner,
  rejectForgedProof = false,
  gameId = GAME_ID
) {
  await game.connect(player).drawCard(gameId);
  let forgedProofChecked = false;
  for (let attempt = 0; attempt < 10; attempt++) {
    const pending = await game.getPendingDisclosure(gameId);
    expect(pending.kind).to.equal(7n);
    const proof = await publicDecrypt(pending.handle0);
    const [valid] = ethers.AbiCoder.defaultAbiCoder().decode(["bool"], proof.abiEncodedClearValues);
    if (rejectForgedProof && !forgedProofChecked) {
      await assertSampleProofRejected(game, proof, valid);
      forgedProofChecked = true;
    }
    await game.resolveDisclosure(gameId, proof.abiEncodedClearValues, proof.decryptionProof);
    if (valid) return;
  }
  throw new Error("draw rejection sampler did not produce a valid card");
}

async function confirmFunding(
  game: Awaited<ReturnType<typeof deployFixture>>["game"],
  seat: number,
  gameId = GAME_ID
) {
  const handle = await game.getFundingValidityHandle(gameId, seat);
  const proof = await publicDecrypt(handle);
  await game.confirmFunding(gameId, seat, proof.abiEncodedClearValues, proof.decryptionProof);
  return Object.values(proof.clearValues)[0] as boolean;
}

async function resolveStarter(
  game: Awaited<ReturnType<typeof deployFixture>>["game"],
  seatCount = 2,
  gameId = GAME_ID
) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const pending = await game.getPendingDisclosure(gameId);
    const proof = await publicDecrypt(pending.handle0);
    const starter = Number(Object.values(proof.clearValues)[0]);
    await game.resolveStarter(gameId, proof.abiEncodedClearValues, proof.decryptionProof);
    if (starter < seatCount) return starter;
  }
  throw new Error("starter rejection sampler did not produce a valid seat");
}

async function expectDecryptDenied(
  handle: string,
  contractAddress: string,
  viewer: HardhatEthersSigner
) {
  let decrypted = false;
  try {
    await hre.fhevm.userDecryptEuint(
      FhevmType.euint8,
      handle,
      contractAddress,
      viewer
    );
    decrypted = true;
  } catch {
    // The local FHE mock rejects handles without viewer ACL.
  }
  expect(decrypted).to.equal(false);
}

describe("CardSampler K=12 selection", function () {
  it("returns sentinel 255 after twelve invalid candidates and selects the first valid candidate", async function () {
    const factory = await ethers.getContractFactory("CardSamplerHarness");
    const harness = await factory.deploy();
    await harness.waitForDeployment();
    await hre.fhevm.assertCoprocessorInitialized(harness, "CardSamplerHarness");

    await harness.evaluate(Array.from({ length: 12 }, (_, index) => 52 + index));
    let result = await publicDecrypt(await harness.getResult());
    expect(Object.values(result.clearValues)[0]).to.equal(255n);

    await harness.evaluate([63, 53, 17, 7, 51, 52, 60, 59, 58, 57, 56, 55]);
    result = await publicDecrypt(await harness.getResult());
    expect(Object.values(result.clearValues)[0]).to.equal(17n);
  });

  it("returns sentinel 255 for an invalid candidate in the K=1 test sampler", async function () {
    const factory = await ethers.getContractFactory("CardSamplerHarness");
    const harness = await factory.deploy();
    await harness.waitForDeployment();
    await hre.fhevm.assertCoprocessorInitialized(harness, "CardSamplerHarness");

    await harness.evaluateK1(52);
    let result = await publicDecrypt(await harness.getResult());
    expect(Object.values(result.clearValues)[0]).to.equal(255n);

    await harness.evaluateK1(51);
    result = await publicDecrypt(await harness.getResult());
    expect(Object.values(result.clearValues)[0]).to.equal(51n);
  });

  it("passes a chi-square check for all 52 ids from a uniform K=1 candidate stream", async function () {
    const targetSamples = 1_040;
    const counts = Array.from({ length: 52 }, () => 0);
    const harnessFactory = await ethers.getContractFactory("CardSamplerHarness");
    const harness = await harnessFactory.deploy();
    await harness.waitForDeployment();
    await hre.fhevm.assertCoprocessorInitialized(harness, "CardSamplerHarness");

    let accepted = 0;
    while (accepted < targetSamples) {
      const candidates = Array.from(randomBytes(8), (byte) => byte & 63);
      await harness.evaluateK1Batch(candidates);
      const result = await hre.fhevm.publicDecrypt(await harness.getBatchResults());
      for (const value of Object.values(result.clearValues)) {
        if (value === 255n) continue;
        counts[Number(value)]++;
        accepted++;
        if (accepted === targetSamples) break;
      }
    }

    expect(accepted).to.equal(targetSamples);
    expect(counts.every((count) => count > 0)).to.equal(true);
    const expected = targetSamples / counts.length;
    const chiSquare = counts.reduce(
      (total, count) => total + ((count - expected) ** 2) / expected,
      0
    );
    console.log(
      `K=1 on-chain selector chi-square: n=${targetSamples}, df=51, statistic=${chiSquare.toFixed(2)}`
    );
    expect(chiSquare).to.be.lessThan(100);
  });
});

describe("CaboGame G3", function () {
  it("rejects stale snap versions and replayed proofs, transferring a correct opponent snap only after proof", async function () {
    const fixture = await prepareNormalSnap(5);
    const { game, activeSeat, activePlayer, players, gameAddress } = fixture;
    const targetSeat = activeSeat === 0 ? 1 : 0;
    const targetPlayer = players[targetSeat];
    const targetBefore = await game.getPlayerHand(GAME_ID, targetSeat);
    const sourceBefore = await game.getPlayerHand(GAME_ID, activeSeat);
    const stateBefore = await game.getGameState(GAME_ID);

    await expect(
      game.connect(activePlayer).snap(
        GAME_ID,
        targetSeat,
        0,
        targetBefore[0].instanceId,
        stateBefore.discardVersion - 1n
      )
    ).to.be.revertedWithCustomError(game, "InvalidSnap");
    expect((await game.getGameState(GAME_ID)).phase).to.equal(8n);

    await game.connect(activePlayer).snap(
      GAME_ID,
      targetSeat,
      0,
      targetBefore[0].instanceId,
      stateBefore.discardVersion
    );
    expect((await game.getGameState(GAME_ID)).phase).to.equal(9n);
    const pending = await game.getPendingDisclosure(GAME_ID);
    const snapProof = await hre.fhevm.publicDecrypt([pending.handle0, pending.handle1]);
    const [decodedCard, decodedMatched] = ethers.AbiCoder.defaultAbiCoder().decode(
      ["uint8", "bool"],
      snapProof.abiEncodedClearValues
    );
    await expect(
      game.resolveDisclosure(
        GAME_ID,
        ethers.AbiCoder.defaultAbiCoder().encode(
          ["uint8", "bool"],
          [decodedCard === 0n ? 1n : 0n, decodedMatched]
        ),
        snapProof.decryptionProof
      )
    ).to.be.reverted;
    expect((await game.getGameState(GAME_ID)).phase).to.equal(9n);
    expect((await game.getPlayerHand(GAME_ID, targetSeat))[0].occupied).to.equal(true);

    const [revealedCard, matched] = await resolveSnapProof(game);
    expect(revealedCard % 13n).to.equal(stateBefore.discardRank);
    expect(matched).to.equal(true);
    expect((await game.getGameState(GAME_ID)).phase).to.equal(10n);
    await expect(
      game.resolveDisclosure(
        GAME_ID,
        snapProof.abiEncodedClearValues,
        snapProof.decryptionProof
      )
    ).to.be.reverted;

    const selector = await game.getSnapTransferSelector(GAME_ID);
    await game.connect(activePlayer).transferSnappedCard(
      GAME_ID,
      0,
      sourceBefore[0].instanceId
    );
    const stateAfter = await game.getGameState(GAME_ID);
    expect(stateAfter.phase).to.equal(8n);
    expect(stateAfter.deadline).to.be.greaterThan(0n);
    const sourceAfter = await game.getPlayerHand(GAME_ID, activeSeat);
    const targetAfter = await game.getPlayerHand(GAME_ID, targetSeat);
    expect(sourceAfter[0].occupied).to.equal(false);
    expect(targetAfter[0].occupied).to.equal(true);
    expect(targetAfter[0].card).to.equal(sourceBefore[0].card);
    await expectDecryptDenied(sourceBefore[0].card, gameAddress, targetPlayer);
    await expect(game.getSnapTransferSelector(GAME_ID)).to.be.reverted;
    expect(selector).to.match(/^0x[0-9a-fA-F]{64}$/);
  });

  it("uses the encrypted selector for permissionless transfer timeout without granting access", async function () {
    const fixture = await prepareNormalSnap(5);
    const { creator, game, activeSeat, activePlayer, players, gameAddress } = fixture;
    const targetSeat = activeSeat === 0 ? 1 : 0;
    const targetPlayer = players[targetSeat];
    const sourceBefore = await game.getPlayerHand(GAME_ID, activeSeat);
    const targetBefore = await game.getPlayerHand(GAME_ID, targetSeat);
    const state = await game.getGameState(GAME_ID);
    const snapTx = await game.connect(activePlayer).snap(
      GAME_ID,
      targetSeat,
      0,
      targetBefore[0].instanceId,
      state.discardVersion
    );
    const snapReceipt = await snapTx.wait();
    const snapBlock = await ethers.provider.getBlock(snapReceipt!.blockNumber);
    const savedSnapRemainder = state.deadline - BigInt(snapBlock!.timestamp);
    const [, matched] = await resolveSnapProof(game);
    expect(matched).to.equal(true);
    const selector = await game.getSnapTransferSelector(GAME_ID);
    await expect(
      game.connect(creator).resolveSnapTransferTimeout(GAME_ID, "0x", "0x")
    ).to.be.revertedWithCustomError(game, "DeadlineViolation");

    await time.increase(11);
    const selectorProof = await publicDecrypt(selector);
    const timeoutTx = await game.connect(creator).resolveSnapTransferTimeout(
      GAME_ID,
      selectorProof.abiEncodedClearValues,
      selectorProof.decryptionProof
    );
    const timeoutReceipt = await timeoutTx.wait();
    const timeoutBlock = await ethers.provider.getBlock(timeoutReceipt!.blockNumber);
    const sourceAfter = await game.getPlayerHand(GAME_ID, activeSeat);
    const targetAfter = await game.getPlayerHand(GAME_ID, targetSeat);
    expect((await game.getGameState(GAME_ID)).deadline).to.equal(
      BigInt(timeoutBlock!.timestamp) + savedSnapRemainder
    );
    expect(targetAfter[0].occupied).to.equal(true);
    expect(sourceAfter.filter((slot) => !slot.occupied)).to.have.length(1);
    const transferred = sourceAfter.find((slot) => !slot.occupied);
    expect(transferred).to.not.equal(undefined);
    const priorCard = sourceBefore.find((slot) => slot.instanceId === targetAfter[0].instanceId);
    expect(priorCard).to.not.equal(undefined);
    expect(targetAfter[0].card).to.equal(priorCard!.card);
    await expectDecryptDenied(targetAfter[0].card, gameAddress, targetPlayer);
    await expect(
      game.connect(creator).resolveSnapTransferTimeout(
        GAME_ID,
        selectorProof.abiEncodedClearValues,
        selectorProof.decryptionProof
      )
    ).to.be.revertedWithCustomError(game, "TransferState");
  });

  it("publishes wrong snaps, leaves opponent holes empty, and fills own holes before appending hidden penalties", async function () {
    const fixture = await prepareNormalSnap(4);
    const { game, activeSeat, activePlayer, gameAddress } = fixture;
    const targetSeat = activeSeat === 0 ? 1 : 0;
    const targetBefore = await game.getPlayerHand(GAME_ID, targetSeat);
    const ownBefore = await game.getPlayerHand(GAME_ID, activeSeat);
    await game.connect(activePlayer).snap(
      GAME_ID,
      targetSeat,
      0,
      targetBefore[0].instanceId,
      (await game.getGameState(GAME_ID)).discardVersion
    );
    const [revealedCard, matched] = await resolveSnapProof(game);
    expect(revealedCard % 13n).to.equal(5n);
    expect(matched).to.equal(false);
    expect((await game.getGameState(GAME_ID)).phase).to.equal(6n);
    const pending = await game.getPendingDisclosure(GAME_ID);
    expect(pending.kind).to.equal(11n);
    expect(pending.handleCount).to.equal(1n);
    const penaltyProof = await publicDecrypt(pending.handle0);
    expect(Object.values(penaltyProof.clearValues)[0]).to.equal(true);
    await game.resolveDisclosure(
      GAME_ID,
      penaltyProof.abiEncodedClearValues,
      penaltyProof.decryptionProof
    );

    const ownAfter = await game.getPlayerHand(GAME_ID, activeSeat);
    const targetAfter = await game.getPlayerHand(GAME_ID, targetSeat);
    expect(targetAfter[0].occupied).to.equal(false);
    const priorEmptySlots = ownBefore.filter((slot) => !slot.occupied).length;
    expect(ownAfter).to.have.length(ownBefore.length + Math.max(0, 2 - priorEmptySlots));
    expect(ownAfter.every((slot) => slot.occupied)).to.equal(true);
    const newPenaltySlots = ownAfter.filter(
      (slot) => !ownBefore.some((previous) => previous.instanceId === slot.instanceId)
    );
    expect(newPenaltySlots).to.have.length(2);
    for (const penaltySlot of newPenaltySlots) {
      await expectDecryptDenied(penaltySlot.card, gameAddress, activePlayer);
    }
  });

  it("fills multiple existing holes before retaining any other empty penalty slot", async function () {
    const fixture = await prepareNormalSnap(5, true);
    const { game, activeSeat, activePlayer } = fixture;
    let hand = await game.getPlayerHand(GAME_ID, activeSeat);

    for (const slotIndex of [0, 1]) {
      const state = await game.getGameState(GAME_ID);
      await game.connect(activePlayer).snap(
        GAME_ID,
        activeSeat,
        slotIndex,
        hand[slotIndex].instanceId,
        state.discardVersion
      );
      const [, matched] = await resolveSnapProof(game);
      expect(matched).to.equal(true);
      hand = await game.getPlayerHand(GAME_ID, activeSeat);
    }

    const originalFirstTwo = [hand[0].instanceId, hand[1].instanceId];
    const mismatchedSlot = hand[3];
    await game.connect(activePlayer).snap(
      GAME_ID,
      activeSeat,
      3,
      mismatchedSlot.instanceId,
      (await game.getGameState(GAME_ID)).discardVersion
    );
    const [, matched] = await resolveSnapProof(game);
    expect(matched).to.equal(false);
    const pending = await game.getPendingDisclosure(GAME_ID);
    const penaltyProof = await publicDecrypt(pending.handle0);
    await game.resolveDisclosure(
      GAME_ID,
      penaltyProof.abiEncodedClearValues,
      penaltyProof.decryptionProof
    );

    const finalHand = await game.getPlayerHand(GAME_ID, activeSeat);
    expect(finalHand).to.have.length(4);
    expect(finalHand[0].occupied).to.equal(true);
    expect(finalHand[1].occupied).to.equal(true);
    expect(finalHand[2].occupied).to.equal(true);
    expect(finalHand[3].occupied).to.equal(false);
    expect(finalHand[0].instanceId).to.not.equal(originalFirstTwo[0]);
    expect(finalHand[1].instanceId).to.not.equal(originalFirstTwo[1]);
    await expectDecryptDenied(finalHand[0].card, fixture.gameAddress, activePlayer);
    await expectDecryptDenied(finalHand[1].card, fixture.gameAddress, activePlayer);
  });

  it("skips an expired no-draw turn and closes expired snap windows permissionlessly", async function () {
    const fixture = await deployFixture([1_000n, 1_000n], {
      drawCardValue: 5,
      dealCardValue: 5,
    });
    const { activeSeat } = await prepareActiveTurn(fixture);
    const { game, players } = fixture;
    await time.increase(41);
    await game.connect(players[0]).resolveTimeout(GAME_ID);
    let state = await game.getGameState(GAME_ID);
    expect(state.phase).to.equal(4n);
    expect(state.activeSeat).to.equal(BigInt((activeSeat + 1) % players.length));

    const nextPlayer = players[Number(state.activeSeat)];
    await drawCard(game, nextPlayer);
    await game.connect(nextPlayer).discardCard(GAME_ID);
    const discardProof = await publicDecrypt((await game.getPendingDisclosure(GAME_ID)).handle0);
    await game.resolveDisclosure(
      GAME_ID,
      discardProof.abiEncodedClearValues,
      discardProof.decryptionProof
    );
    state = await game.getGameState(GAME_ID);
    expect(state.phase).to.equal(8n);
    await time.increase(16);
    await game.connect(players[0]).resolveTimeout(GAME_ID);
    state = await game.getGameState(GAME_ID);
    expect(state.phase).to.equal(11n);
    await game.connect(players[Number(state.activeSeat)]).continueAfterSnapWindow(GAME_ID);
    state = await game.getGameState(GAME_ID);
    expect(state.phase).to.equal(4n);
  });

  it("cancels stale snap validation after the recovery deadline without revealing or removing the card", async function () {
    const fixture = await prepareNormalSnap(5);
    const { game, activeSeat, activePlayer } = fixture;
    const hand = await game.getPlayerHand(GAME_ID, activeSeat);
    const state = await game.getGameState(GAME_ID);
    await game.connect(activePlayer).snap(
      GAME_ID,
      activeSeat,
      0,
      hand[0].instanceId,
      state.discardVersion
    );
    await time.increase(121);
    await game.connect(fixture.creator).recoverPendingOperation(GAME_ID);
    const recovered = await game.getGameState(GAME_ID);
    expect(recovered.phase).to.equal(8n);
    expect(recovered.discardVersion).to.equal(state.discardVersion);
    expect((await game.getPlayerHand(GAME_ID, activeSeat))[0].occupied).to.equal(true);
  });
});

describe("CaboGame G2", function () {
  it("requires proof-confirmed exact funding before dealing and limits initial card ACLs", async function () {
    const { creator, alice, bob, game, gameAddress } = await deployFixture();
    await game.connect(alice).joinGame(GAME_ID);
    await game.connect(bob).joinGame(GAME_ID);

    await expect(game.startGame(GAME_ID)).to.be.revertedWithCustomError(game, "FundingNotConfirmed");
    expect(await confirmFunding(game, 0)).to.equal(true);
    expect(await confirmFunding(game, 1)).to.equal(true);
    await game.connect(creator).startGame(GAME_ID);

    await game.dealBatch(GAME_ID);
    await resolvePendingDealBatch(game, true);
    await dealNextBatch(game);
    const starterSeat = await resolveStarter(game);
    expect(starterSeat).to.be.lessThan(2);

    const hand = await game.getPlayerHand(GAME_ID, 0);
    expect(hand).to.have.length(4);
    expect(await hre.fhevm.userDecryptEuint(FhevmType.euint8, hand[2].card, gameAddress, alice)).to.be.lessThan(52n);
    expect(await hre.fhevm.userDecryptEuint(FhevmType.euint8, hand[3].card, gameAddress, alice)).to.be.lessThan(52n);
    await expectDecryptDenied(hand[0].card, gameAddress, alice);
    await expectDecryptDenied(hand[2].card, gameAddress, bob);
  });

  it("deals 2–4 funded seats and opens initial peek only after a valid starter proof", async function () {
    for (const maxPlayers of [2, 3, 4]) {
      const { players, game, gameAddress } = await deployFixture(
        undefined,
        undefined,
        maxPlayers
      );
      for (const player of players) {
        await game.connect(player).joinGame(GAME_ID);
      }
      for (let seat = 0; seat < players.length; seat++) {
        expect(await confirmFunding(game, seat)).to.equal(true);
      }
      await game.startGame(GAME_ID);
      for (let seat = 0; seat < players.length; seat++) {
        await dealNextBatch(game);
      }

      const starterSeat = await resolveStarter(game, maxPlayers);
      expect(starterSeat).to.be.lessThan(maxPlayers);
      expect((await game.getGameState(GAME_ID)).phase).to.equal(3n);

      for (let seat = 0; seat < players.length; seat++) {
        const hand = await game.getPlayerHand(GAME_ID, seat);
        expect(hand).to.have.length(4);
        expect(
          await hre.fhevm.userDecryptEuint(FhevmType.euint8, hand[2].card, gameAddress, players[seat])
        ).to.be.lessThan(52n);
        await expectDecryptDenied(hand[0].card, gameAddress, players[seat]);
        const otherPlayer = players[(seat + 1) % players.length];
        await expectDecryptDenied(hand[2].card, gameAddress, otherPlayer);
      }

      for (const player of players) {
        await game.connect(player).markReady(GAME_ID);
      }
      expect((await game.getGameState(GAME_ID)).phase).to.equal(4n);
    }
  });

  it("rejects underfunding and refunds the actual encrypted transfer once", async function () {
    const { alice, bob, token, game } = await deployFixture([50n, STAKE]);
    await game.connect(alice).joinGame(GAME_ID);
    await game.connect(bob).joinGame(GAME_ID);

    expect(await confirmFunding(game, 0)).to.equal(false);
    expect(await game.getFundingStatus(GAME_ID, 0)).to.equal(3n);

    const aliceBalance = await token.confidentialBalanceOf(alice.address);
    const aliceBeforeRefund = await hre.fhevm.userDecryptEuint(
      FhevmType.euint64,
      aliceBalance,
      await token.getAddress(),
      alice
    );
    expect(aliceBeforeRefund).to.equal(50n);

    await game.connect(alice).leaveLobby(GAME_ID);
    expect(await game.getFundingStatus(GAME_ID, 0)).to.equal(4n);
    expect((await game.getSeat(GAME_ID, 0)).wallet).to.equal(ethers.ZeroAddress);
    const aliceAfterRefundHandle = await token.confidentialBalanceOf(alice.address);
    const aliceAfterRefund = await hre.fhevm.userDecryptEuint(
      FhevmType.euint64,
      aliceAfterRefundHandle,
      await token.getAddress(),
      alice
    );
    expect(aliceAfterRefund).to.equal(50n);
    await expect(game.connect(alice).leaveLobby(GAME_ID)).to.be.revertedWithCustomError(
      game,
      "InvalidSeatState"
    );

    expect(await confirmFunding(game, 1)).to.equal(true);
    const bobBalance = await token.confidentialBalanceOf(bob.address);
    expect(
      await hre.fhevm.userDecryptEuint(FhevmType.euint64, bobBalance, await token.getAddress(), bob)
    ).to.equal(0n);
    await game.connect(bob).leaveLobby(GAME_ID);
    const bobRefundHandle = await token.confidentialBalanceOf(bob.address);
    expect(
      await hre.fhevm.userDecryptEuint(FhevmType.euint64, bobRefundHandle, await token.getAddress(), bob)
    ).to.equal(STAKE);
      await expectConfidentialBalanceZero(token, await game.getAddress());
  });

  it("draws privately and accepts only proof-verified public discards", async function () {
    const { alice, bob, game, gameAddress } = await deployFixture();
    await game.connect(alice).joinGame(GAME_ID);
    await game.connect(bob).joinGame(GAME_ID);
    await confirmFunding(game, 0);
    await confirmFunding(game, 1);
    await game.startGame(GAME_ID);
    await dealNextBatch(game);
    await dealNextBatch(game);
    await resolveStarter(game);

    await game.connect(alice).markReady(GAME_ID);
    await game.connect(bob).markReady(GAME_ID);
    const activeSeat = Number((await game.getGameState(GAME_ID)).activeSeat);
    const activePlayer = activeSeat === 0 ? alice : bob;
    const otherPlayer = activeSeat === 0 ? bob : alice;
    await drawCard(game, activePlayer, true);

    const drawn = await game.connect(activePlayer).getDrawnCard(GAME_ID);
    const drawnValue = await hre.fhevm.userDecryptEuint(
      FhevmType.euint8,
      drawn.card,
      gameAddress,
      activePlayer
    );
    expect(drawnValue).to.be.lessThan(52n);
    await expectDecryptDenied(drawn.card, gameAddress, otherPlayer);

    let phase: bigint = 0n;
    for (let attempt = 0; attempt < 5; attempt++) {
      await game.connect(activePlayer).discardCard(GAME_ID);
      const pending = await game.getPendingDisclosure(GAME_ID);
      const proof = await publicDecrypt(pending.handle0);
      await expect(
        game.resolveDisclosure(GAME_ID, proof.abiEncodedClearValues, "0x")
      ).to.be.reverted;
      expect((await game.getGameState(GAME_ID)).phase).to.equal(6n);
      await game.resolveDisclosure(GAME_ID, proof.abiEncodedClearValues, proof.decryptionProof);
      phase = (await game.getGameState(GAME_ID)).phase;
      if (phase === 8n || phase === 7n) break;
    }

    if (phase === 7n) {
      const current = await game.getPlayerHand(GAME_ID, activeSeat);
      const opponentSeat = activeSeat === 0 ? 1 : 0;
      const opponentHand = await game.getPlayerHand(GAME_ID, opponentSeat);
      const powerValue = Number((await game.getGameState(GAME_ID)).discardCardId % 13n) + 1;

      if (powerValue === 7 || powerValue === 8) {
        await game.connect(activePlayer).peekOwnCard(GAME_ID, 2, current[2].instanceId);
        expect(
          await hre.fhevm.userDecryptEuint(FhevmType.euint8, current[2].card, gameAddress, activePlayer)
        ).to.be.lessThan(52n);
      } else if (powerValue === 9 || powerValue === 10) {
        await game.connect(activePlayer).peekOpponentCard(
          GAME_ID,
          opponentSeat,
          2,
          opponentHand[2].instanceId
        );
        expect(
          await hre.fhevm.userDecryptEuint(
            FhevmType.euint8,
            opponentHand[2].card,
            gameAddress,
            activePlayer
          )
        ).to.be.lessThan(52n);
      } else if (powerValue === 11) {
        await game.connect(activePlayer).blindSwap(
          GAME_ID,
          activeSeat,
          2,
          current[2].instanceId,
          opponentSeat,
          2,
          opponentHand[2].instanceId
        );
        await expectDecryptDenied(opponentHand[2].card, gameAddress, activePlayer);
      } else if (powerValue === 12) {
        await game.connect(activePlayer).queenPeek(
          GAME_ID,
          activeSeat,
          2,
          current[2].instanceId,
          opponentSeat,
          2,
          opponentHand[2].instanceId
        );
        expect(
          await hre.fhevm.userDecryptEuint(FhevmType.euint8, current[2].card, gameAddress, activePlayer)
        ).to.be.lessThan(52n);
        expect(
          await hre.fhevm.userDecryptEuint(
            FhevmType.euint8,
            opponentHand[2].card,
            gameAddress,
            activePlayer
          )
        ).to.be.lessThan(52n);
        await game.connect(activePlayer).queenSwap(GAME_ID);
      }

      phase = (await game.getGameState(GAME_ID)).phase;
    }
    expect(phase).to.equal(8n);
    expect((await game.getGameState(GAME_ID)).discardCardId).to.be.lessThan(52n);
  });

  it("verifies the replacement proof over the masked card and validity flag", async function () {
    const { alice, bob, game, gameAddress } = await deployFixture();
    await game.connect(alice).joinGame(GAME_ID);
    await game.connect(bob).joinGame(GAME_ID);
    await confirmFunding(game, 0);
    await confirmFunding(game, 1);
    await game.startGame(GAME_ID);
    await dealNextBatch(game);
    await dealNextBatch(game);
    await resolveStarter(game);
    await game.connect(alice).markReady(GAME_ID);
    await game.connect(bob).markReady(GAME_ID);

    const activeSeat = Number((await game.getGameState(GAME_ID)).activeSeat);
    const activePlayer = activeSeat === 0 ? alice : bob;
    await drawCard(game, activePlayer);
    const drawnBefore = await game.connect(activePlayer).getDrawnCard(GAME_ID);
    const handBefore = await game.getPlayerHand(GAME_ID, activeSeat);
    await game.connect(activePlayer).replaceCard(GAME_ID, 0, handBefore[0].instanceId);

    const pending = await game.getPendingDisclosure(GAME_ID);
    const proof = await hre.fhevm.publicDecrypt([pending.handle0, pending.handle1]);
    const [revealedCard, drawIsValid] = ethers.AbiCoder.defaultAbiCoder().decode(
      ["uint8", "bool"],
      proof.abiEncodedClearValues
    );
    await game.resolveDisclosure(
      GAME_ID,
      proof.abiEncodedClearValues,
      proof.decryptionProof
    );

    if (!drawIsValid) {
      expect(revealedCard).to.equal(255n);
      const state = await game.getGameState(GAME_ID);
      expect(state.phase).to.equal(5n);
      const drawnAfter = await game.connect(activePlayer).getDrawnCard(GAME_ID);
      expect(drawnAfter.instanceId).to.not.equal(drawnBefore.instanceId);
      return;
    }

    if (revealedCard === 255n) {
      const handAfter = await game.getPlayerHand(GAME_ID, activeSeat);
      expect(handAfter[0].instanceId).to.not.equal(handBefore[0].instanceId);
      return;
    }

    expect(revealedCard).to.be.lessThan(52n);
    const handAfter = await game.getPlayerHand(GAME_ID, activeSeat);
    expect(handAfter[0].instanceId).to.equal(drawnBefore.instanceId);
    expect(handAfter[0].card).to.equal(drawnBefore.card);
    expect((await game.getGameState(GAME_ID)).phase).to.equal(8n);
    expect(
      await hre.fhevm.userDecryptEuint(FhevmType.euint8, handAfter[0].card, gameAddress, activePlayer)
    ).to.be.lessThan(52n);
  });

  it("clears a false void report without changing the card or blocking the phase", async function () {
    const { creator, alice, bob, game, gameAddress } = await deployFixture();
    await game.connect(alice).joinGame(GAME_ID);
    await game.connect(bob).joinGame(GAME_ID);
    await confirmFunding(game, 0);
    await confirmFunding(game, 1);
    await game.connect(creator).startGame(GAME_ID);
    await dealNextBatch(game);
    await dealNextBatch(game);
    await resolveStarter(game);

    const handBefore = await game.getPlayerHand(GAME_ID, 0);
    await game.connect(alice).reportVoid(GAME_ID, 0, 2, handBefore[2].instanceId);
    const pending = await game.getPendingDisclosure(GAME_ID);
    const proof = await publicDecrypt(pending.handle0);
    expect(Object.values(proof.clearValues)[0]).to.equal(true);
    await game.resolveDisclosure(GAME_ID, proof.abiEncodedClearValues, proof.decryptionProof);

    const handAfter = await game.getPlayerHand(GAME_ID, 0);
    expect(handAfter[2].instanceId).to.equal(handBefore[2].instanceId);
    expect((await game.getGameState(GAME_ID)).phase).to.equal(3n);
    expect(await hre.fhevm.userDecryptEuint(FhevmType.euint8, handAfter[2].card, gameAddress, alice)).to.be.lessThan(52n);
  });

  it("re-samples dealing after the public validity proof recovery deadline", async function () {
    const { alice, bob, game } = await deployFixture();
    await game.connect(alice).joinGame(GAME_ID);
    await game.connect(bob).joinGame(GAME_ID);
    await confirmFunding(game, 0);
    await confirmFunding(game, 1);
    await game.startGame(GAME_ID);
    await game.dealBatch(GAME_ID);

    const firstRequest = await game.getPendingDisclosure(GAME_ID);
    expect(firstRequest.kind).to.equal(6n);
    expect((await game.getPlayerHand(GAME_ID, 0)).length).to.equal(0);

    await time.increase(121);
    await game.connect(bob).recoverPendingOperation(GAME_ID);
    const retryRequest = await game.getPendingDisclosure(GAME_ID);
    expect(retryRequest.kind).to.equal(6n);
    expect(retryRequest.requestId).to.be.greaterThan(firstRequest.requestId);
    expect((await game.getPlayerHand(GAME_ID, 0)).length).to.equal(0);

    await resolvePendingDealBatch(game);
    expect((await game.getPlayerHand(GAME_ID, 0)).length).to.equal(4);
  });

  it("does not commit an exhausted deal batch and requests a fresh batch", async function () {
    const { alice, bob, game } = await deployFixture([1_000n, 1_000n], {
      drawCardValue: 6,
      batchIsValid: false,
    });
    await game.connect(alice).joinGame(GAME_ID);
    await game.connect(bob).joinGame(GAME_ID);
    await confirmFunding(game, 0);
    await confirmFunding(game, 1);
    await game.startGame(GAME_ID);
    await game.dealBatch(GAME_ID);

    const pending = await game.getPendingDisclosure(GAME_ID);
    const proof = await publicDecrypt(pending.handle0);
    expect(Object.values(proof.clearValues)[0]).to.equal(false);
    await game.resolveDisclosure(GAME_ID, proof.abiEncodedClearValues, proof.decryptionProof);

    const retry = await game.getPendingDisclosure(GAME_ID);
    expect(retry.kind).to.equal(6n);
    expect(retry.requestId).to.be.greaterThan(pending.requestId);
    expect((await game.getPlayerHand(GAME_ID, 0)).length).to.equal(0);
    expect((await game.getGameState(GAME_ID)).phase).to.equal(6n);
  });

  it("does not commit an exhausted draw and requests a fresh sample", async function () {
    const fixture = await deployFixture([1_000n, 1_000n], {
      drawCardValue: 255,
      drawIsValid: false,
    });
    const { game } = fixture;
    const { activePlayer } = await prepareActiveTurn(fixture);
    await game.connect(activePlayer).drawCard(GAME_ID);

    const pending = await game.getPendingDisclosure(GAME_ID);
    const proof = await publicDecrypt(pending.handle0);
    expect(pending.kind).to.equal(7n);
    expect(Object.values(proof.clearValues)[0]).to.equal(false);
    await game.resolveDisclosure(GAME_ID, proof.abiEncodedClearValues, proof.decryptionProof);

    const retry = await game.getPendingDisclosure(GAME_ID);
    expect(retry.kind).to.equal(7n);
    expect(retry.requestId).to.be.greaterThan(pending.requestId);
    expect((await game.getGameState(GAME_ID)).phase).to.equal(6n);
    await expect(game.connect(activePlayer).getDrawnCard(GAME_ID)).to.be.revertedWithCustomError(
      game,
      "DrawState"
    );
  });

  for (const powerValue of [7, 8, 9, 10, 11, 12]) {
    it(`executes the authorized power-${powerValue} action`, async function () {
      const fixture = await deployFixture([1_000n, 1_000n], {
        drawCardValue: powerValue - 1,
      });
      const { game, gameAddress } = fixture;
      const { activeSeat, activePlayer, otherPlayer } = await prepareActiveTurn(fixture);
      await drawCard(game, activePlayer);
      await game.connect(activePlayer).discardCard(GAME_ID);
      const pending = await game.getPendingDisclosure(GAME_ID);
      const proof = await publicDecrypt(pending.handle0);
      await game.resolveDisclosure(GAME_ID, proof.abiEncodedClearValues, proof.decryptionProof);
      expect((await game.getGameState(GAME_ID)).currentPower).to.equal(BigInt(powerValue));

      const otherSeat = activeSeat === 0 ? 1 : 0;
      const ownHand = await game.getPlayerHand(GAME_ID, activeSeat);
      const otherHand = await game.getPlayerHand(GAME_ID, otherSeat);
      const ownCard = ownHand[0];
      const otherCard = otherHand[0];

      if (powerValue === 7 || powerValue === 8) {
        await expectDecryptDenied(ownCard.card, gameAddress, activePlayer);
        await game.connect(activePlayer).peekOwnCard(GAME_ID, 0, ownCard.instanceId);
        expect(
          await hre.fhevm.userDecryptEuint(FhevmType.euint8, ownCard.card, gameAddress, activePlayer)
        ).to.be.lessThan(52n);
        await expectDecryptDenied(ownCard.card, gameAddress, otherPlayer);
      } else if (powerValue === 9 || powerValue === 10) {
        await expectDecryptDenied(otherCard.card, gameAddress, activePlayer);
        await game.connect(activePlayer).peekOpponentCard(
          GAME_ID,
          otherSeat,
          0,
          otherCard.instanceId
        );
        expect(
          await hre.fhevm.userDecryptEuint(
            FhevmType.euint8,
            otherCard.card,
            gameAddress,
            activePlayer
          )
        ).to.be.lessThan(52n);
        await expectDecryptDenied(otherCard.card, gameAddress, otherPlayer);
      } else if (powerValue === 11) {
        await game.connect(activePlayer).blindSwap(
          GAME_ID,
          activeSeat,
          0,
          ownCard.instanceId,
          otherSeat,
          0,
          otherCard.instanceId
        );
        const ownAfter = await game.getPlayerHand(GAME_ID, activeSeat);
        const otherAfter = await game.getPlayerHand(GAME_ID, otherSeat);
        expect(ownAfter[0].card).to.equal(otherCard.card);
        expect(ownAfter[0].instanceId).to.equal(otherCard.instanceId);
        expect(otherAfter[0].card).to.equal(ownCard.card);
        expect(otherAfter[0].instanceId).to.equal(ownCard.instanceId);
        await expectDecryptDenied(ownCard.card, gameAddress, activePlayer);
        await expectDecryptDenied(otherCard.card, gameAddress, activePlayer);
        await expectDecryptDenied(ownCard.card, gameAddress, otherPlayer);
        await expectDecryptDenied(otherCard.card, gameAddress, otherPlayer);
      } else {
        await game.connect(activePlayer).queenPeek(
          GAME_ID,
          activeSeat,
          0,
          ownCard.instanceId,
          otherSeat,
          0,
          otherCard.instanceId
        );
        expect(
          await hre.fhevm.userDecryptEuint(FhevmType.euint8, ownCard.card, gameAddress, activePlayer)
        ).to.be.lessThan(52n);
        expect(
          await hre.fhevm.userDecryptEuint(
            FhevmType.euint8,
            otherCard.card,
            gameAddress,
            activePlayer
          )
        ).to.be.lessThan(52n);
        await expectDecryptDenied(ownCard.card, gameAddress, otherPlayer);
        await expectDecryptDenied(otherCard.card, gameAddress, otherPlayer);

        await game.connect(activePlayer).queenSwap(GAME_ID);
        const ownAfter = await game.getPlayerHand(GAME_ID, activeSeat);
        const otherAfter = await game.getPlayerHand(GAME_ID, otherSeat);
        expect(ownAfter[0].card).to.equal(otherCard.card);
        expect(otherAfter[0].card).to.equal(ownCard.card);
      }

      expect((await game.getGameState(GAME_ID)).phase).to.equal(8n);
    });
  }

  it("restores the saved action state after public-proof recovery expires", async function () {
    const { alice, bob, game } = await deployFixture();
    await game.connect(alice).joinGame(GAME_ID);
    await game.connect(bob).joinGame(GAME_ID);
    await confirmFunding(game, 0);
    await confirmFunding(game, 1);
    await game.startGame(GAME_ID);
    await dealNextBatch(game);
    await dealNextBatch(game);
    await resolveStarter(game);
    await game.connect(alice).markReady(GAME_ID);
    await game.connect(bob).markReady(GAME_ID);

    const activeSeat = Number((await game.getGameState(GAME_ID)).activeSeat);
    const activePlayer = activeSeat === 0 ? alice : bob;
    await drawCard(game, activePlayer);
    const drawnBefore = await game.connect(activePlayer).getDrawnCard(GAME_ID);
    await game.connect(activePlayer).discardCard(GAME_ID);
    const pending = await game.getPendingDisclosure(GAME_ID);
    expect(pending.kind).to.equal(2n);

    await time.increase(121);
    await game.connect(bob).recoverPendingOperation(GAME_ID);
    const state = await game.getGameState(GAME_ID);
    const drawnAfter = await game.connect(activePlayer).getDrawnCard(GAME_ID);
    expect(state.phase).to.equal(5n);
    expect(state.discardVersion).to.equal(0n);
    expect(state.recoveryDeadline).to.equal(0n);
    expect(drawnAfter.instanceId).to.equal(drawnBefore.instanceId);
  });
});

describe("CaboGame G4", function () {
  it("rejects repeated, out-of-phase, and non-current CABO calls", async function () {
    const fixture = await deployFixture(
      [1_000n, 1_000n],
      { drawCardValue: 4, dealCardValue: 5 }
    );
    const { activeSeat } = await prepareActiveTurn(fixture);
    const { game, creator, players } = fixture;

    await expect(
      game.connect(players[activeSeat]).callCabo(GAME_ID)
    ).to.be.revertedWithCustomError(game, "WrongPhase");

    await completeActiveTurn(fixture);
    await time.increase(16);
    await game.connect(creator).resolveTimeout(GAME_ID);
    expect((await game.getGameState(GAME_ID)).phase).to.equal(11n);

    const nonCurrentSeat = (activeSeat + 1) % players.length;
    await expect(
      game.connect(players[nonCurrentSeat]).callCabo(GAME_ID)
    ).to.be.revertedWithCustomError(game, "Unauthorized");

    await game.connect(players[activeSeat]).callCabo(GAME_ID);
    await expect(
      game.connect(players[activeSeat]).callCabo(GAME_ID)
    ).to.be.revertedWithCustomError(game, "WrongPhase");
  });

  it("continues to the next seat when the CABO decision expires without a call", async function () {
    const fixture = await deployFixture(
      [1_000n, 1_000n],
      { drawCardValue: 4, dealCardValue: 5 }
    );
    const { activeSeat } = await prepareActiveTurn(fixture);
    await completeActiveTurn(fixture);
    await time.increase(16);
    await fixture.game.connect(fixture.creator).resolveTimeout(GAME_ID);
    expect((await fixture.game.getGameState(GAME_ID)).phase).to.equal(11n);

    await time.increase(6);
    await fixture.game.connect(fixture.creator).resolveTimeout(GAME_ID);
    const nextState = await fixture.game.getGameState(GAME_ID);
    expect(nextState.phase).to.equal(4n);
    expect(nextState.activeSeat).to.equal(BigInt((activeSeat + 1) % 2));
    expect((await fixture.game.getEndgameState(GAME_ID)).caboCalled).to.equal(false);
  });

  it("gives every non-caller exactly one final turn before opening the final snap window", async function () {
    const fixture = await deployFixture(
      [1_000n, 1_000n, 1_000n],
      { drawCardValue: 4, dealCardValue: 25 },
      3
    );
    await prepareActiveTurn(fixture);
    const endgame = await enterFinalReveal(fixture);

    expect(endgame.finalTurnSeats).to.deep.equal(endgame.expectedFinalTurnSeats);
    expect(endgame.finalTurnSeats).to.have.length(2);
    const endgameState = await fixture.game.getEndgameState(GAME_ID);
    expect(endgameState.caboCalled).to.equal(true);
    expect(endgameState.finalTurnsRemaining).to.equal(0n);
    expect((await fixture.game.getFinalRevealProgress(GAME_ID)).cardCount).to.equal(12n);
  });

  it("allows the CABO caller to snap in the final window and resumes its exact remainder after transfer", async function () {
    const fixture = await deployFixture(
      [1_000n, 1_000n],
      { drawCardValue: 5, dealCardValue: 5 }
    );
    await prepareActiveTurn(fixture);
    const { callerSeat } = await enterFinalSnap(fixture);
    const { game, players, gameAddress } = fixture;
    const targetSeat = (callerSeat + 1) % players.length;
    const targetPlayer = players[targetSeat];
    const targetHand = await game.getPlayerHand(GAME_ID, targetSeat);
    const sourceHand = await game.getPlayerHand(GAME_ID, callerSeat);
    const snapState = await game.getGameState(GAME_ID);

    const snapTx = await game.connect(players[callerSeat]).snap(
      GAME_ID,
      targetSeat,
      0,
      targetHand[0].instanceId,
      snapState.discardVersion
    );
    const snapReceipt = await snapTx.wait();
    const snapBlock = await ethers.provider.getBlock(snapReceipt!.blockNumber);
    const savedRemainder = snapState.deadline - BigInt(snapBlock!.timestamp);
    const [, matched] = await resolveSnapProof(game);
    expect(matched).to.equal(true);
    expect((await game.getGameState(GAME_ID)).phase).to.equal(10n);

    const transferTx = await game.connect(players[callerSeat]).transferSnappedCard(
      GAME_ID,
      0,
      sourceHand[0].instanceId
    );
    const transferReceipt = await transferTx.wait();
    const transferBlock = await ethers.provider.getBlock(transferReceipt!.blockNumber);
    const resumedState = await game.getGameState(GAME_ID);
    expect(resumedState.phase).to.equal(12n);
    expect(resumedState.deadline).to.equal(
      BigInt(transferBlock!.timestamp) + savedRemainder
    );

    const destinationHand = await game.getPlayerHand(GAME_ID, targetSeat);
    expect(destinationHand[0].occupied).to.equal(true);
    expect(destinationHand[0].card).to.equal(sourceHand[0].card);
    await expectDecryptDenied(destinationHand[0].card, gameAddress, targetPlayer);
  });

  it("verifies reveal chunks once, scores King suits, splits remainder by winning seat, and pays claims", async function () {
    const fixture = await deployFixture(
      [1_000n, 1_000n, 1_000n],
      { drawCardValue: 4, dealCardValue: 25 },
      3,
      101n
    );
    await prepareActiveTurn(fixture);
    await enterFinalReveal(fixture);
    const { game, players, token } = fixture;
    const progress = await game.getFinalRevealProgress(GAME_ID);
    expect(progress.cardCount).to.equal(12n);
    expect(progress.chunkCount).to.equal(2n);
    expect(progress.finalized).to.equal(false);
    await expect(game.connect(players[0]).claimPayout(GAME_ID)).to.be.revertedWithCustomError(
      game,
      "WrongPhase"
    );

    const secondChunk = await game.getFinalRevealChunk(GAME_ID, 1);
    expect(secondChunk.handles).to.have.length(4);
    const secondProof = await hre.fhevm.publicDecrypt(secondChunk.handles);
    await game.resolveFinalRevealChunk(
      GAME_ID,
      1,
      secondChunk.requestId,
      secondProof.abiEncodedClearValues,
      secondProof.decryptionProof
    );
    await expect(
      game.resolveFinalRevealChunk(
        GAME_ID,
        1,
        secondChunk.requestId,
        secondProof.abiEncodedClearValues,
        secondProof.decryptionProof
      )
    ).to.be.revertedWithCustomError(game, "InvalidDisclosure");
    const partial = await game.getFinalRevealProgress(GAME_ID);
    expect(partial.verifiedChunkCount).to.equal(1n);
    expect(partial.finalized).to.equal(false);
    await expect(game.getFinalRevealResults(GAME_ID)).to.be.revertedWithCustomError(
      game,
      "WrongPhase"
    );

    const firstChunk = await game.getFinalRevealChunk(GAME_ID, 0);
    expect(firstChunk.handles).to.have.length(8);
    const firstProof = await hre.fhevm.publicDecrypt(firstChunk.handles);
    const types = Array.from({ length: firstChunk.handles.length }, () => "uint256");
    const values = ethers.AbiCoder.defaultAbiCoder().decode(
      types,
      firstProof.abiEncodedClearValues
    );
    const forgedValues = Array.from(values, (value, index) =>
      index === 0 ? (value === 0n ? 1n : 0n) : value
    );
    await expect(
      game.resolveFinalRevealChunk(
        GAME_ID,
        0,
        firstChunk.requestId,
        ethers.AbiCoder.defaultAbiCoder().encode(types, forgedValues),
        firstProof.decryptionProof
      )
    ).to.be.reverted;

    await game.resolveFinalRevealChunk(
      GAME_ID,
      0,
      firstChunk.requestId,
      firstProof.abiEncodedClearValues,
      firstProof.decryptionProof
    );
    await expect(
      game.resolveFinalRevealChunk(
        GAME_ID,
        0,
        firstChunk.requestId,
        firstProof.abiEncodedClearValues,
        firstProof.decryptionProof
      )
    ).to.be.revertedWithCustomError(game, "WrongPhase");

    const [scores, ranks, winners, payouts] = await game.getFinalRevealResults(GAME_ID);
    expect(scores.map(Number)).to.deep.equal([19, 4, 4, 0]);
    expect(ranks.map(Number)).to.deep.equal([3, 1, 1, 0]);
    expect(winners).to.deep.equal([false, true, true, false]);
    expect(payouts.map(Number)).to.deep.equal([0, 152, 151, 0]);

    await expect(game.connect(players[0]).claimPayout(GAME_ID)).to.be.revertedWithCustomError(
      game,
      "NotWinner"
    );
    await game.connect(players[1]).claimPayout(GAME_ID);
    const firstWinnerBalance = await token.confidentialBalanceOf(players[1].address);
    expect(
      await hre.fhevm.userDecryptEuint(
        FhevmType.euint64,
        firstWinnerBalance,
        await token.getAddress(),
        players[1]
      )
    ).to.equal(1_051n);
    await expect(
      game.connect(players[1]).claimPayout(GAME_ID)
    ).to.be.revertedWithCustomError(game, "PayoutAlreadyClaimed");

    await game.connect(players[2]).claimPayout(GAME_ID);
    const secondWinnerBalance = await token.confidentialBalanceOf(players[2].address);
    expect(
      await hre.fhevm.userDecryptEuint(
        FhevmType.euint64,
        secondWinnerBalance,
        await token.getAddress(),
        players[2]
      )
    ).to.equal(1_050n);
    expect((await game.getGameState(GAME_ID)).phase).to.equal(14n);
    await expectConfidentialBalanceZero(token, await game.getAddress());
  });

  it("conserves the pot for 1, 2, 3, and 4 tied winners, including a full 4-player game through claims", async function () {
    const cases = [
      { tiedWinnerCount: 1, playerCount: 2 },
      { tiedWinnerCount: 2, playerCount: 3 },
      { tiedWinnerCount: 3, playerCount: 4 },
      { tiedWinnerCount: 4, playerCount: 4 },
    ];
    const stake = 101n;

    for (const { tiedWinnerCount, playerCount } of cases) {
      const fixture = await deployFixture(
        Array.from({ length: playerCount }, () => 1_000n),
        {
          drawCardValue: 4,
          dealCardValue: 0,
          tiedWinnerCount,
        },
        playerCount,
        stake
      );
      await prepareActiveTurn(fixture);
      await enterFinalReveal(fixture);
      await finalizeAllRevealChunks(fixture.game);

      const { players, game, token } = fixture;
      const [scores, ranks, winners, payouts] = await game.getFinalRevealResults(GAME_ID);
      const pot = stake * BigInt(playerCount);
      const actualWinnerCount = winners.slice(0, playerCount).filter(Boolean).length;
      expect(actualWinnerCount).to.equal(tiedWinnerCount);
      expect(scores.slice(0, playerCount).every((score) => score >= 0n)).to.equal(true);
      expect(ranks.slice(0, playerCount).filter((rank) => rank === 1n)).to.have.length(
        tiedWinnerCount
      );
      expect(
        payouts.slice(0, playerCount).reduce((total, payout) => total + payout, 0n)
      ).to.equal(pot);

      const basePayout = pot / BigInt(tiedWinnerCount);
      const remainder = pot % BigInt(tiedWinnerCount);
      for (let seat = 0; seat < tiedWinnerCount; seat++) {
        expect(payouts[seat]).to.equal(basePayout + (BigInt(seat) < remainder ? 1n : 0n));
      }

      if (tiedWinnerCount < playerCount) {
        await expect(
          game.connect(players[tiedWinnerCount]).claimPayout(GAME_ID)
        ).to.be.revertedWithCustomError(game, "NotWinner");
      }
      for (let seat = 0; seat < tiedWinnerCount; seat++) {
        await game.connect(players[seat]).claimPayout(GAME_ID);
      }
      await expect(
        game.connect(players[0]).claimPayout(GAME_ID)
      ).to.be.revertedWithCustomError(game, "PayoutAlreadyClaimed");
      await expectConfidentialBalanceZero(token, await game.getAddress());
    }
  });

  it("plays a full 2-player game with distinct ranks and awards the entire pot to the sole winner", async function () {
    const stake = 101n;
    const fixture = await deployFixture(
      [1_000n, 1_000n],
      {
        drawCardValue: 4,
        dealCardValue: 0,
        tiedWinnerCount: 1,
      },
      2,
      stake
    );
    await prepareActiveTurn(fixture);
    await enterFinalReveal(fixture);
    await finalizeAllRevealChunks(fixture.game);

    const { game, players, token } = fixture;
    const [, ranks, winners, payouts] = await game.getFinalRevealResults(GAME_ID);
    const pot = stake * BigInt(players.length);
    expect(ranks.slice(0, 2)).to.deep.equal([1n, 2n]);
    expect(winners.slice(0, 2)).to.deep.equal([true, false]);
    expect(payouts.slice(0, 2)).to.deep.equal([pot, 0n]);
    await expect(
      game.connect(players[1]).claimPayout(GAME_ID)
    ).to.be.revertedWithCustomError(game, "NotWinner");

    await game.connect(players[0]).claimPayout(GAME_ID);
    for (const [seat, player] of players.entries()) {
      const balance = await token.confidentialBalanceOf(player.address);
      expect(
        await hre.fhevm.userDecryptEuint(
          FhevmType.euint64,
          balance,
          await token.getAddress(),
          player
        )
      ).to.equal(seat === 0 ? 1_000n - stake + pot : 1_000n - stake);
    }
    await expectConfidentialBalanceZero(token, await game.getAddress());
  });

  it("rejects refunds after game start and refunds the escrow on inactivity abandonment", async function () {
    const fixture = await deployFixture(
      [1_000n, 1_000n],
      { drawCardValue: 4, dealCardValue: 5 }
    );
    const { players, game, creator, token, gameAddress } = fixture;
    await prepareActiveTurn(fixture);

    for (const player of players) {
      await expect(
        game.connect(player).claimRefund(GAME_ID)
      ).to.be.revertedWithCustomError(game, "WrongPhase");
    }
    await expect(game.connect(creator).abandonGame(GAME_ID)).to.be.revertedWithCustomError(
      game,
      "DeadlineViolation"
    );

    await time.increase(1_801);
    await game.connect(creator).abandonGame(GAME_ID);
    for (const player of players) {
      await game.connect(player).claimRefund(GAME_ID);
    }
    await expectConfidentialBalanceZero(token, gameAddress);
  });

  it("abandons an inactive funded game after 30 minutes and refunds each transfer once", async function () {
    const fixture = await deployFixture();
    const { creator, alice, bob, game, token } = fixture;
    await game.connect(alice).joinGame(GAME_ID);
    await game.connect(bob).joinGame(GAME_ID);
    await expect(game.connect(creator).abandonGame(GAME_ID)).to.be.revertedWithCustomError(
      game,
      "DeadlineViolation"
    );

    await time.increase(1_801);
    await game.connect(creator).abandonGame(GAME_ID);
    expect((await game.getGameState(GAME_ID)).phase).to.equal(15n);
    for (const [seat, player] of [alice, bob].entries()) {
      await game.connect(player).claimRefund(GAME_ID);
      const balance = await token.confidentialBalanceOf(player.address);
      expect(
        await hre.fhevm.userDecryptEuint(
          FhevmType.euint64,
          balance,
          await token.getAddress(),
          player
        )
      ).to.equal(1_000n);
      await expect(game.connect(player).claimRefund(GAME_ID)).to.be.revertedWith(
        "refund unavailable"
      );
      expect(await game.getFundingStatus(GAME_ID, seat)).to.equal(4n);
    }
    await expectConfidentialBalanceZero(token, await game.getAddress());
  });
});

describe("CaboGame duration presets", function () {
  it("reverts for preset 3 and above with InvalidConfiguration", async function () {
    const { game } = await deployFixture();
    await expect(
      game.createGame({ maxPlayers: 2, stake: STAKE, preset: 3 })
    ).to.be.revertedWithCustomError(game, "InvalidConfiguration");
    await expect(
      game.createGame({ maxPlayers: 2, stake: STAKE, preset: 255 })
    ).to.be.revertedWithCustomError(game, "InvalidConfiguration");
  });

  it("applies preset 2 (Demo) durations [30, 90, 45, 30, 30, 90] across every stage", async function () {
    const fixture = await deployFixture([1_000n, 1_000n], {
      drawCardValue: 5,
      dealCardValue: 5,
      repeatFirstThreeDealCards: true,
    });
    const { game, players } = fixture;

    await game.createGame({ maxPlayers: 2, stake: STAKE, preset: 2 });
    const gameId = 2n;

    for (const player of players) {
      await game.connect(player).joinGame(gameId);
    }
    for (let seat = 0; seat < players.length; seat++) {
      await confirmFunding(game, seat, gameId);
    }
    await game.startGame(gameId);
    for (let seat = 0; seat < players.length; seat++) {
      await dealNextBatch(game, gameId);
    }

    // Index 0: INITIAL_PEEK = 30s
    await resolveStarter(game, players.length, gameId);
    let block = await ethers.provider.getBlock("latest");
    let state = await game.getGameState(gameId);
    expect(state.phase).to.equal(3n);
    expect(state.deadline - BigInt(block!.timestamp)).to.equal(30n);

    // Index 1: Action+Power = 90s
    for (const player of players) {
      await game.connect(player).markReady(gameId);
    }
    block = await ethers.provider.getBlock("latest");
    state = await game.getGameState(gameId);
    expect(state.phase).to.equal(4n);
    expect(state.deadline - BigInt(block!.timestamp)).to.equal(90n);

    // Index 2: NORMAL_SNAP = 45s
    const activeSeat = Number(state.activeSeat);
    const activePlayer = players[activeSeat];
    const otherSeat = (activeSeat + 1) % players.length;
    const otherPlayer = players[otherSeat];
    await drawCard(game, activePlayer, false, gameId);
    await game.connect(activePlayer).discardCard(gameId);
    const discardPending = await game.getPendingDisclosure(gameId);
    const discardProof = await publicDecrypt(discardPending.handle0);
    await game.resolveDisclosure(gameId, discardProof.abiEncodedClearValues, discardProof.decryptionProof);
    block = await ethers.provider.getBlock("latest");
    state = await game.getGameState(gameId);
    expect(state.phase).to.equal(8n);
    expect(state.deadline - BigInt(block!.timestamp)).to.equal(45n);

    // Index 4: AWAITING_SNAP_TRANSFER = 30s
    const targetHand = await game.getPlayerHand(gameId, activeSeat);
    await game.connect(otherPlayer).snap(gameId, activeSeat, 0, targetHand[0].instanceId, state.discardVersion);
    const snapPending = await game.getPendingDisclosure(gameId);
    const snapProof = await hre.fhevm.publicDecrypt([snapPending.handle0, snapPending.handle1]);
    await game.resolveDisclosure(gameId, snapProof.abiEncodedClearValues, snapProof.decryptionProof);
    block = await ethers.provider.getBlock("latest");
    state = await game.getGameState(gameId);
    expect(state.phase).to.equal(10n);
    expect(state.deadline - BigInt(block!.timestamp)).to.equal(30n);

    // Complete transfer and expire NORMAL_SNAP -> Index 3: CABO_DECISION = 30s
    const sourceHand = await game.getPlayerHand(gameId, otherSeat);
    await game.connect(otherPlayer).transferSnappedCard(gameId, 0, sourceHand[0].instanceId);
    await time.increase(46);
    await game.resolveTimeout(gameId);
    block = await ethers.provider.getBlock("latest");
    state = await game.getGameState(gameId);
    expect(state.phase).to.equal(11n);
    expect(state.deadline - BigInt(block!.timestamp)).to.equal(30n);

    // Call CABO, finish final turn, expire NORMAL_SNAP -> Index 5: FINAL_SNAP = 90s
    await game.connect(activePlayer).callCabo(gameId);
    await drawCard(game, otherPlayer, false, gameId);
    await game.connect(otherPlayer).discardCard(gameId);
    const finalDiscardPending = await game.getPendingDisclosure(gameId);
    const finalDiscardProof = await publicDecrypt(finalDiscardPending.handle0);
    await game.resolveDisclosure(gameId, finalDiscardProof.abiEncodedClearValues, finalDiscardProof.decryptionProof);
    await time.increase(46);
    await game.resolveTimeout(gameId);
    block = await ethers.provider.getBlock("latest");
    state = await game.getGameState(gameId);
    expect(state.phase).to.equal(12n);
    expect(state.deadline - BigInt(block!.timestamp)).to.equal(90n);
  });

  it("keeps presets 0 (Standard) and 1 (Relaxed) unchanged", async function () {
    const fixture = await deployFixture([1_000n, 1_000n], {
      drawCardValue: 5,
      dealCardValue: 5,
    });
    const { game, players } = fixture;

    for (const [preset, expected] of [
      [0, { peek: 15n, action: 40n, snap: 15n }],
      [1, { peek: 30n, action: 60n, snap: 25n }],
    ] as const) {
      await game.createGame({ maxPlayers: 2, stake: STAKE, preset });
      const gameId = (await game.nextGameId()) - 1n;
      for (const player of players) {
        await game.connect(player).joinGame(gameId);
      }
      for (let seat = 0; seat < players.length; seat++) {
        await confirmFunding(game, seat, gameId);
      }
      await game.startGame(gameId);
      for (let seat = 0; seat < players.length; seat++) {
        await dealNextBatch(game, gameId);
      }
      await resolveStarter(game, players.length, gameId);
      let block = await ethers.provider.getBlock("latest");
      let state = await game.getGameState(gameId);
      expect(state.deadline - BigInt(block!.timestamp)).to.equal(expected.peek);

      for (const player of players) {
        await game.connect(player).markReady(gameId);
      }
      block = await ethers.provider.getBlock("latest");
      state = await game.getGameState(gameId);
      expect(state.deadline - BigInt(block!.timestamp)).to.equal(expected.action);

      const activePlayer = players[Number(state.activeSeat)];
      await drawCard(game, activePlayer, false, gameId);
      await game.connect(activePlayer).discardCard(gameId);
      const pending = await game.getPendingDisclosure(gameId);
      const proof = await publicDecrypt(pending.handle0);
      await game.resolveDisclosure(gameId, proof.abiEncodedClearValues, proof.decryptionProof);
      block = await ethers.provider.getBlock("latest");
      state = await game.getGameState(gameId);
      expect(state.deadline - BigInt(block!.timestamp)).to.equal(expected.snap);
    }
  });
});
