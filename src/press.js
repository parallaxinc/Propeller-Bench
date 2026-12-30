// (v267-pre14) PRESS AND ARRANGE: AN AI WORKS THE PAGE AS A PERSON DOES. Chip, 29 Dec 2026: "It would be neat if it could do everything a person could,
// including reading the screen." - "If we could make it see the screen like a user does, it could arrange things sensibly for the user." - and his order
// of 30 Dec, item 1 (seen needed that night: an AI could not press Reset P2 on his page, nor hold BTN1 in the drawing). look (src/look.js) is the eyes;
// these are the hands.
//
//   press(a)    A CONTROL BY THE NAME IT SHOWS - a button, a menu's button and then its entry, a tick, a tab, a cog's chip, any words on the page -
//               found among what is shown (in: 'Scope' keeps to one window or part of the page), and worked with the events a mouse makes AT ITS PLACE:
//               over, down, up, click. So the app's own handlers run, as for a hand: nothing is called behind the page's back. It is refused as a hand
//               would be: a dimmed control says why; one that lies under a window is said to be covered. how: 'double', 'right', 'hover', 'hold'
//               (ms: for that long; none: until press { release: true }); to / by: a drag; wheel: notches; type: text into a field; choose: an entry
//               of a list; key: 'Escape', 'F5', 'Ctrl+B'. part: 'BTN1' is a part of the Breadboard window or of the live drawing in the code.
//               at: { x, y } is a place of the page (look's map gives them). list: true names what can be pressed.
//   arrange(a)  A WINDOW MOVED (by its title bar, as a drag), SIZED (one that has a size of its own), BROUGHT TO THE FRONT, DOCKED, FLOATED OR CLOSED;
//               tidy: true puts every floating window on the page side by side, none over another while there is room.
//
// WHAT IS NOT AN AI'S TO PRESS: the person's own leaves (AI Access, the board's "Allow"), the app's Reset, the Comment's Send; and the real board's
// controls only while the person lets an AI use the board. WHAT THE BROWSER KEEPS FOR A HAND: a file picker, the serial port's list, a tab's picture,
// a window detached - a press made here does not open them, and the answer says so (needs_person).
// window.spin2press = { press, arrange, controls }. The AI's tools are `press` and `arrange` (src/bench-core.js, src/assistant.js t_press / t_arrange).
(() => {
  if (typeof document === 'undefined') return;
  const PID = 7001;      // the pointer these presses are made with
  // a handler that captures the pointer (a divider, the breadboard's picture) would throw for a pointer the browser does not know: for this one the
  // capture is kept here, and the moves and the release that follow go to the element that took it - as the browser does for a real pointer
  let captured = null;
  { const P = Element.prototype, sp = P.setPointerCapture, rp = P.releasePointerCapture, hp = P.hasPointerCapture;
    if (sp) P.setPointerCapture = function (id) { if (id === PID) { captured = this; return; } return sp.call(this, id); };
    if (rp) P.releasePointerCapture = function (id) { if (id === PID) { if (captured === this) captured = null; return; } return rp.call(this, id); };
    if (hp) P.hasPointerCapture = function (id) { if (id === PID) return captured === this; return hp.call(this, id); }; }
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const clean = t => String(t == null ? '' : t).replace(/[\u2026\u25BE\u25B8\u25BC]|\.\.\./g, '').replace(/\s+/g, ' ').trim();
  const low = t => clean(t).toLowerCase();
  const shown = e => { if (!e || !e.isConnected || e.hidden) return false; const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return false; const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  const R = r => ({ x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) });
  const L = () => window.spin2look;
  const CTRL = 'button, [role="button"], [role="menuitem"], [role="tab"], [role="option"], a[href], input:not([type="hidden"]), select, textarea, summary, .tab, .tab-x, [data-cmd]';
  const kindOf = e => { const t = e.tagName, ty = (e.getAttribute('type') || '').toLowerCase(); return t === 'INPUT' ? (ty === 'checkbox' ? 'tick' : ty === 'radio' ? 'choice' : ty === 'range' ? 'slider' : ty === 'file' ? 'file' : 'field') : t === 'TEXTAREA' ? 'field' : t === 'SELECT' ? 'list' : t === 'A' ? 'link'
    : e.classList.contains('tab') ? 'tab' : e.getAttribute('aria-haspopup') || e.classList.contains('tb-menu-btn') ? 'menu' : e.getAttribute('role') === 'menuitem' || e.closest('.bench-menu, .name-menu, .tb-menu-list, .tb-menu-pop') ? 'menu entry' : t === 'BUTTON' || e.getAttribute('role') === 'button' ? 'button' : 'words'; };
  const hint = e => clean((e.getAttribute('title') || '').split(/[:.(\n]/)[0]).slice(0, 48);
  function nameOf(e) {
    const al = e.getAttribute('aria-label'); if (al) { const c = clean(al); return c.length > 40 && /[:(]/.test(c) ? clean(c.split(/[:(]/)[0]) : c; }      // (v268-pre1: "Detach: a browser window of its own, ..." is "Detach")
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName)) { const lab = (e.labels && e.labels[0]) || e.closest('label'); let t = '';
      if (lab) { const c = lab.cloneNode(true); for (const x of c.querySelectorAll('input, select, textarea, small')) x.remove(); t = clean(c.textContent); }
      return t || clean(e.getAttribute('placeholder')) || hint(e) || e.id || e.name || e.tagName.toLowerCase(); }
    if (e.classList.contains('tab')) { const n = e.querySelector('.tab-name'); if (n) return clean(n.textContent); }
    if (e.classList.contains('tab-x')) { const tb = e.closest('.tab'), n = tb && tb.querySelector('.tab-name'); return 'Close ' + (n ? clean(n.textContent) : 'tab'); }
    const t = clean(e.textContent).slice(0, 80);
    if (t && t.length <= 2 && !/[0-9A-Za-z]/.test(t) && hint(e)) return hint(e);      // (v268-pre1, seen on his page: four buttons of one window read "◀" "▶" "◀" "▶" - an icon's name is its hint's first words; the sign itself still finds it)
    return t || hint(e) || e.id || '';
  }
  const stateOf = e => { const k = kindOf(e); if (e.disabled || e.getAttribute('aria-disabled') === 'true') return 'dimmed'; if (k === 'tick' || k === 'choice') return e.checked ? 'on' : 'off'; if (k === 'field' || k === 'slider') return String(e.value).slice(0, 40); if (k === 'list') return clean((e.selectedOptions[0] || {}).textContent);
    if (e.getAttribute('aria-pressed')) return e.getAttribute('aria-pressed') === 'true' ? 'on' : 'off'; if (e.getAttribute('aria-expanded') === 'true') return 'open'; if (e.classList.contains('on') || e.classList.contains('lit') || e.classList.contains('active')) return 'on'; return undefined; };
  const whose = e => { const lk = L(); if (!lk || !lk.find) return ''; const w = e.closest('.sc-win, .dbgwin, .bb-win, .vp2-monwin, .xs-win, .addon-win, .kb-win, .arr-pane'); if (w) { const t = w.querySelector('.dbgwin-title span, .mon-title, .sc-title, .bb-title, .xs-title, .ps-title, .kb-title, .aw-title, .arr-head b'); return clean((t && t.textContent) || w.id || 'window').slice(0, 40); }
    if (e.closest('.bench-menu, .name-menu, .tb-menu-list, .tb-menu-pop')) return 'a menu'; if (e.closest('.ui-ask-back')) return 'a box'; if (e.closest('.bb-props')) return 'a part\'s fields';
    for (const [id, n] of [['toolbar', 'the top bar'], ['tabs', 'the tabs'], ['vp2-tools', 'the tools column'], ['p1d-pane', 'the real P1\'s debugger'], ['dbgcol', 'the stopped cog\'s column'], ['appmap', 'the App map'], ['buildpanel', 'the bottom panel'], ['edcol', 'the editor'], ['statusbar', 'the status bar'], ['ai-access', 'the AI Access panel']]) { const p = document.getElementById(id); if (p && p.contains(e)) return n; } return ''; };

  // ── what is not an AI's to press ──
  const OWN = '#ai-access, #term-ai-ask, #term-ai-label, #tb-aib';
  const BOARD = '#tbg-real, #tb-hwstop, #p1d-bar, #p1d-pane, #bp-term';      // (the REAL group with its port menu and Stop, the real P1's debugger, the board's Terminal)
  function refusal(e) {
    if (e.closest(OWN)) return 'that is the person\'s own leave to give or take (AI Access, the real board): an AI does not press it. Tell them what you need';
    if (e.closest('.ui-reset') && !/cancel|close|no\b/i.test(nameOf(e))) return 'Reset throws away what the Bench keeps in this browser: it is the person\'s own press. Tell them';
    if (e.closest('.ui-comment') && /send/i.test(nameOf(e))) return 'a Comment goes to the maker of Propeller Bench in the person\'s name: they send it themselves';
    if (e.closest(BOARD) && !(window.spin2board && window.spin2board.allowed)) return 'this works the person\'s REAL board, and they have not let an AI use it: real_board asks them (or they tick "The real board" in AI Access)';
    return ''; }

  // ── the events a mouse makes ──
  const mods = o => ({ shiftKey: !!o.shift, ctrlKey: !!o.ctrl, altKey: !!o.alt, metaKey: !!o.meta });
  const base = (x, y, o) => ({ bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, screenX: x, screenY: y, button: o.button || 0, buttons: o.buttons || 0, detail: o.detail === undefined ? 1 : o.detail, ...mods(o) });
  const pev = (el, type, x, y, o = {}) => (captured && /^pointer(move|up|cancel)$/.test(type) && captured.isConnected ? captured : el).dispatchEvent(new PointerEvent(type, { ...base(x, y, o), pointerId: PID, pointerType: 'mouse', isPrimary: true, width: 1, height: 1, pressure: o.buttons ? 0.5 : 0 }));
  const mev = (el, type, x, y, o = {}) => el.dispatchEvent(new MouseEvent(type, base(x, y, o)));
  const under = (x, y) => (x >= 0 && y >= 0 && x < innerWidth && y < innerHeight && document.elementFromPoint(x, y)) || document.documentElement;
  let downOpts = null, noMouse = false, held = null, heldTimer = 0;
  function over(x, y, o) { const t = under(x, y); pev(t, 'pointerover', x, y, o); pev(t, 'pointerenter', x, y, { ...o }); mev(t, 'mouseover', x, y, o); pev(t, 'pointermove', x, y, o); mev(t, 'mousemove', x, y, o); return t; }
  function down(x, y, o) { const t = under(x, y), q = { ...o, buttons: o.button === 2 ? 2 : 1 }; downOpts = q; noMouse = !pev(t, 'pointerdown', x, y, q);
    if (!noMouse) { const went = mev(t, 'mousedown', x, y, q); if (went) { const f = t.closest('input, select, textarea, button, a[href], [tabindex], [contenteditable="true"]'); try { if (f && document.activeElement !== f && !f.disabled) f.focus({ preventScroll: true }); } catch (e) {} } }
    return t; }
  function move(x, y) { const t = under(x, y), q = downOpts || {}; pev(t, 'pointermove', x, y, q); if (!noMouse) mev(t, 'mousemove', x, y, q); }
  function up(x, y, o, t0) { const t = under(x, y), q = { ...(downOpts || o), buttons: 0 }; pev(t, 'pointerup', x, y, q); if (!noMouse) mev(t, 'mouseup', x, y, q); captured = null; downOpts = null; noMouse = false;
    if (q.button === 2) { mev(t, 'contextmenu', x, y, { ...q, button: 2 }); return; }
    const c = t0 && (t0 === t || t0.contains(t)) ? t : t0 && t.contains(t0) ? t : t0 && t0.isConnected && t0.parentElement && t0.parentElement.contains(t) ? t0.parentElement : null; if (c) mev(c, 'click', x, y, q); }
  async function drag(x0, y0, x1, y1, o) { const t0 = down(x0, y0, o); await sleep(16); const n = 6; for (let i = 1; i <= n; i++) { move(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n); await sleep(12); } up(x1, y1, o, null); return t0; }
  function release() { if (!held) return null; const h = held; held = null; clearTimeout(heldTimer); up(h.x, h.y, h.o, h.t0); return h; }

  // ── what the browser keeps for a hand: noted while a press is made here ──
  function hands() { const seen = [], undo = [], wrap = (obj, k, what) => { try { if (!obj || typeof obj[k] !== 'function') return; const f = obj[k]; obj[k] = function () { seen.push(what); return f.apply(this, arguments); }; undo.push(() => { obj[k] = f; }); } catch (e) {} };
    wrap(navigator.serial, 'requestPort', 'the list of serial ports'); wrap(window, 'showOpenFilePicker', 'a file picker'); wrap(window, 'showSaveFilePicker', 'a save box'); wrap(window, 'showDirectoryPicker', 'a folder picker'); wrap(navigator.mediaDevices, 'getDisplayMedia', 'the tab\'s picture'); wrap(window, 'open', 'a new browser window');
    wrap(HTMLInputElement.prototype, 'showPicker', 'a file picker'); const ic = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () { if (this.type === 'file') seen.push('a file picker'); return ic.apply(this, arguments); }; undo.push(() => { HTMLInputElement.prototype.click = ic; });
    return { seen, end: () => { for (const u of undo) u(); } }; }

  // ── finding the thing ──
  function scopeOf(a) { if (a.in === undefined || a.in === null || a.in === '') return { el: document.body };
    const q = low(a.in); if (/^(a |the )?menu$/.test(q)) { const m = [...document.querySelectorAll('.bench-menu, .name-menu, .tb-menu-list, .tb-menu-pop')].filter(shown); return m.length ? { els: m } : { error: 'no menu is open' }; }
    if (/^(a |the )?box$/.test(q)) { const m = [...document.querySelectorAll('.ui-ask-back')].filter(shown); return m.length ? { els: m } : { error: 'no box is open' }; }
    if (/^((a |the )?part'?s )?fields$/.test(q)) { const m = [...document.querySelectorAll('.bb-props, .dg-partform')].filter(shown); return m.length ? { els: m } : { error: 'no part\'s fields are open' }; }
    if (/^(the )?tabs$/.test(q)) return { el: document.getElementById('tabs') || document.body };
    const e = L() && L().find ? L().find(a.in) : null; return e ? { el: e } : { error: 'nothing shown is called "' + a.in + '": look (no arguments) lists the windows and the parts of the page' }; }
  function controls(a = {}) { const sc = scopeOf(a); if (sc.error) return sc; const roots = sc.els || [sc.el], out = [], seen = new Set();
    for (const root of roots) for (const e of root.querySelectorAll(CTRL)) { if (seen.has(e) || !shown(e)) continue; if (e.closest('.s2e-scroller, #minimap') && !e.matches('button')) continue; const inner = e.querySelector(CTRL); if (inner && e.classList.contains('tab') === false && !e.matches('button, a, [role="button"], [role="menuitem"]') && e.tagName !== 'LABEL') continue;
      seen.add(e); const n = nameOf(e); if (!n) continue; const r = e.getBoundingClientRect(); if (r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > innerHeight) continue;
      out.push({ name: n, kind: kindOf(e), in: whose(e) || undefined, state: stateOf(e), id: e.id || undefined, ...R(r) }); }
    const max = Math.max(10, Math.min(400, a.max | 0 || 150)); return { controls: out.slice(0, max), more: out.length > max ? out.length - max + ' more: name a window or a part with in' : undefined, note: 'press { name } works one (in: where, when a name stands twice); a tick, a field and a list show their state' }; }
  function candidates(a) { const sc = scopeOf(a); if (sc.error) return sc; const roots = sc.els || [sc.el], want = low(a.name), all = [];
    if (/^#[\w-]+$/.test(String(a.name).trim())) { const e = document.getElementById(String(a.name).trim().slice(1)); return e && shown(e) ? { list: [e] } : { error: 'nothing shown has the id ' + a.name }; }
    for (const root of roots) for (const e of root.querySelectorAll(CTRL)) if (shown(e)) all.push(e);
    const named = all.map(e => [e, low(nameOf(e))]); let hit = named.filter(([, n]) => n === want).map(x => x[0]);
    if (!hit.length) hit = all.filter(e => low(e.textContent) === want);      // (the sign an icon button shows: "✕", "?")
    if (!hit.length) hit = named.filter(([e]) => low(e.id) === want).map(x => x[0]);
    if (!hit.length) { const any = []; for (const root of roots) { const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n; while ((n = tw.nextNode())) { if (low(n.nodeValue) !== want) continue; const p = n.parentElement; if (p && shown(p) && !p.closest('script, style, .s2e-scroller')) any.push(p); } } hit = any; }      // (any words on the page: a tab's name, a cog's chip, a value)
    if (!hit.length) hit = named.filter(([, n]) => n.startsWith(want)).map(x => x[0]);
    if (!hit.length && want.length >= 3) hit = named.filter(([, n]) => n.includes(want)).map(x => x[0]);
    // one thing found twice (a label and its tick; a button and the words in it): the innermost control stands for it
    hit = hit.filter(e => !hit.some(o => o !== e && e.contains(o) && o.matches(CTRL)));
    hit = hit.map(e => e.tagName === 'LABEL' && e.control ? e.control : e).filter((e, i, A) => A.indexOf(e) === i);
    hit = hit.filter(e => { const r = e.getBoundingClientRect(); return r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight; });
    return { list: hit }; }
  function partPoint(a) { const id = low(a.part), where = low(a.where || '');
    const B = window.spin2breadboard; if (where !== 'drawing' && B && B.isOpen && B.hits) { const H = B.hits.filter(h => low(h.id) === id), h = (a.how === 'right' || a.how === 'double' ? H.find(x => x.kind === 'part' || x.kind === 'sub') : null) || H.find(x => x.kind !== 'part') || H[0];
      if (h) { const cv = document.querySelector('.bb-view canvas'), r = cv && cv.getBoundingClientRect(), y = h.kind === 'part' && r ? r.top + Math.min(40, r.height / 2) : h.cy; return { x: h.cx, y, what: h.id + ' in the Breadboard window (' + h.kind + ')' }; } }
    const ed = window.editor, lv = where !== 'breadboard' && ed && ed.liveSchematic && !ed.plain ? ed.liveSchematic() : null;
    if (lv && lv.parts) { const p = lv.parts.find(q => low(q.id) === id); if (p) { const sc = ed.scroller, lh = (ed._lineHeight ? ed._lineHeight(p.r0) : ed.tops[p.r0 + 1] - ed.tops[p.r0]) || 18, yy = ed.tops[p.r0]; if (yy < sc.scrollTop || yy + lh > sc.scrollTop + sc.clientHeight) sc.scrollTop = Math.max(0, yy - sc.clientHeight / 3);
        const rr = sc.getBoundingClientRect(), cell = ed.adv * ed.fontSize, x = rr.left + ed.gutterW + ed.padLeft + (p.c0 + (p.c1 - p.c0 + 1) * (a.side === 'left' ? 0.25 : a.side === 'right' ? 0.75 : 0.5)) * cell - sc.scrollLeft, y = rr.top + yy - sc.scrollTop + lh / 2; return { x, y, what: p.id + ' in the live drawing (' + p.kind + ', line ' + (p.r0 + 1) + ')' }; } }
    return { error: 'no part "' + a.part + '" is shown: the Breadboard window must be open (live_p2 open breadboard), or the live drawing on in the file shown (View > Live schematic) with the program running' }; }

  // what a press changed, in words: the status line, what opened or shut, where the keyboard went
  function snap() { const lk = L(), m = lk ? lk.map() : { windows: [], open: [] }; return { status: m.status || '', parts: (m.parts || []).map(q => q.part), wins: (m.windows || []).map(w => w.name), open: (m.open || []).map(o => o.what + ': ' + String(o.says || '').slice(0, 120)), key: m.keyboard_in, boxes: [...document.querySelectorAll('.ui-ask-back, .bb-props')].filter(shown).map(b => clean(b.innerText).slice(0, 200)) }; }
  function diff(a, b) { const out = {}; if (b.status !== a.status) out.status = b.status; const add = (x, y) => y.filter(n => !x.includes(n)); let v;
    if ((v = add(a.wins, b.wins)).length) out.windows_opened = v; if ((v = add(b.wins, a.wins)).length) out.windows_closed = v; if ((v = add(a.open, b.open)).length) out.opened = v; if ((v = add(b.open, a.open)).length) out.shut = v;
    if ((v = add(a.boxes, b.boxes)).length) out.box = v; if ((v = add(a.parts || [], b.parts || [])).length) out.shown = v; if ((v = add(b.parts || [], a.parts || [])).length) out.hidden = v;      /* (v268-pre1, seen on his page: View > App map answered only that the menu shut - a part of the page that comes or goes is told) */ if (b.key !== a.key) out.keyboard_in = b.key; if (!Object.keys(out).length) out.nothing_seen = 'the status line, the windows, the menus and the keyboard\'s place are as they were (look { text } reads a window)'; return out; }

  const KEYS = { esc: 'Escape', escape: 'Escape', enter: 'Enter', return: 'Enter', tab: 'Tab', space: ' ', del: 'Delete', delete: 'Delete', backspace: 'Backspace', up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', home: 'Home', end: 'End', pageup: 'PageUp', pagedown: 'PageDown' };
  function keyOf(s) { const parts = String(s).split('+').map(x => x.trim()).filter(Boolean), o = {}; let k = parts.pop() || ''; for (const p of parts) { const q = p.toLowerCase(); if (q === 'ctrl' || q === 'control') o.ctrl = true; else if (q === 'shift') o.shift = true; else if (q === 'alt') o.alt = true; else if (q === 'meta' || q === 'cmd') o.meta = true; }
    const lk = k.toLowerCase(); k = KEYS[lk] || (/^f\d{1,2}$/.test(lk) ? lk.toUpperCase() : k.length === 1 ? k : k); const code = k.length === 1 ? (/[a-z]/i.test(k) ? 'Key' + k.toUpperCase() : /\d/.test(k) ? 'Digit' + k : k === ' ' ? 'Space' : '') : k; return { key: k.length === 1 && !o.shift ? k.toLowerCase() : k, code, o }; }
  function typeInto(f, text, enter) { const proto = f.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, set = Object.getOwnPropertyDescriptor(proto, 'value').set; f.focus({ preventScroll: true }); set.call(f, String(text)); f.dispatchEvent(new InputEvent('input', { bubbles: true, data: String(text), inputType: 'insertText' }));
    if (enter) { f.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true })); f.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', bubbles: true })); if (f.isConnected) f.dispatchEvent(new Event('change', { bubbles: true })); } }

  async function press(a) {
    a = a || {}; const how = String(a.how || 'click').toLowerCase(), o = { shift: a.shift, ctrl: a.ctrl, alt: a.alt, meta: a.meta, button: how === 'right' ? 2 : 0 };
    if (a.release) { const h = release(); await sleep(120); return h ? { released: h.what } : { error: 'nothing is held' }; }
    if (a.list) return controls(a);
    if (held && how !== 'hover') { const h = release(); await sleep(60); if (!a.name && !a.part && !a.at && !a.key) return { released: h.what }; }
    // a key, to what has the keyboard (or to the thing named, which then takes it)
    let el = null, x, y, what = '';
    if (a.part !== undefined) { const p = partPoint(a); if (p.error) return p; x = p.x; y = p.y; what = p.what; el = under(x, y); }
    else if (a.at && Number.isFinite(+a.at.x) && Number.isFinite(+a.at.y)) { x = +a.at.x; y = +a.at.y; if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return { error: `(${x}, ${y}) is not on the page (it is ${innerWidth} x ${innerHeight})` }; el = under(x, y); what = 'the place ' + Math.round(x) + ', ' + Math.round(y) + (whose(el) ? ' (' + whose(el) + ')' : ''); }
    else if (a.name !== undefined && a.name !== '') { const c = candidates(a); if (c.error) return c; let list = c.list;
      if (!list.length) return { error: 'nothing shown is called "' + a.name + '"' + (a.in ? ' in ' + a.in : '') + ': press { list: true' + (a.in ? ', in: "' + a.in + '"' : '') + ' } names what can be pressed (a menu\'s entries show once its button is pressed)' };
      if (list.length > 1 && !(a.nth >= 1)) { const live = list.filter(e => !e.disabled); if (live.length === 1) list = live; else return { error: list.length + ' things shown are called "' + a.name + '": say which with in (a window or a part of the page) or nth (1 is the first)', they: list.slice(0, 12).map((e, i) => ({ nth: i + 1, name: nameOf(e), kind: kindOf(e), in: whose(e) || undefined, state: stateOf(e), ...R(e.getBoundingClientRect()) })) }; }
      el = list[Math.max(1, a.nth | 0 || 1) - 1]; if (!el) return { error: 'there are ' + list.length + ' called "' + a.name + '": nth is 1..' + list.length };
      what = (nameOf(el) || a.name) + (whose(el) ? ' (' + kindOf(el) + ', ' + whose(el) + ')' : ' (' + kindOf(el) + ')');
      try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {}
      const r = el.getBoundingClientRect(); x = r.left + Math.min(r.width / 2, Math.max(4, r.width - 4)); y = r.top + r.height / 2;
      if (el.tagName === 'INPUT' && /^(checkbox|radio)$/.test(el.type) && (r.width < 2 || getComputedStyle(el).opacity === '0') && el.labels && el.labels[0]) { const lr = el.labels[0].getBoundingClientRect(); x = lr.left + Math.min(10, lr.width / 2); y = lr.top + lr.height / 2; } }
    else if (a.key === undefined && a.type === undefined) return { error: 'press what? name: the words a control shows (in: where) / part: a part of the breadboard or the live drawing / at: { x, y } / key: "Escape" / list: true (what can be pressed) / release: true' };
    if (el) { const no = refusal(el); if (no) return { error: no, not_pressed: what }; }
    const before = snap(), H = hands(); let out = { pressed: what || undefined };
    try {
      if (a.key !== undefined && !el) { const k = keyOf(a.key), t = document.activeElement && document.activeElement !== document.body ? document.activeElement : document.body; const no = k.key === 'Escape' ? '' : refusal(t); if (no) return { error: no };      /* (Escape only shuts what is open: it gives no leave and takes none) */
        const init = { key: k.key, code: k.code, bubbles: true, cancelable: true, composed: true, ...mods({ ...k.o }) }; t.dispatchEvent(new KeyboardEvent('keydown', init)); t.dispatchEvent(new KeyboardEvent('keyup', init)); out = { key: a.key, to: whose(t) ? whose(t) + ': ' + (nameOf(t) || t.tagName.toLowerCase()) : 'the page' }; }
      else if (a.type !== undefined && !el) { const f = document.activeElement; if (!f || !/^(INPUT|TEXTAREA)$/.test(f.tagName) || f.closest('.s2e, #edcol')) return { error: 'no field has the keyboard: name the field (name: its label). The code itself is changed with bench_edit, not typed' }; const no = refusal(f); if (no) return { error: no }; typeInto(f, a.type, a.enter); out = { typed: String(a.type), into: nameOf(f) }; }
      else {
        // is it the thing the pointer would meet there? (a control under a window cannot be pressed by a hand either)
        if (a.name !== undefined && how !== 'hover') { const t = under(x, y), lab = el.labels && el.labels[0]; if (!(t === el || el.contains(t) || t.contains(el) || (lab && lab.contains(t)))) { const w = whose(t); return { error: '"' + nameOf(el) + '" is covered there by ' + (w || nameOf(t) || t.tagName.toLowerCase()) + ': bring its window to the front (arrange { window, front: true }) or shut what lies over it', not_pressed: what, ...R(el.getBoundingClientRect()) }; } }
        if (el.disabled || el.getAttribute('aria-disabled') === 'true' || (el.closest('button') && el.closest('button').disabled)) return { error: '"' + nameOf(el) + '" is dimmed' + (el.title || (el.closest('[title]') || {}).title ? ': ' + clean(el.title || el.closest('[title]').title).slice(0, 300) : ''), not_pressed: what };
        const k = kindOf(el);
        if (a.choose !== undefined) { if (el.tagName !== 'SELECT') return { error: '"' + nameOf(el) + '" is not a list (choose is for a list; a menu\'s entry is pressed by its name once the menu is open)' }; const w = low(a.choose), op = [...el.options].find(q => low(q.textContent) === w || low(q.value) === w) || [...el.options].find(q => low(q.textContent).startsWith(w)); if (!op) return { error: 'the list has no "' + a.choose + '"', it_has: [...el.options].map(q => clean(q.textContent)).slice(0, 40) };
          if (op.disabled) return { error: '"' + clean(op.textContent) + '" is dimmed in that list' }; over(x, y, o); el.focus({ preventScroll: true }); el.value = op.value; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); out.chose = clean(op.textContent); }
        else if (a.type !== undefined) { if (!/^(INPUT|TEXTAREA)$/.test(el.tagName) || /^(checkbox|radio|file|range|button)$/.test(el.type)) return { error: '"' + nameOf(el) + '" is not a field to type in (' + k + ')' }; over(x, y, o); const t0 = down(x, y, o); up(x, y, o, t0); typeInto(el, a.type, a.enter); out.typed = String(a.type); }
        else if (k === 'list' && how === 'click') return { error: '"' + nameOf(el) + '" is a list: its entries open only under a hand. choose: "the entry" sets it', it_has: [...el.options].map(q => clean(q.textContent)).slice(0, 40), now: stateOf(el) };
        else if (k === 'link' && how === 'click' && el.target === '_blank') return { error: 'that is a link out of the Bench (' + el.href + '): give the person the address, a press here does not open it' };
        else if (how === 'hover') { over(x, y, o); await sleep(60); const tt = el && (el.title || (el.closest('[title]') || {}).title); out = { hovered: what, says: tt ? clean(tt).slice(0, 1200) : undefined, note: tt ? undefined : 'no hover text of its own here (some hints are drawn by the app a moment later: look { text } reads them)' }; }
        else if (a.wheel !== undefined) { const n = +a.wheel || 0; over(x, y, o); under(x, y).dispatchEvent(new WheelEvent('wheel', { ...base(x, y, o), deltaY: n * 100, deltaMode: 0 })); out.wheel = n; }
        else if (a.to || a.by) { const x1 = a.to ? +a.to.x : x + (+a.by.dx || 0), y1 = a.to ? +a.to.y : y + (+a.by.dy || 0); if (![x1, y1].every(Number.isFinite)) return { error: 'to: { x, y } (a place of the page) or by: { dx, dy } (pixels)' }; over(x, y, o); await drag(x, y, Math.max(0, Math.min(innerWidth - 1, x1)), Math.max(0, Math.min(innerHeight - 1, y1)), o); out.dragged = { from: { x: Math.round(x), y: Math.round(y) }, to: { x: Math.round(x1), y: Math.round(y1) } }; }
        else if (how === 'hold') { over(x, y, o); const t0 = down(x, y, o), ms = a.ms === undefined ? 0 : Math.max(20, Math.min(30000, +a.ms || 0)); held = { x, y, o, t0, what };
          if (ms) { await sleep(ms); release(); out.held_ms = ms; } else { heldTimer = setTimeout(release, 60000); out.held = true; out.note = 'it is held down: press { release: true } lets it go (it lets go by itself after a minute)'; } }
        else if (how === 'double') { over(x, y, o); let t0 = down(x, y, { ...o, detail: 1 }); up(x, y, { ...o, detail: 1 }, t0); await sleep(40); t0 = down(x, y, { ...o, detail: 2 }); up(x, y, { ...o, detail: 2 }, t0); mev(under(x, y), 'dblclick', x, y, { ...o, detail: 2 }); out.how = 'double click'; }
        else if (how === 'right') { over(x, y, o); const t0 = down(x, y, o); up(x, y, o, t0); out.how = 'right click'; }
        else if (how === 'click') { over(x, y, o); const t0 = down(x, y, o); await sleep(30); up(x, y, o, t0); if (k === 'tick' || k === 'choice') out.now = el.checked ? 'on' : 'off'; }
        else return { error: 'how: click (the default), double, right, hover or hold' };
        if (a.key !== undefined) { const kk = keyOf(a.key), t = document.activeElement || document.body, init = { key: kk.key, code: kk.code, bubbles: true, cancelable: true, composed: true, ...mods(kk.o) }; t.dispatchEvent(new KeyboardEvent('keydown', init)); t.dispatchEvent(new KeyboardEvent('keyup', init)); out.key = a.key; }
        out.at = { x: Math.round(x), y: Math.round(y) };
      }
      await sleep(Math.max(0, Math.min(3000, a.settle === undefined ? 220 : +a.settle || 0)));
    } finally { H.end(); }
    if (H.seen.length) out.needs_person = 'this opens ' + [...new Set(H.seen)].join(' and ') + ', which the browser gives only to a press of the person\'s own hand: ask them to press it' + (what ? ' ("' + (a.name || what) + '")' : '');
    out.then = diff(before, snap()); if (el && el.isConnected && a.name !== undefined && stateOf(el) !== undefined && out.now === undefined) out.now = stateOf(el);
    return out;
  }

  // ── arrange ──
  const DOCKS = '.sc-win, .bb-win, .dbgwin, .vp2-monwin';
  const headOf = w => w.querySelector('.vp2-analog-head, .dbgwin-title, .sc-head, .bb-head, .mon-head, .xs-head, .kb-head, .aw-head, .arr-head, .gs-head') || w.firstElementChild || w;
  function grabPoint(w) { const h = headOf(w), r = h.getBoundingClientRect(), y = r.top + Math.min(r.height / 2, 12); for (let i = 0; i <= 24; i++) { const x = r.left + 8 + (r.width - 16) * i / 24; if (x < 0 || x >= innerWidth || y < 0 || y >= innerHeight) continue; const t = document.elementFromPoint(x, y); if (t && h.contains(t) && !t.closest('button, input, select, textarea, a, label')) return { x, y }; } return null; }
  const winInfo = w => { const lk = L(), m = lk ? lk.map().windows.find(q => (w.id && q.id === w.id) || q.name === whose(w.firstElementChild || w)) : null, r = w.getBoundingClientRect(); return m || { name: whose(w.firstElementChild || w) || w.id, ...R(r) }; };
  async function moveTo(w, x, y) { const r0 = w.getBoundingClientRect(), g = grabPoint(w); x = Math.round(x); y = Math.round(y);
    if (g) { await drag(g.x, g.y, Math.max(0, Math.min(innerWidth - 1, g.x + (x - r0.left))), Math.max(0, Math.min(innerHeight - 1, g.y + (y - r0.top))), {}); await sleep(40); }
    let r = w.getBoundingClientRect(); const cx = Math.max(0, Math.min(innerWidth - 40, x)), cy = Math.max(0, Math.min(innerHeight - 24, y));
    if (Math.abs(r.left - cx) > 3 || Math.abs(r.top - cy) > 3) {      // (its title bar is covered, or the drag was held back: put where asked, within the page, and kept as a drag keeps it)
      w.style.left = cx + 'px'; w.style.top = cy + 'px'; w.style.right = 'auto'; w.style.bottom = 'auto'; if (window.spin2dock && window.spin2dock.hold) window.spin2dock.hold(w);
      try { if (w.id) { const P = JSON.parse(localStorage.getItem('spin2.winPlace') || '{}') || {}, q = w.getBoundingClientRect(); P[w.id] = [Math.round(q.left), Math.round(q.top), innerWidth, innerHeight]; localStorage.setItem('spin2.winPlace', JSON.stringify(P)); } } catch (e) {}
      r = w.getBoundingClientRect(); }
    return r; }
  function area() { const tb = document.getElementById('toolbar'), sb = document.getElementById('statusbar'), dk = document.getElementById('dock'); let top = 4, bottom = innerHeight - 4, right = innerWidth - 4; if (tb && shown(tb)) top = Math.round(tb.getBoundingClientRect().bottom) + 4; if (sb && shown(sb)) bottom = Math.round(sb.getBoundingClientRect().top) - 4;
    if (dk && shown(dk)) { const l = dk.getBoundingClientRect().left; if (l > innerWidth * 0.45) right = Math.round(l) - 6; } return { left: 4, top, right, bottom }; }
  async function tidy() { const lk = L(); if (!lk) return { error: 'this page has no look' }; const A = area(), all = [...document.querySelectorAll('.sc-win, .dbgwin, .bb-win, .vp2-monwin, .xs-win, .addon-win, .kb-win')].filter(w => shown(w) && !w.classList.contains('docked') && !w.classList.contains('popped'));
    if (!all.length) return { tidied: 0, note: 'no window floats (docked windows stand in their column: arrange { window, dock: false } floats one)' };
    // (v268-pre1, seen on his page: a live window measured small at one instant was put under another and ended a fifth off the page, and the answer
    // said "none over another".) A window's size is the largest of three looks a tenth of a second apart; and what is told at the end is MEASURED.
    const size = new Map(); for (let k = 0; k < 3; k++) { if (k) await sleep(100); for (const w of all) { const r = w.getBoundingClientRect(), o = size.get(w) || { wd: 0, ht: 0 }; size.set(w, { wd: Math.max(o.wd, Math.ceil(r.width)), ht: Math.max(o.ht, Math.ceil(r.height)) }); } }
    const S = all.map(w => ({ w, ...size.get(w) })).sort((p, q) => q.ht - p.ht || q.wd - p.wd), GAP = 8, put = [], spill = [], roomW = A.right - A.left, roomH = A.bottom - A.top;
    // COLUMNS FROM THE RIGHT EDGE, the tallest windows first: a window goes under the first column's last where it fits (the column widens for it
    // while the page has the width), else it begins a column, else it does not fit beside the others
    const cols = [], total = () => cols.reduce((n, c) => n + c.w, 0) + GAP * Math.max(0, cols.length - 1);
    for (const s of S) { if (s.ht > roomH + 1 || s.wd > roomW) { spill.push(s); continue; }
      let c = cols.find(c => c.h + GAP + s.ht <= roomH + 1 && total() - c.w + Math.max(c.w, s.wd) <= roomW);
      if (c) { s.col = c; s.dy = c.h + GAP; c.h += GAP + s.ht; c.w = Math.max(c.w, s.wd); }
      else if (total() + (cols.length ? GAP : 0) + s.wd <= roomW) { c = { w: s.wd, h: s.ht }; cols.push(c); s.col = c; s.dy = 0; }
      else spill.push(s); }
    { let right = A.right; for (const c of cols) { c.right = right; right -= c.w + GAP; } }
    for (const s of S) if (s.col) put.push([s, s.col.right - s.wd, A.top + s.dy]);
    // ONE THAT DOES NOT FIT lies where it covers least - and least of all another's title bar - and in front, so that it is seen whole
    const rects = put.map(([s, x, y]) => ({ x, y, w: s.wd, h: s.ht })), cover = (x, y, s) => { let n = 0; for (const r of rects) { const ix = Math.max(0, Math.min(x + s.wd, r.x + r.w) - Math.max(x, r.x)); n += ix * Math.max(0, Math.min(y + s.ht, r.y + r.h) - Math.max(y, r.y)) + 20 * ix * Math.max(0, Math.min(y + s.ht, r.y + 30) - Math.max(y, r.y)); } return n; };
    for (const s of spill) { let best = null; const xm = Math.max(A.left, A.right - s.wd), ym = Math.max(A.top, A.bottom - Math.min(s.ht, roomH));
      for (let y = A.top; y <= ym; y += 24) for (let x = A.left; x <= xm; x += 24) { const c = cover(x, y, s); if (!best || c < best.c) best = { x, y, c }; }
      best = best || { x: A.left, y: A.top }; put.push([s, best.x, best.y]); rects.push({ x: best.x, y: best.y, w: s.wd, h: s.ht }); }
    for (const [s, x, y] of put) await moveTo(s.w, x, y);      // (those that did not fit are moved last: they end in front)
    // what came of it, measured: a window that grew or was held back is brought into the room, and the answer counts what the page now shows
    await sleep(150);
    for (const [s] of put) { const r = s.w.getBoundingClientRect(); if (r.bottom > A.bottom + 1 || r.right > A.right + 1 || r.top < A.top - 1 || r.left < A.left - 1) await moveTo(s.w, Math.max(A.left, Math.min(r.left, A.right - r.width)), Math.max(A.top, Math.min(r.top, A.bottom - r.height))); }
    await sleep(60); const m = lk.map(), fl = m.windows.filter(q => !q.docked), over = fl.filter(q => q.covered_pct), off = fl.filter(q => q.off_page_pct);
    return { tidied: put.length, side_by_side: fl.length - over.length, laid_over: over.length || undefined, off_the_page: off.length ? off.map(q => q.name) : undefined, windows: fl,
      note: over.length || off.length ? (over.length ? over.map(q => q.name + ' is partly under ' + (q.covered_by || []).join(', ')).join('; ') + ': not all fit beside one another in the room of ' + (A.right - A.left) + ' x ' + (A.bottom - A.top) + ' the page has for floating windows. ' : '') + (off.length ? off.map(q => q.name).join(', ') + ' is larger than the page\'s room. ' : '') + 'Docking the big ones (dock: true) or closing some makes room' : 'every floating window is on the page, none over another' }; }
  async function arrange(a) {
    a = a || {}; const lk = L(); if (!lk) return { error: 'this page has no look (an older build)' };
    if (a.tidy) return tidy();
    if (a.dock_width !== undefined) { const D = window.spin2dock; if (!D || !D.shown) return { error: 'no window is docked: the dock\'s column is not there' }; D.setWidth(Math.max(0, +a.dock_width || 0)); await sleep(80); return { dock_width: Math.round(D.width) || 'its own', note: '0 gives the column the width its windows ask for' }; }
    if (a.window === undefined || a.window === '') { const m = lk.map(); return { windows: m.windows, page: m.page, room: area(), note: 'arrange { window: "Scope", x, y } moves one by its title bar; w, h size one that has a size of its own; front: true; dock: true / false; close: true; tidy: true places every floating window on the page, none over another while there is room' }; }
    const w = lk.find(a.window); if (!w || !w.matches('.sc-win, .dbgwin, .bb-win, .vp2-monwin, .xs-win, .addon-win, .kb-win, .arr-pane')) return { error: 'no window shown is called "' + a.window + '"', windows: lk.map().windows.map(q => q.name) };
    const name = winInfo(w).name, did = [], notes = [];
    if (a.close) { const h = headOf(w), b = [...h.querySelectorAll('button, .arr-x')].find(q => /^(\u2715|\u00D7|x|close)$/i.test(clean(q.textContent)) || /^close/i.test(q.title || '') || /(^|-)(x|close)$/.test(q.className)); if (!b) return { error: 'the ' + name + ' window has no close button' }; const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (under(x, y) === b || b.contains(under(x, y))) { const t0 = down(x, y, {}); up(x, y, {}, t0); } else b.click(); await sleep(150); return { closed: name, windows: lk.map().windows.map(q => q.name) }; }
    if (a.dock !== undefined) { const D = window.spin2dock; if (!D || !w.matches(DOCKS)) notes.push('this kind of window does not dock'); else if (D.isDocked(w) !== !!a.dock) { D.dock(w, !!a.dock); await sleep(150); did.push(a.dock ? 'docked' : 'floated'); } }
    const docked = w.classList.contains('docked');
    if (a.w !== undefined || a.h !== undefined) { const cs = getComputedStyle(w), rz = cs.resize; if (rz === 'none' || !rz) notes.push('the ' + name + ' window is as large as what it shows: it has no size of its own to set');
      else { // (the size asked for is the window's whole size, edge to edge: what the style takes is found by setting it and reading the window back)
        const set = (prop, want, dim) => { w.style[prop] = want + 'px'; const got = w.getBoundingClientRect()[dim]; if (Math.abs(got - want) > 0.5) w.style[prop] = Math.max(40, want - (got - want)) + 'px'; };
        if (a.w !== undefined && rz !== 'vertical' && !docked) set('width', Math.max(120, Math.min(innerWidth - 8, +a.w || 0)), 'width'); else if (a.w !== undefined) notes.push(docked ? 'docked, its width is the column\'s (dock_width)' : 'only its height can be set'); if (a.h !== undefined && rz !== 'horizontal') set('height', Math.max(80, Math.min(innerHeight - 8, +a.h || 0)), 'height'); await sleep(120); did.push('sized'); } }
    if (a.x !== undefined || a.y !== undefined) { if (docked) notes.push('a docked window stands in the dock\'s column: dock: false floats it, then it can be moved'); else { const r = w.getBoundingClientRect(); await moveTo(w, a.x === undefined ? r.left : +a.x, a.y === undefined ? r.top : +a.y); did.push('moved'); } }
    if (a.front && !docked) { const g = grabPoint(w); if (g) { const t0 = down(g.x, g.y, {}); up(g.x, g.y, {}, t0); } else if (window.spin2front) window.spin2front(w); await sleep(60); did.push('to the front'); }
    if (!did.length && !notes.length) notes.push('nothing asked: x, y / w, h / front: true / dock: true or false / close: true');
    await sleep(40); const now = lk.map().windows.find(q => (w.id && q.id === w.id) || q.name === name) || R(w.getBoundingClientRect()); return { window: name, did: did.length ? did : undefined, now, notes: notes.length ? notes : undefined };
  }
  window.spin2press = { press, arrange, controls, get held() { return held ? held.what : null; } };
})();
