// A8: what the page is sent, by slicing. The same program through the worker in run slices of different lengths (a
// snapshot after each, as tick() does): the monitors' frames, the pin changes (as the page keeps them: `resendFrom`
// drops the ones from there on), the DAC changes and the serial text must be the same whatever the slices were.
//   node tests/audit/a8.js [program ...]
const path = require('path'), { ROOT, PROGS, worker, sha, diff, compile, P2Sim } = require('./lib.js');
// the breadboard examples (their circuit goes with the load), and a program with DEBUG (the serial text)
const EX = require(path.join(ROOT, 'src/bb-examples.js'));
for (const ex of EX) PROGS['bb-' + ex.file.replace('.spin2', '')] = async () => { const r = await compile(ex.text, { debug: true }); r.circuit = P2Sim.findBreadboard(ex.text).text; return r; };
PROGS.debug = async () => compile('CON _clkfreq = 200_000_000\nPUB go() | i\n  repeat\n    debug(udec(i), " ", uhex(getct()))\n    pinwrite(8 addpins 7, i++)\n    waitus(700)\n', { debug: true });
const W = worker();
const pick = process.argv.slice(2);
const CASES = { debug: 6e6, smart: 3e6, xfr: 3e6, csc: 8e6, rgb8: 4e6, smiley: 16e6, ntsc: 16e6, vga: 20e6, hdmi: 12e6, modes: 8e6, spin: 6e6, audit: 4e6 };
const SLICES = { '40000': () => 40000, '200000': () => 200000, 'odd': i => [7919, 1, 33333, 250001, 64, 99991][i % 6], '1M': () => 1e6 };
for (const ex of EX) CASES['bb-' + ex.file.replace('.spin2', '')] = 12e6;
let runId = 1000;
async function one(bin, T, slice, circuit) {
  W.take(); W.send({ type: 'load', run: ++runId, image: bin, lineMap: null, breakpoints: [], paused: true, pinWatch: [], xfrWatch: [], cscWatch: [], circuit });
  await W.wait(5);
  const step = W.X('(function (end) { p2.run(end, 200000); if (p2.rtl) p2.rtlRun(p2.now); drainDac(); ckTake(); snapshot({}); })');
  const mon = {}, ev = [], dac = [], busy = []; let ser = '', nres = 0;
  const eat = () => {
    for (const m of W.take()) {
      if (m.type === 'monitor') { (mon[m.id] = mon[m.id] || []).push([m.w, m.h, m.title, m.seconds, !!m.nosig, sha1(m.img)]); continue; }
      if (m.type !== 'state' || m.run !== runId) continue;
      if (m.resendFrom != null) { nres++; let k = ev.length; while (k > 0 && ev[k - 1].s >= m.resendFrom) k--; ev.length = k; }
      for (const e of m.changes) ev.push(e);
      for (const e of m.dacChanges || []) dac.push(e);
      if (m.busy) busy.push(m.busy); if (m.busyW) busy.push(...m.busyW);
      for (const s of m.serial || []) ser += JSON.stringify(s);
      fin = { out: m.out, dir: m.dir, inp: m.inp, smart: m.smart, cogs: m.cogs, dac: m.dac, circ: m.circ, seconds: m.seconds, instructions: m.instructions, halted: m.halted };
    }
  };
  let fin = null;
  for (let i = 0; W.now() < T; i++) { step(Math.min(T, W.now() + slice(i))); eat(); }
  // stopped at T: the breadboard's and the sources' waveforms and the pin rows of the last 2 ms, as the trace asks for them
  const sec = fin.seconds;
  W.take(); W.send({ type: 'compWave', id: 1, from: sec - 0.0002, to: sec - 0.00005, cols: 600 }); W.send({ type: 'hdmiBits', id: 2, from: sec - 60e-6, to: sec - 20e-6 });
  W.send({ type: 'srcTrace', span: 0.002, cols: 400 }); W.send({ type: 'pinRows', pins: [0, 1, 2, 3, 4, 8, 16, 17, 56, 57], span: 0.002, cols: 400 });
  for (const m of W.take()) if (m.type === 'srcWave' || m.type === 'pinRows' || m.type === 'compWave' || m.type === 'hdmiBits') { const { run, ...v } = m; fin[m.type] = v; }
  W.send({ type: 'srcTrace', span: 0 }); W.send({ type: 'pinRows', pins: [] }); W.send({ type: 'stop' });
  let ord = 0; for (let i = 1; i < ev.length; i++) if (ev[i].t < ev[i - 1].t) ord++;
  const hd = sha(); dac.sort((a, b) => a[0] - b[0] || a[1] - b[1]); for (const d of dac) hd.add(d);
  return { mon, fin, ord, nres, busyL: busy, dac: dac.length + ':' + hd.hex(), busy: busy.length, dacN: dac.length, ser: ser.length + ':' + sha1(ser), ev, dacL: dac };
}
// the events as the trace draws them, outside the stretches either run left out as busy (too many edges for one
// report: by design): the levels between changes (two entries at one clock: the later one counts)
function evHash(ev, B) {
  B = B.map(b => [b.from, b.to]).sort((a, b) => a[0] - b[0]); const M = []; for (const b of B) { if (M.length && b[0] <= M[M.length - 1][1]) M[M.length - 1][1] = Math.max(M[M.length - 1][1], b[1]); else M.push(b.slice()); }
  const he = sha(), L = []; let last = null, k = 0;
  for (const e of ev) { while (k < M.length && M[k][1] < e.s) k++; if (k < M.length && e.s >= M[k][0]) continue; if (last && e.t === last.t) { L[L.length - 1] = e; last = e; continue; } L.push(e); last = e; }
  for (const e of L) he.add([e.t, e.o0, e.o1, e.d0, e.d1]);
  return { h: L.length + ':' + he.hex(), L };
}
function sha1(x) { const h = sha(); if (typeof x === 'string') h.add(x); else h.buf(x); return h.hex(); }
(async () => {
  let bad = 0;
  for (const name of Object.keys(CASES)) if (!pick.length || pick.includes(name)) {
    const r = await PROGS[name](), T = CASES[name]; let R = null;
    console.log(name);
    for (const sn of Object.keys(SLICES)) {
      const t0 = Date.now(), v = await one(r.binary, T, SLICES[sn], r.circuit);
      const ms = Object.keys(v.mon).map(k => `${k} ${v.mon[k].length} frames`).join(', ') || 'no monitor';
      const out = [];
      if (!R) { R = v; v.events = evHash(v.ev, v.busyL).h; }
      else {
        const B = v.busyL.concat(R.busyL), a = evHash(v.ev, B), b = evHash(R.ev, B); v.events = a.h;
        if (a.h !== b.h) { let i = 0; const A = a.L, Bq = b.L; while (i < A.length && i < Bq.length && A[i].t === Bq[i].t && A[i].o0 === Bq[i].o0 && A[i].o1 === Bq[i].o1 && A[i].d0 === Bq[i].d0 && A[i].d1 === Bq[i].d1) i++; out.push(`events ${a.h} | ${b.h}, first at [${i}] ${JSON.stringify(A[i])} | ${JSON.stringify(Bq[i])} (before: ${JSON.stringify(A[i - 1])})`); }
        if (v.dac !== R.dac && v.dacN < R.dacN) v.dac += ' (thinned: over 64000 in one report, by design)';
        else if (v.dac !== R.dac) { let i = 0; while (i < v.dacL.length && i < R.dacL.length && JSON.stringify(v.dacL[i]) === JSON.stringify(R.dacL[i])) i++; out.push(`dac ${v.dac} | ${R.dac}, first at [${i}] ${JSON.stringify(v.dacL[i])} | ${JSON.stringify(R.dacL[i])}`); }
        { const d = diff(JSON.parse(JSON.stringify(v.fin, (k, x) => typeof x === 'number' && x !== x ? 'NaN' : x)), JSON.parse(JSON.stringify(R.fin, (k, x) => typeof x === 'number' && x !== x ? 'NaN' : x))); if (d.length) out.push('at the end: ' + d.slice(0, 5).join(' ; ')); }
        if (v.ser !== R.ser) out.push(`serial ${v.ser} | ${R.ser}`);
        for (const k of new Set([...Object.keys(v.mon), ...Object.keys(R.mon)])) {
          const a = v.mon[k] || [], b = R.mon[k] || []; let i = 0; while (i < a.length && i < b.length && JSON.stringify(a[i]) === JSON.stringify(b[i])) i++;
          if (i < a.length || i < b.length) out.push(`monitor ${k}: ${a.length} | ${b.length} frames, first different [${i}] ${JSON.stringify(a[i])} | ${JSON.stringify(b[i])}`);
        }
      }
      if (v.ord) out.push(`${v.ord} events out of order`);
      bad += out.length;
      console.log(`  slices ${sn}: events ${v.events} (resent ${v.nres}, busy ${v.busy}) dac ${v.dac} serial ${v.ser}; ${ms} (${((Date.now() - t0) / 1000).toFixed(1)} s)${out.length ? '\n    DIFFERS: ' + out.join('\n    ') : ''}`);
    }
  }
  console.log(bad ? bad + ' differences' : 'all the same');
})().catch(e => console.log('ERR', e.stack));
