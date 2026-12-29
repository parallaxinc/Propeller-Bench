// LANE 7: THE RESIZE SURVEY (rules A and L: nothing is lost, nothing is out of reach, whatever the page's size).
// The walk found it on v261-pre6 (seeds 10022 and 10062): the PAGE MADE SMALLER under what is open - a person's browser
// window dragged narrower, or the app carried from the big screen to the laptop's. This asks it of every window in turn:
//   window    each floating window is opened at 1920 x 1080 and dragged by its title bar to the far right and low; the
//             page is then made 1366 x 640, 1280 x 590 and 1024 x 700. At each size: can its title bar be reached
//             (40 px of it on the page - the walk's own rule), does the page scroll? The same with the window left
//             where it opens; and SHUT while far right, the page made 1366 x 640, and OPENED AGAIN: can it be reached?
//   hidden    the window far right, the Virtual chip's side turned off (its windows go with it), the page made smaller,
//             F9: do the windows come back where they can be reached? (the walk's seed 10022 on v261-pre6)
//   dock      the dock made wide at 1920 x 1080 (its divider dragged to the left), then the page made smaller: how
//             wide is the code left, does the page itself scroll, how many rows does the top bar take?
//   divider   the bottom panel's divider dragged down to its stop and up to its stop: the page itself never scrolls
//   page      the plain page at each size: the top bar's rows, the page scrolling, the code's width.
//     node tests/walk/resize-survey.js [p2] [p1] [real] [--only WORD]     -> tests/walk/out/resize-<chip>.json and pictures
const path = require('path'), fs = require('fs'), W = require('./lib');
const args = process.argv.slice(2), chips = args.filter(a => /^(p2|p1|real)$/.test(a)), ONLY = args.includes('--only') ? (args[args.indexOf('--only') + 1] || '').toLowerCase() : '';
const SIZES = [[1366, 640], [1280, 590], [1024, 700]], BIG = [1920, 1080];
const few = (a, n = 6) => a.slice(0, n).join('; ') + (a.length > n ? ` ... (${a.length} in all)` : '');
(async () => {
  for (const chip of chips.length ? chips : ['p2', 'p1']) {
    const S = await W.open({ chip, w: BIG[0], h: BIG[1] }), { page, ev } = S, rows = [], log = [];
    await W.start(S);
    const dir = path.join(W.OUT, 'resize-' + chip); fs.mkdirSync(dir, { recursive: true });
    let n = 0; const pic = async tag => { const f = `resize-${chip}-${String(++n).padStart(2, '0')}-${tag.replace(/[^a-z0-9]+/gi, '_').slice(0, 30)}.png`; await W.shot(S, path.join(dir, f)); return f; };
    const size = async s => { await page.setViewportSize({ width: s[0], height: s[1] }); await page.waitForTimeout(450); };
    // what the page says of itself, and of one window by its name
    const look = name => ev(name => {
      const de = document.documentElement, out = { vw: innerWidth, vh: innerHeight, sw: de.scrollWidth, sh: de.scrollHeight };
      const tb = document.querySelector('#toolbar'); if (tb) out.bar = Math.round(tb.getBoundingClientRect().height);
      const cv = document.querySelector('canvas.s2e-canvas'); if (cv) out.code = Math.round(cv.getBoundingClientRect().width);
      const dk = document.getElementById('dock'); if (dk && dk.getBoundingClientRect().width > 2) out.dock = Math.round(dk.getBoundingClientRect().width);
      if (name) { const r = __walk.windows().find(r => r.name === name && !r.root.closest('#dock') && !r.root.matches('#dock')); if (r) { const q = r.root.getBoundingClientRect(), head = r.root.querySelector('.vp2-analog-head, .dbgwin-head, .dbgwin-title') || r.root, h = head.getBoundingClientRect(), x = r.root.querySelector('.x, .ldd-x, [title="Close"], .dbgwin-x'), xr = x && x.getBoundingClientRect();
        out.win = { x: Math.round(q.left), y: Math.round(q.top), w: Math.round(q.width), h: Math.round(q.height), hx: Math.round(h.left), hy: Math.round(h.top), hr: Math.round(h.right), hb: Math.round(h.bottom) };
        out.reach = !(h.bottom < 8 || h.top > innerHeight - 8 || h.right < 40 || h.left > innerWidth - 40);
        out.shown = Math.max(0, Math.min(q.right, innerWidth) - Math.max(q.left, 0)) * Math.max(0, Math.min(q.bottom, innerHeight) - Math.max(q.top, 0)) / Math.max(1, q.width * q.height);
        if (xr) out.close = xr.left >= 0 && xr.right <= innerWidth && xr.top >= 0 && xr.bottom <= innerHeight; } }
      return out; }, name);
    const floating = () => ev(() => __walk.windows().filter(r => !r.root.closest('#dock') && !r.root.matches('#dock, #dock-grip') && r.root.querySelector('.vp2-analog-head, .dbgwin-head')).map(r => { const h = r.root.querySelector('.vp2-analog-head, .dbgwin-head').getBoundingClientRect(); return { name: r.name, lane: r.lane, x: h.left, y: h.top, w: h.width, h: h.height }; }));
    const strip = new Set(); const judge = (name, lane, how, at) => { const bad = [], pics = [];
      for (const a of at) { const L = a.l, sz = `${a.s[0]} x ${a.s[1]}`;
        if (!L.win) { bad.push(`at ${sz} the window is gone`); continue; }
        if (!L.reach) bad.push(`at ${sz} its title bar is at ${L.win.hx},${L.win.hy}: out of reach`);
        else if (L.close === false) strip.add(name);       // (a strip of its title bar is kept on the page and its Close button is not: the same as a window a person drags half off the page - no fault, counted in the notes)
        if (L.sh > L.vh + 1 || L.sw > L.vw + 1) bad.push(`at ${sz} the page itself scrolls (${L.sw} x ${L.sh})`);
        if (a.pic) pics.push(a.pic); }
      rows.push({ lane, win: name, what: `${how}: the page made ${at.map(a => a.s.join(' x ')).join(', ')} - its title bar stays in reach and the page does not scroll`, fault: bad.length ? few(bad, 4) : '', pic: bad.length ? pics[0] : '' }); };

    // 1. the plain page
    if (!ONLY || 'page'.includes(ONLY)) { await W.shutAll(S); const at = [];
      for (const s of [BIG, ...SIZES]) { await size(s); at.push({ s, l: await look() }); }
      const bad = []; let p = '';
      for (const a of at) { const sz = `${a.s[0]} x ${a.s[1]}`; if (a.l.sh > a.l.vh + 1 || a.l.sw > a.l.vw + 1) { bad.push(`at ${sz} the page itself scrolls (${a.l.sw} x ${a.l.sh}; the top bar is ${a.l.bar} px high)`); if (!p) { await size(a.s); p = await pic('page_' + a.s[0]); } } else if (a.l.code != null && a.l.code < 300) bad.push(`at ${sz} the code is ${a.l.code} px wide`); }
      rows.push({ lane: 6, win: 'page', what: `the plain page at 1920 x 1080, 1366 x 640, 1280 x 590 and 1024 x 700: it does not scroll, and the code keeps 300 px (top bar ${at.map(a => a.l.bar).join(' / ')} px high; code ${at.map(a => a.l.code).join(' / ')} px wide)`, fault: few(bad, 4), pic: p });
      await size(BIG); }

    // 2. every floating window, dragged far right and low, then left where it opens
    for (const sc of await W.allScenes(S)) {
      if (ONLY && !sc.name.toLowerCase().includes(ONLY)) continue;
      if (/^(page|dock)$/i.test(sc.name)) continue;
      await size(BIG); await W.shutAll(S);
      let ok = false; try { ok = await sc.enter(); } catch (e) { log.push(sc.name + ': enter failed: ' + e.message.slice(0, 100)); }
      if (!ok) { try { await sc.leave(); } catch {} continue; }
      await page.mouse.move(3, 3); await page.waitForTimeout(250);
      const F = await floating(), t = F.find(f => f.name === sc.name) || F[F.length - 1];
      if (!t) { try { await sc.leave(); } catch {} continue; }
      for (const how of ['left where it opens', 'dragged to the far right and low']) {
        if (how[0] === 'd') { const f = (await floating()).find(f => f.name === t.name); if (!f) break; const x = f.x + 40, y = f.y + f.h / 2, tx = BIG[0] - 30, ty = BIG[1] - 30;
          await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move((x + tx) / 2, (y + ty) / 2, { steps: 5 }); await page.mouse.move(tx, ty, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(200); }
        const at = [];
        for (const s of SIZES) { await size(s); const l = await look(t.name), a = { s, l }; if (!l.win || !l.reach || l.sh > l.vh + 1) a.pic = await pic(t.name + '_' + s[0]); at.push(a); }
        judge(t.name, t.lane, how, at);
        await size(BIG); }
      // ... and shut while it is far right and low, the page made smaller, and opened again: does it come back where it can be reached?
      { const f = (await floating()).find(f => f.name === t.name);
        if (f) { try { await sc.leave(); } catch {} await W.shutAll(S); await size(SIZES[0]); let ok2 = false; try { ok2 = await sc.enter(); } catch {} await page.waitForTimeout(250);
          if (ok2) { const l = await look(t.name), a = { s: SIZES[0], l }; if (!l.win || !l.reach || l.sh > l.vh + 1) a.pic = await pic(t.name + '_again'); if (l.win) judge(t.name, t.lane, 'dragged to the far right and low at 1920 x 1080, shut, and opened again when', [a]); }
          await size(BIG); } }
      try { await sc.leave(); } catch {}
    }
    if (strip.size) log.push(`pulled back to a strip: with the page made smaller, ${strip.size} windows that stood far right keep a strip of the title bar on the page (60 px) and their Close button off it - ${[...strip].slice(0, 5).join(', ')} ...`);

    // 2b. hidden while the page is made smaller (the walk's seed 10022): the window stands far right, the Virtual chip's side is
    //     turned off by its VIRTUAL cap - its windows go with it - the page is made 1366 x 640, and the cap brings them back. Where?
    if (chip !== 'real' && (!ONLY || 'hidden'.includes(ONLY))) { let tried = 0;
      const cap = () => ev(() => { const c = [...document.querySelectorAll('#toolbar span.cap')].find(c => /VIRTUAL/.test(c.textContent)); if (!c) return null; const q = c.getBoundingClientRect(); return q.width ? { x: q.left + q.width / 2, y: q.top + q.height / 2, off: c.classList.contains('off') } : null; });
      const capTo = async on => { const c = await cap(); if (!c) return false; if (c.off === on) { await page.mouse.click(c.x, c.y); await page.waitForTimeout(350); } return true; };
      for (const sc of await W.allScenes(S)) {
        if (/^(page|dock)$/i.test(sc.name)) continue;
        await size(BIG); if (!(await capTo(true))) { log.push('hidden: no VIRTUAL cap in the top bar'); break; } await W.shutAll(S);
        let ok = false; try { ok = await sc.enter(); } catch {}
        if (!ok) { try { await sc.leave(); } catch {} continue; }
        await page.mouse.move(3, 3); await page.waitForTimeout(250);
        const F = await floating(), t = F.find(f => f.name === sc.name) || F[F.length - 1];
        if (!t) { try { await sc.leave(); } catch {} continue; }
        const x = t.x + 40, y = t.y + t.h / 2, tx = BIG[0] - 30, ty = 420;
        await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move((x + tx) / 2, (y + ty) / 2, { steps: 5 }); await page.mouse.move(tx, ty, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(200);
        await capTo(false);
        if ((await floating()).some(f => f.name === t.name)) { await capTo(true); try { await sc.leave(); } catch {} continue; }       // (it does not go with the chip: not the chip's window)
        await size(SIZES[0]); await capTo(true);
        const l = await look(t.name), a = { s: SIZES[0], l }; tried++;
        if (!l.win) log.push(`hidden: ${t.name} did not come back with the cap`);
        else { if (!l.reach || l.sh > l.vh + 1) a.pic = await pic(t.name + '_hidden'); judge(t.name, t.lane, 'dragged to the far right at 1920 x 1080, hidden with the Virtual chip (its VIRTUAL cap pressed), and shown again by the cap after', [a]); }
        await size(BIG); try { await sc.leave(); } catch {} }
      await capTo(true);
      if (!tried) log.push('hidden: no window went away with the VIRTUAL cap'); }

    // 3. the dock made wide, then the page made smaller
    if (!ONLY || 'dock'.includes(ONLY)) { await size(BIG); await W.shutAll(S);
      const g = await ev(() => { const d = document.getElementById('dock'), gr = document.getElementById('dock-grip'); if (!d || !gr) return null; const q = gr.getBoundingClientRect(), dq = d.getBoundingClientRect(); return q.width > 0 && dq.width > 2 ? { x: q.left + q.width / 2, y: q.top + q.height / 2, dw: dq.width } : null; });
      if (!g) log.push('dock: no dock or no divider shown with every window shut');
      else { await page.mouse.move(g.x, g.y); await page.mouse.down(); await page.mouse.move(900, g.y, { steps: 6 }); await page.mouse.move(400, g.y, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(300);
        const big = await look(), at = [], bad = []; let p = '';
        for (const s of SIZES) { await size(s); const l = await look(); at.push({ s, l }); const sz = `${s[0]} x ${s[1]}`;
          if (l.sh > l.vh + 1 || l.sw > l.vw + 1) bad.push(`at ${sz} the page itself scrolls (${l.sw} x ${l.sh}; the top bar is ${l.bar} px high)`);
          if (l.code != null && l.code < 300) bad.push(`at ${sz} the code is left ${l.code} px wide beside a dock of ${l.dock} px`);
          if (bad.length && !p) p = await pic('dock_' + s[0]); }
        rows.push({ lane: 6, win: 'dock', what: `the dock dragged wide at 1920 x 1080 (${g.dw} px -> ${big.dock} px, the code ${big.code} px), then the page made smaller: the code keeps 300 px and the page does not scroll (dock ${at.map(a => a.l.dock).join(' / ')} px; code ${at.map(a => a.l.code).join(' / ')} px)`, fault: few(bad, 4), pic: p });
        await size(BIG); } }

    // 4. the bottom panel's divider dragged down to its stop and up to its stop: the page itself never scrolls
    if (!ONLY || 'divider'.includes(ONLY)) { await size(BIG); await W.shutAll(S); const bad = []; let p = '', seen = [];
      const grip = () => ev(() => { const g = document.getElementById('bp-resize'), q = g && g.getBoundingClientRect(), de = document.documentElement; return { g: q && q.width > 0 ? [q.left + q.width / 2, q.top + q.height / 2] : null, sh: de.scrollHeight, vh: innerHeight }; });
      for (const s of [BIG, SIZES[1]]) { await size(s);
        for (const to of [s[1] - 5, 5, s[1] - 5]) { const l = await grip(); if (!l.g) { log.push('divider: no bottom panel divider shown'); break; }
          await page.mouse.move(l.g[0], l.g[1]); await page.mouse.down(); await page.mouse.move(l.g[0] + 10, (l.g[1] + to) / 2, { steps: 4 }); await page.mouse.move(l.g[0] + 10, to, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(300);
          const m = await grip(); seen.push(Math.round(m.g ? m.g[1] : -1));
          if (m.sh > m.vh + 1) { bad.push(`at ${s[0]} x ${s[1]}, the divider dragged ${to > 100 ? 'down' : 'up'} to its stop (y ${Math.round(m.g[1])}): the page itself scrolls, ${m.sh} px in ${m.vh}`); if (!p) p = await pic('divider_' + s[0]); } } }
      rows.push({ lane: 3, win: chip === 'real' ? 'bottom panel (real P1)' : 'bottom panel', what: `the bottom panel's divider dragged down to its stop, up to its stop and down again, at 1920 x 1080 and 1280 x 590: the page itself never scrolls (the divider came to rest at y ${seen.join(', ')})`, fault: few(bad, 4), pic: p });
      await size(BIG); }

    const st = { chip, checks: rows.length, hold: rows.filter(r => !r.fault).length };
    fs.writeFileSync(path.join(W.OUT, `resize-${chip}.json`), JSON.stringify({ chip, when: new Date().toISOString(), rows, log, errs: S.errs || [], cons: S.cons || [] }, null, 1));
    console.log(`== ${chip}: ${st.hold} of ${st.checks} hold`); for (const r of rows.filter(r => r.fault)) console.log(`  [${r.lane}] ${r.win} | ${r.what.slice(0, 40)} => ${r.fault}`); for (const l of log) console.log('  note: ' + l);
    await S.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
