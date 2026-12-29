// (v264-pre5) "Show serial data from other pins" ON THE VIRTUAL P1 (Chip, 28 Dec 2026: "The virtual P1 should have this feature, too"). A P1 sends serial
// by its program's own timing, so the simulator listens: a pin whose bit time fits a standard baud rate and reads as good 8N1 frames is listed "P0: ...",
// as a P2's smart pin is. A square wave at a baud rate's bit time, and a slow LED, are not serial. Called from run.js; also alone.
const SRC = `CON _clkmode = xtal1 + pll16x
    _xinfreq = 5_000_000
    TXP = 0
    BIT = 80_000_000 / 2400
VAR long stk[40]
PUB go | i
  outa[TXP] := 1
  dira[TXP] := 1
  cognew(square, @stk)
  dira[16] := 1
  repeat
    str(string("hello 42", 13))
    !outa[16]
    waitcnt(clkfreq / 20 + cnt)
PRI str(s)
  repeat strsize(s)
    tx(byte[s++])
PRI tx(c) | t
  c := (c | $100) << 1
  t := cnt
  repeat 10
    outa[TXP] := c & 1
    c >>= 1
    waitcnt(t += BIT)
PRI square | t
  dira[1] := 1
  t := cnt
  repeat
    !outa[1]
    waitcnt(t += 80_000_000 / 1200)
`;
module.exports = async function p1OthersChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: 1366, height: 768 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2build);
  await pg.evaluate(async s => { spin2project.openFile({ name: 'others.spin' }, new TextEncoder().encode(s), { asTop: true }); await new Promise(r => setTimeout(r, 400)); await spin2vp2.simulate(); }, SRC);
  await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.seconds > 0.6, null, { timeout: 60000 }).catch(() => {});
  const box = await pg.evaluate(() => { const b = document.getElementById('vp2-others'), l = b.closest('label'); return { shown: l.getClientRects().length > 0, on: b.checked, tip: l.title }; });
  const text = () => pg.evaluate(() => document.getElementById('vp2-serial').innerText);
  const off = await text(); if (!box.on) await pg.click('#vp2-others'); await pg.waitForTimeout(600); const on = await text();
  check('Virtual P1, "Show serial data from other pins": the switch is there on the P1 as on the P2, its hover says how a P1\'s pin is found; ticked, the bit-banged 2400 baud "hello 42" on P0 is listed as "P0: hello 42" lines; unticked they are not shown',
    box.shown && /P1 sends serial by its program's own timing/.test(box.tip) && !/P0: hello/.test(off) && (on.match(/P0: hello 42/g) || []).length >= 3, { box: { shown: box.shown, on: box.on }, off: off.slice(0, 80), on: on.slice(0, 200) });
  check('Virtual P1, serial on other pins: a square wave with a baud rate\'s bit time (P1, 1200 a second) is not taken for a stream of "U", and the slow LED on P16 is no serial pin', !/P1: /.test(on) && !/P16: /.test(on), on.slice(0, 300));
  await pg.click('#vp2-others'); await pg.waitForTimeout(400); const again = await text();
  check('Virtual P1, serial on other pins: unticked again, the lines go; no error on the page', !/P0: hello/.test(again) && !errs.length, { again: again.slice(0, 80), errs });
  await pg.evaluate(() => spin2vp2.stop()); await pg.close();
};
if (require.main === module) (async () => { const { chromium } = require('playwright'); const path = require('path'); const b = await chromium.launch(); const ctx = await b.newContext(); let bad = 0;
  await module.exports(ctx, 'file://' + path.resolve(process.argv[2] || path.join(__dirname, '..', 'dist', 'p2-bench.html')), (n, ok, d) => { if (!ok) bad++; console.log((ok ? '  ✓ ' : '  ✗ ') + n.slice(0, 150) + (ok ? '' : '\n      ' + JSON.stringify(d))); });
  await b.close(); process.exit(bad ? 1 : 0); })();
