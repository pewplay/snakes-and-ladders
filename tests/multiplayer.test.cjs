// Automated multiplayer test (two simulated remote users, relay path).
// Run: node tests/multiplayer.test.cjs [--delay ms] [--jitter ms] [--duplicate 0..1] [--seed n]
// See tests/README.md.
// snakes-and-ladders online relay, finto Firebase semantica RTDB vera, diretto off.
// Partita completa + rivincita doppio consenso (ospite accetta per primo, colori scambiati) giocata fino in fondo.
// Bot DOM: click #btn-roll sulla pagina col pulsante abilitato.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), http = require('http');
const root = path.join(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  fs.readFile(path.join(root, p), (e, d) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'text/plain' }); res.end(d); } });
});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const logs = [];
let errCount = 0;
function logErr(s) { errCount++; if (logs.length < 25) logs.push(s); }

(async () => {
  await new Promise(r => server.listen(0, r));
  const url = 'http://127.0.0.1:' + server.address().port + '/index.html';
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 900, height: 640 }, reducedMotion: 'reduce' });
  const fake = fs.readFileSync(path.join(__dirname, 'fake-firebase.js'), 'utf8');
  await ctx.addInitScript(() => {
    delete window.RTCPeerConnection;
    try { localStorage.setItem('snakes-and-ladders:muted', 'true'); localStorage.setItem('snakes-and-ladders:exact', '0'); } catch (e) {}
  });
  const __arg=(n,d)=>{const i=process.argv.indexOf('--'+n);return i>=0?+process.argv[i+1]:d;};
  await ctx.addInitScript(o=>{window.__FAKE_FB__=o;},{delay:__arg('delay',0),jitter:__arg('jitter',0),duplicate:__arg('duplicate',0),seed:__arg('seed',12345)});
  await ctx.route('https://www.gstatic.com/firebasejs/**', r => r.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body: fake }));
  async function mkPage(name) {
    const p = await ctx.newPage();
    p.on('console', m => { if ((m.type() === 'error' || m.type() === 'warning') && !/AudioContext/.test(m.text())) logErr(name + ' console.' + m.type() + ': ' + m.text()); });
    p.on('pageerror', e => logErr(name + ' PAGEERROR: ' + e.message + (e.stack ? ' | ' + e.stack.split('\n').slice(0, 3).join(' ') : '')));
    await p.goto(url);
    return p;
  }
  const host = await mkPage('HOST'), guest = await mkPage('GUEST');
  await sleep(500);
  await host.click('#btn-online');
  await host.waitForSelector('.ppl-btn.primary', { timeout: 20000 });
  await host.click('.ppl-btn.primary');
  await host.waitForSelector('.ppl-code', { timeout: 30000 });
  const code = (await host.$eval('.ppl-code', e => e.textContent)).trim();
  console.log('CODE', code);
  await guest.click('#btn-online');
  await guest.waitForSelector('.ppl-box .ppl-btn', { timeout: 20000 });
  const btns = await guest.$$('.ppl-box .ppl-btn');
  await btns[1].click();
  await guest.fill('.ppl-input', code);
  await guest.keyboard.press('Enter');
  await sleep(2500);

  const dom = p => p.evaluate(() => {
    const chips = [...document.querySelectorAll('#players .pchip')].map(c => c.textContent.trim());
    const squares = chips.map(c => { const m = c.match(/(\d+|start)\s*$/); return m ? (m[1] === 'start' ? 0 : +m[1]) : null; });
    return {
      turn: document.getElementById('hud-turn').textContent,
      mode: document.getElementById('hud-mode').textContent,
      chips, squares,
      result: document.getElementById('result').textContent,
      panel: !document.getElementById('overlay').classList.contains('hidden'),
      panelName: document.getElementById('ov-name').textContent,
      panelText: document.getElementById('ov-text').textContent,
      rollEnabled: !document.getElementById('btn-roll').disabled,
    };
  });
  const slim = d => JSON.stringify({ turn: d.turn, squares: d.squares, result: d.result, panel: d.panel, panelName: d.panelName, roll: d.rollEnabled });
  console.log('join HOST', slim(await dom(host)));
  console.log('join GUEST', slim(await dom(guest)));
  console.log('errors at join', errCount); logs.slice(0, 5).forEach(l => console.log(l));

  async function playMatch(label, timeoutMs) {
    const t0 = Date.now();
    let rolls = 0, firstRoller = null, stuck = 0, lastSig = '', ladders = 0, snakes = 0, sixes = 0;
    while (Date.now() - t0 < timeoutMs) {
      const h = await dom(host), g = await dom(guest);
      if (/Up the ladder/.test(h.result)) ladders = 1;
      if (/Snake!/.test(h.result)) snakes = 1;
      if (/Six — roll again/.test(h.result)) sixes = 1;
      if (h.panel && g.panel && /wins/.test(h.turn) && /wins/.test(g.turn)) {
        console.log(label, 'ms', Date.now() - t0, 'rolls', rolls, 'firstRoller', firstRoller,
          'ladderSeen', ladders, 'snakeSeen', snakes, 'sixSeen', sixes);
        console.log(label, 'HOST', slim(h), '|', h.panelName, '|', h.panelText.replace(/\n/g, ' / '));
        console.log(label, 'GUEST', slim(g), '|', g.panelName, '|', g.panelText.replace(/\n/g, ' / '));
        return { h, g, rolls, firstRoller };
      }
      const hTurn = !h.panel && h.rollEnabled;
      const gTurn = !g.panel && g.rollEnabled;
      if (hTurn || gTurn) {
        const page = hTurn ? host : guest;
        await page.click('#btn-roll').catch(e => console.log(label, 'click err', e.message));
        if (firstRoller === null) firstRoller = hTurn ? 'host' : 'guest';
        rolls++;
        if (rolls % 20 === 0) console.log(label, 'roll', rolls, 'HOST', h.turn, h.squares, '|| GUEST', g.turn, g.squares, 'errors', errCount);
        await sleep(250);
        continue;
      }
      const sig = JSON.stringify([h.turn, h.squares, h.rollEnabled, g.turn, g.squares, g.rollEnabled, h.panel, g.panel, h.result, g.result]);
      if (sig === lastSig) { if (++stuck > 200) { console.log(label, 'STUCK rolls', rolls, slim(h), slim(g)); return null; } }
      else { stuck = 0; lastSig = sig; }
      await sleep(150);
    }
    console.log(label, 'TIMEOUT rolls', rolls, slim(await dom(host)), slim(await dom(guest)));
    return null;
  }

  const m1 = await playMatch('match1', 480000);
  let m2 = null, rematchStarted = false;
  if (m1) {
    await guest.click('#ov-primary'); // guest accepts first
    await sleep(800);
    const gWait = await dom(guest);
    console.log('rematch guest waiting panel:', gWait.panel, '|', gWait.panelName, '|', gWait.panelText.replace(/\n/g, ' / '));
    await host.click('#ov-primary');
    for (let i = 0; i < 80 && !rematchStarted; i++) {
      const h = await dom(host), g = await dom(guest);
      rematchStarted = !h.panel && !g.panel
        && JSON.stringify(h.squares) === '[0,0]' && JSON.stringify(g.squares) === '[0,0]'
        && g.rollEnabled && !h.rollEnabled
        && /you are Red/.test(g.result) && /you are Blue/.test(h.result);
      if (!rematchStarted) await sleep(300);
    }
    console.log('rematch started (guest Red first, 0-0):', rematchStarted,
      slim(await dom(host)), slim(await dom(guest)), 'errors', errCount);
    if (rematchStarted) m2 = await playMatch('match2', 480000);
  }

  const mirrored = m => m && JSON.stringify(m.h.squares) === JSON.stringify(m.g.squares)
    && m.h.squares.includes(100);
  const ok = !!(m1 && m2 && rematchStarted && mirrored(m1) && mirrored(m2)
    && m1.firstRoller === 'host' && m2.firstRoller === 'guest');
  console.log('mirrored complete:', ok,
    'm1 squares', m1 && JSON.stringify(m1.h.squares), 'rolls', m1 && m1.rolls,
    'm2 squares', m2 && JSON.stringify(m2.h.squares), 'rolls', m2 && m2.rolls);
  console.log('ERRORS', errCount);
  logs.slice(0, 20).forEach(l => console.log(l));
  await browser.close();
  server.close();
  process.exit(ok && errCount === 0 ? 0 : 1);
})().catch(e => { console.error('FATAL', e); logs.slice(0, 20).forEach(l => console.log(l)); process.exit(2); });
