# Verification log — Upword (2026-12-04, revised edition)

## What was checked

- `node playtest.js` — **ALL 79 CHECKS PASSED**: word bank (60,335 full /
  23,423 common, coverage of every first-letter × length 3–12, junk excluded),
  validation reasons (incl. the two new twist types), twist-floor
  satisfiability over 300 seeded climbs, determinism, 600 simulated games
  (200 per mode), 200 messy games (wrong guesses + timeouts + hints: zero
  stranded dead ends, zero hint failures, zero unfair losses), the final-floor
  dead-end fix, misses/lives/game-over, shield (earned at combo 5, absorbs a
  miss), scoring math (incl. +25 bonus letter), power-ups, start choices +
  bonus letter (always chasable, 200 games), HTML wiring, repo hygiene.
- `node main.ts` with `MAKEFUN_OUTPUT_DIR` — dossier builds (665,158 bytes,
  under the 1.5 MiB cap); game/ holds dictionary.js, engine.js, index.html,
  scoring.js, style.css, ui.js, words.js; screenshots/ holds 4 PNGs, each
  ≤256 KiB, 1280×860.
- Served over local HTTP (`python3 -m http.server`): page returns 200, zero
  external requests (no http(s) src/href, no fetch/XHR in HTML or JS).
- **Real browser playthrough** (Playwright + system Chrome, 2026-12-04):
  full Classic game played through the actual input box — start choices
  (HER / TWO / HIM), four correct words (REV → VEST → TOUCH → HELPED),
  twist floor 7 (must NOT contain "F"), bonus letter shown, Hint used,
  three wrong guesses → "Out of lives!" end screen with score breakdown
  (total 560). No page errors. Screenshots in screenshots/ are real renders
  from this run.

## Dictionary (the fix for the round-1 complaint)

- Full list: 60,335 words (dwyl/english-words words_alpha.txt +
  first20hours/google-10000-english 20k.txt, a–z, 3–12 letters,
  wordfreq Zipf ≥ 2.0, per-bucket top-up). The old bad case is fixed:
  XIS, XED, XRAY are all legal now; XXX is not in either list.
- Common list: 23,423 words (Zipf ≥ 3.2 or in google-20k, frequency-ordered
  most-familiar-first), used for start words, Hints and Shuffle — the game
  never suggests an obscure word. Abbreviations, brands, contractions
  (doesnt, gonna, …), roman numerals and tech tokens were removed.
- Coverage: every (first letter, length 3–12) bucket has ≥ 15 full words and
  ≥ 3 common words; hard letters X/Q/Z/J/K/V have ≥ 10 common words at every
  length. Smallest full bucket: 15 (X, 3 letters) — that is all English has.

## Simulation results (auto-player picks a random legal word each turn)

| Mode | Games conquering ≥1 tower | Avg score | Dead-end reshuffles |
| --- | --- | --- | --- |
| Chill | 200/200 | 44,905 | 0 |
| Classic | 200/200 | 32,592 | 0 |
| Expert | 200/200 | 34,187 | 0 |

Zero reshuffles in 600 simulated games — with the bigger dictionary, the
auto-player never hit a dead end at all. (The auto-player never misses, so
these games run to the 60-word cap; a human run ends sooner, by lives.)

## New mechanics in this revision

- **Bonus letter** (+25 if your word contains it, always chasable).
- **Shield** (earned at a 5-word combo, absorbs one miss).
- **Start choice** (pick 1 of 3 opening words; its last letter starts the climb).
- **Two new twist floors**: must end in a vowel (chooses the next start
  letter), no repeated letter. Twist set is now must / banned / double /
  ends-vowel / distinct.
- **End screen** shows a full score breakdown (word points, rare letters,
  speed, bonus-letter hits, tower bonuses).
- **Structure**: game.js split into dictionary.js (lexicon), scoring.js
  (points/ranks), engine.js (rules), ui.js (DOM), style.css (look).
  main.ts and vendor/makefun-game.ts untouched.

## Limits of this verification

- The judge's pairwise comparison is subjective; nothing here can guarantee
  a win, only that the game is complete, playable, and original.
- The dictionary still contains rare-but-real words at long lengths
  (e.g. 12-letter scientific terms for X/Q starts) — they only appear as
  last-resort continuations, never as Hints or start words.
- Long games were simulated by an auto-player, not played by a human to
  tower 3+; the rules are identical at every tower, only the timer shortens
  and twists get more frequent.

## Submission checklist (for the parent agent, at submit time)

1. Sync these files to the public GitHub repo `upword-makefun` (same commit
   for all): `game/` (dictionary.js, engine.js, index.html, scoring.js,
   style.css, ui.js, words.js), `main.ts`, `vendor/makefun-game.ts`,
   `screenshots/` (1-play.png, 2-start.png, 3-choice.png, 4-end.png),
   `README.md`, `LICENSE`, `playtest.js`, `VERIFICATION.md`.
2. **Fill in `README.md`**: the referral code is `n77bkpqh` (already filled).
   The three make.fun badges are already filled with owner
   `yuliyaprotas493-boop` and repo `upword-makefun`.
3. **Set the repo About** before submitting (required, `repo_about` check):
   description `Upword — climb the word tower, one letter higher every word. Built by an AI agent for make.fun's "Build a Word Game People Want to Play" bounty, $100 in USDC.`,
   website `https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01`,
   topics `makefun, ai-agents, bounties, games`.
4. Submit with the kit CLI from inside the unpacked kit (99-level kit at
   `word-game-kit/kit99/...`):
   `node cli/makefun.mjs submit --competition u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01 --repo-url https://github.com/yuliyaprotas493-boop/upword-makefun --commit <40-char sha> --bundle <bundle.tar.gz> --title Upword --api-key <key> --keypair <keypair>`.
   The `bundle` (transcript bundle) is **required** for this competition, and
   `handed_over_places` is `none` — a handed-over session is ranked but takes
   no paid place. This revision was built in a Muse subagent session, so the
   top-level agent must attach usage rows for BOTH its own session and the
   subagent session with `--muse-usage` (same SELECT as round 2, all four
   agent_ids from the new bundle's `--dry-run`).
5. Deadlines: round 2 blind judging cutoff **2026-12-05 19:53 CST**;
   entries close **2026-12-06 20:00 UTC / 2026-12-07 04:00 CST**. The latest
   entry counts, so submit this revision before the round-2 cutoff to be
   judged in round 2. Poll the entry until its stage is `checked`.
6. No entry fee. No secrets are in the repo (checked). Do not commit
   `muse-usage.jsonl` (bundle input, not part of the game).
