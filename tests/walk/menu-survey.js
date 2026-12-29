// LANE 7: THE MENU SURVEY (rule C: "a right click gives the menu of what is under the pointer"; docs/GESTURES.md, Q3:
// THE BROWSER'S OWN MENU NEVER COMES UP ON THE APP - a right click gives nothing, or the thing's own menu, never half a menu).
// In every window and part of the page (the scenes of tests/walk/lib.js) one of each KIND of thing - every sort of
// button, field, row, chip, tab, handle, picture, and the window's own ground - is right-clicked with the real mouse:
//   browser   was the page's contextmenu event refused (preventDefault)? If not, the browser's menu would have come
//   menu      what came up of the app's own (a menu, a pop-up, a box); is it WHOLE on the page; does Esc shut it
//     node tests/walk/menu-survey.js [p2] [p1] [real] [--only WORD]     -> tests/walk/out/menus-<chip>.json and pictures
// (the report prints its rows with the keys survey's, under rule C)
const path = require('path'), fs = require('fs'), W = require('./lib');
const args = process.argv.slice(2), chips = args.filter(a => /^(p2|p1|real)$/.test(a)), ONLY = args.includes('--only') ? (args[args.indexOf('--only') + 1] || '').toLowerCase() : '';
const few = (a, n = 6) => a.slice(0, n).join('; ') + (a.length > n ? ` ... (${a.length} in all)` : '');
(async () => {
  for (const chip of chips.length ? chips : ['p2', 'p1', 'real']) {
    const rows = [], dir = path.join(W.OUT, 'menus-' + chip); fs.mkdirSync(dir, { recursive: true });
    const S = await W.open({ chip }), st = await W.start(S), { page, ev } = S, wait = ms => page.waitForTimeout(ms); console.log(`\n== ${chip}: ${JSON.stringify(st)}`);
    let nPic = 0; const seen = new Set(), tally = new Map();
    await ev(() => { window.__cm = null; window.addEventListener('contextmenu', e => { const rec = window.__cm = { t: __walk.say(e.target), prevented: e.defaultPrevented }; setTimeout(() => { rec.prevented = e.defaultPrevented; }, 0); }, false); });
    const MENUS = '.tb-menu-pop, .tab-menu, .name-menu, .bb-menu, .cpath-pop, .share-pop, .vp2-source, .vp2-pop, .bench-pick, .ui-ask, .s2e-menu, .ctx-menu, [class*="-menu"]:not(.tb-menu):not(.tb-menu-btn):not(.tb-menu-h), [role=menu]';
    const shown = () => ev(sel => [...document.querySelectorAll(sel)].filter(__walk.vis).map(e => { const r = e.getBoundingClientRect(); return { say: __walk.say(e), text: e.innerText.replace(/\s+/g, ' ').trim().slice(0, 50), whole: r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, box: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] }; }), MENUS);
    const things = () => ev(() => { const out = []; for (const t of __walk.targets(document.body)) { if (t.hidden || t.under || t.w < 4 || t.h < 4 || t.x < 0 || t.y < 0 || t.x + t.w > innerWidth || t.y + t.h > innerHeight) continue; if (t.faults.some(f => f.f === 'covered')) continue; out.push({ win: t.win, lane: t.shared ? -1 : t.lane, what: t.what, kind: t.kind, text: t.text, x: t.x + t.w / 2, y: t.y + t.h / 2 }); }
      // the ground of each window and part: a spot of it that is no target
      for (const r of __walk.regions()) { const q = r.root.getBoundingClientRect(); for (let k = 1; k < 9; k++) { const x = q.left + q.width * (k % 3 + 1) / 4, y = q.top + q.height * ((k / 3 | 0) + 1) / 4; if (x < 1 || y < 1 || x > innerWidth - 1 || y > innerHeight - 1) continue; const h = document.elementFromPoint(x, y); if (!h || __walk.regionOf(h).root !== r.root) continue; let tgt = false; for (let a = h; a && a !== r.root; a = a.parentElement) if (a.matches('button, a[href], select, input, textarea, label, [role=button], [data-cmd], [data-sw]') || __walk.own(a).length) { tgt = true; break; } if (tgt) continue; out.push({ win: r.name, lane: r.lane, what: 'its ground (' + __walk.say(h).replace(/#[\w-]+/, '') + ')', kind: 'ground', text: '', x, y }); break; } }
      return out; });
    const add = async (lane, win, what, ok, fault, clip) => { const r = { lane, win, rule: 'C', what, fault: ok ? '' : String(fault) }; if (!ok) { r.pic = `menus-${chip}-${String(++nPic).padStart(2, '0')}.png`; await W.shot(S, path.join(dir, r.pic), clip || undefined); } rows.push(r); console.log(`  ${ok ? 'ok  ' : 'FAIL'} [${lane}] ${win}: ${what}${ok ? '' : '  ->  ' + r.fault}`); };
    for (const sc of await W.allScenes(S)) {
      if (ONLY && !sc.name.toLowerCase().includes(ONLY)) continue; if (/^(menu |tab menu|box |Comment)/.test(sc.name)) continue;
      let ok = false; try { ok = await sc.enter(); } catch (e) {} if (!ok) { try { await sc.leave(); } catch {} continue; }
      await page.mouse.move(3, 3); await wait(250);
      const T = await things(); if (!Array.isArray(T)) { await sc.leave().catch(() => {}); continue; }
      for (const t of T) { const key = t.win + '|' + t.kind + '|' + t.what.replace(/#[\w-]+/, '').replace(/\.(on|sel|off|na|hot|lit|live|paused|top|docked|open|cur|path|last|here)\b/g, '').replace(/\d+/g, '#'); if (seen.has(key)) continue; seen.add(key);
        if (/file|s2e-input/.test(t.what)) continue; let g = tally.get(t.win); if (!g) tally.set(t.win, g = { lane: t.lane, n: 0, browser: [], half: [], stuck: [], menus: new Set(), clipAt: null }); if (g.lane < 0 && t.lane >= 0) g.lane = t.lane; if (g.n >= 40) continue; g.n++;
        const name = `${t.kind} ${t.what.replace(/^(\w+)(#[\w-]+)?.*$/, '$1$2')}${t.text ? ' "' + t.text.slice(0, 18) + '"' : ''}`;
        await ev(() => { window.__cm = null; }); await page.mouse.click(t.x, t.y, { button: 'right' }); await wait(160);
        const cm = await ev(() => window.__cm), M = await shown();
        if (!cm) { /* no contextmenu event reached the page: nothing to refuse */ } else if (!cm.prevented) { g.browser.push(name); if (!g.clipAt) g.clipAt = [t.x, t.y]; }
        for (const m of Array.isArray(M) ? M : []) { g.menus.add(m.text.slice(0, 24) || m.say); if (!m.whole) g.half.push(`${name}: its menu is cut by the page's edge (${m.box.join(',')})`); }
        if (Array.isArray(M) && M.length) { await page.keyboard.press('Escape'); await wait(120); const M2 = await shown(); if (Array.isArray(M2) && M2.length) { g.stuck.push(`${name}: ${M2[0].say} stays after Esc`); await page.mouse.click(2, innerHeightOf(page) - 2).catch(() => {}); await wait(100); const M3 = await shown(); if (Array.isArray(M3) && M3.length) await W.shutAll(S); } } }
      try { await sc.leave(); } catch {}
    }
    for (const [win, g] of tally) { if (g.lane < 0) g.lane = 4; const clip = g.clipAt ? { x: Math.max(0, g.clipAt[0] - 260), y: Math.max(0, g.clipAt[1] - 120), width: 520, height: 240 } : null;
      await add(g.lane, win, `${win}: a right click on one of each of its ${g.n} kinds of thing - the browser's own menu never comes`, !g.browser.length, `the page did not refuse it on ${g.browser.length}: ${few(g.browser, 8)}`, clip);
      if (g.menus.size) await add(g.lane, win, `${win}: the app's own menus that a right click gave (${g.menus.size}) are whole on the page, and Esc shuts each`, !g.half.length && !g.stuck.length, few(g.half.concat(g.stuck), 5), clip); }
    fs.writeFileSync(path.join(W.OUT, `menus-${chip}.json`), JSON.stringify({ chip, when: new Date().toISOString(), rows, errs: S.errs, cons: S.cons }, null, 1));
    console.log(`  ${rows.filter(r => !r.fault).length} of ${rows.length} hold`); if (S.errs.length || S.cons.length) console.log('  PAGE ERRORS:', S.errs.concat(S.cons).slice(0, 5));
    await S.close();
  }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
function innerHeightOf(page) { const v = page.viewportSize(); return v ? v.height : 1080; }
