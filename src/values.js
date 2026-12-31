// ──────────────────────────────────────────────────────────────────────────
//  (v227) THE VALUES MODE (Chip, 29 Nov 2026: "Imagine that every hoverable variable/register on the screen was
//  automatically shown at all times ... a really cool feature that could help find some bugs right away.")
//
//  The Values button on the run's bar, by Restart / Run / Clock (Ctrl+Shift+U; Chip, 16:13: "hiding this function in the
//  View drop-down is way too obscure. It needs to be a button down by the others that are related to debugging").
//  The editor spreads its lines - nothing else of the code changes (src/editor.js: setValuesMode, _drawValues) - and this
//  file reads the chip a few times a second - ONE snapshot of the Virtual P2 / P1 for all the names on screen, each read
//  out of it by the hover's own lookup (src().lookup) - and gives the editor:
//    - each variable's / register's value, to go in a white rounded box just over its name, with which way it went
//      since the reading before: dir 1 (up: green), -1 (down: red), 0 (no change: gray);
//    - every special register (OUTA, DIRA, INA, CNT, PAR, CTRA ... / a P2's PTRA, PA, IJMP1 ...) as 32-bit hex, and a
//      pin register as the one of the cog that runs the line;
//    - while the chip is STOPPED, for a PASM line of a cog that runs that code: the line dimmed when its IF_
//      condition is false by the cog's C and Z now, and C / Z lamps over its WC / WZ / WCZ (THE FLAGS ON THE CODE);
//    - a mark with dot: true for a local or VAR name that cannot be read now (no cog is in its method): the editor draws a gray box with a dash.
//  (The first two looks, of the morning: small bright values with an amber flash and 32-cell bit strips; then the code
//  at 2x and 40% with the numbers behind it. Both are in the history, not here.)
//  The Virtual chips only, for now: a real P1 (VAR / DAT live, a stopped cog's locals, a watched cog's registers) is next.
// ──────────────────────────────────────────────────────────────────────────
function setupValues({ ed, $, vp2 }) {
  const NAME = /^(?:local|var|dat)(?:Decl|Ref)_|^(?:register|label|labelRef|localLabel)$/;      // (localLabel: a P2's .name, a P1's :name - Chip, 17:05: "it's not handling local labels")
  const PINREG = /^(?:OUT|DIR|IN)[AB]$/i;
  const btn = $('values-btn'), btn2 = $('p1d-values');   // (btn2, v227-pre26: the same button on the real P1 debugger's bar)
  // WHO IS ASKED (v227-pre26): the real P1's debugger while a session is on (src/p1debug-ui.js: vals), else the Virtual chip
  // (src/vp2.js: values). Both give read(fn) - fn(snap) run on a snapshot - and lookup, last, file, kind, sel.
  const src = () => (window.spin2p1dbg && window.spin2p1dbg.values && window.spin2p1dbg.values.active && window.spin2p1dbg.front ? window.spin2p1dbg.values : vp2.values);
  let on = false, timer = 0, busy = false, seq = 0;
  let memo = new Map(), lastClock = null;                // file:line:s:word -> { text, dir, t }; the chip's clock at the reading before

  // "40", "-3", "80,000,000", "$0000_00FF", "%1010" -> a number (null: not one)
  // (v232-pre1) a bit field written after a name: "[a..b]" / "[a]" (the P1's registers) or ".[a..b]" / ".[a]" (Spin2) - numbers, CON names, sums of
  // them (this file's constants; a variable as a bound gives none). -> { a, b, n } or null. fieldBits: its bits of v, a the top one.
  let fcon = null, fconV = null, fconC = null;
  const fieldCons = p1 => { const C = p1 ? (typeof Spin1Const !== 'undefined' ? Spin1Const : null) : (typeof Spin2Const !== 'undefined' ? Spin2Const : null); if (!C) return new Map();
    if (!fcon || fconV !== ed.buf.version || fconC !== C || ed.buf.version === undefined) { fconV = ed.buf.version; fconC = C; try { fcon = C.evaluateLines(ed.buf.lines, ed.lexer); } catch (e) { fcon = new Map(); } } return fcon; };
  function fieldAfter(text, e, p1) { const m = (p1 ? /^\s*\[\s*([^\[\]]+?)\s*\]/ : /^\.\[\s*([^\[\]]+?)\s*\]/).exec(String(text || '').slice(e)); if (!m) return null; const parts = m[1].split('..'); if (parts.length > 2) return null;
    const C = p1 ? (typeof Spin1Const !== 'undefined' ? Spin1Const : null) : (typeof Spin2Const !== 'undefined' ? Spin2Const : null);
    const bound = t => { t = t.trim(); if (/^\d+$/.test(t)) return +t; if (!C) return null; try { const r = C.evaluate(t, n => fieldCons(p1).get(n) || null); return r && !r.f && Number.isFinite(r.v) ? r.v | 0 : null; } catch (err) { return null; } };
    const a = bound(parts[0]), b = parts.length === 2 ? bound(parts[1]) : a; return a === null || b === null || a < 0 || b < 0 || a > 31 || b > 31 ? null : { a, b, n: Math.abs(a - b) + 1 }; }
  const fieldBits = (v, f) => { let r = 0; const d = f.a <= f.b ? 1 : -1; for (let i = f.a, k = 0; k < f.n; k++, i += d) r = r * 2 + (v >>> i & 1); return r >>> 0; };
  // (v260-pre31) every reading has a number; shown(): what a write put there is on the screen - a reading begun after it has been shown (2 s at the most; at once with Values off)
  let readNo = 0; const waits = new Set();
  const shown = () => (!on ? Promise.resolve() : new Promise(res => { const w = { no: readNo, done: () => { waits.delete(w); clearTimeout(t); res(); } }, t = setTimeout(() => w.done(), 2000); waits.add(w); again(); }));
  const runOf = () => { try { const b = src().last(); return b ? b.lineMap || b.map || b : null; } catch (e) { return null; } };      // (the map of the build that runs: another object at each new build)
  let plainName = false;      // (true while the name menu reads: see markAt)
  function num(text) {
    const t = String(text || '').trim().split(/\s+/)[0].replace(/[_,]/g, '');
    if (/^-?\d+$/.test(t)) return Number(t) >>> 0;
    if (/^\$[0-9A-Fa-f]+$/.test(t)) return parseInt(t.slice(1), 16) >>> 0;
    if (/^%[01]+$/.test(t)) return parseInt(t.slice(1), 2) >>> 0;
    return null;
  }
  // IF_ conditions by C and Z: true / false, or null for one not known
  function cond(word, c, z) {
    let w = word.toLowerCase();
    if (w === '_ret_') return true;
    if (!w.startsWith('if_')) return null;
    w = w.slice(3);
    let neg = false;
    if (w.startsWith('not_')) { neg = true; w = w.slice(4); }
    const term = t => ({ c: !!c, nc: !c, z: !!z, nz: !z, e: !!z, ne: !z, b: !!c, ae: !c, lt: !!c, ge: !c, a: !c && !z, gt: !c && !z, be: !!(c || z), le: !!(c || z), always: true, never: false,
      same: c === z, diff: c !== z }[t]);
    let r;
    const two = /^([01x])([01x])$/.exec(w), m = /^(n?[cz])_(and|or|eq|ne)_(n?[cz])$/.exec(w);
    if (two) r = (two[1] === 'x' || +two[1] === c) && (two[2] === 'x' || +two[2] === z);
    else if (m) { const a = term(m[1]), b = term(m[3]); r = m[2] === 'and' ? a && b : m[2] === 'or' ? a || b : m[2] === 'eq' ? a === b : a !== b; }
    else r = term(w);
    return r === undefined ? null : neg ? !r : r;
  }
  // the PASM cogs that run line i's code now: [{ id, c, z }] (the chosen cog first)
  function owners(snap, file, i) {
    const out = [], same = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase(), e = ed.lex[i];
    snap.cogs.forEach((g, id) => {
      if (!g || !g.on) return;
      if (snap.chip === 'p1') { if (g.spin || !g.lines || !same(g.file, file)) return; if (!g._ls) g._ls = new Set(Object.values(g.lines)); if (g._ls.has(i + 1)) out.push({ id, c: g.c, z: g.z }); return; }
      const L = g.loc; if (!L || L.kind !== 'pasm' || !same(L.file, file)) return;
      const o = ed.lex[L.line - 1]; if (!o || !e || o.block !== e.block) return;
      if ((e.block === 'pub' || e.block === 'pri') ? o.methodIndex === e.methodIndex : o.blockIndex === e.blockIndex) out.push({ id: g.id === undefined ? id : g.id, c: g.c & 1, z: g.z & 1 });
    });
    const sel = src().sel();
    out.sort((a, b) => (b.id === sel) - (a.id === sel));
    return out;
  }

  // ── A DAT LINE OF DATA (Chip, 16:51: "In DAT sections where there are BYTE/WORD/LONG/RES and other data-emitting
  // directives, the values need to be printed above the data elements, not the symbol (in some cases, there won't be a
  // symbol)") ──
  // the line's elements: { label: { s, e } | null, dir, items: [{ s, e, size, count, off, str, res, file, open }] } or null
  function dataLine(text) {
    let t = '', q = false, depth = 0;                    // comments blanked, columns kept
    for (let i = 0; i < text.length; i++) { const c = text[i];
      if (q) { t += c; if (c === '"') q = false; continue; }
      if (depth) { if (c === '{') depth++; else if (c === '}') depth--; t += ' '; continue; }
      if (c === '"') { q = true; t += c; continue; }
      if (c === '{') { depth = 1; t += ' '; continue; }
      if (c === "'") { t += ' '.repeat(text.length - i); break; }
      t += c; }
    const D = '(BYTE|WORD|LONG|BYTEFIT|WORDFIT|RES|FILE)';
    let m = new RegExp('^(\\s*(?:DAT\\s+)?)([A-Za-z_.:][\\w.]*)(\\s+)' + D + '\\b', 'i').exec(t), label = null;
    if (m && !new RegExp('^' + D + '$', 'i').test(m[2]) && !/^DAT$/i.test(m[2])) label = { s: m[1].length, e: m[1].length + m[2].length };
    else { m = new RegExp('^(\\s*(?:DAT\\s+)?)()()' + D + '\\b', 'i').exec(t); if (!m) return null; }
    const dir = m[4].toUpperCase(), SZ = { BYTE: 1, WORD: 2, LONG: 4, BYTEFIT: 1, WORDFIT: 2 };
    const start = m[0].length, items = [];
    if (dir === 'RES' || dir === 'FILE') {
      const rest = t.slice(start), lead = rest.length - rest.trimStart().length, body = rest.trim();
      if (dir === 'RES') { const s0 = body ? start + lead : start - 3, e0 = body ? s0 + body.length : start; items.push({ s: s0, e: e0, size: 4, count: /^\d+$/.test(body) ? Math.max(1, +body) : 1, off: 0, res: true, sym: !!body && !/^\d+$/.test(body) /* a count that is a name: one register is shown, and what follows it cannot be placed */ }); }
      else if (body) items.push({ s: start + lead, e: start + lead + body.length, size: 1, count: 4, off: 0, file: true });
      return { label, dir, items };
    }
    let i = start, off = 0;
    while (i < t.length) {
      while (i < t.length && /[\s,]/.test(t[i])) i++;
      if (i >= t.length) break;
      const s0 = i; let inQ = false, par = 0;
      while (i < t.length && (inQ || par > 0 || t[i] !== ',')) { if (t[i] === '"') inQ = !inQ; else if (!inQ && t[i] === '(') par++; else if (!inQ && t[i] === ')') par--; i++; }
      let body = t.slice(s0, i).trimEnd(); if (!body) continue;
      const e0 = s0 + body.length; let sz = SZ[dir];
      const ov = /^(BYTE|WORD|LONG)\s+/i.exec(body); if (ov) { sz = SZ[ov[1].toUpperCase()]; body = body.slice(ov[0].length); }
      if (/^FVARS?\b/i.test(body)) break;
      let count = 1, open = false;
      const rep = /\[\s*([^\]]*)\]\s*$/.exec(body);
      if (rep) { if (/^\d+$/.test(rep[1].trim())) count = Math.max(1, +rep[1]); else open = true; body = body.slice(0, rep.index).trim(); }   // (a count that is not a plain number: this element is shown, the ones after it are not - where they are is not known here)
      const str = /^"([^"]*)"$/.exec(body);
      if (str && str[1].length !== 1) { items.push({ s: s0, e: e0, size: sz, count: str[1].length, off, str: true }); off += sz * str[1].length; }
      else { items.push({ s: s0, e: e0, size: sz, count, off, open }); off += sz * count; }
      if (open) break;
    }
    return { label, dir, items };
  }
  // where a DAT line's data is: bytes(off, n) -> [b0, b1 ...] as the chip holds them NOW - in the registers of the cog
  // that loaded and runs that code if there is one (the chosen cog first), else in hub RAM; null: nowhere known
  // THE COG'S COPY IS SHOWN ONLY FOR A LINE IN THE DAT BLOCK THE COG'S CODE IS IN. A cog is loaded with 496 longs, so the
  // data of the DAT blocks after its code is in its registers too - a dead copy, shifted by any RES before it - while
  // the Spin program works on the hub one: there, hub is what is shown.
  const sameBlock = (a, b) => { const x = ed.lex[a], y = ed.lex[b]; return !!(x && y && x.block === 'dat' && y.block === 'dat' && x.blockIndex === y.blockIndex); };
  function dataPlace(snap, file, line0, res, want) {   // (want, v227-pre29: only this cog's - each cog that runs the line has its own registers)
    const B = src().last(); if (!B) return null;
    const lower = x => String(x || '').toLowerCase(), baseName = x => lower(x).split(/[\\/]/).pop(), sel = src().sel();
    // the place as bytes(off, n) and where(off) = { cog, reg, hub } (the hover's words); a = the cog's byte address of the
    // line's start (cog g), h = its hub address (-1: none - RES)
    const made = (g, id, a, h) => ({ cog: g ? id : -1,
      where: off => ({ cog: g ? id : -1, reg: g ? (a + off) >> 2 : -1, b: g ? (a + off) & 3 : 0, hub: h < 0 ? -1 : h + off }),
      hubBytes: (off, n) => { if (h < 0) return null; const out = []; for (let k = 0; k < n; k++) { if (h + off + k >= snap.hub.length) return null; out.push(snap.hub[h + off + k]); } return out; },
      bytes: (off, n) => { const out = []; for (let k = 0; k < n; k++) {
        if (g) { const x = a + off + k; if ((x >> 2) >= 0x200) return null; out.push((g.regs[x >> 2] >>> (8 * (x & 3))) & 255); } else { if (h < 0 || h + off + k >= snap.hub.length) return null; out.push(snap.hub[h + off + k]); } } return out; } });
    if (snap.chip === 'p1') {
      const map = B.map; if (!map || !map.dat) return null;
      const fi = map.files.findIndex(f => baseName(f) === baseName(file)); if (fi < 0) return null;
      const e = map.dat.find(x => x[2] === fi && x[3] === line0 + 1); if (!e) return null;
      const own = [];
      snap.cogs.forEach((g, id) => { if (!g || !g.on || g.spin || !g.lines || baseName(g.file) !== baseName(file)) return; if (!g._ls) g._ls = new Set(Object.values(g.lines)); if (g._ls.has(line0 + 1) && sameBlock(Math.min(...g._ls) - 1, line0)) own.push(id); });
      if (want !== undefined) { for (let q = own.length - 1; q >= 0; q--) if (own[q] !== want) own.splice(q, 1); }
      own.sort((a, b) => (b === sel) - (a === sel));
      const g = own.length ? snap.cogs[own[0]] : null;
      if (!g && res) return null;                                      // (RES is registers only: nothing in hub)
      // (v268-pre13; found by the check of Show in Memory) A P1 WORD OR LONG LINE IS ALIGNED, AND THE MAP GIVES ITS PLACE BEFORE THE FILL: "lg long
      // $89ABCDEF" after three bytes and a word was shown two bytes early (lg = $CDEF0000, hub $0022 for $0024). The line's place is rounded up to
      // its own size - an instruction's and a RES's to a long - as the compiler does it (objects begin on a long, so the hub address tells).
      const d0 = dataLine(ed.buf.lines[line0] || ''), al = res || !d0 || !d0.items[0] || d0.items[0].file ? 4 : d0.items[0].size || 1, pad = (al - (res ? e[1] : e[0]) % al) % al;
      return made(g, own[0], e[1] + pad, res ? -1 : e[0] + pad);
    }
    const m = B.lineMap; if (!m || !m.sites) return null;
    const fi = m.files.findIndex(f => lower(f) === lower(file)); if (fi < 0) return null;
    const siteOf = l0 => { let a = -1; for (let k = 0; k < m.sites.length; k += 3) if (m.sites[k + 1] === fi && m.sites[k + 2] === l0 + 1) { const x = m.base + m.sites[k]; if (a < 0 || x < a) a = x; } return a; };
    // a cog that runs this DAT block and loaded the long at hub address h: [cog, its byte address of h] (regSrc: where each register was loaded from)
    const cogAt = h => { for (const c of snap.cogs.slice().sort((x, y) => (y.id === sel) - (x.id === sel))) { if (!c.on || (want !== undefined && c.id !== want) || !c.regSrc || !c.loc || c.loc.kind !== 'pasm' || lower(c.loc.file) !== lower(file) || !sameBlock(c.loc.line - 1, line0)) continue;
      for (let b = 0; b < 4; b++) { const r = h - b > 0 ? Array.prototype.indexOf.call(c.regSrc, h - b) : -1; if (r >= 0 && r < 0x1F0) return [c, r * 4 + b]; } } return null; };
    if (res) {
      // A P2'S RES HAS NO PLACE IN THE IMAGE: its registers follow the last thing above it that has one. Up from the
      // line: RES lines add their counts; the first line with a place gives the cog's address of its end (its length is
      // the way to the next place in the image); an ORG gives the address outright.
      let skip = 0;
      for (let j = line0 - 1; j >= 0 && sameBlock(j, line0); j--) {
        const t = ed.buf.lines[j] || '', d = dataLine(t);
        if (d && d.dir === 'RES') { if (!d.items[0] || d.items[0].sym) return null; skip += d.items[0].count; continue; }
        const og = /^\s*(?:DAT\s+)?(?:[A-Za-z_.:][\w.]*\s+)?ORG\b\s*([^'{]*)/i.exec(t);
        const h = siteOf(j);
        if (og && h < 0) { const v = og[1].trim(), n0 = !v ? 0 : /^\$[0-9a-f_]+$/i.test(v) ? parseInt(v.slice(1).replace(/_/g, ''), 16) : /^\d+$/.test(v) ? +v : NaN; if (isNaN(n0)) return null;
          const c = snap.cogs.slice().sort((x, y) => (y.id === sel) - (x.id === sel)).find(c => c.on && c.loc && c.loc.kind === 'pasm' && lower(c.loc.file) === lower(file) && sameBlock(c.loc.line - 1, line0)); return c ? made(c, c.id, (n0 + skip) * 4, -1) : null; }
        if (h < 0) continue;
        let nextH = Infinity; for (let k = 0; k < m.sites.length; k += 3) { const x = m.base + m.sites[k]; if (x > h && x < nextH) nextH = x; }
        let len = nextH - h; if (!(len > 0 && len < 0x800)) { len = d ? d.items.reduce((a, it) => Math.max(a, it.off + it.size * it.count), 0) : 4; }
        const at = cogAt(h); if (!at) return null;
        return made(at[0], at[0].id, ((at[1] + len + 3) >> 2) * 4 + skip * 4, -1);
      }
      return null;
    }
    const base = siteOf(line0); if (base < 0) return null;
    const at = cogAt(base);
    return at ? made(at[0], at[0].id, at[1], base) : made(null, -1, 0, base);
  }
  // an element's text: a long signed, a word / byte unsigned; several = the first of them; a string as it is in memory
  function dataText(place, it) {
    const n = it.file ? 4 : Math.min(it.count, it.res ? 64 : it.str ? 24 : 8), b = place.bytes(it.off, n * it.size); if (!b) return null;      // (RES: all of its registers - Chip: "it needs to show all the registers (16 of them)")
    const one = k => { let v = 0; for (let j = it.size - 1; j >= 0; j--) v = (v * 256) + b[k * it.size + j]; return it.size === 4 ? v | 0 : v; };
    if (it.file) return b.map(x => '$' + x.toString(16).toUpperCase().padStart(2, '0')).join(' ') + ' …';
    if (it.str) { let t = ''; for (let k = 0; k < n; k++) { const v = one(k); t += v >= 32 && v < 127 ? String.fromCharCode(v) : '·'; } return '"' + t + (it.count > n ? '…' : '') + '"'; }
    const vals = []; for (let k = 0; k < n; k++) vals.push(one(k));
    return vals.join(', ') + (it.count > n ? ', …' : '');
  }

  // a value's text as numbers to compare: "40" -> [40], "-3" -> [-3], "$0000_00FF" -> [255], "1, 2, 3" -> [1, 2, 3]; null: not numbers
  function nums(text) {
    const out = [];
    for (const part of String(text || '').split(/,\s+/)) {
      const t = part.trim().split(/\s+/)[0].replace(/[_,]/g, '');
      if (/^-?\d+(?:\.\d+)?(?:e[-+]?\d+)?$/i.test(t)) out.push(Number(t));
      else if (/^\$[0-9A-Fa-f]+$/.test(t)) out.push(parseInt(t.slice(1), 16));
      else if (/^%[01]+$/.test(t)) out.push(parseInt(t.slice(1), 2));
      else return null;
    }
    return out.length ? out : null;
  }
  // which way a value went: 1 up, -1 down (the first number that differs decides; a change that is not of numbers counts as up)
  function way(was, now) {
    const a = nums(was), b = nums(now);
    if (a && b) for (let i = 0; i < Math.max(a.length, b.length); i++) { const x = a[i] === undefined ? -Infinity : a[i], y = b[i] === undefined ? -Infinity : b[i]; if (x !== y) return y > x ? 1 : -1; }
    return 1;
  }
  // the stretches local labels live in, and the labels of instructions (which have no value)
  function scopes() {
    const code = new Set(), scopeOf = new Int32Array(ed.lex.length); let scope = 0;
    const keyOf = (i, word) => (/^[.:]/.test(word) ? scopeOf[i] + '/' : '') + word.toLowerCase();
    for (let i = 0; i < ed.lex.length; i++) { const tk = ed.lex[i].tokens || [];
      if ((tk.length && /^(?:label|datDecl_)/.test(tk[0].k) && !/^[.:]/.test(ed.buf.lines[i].slice(tk[0].s, tk[0].e))) || (i && ed.lex[i].blockIndex !== ed.lex[i - 1].blockIndex)) scope++;
      scopeOf[i] = scope;
      if (tk.length > 1 && /^(?:label|localLabel|datDecl_)/.test(tk[0].k) && tk.some(t => t.k === 'pasmInstr')) code.add(keyOf(i, ed.buf.lines[i].slice(tk[0].s, tk[0].e))); }
    return { code, scopeOf, keyOf };
  }
  // the line a local label is defined on, seen from line i (-1: none in its stretch)
  function localDef(scopeOf, i, word) {
    const is = j => { const tk = ed.lex[j].tokens || []; return tk.length && /^(?:localLabel|label|datDecl_)/.test(tk[0].k) && ed.buf.lines[j].slice(tk[0].s, tk[0].e).toLowerCase() === word.toLowerCase(); };
    if (!/^[.:]/.test(word)) { for (let j = 0; j < ed.lex.length; j++) if (ed.lex[j].block === 'dat' && is(j)) return j; return -1; }      // (an ordinary DAT name: anywhere in the file's DAT)
    for (let j = i; j >= 0 && scopeOf[j] === scopeOf[i]; j--) if (is(j)) return j;
    for (let j = i + 1; j < ed.lex.length && scopeOf[j] === scopeOf[i]; j++) if (is(j)) return j;
    return -1;
  }
  // THE HOVER FOR A LOCAL LABEL (.name / :name), which the chips' own hovers do not know (Chip, 17:24: "it really lacks
  // the pop-up data for the local labels, compared to normal labels"): { title, detail, note } like theirs, or null.
  // Called by vp2.js's lookupIn when its own lookup has nothing for a word that begins with . or :
  function local(snap, line0, word, file) {
    if (!snap || !snap.cogs || !ed.lex[line0]) return null;
    const { scopeOf } = scopes(), def = localDef(scopeOf, line0, word); if (def < 0) return null;
    const dd = dataLine(ed.buf.lines[def] || ''), it = dd && dd.items[0]; if (!it) return null;                  // (an instruction's label: nothing)
    const res = dd.dir === 'RES', pl = dataPlace(snap, file, def, res), kind = dd.dir === 'RES' ? 'RES' : ['', 'byte', 'word', '', 'long'][it.size];
    const now = snap.running ? 'live' : 'stopped', hx = (v, size) => '$' + (size === 4 ? v >>> 0 : v).toString(16).toUpperCase().padStart(size * 2, '0');
    if (!pl) return { title: word, detail: ['DAT ' + kind + ' · line ' + (def + 1), res ? 'RES: registers of the cog that runs this code' : ''].filter(Boolean), note: res ? 'No cog is running this code right now.' : now };
    const n = Math.min(it.file ? 4 : it.count, res ? 64 : 8), w = pl.where(it.off);
    const read = b => { if (!b) return null; const out = []; for (let k = 0; k < n; k++) { let v = 0; for (let j = it.size - 1; j >= 0; j--) v = v * 256 + b[k * it.size + j]; out.push(it.size === 4 ? v | 0 : v); } return out; };
    const vals = read(pl.bytes(it.off, n * it.size)); if (!vals) return null;
    const hub = pl.cog >= 0 ? read(pl.hubBytes(it.off, n * it.size)) : null;
    const many = n > 1, show = a => a.join(', ') + (it.count > n ? ', …' : ''), r3 = r => '$' + r.toString(16).toUpperCase().padStart(3, '0'), h4 = a => '$' + a.toString(16).toUpperCase().padStart(a > 0xFFFF ? 5 : 4, '0');
    const detail = [vals.map(v => hx(v, it.size)).join(' '), 'DAT ' + kind + (it.count > 1 ? ' × ' + it.count : '') + (/^[.:]/.test(word) ? ' · local label, line ' : ' · line ') + (def + 1)];
    if (pl.cog >= 0) detail.push('cog ' + pl.cog + ' register' + (many ? 's ' + r3(w.reg) + '..' + r3(w.reg + Math.ceil(n * it.size / 4) - 1) : ' ' + r3(w.reg)));
    if (w.hub >= 0) detail.push((pl.cog >= 0 ? 'hub copy at ' : 'hub ') + h4(w.hub) + (hub ? ': ' + show(hub) + (many ? '' : ' (' + hx(hub[0], it.size) + ')') : ''));
    else if (res) detail.push('RES: no hub copy');
    return { title: (many ? word + '[0..' + (it.count - 1) + ']' : word) + ' = ' + show(vals), detail, note: pl.cog >= 0 ? 'cog ' + pl.cog + ' · ' + now : now };
  }
  // ── DECIMAL OR HEX? (Chip, 29 Nov 2026, 23:07, of "stk" in "cognew(turn, @stk)" reading "-1, -393217, 0,...": "Do you
  // have any ideas for deciding whether to use decimal or hex for each case?" - these, and his "yes, please") ──
  // ONE BASE FOR A NAME wherever it stands (not line by line), by the first of these that says:
  //   1. the person: a click on a box flips it between decimal and hex, and that stays for the name (userBase);
  //   2. how the source writes it: a DAT name whose value is written with $ is hex, with % binary (hex if it is over
  //      16 bits); a plain number says nothing ("long 0" is only where it starts);
  //   3. what it is: a special register is 32-bit hex; a name used as an address - inside long[ ] / word[ ] / byte[ ], or
  //      the pointer of a RDLONG / WRLONG ... - is hex at an address's width; a name compared with or given a "c" is shown
  //      as a character while it holds a printable one;
  //   4. what the code does with it, all its uses in the file counted: more bit work (& | ^ << >> ... AND OR XOR TEST SHL
  //      ROR MUXC ...) than arithmetic (+ - * / == < ADD SUB CMP ...) = hex, the other way = decimal;
  //   5. only if none of those says: what the value looks like - a large negative ($FFF9FFFF is not meant as -393217), a
  //      single bit or a solid run of bits from bit 16 up is hex; once so, it stays so while the mode is on (no flipping
  //      as a counter grows).
  // (His pin rule stands over 2..5: everything on a line that works on INA / OUTA / DIRA is 32-bit hex.)
  // ALSO: a name after @ shows its ADDRESS, not what it holds; an array says how long it is: "[144] $FFFFFFFF, ...".
  const userBase = new Map();                            // file|name key -> 'dec' | 'hex'
  // (v228-pre5) KEPT BETWEEN VISITS (item (5) of the list after v227): the flips, and the cogs whose chips are off. A flip is
  // now the FILE'S (ukey: the shown file's name before the name's key - it was the name's alone, so "k" flipped in one
  // file was flipped in every file); the newest 400 are kept. localStorage 'spin2.valBase' { key: 'dec' | 'hex' } and
  // 'spin2.valOffCogs' [n, ...].
  const ukey = k => { let f = ''; try { f = String(src().file() || ''); } catch (e) {} return f.toLowerCase() + '|' + k; };
  const saveBase = () => { try { while (userBase.size > 400) userBase.delete(userBase.keys().next().value); localStorage.setItem('spin2.valBase', JSON.stringify(Object.fromEntries(userBase))); } catch (e) {} };
  try { const o = JSON.parse(localStorage.getItem('spin2.valBase') || '{}'); for (const k of Object.keys(o || {})) if (o[k] === 'dec' || o[k] === 'hex') userBase.set(k, o[k]); } catch (e) {}
  let latched = new Set(), bases = null;                 // rule 5's names; the file's analysis (dropped when the text changes)
  const BIT = /^(?:and|andn|or|xor|test|testn|testb|testbn|shl|shr|rol|ror|rcl|rcr|sar|sal|rev|not|mux\w+|bit\w+|zerox|signx|ones|encod|decod|bmask|setnib|getnib|setbyte|getbyte|setword|getword|movs|movd|movi)$/;
  const ARI = /^(?:add|adds|addx|addsx|sub|subs|subx|subsx|subr|cmp|cmps|cmpx|cmpsx|cmpsub|cmpr|cmpm|neg|negc|negnc|negz|negnz|abs|min|max|mins|maxs|fge|fle|fges|fles|sumc|sumnc|sumz|sumnz|djnz|djz|ijnz|ijz|tjnz|tjz|incmod|decmod|mul|muls|qmul|qdiv|qfrac|qsqrt|scas|sca)$/;
  const PTR = /^(?:rdlong|wrlong|rdword|wrword|rdbyte|wrbyte|rdfast|wrfast|fblock|setq2?)$/;
  const SPIN_BIT = /^(?:&=|\|=|\^=|<<=|>>=|<-=|->=|><=|~>=|&|\|(?![<|])|\^|<<|>>|<-|->|><|~>)/, SPIN_ARI = /^(?:\+=|-=|\*=|\/\/=|\/=|\+\+|--|\+|-|\*\*?|\/\/?|==|<>|=<|=>|<|>|#>|<#)/;
  const SPIN_BIT_B = /(?:&=|\|=|\^=|<<=|>>=|&|\||\^|<<|>>|<-|->|><|~>|!|\|<|>\|)\s*$/, SPIN_ARI_B = /(?:\+=|-=|\*=|\/=|\+|-|\*|\/|==|<>|=<|=>|<|>|#>|<#)\s*$/;
  // a name's key: a local by its method, a local label by its stretch, anything else by its name
  const nameKey = (sc, i, kind, word) => (/^local(?:Decl|Ref)_/.test(kind) ? 'm' + ed.lex[i].methodIndex + '/' : /^[.:]/.test(word) ? 's' + sc.scopeOf[i] + '/' : '') + word.toLowerCase();
  // every name of the file: { decl, ptr, chr, hex, dec } -> base 'hex' | 'dec' | 'bin' | 'chr' | 'ptr' | null (rule 5 decides)
  function analyse(sc) {
    const v = new Map(), of = k => { let x = v.get(k); if (!x) v.set(k, x = { decl: null, ptr: false, chr: false, hex: 0, dec: 0 }); return x; };
    for (let i = 0; i < ed.lex.length; i++) {
      const toks = ed.lex[i].tokens || [], text = ed.buf.lines[i] || ''; if (!toks.length) continue;
      const it0 = toks.find(t => t.k === 'pasmInstr'), mn = it0 ? text.slice(it0.s, it0.e).toLowerCase() : '';
      if (ed.lex[i].block === 'dat' && !it0) { const d = dataLine(text); if (d && d.label && d.items[0] && !d.items[0].res) { const src = text.slice(d.items[0].s, d.items[0].e), x = of(nameKey(sc, i, 'label', text.slice(d.label.s, d.label.e)));
        x.decl = /\$/.test(src) ? 'hex' : /^\s*(?:byte|word|long)?\s*%/i.test(src) ? 'bin' : null; } continue; }      // (a plain number says nothing: "long 0" is only where it starts)
      for (const t of toks) {
        if (!NAME.test(t.k) || t.k === 'register') continue;
        const word = text.slice(t.s, t.e), x = of(nameKey(sc, i, t.k, word));
        if (it0) { if (t === toks[0] || t.s < it0.s) continue;                          // (the line's own label)
          if (PTR.test(mn)) { if (/,\s*#*\s*$/.test(text.slice(it0.e, t.s))) x.ptr = true; continue; }
          const w = /^\s*#*\s*$/.test(text.slice(it0.e, t.s)) ? 2 : 1;                 // (the instruction's destination counts double: it is what is worked ON)
          if (BIT.test(mn)) x.hex += w; else if (ARI.test(mn)) x.dec += w; continue; }
        const before = text.slice(0, t.s), after = text.slice(t.e).replace(/^\s*\[[^\]]*\]/, '').trimStart();
        if (/\b(?:long|word|byte)\s*\[\s*$/i.test(before)) { x.ptr = true; continue; }
        if (/^(?:==|<>|:=)\s*"[^"]"/.test(after) || /"[^"]"\s*(?:==|<>)\s*$/.test(before)) { x.chr = true; continue; }
        // (what is done TO the name - i++, n += 2, flags |= 1, repeat i from - counts three; being one side of an operator, one)
        if (/^(?:&=|\|=|\^=|<<=|>>=|<-=|->=|><=|~>=)/.test(after)) x.hex += 3; else if (/^(?:\+=|-=|\*=|\/\/=|\/=|\+\+|--)/.test(after) || /(?:\+\+|--)\s*$/.test(before) || /\brepeat\s+$/i.test(before)) x.dec += 3;
        else if (SPIN_BIT.test(after) || SPIN_BIT_B.test(before)) x.hex++; else if (SPIN_ARI.test(after) || SPIN_ARI_B.test(before)) x.dec++;
      }
    }
    const out = new Map(); for (const [k, x] of v) out.set(k, x.decl || (x.ptr ? 'ptr' : x.chr ? 'chr' : x.hex > x.dec ? 'hex' : x.dec > x.hex ? 'dec' : null));
    return out;
  }
  // ──────────────────────────────────────────────────────────────────────────
  // (v228-pre7) HOW A NAME IS SHOWN, SAID IN THE SOURCE (Chip, 30 Nov 20:30 - 21:00: "individual variable declarations could be
  // followed by {hex} or {dec} or {chr} right in the source file" ... "they could appear anywhere (i.e. declaration or
  // usage) because when you see the {hex} or whatever, you look at the name just before. If there is an override, switch to
  // that until another override." - and to my set and rules: "Yes, you have the complete solution there.")
  //   {dec} {udec}  decimal as ever: a byte and a word unsigned, a long signed        {sdec} {shex} {sbin}  signed AT THE NAME'S OWN SIZE
  //   {hex} {uhex}  hex at the name's size          {bin} {ubin}  binary at the name's FULL size ('binf' in inBase; the rules'
  //   own binary - a DAT value written with % - stays as short as the value, "as it is written")          {chr}  a character
  //   {str N}  N characters          {zstr}  characters up to a zero          {lstr}  the first byte is the length
  // A tag is an inline comment that holds nothing else, so no compiler sees it. IT IS THE NAME'S JUST BEFORE IT - past an
  // index (buf[i] {hex} is buf's); in "long a, b, c {hex}" it is c's. On a DAT line of data it is the line's label's (the
  // elements are that label's values); with no label, the element's before it.
  //   AT THE DECLARATION (VAR, a DAT label's line, a method's parameter / result / local): the name's for the whole file (a
  //     local: for its method).
  //   AT A USE: IT APPLIES TO THAT OCCURRENCE ONLY (v228-pre9; Chip, 21:48: "I think a declaration should set the standard, then
  //     overrides are one-off." pre7 and pre8 held a use's tag from there down to the next one, as he had first put it).
  //     Every other occurrence is shown by the declaration's tag - or the rules.
  // THE STRING TAGS, BYTES OR POINTER, BY WHAT THE NAME IS: on byte data (byte msg[16], a DAT byte line) the bytes ARE the
  // string; on a long, a word, a local, a parameter the value is a POINTER and the string is read where it points
  // (snap.hub - on the real P1 that asks the chip for it, 16 bytes a go). At most STR_MAX characters; what does not print: ·
  // A TAG WINS over the rules and over a stored flip. A click on a tagged box goes round: as tagged -> hex -> decimal -> as
  // tagged, and is not kept (sessFlip) - the source has the lasting word; the app never writes a tag.
  const TAG = /^\{\s*(dec|udec|sdec|hex|uhex|shex|bin|ubin|sbin|chr|zstr|lstr|str\s+(\d+))\s*\}$/i, STR_MAX = 48;
  const tagOf = text => { const m = TAG.exec(text); if (!m) return null; const w = m[1].toLowerCase(); return m[2] !== undefined ? { base: 'str', n: Math.max(1, Math.min(STR_MAX, +m[2])) } : { base: { udec: 'dec', uhex: 'hex', ubin: 'bin' }[w] || w }; };
  let tags = null; const sessFlip = new Map();
  function tagScan(sc) {
    const decl = new Map(), use = new Map();
    for (let i = 0; i < ed.lex.length; i++) {
      const toks = ed.lex[i].tokens || [], text = ed.buf.lines[i] || ''; if (text.indexOf('{') < 0) continue;
      const data = ed.lex[i].block === 'dat' && !toks.some(t => t.k === 'pasmInstr') ? dataLine(text) : null;
      for (const c of toks) {
        if (c.k !== 'comment') continue; const T = tagOf(text.slice(c.s, c.e)); if (!T) continue;
        if (data) { const it = data.label ? null : [...data.items].reverse().find(x => x.e <= c.s); const key = data.label ? nameKey(sc, i, 'label', text.slice(data.label.s, data.label.e)) : it ? 'l' + i + ':' + it.s : null; if (key) decl.set(key, T); continue; }
        let end = text.slice(0, c.s).replace(/\s+$/, '').length;
        if (text[end - 1] === ']') { let d = 0, j = end - 1; for (; j >= 0; j--) { if (text[j] === ']') d++; else if (text[j] === '[' && --d === 0) break; } if (j < 0) continue; end = text.slice(0, j).replace(/\s+$/, '').length; }
        let t = toks.find(x => x.e === end && NAME.test(x.k)), cw = null;
        if (!t && typeof DebugView !== 'undefined' && DebugView.chainOf) { const mt = toks.find(x => x.e === end && x.k === 'structMember'), co = mt && DebugView.chainOf(text, mt.s, mt.e), bt = co && toks.find(x => x.s === co.start && NAME.test(x.k)); if (bt) { t = { ...bt, s: mt.s, k: bt.k.replace('Decl_', 'Ref_') }; cw = text.slice(co.start, mt.e).replace(/\s+/g, '') + (c.s > mt.e ? text.slice(mt.e, c.s).replace(/\s+/g, '') : ''); } }      // (v228-pre10: after pt.x - the chain's)
        if (!t) continue;
        const key = nameKey(sc, i, t.k, cw || text.slice(t.s, t.e));
        if (/Decl_/.test(t.k)) decl.set(key, T); else use.set(key + '@' + i + ':' + t.s, T);
      }
    }
    return { decl, use };
  }
  // the tag in force for the name `key` where it stands at line i, column s -> { base, n } | null
  function tagFor(key, i, s) {
    if (!tags) return null;
    return tags.use.get(key + '@' + i + ':' + s) || tags.decl.get(key) || null;
  }
  // a tagged name's base now: the tag's, or what a click has put over it for this visit
  const tagBase = (key, T) => { const f = sessFlip.get(ukey(key)); return f || T.base; };
  // a string out of bytes: b(k) -> byte k or undefined (beyond what can be read)
  function strText(T, b) {
    let n = STR_MAX, from = 0, more = false, t = '';
    if (T.base === 'str') n = T.n; else if (T.base === 'lstr') { const l = b(0); if (l === undefined) return null; from = 1; n = Math.min(l, STR_MAX); more = l > STR_MAX; }
    for (let k = 0; k < n; k++) { const v = b(from + k); if (v === undefined) { if (!k) return null; more = true; break; } if (T.base === 'zstr' && v === 0) { more = false; break; } t += v >= 32 && v < 127 ? String.fromCharCode(v) : '·'; if (T.base === 'zstr' && k === n - 1) more = true; }
    return '"' + t + (more ? '…' : '') + '"';
  }
  // (lane 2, v262; lane 8, turn 19: "EVERYWHERE ALIKE, A LONG STRING'S BOX"; the guides: "a string over 16 characters is cut and the hover gives the whole") THE BOX
  // of a string shows its first sixteen characters and the dots; the whole (strText's, up to 48) is the mark's raw, which the box's hover gives. On every chip:
  // the Virtual P2's box was so cut by chance (the string was made from the sixteen numbers its hover lists - and its hover had the cut string too), the P1's
  // box had the string whole, as wide as the line.
  const STR_BOX = 16, strBox = st => { const m = /^"([\s\S]*)"$/.exec(String(st)); if (!m) return st; const t = m[1].replace(/\u2026$/, ''); return t.length > STR_BOX ? '"' + t.slice(0, STR_BOX) + '\u2026"' : st; };
  const hubByte = (snap, a) => { const h = snap.hub, len = h ? (h.length || 0x10000) : 0; if (!h || a < 0 || a >= len) return undefined; const v = h[a]; return typeof v === 'number' ? v : undefined; };
  // rule 5
  const looksHex = n => { const sv = n | 0, u = n >>> 0; if (Math.abs(sv) < 65536) return false; if (sv < 0) return true; if ((u & (u - 1)) === 0) return true; const x = (u | (u - 1)) >>> 0; return ((x + 1) & x) === 0; };
  // the base a name is shown in (reg: a special register; pin: on a pin register's line), and whether 8 digits wide
  function baseOf(key, raw, { reg, pin, declared } = {}) {
    const u = userBase.get(ukey(key)); if (u) return u;
    if (reg || pin) return 'hex';
    const b = declared || (bases && bases.get(key)); if (b) return b;
    if (latched.has(key)) return 'hex';
    const n = nums(String(raw).replace(/,\s*…\s*$/, '')); if (n && n.some(x => Number.isInteger(x) && looksHex(x))) { latched.add(key); return 'hex'; }
    return 'dec';
  }
  // a value's text in a base (size: its bytes; a list keeps its commas and its "..."; what is not numbers is left as it is)
  function inBase(raw, base, size, wide) {
    const more = /,\s*…\s*$/.test(raw), n = nums(more ? raw.replace(/,\s*…\s*$/, '') : raw); if (!n || n.some(x => !Number.isInteger(x))) return raw;
    const mask = size === 1 ? 0xFF : size === 2 ? 0xFFFF : 0xFFFFFFFF;
    const one = x => { const u = (x & mask) >>> 0;
      if (base === 'hex') return '$' + u.toString(16).toUpperCase().padStart(wide ? 8 : size * 2, '0');
      if (base === 'ptr') return '$' + u.toString(16).toUpperCase().padStart(u > 0xFFFF ? 5 : 4, '0');
      if (base === 'bin') return u < 65536 ? '%' + u.toString(2).padStart(u < 256 ? 8 : 16, '0') : '$' + u.toString(16).toUpperCase().padStart(8, '0');      // (by the rules - a DAT value written with %: as short as the value)
      if (base === 'binf') return '%' + (u.toString(2).padStart((wide ? 4 : size) * 8, '0').match(/.{8}/g) || []).join('_');      // (v228-pre7, a {bin} TAG: every bit of the name's size, a byte at a time)
      const sv = size === 1 ? (u << 24) >> 24 : size === 2 ? (u << 16) >> 16 : u | 0;
      if (base === 'sdec') return String(sv);
      // (v228-pre8; Chip, 21:44: "For completeness, we should add {shex} and {sbin}.") signed at the name's size: a minus and the size, as the unsigned ones are padded
      if (base === 'shex') return (sv < 0 ? '-' : '') + '$' + Math.abs(sv).toString(16).toUpperCase().padStart(size * 2, '0');
      if (base === 'sbin') return (sv < 0 ? '-' : '') + '%' + (Math.abs(sv).toString(2).padStart(size * 8, '0').match(/.{8}/g) || []).join('_');
      if (base === 'chr' && u >= 32 && u < 127) return '"' + String.fromCharCode(u) + '"';
      return String(size === 4 ? x | 0 : u); };
    return n.map(one).join(', ') + (more ? ', …' : '');
  }
  // the address the hover names for a variable ("hub $0668", "hub copy at $18C0"); null: none
  const addrOf = r => { const m = /hub(?: copy)?(?: at)? \$([0-9A-Fa-f_]+)/.exec((r.detail || []).filter(Boolean).join(' | ')); return m ? parseInt(m[1].replace(/_/g, ''), 16) : null; };

  const HOLD = 600;                                      // ms: while the chip runs, a change's colour stays at least this long

  // WHEN THE LINES SPREAD (Chip, 29 Nov 23:49: with Values on, every file chosen was spread like the one being debugged).
  // Values on is a wish; the editor spreads only while there is something to show: a run to read AND the file shown is one
  // of that run's files (its build's list). Any other file, or no run, keeps its ordinary lines; the button stays lit.
  const inRun = () => { const b = src().last(), m = b && (b.lineMap || b.map), f = src().file(); if (!m || !m.files || !f) return false; const bn = x => String(x || '').toLowerCase().replace(/\\/g, '/').split('/').pop(), lf = bn(f); return m.files.some(x => bn(x) === lf); };
  let handTill = 0;      // (v264: Values was just switched by hand - the lines' spreading or closing that follows keeps the editor's centre line at the centre)
  const spread = v => { if (ed.valuesMode !== v) ed.setValuesMode(v, performance.now() < handTill); };
  // (v227-pre29) THE COGS' CHIPS, by each Values button: one for every cog that has values of its own on screen, in the
  // cog's colour (the tag's). A click takes that cog's values off the code, another puts them back (Chip, 30 Nov 02:04:
  // "some kind of selection filter where you can turn off Values for individual cogs").
  const sticky = new Set();
  const offCogs = new Set(); try { for (const c of JSON.parse(localStorage.getItem('spin2.valOffCogs') || '[]')) if (Number.isInteger(c) && c >= 0 && c < 8) offCogs.add(c); } catch (e) {}      // (v228-pre5: kept between visits)
  const chipEls = [$('values-cogs'), $('p1d-values-cogs')].filter(Boolean); let chipKey = '';
  // (lane 2, rule J, lane 3's note: THE CHIPS ARE MADE ANEW when one is pressed and whenever the cogs change - the keyboard fell off the chip, so after Enter the
  // space bar did nothing; and a press made them anew twice, first with the hidden cogs alone.) The keyboard stays on its chip through a rebuilding (fc), and a
  // press rebuilds from the cogs last shown (lastChips).
  let lastChips = [];
  function chips(list) {
    lastChips = list; const all = on ? [...new Set([...list, ...offCogs])].sort((x, y) => x - y) : [], key = all.map(c => c + (offCogs.has(c) ? '-' : '+')).join('');
    if (key === chipKey) return; chipKey = key;
    for (const el of chipEls) { el.hidden = !all.length; const fa = document.activeElement, fc = fa && el.contains(fa) && fa.dataset ? fa.dataset.cog : undefined;
      el.innerHTML = all.length ? '<i class="val-cogs-h">cogs</i>' + all.map(c => `<i class="val-cog${offCogs.has(c) ? ' off' : ''}" role="button" tabindex="0" data-cog="${c}" style="--cog:${Spin2Editor.COG_INK[c & 7]}" title="Cog ${c}'s own values (its locals, its registers) are ${offCogs.has(c) ? 'hidden: click to show them' : 'shown, after a tag of this colour: click to hide them'}">${c}</i>`).join('') : '';
      if (fc !== undefined) { const again = el.querySelector(`.val-cog[data-cog="${fc}"]`); if (again) { try { again.focus({ preventScroll: true }); } catch (e) {} } } }
  }
  for (const el of chipEls) { const hit = e => { const c = e.target.closest && e.target.closest('.val-cog'); if (!c) return; const n = +c.dataset.cog; if (offCogs.has(n)) offCogs.delete(n); else offCogs.add(n); try { localStorage.setItem('spin2.valOffCogs', JSON.stringify([...offCogs])); } catch (e) {} chipKey = '?'; chips(lastChips); clearTimeout(timer); if (busy) timer = setTimeout(refresh, 30); else refresh(); };
    el.addEventListener('click', hit); el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); hit(e); } }); }
  let sayIdle = false;      // (turned on by hand, and nothing has been read yet: the next reading that finds no run says so - refresh)
  async function refresh() {
    if (!on) return;
    if (busy) return 'busy';                                         // (v229-pre2: said, for the AI's look - a reading that is not this call's is under way)
    busy = true; const mine = ++seq, no = ++readNo, t0 = performance.now();
    let took = 0, quick = false, fast = false;
    try {
      const out = await src().read(snap => { const o = compute(snap, performance.now()); if (o && !o.skip && panes.size) o.pv = paneRead(snap); return o; });
      if (!on || mine !== seq) return;
      // (lane 2, v262; lane 8, turn 19: "Values lit with no run says nothing - yours to say whether it should". MY READING, his to overturn: it says so, once.)
      // VALUES TURNED ON BY HAND WITH NOTHING RUNNING: the button lights and nothing else happens - a person thinks it does not work (the newcomer's stopper 7, the
      // other half). The page's own status line says, for its seven seconds and in its quiet colour, when the values will come. Not at the page's start (Values
      // is remembered on), not again until it is turned on again, and not when a program runs.
      if (!out && sayIdle) { sayIdle = false; try { if (window.benchSay) window.benchSay('Values is on: the values show over the names when a program runs or is stopped.', 'ok'); } catch (e) {} }
      if (out) sayIdle = false;
      if (out && out.skip) return 'skip';                            // (the real P1 in the middle of a step: the boxes stay)
      if (!out) { spread(false); if (ed.valueMarks) ed.setValueMarks(null); memo = new Map(); lastClock = null; sticky.clear(); chips([]); paneShut(); return 'none'; }
      spread(true); memo = out.next; lastClock = out.clock;
      // (lane 2, stage 10; the newcomer's stopper 7: "Values on a program with no variable: nothing shows and nothing says why ... A PERSON THINKS: Values does not
      // work") NOTHING TO SHOW IS SAID: no box on the lines in view and no name with a value anywhere in this file - a note stands over the code's corner while
      // Values is on (the editor draws marks.note), and the status line says it once, with what would have a value.
      if (out.marks && !(out.marks.lines && out.marks.lines.size) && !(out.marks.lamps && out.marks.lamps.size) && !hasNames()) { out.marks.note = 'no variables in this file';
        if (!saidNone) { saidNone = true; say('Values: nothing to show - this file has no variable (a VAR or DAT name, a method\'s parameter, result or local).', 'ok'); } }
      paneMarks(out.marks); ed.setValueMarks(out.marks); if (out.pv) paneShow(out.pv, no); for (const w of [...waits]) if (no > w.no) w.done();
      chips(out.cogs || []);
      took = performance.now() - t0; if (out.again) quick = true;
      // (v229-pre5) ON A REAL P1 THE NEXT READING COMES AFTER AS LONG AS THIS ONE TOOK (60 ms at the least: for 25 ms after an answer the
      // kernel only listens - dbg_holdr - and what the program prints goes out in what is left of the wait), not four times as long:
      // a reading is one request now and holds no cog - the kernel reads hub memory in its own turn of the hub - so the wait only
      // made the boxes slow (Chip, 1 Dec 05:34: "The speed of this feature can make or break it."). The Virtual chips as before.
      fast = !!(out.marks && out.marks.real);
    } catch (err) { console.warn(err); }
    finally { busy = false; if (on) { clearTimeout(timer); timer = setTimeout(refresh, quick || soon ? 30 : fast ? Math.max(60, Math.min(1500, took)) : Math.max(150, Math.min(1500, took * 4))); soon = false; } }
    return quick;                                                    // (v229-pre1: true = the reader has more coming - the AI's look reads again)
  }
  // (v228-pre12) A SCROLL ASKS FOR A READING AT ONCE. Only the lines in view are read, and the next reading came when the timer
  // above said - up to 1.5 s after a slow one (a real P1 answers over the wire). So lines scrolled into view stood with no
  // values over them for that long. Found by the suite: its real-P1 Values check scrolls, waits 0.9 s and reads the boxes -
  // and once (1 Dec) main's locals were not there yet. At most one such reading per 60 ms of scrolling; one that falls in
  // the middle of a reading is done right after it (soon).
  let soon = false, scrollT = 0;
  ed.scroller.addEventListener('scroll', () => { if (!on || scrollT) return;
    scrollT = setTimeout(() => { scrollT = 0; if (!on) return; if (busy) soon = true; else { clearTimeout(timer); refresh(); } }, 60); }, { passive: true });
  // (v227-pre28) IS THIS DAT LINE PART OF A PASM PROGRAM - a stretch of DAT lines with an instruction in it? Its names are
  // then REGISTERS of the cog that runs it; the hub bytes are only what the cog was loaded from. On the REAL P1 a register
  // can be read only in a PASM debug build, from a cog stopped or watched - otherwise the box is a dash, not the hub copy
  // (Chip, 30 Nov 01:56, the PASM box unticked and every PASM variable reading 0: "Why was it showing anything if it
  // wasn't running? Seems like it should have the grey box with a dash, instead.")
  function inCode(i, memo2) {
    if (!ed.lex[i] || ed.lex[i].block !== 'dat') return false;
    let a = i; while (a > 0 && ed.lex[a - 1] && ed.lex[a - 1].block === 'dat') a--;
    if (memo2.has(a)) return memo2.get(a);
    let hit = false; for (let k = a; k < ed.lex.length && ed.lex[k].block === 'dat'; k++) if ((ed.lex[k].tokens || []).some(t => t.k === 'pasmInstr')) { hit = true; break; }
    memo2.set(a, hit); return hit;
  }
  // one look: every visible name's mark from a snapshot. Pure but for the latch of rule 5 - the real P1's reader runs it
  // again when memory it asked for has come (src/p1debug-ui.js: vals.read)
  function compute(snap, now) {
    {
      if (!snap || !snap.cogs || !inRun()) return null;
      const file = src().file();
      // THE COLOURS: green = the value is more than at the reading before, red = less, blue = the same. While the chip
      // is STOPPED and its clock has not moved since the reading before (nothing has run: this is a second look at the
      // same moment), the colours are kept - so after a Step, what the step raised stays green and what it lowered red
      // until the next step or run. While it RUNS, a change's colour is held HOLD ms so one change can be seen.
      const still = !snap.running && lastClock !== null && snap.clock === lastClock;
      // a label of an instruction is not a value (its "value" is the instruction's word): not shown
      // (a local label - .name / :name - is its own between two ordinary labels: it is known by that stretch's number too)
      const sc = scopes(), { code, scopeOf, keyOf } = sc;
      if (!bases) { bases = analyse(sc); tags = tagScan(sc); }
      const cogsSeen = new Set();
      const codeMemo = new Map(), realCode = i => !!snap.real && inCode(i, codeMemo);
      const sTop = ed.scroller.scrollTop, first = ed.lineAtY(sTop), lines = new Map(), dim = new Set(), lamps = new Map(), next = new Map();
      for (let i = first; i < ed.lex.length && ed.tops[i] < sTop + ed.viewH; i++) {
        const toks = ed.lex[i].tokens || [], text = ed.buf.lines[i] || '';
        const instr = toks.some(t => t.k === 'pasmInstr');
        const pinLine = toks.some(t => t.k === 'register' && PINREG.test(text.slice(t.s, t.e)));   // a line that works on INA / OUTA / DIRA (or the B ones)
        const marks = [];
        // (raw: the value as it was read - what up / down is told by; shown: in its base; key: the name's, for a click)
        const mark = (s0, e0, raw, shown, o) => { const mk = file + ':' + i + ':' + s0 + ':', old = memo.get(mk), k = { text: raw, dir: 0, t: 0 };
          if (old) { if (old.text !== raw) { k.dir = way(old.text, raw); k.t = now; } else if (still || (snap.running && now - old.t < HOLD)) { k.dir = old.dir; k.t = old.t; } }
          next.set(mk, k); marks.push({ s: s0, e: e0, text: shown, raw, dir: k.dir, full: o.full || null, wide: !!o.wide, key: o.key || null, base: o.base || null, tag: o.tag || null, long: !!o.long, arr: o.arr || null, hub: o.hub || null, ...(o.menu ? { menu: true, code: !!o.code, at: o.at } : null) }); };
        // (v227-pre29) a value that each cog has its own of: parts = [{ cog, raw, shown }], one box, each part after its cog's tag
        const markParts = (s0, e0, parts, o) => { const out = parts.map(p => { const mk = file + ':' + i + ':' + s0 + ':c' + p.cog, old = memo.get(mk), k = { text: p.raw, dir: 0, t: 0 };
            if (old) { if (old.text !== p.raw) { k.dir = way(old.text, p.raw); k.t = now; } else if (still || (snap.running && now - old.t < HOLD)) { k.dir = old.dir; k.t = old.t; } }
            next.set(mk, k); return { cog: p.cog, text: p.shown, raw: p.raw, dir: k.dir, hub: p.hub || null }; });      // (hub, v260-pre7: where this cog's own is - a local in its frame)
          marks.push({ s: s0, e: e0, text: out[0].text, raw: out[0].raw, dir: out[0].dir, parts: out, full: o.full || null, wide: !!o.wide, key: o.key || null, base: o.base || null, tag: o.tag || null, long: !!o.long, arr: o.arr || null, hub: o.hub || null }); };
        const showParts = (s0, e0, parts, o) => { for (const p of parts) cogsSeen.add(p.cog); const vis = parts.filter(p => !offCogs.has(p.cog)); if (vis.length) markParts(s0, e0, vis, o); };
        // a DAT line of data: a value over each ELEMENT, none over the symbol
        const dl = ed.lex[i].block === 'dat' && !instr ? dataLine(text) : null;
        if (dl) {
          const res = dl.dir === 'RES', place = dataPlace(snap, file, i, res);
          for (const it of dl.items) {
            let val = place ? dataText(place, it) : null;
            // the real P1, a line of a PASM program: the REGISTER of the cog that runs it (a PASM debug build, the cog stopped or
            // watched) - or a dash; never the hub copy, which is only what the cog was loaded from
            if (realCode(i)) {
              let ok = false;
              if (src().dat && dl.label && it.size === 4 && !it.str && !it.file) {
                const lab = text.slice(dl.label.s, dl.label.e), n = Math.min(it.count, res ? 16 : 8), got = []; for (let q = 0; q < n; q++) got.push(src().dat(file, lab, (it.off >> 2) + q));
                if (got.length && got.every(x => typeof x === 'number')) { val = got.map(x => x | 0).join(', ') + (it.count > n ? ', …' : ''); ok = true; }
              }
              if (!ok) { marks.push({ s: it.s, e: it.e, dot: true }); continue; }
            }
            if (val === null && res && dl.label) {                    // (a P2's RES, or a P1's with the map silent: what the hover says of its symbol)
              let r = null; try { r = src().lookup(snap, i, text.slice(dl.label.s, dl.label.e), { ch: dl.label.s, s: dl.label.s, e: dl.label.e, kind: 'label', instr: false }, file); } catch (err) {}
              const eq = r ? String(r.title || '').indexOf(' = ') : -1; if (eq >= 0) val = r.title.slice(eq + 3).trim();
            }
            // EACH COG THAT RUNS THE LINE HAS ITS OWN (v227-pre29): the Virtual chips - a place per cog; the real P1 - s.pdat's list
            let per = null;
            if (!snap.real) { per = []; snap.cogs.forEach((g, j) => { if (!g || !g.on) return; const id = g.id !== undefined ? g.id : j, pl = dataPlace(snap, file, i, res, id); if (pl && pl.cog === id) { const v = dataText(pl, it); if (v !== null) per.push({ cog: id, val: v }); } }); }
            else if (realCode(i) && src().datAll && dl.label && it.size === 4 && !it.str && !it.file && it.count === 1) per = src().datAll(file, text.slice(dl.label.s, dl.label.e), it.off >> 2).map(x => ({ cog: x.cog, val: String(x.value | 0) }));
            if (val === null && !(per && per.length)) continue;
            // an element's base: as the element is written ($ / %), else its symbol's (the rules above), else by its look
            const elem = text.slice(it.s, it.e), lk = dl.label ? nameKey(sc, i, 'label', text.slice(dl.label.s, dl.label.e)) : 'l' + i + ':' + it.s;
            const declared = it.str || it.file ? null : /\$/.test(elem) ? 'hex' : /^\s*(?:byte|word|long)?\s*%/i.test(elem) ? 'bin' : null;
            if (val === null) val = per[0].val;
            // (v228-pre7) the label's tag: a string tag on a line of bytes - the bytes from the line's first on ARE the string, one box
            // over the first element; on words or longs each element is a pointer
            const T = it.file ? null : tagFor(lk, i, it.s), tb = T ? tagBase(lk, T) : null;
            if (T && /str$/.test(tb) && place) {
              if (it.size === 1) { if (it !== dl.items[0]) continue; const st = strText(T, k => { const b = place.bytes(it.off + k, 1); return b ? b[0] : undefined; }); if (st !== null) { mark(it.s, it.e, st, strBox(st), { key: lk, base: 'str', tag: T.base }); continue; } }
              else { const p0 = num(val); const st = p0 === null ? null : p0 ? strText(T, k => hubByte(snap, (p0 >>> 0) + k)) : '0'; if (st !== null) { mark(it.s, it.e, st, strBox(st), { key: lk, base: 'str', tag: T.base }); continue; } }
            }
            const base = T && !/str$/.test(tb) && !it.str ? tb : it.str || it.file ? null : baseOf(lk, val, { declared: userBase.has(ukey(lk)) ? null : declared });
            const fb = T && base === 'bin' && tb === 'bin' ? 'binf' : base;
            if (per && per.length) { showParts(it.s, it.e, per.sort((x, y) => x.cog - y.cog).map(x => ({ cog: x.cog, raw: x.val, shown: fb ? inBase(x.val, fb, it.size) : x.val })), { wide: res, key: base ? lk : null, base, tag: T ? T.base : null }); continue; }
            mark(it.s, it.e, val, fb ? inBase(val, fb, it.size) : val, { wide: res, key: base ? lk : null, base, tag: T ? T.base : null });
          }
          // (v260-pre33, for a name's menu - plainName) THE LABEL OF A LINE OF DATA is that data: its first element's value and where it is; several elements
          // of one size are an array with its pane. A line a cog runs as its register is looked at in hub (its copy) and not written from here.
          if (plainName && dl.label && place && dl.items[0] && !dl.items[0].file) { const it0 = dl.items[0], w = place.where(0), v0 = dataText(place, it0), lab = text.slice(dl.label.s, dl.label.e);
            const tot = dl.items.every(x => !x.str && !x.file && !x.res && x.size === it0.size) ? dl.items.reduce((n, x) => n + x.count, 0) : 1, inHub = w.hub >= 0 && place.cog < 0 && !res;
            const vAll = tot > 1 ? `[${tot}] ` + dl.items.slice(0, 4).map(x => dataText(place, x)).filter(x => x !== null).join(', ') + (dl.items.length > 4 ? ', \u2026' : '') : v0;
            if (v0 !== null) marks.push({ s: dl.label.s, e: dl.label.e, text: vAll, raw: v0, dir: 0, menu: true, key: nameKey(sc, i, 'label', lab), base: 'dec', hub: inHub ? { addr: w.hub, size: it0.size } : null, at: w.hub >= 0 ? w.hub : null, atN: it0.size * (tot > 1 ? tot : 1) /* (v268-pre13: how many bytes the label names - Show in Memory marks them all) */, arr: inHub && tot > 1 ? { count: tot, name: lab, open: false } : null }); }
          if (marks.length) lines.set(i, marks);
          continue;
        }
        for (const t0 of toks) {
          let t = t0;
          // (v228-pre10) SPIN2'S STRUCTURES AND POINTERS. A member - the x of pt.x, sg.b.x, pp.x, pts[1].y - carries the box of its
          // whole chain (the last member only; the names before it carry none); the chain is looked up as one word, by its base
          // name's kind. A pointer's name is WHAT IT POINTS AT, as the code reads it; in brackets - [bp] - it is the ADDRESS it
          // holds (Chip: "if expressed in brackets, means the pointer address, not what is being pointed to").
          if (snap.chip !== 'p1' && (t.k === 'structMember' || ((t.struct || t.sptr) && NAME.test(t.k))) && ed.lex[i].block !== 'con' && typeof DebugView !== 'undefined' && DebugView.chainOf) {
            const co = DebugView.chainOf(text, t.s, t.e), bt = co && toks.find(x => x.s === co.start && NAME.test(x.k) && x.k !== 'register');
            if (t.k === 'structMember') { if (!bt || !co.last) continue; t = { ...bt, s: t.s, e: t.e, chain: co.chain, bs: bt.s }; }
            else if (co && !co.last) continue;                                     // (its member carries the box)
            else if (co && co.end > t.e && !/Decl_/.test(t.k)) t = { ...t, chain: co.chain, bs: t.s };      // (pts[1] alone: that element)
          }
          if (!NAME.test(t.k)) continue;
          const word = t.chain || text.slice(t.s, t.e);
          if (code.has(keyOf(i, word, t.k))) {
            // (v260-pre33, for a name's menu - plainName) A LABEL OF CODE has no value and no box, but its menu says what stands there - the instruction as it is
            // written - and where its hub copy is: to go to in Memory, or to copy; not written from here
            if (plainName) { const def = localDef(scopeOf, i, word), tk0 = def >= 0 ? (ed.lex[def].tokens || [])[0] : null, ins = tk0 ? (ed.buf.lines[def] || '').slice(tk0.e).replace(/'.*$/, '').replace(/\{[^}]*\}/g, ' ').trim().replace(/\s+/g, ' ') : '';
              let w = null; try { const pl = def >= 0 ? dataPlace(snap, file, def, false) : null; w = pl ? pl.where(0) : null; } catch (err) { w = null; }
              if (ins) marks.push({ s: t.s, e: t.e, text: ins, raw: ins, dir: 0, menu: true, code: true, at: w && w.hub >= 0 ? w.hub : null }); }
            continue; }
          const isPtr = !!(t.ptr || t.sptr), self = !plainName && isPtr && !t.chain && /\[\s*$/.test(text.slice(0, t.s)) && /^\s*\]/.test(text.slice(t.e)), lw = self ? '[' + word + ']' : word, chAt = t.chain ? undefined : t.s;
          const reg = t.k === 'register', pin = PINREG.test(word);
          let r = null;
          if (t.k === 'localLabel') {
            // A LOCAL LABEL (.name / :name): the hovers do not know these, so it is found here - the line in the same
            // stretch (between two ordinary labels) that begins with it; if that is a line of data, its first element,
            // read where that line's data is (the cog that runs the block, else hub)
            const def = localDef(scopeOf, i, word);
            if (def === i && t === toks[0]) continue;                   // (the label's own line: a data line is done above, an instruction's label has no value)
            const dd = def >= 0 ? dataLine(ed.buf.lines[def] || '') : null, it0 = dd && dd.items[0];
            const pl = it0 ? dataPlace(snap, file, def, dd.dir === 'RES') : null, v = pl ? dataText(pl, it0.str || it0.file ? it0 : { ...it0, count: 1 }) : null;
            if (v !== null) r = { title: word + ' = ' + v, detail: [] };
            if (r && realCode(i)) r = { title: word, unreadable: true };   // (the real P1: a register, and the hub copy is not it)
          } else
          try { r = src().lookup(snap, i, lw, { ch: chAt, s: t.s, e: t.e, kind: t.k, instr, ...(reg ? { rest: '' } : {}) }, file); } catch (err) { r = null; }   // (a register: the whole of it, not the field the line indexes)
          // a DAT name the chip's own lookup has nothing for (seen: "hsync0 res 1" named by "xcont m_bv,hsync0" in the HDMI
          // spiral - Chip, 17:39: "Line 64 should show the hsync0 value"): found here by its data line, like a local label
          if ((!r || String(r.title || '').indexOf(' = ') < 0) && !(r && r.unreadable) && /^(?:dat(?:Decl|Ref)_|label$|labelRef$)/.test(t.k) && instr) {
            const def = localDef(scopeOf, i, word), dd = def >= 0 && def !== i ? dataLine(ed.buf.lines[def] || '') : null, it0 = dd && dd.items[0];
            const pl = it0 ? dataPlace(snap, file, def, dd.dir === 'RES') : null, v = pl ? dataText(pl, it0.str || it0.file ? it0 : { ...it0, count: 1 }) : null;
            if (v !== null) r = { title: word + ' = ' + v, detail: [] };
          }
          // the real P1, a DAT name in an instruction: its register, read from the cog (fromCog) - or a dash
          if (r && snap.real && instr && !r.fromCog && /^(?:dat(?:Decl|Ref)_|label$|labelRef$)/.test(t.k)) r = { title: word, unreadable: true };
          const finish = (r, cog) => {
            const eq = String(r.title || '').indexOf(' = ');
            if (eq < 0) return /^(?:local|var)/.test(t.k) || r.unreadable ? { dot: true } : null;   // (unreadable: the real P1 - a register or a local that the chip cannot give now)
            let val = r.title.slice(eq + 3).replace(/\s+\(modified\)$/, '').trim();
            // a DAT name in a SPIN line: Spin works on the hub copy, so that is the value here (the hover leads with the register
            // of a cog that loaded it, and names the hub copy under it)
            if (!instr && /^(?:pub|pri)$/.test(ed.lex[i].block || '') && /^dat/.test(t.k)) { const h = (r.detail || []).map(d => /^hub copy(?: at)? \$[0-9A-Fa-f_]+: (-?[\d,]+)/.exec(d || '')).find(Boolean); if (h) val = h[1]; }
            // a P1's OUTA / DIRA ...: each cog has its own, and the hover lists them all - here, the cog that runs this line
            // (v232-pre9) A LINE OF PASM THAT NO COG RUNS has no cog's pin register over it (the random walk, tests/fuzz/virtual-fuzz.js: a PASM program in the
            // file that was never started showed "dira = $00000100" - the first cog's, which runs another program; paused, main's). A dash.
            if (!snap.real && pin && instr && cog === null && word.toUpperCase()[0] !== 'I' && !owners(snap, file, i).length) return { dot: true };
            if (snap.chip === 'p1' && pin) {
              const own = instr ? owners(snap, file, i).map(o => o.id) : null, each = (r.detail || []).map(d => /^cog (\d) \((PASM|Spin)\): (\$[0-9A-Fa-f_]+)/.exec(d || '')).filter(Boolean);
              const m = cog !== null ? each.find(x => +x[1] === cog) : each.find(x => (own ? own[0] === +x[1] : x[2] === 'Spin' && +x[1] === src().sel())) || each.find(x => (own ? own.includes(+x[1]) : x[2] === 'Spin'));
              if (m) val = m[3];
            }
            // a P2's: the hover takes any cog in this file - here, the cog that runs this line (a PASM line: the cog running that code; a Spin line: a Spin cog)
            if (snap.chip !== 'p1' && pin) {
              const U = word.toUpperCase(), own = cog !== null ? [cog] : instr ? owners(snap, file, i).map(o => o.id) : snap.cogs.filter(g => g.on && g.loc && g.loc.kind === 'spin').map(g => g.id).sort((a, b) => (b === src().sel()) - (a === src().sel()));
              const g = own.length ? snap.cogs.find(x => x.id === own[0]) : null;
              if (U[0] === 'I') val = '$' + (snap.ins[U === 'INA' ? 0 : 1] >>> 0).toString(16);
              else if (g) val = '$' + (g.regs[{ DIRA: 0x1FA, DIRB: 0x1FB, OUTA: 0x1FC, OUTB: 0x1FD }[U]] >>> 0).toString(16);
            }
            // EVERY SPECIAL REGISTER IS IN 32-BIT HEX (Chip, 16:13: "For the OUTA/INA/DIRA and all other special registers, let's report those in 32-bit hex")
            // ... AND SO IS EVERYTHING ELSE ON A LINE THAT WORKS ON A PIN REGISTER (Chip, 16:28: "anything working on INA/OUTA/DIRA
            // should be a 32-bit hex value, to match the other operand's value style") - "mov dira, mask": both $0F000000
            if (reg) { let n = num(val); if (n === null) n = num((r.detail || [])[0]); if (n !== null) val = '$' + (n >>> 0).toString(16).toUpperCase().padStart(8, '0'); }
            const key = nameKey(sc, i, t.k, word), size = r.size || { byte: 1, word: 2, long: 4 }[(/_(byte|word|long)$/.exec(t.k) || [])[1]] || 4;
            // (v228-pre10) a pointer in brackets: the address it holds, as it is; at its DECLARATION a pointer shows where it points, then what is there
            if (r.isPointer) return { raw: val, shown: val, full: r };
            const pre = /Decl_/.test(t.k) && isPtr && typeof r.pointer === 'number' && r.pointer ? '$' + r.pointer.toString(16).toUpperCase().padStart(r.pointer > 0xFFFF ? 5 : 4, '0') + '→' : '';
            // a name after @: its ADDRESS (the hover names it), not what it holds
            // (v260-pre33: on a P2 too - its hover says where in its note, or as hubAt: "@total" wore total's VALUE there. With an index after it the P2's hover knows only the array's start: left as it was)
            const whereOf = r => { const a = addrOf(r); if (a !== null || snap.chip === 'p1') return a; if (/^\s*\[/.test(text.slice(t.e)) || /hub copy/.test((r.detail || []).join(' | '))) return null; const n = /^(?:VAR at hub|DAT in hub at) \$([0-9A-Fa-f_]+)/.exec(String(r.note || '')); return n ? parseInt(n[1].replace(/_/g, ''), 16) : typeof r.hubAt === 'number' ? r.hubAt : null; };
            const adr = !plainName && !reg && text[(t.bs !== undefined ? t.bs : t.s) - 1] === '@' ? whereOf(r) : null;
            if (adr !== null) { const a = '$' + adr.toString(16).toUpperCase().padStart(adr > 0xFFFF ? 5 : 4, '0'); return { raw: a, shown: '@' + a, full: r }; }
            // an array: how long it is, before its first elements
            const tt = String(r.title || ''), m0 = /\[0\.\.(\d+)\] = /.exec(tt), count = m0 ? +m0[1] + 1 : /\[\] = /.test(tt) ? +(((r.detail || []).join(' ').match(/(\d+) elements?/) || [])[1] || 0) : 0;
            // (v228-pre7) the tag in force for the name here
            const T = tagFor(key, i, t.s) || (t.chain && tags ? tags.decl.get(nameKey(sc, i, t.k, word.replace(/[.\[].*$/, ''))) || null : null), tb = T ? tagBase(key, T) : null;      // (a part of a structure with no tag of its own: its variable's declaration's)
            if (T && !/str$/.test(tb) && !nums(val.replace(/,\s*…\s*$/, '')) && nums(String((r.detail || [])[0] || '').replace(/,\s*…\s*$/, ''))) val = String(r.detail[0]);      // (a P2's byte array comes as text; tagged as numbers, its numbers are under it)
            if (T && /str$/.test(tb)) {
              let st = null;
              // (lane 2, v262; lane 8, turn 19: "EVERYWHERE ALIKE, A LONG STRING'S BOX ... on the Virtual P2 the box reads "hello world, thi..." - on the Virtual P1 the
              // box has all 34 characters") A P2's VAR or DAT byte array says where it is in its hover's NOTE ("VAR at hub $18D0"), not in its detail, where addrOf
              // looks: with no address the string was made from the sixteen numbers the hover lists, and ended there with dots. Its bytes are read from the hub
              // where the note says, as a P1's are: the whole string (up to 48 characters) for the hover, of which the box shows sixteen - on both chips.
              const noteAt = r => { const n = /^(?:VAR at hub|DAT in hub at) \$([0-9A-Fa-f_]+)/.exec(String(r.note || '')); return n && !/hub copy/.test((r.detail || []).join(' | ')) ? parseInt(n[1].replace(/_/g, ''), 16) : null; };
              if (size === 1) { const a1 = addrOf(r), a0 = a1 !== null ? a1 : noteAt(r), list = nums(val.replace(/,\s*…\s*$/, '')) || nums(String((r.detail || [])[0] || '').replace(/,\s*…\s*$/, ''));      /* (a P2's byte array: the hover's title is already text, its numbers are under it) */ const byList = k => (list && k < list.length ? list[k] & 0xFF : undefined); st = a0 !== null ? strText(T, k => hubByte(snap, a0 + k)) : null; if (st === null) st = strText(T, byList); }      /* (the hub not to be read just now - a reading without it: the hover's own numbers, as before) */      // (bytes: the string is here)
              else { const p0 = num(val); st = p0 === null ? null : p0 ? strText(T, k => hubByte(snap, (p0 >>> 0) + k)) : '0'; }                                                // (a pointer: the string is where it points; 0 points at none)
              if (st !== null) return { raw: st, shown: pre + strBox(st), full: r, key, base: 'str', tag: T.base };
            }
            const base = T && !/str$/.test(tb) ? tb : baseOf(key, val, { reg, pin: pinLine });
            // (v231-pre1; Chip, 2 Dec: "when you see an array declaration, can you show the first 4 elements, but make it clickable to show more or less?")
            // AN ARRAY shows [N] and its first FOUR elements; its [N] is a button (the editor draws it so) that opens the array's PANE - every element,
            // scrolled, read as the boxes are. `hub`: where a variable is in hub memory, for the pane and for WRITING it (a PASM register's hub copy is not it).
            const nm0 = /^(?:VAR at hub|DAT in hub at) \$([0-9A-Fa-f_]+)/.exec(String(r.note || '')),      /* (the Virtual P2's hover says where in its note) */
              hubA = reg || /hub copy/.test((r.detail || []).join(' | ')) ? null : nm0 ? parseInt(nm0[1].replace(/_/g, ''), 16) : typeof r.hubAt === 'number' ? r.hubAt /* (v260-pre7) a P2 method's parameter, result or local: in its frame at DBASE */ : addrOf(r), hub = r.sreg ? { sreg: r.sreg, addr: -1, size: 4 } /* (v231-pre3) a stopped Spin cog's own register on the real P1: written by the cog itself */ : hubA !== null && !r.struct ? { addr: hubA, size } : null;
            // (v260-pre7; rogloh: "For data defined as strings ... print the ascii representation by default") A BYTE ARRAY THAT HOLDS TEXT - two or
            // more printing characters up to a zero or its end - is shown as that text, as the P2's own lookup already gives it; a tag or a
            // click on the box (hex / decimal) still shows its numbers, and its [N] still opens the pane
            let txt = null;
            if (count > 1 && size === 1 && !pre && !T && hubA !== null && !userBase.has(ukey(key)) && nums(val.replace(/,\s*…\s*$/, ''))) { let t = '', ok = true, k = 0; for (; k < Math.min(count, STR_MAX); k++) { const b = hubByte(snap, hubA + k); if (b === undefined) { ok = false; break; } if (b === 0) break; if (b < 32 || b > 126) { ok = false; break; } t += String.fromCharCode(b); }
              if (ok && t.length >= 2) txt = '"' + t + (k >= STR_MAX && count > STR_MAX ? '\u2026' : '') + '"'; }
            let arr = null;
            if (txt !== null) return { raw: txt, shown: '[' + count + '] ' + txt, full: r, key, base: 'str', tag: null, long: false, arr: { count, name: word.replace(/\[.*$/, ''), open: false }, hub };
            if (count > 1 && !pre) { const list = val.replace(/,\s*…\s*$/, '').split(/,\s*/); if (nums(list.join(', '))) { val = list.slice(0, 4).join(', ') + (count > 4 ? ', …' : ''); arr = { count, name: word.replace(/\[.*$/, ''), open: false }; } }
            if (!arr && count > 1 && !pre && size === 1 && hub && !r.struct) arr = { count, name: word.replace(/\[.*$/, ''), open: false };      // (v260-pre7: a byte array the P2 gives as text has its pane too)
            // (v232-pre1) THE VIRTUAL CHIPS TOO (Chip, 2 Dec 15:15: "syntax is different on the P2. it would be "outa.[16..23]". In that case, yes."): a
            // field named after a name in a Spin line is shown as its bits - the P1's reg[a..b] (a register only: on a variable [n] is an index), Spin2's
            // name.[a..b] (a register or any variable). The first number is the field's TOP bit in both (a.[4..7] := 1 sets bit 7 - run on the Virtual P2).
            // The box of a field is not written from here (the real P1's is: its debugger writes the field's bits - r.sreg).
            let fld = null;
            if (!r.bits && !snap.real && !instr && count <= 1 && !pre) { fld = snap.chip === 'p1' ? (reg ? fieldAfter(text, t.e, true) : null) : fieldAfter(text, t.e, false); const n = fld ? num(val) : null; if (fld && n !== null) r = { ...r, bits: fld.n, fval: fieldBits(n, fld) }; else fld = null; }
            if (r.bits) return { raw: val, shown: pre + '%' + (r.fval >>> 0).toString(2).padStart(r.bits, '0'), full: r, key, base: 'bin', tag: null, long: false, arr: null, hub: fld ? null : hub };      // (v231-pre3) the bits named after a register - outa[0..3]: as many digits as bits
            return { raw: val, shown: pre + (count > 1 ? '[' + count + '] ' : '') + inBase(val, T && base === 'bin' ? 'binf' : base, size, !T && (reg || pinLine)), full: r, key, base, tag: T ? T.base : null, long: !!(r.struct || pre), arr, hub };
          };
          // EACH COG'S OWN (v227-pre29): a method's local, a register, a DAT name in an instruction - asked of every cog; each
          // answer goes in the box after its cog's tag. On a line of PASM a register is shown for the cogs that run the line, on a
          // line of Spin for the Spin cogs.
          if (t.k !== 'localLabel' && src().perCog) {
            let pcs = null; try { pcs = src().perCog(snap, i, lw, { ch: chAt, s: t.s, e: t.e, kind: t.k, instr, ...(reg ? { rest: '' } : {}) }, file); } catch (err) { pcs = null; }
            if (pcs && pcs.length) {
              if (reg || instr) { const own = instr ? owners(snap, file, i).map(o => o.id) : null, f = pcs.filter(x => (own ? own.includes(x.cog) : x.spin !== false)); if (f.length || (instr && !snap.real)) pcs = f; }   // (a line of PASM: only the cogs that run it - a Spin2 cog's lookup answers for inline PASM too)
              const parts = []; let meta = null;
              for (const pc of pcs.sort((x, y) => x.cog - y.cog)) { const o = finish(pc.r, pc.cog); if (o && !o.dot) { parts.push({ cog: pc.cog, raw: o.raw, shown: o.shown, hub: o.hub || null }); meta = meta || o; } }
              if (parts.length) { showParts(t.s, t.e, parts, meta); continue; }
            }
            // (v232-pre9) a cog's own register over a line of Spin that NO cog is in: a dash, not some other cog's (the walk: a method never started, paused - main's DIRA over it)
            if (pcs && !pcs.length && reg && !instr && !snap.real && !/^(?:INA|INB|CNT)$/i.test(word)) { marks.push({ s: t.s, e: t.e, dot: true }); continue; }
          }
          if (!r) continue;
          { const o = finish(r, null); if (!o) continue; if (o.dot) { marks.push({ s: t.s, e: t.e, dot: true }); continue; } mark(t.s, t.e, o.raw, o.shown, o); }
        }
        if (marks.length) lines.set(i, marks);
        // the flags on the code: only while the chip is stopped (running, they change with every instruction)
        if (!snap.running && instr && toks.some(t => t.k === 'pasmCond' || t.k === 'pasmEffect')) {
          const o = owners(snap, file, i)[0];
          if (o) {
            const ls = [];
            for (const t of toks) {
              const w = text.slice(t.s, t.e).toLowerCase();
              if (t.k === 'pasmCond' && cond(w, o.c, o.z) === false) dim.add(i);
              if (t.k === 'pasmEffect' && /[cz]/.test(w) && !/^(?:wr|nr)$/.test(w)) ls.push({ s: t.s, e: t.e, c: /c/.test(w) ? o.c : null, z: /z/.test(w) ? o.z : null, cog: o.id });
            }
            if (ls.length) lamps.set(i, ls);
          }
        }
      }
      // the chips: every cog the snapshot has running, and every cog whose values have been on screen since Values went on (the
      // real P1's snapshot has only the cogs a stop has shown) - NOT just the lines in view now: the chips must not come and go with scrolling
      snap.cogs.forEach((g, j) => { if (g && g.on) cogsSeen.add(g.id !== undefined ? g.id : j); }); for (const c of cogsSeen) sticky.add(c);
      return { next, cogs: [...sticky].sort((x, y) => x - y), clock: snap.clock === undefined ? null : snap.clock, marks: { lines, dim, lamps, running: !!snap.running, chip: snap.chip === 'p1' ? 'p1' : 'p2', real: !!snap.real } };
    }
  }
  // (a name that has a value: what the name menu takes for one - nameAt, below)
  let saidNone = false; const hasNames = () => { for (let i = 0; i < ed.lex.length; i++) for (const k of (ed.lex[i] && ed.lex[i].tokens) || []) if (/^(?:local|var|param|result|dat|label|register|structMember|sysvar)/i.test(String(k.k || ''))) return true; return false; };
  function set(v, byHand) {
    v = !!v; if (v === on) return on;
    on = v; saidNone = false; sayIdle = on && byHand === true; clearTimeout(timer); memo = new Map(); lastClock = null; seq++; latched = new Set(); bases = null; tags = null;
    if (byHand === true) handTill = performance.now() + 2000;
    if (!on) { ed.setValuesMode(false, byHand === true); paneShut(); }
    sticky.clear(); if (!on) { chipKey = '?'; chips([]); }
    for (const b of [btn, btn2]) if (b) { b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.classList.toggle('on', on); }
    if (on) refresh();
    return on;
  }
  // a change of the text (or of the file shown): the marks belong to the text they were read for
  for (const b of [btn, btn2]) if (b) b.addEventListener('click', () => set(!on, true));
  // a click on a value's box: decimal <-> hex, for that name wherever it stands, kept (v228-pre5) for the file between visits.
  // (v228-pre7) A TAGGED name's goes round - as tagged -> hex -> decimal -> as tagged - and is this visit's only.
  function flip(m) {
    const k = ukey(m.key);
    if (m.tag) { const order = [null, ...['hex', 'dec'].filter(b => b !== m.tag)], nx = order[(order.indexOf(sessFlip.get(k) || null) + 1) % order.length]; if (nx) sessFlip.set(k, nx); else sessFlip.delete(k); return; }
    userBase.delete(k); userBase.set(k, m.base === 'hex' || m.base === 'ptr' || m.base === 'bin' ? 'dec' : 'hex'); saveBase();
  }
  const again = () => { clearTimeout(timer); if (busy) timer = setTimeout(refresh, 30); else refresh(); };
  // (v260-pre35; Chip: "double clicking is really iffy because the first click drastically changes the size of the value (hex <--> decimal)") THE BASE CHANGES WHEN
  // IT IS SURE NO SECOND CLICK COMES (a quarter of a second): the box under a double click stays as it is, and the second click finds it
  let flipT = 0;
  ed.onValueClick = (m, part, at) => { if (!on || !m || !m.key) return; if (part === 'count' && m.arr) { paneToggle(m, at); again(); return; } clearTimeout(flipT); flipT = setTimeout(() => { if (!on || boxEdit) return; flip(m); again(); }, 260); };

  // ── (v231-pre1) AN ARRAY'S PANE, AND WRITING A VARIABLE ───────────────────────────────────────────────────────────────────────
  // A pane floats over the editor: the array's name and length, then every element in rows (four longs, eight words or bytes), its
  // index at the row's start; only the rows in view are read - with the same reading as the boxes, so on a real P1 it is the same
  // request - and an element that changed is lit for a moment. It is in the base its box is in. Dragged by its head, shut by its x,
  // by a second click on [N], or with the Values mode.
  // WRITING (Chip, 2 Dec: "It would be nice if the real P1 and virtual P1 and P2 could all accept variable changes in the same
  // way"): a click on an element in a pane, or a DOUBLE click on a single variable's box, puts a field there - decimal, $hex,
  // %binary, Enter writes, Esc leaves. The write goes where the reading comes from - src().write(addr, size, value): the real P1's
  // kernel (a hub write, while the program runs), or the Virtual chip's worker ('poke') - so it is one way on all of them. Hub
  // variables: VAR, DAT data, arrays' elements. Not yet: a method's locals and a PASM cog's registers (they are a cog's own).
  const panes = new Map(), ROWH = 20;      // (lane 2, rule B: a row is a target of 20 px; it was 18)
  // (lane 2, rule K: IT FORGIVES WHAT IS TYPED) $FF, 0xFF, 255, %1111_1111, 0b1111_1111 - with or without spaces or underscores, a comma between a decimal's
  // thousands (80,000,000: as the hover writes it), and one character in quotes ("A": what a byte's cell shows for text). NaN: not a number.
  // (lane 2, stage 6; lane 1's FOR-LANE-2 item 4: ONE READER FOR THE WHOLE APP) what lane 4's own reader had and this one lacked: %%3333, a quaternary
  // number as Spin writes it, and numIn(text, { bareHex: true }) for a field of addresses, where a number with no mark is hex ("1F0", "a0"). There a comma
  // between thousands is not read (it is decimal's), and 0b... is hex as every other bare number is ($0B1010): binary is %1010 there.
  const numIn = (t, o) => { let x = String(t).trim(), m; const hex = !!(o && o.bareHex); if ((m = /^(["'])([\x20-\x7e])\1$/.exec(x))) return m[2].charCodeAt(0);
    x = x.replace(/[\s_]/g, ''); if (!hex && /^-?\d{1,3}(?:,\d{3})+$/.test(x)) x = x.replace(/,/g, '');
    const sg = m => (m[1] ? -1 : 1);
    if ((m = /^(-?)(?:\$|0x)([0-9a-f]+)$/i.exec(x))) return sg(m) * parseInt(m[2], 16);
    if ((m = /^(-?)%%([0-3]+)$/.exec(x))) return sg(m) * parseInt(m[2], 4);
    if ((m = (hex ? /^(-?)%([01]+)$/ : /^(-?)(?:%|0b)([01]+)$/i).exec(x))) return sg(m) * parseInt(m[2], 2);
    if (hex) return (m = /^(-?)([0-9a-f]+)$/i.exec(x)) ? sg(m) * parseInt(m[2], 16) : NaN;
    return /^-?\d+$/.test(x) ? Number(x) : NaN; };
  const NOTNUM = 'Not a number: decimal (-5), hex ($1F or 0x1F) or binary (%1010).';
  // (lane 2, stage 11; lane 8: "the value field's own hovers name fewer forms than it reads") EVERY FORM numIn READS, for the hovers (a hover tells it all; the refusal above
  // stays the short sentence the guide has, which four windows say alike)
  const FORMS = 'decimal (-5), hex ($1F or 0x1F), binary (%1010 or 0b1010), quaternary (%%33) or one character ("A")';
  const say = (t, k) => { try { if (window.spin2build && window.spin2build.setStatus) window.spin2build.setStatus(t, k || 'ok'); } catch (e) {} };
  // (v260-pre7) WHERE A BOX'S VARIABLE IS, to write it or go to it. A name each cog has its own of (a method's parameter, result or local: each
  // cog in the method has a frame) is the stopped cog's, or the only one's; with several cogs in the method and none of them stopped: none.
  // (v260-pre39; Chip, 24 Dec 2026, of a local with two cogs in its method, on his real P1: "When trying to modify a value from one of two cogs, it always picks
  // the value from the first cog to modify.") A box of several cogs' values is several values: THE ONE UNDER THE POINTER is the one meant - `cog`, from cogAt.
  // With no pointer on a box (the name's own text, an AI) it is the shown cog's, or the only one's, as before.
  const partOf = (m, cog) => { if (!(m && m.parts && m.parts.length)) return null; const at = cog === undefined || cog === null ? null : m.parts.find(p => p.cog === cog); if (at) return at; const sel = src().sel(); return m.parts.find(p => p.cog === sel) || (m.parts.length === 1 ? m.parts[0] : null); };
  const hubOf = (m, cog) => { if (!m) return null; if (!(m.parts && m.parts.length)) return m.hub || null; const p = partOf(m, cog); return p && p.hub ? p.hub : null; };
  // which cog's value of a box the pointer is on (x in the scroller): the last part that begins at or left of it; null for a box of one value
  const cogAt = (q, x) => { const P = q && q.k && q.k.parts; if (!P || P.length < 2 || !q.pxs || q.pxs.length !== P.length) return null; let j = 0; for (let i = 1; i < P.length; i++) if (x >= q.pxs[i]) j = i; const c = P[j].cog; return c === undefined ? null : c; };
  async function write(addr, size, v, what, sreg) {
    const w = sreg ? src().writeReg : src().write; if (!w) { say('This chip cannot be written from here.', 'err'); return false; }
    let ok = false; try { ok = sreg ? await w(sreg, v) : await w(addr, size, v); } catch (e) { say(what + ' was not written: ' + (e && e.message || e), 'err'); return false; }
    if (!ok) { say(what + (sreg ? ' was not written: its cog is no longer stopped.' : ' was not written: nothing is running.'), 'err'); return false; }
    const u = (v & (size === 1 ? 0xFF : size === 2 ? 0xFFFF : 0xFFFFFFFF)) >>> 0; say(`${what} set to ${size === 4 ? v | 0 : u} ($${u.toString(16).toUpperCase().padStart(size * 2, '0')}).`); again(); return true;
  }
  // a field over a place: Enter gives its number to done(v), Esc or a click away gives nothing
  function field(host, was, css, done) {
    const inp = document.createElement('input'); inp.className = 'val-set'; inp.value = was; inp.spellcheck = false; inp.title = 'The new value: ' + FORMS + '. Enter or Tab writes it; Esc or a click elsewhere leaves it.'; if (css) inp.style.cssText = css;
    // (v260-pre36; Chip, 24 Dec 2026: "if I double-click elsewhere, it remains in edit mode in the first value. Outside clicks of any time should probably cancel any
    // editing, right?") A PRESS ANYWHERE OUTSIDE THE FIELD LEAVES IT: the blur alone did not do it, for the editor keeps the keyboard's focus from moving on a press in it
    // (lane 2, stage 7; his word of 24 Dec on the text fields' menu, lane 1's FOR-LANE-2) THE FIELD'S OWN RIGHT-CLICK MENU IS NOT "ELSEWHERE": the app's Cut / Copy /
    // Paste menu for a typing box (window.benchFieldMenu, lane 6's, in the shape of .bench-menu) opens over the page and takes the keyboard while it is up - a
    // press on it, or the focus going to it, does not leave the field (Paste would have found the field gone). A press anywhere else still does.
    const inMenu = t => !!(t && t.closest && t.closest('.bench-menu'));
    const out = e => { if (e.target !== inp && !inMenu(e.target) && !over) { end(); done(null); } };
    // (lane 2, rule J: FOCUS GOES BACK WHERE IT WAS WHEN A BOX CLOSES - it was left on the page's body: after Esc or Enter the next key typed went nowhere, the code
    // had to be clicked again.) back: what had the keyboard when the field opened; a press on another control takes it from there by itself
    const a0 = document.activeElement, back = a0 && a0 !== document.body ? a0 : ed.ta, giveBack = () => { try { if (back && back !== document.body && back.isConnected && typeof back.focus === 'function' && (document.activeElement === inp || document.activeElement === document.body)) back.focus({ preventScroll: true }); } catch (e) {} };
    // (rule K) "Not a number" is said while the field that says it is there: left, the status line has what it had before
    let prior = null; const stEl = () => document.getElementById('bp-status'), unsay = () => { const el = stEl(); if (prior && el && el.textContent === NOTNUM) { try { window.spin2build.setStatus(prior[0], prior[1]); } catch (e) {} } prior = null; };
    const sized = () => { if (!over && !host.closest('.arr-pane')) { end(); done(null); } };      // (the page's size changed: a field over a box of the code is no longer over it - left, nothing written; a pane's cell moves with its pane)
    host.appendChild(inp); inp.focus(); inp.select(); let over = false; const end = () => { if (over) return; over = true; removeEventListener('mousedown', out, true); removeEventListener('resize', sized); unsay(); giveBack(); inp.remove(); }; addEventListener('mousedown', out, true); addEventListener('resize', sized);
    inp.addEventListener('keydown', async e => { e.stopPropagation(); if (e.key === 'Escape') { end(); done(null); return; } if (e.key !== 'Enter' && e.key !== 'Tab') return;
      // (v260-pre31; Chip, 24 Dec 2026: "it reverts to the old value as soon as I hit Tab or Enter. Tab should write my value and advance to the next cell, right?")
      // TAB WRITES TOO - it was the browser's own: the focus went away and what was typed with it. go: where an array's pane goes next (Shift+Tab back); a Tab over
      // a value left as it was writes nothing. What was typed stays to be seen (read only) until the caller takes the field away.
      e.preventDefault(); const go = e.key === 'Tab' ? (e.shiftKey ? -1 : 1) : 0; if (go && inp.value === was) { end(); done(null, go); return; }
      const v = numIn(inp.value); if (Number.isNaN(v)) { inp.classList.add('bad'); inp.title = NOTNUM + ' Esc leaves it.'; const el = stEl(); if (el && !prior) prior = [el.innerHTML, el.className]; say(NOTNUM, 'err'); return; } over = true; removeEventListener('mousedown', out, true); removeEventListener('resize', sized); prior = null; inp.readOnly = true; giveBack(); done(v, go); });
    inp.addEventListener('input', () => { if (inp.classList.contains('bad')) { inp.classList.remove('bad'); unsay(); } });      // (typed again: it is not known to be wrong any more)
    inp.addEventListener('blur', e => { if (!over && !inMenu(e.relatedTarget)) { end(); done(null); } }); for (const t of ['mousedown', 'click', 'dblclick']) inp.addEventListener(t, e => e.stopPropagation());
    return inp;
  }
  function paneToggle(m, at) {
    const k = ukey(m.key); if (panes.has(k)) { paneShut(k); return; }
    if (!m.hub) { say(m.arr.name + ' is not in hub memory (a cog\'s own): its pane cannot be opened yet.', 'err'); return; }
    const el = document.createElement('div'); el.className = 'arr-pane'; const cols = m.hub.size === 4 ? 4 : 8, rows = Math.ceil(m.arr.count / cols);
    el.innerHTML = `<div class="arr-head"><b></b><span class="arr-n"></span><button class="arr-hex" type="button" aria-pressed="false" title="Show the elements in hex, or in decimal. The box over the array's name goes with it">hex</button><i class="arr-x" role="button" tabindex="0" aria-label="Shut" title="Shut this pane">\u00d7</i></div><div class="arr-body" tabindex="0"><div class="arr-space"></div></div><div class="arr-txt" hidden></div><div class="arr-foot" title="Click an element (or press Enter in the table), type its new value: Enter writes it; Tab writes it and goes to the next one, Shift+Tab to the one before; Esc or a press elsewhere leaves it. The wheel moves a page, with Shift two rows">click to write \u00b7 Tab: next</div>`;
    el.querySelector('b').textContent = m.arr.name; const body = el.querySelector('.arr-body'), space = el.querySelector('.arr-space');
    body.style.height = Math.min(rows, 12) * ROWH + 'px'; space.style.height = rows * ROWH + 'px'; body.style.overflowY = rows > 12 ? 'scroll' : 'hidden';      // (the bar's width is then part of the pane's own width)
    const P = { el, body, space, key: k, run: runOf(), name: m.arr.name, count: m.arr.count, addr: m.hub.addr, size: m.hub.size, base: m.base || 'dec', cols, rows, vals: new Map(), lit: new Map(), hold: new Map(), edit: -1, cw: 0, cwBase: '' };
    el.querySelector('.arr-n').textContent = `[${P.count}] ${{ 1: 'byte', 2: 'word', 4: 'long' }[P.size]} \u00b7 hub $${P.addr.toString(16).toUpperCase().padStart(4, '0')}`;
    document.body.appendChild(el); const W = el.offsetWidth || 300, H = el.offsetHeight || 200;
    // (to the right of the box, clear of the lines under it.) (lane 2, rule M: SEVERAL PANES AT ONCE - each opened 40 px under the one before and lay over half of
    // it, its cells behind the next pane's.) A pane opens CLEAR OF THE PANES THAT ARE OPEN: under or beside the one it would cover; with no room left, a step down
    // and right of the last, so that every head stays in sight. And a press on a pane brings it to the front (front).
    { const cl = x => Math.max(4, Math.min(innerWidth - W - 8, x)), ct = y => Math.max(4, Math.min(innerHeight - H - 8, y)), others = [...panes.values()].map(Q => Q.el.getBoundingClientRect());
      const hit = (l, t) => others.some(r => l < r.right + 6 && l + W + 6 > r.left && t < r.bottom + 6 && t + H + 6 > r.top), fits = (l, t) => l >= 4 && t >= 4 && l + W <= innerWidth - 8 && t + H <= innerHeight - 8;
      let l = cl((at ? at.x : 200) + 150), t = ct((at ? at.y : 200) + 16);
      if (hit(l, t)) { const c = []; for (const r of others) c.push([l, r.bottom + 6], [r.left, r.bottom + 6], [r.right + 6, t], [r.right + 6, r.top], [r.left - W - 6, r.top], [l, r.top - H - 6]);
        const free = c.find(([x, y]) => fits(x, y) && !hit(x, y)), last = others[others.length - 1]; [l, t] = free || [cl(last.left + 24), ct(last.top + 28)]; }
      el.style.left = Math.round(l) + 'px'; el.style.top = Math.round(t) + 'px'; }
    el.addEventListener('mousedown', () => front(k), true);
    { const x = el.querySelector('.arr-x'), shut = () => { paneShut(k); again(); }; x.addEventListener('click', shut); x.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); shut(); } }); }      // (lane 2, rule J: it had a tab stop and no key)
    // (v260-pre32; Chip, 24 Dec 2026: "there needs to be a way to see the values in hex. not just decimal." - a click on the box's numbers did it, and nothing in the
    // pane said so) hex: the array's base, for its box and its pane alike, kept as a click on the box keeps it; the pane shows it at once, Values on or off
    { const b = el.querySelector('.arr-hex'); b.addEventListener('mousedown', e => e.preventDefault()); b.addEventListener('click', () => { if (P.edit >= 0) return; const text = P.base === 'hex' && P.was === 'str', to = P.base === 'hex' ? (text ? 'str' : 'dec') : 'hex'; if (to === 'hex') P.was = P.base; if (text && !m.tag) { userBase.delete(k); saveBase(); /* (an array that holds text: its box is the text again) */ } else if (m.tag) { if (to === m.tag || text) sessFlip.delete(k); else sessFlip.set(k, to); } else { userBase.delete(k); userBase.set(k, to); saveBase(); } P.base = to; paneDraw(P); if (on) again(); }); }
    body.addEventListener('scroll', () => { paneDraw(P); again(); }, { passive: true });
    const head = el.querySelector('.arr-head'); head.addEventListener('mousedown', e => { if (e.target.closest('.arr-x, .arr-hex')) return; e.preventDefault(); const r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      const mv = ev => { el.style.left = Math.max(0, Math.min(innerWidth - 40, ev.clientX - dx)) + 'px'; el.style.top = Math.max(0, Math.min(innerHeight - 24, ev.clientY - dy)) + 'px'; }, up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); };
      addEventListener('mousemove', mv); addEventListener('mouseup', up); });
    // (v260-pre33; Chip, 24 Dec 2026: "clicking is really hit or miss in this window ... If I click in one of those boxes, it should immediately go into edit mode") ON THE PRESS, NOT THE CLICK: the cells are drawn anew at every reading, and a click whose press and release fell on two drawings of a cell never came. A press on another cell while one is open leaves that one and opens this.
    // (lane 2, rule B: A ROW IS PRESSED ANYWHERE ALONG ITS WIDTH - the 2 px between two cells, and the index at a row's start, opened nothing.) A press in a row that
    // is on no cell is the nearest cell's.
    body.addEventListener('mousedown', e => { if (e.button !== 0 || (e.target.closest && e.target.closest('input'))) return; let c = e.target.closest && e.target.closest('.arr-v');
      if (!c) { const row = e.target.closest && e.target.closest('.arr-row'); let bd = 1e9; for (const o of (row && row._c) || []) { const r = o.getBoundingClientRect(), d = Math.max(r.left - e.clientX, e.clientX - r.right, 0); if (d < bd) { bd = d; c = o; } } }
      if (!c) return; const i = +c.dataset.i; e.preventDefault();
      if (P.edit >= 0) { const f = P.space.querySelector('input'); if (f) f.blur(); if (P.edit >= 0) return; } if (!P.vals.has(i)) return;
      paneEdit(P, i); });
    // (lane 2, rule J: THE KEYBOARD WORKS ALONE) Enter (or F2) in the table opens an element - the one last written, or the first in view; Tab goes on from there
    body.addEventListener('keydown', e => { if (e.target !== body || (e.key !== 'Enter' && e.key !== 'F2')) return; e.preventDefault(); const [r0, r1] = paneSpan(P), a = r0 * P.cols, b = Math.min(P.count, (r1 - 1) * P.cols); paneEdit(P, P.last >= a && P.last < b ? P.last : a); });
    // (the style guide, 4: THE WHEEL over a table of memory moves A PAGE a notch, with Shift one row - as the Memory windows)
    body.addEventListener('wheel', e => { const d = e.deltaY || e.deltaX; if (!d) return; e.preventDefault();
      body.scrollTop = Math.round(body.scrollTop / ROWH) * ROWH + Math.sign(d) * (e.shiftKey ? 1 : Math.max(1, Math.floor(body.clientHeight / ROWH))) * ROWH; }, { passive: false });      // (v267-pre9; Chip, 30 Dec 2026: "For the array pane Shift-wheel, one row." - it was two; a Memory window is one)
    panes.set(k, P); front(k); paneDraw(P); if (!on) paneLoop();
  }
  // the pane pressed (or just opened) is over the others
  function front(k) { for (const [key, Q] of panes) { const z = key === k ? '' : '59'; if (Q.el.style.zIndex !== z) Q.el.style.zIndex = z; } }
  // (v260-pre31) the field over element i. WHAT IS WRITTEN SHOWS AT ONCE and stays until a reading that was begun after the write says what is there: the pane went back
  // to the old number for as long as a reading takes (on a real P1, over the wire, long enough to look as if nothing had been written)
  async function paneEdit(P, i) {
    if (P.edit >= 0 || i < 0 || i >= P.count || !panes.has(P.key)) return; const y = Math.floor(i / P.cols) * ROWH, B = P.body;
    if (y < B.scrollTop) B.scrollTop = y; else if (y + ROWH > B.scrollTop + B.clientHeight) B.scrollTop = y + ROWH - B.clientHeight;
    paneDraw(P); for (let n = 0; !P.vals.has(i) && n < 40; n++) { await new Promise(r => setTimeout(r, 50)); if (P.edit >= 0 || !panes.has(P.key)) return; } if (!P.vals.has(i)) return; paneDraw(P);
    const c = P.space.querySelector(`.arr-v[data-i="${i}"]`); if (!c) return; P.edit = i; P.last = i; const was = c.textContent; c.textContent = ''; c._t = null;
    field(c, was, '', (v, go) => { P.edit = -1; if (v !== null) paneWrite(P, i, v); paneDraw(P); if (go) paneEdit(P, i + go); });
  }
  async function paneWrite(P, i, v) {
    const n = P.size === 4 ? v | 0 : (v & (P.size === 1 ? 0xFF : 0xFFFF)) >>> 0, h = { v: n, no: Infinity }; P.vals.set(i, n); P.hold.set(i, h);
    const ok = await write(P.addr + i * P.size, P.size, v, `${P.name}[${i}]`); if (!ok) { if (P.hold.get(i) === h) P.hold.delete(i); } else h.no = readNo; if (on) again(); else paneLoop();
  }
  // (Values off: a pane opened from a name's menu is read by itself, a few times a second - with Values on it is read with the boxes)
  let loopT = 0, loopBusy = false; const paneLoop = () => { clearTimeout(loopT); if (!loopBusy) loopT = setTimeout(async () => { if (on || !panes.size) return; loopBusy = true; const no = ++readNo; let pv = null; try { pv = await src().read(snap => paneRead(snap)); } catch (e) { pv = null; } loopBusy = false; if (Array.isArray(pv) && !on) paneShow(pv, no); else if (pv === null && !on && !inRun()) paneShut();      /* (nothing runs any more: as with Values on) */ if (!on && panes.size) paneLoop(); }, 250); };
  function paneShut(k) { for (const [key, P] of [...panes]) if (k === undefined || key === k) { const had = P.el.contains(document.activeElement); P.el.remove(); panes.delete(key); if (had) { try { ed.focus(); } catch (e) {} } } }      // (the keyboard was in the pane: it goes to the code, not to nowhere)
  const paneSpan = P => { const r0 = Math.max(0, Math.floor(P.body.scrollTop / ROWH)), r1 = Math.min(P.rows, r0 + Math.ceil((P.body.clientHeight || 12 * ROWH) / ROWH) + 1); return [r0, r1]; };
  // (in a reading) the elements in view of every pane, from the snapshot's hub memory
  function paneRead(snap) { const out = []; { const now = runOf(); for (const P of [...panes.values()]) if (P.run !== now) paneShut(P.key); }      // (v260-pre33) a pane is of the run it was opened in: after a new build its array may lie elsewhere - it would show, and write, another variable's memory
    for (const P of panes.values()) { const [r0, r1] = paneSpan(P), v = new Map();
    for (let i = r0 * P.cols; i < Math.min(P.count, r1 * P.cols); i++) { let x = 0, ok = true; for (let j = P.size - 1; j >= 0; j--) { const b = hubByte(snap, P.addr + i * P.size + j); if (b === undefined) { ok = false; break; } x = x * 256 + b; } if (ok) v.set(i, P.size === 4 ? x | 0 : x); }
    out.push([P.key, v]); } return out; }
  function paneShow(pv, no = Infinity) { const now = performance.now(); for (const [k, v] of pv) { const P = panes.get(k); if (!P) continue; for (const [i, x] of v) {
      const h = P.hold.get(i); if (h) { if (no <= h.no) continue; P.hold.delete(i); if (x !== h.v) say(`${P.name}[${i}] was set to ${h.v}, and the program has changed it since: it is ${x} now.`); }      // (a reading begun before the write was done says nothing of it)
      if (P.vals.has(i) && P.vals.get(i) !== x) P.lit.set(i, now); P.vals.set(i, x); } paneDraw(P); } }
  // (lane 2, rule G: NOTHING FLICKERS - the pane took every row away and wrote it anew at every reading, some six times a second: 182 changes of the page in 4 s
  // with the program paused, a cell's hover hint gone as it came, and nothing drawn at all while a field was open.) THE ROWS ARE MENDED IN PLACE: a row is made when
  // it comes into view and taken away when it leaves; a cell is written only when its text or its light has changed (c._t, c._lit); the cell being typed in is left alone.
  function paneDraw(P) {
    const [r0, r1] = paneSpan(P), now = performance.now(), iw = String(P.count - 1).length, esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    let cw = 3; const txt = new Map(); for (let i = r0 * P.cols; i < Math.min(P.count, r1 * P.cols); i++) { const x = P.vals.get(i), t = x === undefined ? '\u2013' : inBase(String(x), P.base, P.size); txt.set(i, t); if (t.length > cw) cw = t.length; }
    if (cw > P.cw || P.cwBase !== P.base) { P.cw = cw; P.cwBase = P.base; P.el.style.setProperty('--cell', cw + 'ch'); let z = P.space.querySelector('.arr-size'); if (!z) { z = document.createElement('div'); z.className = 'arr-row arr-size'; z.innerHTML = `<i>${'\u2007'.repeat(iw)}</i>` + '<span class="arr-v"></span>'.repeat(Math.min(P.cols, P.count)); P.space.prepend(z); } }      // (as wide as its widest element has been in this base)
    const R = P.rowEls || (P.rowEls = new Map()), er = P.edit >= 0 ? Math.floor(P.edit / P.cols) : -1;
    for (const [r, el] of [...R]) if ((r < r0 || r >= r1) && r !== er) { el.remove(); R.delete(r); }
    for (let r = r0; r < r1; r++) { let el = R.get(r);
      if (!el) { el = document.createElement('div'); el.className = 'arr-row'; el.style.top = r * ROWH + 'px'; let h = `<i>${String(r * P.cols).padStart(iw, '\u2007')}</i>`;
        for (let i = r * P.cols; i < Math.min(P.count, (r + 1) * P.cols); i++) h += `<span class="arr-v" data-i="${i}" title="${esc(P.name)}[${i}] \u00b7 click: change it"></span>`;
        for (let i = P.count; i < (r + 1) * P.cols && r > 0; i++) h += '<span class="arr-v arr-pad"></span>';      // (lane 2, the style guide's 4: FIXED COLUMNS - the last row of 20 words has four: they were spread over the row's whole width, under no column of the rows above)
        el.innerHTML = h; el._c = [...el.querySelectorAll('.arr-v[data-i]')]; P.space.appendChild(el); R.set(r, el); }
      for (const c of el._c) { const i = +c.dataset.i; if (i === P.edit) continue; const t = txt.get(i), lit = now - (P.lit.get(i) || -1e9) < 700; if (t !== undefined && c._t !== t) { c.textContent = t; c._t = t; } if (!!c._lit !== lit) { c.classList.toggle('lit', lit); c._lit = lit; } } }
    if (P.el.dataset.base !== P.base) P.el.dataset.base = P.base; { const b = P.el.querySelector('.arr-hex'), h = P.base === 'hex'; if (b.classList.contains('on') !== h) { b.classList.toggle('on', h); b.setAttribute('aria-pressed', h ? 'true' : 'false'); } }
    if (P.size === 1) { const T = P.el.querySelector('.arr-txt'); let t = '', any = false; for (let i = r0 * P.cols; i < Math.min(P.count, r1 * P.cols); i++) { const x = P.vals.get(i); if (x === undefined) break; const u = x & 255; if (u >= 32 && u < 127) { t += String.fromCharCode(u); any = true; } else t += '\u00b7'; }
      if (T) { const show = any ? 'as text: ' + t : ''; if (T.textContent !== show) T.textContent = show; if (T.hidden !== !any && !P.txtSet) { T.hidden = !any; P.txtSet = true; } } }      // (shown or not is settled at the pane's first reading: it does not come and go)
  }
  // (with a reading's marks) each array's box knows whether its pane is open, and a pane takes its box's base
  function paneMarks(marks) { if (!marks || !marks.lines) return; for (const list of marks.lines.values()) for (const k of list) if (k.arr && k.key) { const P = panes.get(ukey(k.key)); k.arr.open = !!P; if (P && k.base && P.base !== k.base) P.base = k.base; } }
  // (v260-pre9; Chip, 22 Dec 2026, of the Memory window's box: "make it so the values being edited are aligned with the characters of the neighboring
  // values, and the box is placed cleanly" ... "There were probably several places where this was going on.") THE FIELD OVER A VALUES BOX: it begins
  // 4 px left of the box's own digits (its 1 px border and 3 px padding put what is typed on the columns the value had - past the cog's tag of a
  // local), ends at the box's right edge, is as high as the box and types in the box's own font (it had another, and began at the box's edge).
  // (v260-pre39) over ONE cog's value of a box of several it ends where the next cog's tag begins: the other values stay in sight
  const overBox = (q, m, r, cog) => { const P = partOf(m, cog), j = P && m.parts ? Math.max(0, m.parts.indexOf(P)) : 0, tx = q.txs && q.txs[j] !== undefined ? q.txs[j] : q.x + 4, h = Math.round(q.h || 15), end = q.pxs && q.pxs[j + 1] !== undefined ? q.pxs[j + 1] - 1 : q.x + q.w + 1;
    return { host: `left:${(r.left + tx - 4).toFixed(2)}px;top:${Math.round(r.top + q.y)}px;--w:${Math.max(24, Math.round(end - tx + 4))}px;--h:${h}px`, css: (q.font ? `font:${q.font};` : '') + `line-height:${h - 2}px;padding:0 3px;` }; };
  // a DOUBLE click on a single variable's box: a field over it
  let boxEdit = false;
  ed.scroller.addEventListener('dblclick', e => { if (!on || boxEdit) return; const r = ed.scroller.getBoundingClientRect(), q = ed._valueAt(e.clientX - r.left, e.clientY - r.top); if (!q || !q.k) return;
    e.preventDefault(); e.stopPropagation(); const m = q.k; clearTimeout(flipT);
    if (m.arr) { if (!panes.has(ukey(m.key))) { paneToggle(m, { x: e.clientX, y: e.clientY }); again(); } return; }
    const cog = cogAt(q, e.clientX - r.left), H = hubOf(m, cog); if (!H) { say(m.parts && m.parts.length > 1 && m.parts.some(p => p.hub) ? 'Each cog in this method has its own: stop the cog you mean, then write it.' : 'Only a variable in hub memory can be written here (VAR, DAT, a method\'s parameters, results and locals) - not a cog\'s own register.', 'err'); return; }
    boxEdit = true; const host = document.createElement('div'); host.className = 'val-edit'; const G = overBox(q, m, r, cog); host.style.cssText = G.host; document.body.appendChild(host);
    field(host, String((partOf(m, cog) || m).text).replace(/^.*\u2192/, ''), G.css, async v => { if (v !== null && await write(H.addr, H.size, v, String((m.full && m.full.title || '').split(/[\s\[=]/)[0] || 'the variable'), H.sreg)) await shown(); boxEdit = false; host.remove(); });      // (v260-pre31: the field, with what was typed, stays until its box has the new value)
  }, true);
  ed.on('change', () => { if (!on) return; if (!inRun()) spread(false); if (ed.valueMarks && ed.valueMarks.lines) ed.setValueMarks(null); memo = new Map(); lastClock = null; bases = null; tags = null; clearTimeout(timer); timer = setTimeout(refresh, 40); });
  // (v228-pre6) THE AI'S HANDS ON VALUES - item (7) of the list after v227 (Chip: "Does the AI hook now inform on all these new
  // features?" - it told of them; no action worked them). The `values` action of live_p2 and of real_board comes here:
  //   on: true | false     the mode, as the Values button            line: N        bring that line into view first
  //   hide_cogs / show_cogs: [n, ...]   the cogs' chips               flip: [{ name, line }]  a box clicked: decimal <-> hex
  // -> what the boxes on screen show: { on, file, running, lines: { "12": [{ name, value, base, changed, cogs: [{ cog, value }],
  //    unreadable }] }, cogs_shown, cogs_hidden } - or note: why there are none.
  async function ai(a = {}) {
    const sleep = ms => new Promise(r => setTimeout(r, ms)), cogList = L => (Array.isArray(L) ? L : L === undefined ? [] : [L]).map(c => c | 0).filter(c => c >= 0 && c < 8);
    if (a.on !== undefined) set(!!a.on);
    if (!on) return { on: false, note: 'Values is off. values { on: true } turns it on - the Values button by Restart / Run / Clock (on a real P1: on the debugger\'s bar)' };
    if (a.line) { const l = Math.max(0, Math.min(ed.buf.lineCount - 1, (a.line | 0) - 1)); ed.scroller.scrollTop = Math.max(0, ed.tops[l] - ed.scroller.clientHeight / 3); }
    const hide = cogList(a.hide_cogs), show = cogList(a.show_cogs);
    if (hide.length || show.length) { for (const c of hide) offCogs.add(c); for (const c of show) offCogs.delete(c); try { localStorage.setItem('spin2.valOffCogs', JSON.stringify([...offCogs])); } catch (e) {} chipKey = '?'; chips([...offCogs]); }
    // (v229-pre1) A READING OF ITS OWN: one that was under way when the call came is waited out (it began before - on the QuickStart
    // the values right after a step were one reading old), and while the reader says more is coming (a real P1's registers come
    // in an exchange of their own: `again`) it is read again - the first look at a stopped PASM cog showed dashes
    const look = async () => { for (let w = 0; busy && w < 250; w++) await sleep(20); ed.setValueMarks(null);
      // (v229-pre3) THE LOOK ANSWERS ONLY WITH A READING OF ITS OWN. refresh() says what it did: 'busy' (the timer's own reading is
      // under way), 'skip' (the real P1 is in a step, a first sample, a stop being settled: the boxes stay), 'none' (nothing to
      // show), true (boxes set, more coming) or false (boxes set). On the QuickStart the look after a PASM step came back with a
      // reading the timer had made in between (acc 0 beside where's acc 1) - while Values took its first samples every call of
      // the look's own was skipped. And "more coming" is ALWAYS true with CNT or INA on screen (they move at every reading), so
      // that is not waited out: the first reading of its own fills the reader's cache, the second shows it.
      let own = 0;
      for (let none = 0, skips = 0, held = 0; own < 2; ) { const r = await refresh();
        if (r === 'busy') { if (held++ > 400) break; await sleep(20); continue; }
        if (r === 'skip') { if (skips++ > 80) break; await sleep(60); continue; }
        if (r !== true && r !== false) { if ((ed.valueMarks && ed.valueMarks.note) || none++ >= 14) break; await sleep(150); continue; }
        own++; if (r !== true) break; await sleep(30); }
      return ed.valueMarks; };
    let m = await look();
    const flips = Array.isArray(a.flip) ? a.flip : a.flip ? [a.flip] : [], notFound = [];
    if (flips.length && m && m.lines) {
      for (const f of flips) { const nm = String((f && f.name) || f || '').toLowerCase(); let hit = null;
        for (const [l, arr] of m.lines) { if (f && f.line && l !== (f.line | 0) - 1) continue; hit = arr.find(k => k.key && (ed.buf.lines[l] || '').slice(k.s, k.e).toLowerCase() === nm); if (hit) break; }
        if (hit) flip(hit); else notFound.push(nm); }
      m = await look();
    }
    // (v231-pre5) THE AI WRITES AS THE PERSON DOES - set: [{ name, line, value, index }]: the variable under that box is written where the
    // readings come from (the Virtual chip's memory; the real P1's hub memory by its kernel, or a stopped Spin cog's own register by the
    // cog itself) - a hub variable (VAR, DAT), an array's element (index), a register of a stopped Spin cog, outa[4..7] as its bits
    const sets = Array.isArray(a.set) ? a.set : a.set ? [a.set] : [], wrote = [];
    if (sets.length && m && m.lines) {
      for (const f of sets) { const nm = String((f && f.name) || '').toLowerCase(), v = f && typeof f.value === 'number' ? f.value : numIn(f && f.value); let hit = null;
        for (const [l, arr] of m.lines) { if (f && f.line && l !== (f.line | 0) - 1) continue; hit = arr.find(k => k.key && (ed.buf.lines[l] || '').slice(k.s, k.e).toLowerCase() === nm); if (hit) break; }
        const res = { name: nm }; wrote.push(res);
        if (!hit) { res.error = 'no box of that name is on screen (line: N brings a line into view; set acts on a box that is shown)'; continue; }
        if (Number.isNaN(v)) { res.error = 'value: a number, or text as "-5", "$1F", "%1010"'; continue; }
        const H = hubOf(hit); if (!H) { res.error = 'only a variable in hub memory (VAR, DAT, a method\'s parameter, result or local while a cog is in it), an array\'s element, or a stopped Spin cog\'s own register on a real P1 can be written here - not a PASM cog\'s register'; continue; }
        if (hit.arr) { const i = f.index === undefined ? -1 : f.index | 0; if (i < 0 || i >= hit.arr.count) { res.error = `an array of ${hit.arr.count}: give index 0..${hit.arr.count - 1}`; continue; } res.index = i; res.ok = await write(H.addr + i * H.size, H.size, v, `${hit.arr.name}[${i}]`); }
        else res.ok = await write(H.addr, H.size, v, nm, H.sreg);
        if (!res.ok) res.error = 'not written (nothing runs, or the cog is no longer stopped)'; }
      m = await look();
    }
    if (!m || !m.lines) return { on: true, note: (m && m.note) || 'no values are shown: nothing runs, or the text shown is not the program that runs (start it, or debug it on the board)' };
    const lines = {}; let first = Infinity, last = -1;
    for (const [l, arr] of [...m.lines].sort((x, y) => x[0] - y[0])) { first = Math.min(first, l); last = Math.max(last, l);
      lines[l + 1] = arr.map(k => ({ name: (ed.buf.lines[l] || '').slice(k.s, k.e), value: k.parts ? undefined : k.dot ? undefined : k.text, base: k.dot ? undefined : k.base || undefined, changed: k.dir > 0 ? 'up' : k.dir < 0 ? 'down' : undefined,
        cogs: k.parts ? k.parts.map(p => ({ cog: p.cog, value: p.text })) : undefined, tag: k.tag || undefined, array: k.arr ? k.arr.count : undefined, writable: hubOf(k) ? true : undefined, unreadable: k.dot ? 'no cog is in its method now (a dash in a gray box)' : undefined })); }
    let file = ''; try { file = src().file(); } catch (e) {}
    const seen = [...document.querySelectorAll('#values-cogs .val-cog, #p1d-values-cogs .val-cog')].map(c => +c.dataset.cog), shown = [...new Set(seen.filter(c => !offCogs.has(c)))].sort((x, y) => x - y);
    return { on: true, file, running: !!m.running, lines, from_line: last >= 0 ? first + 1 : undefined, to_line: last >= 0 ? last + 1 : undefined, cogs_shown: shown.length ? shown : undefined, cogs_hidden: offCogs.size ? [...offCogs].sort((x, y) => x - y) : undefined,
      not_flipped: notFound.length ? notFound : undefined, set: wrote.length ? wrote : undefined, note: 'the boxes over the names ON SCREEN, as the person sees them (a value per cog for a name each cog has its own of); line: N brings another part of the file into view' };
  }
  // ── (v260-pre7; rogloh, Parallax forum, 22 Dec 2026) THE MEMORY WINDOW'S NAMES, THE POINTERS' CLICK, A NAME'S RIGHT-CLICK MENU ──
  // window.spin2memNames: for the Memory window's cog while it is stopped in Spin, which hub bytes are a parameter, a result, a local or a VAR
  // variable (each chip's own list: src().names - DebugView.names / P1DebugView.names). The window asks as it draws (want: true when there are
  // names); a new moment (its view's time) is read once, off the draw, and the window is drawn again when the names differ.
  const MN = { key: '', sig: '', by: new Map(), list: [], busy: false, at: 0 };
  const mnSrc = real => (real ? window.spin2p1dbg && window.spin2p1dbg.values : vp2.values);
  window.spin2memNames = {
    want(v) { const key = (v.real ? 'r' : 'v') + ':' + v.cog + ':' + v.t, now = performance.now();
      if (key !== MN.key && !MN.busy && now - MN.at > (v.real ? 1500 : 250)) { MN.busy = true; MN.at = now; const s = mnSrc(v.real);
        Promise.resolve().then(async () => { let list = null; try { if (s && s.names && s.read) list = await s.read(snap => (snap && !snap.running ? datNames(snap, s.names(snap, v.cog)) : [])); } catch (e) { list = null; }
          MN.busy = false; if (!Array.isArray(list)) return;
          // (v268-pre14; Chip, 31 Dec 2026: "In the memory window, all the names of variables should be the same colors as their symbols.") each name's ink:
          // the colour the symbol has in the code (inkOf) - the names at the right of the bytes are written in it (src/p1win.js hubBytes)
          for (const e of list) { try { e.ink = inkOfEntry(e); } catch (err) { e.ink = ''; } }                     // (a reading that could not be made now - the real P1 in a step: what was known stays)
          const by = new Map(); for (const e of list) for (let i = 0, n = Math.min(e.size * e.count, 8192); i < n; i++) if (!by.has(e.addr + i)) by.set(e.addr + i, { e, i });
          const sig = list.map(e => e.addr + ':' + e.size + ':' + e.count + ':' + e.name).join('|'), ch = sig !== MN.sig; MN.key = key; MN.sig = sig; MN.by = by; MN.list = list;
          if (ch && window.spin2sys) { window.spin2sys.redraw('mem'); window.spin2sys.redraw('p1mem'); } }); }
      return MN.by.size > 0; },
    at: a => MN.by.get(a) || null, get list() { return MN.list; },
    // (v268; items 3 and 7 of the list of 31 Dec 2026) THE NAMES OF A COG'S REGISTERS, for the Memory window on a cog's registers: regs(v) -> a Map
    // register -> { name, ink } of the PASM program that cog runs (each chip's own list: src().regNames), or null. The window writes a named register
    // in its symbol's colour and names it in its hover - the hub's named variables have had that; a cog's registers had a colour only while marked,
    // and the Virtual P2's hover named only the chip's own registers. Asked as the window draws; read off the draw; the window is drawn again when
    // the names differ.
    regs(v) { if (!v || v.space !== 'cog') return null; const who = (v.real ? 'r' : 'v') + ':' + v.cog, key = who + ':' + v.t, now = performance.now();
      if (key !== RN.key && !RN.busy && (who !== RN.asked || now - RN.at > 2000)) { RN.asked = who;      // (a program's names do not change as it runs: a new cog at once, the same one every two seconds - a cog may be started anew with other code)
        RN.busy = true; RN.at = now; const s = mnSrc(v.real);
        Promise.resolve().then(async () => { let got = null; try { if (s && s.regNames && s.read) got = await s.read(snap => s.regNames(snap, v.cog)); } catch (e) { got = null; }
          RN.busy = false; const by = new Map(); if (got && got.names) for (const k of Object.keys(got.names)) { const nm = got.names[k]; if (nm === undefined || nm === null || nm === '') continue; let ink = ''; try { ink = inkOfEntry({ name: String(nm).split(',')[0].trim(), kind: 'DAT', file: got.file }); } catch (e) {} by.set(+k, { name: String(nm), ink }); }
          const sig = who + '|' + [...by].map(([a, x]) => a + ':' + x.name + ':' + x.ink).join('|'), ch = sig !== RN.sig; RN.key = key; RN.sig = sig; RN.who = who; RN.by = by;
          if (ch && window.spin2sys) { window.spin2sys.redraw('mem'); window.spin2sys.redraw('p1mem'); } }); }
      return RN.who === who && RN.by.size ? RN.by : null; } };
  const RN = { key: '', sig: '', who: '', asked: '', by: new Map(), busy: false, at: 0 };
  // PBASE / VBASE / DBASE in a cog's panel: the Memory window at that address
  // (v268-pre13; Chip: "could you make the color of the bytes that shimmer the same color as the symbol? ... It would need to work for right-clicks
  // \"Show in memory\" and clicks in the debugger windows. Needs to work for all three types (virtuals and real p1).") ink: the colour the symbol has in
  // the code (editor.symbolColor) - the marked bytes are written in it. inkOf(name): by its name, nearest to the line the cog stands at.
  const inkOf = (name, line, ch) => { try { const nm = String(name || '').trim().replace(/[\[(].*$/, '').replace(/^[@#]+/, ''); return ed.symbolColor ? ed.symbolColor(nm, line, ch, Number.isInteger(ed.debugLine) && ed.debugLine > 0 ? ed.debugLine - 1 : undefined) : ''; } catch (e) { return ''; } };
  // (v268; item 9) a Memory name's ink: by WHAT IT IS (its kind) and IN ITS OWN FILE - the open file's tokens, or the other file's text lexed for it
  const sameFile = (a, b) => { const n = x => String(x || '').toLowerCase().replace(/\\/g, '/').split('/').pop().replace(/\.spin2?$/, ''); return !a || !b || n(a) === n(b); };
  const inkOfEntry = e => { if (!ed.symbolColor) return ''; const nm = String(e.name || '').replace(/[\[(].*$/, ''), near = Number.isInteger(e.line) ? e.line - 1 : Number.isInteger(ed.debugLine) && ed.debugLine > 0 ? ed.debugLine - 1 : undefined;
    if (sameFile(e.file, src().file())) return ed.symbolColor(nm, undefined, undefined, near, { kind: e.kind });
    let text = null; try { text = window.spin2project && window.spin2project.textOf ? window.spin2project.textOf(e.file) : null; if (text === null) { const B = src().last && src().last(), S = B && B.sources, k = S && Object.keys(S).find(x => sameFile(x, e.file)); if (k) text = typeof S[k] === 'string' ? S[k] : new TextDecoder('latin1').decode(S[k]); } } catch (err) {}
    return typeof text === 'string' ? ed.symbolColor(nm, undefined, undefined, near, { kind: e.kind, text }) : ''; };
  // (v268; item 6) THE OPEN FILE'S DAT VARIABLES ARE NAMES OF THE MEMORY WINDOW TOO: each labelled BYTE / WORD / LONG line of its DAT blocks, at its place
  // in hub memory (dataPlace - the same on the Virtual P2, the Virtual P1 and the real P1), as wide as the line's elements of one size. Only locals,
  // parameters, results and VAR were named: a DAT variable had no tint, no name at the right and no colour. One that a name before it covers is left.
  const datNames = (snap, list) => { const out = Array.isArray(list) ? list : []; try { const file = src().file(), had = new Set(); for (const e of out) for (let i = 0, n = Math.min(e.size * e.count, 4096); i < n; i++) had.add(e.addr + i);
      const of = String(file || '').replace(/^.*[\\/]/, '').replace(/\.spin2?$/i, ''); let made = 0;
      for (let i = 0; i < ed.buf.lines.length && made < 400; i++) { const L = ed.lex[i]; if (!L || L.block !== 'dat') continue; const text = ed.buf.lines[i], dl = dataLine(text); if (!dl || !dl.label || dl.dir === 'RES' || dl.dir === 'FILE' || !dl.items.length || dl.items[0].file) continue;
        const place = dataPlace(snap, file, i, false); if (!place) continue; const it0 = dl.items[0], w = place.where(it0.off); if (!w || !(w.hub >= 0)) continue;
        const count = dl.items.every(x => !x.file && x.size === it0.size) ? dl.items.reduce((n, x) => n + (x.count || 1), 0) : it0.count || 1; if (had.has(w.hub)) continue;
        out.push({ addr: w.hub, size: it0.size, count: Math.max(1, count), name: text.slice(dl.label.s, dl.label.e), kind: 'DAT', of, depth: 0, file, line: i + 1 }); made++; } } catch (err) {}
    return out; };
  const regOfName = async (name, cog) => { const s = src(); if (!s) return null; if (s.regOf) { try { return s.regOf(name, cog) || null; } catch (e) { return null; } }      /* (the real P1: its session knows each PASM program's lines) */
    if (!s.read) return null; const want = String(name || '').toLowerCase(); let line = -1, n = 1, nb = 0, res = false; if (!want) return null;
    for (let i = 0; i < ed.buf.lines.length; i++) { const L = ed.lex[i]; if (!L || L.block !== 'dat') continue; const text = ed.buf.lines[i], dl = dataLine(text);
      const lab = dl && dl.label ? text.slice(dl.label.s, dl.label.e) : (/^(?:DAT\s+)?([A-Za-z_][\w]*)\s+\S/i.exec(text.replace(/'.*$/, '')) || [])[1];
      if (!lab || lab.toLowerCase() !== want || /^(dat|org|orgh|orgf|fit|long|word|byte|res|file|alignw|alignl)$/i.test(lab)) continue;
      line = i; res = !!(dl && dl.dir === 'RES'); if (dl && dl.items.length && !res) nb = dl.items.reduce((b, x) => b + (x.file ? 0 : x.size * (x.count || 1)), 0); if (dl && dl.items.length && !res) n = Math.max(1, (dl.items.reduce((b, x) => b + (x.file ? 0 : x.size * (x.count || 1)), 0) + 3) >> 2); else if (res && dl.items[0] && !dl.items[0].sym) n = Math.max(1, dl.items[0].count | 0); break; }
    if (line < 0) return null;
    try { return await s.read(snap => { const place = dataPlace(snap, s.file(), line, res, cog === null || cog === undefined ? undefined : cog); if (!place || !(place.cog >= 0)) return null; const w = place.where(0); return w && w.reg >= 0 && w.reg < 0x1F0 ? { cog: place.cog, addr: w.reg, n: Math.min(n, 64), b0: w.b | 0, nb } : null; }); } catch (e) { return null; } };
  const linkName = g => { const tr = g.tagName === 'TR' ? g : g.closest && g.closest('tr'), e = g.classList && g.classList.contains('sy-name-go') ? g : g.querySelector && g.querySelector('.sy-name-go') || (tr && tr.querySelector('td.n')); return e ? e.textContent : ''; };
  // (v269-pre1) sub: { b0, nb } - in a cog's registers, the name's own bytes: where in its first register they begin and how many (a BYTE or WORD label)
  const subOf = g => g && g.dataset && +g.dataset.memnb > 0 ? { b0: +(g.dataset.memb || 0), nb: +g.dataset.memnb } : null;
  const memGo = (cog, addr, n, space, ink, sub) => { const s = src(); try { if (s && s.memOpen && s.memOpen(cog, addr, n, space, ink || '', sub || null)) { MN.key = ''; return true; } } catch (e) {} say('The Memory window could not be opened there.', 'err'); return false; };
  document.addEventListener('click', e => { const g = e.target && e.target.closest && e.target.closest('[data-memgo]'); if (!g) return; e.preventDefault(); e.stopPropagation(); const m = e.target.closest('[data-memn]'); memGo(+g.dataset.cog, +g.dataset.memgo, m ? +m.dataset.memn : 0, g.dataset.memsp, inkOf(linkName(g)), subOf(g)); }, true);      // (v268-pre8: data-memn - how many bytes the link points to, where it knows: a pointer's long or byte; a variable's extent is the Memory window's names')
  document.addEventListener('keydown', e => { if (e.key !== 'Enter' && e.key !== ' ') return; const g = e.target && e.target.closest && e.target.closest('[data-memgo]'); if (!g) return; e.preventDefault(); const m = e.target.closest('[data-memn]'); memGo(+g.dataset.cog, +g.dataset.memgo, m ? +m.dataset.memn : 0, g.dataset.memsp, inkOf(linkName(g)), subOf(g)); });      // (v268-pre11: data-memsp - the address is a cog's register (cog) or in its LUT (lut), not in the hub)
  // A RIGHT CLICK ON A NAME IN THE PROGRAM, while its chip runs or is stopped: Change its value... (the field a double click on its box opens),
  // Show in Memory (the Memory window at its address), Copy its address. The name is read as its Values box is - whether or not Values is on -
  // so the menu says what it found: its value and where it is. Anywhere else, and with no program running, the browser's own menu comes as before.
  // (lane 2, rule J: THE KEYBOARD WORKS ALONE - the menu never had it: no arrow chose an entry, and it could be opened only with the mouse.) The menu takes the
  // keyboard when it opens (nmBack: who had it) and gives it back when it shuts; the arrows, Home and End go through its entries, Enter or the space bar chooses,
  // Esc or Tab shuts. The Menu key (or Shift+F10) in the code opens it for the name the cursor is in.
  let nmenu = null, nmBack = null, nmEnd = null; const nmShut = () => { if (nmenu) { const had = nmenu.contains(nmenu.ownerDocument.activeElement), end = nmEnd; nmenu.remove(); nmenu = null; nmEnd = null; if (had && nmBack && nmBack.isConnected) { try { nmBack.focus({ preventScroll: true }); } catch (e) {} } nmBack = null; if (end) end(had); } };      // (nmEnd: what a menu set up for its own life - a typing box's menu, below)
  // (lane 2, stage 10; the robot's batch 7, the real P1: "a right click on EACH cog's value gives the menu of that cog - cog 1: no menu ... the menu stayed after
  // Esc ... its right end: no field opened") A MENU THAT IS ASKED FOR AND COMES LATE IS NOT WANTED ANY MORE. A name's menu reads the name's value first, and on a
  // real chip that is a turn on the wire: the menu came half a second after the press - after the Esc that was to leave it, and under the second press of a double
  // click, which then opened no field. askNo counts what the hand does (a press, a key): a menu whose reading comes back after the hand has moved on is dropped.
  // And a press on a BOX reads nothing: the box's own mark is what was shown (nameMenu's `known`), so its menu is there at once on every chip.
  let askNo = 0;
  addEventListener('mousedown', e => { askNo++; if (nmenu && !nmenu.contains(e.target)) nmShut(); }, true); addEventListener('keydown', e => { if (!/^(Shift|Control|Alt|Meta)$/.test(e.key)) askNo++; if (e.key === 'Escape' && nmenu) { e.preventDefault(); e.stopPropagation(); nmShut(); } }, true); addEventListener('blur', nmShut);
  // (lane 2, the robot's walk 3006: the menu of a box stayed open when the page was made smaller, and was then under the page's lower edge.) THE PAGE'S SIZE
  // CHANGED: the menu shuts (as at a press elsewhere), and every pane is brought back onto the page; the field over a box is left the same way (field)
  addEventListener('resize', () => { nmShut(); for (const P of panes.values()) { const r = P.el.getBoundingClientRect(), l = Math.max(4, Math.min(innerWidth - r.width - 8, r.left)), t = Math.max(4, Math.min(innerHeight - r.height - 8, r.top)); if (Math.abs(l - r.left) >= 1) P.el.style.left = Math.round(l) + 'px'; if (Math.abs(t - r.top) >= 1) P.el.style.top = Math.round(t) + 'px'; } }); ed.scroller.addEventListener('scroll', nmShut, { passive: true });
  // (v260-pre30; Chip, 24 Dec 2026, a right click on the stack of "cognew(watch, @stack)": "Why does it say that stack has no value?" - the name was read as its box
  // there, which is an address.) THE MENU IS THE VARIABLE'S, wherever its name stands: after @, or a P2's pointer in brackets, it is read as the plain name
  const markAt = async (line, ch) => { let o = null; try { o = await src().read(snap => { plainName = true; try { return compute(snap, performance.now()); } finally { plainName = false; } }); } catch (e) { o = null; } const list = o && o.marks && o.marks.lines && o.marks.lines.get(line); return list ? list.find(k => k.s <= ch && ch < k.e && (k.key || k.dot || k.menu)) || null : null; };
  const hexA = a => '$' + a.toString(16).toUpperCase().padStart(a > 0xFFFF ? 5 : 4, '0');
  // what a dash stands for: a name of a method no cog is in; a cog's own register no cog can give for this line now
  const DOT = line => { const L = ed.lex[line] || {}; return L.block === 'dat' ? 'the cog that runs this cannot be read now' : 'no cog is in its method now'; };
  // THE MENU ITSELF (lane 2: one menu for a value wherever it is shown - GESTURES-1's cure 1b; nameMenu and api.menu fill it in). D: name, head (html), can and
  // why (the hover of "Change its value"), setLabel, addr (null: none), memCog, set() - what "Change its value" does.
  function showMenu(D, x, y, keys) {
    const document = D.doc || window.document, win = document.defaultView || window, innerWidth = win.innerWidth, innerHeight = win.innerHeight;      // (D.doc: a typing box's own document - a detached window's)
    nmShut(); const el = document.createElement('div'); el.className = 'name-menu bench-menu' + (D.field ? ' field-menu' : ''); el.setAttribute('role', 'menu');
    // (stage 14; tried with lanes 5's and 6's bundles merged in) A TYPING BOX'S MENU IS ALSO .field-menu: that is the name the other lanes wrote for it before the
    // engine was the one body - the Breadboard's properties take a press on '.field-menu' as not elsewhere (src/breadboard.js outside), lane 6's handler and its
    // boxes' Esc look for it (src/app.js), its rules give it the Light themes' ground (src/style.css), and lanes 5's and 6's checks find the menu by it. And an
    // entry that cannot be chosen says so both ways - disabled (the keyboard passes over it) and aria-disabled="true" (what their rules and checks read).
    const ww = !D.bare && D.watch !== undefined && window.spin2writes ? window.spin2writes.rows(D.watch, D.virtual !== false && src() === vp2.values) : null; if (ww) el.classList.add('ticks');
    const off = 'disabled aria-disabled="true"'; const addr = D.addr === undefined ? null : D.addr, reg = D.reg && D.reg.addr >= 0 ? D.reg : null, regText = reg ? '$' + ((reg.space === 'lut' ? 0x200 : 0) + reg.addr).toString(16).toUpperCase().padStart(3, '0') : '', name = D.name, tail = D.tail || [], att = t => String(t || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    // (D.bare: no name under the pointer - the tail alone. D.tail: entries of the place the name stands in - the code's Cut, Copy, Paste, Select all - under a rule.)
    el.innerHTML = (D.bare ? '' : `<div class="nm-h bench-menu-h">${D.head}</div><button data-k="set" ${D.can ? '' : off} title="${att(D.why)}">${D.setLabel || 'Change its value\u2026'}</button><button data-k="mem" ${addr !== null || reg ? '' : off} title="${reg ? 'The Memory window on the cog\'s registers, at this one' : 'The Memory window at this variable\'s address'}">Show in Memory</button><button data-k="copy" ${addr !== null || reg ? '' : off} title="${reg ? 'Its register\'s address, as text' : 'Its hub address, as text'}">Copy its address${reg ? ' (' + regText + ')' : addr !== null ? ' (' + hexA(addr) + ')' : ''}</button>` +
      // (v263) THE WRITE-WATCH'S ROWS (src/writes.js), where the menu is on something a write can be watched at (D.watch: its place; null: none - dimmed):
      // "Stop when written" and "Log when written" carry a tick when on (the View menu's: a fixed name with a tick), "Which writes..." opens the chooser
      (ww ? '<hr>' + ww.map((r, i) => `<button data-w="${i}" role="menuitemcheckbox" aria-checked="${r.on ? 'true' : 'false'}" ${r.can ? '' : off} title="${att(r.title)}">${escH(r.label)}</button>`).join('') : '')) +
      (tail.length && !D.bare ? '<hr>' : '') + tail.map((t, i) => (t.rule ? '<hr>' : `<button data-t="${i}" ${t.can === false ? off : ''} title="${att(t.title)}">${escH(t.label)}</button>`)).join('');
    document.body.appendChild(el); const mw = el.offsetWidth, mh = el.offsetHeight; el.style.left = Math.max(4, Math.min(innerWidth - mw - 6, x)) + 'px'; el.style.top = Math.max(4, Math.min(innerHeight - mh - 6, y)) + 'px'; nmenu = el;
    { const a = document.activeElement; nmBack = a && a !== document.body ? a : null; el.tabIndex = -1; const live = () => [...el.querySelectorAll('button:not(:disabled)')], f0 = live()[0];
      // (D.field: a typing box's menu opened by the mouse leaves the keyboard IN THE BOX - its selection stays lit, and a box that writes or shuts when the keyboard
      // leaves it does neither; a press on an entry does not take the keyboard either. The arrows go into the menu; any other key is the box's and the menu goes.)
      // (stage 15; lane 6: "one thing I shall need of it for the Terminal: that the keyboard may stay where it is - the pane's keys go to the board") D.keep:
      // THE KEYBOARD NEVER GOES INTO THE MENU. The arrows, Home and End move a mark along the rows (class lit: the keyboard's own outline, drawn on the row),
      // Enter or the space bar does the marked row, Esc shuts; any other key shuts the menu and is the pane's. Opened by the keyboard, the first row is marked.
      if (D.keep || (D.field && !keys)) { el.addEventListener('mousedown', e => e.preventDefault());
        let lit = -1; const light = i => { const L = live(); for (const b of el.querySelectorAll('button.lit')) b.classList.remove('lit'); lit = L.length ? ((i % L.length) + L.length) % L.length : -1; if (L[lit]) L[lit].classList.add('lit'); };
        const onKey = e => { if (nmenu !== el || el.contains(document.activeElement)) return; const L = live();
          if (D.keep) { if (/^(ArrowDown|ArrowUp|Home|End)$/.test(e.key)) { e.preventDefault(); e.stopPropagation(); light(e.key === 'Home' ? 0 : e.key === 'End' ? L.length - 1 : lit < 0 ? (e.key === 'ArrowDown' ? 0 : L.length - 1) : lit + (e.key === 'ArrowDown' ? 1 : -1)); return; }
            if ((e.key === 'Enter' || e.key === ' ') && lit >= 0 && L[lit]) { e.preventDefault(); e.stopPropagation(); L[lit].click(); return; } }
          else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); const b = e.key === 'ArrowDown' ? L[0] : L[L.length - 1]; if (b) b.focus(); return; }
          if (e.key === 'Escape' || /^(Shift|Control|Alt|Meta|ContextMenu)$/.test(e.key)) return; nmShut(); };
        win.addEventListener('keydown', onKey, true); D.unkey = () => win.removeEventListener('keydown', onKey, true); if (D.keep && keys) light(0); }
      else try { (keys && f0 ? f0 : el).focus({ preventScroll: true }); } catch (e) {}
      // (a detached window: the page's own listeners - a press elsewhere, Esc, the size, the window left - do not hear it)
      if (win !== window) { const dn = e => { if (nmenu === el && !el.contains(e.target)) nmShut(); }, ky = e => { if (e.key === 'Escape' && nmenu === el) { e.preventDefault(); e.stopPropagation(); nmShut(); } }, go = () => { if (nmenu === el) nmShut(); };
        win.addEventListener('mousedown', dn, true); win.addEventListener('keydown', ky, true); win.addEventListener('resize', go); win.addEventListener('blur', go);
        D.unwin = () => { win.removeEventListener('mousedown', dn, true); win.removeEventListener('keydown', ky, true); win.removeEventListener('resize', go); win.removeEventListener('blur', go); }; }
      if (D.unkey || D.unwin || D.after) nmEnd = had => { if (D.unkey) D.unkey(); if (D.unwin) D.unwin(); if (D.after) D.after(had); };
      el.addEventListener('keydown', e => { const L = live(), at = L.indexOf(document.activeElement); let to = -1; if (e.key === 'ArrowDown') to = at < 0 ? 0 : (at + 1) % L.length; else if (e.key === 'ArrowUp') to = at < 0 ? L.length - 1 : (at + L.length - 1) % L.length; else if (e.key === 'Home') to = 0; else if (e.key === 'End') to = L.length - 1; else if (e.key === 'Tab') { e.preventDefault(); nmShut(); return; } else return;
        e.preventDefault(); e.stopPropagation(); if (L[to]) L[to].focus(); }); }
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('click', async e => { const b = e.target.closest('button'); if (!b || b.disabled) return; const k = b.dataset.k, t = b.dataset.t === undefined ? null : tail[+b.dataset.t]; nmShut();
      if (t) { try { await t.act(); } catch (err) { say(escH(err && err.message || err), 'err'); } return; }
      if (b.dataset.w !== undefined && ww) { ww[+b.dataset.w].act(x, y); return; }
      if (k === 'copy' && reg) { try { await navigator.clipboard.writeText(regText); say(name + ' is register ' + regText + ' - copied.', 'ok'); } catch (err) { say(name + ' is register ' + regText + '.', 'ok'); } return; }
      if (k === 'mem' && reg) { const s = src(); memGo(D.regCog !== undefined && D.regCog !== null ? D.regCog : D.memCog !== undefined && D.memCog !== null ? D.memCog : s.sel() >= 0 ? s.sel() : 0, reg.addr, reg.n || 1, reg.space, D.ink || inkOf(name), reg.nb > 0 ? { b0: reg.b0 | 0, nb: reg.nb | 0 } : null); return; }      // (v268-pre11: a register of the cog)
      if (k === 'copy') { const t = hexA(addr); try { await navigator.clipboard.writeText(t); say(name + ' is at hub ' + t + ' - copied.', 'ok'); } catch (err) { say(name + ' is at hub ' + t + '.', 'ok'); } return; }
      if (k === 'mem') { const s = src(); memGo(D.memCog !== undefined && D.memCog !== null ? D.memCog : s.sel() >= 0 ? s.sel() : 0, addr, D.memN > 0 ? D.memN : 0, undefined, D.ink || inkOf(name)); return; }
      await D.set(); });
    return el;
  }
  // (lane 2; his word of 24 Dec 20:58, Q3: "the browser's own menu never comes up on the app ... on the code, the code's own") THE CODE'S OWN ENTRIES: Cut, Copy,
  // Paste, Select all - what Ctrl+X, C, V and A do, said in each hover. With nothing selected Cut and Copy take the cursor's whole line, as the keys do, and say
  // so. An entry that cannot be done is dimmed and its hover says why: Paste when the browser does not let the page read the clipboard (Ctrl+V still pastes -
  // the browser hands the text to the key); Cut, Copy and Select all in a file with nothing in it. A refusal met at the press is said in the status line.
  // (stage 8) THE FOUR ENTRIES' WORDS, ONE SET FOR THE CODE AND FOR A TYPING BOX (TXT), and whether the browser lets the page read the clipboard (canPaste)
  const TXT = { cut: 'Take the selected text out, to the clipboard', copy: 'The selected text, to the clipboard', paste: 'Put the clipboard\'s text in here', noRead: 'The browser does not let the page read the clipboard: Ctrl+V pastes',
    refused: 'The browser did not give the clipboard to the page: Ctrl+V pastes.', noText: 'The clipboard has no text.', noWrite: cut => 'The browser did not take it for the clipboard: ' + (cut ? 'Ctrl+X cuts.' : 'Ctrl+C copies.') };
  // (stage 12, from lane 6: "a refusal is said in the bottom panel's status; when the panel is put away nothing is seen") A MENU'S REFUSAL IS SAID WHERE IT IS
  // ALWAYS SEEN: the page's own status line (window.benchSay, src/app.js) - and in the panel's line as before where there is no such thing
  const loud = t => { if (window.benchSay) { try { window.benchSay(t); return; } catch (e) {} } say(t, 'err'); };
  const canPaste = async nav => { nav = nav || navigator; let ok = !!(nav.clipboard && nav.clipboard.readText); if (ok) { try { const p = await nav.permissions.query({ name: 'clipboard-read' }); if (p && p.state === 'denied') ok = false; } catch (e) {} } return ok; };
  async function codeItems() {
    const sel = !!ed.selectionText, none = ed.buf.lineCount === 1 && !ed.buf.lines[0], paste = await canPaste();
    const put = async cut => { const t = ed.copyText(); try { await navigator.clipboard.writeText(t.text); } catch (err) { loud(TXT.noWrite(cut)); return; } if (cut) ed.cutCopied(t); };
    return [
      { label: sel ? 'Cut' : 'Cut this line', can: !none, title: none ? 'There is nothing to cut' : (sel ? TXT.cut : 'Nothing is selected: take this whole line out, to the clipboard') + ' (Ctrl+X)', act: () => put(true) },
      { label: sel ? 'Copy' : 'Copy this line', can: !none, title: none ? 'There is nothing to copy' : (sel ? TXT.copy : 'Nothing is selected: this whole line, to the clipboard') + ' (Ctrl+C)', act: () => put(false) },
      { label: 'Paste', can: paste, title: paste ? TXT.paste + ' (Ctrl+V)' : TXT.noRead,
        act: async () => { let t = ''; try { t = await navigator.clipboard.readText(); } catch (err) { loud(TXT.refused); return; } if (t) ed.insertText(t, null); else loud(TXT.noText); } },
      { label: 'Select all', can: !none, title: none ? 'There is nothing to select' : 'Select the whole file (Ctrl+A)', act: () => ed.selectAll() } ];
  }
  // (lane 2, stage 8; his word of 24 Dec: "we will need to supply our own cut/copy/paste menu, where needed"; lane 1's FOR-LANE-2 of 25 Dec: "give your showMenu
  // out as spin2values.textMenu(field, x, y, keys)") THE MENU OF A BOX THAT IS TYPED INTO - an input, a textarea, an editable part - in the page, in a window, in a
  // detached window (it is made in the box's own document): Cut, Copy, Paste, Select all, the code's own four in the same words, so that the two are one thing to
  // the hand. x, y: where the pointer is; left out with keys (the Menu key, Shift+F10), it opens at the caret. An entry that cannot be done is dimmed and says why:
  // nothing selected (Cut, Copy), a box that cannot be typed in (Cut, Paste), an empty box (Select all), a password (Cut, Copy), the clipboard not to be read
  // (Paste). The keyboard stays in the box at a mouse's opening (showMenu, D.field) and goes back to it, its selection as it was, at a keyboard's. Cut and Paste
  // go through the box's own editing (execCommand), so Ctrl+Z takes them back as after the keys, and the box's own listeners hear an input as after typing.
  // The caller refuses the browser's menu and calls this; null: not a typing box (the caller's own answer stands).
  async function textMenu(field, x, y, keys) {
    if (!field || !field.ownerDocument) return null; const doc = field.ownerDocument, win = doc.defaultView || window, tag = field.tagName, ce = !!field.isContentEditable;
    if (!(ce || tag === 'TEXTAREA' || (tag === 'INPUT' && !/^(checkbox|radio|button|submit|reset|range|color|file|image|hidden)$/.test(field.type)))) return null;
    let s = null, e2 = null, dir; try { s = field.selectionStart; e2 = field.selectionEnd; dir = field.selectionDirection; } catch (err) {}
    const known = !ce && typeof s === 'number' && typeof e2 === 'number', val = ce ? field.textContent : String(field.value || ''), pass = tag === 'INPUT' && field.type === 'password';
    // (stage 12, from lane 6's own menu: "a number box with nothing selected: yours shows Cut and Copy live and a press then says the browser did not take it")
    // A NUMBER'S BOX does not tell the page its selection (selectionStart is null) - but while it has the keyboard Chromium's getSelection() gives the selected
    // digits: `own`. There '' is "nothing selected" and Cut and Copy are dimmed as in any box. A browser that does not tell (tells: false) keeps them live,
    // and they are then the browser's own command on whatever is selected.
    let own = ''; if (!known && !ce) { try { if (doc.activeElement === field) own = String(win.getSelection()); } catch (err) {} }
    const tells = /Chrome|Chromium|Edg\//.test((win.navigator || navigator).userAgent || '');
    const selText = () => (ce ? String(win.getSelection()) : known ? val.slice(s, e2) : own), has = ce ? !win.getSelection().isCollapsed && field.contains(win.getSelection().anchorNode) : known ? e2 > s : own !== '' || (!tells && val !== '');
    // (nav: the box's own window's clipboard - the page's is not given to it while a detached window has the keyboard)
    const ro = !ce && (field.readOnly || field.disabled), nav = win.navigator || navigator, paste = await canPaste(nav), noSel = 'Nothing is selected', noType = 'This box cannot be typed in';
    const back = () => { try { field.focus({ preventScroll: true }); if (known) field.setSelectionRange(s, e2, dir || 'none'); } catch (err) {} };
    const cmd = (c, a) => { try { return doc.execCommand(c, false, a); } catch (err) { return false; } };
    const heard = () => field.dispatchEvent(new win.Event('input', { bubbles: true }));
    const put = async cut => { back();
      if ((!known && !own) || ce) { if (!cmd(cut ? 'cut' : 'copy')) loud(TXT.noWrite(cut)); return; }
      try { await nav.clipboard.writeText(selText()); } catch (err) { if (!cmd(cut ? 'cut' : 'copy')) loud(TXT.noWrite(cut)); return; }
      if (cut) { back(); if (!cmd('delete') && known) { field.setRangeText('', s, e2, 'start'); heard(); } } };
    const items = [
      { label: 'Cut', can: has && !ro && !pass, title: ro ? noType : pass ? 'A password is not copied' : !has ? noSel : TXT.cut + ' (Ctrl+X)', act: () => put(true) },
      { label: 'Copy', can: has && !pass, title: pass ? 'A password is not copied' : !has ? noSel : TXT.copy + ' (Ctrl+C)', act: () => put(false) },
      { label: 'Paste', can: paste && !ro, title: ro ? noType : paste ? TXT.paste + ' (Ctrl+V)' : TXT.noRead,
        act: async () => { let t = ''; try { t = await nav.clipboard.readText(); } catch (err) { back(); loud(TXT.refused); return; } back(); if (!t) { loud(TXT.noText); return; }
          if (tag === 'INPUT') t = t.replace(/\r?\n$/, '').replace(/[\r\n]+/g, ' '); if (!cmd('insertText', t) && known) { field.setRangeText(t, s, e2, 'end'); heard(); } } },
      { label: 'Select all', can: val !== '', title: val === '' ? 'There is nothing to select' : 'Select everything in this box (Ctrl+A)', act: () => { try { field.focus({ preventScroll: true }); if (ce) { const r = doc.createRange(); r.selectNodeContents(field); const g = win.getSelection(); g.removeAllRanges(); g.addRange(r); } else field.select(); } catch (err) {} } } ];
    if (x === undefined || x === null || y === undefined || y === null) { const r = field.getBoundingClientRect(); let cx = 6;      // (at the caret: the width of the text before it, in the box's own letters)
      try { const cs = win.getComputedStyle(field), c = doc.createElement('canvas').getContext('2d'); c.font = cs.font || `${cs.fontSize} ${cs.fontFamily}`; if (known && tag === 'INPUT') cx = (parseFloat(cs.paddingLeft) || 0) + c.measureText(val.slice(0, e2)).width - field.scrollLeft; } catch (err) {}
      x = r.left + Math.max(2, Math.min(r.width - 2, cx)); y = r.bottom + 2; }
    if (doc.activeElement !== field) back();
    return showMenu({ bare: true, tail: items, doc, field, after: had => { if (had && field.isConnected) back(); } }, x, y, !!keys);
  }
  const escH = t => String(t).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  async function nameMenu(pos, x, y, cog, keys, tail, known) {      // (cog: the menu came from a box of several cogs' values - the one the pointer was on)      // (keys: it was asked for with the keyboard - its first entry is chosen)      // (tail: the name stands in the code - the code's own entries under the name's)
    const no = ++askNo, w = ed._wordAt(pos), text = ed.buf.lines[pos.line] || '', name = text.slice(w.from.ch, w.to.ch), chAt = Math.min(pos.ch, Math.max(w.from.ch, w.to.ch - 1));
    // (known: the mark of the box that was pressed, or of the box the name has now - when it is a plain variable's, it is the name's own: nothing is read. An
    // @name, a [pointer], a label: the name's own value is another thing than its box shows - read, as before)
    const plain = k => !!(k && k.key && (k.hub || (k.parts && k.parts.length)) && /^[A-Za-z_]\w*$/.test(text.slice(k.s, k.e)) && text[k.s - 1] !== '@' && !(/\[\s*$/.test(text.slice(0, k.s)) && /^\s*\]/.test(text.slice(k.e))));
    const L = on && ed.valueMarks && ed.valueMarks.lines && ed.valueMarks.lines.get(pos.line), box = known || (L ? L.find(k => k.s <= chAt && chAt < k.e && k.key) : null);
    const m = plain(box) ? box : await markAt(pos.line, chAt); if (no !== askNo) return;
    const H = hubOf(m, cog), P = partOf(m, cog), several = !!(m && m.parts && m.parts.length > 1 && P), can = !!H, addr = H && H.addr >= 0 ? H.addr : m && typeof m.at === 'number' ? m.at : null, isArr = !!(m && m.arr && H);
    const head = !m ? `<b>${name.replace(/[&<>]/g, '')}</b> has no value now` : `<b>${name.replace(/[&<>]/g, '')}</b>${m.dot ? ' \u00b7 ' + DOT(pos.line) : m.parts && !P ? ' \u00b7 each cog in its method has its own' : (several ? ' \u00b7 cog ' + P.cog : '') + (m.code ? ': ' : ' = ') + escH(P ? P.text : m.shown === undefined ? m.text : m.shown)}${addr !== null ? ' \u00b7 hub ' + hexA(addr) : ''}`;
    // (v268-pre13; Chip, 31 Dec 2026: "When a right-click \"Show in memory\" is selected, it's only shimmering one byte. In the case of PASM instructions and
    // LONGs, those are longs. Locals would be longs. VARs could be byte/word/long." - "DAT could be byte/word/long.") THE MENU SAYS HOW MUCH THE NAME IS: a
    // variable its size times its count, a DAT label its BYTE / WORD / LONG (all of them when it names several), an instruction its long. It gave the
    // address alone, and the Memory window marked one byte wherever its own list of names did not know the place (DAT, PASM).
    const memN = H && H.addr >= 0 ? H.size * (m.arr && m.arr.count > 0 ? m.arr.count : 1) : m && typeof m.at === 'number' ? (m.atN > 0 ? m.atN : 4) : 0;
    // (v268; item 8 of the list of 31 Dec 2026) A REGISTER'S NAME IN THE CODE GOES TO THE COG'S REGISTERS TOO: a name that is a label of a PASM program a cog
    // runs - its line of data, its RES, an instruction - and has no place of its own in hub memory. Show in Memory was dimmed for it here, while the same
    // name in the debugger's panel went there. Its hub copy, where it has one, is still said in the menu's head.
    const R = m && !H ? await regOfName(name, several ? P.cog : cog) : null; if (no !== askNo) return;
    showMenu({ name, head: R ? head + ' \u00b7 cog ' + R.cog + ' register $' + R.addr.toString(16).toUpperCase().padStart(3, '0') : head, can, addr, memN, reg: R ? { space: 'cog', addr: R.addr, n: R.n, b0: R.b0 | 0, nb: R.nb | 0 } : null, regCog: R ? R.cog : null, ink: inkOf(name, pos.line, chAt), tail, watch: H && H.addr >= 0 ? { space: 'hub', addr: H.addr, unit: H.size, len: H.size * (isArr && m.arr.count > 0 ? m.arr.count : 1), name, file: src().file(), line: pos.line, ch: w.from.ch } : null, memCog: several ? P.cog : null, setLabel: isArr ? 'Show its elements\u2026' : 'Change its value\u2026',
      why: can ? 'Type a new value: ' + FORMS : m && m.code ? 'An instruction is not written from here: the Memory window writes any long' : 'Only a variable in hub memory can be written here: VAR, DAT, a parameter, result or local of a method a cog is in',
      set: async () => {
        if (isArr) { if (!panes.has(ukey(m.key))) { paneToggle(m, { x, y }); if (on) again(); else { const P = panes.get(ukey(m.key)); if (P) { const no = ++readNo, pv = await src().read(snap => paneRead(snap)); if (Array.isArray(pv)) paneShow(pv, no); } } } return; }
        // the field: where the name is in the line (its box when Values is on)
        const r = ed.scroller.getBoundingClientRect(), host = document.createElement('div'); host.className = 'val-edit'; const q = on ? (ed._valRects || []).find(z => z.k && z.k.key && ukey(z.k.key) === ukey(m.key) && z.k.s === m.s) : null, G = q ? overBox(q, q.k, r, cog) : null;      // (Values on: over the name's own box)
        host.style.cssText = G ? G.host : `left:${Math.round(x) - 1}px;top:${Math.round(y) - 9}px;--w:${Math.max(70, String((P || m).text).length * 8 + 16)}px;--h:17px`; document.body.appendChild(host); boxEdit = true;
        field(host, String((P || m).text).replace(/^.*\u2192/, ''), G ? G.css : '', async v => { if (v !== null && await write(H.addr, H.size, v, name, H.sreg)) { say(name + ' = ' + v + ' - written.', 'ok'); await shown(); } boxEdit = false; host.remove(); }); } }, x, y, keys);
  }
  // (lane 2, for lanes 3 and 4 - the integrator's GESTURES-1, cure 1b: "on any value or address the same menu as over the code") THE SAME MENU FOR A VALUE SHOWN
  // IN ANOTHER WINDOW: window.spin2values.menu(what, x, y, keys) -> true when it is up. what: { name (its head), text (the value as shown; optional), addr (its hub
  // address; null: none - Show in Memory and Copy are dimmed), size (1, 2 or 4 bytes: with addr it can be written), cog (whose it is: said in the head, and the
  // Memory window's cog), write(v) (the window's own way to write it - a promise of true; given, it is used instead of the hub write), why (the hover when it
  // cannot be changed) }. x, y: the pointer on the page. keys: asked for with the keyboard (the first entry is chosen). Change its value... puts the field at the
  // pointer - $FF, 0xFF, 255, %1111_1111; Enter writes, Esc or a press elsewhere leaves - and says in the status line what was written.
  // (v263) what.watch: where a write to it can be watched - { space: 'hub' | 'reg' | 'lut', addr, len, unit, cog, name } - null: nowhere (its rows dimmed); not given: no rows.
  // (v267-pre4; Chip, 29 Dec 2026, of a cog register's field in the Memory window, which stood at the pointer, half over its neighbour: "Can you make all these
  // kinds of editing boxes aligned over the data they affect?") THE FIELD STANDS OVER THE VALUE IT WRITES: what.over is the value's element - the field takes its
  // font and its height, and is placed so that ITS DIGITS LIE ON THE VALUE'S DIGITS (the field's own edge and padding are stepped back, and the "$" the field
  // shows where the cell shows bare hex stands to the left of the cell's first digit). It grows to the right as more is typed. No element given: at the pointer.
  function overOf(el, was) {
    if (!el || !el.getBoundingClientRect || !el.isConnected) return null;
    const cs = getComputedStyle(el), r = el.getBoundingClientRect(); if (!r.width || !r.height) return null;
    let tr = null; try { const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let first = null, last = null, n; while ((n = tw.nextNode())) { if (!n.nodeValue.trim()) continue; first = first || n; last = n; }
      if (first) { const rg = document.createRange(), a = first.nodeValue.length - first.nodeValue.trimStart().length; rg.setStart(first, a); rg.setEnd(last, last.nodeValue.trimEnd().length); const q = rg.getBoundingClientRect(); if (q.width) tr = q; } } catch (e) {}
    const shown = el.textContent.trim(), font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`, g = document.createElement('canvas').getContext('2d'); g.font = font;
    const pre = was && shown && was !== shown && was.endsWith(shown) ? g.measureText(was.slice(0, was.length - shown.length)).width : 0, wide = g.measureText(was || shown).width;
    const PAD = 3, EDGE = 1, left = (tr ? tr.left : r.left) - PAD - EDGE - pre, h = Math.max(15, Math.round(r.height));
    return { host: `left:${Math.round(left * 100) / 100}px;top:${Math.round(r.top + (r.height - h) / 2)}px;--w:${Math.ceil(wide + 2 * (PAD + EDGE))}px;--h:${h}px`, css: `font:${font};letter-spacing:${cs.letterSpacing};padding:0 ${PAD}px` };
  }
  function menu(what, x, y, keys) {
    const W = what || {}, name = String(W.name || 'value'), addr = Number.isInteger(W.addr) && W.addr >= 0 ? W.addr : null, size = W.size === 1 || W.size === 2 || W.size === 4 ? W.size : 0, own = typeof W.write === 'function', can = own || (addr !== null && !!size);
    const cog = Number.isInteger(W.cog) ? W.cog : null, text = W.text === undefined || W.text === null ? null : String(W.text);
    showMenu({ name, addr, memN: W.n > 0 ? W.n : size, reg: W.reg || null, memCog: cog, can, watch: W.watch, head: `<b>${escH(name)}</b>${cog !== null ? ' \u00b7 cog ' + cog : ''}${text !== null ? ' = ' + escH(text) : ''}${addr !== null ? ' \u00b7 hub ' + hexA(addr) : ''}`,
      why: can ? 'Type a new value: ' + FORMS : String(W.why || 'It cannot be written from here'),
      set: async () => { const host = document.createElement('div'); host.className = 'val-edit over-all'; const was = String(text || '').replace(/^.*\u2192/, ''), O = overOf(W.over, was); host.style.cssText = O ? O.host : `left:${Math.round(x) - 1}px;top:${Math.round(y) - 9}px;--w:${Math.max(70, String(text || '').length * 8 + 16)}px;--h:17px`; document.body.appendChild(host);      // (v267-pre3, over-all: above every window - it lay UNDER a window that had been brought to the front, so "Change its value..." in a Memory window seemed to do nothing)
        field(host, was, O ? O.css : '', async v => { let ok = false; if (v !== null) { if (own) { try { ok = !!(await W.write(v)); } catch (e) { say(name + ' was not written: ' + escH(e && e.message || e), 'err'); } if (ok) say(name + ' = ' + v + ' - written.', 'ok'); } else ok = await write(addr, size, v, name); } host.remove(); }); } }, x, y, keys);
    return true;
  }
  // (lane 2, rule D) A BOX'S TIP (src/editor.js _showBoxTip): the name and its whole value - of the cog the pointer is on, in a box of several - as the name's menu
  // heads it, where it is, and what each press does THERE: on an array's [N], on a value that can be written, on one that cannot
  ed.valueTip = (q, x) => { const m = q && q.k; if (!on || !m) return null; const cog = cogAt(q, x), P = partOf(m, cog), several = !!(m.parts && m.parts.length > 1 && P), H = hubOf(m, cog), name = String((ed.buf.lines[q.line] || '').slice(m.s, m.e)) || 'value';
    const val = String(P ? P.text : m.base === 'str' && typeof m.raw === 'string' && /^"/.test(m.raw) ? m.raw /* (a string: the whole of it, of which the box shows sixteen characters) */ : m.shown === undefined ? m.text : m.shown).replace(/^.*\u2192/, ''), addr = H && H.addr >= 0 ? H.addr : typeof m.at === 'number' ? m.at : null, onN = !!(q.cx && x < q.cx);
    const d = (m.full && m.full.detail || []).concat(m.full && m.full.note ? [m.full.note] : []).filter(Boolean);
    return { title: name + (several ? ' \u00b7 cog ' + P.cog : '') + (m.code ? ': ' : ' = ') + val, detail: several || !d.length ? (addr !== null ? ['hub ' + hexA(addr)] : []) : d.slice(0, 3),
      note: m.arr && !(m.parts && m.parts.length) ? (onN ? (m.arr.open ? 'Click: shut its pane' : 'Click: its elements, in a pane') + ' \u00b7 right click: menu' : 'Click: hex / decimal \u00b7 click [' + m.arr.count + ']: its elements \u00b7 right click: menu')
        : 'Click: hex / decimal \u00b7 ' + (H ? 'double click: change it \u00b7 ' : '') + 'right click: menu' }; };
  // a name that can have a value, at a place in the code (the kinds the boxes are made for) - or null
  const nameAt = pos => { const t = ed.buf.lines[pos.line] || '', w = ed._wordAt(pos), name = t.slice(w.from.ch, w.to.ch); if (!/^[A-Za-z_]\w*$/.test(name) || pos.ch > t.length) return null;
    const tok = (ed.lex[pos.line] && ed.lex[pos.line].tokens || []).find(k => k.s <= w.from.ch && w.from.ch < k.e); return tok && /^(?:local|var|param|result|dat|label|register|structMember)/i.test(String(tok.k || '')) ? w : null; };
  // THE MENU OF A PLACE IN THE CODE: in a run, on a name, the name's three entries over the code's four; anywhere else the code's four
  const menuAt = async (pos, x, y, keys) => { const no = ++askNo, w = inRun() ? nameAt(pos) : null, tail = await codeItems(); if (no !== askNo) return; if (w) await nameMenu({ line: pos.line, ch: keys ? w.from.ch : pos.ch }, x, y, undefined, keys, tail); else showMenu({ bare: true, tail }, x, y, keys); };
  const menuAtCursor = () => { const pos = ed.sel && ed.sel.head; if (!pos) return false; const w = inRun() ? nameAt(pos) : null, ch = w ? w.from.ch : pos.ch, r = ed.scroller.getBoundingClientRect(), xs = ed.layout(pos.line).xs;
    menuAt(pos, r.left + ed.gutterW + ed.padLeft - ed.scroller.scrollLeft + (xs[ch] || 0), r.top + ed.tops[pos.line + 1] - ed.scroller.scrollTop + 2, true); return true; };
  addEventListener('keydown', e => { if (!(e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) || nmenu) return; const a = document.activeElement; if (a !== ed.ta) return; if (menuAtCursor()) { e.preventDefault(); e.stopPropagation(); } }, true);
  const before = (a, b) => a.line < b.line || (a.line === b.line && a.ch < b.ch);
  ed.scroller.addEventListener('contextmenu', e => { const r = ed.scroller.getBoundingClientRect(); if (e.button !== 2 && nmenu) { e.preventDefault(); return; }      /* (the Menu key's own event, after the menu it opened) */ if (e.clientX - r.left < ed.gutterW || e.target === ed.mm) return;
    // (v260-pre35; Chip, 24 Dec 2026: "Right clicking on a value doesn't always open the little menu that lets me change the value. In this case, it is giving the
    // window's right-click response.") A RIGHT CLICK ON A VALUE'S BOX is its name's menu: the box stands over the line, where the text under the pointer is another
    // line's or none, and the browser's own menu came
    if (inRun()) { const q = on && ed._valueAt(e.clientX - r.left, e.clientY - r.top); if (q && q.k && typeof q.line === 'number') { e.preventDefault(); e.stopPropagation(); clearTimeout(flipT); nameMenu({ line: q.line, ch: q.k.s }, e.clientX + 2, e.clientY + 2, cogAt(q, e.clientX - r.left), false, undefined, q.k); return; } }
    let pos = null; try { pos = ed._mousePos(e); } catch (err) {} if (!pos) return; e.preventDefault(); e.stopPropagation();
    // (as every editor: a right press outside the selection puts the cursor there - Paste goes where the pointer is; inside it, the selection stays for Cut and Copy)
    { const a = ed.sel.anchor, h = ed.sel.head, lo = before(a, h) ? a : h, hi = lo === a ? h : a; if (!ed.selectionText || before(pos, lo) || before(hi, pos)) ed.placeCursor(pos); }
    ed.focus(); menuAt(pos, e.clientX + 2, e.clientY + 2, false); }, true);
  // (v263) WHERE A NAME OF THE FILE IN FRONT IS IN HUB MEMORY NOW, for the write-watch (src/writes.js: a watch set on a name finds its address again in the next
  // run - the program may have been changed): { addr, unit, len } or null. Read as a hover reads it.
  const placeAt = async (line, ch) => { const m = await markAt(line, ch), H = hubOf(m, null); return H && H.addr >= 0 ? { addr: H.addr, unit: H.size, len: H.size * (m.arr && m.arr.count > 0 ? m.arr.count : 1) } : null; };
  return { placeAt, ai, set, toggle: () => set(!on, true), get on() { return on; }, get shown() { return ed.valuesMode; }, offCogs, refresh, cond, num, way, dataLine, local, inBase, looksHex, userBase, numIn, menu, textMenu,
    // (lane 2, v262; lane 1's FOR-LANE-2: "give out spin2values.codeItems() ... lane 6 holds a word-for-word copy in src/app.js for Edit's four rows") THE CODE'S OWN
    // FOUR, GIVEN OUT: a promise of [{ label, can, title, act }] x 4 - Cut (or "Cut this line"), Copy (or "Copy this line"), Paste, Select all - for the code as it
    // stands at the call: the rows of the code's right-click menu, the same objects. The Edit menu's four are these now (src/app.js editRows calls it when it is here).
    codeItems,
    // (stage 12; lane 6: "if showMenu were given out for any rows (rows, x, y, keys, { doc, keep the keyboard }), my menu building could go too") THE ONE MENU FOR ANY
    // ROWS: rows - [{ label, can, title, act } or { rule: true }]; opt.doc: the document it is made in; opt.field: a box that keeps the keyboard at a mouse's
    // opening (the arrows go into the menu); opt.keep: the keyboard stays where it is ALWAYS (the arrows move a mark along the rows, Enter does the marked one);
    // opt.after(had): called when it is gone. The shape, the keys, Esc, a press elsewhere, the size: showMenu's.
    rowsMenu: (rows, x, y, keys, opt) => showMenu({ bare: true, tail: rows || [], doc: opt && opt.doc, field: opt && opt.field, after: opt && opt.after, keep: !!(opt && opt.keep) }, x, y, !!keys) };      // (opt.keep: the keyboard stays where it is, always - a Terminal's pane)
}
