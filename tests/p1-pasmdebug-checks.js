// The real-P1 debugger's PASM side (v226: the PASM box beside Debug). As tests/p1-realdebug-checks.js: the "real P1" is
// tests/fake-p2.js's booter running the image in src/p1sim.js on the serial wire, so the debug interpreter's COGINIT
// trap, the monitor in the PASM cog, the kernel and the session are the real things.
// Called from run.js; also alone: node tests/p1-pasmdebug-checks.js
const path = require('path'), fs = require('fs');
const SRC = fs.readFileSync(path.join(__dirname, 'p1', 'dbg', 'pasm.spin'), 'utf8');
module.exports = async function p1PasmDebugChecks(ctx, DIST, check) {
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.addInitScript(() => { try { localStorage.setItem('spin2.dbgcol', '420'); } catch {} });      // (v264-pre8: the real P1's state is in the column beside the code - held wide here, so a row shows its value, its hex and its note as these checks read them)
  await page.addInitScript({ path: path.join(__dirname, 'fake-p2.js') });
  await page.addInitScript({ path: path.join(__dirname, 'lib', 'p1chip.js') });
  await page.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); localStorage.removeItem('spin2.p1dbg.pasm'); } catch {} window.__p1dbgTimeout = 1500; });
  await page.goto(DIST); await page.waitForFunction(() => window.editor && window.spin2download && window.spin2project && window.spin2p1dbg);
  const ev = (fn, arg, ms = 120000) => Promise.race([page.evaluate(fn, arg), new Promise(r => setTimeout(() => r({ timedOut: true }), ms))]);
  await ev(() => {
    const src = id => document.getElementById(id).textContent;
    const mk = new Function(src('p1rom-src') + '\n' + src('p1sim-src') + '\nreturn { P1, rom: Uint8Array.from(atob(P1_ROM_B64), c => c.charCodeAt(0)) };')();
    Object.assign(__fakeP2, { chip: 'p1', p1Run: (ram, push) => {
      const chip = P1Chip(mk.P1, mk.rom, ram, { baud: 115200 }); let on = true; window.__chip = chip;
      const tick = () => { if (!on) return; const t = performance.now(), acc = []; while (performance.now() - t < 12) acc.push(...chip.run(100000)); if (acc.length) push(new Uint8Array(acc)); setTimeout(tick, 0); }; tick();
      return { write: b => chip.write(b), stop: () => { on = false; } };
    } });
  });
  const state = () => ev(() => { const s = spin2p1dbg.state(); return s && { ...s, status: (document.getElementById('bp-status').textContent + ' | ' + document.getElementById('p1d-state').textContent), bar: document.getElementById('p1d-status').textContent, pane: document.getElementById('p1d-pane').hidden ? '' : document.getElementById('p1d-pane').innerText, mark: editor.debugLine, images: spin2p1dbg.session.images.map(i => (i.lines.find(x => x.label) || {}).label + ':' + i.ok).join(), run: document.getElementById('p1d-run').textContent, out: document.getElementById('p1d-out').disabled }; });
  const waitStop = async (after, ms = 120000) => { await page.waitForFunction(a => { const s = spin2p1dbg.state(); return s && s.stops.length && s.seq > a && s.drawn === s.seq; }, after, { timeout: ms }).catch(() => {}); return state(); };
  const press = async id => { const b = (await state()).seq; await ev(id => document.getElementById(id).click(), id); await page.waitForFunction(a => spin2p1dbg.state().seq > a, b, { timeout: 60000 }).catch(() => {}); return waitStop(b); };
  const lineOf = re => SRC.split('\n').findIndex(l => re.test(l)) + 1;
  // (v261, lane 3: a named long of a PASM program is the same row on the three chips - name, hex, decimal, place - so the decimal stands after the hex here too)
  const reg = (pane, n) => { const m = new RegExp('\\b' + n + '\\s+(?:\\$[0-9A-F]{8}\\s+)?(-?\\d+)').exec(pane || ''); return m ? +m[1] : NaN; };

  await ev(t => spin2project.openFile({ name: 'pasm.spin' }, new TextEncoder().encode(t), { asTop: true }), SRC);
  const box = await ev(() => { const b = document.getElementById('tb-p1pasm'); return { shown: !!b && getComputedStyle(b.parentElement).display !== 'none', on: b && b.checked }; });
  check('P1 PASM debugger: with a .spin program there is a PASM box beside the Debug button, off to begin with', box.shown && box.on === false, box);
  const bl = lineOf(/wrlong\s+count, par/);
  await ev(l => editor.toggleBreakpoint(l - 1), bl);
  // off: the build is the one without the monitor, and the PASM line's breakpoint stops nothing
  await ev(() => { spin2p1dbg.start(); }); await page.waitForFunction(() => /with the debugger —/.test(document.getElementById('bp-status').textContent), null, { timeout: 120000 }).catch(() => {});
  await page.waitForTimeout(1500); let d = await state(); const plain = d && d.info.size;
  check('P1 PASM debugger: with the box off the debug build has no PASM part (under 1.8 KB over the program) and a breakpoint on a PASM line stops nothing', d && d.stops.length === 0 && plain - d.info.plain < 1800 && !/PASM/.test(d.status), d && { stops: d.stops, size: plain, status: d.status });
  await ev(() => spin2download.stop()); await page.waitForTimeout(600);
  // on
  await ev(() => { document.getElementById('tb-p1pasm').click(); spin2p1dbg.start(); });
  d = await waitStop(0);
  check('P1 PASM debugger: with the box on, the PASM cog the Spin code starts runs to the breakpoint - the status names the line and "cog 1 (PASM)", the line is marked, Out is greyed, and the build is about 0.8 KB larger than the plain debug build (0.5 KB and, from v232, the 256 bytes of the watches\' own hub longs)',
    d && d.stops.length === 1 && d.stops[0].pasm && d.stops[0].line === bl && d.stops[0].cog === 1 && d.mark === bl - 1 && new RegExp('pasm\\.spin line ' + bl + '\\b').test(d.status) && /AT A BREAKPOINTcog 1 \(PASM\)/.test(d.status) && d.run === 'Continue' && d.out && d.info.size - plain > 650 && d.info.size - plain < 950 && d.images === 'entry:true', d);
  check('P1 PASM debugger: the panel shows where (loop + 1), the flags, the program\'s named registers from the cog (count = 1 after the first ADD, limit = 1000, mask) and the cog\'s own (PAR, OUTA, DIRA = $00010000)',
    d && /loop \+ 1/.test(d.pane) && /C=0\s+Z=0/.test(d.pane) && reg(d.pane, 'count') === 1 && reg(d.pane, 'limit') === 1000 && /mask\s+\$00010000\s+65536/.test(d.pane) && /PAR\s+\$0000[0-9A-F]{4}/.test(d.pane) && /DIRA\s+\$00010000/.test(d.pane), d && d.pane);
  const hov = (line, word) => ev(async ([line, word]) => { const r = await editor.debugValue(line - 1, word, null); return r && { title: r.title, detail: r.detail, note: r.note }; }, [line, word]);
  const hC = await hov(bl, 'count'), hD = await hov(bl, 'dira'), hL = await hov(bl, 'loop');
  check('P1 PASM debugger: hovering reads the cog\'s registers - count = 1, DIRA = $00010000 (this cog\'s own), and a code label gives its instruction',
    hC && hC.title === 'count = 1' && hC.note === 'cog 1 · stopped' && hD && hD.title === 'DIRA = $00010000' && hL && /^loop = \$80FC/.test(hL.title), { hC, hD, hL });
  // steps: the instruction under the breakpoint, the CALL (into), the subroutine, the RET
  const seq = []; for (let i = 0; i < 5; i++) { d = await press('p1d-step'); seq.push(d && d.stops[0] && d.stops[0].line); }
  check('P1 PASM debugger: Step runs one instruction at a time - the WRLONG, the CALL into twice, its two ADDs, and the RET back to the line after the CALL; dbl has become 2',
    seq.join() === [bl + 1, lineOf(/^twice\s/), lineOf(/^twice\s/) + 1, lineOf(/^twice_ret/), bl + 2].join() && reg(d.pane, 'dbl') === 2, { seq, pane: d && d.pane });
  // on to the DJNZ loop: three times round, n counting down, then out with Z as CMP leaves it
  const seen = []; for (let i = 0; i < 10; i++) { d = await press('p1d-step'); seen.push([d.stops[0].line, reg(d.pane, 'n')].join(':')); }
  const inL = lineOf(/^:in\s/);
  check('P1 PASM debugger: stepping through TEST, IF_Z XOR (not run: count is 1), MOV and the DJNZ loop - the loop goes round three times with n 3, 2, 1 and falls out at 0; acc = 6, and CMP acc, limit sets C',
    seen.slice(2, 9).join() === [inL + ':3', (inL + 1) + ':3', inL + ':2', (inL + 1) + ':2', inL + ':1', (inL + 1) + ':1', (inL + 2) + ':0'].join() && reg(d.pane, 'acc') === 6, { seen, pane: d && d.pane });
  const c1 = d && /C=1/.test(d.pane);
  // Continue: round the loop to the breakpoint again
  d = await press('p1d-run');
  check('P1 PASM debugger: Continue runs it to the breakpoint again (count = 2), the Spin cog having run all the while; C was set after the CMP',
    c1 && d && d.stops.length === 1 && d.stops[0].line === bl && reg(d.pane, 'count') === 2, { c1, d });
  // Over: a CALL as one
  d = await press('p1d-step'); const before = reg(d.pane, 'dbl'); d = await press('p1d-over');
  check('P1 PASM debugger: Over runs the CALL and its subroutine as one - the line after the CALL, dbl larger by twice count',
    d && d.stops[0].line === bl + 2 && reg(d.pane, 'dbl') === before + 4, { line: d && d.stops[0].line, before, after: d && reg(d.pane, 'dbl') });
  // the breakpoint out, Continue: it runs free; one set while it runs waits for its next stop (none), so: End
  await ev(l => editor.toggleBreakpoint(l - 1), bl); await page.waitForTimeout(500);
  await ev(() => document.getElementById('p1d-run').click()); await page.waitForTimeout(2500);
  d = await state(); const o1 = await ev(() => __chip.p.pinOut >>> 16 & 1); let moved = false; for (let i = 0; i < 40 && !moved; i++) { await page.waitForTimeout(100); moved = (await ev(() => __chip.p.pinOut >>> 16 & 1)) !== o1; }
  const pc = await ev(async () => { const s = spin2p1dbg.session, run = c => { const b = c.samples.map(x => x >>> 16 & 1).join(''); return b.indexOf(b[0] === '1' ? '0' : '1'); }; const f = await s.capture(24, 1 << 16), a = await s.capture(44, 1 << 16), b = await s.capture(44, 1 << 16), k = await s.capture(44, 1 << 16, undefined, 0, 50); return { nf: f.samples.length, fast: f.fast, clf: f.clocks, n: a.samples.length, cl: a.clocks, r1: run(a), r2: run(b), w: a.waited, n50: k.samples.length }; });
  check('P1 PASM debugger: the pin capture - 200 samples from the hub buffer (v230-pre3; 44 clocks apart and more), fewer when fewer are asked for (50), and locked to the trigger: two captures from a change on P16 show the same first stretch to the sample; at 24 clocks, the fastest, it is the FAST capture kept in the kernel\'s cog - 33 samples in this build', pc && pc.nf === 33 && pc.fast === true && pc.clf === 24 && pc.n === 200 && pc.cl === 44 && pc.r1 > 0 && pc.r1 === pc.r2 && !pc.w && pc.n50 === 50, pc);
  check('P1 PASM debugger: with the breakpoint taken out, Continue lets the PASM cog run free (nothing stopped, the LED pin toggling)', d && d.stops.length === 0 && d.run === 'Pause' && moved, { stops: d && d.stops, moved });
  await ev(() => document.getElementById('p1d-end').click()); await page.waitForFunction(() => !spin2p1dbg.active, null, { timeout: 30000 }).catch(() => {});
  // (v226-pre6, found on the QuickStart) a WAITCNT that fell due while the cog was stopped must not wait for CNT to come round
  const W = fs.readFileSync(path.join(__dirname, 'p1', 'dbg', 'pasm_wait.spin'), 'utf8'), wl = W.split('\n').findIndex(l => /wrlong\s+count, par/.test(l)) + 1;
  await ev(() => spin2download.stop()); await page.waitForTimeout(600);
  await ev(t => spin2project.openFile({ name: 'pasm_wait.spin' }, new TextEncoder().encode(t), { asTop: true }), W);
  await ev(l => { editor.toggleBreakpoint(l - 1); spin2p1dbg.start(); }, wl);
  d = await waitStop(0); const counts = [d && reg(d.pane, 'count')];
  for (let i = 0; i < 3; i++) { await page.waitForTimeout(700); d = await press('p1d-run'); counts.push(d && d.stops[0] && d.stops[0].line === wl ? reg(d.pane, 'count') : -1); }
  const wseq = []; for (let i = 0; i < 5; i++) { d = await press('p1d-step'); wseq.push(d.stops[0].line); }
  check('P1 PASM debugger: a cog stopped past its WAITCNT\'s time goes on at once - Continue from a breakpoint in a 10 ms WAITCNT loop comes back to it each time (count 1, 2, 3, 4), and Step goes through the WAITCNT to the line after',
    counts.join() === '1,2,3,4' && wseq.join() === [wl + 1, wl + 2, wl - 2, wl - 1, wl].join(), { counts, wseq, wl });
  await ev(() => document.getElementById('p1d-end').click()); await page.waitForFunction(() => !spin2p1dbg.active, null, { timeout: 30000 }).catch(() => {});
  // (v226-pre6) a cog at a breakpoint that the program stops with COGSTOP: the app finds it gone within a second or two
  const C = fs.readFileSync(path.join(__dirname, 'p1', 'dbg', 'pasm_cstop.spin'), 'utf8'), cl = C.split('\n').findIndex(l => /wrlong\s+count, par/.test(l)) + 1;
  await ev(() => spin2download.stop()); await page.waitForTimeout(600);
  await ev(t => spin2project.openFile({ name: 'pasm_cstop.spin' }, new TextEncoder().encode(t), { asTop: true }), C);
  await ev(l => { editor.toggleBreakpoint(l - 1); spin2p1dbg.start(); }, cl);
  d = await waitStop(0); const was = d && d.stops.length === 1 && d.stops[0].pasm && d.stops[0].line === cl;
  await page.waitForFunction(() => spin2p1dbg.state().stops.length === 0, null, { timeout: 90000 }).catch(() => {}); await page.waitForTimeout(400); d = await state();
  const lit = await ev(() => document.querySelectorAll('#p1d-cogs .dbg-cog.on').length);
  check('P1 PASM debugger: a PASM cog that the Spin code stops with COGSTOP while it is at a breakpoint is found gone - nothing stopped, no cog number lit, no line marked, and the status says the program stopped it',
    was && d && d.stops.length === 0 && lit === 0 && d.mark === null && /Cog 1 \(PASM\) is gone: the program stopped it \(COGSTOP\)/.test(d.status), { was, lit, d });
  await ev(() => document.getElementById('p1d-end').click()); await page.waitForFunction(() => !spin2p1dbg.active, null, { timeout: 30000 }).catch(() => {});
  // (v228-pre2) BREAKPOINTS PER COG, PASM on the chip: two cogs (1 and 2) run one PASM program; the breakpoint is in the image
  // both were loaded from, so both come to it - the one that is not meant has its instruction run by its monitor and goes on
  { const TWO = fs.readFileSync(path.join(__dirname, 'p1', 'dbg', 'pasm_two.spin'), 'utf8'), al = TWO.split('\n').findIndex(l => /add\s+count, #1/.test(l)) + 1;
    await ev(t => spin2project.openFile({ name: 'pasm_two.spin' }, new TextEncoder().encode(t), { asTop: true }), TWO); await page.waitForTimeout(300);
    const on = await ev(() => { const b = document.getElementById('tb-p1pasm'); if (!b.checked) b.click(); return b.checked; });
    await ev(l => { for (const b of [...editor.breakpoints]) editor.toggleBreakpoint(b); editor.setBreakpointCogs(l - 1, 1 << 2); spin2p1dbg.start(); }, al);
    let d = await waitStop(0, 240000); const pc = [d && d.stops.map(x => [x.cog, x.line, !!x.pasm])];
    for (let q = 0; q < 2; q++) { d = await press('p1d-run'); pc.push(d && d.stops.map(x => [x.cog, x.line, !!x.pasm])); }
    const c1 = d && reg(d.pane, 'count'), st = d && d.status;
    // the other cog went on counting all the while: its long (vb is cog 2's, va cog 1's) in hub is past cog 2's
    const readHub = () => ev(async () => { const s = spin2p1dbg.session; const r = await s.lookup(snap => { try { return [P1DebugView.hover(snap, s.map, 'pasm_two.spin', 5, 'va', () => editor.buf.lines.join('\n'), -1, ''), P1DebugView.hover(snap, s.map, 'pasm_two.spin', 5, 'vb', () => editor.buf.lines.join('\n'), -1, '')].map(x => x && x.title); } catch (e) { return String(e); } }); return r; }).catch(e => String(e));
    // (v230) cog 2, stopped, has every WAITCNT made due at once when it goes on, so its three stops come as fast as the wire
    // turns - with the massed wire in less than the 100 ms of the chip's time that cog 1, running free, takes for ONE pass.
    // "Gone on counting" is therefore looked for over the next seconds, cog 2 standing all the while: va comes to vb and past it
    const num = h => Array.isArray(h) ? h.map(x => +(/= (-?\d+)/.exec(x || '') || [])[1]) : [NaN, NaN];
    let hub = await readHub(); const hub0 = hub;
    for (let i = 0; i < 180 && !(num(hub)[0] > num(hub)[1]); i++) { await page.waitForTimeout(500); hub = await readHub(); }   // (up to 90 s: a loaded machine runs the chip slowly)
    check('P1 PASM debugger, a breakpoint for ONE COG: two cogs run one PASM program and the breakpoint on "add count, #1" is set for cog 2 - the first stop and two Continues are each cog 2 alone at that line (cog 1 comes to the same instruction, is seen not to be meant, has it run by its monitor and goes on), the status says cog 2 at a breakpoint, and cog 1 goes on counting all the while (with cog 2 standing at its third stop, cog 1\'s va in hub comes past cog 2\'s vb, which stays as it is)',
      on && pc.length === 3 && pc.every(s => s && s.length === 1 && s[0][0] === 2 && s[0][1] === al && s[0][2]) && /AT A BREAKPOINTcog 2 \(PASM\)/.test(st || '') && num(hub)[0] > num(hub)[1] && num(hub)[1] === num(hub0)[1] && num(hub0)[0] > 0, { on, pc, st, c1, hub0, hub, al });
    // (v228-pre4) the same breakpoint with a RULE: the condition's names are the program's labels - that cog's own registers
    await ev(l => editor.setBreakpointRule(l - 1, { when: 'count // 3 == 0 and mask == $1_0000' }), al); await ev(() => spin2p1dbg.marks);
    const rc = []; for (let q = 0; q < 2; q++) { d = await press('p1d-run'); rc.push(d && [d.stops.map(x => x.cog).join(), reg(d.pane, 'count')]); }
    const rst = d && d.status;
    await ev(l => editor.setBreakpointRule(l - 1, { every: 2 }), al); await ev(() => spin2p1dbg.marks);
    const rn = []; for (let q = 0; q < 2; q++) { d = await press('p1d-run'); rn.push(d && [d.stops.map(x => x.cog).join(), reg(d.pane, 'count')]); }
    const rst2 = d && d.status;
    await ev(l => editor.setBreakpointRule(l - 1, { when: 'va > 1' }), al); await ev(() => spin2p1dbg.marks);
    d = await press('p1d-run'); const rst3 = d && d.status;
    check('P1 PASM debugger, a breakpoint with a RULE: on "add count, #1" for cog 2, "count // 3 == 0 and mask == $1_0000" stops cog 2 with its count register a multiple of three, and three on at the next Continue (the passes between had the instruction run by the monitor and went on), the status saying "when ..." and the pass; "every 2" stops it two passes on and two again; a Spin name, which a PASM cog has no register for, stops it and the status says so',
      rc.length === 2 && rc.every(x => x && x[0] === '2' && +x[1] % 3 === 0) && +rc[1][1] === +rc[0][1] + 3 && /AT A BREAKPOINTcog 2 \(PASM\) · \S+ line \d+ \(when count \/\/ 3 == 0 and mask == \$1_0000 · pass 2\)/.test(rst || '') &&
      rn.length === 2 && rn.every(x => x && x[0] === '2') && +rn[0][1] === +rc[1][1] + 2 && +rn[1][1] === +rn[0][1] + 2 && /\(pass 4, every 2\)/.test(rst2 || '') && /COULD NOT BE WORKED OUT: va is not a name of this PASM program/.test(rst3 || ''), { rc, rst, rn, rst2, rst3 });
    // (v260-pre2) the cog's counter and video registers in words
    { await ev(async () => { const s = spin2p1dbg.session, ps = [...s.pstopped.values()][0]; if (ps) { await s.pwrite(ps.cog, 0x1FA, 53687); await s.pwrite(ps.cog, 0x1F8, (4 << 26 | 16) >>> 0); spin2p1dbg.repaint(); } }); await page.waitForTimeout(1200);
      const w = await ev(() => ({ a: P1Win.sprWords({ CTRA: (4 << 26 | 16) >>> 0, FRQA: 53687, PHSA: 0, CTRB: (10 << 26 | 5) >>> 0, FRQB: 1, PHSB: 7, VCFG: (2 << 29 | 1 << 28 | 1 << 9 | 0x0F) >>> 0, VSCL: 1 << 12 | 16 }, 80000000), b: P1Win.sprWords({ CTRA: 0, CTRB: 0, FRQA: 0, FRQB: 0, PHSA: 0, PHSB: 0, VCFG: 0, VSCL: 0 }, 80000000), panel: document.getElementById('p1d-panel') ? document.getElementById('p1d-panel').innerText : document.body.innerText, rows: Object.fromEntries([...document.querySelectorAll('#p1d-pane tr')].filter(tr => tr.cells.length === 3 && /^(PAR|CNT|INA|OUTA|DIRA|CTR[AB]|FRQ[AB]|PHS[AB]|VCFG|VSCL)$/.test(tr.cells[0].textContent.trim())).map(tr => [tr.cells[0].textContent.trim(), { note: tr.cells[2].textContent.trim(), tip: tr.cells[2].title }])) }));
      check('P1 PASM debugger, the registers in words (v260): an NCO on P16 says its mode, pin and frequency; an edge counter its pin and "the count"; the video generator its mode, colours and pins; unused ones say off - and the panel of the stopped cog says so: the same thirteen rows as the Virtual P1, the short note beside a register and these words in its hover',
        /^NCO single-ended . APIN P16$/.test(w.a.CTRA) && /added to PHSA every clock . 999\.9\d* Hz/.test(w.a.FRQA) && /APIN P5/.test(w.a.CTRB) && w.a.PHSB === 'the count' && /four colours . VGroup 1 . VPins %?00001111/.test(w.a.VCFG) && /PixelClocks 1, FrameClocks 16/.test(w.a.VSCL) && w.b.CTRA === 'off' && w.b.VCFG === 'video off' && !w.b.FRQA && !!w.rows.CTRA && /^NCO single-ended/.test(w.rows.CTRA.note) && /NCO single-ended . APIN P16/.test(w.rows.CTRA.tip) && !!w.rows.FRQA && w.rows.FRQA.note === '53687' && /added to PHSA every clock/.test(w.rows.FRQA.tip) && Object.keys(w.rows).join() === 'PAR,CNT,INA,OUTA,DIRA,CTRA,FRQA,PHSA,CTRB,FRQB,PHSB,VCFG,VSCL', { ...w, panel: (w.panel.match(/CTRA[\s\S]{0,160}/) || [w.panel.slice(-400)])[0] }); }      // (v268, item 1: the Virtual P1's table - the thirteen rows, a short note beside each and the long words in its hover)
    // (v259) the Memory window's view of a PASM cog stopped in its monitor: its registers by address, the special ones as the cog reads them
    { const cl = await ev(async () => { const s = spin2p1dbg.session, ps = [...s.pstopped.values()][0]; if (!ps) return null; await new Promise(r => setTimeout(r, 400)); const pane = document.getElementById('p1d-pane'), t = pane.querySelector('table.dbg-code'), h = t && t.previousElementSibling;
        if (!t) return { none: true, text: pane.innerText.slice(0, 200) }; const rows = [...t.rows].map(r => ({ cur: r.classList.contains('cur'), a: r.cells[1].textContent, w: r.cells[2].textContent, dis: r.cells[3].textContent, planted: r.cells[1].classList.contains('planted'), tip: r.title })), cur = rows.find(r => r.cur);
        const raw = cur ? (await s.preg(ps.cog, parseInt(cur.a.slice(1), 16))) >>> 0 : 0, kept = cur && ps.planted.get(parseInt(cur.a.slice(1), 16)); const names = s.pnames(ps.image).map(n => n.name);
        return { head: h && h.textContent, n: rows.length, pc: ps.pc, cur, raw, kept: kept ? kept.w >>> 0 : null, named: rows.some(r => names.some(n => new RegExp('\\b' + n + '\\b').test(r.dis))), data: rows.filter(r => /\blong\b/.test(r.dis)).map(r => r.dis), col: Math.round(document.getElementById('dbgcol').getBoundingClientRect().width), fits: document.getElementById('p1d-pane').scrollWidth <= document.getElementById('p1d-pane').clientWidth + 1 }; });
      check('P1 PASM debugger, THE LISTING (v267; Chip: "A PASM cog stopped at a breakpoint under the real P1\'s debugger should be shown as labelled instructions, the way the Virtual P1\'s stopped-cog view shows a PASM cog"): the stopped cog\'s view has "Code in cog RAM" - twelve registers about the stop, the arrow on the one that runs next, the source\'s names in the operands - and at the breakpoint\'s place it shows THE PROGRAM\'S INSTRUCTION, marked, while the cog holds the debugger\'s jump; a data line stands in the instruction\'s columns; the view does not scroll sideways',
        !!cl && !cl.none && /^code in cog ram$/i.test(cl.head || '') && cl.n === 12 && !!cl.cur && parseInt(cl.cur.a.slice(1), 16) === cl.pc && cl.kept !== null && parseInt(cl.cur.w, 16) === cl.kept && cl.raw !== cl.kept && cl.cur.planted && /the cog holds/.test(cl.cur.tip) && cl.named && cl.data.every(d => /^ {13}long {4}\$/.test(d)) && cl.fits, cl); }
    { const pl = await ev(async () => { const s = spin2p1dbg.session, ps = [...s.pstopped.values()][0]; if (!ps) return null; const out = []; for (const [a, q] of ps.planted) { const v = await spin2p1dbg.memView({ cog: ps.cog, mem: { space: 'cog', addr: Math.min(a & ~7, 0x180) } }), raw = await s.preg(ps.cog, a); out.push({ a, shown: v.longs[a - v.addr], w: q.w >>> 0, raw: raw >>> 0, told: v.planted && v.planted[a] ? v.planted[a].raw : -1, own: v.own }); } return out; });
      check('P1 PASM debugger, the Memory window (v266-pre1; Chip, of a "nop" shown as 5C7C01DC: "There\'s some weird problem. Look at cog register 0."): at every place a breakpoint is planted the window shows THE PROGRAM\'S INSTRUCTION, not the jump the debugger keeps in the cog there - which it tells in the hover - and it marks the debugger\'s own registers (to $1EF)',
        !!pl && pl.length > 0 && pl.every(x => x.shown === x.w && x.raw !== x.w && (x.raw >>> 26) === 0x17 && x.told === x.raw && x.own && x.own[1] === 0x1EF && x.own[0] <= 0x1E1), pl); }
    // (v268-pre15; Chip, 31 Dec 2026: "Red underlines would be appropriate for breakpoints.") a breakpoint's place is underlined in the breakpoint dot's red
    { const bp = await ev(async () => { const s = spin2p1dbg.session, ps = [...s.pstopped.values()][0]; if (!ps) return null; const a = [...ps.planted.keys()][0]; spin2sys.open('p1mem', ps.cog, { space: 'cog', addr: Math.min(a & ~7, 0x180) }); const w = document.getElementById('sy-p1mem'); w.dataset.side = 'real'; spin2p1dbg.memNow();
        for (let i = 0; i < 80 && !w.querySelector('td.planted'); i++) await new Promise(r => setTimeout(r, 100)); const td = [...w.querySelectorAll('td.planted')]; const out = td.map(t => ({ watch: t.classList.contains('watch'), line: getComputedStyle(t).boxShadow, tip: /A breakpoint is here/.test(t.title) })); w.querySelector('.ps-x, [data-act="close"], button[title^="Close"]') && 0; return out; });
      check('P1 PASM debugger, the Memory window: a breakpoint\'s place is underlined in the breakpoint dot\'s own red, rgb(229, 72, 77) (Chip: "Red underlines would be appropriate for breakpoints."), and a watch\'s in the watch mark\'s blue - one thing, one colour',
        !!bp && bp.length > 0 && bp.every(x => x.watch ? /rgb\(74, 163, 255\)/.test(x.line) : /rgb\(229, 72, 77\)/.test(x.line) && x.tip) && bp.some(x => !x.watch), bp); }
    { const mv = await ev(async () => { const s = spin2p1dbg.session, ps = [...s.pstopped.values()][0]; if (!ps) return null; const v0 = await spin2p1dbg.memView({ cog: ps.cog, mem: { space: 'cog', addr: 0 } }), v = await spin2p1dbg.memView({ cog: ps.cog, mem: { space: 'cog', addr: 0x180 } }), nm = Object.entries(v0.names || {}).find(([a, n]) => /^count$/i.test(n)), pv = await s.pview(ps.cog), cnt = pv.regs.find(r => /^count$/i.test(r.name)), other = await spin2p1dbg.memView({ cog: 0, mem: { space: 'cog', addr: 0 } });
        return { cog: ps.cog, pc: v0.pc, at: ps.pc, real: v0.real, count: nm && v0.longs[+nm[0]], want: cnt && cnt.values[0], dira: v.longs[0x1F6 - 0x180], dira2: (pv.spr.find(x => x[0] === 'DIRA') || [])[1], cnt: v.longs[0x1F1 - 0x180], par: v.longs[0x1F0 - 0x180], par2: (pv.spr.find(x => x[0] === 'PAR') || [])[1], err: v.error || v0.error, n: v.longs.length, other: other.error }; });
      check('P1 PASM debugger, the Memory window\'s view (v259): a PASM cog stopped at a breakpoint gives its registers by address - the named one holds what the panel shows, the PC is the stop\'s, DIRA and PAR are as the panel has them and CNT counts; a cog that is not stopped in PASM is said to be so',
        mv && !mv.err && mv.real && mv.n === 128 && mv.pc === mv.at && mv.count === mv.want && mv.count > 0 && mv.dira === mv.dira2 && mv.par === mv.par2 && mv.cnt !== 0 && /not stopped in PASM code[\s\S]*breakpoint[\s\S]*a watch \(a blue ring\)[\s\S]*show here live/.test(mv.other || ''), mv); }
    await ev(() => document.getElementById('p1d-end').click()); await page.waitForFunction(() => !spin2p1dbg.active, null, { timeout: 30000 }).catch(() => {}); }
  check('P1 PASM debugger: no page errors', errs.length === 0, errs.slice(0, 3));
  await ev(() => { spin2download.stop(); try { localStorage.removeItem('spin2.p1dbg.pasm'); } catch {} spin2project.closeAll && spin2project.closeAll(); spin2project.openFile({ name: 'x.spin2' }, new TextEncoder().encode('PUB go()\n  repeat\n'), { asTop: true }); }); await page.waitForTimeout(300);
  await page.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0;
  await module.exports(ctx, 'file://' + path.resolve(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, detail) => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '\n     ' + JSON.stringify(detail).slice(0, 1800))); if (!ok) bad++; });
  await b.close(); process.exit(bad ? 1 : 0);
})();
