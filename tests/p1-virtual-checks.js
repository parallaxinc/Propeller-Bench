// The Virtual P1 (v164): a .spin program runs on src/p1sim.js in the Virtual P2's view - 32 pins, the P2's own
// controls hidden, the terminal on P30 / P31, Load EEPROM and Boot through the ROM's booter. tests/p1/echo.spin
// prints "ready" and answers each byte with the next one.
// Called from run.js; also alone: node tests/p1-virtual-checks.js
const path = require('path'), fs = require('fs');
const ECHO = fs.readFileSync(path.join(__dirname, 'p1', 'echo.spin'));
module.exports = async function p1VirtualChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2 && window.spin2project);
  const e = (fn, arg) => pg.evaluate(fn, arg);
  const serial = () => e(() => spin2vp2.serialText);
  const waitText = async (re, ms) => { for (let i = 0; i < ms / 100; i++) { const t = await serial(); if (re.test(t)) return t; await pg.waitForTimeout(100); } return await serial(); };
  await e(b => { spin2project.openFile({ name: 'echo.spin' }, new Uint8Array(b), { asTop: true }); }, [...ECHO]);
  let d = await e(() => ({ btn: document.querySelector('#toolbar .tb-sim').textContent, lf: document.getElementById('vp2-loadflash').textContent }));
  await e(() => spin2vp2.simulate());
  await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.chip === 'p1', null, { timeout: 20000 });
  let t = await waitText(/ready/, 15000);
  const v = await e(() => ({ chip: spin2vp2.state.chip, dir30: spin2vp2.pinLevel(30), btn: document.querySelector('#toolbar .tb-sim').textContent, status: document.getElementById('bp-status').textContent,
    hidden: ['vp2-pinstate', 'vp2-streamer', 'vp2-chips', 'vp2-hub'].every(id => getComputedStyle(document.getElementById(id)).display === 'none') && getComputedStyle(document.getElementById('vp2-monitor')).display !== 'none',      // (v219: Monitor... is the P1's too)
    shown: ['vp2-loadflash', 'vp2-boot', 'vp2-term', 'vp2-run', 'vp2-clock'].every(id => getComputedStyle(document.getElementById(id)).display !== 'none') }));
  check('Virtual P1: a .spin program runs on the virtual P1 - "Virtual P1" before, "Stop P1" while it runs, its P30 text ("ready") in the pane, the status says so',
    d.btn === 'Run' && v.chip === 'p1' && /ready/.test(t) && v.btn === 'Stop' && /running on the virtual P1/.test(v.status) && v.dir30 && v.dir30.dir === 1, { d, v, t });
  check('Virtual P1: the P2\'s own controls are hidden (Smart pin, Streamer, Chips, Hub) and Monitor... is there (Listen too, since v242), Load EEPROM / Boot / Terminal / Run / Clock are there', v.hidden && v.shown && d.lf === 'Load EEPROM', { v, lf: d.lf });
  // the terminal: keys into P31, the answers from P30
  await e(() => { if (!document.getElementById('vp2-term').classList.contains('on')) document.getElementById('vp2-term').click(); });
  await pg.focus('#vp2-serial');
  for (const k of 'abc') { await pg.keyboard.press(k); await pg.waitForTimeout(250); }
  t = await waitText(/ready\s*bcd/, 8000);
  check('Virtual P1: the terminal - "abc" typed goes into P31 as 8N1, the program answers "bcd" on P30', /ready\s*bcd/.test(t), t);
  // what was typed is on the trace's P31: 'a' 'b' 'c' as 8N1 at 115200 = 694 clocks a bit at 80 MHz
  const rx = await e(() => { const ev = spin2vp2.events, ed = []; let prev = 1; for (const c of ev) { const v = c.o0 >>> 31; if (v !== prev) { ed.push(c.t); prev = v; } } return { n: ed.length, bit: ed.length > 1 ? ed[1] - ed[0] : 0, driven: ev.length ? ev[ev.length - 1].d0 >>> 31 : 0, row: spin2vp2.traceView.rows.some(q => q.pin === 31 || q.p === 31) }; });
  check('Virtual P1: the typed bytes show on the trace\'s P31 - the host\'s line, bit by bit (a start bit and the first data bit of "a": 694 clocks), 18 edges for "abc", and P31 has its row in the trace without a decoder', rx.n === 18 && Math.abs(rx.bit - 694) <= 1 && rx.driven === 1 && rx.row, rx);
  // Load EEPROM: through the ROM's booter
  await e(() => document.getElementById('vp2-loadflash').click());
  await pg.waitForFunction(() => /EEPROM/.test(document.getElementById('bp-status').textContent), null, { timeout: 10000 });
  t = await waitText(/^ready/, 20000);
  const sec = await e(() => spin2vp2.state.seconds);
  check('Virtual P1: Load EEPROM - written into the 24LC256, power-on, the booter reads it and the program says "ready" (about 1.6 s of P1 time)', /^ready/.test(t) && sec > 1.2 && sec < 3, { t, sec });
  await e(() => document.getElementById('vp2-boot').click());
  await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.seconds < 0.5, null, { timeout: 10000 }).catch(() => {});
  t = await waitText(/^ready/, 20000);
  check('Virtual P1: Boot - power-on again, the EEPROM still holds the program', /^ready/.test(t), t);
  await e(() => spin2vp2.stop());
  d = await e(() => ({ btn: document.querySelector('#toolbar .tb-sim').textContent, st: document.getElementById('bp-status').textContent }));
  check('Virtual P1: Stop - "Virtual P1 stopped", the button reads "Virtual P1" again', d.btn === 'Run' && /Virtual P1 stopped/.test(d.st), d);
  // a .spin2 program afterwards: the P2 again, its controls back
  await e(() => { const db = document.getElementById('bp-debug'); if (db.checked) db.click(); spin2project.openFile({ name: 'blink.spin2' }, new TextEncoder().encode('PUB go()\n  repeat\n    pintoggle(56)\n    waitms(10)\n'), { asTop: true }); });
  await e(() => spin2vp2.simulate());
  await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.chip !== 'p1' && spin2vp2.state.seconds > 0.02, null, { timeout: 30000 });
  d = await e(() => ({ btn: document.querySelector('#toolbar .tb-sim').textContent, p56: spin2vp2.pinLevel(56), shown: getComputedStyle(document.getElementById('vp2-pinstate')).display !== 'none', lf: document.getElementById('vp2-loadflash').textContent }));
  check('Virtual P1: afterwards a .spin2 program runs on the virtual P2 ("Stop P2", P56 driven), the P2\'s controls and Load flash are back', d.btn === 'Stop' && d.p56 && d.p56.dir === 1 && d.shown && d.lf === 'Load flash', d);
  await e(() => spin2vp2.stop());
  check('Virtual P1: no page errors', !errs.length, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  let pass = 0, fail = 0;
  const check = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 700)); } else pass++; };
  const { chromium } = require('playwright'); const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } catch (err) { console.log(err); fail++; }
  await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
