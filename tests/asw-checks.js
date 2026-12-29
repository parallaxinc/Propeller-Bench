// The breadboard's analog switch (v169): asw A B CTL [r] [low] - A and B joined through r (50 ohms) while CTL is above
// 1.65 V. On the Virtual P2 and the Virtual P1: a pin as the control (a divider switched in and out), and a control
// that is an analog voltage (an RC ramp closing the switch as it passes 1.65 V).
// Called from run.js; also alone: node tests/asw-checks.js
const path = require('path');
const BB = `{ breadboard
  asw  3V3 out P0 50           ' 3.3 V onto "out" through 50 ohms while P0 is high
  r    out GND 10k
  asw  3V3 inv P0 100 low      ' and this one while P0 is low
  r    inv GND 10k
  r    P1 ramp 10k             ' P1 charges 100 nF through 10k: "ramp" passes 1.65 V after 0.69 ms
  c    ramp GND 100n
  asw  3V3 late ramp           ' closed by that voltage
  r    late GND 1k
}
`;
const P2SRC = BB + `CON _clkfreq = 20_000_000
PUB go()
  pinl(0)
  pinl(1)
  waitms(5)
  pinh(0)
  pinh(1)
  repeat
`;
const P1SRC = `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
PUB go
  dira[0..1]~~
  waitcnt(clkfreq / 200 + cnt)
  outa[0..1]~~
  repeat
` + BB;
module.exports = async function aswChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2 && window.spin2project);
  const e = (fn, arg) => pg.evaluate(fn, arg);
  const pr = await e(() => { const S = Breadboard.sim(); const a = S.parseBreadboard('asw A B P4\nSW9: aswitch 3V3 x ctl 120 low\nasw A B'); return { parts: a.parts.map(p => [p.id, p.kind, p.nets.join(' '), p.r, !!p.inv]), errors: a.errors }; });
  check('analog switch: the block\'s line - asw A B CTL [ohms] [low]: two ends and the control, 50 ohms unless given, "low" for one closed while the control is low; a line without its control is an error',
    JSON.stringify(pr.parts) === JSON.stringify([['ASW1', 'asw', 'A B P4', 50, false], ['SW9', 'asw', '3V3 x ctl', 120, true]]) && pr.errors.length === 1 && /control/.test(pr.errors[0].msg), pr);
  for (const [chip, name, src] of [['P2', 'asw.spin2', P2SRC], ['P1', 'asw.spin', P1SRC]]) {
    await e(([name, src]) => { const db = document.getElementById('bp-debug'); if (db.checked) db.click(); spin2project.openFile({ name }, new TextEncoder().encode(src), { asTop: true }); }, [name, src]);
    await e(() => spin2vp2.simulate());
    const want = chip === 'P1' ? 'p1' : undefined;
    await pg.waitForFunction(w => spin2vp2.state && (w ? spin2vp2.state.chip === w : spin2vp2.state.chip !== 'p1') && spin2vp2.state.circ && spin2vp2.state.seconds > 0.0005, want, { timeout: 40000 });
    const snap = () => e(() => { const c = spin2vp2.state.circ, n = c.nodes, P = id => c.parts.find(p => p.id === id); return { t: spin2vp2.state.seconds, out: n.out, inv: n.inv, ramp: n.ramp, late: n.late, a1: P('ASW1').closed, a2: P('ASW2').closed, a3: P('ASW3').closed, i1: P('ASW1').i }; });
    let a = null; for (let i = 0; i < 200; i++) { a = await snap(); if (a.t > 0.001) break; await pg.waitForTimeout(20); }
    const early = a.t < 0.0045 ? a : null;
    await pg.waitForFunction(() => spin2vp2.state.seconds > 0.012, null, { timeout: 60000 });
    const b = await snap();
    if (early) check(`analog switch (Virtual ${chip}): P0 low - the switch is open ("out" at 0 V), the "low" one is closed ("inv" = 3.3 V x 10k / 10.1k = 3.267 V)`,
      !early.a1 && Math.abs(early.out) < 0.001 && early.a2 && Math.abs(early.inv - 3.3 * 10000 / 10100) < 0.003 && !early.a3 && Math.abs(early.late) < 0.001, early);
    check(`analog switch (Virtual ${chip}): P0 high - it closes: "out" = 3.3 V x 10k / 10.05k = 3.284 V with 0.328 mA through it, the "low" one opens; the one whose control is the RC's voltage has closed since that passed 1.65 V ("late" = 3.143 V)`,
      b.a1 && Math.abs(b.out - 3.3 * 10000 / 10050) < 0.003 && Math.abs(Math.abs(b.i1) - 3.3 / 10050) < 3e-6 && !b.a2 && Math.abs(b.inv) < 0.001 && b.ramp > 1.7 && b.a3 && Math.abs(b.late - 3.3 * 1000 / 1050) < 0.003, b);
    if (chip === 'P1') {
      // when it closed: the Scope on "late", triggered on its rise - 0.69 x 10k x 100n after P1 went high (the scope's own measure: "ramp" at the trigger)
      await e(() => document.getElementById('vp2-breadboard').click()); await pg.waitForTimeout(500);
      const drawn = await e(() => !!document.querySelector('.bb-view canvas') && spin2breadboard.isOpen);
      check('analog switch: the Breadboard window draws it (no page error)', drawn !== false && !errs.length, { drawn, errs });
    }
    await e(() => spin2vp2.stop());
  }
  const add = await e(() => { spin2project.openFile({ name: 'empty.spin2' }, new TextEncoder().encode('PUB go()\n  repeat\n'), { asTop: true }); document.getElementById('vp2-breadboard').click(); document.querySelector('.bb-add').click(); const m = [...document.querySelectorAll('body > *')].pop(); const its = [...m.querySelectorAll('*')].filter(x => /^Analog switch/.test(x.textContent) && !x.children.length), it = its[0]; if (it) it.click(); return { found: !!it, both: its.length === 2 && /high/.test(its[0].textContent) && /low/.test(its[1].textContent), text: spin2project.textOf('empty.spin2') }; });
  check('analog switch: "Add part" has it twice - closed while its control is high / is low - and writes its line into the block with the word (asw P0 P1 P2 50 high) and a note naming the other', add.found && add.both && /asw\s+P0 P1 P2 50 high\s+'.*high \| low/.test(add.text), add);
  // ── editing from the window (v171): select, properties, delete - all by rewriting the part's line in the block ──
  await pg.waitForTimeout(400);
  const hit = (kind, id) => e(([kind, id]) => { const h = spin2breadboard.hits.find(h => h.kind === kind && (!id || h.id === id)); return h && { x: h.cx, y: h.cy, tip: h.tip, top: h.y }; }, [kind, id]);
  const text = () => e(() => spin2project.textOf('empty.spin2'));
  const h = await hit('asw');
  const note = await e(() => document.querySelector('.bb-note').textContent);
  // properties: the sense and the resistance
  await pg.mouse.click(h.x, h.y, { button: 'right' }); await pg.waitForTimeout(300);
  const form = await e(() => { const f = document.querySelector('.bb-props'); return f && { head: f.querySelector('.bb-props-head').textContent, labels: [...f.querySelectorAll('label span')].map(x => x.textContent), vals: [...f.querySelectorAll('[data-k]')].map(x => x.value) }; });
  await e(() => { const f = document.querySelector('.bb-props'); f.querySelector('[data-k="flag"]').value = 'low'; f.querySelector('[data-k="v0"]').value = '120'; f.querySelector('.ok').click(); });
  await pg.waitForTimeout(400);
  const t1 = await text(), tip1 = (await hit('asw')).tip;
  check('breadboard editing: the window says its parts are the source\'s block; a right-click on a part opens its properties (the analog switch: name, two ends, control, on resistance, closes while high / low) and Apply rewrites its line - "asw P0 P1 P2 120 low", its note kept',
    /\{ breadboard \}/.test(note) && /right-click/.test(note) && form && /Analog switch ASW1/.test(form.head) && form.labels.join() === 'Name,One end,Other end,Control,On resistance,Closes while its control is' && form.vals.join() === 'ASW1,P0,P1,P2,50,high'
    && /asw\s+P0 P1 P2 120 low\s+'/.test(t1) && /below 1\.65 V/.test(tip1) && /Right-click/.test(tip1), { note, form, t1, tip1 });
  // a value the parser cannot read is refused in the panel, the source untouched
  await pg.mouse.click(h.x, h.y, { button: 'right' }); await pg.waitForTimeout(300);
  await e(() => { const f = document.querySelector('.bb-props'); f.querySelector('[data-k="net2"]').value = '#bad'; f.querySelector('.ok').click(); });
  await pg.waitForTimeout(300);
  const bad = await e(() => { const f = document.querySelector('.bb-props'); return f && f.querySelector('.bb-props-err').textContent; }), t1b = await text();
  await e(() => { const f = document.querySelector('.bb-props'); f.querySelector('[data-k="net2"]').value = 'ctl'; f.querySelector('[data-k="name"]').value = 'GATE'; f.querySelector('.ok').click(); });
  await pg.waitForTimeout(400);
  const t2 = await text();
  check('breadboard editing: a node the parser refuses (#bad) is reported in the panel and nothing is written; a node name and a new name are ("GATE: asw P0 P1 ctl 120 low")', bad && /#bad/.test(bad) && t1b === t1 && /GATE:\s+asw\s+P0 P1 ctl 120 low/.test(t2), { bad, t2 });
  // add a resistor, change its value, then select it and press Delete
  await e(() => { document.querySelector('.bb-add').click(); const m = [...document.querySelectorAll('body > *')].pop(); [...m.querySelectorAll('button')].find(x => x.textContent === 'Resistor').click(); });
  await pg.waitForTimeout(400);
  const r = await hit('part', 'R1');
  await pg.mouse.click(r.x, r.y, { button: 'right' }); await pg.waitForTimeout(300);
  await e(() => { const f = document.querySelector('.bb-props'); f.querySelector('[data-k="v0"]').value = '4k7'; f.querySelector('[data-k="v0"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
  await pg.waitForTimeout(400);
  const t3 = await text();
  await pg.mouse.click(r.x, r.y); await pg.waitForTimeout(200);
  const sel = await e(() => !document.querySelector('.bb-del').disabled);
  await pg.keyboard.press('Delete'); await pg.waitForTimeout(400);
  const t4 = await text(), gone = await e(() => ({ del: document.querySelector('.bb-del').disabled, parts: spin2breadboard.hits.filter(h => h.kind === 'part').map(h => h.id) }));
  check('breadboard editing: a resistor added, its value set to 4k7 in its properties (Enter applies); a click selects it (the Delete button comes alive) and the Delete key takes its line out of the block - the switch stays',
    /r\s+P2 GND 4k7/.test(t3) && sel && !/\br\s+P2 GND/.test(t4) && /GATE:\s+asw/.test(t4) && gone.del && gone.parts.join() === 'GATE', { t3, t4, sel, gone });
  // undo in the editor brings it back, and the window follows
  await e(() => { editor.focus(); editor.undo(); }); await pg.waitForTimeout(600);
  const back = await e(() => spin2breadboard.hits.filter(h => h.kind === 'part').map(h => h.id));
  check('breadboard editing: Undo in the editor brings the resistor back and the window shows it again', back.join() === 'GATE,R1', back);
  // an example opened again over an edited tab of its name is the example again (v174: it kept the edits - parts deleted there stayed gone)
  const pickEx = () => e(() => { document.querySelector('.bb-ex').click(); const m = [...document.querySelectorAll('body > *')].pop(); m.querySelector('button').click(); });
  const ids = () => e(() => spin2breadboard.hits.filter(h => h.kind === 'part').map(h => h.id).join());
  await pickEx(); await pg.waitForTimeout(700);
  const ex0 = await ids();
  for (let i = 0; i < 6 && (await ids()); i++) { const hh = await hit('part'); await pg.mouse.click(hh.x, hh.y); await pg.keyboard.press('Delete'); await pg.waitForTimeout(300); }
  const ex1 = await ids();
  await pickEx(); await pg.waitForTimeout(700);
  const ex2 = await ids();
  check('breadboard examples: an example\'s parts deleted in the window, then the example chosen again - its parts are back (the tab had unsaved edits: it is replaced, undoably)', ex0.length > 0 && ex1 === '' && ex2 === ex0, { ex0, ex1, ex2 });
  await e(() => spin2vp2.stop());
  check('analog switch: no page errors', !errs.length, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  let pass = 0, fail = 0;
  const check = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 900)); } else pass++; };
  const { chromium } = require('playwright'); const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } catch (err) { console.log(err); fail++; }
  await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
