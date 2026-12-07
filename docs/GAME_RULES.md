# CABO game rules

Status: documentation specification; no game implementation exists. This document is the canonical gameplay reference. [DECISIONS.md](DECISIONS.md) distinguishes agreed revisions, proposals and unresolved details. An open detail must not be silently resolved in code.

## 1. Objective and setup — established rules

Finish with the lowest total value of cards remaining in your hand. An empty hand scores zero. Negative totals are valid.

- At least two players are required. There is no fixed maximum player count at the rules level; the recommended initial MVP supports two to four. Practical contract limits are open (O07).
- Each player receives four face-down cards in a 2×2 grid. Each privately peeks at their bottom two cards only; they then turn face down again. The exact initial-peek timing and first-turn transition are open (O12).
- Choose the starting player randomly. Subsequent turns follow a fixed cyclic seat order, subject to the CABO caller receiving no more turns.
- The discard pile is initially empty. No snap is permitted without a valid discard target.
- There is no fixed maximum hand size at the rules level. Penalties can expand hands beyond four cards.

The visual arrangement may label the original slots top-left, top-right, bottom-left and bottom-right. These labels do not authorize peeking at the top row.

## 2. Infinite deck and stable slots — agreed MVP model

Every opening, drawn and penalty card is independently sampled from the 52 rank-and-suit identities, uniformly in the intended distribution. Duplicate identities are allowed without limit. There is no finite shoe, depletion or deck-recycling mechanic.

Each card occurrence needs a distinct instance identity even if rank and suit match another card. Slots remain empty after removal unless a rule explicitly fills them; never automatically compact or reorder a hand. A replacement fills the chosen occupied slot. A correct opponent snap fills the opponent's just-vacated slot. Penalty cards expand the hand as needed; their exact slot-allocation policy must preserve existing slots and be documented before implementation.

Only the top discard is displayed as the current snap target. Older discards need not be shown as targets; public blockchain history cannot be made secret again. The uniform encrypted generation algorithm and retry-exhaustion behavior are open (O08). No biased fallback is authorized.

## 3. Card values

| Card | Value |
| --- | ---: |
| Ace | 1 |
| 2–10 | Face value |
| Jack | 11 |
| Queen | 12 |
| Black King: Spades or Clubs | 13 |
| Red King: Hearts or Diamonds | -2 |

Suit affects King scoring, but never snap rank matching.

## 4. Normal turn

The active player draws one random card and privately views it. They then choose one action:

| Action | Result | Power eligibility |
| --- | --- | --- |
| Discard drawn card | Drawn card becomes the public top discard | May use its power or skip it |
| Replace an occupied own slot | Drawn card enters that slot; displaced card becomes public top discard | Displaced card has no power activation |

A player with an empty hand can only discard the drawn card. Replacement cannot target an empty slot. After the action and optional power are complete, a normal snap window opens. A public discard must be verified before becoming an authoritative snap target; the implementation must represent pending decryption explicitly.

## 5. Optional powers

Powers activate **only** when a drawn card is directly discarded. All powers may be skipped. Replaced cards, snapped cards and penalty cards do not trigger powers merely by those operations.

| Directly discarded drawn card | Optional power | Restrictions |
| --- | --- | --- |
| 7 or 8 | Privately peek at one own card | Target is an occupied own slot |
| 9 or 10 | Privately peek at one opponent card | Target belongs to another player and is occupied |
| Jack | Blind-swap two cards | Two different players; either may be active player; neither card is newly revealed |
| Queen | Privately peek at two cards, then optionally swap those cards | Two different players; either may be active player; swap uses the peeked pair |
| Ace–6 and Kings | None | Continue to snap stage |

Peek results are private to the authorized viewer. A Queen swap is optional after viewing both cards. If no valid target set is available, the power can be skipped; exact contract parameters and pending-decryption transitions remain provisional.

## 6. Ownership and permission — agreed clarification

Ownership means which hand contains a card and whose final score includes it. It does not imply permission to view that card.

- Swaps exchange ownership and slot references. Do not automatically give either new owner decryption permission.
- The same restriction applies when a snap transfers a card to another hand.
- Prior decryption permissions may persist, and prior human knowledge cannot be forcibly erased.
- No player may decrypt their entire hand merely because they own it.
- Initial access is only to the bottom two cards; later access requires a rule-authorized draw or peek.

A player may therefore know a card now in another player's hand while being unable to view a card they currently own. See [SECURITY.md](SECURITY.md) for permission and tracking risks.

## 7. Snapping

After the active player's action and optional power, a snap window opens. Any eligible player, including a CABO caller, may attempt to discard a selected card matching the **current verified top discard's rank**. Suit does not matter. No target means no snapping.

| Attempt | Thrown card and opponent effect | Snapper effect |
| --- | --- | --- |
| Correct, own card | Remove selected own card; it becomes top discard | Previous slot stays empty |
| Correct, opponent card | Remove selected opponent card; it becomes top discard; fill that vacated slot with one card from snapper's hand | Transferred card stays face down; snapper's vacated slot stays empty; no automatic recipient viewing permission |
| Wrong, own card | Remove thrown own card; it remains face up as top discard | Receive two unseen random penalty cards |
| Wrong, opponent card | Opponent loses thrown card; it becomes top discard; opponent slot stays empty | Receive two unseen random penalty cards; transfer no replacement |

An empty-hand player cannot attempt an opponent-card snap because they have no exchange card available. Selection of the exchange card and whether it must be selected before validation are unresolved (O01–O02). Eligibility and stale-action handling are also subject to O05; these open details do not change the four outcomes above.

Additional rules:

- Every accepted thrown card becomes the new top discard, even on a wrong snap. A rejected invalid or stale transaction is not an accepted throw.
- Multiple consecutive snaps are permitted in the same window. Each uses the new current target; no rule grants extra clock time for a snap.
- Snapped cards do not activate powers.
- Penalties are independent random cards, not automatically revealed to the recipient.
- The proposed MVP processes snaps sequentially with no multiple unresolved snap actions at once (P01). This is an implementation proposal, not a finalized concurrency policy. Ordering, pending comparisons and expiry behavior remain open (O04–O05).
- Intentional wrong opponent snaps can remove an opponent's valuable negative card at the cost of penalties. Potential abuse requires review (O09); do not silently alter the rule.

## 8. Calling CABO and finishing

- A player may call CABO only on their own turn after completing their turn actions, and only once per game. Its exact placement relative to the normal snap window is open (O03).
- The caller receives no further turns but may still snap.
- Every other player receives exactly one final turn in the fixed cyclic order. Normal draws, actions, powers and snaps remain available.
- After the last final turn, a **separate final snap window** opens, normally lasting 60 seconds. It is separate from the normal snap stage of that last turn.
- When the final window closes, publicly reveal all remaining cards. Verify reveal proofs, calculate signed totals, and rank players from lowest to highest score.
- Calling CABO does not automatically win. Shared rankings for ties are proposed; the exact ranking convention is open (O06).

No automatic win solely for an empty hand is specified. An empty hand scores zero at final scoring.

## 9. Timers and AFK handling — agreed approach

| Clock | Duration / scope |
| --- | --- |
| Standard turn | 60 seconds total for action, optional power and normal snap window |
| Demo turn | Configurable to 20 seconds |
| Separate final snap window | Normally 60 seconds |

Do not interpret these as 60 seconds per normal-turn phase. Exact allocation of the shared clock, early closing and the interaction with asynchronous requests are open (O04, O10). The rule does not specify a 20-second final window.

When an applicable deadline expires:

- No draw: skip the player's turn.
- Draw made but no decision: automatically discard the drawn card.
- Skip unused powers when appropriate and close expired snap windows.
- Do not automatically forfeit an AFK player.

These are required outcomes, but the precise handling of pending decryptions is undecided. An automatic discard still needs verified publication before it can serve as a target. On-chain time passage does not execute code: someone must submit a transaction to advance the game. No automatic keeper service is assumed.

## 10. Gameplay examples

### Direct discard versus replacement

A player draws a 7 and discards it directly. They may privately peek at one occupied own slot, or skip. If they instead replace an occupied slot with that 7 and displace a Queen, the Queen becomes public but no Queen power activates.

### Snap chain and penalties

The verified target is 8♣. Bea correctly snaps her 8♥: its slot becomes empty and 8♥ becomes the target. Arun then wrongly snaps his own 3♠: the 3 is removed, becomes the new target, and Arun receives two unseen random penalty cards. A subsequent valid snap must match rank 3, not rank 8. No snapped 8 gives a peek power.

### Opponent-card snap

The target is a Jack. Arun correctly snaps Bea's Jack and transfers one of his own cards into Bea's vacated slot; Arun's source slot becomes empty. Bea is not automatically allowed to decrypt the transferred card. The choice and timing of that source card await O01–O02. On an incorrect opponent snap, Bea's thrown card would still be removed but the slot would stay empty, Arun would get two unseen penalties, and no transfer would occur.

### Blind swap and remembered information

Bea previously peeked at her bottom-left card. Arun later uses a Jack to swap that card with an unseen card in another player's hand. Bea may remember or retain authorized access to the old card, but receives no new access to the incoming card merely through ownership.

### CABO, signed scores and ties

With seat order Arun → Bea → Chen, Bea calls CABO at the permitted point in her turn. Chen and Arun each get one final turn; Bea gets none and may still snap. After those turns and the separate final snap window, Bea's red King and Ace total -1, Chen's empty hand totals 0, and Arun's 2 and 3 total 5. Bea ranks ahead of Chen, then Arun. If totals tie, the display and numeric ranks await O06.

## 11. Scope and unresolved details

The MVP is free-to-play. No fees, stakes, escrow, funding verification, player prize pool, deposits or refunds exist. Sepolia ETH is used for gas; cUSDT is not part of core gameplay. A future isolated mock-token demo requires a decision and must be independent of outcomes.

All fourteen requested open questions, including operational limits, initial timing, randomness, final design and signatures/events, are recorded in [DECISIONS.md](DECISIONS.md). The examples above illustrate established rules and do not resolve those questions.
