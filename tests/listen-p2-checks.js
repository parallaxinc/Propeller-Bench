// (v242-pre25) LISTEN, A P2 PIN'S DIGITAL OUTPUT. Chip, 9 Dec 2026: "Let's have the Listen be able to play digital
// output from the P2, also." A P2 program makes a 500 Hz tone three ways at once: a sawtooth PWM smart pin on P10
// (a frame of 20 clocks: a megahertz), an NCO in duty mode on P12 (its base period one clock: an edge nearly every
// clock, far too many to hand over one by one), each a quarter and three quarters of the time high by turns, a
// millisecond each - and P11 toggled by the program every two milliseconds. Called from run.js; also alone.
// (v242, THE ONE RECORDER - Chip: "Is there a way to generalize its approach for I/O pins?") the same list now has
// a DAC pin (P8, two levels by turns) and a breadboard node (flt: P11 through 1k onto 1 uF), all in volts.
const path = require('path');
const SRC = `CON _clkfreq = 20_000_000
{ breadboard
  r P11 flt 1k
  c flt GND 1u
}
PUB go() | t
  wrpin(8, P_DAC_990R_3V | 64 << 8)
  pinlow(8)
  pinstart(10, P_PWM_SAWTOOTH | P_OE, 1 | 20 << 16, 5)
  pinstart(12, P_NCO_DUTY | P_OE, 1, $4000_0000)
  pinlow(11)
  t := getct()
  repeat
    wypin(10, 15)
    wypin(12, $C000_0000)
    wrpin(8, P_DAC_990R_3V | 192 << 8)
    pintoggle(11)
    waitct(t += clkfreq / 1000)
    wypin(10, 5)
    wypin(12, $4000_0000)
    wrpin(8, P_DAC_990R_3V | 64 << 8)
    waitct(t += clkfreq / 1000)
`;
module.exports = async function listenP2Checks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2 && window.PropellerBench);
  const e = (fn, arg) => pg.evaluate(fn, arg);
  await e(src => { PropellerBench.open('tone.spin2', src, { top: true, replace: true }); document.getElementById('vp2-run').click(); }, SRC);
  await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.chip === 'p2' && spin2vp2.state.seconds > 0.09, null, { timeout: 120000 }).catch(() => {});
  // (while it runs: the thread answers from what has been handed over so far)
  const live = await e(async () => { const a = await spin2vp2.listen({}); return a && a.pins ? a.pins.map(p => p[0]).sort((x, y) => x - y) : null; });
  await e(() => { const b = document.getElementById('vp2-run'); if (spin2vp2.state.running && b) b.click(); });
  await pg.waitForFunction(() => spin2vp2.state && !spin2vp2.state.running, null, { timeout: 20000 }).catch(() => {});
  await e(() => document.getElementById('vp2-listen').click());
  await pg.waitForFunction(() => { const s = document.getElementById('lis-pin'); return s && [...s.options].some(o => /^P10 /.test(o.textContent)); }, null, { timeout: 5000 }).catch(() => {});
  const pop = await e(() => { const s = document.getElementById('lis-pin'); return s ? { opts: [...s.options].map(o => o.value + '=' + o.textContent), head: document.querySelector('.vp2-decode .vp2-analog-head').textContent, note: document.querySelector('.lis-note').textContent, title: document.getElementById('vp2-listen').title } : null; });
  const snd = await e(async () => { const o = {}; for (const pin of [10, 12, 11, 8, 'n:flt']) { const a = await spin2vp2.listen({ pin, seconds: 0.5 }); o[pin] = a && a.buf ? { n: a.buf.length, rate: a.rate, v: Array.from(a.buf.slice(a.buf.length - 960 - 48, a.buf.length - 48)).map(x => x / 3.3) } : { none: a }; } return o; });      // (the boxes are volts: here as a share of 3.3 V)
  const m = pin => { const v = snd[pin].v || [], lows = v.filter(x => Math.abs(x - 0.25) < 0.03).length, highs = v.filter(x => Math.abs(x - 0.75) < 0.03).length; let flips = 0; for (let i = 1; i < v.length; i++) if ((v[i] > 0.5) !== (v[i - 1] > 0.5)) flips++;
    return { n: snd[pin].n, rate: snd[pin].rate, lows, highs, flips, zeros: v.filter(x => x < 0.001).length, ones: v.filter(x => x > 0.999).length, v: v.slice(0, 40).map(x => +x.toFixed(3)) }; };
  const a = m(10), b = m(12), c = m(11);
  check('Listen, THE P2\'s DIGITAL PINS (v242; Chip: "Let\'s have the Listen be able to play digital output from the P2, also"): the popup lists the pins whose digital output changed, the busiest first, each marked digital - the PWM smart pin P10, the NCO in duty mode P12, the pin the program toggles P11 - under the heading "Listen to a pin"; the thread answers while the program runs too',
    !!pop && ['P10 · ', 'P12 · ', 'P11 · on the breadboard · ', 'P8 · DAC · ', 'flt · node · '].every(k => pop.opts.some(o => o.split('=')[1].startsWith(k))) && pop.opts.filter(o => /=P11 /.test(o)).length === 1 && pop.opts.findIndex(o => /=P11 /.test(o)) > pop.opts.findIndex(o => /=P10 /.test(o)) && /^Listen/.test(pop.head) && /averaged/.test(pop.note) && /switching pin averaged/.test(pop.title) && /breadboard node/.test(pop.title) && !!live && [10, 11, 12].every(q => live.includes(q)) && !errs.length, { pop, live, errs });
  check('Listen, THE P2: what is played is the pin averaged over each 1/48000 s - the sawtooth PWM on P10 (a megahertz of frames, taken edge by edge) reads 0.25 and 0.75 by turns, about half each, changing over every millisecond (20 times in 20 ms): a 500 Hz tone',
    a.rate === 48000 && a.n > 2000 && a.lows > 400 && a.highs > 400 && a.lows + a.highs > 900 && a.flips >= 19 && a.flips <= 21, a);
  check('Listen, THE P2: the NCO in duty mode on P12 (an edge nearly every clock - its share of the time high is counted from its overflows, exactly) reads 0.25 and 0.75 by turns the same way',
    b.rate === 48000 && b.n > 2000 && b.lows > 400 && b.highs > 400 && b.lows + b.highs > 900 && b.flips >= 19 && b.flips <= 21, b);
  check('Listen, THE P2: P11, toggled by the program every two milliseconds, reads wholly low or wholly high in all but the boxes it changes in, changing over ten times in 20 ms',
    c.n > 2000 && c.zeros > 400 && c.ones > 400 && c.zeros + c.ones >= 948 && c.flips >= 9 && c.flips <= 11, c);
  // (v242) the DAC pin and the node, from the same recorder
  const dv = (snd[8].v || []).map(x => x * 3.3), dlo = dv.filter(x => Math.abs(x - 3.3 * 64 / 255) < 0.03).length, dhi = dv.filter(x => Math.abs(x - 3.3 * 192 / 255) < 0.03).length; let dfl = 0; for (let i = 1; i < dv.length; i++) if ((dv[i] > 1.65) !== (dv[i - 1] > 1.65)) dfl++;
  check('Listen, ONE RECORDER (v242; Chip: "Is there a way to generalize its approach for I/O pins?"): a DAC pin is in the same list and the same boxes, in volts - P8 at level 64 and 192 by turns reads 0.83 V and 2.48 V, about half each, changing over every millisecond',
    snd[8].rate === 48000 && dlo > 400 && dhi > 400 && dlo + dhi > 900 && dfl >= 19 && dfl <= 21, { n: snd[8].n, dlo, dhi, dfl, v: dv.slice(0, 40).map(x => +x.toFixed(3)), none: snd[8].none });
  const nv = (snd['n:flt'].v || []).map(x => x * 3.3), nlo = Math.min(...nv), nhi = Math.max(...nv), mid = nv.filter(x => x > 0.9 && x < 2.4).length; let nfl = 0; for (let i = 1; i < nv.length; i++) if ((nv[i] > 1.65) !== (nv[i - 1] > 1.65)) nfl++;
  check('Listen, ONE RECORDER: a breadboard node is heard as the solver has it - flt, P11 through 1k onto 1 uF (a millisecond\'s time constant under a 250 Hz square): it swings between about 0.4 V and 2.9 V, rounded (many boxes in between), crossing the middle ten times in 20 ms',
    snd['n:flt'].rate === 48000 && nlo > 0.15 && nlo < 0.8 && nhi > 2.5 && nhi < 3.15 && mid > 150 && nfl >= 9 && nfl <= 11, { n: snd['n:flt'].n, nlo, nhi, mid, nfl, v: nv.slice(0, 60).map(x => +x.toFixed(2)), none: snd['n:flt'].none });
  await e(() => { const s = document.getElementById('lis-pin'); s.value = String([...s.options].findIndex(o => /^P10 /.test(o.textContent))); document.querySelector('.vp2-decode .play').click(); });
  await pg.waitForFunction(() => /Playing|would not play/.test(document.querySelector('.lis-note').textContent), null, { timeout: 5000 }).catch(() => {});
  const note = await e(() => document.querySelector('.lis-note').textContent);
  check('Listen, THE P2: Play says what it plays - the seconds of P10 and the volts it went between (a quarter and three quarters of 3.3 V)', /Playing \d\.\d+ s of P10: 0\.8[0-5] V to 2\.4[5-9] V\./.test(note) || /would not play sound here/.test(note), note);
  await pg.close();
};
if (require.main === module) (async () => {
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name.slice(0, 170) + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 5000))); };
  const { chromium } = require('playwright'); const b = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}); const ctx = await b.newContext();
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
