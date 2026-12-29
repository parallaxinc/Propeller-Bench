// v243, the Scope grown: up to SIXTEEN traces (+ Trace under the channel rows; four always stay), a window that is
// resized by its corner - the screen takes the room, taller for more traces, wider for more samples - and a { scope }
// block that can say ch5 .. ch16 and has a window line: the screen's size and docked / floating / detached. The Scope
// writes its size and place back only into a block that has a window line. Called from run.js; also alone.
module.exports = async function scopeMoreChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.spin2scope && window.spin2pop && window.editor && window.spin2project);
  const open = (name, text) => pg.evaluate(async ([n, t]) => { await window.spin2project.openFile({ name: n }, new TextEncoder().encode(t), { asTop: true }); }, [name, text]);
  // Run the top file afresh (the button is Stop while a program runs)
  const run = async () => { await pg.evaluate(() => { const e = document.getElementById('sc-win'); if (e && !e.classList.contains('docked')) { e.style.top = '330px'; e.style.left = '380px'; e.style.right = 'auto'; } });   // (a floating Scope is over the top bar here)
    if (await pg.evaluate(() => /Stop/.test(document.querySelector('#tbg-virtual .tb-sim').textContent))) { await pg.click('#tbg-virtual .tb-sim'); await pg.waitForFunction(() => /Run/.test(document.querySelector('#tbg-virtual .tb-sim').textContent), null, { timeout: 5000 }).catch(() => {}); } return pg.click('#tbg-virtual .tb-sim'); };
  const PROG = 'CON _clkfreq = 20_000_000\nPUB go() | i\n  repeat\n    repeat i from 0 to 15\n      pintoggle(i)\n      waitus(20 + i * 7)\n';
  await open('many.spin2', PROG);
  await pg.click('#tbg-virtual .tb-sim'); await pg.waitForFunction(() => document.getElementById('vp2-scope') && document.getElementById('vp2-scope').getClientRects().length, null, { timeout: 20000 });
  await pg.evaluate(() => document.getElementById('vp2-scope').click()); await pg.waitForSelector('#sc-win .sc-add'); await pg.waitForFunction(() => spin2scope.capture, null, { timeout: 10000 });
  const look = () => pg.evaluate(() => { const e = document.getElementById('sc-win'), c = e.querySelector('canvas'), h = e.querySelector('.vp2-analog-head'), cap = spin2scope.capture, cfg = spin2scope.config;
    return { rows: e.querySelectorAll('.sc-row[data-i]').length, n: cfg.ch.length, on: cfg.ch.filter(x => x.on).length, pins: cfg.ch.map(x => x.pin), cv: [c.clientWidth, c.clientHeight], win: cfg.win, stack: e.querySelector('.sc-stack').textContent, count: e.querySelector('.sc-count').textContent,
      add: e.querySelector('.sc-add').disabled, del: e.querySelector('.sc-del').disabled, tch: e.querySelectorAll('.sc-tch option').length, meas: e.querySelectorAll('.sc-meas').length, headFits: h.scrollWidth <= h.clientWidth + 1 && h.getBoundingClientRect().height < 40,
      cols: cap && cap.cols, capCh: cap && cap.ch.length, live: cap ? cap.ch.filter(d => d && d.mn && d.mn.some(v => v === v)).length : 0, place: spin2scope.placed, vdiv: cfg.ch.map(x => x.vdiv), pos: cfg.ch.map(x => +(-x.off / x.vdiv).toFixed(3)) }; });
  const first = await look();
  // + Trace: one more row each, on the next pin no channel shows; sixteen is the end
  await pg.click('#sc-win .sc-add'); const five = await look();
  for (let i = 0; i < 11; i++) await pg.click('#sc-win .sc-add');
  await pg.waitForFunction(() => spin2scope.capture && spin2scope.capture.ch.length === 16 && spin2scope.capture.ch.every(d => d && d.mn), null, { timeout: 10000 }).catch(() => {});
  const sixteen = await look();
  // Stack: all sixteen on, shared out over the eight divisions, CH1 at the top, none over another
  await pg.click('#sc-win .sc-stack'); await pg.waitForFunction(() => spin2scope.capture && spin2scope.capture.ch.filter(d => d && d.mn && d.mn.some(v => v === v)).length === 16, null, { timeout: 8000 }).catch(() => {}); const stacked = await look();
  // the trigger can be any of them
  await pg.selectOption('#sc-win .sc-tch', '12'); const trig = await pg.evaluate(() => spin2scope.config.trig.ch);
  // - takes the last away, and a trigger on a channel that is gone goes back to CH1
  for (let i = 0; i < 4; i++) await pg.click('#sc-win .sc-del'); const twelve = await look(), trig2 = await pg.evaluate(() => spin2scope.config.trig.ch);
  for (let i = 0; i < 8; i++) await pg.click('#sc-win .sc-del'); const four = await look();
  await pg.click('#sc-win .sc-stack'); const stack4 = await look();
  check('the Scope has up to sixteen traces: it opens with four, 600 x 360 and 500 columns as it always did, its title bar on one line; + Trace (under the rows) adds a row, on, on the next pin no channel shows; at sixteen the button is off, every one that is on is captured and all are listed for the trigger; Stack shares the eight divisions out over all of them (CH1 at the top, no two at one place) and with four is 2 V/div at 2.1, 0.1, -1.9, -3.9 as Stack 4 was; − takes the last away, four always stay, and a trigger on a channel that is gone is CH1 again',
    first.rows === 4 && first.n === 4 && first.cv[0] === 600 && first.cv[1] === 360 && first.cols === 500 && first.capCh === 4 && first.headFits && first.stack === 'Stack 4' && first.del && !first.add && /4 of 16/.test(first.count)
    && five.rows === 5 && five.on === first.on + 1 && new Set(five.pins).size === 5 && five.stack === 'Stack 5'
    && sixteen.rows === 16 && sixteen.add && sixteen.tch === 16 && sixteen.meas === 16 && sixteen.capCh === 16 && sixteen.on === 13 && sixteen.live === 13 && new Set(sixteen.pins).size === 16
    && stacked.on === 16 && stacked.live === 16 && stacked.pos[0] > stacked.pos[15] && new Set(stacked.pos).size === 16 && stacked.pos.every(p => p < 4 && p > -4) && new Set(stacked.vdiv).size === 1
    && trig === 12 && twelve.rows === 12 && trig2 === 0 && four.rows === 4 && four.del
    && JSON.stringify(stack4.pos) === JSON.stringify([2.1, 0.1, -1.9, -3.9]) && stack4.vdiv.every(v => v === 2) && !errs.length,
    { first, five, sixteen: { ...sixteen, pins: undefined }, stacked: { on: stacked.on, live: stacked.live, pos: stacked.pos, vdiv: stacked.vdiv[0] }, trig, twelve: twelve.rows, trig2, four: four.rows, stack4: stack4.pos, errs });

  // the window: larger, the screen takes it - more height, and more columns for more width; the rows keep their height
  await pg.evaluate(() => spin2scope.place('floating')); const rowsH = () => pg.evaluate(() => { const e = document.getElementById('sc-win'); return Math.round(e.getBoundingClientRect().height - e.querySelector('canvas').getBoundingClientRect().height); });
  const h0 = await rowsH();
  await pg.evaluate(() => { const e = document.getElementById('sc-win'); e.style.width = '1000px'; e.style.height = (e.getBoundingClientRect().height + 200) + 'px'; });   // (as a drag of its corner does)
  await pg.waitForFunction(() => spin2scope.config.win.w === 1000 && spin2scope.capture && spin2scope.capture.cols > 500, null, { timeout: 5000 }).catch(() => {});
  const big = await look(), h1 = await rowsH();
  const drawn = await pg.evaluate(() => { const c = document.querySelector('#sc-win canvas'); return [c.width, c.height, Math.round(c.width / (window.devicePixelRatio || 1)), Math.round(c.height / (window.devicePixelRatio || 1))]; });
  // kept: a page opened again has the size and the channels
  const kept = await pg.evaluate(() => { const s = JSON.parse(localStorage.getItem('spin2.scope')); return { win: s.win, n: s.ch.length }; });
  check('the Scope is resized by its corner: the screen takes the room (1000 wide: more columns for the same time; taller by what the window grew), the rows below keep their height, the picture is drawn at the new size, and the size is kept for next time',
    big.cv[0] === 1000 && big.win.w === 1000 && big.cv[1] > 550 && big.cv[1] < 585 && big.win.h === big.cv[1] && big.cols > 700 && Math.abs(h1 - h0) <= 4 && drawn[2] === big.cv[0] && drawn[3] === big.cv[1] && kept.win.w === 1000 && kept.n === 4 && !errs.length,
    { big: { cv: big.cv, win: big.win, cols: big.cols }, h0, h1, drawn, kept, errs });

  // ── the { scope } block ──
  const P = await pg.evaluate(() => { const p = Scope.parseBlock(`\n  ch1 P0 2V/div pos 3\n  ch7 P6 1V/div pos -2\n  ch16 led 500mV/div pos 0\n  time 20us/div\n  trigger ch7 falling 1V pre 25 normal\n  window 900x480 floating\n`);
    const f = Scope.formatBlock(p.cfg, '{ scope\n  window 1x1\n}'), g = Scope.formatBlock(p.cfg, '{ scope\n}'), bad = Scope.parseBlock('\n  ch17 P1\n  window 900 by 480 sideways\n').errors;
    return { n: p.cfg.ch.length, on: p.cfg.ch.map((c, i) => c.on ? i + 1 : 0).filter(Boolean), c7: p.cfg.ch[6], c16: p.cfg.ch[15].pin, trig: p.cfg.trig, win: p.cfg.win, errors: p.errors, f, g, bad }; });
  check('the { scope } block: ch1 .. ch16 (a channel not named is off; the trigger can be any), and a window line - 900x480 and docked / floating / detached; the block is written with a window line only if it had one; ch17 and a word it does not know are said',
    P.n === 16 && JSON.stringify(P.on) === '[1,7,16]' && P.c7.pin === 6 && P.c7.vdiv === 1 && P.c16 === 'led' && P.trig.ch === 6 && P.trig.edge === 'fall' && P.win.w === 900 && P.win.h === 480 && P.win.place === 'floating' && !P.errors.length
    && /\n  ch16 +led/.test(P.f) && /\n  window +900x480 floating/.test(P.f) && /trigger +ch7 falling/.test(P.f) && !/window/.test(P.g) && P.bad.length >= 2, P);

  // a program with the block: at Run the Scope has its channels, its size and its place; a change in the window goes back into the block
  await pg.evaluate(() => spin2scope.close());
  const WITH = `{ scope\n  ch1 P0 2V/div pos 2\n  ch5 P4 2V/div pos 0\n  ch6 P5 2V/div pos -2\n  time 50us/div\n  trigger ch5 rising 1.65V pre 50 auto\n  window 800x420 floating\n}\n` + PROG;
  await open('block.spin2', WITH);
  await run(); await pg.waitForFunction(() => spin2scope.open_ && spin2scope.config.ch.length === 6 && spin2scope.config.win.w === 800, null, { timeout: 20000 }).catch(() => {});
  await pg.waitForTimeout(500); const run1 = await look();
  const text = () => pg.evaluate(() => window.spin2project.top ? window.editor.text : window.editor.text);
  // docked by its button: the block's window line says docked; resized: its size follows
  await pg.evaluate(() => spin2scope.place('docked')); await pg.waitForFunction(() => /window +\d+x\d+ docked/.test(window.editor.text), null, { timeout: 4000 }).catch(() => {});
  const t1 = await text();
  await pg.evaluate(() => spin2scope.place('floating')); await pg.evaluate(() => spin2scope.size(700, 400)); await pg.waitForFunction(() => /window +700x400 floating/.test(window.editor.text), null, { timeout: 4000 }).catch(() => {});
  const t2 = await text(); await pg.waitForTimeout(700);   // (the Scope has written what it had to: now the person types)
  // the block edited: the window follows (no run needed for a size, docked or floating)
  await pg.evaluate(() => { const ed = window.editor, old = ed.text, m = /window +700x400 floating/.exec(old), pos = k => { const b = old.slice(0, k); return { line: b.split('\n').length - 1, ch: k - (b.lastIndexOf('\n') + 1) }; };
    ed.setSelection(pos(m.index), pos(m.index + m[0].length)); ed.insertText('window   640x380 docked', null); });   // (typed over, as a person would)
  await pg.waitForFunction(() => spin2scope.config.win.w === 640 && spin2scope.placed === 'docked', null, { timeout: 5000 }).catch(() => {});
  const edited = await look();
  // a block with no window line is not given one
  await open('nowin.spin2', WITH.replace(/  window[^\n]*\n/, ''));
  await run(); await pg.waitForFunction(() => spin2scope.open_ && spin2scope.config.ch.length === 6, null, { timeout: 20000 }).catch(() => {}); await pg.waitForTimeout(400);
  await pg.evaluate(() => spin2scope.place('floating')); await pg.evaluate(() => spin2scope.size(820, 500)); await pg.waitForTimeout(900);
  const t3 = await text(), sz3 = await pg.evaluate(() => spin2scope.config.win);
  // "detached" in the block: at Run (a click) the Scope is in a browser window of its own
  await pg.evaluate(() => spin2scope.close());
  await open('det.spin2', WITH.replace('800x420 floating', '700x400 detached').replace('ch6 P5', 'ch7 P5'));
  const [det] = await Promise.all([ctx.waitForEvent('page', { timeout: 20000 }).catch(() => null), run()]);
  let detached = null; if (det) { await det.waitForFunction(() => document.getElementById('sc-win'), null, { timeout: 5000 }).catch(() => {}); await det.waitForTimeout(600);
    detached = await det.evaluate(() => { const e = document.getElementById('sc-win'), c = e && e.querySelector('canvas'); return e ? { cls: e.className, cv: [c.clientWidth, c.clientHeight], rows: e.querySelectorAll('.sc-row[data-i]').length } : null; });
    detached.place = await pg.evaluate(() => spin2scope.placed); detached.text = /window +\d+x\d+ detached/.test(await text()); await Promise.all([det.waitForEvent('close').catch(() => {}), det.evaluate(() => window.close()).catch(() => {})]); await pg.waitForTimeout(300); detached.after = await pg.evaluate(() => spin2scope.placed); }
  check('a program\'s { scope } block sets the window at Run: six channels with ch5 the trigger, the screen 800 x 420, floating; docked by hand the block\'s window line says docked, resized it has the new size; the line edited to 640x380 docked moves and sizes the window with no run; a block with no window line gets none, whatever the window does; with "detached" the Scope opens at Run in a browser window of its own, with its rows, and the line still says detached',
    run1.n === 6 && run1.on === 3 && run1.cv[0] === 800 && Math.abs(run1.cv[1] - 420) <= 2 && run1.place === 'floating'
    && /window +800x420 docked/.test(t1) && /window +700x400 floating/.test(t2) && edited.win.w === 640 && edited.win.h === 380 && edited.place === 'docked'
    && !/window/.test(t3) && sz3.w === 820 && detached && /popped/.test(detached.cls) && detached.rows === 7 && detached.place === 'detached' && detached.text && Math.abs(detached.cv[0] - 700) < 24 && !errs.length,
    { run1: { n: run1.n, on: run1.on, cv: run1.cv, place: run1.place }, t1: (t1.match(/window[^\n]*/) || [])[0], t2: (t2.match(/window[^\n]*/) || [])[0], edited: { win: edited.win, place: edited.place }, t3: /window/.test(t3), sz3, detached, errs });
  await pg.close();
};
if (require.main === module) (async () => {
  const path = require('path');
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1200, height: 800 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2400))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
