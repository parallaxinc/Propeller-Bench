// THE APP MAP (v259-pre15): a panel at the code's left, turned on from the View menu - every object of the program in order, the top file
// first: the name its OBJ line gives it (snd[2]: two of them), its file, and under it its methods. A click on a method goes to it.
//  Chip, on the forum, 21 Dec 2026, of the call path: "it would be good to use a structure map to navigate the Propeller app you are working
//  on"; then "I would like the app map next".
//  IT IS READ FROM THE FILES' TEXT (OBJ, PUB, PRI; comments passed over), not from the compiler: so it is right while the person types and the
//  program does not compile, before the first compile, and with no chip running. A text that cannot be read for the moment (a { with no } yet, a
//  file name with one quote) leaves that file's last good reading in place.
//  AT A STOP of a debugger (both Virtual chips, a real P1) the methods on the call path are tinted, the one shown has the yellow band, and each
//  cog's number stands on the method it is in - pressed, that cog is the one shown. src/callpath.js hands all of it on: the stop, a caller
//  picked, running, the end. Which of two objects of one file a cog is in is the chip's own word (src/solve.js ObjWays: `way`, the entries down
//  the object tables), checked against the file of its line. On a real P1 only a stopped cog's place is known, so only those have a number.
//  (v259 release, the design pass - Chip, going to bed: "go through the new things and use your best judgment ... making it how you think it would be best")
//  THE BAND SLIDES from method to method as the stops go (with the Fly box; unticked it is simply there); the methods on the call path are NUMBERED
//  in the order of the calls; each cog is a chip in ITS OWN COLOUR (Spin2Editor.COG_INK, as in Values and the Pin map); a thin bar marks the method
//  the CARET is in; a line joins an object to its methods; and THE MOUSE OVER A METHOD shows who calls it (an arrow in) and what it calls (an arrow
//  out), from the text, with the names said in the line under the list - "nothing calls it" is said too.
window.spin2map = (() => {
  const $ = id => document.getElementById(id), base = n => String(n || '').toLowerCase().replace(/\\/g, '/').split('/').pop(), stem = n => base(n).replace(/\.spin2?$/, '');
  const KEY = 'spin2.appmap', WKEY = 'spin2.appmap.w';
  let qbox = null, callsEl = null, callsOn = false, atRow = null; const CKEY = 'spin2.appmap.calls';
  let el = null, list = null, foot = null, band = null, on = false, root = null, rows = [], shape = '', cur = null, sel = 0, dimT = 0, readT = 0, browse = '', hover = null, lastId = null;
  const rel = new Map();      // (a method's calls, worked out when the mouse first asks: cleared when the text is read again)
  const good = new Map(), found = new Map(), asked = new Set(), folds = new Map();      // good: file -> its last good reading; found: text of files in no tab; folds: a heading's place -> shut or open by hand
  // ── a file's text -> { objs: [{ name, count, n, file }], methods: [{ name, line, pri, end }], ok } ──
  function parse(text) {
    const objs = [], methods = [], cons = new Map(), code = []; let block = 'con', depth = 0, ok = true, last = null;
    text.split(/\r?\n/).forEach((raw, i) => {
      let s = '', q = false;
      for (let j = 0; j < raw.length; j++) { const c = raw[j];
        if (depth) { if (c === '{') depth++; else if (c === '}') depth--; continue; }
        if (q) { s += c; if (c === '"') q = false; continue; }
        if (c === '"') { q = true; s += c; continue; } if (c === '{') { depth++; continue; } if (c === "'") break; s += c; }
      code.push(s);
      const m = /^(con|var|obj|pub|pri|dat)\b/i.exec(s); if (m) { block = m[1].toLowerCase(); if (last) { last.end = i; last = null; } }
      if (m && (block === 'pub' || block === 'pri')) { const k = /^\w+\s+([A-Za-z_]\w*)/.exec(s); if (k) methods.push(last = { name: k[1], line: i, pri: block === 'pri', end: Infinity, head: s.trim().replace(/\s+/g, ' ') }); }
      else if (block === 'obj') { if (q) ok = false; for (const o of s.replace(/^obj\b/i, '').matchAll(/([A-Za-z_]\w*)\s*(?:\[\s*([^\]]*?)\s*\])?\s*:\s*"([^"]+)"/g)) objs.push({ name: o[1], count: o[2], file: o[3] }); }
      else if (block === 'con') for (const c of s.matchAll(/([A-Za-z_]\w*)\s*=\s*(\d[\d_]*)\s*(?=,|$)/g)) cons.set(c[1].toLowerCase(), +c[2].replace(/_/g, ''));
    });
    for (const o of objs) o.n = o.count === undefined ? 1 : /^\d+$/.test(o.count) ? +o.count : cons.has(o.count.toLowerCase()) ? cons.get(o.count.toLowerCase()) : NaN;
    return { objs, methods, code, ok: ok && !depth };
  }
  const project = () => window.spin2project, build = () => window.spin2build;
  const ext = () => { const t = project() && project().top; return t && /\.spin$/i.test(t.name) ? '.spin' : '.spin2'; };
  function textOf(name) { let t = null; try { t = project().textOf(name); if (t == null) t = build().fileText(name); } catch (e) {} return t != null ? t : found.has(base(name)) ? found.get(base(name)) : null; }
  // a file in no tab and not among the added ones: asked for once (the chosen folder, the host program), again after a compile
  function ask(name) { const k = base(name); if (asked.has(k) || !build() || !build().findFile) return; asked.add(k);
    Promise.resolve(build().findFile(name)).then(f => { if (f && f.bytes) { found.set(k, new TextDecoder('latin1').decode(f.bytes)); soon(0); } }, () => {}); }
  function read(name) { const t = textOf(name), k = base(name); if (t == null) { ask(name); return good.has(k) && good.get(k).text != null && found.has(k) ? good.get(k).r : null; }
    const g = good.get(k); if (g && g.text === t) return g.r; const r = parse(t); if (!r.ok && g) { good.set(k, { text: t, r: g.r }); return g.r; } good.set(k, { text: t, r }); return r; }
  // the tree: { name, count, n, file, r (its reading; null: no such file at hand), kids, id, again (a file that is listed above already), loop }
  function tree() {
    const P = project(), t = P && P.top; if (!t) return null; let n = 0; const seen = new Set();
    const node = (o, file, id, up, par) => { const loop = up.includes(base(file)), r = read(file), x = { par: par || null, name: o ? o.name : null, count: o && o.count, n: o ? o.n : 1, file, id, r, loop, depth: up.length, again: seen.has(base(file)), kids: [] }; seen.add(base(file)); n++;
      if (r && !loop && n < 600) r.objs.forEach((q, i) => { const f = /\.[A-Za-z0-9]+$/.test(q.file) ? q.file : q.file + ext(); x.kids.push(node(q, f, id + '/' + i + q.name.toLowerCase(), [...up, base(file)], x)); }); return x; };
    const file = P.compileName ? P.compileName(t) : t.name; return node(null, file, base(file), []);
  }
  const flat = (x, out = []) => { if (x) { out.push(x); x.kids.forEach(k => flat(k, out)); } return out; };
  // (v260-pre1; Chip: "yes, please") AT A STOP THE OBJECTS ON THE SHOWN COG'S CALL PATH OPEN BY THEMSELVES - a file used again starts folded, and a path into it
  // showed only on its heading. `auto`: the ones opened so; they stay open until the debugging ends (nothing folds between two stops), then fold again.
  // The triangle pressed is the person's word and stands over both.
  const auto = new Set();
  const isShut = x => folds.has(x.id) ? folds.get(x.id) : auto.has(x.id) ? false : x.again;
  function openPath() { if (!cur || !root) return; const C = cur.calls && cur.calls.length ? cur.calls : (cur.cogs || []).filter(c => c.cog === cur.cog);
    for (const c of C) { const p = placeOf(c); if (p && p.m && p.x.again) auto.add(p.x.id); } }      // (a file used again starts folded: its methods are listed above)
  const title = x => x.name === null ? base2(x.file) : x.name + (x.count === undefined ? '' : `[${Number.isNaN(x.n) ? x.count : x.n}]`), base2 = f => String(f).split(/[\\/]/).pop();
  // ── who calls whom, from the text: the names in a method's lines that are methods of its own object, or NAME.method of one of its objects ──
  // (v260-pre2; Chip: "can you do the other three now?") A FILTER BOX over the list - the methods (and objects) with those letters in their names, every
  // fold open while it holds - and THE CALLS PANE under the list (the Calls button; off at first): for the method shown at a stop, else the one the caret
  // is in, what calls it (<-) and what it calls (->), each a click away - so the program can be walked call by call.
  const mkey = (x, n) => x.id + '|' + String(n).toLowerCase(), full = (x, n) => (x === root ? '' : title(x).replace(/\[.*$/, '') + '.') + n;
  function callsOf(x, m) { const k = mkey(x, m.name); if (rel.has(k)) return rel.get(k); const out = new Map(); rel.set(k, out); if (!x.r) return out;
    const own = new Map(x.r.methods.map(q => [q.name.toLowerCase(), q])), kids = new Map(x.kids.map(q => [q.name.toLowerCase(), q]));
    for (let i = m.line + 1; i < Math.min(m.end, x.r.code.length); i++) { const t = x.r.code[i].replace(/"[^"]*"/g, '""');
      for (const w of t.matchAll(/([A-Za-z_]\w*)(?:\s*\[[^\]]*\])?(?:\s*\.\s*([A-Za-z_]\w*))?/g)) { const a = w[1].toLowerCase(), y = w[2] && kids.get(a), q = y && y.r && y.r.methods.find(q => q.name.toLowerCase() === w[2].toLowerCase());
        if (q) out.set(mkey(y, q.name), { x: y, n: q.name, label: full(y, q.name) }); else if (own.has(a) && t[w.index - 1] !== '.' && !kids.has(a)) out.set(mkey(x, a), { x, n: own.get(a).name, label: full(x, own.get(a).name) }); } }
    return out; }
  function relOf(x, name) { const m = x.r.methods.find(q => q.name.toLowerCase() === name), me = mkey(x, name), out = callsOf(x, m), inn = new Map();
    for (const y of flat(root)) if (y.r && !y.loop) for (const q of y.r.methods) if (callsOf(y, q).has(me) && !(y === x && q === m)) inn.set(mkey(y, q.name), { x: y, n: q.name, label: full(y, q.name) });
    return { m, out, inn, self: out.has(me) }; }
  function over(r) { hover = r; for (const q of rows) delete q.e.dataset.h; if (!r || !r.m || !r.x.r) { say(); return; }
    const R = relOf(r.x, r.m); for (const q of rows) if (q.m) { const k = mkey(q.x, q.m); if (R.inn.has(k)) q.e.dataset.h = '\u2190'; else if (R.out.has(k) && q !== r) q.e.dataset.h = '\u2192'; }      // (<- from a caller, -> to what it calls: as in the line under the list)
    const first = r.x === root && root.r.methods[0] === R.m, names = M => [...new Set([...M.values()].map(v => v.label))].join(', ');
    const outs = new Map([...R.out].filter(([k]) => k !== mkey(r.x, r.m)));
    foot.textContent = R.m.name + (R.inn.size ? '  \u2190 ' + names(R.inn) : first ? ' \u00b7 the program starts here' : ' \u00b7 nothing calls it') + (outs.size ? '  \u2192 ' + names(outs) : '') + (R.self ? ' \u00b7 calls itself' : '');
    { const F = prof && figs(r.x, r.m); if (F && (F.ent || F.clk || F.code)) foot.textContent += ' \u00b7 ' + figText(F, r.m); }
    foot.title = R.m.name + ': ' + (R.inn.size ? 'called by ' + names(R.inn) : first ? 'the program starts here' : 'nothing in the program calls it') + (outs.size ? '; it calls ' + names(outs) : '') + (R.self ? '; it calls itself' : '') + '. Read from the text: a call through a pointer kept in a variable is not seen.'; }
  // ── drawing: the rows are made when the program's shape changes, and only marked at a stop ──
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  // (v260-pre5; rogloh, Parallax forum, 22 Dec 2026: with Profile on, "another small number which keeps the total counts for each method being
  // entered ... useful for finding those methods that are entered many times or [not] entered at all") THE PROFILE'S FIGURES, at the right of each
  // row while Profile is on: the times the method was entered (the workers count calls and cog starts: profEnt) and its share of the program's
  // clocks - its own lines', as the editor's line figures; what it calls is counted there. An object's row has its file's totals, so a folded
  // object still says where the calls and the time go. All cogs together, and every object of one file together (the profile is by source line).
  // "0": a method with code that was not entered and took no clocks since the profile began. Two cells of fixed width: nothing moves as they fill.
  let prof = null;
  const pfCell = () => { const e = mk('span', 'am-p'), n = mk('span', 'am-pe'), p = mk('span', 'am-pp'); e.append(n, p); return { e, n, p, was: '' }; };
  const kf = n => n < 1000 ? String(n) : n < 9950 ? (n / 1000).toFixed(1) + 'k' : n < 999500 ? Math.round(n / 1000) + 'k' : n < 9.95e6 ? (n / 1e6).toFixed(1) + 'M' : Math.round(n / 1e6) + 'M';
  const tf = s => s < 1e-3 ? Math.round(s * 1e6) + ' \u00b5s' : s < 1 ? +(s * 1e3).toPrecision(3) + ' ms' : +s.toPrecision(3) + ' s', pcf = p => p >= 99.95 ? '100%' : p >= 9.95 ? Math.round(p) + '%' : p >= 0.05 ? p.toFixed(1) + '%' : '<.1%';
  function profile(pr) {
    if (!pr) { if (prof) { prof = null; paint(); } return; }
    const by = new Map(), get = f => by.get(stem(f)) || by.set(stem(f), { clk: new Map(), ent: new Map(), all: 0, ents: 0 }).get(stem(f)); let total = 0;
    for (const [f, line, clk] of pr.lines) { const b = get(f); b.clk.set(line - 1, (b.clk.get(line - 1) || 0) + clk); b.all += clk; total += clk; }
    for (const [f, line, n] of pr.entries || []) { const b = get(f); b.ent.set(line - 1, (b.ent.get(line - 1) || 0) + n); b.ents += n; }
    prof = { by, total, secs: pr.freq ? pr.span / pr.freq : 0, freq: pr.freq || 0, counted: !!pr.entries }; paint();
  }
  function figs(x, name) {
    if (!prof || !x.r || x.loop) return null; const b = prof.by.get(stem(x.file)); let ent = 0, clk = 0, code = false;
    if (name === null) { if (b) { ent = b.ents; clk = b.all; } code = x.r.methods.length > 0; }
    else { const m = x.r.methods.find(q => q.name.toLowerCase() === name); if (!m) return null; const end = Math.min(m.end, x.r.code.length);
      for (let i = m.line + 1; i < end && !code; i++) if (x.r.code[i].trim()) code = true;
      if (b) { for (const [l, n] of b.ent) if (l >= m.line && l < m.end) ent += n; for (const [l, c] of b.clk) if (l >= m.line && l < m.end) clk += c; } }
    return { ent, clk, code, pct: prof.total ? 100 * clk / prof.total : 0 };
  }
  const figText = (F, name) => { const per = prof.secs > 0 && F.ent ? ` (${kf(Math.round(F.ent / prof.secs)) === '0' ? 'under 1' : kf(Math.round(F.ent / prof.secs))} a second)` : '';
    return (F.ent ? `entered ${F.ent.toLocaleString('en-US')} ${F.ent === 1 ? 'time' : 'times'}${per}` : F.clk ? 'not entered since the profile began: it was under way' : 'not entered since the profile began') + (F.clk ? `, ${pcf(F.pct)} of the clocks${prof.freq ? ' (' + tf(F.clk / prof.freq) + ')' : ''}` : ''); };
  function paint() {
    if (!el) return; el.classList.toggle('prof', !!prof); if (!on) return; const twice = new Map(); if (prof && root) for (const y of flat(root)) twice.set(stem(y.file), (twice.get(stem(y.file)) || 0) + 1);
    for (const r of rows) { const F = prof ? figs(r.x, r.m) : null, P = r.pf; if (!P) continue;
      const n = !F || !prof.counted ? '' : F.ent ? kf(F.ent) + '\u00d7' : F.clk || !F.code ? '' : '0', p = F && F.clk ? pcf(F.pct) : '', k = n + '|' + p + '|' + (F ? Math.round(F.pct) : '');
      if (k === P.was) { if (F) P.e.title = tipOf(r, F, twice); continue; } P.was = k; P.n.textContent = n; P.p.textContent = p; P.n.classList.toggle('z', n === '0'); P.p.style.setProperty('--p', F && F.pct >= 0.5 ? Math.min(100, F.pct).toFixed(1) + '%' : '0%');
      if (F) P.e.title = tipOf(r, F, twice); else P.e.removeAttribute('title'); }
    if (hover) over(hover);
  }
  const tipOf = (r, F, twice) => (r.m ? r.x.r.methods.find(q => q.name.toLowerCase() === r.m).name : title(r.x)) + ': ' + figText(F, r.m) + (r.m ? '. Its own lines: what it calls is counted there' : '. Its file\u2019s methods and lines together') + '. All cogs together' + ((twice.get(stem(r.x.file)) || 0) > 1 ? ', and every object of this file together' : '') + '.';
  function draw() {
    if (!on || !el) return; root = tree(); rel.clear(); openPath();
    const q = qbox ? qbox.value.trim().toLowerCase() : '', meth = new Map(), kept = new Set();
    const walk = x => { const M = x.r && !x.loop ? x.r.methods : [], ms = !q ? (isShut(x) ? [] : M) : title(x).toLowerCase().includes(q) ? M : M.filter(m => m.name.toLowerCase().includes(q)); meth.set(x, ms); let k = !q || ms.length > 0; for (const c of x.kids) if (walk(c)) k = true; if (k) kept.add(x); return k; }; if (root) walk(root);
    const all = flat(root).filter(x => kept.has(x));
    const now = JSON.stringify([q, all.map(x => [x.id, title(x), x.file, !!x.r, x.loop, isShut(x), meth.get(x).map(m => m.name + (m.pri ? '-' : ''))])]); if (now === shape) { const by = new Map(all.map(x => [x.id, x])); for (const r of rows) r.x = by.get(r.x.id) || r.x; mark(true); paint(); return; } shape = now;
    const at = list.scrollTop; band = mk('div', 'am-band'); band.hidden = true; list.replaceChildren(band); rows = []; hover = null; atRow = null;
    if (q && !all.length) list.append(mk('div', 'am-none', `Nothing here has \u201c${qbox.value.trim()}\u201d in its name.`));
    for (const x of all) {
      const pad = Math.min(x.depth, 8) * 10, h = mk('div', 'am-o'), tw = mk('button', 'am-tw', isShut(x) ? '▸' : '▾'), b = mk('button', 'am-n'); h.style.setProperty('--in', pad + 'px');
      const can = !!x.r && !x.loop && x.r.methods.length > 0; tw.style.visibility = can && !q ? '' : 'hidden'; tw.title = isShut(x) ? 'Show its methods' : 'Fold its methods away'; tw.setAttribute('aria-label', tw.title); tw.addEventListener('click', () => { const had = document.activeElement === tw; folds.set(x.id, !isShut(x)); draw(); if (had) { const n = rows.find(q => q.x.id === x.id && q.m === null), t2 = n && n.e.querySelector('.am-tw'); if (t2) t2.focus(); } /* (lane 3, comfort J: the fold mark pressed with Enter keeps the ring - the rows are made anew and it was lost) */ });
      b.append(mk('span', 'am-name', title(x))); if (x.name !== null) b.append(mk('span', 'am-file', x.r ? base2(x.file) : 'not found: ' + base2(x.file)));
      b.title = (x.name === null ? 'The top file, ' + base2(x.file) : `${title(x)}: ${base2(x.file)}${x.count !== undefined ? ` - ${Number.isNaN(x.n) ? x.count : x.n} of it` : ''}`) + (!x.r ? '. This file is in no tab and not among the added files or in the chosen folder: File, Add files... or Choose folder...' : x.loop ? '. It is an object of itself' : x.again ? '. The same file as above' : '') + (x.r ? '. Click to open it' : '');
      const say = mk('span', 'am-c'), pf = pfCell(); b.addEventListener('click', () => go(x, null)); h.append(tw, b, say, pf.e); list.append(h);
      /* (lane 3, comfort B: A ROW IS PRESSED ANYWHERE ALONG IT - the room for the cogs' tags and the profile's bar at its right, and the indent at its left, did nothing) */ h.title = b.title; h.addEventListener('click', e => { if (!e.target.closest('button')) go(x, null); }); rows.push({ x, m: null, e: h, say, pf });
      const ms = meth.get(x); if (!can || !ms.length) continue;
      const last = ms[ms.length - 1];
      for (const m of ms) { const r = mk('div', 'am-m' + (m.pri ? ' pri' : '') + (m === last ? ' last' : '')), mb = mk('button', 'am-n'), c = mk('span', 'am-c'); r.style.setProperty('--in', pad + 'px'); mb.append(mk('span', 'am-name', m.name)); mb.title = `${m.head}\n${base2(x.file)} line ${m.line + 1}. Click to go there`;
        const pf = pfCell(); mb.addEventListener('click', () => go(x, m.name)); r.append(mb, c, pf.e); list.append(r); r.title = mb.title; r.addEventListener('click', e => { if (!e.target.closest('button')) go(x, m.name); }); const row = { x, m: m.name.toLowerCase(), e: r, say: c, pf }; rows.push(row);
        r.addEventListener('mouseenter', () => over(row)); r.addEventListener('mouseleave', () => { if (hover === row) over(null); }); }
    }
    list.scrollTop = at; mark(true); paint();
  }
  // where a call or a cog is: { file, line (0-based), way } -> { x: the object, m: the method's name or null (a DAT line: PASM) }
  function placeOf(p) {
    if (!p || !p.file || !root) return null; let x = null; const f = stem(p.file);
    if (p.way) { x = root; for (const k of p.way) { let at = 0, hit = null; for (const y of x.kids) { if (k < at + y.n) { hit = y; break; } at += y.n; if (Number.isNaN(at)) break; } x = hit; if (!x) break; } if (x && stem(x.file) !== f) x = null; }
    if (!x) x = flat(root).find(y => stem(y.file) === f); if (!x || !x.r) return null;
    const m = x.r.methods.find(m => p.line >= m.line && p.line < m.end); return { x, m: m ? m.name.toLowerCase() : null }; }
  const rowOf = q => q && (rows.find(r => r.x === q.x && r.m === q.m) || rows.find(r => r.x === q.x && r.m === null));
  const still = () => { const f = document.getElementById('vp2-fly'); return !!(f && !f.checked) || !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); };
  const ink8 = c => (typeof Spin2Editor !== 'undefined' && Spin2Editor.COG_INK ? Spin2Editor.COG_INK[c & 7] : '#3aa860');
  function mark(quiet) {
    if (!on || !el) return; for (const r of rows) { r.e.classList.remove('path', 'here', 'at'); delete r.e.dataset.g; if (r.say.firstChild) r.say.replaceChildren(); }
    let here = null;
    if (cur) {
      const C = cur.calls || []; for (let i = C.length - 1; i >= 0; i--) { const r = rowOf(placeOf(C[i])); if (r) { r.e.classList.add('path'); if (r.m && !r.e.dataset.g) r.e.dataset.g = String(C.length - i); } }      // (numbered in the order of the calls, the cog's first method 1)
      const own = (cur.cogs || []).find(c => c.cog === cur.cog); here = rowOf(placeOf(C.length ? C[Math.min(sel, C.length - 1)] : own)); if (here) here.e.classList.add('here');
      const by = new Map(); for (const c of cur.cogs || []) { const p = placeOf(c), r = rowOf(p); if (r) { if (!by.has(r)) by.set(r, []); by.get(r).push({ ...c, p }); } }
      for (const [r, L] of by) { const bx = mk('span', 'am-cogs'); bx.dataset.cogs = L.map(c => c.cog).join(', '); L.forEach(c => { const b = mk('button', c.cog === cur.cog ? 'sel' : '', String(c.cog)); b.dataset.cog = c.cog; b.style.setProperty('--cog', ink8(c.cog));
          b.title = `Cog ${c.cog} is at ${base2(c.file)} line ${c.line + 1}${c.pasm && !c.p.m ? ' (PASM)' : ''}. ${c.cog === cur.cog ? 'It is the cog shown' : 'Click to show this cog'}`; b.addEventListener('click', () => { if (cur && cur.toCog) cur.toCog(c.cog); }); bx.append(b); }); r.say.append(bx); }
    }
    // the band: one bar that goes from row to row (at once when it first comes, with the Fly box unticked, or when the rows were made anew)
    if (band) { const was = !band.hidden && !quiet && !still(); if (!here) band.hidden = true; else { band.style.transition = was ? '' : 'none'; band.hidden = false; band.style.height = here.e.offsetHeight + 'px'; band.style.transform = `translateY(${here.e.offsetTop}px)`; if (!was) { void band.offsetHeight; band.style.transition = ''; } } }
    if (here && !quiet && !browse) { const a = here.e.offsetTop, h = here.e.offsetHeight; if (a < list.scrollTop + 4 || a + h > list.scrollTop + list.clientHeight - 4) list.scrollTop = Math.max(0, a - list.clientHeight / 3); }
    caret(); if (!hover) say();
  }
  // the method the caret is in, in the file in front: a thin bar (the object last clicked in the map, when the file is used more than once)
  function caret() { for (const r of rows) r.e.classList.remove('at'); atRow = null; const P = project(), E = window.editor; if (!on || !P || !P.active || !root || !E || !E.sel) { calls(); return; }
    const f = base(P.active.name), N = flat(root).filter(x => base(x.file) === f && x.r), x = N.find(x => x.id === lastId) || N[0]; if (!x) { calls(); return; }
    const l = E.sel.head.line, m = x.r.methods.find(m => l >= m.line && l < m.end), r = rowOf({ x, m: m ? m.name.toLowerCase() : null }); if (r) r.e.classList.add('at'); atRow = m ? { x, m: m.name.toLowerCase() } : null; calls(); }
  // the calls pane: the method shown at a stop (until the person clicks about), else the caret's
  function calls() { if (!callsEl || !callsOn || !root) return; const hr = rows.find(r => r.m && r.e.classList.contains('here')), r = (cur && !browse && hr) || atRow || hr || null, head = mk('div', 'am-ch');
    if (!r || !r.x.r || !r.x.r.methods.some(q => q.name.toLowerCase() === r.m)) { head.textContent = 'Calls'; callsEl.replaceChildren(head, mk('div', 'am-cn', 'Click a method, or put the caret in one: what calls it and what it calls are listed here.')); return; }
    const R = relOf(r.x, r.m), me = mkey(r.x, r.m), first = r.x === root && root.r.methods[0] === R.m, box = mk('div', 'am-cl'); head.textContent = full(r.x, R.m.name); head.title = R.m.head;
    const add = (g, v, tip) => { const b = mk('button', 'am-ce'); b.dataset.rel = g + v.label; b.append(mk('span', 'am-cg', g), mk('span', 'am-name', v.label)); b.title = tip; b.addEventListener('click', () => go(v.x, v.n)); box.append(b); };
    if (!R.inn.size) box.append(mk('div', 'am-cn', first ? 'the program starts here' : 'nothing calls it'));
    for (const v of R.inn.values()) add('\u2190', v, `${v.label} calls ${R.m.name}. Click to go to ${v.label}`);
    for (const [k, v] of R.out) if (k !== me) add('\u2192', v, `${R.m.name} calls ${v.label}. Click to go there`);
    if (R.self) box.append(mk('div', 'am-cn', 'it calls itself'));
    callsEl.replaceChildren(head, box); }
  const showCalls = (want, keep = true) => { callsOn = !!want; if (callsEl) callsEl.hidden = !callsOn; const b = el && el.querySelector('.am-cb'); if (b) { b.classList.toggle('on', callsOn); b.setAttribute('aria-pressed', callsOn ? 'true' : 'false'); } if (keep) try { localStorage.setItem(CKEY, callsOn ? '1' : '0'); } catch (e) {} if (callsOn) calls(); };
  function say() { const all = flat(root), files = new Set(all.map(x => base(x.file))), ms = [...files].reduce((n, f) => { const x = all.find(y => base(y.file) === f); return n + (x && x.r ? x.r.methods.length : 0); }, 0), n = all.length, p = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
    const t = browse && cur ? `Browsing ${browse} - cog ${cur.cog} has not moved` : `${p(files.size, 'file')}, ${p(n, 'object')}, ${p(ms, 'method')}`; foot.textContent = foot.title = t; }
  // ── a click: the method's own line in the text as it is now, a third of the way down; the caret on its name ──
  async function go(x, name) {
    const P = project(); if (!P) return; lastId = x.id; let d = P.docs.find(q => base(q.name) === base(x.file)); if (!d) d = await P.openObject(x.file); else if (P.active !== d) P.activate(d); if (!d) return;
    const L = parse(editor.buf.text).methods, m = name && L.find(q => q.name.toLowerCase() === name.toLowerCase()); browse = name || base2(x.file);
    const line = m ? m.line : 0, ch = m ? Math.max(0, editor.buf.lines[line].search(new RegExp('\\b' + name + '\\b', 'i'))) : 0, pos = { line, ch };
    editor.setSelection(pos, pos); if (m) { const sc = editor.scroller, T = editor.tops; if (T && T[line] != null) sc.scrollTop = Math.max(0, Math.round(T[line] - sc.clientHeight / 3)); } else editor.scroller.scrollTop = 0; editor.scroller.scrollLeft = 0;
    editor.focus(); caret(); if (!hover) say(); }
  // ── the colours are the editor's: its ground, its method names, its object names ──
  let inkWas = '';
  const mix = (a, b, k) => `rgb(${[0, 1, 2].map(i => Math.round(a[i] + (b[i] - a[i]) * k)).join(',')})`;
  function ink() { const E = window.editor; if (!E || !el || !E.theme) return; const st = k => E.style(k) || {}, col = c => { const q = Spin2Editor.rgb(c); return `rgb(${q.slice(0, 3).map(Math.round).join(',')})`; };
    const fill = k => { const s = st(k), f = Array.isArray(s.fill) ? s.fill : [s.fill || '#dde2ea']; const S = f.map((c, i) => { const [cc, at] = String(c).split('@'); return `${col(cc)} ${Math.round(100 * (at !== undefined ? +at : f.length === 1 ? 0 : i / (f.length - 1)))}%`; }); if (S.length === 1) S.push(S[0].replace(/ 0%$/, ' 100%')); return `linear-gradient(${s.sweep === 'diag' ? '100deg' : s.sweep ? '90deg' : '180deg'}, ${S.join(', ')})`; };
    const one = k => { const f = st(k).fill; return col(String(Array.isArray(f) ? f[f.length >> 1] : f || '#8d99a6').split('@')[0]); };
    const bg = E.plain ? '#000000' : E.theme.background || '#101418', q = Spin2Editor.rgb(bg), dark = 0.299 * q[0] + 0.587 * q[1] + 0.114 * q[2] < 128;
    // (the tints and the cogs' numbers too, by the editor's ground: in style.css the build would turn them for the light app themes, where the editor may still be dark)
    const V = { '--am-pathbg': dark ? 'rgba(80, 140, 230, .24)' : 'rgba(40, 110, 220, .16)', '--am-herebg': dark ? 'rgba(255, 205, 50, .26)' : 'rgba(255, 200, 0, .38)', '--am-edge': dark ? '#e0b93a' : '#c79200', '--am-hover': 'rgba(140, 160, 190, .16)', '--am-num': dark ? '#8fbcf5' : '#1d5fc0', '--am-line': dark ? 'rgba(150, 165, 190, .28)' : 'rgba(60, 75, 100, .3)', '--am-bg': bg, '--am-method': fill('methodDecl'), '--am-object': fill('objDecl'), '--am-text': one('text'), '--am-dim': one('comment'),
      // (v260-pre40, the audit's 41) THE MAP IS ONE PIECE: its head, filter box, Calls pane and foot go by the editor's ground as its list does - the list keeps
      // the editor's colours in a light app theme, and a light head and foot around a dark list made it two things
      '--am-bar': mix(q, dark ? [255, 255, 255] : [0, 0, 0], dark ? 0.035 : 0.045), '--am-rule': mix(q, dark ? [255, 255, 255] : [0, 0, 0], dark ? 0.13 : 0.16), '--am-field': mix(q, dark ? [0, 0, 0] : [255, 255, 255], dark ? 0.28 : 0.6),
      '--am-quiet': mix(q, dark ? [223, 229, 238] : [28, 34, 48], 0.68), '--am-ink': mix(q, dark ? [223, 229, 238] : [28, 34, 48], 0.9), '--sb-thumb': dark ? '#454e5e' : '#b4bcc8', '--sb-thumb-hot': dark ? '#6a768b' : '#8d98a8' }, k = JSON.stringify(V); if (k === inkWas) return; inkWas = k;
    for (const n in V) el.style.setProperty(n, V[n]); list.style.colorScheme = el.style.colorScheme = dark ? 'dark' : 'light'; }
  // ── on and off, the width, and when it is read again ──
  function soon(ms = 250) { clearTimeout(readT); readT = setTimeout(draw, ms); }
  const label = () => { const b = $('appmap-btn'); if (b) b.classList.toggle('on', !!on); };
  function show(want, keep = true) { on = !!want; if (el) el.hidden = !on; if (keep) try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) {} label(); if (on) { shape = ''; ink(); draw(); mark(); } window.dispatchEvent(new Event('resize')); }
  let lastBuild = null;
  function install() {
    el = $('appmap'); if (!el || !project()) return; list = el.querySelector('.am-list'); foot = el.querySelector('.am-foot');
    // (lane 3, comfort J: THE KEYBOARD WORKS ALONE) THE MAP IS WALKED WITH THE ARROWS, as a tree is everywhere: Up and Down go to the row above and below, Home and End to the first
    // and the last, Right shows an object's methods and Left folds them away (from a method, Left goes to its object). Enter goes there, as a click (the row is a button). Tab
    // went through every row and every fold mark one by one, and that was all there was.
    list.addEventListener('keydown', e => { const t = e.target; if (!t || !t.classList || !t.classList.contains('am-n') || e.ctrlKey || e.altKey || e.metaKey) return;
      const i = rows.findIndex(r => r.e === t.parentElement); if (i < 0) return; const r = rows[i], to = j => { const n = rows[Math.max(0, Math.min(rows.length - 1, j))]; if (n) { const b = n.e.querySelector('.am-n'); b.focus(); b.scrollIntoView({ block: 'nearest' }); } };
      const fold = shut => { const tw = r.e.querySelector('.am-tw'); if (!tw || tw.style.visibility === 'hidden' || isShut(r.x) === shut) return false; folds.set(r.x.id, shut); draw(); const n = rows.find(q => q.x.id === r.x.id && q.m === null); if (n) n.e.querySelector('.am-n').focus(); return true; };
      let did = true;
      if (e.key === 'ArrowDown') to(i + 1); else if (e.key === 'ArrowUp') to(i - 1); else if (e.key === 'Home') to(0); else if (e.key === 'End') to(rows.length - 1);
      else if (e.key === 'ArrowRight') { if (r.m !== null || !fold(false)) { if (r.m === null && rows[i + 1] && rows[i + 1].x === r.x && rows[i + 1].m !== null) to(i + 1); } }
      else if (e.key === 'ArrowLeft') { if (r.m !== null) to(rows.findIndex(q => q.x === r.x && q.m === null)); else fold(true); }
      else did = false;
      if (did) { e.preventDefault(); e.stopPropagation(); } });
    qbox = el.querySelector('.am-q'); callsEl = el.querySelector('.am-calls');
    if (qbox) { qbox.addEventListener('input', () => draw()); qbox.addEventListener('keydown', e => { if (/^F\d+$/.test(e.key)) return; /* (lane 3, comfort C H: a function key is the app's here too - F5 was the browser's and loaded the page anew) */ e.stopPropagation(); if (e.key === 'Escape') { qbox.value = ''; draw(); editor.focus(); } }); }
    { const b = el.querySelector('.am-cb'); if (b) b.addEventListener('click', () => showCalls(!callsOn)); let was = false; try { was = localStorage.getItem(CKEY) === '1'; } catch (e) {} showCalls(was, false); }
    el.querySelector('.am-x').addEventListener('click', () => { show(false); editor.focus(); });
    const wide = w => { el.style.width = Math.max(150, Math.min(460, Math.round(w))) + 'px'; }; try { const w = +localStorage.getItem(WKEY); if (w) wide(w); } catch (e) {}
    const grip = el.querySelector('.am-grip'); grip.addEventListener('pointerdown', e => { e.preventDefault(); const x0 = e.clientX, w0 = el.offsetWidth; grip.setPointerCapture(e.pointerId); grip.classList.add('on');
      const mv = q => { wide(w0 + q.clientX - x0); window.dispatchEvent(new Event('resize')); }, up = () => { grip.removeEventListener('pointermove', mv); grip.classList.remove('on'); try { localStorage.setItem(WKEY, String(el.offsetWidth)); } catch (e) {} }; grip.addEventListener('pointermove', mv); grip.addEventListener('pointerup', up, { once: true }); grip.addEventListener('pointercancel', up, { once: true }); });
    // (lane 3: as every dragged divider - STYLE-GUIDE 8 - a double click puts the usual width back)
    grip.title = 'Drag to make the app map wider or narrower; double-click: its usual width'; grip.addEventListener('dblclick', () => { el.style.width = ''; try { localStorage.removeItem(WKEY); } catch (e) {} window.dispatchEvent(new Event('resize')); });
    editor.on('change', () => { if (on) soon(); }); editor.on('cursor', () => { if (on) caret(); }); project().on('active', () => { if (on) caret(); }); project().on('change', () => { if (on) soon(); }); project().on('top', () => { if (on) soon(0); });
    setInterval(() => { if (!on) return; ink(); const l = build() && build().last; if (l !== lastBuild) { lastBuild = l; asked.clear(); found.clear(); soon(0); } }, 700);
    let was = false; try { was = localStorage.getItem(KEY) === '1'; } catch (e) {} show(was, false);
  }
  // ── what the call path hands on (src/callpath.js) ──
  const stop = (s, i) => { clearTimeout(dimT); cur = s; sel = i | 0; browse = ''; if (el) el.classList.remove('run'); if (on) { draw(); mark(); } };
  const picked = i => { sel = i; browse = ''; if (on) mark(); };
  const running = () => { clearTimeout(dimT); dimT = setTimeout(() => { if (el) el.classList.add('run'); }, 350); };
  const end = () => { clearTimeout(dimT); cur = null; browse = ''; auto.clear(); if (el) el.classList.remove('run'); if (on) draw(); };
  return { install, show, toggle: () => show(!on), get on() { return on; }, stop, picked, running, end, parse, draw,
    // for the checks: a line a row, "  name|file|marks|cogs"
    get rows() { return rows.map(r => ({ name: r.m || title(r.x), object: r.m ? title(r.x) : null, id: r.x.id, file: r.x.file, path: r.e.classList.contains('path'), here: r.e.classList.contains('here'), at: r.e.classList.contains('at'), n: r.e.dataset.g || '', rel: r.e.dataset.h || '', cogs: (q => q ? (/,/.test(q.dataset.cogs) ? 'cogs ' : 'cog ') + q.dataset.cogs : '')(r.say.firstChild) })); }, get foot() { return foot ? foot.textContent : ''; }, showCalls, get calls() { return callsEl && !callsEl.hidden ? { of: (callsEl.querySelector('.am-ch') || {}).textContent, list: [...callsEl.querySelectorAll('.am-ce')].map(b => b.dataset.rel).join(' '), note: [...callsEl.querySelectorAll('.am-cn')].map(b => b.textContent).join(' | ') } : null; }, filter: t => { if (qbox) { qbox.value = t; draw(); } }, profile, get figs() { return rows.map(r => ({ name: r.m || title(r.x), object: r.m ? title(r.x) : null, n: r.pf.n.textContent, p: r.pf.p.textContent, tip: r.pf.e.title || '' })); }, get profOn() { return !!(el && el.classList.contains('prof')); }, get bandY() { return band && !band.hidden ? band.style.transform : null; } };
})();
