// ─────────────────────────────────────────────────────────────────────────────
//  (v243) Every ResizeObserver the app makes is kept track of, with what it watches - for the pop-out (src/popout.js).
//  A window detached into a browser window of its own is the same element in another document, and a ResizeObserver of
//  THIS page watching an element over there is what brought the page down now and then when that browser window was
//  closed (the unit crashed about one run in three). So while an element is out, its observations are taken off here
//  and one observer made BY THE OTHER WINDOW watches the same elements and calls the same callbacks; back, they are
//  put on again. Loaded first: the observers are made by the scripts after it.
// ─────────────────────────────────────────────────────────────────────────────
(() => {
  if (typeof window === 'undefined' || !window.ResizeObserver) return;
  const RO = window.ResizeObserver, all = new Set();
  class TrackedRO extends RO {
    constructor(cb) { super(cb); this._cb = cb; this._t = new Map(); all.add(this); }
    observe(t, o) { this._t.set(t, o); if (!t._roOut) super.observe(t, o); }
    unobserve(t) { this._t.delete(t); super.unobserve(t); }
    disconnect() { this._t.clear(); super.disconnect(); }
  }
  window.ResizeObserver = TrackedRO;
  // el goes out to the window w: -> a function that brings its observations back
  window.__roHandOver = (el, w) => {
    const held = [];                                              // [observer, target, options]
    for (const o of all) for (const [t, opt] of o._t) if (t === el || el.contains(t)) { RO.prototype.unobserve.call(o, t); t._roOut = true; held.push([o, t, opt]); }
    let there = null;
    if (held.length && w && w.ResizeObserver) {
      there = new w.ResizeObserver(entries => { const by = new Map(); for (const e of entries) for (const [o, t] of held) if (t === e.target && o._t.has(t)) { if (!by.has(o)) by.set(o, []); by.get(o).push(e); }
        for (const [o, list] of by) { try { o._cb(list, o); } catch (err) { setTimeout(() => { throw err; }, 0); } } });
      for (const [, t] of held) { try { there.observe(t); } catch {} }
    }
    return () => { if (there) { try { there.disconnect(); } catch {} there = null; }
      for (const [o, t, opt] of held) { delete t._roOut; if (o._t.has(t)) { try { RO.prototype.observe.call(o, t, opt); } catch {} } } held.length = 0; };
  };
})();
