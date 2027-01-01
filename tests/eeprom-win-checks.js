// (v269-pre3; the interface audit's 21: "EEPROM... (P1) and Flash... (P2): The P1's opens a pop-up with no title bar, no close button and an empty box
// where its bytes would be. The P2's opens a full window. An EEPROM window on the Flash window's pattern.") THE P1 BOARD'S EEPROM IS A WINDOW: the model's
// list of transfers (src/p1sim.js P1Eeprom.note), and in the page the window with no run, under a run that boots from it, its files' buttons, its rows.
// Called from run.js; also alone.
module.exports = async function eepromWinChecks(ctx, DIST, check) {
  // ── the model: what was read and written, one row for transfers that follow one another ──
  { const { P1Eeprom } = require('../src/p1sim.js'); const e = new P1Eeprom(); let clk = 1000;
    const st = (s, d) => e.step(clk += 10, s, d), start = () => { st(1, 1); st(1, 0); st(0, 0); }, stop = () => { st(0, 0); st(1, 0); st(1, 1); };
    const wr = b => { for (let i = 7; i >= 0; i--) { const d = b >> i & 1; st(0, d); st(1, d); st(0, d); } const ack = !!e.low; st(1, 1); st(0, 1); return ack; };
    const rd = ack => { let b = 0; for (let i = 0; i < 8; i++) { b = b << 1 | (e.low ? 0 : 1); st(1, 1); st(0, 1); } const d = ack ? 0 : 1; st(0, d); st(1, d); st(0, d); return b; };
    start(); const a1 = wr(0xA0) && wr(0x12) && wr(0x34) && wr(0x5A) && wr(0xA5); stop(); const w1 = e.log.map(x => ({ ...x })), m1 = [e.mem[0x1234], e.mem[0x1235]];
    clk += e.busyClocks + 10; start(); wr(0xA0); wr(0x12); wr(0x36); wr(0x77); stop();      // (the next two bytes on: the same row)
    clk += e.busyClocks + 10; start(); wr(0xA0); wr(0x12); wr(0x34); start(); wr(0xA1); const got = [rd(true), rd(true), rd(false)]; stop(); const L = e.log.map(x => ({ kind: x.kind, addr: x.addr, n: x.n, k: x.k }));
    start(); wr(0xA0); wr(0x00); wr(0x10); start(); wr(0xA1); rd(false); stop();
    for (let i = 0; i < 20; i++) { start(); wr(0xA0); wr(i); wr(0); start(); wr(0xA1); rd(false); stop(); }
    check('the EEPROM window, the model: a write of two bytes at $1234 is in the part and is one row (WRITE, $1234, 2); the next write, going on at $1236, is the same row with 3 bytes and a count of 2; a read of three bytes from $1234 gives them and is a row of its own (READ, $1234, 3)',
      a1 && m1[0] === 0x5A && m1[1] === 0xA5 && w1.length === 1 && w1[0].kind === 'write' && w1[0].addr === 0x1234 && w1[0].n === 2 && got.join() === [0x5A, 0xA5, 0x77].join() && L.length === 2 && L[0].kind === 'write' && L[0].n === 3 && L[0].k === 2 && L[1].kind === 'read' && L[1].addr === 0x1234 && L[1].n === 3 && L[1].k === 1, { a1, m1, w1, got, L });
    check('the EEPROM window, the model: the list keeps the last twelve rows and counts every transfer', e.log.length === 12 && e.xfers === 3 + 1 + 20 && e.log[11].addr === 19 << 8, { n: e.log.length, xfers: e.xfers }); }
  if (!ctx) return;
  // ── the page ──
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', x => errs.push(x.message)); await pg.setViewportSize({ width: 1600, height: 1000 });
  await pg.goto(DIST); await pg.evaluate(() => { for (const k of ['spin2.syswin', 'spin2.winPlace', 'spin2.tabs']) localStorage.removeItem(k); });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2build && window.spin2sys && window.spin2eeprom);
  const e = (fn, arg) => pg.evaluate(fn, arg);
  const SRC = 'CON\n  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\nVAR\n  long count\nPUB main\n  dira[16]~~\n  repeat\n    count++\n    !outa[16]\n    waitcnt(clkfreq / 4 + cnt)\n';
  await e(async s => { PropellerBench.open('eew.spin', s, { top: true, replace: true }); await new Promise(r => setTimeout(r, 400)); }, SRC);
  await e(() => spin2eeprom.put(new Uint8Array(32768).fill(0xFF))); await pg.waitForTimeout(400);
  const look = () => e(() => { const w = document.getElementById('sy-eeprom'); if (!w || w.hidden) return null; const head = w.querySelector('.vp2-analog-head'), t = w.querySelector('.sy-body table.sy-mem'), tr = t ? [...t.rows] : [], r = w.getBoundingClientRect(), log = w.querySelector('.ps-log');
    return { title: head.querySelector('.mon-title').textContent, close: !!head.querySelector('.x'), detach: !!head.querySelector('.pop-btn'), addr: (head.querySelector('.sy-maddr') || {}).value, arrows: !!head.querySelector('.sy-mprev') && !!head.querySelector('.sy-mnext'), chip: w.querySelector('.ps-state').textContent,
      cap: w.querySelector('.xs-cap').textContent, lines: tr.length, first: tr[0] ? tr[0].cells[0].textContent : '', last: tr.length ? tr[tr.length - 1].cells[0].textContent : '', row0: tr[0] ? tr[0].cells[1].textContent : '', memHead: [...w.querySelectorAll('.fq-head')].map(x => x.textContent).find(x => /^memory/.test(x)) || '',
      btns: [...w.querySelectorAll('.fq-head button')].map(b => b.textContent), log: log ? [...log.rows].slice(1).map(x => [...x.cells].map(c => c.textContent.trim())) : [], idle: (w.querySelector('.xs-idle') || {}).textContent || '', facts: [...w.querySelectorAll('.sy-rows td.ps-n')].map(x => x.textContent), foot: w.querySelector('.ps-foot').textContent,
      bar: !!w.querySelector('.sy-vbar'), resize: getComputedStyle(w).resize, cursor: getComputedStyle(head).cursor, w: Math.round(r.width), h: Math.round(r.height), scroll: w.scrollHeight - w.clientHeight, side: [Math.round(r.left), Math.round(r.top)] }; });
  // 1. with no run: the Tools button opens a window
  await e(() => document.getElementById('vp2-eeprom').click()); await pg.waitForFunction(() => { const w = document.getElementById('sy-eeprom'); return w && w.querySelector('.sy-body table.sy-mem'); }, null, { timeout: 10000 }).catch(() => {}); await pg.waitForTimeout(300);
  const a = await look(), pop = await e(() => !!document.getElementById('vp2-eeprom-pop') || !!document.getElementById('vp2-ee-hex'));
  check('the EEPROM window - EEPROM... OPENS A WINDOW, NOT A POP-UP: a title bar that says EEPROM and drags, with the address field and its arrows, detach and close; the old pop-up is gone from the page', !!a && a.title === 'EEPROM' && a.close && a.detach && a.arrows && a.addr === '$0000' && a.cursor === 'move' && !pop, { a, pop });
  check('the EEPROM window - WITH NO RUN IT SHOWS THE KEPT EEPROM: the chip says "no run", the caption names the part and its bus, the memory is eight rows of $FF from $0000 with the bar of the whole part - and an empty part says so in words (it was an empty box)',
    !!a && a.chip === 'no run' && /24LC256 · SCL P28 · SDA P29 · I2C address \$50 · no run/.test(a.cap) && a.lines === 8 && a.first === '$0000' && a.last === '$0070' && /^(FF ){15}FF$/.test(a.row0) && /empty: every byte is \$FF/.test(a.memHead) && a.bar && /Boot starts the P1 from this EEPROM/.test(a.idle), a);
  check('the EEPROM window - ON THE FLASH WINDOW\'S PATTERN: Erase, Load image... and Save image... in the memory\'s head, the part\'s facts under it (part, wiring, timing), a foot, a grip for more rows, and nothing scrolling inside it',
    !!a && a.btns.join('|') === 'Erase|Load image\u2026|Save image\u2026' && a.facts.join('|') === 'part|wiring|timing' && /Kept in this browser/.test(a.foot) && a.resize === 'vertical' && a.scroll <= 1, a && { btns: a.btns, facts: a.facts, foot: a.foot, resize: a.resize, scroll: a.scroll });
  // 2. Load EEPROM: the booter reads the 32 KB - one row - and the window lives with the run
  await e(() => spin2vp2.simulate({ mode: 'flash' })); await pg.waitForFunction(() => spin2vp2.active, null, { timeout: 30000 }).catch(() => {});
  await pg.waitForFunction(() => { const w = document.getElementById('sy-eeprom'), l = w && w.querySelector('.ps-log'); return l && /32,768/.test(l.textContent); }, null, { timeout: 40000 }).catch(() => {}); await pg.waitForTimeout(400);
  const b = await look(), bytes = await e(async () => { const x = await spin2eeprom.read(); return x ? [...x.subarray(0, 16)].map(v => v.toString(16).toUpperCase().padStart(2, '0')).join(' ') : ''; });
  check('the EEPROM window - UNDER A RUN THAT BOOTS FROM IT (Load EEPROM): the transfers list has the booter\'s READ from $0000 as one row (32,769 bytes: the ROM\'s booter clocks one byte more than the 32,768 it keeps), the chip says live or paused, the first row is the program\'s first sixteen bytes and the head counts the bytes that are not $FF',
    !!b && b.log.length >= 1 && b.log.length === 1 && b.log[0][1] === 'READ' && b.log[0][2] === '$0000' && /^32,76[89]$/.test(b.log[0][3]) && /^(live|paused)$/.test(b.chip) && b.row0 === bytes && bytes.length === 47 && /of 32,768 bytes are not \$FF/.test(b.memHead) && /· ready$/.test(b.cap), { log: b && b.log, chip: b && b.chip, row0: b && b.row0, bytes, head: b && b.memHead, cap: b && b.cap });
  check('the EEPROM window - it is the same size with a run as without (nothing jumps at Run but the list of transfers taking the place of its one line)', !!a && !!b && b.w === a.w && Math.abs(b.h - a.h) <= 24 && b.side[0] === a.side[0], { a: a && [a.w, a.h], b: b && [b.w, b.h] });
  // 3. rows and pages, as the Flash window's
  await e(() => spin2sys.rows('eeprom', 12)); await pg.waitForTimeout(500); const r12 = await look();
  await e(() => document.querySelector('#sy-eeprom .sy-mnext').click()); await pg.waitForTimeout(400); const nx = await look();
  await e(() => { const f = document.querySelector('#sy-eeprom .sy-maddr'); f.focus(); f.value = '$FFFF'; }); await pg.keyboard.press('Enter'); await pg.waitForTimeout(400); const end = await look();
  check('the EEPROM window - TWELVE ROWS: the arrow goes on a page of twelve ($00C0), and an address past the part gives its last twelve rows, ending at $7FF0', !!r12 && r12.lines === 12 && nx.first === '$00C0' && nx.addr === '$00C0' && end.last === '$7FF0' && end.first === '$7F40' && end.lines === 12, { r12: r12 && r12.lines, nx: nx && nx.first, end: end && [end.first, end.last] });
  await e(() => { spin2sys.rows('eeprom', 8); const f = document.querySelector('#sy-eeprom .sy-maddr'); f.focus(); f.value = '$0'; }); await pg.keyboard.press('Enter'); await pg.waitForTimeout(300);
  // 4. Erase asks first; Cancel leaves the part, Erase empties it; an image put in shows at once
  const press = async sel => { const r = await e(s => { const x = document.querySelector(s); if (!x) return null; const r = x.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel); if (r) await pg.mouse.click(r[0], r[1]); return !!r; };
  await press('#sy-eeprom [data-ee="erase"]'); await pg.waitForSelector('.ui-ask', { timeout: 5000 }).catch(() => {}); const asked = await e(() => { const q = document.querySelector('.ui-ask'); return q ? q.textContent : ''; });
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(400); const kept = await look();
  await press('#sy-eeprom [data-ee="erase"]'); await pg.waitForSelector('.ui-ask', { timeout: 5000 }).catch(() => {}); await pg.keyboard.press('Enter');
  await pg.waitForFunction(() => { const w = document.getElementById('sy-eeprom'); return /empty: every byte is \$FF/.test(w.textContent); }, null, { timeout: 8000 }).catch(() => {}); const gone = await look();
  check('the EEPROM window - Erase ASKS FIRST in the app\'s own box: Esc leaves every byte, Enter empties the part and the window says so at once', /Erase the Virtual P1's EEPROM\?/.test(asked) && !!kept && kept.row0 === bytes && !!gone && /empty: every byte is \$FF/.test(gone.memHead) && /^(FF ){15}FF$/.test(gone.row0), { asked, kept: kept && kept.row0, gone: gone && gone.memHead });
  await e(() => spin2eeprom.put(Uint8Array.from({ length: 64 }, (_, i) => i + 1))); await pg.waitForFunction(() => /01 02 03 04/.test((document.querySelector('#sy-eeprom .sy-mem') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {}); const put = await look();
  check('the EEPROM window - AN IMAGE PUT IN SHOWS AT ONCE in the open window: its bytes in the first row, 64 bytes not $FF', !!put && /^01 02 03 04 05 06 07 08 09 0A 0B 0C 0D 0E 0F 10$/.test(put.row0) && /^64 of 32,768/.test(put.memHead.replace(/^memory from \$0000 · /, '')), put && { row0: put.row0, head: put.memHead });
  // 5. the close button shuts it; no run and the button again: the kept part, with the image
  await press('#sy-eeprom .vp2-analog-head .x'); await pg.waitForTimeout(300); const shut = await look();
  await e(() => { const s = document.getElementById('vp2-stop') || document.getElementById('tb-vstop'); if (s) s.click(); }); await pg.waitForTimeout(800);
  await e(() => document.getElementById('vp2-eeprom').click()); await pg.waitForFunction(() => { const w = document.getElementById('sy-eeprom'); return w && !w.hidden && w.querySelector('.sy-body table.sy-mem'); }, null, { timeout: 10000 }).catch(() => {}); await pg.waitForTimeout(400); const again = await look();
  check('the EEPROM window - ITS CLOSE BUTTON SHUTS IT, and opened again it has the part as it was left (the image\'s bytes)', shut === null && !!again && /^01 02 03 04/.test(again.row0), { shut, again: again && [again.chip, again.row0] });
  check('the EEPROM window - no error on the page', !errs.length, errs);
  await e(() => { spin2eeprom.put(new Uint8Array(32768).fill(0xFF)); for (const k of ['spin2.syswin', 'spin2.winPlace']) localStorage.removeItem(k); }); await pg.waitForTimeout(300);
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'), path = require('path');
  const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0, n = 0;
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, d) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     ' + JSON.stringify(d).slice(0, 1200))); });
  await b.close(); console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
