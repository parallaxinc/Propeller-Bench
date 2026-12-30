// (v267-pre5) LOOK: WHAT THE PERSON SEES, FOR AN AI (and for the checks). Chip, 29 Dec 2026: "It would be neat if it could do everything a person
// could, including reading the screen." - "If we could make it see the screen like a user does, it could arrange things sensibly for the user. You
// could also use this to note graphical errors, right?" - "it's resource-intensive to read a screen ... not something that should maybe be done
// routinely, but if it could be done to know 100% what the user is perceiving, it would be a good tool."
//
// THREE THINGS, THE CHEAP ONES FIRST:
//   map()       the page as it stands: its size; its parts (top bar, tools column, editor, bottom panel, the stopped cog's column, the App map,
//               the dock); every window that is open - its name, its place and size, whether it floats or is docked, its order front to back,
//               how much of it another window covers, how much of it is off the page; where the keyboard is; a menu or a field that is open.
//   faults()    what is WRONG to the eye, worked out from the browser's own answers (not from a picture): a field or a menu that is open but lies
//               UNDER something; a window whose title bar cannot be reached; a window or the page that scrolls sideways; a button or a field cut
//               off at its window's edge; words cut short with nothing to say the rest; a press target under 14 px.
//   text(win)   what one window, or a part of the page, SAYS (its words as laid out, cut at a limit).
//   picture()   THE REAL PIXELS, and only on the person's leave: the browser's own capture of this tab ("The AI may see this tab" in AI Access -
//               the browser asks them, once a visit). The whole page or one window, as a JPEG. Without that leave: no picture, and the answer
//               says how to get it. A picture costs an AI many times what the map does: the map and the faults are for every day.
// window.spin2look = { map, faults, text, picture, allow(), allowed, stop() }. The AI's tool is `look` (src/bench-core.js, src/assistant.js t_look).
(() => {
  const R = r => ({ x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) });
  const shown = e => { if (!e || !e.isConnected || e.hidden) return false; const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return false; const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  const WIN = '.sc-win, .dbgwin, .bb-win, .vp2-monwin, .xs-win, .addon-win, .kb-win, .arr-pane';
  const TITLE = '.dbgwin-title span, .mon-title, .sc-title, .bb-title, .xs-title, .ps-title, .kb-title, .aw-title, .arr-head';
  const PARTS = [['toolbar', 'the top bar'], ['vp2-tools', 'the Virtual chip\'s tools column'], ['edcol', 'the editor'], ['appmap', 'the App map'], ['dbgcol', 'the stopped cog\'s column'],
    ['buildpanel', 'the bottom panel'], ['p1d-pane', 'the real P1\'s debugger'], ['dock', 'the dock (docked windows)'], ['statusbar', 'the status bar'], ['ai-access', 'the AI Access panel']];
  const nameOf = w => { const t = w.querySelector(TITLE); let s = ((t && t.textContent) || '').replace(/\s+/g, ' ').trim(); if (!s) { const h = w.querySelector('.vp2-analog-head, .dbgwin-title'); s = h ? (h.firstElementChild ? h.firstElementChild.textContent : h.textContent).replace(/\s+/g, ' ').trim() : ''; } return (s || w.id || 'window').slice(0, 60); };
  const wins = () => [...document.querySelectorAll(WIN)].filter(shown);
  const zOf = e => { for (let n = e; n && n !== document.body; n = n.parentElement) { const z = getComputedStyle(n).zIndex; if (z !== 'auto' && getComputedStyle(n).position !== 'static') return +z || 0; } return 0; };
  const inter = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  // what the browser says is on top at a point of e (the element itself, or the thing that covers it)
  const topAt = (e, fx, fy) => { const r = e.getBoundingClientRect(), x = r.left + r.width * fx, y = r.top + r.height * fy; if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return undefined; return document.elementFromPoint(x, y); };
  const whose = t => { if (!t) return 'nothing'; const w = t.closest(WIN); if (w) return 'the ' + nameOf(w) + ' window'; for (const [id, n] of PARTS) { const p = document.getElementById(id); if (p && p.contains(t)) return n; } const m = t.closest('.name-menu, .bench-menu, .tb-menu-list, .val-edit'); return m ? 'a menu' : (t.id ? '#' + t.id : t.tagName.toLowerCase()); };
  const label = e => (e.getAttribute('aria-label') || (e.tagName === 'INPUT' || e.tagName === 'SELECT' ? (e.id || e.className || e.tagName.toLowerCase()) : e.textContent.replace(/\s+/g, ' ').trim()) || e.title || e.id || e.tagName.toLowerCase()).slice(0, 40);

  function map() {
    const W = wins(), vw = innerWidth, vh = innerHeight, page = { left: 0, top: 0, right: vw, bottom: vh };
    const order = W.map(w => ({ w, z: zOf(w), docked: w.classList.contains('docked') })).sort((a, b) => b.z - a.z);
    const windows = order.map((o, i) => { const r = o.w.getBoundingClientRect(), area = Math.max(1, r.width * r.height), on = inter(r, page);
      const above = o.docked ? [] : order.slice(0, i).filter(p => !p.docked && inter(r, p.w.getBoundingClientRect()) > 0);
      let cov = 0; if (above.length) { let hit = 0; const N = 8; for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) { const t = topAt(o.w, (a + .5) / N, (b + .5) / N); if (t && !o.w.contains(t) && t.closest(WIN)) hit++; } cov = Math.round(100 * hit / (N * N)); }
      const st = o.w.querySelector('.ps-state, .sc-state');
      return { name: nameOf(o.w), id: o.w.id || undefined, ...R(r), docked: o.docked || undefined, front: o.docked ? undefined : order.filter(p => !p.docked).indexOf(o) + 1,
        covered_pct: cov || undefined, covered_by: cov ? [...new Set(above.map(p => nameOf(p.w)))] : undefined, off_page_pct: on < area - 1 ? Math.round(100 * (1 - on / area)) : undefined, state: st && st.textContent.trim() || undefined }; });
    const parts = []; for (const [id, n] of PARTS) { const e = document.getElementById(id); if (shown(e)) parts.push({ part: n, id, ...R(e.getBoundingClientRect()) }); }
    const a = document.activeElement, open = [...document.querySelectorAll('.name-menu, .bench-menu, .tb-menu-list, .tb-menu-pop, .val-edit, #ai-access, .ui-ask-back, .bb-props')].filter(shown).map(e => ({ what: e.matches('.val-edit') ? 'an editing field' : e.id === 'ai-access' ? 'the AI Access panel' : e.matches('.ui-ask-back') ? 'a box that asks' : e.matches('.bb-props') ? 'a part\'s fields' : 'a menu',      /* (v267-pre14: a top bar menu, a box that asks and a part's fields are told too) */ ...R(e.getBoundingClientRect()), says: e.matches('.val-edit') ? (e.querySelector('input') || {}).value : e.innerText.replace(/\s+/g, ' ').trim().slice(0, 160) }));
    return { page: { w: vw, h: vh, zoom: +(devicePixelRatio || 1).toFixed(2), app: 'Propeller Bench ' + ((document.querySelector('.brand-ver') || {}).textContent || ''), chip: document.body.dataset.chip === 'p1' ? 'P1' : 'P2' },
      parts, windows, keyboard_in: a && a !== document.body ? whose(a) + ': ' + label(a) : 'nowhere', open: open.length ? open : undefined, status: ((document.getElementById('bp-status') || {}).textContent || '').replace(/\s+/g, ' ').trim().slice(0, 200) || undefined,
      note: 'places are x, y, w, h in CSS pixels from the page\'s top left; front: 1 is the window on top. faults: what is wrong to the eye; text: what a window says; picture: the real pixels (the person\'s leave, and many times the cost)' };
  }

  function faults() {
    const out = [], say = (kind, where, what, r) => out.push({ kind, where, what, ...(r ? R(r) : {}) });
    const vw = innerWidth, vh = innerHeight;
    // 1. the page itself moves sideways or down (it is one screen)
    const de = document.documentElement; if (de.scrollWidth > vw + 1) say('page scrolls sideways', 'the page', `it is ${de.scrollWidth} px wide in a window of ${vw}`); if (de.scrollHeight > vh + 1) say('page scrolls down', 'the page', `it is ${de.scrollHeight} px high in a window of ${vh}`);
    // 2. something open for the person's next key or press lies UNDER something else
    for (const e of [...document.querySelectorAll('.val-edit input, .name-menu, .bench-menu, .tb-menu-list')].filter(shown)) { const pts = [[.5, .5], [.1, .5], [.9, .5]].map(p => topAt(e, p[0], p[1])).filter(t => t !== undefined), bad = pts.find(t => !t || !(e.contains(t) || t.contains(e)));
      if (bad !== undefined) say('hidden under', whose(e), (e.tagName === 'INPUT' ? 'an editing field' : 'a menu') + ' is open but lies under ' + whose(bad), e.getBoundingClientRect()); }
    const a = document.activeElement; if (a && a !== document.body && shown(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && !a.closest('#edcol, .s2e') && a.getBoundingClientRect().width > 8) {   /* (the editor's own typing box is a 2 px thing under its caret: not a field to see) */ const t = topAt(a, .5, .5); if (t !== undefined && t && !(a.contains(t) || t.contains(a) || (t.closest('label') && t.closest('label').contains(a)))) say('hidden under', whose(a), 'the field that has the keyboard (' + label(a) + ') lies under ' + whose(t), a.getBoundingClientRect()); }
    // 3. windows: a title bar that cannot be reached, a sideways scroll, a control cut off at the window's edge
    for (const w of wins()) { const n = nameOf(w), r = w.getBoundingClientRect(), docked = w.classList.contains('docked'), head = w.querySelector('.vp2-analog-head, .dbgwin-title, .sc-head, .bb-head, .mon-head') || w;
      const hr = head.getBoundingClientRect();
      if (!docked && (hr.bottom < 8 || hr.top > vh - 8 || hr.right < 40 || hr.left > vw - 40)) say('out of reach', 'the ' + n + ' window', 'its title bar is off the page: it cannot be dragged back', r);
      for (const s of [w, ...w.querySelectorAll('*')]) { if (s.scrollWidth <= s.clientWidth + 1 || !s.clientWidth) continue; const cs = getComputedStyle(s); if (!/auto|scroll/.test(cs.overflowX) || s.classList.contains('sy-vbar')) continue; if (s.closest('pre, textarea, .s2e, .term-out, .ai-hunk, .kb-body, [data-hscroll-ok]')) continue; if (!shown(s)) continue;
        say('scrolls sideways', 'the ' + n + ' window', `${s === w ? 'the window' : (s.className ? '.' + String(s.className).split(' ')[0] : s.tagName.toLowerCase())} is ${s.scrollWidth} px wide in ${s.clientWidth}`, s.getBoundingClientRect()); break; }
      for (const c of w.querySelectorAll('button, input, select')) { if (!shown(c)) continue; const cr = c.getBoundingClientRect(); if (cr.right > r.right + 1 || cr.left < r.left - 1) { let sc = false; for (let p = c.parentElement; p && p !== w.parentElement; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth) { sc = true; break; } if (!sc) say('cut off', 'the ' + n + ' window', '"' + label(c) + '" reaches past the window\'s edge', cr); } }
    }
    // 4. words cut short with nothing to tell the rest (an ellipsis and no hover), anywhere that shows
    for (const e of document.querySelectorAll('button, .tb-menu-btn, td, th, span, label, div')) { if (e.children.length || !e.textContent.trim() || e.scrollWidth <= e.clientWidth + 1 || !e.clientWidth) continue; const cs = getComputedStyle(e); if (cs.overflowX === 'visible' || cs.textOverflow !== 'ellipsis' && cs.overflowX !== 'hidden') continue; if (!shown(e)) continue;
      if (e.title || e.closest('[title]') || e.closest('.s2e, pre, .term-out, .sy-vbar, .mm, #minimap')) continue; say('words cut short', whose(e), '"' + e.textContent.trim().slice(0, 50) + '" is cut at ' + e.clientWidth + ' px of ' + e.scrollWidth + ' and has no hover that says the rest', e.getBoundingClientRect()); if (out.length > 60) break; }
    // 5. a press target smaller than a fingertip of the mouse (14 px), among what shows
    for (const b of document.querySelectorAll('button, [role="button"], input[type="checkbox"], input[type="radio"]')) { if (!shown(b) || b.disabled) continue; const r = b.getBoundingClientRect(); if (r.right < 0 || r.bottom < 0 || r.left > vw || r.top > vh) continue; const lab = b.closest('label'), rr = lab ? lab.getBoundingClientRect() : r;
      if (Math.min(rr.width, rr.height) < 14) say('small target', whose(b), '"' + label(b) + '" is ' + Math.round(rr.width) + ' x ' + Math.round(rr.height) + ' px', r); if (out.length > 80) break; }
    return { faults: out, count: out.length, note: out.length ? 'each is where and what, with its place on the page' : 'nothing found by these rules: hidden under, out of reach, sideways scroll, cut off, words cut short, small target, page scrolls' };
  }

  const find = name => { const q = String(name || '').trim().toLowerCase(); if (!q) return null; const W = wins(); return W.find(w => (w.id || '').toLowerCase() === q) || W.find(w => nameOf(w).toLowerCase() === q) || W.find(w => nameOf(w).toLowerCase().includes(q)) || (() => { for (const [id, n] of PARTS) { const e = document.getElementById(id); if (shown(e) && (id === q || n.toLowerCase().includes(q))) return e; } return null; })(); };
  function text(name, max) { const e = name ? find(name) : null; if (name && !e) return { error: 'nothing shown is called "' + name + '": look (no arguments) lists the windows and the parts' };
    const lim = Math.max(200, Math.min(12000, +max || 4000)), T = (e || document.body).innerText.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    return { of: e ? (e.matches(WIN) ? 'the ' + nameOf(e) + ' window' : whose(e)) : 'the whole page', text: T.slice(0, lim), cut: T.length > lim ? `${T.length - lim} more characters (max: up to 12000)` : undefined }; }

  // THE REAL PIXELS. The browser gives a page its own tab's picture only after the person has said so in the browser's own box, and only from a
  // press of theirs (allow() is called from the tick in AI Access). The stream is kept for the visit; they end it there, or with the browser's bar.
  let stream = null, video = null, why = '';
  const allowed = () => !!(stream && stream.active);
  async function allow() {
    if (allowed()) return true; if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) { why = 'this browser gives a page no picture of its tab'; return false; }
    try { stream = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'browser' }, audio: false, preferCurrentTab: true, selfBrowserSurface: 'include', surfaceSwitching: 'exclude', monitorTypeSurfaces: 'exclude' }); }
    catch (e) { stream = null; why = /NotAllowed/.test(e && e.name) ? 'the person did not allow it' : String(e && e.message || e); fire(); return false; }
    video = document.createElement('video'); video.muted = true; video.playsInline = true; video.srcObject = stream; try { await video.play(); } catch (e) {}
    for (const t of stream.getTracks()) t.addEventListener('ended', () => { stream = null; video = null; fire(); });
    why = ''; fire(); return true;
  }
  function stop() { if (stream) for (const t of stream.getTracks()) t.stop(); stream = null; video = null; fire(); }
  const subs = new Set(), fire = () => { for (const f of subs) { try { f(allowed()); } catch (e) {} } };
  async function picture(o) {
    o = o || {}; if (!allowed()) return { error: 'no picture: the person has not let this page show its tab to an AI', how: 'they tick "The AI may see this tab" in AI Access (the brain on the top bar); the browser then asks them once. Until then: look gives the map, the faults and the words', why: why || undefined };
    const e = o.window ? find(o.window) : null; if (o.window && !e) return { error: 'nothing shown is called "' + o.window + '"' };
    const s = stream.getVideoTracks()[0].getSettings(); if (!video.videoWidth) await new Promise(r => setTimeout(r, 250)); const vwid = video.videoWidth || s.width, vhei = video.videoHeight || s.height; if (!vwid) return { error: 'the tab\'s picture has not come yet: try again' };
    if (s.displaySurface && s.displaySurface !== 'browser') return { error: 'what the person shared is not this tab (a ' + s.displaySurface + '): no picture is taken of it. They untick and tick again, choosing "This tab"' };
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));      // (the frame after what was last drawn)
    const kx = vwid / innerWidth, ky = vhei / innerHeight, r = e ? e.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight };
    const x = Math.max(0, r.left), y = Math.max(0, r.top), w = Math.min(innerWidth, r.left + r.width) - x, h = Math.min(innerHeight, r.top + r.height) - y; if (w < 2 || h < 2) return { error: 'that is not on the page now' };
    const max = Math.max(200, Math.min(2000, +o.max_px || 1400)), sc = Math.min(1, max / Math.max(w * kx, h * ky)), cv = document.createElement('canvas'); cv.width = Math.round(w * kx * sc); cv.height = Math.round(h * ky * sc);
    cv.getContext('2d').drawImage(video, x * kx, y * ky, w * kx, h * ky, 0, 0, cv.width, cv.height);
    const url = cv.toDataURL('image/jpeg', 0.85);
    const cov = e && e.matches(WIN) ? (map().windows.find(x => x.id === e.id) || {}) : {};
    return { picture: { covered_by: cov.covered_by, covered_pct: cov.covered_pct, of: e ? (e.matches(WIN) ? 'the ' + nameOf(e) + ' window' : whose(e)) : 'the whole page', w: cv.width, h: cv.height, page_px: { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) }, real: true }, image: { mime: 'image/jpeg', base64: url.slice(url.indexOf(',') + 1) } };
  }
  window.spin2look = { map, faults, text, picture, allow, stop, get allowed() { return allowed(); }, get why() { return why; }, on: f => { subs.add(f); return () => subs.delete(f); }, find };
})();
