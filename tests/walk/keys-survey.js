// LANE 7: THE KEYS SURVEY (STYLE-GUIDE 11, rules J and K).
// J, THE KEYBOARD WORKS ALONE - for every window and every part of the page (the scenes of tests/walk/lib.js):
//   reach     every button, switch, field, drop-down, tab and link that the mouse can press: can it take the keyboard's
//             focus (tabindex 0 or a native control; focus() makes it the active element)
//   order     Tab goes through a window in the order it is read: the tabbable controls in the order Tab visits them
//             (the document's order) against their places on the screen (rows from the top, each from the left)
//   visible   focus can be seen: the control's outline, edge, shadow or ground differs when the keyboard is on it
//   boxes     the app's own boxes (benchAsk, benchAskText): the main button answers Enter, Esc cancels, Tab stays in
//             the box, and focus goes back where it was; the top bar's menus: Enter opens, the arrows move, Esc shuts
// K, IT FORGIVES WHAT IS TYPED - for every field that takes a number:
//   forms     $5, 0x5, 5, %101, $0_5 and " 5 " typed with the real keyboard and Enter: all six must be read as the same
//             number (what the field shows afterwards is read back with a forgiving reader)
//   rubbish   zz and Enter: the box's edge turns red and what was typed stays ("it is not thrown away")
//   and the Values box over a name in the code (the editor's own field) the same way.
// Every field is put back as it was found.
//     node tests/walk/keys-survey.js [p2] [p1] [real] [--only WORD] [J|K]     -> tests/walk/out/keys-<chip>.json and pictures
const path = require('path'), fs = require('fs'), W = require('./lib');
const args = process.argv.slice(2), chips = args.filter(a => /^(p2|p1|real)$/.test(a)), ONLY = args.includes('--only') ? (args[args.indexOf('--only') + 1] || '').toLowerCase() : '', RULE = args.find(a => /^[JK]$/.test(a));
const few = (a, n = 5) => a.slice(0, n).join('; ') + (a.length > n ? ` ... (${a.length} in all)` : '');
const num = v => { const t = String(v == null ? '' : v).trim().replace(/[_\s,]/g, ''); let m; if ((m = /^\$([0-9a-f]+)$/i.exec(t))) return parseInt(m[1], 16); if ((m = /^0x([0-9a-f]+)$/i.exec(t))) return parseInt(m[1], 16); if ((m = /^%([01]+)$/.exec(t))) return parseInt(m[1], 2); if (/^-?\d+(\.\d+)?$/.test(t)) return parseFloat(t); return NaN; };
const FORMS = [['$5', '$ hex'], ['0x5', '0x hex'], ['5', 'decimal'], ['%101', '% binary'], ['$0_5', 'hex with an underscore'], [' 5 ', 'decimal with spaces']];
(async () => {
  for (const chip of chips.length ? chips : ['p2', 'p1', 'real']) {
    const rows = [], fields = [], dir = path.join(W.OUT, 'keys-' + chip); fs.mkdirSync(dir, { recursive: true });
    const S = await W.open({ chip }), st = await W.start(S), { page, ev } = S, slow = chip === 'real', wait = ms => page.waitForTimeout(ms); console.log(`\n== ${chip}: ${JSON.stringify(st)}`);
    let nPic = 0; const seen = new Set(), seenWin = new Map();
    const add = async (lane, win, rule, what, ok, fault, clip) => { const r = { lane, win, rule, what, fault: ok ? '' : String(fault || 'fails') }; if (!ok && clip !== false) { r.pic = `keys-${chip}-${String(++nPic).padStart(2, '0')}.png`; await W.shot(S, path.join(dir, r.pic), clip || undefined); } rows.push(r); console.log(`  ${ok ? 'ok  ' : 'FAIL'} [${lane}] ${rule} ${win}: ${what}${ok ? '' : '  ->  ' + r.fault}`); };
    const clipOf = win => ev(win => { const r = __walk.regions().find(r => r.name === win); if (!r) return null; const q = r.root.getBoundingClientRect(); return { x: q.left - 4, y: q.top - 4, width: q.width + 8, height: q.height + 8 }; }, win);
    // every control shown now (kept in the page as window.__kc, no mark is put on the app's own elements)
    const collect = () => ev(() => { const SEL = 'button, input:not([type=hidden]), select, textarea, a[href], summary, [tabindex], [role=button], [role=tab], [role=switch], [role=menuitem], [role=checkbox], [data-cmd], [data-sw], [contenteditable=true]';
      const els = [...document.querySelectorAll(SEL)].filter(el => __walk.vis(el) && el.type !== 'file' && !el.classList.contains('s2e-input')); window.__kc = els;
      const sty = el => { const s = getComputedStyle(el); return [s.outlineStyle, s.outlineWidth, s.outlineColor, s.boxShadow, s.borderTopColor, s.borderBottomColor, s.backgroundColor, s.color, s.textDecorationLine].join('|'); }; window.__ksty = sty;
      return window.__kcInfo = els.map((el, k) => { const r = el.getBoundingClientRect(), reg = __walk.regionOf(el), inField = /INPUT|SELECT|TEXTAREA/.test(el.tagName);
        const t = (el.getAttribute('aria-label') || (inField ? el.title || el.placeholder || el.id || el.type : el.textContent) || '').replace(/\s+/g, ' ').trim().slice(0, 30) || (el.title || '').slice(0, 30);
        const lab = inField && el.closest('label') ? el.closest('label').textContent.replace(/\s+/g, ' ').trim().slice(0, 24) : '';
        return { k, win: reg.name, lane: reg.lane, what: __walk.say(el), text: lab || t, tag: el.tagName, type: (el.type || '').toLowerCase(), tab: el.tabIndex, native: el.matches('button, input, select, textarea, a[href], summary'), off: el.disabled === true || el.classList.contains('na') || el.getAttribute('aria-disabled') === 'true', x: r.left, y: r.top, w: r.width, h: r.height, onPage: r.bottom > 1 && r.top < innerHeight - 1 && r.right > 1 && r.left < innerWidth - 1, value: inField ? String(el.value) : '', ro: !!el.readOnly, title: el.title || '', ph: el.placeholder || '', id: el.id || '', base: (() => { if (document.activeElement !== el) return sty(el); el.blur(); const b = sty(el); el.focus({ preventScroll: true }); return b; })(), role: el.getAttribute('role') || '', plain: !el.matches('button, input, select, textarea, a[href], summary, [role], [data-cmd], [data-sw], [contenteditable=true]') && !__walk.own(el).filter(k => k !== 'mousedown').length, big: r.width * r.height > 40000, inner: !!el.parentElement.closest('button, a[href], label') && !inField }; }); });
    const focusOn = k => ev(k => { const el = window.__kc[k]; if (!el || !el.isConnected) return null; try { el.focus({ preventScroll: true, focusVisible: true }); } catch (e) {} const got = document.activeElement === el, now = window.__ksty(el), fv = el.matches(':focus-visible'); try { el.blur(); } catch (e) {} return { got, now, fv }; }, k);

    // ── J in one window: reach, order, visible ──
    const judgeJ = async (winName, list) => { const lane = list[0].lane, clip = await clipOf(winName);
      const ctl = list.filter(c => !c.off && !c.inner && c.onPage && c.w > 3 && c.h > 3 && !(c.plain && c.tab < 0) && !(c.big && !c.native && c.tab < 0)); if (!ctl.length) return;      // (a whole window or list that listens for presses and is no Tab stop is no control)
      const noReach = [], unseen = []; await page.keyboard.press('Shift');                    // (a key press: the browser now shows focus as it does for the keyboard)
      for (const c of ctl) { const f = await focusOn(c.k); if (!f) continue; c.got = f.got && c.tab >= 0; if (!c.got) { noReach.push(c); continue; } if (f.now === c.base) unseen.push(c); }
      const say = c => c.plain && c.big ? `the ${c.what.replace(/^(\w+)(#[\w-]+)?.*$/, '$1$2')} itself (a Tab stop: a whole window or list)` : `${c.what.replace(/^(\w+)(#[\w-]+)?.*$/, '$1$2')} "${c.text}"`;
      const fld = noReach.filter(c => /INPUT|SELECT|TEXTAREA/.test(c.tag)), oth = noReach.filter(c => !/INPUT|SELECT|TEXTAREA/.test(c.tag));
      await add(lane, winName, 'J', `${winName}: each of its ${ctl.length} controls (buttons, switches, fields, drop-downs) can take the keyboard's focus`, !noReach.length, `${noReach.length} cannot (${fld.length} fields, ${oth.length} others): ${few(noReach.map(say), 8)}`, clip);
      const reach = ctl.filter(c => c.got);
      if (reach.length) await add(lane, winName, 'J', `${winName}: focus is visible on each of the ${reach.length} controls the keyboard reaches (STYLE-GUIDE 1: an outline of 1 px)`, !unseen.length, `${unseen.length} look the same with focus as without: ${few(unseen.map(say), 8)}`, clip);
      // the order: Tab goes by the document's order (a positive tabindex first); read: rows from the top, each from the left
      const pos = reach.filter(c => c.tab > 0); if (pos.length) await add(lane, winName, 'J', `${winName}: no control has a tabindex above 0 (it would be visited before everything else)`, false, few(pos.map(c => say(c) + ' tabindex ' + c.tab)), clip);
      const inv = []; for (let i = 0; i + 1 < reach.length; i++) { const a = reach[i], b = reach[i + 1], ov = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y), sameRow = ov > 0.5 * Math.min(a.h, b.h);
        const otherCol = b.x >= a.x + a.w - 1 || b.x + b.w <= a.x + 1;                         // (from the foot of one column to the head of the next: read so)
        if (a.plain && a.big || b.plain && b.big) continue;
        if (sameRow ? b.x + b.w / 2 < a.x - 1 : b.y + b.h / 2 < a.y - 1 && !otherCol) inv.push(`after ${say(a)} comes ${say(b)}, which is ${sameRow ? 'to its left' : 'above it'}`); }
      if (reach.length > 1) await add(lane, winName, 'J', `${winName}: Tab goes through its ${reach.length} controls in the order they are read (rows from the top, each from the left)`, !inv.length, `${inv.length} steps go backwards: ${few(inv, 3)}`, clip);
    };

    // ── K: one field ──
    const readF = k => ev(k => { let el = window.__kc[k]; const o = window.__kcInfo[k]; if (!el || !el.isConnected) { el = [...document.querySelectorAll(o.tag)].find(e => __walk.vis(e) && (o.id ? e.id === o.id : __walk.say(e) === o.what && Math.abs(e.getBoundingClientRect().left - o.x) < 4 && Math.abs(e.getBoundingClientRect().top - o.y) < 4)); if (el) window.__kc[k] = el; } if (!el || !__walk.vis(el)) return null;
      const s = getComputedStyle(el), rgb = c => (/rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c) || []).slice(1).map(Number), red = c => { const q = rgb(c); return q.length === 3 && q[0] > 150 && q[1] < 125 && q[2] < 135; }, r = el.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { value: el.value, red: red(s.borderTopColor) || (s.outlineStyle !== 'none' && red(s.outlineColor)) || /(^|[\s-])(bad|err|error|invalid|wrong)([\s-]|$)/.test(String(el.className)) || red(s.color), title: el.title || '', x: r.left + r.width / 2, y: r.top + r.height / 2, free: !!h && (h === el || el.contains(h)), valid: el.validity ? el.validity.valid : true, active: document.activeElement === el }; }, k);
    const typeIn = async (k, text, end = 'Enter') => { const f = await readF(k); if (!f || !f.free) return null; await page.mouse.click(f.x, f.y); await wait(40); await page.keyboard.press('Control+a'); await page.keyboard.type(text); await wait(30); await page.keyboard.press(end); await wait(slow ? 700 : 280); return readF(k); };
    const isNumber = c => c.tag === 'INPUT' && /^(text|number|search|tel|)$/.test(c.type) && !c.ro && !c.off && !/find|replace|kb-|filter|search|s2e|term|typed|ai-|comment|name|ask|path|file/i.test(c.what + ' ' + c.id) && (c.type === 'number' || /^\s*[-$%]?[0-9A-Fa-f_.x]*\d[0-9A-Fa-f_.]*\s*$/.test(c.value) || /hex|decimal|address|number|\$|\bpin\b|\bcog\b|Hz|baud|sector|value|clock|sample|volt|bytes|count/i.test(c.title + ' ' + c.ph));
    // one field: first 3 is typed (a number every field takes), then the form - so that a form that is IGNORED (the 3 stays) is told from one that is read
    const judgeK = async c => { const clip = await clipOf(c.win), name = `${c.win}: the field ${c.what.replace(/^(\w+)(#[\w-]+)?.*$/, '$1$2')} "${c.text}"${c.type === 'number' ? ' (a number box of the browser)' : ''}`, v0 = c.value;
      const f0 = await readF(c.k); if (!f0 || !f0.free) { fields.push({ win: c.win, what: c.what, text: c.text, judged: 'not reached (under something, or gone)' }); return; }
      const same = (a, b) => { const x = num(a), y = num(b); return (isNaN(x) || isNaN(y)) ? String(a).trim() === String(b).trim() : x === y; };
      let got = [], base = null, dec = null, forms = FORMS, want = 5;
      for (const [set, b0, w] of [[FORMS, '3', 5], [[['$200', '$ hex'], ['0x200', '0x hex'], ['512', 'decimal'], ['%10_0000_0000', '% binary'], ['$2_00', 'hex with an underscore'], [' 512 ', 'decimal with spaces']], '1024', 512]]) {
        got = []; forms = set; want = w; const b = await typeIn(c.k, b0); if (!b) break; base = b.value;
        for (const [text, kind] of set) { await typeIn(c.k, b0); const r = await typeIn(c.k, text); got.push({ text, kind, r }); if (!r) break; }
        dec = got[2] && got[2].r ? got[2].r.value : null; if (dec != null && !same(dec, base)) break; }                      // (the decimal form was taken: this set is the one to judge by)
      const show = g => `${g.text.trim() === g.text ? g.text : '"' + g.text + '"'} -> ${!g.r ? 'the field was gone' : (same(g.r.value, base) && !same(g.r.value, dec) ? 'not read (' + (g.r.value === '' ? 'empty' : g.r.value) + ' stays)' : g.r.value === '' ? '(empty)' : g.r.value) + (g.r.red ? ' [red]' : '')}`, line = got.map(show).join(', ');
      fields.push({ win: c.win, what: c.what, text: c.text, type: c.type, was: v0, forms: line });
      if (dec == null || same(dec, base)) console.log(`       (${name}: it took neither 5 nor 512 - not judged: ${line})`);
      else { const hexOnly = /in hex/i.test(c.title), ref = hexOnly && got[0] && got[0].r ? got[0].r.value : dec, bad = got.filter(g => !(hexOnly && /^decimal/.test(g.kind)) && (!g.r || g.r.red || !same(g.r.value, ref))); let extra = hexOnly ? ' (plain digits are read as hex here, as its hover says: not counted)' : '';
        if (c.type === 'number') { await typeIn(c.k, '3'); const h = await typeIn(c.k, '$10'); if (h) extra = `; and $10 -> ${h.value === '' ? '(empty)' : h.value}${num(h.value) === 10 ? ' (ten, not sixteen: the $ is dropped without a word)' : ''}`; }
        await add(c.lane, c.win, 'K', `${name} reads ${forms.map(f => f[0].trim() === f[0] ? f[0] : '"' + f[0] + '"').join(', ')} as the same number`, !bad.length, `was ${v0 === '' ? '(empty)' : v0}; ${line}${extra}`, clip); }
      if (c.type !== 'number') { const b = await typeIn(c.k, forms === FORMS ? '3' : '1024'), r = await typeIn(c.k, 'zz');
        if (r && b) { const kept = r.value === 'zz', back = same(r.value, b.value);
          await add(c.lane, c.win, 'K', `${name}: what cannot be read (zz) turns the box's edge red and is not thrown away`, r.red || (kept && !r.valid), kept ? 'zz stays in the box with no red edge and no word' : back ? `zz was thrown away without a word: the box reads ${r.value === '' ? '(empty)' : r.value} again` : `zz was read as ${r.value === '' ? '(empty)' : r.value}`, clip); } }
      await typeIn(c.k, v0 === '' ? ' ' : v0); const end = await readF(c.k); if (end && String(end.value).trim() !== String(v0).trim() && !same(end.value, v0)) console.log(`       (${name}: could not be put back - was "${v0}", is "${end.value}")`);
      await page.keyboard.press('Escape'); };

    for (const sc of await W.allScenes(S)) {
      if (ONLY && !sc.name.toLowerCase().includes(ONLY)) continue;
      if (/^(box |Comment|tab menu)/.test(sc.name)) continue;                    // (the app's own boxes are tried below, with the keyboard)
      let ok = false; try { ok = await sc.enter(); } catch (e) {} if (!ok) { try { await sc.leave(); } catch {} continue; }
      await page.mouse.move(3, 3); await wait(250);
      const all = await collect(); if (!Array.isArray(all)) { await sc.leave().catch(() => {}); continue; }
      const fresh = all.filter(c => { const key = [c.win, c.what, c.text].join('|'); if (seen.has(key)) return false; seen.add(key); return true; }), byWin = new Map();
      for (const c of fresh) { if (!byWin.has(c.win)) byWin.set(c.win, []); byWin.get(c.win).push(c); }
      for (const [win, list] of byWin) { if (seenWin.has(win) && list.length < 3) continue; seenWin.set(win, 1);                 // (a window met again with a control or two more is not judged twice)
        if (RULE !== 'K') await judgeJ(win, all.filter(c => c.win === win));
        if (RULE !== 'J') for (const c of list.filter(isNumber)) { try { await judgeK(c); } catch (e) { console.log('       (K ' + c.what + ': ' + String(e.message).split('\n')[0] + ')'); } } }
      try { await sc.leave(); } catch {}
    }

    // ── K: the Values box over a name in the code ──
    if (RULE !== 'J' && (!ONLY || 'values'.includes(ONLY))) {
      await ev(c => { const b = document.getElementById(c === 'real' ? 'p1d-values' : 'values-btn'); if (b && !editor.valuesMode) b.click(); }, chip); await wait(slow ? 6000 : 1500);
      await ev(() => { const l = editor.buf.lines.findIndex(t => /^\s+w \+= 0/.test(t)); if (l >= 0) editor.scroller.scrollTop = Math.max(0, editor.tops[l] - 160); }); await wait(slow ? 3000 : 900);
      const boxOf = () => ev(() => { const cr = editor.canvas.getBoundingClientRect(); const q = (editor._valRects || []).filter(v => v.k.parts && v.k.parts.length > 1 && /^w$/.test(editor.buf.lines[v.line].slice(v.k.s, v.k.e))).sort((a, b) => a.line - b.line || a.x - b.x)[0]; if (!q) return null; const end = q.pxs.length > 1 ? q.pxs[1] : q.x + q.w; return { x: cr.left + (q.pxs[0] + end) / 2, y: cr.top + q.y + q.h / 2, text: q.k.parts[0].text, cog: q.k.parts[0].cog, clip: { x: Math.max(0, cr.left + q.x - 100), y: cr.top + q.y - 50, width: q.w + 360, height: 130 } }; });
      const b0 = await boxOf();
      if (!b0) console.log('       (Values: no box over w was found)'); else { const got = [], fld = () => ev(() => { const e = document.querySelector('.val-edit input, input.val-edit, .val-set input'); if (!e || !__walk.vis(e)) return null; const s = getComputedStyle(e), q = (/rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(s.borderTopColor) || []).slice(1).map(Number), o = (/rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(s.outlineColor) || []).slice(1).map(Number), red = q => q.length === 3 && q[0] > 150 && q[1] < 125 && q[2] < 135; return { value: e.value, red: red(q) || (s.outlineStyle !== 'none' && red(o)), title: e.title || '' }; });
        const put = async text => { const b = await boxOf(); if (!b) return null; await page.mouse.dblclick(b.x, b.y); await wait(450); if (!(await fld())) return { open: false }; await page.keyboard.press('Control+a'); await page.keyboard.type(text); await page.keyboard.press('Enter'); await wait(slow ? 2500 : 700); const f = await fld(), a = await boxOf(); if (f) { await page.keyboard.press('Escape'); await wait(200); } return { open: true, stayed: f, now: a ? a.text : null }; };
        for (const [text, kind] of FORMS) { await put('3'); got.push({ text, r: await put(text) }); }                 // (3 first: a form that is not read leaves the 3)
        const ns = got.map(g => g.r && g.r.open && !g.r.stayed ? num(g.r.now) : NaN), line = got.map(g => `${g.text.trim() === g.text ? g.text : '"' + g.text + '"'} -> ${!g.r ? 'no box' : !g.r.open ? 'no field opened' : g.r.stayed ? 'the field stayed open' + (g.r.stayed.red ? ' [red]' : '') + ' (the box reads ' + g.r.now + ')' : 'the box reads ' + g.r.now}`).join(', ');
        await add(2, 'Values field', 'K', `the Values box over w, cog ${b0.cog}'s value (it was ${b0.text}): $5, 0x5, 5, %101, $0_5 and " 5 " typed and Enter - each time the cog's w becomes 5`, ns.every(n => n === 5), line, b0.clip);
        const z = await put('zz'); await add(2, 'Values field', 'K', `the Values box over w: what cannot be read (zz) turns the field's edge red and is not thrown away`, !!(z && z.open && z.stayed && z.stayed.red), !z || !z.open ? 'no field opened' : z.stayed ? `the field stayed open with "${z.stayed.value}" and no red edge${z.stayed.title ? ' (its hover: ' + z.stayed.title.slice(0, 60) + ')' : ''}` : `the field shut without a word; the box reads ${z.now}`, b0.clip);
        await put(String(b0.text)); const b9 = await boxOf(); if (b9 && num(b9.text) !== num(b0.text)) console.log(`       (Values: w of cog ${b0.cog} could not be put back - was ${b0.text}, is ${b9.text})`); }
      await ev(c => { const b = document.getElementById(c === 'real' ? 'p1d-values' : 'values-btn'); if (b && editor.valuesMode) b.click(); }, chip); await wait(300);
    }

    // ── J: the app's own boxes and the top bar's menus, with the keyboard alone ──
    if (RULE !== 'K' && (!ONLY || 'boxes'.includes(ONLY))) {
      const active = () => ev(() => { const a = document.activeElement; return a ? { say: __walk.say(a), inBox: !!a.closest('.ui-ask, .ui-ask-back'), text: (a.textContent || a.value || '').trim().slice(0, 20), inEditor: !!a.closest('#editor') } : null; });
      const boxOpen = () => ev(() => { const b = document.querySelector('.ui-ask'); return !!b && __walk.vis(b); });
      const p = await ev(() => { const c = editor.canvas.getBoundingClientRect(); return [c.left + 200, c.top + 60]; }); await page.mouse.click(p[0], p[1]); await wait(150); const home = await active();
      for (const [kind, open] of [['benchAsk', () => { window.__askV = 'pending'; window.benchAsk('A question of the robot', 'The app\'s own box, tried with the keyboard alone.', 'Yes').then(v => { window.__askV = v; }); }], ['benchAskText', () => { window.__askV = 'pending'; window.benchAskText('A name for the robot', 'The app\'s own box with a field, tried with the keyboard alone.', 'walk').then(v => { window.__askV = v; }); }]]) {
        const bad = [];
        await ev(open); await wait(350); if (!(await boxOpen())) { await add(6, 'box ' + kind, 'J', `the app's own box (${kind}) opens`, false, 'no box came', false); continue; }
        const a1 = await active(); if (!a1 || !a1.inBox) bad.push(`when the box opens, focus is not in it (it is on ${a1 ? a1.say : 'nothing'})`);
        { const out = []; for (let i = 0; i < 7; i++) { await page.keyboard.press('Tab'); const a = await active(); if (a && !a.inBox && !/^body/.test(a.say)) out.push(a.say.replace(/^(\w+)(#[\w-]+)?.*$/, '$1$2') + (a.text ? ' "' + a.text + '"' : '')); } if (out.length) bad.push(`with the box open, Tab goes on into the page behind it (${out.slice(0, 4).join(', ')}): Enter there would press that, not the box's button`); }
        await page.keyboard.press('Escape'); await wait(300); const v1 = await ev(() => window.__askV); if (await boxOpen()) bad.push('Esc does not shut it'); else if (!(v1 === false || v1 === null || v1 === undefined)) bad.push(`Esc answered ${JSON.stringify(v1)} (it should cancel)`);
        await page.mouse.click(p[0], p[1]); await wait(150); await ev(open); await wait(350); await page.keyboard.press('Escape'); await wait(300);                    // (again, with no Tab before it)
        const a2 = await active(); if (!a2 || a2.say !== home.say) { const n0 = await ev(() => editor.buf.lines.join('\n').length); await page.keyboard.type('x'); await wait(150); const n1 = await ev(() => editor.buf.lines.join('\n').length); if (n1 !== n0) await page.keyboard.press('Control+z'); bad.push(`after Esc focus is on ${a2 ? a2.say.replace(/^(\w+).*$/, '$1') : 'nothing'}, not back in the code where it was${n1 === n0 ? ': a letter typed then goes nowhere until the code is pressed' : ''}`); }
        if (await boxOpen()) await ev(() => { const b = [...document.querySelectorAll('.ui-ask button')].find(q => /cancel|close|no/i.test(q.textContent)); if (b) b.click(); });
        await page.mouse.click(p[0], p[1]); await wait(150); await ev(open); await wait(350); await page.keyboard.press('Enter'); await wait(300); const v2 = await ev(() => window.__askV);
        if (await boxOpen()) { bad.push('Enter does not answer with the main button'); await page.keyboard.press('Escape'); } else if (v2 === false || v2 === null || v2 === 'pending') bad.push(`Enter answered ${JSON.stringify(v2)} (it should be the main button's answer)`);
        const a3 = await active(); if (!a3 || a3.say !== home.say) bad.push(`after Enter the same`);
        await add(6, 'box ' + kind, 'J', `the app's own box (${kind}) with the keyboard alone: focus goes into it, Tab stays in it, Esc cancels, Enter is the main button, and focus goes back where it was`, !bad.length, bad.join('; '), false);
      }
      const menus = await ev(() => [...document.querySelectorAll('.tb-menu-btn')].filter(__walk.vis).map(b => ({ id: b.parentElement.id, text: b.textContent.trim(), tab: b.tabIndex })));
      const mbad = []; for (const m of menus) { const can = await ev(id => { const b = document.querySelector('#' + id + ' .tb-menu-btn'); b.focus({ focusVisible: true }); return document.activeElement === b; }, m.id); if (!can) { mbad.push(`${m.text}: its button cannot take focus`); continue; }
        await page.keyboard.press('Enter'); await wait(250); let open = await ev(id => { const q = document.querySelector('#' + id + ' .tb-menu-pop'); return !!q && __walk.vis(q); }, m.id); if (!open) { await page.keyboard.press('Space'); await wait(200); open = await ev(id => { const q = document.querySelector('#' + id + ' .tb-menu-pop'); return !!q && __walk.vis(q); }, m.id); }
        if (!open) { mbad.push(`${m.text}: Enter (and Space) on its button does not open it`); continue; }
        await page.keyboard.press('ArrowDown'); await wait(120); const inPop = await ev(id => { const a = document.activeElement; return !!a && !!a.closest('#' + id + ' .tb-menu-pop'); }, m.id); if (!inPop) { await page.keyboard.press('Tab'); await wait(100); const viaTab = await ev(id => { const a = document.activeElement; return !!a && !!a.closest('#' + id + ' .tb-menu-pop'); }, m.id); mbad.push(`${m.text}: the down arrow does not go into the open menu${viaTab ? ' (Tab does)' : ', nor does Tab'}`); }
        await page.keyboard.press('Escape'); await wait(200); const still = await ev(id => { const q = document.querySelector('#' + id + ' .tb-menu-pop'); return !!q && __walk.vis(q); }, m.id); if (still) { mbad.push(`${m.text}: Esc does not shut it`); await ev(id => document.querySelector('#' + id + ' .tb-menu-btn').click(), m.id); }
        else { const backOn = await ev(id => document.activeElement === document.querySelector('#' + id + ' .tb-menu-btn'), m.id); if (!backOn) mbad.push(`${m.text}: after Esc focus is not back on its button`); } }
      if (menus.length) await add(6, 'top bar', 'J', `the top bar's ${menus.length} menus (${menus.map(m => m.text).join(', ')}) with the keyboard alone: Enter opens, the down arrow goes into the list, Esc shuts and focus is back on the button`, !mbad.length, few(mbad, 8), { x: 0, y: 0, width: 1920, height: 60 });
    }
    { const f = path.join(W.OUT, `keys-${chip}.json`); let all = rows, fl = fields; if (RULE || ONLY) { try { const o = JSON.parse(fs.readFileSync(f, 'utf8')); all = o.rows.filter(r => RULE ? r.rule !== RULE : !rows.some(n => n.win === r.win && n.rule === r.rule && n.what === r.what)).concat(rows); if (RULE === 'J') fl = o.fields || []; } catch {} }
      fs.writeFileSync(f, JSON.stringify({ chip, when: new Date().toISOString(), rows: all, fields: fl, errs: S.errs, cons: S.cons }, null, 1)); }
    console.log(`  ${rows.filter(r => !r.fault).length} of ${rows.length} hold; ${fields.length} number fields tried`); if (S.errs.length || S.cons.length) console.log('  PAGE ERRORS:', S.errs.concat(S.cons).slice(0, 5));
    await S.close();
  }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
