// (v228) Kaio, on the forum, 30 Nov 2026: "1. On a RDXXX instruction the update of the destination variable in the debug
// view is delayed by one instruction. ... On a RFXXX it is working correct. 2. The same occurs with the new value function
// of live variables in the code. 3. In the memory view one can not show the LUT area, it shows only the registers of a cog."
// The Virtual P2 writes a hub read's register when the cog's NEXT instruction starts (p2sim.js pendRd); every view of the
// cog now has it as soon as the read is done (pendView). And the Memory window runs from the registers on into the LUT.
// Called from run.js; also alone: node tests/rdview-checks.js
const path = require('path');
const SRC = `CON _clkfreq = 20_000_000
PUB go()
  coginit(1, @entry, @data)
  repeat
DAT
        org
entry   rdlong  x, ptra wcz
        rdword  y, ptra
        rdbyte  z, ptra[8] wz
        wrlut   x, #5
        add     x, #1
        jmp     #entry
x       long    0
y       long    0
z       long    $55
data    long    $9234ABCD, 0, 0
`;
module.exports = async function rdViewChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.setViewportSize({ width: 1400, height: 950 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.spin2vp2 && window.editor && window.editor.buf && window.spin2project);
  const e = (f, a) => pg.evaluate(f, a);
  await e(async src => { await spin2project.openFile({ name: 'rdview.spin2' }, new TextEncoder().encode(src), { asTop: true }); }, SRC);
  const L = SRC.split('\n'), el = L.findIndex(l => /^entry/.test(l)), X = 6, Y = 7, Z = 8;
  await e(l => { for (const b of [...editor.breakpoints]) editor.toggleBreakpoint(b); editor.toggleBreakpoint(l); spin2vp2.simulate(); }, el);
  await pg.waitForFunction(() => spin2vp2.debug && spin2vp2.debug.cog, null, { timeout: 30000 }).catch(() => {});
  await e(l => editor.toggleBreakpoint(l), el);
  const stop = () => e(async ([X, Y, Z]) => { const d = spin2vp2.debug; if (!d || !d.cog) return null; const snap = await spin2vp2.values.peek(), k = snap && snap.cogs && snap.cogs[d.cog.id], h = n => (n >>> 0).toString(16).toUpperCase();
    return { cog: d.cog.id, pc: d.cog.pc, x: h(d.cog.regs[X]), y: h(d.cog.regs[Y]), z: h(d.cog.regs[Z]), c: d.cog.c, zf: d.cog.z, px: k && h(k.regs[X]), py: k && h(k.regs[Y]), pz: k && h(k.regs[Z]), pc2: k && [k.c, k.z] }; }, [X, Y, Z]);
  const stepOnce = async () => { const b = await e(() => spin2vp2.paused && spin2vp2.paused.clock); await e(() => document.getElementById('vp2-step').click()); for (let i = 0; i < 100; i++) { await pg.waitForTimeout(50); const c = await e(() => spin2vp2.paused && spin2vp2.paused.clock); if (c && c !== b) break; } await pg.waitForTimeout(150); return stop(); };
  const s0 = await stop(), s1 = await stepOnce(), s2 = await stepOnce(), s3 = await stepOnce();
  check('Virtual P2, a hub read seen at once (Kaio): stopped at "rdlong x, ptra wcz" in cog 1, x is 0; ONE Step later - stopped at the next instruction - x already holds the long ($9234ABCD) with C = 1 (its top bit) and Z = 0, in the debugger\'s stop AND in the snapshot Values and the hovers read; the next Step has y = $ABCD from RDWORD; the next has z = 0 from RDBYTE (it was $55) and Z = 1',
    s0 && s0.cog === 1 && s0.pc === 0 && s0.x === '0' && s1 && s1.pc === 1 && s1.x === '9234ABCD' && s1.px === '9234ABCD' && s1.c === 1 && s1.zf === 0 && JSON.stringify(s1.pc2) === '[1,0]' && s1.y === '0'
    && s2 && s2.pc === 2 && s2.y === 'ABCD' && s2.py === 'ABCD' && s2.z === '55' && s3 && s3.pc === 3 && s3.z === '0' && s3.pz === '0' && s3.zf === 1 && s3.pc2[1] === 1, { s0, s1, s2, s3 });
  // the Values boxes and the panel's "recently changed" at that stop; then the run itself is what it was: three more rounds
  const boxes = await e(async () => { spin2values.set(true); await new Promise(r => setTimeout(r, 700)); const m = editor.valueMarks, o = {}; if (m && m.lines) for (const [l, a] of m.lines) o[l + 1] = a.map(k => [editor.buf.lines[l].slice(k.s, k.e), k.text]); spin2values.set(false);
    const t = document.querySelector('#vp2-debug table.dbg-recent'); return { o, recent: t ? [...t.rows].slice(0, 2).map(r => [...r.cells].map(c => c.textContent)) : [] }; });
  const zl = L.findIndex(l => /rdbyte/.test(l)) + 1, zbox = ((boxes.o[zl] || []).find(x => x[0] === 'z') || [])[1];
  check('Virtual P2, a hub read seen at once: after the Step over "rdbyte z, ptra[8]" the Values box over z on that line reads 0, and the panel lists z as changed in this step (was $0000_0055)',
    /^(0|\$0+)$/.test(zbox || '') && boxes.recent[0] && /^z/.test(boxes.recent[0][0]) && boxes.recent[0][1] === '$00000000' && boxes.recent[0][2] === 'was $00000055' && boxes.recent[0][3] === 'this step', { zbox, recent: boxes.recent, line: boxes.o[zl] });
  // ── the Memory window: the registers and the LUT are one run of addresses ──
  await stepOnce();                                             // (wrlut x, #5 is done: LUT $205 = $9234ABCD)
  await e(() => document.getElementById('vp2-mem').click()); await pg.waitForFunction(() => document.querySelector('table.sy-mem'), null, { timeout: 5000 }).catch(() => {});
  const mv = () => e(() => { const w = document.querySelector('.sy-mem').closest('.sy-win'), t = w.querySelector('table.sy-mem'); return { space: w.querySelector('.sy-mspace').value, at: w.querySelector('.sy-maddr').value, first: t.rows[1].cells[0].textContent, cap: w.querySelector('.xs-cap').textContent, row0: [...t.rows[1].cells].slice(1).map(c => c.textContent), r1: t.rows[1].textContent }; });
  const setCog = () => e(() => { const w = document.querySelector('.sy-mem').closest('.sy-win'), i = w.querySelector('.xs-cog'); i.value = '1'; i.dispatchEvent(new Event('input', { bubbles: true })); });
  const click = s => e(s => document.querySelector('.sy-mem').closest('.sy-win').querySelector(s).click(), s);
  const type = v => e(v => { const i = document.querySelector('.sy-mem').closest('.sy-win').querySelector('.sy-maddr'); i.value = v; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }, v);
  await setCog(); await pg.waitForTimeout(500); const v0 = await mv();
  await click('.sy-mnext'); await pg.waitForTimeout(300); const v1 = await mv();
  await click('.sy-mnext'); await pg.waitForTimeout(300); const v2 = await mv();
  await click('.sy-mnext'); await pg.waitForTimeout(300); const v3 = await mv();
  await click('.sy-mnext'); await pg.waitForTimeout(500); const v4 = await mv();
  await click('.sy-mprev'); await pg.waitForTimeout(300); const v5 = await mv();
  await type('$200'); await pg.waitForTimeout(500); const v6 = await mv();
  await type('$3F0'); await pg.waitForTimeout(300); const v7 = await mv();
  await type('$006'); await pg.waitForTimeout(300); const v8 = await mv();
  await type('$1F8'); await pg.waitForTimeout(300); const v9 = await mv();
  check('Virtual P2, the Memory window (Kaio: "one can not show the LUT area"): from cog 1\'s registers at $000 the ▶ button goes $080, $100, $180 and then ON INTO THE LUT - the list reads LUT, the box and the rows say $200, and LUT $205 holds the $9234ABCD that WRLUT put there; ◀ goes back to the registers at $180; $200 typed in the box is the LUT again, $3F0 its last page ($380), and with LUT chosen $006 and $1F8 typed are that LUT\'s own RDLUT / WRLUT addresses ($206, $380)',
    v0.space === 'cog' && v0.at === '$000' && v0.row0[6] === '9234ABCD' && v1.at === '$080' && v2.at === '$100' && v3.at === '$180' && v3.space === 'cog' && v4.space === 'lut' && v4.at === '$200' && v4.first === '$200' && v4.row0[5] === '9234ABCD' && /LUT RAM/.test(v4.cap) && /\$200 \.\. \$27F/.test(v4.cap)
    && v5.space === 'cog' && v5.at === '$180' && v6.space === 'lut' && v6.at === '$200' && v7.space === 'lut' && v7.at === '$380' && v8.space === 'lut' && v8.at === '$206' && v9.space === 'lut' && v9.at === '$380', { v0, v1, v2, v3, v4, v5, v6, v7, v8, v9 });
  await e(() => { const w = document.querySelector('.sy-mem'); if (w) w.closest('.sy-win').querySelector('.x').click(); spin2vp2.stop(); }); await pg.waitForTimeout(200);
  // (v228-pre4; Kaio, the forum #384: "I cannot select it as the drop-down does not show it ... on Firefox and Safari") A press
  // on the list in the window's title bar was taken for the start of a drag and its default prevented: Chrome opens the
  // list all the same, Firefox and Safari do not. A press on the list, the address box or an arrow is now left alone;
  // one on the bare title bar still is the drag's.
  const dd = await e(() => { const w = document.querySelector('.sy-mem').closest('.sy-win'), out = {};
    for (const [k, sel] of [['list', '.sy-mspace'], ['box', '.sy-maddr'], ['title', '.vp2-analog-head']]) { const t = w.querySelector(sel), ev = new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: 5, clientY: 5 }); t.dispatchEvent(ev); out[k] = ev.defaultPrevented; document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })); window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })); }
    out.options = [...w.querySelectorAll('.sy-mspace option')].map(o => o.textContent).join(','); return out; });
  check('the Memory window\'s list (Kaio: it would not open in Firefox and Safari): a press on the registers / LUT / hub list in the title bar, or on the address box, is not taken for a drag of the window - its default is left to the browser, which opens the list; a press on the title bar itself still starts the drag',
    dd && dd.list === false && dd.box === false && dd.title === true && dd.options === 'registers,LUT,hub', dd);
  check('a hub read seen at once: no page errors', errs.length === 0, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1400, height: 950 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 3000))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
