// (v242-pre11) LISTEN, FOR THE P1, and the P2's "inside the chip" order. Chip, 8 Dec 2026: "Let's add listen for P1,
// too, where we can average a digital pin output to hear sound. For the P2 INSIDE THE CHIP, arrange as: Pin map,
// Memory, Hub, CORDIC, FIFO, Streamer, Converter, Smart pin, Events, Executor."
// A P1 program makes a 500 Hz tone the P1's way - a counter in DUTY mode on P10, a quarter and three quarters of the
// time high by turns, a millisecond each - while P11 just blinks. Called from run.js; also alone.
const path = require('path');
const SRC = `CON _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
{ breadboard
  r P11 flt 1k
  c flt GND 1u
}
PUB go | t
  ctra := %00110 << 26 | 10
  dira[10]~~
  dira[11]~~
  t := cnt
  repeat
    frqa := $4000_0000
    !outa[11]
    waitcnt(t += clkfreq / 1000)
    frqa := $C000_0000
    waitcnt(t += clkfreq / 1000)
`;
module.exports = async function listenP1Checks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2 && window.PropellerBench);
  const e = (fn, arg) => pg.evaluate(fn, arg);
  // ── the list ──
  const ord = await e(() => { const vis = b => getComputedStyle(b).display !== 'none', grp = [...document.querySelectorAll('#vp2-tools .vp2-grp')].find(g => /in the chip/i.test(g.querySelector('i') ? g.querySelector('i').textContent : ''));
    const names = () => [...grp.querySelectorAll('button')].filter(vis).map(b => b.textContent.replace(/…|\.\.\./g, '').trim());
    PropellerBench.open('two.spin2', 'PUB go()\n  repeat\n', { top: true, replace: true }); const gapAfter = () => { const k = [...grp.children].filter(c => c.tagName === 'I' ? false : vis(c)); const i = k.findIndex(c => c.classList.contains('vp2-sep')); return i > 0 ? k[i - 1].textContent.replace(/…|\.\.\./g, '').trim() + '|' + k[i + 1].textContent.replace(/…|\.\.\./g, '').trim() : null; };
    const p2 = names(), g2 = gapAfter(), l2 = vis(document.getElementById('vp2-listen')), t2 = document.getElementById('vp2-listen').title;
    PropellerBench.open('tone.spin', 'PUB go\n  repeat\n', { top: true, replace: true }); const p1 = names(), g1 = gapAfter(), l1 = vis(document.getElementById('vp2-listen')), t1 = document.getElementById('vp2-listen').title;
    const bar = document.getElementById('vp2-tools'), w = bar.hidden ? 124 : Math.round(bar.getBoundingClientRect().width), clip = bar.hidden ? 0 : [...bar.querySelectorAll('button')].filter(b => vis(b) && b.scrollWidth > b.clientWidth).length;
    return { p2, p1, l2, l1, t2, t1, g2, g1, w, clip }; });
  check('Tools list, INSIDE THE CHIP for the P2 in the order Chip gave, Hub before Memory on both chips (pre14): Pin map, Hub, Memory, CORDIC, FIFO, Streamer, Converter, Smart pin, Events, Executor; the P1\'s is Pin map, Hub, Memory, Counters, Video generator; the same small gap after Memory on both (pre15); the P1\'s video button reads Video and the bar is 124 px wide with no label cut short (pre16); the converter\'s button reads Colorspace (pre17); and Listen is there for both chips, saying for the P1 that a pin\'s digital output is averaged',
    ord.p2.join(', ') === 'Pin map, Hub, Memory, CORDIC, FIFO, Streamer, Colorspace, Smart pin, Events, Executor' && ord.p1.join(', ') === 'Pin map, Hub, Memory, Counters, Video, Executor' && ord.g2 === 'Memory|CORDIC' && ord.g1 === 'Memory|Counters' && ord.w === 124 && ord.clip === 0 && ord.l2 && ord.l1 && /DAC/.test(ord.t2) && /averaged/.test(ord.t1) && /DUTY/.test(ord.t1), ord);
  // ── the sound ──
  await e(src => { PropellerBench.open('tone.spin', src, { top: true, replace: true }); document.getElementById('vp2-run').click(); }, SRC);
  await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.chip === 'p1' && spin2vp2.state.seconds > 0.06, null, { timeout: 120000 }).catch(() => {});
  await e(() => { const b = document.getElementById('vp2-run'); if (spin2vp2.state.running && b) b.click(); });
  await pg.waitForFunction(() => spin2vp2.state && !spin2vp2.state.running, null, { timeout: 20000 }).catch(() => {});
  await e(() => document.getElementById('vp2-listen').click());
  await pg.waitForSelector('#lis-pin', { timeout: 5000 }).catch(() => {});
  const pop = await e(() => { const s = document.getElementById('lis-pin'); return s ? { opts: [...s.options].map(o => o.textContent), head: document.querySelector('.vp2-decode .vp2-analog-head').textContent, note: document.querySelector('.lis-note').textContent } : null; });
  // (what is played: the thread's boxes for P10, asked as the popup asks)
  const snd = await e(async () => { const a = await spin2vp2.listen({ pin: 10, seconds: 0.5 }); const f = await spin2vp2.listen({ pin: 'n:flt', seconds: 0.5 }); return a && a.buf ? { n: a.buf.length, rate: a.rate, v: Array.from(a.buf.slice(a.buf.length - 960)).map(x => x / 3.3), flt: f && f.buf ? Array.from(f.buf.slice(f.buf.length - 960)) : null } : { none: a }; });      // (the boxes are volts: P10's here as a share of 3.3 V)
  const v = snd.v || [], lows = v.filter(x => Math.abs(x - 0.25) < 0.02).length, highs = v.filter(x => Math.abs(x - 0.75) < 0.02).length;
  let flips = 0; for (let i = 1; i < v.length; i++) if ((v[i] > 0.5) !== (v[i - 1] > 0.5)) flips++;
  check('Listen, THE P1: a counter in DUTY mode on P10, a quarter of the time high for a millisecond then three quarters for a millisecond - the Listen popup offers the pins that changed, the busiest first (P10, with its millions of changes, before P11 that blinks), and what it plays is the pin averaged over each 1/48000 s: the boxes read 0.25 and 0.75 by turns, about half each, changing over every millisecond (20 times in 20 ms) - a 500 Hz tone',
    !!pop && /^P10 /.test(pop.opts[0]) && pop.opts.some(o => /^P11 · on the breadboard/.test(o)) && /^Listen/.test(pop.head) && /averaged/.test(pop.note) && snd.rate === 48000 && snd.n > 2000 && lows > 400 && highs > 400 && lows + highs > 900 && flips >= 19 && flips <= 21 && !errs.length, { pop, n: snd.n, lows, highs, flips, snd: { ...snd, v: v.slice(0, 60) }, errs });
  { const nv = snd.flt || [], nlo = Math.min(...nv), nhi = Math.max(...nv), mid = nv.filter(x => x > 0.9 && x < 2.4).length;
    check('Listen, ONE RECORDER on the P1 (v242): a breadboard node is in the list and is heard as the circuit has it - flt, P11 through 1k onto 1 uF under a 250 Hz square, swings between about 0.4 V and 2.9 V with many boxes in between',
      !!pop && pop.opts.some(o => /^flt · node/.test(o)) && nv.length === 960 && nlo > 0.15 && nlo < 0.8 && nhi > 2.5 && nhi < 3.15 && mid > 150, { opts: pop && pop.opts, nlo, nhi, mid, v: nv.slice(0, 60).map(x => +x.toFixed(2)) }); }
  // ── Play: the note says what is played (sound itself may be refused in a test's browser) ──
  await e(() => document.querySelector('.vp2-decode .play').click());
  await pg.waitForFunction(() => /Playing|would not play/.test(document.querySelector('.lis-note').textContent), null, { timeout: 5000 }).catch(() => {});
  const note = await e(() => document.querySelector('.lis-note').textContent);
  check('Listen, THE P1: Play says what it plays - the seconds of P10 and the volts it went between (up to three quarters of 3.3 V)', /Playing \d\.\d+ s of P10: \d\.\d\d V to 2\.4[5-9] V\./.test(note) || /would not play sound here/.test(note), note);
  await pg.close();
};
if (require.main === module) (async () => {
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name.slice(0, 170) + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 5000))); };
  const { chromium } = require('playwright'); const b = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}); const ctx = await b.newContext();
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
