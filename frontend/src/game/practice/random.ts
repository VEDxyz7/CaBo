import type { RandomInt } from "./types";

/** Rejection sampling avoids modulo bias. No Math.random fallback. */
export const secureRandomInt: RandomInt = limit => {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 0x100000000) throw new Error("Invalid random bound");
  const ceiling = Math.floor(0x100000000 / limit) * limit;
  const word = new Uint32Array(1);
  do { globalThis.crypto.getRandomValues(word); } while (word[0] >= ceiling);
  return word[0] % limit;
};
