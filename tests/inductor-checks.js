// The breadboard's inductor (v180): l A B henries [r=0.5] - backward Euler like the capacitors, its current an unknown
// of its own - on both chips' solvers; and with it, the transistor and the diode: a boost converter run by the P2's
// SMPS smart pin mode (%01010), its voltage and current inputs two level-comparator pins (the example
// bb_smps_boost.spin2: 5 V from 3.3 V).
// Called from run.js; also alone: node tests/inductor-checks.js
const path = require('path');
module.exports = async function inductorChecks(ctx, DIST, check) {
  const { compile, P2Sim } = require('./simrun.js'), C = require(path.join(__dirname, '..', 'src', 'p1circuit.js')), EX = require(path.join(__dirname, '..', 'src', 'bb-examples.js'));
  const pr = P2Sim.parseBreadboard('l 3V3 sw 1m\nCHOKE: inductor a b 4u7 r=0.05\ncoil x GND 100uH 2\nl a b');
  check('inductor: the block\'s line - l A B henries [r=ohms] (1m, 4u7, 100uH; the winding 0.5 ohms unless given, r= or a second number); a line without its value is an error',
    JSON.stringify(pr.parts.map(p => [p.id, p.kind, p.nets.join(' '), +p.l.toPrecision(6), p.rs])) === JSON.stringify([['L1', 'l', '3V3 sw', 0.001, 0.5], ['CHOKE', 'l', 'a b', 4.7e-6, 0.05], ['L2', 'l', 'x GND', 0.0001, 2]]) && pr.errors.length === 1 && /needs its value/.test(pr.errors[0].msg), pr);
  // 1 mH through 100 ohms from a pin: the current rises to 3.3 V / (100 + the pin + 0.5) with L / R
  const CIRC = 'r P8 a 100\nl a GND 1m';
  const r = await compile('CON _clkfreq = 200_000_000\nPUB go()\n  pinl(8)\n  waitms(1)\n  pinh(8)\n  repeat\n');
  const pre = new P2Sim(); pre.load(r.binary); pre.setCircuit(CIRC);                 // (a run to find the clock of the edge)
  while (!pre.log.some(e => e.o0 >>> 8 & 1)) pre.run(pre.now + 20000);
  const p = new P2Sim(); p.load(r.binary); p.setCircuit(CIRC);
  const tE = pre.log.find(e => e.o0 >>> 8 & 1).t, iL = v => v.parts.find(x => x.kind === 'l').i;
  p.run(tE - 100); const i0 = iL(p.circView()); p.run(tE + 2000); const i10 = iL(p.circView()); p.run(tE + 40000); const iEnd = iL(p.circView()), aEnd = p.circView().nodes.a;
  const R2 = 115.5, f2 = 1 - Math.exp(-10e-6 / (1e-3 / R2));
  // the P1's: 45 ohms in the pin; the edge on a grid point, 800 clocks (10 us) on
  const c = C.build(P2Sim.parseBreadboard(CIRC).parts, 0, 80e6); C.pinEdge(c, 0, 0, 1 << 8); C.step(c, 1, 0, 80e6);
  let j10 = 0, jEnd = 0;
  for (let t = 2; t <= 80 * 400; t++) { if (t === 800) C.pinEdge(c, t, 1 << 8, 1 << 8); if ((t - c.t0) % c.dtClk === 0) C.step(c, t, t / 80e6, 80e6); if (t === 1600) j10 = iL(C.view(c, t)); }
  jEnd = iL(C.view(c, 32000));
  const R1 = 145.5, f1 = 1 - Math.exp(-10e-6 / (1e-3 / R1));
  check('inductor (both chips\' solvers): 1 mH charged through 100 ohms from a pin - no current before the edge, 3.3 V / R at the end (28.6 mA on the P2 with its 15 ohm pin, 22.7 mA on the P1 with its 45), and 10 us after the edge the part of it that L / R gives (within the method\'s 5 %); the inductor then drops only its winding\'s 14 mV',
    Math.abs(i0) < 1e-6 && Math.abs(iEnd - 3.3 / R2) < 2e-5 && Math.abs(i10 / iEnd - f2) < 0.05 && Math.abs(aEnd - 0.5 * 3.3 / R2) < 1e-3 && Math.abs(jEnd - 3.3 / R1) < 2e-5 && Math.abs(j10 / jEnd - f1) < 0.05,
    { P2: { i0, i10, iEnd, want10: f2 * 3.3 / R2, aEnd }, P1: { j10, jEnd, want10: f1 * 3.3 / R1, grid: c.dtClk } });
  // an LC tank rings at 1 / (2 pi sqrt(LC)) (the P1's solver, no pins: a capacitor charged to 2 V across 1 mH: 15.9 kHz)
  const t = C.build(P2Sim.parseBreadboard('c n GND 100n v0=2\nl n GND 1m r=0.1').parts, 0, 80e6); const zc = []; let prev = 2;
  for (let k = 1; k <= 80 * 400; k++) if ((k - t.t0) % t.dtClk === 0) { C.step(t, k, k / 80e6, 80e6); const v = t.x[t.ref.n]; if (prev > 0 && v <= 0) zc.push(k); prev = v; }
  const per = zc.length > 2 ? (zc[2] - zc[1]) / 80e6 : 0, f0 = 1 / (2 * Math.PI * Math.sqrt(1e-3 * 100e-9));
  check('inductor: 100 nF charged to 2 V across 1 mH rings at 1 / (2 pi sqrt(LC)) = 15.9 kHz (the solver\'s steps are a 64th of that period; its method damps the ringing faster than the 0.1 ohm winding would)',
    zc.length >= 3 && Math.abs(1 / per - f0) / f0 < 0.03, { zc: zc.slice(0, 4), f: per ? 1 / per : 0, f0, grid: t.dtClk });
  // the boost converter example
  const ex = EX.find(x => x.file === 'bb_smps_boost.spin2'), q = new P2Sim(); q.load((await compile(ex.text)).binary);
  const errs = q.setCircuit(P2Sim.findBreadboard(ex.text).text); q.run(200e6 * 0.03);
  let mx = 0, mxsw = 0, mn = 9, mxo = 0, on = 0, n = 0;
  for (let k = 0; k < 2500; k++) { q.run(q.now + 800); const v = q.circView(); mx = Math.max(mx, iL(v)); mxsw = Math.max(mxsw, v.nodes.sw); mn = Math.min(mn, v.nodes.out); mxo = Math.max(mxo, v.nodes.out); n++; if (v.parts.find(x => x.kind === 'npn').st !== 'off') on++; }
  q.setPart('R_LOAD', { r: 250 }); q.run(q.now + 200e6 * 0.03);
  let mn2 = 9, mx2 = 0, on2 = 0; for (let k = 0; k < 2500; k++) { q.run(q.now + 800); const v = q.circView(); mn2 = Math.min(mn2, v.nodes.out); mx2 = Math.max(mx2, v.nodes.out); if (v.parts.find(x => x.kind === 'npn').st !== 'off') on2++; }
  const o = { errs, peak_mA: +(mx * 1e3).toFixed(1), sw: +mxsw.toFixed(2), out: [+mn.toFixed(3), +mxo.toFixed(3)], on: +(on / n).toFixed(3), out250: [+mn2.toFixed(3), +mx2.toFixed(3)], on250: +(on2 / n).toFixed(3) };
  check('boost converter (the SMPS smart pin mode, the example): 5 V from 3.3 V into 1k - the output stays within 4.9 .. 5.2 V (the voltage input, a level-comparator pin on a divider, holds frames off), the inductor\'s current peaks at about 99 mA (the current input, a level-comparator pin on the shunt, ends each pulse), the switch node flies up to the output plus the diode; with four times the load (250 ohms) it still holds 5 V, switching about four times as often',
    !errs.length && mn > 4.9 && mxo < 5.2 && mx > 0.085 && mx < 0.105 && mxsw > 5.5 && mxsw < 5.95 && mn2 > 4.85 && mx2 < 5.2 && on2 > 2.5 * on && on2 < 6 * on, o);
  if (!ctx) return;
  // ── the window ──
  const pg = await ctx.newPage(); const perr = []; pg.on('pageerror', e => perr.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2 && window.spin2project);
  const e = (fn, arg) => pg.evaluate(fn, arg);
  await e(() => { const db = document.getElementById('bp-debug'); if (db.checked) db.click(); spin2project.openFile({ name: 'empty3.spin2' }, new TextEncoder().encode('PUB go()\n  repeat\n'), { asTop: true }); spin2breadboard.open(); });
  const picked = await e(() => { document.querySelector('.bb-ex').click(); const m = [...document.querySelectorAll('body > *')].pop(); const it = [...m.querySelectorAll('button')].find(x => /Boost converter/.test(x.textContent)); if (it) it.click(); return !!it; });
  let live = null;
  for (let i = 0; i < 200; i++) { await pg.waitForTimeout(150); live = await e(() => { const s = spin2vp2.state, c = s && s.circ; return c && c.nodes.out !== undefined ? { out: c.nodes.out, t: s.seconds, l: (c.parts.find(p => p.kind === 'l') || {}).i } : null; }); if (live && live.t > 0.02 && live.out > 4.85) break; }
  const hits = await e(() => ({ kinds: [...new Set(spin2breadboard.hits.map(h => h.kind))], parts: spin2breadboard.hits.filter(h => h.kind === 'part').length }));
  check('boost converter: the example opens from the Breadboard window\'s menu and runs - "out" at 5 V, its nine parts drawn (the inductor, the transistor, the diode among them)', picked && live && live.out > 4.85 && live.out < 5.25 && hits.parts === 9 && hits.kinds.includes('bjt'), { picked, live, hits });
  await e(() => spin2vp2.stop());
  const add = await e(async () => {
    spin2project.openFile({ name: 'empty4.spin2' }, new TextEncoder().encode('PUB go()\n  repeat\n'), { asTop: true });
    document.querySelector('.bb-add').click(); const m = [...document.querySelectorAll('body > *')].pop(); const it = [...m.querySelectorAll('*')].find(x => /^Inductor/.test(x.textContent) && !x.children.length); if (it) it.click();
    await new Promise(r => setTimeout(r, 200));
    const text = spin2project.textOf('empty4.spin2'), S = Breadboard.sim(), bb = S.findBreadboard(text), ps = bb ? S.parseBreadboard(bb.text) : { parts: [], errors: [1] };
    return { found: !!it, kinds: ps.parts.map(p => p.kind + ' ' + p.l).join(), errors: ps.errors.length };
  });
  check('inductor: "Add part" has it (l P0 GND 1m r=0.5); no page errors', add.found && add.kinds === 'l 0.001' && !add.errors && !perr.length, { add, perr });
  await pg.close();
};
if (require.main === module) (async () => {
  let pass = 0, fail = 0;
  const check = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 1400)); } else pass++; };
  const { chromium } = require('playwright'); const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } catch (err) { console.log(err); fail++; }
  await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
