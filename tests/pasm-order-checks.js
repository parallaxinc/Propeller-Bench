// (v269-pre11; Chip, 1 Jan 2027, of the real P1's PASM stop: "I'm glad you put the special registers last in the debug display, with the DAT labels above." -
// then, of the two Virtual chips: "Wait! Only the Real P1 does it." ... "The virtual P1/P2 need to be arranged like the Real P1.") A PASM COG'S STOP HAS ONE
// ORDER ON THE THREE CHIPS: the code, "PASM" (where it is and the flags), the DAT labels, and "Registers" - the cog's own - LAST. On the Virtual chips it was
// Registers (PC, C Z and the cog's own), then the labels (src/p1debugview.js, src/debugview.js). The real P1's order is its own code's (src/p1debug-ui.js
// renderPasm) and is read here from the tests' stand-in board. Called from run.js; also alone.
const path = require('path'), fs = require('fs');
module.exports = async function pasmOrderChecks(ctx, DIST, check) {
  const P1 = "CON _clkmode = xtal1 + pll16x\n    _xinfreq = 5_000_000\nVAR long a\nPUB main\n  cognew(@bla, 0)\n  repeat\n    a++\nDAT   org\nbla   nop\n      add j, #1\n      add j, #2\n      jmp #bla\nj     long 0\nk     byte 1\nkk    byte 2\nl     word 3\nn     long $AAAAAAAA\n";
  const P2 = "CON _clkfreq = 20_000_000\nVAR long a\nPUB main()\n  coginit(NEWCOG, @bla, 0)\n  repeat\n    a++\nDAT   org\nbla   nop\n      add j, #1\n      add j, #2\n      jmp #bla\nj     long 0\nk     long 1\nn     long $AAAAAAAA\n";
  const read = (pg, P) => pg.evaluate(P => { const p = document.querySelector(P), out = []; let cur = null; for (const e of p.children) { if (e.tagName === 'H4') { cur = { head: e.textContent.trim().replace(/\s*\u00b7.*$/, '').replace(/,.*$/, ''), rows: [] }; out.push(cur); } else if (e.tagName === 'TABLE' && cur) cur.rows.push(...[...e.rows].map(r => r.cells[0] ? r.cells[0].textContent.trim() : '')); }
    return { heads: out.map(o => o.head), rows: Object.fromEntries(out.map(o => [o.head, o.rows.filter(Boolean)])), shown: !p.hidden }; }, P);
  const seen = {};
  for (const [chip, name, src, own] of [['the Virtual P1', 'po.spin', P1, ['PAR', 'CNT', 'INA', 'OUTA', 'DIRA', 'CTRA', 'FRQA', 'PHSA', 'CTRB', 'FRQB', 'PHSB', 'VCFG', 'VSCL']], ['the Virtual P2', 'po.spin2', P2, ['PTRA', 'PTRB', 'PA', 'PB']]]) {
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: 1280, height: 900 });
    await pg.goto(DIST); await pg.evaluate(() => { for (const k of Object.keys(localStorage)) if (/^spin2\./.test(k)) localStorage.removeItem(k); }); await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2build);
    await pg.evaluate(async ([n, s]) => { PropellerBench.open(n, s, { top: true, replace: true }); await new Promise(r => setTimeout(r, 300)); }, [name, src]);
    await pg.evaluate(l => editor.toggleBreakpoint(l), src.split('\n').findIndex(l => /add j, #1/.test(l)));
    await pg.evaluate(() => spin2vp2.simulate()); await pg.waitForFunction(() => spin2vp2.active && spin2vp2.state && !spin2vp2.state.running, null, { timeout: 40000 }).catch(() => {}); await pg.waitForTimeout(900);
    const v = await read(pg, '#vp2-debug'); seen[chip] = v.heads;
    check(`a PASM cog's stop, ${chip}, is in the real P1's order (Chip: "The virtual P1/P2 need to be arranged like the Real P1."): the code, then PASM - PC and the flags, two rows - then the DAT labels, then Registers with the cog's own ${own.length} and nothing else, last of the four`,
      v.shown && v.heads.length >= 4 && /^Code in cog RAM/.test(v.heads[0]) && v.heads.slice(1, 4).join('|') === 'PASM|DAT labels|Registers' && (v.rows.PASM || []).join() === 'PC,C Z' && (v.rows['DAT labels'] || []).slice(0, 2).join() === 'bla,j' && (v.rows.Registers || []).join() === own.join() && !errs.length, { v, errs });
    if (chip === 'the Virtual P1') {      // a Spin cog there has no labels: its Registers are as they were - PC and the flags first
      await pg.evaluate(() => { const c = document.querySelector('#vp2-debug .dbg-cog[data-cog="0"]'); if (c) c.click(); }); await pg.waitForTimeout(500);
      await pg.evaluate(() => { const b = document.getElementById('dbgcol-more'); if (b && !b.hidden && b.getAttribute('aria-pressed') !== 'true') b.click(); }); await pg.waitForTimeout(300); const s = await read(pg, '#vp2-debug');
      check('a Spin cog\'s stop on the Virtual P1 is as it was: no PASM table and no DAT labels, and its Registers begin with PC and C Z before the cog\'s own thirteen', !s.heads.includes('PASM') && !s.heads.includes('DAT labels') && (s.rows.Registers || []).slice(0, 3).join() === 'PC,C Z,PAR' && (s.rows.Registers || []).length === 15 && !errs.length, { s, errs }); }
    await pg.close(); }
  // the real P1 (the stand-in board): the order the two above are held to
  { const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: 1280, height: 900 });
    await pg.addInitScript({ path: path.join(__dirname, 'fake-p2.js') }); await pg.addInitScript({ path: path.join(__dirname, 'lib', 'p1chip.js') }); await pg.addInitScript(() => { try { for (const k of ['spin2.tabs', 'spin2.p1dbg.pasm', 'spin2.dbgcol']) localStorage.removeItem(k); } catch {} window.__p1dbgTimeout = 1500; });
    await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2download && window.spin2project && window.spin2p1dbg);
    await pg.evaluate(() => { const src = id => document.getElementById(id).textContent; const mk = new Function(src('p1rom-src') + '\n' + src('p1sim-src') + '\nreturn { P1, rom: Uint8Array.from(atob(P1_ROM_B64), c => c.charCodeAt(0)) };')();
      Object.assign(__fakeP2, { chip: 'p1', p1Run: (ram, push) => { const chip = P1Chip(mk.P1, mk.rom, ram, { baud: 115200 }); let on = true;
        const tick = () => { if (!on) return; const t = performance.now(), acc = []; while (performance.now() - t < 12) acc.push(...chip.run(100000)); if (acc.length) push(new Uint8Array(acc)); setTimeout(tick, 0); }; tick(); return { write: x => chip.write(x), stop: () => { on = false; } }; } }); });
    const S = fs.readFileSync(path.join(__dirname, 'p1', 'dbg', 'pasm.spin'), 'utf8');
    await pg.evaluate(t => spin2project.openFile({ name: 'pasm.spin' }, new TextEncoder().encode(t), { asTop: true }), S); await pg.evaluate(() => { const b = document.getElementById('tb-p1pasm'); if (b && !b.checked) b.click(); }); await pg.waitForTimeout(300);
    await pg.evaluate(l => editor.toggleBreakpoint(l - 1), S.split('\n').findIndex(l => /add\s+count, #1/.test(l)) + 1); await pg.evaluate(() => { spin2p1dbg.start(); });
    await pg.waitForFunction(() => { const s = spin2p1dbg.state(); return s && s.stops.length && !s.stepping && s.drawn === s.seq; }, null, { timeout: 120000 }).catch(() => {}); await pg.waitForTimeout(1200);
    const r = await read(pg, '#p1d-pane'), order = h => h.filter(x => /^(Code in cog RAM|PASM|DAT labels|Registers)$/.test(x)).join('|');
    check('a PASM cog\'s stop on the real P1 has that order - the code, PASM, the DAT labels, Registers last with the cog\'s own thirteen - and the two Virtual chips\' four heads are the same four in the same order',
      order(r.heads) === 'Code in cog RAM|PASM|DAT labels|Registers' && (r.rows.PASM || []).join() === 'at,flags' && (r.rows.Registers || []).length === 13 && r.rows.Registers[0] === 'PAR' && Object.values(seen).every(h => order(h.map(x => x.replace(/^Code in cog RAM.*/, 'Code in cog RAM'))) === order(r.heads)) && !errs.length, { r: r.heads, rows: r.rows, seen, errs });
    await pg.close(); }
};
if (require.main === module) (async () => { const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0, n = 0;
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, d) => { n++; if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '\n     ' + JSON.stringify(d).slice(0, 1800))); });
  console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0); })();
