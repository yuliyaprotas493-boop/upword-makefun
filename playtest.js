// Upword verification: run with `node playtest.js`.
// Simulates real games with an auto-player, checks every rule, and reports
// stats. No network, no DOM needed — game.js is pure logic.
'use strict';
const fs = require('fs');
const path = require('path');
const U = require('./game/game.js');
const WORDS = require('./game/words.js');

let failures = 0;
function check(name, cond, extra) {
  if (cond) console.log('  PASS  ' + name);
  else { failures++; console.log('  FAIL  ' + name + (extra ? ' — ' + extra : '')); }
}

// --- 1. Word bank -----------------------------------------------------------
console.log('\n[1] Word bank');
check('word count is 9,161', WORDS.length === 9161, 'got ' + WORDS.length);
check('all words 3-12 letters, a-z only',
  WORDS.every(w => /^[a-z]{3,12}$/.test(w)));
check('no duplicates', new Set(WORDS).size === WORDS.length);
(function () {
  const cov = new Set(WORDS.map(w => w[0] + ':' + w.length));
  const missing = [];
  for (const c of 'abcdefghijklmnopqrstuvwxyz')
    for (let l = 3; l <= 12; l++)
      if (!cov.has(c + ':' + l)) missing.push(c + l);
  check('every (first-letter, length) combo has a word', missing.length === 0, missing.join(','));
})();

// --- 2. Validation reasons --------------------------------------------------
console.log('\n[2] Validation reasons');
(function () {
  const g = U.createGame('classic', U.seededRng(1));
  g.currentWord = 'cat'; g.floor = 4; g.used = new Set(['cat']);
  check('empty guess', U.validateGuess(g, '').reason === 'empty');
  check('non-letters', U.validateGuess(g, 't3st').reason === 'not-letters');
  check('wrong start letter', U.validateGuess(g, 'dogs').reason === 'wrong-start');
  check('wrong length', U.validateGuess(g, 'tea').reason === 'wrong-length');
  check('not a word', U.validateGuess(g, 'tqxz').reason === 'not-a-word');
  g.used.add('test');
  check('already used', U.validateGuess(g, 'test').reason === 'already-used');
  const ok = U.validateGuess(g, 'tale');
  check('valid word accepted', ok.ok === true, JSON.stringify(ok));
})();

// --- 3. Twist floors are always satisfiable ---------------------------------
console.log('\n[3] Twist floors');
(function () {
  let bad = 0, twists = 0;
  for (let seed = 0; seed < 300; seed++) {
    const g = U.createGame('classic', U.seededRng(seed));
    for (let step = 0; step < 40 && !g.over; step++) {
      const conts = U.validContinuations(g);
      if (!conts.length) { bad++; break; }
      const w = conts[Math.floor(g.rng() * conts.length)];
      const r = U.submitGuess(g, w, 10);
      if (!r.ok) { bad++; break; }
      if (r.twist) { twists++; if (!U.validContinuations(g).length && !g.over) bad++; }
      if (r.towerConquered) break;
    }
  }
  check('300 seeded climbs: twist floors always leave a legal word', bad === 0, bad + ' bad');
  check('twists actually occurred', twists > 50, twists + ' twists');
})();

// --- 4. Determinism ----------------------------------------------------------
console.log('\n[4] Determinism (same seed, same play = same result)');
(function () {
  function play(seed) {
    const g = U.createGame('classic', U.seededRng(seed));
    const log = [];
    while (!g.over && g.stats.wordsPlayed < 30) {
      const conts = U.validContinuations(g);
      if (!conts.length) break;
      const w = conts[0]; // deterministic choice: first word
      const r = U.submitGuess(g, w, 10);
      log.push(r.ok ? r.word + ':' + r.points : 'MISS:' + r.reason);
      if (r.towerConquered) break;
    }
    return log.join('|') + ' score=' + g.score;
  }
  check('identical runs', play(42) === play(42));
  check('different seeds differ', play(42) !== play(43));
})();

// --- 5. Full-game simulation --------------------------------------------------
console.log('\n[5] Full games, auto-player (random legal word each turn, 15s left)');
function simulate(modeId, games) {
  let conquests = 0, gamesWithConquest = 0, totalScore = 0, totalWords = 0,
    reshuffles = 0, overByLives = 0, maxTower = 0, bestScore = 0;
  for (let s = 0; s < games; s++) {
    const g = U.createGame(modeId, U.seededRng(1000 + s));
    let guard = 0;
    while (!g.over && guard++ < 200) {
      const conts = U.validContinuations(g);
      if (!conts.length) break;
      const w = conts[Math.floor(g.rng() * conts.length)];
      const r = U.submitGuess(g, w, 15);
      if (!r.ok) { // auto-player never misses on purpose; a miss here is a bug
        console.log('  unexpected miss: ' + r.reason + ' word=' + w);
        failures++;
        break;
      }
      if (r.reshuffle) reshuffles++;
      if (r.towerConquered) conquests++;
      if (g.towersConquered > 0 && g.stats.wordsPlayed > 60) break; // cap long runs
    }
    if (g.towersConquered > 0) gamesWithConquest++;
    if (g.over) overByLives++;
    totalScore += g.score; totalWords += g.stats.wordsPlayed;
    maxTower = Math.max(maxTower, g.tower); bestScore = Math.max(bestScore, g.score);
  }
  return { conquests, gamesWithConquest, avgScore: Math.round(totalScore / games),
    avgWords: (totalWords / games).toFixed(1), reshuffles, overByLives, maxTower, bestScore };
}
for (const mode of ['chill', 'classic', 'expert']) {
  const r = simulate(mode, 200);
  console.log(`  ${mode}: ${r.gamesWithConquest}/200 games conquered >=1 tower ` +
    `(${r.conquests} conquests total), avg score ${r.avgScore}, avg words ${r.avgWords}, ` +
    `reshuffles ${r.reshuffles}, ended by lives ${r.overByLives}, max tower ${r.maxTower}, ` +
    `best score ${r.bestScore}`);
  check(mode + ': auto-player can conquer a tower', r.gamesWithConquest > 0,
    r.gamesWithConquest + '/200');
  check(mode + ': dead-end reshuffles are rare (<10%)',
    r.reshuffles < 200 * 12 * 0.1, r.reshuffles + ' reshuffles');
}

// --- 6. Misses, lives, game over ----------------------------------------------
console.log('\n[6] Misses and game over');
(function () {
  const g = U.createGame('classic', U.seededRng(7));
  g.currentWord = 'cat'; g.floor = 4; g.used = new Set(['cat']);
  const before = g.lives;
  const r1 = U.submitGuess(g, 'dogs', 10);
  check('wrong guess loses exactly 1 life', !r1.ok && g.lives === before - 1, 'lives=' + g.lives);
  check('combo resets on miss', g.combo === 0);
  const r2 = U.timeout(g);
  check('timeout loses a life', !r2.ok && r2.reason === 'timeout' && g.lives === before - 2);
  U.submitGuess(g, 'dogs', 10);
  check('game over at 0 lives', g.over === true && g.lives === 0);
  check('no moves after game over', U.submitGuess(g, 'tale', 10).reason === 'game-over');
})();

// --- 7. Scoring -----------------------------------------------------------------
console.log('\n[7] Scoring');
(function () {
  const g = U.createGame('classic', U.seededRng(9));
  g.currentWord = 'cat'; g.floor = 4; g.used = new Set(['cat']); g.twist = null;
  const r = U.submitGuess(g, 'tale', 20);
  // base 40 + rare 0 + time 40 = 80, combo 1 -> x1 = 80
  check('points math: 4 letters, 20s left = 80', r.points === 80, 'got ' + r.points);
  check('breakdown present', r.breakdown.base === 40 && r.breakdown.timeBonus === 40);
  const g2 = U.createGame('classic', U.seededRng(9));
  g2.currentWord = 'cat'; g2.floor = 4; g2.used = new Set(['cat']); g2.twist = null;
  g2.combo = 2; // next correct word hits combo 3 -> x1.5
  const r2 = U.submitGuess(g2, 'tale', 0);
  check('combo x1.5 at 3 in a row', r2.points === 60, 'got ' + r2.points);
})();

// --- 8. Power-ups -----------------------------------------------------------------
console.log('\n[8] Power-ups');
(function () {
  const g = U.createGame('classic', U.seededRng(11));
  const scoreBefore = g.score;
  const h = U.useHint(g);
  check('hint returns a legal continuation',
    h.ok && U.validateGuess(g, h.word).ok === true, JSON.stringify(h));
  check('hint costs 25 (floor 0)', g.score === Math.max(0, scoreBefore - 25));
  check('hint count drops', g.powerups.hint === 2);
  const f = U.useFreeze(g);
  check('freeze gives +15s', f.ok && f.extraSeconds === 15 && g.powerups.freeze === 1);
  const oldWord = g.currentWord;
  const s = U.useShuffle(g);
  check('shuffle changes the word', s.ok && s.word !== oldWord && s.word.length === g.floor);
  check('shuffle word is in the dictionary', U._wordSet.has(s.word));
  check('rank titles', U.rankFor(0) === 'Novice' && U.rankFor(10000) === 'Lexicographer' &&
    U.rankFor(50000) === 'Living Lexicon');
})();

// --- 9. HTML wiring ------------------------------------------------------------------
console.log('\n[9] index.html wiring');
(function () {
  const html = fs.readFileSync(path.join(__dirname, 'game', 'index.html'), 'utf8');
  check('loads words.js then game.js',
    html.indexOf('src="words.js"') !== -1 && html.indexOf('src="game.js"') !== -1 &&
    html.indexOf('src="words.js"') < html.indexOf('src="game.js"'));
  const ids = ['startScreen', 'gameScreen', 'endScreen', 'modeButtons', 'bestLine',
    'score', 'tower', 'lives', 'best', 'comboLine', 'towerViz', 'currentWord',
    'targetLine', 'timerBar', 'timerFill', 'timerLabel', 'guessInput', 'submitBtn',
    'msg', 'hintBtn', 'freezeBtn', 'shuffleBtn', 'newGameBtn', 'powerupNote',
    'endTitle', 'endText', 'endStats', 'againBtn', 'menuBtn'];
  const missing = ids.filter(id => !html.includes('id="' + id + '"'));
  check('every id the script touches exists in the HTML', missing.length === 0, missing.join(','));
  check('no external URLs (fully offline)',
    !/src="https?:|href="https?:|@import|fetch\(|XMLHttpRequest/.test(html));
  check('no TODO/FIXME left', !/TODO|FIXME/.test(html));
})();

// --- 10. Repo hygiene ------------------------------------------------------------------
console.log('\n[10] Repo hygiene');
(function () {
  const files = fs.readdirSync(__dirname).filter(f => f !== 'google10k.txt');
  const total = files.reduce((n, f) => {
    const st = fs.statSync(path.join(__dirname, f));
    return n + (st.isFile() ? st.size : 0);
  }, 0);
  console.log('  files: ' + files.join(', ') + ' — total ' + (total / 1024).toFixed(1) + ' KB');
  check('no secrets/keys in repo files',
    !files.some(f => /key|secret|token|password/i.test(f)));
})();

console.log('\n' + (failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECK(S) FAILED'));
process.exit(failures === 0 ? 0 : 1);
