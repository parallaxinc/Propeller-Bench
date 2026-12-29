// ─────────────────────────────────────────────────────────────────────────────
//  The dock (v211, stage 2 of the interface revamp): the instrument windows can sit BESIDE the code instead of over
//  it. Every window - the Scope, the Breadboard, a Monitor, a DEBUG display, the chip's own windows (Smart pin,
//  Streamer, Hub ...) - gets a dock button in its title bar; docked, it moves into a column at the right of the
//  page, full height, and the editor and the bottom panel give it the room. Floating again, it goes back where it
//  was. The Scope and the Breadboard dock when they first open (the two big ones); what the person chose for each
//  kind of window is remembered.
//
//  One mechanism for all of them, with no change to the windows' own code: a docked window is the same element,
//  moved into #dock and given the class "docked", which takes it out of fixed positioning. Its own drag code still
//  runs and changes left / top, which a docked window ignores.
// ─────────────────────────────────────────────────────────────────────────────
(() => {
  if (typeof document === 'undefined') return;
  const WIN = '.sc-win, .bb-win, .dbgwin, .vp2-monwin', HEAD = '.vp2-analog-head, .dbgwin-title';
  const dock = document.getElementById('dock'); if (!dock) return;
  const kind = el => el.classList.contains('dbgwin') ? 'debug' : el.classList.contains('vp2-monwin') ? 'monitor' : el.classList.contains('bb-win') ? 'breadboard' : el.id === 'sc-win' ? 'scope' : (el.id || 'window').replace(/-\d+$/, '');
  const DEFAULT = { scope: true, breadboard: true };
  let prefs = {}; try { prefs = JSON.parse(localStorage.getItem('spin2.dock') || '{}') || {}; } catch {}
  let auto = !window.__noDock;                                   // (the suite's older checks place and drag floating windows: run.js turns the automatic docking off)
  const wants = el => { const k = kind(el); return k in prefs ? !!prefs[k] : auto && !!DEFAULT[k]; };
  const keep = (el, on) => { prefs[kind(el)] = on; try { localStorage.setItem('spin2.dock', JSON.stringify(prefs)); } catch {} };
  const shown = el => !el.hidden && el.style.display !== 'none';
  const grip = document.getElementById('dock-grip');
  // (v224-pre6; Kaio, 27 Nov) the order of the docked windows is the person's: each has an up and a down button, and the
  // order (by kind of window) is remembered - a window docked later goes to its place in it, not always to the end
  let order = []; try { order = JSON.parse(localStorage.getItem('spin2.dockOrder') || '[]') || []; } catch {}
  const kids = () => [...dock.children].filter(e => e.classList.contains('docked'));
  const moves = () => { const K = kids().filter(shown); K.forEach((e, i) => { const [u, d] = e.querySelectorAll('.dock-mv'); if (u) u.disabled = i === 0; if (d) d.disabled = i === K.length - 1; }); };
  const update = () => { const any = [...dock.children].some(shown); if (dock.hidden === any) { dock.hidden = !any; window.dispatchEvent(new Event('resize')); } if (grip) grip.hidden = dock.hidden; moves(); };
  function place(el) {
    const i = order.indexOf(kind(el)); let before = null;
    if (i >= 0) for (const k of kids()) { if (k === el) continue; const j = order.indexOf(kind(k)); if (j > i || j < 0) { before = k; break; } }
    dock.insertBefore(el, before);
  }
  function move(el, dir) {
    const K = kids().filter(shown), i = K.indexOf(el), o = K[i + dir]; if (i < 0 || !o) return;
    if (dir < 0) dock.insertBefore(el, o); else dock.insertBefore(el, o.nextSibling);
    order = [...new Set(kids().map(kind))]; try { localStorage.setItem('spin2.dockOrder', JSON.stringify(order)); } catch {}
    moves(); intoView(el);      // (the window moved is kept in view - under a held guide's foot, where there is one)
  }
  const mark = el => { const b = el.querySelector('.dock-btn'); if (b) { const d = el.classList.contains('docked'); b.innerHTML = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (d ? '<path d="M3 9l6-6M4.5 3H9v4.5"/>' : '<path d="M1.5 6h6M5 3.5L7.5 6 5 8.5M10 2v8"/>') + '</svg>'; b.setAttribute('aria-label', d ? 'Float' : 'Dock'); b.title = d ? 'Float: back over the page, where it can be dragged' : 'Dock: beside the code, not over it'; b.setAttribute('aria-label', d ? 'Float this window' : 'Dock this window'); } };
  function setDocked(el, on, remember) {
    const is = el.classList.contains('docked');
    if (on && !is) { el._home = el.parentNode; place(el); el.classList.add('docked'); }
    else if (!on && is) { el.classList.remove('docked'); (el._home && el._home.isConnected ? el._home : document.body).appendChild(el); if (window.spin2front) window.spin2front(el); }
    if (remember) keep(el, on);
    mark(el); update(); window.dispatchEvent(new Event('resize'));
    if (on) intoView(el); else requestAnimationFrame(() => whole(el));
  }
  // (lane 4; from lane 5, stage 5: "with the Scope docked, on a 1366 x 640 page, the Breadboard opened wholly below the column's fold: I pressed Breadboard
  // and nothing came") A WINDOW THAT IS TAKEN INTO THE COLUMN, OR OPENED IN IT, IS BROUGHT INTO VIEW: the column is scrolled just far enough - to its top when
  // the window is taller than the column. Only then; never while it stands open (a person's own scrolling is left alone).
  // (lane 4; HIS WORD OF 26 DEC 01:20, STYLE-GUIDE 11 rule 20) "INTO VIEW" MEANS UNDER THE GUIDE'S FOOT, NOT UNDER THE COLUMN'S TOP. Getting Started docked keeps
  // its place at the top of its column (position: sticky - lane 6's part), and what the column scrolls goes under it. The dock asks nothing of the guide but
  // that: any docked window that is held (sticky, standing at the column's top) takes its height off the room, and the window comes into view right under it.
  // The guide is made short when a window joins it: the dock looks again when a held window changes its size within a second and a half (the watcher below).
  const heldFoot = (el, d) => { let y = 0; for (const c of dock.children) { if (c === el || !shown(c) || !c.classList.contains('docked')) continue; const cs = getComputedStyle(c); if (cs.position !== 'sticky') continue;
    const r = c.getBoundingClientRect(); if (r.height && r.top - d.top <= (parseFloat(cs.top) || 0) + 12) y = Math.max(y, r.bottom - d.top); } return y; };      // (held = sticky and standing at the column's top now: its foot, from the column's top)
  let lastIn = null, lastAt = 0;
  function intoView(el) { lastIn = el; lastAt = performance.now(); requestAnimationFrame(() => { if (!el.isConnected || el.parentNode !== dock || !shown(el)) return; const d = dock.getBoundingClientRect(), r = el.getBoundingClientRect(), foot = heldFoot(el, d), top = d.top + (foot ? foot + 8 : 6);
    // (under a held guide the window BEGINS 8 px under its foot - where lane 6's guide puts a window that has just docked (src/help.js under()): one place, so
    // the two never pull against each other - unless it stands whole in the room under the guide already; with nothing held, as it always was: just far enough)
    if (foot) { if (r.top < top - 1 || r.bottom > d.bottom - 6) dock.scrollTop += r.top - top; }
    else if (r.top < top) dock.scrollTop -= top - r.top; else if (r.bottom > d.bottom - 6) dock.scrollTop += Math.min(r.top - top, r.bottom - d.bottom + 6); }); }
  // ... AND THE SAME WHEN A DOCKED WINDOW IS BROUGHT FORWARD: its Tools button pressed again, or whatever calls window.spin2front for it, while it stands in the
  // column - it was given a z-index, which a docked window has no use for, and stayed where it was, out of sight. Only at a person's own act (a press or a key
  // just before), and never for a press inside the window itself: the column does not move under the pointer that is working in it.
  let actAt = 0, downIn = null; addEventListener('pointerdown', e => { actAt = performance.now(); downIn = e.target; }, true); addEventListener('keydown', () => { actAt = performance.now(); downIn = null; }, true);
  const frontToo = () => { const f0 = window.spin2front; if (!f0 || f0._dock) return; const f = el => { const r = f0(el);
      try { if (el && el.parentNode === dock && shown(el) && performance.now() - actAt < 600 && !(downIn && el.contains(downIn))) intoView(el); } catch {} return r; }; f._dock = true; window.spin2front = f; };
  frontToo();
  // ... AND ONE THAT IS LET GO OF THE COLUMN IS WHOLE ON THE PAGE where the page has room for it: it floats again where it floated before, and on a smaller
  // page that place cut it - the Scope let go at 1366 x 640 ended 44 px under the page's edge, its trigger's fields with it, with no bar to reach them.
  function whole(el) { if (!el.isConnected || el.classList.contains('docked') || el.classList.contains('popped') || !shown(el)) return; const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
    if (r.bottom > innerHeight - 4 && r.top > 4) el.style.top = Math.max(4, Math.round(innerHeight - 4 - r.height)) + 'px';
    if (r.right > innerWidth - 4 && r.left > 4) { el.style.left = Math.max(4, Math.round(innerWidth - 4 - r.width)) + 'px'; el.style.right = 'auto'; } }
  // (lane 4, STYLE-GUIDE 11 I: "a window opens where it was") A FLOATING WINDOW'S PLACE IS REMEMBERED. Its cog, its pin and whether it is docked were kept
  // over a reload; where it had been dragged to was not - every window opened at its place in the cascade again, each time the page was loaded. Now the
  // place a window is let go at is kept by the window's id (spin2.winPlace) and given back when the window is made. A window with no id of its own - a
  // DEBUG display, a monitor's screen - is placed by the program that makes it, as before. Held to the page: a place kept on a larger screen is brought in.
  let places = {}; try { places = JSON.parse(localStorage.getItem('spin2.winPlace') || '{}') || {}; } catch {}
  const floats = el => !!el.id && !el.classList.contains('docked') && !el.classList.contains('popped');
  // (the suite turns the docking off - window.__noDock - for its older checks, which place windows themselves and would meet a place kept by an earlier page
  // of the same browser; a check OF the kept places sets window.__keepPlace beside it)
  const own = () => !window.__noDock || !!window.__keepPlace;
  const putPlace = el => { const p = floats(el) && own() && places[el.id]; if (!p) return;
    el.style.left = p[0] + 'px'; el.style.top = p[1] + 'px'; el.style.right = 'auto'; hold(el, Math.max(innerWidth, p[2] || 0), Math.max(innerHeight, p[3] || 0)); };      // (kept with its page's size: a place from a larger screen is brought in as a resize would bring it)
  const savePlace = el => { if (!floats(el) || !shown(el)) return; const r = el.getBoundingClientRect(); if (!r.width) return;
    places[el.id] = [Math.round(r.left), Math.round(r.top), innerWidth, innerHeight]; try { localStorage.setItem('spin2.winPlace', JSON.stringify(places)); } catch {} };
  function adopt(el) {
    frontToo();      // (window.spin2front may be made after this file: looked for again with each window)
    if (!el.matches || !el.matches(WIN) || el._dockSeen) return; el._dockSeen = true;
    const head = el.querySelector(HEAD); if (!head) return;
    head.addEventListener('mousedown', e => { if (e.button || e.target.closest('button, input, select, textarea, a, label')) return; const r0 = el.getBoundingClientRect();
      const up = () => { removeEventListener('mouseup', up, true); const r = el.getBoundingClientRect(); if (Math.abs(r.left - r0.left) > 1 || Math.abs(r.top - r0.top) > 1) savePlace(el); };
      addEventListener('mouseup', up, true); });
    const b = document.createElement('button'); b.className = 'dock-btn'; b.type = 'button';
    b.addEventListener('mousedown', e => e.stopPropagation());
    b.addEventListener('click', e => { e.stopPropagation(); setDocked(el, !el.classList.contains('docked'), true); });
    const x = head.querySelector('button.x') || head.querySelector('button[title="Close"]') || head.lastElementChild;
    if (x && x.parentNode === head) head.insertBefore(b, x); else head.appendChild(b);
    for (const [dir, ch, tip] of [[-1, '▲', 'Move this window up in the column'], [1, '▼', 'Move this window down in the column']]) {
      const m = document.createElement('button'); m.className = 'dock-mv'; m.type = 'button'; m.textContent = ch; m.title = tip; m.setAttribute('aria-label', tip);
      m.addEventListener('mousedown', e => e.stopPropagation()); m.addEventListener('click', e => { e.stopPropagation(); move(el, dir); });
      head.insertBefore(m, b);
    }
    mark(el);
    if (wants(el)) setDocked(el, true, false);
    putPlace(el);
    onScreen(el);
    { let due = false; const ask = () => { if (!due) { due = true; requestAnimationFrame(() => { due = false; fitHead(el); }); } };      // (whenever its title bar says something else, or it is docked, let go or shown)
      new MutationObserver(ask).observe(head, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'class', 'style'] }); new MutationObserver(ask).observe(el, { attributes: true, attributeFilter: ['class', 'hidden'] });
      if (typeof ResizeObserver !== 'undefined') new ResizeObserver(ask).observe(head);      // (... or is made narrower by what is in it)
      ask(); }
  }
  // (lane 4, B and A) A DOCKED WINDOW'S TITLE BAR IS WHOLE. Docked, a title bar has two buttons more (up and down, 44 px), and the windows that are made to a
  // width - Events, the Executor, FIFO, HyperRAM - had no room for them: the bar ran out under the window's edge, and what was cut off was the close mark
  // (Events: all of it, and a third of the dock button - the window could not be closed or let go from the column but from the Tools list). Now a docked
  // window is as wide as its title bar needs: its least width is raised by what the bar lacks, and given back when it floats or is detached.
  function fitHead(el) {
    const h = el.querySelector(HEAD); if (!h) return;
    if (!el.classList.contains('docked') || el.parentNode !== dock) { if (el._dockMin) { el.style.removeProperty('--dock-min'); el._dockMin = 0; } return; }
    if (!shown(el)) return;
    const was = el._dockMin || 0; if (was) el.style.removeProperty('--dock-min');      // (--dock-min is its least width ONLY while it is in the column - src/style.css: let go or detached, it is its own width at once)
    const over = h.scrollWidth - h.clientWidth, need = over > 0 ? Math.ceil(parseFloat(getComputedStyle(el).width) + over) : 0;
    if (need) el.style.setProperty('--dock-min', need + 'px'); el._dockMin = need;
    if (need !== was) update();
  }
  // (v231-pre5) A FLOATING WINDOW STAYS ON THE SCREEN AS IT OPENS AND AS IT GROWS (Chip, 2 Dec: "check every window for
  // appropriate sizing"). The windows open in a cascade - each kind 28 or 34 px further down than the last - and a tall one (the
  // SD card's sector, Events, a Smart pin's scene) opened low ran off the bottom: on a page 1000 px high the SD card's last 220 px
  // could not be reached but by dragging the window up. Now, whenever a floating window's size changes (it is shown, its contents
  // grow), one that passes the bottom edge is moved up to end there, and one that passes the left edge is moved right. A window
  // the person drags is not touched by this - dragging does not change its size - and a docked one is the column's.
  function onScreen(el) {
    if (typeof ResizeObserver === 'undefined') return;
    new ResizeObserver(() => { { const vis = el.isConnected && shown(el) && el.classList.contains('docked'); if (vis && !el._dockVis) intoView(el); el._dockVis = vis;
        // (a held window made short or whole just after another came: that one is looked at again; and the window itself, when it grows to its size a moment
        // after it was brought in - Memory, its button pressed again, is written anew: it was 74 px high when the column was scrolled, and 458 a frame later)
        if (vis && lastIn && performance.now() - lastAt < 1500 && (lastIn === el || getComputedStyle(el).position === 'sticky')) { const t = lastAt; intoView(lastIn); lastAt = t; } }      // (opened in the column: brought into view)
      if (!el.isConnected || el.classList.contains('docked') || el.classList.contains('popped') || !shown(el)) { el._dockW = 0; return; } const r = el.getBoundingClientRect();
      // (lane 4, the robot's resize survey) HIDDEN WITH ITS CHIP'S SIDE (a rule hides it, not its own "hidden": it has no size) it is remembered as hidden, with the
      // page's size it last stood on - the page made smaller meanwhile, it came back where it had stood: 16 of the Virtual P2's windows and 7 of the P1's out of reach.
      if (!r.height) { if (el._dockW > 0) el._dockW = -1; return; }
      if (r.bottom > innerHeight - 4 && r.top > 4) el.style.top = Math.max(4, Math.round(innerHeight - 4 - r.height)) + 'px';
      if (r.left < 4 && r.right < innerWidth - 4) { el.style.left = '4px'; el.style.right = 'auto'; }
      // (lane 4) ... and one that has GROWN past the right edge is moved left to end there, as at the bottom (it was left cut, its close mark off the page)
      const w0 = el._dockW || 0; el._dockW = r.width; if (w0 <= 0) { const was = w0 < 0 && el._dockPage || [innerWidth, innerHeight]; hold(el, was[0], was[1]); el._dockCall = call && performance.now() - call.at < 800 ? call : null; el._dockTill = performance.now() + 1500; }      // (shown again: within a drag's limits on the page as it is now)
      let clear = false; if (el._dockCall && performance.now() < el._dockTill) clear = beside(el, el._dockCall); else el._dockCall = null;      // (... and not on top of what called it - looked at again while it grows to its size: its figures come a moment after it does)
      // (v264: NOT when it was just moved clear of its caller - this went by where it stood before that move, and put it back over the caller: Memory,
      // called from the stopped cog's column at the page's right edge while it grew to its size)
      if (!clear && w0 > 0 && r.width > w0 + 0.5 && r.right > innerWidth - 4 && r.left > 4) { el.style.left = Math.max(4, Math.round(innerWidth - 4 - r.width)) + 'px'; el.style.right = 'auto'; }
      el._dockPage = [innerWidth, innerHeight]; }).observe(el);
  }
  // (lane 4; from lane 3, stage 2: "the Memory window opens at 640, 300 whatever is there: pressed from the debugger panel's pointers it covers the panel it
  // was called from") A WINDOW THAT IS CALLED UP DOES NOT LAND ON WHAT CALLED IT. What was pressed last (or had the keyboard at Enter / Space) is kept for a
  // moment; a floating window shown right after, lying over the panel or window that press was in, is moved by the shortest way that clears it - left, right,
  // up or down, whole on the page - and, where no way clears the whole panel, the shortest that clears the row that was pressed. A window its user has put
  // somewhere (spin2.winPlace) is shown where it was last: his place is not second-guessed.
  let call = null; const CALLER = '.dbg-panel, ' + WIN;
  const note = e => { const t = e.target; if (!t || !t.closest) return; if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return; if (e.type === 'mousedown' && e.button) return;
    if (t.closest('.bench-menu, .name-menu')) { if (call) call.at = performance.now(); return; }      // (an entry of the menu that thing gave: still that thing's call)
    const box = t.closest(CALLER); call = box ? { t, box, row: (t.closest('tr') || t).getBoundingClientRect(), at: performance.now() } : null; };      // (the row's place now: a panel that is drawn again throws the pressed element away)
  addEventListener('mousedown', note, true); addEventListener('keydown', note, true);
  function beside(el, c) {
    if (!c || !own() || !floats(el) || places[el.id] || c.box === el || el.contains(c.t) || !c.box.isConnected) return false;
    const R = el.getBoundingClientRect(), over = B => R.left < B.right && R.right > B.left && R.top < B.bottom && R.bottom > B.top && B.width > 0;
    for (const B of [c.box.getBoundingClientRect(), c.row]) { if (!over(B)) return false;
      const inX = x => Math.max(4, Math.min(innerWidth - 4 - R.width, x)), inY = y => Math.max(4, Math.min(innerHeight - 4 - R.height, y));      // (the other way it only comes whole onto the page)
      const ways = [[B.left - 8 - R.width, inY(R.top)], [B.right + 8, inY(R.top)], [inX(R.left), B.top - 8 - R.height], [inX(R.left), B.bottom + 8]]
        .filter(([x, y]) => x >= 4 && y >= 4 && x + R.width <= innerWidth - 4 && y + R.height <= innerHeight - 4).sort((a, b) => (Math.abs(a[0] - R.left) + Math.abs(a[1] - R.top)) - (Math.abs(b[0] - R.left) + Math.abs(b[1] - R.top)));
      if (ways.length) { el.style.left = Math.round(ways[0][0]) + 'px'; el.style.top = Math.round(ways[0][1]) + 'px'; el.style.right = 'auto'; return true; } }
    return false;
  }
  // (lane 4; the walk of 24 Dec: "a window is lost when the page is made smaller" - 50 of 78 runs, every kind of window) WHEN THE PAGE IS RESIZED every
  // floating window is looked at, here, for all of them (help.js and kbwin.js had a listener each, the Breadboard and the Add-ons their own care at opening):
  //   a window that was WHOLE on the page before, and is cut by the smaller page, is moved in so that it is whole again - or, larger than the page, starts
  //   at the page's corner;
  //   a window its user had parked part-way off the page stays parked, but within the limits a drag keeps: 60 px of it on the page at either side, its
  //   title bar on the page (not above it, not under the bottom edge).
  // window.spin2dock.hold(el) does it for one window at any time (a place kept from a larger screen, in putPlace above).
  let pageW = innerWidth, pageH = innerHeight;
  function hold(el, w0, h0) {
    if (!el.isConnected || el.classList.contains('docked') || el.classList.contains('popped') || !shown(el)) return false; const r = el.getBoundingClientRect(); if (!r.width || !r.height) return false;
    let x = r.left, y = r.top;
    if (r.right > innerWidth - 4 && r.right <= w0 + 0.5 && r.left >= -0.5) x = Math.max(4, innerWidth - 4 - r.width);      // (it was whole: whole again)
    if (r.bottom > innerHeight - 4 && r.bottom <= h0 + 0.5 && r.top >= -0.5) y = Math.max(4, innerHeight - 4 - r.height);
    x = Math.max(60 - r.width, Math.min(innerWidth - 60, x)); y = Math.max(0, Math.min(innerHeight - 40, y));               // (a drag's limits)
    if (Math.abs(x - r.left) < 0.5 && Math.abs(y - r.top) < 0.5) return false;
    el.style.left = Math.round(x) + 'px'; el.style.top = Math.round(y) + 'px'; el.style.right = 'auto'; return true;
  }
  addEventListener('resize', () => { if (innerWidth === pageW && innerHeight === pageH) return; const w0 = pageW, h0 = pageH; pageW = innerWidth; pageH = innerHeight;
    for (const el of document.querySelectorAll(WIN)) if (el._dockSeen) hold(el, w0, h0); });
  const scan = root => { if (root.matches && root.matches(WIN)) adopt(root); else if (root.querySelectorAll) for (const el of root.querySelectorAll(WIN)) adopt(el); };
  new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) scan(n); }).observe(document.body, { childList: true, subtree: true });
  new MutationObserver(update).observe(dock, { childList: true, subtree: false, attributes: true, attributeFilter: ['hidden', 'style'] });
  new MutationObserver(update).observe(dock, { attributes: true, attributeFilter: ['hidden'], subtree: true });
  scan(document.body);
  // (v224-pre6; Kaio) the column's width: as wide as its windows need (up to 60% of the page) until the grip at its left
  // edge is dragged - then that width, remembered; a double-click on the grip gives the width back to the windows
  const setW = (w, save) => { if (w) { dock.style.width = Math.round(w) + 'px'; dock.classList.add('sized'); } else { dock.style.width = ''; dock.classList.remove('sized'); }
    if (save) try { if (w) localStorage.setItem('spin2.dockW', String(Math.round(w))); else localStorage.removeItem('spin2.dockW'); } catch {} window.dispatchEvent(new Event('resize')); };
  const clampW = w => Math.max(160, Math.min(window.innerWidth - 240, w));
  try { const w = +localStorage.getItem('spin2.dockW'); if (w > 0) setW(clampW(w), false); } catch {}
  if (grip) {
    grip.addEventListener('mousedown', e => { if (e.button) return; e.preventDefault(); grip.classList.add('on');
      const dr = dock.getBoundingClientRect(), right = dr.right, off = dr.left - e.clientX, mv = ev => setW(clampW(right - ev.clientX - off), false),      /* (v260-pre19) the edge keeps its distance from the pointer: it does not jump to it at the first move */
       up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); grip.classList.remove('on'); setW(parseFloat(dock.style.width) || 0, true); };
      addEventListener('mousemove', mv); addEventListener('mouseup', up); });
    grip.addEventListener('dblclick', () => setW(0, true));
    addEventListener('resize', () => { const w = parseFloat(dock.style.width); if (w && w > window.innerWidth - 240) dock.style.width = clampW(w) + 'px'; });
  }
  window.spin2dock = {
    get width() { return parseFloat(dock.style.width) || 0; }, setWidth: w => setW(w ? clampW(w) : 0, true), move,
    dock: (el, on = true) => setDocked(el, on, true), isDocked: el => el.classList.contains('docked'), get shown() { return !dock.hidden; },
    auto(on) { auto = !!on; }, forget() { prefs = {}; try { localStorage.removeItem('spin2.dock'); } catch {} },
    hold: el => hold(el, innerWidth, innerHeight),      // (lane 4) a floating window brought within a drag's limits, now
  };
})();
