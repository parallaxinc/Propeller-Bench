// (v269-pre2; the interface audit's 13: "Only Scope, the Monitor screens, Knowledge Base and Getting Started can be resized. A Memory window always shows
// 16 rows, however big the screen. Let the windows that are rows of memory be dragged taller for more rows.") A WINDOW OF MEMORY HAS AS MANY ROWS AS IT IS
// DRAGGED TO: both Virtual chips' Memory window (the real P1's is the same window and code - its reader is held in p1-livemem-checks), and the memory in
// the Flash and PSRAM windows. Dragged by the hand, at the corner. Called from run.js; also alone.
module.exports = async function memRowsChecks(ctx, DIST, check) {
  const SRC = { P2: 'VAR\n  long count, total\n  byte buf[40]\nPUB main() | i\n  repeat\n    count++\n    total += count\n', P1: 'VAR\n  long count, total\n  byte buf[40]\nPUB main | i\n  repeat\n    count++\n    total += count\n' };
  const start = async (pg, chip, vw, vh) => { await pg.setViewportSize({ width: vw || 1920, height: vh || 1080 });
    await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2build && window.spin2sys);
    await pg.evaluate(async ([n, s]) => { PropellerBench.open(n, s, { top: true, replace: true }); await new Promise(r => setTimeout(r, 300)); await spin2vp2.simulate(); }, [chip === 'P1' ? 'mr.spin' : 'mr.spin2', SRC[chip]]);
    await pg.waitForFunction(() => spin2vp2.active, null, { timeout: 30000 }).catch(() => {}); await pg.waitForTimeout(700);
    await pg.evaluate(() => document.getElementById('vp2-run').click()); await pg.waitForTimeout(600); };
  const info = (pg, kind) => pg.evaluate(k => { const w = document.getElementById('sy-' + k), r = w.getBoundingClientRect(), t = w.querySelector('.sy-body table.sy-mem'), foot = w.querySelector('.ps-foot').getBoundingClientRect(), cs = getComputedStyle(w);
    const tr = t ? [...t.rows].filter(x => x.cells[0] && x.cells[0].tagName === 'TD') : [], bar = w.querySelector('.sy-vbar');
    return { h: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom), styleH: w.style.height, lines: tr.length, first: tr[0] ? tr[0].cells[0].textContent : '', last: tr.length ? tr[tr.length - 1].cells[0].textContent : '', cap: w.querySelector('.xs-cap').textContent,
      resize: cs.resize, band: Math.round(r.bottom - parseFloat(cs.paddingBottom) - parseFloat(cs.borderBottomWidth) - foot.bottom), scroll: w.scrollHeight - w.clientHeight, at: (w.querySelector('.sy-maddr') || {}).value, rows: spin2sys.rows(k), mem: (spin2sys.watching().find(x => x.kind === k) || {}).mem,
      barIn: bar ? Math.round(bar.firstChild.getBoundingClientRect().height / Math.max(1, bar.clientHeight)) : 0, vh: innerHeight }; }, kind);
  // the hand at the lower right corner, dragged by dy
  const drag = async (pg, kind, dy) => { const r = await pg.evaluate(k => { const r = document.getElementById('sy-' + k).getBoundingClientRect(); return { x: r.right - 4, y: r.bottom - 4 }; }, kind);
    await pg.mouse.move(r.x, r.y); await pg.mouse.down(); for (let i = 1; i <= 8; i++) { await pg.mouse.move(r.x, r.y + dy * i / 8); await pg.waitForTimeout(25); } const mid = await info(pg, kind); await pg.mouse.up(); await pg.waitForTimeout(800); return mid; };
  const hx = s => parseInt(String(s).replace('$', ''), 16);
  for (const [chip, kind] of [['P2', 'mem'], ['P1', 'p1mem']]) {
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    await pg.goto(DIST); await pg.evaluate(() => { localStorage.removeItem('spin2.syswin'); localStorage.removeItem('spin2.winPlace'); });      // (once, by hand: the page is loaded again below and must find what it kept)
    await start(pg, chip);
    await pg.evaluate(k => spin2sys.open(k, 0, { space: 'hub', addr: 0 }), kind); await pg.waitForFunction(k => { const w = document.getElementById('sy-' + k); return w && w.querySelector('.sy-mem'); }, kind, { timeout: 15000 }).catch(() => {});
    await pg.evaluate(k => { const w = document.getElementById('sy-' + k); w.style.top = '60px'; }, kind); await pg.waitForTimeout(500);      // (high on the page: a window that grows past the page's foot is moved up by the dock's own rule)
    const a0 = await info(pg, kind);
    check(`a window of memory is dragged taller (${chip}) - AS IT OPENS: sixteen rows, and its lower right corner is a grip (resize: vertical)`, a0.lines === 16 && a0.rows === 16 && a0.resize === 'vertical' && a0.band >= 0 && a0.band <= 2, a0);
    const mid = await drag(pg, kind, 203), a1 = await info(pg, kind);
    check(`a window of memory is dragged taller (${chip}) - DRAGGED 203 px DOWN: ten rows more while the hand still holds it (a row is 20 px) and the caption says the wider span`, mid.lines === 26 && mid.rows === 26 && hx(mid.last) === 0x190 && /\$0*19F\b/.test(mid.cap), mid);
    check(`a window of memory is dragged taller (${chip}) - LET GO: the window is exactly its 26 rows - the height the hand gave is let go, no band of empty ground under the foot, nothing scrolls inside it - and it is taller by ten rows`, a1.lines === 26 && a1.styleH === '' && a1.band >= 0 && a1.band <= 2 && a1.scroll <= 0 && Math.abs((a1.h - a0.h) - 200) <= 2 && a1.top === a0.top, { a0: a0.h, a1 });
    // a page is what the window shows: the wheel, the arrow, the bar
    const at = await pg.evaluate(k => { const r = document.querySelector('#sy-' + k + ' .sy-mem').getBoundingClientRect(); return [r.left + 200, r.top + 100]; }, kind); await pg.mouse.move(at[0], at[1]);
    await pg.mouse.wheel(0, 100); await pg.waitForTimeout(450); const w1 = await info(pg, kind);
    await pg.evaluate(k => document.querySelector('#sy-' + k + ' .sy-mnext').click(), kind); await pg.waitForTimeout(450); const w2 = await info(pg, kind);
    check(`a window of memory is dragged taller (${chip}) - A PAGE IS WHAT THE WINDOW SHOWS: a notch of the wheel goes on 26 rows ($1A0), the arrow beside the address another 26 ($340), and all 26 rows are there each time`, hx(w1.first) === 0x1A0 && hx(w2.first) === 0x340 && w1.lines === 26 && w2.lines === 26 && hx(w2.last) === 0x340 + 0x190, { w1: [w1.first, w1.lines], w2: [w2.first, w2.last, w2.lines] });
    // the space's end: the last page is 26 rows long
    await pg.evaluate(k => { const a = document.querySelector('#sy-' + k + ' .sy-maddr'); a.focus(); a.value = '$FFFFF'; }, kind); await pg.keyboard.press('Enter'); await pg.waitForTimeout(500); const w3 = await info(pg, kind), end = chip === 'P1' ? 0x10000 : 0x80000;
    check(`a window of memory is dragged taller (${chip}) - THE SPACE'S END: an address past it gives the last 26 rows, the last of them the space's last line, none missing`, hx(w3.first) === end - 26 * 16 && hx(w3.last) === end - 16 && w3.lines === 26, { first: w3.first, last: w3.last, lines: w3.lines });
    // a jump from a name keeps the view from line 4 to line R - 4
    const seek = async a => { await pg.evaluate(([k, a]) => spin2sys.open(k, 0, { space: 'hub', addr: a, seek: true }), [kind, a]); await pg.waitForTimeout(350); const i = await info(pg, kind); return (a - (a % 16) - hx(i.first)) / 16 + 1; };
    await pg.evaluate(k => spin2sys.open(k, 0, { space: 'hub', addr: 0x1000 }), kind); await pg.waitForTimeout(400);
    const L = []; for (const a of [0x1000 + 3 * 16 + 2, 0x1000 + 21 * 16, 0x1000 + 22 * 16, 0x1000 + 25 * 16 + 5, 0x1000 + 26 * 16 - 32, 0x1000]) L.push(await seek(a));
    check(`a window of memory is dragged taller (${chip}) - A JUMP KEEPS THE VIEW FROM LINE 4 TO LINE R - 4 (22 of 26): values on lines 4, 22 leave the view; one on line 23 comes to line 22 and so does the next beyond; one then on line 21 leaves the view; one above comes to line 4`, L.join(',') === '4,22,22,22,21,4', L);
    // shorter: never under four rows
    await drag(pg, kind, -600); const s1 = await info(pg, kind);
    check(`a window of memory is dragged taller (${chip}) - DRAGGED FAR UP: four rows, not fewer, and the window is exactly those`, s1.lines === 4 && s1.rows === 4 && s1.styleH === '' && s1.band >= 0 && s1.band <= 2 && s1.scroll <= 0, s1);
    // a cog's registers: eight longs a row; all 64 rows are the whole of them
    await drag(pg, kind, 12 * 20 + 3); await pg.evaluate(k => spin2sys.open(k, 0, { space: 'cog', addr: 0 }), kind); await pg.waitForTimeout(500); const c1 = await info(pg, kind);
    await pg.mouse.move(at[0], at[1]); await pg.mouse.wheel(0, 100); await pg.waitForTimeout(450); const c2 = await info(pg, kind);
    check(`a window of memory is dragged taller (${chip}) - A COG'S REGISTERS: the same 16 rows there (set in the hub's view), 128 longs, and a notch of the wheel goes on 16 rows ($080)`, c1.lines === 16 && /\$000 \.\. \$07F/.test(c1.cap) && hx(c2.first) === 0x80 && /\$080 \.\. \$0FF/.test(c2.cap), { c1: c1.cap, c2: c2.cap, lines: c1.lines });
    // kept: the page loaded again opens the window with the rows it had
    await pg.evaluate(k => spin2sys.rows(k, 22), kind); await pg.waitForTimeout(400); const k0 = await info(pg, kind);
    await pg.reload(); await start(pg, chip); await pg.evaluate(k => spin2sys.open(k), kind); await pg.waitForFunction(k => { const w = document.getElementById('sy-' + k); return w && w.querySelector('.sy-mem'); }, kind, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(600); const k1 = await info(pg, kind);
    check(`a window of memory is dragged taller (${chip}) - IT IS THE SAME TOMORROW: 22 rows set, the page loaded again, and the window opens with 22`, k0.lines === 22 && k1.lines === 22 && k1.rows === 22, { k0: k0.lines, k1 });
    // a screen too short for the rows: as many as it holds, and the choice is not forgotten
    await pg.evaluate(k => spin2sys.rows(k, 40), kind); await pg.waitForTimeout(400);
    await pg.reload(); await start(pg, chip, 1366, 640); await pg.evaluate(k => spin2sys.open(k), kind); await pg.waitForTimeout(1200); const sh = await info(pg, kind);
    await pg.reload(); await start(pg, chip, 1920, 1080); await pg.evaluate(k => spin2sys.open(k), kind); await pg.waitForTimeout(1200); const big = await info(pg, kind);
    check(`a window of memory is dragged taller (${chip}) - A SCREEN TOO SHORT FOR 40 ROWS (1366 x 640): the window has as many as the screen holds, all of it on the screen and nothing scrolling inside it; on the large screen again it has its 40`, sh.lines >= 16 && sh.lines < 40 && sh.scroll <= 1 && sh.bottom <= sh.vh && sh.top >= 0 && big.lines === 40, { short: [sh.lines, sh.top, sh.bottom, sh.vh, sh.scroll], big: big.lines });
    check(`a window of memory is dragged taller (${chip}) - no error on the page`, !errs.length, errs);
    await pg.close();
  }
  // (v269-pre6) IN A WINDOW OF ITS OWN the browser window is the frame: taller or shorter by its edge, the Memory window has the rows that height holds
  { const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    await pg.goto(DIST); await pg.evaluate(() => { localStorage.removeItem('spin2.syswin'); localStorage.removeItem('spin2.winPlace'); }); await start(pg, 'P2');
    await pg.evaluate(() => spin2sys.open('mem', 0, { space: 'hub', addr: 0 })); await pg.waitForFunction(() => { const w = document.getElementById('sy-mem'); return w && w.querySelector('.sy-mem'); }, null, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(400);
    const [pop] = await Promise.all([ctx.waitForEvent('page'), pg.evaluate(() => { spin2pop.pop(document.getElementById('sy-mem'), 100, 100); })]); await pg.waitForTimeout(3600);      // (its first three seconds are the browser window finding its size)
    const look = () => pop.evaluate(() => { const w = document.querySelector('.sy-win'), t = w.querySelector('.sy-body table.sy-mem'), r = document.documentElement; return { ih: innerHeight, lines: t ? t.rows.length - 1 : 0, last: t ? t.rows[t.rows.length - 1].cells[0].textContent : '', scroll: r.scrollHeight - r.clientHeight, band: Math.round(r.clientHeight - w.querySelector('.ps-foot').getBoundingClientRect().bottom), w: innerWidth }; });
    const p0 = await look(); await pop.setViewportSize({ width: p0.w, height: p0.ih + 205 }); await pg.waitForTimeout(900); const p1 = await look();
    await pop.setViewportSize({ width: p0.w, height: p0.ih - 130 }); await pg.waitForTimeout(900); const p2 = await look(), kept = await pg.evaluate(() => spin2sys.rows('mem'));
    await pop.setViewportSize({ width: p0.w + 60, height: p0.ih - 130 }); await pg.waitForTimeout(700); const p3 = await look();
    check('a window of memory is dragged taller (DETACHED, in a browser window of its own) - it comes out with its sixteen rows; the browser window made 205 px taller, it has ten more (26, to $0190) with less than a row of empty ground at the foot; made 130 px shorter than it came out, it has nine and NO scroll bar; wider only, its rows stay; and the count is the window\'s own, kept',
      p0.lines === 16 && p1.lines === 26 && hx(p1.last) === 0x190 && p1.band >= 0 && p1.band < 30 && p1.scroll <= 0 && p2.lines === 9 && p2.scroll <= 0 && p3.lines === 9 && kept === 9 && !errs.length, { p0, p1, p2, p3, kept, errs });
    await pg.evaluate(() => { spin2pop.back(document.querySelector('#sy-mem') || spin2pop.windows[0]); localStorage.removeItem('spin2.syswin'); localStorage.removeItem('spin2.winPlace'); }).catch(() => {}); await pg.close(); }
  // the memory chips' windows (P2): eight rows as they open, dragged the same way - and each window answers for itself alone
  { const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    await pg.goto(DIST); await pg.evaluate(() => { localStorage.removeItem('spin2.syswin'); localStorage.removeItem('spin2.winPlace'); localStorage.setItem('spin2.flash', 'real'); localStorage.setItem('spin2.psram', '1'); });
    await start(pg, 'P2');
    await pg.evaluate(() => { spin2sys.open('mem', 0, { space: 'hub', addr: 0 }); spin2sys.open('flash', 0); }); await pg.waitForTimeout(900);
    await pg.evaluate(() => { const f = document.getElementById('sy-flash'), m = document.getElementById('sy-mem'); f.style.left = '40px'; f.style.right = 'auto'; f.style.top = '60px'; m.style.left = '700px'; m.style.right = 'auto'; m.style.top = '60px'; }); await pg.waitForTimeout(200);
    const f0 = await info(pg, 'flash'), m0 = await info(pg, 'mem'); const mid = await drag(pg, 'flash', 163), f1 = await info(pg, 'flash'), m1 = await info(pg, 'mem');
    check('a window of memory is dragged taller (the Flash window) - eight rows of its memory as it opens and a grip at its corner; dragged 163 px down it has eight more, is exactly as tall as what it shows, and its page arrow goes on sixteen rows', f0.lines === 8 && f0.resize === 'vertical' && mid.lines === 16 && f1.lines === 16 && f1.styleH === '' && f1.scroll <= 0 && hx(f1.last) === 0xF0, { f0: f0.lines, mid: mid.lines, f1 });
    await pg.evaluate(() => document.querySelector('#sy-flash .sy-mnext').click()); await pg.waitForTimeout(450); const f2 = await info(pg, 'flash');
    check('a window of memory is dragged taller (the Flash window) - THE ARROW GOES ON A PAGE OF SIXTEEN ROWS ($000100), and THE MEMORY WINDOW OPEN BESIDE IT KEPT ITS OWN SIXTEEN (each window acts on itself alone)', hx(f2.first) === 0x100 && f2.lines === 16 && m0.lines === 16 && m1.lines === 16 && m1.rows === 16 && m1.h === m0.h, { f2: f2.first, m0: m0.lines, m1: m1.lines });
    await pg.evaluate(() => spin2sys.open('psram', 0)); await pg.waitForTimeout(900); const p0 = await info(pg, 'psram'); await pg.evaluate(() => spin2sys.rows('psram', 12)); await pg.waitForTimeout(600); const p1 = await info(pg, 'psram'), f3 = await info(pg, 'flash');
    check('a window of memory is dragged taller (the PSRAM window) - eight rows and a grip; set to twelve it has twelve, and the Flash window beside it still has its sixteen', p0.lines === 8 && p0.resize === 'vertical' && p1.lines === 12 && p1.rows === 12 && f3.lines === 16, { p0: p0.lines, p1: p1.lines, f3: f3.lines });
    const sd = await pg.evaluate(() => { spin2sys.open('sd', 0); return new Promise(r => setTimeout(() => { const w = document.getElementById('sy-sd'); r({ resize: getComputedStyle(w).resize, rows: spin2sys.rows('sd') }); }, 600)); });
    check('a window of memory is dragged taller (the SD card window) - it is a whole sector, always: no grip, no rows of its own', sd.resize === 'none' && sd.rows === null, sd);
    check('a window of memory is dragged taller (the memory chips) - no error on the page', !errs.length, errs);
    await pg.evaluate(() => { for (const k of ['spin2.syswin', 'spin2.winPlace', 'spin2.flash', 'spin2.psram']) localStorage.removeItem(k); });      // (the units after this one find the page as it is new)
    await pg.close(); }
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'), path = require('path');
  const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0, n = 0;
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, d) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     ' + JSON.stringify(d).slice(0, 900))); });
  await b.close(); console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
