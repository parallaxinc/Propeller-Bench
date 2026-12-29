// LANE 7, THE ROBOT: what runs IN THE PAGE (given to it by page.addInitScript before the app's own scripts).
// It changes nothing of the app: it writes down which element was given which listener (so that a "target" can be
// told from a box that only looks like one), and it offers window.__walk - the measures the surveys and the walk use.
//   __walk.regions()        every window and every part of the page that is shown, with its name and its LANE
//   __walk.targets(el)      every button, switch, row, chip, link, tab and handle in el: its pressable box, what is
//                           under each corner and the middle, the outline it stands in (rule B), its pointer (E)
//   __walk.still(ms)        a MutationObserver on every region for ms: the count of changes of each (rule G)
//   __walk.health()         what the walk asks after every step (off-screen, stray scroll bars, things left open ...)
//   __walk.contrast(limit)  the words that stand on their ground with less contrast than limit : 1 (for a survey in the Light theme)
(() => {
  if (window.__walk) return;
  const PRESS = ['click', 'mousedown', 'pointerdown', 'mouseup', 'pointerup', 'dblclick', 'contextmenu', 'touchstart'];
  const L = new WeakMap(), add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (t, f, o) { try { let s = L.get(this); if (!s) L.set(this, s = {}); s[t] = (s[t] || 0) + 1; } catch {} return add.call(this, t, f, o); };
  const W = window.__walk = {};
  const cls = el => String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className || '');
  const vis = el => { if (!el.isConnected || el.hidden) return false; const s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.02 && el.getClientRects().length > 0; };
  W.vis = vis;
  const own = el => { const s = L.get(el), t = []; if (s) for (const k of PRESS) if (s[k]) t.push(k); for (const k of PRESS) if (typeof el['on' + k] === 'function') t.push(k); return t; };
  W.own = own;
  const say = el => { if (!el) return ''; const t = el.tagName.toLowerCase(), c = cls(el).trim().split(/\s+/).filter(Boolean).slice(0, 3).join('.'); return t + (el.id ? '#' + el.id : '') + (c ? '.' + c : ''); };
  W.say = say;
  const text = el => { const t = (el.getAttribute('aria-label') || (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' ? el.name || el.placeholder || el.type : el.textContent) || '').replace(/\s+/g, ' ').trim(); return t.slice(0, 28) || (el.title || '').slice(0, 28); };

  // ── the regions and their lanes (as LANES/LANE-2..6.md divide the windows). First match, innermost first. ──
  const title = el => { const t = el.querySelector('.mon-title, .dbgwin-title, .dbg-title, .ui-ask-title, h1, h2, h3'); return t ? t.textContent.replace(/\s+/g, ' ').trim().slice(0, 40) : ''; };
  const REG = [
    ['.tb-menu-pop', 6, el => 'menu ' + ((el.parentElement.querySelector('.tb-menu-btn') || {}).textContent || '').trim()],
    ['.tab-menu', 6, 'tab menu'], ['.ui-ask-back, .ui-ask, .bench-pick', 6, el => 'box ' + title(el)], ['.gs-win', 6, 'Getting Started'], ['.kb-win', 6, 'Knowledge Base'],
    ['#ai-access', 6, 'AI Access'], ['#ai-pane', 6, 'AI helper'], ['#term-ai-ask', 6, 'AI ask strip'], ['#aichange', 6, 'AI change strip'],
    ['.name-menu', 2, 'name menu'], ['.val-edit, .val-set', 2, 'Values field'], ['.arr-pane', 2, 'array pane'], ['.dg-win', 2, el => 'Diagram ' + title(el)], ['.dg-genform', 2, 'Diagram form'],
    ['#findbar', 2, 'Find / Replace'], ['#stylepanel', 2, 'Styles'], ['.s2e-ac', 2, 'completion'], ['.s2e-tip', 2, 'hover card'],
    ['.cpath-pop', 3, 'call path pop-up'], ['#callpath', 3, 'call path'], ['#appmap', 3, 'app map'], ['.share-pop', 6, 'Share run'],
    ['#vp2-chips-pop', 5, 'Chips'], ['#vp2-boot-pop', 5, 'Boot from'], ['#vp2-eeprom-pop', 4, 'EEPROM pop-up'], ['#mem-pop', 4, 'memory pop-up'],
    ['.ao-win', 5, el => 'add-on: ' + (title(el) || el.dataset.addon || '')], ['.bb-win', 5, 'Breadboard'], ['.bb-props', 5, 'Breadboard part box'], ['.bb-menu.sc-menu', 4, 'Scope menu'], ['.bb-menu', 5, 'Breadboard menu'],
    ['.dbgwin', 4, el => 'DEBUG display ' + title(el)], ['.vp2-monpop', 3, 'Monitor'], ['.vp2-monwin', 3, el => 'Monitor window ' + title(el)], ['.vp2-decode', 4, el => /listen/i.test(el.textContent.slice(0, 40)) ? 'Listen' : 'Decode'],
    ['.sc-win, .vp2-analog', 4, el => title(el) || say(el)], ['.vp2-pop', 4, el => 'pop-up ' + (el.id || '')],
    ['#toolbar', 6, 'top bar'], ['#tabs', 6, 'tabs'], ['#statusbar', 6, 'status line'], ['#vp2-tools', 4, 'Tools list'],
    ['#editor', 2, 'editor'], ['#vp2-pins', 5, 'pin strip'], ['#vp2-cogs', 3, 'cog chips'], ['#vp2-state', 3, 'run bar'], ['#vp2-dbgbar', 3, 'debug bar'],
    ['#vp2-debug', 3, 'debugger panel'], ['#vp2-termbar, #vp2-serial, #vp2-typed', 3, 'Virtual terminal'], ['#p1d-state, #p1d-bar', 3, 'real P1 bar'], ['#p1d-pane', 3, 'debugger panel (real P1)'],
    ['#bp-term', 3, 'Terminal'], ['#bp-msgs', 6, 'Messages'], ['#bp-list', 6, 'Listing'], ['#dock-grip, #dock', 4, 'dock'], ['#buildpanel', 3, 'bottom panel'], ['#dbgwins', 4, 'DEBUG displays'],
  ];
  W.regionOf = el => { for (let a = el; a && a !== document.documentElement; a = a.parentElement) for (const [sel, lane, name] of REG) { let m = false; try { m = a.matches(sel); } catch {} if (m) return { root: a, lane, name: typeof name === 'function' ? name(a) : name }; } return { root: document.body, lane: 0, name: 'page' }; };
  // every region that is shown now (a floating thing nobody named is a region too: lane 0, by its class - the survey prints it)
  W.regions = () => {
    const out = new Map();
    for (const [sel] of REG) for (const a of document.querySelectorAll(sel)) if (vis(a) && !out.has(a)) { const r = W.regionOf(a); if (r.root === a) out.set(a, r); }
    for (const x of document.body.querySelectorAll('*')) { if (out.has(x) || !vis(x)) continue; const s = getComputedStyle(x); if (s.position !== 'fixed') continue; const q = x.getBoundingClientRect(); if (q.width < 60 || q.height < 24) continue;
      if ([...out.keys()].some(k => k.contains(x) || x.contains(k))) continue; out.set(x, { root: x, lane: 0, name: 'UNNAMED ' + say(x) }); }
    return [...out.values()];
  };
  W.windows = () => W.regions().filter(r => { const s = getComputedStyle(r.root); return s.position === 'fixed' || s.position === 'absolute' || r.root.closest('#dock'); });

  // ── what in the style sheets promises a hover look (a row that lights under the pointer says "press me") ──
  let HOV = null;
  const hovers = () => { if (HOV) return HOV; HOV = []; const seen = new Set();
    const take = rules => { for (const r of rules) { if (r.cssRules && r.cssRules.length && !r.selectorText) { take(r.cssRules); continue; } if (!r.selectorText || r.selectorText.indexOf(':hover') < 0) continue; const st = r.style; if (!st) continue;
      if (!(st.background || st.backgroundColor || st.borderColor || st.outline || st.boxShadow || st.color || st.filter || st.opacity)) continue;
      for (let sel of r.selectorText.split(/,(?![^()]*\))/)) { sel = sel.trim(); const i = sel.indexOf(':hover'); if (i < 0) continue; let j = i + 6, d = 0; for (; j < sel.length; j++) { const c = sel[j]; if (c === '(') d++; else if (c === ')') { if (!d) break; d--; } else if (!d && /[\s>+~]/.test(c)) break; }
        const subj = (sel.slice(0, i) + sel.slice(i + 6, j)).replace(/:(active|focus|focus-visible|focus-within)\b/g, ''); if (subj && !seen.has(subj)) { seen.add(subj); HOV.push(subj); } } } };
    for (const sh of document.styleSheets) { try { take(sh.cssRules); } catch {} } return HOV; };
  W.hoverLook = el => { for (const s of hovers()) { try { if (el.matches(s)) return s; } catch {} } return ''; };

  // ── a target ──
  const NATIVE = 'button, a[href], select, summary, textarea, input:not([type=hidden]), label, [role=button], [role=tab], [role=switch], [role=link], [role=menuitem], [role=checkbox], [role=option], [tabindex]:not([tabindex="-1"]), [contenteditable=true], [data-sw], [data-cmd]';
  const CUR = /^(pointer|grab|grabbing|move|col-resize|row-resize|ew-resize|ns-resize|nesw-resize|nwse-resize|n-resize|s-resize|e-resize|w-resize|se-resize|sw-resize|ne-resize|nw-resize|all-scroll|crosshair|cell|copy|zoom-in|zoom-out)$/;
  const kindOf = (el, cur) => { const t = el.tagName, c = cls(el).toLowerCase(), role = el.getAttribute('role') || '';
    if (/resize|grab|move|all-scroll/.test(cur) || /(^|[\s-])(grip|handle|divider|resize|splitter|sash)([\s-]|$)/.test(c)) return 'handle';
    if (t === 'INPUT') return /checkbox|radio/.test(el.type) ? 'switch' : /range/.test(el.type) ? 'slider' : /button|submit|file|color/.test(el.type) ? 'button' : 'field';
    if (t === 'SELECT' || t === 'TEXTAREA' || el.isContentEditable) return 'field';
    if (t === 'LABEL') return el.querySelector('input[type=checkbox], input[type=radio]') || (el.control && /checkbox|radio/.test(el.control.type)) ? 'switch' : 'label';
    if (role === 'tab' || /(^|[\s-])tab([\s-]|$)/.test(c)) return 'tab';
    if (role === 'switch' || el.hasAttribute('data-sw')) return 'switch';
    if (t === 'A' || role === 'link' || /(^|[\s-])(link|lnk)([\s-]|$)/.test(c)) return 'link';
    if (t === 'BUTTON' || role === 'button' || t === 'SUMMARY') return 'button';
    if (t === 'TR' || t === 'LI' || role === 'option' || role === 'menuitem' || /(^|[\s-])(row|item|line|entry|opt)([\s-]|$)/.test(c)) return 'row';
    if (/(^|[\s-])(chip|cog|tag|pill|badge|state|led|pin)([\s-]|$)/.test(c)) return 'chip';
    if (t === 'CANVAS' || t === 'svg') return 'picture';
    return 'other'; };
  const rad = s => Math.max(parseFloat(s.borderTopLeftRadius) || 0, parseFloat(s.borderTopRightRadius) || 0, parseFloat(s.borderBottomLeftRadius) || 0, parseFloat(s.borderBottomRightRadius) || 0);
  const alpha = c => { const m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return 0; const p = m[1].split(/[,\s/]+/).filter(Boolean); return p.length > 3 ? parseFloat(p[3]) : 1; };
  const bgOf = el => { for (let a = el; a; a = a.parentElement) { const s = getComputedStyle(a); if (alpha(s.backgroundColor) > 0.5) return s.backgroundColor; } return 'rgb(0, 0, 0)'; };
  // does the element draw a box of its own: an edge, a ground that differs from what is behind it, or a shadow
  const outlined = el => { const s = getComputedStyle(el); const bw = ['Top', 'Right', 'Bottom', 'Left'].filter(k => parseFloat(s['border' + k + 'Width']) > 0 && s['border' + k + 'Style'] !== 'none' && alpha(s['border' + k + 'Color']) > 0.2).length;
    if (bw >= 3) return 'edge'; if (alpha(s.backgroundColor) > 0.2 && el.parentElement && s.backgroundColor !== bgOf(el.parentElement)) return 'ground'; if (s.boxShadow && s.boxShadow !== 'none') return 'shadow'; if (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) return 'outline'; return ''; };
  W.outlined = outlined;
  // the part of el's box that can be seen: cut by every ancestor that hides or scrolls, and by the page
  const seenBox = el => { const r = el.getBoundingClientRect(); let l = r.left, t = r.top, R = r.right, B = r.bottom, cutBy = null, scrollCut = false;
    for (let a = el.parentElement; a; a = a.parentElement) { const s = getComputedStyle(a); if (s.display === 'contents') continue; const ox = s.overflowX, oy = s.overflowY; if (ox === 'visible' && oy === 'visible') { if (s.position === 'fixed') break; continue; }
      const q = a.getBoundingClientRect(), L0 = q.left + a.clientLeft, T0 = q.top + a.clientTop, R0 = L0 + a.clientWidth, B0 = T0 + a.clientHeight;
      if (ox !== 'visible') { if (l < L0 - 0.5 || R > R0 + 0.5) { if (/auto|scroll/.test(ox) && a.scrollWidth > a.clientWidth + 1) scrollCut = true; else cutBy = cutBy || a; } l = Math.max(l, L0); R = Math.min(R, R0); }
      if (oy !== 'visible') { if (t < T0 - 0.5 || B > B0 + 0.5) { if (/auto|scroll/.test(oy) && a.scrollHeight > a.clientHeight + 1) scrollCut = true; else cutBy = cutBy || a; } t = Math.max(t, T0); B = Math.min(B, B0); }
      if (s.position === 'fixed') break; }
    const off = l < -0.5 || t < -0.5 || R > innerWidth + 0.5 || B > innerHeight + 0.5; l = Math.max(l, 0); t = Math.max(t, 0); R = Math.min(R, innerWidth); B = Math.min(B, innerHeight);
    return { l, t, r: R, b: B, w: Math.max(0, R - l), h: Math.max(0, B - t), full: { w: r.width, h: r.height }, cutBy: cutBy && !scrollCut ? say(cutBy) : '', scrollCut, off }; };
  W.seenBox = seenBox;
  const isTargetEl = el => { if (el.matches(NATIVE)) return true; if (own(el).length) return true; return false; };
  // the nearest thing a press at (x, y) would count for: the element there, or the first ancestor that is native or listens
  const pressee = h => { for (let a = h; a && a !== document.body; a = a.parentElement) if (isTargetEl(a)) return a; return null; };
  W.pressee = (x, y) => { const h = document.elementFromPoint(x, y); return h ? say(pressee(h) || h) : ''; };

  W.targets = root => {
    root = root || document.body; const cands = [];
    const all = [root, ...root.querySelectorAll('*')];
    for (const el of all) {
      if (el.tagName === 'OPTION' || el.tagName === 'SCRIPT' || el.tagName === 'STYLE') continue; if (!vis(el)) continue;
      const nat = el.matches(NATIVE), ev = own(el), s = getComputedStyle(el), cur = s.cursor, pc = el.parentElement ? getComputedStyle(el.parentElement).cursor : '';
      const byCur = CUR.test(cur) && cur !== pc;
      if (!nat && !ev.length && !byCur) continue;
      if (s.pointerEvents === 'none') continue;
      cands.push({ el, nat, ev, cur, byCur });
    }
    const set = new Set(cands.map(c => c.el)), out = [];
    for (const c of cands) {
      const el = c.el, r = el.getBoundingClientRect();
      // part of a native control above it (a span in a button, a box in its label): the control is the target
      let host = null; for (let a = el.parentElement; a && a !== root.parentElement; a = a.parentElement) if (set.has(a) && a.matches('button, a[href], label, summary, [role=button], [role=tab]')) { host = a; break; }
      if (host && !(el.matches('button, a[href], select, input, textarea') && host.tagName !== 'LABEL')) continue;
      if (el.tagName === 'LABEL' && !el.control && !own(el).length && !el.querySelector('input, select, textarea, button')) continue;       // (a label of nothing)
      // a thing that only holds other targets (a list that listens for its rows, a window that raises itself on a press)
      const inner = cands.filter(o => o.el !== el && el.contains(o.el)).length;
      const kind = kindOf(el, c.cur);
      if (!c.nat && inner && !(r.height <= 48 && kind !== 'other') && !(kind === 'handle')) { if (inner >= 2 || r.width * r.height > 12000) continue; }
      if (!c.nat && !inner && kind === 'other' && !c.byCur && r.width * r.height > 60000) continue;      // (a big plain box that listens: a surface, not a control - canvases are 'picture')
      if (el === root && !c.nat) continue;
      out.push({ ...c, kind, inner });
    }
    return out.map(c => W.measure(c));
  };

  W.measure = c => {
    const el = c.el, s = getComputedStyle(el), box = seenBox(el), R = rad(s), reg = W.regionOf(el);
    const o = { what: say(el), text: text(el), kind: c.kind, lane: reg.lane, win: reg.name, w: +box.full.w.toFixed(1), h: +box.full.h.toFixed(1), x: Math.round(box.l), y: Math.round(box.t), cur: s.cursor, ev: c.ev.join(','), nat: c.nat, title: !!(el.title || el.getAttribute('aria-label') || (el.closest('[title]'))), off: el.disabled === true || el.classList.contains('na') || el.getAttribute('aria-disabled') === 'true', faults: [] };
    if (box.w < 1 || box.h < 1) { o.hidden = box.scrollCut ? 'scrolled' : box.cutBy ? 'cut' : 'none'; if (box.cutBy && !box.scrollCut) o.faults.push({ f: 'cut off', by: box.cutBy, note: 'wholly outside ' + box.cutBy }); return o; }
    if (box.scrollCut && (box.w < 6 || box.h < 6)) { o.hidden = 'sliver'; return o; }       // (a sliver at a scrolled list's edge: not judged)
    if (el.closest('.vp2-analog-head, .dbgwin-head') && el.matches('.x, .pop-btn, .dock-mv, .dock-btn, .sy-q, .vp2-analog-head')) { o.lane = 4; o.shared = 'title bar'; }      // (the windows' title bars are lane 4's, whose window it is)
    if (box.cutBy && (box.w < box.full.w - 1.5 || box.h < box.full.h - 1.5)) o.faults.push({ f: 'cut off', by: box.cutBy, note: `${Math.round(box.w)}x${Math.round(box.h)} of ${Math.round(box.full.w)}x${Math.round(box.full.h)} shows` });
    if (box.off) o.faults.push({ f: 'off the page' });
    // the pressable box of a switch in its label is the label's
    // what is under the middle and the four corners (inside the round of a corner)
    const d = Math.min(Math.max(2, Math.ceil(R * 0.3) + 1), box.w / 2 - 0.5, box.h / 2 - 0.5), pts = { mid: [(box.l + box.r) / 2, (box.t + box.b) / 2], tl: [box.l + d, box.t + d], tr: [box.r - d, box.t + d], bl: [box.l + d, box.b - d], br: [box.r - d, box.b - d] };
    const lab = el.tagName === 'INPUT' && el.labels ? [...el.labels] : [], hits = {};
    const mine = h => h && (el.contains(h) || h.contains(el) && pressee(h) === null && false || lab.some(l => l.contains(h)) || (h.tagName === 'LABEL' && h.control === el));
    for (const [k, p] of Object.entries(pts)) { const h = document.elementFromPoint(p[0], p[1]); hits[k] = mine(h) ? '' : (h ? say(h) : 'nothing'); }
    const missed = Object.entries(hits).filter(([k, v]) => v);
    if (missed.length) { const under = [...new Set(missed.map(([k, v]) => v))];
      // a target drawn under another TARGET's box or under a foreign window is covered; under its own child that is a target of its own, it is shared (a row with a button in it): not a fault
      const foreign = missed.filter(([k, v]) => { const h = document.elementFromPoint(pts[k][0], pts[k][1]); return !h || !el.contains(h) && !/resize/.test(getComputedStyle(h).cursor); });      // (a divider that lies a pixel or two over its neighbours is not a cover)
      const other = foreign.some(([k]) => { const h = document.elementFromPoint(pts[k][0], pts[k][1]); if (!h) return false; const hr = W.regionOf(h); return hr.root !== reg.root && !hr.root.contains(reg.root) && /fixed|absolute/.test(getComputedStyle(hr.root).position); });
      if (other) { o.under = under.join(', '); return o; }
      if (foreign.length) o.faults.push({ f: hits.mid ? 'covered' : 'corner covered', at: foreign.map(x => x[0]).join(' '), by: under.join(', ') }); }
    // the size (rule B: 20 x 20 at least; a divider 6)
    const lw = lab.length ? Math.max(box.full.w, ...lab.map(l => l.getBoundingClientRect().width)) : box.full.w, lh = lab.length ? Math.max(box.full.h, ...lab.map(l => l.getBoundingClientRect().height)) : box.full.h;
    o.pw = +lw.toFixed(1); o.ph = +lh.toFixed(1);
    if (c.kind === 'handle') { if (Math.min(lw, lh) < 5.5) o.faults.push({ f: 'thin handle', note: `${o.pw} x ${o.ph}` }); }
    else if (c.kind !== 'picture' && !(c.kind === 'field' || c.kind === 'label') && (lw < 19.5 || lh < 19.5)) o.faults.push({ f: 'small', note: `${o.pw} x ${o.ph}` });
    else if (c.kind === 'field' && lh < 17.5) o.faults.push({ f: 'small', note: `${o.pw} x ${o.ph}` });
    // the outline it stands in: its own, or a box around it that holds nothing else to press (then the margin is dead)
    let mine2 = outlined(el), frame = null;
    if (c.kind !== 'handle' && c.kind !== 'picture') for (let a = el.parentElement, n = 0; a && n < 3 && a !== reg.root; a = a.parentElement, n++) {
      if (isTargetEl(a) && (a.matches(NATIVE) || a.getBoundingClientRect().height <= 48)) break;        // (the box around it is pressed too: it is that target's business)
      const q = a.getBoundingClientRect(); if (q.height > 64 || q.width * q.height > 8 * Math.max(400, r0(el))) break;
      const look = outlined(a) || (W.hoverLook(a) ? 'hover' : ''); if (!look) continue;
      const others = [...a.querySelectorAll('*')].filter(x => x !== el && !el.contains(x) && !x.contains(el) && vis(x) && isTargetEl(x) && !(x.tagName === 'LABEL' && x.control === el)).length;
      if (others) break; frame = { a, look, q }; break; }
    if (frame) { const q = frame.q, e = el.getBoundingClientRect(), m = { l: e.left - q.left, t: e.top - q.top, r: q.right - e.right, b: q.bottom - e.bottom }; const worst = Math.max(m.l, m.t, m.r, m.b);
      if (worst >= 3) { // is the margin really dead: what a press there counts for
        const probe = []; if (m.l >= 3) probe.push([q.left + Math.min(m.l / 2, 2) + 0.5, (q.top + q.bottom) / 2]); if (m.r >= 3) probe.push([q.right - Math.min(m.r / 2, 2) - 0.5, (q.top + q.bottom) / 2]); if (m.t >= 3) probe.push([(q.left + q.right) / 2, q.top + Math.min(m.t / 2, 2) + 0.5]); if (m.b >= 3) probe.push([(q.left + q.right) / 2, q.bottom - Math.min(m.b / 2, 2) - 0.5]);
        const dead = probe.filter(p => { const h = document.elementFromPoint(p[0], p[1]); if (!h) return true; const pr = pressee(h); return !(pr && (pr === el || el.contains(pr) || (pr.tagName === 'LABEL' && pr.control === el))); });
        if (dead.length) o.faults.push({ f: 'dead margin', note: `outline ${say(frame.a)} (${frame.look}) ${Math.round(q.width)}x${Math.round(q.height)}, pressed ${Math.round(e.width)}x${Math.round(e.height)}: dead L${Math.round(m.l)} T${Math.round(m.t)} R${Math.round(m.r)} B${Math.round(m.b)}`, probe: dead[0].map(Math.round) }); } }
    // the pointer (rule E) and the hover (rule D) - written down, for the lanes' tables
    const want = c.kind === 'handle' ? /resize|grab|move|scroll/ : c.kind === 'field' || c.kind === 'slider' || c.kind === 'picture' || c.kind === 'label' ? null : /pointer/;
    if (want && !o.off && !want.test(o.cur)) o.cursorFault = o.cur;
    if (!o.title && /button|switch|tab|chip|link|handle/.test(c.kind)) o.noHint = true;
    o.outline = mine2 || (frame ? 'in ' + say(frame.a) : '');
    return o;
  };
  function r0(el) { const r = el.getBoundingClientRect(); return r.width * r.height; }

  // a box that LOOKS like something to press (it lights under the pointer, or shows the hand) and is no target and holds none
  W.falseTargets = root => { const out = []; for (const el of (root || document.body).querySelectorAll('*')) { if (!vis(el)) continue; const s = getComputedStyle(el); const hand = s.cursor === 'pointer' && getComputedStyle(el.parentElement).cursor !== 'pointer';
      if (!hand) continue; if (pressee(el) || [...el.querySelectorAll('*')].some(isTargetEl)) continue; const r = el.getBoundingClientRect(); const reg = W.regionOf(el); out.push({ what: say(el), text: text(el), lane: reg.lane, win: reg.name, w: Math.round(r.width), h: Math.round(r.height) }); } return out; };

  // ── stillness (rule G): every region watched at once; what changed, and where ──
  W.still = async ms => {
    const by = new Map(), rec = t => { const reg = W.regionOf(t), k = reg.lane + '|' + reg.name; let r = by.get(k); if (!r) by.set(k, r = { name: reg.name, lane: reg.lane, n: 0, kinds: { childList: 0, attributes: 0, characterData: 0 }, where: {}, attrs: {} }); return r; };
    for (const r of W.regions()) rec(r.root);                       // (every region shown is in the table, with its zero)
    const mo = new MutationObserver(list => { for (const m of list) { const t = m.target.nodeType === 1 ? m.target : m.target.parentElement; if (!t || !t.isConnected && m.type !== 'childList') continue; const r = rec(t.isConnected ? t : document.body); r.n++; r.kinds[m.type]++; const k = say(t); r.where[k] = (r.where[k] || 0) + 1; if (m.type === 'attributes') r.attrs[m.attributeName] = (r.attrs[m.attributeName] || 0) + 1; } });
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true }); const obs = [mo], res = by;
    // a canvas says nothing to a MutationObserver: count its drawing calls while we watch
    const cv = [...document.querySelectorAll('canvas')].filter(vis), draws = new Map(), P = CanvasRenderingContext2D.prototype, keep = {}; const OPS = ['fillRect', 'clearRect', 'drawImage', 'putImageData', 'fill', 'stroke', 'fillText', 'strokeRect'];
    for (const op of OPS) { keep[op] = P[op]; P[op] = function () { let d = draws.get(this.canvas); if (!d) draws.set(this.canvas, d = { calls: 0, draws: 0, last: -9 }); const t = performance.now(); if (t - d.last > 4) d.draws++; d.last = t; d.calls++; return keep[op].apply(this, arguments); }; }      // (calls within 4 ms of each other are one redraw)
    let frames = 0, raf = requestAnimationFrame(function f() { frames++; raf = requestAnimationFrame(f); });
    await new Promise(r => setTimeout(r, ms));
    cancelAnimationFrame(raf); for (const op of OPS) P[op] = keep[op]; obs.forEach(m => m.disconnect());
    const canv = []; for (const [c, n] of draws) { if (!c.isConnected) continue; const reg = W.regionOf(c); canv.push({ name: reg.name, lane: reg.lane, what: say(c), calls: n.calls, draws: n.draws, w: c.width, h: c.height }); }
    const out = [...res.values()]; for (const r of out) { r.where = Object.entries(r.where).sort((a, b) => b[1] - a[1]).slice(0, 5); r.attrs = Object.entries(r.attrs).sort((a, b) => b[1] - a[1]).slice(0, 4); }
    return { regions: out, canvases: canv, frames };
  };

  // ── contrast (STYLE-GUIDE 6: "look at your work in Light too"): words against the ground they stand on, by the WCAG measure ──
  const rgba = c => { const m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return null; const p = m[1].split(/[,\s/]+/).filter(Boolean).map(parseFloat); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  W.contrast = (limit = 3) => { const out = [], seen = new Set(), tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
    while ((n = tw.nextNode())) { const txt = (n.nodeValue || '').trim(); if (txt.length < 2) continue; const el = n.parentElement; if (!el || seen.has(el) || /SCRIPT|STYLE|OPTION|TEXTAREA|NOSCRIPT/.test(el.tagName)) continue; seen.add(el); if (!vis(el)) continue;
      const r = el.getBoundingClientRect(); if (r.width < 4 || r.height < 6 || r.bottom < 1 || r.top > innerHeight - 1 || r.right < 1 || r.left > innerWidth - 1) continue;
      // the ground: the first ancestor with a ground of its own; a picture (a gradient, an image), a see-through ground or a dimmed thing is not judged
      let bg = null, op = 1, pic = false; for (let a = el; a; a = a.parentElement) { const s = getComputedStyle(a); op *= +s.opacity; if (s.backgroundImage && s.backgroundImage !== 'none') { pic = true; break; } const c = rgba(s.backgroundColor); if (c && c[3] > 0.9) { bg = c; break; } if (c && c[3] > 0.05) { pic = true; break; } }
      if (pic || !bg || op < 0.6 || el.closest('.na, [disabled], [aria-disabled=true]')) continue;
      const s = getComputedStyle(el), fg = rgba(s.color); if (!fg || s.visibility === 'hidden') continue; const a = fg[3], mix = [0, 1, 2].map(i => fg[i] * a + bg[i] * (1 - a)), L1 = lum(mix), L2 = lum(bg), ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
      if (ratio >= limit) continue; const h = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2))); if (!h || !(el.contains(h) || h.contains(el))) continue;      // (under another window: not what is seen)
      const reg = W.regionOf(el); out.push({ lane: reg.lane, win: reg.name, what: say(el), text: txt.slice(0, 28), ratio: +ratio.toFixed(2), fg: s.color, bg: `rgb(${bg.slice(0, 3).join(', ')})`, x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }); }
    return out; };

  // ── health: what the walk asks of the page after every step ──
  W.health = () => {
    const out = [];
    for (const r of W.windows()) { if (r.root.matches('#dock, #dock-grip') || r.root.closest('#dock')) continue;       // (a docked window scrolls with the dock: it is not off the screen)
      const q = r.root.getBoundingClientRect(); if (q.width < 2 || q.height < 2) { out.push({ rule: 'zero', what: r.name, lane: r.lane, note: `${Math.round(q.width)}x${Math.round(q.height)}` }); continue; }
      // off the screen: its title bar cannot be reached, or less than 40 px of it is on the page
      const head = r.root.querySelector('.vp2-analog-head, .dbgwin-head, .dbgwin-title') || r.root, h = head.getBoundingClientRect();
      if (h.bottom < 8 || h.top > innerHeight - 8 || h.right < 40 || h.left > innerWidth - 40) out.push({ rule: 'off-screen', what: r.name, lane: r.lane, note: `title bar at ${Math.round(h.left)},${Math.round(h.top)} in a ${innerWidth}x${innerHeight} page` });
      else if (q.right > innerWidth + 1 || q.bottom > innerHeight + 1 || q.left < -1 || q.top < -1) out.push({ rule: 'partly off', soft: true, what: r.name, note: `${Math.round(q.left)},${Math.round(q.top)} ${Math.round(q.width)}x${Math.round(q.height)} in ${innerWidth}x${innerHeight}` }); }
    // a sideways scroll bar is never wanted (STYLE-GUIDE 2); the page itself must not scroll
    for (const el of document.body.querySelectorAll('*')) { if (el.scrollWidth <= el.clientWidth + 1 || el.clientWidth < 30) continue; const s = getComputedStyle(el); if (!/auto|scroll/.test(s.overflowX) || !vis(el)) continue; if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' || el.tagName === 'PRE') continue;
      if (el.matches('.s2e-scroller, #tabs, #bp-list, #bp-msgs, #term-out, .term-out, .vp2-serial, #vp2-serial, .ao-text, .kb-body, .kb-body *')) continue; const reg = W.regionOf(el); out.push({ rule: 'h-scroll', what: reg.name, lane: reg.lane, note: `${say(el)} ${el.scrollWidth} in ${el.clientWidth}` }); }
    if (document.documentElement.scrollWidth > innerWidth + 1 || document.documentElement.scrollHeight > innerHeight + 1) { let far = null, fb = 0; for (const el of document.body.querySelectorAll('*')) { if (!vis(el)) continue; const q = el.getBoundingClientRect(); if (q.width < 2 || q.height < 2) continue; const over = Math.max(q.bottom - innerHeight, q.right - innerWidth); if (over > fb + 0.5 || (over >= fb - 0.5 && far && far.contains(el))) { fb = Math.max(fb, over); far = el; } }      // (lane 2 asked: which element lies past the page's edge - the innermost of those that reach farthest)
      out.push({ rule: 'page scrolls', what: 'page', note: `${document.documentElement.scrollWidth}x${document.documentElement.scrollHeight} in ${innerWidth}x${innerHeight}` + (far ? `; past the edge by ${Math.round(fb)} px: ${say(far)} (in ${W.regionOf(far).name})` : '') }); }
    // shown and of no size: a button, a field or a window nobody can press
    for (const el of document.body.querySelectorAll('button, input:not([type=hidden]), select, textarea, .sc-win, .vp2-pop')) { if (el.hidden || !el.isConnected) continue; const s = getComputedStyle(el); if (s.display === 'none' || s.visibility === 'hidden') continue; if (el.closest('[hidden]')) continue; let gone = false; for (let a = el.parentElement; a; a = a.parentElement) if (getComputedStyle(a).display === 'none') { gone = true; break; } if (gone) continue;
      if (el.classList.contains('s2e-input') || el.type === 'file') continue; const q = el.getBoundingClientRect(); if (q.width < 1 || q.height < 1) { const reg = W.regionOf(el); out.push({ rule: 'zero', what: reg.name, lane: reg.lane, note: say(el) + ' "' + text(el) + '"' }); } }
    return out;
  };
  // what is open that a press elsewhere should have shut: a menu, a pop-up under a button, an edit box over a value
  W.open = () => { const o = []; for (const el of document.querySelectorAll('.tb-menu-pop, .tab-menu, .name-menu, .bb-menu, .cpath-pop, .share-pop, .val-edit, .val-set, .vp2-pop, .s2e-ac, .bench-pick, .sy-edit, .ps-edit, input.cell-edit')) if (vis(el)) { if (el.matches('input.val-set[readonly]') || (el.matches('.val-edit') && el.querySelector('input.val-set[readonly]'))) continue; o.push(say(el)); } return o; };      // (a Values field that has been accepted shows what was typed, read-only, until the chip is read again - under a second: it is not an open edit)
})();
