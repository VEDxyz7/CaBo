import type { CardIdentity, Suit } from "@/game/types";
import { cardFaceArt } from "@/lib/card-art";

export const CARD_RANKS = [
  "A",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "J",
  "Q",
  "K",
] as const;

export const CARD_SUITS: readonly Suit[] = [
  "spades",
  "clubs",
  "hearts",
  "diamonds",
] as const;

export function assertValidCardId(id: number): number {
  if (!Number.isInteger(id) || id < 0 || id > 51) {
    throw new RangeError(`Card id must be an integer from 0 to 51; received ${String(id)}`);
  }
  return id;
}

export function cardFromId(id: number): CardIdentity {
  const validId = assertValidCardId(id);
  const rank = CARD_RANKS[validId % 13];
  const suit = CARD_SUITS[Math.floor(validId / 13)];
  return { rank, suit };
}

export function scoreFromId(id: number): number {
  const validId = assertValidCardId(id);
  const rankIndex = validId % 13;
  const suitIndex = Math.floor(validId / 13);
  if (rankIndex === 0) return 1;
  if (rankIndex >= 1 && rankIndex <= 9) return rankIndex + 1;
  if (rankIndex === 10) return 11;
  if (rankIndex === 11) return 12;
  // King: Spades (12) and Clubs (25) score 13; Hearts (38) and Diamonds (51) score -2.
  return suitIndex === 2 || suitIndex === 3 ? -2 : 13;
}

export function cardArtPathFromId(id: number, bodyOnly = false): string {
  return cardFaceArt(cardFromId(id), bodyOnly);
}
