// ─────────────────────────────────────────────────────────────────────────────
//  Breadboard window: the parts a program's { breadboard … } block wires to the pins (see P2.parseBreadboard in
//  src/p2sim.js), drawn as a ladder: 3V3 along the top, each pin and node a row, GND along the bottom, each part a
//  column between the rows it joins. While the virtual P2 runs, each row shows its voltage, LEDs glow with their
//  average current, and the knobs, sliders, buttons and switches work (sent to the simulator as part changes,
//  recorded so a shared run replays them). Editing the block while it runs rewires the running circuit.
// ─────────────────────────────────────────────────────────────────────────────
// One stacking order for every floating window (breadboard, scope, monitors, Smart pin, Streamer, Colour converter):
// the one clicked or opened last is on top. spin2front(el) raises el and returns a number that only grows (for "the
// latest window"); past 900 the windows are renumbered in their order, so they stay under the menus and dialogs.
if (typeof window !== 'undefined' && !window.spin2front) window.spin2front = (() => {
  let z = 90, seq = 0; const els = new Set();
  return el => {
    els.add(el);
    if (z > 900) { z = 90; [...els].filter(e => e.isConnected && e !== el).sort((a, b) => (+a.style.zIndex || 0) - (+b.style.zIndex || 0)).forEach(e => { e.style.zIndex = ++z; }); }
    el.style.zIndex = ++z;
    return ++seq;
  };
})();
const Breadboard = (() => {
  // the simulator's parser, in this page: the simulator's own source (the worker's copy), run once
  let simLib = null;
  function sim() {
    if (simLib) return simLib;
    if (typeof P2Sim !== 'undefined') return (simLib = P2Sim);
    const code = id => {
      const el = document.getElementById(id); if (!el) return '';
      if (el.textContent.trim()) return el.textContent;
      try { const x = new XMLHttpRequest(); x.open('GET', el.dataset.src, false); x.send(); return x.status === 200 || x.status === 0 ? x.responseText : ''; } catch { return ''; }
    };
    try { (0, eval)(code('p2ops-src') + '\n' + code('bbparts-src') + '\n' + code('p2sim-src')); } catch (e) { console.warn('breadboard: no simulator', e); }
    simLib = typeof P2Sim !== 'undefined' ? P2Sim : window.P2Sim || null;
    return simLib;
  }
  const ownBlock = src => { const S = sim(); const b = S && S.findBreadboard(src); return b ? b.text : null; };
  // (v241-pre8) ... and after it the lines the program's { addon } blocks make where an add-on IS A CIRCUIT (a sub-circuit
  // in a file: VAddons.circuits) - its sub and a use of it for each block. So a run, the window and an AI's run have it
  // as they have any sub-circuit. extraOf: { text, errors, uses } or null (the library is the page's, or the helper's)
  const extraOf = src => { try { const L = typeof window !== 'undefined' && window.spin2addons, V = typeof VAddons !== 'undefined' ? VAddons : null;
    if (!L || !L.get || !V || !V.circuits || !/\{[ \t]*add-?on\b/i.test(String(src || ''))) return null;
    const r = V.circuits(src, n => { const e = L.get(n); return e == null ? null : typeof e === 'string' ? e : e.text; }); return r.text || r.errors.length ? r : null; } catch (e) { return null; } };
  const ownLines = src => { const o = ownBlock(src); return o == null ? 0 : o.replace(/\s*$/, '').split('\n').length; };
  // (v256-pre11; Chip, 19 Dec 2026: "{breadboard from <drawing_name>}") ... and between them THE LINES OF THE SCHEMATIC THE BLOCK
  // NAMES: { breadboard from NAME } takes its parts and wiring from the comment that opens { schematic NAME, read afresh each
  // time (src/schematic.js forBlock). drawnOf: { name, line, lines, problems, error } or null (the block names none).
  // (v257-pre3: and the block's SUB-CIRCUITS DRAWN AS SCHEMATICS -  sub NAME nodes from SCHEMATIC  - each put after the block's
  // own lines as  sub NAME nodes ... end , before the main schematic's lines.) drawnAll(src): { main: the block's schematic
  // as drawnOf gives it or null, subs: [{ sub: NAME, nodes, name, lines, problems, error, reading ... }], lines: all that is
  // put after the block's own, segs: [{ name, at, n }] - which schematic each of those lines is from } - or null (neither).
  let drawnMemo = { src: null, v: null };
  const drawnAll = src => { if (drawnMemo.src === src) return drawnMemo.v; let v = null;
    try { const S = sim(), b = S && S.findBreadboard(src);
      if (b) { const had = S.parseBreadboard(b.text), fromSubs = (had.subs || []).filter(x => x.from);
        if (b.from || fromSubs.length) {
          const Sch = typeof Schematic !== 'undefined' ? Schematic : (typeof globalThis !== 'undefined' && globalThis.Schematic) || null, B = typeof BBParts !== 'undefined' ? BBParts : null;
          const known = t => { const k = String(t).toLowerCase(), p = (had.defs && had.defs[k]) || (B && B.PARTS && B.PARTS[k]); return p ? p.kind : null; };
          v = { main: null, subs: [], lines: [], segs: [] };
          if (!Sch || !Sch.forBlock) v.main = b.from ? { name: b.from, lines: [], problems: [], error: 'the drawing reader is not in this build' } : null;
          else {
            for (const u of fromSubs) { let r = Sch.forSub(src, u, known, had.subs || []); if (r.error) r = { name: u.from, lines: [], problems: [], error: r.error, line: r.line };
              r.sub = u.name; r.nodes = u.nodes; v.subs.push(r);
              const L = ['sub ' + u.name + ' ' + u.nodes.join(' ') + (u.params || []).map(q => ' ' + q.name + '=' + q.def).join(''), ...r.lines, 'end'];
              v.segs.push({ name: r.name, at: v.lines.length, n: L.length, sub: u.name }); v.lines.push(...L); }
            if (b.from) { let r = Sch.forBlock(src, b.from, known, had.subs || [], had.parts.filter(p => p.kind === 'gen' && !p.sub).map(p => p.nets[0])); if (r.error) r = { name: b.from, lines: [], problems: [], error: r.error, line: r.line };
              v.main = r; v.segs.push({ name: r.name, at: v.lines.length, n: r.lines.length }); v.lines.push(...r.lines); } } } }
    } catch (e) { v = null; }
    drawnMemo = { src, v }; return v; };
  const drawnOf = src => { const a = drawnAll(src); return a ? a.main : null; };
  const blockOf = src => { const own = ownBlock(src), a = drawnAll(src), x = extraOf(src); let t = own;
    if (a && a.lines.length) t = (t == null ? '' : t.replace(/\s*$/, '')) + '\n' + a.lines.join('\n');
    return x && x.text ? (t == null ? '' : t.replace(/\s*$/, '')) + '\n' + x.text : t; };
  const isP1 = () => typeof document !== 'undefined' && !!document.body && !!document.body.dataset && document.body.dataset.chip === 'p1';      // (a .spin program: the P1's 32 pins)
  const parse = text => {
    const S = sim(), r = S ? S.parseBreadboard(text || '') : { parts: [], errors: [] };
    if (isP1()) for (const p of r.parts) for (const n of p.nets) if (/^P\d+$/.test(n) && +n.slice(1) > 31) r.errors.push({ line: p.line || 0, msg: `${p.id}: ${n} - the P1 has P0..P31` });
    return r;
  };
  const fmt = (v, u) => {
    if (v === undefined || v === null || Number.isNaN(v)) return '';
    if (Math.abs(v) < 1e-12) return '0 ' + u;
    const a = Math.abs(v), si = [[1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']];
    for (const [k, p] of si) if (a >= k * 0.9995 || k === 1e-12) { const x = v / k; return (Math.abs(x) >= 100 ? x.toFixed(0) : Math.abs(x) >= 10 ? x.toFixed(1) : x.toFixed(2)).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '') + ' ' + p + u; }
    return v + u;
  };
  const LED_RGB = { red: [255, 60, 50], orange: [255, 150, 40], yellow: [255, 225, 60], green: [70, 230, 90], blue: [70, 140, 255], white: [240, 240, 255], ir: [150, 60, 90] };

  function create({ post, active, topText, setTopText, openExample, focusBlock, status }) {
    let el = null, cv = null, info = null, view = null, parsed = { parts: [], errors: [] }, hits = [], drag = null, sentText = null;
    const viewFns = [];
    let drawn = null, drawnSubs = [];      // (v256-pre11) the schematic the block takes its parts from: drawnOf's account at the last refresh
    let selId = null;                      // the part selected in the window
    let flash = null;
    const selMore = new Set();             // (v241-pre6) the other selected parts (Shift-click), beside selId
    const subOpen = new Map();             // (v241-pre2) a sub-circuit's use, by its name -> opened / closed here (not set: closed, or open when it holds a control)
    // (lane 5, comfort I: "the same tomorrow") WHICH SUB-CIRCUITS STAND OPEN IS KEPT over a reload: localStorage 'spin2.bbSubOpen' = [[use + ' ' + sub, open], ...],
    // the last 200 that were opened or closed. Every write of the map goes through set / delete, so both are wrapped here, once.
    { try { for (const [k, v] of JSON.parse(localStorage.getItem('spin2.bbSubOpen') || '[]')) if (typeof k === 'string') subOpen.set(k, v === true); } catch (x) { subOpen.clear(); }
      const keep = () => { try { localStorage.setItem('spin2.bbSubOpen', JSON.stringify([...subOpen].slice(-200))); } catch (x) {} }, set0 = subOpen.set.bind(subOpen), del0 = subOpen.delete.bind(subOpen);
      subOpen.set = (k, v) => { del0(k); set0(k, v); keep(); return subOpen; };      // (taken out first: the one touched last is the last in the list, so the oldest go when it is full)
      subOpen.delete = k => { const had = del0(k); if (had) keep(); return had; }; }
    const overrides = new Map();           // part id -> { pos | light | pressed | on } set here (kept for the next run)
    let z = 60;

    // ── the window ──
    // (lane 5; the newcomer's stopper 2, FINDINGS-9: "I pressed Breadboard and nothing came") OPENED DOCKED, THE WINDOW IS BROUGHT INTO VIEW. In the column it stands
    // under the windows docked before it: with the Scope there, on a 1366 x 640 page, it opened wholly below the column's fold (0 px of it seen; 95 px at 768).
    // The column is scrolled just far enough ("nearest") once the window has its height; a floating window is on the page already.
    function open() { open0(); const go = () => { if (el && !el.hidden && el.classList.contains('docked')) { try { el.scrollIntoView({ block: 'nearest' }); } catch (x) {} } };
      requestAnimationFrame(() => requestAnimationFrame(go)); setTimeout(go, 300); }
    function open0() {
      if (el) { el.hidden = false; window.spin2front(el); refresh(); return; }
      el = document.createElement('div'); el.className = 'bb-win'; el.id = 'bb-win';
      el.innerHTML = `<div class="vp2-analog-head"><span class="mon-title">Breadboard</span><span class="dim bb-info"></span>` +
        `<span class="bb-btns"><button class="bb-add" title="Add a part to the program's breadboard block">Add part ▾</button>` +
        `<button class="bb-ex" title="Open an example program with its circuit">Examples ▾</button>` +
        `<button class="bb-del" disabled title="Remove what is selected - a part, several, or a sub-circuit's use: their lines are taken out of the breadboard block (Delete)">Delete</button>` +
        `<button class="bb-mksub" disabled title="Make one sub-circuit of the selected parts (select several: Shift-click): their lines go into a sub ... end, used once where they were">Make sub…</button>` +
        `<button class="bb-draw" title="Make the breadboard block from the schematic drawn in this file's comments: it is read back in words first">From drawing…</button>` +
        `<button class="bb-src" title="Show the breadboard block in the source">Source</button>` +
        `<button class="bb-more" type="button" hidden title="The buttons there is no room for in the bar: From drawing…, Make sub…, Source">More ▾</button></span>` +
        `<button class="sy-q bb-q" type="button" aria-pressed="true">?</button><button class="x" title="Close">✕</button></div><div class="bb-view"><canvas></canvas></div>` +
        `<div class="bb-note"><span class="bb-note-from"></span><span class="bb-note-own">These parts are the <b>{ breadboard }</b> block in the source: change them here or there, each follows the other. </span><span class="bb-note-how">Click a part to select it (Shift-click: several; Delete removes them, Ctrl+Z brings them back); double-click or right-click it for its properties. A sub-circuit is a box: click it to open it, its header to close it; right-click it for its nodes. Make sub… turns the selected parts into one.</span></div>`;
      // (lane 5, comfort J; the robot's keys survey, batches 6 to 9: "the Breadboard's window is itself a Tab stop and shows nothing when focus is on it") THE TAB
      // STOP IS THE PICTURE, the thing the keys work - the arrows, Enter, Delete - and the keyboard's mark is on the very thing that has the keyboard. It was the
      // window, with the mark drawn on the picture inside it: right to the eye, and read as "nothing" by anything that looks at what has the keyboard. The window
      // itself can still be given the keyboard by code (-1); kb() is where the window's own code puts it.
      el.tabIndex = -1;
      el.style.top = '80px'; el.style.right = '40px';
      // (lane 5, comfort I) the floating window opens where it was left: lane 4's keeper of every window that has an id does it (spin2.winPlace, src/dock.js)
      { const v = el.querySelector('.bb-view'); if (v) v.tabIndex = 0; }
      document.body.append(el);
      cv = el.querySelector('canvas'); info = el.querySelector('.bb-info');
      el.querySelector('.x').onclick = () => { closeProps(); closeMenu(); el.hidden = true; };
      // (lane 5; STYLE-GUIDE 3) the paragraph on how the window is worked folds behind the bar's "?", open the first time and remembered - as a chip window's does (spin2.winhow)
      { const qb = el.querySelector('.bb-q'), on = () => { try { return (JSON.parse(localStorage.getItem('spin2.winhow') || '{}') || {}).breadboard !== 0; } catch (x) { return true; } },
          look = () => { const o = on(); el.classList.toggle('nohow', !o); qb.setAttribute('aria-pressed', o ? 'true' : 'false'); qb.title = o ? 'How this window is worked is said under the picture. Click: fold it away (what you point at is still told)' : 'Show how this window is worked, under the picture'; };
        qb.addEventListener('click', () => { try { const o = JSON.parse(localStorage.getItem('spin2.winhow') || '{}') || {}; if (on()) o.breadboard = 0; else delete o.breadboard; localStorage.setItem('spin2.winhow', JSON.stringify(o)); } catch (x) {} look(); if (barW() !== barDrawn) draw(); }); look(); }
      el.querySelector('.bb-src').onclick = () => focusBlock();
      // (a folded button that opens a menu of its own - Examples - opens it under More: it has no place itself while it is folded)
      el.querySelector('.bb-more').onclick = e => { const more = e.currentTarget; menu(more, [...el.querySelectorAll(FOLD.join(','))].filter(b => b.hidden).map(b => [b.textContent.replace(/\s*▾$/, '') + (b.classList.contains('bb-ex') ? '…' : ''), b.classList.contains('bb-ex') ? () => exMenu(more, true) : () => b.click(), b.disabled, b.title]), e.detail === 0); };
      el.querySelector('.bb-del').onclick = () => { if (selId) removePart(selId); };
      el.querySelector('.bb-mksub').onclick = () => makeSub();
      el.querySelector('.bb-draw').onclick = () => fromDrawing();
      el.addEventListener('keydown', keyDown); el.addEventListener('keyup', e => { if (e.key === ' ' && keyHeld) { const id = keyHeld; keyHeld = null; setPart(id, { pressed: false }); } });
      el.addEventListener('blur', () => { if (keyHeld) { const id = keyHeld; keyHeld = null; setPart(id, { pressed: false }); } });
      cv.addEventListener('contextmenu', e => { e.preventDefault(); const h = hitAt(e); if (!h) return; propsOf(h.id, e.clientX, e.clientY); });
      // (lane 5, comfort C) A DOUBLE CLICK OPENS FOR CHANGE, here as everywhere: on a part (not on its knob, button or switch - those it works twice) its properties, as its right click gives
      cv.addEventListener('dblclick', e => { const h = hitAt(e); if (!h || /^(sub|knob|light|button|switch)$/.test(h.kind)) return; e.preventDefault(); propsOf(h.id, e.clientX, e.clientY); });
      const exMenu = (anchor, byKey) => menu(anchor, (isP1() ? BB_EXAMPLES_P1 : BB_EXAMPLES).map(x => [x.title, () => openExample(x)]), byKey);
      el.querySelector('.bb-ex').onclick = e => exMenu(e.currentTarget, e.detail === 0);
      el.querySelector('.bb-add').onclick = e => menu(e.currentTarget, ADDS.concat(subAdds()).map(([label, make]) => [label, () => addPart(make)]), e.detail === 0);
      // drag the window by its title bar
      const head = el.querySelector('.vp2-analog-head');
      if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => { if (el && !el.hidden && (bar().k !== folded || barW() !== barDrawn || head.clientWidth !== headWas)) draw(); }).observe(head);      // (buttons added to the bar after the first drawing, the column made wider or narrower: the picture and the bar follow)
      window.addEventListener('resize', () => { if (!el || el.hidden) return; const r = bar(); if (r.k !== folded || barW() !== barDrawn || r.iw !== iwWas) draw(); });      // (iw: the room a sentence in the bar has on the page's new width)
      let dx = 0, dy = 0, mv = false;
      el.addEventListener('mousedown', () => window.spin2front(el), true);
      head.addEventListener('mousedown', e => { if (e.button || e.target.closest('button, input, select, textarea, label, a')) return; const r = el.getBoundingClientRect(); mv = true; dx = e.clientX - r.left; dy = e.clientY - r.top; e.preventDefault(); });
      window.addEventListener('mousemove', e => { if (!mv) return; el.style.left = Math.max(60 - el.offsetWidth, Math.min(window.innerWidth - 60, e.clientX - dx)) + 'px'; el.style.top = Math.max(0, Math.min(window.innerHeight - 40, e.clientY - dy)) + 'px'; el.style.right = 'auto'; });
      window.addEventListener('mouseup', () => { mv = false; });
      // the parts' controls
      cv.addEventListener('pointerdown', down);
      // (lane 5, comfort E) THE POINTER SAYS WHAT A PRESS WILL DO: the up-down arrows over a knob and a light (they are dragged up and down), the hand over what a press
      // selects, flips or opens, the plain arrow over the row names and the empty picture (a press there only lets go of the selection)
      const pointerOf = h => !h ? 'default' : h.kind === 'knob' || h.kind === 'light' ? 'ns-resize' : 'pointer';
      cv.addEventListener('pointermove', e => { if (drag) moveDrag(e); else { const c = pointerOf(hitAt(e)); if (cv.style.cursor !== c) cv.style.cursor = c; } });
      window.addEventListener('pointerup', up);
      const KEYS = 'With the keys: the arrows walk the parts · Enter opens one\'s properties · Space works a switch or a button · Up / Down turn a knob · Delete removes · Ctrl+Z takes back · Esc lets go';
      // (lane 5, comfort D) A HOVER SAYS WHAT A PRESS WILL DO, on every control of the picture: a knob, a light, a push button and a switch standing on the board had
      // no hint at all (only those on a sub-circuit's box had) - now each says what it is, how it stands and how it is worked
      const pct = v => Math.round((v ?? 0.5) * 100) + '%';
      const tipFor = h => h.kind === 'knob' ? `${h.id}: a potentiometer (${pct(cur(h.id, 'pos'))}) - drag it up or down, or turn the wheel over it; double-click its column for its properties`
        : h.kind === 'light' ? `${h.id}: the light on it (${pct(cur(h.id, 'light'))}) - drag it up or down, or turn the wheel over it`
        : h.kind === 'button' ? `${h.id}: a push button - hold the mouse down to press it`
        : h.kind === 'switch' ? (h.h && (parsed.parts.find(p => p.id === h.id) || { nets: [] }).nets.length === 3 ? `${h.id}: a toggle switch (${cur(h.id, 'on') ? 'up' : 'down'}) - click to throw it` : `${h.id}: a switch (${cur(h.id, 'on') ? 'on' : 'off'}) - click to turn it`) : '';
      cv.addEventListener('mousemove', e => { const h = hitAt(e), t = h ? h.tip || tipFor(h) : parsed.parts.length ? KEYS : ''; if (cv.title !== t) cv.title = t; });
      // (lane 5, comfort M) THE ROW NAMES STAY IN SIGHT when a wide picture is scrolled sideways (see render): the picture is drawn again as it scrolls
      { const v = el.querySelector('.bb-view'); let raf = 0; v.addEventListener('scroll', () => { if (v.scrollLeft === gutAt || raf) return; raf = requestAnimationFrame(() => { raf = 0; draw(); }); }, { passive: true }); }
      cv.addEventListener('wheel', e => { const h = hitAt(e); if (!h || (h.kind !== 'knob' && h.kind !== 'light')) return; e.preventDefault(); const k = h.kind === 'knob' ? 'pos' : 'light'; setPart(h.id, { [k]: clamp01(cur(h.id, k) - Math.sign(e.deltaY) * (e.shiftKey ? 0.01 : 0.05)) }); }, { passive: false });
      cv.addEventListener('mouseleave', () => { cv.style.cursor = 'default'; });
      refresh();
    }
    const clamp01 = v => Math.max(0, Math.min(1, v));
    // (lane 5, comfort A and J) A MENU OF THE BAR (Add part, Examples) IS LEFT THREE WAYS - Esc (the focus back on its button), a press anywhere else, a press on its own
    // button again - and is walked with the arrows: opened by the keyboard its first entry is in hand. It is never taller than the page (it scrolls).
    // (A DETACHED WINDOW - src/popout.js - is in another browser window: its menus and forms are made in ITS document, placed by ITS size, and a press outside them
    // is heard there as well as here. popout.js repeats that window's mouse events on this page's document, but not its pointer events.)
    const D = () => (el && el.ownerDocument) || document, Wn = () => (el && el.ownerDocument && el.ownerDocument.defaultView) || window;
    const outside = (inside, fn) => { let last = -1; const ds = [...new Set([document, D()])], h = e => { if (e.target.closest && e.target.closest('.field-menu')) return; if (inside(e.target)) return;
        const t = Math.round(e.timeStamp); if (e.type === 'mousedown' && last >= 0 && t - last < 400) return; if (e.type === 'pointerdown') { if (last >= 0 && t - last < 60) return; last = t; } fn(); };      // (ONE press is heard up to four times - pointerdown and mousedown, in the detached window and repeated on the page (src/popout.js): fn runs once for it)      // (a field's own Cut / Copy / Paste menu is no "elsewhere")
      for (const d of ds) { d.addEventListener('pointerdown', h, true); d.addEventListener('mousedown', h, true); }
      return () => { for (const d of ds) { d.removeEventListener('pointerdown', h, true); d.removeEventListener('mousedown', h, true); } }; };
    let menuEl = null;
    const kb = () => { if (!el) return; const v = el.querySelector('.bb-view'); try { (v || el).focus({ preventScroll: true }); } catch (x) {} };      // (the keyboard into the window: onto its picture)
    function closeMenu(back) { const m = menuEl; if (!m) return; menuEl = null; m._off(); m.remove(); if (back && m._anchor && m._anchor.isConnected) m._anchor.focus({ preventScroll: true }); }
    function menu(anchor, items, byKey) {
      const same = menuEl && menuEl._anchor === anchor; closeMenu(); for (const d of new Set([document, D()])) d.querySelectorAll('.bb-menu').forEach(m => m.remove()); if (same) return;
      closeProps();
      const doc = D(), win = Wn(), m = menuEl = doc.createElement('div'); m.className = 'bb-menu bench-menu'; m._anchor = anchor; m.setAttribute('role', 'menu');
      for (const [label, fn, off, tip] of items) { const b = doc.createElement('button'); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.textContent = label; if (tip) b.title = tip; if (off) b.setAttribute('aria-disabled', 'true'); b.onclick = () => { if (off) return; closeMenu(); fn();
        // (lane 5, comfort J, the guide's topic walked: after Add part > LED the keyboard was on nothing - the entry pressed is gone with its menu - so Delete, the
        // arrows and Ctrl+Z did nothing until the picture was clicked) the keyboard goes to the window, where the new part stands selected; a box or another menu
        // that the entry opened keeps it
        setTimeout(() => { const d = D(), a = d.activeElement; if (el && !el.hidden && (!a || a === d.body) && !menuEl && !props && !d.querySelector('.ui-ask')) kb(); }, 0); }; m.append(b); }
      doc.body.append(m);
      const r = anchor.getBoundingClientRect(), top = Math.round(r.bottom + 2);
      m.style.maxHeight = Math.max(120, win.innerHeight - top - 6) + 'px';
      m.style.left = Math.max(4, Math.min(win.innerWidth - m.offsetWidth - 4, r.left)) + 'px'; m.style.top = top + 'px';
      const key = e => { const B = [...m.children], i = B.indexOf(doc.activeElement);
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(true); }
        else if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') { e.preventDefault(); e.stopPropagation(); const n = B.length, j = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : e.key === 'ArrowDown' ? (i + 1) % n : (i < 0 ? n - 1 : (i + n - 1) % n); B[j].focus(); }
        else if (e.key === 'Tab') closeMenu(); };
      const blur = () => closeMenu(), offOut = outside(t => m.contains(t) || anchor.contains(t), () => closeMenu());      // (pointerdown too: a press on the picture never becomes a mousedown - the picture's own handler takes it)
      m._off = () => { offOut(); doc.removeEventListener('keydown', key, true); win.removeEventListener('blur', blur); };
      doc.addEventListener('keydown', key, true); win.addEventListener('blur', blur);
      if (byKey && m.firstElementChild) m.firstElementChild.focus({ preventScroll: true });
    }

    // ── adding parts: a line (or two) at the end of the block, on pins nothing uses yet ──
    const ADDS = [
      ['Potentiometer', f => [`pot    P${f()} 10k 50%`]],
      ['Resistor', f => [`r      P${f()} GND 10k`]],
      ['Capacitor', f => [`c      P${f()} GND 100n`]],
      ['Diode (1N4148)', f => [`d      P${f()} GND               ' anode, cathode`]],
      ['Schottky diode (1N5817)', f => [`d      P${f()} GND schottky      ' anode, cathode: 0.2 V at 10 mA`]],
      ['Inductor', f => [`l      P${f()} GND 1m r=0.5     ' inductor: henries, r = its winding's ohms`]],
      ['LED (with its resistor)', f => { const p = f(), n = 'led' + p; return [`r      P${p} ${n} 220`, `led    ${n} GND red`]; }],
      ['Push button', f => [`button P${f()} GND`]],
      ['Switch', f => [`switch P${f()} 3V3`]],
      ['Analog switch, closed while its control is high', f => { const a = f(), b = f(), c = f(); return [`asw    P${a} P${b} P${c} 50 high   ' analog switch: end, end, control, on ohms, closes on high | low`]; }],
      ['Analog switch, closed while its control is low', f => { const a = f(), b = f(), c = f(); return [`asw    P${a} P${b} P${c} 50 low    ' analog switch: end, end, control, on ohms, closes on high | low`]; }],
      ['Transistor 2N3904 (NPN): a pin switching a load to GND', f => { const p = f(); return [`r      P${p} b${p} 10k`, `npn    c${p} b${p} GND      ' 2N3904: collector, base, emitter`, `r      3V3 c${p} 1k           ' the load`]; }],
      ['Transistor 2N3906 (PNP): a pin switching a load to 3V3', f => { const p = f(); return [`r      P${p} b${p} 10k`, `pnp    c${p} b${p} 3V3      ' 2N3906: collector, base, emitter`, `r      c${p} GND 1k           ' the load`]; }],
      ['MOSFET AO3400A (N-channel): a pin switching a load to GND', f => { const p = f(); return [`nmos   d${p} P${p} GND AO3400A   ' drain, gate, source: on while the pin is high`, `r      3V3 d${p} 33              ' the load`]; }],
      ['MOSFET AO3401A (P-channel): a pin switching a load to 3V3', f => { const p = f(); return [`pmos   d${p} P${p} 3V3 AO3401A   ' drain, gate, source: on while the pin is LOW`, `r      d${p} GND 33              ' the load`]; }],
      ['Light sensor (LDR)', f => { const p = f(); return [`r      3V3 P${p} 10k`, `ldr    P${p} GND light=50%`]; }],
      ['Signal generator', f => [`gen    sig GND sine 1.65 1 1k   ' kind, centre V, amplitude V, Hz`, `r      sig P${f()} 1k`]],
      ['DC supply (a bench supply: any voltage to 400 V)', () => [`gen    vdc GND dc 12 r=0.1          ' a DC supply: volts; r = its output resistance`]],
      ['AC line, 120 V 60 Hz (170 V peaks), scaled down to a pin', f => { const p = f(); return [`gen    line GND sine 0 170 60 r=0.1   ' the AC line: 120 V rms is 170 V at its peaks (230 V rms: 325)`, `r      line P${p} 1M              ' scaled to the pin: 170 V becomes 1.68 V ...`, `r      P${p} 3V3 20k              ' ... around 1.65 V`, `r      P${p} GND 20k`]; }],
      ['Jumper between two pins', f => { const a = f(), b = f(); return [`wire   P${a} P${b}`]; }],
    ];
    // (v241-pre6) ... and the block's own sub-circuits: a use of each (its first node on a free pin, the others on names
    // of its own, to be set in its properties), and a new one to start from
    const subAdds = () => (parsed.subs || []).filter(S => !S.ext).map(S => [`Sub-circuit ${S.name} (${S.nodes.join(' ')})`, (f, fresh) => { const id = fresh('U'); return [`${id}: ${S.name} ${S.nodes.map((n, i) => i ? (id + '_' + n).toLowerCase() : 'P' + f()).join(' ')}`]; }])
      .concat([['A new sub-circuit (an RC filter, to change)', (f, fresh) => { const nm = fresh('FILTER', true), p = f(), id = fresh('U');
        return [`sub ${nm} in out          ' a sub-circuit: its name, then its nodes - the lines to "end" are its parts`, `  r in out 10k`, `  c out GND 100n`, `end`, `${id}: ${nm} P${p} f${p}          ' a use of it: its nodes, in the sub's order`]; }]]);
    function addPart(make) {
      const src = topText(), S = sim(); if (!S) return;
      const b = S.findBreadboard(src), used = new Set(), P = b ? S.parseBreadboard(b.text) : { parts: [], insts: [], subs: [] };
      for (const p of P.parts) for (const n of p.nets) if (/^P\d+$/.test(n)) used.add(+n.slice(1));
      const taken = new Set([...P.parts.map(p => p.id.toUpperCase()), ...(P.insts || []).map(u => u.id.toUpperCase()), ...(P.subs || []).map(x => x.name.toUpperCase())]);
      const fresh = (pre, bare) => { let k = 1, id = bare ? pre : pre + k; while (taken.has(id.toUpperCase())) id = pre + (++k); taken.add(id.toUpperCase()); return id; };
      const free = () => { let p = 0; while (used.has(p) || p === 62 || p === 63 || (isP1() && p > 27 && p < 32)) p++; used.add(p); return p; };      // (not the serial pins, nor the P1's EEPROM pins)
      const lines = make(free, fresh).map(l => '  ' + l);
      let text;
      if (b) { const end = b.index + b.length - 1, before = src.slice(0, end).replace(/[ \t]*$/, ''); text = before + (before.endsWith('\n') ? '' : '\n') + lines.join('\n') + '\n' + src.slice(end); }
      else text = `{ breadboard                   ' parts wired to the pins on the virtual ${isP1() ? 'P1' : 'P2'} (a comment to the compiler)\n${lines.join('\n')}\n}\n` + src;
      setTopText(text);
      refresh();
      // (lane 5, comfort J and A, the guide's topic walked) THE PART JUST ADDED IS THE ONE SELECTED, and brought into view: Delete takes it out again at once, a
      // double-click or Enter opens its properties, the arrows go on from it. (Nothing was selected: the new part had to be found and clicked first.)
      { const had = new Set(P.parts.map(p => p.id)), neu = (parsed.parts || []).filter(p => !had.has(p.id) && !/\./.test(p.id)); if (neu.length && el && !el.hidden) { const id = neu[neu.length - 1].id; try { select(id); reveal(id); } catch (x) {} } }
    }

    // (v255-pre1; Chip, 16 Dec 2026: "a schematic editor, virtual breadboard relationship" - "a drawn schematic read back as
    // the netlist ... so the header's drawing IS the circuit") FROM DRAWING...: the schematic drawn with the diagram
    // characters in the top file's comments is read (src/schematic.js), SHOWN IN WORDS - every part with the node on each
    // of its ends, every node, what does not join - and on a yes written as the block's lines: the block's parts are
    // replaced, its part and sub ... end lines stay; with no block yet, one is written under the drawing. One edit: one Undo.
    async function fromDrawing() {
      const S = sim(), Sch = typeof Schematic !== 'undefined' ? Schematic : null; if (!S || !Sch) return;
      const B = typeof BBParts !== 'undefined' ? BBParts : null, src = topText(), choose = window.benchChoose || (() => Promise.resolve('yes'));
      { const b0 = S.findBreadboard(src); if (b0 && b0.from) return void choose('From drawing: the block already takes its parts from the schematic ' + b0.from, 'That schematic is read at each Run, so the drawing is the circuit. To have its parts written into the block instead, take "from ' + b0.from + '" out of the block\'s first line and press this again.', [{ key: 'no', label: 'Close', main: true }]); }
      const r = Sch.intoBlock(src, S.findBreadboard, S.parseBreadboard, t => { const p = B && B.PARTS && B.PARTS[String(t).toLowerCase()]; return p ? p.kind : null; });
      if (r.error) return void choose('From drawing: no schematic in this file', 'Draw one in a comment with Edit > Diagram… (parts, wires, a ground or a supply), with a name at each wire that goes to a pin: P8, GND, 3.3V.', [{ key: 'no', label: 'Close', main: true }], r.error);
      const R = r.reading, n = R.parts.length + R.boxes.length, look = R.problems.length + r.errors.length;
      const rep = Sch.say(R, { subs: parsed.subs || [] }) + (r.errors.length ? '\n\nTHE BLOCK WOULD NOT BE TAKEN AS IT IS\n' + r.errors.map(e => '  ' + e.msg).join('\n') : '');
      const k = await choose(`From drawing: ${n} part${n === 1 ? '' : 's'}, ${R.nets.length} node${R.nets.length === 1 ? '' : 's'}` + (look ? `, ${look} to look at` : ''),
        (r.had ? `The block's ${r.had} part${r.had === 1 ? '' : 's'} will be replaced by the drawing's (its part and sub lines stay).` : 'A { breadboard } block will be written under the drawing.') + ' One Undo takes it back.',
        [{ key: 'yes', label: r.had ? 'Replace the block' : 'Write the block', main: true }, { key: 'no', label: 'Cancel' }], rep);
      if (k !== 'yes' || topText() !== src) return;
      setTopText(r.text); refresh(); select(null);
    }

    // ── part settings ──
    function cur(id, k) {
      const o = overrides.get(id); if (o && o[k] !== undefined) return o[k];
      const p = (view && view.parts.find(q => q.id === id)) || parsed.parts.find(q => q.id === id);
      return p ? p[k] : undefined;
    }
    function setPart(id, props) {
      overrides.set(id, Object.assign(overrides.get(id) || {}, props));
      if (view) { const p = view.parts.find(q => q.id === id); if (p) Object.assign(p, props); }
      post({ type: 'part', id, props });
      draw(); for (const fn of viewFns) { try { fn(view); } catch (e) {} }
    }
    let viewSig = null;                    // the last report drawn, as text (figures to four places): one that says the same draws nothing
    let gutAt = 0;                         // how far the picture is scrolled sideways: the row names are drawn there (render), and nothing under them is pressed
    function hitAt(e) {
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      if (gutAt > 0 && x < gutAt + 116) return null;
      for (let i = hits.length - 1; i >= 0; i--) { const h = hits[i]; if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h; }
      return null;
    }
    // ── editing from the window: every change is a change of the part's line in the source's block (it can be undone
    // there, and the running circuit follows as for any edit of the block) ──
    // (v239) the parts known by name for a kind of semiconductor: the app's own and the block's (its part lines)
    const partNames = kind => { sim(); const B = typeof BBParts !== 'undefined' ? BBParts : null; return B && B.partsList ? B.partsList(parsed.defs).filter(p => p.kind === kind).map(p => p.name) : []; };
    const flagsOf = kind => (FLAGS[kind] || []).concat(['d', 'npn', 'pnp', 'nmos', 'pmos'].includes(kind) ? partNames(kind).map(n => n.toLowerCase()) : []);
    const partPick = (p, w, own) => ['flag', 'Part', [['', own + ' (this kind\'s own)']].concat(partNames(p.kind).map(n => [n, n])), w.flags.length ? p.model : '', 'a part by its number: the app\'s own, and those this block defines with a "part" line (an AI can make one from a data sheet)'];
    const FLAGS = { led: Object.keys(LED_RGB), d: ['1n4148', '1n4001', '1n5817', 'schottky'], gen: ['dc', 'sine', 'square', 'triangle', 'saw', 'sweep', 'noise', 'log'], button: ['nc', 'no', 'pressed'], switch: ['on', 'off'], asw: ['low', 'high', 'activelow', 'activehigh', 'inverted', 'nc', 'no'] };
    // a part's line in the source: { src, at (the block's text in it), lines, k (its line), p (the part as parsed) }
    function lineOf(id) {
      const src = topText(), S = sim(), b = S && S.findBreadboard(src); if (!b) return null;
      const p = S.parseBreadboard(b.text).parts.find(q => q.id === id); if (!p) return null;
      return { src, at: src.indexOf(b.text, b.index), text: b.text, lines: b.text.split('\n'), k: p.line - 1, p };
    }
    function writeLines(L, lines) { setTopText(L.src.slice(0, L.at) + lines.join('\n') + L.src.slice(L.at + L.text.length)); refresh(); }
    // the line's words as the parser takes them: its name (if written), keyword, nodes, numbers, flag words, key=value options
    function words(l, kind) {
      const cm = /('|\/\/).*$/.exec(l), code = cm ? l.slice(0, cm.index) : l, comment = cm ? l.slice(cm.index) : '';
      let toks = code.trim().split(/[\s,]+/).filter(Boolean), id = null;
      if (/^[A-Za-z_]\w*:$/.test(toks[0])) id = toks.shift().slice(0, -1); else if (toks.length > 1 && toks[1] === ':') { id = toks[0]; toks = toks.slice(2); }
      const kw = toks.shift() || '', nets = [], nums = [], flags = [], opts = [];
      for (const t of toks) {
        const kv = /^([A-Za-z]\w*)=(.*)$/.exec(t);
        if (kv) opts.push([kv[1], kv[2]]);
        else if (flagsOf(kind).includes(t.toLowerCase())) flags.push(t.toLowerCase());      // (before the numbers: a part's name may begin with a digit - 2N7000)
        else if (/^[+-]?[\d.]/.test(t) && !/^3\.?3?V3?$/i.test(t)) nums.push(t);
        else nets.push(t);
      }
      return { indent: /^\s*/.exec(code)[0], code, comment, id, kw, nets, nums, flags, opts };
    }
    // (v241) a part of a sub-circuit's use (U1.R1): its line is the sub's own, shared by every use - the window works its
    // knobs, buttons and switches, and leaves its line to the block (no properties, no Delete)
    const subOf = id => { const q = parsed.parts.find(x => x.id === id); return q && q.sub ? q : null; };
    // (v241-pre6) a use of a sub-circuit by its name; one written on the board (not inside another sub) has a line of its
    // own: it can be selected (a right-click), given other nodes, deleted
    const useOf = id => (parsed.insts || []).find(u => u.id === id) || null;
    const subKey = id => { const u = useOf(id); return id + ' ' + (u ? u.of : ''); };      // (opened / closed is kept for this use OF THIS SUB: another program's U1 is another thing)
    const topUse = id => { const u = useOf(id); return u && !u.ext && !String(id).includes('.') ? u : null; };
    const allSel = () => selId ? [...new Set([...selMore, selId])] : [];
    const plain = id => { const q = parsed.parts.find(x => x.id === id); return !!q && !q.sub && !q.drawn; };
    // (v256-pre11) a part or a use the block's schematic brought: it is the drawing's (no line of the block to change or delete)
    const isDrawn = id => { const q = parsed.parts.find(x => x.id === id), u = useOf(id); return !!((q && q.drawn) || (u && u.drawn)); };
    // add: Shift-click - a part of the board joins (or leaves) the selection
    function select(id, add) {
      if (add && id && plain(id) && (!selId || plain(selId))) { if (id === selId) { const o = [...selMore].pop(); selMore.delete(o); selId = o || null; } else if (selMore.has(id)) selMore.delete(id); else { if (selId) selMore.add(selId); selId = id; } }
      else { selMore.clear(); selId = id; }
      if (id && isDrawn(id) && drawn) flash = { t: `${id} is drawn in the schematic ${drawn.name}: change it in the drawing`, until: Date.now() + 5000 };
      if (el) { el.querySelector('.bb-del').disabled = !selId || isDrawn(selId) || !!subOf(selId) || (!!useOf(selId) && !topUse(selId)); el.querySelector('.bb-mksub').disabled = !(allSel().length >= 2 && allSel().every(plain)); draw(); }
    }
    // a use's line in the source: { src, at, text, lines, k, u (the use), S (its sub) }
    function lineOfUse(id) {
      const src = topText(), Sm = sim(), b = Sm && Sm.findBreadboard(src); if (!b || String(id).includes('.')) return null;
      const P = Sm.parseBreadboard(b.text), u = (P.insts || []).find(q => q.id === id); if (!u) return null;
      return { src, at: src.indexOf(b.text, b.index), text: b.text, lines: b.text.split('\n'), k: u.line - 1, u, S: (P.subs || []).find(x => x.name.toLowerCase() === u.of.toLowerCase()) };
    }
    function removePart(id) {
      if (subOf(id)) return;
      const ids = allSel().includes(id) ? allSel() : [id], Ls = ids.map(q => useOf(q) ? lineOfUse(q) : lineOf(q)).filter(Boolean); if (!Ls.length) return;
      closeProps(); const L = Ls[0];
      for (const k of [...new Set(Ls.map(q => q.k))].sort((a, b) => b - a)) L.lines.splice(k, 1);
      for (const q of ids) overrides.delete(q); selMore.clear(); selId = null; writeLines(L, L.lines); select(null);
    }
    // the properties of a use (a right-click on its box, or on its header when it is open): its name and the node each
    // of the sub's nodes is on - Apply rewrites its line
    function openUseProps(id, cx, cy) {
      closeProps();
      const L = lineOfUse(id); if (!L || !L.S) return;
      const u = L.u, S = L.S, raw = L.lines[L.k], cm = /('|\/\/).*$/.exec(raw), code = cm ? raw.slice(0, cm.index) : raw, comment = cm ? raw.slice(cm.index) : '';
      const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      const given = {}; for (const t of code.trim().split(/[\s,]+/)) { const kv = /^([A-Za-z_]\w*)=(.*)$/.exec(t); if (kv) given[kv[1].toLowerCase()] = kv[2]; }      // (pre7: the values this use's line gives)
      const PV = S.params || [];
      props = D().createElement('div'); props.className = 'bb-props';
      props.innerHTML = `<div class="bb-props-head">Sub-circuit ${esc(u.of)} ${esc(u.id)}</div><label title="This use's name: its parts are NAME.R1 ..., its inner nodes NAME.node"><span>Name</span><input data-k="name" value="${esc(u.id)}" spellcheck="false"></label>` +
        S.nodes.map((n, i) => `<label title="The node (a pin, GND, 3V3 or a name) that the sub-circuit's ${esc(n)} is on"><span>${esc(n)}</span><input data-k="net${i}" value="${esc(u.nets[i])}" spellcheck="false"></label>`).join('') +
        PV.map((q, i) => `<label title="The sub-circuit's value ${esc(q.name)} for this use (empty: the sub's own, ${esc(q.def)})"><span>${esc(q.name)}</span><input data-k="val${i}" value="${esc(given[q.name.toLowerCase()] ?? '')}" placeholder="${esc(q.def)}" spellcheck="false"></label>`).join('') +
        `<div class="bb-props-err"></div><div class="bb-props-btns"><button class="ok main">Apply</button><button class="mkao" title="Make an add-on of this sub-circuit: it goes into your add-ons (Tools, Add-ons… - Export… there gives its file), and this program uses it from there - its sub ... end lines leave the block, each use of it becomes an { addon ${esc(u.of)} ... } block">Make add-on</button><button class="del">Delete part</button><button class="no">Close</button></div>`;
      D().body.append(props);
      placeProps(u.id, cx, cy);
      if (window.spin2front) window.spin2front(props); propsUp();
      const val = k => { const x = props.querySelector(`[data-k="${k}"]`); return x ? x.value.trim() : ''; };
      const apply = () => {
        const name = val('name') || u.id, nets = S.nodes.map((n, i) => val('net' + i) || u.nets[i]);
        const extra = PV.map((q, i) => [q.name, plainNum(val('val' + i))]).filter(([, v]) => v !== '').map(([k, v]) => k + '=' + v.replace(/\s+/g, ''));
        let next = `${/^\s*/.exec(code)[0]}${name}: ${u.of.padEnd(6)} ${nets.concat(extra).join(' ')}`; if (comment) next = next.padEnd(Math.max(next.length + 2, code.length)) + comment;
        const lines = L.lines.slice(); lines[L.k] = next;
        const chk = parse(lines.join('\n')), bad = chk.errors.find(x => x.line === L.k + 1) || (chk.errors.length > parsed.errors.length ? chk.errors[chk.errors.length - 1] : null);
        if (bad) { propsBad(bad.msg); return; }
        if (subOpen.has(subKey(u.id)) && name !== u.id) { subOpen.set(name + ' ' + u.of, subOpen.get(subKey(u.id))); subOpen.delete(subKey(u.id)); }
        closeProps(true); writeLines(L, lines); select(name);
      };
      props.querySelector('.ok').onclick = apply;
      props.querySelector('.del').onclick = () => removePart(u.id);
      props.querySelector('.mkao').onclick = () => { const r = makeAddon(u.of); if (r) props.querySelector('.bb-props-err').textContent = r; else closeProps(); };
      props.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') { e.preventDefault(); apply(); } else if (e.key === 'Escape') { e.preventDefault(); closeProps(true); } e.stopPropagation(); });
      const first = props.querySelector('[data-k="net0"]'); if (first) { first.focus(); first.select(); }
    }
    // (v241-pre9) MAKE ADD-ON: a sub of the block becomes an add-on that is a circuit (src/addons.js circuitOf), kept in
    // the person's add-ons; the program then uses it from there - the sub's lines leave the block, each use of it
    // written on the board becomes an { addon NAME U1 node=... } block ahead of the breadboard block. Its text says what
    // it is made of; the person (or an AI) writes the rest of its about. -> what is in the way, or null (done)
    function makeAddon(subName) {
      const src = topText(), Sm = sim(), b = Sm && Sm.findBreadboard(src), L = typeof window !== 'undefined' && window.spin2addons, V = typeof VAddons !== 'undefined' ? VAddons : null;
      if (!b || !L || !L.put || !V) return 'add-ons are not in this build';
      const P = Sm.parseBreadboard(b.text), S = (P.subs || []).find(x => x.name.toLowerCase() === String(subName).toLowerCase()); if (!S || !S.end) return 'no such sub-circuit in the block';
      if (!V.NAME_OK.test(S.name)) return `"${S.name}" cannot be an add-on's name`;
      const lines = b.text.split('\n'), body = lines.slice(S.line - 1, S.end);
      if (/[`\\]|\$\{/.test(body.join('\n'))) return 'its lines have a backtick, a backslash or ${ in them: an add-on\'s circuit cannot';
      const mine = u => u.of.toLowerCase() === S.name.toLowerCase();
      const inner = P.insts.filter(u => mine(u) && u.id.includes('.'));
      if (inner.length) return `another sub of the block uses ${S.name} (${inner[0].id}): it has to stay in the block`;
      const usesOther = P.insts.find(u => u.id.includes('.') && P.insts.some(t => mine(t) && u.id.startsWith(t.id + '.')));
      if (usesOther) return `${S.name} uses another sub (${usesOther.of}): an add-on's circuit is one sub - write its parts out in it first`;
      if (L.get(S.name) != null) return `there is an add-on called ${S.name} already (Tools, Add-ons…): give the sub another name first, or remove that one`;
      const tops = P.insts.filter(u => mine(u) && !u.id.includes('.'));
      const ind = Math.min(...body.filter(l => l.trim()).map(l => /^\s*/.exec(l)[0].length)), circ = body.map(l => '    ' + l.slice(Math.min(ind, /^\s*/.exec(l)[0].length)).replace(/\s+$/, '')).join('\n');
      const blockLine = u => `{ addon ${S.name} ${u.id}  ${S.nodes.map((n, i) => n + '=' + u.nets[i]).join(' ')}${S.params.filter(q => u.vals[q.name.toLowerCase()] !== undefined && u.vals[q.name.toLowerCase()] !== q.def).map(q => ' ' + q.name + '=' + u.vals[q.name.toLowerCase()]).join('')} }`;
      const text = `// ${S.name}: a sub-circuit (an add-on that is a CIRCUIT - no code), made from a program's breadboard block\naddon({\n  // == WHAT IT IS ==\n  about: { name: '${S.name}', describes: 'a sub-circuit: ${S.nodes.join(', ')}',\n    from: 'made in Propeller Bench from the parts of a program\\'s breadboard block',\n` +
        `    // how a program uses it: what an AI reads (addon use) before it writes for this add-on\n    use: \`HOW A PROGRAM USES IT. One block a use, near the program's top - each of its nodes (${S.nodes.join(', ')}) on a chip pin or on a\nnode of the breadboard by its name${S.params.length ? ', each of its values (' + S.params.map(q => q.name + '=' + q.def).join(' ') + ') if another is wanted' : ''}:\n  ${blockLine(tops[0] || { id: 'U1', nets: S.nodes.map(() => '?'), vals: {} })}\nIt is a circuit, not a device: no window, no view - its parts are a box in the Breadboard window (U1.R1 ...).\` },\n` +
        `  // == CIRCUIT ==\n  circuit: \`\n${circ}\`,\n});\n`;
      const c = V.compile(text); if (c.error) return 'it does not make an add-on: ' + c.error;
      const put = L.put(S.name, text, null); if (put && put.error) return put.error;
      // the program: the sub's lines and its uses out of the block, an { addon } block for each use ahead of it
      const drop = new Set(tops.map(u => u.line - 1)); for (let k = S.line - 1; k < S.end; k++) drop.add(k);
      const at = src.indexOf(b.text, b.index), kept = lines.filter((_, k) => !drop.has(k)).join('\n');
      const blocks = tops.map(blockLine).join('\n') + (tops.length ? '\n' : '');
      for (const u of tops) subOpen.delete(u.id + ' ' + u.of);
      selMore.clear(); selId = null;
      setTopText(src.slice(0, b.index) + blocks + src.slice(b.index, at) + kept + src.slice(at + b.text.length)); refresh(); select(null);
      flash = { t: `${S.name} is one of your add-ons now (Tools, Add-ons…; Export… there gives its file)`, until: Date.now() + 8000 }; draw();
      return null;
    }
    // (v241-pre9) a use that an { addon } block makes (an add-on that is a circuit): its properties are that block's -
    // each node, each value; Apply writes them into the block (VAddons.setInBlock), "Delete part" takes the block out
    const extUse = id => { const u = useOf(id); return u && u.ext && !String(id).includes('.') ? u : null; };
    function openAddonProps(id, cx, cy) {
      closeProps();
      const u = extUse(id), V = typeof VAddons !== 'undefined' ? VAddons : null; if (!u || !V) return;
      const src = topText(), S = (parsed.subs || []).find(x => x.name.toLowerCase() === u.of.toLowerCase()), B = V.findBlocks(src).find(a => a.type && a.name.replace(/\W/g, '_') === u.id); if (!S || !B) return;
      const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      const given = {}; for (const k in B.settings) given[k.toLowerCase()] = String(B.settings[k]);
      const PV = S.params || [];
      props = D().createElement('div'); props.className = 'bb-props';
      props.innerHTML = `<div class="bb-props-head">Add-on ${esc(B.type)} ${esc(u.id)}</div>` +
        S.nodes.map((n, i) => `<label title="The node (a pin, GND, 3V3 or a name) that its ${esc(n)} is on - written into its { addon } block"><span>${esc(n)}</span><input data-k="net${i}" value="${esc(u.nets[i])}" spellcheck="false"></label>`).join('') +
        PV.map((q, i) => `<label title="Its value ${esc(q.name)} (empty: its own, ${esc(q.def)})"><span>${esc(q.name)}</span><input data-k="val${i}" value="${esc(given[q.name.toLowerCase()] ?? '')}" placeholder="${esc(q.def)}" spellcheck="false"></label>`).join('') +
        `<div class="bb-props-err"></div><div class="bb-props-btns"><button class="ok main">Apply</button><button class="del">Delete part</button><button class="no">Close</button></div>`;
      D().body.append(props);
      placeProps(u.id, cx, cy);
      if (window.spin2front) window.spin2front(props); propsUp();
      const val = k => { const x = props.querySelector(`[data-k="${k}"]`); return x ? x.value.trim() : ''; };
      const apply = () => {
        let t = src; const Sm = sim();
        for (let i = 0; i < S.nodes.length; i++) { const v = val('net' + i) || u.nets[i]; if (!Sm || !/^[A-Za-z0-9_.]+$/.test(v) || /^\d/.test(v) && !/^3V3$/i.test(v)) { propsBad(`"${v}" is not a pin (P0..P63), GND, 3V3 or a node name`); return; } if (v !== u.nets[i]) t = V.setInBlock(t, B.name, S.nodes[i], v, true) || t; }
        for (let i = 0; i < PV.length; i++) { const v = plainNum(val('val' + i)), was = given[PV[i].name.toLowerCase()] ?? ''; if (v === was) continue; t = (v === '' ? V.unsetInBlock(t, B.name, PV[i].name) : V.setInBlock(t, B.name, PV[i].name, v, true)) || t; }
        if (t === src) return closeProps(true);
        const x = extraOf(t), chk = parse(blockOf(t)), bad = (x && x.errors[0]) || (chk.errors.length > parsed.errors.length ? chk.errors[chk.errors.length - 1].msg : null);
        if (bad) { propsBad(bad); return; }
        closeProps(true); setTopText(t); refresh();
      };
      props.querySelector('.ok').onclick = apply;
      props.querySelector('.del').onclick = () => { const t = V.removeFromBlock(src, B.name); closeProps(); if (t != null) { setTopText(t); refresh(); } };
      props.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') { e.preventDefault(); apply(); } else if (e.key === 'Escape') { e.preventDefault(); closeProps(true); } e.stopPropagation(); });
      const first = props.querySelector('[data-k="net0"]'); if (first) { first.focus(); first.select(); }
    }
    // MAKE SUB…: the selected parts' lines go into a sub ... end where the first of them stood, with one use of it
    // after. Its nodes: every pin of theirs (a pin becomes a node, io1 io2 ..., so the sub can be used on other pins)
    // and every node of theirs that something else is on - another part, a { scope } channel, an add-on's block; what
    // only they share stays inside (U1.name). GND and 3V3 stay the board's.
    async function makeSub() {
      const src = topText(), Sm = sim(), b = Sm && Sm.findBreadboard(src); if (!b) return;
      const P = Sm.parseBreadboard(b.text), sel = allSel().map(id => P.parts.find(q => q.id === id)).filter(q => q && !q.sub).sort((x, y) => x.line - y.line); if (sel.length < 2) return;
      const taken = new Set([...P.parts.map(q => q.id.toUpperCase()), ...(P.insts || []).map(u => u.id.toUpperCase()), ...(P.subs || []).map(x => x.name.toUpperCase())]);
      const fresh = pre => { let k = 1; while (taken.has((pre + k).toUpperCase())) k++; taken.add((pre + k).toUpperCase()); return pre + k; };
      const ask = window.benchAskText || ((t, x, v) => Promise.resolve(v));
      let name = await ask('Make a sub-circuit', `${sel.map(q => q.id).join(', ')} become one sub-circuit, used once where they stood. Its name:`, fresh('SUB'));
      if (name == null) return; name = String(name).trim(); if (!name) return;
      const rest = src.slice(0, b.index) + src.slice(b.index + b.length), elsewhere = (rest.match(/\{\{?[ \t]*(?:scope|addon)\b[^}]*\}/gi) || []).join('\n');
      const selSet = new Set(sel), other = new Set(); for (const q of P.parts) if (!selSet.has(q)) for (const n of q.nets) other.add(n);
      const watched = n => new RegExp('(^|[^\\w.])' + n.replace(/[.]/g, '\\.') + '($|[^\\w.])').test(elsewhere);
      const all = new Set(); for (const q of sel) for (const n of q.nets) all.add(n);
      const nodes = [], map = {}; let io = 0;
      for (const n of all) { if (n === 'GND' || n === '3V3') continue;
        if (/^P\d+$/.test(n)) { let nm; do nm = 'io' + (++io); while (all.has(nm)); map[n] = nm; nodes.push(n); }
        else if (other.has(n) || watched(n)) { map[n] = n; nodes.push(n); } }
      const say = t => { info.textContent = t; info.title = t; info.classList.add('bad'); };
      if (!nodes.length) return say('Make sub…: these parts touch nothing but GND and 3V3 - a sub-circuit needs a node');
      const L = b.text.split('\n'), idx = sel.map(q => q.line - 1), id = fresh('U');
      const body = idx.map(k => { const raw = L[k].trim(), cm = /('|\/\/).*$/.exec(raw), code = cm ? raw.slice(0, cm.index) : raw;
        return '    ' + code.replace(/(^|[\s,])([Pp]\d\d?)(?=$|[\s,])/g, (m, a, t) => map['P' + +t.slice(1)] ? a + map['P' + +t.slice(1)] : m) + (cm ? raw.slice(cm.index) : ''); });
      const block = [`  sub ${name} ${nodes.map(n => map[n]).join(' ')}`, ...body, '  end', `  ${id}: ${name} ${nodes.join(' ')}`];
      const lines = L.filter((_, k) => !idx.includes(k)); lines.splice(idx[0], 0, ...block);
      const chk = Sm.parseBreadboard(lines.join('\n')), bad = chk.errors.find(e => !P.errors.some(o => o.msg === e.msg));
      if (bad) return say('Make sub…: ' + bad.msg);
      closeProps(); for (const q of sel) overrides.delete(q.id); selMore.clear(); selId = null;
      setTopText(src.slice(0, src.indexOf(b.text, b.index)) + lines.join('\n') + src.slice(src.indexOf(b.text, b.index) + b.text.length)); refresh(); select(null);
    }
    // a number as the block writes it: 10k, 4.7k, 100n, 2.2u
    const short = v => fmt(v, '').replace(/\s+/g, '').replace('µ', 'u');
    // the properties of a part (right-click): its name, its nodes, its values - Apply rewrites its line
    // (lane 5, comfort A and J) THE PROPERTIES ARE LEFT THREE WAYS AND WRITE NOTHING UNLESS APPLIED: Esc, Close, and a press anywhere outside them - the page, another
    // window, this window's own bar (a press on the picture left them already; a press on the bar did not). Left by the keyboard, the focus is back in the window.
    let props = null, propsOff = null;
    function closeProps(back) { if (propsOff) { propsOff(); propsOff = null; } if (props) { props.remove(); props = null; if (back && el && !el.hidden) kb(); } }
    function propsUp() { const P = props; if (!P) return;
      propsOff = outside(t => P.contains(t) || !!(t.closest && t.closest('.ui-ask-back')), () => { if (props === P) closeProps(); });
      P.addEventListener('input', e => { if (e.target.classList) e.target.classList.remove('bad'); });
      P.querySelector('.no').onclick = () => closeProps(true); }
    // what a right click, a double click, Enter or the menu key opens for the thing of this name: a part's, a use's, or an add-on's use's properties
    function propsOf(id, cx, cy) {
      const u = useOf(id);
      if (u) { if (topUse(id)) { select(id); openUseProps(id, cx, cy); } else if (extUse(id)) openAddonProps(id, cx, cy); else { flash = { t: `${id} is a use inside another sub-circuit: it is changed in the block, in that sub's own lines`, until: Date.now() + 5000 }; draw(); } return; }
      select(id);
      const q = subOf(id); if (q) { flash = { t: `${id} is a part of the sub-circuit ${q.of}: it is changed in the block, in sub ${q.of}'s own lines`, until: Date.now() + 5000 }; draw(); return; }
      openProps(id, cx, cy);
    }
    // (lane 5, comfort K) a number typed as $FF, 0xFF, %1111_1111, 2_55 or 80,000 is that number in a value's box - read by the app's ONE reader of a typed number,
    // window.spin2values.numIn (STYLE-GUIDE 8). What it does not read as a whole number is left as typed: 10k, 4k7, 100n, 0.1, 50% are the block's own forms.
    const plainNum = v => { const t = String(v == null ? '' : v).replace(/\s+/g, ''), rd = typeof window !== 'undefined' && window.spin2values && window.spin2values.numIn, n = rd ? rd(t) : NaN;
      return Number.isNaN(n) || /^-?\d+$/.test(t) ? t : String(n); };
    // ... and one that cannot be read stays in its box, the box's edge red, the reason under it: the boxes changed since the form opened are the ones marked
    // (v267-pre14; Chip, 29 Dec 2026: "Can you make all these kinds of editing boxes aligned over the data they affect?") A PART'S FIELDS STAND AT THE
    // PART, not at the pointer: beside its column of the picture - at its right, or at its left when the page has no room there - with their top at
    // the part's own drawing. So the fields are in one place however the part was pressed (a right click, a double click, the keyboard), and the
    // part they change is never under them. A part that is not in the picture (none drawn yet): at the pointer, as before.
    function placeProps(id, cx, cy) {
      const W = Wn(), pw = props.offsetWidth, ph = props.offsetHeight, r = cv && cv.getBoundingClientRect(); let x = cx + 6, y = cy + 6;
      const col = hits.find(h => h.id === id && (h.kind === 'part' || h.kind === 'sub')), own = [...hits].reverse().find(h => h.id === id && h !== col) || col;
      if (r && r.width && col) { const L = r.left + col.x, R = L + col.w; if (R + 6 + pw <= W.innerWidth - 8) x = R + 6; else if (L - 6 - pw >= 4) x = L - 6 - pw; y = r.top + Math.max(0, own.y); props.dataset.at = 'part'; }
      props.style.left = Math.max(4, Math.min(W.innerWidth - pw - 8, x)) + 'px'; props.style.top = Math.max(4, Math.min(W.innerHeight - ph - 8, y)) + 'px';
    }
    function propsBad(msg) { if (!props) return; props.querySelector('.bb-props-err').textContent = msg; let first = null;
      for (const i of props.querySelectorAll('input[data-k], select[data-k]')) { const ch = i.value !== i.defaultValue && i.tagName === 'INPUT'; i.classList.toggle('bad', ch); if (ch && !first) first = i; }
      if (first) first.focus(); }
    function openProps(id, cx, cy) {
      closeProps(); closeMenu();
      if (subOf(id)) return;
      const L = lineOf(id); if (!L) return;
      const p = L.p, w = words(L.lines[L.k], p.kind), num = (i, d) => w.nums[i] !== undefined ? w.nums[i] : d;
      const ends = { opamp: ['In +', 'In -', 'Out', 'Vcc', 'Vee'], comp: ['In +', 'In -', 'Out', 'Vcc', 'Vee'], vreg: ['In', 'Out', 'Ground'], photo: ['Collector', 'Emitter'], ...(p.kind === 'switch' && p.nets.length === 3 ? { switch: ['Common', 'Up', 'Down'] } : {}), pot: ['One end', 'Wiper', 'Other end'], led: ['Anode (+)', 'Cathode (–)'], d: ['Anode (+)', 'Cathode (–)'], gen: ['Output', 'Reference'], asw: ['One end', 'Other end', 'Control'], npn: ['Collector', 'Base', 'Emitter'], pnp: ['Collector', 'Base', 'Emitter'], nmos: ['Drain', 'Gate', 'Source'], pmos: ['Drain', 'Gate', 'Source'] }[p.kind] || ['One end', 'Other end'];
      const F = [['name', 'Name', 'text', p.id]];
      p.nets.forEach((n, i) => F.push(['net' + i, ends[i] || 'Node', 'text', n, 'a pin (P0…), GND, 3V3, or a node name of your own']));
      const pct = v => Math.round(v * 100) + '%';
      if (p.kind === 'r') F.push(['v0', 'Resistance', 'text', num(0, short(p.r)), 'ohms: 220, 4k7, 10k, 1M']);
      else if (p.kind === 'c') F.push(['v0', 'Capacitance', 'text', num(0, short(p.c)), 'farads: 100n, 2.2u, 10p']);
      else if (p.kind === 'l') F.push(['v0', 'Inductance', 'text', num(0, short(p.l)), 'henries: 1m, 100u, 4u7'], ['o:r', 'Winding resistance', 'text', short(p.rs), 'ohms: the coil\'s wire (0.5 unless given)']);
      else if (p.kind === 'pot') F.push(['v0', 'Resistance', 'text', num(0, short(p.r))], ['v1', 'Wiper position', 'text', pct(p.pos), '0% .. 100% of the way from the other end to the first (the knob moves it while it runs)']);
      else if (p.kind === 'led') F.push(['flag', 'Colour', FLAGS.led, p.color]);
      else if (p.kind === 'd') F.push(['flag', 'Type', [...new Set(FLAGS.d.concat(partNames('d').map(n => n.toLowerCase())))], p.type], ['o:vf', 'Forward voltage', 'text', p.vf == null ? '' : String(p.vf), 'volts at 10 mA, in place of the type\'s own curve (empty: the type\'s)']);
      else if (p.kind === 'button') F.push(['flag', 'Contact', [['', 'normally open'], ['nc', 'normally closed']], p.nc ? 'nc' : '']);
      else if (p.kind === 'switch' && p.nets.length === 3) F.push(['flag', 'Position', [['up', 'up (common to Up)'], ['down', 'down (common to Down)']], p.on ? 'up' : 'down']);      // (v258: a toggle with two throws)
      else if (p.kind === 'switch') F.push(['flag', 'Position', [['', 'off'], ['on', 'on']], p.on ? 'on' : '']);
      else if (p.kind === 'photo') F.push(['o:led', 'Its LED', 'text', p.led || '', 'the LED of this circuit whose light it takes, by its name (empty: a level of light, set here or with the mouse)'], ['o:ctr', 'Transfer ratio', 'text', pct(p.ctr ?? 1), 'its collector\'s current as a share of the LED\'s (100% unless given)'], ['o:light', 'Light', 'text', pct(p.light ?? 0.5), 'with no LED: 0% (dark) .. 100% (2 mA at full light)']);
      else if (p.kind === 'ldr') F.push(['o:light', 'Light', 'text', pct(p.light), '0% (dark, 1 M) .. 100% (bright, 1 k)']);
      else if (p.kind === 'gen') F.push(['flag', 'Waveform', ['dc', 'sine', 'square', 'triangle', 'saw', 'sweep', 'noise'], p.spec.kind], ['v0', 'Centre', 'text', num(0, String(p.spec.v)), 'volts'], ['v1', 'Amplitude', 'text', num(1, String(p.spec.amp)), 'volts, peak'], ['v2', 'Frequency', 'text', num(2, short(p.spec.f)), 'hertz: 50, 1k, 2.5M'], ['o:r', 'Output resistance', 'text', short(p.r), 'ohms']);
      else if (p.kind === 'asw') F.push(['v0', 'On resistance', 'text', num(0, short(p.r)), 'ohms'], ['flag', 'Closes while its control is', [['high', 'high (above 1.65 V)'], ['low', 'low (below 1.65 V)']], p.inv ? 'low' : 'high']);
      else if (p.kind === 'nmos' || p.kind === 'pmos') F.push(partPick(p, w, p.kind === 'nmos' ? '2N7000' : 'BS250'));
      else if (p.kind === 'npn' || p.kind === 'pnp') F.push(partPick(p, w, p.kind === 'npn' ? '2N3904' : '2N3906'), ['o:hfe', 'Gain (hfe)', 'text', p.hfe == null ? '' : String(p.hfe), 'empty: the real part\'s gain, which moves with its current (a 2N3904: about 95 at 0.1 mA, 160 at 10 mA, 100 at 100 mA); a number fixes it']);
      const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      const names = { opamp: `Op-amp ${p.model || ''}`.trim(), comp: `Comparator ${p.model || ''}`.trim(), vreg: `Regulator ${p.model || ''}`.trim(), photo: 'Phototransistor', r: 'Resistor', c: 'Capacitor', l: 'Inductor', pot: 'Potentiometer', led: 'LED', d: 'Diode', button: 'Push button', switch: 'Switch', ldr: 'Light sensor', gen: 'Signal generator', asw: 'Analog switch', npn: `Transistor ${p.model || '2N3904'} (NPN)`, pnp: `Transistor ${p.model || '2N3906'} (PNP)`, nmos: `MOSFET ${p.model || ''} (N-channel)`, pmos: `MOSFET ${p.model || ''} (P-channel)`, wire: 'Wire' };
      props = D().createElement('div'); props.className = 'bb-props';
      props.innerHTML = `<div class="bb-props-head">${esc(names[p.kind] || p.kind)} ${esc(p.id)}</div>` + F.map(([k, label, type, val, hint]) =>
        `<label title="${esc(hint || '')}"><span>${esc(label)}</span>${Array.isArray(type) ? `<select data-k="${k}">${type.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}"${v === val ? ' selected' : ''}>${esc(t)}</option>`; }).join('')}</select>` : `<input data-k="${k}" value="${esc(val)}" spellcheck="false">`}</label>`).join('') +
        `<div class="bb-props-err"></div><div class="bb-props-btns"><button class="ok main">Apply</button><button class="del">Delete part</button><button class="no">Close</button></div>`;
      D().body.append(props);
      placeProps(p.id, cx, cy);
      if (window.spin2front) window.spin2front(props); propsUp();
      const val = k => { const x = props.querySelector(`[data-k="${k}"]`); return x ? x.value.trim() : undefined; };
      const apply = () => {
        const nets = p.nets.map((n, i) => val('net' + i) || n), nums = []; for (let i = 0; i < 3; i++) { const v = val('v' + i); if (v !== undefined && v !== '') nums[i] = plainNum(v); }
        const flag = val('flag'), keep = w.flags.filter(f => f === 'log' || (p.kind === 'button' && f === 'pressed'));
        const flags = (flag ? [flag] : []).concat(keep);
        const opts = w.opts.filter(([k]) => !F.some(f => f[0] === 'o:' + k.toLowerCase()) && !(p.kind === 'ldr' && k.toLowerCase() === 'light'));
        for (const f of F) if (f[0].startsWith('o:')) { const v = f[0] === 'o:led' ? val(f[0]) : plainNum(val(f[0])), was = w.opts.find(([k]) => k.toLowerCase() === f[0].slice(2)); if (v !== '' && (was || v !== f[3])) opts.push([f[0].slice(2), v]); }
        const name = val('name') || p.id, id = w.id !== null || name !== p.id ? name : null;
        let code = `${w.indent}${id ? id + ': ' : ''}${w.kw.padEnd(6)} ${[...nets, ...nums.filter(x => x !== undefined), ...flags, ...opts.map(([k, v]) => k + '=' + v)].join(' ')}`;
        if (w.comment) code = code.padEnd(Math.max(code.length + 2, w.code.length));
        const next = code + w.comment, lines = L.lines.slice(); lines[L.k] = next;
        const chk = parse(lines.join('\n')), bad = chk.errors.find(x => x.line === L.k + 1) || (chk.errors.length > parsed.errors.length ? chk.errors[chk.errors.length - 1] : null);
        if (bad) { propsBad(bad.msg); return; }
        overrides.delete(p.id); closeProps(true); writeLines(L, lines); select(name);
      };
      props.querySelector('.ok').onclick = apply;
      props.querySelector('.del').onclick = () => removePart(p.id);
      props.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') { e.preventDefault(); apply(); } else if (e.key === 'Escape') { e.preventDefault(); closeProps(true); } e.stopPropagation(); });
      const first = props.querySelector('[data-k="v0"], [data-k="flag"], [data-k="net0"]'); if (first) { first.focus(); if (first.select) first.select(); }
    }
    function down(e) {
      if (e.button === 2) return;                       // (right-click: the properties, on contextmenu)
      const h = hitAt(e); closeProps(); kb();      // (lane 5: a press anywhere on the picture puts the keys in this window - Delete, Ctrl+Z, the arrows)
      if (!h) { e.preventDefault(); select(null); return; }
      if (h.kind === 'sub') { e.preventDefault(); subOpen.set(subKey(h.id), !h.open); select(null); draw(); return; }      // (a use's box, or an opened one's header: open / close it)
      e.preventDefault(); cv.setPointerCapture && cv.setPointerCapture(e.pointerId);
      if (h.kind === 'part' && (e.shiftKey || e.ctrlKey || e.metaKey)) { select(h.id, true); return; }      // (Shift-click: one more part selected, or one fewer)
      if (h.id !== selId || selMore.size) select(h.id);
      if (h.kind === 'button') { drag = { h, kind: 'button' }; setPart(h.id, { pressed: true }); }
      else if (h.kind === 'switch') setPart(h.id, { on: !cur(h.id, 'on') });
      else if (h.kind === 'knob' || h.kind === 'light') { const k = h.kind === 'knob' ? 'pos' : 'light'; drag = { h, kind: k, y0: e.clientY, v0: cur(h.id, k) ?? 0.5 }; }
    }
    function moveDrag(e) { const d = drag; if (d.kind === 'pos' || d.kind === 'light') setPart(d.h.id, { [d.kind]: clamp01(d.v0 + (d.y0 - e.clientY) / 150) }); }
    function up() { if (drag && drag.kind === 'button' && !drag.h.latch) setPart(drag.h.id, { pressed: false }); drag = null; }
    // (lane 5, comfort A) WHAT IS IN THE HAND IS DROPPED BY ESC: a knob or a light being dragged goes back where it was, a push button held is let go
    function dropDrag() { const d = drag; if (!d) return false; drag = null; if (d.kind === 'button') setPart(d.h.id, { pressed: false }); else setPart(d.h.id, { [d.kind]: d.v0 }); return true; }
    // (lane 5, comfort H) CTRL+Z IN THIS WINDOW takes back what was done here: every change made from the window is an edit of the program's text (one step each), so it is
    // the editor's own undo, on the top file - and the picture follows at once. Ctrl+Y / Ctrl+Shift+Z does it again.
    function undo(again) { const E = window.editor, P = window.spin2project; if (!E || !E.undo) return;
      if (P && P.top && P.active !== P.top) P.activate(P.top);
      closeProps(); closeMenu(); if (again) E.redo(); else E.undo(); refresh();
      const there = id => parsed.parts.some(p => p.id === id) || !!useOf(id); for (const q of [...selMore]) if (!there(q)) selMore.delete(q); select(selId && there(selId) ? selId : null, false); }
    // (lane 5, comfort J) THE KEYBOARD ALONE: the window is in the Tab order (its focus is seen); Left / Right, Home / End walk the parts and the sub-circuits' boxes
    // as they stand in the picture; Enter (or the menu key) opens the selected one's properties - a box it opens or closes; Space flips the selected switch and holds
    // the selected push button while it is down; Up / Down turn the selected knob or light as the wheel does (Shift: 1%); Delete removes; Esc lets go.
    let order = [], colX = {}, keyHeld = null;
    const ctlOf = (id, kinds) => hits.find(h => h.id === id && kinds.includes(h.kind)) || null;
    function reveal(id) { const v = el.querySelector('.bb-view'), x = colX[id]; if (x === undefined || !v) return; if (x - 44 < v.scrollLeft + (v.scrollLeft ? 120 : 0)) v.scrollLeft = Math.max(0, x - 44 - 124); else if (x + 44 > v.scrollLeft + v.clientWidth) v.scrollLeft = x + 48 - v.clientWidth; }
    function keyDown(e) {
      const k = e.key, mod = e.ctrlKey || e.metaKey, tag = e.target.tagName;
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(tag)) return;
      if (mod && !e.altKey && /^[zy]$/i.test(k)) { e.preventDefault(); e.stopPropagation(); undo(/y/i.test(k) || e.shiftKey); return; }
      if (k === 'Escape') { if (dropDrag()) { e.preventDefault(); return; } closeProps(); select(null); return; }
      if (tag === 'BUTTON' || mod || e.altKey) return;                                    // (Enter and Space on a button of the bar are the button's)
      if ((k === 'Delete' || k === 'Backspace') && selId) { e.preventDefault(); removePart(selId); return; }
      if (k === 'ArrowRight' || k === 'ArrowLeft' || k === 'Home' || k === 'End') { if (!order.length) return; e.preventDefault(); const n = order.length, i = order.indexOf(selId);
        const j = k === 'Home' ? 0 : k === 'End' ? n - 1 : i < 0 ? (k === 'ArrowRight' ? 0 : n - 1) : Math.max(0, Math.min(n - 1, i + (k === 'ArrowRight' ? 1 : -1)));
        closeProps(); select(order[j]); reveal(order[j]); return; }
      if (!selId) return;
      if (k === 'ArrowUp' || k === 'ArrowDown') { const c = ctlOf(selId, ['knob', 'light']); if (!c) return; e.preventDefault(); const key = c.kind === 'knob' ? 'pos' : 'light'; setPart(selId, { [key]: clamp01((cur(selId, key) ?? 0.5) + (k === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 0.01 : 0.05)) }); return; }
      const box = hits.find(h => h.kind === 'sub' && h.id === selId);
      if (k === ' ') { const c = ctlOf(selId, ['switch', 'button']); e.preventDefault(); if (e.repeat) return;
        if (c && c.kind === 'switch') setPart(selId, { on: !cur(selId, 'on') }); else if (c) { keyHeld = selId; setPart(selId, { pressed: true }); } else if (box) { const id = selId; subOpen.set(subKey(id), !box.open); draw(); } return; }
      if (k === 'Enter' || k === 'ContextMenu' || (k === 'F10' && e.shiftKey)) { e.preventDefault(); const r = cv.getBoundingClientRect(), x = colX[selId] === undefined ? 200 : colX[selId];
        if (k === 'Enter' && box) { const id = selId; subOpen.set(subKey(id), !box.open); draw(); select(id); return; }
        propsOf(selId, Math.max(8, Math.min(Wn().innerWidth - 300, r.left + x + 20)), Math.max(8, Math.min(Wn().innerHeight - 260, r.top + 50))); }
    }

    // ── what to draw: the parts from the source (and the overrides), with the run's voltages if it has them ──
    function refresh() {
      const src = topText(), text = blockOf(src), x = extraOf(src), all = drawnAll(src), dr = all ? all.main : null, own0 = ownLines(src), own = own0 + (all ? all.lines.length : 0);
      parsed = parse(text);
      // (v256-pre11, v257-pre3) what the block's schematics brought - the main one's parts, the drawn sub-circuits' insides: parts
      // of a drawing, not lines of the block (changed in the drawing)
      drawn = dr; drawnSubs = all ? all.subs : [];
      if (all) { const segOf = l => all.segs.find(g => l - own0 - 1 >= g.at && l - own0 - 1 < g.at + g.n);
        for (const p of parsed.parts) if (p.line > own0 && p.line <= own) p.drawn = true; for (const u of parsed.insts || []) if (u.line > own0 && u.line <= own) u.drawn = u.ext = true;
        for (const e of parsed.errors) if (e.line > own0 && e.line <= own) { const g = segOf(e.line); e.msg = 'the schematic ' + (g ? g.name : '') + ': ' + e.msg; e.line = 0; }
        for (const d of [...all.subs, dr].filter(Boolean)) { if (d.error) parsed.errors.unshift({ line: 0, msg: d.error });
          for (const q of d.problems) parsed.errors.push({ line: 0, msg: 'the schematic ' + d.name + ', line ' + q.line + ' of the file: ' + q.msg }); } }
      // (pre8) what an add-on's circuit made: not lines of the block - nothing of it is changed from this window
      if (x) { for (const p of parsed.parts) if (p.line > own) p.ext = true; for (const u of parsed.insts || []) if (u.line > own) u.ext = true; for (const S of parsed.subs || []) if (S.line > own) S.ext = true;
        for (const e of parsed.errors) if (e.line > own) { e.msg = 'an add-on\'s circuit: ' + e.msg; e.line = 0; }
        for (const m of x.errors) parsed.errors.push({ line: 0, msg: m }); }
      if (el) draw();
      return text;
    }
    // (lane 5, after stage 1; the integrator: "the Breadboard's bar grew by the ? and the dock with it ... give the 37 px back (the bar's buttons can stand closer,
    // or From drawing... and Make sub... can fold first)") THE BAR IS MEASURED BY WHAT IT HOLDS, AND FOLDS WHEN THERE IS NO ROOM FOR IT.
    // bar() is the arithmetic: the title, the buttons, the icons at their own widths, the bar's 8 px between two things and its padding, the state's words at what
    // they are - 72 px at most to count ("not running" whole), a problem's sentence up to 360 where there is room for it. It gives
    //   ask   the whole bar, nothing folded, the sentence at what it asks: what the window asks for (--bb-w; the picture is that wide at least, NO WIDER - before, it
    //         was 64 px for the words whether there were any, 4 px a thing, and the picture's scroll-bar room on top: 37 px more than the bar, and the dock with it);
    //   k     how many of From drawing..., Make sub..., Source (in that order) do not fit in the room there is - the column's widest (60% of the page, or as its
    //         divider was dragged), a floating window's page - and go into "More" instead. At 1024 px the docked bar was 690 px in a column of 614, and the
    //         column got a sideways scroll bar; it folds now, and none is cut or squeezed (the buttons' words do not wrap: style.css).
    // (v261-pre4) ... and where even that is too wide - the column's divider dragged far over, a detached window made narrow by hand - Examples and then Delete go
    // into More too. Add part, More and the window's own buttons are the least there is: about 330 px.
    const FOLD = ['.bb-draw', '.bb-mksub', '.bb-src', '.bb-ex', '.bb-del'];
    let barDrawn = 0, folded = 0, headWas = 0, foldW = null, iwWas = 0;
    function bar() {
      const h = el && el.querySelector('.vp2-analog-head'); if (!h) return { ask: 0, k: 0 };
      const B = FOLD.map(c => el.querySelector(c)), more = el.querySelector('.bb-more'), info = el.querySelector('.bb-info'), btns = el.querySelector('.bb-btns');
      if (!foldW || !foldW.ok) { const was = B.map(b => b.hidden), mw = more.hidden; B.forEach(b => { if (b.hidden) b.hidden = false; }); if (more.hidden) more.hidden = false;      // (their widths, measured once while all are shown)
        foldW = { b: B.map(b => b.offsetWidth + 3), more: more.offsetWidth + 3, ok: more.offsetWidth > 0 }; B.forEach((b, i) => { if (b.hidden !== was[i]) b.hidden = was[i]; }); if (more.hidden !== mw) more.hidden = mw; }
      // THE STATE'S WORDS HAVE ONE SET ROOM - the wider of "live" and "off" - so that the bar, the window and the picture in it do not move when a run starts or
      // stops (a docked window stands at the page's right: a bar 50 px wider for "not running" moved the whole picture 50 px left under the pointer). A problem's
      // sentence, or what the window has just done, asks for more - 360 px at most, and no more than its column or page has: it is cut with "..." there, its
      // hover has it whole.
      const cs = getComputedStyle(info), m = bar.m || (bar.m = document.createElement('canvas').getContext('2d')); m.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const wide = t => Math.ceil(m.measureText(t).width) + 2, words = info.textContent, ROOM = Math.max(wide('live'), wide('off')), tw = words ? wide(words) : 0, wState = words ? ROOM : 0;
      // (by where its things stand: from the bar's left edge to the title's right, and from the buttons' left to the last thing's right and the bar's padding - the
      // words, and any slack, lie between those two and are not counted; so the window gets narrower again when a long sentence goes)
      const R = x => x.getBoundingClientRect(), hr = R(h), last = h.lastElementChild, title = h.querySelector('.mon-title');
      const hs = getComputedStyle(h), gap = parseFloat(hs.columnGap) || 0, pad = parseFloat(hs.paddingRight) || 0, im = parseFloat(getComputedStyle(info).marginLeft) || 0;      // (a docked window's bar is closer set: 4 px and 2, not 8 and 8)
      const kNow = B.filter(b => b.hidden).length, base = (R(title).right - hr.left) + gap + (R(last).right - R(btns).left) + pad + foldW.b.slice(0, kNow).reduce((a, x) => a + x, 0) - (kNow ? foldW.more : 0);
      const need = (k, iw) => Math.ceil(base - foldW.b.slice(0, k).reduce((a, x) => a + x, 0) + (k ? foldW.more : 0) + (iw ? iw + gap + im : 0));
      const dock = el.classList.contains('docked') ? el.parentElement : null, win = Wn();
      let room = win.innerWidth - (el.classList.contains('popped') ? 14 : 22);
      if (dock) { const mx = getComputedStyle(dock).maxWidth, par = dock.parentElement ? dock.parentElement.clientWidth : win.innerWidth; room = Math.max(/%$/.test(mx) ? Math.floor(par * parseFloat(mx) / 100) : dock.clientWidth, dock.clientWidth) - 12 - 14; }
      let k = 0; while (k < FOLD.length && need(k, wState) > room) k++;
      // (a floating window grows from the edge it is held by - its right one where it opens, its left one once it was dragged: the sentence gets no more room
      // than the page has on that side, or the window's other edge, with its title, went off the page - 17 px of it on a 1024 px page)
      let side = room; if (!dock && !el.classList.contains('popped')) { const er = R(el); side = (el.style.left && el.style.left !== 'auto' ? win.innerWidth - er.left : er.right) - 8; }
      const iw = !words ? 0 : Math.max(ROOM, Math.min(tw, 360, Math.floor(Math.min(room, side) - need(k, 0) - gap - im)));      // (the room the words are given: the bar is at least that wide)
      return { ask: need(0, wState), k, B, more, info, iw };
    }
    // the picture's least width: the bar's, less the window's own edge and the picture's scroll-bar room - and never wider than a floating window's page can show
    const barW = () => { const a = bar().ask - 12; return !el || el.classList.contains('docked') || el.classList.contains('popped') ? a : Math.min(a, Wn().innerWidth - 72); };
    function fitBar() { const r = bar(); if (!r.B) return; r.B.forEach((b, i) => { const h = i < r.k; if (b.hidden !== h) b.hidden = h; }); if (r.more.hidden !== !r.k) r.more.hidden = !r.k; if (!r.k && menuEl && menuEl._anchor === r.more) closeMenu(); folded = r.k;
      const mw = r.iw ? r.iw + 'px' : ''; if (r.info.style.minWidth !== mw) r.info.style.minWidth = mw; iwWas = r.iw; }
    if (typeof MutationObserver !== 'undefined') new MutationObserver(() => { if (el && !el.hidden) draw(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });      // (another theme: its words' colour is read again)
    function draw() {
      if (!el || el.hidden) return;
      const parts = parsed.parts.map(p => {
        const v = view && view.parts.find(q => q.id === p.id && q.kind === p.kind);
        return Object.assign({}, p, v ? { i: v.i, glowI: v.glowI, v: v.v, closed: v.closed, st: v.st, ib: v.ib, gain: v.hfe } : {}, overrides.get(p.id) || {});
      });
      for (const q of [...selMore]) if (!parts.some(p => p.id === q)) selMore.delete(q);
      if (selId && !parts.some(p => p.id === selId) && !useOf(selId)) { selId = [...selMore].pop() || null; if (selId) selMore.delete(selId); el.querySelector('.bb-del').disabled = !selId; el.querySelector('.bb-mksub').disabled = true; }
      const err = parsed.errors;
      { const nt = el.querySelector('.bb-note-from'); if (nt) { const t = drawn ? 'The parts and wires are the schematic ' + drawn.name + ' (the block says from ' + drawn.name + '), read at each Run: change them in the drawing. What is added here goes in the block. ' : ''; if (nt.textContent !== t) { nt.textContent = t; const o = el.querySelector('.bb-note-own'); if (o) o.hidden = !!drawn; nt.parentNode.classList.toggle('from', !!drawn); } } }
      let say = err.length ? `${err.length} problem${err.length > 1 ? 's' : ''}: ${err[0].line ? 'line ' + err[0].line + ': ' : ''}${err[0].msg}` : !parts.length ? '' : view ? 'live' : 'off';
      // (lane 5, comfort G) NOTHING IS WRITTEN THAT HAS NOT CHANGED: a report comes 28 times a second while a program runs, and each one set the bar's hover and the
      // canvas's width and height anew - 843 changes in ten seconds of a circuit that stood still (the robot's count). The hover is written when it differs; the
      // canvas keeps its size and is wiped (sized()); and a report that says what the last one said draws nothing at all (update()).
      let tt = err.length ? err.map(x => (x.line ? `line ${x.line}: ` : '') + x.msg).join('\n') : !parts.length ? '' : view ? 'Live: the parts are in the running program\'s circuit - their volts and currents are shown as they are now' : 'Off: no program is running, so the parts show no volts. Run the program on the Virtual chip and the board is live';
      info.classList.toggle('bad', !!err.length);
      if (flash && !err.length) { if (Date.now() < flash.until) say = tt = flash.t; else flash = null; }      // (what the window has just done, said for a few seconds)
      if (info.textContent !== say) info.textContent = say; if (info.title !== tt) info.title = tt;
      fitBar();
      render(parts);
    }
    // rows: 3V3, the pins, other nodes, GND; columns: the parts
    // the canvas at this size, empty and with a fresh context: its size is written only when it changes (setting it again is a change of the page, and wipes it too)
    function sized(ctx, w, h, dpr) { const pw = Math.floor(w * dpr), ph = Math.floor(h * dpr), sw = w + 'px', sh = h + 'px';
      if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; } else if (ctx.reset) ctx.reset(); else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, pw, ph); ctx.globalAlpha = 1; ctx.setLineDash([]); ctx.textBaseline = 'alphabetic'; ctx.lineWidth = 1; }
      if (cv.style.width !== sw) cv.style.width = sw; if (cv.style.height !== sh) cv.style.height = sh; }
    function render(parts) {
      const dpr = window.devicePixelRatio || 1, ctx = cv.getContext('2d');
      // (v241-pre2) A USE OF A SUB-CIRCUIT IS ONE BOX until it is opened: a column with a dot on each row it joins, the
      // sub's own name for that node beside it; its inner nodes have no rows. A click opens it in place - its parts,
      // their rows, a frame round them whose header closes it again. One that holds a control (a button, a switch, a
      // knob, a light) starts open, so the control can be worked. A use inside a use is a box inside the opened one.
      const uses = {}, subN = {}; for (const u of parsed.insts || []) uses[u.id] = u; for (const S of parsed.subs || []) subN[S.name.toLowerCase()] = S;
      const chain = p => { if (!p.sub) return []; const a = p.sub.split('.'); return a.map((_, k) => a.slice(0, k + 1).join('.')).filter(id => uses[id]); };
      const isOpen = id => subOpen.get(subKey(id)) === true;      // (pre6: closed until opened - what it has to work is on its face)
      const CTL = ['button', 'switch', 'pot', 'ldr', 'led'], ctlOf = it => it.inside.filter(q => CTL.includes(q.kind)).sort((a, b) => (a.kind === 'led') - (b.kind === 'led')),      // (pre9: its LEDs too, after what is worked)
        boxH = (it, y1, y2) => Math.max(y2 - y1 + 30, ctlOf(it).length ? 14 + 30 * ctlOf(it).length : 0);
      const items = [], boxes = {}, frames = {};
      const mark = ids => ids.forEach((id, d) => { const f = frames[id] || (frames[id] = { id, d, a: items.length, b: items.length }); f.b = items.length; });
      for (const p of parts) {
        const ch = chain(p), k = ch.findIndex(id => !isOpen(id));
        if (k >= 0) { const id = ch[k]; if (!boxes[id]) { mark(ch.slice(0, k)); items.push(boxes[id] = { box: uses[id], inside: [], nets: uses[id].nets }); } boxes[id].inside.push(p); continue; }
        mark(ch); items.push({ p, nets: p.nets });
      }
      order = items.map(it => it.box ? it.box.id : it.p.id); colX = {}; items.forEach((it, i) => { colX[it.box ? it.box.id : it.p.id] = 128 + 44 + i * 84; });
      const depth = Object.values(frames).reduce((a, f) => Math.max(a, f.d + 1), 0);
      const names = [], add = n => { if (!names.includes(n)) names.push(n); };
      for (const it of items) for (const n of it.nets) add(n);
      const pins = names.filter(n => /^P\d+$/.test(n)).sort((a, b) => +a.slice(1) - +b.slice(1)), others = names.filter(n => !/^P\d+$/.test(n) && n !== '3V3' && n !== 'GND');
      const rows = ['3V3', ...pins, ...others, 'GND'];
      const RH = 46, GUT = 128, CW = 84, top = 22 + 14 * depth;
      let H = top + (rows.length - 1) * RH + 50;
      for (const it of items) if (it.box) { const uy = it.nets.map(n => top + rows.indexOf(n) * RH), y1 = Math.min(...uy); H = Math.max(H, y1 - 15 + boxH(it, y1, Math.max(...uy)) + 32); }      // (a box with controls on its face may reach below its rows)
      // (v255-pre1) THE PICTURE IS AS WIDE AS THE WINDOW'S TITLE BAR AT LEAST: a small circuit left the window wider than
      // its picture (the bar's buttons set the width), with dead space beside it - the rails now run the window's width.
      // The bar is measured by its fixed things (the title, the buttons) and a set room for the state's words, so the
      // picture does not change size as those words do.
      const barNow = barW(); barDrawn = barNow;
      // (docked, the window asks for its bar's and its picture's width and gets what its column has: the picture's bare part is then as wide as the view, no wider)
      const fill = need => { const ask = Math.max(need, barNow); if (el._bbw !== ask) { el._bbw = ask; el.style.setProperty('--bb-w', ask + 'px'); }
        const hd = el.querySelector('.vp2-analog-head'); headWas = hd ? hd.clientWidth : 0;
        if (!el.classList.contains('docked') && !el.classList.contains('popped')) return ask; const v = el.querySelector('.bb-view'); return Math.max(need, v.clientWidth); };      // (docked: the rails run the view's width, whatever the column gave it; detached the same, whatever the person made the window - the picture was as wide as the whole unfolded bar there, and a narrow window scrolled sideways over nothing)
      const W = parts.length ? fill(GUT + Math.max(1, items.length) * CW + 30) : 0;
      if (!parts.length) {
        const W0 = fill(Math.min(460, Math.max(300, Wn().innerWidth - 72)));
        sized(ctx, W0, 120, dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W0, 120);
        ctx.fillStyle = '#969eae'; ctx.font = '12px Bench UI, system-ui, sans-serif';      // (lane 5: the picture's ground is dark in every theme - style.css, LANE 5 - so its quiet words are the dark scheme's; v260-pre22 had them follow the theme, on a ground that did)
        ['No breadboard in this program yet.', 'Add parts with “Add part”, or open one of the Examples.', 'The parts go in a { breadboard … } comment block, one per line,', 'e.g.  pot P0 10k 50%   or   r P8 a 220 / led a GND red'].forEach((s, i) => ctx.fillText(s, 14, 26 + i * 22));
        hits = []; return;
      }
      sized(ctx, W, H, dpr);
      // (lane 5; the robot's walk, batches 6 to 9: "div.bb-view 1250 in 1101 - if the drawing is meant to be panned by that bar, say so") IT IS SAID ON THE VIEW
      // ITSELF: data-pans="circuit" while the circuit's own columns need more width than the window has - then the sideways bar is the way to the rest of it (the
      // rows' names stay in view). A sideways bar WITHOUT it is a fault. Written only when it changes.
      { const v = el.querySelector('.bb-view'), need = GUT + Math.max(1, items.length) * CW + 30, p = v && need > v.clientWidth + 1 ? 'circuit' : ''; if (v && (v.dataset.pans || '') !== p) { if (p) v.dataset.pans = p; else delete v.dataset.pans; } }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      const yOf = n => top + rows.indexOf(n) * RH;
      // where a part's body goes: in the gap between two neighbouring rows inside its span (not on a row it doesn't
      // join), the one nearest to `near`
      const gapMid = (y1, y2, near) => { let best = (y1 + y2) / 2, d = Infinity; for (let y = y1; y + RH <= y2 + 0.5; y += RH) { const m = y + RH / 2; if (Math.abs(m - near) < d) { d = Math.abs(m - near); best = m; } } return best; };
      const nodes = view ? view.nodes : {};
      // rows
      ctx.font = '12px Bench UI, system-ui, sans-serif'; ctx.textBaseline = 'middle';
      const railOf = n => n === '3V3' ? '#d9534f' : n === 'GND' ? '#5b8bd6' : /^P/.test(n) ? '#3fb6a8' : '#7d8596';
      // a row's name, its volts and a pin's level, dx to the right of their place (0: where they stand; scrolled, they are drawn again over the picture's left edge)
      const rowNames = dx => rows.forEach(n => { const y = yOf(n);
        ctx.textBaseline = 'middle'; ctx.fillStyle = railOf(n); ctx.font = '600 12px Bench UI, system-ui, sans-serif'; ctx.fillText(n, dx + 8, y - 7);
        const v = nodes[n];
        if (v !== undefined) {
          ctx.font = '11px "Spin2Mono", monospace'; ctx.fillStyle = '#c8cdd8'; ctx.fillText(v.toFixed(3) + ' V', dx + 8, y + 8);
          if (/^P\d+$/.test(n)) { const hi = v > 1.65; ctx.fillStyle = hi ? '#e6c14a' : '#4a5160'; ctx.beginPath(); ctx.arc(dx + GUT - 22, y + 8, 4, 0, 7); ctx.fill(); ctx.fillStyle = '#7d8596'; ctx.font = '10px Bench UI, system-ui, sans-serif'; ctx.fillText(hi ? 'H' : 'L', dx + GUT - 14, y + 8); }
        } });
      rows.forEach(n => {
        const y = yOf(n), rail = railOf(n);
        ctx.strokeStyle = rail; ctx.globalAlpha = n === '3V3' || n === 'GND' ? 0.9 : 0.55; ctx.lineWidth = n === '3V3' || n === 'GND' ? 2.5 : 1.5;
        ctx.beginPath(); ctx.moveTo(GUT - 8, y); ctx.lineTo(W - 10, y); ctx.stroke(); ctx.globalAlpha = 1;
      });
      rowNames(0);
      // parts
      hits = [];
      const fit = (t, w) => { if (ctx.measureText(t).width <= w) return t; while (t.length > 1 && ctx.measureText(t + '…').width > w) t = t.slice(0, -1); return t + '…'; };
      const local = p => p.sub ? p.id.slice(p.sub.length + 1) : p.id;
      items.forEach((it, i) => {
        let x = GUT + 44 + i * CW;
        if (it.box) {
          const u = it.box, S = subN[u.of.toLowerCase()] || { nodes: [] }, uy = u.nets.map(yOf), y1 = Math.min(...uy), y2 = Math.max(...uy), bx = x - 36, bw = 72, by = y1 - 15, bh = boxH(it, y1, y2), ctl = ctlOf(it), on = u.id === selId;
          ctx.fillStyle = on ? '#222c44' : '#1b2130'; ctx.strokeStyle = on ? '#9db8ff' : '#8fa3c8'; ctx.lineWidth = on ? 2 : 1.4; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(bx, by, bw, bh, 5) : ctx.rect(bx, by, bw, bh); ctx.fill(); ctx.stroke();
          ctx.textBaseline = 'middle'; ctx.font = '10px Bench UI, system-ui, sans-serif';
          [...new Set(u.nets)].forEach(n => { const y = yOf(n), nm = S.nodes.filter((_, k) => u.nets[k] === n).join(' ');
            ctx.fillStyle = '#c8cdd8'; ctx.beginPath(); ctx.arc(bx, y, 3, 0, 7); ctx.fill(); ctx.fillText(fit(nm, ctl.length ? 30 : bw - 12), bx + 7, y); });
          if (y2 > y1 && !ctl.length) { ctx.fillStyle = '#8fa3c8'; ctx.font = '600 10px Bench UI, system-ui, sans-serif'; const t = fit(u.of, bw - 8); ctx.fillText(t, x - ctx.measureText(t).width / 2, gapMid(y1, y2, (y1 + y2) / 2)); }
          ctx.fillStyle = '#8fa3c8'; ctx.font = '600 10px Bench UI, system-ui, sans-serif'; ctx.textBaseline = 'alphabetic'; { const t = fit('▸ ' + local({ id: u.id, sub: u.id.includes('.') ? u.id.slice(0, u.id.lastIndexOf('.')) : '' }) + (y2 > y1 && !ctl.length ? '' : ' ' + u.of), CW - 6); ctx.fillText(t, x - 38, H - 10); }
          hits.push({ kind: 'sub', id: u.id, open: false, x: x - 44, y: 0, w: CW, h: H, tip: `${u.id}: a ${u.of} sub-circuit - ${S.nodes.map((n, k) => n + ' on ' + u.nets[k] + (nodes[u.nets[k]] !== undefined ? ' (' + nodes[u.nets[k]].toFixed(2) + ' V)' : '')).join(', ')}${(S.params || []).length ? '; ' + S.params.map(q => q.name + '=' + ((u.vals || {})[q.name.toLowerCase()] ?? q.def)).join(' ') : ''}. Inside: ${it.inside.map(q => q.id.slice(u.id.length + 1)).join(' ')}. Click to open it${topUse(u.id) ? ', right-click for its name and nodes' : extUse(u.id) ? ', right-click for its nodes and values (its { addon } block)' : u.ext ? ' (of an add-on)' : ''}.` });
          // (pre6) what is in it to work, on its face: each button, switch, knob and light of its parts, by the same hits
          ctl.forEach((q, j) => { const cx = x + 18, cy = by + 21 + j * 30, nm = q.id.slice(u.id.length + 1);
            if (q.kind === 'button') { const dn = !!q.pressed; ctx.fillStyle = dn ? '#7fd17a' : '#2a3140'; ctx.strokeStyle = dn ? '#7fd17a' : '#e6c14a'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(cx - 12, cy - 9, 24, 18, 4) : ctx.rect(cx - 12, cy - 9, 24, 18); ctx.fill(); ctx.stroke();
              hits.push({ kind: 'button', id: q.id, x: cx - 14, y: cy - 12, w: 28, h: 24, tip: `${nm}: a push button in ${u.id} - hold to press it` }); }
            else if (q.kind === 'switch') { const sw = !!q.on; ctx.fillStyle = sw ? '#31503a' : '#2a3140'; ctx.strokeStyle = sw ? '#7fd17a' : '#e6c14a'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(cx - 13, cy - 7, 26, 14, 7) : ctx.rect(cx - 13, cy - 7, 26, 14); ctx.fill(); ctx.stroke();
              ctx.fillStyle = sw ? '#7fd17a' : '#e6c14a'; ctx.beginPath(); ctx.arc(sw ? cx + 6 : cx - 6, cy, 5, 0, 7); ctx.fill();
              hits.push({ kind: 'switch', id: q.id, x: cx - 14, y: cy - 12, w: 28, h: 24, tip: `${nm}: a switch in ${u.id} (${sw ? 'on' : 'off'}) - click to turn it` }); }
            else if (q.kind === 'pot') { knob(ctx, cx, cy, q.pos ?? 0.5, '#e6c14a'); hits.push({ kind: 'knob', id: q.id, x: cx - 14, y: cy - 14, w: 28, h: 28, tip: `${nm}: a potentiometer in ${u.id} (${Math.round((q.pos ?? 0.5) * 100)}%) - drag up or down, or the wheel` }); }
            else if (q.kind === 'led') { const rgb = LED_RGB[q.color] || LED_RGB.red, lit = view ? Math.min(1, Math.sqrt(Math.max(0, (q.glowI ?? q.i) || 0) / 0.006)) : 0;      // (an LED inside: seen through the box, as bright as it is)
              if (lit > 0.02) { const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, 15); g.addColorStop(0, `rgba(${rgb},${0.85 * lit})`); g.addColorStop(1, `rgba(${rgb},0)`); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, 15, 0, 7); ctx.fill(); }
              ctx.fillStyle = `rgba(${rgb},${0.3 + 0.7 * lit})`; ctx.strokeStyle = `rgb(${rgb})`; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(cx, cy, 6, 0, 7); ctx.fill(); ctx.stroke(); }
            else { knob(ctx, cx, cy, q.light ?? 0.5, '#ffd75e', true); hits.push({ kind: 'light', id: q.id, x: cx - 14, y: cy - 14, w: 28, h: 28, tip: `${nm}: a light sensor in ${u.id} (light ${Math.round((q.light ?? 0.5) * 100)}%) - drag up or down, or the wheel` }); }
          });
          return;
        }
        const p = it.p;
        const ys = p.nets.map(yOf);
        // the part's column: a click selects it, a right-click opens its properties (its own controls lie on top)
        hits.push({ kind: 'part', id: p.id, x: x - 44, y: 0, w: CW, h: H, tip: p.sub ? `${p.id}: a part of ${p.sub}, a ${p.of} sub-circuit - it is changed in the block, in sub ${p.of}'s own lines (line ${p.line} of the block)` : `${p.id}: click to select (Delete removes it), double-click or right-click for its properties` });
        if (p.id === selId || selMore.has(p.id)) { ctx.fillStyle = 'rgba(90,140,255,0.10)'; ctx.strokeStyle = 'rgba(120,165,255,0.75)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.rect(x - 42.5, 4.5, CW - 3, H - 9); ctx.fill(); ctx.stroke(); }
        ctx.strokeStyle = '#c8cdd8'; ctx.fillStyle = '#c8cdd8'; ctx.lineWidth = 1.6;
        const dot = y => { ctx.fillStyle = '#e6e9ef'; ctx.beginPath(); ctx.arc(x, y, 3.2, 0, 7); ctx.fill(); };
        const label = (s, y, col = '#aab3c2') => { ctx.fillStyle = col; ctx.font = '11px Bench UI, system-ui, sans-serif'; ctx.textBaseline = 'middle'; ctx.fillText(s, x + 10, y); };
        if (p.kind === 'pot') {
          const [ya, yw, yb] = ys, y1 = Math.min(ya, yb), y2 = Math.max(ya, yb), mid = gapMid(y1, y2, yw), L = Math.max(18, Math.min(34, y2 - y1 - 12));
          lead(ctx, x, y1, y2, mid - L / 2, mid + L / 2); zig(ctx, x, mid - L / 2, mid + L / 2); dot(ya); dot(yb);
          const pos = p.pos ?? 0.5, wy = ya < yb ? mid + L / 2 - pos * L : mid - L / 2 + pos * L;
          // the wiper: an arrow into the track from the right, then to its row
          ctx.strokeStyle = '#e6c14a'; ctx.beginPath(); ctx.moveTo(x + 14, wy); ctx.lineTo(x + 5, wy); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(x + 5, wy); ctx.lineTo(x + 9, wy - 3); ctx.lineTo(x + 9, wy + 3); ctx.fillStyle = '#e6c14a'; ctx.fill();
          ctx.beginPath(); ctx.moveTo(x + 14, wy); ctx.lineTo(x + 14, yw); ctx.stroke(); ctx.fillStyle = '#e6c14a'; ctx.beginPath(); ctx.arc(x + 14, yw, 3.2, 0, 7); ctx.fill();
          knob(ctx, x - 30, mid, pos, '#e6c14a'); hits.push({ kind: 'knob', id: p.id, x: x - 44, y: mid - 14, w: 28, h: 28 });
          label(fmt(p.r, 'Ω'), mid - 6, '#aab3c2'); ctx.fillStyle = '#e6c14a'; ctx.font = '11px Bench UI, system-ui, sans-serif'; ctx.fillText(Math.round(pos * 100) + '%', x + 18, mid + 8);
        } else if (p.kind === 'asw') {
          // an analog switch: its contact between the A and B rows, a control line from the CTL row to it
          const [ya, yb, yc] = ys, y1 = Math.min(ya, yb), y2 = Math.max(ya, yb), mid = gapMid(y1, y2, yc);
          const closed = view ? !!p.closed : false, col = closed ? '#7fd17a' : '#e6c14a';
          ctx.beginPath(); ctx.moveTo(x, y1); ctx.lineTo(x, mid - 7); ctx.moveTo(x, mid + 7); ctx.lineTo(x, y2); ctx.stroke(); dot(ya); dot(yb);
          ctx.fillStyle = '#e6e9ef'; ctx.beginPath(); ctx.arc(x, mid - 7, 2.2, 0, 7); ctx.arc(x, mid + 7, 2.2, 0, 7); ctx.fill();
          ctx.strokeStyle = col; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(x, mid + 7); ctx.lineTo(closed ? x + 1 : x - 10, mid - 8); ctx.stroke();
          ctx.strokeStyle = '#8fb4ff'; ctx.lineWidth = 1.4; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(x - 16, yc); ctx.lineTo(x - 16, mid); ctx.lineTo(x - 5, mid); ctx.stroke(); ctx.setLineDash([]);
          ctx.fillStyle = '#8fb4ff'; ctx.beginPath(); ctx.arc(x - 16, yc, 3.2, 0, 7); ctx.fill();
          if (p.inv) { ctx.beginPath(); ctx.arc(x - 20, mid, 2.6, 0, 7); ctx.strokeStyle = '#8fb4ff'; ctx.stroke(); }
          label(view ? (closed ? 'closed' : 'open') : fmt(p.r, 'Ω'), mid - 12, view ? col : '#aab3c2'); if (view) label(closed ? fmt(Math.abs(p.i || 0), 'A') : fmt(p.r, 'Ω'), mid + 1, '#7d8596');
          label(p.inv ? 'closes on low' : 'closes on high', mid + 14, '#8fb4ff');
          hits.push({ kind: 'asw', id: p.id, x: x - 24, y: mid - 20, w: 48, h: 42, tip: `Analog switch ${p.id}: ${p.nets[0]} and ${p.nets[1]} are joined through ${fmt(p.r, 'Ω')} while ${p.nets[2]} is ${p.inv ? 'below' : 'above'} 1.65 V.\nRight-click it to make it close on ${p.inv ? 'high' : 'low'} instead (or write "${p.inv ? 'high' : 'low'}" on its line in the breadboard block).` });
        } else if (p.kind === 'opamp' || p.kind === 'comp') {
          // (v258-pre2) an op-amp or a comparator: a triangle between its rows, in+ and in- into its left side, its output from its point
          const [yp, yn, yo] = ys, mid = gapMid(Math.min(yp, yn, yo), Math.max(yp, yn, yo), yo), col = view ? (p.st === 'high' ? '#7fd17a' : p.st === 'low' ? '#8fb4ff' : '#e6c14a') : '#c8cdd8';
          ctx.strokeStyle = '#c8cdd8'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(x - 14, mid - 14); ctx.lineTo(x - 14, mid + 14); ctx.lineTo(x + 12, mid); ctx.closePath(); ctx.stroke();
          ctx.font = '10px Bench UI, system-ui, sans-serif'; ctx.fillStyle = '#c8cdd8'; ctx.fillText('+', x - 12, mid - 6); ctx.fillText('\u2212', x - 12, mid + 8);
          ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(x - 30, yp); ctx.lineTo(x - 30, mid - 7); ctx.lineTo(x - 14, mid - 7); ctx.moveTo(x - 24, yn); ctx.lineTo(x - 24, mid + 7); ctx.lineTo(x - 14, mid + 7); ctx.moveTo(x + 12, mid); ctx.lineTo(x + 14, mid); ctx.lineTo(x + 14, yo); ctx.stroke();
          ctx.fillStyle = '#e6e9ef'; for (const [xx, yy] of [[x - 30, yp], [x - 24, yn], [x + 14, yo]]) { ctx.beginPath(); ctx.arc(xx, yy, 3.2, 0, 7); ctx.fill(); }
          label(p.model || p.kind, mid - 20, '#aab3c2'); if (view) label(p.st || '', mid + 20, col);
          hits.push({ kind: 'amp', id: p.id, x: x - 32, y: mid - 20, w: 50, h: 40, tip: `${p.model || p.kind} ${p.id}: in+ ${p.nets[0]}, in- ${p.nets[1]}, out ${p.nets[2]}, supplies ${p.nets[3]} and ${p.nets[4]}.` + (view ? `\nNow: ${p.st}, ${fmt(Math.abs(p.i || 0), 'A')} ${p.i < 0 ? 'into' : 'out of'} its output.` : '') });
        } else if (p.kind === 'vreg') {
          // (v258-pre2) a regulator: a box between its input's row and its output's, its ground's line from the bottom
          const [yi, yo, yg] = ys, y1 = Math.min(yi, yo), y2 = Math.max(yi, yo), mid = gapMid(y1, y2, (y1 + y2) / 2), col = view ? (p.st === 'regulating' ? '#7fd17a' : '#e6c14a') : '#c8cdd8';
          ctx.strokeStyle = '#c8cdd8'; ctx.lineWidth = 1.6; ctx.strokeRect(x - 14, mid - 12, 28, 24);
          ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(x - 6, yi); ctx.lineTo(x - 6, yi < mid ? mid - 12 : mid + 12); ctx.moveTo(x + 6, yo); ctx.lineTo(x + 6, yo < mid ? mid - 12 : mid + 12); ctx.moveTo(x + 18, yg); ctx.lineTo(x + 18, mid); ctx.lineTo(x + 14, mid); ctx.stroke();
          ctx.fillStyle = '#e6e9ef'; for (const [xx, yy] of [[x - 6, yi], [x + 6, yo], [x + 18, yg]]) { ctx.beginPath(); ctx.arc(xx, yy, 3.2, 0, 7); ctx.fill(); }
          ctx.font = '9px Bench UI, system-ui, sans-serif'; ctx.fillStyle = '#c8cdd8'; ctx.fillText((p.vout ?? (p.def && p.def.v) ?? 3.3) + 'V', x - 11, mid + 3);
          label(p.model || 'regulator', mid - 20, '#aab3c2'); if (view) label((p.st || '') + ' ' + fmt(Math.abs(p.i || 0), 'A'), mid + 22, col);
          hits.push({ kind: 'vreg', id: p.id, x: x - 20, y: mid - 16, w: 44, h: 32, tip: `${p.model || 'Regulator'} ${p.id}: in ${p.nets[0]}, out ${p.nets[1]}, ground ${p.nets[2]}.` + (view ? `\nNow: ${p.st}, ${fmt(Math.abs(p.i || 0), 'A')}.` : '') });
        } else if (p.kind === 'switch' && p.nets.length === 3) {
          // (v258-pre1) a toggle switch with two throws: its arm from the common's row to the Up or the Down row's contact
          const [yc, yu, yd] = ys, up = !!p.on, mid = gapMid(Math.min(yu, yd), Math.max(yu, yd), yc), cy = up ? yu : yd, oy = up ? yd : yu;
          ctx.beginPath(); ctx.moveTo(x - 16, yc); ctx.lineTo(x - 16, mid); ctx.lineTo(x - 8, mid); ctx.stroke(); ctx.fillStyle = '#e6e9ef'; ctx.beginPath(); ctx.arc(x - 16, yc, 3.2, 0, 7); ctx.fill();
          for (const yy of [yu, yd]) { const ty = mid + (yy < mid ? -9 : 9); ctx.strokeStyle = '#c8cdd8'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(x + 6, ty); ctx.lineTo(x + 6, yy); ctx.stroke(); ctx.fillStyle = '#e6e9ef'; ctx.beginPath(); ctx.arc(x + 6, ty, 2.2, 0, 7); ctx.arc(x + 6, yy, 3.2, 0, 7); ctx.fill(); }
          ctx.strokeStyle = '#7fd17a'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(x - 8, mid); ctx.lineTo(x + 5, mid + (cy < mid ? -8 : 8)); ctx.stroke(); void oy;
          ctx.fillStyle = '#e6e9ef'; ctx.beginPath(); ctx.arc(x - 8, mid, 2.4, 0, 7); ctx.fill();
          hits.push({ kind: 'switch', id: p.id, x: x - 22, y: mid - 14, w: 34, h: 28 });
          label(up ? 'up' : 'down', mid, '#7fd17a');
        } else if (p.kind === 'npn' || p.kind === 'pnp') {
          // a transistor: collector and emitter in the column, the base's line from its row to the bar; the arrow on the
          // emitter (out of an NPN, into a PNP); its colour by its state (off / on = active / saturated)
          const [yc, yb, ye] = ys, y1 = Math.min(yc, ye), y2 = Math.max(yc, ye), mid = gapMid(y1, y2, yb), d = yc <= ye ? 1 : -1, bx = x - 7;
          const st = view ? p.st || 'off' : '', col = st === 'sat' ? '#7fd17a' : st === 'on' ? '#e6c14a' : '#c8cdd8';
          ctx.beginPath(); ctx.moveTo(x, yc); ctx.lineTo(x, mid - 13 * d); ctx.moveTo(x, ye); ctx.lineTo(x, mid + 13 * d); ctx.stroke(); dot(yc); dot(ye);
          ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(x, mid - 13 * d); ctx.lineTo(bx, mid - 4 * d); ctx.moveTo(bx, mid + 4 * d); ctx.lineTo(x, mid + 13 * d); ctx.stroke();
          ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(bx, mid - 10); ctx.lineTo(bx, mid + 10); ctx.stroke();
          { // the emitter's arrow, along its line (bx, mid + 4 d) -> (x, mid + 13 d)
            const dx = x - bx, dy = 9 * d, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len, out = p.kind === 'npn';
            const tx = out ? x - ux * 1 : bx + ux * 3, ty = out ? mid + 13 * d - uy * 1 : mid + 4 * d + uy * 3, sgn = out ? 1 : -1;
            ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx - sgn * ux * 7 - uy * 3.5, ty - sgn * uy * 7 + ux * 3.5); ctx.lineTo(tx - sgn * ux * 7 + uy * 3.5, ty - sgn * uy * 7 - ux * 3.5); ctx.closePath(); ctx.fill();
          }
          ctx.strokeStyle = '#8fb4ff'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(x - 20, yb); ctx.lineTo(x - 20, mid); ctx.lineTo(bx, mid); ctx.stroke();
          ctx.fillStyle = '#8fb4ff'; ctx.beginPath(); ctx.arc(x - 20, yb, 3.2, 0, 7); ctx.fill();
          label(p.model || (p.kind === 'npn' ? '2N3904' : '2N3906'), mid - 12, '#aab3c2');
          if (view) { label(st === 'sat' ? 'saturated' : st === 'on' ? 'active' : 'off', mid + 1, col); label(fmt(Math.abs(p.i || 0), 'A'), mid + 14, '#7d8596'); } else label(p.kind.toUpperCase(), mid + 1, '#7d8596');
          hits.push({ kind: 'bjt', id: p.id, x: x - 26, y: mid - 20, w: 52, h: 42, tip: `${p.model || p.kind} ${p.id} (${p.kind.toUpperCase()}): collector ${p.nets[0]}, base ${p.nets[1]}, emitter ${p.nets[2]}${p.hfe ? '; gain fixed at ' + p.hfe : ''}.` + (view ? `\nNow: ${st === 'sat' ? 'saturated (fully on: under 0.2 V collector to emitter)' : st === 'on' ? 'on, not saturated (collector current = ' + Math.round(p.gain || 0) + ' x base current here)' : 'off'} - collector ${fmt(Math.abs(p.i || 0), 'A')}, base ${fmt(Math.abs(p.ib || 0), 'A')}.` : '') + `\nIt turns on as its base comes about 0.6 to 0.7 V ${p.kind === 'npn' ? 'above' : 'below'} its emitter. Right-click for its properties.` });
        } else if (p.kind === 'nmos' || p.kind === 'pmos') {
          // (v239) a MOSFET: drain and source in the column, the gate's line from its row to its plate (a gap between plate and
          // channel: the gate is insulated); the arrow on the source (out of an N-channel, into a P-channel, as a transistor's
          // emitter); its colour by its state (off / on = switched on / lim = limiting the current / rev = its body diode conducts)
          const [yd, yg, yso] = ys, y1 = Math.min(yd, yso), y2 = Math.max(yd, yso), mid = gapMid(y1, y2, yg), d = yd <= yso ? 1 : -1, bx = x - 7, gx = bx - 4;
          const st = view ? p.st || 'off' : '', col = st === 'on' ? '#7fd17a' : st === 'lim' ? '#e6c14a' : st === 'rev' ? '#c79bff' : '#c8cdd8';
          ctx.beginPath(); ctx.moveTo(x, yd); ctx.lineTo(x, mid - 9 * d); ctx.moveTo(x, yso); ctx.lineTo(x, mid + 9 * d); ctx.stroke(); dot(yd); dot(yso);
          ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(x, mid - 9 * d); ctx.lineTo(bx, mid - 9 * d); ctx.moveTo(bx, mid + 9 * d); ctx.lineTo(x, mid + 9 * d); ctx.stroke();
          ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(bx, mid - 12); ctx.lineTo(bx, mid + 12); ctx.stroke();                 // the channel
          ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(gx, mid - 9); ctx.lineTo(gx, mid + 9); ctx.stroke();                    // the gate's plate
          { const out = p.kind === 'nmos', ty = mid + 9 * d, tx = out ? x - 1 : bx + 2, sgn = out ? 1 : -1;                      // the source's arrow, along its lead
            ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx - sgn * 6, ty - 3.5); ctx.lineTo(tx - sgn * 6, ty + 3.5); ctx.closePath(); ctx.fill(); }
          ctx.strokeStyle = '#8fb4ff'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(x - 22, yg); ctx.lineTo(x - 22, mid); ctx.lineTo(gx, mid); ctx.stroke();
          ctx.fillStyle = '#8fb4ff'; ctx.beginPath(); ctx.arc(x - 22, yg, 3.2, 0, 7); ctx.fill();
          const says = { on: 'on', lim: 'limiting', rev: 'body diode', off: 'off' }[st || 'off'];
          label(p.model || p.kind, mid - 12, '#aab3c2');
          if (view) { label(says, mid + 1, col); label(st === 'on' && Math.abs(p.i || 0) < 1e-6 ? fmt(p.ron, 'Ω') : fmt(Math.abs(p.i || 0), 'A'), mid + 14, '#7d8596'); } else label(p.kind === 'nmos' ? 'N-ch' : 'P-ch', mid + 1, '#7d8596');
          hits.push({ kind: 'fet', id: p.id, x: x - 28, y: mid - 20, w: 54, h: 42, tip: `${p.model} ${p.id} (${p.kind === 'nmos' ? 'N' : 'P'}-channel MOSFET): drain ${p.nets[0]}, gate ${p.nets[1]}, source ${p.nets[2]}.` +
            (view ? `\nNow: ${st === 'on' ? 'switched on - a resistance of ' + fmt(p.ron, 'Ω') + ' with ' + fmt(Math.abs(p.vgs || 0), 'V') + ' on its gate' : st === 'lim' ? 'LIMITING the current: the gate (' + fmt(Math.abs(p.vgs || 0), 'V') + ') is not driven far enough for this load, so the part is not a closed switch and drops ' + fmt(Math.abs(p.vds || 0), 'V') : st === 'rev' ? 'off, its body diode conducting backwards' : 'off'} - ${fmt(Math.abs(p.i || 0), 'A')} through it.` : '') +
            `\nIt turns on as its gate comes more than its threshold ${p.kind === 'nmos' ? 'above' : 'below'} its source; the gate itself takes no current. Right-click for its properties.` });
        } else {
          const [ya, yb] = ys, y1 = Math.min(ya, yb), y2 = Math.max(ya, yb), mid = gapMid(y1, y2, (y1 + y2) / 2), L = Math.max(14, Math.min(32, y2 - y1 - 14));
          const b1 = mid - L / 2, b2 = mid + L / 2, down = ya <= yb;
          if (p.kind === 'wire') { ctx.beginPath(); ctx.moveTo(x, y1); ctx.lineTo(x, y2); ctx.stroke(); dot(ya); dot(yb); label('wire', mid); return; }
          lead(ctx, x, y1, y2, b1, b2); dot(ya); dot(yb);
          if (p.kind === 'r') { zig(ctx, x, b1, b2); label(fmt(p.r, 'Ω'), mid - 6); if (p.i !== undefined && view) label(fmt(Math.abs(p.i), 'A'), mid + 8, '#7d8596'); }
          else if (p.kind === 'c') { ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(x - 9, mid - 3); ctx.lineTo(x + 9, mid - 3); ctx.moveTo(x - 9, mid + 3); ctx.lineTo(x + 9, mid + 3); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x, b1); ctx.lineTo(x, mid - 3); ctx.moveTo(x, mid + 3); ctx.lineTo(x, b2); ctx.stroke(); label(fmt(p.c, 'F'), mid); }
          else if (p.kind === 'l') {                    // a coil: four turns bulging to the right
            const tn = 4, h = (b2 - b1) / tn; ctx.beginPath(); for (let k = 0; k < tn; k++) ctx.arc(x, b1 + h * (k + 0.5), h / 2, -Math.PI / 2, Math.PI / 2); ctx.stroke();
            label(fmt(p.l, 'H'), mid - 6); if (p.i !== undefined && view) label(fmt(Math.abs(p.i), 'A'), mid + 8, '#7d8596');
          }
          else if (p.kind === 'led' || p.kind === 'd') {
            const rgb = p.kind === 'led' ? (LED_RGB[p.color] || LED_RGB.red) : [200, 205, 216], on = p.kind === 'led' && view ? Math.min(1, Math.sqrt(Math.max(0, (p.glowI ?? p.i) || 0) / 0.006)) : 0;
            if (on > 0.02) { const g = ctx.createRadialGradient(x, mid, 2, x, mid, 26); g.addColorStop(0, `rgba(${rgb},${0.85 * on})`); g.addColorStop(1, `rgba(${rgb},0)`); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, mid, 26, 0, 7); ctx.fill(); }
            ctx.beginPath(); ctx.moveTo(x, b1); ctx.lineTo(x, b2); ctx.stroke();
            const d = down ? 1 : -1, ty = mid - 6 * d;   // (a triangle pointing from the anode to the cathode, and the bar)
            ctx.beginPath(); ctx.moveTo(x - 8, ty); ctx.lineTo(x + 8, ty); ctx.lineTo(x, ty + 12 * d); ctx.closePath();
            ctx.fillStyle = p.kind === 'led' ? `rgba(${rgb},${0.35 + 0.65 * on})` : '#c8cdd8'; ctx.fill(); ctx.strokeStyle = p.kind === 'led' ? `rgb(${rgb})` : '#c8cdd8'; ctx.stroke();
            ctx.beginPath(); ctx.moveTo(x - 8, ty + 12 * d); ctx.lineTo(x + 8, ty + 12 * d); ctx.stroke();
            if (p.kind === 'led') { ctx.beginPath(); ctx.moveTo(x + 10, mid - 2); ctx.lineTo(x + 16, mid - 8); ctx.moveTo(x + 11, mid + 4); ctx.lineTo(x + 17, mid - 2); ctx.stroke(); label(view ? fmt(Math.max(0, p.i || 0), 'A') : p.color, mid + 14, view && on > 0.02 ? `rgb(${rgb})` : '#7d8596'); }
            else { label(p.vf != null ? p.vf + ' V' : (p.type || '1n4148').replace('schottky', '1n5817').toUpperCase(), mid - 6); if (view) label(fmt(Math.max(0, p.i || 0), 'A'), mid + 8, '#7d8596'); }
          } else if (p.kind === 'button' || p.kind === 'switch') {
            const closed = p.kind === 'button' ? !!p.pressed !== !!p.nc : !!p.on;
            ctx.beginPath(); ctx.moveTo(x, b1); ctx.lineTo(x, mid - 7); ctx.moveTo(x, mid + 7); ctx.lineTo(x, b2); ctx.stroke();
            ctx.fillStyle = '#e6e9ef'; ctx.beginPath(); ctx.arc(x, mid - 7, 2.2, 0, 7); ctx.arc(x, mid + 7, 2.2, 0, 7); ctx.fill();
            ctx.strokeStyle = closed ? '#7fd17a' : '#e6c14a'; ctx.lineWidth = 2.2; ctx.beginPath();
            if (p.kind === 'button') { const bx = closed ? x + 2 : x - 6; ctx.moveTo(bx, mid - 9); ctx.lineTo(bx, mid + 9); ctx.moveTo(bx, mid); ctx.lineTo(bx - 10, mid); }
            else { ctx.moveTo(x, mid + 7); ctx.lineTo(closed ? x + 1 : x - 10, mid - 8); }
            ctx.stroke();
            hits.push({ kind: p.kind, id: p.id, x: x - 22, y: mid - 14, w: 34, h: 28 });
            label(p.kind === 'button' ? (closed ? 'pressed' : 'push') : closed ? 'on' : 'off', mid, closed ? '#7fd17a' : '#aab3c2');
          } else if (p.kind === 'photo') {
            // (v258-pre1) a phototransistor: collector over emitter, light falling in; with no LED its light is a knob as an LDR's
            ctx.beginPath(); ctx.moveTo(x, b1); ctx.lineTo(x, b2); ctx.stroke(); ctx.strokeStyle = '#7d8596'; ctx.beginPath(); ctx.arc(x, mid, 13, 0, 7); ctx.stroke();
            ctx.strokeStyle = '#ffd75e'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(x - 20, mid - 10); ctx.lineTo(x - 12, mid - 3); ctx.moveTo(x - 20, mid - 3); ctx.lineTo(x - 12, mid + 4); ctx.stroke();
            if (!p.led) { knob(ctx, x - 30, mid + 22, p.light ?? 0.5, '#ffd75e', true); hits.push({ kind: 'light', id: p.id, x: x - 44, y: mid + 8, w: 28, h: 28 }); }
            label(p.led ? 'from ' + p.led : 'light ' + Math.round((p.light ?? 0.5) * 100) + '%', mid - 6, '#ffd75e'); if (view) label(fmt(Math.max(0, p.i || 0), 'A') + (p.st === 'sat' ? ' (sat)' : ''), mid + 8, '#7d8596');
          } else if (p.kind === 'ldr') {
            zig(ctx, x, b1 + 4, b2 - 4); ctx.beginPath(); ctx.moveTo(x, b1); ctx.lineTo(x, b1 + 4); ctx.moveTo(x, b2 - 4); ctx.lineTo(x, b2); ctx.stroke();
            ctx.strokeStyle = '#7d8596'; ctx.beginPath(); ctx.arc(x, mid, 13, 0, 7); ctx.stroke();
            const light = p.light ?? 0.5; knob(ctx, x - 30, mid, light, '#ffd75e', true); hits.push({ kind: 'light', id: p.id, x: x - 44, y: mid - 14, w: 28, h: 28 });
            const lx = x; x += 6; label(fmt(Math.pow(p.dark || 1e6, 1 - light) * Math.pow(p.bright || 1000, light), 'Ω'), mid - 6); label('light ' + Math.round(light * 100) + '%', mid + 8, '#ffd75e'); x = lx;
          } else if (p.kind === 'gen') {
            ctx.beginPath(); ctx.arc(x, mid, 11, 0, 7); ctx.stroke(); ctx.beginPath(); for (let k = -7; k <= 7; k++) { const yy = mid + (p.spec && p.spec.kind === 'square' ? (k < 0 ? -4 : 4) : -4 * Math.sin(k / 7 * Math.PI)); k === -7 ? ctx.moveTo(x + k, yy) : ctx.lineTo(x + k, yy); } ctx.stroke();
            const s = p.spec || {}; if (s.kind === 'dc') { label('dc', mid - 6); label(`${(s.v ?? 0).toFixed(2)} V`, mid + 8, '#7d8596'); }      // (v258-pre2: a dc generator has no frequency or swing to show)
            else { label(`${s.kind || 'sine'} ${fmt(s.f, 'Hz')}`, mid - 6); label(`${(s.v ?? 1.65).toFixed(2)} ± ${(s.amp ?? 1).toFixed(2)} V`, mid + 8, '#7d8596'); }
          }
        }
        ctx.fillStyle = '#7d8596'; ctx.font = '10px Bench UI, system-ui, sans-serif'; ctx.textBaseline = 'alphabetic'; ctx.fillText(local(p), x - 12, H - 10);
      });
      // the opened uses: a frame round each one's columns; its header says what it is and closes it
      for (const f of Object.values(frames).sort((a, b) => a.d - b.d)) {
        const u = uses[f.id], x0 = GUT + f.a * CW + 2 + f.d * 3, x1 = GUT + (f.b + 1) * CW - 2 - f.d * 3, hy = 2 + f.d * 14;
        ctx.save(); ctx.strokeStyle = '#5d6f96'; ctx.lineWidth = 1; ctx.setLineDash([4, 3]); ctx.strokeRect(x0 + 0.5, hy + 0.5, x1 - x0, H - 4 - f.d * 3 - hy); ctx.restore();
        ctx.fillStyle = 'rgba(143,163,200,0.18)'; ctx.fillRect(x0 + 1, hy + 1, x1 - x0 - 1, 13);
        ctx.fillStyle = '#aebbd6'; ctx.font = '600 10px Bench UI, system-ui, sans-serif'; ctx.textBaseline = 'middle'; ctx.fillText(fit('▾ ' + f.id + ' · ' + u.of, x1 - x0 - 10), x0 + 5, hy + 8);
        hits.push({ kind: 'sub', id: f.id, open: true, x: x0, y: hy, w: x1 - x0, h: 20, tip: `${f.id}: a ${u.of} sub-circuit, opened. Click here to close it to one box${topUse(f.id) ? ', right-click for its name and nodes' : ''}.` });
      }
      // (lane 5, comfort M) MANY PARTS: scrolled sideways, the rows' names, volts and levels are drawn again at the picture's left edge, on the window's own ground
      // with a hair line at its right - a part twenty columns along is still read against its rows. Nothing under that strip is pressed (hitAt).
      { const v = el.querySelector('.bb-view'); gutAt = v ? Math.round(v.scrollLeft) : 0;
        if (gutAt > 0) { ctx.save(); ctx.setLineDash([]); ctx.globalAlpha = 1; ctx.fillStyle = getComputedStyle(v).backgroundColor || '#0d1015'; ctx.fillRect(gutAt, 0, GUT - 12, H);
          ctx.fillStyle = 'rgba(125,133,150,0.35)'; ctx.fillRect(gutAt + GUT - 12, 0, 1, H); rowNames(gutAt); ctx.restore(); } }
    }
    function lead(ctx, x, y1, y2, b1, b2) { ctx.beginPath(); ctx.moveTo(x, y1); ctx.lineTo(x, b1); ctx.moveTo(x, b2); ctx.lineTo(x, y2); ctx.stroke(); }
    function zig(ctx, x, a, b) { const n = 6, h = (b - a) / n; ctx.beginPath(); ctx.moveTo(x, a); for (let k = 0; k < n; k++) ctx.lineTo(x + (k % 2 ? -5 : 5), a + h * (k + 0.5)); ctx.lineTo(x, b); ctx.stroke(); }
    function knob(ctx, x, y, v, col, sun) {
      ctx.save(); ctx.lineWidth = 1.5;
      ctx.fillStyle = '#1d2430'; ctx.strokeStyle = '#4a5466'; ctx.beginPath(); ctx.arc(x, y, 12, 0, 7); ctx.fill(); ctx.stroke();
      const a0 = Math.PI * 0.75, a = a0 + v * Math.PI * 1.5;
      ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(x, y, 12, a0, a); ctx.stroke();
      if (sun) { ctx.fillStyle = `rgba(255,215,94,${0.25 + 0.75 * v})`; ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill(); }
      else { ctx.strokeStyle = '#e6e9ef'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 9 * Math.cos(a), y + 9 * Math.sin(a)); ctx.stroke(); }
      ctx.restore();
    }

    return {
      open, refresh, draw, setPart,      // (setPart: the assistant turns a knob or presses a button, v201)
      get isOpen() { return !!el && !el.hidden; }, get selected() { return selId; },
      get hits() { const r = cv && cv.getBoundingClientRect(); return hits.map(h => ({ ...h, cx: (r ? r.left : 0) + h.x + h.w / 2, cy: (r ? r.top : 0) + h.y + h.h / 2 })); },
      // a run starts: the block's text for the simulator; then the settings changed here are sent again
      startText(src) { view = null; sentText = blockOf(src); return sentText; },
      // (v256-pre11) what is wrong with the schematic the block names, to be said where a Run is said (null: nothing, or no schematic named)
      drawnTrouble(src) { const a = drawnAll(src); if (!a) return null; const ds = [...a.subs, a.main].filter(Boolean), bad = ds.find(d => d.error); if (bad) return bad.error;
        const ps = ds.flatMap(d => d.problems.map(q => `the schematic ${d.name}, line ${q.line}: ${q.msg}`)); return ps.length ? ps[0] + (ps.length > 1 ? ` (and ${ps.length - 1} more: the Breadboard window lists them)` : '') : null; },
      afterLoad() { for (const [id, props] of overrides) post({ type: 'part', id, props }); },
      // (v258-pre21) a live setting given up for the source's own words (a Gen form's Apply while running): the next edit's
      // circuit is sent again in full even when its text is the same, so the run takes the words, not the old setting
      unset(id, key) { const o = overrides.get(id); if (!o || !(key in o)) return false; delete o[key]; if (!Object.keys(o).length) overrides.delete(id); sentText = null; return true; },
      // the program's text changed: a running circuit follows the block (and the window redraws)
      edited(running) {
        const text = refresh();
        if (running && text !== sentText) { sentText = text; post({ type: 'circuit', text: text || '' }); this.afterLoad(); }
      },
      // a report from the simulator (null: not running any more)
      update(v) { view = v || null;
        // (v267-pre11) A PICTURE FROM THE SIMULATOR MAY BE OLDER THAN THE PERSON'S HAND. Chip, 30 Dec 2026, of a button held in the drawing while a slow
        // run reported every 0.7 s: "First, it closes, then it open, then it closes and stays closed" - setPart() put the press into the view, the next report
        // (made before the press reached the run) took it out, the one after brought it back. What is set here (pressed, on, pos, light, spec) is what a
        // part shows; the volts and currents are the run's, and follow with its next report.
        if (view && view.parts) for (const q of view.parts) { const o = overrides.get(q.id); if (o) Object.assign(q, o); }
        if (el && !el.hidden) { let sig = null; try { sig = v ? JSON.stringify(v, (k, x) => typeof x === 'number' ? +x.toPrecision(4) : x) : ''; } catch (e) {}
          if (sig === null || sig !== viewSig || flash || drag) { viewSig = sig; draw(); } }
        for (const fn of viewFns) { try { fn(view); } catch (e) {} } },
      // (v256-pre12) the run's circuit as it is now - { nodes: { name: volts }, parts: [...] } or null - and a call at each change (the live schematic)
      get view() { return view; }, onView(fn) { viewFns.push(fn); }, partNow(id, k) { return cur(id, k); }, liveSettings() { return new Map(overrides); },
      overrides,
    };
  }
  return { create, blockOf, ownBlock, extraOf, drawnOf, drawnAll, parse, sim, fmt, LED_RGB };
})();
