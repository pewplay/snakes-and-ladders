// ================================================================
//  SNAKES AND LADDERS — PewPlay
//  @bg #2a3a1a
//  @accent #f2b632
//  @files art.js
//  Il gioco dell'oca con scale e serpenti su un tabellone di cartone
//  illustrato: dado in legno, pedine tornite, scale che fanno salire
//  e serpenti a scaglie che fanno scendere. Da 2 a 4 giocatori.
// ================================================================
(function () {
  'use strict';
  const { clamp, sfx, store, lerp, rand } = PP;
  const A = PP.art;
  const GAME_ID = 'snakes-and-ladders';
  const LADDERS = { 3: 22, 8: 30, 20: 41, 28: 55, 36: 57, 50: 69, 63: 81, 71: 92, 80: 99 };
  const SNAKES = { 17: 4, 32: 10, 48: 26, 62: 18, 66: 45, 76: 58, 88: 67, 95: 73, 97: 78 };
  const PCOL = ['#e84a3a', '#2f7de1', '#f2b632', '#3aa860'];
  const PNAME = ['You', 'Ruby', 'Sky', 'Leaf'];
  const SNAKE_COL = [['#4a9a3a', '#f2d24a'], ['#c84a2a', '#3a2a1a'], ['#3a6ac8', '#f2f2e8'], ['#8a4ac8', '#f2b632'], ['#2a8a7a', '#e8e0c0']];

  let players = 1, exact = 0, frozen = false;
  let G = null, geo = {};

  function newGame() {
    const n = players + 2;
    G = { n, pos: new Array(n).fill(0), anim: new Array(n).fill(0).map(() => ({ x: 0, y: 0, hop: 0 })), turn: 0, phase: 'roll', die: 6, rollT: 0, path: [], stepT: 0, msg: '', msgT: 0, rolls: 0, ladders: 0, snakes: 0, over: false, cpuT: 0.9, sixes: 0 };
    for (let i = 0; i < n; i++) { const p = cellXY(0, i); G.anim[i].x = p.x; G.anim[i].y = p.y; }
  }
  function prep() { layout(); newGame(); }
  function start() { prep(); store.set('played', store.get('played', 0) + 1); }
  function say(t, c = '#fff', d = 1.3) { G.msg = t; G.msgT = d; G.msgCol = c; }

  function roll() {
    if (G.phase !== 'roll' || G.over) return;
    G.phase = 'rolling'; G.rollT = 0.7; sfx.noise(0.5, 0.06, 900);
    if (G.turn === 0) G.rolls++;
  }
  function afterRoll() {
    const v = G.die, p = G.pos[G.turn];
    let target = p + v;
    G.path = [];
    if (target > 100) {
      if (exact) { const back = target - 100; for (let k = p + 1; k <= 100; k++) G.path.push(k); for (let k = 99; k >= 100 - back; k--) G.path.push(k); target = 100 - back; }
      else { target = 100; for (let k = p + 1; k <= 100; k++) G.path.push(k); }
    } else for (let k = p + 1; k <= target; k++) G.path.push(k);
    G.phase = 'move'; G.stepT = 0.15;
  }
  function land() {
    const i = G.turn, c = G.pos[i];
    if (LADDERS[c]) { G.slide = { from: c, to: LADDERS[c], t: 0, kind: 'ladder' }; G.phase = 'slide'; say(i === 0 ? 'Up the ladder!' : `${PNAME[i]} climbs a ladder`, '#c8f0a0'); sfx.tone(520, 0.08, 'triangle', 0.1); sfx.tone(780, 0.12, 'triangle', 0.1); if (i === 0) G.ladders++; return; }
    if (SNAKES[c]) { G.slide = { from: c, to: SNAKES[c], t: 0, kind: 'snake' }; G.phase = 'slide'; say(i === 0 ? 'Sssnake! Down you go' : `${PNAME[i]} meets a snake`, '#ffb0a0'); sfx.tone(300, 0.4, 'sawtooth', 0.06); if (i === 0) G.snakes++; return; }
    if (c === 100) return win(i);
    nextTurn();
  }
  function nextTurn() {
    // un sei fa tirare di nuovo
    if (G.die === 6 && G.sixes < 2) { G.sixes++; say(G.turn === 0 ? 'Six! Roll again' : `${PNAME[G.turn]} rolled a six`, '#ffe08a', 1); }
    else { G.sixes = 0; G.turn = (G.turn + 1) % G.n; }
    G.phase = 'roll'; G.cpuT = 0.8;
  }
  function win(i) {
    G.over = true; G.winner = i; G.phase = 'done';
    if (i === 0) { store.set('wins', store.get('wins', 0) + 1); sfx.win(); } else sfx.lose();
    PP.burst(geo.W / 2, geo.H / 2, PCOL, 50, 320, 4, 1.2, 300);
    PP.game.overDelay = 1400;
    PP.result({ title: i === 0 ? 'You reached 100!' : `${PNAME[i]} wins the race`, score: G.rolls, label: 'rolls', record: false, stats: [{ label: 'Ladders climbed', value: G.ladders }, { label: 'Snakes met', value: G.snakes }] });
  }

  function update(dt) {
    if (!G) return;
    G.msgT -= dt;
    for (let i = 0; i < G.n; i++) { const a = G.anim[i]; a.hop = Math.max(0, a.hop - dt * 5); }
    if (frozen || G.over) return;
    if (G.phase === 'roll' && G.turn !== 0) { G.cpuT -= dt; if (G.cpuT <= 0) roll(); }
    if (G.phase === 'rolling') { G.rollT -= dt; G.die = 1 + Math.floor(Math.random() * 6); if (Math.random() < 0.3) sfx.noise(0.03, 0.04, 1500); if (G.rollT <= 0) { G.die = 1 + Math.floor(Math.random() * 6); sfx.tone(200, 0.06, 'square', 0.06); G.pause = 0.35; G.phase = 'shown'; } }
    if (G.phase === 'shown') { G.pause -= dt; if (G.pause <= 0) afterRoll(); }
    if (G.phase === 'move') {
      G.stepT -= dt;
      if (G.stepT <= 0) {
        if (!G.path.length) return land();
        G.pos[G.turn] = G.path.shift(); G.anim[G.turn].hop = 1; G.stepT = 0.2; sfx.tone(600 + G.pos[G.turn] * 3, 0.03, 'triangle', 0.05);
      }
    }
    if (G.phase === 'slide') { G.slide.t += dt / (G.slide.kind === 'snake' ? 1.1 : 0.8); if (G.slide.t >= 1) { G.pos[G.turn] = G.slide.to; G.slide = null; if (G.pos[G.turn] === 100) return win(G.turn); nextTurn(); } }
    // posizione animata delle pedine
    for (let i = 0; i < G.n; i++) {
      const a = G.anim[i]; let p;
      if (G.slide && i === G.turn) p = slidePos(G.slide); else p = cellXY(G.pos[i], i);
      a.x = lerp(a.x, p.x, G.slide && i === G.turn ? 1 : Math.min(1, dt * 14)); a.y = lerp(a.y, p.y, G.slide && i === G.turn ? 1 : Math.min(1, dt * 14));
    }
  }

  // ── GEOMETRIA ───────────────────────────────────
  function layout() {
    const W = PP.W, H = PP.H, land = W > H * 1.1;
    const S = Math.min(land ? H - 30 : W - 20, land ? W - 260 : H - 200);
    const bx = land ? 20 + (W - 240 - S) / 2 : (W - S) / 2, by = land ? (H - S) / 2 : 70;
    geo = { W, H, land, S, bx, by, c: S / 10, panel: land ? { x: bx + S + 20, y: Math.max(by, 58), w: W - (bx + S + 20) - 14 } : { x: 14, y: by + S + 14, w: W - 28 } };
  }
  function cellCenter(n) {
    // n 1..100, serpentina dal basso a sinistra
    const k = n - 1, row = Math.floor(k / 10), col = row % 2 ? 9 - (k % 10) : k % 10;
    return { x: geo.bx + (col + 0.5) * geo.c, y: geo.by + geo.S - (row + 0.5) * geo.c };
  }
  function cellXY(n, i) {
    if (n === 0) return geo.bx > geo.c * 1.1 ? { x: geo.bx - geo.c * 0.6, y: geo.by + geo.S - geo.c * (0.3 + i * 0.45) } : { x: geo.bx + geo.c * (0.3 + i * 0.45), y: geo.by + geo.S + geo.c * 0.55 };
    const c = cellCenter(n), same = G.pos.map((p, j) => (p === n ? j : -1)).filter(j => j >= 0), k = same.indexOf(i), m = same.length;
    const off = m > 1 ? geo.c * 0.2 : 0, a = (k / m) * Math.PI * 2;
    return { x: c.x + Math.cos(a) * off, y: c.y + Math.sin(a) * off };
  }
  function ladderEnds(a, b) { const p = cellCenter(a), q = cellCenter(b); return { p, q }; }
  function snakeCurve(a, b, k) {
    const p = cellCenter(a), q = cellCenter(b), dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L, w = geo.c * (0.9 + (k % 3) * 0.3) * (k % 2 ? 1 : -1);
    return { p, q, c1: { x: p.x + dx * 0.3 + nx * w, y: p.y + dy * 0.3 + ny * w }, c2: { x: p.x + dx * 0.7 - nx * w, y: p.y + dy * 0.7 - ny * w } };
  }
  const bez = (s, t) => { const u = 1 - t; return { x: u * u * u * s.p.x + 3 * u * u * t * s.c1.x + 3 * u * t * t * s.c2.x + t * t * t * s.q.x, y: u * u * u * s.p.y + 3 * u * u * t * s.c1.y + 3 * u * t * t * s.c2.y + t * t * t * s.q.y }; };
  function slidePos(s) {
    const e = s.kind === 'ladder' ? PP.easeInOut ? PP.easeInOut(s.t) : s.t : s.t;
    if (s.kind === 'ladder') { const { p, q } = ladderEnds(s.from, s.to); return { x: lerp(p.x, q.x, e), y: lerp(p.y, q.y, e) }; }
    const k = Object.keys(SNAKES).indexOf(String(s.from)); return bez(snakeCurve(s.from, s.to, k), e);
  }

  // ── DISEGNO ─────────────────────────────────────
  function boardSprite(c, S) {
    const cs = S / 10, cols = ['#f7e7c0', '#f2c98a', '#f7e7c0', '#a8d8a0', '#f7e7c0', '#9cc8ec', '#f7e7c0', '#f2a8a0'];
    for (let n = 1; n <= 100; n++) {
      const k = n - 1, row = Math.floor(k / 10), col = row % 2 ? 9 - (k % 10) : k % 10, x = col * cs, y = S - (row + 1) * cs;
      c.fillStyle = (row + col) % 2 ? cols[(row * 3 + col) % 8 | 1] : '#f8ecd0'; c.fillRect(x, y, cs, cs);
      c.fillStyle = 'rgba(90,60,30,.55)'; c.font = `800 ${cs * 0.24}px Georgia, serif`; c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText(n, x + cs * 0.08, y + cs * 0.06);
    }
    c.fillStyle = A.pat(c, 'paper', { color: '#f0e0c0', scale: 0.9 }); c.globalAlpha = 0.45; c.fillRect(0, 0, S, S); c.globalAlpha = 1;
    c.strokeStyle = 'rgba(90,60,30,.25)'; c.lineWidth = 1; for (let i = 1; i < 10; i++) { c.beginPath(); c.moveTo(i * cs, 0); c.lineTo(i * cs, S); c.moveTo(0, i * cs); c.lineTo(S, i * cs); c.stroke(); }
    // stella sul 100
    const st = { x: cs * 0.5, y: cs * 0.55 }; c.fillStyle = '#f2b632'; c.beginPath(); for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5 - Math.PI / 2, r = k % 2 ? cs * 0.14 : cs * 0.32; c.lineTo(st.x + Math.cos(a) * r, st.y + Math.sin(a) * r); } c.fill();
    // bordo usurato
    const v = c.createRadialGradient(S / 2, S / 2, S * 0.4, S / 2, S / 2, S * 0.75); v.addColorStop(0, 'rgba(120,80,30,0)'); v.addColorStop(1, 'rgba(120,80,30,.3)'); c.fillStyle = v; c.fillRect(0, 0, S, S);
  }
  function ladder(ctx, a, b) {
    const { p, q } = ladderEnds(a, b), dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L, w = geo.c * 0.2;
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = geo.c * 0.1; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(p.x + nx * w * s + 3, p.y + ny * w * s + 4); ctx.lineTo(q.x + nx * w * s + 3, q.y + ny * w * s + 4); ctx.stroke(); }
    const steps = Math.floor(L / (geo.c * 0.32));
    ctx.strokeStyle = '#9a6a34'; ctx.lineWidth = geo.c * 0.06;
    for (let k = 1; k < steps; k++) { const t = k / steps, x = p.x + dx * t, y = p.y + dy * t; ctx.beginPath(); ctx.moveTo(x - nx * w, y - ny * w); ctx.lineTo(x + nx * w, y + ny * w); ctx.stroke(); }
    for (const s of [-1, 1]) { const g = ctx.createLinearGradient(p.x, p.y, q.x, q.y); g.addColorStop(0, '#b8844a'); g.addColorStop(1, '#8a5a2a'); ctx.strokeStyle = g; ctx.lineWidth = geo.c * 0.085; ctx.beginPath(); ctx.moveTo(p.x + nx * w * s, p.y + ny * w * s); ctx.lineTo(q.x + nx * w * s, q.y + ny * w * s); ctx.stroke(); ctx.strokeStyle = 'rgba(255,230,180,.45)'; ctx.lineWidth = geo.c * 0.02; ctx.beginPath(); ctx.moveTo(p.x + nx * w * s - nx * 1.5, p.y + ny * w * s - ny * 1.5); ctx.lineTo(q.x + nx * w * s - nx * 1.5, q.y + ny * w * s - ny * 1.5); ctx.stroke(); }
    ctx.restore();
  }
  function snake(ctx, a, b, k) {
    const s = snakeCurve(a, b, k), [c1, c2] = SNAKE_COL[k % SNAKE_COL.length], N = 60, w0 = geo.c * 0.2;
    const pts = []; for (let i = 0; i <= N; i++) pts.push(bez(s, i / N));
    // corpo: contorno unico che si assottiglia verso la coda, con ombra, luce e macchie
    const rad = t => w0 * (0.3 + 0.7 * Math.sin(Math.min(1, (1 - t) * 1.15 + 0.12) * Math.PI / 2));
    const edge = (side, dx, dy) => pts.map((p, i) => { const q = pts[Math.min(N, i + 1)], o = pts[Math.max(0, i - 1)], tx = q.x - o.x, ty = q.y - o.y, l = Math.hypot(tx, ty) || 1, r = rad(i / N) * side; return { x: p.x - ty / l * r + dx, y: p.y + tx / l * r + dy }; });
    const body = (dx, dy) => { const L = edge(1, dx, dy), R = edge(-1, dx, dy).reverse(); ctx.beginPath(); L.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); const tail = pts[N]; ctx.lineTo(tail.x + dx, tail.y + dy); R.forEach(p => ctx.lineTo(p.x, p.y)); ctx.closePath(); };
    ctx.fillStyle = 'rgba(0,0,0,.2)'; body(3, 4); ctx.fill();
    ctx.fillStyle = A.shade(c1, -0.22); body(0, 0); ctx.fill();
    ctx.save(); body(0, 0); ctx.clip();
    ctx.strokeStyle = c1; ctx.lineCap = 'round';
    for (let i = 0; i < N; i++) { ctx.lineWidth = rad(i / N) * 1.3; ctx.beginPath(); ctx.moveTo(pts[i].x - 1, pts[i].y - 1); ctx.lineTo(pts[i + 1].x - 1, pts[i + 1].y - 1); ctx.stroke(); }
    ctx.strokeStyle = A.alpha(A.shade(c1, 0.45), 0.7);
    for (let i = 0; i < N; i++) { ctx.lineWidth = rad(i / N) * 0.35; ctx.beginPath(); ctx.moveTo(pts[i].x - rad(i / N) * 0.35, pts[i].y - rad(i / N) * 0.4); ctx.lineTo(pts[i + 1].x - rad(i / N) * 0.35, pts[i + 1].y - rad(i / N) * 0.4); ctx.stroke(); }
    for (let i = 4; i < N - 2; i += 5) { const p = pts[i], r = rad(i / N), ang = Math.atan2(pts[i + 1].y - p.y, pts[i + 1].x - p.x); ctx.fillStyle = A.alpha(c2, 0.85); ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 0.55, r * 0.38, ang, 0, 7); ctx.fill(); }
    ctx.restore();
    // testa
    const h = pts[0], h2 = pts[3], ang = Math.atan2(h.y - h2.y, h.x - h2.x), r = w0 * 1.25;
    ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(ang);
    ctx.fillStyle = A.shade(c1, -0.05); ctx.beginPath(); ctx.ellipse(r * 0.2, 0, r * 1.1, r * 0.85, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#d83030'; ctx.lineWidth = Math.max(1.2, r * 0.1); ctx.beginPath(); ctx.moveTo(r * 1.2, 0); ctx.lineTo(r * 1.7, 0); ctx.lineTo(r * 1.95, -r * 0.2); ctx.moveTo(r * 1.7, 0); ctx.lineTo(r * 1.95, r * 0.2); ctx.stroke();
    for (const sy of [-1, 1]) { ctx.fillStyle = '#fffbe8'; ctx.beginPath(); ctx.arc(r * 0.45, sy * r * 0.42, r * 0.26, 0, 7); ctx.fill(); ctx.fillStyle = '#1a1a1a'; ctx.beginPath(); ctx.arc(r * 0.52, sy * r * 0.42, r * 0.13, 0, 7); ctx.fill(); }
    ctx.restore();
  }
  function pawn(ctx, x, y, col, s, hop) {
    y -= Math.sin(hop * Math.PI) * s * 0.8;
    A.shadow(ctx, x, y + s * 0.5 + Math.sin(hop * Math.PI) * s * 0.8, s * 0.45, s * 0.16, 0.4);
    const g = ctx.createLinearGradient(x - s * 0.4, 0, x + s * 0.4, 0); g.addColorStop(0, A.shade(col, -0.3)); g.addColorStop(0.4, A.shade(col, 0.25)); g.addColorStop(1, A.shade(col, -0.4));
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - s * 0.42, y + s * 0.5); ctx.quadraticCurveTo(x - s * 0.4, y + s * 0.2, x - s * 0.16, y + s * 0.05); ctx.lineTo(x - s * 0.12, y - s * 0.2); ctx.lineTo(x + s * 0.12, y - s * 0.2); ctx.lineTo(x + s * 0.16, y + s * 0.05); ctx.quadraticCurveTo(x + s * 0.4, y + s * 0.2, x + s * 0.42, y + s * 0.5); ctx.closePath(); ctx.fill();
    A.ball(ctx, x, y - s * 0.38, s * 0.26, col, { light: 0.5 });
  }
  function die(ctx, x, y, s, v, spin) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(spin);
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.roundRect(-s / 2 + 3, -s / 2 + 5, s, s, s * 0.18); ctx.fill();
    const g = ctx.createLinearGradient(-s / 2, -s / 2, s / 2, s / 2); g.addColorStop(0, '#f2dcae'); g.addColorStop(1, '#c89a5a');
    ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(-s / 2, -s / 2, s, s, s * 0.18); ctx.fill();
    ctx.fillStyle = A.pat(ctx, 'wood', { color: '#d8b07a', scale: 0.3 }); ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.roundRect(-s / 2, -s / 2, s, s, s * 0.18); ctx.fill(); ctx.globalAlpha = 1;
    const P = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] }[v];
    for (const [px, py] of P) { ctx.fillStyle = '#3a2210'; ctx.beginPath(); ctx.arc(px * s * 0.26, py * s * 0.26, s * 0.085, 0, 7); ctx.fill(); }
    ctx.restore();
  }
  function draw(ctx, W, H) {
    if (!G) prep();
    layout();
    ctx.fillStyle = '#2a3a1a'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = A.pat(ctx, 'wood', { color: '#5a3a20', scale: 1.1, rings: 0.3 }); ctx.fillRect(0, 0, W, H);
    A.vignette(ctx, W, H, 0.55);
    const { bx, by, S } = geo;
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 10; ctx.fillStyle = '#7a1e1e'; ctx.fillRect(bx - 10, by - 10, S + 20, S + 20); ctx.restore();
    ctx.fillStyle = A.pat(ctx, 'leather', { color: '#8a2a22', scale: 0.6 }); ctx.fillRect(bx - 10, by - 10, S + 20, S + 20);
    A.drawSprite(ctx, 'slboard', bx, by, S, S, boardSprite);
    for (const [a, b] of Object.entries(LADDERS)) ladder(ctx, +a, b);
    Object.entries(SNAKES).forEach(([a, b], k) => snake(ctx, +a, b, k));
    // pedine: prima quelle più in alto
    const order = [...Array(G.n).keys()].sort((a, b) => G.anim[a].y - G.anim[b].y);
    for (const i of order) pawn(ctx, G.anim[i].x, G.anim[i].y, PCOL[i], geo.c * 0.55, G.anim[i].hop);
    // pannello giocatori e dado
    const P = geo.panel, land = geo.land;
    for (let i = 0; i < G.n; i++) {
      const x = land ? P.x : P.x + (i % 2) * (P.w / 2), y = land ? P.y + i * 46 : P.y + Math.floor(i / 2) * 36, w = land ? P.w : P.w / 2 - 6;
      A.panel(ctx, x, y, w, land ? 38 : 30, 10, i === G.turn && !G.over ? '#3a2a1a' : '#241a10', { depth: 2 });
      if (i === G.turn && !G.over) { ctx.strokeStyle = PCOL[i]; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(x + 1, y + 1, w - 2, (land ? 38 : 30) - 2, 9); ctx.stroke(); }
      ctx.fillStyle = PCOL[i]; ctx.beginPath(); ctx.arc(x + 16, y + (land ? 19 : 15), 7, 0, 7); ctx.fill();
      PP.text(PNAME[i], x + 30, y + (land ? 19 : 15), 13, '#fff', 'left', 800);
      PP.text(G.pos[i] ? `${G.pos[i]}` : 'start', x + w - 12, y + (land ? 19 : 15), 13, '#ffe8b0', 'right', 900);
    }
    const dx = land ? P.x + P.w / 2 : W / 2, dy = land ? P.y + G.n * 46 + 60 : P.y + Math.ceil(G.n / 2) * 36 + 46, ds = Math.min(70, geo.c * 1.1);
    const spin = G.phase === 'rolling' ? Math.sin(PP.time * 30) * 0.5 : 0;
    die(ctx, dx, dy, ds, G.die, spin);
    G.dieRect = { x: dx - ds, y: dy - ds, w: ds * 2, h: ds * 2 };
    const myRoll = G.phase === 'roll' && G.turn === 0 && !G.over;
    if (myRoll) { ctx.strokeStyle = 'rgba(242,182,50,.9)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(dx - ds / 2 - 8, dy - ds / 2 - 8, ds + 16, ds + 16, 14); ctx.stroke(); PP.text('Tap to roll', dx, dy + ds / 2 + 20, 13, '#ffe8b0', 'center', 850); }
    else if (!G.over && G.turn !== 0) PP.text(`${PNAME[G.turn]}'s turn`, dx, dy + ds / 2 + 20, 12, 'rgba(255,240,210,.7)', 'center', 750);
    if (G.msgT > 0) { ctx.globalAlpha = clamp(G.msgT * 2, 0, 1); A.panel(ctx, bx + S / 2 - 140, by + S / 2 - 24, 280, 48, 12, '#241a10', { depth: 3 }); PP.text(G.msg, bx + S / 2, by + S / 2, 17, G.msgCol, 'center', 900); ctx.globalAlpha = 1; }
    PP.drawFx();
  }

  function pointerDown(p) {
    if (!G || frozen) return;
    if (G.phase === 'roll' && G.turn === 0) roll();
  }
  function keyDown(code) { if ((code === 'Space' || code === 'Enter') && G && G.phase === 'roll' && G.turn === 0) roll(); }

  function demo(n) {
    players = n === 2 ? 1 : 2; start(); frozen = true;
    if (n === 1) { G.pos = [27, 45, 61, 12]; G.die = 4; G.turn = 0; }
    else if (n === 2) { G.pos = [63, 58, 70]; G.slide = { from: 63, to: 81, t: 0.55, kind: 'ladder' }; G.turn = 0; G.phase = 'slide'; G.die = 3; G.msg = 'Up the ladder!'; G.msgT = 99; G.msgCol = '#c8f0a0'; }
    else { G.pos = [94, 88, 77, 99]; G.turn = 1; G.slide = { from: 88, to: 67, t: 0.4, kind: 'snake' }; G.phase = 'slide'; G.die = 5; }
    for (let i = 0; i < G.n; i++) { const p = G.slide && i === G.turn ? slidePos(G.slide) : cellXY(G.pos[i], i); G.anim[i].x = p.x; G.anim[i].y = p.y; }
  }
  function icon(c, S) {
    const g2 = geo; geo = { bx: 0, by: 0, S, c: S / 4 };
    c.fillStyle = '#f7e7c0'; c.fillRect(0, 0, S, S);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) { c.fillStyle = ['#a8d8a0', '#f2c98a', '#9cc8ec', '#f2a8a0'][(i + j * 2) % 4]; c.fillRect(i * S / 4, j * S / 4, S / 4, S / 4); }
    // scala e serpente in miniatura
    c.strokeStyle = '#9a6a34'; c.lineWidth = S * 0.035; c.lineCap = 'round';
    for (const s of [-1, 1]) { c.beginPath(); c.moveTo(S * 0.2 + s * S * 0.06, S * 0.9); c.lineTo(S * 0.45 + s * S * 0.06, S * 0.1); c.stroke(); }
    for (let k = 1; k < 7; k++) { const t = k / 7; c.beginPath(); c.moveTo(S * (0.14 + 0.25 * t), S * (0.9 - 0.8 * t)); c.lineTo(S * (0.26 + 0.25 * t), S * (0.9 - 0.8 * t)); c.stroke(); }
    geo = { bx: 0, by: 0, S, c: S / 10 * 2.2 };
    const s = { p: { x: S * 0.78, y: S * 0.15 }, c1: { x: S * 1.0, y: S * 0.4 }, c2: { x: S * 0.5, y: S * 0.6 }, q: { x: S * 0.75, y: S * 0.92 } };
    const N = 40; for (let i = N; i >= 0; i--) { const p = bez(s, i / N), r = S * 0.06 * (0.4 + 0.6 * (1 - i / N)); c.fillStyle = i % 6 === 2 ? '#f2d24a' : '#4a9a3a'; c.beginPath(); c.arc(p.x, p.y, r, 0, 7); c.fill(); }
    c.fillStyle = '#fff'; c.beginPath(); c.arc(S * 0.76, S * 0.13, S * 0.02, 0, 7); c.arc(S * 0.81, S * 0.14, S * 0.02, 0, 7); c.fill();
    geo = g2;
  }

  PP.run({
    id: GAME_ID,
    title: 'Snakes and Ladders',
    intro: 'Roll the wooden die and race your pawn to square 100.\nLadders lift you up, snakes slide you down, and a six lets you roll again.',
    stats: () => [{ label: 'Wins', value: store.get('wins', 0), hi: true }, { label: 'Games', value: store.get('played', 0) }],
    choices: () => [
      { label: 'Players', style: 'cards', value: players, onChange: i => { players = i; PP.showMain(); }, options: [{ label: '2 players', desc: 'You against Ruby' }, { label: '3 players', desc: 'Add Sky to the race' }, { label: '4 players', desc: 'A full board with Leaf too' }] },
      { label: 'Finish', options: ['Any roll', 'Exact roll'], value: exact, onChange: i => { exact = i; PP.showMain(); }, descs: ['Reaching or passing 100 wins', 'Too high and you bounce back'] },
    ],
    playLabel: 'Start the race',
    pauseText: () => `You are on square ${G.pos[0] || 'start'}`,
    init() { players = store.get('players', 1); exact = store.get('exact', 0); },
    start() { frozen = false; store.set('players', players); store.set('exact', exact); start(); },
    update, draw, pointerDown, keyDown, demo, icon,
  });
})();
