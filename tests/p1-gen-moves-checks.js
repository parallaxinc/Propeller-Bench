// (v259-pre6) A SIGNAL GENERATOR ON THE VIRTUAL P1 IS SEEN MOVING. The Virtual P1, slower than real time, told of the circuit every 2 ms of
// its time exactly, and a generator of a whole number of cycles in that (1 kHz: two) stood at the same volts in every report. The
// stretches are uneven now (src/p1sim-worker.js, tick). Called from run.js; also alone: node tests/p1-gen-moves-checks.js
const path = require('path');
module.exports = async function (ctx, DIST, check) {
  const pg = await ctx.newPage(); await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2build);
  const r = await pg.evaluate(async () => {
    PropellerBench.open('gen_moves.spin', "{ breadboard\n  G1: gen a GND sine 1.65 1 1k\n  R1: r a b 10k\n  R2: r b GND 10k\n}\nCON _clkmode = xtal1 + pll16x, _xinfreq = 5_000_000\nPUB go\n  dira[0]~~\n  repeat\n    !outa[0]\n", { top: true, replace: true });
    for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50));
    await spin2vp2.simulate({}); await new Promise(r => setTimeout(r, 1200)); const seen = [];
    for (let i = 0; i < 25; i++) { const c = spin2vp2.state && spin2vp2.state.circ; seen.push(c ? JSON.parse(JSON.stringify(c)) : null); await new Promise(r => setTimeout(r, 90)); }
    const t = spin2vp2.state.seconds; await spin2vp2.stop(); return { seen: seen.slice(0, 25), keys: Object.keys(spin2vp2.state || {}), t };
  });
  await pg.close(); const v = r.seen.filter(Boolean).map(c => c.nodes.a), n = new Set(v.map(x => x.toFixed(2))).size, half = r.seen.filter(Boolean).every(c => Math.abs(c.nodes.b - c.nodes.a / 2) < 0.02);
  check('the Virtual P1: a 1 kHz generator is at many different volts over 25 looks (it was at one, for ever), over more than a volt of its two, and the divider on it follows', v.length === 25 && n >= 8 && Math.max(...v) - Math.min(...v) > 1 && half, { n, v });
};
if (require.main === module) (async () => { const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let f = 0;
  await module.exports(ctx, 'file://' + path.resolve(__dirname, '..', 'dist', 'p2-bench.html'), (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '\n   ' + JSON.stringify(d))); if (!ok) f++; }); await b.close(); process.exit(f ? 1 : 0); })();
