// ─────────────────────────────────────────────────────────────────────────────
//  Pop-out (v243; Chip, 9 Dec 2026: "Could it be possible to do drag away windows and form new browser tabs?", then
//  "All windows should be floatable (detachable, separate panes)" and "the bottom sections of the app ... too, so that
//  the entire main pane could be the editor and TOOLS sidebar"). A window of the app - every instrument and chip
//  window, a DEBUG display, a Monitor, the Breadboard, Getting Started, the Knowledge Base - and THE BOTTOM PANEL
//  (#buildpanel: the run bar, the pins, the traces, the Terminal, the messages) can live in a browser window of its
//  own, on a second monitor say, and go on showing the same live data.
//
//  As the dock (src/dock.js), with no change to the windows' own code: the detached window is THE SAME ELEMENT, moved
//  into the body of a browser window this page opens (window.open, about:blank: same origin, so the element just
//  moves; its listeners and its canvas go with it) and given the class "popped", which makes it fill that window. The
//  page's style sheets and icon are copied there (and again when they change), the body's classes and data-
//  attributes kept the same.
//
//  What the windows' code expects of "the page" is kept true while anything is out:
//    - LOOKUPS: document.getElementById / querySelector / querySelectorAll of this page also find what is in a
//      detached window (the code looks its own parts up by id: $('vp2-pins'));
//    - EVENTS: a mouse or key event, a click, an input over there is repeated on this page's document WITH ITS REAL
//      TARGET (an own "target" on the copy), so a drag that listens on window goes on working and so does a handler
//      this page keeps on document for everything ("a click on #tb-...", the editor's shortcuts);
//    - MENUS AND TIPS the code appends to document.body right after a click or a move over there are moved over there.
//
//  How it goes out: the pop-out button in its title bar, or a drag of the title bar that ends OUTSIDE the page (it
//  opens where the mouse was let go). How it comes back: the same button, closing the browser window, or the
//  window's own close button (it is then closed, and opens in the page next time). Closing or reloading the app closes
//  them all.
//
//  NOT DONE: remembering what was out (a browser opens a new window only behind a click); a tab in the SAME browser
//  window (this page is then hidden and the browser stops its drawing clock, so the detached window stands still).
//  It cannot work where pop-ups are refused (the Claude artifact pane).
//  window.spin2pop: { pop(el, x, y) -> the browser window or null, back(el), isOut(el), can(el), count, windows }
// ─────────────────────────────────────────────────────────────────────────────
(() => {
  if (typeof document === 'undefined') return;
  const WIN = '.sc-win, .bb-win, .dbgwin, .vp2-monwin, .vp2-analog, .bp-pane';      // (v264-pre4: .bp-pane - each pane under the control row: Pins, Terminal, Messages, Listing)   // (.vp2-analog: Decode, Listen, the analog and Monitor choosers)
  const HEAD = '.vp2-analog-head, .dbgwin-title, .bp-head, .bp-pane-head';
  const out = new Map();                                          // el -> { w, home, next, docked, css, obs, sync, menus, gone }
  const can = el => !!el && el.nodeType === 1 && el.matches(WIN);
  const headOf = el => el.querySelector(HEAD);
  const title = el => { if (el.id === 'buildpanel') return 'Run and Terminal'; if (el.classList.contains('bp-pane')) return ({ pins: 'Pins', term: 'Terminal', msgs: 'Messages', list: 'Listing' })[el.dataset.pane] || 'Pane'; const h = headOf(el), t = h && (h.querySelector('.mon-title') || h.firstChild); return ((t && t.textContent) || 'Window').trim().split('\n')[0].slice(0, 40) || 'Window'; };
  const mark = el => { const b = el.querySelector('.pop-btn'); if (!b) return; const o = out.has(el); b.innerHTML = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (o ? '<path d="M10 2L3.5 8.5M3 4.5V9h4.5"/>' : '<rect x="1.5" y="3.5" width="7" height="7" rx="1"/><path d="M4.5 1.5h5a1 1 0 0 1 1 1v5"/>') + '</svg>';   /* (v243-pre14: a drawing, centred in its box - the characters sat low and left) */ b.setAttribute('aria-label', o ? 'Back into the page' : 'Detach'); b.title = o ? 'Back into the page' : 'Detach: a browser window of its own, for a second monitor (or drag the title bar off the page)'; b.setAttribute('aria-label', b.title); };
  let seq = 0, zoomTold = false;

  // ── the page's lookups also find what is detached (only while something is) ──
  const D = document, byId = D.getElementById.bind(D), qs = D.querySelector.bind(D), qsa = D.querySelectorAll.bind(D);
  const docs = () => [...out.values()].map(s => { try { return s.w.closed ? null : s.w.document; } catch { return null; } }).filter(Boolean);
  D.getElementById = id => { const e = byId(id); if (e || !out.size) return e; for (const d of docs()) { const x = d.getElementById(id); if (x) return x; } return null; };
  D.querySelector = sel => { const e = qs(sel); if (e || !out.size) return e; for (const d of docs()) { try { const x = d.querySelector(sel); if (x) return x; } catch {} } return null; };
  D.querySelectorAll = sel => { const a = qsa(sel); if (!out.size) return a; let more = []; for (const d of docs()) { try { more = more.concat([...d.querySelectorAll(sel)]); } catch {} } return more.length ? [...a, ...more] : a; };

  function back(el) {
    const s = out.get(el); if (!s) return; out.delete(el);
    s.obs.disconnect(); s.sync.disconnect(); s.menus.disconnect(); s.gone.disconnect(); if (s.fonts) window.removeEventListener('spin2font', s.fonts);
    el.classList.remove('popped', 'pop-fill'); el.style.cssText = s.css;
    const ro = () => { if (s.roBack) { s.roBack(); s.roBack = null; } };
    if (!s.keep) ro();
    if (s.keep) {                                                  // (not a window its own code has taken or thrown away)
      const home = s.home && s.home.isConnected ? s.home : document.body;
      if (s.next && s.next.parentNode === home) home.insertBefore(el, s.next); else home.appendChild(el);
      ro();                                                       // (in the page again: this page's observers watch it again)
      if (s.docked && window.spin2dock) window.spin2dock.dock(el, true); else if (window.spin2front && (el.id !== 'buildpanel' && !el.classList.contains('bp-pane'))) window.spin2front(el);
    }
    try { s.w.close(); } catch {}
    mark(el); window.dispatchEvent(new Event('resize'));
  }

  function pop(el, x, y, css0) {
    if (!can(el) || out.has(el)) return null;
    const r = el.getBoundingClientRect(), W = Math.max(320, el.clientWidth || Math.ceil(r.width)), H = Math.max(160, el.clientHeight || Math.ceil(r.height));   // (without its border: over there it has none)
    const sx = Math.round(x == null ? window.screenX + r.left + 40 : x), sy = Math.round(y == null ? window.screenY + r.top + 80 : y);
    let w = null; try { w = window.open('', 'pb-pop-' + (++seq) + '-' + Date.now().toString(36),   // (a name of its own each time: a name used again would give back a window that is just closing)
      `popup=yes,width=${W},height=${H},left=${sx},top=${sy}`); } catch {}
    if (!w || !w.document) { if (window.spin2toast) window.spin2toast('The browser did not allow a new window here.'); return null; }
    const d = w.document;
    d.head.innerHTML = ''; d.body.innerHTML = '';
    d.title = title(el) + ' — Propeller Bench';
    const styles = () => { for (const n of [...d.head.querySelectorAll('style, link')]) n.remove(); for (const n of qsa('head style, head link[rel="stylesheet"], head link[rel="icon"]')) { const c = d.importNode(n, true); if (c.tagName === 'LINK') c.href = n.href; d.head.appendChild(c); } };
    const copy = () => { d.documentElement.className = document.documentElement.className; d.body.className = document.body.className + ' pop-body'; for (const k of Object.keys(d.body.dataset)) delete d.body.dataset[k]; Object.assign(d.body.dataset, document.body.dataset); for (const a of ['data-theme', 'style']) { const v = document.documentElement.getAttribute(a); if (v == null) d.documentElement.removeAttribute(a); else d.documentElement.setAttribute(a, v); } };
    styles(); copy();
    // (v260-pre26; Chip's picture of the detached Diagram window, its part symbols empty boxes) THE APP'S FONT IS ADDED OVER THERE TOO: the page adds
    // it by script (src/app.js), and such a face is its own page's - a detached window had the system's monospace, and none of the diagram characters
    let face = null;
    // (v260-pre27; Chip: "When I detach it, it loses the font sometimes.") The face was made from the font's ADDRESS in the new window, once: a window just
    // opened can drop what it has begun to load, and the failure was swallowed. Now the page reads the font's bytes once and each window's face is made
    // FROM THE BYTES (nothing to load over there); a failure is tried again (5 times, and at the window's next focus); a newer call takes over from an older.
    let fgen = 0;
    const fonts = async () => { const F = window.spin2font, id = ++fgen; if (!F || !w.FontFace || w.closed) return;
      let buf = null; try { buf = F.bytes ? await F.bytes() : null; } catch {}
      for (let n = 0; n < 5; n++) { if (id !== fgen || w.closed) return;
        try { const nf = new w.FontFace(F.family, buf ? buf.slice(0) : `url("${F.url}")`, F.desc()); await nf.load(); if (id !== fgen || w.closed) return;
          d.fonts.add(nf); if (face && face !== nf) d.fonts.delete(face); face = nf; try { w.dispatchEvent(new Event('resize')); } catch {} window.dispatchEvent(new Event('resize')); return; } catch {}
        await new Promise(r => setTimeout(r, 200 * (n + 1) * (n + 1))); } };
    w.addEventListener('focus', () => { if (!face || ![...d.fonts].includes(face)) fonts(); });
    fonts(); window.addEventListener('spin2font', fonts);
    const sync = new MutationObserver(ms => { if (ms.some(m => m.target === document.head)) styles(); copy(); });
    sync.observe(document.body, { attributes: true }); sync.observe(document.documentElement, { attributes: true }); sync.observe(document.head, { childList: true });
    const docked = el.classList.contains('docked'), home = docked ? el._home || document.body : el.parentNode, next = docked ? null : el.nextSibling, css = css0 != null ? css0 : el.style.cssText;
    // (v243-pre14; Chip: "The knowledge base and getting started windows open full screen when I detach them. They should
    // only be the same size, but without scroll bars.") A WINDOW THAT HOLDS ITS HEIGHT AND SCROLLS INSIDE (the Knowledge
    // Base's list and page, the guide's text) is not the height of its content: let go, it is taller or shorter. Over there it FILLS the
    // browser window (pop-fill: its own scrolling goes on inside) and the browser window keeps the size it had here -
    // in pre7..13 the fit took its whole content for what it needed and grew the browser window to the screen.
    // (v260-pre23; Chip's picture of the Executor, cut off at the bottom with a scroll bar) TALL: a window that scrolls AS A WHOLE, only
    // because the page was too short for it (not sized by hand), fills its browser window too, but that one is made as tall as the content - as far as the screen goes.
    let fill = false, tall = false;
    if (!docked) { const h0 = el.offsetHeight, sh = el.style.height, sm = el.style.maxHeight; el.style.setProperty('height', 'auto', 'important'); el.style.setProperty('max-height', 'none', 'important');
      fill = Math.abs(el.offsetHeight - h0) > 8; tall = fill && !sh && el.offsetHeight > h0 && /auto|scroll/.test(getComputedStyle(el).overflowY);   /* (taller or shorter: either way its height here was its own, not its content's) */ el.style.removeProperty('height'); el.style.removeProperty('max-height'); el.style.height = sh; el.style.maxHeight = sm; }
    if (docked) el.classList.remove('docked');
    el.classList.add('popped'); el.classList.toggle('pop-fill', fill); d.body.appendChild(el);
    const roBack = window.__roHandOver ? window.__roHandOver(el, w) : null;      // (src/ro-shim.js: its size observers are the other window's while it is there)
    // its own close button (the window's code hides the element): closed over there, back in the page for next time
    const obs = new MutationObserver(() => { if (el.hidden || el.style.display === 'none') back(el); }); obs.observe(el, { attributes: true, attributeFilter: ['hidden', 'style'] });
    // ... or its code has thrown the element away (a DEBUG display, a Monitor at the next run)
    const gone = new MutationObserver(() => { if (el.parentNode !== d.body && out.has(el)) { out.get(el).keep = false; back(el); } }); gone.observe(d.body, { childList: true });
    // what the windows' code listens for on this page: repeated on its document, with the real target
    let last = 0;
    const real = (ev, e) => { Object.defineProperty(ev, 'target', { value: e.target, configurable: true }); Object.defineProperty(ev, 'srcElement', { value: e.target, configurable: true }); return ev; };
    const mouse = e => { last = Date.now();
      const ev = real(new (e.type === 'wheel' ? WheelEvent : MouseEvent)(e.type, { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY, button: e.button, buttons: e.buttons, detail: e.detail, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey, deltaX: e.deltaX, deltaY: e.deltaY, deltaMode: e.deltaMode }), e);
      if (!document.dispatchEvent(ev)) e.preventDefault(); };
    for (const t of ['mousemove', 'mouseup', 'mousedown', 'click', 'dblclick']) w.addEventListener(t, mouse);
    // (lane 4; from lane 6, stages 2 and 3) THE PAGE HEARS TWO THINGS BEFORE ANY WINDOW'S OWN CODE DOES (app.js: one listener each, in capture, on the window): a
    // right click - to refuse the browser's menu and, in a box that is typed into, to give the app's own - and a key of the app's Ctrl list. Repeated on their
    // way OUT only, as everything else is, a window whose code stops them never told the page: Getting Started and the Knowledge Base stop every key but F1,
    // a value's box every key - so in a detached window Ctrl+S was the BROWSER'S "save this page". So the right click is repeated AS IT COMES IN, once, with
    // the real target: the page's answer is taken back before anything here has heard it, and a menu the page makes for that target is made in this window.
    w.addEventListener('contextmenu', mouse, true);
    // (from lane 5) ... and A PRESS'S POINTER EVENTS are repeated: a picture that takes pointerdown and prevents its default sends no mousedown at all, and
    // what the page waits for on its own window - a drag's pointerup (the Breadboard's knob, the Virtual pane's corner), a press elsewhere - never came.
    const pointer = e => { let ev; try { ev = new PointerEvent(e.type, { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY, button: e.button, buttons: e.buttons, pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey }); } catch { return; } document.dispatchEvent(real(ev, e)); };
    for (const t of ['pointerdown', 'pointerup', 'pointercancel']) w.addEventListener(t, pointer, true);
    w.addEventListener('mousedown', e => { if (window.spin2still) window.spin2still.leaveField(e); }, true);      // (lane 4, A: a press on the title bar leaves a field being typed in, here as in the page - src/syswin.js)
    // ... and a key that can be one of the app's (Ctrl or the Mac's key held, or F3: app.js ctrlKey()) is told to the page AS IT COMES IN, once: what the
    // page takes and stops (it ran the shortcut) is stopped here too, as a window in the page would never hear it. Every other key is repeated on its way out.
    const told = new WeakSet(), early = e => e.ctrlKey || e.metaKey || e.key === 'F3' || e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey);      // (from lane 6, stage 4: the Menu key and Shift+F10 too - the page takes them in capture for a field's own menu; a box whose code stops its keys never told the page)
    const key = (e, first) => { if (told.has(e)) return;
      const ev = real(new KeyboardEvent(e.type, { bubbles: true, cancelable: true, key: e.key, code: e.code, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey, repeat: e.repeat }), e);
      let through = false; const probe = () => { through = true; }; if (first) { told.add(e); document.addEventListener(e.type, probe, true); }      // (stopped on the page's window, in capture: it never reaches the page's document)
      if (!document.dispatchEvent(ev)) e.preventDefault();
      if (first) { document.removeEventListener(e.type, probe, true); if (!through) e.stopPropagation(); } };
    w.addEventListener('keydown', e => { if (early(e)) key(e, true); }, true);
    w.addEventListener('keydown', e => key(e)); w.addEventListener('keyup', e => key(e));
    const plain = e => { document.dispatchEvent(real(new Event(e.type, { bubbles: true }), e)); };
    w.addEventListener('input', plain); w.addEventListener('change', plain);
    // a menu or a tip made on this page's body just after something happened over there belongs over there
    const FLOATS = '.bb-menu, [class*="menu"], [class*="tip"], [class*="-pop"]';
    const menus = new MutationObserver(ms => { if (Date.now() - last > 600 || w.closed) return;
      for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && n.parentNode === document.body && n.matches(FLOATS) && !n.matches(WIN) && !n.classList.contains('gs-ring')) {
        d.body.appendChild(n); const b = n.getBoundingClientRect(); if (b.right > w.innerWidth) n.style.left = Math.max(2, w.innerWidth - b.width - 2) + 'px'; if (b.bottom > w.innerHeight) n.style.top = Math.max(2, w.innerHeight - b.height - 2) + 'px'; } });
    menus.observe(document.body, { childList: true });
    out.set(el, { w, home, next, docked, css, obs, sync, menus, gone, roBack, fonts, keep: true });
    // the browser window is closed: the element comes back AT ONCE, while that document is whole - at beforeunload
    // if the browser sends it, else at pagehide. (Not a moment later: a document that has been shut down takes every
    // event listener off its elements, and the window would come back with dead buttons - tried, 9 Dec.)
    const home_ = () => { if (out.has(el) && out.get(el).w === w) back(el); };
    w.addEventListener('beforeunload', home_); w.addEventListener('pagehide', home_);
    mark(el); window.dispatchEvent(new Event('resize'));
    // (v243-pre7; Chip: "they immediately took on scroll bars because they were just slightly undersized") THE BROWSER
    // WINDOW IS MADE TO FIT. What a browser gives for "width=W,height=H" is not always W x H inside (its zoom, the
    // display's scaling, its own least size), and a few pixels short is two scroll bars. So, a few times while the
    // window settles: with its scroll bars off, what the content needs (never less than the size the window had in the
    // page) is compared with what there is, and the browser window is grown by what is missing.
    // (v243-pre14; Chip: "It looks like everything goes full-screen when detached!") THE FIT RAN AWAY in pre7..13: it compared
    // what the content needed with window.innerWidth / innerHeight, and while a resize of the browser window is under way
    // those and the page's layout are not of the same moment - each pass asked for the difference again, to the screen's
    // size. (The test browser's windows are not real; this was found with a windowed browser on a virtual screen,
    // tests/popout-real.js.) NOW: everything is measured from the layout alone (the document's own client size against
    // its scroll size), ONE resize at a time - the next look waits for the window's resize event and a frame - and a
    // window that scrolls inside (fill) is never grown for its content.
    let hand = false;      // (v260-pre23: a window made smaller by hand is left at that - it sprang back to the size it had in the page)
    // how much taller the browser window can get: to the bottom of its screen, and first moved up if that is not enough
    const grow = need0 => { const g = gain || guess(), need = need0 * g, s = w.screen, top = s.availTop || 0, end = top + s.availHeight, below = end - (w.screenY + w.outerHeight), up = Math.max(0, w.screenY - top);      // (the screen's room is in its points; what comes back is the page's again)
      if (need > below && up > 0) { const by = Math.min(up, need - Math.max(0, below)); try { w.moveTo(w.screenX, w.screenY - by); } catch {} return Math.max(0, Math.min(need, below + by)) / g; }
      return Math.max(0, Math.min(need, below)) / g; };
    const root = d.documentElement; let fits = 0, busy = false, again = false, busyT = 0, seenW = -1, seenH = -1, waits = 0, lags = 0;
    const free = late => { clearTimeout(busyT); if (!busy) return; busy = false; if (late === true) { fits = 99; try { oW = w.outerWidth; oH = w.outerHeight; } catch {} }      /* (pre28: its outside is known again, or the next zoom is not seen as one) */   // (no resize came of it: the screen's edge, or a browser that will not - no more asking)
      if (again) { again = false; fit(1); } };
    const born = Date.now();
    // (v260-pre26; Chip, 23 Dec 2026, of a window detached from a page at 150%: "it came out small/regular") A DETACHED WINDOW HAS A ZOOM OF ITS OWN: the
    // browser keeps one for the page and one for all detached windows (they are blank pages), and no page can set it. Ctrl + over there is the
    // person's, and the browser remembers it for every detached window after. What this does for it: a zoom is not taken for a hand's resize (the
    // outside stays as it is, the inside gets smaller) and the window is fitted again; and what is asked of the browser is in ITS points - at 150% an
    // inside 100 px short is 150 outside (`gain`, learnt from what the first resize gave).
    // (v260-pre28; Chip, zooming a detached window out again: "if I shrink it, it leaves the frame big") ... AND A ZOOM OUT MAKES THE BROWSER WINDOW SMALLER:
    // the fit only ever grew it. At a zoom, once, it may also take away what is too much (`slim`) - unless the window's size is his own (`own`: he has
    // dragged its edge since the last fit), which a zoom leaves as it is.
    let oW = 0, oH = 0, gain = 0, asked = null, slim = false, own = false, fitW = 0, fitH = 0, askedAt = 0;
    const STEPS = [0.25, 1 / 3, 0.5, 2 / 3, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5], snap = q => STEPS.reduce((b, s) => Math.abs(s - q) < Math.abs(b - q) ? s : b, 1);
    const guess = () => { const q = w.innerWidth > 0 ? w.outerWidth / w.innerWidth : 1; let g = 1; for (const s of STEPS) if (s <= q + 0.012) g = s; return g; };      // (the frame makes the outside a little more: the step at or under)
    w.addEventListener('resize', () => {
      const zoomed = !busy && oW && w.outerWidth === oW && w.outerHeight === oH;      // (the same outside: the inside changed by a zoom)
      if (asked && w.outerWidth !== asked.oW && asked.rw > 8 && d.documentElement.clientWidth - asked.cw > 4) gain = snap((w.outerWidth - asked.oW) / (d.documentElement.clientWidth - asked.cw));
      else if (asked && w.outerHeight !== asked.oH && asked.rh > 8 && d.documentElement.clientHeight - asked.ch > 4) gain = snap((w.outerHeight - asked.oH) / (d.documentElement.clientHeight - asked.ch));
      if (zoomed) { slim = !own; hand = false; gain = 0; fits = 0; seenW = -1; waits = 0; setTimeout(() => fit(1), 120); }
      else if (!busy && Date.now() - born > 3000 && Date.now() - askedAt > 450) { const r = d.documentElement; own = true;      /* (askedAt, pre28: a resize of ours can come as two events, width then height - the second was taken for his hand, and a window still 1 px short kept its scroll bars) */ hand = r.clientWidth < W - 1 || r.clientHeight < H - 1 || el.scrollHeight > r.clientHeight + 1; }
      oW = w.outerWidth; oH = w.outerHeight;
      if (busy) { try { w.requestAnimationFrame(() => w.requestAnimationFrame(free)); } catch { free(); } } });
    const fit = last => { if (w.closed || !out.has(el) || out.get(el).w !== w) return;
      if (hand) { root.style.overflow = ''; return; }
      if (busy) { again = true; return; }
      root.style.overflow = 'hidden';
      const cw = root.clientWidth, ch = root.clientHeight;
      // (only a window that is at rest is measured: the same size at two looks 80 ms apart - one that is still opening, or
      // being sized by the browser, is looked at again)
      if ((cw !== seenW || ch !== seenH) && waits++ < 25) { seenW = cw; seenH = ch; setTimeout(() => fit(last), 80); return; }
      // (v260-pre23) ... AND ITS PAGE HAS CAUGHT UP WITH IT: a window still opening has its size outside (711 px) and none, or 180 px, inside for
      // a moment; what was asked for then came ON TOP of the size it was about to have (710 -> 1242 px, one time in a few). (Not for ever: a zoomed page is never equal to its outside.)
      // (v260-pre26: told in the screen's own points, which no zoom changes - a zoomed window is narrower inside than outside for good, and waited a second here)
      if ((!w.outerWidth || w.innerWidth * (w.devicePixelRatio || 1) < w.outerWidth - 60) && lags++ < 12) { seenW = -1; setTimeout(() => fit(last), 80); return; }
      let dw = 0, dh = 0;
      if (cw > 0 && ch > 0) {
        dw = Math.max(root.scrollWidth - cw, fill ? 0 : el.scrollWidth - cw, W - cw);
        dh = fill ? H - ch : Math.max(root.scrollHeight - ch, el.scrollHeight - ch, H - ch);
        // (v260-pre22; the interface audit, finding 14) THE WIDTH FIRST. A browser window that is still opening can be a few cm
        // wide for a moment: its text wraps, the content is twice as tall, and that height, asked for in the same step, stayed
        // (Hub 556 -> 1192 px with a program stopped). While the width is short the height asked for is the page's own (H);
        // what the content needs is measured at the next look, at the right width.
        if (Math.ceil(dw - 0.5) > 0) dh = H - ch;
        else if (tall && el.scrollHeight - ch > Math.max(0, dh)) dh = grow(el.scrollHeight - ch);
        dw = Math.ceil(dw - 0.5); dh = Math.ceil(dh - 0.5);
        // (v260-pre28) HALF A PIXEL SHORT IS SHORT: at 200% an outside of 1143 points is 571.5 px inside; the whole numbers above call that 572, and the
        // window had both scroll bars for the half. The exact size is asked of the layout.
        { const b = root.getBoundingClientRect(); if (dw === 0 && b.width > 0 && W - b.width > 0.05) dw = 1; if (dh === 0 && b.height > 0 && H - b.height > 0.05) dh = 1; }
        // (what it needs, in its own px, is what it had when it last fitted: no zoom changes that. Its content cannot say - a detached window's element is as big as its browser window)
        if (slim && dw <= 0 && dh <= 0 && fitW) { const sw = fitW - cw, shh = fitH - ch; if (sw < -1) dw = sw; if (shh < -1) dh = shh; }
        else if (!slim && dw <= 0 && dh <= 0) { fitW = cw; fitH = ch; }
      }
      const less = slim && (dw < 0 || dh < 0); if (!(dw > 0 || dh > 0)) slim = false;      // (one taking away a zoom; what follows only adds)
      if ((dw > 0 || dh > 0 || less) && fits++ < 40) { busy = true; again = true; busyT = setTimeout(() => free(true), 500); const g = gain || guess(), rw = Math.ceil((less ? dw : Math.max(0, dw)) * g), rh = Math.ceil((less ? dh : Math.max(0, dh)) * g);
        asked = { rw, rh, cw, ch, oW: w.outerWidth, oH: w.outerHeight }; oW = 0; askedAt = Date.now();      // (oW = 0: the resize that comes of this is not a zoom)
        try { w.resizeBy(rw, rh); } catch { free(); } }
      if (last) root.style.overflow = ''; };
    for (const [t, last] of [[60, 0], [200, 0], [450, 0], [800, 1]]) setTimeout(() => fit(last), t);
    // ... and whenever the window's content grows afterwards (an add-on's page that asks for more room, a row added)
    try { let q = 0; const ro = new w.ResizeObserver(() => { if (!q) q = setTimeout(() => { q = 0; fit(1); }, 120); }); ro.observe(el); if (tall) for (const c of el.children) ro.observe(c); } catch {}
    // an add-on's page is in a frame, and a frame speaks to the window it is in: what it says is passed to the app's page
    w.addEventListener('message', e => { try { window.dispatchEvent(new MessageEvent('message', { data: e.data, origin: e.origin, source: e.source })); } catch {} });
    // (v260-pre26) the page is magnified and the detached window is not: said once, with the way to it (no page can do it for him)
    setTimeout(() => { try { if (!zoomTold && !w.closed && w.devicePixelRatio < window.devicePixelRatio - 0.05 && window.spin2toast) { zoomTold = true; window.spin2toast('A detached window has its own zoom. Press Ctrl + in it once: the browser keeps it for every detached window.'); } } catch {} }, 1500);
    try { w.focus(); } catch {}
    return w;
  }

  // (pre7; Chip: "These detach and dock buttons need to be right-justified near the close button on every window that has
  // them") Many title bars push their close button to the right end by an automatic margin, and the buttons put in
  // before it stayed at the left, by the title. The automatic margin goes to the first of the group - the detach
  // button, the dock's up / down / dock, then the close button - so the whole group is at the right end together.
  const GROUP = '.pop-btn, .dock-mv, .dock-btn';
  function group(el) {
    const head = headOf(el); if (!head) return;
    const close = [...head.children].reverse().find(c => c.matches('button.x, .x, .bp-close, [title="Close"]')); if (!close) return;
    const g = [...head.children].filter(c => c.matches(GROUP)); if (!g.length) return;
    // (something between them and the close button - a spacer, a late label: they are put straight before it, in their order)
    let together = true; for (let i = g.length - 1, p = close.previousElementSibling; i >= 0; i--, p = p && p.previousElementSibling) if (p !== g[i]) { together = false; break; }
    if (!together) for (const b of g) head.insertBefore(b, close);
    // (... or the bar spreads its things out evenly - Decode, Listen: the title at the left, the close button at the right)
    const ml = getComputedStyle(close).marginLeft, auto = ml === 'auto' || parseFloat(ml) > 8 || close.dataset.popAuto === '1' || /space-/.test(getComputedStyle(head).justifyContent) || el.classList.contains('ao-win');      // (an add-on's window is as narrow as its content when this is asked: its close button's auto margin measures 0)
    if (!auto) return;
    close.dataset.popAuto = '1'; close.style.marginLeft = '0';
    for (const b of g) b.style.marginLeft = b === g[0] ? 'auto' : '';
  }
  function adopt(el) {
    if (!can(el)) return; const head = headOf(el); if (!head || head.querySelector('.pop-btn')) return; el._popSeen = true;   // (a window that makes its title bar again gets the button again)
    const b = document.createElement('button'); b.className = 'pop-btn'; b.type = 'button';   // (not .dock-btn: the dock marks the first one of those as its own)
    b.addEventListener('mousedown', e => e.stopPropagation());
    b.addEventListener('click', e => { e.stopPropagation(); if (out.has(el)) back(el); else pop(el); });
    const x = head.querySelector('.dock-mv') || head.querySelector('.dock-btn') || head.querySelector('button.x, .x, .bp-close, [title="Close"]') || null;
    if (x && x.parentNode === head) head.insertBefore(b, x); else head.appendChild(b);
    mark(el); group(el);
    // a drag of the title bar that ends outside the page: it opens there
    head.addEventListener('mousedown', e => { if (e.button || e.target.closest('button, input, select, textarea, a, label') || out.has(el)) return;
      const css0 = el.style.cssText;                           // (where it was before the drag: it comes back there)
      const up = ev => { removeEventListener('mouseup', up, true);
        if (ev.clientX < 0 || ev.clientY < 0 || ev.clientX > innerWidth || ev.clientY > innerHeight) { const r = el.getBoundingClientRect(); pop(el, ev.screenX - Math.min(r.width - 40, Math.max(40, e.clientX - r.left)), ev.screenY - 20, css0); } };
      addEventListener('mouseup', up, true); });
  }
  const scan = root => { if (can(root)) adopt(root); if (root.querySelectorAll) for (const el of root.querySelectorAll(WIN)) adopt(el); };
  // (a window's title bar may come after the window itself: look again when something is added inside one)
  new MutationObserver(ms => { for (const m of ms) { for (const n of m.addedNodes) if (n.nodeType === 1) scan(n); const p = m.addedNodes.length && m.target.nodeType === 1 && m.target.closest && m.target.closest(WIN); if (p) { adopt(p); if ([...m.addedNodes].some(n => n.nodeType === 1 && n.matches && n.matches(GROUP))) group(p); } } }).observe(document.body, { childList: true, subtree: true });
  scan(document.body);
  addEventListener('pagehide', () => { for (const el of [...out.keys()]) back(el); });
  window.spin2pop = { pop, back, can, isOut: el => out.has(el), get count() { return out.size; }, get windows() { return [...out.keys()]; } };
})();
