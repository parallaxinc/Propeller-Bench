// The Virtual P1 (v164): only the P1's controls in P1 mode, PASM Step / Over / Out, and the breadboard on its
// pins (45 ohms, 1.65 V). tests/p1/bb.spin: cog 1 copies P0 (a button) to P16 (an LED) and P1 (a pot) to P17, cog 2
// times a 10k / 100 nF RC on P2 and writes the clocks to $7000.
// Called from run.js; also alone: node tests/p1-debug-checks.js
const path = require('path'), fs = require('fs');
const BB = fs.readFileSync(path.join(__dirname, 'p1', 'bb.spin'));
module.exports = async function p1DebugChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2 && window.spin2project);
  const e = (fn, arg) => pg.evaluate(fn, arg);
  await e(b => { spin2project.openFile({ name: 'bb.spin' }, new Uint8Array(b), { asTop: true }); }, [...BB]);
  // before a run: the page is in P1 mode from the file's name
  let d = await e(() => ({ chip: document.body.dataset.chip, p2: [...document.querySelectorAll('.p2-only')].filter(x => x.offsetParent !== null).map(x => x.id || x.className),
    debugBox: document.getElementById('bp-debug').offsetParent !== null }));
  check('Virtual P1 limits: a .spin file puts the page in P1 mode - no P2-only control is visible, the DEBUG box included', d.chip === 'p1' && !d.p2.length && !d.debugBox, d);
  await e(() => spin2vp2.simulate());
  await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.chip === 'p1' && spin2vp2.state.seconds > 0.06, null, { timeout: 30000 });
  d = await e(() => ({ p2: [...document.querySelectorAll('.p2-only')].filter(x => x.offsetParent !== null).map(x => x.id || x.className),
    step: ['vp2-restart', 'vp2-run', 'vp2-clock', 'vp2-breadboard'].filter(id => document.getElementById(id).offsetParent === null).concat(['vp2-step', 'vp2-over', 'vp2-out'].filter(id => !document.getElementById(id).disabled).map(id => id + ' can be pressed while running')) /* (v263-pre9: they are in the control row, always shown - dimmed while it runs) */,
    pins: document.querySelectorAll('#vp2-pins [data-pin]').length || null }));
  check('Virtual P1 limits: running - still no P2-only control; Restart, Run / Pause, Clock and Breadboard are there (v226: Continue, Step, Over and Out are over the debug view, which shows when the run is paused)', !d.p2.length && !d.step.length, d);
  // ── the breadboard ──
  const circ = () => e(() => { const c = spin2vp2.state.circ; return c && { pins: c.pins, nodes: c.nodes, led: c.parts.find(p => p.id === 'LED1').i, user: c.user }; });
  const p = n => e(n => spin2vp2.pinLevel(n), n);
  let c = await circ(), p16 = await p(16), p17 = await p(17);
  check('Virtual P1 breadboard: the block\'s parts are on the pins - P0 pulled down (0 V), the pot at 30% puts 0.99 V on P1 (reads low: P17 low), the LED dark',
    c && c.user && Math.abs(c.pins[0]) < 0.01 && Math.abs(c.pins[1] - 0.99) < 0.01 && p16.out === 0 && p17.out === 0 && c.led < 1e-6, { c, p16, p17 });
  await e(() => document.getElementById('vp2-breadboard').click()); await pg.waitForTimeout(600);
  const hit = async (kind, id) => { const r = await e(([kind, id]) => { const h = spin2breadboard.hits.find(h => h.kind === kind && h.id === id), cv = document.querySelector('.bb-win canvas, #bb-win canvas, canvas.bb-cv') || [...document.querySelectorAll('canvas')].find(c => c.closest('[class*="bb"]')); const b = cv.getBoundingClientRect(); return h && { x: b.left + h.x + h.w / 2, y: b.top + h.y + h.h / 2 }; }, [kind, id]); return r; };
  const btn = await hit('button', 'BTN1');
  await pg.mouse.move(btn.x, btn.y); await pg.mouse.down();
  await pg.waitForFunction(() => { const l = spin2vp2.state.circ.parts.find(p => p.id === 'LED1'); return l.i > 0.00525; }, null, { timeout: 40000 }).catch(() => {});
  c = await circ(); p16 = await p(16);
  check('Virtual P1 breadboard: the button held in the Breadboard window - P0 at 3.3 V, the program drives P16 high, the LED takes 5.18 mA (its own curve since v181: 1.93 V across it at that current, from 3.3 V through the pin\'s 45 ohms and 220; its 30 ms average gets there) and P16 sits at 3.07 V',
    Math.abs(c.pins[0] - 3.3) < 0.01 && p16.out === 1 && Math.abs(c.led - 0.005180) < 0.00003 && Math.abs(c.pins[16] - 3.067) < 0.01, { c, p16 });
  await pg.mouse.up();
  await pg.waitForFunction(() => spin2vp2.state.circ.parts.find(p => p.id === 'LED1').i < 0.0005, null, { timeout: 20000 }).catch(() => {});
  const knob = await hit('knob', 'POT1');
  await pg.mouse.move(knob.x, knob.y); await pg.mouse.down(); await pg.mouse.move(knob.x, knob.y - 60, { steps: 4 }); await pg.mouse.up();      // (150 px = the whole way: up 40%)
  await pg.waitForFunction(() => spin2vp2.state.circ.pins[1] > 1.7, null, { timeout: 20000 }).catch(() => {});
  await pg.waitForTimeout(400);
  c = await circ(); p17 = await p(17); p16 = await p(16);
  check('Virtual P1 breadboard: the button let go (LED dark again), the pot turned to 70% - 2.31 V on P1 is above 1.65 V, so P17 goes high',
    c.led < 0.0005 && p16.out === 0 && Math.abs(c.pins[1] - 2.31) < 0.02 && p17.out === 1, { c, p16, p17 });
  const ex = await e(() => { document.querySelector('.bb-ex').click(); const m = [...document.querySelectorAll('body > *')].pop(); const t = m.innerText; document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); return t; });
  check('Virtual P1 breadboard: the window\'s Examples are the P1\'s (Button and LED, Duty-mode DAC, RC time, and since v219 the transistor, the boost converter and the sample-and-hold), none of the P2\'s', /Button and LED/.test(ex) && /Duty-mode DAC/.test(ex) && /Sample and hold/.test(ex) && ex.split('\n').length === 6 && !/ADC|smart|PWM/i.test(ex), ex);
  // ── the Scope ──
  const scVis = await e(() => document.getElementById('vp2-scope').offsetParent !== null);
  await e(() => { document.getElementById('vp2-scope').click(); spin2scope.set({ ch: [{ on: true, pin: 2 }, { on: true, pin: 'A' }, { on: false }, { on: false }], tdiv: 0.0005, trig: { ch: 0, edge: 'fall', level: 1.65 }, pre: 0.5, mode: 'normal' }); });
  let sc = null;
  for (let i = 0; i < 80; i++) { await pg.waitForTimeout(150); sc = await e(() => { const c = spin2scope.capture; return c && c.trig !== null && c.meas.period ? { state: spin2scope.state, k0: c.ch[0].kind, k1: c.ch[1] && c.ch[1].kind, per: c.meas.period, mx: Math.max(...[...c.ch[0].mx].filter(v => v === v)), mn: Math.min(...[...c.ch[0].mn].filter(v => v === v)) } : null; }); if (sc) break; }
  check('Virtual P1 scope: the Scope button is there; on P2 (the RC on the breadboard) triggered on its fall through 1.65 V it shows the node\'s voltage - 3.28 V down to about 1.6 V - and the period of the RC timing loop (2 ms + 0.69 ms); a second channel on the node "A"',
    scVis && sc && sc.k0 === 'bb' && sc.k1 === 'node' && Math.abs(sc.per - 0.002690) < 0.00003 && sc.mx > 3.2 && sc.mx < 3.31 && sc.mn < 1.66 && sc.mn > 1.4, sc);
  // the Scope's channel list, Stack 4 and Reset (v175)
  const pick = await e(() => { document.querySelector('.sc-row[data-i="2"] .sc-pick').click(); const m = document.querySelector('.sc-menu'); const names = [...m.querySelectorAll('button')].map(b => b.textContent); [...m.querySelectorAll('button')].find(b => b.textContent === 'P16').click(); return { names, cfg: spin2scope.config.ch[2], box: document.querySelector('.sc-row[data-i="2"] .sc-pin').value, on: document.querySelector('.sc-row[data-i="2"] .sc-on').checked }; });
  check('scope: a channel box\'s list button offers every pin in use, the breadboard\'s nodes and the rails whatever the box holds (P0, P1, P2, P16, P17, A, 3V3, GND); choosing P16 puts it in the box and turns the channel on',
    ['P0', 'P1', 'P2', 'P16', 'P17', 'A', '3V3', 'GND'].every(n => pick.names.includes(n)) && pick.cfg.pin === 16 && pick.cfg.on && pick.box === 'P16' && pick.on, pick);
  const lay = await e(() => { document.querySelector('.sc-stack').click(); const a = spin2scope.config.ch.map(c => [c.on, c.vdiv, +c.off.toFixed(2)]), rows = [...document.querySelectorAll('.sc-row[data-i]')].map(r => [r.querySelector('.sc-on').checked, r.querySelector('.sc-vdiv').value, r.querySelector('.sc-off').value]);
    document.querySelector('.sc-reset').click(); return { a, rows, b: spin2scope.config.ch.map(c => [c.on, c.vdiv, c.off]), st: getComputedStyle(document.querySelector('.sc-stack')).borderTopStyle, fo: getComputedStyle(document.querySelector('.sc-force')).borderTopStyle }; });
  check('scope: Stack 4 turns all four channels on at 2 V/div, one above the other (0 V at 2.1, 0.1, -1.9 and -3.9 divisions: CH1 at the top), the rows\' boxes following; Reset puts every one back to 500 mV/div with 1.65 V on the centre line; the two buttons look unlike Stop / Single / Force',
    JSON.stringify(lay.a) === JSON.stringify([[true, 2, -4.2], [true, 2, -0.2], [true, 2, 3.8], [true, 2, 7.8]]) && lay.rows.every((r, i) => r[0] && r[1] === '2' && Math.abs(+r[2] + lay.a[i][2] / 2) < 1e-9) && lay.b.every(c => c[0] && c[1] === 0.5 && c[2] === 1.65) && lay.st === 'solid' && lay.fo === 'solid' /* (v261-pre6; Chip, 24 Dec 23:21: "agreed" - Stack 4 and Reset are plain buttons, as Stop, Single and Force beside them: they were dashed pills, the only two of their kind) */, lay);
  await e(() => spin2scope.set({ ch: [{ on: true, pin: 16 }, { on: false }, { on: false }, { on: false }], tdiv: 0.0005, trig: { ch: 0, edge: 'rise', level: 1.65 }, mode: 'auto' }));
  await e(() => spin2scope.close());
  // ── stepping ──
  await e(() => document.getElementById('vp2-run').click());
  await pg.waitForFunction(() => spin2vp2.state.debug && spin2vp2.state.debug.why === 'pause', null, { timeout: 10000 });
  const dbg = () => e(() => { const g = spin2vp2.state.debug; return { sel: g.sel, pc: g.cog.pc, clock: g.clock, text: document.getElementById('vp2-debug').innerText, status: document.getElementById('vp2-state').textContent + ' ' + document.getElementById('vp2-status').textContent }; });      // (v264-pre4: the badge says paused / running; the figures no longer repeat it)
  const press = async id => { const before = await e(() => spin2vp2.state.debug); await e(id => document.getElementById(id).click(), id); await pg.waitForFunction(b => spin2vp2.state.debug && (spin2vp2.state.debug.clock !== b.clock || spin2vp2.state.debug.cog.pc !== b.pc), { clock: before.clock, pc: before.cog.pc }, { timeout: 20000 }).catch(() => {}); await pg.waitForTimeout(150); return dbg(); };
  let s0 = await dbg();
  check('Virtual P1 stepping: Pause shows a running cog (cog 0 has stopped: cog 1) with its code disassembled from cog RAM - in the P2 view\'s columns (condition, mnemonic at 13, operands 8 on) with the source\'s names; data as longs',
    s0.sel === 1 && / {13}mov     outa, t/.test(s0.text) && /jmp     #:loop/.test(s0.text) && /long    \$00030000/.test(s0.text) && /paused/i.test(s0.status), s0);
  const next = pc => pc === 5 ? 1 : pc + 1;                 // (cog 1's loop: $001..$005, JMP #1)
  const s1 = await press('vp2-step'), s2 = await press('vp2-step');
  check('Virtual P1 stepping: Step runs one PASM instruction of the selected cog - the PC goes on by one (or round the loop), twice', s1.pc === next(s0.pc) && s2.pc === next(s1.pc) && s2.clock > s1.clock && s1.clock > s0.clock, { s0: s0.pc, s1: s1.pc, s2: s2.pc });
  // (v259-pre6) from EVERY clock of an instruction: a pause may stand on its last one (Step then passed over one instruction)
  { const got = []; for (let q = 0; q < 8; q++) { const a = await dbg(); for (let n = 0; n <= q % 4; n++) await press('vp2-clock'); const c = await dbg(), d = await press('vp2-step'); got.push([a.pc, c.pc, d.pc, c.clock - a.clock]); }
    check('Virtual P1 stepping: from any clock of an instruction, its last one too, Step stops at the next instruction', got.every(x => x[2] === next(x[1])), got); }
  const o1 = await press('vp2-out');
  check('Virtual P1 stepping: Out runs to the loop\'s JMP and stops after it, at $001', o1.pc === 1 && o1.clock > s2.clock, o1.pc);
  // cog 2: step until its WAITCNT, then over it
  await e(() => document.querySelector('#vp2-debug .dbg-cog[data-cog="2"]').click());
  await pg.waitForFunction(() => spin2vp2.state.debug.sel === 2, null, { timeout: 5000 });
  let w = await press('vp2-step'), n = 0;                 // (out of whatever it was waiting in)
  while (!/▶\s*\$00[0-9A-F]\s+[0-9A-F]{8}\s+waitcnt/.test(w.text) && n++ < 16) w = await press('vp2-step');
  const wc = w.clock; const w2 = await press('vp2-step');
  check('Virtual P1 stepping: on cog 2, Step at its WAITCNT runs the whole wait (2 ms = 160,000 clocks) and stops at the next instruction (ANDN DIRA, #4)',
    /waitcnt/.test(w.text) && /▶\s*\$00[0-9A-F]\s+[0-9A-F]{8}\s+andn    dira, #4/.test(w2.text) && w2.clock - wc > 159900 && w2.clock - wc <= 160010, { n, dc: w2.clock - wc, text: w2.text.slice(0, 300) });
  await e(() => document.getElementById('vp2-run').click());
  await pg.waitForFunction(() => !spin2vp2.state.debug || /running/i.test(document.getElementById('vp2-state').textContent), null, { timeout: 10000 }).catch(() => {});
  const t0 = await e(() => spin2vp2.state.seconds); await pg.waitForTimeout(700); const t1 = await e(() => spin2vp2.state.seconds);
  check('Virtual P1 stepping: Run goes on from there', t1 > t0, { t0, t1 });
  await e(() => spin2vp2.stop());
  // the Scope on a breadboard pin the P1 drives: the duty-mode example's one-clock pulses on P16, not their average
  await e(() => { document.getElementById('vp2-breadboard').click(); document.querySelector('.bb-ex').click(); const m = [...document.querySelectorAll('body > *')].pop(); [...m.querySelectorAll('button')].find(x => /Duty-mode DAC/.test(x.textContent)).click(); });
  await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.chip === 'p1' && spin2vp2.state.seconds > 0.02 && spin2vp2.state.circ && spin2vp2.state.circ.nodes.dac !== undefined, null, { timeout: 40000 });
  await e(() => { document.getElementById('vp2-scope').click(); spin2scope.set({ ch: [{ on: true, pin: 'dac' }, { on: true, pin: 16 }, { on: false }, { on: false }], tdiv: 0.00001, trig: { ch: 1, edge: 'rise', level: 1.65 }, pre: 0.5, mode: 'normal' }); });
  let du = null;
  for (let i = 0; i < 80; i++) { await pg.waitForTimeout(150); du = await e(() => { const c = spin2scope.capture; if (!c || c.trig === null || !c.ch[1]) return null; const f = a => [...a].filter(v => v === v); return { k: c.ch[1].kind, mx: Math.max(...f(c.ch[1].mx)), mn: Math.min(...f(c.ch[1].mn)), dmx: Math.max(...f(c.ch[0].mx)), dmn: Math.min(...f(c.ch[0].mn)), hi: f(c.ch[1].mx).filter(v => v > 3).length, n: c.cols }; }); if (du) break; }
  check('Virtual P1 scope: P16 of the duty-mode example (a breadboard pin the counter drives) shows its pulses - 0 V and 3.3 V, the scope triggering on them - while "dac", the RC after it, is a steady voltage in between',
    du && du.k === 'bb' && du.mn === 0 && Math.abs(du.mx - 3.3) < 0.01 && du.hi > 0 && du.dmx < 3.3 && du.dmn >= 0 && du.dmx - du.dmn < 0.5, du);
  // typing beside a fast pin: the terminal's bytes on P31 stay in the trace while P16's flood is folded into a busy stretch
  await e(() => { spin2scope.close(); if (!document.getElementById('vp2-term').classList.contains('on')) document.getElementById('vp2-term').click(); });
  await pg.focus('#vp2-serial');
  for (const k of 'UUUU') { await pg.keyboard.press(k); await pg.waitForTimeout(300); }
  await pg.waitForTimeout(500);
  const ty = await e(() => { const ev = spin2vp2.events; let prev = 1, n = 0; for (const c of ev) { const v = c.o0 >>> 31; if (v !== prev) { n++; prev = v; } } const tv = spin2vp2.traceView; return { n, events: ev.length, span: ev.length ? ev[ev.length - 1].s - ev[0].s : 0, busy: tv.busy.length, m: tv.busy.length ? tv.busy[tv.busy.length - 1].m0 : 0, row: tv.rows.some(q => q.p === 31) }; });
  check('Virtual P1 trace: "UUUU" typed while the duty-mode pin toggles millions of times a second - all 40 edges of the four bytes are on P31 (its row is there), P16\'s changes are folded into busy stretches (a few hundred changes a report instead of thousands, so the trace keeps its history)',
    ty.n === 40 && ty.row && ty.busy > 0 && (ty.m >>> 16 & 1) === 1 && !(ty.m >>> 31 & 1) && ty.events < 30000, ty);
  await e(() => { spin2vp2.stop(); });
  check('Virtual P1 stepping / breadboard: no page errors', !errs.length, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  let pass = 0, fail = 0;
  const check = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 900)); } else pass++; };
  const { chromium } = require('playwright'); const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } catch (err) { console.log(err); fail++; }
  await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
