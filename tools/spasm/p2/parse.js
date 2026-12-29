// The Spin2 reader of the Spin2-to-PASM compiler: text -> { con, vars, objs, methods, dat }.
// Written for the P2 lane (the P1 lane's tools/spasm/parse.js is not touched; the shape is the same).
'use strict';
const BLOCKS = /^(con|var|obj|pub|pri|dat)\b/i;
const BIN = {   // operator -> [level, name]; a lower level binds tighter
  '>>': 2, '<<': 2, 'sar': 2, 'ror': 2, 'rol': 2, 'rev': 2, 'zerox': 2, 'signx': 2,
  '&': 3, '^': 4, '|': 5,
  '*': 6, '/': 6, '+/': 6, '//': 6, '+//': 6, 'sca': 6, 'scas': 6, 'frac': 6, '*.': 6, '/.': 6,
  '+': 7, '-': 7, '+.': 7, '-.': 7, 'pow': 7, '#>': 8, '<#': 8, 'addbits': 9, 'addpins': 9,
  '<': 10, '+<': 10, '<=': 10, '+<=': 10, '==': 10, '<>': 10, '>=': 10, '+>=': 10, '>': 10, '+>': 10, '<=>': 10, '<.': 10, '>.': 10, '<>.': 10, '==.': 10, '<=.': 10, '>=.': 10,
  '&&': 12, 'and': 12, '^^': 13, 'xor': 13, '||': 14, 'or': 14,
};
const UNARY = new Set(['!', '-', 'abs', 'encod', 'decod', 'bmask', 'ones', 'sqrt', 'qlog', 'qexp', 'fabs', 'fsqrt']);
const V51 = new Set(['pow', 'log2', 'log10', 'log', 'exp2', 'exp10', 'exp']);   // words of {Spin2_v51}: plain names before it
let VER = 0;   // the {Spin2_vNN} of the file being read
const f32 = new Float32Array(1), u32a = new Uint32Array(f32.buffer); const fbits = v => { f32[0] = v; return u32a[0] | 0; };
const SIZES = { byte: 1, word: 2, long: 4 };
const TOK = /\s+|'.*|(\$[0-9a-f_]+|%%[0-3_]+|%[01_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:e[+-]?\d+)?)|("(?:[^"]*)")|([a-z_][a-z_0-9]*)|(\.\.\.|\.\.|:=:|<=\.|>=\.|<>\.|==\.|\+\.|-\.|\*\.|\/\.|<\.|>\.|<=>|\+<=|\+>=|\+\/\/|:=|==|<>|<=|>=|\+<|\+>|\+\/|\/\/|<<|>>|#>|<#|&&|\|\||\^\^|!!|\+\+|--|~~|\?\?|@@|\^@|\.\[|[-+*\/&|^!~<>=@#\\?:,()\[\].`])/gi;

let SCOPE = null;     // the names of the method being read that have a type: a structure or a pointer (name -> its declaration)
let METHODS = new Set();   // the method names of the file being read: name(..):n is a pointer call's result count only for other names
const latin1 = s => Array.from(s, c => c.charCodeAt(0) & 255);
class SpinError extends Error { constructor(msg, line) { super('line ' + line + ': ' + msg); this.line = line; } }

// the text without block comments (their line breaks stay), cut into logical lines with their indentation
function lines(text, defs, ctx) {
  text = text.replace(/\r\n?/g, '\n'); if (text.includes('\t')) text = text.split('\n').map(l => { if (!l.includes('\t')) return l; let o = ''; for (const ch of l) o += ch === '\t' ? ' '.repeat(8 - o.length % 8) : ch; return o; }).join('\n');   // tabs go to columns of 8, as PNut takes them
  let out = '', depth = 0, inStr = false, inLine = false, held = 0;   // held: line ends inside a { } comment - it joins the lines (their line ends follow the joined line, so line numbers stay)
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\n') { if (depth) { held++; continue; } inLine = false; inStr = false; out += ch + '\n'.repeat(held); held = 0; continue; }
    if (depth) { if (ch === '{') depth++; else if (ch === '}') depth--; continue; }
    if (inLine) { out += ch; continue; }
    if (inStr) { if (ch === '"') inStr = false; out += ch; continue; }
    if (ch === '"') { inStr = true; out += ch; continue; }
    if (ch === "'") { inLine = true; out += ch; continue; }
    if (ch === '{') { depth = 1; continue; }
    out += ch;
  }
  return prep(out.split('\n'), defs, ctx || {});
}
// THE PREPROCESSOR, AS PNut-TS HAS IT (first on a line): #DEFINE NAME [value], #UNDEF, #IFDEF, #IFNDEF, #ELSEIFDEF,
// #ELSEIFNDEF, #ELSE, #ENDIF, #ERROR, #WARN, #INCLUDE "file", #PRAGMA EXPORTDEF NAME. A line left out is an empty line.
// A NAME WITH A VALUE is put in place of the name in the lines that follow: the WHOLE word, in the SAME CASE (his word,
// 14 Dec: "Match by case"), not in a string or a comment, not in a directive. (#IFDEF takes the name in any case, as
// PNut-TS does.) A name without a value is a flag only. THE DEFINES ARE EACH FILE'S OWN: an included file and a child
// object start with the names given to the compiler and those some file before has exported, and nothing of theirs
// comes back. ctx: { inc(name) -> text, exported: Map, warns: [], file, depth }.
function prep(L, defs, ctx) {
  const D = new Map(); for (const x of defs || []) D.set(String(x), ''); if (ctx.exported) for (const [k, v] of ctx.exported) D.set(k, v);
  if (!L.some(l => /^\s*#[a-z]/i.test(l)) && ![...D.values()].some(v => v)) return L;
  const has = a => { const la = a.toLowerCase(); for (const k of D.keys()) if (k.toLowerCase() === la) return true; return false; }, st = []; let on = true, vals = [...D.values()].some(v => v); const out = [], om = []; let inc = false;   // om: where each line of out comes from, [file, line]
  const subst = l => { for (let n = 0; n < 8; n++) { let ch = false; const q = l.replace(/"[^"]*"/g, m => ' '.repeat(m.length)), cm = q.indexOf("'"), code = cm >= 0 ? l.slice(0, cm) : l;
      const t = code.replace(/"[^"]*"|[A-Za-z_][A-Za-z_0-9]*/g, w => { if (w[0] === '"') return w; const v = D.get(w); if (v === undefined || v === '') return w; ch = true; return v; }); if (!ch) break; l = t + (cm >= 0 ? l.slice(cm) : ''); } return l; };
  L.forEach((l, i) => { const m = /^\s*#(define|undef|ifdef|ifndef|elseifdef|elseifndef|else|endif|error|warn|pragma|include)\b\s*(.*)$/i.exec(l); if (!m) { out.push(on ? (vals ? subst(l) : l) : ''); om.push([ctx.file || '', i + 1]); return; }
    const d = m[1].toLowerCase(), rest = m[2].replace(/"[^"]*"/g, x => x.replace(/'/g, '\x01')).replace(/'.*/, '').replace(/\x01/g, "'").trim(), a = (/^[^\s]*/.exec(rest) || [''])[0], top = st[st.length - 1];
    if (d === 'ifdef' || d === 'ifndef') { const c = has(a) === (d === 'ifdef'); st.push({ outer: on, taken: c }); on = on && c; }
    else if (d === 'elseifdef' || d === 'elseifndef') { if (!top) throw new SpinError('#' + d.toUpperCase() + ' without #IFDEF', i + 1); const c = has(a) === (d === 'elseifdef'); on = top.outer && !top.taken && c; top.taken = top.taken || c; }
    else if (d === 'else') { if (!top) throw new SpinError('#ELSE without #IFDEF', i + 1); on = top.outer && !top.taken; top.taken = true; }
    else if (d === 'endif') { if (!top) throw new SpinError('#ENDIF without #IFDEF', i + 1); on = top.outer; st.pop(); }
    else if (!on) { /* left out */ }
    else if (d === 'define') { if (!/^[A-Za-z_]\w*$/.test(a)) throw new SpinError('#DEFINE needs a name', i + 1); if (!D.has(a)) { const v = rest.slice(a.length).trim(); D.set(a, v); if (v) vals = true; } }   // (the first definition stays, as in PNut-TS)
    else if (d === 'undef') D.delete(a);
    else if (d === 'error') throw new SpinError('#ERROR ' + rest, i + 1);
    else if (d === 'warn') { if (ctx.warns) ctx.warns.push('#WARN ' + rest + '  (' + (ctx.file || 'the top file') + ', line ' + (i + 1) + ')'); }
    else if (d === 'pragma') { const pm = /^exportdef\s+([A-Za-z_]\w*)\s*$/i.exec(rest); if (!pm) throw new SpinError('#PRAGMA ' + rest + ': only #PRAGMA EXPORTDEF NAME is known', i + 1); if (!D.has(pm[1])) throw new SpinError('#PRAGMA EXPORTDEF ' + pm[1] + ': the name is not defined', i + 1); if (!ctx.exported) ctx.exported = new Map(); ctx.exported.set(pm[1], D.get(pm[1])); }
    else if (d === 'include') { const fm = /^"([^"]+)"\s*$/.exec(rest); if (!fm) throw new SpinError('#INCLUDE needs a file name in quotes', i + 1); if (/\.[^.\\\/]+$/.test(fm[1]) && !/\.spin2$/i.test(fm[1])) throw new SpinError('#INCLUDE "' + fm[1] + '": the file must be a .spin2 file', i + 1);
      if ((ctx.depth || 0) > 16) throw new SpinError('#INCLUDE "' + fm[1] + '": files include one another without end', i + 1); if (!ctx.inc) throw new SpinError('#INCLUDE "' + fm[1] + '": the file is not here', i + 1);
      let text; try { text = ctx.inc(fm[1]); } catch (e) { text = undefined; } if (typeof text !== 'string') throw new SpinError('#INCLUDE "' + fm[1] + '": the file is not here', i + 1);
      let sub; try { sub = lines(text, defs, Object.assign({}, ctx, { depth: (ctx.depth || 0) + 1, file: fm[1], exported: ctx.exported || (ctx.exported = new Map()) })); } catch (e) { if (e instanceof SpinError && !e.mapped) { e.message = 'in ' + fm[1] + ', ' + e.message; e.mapped = true; } throw e; }
      out.push("' (#INCLUDE \"" + fm[1] + '": its lines follow)', ...sub); om.push([ctx.file || '', i + 1], ...(sub.from || sub.map((_, j) => [fm[1], j + 1]))); inc = true; return; }
    out.push(''); om.push([ctx.file || '', i + 1]); });
  if (st.length) throw new SpinError('#IFDEF without #ENDIF', L.length);
  if (inc) out.from = om;   // (lines were put in: a message's line number is found again through this)
  return out;
}
const CONT = t => /\.\.\.\s*$/.test(t.replace(/"[^"]*"/g, '""').replace(/'.*/, ''));
const cut = t => { const q = t.replace(/"[^"]*"/g, m => ' '.repeat(m.length)); const c = q.indexOf("'"); const u = c >= 0 ? t.slice(0, c) : t; return u.slice(0, u.lastIndexOf('...')) + ' '; };
function tokens(s, ln) {
  const out = []; TOK.lastIndex = 0; let m, last = 0;
  while ((m = TOK.exec(s))) {
    if (m.index !== last) throw new SpinError('cannot read "' + s.slice(last, last + 12) + '"', ln);
    last = TOK.lastIndex;
    if (m[1]) { const t = m[1].replace(/_/g, ''); let v;
      if (t[0] === '$') v = parseInt(t.slice(1), 16); else if (t.startsWith('%%')) v = parseInt(t.slice(2), 4); else if (t[0] === '%') v = parseInt(t.slice(1), 2);
      else if (/[.e]/i.test(t)) { out.push({ k: 'flt', v: +t, s: m[1] }); continue; } else v = +t;
      out.push({ k: 'num', v: v | 0, s: m[1], c: m.index }); }
    else if (m[2]) out.push({ k: 'str', v: m[2].slice(1, -1) });
    else if (m[3]) out.push({ k: 'id', v: m[3].toLowerCase(), s: m[3], c: m.index });
    else if (m[4]) out.push({ k: 'op', v: m[4], c: m.index });
  }
  if (last !== s.length) throw new SpinError('cannot read "' + s.slice(last, last + 12) + '"', ln);
  return out;
}

// a message's line: with #INCLUDE the lines the compiler counts are not the file's - back to the file and its own line
function fixLine(e, map, name) { if (!e || !e.line || e.mapped || !map) return; const m = map[e.line - 1]; if (!m) return;
  e.message = e.message.replace('line ' + e.line + ':', (m[0] && m[0].toLowerCase() !== String(name || '').toLowerCase() ? 'in ' + m[0] + ', line ' : 'line ') + m[1] + ':'); e.line = m[1]; e.mapped = true; }
function parse(text, name, defs, ctx) { const ref = {}; try { return parse_(text, name, defs, ctx, ref); } catch (e) { fixLine(e, ref.map, name); throw e; } }
function parse_(text, name, defs, ctx, ref) {
  VER = +((/\{Spin2_v(\d\d)\}/i.exec(text) || [])[1] || 0);
  const raw = lines(text, defs, ctx); ref.map = raw.from; const P = { lineMap: raw.from || null, version: VER, name: name || 'top', con: {}, conOrder: [], vars: [], objs: [], methods: [], dat: [], conText: [], raw, structs: [], typed: new Map() };
  // logical lines: [{ ln, ind, toks, text }] per block
  const blocks = []; let cur = null, pend = null;
  for (let i = 0; i < raw.length; i++) {
    let s = raw[i]; const ln = i + 1;
    const m = BLOCKS.exec(s);
    if (m) { cur = { kind: m[1].toLowerCase(), ln, rows: [] }; blocks.push(cur); s = s.slice(m[1].length).replace(/^/, ' '.repeat(m[1].length)); if (cur.kind === 'pub' || cur.kind === 'pri') { cur.head = s; cur.headLn = ln;
      while (CONT(cur.head) && i + 1 < raw.length) { cur.head = cut(cur.head) + raw[++i]; } continue; } }
    if (!cur) { if (!s.trim() || /^\s*'/.test(s)) continue; cur = { kind: 'con', ln, rows: [] }; blocks.push(cur); }
    if (cur.kind === 'dat') { cur.rows.push({ ln, text: raw[i] === s ? s : s }); continue; }
    if (cur.inl) { cur.rows.push({ ln, ind: cur.inl, inline: s }); if (/^\s*end\b/i.test(s)) cur.inl = 0; continue; }
    if (!s.trim() || /^\s*'/.test(s)) continue;
    let t = s; while (CONT(t) && i + 1 < raw.length) t = cut(t) + raw[++i];
    const ind = t.search(/\S/); const toks = /^\s*debug\b/i.test(t) ? [{ k: 'id', v: 'debug' }] : tokens(t, ln); if (!toks.length) continue;
    if ((cur.kind === 'pub' || cur.kind === 'pri') && toks[0].k === 'id' && (toks[0].v === 'org' || toks[0].v === 'orgh')) { cur.inl = ind + 1; cur.rows.push({ ln, ind, inline: s, first: true }); continue; }
    cur.rows.push({ ln, ind, toks, text: t.trim() });
  }
  METHODS = new Set(blocks.filter(b => b.head).map(b => (/^\s*([a-z_]\w*)/i.exec(b.head) || [])[1]).filter(Boolean).map(x => x.toLowerCase()));
  SCOPE = null;
  for (const b of blocks) {   // the methods are read last: a name's type (VAR) says how it is read
    if (b.kind === 'con') parseCon(P, b); else if (b.kind === 'var') parseVar(P, b); else if (b.kind === 'obj') parseObj(P, b);
    else if (b.kind === 'dat') P.dat.push(b);
  }
  // A STRUCTURE IN DAT:  name  structure  on a line of its own gives the label that type; it takes no room itself - the
  // data on the lines after it is what it lies over (PNut-TS: the same; no pointers and no [n] there)
  for (const b of P.dat) for (const r of b.rows) { const q = r.text.replace(/"[^"]*"/g, m => ' '.repeat(m.length)), cm = q.indexOf("'"), code = cm >= 0 ? r.text.slice(0, cm) : r.text;
    const m = /^(\s*)([a-z_]\w*)\s+([a-z_]\w*)(?:\s*\.\s*([a-z_]\w*))?\s*$/i.exec(code); if (!m) continue; const t1 = m[3].toLowerCase(), t2 = m[4] && m[4].toLowerCase();
    if (t2 ? !P.objs.some(o => o.name === t1) : !P.structs.some(S => S.name === t1)) continue;
    const type = t2 ? { obj: t1, name: t2 } : t1; P.typed.set(m[2].toLowerCase(), { name: m[2].toLowerCase(), s: m[2], type, dat: true }); r.structT = type; r.text = m[1] + m[2] + (cm >= 0 ? '   ' + r.text.slice(cm) : ''); }
  for (const b of blocks) if (b.head !== undefined) P.methods.push(parseMethod(P, b));
  SCOPE = null;
  return P;
}

// ── expressions ──
function Ex(toks, ln, scope) {
  if (scope === undefined) scope = SCOPE;
  let p = 0, tern = 0;   // tern: inside the middle of a ? b : c, where a ':' after a call ends b (it is not ptr( ):n's count)
  const peek = (o = 0) => toks[p + o], isOp = (v, o = 0) => toks[p + o] && toks[p + o].k === 'op' && toks[p + o].v === v, isId = (v, o = 0) => toks[p + o] && toks[p + o].k === 'id' && toks[p + o].v === v;
  const err = m => { throw new SpinError(m + (toks[p] ? ' at "' + (toks[p].s || toks[p].v) + '"' : ' at the end of the line'), ln); };
  const eat = v => { if (!isOp(v)) err('expected ' + v); p++; };
  const binAt = () => { const t = toks[p]; if (!t) return null; const v = t.k === 'op' ? t.v : t.k === 'id' ? t.v : null; if (v == null || !(v in BIN) || (v === 'pow' && VER < 51)) return null; return v; };
  function expr(max = 16) {
    // level 16: assignment (right to left); 15: ternary
    let a = level(Math.min(max, 14));
    if (max >= 15 && isOp('?')) { p++; tern++; const b = expr(15); tern--; eat(':'); const c = expr(15); b.root = c.root = false; a.root = false; a = { t: 'tern', c: a, a: b, b: c }; }
    a.root = true; return a;
  }
  function level(max) {
    let a;
    if (max >= 11 && (isOp('!!') || isId('not'))) { p++; a = { t: 'un', op: 'not', a: level(11) }; }
    else a = unary();
    for (;;) {
      const op = binAt(); if (!op || BIN[op] > max) break;
      // a binary operator followed by '=' is an assignment form (x += 1): handled by the variable reader
      if (toks[p + 1] && toks[p + 1].k === 'op' && toks[p + 1].v === '=' ) break;
      p++; const lv = BIN[op]; const b = level(lv - 1);
      a = { t: 'bin', op: op === '&&' ? 'and' : op === '||' ? 'or' : op === '^^' ? 'xor' : op, a, b };
    }
    return a;
  }
  function unary() {
    const t = toks[p]; if (!t) err('expected a value');
    if (t.k === 'op') {
      if (t.v === '-' && toks[p + 1] && toks[p + 1].k === 'flt') { p += 2; return { t: 'sym', text: '-' + toks[p - 1].s, f: true, bits: fbits(-toks[p - 1].v), fv: Math.fround(-toks[p - 1].v) }; }
      if (t.v === '-.') { p++; return { t: 'un', op: 'fneg', a: unary() }; }
      if (t.v === '-' || t.v === '!') { p++; const a = unary(); if (t.v === '-' && a.t === 'num') return { t: 'num', v: -a.v | 0 }; return { t: 'un', op: t.v === '-' ? 'neg' : 'not1', a }; }
      if (t.v === '+') { p++; return unary(); }
      if (t.v === '(') { p++; const td = tern; tern = 0; const a = expr(); tern = td; eat(')'); a.root = false; return a; }
      if (t.v === '++' || t.v === '--') { p++; const v = variable(); return { t: 'pre', op: t.v, v }; }
      if (t.v === '??') { p++; const v = variable(); return { t: 'pre', op: '??', v }; }
      if (t.v === '@' || t.v === '@@' || t.v === '^@') { p++; if (t.v === '@' && peek() && peek().k === 'str') { const s = peek().v; p++; return { t: 'str', bytes: [...latin1(s), 0] }; }
        if (t.v === '@@') return { t: 'ataddr', a: unary() }; const v = variable(true); return { t: 'addr', v, field: t.v === '^@' }; }
      if (t.v === '\\') { p++; const a = postfix(); return { t: 'trap', a }; }
      if (t.v === '[') return variable();
      err('unexpected');
    }
    if (t.k === 'num') { p++; return { t: 'num', v: t.v }; }
    if (t.k === 'flt') { p++; return { t: 'sym', text: t.s, f: true, bits: fbits(t.v), fv: Math.fround(t.v) }; }
    if (t.k === 'str') { p++; if (t.v.length === 1) return { t: 'num', v: t.v.charCodeAt(0) }; return { t: 'str', bytes: [...latin1(t.v), 0], bare: true }; }
    if (t.k === 'id') {
      if (UNARY.has(t.v) || (VER >= 51 && V51.has(t.v) && t.v !== 'pow')) { p++; return { t: 'un', op: t.v, a: unary() }; }
      return postfix();
    }
    err('unexpected');
  }
  function args() { const a = [], td = tern; tern = 0; try { return args0(); } finally { tern = td; } }
  function args0() { const a = []; eat('('); if (!isOp(')')) for (;;) { a.push(expr()); if (isOp(',')) { p++; continue; } break; } eat(')'); return a; }
  // a name with what follows it: a call, a variable with index / field, a memory access, string( ), lookup( ) ...
  function postfix() {
    const t = toks[p], id = t.v;
    if (id === 'string' || id === 'lstring' || id === 'byte' && isOp('(', 1) || id === 'word' && isOp('(', 1) || id === 'long' && isOp('(', 1)) {
      p++; eat('('); const bytes = []; const size = SIZES[id] || 1;
      for (;;) { const q = toks[p]; if (q && q.k === 'str') { p++; for (const c of latin1(q.v)) bytes.push(c); } else { let sz = size; if (toks[p] && toks[p].k === 'id' && SIZES[toks[p].v] && !isOp('(', 1) && !isOp('[', 1)) { sz = SIZES[toks[p].v]; p++; } const e = expr(); bytes.push({ e, sz }); }
        if (isOp(',')) { p++; continue; } break; }
      eat(')'); if (id === 'string') bytes.push(0);
      return { t: 'str', bytes, lstring: id === 'lstring' };
    }
    if ((id === 'lookup' || id === 'lookupz' || id === 'lookdown' || id === 'lookdownz') && isOp('(', 1)) {
      p += 2; const sel = expr(); eat(':'); const list = [];
      for (;;) { const a = expr(); if (isOp('..')) { p++; list.push({ a, b: expr() }); } else list.push({ a }); if (isOp(',')) { p++; continue; } break; }
      eat(')'); return { t: 'look', down: id.startsWith('lookd'), z: id.endsWith('z'), sel, list };
    }
    if (id === 'sizeof' && isOp('(', 1)) { p += 2; const a = toks[p]; if (!a || a.k !== 'id') err('sizeof( ) needs a name'); p++; const e = { t: 'sizeof', name: a.v, s: a.s }; if (isOp('.') && toks[p + 1] && toks[p + 1].k === 'id') { e.sub = toks[p + 1].v; e.s += '.' + toks[p + 1].s; p += 2; } eat(')'); return e; }
    if (id === 'offsetof' && isOp('(', 1)) { p += 2; const path = []; for (;;) { const a = toks[p]; if (!a || a.k !== 'id') err('offsetof( ) needs structure.member'); path.push(a.v); p++; if (isOp('.')) { p++; continue; } break; } eat(')'); return { t: 'offsetof', path, s: path.join('.') }; }
    if (id === 'debug') err('debug( ) is a statement');
    const v = variable();
    return v;
  }
  // a variable (or a call, when a '(' follows the name): returns { t:'var' | 'mem' | 'reg' | 'call' ... } with post operators
  function variable(noPost) {
    let t = toks[p], pre = null, rawp = false;
    // [p] is the pointer itself; [++]p and [--]p step it first
    if (t && t.k === 'op' && t.v === '[') { p++; if (isOp('++') || isOp('--')) { pre = toks[p].v; p++; eat(']'); } else rawp = true; t = toks[p]; if (!t || t.k !== 'id' || !scope || !scope.has(t.v) || !scope.get(t.v).ptr) err('expected a pointer variable'); if (rawp) { p++; eat(']'); const v = { t: 'var', name: t.v, s: t.s, typed: true, rawptr: true }; if (isOp('.[')) { p++; const a = expr(); let b = null; if (isOp('..')) { p++; b = expr(); } eat(']'); v.bits = { a, b }; } return noPost ? v : post(v); } }
    if (!t || t.k !== 'id') err('expected a name');
    let v; const id = t.v;
    if (scope && scope.has(id) && scope.get(id).tname && !isOp('[', 1)) { p++; v = { t: 'var', name: id, s: t.s }; }
    else if (scope && scope.has(id) && !isOp('(', 1)) { // a structure or a pointer: its index, its members, a size, an index, a bit field
      const d = scope.get(id); p++; v = { t: 'var', name: id, s: t.s, typed: true };
      if (d.tname) { if (pre) err('expected a pointer variable'); p++; v.tmem = expr(); eat(']'); }
      if (pre) v.pstep = pre === '++' ? 'pre+' : 'pre-';
      else if (d.ptr && isOp('[') && (isOp('++', 1) || isOp('--', 1)) && isOp(']', 2)) { v.pstep = isOp('++', 1) ? 'post+' : 'post-'; p += 3; }
      const scalarPtr = d.ptr && typeof d.type === 'string' && SIZES[d.type];
      if (!scalarPtr && isOp('[')) { p++; v.index = expr(); eat(']'); }
      while (isOp('.') && toks[p + 1] && toks[p + 1].k === 'id' && !SIZES[toks[p + 1].v]) { p++; const m = { name: toks[p].v, s: toks[p].s }; p++; if (isOp('[')) { p++; m.index = expr(); eat(']'); } (v.path = v.path || []).push(m); }
      if (isOp('.') && toks[p + 1] && toks[p + 1].k === 'id' && SIZES[toks[p + 1].v]) { v.as = SIZES[toks[p + 1].v]; p += 2; }
      if ((scalarPtr || v.as) && isOp('[')) { p++; v.index2 = expr(); eat(']'); }
    }
    else if (pre) err('expected a pointer variable');
    else if (SIZES[id] && isOp('[', 1)) { p += 2; const a = expr(); eat(']'); v = { t: 'mem', size: SIZES[id], addr: a }; if (isOp('[')) { p++; v.index = expr(); eat(']'); } }
    else if ((id === 'reg' || id === 'lut' || id === 'field') && isOp('[', 1)) { p += 2; const a = expr(); eat(']'); v = { t: id, addr: a }; if (isOp('[')) { p++; v.index = expr(); eat(']'); } }
    else {
      p++; v = { t: 'var', name: id, s: t.s };
      if (isOp('[')) { p++; v.index = expr(); eat(']'); }
      if (isOp('.') && toks[p + 1] && toks[p + 1].k === 'id' && SIZES[toks[p + 1].v] === undefined && !noPostDot(v)) { p++; const m = toks[p].v; p++; v = { t: 'call', obj: v.name, objIndex: v.index, name: m, args: isOp('(') ? args() : null, s: t.s + '.' + m }; if (v.args === null) { v = { t: 'objcon', obj: v.obj, name: m }; return v; } return callTail(v); }
      if (isOp('(') && !v.index) { v = { t: 'call', name: id, args: args(), s: t.s }; return callTail(v); }
      if (isOp('.') && toks[p + 1] && toks[p + 1].k === 'id' && SIZES[toks[p + 1].v]) { p++; v.as = SIZES[toks[p].v]; p++; if (isOp('[')) { p++; v.index2 = expr(); eat(']'); } }
    }
    if (isOp('.[')) { p++; const a = expr(); let b = null; if (isOp('..')) { p++; b = expr(); } eat(']'); v.bits = { a, b }; }
    if (noPost) return v;
    return post(v);
  }
  function noPostDot() { return false; }
  function callTail(v) { if (!v.obj && !METHODS.has(v.name) && isOp(':') && toks[p + 1] && toks[p + 1].k === 'num' && !!tern === !!(toks[p + 2] && toks[p + 2].k === 'op' && toks[p + 2].v === ':')) { v.nres = toks[p + 1].v; p += 2; } return v; }
  function post(v) {
    const t = toks[p]; if (!t) return v;
    if (t.k === 'op') {
      if (t.v === ':=') { p++; return { t: 'asg', op: null, v, e: expr() }; }
      if (t.v === '++' || t.v === '--' || t.v === '~~' || t.v === '~' || t.v === '??' || t.v === '!!') { if (t.v === '!!') return v; p++; return { t: 'post', op: t.v, v }; }
      if (t.v === '\\') { p++; return { t: 'swap', v, e: expr() }; }
      if (t.v === ':=:') { p++; return { t: 'xchg', v, e: variable(true) }; }
    }
    const op = binAt();
    if (op && toks[p + 1] && toks[p + 1].k === 'op' && toks[p + 1].v === '=') { p += 2; return { t: 'asg', op: op === '&&' ? 'and' : op === '||' ? 'or' : op === '^^' ? 'xor' : op, v, e: expr() }; }
    return v;
  }
  return { expr, eat, isOp, isId, peek, err, variable, get p() { return p; }, set p(x) { p = x; }, done: () => p >= toks.length, toks };
}

// ── CON ──
function parseCon(P, b) {
  let enumV = 0, enumStep = 1;
  for (const r of b.rows) {
    if (!(r.toks[0].k === 'id' && r.toks[0].v === 'struct')) P.conText.push(r.text);   // (a STRUCT line is the compiler's own business: its sizes are numbers in the output)
    const X = Ex(r.toks, r.ln);
    for (;;) {
      if (X.done()) break;
      if (X.isId('struct')) { parseStruct(P, X); if (X.isOp(',')) { X.p++; continue; } if (!X.done()) X.err('unexpected'); break; }
      if (X.isOp('#')) { X.p++; const e = X.expr(); enumV = e; enumStep = 1; if (X.isOp('[')) { X.p++; enumStep = X.expr(); X.eat(']'); } }
      else { const t = X.peek(); if (t.k !== 'id') X.err('expected a constant name'); X.p++;
        if (X.isOp('=')) { X.p++; let e, j = X.p, d = 0, fl = false; for (; j < r.toks.length; j++) { const z = r.toks[j]; if (z.k === 'op' && (z.v === '(' || z.v === '[')) d++; else if (z.k === 'op' && (z.v === ')' || z.v === ']')) d--; else if (z.k === 'op' && z.v === ',' && !d) break; if (z.k === 'flt' || (z.k === 'op' && /^[^.]+\.$/.test(z.v)) || (z.k === 'id' && /^(fabs|fsqrt|float|pow|log2|log10|log|exp2|exp10|exp)$/.test(z.v))) fl = true; }
          if (fl) { const z = r.toks[X.p]; e = { t: 'sym', text: t.s, f: !(z.k === 'id' && /^(round|trunc)$/.test(z.v)), name: true }; X.p = j; } else e = X.expr(); addCon(P, t.v, e, t.s); }
        else { addCon(P, t.v, enumV, t.s); let step = enumStep; if (X.isOp('[')) { X.p++; step = { t: 'bin', op: '*', a: enumStep === 1 ? { t: 'num', v: 1 } : enumStep, b: X.expr() }; X.eat(']'); }
          enumV = { t: 'bin', op: '+', a: typeof enumV === 'number' ? { t: 'num', v: enumV } : enumV, b: typeof step === 'number' ? { t: 'num', v: step } : step }; } }
      if (X.isOp(',')) { X.p++; continue; }
      if (!X.done()) X.err('unexpected');
    }
  }
}
function addCon(P, name, e, s) { if (typeof e === 'number') e = { t: 'num', v: e }; P.con[name] = e; P.conOrder.push(name); }

// a declaration's type, read before its name: ^type (a pointer), a structure's name, object.structure -> { ptr, type } or null
function declType(X) {
  const isid = z => z && z.k === 'id', dot = z => z && z.k === 'op' && z.v === '.'; let ptr = false;
  if (X.isOp('^')) { X.p++; ptr = true; }
  const t = X.peek(), n1 = X.peek(1), n2 = X.peek(2), n3 = X.peek(3);
  if (isid(t) && dot(n1) && isid(n2) && isid(n3)) { X.p += 3; return { ptr, type: { obj: t.v, name: n2.v } }; }
  if (ptr) { if (!isid(t)) X.err('expected a type after ^'); X.p++; return { ptr, type: t.v }; }
  if (isid(t) && isid(n1) && !SIZES[t.v] && t.v !== 'alignw' && t.v !== 'alignl') { X.p++; return { ptr, type: t.v }; }
  return null;
}
// CON: STRUCT name(members) and STRUCT name = other
function parseStruct(P, X) {
  X.p++; const t = X.peek(); if (!t || t.k !== 'id') X.err('expected a structure name'); X.p++; const S = { name: t.v, s: t.s, members: [] };
  if (X.isOp('=')) { X.p++; const a = X.peek(); if (!a || a.k !== 'id') X.err('expected a structure name'); X.p++; if (X.isOp('.')) { X.p++; S.alias = { obj: a.v, name: X.peek().v }; X.p++; } else S.alias = a.v; P.structs.push(S); return; }
  X.eat('(');
  for (;;) { let type = 'long'; const q = X.peek(), n1 = X.peek(1), n2 = X.peek(2);
    if (q && q.k === 'id' && SIZES[q.v]) { type = q.v; X.p++; }
    else if (q && q.k === 'id' && n1 && n1.k === 'op' && n1.v === '.' && n2 && n2.k === 'id' && X.peek(3) && X.peek(3).k === 'id') { type = { obj: q.v, name: n2.v }; X.p += 3; }
    else if (q && q.k === 'id' && n1 && n1.k === 'id') { type = q.v; X.p++; }
    const m = { type, name: null, count: null, fields: [] }; const nm = X.peek();
    if (nm && nm.k === 'id') { m.name = nm.v; m.s = nm.s; X.p++; if (X.isOp('[')) { X.p++; m.count = X.expr(); X.eat(']'); } }
    while (X.isOp('.')) { X.p++; const f = X.peek(); if (!f || f.k !== 'id') X.err('expected a bit field name'); X.p++; X.eat('['); const a = X.expr(); let b = null; if (X.isOp('..')) { X.p++; b = X.expr(); } X.eat(']'); m.fields.push({ name: f.v, a, b }); }
    if (!m.name && !m.fields.length && !(typeof type === 'string' && SIZES[type] && !S.members.length && X.isOp(')'))) X.err('expected a member name');      // (14 Dec 2026, his: STRUCT sb(BYTE) - one byte, word or long and no member; used whole and as sb.[bits])
    S.members.push(m); if (X.isOp(',')) { X.p++; continue; } break; }
  X.eat(')'); P.structs.push(S);
}
// ── VAR ──
function parseVar(P, b) {
  for (const r of b.rows) {
    const X = Ex(r.toks, r.ln); let size = 4, stype = null;
    for (;;) {
      let t = X.peek(); if (!t) break;
      if (t.k === 'id' && (t.v === 'alignw' || t.v === 'alignl')) { X.p++; P.vars.push({ align: t.v === 'alignw' ? 2 : 4 }); if (X.done()) break; t = X.peek(); }
      if (t.k === 'id' && SIZES[t.v]) { size = SIZES[t.v]; X.p++; t = X.peek(); stype = null; }
      const dt = declType(X); if (dt) { t = X.peek(); if (!dt.ptr) stype = dt.type; }
      if (!t || t.k !== 'id') X.err('expected a variable name'); X.p++;
      const v = { name: t.v, s: t.s, size, count: null }; if (dt && dt.ptr) { v.ptr = true; v.type = dt.type; v.size = 4; } else if (stype) v.type = stype;
      if (X.isOp('[')) { X.p++; v.count = X.expr(); X.eat(']'); }
      if (v.type) P.typed.set(v.name, v);
      P.vars.push(v); if (X.isOp(',')) { X.p++; continue; } if (!X.done()) X.err('unexpected'); break;
    }
  }
}
// ── OBJ ──
function parseObj(P, b) {
  for (const r of b.rows) {
    const X = Ex(r.toks, r.ln); const t = X.peek(); if (t.k !== 'id') X.err('expected an object name'); X.p++;
    const o = { name: t.v, count: null, file: null, params: [], ln: r.ln }; if (X.isOp('[')) { X.p++; o.count = X.expr(); X.eat(']'); }
    X.eat(':'); const f = X.peek(); if (!f || f.k !== 'str') X.err('expected a file name'); o.file = f.v; X.p++;
    if (X.isOp('|')) { X.p++; for (;;) { const n = X.peek(); X.p++; X.eat('='); o.params.push([n.v, X.expr()]); if (X.isOp(',')) { X.p++; continue; } break; } }
    P.objs.push(o);
  }
}
// ── a method ──
function parseMethod(P, b) {
  const toks = tokens(b.head, b.headLn), X = Ex(toks, b.headLn, null);
  const t = X.peek(); if (!t || t.k !== 'id') X.err('expected a method name'); X.p++;
  const M = { name: t.v, s: t.s, pub: b.kind === 'pub', params: [], results: [], locals: [], ln: b.headLn, body: null };
  const item = (list, sized) => { let size = 4; let q = X.peek(); if (sized && q && q.k === 'id' && (q.v === 'alignw' || q.v === 'alignl')) { X.p++; q = X.peek(); } if (sized && q && q.k === 'id' && SIZES[q.v]) { size = SIZES[q.v]; X.p++; q = X.peek(); }
    const dt = declType(X); if (dt) q = X.peek();
    if (!q || q.k !== 'id') X.err('expected a name'); X.p++; const v = { name: q.v, s: q.s, size, count: null }; if (dt) { v.type = dt.type; if (dt.ptr) { v.ptr = true; v.size = 4; } } if (X.isOp('[')) { X.p++; v.count = X.expr(); X.eat(']'); } if (X.isOp('=')) { X.p++; v.def = X.expr(); } list.push(v); };
  if (X.isOp('(')) { X.p++; if (!X.isOp(')')) for (;;) { item(M.params); if (X.isOp(',')) { X.p++; continue; } break; } X.eat(')'); }
  if (X.isOp(':')) { X.p++; for (;;) { item(M.results); if (X.isOp(',')) { X.p++; continue; } break; } }
  if (X.isOp('|')) { X.p++; for (;;) { item(M.locals, true); if (X.isOp(',')) { X.p++; continue; } break; } }
  if (!X.done()) X.err('unexpected');
  const scope = new Map(P.typed); for (const S of P.structs) scope.set(S.name, { tname: S.name }); for (const v of [...M.params, ...M.results, ...M.locals]) { if (v.type) scope.set(v.name, v); else scope.delete(v.name); }
  M.scope = scope; SCOPE = scope;
  let i = 0; const rows = b.rows;
  // the statements deeper than `ind`
  function block(ind) {
    const out = [];
    while (i < rows.length && rows[i].ind > ind) {
      const r = rows[i]; const myInd = r.ind;
      if (r.inline !== undefined) { const lines = []; while (i < rows.length && rows[i].inline !== undefined) { lines.push(rows[i].inline); i++; if (/^\s*end\b/i.test(lines[lines.length - 1])) break; } out.push({ s: 'inline', lines, ln: r.ln }); continue; }
      out.push(statement(r, myInd));
    }
    return out;
  }
  function statement(r, ind) {
    const X = Ex(r.toks, r.ln), t = r.toks[0], kw = t.k === 'id' ? t.v : '';
    const rest = () => { if (!X.done()) X.err('unexpected'); };
    i++;
    if (kw === 'if' || kw === 'ifnot') {
      X.p++; const st = { s: 'if', arms: [], other: null, ln: r.ln, text: r.text };
      let c = X.expr(); rest(); st.arms.push({ c, not: kw === 'ifnot', body: block(ind), ln: r.ln, text: r.text });
      while (i < rows.length && rows[i].ind === ind && rows[i].toks && rows[i].toks[0].k === 'id' && /^(elseif|elseifnot|else)$/.test(rows[i].toks[0].v)) {
        const r2 = rows[i], k2 = r2.toks[0].v, X2 = Ex(r2.toks, r2.ln); X2.p++; i++;
        if (k2 === 'else') { if (!X2.done()) X2.err('unexpected'); st.other = block(ind); st.otherLn = r2.ln; break; }
        c = X2.expr(); if (!X2.done()) X2.err('unexpected'); st.arms.push({ c, not: k2 === 'elseifnot', body: block(ind), ln: r2.ln, text: r2.text });
      }
      return st;
    }
    if (kw === 'repeat') {
      X.p++; const st = { s: 'repeat', ln: r.ln, text: r.text };
      if (X.done()) st.kind = 'forever';
      else if (X.isId('while') || X.isId('until')) { st.kind = 'pre'; st.until = X.isId('until'); X.p++; st.c = X.expr(); }
      else { const save = X.p; let isFrom = false; if (X.peek().k === 'id') { let d = 0; for (let q = X.p; q < r.toks.length; q++) { const z = r.toks[q]; if (z.k === 'op' && (z.v === '(' || z.v === '[')) d++; else if (z.k === 'op' && (z.v === ')' || z.v === ']')) d--; else if (!d && z.k === 'id' && z.v === 'from') { isFrom = true; break; } } }
        if (isFrom) { st.kind = 'from'; st.v = X.variable(true); if (!X.isId('from')) X.err('expected FROM'); X.p++; st.from = X.expr(); if (!X.isId('to')) X.err('expected TO'); X.p++; st.to = X.expr(); if (X.isId('step')) { X.p++; st.step = X.expr(); } }
        else { X.p = save; st.kind = 'count'; st.n = X.expr(); if (X.isId('with')) { X.p++; st.v = X.variable(true); } } }
      rest(); st.body = block(ind);
      if (st.kind === 'forever' && i < rows.length && rows[i].ind === ind && rows[i].toks && rows[i].toks[0].k === 'id' && /^(while|until)$/.test(rows[i].toks[0].v)) {
        const r2 = rows[i], X2 = Ex(r2.toks, r2.ln); st.kind = 'post'; st.until = r2.toks[0].v === 'until'; X2.p++; st.c = X2.expr(); if (!X2.done()) X2.err('unexpected'); st.postLn = r2.ln; st.postText = r2.text; i++; }
      return st;
    }
    if (kw === 'case' || kw === 'case_fast') {
      X.p++; const st = { s: 'case', e: X.expr(), arms: [], other: null, ln: r.ln, text: r.text, fast: kw === 'case_fast' }; rest();
      while (i < rows.length && rows[i].ind > ind) {
        const r2 = rows[i], armInd = r2.ind, X2 = Ex(r2.toks, r2.ln); let arm;
        if (X2.isId('other')) { X2.p++; X2.eat(':'); arm = { other: true }; }
        else { arm = { m: [], ln: r2.ln, text: r2.text }; for (;;) { const a = X2.expr(); if (X2.isOp('..')) { X2.p++; arm.m.push({ a, b: X2.expr() }); } else arm.m.push({ a }); if (X2.isOp(',')) { X2.p++; continue; } break; } X2.eat(':'); }
        let body = [];
        if (!X2.done()) { // a statement on the label's line
          const c0 = r2.toks[X2.p].c, si = c0 !== undefined && c0 > armInd ? c0 : armInd + 1, sub = { ln: r2.ln, ind: si, toks: r2.toks.slice(X2.p), text: c0 !== undefined ? r2.text.slice(c0 - armInd) : r2.text }; rows[i] = sub; body = [statement(sub, si)]; body = body.concat(block(armInd)); }
        else { i++; body = block(armInd); }
        if (arm.other) st.other = body; else { arm.body = body; st.arms.push(arm); }
      }
      return st;
    }
    if (kw === 'next' || kw === 'quit') { X.p++; rest(); return { s: kw, ln: r.ln, text: r.text }; }
    if (kw === 'return') { X.p++; const st = { s: 'return', e: [], ln: r.ln, text: r.text }; if (!X.done()) for (;;) { st.e.push(X.expr()); if (X.isOp(',')) { X.p++; continue; } break; } rest(); return st; }
    if (kw === 'abort') { X.p++; const st = { s: 'abort', e: X.done() ? null : X.expr(), ln: r.ln, text: r.text }; rest(); return st; }
    if (kw === 'debug') { // the statement ends at its closing parenthesis (a ' inside it belongs to a display's text)
      const tx = r.text, mo = /^debug\s*(\[[^\]]*\])?\s*\(/i.exec(tx), o = mo ? mo[0].length - 1 : -1; let end = tx.length;
      if (o < 0) { const c = tx.indexOf("'"); end = c >= 0 ? c : tx.length; }
      else { let d = 0, q = false; for (let k = o; k < tx.length; k++) { const ch = tx[k]; if (q) { if (ch === '"') q = false; continue; } if (ch === '"') q = true; else if (ch === '(') d++; else if (ch === ')') { d--; if (!d) { end = k + 1; break; } } } }
      return { s: 'debug', ln: r.ln, text: tx.slice(0, end).trim(), raw: tx.slice(0, end).trim() }; }
    // an expression statement, or a list assignment: a, b := f()   x, y := y, x
    if (t.k === 'id' && UNARY.has(t.v) && X.isOp('=', 1) || t.k === 'op' && (t.v === '!' || t.v === '-' || t.v === '!!') && X.isOp('=', 1)) { X.p += 2; const v = X.variable(true); rest(); const op = t.v === '!' ? 'not1' : t.v === '-' ? 'neg' : t.v === '!!' ? 'not' : t.v; return { s: 'expr', e: { t: 'asg', op: null, v, e: { t: 'un', op, a: v } }, ln: r.ln, text: r.text }; }
    let first = X.expr(1);   // a variable or call with its own assignment
    if (first.t === 'asg' && !first.op && X.isOp(',')) { const rhs = [first.e]; while (X.isOp(',')) { X.p++; rhs.push(X.expr()); } rest(); return { s: 'multi', lhs: [first.v], rhs, ln: r.ln, text: r.text }; }   // structure := value, value ...
    const skipOf = ix => ({ t: 'skip', type: !ix ? null : ix.t === 'objcon' ? { obj: ix.obj, name: ix.name } : ix.name });
    if (X.isOp(',')) {
      if (first.t === 'var' && first.name === '_') first = skipOf(first.index);
      const lhs = [first]; while (X.isOp(',')) { X.p++; if (X.isId('_')) { X.p++; let ix = null; if (X.isOp('[')) { X.p++; ix = X.expr(); X.eat(']'); } lhs.push(skipOf(ix)); } else lhs.push(X.variable(true)); }
      X.eat(':='); const rhs = [X.expr()]; while (X.isOp(',')) { X.p++; rhs.push(X.expr()); } rest();
      return { s: 'multi', lhs, rhs, ln: r.ln, text: r.text };
    }
    rest(); return { s: 'expr', e: first, ln: r.ln, text: r.text };
  }
  M.body = block(-1);
  return M;
}
module.exports = { parse, SpinError, SIZES, lines, tokens, Ex, fixLine };
