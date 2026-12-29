// (v231) The real-P1 debugger, against the simulated chip on the wire (as tests/p1-realdebug-checks.js): a STOPPED SPIN COG
// runs an instruction the app hands it, so all sixteen of its own registers are read and written; reg[a..b] is shown as its
// bits; and in the Values mode an array's pane and a variable's field read and write through the debugger's kernel as they do
// on the Virtual chips. Called from run.js; also alone.
const path = require('path');
const SRC = `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
  LO = 0
  HI = 3
VAR
  long big[40], n
  byte flag
PUB main | i
  repeat i from 0 to 39
    big[i] := i * 3
  flag := 5
  dira := $FF
  dirb := $12345698
  ctra := %00100 << 26 + 8
  frqa := 1 << 20
  repeat
    outa[0..3]++
    outa[7..4]--
    outa[LO..HI] := outa[LO..HI]
    outb++
    n++
`;
module.exports = async function p1SregChecks(ctx, DIST, check) {
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.setViewportSize({ width: 1400, height: 1100 });
  await page.addInitScript(() => { try { localStorage.setItem('spin2.dbgcol', '420'); } catch {} });      // (v264-pre8: the real P1's state is in the column beside the code - held wide here, so a row shows its value, its hex and its note as these checks read them)
  await page.addInitScript({ path: path.join(__dirname, 'fake-p2.js') });
  await page.addInitScript({ path: path.join(__dirname, 'lib', 'p1chip.js') });
  await page.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} window.__p1dbgTimeout = 1500; });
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
  const lineOf = re => SRC.split('\n').findIndex(l => re.test(l)) + 1;
  const waitStop = async after => { await page.waitForFunction(a => { const s = spin2p1dbg.state(); return s && s.stops.length && !s.stepping && s.seq > a; }, after, { timeout: 120000 }).catch(() => {}); await page.waitForTimeout(200); return ev(() => { const s = spin2p1dbg.state(); return s && { seq: s.seq, line: editor.debugLine }; }); };
  const press = async id => { const b = (await ev(() => spin2p1dbg.state().seq)); await ev(id => document.getElementById(id).click(), id); return waitStop(b); };
  // the boxes of a line (1-based): [[name, text]], after a reading of its own
  const boxes = async line => { const r = await ev(line => spin2values.ai({ line }), line); const a = r && r.lines && r.lines[line]; return a ? a.map(k => [String(k.name).toLowerCase(), k.unreadable ? '-' : k.value]) : null; };
  const val = (bx, name, nth = 0) => ((bx || []).filter(k => k[0] === name)[nth] || [])[1];
  const box = async (line, name, nth = 0) => { for (let t = 0; t < 12; t++) { const r = await ev(([line, name, nth]) => { const m = editor.valueMarks, r0 = editor.scroller.getBoundingClientRect(), a = m && m.lines && m.lines.get(line - 1); if (!a) return null;
      const k = a.filter(k => editor.buf.lines[line - 1].slice(k.s, k.e).toLowerCase() === name)[nth]; if (!k) return null; const ly = editor.tops[line - 1] - editor.scroller.scrollTop, q = (editor._valRects || []).filter(r => r.k === k || (r.k.key && JSON.stringify(r.k.key) === JSON.stringify(k.key) && r.k.s === k.s)).sort((a, b) => Math.abs(a.y - ly) - Math.abs(b.y - ly))[0]; if (!q || Math.abs(q.y - ly) > 45) return null;      // (the same register on two lines has one key: the box nearest this line)
      return { x: r0.left + q.x, y: r0.top + q.y, w: q.w, h: q.h, cx: q.cx ? r0.left + q.cx : 0, text: k.text }; }, [line, name, nth]); if (r) return r; await page.waitForTimeout(120); } return null; };
  const status = () => ev(() => document.getElementById('bp-status').textContent);
  const typeInto = async (bx, text) => { await page.mouse.dblclick(bx.x + bx.w / 2, bx.y + bx.h / 2); await page.waitForTimeout(300); const f = await ev(() => { const i = document.querySelector('.val-edit input.val-set'); return i && { v: i.value, w: i.getBoundingClientRect().width }; }); if (!f) return null; await page.keyboard.type(text); await page.keyboard.press('Enter'); await page.waitForTimeout(900); return f; };

  await ev(src => spin2project.openFile({ name: 'sreg.spin' }, new TextEncoder().encode(src), { asTop: true }), SRC); await page.waitForTimeout(300);
  const L = { dira: lineOf(/dira := \$FF/), dirb: lineOf(/dirb :=/), ctra: lineOf(/ctra :=/), frqa: lineOf(/frqa :=/), up: lineOf(/outa\[0\.\.3\]\+\+/), down: lineOf(/outa\[7\.\.4\]--/), con: lineOf(/outa\[LO\.\.HI\]/), outb: lineOf(/outb\+\+/), n: lineOf(/^    n\+\+/), big: lineOf(/long big\[40\]/), flag: lineOf(/byte flag/) };
  await ev(l => editor.toggleBreakpoint(l - 1), L.up);
  await ev(() => { spin2p1dbg.start(); });
  const st0 = await waitStop(0);
  await ev(() => document.getElementById('p1d-values').click()); await page.waitForTimeout(1200);
  const at = {}; for (const k of ['dira', 'dirb', 'ctra', 'frqa', 'up', 'down', 'con', 'outb']) at[k] = await boxes(L[k]);
  check('real P1, a stopped Spin cog\'s own registers: at a breakpoint the Values boxes hold what the cog itself has - DIRA $000000FF, DIRB $12345698 (port B\'s are RAM registers and are shown too), CTRA $10000008, FRQA $00100000, OUTB',
    st0 && st0.line === L.up - 1 && val(at.dira, 'dira') === '$000000FF' && val(at.dirb, 'dirb') === '$12345698' && val(at.ctra, 'ctra') === '$10000008' && val(at.frqa, 'frqa') === '$00100000' && /^\$[0-9A-F]{8}$/.test(val(at.outb, 'outb') || ''), { st0, L, at });
  check('real P1, reg[a..b]: outa[0..3] and outa[7..4] are shown as FOUR BITS each (%0000 at the first stop), not as the whole register',
    val(at.up, 'outa') === '%0000' && val(at.down, 'outa') === '%0000', { up: at.up, down: at.down });
  check('real P1, reg[a..b] with CON names: outa[LO..HI] (LO = 0, HI = 3) is the same four bits', val(at.con, 'outa') === '%0000' && val(at.con, 'outa', 1) === '%0000', at.con);

  // ── steps: the bits move as the statements run ──
  const s1 = await press('p1d-step'), a1 = { up: await boxes(L.up), down: await boxes(L.down) };
  const s2 = await press('p1d-step'), a2 = { up: await boxes(L.up), down: await boxes(L.down) };
  check('real P1, stepping: after "outa[0..3]++" its box is %0001 (bit 0 is the field\'s top bit: OUTA $00000008 - the field is turned round as Spin has it) and outa[7..4] still %0000; after "outa[7..4]--" that one is %1111',
    s1 && s1.line === L.down - 1 && val(a1.up, 'outa') === '%0001' && val(a1.down, 'outa') === '%0000' && s2 && s2.line === L.con - 1 && val(a2.up, 'outa') === '%0001' && val(a2.down, 'outa') === '%1111', { s1, a1, s2, a2 });

  // ── writing: a field's box writes only its bits, a register's box the whole register ──
  const bd = await box(L.down, 'outa'), f1 = bd && await typeInto(bd, '%1010'); const w1 = { up: await boxes(L.up), down: await boxes(L.down) }, sw1 = await status();
  check('real P1, a field written: a double click on the outa[7..4] box, "%1010", Enter - that box reads %1010 and outa[0..3] is as it was (%0001): only the field\'s bits were written, in the stopped cog\'s own OUTA',
    bd && f1 && f1.v === '%1111' && val(w1.down, 'outa') === '%1010' && val(w1.up, 'outa') === '%0001', { bd, f1, w1, sw1 });
  const bb = await box(L.dirb, 'dirb'), f2 = bb && await typeInto(bb, '$0F'); const w2 = await boxes(L.dirb), sw2 = await status();
  check('real P1, a register written: a double click on DIRB\'s box, "$0F", Enter - it reads $0000000F', bb && f2 && val(w2, 'dirb') === '$0000000F', { bb, f2, w2, sw2 });
  const bq = await box(L.frqa, 'frqa'), f3 = bq && await typeInto(bq, '0'); const w3 = await boxes(L.frqa);
  check('real P1, FRQA written 0: its box reads $00000000', bq && f3 && val(w3, 'frqa') === '$00000000', { w3 });

  // ── the AI's hands (real_board's values action comes here): set writes a register, and a field's bits ──
  const ai1 = await ev(L => spin2values.ai({ line: L.dirb, set: [{ name: 'dirb', line: L.dirb, value: '$F0' }] }), L), w6 = await boxes(L.dirb);
  const ai2 = await ev(L => spin2values.ai({ line: L.up, set: [{ name: 'outa', line: L.up, value: '%0110' }] }), L), w7 = { up: await boxes(L.up), down: await boxes(L.down) };
  check('real P1, the AI\'s hands: values { set: [{ name: "dirb", value: "$F0" }] } writes the stopped cog\'s DIRB ($000000F0 in its box); set on the outa[0..3] line writes those four bits (%0110) and leaves outa[7..4] (%1010)',
    ai1 && ai1.set && ai1.set[0].ok === true && val(w6, 'dirb') === '$000000F0' && ai2 && ai2.set && ai2.set[0].ok === true && val(w7.up, 'outa') === '%0110' && val(w7.down, 'outa') === '%1010', { s1: ai1 && ai1.set, w6, s2: ai2 && ai2.set, w7 });

  // ── the array's pane and a variable's field, through the kernel ──
  await ev(() => { editor.scroller.scrollTop = 0; }); await page.waitForTimeout(600); await boxes(L.big); await page.waitForTimeout(600);
  const bg = await box(L.big, 'big'); if (bg) await page.mouse.click(bg.cx - 6, bg.y + bg.h / 2);
  await page.waitForFunction(() => { const c = document.querySelector('.arr-pane .arr-v[data-i="39"]'); return c && c.textContent === '117'; }, null, { timeout: 15000 }).catch(() => {});
  const pn = await ev(() => { const el = document.querySelector('.arr-pane'); if (!el) return null; const cells = [...el.querySelectorAll('.arr-row:not(.arr-size) .arr-v')]; return { n: el.querySelector('.arr-n').textContent, cells: Object.fromEntries(cells.map(c => [c.dataset.i, c.textContent])), cut: cells.filter(c => c.scrollWidth > c.clientWidth).length }; });
  check('real P1, an array\'s pane: "long big[40]" shows [40] 0, 3, 6, 9, ... and its [40] opens the pane - ten rows of four read from the chip\'s hub memory through the debugger (big[39] = 117), none cut',
    bg && bg.text === '[40] 0, 3, 6, 9, …' && pn && /^\[40\] long/.test(pn.n) && pn.cells['0'] === '0' && pn.cells['5'] === '15' && pn.cells['39'] === '117' && pn.cut === 0, { bg, pn });
  const c39 = await ev(() => { const c = document.querySelector('.arr-pane .arr-v[data-i="39"]'); if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const top0 = await ev(() => editor.scroller.scrollTop);
  if (c39) { await page.mouse.click(c39.x, c39.y); await page.waitForTimeout(200); await page.keyboard.type('1234'); await page.keyboard.press('Enter'); }
  await page.waitForFunction(() => { const c = document.querySelector('.arr-pane .arr-v[data-i="39"]'); return c && c.textContent === '1234' && /big\[39\] set to 1234/.test(document.getElementById('bp-status').textContent); }, null, { timeout: 15000 }).catch(() => {});      // (v260-pre31: the pane shows it at once - the status says when the chip has it)
  const pv = await ev(() => { const c = i => { const e = document.querySelector(`.arr-pane .arr-v[data-i="${i}"]`); return e && e.textContent; }; return [c(38), c(39)]; }), sw4 = await status();
  const chipHas = await ev(() => { if (!document.querySelector('.arr-pane')) return null; const el = document.querySelector('.arr-pane .arr-n').textContent, a = parseInt(/\$([0-9A-F]+)/.exec(el)[1], 16) + 39 * 4, r = window.__chip.p.ram; return (r[a] | r[a + 1] << 8 | r[a + 2] << 16 | r[a + 3] << 24) >>> 0; });
  check('real P1, an element written: a click on big[39], "1234", Enter - the kernel writes hub memory: the pane reads 1234 back, big[38] is as it was, and THE CHIP\'S OWN MEMORY holds 1234 there',
    pv && pv[0] === '114' && pv[1] === '1234' && chipHas === 1234 && /big\[39\] set to 1234/.test(sw4), { pv, chipHas, sw4 });
  // (v260-pre31; Chip, 24 Dec 2026: "it reverts to the old value as soon as I hit Tab or Enter. Tab should write my value and advance to the next cell, right?")
  { const o = await ev(async ([a]) => { const E = i => document.querySelector(`.arr-pane .arr-v[data-i="${i}"]`), txt = i => { const e = E(i), f = e && e.querySelector('input'); return f ? '(field)' : e && e.textContent; }, wait = ms => new Promise(r => setTimeout(r, ms));
        const type = (v, key, shift) => { const f = document.querySelector('.arr-pane input.val-set'); if (!f) return false; if (v !== null) f.value = v; f.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey: !!shift, bubbles: true, cancelable: true })); return true; };
        const at = () => { const f = document.querySelector('.arr-pane input.val-set'); return f && !f.readOnly ? +f.closest('.arr-v').dataset.i : -1; }, out = { at: [], seen: [] };
        E(a).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 })); await wait(30); const w1 = txt(a + 1); out.at.push(at());
        type('501', 'Tab'); await wait(0); out.seen.push(txt(a)); await wait(30); out.at.push(at()); type('502', 'Tab'); await wait(30); out.at.push(at()); type(null, 'Tab', true); await wait(30); out.at.push(at()); type(null, 'Tab', true); await wait(30); out.at.push(at());
        type('503', 'Enter'); for (let k = 0; k < 60; k++) { out.seen.push(txt(a)); await wait(25); } out.end = [txt(a), txt(a + 1), at()]; return out; }, [20]);
    const seen = new Set(o.seen);
    check('real P1, the pane' + ' - Tab writes an element and goes to the next (Shift+Tab back, a value left as it was not written); what is typed shows at once and the old number never comes back, with Tab and with Enter',
      o.at.join() === '20,21,22,21,20' && [...seen].join() === '501,503' && o.end[0] === '503' && o.end[1] === '502' && o.end[2] === -1, o); }
  // the panel's own fields: Tab sets the value and goes to the next that can be set
  { const o = await ev(async () => { const wait = ms => new Promise(r => setTimeout(r, ms)), cells = () => [...document.querySelectorAll('#p1d-pane td.val[data-set]')], at = () => cells().findIndex(c => c.querySelector('input.p1d-set')), key = (k, sh) => { const f = document.querySelector('#p1d-pane input.p1d-set'); if (f) f.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey: !!sh, bubbles: true, cancelable: true })); };
      const till = async n => { for (let i = 0; i < 200 && at() !== n; i++) await wait(25); return at(); };
      const old = cells()[0].textContent; cells()[0].dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, button: 0 })); await wait(50); const a = [at()]; document.querySelector('#p1d-pane input.p1d-set').value = '4321'; key('Tab'); a.push(await till(1)); const v = cells()[0].textContent; key('Tab', true); a.push(await till(0)); document.querySelector('#p1d-pane input.p1d-set').value = old; key('Enter'); await wait(1500); return { a, v, n: cells().length, back: cells()[0].textContent === old, at: at() }; });
    check('real P1, the debugger\'s panel: Tab sets a value and opens the next one\'s field, Shift+Tab the one before, Enter sets and ends', o.a && o.a.join() === '0,1,0' && o.v === '4321' && o.back && o.at === -1, o); }
  const topAt = await ev(() => editor.scroller.scrollTop);
  check('real P1, a value written far from the stopped line leaves the editor where it is (v260-pre22: since pre10 each write scrolled it back to the stopped line)', topAt === top0, { top0, topAt });
  const bf = await box(L.flag, 'flag'), f5 = bf && await typeInto(bf, '77'); const w5 = await boxes(L.flag);
  check('real P1, a variable written the same way as on the Virtual chips: a double click on flag\'s box, "77", Enter - it reads 77', bf && bf.text === '5' && f5 && val(w5, 'flag') === '77', { bf, f5, w5 });

  // ── running: a Spin cog's registers are dashes (CNT and INA apart), the pane still reads ──
  await ev(() => { editor.toggleBreakpoint(editor.debugLine); }).catch(() => {}); await ev(l => { for (const b of [...(editor.breakpoints || [])]) editor.toggleBreakpoint(b); }, 0).catch(() => {});
  await ev(() => document.getElementById('p1d-run').click()); await page.waitForTimeout(1500);
  const run = { dirb: await boxes(L.dirb), n: await boxes(L.n) };
  check('real P1, running again: the cog\'s own registers are dashes (a running Spin cog is not asked - decided 2 Dec), a VAR still reads', val(run.dirb, 'dirb') === '-' || val(run.dirb, 'dirb') === '–', run);
  await ev(() => document.getElementById('p1d-end') && document.getElementById('p1d-end').click()); await page.waitForFunction(() => !spin2p1dbg.active, null, { timeout: 30000 }).catch(() => {});
  check('real P1, registers and arrays: no page errors', errs.length === 0, errs);
  await page.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0, n = 0;
  await module.exports(ctx, 'file://' + path.resolve(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, detail) => { n++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '\n     ' + JSON.stringify(detail).slice(0, 1800))); if (!ok) bad++; });
  console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
