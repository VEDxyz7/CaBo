# Playable CABO practice

This complete local TypeScript engine is separate from the Solidity/FHE authority for live games. No contract, wallet, RPC, token, wager, stake or payout is involved in practice.

## Play

```sh
cd frontend
npm run dev -- --hostname 127.0.0.1
```

Open **http://127.0.0.1:3000/play**. Choose one, two or three bots, Easy/Medium/Hard, and casual/standard clocks. Press Start game. Remember your bottom two cards and press Ready. All opponents act automatically. Each match has fresh random identities and a random starter. At results, choose Rematch for a fresh deal or Choose another table. Restart and Exit during a match require confirmation.

The landing page and primary navigation lead to practice. `/preview` is a separate developer storyboard; `/lobby` opens live multiplayer for connected Sepolia wallets and a prepared preview otherwise. Neither is required to play.

## Rules implemented

- Independent uniform sampling from all 52 identities for every deal, draw and penalty; unlimited identity duplicates, unique occurrence IDs. Web Crypto rejection sampling avoids modulo bias. There is no finite deck, recycling or hand cap.
- Four stable starting slots in a 2×2 grid, initial bottom-two private peek, random starter and cyclic turns.
- Private draw, discard or replacement of an occupied own slot. Only directly discarded draws trigger optional powers: 7/8 own peek, 9/10 opponent peek, Jack blind swap between different players, Queen peek a fixed pair and optionally swap it.
- Rank-only sequential snaps. Every accepted throw replaces the public discard and advances its version. Stale/changed/empty targets reject without mutation or penalties. Incorrect own/opponent snaps receive two unseen cards. A wrong opponent throw leaves its hole empty and transfers nothing.
- Correct opponent snaps reserve their empty destination; the nonempty snapper chooses an occupied own source afterward. Other snaps are blocked. Transfer grants no new view, leaves a source hole and resumes the saved normal/final snap budget. A standard-clock timeout chooses uniformly among occupied own sources.
- Penalties fill holes before appending. Existing occupied slot identities and positions stay fixed. Expanded hands scroll inside their own bounded two-column zone.
- CABO only at the active player's post-snap decision. Caller has no more turns but may snap. Each other player has exactly one final turn, then a separate final snap window, progressive final reveal and signed scoring. Red Kings are −2; empty hands are zero. Competition ranks use 1,1,3,4 and all lowest-score players win.

## Practice-only conventions

These choices apply only to local practice; see [deployed game rules](../backend/GAME_RULES.md) for the contract lifecycle:

- Multiple penalty holes fill in ascending slot order.
- A no-draw timeout skips directly to the next turn, or final snaps if it was the last final turn. An undecided draw auto-discards without using its power; unused powers expire. CABO-decision timeout continues without automatically calling CABO. Final turns retain the continue-only decision stage.
- **Standard:** initial 15s; shared draw/action/power 40s; normal snaps 15s; CABO/continue 5s; additional transfer 10s; final snaps 60s. Absolute wall-clock deadlines survive browser timer throttling and dialogs. Local timeouts resolve automatically on the next browser tick; future on-chain timeouts require transactions.
- **Casual:** human initial peek, action/power, CABO decision and transfer selection have no deadline. Bots retain bounded action deadlines. Snap windows retain their standard budgets and can be finished early after bots consider the current discard and at least 1.5 seconds elapse. Transfers still pause and resume the saved snap budget. This is an explicit learning mode, not an alternative approved on-chain clock configuration.
- Local comparisons and peeks are synchronous, so there is no cryptographic pending/decryption/recovery state to fake. Final cards reveal in local animation batches before results commit once. This does not implement or repair blockchain proof recovery.

## Bot knowledge and difficulty

`observeBot` returns a per-bot observation: public occupied slot/instance metadata, its remembered card values, public discard, its current draw and authorized power context. `chooseBotAction` accepts only this observation, never engine state or another player's memory. Card identity changes at unobserved locations cannot affect the bot observation or decision. Known instance movements remain trackable; swapping or transferring an unknown card grants no new knowledge.

- **Easy:** retains up to three recent memories for four turns, simpler risk assessment and more mistakes.
- **Medium:** up to ten memories for fourteen turns, stronger replacements/peeks and fewer mistakes.
- **Hard:** retains all authorized memories, accounts for uncertainty and exchange value, and rarely errs.

Bots estimate unknown identities using the distribution's expected score, prefer improvements, inspect unknown targets, swap away high estimates, snap remembered matches, offload high estimates on transfers and call CABO based on score/uncertainty. Their willingness to take a calculated CABO risk increases during a long match; the engine never forces a call or imposes a turn cap. Bot pacing is approximately 650–1350ms per decision. Each bot considers each discard version once and strategically limits itself to two snap attempts per window; human snaps remain unrestricted by this AI policy.

## Implementation boundary

```text
src/game/practice/
  types.ts          Local authority and knowledge-only observation types
  random.ts         Uniform Web Crypto integer sampling
  engine.ts         Validated actions, slots, powers, snaps, deadlines, scoring
  bots.ts           Viewer projection and knowledge-limited AI policies
  driver.ts         Bot scheduling/attempt bookkeeping
  projection.ts     Human-safe shared GameView and eligible-target hints
  use-practice.ts   Browser session, automatic bots and wall-clock resolution
  sound.ts          Optional user-enabled Web Audio cues
src/components/game/practice-client.tsx
src/app/play/page.tsx
```

Shared `PlayingCard`, `GameTable`, `Results`, icons and dialogs serve both practice and developer preview. `src/lib/web3/` has no practice-engine import and cannot consume local outcomes. Live transport reads contract state and cannot consume local results. See the [live setup and limitations](README.md).

## Verification and limits

Automated tests exercise every power, all four snap outcomes, both snap-window transfers, stale/duplicate/unauthorized actions, stable holes/expansion, penalty visibility, every timed branch, one-turn-per-opponent CABO progression, reveal finalization, negative/tied scoring and bot observation isolation. Full human-interface matches run against 1, 2 and 3 automatic bots using the actual controller and engine. An additional 180 seeded bot-only matches span all three player counts and difficulties, checking unique instance placement and card conservation after every transition. Test seeds are injected only in tests; browser matches use Web Crypto.

Practice data is ephemeral and browser-local. Refresh/navigation closes the match. There is no multiplayer, save/resume or cheat resistance: a user inspecting JavaScript can discover local authority state. Once loaded, gameplay does not require a network service, but the site is not packaged as an installable offline PWA. Sound is off by default and adjustable after a user gesture. Very large hands need scrolling within their hand zone; history/results may require page scrolling. Bot strength has not been calibrated against human players.

Current verification is recorded in the [project README](../README.md#tests-and-production-build). Full-match interface tests use jsdom and virtual time; they do not replace native-browser or live-FHE acceptance.
