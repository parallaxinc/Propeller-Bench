// A5: the rows (pinRows) of waveform pins against the truth - each pin's level recorded clock by clock as the run
// goes (drivenLevel at the clock itself, when its description is current) - whatever the slicing
const { P2Sim, compile } = require('./lib.js');
const SRC = `CON _clkfreq = 200_000_000
DAT org
        wrpin   ##P_NCO_FREQ | P_OE, #0
        wxpin   #3, #0
        wypin   ##$0400_0000, #0
        dirh    #0
        wrpin   ##P_PULSE | P_OE | P_INVERT_OUTPUT, #8
        wxpin   ##(3 << 16) | 7, #8
        dirh    #8
        wrpin   ##P_TRANSITION | P_OE, #10
        wxpin   #9, #10
        dirh    #10
        waitx   ##2000
.l      wypin   #5, #8
        wypin   #6, #10
        add     n, #1
        test    n, #15 wz
 if_z   wypin   f, #0
 if_z   add     f, ##$0100_0000
        waitx   #197
        jmp     #.l
n       long    0
f       long    $0500_0000
`;
(async () => {
  const r = await compile(SRC), PINS = [0, 8, 10], SPAN = 3000;
  // truth: one clock at a time, each pin's level at clock t - 2 (its description then is the one in force)
  const p0 = new P2Sim(); p0.load(r.binary); while (!p0.smart[10].mode) p0.run(p0.now + 100);
  const T0 = Math.floor(p0.now), T = T0 + 30000, truth = {};
  for (const q of PINS) truth[q] = new Int8Array(T + 1).fill(-2);
  while (p0.now < T) { p0.run(p0.now + 1); const t = Math.floor(p0.now) - 2; for (const q of PINS) { const v = p0.drivenLevel(q, t); truth[q][t] = v === null ? -1 : v; } }
  for (const mode of ['tick', 'big']) {
    const p = new P2Sim(); p.dacTrace = true; p.load(r.binary);
    while (p.now < T) { p.run(Math.min(T, p.now + (mode === 'tick' ? 4000 : 1e6)), 200000); if (mode === 'tick') p.flushWaves(); }
    const R = p.pinRows(PINS, T - SPAN, T, SPAN, { clk: true, full: true }), K = P2.RTL_OUT_PIN + p.padProp();
    const res = [];
    for (const q of PINS) {
      // row column j = clock T - SPAN + j: out = drivenLevel(c + K); the pin's voltage v = level at c + PIN_IN
      const X = R.pins[q]; let bo = 0, bv = 0, n = 0, first = -1;
      for (let j = 0; j < SPAN - 12; j++) { const c = T - SPAN + j; if (c + K > T - 3) break; n++;
        if (X.out[0][j] !== truth[q][c + K]) { bo++; if (first < 0) first = c; }
        const tv = truth[q][c + P2.PIN_IN]; if ((X.v[0][j] > 1.65 ? 1 : 0) !== (tv < 0 ? 0 : tv)) bv++; }
      // the log itself
      const srt = p.log.slice().sort((a, b) => a.t - b.t); let i = 0, cur = -1, bl = 0;
      for (let t = 0; t <= T - 3; t++) { while (i < srt.length && srt[i].t <= t) { const e = srt[i++]; cur = (e.d0 >>> q) & 1 ? (e.o0 >>> q) & 1 : -1; } if (t >= T0 + 20 && truth[q][t] !== -2 && cur !== truth[q][t]) bl++; }
      res.push(`P${q}: rows OUT wrong ${bo} / ${n}${first >= 0 ? ' (first ' + first + ')' : ''}, pin voltage wrong ${bv}; log wrong on ${bl} clocks of ${T - T0}`);
    }
    console.log(mode, 'gaps', p.waveGaps ? p.waveGaps.length / 3 : 0, '\n   ' + res.join('\n   '));
  }
})().catch(e => console.log('ERR', e.stack));
const P2 = require('./lib.js').P2Sim;
