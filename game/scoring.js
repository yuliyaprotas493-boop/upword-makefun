// ============================================================================
// Upword — scoring.js
// One job: turn a played word into points, and name the player's rank.
// No game state lives here; scoreFor takes everything it needs as arguments.
//   base       = word length x 10
//   rare       = +15 per rare letter (J, K, Q, X, Z)
//   timeBonus  = +2 per second left on the clock
//   bonus      = +25 if the word contains this turn's bonus letter
//   multiplier = combo multiplier (x1 / x1.5 / x2 / x3), x2 on double floors
// ============================================================================

(function (root) {
  'use strict';

  var RARE_LETTERS = { j: 15, k: 15, q: 15, x: 15, z: 15 };
  var HINT_COST = 25;
  var FREEZE_BONUS_SECONDS = 15;
  var BONUS_LETTER_POINTS = 25;

  // Rank titles for lifetime best score.
  var RANKS = [
    [0, 'Novice'],
    [1500, 'Apprentice'],
    [4000, 'Wordsmith'],
    [10000, 'Lexicographer'],
    [25000, 'Tower Master'],
    [50000, 'Living Lexicon']
  ];

  // Combo multiplier: 3 in a row -> x1.5, 6 -> x2, 10 -> x3.
  function comboMultiplier(combo) {
    if (combo >= 10) return 3;
    if (combo >= 6) return 2;
    if (combo >= 3) return 1.5;
    return 1;
  }

  // Score one word. `opts`: { secondsLeft, comboAfter, doubled, bonusLetter }
  function scoreFor(word, opts) {
    var base = word.length * 10;
    var rare = 0;
    for (var i = 0; i < word.length; i++) {
      rare += RARE_LETTERS[word[i]] || 0;
    }
    var timeBonus = Math.max(0, Math.round(opts.secondsLeft || 0)) * 2;
    var bonus = (opts.bonusLetter && word.indexOf(opts.bonusLetter) !== -1)
      ? BONUS_LETTER_POINTS : 0;
    var mult = comboMultiplier(opts.comboAfter);
    var subtotal = base + rare + timeBonus + bonus;
    var doubled = !!opts.doubled;
    var points = Math.round(subtotal * mult * (doubled ? 2 : 1));
    return {
      points: points, base: base, rare: rare, timeBonus: timeBonus,
      bonus: bonus, multiplier: mult, doubled: doubled
    };
  }

  function rankFor(score) {
    var title = RANKS[0][1];
    for (var i = 0; i < RANKS.length; i++) {
      if (score >= RANKS[i][0]) title = RANKS[i][1];
    }
    return title;
  }

  var api = {
    RARE_LETTERS: RARE_LETTERS,
    HINT_COST: HINT_COST,
    FREEZE_BONUS_SECONDS: FREEZE_BONUS_SECONDS,
    BONUS_LETTER_POINTS: BONUS_LETTER_POINTS,
    RANKS: RANKS,
    comboMultiplier: comboMultiplier,
    scoreFor: scoreFor,
    rankFor: rankFor
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.Upword = root.Upword || {};
    root.Upword.scoring = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
