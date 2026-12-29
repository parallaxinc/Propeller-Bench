// LANE 5 OF THE COMFORT AUDIT (24 Dec 2026): THE ADD-ONS WINDOW (the list, Open, the code window) AND EVERY ADD-ON'S OWN WINDOW FRAME, held to
// STYLE-GUIDE section 11, rules A to M. (An add-on's PAGE is not looked at here: tests/addon-look-checks.js.) The program has TWO uses of one
// add-on (X and Y of l5plain, a test add-on with no page of its own: the app's plain window with its settings to type) so that each check
// works ONE and looks at the other.
// Alone: node tests/lane-5-addons-checks.js   (not registered in run.js: the integrator does that)
const path = require('path'), fs = require('fs');
const AD = path.join(__dirname, 'addons'), rd = f => fs.readFileSync(path.join(AD, f), 'utf8');
const PLAIN = `addon({
  about: { name: 'l5plain', describes: 'a test part with two settings and no page of its own', use: 'none' },
  pins: [{ name: 'A', dir: 'in' }, { name: 'B', dir: 'in', optional: true }],
  settings: [{ name: 'count', default: 4, min: 0, max: 100000, says: 'how many' }, { name: 'label', default: 'x', says: 'a word' }],
  make(cfg) { return { n: 0, count: cfg.count }; },
  edge(s) { s.n++; },
  view(s) { return { n: s.n, count: s.count }; },
});
`;
const PROG = `{ addon l5plain X
  A=P0
  count=4
}
{ addon l5plain Y
  A=P1
  count=7
}
PUB go()
  repeat
    waitms(100)
`;
module.exports = async function lane5AddonsChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  // a row of the typing box's menu, pressed if it is there and can be pressed: a missing or dimmed row makes the check after it fail and say what it got - it does not make the unit throw
  const pickRow = async t => { const b = await pg.$('.field-menu button:has-text("' + t + '")'); if (!b) return false; try { await b.click({ timeout: 3000 }); return true; } catch (x) { return false; } };
  await pg.setViewportSize({ width: 1600, height: 1000 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2addons && window.spin2appTheme);
  const e = (f, a) => pg.evaluate(f, a), wait = ms => pg.waitForTimeout(ms);
  const poll = async (f, ms = 6000) => { const t0 = Date.now(); for (;;) { let v = null; try { v = await f(); } catch {} if (v) return v; if (Date.now() - t0 > ms) return null; await wait(80); } };
  const text = () => e(() => (window.spin2project && spin2project.top ? spin2project.top.buf.text : window.editor.text));
  // (the newcomer, FINDINGS-9) with no add-on listed yet, the window does not point at a button that is not there
  { await e(() => spin2addons.openList()); await wait(400);
    const z = await e(() => { const w = document.getElementById('ao-list'); return { rows: w.querySelectorAll('.ao-row').length, says: (w.querySelector('.ao-h') || {}).textContent || '', addBtn: [...w.querySelectorAll('button')].some(b => /Add to program/.test(b.textContent)) }; });
    check('lane 5 add-ons, L: with no add-on listed, "On the board · none" does not say "Add to program, below" (there is no such button yet) - it says an add-on is needed first', z.rows > 0 || (!z.addBtn && !/Add to program/.test(z.says) && /once you have an add-on/.test(z.says)), z);
    await e(() => document.querySelector('#ao-list .vp2-analog-head button.x').click()); }
  for (const s of [PLAIN, rd('leds.addon.txt'), rd('74HC595.addon.txt'), rd('keypad4x4.addon.txt'), rd('memory.addon.txt'), rd('hex_convert.addon.txt'), rd('HALFBRIDGE.addon.txt'), rd('motor.addon.txt'), rd('encoder.addon.txt'), rd('table_maker.addon.txt')]) { const r = await e(s => PropellerBench.tool('addon', { action: 'put', source: s }), s); if (r && r.error) throw new Error('put: ' + JSON.stringify(r.error)); }
  await e(t => PropellerBench.open('lane5ao.spin2', t, { top: true, replace: true }), PROG); await wait(300);
  await e(() => spin2addons.openList()); await wait(400);
  const sizes = sel => e(sel => [...document.querySelectorAll(sel)].filter(x => x.offsetParent).map(x => { const r = x.getBoundingClientRect(); return [(x.textContent || x.className).trim().slice(0, 18), Math.round(r.width), Math.round(r.height)]; }), sel);

  // ── B: the list's buttons ──
  { const b = await sizes('#ao-list .ao-list button, #ao-list .vp2-analog-head button.x'), small = b.filter(x => x[1] < 20 || x[2] < 20);
    check('lane 5 add-ons, B: every button of the Add-ons window - Configure, Remove, Open, Add to program, View / edit code, Export, Add from a file, close - is 20 px or more each way', b.length > 30 && !small.length, { n: b.length, small: small.slice(0, 6) });
    const r = await e(() => { const w = document.getElementById('ao-list'), r = w.getBoundingClientRect(); return { in: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, over: w.scrollWidth - w.clientWidth, head: getComputedStyle(w.querySelector('.vp2-analog-head')).position }; });
    check('lane 5 add-ons, M: ten add-ons and two on the board - the window is on the page, scrolls only up and down, and keeps its title bar', r.in && r.over <= 0 && r.head === 'sticky', r);
  }

  // ── G: it stays still ──
  { const n = await e(() => new Promise(done => { const w = document.getElementById('ao-list'); let n = 0; const o = new MutationObserver(ms => { n += ms.length; }); o.observe(w, { subtree: true, childList: true, attributes: true, characterData: true }); setTimeout(() => { o.disconnect(); done(n); }, 3000); }));
    check('lane 5 add-ons, G: a MutationObserver on the Add-ons window counts nothing in 3 s while nothing changes', n === 0, { n });
  }

  // ── J: the keyboard - a press that redraws the list does not throw the focus away ──
  { await e(() => { const b = document.querySelector('#ao-list button[data-use="74HC595"]'); b.focus(); }); await pg.keyboard.press('Enter'); await wait(500);
    const f = await e(() => { const a = document.activeElement; return { tag: a && a.tagName, use: a && a.dataset && a.dataset.use, inList: !!a && !!a.closest && !!a.closest('#ao-list'), rows: document.querySelectorAll('#ao-list .ao-row').length }; });
    const had = /\{ addon 74HC595/.test(await text());
    check('lane 5 add-ons, J: Add to program pressed with the keyboard (Enter) puts the block in, the list is drawn again with the new one on the board - and the focus is still on that Add to program button, not lost to the page', had && f.inList && f.use === '74HC595', f);
    // H: Remove says how it is taken back, and Ctrl+Z in the editor does it
    await e(() => { const b = document.querySelector('#ao-list button[data-rm="74HC595"]'); b.focus(); }); await pg.keyboard.press('Enter'); await wait(400);
    const f2 = await e(() => { const a = document.activeElement; return { inList: !!a && !!a.closest && !!a.closest('#ao-list'), tag: a && a.tagName }; }), gone = !/\{ addon 74HC595/.test(await text());
    check('lane 5 add-ons, J: Remove pressed with the keyboard takes the block out - the button is gone with its row, and the focus stays in the Add-ons window (on the row that took its place, or the window)', gone && f2.inList, { gone, f2 });
  }

  // ── M / F: two uses of one add-on, each window its own ──
  await e(() => { spin2addons.open('X'); spin2addons.open('Y'); }); await wait(900);
  const win = n => `.ao-win[data-addon="${n}"]`;
  { const b = await sizes(`${win('X')} .vp2-analog-head button.x, ${win('X')} select, ${win('X')} input, ${win('X')} .ao-body button`), small = b.filter(x => x[2] < 20 || x[1] < 20);
    check('lane 5 add-ons, B: an add-on\'s window - its close button, its pin drop-downs and its settings\' fields are 20 px high or more', b.length >= 4 && !small.length, { small, b });
    const t = await e(() => Object.fromEntries(['X', 'Y'].map(n => { const w = document.querySelector(`.ao-win[data-addon="${n}"]`); return [n, [w.querySelector('.mon-title').textContent, w.querySelector('.ao-type').textContent, w.querySelector('.ao-state').textContent, [...w.querySelectorAll('[data-set]')].map(i => i.value).join(',')]]; })));
    check('lane 5 add-ons, M: two uses of one add-on open at once - each window has its own name, its own settings (X: 4, Y: 7), both in setup', t.X.join('|') === 'X|l5plain|setup|4,x' && t.Y.join('|') === 'Y|l5plain|setup|7,x', t);
    // one's pin changed: only its block
    await pg.selectOption(`${win('Y')} select[data-pin="A"]`, 'P9'); await wait(500); const s1 = await text();
    check('lane 5 add-ons, F: Y\'s pin A set to P9 in Y\'s window - Y\'s block says A=P9, X\'s still A=P0', /addon l5plain Y\s*\n\s*A=P9/.test(s1) && /addon l5plain X\s*\n\s*A=P0/.test(s1), s1.slice(0, 120));
    // K: a setting that takes a number
    const setv = async (n, k, v) => { await e(([n, k]) => { const i = document.querySelector(`.ao-win[data-addon="${n}"] [data-set="${k}"]`); i.focus(); i.select(); }, [n, k]); await pg.keyboard.type(v); await pg.keyboard.press('Enter'); await wait(450); };
    const got = [];
    for (const v of ['$FF', '0xFF', '%1111_1111', '2_55', ' 255 ']) { await setv('X', 'count', '9'); await setv('X', 'count', v); got.push([v, ((await text()).match(/addon l5plain X[\s\S]*?count=(\S+)/) || [])[1]]); }
    const yStill = /addon l5plain Y[\s\S]*?count=7/.test(await text());
    check('lane 5 add-ons, K: $FF, 0xFF, %1111_1111, 2_55 and " 255 " typed into a number setting of X are all count=255 in X\'s block (Enter writes) - Y\'s count is still 7', got.every(g => g[1] === '255') && yStill, { got, yStill });
    await setv('X', 'count', 'zz'); const bad = await e(() => { const i = document.querySelector('.ao-win[data-addon="X"] [data-set="count"]'), p = document.querySelector('.ao-win[data-addon="Y"] [data-set="count"]'); return { val: i.value, edge: getComputedStyle(i).borderTopColor, plain: getComputedStyle(p).borderTopColor, why: i.title }; });
    const kept = ((await text()).match(/addon l5plain X[\s\S]*?count=(\S+)/) || [])[1];
    check('lane 5 add-ons, K: zz typed into a number setting is not thrown away and not written - the box keeps it, its edge red, its hover says why; the block still says count=255', bad.val === 'zz' && bad.edge !== bad.plain && /number/i.test(bad.why) && kept === '255', { bad, kept });
    // A: Esc in a setting's box puts back what was there
    await e(() => { const i = document.querySelector('.ao-win[data-addon="X"] [data-set="count"]'); i.focus(); i.select(); }); await pg.keyboard.type('77'); await pg.keyboard.press('Escape'); await wait(300);
    const escd = await e(() => { const i = document.querySelector('.ao-win[data-addon="X"] [data-set="count"]'); return { val: i.value, bad: i.classList.contains('bad') }; });
    check('lane 5 add-ons, A: Esc in a setting\'s box leaves it and writes nothing - the box says what the block says (255), 77 is gone, the red edge too', escd.val === '255' && !escd.bad && ((await text()).match(/addon l5plain X[\s\S]*?count=(\S+)/) || [])[1] === '255', escd);
    // A: "a node..." chosen and left empty: the drop-down comes back
    await pg.selectOption(`${win('X')} select[data-pin="A"]`, '~'); await wait(200); const box = await e(() => !!document.querySelector('.ao-win[data-addon="X"] input[data-node="A"]'));
    await pg.keyboard.press('Escape'); await wait(500); const after = await e(() => { const w = document.querySelector('.ao-win[data-addon="X"]'), s = w.querySelector('select[data-pin="A"]'); return { sel: !!s, val: s && s.value, box: !!w.querySelector('input[data-node="A"]') }; });
    await pg.selectOption(`${win('X')} select[data-pin="A"]`, '~'); await wait(200); await pg.click(`${win('X')} .mon-title`); await wait(500); const after2 = await e(() => { const w = document.querySelector('.ao-win[data-addon="X"]'), s = w.querySelector('select[data-pin="A"]'); return { sel: !!s, val: s && s.value }; });
    check('lane 5 add-ons, A: "a node…" chosen for a pin gives a name box; left empty by Esc, or by a press elsewhere, the pin\'s drop-down is back as it was (P0) and the block is untouched', box && after.sel && after.val === 'P0' && !after.box && after2.sel && after2.val === 'P0' && /addon l5plain X\s*\n\s*A=P0/.test(await text()), { box, after, after2 });
    // K: a node's name that cannot be one
    await pg.selectOption(`${win('X')} select[data-pin="A"]`, '~'); await wait(200); await pg.keyboard.type('9 bad'); await pg.keyboard.press('Enter'); await wait(300);
    const nb = await e(() => { const i = document.querySelector('.ao-win[data-addon="X"] input[data-node="A"]'); return i ? { val: i.value, bad: i.classList.contains('bad'), why: i.title } : null; });
    await pg.keyboard.press('Escape'); await wait(400);
    check('lane 5 add-ons, K: a node name that cannot be one ("9 bad") stays in its box, the edge red, the hover saying what a name is - nothing is written', nb && nb.val === '9 bad' && nb.bad && /name/i.test(nb.why) && /addon l5plain X\s*\n\s*A=P0/.test(await text()), nb);
    // closing one leaves the other
    await pg.click(`${win('X')} .vp2-analog-head button.x`); await wait(200); const shut = await e(() => ({ x: document.querySelector('.ao-win[data-addon="X"]').hidden, y: document.querySelector('.ao-win[data-addon="Y"]').hidden }));
    check('lane 5 add-ons, M: X\'s close button shuts X\'s window and leaves Y\'s open', shut.x && !shut.y, shut);
    await e(() => spin2addons.open('X')); await wait(500);
  }

  // ── G: an add-on's window in setup stays still ──
  { const n = await e(() => new Promise(done => { const w = document.querySelector('.ao-win[data-addon="Y"]'); let n = 0; const what = {}; const o = new MutationObserver(ms => { for (const m of ms) { n++; const k = m.type + ' ' + (m.attributeName || '') + ' ' + (m.target.className || m.target.nodeName); what[k] = (what[k] || 0) + 1; } }); o.observe(w, { subtree: true, childList: true, attributes: true, characterData: true }); setTimeout(() => { o.disconnect(); done({ n, what }); }, 3000); }));
    check('lane 5 add-ons, G: an add-on\'s window in setup is written by nothing in 3 s while nothing changes', n.n === 0, n);
  }
  // live: the two windows, each its own state; the foot's clock runs, the rest is still
  { await e(() => PropellerBench.tool('live_p2', { action: 'start' })); await pg.waitForFunction(() => spin2vp2.active && spin2vp2.state && spin2vp2.state.seconds > 0.05, null, { timeout: 120000 }); await wait(900);
    const n = await e(() => new Promise(done => { const w = document.querySelector('.ao-win[data-addon="Y"]'); let n = 0; const what = {}; const o = new MutationObserver(ms => { for (const m of ms) { if (m.target.closest && m.target.closest('.ao-foot')) continue; if (m.target.parentNode && m.target.parentNode.closest && m.target.parentNode.closest('.ao-foot')) continue; n++; const k = m.type + ' ' + (m.attributeName || '') + ' ' + (m.target.className || m.target.nodeName); what[k] = (what[k] || 0) + 1; } }); o.observe(w, { subtree: true, childList: true, attributes: true, characterData: true }); setTimeout(() => { o.disconnect(); done({ n, what, st: w.querySelector('.ao-state').textContent }); }, 3000); }));
    check('lane 5 add-ons, G: live, an add-on\'s window whose view stands still is written nowhere but in its foot\'s clock (its state chip, its table and its pins are not written again at every report)', n.st === 'live' && n.n === 0, n);
    await e(() => spin2vp2.stop()); await wait(300);
  }

  // ── the code window ──
  { await e(() => spin2addons.showText('l5plain')); await wait(300);
    const b = await sizes('#ao-text .vp2-analog-head button:not(.pop-btn):not(.dock-btn):not(.dock-mv), #ao-text .vp2-analog-head select'), small = b.filter(x => x[2] < 20 || x[1] < 20);
    check('lane 5 add-ons, B: the code window\'s buttons (Check and keep, Revert, Copy, close) and its Go to list are 20 px high or more', b.length >= 5 && !small.length, { small, b });
    // J: Tab indents in the code; Esc and then Tab leaves the box
    await pg.click('#ao-text .ao-code'); await pg.keyboard.press('Control+Home'); await pg.keyboard.press('Tab'); await wait(60);
    const ind = await e(() => { const c = document.querySelector('#ao-text .ao-code'); return { two: c.value.startsWith('  addon('), in: document.activeElement === c }; });
    await pg.keyboard.press('Escape'); await pg.keyboard.press('Tab'); await wait(80); const out = await e(() => { const c = document.querySelector('#ao-text .ao-code'); return { left: document.activeElement !== c, tag: document.activeElement && document.activeElement.tagName, val: c.value.startsWith('  addon('), hint: c.title }; });
    check('lane 5 add-ons, J: in the code box Tab indents (two spaces, the focus stays) - and Esc, then Tab, leaves the box for the next control (the box\'s hover says so): the keyboard is not held in it', ind.two && ind.in && out.left && out.val && /Esc/.test(out.hint), { ind, out });
    // H: closing with a change asks first; Cancel keeps the change, Esc in that box is Cancel
    await pg.click('#ao-text .vp2-analog-head button.x'); await wait(250); const asked = await e(() => { const a = document.querySelector('.ui-ask'); return a ? a.querySelector('.ui-ask-title').textContent : null; });
    await pg.keyboard.press('Escape'); await wait(250); const still = await e(() => ({ open: !document.getElementById('ao-text').hidden, edited: !document.querySelector('#ao-text .ao-edited').hidden, ask: !!document.querySelector('.ui-ask') }));
    check('lane 5 add-ons, H: the code window closed with a change not kept asks first (what would be lost); Esc there is Cancel - the window and the change are still there', /Leave your changes to l5plain/.test(asked || '') && still.open && still.edited && !still.ask, { asked, still });
    await pg.click('#ao-text .ao-revert'); await wait(100); await pg.click('#ao-text .vp2-analog-head button.x'); await wait(200);
  }

  // ── C: the browser's own menu never comes over the app's own parts ──
  { await e(() => { spin2addons.openList(); spin2addons.open('Y'); spin2addons.showText('l5plain'); }); await wait(600);
    const rc = sel => e(sel => { const x = document.querySelector(sel); if (!x) return 'none'; const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }); x.dispatchEvent(ev); return ev.defaultPrevented; }, sel);
    const r = { card: await rc('#ao-list .ao-row'), btn: await rc('#ao-list .ao-row button'), listBar: await rc('#ao-list .vp2-analog-head'), winBar: await rc('.ao-win[data-addon="Y"] .mon-title'), foot: await rc('.ao-win[data-addon="Y"] .ao-foot'), pin: await rc('.ao-win[data-addon="Y"] .ao-pins'), codeBar: await rc('#ao-text .vp2-analog-head'),
      field: await rc('.ao-win[data-addon="Y"] [data-set="count"]'), code: await rc('#ao-text .ao-code') };
    await pg.click('#ao-text .vp2-analog-head button.x'); await wait(150);
    await e(() => { document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });      // a press elsewhere shuts the field's menu
    check('lane 5 add-ons, C: a right click on a card, a button, a window\'s bar, its pin row, its foot, a setting\'s box or the code does not bring the browser\'s menu',
      r.card === true && r.btn === true && r.listBar === true && r.winBar === true && r.foot === true && r.pin === true && r.codeBar === true && r.field === true && r.code === true, r);
  }

  // ── J (from lane 6): Open in the Add-ons list is a main button, and the keyboard on it shows the main button's mark ──
  { await e(() => spin2addons.openList()); await wait(300);
    const has = await e(() => !!document.querySelector('#ao-list .ao-btns button.ao-open'));
    if (has) { await pg.focus('#ao-list .ao-btns button.ao-open'); await pg.keyboard.press('Shift+Tab'); await pg.keyboard.press('Tab'); await wait(80); }
    const mk = await e(() => { const a = document.activeElement; if (!a || !a.matches('.ao-open')) return null; const c = getComputedStyle(a); return { main: a.classList.contains('main'), outline: c.outlineStyle + ' ' + c.outlineWidth + ' ' + c.outlineColor }; });
    check('lane 5 add-ons, J: Open in the Add-ons list is a main button (class main), and the keyboard on it shows the main button\'s mark - an outline of 2 px, #4d8dff', has && !!mk && mk.main && mk.outline === 'solid 2px rgb(77, 141, 255)', { has, mk });
  }

  // ── C: a text field has the app's own menu - Cut, Copy, Paste, Select all (Chip, 24 Dec, 22:17) ──
  { await e(() => { spin2addons.open('X'); spin2addons.open('Y'); }); await wait(500);
    await e(() => { let k = 0; for (const n of ['X', 'Y']) { const w = document.querySelector('.ao-win[data-addon="' + n + '"]'); w.style.left = (420 + 360 * k++) + 'px'; w.style.top = '90px'; w.style.right = 'auto'; } const l = document.getElementById('ao-list'); if (l) l.querySelector('button.x').click(); }); await wait(150);      // side by side, nothing over them
    const F = n => win(n) + ' [data-set="label"]', menu = () => e(() => { const m = [...document.querySelectorAll('.field-menu')]; return { n: m.length, items: m[0] ? [...m[0].children].map(b => b.textContent.trim() + (b.disabled || b.hasAttribute('aria-disabled') ? ' (dim)' : '')) : [], h: m[0] ? Math.min(...[...m[0].children].map(b => Math.round(b.getBoundingClientRect().height))) : 0, shape: !!m[0] && m[0].classList.contains('bench-menu') }; });
    const st = sel => e(sel => { const f = document.querySelector(sel); return { v: f.value, a: f.selectionStart, b: f.selectionEnd, focus: document.activeElement === f }; }, sel), xv0 = (await st(F('X'))).v, yv0 = (await st(F('Y'))).v;
    await pg.click(F('Y')); await pg.keyboard.press('End'); await pg.click(F('Y'), { button: 'right' }); await wait(120); const m1 = await menu();
    check('lane 5 add-ons, C: a right click in a setting\'s box opens the app\'s ONE menu of a typing box (window.benchFieldMenu) in the app\'s shape - Cut, Copy, Paste, Select all, each 20 px or more; with nothing selected Cut and Copy are dimmed, not left out',
      m1.n === 1 && m1.shape && m1.h >= 20 && JSON.stringify(m1.items) === JSON.stringify(['Cut (dim)', 'Copy (dim)', 'Paste', 'Select all']), m1);
    await pg.keyboard.press('Escape'); await wait(80); const esc = { ...(await menu()), ...(await st(F('Y'))), win: !!(await e(sel => { const w = document.querySelector(sel); return w && !w.hidden; }, win('Y'))) };
    await pg.click(F('Y'), { button: 'right' }); await wait(100); await pg.click(win('Y') + ' .mon-title'); await wait(80); const away = (await menu()).n;
    await pg.click(F('Y'), { button: 'right' }); await wait(100); await pg.keyboard.type('q'); await wait(80); const typed = { n: (await menu()).n, v: (await st(F('Y'))).v }; await pg.keyboard.press('Backspace');
    check('lane 5 add-ons, A: three ways out of a field\'s menu - Esc (the keyboard is back in the field, the value as it was, the window still open), a press elsewhere, and typing on goes to the field',
      esc.n === 0 && esc.focus && esc.v === yv0 && esc.win && away === 0 && typed.n === 0 && typed.v === yv0 + 'q', { esc, away, typed, yv0 });
    await pg.click(F('Y')); await pg.click(F('Y'), { button: 'right' }); await wait(100); await pickRow('Select all'); await wait(80); const all = await st(F('Y'));
    await pg.click(F('Y'), { button: 'right' }); await wait(100); const m2 = await menu(); await pickRow('Cut'); await wait(250); const cut = await st(F('Y'));
    await pg.keyboard.press('Control+z'); await wait(80); const undone = await st(F('Y'));
    check('lane 5 add-ons, C + H: Select all takes the whole of the box; with a selection Cut is offered, takes it out and leaves the keyboard in the box; Ctrl+Z puts it back',
      all.focus && all.a === 0 && all.b === yv0.length && yv0.length > 0 && m2.items[0] === 'Cut' && m2.items[1] === 'Copy' && cut.v === '' && cut.focus && undone.v === yv0, { all, m2, cut, undone });
    // by the keyboard: the Menu key in the box brings the same menu (its own keys and words are the shared piece's, held by its owners' checks)
    { await pg.click(F('Y')); await pg.keyboard.press('End'); await pg.keyboard.press('ContextMenu'); await wait(250); const k = await menu(); await pg.keyboard.press('Escape'); await wait(100); const k2 = { ...(await menu()), ...(await st(F('Y'))) };
      check('lane 5 add-ons, J: the Menu key in a setting\'s box brings the same one menu; Esc shuts it and the keyboard is in the box', k.n === 1 && k.items.length === 4 && k2.n === 0 && k2.focus, { k, k2 }); }
    // Paste: refused by the browser, it is said in the status line and nothing is changed; allowed, the clipboard's text takes the selection's place
    await pg.context().clearPermissions(); await pg.click(F('Y')); await pg.click(F('Y'), { button: 'right' }); await wait(250);
    const dimmed = await e(() => { const b = [...document.querySelectorAll('.field-menu button')].find(b => /^Paste/.test(b.textContent)); return b && (b.disabled || b.hasAttribute('aria-disabled')) ? b.title || 'dimmed' : ''; });      // (the shared menu may dim Paste beforehand and say why in its hover, or say it in the status line at the press)
    if (dimmed || !(await pg.$('.field-menu button:has-text("Paste")'))) await pg.keyboard.press('Escape'); else await pickRow('Paste'); await wait(500);      // (no Paste row at all: the check below fails and says what it got - the unit does not throw)
    const no = { v: (await st(F('Y'))).v, focus: (await st(F('Y'))).focus, dimmed, says: dimmed || await e(() => ((document.getElementById('st-diag') || {}).textContent || '') + ' | ' + ((document.getElementById('bp-status') || {}).textContent || '')) };      // (the page's status line; the build panel's line was mine's)
    await pg.context().grantPermissions(['clipboard-read', 'clipboard-write']); await e(() => navigator.clipboard.writeText('lane5\npaste'));
    await pg.click(F('Y')); await pg.keyboard.press('Control+a'); await pg.click(F('Y'), { button: 'right' }); await wait(100); await pickRow('Paste'); await wait(400);
    const yes = await st(F('Y')), xv1 = (await st(F('X'))).v; await pg.keyboard.press('Escape'); await wait(80); await pg.context().clearPermissions();
    check('lane 5 add-ons, C + L: Paste the browser refuses changes nothing and the status line says so and names Ctrl+V; Paste it allows puts the clipboard\'s text in the selection\'s place (a line break as a space in a one-line box)',
      no.v === yv0 && no.focus && /Ctrl\+V/.test(no.says) && yes.v === 'lane5 paste' && yes.focus, { no, yes });
    // M: two windows, one menu; the other window's box is not touched
    await pg.click(F('Y'), { button: 'right' }); await wait(80); await pg.click(F('X'), { button: 'right' }); await wait(100); const two = await menu(), xf = (await st(F('X'))).focus; await pg.keyboard.press('Escape'); await wait(60);
    await e(() => spin2addons.showText('l5plain')); await wait(400); await pg.click('#ao-text .ao-code', { button: 'right', position: { x: 60, y: 30 } }); await wait(100); const code = await menu(); await pg.keyboard.press('Escape'); await pg.click('#ao-text .vp2-analog-head button.x'); await wait(120);
    check('lane 5 add-ons, M: with two add-on windows open a right click in the second one\'s box moves the ONE menu there (never two), the first one\'s value was not touched by any of it; the code window\'s text has the same menu',
      two.n === 1 && xf && xv1 === xv0 && code.n === 1 && code.items.length === 4, { two, xf, xv0, xv1, code });
  }

  // ── I: where a window was dragged to, it opens again ──
  { const dragTo = (sel, dx, dy) => e(([sel, dx, dy]) => { const w = document.querySelector(sel), h = w.querySelector('.vp2-analog-head'), r = h.getBoundingClientRect(); h.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: r.left + 80, clientY: r.top + 10, button: 0 })); window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: r.left + 80 + dx, clientY: r.top + 10 + dy })); window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })); const q = w.getBoundingClientRect(); return [Math.round(q.left), Math.round(q.top)]; }, [sel, dx, dy]);
    await e(() => spin2addons.openList()); await wait(300);
    const l0 = await dragTo('#ao-list', 240, -60), y0 = await dragTo(win('Y'), -300, 120);
    // the suite's pages are made with window.__noDock = true (run.js), and with it lane 4's keeper of a window's place (spin2.winPlace) gives nothing back; a check
    // OF the kept places sets window.__keepPlace beside it (STYLE-GUIDE 8, the dock)
    await pg.addInitScript(() => { window.__keepPlace = true; });
    await pg.reload(); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2addons);
    await e(t => PropellerBench.open('lane5ao.spin2', t, { top: true, replace: true }), PROG.replace('A=P1', 'A=P9')); await wait(300);
    await e(() => { spin2addons.openList(); spin2addons.open('Y'); }); await wait(700);
    const at = sel => e(sel => { const q = document.querySelector(sel).getBoundingClientRect(); return [Math.round(q.left), Math.round(q.top)]; }, sel), l1 = await at('#ao-list'), y1 = await at(win('Y'));
    check('lane 5 add-ons, I: the Add-ons window and an add-on\'s window, each dragged to a place, open there again after the page is loaded anew', Math.abs(l1[0] - l0[0]) <= 1 && Math.abs(l1[1] - l0[1]) <= 1 && Math.abs(y1[0] - y0[0]) <= 1 && Math.abs(y1[1] - y0[1]) <= 1, { l0, l1, y0, y1 });
    // the code box's height, dragged by its corner (the browser writes it as the box's own height; the pointer let go keeps it), is the same after the next load
    { await e(() => spin2addons.showText('l5plain')); await wait(400);
      const h0 = await e(() => { const c = document.querySelector('#ao-text .ao-code'), h = Math.round(c.getBoundingClientRect().height); c.style.height = '300px'; c.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })); return h; });
      await pg.reload(); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2addons);
      await e(t => PropellerBench.open('lane5ao.spin2', t, { top: true, replace: true }), PROG.replace('A=P1', 'A=P9')); await wait(300); await e(() => { spin2addons.openList(); spin2addons.open('Y'); spin2addons.showText('l5plain'); }); await wait(700);
      const h1 = await e(() => Math.round(document.querySelector('#ao-text .ao-code').getBoundingClientRect().height));
      await e(() => { try { localStorage.removeItem('spin2.aoCodeH'); } catch {} document.querySelector('#ao-text .vp2-analog-head button.x').click(); });
      check('lane 5 add-ons, I: the code box made 300 px high is 300 px high after the page is loaded anew (it was ' + h0 + ')', h0 !== 300 && h1 === 300, { h0, h1 }); }
    const keeper = await e(() => { const a = JSON.parse(localStorage.getItem('spin2.aoPos') || '{}'), w = JSON.parse(localStorage.getItem('spin2.winPlace') || '{}'); return { mine: Object.keys(a), lane4: Object.keys(w).filter(k => /^ao-/.test(k)) }; });
    check('lane 5 add-ons, I: ONE keeper for each window - the Add-ons window\'s place is in lane 4\'s spin2.winPlace only, an add-on\'s own window\'s (it has no id) in spin2.aoPos only', keeper.mine.includes('win:y') && keeper.mine.every(k => /^win:/.test(k)) && keeper.lane4.includes('ao-list'), keeper);
    await e(() => { try { localStorage.removeItem('spin2.aoPos'); const w = JSON.parse(localStorage.getItem('spin2.winPlace') || '{}'); delete w['ao-list']; localStorage.setItem('spin2.winPlace', JSON.stringify(w)); } catch {} });
  }

  // ── EVERYWHERE ALIKE: the same windows for a P1 program (.spin) ──
  { await e(t => PropellerBench.open('lane5ao.spin', t, { top: true, replace: true }), PROG.replace(/PUB go\(\)[\s\S]*$/, 'PUB go\n  repeat\n    waitcnt(clkfreq / 10 + cnt)\n')); await wait(400);
    await e(() => { spin2addons.open('X'); spin2addons.open('Y'); }); await wait(900);
    const chip = await e(() => document.body.dataset.chip), opts = await e(() => document.querySelectorAll('.ao-win[data-addon="X"] select[data-pin="A"] option').length);
    await e(() => { const i = document.querySelector('.ao-win[data-addon="X"] [data-set="count"]'); i.focus(); i.select(); }); await pg.keyboard.type('$1F'); await pg.keyboard.press('Enter'); await wait(450);
    const src = await text(), x = (src.match(/addon l5plain X[\s\S]*?count=(\S+)/) || [])[1], y = (src.match(/addon l5plain Y[\s\S]*?count=(\S+)/) || [])[1];
    await pg.selectOption('.ao-win[data-addon="Y"] select[data-pin="A"]', '~'); await wait(200); await pg.keyboard.press('Escape'); await wait(500); const back = await e(() => { const s = document.querySelector('.ao-win[data-addon="Y"] select[data-pin="A"]'); return s && s.value; });
    check('lane 5 add-ons, EVERYWHERE ALIKE - a P1 program (.spin): the two windows offer the P1\'s 32 pins (and "a node…"), $1F typed into X\'s count is count=31 in X\'s block and Y\'s is still 7, and Y\'s "a node…" box left by Esc gives its drop-down back',
      chip === 'p1' && opts === 33 && x === '31' && y === '7' && /^P\d+$/.test(back || ''), { chip, opts, x, y, back });
  }

  // ── a short page ──
  { await pg.setViewportSize({ width: 1366, height: 640 }); await wait(300);
    const r = await e(() => { const w = document.getElementById('ao-list'), r = w.getBoundingClientRect(), x = w.querySelector('button.x').getBoundingClientRect(); return { h: Math.round(r.height), in: r.bottom <= innerHeight + 0.5 && r.top >= 0 && r.right <= innerWidth + 0.5, close: x.top >= 0 && x.right <= innerWidth && document.elementFromPoint(x.left + 11, x.top + 10) === w.querySelector('button.x') }; });
    check('lane 5 add-ons, M: on a 1366 x 640 page the Add-ons window with its ten add-ons is wholly on the page and its close button in reach', r.in && r.close, r);
    await pg.setViewportSize({ width: 1600, height: 1000 });
  }

  // ── THE GUIDE'S ADD-ONS TOPIC WALKED (25 Dec): what stopped or misled on the way ──
  { const os = require('os'), tmp = path.join(os.tmpdir(), 'lane 5 notes.txt'); fs.writeFileSync(tmp, 'these are notes, not an add-on\n');
    await e(() => { if (spin2vp2.active) spin2vp2.stop(); spin2addons.openList(); }); await wait(400);
    // several files in one go, one question
    const [fc] = await Promise.all([pg.waitForEvent('filechooser', { timeout: 8000 }).catch(() => null), pg.click('#ao-list [data-imp]')]);
    let ask = null, multi = false; if (fc) { multi = fc.isMultiple(); await fc.setFiles(multi ? [path.join(AD, 'NCV7724B.addon.txt'), path.join(AD, 'Compile_Spin_to_PASM.addon.txt'), tmp] : [path.join(AD, 'NCV7724B.addon.txt')]); await wait(700);
      ask = await e(() => { const q = document.querySelector('.ui-ask'); return q ? { text: q.textContent.replace(/\s+/g, ' ').slice(0, 90), boxes: document.querySelectorAll('.ui-ask').length, main: (q.querySelector('button.main') || {}).textContent } : null; });
      const ok = await pg.$('.ui-ask button.main'); if (ok) await ok.click(); await wait(900); }
    const after = await e(() => ({ status: (document.getElementById('st-diag') || {}).textContent + ' | ' + ((document.getElementById('bp-status') || {}).textContent || ''), rows: [...document.querySelectorAll('#ao-list .ao-row b')].map(b => b.textContent), ncv: ([...document.querySelectorAll('#ao-list .ao-row')].find(r => /^NCV7724B/.test(r.textContent)) || {}).textContent || '' }));
    check('lane 5 add-ons, the walk: Add from a file… takes SEVERAL files in one go with ONE question that names them ("Add “NCV7724B” and “Compile_Spin_to_PASM” to your add-ons?" - Add them); both are listed, and the file that is no add-on is named in the status line and left out (it took one file a time: three add-ons, three trips)',
      !!fc && multi && ask && ask.boxes === 1 && /“NCV7724B” and “Compile_Spin_to_PASM”/.test(ask.text) && ask.main === 'Add them' && after.rows.includes('NCV7724B') && after.rows.includes('Compile_Spin_to_PASM') && !after.rows.some(r => /notes/.test(r)) && /2 add-ons added/.test(after.status) && /lane 5 notes\.txt has no add-on name in it/.test(after.status), { multi, ask, status: after.status, rows: after.rows });
    check('lane 5 add-ons, the walk: an add-on\'s line in the list is its whole description - an apostrophe in it, written \\\' in its file, does not cut it short (NCV7724B\'s stopped at "the supply\\"; memory\'s at "the running program\\")',
      /the supply's volts/.test(after.ncv) && !/\\/.test(after.ncv), after.ncv.slice(0, 200));
    // a look at an add-on, then the LIST's Add to program: the window is the program's own at once - it does not go on saying "not in this program yet"
    await e(t => PropellerBench.open('lane5walk.spin2', t, { top: true, replace: true }), 'PUB go()\n  repeat\n    waitms(100)\n'); await wait(300);
    await pg.click('#ao-list .ao-row:has(b:text-is("leds")) button.ao-open'); await wait(900);
    const look = await e(() => { const w = document.querySelector('.ao-win[data-addon="leds"]'); return w && !w.hidden ? (w.querySelector('.ao-pins') || {}).textContent : null; });
    await pg.click('#ao-list .ao-row:has(b:text-is("leds")) button[data-use]'); await wait(900);
    const own = await e(() => { const w = document.querySelector('.ao-win[data-addon="leds"]'), L = document.getElementById('ao-list'); return { win: w && !w.hidden ? (w.querySelector('.ao-pins') || {}).textContent : null, addBtn: !!(w && w.querySelector('[data-addprog]')), block: /\{ addon leds/.test(spin2project.top.buf.text), blocks: (spin2project.top.buf.text.match(/\{ addon leds/g) || []).length,
      board: [...L.querySelectorAll('.ao-row')].filter(r => r.querySelector('[data-rm]')).map(r => r.querySelector('b').textContent + '|' + ((r.querySelector('b + .dim') || {}).textContent || '')) }; });
    check('lane 5 add-ons, the walk: with an add-on\'s window open as "a look at it", the LIST\'s Add to program puts the block in (once) and the window is the program\'s own at once - no "it is not in this program yet", no second Add to program on it',
      /not in this program yet/.test(look || '') && own.block && own.blocks === 1 && own.win !== null && !/not in this program yet/.test(own.win || '') && !own.addBtn, { look, own });
    await e(() => { const w = document.querySelector('.ao-win[data-addon="leds"]'); if (w) w.querySelector('button.x').click(); }); try { fs.unlinkSync(tmp); } catch (x) {}
  }

  check('lane 5 add-ons, L: no error on the page through all of it', errs.length === 0, errs.slice(0, 4));
  for (const n of ['l5plain', 'leds', '74HC595', 'keypad4x4', 'memory', 'hex_convert', 'HALFBRIDGE', 'motor', 'encoder', 'table_maker']) await e(n => PropellerBench.tool('addon', { action: 'remove', name: n }), n).catch(() => {});
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] }), ctx = await b.newContext({ viewport: { width: 1600, height: 1000 } });
  let n = 0, bad = 0; const check = (name, ok, info) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n       ' + JSON.stringify(info))); };
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } catch (x) { bad++; console.log('FAIL the unit threw: ' + (x && x.stack || x)); }
  console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
