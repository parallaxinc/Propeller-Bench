// ─────────────────────────────────────────────────────────────────────────────
//  Completion (v226; Kaio, forum #303: "a function in the editor to easy access a method from all public methods of an
//  object like it is implemented in SpinTools ... CTRL-Space if the cursor is after the point ... existing comments on
//  a method in the object will be presented in this popup view").
//
//  After "obj." (typed, or Ctrl+Space with the caret there): the PUB methods of that object and its constants, read
//  from the object's own file - a tab, or a file added to the project - in a list under the caret; beside the list
//  the chosen method's declaration and the comment its author wrote with it. Arrows choose, Enter or Tab puts the name
//  in, Esc shuts it, typing narrows it. On a P1, "obj#" lists the object's constants.
//  Ctrl+Space anywhere else: this file's own methods, constants, variables, labels and objects that begin with the
//  word at the caret.
//
//  Spin2Complete.members(text) is also what the editor's hover uses for "obj.method" (hover.js).
// ─────────────────────────────────────────────────────────────────────────────
class Spin2Complete {
  // the PUB methods and the constants of an object's source: { methods: [{ name, sig, params, doc, line }], cons: [{ name, value, doc, line }] }
  static members(text) {
    const C = Spin2Complete; C._cache = C._cache || new Map();
    const hit = C._cache.get(text); if (hit) return hit;
    const L = String(text).split(/\r?\n/), methods = [], cons = [], seenC = new Set();
    let block = 'con', depth = 0;                                  // depth: inside a { } or {{ }} comment that began on an earlier line
    const strip = s => s.replace(/^\s*'{1,2} ?/, '').replace(/\s+$/, '');
    // the comment an author puts with a method: on its line, on the lines under it, or - when there is none there - above it
    const docOf = i => {
      const out = [], own = /'(.*)$/.exec(L[i].replace(/"[^"]*"/g, m => ' '.repeat(m.length)));
      if (own && own[1].replace(/^'/, '').trim()) out.push(own[1].replace(/^'/, '').trim());
      let j = i + 1, inBlock = false;
      for (; j < L.length && out.length < 16; j++) {
        const t = L[j];
        if (inBlock) { const e = t.indexOf('}'); if (e >= 0) { const s = t.slice(0, e).replace(/\}+$/, '').trim(); if (s) out.push(s); inBlock = false; continue; } out.push(t.replace(/\s+$/, '')); continue; }
        if (/^\s*'/.test(t)) { out.push(strip(t)); continue; }
        const b = /^\s*\{\{?(.*)$/.exec(t);
        if (b) { const rest = b[1], e = rest.indexOf('}'); if (e >= 0) { const s = rest.slice(0, e).trim(); if (s) out.push(s); } else { if (rest.trim()) out.push(rest.trim()); inBlock = true; } continue; }
        break;
      }
      if (!out.length) { const up = []; for (let k = i - 1; k >= 0 && up.length < 12 && /^\s*'/.test(L[k]); k--) up.unshift(strip(L[k])); out.push(...up); }
      while (out.length && !out[out.length - 1].trim()) out.pop(); while (out.length && !out[0].trim()) out.shift();
      return out;
    };
    for (let i = 0; i < L.length; i++) {
      const raw = L[i];
      if (depth) { for (const ch of raw) { if (ch === '{') depth++; else if (ch === '}') { depth--; if (!depth) break; } } continue; }
      const m = /^(con|var|obj|pub|pri|dat)\b/i.exec(raw);
      if (m) block = m[1].toLowerCase();
      // a comment block opening on this line and not closing: skip to its end
      { const code = raw.replace(/"[^"]*"/g, '').replace(/'.*$/, ''); let d = 0; for (const ch of code) { if (ch === '{') d++; else if (ch === '}') d = Math.max(0, d - 1); } if (d) { depth = d; if (!m) continue; } }
      if (m && block === 'pub') {
        const d = /^pub\s+([A-Za-z_]\w*)\s*(\(([^)]*)\))?\s*(:\s*[^|'{]*)?/i.exec(raw);
        if (d) methods.push({ name: d[1], params: (d[3] || '').trim(), sig: ('PUB ' + d[1] + (d[2] ? '(' + (d[3] || '').trim() + ')' : '') + (d[4] ? ' ' + d[4].replace(/\s+/g, ' ').trim() : '')), doc: docOf(i), line: i });
        continue;
      }
      if (block === 'con') {
        const code = raw.replace(/^con\b/i, '').replace(/'.*$/, '').replace(/\{[^}]*\}/g, ''), note = (/'+\s*(.*)$/.exec(raw) || [])[1] || '';
        for (const part of code.split(',')) {
          const c = /^\s*([A-Za-z_]\w*)\s*(?:=\s*(.+?))?\s*(?:\[.*\])?\s*$/.exec(part);
          if (!c || /^(struct|byte|word|long)$/i.test(c[1]) || seenC.has(c[1].toLowerCase())) continue;
          seenC.add(c[1].toLowerCase()); cons.push({ name: c[1], value: (c[2] || '').trim(), doc: note ? [note.trim()] : [], line: i });
        }
      }
    }
    const res = { methods, cons };
    if (C._cache.size > 24) C._cache.clear(); C._cache.set(text, res);
    return res;
  }

  // (v226) the structures a Spin2 file defines: CON  STRUCT name(member, type member[count], ^type member ...) ->
  // Map(lower name -> { name, line, members: [{ name, type, count, ptr }] }); a member without a type is a long
  static structs(lines) {
    const out = new Map();
    for (let i = 0; i < lines.length; i++) {
      const m = /\bstruct\s+([A-Za-z_]\w*)\s*\(/i.exec(lines[i].replace(/'.*$/, '')); if (!m) continue;
      let body = lines[i].replace(/'.*$/, '').slice(m.index + m[0].length), depth = 1, text = '', j = i;
      for (;;) { for (const chr of body) { if (chr === '(') depth++; else if (chr === ')') { depth--; if (!depth) break; } text += chr; } if (!depth || ++j >= lines.length || j > i + 40) break; body = lines[j].replace(/'.*$/, '').replace(/^\s*\.\.\./, ''); text += ' '; }
      const members = [];
      for (const part of text.split(',')) { const p = /^\s*(\^)?\s*(?:([A-Za-z_]\w*)\s+)?([A-Za-z_]\w*)\s*(?:\[([^\]]*)\])?\s*$/.exec(part.replace(/\.\.\./g, ' ')); if (p) members.push({ name: p[3], type: p[2] || 'long', count: (p[4] || '').trim(), ptr: !!p[1] }); }
      out.set(m[1].toLowerCase(), { name: m[1], line: i, members });
    }
    return out;
  }

  constructor(ed) {
    this.ed = ed; this.open = false; this.items = []; this.sel = 0; this.ctx = null; this.auto = false;
    const el = this.el = document.createElement('div'); el.className = 's2e-ac'; el.hidden = true;
    el.innerHTML = '<div class="s2e-ac-list" role="listbox"></div><div class="s2e-ac-doc"></div>';
    this.list = el.firstChild; this.doc = el.lastChild;
    ed.tip.parentNode.appendChild(el);
    el.addEventListener('mousedown', e => { e.preventDefault(); if (e.button !== 0) return;      /* (lane 2, rule C: a press of the right or the middle button put the name in too) */ const r = e.target.closest('.s2e-ac-row'); if (r && r.dataset.i !== undefined) { this.sel = +r.dataset.i; this.accept(); } });
    this.list.addEventListener('mousemove', e => { const r = e.target.closest('.s2e-ac-row'); if (r && r.dataset.i !== undefined && +r.dataset.i !== this.sel) { this.sel = +r.dataset.i; this.render(false); } });
    const prev = ed.commandHook; ed.commandHook = e => this.key(e) || (prev ? prev(e) : false);
    let t = 0; const later = () => { clearTimeout(t); t = setTimeout(() => this.changed(), 0); };
    ed.on('change', later); ed.on('cursor', later);
    ed.scroller.addEventListener('scroll', () => { if (this.open) this.place(); });
    ed.ta.addEventListener('blur', () => this.close());
    this._ver = ed.buf.version; this._buf = ed.buf;
  }

  // what is at the caret: { obj, sep, prefix, from } after "obj." / "obj#", else { prefix, from } for a bare word; null inside a comment or a string
  context() {
    const ed = this.ed, h = ed.sel.head; if (ed.hasSelection) return null;
    const line = ed.buf.lines[h.line] || '', before = line.slice(0, h.ch);
    const tok = (ed.lex[h.line] && ed.lex[h.line].tokens || []).find(t => t.s < h.ch && t.e >= h.ch);
    if (tok && /comment|string/i.test(tok.k)) return null;
    const m = /([A-Za-z_]\w*)[ \t]*(\[[^\]\n]*\])?[ \t]*([.#])([A-Za-z_]\w*)?$/.exec(before);
    // (a chain of names joined by dots - a structure variable and its members, v226: point.x, line.a.x, list[3].next.)
    const ch = /((?:[A-Za-z_]\w*[ \t]*(?:\[[^\]\n]*\])?[ \t]*\.[ \t]*)+)([A-Za-z_]\w*)?$/.exec(before);
    const chain = ch ? ch[1].split('.').map(x => x.replace(/\[.*$/, '').trim()).filter(Boolean) : null;
    if (m) return { obj: m[1], sep: m[3], chain: m[3] === '.' ? chain : null, prefix: m[4] || '', from: h.ch - (m[4] || '').length, line: h.line };
    const w = /([A-Za-z_]\w*)$/.exec(before);
    return { obj: null, prefix: w ? w[1] : '', from: h.ch - (w ? w[1].length : 0), line: h.line };
  }
  _sym() { const ed = this.ed; if (ed.hover) { ed.hover._refresh(); return ed.hover.sym; } return ed.lexer.scanSymbols(ed.buf.lines); }
  // the text of an object's file, by the name in the OBJ line: a tab, or a file added to the project
  static fileOf(ed, file) {
    const f = String(file || '').replace(/"/g, '').trim(); if (!f || !ed.fileText) return null;
    for (const n of [f, f + (ed.chip === 'p1' ? '.spin' : '.spin2'), f + '.spin2', f + '.spin']) { let t = null; try { t = ed.fileText(n); } catch (e) { /* not at hand */ } if (t != null) return { name: n, text: String(t) }; }
    return null;
  }
  // every candidate for a context (not yet narrowed by the prefix); a note when there is nothing to list and why
  candidates(c) {
    const ed = this.ed, sym = this._sym(), out = [];
    if (c.obj) {
      const od = c.chain && c.chain.length > 1 ? null : sym.defs.get('obj:' + c.obj.toLowerCase());
      if (!od) {
        // (v226) not an object: a STRUCTURE variable? Then its members - and a member that is a structure has its own
        const S = c.chain && ed.chip !== 'p1' ? Spin2Complete.structs(ed.buf.lines) : null; if (!S || !S.size) return { items: [], none: true };
        const lines = ed.buf.lines; let mname = null; for (let i = c.line; i >= 0; i--) { const mm = /^\s*(?:pub|pri)\s+([A-Za-z_]\w*)/i.exec(lines[i]); if (mm) { mname = mm[1].toLowerCase(); break; } if (/^\s*(con|var|obj|dat)\b/i.test(lines[i])) break; }
        const v0 = c.chain[0].toLowerCase(), d0 = (mname && sym.defs.get('local:' + mname + ':' + v0)) || sym.defs.get('var:' + v0) || sym.defs.get('dat:' + v0);
        let type = d0 && d0.struct ? String(d0.struct).toLowerCase() : null; if (!type || !S.has(type)) return { items: [], none: true };
        for (const nm of c.chain.slice(1)) { const mem = S.get(type).members.find(x => x.name.toLowerCase() === nm.toLowerCase()); type = mem && S.has(mem.type.toLowerCase()) ? mem.type.toLowerCase() : null; if (!type) return { items: [], none: true }; }
        const st = S.get(type);
        for (const mem of st.members) out.push({ name: mem.name, kind: 'member', sig: (mem.ptr ? '^' : '') + mem.type + ' ' + mem.name + (mem.count ? '[' + mem.count + ']' : ''), doc: S.has(mem.type.toLowerCase()) ? ['a ' + S.get(mem.type.toLowerCase()).name + ' structure: type "." after it for its members'] : [], from: 'STRUCT ' + st.name + ', line ' + (st.line + 1) });
        return { items: out, note: out.length ? '' : 'STRUCT ' + st.name + ' has no members.' };
      }
      const f = Spin2Complete.fileOf(ed, od.file);
      if (!f) return { items: [], note: 'The file of object ' + c.obj + ' (' + String(od.file || '').replace(/"/g, '') + ') is not open and has not been added: open it in a tab, or Add files… / Choose folder…, and its methods are listed here.' };
      const M = Spin2Complete.members(f.text), p1 = ed.chip === 'p1';
      if (c.sep === '.') for (const m of M.methods) out.push({ name: m.name, kind: 'method', sig: m.sig, params: m.params, doc: m.doc, from: f.name });
      if (c.sep === '#' || !p1) for (const k of M.cons) out.push({ name: k.name, kind: 'constant', sig: k.name + (k.value ? ' = ' + k.value : ''), doc: k.doc, from: f.name });
      return { items: out, note: out.length ? '' : f.name + ' has no ' + (c.sep === '#' ? 'constants' : 'PUB methods') + '.' };
    }
    const lines = ed.buf.lines, here = [];
    for (const [key, d] of sym.defs) {
      const i = key.indexOf(':'), kind = key.slice(0, i); let name = key.slice(i + 1);
      if (kind === 'local') { const j = name.indexOf(':'); here.push([name.slice(0, j), name.slice(j + 1), d]); continue; }
      const src = lines[d.line] || '', at = src.toLowerCase().search(new RegExp('\\b' + name.replace(/[$]/g, '\\$') + '\\b'));
      const shown = at >= 0 ? src.substr(at, name.length) : name;
      if (kind === 'method') { const dm = /^\s*(pub|pri)\s+([A-Za-z_]\w*)\s*(\(([^)]*)\))?\s*(:\s*[^|'{]*)?/i.exec(src) || []; out.push({ name: shown, kind: (d.block || 'pub').toUpperCase() + ' method', sig: (dm[1] || 'pub').toUpperCase() + ' ' + shown + '(' + (dm[4] || '').trim() + ')' + (dm[5] ? ' ' + dm[5].trim() : ''), params: (dm[4] || '').trim(), method: true, doc: Spin2Complete.members(lines.join('\n')).methods.filter(x => x.line === d.line).flatMap(x => x.doc), from: 'line ' + (d.line + 1) }); }
      else out.push({ name: shown, kind: { con: 'constant', obj: 'object', label: 'label', var: 'VAR variable', dat: 'DAT variable' }[kind] || kind, sig: src.trim().replace(/\s+/g, ' ').slice(0, 90), doc: [], from: 'line ' + (d.line + 1) });
    }
    // the locals of the method the caret is in
    let mname = null; for (let i = c.line; i >= 0; i--) { const m = /^\s*(?:pub|pri)\s+([A-Za-z_]\w*)/i.exec(lines[i]); if (m) { mname = m[1].toLowerCase(); break; } if (/^\s*(con|var|obj|dat)\b/i.test(lines[i])) break; }
    for (const [mn, name, d] of here) if (mn === mname) { const src = lines[d.line] || '', at = src.toLowerCase().search(new RegExp('\\b' + name + '\\b')); out.push({ name: at >= 0 ? src.substr(at, name.length) : name, kind: d.role === 'param' ? 'parameter' : d.role === 'result' ? 'result' : 'local', sig: '', doc: [], from: 'this method' }); }
    return { items: out };
  }
  refresh(explicit) {
    const c = this.context(); if (!c || (!c.obj && !explicit)) return this.close();
    const r = this.candidates(c); if (r.none) return this.close();
    const p = c.prefix.toLowerCase();
    let items = r.items.filter(x => x.name.toLowerCase().startsWith(p));
    if (!items.length && p) items = r.items.filter(x => x.name.toLowerCase().includes(p));
    if (!c.obj) { if (!p && !explicit) return this.close(); items = items.filter(x => x.name.toLowerCase() !== p || items.length === 1); items.sort((a, b) => a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1); }
    if (!items.length && !r.note) { if (!explicit) return this.close(); r.note = 'Nothing here begins with "' + c.prefix + '".'; }
    const keep = this.open && this.items[this.sel] ? this.items[this.sel].name : null;
    this.ctx = c; this.items = items.slice(0, 400); this.note = items.length ? '' : r.note;
    this.sel = Math.max(0, keep ? this.items.findIndex(x => x.name === keep) : 0);
    this.open = true; this.el.hidden = false; this.render(true); this.place();
  }
  changed() {
    const ed = this.ed;
    // (lane 2, v262; lane 8, turn 18: "a structure inside a structure, typed straight through, gets no second list ... a dot typed while the list is open does not
    // open the next one - the very thing the list tells a person to do") the list is shut because the place it was for is left - and then the typing is looked at
    // as any typing is, below: "s." lists a and b, "a" narrows it, and the "." that follows opens the list of a's own members. (It returned here, shut.)
    // (whether THIS change was a typing is asked before the list is looked at: while the list was open the text's version was not noted, and the first move of
    // the cursor after it shut would have passed for a typing)
    const typed = ed.buf.version !== this._ver && ed.buf === this._buf;
    this._ver = ed.buf.version; this._buf = ed.buf;
    if (this.open) { const c = this.context(); if (!c || c.line !== this.ctx.line || c.from !== this.ctx.from || !!c.obj !== !!this.ctx.obj) this.close(); else return this.refresh(this.explicit); }
    // typed "." or "#" after an object's name: the list opens by itself
    // typed after an object's "." (a P1: or its "#"): the list opens by itself - unless it was just shut there with Esc, or a name was just put in
    if (typed && this._quiet !== ed.buf.version) { const c = this.context(); if (c && c.obj && (c.sep === '.' || ed.chip === 'p1') && !(this._shut && this._shut.line === c.line && this._shut.from === c.from)) { this.explicit = false; this.refresh(false); } }
  }
  key(e) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.code === 'Space' || e.key === ' ')) { this.explicit = true; this.refresh(true); return true; }
    if (!this.open) return false;
    const n = this.items.length;
    switch (e.key) {
      case 'ArrowDown': if (n) { this.sel = (this.sel + 1) % n; this.render(false); } return true;
      case 'ArrowUp': if (n) { this.sel = (this.sel - 1 + n) % n; this.render(false); } return true;
      case 'PageDown': if (n) { this.sel = Math.min(n - 1, this.sel + 8); this.render(false); } return true;
      case 'PageUp': if (n) { this.sel = Math.max(0, this.sel - 8); this.render(false); } return true;
      case 'Enter': case 'Tab': if (n && !e.shiftKey) { this.accept(); return true; } this.close(); return false;
      case 'Escape': this._shut = this.ctx ? { line: this.ctx.line, from: this.ctx.from } : null; this.close(); return true;
      case 'ArrowLeft': case 'ArrowRight': case 'Home': case 'End': this.close(); return false;
    }
    return false;
  }
  accept() {
    const it = this.items[this.sel], c = this.ctx, ed = this.ed; if (!it || !c) return this.close();
    const h = ed.sel.head, line = ed.buf.lines[c.line] || '';
    let text = it.name, back = 0;
    if ((it.kind === 'method' || it.method) && line[h.ch] !== '(') { if (it.params) text += '('; else if (ed.chip !== 'p1') text += '()'; }      /* (a P1's Spin calls a method that takes nothing by its name alone) */
    this.close();
    ed.setSelection({ line: c.line, ch: c.from }, { line: c.line, ch: h.ch });
    ed.insertText(text, null); this._quiet = ed.buf.version;
    if (back) { const p = ed.sel.head; ed.setSelection({ line: p.line, ch: p.ch - back }); }
    ed.scrollIntoView(); ed.requestDraw();
  }
  close() { if (!this.open) return false; this.open = false; this.el.hidden = true; this.items = []; this.ctx = null; return false; }
  render(scrollTop) {
    const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
    if (!this.items.length) { this.list.innerHTML = ''; this.list.hidden = true; this.doc.innerHTML = '<div class="s2e-ac-note">' + esc(this.note || '') + '</div>'; return; }
    this.list.hidden = false;
    this.list.innerHTML = this.items.map((x, i) => `<div class="s2e-ac-row${i === this.sel ? ' on' : ''}" data-i="${i}" role="option"><span class="s2e-ac-n">${esc(x.name)}</span><span class="s2e-ac-k">${esc(x.kind === 'method' ? (x.params ? '(' + x.params + ')' : this.ed.chip === 'p1' ? '' : '()') : x.kind)}</span></div>`).join('');
    const it = this.items[this.sel], on = this.list.children[this.sel];
    if (on) { const t = on.offsetTop, b = t + on.offsetHeight; if (scrollTop) this.list.scrollTop = Math.max(0, t - 40); else if (t < this.list.scrollTop) this.list.scrollTop = t; else if (b > this.list.scrollTop + this.list.clientHeight) this.list.scrollTop = b - this.list.clientHeight; }
    this.doc.innerHTML = `<div class="s2e-ac-sig">${esc(it.sig || it.name)}</div>` + (it.doc && it.doc.length ? `<div class="s2e-ac-text">${esc(it.doc.join('\n'))}</div>` : '') + `<div class="s2e-ac-from">${esc(it.kind + ' · ' + it.from)}</div>`;
  }
  place() {
    const ed = this.ed, c = this.ctx; if (!c) return;
    const sTop = ed.scroller.scrollTop, sLeft = ed.scroller.scrollLeft, xs = ed.layout(c.line).xs;
    let x = ed.gutterW + ed.padLeft - sLeft + (xs[c.from] || 0), y = ed.tops[c.line + 1] - sTop + 3;
    const w = this.el.offsetWidth, h = this.el.offsetHeight;
    if (x + w > ed.viewW - 8) x = Math.max(ed.gutterW, ed.viewW - 8 - w);
    if (y + h > ed.viewH - 8 && ed.tops[c.line] - sTop - h - 3 > 0) y = ed.tops[c.line] - sTop - h - 3;
    this.el.style.left = Math.round(x) + 'px'; this.el.style.top = Math.round(y) + 'px';
  }
}
// (the app makes its editor once its font is in: window.editor is the page's <main id="editor"> until then)
if (typeof window !== 'undefined') { const go = () => { const e = window.editor; if (e && e.buf && e.tip && e.commandHook !== undefined) { if (!window.spin2complete) window.spin2complete = new Spin2Complete(e); } else setTimeout(go, 50); }; go(); }
if (typeof module !== 'undefined') module.exports = Spin2Complete;
