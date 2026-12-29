// (v230-pre3) The real-P1 capture's samples in hub memory, as many as a download is given (Chip, 1 Dec 2026: "If we can make it
// sizeable for each download, let's do that, with 200 samples being the default. I think it should be selectable from 10 to
// whatever can be accommodated."). The "real P1" is the fake port's P1 booter running the image on src/p1sim.js, as in
// p1-realdebug-checks.js, driven through the real_board tool and the panel.
// Called from run.js; also alone: node tests/p1-capture-checks.js
const path = require('path');
const PROG = `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
VAR
  long n
PUB main
  dira[16]~~
  repeat
    !outa[16]
    n++
`;
module.exports = async function p1CaptureChecks(ctx, DIST, check) {
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.addInitScript(() => { try { localStorage.setItem('spin2.dbgcol', '420'); } catch {} });      // (v264-pre8: the real P1's state is in the column beside the code - held wide here, so a row shows its value, its hex and its note as these checks read them)
  await page.addInitScript({ path: path.join(__dirname, 'fake-p2.js') });
  await page.addInitScript({ path: path.join(__dirname, 'lib', 'p1chip.js') });
  await page.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); localStorage.removeItem('spin2.p1dbg.pasm'); localStorage.removeItem('spin2.p1dbg.samples'); } catch {} window.__p1dbgTimeout = 1500; window.__boardAskMs = 700; window.__boardRefuseMs = 1200; });
  await page.goto(DIST); await page.waitForFunction(() => window.editor && window.spin2download && window.spin2project && window.spin2p1dbg && window.spin2board && window.PropellerBench);
  const ev = (fn, arg, ms = 240000) => Promise.race([page.evaluate(fn, arg), new Promise(r => setTimeout(() => r({ timedOut: true }), ms))]);
  await ev(() => {
    const src = id => document.getElementById(id).textContent;
    const mk = new Function(src('p1rom-src') + '\n' + src('p1sim-src') + '\nreturn { P1, rom: Uint8Array.from(atob(P1_ROM_B64), c => c.charCodeAt(0)) };')();
    Object.assign(__fakeP2, { chip: 'p1', p1Run: (ram, push) => {
      const chip = P1Chip(mk.P1, mk.rom, ram, { baud: 115200 }); let on = true; window.__chip = chip;
      const tick = () => { if (!on) return; const t = performance.now(), acc = []; while (performance.now() - t < 12) acc.push(...chip.run(100000)); if (acc.length) push(new Uint8Array(acc)); setTimeout(tick, 0); }; tick();
      return { write: b => chip.write(b), stop: () => { on = false; } };
    } });
  });
  const T = a => ev(a => PropellerBench.tool('real_board', a), a);
  await ev(P => spin2project.openFile({ name: 'cap.spin' }, new TextEncoder().encode(P), { asTop: true }), PROG); await page.waitForTimeout(300);
  await ev(() => document.getElementById('term-choose').click()); await page.waitForTimeout(200);
  { const first = T({ action: 'load' }); await page.waitForTimeout(400); await ev(() => document.getElementById('term-ai-yes').click()); await first; }
  const edges = c => (c && c.edges_at_sample && c.edges_at_sample.P16) || [];
  const even = e => e.length > 3 && e.slice(2).every((x, i) => Math.abs((x - e[i + 1]) - (e[1] - e[0])) <= 1);      // (P16 turns over at a steady rate: the edges are evenly apart)

  // 1. nothing said: 200 samples; fewer when fewer are asked for
  const L1 = await T({ action: 'load', debug: true }); await page.waitForTimeout(800);
  const c1 = await T({ action: 'capture', us: 20, trigger: '16=1' }), c1b = await T({ action: 'capture', us: 20, samples: 40 });
  const s1 = await ev(() => { const S = spin2p1dbg.session; return { cap: S.cap, fast: S.fastCap, under: S.fastUnder, size: spin2p1dbg.info.size }; });
  check('P1 capture: a download that says nothing has room for 200 samples - a capture gives 200 (triggered on P16 high: it begins high, its edges evenly apart), and 40 when 40 are asked for',
    L1 && L1.loaded && s1.cap === 200 && c1 && c1.samples === 200 && c1.room === 200 && c1.trigger_came === true && /^#/.test(c1.waves.P16) && even(edges(c1)) && c1b && c1b.samples === 40, { s1, c1: c1 && { n: c1.samples, room: c1.room, e: edges(c1).slice(0, 6) }, c1b: c1b && c1b.samples });
  // 2. a fast capture (under 44 clocks a sample) is kept in the kernel's cog: 137 samples in this build, whatever is asked
  const c2 = await T({ action: 'capture', clocks: 24, samples: 500 }), c2b = await T({ action: 'capture', clocks: 44, samples: 500 });
  check('P1 capture: 24 clocks apart - under 44 - is the FAST capture, kept in the debugger\'s cog: 137 samples at the most, and the answer says so; at 44 clocks it is the hub buffer again (200 here, though 500 were asked for - the answer says how to get more)',
    c2 && c2.samples === 137 && c2.fast === true && c2.clocks_per_sample === 24 && /debugger's own cog/.test(c2.note) && c2b && c2b.samples === 200 && !c2b.fast && /load again with samples/.test(c2b.note), { c2: c2 && { n: c2.samples, fast: c2.fast, note: c2.note.slice(0, 90) }, c2b: c2b && { n: c2b.samples, note: c2b.note.slice(0, 80) } });
  // 3. the load says how many: 1,000 - and the program still runs (its stack is above them)
  const L3 = await T({ action: 'load', debug: true, samples: 1000 }); await page.waitForTimeout(800);
  const c3 = await T({ action: 'capture', us: 5, trigger: '16' });
  const s3 = await ev(() => ({ cap: spin2p1dbg.session.cap, info: spin2p1dbg.info && { samples: spin2p1dbg.info.samples, most: spin2p1dbg.info.most, size: spin2p1dbg.info.size } }));
  check('P1 capture: load { samples: 1000 } sets 1,000 aside - a capture gives 1,000 with P16\'s edges evenly apart all the way, the download is no bigger for it (they are VAR: 1,536 bytes as before), and the program runs on (P16 goes on turning over)',
    L3 && L3.loaded && s3.cap === 1000 && c3 && c3.samples === 1000 && even(edges(c3)) && edges(c3).length > 20 && s3.info.size === s1.size, { s3, s1, c3: c3 && { n: c3.samples, edges: edges(c3).length, e: edges(c3).slice(0, 8) } });
  // 4. more than the P1's memory holds beside the program: cut to what there is room for, and said
  const L4 = await T({ action: 'load', debug: true, samples: 8000 }); await page.waitForTimeout(800);
  const s4 = await ev(() => ({ cap: spin2p1dbg.session.cap, st: document.getElementById('bp-status').textContent, info: spin2p1dbg.info && { samples: spin2p1dbg.info.samples, most: spin2p1dbg.info.most } }));
  const c4 = await T({ action: 'capture', us: 5 });
  check('P1 capture: 8,000 samples asked of a P1 that has not the room - the download is given what there is room for (thousands, the same number the panel calls the most), the status says so, a capture gives that many, and the program still runs',
    L4 && L4.loaded && s4.cap > 3000 && s4.cap < 8000 && s4.info && s4.info.most === s4.cap && new RegExp('the capture holds ' + s4.cap.toLocaleString() + ' samples, not 8,000').test(s4.st) && c4 && c4.samples === s4.cap && edges(c4).length > 100, { s4, c4: c4 && { n: c4.samples, edges: edges(c4).length } });
  // 5. the panel: the list beside Capture - 10 up to the most, the choice kept for the next Debug
  await ev(() => document.getElementById('p1d-end') && document.getElementById('p1d-end').click()); await page.waitForFunction(() => !spin2p1dbg.active, null, { timeout: 30000 }).catch(() => {});
  await T({ action: 'load', debug: true }); await page.waitForTimeout(800);
  await ev(() => spin2panes.show('pins', true)); await page.waitForTimeout(1500);
  const ui = await ev(async () => { const sel = document.getElementById('p1d-cap-n'); if (!sel) return { none: true };
    const opts = [...sel.options].map(o => [+o.value, o.disabled, o.selected]); sel.value = '500'; sel.dispatchEvent(new Event('change', { bubbles: true }));
    document.getElementById('p1d-cap-iv').value = '0.0001'; document.getElementById('p1d-cap-go').click(); await new Promise(r => setTimeout(r, 6000));
    return { opts, has: spin2p1dbg.session.cap, kept: localStorage.getItem('spin2.p1dbg.samples'), said: (document.getElementById('p1d-pinsbox').textContent.match(/\d+ samples, .{0,200}/) || [])[0] }; });
  const L5 = await T({ action: 'load', debug: true }); await page.waitForTimeout(800); const s5 = await ev(() => spin2p1dbg.session.cap);
  check('P1 capture, the panel: beside Capture a list of sample counts from 10 up to the most this program leaves room for (200 chosen); 500 chosen with a download that has 200 - the capture gives 200 and says to press Debug again for 500; the choice is kept, and the next Debug has 500',
    ui && ui.opts && ui.opts[0][0] === 10 && ui.opts.some(o => o[0] === 200 && o[2]) && ui.opts.some(o => o[0] === 4000 && !o[1]) && ui.has === 200 && ui.kept === '500' && /200 samples/.test(ui.said || '') && /press Debug again for 500/.test(ui.said || '') && s5 === 500, { ui, s5 });
  check('P1 capture: no page errors', !errs.length, errs);
  await page.close();
};
if (require.main === module) (async () => {
  let pass = 0, fail = 0;
  const check = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 900)); } else pass++; };
  const { chromium } = require('playwright'); const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } catch (err) { console.log(err); fail++; }
  await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
