// v263-pre4 (Chip, 26 Dec 2026: "I agree"): A P2 ON A WCH ADAPTER THAT ASKED STEADILY AND FELL SILENT GETS ONE LINE IN THE TERMINAL, ONCE A LOAD - AND NO BYTE.
// His real P2 on a CH343 stands for ever at a PC_KEY / PC_MOUSE request the adapter's Windows driver never hands to the browser (src/download.js has the
// evening's findings). The app cannot cure it and sends a board nothing its program did not ask for (his rule), so it says what may be so:
//   - only on a WCH adapter (USB maker 1A86) - the same silence on an FTDI Prop Plug says nothing;
//   - only after 10 requests or more in the board's last second and then 2 s without a byte - a slow asker says nothing; at 1.2 s nothing yet;
//   - once a load: a second stall in the same run says nothing more; the next Load RAM may say it again;
//   - nothing is written to the board while it is silent.
// A pretend P2 behind the fake port (tests/fake-p2.js): it asks PC_MOUSE / PC_KEY in turn and can be told to keep a request back.
// Runs alone: node tests/stall-notice-checks.js
const path = require('path');
const PROG = "CON _clkfreq = 200_000_000\r\nVAR long key\r\nPUB go()\r\n  debug(`plot myplot size 100 100)\r\n  repeat\r\n    debug(`myplot `pc_key(@key))\r\n";
module.exports = async function stallNoticeChecks(ctx, DIST, check) {
  const errs = [];
  const run = async (gapMs) => { const page = await ctx.newPage(); page.on('pageerror', e => errs.push(e.message)); await page.setViewportSize({ width: 1400, height: 900 });
    await page.addInitScript({ path: path.join(__dirname, 'fake-p2.js') }); await page.addInitScript(() => { try { localStorage.clear(); } catch {} window.__fakeP2.granted = true; });
    await page.goto(DIST); await page.waitForFunction(() => window.editor && window.spin2download && window.PropellerBench && window.spin2serial);
    const ev = (f, a) => page.evaluate(f, a), wait = ms => page.waitForTimeout(ms);
    await ev(gap => { const B = t => new Uint8Array([...t].map(c => c.charCodeAt(0))), W = window.__w = { turns: 0, down: 0, hold: false, stuck: null, downAtStall: 0, loads: 0 };
      Object.assign(__fakeP2, { p2Run: (bin, push) => { let on = true, need = 0, got = 0, turn = 0; W.loads++; W.stuck = null; W.hold = false;
        const send = t => push(B(t));
        const ask = () => { if (!on) return; need = turn === 0 ? 8 : 4; got = 0; const req = turn === 0 ? '`myplot PC_MOUSE\r\n' : '`myplot PC_KEY\r\n';
          if (turn === 0 && W.hold) { W.stuck = req; W.hold = false; W.downAtStall = W.down; return; }      // the request stays below the browser
          send(req); };
        setTimeout(() => { send('Cog0  INIT $0000_0000 $0000_0000 load\r\n`plot myplot size 501 501 rgbi8 hidexy\r\n'); setTimeout(ask, 30); }, 20);
        W.release = () => { const r = W.stuck; W.stuck = null; send(r); };                                  // more came (keys a person typed): the driver hands the old request over
        return { write: b => { W.down += b.length; if (W.stuck !== null) return; got += b.length; if (got >= need) { if (turn === 1) send('`myplot color 31 set 250 9 box 501 20\r\n'); W.turns++; turn ^= 1; setTimeout(ask, gap); } }, stop: () => { on = false; } }; } }); }, gapMs);
    await ev(s => { const g = document.getElementById('gs-win'); if (g) { const x = g.querySelector('.x'); if (x) x.click(); } PropellerBench.open('stall.spin2', s, { top: true, replace: true }); const d = document.getElementById('bp-debug'); if (d && !d.checked) d.click(); }, PROG);
    await wait(300);
    const load = async n => { ev(() => spin2download.loadRam()).catch(() => {}); await page.waitForFunction(k => window.__w.loads >= k && window.__w.turns > 0, n, { timeout: 60000 }); const t = await ev(() => window.__w.turns); await page.waitForFunction(k => window.__w.turns > k + 30 || window.__w.slow, t, { timeout: 30000 }).catch(() => {}); };
    const said = () => ev(() => ((document.getElementById('term-out') || {}).textContent || '').split('\n').filter(l => /may be waiting for an answer/.test(l)));
    const stall = async ms => { await ev(() => { window.__w.hold = true; }); await page.waitForFunction(() => window.__w.stuck !== null, null, { timeout: 10000 }); await wait(ms); return ev(() => window.__w.down - window.__w.downAtStall); };
    const free = async () => { const t = await ev(() => { window.__w.release(); return window.__w.turns; }); await page.waitForFunction(k => window.__w.turns > k + 20, t, { timeout: 15000 }).catch(() => {}); };
    return { page, ev, wait, load, said, stall, free }; };

  // ── a CH343 (the fake port's own maker), a fast asker ──
  { const r = await run(3); await r.load(1);
    const a0 = await r.said(), wrote1 = await r.stall(1200), a1 = await r.said(); await r.wait(1400); const a2 = await r.said(), wrote2 = await r.ev(() => window.__w.down - window.__w.downAtStall);
    check('the stall notice: a P2 on a CH343 that asked steadily and then sends nothing gets NO line at 1.2 s and ONE at 2.6 s; it names the adapter and an FTDI Prop Plug; no byte went to the board meanwhile',
      a0.length === 0 && a1.length === 0 && a2.length === 1 && /CH343 adapter's Windows driver/.test(a2[0]) && /FTDI Prop Plug/.test(a2[0]) && /^── .* ──$/.test(a2[0]) && wrote1 === 0 && wrote2 === 0, { a0, a1, a2, wrote1, wrote2 });
    await r.free(); const wrote3 = await r.stall(3000), a3 = await r.said();
    check('the stall notice: ONCE A LOAD - freed (the old request handed over) and stalled again for 3 s in the same run, the Terminal has still the one line and the board got nothing', a3.length === 1 && wrote3 === 0, { a3, wrote3 });
    await r.load(2); const b0 = await r.said(); await r.stall(2700); const b1 = await r.said();
    check('the stall notice: THE NEXT Load RAM may say it again - the Terminal starts clean of it and a stall in the new run brings the line once', b0.length === 0 && b1.length === 1, { b0, b1 });
    await r.page.close(); }

  // ── the same silence on an FTDI Prop Plug: nothing ──
  { const r = await run(3); await r.load(1); await r.ev(() => { window.spin2serial.port.getInfo = () => ({ usbVendorId: 0x0403, usbProductId: 0x6015 }); });
    const wrote = await r.stall(3200), a = await r.said();
    check('the stall notice: ONLY A WCH ADAPTER - the same P2 falling silent for 3.2 s on a Prop Plug (FTDI 0403:6015) gets no line, and no byte', a.length === 0 && wrote === 0, { a, wrote });
    await r.page.close(); }

  // ── a CH343, but a program that asks 4 times a second: nothing ──
  { const r = await run(250); await r.ev(() => { window.__w.slow = true; }); await r.load(1); await r.wait(2500);
    const wrote = await r.stall(3200), a = await r.said();
    check('the stall notice: ONLY A STEADY ASKER - a program that asks 4 times a second and falls silent for 3.2 s on a CH343 gets no line', a.length === 0 && wrote === 0, { a, wrote });
    await r.page.close(); }

  check('the stall notice: no page errors', errs.length === 0, errs.slice(0, 3));
};
if (require.main === module) (async () => { const { chromium } = require('playwright'); const b = await chromium.launch(); const ctx = await b.newContext();
  let bad = 0; const check = (n, ok, d) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '\n     ' + JSON.stringify(d))); if (!ok) bad++; };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); await b.close(); process.exit(bad ? 1 : 0); })();
