// (v265-pre4) A MEMORY WINDOW STANDS STILL. Chip, 29 Dec 2026, of the real P1's: "This window redraws and reshapes wildly. It probably needs some right margin
// allowance for variable names and then a scroll bar. Whenever it redraws, it seems to redraw the entire window, frame included. This window needs to be very
// stable and only the interior contents should be changing. It needs to be much more responsive to the scroll wheel than it is." Here on both Virtual chips
// (the window and its code are the real P1's too: src/syswin.js go / barSync, src/p1win.js hubBytes). Called from run.js; also alone.
module.exports = async function memStillChecks(ctx, DIST, check) {
  for (const [chip, name, kind, src] of [['P2', 'ms.spin2', 'mem', 'VAR\n  long count, total\nPUB main() | i\n  repeat\n    count++\n    total += count\n'], ['P1', 'ms.spin', 'p1mem', 'VAR\n  long count, total\nPUB main | i\n  repeat\n    count++\n    total += count\n']]) {
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: 1366, height: 768 });
    await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2build && window.spin2sys);
    await pg.evaluate(async ([n, s]) => { PropellerBench.open(n, s, { top: true, replace: true }); await new Promise(r => setTimeout(r, 300)); await spin2vp2.simulate(); }, [name, src]); await pg.waitForFunction(() => spin2vp2.active, null, { timeout: 30000 }).catch(() => {}); await pg.waitForTimeout(700);
    await pg.evaluate(k => spin2sys.open(k, 0, { space: 'hub', addr: 0 }), kind); await pg.waitForFunction(k => { const w = document.getElementById('sy-' + k); return w && w.querySelector('.sy-mem'); }, kind, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(600);
    const m = () => pg.evaluate(k => { const w = document.getElementById('sy-' + k), r = w.getBoundingClientRect(), bar = w.querySelector('.sy-vbar'), nh = w.querySelector('.sy-mnh'); return { w: Math.round(r.width), h: Math.round(r.height), names: nh ? Math.round(nh.getBoundingClientRect().width) : 0, bar: bar ? [bar.clientHeight, bar.scrollHeight, Math.round(bar.scrollTop), Math.round(bar.getBoundingClientRect().width)] : null, first: (w.querySelector('.sy-ma') || {}).textContent, at: w.querySelector('.sy-maddr') ? w.querySelector('.sy-maddr').value : '' }; }, kind);
    // every frame: the window's box, and whether its table is ever away
    await pg.evaluate(k => { const w = document.getElementById('sy-' + k); window.__sz = new Set(); window.__gone = 0; const look = () => { const r = w.getBoundingClientRect(); window.__sz.add(Math.round(r.width) + 'x' + Math.round(r.height)); if (!w.querySelector('.sy-mem')) window.__gone++; requestAnimationFrame(look); }; look(); }, kind);
    const seen = () => pg.evaluate(() => ({ sizes: [...window.__sz], gone: window.__gone }));
    const run = await m();
    await pg.evaluate(() => document.getElementById('vp2-run').click()); await pg.waitForTimeout(900); const stop = await m();
    check(`a Memory window stands still (${chip}) - THE NAMES HAVE THEIR COLUMN AT ALL TIMES, at one width: there while the program runs (no name is known then) and at a stop alike, and the window is one size through both`, run.names > 150 && stop.names === run.names && stop.w === run.w && stop.h === run.h, { run, stop });
    const at = await pg.evaluate(k => { const r = document.querySelector('#sy-' + k + ' .sy-mem').getBoundingClientRect(); return [r.left + 200, r.top + 100]; }, kind); await pg.mouse.move(at[0], at[1]);
    for (let i = 0; i < 10; i++) { await pg.mouse.wheel(0, 100); await pg.waitForTimeout(40); } await pg.waitForTimeout(600); const w1 = await m(), s1 = await seen();
    check(`a Memory window stands still (${chip}) - TEN NOTCHES OF THE WHEEL: ten pages on ($0A00), and in every frame of it the window is the size it was and its table is there (a move threw the view away, and the window was its head alone until the next reading)`, /^\$0*A00$/.test(w1.first) && s1.sizes.length === 1 && s1.gone === 0, { w1, s1 });
    check(`a Memory window stands still (${chip}) - ITS SCROLL BAR is at the table's right, as long as the whole space, and its thumb has gone with the wheel`, !!w1.bar && w1.bar[3] >= 10 && w1.bar[1] > w1.bar[0] * 50 && w1.bar[2] > 0 && Math.abs(w1.bar[2] - (w1.bar[1] - w1.bar[0]) * 0xA00 / ((chip === 'P1' ? 0x10000 : 0x80000) - 256)) <= 2, w1);
    await pg.evaluate(k => { const x = document.querySelector('#sy-' + k + ' .sy-vbar'); x.scrollTop = (x.scrollHeight - x.clientHeight) / 2; }, kind); await pg.waitForTimeout(600); const w2 = await m(), s2 = await seen();
    check(`a Memory window stands still (${chip}) - THE BAR MOVED TO ITS MIDDLE: the window is at the middle of the space (${chip === 'P1' ? '$7F80' : '$3FF80'}), the address field says so, nothing has changed its size`, w2.first === (chip === 'P1' ? '$7F80' : '$3FF80') && /7F80|3FF80/.test(w2.at) && s2.sizes.length === 1 && s2.gone === 0, { w2, s2 });
    await pg.evaluate(k => { const a = document.querySelector('#sy-' + k + ' .sy-maddr'); a.focus(); a.value = '$100'; }, kind); await pg.keyboard.press('Enter'); await pg.waitForTimeout(500); const w3 = await m();
    check(`a Memory window stands still (${chip}) - an address typed moves the thumb too; no error on the page`, /^\$0*100$/.test(w3.first) && w3.bar[2] > 0 && w3.bar[2] < w1.bar[2] && !errs.length, { w3, errs });
    // (v265-pre5) another cog: the interior alone; Shift and the wheel: one row; the help says both
    await pg.evaluate(k => { const b = document.querySelector('#sy-' + k + ' .xs-next'); b.click(); }, kind); await pg.waitForTimeout(250); await pg.evaluate(k => document.querySelector('#sy-' + k + ' .xs-prev').click(), kind); await pg.waitForTimeout(600); const s4 = await seen(), w4 = await m();
    check(`a Memory window stands still (${chip}) - ANOTHER COG AND BACK (Chip: "Changing cog should just change the interior without any flicker"): in every frame the window is the size it was and its table is there`, s4.sizes.length === 1 && s4.gone === 0 && /^\$0*100$/.test(w4.first), { s4, w4 });
    await pg.mouse.move(at[0], at[1]); await pg.keyboard.down('Shift'); await pg.mouse.wheel(0, 100); await pg.waitForTimeout(300); const w5 = await m(); await pg.mouse.wheel(0, -100); await pg.keyboard.up('Shift'); await pg.waitForTimeout(300); const w6 = await m();
    const foot = await pg.evaluate(k => document.querySelector('#sy-' + k + ' .ps-foot').textContent, kind);
    check(`a Memory window stands still (${chip}) - SHIFT AND THE WHEEL MOVE ONE ROW ($10 bytes - it was $20; Chip: "Let's make it move by $10"), and the help at the foot says what the wheel, Shift and the bar do`, /^\$0*110$/.test(w5.first) && /^\$0*100$/.test(w6.first) && /wheel moves a page; with Shift held, one row \(\$10 bytes\)/.test(foot) && /bar at the right/.test(foot), { a: w5.first, b: w6.first, foot: foot.slice(-140) });
    await pg.close();
  }
  // (v267-pre3) THE MEMORY CHIPS' WINDOWS HAVE THE SAME BAR - flash, PSRAM, HyperRAM / HyperFlash, the SD card - beside their BYTES ALONE (they hold commands,
  // notes and buttons too), and several open at once each move their own window only
  { const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: 1366, height: 900 });
    await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2 && window.spin2sys);
    await pg.waitForFunction(() => window.PropellerBench);
    // (a Spin2 file of its own: the tabs kept from the loop above end on the P1's)
    await pg.evaluate(async () => { PropellerBench.open('bars.spin2', 'CON _clkfreq = 20_000_000\n\nPUB main()\n  repeat\n    pintoggle(56)\n    waitms(1)\n', { top: true, replace: true }); await new Promise(r => setTimeout(r, 300)); const d = document.getElementById('bp-debug'); if (d.checked) d.click();
      for (const id of ['vp2-psn', 'vp2-fln', 'vp2-sdn', 'vp2-hyn']) { const s = document.getElementById(id); s.value = s.options[s.options.length - 1].value; s.dispatchEvent(new Event('change')); } });
    await pg.evaluate(() => document.getElementById('vp2-step').click()); await pg.waitForFunction(() => spin2vp2.paused, null, { timeout: 60000 }).catch(() => {});
    const K = ['flash', 'psram', 'hyper', 'sd']; for (const k of K) await pg.evaluate(k => spin2sys.open(k, 0), k);
    await pg.waitForFunction(K => K.every(k => { const b = document.querySelector('#sy-' + k + ' .sy-vbar'); return b && b.clientHeight > 50; }), K, { timeout: 120000 }).catch(() => {});
    const look = () => pg.evaluate(K => K.map(k => { const e = document.getElementById('sy-' + k), b = e.querySelector('.sy-vbar'), t = e.querySelector('.sy-body > table.sy-mem'), br = b.getBoundingClientRect(), tr = t ? t.getBoundingClientRect() : { top: -1, height: -1, right: 0 };
      return { k, at: e.querySelector('.sy-maddr').value, beside: Math.abs(br.top - tr.top) <= 2 && Math.abs(br.height - tr.height) <= 2 && br.left >= tr.right - 1, max: b.scrollHeight - b.clientHeight, top: Math.round(b.scrollTop), sx: e.querySelector('.sy-body').scrollWidth > e.querySelector('.sy-body').clientWidth + 1 }; }), K);
    await pg.waitForTimeout(500);      // (a bar just laid out takes no drag for 150 ms: what it says then is its own doing)
    const a0 = await look();
    await pg.evaluate(() => { const b = document.querySelector('#sy-flash .sy-vbar'); b.scrollTop = (b.scrollHeight - b.clientHeight) / 2; }); await pg.waitForFunction(() => /^\$7FFF/.test(document.querySelector('#sy-flash .sy-maddr').value), null, { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(400);
    const a1 = await look();
    await pg.evaluate(() => document.querySelector('#sy-psram .sy-mnext').click()); await pg.waitForTimeout(500); const a2 = await look();
    check('the memory chips\' windows (flash, PSRAM, HyperRAM / HyperFlash, SD card), all four open at once: each has the scroll bar beside its bytes alone, at the top; the flash\'s dragged to the middle puts the flash at $7FFFC0 and leaves the other three where they were; the PSRAM\'s next-page button moves its own thumb and no other; nothing scrolls sideways',
      a0.every(x => x.beside && x.max > 1000 && x.top === 0 && !x.sx) && a1[0].at === '$7FFFC0' && a1.slice(1).every((x, i) => x.at === a0[i + 1].at && x.top === 0) && a1.every(x => x.beside) && a2[1].top > 0 && a2[1].at !== a0[1].at && a2[2].top === 0 && a2[3].top === 0 && Math.abs(a2[0].top - a1[0].top) <= 2 && !errs.length, { a0, a1, a2, errs });
    // (v267-pre3) THE INTERFACE FONT IS THE APP'S OWN (Chip, 29 Dec 2026: "we should include the interface font"): loaded from the file itself, first in the
    // page's font, and no source names system-ui without it
    { const f = await pg.evaluate(async () => { await document.fonts.ready; const F = [...document.fonts].find(x => /Bench UI/.test(x.family)); return { st: F && F.status, w: F && F.weight, body: getComputedStyle(document.body).fontFamily, btn: getComputedStyle(document.querySelector('button')).fontFamily, data: !!(window.spin2uifont && /^(data:font\/woff2|file:|http)/.test(spin2uifont.url)) }; });
      const fs = require('fs'), path = require('path'), src = path.join(__dirname, '..', 'src'), bare = fs.readdirSync(src).filter(n => /\.(js|css)$/.test(n)).flatMap(n => fs.readFileSync(path.join(src, n), 'utf8').split('\n').map((l, i) => /system-ui/.test(l.replace(/Bench UI"?, system-ui/g, '')) && !/^\s*(\/\/|\/\*|\*)/.test(l) && !/\(v267-pre3\)/.test(l) ? n + ':' + (i + 1) : null).filter(Boolean));
      check('the interface font is the app\'s own: "Bench UI" (Inter, weights 400 to 800) is loaded from the page itself and stands first in the page\'s and a button\'s font; no stylesheet or script names system-ui without it',
        f.st === 'loaded' && /400 800/.test(f.w) && /^"?Bench UI"?,/.test(f.body) && /^"?Bench UI"?,/.test(f.btn) && f.data && !bare.length, { f, bare: bare.slice(0, 8) }); }
    await pg.close(); }
};
