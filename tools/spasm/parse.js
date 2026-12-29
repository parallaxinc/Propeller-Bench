// Spin (P1) front end for the Spin-to-PASM compiler: text -> { con, vars, objs, methods, dat text ... }
// (docs/SPIN-PASM-DESIGN.md). Names are lower case; every node carries its source line.
'use strict';
const OPS = [':=', '**', '//', '#>', '<#', '~>', '<<', '>>', '<-', '->', '><', '==', '<>', '=<', '=>', '~~', '++', '--', '|<', '>|', '^^', '||', '@@', '..',
  '+', '-', '*', '/', '&', '|', '^', '<', '>', '~', '!', '?', '@', '=', '(', ')', '[', ']', ',', ':', '.', '#', '\\'];
const BIN = { '->': 2, '<-': 2, '>>': 2, '<<': 2, '~>': 2, '><': 2, '&': 3, '|': 4, '^': 4, '*': 5, '**': 5, '/': 5, '//': 5, '+': 6, '-': 6, '#>': 7, '<#': 7,
  '<': 8, '>': 8, '<>': 8, '==': 8, '=<': 8, '=>': 8, 'and': 10, 'or': 11 };
const REGS = { par: 0x1F0, cnt: 0x1F1, ina: 0x1F2, inb: 0x1F3, outa: 0x1F4, outb: 0x1F5, dira: 0x1F6, dirb: 0x1F7, ctra: 0x1F8, ctrb: 0x1F9, frqa: 0x1FA, frqb: 0x1FB,
  phsa: 0x1FC, phsb: 0x1FD, vcfg: 0x1FE, vscl: 0x1FF };
const BUILTCON = { true: -1, false: 0, posx: 0x7FFFFFFF, negx: -0x80000000 | 0, rcfast: 1, rcslow: 2, xinput: 4, xtal1: 8, xtal2: 16, xtal3: 32,
  pll1x: 64, pll2x: 128, pll4x: 256, pll8x: 512, pll16x: 1024 };
const INTR = { cognew: 1, coginit: 1, cogstop: 1, reboot: 1, lookup: 1, lookupz: 1, lookdown: 1, lookdownz: 1, strsize: 1, strcomp: 1, locknew: 1, lockret: 1,
  lockset: 1, lockclr: 1, bytefill: 1, wordfill: 1, longfill: 1, bytemove: 1, wordmove: 1, longmove: 1, waitcnt: 1, waitpeq: 1, waitpne: 1, waitvid: 1, clkset: 1,
  cogid: 1, clkfreq: 1, clkmode: 1, chipver: 1, string: 1, constant: 1 };
class SpinError extends Error { constructor(msg, line) { super((line ? 'line ' + line + ': ' : '') + msg); this.line = line; } }

// ── the lexer: lines of tokens, with each line's indent; block comments and ' comments removed ──
function lex(text) {
  text = text.replace(/\r\n?/g, '\n');
  const lines = []; let i = 0, line = 1, n = text.length, cur = null, col = 0, depth = 0;
  const start = () => { if (!cur) { cur = { line, indent: col, toks: [] }; } };
  const push = (t) => { start(); cur.toks.push(t); };
  while (i < n) {
    const c = text[i];
    if (c === '\n') { if (cur) lines.push(cur); cur = null; i++; line++; col = 0; continue; }
    if (c === ' ') { i++; col++; continue; }
    if (c === '\t') { i++; col = (col + 8) & ~7; continue; }
    if (c === "'") { while (i < n && text[i] !== '\n') i++; continue; }
    if (c === '{') {                                   // { } nests; {{ }} ends at the first }} whatever braces are inside
      if (text[i + 1] === '{') { i += 2; while (i < n && !(text[i] === '}' && text[i + 1] === '}')) { if (text[i] === '\n') line++; i++; } i += 2; }
      else { depth = 1; i++; while (i < n && depth) { if (text[i] === '{') depth++; else if (text[i] === '}') depth--; else if (text[i] === '\n') { line++; } i++; } }
      col += 1; continue;
    }
    const col0 = col, i0 = i;
    if (c === '"') { let j = i + 1; while (j < n && text[j] !== '"' && text[j] !== '\n') j++; if (text[j] !== '"') throw new SpinError('unterminated string', line); push({ k: 'str', v: text.slice(i + 1, j), line, col: col0 }); col += j + 1 - i; i = j + 1; continue; }
    if (c === '$' && !/[0-9a-fA-F]/.test(text[i + 1] || '')) { push({ k: 'op', v: '$', line, col: col0, at: i0 }); i++; col++; continue; }
    if (c === '%' && !/[01%]/.test(text[i + 1] || '')) { push({ k: 'op', v: '%', line, col: col0, at: i0 }); i++; col++; continue; }
    if (/[0-9$%]/.test(c)) {
      let m;
      if ((m = /^\$[0-9a-fA-F_]+/.exec(text.slice(i, i + 40)))) push({ k: 'num', v: parseInt(m[0].slice(1).replace(/_/g, ''), 16) | 0, line, col: col0 });
      else if ((m = /^%%[0-3_]+/.exec(text.slice(i, i + 40)))) push({ k: 'num', v: parseInt(m[0].slice(2).replace(/_/g, ''), 4) | 0, line, col: col0 });
      else if ((m = /^%[01_]+/.exec(text.slice(i, i + 70)))) push({ k: 'num', v: parseInt(m[0].slice(1).replace(/_/g, ''), 2) | 0, line, col: col0 });
      else if ((m = /^[0-9][0-9_]*(\.[0-9_]+)?([eE][+-]?[0-9]+)?/.exec(text.slice(i, i + 40))) && c !== '$' && c !== '%') {
        // (1..5 is a range, not a float)
        if ((m[1] || m[2]) && !/^[0-9_]+\.\./.test(text.slice(i, i + 40))) { const f = new Float32Array([parseFloat(m[0].replace(/_/g, ''))]); push({ k: 'num', v: new Int32Array(f.buffer)[0], float: true, line, col: col0 }); }
        else { m = /^[0-9][0-9_]*/.exec(text.slice(i, i + 40)); push({ k: 'num', v: Number(BigInt(m[0].replace(/_/g, '')) & 0xFFFFFFFFn) | 0, line, col: col0 }); }
      } else throw new SpinError('bad number', line);
      i += m[0].length; col += m[0].length; continue;
    }
    if (/[A-Za-z_]/.test(c)) { const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(text.slice(i, i + 80)); push({ k: 'id', v: m[0].toLowerCase(), raw: m[0], line, col: col0, at: i0 }); i += m[0].length; col += m[0].length; continue; }
    let op = null; for (const o of OPS) if (text.startsWith(o, i)) { op = o; break; }
    if (!op) throw new SpinError('unexpected character ' + JSON.stringify(c), line);
    push({ k: 'op', v: op, line, col: col0, at: i0 }); i += op.length; col += op.length;
  }
  if (cur) lines.push(cur);
  return lines;
}

// ── the parser ──
function parse(text, name, objcon, fileSize) {
  const lines = lex(text), raw = text.replace(/\r\n?/g, '\n').split('\n');
  const prog = { name, con: {}, conOrder: [], vars: [], objs: [], methods: [], datLines: [], conLines: [], sections: [] };
  // sections by their first line
  let sec = { kind: 'con', from: 0, lines: [] }; const secs = [sec];
  for (const l of lines) {
    const t = l.toks[0];
    if (l.indent === 0 && t.k === 'id' && /^(con|var|obj|pub|pri|dat)$/.test(t.v)) { sec = { kind: t.v, lines: [], line: l.line }; secs.push(sec); l.toks.shift(); if (!l.toks.length) continue; l.header = true; }
    sec.lines.push(l);
  }
  // the DAT and CON sections' own text (kept as they are in the output)
  { let kind = 'con', depth = 0; raw.forEach((s, k) => { const m = depth ? null : /^(con|var|obj|pub|pri|dat)\b/i.exec(s); if (m) kind = m[1].toLowerCase(); { let q = false; for (let x = 0; x < s.length; x++) { const ch = s[x]; if (depth < 0) { if (ch === '}' && s[x + 1] === '}') { depth = 0; x++; } } else if (depth) { if (ch === '{') depth++; else if (ch === '}') depth--; } else if (ch === '"') q = !q; else if (q) continue; else if (ch === "'") break; else if (ch === '{') { if (s[x + 1] === '{') { depth = -1; x++; } else depth++; } } } if (kind === 'dat') prog.datLines.push({ line: k + 1, text: s }); if (kind === 'con') prog.conLines.push({ line: k + 1, text: s }); }); }
  const P = new Parser(prog); P.fileSize = fileSize;
  // (a CON may name an object's constant, and a constant that comes later: the objects' names first, then the constants until all are known)
  for (const s of secs) if (s.kind === 'obj') for (const l of s.lines) { const n = l.toks[0], f = l.toks.find(t => t.k === 'str'); if (n && n.k === 'id' && f) prog.objs.push({ name: n.v, count: 1, file: f.v, line: n.line }); }
  prog.objcon = (obj, cn) => { const o = prog.objs.find(x => x.name === obj), v = o && objcon ? objcon(o.file, cn) : undefined; if (v === undefined) throw new SpinError(`${obj}#${cn} is not a constant`); return v; };
  for (const s of secs) if (s.kind === 'con') P.conSection(s);
  P.conLater();
  for (const s of secs) if (s.kind === 'var') P.varSection(s);
  prog.objs = [];
  for (const s of secs) if (s.kind === 'obj') P.objSection(s);
  for (const s of secs) if (s.kind === 'dat') P.datSymbols(s);
  prog.datBytes = 0; prog.datUnsure = false; for (const s of secs) if (s.kind === 'dat') P.datSize(s);
  for (const s of secs) if (s.kind === 'pub' || s.kind === 'pri') P.methodHeader(s);
  for (const m of prog.methods) P.methodBody(m);
  return prog;
}

class Parser {
  constructor(prog) { this.prog = prog; this.toks = []; this.p = 0; this.m = null; this.dat = {}; this.mnames = {}; }
  err(msg, t) { throw new SpinError(msg, (t || this.toks[this.p] || this.toks[this.toks.length - 1] || {}).line || this.line); }
  set(l) { this.toks = l.toks; this.p = 0; this.line = l.line; }
  peek(o = 0) { return this.toks[this.p + o]; }
  isOp(v, o = 0) { const t = this.toks[this.p + o]; return t && t.k === 'op' && t.v === v; }
  isId(v, o = 0) { const t = this.toks[this.p + o]; return t && t.k === 'id' && (v === undefined || t.v === v); }
  eat(v) { if (this.isOp(v)) { this.p++; return true; } return false; }
  need(v) { if (!this.eat(v)) this.err('expected ' + v); }
  end() { return this.p >= this.toks.length; }
  // CON: name = expr, #expr, enumerations
  conSection(s) {
    let en = 0;
    for (const l of s.lines) {
      this.set(l);
      while (!this.end()) {
        if (this.eat('#')) { en = this.constExpr(); }
        else if (this.isId() && this.isOp('=', 1)) {
          const n = this.peek().v; this.p += 2; const at = this.p;
          try { this.defCon(n, this.constExpr()); }
          catch (e) {                                    // not known yet: tried again when the others are (conLater)
            if (!(e instanceof SpinError)) throw e; (this.later = this.later || []).push({ n, l, at, e });
            this.p = at; for (let d = 0; !this.end() && !(d === 0 && this.isOp(',')); this.p++) { if (this.isOp('(') || this.isOp('[')) d++; else if (this.isOp(')') || this.isOp(']')) d--; }
          }
        }
        else if (this.isId()) { const n = this.peek().v; this.p++; this.defCon(n, en); if (this.eat('[')) { en += this.constExpr(); this.need(']'); } else en++; }
        else this.err('bad CON line');
        if (!this.eat(',')) break;
      }
      if (!this.end()) this.err('bad CON line');
    }
  }
  conLater() {
    for (let left = this.later || []; left.length;) {
      const still = [];
      for (const x of left) { this.set(x.l); this.p = x.at; try { this.defCon(x.n, this.constExpr()); } catch (e) { if (!(e instanceof SpinError)) throw e; x.e = e; still.push(x); } }
      if (still.length === left.length) throw still[0].e;
      left = still;
    }
  }
  defCon(n, v) { this.prog.con[n] = v | 0; this.prog.conOrder.push(n); }
  constExpr() { const e = this.expr(); const v = constValue(e, this.prog); if (v === null) this.err('a constant is expected'); return v; }
  varSection(s) {
    for (const l of s.lines) {
      this.set(l); const t = this.peek(); if (!t || t.k !== 'id' || !/^(byte|word|long)$/.test(t.v)) this.err('expected BYTE, WORD or LONG'); this.p++;
      const size = { byte: 1, word: 2, long: 4 }[t.v];
      do { const n = this.peek(); if (!n || n.k !== 'id') this.err('expected a name'); this.p++; let count = 1; if (this.eat('[')) { count = this.constExpr(); this.need(']'); } this.prog.vars.push({ name: n.v, size, count, line: n.line }); } while (this.eat(','));
      if (!this.end()) this.err('bad VAR line');
    }
  }
  objSection(s) {
    for (const l of s.lines) { this.set(l); const n = this.peek(); this.p++; let count = 1; if (this.eat('[')) { count = this.constExpr(); this.need(']'); } this.need(':'); const f = this.peek(); if (!f || f.k !== 'str') this.err('expected a file name'); this.prog.objs.push({ name: n.v, count, file: f.v, line: n.line }); }
  }
  // how many bytes a DAT section adds to the object (gen.js: does the compiled program fit in the 32 KB?). The same
  // rules as the P1 compiler's: an instruction is a long on a long boundary; BYTE / WORD / LONG lines align to their
  // size and hold items (a string's characters each one item, value[count], an item with its own size); RES, ORG and
  // FIT add nothing to the hub; FILE adds the file (its size is not known here: datUnsure).
  datSize(s) {
    const P = this.prog, SZ = { byte: 1, word: 2, long: 4 }, DIR = /^(org|fit|res)$/, OPS = /^(if_\w+|abs|absneg|add|addabs|adds|addsx|addx|and|andn|call|clkset|cmp|cmps|cmpsub|cmpsx|cmpx|cogid|coginit|cogstop|djnz|hubop|jmp|jmpret|lockclr|locknew|lockret|lockset|max|maxs|min|mins|mov|movd|movi|movs|muxc|muxnc|muxnz|muxz|neg|negc|negnc|negnz|negz|nop|or|rcl|rcr|rdbyte|rdlong|rdword|ret|rev|rol|ror|sar|shl|shr|sub|subabs|subs|subsx|subx|sumc|sumnc|sumnz|sumz|test|testn|tjnz|tjz|waitcnt|waitpeq|waitpne|waitvid|wrbyte|wrlong|wrword|xor|org|fit|res|file|byte|word|long)$/;
    for (const l of s.lines) {
      const ts = l.toks; let k = 0;
      if (ts[0] && ts[0].k === 'op' && ts[0].v === ':') k = 2; else if (ts[0] && ts[0].k === 'id' && !OPS.test(ts[0].v)) k = 1;
      const t = ts[k]; if (!t) continue;
      if (t.k !== 'id' || !OPS.test(t.v)) { P.datUnsure = true; continue; }
      if (t.v === 'res') P.datBytes = (P.datBytes + 3) & ~3;          // (RES adds nothing, but it begins on a long: bytes before it are filled up)
      if (DIR.test(t.v)) continue;
      if (t.v === 'file') {          // (the file's bytes go in as they are: their number is asked for - gen.js knows it when it was given the file)
        const nm = ts[k + 1] && ts[k + 1].k === 'str' ? ts[k + 1].v : null, n = nm !== null && this.fileSize ? this.fileSize(nm) : undefined;
        if (typeof n === 'number') P.datBytes += n; else P.datUnsure = true; continue; }
      if (!SZ[t.v]) { P.datBytes = ((P.datBytes + 3) & ~3) + 4; continue; }
      const size = SZ[t.v]; P.datBytes = (P.datBytes + size - 1) & -size;
      // the items, between the commas that are not inside ( ) or [ ]
      let depth = 0, from = k + 1; const items = [];
      for (let q = k + 1; q <= ts.length; q++) { const x = ts[q]; if (x && x.k === 'op' && (x.v === '(' || x.v === '[')) depth++; else if (x && x.k === 'op' && (x.v === ')' || x.v === ']')) depth--; if (!x || (x.k === 'op' && x.v === ',' && !depth)) { if (q > from) items.push(ts.slice(from, q)); from = q + 1; } }
      for (let it of items) {
        let sz = size; if (it[0].k === 'id' && SZ[it[0].v] && it.length > 1) { sz = SZ[it[0].v]; it = it.slice(1); }
        if (it.length === 1 && it[0].k === 'str') { P.datBytes += sz * it[0].v.length; continue; }
        let n = 1;
        if (it[it.length - 1].k === 'op' && it[it.length - 1].v === ']') {
          let d = 0, o = -1; for (let q = it.length - 1; q >= 0; q--) { const x = it[q]; if (x.k === 'op' && x.v === ']') d++; else if (x.k === 'op' && x.v === '[') { d--; if (!d) { o = q; break; } } }
          if (o > 0) { const keep = [this.toks, this.p, this.line]; try { this.toks = it.slice(o + 1, it.length - 1); this.p = 0; n = this.constExpr(); } catch (e) { P.datUnsure = true; n = 1; } [this.toks, this.p, this.line] = keep; }
        }
        P.datBytes += sz * Math.max(0, n);
      }
    }
  }
  // the DAT symbols a method may name: label and its size (byte / word / long; a PASM line is a long)
  datSymbols(s) {
    const P1OPS = /^(if_\w+|abs|absneg|add|addabs|adds|addsx|addx|and|andn|call|clkset|cmp|cmps|cmpsub|cmpsx|cmpx|cogid|coginit|cogstop|djnz|hubop|jmp|jmpret|lockclr|locknew|lockret|lockset|max|maxs|min|mins|mov|movd|movi|movs|muxc|muxnc|muxnz|muxz|neg|negc|negnc|negnz|negz|nop|or|rcl|rcr|rdbyte|rdlong|rdword|ret|rev|rol|ror|sar|shl|shr|sub|subabs|subs|subsx|subx|sumc|sumnc|sumnz|sumz|test|testn|tjnz|tjz|waitcnt|waitpeq|waitpne|waitvid|wrbyte|wrlong|wrword|xor|org|fit|res|file|byte|word|long)$/;
    for (const l of s.lines) {
      const t = l.toks[0]; if (!t || t.k !== 'id' || t.col !== 0 && P1OPS.test(t.v)) continue;
      if (P1OPS.test(t.v)) continue;
      if (t.v[0] === ':' ) continue;
      const nx = l.toks[1]; let size = 4; if (nx && nx.k === 'id' && /^(byte|word)$/.test(nx.v)) size = nx.v === 'byte' ? 1 : 2;
      if (!nx) this.dat[t.v] = { name: t.v, size: 0, line: t.line, pending: true }; else this.dat[t.v] = { name: t.v, size, line: t.line };
      // a label alone on its line takes the size of the next line that has data
      for (const k in this.dat) if (this.dat[k].pending && this.dat[k] !== this.dat[t.v] && nx) { this.dat[k].size = size; this.dat[k].pending = false; }
    }
    for (const k in this.dat) if (this.dat[k].pending) { this.dat[k].size = 1; this.dat[k].pending = false; }
    this.prog.dat = this.dat;
  }
  methodHeader(s) {
    const l = s.lines[0]; if (!l || !l.header) throw new SpinError('a method needs a name', s.line); this.set(l);
    const n = this.peek(); if (!n || n.k !== 'id') this.err('expected a method name'); this.p++;
    const m = { name: n.v, raw: n.raw, pub: s.kind === 'pub', params: [], locals: [], result: 'result', line: n.line, sec: s, body: null };
    if (this.eat('(')) { do { const a = this.peek(); if (!a || a.k !== 'id') this.err('expected a parameter name'); this.p++; m.params.push(a.v); } while (this.eat(',')); this.need(')'); }
    if (this.eat(':')) { const a = this.peek(); this.p++; m.result = a.v; }
    if (this.eat('|')) { do { const a = this.peek(); if (!a || a.k !== 'id') this.err('expected a local name'); this.p++; let count = 1, size = 4; if (this.eat('[')) { count = this.constExpr(); this.need(']'); } m.locals.push({ name: a.v, count }); } while (this.eat(',')); }
    if (!this.end()) this.err('bad method header');
    this.mnames[m.name] = m; this.prog.methods.push(m);
  }
  methodBody(m) { this.m = m; const ls = m.sec.lines.slice(1); this.li = 0; this.ls = ls; m.body = ls.length ? this.block(-1) : []; if (this.li < ls.length) throw new SpinError('bad indentation', ls[this.li].line); }
  // a block: the lines indented more than the statement that opens it (among themselves they need not line up:
  // only a line that opens a block - if, repeat, case - takes the deeper lines after it)
  block(parent) {
    const out = [];
    while (this.li < this.ls.length) { const l = this.ls[this.li]; if (l.indent <= parent) break; out.push(this.statement(l, l.indent)); }
    return out;
  }
  sub(indent) { return this.block(indent); }
  statement(l, indent) {
    this.set(l); this.li++; const t = this.peek(), line = l.line;
    if (t.k === 'id') switch (t.v) {
      case 'if': case 'ifnot': {
        this.p++; const arms = [{ not: t.v === 'ifnot', cond: this.exprEnd(), body: this.sub(indent) }]; let other = null;
        for (;;) {
          const n = this.ls[this.li]; if (!n || n.indent !== indent || n.toks[0].k !== 'id') break; const v = n.toks[0].v;
          if (v === 'elseif' || v === 'elseifnot') { this.set(n); this.p++; this.li++; arms.push({ not: v === 'elseifnot', cond: this.exprEnd(), body: this.sub(indent) }); }
          else if (v === 'else') { this.li++; if (n.toks.length > 1) throw new SpinError('ELSE takes nothing', n.line); other = this.sub(indent); break; }
          else break;
        }
        return { t: 'if', arms, other, line };
      }
      case 'case': {
        this.p++; const sel = this.exprEnd(), arms = []; let other = null; const first = this.ls[this.li]; if (!first || first.indent <= indent) throw new SpinError('CASE needs its cases', line); const ci = first.indent;
        while (this.li < this.ls.length && this.ls[this.li].indent === ci) {
          const n = this.ls[this.li]; this.set(n);
          if (this.isId('other')) { this.p++; this.need(':'); other = this.inlineOrSub(n, ci); continue; }
          const matches = []; do { const a = this.expr(); if (this.eat('..')) matches.push({ lo: a, hi: this.expr() }); else matches.push({ v: a }); } while (this.eat(','));
          this.need(':'); arms.push({ matches, body: this.inlineOrSub(n, ci), line: n.line });
        }
        return { t: 'case', sel, arms, other, line };
      }
      case 'repeat': {
        this.p++; const r = { t: 'repeat', kind: 'forever', line };
        if (this.end()) { }
        else if (this.isId('while') || this.isId('until')) { r.kind = 'pre'; r.until = this.peek().v === 'until'; this.p++; r.cond = this.exprEnd(); }
        else if (this.isId() && this.toks.some((x, k) => k > this.p && x.k === 'id' && x.v === 'from')) {
          r.kind = 'from'; r.v = this.primary(); if (!this.isId('from')) this.err('expected FROM'); this.p++; r.from = this.expr(); if (!this.isId('to')) this.err('expected TO'); this.p++; r.to = this.expr();
          if (this.isId('step')) { this.p++; r.step = this.expr(); } if (!this.end()) this.err('bad REPEAT');
        } else { r.kind = 'count'; r.count = this.exprEnd(); }
        r.body = this.sub(indent);
        const n = this.ls[this.li];
        if (r.kind === 'forever' && n && n.indent === indent && n.toks[0].k === 'id' && (n.toks[0].v === 'while' || n.toks[0].v === 'until')) { this.set(n); this.li++; r.kind = 'post'; r.until = n.toks[0].v === 'until'; this.p++; r.cond = this.exprEnd(); }
        return r;
      }
      case 'next': case 'quit': this.p++; if (!this.end()) this.err('bad ' + t.v); return { t: t.v, line };
      case 'return': case 'abort': { this.p++; const e = this.end() ? null : this.exprEnd(); return { t: t.v, e, line }; }
    }
    const e = this.exprEnd(); return { t: 'expr', e, line };
  }
  // the statements after a case's colon: on the line itself, and / or indented below
  inlineOrSub(n, ci) {
    if (this.end()) { this.li++; return this.sub(ci); }
    const f = this.toks[this.p], rest = { line: n.line, indent: Math.max(ci + 1, f.col === undefined ? ci + 1 : f.col), toks: this.toks.slice(this.p) };
    this.ls = this.ls.slice(); this.ls[this.li] = rest;            // (the line's remainder takes the line's place)
    return this.sub(ci);
  }
  exprEnd() { const e = this.expr(); if (!this.end()) this.err('unexpected ' + JSON.stringify(this.peek().v)); return e; }
  // ── expressions ──
  expr() { return this.assign(); }
  assign() {
    const a = this.binary(11);
    return a;
  }
  // an assignment operator after a variable term: := or a binary operator followed by =
  asgOp() {
    const t = this.peek(); if (!t) return null;
    if (t.k === 'op' && t.v === ':=') return { op: ':=', n: 1 };
    const n = this.peek(1);
    const adj = n && n.k === 'op' && n.at === t.at + t.v.length;      // (the = right after the operator)
    if (t.k === 'op' && BIN[t.v] && n && adj && n.v === '=' ) return { op: t.v, n: 2 };
    if (t.k === 'op' && BIN[t.v] && n && adj && n.v === '==' ) return null;
    if (t.k === 'id' && (t.v === 'and' || t.v === 'or') && n && n.k === 'op' && n.v === '=' && n.at === t.at + t.v.length) return { op: t.v, n: 2 };
    // =<= and =>= : the lexer made "=<" "=" and "=>" "="; <= and >= : "<" "=" / ">" "="; === : "==" "="
    return null;
  }
  binary(level) {
    if (level === 9) { if (this.isId('not')) { const t = this.peek(); this.p++; return { t: 'un', op: 'not', a: this.binary(9), line: t.line }; } return this.binary(8); }
    if (level === 1) return this.unary();
    let a = this.binary(level - 1);
    for (;;) {
      const t = this.peek(); if (!t) break;
      const op = t.k === 'op' ? t.v : t.k === 'id' && (t.v === 'and' || t.v === 'or') ? t.v : null;
      if (!op || BIN[op] !== level) break;
      if (this.asgOp()) break;
      this.p++; const b = this.binary(level - 1); a = { t: 'bin', op, a, b, line: t.line };
    }
    return a;
  }
  unary() {
    const t = this.peek(); if (!t) this.err('an expression is expected');
    if (t.k === 'op' && ['-', '+', '^^', '||', '|<', '>|', '!'].includes(t.v)) {
      this.p++;
      if (t.v === '-' && this.peek() && this.peek().k === 'num' && !this.peek().float) { const save = this.p; const n = this.peek(); this.p++; const tt = this.peek(); if (!tt || !(tt.k === 'op' && ['[', '.'].includes(tt.v))) { this.p = save; } else this.p = save; }
      const a = this.unary(); if (t.v === '+') return a;
      return { t: 'un', op: t.v, a, line: t.line };
    }
    return this.postfix();
  }
  postfix() {
    const t = this.peek();
    if (t.k === 'op' && ['++', '--', '~', '~~', '?'].includes(t.v)) { this.p++; const a = this.primary(); this.lvalue(a, t); return { t: 'pre', op: t.v, a, line: t.line }; }
    if (t.k === 'op' && t.v === '@@') { this.p++; return { t: 'un', op: '@@', a: this.unary(), line: t.line }; }
    if (t.k === 'op' && t.v === '@') { this.p++; const a = this.primary(); return { t: 'addr', a, line: t.line }; }
    if (t.k === 'op' && t.v === '\\') { this.p++; const a = this.primary(); if (a.t !== 'call') this.err('\\ needs a method call', t); a.trap = true; return a; }
    let a = this.primary();
    const n = this.peek();
    if (n && n.k === 'op' && ['++', '--', '~', '~~', '?'].includes(n.v) && isLvalue(a)) { this.p++; return { t: 'post', op: n.v, a, line: n.line }; }
    const ao = isLvalue(a) ? this.asgOp() : null;
    if (ao) { const tk = this.peek(); this.p += ao.n; const v = this.expr(); return { t: 'asg', op: ao.op, a, v, line: tk.line }; }
    return a;
  }
  lvalue(a, t) { if (!isLvalue(a)) this.err('a variable is expected', t); }
  args() { const a = []; if (this.eat('(')) { if (!this.isOp(')')) do a.push(this.expr()); while (this.eat(',')); this.need(')'); } return a; }
  index() { if (this.eat('[')) { const e = this.expr(); this.need(']'); return e; } return null; }
  primary() {
    const t = this.peek(); if (!t) this.err('an expression is expected'); const line = t.line;
    if (t.k === 'num') { this.p++; return { t: 'num', v: t.v, float: t.float, line }; }
    if (t.k === 'str') { this.p++; if (t.v.length !== 1) this.err('a string is only allowed in STRING() or one character', t); return { t: 'num', v: t.v.charCodeAt(0), line }; }
    if (t.k === 'op' && t.v === '(') { this.p++; const e = this.expr(); this.need(')'); return e; }
    if (t.k !== 'id') this.err('unexpected ' + JSON.stringify(t.v), t);
    this.p++; const n = t.v, m = this.m, prog = this.prog;
    // byte / word / long [addr][idx]
    if (n === 'byte' || n === 'word' || n === 'long') { const size = { byte: 1, word: 2, long: 4 }[n]; this.need('['); const addr = this.expr(); this.need(']'); const idx = this.index(); return { t: 'mem', size, addr, idx, line }; }
    if (n === 'spr') { this.need('['); const idx = this.expr(); this.need(']'); return { t: 'spr', idx, line }; }
    if (n === 'string') { this.need('('); const parts = []; do { const s = this.peek(); if (s.k === 'str') { this.p++; for (const ch of s.v) parts.push(ch.charCodeAt(0)); } else parts.push(this.constExpr() & 255); } while (this.eat(',')); this.need(')'); return { t: 'str', bytes: parts, line }; }
    if (n === 'constant') { this.need('('); const v = this.constExpr(); this.need(')'); return { t: 'num', v, line }; }
    if (n === 'float' || n === 'round' || n === 'trunc') { this.need('('); const e = this.expr(); this.need(')'); const v = constValue({ t: 'fn', n, a: e }, prog); if (v === null) this.err('a constant is expected', t); return { t: 'num', v, float: n === 'float', line }; }
    if (/^(lookup|lookupz|lookdown|lookdownz)$/.test(n)) { this.need('('); const sel = this.expr(); this.need(':'); const list = []; do { const a = this.expr(); if (this.eat('..')) list.push({ lo: a, hi: this.expr() }); else list.push({ v: a }); } while (this.eat(',')); this.need(')'); return { t: 'lookup', n, sel, list, line }; }
    if (m) {
      // locals first: result, parameters, locals
      const loc = n === 'result' || n === m.result ? { kind: 'result' } : m.params.includes(n) ? { kind: 'param', i: m.params.indexOf(n) } : m.locals.find(x => x.name === n) ? { kind: 'local', i: m.locals.findIndex(x => x.name === n) } : null;
      if (loc) return this.varTail({ t: 'var', scope: 'local', name: n === 'result' ? m.result : n, loc, line });
    }
    if (REGS[n] !== undefined) {
      const r = { t: 'reg', name: n, line };
      if (this.eat('[')) { r.hi = this.expr(); if (this.eat('..')) r.lo = this.expr(); this.need(']'); }
      return r;
    }
    if (prog.con[n] !== undefined) return { t: 'num', v: prog.con[n], name: n, line };
    if (BUILTCON[n] !== undefined) return { t: 'num', v: BUILTCON[n], line };
    if (n === 'pi') return { t: 'num', v: 0x40490FDB, float: true, line };
    if (INTR[n]) return { t: 'intr', n, args: this.intrArgs(n), line };
    const gv = prog.vars.find(v => v.name === n);
    if (gv) return this.varTail({ t: 'var', scope: 'var', name: n, size: gv.size, line });
    if (this.dat[n]) return this.varTail({ t: 'var', scope: 'dat', name: n, size: this.dat[n].size, line });
    if (this.mnames[n]) return { t: 'call', name: n, args: this.args(), line };
    const ob = prog.objs.find(o => o.name === n);
    if (ob) {
      let oi = null; if (this.isOp('[')) oi = this.index();
      if (this.eat('#')) { const c = this.peek(); this.p++; return { t: 'objcon', obj: n, name: c.v, line }; }
      this.need('.'); const mt = this.peek(); this.p++; return { t: 'call', obj: n, oi, name: mt.v, args: this.args(), line };
    }
    this.err('unknown name ' + t.raw, t);
  }
  intrArgs(n) {
    // cognew / coginit: a method call as the first (cognew) or second (coginit) argument is not called, it is started
    const a = []; if (this.eat('(')) { if (!this.isOp(')')) do a.push(this.expr()); while (this.eat(',')); this.need(')'); } return a;
  }
  // name[idx], name.byte[idx] ...
  varTail(v) {
    if (this.isOp('.') && this.isId(undefined, 1) && /^(byte|word|long)$/.test(this.peek(1).v)) { this.p++; v.as = { byte: 1, word: 2, long: 4 }[this.peek().v]; this.p++; }
    const i = this.index(); if (i) v.idx = i;
    return v;
  }
}
function isLvalue(a) { return a && (a.t === 'var' || a.t === 'mem' || a.t === 'reg' || a.t === 'spr'); }

// a constant's value (32-bit), or null
function constValue(e, prog) {
  const c = x => constValue(x, prog);
  switch (e.t) {
    case 'num': return e.v | 0;
    case 'un': { const a = c(e.a); if (a === null) return null; return unop(e.op, a); }
    case 'bin': { const a = c(e.a), b = c(e.b); if (a === null || b === null) return null; return binop(e.op, a, b); }
    case 'fn': { const a = c(e.a); if (a === null) return null; const f = new Float32Array(1), iv = new Int32Array(f.buffer); if (e.n === 'float') { f[0] = a; return iv[0]; } iv[0] = a; return e.n === 'round' ? Math.round(f[0]) | 0 : Math.trunc(f[0]) | 0; }
    case 'objcon': return prog.objcon && prog.objcon(e.obj, e.name);
  }
  return null;
}
function unop(op, a) {
  switch (op) {
    case '-': return -a | 0; case '!': return ~a; case '||': return (a < 0 ? -a : a) | 0; case '|<': return 1 << (a & 31);
    case '>|': return a === 0 ? 0 : 32 - Math.clz32(a); case '^^': return Math.floor(Math.sqrt(a >>> 0)); case 'not': return a ? 0 : -1;
  }
  return null;
}
function binop(op, a, b) {
  switch (op) {
    case '+': return a + b | 0; case '-': return a - b | 0; case '*': return Math.imul(a, b); case '**': return Number(BigInt(a) * BigInt(b) >> 32n & 0xFFFFFFFFn) | 0;
    case '/': return b ? a / b | 0 : null; case '//': return b ? a % b | 0 : null;
    case '<<': return a << (b & 31); case '>>': return a >>> (b & 31) | 0; case '~>': return a >> (b & 31);
    case '<-': b &= 31; return (a << b | a >>> (32 - b)) | 0; case '->': b &= 31; return (a >>> b | a << (32 - b)) | 0;
    case '><': { const n = (b & 31) || 32; let r = 0; for (let k = 0; k < n; k++) if (a >>> k & 1) r |= 1 << (n - 1 - k); return r | 0; }
    case '&': return a & b; case '|': return a | b; case '^': return a ^ b;
    case '#>': return a < b ? b : a; case '<#': return a > b ? b : a;
    case '<': return a < b ? -1 : 0; case '>': return a > b ? -1 : 0; case '=<': return a <= b ? -1 : 0; case '=>': return a >= b ? -1 : 0;
    case '==': return a === b ? -1 : 0; case '<>': return a !== b ? -1 : 0;
    case 'and': return a && b ? -1 : 0; case 'or': return a || b ? -1 : 0;
  }
  return null;
}
// ── THE PREPROCESSOR (14 Dec 2026) ──
// ITS RULES ARE THE P2 COMPILER'S (tools/spasm/p2, which has PNut-TS's), by his word of 14 Dec 02:48: "For consistency,
// let's have the preprocessor use the P2 compiler's rules." (The first version, some hours before, did what the Bench's
// P1 compiler, OpenSpin, does: where the two part is listed in docs/SPIN-PASM-DESIGN.md.)
//   #define NAME [value]   first on a line (blanks may stand before it; the word in any case). A name with a value is put
//                          in place of the name in the lines that follow: the WHOLE word, in the SAME CASE, not in a
//                          string or a comment, not in a # line; what is put in is looked through again. A name
//                          without a value is a flag only. The first definition of a name stays. A comment after
//                          the value is not part of it.
//   #undef NAME
//   #ifdef NAME / #ifndef NAME / #elseifdef NAME / #elseifndef NAME / #else / #endif   nested; the name in any case
//   #include "file.spin"   the file's lines stand in the line's place, under a comment line that says so
//   #error text            stops the compiling        #warn text   a message (messages in the output; the add-on's window)
//   #pragma exportdef NAME the name (with its value) is given to the files read after this one
// THE DEFINES ARE EACH FILE'S OWN: an included file and an object start with the names given to the compiler
// (opts.defines) and those some file before has exported, and nothing of theirs comes back.
// A line that is left out, and a # line, stays as an empty line, so line numbers hold - but after an #include they count
// the included lines. A # line inside a { } comment is a comment.
// pp: { defines: { NAME: 'value' | '' }, exported: Map, msgs: [], file(name) -> text }
const PP_LINE = /^\s*#(define|undef|ifdef|ifndef|elseifdef|elseifndef|else|endif|error|warn|pragma|include)\b\s*(.*)$/i;
// one line gone through: names replaced (defs: a Map of name -> value) or comments taken out (strip); st.depth is the { }
// comment depth, carried from line to line
function ppScan(line, st, defs, strip) {
  let out = '', i = 0; const n = line.length, idS = /[A-Za-z_]/, idC = /[A-Za-z0-9_]/;
  while (i < n) {
    const c = line[i];
    if (st.depth > 0) { if (c === '{') st.depth++; else if (c === '}') st.depth--; if (!strip) out += c; i++; continue; }
    if (c === '"') { let j = i + 1; while (j < n && line[j] !== '"') j++; out += line.slice(i, Math.min(n, j + 1)); i = j + 1; continue; }
    if (c === "'") { if (!strip) out += line.slice(i); break; }
    if (c === '{') { st.depth++; if (!strip) out += c; i++; continue; }
    if (c === '$' || c === '%' || (c >= '0' && c <= '9')) { let j = i + 1; while (j < n && idC.test(line[j])) j++; out += line.slice(i, j); i = j; continue; }      // (a number: $FACE is not a name)
    if (idS.test(c)) { let j = i + 1; while (j < n && idC.test(line[j])) j++; const w = line.slice(i, j), v = defs ? defs.get(w) : undefined; if (typeof v === 'string' && v !== '') { out += v; st.changed = true; } else out += w; i = j; continue; }
    out += c; i++;
  }
  return out;
}
function preprocess(text, name, pp, level) {
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const D = new Map(); for (const k in (pp.defines || {})) D.set(k, String(pp.defines[k] === true ? '' : pp.defines[k])); if (pp.exported) for (const [k, v] of pp.exported) D.set(k, v);
  if (!/^\s*#[a-z]/im.test(text) && ![...D.values()].some(v => v)) return text;
  const lines = text.replace(/\r\n?/g, '\n').split('\n'), out = [], st = { depth: 0 }, stack = []; let on = true;
  const has = a => { const la = a.toLowerCase(); for (const k of D.keys()) if (k.toLowerCase() === la) return true; return false; };
  // (what is put in is looked through again, eight times at the most: #define A B / #define B 5 makes A 5)
  const subst = line => { const d0 = st.depth; let l = line; for (let n = 0; n < 8; n++) { st.depth = d0; st.changed = false; const t = ppScan(l, st, D, false); if (!st.changed) return t; l = t; } return l; };
  lines.forEach((line, k) => {
    const m = st.depth === 0 ? PP_LINE.exec(line) : null;
    if (!m) { if (on) out.push(subst(line)); else { ppScan(line, st, null, true); out.push(''); } return; }
    const d = m[1].toLowerCase(), rest = ppScan(m[2], { depth: 0 }, null, true).trim(), a = (/^\S*/.exec(rest) || [''])[0], top = stack[stack.length - 1], ln = k + 1; out.push('');
    if (d === 'ifdef' || d === 'ifndef') { const c = has(a) === (d === 'ifdef'); stack.push({ outer: on, taken: c, line: ln }); on = on && c; return; }
    if (d === 'elseifdef' || d === 'elseifndef') { if (!top) throw new SpinError('#' + d.toUpperCase() + ' without #IFDEF', ln); const c = has(a) === (d === 'elseifdef'); on = top.outer && !top.taken && c; top.taken = top.taken || c; return; }
    if (d === 'else') { if (!top) throw new SpinError('#ELSE without #IFDEF', ln); on = top.outer && !top.taken; top.taken = true; return; }
    if (d === 'endif') { if (!top) throw new SpinError('#ENDIF without #IFDEF', ln); on = top.outer; stack.pop(); return; }
    if (!on) return;
    if (d === 'define') { if (!/^[A-Za-z_]\w*$/.test(a)) throw new SpinError('#DEFINE needs a name', ln); if (!D.has(a)) D.set(a, rest.slice(a.length).trim()); return; }          // (the first definition stays)
    if (d === 'undef') { D.delete(a); return; }
    if (d === 'error') throw new SpinError('#ERROR ' + rest, ln);
    if (d === 'warn') { pp.msgs.push({ kind: 'warn', file: name, line: ln, text: rest }); return; }
    if (d === 'pragma') { const pm = /^exportdef\s+([A-Za-z_]\w*)\s*$/i.exec(rest); if (!pm) throw new SpinError('#PRAGMA ' + rest + ': only #PRAGMA EXPORTDEF NAME is known', ln); if (!D.has(pm[1])) throw new SpinError('#PRAGMA EXPORTDEF ' + pm[1] + ': the name is not defined', ln); if (!pp.exported) pp.exported = new Map(); pp.exported.set(pm[1], D.get(pm[1])); return; }
    // #include
    const fm = /^"([^"]+)"\s*$/.exec(rest); if (!fm) throw new SpinError('#INCLUDE needs a file name in quotes', ln);
    if (/\.[^.\\\/]+$/.test(fm[1]) && !/\.spin$/i.test(fm[1])) throw new SpinError('#INCLUDE "' + fm[1] + '": the file must be a .spin file', ln);
    if ((level | 0) > 16) throw new SpinError('#INCLUDE "' + fm[1] + '": files include one another without end', ln);
    let inc; try { inc = pp.file ? pp.file(fm[1]) : undefined; } catch (e) { inc = undefined; } if (typeof inc !== 'string') throw new SpinError('#INCLUDE "' + fm[1] + '": the file is not here', ln);
    if (!pp.exported) pp.exported = new Map();
    out.pop(); out.push("' (#INCLUDE \"" + fm[1] + '": its lines follow; line numbers below count them)'); for (const l of preprocess(inc, fm[1], pp, (level | 0) + 1).replace(/\r\n?/g, '\n').split('\n')) out.push(l);
  });
  if (stack.length) throw new SpinError('#IFDEF without #ENDIF', stack[stack.length - 1].line);
  return out.join('\n');
}
// the files a program's OBJ sections name, in their order (for the order the files are read in)
function objFiles(text) {
  const st = { depth: 0 }, out = []; let sec = '';
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    const was = st.depth, code = ppScan(line, st, null, true); if (was > 0) continue;
    const m = /^(con|var|obj|pub|pri|dat)(?![A-Za-z0-9_])/i.exec(code); if (m) sec = m[1].toLowerCase();
    if (sec === 'obj') { const re = /:\s*"([^"]*)"/g; let q; while ((q = re.exec(code))) out.push(q[1]); }
  }
  return out;
}
module.exports = { parse, lex, constValue, binop, unop, SpinError, REGS, BIN, preprocess, objFiles };
