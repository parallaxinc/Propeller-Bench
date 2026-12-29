// The Virtual P1 (v165): Spin line stepping. OpenSpin (patched: tools/openspin-web/spinmap.patch) writes a source map;
// the Virtual P1 follows the ROM's interpreter by its PCURR. tests/p1/spinstep.spin: statements, a method, a child
// object (spinstep_led.spin), if / elseif, a counted loop, a PASM cog.
// Called from run.js; also alone: node tests/p1-spin-checks.js
const path = require('path'), fs = require('fs');
const TOP = fs.readFileSync(path.join(__dirname, 'p1', 'spinstep.spin')), LED = fs.readFileSync(path.join(__dirname, 'p1', 'spinstep_led.spin'));
module.exports = async function p1SpinChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2 && window.spin2project);
  const e = (fn, arg) => pg.evaluate(fn, arg);
  await e(() => { try { localStorage.removeItem('spin2.stepInto.interp'); } catch {} const b = document.getElementById('vp2-into-interp'); if (b.checked) b.click(); });
  await e(([a, b]) => { spin2project.openFile({ name: 'spinstep_led.spin' }, new Uint8Array(b), {}); spin2project.openFile({ name: 'spinstep.spin' }, new Uint8Array(a), { asTop: true }); }, [[...TOP], [...LED]]);
  // the map itself
  const m = await e(async () => { const r = await spin2build.compileSources({ 'spinstep.spin': new TextEncoder().encode(spin2project.textOf('spinstep.spin')), 'spinstep_led.spin': new TextEncoder().encode(spin2project.textOf('spinstep_led.spin')) }, 'spinstep.spin', {}); return r.map; }).catch(() => null);
  if (m) check('P1 Spin stepping: the compiler\'s source map - both files, the child object placed after the top one, a statement start for every statement line (11 .. 21, 24, 25; the child\'s 3, 4), the DAT labels with their cog addresses',
    m.files.join() === 'spinstep.spin,spinstep_led.spin' && m.objects.length === 2 && m.objects[1].base === m.objects[0].base + m.objects[0].size &&
    [11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 24, 25].every(l => m.spin.some(s => s[1] === 0 && s[2] === l)) && [3, 4].every(l => m.spin.some(s => s[1] === 1 && s[2] === l)) &&
    m.dat.some(d => d[4] === 'blink' && d[1] === 0) && m.dat.some(d => d[4] === 'pin' && d[1] === 24) && m.dat.some(d => d[4] === 't' && d[1] === 32), m);
  const dbg = () => e(() => { const g = spin2vp2.state && spin2vp2.state.debug; return g && { sel: g.sel, why: g.why, loc: g.cog.loc, line: g.cog.loc && g.cog.loc.line, file: g.cog.loc && g.cog.loc.file, clock: g.clock, pc: g.cog.pc, status: (document.getElementById('bp-status').textContent + ' | ' + document.getElementById('vp2-state').textContent),
    active: spin2project.active && spin2project.active.name, mark: editor.debugLine, text: document.getElementById('vp2-debug').innerText }; });
  const press = async id => { const b = await e(() => (spin2vp2.state && spin2vp2.state.debug && spin2vp2.state.debug.seq) || 0); await e(id => document.getElementById(id).click(), id);
    await pg.waitForFunction(b => spin2vp2.state && spin2vp2.state.debug && spin2vp2.state.debug.seq !== b, b, { timeout: 30000 }).catch(() => {}); await pg.waitForTimeout(150); return dbg(); };
  const lines = async ids => { const out = []; for (const id of ids) { const d = await press(id); out.push(d.file === 'spinstep.spin' ? d.line : d.file + ':' + d.line); } return out; };
  let d = await press('vp2-step');
  check('P1 Spin stepping: Step on a program not running starts it and stops at main\'s first statement (line 11) - the line marked in the editor, the status says the file and line, the panel shows the Spin line and PCURR / DBASE',
    d && d.line === 11 && d.mark === 10 && /spinstep\.spin line 11/.test(d.status) && /dira\[16\.\.17\]~~/.test(d.text) && /PCURR/.test(d.text) && /DBASE/.test(d.text) && !/mov     \$000, #0/.test(d.text), d);
  let l = await lines(['vp2-step', 'vp2-step']);
  const c13 = (await dbg()).clock; l.push(...await lines(['vp2-step'])); const c14 = (await dbg()).clock;
  check('P1 Spin stepping: Step lands on the plain REPEAT line (13), which makes no code, and the next Step on its first statement (14) without running anything (the same clock) - 12, 13, 14', l.join() === '12,13,14' && c13 === c14, { l, c13, c14 });
  // hovering names: a VAR, a local, a parameter while in its method
  const hov = (name, line, word) => e(async ([name, line, word]) => { const dd = spin2project.docs.find(x => x.name === name); if (spin2project.active !== dd) spin2project.activate(dd); const r = await editor.debugValue(line - 1, word, null); return r && { title: r.title, detail: r.detail, note: r.note }; }, [name, line, word]);
  l = await lines(['vp2-step', 'vp2-step', 'vp2-step', 'vp2-over', 'vp2-over', 'vp2-step']);      // 15, 24, 25, 15 (i = 1), 15 (i = 2), into plus: 24
  const hA = await hov('spinstep.spin', 24, 'a'), hB = await hov('spinstep.spin', 24, 'b'), hI = await hov('spinstep.spin', 15, 'i'), hC = await hov('spinstep.spin', 15, 'count'), hP = await hov('spinstep.spin', 31, 't'), hD = await hov('spinstep.spin', 36, 'delay');
  check('P1 hover: stopped in plus(count, i) on its third call - the parameters a = 1 and b = 2 (from DBASE), the VAR count = 1; main\'s local i = 2 is read from main\'s frame up the stack and said to be the caller\'s (v218; before, it had no value from here); the DAT long delay = 8000',
    l.join() === '15,24,25,15,15,24' && hA && hA.title === 'a = 1' && hB && hB.title === 'b = 2' && /DBASE \+ 8/.test(hB.detail.join(' ')) && hC && hC.title === 'count = 1' && /VAR long/.test(hC.detail.join(' ')) &&
    hI && hI.title === 'i = 2' && /caller/.test(hI.note) && hD && hD.title === 'delay = 8000', { l, hA, hB, hI, hC, hP, hD });
  l = await lines(['vp2-step']);
  check('P1 Spin stepping: Step goes on inside the method - 25 (return)', l.join() === '25', l);
  l = await lines(['vp2-step', 'vp2-over']);
  check('P1 Spin stepping: Step at the return comes back to the caller; the loop is done (i was 2), so line 16; Over there runs led.toggle whole - 17', l.join() === '16,17', l);
  await e(() => document.getElementById('vp2-restart').click());
  // (v264: Restart starts again AS THE RUN WAS BEGUN - this one by Step, so it stands at its first line; Continue sets it running)
  await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.debug, null, { timeout: 20000 }).catch(() => {}); await e(() => document.getElementById('vp2-continue').click());
  await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.seconds > 0.001 && spin2vp2.state.running, null, { timeout: 20000 }).catch(() => {});
  await e(() => document.getElementById('vp2-run').click());
  await pg.waitForFunction(() => spin2vp2.state.debug && spin2vp2.state.debug.why === 'pause', null, { timeout: 10000 });
  await e(() => { if (spin2vp2.state.debug.sel !== 0) document.querySelector('#vp2-debug .dbg-cog[data-cog="0"]').click(); }); await pg.waitForTimeout(300);
  for (let i = 0; i < 12 && (await dbg()).line !== 16; i++) await press('vp2-over');
  d = await press('vp2-step');
  check('P1 Spin stepping: Step into another object\'s method opens that file - spinstep_led.spin line 3, its tab active and the line marked', d.file === 'spinstep_led.spin' && d.line === 3 && /spinstep_led/.test(d.active || '') && d.mark === 2, d);
  d = await press('vp2-out');
  check('P1 Spin stepping: Out runs to the caller - back in spinstep.spin, in or after line 16', d.file === 'spinstep.spin' && (d.line === 16 || d.line === 17) && /spinstep\.spin/.test(d.active || ''), d);
  l = await lines(['vp2-over', 'vp2-over', 'vp2-over', 'vp2-over']);
  check('P1 Spin stepping: Over through the if / elseif and the waitcnt, round the loop to its first statement (14: come round, it is not the REPEAT line), then 15', l.includes(21) && l.indexOf(14) === l.indexOf(21) + 1 && !l.includes(13), l);
  while ((await dbg()).line !== 15) await press('vp2-over');
  // breakpoints: a Spin line in the child object, then a PASM line
  await e(() => { const dd = spin2project.docs.find(x => /spinstep_led/.test(x.name)); spin2project.activate(dd); editor.toggleBreakpoint(2); });
  await e(() => document.getElementById('vp2-run').click());
  await pg.waitForFunction(() => spin2vp2.state.debug && spin2vp2.state.debug.why === 'breakpoint', null, { timeout: 30000 }).catch(() => {});
  d = await dbg();
  check('P1 Spin stepping: a breakpoint on the child object\'s line 3 stops the run there ("at a breakpoint")', d && d.why === 'breakpoint' && d.file === 'spinstep_led.spin' && d.line === 3 && /AT A BREAKPOINT/.test(d.status), d);
  await e(() => { editor.toggleBreakpoint(2); const dd = spin2project.docs.find(x => x.name === 'spinstep.spin'); spin2project.activate(dd); editor.toggleBreakpoint(30); });      // line 31: mov t, cnt
  await e(() => document.getElementById('vp2-run').click());
  await pg.waitForFunction(() => spin2vp2.state.debug && spin2vp2.state.debug.why === 'breakpoint' && spin2vp2.state.debug.sel === 1, null, { timeout: 30000 }).catch(() => {});
  d = await dbg();
  check('P1 Spin stepping: a breakpoint on a DAT line stops the PASM cog that runs it (cog 1 at $002, line 31); its disassembly has the source\'s names (XOR OUTA, pin; MOV t, CNT; JMP #:loop), its data as longs',
    d && d.why === 'breakpoint' && d.sel === 1 && d.pc === 2 && d.line === 31 && /long    \$00040000/.test(d.text) && /xor     outa, pin/.test(d.text) && /mov     t, cnt/.test(d.text) && /jmp     #:loop/.test(d.text), d);
  const hT = await hov('spinstep.spin', 31, 't');
  check('P1 hover: a DAT register (t res 1) reads from the cog running that code - cog 1 register $008', hT && /^t = -?\d+$/.test(hT.title) && /cog 1 register \$008/.test(hT.detail.join(' ')), hT);
  d = await press('vp2-step');
  check('P1 Spin stepping: Step on the PASM cog is one instruction - line 32 (add t, delay)', d.sel === 1 && d.pc === 3 && d.line === 32, d);
  // into the interpreter
  await e(() => { editor.toggleBreakpoint(30); document.querySelector('#vp2-debug .dbg-cog[data-cog="0"]').click(); });
  await pg.waitForFunction(() => spin2vp2.state.debug.sel === 0, null, { timeout: 5000 });
  const vis = await e(() => ({ interp: document.getElementById('vp2-into-interp').offsetParent !== null, isr: document.getElementById('vp2-into-isr').offsetParent !== null, label: document.getElementById('vp2-into-interp').parentElement.textContent.trim() }));
  await e(() => document.getElementById('vp2-into-interp').click());
  const i0 = await dbg(), i1 = await press('vp2-step');
  check('P1 Spin stepping: "Step into: Spin interpreter" (shown for a P1; the DEBUG one is not) - the panel shows the interpreter\'s PASM and Step is one instruction of it (a few clocks, or the rest of the 1 ms WAITCNT it was in)',
    vis.interp && !vis.isr && /interpreter/.test(vis.label) && /interpreter in cog RAM/i.test(i0.text) && i1.clock - i0.clock >= 1 && i1.clock - i0.clock <= 80100, { vis, dc: i1.clock - i0.clock });
  await e(() => { document.getElementById('vp2-into-interp').click(); spin2vp2.stop(); });
  // Chip's four lines: the registers on hover, the REPEAT line
  await e(() => { spin2project.openFile({ name: 'count4.spin' }, new TextEncoder().encode('PUB go\n  dira |= %1111\n  repeat\n    outa[0..3]++\n'), { asTop: true }); });
  l = []; for (let i = 0; i < 5; i++) l.push((await press('vp2-step')).line);
  const hO = await e(async () => { const r = await editor.debugValue(3, 'outa', { ch: 4, s: 4, e: 8 }); return r && { title: r.title, detail: r.detail }; });
  const hDi = await e(async () => { const r = await editor.debugValue(1, 'dira', { ch: 2, s: 2, e: 6 }); return r && { title: r.title, detail: r.detail }; });
  const hF = await e(async () => { const r = await editor.debugValue(1, 'clkfreq', null); return r && r.title; });
  check('P1 Spin stepping: PUB go / dira |= %1111 / repeat / outa[0..3]++ - Step shows 2, 3 (the REPEAT), 4, 4, 4', l.join() === '2,3,4,4,4', l);
  check('P1 hover: the cog\'s registers have values - outa[0..3] = 2 (%0010) after two passes (the field reversed: P0 is its top bit; OUTA $00000004, register $1F4), dira = $0000000F, clkfreq = 12,000,000',
    hO && hO.title === 'outa[0..3] = 2  (%0010)' && /\$1F4/.test(hO.detail.join(' ')) && /cog 0 \(Spin\): \$00000004/.test(hO.detail.join(' ')) && hDi && hDi.title === 'dira = $0000000F' && hF === 'clkfreq = 12,000,000', { hO, hDi, hF });
  // the Scope on a plain pin: P3, the counter's low bit
  await e(() => { document.getElementById('vp2-run').click(); document.getElementById('vp2-scope').click(); spin2scope.set({ ch: [{ on: true, pin: 3 }, { on: false }, { on: false }, { on: false }], tdiv: 0.0002, trig: { ch: 0, edge: 'rise', level: 1.65 }, pre: 0.5, mode: 'normal' }); });
  let sc = null;
  for (let i = 0; i < 80; i++) { await pg.waitForTimeout(150); sc = await e(() => { const c = spin2scope.capture; return c && c.trig !== null && c.meas.period ? { k: c.ch[0].kind, per: c.meas.period, mx: Math.max(...[...c.ch[0].mx].filter(v => v === v)), mn: Math.min(...[...c.ch[0].mn].filter(v => v === v)) } : null; }); if (sc) break; }
  check('P1 scope: on P3 of the counting program (a pin with no breadboard) - a 0 / 3.3 V square wave, triggered on its rise, its period two passes of the Spin loop (some hundreds of microseconds at 12 MHz)', sc && sc.k === 'dig' && sc.mn === 0 && Math.abs(sc.mx - 3.3) < 0.01 && sc.per > 0.0001 && sc.per < 0.002, sc);
  await e(() => { spin2scope.close(); spin2vp2.stop(); });
  check('P1 Spin stepping: no page errors', !errs.length, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  let pass = 0, fail = 0;
  const check = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 900)); } else pass++; };
  const { chromium } = require('playwright'); const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } catch (err) { console.log(err); fail++; }
  await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
