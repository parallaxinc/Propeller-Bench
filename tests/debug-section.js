// The Virtual P2's DEBUG section (v142): a cog stopped inside the DEBUG interrupt shows why it entered, IRET0 / IJMP0,
// the SKIP / REP state held aside, its next break condition, the three GETBRK readings, its own $000-$00F, the ROM's
// save buffer (the program's $000-$00F) and the ISR image.
//   module: await require('./debug-section.js')(ctx, DIST, check)        alone: node tests/debug-section.js
const path = require('path');
module.exports = async function debugSection(ctx, DIST, check) {
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} });
  await page.goto(DIST); await page.waitForFunction(() => window.editor && window.spin2vp2);
  const ev = (fn, arg) => page.evaluate(fn, arg);
  await ev(() => { editor.setText('CON _clkfreq = 200_000_000\n\nDAT org\n        mov 1, ##$1234_5678\nloop    debug(udec(1))\n        jmp #loop\n'); const d = document.getElementById('bp-debug'); if (!d.checked) d.click(); });
  await ev(() => spin2vp2.simulate());
  await page.waitForFunction(() => spin2vp2.state && spin2vp2.state.running, null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1500);
  // pause until cog 0 is inside the interrupt (a debug() is most of the loop's time)
  let inIsr = false;
  for (let k = 0; k < 40 && !inIsr; k++) {
    await ev(() => document.getElementById('vp2-run').click()); await page.waitForTimeout(300);
    inIsr = await ev(() => !!(spin2vp2.paused && spin2vp2.paused.cog.dbg && spin2vp2.paused.cog.dbg.inDebug));
    if (!inIsr) { await ev(() => document.getElementById('vp2-run').click()); await page.waitForTimeout(100 + k * 23); }
  }
  const d = await ev(() => { const p = spin2vp2.paused, g = p && p.cog.dbg, el = document.querySelector('#vp2-debug details.dbg-debug');
    return g && { why: g.why, iret0: g.iret0, ijmp0: g.ijmp0, brkCode: g.brkCode, next: g.brkCond, prog1: p.cog.regs[1] >>> 0, save1: g.save[1], wczCode: g.getbrk.wcz[0] >>> 24,
      wz: g.getbrk.wz[0], held: g.held.skip, open: !!(el && el.open), text: el ? el.textContent : '' }; });
  check('debug section: a cog paused inside the DEBUG interrupt says so, entered by a BRK instruction (code 1: debug())', inIsr && d && d.why === 'brk' && d.brkCode === 1 && d.open && /in the DEBUG interrupt/.test(d.text), d && { ...d, text: d.text.slice(0, 80) });
  check('debug section: IRET0 points back into the program, IJMP0 is $1F8', d && (d.iret0 & 0xFFFFF) < 0x200 && d.ijmp0 === 0x1F8 && /IRET0 \$1FF/.test(d.text) && /IJMP0 \$1FE/.test(d.text), d && [d.iret0, d.ijmp0]);
  check('debug section: the ROM save buffer holds the program\'s $001 ($1234_5678) while its registers show the same', d && d.save1 === 0x12345678 && d.prog1 === 0x12345678, d && [d.save1, d.prog1]);
  check('debug section: GETBRK WCZ inside the interrupt carries the BRK code in bits 31..24; WC and WZ rows are there', d && d.wczCode === 1 && /GETBRK WC\b/.test(d.text) && /GETBRK WZ/.test(d.text), d && d.wczCode);
  check('debug section: the next break condition is decoded, the ones not yet simulated marked', d && /next break/.test(d.text) && /ISR \$000-\$00F/.test(d.text) && /ROM save buffer/.test(d.text) && /ISR image/.test(d.text), d && d.text.slice(0, 300));
  // ── the step-into switches (v142) ──
  await page.close();
  const steps = async (prog, sw, seq) => {
    const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message));
    await pg.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} });
    await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2);
    const e = (fn, arg) => pg.evaluate(fn, arg);
    await e(([p, sw]) => { editor.setText(p); const d = document.getElementById('bp-debug'); if (!d.checked) d.click();
      document.getElementById('vp2-into-interp').checked = sw.interp; document.getElementById('vp2-into-isr').checked = sw.isr; }, [prog, sw]);
    const at = () => e(() => { const p = spin2vp2.paused; if (!p) return 'running'; const c = p.cog; return c.ctx + ':' + (c.ctx === 'isr' || c.ctx === 'interp' ? c.ipc.toString(16) : 'L' + (c.loc ? c.loc.line : '-')); });
    await e(() => document.getElementById('vp2-step').click());
    for (let i = 0; i < 100 && !(await e(() => spin2vp2.paused)); i++) await pg.waitForTimeout(100);
    const out = [await at()];
    for (const k of seq) {
      const before = await e(() => spin2vp2.paused && spin2vp2.paused.clock);
      await e(id => document.getElementById(id).click(), { s: 'vp2-step', o: 'vp2-over', u: 'vp2-out' }[k]);
      for (let i = 0; i < 100; i++) { await pg.waitForTimeout(50); const c = await e(() => spin2vp2.paused && spin2vp2.paused.clock); if (c && c !== before) break; }
      out.push(await at());
    }
    await pg.close(); return out;
  };
  const pasm = 'CON _clkfreq = 200_000_000\n\nDAT org\n        mov 1, ##$1234_5678\nloop    debug(udec(1))\n        jmp #loop\n';
  const spin = 'CON _clkfreq = 200_000_000\n\nPUB main() | i\n  repeat\n    i += 3\n    debug(udec(i))\n';
  let r = await steps(pasm, { interp: false, isr: true }, ['s', 'u', 's', 's', 'u', 's']);
  check('step into: DEBUG interrupt on - a DEBUG build starts on the program (not the launcher), Step enters the COGINIT interrupt at $1F8, Out returns, Step from debug() goes straight into its interrupt, Out returns to the next line',
    JSON.stringify(r) === JSON.stringify(['src:L4', 'isr:1f8', 'src:L4', 'src:L5', 'isr:1f8', 'src:L6', 'src:L5']), r);
  r = await steps(pasm, { interp: false, isr: false }, ['s', 's', 's']);
  check('step into: DEBUG interrupt off - stepping walks the program\'s lines, never into the interrupt', JSON.stringify(r) === JSON.stringify(['src:L4', 'src:L5', 'src:L6', 'src:L5']), r);
  r = await steps(spin, { interp: true, isr: true }, ['s', 's', 'u', 'o', 's', 's', 's']);
  const ok = r[0] === 'src:L5' && /^interp:/.test(r[1]) && /^interp:/.test(r[2]) && r[1] !== r[2] && r[3] === 'src:L6' && r[4] === 'src:L4' && /^interp:/.test(r[5]);
  check('step into: Spin2 interpreter on - Step from a Spin2 line lands on its bytecode\'s first interpreter instruction, then one instruction a step; Out goes on to the next line, Over runs a whole line (a debug() line too)', ok, r);
  r = await steps(spin, { interp: true, isr: true }, ['o', ...Array(30).fill('s')]);   // (the debug() line's BRK comes 21 interpreter instructions in)
  check('step into: both on - stepping a debug() line\'s interpreter code enters the DEBUG interrupt at $1F8', r[1] === 'src:L6' && r.includes('isr:1f8'), r);
  // ── the code table: the serial debugger window's columns, and the rows the SKIP pattern skips (v143) ──
  {
    const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message));
    await pg.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} });
    await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2);
    const e = (fn, arg) => pg.evaluate(fn, arg);
    await e(p => { const d = document.getElementById('bp-debug'); if (d.checked) d.click(); editor.setText(p); },
      'CON _clkfreq = 200_000_000\n\nDAT     org\nloop    skipf   #%0101\n        mov     a, #1\n        mov     a, #2\n  if_c  add     a, #3   wc\n        mov     a, #4\n        jmp     #loop\na       long    0\n');
    await e(() => document.getElementById('vp2-step').click());
    for (let i = 0; i < 100 && !(await e(() => spin2vp2.paused)); i++) await pg.waitForTimeout(100);
    const cur = () => e(() => { const r = document.querySelector('#vp2-debug table.dbg-code tr.cur'); return r ? r.textContent : ''; });
    const stepOnce = async () => { const b = await e(() => spin2vp2.paused && spin2vp2.paused.clock); await e(() => document.getElementById('vp2-step').click()); for (let i = 0; i < 100; i++) { await pg.waitForTimeout(50); const c = await e(() => spin2vp2.paused && spin2vp2.paused.clock); if (c && c !== b) break; } };
    for (let i = 0; i < 40 && !/skipf/.test(await cur()); i++) await stepOnce();
    await stepOnce();
    const rows = await e(() => [...document.querySelectorAll('#vp2-debug table.dbg-code tr')].map(r => ({ a: r.cells[1].textContent, skip: r.classList.contains('skip'), dis: r.querySelector('td.dis').firstChild.textContent.trimEnd(), tip: r.title })));
    const at = a => rows.find(r => r.a === a) || {};
    check('stepper: the code is laid out in the debugger window\'s columns - condition, mnemonic, operands, effects', at('$003').dis === 'if_c'.padEnd(12) + 'add     a, #3'.padEnd(21) + 'wc' && at('$002').dis === ''.padEnd(12) + 'mov     a, #2', rows.map(r => r.dis));
    const pcAt = await e(() => document.querySelector('#vp2-debug table.dbg-code tr.cur td:nth-child(2)').textContent);
    check('stepper: a step after SKIPF #%0101 goes past the skipped mov a, #1 to mov a, #2 (skipped instructions never run)', pcAt === '$002', pcAt);
    check('stepper: the row it will skip ahead (the if_c add) is marked, the others not', !at('$002').skip && at('$003').skip && !at('$004').skip && !at('$005').skip, rows.map(r => r.a + (r.skip ? ' S' : '')));
    const n = rows.length, tag = await e(() => !!document.querySelector('#vp2-debug table.dbg-code .skp'));
    check('stepper: 12 rows of code, no "skipped" word (the line through says it)', n === 12 && !tag && !rows.some(r => /skipped/.test(r.dis)), [n, tag]);
    check('stepper: hovering a row hints at it - the next to run with its condition, skipped ahead / behind, where it was loaded from',
      /next instruction to run/.test(at('$002').tip) && /cog register \$002: \$F6040C02/.test(at('$002').tip) && /skipped: the SKIPF \/ EXECF \/ XBYTE pattern passes over it/.test(at('$003').tip) &&
      /if_c: its condition/.test(at('$003').tip) === false && /skipped: the last step passed over it/.test(at('$001').tip) && /loaded from hub/.test(at('$004').tip), rows.map(r => r.a + ': ' + r.tip.replace(/\n/g, ' | ')));
    await stepOnce();
    const pc2 = await e(() => document.querySelector('#vp2-debug table.dbg-code tr.cur td:nth-child(2)').textContent);
    check('stepper: the next step goes past the skipped if_c add to mov a, #4', pc2 === '$004', pc2);
    await pg.close();
  }
  // v146: operand values in the hints, recently changed registers, the Memory window, LOC's cog target
  {
    const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message));
    await pg.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} });
    await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2);
    const e = (fn, arg) => pg.evaluate(fn, arg);
    await e(p => { const d = document.getElementById('bp-debug'); if (d.checked) d.click(); editor.setText(p); },
      'CON _clkfreq = 200_000_000\n\nDAT     org\nloop    add     a, b\n        wrlut   a, #5\n        alts    b, #tab\n        mov     c, 0-0\n        loc     pb, #loop\n        jmp     #loop\na       long    5\nb       long    1\nc       long    0\ntab     long    7, 8\n');
    await e(() => document.getElementById('vp2-step').click());
    for (let i = 0; i < 100 && !(await e(() => spin2vp2.paused)); i++) await pg.waitForTimeout(100);
    const cur = () => e(() => { const r = document.querySelector('#vp2-debug table.dbg-code tr.cur'); return r ? r.textContent : ''; });
    const stepOnce = async () => { const b = await e(() => spin2vp2.paused && spin2vp2.paused.clock); await e(() => document.getElementById('vp2-step').click()); for (let i = 0; i < 100; i++) { await pg.waitForTimeout(50); const c = await e(() => spin2vp2.paused && spin2vp2.paused.clock); if (c && c !== b) break; } };
    for (let i = 0; i < 40 && !/add\s+a, b/.test(await cur()); i++) await stepOnce();
    const tips = await e(() => Object.fromEntries([...document.querySelectorAll('#vp2-debug table.dbg-code tr')].map(r => [r.cells[1].textContent, { tip: r.title, dis: r.querySelector('td.dis').textContent }])));
    check('hints: a row\'s register operands show their values (D and S)', /D: a \$006 = \$00000005 \(5\)/.test(tips.$000.tip) && /S: b \$007 = \$00000001 \(1\)/.test(tips.$000.tip), tips.$000.tip);
    check('hints: after an ALTS the hint says it changes the register used', /\(ALTS before it changes/.test(tips.$003.tip), tips.$003.tip);
    check('stepper: a relative LOC in cog RAM counts longs - loc pb, #loop shows loop, not $003', /loc\s+pb, #loop/.test(tips.$004.dis), tips.$004.dis);
    const recent = () => e(() => { const t = document.querySelector('#vp2-debug table.dbg-recent'); return t ? [...t.rows].map(r => ({ cls: r.className, cells: [...r.cells].map(c => c.textContent) })) : []; });
    await stepOnce(); const r1 = await recent();
    check('recently changed: the step over add a, b lists a = $0000_0006, was $0000_0005, this step, highlighted', r1[0] && r1[0].cls === 'now' && /^a/.test(r1[0].cells[0]) && r1[0].cells[1] === '$00000006' && r1[0].cells[2] === 'was $00000005' && r1[0].cells[3] === 'this step', r1.slice(0, 2));
    await stepOnce(); const r2 = await recent();
    check('recently changed: wrlut a, #5 lists LUT $205 this step, a moves down as 1 ago', r2[0] && r2[0].cells[0] === 'LUT $205' && r2[0].cells[1] === '$00000006' && r2[1] && /^a/.test(r2[1].cells[0]) && r2[1].cells[3] === '1 ago' && r2[1].cls === 'old', r2.slice(0, 2));
    await e(() => document.getElementById('vp2-mem').click());
    await pg.waitForFunction(() => document.querySelector('table.sy-mem'), null, { timeout: 5000 }).catch(() => {});
    const memText = () => e(() => { const t = document.querySelector('table.sy-mem'); return t ? [...t.rows].map(r => r.textContent).join('\n') : ''; });
    const m0 = await memText();
    check('memory window: opens on the cog\'s registers, $006 (a) holds $00000006', /\$000F1000C07FC340C05F9940E09F6001000FEBFFFFBFD9FFFE80000000600000001/.test(m0), m0.slice(0, 200));
    const sel = await pg.$('.sy-mspace');
    await sel.selectOption({ index: 1 }); await pg.waitForTimeout(700); const m1 = await memText();
    await sel.selectOption({ index: 2 }); await pg.waitForTimeout(700); const m2 = await memText();
    check('memory window: LUT shows the wrlut ($205 = $00000006; v228: the LUT by its addresses $200..$3FF), hub shows the image at $00000 a byte at a time, sixteen to a row, with their text (v242-pre6: Chip, "hub RAM needs to be shown as bytes, not longs")', /^\$200(\w{8}){5}00000006/m.test(m1) && /^\$00000070C00F1/m.test(m2) && /\+Ftext/.test(m2), [m1.slice(0, 120), m2.slice(0, 120)]);
    const wide = await e(() => { const w = document.querySelector('table.sy-mem').closest('.sy-win'); return w.scrollWidth <= w.clientWidth + 1; });
    check('memory window: the hub view fits its window (no overflow)', wide, wide);
    // v147: a step keeps the panel up (hiding it for the step let the trace draw over it); the trace follows its area's width
    await e(() => { window.__hid = 0; window.__over = 0; const d = document.getElementById('vp2-debug'), cv = document.getElementById('vp2-trace'), m = document.querySelector('.vp2-main');
      new MutationObserver(() => { if (d.hidden) __hid++; }).observe(d, { attributes: true });
      (function f() { const a = cv.getBoundingClientRect(), mm = m.getBoundingClientRect(); if (!d.hidden && a.right > mm.right + 1) __over++; requestAnimationFrame(f); })(); });
    for (let k = 0; k < 4; k++) await stepOnce();
    const hid = await e(() => __hid);
    const runB = await e(() => { const b = [...document.querySelectorAll('#ctl-row .ctl-v button, #vp2 button')].find(x => /^(Continue|Run)$/.test(x.textContent.trim())); if (b) b.click(); return b && b.id; });
    await pg.waitForTimeout(400);
    await e(id => document.getElementById(id).click(), runB); await pg.waitForTimeout(600);
    const over = await e(() => __over), shown = await e(() => !document.getElementById('vp2-debug').hidden);
    check('stepper: Step never hides the panel; after Continue / Pause the trace stays inside its area (never under the panel)', hid === 0 && over === 0 && shown && !!runB, { hid, over, shown, runB });
    await pg.close();
  }
  // v148: the FIFO window's contents - the longs in the FIFO, head at the out end, sliding as they are taken
  {
    const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message));
    await pg.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} });
    await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2);
    const e = (fn, arg) => pg.evaluate(fn, arg);
    let tab = ''; for (let i = 1; i <= 40; i++) tab += `        long    $${((i * 0x01010101) >>> 0).toString(16).padStart(8, '0')}\n`;
    const run = async src => {
      await e(t => { const d = document.getElementById('bp-debug'); if (d.checked) d.click(); editor.setText(t); }, src);
      await e(() => document.getElementById('vp2-step').click());
      for (let i = 0; i < 100 && !(await e(() => spin2vp2.paused)); i++) await pg.waitForTimeout(100);
    };
    const cur = () => e(() => { const r = document.querySelector('#vp2-debug table.dbg-code tr.cur'); return r ? r.textContent : ''; });
    const stepOnce = async () => { const b = await e(() => spin2vp2.paused && spin2vp2.paused.clock); await e(() => document.getElementById('vp2-step').click()); for (let i = 0; i < 100; i++) { await pg.waitForTimeout(50); const c = await e(() => spin2vp2.paused && spin2vp2.paused.clock); if (c && c !== b) break; } await pg.waitForTimeout(400); };
    const pipe = () => e(() => { const p = document.querySelector('.fq-pipe'); if (!p) return null; return { head: document.querySelector('.fq-head').textContent, w: p.classList.contains('w'),
      slots: [...p.querySelectorAll('.fq-s:not(.e)')].map(s => ({ k: s.dataset.k, v: s.querySelector('b').textContent, hd: s.classList.contains('hd'), used: s.querySelectorAll('em.u').length, tf: s.style.transform })), empty: p.querySelectorAll('.fq-s.e').length }; });
    await run('CON _clkfreq = 200_000_000\n\nDAT     org\n        rdfast  #0, ##@tab\nloop    rflong  x\n        rfbyte  y\n        waitx   #20\n        jmp     #loop\nx       long    0\ny       long    0\n        orgh\ntab\n' + tab);
    for (let i = 0; i < 40 && !/rfbyte/.test(await cur()); i++) await stepOnce();
    await e(() => document.getElementById('vp2-fifo').click()); await pg.waitForTimeout(700);
    const a = await pipe(), x = await e(() => spin2vp2.paused.cog.regs[6] >>> 0);
    const hd = a && a.slots[a.slots.length - 1], nb = hd && parseInt(hd.v.slice(0, 2), 16);
    check('fifo window: the contents pipe shows the longs in the FIFO, head at the out end, 19 slots, in stream order (each long 1 more than the one before)',
      a && !a.w && a.slots.length + a.empty === 19 && a.slots.length >= 6 && hd.hd && a.slots.every((s, i, L) => i === 0 || parseInt(s.v.slice(0, 2), 16) === parseInt(L[i - 1].v.slice(0, 2), 16) - 1), a);
    check('fifo window: the head long is the one after RFLONG\'s last byte (x = ' + x.toString(16) + ')', hd && hd.used === 0 && nb === ((x >>> 24) & 255) + 1, [hd, x.toString(16)]);
    await stepOnce(); const b = await pipe(), hb = b && b.slots[b.slots.length - 1];
    check('fifo window: after RFBYTE the head long shows 1 more byte used (dimmed)', hb && hb.used === ((hd.used + 1) & 3) && hb.k === (hd.used === 3 ? String(+hd.k + 1) : hd.k), [hd, hb]);
    for (let i = 0; i < 6 && !/rflong/.test(await cur()); i++) await stepOnce();
    const b2 = await pipe(); await e(() => document.getElementById('vp2-step').click());
    let slid = false; for (let i = 0; i < 40 && !slid; i++) { await pg.waitForTimeout(25); slid = await e(() => [...document.querySelectorAll('.fq-s[data-k]')].some(s => /translateX/.test(s.style.transform) || s.style.transition)); }
    await pg.waitForTimeout(600); const c2 = await pipe();
    check('fifo window: RFLONG takes the head out - the next long becomes the head, and the longs slide to the out end', c2 && b2 && +c2.slots[c2.slots.length - 1].k > +b2.slots[b2.slots.length - 1].k && slid, [b2 && b2.slots.slice(-2), c2 && c2.slots.slice(-2), slid]);
    await run('CON _clkfreq = 200_000_000\n\nDAT     org\n        wrfast  #0, ##$8000\nloop    wfbyte  #$5A\n        jmp     #loop\n');
    for (let i = 0; i < 40 && !/jmp/.test(await cur()); i++) await stepOnce();
    await stepOnce(); await stepOnce(); await stepOnce();
    const w = await pipe();
    check('fifo window: in write mode the pipe shows the long being gathered, its bytes put so far', w && w.w && /write mode/.test(w.head), w);
    await pg.close();
  }
  check('debug section: no page errors', !errs.length, errs);
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright');
  const DIST = 'file://' + path.join(__dirname, '..', 'dist', process.env.SPIN2_DIST || 'p2-bench.html');
  const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  let pass = 0, fail = 0;
  const check = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 400)); } else pass++; };
  try { await module.exports(ctx, DIST, check); } catch (e) { console.log(e); fail++; }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
