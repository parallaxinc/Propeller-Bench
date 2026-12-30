// (v267-pre14; Chip's order of 30 Dec 2026, item 1 - "It would be neat if it could do everything a person could") PRESS AND ARRANGE: an AI works the page as
// a person does (src/press.js; the tools `press` and `arrange`). A control is found by the name it shows and worked with a mouse's events at its place; a
// menu is two presses; a part of the circuit is held; what is dimmed, covered, the person's own or the browser's to give says so; a window is moved by its
// title bar, sized, docked, closed; tidy lays the floating windows side by side. Several windows at once (rule M). Called from run.js; also alone.
const path = require('path'), fs = require('fs');
const DRAWN = fs.readFileSync(path.join(__dirname, 'fixtures', 'schematic', 'Named_Schematic.spin2'), 'utf8');
module.exports = async function pressChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: 1366, height: 800 });
  await pg.addInitScript(() => { window.__noDock = true; try { localStorage.removeItem('spin2.winPlace'); } catch (e) {} });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2sys && window.spin2look && window.spin2press);
  const T = (name, a) => pg.evaluate(([n, a]) => PropellerBench.tool(n, a), [name, a || {}]), e = (f, a) => pg.evaluate(f, a), wait = ms => pg.waitForTimeout(ms);
  await e(async () => { const h = document.querySelector('#help-win'); if (h) h.hidden = true; PropellerBench.open('pr.spin2', 'VAR\n  long count, total\nPUB main() | i\n  repeat\n    count++\n    total += count\n', { top: true, replace: true }); await new Promise(r => setTimeout(r, 300)); });
  const tools = await e(() => PropellerBench.tools().map(t => t.name));
  // ── what can be pressed; a button; a menu in two presses ──
  const l = await T('press', { list: true, in: 'the top bar' }), by = n => (l.controls || []).find(c => c.name === n);
  check('press, list: the top bar\'s controls are named as they show, each with its kind, state and place - File, Edit, View (menus), Compile and Run (buttons), debug() (a tick, off), the REAL side\'s Stop (dimmed: no port) - and the tools are in the list an AI is given',
    tools.includes('press') && tools.includes('arrange') && by('File') && by('File').kind === 'menu' && by('View') && by('Compile') && by('Compile').kind === 'button' && by('Run') && by('debug()') && by('debug()').kind === 'tick' && by('debug()').state === 'off' && (l.controls || []).some(c => /Stop/.test(c.name) && c.state === 'dimmed') && by('Run').w > 20 && by('Run').x > 0, l.controls && l.controls.map(c => [c.name, c.kind, c.state].filter(Boolean).join('/')));
  const mmOn = () => e(() => { const b = document.getElementById('mm-btn'); return b.getAttribute('aria-pressed') === 'true' || b.classList.contains('on'); });
  const mm0 = await mmOn(), v1 = await T('press', { name: 'View' }), lm = await T('press', { list: true, in: 'menu' }), v2 = await T('press', { name: 'Minimap', in: 'menu' }); await wait(200);
  const mm1 = await mmOn();
  check('press, A MENU IS TWO PRESSES: "View" opens its menu (the answer says a menu opened), the menu\'s entries are listed with their state (Minimap: on), and "Minimap" in the menu turns the minimap off as a click of the hand does',
    !v1.error && v1.then && (v1.then.opened || []).some(t => /^a menu:/.test(t)) && (lm.controls || []).some(c => c.name === 'Minimap' && c.kind === 'menu entry' && c.state === 'on') && !v2.error && mm0 === true && mm1 === false, { v1, lm: lm.controls && lm.controls.map(c => c.name + '/' + c.state), v2, mm0, mm1 });
  await T('press', { name: 'View' }); await T('press', { name: 'Minimap', in: 'menu' }); await wait(150);
  const r1 = await T('press', { name: 'Run' }); await pg.waitForFunction(() => spin2vp2.active, null, { timeout: 30000 }).catch(() => {});
  const on1 = await e(() => spin2vp2.active), hv = await T('press', { name: 'Compile', how: 'hover' });
  check('press, a button by its name: "Run" starts the Virtual P2 and the answer tells the new status line; how: "hover" gives a control\'s hint in words and presses nothing', !r1.error && on1 === true && /running on the virtual P2|Compiling/.test((r1.then || {}).status || '') /* (on a loaded machine the line still says Compiling a quarter second on) */ && /^Compile \(F8\)/.test(hv.says || '') && !hv.pressed, { r1, on1, hv });
  // ── refused as a hand is, and what is not an AI's ──
  const st = await T('press', { name: '#tb-hwstop' }), lr = await T('press', { name: 'Load RAM' });
  const ai = await T('press', { name: '#tb-ailink' }), see = await T('press', { name: 'The AI may see this tab' }), pgT = await T('press', { name: 'This page' }), sp = await T('press', { key: 'Enter' }), seen = await e(() => ({ see: document.getElementById('aia-see').checked, open: !document.getElementById('ai-access').hidden })), esc = await T('press', { key: 'Escape' }); await wait(150);
  const shut = await e(() => document.getElementById('ai-access').hidden || document.getElementById('ai-access').offsetWidth === 0);
  check('press, NOT AN AI\'S TO PRESS: the REAL group (Stop, Load RAM) is refused while the person has not let an AI use the board; the brain opens the AI Access panel, but its ticks - "This page", "The AI may see this tab" - are refused as the person\'s own leave, by the mouse and by the keyboard (Enter there), and nothing is ticked; Escape shuts the panel',
    /REAL board/.test(st.error || '') && /REAL board/.test(lr.error || '') && !ai.error && /person's own leave/.test(see.error || '') && /person's own leave/.test(pgT.error || '') && /person's own leave/.test(sp.error || '') && seen.see === false && seen.open === true && !esc.error && shut === true, { st, lr, ai, see, pgT, sp, seen, esc, shut });
  const am1 = (await T('press', { name: 'View' }), await T('press', { name: 'App map', in: 'menu' })), am2 = (await T('press', { name: 'View' }), await T('press', { name: 'App map', in: 'menu' }));
  check('press, a part of the page that comes or goes is told (v268-pre1: View > App map answered only that the menu shut): shown: the App map, then hidden: the App map', ((am1.then || {}).shown || []).includes('the App map') && ((am2.then || {}).hidden || []).includes('the App map'), { am1, am2 });
  const fo = await T('press', { name: 'File' }), op = await T('press', { name: 'Open', in: 'menu' }); await T('press', { key: 'Escape' });
  check('press, WHAT THE BROWSER KEEPS FOR A HAND: File > Open is pressed, and the answer says it opens a file picker that only the person\'s own press gets (needs_person)', !fo.error && !op.error && /file picker/.test(op.needs_person || '') && /person's own hand/.test(op.needs_person || ''), { fo, op });
  // ── several windows at once: arrange ──
  await e(() => { spin2sys.open('mem', 0); spin2sys.open('hub', 0); spin2sys.open('exec', 0); }); await pg.waitForSelector('#sy-mem .sy-mem td[data-i]', { timeout: 20000 }).catch(() => {}); await wait(1200);
  const a0 = await T('arrange'), names = (a0.windows || []).map(w => w.name);
  const mv = await T('arrange', { window: 'Memory', x: 300, y: 200 }), kept = await e(() => { try { return (JSON.parse(localStorage.getItem('spin2.winPlace') || '{}') || {})['sy-mem']; } catch (x) { return null; } });
  const mh = await T('arrange', { window: 'Hub', x: 340, y: 190, front: true }), m2 = await T('look');
  const wOf = (m, id) => (m.windows || []).find(w => w.id === id);
  check('arrange, A WINDOW MOVED BY ITS TITLE BAR: with three windows open, no arguments lists them and the page\'s room; the Memory window goes to 300, 200 as a drag takes it (the place the browser gives, and kept as the person\'s own places are); the Hub window goes to 340, 190 and to the front, over the Memory window - which look then says is covered by it',
    names.includes('Memory') && names.includes('Hub') && names.length >= 3 && a0.room && a0.room.top > 20 && mv.now && mv.now.x === 300 && mv.now.y === 200 && (mv.did || []).includes('moved') && Array.isArray(kept) && kept[0] === 300 && kept[1] === 200 && mh.now && mh.now.x === 340 && mh.now.y === 190 && mh.now.front === 1 && wOf(m2, 'sy-mem') && (wOf(m2, 'sy-mem').covered_by || []).includes('Hub'), { names, room: a0.room, mv, kept, mh, mem: wOf(m2, 'sy-mem') });
  // a control of the window underneath, where the other covers it
  const cov = await e(() => { const m = document.getElementById('sy-mem'), h = document.getElementById('sy-hub'), hr = h.getBoundingClientRect(); const b = [...m.querySelectorAll('button')].find(x => { const r = x.getBoundingClientRect(); return r.width > 4 && r.left > hr.left && r.right < hr.right && r.top > hr.top && r.bottom < hr.bottom; }); if (!b) return null; b.id = b.id || 'pr-cov'; return '#' + b.id; });
  const cp = cov ? await T('press', { name: cov }) : { skipped: true };
  check('press, A CONTROL UNDER A WINDOW IS NOT PRESSED: a button of the Memory window that lies under the Hub window answers "covered ... by Hub", as a hand could not reach it', !!cov && /covered there by Hub/.test(cp.error || ''), { cov, cp });
  // on a page of 1366 x 800 three large windows do not fit side by side: those that do are, the rest is stepped with its title bar clear, and the answer says so
  const tn = await T('arrange', { tidy: true }), fn = await T('look');
  check('arrange, tidy on a page too small for all (1366 x 800, three large windows): those that fit stand side by side from the right, the one that does not is laid in front where it covers least - and the answer says how many were laid over; every window is on the page and no title bar is out of reach',
    tn.tidied >= 3 && tn.laid_over >= 1 && tn.side_by_side >= 1 && /not all fit/.test(tn.note || '') && !tn.off_the_page && (fn.windows || []).every(w => !w.off_page_pct && w.y >= 40) && !(fn.faults || []).some(f => /out of reach/.test(f.kind)), { tn, faults: fn.faults });
  await pg.setViewportSize({ width: 2200, height: 1000 }); await wait(400);
  const td = await T('arrange', { tidy: true }), rects = await e(() => [...document.querySelectorAll('.sc-win, .xs-win, .dbgwin, .bb-win')].filter(w => !w.hidden && w.offsetWidth).map(w => { const r = w.getBoundingClientRect(); return { id: w.id, l: r.left, t: r.top, r: r.right, b: r.bottom }; }));
  const overlap = (p, q) => Math.max(0, Math.min(p.r, q.r) - Math.max(p.l, q.l)) * Math.max(0, Math.min(p.b, q.b) - Math.max(p.t, q.t)); let ov = 0; for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) ov += overlap(rects[i], rects[j]);
  // (v268-pre1, his page: a live window that measured small for an instant was put under another and ended off the page, and the answer said all was
  // well) a window made small at the instant tidy looks, and grown again a moment later: it is not left off the page, and the answer is what is there
  await e(() => { const w = document.getElementById('sy-hub'); w.dataset.h = w.style.height; const kids = [...w.children].slice(1); for (const k of kids) k.style.display = 'none'; setTimeout(() => { for (const k of kids) k.style.display = ''; }, 60); });
  const tg = await T('arrange', { tidy: true }), fg = await T('look'), gw = (fg.windows || []).filter(w => !w.docked);
  check('arrange, tidy is not fooled by a window that is small for an instant (v268-pre1): the Hub window, emptied for a twentieth of a second as tidy begins, is measured over a moment - no window ends off the page, and the answer\'s own words agree with what look then finds (none over another, or which is under which)',
    gw.length >= 3 && gw.every(w => !w.off_page_pct) && !tg.off_the_page && (gw.some(w => w.covered_pct) ? tg.laid_over >= 1 && /partly under/.test(tg.note) : /none over another/.test(tg.note)), { tg, gw });
  const f3 = await T('look'); await pg.setViewportSize({ width: 1366, height: 800 }); await wait(400); await T('arrange', { tidy: true });
  check('arrange, tidy with room (the page made 2200 x 1000): the three floating windows are put side by side on the page - none over another, each wholly on the page under the top bar - and look finds no window covered or out of reach',
    td.tidied >= 3 && !td.laid_over && rects.length >= 3 && ov === 0 && rects.every(r => r.l >= 0 && r.t >= (a0.room ? a0.room.top - 1 : 0) && r.r <= 2200 && r.b <= 1000) && (f3.windows || []).every(w => !w.covered_pct && !w.off_page_pct) && !(f3.faults || []).some(f => /out of reach/.test(f.kind)), { td, rects, ov, faults: f3.faults });
  // a list and a field of a window; double click and right click on a value
  await T('arrange', { window: 'Memory', front: true });
  const lmw = await T('press', { list: true, in: 'Memory' }), ch = await T('press', { name: 'Which memory', in: 'Memory', choose: 'hub' }); await wait(500);
  const sel = await e(() => { const s = document.querySelector('#sy-mem select'); return s && s.value; }), cl = await T('press', { name: 'Which memory', in: 'Memory' });
  const ty = await T('press', { name: 'The first address, in hex', in: 'Memory', type: '$0100', enter: true }); await wait(700);
  const first = await e(() => (document.querySelector('#sy-mem .sy-ma') || {}).textContent);
  check('press, a list and a field: the Memory window\'s controls are listed (its list "Which memory", its address field); choose: "hub" sets the list as a pick of the hand does (a plain press of a list says choose is the way and what it holds); type with enter fills the address field and the window goes there ($0100)',
    (lmw.controls || []).some(c => c.kind === 'list' && c.name === 'Which memory') && !ch.error && /hub/i.test(String(ch.chose)) && sel === 'hub' && /choose/.test(cl.error || '') && Array.isArray(cl.it_has) && !ty.error && /0100/.test(first || ''), { list: lmw.controls && lmw.controls.map(c => c.name + '/' + c.kind), ch, sel, cl, ty, first });
  const cell = await e(() => { const c = document.querySelector('#sy-mem td[data-i="3"]'), r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const rc = await T('press', { at: cell, how: 'right' }); await wait(200); const menuUp = await e(() => [...document.querySelectorAll('.name-menu, .bench-menu')].some(m => m.offsetWidth > 0)); await T('press', { key: 'Escape' }); await wait(100);
  check('press, a place of the page and the right button: how: "right" at a Memory cell\'s place (at: { x, y }) brings up the app\'s own menu for that value, and the answer says a menu opened', !rc.error && menuUp === true && ((rc.then || {}).opened || []).some(t => /^a menu/.test(t)), { rc, menuUp });
  const wh0 = await e(() => (document.querySelector('#sy-mem .sy-ma') || {}).textContent), wh = await T('press', { at: cell, wheel: 1 }); await wait(700); const wh1 = await e(() => (document.querySelector('#sy-mem .sy-ma') || {}).textContent);
  check('press, the wheel: one notch over the Memory window\'s bytes moves it a page on, as the wheel of the hand does', !wh.error && wh0 !== wh1 && parseInt(String(wh1).replace(/\W/g, ''), 16) > parseInt(String(wh0).replace(/\W/g, ''), 16), { wh, wh0, wh1 });
  // (v268-pre1, from the first use on his page) an icon button is named by its hint; a long label by its first words; the sign still finds it
  const ic = (lmw.controls || []).map(c => c.name), xq = await T('press', { name: '?', in: 'Memory', how: 'hover' });
  check('press, names (v268-pre1): in the Memory window\'s list no button is named by a bare sign - the arrows and the close button carry their hint\'s first words, "Detach" is not its whole sentence - and the sign a button shows still finds it ("?" hovered in the Memory window)',
    ic.length > 6 && !ic.some(n => /^[^0-9A-Za-z?]{1,2}$/.test(n)) && ic.includes('Detach') && ic.every(n => n.length <= 48) && !xq.error && /Memory/.test(xq.hovered || ''), { ic, xq });
  const cz = await T('arrange', { window: 'Executor', close: true }), sz = await T('arrange', { window: 'Hub', w: 500, h: 300 });
  check('arrange, close and size: close: true shuts the Executor window by its own close button; a window that is as large as what it shows (the Hub) says it has no size of its own to set', /Executor/.test(cz.closed || '') && !(cz.windows || []).includes(cz.closed) && (sz.notes || []).some(n => /no size of its own/.test(n)), { cz, sz });
  await e(() => spin2vp2.stop()); await T('arrange', { window: 'Hub', close: true }); await T('arrange', { window: 'Memory', close: true });
  // ── the Scope: a size of its own, docked and floated ──
  await e(async () => { await spin2vp2.simulate(); }); await pg.waitForFunction(() => spin2vp2.active, null, { timeout: 30000 }).catch(() => {});
  await T('live_p2', { action: 'open', window: 'scope' }); await pg.waitForFunction(() => { const s = document.getElementById('sc-win'); return s && !s.hidden && s.offsetWidth > 0; }, null, { timeout: 15000 }).catch(() => {}); await wait(500);
  const s1 = await T('arrange', { window: 'Scope', x: 500, y: 120, w: 720, h: 420 }), sr = await e(() => { const r = document.getElementById('sc-win').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; });
  const s2 = await T('arrange', { window: 'Scope', dock: true }), d2 = await e(() => document.getElementById('sc-win').classList.contains('docked')), s3 = await T('arrange', { window: 'Scope', x: 100, y: 100 }), s4 = await T('arrange', { window: 'Scope', dock: false }), d4 = await e(() => document.getElementById('sc-win').classList.contains('docked'));
  check('arrange, the Scope: x, y, w, h move and size it (it has a size of its own: 720 x 420 at 500, 120); dock: true puts it in the column beside the code - where a move is refused with the way out - and dock: false floats it again',
    !s1.error && sr[0] === 500 && sr[1] === 120 && Math.abs(sr[2] - 720) <= 2 && Math.abs(sr[3] - 420) <= 2 && (s2.did || []).includes('docked') && d2 === true && (s3.notes || []).some(n => /dock: false floats it/.test(n)) && (s4.did || []).includes('floated') && d4 === false, { s1, sr, s2, d2, s3, s4, d4 });
  await T('arrange', { window: 'Scope', close: true }); await e(() => spin2vp2.stop()); await wait(200);
  // ── a part of the circuit: held in the live drawing, held and clicked in the Breadboard window ──
  await e(t => { PropellerBench.open('Named_Schematic.spin2', t, { top: true, replace: true }); }, DRAWN); await wait(500);
  await T('press', { name: 'Run' }); await pg.waitForFunction(() => { const q = spin2vp2.active && editor.liveSchematic ? editor.liveSchematic() : null; return q && q.parts && q.parts.length; }, null, { timeout: 30000 }).catch(() => {}); await wait(600);
  const now = () => e(() => !!spin2breadboard.partNow('BTN1', 'pressed'));
  const h0 = await now(), hd = await T('press', { part: 'BTN1', how: 'hold' }); await wait(250); const h1 = await now(), again = await e(() => spin2press.held), rl = await T('press', { release: true }); await wait(200); const h2 = await now();
  const hm = await T('press', { part: 'BTN1', how: 'hold', ms: 300 }); await wait(150); const h3 = await now(), none = await T('press', { part: 'XYZ9' });
  check('press, A PART HELD IN THE LIVE DRAWING: part: "BTN1" with how: "hold" presses the push button drawn in the code and KEEPS IT DOWN (the circuit has it pressed) until release: true lets it go; with ms it is held that long and let go by itself; a part that is not there says where parts are looked for',
    h0 === false && !hd.error && hd.held === true && /live drawing/.test(hd.pressed || '') && h1 === true && /BTN1/.test(again || '') && /BTN1/.test(rl.released || '') && h2 === false && !hm.error && hm.held_ms === 300 && h3 === false && /Breadboard window must be open/.test(none.error || ''), { h0, hd, h1, again, rl, h2, hm, h3, none });
  await e(() => spin2vp2.stop()); await wait(200);
  await e(() => { PropellerBench.open('prbb.spin2', "{ breadboard\n  r    P8 a 220\n  led  a GND green\n  button P9 GND\n}\nCON _clkfreq = 20_000_000\nPUB go()\n  wrpin(9, P_HIGH_15K)\n  pinhigh(9)\n  repeat\n    pinwrite(8, !pinread(9))\n", { top: true, replace: true }); }); await wait(400);
  await T('press', { name: 'Run' }); await pg.waitForFunction(() => spin2vp2.active, null, { timeout: 30000 }).catch(() => {}); await wait(600);
  await T('live_p2', { action: 'open', window: 'breadboard' }); await pg.waitForFunction(() => spin2breadboard.isOpen && spin2breadboard.hits && spin2breadboard.hits.some(h => h.kind === 'button'), null, { timeout: 15000 }).catch(() => {}); await wait(500);
  const bd = await T('press', { part: 'BTN1', how: 'hold' }); await wait(250); const b1 = await now(); await T('press', { release: true }); await wait(200); const b2 = await now();
  const pr = await T('press', { part: 'R1', how: 'right' }); await wait(250); const form = await e(() => { const f = document.querySelector('.bb-props'); return f && f.offsetWidth ? f.querySelector('.bb-props-head').textContent : ''; }), cls = await T('press', { name: 'Close', in: 'fields' }); await wait(150);
  const formGone = await e(() => { const f = document.querySelector('.bb-props'); return !f || !f.offsetWidth; });
  check('press, A PART IN THE BREADBOARD WINDOW (when it is open the part is found there): BTN1 held and let go there too; how: "right" on R1 opens that part\'s fields, the answer says so, and their "Close" shuts them',
    !bd.error && /Breadboard window/.test(bd.pressed || '') && b1 === true && b2 === false && !pr.error && /Resistor R1/.test(form) && ((pr.then || {}).opened || []).some(t => /part's fields/.test(t)) && !cls.error && formGone === true, { bd, b1, b2, pr, form, cls, formGone });
  // a name that stands twice, and one that is nowhere
  const two = await T('press', { name: '?' }), nw = await T('press', { name: 'No such thing at all' });
  check('press, names: one that nothing shows gives an error that says how to list what can be pressed; one that several things show lists them with where each is, for in or nth to choose',
    /press \{ list: true/.test(nw.error || '') && (two.error ? /say which with in/.test(two.error) && Array.isArray(two.they) && two.they.length >= 2 && two.they.every(t => t.nth >= 1 && t.w > 0) : !!two.pressed), { two, nw });
  await e(() => spin2vp2.stop());
  check('press and arrange: no page errors', errs.length === 0, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0, n = 0;
  await module.exports(ctx, 'file://' + path.resolve(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, detail) => { n++; console.log((ok ? 'PASS ' : 'FAIL ') + name.slice(0, 110) + (ok ? '' : '\n     ' + JSON.stringify(detail).slice(0, 3000))); if (!ok) bad++; });
  console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
