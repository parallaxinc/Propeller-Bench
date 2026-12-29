// Check the Streamer window's replay (P2Sim.XfrRtl, a port of cog_xfr.sv driven by the cog's streamer instructions)
// against the simulator's own streamer: every command's NCO rollovers (nco[31] in the replay) must fall on the
// simulator's sample clocks (xRoll, fitted to silicon), and the replay's outp on the pins the simulator drove.
// usage: node tests/sim/xfr-cal.js [--v]
const { compile, P2Sim } = require('../simrun.js');
const V = process.argv.includes('--v');
const PROGS = {
  imm: `
CON _clkfreq = 200_000_000
DAT org
        dirh    #0 addpins 7
        setxfrq ##$4000_0000
        xinit   ##$4080_0000 | 8, ##%1011_0010
        xcont   ##$4080_0000 | 8, ##%0110_1101
        xzero   ##$4080_0000 | 6, ##%0011_1100
        xcont   ##$4080_0000 | 4, ##%0101
        waitxfi
        waitx   #50
        setxfrq ##$1234_5678
        xinit   ##$6080_0000 | 20, ##$8421_C3A5
        xzero   ##$6080_0000 | 12, ##$1357_9BDF
        xcont   ##$6080_0000 | 10, ##$2468_ACE0
        waitxfi
        waitx   #40
        xzero   ##$4080_0000 | 5, ##%10110
        waitxfi
        waitx   #40
        setq    ##$2000_0000
        xinit   ##$4080_0000 | 6, ##%110011
        xcont   ##$4080_0000 | 3, ##%101
        waitxfi
        mov     ptr, ##$3FFC
        wrlong  ##$DEADBEEF, ptr
        jmp     #$
ptr     long    0
`,
  // SETXFRQ under running commands (the NCO adds frq every clock), and SETQ + a buffered XCONT / XZERO (frq loads
  // from the buffer as the command starts), as bench74 has them on silicon
  frq: `
CON _clkfreq = 200_000_000
DAT org
        dirh    #0 addpins 7
        setxfrq ##$1000_0000
        xinit   ##$4080_0000 | 16, ##$A5C3_96E1
        waitx   #37
        setxfrq ##$0700_0000
        xcont   ##$4080_0000 | 12, ##$3C5A_1E87
        waitx   #60
        setxfrq ##$2345_6789
        setq    ##$0900_0000
        xcont   ##$4080_0000 | 10, ##$6B2D_94F0
        waitx   #20
        setxfrq ##$4000_0000
        setq    ##$3000_0000
        xzero   ##$4080_0000 | 8, ##$D2E1_0F78
        waitx   #30
        setxfrq ##$1800_0000
        waitxfi
        mov     ptr, ##$3FFC
        wrlong  ##$DEADBEEF, ptr
        jmp     #$
ptr     long    0
`,
  rfbyte: `
CON _clkfreq = 160_000_000
DAT org
        dirh    #8 addpins 7
        mov     pa, ##$1000
        mov     pb, #0
.fill   wrlong  pb, pa
        add     pb, ##$0403_0201
        add     pa, #4
        cmp     pa, ##$1100 wc
  if_c  jmp     #.fill
        rdfast  #0, ##$1000
        setxfrq ##$2000_0000
        xinit   ##$A091_0000 | 40, #0
        xcont   ##$A091_0000 | 30, #0
        waitxfi
        setxfrq ##$8000_0000
        rdfast  #0, ##$1000
        xinit   ##$8091_0000 | 64, #0
        xcont   ##$8091_0000 | 32, #0
        waitxfi
        mov     ptr, ##$3FFC
        wrlong  ##$DEADBEEF, ptr
        jmp     #$
ptr     long    0
`,
  // the scope / ADC capture modes (bench73's pins): cog 1 counts on P32..P43; P44 / P45 scope pins on P41 / P42,
  // P46 a SINC2 pin (16-clock samples) on P43, P47 a SINC3 pin on P48 (undriven); WRFAST to $1000
  scope: `
CON _clkfreq = 200_000_000
DAT org
        coginit #1, ##@wave
        wrpin   ##%0101 << 28 | %11010 << 1, #44 addpins 1
        wxpin   #0, #44
        wxpin   #2, #45
        wrpin   ##%0101 << 28 | %11000 << 1, #46
        wxpin   #%00_0100, #46
        wrpin   ##%0001 << 28 | %11000 << 1, #47
        wxpin   #%10_0101, #47
        dirh    #44 addpins 3
        setscp  #$40 | 11 << 2
        waitx   ##2000
        wrfast  #0, ##$1000
        setxfrq ##$2000_0000
        xinit   ##$F082_0000 | 40, #1
        xcont   ##$F086_0000 | 20, #0
        xcont   ##$F0C5_0000 | 20, #2
        waitx   #30
        setxfrq ##$1800_0000                    ' (under the running command: its rate changes at once, bench74)
        waitxfi
        setxfrq ##$0B00_0000
        xinit   ##$F0C3_0000 | 24, #3
        xcont   ##$F084_0000 | 16, #2
        waitxfi
        rdfast  #0, ##$8000
        mov     ptr, ##$3FFC
        wrlong  ##$DEADBEEF, ptr
        jmp     #$
ptr     long    0

        org
wave    or      dirb, ##$0FFF
.l      add     outb, ##$0A01
        waitx   #2
        jmp     #.l
`,
};
(async () => {
  let bad = 0;
  for (const [name, src] of Object.entries(PROGS)) {
    const r = await compile(src), p = new P2Sim(); p.load(r.binary); p.xfrWatch([0]);
    const hub = a => p.rdL(a) >>> 0;
    // (keep the simulator's commands: xhist keeps only the last few)
    const cmds = [], c = p.cogs[0], seen = new Set();
    while (p.now < 2e6 && hub(0x3FFC) !== 0xDEADBEEF) {
      p.run(p.now + 50);
      for (const s of c.xhist || []) if (!seen.has(s)) { seen.add(s); cmds.push(s); }
    }
    p.run(p.now + 100); p.xFlush(p.now);
    const w = p.xfrReplay(0, p.now, 60000), R = w.rows, N = P2Sim.XFR_SPAN;
    // replay rollovers (nco[31] while active: bit 19, act[0]: bit 0)
    const rt = []; for (let t = w.from; t < w.S.t; t++) { const f = R.f[t % N]; if ((f >>> 19) & 1 && (f & 1)) rt.push(t); }
    // simulator samples: k = 1..count of each command (sample 0 is at T, the command's first clock)
    const st = [];
    for (const s of cmds) { if (!s.count) continue; const cut = s.cut !== undefined ? s.cut : Infinity; for (let k = 1; k <= s.count; k++) { const t = P2Sim.xRoll(s, k); if (t < cut) st.push(t); } }
    const A = new Set(rt), B = new Set(st);
    const onlyR = rt.filter(t => !B.has(t)), onlyS = st.filter(t => !A.has(t));
    const ok = !onlyR.length && !onlyS.length;
    if (!ok) bad++;
    console.log(`${name}: ${cmds.length} commands, replay ${rt.length} rollovers, simulator ${st.length}: ${ok ? 'same clocks' : 'DIFFER'}` + (ok ? '' : `\n  replay only: ${onlyR.slice(0, 12).join(' ')}\n  simulator only: ${onlyS.slice(0, 12).join(' ')}`));
    if (V || !ok) for (const s of cmds) console.log(`  cmd D=$${(s.D >>> 0).toString(16)} T=${s.T} start=${s.start} count=${s.count} end=${s.end} f=$${(s.f >>> 0).toString(16)} first rolls ${[1, 2, 3].map(k => P2Sim.xRoll(s, k)).join(' ')}`);
    if (V || !ok) { const L = c.xlog; for (let i = 0; i < L.length; i += 7) console.log(`  log t=${L[i]} kind=${L[i + 1]} D=$${(L[i + 2] >>> 0).toString(16)} stall=${L[i + 6]}`); }
    // outp against the pins the simulator drove: the replay's outp (bits 0..7 or 8..15) at t vs the pin log at t + lag
    const pins = name === 'imm' || name === 'frq' ? 0 : 8, lags = new Map();
    for (let lag = -2; lag <= 10; lag++) {
      let diff = 0, n = 0;
      for (let t = w.from + 4; t < w.S.t - 12; t++) { const o = (R.oLo[t % N] >>> pins) & 255; let v = 0; for (let q = 0; q < 8; q++) v |= p.levelAt(pins + q, t + lag) << q; n++; if (o !== v) diff++; }
      lags.set(lag, diff);
    }
    const best = [...lags].sort((a, b) => a[1] - b[1])[0];
    console.log(`  outp vs the pins: best at pin = outp + ${best[0]} clocks, ${best[1]} clocks differ` + (V ? '  ' + [...lags].map(([l, d]) => l + ':' + d).join(' ') : ''));
    if (best[1] && V) { let k = 0; for (let t = w.from + 4; t < w.S.t - 12 && k < 40; t++) { const o = (R.oLo[t % N] >>> pins) & 255; let v = 0; for (let q = 0; q < 8; q++) v |= p.levelAt(pins + q, t + best[0]) << q; if (o !== v) { k++; console.log(`    t=${t} outp=${o.toString(2)} pins=${v.toString(2)} mod=$${R.mod[t % N].toString(16)} imm2=$${R.imm2[t % N].toString(16)}`); } } }
    if (best[1]) bad++;
    // a replay that can't reach back to the cog's start or an XINIT (XFR_FAR small) syncs from the simulator's
    // command at its first clock: from the next on, the same rows as the exact replay
    {
      const exact = { nco: R.nco.slice(), f: R.f.slice(), oLo: R.oLo.slice(), cnt: R.cnt.slice() }, far = P2Sim.XFR_FAR;
      let worst = 0, n = 0, how = new Set();
      for (const s of cmds.filter(s => s.xk !== 1)) {
        P2Sim.XFR_FAR = 10; p.xfrW = null;
        const to = Math.min(w.S.t, s.start + 60), w2 = p.xfrReplay(0, to, Math.max(1, to - s.start - 20)); how.add(w2.how);
        for (let t = Math.max(w2.from, s.start) + 1; t < w2.S.t; t++) { const j = t % N; n++; if (w2.rows.nco[j] !== exact.nco[j] || (w2.rows.f[j] & 0x3FF) !== (exact.f[j] & 0x3FF) || w2.rows.cnt[j] !== exact.cnt[j]) { worst++; if (V) console.log('    seeded differs at', t, 'start', s.start, 'xk', s.xk, 'nco', w2.rows.nco[j].toString(16), exact.nco[j].toString(16), 'f', (w2.rows.f[j] & 0x3FF).toString(2), (exact.f[j] & 0x3FF).toString(2), 'cnt', w2.rows.cnt[j], exact.cnt[j]); } }
      }
      P2Sim.XFR_FAR = far; p.xfrW = null;
      console.log(`  synced from the simulator's commands (${[...how].join(', ')}): ${n - worst} of ${n} clocks as the exact replay`);
      if (worst) bad++;
    }
    // the scope / ADC modes: each put (W.put, f bits 13-14) writes the clock's put_d (= imm2 a clock later: wf_scp
    // isn't a bit mode) - the replay's bytes, in order, must be the ones the simulator wrote to hub from $1000
    if (name === 'scope') {
      const pw = p.xfrReplay(0, p.now, 60000), PR = pw.rows, want = [];
      for (let t = pw.from; t < pw.S.t - 1; t++) { const put = (PR.f[t % N] >>> 13) & 3; if (!put) continue; const v = PR.imm2[(t + 1) % N] >>> 0; for (let b = 0; b < [0, 1, 2, 4][put]; b++) want.push((v >>> (8 * b)) & 255); }
      let diff = 0, first = -1; for (let i = 0; i < want.length; i++) if (p.rdB(0x1000 + i) !== want[i]) { diff++; if (first < 0) first = i; }
      const exp = 40 + 20 * 4 + 20 * 4 + 24 * 2 + 16 * 2, varied = new Set(want).size;
      const ok = !diff && want.length === exp && varied > 20;
      console.log(`  scope capture: replay ${want.length} bytes (${exp} expected, ${varied} distinct), ${want.length - diff} as the simulator wrote to hub` + (first >= 0 ? `; first differs at $${(0x1000 + first).toString(16)}: hub ${p.rdB(0x1000 + first)} replay ${want[first]}` : ''));
      if (!ok) bad++;
      if (V || diff) console.log('   ', want.map((v, i) => p.rdB(0x1000 + i) === v ? '' : `$${(0x1000 + i).toString(16)}:${p.rdB(0x1000 + i)}/${v}`).filter(Boolean).slice(0, 30).join(' '));
    }
  }
  console.log(bad ? `${bad} problem(s)` : 'all match');
  process.exitCode = bad ? 1 : 0;
})().catch(e => { console.log('ERR', e.stack); process.exitCode = 1; });
