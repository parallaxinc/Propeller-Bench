// SOLVE, THE PAGE'S PART (v259-pre4): the WORKING LINE under the line the debugger stands on. What the chip's thread says of
// the line's expressions (src/solve.js: each piece, its value if it is worked out, which operation is next) is laid out here
// as the line again, every piece worked out standing as its value in the middle of the text it came from; src/editor.js
// draws it (solveView). THE TEXT ITSELF NEVER CHANGES.
(function (root) {
  const WORD = /[A-Za-z0-9_]/;
  const isBool = op => /^(?:<|>|<=|>=|=<|=>|==|<>|\+<|\+>|\+<=|\+>=|<\.|>\.|<=\.|>=\.|==\.|<>\.|and|or|xor|not|&&|\|\||\^\^|!!)$/i.test(op);
  const opAt = (T, c) => c < 0 ? '' : (/^(?:and|or|xor|not)\b/i.exec(T.slice(c)) || /^[<>=+\-*\/&|^!~.#?:]+/.exec(T.slice(c)) || [''])[0];
  const isFloat = op => /\.$/.test(op) && !isBool(op);
  // the end of the token at c (the P2's compiler gives where the last one begins; the P1's its last character)
  function tokenEnd(T, c, exact) {
    if (exact) return c + 1;
    let q = false; for (let i = 0; i < c; i++) if (T[i] === '"') q = !q;
    if (q) { const j = T.indexOf('"', c); return j < 0 ? T.length : j + 1; }
    const m = /^(?:"[^"]*"|\$[0-9A-Fa-f_]+|%%?[0-9A-Za-z_"]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?|[A-Za-z_]\w*|\+\+|--|~~|!!|\?\?)/.exec(T.slice(c));
    return c + (m ? m[0].length : 1);
  }
  function num(v, how) {
    if (how === 'bool' && (v === 0 || v === -1)) return v ? 'TRUE' : 'FALSE';
    if (how === 'float') { const f = new Float32Array(new Int32Array([v]).buffer)[0]; return Number.isFinite(f) ? String(+f.toPrecision(6)) : String(f); }
    if (how === 'hex') return '$' + (v >>> 0).toString(16).toUpperCase();
    return String(v);
  }
  // (v259-pre13; Chip: "In Solve, show what x := y++ does to y" - "yes") WHAT A PIECE CHANGES: a variable stepped, cleared or set in the middle of an
  // expression - y++, ++y, buf[i]--, y~, y~~, (z := 3). mark() gives the compiler's pieces back with such terms marked (kind 6): they are
  // operations of their own then, boxed before they are done - "x := y++" had none, and Solve went by it. In a plan, fx has those that are done: the
  // name (its index as it was worked out) for the page to read from the chip and say behind the line: "y is now 4".
  const VAR = '[A-Za-z_]\\w*(?:\\s*\\[[^\\]]*\\]|\\s*\\.\\s*[A-Za-z_]\\w*)*', POST = new RegExp('^(' + VAR + ')\\s*(?:\\+\\+|--|~~?|!!?|\\?\\??|\\\\.+)$'), PRE = new RegExp('^(?:\\+\\+|--|\\?\\??|!!)\\s*(' + VAR + ')$');
  const SET = new RegExp('^(' + VAR + ')\\s*([^\\s\\w\\[\\]().@$%"]*=)');      // (z := y * 2, in the middle of an expression)
  const bare = t => { t = t.trim(); for (let m; (m = /^\(([^()]*)\)$/.exec(t));) t = m[1].trim(); return t; };
  const changes = src => { const t = bare(src), m = POST.exec(t) || (/^!!/.test(t) ? null : PRE.exec(t)); return m ? m[1] : null; };
  const sets = w => /=$/.test(w) && !/^(?:==|<=|=<|=>|<>|===|\+<=|\+>=)$/.test(w);
  function mark(map, textOf, p1) {
    if (!map || !map.exprs || !map.exprs.length || !map.files) return map; const E = map.exprs.slice(), L = new Map();
    for (let i = 0; i < E.length; i += 9) { if (E[i + 8] !== 1 && E[i + 8] !== 2) continue; if (E[i + 3] !== E[i + 5]) continue; const f = E[i + 2]; if (!L.has(f)) { let t = ''; try { t = textOf(map.files[f]) || ''; } catch (e) {} L.set(f, t.split(/\r?\n/)); }
      const T = L.get(f)[E[i + 3] - 1]; if (T === undefined) continue; if (changes(T.slice(E[i + 4], tokenEnd(T, E[i + 6], p1)))) E[i + 8] = 6; }
    return { ...map, exprs: E };
  }
  // lines: the file's; L: the line the debugger stands on (0-based); S: the thread's { nodes, next, at }; chip 'p1' | 'p2'
  // -> { line, text (the lines of a continued one joined), pieces: [{ c0, c1, text, kind: 'raw' | 'value' | 'final' }], box:
  //      { c0, c1 } | null, next: the operation to come as text, dim: [[c0, c1]] } or null when the text is not what was compiled
  function plan(lines, L, S, chip) {
    if (!S || !S.nodes || !S.nodes.length || L < 0 || L >= lines.length) return null;
    const p1 = chip === 'p1', N = S.nodes.map((n, i) => ({ ...n, i, kids: [] })); for (const n of N) if (n.up >= 0) N[n.up].kids.push(n);
    let roots = N.filter(n => n.up < 0);
    const rootOf = n => { while (n.up >= 0) n = N[n.up]; return n; };
    // the line and the ones it goes on to (Spin2's ...), as one text
    const join = at => { let T = lines[at] || '', map = [[at, 0, 0]], l = at; if (!p1) for (let m; (m = /\.\.\.\s*(?:'.*)?$/.exec(T)) && l + 1 < lines.length && l - at < 40;) { T = T.slice(0, m.index).trimEnd() + ' '; const nx = lines[++l], ind = nx.length - nx.trimStart().length; map.push([l, ind, T.length]); T += nx.slice(ind); }
      return { T, map, last: l }; };
    let J = join(L), at = L; const act = S.next >= 0 ? rootOf(N[S.next]) : roots.filter(r => r.v !== null || r.kids.some(k => k.v !== null)).pop() || roots[0];
    if (act.l0 - 1 < L || act.l0 - 1 > J.last) { at = act.l0 - 1; J = join(at); }
    const T = J.T, flat = (l, c) => { const m = J.map.find(x => x[0] === l - 1); return m ? c - m[1] + m[2] : -1; };
    roots = roots.filter(r => r.l0 - 1 >= at && r.l1 - 1 <= J.last);
    // a text the pieces do not fit (a word replaced by the preprocessor) is not guessed at
    let bad = false;
    const place = (l0, c0, l1, c1) => { let a = flat(l0, c0), b = flat(l1, c1); if (a < 0 || b < a || b >= T.length) { bad = true; return [0, 0]; }
      let q = 0; for (let i = 0; i < a; i++) if (T[i] === '"') q++; if (q & 1) a = T.lastIndexOf('"', a - 1);
      if (a > 0 && WORD.test(T[a]) && WORD.test(T[a - 1]) && T[a - 1] !== '"') bad = true;
      return [a, tokenEnd(T, b, p1)]; };
    const setup = n => { [n.s, n.e] = place(n.l0, n.c0, n.l1, n.c1); [n.is, n.ie] = n.in ? place(...n.in) : [n.s, n.e]; const src = T.slice(n.is, n.ie);
      n.word = n.k === 3 || n.k === 5 ? opAt(T, n.op < 0 ? -1 : flat(n.l0, n.op)) : n.k === 2 ? opAt(src, 0) : ''; n.src = src; n.kids.forEach(setup); };
    roots.forEach(setup); if (bad) return null;
    const fl = w => isFloat(w) || /^(?:<|>|<=|>=|==|<>)\.$/.test(w);
    const how = (n, up) => n.k !== 0 && isBool(n.word) ? 'bool' : (n.k === 3 || n.k === 2) && isFloat(n.word) || /^(?:FLOAT|FSQRT|FABS|FFRAC)\b/i.test(n.src) || (up && fl(up.word) && n.k < 2) ? 'float' : /^@/.test(n.src) || (up && up.k === 1 && /^(?:byte|word|long)\s*\[/i.test(up.src) && up.kids[0] === n) ? 'hex' : 'int';      // (an address: as the windows show it)
    const literal = n => !n.kids.length && /^\+?-?(?:\$[0-9A-Fa-f_]+|%%?[0-9_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?|"[^"]*")$/.test(n.src.trim());      // (a number as it is written stays as it is written)
    const anyLeft = N.some(n => n.next), pieces = [], dim = [];
    let c = T.length - T.trimStart().length, end = (() => { let q = false; for (let i = 0; i < T.length; i++) { if (T[i] === '"') q = !q; else if (!q && (T[i] === "'" || T[i] === '{')) return i; } return T.length; })(); end = T.slice(0, end).trimEnd().length;
    for (const r of roots) end = Math.max(end, r.e);
    const raw = to => { if (to > c) pieces.push({ c0: c, c1: to, text: T.slice(c, to), kind: 'raw' }); c = Math.max(c, to); };
    (function walk(L2, up) { for (const n of L2.slice().sort((a, b) => a.s - b.s)) { if (n.s < c) continue;
      if (n.v !== null && !literal(n)) { raw(n.s); const op = n.oper || n.kids.length; pieces.push({ c0: n.s, c1: n.e, text: num(n.v, how(n, up)), kind: op ? (n.up < 0 && !anyLeft ? 'final' : 'value') : 'read' }); c = n.e; if (op) dim.push([n.s, n.e]); }
      else walk(n.kids, n); } })(roots, null);
    raw(end);
    let box = null, next = '';
    if (S.next >= 0) { const n = N[S.next]; box = { c0: n.is, c1: n.ie };
      next = pieces.map(p => p.c1 <= n.is || p.c0 >= n.ie ? '' : p.kind === 'raw' ? p.text.slice(Math.max(0, n.is - p.c0), Math.max(0, n.ie - p.c0)) : p.text).join('').replace(/\s+/g, ' ').trim(); }
    const line = pieces.map(p => p.text).join('');
    // what has been changed on the way: each variable once, in the order of the line
    const fx = [], whole = n => { let nm = n.k < 3 ? changes(n.src) : null; if (!nm && n.k === 1) { const m = SET.exec(n.src); if (m && sets(m[2])) nm = m[1]; } if (!nm) return null;
      const s0 = n.is + n.src.indexOf(nm); for (const k of n.kids.slice().sort((a, b) => b.s - a.s)) if (k.s > s0 && k.e <= s0 + nm.length && k.v !== null) nm = nm.slice(0, k.s - s0) + (k === n.kids[0] && /^(?:byte|word|long)\s*\[/i.test(nm) ? num(k.v, 'hex') : k.v) + nm.slice(k.e - s0); return nm.replace(/\s+/g, ''); };
    (function walk(L2) { for (const n of L2.slice().sort((a, b) => a.s - b.s)) { walk(n.kids); if (n.v === null) continue; const nm = whole(n); if (nm && !fx.some(f => f.name.toLowerCase() === nm.toLowerCase())) fx.push({ name: nm, word: /^\w+/.exec(nm)[0], rest: nm.replace(/^\w+/, '') }); } })(roots);
    return { call: S.next >= 0 && !!S.nodes[S.next].call /* (the operation to come is a method called) */, line: at, text: T, pieces, box, next, dim, says: line, fx, now: '' };
  }
  // the changed variables' values, asked of the chip (ask(f) -> a value as text, or null) -> "y is now 4 · buf[2] is now 0"
  const said = (P, ask) => Promise.all(P.fx.map(f => Promise.resolve(ask(f)).then(v => v == null ? '' : `${f.name} is now ${v}`, () => ''))).then(L => { P.now = L.filter(Boolean).join(' · '); return P.now; });
  // long[$18E4][3]: { a, n } its place and size in hub, or null
  const place = name => { const m = /^(byte|word|long)\[\$([0-9A-F]+)\](?:\[(-?\d+)\])?$/i.exec(name); if (!m) return null; const n = { byte: 1, word: 2, long: 4 }[m[1].toLowerCase()]; return { a: parseInt(m[2], 16) + n * (m[3] | 0), n }; };
  const hubValue = (b, o, n) => String(n === 1 ? b[o] : n === 2 ? b[o] | b[o + 1] << 8 : b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24);
  // a hover's title as its value: "y = 4"
  const valueOf = r => { const m = r && / = (.*)$/.exec(String(r.title || '')); return m && !r.unreadable ? m[1].trim() : null; };
  root.SolveView = { plan, mark, said, valueOf, place, hubValue };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SolveView;
})(typeof self !== 'undefined' ? self : globalThis);
