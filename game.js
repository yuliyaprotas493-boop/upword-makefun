// ============================================================================
// Upword — pure game logic (no DOM, no network).
//
// THE TWIST IN ONE SENTENCE:
//   Every word you play must start with the last letter of the previous word
//   AND be exactly one letter longer — climb from 3 letters to 12 before
//   your lives run out.
//
// The difficulty is built into the language itself: the higher you climb,
// the fewer words of that length exist, so the tower gets harder on its own.
// ============================================================================

(function (root) {
  'use strict';

  // -- Word list -------------------------------------------------------------
  // In the browser words.js runs first and sets window.UPWORD_WORDS.
  // In Node, require it.
  function loadWords() {
    if (typeof root !== 'undefined' && root.UPWORD_WORDS) return root.UPWORD_WORDS;
    try {
      // eslint-disable-next-line no-undef
      return require('./words.js');
    } catch (e) {
      return [];
    }
  }
  var WORDS = loadWords();
  var WORD_SET = new Set(WORDS);

  // Index: "firstLetter:length" -> [words], and length -> [words].
  var BY_KEY = new Map();
  var BY_LEN = new Map();
  WORDS.forEach(function (w) {
    var k = w[0] + ':' + w.length;
    if (!BY_KEY.has(k)) BY_KEY.set(k, []);
    BY_KEY.get(k).push(w);
    if (!BY_LEN.has(w.length)) BY_LEN.set(w.length, []);
    BY_LEN.get(w.length).push(w);
  });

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

  var RARE_LETTERS = { j: 15, k: 15, q: 15, x: 15, z: 15 };
  var HINT_COST = 25;
  var FREEZE_BONUS_SECONDS = 15;

  // Rank titles for lifetime best score.
  var RANKS = [
    [0, 'Novice'],
    [1500, 'Apprentice'],
    [4000, 'Wordsmith'],
    [10000, 'Lexicographer'],
    [25000, 'Tower Master'],
    [50000, 'Living Lexicon']
  ];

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
  function createGame(modeId, rng) {
    var mode = MODES[modeId] || MODES.classic;
    rng = rng || Math.random;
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
      towersConquered: 0,
      currentWord: null,
      twist: null,                      // {type:'must'|'banned'|'double', letter}
      used: new Set(),
      powerups: { hint: 3, freeze: 2, shuffle: 1 },
      over: false,
      won: false,
      stats: { wordsPlayed: 0, hintsUsed: 0, freezesUsed: 0, shufflesUsed: 0, reshuffles: 0 },
      log: []
    };
    game.currentWord = randomStartWord(game, rng);
    game.used.add(game.currentWord);
    game.rng = rng;
    return game;
  }

  function randomStartWord(game, rng) {
    var pool = (BY_LEN.get(game.startLength) || []).filter(function (w) {
      return !game.used.has(w);
    });
    if (!pool.length) pool = BY_LEN.get(game.startLength) || [];
    return pick(rng, pool);
  }

  // -- Continuations ---------------------------------------------------------
  // All legal next words from the current state (before the twist is applied
  // the twist is part of the state, so this honours it).
  function validContinuations(game) {
    var startLetter = game.currentWord[game.currentWord.length - 1];
    var pool = BY_KEY.get(startLetter + ':' + game.floor) || [];
    return pool.filter(function (w) {
      if (game.used.has(w)) return false;
      if (game.twist) {
        if (game.twist.type === 'must' && w.indexOf(game.twist.letter) === -1) return false;
        if (game.twist.type === 'banned' && w.indexOf(game.twist.letter) !== -1) return false;
      }
      return true;
    });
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
    var types = ['must', 'banned', 'double', 'must', 'banned', 'double'];
    var type = pick(rng, types);
    if (type === 'double') {
      game.twist = { type: 'double', letter: null };
      return;
    }
    var startLetter = game.currentWord[game.currentWord.length - 1];
    var letters = 'abcdefghijklmnopqrstuvwxyz'.split('').filter(function (l) {
      return l !== startLetter;
    });
    // Shuffle letters and take the first that keeps at least one continuation.
    for (var i = letters.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = letters[i]; letters[i] = letters[j]; letters[j] = tmp;
    }
    for (var k = 0; k < letters.length; k++) {
      var letter = letters[k];
      var ok;
      if (type === 'must') {
        ok = conts.some(function (w) { return w.indexOf(letter) !== -1; });
      } else {
        ok = conts.some(function (w) { return w.indexOf(letter) === -1; });
      }
      if (ok) {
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
  function ensureContinuation(game) {
    if (validContinuations(game).length > 0) return null;
    var rng = game.rng;
    var pool = (BY_LEN.get(game.floor) || []).filter(function (w) {
      if (game.used.has(w)) return false;
      var nextLetter = w[w.length - 1];
      var next = BY_KEY.get(nextLetter + ':' + (game.floor + 1)) || [];
      return next.some(function (n) { return !game.used.has(n); });
    });
    if (!pool.length) {
      // Last resort: fresh tower, same mode, score and combo kept.
      game.floor = game.startLength;
      game.twist = null;
      game.currentWord = randomStartWord(game, rng);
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
    if (!WORD_SET.has(guess)) return { ok: false, reason: 'not-a-word' };
    return { ok: true, guess: guess };
  }

  // -- Scoring -----------------------------------------------------------------
  function comboMultiplier(combo) {
    if (combo >= 10) return 3;
    if (combo >= 6) return 2;
    if (combo >= 3) return 1.5;
    return 1;
  }

  function scoreFor(game, word, secondsLeft) {
    var base = word.length * 10;
    var rare = 0;
    for (var i = 0; i < word.length; i++) {
      rare += RARE_LETTERS[word[i]] || 0;
    }
    var timeBonus = Math.max(0, Math.round(secondsLeft || 0)) * 2;
    var mult = comboMultiplier(game.combo + 1);
    var subtotal = base + rare + timeBonus;
    var doubled = game.twist && game.twist.type === 'double';
    var points = Math.round(subtotal * mult * (doubled ? 2 : 1));
    return {
      points: points, base: base, rare: rare, timeBonus: timeBonus,
      multiplier: mult, doubled: doubled
    };
  }

  // -- Turns -------------------------------------------------------------------
  function miss(game, reason) {
    game.combo = 0;
    game.lives -= 1;
    if (game.lives <= 0) {
      game.over = true;
      game.log.push({ type: 'gameover', text: 'Out of lives.' });
    }
    return { ok: false, reason: reason, lives: game.lives, over: game.over };
  }

  function submitGuess(game, rawGuess, secondsLeft) {
    if (game.over) return { ok: false, reason: 'game-over', lives: game.lives, over: true };
    var v = validateGuess(game, rawGuess);
    if (!v.ok) return miss(game, v.reason, v);
    var word = v.guess;
    var s = scoreFor(game, word, secondsLeft);
    game.score += s.points;
    game.combo += 1;
    if (game.combo > game.bestCombo) game.bestCombo = game.combo;
    game.used.add(word);
    game.stats.wordsPlayed += 1;

    var result = {
      ok: true, word: word, points: s.points, breakdown: s,
      combo: game.combo, score: game.score, lives: game.lives,
      towerConquered: false, reshuffle: null
    };

    if (game.floor >= game.targetLength) {
      // Tower conquered!
      var bonus = 500 * game.tower;
      game.score += bonus;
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
      game.currentWord = randomStartWord(game, game.rng);
      game.used.add(game.currentWord);
      result.newWord = game.currentWord;
      return result;
    }

    game.floor += 1;
    game.currentWord = word;
    generateTwist(game);
    var shift = ensureContinuation(game);
    result.reshuffle = shift;
    result.nextFloor = game.floor;
    result.twist = game.twist;
    return result;
  }

  function timeout(game) {
    return miss(game, 'timeout');
  }

  // -- Power-ups -----------------------------------------------------------------
  function useHint(game) {
    if (game.over) return { ok: false, reason: 'game-over' };
    if (game.powerups.hint <= 0) return { ok: false, reason: 'no-hints' };
    var conts = validContinuations(game);
    if (!conts.length) return { ok: false, reason: 'no-continuation' };
    game.powerups.hint -= 1;
    game.score = Math.max(0, game.score - HINT_COST);
    game.stats.hintsUsed += 1;
    return { ok: true, word: pick(game.rng, conts), cost: HINT_COST, score: game.score };
  }

  function useFreeze(game) {
    if (game.over) return { ok: false, reason: 'game-over' };
    if (game.powerups.freeze <= 0) return { ok: false, reason: 'no-freezes' };
    game.powerups.freeze -= 1;
    game.stats.freezesUsed += 1;
    return { ok: true, extraSeconds: FREEZE_BONUS_SECONDS };
  }

  function useShuffle(game) {
    if (game.over) return { ok: false, reason: 'game-over' };
    if (game.powerups.shuffle <= 0) return { ok: false, reason: 'no-shuffles' };
    game.powerups.shuffle -= 1;
    game.stats.shufflesUsed += 1;
    var oldWord = game.currentWord;
    var pool = (BY_LEN.get(game.floor) || []).filter(function (w) {
      return !game.used.has(w) && w !== oldWord;
    });
    if (!pool.length) return { ok: false, reason: 'no-continuation' };
    game.currentWord = pick(game.rng, pool);
    game.used.add(game.currentWord);
    generateTwist(game); // twist depends on the current word; re-roll it
    ensureContinuation(game);
    return { ok: true, word: game.currentWord, oldWord: oldWord };
  }

  // -- Ranks -----------------------------------------------------------------------
  function rankFor(score) {
    var title = RANKS[0][1];
    for (var i = 0; i < RANKS.length; i++) {
      if (score >= RANKS[i][0]) title = RANKS[i][1];
    }
    return title;
  }

  function twistDescription(twist) {
    if (!twist) return null;
    if (twist.type === 'must') return 'Twist floor! Your word MUST contain the letter "' + twist.letter.toUpperCase() + '".';
    if (twist.type === 'banned') return 'Twist floor! Your word must NOT contain the letter "' + twist.letter.toUpperCase() + '".';
    return 'Twist floor! DOUBLE points for this word.';
  }

  var api = {
    MODES: MODES,
    HINT_COST: HINT_COST,
    FREEZE_BONUS_SECONDS: FREEZE_BONUS_SECONDS,
    RANKS: RANKS,
    WORD_COUNT: WORDS.length,
    createGame: createGame,
    validateGuess: validateGuess,
    submitGuess: submitGuess,
    timeout: timeout,
    useHint: useHint,
    useFreeze: useFreeze,
    useShuffle: useShuffle,
    validContinuations: validContinuations,
    twistDescription: twistDescription,
    rankFor: rankFor,
    comboMultiplier: comboMultiplier,
    seededRng: mulberry32,
    _wordSet: WORD_SET
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Upword = api;
})(typeof window !== 'undefined' ? window : globalThis);
