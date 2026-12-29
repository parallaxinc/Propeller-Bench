// A7: the Scope's capture (worker scCapture) of smart pins and a cog pin against each pin's level clock by clock
const { P2Sim, compile, worker } = require('./lib.js');
const SRC = `CON _clkfreq = 200_000_000
DAT org
        wrpin   ##P_NCO_FREQ | P_OE, #0
        wxpin   #3, #0
        wypin   ##$0400_0000, #0
        dirh    #0
        wrpin   ##P_PWM_SAWTOOTH | P_OE, #4
        wxpin   ##(50 << 16) | 3, #4
        wypin   #20, #4
        dirh    #4
        wrpin   ##P_PULSE | P_OE | P_INVERT_OUTPUT, #8
        wxpin   ##(3 << 16) | 7, #8
        dirh    #8
        dirh    #5
        waitx   ##2000
.l      wypin   #5, #8
        outnot  #5
        add     n, #1
        and     n, #31
        wypin   n, #4
        waitx   #197
        jmp     #.l
n       long    0
`;
(async () => {
  const r = await compile(SRC), PINS = [8, 0, 5, 4], W = worker(), SPAN = 3000;
  const p0 = new P2Sim(); p0.load(r.binary); while (!p0.smart[8].mode) p0.run(p0.now + 100);
  const T = Math.floor(p0.now) + 40000, truth = {};
  for (const q of PINS) truth[q] = new Int8Array(T + 1).fill(-2);
  while (p0.now < T) { p0.run(p0.now + 1); const t = Math.floor(p0.now) - 2; for (const q of PINS) { const v = p0.drivenLevel(q, t); truth[q][t] = v === null ? -1 : v; } }
  for (const how of ['clock', 'run']) {
    W.take();
    if (how === 'clock') { W.send({ type: 'load', run: 1, image: r.binary, lineMap: null, breakpoints: [], paused: true }); W.send({ type: 'clock', n: T }); }
    else { W.send({ type: 'load', run: 2, image: r.binary, lineMap: null, breakpoints: [] }); W.send({ type: 'speed', speed: 0.0004 }); await W.wait(900); W.send({ type: 'pause' }); await W.wait(30); const n = T - W.now(); if (n <= 0) { console.log('ran past T', W.now()); continue; } W.send({ type: 'clock', n }); }
    await W.wait(30); W.take();
    const f = W.X('p2.freq');
    W.send({ type: 'scope', cfg: { ch: PINS, trig: { ch: 0, edge: 'rise', level: 1.65 }, win: SPAN / f, pre: 0.5, mode: 'auto', cols: 600, run: true } });
    await W.wait(50);
    const m = W.last('scope'); if (!m || !m.cap) { console.log(how, 'no capture', m && m.state); continue; }
    const cap = m.cap, c0 = W.X(`scClk(${cap.from})`), c1 = W.X(`scClk(${cap.to})`), res = [];
    for (let q = 0; q < 4; q++) {
      const ch = cap.ch[q], pin = PINS[q]; let bad = 0, n = 0, first = -1;
      for (let j = 0; j < cap.cols; j++) {
        // the column's clocks: [a, b); the capture's events are at their clock's time: the level during the column = the truth's over it
        const a = Math.round(c0 + (c1 - c0) * j / cap.cols), b = Math.round(c0 + (c1 - c0) * (j + 1) / cap.cols);
        let lo = 9, hi = -9; for (let t = a; t < b; t++) { const v = truth[pin][t]; if (v === -2) { lo = 9; break; } lo = Math.min(lo, v); hi = Math.max(hi, v); }
        if (lo === 9 || b > T - 4) continue; n++;
        const mn = ch.mn[j] > 1.65 ? 1 : ch.mn[j] === ch.mn[j] ? 0 : -1, mx = ch.mx[j] > 1.65 ? 1 : ch.mx[j] === ch.mx[j] ? 0 : -1;
        if (mn !== lo || mx !== hi) { bad++; if (first < 0) first = j; }
      }
      res.push(`P${pin} (${ch.kind}): ${bad} of ${n} columns differ${first >= 0 ? ', first ' + first : ''}`);
    }
    console.log(how, `capture ${Math.round(c0)} .. ${Math.round(c1)} of ${T}, trig ${cap.trig}:\n   ` + res.join('\n   '));
    W.send({ type: 'scope', cfg: null }); W.send({ type: 'stop' });
  }
})().catch(e => console.log('ERR', e.stack));
