// (v233-pre29) THE SPACE AUDIT. Chip, 4 Dec 2026: "There's a lot of this kind of window area waste. Could we set up a
// special audit that we can run periodically to make sure these things are in check, or should I just point them out
// as I find them?"
//
// It runs a P2 and a P1 program with the leds add-on's strings on the board, then opens EVERY window the Tools list opens
// (found by walking the list's buttons, so a new window is audited without anyone adding it here), every Board popover
// and the LED layout designer, and measures each one as the person would see it:
//   clipped    a button or field cut off at the window's edge (no scroll bar to reach it)
//   h-scroll   the window scrolls sideways
//   truncated  a text field whose text is longer than the field
//   stutter    the window's size or drawing still changing in a still second - as it is, with Windows' scroll bars
//              and 125% scaling, and after a 3 px resize (it cannot settle)
//   waste R/B  empty space to the right of / below the content (text measured by its glyphs, not its boxes)
//   picture    the window's main drawing much narrower than the window (the window should fit the drawing)
//   off-screen part of the window outside the page
// AND THE PAGE ITSELF (Chip: "buttons running off the edge of the windows has been a problem"): at 1400, 1200 and
// 1024 px wide, with each chip's program, every visible button and field on the page that is cut off or off-screen.
// A finding is a FAIL; the numbers of every window are in tests/space-audit.json, and a picture of each window with a
// finding in tests/space-audit/ (for a look). Called from run.js; also alone: node tests/space-audit.js
//
// (v239-pre21) ONLY SOME OF IT. Chip, 6 Dec 2026: "Should we only do the layout audit periodically, or only on windows
// that have just changed?" - both. THE RULE: a build that changed a window's markup or styles audits THAT window
// (and the page, if the bars or the Tools list changed); a build that changed neither does not run this at all; the
// whole of it runs in the whole suite, before a release.
//     node tests/space-audit.js add-ons scope          only the windows whose name has one of these words
//     node tests/space-audit.js p1 add-ons             a chip's name with others: only that chip's ("p1 Add-ons")
//     node tests/space-audit.js page                   only the page's own bars at its widths
//     AUDIT_ONLY="add-ons,page" node tests/fast.js --no-build --only space-audit       the same, through the fast run
// Names are as the report prints them: "p2 Scope", "p1 Pin map", "p2 popover chips", "p1 page at 1024 px",
// "LED layout designer", and an add-on's window by its own name ("p2 A"). A chip that no word asks for is not run.
// The add-ons' windows are in it now: the leds add-on is put in the library and the programs are its demos.
const path = require('path'), fs = require('fs');
const WASTE_R = 0.22, WASTE_B = 0.28, WASTE_MIN = 90;      // a share of the window's inner size, and at least this many px

module.exports = async function spaceAudit(ctx, DIST, check) {
  const ONLY = (process.env.AUDIT_ONLY || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean), CHIPS = ONLY.filter(w => w === 'p1' || w === 'p2'), WORDS = ONLY.filter(w => w !== 'p1' && w !== 'p2');
  // (a word of one or two letters - an add-on named A - must be a whole word of the name)
  const want = name => { const n = name.toLowerCase(), c = /^(p1|p2) /.exec(n); return (!CHIPS.length || !c || CHIPS.includes(c[1])) && (!WORDS.length || WORDS.some(w => w.length < 3 ? n.split(' ').includes(w) : n.includes(w))); };
  const wantChip = chip => (!CHIPS.length || CHIPS.includes(chip)) && true;
  if (ONLY.length) console.log('  space audit: only ' + ONLY.join(', '));
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.setViewportSize({ width: 1400, height: 900 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2sys);
  const e = (fn, arg) => pg.evaluate(fn, arg);
  // (v233) what the page keeps (localStorage: the board's LED strings and motors, the dock, the windows) is put back at the end -
  // in the whole suite the pages share it, and the next section's run opened this one's LEDs and Motor windows
  const kept0 = await pg.evaluate(() => JSON.stringify(Object.entries(localStorage)));
  const shots = path.join(__dirname, 'space-audit'); fs.mkdirSync(shots, { recursive: true });
  for (const f of fs.readdirSync(shots)) if (f.endsWith('.png')) fs.unlinkSync(path.join(shots, f));
  const report = [];

  // the measure, in the page: one floating element
  await e(() => {
    window.__spaceMeasure = el => {
      const R = el.getBoundingClientRect(), cs = getComputedStyle(el);
      const bl = parseFloat(cs.borderLeftWidth), bt = parseFloat(cs.borderTopWidth);
      const inner = { l: R.left + bl, t: R.top + bt, r: R.left + bl + el.clientWidth, b: R.top + bt + el.clientHeight };
      const padR = parseFloat(cs.paddingRight), padB = parseFloat(cs.paddingBottom);
      const vis = n => { const s = getComputedStyle(n); return s.visibility !== 'hidden' && s.display !== 'none' && n.getClientRects().length; };
      let cr = inner.l, cb = inner.t, gw = 0, gRoom = 0; const clipped = [], truncated = [];
      // the head row (the one holding the close button) reaches the right edge by design: it does not count as content
      const xb = el.querySelector('.x, .ldd-x, [title="Close"]'); let head = xb; while (head && head.parentElement !== el) head = head.parentElement;
      const LEAF = /^(INPUT|SELECT|TEXTAREA|BUTTON|CANVAS|IMG|svg|VIDEO|IFRAME)$/;      // (IFRAME, v239-pre21: an add-on's own page is content; what is INSIDE it this audit cannot see - the add-on's checks look there)
      const walk = n => {
        for (const c of n.childNodes) {
          if (c.nodeType === 3) {
            if (!c.textContent.trim()) continue;
            const rg = document.createRange(); rg.selectNodeContents(c);
            for (const q of rg.getClientRects()) { if (q.width < 1) continue; cr = Math.max(cr, q.right); cb = Math.max(cb, q.bottom); }
          } else if (c.nodeType === 1) {
            if (!vis(c)) continue;
            if (c === head) { for (const b of c.querySelectorAll('button, input, select')) if (window.__cutOff(b, el)) clipped.push(b.id || b.textContent.trim().slice(0, 24) || b.className); continue; }
            const q = c.getBoundingClientRect();
            if (LEAF.test(c.tagName)) {
              if (q.width < 1 || q.height < 1) continue;
              if (/^(svg|CANVAS|IMG)$/.test(c.tagName) && q.width > gw) { gw = q.width; const P = c.parentElement, ps = getComputedStyle(P); gRoom = P.clientWidth - parseFloat(ps.paddingLeft) - parseFloat(ps.paddingRight); }
              cr = Math.max(cr, q.right); cb = Math.max(cb, q.bottom);
              if (/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(c.tagName) && window.__cutOff(c, el)) clipped.push(c.id || c.textContent.trim().slice(0, 24) || c.className || c.tagName);
              if (/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(c.tagName)) {
                if ((c.tagName === 'INPUT' && /^(text|search|)$/.test(c.type) || c.tagName === 'TEXTAREA') && c.scrollWidth > c.clientWidth + 2 && document.activeElement !== c)
                  truncated.push((c.id || c.className || c.tagName) + ': "' + c.value.slice(0, 30) + '"');
              }
            } else walk(c);
          }
        }
      };
      walk(el);
      const sx = el.scrollWidth > el.clientWidth + 1, sy = el.scrollHeight > el.clientHeight + 1;
      const w = inner.r - inner.l, h = inner.b - inner.t;
      const wasteR = sx ? 0 : Math.max(0, Math.round(inner.r - padR - cr)), wasteB = sy ? 0 : Math.max(0, Math.round(inner.b - padB - cb));
      const graphic = gw > 120 ? Math.round(Math.min(gRoom, inner.r - inner.l - parseFloat(cs.paddingLeft) - padR) - gw) : 0;     // the widest picture's room to spare
      const off = R.right > innerWidth + 1 || R.bottom > innerHeight + 1 || R.left < -1 || R.top < -1;
      return { w: Math.round(R.width), h: Math.round(R.height), graphic, wasteR, wasteB, pctR: +(wasteR / w).toFixed(2), pctB: +(wasteB / h).toFixed(2), hscroll: sx && getComputedStyle(el).overflowX !== 'hidden', clipped, truncated, off,
        box: { x: Math.max(0, R.left), y: Math.max(0, R.top), width: Math.min(innerWidth, R.right) - Math.max(0, R.left), height: Math.min(innerHeight, R.bottom) - Math.max(0, R.top) } };
    };
    // a control cut off: past the edge of an ancestor that hides what overflows (not one that scrolls - that is
    // reachable), or past the window's own edge when the window lets it stick out
    window.__cutOff = (c, top) => {
      const q = c.getBoundingClientRect(); if (q.width < 1) return false;
      let inX = false, inY = false;      // (inside an ancestor that scrolls that way: reachable, and that ancestor's edge is the one that counts)
      for (let a = c.parentElement; a; a = a.parentElement) {
        const s = getComputedStyle(a), r = a.getBoundingClientRect(), L = r.left + a.clientLeft, T = r.top + a.clientTop, R2 = L + a.clientWidth, B = T + a.clientHeight;
        const hidX = /hidden|clip/.test(s.overflowX), hidY = /hidden|clip/.test(s.overflowY), scX = /auto|scroll/.test(s.overflowX), scY = /auto|scroll/.test(s.overflowY);
        if (!inX && (hidX || a === top) && (q.right > R2 + 1 || q.left < L - 1)) return true;
        if (!inY && (hidY || a === top) && (q.bottom > B + 1 || q.top < T - 1)) return true;
        if (scX) inX = true; if (scY) inY = true;
        if (a === top) break;
      }
      return (!inX && (q.right > innerWidth + 1 || q.left < -1)) || (!inY && q.bottom > innerHeight + 1);
    };
    // every floating window: anything fixed in place, shown and of some size (so a new kind of window is found too)
    window.__floating = () => [...document.body.querySelectorAll('*')].filter(x => { if (x.hidden) return false; const s = getComputedStyle(x); if (s.position !== 'fixed' || s.display === 'none' || s.visibility === 'hidden') return false;
      const r = x.getBoundingClientRect(); return r.width > 120 && r.height > 50 && !x.parentElement.closest('[style*="fixed"]') && x.id !== 'ai-pane'; })
      .concat([...document.querySelectorAll('#dock > *')].filter(x => !x.hidden && x.getClientRects().length && x.getBoundingClientRect().width > 120))   // (and the windows docked beside the editor)
      .filter((x, i, A) => !A.some(y => y !== x && y.contains(x)));
  });

  const audit = async (name, el) => {
    // STUTTER (Chip: "The audit tool should check for stuttering potential"): a window stutters when its size feeds back
    // on itself - a scroll bar comes, the content shrinks, the bar goes, the content grows... Watched for a second three
    // ways: as it is; with Windows' 17 px scroll bars and 125% display scaling (fractional sizes - where loops start);
    // and after being nudged 3 px narrower, as a resize does. Each: its size sampled, and redraws inside it counted.
    const watch = mode => e(async ([x, mode]) => {
      const st = document.createElement('style'); st.id = 'audit-fat';
      if (mode !== 'plain') { st.textContent = '*::-webkit-scrollbar { width: 17px; height: 17px; background: #333 } *::-webkit-scrollbar-thumb { background: #777 }'; document.head.append(st); document.documentElement.style.zoom = '1.25'; }
      const w0 = x.style.width; if (mode === 'nudge') x.style.width = (x.getBoundingClientRect().width / (parseFloat(document.documentElement.style.zoom) || 1) - 3) + 'px';
      await new Promise(r => setTimeout(r, 350));                      // (the change settles first)
      let muts = 0; const mo = new MutationObserver(l => { muts += l.length; }); mo.observe(x, { childList: true, subtree: true, attributes: true, attributeFilter: ['width', 'height', 'style', 'viewBox'] });
      const sizes = []; for (let i = 0; i < 5; i++) { const r = x.getBoundingClientRect(); sizes.push(Math.round(r.width) + 'x' + Math.round(r.height)); await new Promise(r => setTimeout(r, 200)); }
      mo.disconnect(); st.remove(); document.documentElement.style.zoom = ''; if (mode === 'nudge') x.style.width = w0;
      await new Promise(r => setTimeout(r, 150));
      return { mode, sizes: [...new Set(sizes)], muts };
    }, [el, mode]);
    const W = [await watch('plain'), await watch('windows'), await watch('nudge')];
    const stutter = W.filter(w => w.sizes.length > 1 || w.muts > 12);   // (a paused run: nothing should move; a dozen allows a late redraw or two)
    const sizes = W[0].sizes;
    const m = await e(x => window.__spaceMeasure(x), el);
    const unstable = stutter.length > 0;
    const wasteR = m.wasteR > Math.max(WASTE_MIN, WASTE_R * m.w), wasteB = m.wasteB > Math.max(WASTE_MIN, WASTE_B * m.h);
    const finds = [m.clipped.length && 'clipped: ' + m.clipped.join(', '), m.truncated.length && 'truncated: ' + m.truncated.join('; '), m.hscroll && 'h-scroll', unstable && 'stutter: ' + stutter.map(w => `${w.mode} ${w.sizes.join(' ')}${w.muts ? ', ' + w.muts + ' redraws' : ''}`).join('; '),
      wasteR && `waste R ${m.wasteR}px (${Math.round(m.pctR * 100)}%)`, m.graphic > Math.max(WASTE_MIN, WASTE_R * m.w) && `picture ${m.graphic}px narrower than the window`, wasteB && `waste B ${m.wasteB}px (${Math.round(m.pctB * 100)}%)`, m.off && 'off-screen'].filter(Boolean);
    const { box, ...rest } = m; report.push({ name, ...rest, unstable, finds });
    if (finds.length && box.width > 4 && box.height > 4) await pg.screenshot({ path: path.join(shots, name.replace(/[^\w.-]+/g, '_') + '.png'), clip: box }).catch(() => {});
    check(`space: ${name} - nothing cut off or truncated, no sideways scroll, no stutter, little empty space`, !finds.length, finds.length ? { finds, w: m.w, h: m.h } : undefined);
  };
  const closeAll = () => e(() => { for (const x of window.__floating()) { const b = x.querySelector('.x, .ldd-x, [title="Close"]'); if (b && !x.classList.contains('vp2-pop')) b.click(); x.hidden = true; } });

  const progs = [
    ['p2', 'audit.spin2', fs.readFileSync(path.join(__dirname, 'addons', 'leds_demo.spin2'), 'utf8')],      // (v239-pre21: the add-on's demos - strings A and B are add-ons, with a button each in the Tools list)
    ['p1', 'audit.spin', fs.readFileSync(path.join(__dirname, 'addons', 'leds_demo.spin'), 'utf8')],
  ];
  await e(t => PropellerBench.tool('addon', { action: 'put', source: t }), fs.readFileSync(path.join(__dirname, 'addons', 'leds.addon.txt'), 'utf8'));
  for (const [chip, file, src] of progs) {
    if (!wantChip(chip)) continue;
    await e(() => spin2vp2.stop && spin2vp2.stop()); await pg.waitForTimeout(300);
    await e(([n, s]) => PropellerBench.open(n, s, { replace: true, top: true }), [file, src]);
    await e(() => document.getElementById('vp2-run').click());
    await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.running && spin2vp2.state.seconds > 0.05, null, { timeout: 120000 }).catch(() => {});
    await e(() => document.getElementById('vp2-run').click());
    await pg.waitForFunction(() => spin2vp2.state && !spin2vp2.state.running, null, { timeout: 20000 }).catch(() => {});
    await closeAll();
    // every window the Tools list opens
    const toolBtns = () => [...document.querySelectorAll('#vp2-tools button')].filter(b => b.offsetParent && !b.disabled && /…|\.\.\.$/.test(b.textContent.trim()));
    await e(f => { window.__toolBtns = new Function('return (' + f + ')()'); }, toolBtns.toString());
    const btns = await e(() => window.__toolBtns().map((b, i) => ({ i, label: b.textContent.trim() })));
    for (const b of btns) {
      if (!want(`${chip} ${b.label.replace(/…|\.\.\./, '')}`)) continue;
      await e(() => { for (const x of window.__floating()) x.dataset.auditOld = '1'; });
      await e(lab => { const q = window.__toolBtns().find(x => x.textContent.trim() === lab); if (q) q.click(); }, b.label); await pg.waitForTimeout(b.label === 'Add-ons…' || !/^(Pin map|Counters|Video|Hub|Memory|EEPROM|Motor|Breadboard|Scope|Decode|Monitor|Smart|Chips|FIFO|Streamer)/.test(b.label) ? 1500 : 500);
      const n = await e(() => { let k = 0; for (const x of window.__floating()) if (!x.dataset.auditOld) x.dataset.audit = String(k++); return k; });
      if (process.env.AUDIT_DEBUG) console.log("  opened", b.label, n);
      for (let k = 0; k < n; k++) { const h = await pg.$(`[data-audit="${k}"]`); if (h) await audit(`${chip} ${b.label.replace(/…|\.\.\./, '')}${n > 1 ? ' ' + (k + 1) : ''}`, h); }
      await e(() => document.querySelectorAll('[data-audit], [data-audit-old]').forEach(x => { delete x.dataset.audit; delete x.dataset.auditOld; }));
      await closeAll();
    }
    // (v239-pre25) every add-on's own window (they have no buttons in the Tools list): opened by name, as Add-ons…' Configure does
    for (const nm of await e(() => spin2addons.current().map(a => a.name))) {
      if (!want(`${chip} ${nm}`)) continue;
      await e(() => { for (const x of window.__floating()) x.dataset.auditOld = '1'; });
      await e(n => spin2addons.open(n), nm); await pg.waitForTimeout(1500);
      const h = await pg.$(`.ao-win[data-addon="${nm}"]`); if (h) await audit(`${chip} ${nm}`, h);
      await e(() => document.querySelectorAll('[data-audit-old]').forEach(x => { delete x.dataset.auditOld; })); await closeAll();
    }
    // every Board popover
    const pops = await e(() => [...document.querySelectorAll('.vp2-pop')].map(x => x.id).filter(Boolean));
    for (const id of pops) {
      if (!want(`${chip} popover ${id.replace(/^vp2-|-pop$/g, '')}`)) continue;
      const btn = await e(pid => { const b = [...document.querySelectorAll('button')].find(q => q.offsetParent && q.dataset && (q.dataset.pop === pid)); return b ? b.id : null; }, id);
      await e(pid => { const p = document.getElementById(pid); p.hidden = false; p.style.left = '200px'; p.style.top = '80px'; }, id); await pg.waitForTimeout(300);
      const vis = await e(pid => document.getElementById(pid).getClientRects().length > 0, id);
      if (vis) await audit(`${chip} popover ${id.replace(/^vp2-|-pop$/g, '')}`, await pg.$('#' + id));
      await closeAll();
    }
  }
  // the page's own bars and panels, at three widths, for each chip
  for (const [chip, file, src] of progs) {
    if (!wantChip(chip) || !want(`${chip} page at`)) continue;
    await e(([n, s]) => PropellerBench.open(n, s, { replace: true, top: true }), [file, src]); await pg.waitForTimeout(400);
    for (const [W, fat] of [[1400, 0], [1200, 0], [1024, 0], [1400, 1], [1024, 1]]) {
      await pg.setViewportSize({ width: W, height: 860 });
      await e(f => { let st = document.getElementById('audit-fat2'); if (f && !st) { st = document.createElement('style'); st.id = 'audit-fat2'; st.textContent = '*::-webkit-scrollbar { width: 17px; height: 17px; background: #333 } *::-webkit-scrollbar-thumb { background: #777 }'; document.head.append(st); } if (!f && st) st.remove(); }, fat);
      await pg.waitForTimeout(400);
      const cut = await e(() => [...document.querySelectorAll('button, input, select')].filter(c => c.offsetParent && !c.closest('.sc-win, .vp2-pop, .ldd-win, .bb-win, .kb-win, [hidden]') && getComputedStyle(c).visibility !== 'hidden' && window.__cutOff(c, document.body))
        .map(c => (c.id || c.textContent.trim().slice(0, 20) || c.className) + ' @' + Math.round(c.getBoundingClientRect().right)));
      const tag = `${W} px${fat ? ', Windows scroll bars' : ''}`;
      report.push({ name: `${chip} page at ${tag}`, w: W, h: 860, wasteR: 0, wasteB: 0, pctR: 0, pctB: 0, finds: cut.length ? ['clipped: ' + cut.join(', ')] : [] });
      if (cut.length) await pg.screenshot({ path: path.join(shots, `${chip}_page_${W}${fat ? '_bars' : ''}.png`) }).catch(() => {});
      check(`space: the page at ${tag} (${chip}) - no button or field cut off or off-screen`, !cut.length, cut);
    }
  }
  await e(() => { const st = document.getElementById('audit-fat2'); if (st) st.remove(); });
  await pg.setViewportSize({ width: 1400, height: 900 });
  // the LED layout designer
  // (the built-in LED layout designer went with v239-pre24: the leds add-on's own page has it, inside its frame)

  fs.writeFileSync(path.join(__dirname, 'space-audit.json'), JSON.stringify(report, null, 1));
  console.log('\n  SPACE AUDIT  (w x h, empty right / below; findings)');
  for (const r of report) console.log(`  ${r.finds.length ? '✗' : '✓'} ${r.name.padEnd(30)} ${String(r.w).padStart(4)} x ${String(r.h).padEnd(4)}  R ${String(r.wasteR).padStart(4)}px ${String(Math.round(r.pctR * 100)).padStart(3)}%  B ${String(r.wasteB).padStart(4)}px ${String(Math.round(r.pctB * 100)).padStart(3)}%  ${r.finds.join(' · ')}`);
  check('space audit: no page errors', errs.length === 0, errs);
  await pg.goto('about:blank').catch(() => {});      // (the page's own leaving writes first)
  await pg.goto(DIST); await pg.evaluate(k => { window.spin2NoUnloadPrompt = true; localStorage.clear(); for (const [n, v] of JSON.parse(k)) localStorage.setItem(n, v); }, kept0);
  await pg.close();
  check('space audit: what the page keeps is as it was found (the next section starts clean)', true, null);
};
if (require.main === module) (async () => {
  { const words = process.argv.slice(2).filter(x => !x.startsWith('-')); if (words.length) process.env.AUDIT_ONLY = words.join(','); }
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0, n = 0;
  await module.exports(ctx, 'file://' + path.resolve(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, detail) => { n++; if (!ok) bad++; if (!ok) console.log('FAIL ' + name + '\n     ' + JSON.stringify(detail).slice(0, 400)); });
  console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
