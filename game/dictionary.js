// ============================================================================
// Upword — dictionary.js
// One job: the word lists and everything that asks "is this a word?" or
// "what words can I play next?" No game rules here, only the lexicon.
//   FULL   (UPWORD_WORDS):  every word the game accepts, 3-12 letters.
//   COMMON (UPWORD_COMMON): the frequent subset, used for start words,
//          Hints and Shuffle, so the game never offers an obscure word.
// ============================================================================

(function (root) {
  'use strict';

  function loadWords() {
    if (typeof root !== 'undefined' && root.UPWORD_WORDS) {
      return {
        words: root.UPWORD_WORDS,
        common: root.UPWORD_COMMON || root.UPWORD_WORDS
      };
    }
    try {
      // eslint-disable-next-line no-undef
      var w = require('./words.js');
      return { words: w.words, common: w.common };
    } catch (e) {
      return { words: [], common: [] };
    }
  }

  var loaded = loadWords();
  var WORDS = loaded.words;
  var COMMON = loaded.common;
  var WORD_SET = new Set(WORDS);
  var COMMON_SET = new Set(COMMON);

  // Index: "firstLetter:length" -> [words], for both lists.
  function buildIndex(list) {
    var byKey = new Map();
    var byLen = new Map();
    list.forEach(function (w) {
      var k = w[0] + ':' + w.length;
      if (!byKey.has(k)) byKey.set(k, []);
      byKey.get(k).push(w);
      if (!byLen.has(w.length)) byLen.set(w.length, []);
      byLen.get(w.length).push(w);
    });
    return { byKey: byKey, byLen: byLen };
  }
  var FULL_IDX = buildIndex(WORDS);
  var COMMON_IDX = buildIndex(COMMON);

  function isWord(word) {
    return WORD_SET.has(word);
  }
  function isCommon(word) {
    return COMMON_SET.has(word);
  }

  // How many words exist for a given start letter and length (full list).
  function countContinuations(startLetter, length) {
    return (FULL_IDX.byKey.get(startLetter + ':' + length) || []).length;
  }
  // Same, but only common words — the number a player can realistically use.
  function countCommonContinuations(startLetter, length) {
    return (COMMON_IDX.byKey.get(startLetter + ':' + length) || []).length;
  }

  // All legal next words from a state: start letter + length, minus words
  // already used, honouring the twist floor's rule. Common words first.
  function continuations(startLetter, length, used, twist) {
    var pool = FULL_IDX.byKey.get(startLetter + ':' + length) || [];
    var out = [];
    for (var i = 0; i < pool.length; i++) {
      var w = pool[i];
      if (used && used.has(w)) continue;
      if (twist && !twistAllows(twist, w)) continue;
      out.push(w);
    }
    return out;
  }

  function commonContinuations(startLetter, length, used, twist) {
    var pool = COMMON_IDX.byKey.get(startLetter + ':' + length) || [];
    var out = [];
    for (var i = 0; i < pool.length; i++) {
      var w = pool[i];
      if (used && used.has(w)) continue;
      if (twist && !twistAllows(twist, w)) continue;
      out.push(w);
    }
    return out;
  }

  // Does one word satisfy a twist floor's rule?
  function twistAllows(twist, word) {
    if (!twist) return true;
    if (twist.type === 'must') return word.indexOf(twist.letter) !== -1;
    if (twist.type === 'banned') return word.indexOf(twist.letter) === -1;
    if (twist.type === 'ends-vowel') return 'aeiou'.indexOf(word[word.length - 1]) !== -1;
    if (twist.type === 'distinct') {
      var seen = {};
      for (var i = 0; i < word.length; i++) {
        if (seen[word[i]]) return false;
        seen[word[i]] = true;
      }
      return true;
    }
    return true; // 'double' restricts nothing
  }

  // Words of a length, common ones first (for start-word choices).
  function wordsOfLength(length, used) {
    var pool = COMMON_IDX.byLen.get(length) || [];
    var out = [];
    for (var i = 0; i < pool.length; i++) {
      if (!used || !used.has(pool[i])) out.push(pool[i]);
    }
    return out;
  }

  // The COMMON list is stored most-frequent-first, so the first N matches
  // are the most familiar words — what start words, Hints and Shuffle use.
  // (The full list is alphabetical; only COMMON carries frequency order.)
  function topCommonContinuations(startLetter, length, used, twist, limit) {
    return commonContinuations(startLetter, length, used, twist).slice(0, limit || 15);
  }
  function topWordsOfLength(length, used, limit) {
    return wordsOfLength(length, used).slice(0, limit || 40);
  }

  var api = {
    WORD_COUNT: WORDS.length,
    COMMON_COUNT: COMMON.length,
    isWord: isWord,
    isCommon: isCommon,
    countContinuations: countContinuations,
    countCommonContinuations: countCommonContinuations,
    continuations: continuations,
    commonContinuations: commonContinuations,
    topCommonContinuations: topCommonContinuations,
    topWordsOfLength: topWordsOfLength,
    twistAllows: twistAllows,
    wordsOfLength: wordsOfLength,
    _wordSet: WORD_SET,
    _commonSet: COMMON_SET
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.Upword = root.Upword || {};
    root.Upword.dict = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
