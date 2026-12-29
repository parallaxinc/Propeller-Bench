// LANE 2 OF THE COMFORT AUDIT (24 Dec 2026): STYLES AND FIND / REPLACE - held to the style guide's section 11 (rules A..M).
// What it found before the mends - Styles (9 of 12 rows): Ctrl+, left the keyboard in the code and nothing in the panel was reached without the mouse; Esc did
// nothing in it; a kind's row had no tab stop; six controls under 20 px; eight buttons with no hover. Find / Replace: the bar moved 87 px with a long count.
// NOT HERE, because their cure is in src/app.js (lane 6's): Tab from Find skips the bar's buttons; Esc does not shut the bar when a button of it has the keyboard.
// It runs alone: node tests/lane-2-panels-checks.js   (the integrator registers it)
const path = require('path');
const SRC = 'CON _clkfreq = 20_000_000\nVAR long total\nPUB go() | i, k\n' + Array.from({ length: 120 }, (_, j) => `  total += ${j}`).join('\n') + '\n  repeat\n    i++\n';
module.exports = async function lane2PanelsChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message)); const W = 1400, H = 900; await pg.setViewportSize({ width: W, height: H });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2build && window.spin2values);
  const wait = ms => pg.waitForTimeout(ms), e = (f, a) => pg.evaluate(f, a), rowS = (rule, thing, ok, got) => check(`lane 2, Styles, rule ${rule}: ${thing}`, !!ok, got), rowF = (rule, thing, ok, got) => check(`lane 2, Find / Replace, rule ${rule}: ${thing}`, !!ok, got);
  // ── Styles ──
  {
  await e(s => { PropellerBench.open('st.spin2', s, { top: true, replace: true }); }, SRC); await wait(600);
  const act = () => e(() => { const a = document.activeElement; return a ? (a.id || a.className || a.tagName) : ''; }), shown = () => e(() => !document.getElementById('stylepanel').hidden);
  await e(() => editor.focus()); await pg.keyboard.press('Control+,'); await wait(500);
  const a0 = await act(); rowS('J', 'Ctrl+, opens Styles with the keyboard in it', await e(() => document.getElementById('stylepanel').contains(document.activeElement)), a0);
  // Esc
  { const out = {}; await pg.keyboard.press('Escape'); await wait(200); out.fromCode = [await shown(), await act()]; if (!(await shown())) { await pg.keyboard.press('Control+,'); await wait(300); }
    await e(() => document.querySelector('#stylepanel select').focus()); await pg.keyboard.press('Escape'); await wait(200); out.fromItsDropDown = [await shown(), await act()]; if (!(await shown())) { await e(() => editor.focus()); await pg.keyboard.press('Control+,'); await wait(300); }
    await e(() => { const b = document.querySelector('#stylepanel .sp-foot button'); b.focus(); }); await pg.keyboard.press('Escape'); await wait(200); out.fromAButton = [await shown(), await act()]; if (!(await shown())) { await e(() => editor.focus()); await pg.keyboard.press('Control+,'); await wait(300); }
    rowS('A J', 'Esc shuts Styles - from the code, from its drop-down, from a button - and the keyboard is in the code', Object.values(out).every(o => o[0] === false && /s2e-input/.test(o[1])), out); }
  // targets
  const T = await e(() => { const p = document.getElementById('stylepanel'), g = x => { const r = x.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }; const small = [...p.querySelectorAll('button, select, input, .sp-rowhead, [role=button], a')].filter(x => x.offsetWidth).map(x => [x.tagName + '.' + (x.className || x.type || ''), (x.textContent || '').trim().slice(0, 14), ...g(x), getComputedStyle(x).cursor, !!(x.title || x.closest('[title]')), x.tabIndex]);
    return { n: small.length, under20: small.filter(s => s[2] < 20 || s[3] < 20), noHover: small.filter(s => /BUTTON/.test(s[0]) && !s[5]).map(s => s[1]), rowheads: small.filter(s => /sp-rowhead/.test(s[0])).slice(0, 2), panel: g(p), foot: (() => { const f = p.querySelector('.sp-foot').getBoundingClientRect(); return [Math.round(f.top), Math.round(f.bottom), innerHeight]; })() }; });
  rowS('B', 'every control of the panel is a target of 20 x 20', T.under20.length === 0, { under20: T.under20.slice(0, 12), of: T.n });
  rowS('D', 'every button has a hover', T.noHover.length === 0, T.noHover);
  rowS('J', 'a kind\'s row can be reached by Tab (it is opened by a press)', T.rowheads.every(r => r[6] >= 0), T.rowheads);
  // (stage 10; the robot's batch 7: "No hover hint - Styles: div.sp-rowhead CON, VAR, OBJ ...") a kind's row says what a press does, open and shut
  { const tt = await e(() => [...document.querySelectorAll('#stylepanel .sp-rowhead')].map(h => [h.textContent.trim().slice(0, 14), h.title, h.parentNode.classList.contains('open')]));
    rowS('D', 'every kind\'s row has a hover that says what a press does (to open its settings; to shut them when it is open)', tt.length >= 8 && tt.every(t => (t[2] ? /^Press to shut/ : /^Press to open/).test(t[1])), tt.slice(0, 4)); }
  // a row: pressed at its corners opens it; again shuts
  { const rr = () => e(() => { const h = document.querySelector('#stylepanel .sp-rowhead'), r = h.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; }); const bad = []; let r = await rr();
    for (const w of ['tl', 'tr', 'bl', 'br', 'mid']) { r = await rr(); const [x, y] = { tl: [r.l + 1, r.t + 1], tr: [r.r - 1, r.t + 1], bl: [r.l + 1, r.b - 1], br: [r.r - 1, r.b - 1], mid: [(r.l + r.r) / 2, (r.t + r.b) / 2] }[w]; const o0 = await e(() => document.querySelector('#stylepanel .sp-row').classList.contains('open')); await pg.mouse.click(x, y); await wait(200); const o1 = await e(() => document.querySelector('#stylepanel .sp-row').classList.contains('open')); if (o0 === o1) bad.push([w, Math.round(x), Math.round(y)]); }
    r = await rr(); if (await e(() => !document.querySelector('#stylepanel .sp-row').classList.contains('open'))) await pg.mouse.click(r.l + 30, r.t + 8); await wait(300);
    rowS('B', 'a kind\'s row is pressed anywhere along it (four corners, middle)', bad.length === 0, bad);
    const B = await e(() => { const p = document.querySelector('#stylepanel .sp-row.open .sp-body'), g = x => { const r = x.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }; return [...p.querySelectorAll('button, select, input, label.sp-check, a')].filter(x => x.offsetWidth && !(x.tagName === 'INPUT' && x.closest('label.sp-check')))      /* (a tick in its label: the label's line is the target) */.map(x => [x.tagName + '.' + (x.className || x.type || ''), (x.textContent || x.value || '').trim().slice(0, 12), ...g(x), !!(x.title || x.closest('[title]'))]); });
    rowS('B', 'an open row\'s controls are targets of 20 x 20', B.every(b => b[2] >= 20 && b[3] >= 20), B.filter(b => b[2] < 20 || b[3] < 20).slice(0, 14));
    rowS('D', 'an open row\'s buttons have hovers', B.filter(b => /BUTTON/.test(b[0])).every(b => b[4]), B.filter(b => /BUTTON/.test(b[0]) && !b[4]).map(b => b[1]));
 }
  // the keyboard alone: Ctrl+, Tab -> the first control; a kind's row opened by Enter keeps the keyboard; Esc -> the code
  { await pg.keyboard.press('Escape'); await wait(150); await e(() => editor.focus()); await pg.keyboard.press('Control+,'); await wait(300); await pg.keyboard.press('Tab'); const t1 = await e(() => { const a = document.activeElement; return a.tagName + '.' + a.className; });
    await e(() => { const h = [...document.querySelectorAll('#stylepanel .sp-rowhead')].find(h => /VAR/.test(h.textContent)); h.focus(); }); await pg.keyboard.press('Enter'); await wait(250); const k1 = await e(() => { const a = document.activeElement; return [a.className, a.textContent.slice(0, 4), a.parentNode.classList.contains('open'), a.getAttribute('aria-expanded')]; }); await pg.keyboard.press('Space'); await wait(250); const k2 = await e(() => { const a = document.activeElement; return [a.className, a.textContent.slice(0, 4), a.parentNode.classList.contains('open')]; });
    await pg.keyboard.press('Escape'); await wait(200); const end = [await shown(), await act()];
    rowS('J', 'the keyboard alone: Tab goes from the opened panel to its first control; Enter opens the VAR row and the space bar shuts it, the keyboard staying on that row; Esc shuts the panel', /BUTTON|SELECT/.test(t1) && /sp-rowhead/.test(k1[0]) && k1[1].startsWith('VAR') && k1[2] === true && k1[3] === 'true' && /sp-rowhead/.test(k2[0]) && k2[2] === false && end[0] === false && /s2e-input/.test(end[1]), { t1, k1, k2, end });
    await e(() => editor.focus()); await pg.keyboard.press('Control+,'); await wait(300); }
  // G: it stands still
  { const n = await e(() => new Promise(res => { let n = 0; const o = new MutationObserver(l => { n += l.length; }); o.observe(document.getElementById('stylepanel'), { subtree: true, childList: true, attributes: true, characterData: true }); setTimeout(() => { o.disconnect(); res(n); }, 3000); })); rowS('G', 'the panel writes nothing while nothing changes (3 s)', n === 0, { mutations: n }); }
  rowS('9', 'the panel\'s foot (Save ...) is on the page', T.foot[1] <= T.foot[2], T.foot);
  await pg.keyboard.press('Escape'); await wait(200); if (await shown()) await e(() => document.querySelector('#stylepanel .sp-x').click());
  }
  // ── Styles: what cannot be taken back asks first (rule H) ──
  {
    const st = () => e(() => (document.querySelector('#stylepanel .sp-state') || {}).textContent), ask = () => e(() => { const b = document.querySelector('.ui-ask'); return b ? { text: (b.querySelector('.ui-ask-text') || {}).textContent, btns: [...b.querySelectorAll('.ui-ask-btns button')].map(x => x.textContent) } : null; }), btn = name => pg.click(`#stylepanel .sp-foot button:text-is("${name}")`), cur = () => e(() => JSON.stringify(window.spin2styles ? spin2styles.current : null).length);
    await e(() => editor.focus()); await pg.keyboard.press('Control+,'); await wait(300); const stylesObj = await e(() => !!window.spin2styles);
    // a change of the person's own: a tick in the first kind's row
    const change = async () => { if (await e(() => !document.querySelector('#stylepanel .sp-row.open'))) { await pg.click('#stylepanel .sp-rowhead'); await wait(250); } await pg.click('#stylepanel .sp-row.open .sp-check input'); await wait(250); };
    await wait(2800); const s0 = await st(); await btn('Defaults'); await wait(250); const a0 = await ask(); await wait(2800);
    // now there are unsaved changes: Revert asks; Cancel keeps them; Revert in the box takes them away
    await change(); await wait(300); const s2 = await st(); await btn('Revert'); await wait(250); const a1 = await ask(); if (a1) await pg.click('.ui-ask .ui-ask-btns button:text-is("Cancel")'); await wait(250); const s3 = await st(); await btn('Revert'); await wait(250); await pg.keyboard.press('Enter'); await wait(250); const a2 = await ask(); await wait(2800); const s4 = await st();
    rowS('H', 'Defaults with nothing unsaved acts at once; with a change unsaved Revert asks first (the app\'s own box), Cancel keeps the change, Revert in the box takes it away', s0 === 'All changes saved' && !a0 && s2 === 'Unsaved changes' && !!a1 && /since the last Save will be lost/.test(a1.text) && a1.btns.join() === 'Revert,Cancel' && s3 === 'Unsaved changes' && !a2 && s4 === 'All changes saved', { s0, a0, s2, a1, s3, a2, s4 });
    // Import: a file that is no settings file says so; a good one asks when there are unsaved changes
    const pick = async (name, text) => { const [fc] = await Promise.all([pg.waitForEvent('filechooser', { timeout: 5000 }), btn('Import')]); await fc.setFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) }); await wait(300); };
    await pick('notes.json', 'this is not json'); const bad = await st(), aBad = await ask(); await wait(2800);
    await change(); await wait(300); const un = await st(); await pick('look.json', '{}'); const a3 = await ask(); await pg.keyboard.press('Escape'); await wait(300); const kept = await st(); await pick('look.json', '{}'); await pg.keyboard.press('Enter'); await wait(300); const done = await st();
    rowS('H L', 'Import: a file that is no settings file says so and changes nothing; with a change unsaved a good file asks first, Esc keeps the change, Import in the box loads the file', /isn.t a style settings file/.test(bad) && !aBad && un === 'Unsaved changes' && !!a3 && /replaced by those of look\.json/.test(a3.text) && a3.btns.join() === 'Import,Cancel' && kept === 'Unsaved changes' && /^Loaded look\.json/.test(done), { bad, aBad, un, a3, kept, done });
    await wait(2800); if ((await st()) === 'Unsaved changes') { await btn('Revert'); await wait(250); if (await ask()) await pg.keyboard.press('Enter'); await wait(300); }
    await e(() => document.querySelector('#stylepanel .sp-x').click()); await wait(200);
  }
  // ── Styles on a short page with a program run (the robot's batch 4: its foot lay under the bottom panel at 1366 x 640 and 1280 x 590) ──
  {
    await e(async () => { PropellerBench.open('run.spin2', 'CON _clkfreq = 20_000_000\nPUB go() | i\n  repeat\n    i++\n', { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); await spin2vp2.simulate({}); }); await wait(900); const out = {};
    for (const [w, h] of [[1366, 640], [1280, 590]]) { await pg.setViewportSize({ width: w, height: h }); await wait(400); await e(() => { if (document.getElementById('stylepanel').hidden) document.querySelector('[data-cmd="styles"]').click(); }); await wait(400);
      out[w + ' x ' + h] = await e(() => { const p = document.getElementById('stylepanel'), pr = p.getBoundingClientRect(), g = x => x.getBoundingClientRect(); const btns = [...p.querySelectorAll('.sp-foot button')].map(b => { const r = g(b); return [b.textContent, document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === b, r.bottom <= pr.bottom + 1]; }); const x = p.querySelector('.sp-x'), xr = g(x);
        const L = p.querySelector('.sp-list'), head = g(p.querySelector('.sp-head')); p.scrollTop += g(L).top - head.bottom; const list = g(L), row = p.querySelector('.sp-rowhead'), rr = g(row), foot = g(p.querySelector('.sp-foot')), under = document.elementFromPoint(rr.left + 40, rr.top + rr.height / 2); const seen = rr.bottom <= foot.top + 1 && rr.top >= head.bottom - 1 && (under === row || row.contains(under)); p.scrollTop = 0;
        return { panel: Math.round(pr.height), btns, x: document.elementFromPoint(xr.left + 10, xr.top + 10) === x, list: Math.round(list.height), aKindSeenAfterScrolling: seen }; }); }
    await pg.setViewportSize({ width: W, height: H }); await wait(300); await e(() => { document.querySelector('#stylepanel .sp-x').click(); return spin2vp2.stop(); }); await wait(300);
    rowS('9', 'with a program run at 1366 x 640 and at 1280 x 590: Save, Revert, Defaults, Export and Import are inside the panel and take a press, the x too, and the list of kinds is five rows high and reached by scrolling the panel', Object.values(out).every(o => o.btns.length === 5 && o.btns.every(b => b[1] && b[2]) && o.x && o.list >= 139 && o.aKindSeenAfterScrolling), out);
  }
  // ── Find / Replace ──
  {
  await e(s => { PropellerBench.open('find.spin2', s, { top: true, replace: true }); }, SRC); await wait(700);
  const actF = () => e(() => { const a = document.activeElement; return a ? (a.id || a.className || a.tagName) : ''; });
  const geo = () => e(() => { const g = x => { const r = x.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; }; const b = document.getElementById('findbar'); return { bar: g(b), find: g(document.getElementById('find-input')), count: g(document.getElementById('find-count')), countText: document.getElementById('find-count').textContent, btns: [...b.querySelectorAll('button')].map(x => [x.textContent, ...g(x), getComputedStyle(x).cursor, !!x.title, getComputedStyle(x).fontSize]) }; });
  // (stage 6; lane 6 made the Ctrl shortcuts the page's - app.js ctrlKey - so they are heard while Styles has the keyboard: lane 1's FOR-LANE-2 item 5)
  { await e(() => editor.focus()); await pg.keyboard.press('Control+,'); await wait(300); const inS = await e(() => document.getElementById('stylepanel').contains(document.activeElement)); await pg.keyboard.press('Control+f'); await wait(300);
    const o = await e(() => ({ find: !document.getElementById('findbar').hidden, at: document.activeElement && document.activeElement.id, styles: !document.getElementById('stylepanel').hidden }));
    rowF('J', 'Ctrl+F from Styles (the keyboard in the panel) opens Find with the keyboard in it', inS && o.find && o.at === 'find-input', { inS, ...o });
    await pg.keyboard.press('Escape'); await wait(200); await e(() => { if (!document.getElementById('stylepanel').hidden) document.querySelector('[data-cmd="styles"]').click(); }); await wait(300); }
  await e(() => editor.focus()); await pg.keyboard.press('Control+f'); await wait(200);
  const a0 = await actF(); rowF('J', 'Ctrl+F opens the bar with the keyboard in Find', a0 === 'find-input', a0);
  const g0 = await geo(); await pg.keyboard.type('total'); await wait(200); const g1 = await geo(); await pg.keyboard.press('Control+A'); await pg.keyboard.type('zzzz'); await wait(200); const g2 = await geo(); await pg.keyboard.press('Control+A'); await pg.keyboard.type('t'); await wait(200); const g3 = await geo();
  await e(() => document.getElementById('replace-input').value = 'q'); await pg.click('#replace-all'); await wait(300); const g4 = await geo(); await pg.keyboard.press('Control+z'); await e(() => editor.undo && editor.undo()); await wait(200);
  const same = (a, b) => a.bar.join() === b.bar.join() && a.find.join() === b.find.join() && a.btns.map(x => x.slice(1, 5).join()).join('|') === b.btns.map(x => x.slice(1, 5).join()).join('|');
  rowF('4 G', 'nothing in the bar moves as the count changes (empty, "122 found", "no matches", after Replace all)', same(g0, g1) && same(g1, g2) && same(g2, g3) && same(g3, g4), { empty: [g0.bar, g0.countText], found: [g1.bar, g1.countText], none: [g2.bar, g2.countText], many: [g3.bar, g3.countText], replaced: [g4.bar, g4.countText] });
  rowF('B', 'every button of the bar is a target of 20 x 20', g1.btns.every(b => b[3] >= 20 && b[4] >= 20), g1.btns.map(b => [b[0], b[3], b[4]]));
  rowF('D E', 'every button has a hover and the hand', g1.btns.every(b => b[6] && b[5] === 'pointer'), g1.btns.map(b => [b[0], b[5], b[6]]));
  // focus is seen on a button
  { await e(() => document.getElementById('replace-input').focus()); await pg.keyboard.press('Tab'); const o = await e(() => { const cs = getComputedStyle(document.activeElement); return [document.activeElement.id, cs.outlineStyle, cs.outlineWidth, cs.outlineColor]; }); rowF('J', 'focus is seen on a button of the bar', o[0] === 'replace-one' && o[1] !== 'none' && o[2] !== '0px', o); }
  // the look
  { await e(() => editor.focus()); await pg.keyboard.press('Control+f'); await wait(150); const L = await e(() => { const b = document.getElementById('findbar'), cs = getComputedStyle(b), f = getComputedStyle(document.getElementById('find-input')), c = getComputedStyle(document.getElementById('find-count')); return { radius: cs.borderTopLeftRadius, bg: cs.backgroundColor, edge: cs.borderTopColor, shadow: cs.boxShadow, field: [f.fontFamily.slice(0, 12), f.fontSize, f.height], count: [c.fontSize], right: innerWidth - b.getBoundingClientRect().right, wide: b.getBoundingClientRect().width }; });
    rowF('look', 'the bar: 8 px corners', L.radius === '8px', L); await pg.keyboard.press('Escape'); }
  }
  // ── both at once (rule M) ──
  { await e(() => editor.focus()); await pg.keyboard.press('Control+f'); await wait(200); await e(() => { if (document.getElementById('stylepanel').hidden) document.querySelector('[data-cmd="styles"]').click(); }); await wait(300);
    const g = await e(() => { const f = document.getElementById('findbar').getBoundingClientRect(), s = document.getElementById('stylepanel').getBoundingClientRect(); return { find: [Math.round(f.left), Math.round(f.right)], styles: [Math.round(s.left), Math.round(s.right)], over: Math.round(Math.min(f.right, s.right) - Math.max(f.left, s.left)) }; });
    check('lane 2, Find / Replace and Styles open at once (rule M): the bar does not lie over the panel (it covered the panel\'s title, its x and Preset)', g.over <= 0 && g.find[0] >= 0, g);
    await pg.click('#find-close'); await e(() => document.querySelector('#stylepanel .sp-x').click()); await wait(200); }
  check('lane 2, Styles and Find / Replace: no error on the page', errs.length === 0, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1400, height: 900 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2400))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
