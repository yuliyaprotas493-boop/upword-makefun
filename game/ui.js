// ============================================================================
// Upword — ui.js
// One job: everything the player sees and touches — screens, buttons, the
// tower picture, the timer, the messages. All rules live in engine.js;
// this file only renders state and forwards input.
// ============================================================================
(function () {
  'use strict';
  var U = window.Upword;
  var BEST_KEY = 'upword.best';

  function bestScore() {
    try { return parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0; }
    catch (e) { return 0; }
  }
  function saveBest(score) {
    try {
      if (score > bestScore()) localStorage.setItem(BEST_KEY, String(score));
    } catch (e) {}
  }

  var $ = function (id) { return document.getElementById(id); };
  function show(id, on) { $(id).classList.toggle('hidden', !on); }

  // ---------- start screen ----------
  var pendingMode = null;
  var pendingGame = null; // the game the choices were drawn from (one game, not two)
  var modeButtons = $('modeButtons');
  Object.keys(U.MODES).forEach(function (id) {
    var m = U.MODES[id];
    var b = document.createElement('button');
    b.className = 'mode';
    b.innerHTML = '<b>' + m.name + '</b> — ' + m.startLength + ' → ' + m.targetLength +
      ' letters · ' + m.secondsPerTurn + 's a turn · ' + m.lives + ' lives' +
      '<span>' + m.blurb + '</span>';
    b.addEventListener('click', function () { offerStartChoices(id); });
    modeButtons.appendChild(b);
  });
  function refreshBestLine() {
    var best = bestScore();
    $('bestLine').textContent = best > 0
      ? 'Your best score: ' + best + ' — rank: ' + U.rankFor(best) + '. Beat it.'
      : 'No runs yet. Your best score and rank will live here.';
  }
  refreshBestLine();

  // Pick an opening word first: its last letter starts the whole climb.
  function offerStartChoices(modeId) {
    pendingMode = modeId;
    pendingGame = U.createGame(modeId, Math.random, { autoStart: false });
    var box = $('startChoices');
    box.innerHTML = '';
    pendingGame.startChoices.forEach(function (w) {
      var b = document.createElement('button');
      b.className = 'choice';
      b.innerHTML = w.toUpperCase() +
        '<small>starts the climb from “' + w[w.length - 1].toUpperCase() + '”</small>';
      b.addEventListener('click', function () { startGame(modeId, w); });
      box.appendChild(b);
    });
    show('startChoiceCard', true);
    $('startChoiceCard').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  // ---------- game state ----------
  var game = null;
  var timeLeft = 0;
  var timerId = null;
  var climbWords = {}; // floor length -> word played there (drawn in the tower)
  var displayedScore = 0; // last score the counter showed (count-up animates from here)
  var prevCombo = 0;
  var prevShields = 0;
  var justDoneLen = null; // floor completed on the last turn, for its entrance animation
  var scoreAnimId = null;
  $('score').classList.add('score-pop');

  function hearts(n, max) {
    var s = '';
    for (var i = 0; i < max; i++) s += i < n ? '♥' : '♡';
    return s;
  }

  function renderTower() {
    var viz = $('towerViz');
    viz.innerHTML = '';
    for (var len = game.startLength; len <= game.targetLength; len++) {
      var div = document.createElement('div');
      div.className = 'floor';
      var word = climbWords[len];
      var left = 'Floor ' + len + ' — ' + len + '-letter word';
      var right = '';
      if (len < game.floor || (game.floor > game.targetLength)) {
        div.className += ' done';
        if (len === justDoneLen) div.className += ' just-done';
        right = word ? word.toUpperCase() + ' ✓' : '✓';
      } else if (len === game.floor) {
        div.className += ' now';
        right = '← you are here';
      }
      var l = document.createElement('span');
      l.textContent = left;
      var r = document.createElement('span');
      r.className = 'w';
      r.textContent = right;
      div.appendChild(l);
      div.appendChild(r);
      viz.appendChild(div);
    }
  }

  // The word you climb from, set as letter tiles that pop in one by one.
  // The last tile wears the accent: it is the letter the next word starts with.
  function renderTiles(el, word) {
    el.innerHTML = '';
    var wrap = document.createElement('span');
    wrap.className = 'tiles';
    for (var i = 0; i < word.length; i++) {
      var t = document.createElement('span');
      t.className = 'tile' + (i === word.length - 1 ? ' last' : '');
      t.style.animationDelay = (i * 45) + 'ms';
      t.textContent = word[i];
      wrap.appendChild(t);
    }
    el.appendChild(wrap);
  }

  function animateScore(el, from, to, ms) {
    if (scoreAnimId) cancelAnimationFrame(scoreAnimId);
    var t0 = null;
    var step = function (ts) {
      if (t0 === null) t0 = ts;
      var p = Math.min(1, (ts - t0) / ms);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(from + (to - from) * eased);
      if (p < 1) scoreAnimId = requestAnimationFrame(step);
    };
    scoreAnimId = requestAnimationFrame(step);
  }

  function renderAll() {
    var scoreEl = $('score');
    if (game.score !== displayedScore) {
      var fromScore = displayedScore;
      displayedScore = game.score;
      scoreEl.classList.remove('pop');
      void scoreEl.offsetWidth;
      scoreEl.classList.add('pop');
      animateScore(scoreEl, fromScore, game.score, 450);
    }
    $('tower').textContent = game.tower;
    $('lives').textContent = hearts(game.lives, game.maxLives);
    $('shieldSlot').innerHTML = game.shields > 0
      ? '<span class="shield">🛡 Shield ×' + game.shields + '</span>' : '';
    if (game.shields > prevShields && game.shields > 0) {
      var sh = $('shieldSlot').querySelector('.shield');
      if (sh) sh.classList.add('pop');
    }
    prevShields = game.shields;
    $('best').textContent = Math.max(bestScore(), game.score);
    renderTiles($('currentWord'), game.currentWord.toUpperCase());
    var needStart = game.currentWord[game.currentWord.length - 1].toUpperCase();
    var opts = U.nextOptions(game);
    $('targetLine').innerHTML = 'Next word: starts with <b>' + needStart + '</b> · exactly <b>' +
      game.floor + '</b> letters long' +
      '<span class="opts">' + opts.common + ' common words start with ' + needStart +
      ' at this length (' + opts.total + ' in the full dictionary)</span>';
    $('bonusChip').textContent = game.bonusLetter
      ? '★ Bonus letter “' + game.bonusLetter.toUpperCase() + '” — use it in your word for +25'
      : '';
    $('bonusChip').style.display = game.bonusLetter ? '' : 'none';
    var banner = $('twistBanner');
    if (game.twist) {
      banner.textContent = U.twistDescription(game.twist);
      banner.classList.remove('hidden');
      banner.classList.remove('banner-in');
      void banner.offsetWidth;
      banner.classList.add('banner-in');
    } else {
      banner.classList.add('hidden');
      banner.classList.remove('banner-in');
    }
    var mult = U.comboMultiplier(game.combo);
    $('comboLine').innerHTML = game.combo >= 2
      ? '🔥 Combo ×' + game.combo + ' — points multiplied by <b>×' + mult + '</b>' +
        (game.combo >= 4 ? ' — one more correct word earns a 🛡 shield!' : '')
      : 'Combo ×0 — three correct words in a row start a ×1.5 multiplier; five earn a shield.';
    if (game.combo > prevCombo && game.combo >= 2) {
      var cl = $('comboLine');
      cl.classList.remove('bump');
      void cl.offsetWidth;
      cl.classList.add('bump');
    }
    prevCombo = game.combo;
    $('hintBtn').textContent = '💡 Hint (−25) ×' + game.powerups.hint;
    $('freezeBtn').textContent = '❄ Freeze (+15s) ×' + game.powerups.freeze;
    $('shuffleBtn').textContent = '🔀 Shuffle ×' + game.powerups.shuffle;
    $('hintBtn').disabled = game.powerups.hint <= 0;
    $('freezeBtn').disabled = game.powerups.freeze <= 0;
    $('shuffleBtn').disabled = game.powerups.shuffle <= 0;
    $('powerupNote').textContent = 'Conquer a tower to earn +1 of each power-up.';
    renderTower();
    justDoneLen = null;
  }

  function setMsg(text, kind) {
    var m = $('msg');
    m.className = 'msg ' + (kind || 'neutral');
    m.textContent = text;
    m.classList.remove('anim');
    void m.offsetWidth;
    m.classList.add('anim');
  }

  function startTimer() {
    stopTimer();
    timeLeft = game.secondsPerTurn;
    updateTimerUI();
    timerId = setInterval(function () {
      timeLeft -= 0.1;
      if (timeLeft <= 0) {
        stopTimer();
        var r = U.timeout(game);
        setMsg(r.shieldUsed
          ? 'Time up! Your shield absorbed the miss — no life lost.'
          : 'Time up! You lose a life. The word stays — try again.', 'bad');
        afterTurn(r);
        return;
      }
      updateTimerUI();
    }, 100);
  }

  function updateTimerUI() {
    var pct = Math.max(0, (timeLeft / game.secondsPerTurn) * 100);
    $('timerFill').style.width = pct + '%';
    $('timerBar').classList.toggle('low', timeLeft <= 5);
    $('timerLabel').textContent = Math.ceil(timeLeft) + 's left';
  }

  function stopTimer() {
    if (timerId) { clearInterval(timerId); timerId = null; }
  }

  function startGame(modeId, startWord) {
    game = (pendingGame && pendingGame.mode === modeId)
      ? pendingGame
      : U.createGame(modeId, Math.random, { autoStart: false });
    pendingGame = null;
    if (startWord) U.chooseStart(game, startWord);
    else U.chooseStart(game, game.startChoices[0]);
    climbWords = {};
    climbWords[game.startLength] = null; // opening word sits below floor 1
    displayedScore = 0;
    prevCombo = 0;
    prevShields = 0;
    justDoneLen = null;
    show('startScreen', false);
    show('endScreen', false);
    show('gameScreen', true);
    renderAll();
    setMsg('Your word must start with "' +
      game.currentWord[game.currentWord.length - 1].toUpperCase() +
      '" and be ' + game.floor + ' letters long.', 'neutral');
    $('guessInput').value = '';
    $('guessInput').focus();
    startTimer();
  }

  function endGame(title, text) {
    stopTimer();
    saveBest(game.score);
    show('gameScreen', false);
    show('endScreen', true);
    $('endTitle').textContent = title;
    $('endText').textContent = text;
    var s = game.stats;
    var rows = [
      ['Word points (length × 10)', s.basePoints],
      ['Rare letters (J K Q X Z)', s.rarePoints],
      ['Speed bonuses', s.timePoints],
      ['Bonus-letter hits ×' + s.bonusHits, s.bonusPoints],
      ['Tower bonuses', s.towerBonuses]
    ];
    var html = '';
    rows.forEach(function (r, i) {
      html += '<tr class="row-in" style="animation-delay:' + (i * 70) + 'ms"><td>' + r[0] + '</td><td>+' + r[1] + '</td></tr>';
    });
    html += '<tr class="total row-in" style="animation-delay:' + (rows.length * 70) + 'ms"><td>Total score</td><td id="totalScore">0</td></tr>';
    $('breakdown').innerHTML = html;
    animateScore($('totalScore'), 0, game.score, 650);
    $('endStats').textContent = 'Best combo: ×' + game.bestCombo +
      ' · Words played: ' + s.wordsPlayed + ' · Towers conquered: ' + game.towersConquered +
      ' · Shields earned: ' + s.shieldsEarned +
      ' · Rank: ' + U.rankFor(Math.max(bestScore(), game.score)) +
      ' · All-time best: ' + Math.max(bestScore(), game.score);
  }

  function afterTurn(r) {
    renderAll();
    if (game.over) {
      endGame('Out of lives!',
        'The tower wins this time. You reached floor ' + game.floor +
        ' of tower ' + game.tower + ' with ' + game.score + ' points. One more climb?');
      return;
    }
    $('guessInput').value = '';
    $('guessInput').focus();
    startTimer();
  }

  function reasonText(v) {
    switch (v.reason) {
      case 'empty': return 'Type a word first.';
      case 'not-letters': return 'Letters only, please.';
      case 'wrong-start': return 'It must start with "' + (v.needStart || '').toUpperCase() + '".';
      case 'wrong-length': return 'It must be exactly ' + v.needLength + ' letters long.';
      case 'already-used': return 'You already used that word in this run.';
      case 'twist-must': return 'Twist floor! It must contain "' + (v.letter || '').toUpperCase() + '".';
      case 'twist-banned': return 'Twist floor! It must NOT contain "' + (v.letter || '').toUpperCase() + '".';
      case 'twist-ends-vowel': return 'Twist floor! It must END in a vowel (A, E, I, O, U).';
      case 'twist-distinct': return 'Twist floor! No letter may repeat inside the word.';
      case 'not-a-word': return 'Not in the dictionary — try a more common word.';
      default: return 'That word does not fit.';
    }
  }

  $('submitBtn').addEventListener('click', submit);
  $('guessInput').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') submit();
  });

  function submit() {
    if (!game || game.over) return;
    var guess = $('guessInput').value;
    var secondsLeft = Math.max(0, Math.ceil(timeLeft));
    var floorBefore = game.floor;
    // Validate first so a clear reason can be shown without losing a life twice.
    var v = U.validateGuess(game, guess);
    stopTimer();
    if (!v.ok) {
      var r = U.submitGuess(game, guess, 0);
      setMsg(reasonText(v) + (r.shieldUsed
        ? ' Your shield absorbed it — no life lost.'
        : (game.over ? '' : ' You lose a life (' + game.lives + ' left).')), 'bad');
      afterTurn(r);
      return;
    }
    var res = U.submitGuess(game, guess, secondsLeft);
    climbWords[floorBefore] = res.word;
    if (!res.towerConquered) justDoneLen = floorBefore;
    var b = res.breakdown;
    var msg = '✓ "' + res.word.toUpperCase() + '" fits! +' + res.points + ' pts (' + b.base +
      ' base + ' + b.rare + ' rare + ' + b.timeBonus + ' speed' +
      (b.bonus ? ' + ' + b.bonus + ' bonus letter' : '') + ', ×' + b.multiplier +
      (b.doubled ? ' ×2 twist' : '') + ').' +
      (res.towerConquered ? '' : ' Next: floor ' + res.nextFloor + '.');
    if (res.shieldEarned) msg += ' 🛡 Shield earned — it will absorb your next miss!';
    if (res.towerConquered) {
      msg += ' 🏆 Tower conquered! +' + res.towerBonus + ' bonus — next tower is harder. New word: "' +
        res.newWord.toUpperCase() + '".';
      climbWords = {};
    }
    if (res.reshuffle === 'reshuffle') {
      msg += ' The tower shifted — dead end avoided, no life lost.';
    }
    setMsg(msg, 'good');
    afterTurn(res);
  }

  $('hintBtn').addEventListener('click', function () {
    if (!game || game.over) return;
    var r = U.useHint(game);
    if (!r.ok) { setMsg('No hints left, or no word to reveal.', 'bad'); return; }
    setMsg('💡 Hint: one word that fits is "' + r.word.toUpperCase() + '" (−25 pts).', 'info');
    renderAll();
    $('guessInput').focus();
  });

  $('freezeBtn').addEventListener('click', function () {
    if (!game || game.over) return;
    var r = U.useFreeze(game);
    if (!r.ok) { setMsg('No freezes left.', 'bad'); return; }
    timeLeft += r.extraSeconds;
    updateTimerUI();
    setMsg('❄ Frozen! +15 seconds on the clock.', 'info');
    renderAll();
    $('guessInput').focus();
  });

  $('shuffleBtn').addEventListener('click', function () {
    if (!game || game.over) return;
    var r = U.useShuffle(game);
    if (!r.ok) { setMsg('No shuffles left.', 'bad'); return; }
    stopTimer();
    setMsg('🔀 Shuffled! Climb from "' + r.word.toUpperCase() + '" instead.', 'info');
    renderAll();
    $('guessInput').value = '';
    $('guessInput').focus();
    startTimer();
  });

  $('newGameBtn').addEventListener('click', function () {
    stopTimer();
    show('gameScreen', false);
    show('startScreen', true);
    show('startChoiceCard', false);
    refreshBestLine();
  });

  $('againBtn').addEventListener('click', function () {
    startGame(game ? game.mode : 'classic');
  });
  $('menuBtn').addEventListener('click', function () {
    show('endScreen', false);
    show('startScreen', true);
    show('startChoiceCard', false);
  });
})();
