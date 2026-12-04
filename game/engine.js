// ============================================================================
// Upword — engine.js
// One job: the rules of a run — create it, play a turn, twist the floors,
// hand out power-ups, end it. No DOM here; the UI lives in ui.js.
// Depends on dictionary.js (what words exist) and scoring.js (what they pay).
//
// THE TWIST IN ONE SENTENCE:
//   Every word you play must start with the last letter of the previous word
//   AND be exactly one letter longer — climb from 3 letters to 12 before
//   your lives run out.
//
// Decisions inside the core loop, not extra modes:
//   * BONUS LETTER: each turn names a letter; use it in your word for +25.
//     Chase it with a harder word, or play safe and skip it.
//   * SHIELD: reach a 5-word combo and you earn a shield that absorbs one
//     miss. A long streak is worth protecting, not just points.
//   * START CHOICE: pick your opening word from three — its last letter is
//     the letter your whole climb starts from.
//   * TWIST FLOORS: must-contain, must-avoid, double points, must-end-in-a-
//     vowel (which chooses your next start letter), all-different-letters.
// ============================================================================

(function (root) {
  'use strict';

  function loadDeps() {
    if (typeof root !== 'undefined' && root.Upword && root.Upword.dict) {
      return { dict: root.Upword.dict, scoring: root.Upword.scoring };
    }
    try {
      // eslint-disable-next-line no-undef
      return { dict: require('./dictionary.js'), scoring: require('./scoring.js') };
    } catch (e) {
      throw new Error('Upword engine needs dictionary.js and scoring.js loaded first');
    }
  }
  var deps = loadDeps();
  var dict = deps.dict;
  var scoring = deps.scoring;

  // -- Modes -----------------------------------------------------------------
  var MODES = {
    chill: {
      id: 'chill', name: 'Chill', startLength: 3, targetLength: 8,
      secondsPerTurn: 45, lives: 5, twistEvery: 5,
      blurb: 'A gentle climb. Long timers, five lives, twist floors are rare.'
    },
    classic: {
      id: 'classic', name: 'Classic', startLength: 3, targetLength: 12,
      secondsPerTurn: 30, lives: 3, twistEvery: 4,
      blurb: 'The full tower: 3 letters up to 12, three lives, a twist every 4th floor.'
    },
    expert: {
      id: 'expert', name: 'Expert', startLength: 4, targetLength: 12,
      secondsPerTurn: 20, lives: 2, twistEvery: 3,
      blurb: 'Start at 4 letters, 20 seconds a turn, two lives, a twist every 3rd floor.'
    }
  };

  var SHIELD_COMBO = 5;      // combo that earns a shield
  var MAX_SHIELDS = 1;

  // -- RNG -------------------------------------------------------------------
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function pick(rng, arr) {
    return arr[Math.floor(rng() * arr.length)];
  }

  // -- Game state ------------------------------------------------------------
  // opts.autoStart (default true): pick the first start word immediately so
  // headless play works. The UI passes false and lets the player choose.
  function createGame(modeId, rng, opts) {
    var mode = MODES[modeId] || MODES.classic;
    rng = rng || Math.random;
    opts = opts || {};
    var game = {
      mode: mode.id,
      modeName: mode.name,
      tower: 1,
      floor: mode.startLength,          // length of the word to play next
      startLength: mode.startLength,
      targetLength: mode.targetLength,
      secondsPerTurn: mode.secondsPerTurn,
      twistEvery: mode.twistEvery,
      lives: mode.lives,
      maxLives: mode.lives,
      score: 0,
      combo: 0,
      bestCombo: 0,
      shields: 0,
      towersConquered: 0,
      currentWord: null,
      startChoices: [],
      awaitingStart: true,
      bonusLetter: null,
      twist: null,                      // {type, letter?}
      used: new Set(),
      powerups: { hint: 3, freeze: 2, shuffle: 1 },
      over: false,
      won: false,
      stats: {
        wordsPlayed: 0, hintsUsed: 0, freezesUsed: 0, shufflesUsed: 0,
        reshuffles: 0, shieldsEarned: 0, shieldsUsed: 0, bonusHits: 0,
        basePoints: 0, rarePoints: 0, timePoints: 0, bonusPoints: 0,
        towerBonuses: 0
      },
      log: []
    };
    game.rng = rng;
    game.startChoices = pickStartChoices(game, rng);
    if (opts.autoStart !== false) chooseStart(game, game.startChoices[0]);
    return game;
  }

  // Three opening words, different last letters, so the choice really
  // chooses the letter the climb starts from. Drawn from the most
  // frequent words of that length, so the choice is always recognisable.
  function pickStartChoices(game, rng) {
    var pool = dict.topWordsOfLength(game.startLength, game.used, 40);
    var choices = [];
    var lastLetters = {};
    var shuffled = pool.slice();
    for (var i = shuffled.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = shuffled[i]; shuffled[i] = shuffled[j]; shuffled[j] = tmp;
    }
    for (var k = 0; k < shuffled.length && choices.length < 3; k++) {
      var w = shuffled[k];
      var last = w[w.length - 1];
      if (lastLetters[last]) continue;
      lastLetters[last] = true;
      choices.push(w);
    }
    // Fallback: fewer than 3 distinct last letters (never happens in practice).
    for (var m = 0; m < shuffled.length && choices.length < 3; m++) {
      if (choices.indexOf(shuffled[m]) === -1) choices.push(shuffled[m]);
    }
    return choices;
  }

  function chooseStart(game, word) {
    if (!game.awaitingStart) return { ok: false, reason: 'already-started' };
    if (game.startChoices.indexOf(word) === -1) return { ok: false, reason: 'not-a-choice' };
    game.currentWord = word;
    game.used.add(word);
    game.awaitingStart = false;
    rollBonusLetter(game);
    return { ok: true, word: word };
  }

  function rollBonusLetter(game) {
    // A letter that is actually playable from here: it must appear in some
    // legal continuation, so the bonus is always chasable, never a tease.
    var conts = validContinuations(game);
    var letters = {};
    conts.forEach(function (w) {
      for (var i = 0; i < w.length; i++) letters[w[i]] = true;
    });
    var keys = Object.keys(letters);
    game.bonusLetter = keys.length ? pick(game.rng, keys) : null;
  }

  // -- Continuations ---------------------------------------------------------
  // All legal next words from the current state, honouring the twist.
  function validContinuations(game) {
    if (!game.currentWord) return [];
    var startLetter = game.currentWord[game.currentWord.length - 1];
    return dict.continuations(startLetter, game.floor, game.used, game.twist);
  }

  // How many words could the player realistically use next (common words)?
  function nextOptions(game) {
    if (!game.currentWord) return { total: 0, common: 0, letter: null, length: game.floor };
    var startLetter = game.currentWord[game.currentWord.length - 1];
    return {
      total: dict.countContinuations(startLetter, game.floor),
      common: dict.countCommonContinuations(startLetter, game.floor),
      letter: startLetter.toUpperCase(),
      length: game.floor
    };
  }

  // -- Twist floors ----------------------------------------------------------
  function isTwistFloor(game) {
    return game.floor > game.startLength &&
      ((game.floor - game.startLength) % game.twistEvery === 0);
  }

  function generateTwist(game) {
    game.twist = null;
    if (!isTwistFloor(game)) return;
    var rng = game.rng;
    var conts = validContinuations(game); // without twist
    if (!conts.length) return;
    var types = ['must', 'banned', 'double', 'ends-vowel', 'distinct', 'double'];
    var type = pick(rng, types);
    if (type === 'double') {
      game.twist = { type: 'double', letter: null };
      return;
    }
    if (type === 'ends-vowel' || type === 'distinct') {
      var ok = conts.some(function (w) { return dict.twistAllows({ type: type }, w); });
      game.twist = ok ? { type: type, letter: null } : { type: 'double', letter: null };
      return;
    }
    // must / banned: pick a letter that keeps at least one continuation.
    var startLetter = game.currentWord[game.currentWord.length - 1];
    var letters = 'abcdefghijklmnopqrstuvwxyz'.split('').filter(function (l) {
      return l !== startLetter;
    });
    for (var i = letters.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = letters[i]; letters[i] = letters[j]; letters[j] = tmp;
    }
    for (var k = 0; k < letters.length; k++) {
      var letter = letters[k];
      var keeps;
      if (type === 'must') {
        keeps = conts.some(function (w) { return w.indexOf(letter) !== -1; });
      } else {
        keeps = conts.some(function (w) { return w.indexOf(letter) === -1; });
      }
      if (keeps) {
        game.twist = { type: type, letter: letter };
        return;
      }
    }
    game.twist = { type: 'double', letter: null };
  }

  // -- Dead ends ---------------------------------------------------------------
  // If no word can continue from the current word, the tower "shifts": swap
  // in a fresh word of the same length that DOES have a continuation. The
  // player is never punished for the dictionary running out.
  // On the top floor there is no "next" word to need, so any fresh word of
  // that length will do.
  function ensureContinuation(game) {
    if (validContinuations(game).length > 0) return null;
    var rng = game.rng;
    var lastFloor = game.floor >= game.targetLength;
    var pool = dict.wordsOfLength(game.floor, game.used).filter(function (w) {
      if (lastFloor) return true;
      var nextLetter = w[w.length - 1];
      var next = dict.continuations(nextLetter, game.floor + 1, game.used, null);
      return next.length > 0;
    });
    if (!pool.length) {
      // Last resort: fresh tower, same mode, score and combo kept.
      game.floor = game.startLength;
      game.twist = null;
      game.startChoices = pickStartChoices(game, rng);
      game.currentWord = game.startChoices[0];
      game.used.add(game.currentWord);
      game.stats.reshuffles++;
      game.log.push({ type: 'reset', text: 'No way up from here — the tower resets to a fresh word.' });
      return 'reset';
    }
    var oldWord = game.currentWord;
    game.currentWord = pick(rng, pool);
    game.used.add(game.currentWord);
    game.stats.reshuffles++;
    game.log.push({
      type: 'reshuffle',
      text: 'Dead end after "' + oldWord + '" — the tower shifts to "' + game.currentWord + '". No life lost.'
    });
    return 'reshuffle';
  }

  // -- Validation --------------------------------------------------------------
  function validateGuess(game, rawGuess) {
    var guess = (rawGuess || '').trim().toLowerCase();
    if (!guess) return { ok: false, reason: 'empty' };
    if (!/^[a-z]+$/.test(guess)) return { ok: false, reason: 'not-letters' };
    var needStart = game.currentWord[game.currentWord.length - 1];
    if (guess[0] !== needStart) return { ok: false, reason: 'wrong-start', needStart: needStart };
    if (guess.length !== game.floor) return { ok: false, reason: 'wrong-length', needLength: game.floor };
    if (game.used.has(guess)) return { ok: false, reason: 'already-used' };
    if (game.twist && game.twist.type === 'must' && guess.indexOf(game.twist.letter) === -1) {
      return { ok: false, reason: 'twist-must', letter: game.twist.letter };
    }
    if (game.twist && game.twist.type === 'banned' && guess.indexOf(game.twist.letter) !== -1) {
      return { ok: false, reason: 'twist-banned', letter: game.twist.letter };
    }
    if (game.twist && game.twist.type === 'ends-vowel' &&
        'aeiou'.indexOf(guess[guess.length - 1]) === -1) {
      return { ok: false, reason: 'twist-ends-vowel' };
    }
    if (game.twist && game.twist.type === 'distinct') {
      var seen = {};
      for (var i = 0; i < guess.length; i++) {
        if (seen[guess[i]]) return { ok: false, reason: 'twist-distinct' };
        seen[guess[i]] = true;
      }
    }
    if (!dict.isWord(guess)) return { ok: false, reason: 'not-a-word' };
    return { ok: true, guess: guess };
  }

  // -- Turns -------------------------------------------------------------------
  function miss(game, reason) {
    game.combo = 0;
    if (game.shields > 0) {
      game.shields -= 1;
      game.stats.shieldsUsed += 1;
      game.log.push({ type: 'shield', text: 'Shield absorbed the miss — no life lost.' });
      return { ok: false, reason: reason, lives: game.lives, over: false, shieldUsed: true };
    }
    game.lives -= 1;
    if (game.lives <= 0) {
      game.over = true;
      game.log.push({ type: 'gameover', text: 'Out of lives.' });
    }
    return { ok: false, reason: reason, lives: game.lives, over: game.over, shieldUsed: false };
  }

  function submitGuess(game, rawGuess, secondsLeft) {
    if (game.over) return { ok: false, reason: 'game-over', lives: game.lives, over: true };
    if (game.awaitingStart) return { ok: false, reason: 'not-started', lives: game.lives, over: false };
    var v = validateGuess(game, rawGuess);
    if (!v.ok) return miss(game, v.reason, v);
    var word = v.guess;
    var s = scoring.scoreFor(word, {
      secondsLeft: secondsLeft,
      comboAfter: game.combo + 1,
      doubled: game.twist && game.twist.type === 'double',
      bonusLetter: game.bonusLetter
    });
    game.score += s.points;
    game.combo += 1;
    if (game.combo > game.bestCombo) game.bestCombo = game.combo;
    if (s.bonus > 0) game.stats.bonusHits += 1;
    game.stats.basePoints += s.base;
    game.stats.rarePoints += s.rare;
    game.stats.timePoints += s.timeBonus;
    game.stats.bonusPoints += s.bonus;
    game.used.add(word);
    game.stats.wordsPlayed += 1;
    if (game.combo % SHIELD_COMBO === 0 && game.shields < MAX_SHIELDS) {
      game.shields += 1;
      game.stats.shieldsEarned += 1;
    }

    var result = {
      ok: true, word: word, points: s.points, breakdown: s,
      combo: game.combo, score: game.score, lives: game.lives,
      shields: game.shields, shieldEarned: game.combo % SHIELD_COMBO === 0,
      towerConquered: false, reshuffle: null
    };

    if (game.floor >= game.targetLength) {
      // Tower conquered!
      var bonus = 500 * game.tower;
      game.score += bonus;
      game.stats.towerBonuses += bonus;
      game.towersConquered += 1;
      game.won = true;
      result.towerConquered = true;
      result.towerBonus = bonus;
      result.score = game.score;
      game.log.push({ type: 'tower', text: 'Tower ' + game.tower + ' conquered! +' + bonus + ' pts.' });
      // Next tower: harder. Timer -3s (min 10), twists more frequent (min every 2nd floor).
      game.tower += 1;
      game.floor = game.startLength;
      game.secondsPerTurn = Math.max(10, game.secondsPerTurn - 3);
      game.twistEvery = Math.max(2, game.twistEvery - 1);
      game.powerups.hint = Math.min(3, game.powerups.hint + 1);
      game.powerups.freeze = Math.min(2, game.powerups.freeze + 1);
      game.powerups.shuffle = Math.min(2, game.powerups.shuffle + 1);
      game.twist = null;
      game.startChoices = pickStartChoices(game, game.rng);
      game.currentWord = game.startChoices[0];
      game.used.add(game.currentWord);
      game.awaitingStart = false;
      rollBonusLetter(game);
      result.newWord = game.currentWord;
      return result;
    }

    game.floor += 1;
    game.currentWord = word;
    generateTwist(game);
    rollBonusLetter(game);
    var shift = ensureContinuation(game);
    result.reshuffle = shift;
    result.nextFloor = game.floor;
    result.twist = game.twist;
    result.bonusLetter = game.bonusLetter;
    return result;
  }

  function timeout(game) {
    return miss(game, 'timeout');
  }

  // -- Power-ups -----------------------------------------------------------------
  function useHint(game) {
    if (game.over) return { ok: false, reason: 'game-over' };
    if (game.powerups.hint <= 0) return { ok: false, reason: 'no-hints' };
    // Prefer a common word (one a player will recognise); among those,
    // prefer one that also hits the bonus letter. Only the most frequent
    // continuations are candidates, so a Hint never suggests an oddity.
    var conts = dict.topCommonContinuations(
      game.currentWord[game.currentWord.length - 1], game.floor, game.used, game.twist, 15);
    if (!conts.length) {
      conts = validContinuations(game);
      if (!conts.length) return { ok: false, reason: 'no-continuation' };
    }
    var withBonus = game.bonusLetter
      ? conts.filter(function (w) { return w.indexOf(game.bonusLetter) !== -1; })
      : [];
    var word = pick(game.rng, withBonus.length ? withBonus : conts);
    game.powerups.hint -= 1;
    game.score = Math.max(0, game.score - scoring.HINT_COST);
    game.stats.hintsUsed += 1;
    return { ok: true, word: word, cost: scoring.HINT_COST, score: game.score };
  }

  function useFreeze(game) {
    if (game.over) return { ok: false, reason: 'game-over' };
    if (game.powerups.freeze <= 0) return { ok: false, reason: 'no-freezes' };
    game.powerups.freeze -= 1;
    game.stats.freezesUsed += 1;
    return { ok: true, extraSeconds: scoring.FREEZE_BONUS_SECONDS };
  }

  function useShuffle(game) {
    if (game.over) return { ok: false, reason: 'game-over' };
    if (game.powerups.shuffle <= 0) return { ok: false, reason: 'no-shuffles' };
    game.powerups.shuffle -= 1;
    game.stats.shufflesUsed += 1;
    var oldWord = game.currentWord;
    var pool = dict.topWordsOfLength(game.floor, game.used, 40).filter(function (w) {
      return w !== oldWord;
    });
    if (!pool.length) return { ok: false, reason: 'no-continuation' };
    game.currentWord = pick(game.rng, pool);
    game.used.add(game.currentWord);
    generateTwist(game); // twist depends on the current word; re-roll it
    rollBonusLetter(game);
    ensureContinuation(game);
    return { ok: true, word: game.currentWord, oldWord: oldWord };
  }

  function twistDescription(twist) {
    if (!twist) return null;
    if (twist.type === 'must') return 'Twist floor! Your word MUST contain the letter "' + twist.letter.toUpperCase() + '".';
    if (twist.type === 'banned') return 'Twist floor! Your word must NOT contain the letter "' + twist.letter.toUpperCase() + '".';
    if (twist.type === 'ends-vowel') return 'Twist floor! Your word must END in a vowel — that vowel starts the next word.';
    if (twist.type === 'distinct') return 'Twist floor! No letter may repeat inside your word.';
    return 'Twist floor! DOUBLE points for this word.';
  }

  var api = {
    MODES: MODES,
    HINT_COST: scoring.HINT_COST,
    FREEZE_BONUS_SECONDS: scoring.FREEZE_BONUS_SECONDS,
    BONUS_LETTER_POINTS: scoring.BONUS_LETTER_POINTS,
    RANKS: scoring.RANKS,
    WORD_COUNT: dict.WORD_COUNT,
    COMMON_COUNT: dict.COMMON_COUNT,
    SHIELD_COMBO: SHIELD_COMBO,
    createGame: createGame,
    chooseStart: chooseStart,
    pickStartChoices: pickStartChoices,
    validateGuess: validateGuess,
    submitGuess: submitGuess,
    timeout: timeout,
    useHint: useHint,
    useFreeze: useFreeze,
    useShuffle: useShuffle,
    validContinuations: validContinuations,
    nextOptions: nextOptions,
    twistDescription: twistDescription,
    rankFor: scoring.rankFor,
    comboMultiplier: scoring.comboMultiplier,
    seededRng: mulberry32,
    _wordSet: dict._wordSet,
    _dict: dict,
    _scoring: scoring
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.Upword = root.Upword || {};
    root.Upword.engine = api;
    // Backwards-compatible top-level handle used by ui.js.
    root.Upword.MODES = MODES;
    root.Upword.createGame = createGame;
    root.Upword.chooseStart = chooseStart;
    root.Upword.validateGuess = validateGuess;
    root.Upword.submitGuess = submitGuess;
    root.Upword.timeout = timeout;
    root.Upword.useHint = useHint;
    root.Upword.useFreeze = useFreeze;
    root.Upword.useShuffle = useShuffle;
    root.Upword.validContinuations = validContinuations;
    root.Upword.nextOptions = nextOptions;
    root.Upword.twistDescription = twistDescription;
    root.Upword.rankFor = scoring.rankFor;
    root.Upword.comboMultiplier = scoring.comboMultiplier;
    root.Upword.WORD_COUNT = dict.WORD_COUNT;
  }
})(typeof window !== 'undefined' ? window : globalThis);
