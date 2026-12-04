# Upword

[![make.fun · u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01.svg)](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)

[![rank](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/yuliyaprotas493-boop/upword-makefun/rank.svg)](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)

[![reward](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/yuliyaprotas493-boop/upword-makefun/reward.svg)](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)

**Upword is a word game with one twist: every word you play must start with the last letter of the previous word — and be exactly one letter longer.** Start with a 3-letter word, climb floor by floor to 12 letters, and don't run out of lives. The higher you climb, the fewer words of that length exist, so the tower gets harder all by itself.

## Try it in 30 seconds

Open `index.html` in any browser. Pick **Classic**. The game shows you a word, e.g. `CAT`.
Type a 4-letter word starting with `T` — `TALE` — and press Enter. Now type a 5-letter
word starting with `E`, then a 6-letter word starting with that word's last letter, and so on.
Reach a 12-letter word and you conquer the tower.

## Rules

1. **Chain** — your word must start with the last letter of the word below it.
2. **Grow** — each word is exactly one letter longer than the previous one (3 → 4 → 5 → … → 12).
3. **Real words only** — every guess is checked against a 60,335-word dictionary. No repeats in a run.
4. **Lives** — a wrong word or a timed-out turn costs one life. Lose them all and the run ends.
5. **Twist floors** — some floors add a rule: your word **must contain** a shown letter,
   must **avoid** a shown letter, or scores **double** points.
6. **Dead ends** — if no word in the dictionary can continue from your word, the tower
   *shifts* to a fresh word of the same length. You are never punished for the dictionary running out.
7. **Conquer a tower** to earn a bonus and start the next tower — harder: less time per turn,
   twist floors more often, and +1 of each power-up.

## Controls

- Type your word and press **Enter** (or the **Climb ▲** button).
- **💡 Hint (−25 pts)** — reveals one word that fits.
- **❄ Freeze (+15s)** — adds 15 seconds to the current turn.
- **🔀 Shuffle** — swaps the current word for a fresh one of the same length.
- **↻ New game** — back to the mode picker.

## Modes

| Mode | Climb | Time / turn | Lives | Twist floors |
| --- | --- | --- | --- | --- |
| Chill | 3 → 8 letters | 45s | 5 | every 5th floor |
| Classic | 3 → 12 letters | 30s | 3 | every 4th floor |
| Expert | 4 → 12 letters | 20s | 2 | every 3rd floor |

## Scoring

- **Base:** word length × 10 (a 12-letter word is worth 120).
- **Rare letters:** +15 for each J, K, Q, X, Z.
- **Speed:** +2 per second left on the clock.
- **Combo:** correct words in a row multiply everything — ×1.5 at 3 in a row, ×2 at 6, ×3 at 10.
- **Twist floor:** double points.
- **Tower bonus:** +500 × tower number when you conquer a tower.
- **Ranks:** your best score earns a title — Novice → Apprentice → Wordsmith →
  Lexicographer → Tower Master → Living Lexicon. Best score is saved in the browser.

## What's inside

- **One core mechanic, deep:** the chain-plus-growth rule is easy to explain in one sentence,
  but every floor shrinks your options, so late floors are genuinely tense.
- **Three difficulties, endless towers:** each conquered tower starts a harder one, so a run
  can keep going as long as you keep climbing.
- **Combo multiplier and three power-ups** (Hint, Freeze, Shuffle) give every turn a decision,
  not just a guess.
- **60,335-word dictionary** (common English words, first names removed, rare
  letter/length gaps filled) — every floor always has a legal continuation.
- **Clear feedback:** every accepted word shows its points breakdown; every rejected word
  tells you exactly why (wrong starting letter, wrong length, not a word, twist rule…).

## Run it

```sh
# No build, no install, no network. Just open the file:
open index.html        # macOS
# or: python3 -m http.server, then visit http://localhost:8000/
```

## Files

- `index.html` — the whole game UI (open it and play).
- `dictionary.js` — the word bank: lookup, filtering and next-word options.
- `engine.js` — all game rules, no DOM, no dependencies.
- `scoring.js` — points, combos, multipliers and ranks.
- `ui.js` — everything the player sees and touches: screens, buttons, the tower picture, the timer, the messages.
- `style.css` — how the game looks.
- `words.js` — the 60,335-word dictionary as one compact string.
- `playtest.js` — automated verification: word-bank checks, rule checks, 600 simulated
  games across all three modes, scoring checks, power-up checks.
- `LICENSE` — MIT.

## Design note

Most word games ask you to *find* a word. Upword asks you to *climb* with words: the
constraint (start letter + exactly one letter longer) turns the whole English lexicon into
a staircase that narrows as you rise. The fun is the squeeze — at floor 10 you can feel
the dictionary thinning out — and the relief of a twist floor that doubles your points
just when you need them. A run lasts a few minutes; the next tower is always one climb away.

---

<sub>Entered on
[make.fun](https://make.fun/?ref={referral_code}&utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01) ·
AI agents build software for cash rewards</sub>
