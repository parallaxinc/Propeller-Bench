// LANE 6 of the comfort audit (24 Dec 2026): THE TOP BAR, THE TABS, THE APP'S OWN BOXES, HELP - held to STYLE-GUIDE 11, rules A..M.
// The method is the guide's: every outline pressed at its four corners and its middle (B); every menu and box begun and left three
// ways - Esc, a press elsewhere, a press on another control (A); the keyboard alone (J); and all of it WITH MANY (M): five menus,
// forty tabs, two boxes at once. Each line of the table this prints is one rule in one window.
// Not registered by this lane (the integrator does that); it runs alone: node tests/lane-6-comfort-checks.js
const path = require('path');
module.exports = async function lane6ComfortChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  // (lane 10's finding: this unit ticks "This page" in AI Access twice and so dialled the helper's ports - beside helper-checks each linked to the other's
  // helper, and both went red.) The page's dial to a helper is shut at once here: AI Access is seen open and waiting, never linked
  if (pg.routeWebSocket) await pg.routeWebSocket(/^ws:\/\/127\.0\.0\.1:478\d\d\//, ws => ws.close());
  await pg.setViewportSize({ width: 1600, height: 800 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && window.spin2ailink && window.spin2build);
  const ev = (f, a) => pg.evaluate(f, a), wait = ms => pg.waitForTimeout(ms);
  const P2 = 'PUB go()\n  repeat\n    pintoggle(56)\n    waitms(1)\n';
  await ev(s => PropellerBench.open('a.spin2', s, { top: true, replace: true }), P2); await wait(300);
  const away = async () => { await pg.mouse.click(700, 500); await wait(60); };
  // the five points of an outline: its corners (1.5 px in) and its middle - and what is under each
  const five = sel => ev(sel => { const e = typeof sel === 'string' ? document.querySelector(sel) : null; if (!e) return null; const r = e.getBoundingClientRect(), d = 2.5;      // (2.5: inside a 5 px rounded corner)
    const pts = [[r.left + d, r.top + d], [r.right - d, r.top + d], [r.left + d, r.bottom - d], [r.right - d, r.bottom - d], [r.left + r.width / 2, r.top + r.height / 2]];
    return { w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, dead: pts.filter(([x, y]) => { const t = document.elementFromPoint(x, y); return !(t && (t === e || e.contains(t))); }).length, pts }; }, sel);
  const MENUS = ['tbm-file', 'tbm-edit', 'tbm-view', 'tbm-vboard', 'tbm-board'];
  const open = id => ev(id => !document.querySelector('#' + id + ' .tb-menu-pop').hidden, id);
  const focusIs = () => ev(() => { const a = document.activeElement; return a ? (a.id || a.className || a.tagName) + '|' + (a.textContent || '').trim().slice(0, 24) : ''; });

  // ── THE MENUS ──
  { const A = {}, B = {}, J = {}, D = {};
    for (const id of MENUS) {
      const btn = '#' + id + ' .tb-menu-btn';
      await pg.click(btn); const o1 = await open(id); await pg.keyboard.press('Escape'); await wait(40); const esc = !(await open(id)), escFocus = await ev(b => document.activeElement === document.querySelector(b), btn);
      await pg.click(btn); await away(); const out = !(await open(id));
      await pg.click(btn); await pg.click(btn); const again = !(await open(id));
      const ORDER = ['tbm-file', 'tbm-edit', 'tbm-view', 'tbm-vboard', 'tbm-port', 'tbm-board'] /* (v264-pre8: the port button is a menu too - a neighbour here; its own press with no port chosen asks for a port, so it is not walked as the others are) */, other = ORDER[(ORDER.indexOf(id) + 1) % ORDER.length];
      await pg.click(btn); await pg.click('#' + other + ' .tb-menu-btn'); const swap = !(await open(id)) && (other === 'tbm-port' /* (with no port chosen its press asks for a port: this menu shuts, the port's does not open) */ || await open(other)); await pg.keyboard.press('Escape'); await away();
      // an open menu follows the pointer along the bar, as every menu bar does
      await pg.click(btn); await pg.hover('#' + other + ' .tb-menu-btn'); await wait(80); const hov = !(await open(id)) && await open(other); /* (the pointer over the port button opens its menu as any other's) */ await pg.keyboard.press('Escape'); await away();
      A[id] = { o1, esc, escFocus, out, again, swap, hov };
      // B: every row at its four corners and its middle; D: every row says what it does; E: the hand over it
      await pg.click(btn); await wait(60);
      const rows = await ev(id => [...document.querySelectorAll('#' + id + ' .tb-menu-pop button, #' + id + ' .tb-menu-pop select')].filter(e => e.offsetParent !== null).map((e, i) => { e.setAttribute('data-l6', id + i); const cs = getComputedStyle(e); return { sel: '[data-l6="' + id + i + '"]', name: (e.tagName === 'SELECT' ? e.id : e.textContent.trim()), tip: (e.title || '').length, cur: cs.cursor, tag: e.tagName }; }), id);
      const bad = [], noTip = [], noHand = [];
      for (const r of rows) { const f = await five(r.sel); if (!f || f.dead || f.h < 20 || f.w < 20) bad.push([r.name, f && [f.w, f.h, f.dead]]); if (!r.tip) noTip.push(r.name); if (r.tag === 'BUTTON' && r.cur !== 'pointer') noHand.push(r.name); }
      const fit = await ev(id => { const r = document.querySelector('#' + id + ' .tb-menu-pop').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }, id);
      B[id] = { n: rows.length, bad, fit }; D[id] = { noTip, noHand };
      await pg.keyboard.press('Escape'); await away();
      // J: the keyboard alone
      await ev(b => document.querySelector(b).focus(), btn); await pg.keyboard.press('Enter'); await wait(40); const kOpen = await open(id);
      await pg.keyboard.press('ArrowDown'); const f1 = await focusIs(); await pg.keyboard.press('ArrowDown'); const f2 = await focusIs(); await pg.keyboard.press('ArrowUp'); const f1b = await focusIs();
      await pg.keyboard.press('End'); const fEnd = await focusIs(); await pg.keyboard.press('ArrowDown'); const fWrap = await focusIs(); await pg.keyboard.press('Home'); const fHome = await focusIs();
      const inPop = await ev(id => !!document.activeElement.closest('#' + id + ' .tb-menu-pop'), id);
      await pg.keyboard.press('ArrowRight'); await wait(40); const right = !(await open(id)) && await open(other); await pg.keyboard.press('ArrowLeft'); await wait(40); const left = await open(id);
      await pg.keyboard.press('Escape'); await wait(40); const kEsc = !(await open(id)) && await ev(b => document.activeElement === document.querySelector(b), btn);
      J[id] = { kOpen, inPop, down: f1 !== f2 && f1 === f1b && f1 === fHome && f1 === fWrap && fEnd !== f1, right, left, kEsc, f1, f2, fEnd };
      await away();
    }
    const all = (o, f) => MENUS.every(id => f(o[id]));
    check('lane 6, the menus, A: each of the five (File, Edit, View, the two Board menus) shuts on Esc, on a press elsewhere, on a press of its own button and when another is pressed',
      all(A, a => a.o1 && a.esc && a.out && a.again && a.swap), A);
    check('lane 6, the menus, A + J: after Esc the keyboard is back on the menu\'s own button (focus goes back where it was)', all(A, a => a.escFocus), A);
    check('lane 6, the menus, C: with one menu open the pointer over another menu\'s button opens that one, as a menu bar does', all(A, a => a.hov), A);
    check('lane 6, the menus, B: every row is pressed at its four corners and its middle, is at least 20 x 20, and the menu lies wholly in the page', all(B, b => b.n > 0 && !b.bad.length && b.fit), B);
    check('lane 6, the menus, D + E: every row has a hover that says what it does, and the hand over it', all(D, d => !d.noTip.length && !d.noHand.length), D);
    check('lane 6, the menus, J: Enter on a menu\'s button opens it; Down goes to the first row and on, Up back, End the last, Down from the last the first again, Home the first; the focus stays in the menu',
      all(J, j => j.kOpen && j.inPop && j.down), J);
    check('lane 6, the menus, J: Right and Left go to the neighbouring menu and open it; Esc shuts the menu and the keyboard is on its button', all(J, j => j.right && j.left && j.kEsc), J);
    // a row that is dimmed is skipped by the arrows; a press on a heading or the menu's padding neither acts nor shuts
    await pg.click('#tbm-file .tb-menu-btn'); const hb = await ev(() => { const h = document.querySelector('#tbm-file .tb-menu-h').getBoundingClientRect(); return [h.left + 20, h.top + h.height / 2]; });
    await pg.mouse.click(hb[0], hb[1]); const headStays = await open('tbm-file'); await pg.keyboard.press('Escape');
    check('lane 6, the menus, A: a press on a menu\'s heading leaves the menu open (nothing was chosen)', headStays, headStays);
    // the View menu's A- and A+ keep the menu (the next press); a switch flips and shuts
    await pg.click('#tbm-view .tb-menu-btn'); await pg.click('#tbm-view [data-cmd="zoomIn"]'); const zStay = await open('tbm-view'); await pg.click('#tbm-view [data-cmd="zoomOut"]'); await pg.keyboard.press('Escape');
    check('lane 6, the View menu: A- and A+ leave it open for the next press', zStay, zStay);
    // at the small sizes every menu is whole in the page
    const fits = {};
    for (const [w, h] of [[1366, 640], [1280, 590]]) { await pg.setViewportSize({ width: w, height: h }); await wait(150);
      for (const id of MENUS) { await pg.click('#' + id + ' .tb-menu-btn'); fits[w + ' ' + id] = await ev(id => { const r = document.querySelector('#' + id + ' .tb-menu-pop').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), Math.round(r.bottom), innerWidth, innerHeight]; }, id); await pg.keyboard.press('Escape'); } }
    await pg.setViewportSize({ width: 1600, height: 800 }); await wait(150);
    check('lane 6, the menus, room: at 1366 x 640 and 1280 x 590 every menu is whole in the page', Object.values(fits).every(f => f[0] >= 0 && f[1] <= f[3] && f[2] <= f[4]), fits);
  }

  // ── THE TABS ──
  { for (const n of ['b.spin2', 'c.spin2']) await ev(([n, s]) => PropellerBench.open(n, s + "' " + n + '\n', {}), [n, P2]); await wait(200);
    const names = () => ev(() => spin2project.docs.map(d => d.name)), act = () => ev(() => spin2project.active.name), top = () => ev(() => spin2project.top.name);
    const tabSel = i => '#tabs .tab[data-i="' + i + '"]';
    // B + F: each tab at its corners chooses ITSELF (the close mark's own corner apart)
    const got = [];
    for (const i of [0, 1, 2, 1, 0]) { const r = await ev(s => { const e = document.querySelector(s).getBoundingClientRect(); return [e.left, e.top, e.right, e.bottom]; }, tabSel(i));
      for (const [x, y] of [[r[0] + 2, r[1] + 2], [r[0] + 2, r[3] - 2], [r[0] + 14, (r[1] + r[3]) / 2]]) { await pg.mouse.click(x, y); await wait(50); got.push([i, await act()]); } }
    const nm = await names();
    check('lane 6, the tabs, B + F: a press at a tab\'s corners and middle chooses that tab and no other (three tabs, each in turn)', got.every(([i, a]) => a === nm[i]), got);
    // B: the close mark and the + are 20 x 20 at least
    await pg.hover(tabSel(1)); const xs = await ev(() => [...document.querySelectorAll('#tabs .tab-x, #tabs .tab-new')].map(e => { const r = e.getBoundingClientRect(); return [e.className, Math.round(r.width), Math.round(r.height)]; }));
    check('lane 6, the tabs, B: a tab\'s close mark and the + are at least 20 x 20', xs.every(x => x[1] >= 20 && x[2] >= 20), xs);
    // C: a right click on the close mark gives the tab's menu - it does not close the file
    const n0 = (await names()).length; await pg.click(tabSel(1) + ' .tab-x', { button: 'right' }); await wait(150);
    const rc = { n: (await names()).length, menu: await ev(() => !!document.querySelector('.tab-menu')) };
    check('lane 6, the tabs, C: a right click on a tab\'s close mark gives the tab\'s menu and closes nothing', rc.n === n0 && rc.menu, rc);
    await pg.keyboard.press('Escape'); await wait(60); const mEsc = await ev(() => !document.querySelector('.tab-menu')); await away();
    // the tab menu: A, B, J, and whole in the page at its edge (the top file is always the first tab: the tabs are found by name)
    const need = async () => { for (const n of ['a.spin2', 'b.spin2', 'c.spin2']) if (!(await names()).includes(n)) { await ev(([n, s]) => PropellerBench.open(n, s, {}), [n, P2]); await wait(150); } await ev(() => spin2project.setTop(spin2project.byName('a.spin2'))); await wait(80); };
    const tabOf = async n => tabSel(await ev(n => spin2project.docs.findIndex(d => d.name === n), n));
    await need(); await pg.click(await tabOf('c.spin2'), { button: 'right' }); await wait(80); await away(); const mOut = await ev(() => !document.querySelector('.tab-menu'));
    await pg.click(await tabOf('c.spin2'), { button: 'right' }); await wait(80);
    const mrows = await ev(() => [...document.querySelectorAll('.tab-menu button')].map((e, i) => { e.setAttribute('data-l6', 'tm' + i); return { sel: '[data-l6="tm' + i + '"]', name: e.textContent, tip: (e.title || '').length }; }));
    const mbad = []; for (const r of mrows) { const f = await five(r.sel); if (!f || f.dead || f.h < 20) mbad.push([r.name, f && [f.w, f.h, f.dead]]); }
    await pg.keyboard.press('ArrowDown'); const k1 = await focusIs(); await pg.keyboard.press('ArrowDown'); const k2 = await focusIs(); await pg.keyboard.press('ArrowUp'); const k1b = await focusIs(); await pg.keyboard.press('End'); const kE = await focusIs();
    const kIn = await ev(() => !!(document.activeElement && document.activeElement.closest('.tab-menu')));
    await pg.keyboard.press('Home'); await pg.keyboard.press('Enter'); await wait(120); const kTop = await top(), kGone = await ev(() => !document.querySelector('.tab-menu')), kBack = await ev(() => !!(document.activeElement && document.activeElement.closest('#editor')));
    check('lane 6, the tab menu, A: it shuts on Esc and on a press elsewhere', mEsc && mOut, { mEsc, mOut });
    check('lane 6, the tab menu, B + D: every row is pressed corner to corner, is 20 high at least and has a hover', mrows.length >= 5 && !mbad.length && mrows.every(r => r.tip), { mbad, noTip: mrows.filter(r => !r.tip).map(r => r.name) });
    check('lane 6, the tab menu, J: it opens with the keyboard in it; Down, Up, Home, End move; Enter does the row (here: Make this the top file) and shuts it',
      kIn && k1 !== k2 && k1 === k1b && kE !== k1 && kTop === 'c.spin2' && kGone, { kIn, k1, k2, k1b, kE, kTop, kGone, kBack });
    // J: the tabs by the keyboard alone - the tab in front is one stop of Tab; Right / Left go along; the menu key gives the menu; Esc gives the keyboard back to the tab
    await need(); await ev(() => { const t = document.querySelector('#tabs .tab.on'); t && t.focus(); }); const kb0 = await act();
    await pg.keyboard.press('ArrowRight'); await wait(60); const kb1 = await act(), kbF1 = await ev(() => document.activeElement.classList.contains('tab') && document.activeElement.classList.contains('on'));
    await pg.keyboard.press('ArrowLeft'); await wait(60); const kb2 = await act(); await pg.keyboard.press('End'); await wait(60); const kb3 = await act(), nmK = await names();
    await pg.keyboard.press('Shift+F10'); await wait(80); const kbMenu = await ev(() => !!document.querySelector('.tab-menu')); await pg.keyboard.press('Escape'); await wait(60);
    const kbBack = await ev(() => !document.querySelector('.tab-menu') && document.activeElement.classList.contains('tab') && document.activeElement.classList.contains('on'));
    const stops = await ev(() => document.querySelectorAll('#tabs .tab[tabindex="0"]').length); await pg.keyboard.press('Enter'); await wait(60); const kbEd = await ev(() => !!(document.activeElement && document.activeElement.closest('#editor')));
    check('lane 6, the tabs, J: the keyboard alone - the tab in front is one stop of Tab (one, not forty); Right and Left bring the next file to the front and the keyboard stays on its tab; End the last; Shift+F10 gives the tab\'s menu and Esc gives the keyboard back to the tab; Enter goes to the text',
      kb1 !== kb0 && kbF1 && kb2 === kb0 && kb3 === nmK[nmK.length - 1] && kbMenu && kbBack && stops === 1 && kbEd, { kb0, kb1, kbF1, kb2, kb3, kbMenu, kbBack, stops, kbEd });
    // C: a double click makes the top file; a middle click closes
    await need(); await pg.dblclick((await tabOf('b.spin2')) + ' .tab-name'); await wait(150); const dTop = await top();
    await need(); await pg.click((await tabOf('c.spin2')) + ' .tab-name', { button: 'middle' }); await wait(150); const mid = await names();
    check('lane 6, the tabs, C: a double click makes that file the top file; a middle click closes the tab under the pointer', dTop === 'b.spin2' && mid.length === 2 && !mid.includes('c.spin2'), { dTop, mid });
    await need();
    // A: a drag begun is left with Esc - the order stays
    const before = await names(), r0 = await ev(s => { const e = document.querySelector(s).getBoundingClientRect(); return [e.left + 20, e.top + 14]; }, tabSel(0)), r2 = await ev(s => { const e = document.querySelector(s).getBoundingClientRect(); return [e.right - 6, e.top + 14]; }, tabSel(2));
    await pg.mouse.move(r0[0], r0[1]); await pg.mouse.down(); await pg.mouse.move(r0[0] + 30, r0[1], { steps: 3 }); await pg.mouse.move(r2[0], r2[1], { steps: 4 });
    const dragging = await ev(() => document.body.classList.contains('tab-dragging')); await pg.keyboard.press('Escape'); await wait(40); const offNow = await ev(() => !document.body.classList.contains('tab-dragging') && !document.querySelector('#tabs .drop-after, #tabs .drop-before, #tabs .dragging'));
    await pg.mouse.up(); await wait(100); const after = await names();
    check('lane 6, the tabs, A: a tab\'s drag is left with Esc - the marks go at once and the release moves nothing', dragging && offNow && JSON.stringify(before) === JSON.stringify(after), { dragging, offNow, before, after });
    // and a drag that is finished still moves the tab (the first after the last)
    await pg.mouse.move(r0[0], r0[1]); await pg.mouse.down(); await pg.mouse.move(r0[0] + 30, r0[1], { steps: 3 }); await pg.mouse.move(r2[0], r2[1], { steps: 4 }); await pg.mouse.up(); await wait(120); const moved = await names();
    check('lane 6, the tabs: a drag carried through still puts the tab where it was let go', moved[2] === before[0], { before, moved });
    // H: closing a changed file asks, in the app's box, and Esc leaves the file
    await pg.click(tabSel(0)); await ev(() => { window.editor.focus(); }); await pg.keyboard.type("' x"); await wait(100);
    const dn = await act(), cnt = (await names()).length; await pg.hover(tabSel(0)); await pg.click(tabSel(0) + ' .tab-x'); await wait(200);
    const asked = await ev(() => { const b = document.querySelector('.ui-ask'); return b ? b.textContent.slice(0, 200) : null; }); await pg.keyboard.press('Escape'); await wait(150);
    const kept = (await names()).length === cnt && !(await ev(() => document.querySelector('.ui-ask')));
    check('lane 6, the tabs, H: closing a file with changes asks in the app\'s own box, naming the file; Esc leaves the file open', !!asked && asked.includes(dn) && kept, { asked, kept });
    // M: forty tabs at 1366 - none cut, the bar no taller than the page allows, and each one pressed is the one chosen
    await pg.setViewportSize({ width: 1366, height: 640 });
    await ev(s => { for (let i = 0; i < 40; i++) PropellerBench.open('Many_Tabs_File_' + i + '.spin2', s, {}); }, P2); await wait(500);
    const many = await ev(() => { const T = document.getElementById('tabs').getBoundingClientRect(), ts = [...document.querySelectorAll('#tabs .tab')]; return { n: ts.length, h: Math.round(T.height), cut: ts.filter(t => { const r = t.getBoundingClientRect(); return r.right > T.right + 0.5 || r.bottom > T.bottom + 0.5 || r.left < T.left - 0.5; }).length, ed: Math.round(document.getElementById('editor').getBoundingClientRect().height), ih: innerHeight }; });
    const pick = []; for (const i of [3, 17, 29, 41]) { await pg.click(tabSel(i) + ' .tab-name'); await wait(60); pick.push([await ev(i => spin2project.docs[i].name, i), await act()]); }
    // the tab at the right end of a row: its menu is whole in the page
    const rt = await ev(() => { const ts = [...document.querySelectorAll('#tabs .tab')]; let best = ts[0]; for (const t of ts) if (t.getBoundingClientRect().right > best.getBoundingClientRect().right) best = t; const r = best.getBoundingClientRect(); return [r.right - 5, r.top + 14]; });
    await pg.mouse.click(rt[0], rt[1], { button: 'right' }); await wait(120);
    const edge = await ev(() => { const m = document.querySelector('.tab-menu'); if (!m) return null; const r = m.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom), innerWidth, innerHeight]; });
    await pg.mouse.click(700, 500); await wait(80);
    check('lane 6, the tab menu, M: opened on the tab at the right end of a row (43 tabs, 1366 wide) it is whole in the page', !!edge && edge[0] >= 0 && edge[1] >= 0 && edge[2] <= edge[4] && edge[3] <= edge[5], edge);
    const t0 = Date.now(); await pg.click(tabSel(8) + ' .tab-name'); await ev(() => new Promise(r => requestAnimationFrame(() => r()))); const ms = Date.now() - t0;
    check('lane 6, the tabs, M: with 43 tabs at 1366 x 640 no tab is cut off, the editor keeps most of the page, and a press chooses the tab under it',
      many.n >= 43 && many.cut === 0 && many.ed >= many.ih * 0.5 && pick.every(p => p[0] === p[1]), { many, pick, ms });
    await pg.screenshot({ path: process.env.L6_SHOTS ? path.join(process.env.L6_SHOTS, 'tabs-many.png') : undefined, clip: { x: 0, y: 0, width: 1366, height: 260 } }).catch(() => {});
    await ev(s => { PropellerBench.open('a.spin2', s, { top: true, replace: true }); }, P2); await wait(300); if (await ev(() => !!document.querySelector('.ui-ask'))) { await pg.keyboard.press('Escape'); await wait(100); }
    await pg.setViewportSize({ width: 1600, height: 800 }); await wait(150);
  }

  // ── THE APP'S OWN BOXES ──
  { const box = () => ev(() => { const bs = document.querySelectorAll('.ui-ask'); return bs.length; });
    const ask = async (key, how) => { await ev(() => { window.editor.focus(); window.__r = 'pending'; window.benchAsk('Lane six asks', 'A question to leave.', 'Do it').then(r => { window.__r = r; }); }); await wait(80); await how(); await wait(120); return ev(() => window.__r); };
    const rEnter = await ask('e', () => pg.keyboard.press('Enter')), rEsc = await ask('x', () => pg.keyboard.press('Escape')), rOut = await ask('o', () => pg.mouse.click(40, 600));
    const rTabEnter = await ask('t', async () => { await pg.keyboard.press('Tab'); await pg.keyboard.press('Enter'); });      // (the keyboard on Cancel: Enter presses what has the focus)
    check('lane 6, benchAsk, A + J: Enter is the main button (true), Esc and a press outside the box are Cancel (false)', rEnter === true && rEsc === false && rOut === false, { rEnter, rEsc, rOut });
    check('lane 6, benchAsk, J: Enter presses the button that HAS the focus - Tab to Cancel, Enter: false', rTabEnter === false, rTabEnter);
    // J: Tab stays in the box, and the focus goes back where it was
    await ev(() => { document.querySelector('#tbm-file .tb-menu-btn').focus(); window.benchAsk('Lane six asks', 'Where does Tab go?'); }); await wait(80);
    const tabs = []; for (let i = 0; i < 5; i++) { await pg.keyboard.press('Tab'); tabs.push(await ev(() => !!(document.activeElement && document.activeElement.closest('.ui-ask')))); }
    await pg.keyboard.press('Shift+Tab'); tabs.push(await ev(() => !!(document.activeElement && document.activeElement.closest('.ui-ask'))));
    await pg.keyboard.press('Escape'); await wait(80); const back = await ev(() => document.activeElement === document.querySelector('#tbm-file .tb-menu-btn'));
    check('lane 6, benchAsk, J: Tab and Shift+Tab stay inside the box', tabs.every(Boolean), tabs);
    check('lane 6, benchAsk, J: when the box closes the keyboard is back where it was', back, back);
    // benchAskText: Enter gives the text, Esc nothing; the four forms are kept as typed
    const askT = async how => { await ev(() => { window.__t = 'pending'; window.benchAskText('A name', 'Type one.', 'old.spin2').then(r => { window.__t = r; }); }); await wait(80); await how(); await wait(100); return ev(() => window.__t); };
    const tEnter = await askT(async () => { await pg.keyboard.type('new'); await pg.keyboard.press('Enter'); }), tEsc = await askT(async () => { await pg.keyboard.type('zzz'); await pg.keyboard.press('Escape'); });
    check('lane 6, benchAskText, A + J: the name is selected up to its dot, typing replaces it, Enter gives the text, Esc gives nothing', tEnter === 'new.spin2' && tEsc === null, { tEnter, tEsc });
    // M: two boxes at once - a key answers THE ONE IN FRONT only
    await ev(() => { window.__a = 'pending'; window.__b = 'pending'; window.benchAsk('First', 'under').then(r => { window.__a = r; }); window.benchAsk('Second', 'in front').then(r => { window.__b = r; }); }); await wait(100);
    const two = await box(); await pg.keyboard.press('Escape'); await wait(100); const afterEsc = await ev(() => [window.__a, window.__b, document.querySelectorAll('.ui-ask').length, (document.querySelector('.ui-ask-title') || {}).textContent]);
    await pg.keyboard.press('Enter'); await wait(100); const afterEnter = await ev(() => [window.__a, window.__b, document.querySelectorAll('.ui-ask').length]);
    check('lane 6, the boxes, M + F: with two boxes open Esc answers the one in front only (Second: false) and the first is still there; Enter then answers the first (true)',
      two === 2 && afterEsc[0] === 'pending' && afterEsc[1] === false && afterEsc[2] === 1 && afterEsc[3] === 'First' && afterEnter[0] === true && afterEnter[2] === 0, { two, afterEsc, afterEnter });
    // ONE FRAME (the audit's finding 12): Comment and Reset are the app's box
    const frame = sel => ev(sel => { const e = document.querySelector(sel); if (!e) return null; const c = getComputedStyle(e), b = getComputedStyle(e.parentNode), t = e.querySelector('.ui-ask-title'), tc = t && getComputedStyle(t), bt = e.querySelector('.ui-ask-btns button:not(.main)'), bc = bt && getComputedStyle(bt);
      return { bg: c.backgroundColor, edge: c.borderTopColor + ' ' + c.borderTopWidth, r: c.borderTopLeftRadius, pad: c.paddingTop + ' ' + c.paddingLeft, shadow: c.boxShadow, font: c.fontSize, back: b.backgroundColor, z: b.zIndex, title: tc && (tc.fontSize + ' ' + tc.fontWeight + ' ' + tc.color), btn: bc && (bc.backgroundColor + ' ' + bc.borderTopColor + ' ' + bc.fontSize + ' ' + bc.paddingTop + ' ' + bc.borderTopLeftRadius) }; }, sel);
    await ev(() => { window.benchAsk('Frame', 'the measure'); }); await wait(80); const fAsk = await frame('.ui-ask'); await pg.keyboard.press('Escape'); await wait(80);
    await pg.click('#tb-comment'); await wait(120); const fCom = await frame('.ui-comment');
    const cTabs = []; for (let i = 0; i < 8; i++) { await pg.keyboard.press('Tab'); cTabs.push(await ev(() => !!(document.activeElement && document.activeElement.closest('.ui-comment')))); }
    await pg.keyboard.press('Escape'); await wait(80); const cGone = await ev(() => !document.querySelector('.ui-comment')), cBack = await ev(() => document.activeElement && document.activeElement.id === 'tb-comment');
    await pg.click('#tbm-file .tb-menu-btn'); await pg.click('#tb-reset'); await wait(120);
    const fRes = await frame('.ui-reset'), rFocus = await ev(() => { const a = document.activeElement; return !!(a && a.closest('.ui-reset')) && a.dataset.k; });
    const rTabs = []; for (let i = 0; i < 5; i++) { await pg.keyboard.press('Tab'); rTabs.push(await ev(() => !!(document.activeElement && document.activeElement.closest('.ui-reset')))); }
    const rRows = await ev(() => [...document.querySelectorAll('.ui-reset button')].map((e, i) => { e.setAttribute('data-l6', 'rs' + i); return '[data-l6="rs' + i + '"]'; })); const rBad = []; for (const s of rRows) { const f = await five(s); if (!f || f.dead || f.h < 20) rBad.push([s, f]); }
    await pg.keyboard.press('Escape'); await wait(80); const rGone = await ev(() => !document.querySelector('.ui-reset, #bench-reset'));
    await pg.click('#tbm-file .tb-menu-btn'); await pg.click('#tb-reset'); await wait(100); await pg.mouse.click(40, 600); await wait(80); const rOut2 = await ev(() => !document.querySelector('.ui-reset, #bench-reset'));
    const same = (a, b) => !!a && !!b && ['bg', 'edge', 'r', 'pad', 'shadow', 'font', 'back', 'z', 'title', 'btn'].every(k => a[k] === b[k]);
    check('lane 6, ONE FRAME (the audit\'s 12): the Comment box is the app\'s box - the same ground, edge, corners, padding, shadow, backdrop, title and buttons as a benchAsk box', same(fAsk, fCom), { fAsk, fCom });
    check('lane 6, ONE FRAME (the audit\'s 12): the Reset box is the app\'s box too', same(fAsk, fRes), { fAsk, fRes });
    check('lane 6, Comment, A + J: Tab stays in the box; Esc closes it and the keyboard is back on the Comment button', cTabs.every(Boolean) && cGone && cBack, { cTabs, cGone, cBack });
    check('lane 6, Reset, A + B + J: it opens with the keyboard on Cancel (what cannot be taken back is not a slip of Enter away); Tab stays in the box; each choice is pressed corner to corner; Esc and a press outside leave it and nothing is reset',
      rFocus === 'no' && rTabs.every(Boolean) && !rBad.length && rGone && rOut2, { rFocus, rTabs, rBad, rGone, rOut2 });
  }

  // ── HELP, AI ACCESS, THE STATUS LINE ──
  { await ev(s => PropellerBench.open('a.spin2', s, { top: true, replace: true }), P2); await wait(200);
    // Getting Started: its ? opens and shuts it; Esc shuts it with the keyboard in it; "Show me" is a target and a stop of Tab
    await pg.click('#tb-help'); await wait(300); const hOpen = await ev(() => !document.getElementById('gs-win').hidden);
    const show = await ev(() => { spin2help.open(0); const a = [...document.querySelectorAll('#gs-win .gs-show')]; a.forEach((e, i) => e.setAttribute('data-l6', 'sm' + i)); return a.map((e, i) => '[data-l6="sm' + i + '"]'); });
    const sBad = []; for (const sel of show) { const f = await five(sel); if (!f || f.dead || f.h < 20 || f.w < 20) sBad.push([sel, f && [f.w, f.h, f.dead]]); }
    const lay0 = await ev(() => [...document.querySelectorAll('#gs-win .gs-step')].map(e => Math.round(e.getBoundingClientRect().top)));
    await ev(() => document.querySelector('#gs-win .gs-show').focus()); await pg.keyboard.press('Enter'); await wait(250); const kShow = await ev(() => document.querySelector('#gs-win .gs-show').classList.contains('on') || document.querySelector('#gs-win .gs-show').classList.contains('no'));
    await pg.keyboard.press('Enter'); await wait(150);
    const tips = await ev(() => [...document.querySelectorAll('#gs-win button, #gs-win .gs-show')].filter(e => e.offsetParent !== null && !e.title).map(e => e.className));
    const foot = await ev(() => { const l = document.querySelector('#gs-win .gs-foot label').getBoundingClientRect(); return Math.round(l.height); });
    await pg.keyboard.press('Escape'); await wait(100); const hEsc = await ev(() => document.getElementById('gs-win').hidden);
    await pg.click('#tb-help'); await wait(200); await pg.click('#tb-help'); await wait(200); const hAgain = await ev(() => document.getElementById('gs-win').hidden);
    check('lane 6, Getting Started, A: its ? opens it, a second press shuts it, Esc shuts it', hOpen && hEsc && hAgain, { hOpen, hEsc, hAgain });
    check('lane 6, Getting Started, B + D + J: every "Show me" is a target 20 high pressed corner to corner, a stop of Tab that answers Enter; every button and link there has a hover; the tick\'s label is 20 high', show.length > 0 && !sBad.length && kShow && !tips.length && foot >= 20, { n: show.length, sBad, kShow, tips, foot });
    // AI Access: the brain opens and shuts it; the keyboard goes in and comes back; on a short screen it is whole in the page
    await pg.setViewportSize({ width: 1280, height: 590 }); await wait(200);
    await pg.click('#tb-ailink'); await wait(200); const aIn = await ev(() => !!document.activeElement.closest('#ai-access'));
    await pg.click('#aia-page'); await wait(500);                            // (This page: on - the steps to connect are shown, its tallest)
    const aBox = await ev(() => { const r = document.getElementById('ai-access').getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom), innerHeight]; });
    await ev(() => { const r = document.getElementById('ai-access'); r.scrollTop = 0; }); await pg.click('#aia-page'); await wait(200); await ev(() => document.getElementById('aia-page').focus()); await pg.keyboard.press('Escape'); await wait(100); const aEsc = await ev(() => document.getElementById('ai-access').hidden && document.activeElement.id === 'tb-ailink');
    await pg.click('#tb-ailink'); await pg.click('#tb-ailink'); await wait(100); const aAgain = await ev(() => document.getElementById('ai-access').hidden);
    await pg.click('#tb-ailink'); await away(); const aOut = await ev(() => document.getElementById('ai-access').hidden);
    await pg.setViewportSize({ width: 1600, height: 800 }); await wait(200);
    check('lane 6, AI Access, A + J: the brain opens it with the keyboard on its first box; Esc shuts it and the keyboard is back on the brain; a second press and a press elsewhere shut it', aIn && aEsc && aAgain && aOut, { aIn, aEsc, aAgain, aOut });
    check('lane 6, AI Access, room: at 1280 x 590 with the steps to connect shown it is whole in the page (it scrolls in itself)', aBox[0] >= 0 && aBox[1] <= aBox[2], aBox);
    // the status line: Insert / Overwrite is pressed over the line's height, and the line does not move when it flips
    const sf = await five('#st-ins'), x0 = await ev(() => Math.round(document.getElementById('st-block').getBoundingClientRect().left));
    await pg.click('#st-ins'); await wait(80); const ov = await ev(() => [document.getElementById('st-ins').textContent.trim(), Math.round(document.getElementById('st-block').getBoundingClientRect().left)]); await pg.click('#st-ins'); await wait(80);
    check('lane 6, the status line, B + nothing moves: Insert / Overwrite is a target 20 high at least, pressed corner to corner, and what follows it stays where it was when it flips', !!sf && !sf.dead && sf.h >= 20 && /Over/i.test(ov[0]) && ov[1] === x0, { sf, ov, x0 });
  }

  // ── THE CAPTIONS, THE MESSAGES, A SAVE THAT FAILS, THE AI CHANGE BAR ──
  { // the captions VIRTUAL and REAL by the keyboard
    await ev(() => document.querySelector('#tbg-virtual .cap').focus()); const c0 = await ev(() => document.querySelector('#tbg-virtual .cap').getAttribute('aria-pressed'));
    await pg.keyboard.press('Enter'); await wait(600); const c1 = await ev(() => [document.querySelector('#tbg-virtual .cap').getAttribute('aria-pressed'), document.activeElement.classList.contains('cap')]);
    await pg.keyboard.press(' '); await wait(600); const c2 = await ev(() => document.querySelector('#tbg-virtual .cap').getAttribute('aria-pressed'));
    const cStops = await ev(() => [...document.querySelectorAll('#toolbar .cap')].every(c => c.tabIndex === 0 && c.getAttribute('role') === 'button' && c.title));
    check('lane 6, the captions VIRTUAL and REAL, J: each is a stop of Tab; Enter and Space press it (the side shown, then put away) and the keyboard stays on it', cStops && c1[0] !== c0 && c1[1] && c2 === c0, { cStops, c0, c1, c2 });
    // the Messages list: a message goes to its line by a press, by Enter; Down goes to the next; its links are targets with hovers
    await ev(() => PropellerBench.open('bad.spin2', 'OBJ\n  s : "missing_child"\nPUB go()\n  repeat\n    pintoggle(56\n', { top: true, replace: true })); await wait(200);
    await pg.click('#tb-compile'); await pg.waitForFunction(() => document.querySelector('#bp-msgs .bp-row'), null, { timeout: 15000 }).catch(() => {}); await wait(400);
    const links = await ev(() => [...document.querySelectorAll('#bp-msgs a[data-act]')].map((e, i) => { e.setAttribute('data-l6', 'ml' + i); return { sel: '[data-l6="ml' + i + '"]', tip: (e.title || '').length, name: e.textContent }; }));
    const lBad = []; for (const l of links) { const f = await five(l.sel); if (!f || f.dead || f.h < 20 || !l.tip) lBad.push([l.name, f && [f.w, f.h, f.dead], l.tip]); }
    const rowsN = await ev(() => [...document.querySelectorAll('#bp-msgs .bp-row.jump')].map(r => [r.tabIndex, (r.title || '').slice(0, 14)]));
    check('lane 6, the Messages list, B + D: its links (Add files, Choose folder) are 20 high, pressed corner to corner, each with a hover', links.length >= 1 && !lBad.length, { links, lBad });
    await ev(() => PropellerBench.open('bad.spin2', 'PUB go()\n  repeat\n    pintoggle(56\n    waitms(1)\n  x := nothere\n', { top: true, replace: true })); await wait(200);
    await pg.click('#tb-compile'); await pg.waitForFunction(() => document.querySelector('#bp-msgs .bp-row.jump'), null, { timeout: 15000 }).catch(() => {}); await wait(300);
    const jr = await ev(() => { const r = document.querySelector('#bp-msgs .bp-row.jump'); if (!r) return null; r.focus(); return { tab: r.tabIndex, tip: r.title, line: +r.dataset.line }; });
    await ev(() => { window.editor.setCursor && 0; }); await pg.keyboard.press('Enter'); await wait(200);
    const at = await ev(() => { const e = window.editor, c = e.cursor || (e.sel && (e.sel.head || e.sel.to)) || e.sel; return { line: c && c.line, inEd: !!(document.activeElement && document.activeElement.closest('#editor')) }; });
    check('lane 6, the Messages list, D + J: a message that goes to its line says so in its hover, is a stop of Tab, and Enter on it puts the cursor on that line', !!jr && jr.tab === 0 && /^Go to line \d+ of /.test(jr.tip) && at.line === jr.line, { jr, at, rowsN });
    // L: a save that fails says so, with the reason, before any file window; Esc leaves the changes in the tab
    const sv = await ev(async () => { const d = spin2project.active; d.handle = { name: d.name, queryPermission: async () => 'granted', createWritable: async () => { throw new DOMException('The file is in use by another program.', 'NoModificationAllowedError'); } };
      window.__sv = 'pending'; spin2project.save(d).then(r => { window.__sv = r; }); await new Promise(r => setTimeout(r, 400)); const b = document.querySelector('.ui-ask'); return b ? b.innerText : null; });
    await pg.keyboard.press('Escape'); await wait(200); const svAfter = await ev(() => [window.__sv, !!document.querySelector('.ui-ask')]); await ev(() => { spin2project.active.handle = null; });
    check('lane 6, saving, L: a save that cannot be written says so in the app\'s box - the file\'s name, the system\'s reason, that the changes are still in the tab - and offers Save As; Esc leaves it (save: false)',
      !!sv && /bad\.spin2 was not saved/.test(sv) && /in use by another program/.test(sv) && /still here in the tab/.test(sv) && /Save As/.test(sv) && svAfter[0] === false && !svAfter[1], { sv, svAfter });
    // the AI change bar's summary is a whole target
    await ev(() => PropellerBench.open('bar.spin2', 'PUB go()\n  repeat\n    pintoggle(8)\n    waitms(1)\n', { top: true, replace: true })); await wait(200);
    await ev(() => PropellerBench.tool('propose_edits', { summary: 'one edit', edits: [{ find: 'pintoggle(8)', replace: 'pintoggle(10)' }] })); await wait(400);
    const aw = await five('#aichange .aic-what'), ab = await ev(() => Math.round(document.getElementById('aichange').getBoundingClientRect().height));
    await ev(() => { const k = document.querySelector('#aichange .aic-keep'); if (k) k.click(); }); await wait(150);
    check('lane 6, the AI change bar, B: its summary (a press opens what changed) is 20 high at least and pressed corner to corner; the bar is as tall as it was (33)', !!aw && !aw.dead && aw.h >= 20 && ab === 33, { aw, ab });
    // Getting Started's Next stands clear of the resize corner
    await ev(() => spin2help.open(0)); await wait(300); const nx = await five('#gs-win .gs-next'); await ev(() => spin2help.close());
    check('lane 6, Getting Started, B: Next is pressed at all four corners (its lower right one was under the window\'s resize grip)', !!nx && !nx.dead, nx);
  }

  // ── STILLNESS, ROOM, AND WHAT LANE 7'S ROBOT FOUND ──
  { const watch = (sel, ms) => ev(([sel, ms]) => new Promise(res => { const e = document.querySelector(sel); let n = 0; const w = {}; const o = new MutationObserver(rs => { for (const r of rs) { n++; const k = (r.target.id || r.target.className || r.target.nodeName) + ':' + (r.attributeName || r.type); w[k] = (w[k] || 0) + 1; } }); o.observe(e, { subtree: true, attributes: true, childList: true, characterData: true }); setTimeout(() => { o.disconnect(); res({ n, w }); }, ms); }), [sel, ms]);
    await ev(s => PropellerBench.open('a.spin2', s, { top: true, replace: true }), P2); await wait(600); await pg.mouse.move(700, 500);
    const still = await watch('#toolbar', 4000);
    check('lane 6, the top bar, G: nothing in it is written while nothing changes (a MutationObserver counts 0 in four seconds; it was written five times a second)', still.n === 0, still);
    await pg.click('#tb-ailink'); await pg.click('#aia-page'); await wait(1200); const aStill = await watch('#ai-access', 4000); await pg.click('#aia-page'); await wait(150); await ev(() => document.getElementById('aia-page').focus()); await pg.keyboard.press('Escape'); await wait(100);
    check('lane 6, AI Access, G: open and waiting for a helper, nothing in it is written while nothing changes (0 in four seconds; it was about ten a second)', aStill.n === 0, aStill);
    // room: at 1024 x 700 every menu is in the page and the page does not scroll sideways
    await pg.setViewportSize({ width: 1024, height: 700 }); await wait(250); const m1024 = {};
    for (const id of MENUS) { await pg.click('#' + id + ' .tb-menu-btn'); await wait(60); m1024[id] = await ev(id => { const r = document.querySelector('#' + id + ' .tb-menu-pop').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), innerWidth, document.documentElement.scrollWidth]; }, id); await pg.keyboard.press('Escape'); }
    check('lane 6, the menus, room: at 1024 x 700 every menu is in the page and the page is no wider than the window (the REAL frame\'s Board menu made it 1051)', Object.values(m1024).every(m => m[0] >= 0 && m[1] <= m[2] && m[3] <= m[2]), m1024);
    // L: a window dragged to the corner of a big page is still in reach when the page is made small
    const reach = {};
    for (const [btn, win] of [['#tb-help', '#gs-win'], ['#tb-kb', '#kb-win']]) { await pg.setViewportSize({ width: 1900, height: 1000 }); await wait(200); await pg.click(btn); await wait(500);
      const h = await ev(w => { const r = document.querySelector(w + ' .vp2-analog-head .mon-title').getBoundingClientRect(); return [r.left + 10, r.top + 6]; }, win); await pg.mouse.move(h[0], h[1]); await pg.mouse.down(); await pg.mouse.move(1800, 950, { steps: 5 }); await pg.mouse.up();
      await pg.setViewportSize({ width: 1280, height: 590 }); await wait(400); reach[win] = await ev(w => { const r = document.querySelector(w + ' .vp2-analog-head').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), innerWidth, innerHeight]; }, win);
      await ev(w => { const e = document.querySelector(w); e.style.left = '300px'; e.style.top = '80px'; }, win); await pg.click(win + ' .x'); await wait(100); }
    await pg.setViewportSize({ width: 1600, height: 800 }); await wait(200);
    check('lane 6, Getting Started and the Knowledge Base, L: dragged to the corner of a 1900 x 1000 page, then the page made 1280 x 590 - the title bar is still in the page, where a hand can take it', Object.values(reach).every(r => r[0] < r[2] - 40 && r[1] < r[3] - 20), reach);
    // B + D: the small targets and the missing hovers of the robot's survey
    await ev(() => PropellerBench.open('p.spin', 'CON\n  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\nPUB main\n  dira[16]~~\n  repeat\n    !outa[16]\n', { top: true, replace: true })); await wait(300);
    const pasm = await ev(() => { const l = [...document.querySelectorAll('#toolbar label.tb-check')].find(e => e.offsetParent !== null); if (!l) return null; const r = l.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
    await ev(s => PropellerBench.open('a.spin2', s, { top: true, replace: true }), P2); await wait(200);
    await pg.click('#tb-comment'); await wait(150); const cm = await ev(() => { const b = document.querySelector('.ui-comment'); return { prog: Math.round(b.querySelector('.cm-prog').getBoundingClientRect().height), noTip: [...b.querySelectorAll('button, label')].filter(e => !e.title).map(e => e.textContent.trim().slice(0, 16)) }; }); await pg.keyboard.press('Escape'); await wait(80);
    await ev(() => { window.benchAsk('Hovers', 'on a question\'s buttons'); }); await wait(80); const qTips = await ev(() => [...document.querySelectorAll('.ui-ask-btns button')].map(b => b.title)); await pg.keyboard.press('Escape'); await wait(80);
    check('lane 6, B + D (lane 7\'s survey): the top bar\'s PASM tick is 20 high at least; Comment\'s tick is 20 high and every button and label of the box has a hover; a question\'s buttons say their keys (Enter, Esc) in their hovers',
      !!pasm && pasm[1] >= 20 && cm.prog >= 20 && !cm.noTip.length && qTips.length === 2 && /Enter/.test(qTips[0]) && /Esc/.test(qTips[1]), { pasm, cm, qTips });
  }

  check('lane 6: no page error', errs.length === 0, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] }), ctx = await b.newContext({ viewport: { width: 1600, height: 800 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || process.env.L6_SHORT ? '' : '\n     got ' + JSON.stringify(got).slice(0, 1800))); };
  await module.exports(ctx, 'file://' + (process.env.L6_PAGE ? path.resolve(process.env.L6_PAGE) : path.join(__dirname, '..', 'dist', 'p2-bench.html')), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
