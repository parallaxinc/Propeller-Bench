// ─────────────────────────────────────────────────────────────────────────────
//  The divider at the left of a debugger's panel (v260-pre17; Chip, 23 Dec 2026, with a picture of the "Where" notes cut
//  off: "no ability to drag the divider left to see [more] and shrink the pin traces area"). Two places, one code: the
//  Virtual chips' side (.vp2-side, beside the pins and the traces) and the real P1's panel (#p1d-pane, beside the
//  Terminal's text). Drag it: that width, remembered for each place; a double-click gives the app's own width back.
//  What is at the left keeps LEFT px (the CSS max-width holds that when the page gets narrower). When the panel is not
//  there its divider is not either (style.css). The right edge is measured at each move, in the panel's own document, so
//  it works in a detached bottom panel too.
// ─────────────────────────────────────────────────────────────────────────────
(() => {
  if (typeof document === 'undefined') return;
  const LEFT = 160, MIN = 220;
  function sideGrip(side, key) {
    if (!side) return null;
    const store = 'spin2.sidew.' + key, grip = document.createElement('div');
    grip.className = 'side-grip'; grip.title = 'Drag to set this panel\'s width; double-click: its usual width'; grip.setAttribute('role', 'separator'); grip.setAttribute('aria-orientation', 'vertical');
    side.parentNode.insertBefore(grip, side);
    const set = (w, save) => {
      if (w) { side.style.width = Math.round(w) + 'px'; side.style.maxWidth = `calc(100% - ${LEFT}px)`; } else { side.style.width = ''; side.style.maxWidth = ''; }
      if (save) try { if (w) localStorage.setItem(store, String(Math.round(w))); else localStorage.removeItem(store); } catch {}
    };
    const clamp = w => Math.max(MIN, Math.min(side.parentNode.getBoundingClientRect().width - LEFT, w));
    try { const w = +localStorage.getItem(store); if (w > 0) set(Math.max(MIN, w), false); } catch {}
    let off = null;                                              // while it is dragged: the pointer's distance from the panel's left edge
    grip.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); off = side.getBoundingClientRect().left - e.clientX; try { grip.setPointerCapture(e.pointerId); } catch {} grip.classList.add('on'); });
    let moved = false;
    grip.addEventListener('pointermove', e => { if (off === null) return; moved = true; set(clamp(side.getBoundingClientRect().right - e.clientX - off), false); });
    const end = () => { if (off === null) return; off = null; grip.classList.remove('on'); if (moved) set(side.getBoundingClientRect().width, true); moved = false; };
    grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end); grip.addEventListener('lostpointercapture', end);
    grip.addEventListener('dblclick', () => set(0, true));
    return { grip, set: w => set(w ? clamp(w) : 0, true) };
  }
  // (lane 3, the comfort audit: I, IT IS THE SAME TOMORROW, and STYLE-GUIDE 8's divider) THE BOTTOM PANEL'S DIVIDER (#bp-resize; its drag is src/compile.js's). It had no
  // handle to show it can be dragged, its height was forgotten when the page was loaded again, and no double click gave the usual height back. Here: the height the person
  // dragged is kept ('spin2.bph') and put back at the start; a double click forgets it and gives the app's own height - what the app gives a debugger's view by itself
  // (240 px to 45% of the page, at most 380) while one is shown, else the style sheet's. The handle and the blue are in style.css (LANE 3).
  function bottomGrip() {
    const grip = document.getElementById('bp-resize'), panel = document.getElementById('buildpanel'); if (!grip || !panel) return null;
    const KEY = 'spin2.bph', fit = h => Math.max(90, Math.min(window.innerHeight - 150, h));
    grip.title = 'Drag to set the bottom panel\'s height; double-click: its usual height'; grip.setAttribute('role', 'separator'); grip.setAttribute('aria-orientation', 'horizontal');
    const again = () => { try { if (window.spin2vp2 && window.spin2vp2.draw) window.spin2vp2.draw(); } catch (e) {} window.dispatchEvent(new Event('resize')); };
    const shown = id => { const e = document.getElementById(id); return !!e && !e.hidden && e.offsetHeight > 0; };
    const usual = () => { const most = shown('vp2') ? 380 : shown('p1d-bar') ? 360 : 0; panel.style.height = most ? Math.max(240, Math.min(window.innerHeight * 0.45, most)) + 'px' : ''; };      // (380: src/compile.js gives the Virtual chip's view; 360: src/p1debug-ui.js the real P1's debugger)
    try { const h = +localStorage.getItem(KEY); if (h > 0) panel.style.height = fit(h) + 'px'; } catch {}
    let h0 = null;
    grip.addEventListener('pointerdown', e => { if (e.button) return; h0 = panel.offsetHeight; grip.classList.add('on'); });
    const end = () => { if (h0 === null) return; grip.classList.remove('on'); const h = panel.offsetHeight; if (h !== h0) try { localStorage.setItem(KEY, String(h)); } catch {} h0 = null; };
    window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
    grip.addEventListener('dblclick', () => { try { localStorage.removeItem(KEY); } catch {} usual(); again(); });
    return { grip, set: h => { if (h) { panel.style.height = fit(h) + 'px'; try { localStorage.setItem(KEY, String(fit(h))); } catch {} } else { try { localStorage.removeItem(KEY); } catch {} usual(); } again(); } };
  }
  // (lane 3, comfort J: THE KEYBOARD WORKS ALONE) THE BOTTOM PANEL'S TABS, as a row of tabs is walked everywhere: Left and Right go to the tab beside (round the ends), Home
  // and End to the first and the last; Enter or Space chooses the one that has the ring (it is a button). Tab still goes through them one by one.
  { const head = document.querySelector('.bp-head'); if (head) head.addEventListener('keydown', e => { const t = e.target; if (!t || !t.classList || !t.classList.contains('bp-tab') || e.ctrlKey || e.altKey || e.metaKey) return;
      const all = [...head.querySelectorAll('.bp-tab')].filter(b => !b.hidden && b.offsetWidth > 0 && !b.disabled), i = all.indexOf(t); if (i < 0) return;
      const n = e.key === 'ArrowRight' ? all[(i + 1) % all.length] : e.key === 'ArrowLeft' ? all[(i - 1 + all.length) % all.length] : e.key === 'Home' ? all[0] : e.key === 'End' ? all[all.length - 1] : null; if (n) { e.preventDefault(); n.focus(); } }); }
  // (v264-pre4, lane 1 in lane 3's file) the tabs are the control row's four buttons now - Pins, Terminal, Messages, Listing: they are walked the same way
  { const grp = document.querySelector('#ctl-row .ctl-panes'); if (grp) grp.addEventListener('keydown', e => { const t = e.target; if (!t || !t.classList || !t.classList.contains('pane-btn') || e.ctrlKey || e.altKey || e.metaKey) return;
      const all = [...grp.querySelectorAll('.pane-btn')].filter(b => !b.hidden && b.offsetWidth > 0 && !b.disabled), i = all.indexOf(t); if (i < 0) return;
      const n = e.key === 'ArrowRight' ? all[(i + 1) % all.length] : e.key === 'ArrowLeft' ? all[(i - 1 + all.length) % all.length] : e.key === 'Home' ? all[0] : e.key === 'End' ? all[all.length - 1] : null; if (n) { e.preventDefault(); n.focus(); } }); }
  // (lane 3, comfort D with G: the bottom panel's status gives way in a narrow panel - cut with dots) WHAT IS CUT IS WHOLE IN ITS HOVER: asked when the pointer comes, so
  // nothing is written while the status changes; a hover of the status's own is left alone, and ours goes when the words fit again.
  { const st = document.getElementById('bp-status'), tip = () => { const cut = st.scrollWidth > st.clientWidth + 1;
      if (cut && (!st.title || st.dataset.cutTip)) { const t = st.textContent.replace(/\s+/g, ' ').trim(); if (st.title !== t) st.title = t; st.dataset.cutTip = '1'; } else if (!cut && st.dataset.cutTip) { st.removeAttribute('title'); delete st.dataset.cutTip; } };
    if (st) { st.addEventListener('mouseenter', tip); st.addEventListener('mousemove', tip); } }      // (mousemove: the status may change under a pointer that rests on it)
  window.spin2sidegrip = { vp2: sideGrip(document.getElementById('col-right') || document.querySelector('.vp2-side'), 'vp2'),      // (v264-pre4: the right column of panes - the Terminal, the Listing under it - is what the divider sizes; it was .vp2-side)
    p1d: null /* (v264-pre8: the real P1's state is in the column beside the code - its divider is the column's, src/app.js) */, bottom: bottomGrip() };
})();
