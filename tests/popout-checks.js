// v243, pop-out (src/popout.js; first a trial on the Scope, since pre6 every window and the bottom panel): a window of
// the app in a browser window of its own. It is the
// same element, moved there: its picture goes on being drawn, a drag that listens on the page's window still works
// (the other window's mouse is repeated on the page), its menu opens over there, and it comes back by its button, by
// the browser window being closed, or by its own close button. Called from run.js; also alone.
module.exports = async function popoutChecks(ctx, DIST, check) {
  // a browser window closed as a person closes it (its page is told, as by the window's own close box): window.close(), not
  // the driver's kill - that takes the page away under the app's feet, which no person can do
  // wait for an element in a detached window by asking now and then - not with the driver's own waiting, which keeps a
  // watcher of its own in that page (a suspect in the crashes of this unit: the page went down when such a window closed)
  const there_ = async (w, id) => { for (let i = 0; i < 80; i++) { if (await w.evaluate(i => !!document.getElementById(i), id).catch(() => false)) return; await new Promise(r => setTimeout(r, 50)); } };
  const shut_ = w => Promise.all([w.waitForEvent('close').catch(() => {}), w.evaluate(() => window.close()).catch(() => {})]);
  let pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.spin2pop && window.editor && window.PropellerBench && window.spin2project);
  await pg.evaluate(async () => { await window.spin2project.openFile({ name: 'pop.spin2' }, new TextEncoder().encode('CON _clkfreq = 20_000_000\nPUB go()\n  repeat\n    pintoggle(0)\n    waitus(50)\n'), { asTop: true }); });
  await pg.click('#tbg-virtual .tb-sim'); await pg.waitForFunction(() => document.getElementById('vp2-scope') && document.getElementById('vp2-scope').getClientRects().length, null, { timeout: 15000 });
  await pg.click('#vp2-scope'); await pg.waitForFunction(() => document.querySelector('#sc-win .pop-btn')); await pg.waitForTimeout(500);
  const before = await pg.evaluate(() => { const e = document.getElementById('sc-win'); return { docked: e.classList.contains('docked'), btn: e.querySelector('.pop-btn').title }; });
  const [pop] = await Promise.all([ctx.waitForEvent('page'), pg.click('#sc-win .pop-btn')]); await there_(pop, 'sc-win'); await pop.waitForTimeout(600);
  const there = await pop.evaluate(() => { const e = document.getElementById('sc-win'), r = e.getBoundingClientRect(), c = e.querySelector('canvas').getBoundingClientRect(); return { title: document.title, cls: e.className, fills: Math.abs(r.width - innerWidth) < 2 && r.left === 0 && r.top === 0, canvas: c.width > 300 && c.right <= innerWidth + 1, styles: document.querySelectorAll('head style, head link[rel="stylesheet"]').length, icon: !!document.querySelector('head link[rel="icon"][href^="data:image/svg+xml"]'), btn: e.querySelector('.pop-btn').title, dockShown: !!e.querySelector('.dock-btn') && e.querySelector('.dock-btn').getClientRects().length > 0 }; });
  // (v260-pre26) the app's font is over there too: a face the page added by script is the page's alone - a detached window had the system's monospace and the Diagram window's part symbols were empty boxes
  { await pop.waitForFunction(() => [...document.fonts].some(f => /Spin2Mono/.test(f.family) && f.status === 'loaded'), null, { timeout: 5000 }).catch(() => {});
    const f = await pop.evaluate(() => { const c = document.createElement('canvas').getContext('2d'), m = (font, t) => { c.font = font; return c.measureText(t).width; }, T = '\uF000\uF010\uF020';
      return { faces: [...document.fonts].filter(f => /Spin2Mono/.test(f.family)).map(f => f.status), own: m('19px Spin2Mono, monospace', T), sys: m('19px monospace', T) }; });
    const fm = await pg.evaluate(() => { const c = document.createElement('canvas').getContext('2d'); c.font = '19px Spin2Mono, monospace'; return c.measureText('\uF000\uF010\uF020').width; });
    check('detached: the app\'s font is in the browser window too (it was the page\'s alone: the text there was the system\'s monospace, the diagram characters empty boxes) - its diagram characters are as wide as in the page', f.faces.length === 1 && f.faces[0] === 'loaded' && Math.abs(f.own - fm) < 0.01, { f, fm }); }
  const gone = await pg.evaluate(() => ({ inPage: !!document.body.querySelector('#sc-win'), found: !!document.getElementById('sc-win'), out: spin2pop.count, dock: document.getElementById('dock').hidden }));
  const pic = () => pop.evaluate(() => { const c = document.querySelector('#sc-win canvas'), d = c.toDataURL(); let h = 0; for (let i = 0; i < d.length; i += 7) h = (h * 31 + d.charCodeAt(i)) | 0; return h; });
  const p1 = await pic(); await pop.selectOption('#sc-win select', { index: 3 }).catch(() => {}); await pop.waitForTimeout(700); const p2 = await pic();   // (a control over there changes the picture)
  // the other window's mouse is repeated on the page (the Scope's drags listen on the page's window)
  await pg.evaluate(() => { window.__mv = []; addEventListener('mousemove', e => window.__mv.push([e.clientX, e.clientY])); });
  await pop.mouse.move(200, 150); await pop.mouse.move(220, 160); const mv = await pg.evaluate(() => window.__mv.slice(-1)[0]);
  // a channel's menu opens over there
  const menu = await (async () => { const b = await pop.$('#sc-win .sc-pick'); if (!b) return 'no button'; await b.click(); await pop.waitForTimeout(200); const r = { there: await pop.evaluate(() => !!document.querySelector('.bb-menu')), page: await pg.evaluate(() => !!document.body.querySelector('.bb-menu')) }; await pop.keyboard.press('Escape'); await pop.mouse.click(300, 200); return r; })();
  // back by its button
  await pop.evaluate(() => document.querySelector('#sc-win .pop-btn').click()); await pg.waitForTimeout(400);
  const back = await pg.evaluate(() => { const e = document.getElementById('sc-win'); return { inPage: !!e, docked: e && e.classList.contains('docked'), popped: e && e.classList.contains('popped'), shown: e && !e.hidden && e.getClientRects().length > 0, out: spin2pop.count }; }), closed = pop.isClosed();
  // out again; the browser window closed: back in the page
  const [pop2] = await Promise.all([ctx.waitForEvent('page'), pg.click('#sc-win .pop-btn')]); await there_(pop2, 'sc-win'); await shut_(pop2); await pg.waitForTimeout(400);
  const back2 = await pg.evaluate(() => { const e = document.getElementById('sc-win'); return { inPage: !!e, shown: e && !e.hidden, out: spin2pop.count }; });
  // out again; its own close button: closed, the browser window gone, and it opens in the page next time
  const [pop3] = await Promise.all([ctx.waitForEvent('page'), pg.click('#sc-win .pop-btn')]); await there_(pop3, 'sc-win'); await pop3.evaluate(() => { const x = document.querySelector('#sc-win .vp2-analog-head button.x, #sc-win .vp2-analog-head button[title="Close"]') || [...document.querySelectorAll('#sc-win .vp2-analog-head button')].pop(); x.click(); }); await pg.waitForTimeout(400);
  const shut = await pg.evaluate(() => { const e = document.getElementById('sc-win'); return { inPage: !!e, hidden: e && (e.hidden || e.style.display === 'none'), out: spin2pop.count }; }), closed3 = pop3.isClosed();
  await pg.click('#vp2-scope'); await pg.waitForTimeout(300); const again = await pg.evaluate(() => { const e = document.getElementById('sc-win'); return !!e && !e.hidden && e.getClientRects().length > 0 && !e.classList.contains('popped'); });
  check('pop-out (the Scope): its title bar has a pop-out button; out, it is the same element in a browser window of its own, filling it, with the page\'s styles, its icon and its title, no dock button, and the page\'s dock gives the room back; its picture goes on changing there; the other window\'s mouse is repeated on the page; a channel\'s menu opens over there, not in the page; back by the button it is in the page as it was (docked), and the browser window is gone; a closed browser window brings it back; its own close button closes it and the browser window, and it opens in the page next time',
    /Detach/.test(before.btn) && there.title === 'Scope — Propeller Bench' && /popped/.test(there.cls) && !/docked/.test(there.cls) && there.fills && there.canvas && there.styles > 0 && there.icon && /Back into/.test(there.btn) && !there.dockShown
    && !gone.inPage && gone.found && gone.out === 1 && p1 !== p2 && mv && mv[0] === 220 && mv[1] === 160
    && menu.there === true && menu.page === false
    && back.inPage && back.docked === before.docked && !back.popped && back.shown && back.out === 0 && closed
    && back2.inPage && back2.shown && back2.out === 0 && shut.inPage && shut.hidden && shut.out === 0 && closed3 && again && !errs.length,
    { before, there, gone, p1, p2, mv, menu, back, closed, back2, shut, closed3, again, errs });
  // ── every window, and the bottom panel (v243-pre6) ──
  // a chip window (the Hub): out, its numbers go on changing, and the page still finds it by its id
  await pg.evaluate(() => document.getElementById('vp2-hub').click()); await pg.waitForFunction(() => document.querySelector('#sy-hub .pop-btn'));
  const [hp] = await Promise.all([ctx.waitForEvent('page'), pg.evaluate(() => document.querySelector('#sy-hub .pop-btn').click())]); await there_(hp, 'sy-hub'); await hp.waitForTimeout(400);
  const hub1 = await hp.evaluate(() => document.getElementById('sy-hub').innerText); await hp.waitForTimeout(700); const hub2 = await hp.evaluate(() => document.getElementById('sy-hub').innerText);
  const found = await pg.evaluate(() => { const a = document.getElementById('sy-hub'), b = document.querySelector('#sy-hub'), c = document.querySelectorAll('#sy-hub'); return { id: !!a && a.ownerDocument !== document, qs: a === b, all: c.length === 1 && c[0] === a, none: document.getElementById('no-such-id') === null }; });
  await shut_(hp); await pg.waitForTimeout(300); const hubBack = await pg.evaluate(() => { const e = document.getElementById('sy-hub'); return !!e && e.ownerDocument === document && !e.classList.contains('popped'); });
  // which windows have the button: all that are open now, and Decode, Listen, the Knowledge Base, Getting Started
  await pg.evaluate(() => { for (const id of ['vp2-decode', 'vp2-listen', 'tb-kb', 'tb-help']) document.getElementById(id).click(); }); await pg.waitForTimeout(900);
  const btns = await pg.evaluate(() => [...document.querySelectorAll('.sc-win, .bb-win, .dbgwin, .vp2-monwin, .vp2-analog, .bp-pane')].filter(e => !e.hidden && e.getClientRects().length).map(e => ({ w: e.id || e.className.split(' ').slice(0, 2).join('.'), btn: e.querySelectorAll('.pop-btn:not(.pop-twin)').length /* (.pop-twin: the real P1's pins have their own head in the Pins pane - its button presses the pane's one) */ })));      // (v264-pre4: the bottom panel's one button is gone with the tabs' row - each pane under the control row has its own)
  await pg.evaluate(() => { spin2kb.close(); spin2help.close(); for (const x of document.querySelectorAll('.vp2-analog .x, .vp2-analog button[title="Close"]')) x.click(); });
  // (v264-pre4) A PANE UNDER THE CONTROL ROW: the pins out, the Terminal has the panel's width and the row stays under the editor; the pane fills its
  // browser window and goes on showing the run; the page finds its parts by id; Pause in the page pauses the chip; closed, it is back in its home
  const wOf = () => pg.evaluate(() => { const w = id => Math.round(document.getElementById(id).getBoundingClientRect().width); return { pins: w('pane-pins'), term: w('pane-term'), row: document.getElementById('ctl-row').getClientRects().length > 0 && !!document.querySelector('#buildpanel #ctl-row') }; });
  const before2 = { ...(await wOf()), btn: await pg.evaluate(() => document.querySelector('#pane-pins .bp-pane-head .pop-btn').title) };
  const [bp] = await Promise.all([ctx.waitForEvent('page'), pg.evaluate(() => document.querySelector('#pane-pins .bp-pane-head .pop-btn').click())]); await there_(bp, 'pane-pins'); await bp.waitForTimeout(600);
  const outBp = { ...(await wOf()), ...(await pg.evaluate(() => ({ inPage: !!document.querySelector('#col-left > #pane-pins'), pins: (() => { const e = document.getElementById('vp2-pins'); return !!e && e.ownerDocument !== document; })() }))) };
  const thereBp = await bp.evaluate(() => { const e = document.getElementById('pane-pins'), r = e.getBoundingClientRect(); return { title: document.title, fills: r.left === 0 && r.top === 0 && Math.abs(r.width - innerWidth) < 2 && Math.abs(r.height - innerHeight) < 2, pins: !!document.getElementById('vp2-pins') && document.getElementById('vp2-pins').getClientRects().length > 0 }; });
  const snap = () => bp.evaluate(() => { const e = document.getElementById('pane-pins'); return e.innerHTML.length + '|' + [...e.querySelectorAll('canvas')].map(c => { const u = c.toDataURL(); return u.length + u.slice(-120); }).join('|'); });
  const st1 = await snap(); await bp.waitForTimeout(700); const st2 = await snap();
  await pg.evaluate(() => document.getElementById('vp2-run').click()); await pg.waitForFunction(() => document.getElementById('vp2-run').classList.contains('na'), null, { timeout: 4000 }).catch(() => {});
  const paused = await pg.evaluate(() => { const r = document.getElementById('vp2-run'), c = document.getElementById('vp2-continue'); return r.classList.contains('na') && r.getClientRects().length === 0 && c.getClientRects().length > 0 ? 'Continue' : r.textContent.trim() + ' ' + r.className; });      // (v264-pre4: Pause and Continue are one button)
  await shut_(bp); await pg.waitForTimeout(400);
  const backBp = { ...(await wOf()), ...(await pg.evaluate(() => { const e = document.getElementById('pane-pins'); return { home: e.parentNode.id, first: e.parentNode.firstElementChild === e, shown: e.getClientRects().length > 0, popped: e.classList.contains('popped'), out: spin2pop.count }; })) };
  check('every window can be detached, and each pane under the control row: the Hub window out goes on changing and the page still finds it by its id (getElementById, querySelector, querySelectorAll), and comes back when its browser window is closed; the Breadboard / Scope kind, Decode, Listen, the Knowledge Base, Getting Started and the panes each have one detach button; the Pins pane out leaves its width to the Terminal and the control row under the editor, fills its browser window titled Pins, goes on showing the run, its parts are found by id, Pause in the page pauses the chip; closed, it is the first thing in the left column again',
    hub1 !== hub2 && found.id && found.qs && found.all && found.none && hubBack && btns.length >= 5 && btns.every(x => x.btn === 1)
    && /Detach/.test(before2.btn) && before2.pins > 200 && outBp.term > before2.term + before2.pins - 40 && outBp.row && !outBp.inPage && outBp.pins && thereBp.title === 'Pins — Propeller Bench' && thereBp.fills && thereBp.pins && st1 !== st2 && paused === 'Continue'
    && backBp.home === 'col-left' && backBp.first && backBp.shown && !backBp.popped && Math.abs(backBp.pins - before2.pins) < 3 && backBp.out === 0 && !errs.length,
    { hubChanges: hub1 !== hub2, found, hubBack, btns, before2, outBp, thereBp, runChanges: st1 !== st2, paused, backBp, errs });
  // (pre7) a browser that gives a window LESS than it was asked for (its zoom, the display's scaling): the window is grown
  // to fit, and there are no scroll bars. Here every window is opened 23 x 19 pixels short.
  await pg.close();                                             // (a page of its own for this: fewer things done in one page)
  pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.spin2pop && window.editor && window.PropellerBench);
  await pg.click('#tbg-virtual .tb-sim'); await pg.waitForFunction(() => document.getElementById('vp2-scope') && document.getElementById('vp2-scope').getClientRects().length, null, { timeout: 15000 });
  // (this driver's browser has no real windows: resizeBy does nothing in it. So what the app ASKS for is looked at - the
  // first growth it asks of each window - and that the scroll bars are left as they were when it is done.)
  await pg.evaluate(() => { const o = window.open; window.open = (u, n, f) => { const w = o.call(window, u, n, String(f).replace(/width=(\d+)/, (m, v) => 'width=' + (v - 23)).replace(/height=(\d+)/, (m, v) => 'height=' + (v - 19))); if (w) { w.__asked = []; w.resizeBy = (dx, dy) => { w.__asked.push([dx, dy]); }; } return w; }; });
  const short = [];
  for (const [open, sel] of [['vp2-hub', '#sy-hub'], ['vp2-pinmap', '#sy-pinmap'], ['vp2-scope', '#sc-win'], [null, '#pane-pins' /* (v264-pre4: a pane under the control row - it was the whole bottom panel) */]]) {
    if (open) { await pg.evaluate(i => { const e = document.body.querySelector(i[1]); if (!e || e.hidden) document.getElementById(i[0]).click(); }, [open, sel]); await pg.waitForFunction(s => { const e = document.body.querySelector(s); return e && !e.hidden && e.querySelector('.pop-btn'); }, sel); await pg.waitForTimeout(300); }
    const want = await pg.evaluate(s => { const e = document.body.querySelector(s); return [e.clientWidth, e.clientHeight]; }, sel);
    const [p] = await Promise.all([ctx.waitForEvent('page'), pg.evaluate(s => document.body.querySelector(s + ' .pop-btn').click(), sel)]); for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 100)); if (await p.evaluate(() => window.__asked && window.__asked.length > 0 && document.documentElement.style.overflow === '').catch(() => false)) break; }   // (asked now and then: the fit waits for the window to settle)
    short.push({ sel, want, ...(await p.evaluate(() => { const r = document.documentElement; return { inner: [innerWidth, innerHeight], asked: window.__asked, overflow: r.style.overflow }; })) });
    await shut_(p); await pg.waitForTimeout(250); }
  // (pre7; Chip: "These detach and dock buttons need to be right-justified near the close button on every window that has
  // them") in every title bar the detach button, the dock's buttons and the close button are together at the right end
  await pg.evaluate(() => { for (const id of ['vp2-decode', 'vp2-listen', 'vp2-hub', 'vp2-pinmap', 'vp2-scope', 'vp2-breadboard', 'vp2-mem', 'vp2-exec', 'tb-kb', 'tb-help']) { const b = document.getElementById(id); if (b) b.click(); } }); await pg.waitForTimeout(1200);
  const bars = await pg.evaluate(() => [...document.body.querySelectorAll('.sc-win, .bb-win, .dbgwin, .vp2-monwin, .vp2-analog, .bp-pane')].filter(e => !e.hidden && e.getClientRects().length).map(e => { const h = e.querySelector('.vp2-analog-head, .dbgwin-title, .bp-pane-head'), hr = h.getBoundingClientRect();
    const g = [...h.querySelectorAll('.pop-btn, .dock-btn, .dock-mv, button.x, .x, .bp-close, [title="Close"]')].filter(b => b.getClientRects().length).map(b => b.getBoundingClientRect()).sort((a, b) => a.left - b.left);
    let gap = 0; for (let i = 1; i < g.length; i++) gap = Math.max(gap, Math.round(g[i].left - g[i - 1].right));
    return { w: e.id || e.className.split(' ').slice(0, 2).join('.'), n: g.length, gap, toEnd: g.length ? Math.round(hr.right - g[g.length - 1].right) : -1 }; }));
  check('title bars: the detach button, the dock\'s buttons and the close button are together at the right end of every window\'s title bar (no more than 12 px between two of them, the last within 14 px of the bar\'s end)',
    bars.length >= 9 && bars.every(x => x.n >= (/^pane-/.test(x.w) ? 1 : 2) /* (v264-pre4: a pane under the control row has the detach button alone - its own button in the row puts it away) */ && x.gap <= 12 && x.toEnd >= 0 && x.toEnd <= 14), bars);   // (the bottom panel's close button is at the end of its own row of buttons)
  await pg.evaluate(() => { spin2kb.close(); spin2help.close(); for (const x of document.body.querySelectorAll('.vp2-analog .x, .vp2-analog button[title="Close"]')) x.click(); });
  check('a detached window fits: opened 23 x 19 pixels short of what was asked (as a zoomed or scaled browser does), each browser window - the Hub, the Pin map, the Scope, the Pins pane - is asked to grow by at least what is missing, to no less than the size the window had in the page, and its scroll bars are left as they were',
    short.length === 4 && short.every(x => x.asked && x.asked.length >= 1 && x.inner[0] + x.asked[0][0] >= x.want[0] && x.inner[1] + x.asked[0][1] >= x.want[1] && x.asked[0][0] >= 23 && x.asked[0][1] >= 19 && x.overflow === '') && !errs.length, { short, errs });
  await pg.close();
};
if (require.main === module) (async () => {
  const path = require('path');
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1200, height: 800 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2600))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
