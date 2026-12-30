// (v267-pre11) A PART THE PERSON HOLDS STAYS AS THEY HOLD IT, whatever an older report from the run says. Chip, 30 Dec 2026, of BTN1 held in the
// live drawing while a slow run reported every 0.7 s: "First, it closes, then it open, then it closes and stays closed." Both chips. Called from run.js; also alone.
module.exports = async function bbHeldChecks(ctx, DIST, check) {
  for (const [chip, name, src] of [['P2', 'held.spin2', '{ breadboard\n  B1: button P9 GND\n  R1: r 3V3 P9 10k\n  S1: switch P10 GND\n}\nCON _clkfreq = 20_000_000\nPUB go()\n  repeat\n    waitms(1)\n'],
    ['P1', 'held.spin', '{ breadboard\n  B1: button P9 GND\n  R1: r 3V3 P9 10k\n  S1: switch P10 GND\n}\nCON\n  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\nPUB go\n  repeat\n    waitcnt(clkfreq / 1000 + cnt)\n']]) {
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.goto(DIST); await page.waitForFunction(() => window.editor && window.PropellerBench && window.spin2breadboard);
    const r = await page.evaluate(async ([name, src]) => { const T = (t, a) => PropellerBench.tool(t, a || {}), wait = ms => new Promise(r => setTimeout(r, ms));
      PropellerBench.open(name, src, { top: true, replace: true }); await wait(400); const c = await T('compile'); if (!c.ok) return { c };
      await T('live_p2', { action: 'start' }); const B = spin2breadboard; for (let i = 0; i < 60 && !(B.view && B.view.parts && B.view.parts.length); i++) await wait(100);
      if (!B.view) return { noView: true };
      const old = JSON.parse(JSON.stringify(B.view)), part = id => { const q = B.view && B.view.parts.find(x => x.id === id); return q ? { pressed: !!q.pressed, on: !!q.on } : null; };
      const before = part('B1'); B.setPart('B1', { pressed: true }); B.setPart('S1', { on: true }); const set = [part('B1'), part('S1')];
      let seen = 0; B.onView(() => { seen++; });
      B.update(JSON.parse(JSON.stringify(old)));                                   // a report made before the press reached the run
      const stale = [part('B1'), part('S1'), B.partNow('B1', 'pressed')];
      B.setPart('B1', { pressed: false }); B.update(JSON.parse(JSON.stringify(old))); const let_go = part('B1');
      await T('live_p2', { action: 'stop' }); return { before, set, stale, let_go, seen }; }, [name, src]);
    check(`A part held, Virtual ${chip} - a button pressed and a switch thrown by hand stay so in the board's view when a report made before them arrives from the run (it showed them open again until the next report); let go, the button shows open; the views' listeners are still told`,
      !!r && !r.c && !r.noView && r.before && r.before.pressed === false && r.set[0].pressed && r.set[1].on && r.stale[0].pressed === true && r.stale[1].on === true && r.stale[2] === true && r.let_go.pressed === false && r.seen >= 2 && !errs.length,
      JSON.stringify(r) + ' ' + errs.join(' | '));
    await page.close();
  }
};
