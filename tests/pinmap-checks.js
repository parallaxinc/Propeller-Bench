// (v233) The Pin map (Chip, 3 Dec 2026: "Start on the pin map, please"): every pin at once - its level, the cogs whose DIR
// bit is set on it in their colours, the P2's smart pin modes - and what looks wrong: two cogs driving one pin, OUT high
// with DIR low, a P1 counter set to drive a pin its cog leaves as an input. Called from run.js; also alone.
const path = require('path');
const P1 = `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
VAR
  long stack[32], ticks, tocks
PUB main
  dira[16..19]~~
  outa[16..19] := %1010
  dira[5]~~
  outa[5]~
  outa[12]~~
  ctra := %00100 << 26 | 10
  frqa := 1000
  cognew(second, @stack)
  cognew(@pasm, 0)
  repeat
    ticks++
PRI second
  dira[5]~~
  outa[5]~~
  repeat
    tocks++
DAT
        org 0
pasm    mov dira, pmask
        mov outa, pmask
:loop   jmp #:loop
pmask   long 1 << 20
`;
const P2 = `PUB main()
  pinwrite(0 addpins 7, $A5)
  pinstart(8, P_NCO_FREQ | P_OE, 100, $1000)
  coginit(NEWCOG, @pasm, 0)
  repeat
DAT
        org
pasm    drvl #0
        jmp #$
`;
module.exports = async function pinmapChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2 && window.spin2sys && window.PropellerBench);
  const e = (fn, arg) => pg.evaluate(fn, arg);
  const runStop = async (name, src, chip) => {
    await e(() => spin2vp2.stop && spin2vp2.stop()); await pg.waitForTimeout(300);
    await e(([n, s]) => PropellerBench.open(n, s, { replace: true, top: true }), [name, src]);
    await e(() => document.getElementById('vp2-run').click());
    await pg.waitForFunction(c => spin2vp2.state && (c === 'p1' ? spin2vp2.state.chip === 'p1' : spin2vp2.state.chip !== 'p1') && spin2vp2.state.seconds > 0.02, chip, { timeout: 90000 }).catch(() => {});
    await e(() => document.getElementById('vp2-run').click());
    await pg.waitForFunction(() => spin2vp2.state && !spin2vp2.state.running, null, { timeout: 20000 }).catch(() => {});
    await e(() => spin2sys.open('pinmap'));
    await pg.waitForFunction(c => { const v = spin2sys.view('pinmap'); return v && v.chip === c && !v.error; }, chip, { timeout: 10000 }).catch(() => {});
    await pg.waitForTimeout(150);
    return e(() => { const v = spin2sys.view('pinmap'), el = document.getElementById('sy-pinmap'), r = el.getBoundingClientRect();
      return { v, M: v && SysWin.pinmapOf(v), text: el.innerText.replace(/\s+/g, ' '), cells: el.querySelectorAll('.pm-pin').length, warn: [...el.querySelectorAll('.pm-pin.warn')].map(x => +x.dataset.pin),
        tip5: (el.querySelector('.pm-pin[data-pin="5"]') || {}).title || '', tip0: (el.querySelector('.pm-pin[data-pin="0"]') || {}).title || '', w: r.width, sw: el.querySelector('.sy-body').scrollWidth, bw: el.querySelector('.sy-body').clientWidth }; }); };
  const btn = await e(() => { const b = document.getElementById('vp2-pinmap'); return !!b && spin2sys.kinds.includes('pinmap'); });
  check('Pin map: the "Pin map…" button is in the Tools list for both chips, and it is one of the system windows', btn, btn);
  const a = await runStop('pm1.spin', P1, 'p1');
  const P = a.M ? a.M.pins : [], by = p => (P[p] ? P[p].by.map(b => b.cog + ':' + b.val).join() : '');
  check('Pin map, Virtual P1: 32 pins; P16..P19 driven by cog 0 (outa[16..19] := %1010: P19 is bit 0, so P16 1, P17 0, P18 1, P19 0), P20 by the PASM cog 2, P5 by cogs 0 (0) and 1 (1) - the pin is high', a.cells === 32 && P.length === 32 && by(16) === '0:1' && by(17) === '0:0' && by(18) === '0:1' && by(19) === '0:0' && by(20) === '2:1' && by(5) === '0:0,1:1' && P[5].level === 1, { by: [16, 17, 18, 19, 20, 5].map(by), lvl5: P[5] && P[5].level, cells: a.cells });
  const k = kind => a.M ? a.M.notes.filter(f => f.kind === kind).map(f => f.pin) : [];
  check('Pin map, Virtual P1, the notes: P5 is shared with different values (a warning), OUT high without DIR on P12 (a note), CTRA set to NCO on P10 without DIRA (a warning); the warned cells are P5 and P10',
    k('shared').join() === '5' && a.M.notes.find(f => f.kind === 'shared').warn && k('outNoDir').join() === '12' && k('ctrNoDir').join() === '10' && a.warn.sort((x, y) => x - y).join() === '5,10' && /cog 0 drives it 0/.test(a.tip5) && /cog 1 drives it 1/.test(a.tip5),
    { notes: a.M && a.M.notes, warn: a.warn, tip5: a.tip5 });
  check('Pin map, Virtual P1, the cogs: 3 running - cog 0 Spin drives P5, P16..P19; cog 1 Spin drives P5; cog 2 PASM drives P20, with where each is; no sideways scrolling',
    a.M && a.M.cogs.length === 3 && /\b0 ?Spin ?pm1\.spin:\d+ ?drives P5, P16\.\.P19/.test(a.text) && a.M.cogs[1].drives.join() === '5' && a.M.cogs[2].kind === 'PASM' && a.M.cogs[2].drives.join() === '20' && a.sw <= a.bw + 1,
    { cogs: a.M && a.M.cogs, text: a.text.slice(0, 600), sw: a.sw, bw: a.bw });
  const b = await runStop('pm2.spin2', P2, 'p2');
  const Q = b.M ? b.M.pins : [], byq = p => (Q[p] ? Q[p].by.map(x => x.cog + ':' + x.val).join() : '');
  check('Pin map, Virtual P2: 64 pins; P0..P7 driven by cog 0 ($A5), P0 also by cog 1 driving 0 (a warning: the pin stays high), P8 a smart pin in P_NCO_FREQ (shown as NCO FREQ, no OUT-without-DIR note on it)',
    b.cells === 64 && Q.length === 64 && byq(0) === '0:1,1:0' && byq(1) === '0:0' && byq(2) === '0:1' && byq(7) === '0:1' && Q[0].level === 1 && Q[8].smart === 6 && /NCO FREQ/.test(b.text) && b.warn.includes(0) && !b.M.notes.some(f => f.pin === 8 && f.kind === 'outNoDir'),
    { by: [0, 1, 2, 7].map(byq), smart8: Q[8] && Q[8].smart, warn: b.warn, notes: b.M && b.M.notes, text: b.text.slice(0, 400) });
  // the AI's view of it: live_p2 pin_map
  const ai = await e(() => PropellerBench.tool('live_p2', { action: 'pin_map' }));
  check('Pin map, live_p2 pin_map (the AI): the chip, INA / INB, the pins with something to say (P0 driven by cogs 0 and 1 with its warning, P8 P_NCO_FREQ), the cogs with where and what they drive, the warnings',
    ai && ai.chip === 'P2' && /^\$[0-9A-F]{8}$/.test(ai.ina) && ai.pins.some(x => x.pin === 0 && x.driven_by.length === 2 && x.flags && x.flags.length) && ai.pins.some(x => x.pin === 8 && x.smart === 'P_NCO_FREQ') && ai.cogs.length === 2 && ai.cogs[0].drives === 'P0..P8' && ai.warnings.length === 1,
    ai);
  // the theme: the light theme gives light cells
  const lt = await e(() => { document.documentElement.classList.add('app-light'); const c = getComputedStyle(document.querySelector('#sy-pinmap .pm-pin')).backgroundColor; document.documentElement.classList.remove('app-light'); return c; });
  check('Pin map: the light theme gives it light cells', /rgb\((2[0-9]{2}), (2[0-9]{2}), (2[0-9]{2})\)/.test(lt), lt);
  await e(() => spin2vp2.stop && spin2vp2.stop());
  await pg.close();
  // ── the real P1 (the simulated chip behind the serial line): at a pause, the stopped Spin cogs' DIRA / OUTA / CTRA, INA, and the kernel ──
  const page = await ctx.newPage(); page.on('pageerror', x => errs.push(x.message));
  await page.addInitScript({ path: path.join(__dirname, 'fake-p2.js') }); await page.addInitScript({ path: path.join(__dirname, 'lib', 'p1chip.js') });
  await page.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} window.__p1dbgTimeout = 1500; });
  await page.goto(DIST); await page.waitForFunction(() => window.editor && window.spin2download && window.spin2project && window.spin2p1dbg && window.spin2sys);
  const ev = (fn, arg, ms = 150000) => Promise.race([page.evaluate(fn, arg), new Promise(r => setTimeout(() => r({ timedOut: true }), ms))]);
  await ev(() => { const src = id => document.getElementById(id).textContent;
    const mk = new Function(src('p1rom-src') + '\n' + src('p1sim-src') + '\nreturn { P1, rom: Uint8Array.from(atob(P1_ROM_B64), c => c.charCodeAt(0)) };')();
    Object.assign(__fakeP2, { chip: 'p1', p1Run: (ram, push) => { const chip = P1Chip(mk.P1, mk.rom, ram, { baud: 115200 }); let on = true; window.__chip = chip;
      const tick = () => { if (!on) return; const t = performance.now(), acc = []; while (performance.now() - t < 12) acc.push(...chip.run(100000)); if (acc.length) push(new Uint8Array(acc)); setTimeout(tick, 0); }; tick();
      return { write: b => chip.write(b), stop: () => { on = false; } }; } }); });
  await ev(s => spin2project.openFile({ name: 'pmreal.spin' }, new TextEncoder().encode(s), { asTop: true }), P1); await page.waitForTimeout(300);
  await ev(() => { spin2p1dbg.start(); }); await page.waitForFunction(() => spin2p1dbg.active, null, { timeout: 150000 }).catch(() => {});
  await page.waitForTimeout(1500);
  await ev(() => { spin2p1dbg.session.o.linger = 5000; });      // (the simulated chip runs about a tenth as fast as a real one: the pause's statements kept longer, for the second cog to come to one)
  await ev(() => document.getElementById('p1d-run').click());
  await page.waitForFunction(() => spin2p1dbg.session && spin2p1dbg.session.stopped.size >= 2, null, { timeout: 30000 }).catch(() => {});
  await ev(() => document.getElementById('p1d-pinmap').click());
  await page.waitForFunction(() => { const v = spin2sys.view('pinmap'); return v && v.real; }, null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(300);
  const r = await ev(() => { const v = spin2sys.view('pinmap'); return { v, M: v && SysWin.pinmapOf(v), text: document.getElementById('sy-pinmap').innerText.replace(/\s+/g, ' '), stopped: spin2p1dbg.session ? [...spin2p1dbg.session.stopped.keys()] : [] }; });
  const R = r.M ? r.M.pins : [], byr = p => (R[p] ? R[p].by.map(x => x.cog + ':' + x.val).join() : '');
  check('Pin map, the REAL P1 at a pause: "The real P1"; BOTH Spin cogs stopped and read (v234: a pause stays - cog 1 stops as it comes to its next statement; it had gone on) - P16..P19 cog 0 (1, 0, 1, 0), P5 driven by cog 0 (0) and cog 1 (1), a warning, CTRA NCO on P10 without DIRA (a warning), OUT without DIR on P12; P30 the debugger\'s kernel (cog 7); INA as the levels',
    !!r.v && /The real P1/.test(r.text) && byr(16) === '0:1' && byr(17) === '0:0' && byr(18) === '0:1' && byr(5) === '0:0,1:1' && R[5].level === 1 && r.M.notes.some(f => f.kind === 'shared' && f.warn && f.pin === 5) && r.stopped.length === 2 && byr(30) === '7:1' && r.M.notes.some(f => f.kind === 'ctrNoDir' && f.pin === 10) && r.M.notes.some(f => f.kind === 'outNoDir' && f.pin === 12) && /the debugger/.test(r.text),
    { by: [16, 17, 18, 5, 30].map(byr), notes: r.M && r.M.notes, cogs: r.M && r.M.cogs, stopped: r.stopped, text: r.text && r.text.slice(0, 700) });
  const rb = await ev(async () => SysWin.pinmapBrief(await spin2p1dbg.pinmap()));
  check('Pin map, the real P1 for the AI (real_board pin_map\'s answer): "real P1", cog 0 Spin with its pins, cog 1 with P5, cog 7 the debugger on P30, the CTRA warning',
    rb && rb.chip === 'real P1' && rb.cogs.some(c => c.cog === 0 && c.drives === 'P5, P16..P19') && rb.cogs.some(c => c.cog === 1 && c.drives === 'P5') && rb.cogs.some(c => c.cog === 7 && c.drives === 'P30' && c.where === 'the debugger') && rb.warnings.some(w => /P10/.test(w)), rb);
  // (v234) Continue: both run; the map asked with the census finds the running Spin cogs (unknown, but listed); and the view's own rules
  await ev(() => document.getElementById('p1d-run').click()); await page.waitForFunction(() => spin2p1dbg.session && !spin2p1dbg.session.stopped.size, null, { timeout: 30000 }).catch(() => {});
  await ev(() => { spin2p1dbg.session.seen.clear(); spin2p1dbg.session.o.scale = 12; });
  const cen = await ev(async () => { const b0 = SysWin.pinmapBrief(await spin2p1dbg.pinmap()), b1 = SysWin.pinmapBrief(await spin2p1dbg.pinmap(true)); return { b0: b0.cogs.map(c => c.cog + ' ' + c.kind + ' ' + c.drives.slice(0, 7)), b1: b1.cogs.map(c => c.cog + ' ' + c.kind + ' ' + c.drives.slice(0, 7)), stopped: spin2p1dbg.session.stopped.size, pausing: !!spin2p1dbg.session.pausing }; });
  check('Pin map, the real P1 running (v234, the census): with no Spin cog met yet the legend has none; asked with the census, the running Spin cogs are met as they pass a statement and listed (unknown: running) - and they run on, nothing stopped',
    !cen.b0.some(x => / Spin /.test(x)) /* (in the whole suite the PASM switch is on and cog 2 is there, unknown: only the Spin cogs are the census's) */ && cen.b1.some(x => /^0 Spin unknown/.test(x)) && cen.b1.some(x => /^1 Spin unknown/.test(x)) && cen.stopped === 0 && !cen.pausing, cen);
  const liv = await ev(() => { const mk = live => SysWin.pinmapOf({ kind: 'pinmap', chip: 'p1', real: true, n: 32, lvl: [1 << 21, 0], cogs: [{ id: 2, on: true, run: true, spin: false, live, dir: [1 << 21, 0], out: [0, 0], ctr: [0, 0], drv: [0, 0] }] }); const a = mk(false), b = mk(true), st = SysWin.pinmapBrief({ kind: 'pinmap', chip: 'p1', real: true, n: 32, lvl: [0, 0], cogs: [{ id: 2, on: true, run: true, spin: false, live: true, stale: true, dir: [1 << 21, 0], out: [0, 0], ctr: [0, 0], drv: [0, 0] }] }); return { stopped: a.notes.map(f => f.kind), live: b.notes.map(f => f.kind), stale: st.cogs[0].drives }; });
  check('Pin map (v234): a pin high though its one driver drives 0 gets the "something outside" note when that cog is stopped - not when the cog is running (its OUTA and the pin are read at different moments); a watched cog that has not passed its watch is shown as last read',
    liv.stopped.join() === 'other' && liv.live.length === 0 && /^P21 \(as last read/.test(liv.stale), liv);
  const acts = await ev(() => { const t = PropellerBench.tools().find(t => t.name === 'real_board'); return { list: spin2board.ACTIONS, schema: t.inputSchema.properties.action.enum }; });
  check('real_board: every action of its schema is one the tool takes, pin_map among them (v233 refused pin_map: it was not in the tool\'s own list)', acts.schema.every(x => acts.list.includes(x)) && acts.list.includes('pin_map'), acts);
  await ev(() => document.getElementById('p1d-end') && document.getElementById('p1d-end').click()); await page.waitForFunction(() => !spin2p1dbg.active, null, { timeout: 30000 }).catch(() => {});
  await page.close();
  check('Pin map: no page errors', errs.length === 0, errs);
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0, n = 0;
  await module.exports(ctx, 'file://' + path.resolve(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, detail) => { n++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '\n     ' + JSON.stringify(detail).slice(0, 1800))); if (!ok) bad++; });
  console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
