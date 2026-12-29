// (v232) The real-P1 debugger's PASM watch, against the simulated chip: FOUR COGS RUNNING ONE PASM PROGRAM with a watch mark in it are ALL
// watched (Chip, 2 Dec, UTV_Lightbar.spin: "There are 4 cogs running this code, but it only sees cog3" - the first cog's watch took every hub
// long there was for watches), and the Values boxes on its lines hold each cog's value. Called from run.js; also alone.
const path = require('path');
const SRC = `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
VAR
  long stp[4]
PUB main | i
  repeat i from 0 to 3
    stp[i] := i + 1
    cognew(@entry, @stp[i])
  cognew(@secnd, 0)
  dira[9]~~
  repeat
DAT
        org 0
entry   rdlong inc, par
        or dira, inc
        mov a1, #0
loop    add acc, inc
        add a1, #1
        mov a2, acc
        mov a3, a2
        mov a4, a3
        mov a5, a4
        mov a6, a5
        mov a7, a6
        mov a8, a7
        jmp #loop
inc     long 0
acc     long 0
a1      long 0
a2      long 0
a3      long 0
a4      long 0
a5      long 0
a6      long 0
a7      long 0
a8      long 0
DAT
        org 0
secnd   or dira, m2
        add cnt2, #1
        jmp #secnd
m2      long $100
cnt2    long 0
`;
module.exports = async function p1WatchPoolChecks(ctx, DIST, check) {
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.setViewportSize({ width: 1400, height: 1100 });
  await page.addInitScript(() => { try { localStorage.setItem('spin2.dbgcol', '420'); } catch {} });      // (v264-pre8: the real P1's state is in the column beside the code - held wide here, so a row shows its value, its hex and its note as these checks read them)
  await page.addInitScript({ path: path.join(__dirname, 'fake-p2.js') });
  await page.addInitScript({ path: path.join(__dirname, 'lib', 'p1chip.js') });
  await page.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} window.__p1dbgTimeout = 1500; });
  await page.goto(DIST); await page.waitForFunction(() => window.editor && window.spin2download && window.spin2project && window.spin2p1dbg);
  const ev = (fn, arg, ms = 150000) => Promise.race([page.evaluate(fn, arg), new Promise(r => setTimeout(() => r({ timedOut: true }), ms))]);
  await ev(() => {
    const src = id => document.getElementById(id).textContent;
    const mk = new Function(src('p1rom-src') + '\n' + src('p1sim-src') + '\nreturn { P1, rom: Uint8Array.from(atob(P1_ROM_B64), c => c.charCodeAt(0)) };')();
    Object.assign(__fakeP2, { chip: 'p1', p1Run: (ram, push) => {
      const chip = P1Chip(mk.P1, mk.rom, ram, { baud: 115200 }); let on = true; window.__chip = chip;
      const tick = () => { if (!on) return; const t = performance.now(), acc = []; while (performance.now() - t < 12) acc.push(...chip.run(100000)); if (acc.length) push(new Uint8Array(acc)); setTimeout(tick, 0); }; tick();
      return { write: b => chip.write(b), stop: () => { on = false; } };
    } });
  });
  const wl = SRC.split('\n').findIndex(l => /jmp #loop/.test(l)) + 1, al = SRC.split('\n').findIndex(l => /add acc, inc/.test(l)) + 1;
  await ev(src => spin2project.openFile({ name: 'watchpool.spin' }, new TextEncoder().encode(src), { asTop: true }), SRC); await page.waitForTimeout(300);
  await ev(l => { const b = document.getElementById('tb-p1pasm'); if (!b.checked) b.click(); editor.toggleWatch(l - 1); }, wl);
  await ev(() => { spin2p1dbg.start(); });
  await page.waitForFunction(() => spin2p1dbg.active && spin2p1dbg.session && spin2p1dbg.session.pwatches && spin2p1dbg.session.pwatches.length >= 4, null, { timeout: 150000 }).catch(() => {});
  await page.waitForTimeout(2500);
  const w = await ev(() => { const s = spin2p1dbg.session; if (!s) return { none: true, status: document.getElementById('bp-status').textContent, msgs: document.getElementById('bp-msgs').innerText.slice(0, 400) }; return { watches: s.pwatches.map(p => [p.cog, p.probe.regs.length, p.probe.line]), free: s._ppool().length, status: document.getElementById('bp-status').textContent, note: s.pnote || '', panes: (document.getElementById('p1d-pane').innerText.match(/PASM · cog \d · running, watched/gi) || []).length }; });
  check('real P1, one PASM program in FOUR cogs with a watch mark: ALL FOUR are watched, eight registers each, at the marked line (it was the first cog only: its watch took every hub long there was, and the status said "no hub long is free" for the others) - the panel lists the four, and longs are left over',
    w && w.watches && w.watches.length === 4 && JSON.stringify(w.watches.map(x => x[0])) === '[1,2,3,4]' && w.watches.every(x => x[1] === 8 && x[2] === wl) && w.free === 64 - 36 && !/no hub long/.test(w.status + w.note) && w.panes === 4, w);
  const r = await ev(l => spin2values.ai({ on: true, line: l }), al), box = n => (((r && r.lines && r.lines[al]) || []).find(k => k.name === n) || {}).cogs || [];
  check('real P1, Values on the watched program\'s lines: each of the four cogs\' own values is in the box, after its cog\'s number - "inc" is 1, 2, 3 and 4 for cogs 1 to 4 (each was started with its own step), and "acc" has four values',
    JSON.stringify(box('inc').map(c => [c.cog, c.value])) === '[[1,"1"],[2,"2"],[3,"3"],[4,"4"]]' && box('acc').length === 4, { inc: box('inc'), acc: box('acc'), note: r && r.note });
  // (Chip, 16:42: "It thinks all these cogs are running this code, but only one is.") a cog's own register on a line of ANOTHER PASM program
  const dl = SRC.split('\n').findIndex(l => /or dira, inc/.test(l)) + 1, ol = SRC.split('\n').findIndex(l => /or dira, m2/.test(l)) + 1;
  const rd = await ev(l => spin2values.ai({ on: true, line: l }), dl), ro = await ev(l => spin2values.ai({ on: true, line: l }), ol);
  const dOwn = (((rd && rd.lines && rd.lines[dl]) || []).find(k => k.name === 'dira') || {}), dOther = (((ro && ro.lines && ro.lines[ol]) || []).find(k => k.name === 'dira') || {});
  check('real P1, a cog\'s own register on a line of PASM is that of the cogs that RUN THAT PROGRAM: "dira" in the watched program wears cogs 1 to 4 ($00000001 .. $00000004, each cog\'s own), and "dira" in the OTHER program - which cog 5 runs, unwatched - wears none of them: a dash (it showed the four watched cogs\' DIRA there)',
    JSON.stringify((dOwn.cogs || []).map(c => [c.cog, c.value])) === '[[1,"$00000001"],[2,"$00000002"],[3,"$00000003"],[4,"$00000004"]]' && !dOther.cogs && !!dOther.unreadable, { dOwn, dOther });
  // (Chip, 18:01, "Still getting this.": "dira[PIN_MOT_ENA]~~" in the Spin method wearing the watched PASM cogs' DIRA) a line of SPIN
  const sl = SRC.split('\n').findIndex(l => /dira\[9\]~~/.test(l)) + 1, rs = await ev(l => spin2values.ai({ on: true, line: l }), sl), dSpin = (((rs && rs.lines && rs.lines[sl]) || []).find(k => k.name === 'dira') || {});
  check('real P1, a cog\'s own register on a line of SPIN is never a PASM cog\'s: "dira[9]~~" in main, with four PASM cogs watched, wears none of them - a dash while its Spin cog runs (it showed the four watched cogs\' DIRA)', !dSpin.cogs && !!dSpin.unreadable, dSpin);
  // (v266; Chip, 29 Dec 2026, with a picture of a watched "nop" shown as 5C7C01DC: "There's some weird problem. Look at cog register 0.") a WATCH's place in the Memory window
  await ev(() => spin2p1dbg.session.ppause(1)); await page.waitForFunction(() => spin2p1dbg.session && spin2p1dbg.session.pstopped.has(1), null, { timeout: 30000 }).catch(() => {});
  const wp = await ev(async () => { const s = spin2p1dbg.session, ps = s.pstopped.get(1); if (!ps || !ps.probe) return null; const A = ps.probe.at, B = ps.probe.base, N = ps.probe.regs.length, w = ps.planted.get(A).w >>> 0;
    const v = await spin2p1dbg.memView({ cog: 1, mem: { space: 'cog', addr: Math.min(A & ~7, 0x180) } }), raw = (await s.preg(1, A)) >>> 0, nw = (w ^ 1) >>> 0; await s.pwrite(1, A, nw); const copy = (await s.preg(1, B + 4 + N)) >>> 0, kept = ps.planted.get(A).w >>> 0, still = (await s.preg(1, A)) >>> 0; await s.pwrite(1, A, w);
    return { A, B, w, shown: v.longs[A - v.addr], raw, told: v.planted && v.planted[A], own: v.own, nw, copy, kept, still, back: (await s.preg(1, B + 4 + N)) >>> 0 }; });
  check('real P1, a WATCH\'s place in the Memory window: the window shows THE PROGRAM\'S INSTRUCTION there - the cog holds "jmp #stub", which the view tells as a watch\'s - and the debugger\'s own registers are marked from the stub\'s first long to $1EF',
    !!wp && wp.shown === wp.w && wp.raw === ((0x5C7C0000 | wp.B) >>> 0) && wp.told && wp.told.raw === wp.raw && wp.told.watch === true && wp.own && wp.own[0] === wp.B && wp.own[1] === 0x1EF, wp);
  check('real P1, a write to a WATCHED place: the kept instruction AND the copy the stub runs both take it, and the jump stays in the cog (the copy was not written: the cog went on running the old instruction)', !!wp && wp.copy === wp.nw && wp.kept === wp.nw && wp.still === wp.raw && wp.back === wp.w, wp);
  await ev(() => document.getElementById('p1d-end') && document.getElementById('p1d-end').click()); await page.waitForFunction(() => !spin2p1dbg.active, null, { timeout: 30000 }).catch(() => {});
  check('real P1, the watches\' pool: no page errors', errs.length === 0, errs);
  await page.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0, n = 0;
  await module.exports(ctx, 'file://' + path.resolve(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, detail) => { n++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '\n     ' + JSON.stringify(detail).slice(0, 1800))); if (!ok) bad++; });
  console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
