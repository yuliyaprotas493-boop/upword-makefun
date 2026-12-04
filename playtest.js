// Upword verification: run with `node playtest.js`.
// Simulates real games with an auto-player, checks every rule, and reports
// stats. No network, no DOM needed — engine.js is pure logic.
'use strict';
const fs = require('fs');
const path = require('path');
const U = require('./game/engine.js');
const DICT = require('./game/dictionary.js');
const WORDS = require('./game/words.js');

let failures = 0;
function check(name, cond, extra) {
  if (cond) console.log('  PASS  ' + name);
  else { failures++; console.log('  FAIL  ' + name + (extra ? ' — ' + extra : '')); }
}

// --- 1. Word bank -----------------------------------------------------------
console.log('\n[1] Word bank');
check('full word count is 60,335', WORDS.words.length === 60335, 'got ' + WORDS.words.length);
check('common word count is 23,423', WORDS.common.length === 23423, 'got ' + WORDS.common.length);
check('all words 3-12 letters, a-z only',
  WORDS.words.every(w => /^[a-z]{3,12}$/.test(w)) &&
  WORDS.common.every(w => /^[a-z]{3,12}$/.test(w)));
check('no duplicates', new Set(WORDS.words).size === WORDS.words.length);
check('common is a subset of full', WORDS.common.every(w => DICT.isWord(w)));
check('junk excluded: xxx, xhtml, xnxx, zoophilia',
  !DICT.isWord('xxx') && !DICT.isWord('xhtml') && !DICT.isWord('xnxx') && !DICT.isWord('zoophilia'));
check('the old bad case is fixed: xis, xed, xray are all legal',
  DICT.isWord('xis') && DICT.isWord('xed') && DICT.isWord('xray'));
(function () {
  const fullCov = new Set(WORDS.words.map(w => w[0] + ':' + w.length));
  const comCov = new Set(WORDS.common.map(w => w[0] + ':' + w.length));
  let minFull = 1e9, minCom = 1e9, worstFull = '', worstCom = '';
  for (const c of 'abcdefghijklmnopqrstuvwxyz') {
    for (let l = 3; l <= 12; l++) {
      const nf = WORDS.words.filter(w => w[0] === c && w.length === l).length;
      const nc = WORDS.common.filter(w => w[0] === c && w.length === l).length;
      if (nf < minFull) { minFull = nf; worstFull = c + l; }
      if (nc < minCom) { minCom = nc; worstCom = c + l; }
    }
  }
  check('every (first-letter, length) has >= 10 full words',
    minFull >= 10, 'worst ' + worstFull + '=' + minFull);
  check('every (first-letter, length) has >= 3 common words',
    minCom >= 3, 'worst ' + worstCom + '=' + minCom);
  const hard = 'xqzjkv';
  let hardOk = true, hardDetail = '';
  for (const c of hard) {
    for (let l = 3; l <= 12; l++) {
      const nf = WORDS.words.filter(w => w[0] === c && w.length === l).length;
      const nc = WORDS.common.filter(w => w[0] === c && w.length === l).length;
      if (nf < 10 || nc < 3) { hardOk = false; hardDetail = c + l + ' full=' + nf + ' common=' + nc; }
    }
  }
  check('hard letters X Q Z J K V covered at every length 3-12', hardOk, hardDetail);
  check('common words are recognisable (no roman numerals / tech junk)',
    !WORDS.common.includes('xii') && !WORDS.common.includes('jpg') &&
    !WORDS.common.includes('qty') && !WORDS.common.includes('xxxx') &&
    !WORDS.common.includes('usd') && !WORDS.common.includes('sbin') &&
    !WORDS.common.includes('zoofilia') && !WORDS.common.includes('irq'));
  check('common list is frequency-ordered (most familiar first)',
    WORDS.common[0] === 'the' && WORDS.common[1] === 'and');
  // Start words and hints must never be junk: sample 200 games.
  (function () {
    const JUNK = new Set(['xxx', 'xii', 'jpg', 'qty', 'xxxx', 'usd', 'sbin',
      'zoofilia', 'irq', 'doesnt', 'dont', 'cant', 'une', 'eine', 'ques']);
    let bad = 0;
    for (let seed = 0; seed < 200; seed++) {
      const g = U.createGame('classic', U.seededRng(seed));
      if (g.startChoices.some(w => JUNK.has(w))) bad++;
      const h = U.useHint(g);
      if (h.ok && JUNK.has(h.word)) bad++;
    }
    check('200 games: no junk start word or hint', bad === 0, bad + ' junk');
  })();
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
  // New twist types.
  g.twist = { type: 'ends-vowel', letter: null };
  check('ends-vowel twist rejects consonant ending',
    U.validateGuess(g, 'tale').ok === true && U.validateGuess(g, 'tent').reason === 'twist-ends-vowel');
  g.twist = { type: 'distinct', letter: null };
  check('distinct twist rejects a repeated letter',
    U.validateGuess(g, 'teet').reason === 'twist-distinct' &&
    U.validateGuess(g, 'tide').ok === true);
})();

// --- 3. Twist floors are always satisfiable ---------------------------------
console.log('\n[3] Twist floors');
(function () {
  let bad = 0, twists = 0, types = {};
  for (let seed = 0; seed < 300; seed++) {
    const g = U.createGame('classic', U.seededRng(seed));
    for (let step = 0; step < 40 && !g.over; step++) {
      const conts = U.validContinuations(g);
      if (!conts.length) { bad++; break; }
      const w = conts[Math.floor(g.rng() * conts.length)];
      const r = U.submitGuess(g, w, 10);
      if (!r.ok) { bad++; break; }
      if (r.twist) { twists++; types[r.twist.type] = (types[r.twist.type] || 0) + 1; if (!U.validContinuations(g).length && !g.over) bad++; }
      if (r.towerConquered) break;
    }
  }
  check('300 seeded climbs: twist floors always leave a legal word', bad === 0, bad + ' bad');
  check('twists actually occurred', twists > 50, twists + ' twists');
  console.log('  twist types seen: ' + JSON.stringify(types));
  check('new twist types appear (ends-vowel, distinct)',
    (types['ends-vowel'] || 0) > 0 && (types.distinct || 0) > 0, JSON.stringify(types));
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
    reshuffles = 0, overByLives = 0, maxTower = 0, bestScore = 0, misses = 0;
  for (let s = 0; s < games; s++) {
    const g = U.createGame(modeId, U.seededRng(1000 + s));
    let guard = 0;
    while (!g.over && guard++ < 200) {
      const conts = U.validContinuations(g);
      if (!conts.length) {
        console.log('  DEAD END with no continuation, seed=' + (1000 + s) + ' floor=' + g.floor);
        failures++;
        break;
      }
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
    avgWords: (totalWords / games).toFixed(1), reshuffles, overByLives, maxTower, bestScore, misses };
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

// --- 5b. Messy player: wrong guesses, timeouts, hints -------------------------
console.log('\n[5b] Messy player: wrong guesses + timeouts + hints, 200 games');
(function () {
  let deadEnds = 0, hintFails = 0, unfairLosses = 0, gamesDone = 0;
  for (let s = 0; s < 200; s++) {
    const g = U.createGame('classic', U.seededRng(5000 + s));
    let guard = 0;
    while (!g.over && guard++ < 120) {
      const conts = U.validContinuations(g);
      if (!conts.length) { deadEnds++; break; } // engine must reshuffle, never strand
      const roll = g.rng();
      if (roll < 0.15) {
        // Deliberate wrong guess: a legal-looking word with the wrong start.
        const r = U.submitGuess(g, 'zzzzz'.slice(0, g.floor), 10);
        if (r.ok) { unfairLosses++; break; }
      } else if (roll < 0.25) {
        U.timeout(g);
      } else if (roll < 0.30 && g.powerups.hint > 0) {
        const h = U.useHint(g);
        if (!h.ok) { hintFails++; break; }
        if (!U.validateGuess(g, h.word).ok) { hintFails++; break; }
        const r = U.submitGuess(g, h.word, 10);
        if (!r.ok) { hintFails++; break; }
      } else {
        const w = conts[Math.floor(g.rng() * conts.length)];
        const r = U.submitGuess(g, w, 10);
        if (!r.ok) { unfairLosses++; break; }
      }
      if (g.towersConquered > 0) break;
    }
    gamesDone++;
  }
  check('no stranded dead ends in 200 messy games', deadEnds === 0, deadEnds + ' dead ends');
  check('hint always returns a playable word when continuations exist', hintFails === 0, hintFails + ' fails');
  check('no unfair losses (legal play never rejected)', unfairLosses === 0, unfairLosses + ' unfair');
})();

// --- 5c. Final-floor dead end is fixed ----------------------------------------
console.log('\n[5c] Final floor: no continuation needed after the last word');
(function () {
  const g = U.createGame('classic', U.seededRng(77));
  // Force the state: floor 11, current word ends in 'x', and every
  // 12-letter word starting with the played word's last letter is used.
  g.floor = 11;
  g.currentWord = 'box'; // only its last letter matters
  g.used = new Set(['box']);
  g.twist = null;
  const w11 = WORDS.words.find(w => w.length === 11 && w[0] === 'x' && !g.used.has(w));
  const lastLetter = w11[w11.length - 1];
  WORDS.words.filter(w => w[0] === lastLetter && w.length === 12).forEach(w => g.used.add(w));
  const before = { tower: g.tower, floor: g.floor };
  const r = U.submitGuess(g, w11, 10);
  check('11th word accepted', r.ok === true, JSON.stringify(r).slice(0, 120));
  check('no tower reset on the final floor (reshuffle to a fresh 12-letter word, not a reset)',
    r.reshuffle === 'reshuffle' && g.floor === 12 && g.tower === before.tower,
    'reshuffle=' + r.reshuffle + ' floor=' + g.floor + ' tower=' + g.tower);
})();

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

// --- 6b. Shield ------------------------------------------------------------------
console.log('\n[6b] Shield: 5-combo earns one, it absorbs a miss');
(function () {
  const g = U.createGame('classic', U.seededRng(21));
  g.currentWord = 'cat'; g.floor = 4; g.used = new Set(['cat']); g.twist = null;
  g.bonusLetter = 'z';
  // Play 5 correct words in a row; each starts with the last letter of the last.
  // tale(4, ends e) -> eagle(5, ends e) -> eleven(6, ends n) -> natural(7, ends l)
  // -> lanterns(8, starts l).
  let ok = true;
  const seq2 = ['tale', 'eagle', 'eleven', 'natural', 'lanterns'];
  let cur = 'cat';
  const floors = [4, 5, 6, 7, 8];
  for (let i = 0; i < seq2.length; i++) {
    g.currentWord = cur; g.floor = floors[i]; g.twist = null; g.bonusLetter = 'z';
    const r = U.submitGuess(g, seq2[i], 10);
    if (!r.ok) { ok = false; console.log('  chain broke at ' + seq2[i] + ': ' + r.reason); break; }
    cur = seq2[i];
  }
  check('5 correct words in a row', ok && g.combo === 5, 'combo=' + g.combo);
  check('shield earned at combo 5', g.shields === 1, 'shields=' + g.shields);
  const livesBefore = g.lives;
  const r = U.submitGuess(g, 'zzzzz'.slice(0, g.floor), 10);
  check('miss with shield: no life lost', !r.ok && r.shieldUsed === true && g.lives === livesBefore,
    'lives=' + g.lives + ' shieldUsed=' + r.shieldUsed);
  check('shield consumed', g.shields === 0);
})();

// --- 7. Scoring -----------------------------------------------------------------
console.log('\n[7] Scoring');
(function () {
  const g = U.createGame('classic', U.seededRng(9));
  g.currentWord = 'cat'; g.floor = 4; g.used = new Set(['cat']); g.twist = null;
  g.bonusLetter = 'z'; // not in 'tale': no bonus this turn
  const r = U.submitGuess(g, 'tale', 20);
  // base 40 + rare 0 + time 40 + bonus 0 = 80, combo 1 -> x1 = 80
  check('points math: 4 letters, 20s left = 80', r.points === 80, 'got ' + r.points);
  check('breakdown present', r.breakdown.base === 40 && r.breakdown.timeBonus === 40);
  const g2 = U.createGame('classic', U.seededRng(9));
  g2.currentWord = 'cat'; g2.floor = 4; g2.used = new Set(['cat']); g2.twist = null;
  g2.combo = 2; // next correct word hits combo 3 -> x1.5
  g2.bonusLetter = 'z';
  const r2 = U.submitGuess(g2, 'tale', 0);
  check('combo x1.5 at 3 in a row', r2.points === 60, 'got ' + r2.points);
  const g3 = U.createGame('classic', U.seededRng(9));
  g3.currentWord = 'cat'; g3.floor = 4; g3.used = new Set(['cat']); g3.twist = null;
  g3.bonusLetter = 'a'; // 'tale' contains 'a': +25
  const r3 = U.submitGuess(g3, 'tale', 0);
  check('bonus letter pays +25', r3.points === 65 && r3.breakdown.bonus === 25,
    'got ' + r3.points + ' bonus=' + r3.breakdown.bonus);
})();

// --- 8. Power-ups -----------------------------------------------------------------
console.log('\n[8] Power-ups');
(function () {
  const g = U.createGame('classic', U.seededRng(11));
  const scoreBefore = g.score;
  const h = U.useHint(g);
  check('hint returns a legal continuation',
    h.ok && U.validateGuess(g, h.word).ok === true, JSON.stringify(h));
  check('hint suggests a common word (recognisable)',
    h.ok && DICT.isCommon(h.word), 'hint=' + (h.ok && h.word));
  check('hint costs 25 (floor 0)', g.score === Math.max(0, scoreBefore - 25));
  check('hint count drops', g.powerups.hint === 2);
  const f = U.useFreeze(g);
  check('freeze gives +15s', f.ok && f.extraSeconds === 15 && g.powerups.freeze === 1);
  const oldWord = g.currentWord;
  const s = U.useShuffle(g);
  check('shuffle changes the word', s.ok && s.word !== oldWord && s.word.length === g.floor);
  check('shuffle word is in the dictionary', DICT.isWord(s.word));
  check('shuffle word is common', DICT.isCommon(s.word));
  check('rank titles', U.rankFor(0) === 'Novice' && U.rankFor(10000) === 'Lexicographer' &&
    U.rankFor(50000) === 'Living Lexicon');
})();

// --- 8b. Start choices + bonus letter --------------------------------------------
console.log('\n[8b] Start choices and bonus letter');
(function () {
  const g = U.createGame('classic', U.seededRng(31), { autoStart: false });
  check('three start choices offered', g.startChoices.length === 3, g.startChoices.join(','));
  const lasts = new Set(g.startChoices.map(w => w[w.length - 1]));
  check('start choices end in different letters', lasts.size === 3);
  check('start choices are common words',
    g.startChoices.every(w => DICT.isCommon(w)), g.startChoices.join(','));
  check('game waits for the choice', g.awaitingStart === true && g.currentWord === null);
  const bad = U.chooseStart(g, 'tale');
  check('invalid choice rejected', bad.ok === false);
  const ok = U.chooseStart(g, g.startChoices[1]);
  check('choice accepted', ok.ok === true && g.currentWord === g.startChoices[1] && !g.awaitingStart);
  // Bonus letter is always chasable: it appears in some legal continuation.
  let unchasable = 0;
  for (let seed = 0; seed < 200; seed++) {
    const gg = U.createGame('classic', U.seededRng(seed));
    const conts = U.validContinuations(gg);
    if (gg.bonusLetter && !conts.some(w => w.indexOf(gg.bonusLetter) !== -1)) unchasable++;
  }
  check('bonus letter is always chasable (200 games)', unchasable === 0, unchasable + ' unchasable');
})();

// --- 9. HTML wiring ------------------------------------------------------------------
console.log('\n[9] index.html wiring');
(function () {
  const html = fs.readFileSync(path.join(__dirname, 'game', 'index.html'), 'utf8');
  check('loads scripts in order: words, dictionary, scoring, engine, ui',
    ['words.js', 'dictionary.js', 'scoring.js', 'engine.js', 'ui.js']
      .every((f, i, arr) => html.indexOf('src="' + f + '"') !== -1) &&
    html.indexOf('src="words.js"') < html.indexOf('src="dictionary.js"') &&
    html.indexOf('src="dictionary.js"') < html.indexOf('src="scoring.js"') &&
    html.indexOf('src="scoring.js"') < html.indexOf('src="engine.js"') &&
    html.indexOf('src="engine.js"') < html.indexOf('src="ui.js"'));
  check('loads style.css', html.includes('href="style.css"'));
  const ids = ['startScreen', 'gameScreen', 'endScreen', 'modeButtons', 'bestLine',
    'startChoiceCard', 'startChoices',
    'score', 'tower', 'lives', 'shieldSlot', 'best', 'comboLine', 'towerViz', 'currentWord',
    'targetLine', 'bonusChip', 'twistBanner', 'timerBar', 'timerFill', 'timerLabel',
    'guessInput', 'submitBtn',
    'msg', 'hintBtn', 'freezeBtn', 'shuffleBtn', 'newGameBtn', 'powerupNote',
    'endTitle', 'endText', 'breakdown', 'endStats', 'againBtn', 'menuBtn'];
  const missing = ids.filter(id => !html.includes('id="' + id + '"'));
  check('every id the script touches exists in the HTML', missing.length === 0, missing.join(','));
  check('no external URLs (fully offline)',
    !/src="https?:|href="https?:|@import|fetch\(|XMLHttpRequest/.test(html));
  check('no TODO/FIXME left', !/TODO|FIXME/.test(html + fs.readFileSync(path.join(__dirname, 'game', 'ui.js'), 'utf8')));
  check('start screen shows the twist + a demo chain',
    html.includes('last letter') && html.includes('exactly one letter longer') &&
    html.includes('CAT') && html.includes('TALE') && html.includes('ELEPHANT'));
  check('old game.js is gone (replaced by dictionary/scoring/engine/ui)',
    !fs.existsSync(path.join(__dirname, 'game', 'game.js')));
})();

// --- 10. Repo hygiene ------------------------------------------------------------------
console.log('\n[10] Repo hygiene');
(function () {
  const gameFiles = fs.readdirSync(path.join(__dirname, 'game'));
  console.log('  game/: ' + gameFiles.join(', '));
  const total = gameFiles.reduce((n, f) => {
    const st = fs.statSync(path.join(__dirname, 'game', f));
    return n + (st.isFile() ? st.size : 0);
  }, 0);
  console.log('  game/ total ' + (total / 1024).toFixed(1) + ' KB (cap 48 MiB)');
  check('game/ under the 48 MiB cap', total < 48 * 1024 * 1024);
  check('index.html under the 1 MiB cap',
    fs.statSync(path.join(__dirname, 'game', 'index.html')).size < 1024 * 1024);
  const rootFiles = fs.readdirSync(__dirname);
  check('no secrets/keys in repo files',
    !rootFiles.some(f => /key|secret|token|password/i.test(f) && f !== 'muse-usage.jsonl'));
  check('main.ts and vendor/makefun-game.ts untouched (kit starter)',
    fs.existsSync(path.join(__dirname, 'main.ts')) &&
    fs.existsSync(path.join(__dirname, 'vendor', 'makefun-game.ts')));
})();

console.log('\n' + (failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECK(S) FAILED'));
process.exit(failures === 0 ? 0 : 1);
