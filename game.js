// ================================================================
//  SNAKES AND LADDERS — PewPlay
//  Original PewPlay game, revised: 100-square board, the original
//  nine ladders and nine snakes, a six rolls again (three sixes
//  end the bonus), any-roll or exact-roll finish with bounce-back,
//  2-4 pawns vs the computer. Added: 2 players on one device
//  (Red vs Blue) and Online with the common lobby. Pure luck, so
//  no computer levels. Turn-based with no move clock, so no
//  pewplay-net.js, no latency rule 4a and no lag-test: the host
//  arbitrates the die and every move and broadcasts the board.
//  Old save keys kept: snakes-and-ladders:players (0-2 rivals),
//  exact, played, wins, muted (JSON).
// ================================================================
(function () {
  'use strict';
  var GAME_ID = 'snakes-and-ladders';
  var LADDERS = { 3: 22, 8: 30, 20: 41, 28: 55, 36: 57, 50: 69, 63: 81, 71: 92, 80: 99 };
  var SNAKES = { 17: 4, 32: 10, 48: 26, 62: 18, 66: 45, 76: 58, 88: 67, 95: 73, 97: 78 };
  var PCOL = ['#e84a3a', '#2f7de1', '#e8a812', '#3aa860'];
  var PMARK = ['●', '■', '▲', '◆'];
  var CPU_NAMES = ['You', 'Ruby', 'Sky', 'Leaf'];
  var SNAKE_COL = [['#4a9a3a', '#f2d24a'], ['#c84a2a', '#3a2a1a'], ['#3a6ac8', '#f2f2e8'], ['#d97c1e', '#fff0c8'], ['#2a8a7a', '#e8e0c0']];
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function store(k, v) {
    try {
      if (v === undefined) {
        var raw = localStorage.getItem(GAME_ID + ':' + k);
        return raw === null ? null : JSON.parse(raw);
      }
      if (v === null) localStorage.removeItem(GAME_ID + ':' + k);
      else localStorage.setItem(GAME_ID + ':' + k, JSON.stringify(v));
    } catch (e) { return null; }
  }
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- sound (WebAudio, from code) ---------- */
  var muted = store('muted') === true;
  var AC = null;
  function audio() {
    if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; } }
    if (AC && AC.state === 'suspended') AC.resume();
    return AC;
  }
  function tone(freq, dur, type, vol, delay, slideTo) {
    if (muted) return;
    var ac = audio(); if (!ac) return;
    var o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + (delay || 0);
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol || 0.06, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol) {
    if (muted) return;
    var ac = audio(); if (!ac) return;
    var n = Math.floor(ac.sampleRate * dur), buf = ac.createBuffer(1, n, ac.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    var src = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter();
    src.buffer = buf; f.type = 'bandpass'; f.frequency.value = 1400;
    g.gain.value = vol || 0.08;
    src.connect(f); f.connect(g); g.connect(ac.destination); src.start();
  }
  function sClick() { tone(660, 0.07, 'triangle', 0.04); }
  function sBad() { tone(170, 0.08, 'square', 0.05); }
  function sDie() { noise(0.35, 0.1); }
  function sStep(sq) { tone(520 + sq * 3, 0.05, 'triangle', 0.05); }
  function sLadder() { [523, 659, 784].forEach(function (f, i) { tone(f, 0.12, 'triangle', 0.07, i * 0.09); }); }
  function sSnake() { tone(420, 0.55, 'sawtooth', 0.045, 0, 160); }
  function sWin() { [392, 523, 659, 784].forEach(function (f, i) { tone(f, 0.2, 'triangle', 0.07, i * 0.11); }); }
  function sLose() { tone(330, 0.28, 'triangle', 0.06); }

  /* ENGINE START — pure rules, no DOM (also used by tests).
     State: n pawns, pos 0 (start) to 100, turn, sixes in a row. */
  function newState(n, exact) {
    return {
      n: n, pos: new Array(n).fill(0), turn: 0, die: 6, sixes: 0,
      exact: exact ? 1 : 0, over: false, winner: -1,
      rolls: new Array(n).fill(0), ladders: new Array(n).fill(0),
      snakes: new Array(n).fill(0), eventId: 0, lastEvent: null
    };
  }
  function applyRoll(S, die) {
    if (S.over) return null;
    var p = S.turn, from = S.pos[p], target = from + die, path = [], k;
    if (target > 100) {
      if (S.exact) {
        for (k = from + 1; k <= 100; k++) path.push(k);
        for (k = 99; k >= 200 - target; k--) path.push(k);
        target = 200 - target;
      } else {
        for (k = from + 1; k <= 100; k++) path.push(k);
        target = 100;
      }
    } else {
      for (k = from + 1; k <= target; k++) path.push(k);
    }
    var landing = target, slide = null, kind = 'plain';
    if (LADDERS[landing]) { slide = { from: landing, to: LADDERS[landing], kind: 'ladder' }; kind = 'ladder'; S.ladders[p]++; }
    else if (SNAKES[landing]) { slide = { from: landing, to: SNAKES[landing], kind: 'snake' }; kind = 'snake'; S.snakes[p]++; }
    var final = slide ? slide.to : landing;
    S.pos[p] = final; S.die = die; S.rolls[p]++;
    var extra = false;
    if (final === 100) { S.over = true; S.winner = p; kind = 'win'; }
    else if (die === 6 && S.sixes < 2) { S.sixes++; extra = true; if (kind === 'plain') kind = 'extra'; }
    else { S.sixes = 0; S.turn = (p + 1) % S.n; }
    var ev = {
      id: ++S.eventId, player: p, die: die, from: from, path: path,
      landing: landing, slide: slide, final: final, kind: kind, extra: extra
    };
    S.lastEvent = ev;
    return ev;
  }
  /* ENGINE END */

  function $(id) { return document.getElementById(id); }
  var startEl = $('start'), stageEl = $('stage'), hudEl = $('hud');
  var resultEl = $('result'), recordEl = $('record'), overlayEl = $('overlay');
  var hudTurn = $('hud-turn'), hudMode = $('hud-mode');
  var playersEl = $('players'), dieEl = $('die'), rollBtn = $('btn-roll');
  var continueBtn = $('btn-continue');
  var pingEl = $('ping'), pingMs = $('ping-ms'), btnFs = $('btn-fullscreen'), pauseBtn = $('btn-pause');
  var canvas = $('board'), ctx = canvas.getContext('2d');

  var rivals = clamp(store('players') === null ? 1 : store('players'), 0, 2);
  var exactChoice = store('exact') === 1 ? 1 : 0;

  var mode = 'cpu';           // cpu | duo | online
  var playing = false, paused = false, panelOpen = false;
  var S = null;               // authoritative state (local modes + online host)
  var G = null;               // guest snapshot view
  var busy = false, anim = null, visual = [], dieFace = 6;
  var mySlot = 0, redSlot = 0; // online: slot 0 host, 1 guest; redSlot plays Red
  var room = null, stateSeq = 0, appliedSeq = 0, localLock = false, lastAnimated = 0;
  var againMe = false, againPeer = false;
  var timers = [], counted = false;
  var lastPeerSeen = 0, lastPeerBeat = 0, beatTimer = 0, waitingShown = false, hiddenSince = 0;
  var pingRtt = null, pingTimer = 0;
  var primaryFn = null, secondaryFn = null;

  function after(sec, fn) { timers.push({ t: sec, fn: fn }); }
  function view() { return mode === 'online' && room && !room.isHost ? G : S; }
  function myPawn() { return mode === 'online' ? (mySlot === redSlot ? 0 : 1) : 0; }
  function nameFor(i) {
    if (mode === 'cpu') return CPU_NAMES[i];
    if (mode === 'duo') return i === 0 ? 'Player 1' : 'Player 2';
    return i === myPawn() ? 'You' : 'Rival';
  }
  function colorName(i) { return ['Red', 'Blue', 'Yellow', 'Green'][i]; }
  function isHumanTurn() {
    var v = view();
    if (!v || v.over || !playing) return false;
    if (mode === 'duo') return true;
    return v.turn === myPawn();
  }
  function isCpuTurn() { return mode === 'cpu' && S && !S.over && S.turn !== 0; }

  /* ---------- geometry (board units 0..10, plus start row) ---------- */
  function cellXY(n, i, allPos) {
    if (n === 0) return { x: 0.45 + i * 0.62, y: 10.6 };
    var k = n - 1, row = Math.floor(k / 10), col = row % 2 ? 9 - (k % 10) : k % 10;
    var cx = col + 0.5, cy = 9 - row + 0.5;
    if (allPos) {
      var same = [];
      for (var j = 0; j < allPos.length; j++) if (allPos[j] === n) same.push(j);
      var idx = same.indexOf(i);
      if (same.length > 1 && idx >= 0) {
        var a = (idx / same.length) * Math.PI * 2 - Math.PI / 2;
        cx += Math.cos(a) * 0.21; cy += Math.sin(a) * 0.21;
      }
    }
    return { x: cx, y: cy };
  }
  function snakeCurve(a, b, k) {
    var p = cellXY(a), q = cellXY(b);
    var dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy) || 1;
    var nx = -dy / L, ny = dx / L, w = (0.9 + (k % 3) * 0.3) * (k % 2 ? 1 : -1);
    return {
      p: p, q: q,
      c1: { x: p.x + dx * 0.3 + nx * w, y: p.y + dy * 0.3 + ny * w },
      c2: { x: p.x + dx * 0.7 - nx * w, y: p.y + dy * 0.7 - ny * w }
    };
  }
  function bez(s, t) {
    var u = 1 - t;
    return {
      x: u * u * u * s.p.x + 3 * u * u * t * s.c1.x + 3 * u * t * t * s.c2.x + t * t * t * s.q.x,
      y: u * u * u * s.p.y + 3 * u * u * t * s.c1.y + 3 * u * t * t * s.c2.y + t * t * t * s.q.y
    };
  }
  function resetVisual(v) {
    visual = [];
    for (var i = 0; i < v.n; i++) {
      var p = cellXY(v.pos[i], i, v.pos);
      visual.push({ x: p.x, y: p.y, hop: 0 });
    }
  }

  /* ---------- board drawing ---------- */
  function shade(hex, f) {
    var n = parseInt(hex.slice(1), 16);
    var r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    if (f >= 0) { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; }
    else { r *= 1 + f; g *= 1 + f; b *= 1 + f; }
    return 'rgb(' + Math.round(r) + ',' + Math.round(g) + ',' + Math.round(b) + ')';
  }
  function resizeCanvas() {
    var r = canvas.getBoundingClientRect();
    if (!r.width) return;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var px = Math.round(r.width * dpr);
    if (canvas.width !== px) { canvas.width = px; canvas.height = px; }
  }
  function drawBoard() {
    var v = view();
    resizeCanvas();
    var W = canvas.width;
    if (!W) return;
    var u = W / 10.85, ox = u * 0.42, oy = u * 0.42;
    function X(x) { return ox + x * u; }
    function Y(y) { return oy + y * u; }
    ctx.clearRect(0, 0, W, W);
    ctx.fillStyle = '#f7e7c0';
    ctx.fillRect(0, 0, W, W);
    // jungle leaves peeking round the cream board
    ctx.fillStyle = 'rgba(63,122,42,.5)';
    for (var lf = 0; lf < 26; lf++) {
      var lx = ((lf * 37) % 100) / 100 * W, ly = lf % 2 ? W * 0.012 : W * 0.988;
      ctx.save(); ctx.translate(lx, ly); ctx.rotate(lf * 1.7);
      ctx.beginPath(); ctx.ellipse(0, 0, u * 0.16, u * 0.07, 0, 0, 7); ctx.fill(); ctx.restore();
    }
    var cols = ['#f2c98a', '#a8d8a0', '#9cc8ec', '#f2a8a0'];
    var n, k, row, col;
    for (n = 1; n <= 100; n++) {
      k = n - 1; row = Math.floor(k / 10); col = row % 2 ? 9 - (k % 10) : k % 10;
      ctx.fillStyle = (row + col) % 2 ? cols[(row * 3 + col) % 4] : '#fdf3d8';
      ctx.fillRect(X(col), Y(9 - row), u, u);
      if ((n * 7) % 11 === 0) { // a little leaf printed on some squares
        ctx.fillStyle = 'rgba(63,122,42,.28)';
        ctx.save();
        ctx.translate(X(col) + u * 0.78, Y(9 - row) + u * 0.8); ctx.rotate(n);
        ctx.beginPath(); ctx.ellipse(0, 0, u * 0.11, u * 0.05, 0, 0, 7); ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = 'rgba(90,60,30,.6)';
      ctx.font = '800 ' + Math.round(u * 0.23) + 'px Georgia, serif';
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      ctx.fillText(String(n), X(col) + u * 0.07, Y(9 - row) + u * 0.05);
    }
    ctx.strokeStyle = 'rgba(90,60,30,.3)'; ctx.lineWidth = Math.max(1, u * 0.02);
    ctx.strokeRect(X(0), Y(0), u * 10, u * 10);
    // star on 100
    var st = cellXY(100);
    ctx.fillStyle = '#f2b632'; ctx.beginPath();
    for (k = 0; k < 10; k++) {
      var a = k * Math.PI / 5 - Math.PI / 2, rr = (k % 2 ? 0.13 : 0.3) * u;
      var px = X(st.x) + Math.cos(a) * rr, py = Y(st.y) + Math.sin(a) * rr;
      if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.closePath(); ctx.fill();
    // ladders
    Object.keys(LADDERS).forEach(function (aKey) {
      var p = cellXY(+aKey), q = cellXY(LADDERS[aKey]);
      var dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy);
      var nx = -dy / L * 0.19, ny = dx / L * 0.19;
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(0,0,0,.22)'; ctx.lineWidth = u * 0.1;
      [-1, 1].forEach(function (s) {
        ctx.beginPath();
        ctx.moveTo(X(p.x + nx * s) + u * 0.03, Y(p.y + ny * s) + u * 0.04);
        ctx.lineTo(X(q.x + nx * s) + u * 0.03, Y(q.y + ny * s) + u * 0.04);
        ctx.stroke();
      });
      var steps = Math.max(2, Math.floor(L / 0.34));
      ctx.strokeStyle = '#9a6a34'; ctx.lineWidth = u * 0.06;
      for (var i = 1; i < steps; i++) {
        var t = i / steps, x = p.x + dx * t, y = p.y + dy * t;
        ctx.beginPath();
        ctx.moveTo(X(x - nx), Y(y - ny)); ctx.lineTo(X(x + nx), Y(y + ny));
        ctx.stroke();
      }
      [-1, 1].forEach(function (s) {
        ctx.strokeStyle = '#a8733c'; ctx.lineWidth = u * 0.085;
        ctx.beginPath();
        ctx.moveTo(X(p.x + nx * s), Y(p.y + ny * s));
        ctx.lineTo(X(q.x + nx * s), Y(q.y + ny * s));
        ctx.stroke();
      });
    });
    // snakes
    Object.keys(SNAKES).forEach(function (aKey, idx) {
      var s = snakeCurve(+aKey, SNAKES[aKey], idx);
      var pair = SNAKE_COL[idx % SNAKE_COL.length];
      var N = 48, pts = [], i;
      for (i = 0; i <= N; i++) pts.push(bez(s, i / N));
      function rad(t) { return u * 0.19 * (0.3 + 0.7 * Math.sin(Math.min(1, (1 - t) * 1.15 + 0.12) * Math.PI / 2)); }
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(0,0,0,.2)';
      for (i = 0; i < N; i++) {
        ctx.lineWidth = rad(i / N) * 2;
        ctx.beginPath();
        ctx.moveTo(X(pts[i].x) + u * 0.03, Y(pts[i].y) + u * 0.04);
        ctx.lineTo(X(pts[i + 1].x) + u * 0.03, Y(pts[i + 1].y) + u * 0.04);
        ctx.stroke();
      }
      ctx.strokeStyle = pair[0];
      for (i = 0; i < N; i++) {
        ctx.lineWidth = rad(i / N) * 2;
        ctx.beginPath();
        ctx.moveTo(X(pts[i].x), Y(pts[i].y));
        ctx.lineTo(X(pts[i + 1].x), Y(pts[i + 1].y));
        ctx.stroke();
      }
      ctx.fillStyle = pair[1];
      for (i = 4; i < N - 2; i += 5) {
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.arc(X(pts[i].x), Y(pts[i].y), rad(i / N) * 0.5, 0, 7);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      var h = pts[0], h2 = pts[3];
      var ang = Math.atan2(h.y - h2.y, h.x - h2.x), hr = u * 0.24;
      ctx.save();
      ctx.translate(X(h.x), Y(h.y)); ctx.rotate(ang);
      ctx.fillStyle = shade(pair[0], -0.05);
      ctx.beginPath(); ctx.ellipse(hr * 0.2, 0, hr * 1.1, hr * 0.85, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#d83030'; ctx.lineWidth = Math.max(1.2, hr * 0.1);
      ctx.beginPath();
      ctx.moveTo(hr * 1.2, 0); ctx.lineTo(hr * 1.7, 0); ctx.lineTo(hr * 1.95, -hr * 0.2);
      ctx.moveTo(hr * 1.7, 0); ctx.lineTo(hr * 1.95, hr * 0.2);
      ctx.stroke();
      [-1, 1].forEach(function (sy) {
        ctx.fillStyle = '#fffbe8';
        ctx.beginPath(); ctx.arc(hr * 0.45, sy * hr * 0.42, hr * 0.26, 0, 7); ctx.fill();
        ctx.fillStyle = '#1a1a1a';
        ctx.beginPath(); ctx.arc(hr * 0.52, sy * hr * 0.42, hr * 0.13, 0, 7); ctx.fill();
      });
      ctx.restore();
    });
    // start label
    ctx.fillStyle = 'rgba(90,60,30,.75)';
    ctx.font = '800 ' + Math.round(u * 0.26) + 'px system-ui, sans-serif';
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.fillText('START', X(9.95), Y(10.62));
    // pawns
    if (v && visual.length === v.n) {
      var order = visual.map(function (_, i) { return i; })
        .sort(function (a, b) { return visual[a].y - visual[b].y; });
      order.forEach(function (i) {
        var p = visual[i], s = u * 0.52;
        var x = X(p.x), y = Y(p.y) - Math.sin(p.hop * Math.PI) * s * 0.55;
        ctx.fillStyle = 'rgba(0,0,0,.3)';
        ctx.beginPath();
        ctx.ellipse(x, Y(p.y) + s * 0.42, s * 0.4, s * 0.14, 0, 0, 7);
        ctx.fill();
        var g = ctx.createLinearGradient(x - s * 0.4, 0, x + s * 0.4, 0);
        g.addColorStop(0, shade(PCOL[i], -0.3));
        g.addColorStop(0.4, shade(PCOL[i], 0.25));
        g.addColorStop(1, shade(PCOL[i], -0.4));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(x - s * 0.42, y + s * 0.5);
        ctx.quadraticCurveTo(x - s * 0.4, y + s * 0.2, x - s * 0.16, y + s * 0.05);
        ctx.lineTo(x - s * 0.12, y - s * 0.2);
        ctx.lineTo(x + s * 0.12, y - s * 0.2);
        ctx.lineTo(x + s * 0.16, y + s * 0.05);
        ctx.quadraticCurveTo(x + s * 0.4, y + s * 0.2, x + s * 0.42, y + s * 0.5);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = Math.max(1, u * 0.025);
        ctx.stroke();
        var hg = ctx.createRadialGradient(x - s * 0.1, y - s * 0.48, s * 0.04, x, y - s * 0.38, s * 0.3);
        hg.addColorStop(0, shade(PCOL[i], 0.45));
        hg.addColorStop(1, shade(PCOL[i], -0.15));
        ctx.fillStyle = hg;
        ctx.beginPath(); ctx.arc(x, y - s * 0.38, s * 0.26, 0, 7); ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.font = '900 ' + Math.round(s * 0.34) + 'px system-ui, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(PMARK[i], x, y + s * 0.22);
      });
    }
  }

  /* ---------- rendering (DOM) ---------- */
  var PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  (function buildDie() {
    for (var i = 0; i < 9; i++) {
      var s = document.createElement('span');
      s.className = 'pip';
      dieEl.appendChild(s);
    }
  })();
  function renderDie() {
    var on = PIPS[dieFace] || [];
    Array.prototype.forEach.call(dieEl.children, function (el, i) {
      el.classList.toggle('on', on.indexOf(i) >= 0);
    });
    dieEl.setAttribute('aria-label', 'Die showing ' + dieFace + '. Tap to roll on your turn.');
  }
  function render() {
    var v = view();
    if (!v) return;
    if (visual.length !== v.n) resetVisual(v);
    playersEl.innerHTML = '';
    for (var i = 0; i < v.n; i++) {
      var chip = document.createElement('div');
      chip.className = 'pchip' + (!v.over && v.turn === i ? ' on' : '');
      chip.style.setProperty('--pc', PCOL[i]);
      chip.innerHTML = '<span class="sb-name">' + PMARK[i] + ' ' + nameFor(i) + '</span>' +
        '<span class="sq' + (v.pos[i] ? '' : ' start') + '">' +
        (v.pos[i] ? v.pos[i] : 'start') + '</span>' +
        '<span class="bar"><i style="width:' + v.pos[i] + '%"></i></span>';
      playersEl.appendChild(chip);
    }
    hudTurn.textContent = v.over
      ? PMARK[v.winner] + ' ' + nameFor(v.winner) + ' wins'
      : mode === 'duo'
        ? PMARK[v.turn] + ' ' + nameFor(v.turn) + ' to roll'
        : isHumanTurn()
          ? 'Your turn · ' + colorName(v.turn) + ' ' + PMARK[v.turn]
          : mode === 'cpu'
            ? nameFor(v.turn) + ' ' + PMARK[v.turn] + ' is rolling'
            : 'Rival · ' + colorName(v.turn) + ' ' + PMARK[v.turn];
    hudMode.textContent = (mode === 'cpu' ? 'vs Computer' : mode === 'duo' ? '2 players' : 'Online') +
      (v.exact ? ' · exact roll' : '');
    var canRoll = playing && !v.over && isHumanTurn() && !busy && !localLock;
    rollBtn.disabled = !canRoll;
    rollBtn.textContent = mode === 'duo' ? 'Roll · ' + nameFor(v.turn) : 'Roll';
    dieEl.classList.toggle('ready', canRoll);
    renderDie();
    drawBoard();
  }
  function eventText(ev) {
    var who = nameFor(ev.player);
    var text = who + (who === 'You' ? ' rolled ' : ' rolled ') + ev.die + '.';
    if (ev.slide && ev.slide.kind === 'ladder') {
      text += ' Up the ladder ' + ev.slide.from + ' → ' + ev.slide.to + '!';
    } else if (ev.slide && ev.slide.kind === 'snake') {
      text += ' Snake! Down ' + ev.slide.from + ' → ' + ev.slide.to + '.';
    } else if (ev.kind === 'win') {
      text += ' Square 100!';
    } else if (ev.path.length && ev.landing < ev.path[ev.path.length - 2] && ev.from + ev.die > 100) {
      text += ' Too high — bounce back to ' + ev.final + '.';
    }
    if (ev.extra && ev.kind !== 'win') text += ' Six — roll again!';
    return text;
  }

  /* ---------- animation of one roll event ---------- */
  function playEvent(ev, done) {
    busy = true;
    lastAnimated = Math.max(lastAnimated, ev.id);
    anim = { ev: ev, stage: 'die', t: 0, step: 0, done: done, faceT: 0 };
    sDie();
    render();
  }
  function finishAnim() {
    var v = view(), ev = anim.ev, done = anim.done;
    anim = null; busy = false; localLock = false;
    if (v) resetVisual(v);
    dieFace = ev.die;
    render();
    resultEl.textContent = eventText(ev);
    if (done) done();
  }
  function stepAnim(dt) {
    if (!anim) return;
    var ev = anim.ev, p = ev.player;
    anim.t += dt;
    if (anim.stage === 'die') {
      anim.faceT += dt;
      if (anim.faceT > 0.07) { anim.faceT = 0; dieFace = 1 + Math.floor(Math.random() * 6); renderDie(); }
      if (anim.t >= (reduced ? 0.05 : 0.55)) {
        dieFace = ev.die; renderDie();
        tone(200, 0.06, 'square', 0.06);
        resultEl.textContent = nameFor(p) + ' rolled ' + ev.die + '…';
        anim.stage = 'steps'; anim.t = 0; anim.step = 0;
        if (!ev.path.length) anim.stage = ev.slide ? 'slide' : 'end';
      }
      return;
    }
    if (anim.stage === 'steps') {
      var stepDur = reduced ? 0.02 : 0.19;
      while (anim.t >= stepDur && anim.step < ev.path.length) {
        anim.t -= stepDur;
        anim.step++;
        sStep(ev.path[anim.step - 1]);
      }
      var idx = Math.min(anim.step, ev.path.length - 1);
      var prevSq = anim.step === 0 ? ev.from : ev.path[anim.step - 1];
      var nextSq = ev.path[idx];
      var f = ev.path.length ? clamp(anim.t / stepDur, 0, 1) : 1;
      var a = cellXY(prevSq, p), b = cellXY(nextSq, p);
      visual[p].x = a.x + (b.x - a.x) * f;
      visual[p].y = a.y + (b.y - a.y) * f;
      visual[p].hop = reduced ? 0 : Math.sin(f * Math.PI);
      if (anim.step >= ev.path.length && anim.t >= stepDur * 0.4) {
        visual[p].hop = 0;
        if (ev.slide) {
          anim.stage = 'slide'; anim.t = 0;
          if (ev.slide.kind === 'ladder') sLadder(); else sSnake();
          resultEl.textContent = eventText(ev);
        } else {
          finishAnim();
        }
      }
      drawBoard();
      return;
    }
    if (anim.stage === 'slide') {
      var dur = reduced ? 0.05 : (ev.slide.kind === 'snake' ? 1.05 : 0.8);
      var t = clamp(anim.t / dur, 0, 1);
      var e = t * t * (3 - 2 * t);
      var pos;
      if (ev.slide.kind === 'ladder') {
        var la = cellXY(ev.slide.from, p), lb = cellXY(ev.slide.to, p);
        pos = { x: la.x + (lb.x - la.x) * e, y: la.y + (lb.y - la.y) * e };
      } else {
        var k = Object.keys(SNAKES).indexOf(String(ev.slide.from));
        pos = bez(snakeCurve(ev.slide.from, ev.slide.to, k), e);
      }
      visual[p].x = pos.x; visual[p].y = pos.y; visual[p].hop = 0;
      drawBoard();
      if (t >= 1) finishAnim();
      return;
    }
    finishAnim();
  }

  /* ---------- core actions (authoritative side) ---------- */
  function doRoll() {
    if (!S || S.over || busy) return null;
    var ev = applyRoll(S, 1 + Math.floor(Math.random() * 6));
    if (mode === 'online') broadcast();
    playEvent(ev, afterEvent);
    return ev;
  }
  function afterEvent() {
    var v = view();
    if (!v) return;
    saveContinue();
    render();
    if (v.over) {
      countResult();
      if (mode === 'cpu') { if (v.winner === 0) sWin(); else sLose(); }
      else if (mode === 'online') { if (v.winner === myPawn()) sWin(); else sLose(); }
      else sWin();
      after(reduced ? 0.3 : 0.9, gameOverPanel);
      return;
    }
    if (isCpuTurn()) {
      after(reduced ? 0.25 : 0.75, function () {
        if (isCpuTurn() && !paused && !panelOpen) doRoll();
      });
    }
  }
  function countResult() {
    if (counted || mode !== 'cpu' || !S || !S.over) return;
    counted = true;
    if (S.winner === 0) store('wins', (store('wins') || 0) + 1);
  }
  function humanRoll() {
    if (!playing || paused || panelOpen) return;
    var v = view();
    if (!v || v.over) return;
    if (busy || localLock) {
      resultEl.textContent = 'Wait for the pawn to finish moving.';
      sBad(); return;
    }
    if (!isHumanTurn()) {
      resultEl.textContent = mode === 'cpu'
        ? nameFor(v.turn) + ' is rolling — wait for your turn.'
        : 'It is your rival\'s turn — wait for the die.';
      sBad(); return;
    }
    if (mode === 'online' && room && !room.isHost) { sendIntent({ k: 'roll' }); return; }
    doRoll();
  }
  rollBtn.addEventListener('click', function (e) { e.currentTarget.blur(); humanRoll(); });
  dieEl.addEventListener('click', function (e) { e.currentTarget.blur(); humanRoll(); });
  canvas.addEventListener('pointerdown', function () { humanRoll(); });

  document.addEventListener('keydown', function (e) {
    if (e.code === 'Escape' && fsElement()) return; // Esc esce dal fullscreen, niente pausa
    if (!playing) return;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (panelOpen) { if (mode !== 'online') hidePanel(); }
      else pauseGame();
      return;
    }
    if (panelOpen || paused) return;
    if (e.code === 'KeyM') { toggleSound(); return; }
    if ((e.code === 'Space' || e.code === 'Enter') &&
        !(document.activeElement && document.activeElement.tagName === 'BUTTON')) {
      e.preventDefault();
      humanRoll();
    }
  });

  /* ---------- continue save (local modes only) ---------- */
  function saveContinue() {
    if (mode === 'online' || !S) return;
    if (S.over) { store('save', null); updateContinue(); return; }
    store('save', { mode: mode, rivals: rivals, S: S });
  }
  function updateContinue() {
    var sv = store('save');
    var ok = sv && sv.S && !sv.S.over && (sv.mode === 'cpu' || sv.mode === 'duo');
    continueBtn.classList.toggle('hidden', !ok);
    if (ok) {
      continueBtn.textContent = 'Continue game · ' +
        sv.S.pos.map(function (p, i) { return PMARK[i] + ' ' + (p || 'start'); }).join('  ');
    }
  }

  /* ---------- panels / screens ---------- */
  function showPanel(eyebrow, title, text, primary, pf, secondary, sf) {
    $('ov-title').textContent = eyebrow;
    $('ov-name').textContent = title;
    $('ov-text').textContent = text;
    var p = $('ov-primary'), s = $('ov-secondary');
    p.textContent = primary; s.textContent = secondary;
    primaryFn = pf; secondaryFn = sf;
    /* pp-sec-dup: niente secondo pulsante uguale al primo */
    document.getElementById('ov-secondary').style.display = (!secondary || secondary === primary) ? 'none' : '';
    overlayEl.classList.remove('hidden');
    panelOpen = true;
    p.focus({ preventScroll: true });
  }
  function hidePanel() { overlayEl.classList.add('hidden'); panelOpen = false; paused = false; }
  $('ov-primary').addEventListener('click', function (e) { e.currentTarget.blur(); sClick(); if (primaryFn) primaryFn(); });
  $('ov-secondary').addEventListener('click', function (e) { e.currentTarget.blur(); sClick(); if (secondaryFn) secondaryFn(); });

  function gameOverPanel() {
    var v = view();
    if (!v || !v.over) return;
    var w = v.winner;
    var title = mode === 'duo' ? nameFor(w) + ' wins'
      : w === myPawn() ? 'You reached 100!'
      : mode === 'cpu' ? nameFor(w) + ' wins the race'
      : 'Rival wins the race';
    var text = 'Final squares: ' + v.pos.map(function (p, i) {
      return PMARK[i] + ' ' + nameFor(i) + ' ' + p;
    }).join(' · ') + '.\n' + nameFor(w) + ' rolled ' + v.rolls[w] + ' times, climbed ' +
      v.ladders[w] + ' ladders and met ' + v.snakes[w] + ' snakes.';
    if (mode === 'cpu') {
      text += '\nWins ' + (store('wins') || 0) + ' · Games ' + (store('played') || 0);
    }
    showPanel('Game over', title, text,
      mode === 'online' ? 'Rematch' : 'Play again',
      mode === 'online' ? requestRematch : function () { startLocal(mode); },
      'Main menu', openMenu);
  }
  function pauseGame() {
    if (!playing || panelOpen) return;
    var v = view();
    if (!v || v.over) return;
    var squares = v.pos.map(function (p, i) {
      return PMARK[i] + ' ' + nameFor(i) + ' ' + (p || 'start');
    }).join(' · ');
    if (mode === 'online') {
      showPanel('Paused', 'Snakes and Ladders',
        'Online games keep going — your rival can still roll.\n' + squares,
        'Resume', hidePanel, 'Leave game', openMenu);
    } else {
      paused = true;
      showPanel('Paused', 'Snakes and Ladders', squares + '\n' + nameFor(v.turn) + ' to roll.',
        'Resume', hidePanel, 'Main menu', openMenu);
    }
  }
  function showStage() {
    startEl.classList.add('hidden');
    stageEl.classList.remove('hidden');
    hudEl.classList.remove('hidden');
    pauseBtn.classList.remove('hidden');
    hidePanel();
  }
  function startLocal(m) {
    leaveOnline();
    mode = m; playing = true; paused = false; counted = false; timers = [];
    busy = false; anim = null; localLock = false;
    store('players', rivals); store('exact', exactChoice);
    S = newState(m === 'duo' ? 2 : rivals + 2, exactChoice);
    if (m === 'cpu') store('played', (store('played') || 0) + 1);
    dieFace = 6;
    showStage();
    resetVisual(S);
    saveContinue(); render();
    resultEl.textContent = m === 'duo'
      ? 'Player 1 ● rolls first. First to square 100 wins.'
      : 'You roll first. Ladders up, snakes down — good luck!';
  }
  function continueGame() {
    var sv = store('save');
    if (!sv || !sv.S) return;
    leaveOnline();
    mode = sv.mode; rivals = sv.rivals || 0;
    S = sv.S;
    playing = true; paused = false; counted = false; timers = [];
    busy = false; anim = null; localLock = false;
    dieFace = S.die || 6;
    syncSegs();
    showStage();
    resetVisual(S);
    render();
    resultEl.textContent = nameFor(S.turn) + ' to roll — first to square 100 wins.';
    if (isCpuTurn()) after(0.7, function () { if (isCpuTurn() && !paused) doRoll(); });
  }
  function openMenu() {
    leaveOnline();
    playing = false; paused = false; timers = []; busy = false; anim = null;
    hidePanel();
    stageEl.classList.add('hidden'); hudEl.classList.add('hidden');
    pauseBtn.classList.add('hidden');
    updatePing();
    startEl.classList.remove('hidden');
    updateRecord(); updateContinue();
  }
  function updateRecord() {
    var wins = store('wins') || 0, played = store('played') || 0;
    recordEl.textContent = played ? 'Vs Computer — Wins ' + wins + ' · Games ' + played : '';
  }

  /* ---------- mini ping, bottom-left, online only ---------- */
  function updatePing() {
    var show = playing && mode === 'online' && pingRtt != null;
    pingEl.classList.toggle('hidden', !show);
    if (show) {
      var ms = Math.round(pingRtt);
      pingMs.textContent = ms + ' ms';
      pingEl.className = ms <= 150 ? '' : ms <= 400 ? 'warn' : 'bad';
    }
  }
  function pingSend(m) { if (room && !room.sendDirect(m, { reliable: true })) room.send(m.k, m); }
  function pingReceive(m) {
    if (!m || (m.k !== 'ping' && m.k !== 'pong')) return false;
    if (m.k === 'ping') { pingSend({ k: 'pong', t: m.t }); return true; }
    if (m.t) { var r = performance.now() - m.t; pingRtt = pingRtt == null ? r : pingRtt + (r - pingRtt) * 0.4; updatePing(); }
    return true;
  }

  /* ---------- online: host arbitrates the die (turn-based) ---------- */
  function snapshot() {
    return {
      seq: ++stateSeq, n: S.n, pos: S.pos, turn: S.turn, die: S.die,
      sixes: S.sixes, exact: S.exact, over: S.over, winner: S.winner,
      rolls: S.rolls, ladders: S.ladders, snakes: S.snakes,
      eventId: S.eventId, lastEvent: S.lastEvent, redSlot: redSlot
    };
  }
  function broadcast() { if (room) room.replaceState(snapshot()); }
  function sendIntent(m) {
    if (!room) return;
    localLock = true; render();
    if (!room.sendDirect(m, { reliable: true })) room.send(m.k, m);
  }
  function hostReceive(m) {
    if (!room || !room.isHost || !S) return;
    if (m.k === 'again') { againPeer = true; checkRematch(); return; }
    if (S.over || busy) return;
    var guestPawn = redSlot === 1 ? 0 : 1; // guest slot is 1
    if (S.turn !== guestPawn) return; // out of turn
    if (m.k === 'roll') doRoll();
  }
  function applySnapshot(snap) {
    if (!snap || snap.seq <= appliedSeq) return;
    if (room && room.isHost) { appliedSeq = snap.seq; return; }
    appliedSeq = snap.seq; G = snap; redSlot = snap.redSlot;
    if (snap.eventId < lastAnimated) lastAnimated = 0; // rematch: event ids restart
    if (!snap.over) { againMe = false; againPeer = false; if (panelOpen && !waitingShown) hidePanel(); }
    var ev = snap.lastEvent;
    if (ev && ev.id > lastAnimated) {
      // visual pawns still sit at the pre-roll squares; animate the event
      playEvent(ev, afterEvent);
    } else {
      localLock = false;
      resetVisual(snap);
      dieFace = snap.die || 6;
      render();
      if (!snap.over && snap.eventId === 0) {
        resultEl.textContent = myPawn() === 0
          ? 'New game — you are Red ● and roll first.'
          : 'New game — you are Blue ■, your rival rolls first.';
      }
      if (snap.over) after(reduced ? 0.3 : 0.9, gameOverPanel);
    }
  }
  function requestRematch() {
    againMe = true;
    if (room) {
      if (!room.sendDirect({ k: 'again' }, { reliable: true })) room.send('again', { k: 'again' });
    }
    showPanel('Game over', 'Rematch?', 'Waiting for your rival to accept the rematch… Colours swap.',
      'Waiting…', function () {}, 'Leave game', openMenu);
    checkRematch();
  }
  function checkRematch() {
    if (!room || !room.isHost || !againMe || !againPeer) return;
    againMe = false; againPeer = false;
    hidePanel(); counted = false; timers = []; busy = false; anim = null;
    redSlot = 1 - redSlot; lastAnimated = 0;
    S = newState(2, exactChoice);
    dieFace = 6;
    broadcast();
    resetVisual(S); render();
    resultEl.textContent = redSlot === 0
      ? 'New game — you are Red ● and roll first.'
      : 'New game — you are Blue ■, your rival rolls first.';
  }
  function startOnline(r) {
    room = r; mode = 'online'; mySlot = r.isHost ? 0 : 1;
    playing = true; paused = false; counted = false; timers = [];
    busy = false; anim = null; localLock = false; lastAnimated = 0;
    againMe = false; againPeer = false;
    stateSeq = 0; appliedSeq = 0; G = null; waitingShown = false;
    redSlot = 0; // host is Red in game one
    pingRtt = null; pingTimer = 0; updatePing();
    lastPeerSeen = performance.now(); lastPeerBeat = 0; beatTimer = 0;
    store('exact', exactChoice);
    showStage();
    if (r.isHost) {
      S = newState(2, exactChoice);
      dieFace = 6;
      broadcast();
      resetVisual(S); render();
      resultEl.textContent = 'You are Red ● and roll first. First to square 100 wins.';
    } else {
      S = null;
      resultEl.textContent = 'You are Blue ■. Waiting for the board…';
    }
    r.on('state', function (s) { lastPeerSeen = performance.now(); if (s) applySnapshot(s); });
    function onMsg(m) {
      if (!m || m.mine) return;
      lastPeerSeen = performance.now();
      var d = m.d || m;
      if (!d.k && m.type) d = { k: m.type };
      if (pingReceive(d)) return;
      hostReceive(d);
    }
    r.on('event', onMsg);
    r.on('direct-message', onMsg);
    r.on('players-data', function (all) {
      Object.keys(all || {}).forEach(function (uid) {
        if (uid !== r.uid && all[uid] && all[uid].t && all[uid].t !== lastPeerBeat) {
          lastPeerBeat = all[uid].t; lastPeerSeen = performance.now();
        }
      });
    });
    r.on('player-left', function () { leftAlone('Your rival left the game.'); });
    r.on('closed', function (ev) { if (ev && ev.reason !== 'left') leftAlone('The game was closed.'); });
  }
  function leftAlone(text) {
    if (!playing || mode !== 'online') return;
    showPanel('Online', 'Game over', text, 'Main menu', openMenu, 'Main menu', openMenu);
  }
  function leaveOnline() {
    pingRtt = null; updatePing();
    if (room) { var r = room; room = null; try { r.leave(); } catch (e) {} }
  }

  /* ---------- fullscreen: red button in the game, also in the menu ----------
     Safari iPhone has no element fullscreen: button hidden. If the
     request is refused (iframe without allowfullscreen) it hides. */
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function fsSupported() {
    var el = document.documentElement;
    return !!((document.fullscreenEnabled || document.webkitFullscreenEnabled) &&
              (el.requestFullscreen || el.webkitRequestFullscreen));
  }
  function syncFs() { btnFs.setAttribute('aria-label', fsElement() ? 'Exit fullscreen' : 'Enter fullscreen'); }
  if (!fsSupported()) btnFs.classList.add('hidden');
  document.addEventListener('fullscreenchange', syncFs);
  document.addEventListener('webkitfullscreenchange', syncFs);
  btnFs.addEventListener('click', function (e) {
    e.currentTarget.blur(); sClick();
    try {
      var pr;
      if (fsElement()) pr = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen();
      else {
        var el = document.documentElement;
        pr = el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen();
      }
      if (pr && pr.catch) pr.catch(function () { btnFs.classList.add('hidden'); });
    } catch (err) { btnFs.classList.add('hidden'); }
  });

  /* ---------- start screen wiring ---------- */
  function segGroup(selector, attr, apply) {
    document.querySelectorAll(selector).forEach(function (b) {
      b.addEventListener('click', function () {
        apply(+b.dataset[attr]); sClick(); syncSegs(); b.blur();
      });
    });
  }
  function syncSegs() {
    document.querySelectorAll('.seg-btn.riv').forEach(function (b) {
      var on = +b.dataset.rivals === rivals;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    });
    document.querySelectorAll('.seg-btn.fin').forEach(function (b) {
      var on = +b.dataset.exact === exactChoice;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    });
  }
  segGroup('.seg-btn.riv', 'rivals', function (v) { rivals = v; store('players', v); });
  segGroup('.seg-btn.fin', 'exact', function (v) { exactChoice = v; store('exact', v); });
  $('btn-cpu').addEventListener('click', function (e) { e.currentTarget.blur(); sClick(); startLocal('cpu'); });
  $('btn-duo').addEventListener('click', function (e) { e.currentTarget.blur(); sClick(); startLocal('duo'); });
  continueBtn.addEventListener('click', function (e) { e.currentTarget.blur(); sClick(); continueGame(); });
  $('btn-online').addEventListener('click', function (e) {
    e.currentTarget.blur(); sClick();
    if (!window.PewPlayLobby) return;
    window.PewPlayLobby.open({ game: GAME_ID, max: 2, title: 'Play online', gameTitle: 'Snakes and Ladders', onReady: startOnline, onCancel: openMenu });
  });
  $('btn-pause').addEventListener('click', function (e) { e.currentTarget.blur(); pauseGame(); });
  var soundBtn = $('btn-sound');
  function syncSound() {
    soundBtn.setAttribute('aria-pressed', String(!muted));
    soundBtn.setAttribute('aria-label', muted ? 'Sound off' : 'Sound on');
  }
  function toggleSound() {
    muted = !muted; store('muted', muted); syncSound();
    if (!muted) sClick();
  }
  soundBtn.addEventListener('click', function (e) { e.currentTarget.blur(); toggleSound(); });
  syncSegs(); syncSound(); updateRecord(); updateContinue(); renderDie();

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      hiddenSince = performance.now();
      if (playing && mode !== 'online' && !panelOpen) pauseGame();
    } else hiddenSince = 0;
  });
  window.addEventListener('pagehide', leaveOnline);
  window.addEventListener('resize', function () { if (playing) drawBoard(); });

  /* ---------- main loop: timers, animation, online heartbeat ---------- */
  var last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (playing && (!paused || mode === 'online')) {
      for (var i = timers.length - 1; i >= 0; i--) {
        timers[i].t -= dt;
        if (timers[i].t <= 0) { var fn = timers[i].fn; timers.splice(i, 1); fn(); }
      }
      stepAnim(dt);
    }
    if (mode === 'online' && room && playing) {
      pingTimer -= dt;
      if (pingTimer <= 0) { pingTimer = 2; pingSend({ k: 'ping', t: performance.now() }); }
      beatTimer -= dt;
      if (beatTimer <= 0) { beatTimer = 2; try { room.setMine({ t: Date.now() }); } catch (e) {} }
      var v = view();
      var silent = (now - lastPeerSeen) / 1000;
      if (silent > 30 && v && !v.over) { leftAlone('Your rival lost the connection or closed the game.'); lastPeerSeen = now; }
      else if (silent > 9 && !panelOpen && v && !v.over && !waitingShown) {
        waitingShown = true;
        showPanel('Online', 'Waiting…', 'Waiting for your rival…', 'Keep waiting', hidePanel, 'Leave game', openMenu);
      }
      if (silent <= 9) waitingShown = false;
      if (hiddenSince && now - hiddenSince > 15000) openMenu();
    }
  }
  requestAnimationFrame(frame);
})();
