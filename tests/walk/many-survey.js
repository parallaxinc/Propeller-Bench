// LANE 7: THE MANY SURVEY (STYLE-GUIDE 11, rule M: "it works with many as with one").
// With eight cogs in one method (seven on the real P1), two windows of a kind and two of an add-on, each ONE is pressed
// and what answered is read: the one pressed, and nothing else (rule F). What is checked:
//   cog groups     every row of like things that stand for cogs (the debugger's cog chips, the app map's, Values' chips):
//                  each pressed in turn - the one that shows as chosen afterwards must be the one pressed
//   Values parts   the box over w, one value a cog: a double click on each cog's value opens the field with THAT cog's
//                  value; a right click gives the menu of THAT cog; Esc leaves both and writes nothing
//   twins          every Tools window that a second press opens a second time: no id twice in the page; the second not
//                  laid over the first; each button and switch of one pressed - what changed must be in that one
//   add-ons        two instances of one add-on (the leds demo's strings A and B): their two windows the same way
//   tabs           fourteen files open: every tab reachable, a press on one chooses that one, its close mark is its own
//     node tests/walk/many-survey.js [p2] [p1] [real]      -> tests/walk/out/many-<chip>.json and pictures
const path = require('path'), fs = require('fs'), W = require('./lib');
const args = process.argv.slice(2), chips = args.filter(a => /^(p2|p1|real)$/.test(a)), PART = args.find(a => /^(cogs|values|twins|addons|tabs)$/.test(a));
(async () => {
  for (const chip of chips.length ? chips : ['p2', 'p1', 'real']) {
    const checks = [], dir = path.join(W.OUT, 'many-' + chip); fs.mkdirSync(dir, { recursive: true });
    const NC = chip === 'real' ? 7 : 8, cogVal = c => (c + 1) * 100;         // (cog 0 runs work(1): w = 100; cog n runs work(n + 1))
    let S = await W.open({ chip }), st = await W.start(S); const { page, ev } = S; console.log(`\n== ${chip}: ${JSON.stringify(st)}`);
    const add = async (lane, setup, ok, fault, clip) => { const c = { lane, setup, ok: !!ok, fault: ok ? '' : fault }; if (!ok) { c.pic = `many-${chip}-${String(checks.filter(x => !x.ok).length + 1).padStart(2, '0')}.png`; await W.shot(S, path.join(dir, c.pic), clip); } checks.push(c); console.log(`  ${ok ? 'ok  ' : 'FAIL'} [${lane}] ${setup}${ok ? '' : '  ->  ' + fault}`); };
    const want = p => !PART || PART === p;

    // ── the cog groups ──
    if (want('cogs')) {
      if (chip !== 'real') await ev(() => { if (!__walk.vis(document.getElementById('appmap'))) document.getElementById('appmap-btn').click(); if (!editor.valuesMode) document.getElementById('values-btn').click(); }); else await ev(() => { if (!editor.valuesMode) document.getElementById('p1d-values').click(); if (!__walk.vis(document.getElementById('appmap'))) document.getElementById('appmap-btn').click(); });
      await page.waitForTimeout(2000);
      const groups = await ev(() => { const G = [], seen = new Set();
        for (const el of document.querySelectorAll('.dbg-cog, .val-cog, .am-c button, #vp2-cogs > *, .p1d-cog, [data-cog]')) { if (!__walk.vis(el) || seen.has(el.parentElement)) continue; const sibs = [...el.parentElement.children].filter(x => x.tagName === el.tagName && __walk.vis(x) && /^\d$/.test((x.dataset.cog || x.textContent.trim()).slice(0, 1))); if (sibs.length < 3) continue; seen.add(el.parentElement);
          const reg = __walk.regionOf(el); const P = el.parentElement, psel = P.id ? '#' + P.id : (reg.root.id ? '#' + reg.root.id + ' ' : '') + P.tagName.toLowerCase() + [...P.classList].filter(c => !/^(on|sel|open|hot|path|last)$/.test(c)).map(c => '.' + c).join(''), idx = [...document.querySelectorAll(psel)].indexOf(P); G.push({ sel: psel, idx, toggle: el.classList.contains('val-cog'), lane: reg.lane, win: reg.name, what: __walk.say(el.parentElement) + ' > ' + __walk.say(el).replace(/\.(on|sel|off)\b/g, ''), n: sibs.length, pressable: sibs.filter(x => __walk.own(x).length || x.tagName === 'BUTTON' || getComputedStyle(x).cursor === 'pointer').length }); } return G; });
      for (const [gi, g] of groups.entries()) {
        const state = () => ev(g => { const p = document.querySelectorAll(g.sel)[g.idx]; if (!p) return null; return [...p.children].filter(x => __walk.vis(x) && /^\d$/.test((x.dataset.cog || x.textContent.trim()).slice(0, 1))).map(x => { const r = x.getBoundingClientRect(), s = getComputedStyle(x); return { cog: +(x.dataset.cog || x.textContent.trim().slice(0, 1)), cls: x.className, sel: /(^|\s)(sel|cur|active)(\s|$)/.test(x.className) || x.getAttribute('aria-pressed') === 'true' || x.getAttribute('aria-selected') === 'true', look: s.backgroundColor + s.borderColor + s.opacity + s.outlineStyle + s.boxShadow, x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, hit: (() => { const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return h && (x.contains(h) || h === x); })() }; }); }, g);
        let s0 = await state(); if (!s0) continue;
        await add(g.lane, `${g.win}: the ${g.n} cog things of ${g.what} - as many as there are cogs (${NC}), each of them on the page and not under another`, s0.length >= Math.min(NC, g.n) && s0.every(q => q.hit && q.w > 3), `${s0.length} shown; under something or of no size: ${s0.filter(q => !q.hit || q.w <= 3).map(q => 'cog ' + q.cog).join(', ') || 'none'}`);
        if (!g.pressable) { console.log(`       (${g.win} ${g.what}: nothing to press - shown only)`); continue; }
        const wrong = [], dumb = [];
        for (let k = 0; k < s0.length; k++) { const before = await state(); if (!before || !before[k]) break; await page.mouse.click(before[k].x, before[k].y); await page.waitForTimeout(350); const after = await state(); if (!after) { wrong.push(`after cog ${before[k].cog}: the row was gone`); break; }
          const changed = after.map((a, i) => before[i] && (a.cls !== before[i].cls || a.look !== before[i].look || a.sel !== before[i].sel) ? i : -1).filter(i => i >= 0), sel = after.map((a, i) => a.sel ? i : -1).filter(i => i >= 0);
          if (changed.length && !changed.includes(k)) wrong.push(`a press on cog ${before[k].cog} changed cog ${changed.map(i => after[i].cog).join(', ')} and not itself`);
          else if (sel.length === 1 && before.filter(b => b.sel).length === 1 && sel[0] !== k && changed.length) wrong.push(`a press on cog ${before[k].cog} left cog ${after[sel[0]].cog} chosen`);
          else if (!changed.length && !before[k].sel) dumb.push(before[k].cog);
          if (g.toggle) { const a2 = await state(); if (a2 && a2[k]) { await page.mouse.click(a2[k].x, a2[k].y); await page.waitForTimeout(250); } } }       // (a switch is put back as it was)
        await add(g.lane, `${g.win}: each of the ${s0.length} of ${g.what} pressed in turn - the one that changes is the one pressed`, !wrong.length, wrong.slice(0, 4).join('; '));
        if (dumb.length) console.log(`       (${g.win} ${g.what}: a press on cog ${dumb.join(', ')} changed nothing in the row)`);
      }
    }

    // ── the Values box over w: one value a cog ──
    if (want('values')) {
      await ev(c => { const b = document.getElementById(c === 'real' ? 'p1d-values' : 'values-btn'); if (!editor.valuesMode) b.click(); }, chip); await page.waitForTimeout(chip === 'real' ? 6000 : 1500);
      const box = n => ev(n => { const cr = editor.canvas.getBoundingClientRect(); const q = (editor._valRects || []).filter(v => v.k.parts && v.k.parts.length > 1).sort((a, b) => a.line - b.line || a.x - b.x)[n]; if (!q) return null;
        return { x: cr.left + q.x, y: cr.top + q.y, w: q.w, h: q.h, pxs: q.pxs.map(p => cr.left + p), txs: q.txs.map(p => cr.left + p), cw: q.cw, parts: q.k.parts.map(p => ({ cog: p.cog, text: p.text })), base: q.k.base, right: cr.right, line: q.line, name: editor.buf.lines[q.line].slice(q.k.s, q.k.e) + ' (line ' + (q.line + 1) + ')', nm: editor.buf.lines[q.line].slice(q.k.s, q.k.e) }; }, n);
      await ev(() => { const l = editor.buf.lines.findIndex(t => /^\s+w \+= 0/.test(t)); if (l >= 0) editor.scroller.scrollTop = Math.max(0, editor.tops[l] - 160); }); await page.waitForTimeout(chip === 'real' ? 3000 : 900);      // (the lines spread with Values on: work() is brought into view)
      for (let bn = 0; bn < 4; bn++) {
      const b0 = await box(bn); if (!b0 && bn) break;
      if (!b0) await add(2, `Values on, ${NC} cogs in work(): a box with one value a cog`, false, 'no box with several cogs\' values was found');
      else { const clip = { x: Math.max(0, b0.x - 120), y: b0.y - 60, width: b0.w + 400, height: 150 };
        await add(2, `Values on, ${NC} cogs in work(): the box over ${b0.name} has one value a cog (${NC}), each cog's own (${b0.nm === 'a' ? 'a = 1 ... ' + NC : 'w = 100 ... ' + NC * 100})`, b0.parts.length === NC && b0.parts.every(p => +String(p.text).replace(/[$_,]/g, '') === (b0.nm === 'a' ? p.cog + 1 : cogVal(p.cog))), `parts: ${b0.parts.map(p => p.cog + '=' + p.text).join(' ')}`, clip);
        await add(2, `the box over ${b0.name} with ${b0.parts.length} values is inside the editor (not cut at its right edge)`, b0.x + b0.w <= b0.right - 1, `the box ends at ${Math.round(b0.x + b0.w)}, the code's canvas at ${Math.round(b0.right)}`, clip);
        const ends = b0.pxs.map((p, i) => i + 1 < b0.pxs.length ? b0.pxs[i + 1] : b0.x + b0.w), bad = [], badMenu = [], stuck = [], tight = [];
        for (let i = 0; i < b0.parts.length; i++) { const p = b0.parts[i], w = ends[i] - b0.pxs[i]; if (w < 20) tight.push(`cog ${p.cog}: ${Math.round(w)} px`);
          for (const [where, px] of [['its left end', b0.pxs[i] + 2], ['its middle', (b0.pxs[i] + ends[i]) / 2], ['its right end', ends[i] - 3]]) {
            // a double click opens the field: whose value is in it
            await page.mouse.dblclick(px, b0.y + b0.h / 2); await page.waitForTimeout(450);
            const f = await ev(() => { const e = document.querySelector('.val-edit input, input.val-edit, .val-set input, .val-edit, .val-set'); if (!e || !__walk.vis(e)) return null; const i = e.tagName === 'INPUT' ? e : e.querySelector('input'); return { v: i ? i.value : e.textContent, say: __walk.say(e) }; });
            if (!f) bad.push(`cog ${p.cog}, ${where}: no field opened`); else if (String(f.v).replace(/[$_,\s]/g, '') !== String(p.text).replace(/[$_,\s]/g, '')) bad.push(`cog ${p.cog}, ${where}: the field holds ${f.v}`);
            await page.keyboard.press('Escape'); await page.waitForTimeout(200);
            if (await ev(() => { const e = document.querySelector('.val-edit, .val-set'); return !!(e && __walk.vis(e)); })) { stuck.push(`cog ${p.cog}: the field stayed after Esc`); await page.mouse.click(b0.x + b0.w + 200, b0.y + 60); await page.waitForTimeout(200); }
            if (where !== 'its middle') continue;
            // a right click gives the menu: whose
            await page.mouse.click(px, b0.y + b0.h / 2, { button: 'right' }); await page.waitForTimeout(350);
            const m = await ev(() => { const e = document.querySelector('.name-menu'); return e && __walk.vis(e) ? e.innerText.replace(/\s+/g, ' ').slice(0, 300) : null; });
            if (!m) badMenu.push(`cog ${p.cog}: no menu`); else if (!new RegExp('cog ' + p.cog + '\\b', 'i').test(m)) badMenu.push(`cog ${p.cog}: the menu says "${m.slice(0, 80)}"`);
            await page.keyboard.press('Escape'); await page.waitForTimeout(200);
            if (await ev(() => { const e = document.querySelector('.name-menu'); return !!(e && __walk.vis(e)); })) { stuck.push(`cog ${p.cog}: the menu stayed after Esc`); await page.mouse.click(b0.x + b0.w + 200, b0.y + 60); await page.waitForTimeout(200); } } }
        const b1 = await box(bn);
        await add(2, `the box over ${b0.name}: a double click at the left end, the middle and the right end of EACH cog's value opens the field with that cog's value`, !bad.length, bad.slice(0, 6).join('; '), clip);
        await add(2, `the box over ${b0.name}: a right click on EACH cog's value gives the menu of that cog`, !badMenu.length, badMenu.slice(0, 6).join('; '), clip);
        await add(2, `the box over ${b0.name}: Esc leaves every field and menu`, !stuck.length, stuck.slice(0, 6).join('; '), clip);
        await add(2, `the box over ${b0.name}: after ${b0.parts.length * 3} fields opened and left with Esc, every value is as it was (leaving writes nothing)`, !!b1 && JSON.stringify(b1.parts.map(p => +String(p.text).replace(/[$_,]/g, '') || p.text)) === JSON.stringify(b0.parts.map(p => +String(p.text).replace(/[$_,]/g, '') || p.text)), b1 ? `now: ${b1.parts.map(p => p.cog + '=' + p.text).join(' ')}` : 'the box is gone', clip);
        if (!bn) await add(2, `the box over ${b0.name}: each cog's part is at least 20 px wide and the box 20 px high (rule B)`, !tight.length && b0.h >= 19.5, `box ${Math.round(b0.w)} x ${Math.round(b0.h)}; ${tight.join(', ') || 'every part is wide enough'}`, clip);
      }
      }
      await ev(c => { const b = document.getElementById(c === 'real' ? 'p1d-values' : 'values-btn'); if (editor.valuesMode) b.click(); }, chip); await page.waitForTimeout(300);
    }

    // ── twins: a window of a kind open twice ──
    const twinTest = async (lane, kind, sel) => {
      const info = await ev(sel => { const ws = __walk.windows().filter(r => r.name === sel).map(r => r.root); ws.forEach((w, i) => { w.dataset.walkTwin = 'AB'[i] || 'C'; }); const ids = {}; for (const e of document.querySelectorAll('[id]')) ids[e.id] = (ids[e.id] || 0) + 1;
        const R = ws.map(w => { const h = (w.querySelector('.vp2-analog-head') || w).getBoundingClientRect(); return { l: h.left, t: h.top, r: h.right, b: h.bottom }; }); let over = 0; if (R.length > 1) { const a = R[0], b = R[1], ix = Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)), iy = Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t)); over = ix * iy / Math.max(1, (a.r - a.l) * (a.b - a.t)); }
        return { n: ws.length, dup: Object.entries(ids).filter(x => x[1] > 1 && x[0]).map(x => x[0] + ' x' + x[1]), over, R }; }, sel);
      if (info.n < 2) { console.log(`       (${kind}: only ${info.n} window - not a twin)`); return; }
      await add(lane, `two ${kind} windows open: no id is twice in the page`, !info.dup.length, `twice: ${info.dup.slice(0, 8).join(', ')}`);
      await add(lane, `two ${kind} windows open: the second is not laid over the first one's title bar`, info.over < 0.5, `the first window's title bar is ${Math.round(info.over * 100)}% under the second`);
      // pull B aside by its title bar (a drag, as a hand does), then press each button and switch of each and see where the page changed
      const hb = await ev(() => { const b = document.querySelector('[data-walk-twin="B"]'), h = (b.querySelector('.vp2-analog-head .mon-title') || b.querySelector('.vp2-analog-head') || b).getBoundingClientRect(); return [h.left + Math.min(30, h.width / 2), h.top + h.height / 2]; });
      await page.mouse.move(hb[0], hb[1]); await page.mouse.down(); await page.mouse.move(hb[0] - 300, hb[1] + 60, { steps: 6 }); await page.mouse.move(120 + (info.R[1].r - info.R[1].l) / 8, 260, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(300);
      const pa = await ev(() => { const a = document.querySelector('[data-walk-twin="A"]'), b = document.querySelector('[data-walk-twin="B"]'), ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(); return { a: [ra.left, ra.top, ra.right, ra.bottom], b: [rb.left, rb.top, rb.right, rb.bottom] }; });
      const apart = pa.a[2] <= pa.b[0] || pa.b[2] <= pa.a[0] || pa.a[3] <= pa.b[1] || pa.b[3] <= pa.a[1];
      const wrong = [], both = []; let pressed = 0;
      for (const me of ['A', 'B']) { const other = me === 'A' ? 'B' : 'A';
        const ctl = await ev(me => { const w = document.querySelector(`[data-walk-twin="${me}"]`); if (!w) return []; return [...w.querySelectorAll('button, input[type=checkbox], label')].filter(c => __walk.vis(c) && !c.disabled && !c.matches('.x, .pop-btn, .dock-btn, .dock-mv, .sy-q') && !(c.tagName === 'LABEL' && !c.querySelector('input[type=checkbox]')) && !(c.tagName === 'INPUT' && c.closest('label'))).map((c, i) => { c.dataset.walkCtl = me + i; const r = c.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { id: me + i, text: (c.textContent.trim() || c.title || c.className).slice(0, 24), x: r.left + r.width / 2, y: r.top + r.height / 2, free: !!h && (c.contains(h) || h.contains(c)) }; }); }, me);
        for (const c of ctl) { if (!c.free) continue;
          await ev(() => { window.__tw = { A: 0, B: 0 }; window.__twMo = new MutationObserver(l => { for (const m of l) { const t = m.target.nodeType === 1 ? m.target : m.target.parentElement, w = t && t.closest('[data-walk-twin]'); if (w && !(m.type === 'attributes' && m.target === w && /style|class/.test(m.attributeName))) window.__tw[w.dataset.walkTwin]++; } }); window.__twMo.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true }); });
          const p = await ev(id => { const c = document.querySelector(`[data-walk-ctl="${id}"]`); if (!c || !__walk.vis(c)) return null; const r = c.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, c.id); if (!p) { await ev(() => window.__twMo.disconnect()); continue; }
          await page.mouse.click(p[0], p[1]); await page.waitForTimeout(350); pressed++;
          const r = await ev(() => { window.__twMo.disconnect(); return window.__tw; });
          if (r[other] && !r[me]) wrong.push(`"${c.text}" of window ${me} changed window ${other} (${r[other]} changes) and not its own`); else if (r[other] && r[me]) both.push(`"${c.text}" of ${me}: its own ${r[me]}, the other ${r[other]}`);
          if (!(await ev(() => document.querySelectorAll('[data-walk-twin]').length === [...document.querySelectorAll('[data-walk-twin]')].filter(__walk.vis).length))) break; } }
      await add(lane, `two ${kind} windows side by side (${apart ? 'apart' : 'the second dragged aside by its title bar - STILL OVERLAPPING'}): ${pressed} buttons and switches pressed, each one's change is in its own window`, !wrong.length, wrong.slice(0, 5).join('; '));
      if (both.length) await add(lane, `two ${kind} windows: a press in one does not redraw the other`, false, `${both.length} controls changed both: ${both.slice(0, 4).join('; ')}`);
      await ev(() => document.querySelectorAll('[data-walk-twin], [data-walk-ctl]').forEach(e => { delete e.dataset.walkTwin; delete e.dataset.walkCtl; }));
    };
    if (want('twins') && chip !== 'real') {
      const btns = await ev(() => [...document.querySelectorAll('#vp2-tools button')].filter(b => b.offsetParent && !b.disabled && /…$/.test(b.textContent.trim())).map(b => ({ id: b.id, label: b.textContent.trim().replace('…', '') })));
      for (const b of btns) { if (/Decode|Listen|EEPROM|Add-ons|Breadboard/.test(b.label)) continue; await W.shutAll(S);
        await ev(id => document.getElementById(id).click(), b.id); await page.waitForTimeout(700); const one = await ev(() => __walk.windows().map(r => r.name));
        await ev(id => document.getElementById(id).click(), b.id); await page.waitForTimeout(700); const two = await ev(() => __walk.windows().filter(r => !r.root.closest('#dock')).map(r => ({ name: r.name, cls: [...r.root.classList].join('.'), id: r.root.id })));
        const names = two.map(t => t.name), twin = names.find(n => names.filter(x => x === n).length > 1);
        if (twin) await twinTest(b.label === 'Monitor' ? 3 : 4, b.label, twin); }
      await W.shutAll(S);
    }

    // ── two instances of one add-on ──
    if (want('addons') && chip !== 'real') {
      await S.close(); S = await W.open({ chip }); const src = fs.readFileSync(path.join(W.ROOT, 'tests', 'addons', 'leds_demo.spin' + (chip === 'p2' ? '2' : '')), 'utf8');
      await S.ev(t => PropellerBench.tool('addon', { action: 'put', source: t }), fs.readFileSync(path.join(W.ROOT, 'tests', 'addons', 'leds.addon.txt'), 'utf8'));
      await W.start(S, { source: src, name: 'leds_demo.spin' + (chip === 'p2' ? '2' : '') });
      const names = await S.ev(() => spin2addons.current().map(a => a.name)); for (const n of names) { await S.ev(n => spin2addons.open(n), n); await S.page.waitForTimeout(1500); }
      const P = S.page, E = S.ev, wins = await E(() => [...document.querySelectorAll('.ao-win[data-addon]')].filter(__walk.vis).map(w => { const r = w.getBoundingClientRect(), h = (w.querySelector('.vp2-analog-head') || w).getBoundingClientRect(); return { name: w.dataset.addon, title: (w.querySelector('.mon-title') || {}).textContent, x: r.left, y: r.top, w: r.width, h: r.height, head: [h.left, h.top, h.right, h.bottom], inPage: r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.top >= -1 }; }));
      const add2 = async (...a) => { const keep = S; await add(...a); };
      await add2(5, `the leds add-on used twice on one board (${names.join(', ')}): a window for each`, wins.length === names.length && names.length >= 2, `${wins.length} windows for ${names.length} instances`);
      if (wins.length >= 2) { const a = wins[0].head, b = wins[1].head, ix = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])), iy = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1])), over = ix * iy / Math.max(1, (a[2] - a[0]) * (a[3] - a[1]));
        await add2(5, `two add-on windows (${wins.map(w => w.title || w.name).join(', ')}): each says in its title bar which instance it is`, new Set(wins.map(w => w.title)).size === wins.length, `titles: ${wins.map(w => w.title).join(' | ')}`);
        await add2(5, `two add-on windows: the second is not laid over the first one's title bar, and both are on the page`, over < 0.5 && wins.every(w => w.inPage), `the first title bar is ${Math.round(over * 100)}% under the second; on the page: ${wins.map(w => w.inPage).join(', ')}`);
        const dup = await E(() => { const ids = {}; for (const e of document.querySelectorAll('[id]')) ids[e.id] = (ids[e.id] || 0) + 1; return Object.entries(ids).filter(x => x[1] > 1 && x[0]).map(x => x[0] + ' x' + x[1]); });
        await add2(5, `two add-on windows: no id is twice in the page`, !dup.length, `twice: ${dup.slice(0, 8).join(', ')}`);
        // close ONE by its own mark: the other stays
        const xb = await E(() => { const w = [...document.querySelectorAll('.ao-win[data-addon]')].filter(__walk.vis)[0], b = w.querySelector('.x'), r = b.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { p: [r.left + r.width / 2, r.top + r.height / 2], free: b.contains(h) || h === b, name: w.dataset.addon }; });
        if (xb.free) { await P.mouse.click(xb.p[0], xb.p[1]); await P.waitForTimeout(500); const left = await E(() => [...document.querySelectorAll('.ao-win[data-addon]')].filter(__walk.vis).map(w => w.dataset.addon));
          await add2(5, `two add-on windows: the close mark of ${xb.name} shuts ${xb.name} and leaves the other`, left.length === wins.length - 1 && !left.includes(xb.name), `left open: ${left.join(', ') || 'none'}`); }
        else await add2(5, `two add-on windows: the first one's close mark can be pressed (it is not under the second window)`, false, 'the close mark of the first is under the second window');
      }
    }

    // ── many tabs ──
    if (want('tabs') && chip === 'p2') {
      await S.close(); S = await W.open({ chip, w: 1366, h: 640 }); const E = S.ev, P = S.page;
      await E(() => { for (let i = 1; i <= 14; i++) spin2project.openFile({ name: 'file_number_' + i + '.spin2' }, new TextEncoder().encode('PUB go' + i + '()\n  repeat\n'), {}); }); await P.waitForTimeout(600);
      const tabs = () => E(() => { const bar = document.getElementById('tabs'), br = bar.getBoundingClientRect(); return { bar: [br.left, br.right, bar.scrollWidth, bar.clientWidth, br.height], tabs: [...bar.querySelectorAll('.tab')].map(t => { const r = t.getBoundingClientRect(), x = t.querySelector('.tab-x, .x, [title*="Close"], button'); const xr = x ? x.getBoundingClientRect() : null; return { name: t.textContent.replace('✕', '').replace(/^TOP/, '').trim(), on: t.classList.contains('on'), l: r.left, r: r.right, t: r.top, h: r.height, w: r.width, x: xr ? [xr.left, xr.top, xr.width, xr.height] : null }; }), page: [document.documentElement.scrollWidth, innerWidth] }; });
      const t0 = await tabs(), n = t0.tabs.length, outside = t0.tabs.filter(t => t.r > t0.bar[1] + 1 || t.l < t0.bar[0] - 1);
      await add(6, `${n} tabs open at 1366 x 640 (the tab bar is ${Math.round(t0.bar[4])} px high: ${Math.round(t0.bar[4] / 30)} row${t0.bar[4] > 40 ? 's' : ''}): the page does not scroll sideways`, t0.page[0] <= t0.page[1] + 1, `page ${t0.page[0]} in ${t0.page[1]}`, { x: 0, y: 0, width: 1366, height: 120 });
      await add(6, `${n} tabs open: every tab can be reached (in view, or the bar scrolls to it)`, !outside.length || t0.bar[2] > t0.bar[3] + 1, `${outside.length} tabs are outside the bar and the bar does not scroll (${t0.bar[2]} in ${t0.bar[3]})`, { x: 0, y: 0, width: 1366, height: 120 });
      const small = t0.tabs.filter(t => t.x && (t.x[2] < 19.5 || t.x[3] < 19.5)); await add(6, `${n} tabs open: each tab's close mark is 20 x 20 at least (rule B)`, !small.length, `${small.length} of ${n}: ${small[0] ? Math.round(small[0].x[2]) + ' x ' + Math.round(small[0].x[3]) : ''}; a tab is ${Math.round(t0.tabs[0].w)} x ${Math.round(t0.tabs[0].h)}`, { x: 0, y: 0, width: 1366, height: 120 });
      const wrong = []; for (const i of [2, 7, n - 1, 0, 5]) { const t = (await tabs()).tabs[i]; if (!t) continue; await E(i => document.querySelectorAll('#tabs .tab')[i].scrollIntoView({ inline: 'center', block: 'nearest' }), i); await P.waitForTimeout(150); const q = (await tabs()).tabs[i]; await P.mouse.click(q.l + 12, q.t + q.h - 4); await P.waitForTimeout(250); const now = (await tabs()).tabs.findIndex(x => x.on); if (now !== i) wrong.push(`a press on tab ${i + 1} (${t.name}) chose tab ${now + 1}`); }
      await add(6, `${n} tabs open: a press at a tab's lower left corner chooses THAT tab (five tried)`, !wrong.length, wrong.join('; '), { x: 0, y: 0, width: 1366, height: 120 });
      { const i = 6, before = (await tabs()).tabs; await E(i => document.querySelectorAll('#tabs .tab')[i].scrollIntoView({ inline: 'center', block: 'nearest' }), i); await P.waitForTimeout(150); const q = (await tabs()).tabs[i]; if (q && q.x) { await P.mouse.click(q.x[0] + q.x[2] / 2, q.x[1] + q.x[3] / 2); await P.waitForTimeout(400); await P.keyboard.press('Escape'); const after = (await tabs()).tabs.map(t => t.name);
          await add(6, `${n} tabs open: the close mark of tab ${i + 1} (${q.name}) closes that tab and no other`, after.length === before.length - 1 && !after.includes(q.name), `before ${before.length}, after ${after.length}; ${q.name} ${after.includes(q.name) ? 'is still open' : 'closed'}`, { x: 0, y: 0, width: 1366, height: 120 }); } }
    }
    fs.writeFileSync(path.join(W.OUT, `many-${chip}.json`), JSON.stringify({ chip, when: new Date().toISOString(), checks, errs: S.errs, cons: S.cons }, null, 1));
    console.log(`  ${checks.filter(c => c.ok).length} of ${checks.length} hold`); if (S.errs.length) console.log('  PAGE ERRORS:', S.errs.slice(0, 5));
    await S.close();
  }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
