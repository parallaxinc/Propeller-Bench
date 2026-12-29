// (v250-pre4) AN ANALOG SOURCE ON A P1 PIN. Chip, 12 Dec 2026: "Are there any dissimilarities in simulator features
// between the P1 and P2?" - after the profile, analog sources on pins was the one the P1's hardware does not force; he
// picked it from the list ("Let's do these"). A P1 pin is a logic input, so a source set on a pin is a signal generator
// on that pin's node through 50 ohms, given to the Virtual P1's breadboard solver with the block's parts (src/vp2.js
// p1Parts; src/bench-core.js for a private run). Called from run.js; also alone: node tests/p1-analog-checks.js
const path = require('path');
module.exports = async function p1AnalogChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.setViewportSize({ width: 1400, height: 800 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && window.spin2build);
  // P3 is copied to P4 (a PASM loop: 12 clocks a pass); P6 is driven high against whatever is on it
  const SRC = 'CON _clkmode = xtal1 + pll16x\n    _xinfreq = 5_000_000\nPUB go\n  cognew(@copy, 0)\n  repeat\nDAT\n        org 0\ncopy    or dira, #%1010000\n        or outa, #%1000000\nloop    test m3, ina wz\n        muxnz outa, #%10000\n        jmp #loop\nm3      long %1000\n';      // (INA is read as a source: as a destination it is the register's shadow)
  const tool = (n, a) => pg.evaluate(([n, a]) => PropellerBench.tool(n, a), [n, a]);
  await pg.evaluate(async SRC => { PropellerBench.open('copy.spin', SRC, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); }, SRC);
  const pin = (r, n) => (r && r.pins || []).find(x => x.pin === n) || {};
  const none = await tool('test_program', { clocks: 12000000 });
  const hi = await tool('test_program', { clocks: 12000000, analog: [{ pin: 3, volts: 3.0 }] }), lo = await tool('test_program', { clocks: 12000000, analog: [{ pin: 3, volts: 0.4 }] });
  check('a private run of a P1 program takes analog (it was "not on a P1, ignored"): 3.0 V on P3 reads high and 0.4 V low - the program copies P3 to P4 - and no note says analog was left out',
    hi.compiled && pin(hi, 4).out === 1 && pin(lo, 4).out === 0 && !/analog/.test(hi.note || '') && !/analog/.test(none.note || ''), { hi: pin(hi, 4), lo: pin(lo, 4), note: hi.note, err: hi.error || hi.errors });
  const sq = await tool('test_program', { clocks: 24000000, analog: [{ pin: 3, source: { kind: 'square', v: 1.65, amp: 1.5, f: 1000 } }], expect: [{ pin: 4, freq: 1000, tolerance_pct: 2 }] });
  const sn = await tool('test_program', { clocks: 24000000, analog: [{ pin: 3, source: { kind: 'sine', v: 1.65, amp: 1.0, f: 2000 } }], expect: [{ pin: 4, freq: 2000, tolerance_pct: 2 }] });
  const ok = r => r && r.expect && (r.expect.allMet === true || (r.expect.results || r.expect).every && (r.expect.results || r.expect).every(x => x.met || x.ok || x.pass));
  check('a waveform on a P1 pin is read as the logic level it crosses: a 1 kHz square and a 2 kHz sine on P3 come out of P4 at 1 kHz and 2 kHz', ok(sq) && ok(sn), { sq: sq.expect, sn: sn.expect, err: sq.error || sn.error });
  // the person's Virtual P1: the right-click window, and live_p2 set_analog while it runs
  await pg.evaluate(async () => { await spin2vp2.simulate(); }); await pg.waitForTimeout(1200);
  const box = await pg.evaluate(() => { const cv = document.getElementById('vp2-pins') || document.querySelector('.vp2-pins canvas, #vp2-pincv'); return cv ? { id: cv.id, tag: cv.tagName } : null; });
  const s1 = await tool('live_p2', { action: 'set_analog', pin: 3, volts: 3.0 }); await pg.waitForTimeout(700);
  const a1 = await tool('live_p2', { action: 'status' });
  const s2 = await tool('live_p2', { action: 'set_analog', pin: 3, volts: 0.3 }); await pg.waitForTimeout(700);
  const a2 = await tool('live_p2', { action: 'status' });
  const s3 = await tool('live_p2', { action: 'set_analog', pin: 6, volts: 0.0 }); await pg.waitForTimeout(700);
  const a3 = await tool('live_p2', { action: 'status' }), bbv = await tool('live_p2', { action: 'breadboard' });
  const s4 = await tool('live_p2', { action: 'set_analog', pin: 40, volts: 1 });
  const lv = (r, n) => ((r && r.pins) || []).find(x => x.pin === n) || {};
  check('live_p2 set_analog works on the running Virtual P1 (it was refused as a P2 action): P3 at 3.0 V is read high and at 0.3 V low while the program runs; a pin the program DRIVES high stays high against a source at 0 V on it; P40 is refused (a P1 has P0..P31)',
    s1 && s1.set && lv(a1, 4).out === 1 && s2 && s2.set && lv(a2, 4).out === 0 && lv(a3, 6).out === 1 && (lv(a3, 6).in === 1 || lv(a3, 6).in === undefined) && s4 && /P0\.\.P31/.test(s4.error || '') && !errs.length, { s1, p4a: lv(a1, 4), p4b: lv(a2, 4), p6: lv(a3, 6), s4, errs, bb: JSON.stringify(bbv).slice(0, 300) });
  await pg.evaluate(() => spin2vp2.setSource(3, null)); await pg.waitForTimeout(200);      // (v258-pre18: no source on P3 before the window opens)
  // the window: right-click on P3's circle
  const at = await pg.evaluate(() => { const cv = document.getElementById('vp2-pins'); if (!cv) return null; cv.scrollIntoView({ block: 'center' }); const r = cv.getBoundingClientRect(), cell = Math.max(12, Math.min(20, (cv.clientWidth - 40) / 32)); return { x: r.left + 34 + cell * 3.5, y: r.top + 6 + cell / 2 }; });
  let win = null;
  if (at) { await pg.mouse.click(at.x, at.y, { button: 'right' }); await pg.waitForTimeout(300); win = await pg.evaluate(() => { const w = document.querySelector('.vp2-source'); return w ? { head: w.querySelector('.vp2-analog-head').textContent, kinds: [...w.querySelectorAll('#src-kind option')].map(o => o.value), smart: !!w.querySelector('.ps-open'), note: /logic|1\.65/.test(w.textContent) } : null; }); }
  check('a right-click on a P1 pin\'s circle opens the analog source window (it did nothing): the P2\'s kinds but the recording, no Smart pin button, and a line saying how a P1 pin reads it',
    !!at && !!(win && /^P3 analog source/.test(win.head) && win.kinds.join() === 'dc,sine,square,triangle,saw,sweep,noise' && !win.smart && win.note), { at, win });
  // (v258-pre18) opening the window sets nothing: P3 had no source before the right-click and has none after it
  { const had = await pg.evaluate(() => { const s = spin2vp2.sources.get(3); return s ? s.v : null; });
    check('(v258-pre18) a right-click that opens a pin\'s source window puts no source on it (it had set 1.65 V at once): P3, with none before, has none after',
      !!win && had === null, { had }); }
  await pg.evaluate(() => { for (const p of [3, 6]) spin2vp2.setSource(p, null); spin2vp2.stop(); });
  await pg.close();
};
if (require.main === module) (async () => {
  process.env.PLAYWRIGHT_BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let n = 0, bad = 0;
  const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 1800))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); await b.close(); console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
