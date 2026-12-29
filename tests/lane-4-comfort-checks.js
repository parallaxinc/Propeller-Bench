// LANE 4 OF THE COMFORT AUDIT (24 Dec 2026): the chip windows and the instruments - STYLE-GUIDE 4 "NOTHING FLICKERS" and 11 A, B, G, K.
// What tests/lane-4-still-survey.js and tests/lane-4-target-survey.js found and what was mended, held as checks:
//   G  a window that is drawn again and again writes a part only when it would say something else (window.spin2still, src/syswin.js): the Scope, the
//      Smart pin, the Streamer, the Colorspace Converter and the chip windows with a strip write NOTHING that says the same while the chip runs
//   G  a part that is a table is mended as a table (its rows read into a div were dropped by the parser)
//   B  every title bar's buttons are at least 20 x 20 and none lies under another; a chip window's buttons are 20 px high
//   K  one reader for a number in a field ($FF, 0xFF, 255, %1111_1111); the cog's and the pin's field read every form, mark what is out of range;
//   A  the Memory window's address: Enter and Tab go there, a press elsewhere and Esc put the shown address back and move nothing
// Called from run.js when the integrator registers it; also alone: node tests/lane-4-comfort-checks.js
const path = require('path'), fs = require('fs');
module.exports = async function lane4ComfortChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.addInitScript(() => { window.__keepPlace = true; });      // (the suite's pages have the docking off, and with it the kept places: here they are what is checked - src/dock.js own())
  await pg.setViewportSize({ width: 1920, height: 1080 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2sys && window.spin2still);
  const e = (f, a) => pg.evaluate(f, a), wait = ms => pg.waitForTimeout(ms);
  const kept0 = await e(() => JSON.stringify(Object.entries(localStorage)));
  const src = fs.readFileSync(path.join(__dirname, '..', 'demos', 'many', 'Cogs_In_One_Method.spin2'), 'utf8');
  await e(([n, s]) => PropellerBench.open(n, s, { replace: true, top: true }), ['lane4.spin2', src]);
  await e(() => document.getElementById('vp2-run').click());
  await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.running && spin2vp2.state.seconds > 0.05, null, { timeout: 120000 });

  // ── K: the reader ──
  const rd = await e(() => { const n = spin2still.num; return [n('$FF'), n('0xFF'), n('255'), n('%1111_1111'), n(' $ F F '), n('0b1111_1111'), n('1F0', 16), n('1F0'), n('zz'), n(''), n('-5'), n('0x'), n('$1_00', 16)]; });
  check('lane 4, K: one reader for a number in a field - $FF, 0xFF, 255 and %1111_1111 are 255, with spaces or underscores too; 0b1111_1111 is 255; a bare 1F0 is $1F0 in a field of addresses and no number elsewhere; zz, nothing and a mark alone are no number',
    JSON.stringify(rd) === JSON.stringify([255, 255, 255, 255, 255, 255, 0x1F0, null, null, null, -5, null, 0x100]), rd);

  // ── G: nothing that says the same is written while the chip runs ──
  for (const id of ['vp2-scope', 'vp2-pinstate', 'vp2-streamer', 'vp2-csc', 'vp2-cordic', 'vp2-events', 'vp2-pinmap', 'vp2-hub', 'vp2-mem']) { await e(id => document.getElementById(id).click(), id); await wait(250); }
  await wait(1500);
  const still = await e(async () => {
    const wins = ['#sc-win', '#ps-win', '#xs-win', '#cs-win', '#sy-cordic', '#sy-events', '#sy-pinmap', '#sy-hub', '#sy-mem'].map(s => document.querySelector(s)).filter(Boolean), out = {};
    const ser = l => [...l].map(n => n.nodeType === 1 ? n.outerHTML : n.nodeValue).join('');
    const mos = wins.map(w => { const r = out[w.id] = { same: 0, all: 0, on: {} };
      const mo = new MutationObserver(l => { for (const m of l) { r.all++; const same = m.type === 'attributes' ? m.oldValue === m.target.getAttribute(m.attributeName) : m.type === 'characterData' ? m.oldValue === m.target.nodeValue : ser(m.removedNodes) === ser(m.addedNodes);
        if (same) { r.same++; const k = (m.target.nodeType === 1 ? m.target : m.target.parentElement || {}).className || m.type; r.on[k] = (r.on[k] || 0) + 1; } } });
      mo.observe(w, { childList: true, subtree: true, attributes: true, characterData: true, attributeOldValue: true, characterDataOldValue: true }); return mo; });
    await new Promise(r => setTimeout(r, 3000)); for (const m of mos) m.disconnect();
    return { n: wins.length, out, run: spin2vp2.state.running }; });
  check('lane 4, G - NOTHING FLICKERS WHILE THE CHIP RUNS: for three seconds of a running program the Scope, the Smart pin, the Streamer, the Colorspace Converter, the CORDIC, Events, Pin map, Hub and Memory windows, all open at once, are given nothing that says what was there already (the Scope alone wrote its button, state and figures 54 times a second; a Smart pin 144)',
    still.n === 9 && still.run && Object.values(still.out).every(r => r.same === 0), still);

  // ── G: a part that is a table is mended as a table ──
  const tab = await e(() => { const t = document.createElement('table'); document.body.append(t); const row = (a, b) => `<tr><td>${a}</td><td>${b}</td></tr>`;
    spin2still.put(t, row('x', 1) + row('y', 2), true); const td0 = t.querySelectorAll('td')[0], td3 = t.querySelectorAll('td')[3];
    spin2still.put(t, row('x', 1) + row('y', 3), true); const r = { rows: t.querySelectorAll('tr').length, cells: [...t.querySelectorAll('td')].map(c => c.textContent).join(' '), kept: t.querySelectorAll('td')[0] === td0 && t.querySelectorAll('td')[3] === td3 }; t.remove(); return r; });
  check('lane 4, G: a table\'s rows are mended as rows - written a second time with one figure changed, the table still has its two rows, the cell says the new figure, and the cells are the same elements as before (read into a div the rows were dropped, and the table was left with their text alone)',
    tab.rows === 2 && tab.cells === 'x 1 y 3' && tab.kept, tab);

  // ── paused: the title bars and the fields ──
  await e(() => document.getElementById('vp2-run').click());
  await pg.waitForFunction(() => spin2vp2.state && !spin2vp2.state.running, null, { timeout: 20000 }); await wait(600);
  const heads = await e(() => [...document.querySelectorAll('.vp2-analog-head')].filter(h => h.getClientRects().length).map(h => { const bs = [...h.querySelectorAll(':scope > button')].filter(b => b.getClientRects().length).map(b => { const r = b.getBoundingClientRect(); return { c: b.className, l: r.left, r: r.right, w: r.width, h: r.height }; });
    return { win: h.parentElement.id, small: bs.filter(b => b.w < 19.9 || b.h < 19.9).map(b => `${b.c} ${b.w}x${b.h}`), under: bs.filter((b, i) => i && b.l < bs[i - 1].r - 0.1).map(b => b.c), over: h.scrollWidth > h.clientWidth + 1, n: bs.length }; }));
  check('lane 4, B - A TITLE BAR\'S BUTTONS: in every window open (nine) each button of the bar - the "?", detach, dock, close - is at least 20 x 20, none lies under its neighbour (detach was 18 px wide and 3 px under each side), and no bar is wider than its window',
    heads.length >= 9 && heads.every(h => !h.small.length && !h.under.length && !h.over && h.n >= 3), heads.filter(h => h.small.length || h.under.length || h.over || h.n < 3).concat([{ n: heads.length }]));
  const small = await e(() => [...document.querySelectorAll('.sy-win button, .ps-win button, #sc-win button')].filter(b => b.getClientRects().length).map(b => { const r = b.getBoundingClientRect(); return [b.className || b.textContent, Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10]; }).filter(b => b[1] < 19.9 || b[2] < 19.9));
  check('lane 4, B: every button of the chip windows and the Scope is at least 20 x 20 (the cog\'s arrows, Scene / Details and + Trace were 18 px high, a trace\'s list button 16.5 wide)', small.length === 0, small);

  // the cog's field of a chip window (Events): every form; out of range is marked and said; Esc puts the first one back
  const front = id => e(id => { for (const w of document.querySelectorAll('.sc-win')) if (w.id !== id) { const x = w.querySelector('.x'); if (x && w.getClientRects().length) x.click(); } const t = document.getElementById(id); if (t) window.spin2front(t); }, id);      // (the others shut: nothing lies over the field)
  await e(() => window.spin2front(document.getElementById('sy-events')));
  const cogF = async (text, key) => { const f = pg.locator('#sy-events .xs-cog'); await f.click(); await pg.keyboard.press('Control+A'); await pg.keyboard.type(text); await wait(150);
    const a = await e(() => { const i = document.querySelector('#sy-events .xs-cog'); return { v: i.value, bad: i.classList.contains('bad'), tip: i.title, cog: window.spin2sys.cog ? 0 : (/cog (\d)/.exec(document.querySelector('#sy-events .xs-cap').textContent + ' ' + document.querySelector('#sy-events .sy-body').textContent) || [])[1] }; });
    if (key) { await pg.keyboard.press(key); await wait(150); } const b = await e(() => { const i = document.querySelector('#sy-events .xs-cog'); return { v: i.value, bad: i.classList.contains('bad'), focus: document.activeElement === i }; }); return { a, b }; };
  const c1 = await cogF('$5', 'Enter'), c2 = await cogF('%110', 'Enter'), c3 = await cogF('0x3', 'Enter'), c4 = await cogF('9', null), c5 = await cogF('2', 'Escape');
  check('lane 4, K - THE COG\'S FIELD (Events): $5, %110 and 0x3 are read as they are typed and the field then says 5, 6 and 3; a 9 turns the field\'s edge red and its hover says a cog is 0 to 7; a 2 typed and Esc: the window is on cog 3 again, where it was when the field was entered',
    c1.b.v === '5' && c2.b.v === '6' && c3.b.v === '3' && c4.a.bad && /0 to 7/.test(c4.a.tip) && c5.b.v === '3' && !c5.b.bad && !c5.b.focus, { c1, c2, c3, c4, c5 });

  // the Memory window's address
  await front('sy-mem'); await wait(300);
  await e(() => { const s = document.querySelector('#sy-mem .sy-mspace'); s.value = 'hub'; s.dispatchEvent(new Event('change')); }); await wait(400);
  const mem = async (text, how) => { const f = pg.locator('#sy-mem .sy-maddr'); await f.click(); await pg.keyboard.press('Control+A'); await pg.keyboard.type(text);
    if (how === 'away') { const r = await e(() => { const h = document.querySelector('#sy-mem .mon-title').getBoundingClientRect(); return [h.left + 4, h.top + 4]; }); await pg.mouse.click(r[0], r[1]); } else await pg.keyboard.press(how);
    await wait(400); return e(() => { const i = document.querySelector('#sy-mem .sy-maddr'); return { field: i.value, bad: i.classList.contains('bad'), tip: i.title, first: (document.querySelector('#sy-mem .sy-mem .sy-ma') || {}).textContent, focus: document.activeElement === i }; }); };
  const m1 = await mem('$1000', 'Enter'), m2 = await mem('0x2000', 'Enter'), m3 = await mem('3000', 'Tab'), m4 = await mem('%1_0000_0000_0000', 'Enter'), m5 = await mem('zz', 'Enter'), m6 = await mem('$4000', 'away'), m7 = await mem('$5000', 'Escape');
  check('lane 4, A and K - THE MEMORY WINDOW\'S ADDRESS: $1000 and 0x2000 with Enter, 3000 with Tab and %1_0000_0000_0000 are gone to; zz with Enter stays in the field, its edge red, its hover saying it is no address; $4000 typed and a press on the window\'s title: the field says $01000 again and the table has not moved (leaving writes nothing); Esc the same',
    /1000/.test(m1.field) && /1000/.test(m1.first) && /2000/.test(m2.first) && /3000/.test(m3.first) && /1000/.test(m4.first) && m5.field === 'zz' && m5.bad && /not an address/i.test(m5.tip) && /1000/.test(m5.first) &&
    /1000/.test(m6.field) && !m6.bad && /1000/.test(m6.first) && /1000/.test(m7.field) && /1000/.test(m7.first) && !m7.focus, { m1, m2, m3, m4, m5, m6, m7 });

  // ── M: MANY AS WITH ONE ──
  // two Smart pin windows: a pin typed in one changes that one alone
  await front('none'); await e(() => { spin2pinstate.open(3); spin2pinstate.open(5); }); await wait(800);
  await e(() => window.spin2front(document.getElementById('ps-win')));
  { const f = pg.locator('#ps-win .ps-pin'); await f.click(); await pg.keyboard.press('Control+A'); await pg.keyboard.type('$10'); await pg.keyboard.press('Enter'); await wait(500); }
  const two = await e(() => ['ps-win', 'ps-win-2'].map(id => { const w = document.getElementById(id); return w && { pin: w.querySelector('.ps-pin').value, mode: w.querySelector('.ps-mode').textContent.slice(0, 3), bad: w.querySelector('.ps-pin').classList.contains('bad') }; }));
  check('lane 4, M - TWO SMART PIN WINDOWS (P3 and P5): $10 typed in the first one\'s pin field puts that window on P16 and leaves the other on P5',
    two[0] && two[1] && two[0].pin === '16' && two[0].mode === 'P16' && two[1].pin === '5' && two[1].mode.trim() === 'P5' && !two[0].bad && !two[1].bad, two);
  // the Scope with the most traces there can be: + Trace is dimmed in its place, every trace's label is a 20 px target, and a press on the last one's switches that one alone
  await front('none'); await e(() => document.getElementById('vp2-scope').click()); await wait(700);
  for (let i = 0; i < 16; i++) { if (await e(() => document.querySelector('#sc-win .sc-add').disabled)) break; await e(() => document.querySelector('#sc-win .sc-add').click()); await wait(60); }
  await wait(400);
  const s16a = await e(() => { const w = document.getElementById('sc-win'), labs = [...w.querySelectorAll('.sc-ch')]; labs[labs.length - 1].scrollIntoView({ block: 'nearest' }); const add = w.querySelector('.sc-add'), r = w.getBoundingClientRect();
    return { n: labs.length, count: w.querySelector('.sc-count').textContent, addOff: add.disabled && add.getClientRects().length > 0, small: labs.map(l => l.getBoundingClientRect().height).filter(h => h < 19.9).length, on: labs.map(l => l.querySelector('input').checked), wide: r.width <= innerWidth,
      at: (() => { const q = labs[labs.length - 1].getBoundingClientRect(); return [q.left + q.width - 3, q.top + q.height / 2]; })() }; });
  await pg.mouse.click(s16a.at[0], s16a.at[1]); await wait(250);
  const s16b = await e(() => [...document.querySelectorAll('#sc-win .sc-ch input')].map(i => i.checked));
  check('lane 4, M - THE SCOPE WITH SIXTEEN TRACES: "+ Trace" is dimmed in its place, the count says 16 of 16, the window is no wider than the screen, every trace\'s label is 20 px high, and a press at the right end of CH16\'s label switches CH16 alone',
    s16a.n === 16 && /16 of 16/.test(s16a.count) && s16a.addOff && s16a.small === 0 && s16a.wide && s16b.length === 16 && s16b[15] !== s16a.on[15] && s16b.slice(0, 15).join() === s16a.on.slice(0, 15).join(), { s16a, s16b });
  // ── A: the Scope's list of a trace's pins is left three ways ──
  const pick = async () => { const b = await e(() => { const p = document.querySelector('#sc-win .sc-pick'); p.scrollIntoView({ block: 'nearest' }); const r = p.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); await pg.mouse.click(b[0], b[1]); await wait(200); return e(() => document.querySelectorAll('.sc-menu').length); };
  const mn1 = await pick(); await pg.keyboard.press('Escape'); await wait(150); const mn2 = await e(() => document.querySelectorAll('.sc-menu').length);
  const mn3 = await pick(), mn4 = await pick(); await wait(500); const mn5 = await e(() => document.querySelectorAll('.sc-menu').length);
  const mn6 = await pick(); { const c = await (await pg.$('#sc-win canvas')).boundingBox(); await pg.mouse.click(c.x + 40, c.y + 40); await wait(200); } const mn7 = await e(() => document.querySelectorAll('.sc-menu').length);
  check('lane 4, A - THE SCOPE\'S LIST OF A TRACE\'S PINS is left three ways: Esc shuts it (it did nothing); a second press on its button shuts it and it stays shut (it opened again); a press on the screen shuts it',
    mn1 === 1 && mn2 === 0 && mn3 === 1 && mn4 === 0 && mn5 === 0 && mn6 === 1 && mn7 === 0, { mn1, mn2, mn3, mn4, mn5, mn6, mn7 });
  // ── A, J: Esc leaves Decode, Listen and Monitors, the focus back on the button; a second press on Monitor… shuts its list ──
  await front('none');
  const popN = () => e(() => ({ dec: document.querySelectorAll('.vp2-decode:not(.vp2-monpop)').length, mon: document.querySelectorAll('.vp2-monpop').length, focus: (document.activeElement || {}).id || '' }));
  const press = async id => { const b = await (await pg.$('#' + id)).boundingBox(); await pg.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await wait(350); };
  await press('vp2-decode'); const pe1 = await popN(); await pg.keyboard.press('Escape'); await wait(150); const pe2 = await popN();
  await press('vp2-listen'); const pe3 = await popN(); await pg.keyboard.press('Escape'); await wait(150); const pe4 = await popN();
  await press('vp2-monitor'); const pe5 = await popN(); await press('vp2-monitor'); const pe6 = await popN(); await press('vp2-monitor'); await pg.keyboard.press('Escape'); await wait(150); const pe7 = await popN();
  check('lane 4, A and J - Esc LEAVES Decode, Listen and Monitors (it did nothing), and the focus is on the button that opened each; a second press on Monitor… shuts its list (each press had laid another list over the last)',
    pe1.dec === 1 && pe2.dec === 0 && pe2.focus === 'vp2-decode' && pe3.dec === 1 && pe4.dec === 0 && pe4.focus === 'vp2-listen' && pe5.mon === 1 && pe6.mon === 0 && pe7.mon === 0 && pe7.focus === 'vp2-monitor', { pe1, pe2, pe3, pe4, pe5, pe6, pe7 });
  // Decode: a pin as $C is P12; what is no number is marked at Add and adds nothing
  await press('vp2-decode');
  { const f = pg.locator('#dec-pin'); await f.click(); await pg.keyboard.press('Control+A'); await pg.keyboard.type('$C'); await e(() => document.querySelector('.vp2-decode .add').click()); await wait(200); }
  const dk1 = await e(() => document.querySelector('.vp2-decode .dec-list').textContent);
  { const f = pg.locator('#dec-pin'); await f.click(); await pg.keyboard.press('Control+A'); await pg.keyboard.type('zz'); await e(() => document.querySelector('.vp2-decode .add').click()); await wait(200); }
  const dk2 = await e(() => ({ list: document.querySelectorAll('.vp2-decode .dec-list [data-del]').length, bad: document.getElementById('dec-pin').classList.contains('bad'), tip: document.getElementById('dec-pin').title }));
  await e(() => { for (const b of [...document.querySelectorAll('.vp2-decode .dec-list [data-del]')]) document.querySelector('.vp2-decode .dec-list [data-del]').click(); }); await pg.keyboard.press('Escape'); await wait(150);
  check('lane 4, K - DECODE\'S PIN: $C typed and Add makes a decoder on P12 (the browser\'s number box left the field empty and Add made one on P0); zz and Add: nothing is added, the field\'s edge is red and its hover says it is no number',
    /P12\b/.test(dk1) && dk2.list === 1 && dk2.bad && /not a number/i.test(dk2.tip), { dk1, dk2 });
  // ── E: the Pins strip shows the hand over a pin and the arrow beside the pins ──
  const pinCur = async (dx, dy) => { const b = await (await pg.$('#vp2-pins')).boundingBox(); await pg.mouse.move(b.x + dx, b.y + dy); await wait(80); return e(() => getComputedStyle(document.getElementById('vp2-pins')).cursor); };
  const pc1 = await pinCur(34 + 50, 14), pc2 = await pinCur(8, 14), pc3 = await pinCur(34 + 50, 14);
  check('lane 4, E - THE POINTER TELLS THE TRUTH on the Pins strip: the hand over a pin, the plain arrow over the row\'s name at its left (the whole strip had the hand)', pc1 === 'pointer' && pc2 === 'default' && pc3 === 'pointer', { pc1, pc2, pc3 });
  // ── I: a floating window opens where it was let go, over a reload ──
  await e(() => document.getElementById('vp2-hub').click()); await wait(600);
  const place = async () => e(() => { const w = document.getElementById('sy-hub'), r = w.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), w.classList.contains('docked')]; });
  { const h = await e(() => { const t = document.querySelector('#sy-hub .mon-title').getBoundingClientRect(); return [t.left + 4, t.top + 4]; }); await pg.mouse.move(h[0], h[1]); await pg.mouse.down(); await pg.mouse.move(300, 400, { steps: 4 }); await pg.mouse.up(); await wait(200); }
  const pl1 = await place(), plKept = await e(() => JSON.parse(localStorage.getItem('spin2.winPlace') || '{}')['sy-hub']);
  await pg.reload(); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2sys && window.spin2still);
  await e(([n, s]) => PropellerBench.open(n, s, { replace: true, top: true }), ['lane4.spin2', src]);
  await e(() => document.getElementById('vp2-run').click()); await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.running && spin2vp2.state.seconds > 0.05, null, { timeout: 120000 });
  await e(() => document.getElementById('vp2-hub').click()); await wait(700);
  const pl2 = await place();
  check('lane 4, I - THE SAME TOMORROW: the Hub window, dragged by its title bar and let go, opens at that place after the page is loaded again (it opened at its place in the cascade, every time)',
    !pl1[2] && plKept && Math.abs(plKept[0] - pl1[0]) <= 1 && Math.abs(pl2[0] - pl1[0]) <= 2 && Math.abs(pl2[1] - pl1[1]) <= 2, { pl1, plKept, pl2 });
  await e(() => spin2vp2.stop && spin2vp2.stop());
  // ── his word of 24 Dec 20:58: a row's value flips on a click; a right click gives the value's menu; the Memory rows are 20 px ──
  await e(() => { for (const w of document.querySelectorAll('.sc-win')) { const x = w.querySelector('.x'); if (x && w.getClientRects().length) x.click(); } });
  if (!(await e(() => spin2vp2.state && spin2vp2.state.running))) { await e(() => document.getElementById('vp2-run').click()); await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.running, null, { timeout: 60000 }); }
  await e(() => document.getElementById('vp2-hub').click()); await wait(900);
  const mid = async (sel, k) => { const b = await (await pg.$$(sel))[k].boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const v0 = async () => e(() => { const t = document.querySelector('#sy-hub td.ps-v.vnum'); return { text: t.textContent, hand: getComputedStyle(t).cursor, tip: t.title }; });
  const fa = await v0(), fp = await mid('#sy-hub td.ps-v.vnum', 0); await pg.mouse.click(fp[0], fp[1]); await wait(400); const fb = await v0();
  const fstill = await e(async () => { const w = document.getElementById('sy-hub'); let same = 0, repl = 0; const ser = l => [...l].map(n => n.nodeType === 1 ? n.outerHTML : n.nodeValue).join('');
    const mo = new MutationObserver(l => { for (const m of l) { if (m.type === 'childList') { if (ser(m.removedNodes) === ser(m.addedNodes)) same++; else if (![...m.removedNodes, ...m.addedNodes].every(x => x.nodeType === 3)) repl++; } else if ((m.type === 'attributes' ? m.target.getAttribute(m.attributeName) : m.target.nodeValue) === m.oldValue) same++; } });
    mo.observe(w, { childList: true, subtree: true, attributes: true, characterData: true, attributeOldValue: true, characterDataOldValue: true }); await new Promise(r => setTimeout(r, 2000)); mo.disconnect(); return { same, repl, text: w.querySelector('td.ps-v.vnum').textContent }; });
  const rmenu = async (x, y) => { await pg.mouse.click(x, y, { button: 'right' }); await wait(300); const r = await e(() => { const m = document.querySelector('.name-menu'); return m ? { head: m.querySelector('.nm-h').textContent, off: [...m.querySelectorAll('button')].map(b => b.disabled) } : null; }); await pg.keyboard.press('Escape'); await wait(150); return r; };
  const mrow = await rmenu(fp[0], fp[1]); await pg.mouse.click(fp[0], fp[1]); await wait(300); const fc = await v0();
  check('lane 4, C (his word of 24 Dec 20:58) - A REGISTER\'S VALUE IN A ROW FLIPS hex / decimal ON A CLICK: the Hub\'s first PC, $ and hex, has the hand and a hover that says so; a click and it is a decimal number, and stays one through two seconds of a running chip with nothing written that says the same and no element swapped; a right click gives the value\'s menu (its head names the row), with Change its value dimmed: a row is for reading; a second click and it is hex again',
    /^\$[0-9A-F]+$/.test(fa.text) && fa.hand === 'pointer' && /hex \/ decimal/.test(fa.tip) && /^\d+$/.test(fb.text) && /^\d+$/.test(fstill.text) && fstill.same === 0 && fstill.repl === 0 && mrow && /cog 0/.test(mrow.head) && mrow.off[0] === true && /^\$[0-9A-F]+$/.test(fc.text), { fa, fb, fstill, mrow, fc });
  await e(() => document.getElementById('vp2-run').click()); await pg.waitForFunction(() => spin2vp2.state && !spin2vp2.state.running, null, { timeout: 20000 });
  // a double click opens a row that is a cog's register (his "yes" of 21:55): PTRB in the Executor
  const regCell = (win, name) => e(([win, name]) => { const tr = [...document.querySelectorAll(win + ' tr')].find(r => r.querySelector('td.ps-n') && r.querySelector('td.ps-n').textContent.trim() === name); if (!tr) return null; const td = tr.cells[1], r = td.getBoundingClientRect(); return { text: td.textContent.trim(), tip: td.title, x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, [win, name]);
  const setReg = async (win, name, typed) => { const a = await regCell(win, name); if (!a) return { a }; await pg.mouse.dblclick(a.x, a.y); await wait(400); const field = await e(() => !!document.querySelector('.val-edit')); if (field) { await pg.keyboard.press('Control+A'); await pg.keyboard.type(typed); await pg.keyboard.press('Enter'); await wait(900); } return { a, field, b: await regCell(win, name) }; };
  await front('none'); await e(() => document.getElementById('vp2-exec').click()); await wait(900);
  const dr1 = await setReg('#sy-exec', 'PTRB', '255');
  check('lane 4, C (Q1, his "yes" of 24 Dec 21:55) - A DOUBLE CLICK OPENS A ROW THAT IS A COG\'S REGISTER: PTRB in the P2 Executor says so in its hover; a double click opens the value\'s field on it, 255 and Enter, and the row says $000000FF (the cog\'s register $1F9 is written, as the Memory window writes it)',
    dr1.a && /double click or Enter: change it/.test(dr1.a.tip) && dr1.field && dr1.b && dr1.b.text === '$000000FF', dr1);
  // ... and with the keyboard alone (rule J): Tab stops at a value that can be set, Enter opens the same field
  { const kb = await e(() => { const tr = [...document.querySelectorAll('#sy-exec tr')].find(r => r.querySelector('td.ps-n') && r.querySelector('td.ps-n').textContent.trim() === 'PTRA'), td = tr && tr.cells[1]; if (!td) return null; const stops = [...document.querySelectorAll('#sy-exec td.ps-v.vnum')].map(x => x.tabIndex); td.focus(); return { stop: td.tabIndex === 0, on: document.activeElement === td, tip: td.title, flipOnly: stops.filter(x => x < 0).length, set: stops.filter(x => x === 0).length }; });
    await pg.keyboard.press('Enter'); await wait(400); const f1 = await e(() => !!document.querySelector('.val-edit')); if (f1) { await pg.keyboard.press('Control+A'); await pg.keyboard.type('$1F0'); await pg.keyboard.press('Enter'); await wait(900); }
    const after = await regCell('#sy-exec', 'PTRA');
    check('lane 4, J - ... AND WITH THE KEYBOARD ALONE: PTRA in the P2 Executor is a stop of Tab (a value that only flips is not), its hover says "double click or Enter", Enter on it opens the value\'s field, $1F0 and Enter, and the row says $000001F0',
      kb && kb.stop && kb.on && /or Enter/.test(kb.tip) && kb.set >= 2 && f1 && after && after.text === '$000001F0', { kb, f1, after }); }

  await front('none'); await e(() => document.getElementById('vp2-mem').click()); await wait(800);
  await e(() => { const s = document.querySelector('#sy-mem .sy-mspace'); s.value = 'hub'; s.dispatchEvent(new Event('change')); }); await wait(500);
  const mc = await mid('#sy-mem .sy-mem td[data-i]', 5), ma = await mid('#sy-mem .sy-mem td.sy-ma', 1), mm1 = await rmenu(mc[0], mc[1]), mm2 = await rmenu(ma[0], ma[1]);
  await pg.mouse.click(mc[0], mc[1], { button: 'right' }); await wait(300); await pg.click('.name-menu button[data-k="set"]'); await wait(200); await pg.keyboard.press('Control+A'); await pg.keyboard.type('%0101_1010'); await pg.keyboard.press('Enter'); await wait(600);
  const mm3 = await e(() => ({ cell: document.querySelectorAll('#sy-mem .sy-mem td[data-i]')[5].textContent, rowH: document.querySelector('#sy-mem .sy-mem td[data-i]').getBoundingClientRect().height, boxes: document.querySelectorAll('.sy-edit').length }));
  await e(() => document.getElementById('vp2-pinmap').click()); await wait(800); const mp = await mid('#sy-pinmap .pm-pin', 7), mm4 = await rmenu(mp[0], mp[1]);
  check('lane 4, C (Q3) - A RIGHT CLICK ON A MEMORY CELL, AN ADDRESS OR A PIN GIVES THE VALUE\'S MENU, not the browser\'s: a hub byte\'s menu can change it, show it and copy its address - Change its value, %0101_1010, Enter, and the cell says 5A with no edit box left open; an address\'s menu cannot change it but copies it; P7\'s menu says its level and why it is not set here. A Memory row is 20 px high (18)',
    mm1 && /byte = \$/.test(mm1.head) && mm1.off.join() === 'false,false,false,false,false,false' /* (v263: and the write-watch's three - a hub byte can be watched) */ && mm2 && mm2.off[0] === true && mm2.off[2] === false && mm3.cell === '5A' && mm3.rowH >= 20 && mm3.boxes === 0 && mm4 && /^P7 = (low|high)/.test(mm4.head) && mm4.off[0] === true, { mm1, mm2, mm3, mm4 });
  await e(() => spin2vp2.stop && spin2vp2.stop()); await wait(200);
  // ── the page made smaller: no window is lost (dock.js hold) ──
  await e(() => { for (const w of document.querySelectorAll('.sc-win')) { const x = w.querySelector('.x'); if (x && w.getClientRects().length) x.click(); } });
  for (const id of ['vp2-hub', 'vp2-cordic', 'vp2-events']) { await e(id => document.getElementById(id).click(), id); await wait(300); }
  await e(() => { const put = (id, l, t) => { const w = document.getElementById(id), r = w.getBoundingClientRect(); w.style.right = 'auto'; w.style.left = Math.round(l(r)) + 'px'; w.style.top = Math.round(t(r)) + 'px'; };
    put('sy-hub', r => innerWidth - r.width - 10, r => 80); put('sy-cordic', r => 700, r => innerHeight - r.height - 10); put('sy-events', r => innerWidth - 100, r => 300); }); await wait(200);
  const at = () => e(() => Object.fromEntries(['sy-hub', 'sy-cordic', 'sy-events'].map(id => { const r = document.getElementById(id).getBoundingClientRect(); return [id, { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), whole: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, shows: Math.round(Math.min(r.right, innerWidth) - Math.max(r.left, 0)) }]; })));
  const sh0 = await at(); await pg.setViewportSize({ width: 1366, height: 640 }); await wait(600); const sh1 = await at(); await pg.setViewportSize({ width: 1920, height: 1080 }); await wait(300);
  check('lane 4 - THE PAGE MADE SMALLER (1920 x 1080 to 1366 x 640), NO WINDOW IS LOST: the Hub at the right edge and the CORDIC at the bottom edge, whole before, are whole on the smaller page (they were left outside it, the Hub wholly); Events, parked with 100 px of it on the page, is still parked - 60 px of it on the page, as a drag would leave it',
    sh0['sy-hub'].whole && sh0['sy-cordic'].whole && !sh0['sy-events'].whole && sh1['sy-hub'].whole && sh1['sy-cordic'].whole && sh1['sy-events'].shows >= 59 && sh1['sy-events'].shows <= 101 && sh1['sy-events'].t >= 0 && sh1['sy-events'].t <= 600, { sh0, sh1 });
  // ── G: the P1 Executor of a running Spin cog keeps one height ──
  await e(() => { for (const w of document.querySelectorAll('.sc-win')) { const x = w.querySelector('.x'); if (x && w.getClientRects().length) x.click(); } });
  await e(([n, t]) => PropellerBench.open(n, t, { replace: true, top: true }), ['Cogs_In_One_Method.spin', fs.readFileSync(path.join(__dirname, '..', 'demos', 'many', 'Cogs_In_One_Method.spin'), 'utf8')]);
  await e(() => document.getElementById('vp2-run').click()); await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.chip === 'p1' && spin2vp2.state.running && spin2vp2.state.seconds > 0.05, null, { timeout: 120000 });
  await e(() => document.getElementById('vp2-p1exec').click()); await wait(1500);
  const exH = await e(async () => { const w = document.getElementById('sy-p1exec'), hs = {}, caps = new Set(), stk = new Set(); for (let i = 0; i < 80; i++) { hs[w.offsetHeight] = (hs[w.offsetHeight] || 0) + 1; caps.add(w.querySelector('.xs-cap').textContent); const s = w.querySelector('.ex-stack'); stk.add(s ? (/nothing/.test(s.textContent) ? 'nothing' : 'values') : 'NO LINE'); await new Promise(r => setTimeout(r, 50)); }
    return { hs, caps: caps.size, stk: [...stk], capTip: w.querySelector('.xs-cap').title === w.querySelector('.xs-cap').textContent, spin: /runs Spin/.test(w.querySelector('.xs-cap').textContent) }; });
  check('lane 4, G - A BOX NEVER CHANGES HEIGHT: the P1 Executor of a running Spin cog, sampled 80 times in four seconds while its caption changes, has ONE height (it had five, 51 px apart: the bytecode\'s words on two lines or three, the stack\'s line there or not, the caption on one line or two); the stack\'s line is always there, the caption\'s whole text is in its hover',
    exH.spin && Object.keys(exH.hs).length === 1 && exH.caps > 1 && !exH.stk.includes('NO LINE') && exH.capTip, exH);
  { const anew = await e(async () => { const w = document.getElementById('sy-p1exec'), body = w.querySelector('.sy-body'); let whole = 0, small = 0; const first = body.firstElementChild;
      const mo = new MutationObserver(ms => { for (const m of ms) if (m.type === 'childList') { if (m.target === body) whole++; else small++; } }); mo.observe(body, { childList: true, subtree: true }); await new Promise(r => setTimeout(r, 4000)); mo.disconnect();
      return { whole, small, sameFirst: body.firstElementChild === first, running: spin2vp2.state.running }; });
    check('lane 4, G - A PART THAT HAS ONE THING MORE OR LESS IS MENDED, NOT MADE ANEW: in four seconds of a run the P1 Executor\'s body is never given new boxes - what it showed at the start is the same element at the end, and only small parts in it (the stack\'s values) come and go; it was made anew whenever the call stack was a chip deeper or shallower, 37 times in ten seconds',
      anew.running && anew.whole === 0 && anew.sameFirst, anew); }
  { const px = await e(() => { const w = document.getElementById('sy-p1exec'), go = [...w.querySelectorAll('.sy-ptr-go')], list = [...w.querySelectorAll('td.ps-v.nv')]; return { pointers: go.length, stops: go.filter(g => g.tabIndex === 0 && g.getAttribute('role') === 'button').length, listed: list.length, flips: list.filter(t => t.classList.contains('vnum') || getComputedStyle(t).cursor === 'pointer').length }; });
    check('lane 4, J and B: the P1 Executor\'s pointers to memory (PBASE, PCURR, VBASE, DBASE, DCURR) are stops of Tab, as in the debugger\'s panel; a listing\'s address and word and a frame\'s index are numbers but no values - they do not flip and do not show the hand (marked as values they were targets 18 px high and 12 px wide)',
      px.pointers >= 4 && px.stops === px.pointers && px.listed >= 2 && px.flips === 0, px); }
  // ... and on the Virtual P1: FRQA in the Counters can be set, CTRA cannot (its menu says why)
  await e(() => document.getElementById('vp2-run').click()); await pg.waitForFunction(() => spin2vp2.state && !spin2vp2.state.running, null, { timeout: 20000 });
  await e(() => { for (const w of document.querySelectorAll('.sc-win')) { const x = w.querySelector('.x'); if (x && w.getClientRects().length) x.click(); } document.getElementById('vp2-p1ctr').click(); }); await wait(1000);
  const dr2 = await setReg('#sy-p1ctr', 'FRQA', '$A5'), dr3 = await regCell('#sy-p1ctr', 'CTRA'); await pg.mouse.dblclick(dr3.x, dr3.y); await wait(300); const dr3f = await e(() => !!document.querySelector('.val-edit'));
  check('lane 4, C - THE SAME ON THE VIRTUAL P1: FRQA in the Counters window opens on a double click and takes $A5 ($000000A5); CTRA, which the program sets, does not open and its hover does not offer it',
    dr2.field && dr2.b && dr2.b.text === '$000000A5' && !dr3f && !/double click/.test(dr3.tip), { dr2, dr3, dr3f });
  await e(() => spin2vp2.stop && spin2vp2.stop());

  // ── a window that is called up does not land on what called it; the cogs' boxes are one row (1366 x 768, stopped in the debugger) ──
  {
  await pg.setViewportSize({ width: 1366, height: 768 }); await wait(300);
  await e(async ([n, t]) => { await spin2vp2.stop(); PropellerBench.open(n, t, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); }, ['lane4b.spin2', 'CON _clkfreq = 20_000_000\nVAR long a[8]\nPUB go() | i\n  repeat\n    a[i & 7] := i++\n    pintoggle(0)\n    waitus(50)\n']);
  await e(() => { editor.toggleBreakpoint(5); spin2vp2.simulate({}); }); await pg.waitForFunction(() => spin2vp2.debug && !spin2vp2.state.running && !document.getElementById('vp2-debug').hidden, null, { timeout: 30000 }).catch(() => {}); await wait(800);
  const cg = await e(() => { const k = [...document.getElementById('vp2-cogs').children]; return { n: k.length, rows: new Set(k.map(x => Math.round(x.getBoundingClientRect().top))).size, text: k.map(x => x.textContent), tips: k.map(x => x.title) }; });
  check('lane 4 (from lane 3): THE COGS\' BOXES ARE ONE ROW at 1366 x 768 with the debugger beside them - a running cog\'s box says its address alone, a stopped one "off", and the hover says it in words, with what a cog is ("cog 0: one of the chip\'s eight processors - running in its lookup RAM (the LUT, $200 to $3FF) at $2F3", "cog 3: ... - off: nothing runs in it": one word for one state - the newcomer\'s finding); they were two rows ("lut $2F3", seven times "stopped")',
    cg.n === 8 && cg.rows === 1 && /^0\$[0-9A-F]{3,5}$/.test(cg.text[0]) && cg.text[3] === '3off' && /^cog 0: one of the chip's eight processors - (running|waiting) in (hub memory|its lookup RAM|its own memory).* at \$[0-9A-F]{3,5}$/.test(cg.tips[0]) && cg.tips[3] === "cog 3: one of the chip's eight processors - off: nothing runs in it", cg);
  const callMem = async () => { const g = await e(() => { const x = [...document.querySelectorAll('#vp2-debug [data-memgo]')].filter(x => x.getBoundingClientRect().width > 0)[0], r = x.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); await pg.mouse.click(g[0], g[1]); await wait(700);
    return e(([x, y]) => { const m = document.getElementById('sy-mem'), R = m.getBoundingClientRect(), P = document.getElementById('vp2-debug').getBoundingClientRect();
      return { shown: !m.hidden && R.width > 0, at: [Math.round(R.left), Math.round(R.top)], over: Math.round(Math.max(0, Math.min(R.right, P.right) - Math.max(R.left, P.left)) * Math.max(0, Math.min(R.bottom, P.bottom) - Math.max(R.top, P.top))), caller: x >= R.left && x <= R.right && y >= R.top && y <= R.bottom, whole: R.left >= 0 && R.top >= 0 && R.right <= innerWidth && R.bottom <= innerHeight }; }, g); };
  const shutMem = () => e(() => { const m = document.getElementById('sy-mem'); if (m && !m.hidden) m.querySelector('.vp2-analog-head > button.x').click(); });
  const onPanel = () => e(() => { const m = document.getElementById('sy-mem'), P = document.getElementById('vp2-debug').getBoundingClientRect(); if (!m) return; m.style.left = Math.round(P.left - 150) + 'px'; m.style.top = Math.round(P.top - 200) + 'px'; m.style.right = 'auto'; });
  await shutMem(); await wait(200); await e(() => { const p = JSON.parse(localStorage.getItem('spin2.winPlace') || '{}'); delete p['sy-mem']; localStorage.setItem('spin2.winPlace', JSON.stringify(p)); }); await onPanel();
  const c1 = await callMem(); await shutMem(); await wait(200); await onPanel(); const c2 = await callMem();
  check('lane 4 (from lane 3) - A WINDOW THAT IS CALLED UP DOES NOT LAND ON WHAT CALLED IT: the Memory window, called from a pointer of the debugger\'s panel at 1366 x 768, opens whole on the page and clear of the panel, the first time and when it is called again after it was closed (it opened on top of half the panel and of the pointer that was pressed)',
    c1.shown && c1.over === 0 && !c1.caller && c1.whole && c2.shown && c2.over === 0 && !c2.caller && c2.whole, { c1, c2 });
  let hisX = 700; { const P = await e(() => { const R = document.getElementById('sy-mem').getBoundingClientRect(), t = document.querySelector('#sy-mem .mon-title').getBoundingClientRect(), f = [t.left + 4, t.top + 4]; const X = Math.min(700, Math.floor(innerWidth - R.width - 12)); return { to: [f[0] + X - R.left, f[1] + 300 - R.top], from: f, X }; });      // (v265-pre4: as far right as the window, now with its names' column and scroll bar at all times, stays whole)      // (whole on the page, its lower half on the panel)
    await pg.mouse.move(P.from[0], P.from[1]); await pg.mouse.down(); await pg.mouse.move(P.to[0], P.to[1], { steps: 4 }); await pg.mouse.up(); await wait(200); hisX = P.X; }
  const his = await e(() => { const r = document.getElementById('sy-mem').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; });
  await shutMem(); await wait(200);
  const c3 = await e(async () => { const x = [...document.querySelectorAll('#vp2-debug [data-memgo][tabindex]')].filter(x => x.getBoundingClientRect().width > 0)[0]; if (x) x.focus(); return !!x && document.activeElement === x; }); await pg.keyboard.press('Enter'); await wait(700);
  const c3at = await e(() => { const m = document.getElementById('sy-mem'), r = m.getBoundingClientRect(); return { shown: !m.hidden && r.width > 0, at: [Math.round(r.left), Math.round(r.top)] }; });
  check('lane 4 - ... AND HIS OWN PLACE IS NOT SECOND-GUESSED: dragged by its title bar onto the panel and closed, the Memory window called again (with Enter on the pointer) opens where he let it go', c3 && c3at.shown && Math.abs(his[0] - hisX) <= 2 && Math.abs(his[1] - 300) <= 2 && Math.abs(c3at.at[0] - his[0]) <= 2 && Math.abs(c3at.at[1] - his[1]) <= 2, { his, c3at });
  await shutMem(); await e(() => { const p = JSON.parse(localStorage.getItem('spin2.winPlace') || '{}'); delete p['sy-mem']; localStorage.setItem('spin2.winPlace', JSON.stringify(p)); });

  // ── a detached window tells the page what the page hears first: the app's Ctrl keys, a right click, a press's pointer events ──
  await e(() => { document.getElementById('tb-kb').click(); }); await pg.waitForFunction(() => { const k = document.querySelector('.kb-win'); return k && !k.hidden && k.getBoundingClientRect().width > 0; }, null, { timeout: 15000 }).catch(() => {}); await wait(500);
  await e(() => { window.__l4 = { build: 0, up: 0, down: 0, menu: 0 }; window.__l4.m = () => window.__l4.menu++; window.addEventListener('contextmenu', window.__l4.m, true); const c = window.spin2commands; window.__l4.was = c.toggleBuild; c.toggleBuild = () => { window.__l4.build++; }; window.__l4.u = () => window.__l4.up++; window.__l4.d = () => window.__l4.down++; window.addEventListener('pointerup', window.__l4.u); document.addEventListener('pointerdown', window.__l4.d, true); });
  const [pop] = await Promise.all([ctx.waitForEvent('page'), e(() => spin2pop.pop(document.querySelector('.kb-win')) && 1)]); await pop.waitForFunction(() => document.querySelector('.kb-win'), null, { timeout: 15000 }).catch(() => {}); await pop.waitForTimeout(800);
  const pk = await pop.evaluate(() => { window.__menu = []; window.addEventListener('contextmenu', ev => { setTimeout(() => window.__menu.push(ev.defaultPrevented), 0); }, true); const f = document.querySelector('.kb-win input[type="search"], .kb-win input:not([type="checkbox"])'); if (f) f.focus(); const b = document.querySelector('.kb-win').getBoundingClientRect(); return { field: !!f && document.activeElement === f, at: [Math.round(b.left + b.width * .6), Math.round(b.top + b.height * .6)] }; });
  await pop.keyboard.press('Control+j'); await pop.waitForTimeout(150);
  await pop.mouse.move(pk.at[0], pk.at[1]); await pop.mouse.down(); await pop.mouse.up(); await pop.waitForTimeout(100); await pop.mouse.click(pk.at[0], pk.at[1], { button: 'right' }); await pop.waitForTimeout(200);
  const pm = await pop.evaluate(() => window.__menu), heard = await e(() => ({ build: window.__l4.build, up: window.__l4.up, down: window.__l4.down, menu: window.__l4.menu }));
  check('lane 4 (from lanes 5 and 6) - A DETACHED WINDOW TELLS THE PAGE WHAT THE PAGE HEARS FIRST: with the keyboard in the detached Knowledge Base\'s search field (which stops every key) Ctrl+J is the app\'s once (it was the browser\'s); a press in it is a pointerdown and a pointerup on the page (neither came); a right click on its text is told to the page once, as it comes in, and brings no browser\'s menu',
    pk.field && heard.build === 1 && heard.down >= 1 && heard.up >= 1 && heard.menu === 1 && pm.length === 1 && pm.every(Boolean), { pk, heard, pm });
  if (await e(() => typeof window.benchFieldMenu === 'function')) {      // (from lane 6, stage 4) the Menu key in a detached window's box: the page takes it in capture, the menu is made in THAT window
    await pop.evaluate(() => { const f = document.querySelector('.kb-win input[type="search"], .kb-win input:not([type="checkbox"])'); if (f) f.focus(); }); await pop.keyboard.press('ContextMenu'); await pop.waitForTimeout(300);
    const mk = { there: await pop.evaluate(() => document.querySelectorAll('.field-menu').length), here: await e(() => [...document.querySelectorAll('.field-menu')].filter(m => m.ownerDocument === document).length) };      /* (the page's own: its querySelectorAll looks into detached windows too) */ await pop.keyboard.press('Escape'); await pop.waitForTimeout(200); mk.after = await pop.evaluate(() => document.querySelectorAll('.field-menu').length);
    check('lane 4 (from lane 6) - THE MENU KEY IN A DETACHED WINDOW\'S BOX: with the keyboard in the detached Knowledge Base\'s search field (which stops every key) the Menu key brings the field\'s own menu, once, in that window and not in the page; Esc shuts it', mk.there === 1 && mk.here === 0 && mk.after === 0, mk); }
  await Promise.all([pop.waitForEvent('close').catch(() => {}), pop.evaluate(() => window.close()).catch(() => {})]); await wait(400);
  await e(() => { window.spin2commands.toggleBuild = window.__l4.was; window.removeEventListener('pointerup', window.__l4.u); window.removeEventListener('contextmenu', window.__l4.m, true); document.removeEventListener('pointerdown', window.__l4.d, true); const k = document.querySelector('.kb-win'); if (k && !k.hidden) { const x = k.querySelector('.vp2-analog-head > button.x, button.x'); if (x) x.click(); } spin2vp2.stop && spin2vp2.stop(); });
  await pg.setViewportSize({ width: 1920, height: 1080 });
  }

  // ── a docked window's title bar is whole ──
  { const shutAll = () => e(() => { for (const w of document.querySelectorAll('.sc-win')) if (!w.hidden && w.getBoundingClientRect().width > 0) { if (w.classList.contains('docked')) spin2dock.dock(w, false); const x = w.querySelector('.vp2-analog-head > button.x'); if (x) x.click(); } });
    await shutAll(); await wait(300);
    await e(() => { document.getElementById('vp2-events').click(); document.getElementById('vp2-exec').click(); }); await wait(900);
    const head = () => e(() => ['sy-events', 'sy-exec'].map(id => { const w = document.getElementById(id), R = w.getBoundingClientRect(), h = w.querySelector('.vp2-analog-head'), x = h.querySelector('button.x').getBoundingClientRect(), bs = [...h.querySelectorAll('button')].filter(b => b.getBoundingClientRect().width > 0);
      return { w: Math.round(R.width), docked: w.classList.contains('docked'), cut: bs.filter(b => b.getBoundingClientRect().right > R.right + 0.5).length, over: h.scrollWidth - h.clientWidth, x: [x.left + x.width / 2, x.top + x.height / 2], min: w.style.minWidth, shown: !w.hidden && R.width > 0 }; }));
    const fl = await head(); await e(() => { for (const id of ['sy-events', 'sy-exec']) spin2dock.dock(document.getElementById(id), true); }); await wait(500); const dk = await head();
    await pg.mouse.click(dk[0].x[0], dk[0].x[1]); await wait(300); const gone = await head();
    await e(() => { spin2dock.dock(document.getElementById('sy-exec'), false); }); await wait(400); const back = await head();
    check('lane 4, B and A - A DOCKED WINDOW\'S TITLE BAR IS WHOLE: Events and the Executor, docked together, are as wide as their title bars need - no button of either lies past its window\'s edge (Events\' close mark was 45 px past it: the window could not be closed there), a press on the middle of Events\' close mark closes it, and the Executor let go of the column is its own width again',
      fl.every(v => v.shown && !v.cut) && dk.every(v => v.docked && v.cut === 0 && v.over <= 0) && dk[0].w > fl[0].w && !gone[0].shown && gone[1].shown && !back[1].docked && back[1].w === fl[1].w && back[1].min === '', { fl, dk, gone, back });
    await shutAll(); }

  // ── a pin's source box has its title bar in the one order; the bars' drop panels take the keyboard and give it back ──
  { await e(([n, t]) => PropellerBench.open(n, t, { top: true, replace: true }), ['lane4c.spin2', 'CON _clkfreq = 20_000_000\nPUB go()\n  repeat\n    pintoggle(0)\n    waitus(50)\n']); await wait(300);
    await e(() => document.getElementById('vp2-run').click()); await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.running, null, { timeout: 60000 }).catch(() => {}); await wait(400);
    const cv = await e(() => { const r = document.getElementById('vp2-pins').getBoundingClientRect(); return [r.left, r.top, r.width]; });
    let got = false; for (let x = cv[0] + 40; x < cv[0] + cv[2] && !got; x += 9) { await pg.mouse.click(x, cv[1] + 14, { button: 'right' }); await wait(80); got = await e(() => !!document.querySelector('.vp2-source')); }
    const sb = await e(() => { const p = document.querySelector('.vp2-source'); if (!p) return null; const R = p.getBoundingClientRect(), h = p.querySelector('.vp2-analog-head'); return [...h.querySelectorAll('button')].map(b => { const r = b.getBoundingClientRect(); return [b.className.split(' ')[0], Math.round(r.width), Math.round(r.height), Math.round(R.right - r.right)]; }); });
    await pg.keyboard.press('Escape'); await wait(150); const sbGone = await e(() => !document.querySelector('.vp2-source'));
    check('lane 4, C and B (from lane 5): A PIN\'S SOURCE BOX HAS ITS TITLE BAR IN THE ONE ORDER - its own button, detach, then the close mark at the corner, each 20 px high or more and the mark 22 x 20 (close was in the middle, 25 x 18, and detach alone at the corner); Esc shuts the box',
      !!sb && sb.length === 3 && sb.map(b => b[0]).join() === 'ps-open,pop-btn,x' && sb.every(b => b[1] >= 20 && b[2] >= 20) && sb[2][1] === 22 && sb[2][2] === 20 && sb[2][3] < 16 && sbGone, { sb, sbGone });
    await e(() => spin2vp2.stop && spin2vp2.stop()); await wait(200);
    const pk = [];
    for (const [btn, pop] of [['vp2-chips', 'vp2-chips-pop'], ['vp2-bootcfg', 'vp2-boot-pop']]) {
      await e(btn => { const x = document.getElementById(btn), mb = x.closest('.tb-menu').querySelector('.tb-menu-btn'); mb.focus(); mb.click(); }, btn); await wait(150);
      await e(btn => document.getElementById(btn).focus(), btn); await pg.keyboard.press('Enter'); await wait(300);
      const a = await e(pop => { const p = document.getElementById(pop); return !p.hidden && p.contains(document.activeElement); }, pop);
      await pg.keyboard.press('Escape'); await wait(200);
      const z = await e(([btn, pop]) => { const p = document.getElementById(pop), mb = document.getElementById(btn).closest('.tb-menu').querySelector('.tb-menu-btn'); return p.hidden && document.activeElement === mb; }, [btn, pop]);
      // a press elsewhere closes it and does not pull the keyboard back
      await e(btn => { const x = document.getElementById(btn), mb = x.closest('.tb-menu').querySelector('.tb-menu-btn'); mb.click(); }, btn); await wait(150); await e(btn => document.getElementById(btn).click(), btn); await wait(250);
      await pg.mouse.click(300, 400); await wait(200); const o = await e(([btn, pop]) => { const p = document.getElementById(pop), mb = document.getElementById(btn).closest('.tb-menu').querySelector('.tb-menu-btn'); return p.hidden && document.activeElement !== mb; }, [btn, pop]);
      pk.push([btn, a, z, o]); }
    check('lane 4, J and A (from lane 5) - THE BARS\' DROP PANELS TAKE THE KEYBOARD AND GIVE IT BACK: Chips… and Boot from…, opened with Enter on their entry of the Board menu, have the keyboard on their first setting (it was on nothing that is shown); Esc closes the panel with the keyboard on the Board button; a press elsewhere closes it and leaves the keyboard where the press put it',
      pk.length === 2 && pk.every(v => v[1] && v[2] && v[3]), pk); }
  // ── what is dragged on the Scope's picture is taken within 20 px; a trace row's name is 20 px high ──
  { await e(([n, t]) => PropellerBench.open(n, t, { top: true, replace: true }), ['lane4d.spin2', 'CON _clkfreq = 20_000_000\nPUB go() | i\n  repeat\n    repeat i from 0 to 5\n      pintoggle(i)\n    waitus(50)\n']); await wait(300);
    await e(() => document.getElementById('vp2-run').click()); await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.running && spin2vp2.state.seconds > 0.02, null, { timeout: 60000 }).catch(() => {}); await wait(600);
    await e(() => document.getElementById('vp2-run').click()); await wait(500);
    const tr = await e(() => { const r = document.getElementById('vp2-trace').getBoundingClientRect(); return [r.left, r.top, r.height]; });
    let hand = 0; for (let y = 1; y < tr[2]; y++) { await pg.mouse.move(tr[0] + 20, tr[1] + y); if (await e(() => document.getElementById('vp2-trace').style.cursor === 'pointer')) hand++; }
    await e(() => { const w = document.getElementById('sc-win'); if (!w || w.hidden) document.getElementById('vp2-scope').click(); }); await wait(1000);
    const sc = await e(() => { const w = document.getElementById('sc-win'); if (w.classList.contains('docked')) spin2dock.dock(w, false); const r = w.querySelector('canvas').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }); await wait(200);
    const cur = async (x, y) => { await pg.mouse.move(sc[0] + x, sc[1] + y); return e(() => document.querySelector('#sc-win canvas').style.cursor); };
    let zy = -1; for (let y = 2; y < sc[3] - 2 && zy < 0; y += 2) if (await cur(3, y) === 'ns-resize') zy = y;
    let zw = 0; if (zy >= 0) for (let x = 1; x < 40; x++) { if (await cur(x, zy + 4) === 'ns-resize') zw = x; else if (zw) break; }
    let px = -1; for (let x = 2; x < sc[2] - 2 && px < 0; x += 2) if (await cur(x, 3) === 'ew-resize') px = x;
    let ph = 0; if (px >= 0) for (let y = 1; y < 40; y++) { if (await cur(px + 4, y) === 'ew-resize') ph = y; else if (ph) break; }
    check('lane 4, B - WHAT IS PRESSED ON A PICTURE IS 20 PX TOO: a pin\'s name at the left of the trace (pressed to open its three rows) shows the hand for 20 px a row, six pins 120 px (18 a row); on the Scope\'s picture a trace\'s zero mark is taken up to 20 px in from the left edge (16) and the trigger\'s point up to 20 px down from the top (14)',
      hand === 120 && zy >= 0 && zw >= 19 && px >= 0 && ph >= 19, { hand, zy, zw, px, ph, sc });
    // his words of 24 Dec 23:21: the Scope's Stack and Reset are plain buttons; a DEBUG display's name comes first in its title
    const pl = await e(() => { const look = b => { const c = getComputedStyle(document.querySelector('#sc-win ' + b)); return [c.borderTopStyle, c.borderTopColor, c.backgroundColor, c.color, c.borderTopLeftRadius, c.paddingLeft].join(' '); }; return { stack: look('.sc-stack'), reset: look('.sc-reset'), force: look('.sc-force') }; });
    check('lane 4 (his word of 24 Dec 23:21: "agreed") - THE SCOPE\'S Stack AND Reset ARE PLAIN BUTTONS: border, ground, colour, corners and padding are Force\'s beside them (they were dashed pills)', pl.stack === pl.force && pl.reset === pl.force && /^solid /.test(pl.force), pl);
    const dt = await e(() => { const D = window.spin2displays, n0 = document.querySelectorAll('.dbgwin').length; D.line('`PLOT l4plot SIZE 120 80'); D.line("`TERM l4term TITLE 'My own title' SIZE 20 4");
      const ws = [...document.querySelectorAll('.dbgwin')].slice(n0), r = ws.map(w => [w.querySelector('.dbgwin-title span').textContent, w.querySelector('.dbgwin-title').title]); for (const w of ws) { const x = [...w.querySelectorAll('.dbgwin-title button')].pop(); if (x) x.click(); } return r; });
    check('lane 4 (his word of 24 Dec 23:21: "Make the change.") - A DEBUG DISPLAY\'S NAME COMES FIRST IN ITS TITLE: "l4plot - PLOT · Virtual P2" and, with a title of its own, "My own title · Virtual P2" (whose display it is came first: "Virtual P2 · ..."); the whole of it is the bar\'s hover',
      dt.length === 2 && dt[0][0] === 'l4plot - PLOT \u00b7 Virtual P2' && dt[1][0] === 'My own title \u00b7 Virtual P2' && dt.every(v => v[1] === v[0]), dt);
    await e(() => { const w = document.getElementById('sc-win'), x = w && w.querySelector('.vp2-analog-head > button.x'); if (x && !w.hidden) x.click(); spin2vp2.stop && spin2vp2.stop(); }); }
  // ── a window opened in the column is brought into view; one let go of it is whole; the board memory panel; the Profile switch (1366 x 640) ──
  { await pg.setViewportSize({ width: 1366, height: 640 }); await wait(300);
    const shut = () => e(() => { for (const w of document.querySelectorAll('.sc-win')) if (!w.hidden && w.getBoundingClientRect().width > 0) { if (w.classList.contains('docked')) spin2dock.dock(w, false); const x = w.querySelector('.vp2-analog-head > button.x'); if (x) x.click(); } });
    await shut(); await wait(300);
    await e(() => { for (const id of ['vp2-scope', 'vp2-events', 'vp2-mem']) document.getElementById(id).click(); }); await wait(1100);
    await e(() => { for (const id of ['sc-win', 'sy-events', 'sy-mem']) spin2dock.dock(document.getElementById(id), true); }); await wait(600);
    await e(() => { document.querySelector('#sy-mem .vp2-analog-head > button.x').click(); document.getElementById('dock').scrollTop = 0; }); await wait(300);
    await e(() => document.getElementById('vp2-mem').click()); await wait(700);
    const seen = id => e(id => { const w = document.getElementById(id), d = document.getElementById('dock').getBoundingClientRect(), r = w.getBoundingClientRect(), h = w.querySelector('.vp2-analog-head').getBoundingClientRect(); return { docked: w.classList.contains('docked'), h: Math.round(r.height), seen: Math.max(0, Math.round(Math.min(r.bottom, d.bottom, innerHeight) - Math.max(r.top, d.top, 0))), head: h.top >= d.top - 1 && h.bottom <= Math.min(d.bottom, innerHeight) + 1 }; }, id);
    const dv = await seen('sy-mem'); await e(() => { const st = document.getElementById('dock').scrollTop; window.__l4st = st; }); await wait(900); const stays = await e(() => document.getElementById('dock').scrollTop === window.__l4st);
    await e(() => { for (const id of ['sy-events', 'sy-mem']) { const w = document.getElementById(id); spin2dock.dock(w, false); w.querySelector('.vp2-analog-head > button.x').click(); } spin2dock.dock(document.getElementById('sc-win'), false); }); await wait(600);
    const sc = await e(() => { const r = document.getElementById('sc-win').getBoundingClientRect(); return { h: Math.round(r.height), below: Math.max(0, Math.round(r.bottom - innerHeight)), top: Math.round(r.top) }; }); await shut();
    check('lane 4 (from lane 5) - A WINDOW OPENED IN THE COLUMN IS BROUGHT INTO VIEW: with the Scope and Events docked on a 1366 x 640 page, Memory... pressed opens in the column with its title bar and all the column can show of it in view (it opened under the fold: 0 px of it showed), and the column is not moved again while it stands open; AND ONE LET GO OF THE COLUMN IS WHOLE: the Scope, let go, ends on the page - or, taller than the page, begins at its top (it stayed where it had floated: 44 px of it under the page\'s edge)',
      dv.docked && dv.head && dv.seen >= Math.min(dv.h, 300) && stays && sc.top >= 0 && (sc.below === 0 || sc.top <= 4), { dv, stays, sc });      // (taller than the page - it has more traces here - it begins at the page's top)
    await e(() => { const x = document.getElementById('tb-boardmem'); x.closest('.tb-menu').querySelector('.tb-menu-btn').click(); }); await wait(200); await e(() => document.getElementById('tb-boardmem').click()); await wait(400);
    const bm = await e(() => { const p = document.getElementById('mem-pop'), m = document.getElementById('tb-boardmem').closest('.tb-menu'), mb = m.querySelector('.tb-menu-btn').getBoundingClientRect(), r = p.getBoundingClientRect(), l = document.getElementById('vp2-prof').closest('label').getBoundingClientRect(); return { open: !p.hidden, menu: !m.querySelector('.tb-menu-pop').hidden, under: Math.round(r.top - mb.bottom), foot: p.querySelector('.vp2-pop-n').textContent, prof: Math.round(l.height) }; });
    await pg.keyboard.press('Escape'); await wait(200);
    check('lane 4 (from lane 6 and the robot) - THE BOARD MEMORY PANEL HANGS UNDER ITS MENU\'S BUTTON, as Chips... and Boot from... (it hung 90 px lower, where its entry had been), and its foot names the REAL group\'s port button (it said "Port... in the terminal"); the Tools list\'s Profile switch is 20 px high (14)',
      bm.open && !bm.menu && bm.under >= 0 && bm.under <= 8 && /REAL group's port button/.test(bm.foot) && !/in the terminal/.test(bm.foot) && bm.prof >= 20, bm);
    await pg.setViewportSize({ width: 1920, height: 1080 }); await wait(300); }
  // ── the newcomer's words (FINDINGS-9, stopper 9 and the hovers) ──
  { await e(([n, t]) => PropellerBench.open(n, t, { top: true, replace: true }), ['lane4e.spin2', 'CON _clkfreq = 20_000_000\nPUB go()\n  repeat\n    pintoggle(56)\n    waitms(100)\n']); await wait(300);
    await e(() => document.getElementById('vp2-run').click()); await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.running && spin2vp2.state.seconds > 0.05, null, { timeout: 60000 }).catch(() => {}); await wait(300);
    await e(() => spin2vp2.stop()); await wait(500);
    const nw = await e(() => ({ hint: (document.getElementById('vp2-state').innerText + ' ' + ((document.querySelector('#vp2-state .run-state') || {}).title || '')).replace(/\s+/g, ' ') /* (v263-pre9: in the control row the hint is the badge's hover) */, status: document.getElementById('vp2-status').textContent, speed: document.getElementById('vp2-speed').closest('label').title, speedP1: document.getElementById('vp2-speed').closest('label').dataset.p1Title || '',
      pins: document.getElementById('vp2-pins').title, scope: document.getElementById('vp2-scope').title, flash: document.getElementById('vp2-loadflash').title, btn: document.querySelector('#tbg-virtual .tb-sim').textContent }));
    check('lane 4 (the newcomer, FINDINGS-9 stopper 9 and its hovers) - THE STOPPED PANEL SAYS WHAT IS SO: "Press Run P2 (F9) to compile and start" (the button reads Run P2; it said "Press Virtual P2 (or Run)"); under NOT RUNNING the line reads "stopped after ... s" (it still said "running in real time"); Speed\'s hover is its sentence, with no markup in it; the P2 pins\' hover says what blue is, as the P1\'s; Scope...\'s hover no longer says four pins; Load flash names the REAL board\'s Board menu',
      nw.btn === 'Run' /* (v263-pre7: the chip is said once, by the badge) */ && /Press Run \(F9\) to compile and start, or Step \(F7\) to start stopped at the first line/.test(nw.hint) && /^stopped after [\d.]+ m?s /.test(nw.status) && !/data-p1/.test(nw.speed) && /slow motion/.test(nw.speed) && /slower than real time/.test(nw.speedP1) && /blue: reads high/.test(nw.pins) && /P0\.\.P63/.test(nw.pins) && !/four pins/.test(nw.scope) && /up to 16/.test(nw.scope) && /REAL board/.test(nw.flash) && !/in the Terminal/.test(nw.flash), nw); }
  // ── K, the robot's keys survey on v261-pre4: what cannot be read is not thrown away at Enter; the Scope's figures read every form ──
  { await e(() => { document.getElementById('vp2-events').click(); const w = document.getElementById('sc-win'); if (!w || w.hidden) document.getElementById('vp2-scope').click(); if (!document.querySelector('#dec-pin')) document.getElementById('vp2-decode').click(); }); await wait(1000);
    if (!(await e(() => !!document.querySelector('#dec-pin')))) { await e(() => document.getElementById('vp2-decode').click()); await wait(400); }
    const type = async (sel, text, key) => { await e(sel => { const f = document.querySelector(sel); f.focus(); f.select(); }, sel); await pg.keyboard.type(text); if (key) await pg.keyboard.press(key); await wait(120); return e(sel => { const f = document.querySelector(sel); return { v: f.value, bad: f.classList.contains('bad'), tip: f.title, on: document.activeElement === f }; }, sel); };
    const cog0 = await e(() => document.querySelector('#sy-events .xs-cog').value), c1 = await type('#sy-events .xs-cog', 'zz', 'Enter'), c2 = await type('#sy-events .xs-cog', 'zz', 'Escape');
    const cfg = () => e(() => { const c = spin2scope.config; return { level: c.trig.level, pre: c.pre, pin: c.ch[0].pin, pos: +(-c.ch[0].off / c.ch[0].vdiv).toFixed(4) }; }), k0 = await cfg();
    const l1 = await type('#sc-win .sc-level', '$10'), k1 = await cfg(), l2 = await type('#sc-win .sc-level', '1.65'), k2 = await cfg(), l3 = await type('#sc-win .sc-level', 'zz', 'Enter'), k3 = await cfg(); await pg.keyboard.press('Escape'); await wait(100);
    await e(() => document.querySelector('#sc-win .sc-pre').focus()); await pg.keyboard.press('ArrowUp'); await wait(100); const k4 = await cfg(), p4 = await e(() => document.querySelector('#sc-win .sc-pre').value); await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('Escape'); await wait(100);
    const o1 = await type('#sc-win .sc-row[data-i="0"] .sc-off', '-2.5', 'Enter'), k5 = await cfg();
    const n1 = await type('#sc-win .sc-row[data-i="0"] .sc-pin', '$5'), k6 = await cfg(), n2 = await type('#sc-win .sc-row[data-i="0"] .sc-pin', '0x7'), k7 = await cfg(), n3 = await type('#sc-win .sc-row[data-i="0"] .sc-pin', '9z!', 'Enter'); await pg.keyboard.press('Escape'); await wait(100); const k8 = await cfg();
    const n4 = await e(() => document.querySelector('#sc-win .sc-row[data-i="0"] .sc-pin').value);
    const d1 = await type('#dec-pin', 'zz', 'Enter'), decs = await e(() => document.querySelectorAll('.vp2-decode:not(.vp2-monpop) [data-del]').length);
    check('lane 4, K - WHAT CANNOT BE READ IS NOT THROWN AWAY AT ENTER: zz and Enter in a cog\'s field stays there with a red edge and the reason, the keyboard still in the box (the box read the cog again, without a word); Esc shows the cog again. The same in the Scope\'s level, and in Decode\'s pin, where Enter is Add and nothing is added',
      c1.v === 'zz' && c1.bad && /Not a number/.test(c1.tip) && c1.on && c2.v === cog0 && !c2.bad && l3.v === 'zz' && l3.bad && l3.on && k3.level === 1.65 && d1.v === 'zz' && d1.bad && decs === 0, { cog0, c1, c2, l3, k3, d1, decs });
    check('lane 4, K - THE SCOPE\'S FIGURES READ EVERY FORM: the trigger\'s level takes $10 as sixteen (the browser\'s number box made it ten, dropping the $) and 1.65 as 1.65; the arrow keys step the part before the trigger by 5; a trace\'s position takes -2.5; its pin takes $5 and 0x7 (0x5 had been pin 0), and what is neither a pin nor a name stays red at Enter; Esc then gives back the pin it had when the keyboard came',
      l1.v === '$10' && k1.level === 16 && k2.level === 1.65 && k4.pre === k0.pre + 5 && +p4 === k4.pre && k5.pos === -2.5 && !o1.bad && k6.pin === 5 && k7.pin === 7 && n3.bad && n3.v === '9z!' && k8.pin === k0.pin && n4 === 'P' + k0.pin, { k0, l1, k1, k2, k4, p4, o1, k5, k6, k7, n3, k8, n4 });
    await e(k => { const c = spin2scope.config; for (const sel of ['#sy-events', '#sc-win', '.vp2-decode:not(.vp2-monpop)']) { const w = document.querySelector(sel), x = w && w.querySelector('.vp2-analog-head button.x'); if (x && !w.hidden) x.click(); } }, k0); }
  // ── a field does not fight its own menu (his word of 24 Dec 22:30; lane 6 builds the menu: a stand-in of its shape, .bench-menu, is used here) ──
  { await e(() => { document.getElementById('vp2-mem').click(); }); await wait(900);
    const fm = await e(async () => { const w = document.getElementById('sy-mem'), f = w.querySelector('.sy-maddr'), was = f.value, nap = ms => new Promise(r => setTimeout(r, ms)); f.focus(); f.value = 'zz';
      const m = document.createElement('div'); m.className = 'bench-menu'; m.style.cssText = 'position:fixed;left:10px;top:10px;z-index:99999'; m.innerHTML = '<button>Paste</button>'; document.body.append(m);
      m.querySelector('button').focus(); await nap(50); const held = f.value;                                     // the menu's entry has the keyboard: what was typed stays
      f.focus(); f.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await nap(50); const esc = [f.value, document.activeElement === f];   // Esc with the menu up is the menu's
      m.querySelector('button').focus(); await nap(30); m.remove(); await nap(80); const gone = f.value;          // the menu goes, the keyboard is not in the field: the field is left
      f.focus(); f.value = 'zz'; f.blur(); await nap(50); return { was, held, esc, gone, plain: f.value }; });
    check('lane 4 - A FIELD DOES NOT FIGHT ITS MENU (the Memory window\'s address, with a stand-in for the fields\' menu): while a menu entry has the keyboard what was typed stays; Esc with the menu up is not the field\'s; when the menu goes and the keyboard has not come back the field is left and shows the address again - as a plain press elsewhere leaves it',
      fm.was !== 'zz' && fm.held === 'zz' && fm.esc[0] === 'zz' && fm.esc[1] && fm.gone === fm.was && fm.plain === fm.was, fm);
    // ... and with the menu itself (lane 6's window.benchFieldMenu, in pinmap since v261-pre5)
    if (await e(() => typeof window.benchFieldMenu === 'function')) {
      const at = await e(() => { const w = document.getElementById('sy-mem'); if (window.spin2front) window.spin2front(w); const q = w.querySelector('.sy-maddr').getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; });
      const look = () => e(() => { const f = document.querySelector('#sy-mem .sy-maddr'), m = document.querySelector('.field-menu'); return { v: f.value, on: document.activeElement === f, menu: !!m, sel: [f.selectionStart, f.selectionEnd] }; });
      const was = (await look()).v; await pg.mouse.click(at[0], at[1]); await pg.keyboard.press('Control+A'); await pg.keyboard.type('zz');
      await pg.mouse.click(at[0], at[1], { button: 'right' }); await wait(250); const m1 = await look(); await pg.keyboard.press('Escape'); await wait(200); const m2 = await look();
      await pg.mouse.click(at[0], at[1], { button: 'right' }); await wait(250); const hit = await e(() => { const x = [...document.querySelectorAll('.field-menu button')].find(x => /select all/i.test(x.textContent)); if (!x) return null; const q = x.getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; });
      if (hit) { await pg.mouse.click(hit[0], hit[1]); await wait(250); } const m3 = await look();
      await pg.mouse.click(at[0], at[1], { button: 'right' }); await wait(250); await pg.mouse.click(5, 400); await wait(300); const m4 = await look();
      check('lane 4 - ... AND WITH THE FIELDS\' OWN MENU: zz typed in the Memory window\'s address, a right click brings Cut / Copy / Paste / Select all and zz stays; Esc shuts the menu alone - zz is still there and the field has the keyboard; Select all selects it in the field; with the menu up, a press elsewhere shuts the menu and leaves the field, which shows the address again',
        m1.menu && m1.v === 'zz' && !m2.menu && m2.v === 'zz' && m2.on && !!hit && !m3.menu && m3.v === 'zz' && m3.on && m3.sel[0] === 0 && m3.sel[1] === 2 && !m4.menu && m4.v === was, { was, m1, m2, hit, m3, m4 }); }
    await e(() => { const w = document.getElementById('sy-mem'), x = w && w.querySelector('.vp2-analog-head > button.x'); if (x && !w.hidden) x.click(); }); }
  {   // K: the last of the browser's number boxes in the lane's windows - a pin's source box, the Crystal's own figure, the SD card's sectors
    const typeIn = async (sel, text, key) => { await e(sel => { const f = document.querySelector(sel); f.focus(); f.select(); }, sel); await pg.keyboard.type(text); if (key) await pg.keyboard.press(key); await wait(150);
      return e(sel => { const f = document.querySelector(sel); return { v: f.value, bad: f.classList.contains('bad'), why: f.title || '' }; }, sel); };
    const boxes = await e(() => [...document.querySelectorAll('#vp2-xtal-mhz, #mem-sd-from, #mem-sd-count')].map(f => f.type));
    // the source box of a pin (a right click on the pin strip)
    const cv = await e(() => { const r = document.getElementById('vp2-pins').getBoundingClientRect(); return [r.left, r.top, r.width]; }); let pin = null;
    for (let x = cv[0] + 40; x < cv[0] + cv[2] && pin === null; x += 9) { await pg.mouse.click(x, cv[1] + 14, { button: 'right' }); await wait(80); pin = await e(() => { const b = document.querySelector('.vp2-source'), m = b && /P(\d+)/.exec(b.textContent); return m ? +m[1] : null; }); }
    const lvl = () => e(p => { const s = spin2vp2.sources.get(p); return s ? s.v : null; }, pin);
    const s1 = await typeIn('.vp2-source #src-v', '$2'), v1 = await lvl(), s2 = await typeIn('.vp2-source #src-v', '1.25'), v2 = await lvl(), s3 = await typeIn('.vp2-source #src-v', 'zz'), v3 = await lvl(), s4 = await typeIn('.vp2-source #src-v', '2.'), s5 = await typeIn('.vp2-source #src-v', '2.5'), v5 = await lvl();
    const kinds = await e(() => [...document.querySelectorAll('.vp2-source input')].filter(f => /^src-/.test(f.id) && f.type !== 'range' && f.type !== 'checkbox' && f.type !== 'file').map(f => f.type + ' ' + f.style.width)); await e(p => { const r = [...document.querySelectorAll('.vp2-source button')].find(b => /remove/i.test(b.textContent)); if (r) r.click(); }); await pg.keyboard.press('Escape'); await wait(150);
    check('lane 4, K - A PIN\'S SOURCE BOX READS EVERY FORM (its eight figures were the browser\'s number boxes): the level takes $2 as two volts and 1.25 as 1.25, key by key; zz stays in the box, its edge red, with the reason in its hover, and the pin keeps 1.25 V; the beginning of a number (2.) waits unmarked; 2.5 sets it',
      pin !== null && s1.v === '$2' && !s1.bad && v1 === 2 && v2 === 1.25 && s3.v === 'zz' && s3.bad && /Not a number/.test(s3.why) && v3 === 1.25 && s4.v === '2.' && !s4.bad && !s5.bad && v5 === 2.5 && kinds.length === 8 && kinds.every(k => k === 'text 110px'), { pin, s1, v1, v2, s3, v3, s4, s5, v5, kinds });
    // the Crystal's own figure (Chips...)
    const xt = await e(() => { const s = document.getElementById('vp2-xtal'), was = [s.value, document.getElementById('vp2-xtal-mhz').value, localStorage.getItem('spin2.xtalMHz')]; s.value = 'other'; s.dispatchEvent(new Event('change', { bubbles: true })); const p = document.getElementById('vp2-xtal-mhz').closest('.vp2-pop'); if (p) p.hidden = false; return was; });
    const kept = () => e(() => localStorage.getItem('spin2.xtalMHz'));
    const x1 = await typeIn('#vp2-xtal-mhz', '12.5', 'Enter'), k1 = await kept(), x2 = await typeIn('#vp2-xtal-mhz', '$14', 'Enter'), k2 = await kept(), said = await e(() => document.getElementById('bp-status').textContent), x3 = await typeIn('#vp2-xtal-mhz', 'zz', 'Enter'), k3 = await kept(), x4 = await typeIn('#vp2-xtal-mhz', '500', 'Enter'), k4 = await kept();
    await e(was => { const s = document.getElementById('vp2-xtal'), f = document.getElementById('vp2-xtal-mhz'); f.value = was[1]; f.classList.remove('bad'); f.title = ''; s.value = was[0]; s.dispatchEvent(new Event('change', { bubbles: true })); if (was[2] === null) localStorage.removeItem('spin2.xtalMHz'); else localStorage.setItem('spin2.xtalMHz', was[2]); const p = f.closest('.vp2-pop'); if (p) p.hidden = true; }, xt);
    check('lane 4, K - THE CRYSTAL\'S OWN FIGURE: 12.5 and $14 (twenty) are read and kept, and the status line says 20 MHz; zz, and 500 (a crystal is 1 to 64 MHz), stay in the box with a red edge and the reason, and what was kept before stays kept',
      x1.v === '12.5' && !x1.bad && k1 === '12.5' && x2.v === '$14' && !x2.bad && k2 === '$14' && /Crystal: 20 MHz/.test(said) && x3.v === 'zz' && x3.bad && k3 === '$14' && x4.v === '500' && x4.bad && /1 to 64/.test(x4.why) && k4 === '$14', { x1, k1, x2, k2, said: said.slice(0, 120), x3, k3, x4, k4 });
    // the SD card's sectors (the board memory panel), with a stand-in for the board: what was asked of it is counted
    const sd = await e(async () => { const nap = ms => new Promise(r => setTimeout(r, ms)), d = window.spin2download, own = Object.getOwnPropertyDescriptor(d, 'mem'), asked = [];
      const stand = { supported: true, sd: async (say, fn) => { await fn({ card: { sectors: 1 << 22 }, read: async (from, n) => { asked.push([from, n]); return new Uint8Array(512 * n); }, write: async () => {} }); throw new Error('stand-in'); } };
      Object.defineProperty(d, 'mem', { configurable: true, get: () => stand });
      const f = document.getElementById('mem-sd-from'), c = document.getElementById('mem-sd-count'), was = [f.value, c.value], rd = document.getElementById('mem-sd-rd'), info = document.getElementById('mem-sd-info'), out = {};
      const put = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      put(f, '$800'); put(c, '%11'); rd.click(); await nap(250); out.good = asked.slice(); out.goodMarks = [f.classList.contains('bad'), c.classList.contains('bad')];
      put(c, 'zz'); rd.click(); await nap(250); out.badCount = { asked: asked.length, bad: c.classList.contains('bad'), v: c.value, said: info.textContent };
      put(c, '3'); put(f, ''); rd.click(); await nap(250); out.noFrom = { asked: asked.length, bad: f.classList.contains('bad'), said: info.textContent };
      let picked = 0; const click0 = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () { if (this.type === 'file') picked++; else click0.call(this); };
      const sfp = window.showOpenFilePicker; if (sfp) window.showOpenFilePicker = async () => { picked++; throw new DOMException('x', 'AbortError'); };
      try { document.getElementById('mem-sd-wr').click(); await nap(250); } finally { HTMLInputElement.prototype.click = click0; if (sfp) window.showOpenFilePicker = sfp; }
      out.wr = { picked, said: info.textContent };
      put(f, was[0]); put(c, was[1]); info.textContent = ''; info.classList.remove('err'); if (own) Object.defineProperty(d, 'mem', own); else delete d.mem; return out; });
    check('lane 4, K - THE SD CARD\'S SECTORS (the board memory panel; the browser\'s number boxes before - an emptied one was taken for sector 0): $800 and %11 read sectors 2048, 3; a count that cannot be read, or no sector number, marks its box, says why and asks NOTHING of the card; "Write a file to the sectors" says so before it asks for a file; all three boxes are text fields',
      sd.good.length === 1 && sd.good[0][0] === 2048 && sd.good[0][1] === 3 && !sd.goodMarks[0] && !sd.goodMarks[1] && sd.badCount.asked === 1 && sd.badCount.bad && sd.badCount.v === 'zz' && /cannot be read/.test(sd.badCount.said) && sd.noFrom.asked === 1 && sd.noFrom.bad && /cannot be read/.test(sd.noFrom.said) && sd.wr.picked === 0 && /cannot be read/.test(sd.wr.said) && boxes.length === 3 && boxes.every(t => t === 'text'), { sd, boxes }); }
  {   // G: THE FIFO WINDOW STANDS STILL while a Spin2 program runs (the size survey: 12 sizes in three seconds, 820 x 632 and 560 x 361 by turns)
    await e(async ([n, t]) => { await spin2vp2.stop(); PropellerBench.open(n, t, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); }, ['lane4f.spin2', 'PUB go() | x\n  repeat\n    pintoggle(0)\n    x := qsin(100, x, 360)\n    waitus(50)\n']);
    await e(() => spin2vp2.simulate({})); await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.running, null, { timeout: 30000 }).catch(() => {}); await wait(1200);
    await e(() => document.getElementById('vp2-fifo').click());
    // (lane 6 saw this check fail once in a long run and pass alone: it took the queue to be on the screen 1.5 s after the window opened and at every frame
    // after - on a loaded machine the chip's reports are few and may catch the idle moment for seconds. It waits for the first queue now, and holds what the
    // mend is about: the window is never smaller than it was.)
    await pg.waitForFunction(() => { const f = document.getElementById('sy-fifo'); return f && f.classList.contains('fq-wide') && f.querySelector('.fq-pipe'); }, null, { timeout: 30000 }).catch(() => {}); await wait(1200);
    const fq = await e(async () => { const nap = ms => new Promise(r => setTimeout(r, ms)), f = document.getElementById('sy-fifo'), dock = document.getElementById('dock'), out = {};
      const watch = async (ms, what) => { let last = '', n = -1, pipe = 0, all = 0, less = 0, was = [0, 0]; const t0 = performance.now(); while (performance.now() - t0 < ms) { await new Promise(r => requestAnimationFrame(r)); const now = what(); if (now !== last) { n++; last = now; }
        const q = f.getBoundingClientRect(); if (Math.round(q.width) < was[0] || Math.round(q.height) < was[1]) less++; was = [Math.round(q.width), Math.round(q.height)]; all++; if (f.querySelector('.fq-pipe')) pipe++; } return { n, last, pipe, all, less }; };
      out.free = await watch(3500, () => { const q = f.getBoundingClientRect(); return Math.round(q.width) + 'x' + Math.round(q.height); });
      window.spin2dock.dock(f, true); await nap(1500); out.docked = await watch(2500, () => dock.clientWidth + ' ' + Math.round(f.getBoundingClientRect().width) + 'x' + Math.round(f.getBoundingClientRect().height)); window.spin2dock.dock(f, false); await nap(300);
      await spin2vp2.stop(); await nap(500); out.stopped = { size: Math.round(f.getBoundingClientRect().width) + 'x' + Math.round(f.getBoundingClientRect().height), state: f.querySelector('.ps-state').textContent };
      PropellerBench.open('lane4g.spin2', 'DAT org\nloop drvnot #0\n waitx ##2000\n jmp #loop\n', { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await nap(50); spin2vp2.simulate({}); await nap(1800);
      out.next = { w: Math.round(f.getBoundingClientRect().width), wide: f.classList.contains('fq-wide'), min: f.style.minHeight, cap: f.querySelector('.xs-cap').textContent.slice(0, 40) }; await spin2vp2.stop();
      const x = f.querySelector('.vp2-analog-head > button.x'); if (x) x.click(); return out; });
    check('lane 4, G - THE FIFO WINDOW STANDS STILL while a Spin2 program runs (its cog is in hub code and out of it all the time: the window was its queue, 820 wide, and its "idle" words, 560, by turns - 12 sizes in three seconds - and docked, the column went to and fro with it): once its queue has come, in 3.5 s it is never smaller than it was (it may grow, to the tallest queue) and it is 820 wide; docked, the same of the column and the window for 2.5 s; stopped, it keeps that size around the run\'s last instant; in the next run, a program that never uses the FIFO, the window has its own width again (560)',
      fq.free.n <= 2 && fq.free.less === 0 && /^820x/.test(fq.free.last) && fq.free.pipe > 0 && fq.docked.n <= 2 && fq.docked.less === 0 && /^820x/.test(fq.stopped.size) && +fq.stopped.size.split('x')[1] >= +fq.free.last.split('x')[1] && fq.next.w === 560 && !fq.next.wide && fq.next.min === '' && /Not set up/.test(fq.next.cap), fq); }
  {   // ... and docked on a 1366 x 768 page the FIFO is not wider than the column (the robot's walk, seed 6101: "aside#dock 832 in 827")
    await pg.setViewportSize({ width: 1366, height: 768 }); await wait(300);
    await e(async ([n, t]) => { await spin2vp2.stop(); PropellerBench.open(n, t, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); spin2vp2.simulate({}); }, ['lane4f.spin2', 'PUB go() | x\n  repeat\n    pintoggle(0)\n    x := qsin(100, x, 360)\n    waitus(50)\n']); await wait(1500);
    const fd = await e(async () => { const nap = ms => new Promise(r => setTimeout(r, ms)); document.getElementById('vp2-fifo').click(); await nap(900); const f = document.getElementById('sy-fifo'), dock = document.getElementById('dock'); window.spin2dock.dock(f, true); await nap(1600);
      const fr = f.getBoundingClientRect(), out = { col: dock.clientWidth, need: dock.scrollWidth, win: Math.round(fr.width), inner: f.scrollWidth - f.clientWidth, pipe: !!f.querySelector('.fq-pipe'), cut: [...f.querySelectorAll('.fq-pipe > *')].filter(x => x.getBoundingClientRect().right > fr.right).length };
      window.spin2dock.dock(f, false); await nap(200); const x = f.querySelector('.vp2-analog-head > button.x'); if (x) x.click(); await spin2vp2.stop(); return out; });
    await pg.setViewportSize({ width: 1920, height: 1080 }); await wait(300);
    check('lane 4 (the robot\'s walk) - DOCKED ON A 1366 x 768 PAGE THE FIFO IS NOT WIDER THAN THE COLUMN: the column does not scroll sideways (it did, 13 px: the queue\'s 820 px against the column\'s 60% of the page), nor does the window inside itself, and every long of the queue is whole',
      fd.pipe && fd.need <= fd.col && fd.inner <= 0 && fd.cut === 0 && fd.win <= fd.col, fd); }
  {   // the words: after Stop no chip window says "live"
    await e(async ([n, t]) => { await spin2vp2.stop(); PropellerBench.open(n, t, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); spin2vp2.simulate({}); }, ['lane4f.spin2', 'PUB go() | x\n  repeat\n    pintoggle(0)\n    x := qsin(100, x, 360)\n    waitus(50)\n']); await wait(1500);
    const sw = await e(async () => { const nap = ms => new Promise(r => setTimeout(r, ms)), ids = ['vp2-fifo', 'vp2-hub', 'vp2-mem', 'vp2-pinmap', 'vp2-events'], out = {}; for (const id of ids) { document.getElementById(id).click(); await nap(250); } await nap(700);
      const words = () => [...document.querySelectorAll('.sc-state.ps-state')].filter(x => x.ownerDocument === document && x.getBoundingClientRect().width > 0).map(x => x.textContent);
      out.run = words(); let blink = 0; const mo = new MutationObserver(() => { blink += words().filter(t => t === 'stopped').length; });      // (the open windows' words: a shut window keeps its last one) for (const x of document.querySelectorAll('.sc-state.ps-state')) mo.observe(x, { childList: true, characterData: true, subtree: true });
      document.getElementById('vp2-restart').click(); await nap(1800); mo.disconnect(); out.blink = blink; out.again = words();      // (Restart is a stop and a run at once)
      await spin2vp2.stop(); await nap(900); out.stop = words(); out.look = [...new Set([...document.querySelectorAll('.sc-state.ps-state')].filter(x => x.ownerDocument === document && x.getBoundingClientRect().width > 0).map(x => x.className))];
      for (const w of document.querySelectorAll('.sy-win')) { const x = w.querySelector('.vp2-analog-head > button.x'); if (x && !w.hidden && w.ownerDocument === document) x.click(); } return out; });
    check('lane 4, the words - AFTER STOP NO CHIP WINDOW SAYS "live" (15 of the Virtual P2\'s windows and 6 of the P1\'s did, green, under a stopped chip): five windows open and live; stopped, each says "stopped" in the "no run" look and keeps the run\'s last moment; Restart - a stop and a run at once - never shows the word',
      sw.run.length >= 5 && sw.run.every(t => t === 'live') && sw.blink === 0 && sw.again.every(t => t === 'live') && sw.stop.length === sw.run.length && sw.stop.every(t => t === 'stopped') && sw.look.length === 1 && sw.look[0] === 'sc-state ps-state', sw); }
  {   // the newcomer's stopper 8 (lane 1's cure): in a pane too narrow for 32 circles the pins' rows wrap; and the trace's times do not run together
    const pinsOf = async (name, text, first) => { await pg.setViewportSize({ width: 1366, height: 768 }); await wait(300);
      await e(async ([n, t]) => { await spin2vp2.stop(); PropellerBench.open(n, t, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); spin2vp2.simulate({}); }, [name, text]); await wait(1600);
      const look = () => e(() => { const c = document.getElementById('vp2-pins'), r = c.getBoundingClientRect(), g = spin2vp2.pinGeom(); return { w: Math.round(r.width), h: Math.round(r.height), per: g.per, cell: Math.round(g.cell * 10) / 10, rowH: g.rowH, axis: g.axis && { every: g.axis.every, room: g.axis.gap * g.axis.every >= g.axis.need } }; });
      const wide = await look();
      // (v264: the debug view is beside the code now - what makes the pins' pane narrow is the Terminal at its right and the docked windows)
      await e(() => { window.__l4term = document.querySelector('.vp2-side').offsetWidth === 0; if (window.__l4term) document.getElementById('vp2-term').click(); });
      await e(async () => { const nap = ms => new Promise(r => setTimeout(r, ms)); for (const id of ['vp2-scope', 'vp2-breadboard']) { document.getElementById(id).click(); await nap(700); } for (const w of document.querySelectorAll('#sc-win, .bb-win')) if (!w.hidden && w.ownerDocument === document && !w.classList.contains('docked')) window.spin2dock.dock(w, true); await nap(700); { const pb = [...document.querySelectorAll('#ctl-row button, #vp2 button')].find(x => x.textContent.trim() === 'Pause' && x.getBoundingClientRect().width > 0); if (pb) pb.click(); } await nap(1000); });
      const narrow = await look(), where = [];
      for (const p of [first, 15, 16, 31]) { const at = await e(p => { const c = document.getElementById('vp2-pins'), r = c.getBoundingClientRect(), g = spin2vp2.pinGeom(), x = r.left + g.x0 + (p % g.per + 0.5) * g.cell, y = r.top + g.y0 + Math.floor(p / g.per) * g.rowH + g.cell / 2; return { x, y, in: x < r.right && y < r.bottom && x < innerWidth }; }, p);
        await pg.mouse.click(at.x, at.y, { button: 'right' }); await wait(200); where.push([p, at.in, await e(() => { const b = document.querySelector('.vp2-source'), m = b && /P(\d+)/.exec(b.textContent); return m ? +m[1] : null; })]); await pg.keyboard.press('Escape'); await wait(120); }
      await e(() => { if (window.__l4term) document.getElementById('vp2-term').click(); });
      await e(async () => { await spin2vp2.stop(); for (const w of document.querySelectorAll('#sc-win, .bb-win')) if (!w.hidden && w.ownerDocument === document) { window.spin2dock.dock(w, false); const x = w.querySelector('.vp2-analog-head > button.x, button.x'); if (x) x.click(); } });
      await pg.setViewportSize({ width: 1920, height: 1080 }); await wait(300); return { wide, narrow, where }; };
    const p2 = await pinsOf('lane4p.spin2', 'PUB go() | x\n  repeat\n    pintoggle(56)\n    x++\n    waitms(100)\n', 56);
    const p1 = await pinsOf('lane4p.spin', 'PUB go | x\n  dira[16]~~\n  repeat\n    !outa[16]\n    x++\n    waitcnt(clkfreq / 10 + cnt)\n', 0);
    const fits = r => r.narrow.w < 424 && r.narrow.per === 16 && 34 + 16 * r.narrow.cell <= r.narrow.w && r.where.every(([p, inn, got]) => inn && got === p);
    check('lane 4, the newcomer\'s stopper 8 - IN A NARROW PANE THE PINS\' ROWS WRAP (paused at 1366 x 768 with the Scope and the Breadboard docked the pane is about 249 px: the rows showed P0..P14 and P32..P46, the rest cut): where 32 fit the strip is as it was (32 a row, running); in the narrow pane a row holds 16 - four rows on the P2, two on the P1 - every circle on the pane, and a right click on P56 (the P2), P15, P16 and P31 at its place opens that pin\'s box',
      p2.wide.per === 32 && p1.wide.per === 32 && fits(p2) && fits(p1) && p2.narrow.h === Math.round(6 + 4 * p2.narrow.rowH + 2) && p1.narrow.h === Math.round(6 + 2 * p1.narrow.rowH + 2), { p2, p1 });
    check('lane 4 - IN THE NARROW PANE THE TRACE\'S TIMES DO NOT RUN INTO ONE ANOTHER (they read "-3.64 s-2.91 s-2.18 s-1.46 s-728 ms now" as one word): a time at every second line where there is room, as it was (the wide pane); at every fourth or at the ends where there is not - and room for each',
      !!p2.wide.axis && p2.wide.axis.every === 2 && p2.wide.axis.room && !!p2.narrow.axis && p2.narrow.axis.every > 2 && p2.narrow.axis.room, { wide: p2.wide.axis, narrow: p2.narrow.axis }); }
  {   // the robot's resize survey: a window hidden with its chip's side while the page is made smaller comes back within reach
    await e(async ([n, t]) => { await spin2vp2.stop(); PropellerBench.open(n, t, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); spin2vp2.simulate({}); }, ['lane4f.spin2', 'PUB go() | x\n  repeat\n    pintoggle(0)\n    x := qsin(100, x, 360)\n    waitus(50)\n']); await wait(1500);
    await e(async () => { const nap = ms => new Promise(r => setTimeout(r, ms)); for (const id of ['vp2-hub', 'vp2-events']) { document.getElementById(id).click(); await nap(500); } const h = document.getElementById('sy-hub'), v = document.getElementById('sy-events'); h.style.left = (innerWidth - h.offsetWidth - 8) + 'px'; h.style.top = '300px'; h.style.right = 'auto'; v.style.left = (innerWidth - 70) + 'px'; v.style.top = '200px'; v.style.right = 'auto'; await nap(300); });
    const cap = () => e(() => { const c = [...document.querySelectorAll('#toolbar span.cap')].find(c => /VIRTUAL/.test(c.textContent)), q = c.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2, off: c.classList.contains('off') }; });
    const at = () => e(() => ['sy-hub', 'sy-events'].map(id => { const w = document.getElementById(id), r = w.getBoundingClientRect(), hd = w.querySelector('.vp2-analog-head').getBoundingClientRect(); return { id, shown: r.width > 0, left: Math.round(r.left), right: Math.round(r.right), bar: Math.round(Math.min(hd.right, innerWidth) - Math.max(hd.left, 0)), on: Math.round(Math.min(r.right, innerWidth) - Math.max(r.left, 0)), top: Math.round(r.top) }; }));
    const c0 = await cap(); await pg.mouse.click(c0.x, c0.y); await wait(400); const away = await at();
    await pg.setViewportSize({ width: 1366, height: 640 }); await wait(500); const c1 = await cap(); await pg.mouse.click(c1.x, c1.y); await wait(700); const back = await at();
    await e(() => { for (const id of ['sy-hub', 'sy-events']) { const x = document.getElementById(id).querySelector('.vp2-analog-head > button.x'); if (x) x.click(); } return spin2vp2.stop(); }); await pg.setViewportSize({ width: 1920, height: 1080 }); await wait(300);
    check('lane 4 (the robot\'s resize survey: 16 of the Virtual P2\'s windows and 7 of the P1\'s came back out of reach) - A WINDOW HIDDEN WITH ITS CHIP\'S SIDE WHILE THE PAGE IS MADE SMALLER COMES BACK WITHIN REACH: the Hub whole at the right edge of a 1920 px page and Events parked part-way off it, the VIRTUAL cap pressed (both go), the page made 1366 x 640, the cap pressed again - the Hub is whole on the page, Events has 60 px of itself on it (a drag\'s limit; 40 px of its title bar or more), both under the page\'s bottom edge by their title bars',
      away.every(w => !w.shown) && back.every(w => w.shown && w.top <= 600) && back[0].right <= 1366 && back[0].left >= 0 && back[1].on >= 59 && back[1].bar >= 40, { away, back }); }
  {   // K, the Scope's pin field once more (the robot, three batches): a name that is no node of this run
    await e(async ([n, t]) => { await spin2vp2.stop(); PropellerBench.open(n, t, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); spin2vp2.simulate({}); }, ['lane4f.spin2', 'PUB go() | x\n  repeat\n    pintoggle(0)\n    x := qsin(100, x, 360)\n    waitus(50)\n']); await wait(1500);
    await e(() => { const w = document.getElementById('sc-win'); if (!w || w.hidden) document.getElementById('vp2-scope').click(); }); await wait(900);
    const F = '#sc-win .sc-row[data-i="0"] .sc-pin', pinNow = () => e(() => spin2scope.config.ch[0].pin), fld = () => e(sel => { const f = document.querySelector(sel); return { v: f.value, bad: f.classList.contains('bad'), why: f.title || '', here: document.activeElement === f }; }, F);
    const setTo = async (text, key) => { await e(sel => { const f = document.querySelector(sel); f.focus(); f.select(); }, F); await pg.keyboard.type(text); if (key) await pg.keyboard.press(key); await wait(150); return fld(); };
    await setTo('3', 'Enter'); const p0 = await pinNow(), z1 = await setTo('zz', 'Enter'), p1 = await pinNow(); await pg.keyboard.press('Escape'); await wait(150); const z2 = await fld(), g1 = await setTo('gnd', 'Enter'), p2 = await pinNow();
    await setTo('0', 'Enter'); await e(async () => { const w = document.getElementById('sc-win'), x = w && w.querySelector('.vp2-analog-head > button.x, button.x'); if (x) x.click(); await spin2vp2.stop(); });
    check('lane 4, K - THE SCOPE\'S PIN FIELD, A NAME THAT IS NO NODE OF THIS RUN (the robot, three batches: "zz stays in the box with no red edge and no word" - without a breadboard any name was kept): zz and Enter stays in the box, red, with the reason, the keyboard still there, and the channel keeps its pin; Esc shows the pin again; GND, which every run has, is taken',
      p0 === 3 && z1.v === 'zz' && z1.bad && /No pin or node/.test(z1.why) && z1.here && p1 === 3 && !z2.bad && /3/.test(z2.v) && !g1.bad && String(p2).toLowerCase() === 'gnd', { p0, z1, p1, z2, g1, p2 }); }
  {   // his word of 26 Dec 01:20 (STYLE-GUIDE 11, rule 20), the dock's part: "into view" is under a held window's foot; and a docked window brought forward comes into view
    await pg.setViewportSize({ width: 1366, height: 768 }); await wait(300);
    await e(async ([n, t]) => { await spin2vp2.stop(); PropellerBench.open(n, t, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); spin2vp2.simulate({}); }, ['lane4f.spin2', 'PUB go() | x\n  repeat\n    pintoggle(0)\n    x := qsin(100, x, 360)\n    waitus(50)\n']); await wait(1500);
    const dk = () => e(() => { const d = document.getElementById('dock'), dr = d.getBoundingClientRect(), o = { h: Math.round(dr.height), scroll: Math.round(d.scrollTop) }; for (const c of d.children) if (!c.hidden && c.getBoundingClientRect().height) o[c.id] = [Math.round(c.getBoundingClientRect().top - dr.top), Math.round(c.getBoundingClientRect().bottom - dr.top)]; return o; });
    const dockIt = id => e(async id => { const nap = ms => new Promise(r => setTimeout(r, ms)); document.getElementById(id).click(); await nap(700); const w = [...document.querySelectorAll('.sy-win, #sc-win')].find(w => !w.hidden && !w.classList.contains('docked') && w.ownerDocument === document); if (w) window.spin2dock.dock(w, true); await nap(900); }, id);
    await dockIt('vp2-cordic'); await dockIt('vp2-scope'); await dockIt('vp2-mem'); const plain = await dk();      // (no window held: as it was - the last one docked whole at the column's foot)
    await pg.click('#vp2-scope'); await wait(900); const fwd = await dk();                                         // (the Scope's button again: brought forward)
    await pg.click('#vp2-mem'); await wait(1100); const fwd2 = await dk();                                          // (Memory is written anew at the press: 74 px high for a frame)
    // CORDIC stands for the guide: held at the column's top, as lane 6's rule will hold Getting Started
    await e(() => { const g = document.getElementById('sy-cordic'); g.style.position = 'sticky'; g.style.top = '0px'; g.style.zIndex = '5'; document.getElementById('dock').scrollTop = 0; }); await wait(300);
    await pg.click('#vp2-mem'); await wait(1100); const held1 = await dk(); await pg.click('#vp2-scope'); await wait(900); const held2 = await dk();
    await e(() => document.getElementById('sy-mem').querySelector('.vp2-analog-head > button.x').click()); await wait(300); await pg.click('#vp2-mem'); await wait(1300); const held3 = await dk();      // (shut and opened again in the column)
    await e(async () => { const g = document.getElementById('sy-cordic'); g.style.position = ''; g.style.top = ''; g.style.zIndex = ''; for (const id of ['sy-cordic', 'sc-win', 'sy-mem']) { const w = document.getElementById(id); window.spin2dock.dock(w, false); const x = w.querySelector('.vp2-analog-head > button.x, button.x'); if (x) x.click(); } await spin2vp2.stop(); });
    await pg.setViewportSize({ width: 1920, height: 1080 }); await wait(300);
    const foot = h => h['sy-cordic'][1], seen = (h, id, top) => h[id][0] >= top - 1 && (h[id][1] <= h.h || h[id][0] <= top + 12);      // (whole in the room under `top`, or beginning right there when it is taller than the room)
    check('lane 4, A DOCKED WINDOW BROUGHT FORWARD COMES INTO VIEW (its Tools button pressed again: it was given a z-index and stayed where it was, out of sight): three windows docked at 1366 x 768, the column scrolled to the last - the Scope\'s button brings the Scope to the column\'s top, Memory\'s brings Memory whole to its foot, though Memory is written anew at the press (74 px high for a frame, when the column was scrolled)',
      plain['sy-mem'][1] <= plain.h && plain['sc-win'][0] < 0 && fwd['sc-win'][0] >= 0 && fwd['sc-win'][0] <= 12 && fwd2['sy-mem'][0] >= 0 && fwd2['sy-mem'][1] <= fwd2.h, { plain, fwd, fwd2 });
    check('lane 4, HIS WORD OF 26 DEC 01:20 (rule 20), THE DOCK\'S PART - "INTO VIEW" IS UNDER THE HELD WINDOW\'S FOOT, NOT UNDER THE COLUMN\'S TOP: with a window held at the column\'s top (position: sticky, as Getting Started will be; CORDIC stands for it here) Memory brought forward, the Scope brought forward, and Memory shut and opened again in the column each come to stand under its foot - none begins behind it',
      held1['sy-cordic'][0] <= 8 && seen(held1, 'sy-mem', foot(held1)) && seen(held2, 'sc-win', foot(held2)) && held2['sc-win'][0] <= foot(held2) + 12 && seen(held3, 'sy-mem', foot(held3)), { held1, held2, held3 }); }
  {   // G: the Hub's clock line does not wrap by its digits (past 100,000,000 clocks the window was 558 and 570 px high by turns)
    await e(async ([n, t]) => { await spin2vp2.stop(); PropellerBench.open(n, t, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); spin2vp2.simulate({}); }, ['lane4h.spin2', 'PUB go() | x\n  repeat\n    pintoggle(0)\n    x++\n    waitms(100)\n']); await wait(1200);
    await e(() => document.getElementById('vp2-hub').click()); await pg.waitForFunction(() => { const line = [...document.querySelectorAll('#sy-hub .xs-bs')].find(x => /^clock /.test(x.textContent)), one = line && (line.querySelector('.xs-nw') || line); return !!one && +one.textContent.split(', ')[0].replace(/\D/g, '') > 104000000; }, null, { timeout: 60000 }).catch(() => {});      // (the clock's own line: the seconds follow it without a space in the window's text)
    const hb = await e(async () => { const w = document.getElementById('sy-hub'), line = [...w.querySelectorAll('.xs-bs')].find(x => /^clock /.test(x.textContent)), box = line.closest('.xs-box'), hs = new Set(); const t0 = performance.now();
      while (performance.now() - t0 < 2500) { await new Promise(r => requestAnimationFrame(r)); hs.add(Math.round(w.getBoundingClientRect().height) + '/' + Math.round(line.getBoundingClientRect().height)); }
      const out = { hs: [...hs], spans: [...line.querySelectorAll('.xs-nw')].map(x => getComputedStyle(x).whiteSpace + ' ' + x.textContent.replace(/[\d,.]+/, 'N')), cut: box.scrollWidth - box.clientWidth, clock: +(line.querySelector('.xs-nw') || line).textContent.split(', ')[0].replace(/\D/g, '') };
      w.querySelector('.vp2-analog-head > button.x').click(); await spin2vp2.stop(); return out; });
    check('lane 4, G - THE HUB\'S CLOCK LINE DOES NOT WRAP BY ITS DIGITS (past 100,000,000 clocks - five seconds at 20 MHz - "clock 159,760,001, 7.988000 s" took two lines or three as the digits fell, and the window was 558 and 570 px high by turns, six times in three seconds): past that count the window and the line keep one height for 2.5 s; the clock and the seconds are a line each that cannot wrap; the box is as wide as they need',
      hb.clock > 104000000 && hb.hs.length === 1 && hb.spans.length === 2 && hb.spans.every(t => /^nowrap /.test(t)) && /^nowrap clock N$/.test(hb.spans[0]) && hb.cut <= 0, hb); }
  {   // his word of 26 Dec 01:58 (STYLE-GUIDE 11, rule 21), the Tools list: while a Virtual run lives it is the RUN's chip's (lane 6's mark, body[data-vchip])
    const tl = () => e(() => { const t = document.getElementById('vp2-tools'), vis = x => getComputedStyle(x).display !== 'none'; return { head: [...t.querySelectorAll('.vp2-tools-h span')].filter(vis).map(x => x.textContent).join(''), p2: [...t.querySelectorAll('.v-p2-only')].filter(vis).length, p1: [...t.querySelectorAll('.v-p1-only')].filter(vis).length, old: t.querySelectorAll('.p1-only, .p2-only').length, chip: document.body.dataset.chip, vchip: document.body.dataset.vchip || null }; });
    const SRC = { p2: 'PUB go() | x\n  repeat\n    pintoggle(56)\n    x++\n    waitms(100)\n', p1: 'PUB go | x\n  dira[16]~~\n  repeat\n    !outa[16]\n    x++\n    waitcnt(clkfreq / 10 + cnt)\n' }, EXT = { p2: '.spin2', p1: '.spin' };
    const top = (n, t) => e(async ([n, t]) => { PropellerBench.open(n, t, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); }, [n, t]);
    const is = { p2: r => r.head === 'VIRTUAL P2' && r.p2 === 18 /* (v264-pre5: "Serial from other pins" is both chips' now - it was the nineteenth) */ && r.p1 === 0 && r.vchip === 'p2', p1: r => r.head === 'VIRTUAL P1' && r.p1 === 7 && r.p2 === 0 && r.vchip === 'p1' }, got = [], bad = [];
    for (const run of ['p2', 'p1']) for (const door of ['New', 'Open', 'double click']) { const oth = run === 'p2' ? 'p1' : 'p2', mine = 'lane4r' + EXT[run], other = 'lane4' + door[0].toLowerCase() + run + EXT[oth];
      await e(() => spin2vp2.stop()); await top(mine, SRC[run]); await wait(300); const none0 = await tl();                      // (no run: the top file's chip)
      await e(() => spin2vp2.simulate({})); await wait(1700); const alive = await tl();
      if (door === 'New') { await pg.click('#tbm-file .tb-menu-btn'); await wait(120); await pg.click(`#tbm-file [data-cmd="${oth === 'p1' ? 'newP1' : 'newP2'}"]`); }
      else if (door === 'Open') await e(([n, t]) => PropellerBench.open(n, t, { top: true }), [other, SRC[oth]]);
      else { await e(([n, t]) => PropellerBench.open(n, t, { top: false }), [other, SRC[oth]]); await wait(300); await pg.dblclick(`#tabs .tab:has-text("${other}") .tab-name`); }
      await wait(900); const over = await tl(); await e(() => spin2vp2.stop()); await wait(1300); const ended = await tl();
      const ok = none0.old === 0 && is[run](none0) && none0.chip === run && is[run](alive) && over.chip === oth && is[run](over) && is[oth](ended) && ended.chip === oth;
      got.push(run + ' run, ' + door + ': ' + (ok ? 'ok' : 'NOT')); if (!ok) bad.push({ run, door, none0, alive, over, ended }); }
    await e(() => spin2vp2.stop());
    check('lane 4, HIS WORD OF 26 DEC 01:58 (rule 21), THE TOOLS LIST - WHILE A VIRTUAL RUN LIVES IT IS THE RUN\'S CHIP\'S, whatever becomes the top file (it turned to "VIRTUAL P1 TOOLS" - Load EEPROM, Counters..., Video... - over a P2\'s run when a .spin was made the top file): a P2 run and a .spin made top, a P1 run and a .spin2 made top, each by File > New, by Open and by a tab\'s double click (six cases) - the run\'s heading and its rows stay (19 for the P2, 7 for the P1) though body[data-chip] has turned; the run stopped, the list is the top file\'s chip\'s; and with no run it follows the top file, as before. By lane 6\'s mark body[data-vchip]; none of the list\'s 26 places is left on the top file\'s chip',
      bad.length === 0 && got.length === 6, { got, bad }); }
  check('lane 4: no page error', errs.length === 0, errs);
  await e(k => { localStorage.clear(); for (const [a, b] of JSON.parse(k)) localStorage.setItem(a, b); }, kept0);
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1920, height: 1080 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2400))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
