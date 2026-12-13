import { describe, expect, it } from "vitest";
import { cardArtPathFromId, cardFromId, scoreFromId } from "@/game/cards";

describe("on-chain card ID mapping and scoring", () => {
  it("maps card ids 0-51 to rank = id % 13 and suit = floor(id / 13)", () => {
    expect(cardFromId(0)).toEqual({ rank: "A", suit: "spades" });
    expect(cardFromId(12)).toEqual({ rank: "K", suit: "spades" });
    expect(cardFromId(13)).toEqual({ rank: "A", suit: "clubs" });
    expect(cardFromId(25)).toEqual({ rank: "K", suit: "clubs" });
    expect(cardFromId(26)).toEqual({ rank: "A", suit: "hearts" });
    expect(cardFromId(38)).toEqual({ rank: "K", suit: "hearts" });
    expect(cardFromId(39)).toEqual({ rank: "A", suit: "diamonds" });
    expect(cardFromId(51)).toEqual({ rank: "K", suit: "diamonds" });
    expect(cardFromId(22)).toEqual({ rank: "10", suit: "clubs" });
    expect(cardFromId(36)).toEqual({ rank: "J", suit: "hearts" });
    expect(cardFromId(50)).toEqual({ rank: "Q", suit: "diamonds" });
  });

  it("scores Ace=1, 2..10=face, J=11, Q=12, black Kings=13, red Kings=-2", () => {
    expect(scoreFromId(0)).toBe(1);
    expect(scoreFromId(1)).toBe(2);
    expect(scoreFromId(9)).toBe(10);
    expect(scoreFromId(10)).toBe(11);
    expect(scoreFromId(11)).toBe(12);
    expect(scoreFromId(12)).toBe(13);
    expect(scoreFromId(25)).toBe(13);
    expect(scoreFromId(38)).toBe(-2);
    expect(scoreFromId(51)).toBe(-2);
  });

  it("maps directly to card-art.ts SVG paths and rejects out-of-range ids", () => {
    expect(cardArtPathFromId(0)).toBe("/cinematic/cards/faces-v3/A-spades.svg");
    expect(cardArtPathFromId(38)).toBe("/cinematic/cards/faces-v3/K-hearts.svg");
    expect(cardArtPathFromId(51, true)).toBe("/cinematic/cards/faces-v3/K-diamonds-body.svg");
    expect(() => cardFromId(-1)).toThrow();
    expect(() => cardFromId(52)).toThrow();
    expect(() => scoreFromId(255)).toThrow();
  });
});
