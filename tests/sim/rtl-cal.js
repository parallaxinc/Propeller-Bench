// Calibrate / check the Smart pin window's RTL replay (P2Sim.PinRtl) against the simulator's own smart pins:
// a program reads several smart pins with RDPIN in a loop and stores what it got; the replay's C/Z/R register at
// each RDPIN's clock must hold the same value, and its IN the simulator's IN.
// usage: node tests/sim/rtl-cal.js [--search [pins]] [--rises] [--dbg pin] [--all]
const path = require('path');
const { compile, P2Sim } = require('../simrun.js');
const SRC = `
CON _clkfreq = 200_000_000
DAT org
        wrpin   ##P_NCO_FREQ | P_OE, #0
        wxpin   #1, #0
        wypin   ##$0400_0000, #0
        dirh    #0
        wrpin   ##P_COUNT_HIGHS | P_MINUS2_A, #2
        wxpin   #100, #2
        dirh    #2
        wrpin   ##P_PWM_SAWTOOTH | P_OE, #4
        wxpin   ##(50 << 16) | 3, #4
        wypin   #20, #4
        dirh    #4
        wrpin   ##P_ASYNC_TX | P_OE, #6
        wxpin   ##(10 << 16) | 7, #6
        dirh    #6
        wrpin   ##P_HIGH_TICKS | P_PLUS1_A, #3
        dirh    #3
        wrpin   ##P_PULSE | P_OE, #8
        wxpin   ##(3 << 16) | 7, #8
        dirh    #8
        wrpin   ##P_REG_UP_DOWN | P_MINUS2_A | P_PLUS2_B, #10
        dirh    #10
        wrpin   ##P_ADC_SCOPE | P_MINUS2_A, #12
        wxpin   ##%01_000100_11_010101_00, #12
        dirh    #12
        mov     ptr, ##$4000
        mov     ptr2, ##$8000
        mov     n, #300
loop    getct   tt
        mov     v, ina
        wrlong  tt, ptr2
        add     ptr2, #4
        wrlong  v, ptr2
        add     ptr2, #4
        rdpin   v, #0
        wrlong  v, ptr
        add     ptr, #4
        rdpin   v, #2
        wrlong  v, ptr
        add     ptr, #4
        rdpin   v, #4
        wrlong  v, ptr
        add     ptr, #4
        testp   #6 wc
  if_c  wypin   n, #6
  if_c  wypin   n, #8
        rdpin   v, #6
        wrlong  v, ptr
        add     ptr, #4
        rdpin   v, #3
        wrlong  v, ptr
        add     ptr, #4
        rdpin   v, #8
        wrlong  v, ptr
        add     ptr, #4
        rdpin   v, #10
        wrlong  v, ptr
        add     ptr, #4
        rdpin   v, #12
        wrlong  v, ptr
        add     ptr, #4
        waitx   n
        djnz    n, #loop
        wrlong  ##$DEADBEEF, ##$3FFC
        jmp     #$
ptr     long    0
ptr2    long    0
tt      long    0
n       long    0
v       long    0
`;
const ORDER = [0, 2, 4, 6, 3, 8, 10, 12];
// for tests/run.js: per pin, how many of the 300 RDPIN results the replay matches (at the default lags), and how many
// of the program's 300 INA samples its pin_in matches (pin_in RTL_INA clocks earlier)
const RTL_INA = 0;
async function check() {
  const r = await compile(SRC), p = new P2Sim(); p.load(r.binary);
  const hubL = a => (p.hub[a] | (p.hub[a + 1] << 8) | (p.hub[a + 2] << 16) | (p.hub[a + 3] << 24)) >>> 0;
  while (p.now < 4e6 && hubL(0x3FFC) !== 0xDEADBEEF && p.nextTime() !== Infinity) p.run(p.now + 20000);
  p.run(p.now + 200);
  const end = Math.floor(p.now), out = {};
  ORDER.forEach((pin, j) => {
    const C = p.pinCmd[pin], ts = []; for (let i = 0; i < C.length; i += 3) if (C[i + 1] === 1 && C[i + 2] === 1) ts.push(C[i]);
    const reads = ts.slice(0, 300).map((t, k) => ({ t, v: hubL(0x4000 + (k * ORDER.length + j) * 4) }));
    const q = new P2Sim(); q.load(r.binary); q.rtlWatch(pin);
    const R = new Uint32Array(end + 2), N = new Uint8Array(end + 2);
    q.rtl.onStep = s => { if (s.t <= end) { R[s.t] = s.r; N[s.t] = s.pin_in; } };
    while (q.now < end) q.run(Math.min(end, q.now + 20000));
    q.rtlRun(end);
    let rd = 0, inn = 0;
    for (const e of reads) if (R[e.t - P2Sim.RTL_RD] === e.v) rd++;
    for (let k = 0; k < 300; k++) { const t = hubL(0x8000 + k * 8) + 2; if (N[t - RTL_INA] === ((hubL(0x8000 + k * 8 + 4) >>> pin) & 1)) inn++; }
    out[pin] = { rd, n: reads.length, inn, mode: P2Sim.PinRtl.MODE_NAME[(p.smart[pin].mode >>> 1) & 31] };
  });
  return out;
}
// PinRtl alone, clock by clock (no simulator): sequences that follow from the Verilog
function unit() {
  const R = P2Sim.PinRtl, res = {};
  const run = (s, n, f) => { const I = { k: 0, d: 0, dir: s.dirq, out: 0, pi: 0, rnd: 0, filt: 0, odd: 0 }; const tr = []; for (let i = 0; i < n; i++) { I.k = 0; I.d = 0; if (f) f(I, i); R.step(s, I); tr.push(s.out); } return tr; };
  const cmd = (s, k, d, dir) => run(s, 1, I => { I.k = k; I.d = d; if (dir !== undefined) I.dir = dir; });
  {   // async TX (%11110), 4-clock bits, 8 bits: WYPIN $55 goes out as a start bit, 1 0 1 0 1 0 1 0 (LSB first), a stop bit
    const s = R.st(); cmd(s, 1, (0x1E << 1) | 0x40, 0); cmd(s, 2, (4 << 16) | 7, 0); run(s, 3, I => { I.dir = 1; });
    const tr = run(s, 70, (I, i) => { I.dir = 1; if (i === 0) { I.k = 3; I.d = 0x55; } });
    const t0 = tr.indexOf(0), bits = []; for (let k = 0; k < 10; k++) bits.push(tr[t0 + 2 + 4 * k]);
    res.tx = { bits: bits.join(''), len: s.sq & 31, ok: bits.join('') === '0101010101' && tr.slice(t0, t0 + 4).every(v => v === 0) && tr[t0 - 1] === 1 };
  }
  {   // A-B quadrature (%01011, B = the +1 pin): 8 steps one way, then 4 back; X = 0, so Z is reported every clock
    const s = R.st(); cmd(s, 1, (0x0B << 1) | 0x01000000, 0); run(s, 3, I => { I.dir = 1; });
    const Q = [0, 1, 3, 2], seq = []; for (let i = 0; i < 8; i++) seq.push(Q[(i + 1) & 3]); for (let i = 0; i < 4; i++) seq.push(Q[(7 - i) & 3]);
    // (5 clocks a step: the result is 4 clocks behind the pins: a / b, msd, zq, then C/Z/R)
    const zs = []; for (const ab of seq) { run(s, 5, I => { I.dir = 1; I.pi = ((ab >> 1) & 1) | ((ab & 1) << 1); }); zs.push(s.r | 0); }
    res.quad = { z8: zs[7], z12: zs[11], ok: Math.abs(zs[7]) === 8 && zs[11] === zs[7] / 2 };
  }
  {   // NCO frequency (%00110): base period 1, Y = $4000_0000: Z climbs by Y a clock, carries every 4th, OUT = Z[31] (2 high, 2 low), IN rises
    const s = R.st(); cmd(s, 1, (0x06 << 1) | 0x40, 0); cmd(s, 2, 1, 0); cmd(s, 3, 0x40000000, 0);
    const tr = run(s, 40, I => { I.dir = 1; });
    const per = tr.slice(20, 36).join('');
    res.nco = { per, in: s.pin_in, ok: /^(0011|0110|1100|1001){4}$/.test(per) && s.pin_in === 1 && (s.zq & 0x3FFFFFFF) === 0 };
  }
  {   // long repository (%00001, not DAC mode): WXPIN's long is what RDPIN reads, IN rises. In reset a WXPIN still writes
      // zq (pin_mod: zh / zl on wx && dat) but raises nothing, so C/Z/R (what RDPIN reads) keeps the old long
    const s = R.st(); cmd(s, 1, 0x01 << 1, 0); run(s, 3, I => { I.dir = 1; });
    cmd(s, 2, 0x12345678, 1); run(s, 2, I => { I.dir = 1; });
    const a = { r: s.r >>> 0, in: s.pin_in };
    run(s, 3, I => { I.dir = 0; }); cmd(s, 2, 0xCAFE, 0); run(s, 2, I => { I.dir = 0; });
    res.repo = { a, b: { z: s.zq >>> 0, r: s.r >>> 0, in: s.pin_in }, ok: a.r === 0x12345678 && a.in === 1 && s.zq === 0xCAFE && s.r === 0x12345678 && s.pin_in === 0 };
  }
  {   // the names: every mode group's fields lie within their registers, and no two names claim the same bit
    let bad = [];
    for (const [g, M] of Object.entries(R.MODES)) {
      const seen = new Set();
      for (const [reg, hi, lo, name] of M.fields) { const w = { sq: 16, xq: 32, yq: 32, zq: 32, a: 2, b: 2 }[reg]; if (!(hi >= lo && lo >= 0 && hi < w)) bad.push(g + ' ' + name);
        for (let b = lo; b <= hi; b++) { const k = reg + b; if (seen.has(k)) bad.push(g + ' ' + name + ' ' + k); seen.add(k); } }
    }
    res.names = { bad, ok: !bad.length };
  }
  return res;
}
module.exports = { check, unit };
if (require.main === module) (async () => {
  if (process.argv.length <= 2) { console.log(await check()); return; }
  const r = await compile(SRC);
  const p = new P2Sim(); p.load(r.binary);
  const hubL =a => (p.hub[a] | (p.hub[a + 1] << 8) | (p.hub[a + 2] << 16) | (p.hub[a + 3] << 24)) >>> 0;
  while (p.now < 4e6 && hubL(0x3FFC) !== 0xDEADBEEF && p.nextTime() !== Infinity) p.run(p.now + 20000);
  p.run(p.now + 200);
  if (process.argv.includes('--dbg')) {
    const pin = +process.argv[process.argv.indexOf('--dbg') + 1]; p.rtlWatch(pin); const s = p.rtl.s, t1 = p.pinCmd[pin][0] + 5000;
    p.rtlRun(t1); let line = '';
    for (let t = t1; t < t1 + 400; t++) { p.rtlRun(t + 1); line += `${s.a & 1}${s.b & 1}${(s.sq & 3)} `; }
    console.log(p.rtl.s.wq.toString(16), line); return;
  }
  // each pin's RDPIN clocks (the command log's acks) and the values the program stored
  const reads = {};
  ORDER.forEach((pin, j) => { const C = p.pinCmd[pin], ts = []; for (let i = 0; i < C.length; i += 3) if (C[i + 1] === 1 && C[i + 2] === 1) ts.push(C[i]);
    reads[pin] = ts.slice(0, 300).map((t, k) => ({ t, v: hubL(0x4000 + (k * ORDER.length + j) * 4) })); });
  const end = Math.floor(p.now);
  // the replay runs beside the simulator, as in the worker (watched from the load on)
  const runOne = (pin, L) => {
    Object.assign(P2Sim, L);
    const q = new P2Sim(); q.load(r.binary); q.rtlWatch(pin);
    const R = new Uint32Array(end + 2), N = new Uint8Array(end + 2);
    q.rtl.onStep = s => { if (s.t <= end) { R[s.t] = s.r; N[s.t] = s.pin_in; } };
    while (q.now < end) q.run(Math.min(end, q.now + 20000));
    q.rtlRun(end);
    return { R, N };
  };
  const score = (pin, L, rd) => { const { R } = runOne(pin, L); let ok = 0; const bad = []; for (const e of reads[pin]) { const tt = e.t - rd; if (tt >= 0 && R[tt] === e.v) ok++; else if (bad.length < 4) bad.push([e.t, e.v.toString(16), (R[tt] >>> 0).toString(16)]); } return { ok, n: reads[pin].length, bad }; };
  if (process.argv.includes('--rises')) {        // P10's A rises as the replay saw them vs P8's edges in the pin log
    Object.assign(P2Sim, { RTL_CMD: 2, RTL_DIR: 2, RTL_IN: -3 });
    const q = new P2Sim(); q.load(r.binary); q.rtlWatch(10); const ra = [];
    q.rtl.onStep = s => { if ((s.a & 3) === 1) ra.push(s.t); };
    while (q.now < end) { q.run(Math.min(end, q.now + 20000)); q.flushWaves(); }
    q.rtlRun(end);
    const le = []; let prev = 0; for (const e of q.log) { const v = (e.o0 >>> 8) & 1; if (v && !prev) le.push(e.t); prev = v; }
    const r10 = reads[10]; console.log('reads', r10.slice(0, 6).map(e => [e.t, e.v | 0]));
    const cnt = (L, a, b) => L.filter(t => t > a && t <= b).length;
    for (let k = 0; k < 6; k++) { const a = r10[k].t, b = r10[k + 1].t; console.log(a, b, 'sim d', (r10[k + 1].v | 0) - (r10[k].v | 0), 'rtl rises', cnt(ra, a, b), 'log rises', cnt(le, a, b)); }
    console.log('rtl first', ra.slice(0, 10), 'log first', le.slice(0, 10));
    return;
  }
  if (process.argv.includes('--search')) {
    const only = process.argv.slice(process.argv.indexOf('--search') + 1).map(Number).filter(n => !isNaN(n));
    for (const pin of only.length ? only : ORDER) {
      let best = null;
      for (let c = 2; c <= 2; c++) for (let d = 0; d <= 4; d++) for (let i = -6; i <= -1; i++) {
        const { R } = runOne(pin, { RTL_CMD: c, RTL_DIR: d, RTL_IN: i });
        for (let rd = -3; rd <= 4; rd++) { let ok = 0; for (const e of reads[pin]) { const tt = e.t - rd; if (tt >= 0 && R[tt] === e.v) ok++; } if (!best || ok > best[0].ok) best = [{ ok, c, d, i, rd }]; else if (ok === best[0].ok) best.push({ c, d, i, rd }); }
      }
      console.log('P' + pin, reads[pin].length, JSON.stringify(best));
    }
    return;
  }
  const t1 = reads[0][0].t;
  for (const pin of ORDER) {
    const L = { RTL_CMD: P2Sim.RTL_CMD, RTL_DIR: P2Sim.RTL_DIR, RTL_IN: P2Sim.RTL_IN };
    const sc = score(pin, L, P2Sim.RTL_RD), { N } = runOne(pin, L), sp = p.smart[pin];
    // IN: the simulator's flag (as a cog sees it) against the replay's pin_in, at the best offset
    let best = null;
    // (the program's INA samples: GETCT, then MOV v, INA two clocks on)
    const S = []; for (let k = 0; k < 300; k++) S.push([hubL(0x8000 + k * 8) + 2, (hubL(0x8000 + k * 8 + 4) >>> pin) & 1]);
    const ones = S.reduce((a, e) => a + e[1], 0);
    for (let k = -4; k <= 6; k++) { let ok = 0; for (const [t, v] of S) if (N[t - k] === v) ok++; if (!best || ok > best.ok) best = { k, ok, n: S.length, ones }; }
    console.log('P' + pin, P2Sim.PinRtl.MODE_NAME[(sp.mode >>> 1) & 31], sc, 'IN', best);
  }
})().catch(e => { console.error(e); process.exit(1); });
