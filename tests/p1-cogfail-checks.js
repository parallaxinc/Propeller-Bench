// (v232) The real-P1 debugger, against the simulated chip: A COGNEW THAT FINDS NO COG FREE IS SAID. The debugger's kernel has cog 7, so a
// program that starts seven more cogs gets -1 from the last COGNEW - under the debugger only. The cog that asked marks it in the chip and the
// app says so: the status line, the bar, state(). In both builds (a Spin cog; with the PASM box a PASM one); and a program that fits says nothing.
const path = require('path');
const HEAD = 'CON\n  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\nVAR\n  long stk[7*20], got[7], n[8]\n';
const SPIN = N => HEAD + `PUB main | i\n  repeat i from 0 to ${N - 1}\n    got[i] := cognew(tick(i), @stk[i*20])\n  repeat\n    n[7]++\nPUB tick(k)\n  repeat\n    n[k]++\n`;
const PASM = N => HEAD + `PUB main | i\n  repeat i from 0 to ${N - 1}\n    got[i] := cognew(@entry, @n[i])\n  repeat\n    n[7]++\nDAT\n        org 0\nentry   add acc, #1\n        wrlong acc, par\n        jmp #entry\nacc     long 0\n`;
module.exports = async function p1CogFailChecks(ctx, DIST, check) {
  const errs = [];
  const run = async (name, src, pasm) => {
    const page = await ctx.newPage(); page.on('pageerror', e => errs.push(e.message));
    await page.addInitScript({ path: path.join(__dirname, 'fake-p2.js') }); await page.addInitScript({ path: path.join(__dirname, 'lib', 'p1chip.js') });
    await page.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} window.__p1dbgTimeout = 1500; });
    await page.goto(DIST); await page.waitForFunction(() => window.editor && window.spin2download && window.spin2project && window.spin2p1dbg);
    const ev = (fn, arg, ms = 150000) => Promise.race([page.evaluate(fn, arg), new Promise(r => setTimeout(() => r({ timedOut: true }), ms))]);
    await ev(() => { const src = id => document.getElementById(id).textContent;
      const mk = new Function(src('p1rom-src') + '\n' + src('p1sim-src') + '\nreturn { P1, rom: Uint8Array.from(atob(P1_ROM_B64), c => c.charCodeAt(0)) };')();
      Object.assign(__fakeP2, { chip: 'p1', p1Run: (ram, push) => { const chip = P1Chip(mk.P1, mk.rom, ram, { baud: 115200 }); let on = true; window.__chip = chip;
        const tick = () => { if (!on) return; const t = performance.now(), acc = []; while (performance.now() - t < 12) acc.push(...chip.run(100000)); if (acc.length) push(new Uint8Array(acc)); setTimeout(tick, 0); }; tick();
        return { write: b => chip.write(b), stop: () => { on = false; } }; } }); });
    await ev(([n, s]) => spin2project.openFile({ name: n }, new TextEncoder().encode(s), { asTop: true }), [name, src]); await page.waitForTimeout(300);
    if (pasm) await ev(() => { const b = document.getElementById('tb-p1pasm'); if (!b.checked) b.click(); });
    await ev(() => { spin2p1dbg.start(); }); await page.waitForFunction(() => spin2p1dbg.active, null, { timeout: 150000 }).catch(() => {});
    await page.waitForFunction(() => document.getElementById('p1d-cogfail'), null, { timeout: 14000 }).catch(() => {}); await page.waitForTimeout(3600);
    const o = await ev(() => { const s = spin2p1dbg.session, st = spin2p1dbg.state(), e = document.getElementById('p1d-cogfail'), a = s && s.map.dat.find(x => x[4] && x[4].toLowerCase() === 'dbg_fail'); const r = window.__chip.p.ram;
      const vb = (r[8] | r[9] << 8), cap = s ? s.capN * 4 : 800; return { active: !!s, said: (st && st.cog_not_started) || null, bar: e ? e.textContent : null, tip: e ? e.title : null, status: document.getElementById('bp-status').textContent, mark: a ? (r[a[0]] | r[a[0] + 1] << 8 | r[a[0] + 2] << 16 | r[a[0] + 3] << 24) >>> 0 : -1 }; });
    const got = await ev(async () => { const r = await spin2values.ai({ on: true, line: 5 }); const k = ((r && r.lines && r.lines[5]) || []).find(x => x.name === 'got'); return k && k.value; });
    await ev(() => document.getElementById('p1d-end') && document.getElementById('p1d-end').click()); await page.waitForFunction(() => !spin2p1dbg.active, null, { timeout: 30000 }).catch(() => {}); await page.waitForTimeout(1300); const gone = await ev(() => !document.getElementById('p1d-cogfail'));
    await page.close(); return { ...o, got, gone };
  };
  const a = await run('cogfail_spin.spin', SPIN(7), false);
  check('real P1, a program that needs ALL EIGHT cogs (main and seven COGNEWs of a Spin method): under the debugger, whose kernel has cog 7, the last COGNEW finds none - and IT IS SAID (it was silent): the chip holds the mark, the status line says a cog was not started and why, the debugger\'s bar shows "a cog was not started" for as long as the session lasts, state() carries it for an AI; End debugging takes the bar\'s note away',
    a.active && a.mark !== 0 && a.mark !== -1 && /COGNEW found no free cog/.test(a.said || '') && /a cog was not started/.test(a.bar || '') && /seven cogs/.test(a.tip || '') && /COGNEW found no free cog/.test(a.status) && a.gone, a);
  const b = await run('cogfail_fits.spin', SPIN(6), false);
  check('real P1, a program of seven cogs (main and six) under the debugger: every COGNEW finds its cog (got = 1, 2, 3, 4 ...) and nothing is said - no mark in the chip, no note on the bar', b.active && b.mark === 0 && !b.said && b.bar === null && !/COGNEW/.test(b.status) && /^\[7\] 1, 2, 3, 4/.test(b.got || ''), b);
  const c = await run('cogfail_pasm.spin', PASM(7), true);
  check('real P1, the PASM build, seven COGNEWs of a PASM program (each goes by way of the trap to be put under the monitor): the seventh finds no cog and it is said the same way', c.active && c.mark !== 0 && c.mark !== -1 && /COGNEW found no free cog/.test(c.said || '') && /a cog was not started/.test(c.bar || ''), c);
  check('real P1, a COGNEW with no cog free: no page errors', errs.length === 0, errs);
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1400, height: 1000 } }); let bad = 0, n = 0;
  await module.exports(ctx, 'file://' + path.resolve(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, detail) => { n++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '\n     ' + JSON.stringify(detail).slice(0, 1800))); if (!ok) bad++; });
  console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
