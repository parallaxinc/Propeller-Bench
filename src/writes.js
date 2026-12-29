// ──────────────────────────────────────────────────────────────────────────
//  (v263) THE WRITE-WATCH: STOP, OR LOG, WHEN A PLACE IS WRITTEN - AND SAY WHICH COG WROTE IT.
//
//  rogloh, the Parallax forum #731 (26 Dec 2026): "it would be good to have a way to stop/log on writes to a certain hub address, including knowing which
//  COG wrote it. Is that capability in the virtual P2?" Chip: "We'd need to implement anything new like this for both the P1 and P2 simulators." - "both
//  simulators will be able to stop on value-written-to-hub/cog/LUT(P2-only)? I think being able to specify a certain trigger value with an optional mask
//  would be good." - "That all sounds good. Proceed."
//
//  A WATCH: { id, chip: 'p1' | 'p2', space: 'hub' | 'reg' | 'lut', addr, len, unit, cog, cogs, value, mask, every, stop, name, file, line, ch }
//    hub  - addr and len in BYTES of main memory; unit 1 / 2 / 4: the size of one element, at which a written value is compared; cogs: a mask of the cogs
//           whose writes count ($FF: any).
//    reg  - a cog's own register: cog (whose), addr 0..$1FF, len in longs.        lut - the same in the P2's LUT (the P1 has none).
//    value, mask - null: any value / all bits. It counts when (written & mask) == (value & mask).        every - each Nth write that counts.
//    stop - true: the chip stops after the instruction that wrote (the P1: at the write's clock); false: it is listed and the run goes on.
//    name, file, line, ch - what it was set on, for the lists, the underline in the source and for finding its address again in the next run.
//
//  THE SIMULATORS DO THE WATCHING (src/p2sim.js wwSet, src/p1sim.js onHub / onRam; their workers hold the rule): this file is the page's list, the chooser, the
//  two rows of every value's menu (src/values.js showMenu) and the debugger panel's two lists - ONE IMPLEMENTATION FOR BOTH CHIPS. A real board cannot tell a
//  write as it happens: there the rows are dimmed and their hover says so.
//
//  window.spin2writes: list(), find(d), toggle(d, stop), update(id, patch), remove(id), forWorker(chip), names(file), on(fn), chooser(w, x, y), rows(d),
//  panel(debug, opt), said(e).
// ──────────────────────────────────────────────────────────────────────────
(() => {
  const KEY = 'spin2.writes';
  let list = [], seq = 0; const subs = new Set();
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const hexN = (v, n) => '$' + (v >>> 0).toString(16).toUpperCase().padStart(n, '0');
  const same = (w, d) => w.chip === d.chip && w.space === d.space && w.addr === d.addr && (d.space === 'hub' || w.cog === d.cog);
  try { const j = JSON.parse(localStorage.getItem(KEY) || '[]'); if (Array.isArray(j)) list = j.filter(w => w && /^(hub|reg|lut)$/.test(w.space) && Number.isInteger(w.addr)).map(w => ({ ...w, id: ++seq })); } catch (e) {}
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(list.map(({ id, ...w }) => w))); } catch (e) {} };
  const tell = () => { keep(); for (const f of subs) { try { f(); } catch (e) {} } };
  const chipNow = () => (window.spin2vchip ? window.spin2vchip() : 'p2');
  // what a menu hands over: { space, addr, len, unit, cog, name, file, line, ch } -> a whole watch's description (the chip: the Virtual side's now)
  const norm = d => ({ chip: d.chip || chipNow(), space: d.space, addr: d.addr >>> 0, len: Math.max(1, d.len | 0), unit: d.space === 'hub' ? (d.unit === 1 || d.unit === 2 ? d.unit : 4) : 4, cog: d.space === 'hub' ? null : d.cog | 0,
    name: String(d.name || ''), file: d.file || null, line: Number.isInteger(d.line) ? d.line : null, ch: Number.isInteger(d.ch) ? d.ch : null });
  const find = d => { const n = norm(d); return list.find(w => same(w, n)) || null; };
  function toggle(d, stop) {
    const n = norm(d), w = list.find(x => same(x, n));
    if (w && w.stop === !!stop) list = list.filter(x => x !== w);
    else if (w) w.stop = !!stop;
    else list.push({ id: ++seq, ...n, cogs: 0xFF, value: null, mask: null, every: 1, stop: !!stop });
    tell(); return list.find(x => same(x, n)) || null;
  }
  const update = (id, patch) => { const w = list.find(x => x.id === id); if (!w) return null; Object.assign(w, patch); tell(); return w; };
  const remove = id => { const n = list.length; list = list.filter(x => x.id !== id); if (list.length !== n) tell(); };
  const forWorker = chip => list.filter(w => w.chip === chip && !(chip === 'p1' && w.space === 'lut')).map(w => ({ id: w.id, space: w.space, addr: w.addr, len: w.len, unit: w.unit, cog: w.cog === null ? 0 : w.cog, cogs: w.cogs & 0xFF,
    value: w.value === null ? null : w.value >>> 0, mask: w.mask === null ? null : w.mask >>> 0, every: Math.max(1, w.every | 0), stop: !!w.stop }));
  // the names watched in a file, for the source's underline: lower case name -> 'stop' | 'log'
  const names = (file, chip) => { const m = new Map(); for (const w of list) if (w.file === file && w.name && w.line !== null && (!chip || w.chip === chip)) { const k = w.name.replace(/\[.*$/, '').toLowerCase(); if (!m.has(k) || w.stop) m.set(k, w.stop ? 'stop' : 'log'); } return m; };

  // a number as it is typed anywhere in the app: 255  $FF  0xFF  %1010  0b1010  -5  with or without underscores; '' -> null; bad -> undefined
  const num = t => { t = String(t).trim().replace(/_/g, ''); if (!t) return null; let m;
    if ((m = /^(?:\$|0x)([0-9a-f]+)$/i.exec(t))) return parseInt(m[1], 16) >>> 0;
    if ((m = /^(?:%|0b)([01]+)$/i.exec(t))) return parseInt(m[1], 2) >>> 0;
    if (/^-?\d+$/.test(t)) return Number(t) >>> 0;
    return undefined; };
  const place = w => w.space === 'hub' ? 'hub ' + hexN(w.addr, 5) : (w.space === 'lut' ? 'LUT ' : 'register ') + hexN(w.addr, 3) + ' of cog ' + w.cog;
  const title = w => w.name || place(w);

  // ── THE CHOOSER: the breakpoint chooser's form (.bp-cogs), its words a write's ──
  let chEl = null, chOff = null;
  function closeChooser() { if (!chEl) return; chEl.remove(); chEl = null; if (chOff) chOff(); chOff = null; }
  function chooser(w0, x, y) {
    closeChooser(); let w = list.find(z => z.id === w0.id); if (!w) return null;
    const el = document.createElement('div'); el.className = 'bp-cogs ww-rule'; el.dataset.id = w.id; const INK = (window.Spin2Editor && Spin2Editor.COG_INK) || [];
    const draw = () => { w = list.find(z => z.id === w.id); if (!w) { closeChooser(); return; }
      const hub = w.space === 'hub', all = (w.cogs & 0xFF) === 0xFF, hx = w.unit * 2 || 8;
      el.innerHTML = `<div class="bp-row" data-row="cogs"><b>${esc(title(w))}: a write by</b>` + (hub
        ? '<span>' + [0, 1, 2, 3, 4, 5, 6, 7].map(c => `<i role="button" tabindex="0" data-cog="${c}" class="${!all && (w.cogs >> c & 1) ? 'on' : ''}" style="--cog:${INK[c] || '#888'}" title="${all ? 'Cog ' + c + ': press, and only this cog\'s writes count' : (w.cogs >> c & 1) ? 'Cog ' + c + '\'s writes count: press to leave it out' : 'Cog ' + c + ': press, and its writes count too'}">${c}</i>`).join('') + `</span><button type="button" data-all class="${all ? 'on' : ''}" title="Whichever cog writes it">Any cog</button>`
        : `<span class="ww-own" title="${w.space === 'lut' ? 'A LUT long is its cog\'s own; a cog that shares the LUT with it writes it too, and is named' : 'A register is its cog\'s own'}">cog ${w.cog}${w.space === 'lut' ? ' or its LUT partner' : ''}</span>`) +
        `<button type="button" data-off title="Take the watch off">Remove</button></div>` +
        `<div class="bp-row"><label title="Only a write of this value counts: 255, $FF, 0xFF, %1111_1111. Empty: any value. It is compared at the size of what is watched (${w.unit === 1 ? 'a byte' : w.unit === 2 ? 'a word' : 'a long'}).">only when written <input type="text" data-val spellcheck="false" autocomplete="off" placeholder="any value" value="${w.value === null ? '' : hexN(w.value, hx)}"></label>` +
        `<label title="Only these bits are compared: it counts when (written AND mask) = (value AND mask). Empty: all bits.">under mask <input type="text" data-mask spellcheck="false" autocomplete="off" placeholder="all bits" value="${w.mask === null ? '' : hexN(w.mask, hx)}"></label>` +
        `<label title="Of the writes that count, every Nth: 1 = each one">every <input type="number" data-every min="1" max="999999999" step="1" value="${w.every}"> write</label></div>` +
        `<div class="bp-row ww-mode"><label title="The chip stops after the instruction that wrote, and the debugger says which cog wrote"><input type="radio" name="ww-mode" data-stop="1"${w.stop ? ' checked' : ''}> stops the chip</label><label title="The write is listed under Watched writes with the cog that wrote, and the run goes on"><input type="radio" name="ww-mode" data-stop="0"${w.stop ? '' : ' checked'}> is logged, the run goes on</label></div><div class="bp-note" data-note hidden></div>`; };
    draw();
    const note = (t, bad) => { const n = el.querySelector('[data-note]'); n.hidden = !t; n.textContent = t || ''; n.classList.toggle('bad', !!bad); };
    const take = () => { const v = el.querySelector('[data-val]'), m = el.querySelector('[data-mask]'), ev = el.querySelector('[data-every]'), a = num(v.value), b = num(m.value);
      v.classList.toggle('bad', a === undefined); m.classList.toggle('bad', b === undefined);
      if (a === undefined || b === undefined) { note('A number: 255, $FF, 0xFF or %1111_1111 - or nothing.', true); return false; }
      note(''); update(w.id, { value: a, mask: b, every: Math.max(1, Math.min(999999999, parseInt(ev.value, 10) || 1)) }); return true; };
    el.addEventListener('mousedown', e => { if (!e.target.closest('input')) e.preventDefault(); });
    el.addEventListener('click', e => { const t = e.target, c = t.closest('[data-cog]');
      if (c) { const bit = 1 << +c.dataset.cog, all = (w.cogs & 0xFF) === 0xFF; let m = all ? bit : (w.cogs ^ bit) & 0xFF; if (!m) m = 0xFF; take(); update(w.id, { cogs: m }); draw(); return; }
      if (t.closest('[data-all]')) { take(); update(w.id, { cogs: 0xFF }); draw(); return; }
      if (t.closest('[data-off]')) { remove(w.id); closeChooser(); return; }
      const r = t.closest('[data-stop]'); if (r) { take(); update(w.id, { stop: r.dataset.stop === '1' }); } });
    el.addEventListener('change', e => { if (e.target.matches('[data-val], [data-mask], [data-every]')) take(); });
    el.addEventListener('keydown', e => { e.stopPropagation();
      if (e.key === 'Enter' && e.target.matches('input[type=text], input[type=number]')) { e.preventDefault(); if (take()) closeChooser(); }
      else if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('i[data-cog]')) { e.preventDefault(); e.target.click(); }
      else if (e.key === 'Escape') { e.preventDefault(); closeChooser(); } });
    el.addEventListener('contextmenu', e => { if (!e.target.closest('input')) e.preventDefault(); });
    document.body.appendChild(el);
    const fit = () => { el.style.left = Math.max(4, Math.min(innerWidth - el.offsetWidth - 6, x)) + 'px'; el.style.top = Math.max(4, Math.min(innerHeight - el.offsetHeight - 6, y)) + 'px'; }; fit();
    const away = e => { if (e.target.closest && (e.target.closest('.field-menu') || e.target.closest('.name-menu'))) return; if (e.type === 'keydown' ? e.key === 'Escape' : !el.contains(e.target)) { if (e.type !== 'keydown') take(); closeChooser(); } };
    setTimeout(() => { if (chEl === el) { document.addEventListener('mousedown', away, true); document.addEventListener('keydown', away, true); addEventListener('resize', closeChooser); } }, 0);
    chEl = el; chOff = () => { document.removeEventListener('mousedown', away, true); document.removeEventListener('keydown', away, true); removeEventListener('resize', closeChooser); };
    try { el.querySelector('[data-val]').focus({ preventScroll: true }); } catch (e) {}
    return el;
  }

  // ── A VALUE'S MENU: its three rows (src/values.js showMenu puts them under "Copy its address") ──
  // d: what the menu is on - { space, addr, len, unit, cog, name, file, line, ch } - or null: a thing that is no place (a pin, a flag). virtual: the menu is on
  // a Virtual run's value. -> [{ k, label, on, can, title, act(x, y) }]
  const WHY_REAL = 'A real board cannot tell a write as it happens: this works on the Virtual P1 and the Virtual P2';
  const WHY_NONE = 'This is not a place in memory that a write can be watched at';
  function rows(d, virtual) {
    const ok = !!d && virtual, w = d ? find(d) : null, why = !d ? WHY_NONE : !virtual ? WHY_REAL : '';
    return [
      { k: 'ww-stop', label: 'Stop when written', on: !!(w && w.stop), can: ok, title: why || 'The chip stops after the instruction that writes it, and says which cog wrote. Press again to take it off.', act: () => { toggle(d, true); } },
      { k: 'ww-log', label: 'Log when written', on: !!(w && !w.stop), can: ok, title: why || 'Each write is listed in the debugger panel with the cog that wrote, and the run goes on. Press again to take it off.', act: () => { toggle(d, false); } },
      { k: 'ww-rule', label: 'Which writes\u2026', on: false, can: ok, title: why || 'Which cogs\' writes count, a value and a mask to wait for, every Nth write - and whether it stops or logs', act: (x, y) => { const z = find(d) || toggle(d, true); if (z) chooser(z, x, y); } } ];
  }

  // ── THE DEBUGGER PANEL'S TWO LISTS (both chips: the workers' reports have the same form - debug.ww = { seen, hub }) ──
  //   Watched writes        the last 12 writes that counted, of every cog: its mark, name, place, the value written, what it was, who wrote and where, when
  //   Hub recently written  the shown cog's own last writes to main memory, by address (a Spin cog's pushes above its stack's top are left out: opt.top)
  // opt: { names: address -> name (hub), top: the shown cog's stack top or null, files: several files in the program }
  // THE ROWS ARE "Recently changed"'s OWN (table.dbg-recent: a name cell, the value - class changed when new - and gray notes): they are a record, not values
  // of the panel - no click flips them, no field opens on them, and they are no links (a row with td.v or data-memgo is taken for a value by the panel's own
  // handlers, src/debugview.js - as lane 3's checks showed).
  const agoText = n => n ? n + ' ago' : 'this step';
  const said = e => { const w = list.find(x => x.id === e.id); return (w && w.name) || (e.space === 'hub' ? hexN(e.addr, 5) : (e.space === 'lut' ? 'LUT ' : 'register ') + hexN(e.addr, 3) + (e.own !== null && e.own !== e.cog ? ' of cog ' + e.own : '')); };
  function panel(d, opt) {      // -> [the watched writes' html, the hub list's html] ('' = none): the first goes under the line the cog stands at, the second at the panel's end
    const ww = d && d.ww; if (!ww) return ['', '']; opt = opt || {}; let h = '', h2 = '';
    const hx = (v, e) => { const w = e && list.find(x => x.id === e.id), n = w && w.space === 'hub' ? w.unit * 2 : 8; return hexN(v, n); };
    if (ww.seen && ww.seen.length) {
      h += '<h4>Watched writes</h4><table class="dbg-recent ww-seen"><tbody>';
      for (const e of ww.seen) { const w = list.find(x => x.id === e.id), stop = w ? w.stop : e.stop, nm = said(e), at = w && w.name ? ' ' + (e.space === 'hub' ? hexN(e.addr, 5) : hexN(e.addr, 3)) : '';
        const where = 'cog ' + e.cog + (e.loc ? ' \u00b7 ' + (opt.files ? e.loc.file + ' ' : '') + 'line ' + e.loc.line : '');
        h += `<tr class="${e.ago ? 'old' : 'now'}" title="${esc(nm)}: cog ${e.cog} wrote ${hx(e.now, e)} (it was ${hx(e.was, e)})${e.loc ? ' at ' + esc(e.loc.file) + ' line ' + e.loc.line : ''} - write ${e.n} that counted${e.ago ? ', ' + e.ago + ' stop' + (e.ago > 1 ? 's' : '') + ' ago' : ', since the last stop'}">` +
          `<td class="n"><span class="ww-dot ${stop ? 'stop' : 'log'}"></span>${esc(nm)}<span class="h">${at}</span></td><td class="${e.ago ? '' : 'changed'}">${hx(e.now, e)}</td><td class="h">was ${hx(e.was, e)}</td><td class="h">${esc(where)}</td><td class="h">${agoText(e.ago)}</td></tr>`; }
      h += '</tbody></table>';
    }
    const hub = (ww.hub || []).filter(e => opt.top === null || opt.top === undefined || e.addr < opt.top || e.addr >= opt.top + 0x400).slice(0, 12);
    if (hub.length) {
      h2 += '<h4>Hub recently written</h4><table class="dbg-recent ww-hub"><tbody>';
      for (const e of hub) { const nm = opt.names && opt.names(e.addr);
        h2 += `<tr class="${e.ago ? 'old' : 'now'}" title="The long at hub ${hexN(e.addr, 5)}${nm ? ' (' + esc(nm) + ')' : ''}: this cog's last write there left ${hexN(e.now, 8)}; it was ${hexN(e.was, 8)}${e.ago ? ' (' + e.ago + ' stop' + (e.ago > 1 ? 's' : '') + ' ago)' : ' (since the last stop)'}">` +
          `<td class="n">${nm ? esc(nm) : hexN(e.addr, 5)}<span class="h">${nm ? ' ' + hexN(e.addr, 5) : ''}</span></td><td class="${e.ago ? '' : 'changed'}">${hexN(e.now, 8)}</td><td class="h">was ${hexN(e.was, 8)}</td><td class="h">${agoText(e.ago)}</td></tr>`; }
      h2 += '</tbody></table>';
    }
    return [h, h2];
  }

  window.spin2writes = { list: () => list.slice(), find, toggle, update, remove, forWorker, names, on: f => { subs.add(f); return () => subs.delete(f); }, chooser, closeChooser, rows, panel, said, title, place, num };
})();
