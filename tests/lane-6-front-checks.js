// Lane 6, v262-pre1: THE DEBUG KEYS FOLLOW THE DEBUGGER IN FRONT (his finding on v261-pre7 and the rule he took, 25 Dec 2026) - the keys' side, src/app.js -
// and THE REAL SIDE'S Stop IS ALWAYS SHOWN, dimmed when nothing runs there (his word of 25 Dec 19:28).
// The "real P1" is the simulated one of tests/p1-realdebug-checks.js (tests/fake-p2.js's P1 booter running src/p1sim.js behind the serial wire), so a real
// debug session and a Virtual chip's run are BOTH ALIVE at once here. Runs alone: node tests/lane-6-front-checks.js  (L6_PAGE=<a page> for another build)
const path = require('path');
const PROG = `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
VAR
  long n
PUB main
  dira[16]~~
  repeat
    n++
    outa[16] := n
`;
module.exports = async function lane6FrontChecks(ctx, DIST, check) {
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.addInitScript({ path: path.join(__dirname, 'fake-p2.js') });
  await page.addInitScript({ path: path.join(__dirname, 'lib', 'p1chip.js') });
  await page.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} window.__p1dbgTimeout = 1500; });
  await page.goto(DIST); await page.waitForFunction(() => window.editor && window.spin2download && window.spin2project && window.spin2p1dbg && window.spin2build && window.spin2vp2);
  const ev = (fn, arg, ms = 120000) => Promise.race([page.evaluate(fn, arg), new Promise(r => setTimeout(() => r({ timedOut: true }), ms))]), wait = ms => page.waitForTimeout(ms);
  await ev(() => { const src = id => document.getElementById(id).textContent;
    const mk = new Function(src('p1rom-src') + '\n' + src('p1sim-src') + '\nreturn { P1, rom: Uint8Array.from(atob(P1_ROM_B64), c => c.charCodeAt(0)) };')();
    Object.assign(__fakeP2, { chip: 'p1', p1Run: (ram, push) => { const chip = P1Chip(mk.P1, mk.rom, ram, { baud: 115200 }); let on = true; window.__chip = chip;
      const tick = () => { if (!on) return; const t = performance.now(), acc = []; while (performance.now() - t < 12) acc.push(...chip.run(100000)); if (acc.length) push(new Uint8Array(acc)); setTimeout(tick, 0); }; tick();
      return { write: b => chip.write(b), stop: () => { on = false; } }; } }); });
  // ── the REAL side's Stop before anything runs: shown, dimmed, its hover says why, no Tab stop ──
  const stopIs = () => ev(() => { const s = document.getElementById('tb-hwstop'), r = s.getBoundingClientRect(), c = getComputedStyle(s), g = document.getElementById('tbg-real') ? document.getElementById('tbg-real').getBoundingClientRect() : { right: 0 }; s.focus();
    const right = [...document.querySelectorAll('#tb-ailink, #tb-kb, #tb-help')].map(e => Math.round(e.getBoundingClientRect().left)); const took = document.activeElement === s; if (took) s.blur();
    return { seen: c.display !== 'none' && c.visibility !== 'hidden' && r.width > 30, disabled: s.disabled, dim: +c.opacity, title: s.title, at: [Math.round(r.left), Math.round(r.width), Math.round(r.height)], real: Math.round(g.right), right, took, bar: Math.round(document.getElementById('toolbar').getBoundingClientRect().height) }; });
  await ev(p => spin2project.openFile({ name: 'front.spin' }, new TextEncoder().encode(p), { asTop: true }), PROG); await wait(300);
  const s0 = await stopIs();
  check('lane 6, his word of 19:28: with no serial port chosen (v267-pre8: it was "nothing running") the REAL side\'s Stop is SHOWN in its place and size, DIMMED (the one set\'s disabled look), its hover says "Nothing is running on the real board", and it is no Tab stop',
    s0.seen && s0.disabled && s0.dim < 0.6 && s0.title === 'No serial port is chosen: choose one with the port button, then Stop can put the chip to rest' && !s0.took && s0.at[1] > 40, s0);
  // ── a real debug session, running free; the Terminal's tab (its debugger) in front ──
  await ev(() => { for (const b of [...editor.breakpoints]) editor.toggleBreakpoint(b); spin2p1dbg.start(); });
  await page.waitForFunction(() => { const s = spin2p1dbg.state(); return s && s.running && !s.stops.length; }, null, { timeout: 120000 }).catch(() => {}); await wait(500);
  const s1 = await stopIs(), r0 = await ev(() => { const s = spin2p1dbg.state(); return s && { running: s.running, stops: s.stops.length, seq: s.seq, view: spin2build.view, front: window.spin2dbgFront() }; });
  check('lane 6, his word of 19:28: with a real session alive Stop is as it was - lit, pressable, a Tab stop, its hover the P1\'s - and NOTHING in the bar has moved (Stop\'s own place and size, the REAL frame\'s edge, the icons at the right, the bar\'s height)',
    !!r0 && r0.running && s1.seen && !s1.disabled && s1.dim === 1 && /Stop the P1 and put it to rest/.test(s1.title) && s1.took && JSON.stringify(s1.at) === JSON.stringify(s0.at) && s1.real === s0.real && JSON.stringify(s1.right) === JSON.stringify(s0.right) && s1.bar === s0.bar, { r0, s0, s1 });
  const says = () => ev(() => { const d = document.getElementById('st-diag'); return [d.textContent, getComputedStyle(d).color]; });
  const both = () => ev(() => { const s = spin2p1dbg.state(), v = spin2vp2.state; return { real: s && { running: s.running, stops: s.stops.length, seq: s.seq, stepping: s.stepping }, virt: { active: spin2vp2.active, paused: !!spin2vp2.paused, running: !!(v && v.running) }, view: spin2build.open ? spin2build.view : null, front: window.spin2dbgFront() }; });
  await ev(() => { spin2build.setView('terminal'); window.editor.focus(); }); await wait(200); await page.keyboard.press('F7'); await wait(600); const k1 = await both(), w1 = await says();
  check('lane 6, the rule of 25 Dec, 1 + 2: a real P1 running free, its debugger\'s tab in front - F7 goes to the REAL one, which cannot step, and the status line SAYS WHY and what to press ("The real P1 is running: Pause it first - F5") and names the Virtual chip\'s tab; the Virtual chip is not started by it (this is what he met: F7 did nothing and nothing said why)',
    k1.front === 'real' && k1.real.running && !k1.real.stops && !k1.virt.active && /The real P1 is running: Pause it first - F5\./.test(w1[0]) && /For the Virtual P1, choose its tab/.test(w1[0]) && w1[1] === 'rgb(255, 176, 46)', { k1, w1 });
  // ── the Virtual chip's tab in front: the same key steps the Virtual chip, and the real session goes on ──
  await ev(() => { spin2build.setView('vp2'); window.editor.focus(); }); await wait(200); await page.keyboard.press('F7');
  await page.waitForFunction(() => spin2vp2.active && spin2vp2.paused, null, { timeout: 60000 }).catch(() => {}); await wait(400); const k2 = await both();
  check('lane 6, the rule, 1: with the Virtual chip\'s tab in front the same F7 steps the VIRTUAL chip (it starts, stopped at its first line) - and the real session goes on, still running, nothing stopped by bringing a panel forward',
    k2.front === 'virtual' && k2.virt.active && k2.virt.paused && !!k2.real && k2.real.running && !k2.real.stops, k2);
  await page.keyboard.press('F5'); await page.waitForFunction(() => spin2vp2.active && !spin2vp2.paused, null, { timeout: 30000 }).catch(() => {}); await wait(500); const k3 = await both();
  await ev(() => window.benchSay && window.benchSay('', 'ok', 0.01)); await wait(150); await page.keyboard.press('F7'); await wait(500); const k4 = await both(), w4 = await says();
  check('lane 6, the rule, 2, the Virtual chip alike: F5 with its tab in front sets the Virtual chip running (the real one is not paused by it); F7 then cannot step it, and the status line says "The Virtual P1 is running: Pause it first - F5" and names the real P1\'s tab, both being alive',
    k3.virt.active && !k3.virt.paused && k3.real.running && !k3.real.stops && k4.virt.active && !k4.virt.paused && /The Virtual P1 is running: Pause it first - F5\./.test(w4[0]) && /For the real P1, choose the Terminal tab/.test(w4[0]), { k3, k4, w4 });
  // ── back to the real debugger's tab: F5 pauses the REAL chip, F7 steps it; the Virtual chip runs on ──
  await ev(() => { spin2build.setView('terminal'); window.editor.focus(); }); await wait(200); const seq0 = (await both()).real.seq; await page.keyboard.press('F5');
  await page.waitForFunction(() => { const s = spin2p1dbg.state(); return s && s.stops.length > 0 && !s.stepping; }, null, { timeout: 90000 }).catch(() => {}); await wait(400); const k5 = await both();
  await page.keyboard.press('F7'); await page.waitForFunction(a => { const s = spin2p1dbg.state(); return s && s.stops.length > 0 && !s.stepping && s.seq > a; }, k5.real.seq, { timeout: 90000 }).catch(() => {}); await wait(300); const k6 = await both();
  check('lane 6, the rule, 1: with the real debugger\'s tab in front again, F5 pauses the REAL P1 and F7 then steps it - and the Virtual chip runs on, neither paused nor stepped',
    k5.front === 'real' && k5.real.stops > 0 && k5.virt.active && !k5.virt.paused && k6.real.stops > 0 && k6.real.seq > k5.real.seq && k6.virt.active && !k6.virt.paused, { seq0, k5, k6 });
  // ── Shift+F6, a clock step, is the Virtual chip's: with the real one in front it says so ──
  await ev(() => window.benchSay && window.benchSay('', 'ok', 0.01)); await wait(150); await page.keyboard.press('Shift+F6'); await wait(400); const w7 = await says(), k7 = await both();
  check('lane 6, the rule, 2: Shift+F6 (a clock step) with the real debugger in front says, in lane 3\'s words (spinPanel.keyWords), that the real P1 has no clock step and that Step is F7 - in amber, and it does not step the real chip nor the Virtual one', /The real P1 has no clock step: Step is F7/.test(w7[0]) && w7[1] === 'rgb(255, 176, 46)' && k7.real.seq === k6.real.seq && k7.virt.active && !k7.virt.paused, { w7, k7 });
  // the words are ONE SOURCE: what the status line said for F7 is what lane 3's keyWords gives, with the other debugger's tab named after it
  const one = await ev(() => ({ kw: window.spinPanel.keyWords('step'), clock: window.spinPanel.keyWords('clock'), run: window.spinPanel.keyWords('run'), front: window.spinPanel.front(), mine: window.spin2dbgFront() }));
  check('lane 6, the words are one source: lane 3\'s spinPanel.keyWords gave the words the status line said (the real P1 paused now: Step will act, so its words are empty; the clock step\'s are the ones just said), and spin2dbgFront() is spinPanel.front()', one.kw === '' && one.run === '' && !!one.clock && w7[0].indexOf(one.clock) === 0 && one.front === 'real' && one.mine === 'real', { one, w7 });
  // ── the REAL side's Stop ends the real session and is dimmed again; the Virtual chip is not touched ──
  await page.click('#tb-hwstop'); await page.waitForFunction(() => !spin2p1dbg.active, null, { timeout: 60000 }).catch(() => {}); await wait(500); const s2 = await stopIs(), k8 = await both();
  check('lane 6, his word of 19:28: a press on Stop ends the real session; Stop stays READY, in the same place (v267-pre8, his word of 30 Dec: ready whenever a port is chosen), its hover the same; the Virtual chip runs on, and the keys are its now',
    s2.seen && !s2.disabled && /put it to rest/.test(s2.title) && JSON.stringify(s2.at) === JSON.stringify(s0.at) && JSON.stringify(s2.right) === JSON.stringify(s0.right) && !k8.real && k8.virt.active && k8.front === 'virtual', { s2, k8 });
  await ev(() => { try { spin2vp2.stop(); } catch (x) {} });
  check('lane 6, the debugger in front: no page error', errs.length === 0, errs);
  await page.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] }), ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || process.env.L6_SHORT ? '' : '\n     got ' + JSON.stringify(got).slice(0, 1600))); };
  try { await module.exports(ctx, 'file://' + (process.env.L6_PAGE ? path.resolve(process.env.L6_PAGE) : path.join(__dirname, '..', 'dist', 'p2-bench.html')), check); } catch (x) { bad++; console.log('FAIL the file threw: ' + (x && x.stack || x)); }
  console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
