// (v267-pre5) LOOK: WHAT THE PERSON SEES, FOR AN AI - the page's map, its faults, a window's words, the real pixels on the person's leave (src/look.js; the
// tool `look`) - AND THE WRITE-WATCH FOR AN AI (live_p2 write_watch / writes), on both Virtual chips. Chip, 29 Dec 2026: "It would be neat if it could do
// everything a person could, including reading the screen." Called from run.js; also alone.
module.exports = async function lookChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: 1366, height: 800 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2sys && window.spin2look);
  const T = (name, a) => pg.evaluate(([n, a]) => PropellerBench.tool(n, a), [name, a || {}]);
  await pg.evaluate(async () => { localStorage.removeItem('spin2.writes'); PropellerBench.open('lk.spin2', 'VAR\n  long count, total\nPUB main() | i\n  repeat\n    count++\n    total += count\n', { top: true, replace: true }); await new Promise(r => setTimeout(r, 300)); await spin2vp2.simulate(); });
  await pg.waitForFunction(() => spin2vp2.active, null, { timeout: 60000 });
  // TWO WINDOWS, ONE OVER THE OTHER (several at once): the map says which is in front and how much of the other it covers
  await pg.evaluate(() => { spin2sys.open('mem', 0); }); await pg.waitForSelector('#sy-mem .sy-mem td[data-i]', { timeout: 20000 }); await pg.evaluate(() => { spin2sys.open('hub', 0); }); await pg.waitForTimeout(900);
  await pg.evaluate(() => { const m = document.getElementById('sy-mem'), h = document.getElementById('sy-hub'); for (const [e, x, y] of [[m, 420, 200], [h, 480, 240]]) { e.classList.remove('docked'); e.style.left = x + 'px'; e.style.top = y + 'px'; } h.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); }); await pg.waitForTimeout(300);
  const m1 = await T('look'), wm = (m1.windows || []).find(w => w.id === 'sy-mem'), wh = (m1.windows || []).find(w => w.id === 'sy-hub'), real = await pg.evaluate(() => ['sy-mem', 'sy-hub'].map(id => { const r = document.getElementById(id).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; }));
  check('look, the map: the page\'s size and version, its parts (top bar, tools column, editor, bottom panel, status bar) each with its place, and BOTH open windows by name with the places the browser gives; the Hub window, pressed last, is in front (front: 1) and the Memory window under it says how much of it is covered and by which window; the faults are an empty list on a page in order',
    m1.page && m1.page.w === 1366 && m1.page.h === 800 && /v\d+/.test(m1.page.app) && ['toolbar', 'vp2-tools', 'edcol', 'buildpanel', 'statusbar'].every(id => (m1.parts || []).some(p => p.id === id && p.w > 40)) && wm && wh && wm.name === 'Memory' && wh.name === 'Hub' && [wm.x, wm.y, wm.w, wm.h].join() === real[0].join() && [wh.x, wh.y, wh.w, wh.h].join() === real[1].join() && wh.front === 1 && wm.front === 2 && wm.covered_pct > 40 && (wm.covered_by || []).includes('Hub') && !wh.covered_pct && Array.isArray(m1.faults) && m1.faults.length === 0,
    { page: m1.page, parts: (m1.parts || []).map(p => p.id), wm, wh, real, faults: m1.faults });
  const tx = await T('look', { text: 'Memory', max: 600 }), tn = await T('look', { text: 'no such window' });
  check('look, the words: text: "Memory" gives what that window says as it is laid out (its caption, the column heads, the rows of addresses), cut at max with what is left said; a name nothing has gives an error that says where the names are', /Memory window/.test(tx.of) && /registers/.test(tx.text) && /\$000\b/.test(tx.text) && tx.text.length <= 600 && /more characters/.test(tx.cut || '') && /lists the windows/.test(tn.error || ''), { tx, tn });
  // THE FAULTS: each made by hand, each found - and gone when it is put right
  const f0 = await T('look');
  const made = await pg.evaluate(() => { const o = {};
    // a field with the keyboard, UNDER the window in front (the fault of 29 Dec: "'Change its value' doesn't do anything")
    const h = document.createElement('div'); h.className = 'val-edit'; const r = document.getElementById('sy-hub').getBoundingClientRect(); h.style.cssText = `left:${r.left + 60}px;top:${r.top + 80}px;--w:80px;--h:17px`; h.innerHTML = '<input class="val-set" value="$12">'; document.body.appendChild(h); h.firstChild.focus(); o.field = true;
    // a window dragged so its title bar is off the page
    const m = document.getElementById('sy-mem'); o.memWas = [m.style.left, m.style.top]; m.style.top = '-400px';
    // a button of the Hub window pushed past its edge
    const hw = document.getElementById('sy-hub'), b = document.createElement('button'); b.id = 'lk-cut'; b.textContent = 'Past the edge'; b.style.cssText = 'position:absolute;left:' + (hw.clientWidth - 20) + 'px;top:40px;width:120px'; hw.appendChild(b); return o; });
  const f1 = await T('look'), kinds = (f1.faults || []).map(f => f.kind + ' | ' + f.where + ' | ' + f.what);
  await pg.evaluate(o => { document.querySelector('body > .val-edit').remove(); const m = document.getElementById('sy-mem'); m.style.left = o.memWas[0]; m.style.top = o.memWas[1]; document.getElementById('lk-cut').remove(); }, made);
  const f2 = await T('look');
  check('look, the faults, from the browser\'s own answers (no picture): an editing field that has the keyboard but lies UNDER the Hub window is named ("hidden under ... the Hub window"), the Memory window dragged with its title bar off the page is "out of reach", a button reaching past its window\'s edge is "cut off" - each with where and what and its place - and all three are gone when they are put right',
    f0.faults.length === 0 && kinds.some(k => /^hidden under/.test(k) && /Hub window/.test(k)) && kinds.some(k => /^out of reach \| the Memory window/.test(k)) && kinds.some(k => /^cut off \| the Hub window/.test(k) && /Past the edge/.test(k)) && f1.faults.every(f => Number.isInteger(f.x) && Number.isInteger(f.w)) && f2.faults.length === 0, { before: f0.faults, kinds, after: f2.faults });
  // THE PICTURE: none without the person's leave, and the answer says how; the tick is in AI Access
  const p0 = await T('look', { picture: true }), tick = await pg.evaluate(() => { const c = document.getElementById('aia-see'), l = c && c.closest('label'); return { there: !!c, off: c && !c.checked, says: l && l.textContent.replace(/\s+/g, ' ').trim().slice(0, 60), tip: !!(l && l.title) }; });
  check('look, the picture: without the person\'s leave there is none - the answer says so and how it is given ("The AI may see this tab" in AI Access); that tick is in the AI Access panel, off, with its hover; the map says the picture is not allowed', /no picture/.test(p0.error || '') && /AI may see this tab/.test(p0.how || '') && !p0.image && tick.there && tick.off && /The AI may see this tab/.test(tick.says) && tick.tip && /not allowed/.test(m1.picture || ''), { p0, tick, pic: m1.picture });
  check('look: no error on the page', !errs.length, errs);
  await pg.close();
  // THE WRITE-WATCH FOR AN AI, both Virtual chips alike: a watch set by name stops the chip at the write and says which cog wrote, where and what
  for (const [chip, name, src] of [['P2', 'lkw.spin2', 'VAR\n  long count, total\n  long stk[32]\nPUB main() | i\n  cogspin(1, worker(), @stk)\n  repeat\n    count++\n    waitms(1)\nPRI worker()\n  repeat\n    total += 3\n    waitms(2)\n'], ['P1', 'lkw.spin', 'VAR\n  long count, total\n  long stk[32]\nPUB main | i\n  cognew(worker, @stk)\n  repeat\n    count++\n    waitcnt(clkfreq / 1000 + cnt)\nPRI worker\n  repeat\n    total += 3\n    waitcnt(clkfreq / 500 + cnt)\n']]) {
    const p = await ctx.newPage(); const e2 = []; p.on('pageerror', e => e2.push(e.message)); await p.goto(DIST); await p.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2writes);
    await p.evaluate(async ([n, s]) => { localStorage.removeItem('spin2.writes'); PropellerBench.open(n, s, { top: true, replace: true }); await new Promise(r => setTimeout(r, 300)); await spin2vp2.simulate(); }, [name, src]); await p.waitForFunction(() => spin2vp2.active, null, { timeout: 60000 }); await p.waitForTimeout(500);
    const L = a => p.evaluate(a => PropellerBench.tool('live_p2', a), a);
    const l0 = await L({ action: 'write_watch' }), set = await L({ action: 'write_watch', name: 'total' });
    await p.waitForFunction(() => spin2vp2.paused, null, { timeout: 60000 }).catch(() => {});
    const w1 = await L({ action: 'writes' }), s1 = (w1.watched_writes || [])[0] || {}, shown = await p.evaluate(() => !!document.querySelector('.ww-seen'));
    const log = await L({ action: 'write_watch', name: 'count', stop: false, cogs: [0] }), off = await L({ action: 'write_watch', name: 'total', off: true });
    await L({ action: 'run' }); await p.waitForTimeout(900); await L({ action: 'pause' }); await p.waitForFunction(() => spin2vp2.paused, null, { timeout: 20000 }).catch(() => {});
    const w2 = await L({ action: 'writes' }), g = (w2.watched_writes || []).filter(x => x.on === 'count'), bad = await L({ action: 'write_watch', name: 'i' }), clr = await L({ action: 'write_watch', clear: true });
    check(`the write-watch for an AI (${chip}): live_p2 write_watch { name: "total" } sets "Stop when written" on that variable (its hub address found, the same mark the person's menu sets - their panel shows the write); the chip stops and writes says cog 1 wrote it at line 11, the value and what it was (3 more); stop: false with cogs: [0] on "count" logs cog 0's writes while it runs (line 7, each one more than the last); off takes one off, clear all; a local's name is refused with the reason`,
      Array.isArray(l0.watches) && !l0.watches.length && set.watch && set.watch.on === 'total' && set.watch.when === 'stops the chip' && s1.on === 'total' && s1.cog === 1 && s1.line === 11 && parseInt(s1.wrote.slice(1), 16) - parseInt(s1.was.slice(1), 16) === 3 && s1.stopped_the_chip === true && shown && log.watch && log.watch.when === 'is logged' && String(log.watch.cogs) === '0' && off.off === true && off.watches.length === 1
        && g.length >= 2 && g.every(x => x.cog === 0 && x.line === 7) && parseInt(g[0].wrote.slice(1), 16) - parseInt(g[1].wrote.slice(1), 16) === 1 && /not a variable in hub memory/.test(bad.error || '') && clr.cleared && !e2.length, { l0, set, s1, shown, log, off, g: g.slice(0, 3), bad, e2 });
    await p.close(); }
};
