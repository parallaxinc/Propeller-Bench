// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
//  AN ADD-ON READS AND WRITES THE RUNNING PROGRAM'S MEMORY (v255-pre2).
//  Chip, 17 Dec 2026, 13:00: "Can we make new types of add-ons which work through the P1 debugger to peek and poke
//  variables? So, instead of just talking to the simulator, they make debug requests to read and write variables. Can
//  we expand add-ons to be able to do these things, also?" - 13:03: "I think we should support variable names as well
//  as hard locations for flexibility." - 13:05: "Names are much safer, but for some kind of General debugging add-on
//  that somebody might want, it would be necessary to be able to look anywhere and poke anywhere." - 13:06: "Go".
//  IT IS ONE MORE PART OF AN ADD-ON (as the editor part is), not a second kind of thing:  memory: { }  in its text, or
//  memory: { anywhere: true }  for hard locations too. Its WINDOW asks -  Bench.read(list), Bench.write(list),
//  Bench.watch(list, fn, ms)  - and THE APP DOES IT, THE WAY THE VALUES MODE DOES (src/values.js): the real P1 through
//  its debugger's kernel while the program runs (src/p1debug.js: every byte asked for in one request, the line turned
//  once), a Virtual P1 or P2 through its simulator's thread. So one add-on serves all three, and the real P2 when its
//  debugger is there. THE ADD-ON NEVER HOLDS THE DEBUGGER.
//  WHAT CAN BE NAMED (an item of a list is text, or an object):
//    "speed"            a VAR or DAT name of the top file: all of it (an array: its elements, 256 at most)
//    "tbl[3]"           one element            "tbl+8"   8 BYTES on from where tbl begins (its own size; { size } says another)
//    "driver.spin:n"    a name of another file of the program (its first instance)
//    "$7F00", 32512     a hard location - only with memory: { anywhere: true } - a byte, or { addr, size: 1|2|4, count }
//    { name | addr, index, offset, size, count }     the same, spelled out
//  A name stays right when the program is compiled again; a hard location does not. NO ADDRESS IS FENCED OFF (his
//  word: "look anywhere and poke anywhere"): a write into the real P1 debugger's own area goes out, and is SAID
//  (the item's `debugger: true`, the app's status line) - the app reports, it does not block.
//  An item's answer: { name, addr, size, count, values: [..] }  (a long as Spin has it, signed; a word and a byte as they
//  are) - or { error: "why" }. The whole answer: { chip: "real p1" | "virtual p1" | "virtual p2" | null, running, items }
//  - { busy: true } when the debugger is in the middle of a step (ask again).
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const AddonMem = (() => {
  // (v255-pre4; RossH's debugger add-on reads whole stretches of memory) 256 items and 65,536 bytes a read - the P1's whole RAM twice over; before: 64 and 4,096
  const MAX_ITEMS = 256, MAX_BYTES = 65536, MAX_COUNT = 256;
  const realOn = () => !!(window.spin2p1dbg && window.spin2p1dbg.values && window.spin2p1dbg.values.active);
  const src = () => (realOn() ? window.spin2p1dbg.values : window.spin2vp2 && window.spin2vp2.values) || null;
  const hx = (a, n) => '$' + (a >>> 0).toString(16).toUpperCase().padStart(n || (a > 0xFFFF ? 5 : 4), '0');
  const num = t => { const x = String(t).trim().replace(/_/g, ''); let m; if ((m = /^(?:\$|0x)([0-9a-f]+)$/i.exec(x))) return parseInt(m[1], 16); if ((m = /^%([01]+)$/.exec(x))) return parseInt(m[1], 2); return /^\d+$/.test(x) ? Number(x) : NaN; };
  // one item of a list, as it was asked -> { name, file, index, offset, addr, size, count } or { error }
  function spec(it) {
    let o = it;
    if (typeof it === 'number') o = { addr: it };
    else if (typeof it === 'string') {
      const t = it.trim(), n = num(t); if (!Number.isNaN(n)) o = { addr: n };
      else { const m = /^(?:([^:\s]+\.spin2?):)?([A-Za-z_][A-Za-z0-9_]*)(?:\s*\[\s*([^\]]+?)\s*\]|\s*\+\s*(\S+))?$/i.exec(t); if (!m) return { error: `"${t}" is not a name, a name[index], a name+offset or a location ($7F00)` };
        o = { file: m[1], name: m[2] }; if (m[3] !== undefined) { o.index = num(m[3]); if (Number.isNaN(o.index)) return { error: `"${t}": the index must be a number` }; } if (m[4] !== undefined) { o.offset = num(m[4]); if (Number.isNaN(o.offset)) return { error: `"${t}": the offset must be a number` }; } } }
    if (!o || typeof o !== 'object') return { error: 'an item is a name, a location, or { name | addr, ... }' };
    const s = { asked: typeof it === 'string' ? it : undefined };
    if (o.name != null) { const m = /^(?:([^:\s]+\.spin2?):)?([A-Za-z_][A-Za-z0-9_]*)$/i.exec(String(o.name).trim()); if (!m) return { error: `"${o.name}" is not a variable's name` }; s.name = m[2]; s.file = o.file || m[1] || null; }
    else if (o.addr != null) { s.addr = typeof o.addr === 'number' ? o.addr : num(o.addr); if (!Number.isInteger(s.addr) || s.addr < 0) return { error: 'addr must be a location in hub memory (a number, or "$7F00")' }; }
    else return { error: 'an item needs a name or an addr' };
    for (const k of ['index', 'offset', 'count']) if (o[k] != null) { s[k] = typeof o[k] === 'number' ? o[k] : num(o[k]); if (!Number.isInteger(s[k]) || s[k] < 0) return { error: k + ' must be a whole number, 0 or more' }; }
    if (o.size != null) { s.size = { 1: 1, 2: 2, 4: 4, byte: 1, word: 2, long: 4 }[String(o.size).toLowerCase()]; if (!s.size) return { error: 'size is 1, 2 or 4 (or "byte", "word", "long")' }; }
    if (s.count === 0) return { error: 'count must be 1 or more' };
    return s;
  }
  // where a name is, from what the chip's own lookup says of it (as the Values mode reads it: src/values.js) -> { addr, size, count } or { error }
  const known = new Map(); let knownOf = null;
  function locate(V, snap, s, top) {
    const file = s.file || top, k = file + '|' + s.name.toLowerCase(); if (known.has(k)) return known.get(k);
    let r = null; try { r = V.lookup(snap, -1, s.name, undefined, file); } catch (e) { r = null; }
    if (!r) return { error: `${file || 'the program'} has no VAR or DAT name ${s.name} (a method's local has no place of its own to name: it lives only while its method runs)` };
    const all = [r.note].concat(r.detail || []).filter(Boolean).join(' | '), m = /hub(?: copy)?(?: at)? \$([0-9A-Fa-f_]+)/.exec(all);
    if (!m) return r.unreadable ? { wait: true } : { error: `${s.name} is not in hub memory (a cog's own register: not reached by name yet)` };
    const w = /\b(long|word|byte)\b/i.exec(all), h = /^\$([0-9A-Fa-f_]+)/.exec(String((r.detail || [])[0] || '')), size = w ? { long: 4, word: 2, byte: 1 }[w[1].toLowerCase()] : h ? Math.min(4, Math.max(1, h[1].replace(/_/g, '').length >> 1)) : 4;
    const t = String(r.title || ''), c1 = /\[0\.\.(\d+)\]/.exec(t), c2 = /(\d+) elements?/.exec(all), out = { addr: parseInt(m[1].replace(/_/g, ''), 16), size, count: c1 ? +c1[1] + 1 : c2 ? +c2[1] : 1 };
    known.set(k, out); return out;
  }
  // an item's place: { addr, size, count } (in bytes: count * size) or { error }
  function place(V, snap, s, anywhere, top, len) {
    let p;
    if (s.name) { const w = locate(V, snap, s, top); if (w.error || w.wait) return w; const size = s.size || w.size;
      p = s.offset != null ? { addr: w.addr + s.offset, size, count: s.count || 1 } : s.index != null ? { addr: w.addr + s.index * size, size, count: s.count || 1 } : { addr: w.addr, size, count: s.count || Math.min(MAX_COUNT, Math.max(1, Math.floor(w.count * w.size / size))) }; p.own = w; }
    else { if (!anywhere) return { error: `a hard location (${hx(s.addr)}) needs  memory: { anywhere: true }  in the add-on: without it an add-on reaches the program's variables by name only` }; p = { addr: s.addr + (s.offset || 0) + (s.index || 0) * (s.size || 1), size: s.size || 1, count: s.count || 1 }; }
    if (p.count * p.size > MAX_BYTES) return { error: `count is too many for one item (${MAX_BYTES} bytes at most)` };
    if (p.addr < 0 || p.addr + p.count * p.size > len) return { error: `${hx(p.addr)}${p.count * p.size > 1 ? '..' + hx(p.addr + p.count * p.size - 1) : ''} is outside this chip's memory that can be ${len === 0x8000 ? 'reached ($0000..$7FFF: the P1\'s RAM)' : 'reached (' + hx(0) + '..' + hx(len - 1) + ')'}` };
    return p;
  }
  const chipOf = V => (realOn() ? 'real p1' : 'virtual ' + (V.kind ? V.kind() : 'p2'));
  const sameBuild = V => { const L = V.last ? V.last() : null, id = (realOn() ? 'r' : 'v') + '|' + (L && (L.stamp || L.key) || '') + '|' + (L && L.map ? 'm' : ''); if (knownOf !== L || known.id !== id) { known.clear(); knownOf = L; known.id = id; } };
  const lenOf = (V, snap) => (realOn() || (snap && snap.chip === 'p1') || (V.kind && V.kind() === 'p1') ? 0x8000 : (snap && snap.hub && snap.hub.length) || 0x80000);
  const topOf = V => (V.top && V.top()) || (V.file && V.file()) || '';
  const idle = () => ({ chip: null, running: false, items: [], error: 'No program is running: start it on a Virtual chip (Run) or on the real P1 with its debugger (Debug), then ask again.' });

  // READ. list: the items; who: { anywhere }. One reading for all of them (on the real P1: one request).
  async function read(list, who) {
    const V = src(); if (!V) return idle();
    if (!Array.isArray(list)) list = [list]; if (list.length > MAX_ITEMS) return { error: `${list.length} items: ${MAX_ITEMS} at most in one read` };
    const S = list.map(spec), anywhere = !!(who && who.anywhere), top = topOf(V); sameBuild(V);
    const work = snap => {
      const hub = snap.hub, len = lenOf(V, snap); let bytes = 0;
      return { running: !!snap.running, items: S.map(s => { if (s.error) return { error: s.error };
        const p = place(V, snap, s, anywhere, top, len); if (p.error) return { error: p.error }; if (p.wait) return { wait: true };
        if ((bytes += p.count * p.size) > MAX_BYTES) return { error: `more than ${MAX_BYTES} bytes in one read: ask for less, or in two reads` };
        const values = []; let ok = true;
        for (let i = 0; i < p.count; i++) { let x = 0; for (let j = p.size - 1; j >= 0; j--) { const b = hub[p.addr + i * p.size + j]; if (typeof b !== 'number') { ok = false; break; } x = x * 256 + b; } if (!ok) break; values.push(p.size === 4 ? x | 0 : x); }
        return ok ? { name: s.name || undefined, addr: p.addr, size: p.size, count: p.count, values } : { wait: true }; }) };
    };
    let r = null; try { r = await (V.mem ? V.mem(work) : V.read(work)); } catch (e) { return { chip: chipOf(V), error: String(e && e.message || e) }; }
    if (!r) return idle(); if (r.skip) return { chip: chipOf(V), busy: true, items: [] };
    for (const it of r.items) if (it.wait) { delete it.wait; it.error = 'not read this time (the chip did not answer for it): ask again'; }
    return { chip: chipOf(V), running: r.running, items: r.items };
  }
  // WRITE. list: items with value (one number) or values (a list); who: { anywhere, name (for the status line) }.
  async function write(list, who) {
    const V = src(); if (!V || !V.write) return idle();
    if (!Array.isArray(list)) list = [list]; if (list.length > MAX_ITEMS) return { error: `${list.length} items: ${MAX_ITEMS} at most in one write` };
    const anywhere = !!(who && who.anywhere), top = topOf(V); sameBuild(V);
    const S = list.map(it => { const s = spec(it && typeof it === 'object' && !Array.isArray(it) ? it : null); if (s.error) return { error: typeof it === 'object' && it ? s.error : 'a write\'s item is { name | addr, value } (or values: [..])' };
      const vals = Array.isArray(it.values) ? it.values : it.value != null ? [it.value] : null; if (!vals || !vals.length) return { error: 'nothing to write: give value (a number) or values (a list)' };
      const nums = vals.map(v => typeof v === 'number' ? v : num(String(v).replace(/^-/, '')) * (/^-/.test(String(v)) ? -1 : 1)); if (nums.some(v => !Number.isFinite(v))) return { error: 'a value is not a number' };
      s.vals = nums.map(v => Math.trunc(v)); if (s.count == null) s.count = s.vals.length; else if (s.count !== s.vals.length) return { error: 'count and the number of values differ' }; return s; });
    // where each goes: names need the chip's lookup (one reading)
    const work = snap => { const len = lenOf(V, snap); return { items: S.map(s => s.error ? { error: s.error } : place(V, snap, s, anywhere, top, len)) }; };
    // (v255-pre3) A WRITE WHOSE PLACES ARE ALREADY KNOWN ASKS THE CHIP NOTHING FIRST: a name found once is kept for the
    // build, a hard location needs no finding - so a window that writes the same variables again and again sends
    // its writes and nothing else (on the real P1 every write had cost a reading of its own beside it).
    const allKnown = S.every(s => s.error || !s.name || known.has((s.file || top) + '|' + s.name.toLowerCase()));
    let w = null; try { w = allKnown ? work(null) : await (V.mem ? V.mem(work) : V.read(work)); } catch (e) { return { chip: chipOf(V), error: String(e && e.message || e) }; }
    if (!w) return idle(); if (w.skip) return { chip: chipOf(V), busy: true, items: [] };
    const area = realOn() && V.area ? V.area() : [], hit = [], jobs = [], out = [];
    w.items.forEach((p, k) => { const s = S[k];
      if (p.error || p.wait) { out.push({ error: p.error || 'not found this time (the chip did not answer): ask again' }); return; }
      if (s.name && p.own && s.offset == null && s.index == null && s.vals.length * p.size > p.own.count * p.own.size) { out.push({ error: `${s.vals.length} values do not fit in ${s.name} (${p.own.count} of ${p.own.size} byte${p.own.size > 1 ? 's' : ''}): to write past a variable, say where (name+offset, or a location)` }); return; }
      const end = p.addr + s.vals.length * p.size, dbg = area.some(([a, b]) => p.addr < b && end > a), o = { name: s.name || undefined, addr: p.addr, size: p.size, count: s.vals.length, written: true }; if (dbg) { o.debugger = true; hit.push(o); }
      s.vals.forEach((v, i) => jobs.push(Promise.resolve().then(() => V.write(p.addr + i * p.size, p.size, v)).then(ok => { if (!ok) { o.written = false; o.error = 'not written: nothing is running'; } }, e => { o.written = false; o.error = 'not written: ' + (e && e.message || e); })));
      out.push(o); });
    await Promise.all(jobs);
    if (hit.length) { const t = `${(who && who.name) || 'An add-on'} wrote ${hit.map(o => hx(o.addr) + (o.count * o.size > 1 ? '..' + hx(o.addr + o.count * o.size - 1) : '')).join(', ')}: that is the debugger's own area on the real P1 - if the session stops answering, this is why.`;
      try { if (window.spin2build && window.spin2build.setStatus) window.spin2build.setStatus(t, 'err'); } catch (e) {} for (const o of hit) o.note = 'this is the debugger\'s own area on the real P1'; }
    return { chip: chipOf(V), items: out };
  }
  // what an add-on's text says it reaches, read without running it: null | 'names' | 'anywhere'
  const reach = text => (typeof VAddons !== 'undefined' && VAddons.memoryIn ? (VAddons.memoryIn(text) ? (VAddons.memoryAnywhere(text) ? 'anywhere' : 'names') : null) : null);
  return { read, write, reach, spec, MAX_ITEMS, MAX_BYTES };
})();
if (typeof window !== 'undefined') window.AddonMem = AddonMem;
