// ─────────────────────────────────────────────────────────────────────────────
//  Hover help: what is this word, what type is it, and what is its value?
//
//  Uses the lexer's symbol table for user names, a CON-block evaluator for
//  constant values, and SPIN2_DOCS (from the P2 Knowledge Base) for built-ins.
// ─────────────────────────────────────────────────────────────────────────────

// ── constant expressions (Spin2 operator precedence) ─────────────────────────
const Spin2Const = {
  // binary operators, by precedence level (higher binds tighter)
  BIN: {
    '>>': 10, '<<': 10, '->': 10, '<-': 10, 'sar': 10, 'ror': 10, 'rol': 10, 'rev': 10, 'zerox': 10, 'signx': 10,
    '&': 9, '^': 8, '|': 7,
    '*': 6, '/': 6, '+/': 6, '//': 6, '+//': 6, 'sca': 6, 'scas': 6, 'frac': 6, '*.': 6, '/.': 6,
    '+': 5, '-': 5, '+.': 5, '-.': 5,
    '#>': 4, '<#': 4,
    'addbits': 3, 'addpins': 3,
  },
  OPS: ['+//', '+/', '//', '>>', '<<', '->', '<-', '#>', '<#', '+.', '-.', '*.', '/.', '+', '-', '*', '/', '&', '|', '^', '!', '~', '(', ')'],

  tokenize(s) {
    const out = [];
    let i = 0;
    while (i < s.length) {
      if (/\s/.test(s[i])) { i++; continue; }
      const rest = s.slice(i);
      let m = /^(\$[0-9a-f_]+|%%[0-3_]+|%[01_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:e[+-]?\d+)?)/i.exec(rest);
      if (m) { out.push({ t: 'num', v: m[1] }); i += m[1].length; continue; }
      m = /^[a-z_]\w*/i.exec(rest);
      if (m) { out.push({ t: 'id', v: m[0].toLowerCase() }); i += m[0].length; continue; }
      const op = this.OPS.find(o => rest.startsWith(o));
      if (!op) return null;
      out.push({ t: 'op', v: op }); i += op.length;
    }
    return out;
  },

  num(text) {
    const t = text.replace(/_/g, '');
    if (t.startsWith('$')) return { v: parseInt(t.slice(1), 16) | 0 };
    if (t.startsWith('%%')) return { v: parseInt(t.slice(2), 4) | 0 };
    if (t.startsWith('%')) return { v: parseInt(t.slice(1), 2) | 0 };
    if (/[.e]/i.test(t)) return { v: parseFloat(t), f: true };
    return { v: Number(t) | 0 };
  },

  // evaluate an expression; lookup(name) returns {v, f} or null
  evaluate(text, lookup) {
    const toks = this.tokenize(text);
    if (!toks || !toks.length) return null;
    let p = 0;
    const peek = () => toks[p];
    const unary = () => {
      const t = toks[p++];
      if (!t) throw 0;
      if (t.t === 'num') return this.num(t.v);
      if (t.t === 'op' && t.v === '(') { const v = expr(0); if (!toks[p] || toks[p++].v !== ')') throw 0; return v; }
      if (t.t === 'op' && (t.v === '-' || t.v === '-.')) { const a = unary(); return a.f ? { v: -a.v, f: true } : { v: (-a.v) | 0 }; }
      if (t.t === 'op' && (t.v === '!' || t.v === '~')) { const a = unary(); return { v: ~a.v }; }
      if (t.t === 'op' && t.v === '+') return unary();
      if (t.t === 'id') {
        const fns = {
          abs: a => ({ v: Math.abs(a.v) | 0 }), sqrt: a => ({ v: Math.floor(Math.sqrt(a.v >>> 0)) }),
          encod: a => ({ v: a.v ? 31 - Math.clz32(a.v) : 0 }), decod: a => ({ v: (1 << (a.v & 31)) | 0 }),
          bmask: a => ({ v: (a.v & 31) === 31 ? -1 : ((1 << ((a.v & 31) + 1)) - 1) | 0 }),
          ones: a => { let n = 0, x = a.v >>> 0; while (x) { n += x & 1; x >>>= 1; } return { v: n }; },
          float: a => ({ v: a.v, f: true }), round: a => ({ v: Math.round(a.v) | 0 }), trunc: a => ({ v: Math.trunc(a.v) | 0 }),
        };
        if (fns[t.v] && peek() && (peek().v === '(' || ['abs', 'sqrt', 'encod', 'decod', 'bmask', 'ones'].includes(t.v))) return fns[t.v](unary());
        const v = lookup(t.v);
        if (!v) throw 0;
        return v;
      }
      throw 0;
    };
    const apply = (op, a, b) => {
      if (a.f || b.f || op.endsWith('.')) {
        const x = a.v, y = b.v;
        const r = { '+': x + y, '+.': x + y, '-': x - y, '-.': x - y, '*': x * y, '*.': x * y, '/': x / y, '/.': x / y }[op];
        if (r === undefined) throw 0;
        return { v: r, f: true };
      }
      const x = a.v | 0, y = b.v | 0;
      switch (op) {
        case '+': return { v: (x + y) | 0 };
        case '-': return { v: (x - y) | 0 };
        case '*': return { v: Math.imul(x, y) };
        case '/': if (!y) throw 0; return { v: (x / y) | 0 };
        case '+/': if (!y) throw 0; return { v: Math.floor((x >>> 0) / (y >>> 0)) | 0 };
        case '//': if (!y) throw 0; return { v: x % y };
        case '+//': if (!y) throw 0; return { v: ((x >>> 0) % (y >>> 0)) | 0 };
        case '<<': return { v: x << (y & 31) };
        case '>>': return { v: x >>> (y & 31) | 0 };
        case 'sar': return { v: x >> (y & 31) };
        case '->': case 'ror': return { v: ((x >>> (y & 31)) | (x << (32 - (y & 31)))) | 0 };
        case '<-': case 'rol': return { v: ((x << (y & 31)) | (x >>> (32 - (y & 31)))) | 0 };
        case '&': return { v: x & y };
        case '|': return { v: x | y };
        case '^': return { v: x ^ y };
        case '#>': return { v: Math.max(x, y) };
        case '<#': return { v: Math.min(x, y) };
        case 'addbits': return { v: (x & 31) | ((y & 31) << 5) };
        case 'addpins': return { v: (x & 63) | ((y & 31) << 6) };
      }
      throw 0;
    };
    const expr = (minPrec) => {
      let left = unary();
      for (;;) {
        const t = peek();
        if (!t || (t.t !== 'op' && t.t !== 'id')) break;
        const prec = this.BIN[t.v];
        if (!prec || prec < minPrec) break;
        p++;
        left = apply(t.v, left, expr(prec + 1));
      }
      return left;
    };
    try {
      const v = expr(0);
      return p === toks.length ? v : null;
    } catch { return null; }
  },

  // Evaluate every CON constant in the document, in order.  → Map name → {v, f}
  evaluateAll(editor) {
    const out = new Map();
    const docs = this.syms();
    const lookup = (name) => {
      if (out.has(name)) return out.get(name);
      const d = docs[name];
      if (d && d[0]) return /^-?[\d.]+$/.test(d[0]) && d[0].includes('.') ? { v: parseFloat(d[0]), f: true } : this.num(d[0]);
      return null;
    };
    const lines = editor.buf.lines;
    let counter = 0;                       // enumeration counter (#n, A, B, C …)
    for (let i = 0; i < lines.length; i++) {
      const e = editor.lex[i];
      if (!e || e.block !== 'con') continue;
      let code = lines[i].split('');
      for (const t of e.tokens)
        if (t.k === 'comment' || t.k === 'docComment' || t.k.startsWith('block_')) for (let c = t.s; c < t.e; c++) code[c] = ' ';
      code = code.join('');
      // split into comma-separated statements at bracket depth 0
      const parts = [];
      let depth = 0, start = 0;
      for (let c = 0; c < code.length; c++) {
        if ('([{'.includes(code[c])) depth++;
        else if (')]}'.includes(code[c])) depth--;
        else if (code[c] === ',' && depth === 0) { parts.push(code.slice(start, c)); start = c + 1; }
      }
      parts.push(code.slice(start));
      for (const raw of parts) {
        const s = raw.trim();
        if (!s) continue;
        let m;
        if ((m = /^([A-Za-z_]\w*)\s*=(.*)$/.exec(s))) {
          const v = this.evaluate(m[2], lookup);
          if (v) out.set(m[1].toLowerCase(), v);
        } else if ((m = /^#(.*?)(\[(.*)\])?$/.exec(s))) {
          const v = this.evaluate(m[1], lookup);
          if (v) counter = v.v | 0;
        } else if ((m = /^([A-Za-z_]\w*)\s*(\[(.*)\])?$/.exec(s))) {
          out.set(m[1].toLowerCase(), { v: counter });
          const step = m[3] ? this.evaluate(m[3], lookup) : null;
          counter += step ? step.v | 0 : 1;
        }
      }
    }
    return out;
  },

  syms() { return typeof SPIN2_DOCS !== 'undefined' ? SPIN2_DOCS.sym : {}; },

  // the constants of a file that is not the one in the editor (a child object's, for obj#NAME): its lines, a lexer
  evaluateLines(lines, lexer) {
    const lex = []; let st = lexer.initialState();
    for (const l of lines) { const e = lexer.lexLine(l, st); lex.push(e); st = e.end; }
    return this.evaluateAll({ buf: { lines }, lex });
  },

  format(val) {
    if (!val) return '';
    if (val.f) return `${+val.v.toPrecision(7)}  (float)`;
    const v = val.v | 0, u = v >>> 0;
    const group = (digits, n) => digits.replace(new RegExp(`(?=(?:.{${n}})+$)`, 'g'), '_').replace(/^_/, '');
    const hex = '$' + u.toString(16).toUpperCase().padStart(u > 0xFFFF ? 8 : 4, '0');      // (v260-pre34; Chip, 24 Dec 2026: no underscore in a hex number the app shows - it was at odds with the arrays' panes and the other grids)
    let s = String(v);
    if (u > 9) s += '  ·  ' + hex;
    if (u > 1 && u < 65536) s += '  ·  %' + group(u.toString(2), 4);
    return s;
  },
};

// ── constant expressions on the P1 (v218): Spin's operators and their precedence (Propeller Manual, Table 2-10) ──
// What a CON block may hold: numbers, other constants, the unary - + ! ^^ || |< >|, the binary operators below, NOT /
// AND / OR, FLOAT() ROUND() TRUNC(). Integers are 32-bit; a float stays a float through + - * / and compares.
const Spin1Const = Object.assign(Object.create(Spin2Const), {
  BIN: { '->': 10, '<-': 10, '>>': 10, '<<': 10, '~>': 10, '><': 10, '&': 9, '|': 8, '^': 8, '*': 7, '**': 7, '/': 7, '//': 7, '+': 6, '-': 6,
    '#>': 5, '<#': 5, '<': 4, '>': 4, '<>': 4, '==': 4, '=<': 4, '=>': 4, 'and': 2, 'or': 1 },
  OPS: ['->', '<-', '>>', '<<', '~>', '><', '**', '//', '#>', '<#', '<>', '==', '=<', '=>', '|<', '>|', '^^', '||', '&', '|', '^', '*', '/', '+', '-', '<', '>', '!', '(', ')'],
  syms() { return typeof SPIN1_DOCS !== 'undefined' ? SPIN1_DOCS.sym : {}; },
  evaluate(text, lookup) {
    const toks = this.tokenize(text);
    if (!toks || !toks.length) return null;
    let p = 0;
    const peek = () => toks[p], bool = b => ({ v: b ? -1 : 0 });
    const int = a => { if (a.f) throw 0; return a.v | 0; };
    const unary = () => {
      const t = toks[p++];
      if (!t) throw 0;
      if (t.t === 'num') return this.num(t.v);
      if (t.t === 'op') switch (t.v) {
        case '(': { const v = expr(0); if (!toks[p] || toks[p++].v !== ')') throw 0; return v; }
        case '-': { const a = unary(); return a.f ? { v: -a.v, f: true } : { v: (-a.v) | 0 }; }
        case '+': return unary();
        case '!': return { v: ~int(unary()) };
        case '||': { const a = unary(); return a.f ? { v: Math.abs(a.v), f: true } : { v: Math.abs(a.v) | 0 }; }
        case '^^': { const a = unary(); return a.f ? { v: Math.sqrt(a.v), f: true } : { v: Math.floor(Math.sqrt(a.v >>> 0)) }; }
        case '|<': return { v: (1 << (int(unary()) & 31)) | 0 };
        case '>|': { const x = int(unary()); return { v: x ? 32 - Math.clz32(x) : 0 }; }
        default: throw 0;
      }
      if (t.v === 'not') return bool(!expr(4).v);                 // (NOT binds looser than the comparisons, tighter than AND)
      if ((t.v === 'float' || t.v === 'round' || t.v === 'trunc' || t.v === 'constant') && peek() && peek().v === '(') {
        const a = unary();
        if (t.v === 'constant') return a;
        if (t.v === 'float') return { v: int(a), f: true };
        if (!a.f) throw 0;
        return { v: (t.v === 'round' ? Math.sign(a.v) * Math.round(Math.abs(a.v)) : Math.trunc(a.v)) | 0 };
      }
      const v = lookup(t.v);
      if (!v) throw 0;
      return v;
    };
    const apply = (op, a, b) => {
      if (a.f || b.f) {
        if (!a.f || !b.f) throw 0;                                // (the compiler refuses a float beside an integer)
        const x = a.v, y = b.v;
        switch (op) {
          case '+': return { v: x + y, f: true }; case '-': return { v: x - y, f: true }; case '*': return { v: x * y, f: true }; case '/': return { v: x / y, f: true };
          case '<': return bool(x < y); case '>': return bool(x > y); case '<>': return bool(x !== y); case '==': return bool(x === y); case '=<': return bool(x <= y); case '=>': return bool(x >= y);
          case '#>': return { v: Math.max(x, y), f: true }; case '<#': return { v: Math.min(x, y), f: true };
          case 'and': return bool(x && y); case 'or': return bool(x || y);
        }
        throw 0;
      }
      const x = a.v | 0, y = b.v | 0, n = y & 31;
      switch (op) {
        case '+': return { v: (x + y) | 0 };
        case '-': return { v: (x - y) | 0 };
        case '*': return { v: Math.imul(x, y) };
        case '**': return { v: Number(BigInt.asIntN(32, (BigInt(x) * BigInt(y)) >> 32n)) };
        case '/': if (!y) throw 0; return { v: (x / y) | 0 };
        case '//': if (!y) throw 0; return { v: x % y };
        case '<<': return { v: x << n };
        case '>>': return { v: x >>> n | 0 };
        case '~>': return { v: x >> n };
        case '->': return { v: ((x >>> n) | (x << (32 - n))) | 0 };
        case '<-': return { v: ((x << n) | (x >>> (32 - n))) | 0 };
        case '><': { let r = 0; for (let i = 0; i < 32; i++) r |= (x >>> i & 1) << (31 - i); return { v: (r >>> ((32 - n) & 31)) | 0 }; }   // (the low n bits reversed; 0 = all 32)
        case '&': return { v: x & y };
        case '|': return { v: x | y };
        case '^': return { v: x ^ y };
        case '#>': return { v: Math.max(x, y) };
        case '<#': return { v: Math.min(x, y) };
        case '<': return bool(x < y); case '>': return bool(x > y); case '<>': return bool(x !== y); case '==': return bool(x === y);
        case '=<': return bool(x <= y); case '=>': return bool(x >= y);
        case 'and': return bool(x && y); case 'or': return bool(x || y);
      }
      throw 0;
    };
    const expr = (minPrec) => {
      let left = unary();
      for (;;) {
        const t = peek();
        if (!t || (t.t !== 'op' && t.t !== 'id')) break;
        const prec = this.BIN[t.v];
        if (!prec || prec < minPrec) break;
        p++;
        left = apply(t.v, left, expr(prec + 1));
      }
      return left;
    };
    try {
      const v = expr(0);
      return p === toks.length ? v : null;
    } catch { return null; }
  },
});

// ── hover text for a token ───────────────────────────────────────────────────
class Spin2Hover {
  constructor(editor) {
    this.ed = editor;
    this.cacheVersion = -1;
  }

  _refresh() {
    if (this.cacheVersion === this.ed.buf.version) return;
    this.sym = this.ed.lexer.scanSymbols(this.ed.buf.lines);
    this.C = this.ed.chip === 'p1' ? Spin1Const : Spin2Const;          // (v218) a .spin file: the P1's operators
    this.consts = this.C.evaluateAll(this.ed);
    this.cacheVersion = this.ed.buf.version;
  }

  static SIZE_TEXT = { byte: 'BYTE · 8 bits', word: 'WORD · 16 bits', long: 'LONG · 32 bits' };
  static ROLE_TEXT = { param: 'parameter', result: 'return value', local: 'local variable' };
  static EFFECTS = {
    wc: 'write the C flag', wz: 'write the Z flag', wcz: 'write the C and Z flags',
    wr: 'write the result to the destination (the default for most instructions)', nr: 'do not write the result: only the flags named change',
    andc: 'C = C AND result', andz: 'Z = Z AND result', orc: 'C = C OR result', orz: 'Z = Z OR result',
    xorc: 'C = C XOR result', xorz: 'Z = Z XOR result',
  };

  static hex(v) { return '$' + (v >>> 0).toString(16).toUpperCase().padStart(8, '0'); }      // (v260-pre34; Chip, 24 Dec 2026: no underscore in a hex number the app shows - it was at odds with the arrays' panes and the other grids)

  // DEBUG output commands: UDEC, SDEC_BYTE_ARRAY, ZSTR_ … (a trailing _ prints just the value, not "expr = ")
  static debugDoc(lw) {
    const W = lw.toUpperCase(), bare = lw.endsWith('_'), b = bare ? lw.slice(0, -1) : lw;
    const special = {
      c_z: ['C_Z', 'shows the C and Z flags · needs {Spin2_v46} or later'], dly: ['DLY(milliseconds)', 'pauses the DEBUG output for that many milliseconds'],
      pc_key: ['PC_KEY(pointer)', 'reads a key pressed in the DEBUG window into the variable'],
      pc_mouse: ['PC_MOUSE(pointer)', 'reads the mouse position and buttons in a DEBUG display window into 7 longs'],
      zstr: ['ZSTR(address)', 'shows the zero-terminated string at the hub address'], lstr: ['LSTR(address, length)', 'shows the string of that length at the hub address'],
      bool: ['BOOL(value)', 'shows TRUE or FALSE · needs {Spin2_v44} or later'],
    };
    let sig, what;
    if (special[b]) [sig, what] = special[b];
    else {
      const m = /^(u|s|f)(dec|hex|bin)(?:_(byte|word|long))?(_reg)?(_array)?$/.exec(b);
      if (!m) return { title: W, detail: ['DEBUG command'] };
      const kind = m[1] === 'f' ? 'floating-point' : `${m[1] === 'u' ? 'unsigned' : 'signed'} ${{ dec: 'decimal', hex: 'hexadecimal', bin: 'binary' }[m[2]]}`;
      const size = m[3] ? ` ${m[3]}${m[5] ? 's' : ''}` : '';
      if (m[4]) { sig = `${W.replace(/_$/, '')}(register, count)`; what = `shows ${kind} values of that many cog registers`; }
      else if (m[5]) { sig = `${W.replace(/_$/, '')}(address, count)`; what = `shows that many ${kind}${size || ' long'}${size ? '' : 's'} from the hub address`; }
      else { sig = `${W.replace(/_$/, '')}(value)`; what = `shows a ${kind}${size ? ' ' + size.trim() : ''} value`; }
    }
    if (bare) sig = sig.replace(/^(\w+)/, '$1_');
    return { title: `${W}  —  DEBUG command`, detail: [sig, what, bare ? 'the _ form prints just the value(s), without the expression text' : `prints "expression = value"; ${W}_ prints just the value(s)`].filter(Boolean),
      note: 'Use inside DEBUG(…); several may be listed, separated by commas.' };
  }

  static condText(w) {
    const alias = {
      if_a: 'nc_and_nz', if_gt: 'nc_and_nz', if_00: 'nc_and_nz', if_01: 'nc_and_z', if_10: 'c_and_nz', if_11: 'c_and_z',
      if_ae: 'nc', if_ge: 'nc', if_0x: 'nc', if_b: 'c', if_lt: 'c', if_1x: 'c', if_e: 'z', if_x1: 'z', if_ne: 'nz', if_x0: 'nz',
      if_be: 'c_or_z', if_le: 'c_or_z', if_not_00: 'c_or_z', if_not_01: 'c_or_nz', if_not_10: 'nc_or_z', if_not_11: 'nc_or_nz',
      if_same: 'c_eq_z', if_diff: 'c_ne_z',
    };
    if (w === '_ret_') return 'execute, then return (no condition)';
    if (w === 'if_always') return 'always execute';
    if (w === 'if_never') return 'never execute';
    const body = alias[w] || w.replace(/^if_/, '');
    const f = x => ({ c: 'C = 1', nc: 'C = 0', z: 'Z = 1', nz: 'Z = 0' }[x]);
    const m = /^(n?[cz])(?:_(and|or|eq|ne)_(n?[cz]))?$/.exec(body);
    if (!m) return '';
    if (!m[2]) return 'execute if ' + f(m[1]);
    if (m[2] === 'eq') return 'execute if C = Z';
    if (m[2] === 'ne') return 'execute if C ≠ Z';
    return `execute if ${f(m[1])} ${m[2].toUpperCase()} ${f(m[3])}`;
  }

  // an instruction with ## operands assembles to more than one long: an AUGD and/or AUGS carrying bits 31..9,
  // then the instruction itself with only the low 9 bits. Works from the source alone; values show when the
  // expression can be worked out (from this file's constants, or the last compile's).
  _augInfo(line, tok, word) {
    let rest = line.slice(tok.e).replace(/\{[^}]*\}/g, ' ').replace(/'.*$/, '').trim();
    if (!rest.includes('##')) return null;
    let eff = '';
    const em = /\s+(wcz|wc|wz|andc|andz|orc|orz|xorc|xorz)\s*$/i.exec(rest);
    if (em) { eff = ' ' + em[1].toLowerCase(); rest = rest.slice(0, em.index).trim(); }
    const ops = []; let depth = 0, cur = '';
    for (const c of rest) { if (c === '(') depth++; if (c === ')') depth--; if (c === ',' && !depth) { ops.push(cur.trim()); cur = ''; } else cur += c; }
    ops.push(cur.trim());
    const tbl = typeof P2_OPCODES !== 'undefined' ? P2_OPCODES : [];
    const op = tbl.find(o => o[0] === word.toUpperCase());
    const free = op ? ~op[1] & 0x0FFFFFFF : 0x3FFFF, hasD = (free >>> 9) & 0x1FF, hasS = free & 0x1FF;
    const field = i => hasD && hasS ? (i === 0 ? 'D' : 'S') : hasD ? 'D' : 'S';
    const look = name => {
      if (this.consts.has(name)) return this.consts.get(name);
      const c = this.ed.compiledConst && this.ed.compiledConst(name);
      return c && c[1] === 'int' ? { v: c[0] | 0 } : null;
    };
    const augs = [], low = [], notes = [];
    ops.forEach((o, i) => {
      if (!o.startsWith('##')) { low.push(o); return; }
      const ex = o.slice(2).trim(), f = field(i), aug = f === 'D' ? 'augd' : 'augs';
      let v = null;
      try { const r = Spin2Const.evaluate(ex, look); if (r && !r.f) v = r.v >>> 0; } catch (e) { v = null; }
      if (v !== null) {
        augs.push({ f, t: `${aug}    #${Spin2Hover.hex(v & ~0x1FF)}` });
        low.push(`#${v & 0x1FF}`);
        notes.push(`##${ex} = ${v | 0}  (${Spin2Hover.hex(v)})`);
      } else {
        augs.push({ f, t: `${aug}    #(${ex}) & !$1FF` });
        low.push(`#(${ex}) & $1FF`);
      }
    });
    augs.sort((a, b) => (a.f === 'D' ? 0 : 1) - (b.f === 'D' ? 0 : 1));   // AUGD goes first, then AUGS (as PNut assembles them)
    const lw = word.toLowerCase();
    return [`assembles to ${augs.length + 1} longs:`, ...augs.map(a => '  ' + a.t), `  ${lw.padEnd(7)} ${low.join(', ')}${eff}   (low 9 bits)`, ...notes];
  }

  // → { title, detail: [lines], note } or null
  info(lineIdx, tok) {
    this._refresh();
    const ed = this.ed, line = ed.buf.lines[lineIdx];
    const word = line.slice(tok.s, tok.e), lw = word.toLowerCase();
    const p1 = ed.chip === 'p1', C = this.C;                            // (v218) a .spin file: the P1's words and their text
    const D = p1 ? (typeof SPIN1_DOCS !== 'undefined' ? SPIN1_DOCS : { spin: {}, pasm: {}, sym: {} }) : typeof SPIN2_DOCS !== 'undefined' ? SPIN2_DOCS : { spin: {}, pasm: {}, sym: {} };
    const defs = this.sym.defs;
    const at = d => d ? `line ${d.line + 1}` : '';
    const k = tok.k;
    const method = (ed.lex[lineIdx].end || {}).method || '';
    // (v226: a syntax the Knowledge Base gives as a list or a table of forms - "['ABORT', 'ABORT expression']" - is shown
    // as its forms, three at most)
    const forms = t => { if (!/^[\[{]/.test(t || '')) return t; const re = t[0] === '{' ? /:\s*'([^']*)'/g : /'([^']*)'/g, out = []; let m; while ((m = re.exec(t))) out.push(m[1]); return out.length ? out.slice(0, 3).join('   |   ') + (out.length > 3 ? '   |   …' : '') : t; };
    // (v260-pre34) the Knowledge Base writes its hex values $0000_0040: shown without the underscore, as every hex number the app shows
    const plain = t => typeof t === 'string' ? t.replace(/\$[0-9A-Fa-f]+(?:_[0-9A-Fa-f]+)+/g, x => x.replace(/_/g, '')) : t;
    const docOut = (d, title) => d ? { title: title || word, detail: [d[0], forms(d[1]), ...(d[3] || [])].filter(Boolean).map(plain), note: plain(d[2]) } : null;

    let m;
    if ((m = /^(var|dat|local)(Decl|Ref)_(byte|word|long)$/.exec(k))) {
      const key = m[1] === 'local' ? `local:${method}:${lw}` : `${m[1]}:${lw}`;
      const d = defs.get(key) || {};
      const size = d.size || m[3];
      const where = m[1] === 'var' ? 'VAR variable' : m[1] === 'dat' ? 'DAT data'
        : `${Spin2Hover.ROLE_TEXT[d.role] || 'local variable'} of ${method}()`;
      const type = d.ptr ? `^${size.toUpperCase()} pointer  (points to ${size.toUpperCase()}; the pointer itself is a LONG)`
        : Spin2Hover.SIZE_TEXT[size];
      const detail = [type];
      if (d.array != null) {
        const n = C.evaluate(d.array, x => this.consts.get(x) || null);
        detail.push(`array [${d.array}${n && String(n.v) !== d.array ? ' = ' + n.v : ''}]`);
      }
      if (d.directive && d.directive !== size.toUpperCase()) detail.push(d.directive + ' data');
      if (d.line != null && d.line !== lineIdx) detail.push('declared on ' + at(d));
      return { title: `${word}  —  ${where}`, detail };
    }
    // after a successful compile of this exact text, a constant's value as the compiler worked it out
    const cc = /^(constDecl|constRef|constant|hwconst|specialConst)$/.test(k) && ed.compiledConst ? ed.compiledConst(word) : null;
    if (cc) {
      const [v, type] = cc;
      let shown;
      if (type === 'float') { const f = new Float32Array(new Uint32Array([v >>> 0]).buffer)[0]; shown = `${Number(f.toPrecision(7))}  ·  float, ${Spin2Hover.hex(v)}`; }
      else shown = `${v | 0}  ·  ${Spin2Hover.hex(v)}`;
      const d = defs.get('con:' + lw);
      const kind = k === 'constDecl' || k === 'constRef' ? 'CON constant' : 'compiler-set constant';
      return { title: `${word} = ${type === 'float' ? Number(new Float32Array(new Uint32Array([v >>> 0]).buffer)[0].toPrecision(7)) : v | 0}  —  ${kind}`,
        detail: [shown, d && d.line !== lineIdx ? 'defined on ' + at(d) : ''].filter(Boolean), note: 'value from the last compile' };
    }
    switch (k) {
      case 'constDecl': case 'constRef': {
        // (P1) obj#NAME: the constant as the child object's own CON blocks give it, when its file is at hand
        const ti = ed.lex[lineIdx].tokens.indexOf(tok), h1 = ed.lex[lineIdx].tokens[ti - 1], h2 = ed.lex[lineIdx].tokens[ti - 2];
        if (p1 && k === 'constRef' && h1 && h2 && h2.k === 'objRef' && line.slice(h1.s, h1.e) === '#') {
          const on = line.slice(h2.s, h2.e), od = defs.get('obj:' + on.toLowerCase()), file = od && od.file ? od.file.replace(/"/g, '') : '';
          let v = null;
          try { const t = file && ed.fileText && (ed.fileText(file) ?? ed.fileText(file + '.spin')); if (t != null) v = Spin1Const.evaluateLines(String(t).split(/\r?\n/), ed.lexers.p1).get(lw) || null; } catch (e) { v = null; }
          return { title: `${word}  —  constant of object ${on}`, detail: [v ? '= ' + Spin2Const.format(v) : (file ? `set in ${file}${/\.spin$/i.test(file) ? '' : '.spin'}` : ''), v && file ? 'file ' + od.file : ''].filter(Boolean) };
        }
        const v = this.consts.get(lw), d = defs.get('con:' + lw);
        const detail = [v ? '= ' + Spin2Const.format(v) : 'value not computable here'];
        if (d && d.line !== lineIdx) detail.push('defined on ' + at(d));
        return { title: `${word}  —  CON constant`, detail };
      }
      case 'constant': case 'hwconst': case 'specialConst': {
        if (this.consts.has(lw)) {                      // e.g. _clkfreq set in this file's CON block
          const d = defs.get('con:' + lw);
          return { title: `${word}  —  special constant (set in CON)`, detail: ['= ' + Spin2Const.format(this.consts.get(lw))] };
        }
        const s = D.sym[lw];
        if (s) {
          const v = s[0].includes('.') ? { v: parseFloat(s[0]), f: true } : Spin2Const.num(s[0]);
          return { title: `${word}  —  built-in constant`, detail: ['= ' + Spin2Const.format(v)], note: s[1] };
        }
        return docOut(D.spin[lw], word.toUpperCase()) || { title: `${word}  —  built-in constant`, detail: [] };
      }
      case 'methodDecl': case 'methodCall': {
        // obj.method?
        const ti = ed.lex[lineIdx].tokens.indexOf(tok);
        const prev = ed.lex[lineIdx].tokens[ti - 1], prev2 = ed.lex[lineIdx].tokens[ti - 2];
        if (prev && line.slice(prev.s, prev.e) === '.' && prev2 && prev2.k === 'objRef') {
          const on = line.slice(prev2.s, prev2.e), od = defs.get('obj:' + on.toLowerCase());
          // (v226) the method's own declaration and the comment its author wrote with it, from the object's file
          let mm = null; try { const f = od && typeof Spin2Complete !== 'undefined' ? Spin2Complete.fileOf(ed, od.file) : null; if (f) mm = Spin2Complete.members(f.text).methods.find(x => x.name.toLowerCase() === lw) || null; } catch (e) { /* the file is not at hand */ }
          return { title: `${word}  —  method of object ${on}`, detail: [mm ? mm.sig : '', ...(mm ? mm.doc.slice(0, 10) : []), od ? 'object file ' + od.file : ''].filter(Boolean) };
        }
        const d = defs.get('method:' + lw);
        if (!d) return { title: `${word}  —  method call`, detail: [] };
        const decl = ed.buf.lines[d.line];
        const sig = decl.replace(/^\s*(pub|pri)\s+/i, '').replace(/\s*('.*|\{.*)$/, '').trim();
        return { title: `${word}  —  ${d.block.toUpperCase()} method`, detail: [sig, d.line !== lineIdx ? 'defined on ' + at(d) : ''].filter(Boolean) };
      }
      case 'objDecl': case 'objRef': {
        const d = defs.get('obj:' + lw);
        return { title: `${word}  —  child object`, detail: [d ? 'file ' + d.file : '', d && d.line !== lineIdx ? 'declared on ' + at(d) : ''].filter(Boolean) };
      }
      case 'label': case 'labelRef': {
        const d = defs.get('label:' + lw);
        return { title: `${word}  —  code label`, detail: [d && d.line !== lineIdx ? 'on ' + at(d) : 'DAT / PASM code address'] };
      }
      case 'localLabel':
        return { title: `${word}  —  local code label`, detail: ['visible between the surrounding global labels'] };
      case 'number': {
        const v = Spin2Const.num(word);
        return { title: `${word}  —  number`, detail: [Spin2Const.format(v)] };
      }
      case 'continuation':
        return { title: '...  —  line continuation', detail: ['the statement continues on the next line', 'anything after ... on this line is a comment'] };
      case 'string':
        return { title: 'string', detail: [`${Math.max(0, word.length - 2)} characters`] };
      case 'pasmInstr': {
        const r = docOut(D.pasm[lw], word.toUpperCase()) || { title: word.toUpperCase(), detail: [p1 ? 'PASM instruction' : 'PASM2 instruction'] };
        const aug = p1 ? null : this._augInfo(line, tok, word);
        if (aug) r.detail = [...aug, ...(r.detail || [])];
        return r;
      }
      case 'pasmCond':
        return { title: `${word.toUpperCase()}  —  condition`, detail: [Spin2Hover.condText(lw)] };
      case 'pasmEffect':
        return { title: `${word.toUpperCase()}  —  effect`, detail: [Spin2Hover.EFFECTS[lw] || ''] };
      case 'pasmImmediate':
        return { title: word, detail: [word === '##' && !p1 ? 'augmented 32-bit immediate (adds an AUGx instruction)' : p1 ? 'immediate value: the 9-bit source field itself, 0…511 (without #, the source is the register at that address)' : 'immediate value (9-bit, 0…511)'] };
      case 'pasmDirective':
        return docOut(D.pasm[lw] || D.spin[lw], word.toUpperCase());
      case 'storage_fvar':
        return { title: word.toUpperCase(), detail: [lw === 'fvars' ? 'variable-length signed data (1–4 bytes)' : 'variable-length unsigned data (1–4 bytes)'],
          note: 'DAT data whose size fits the value: 1 to 4 bytes. Read it back with ' + (lw === 'fvars' ? 'RFVARS.' : 'RFVAR.') };
      case 'storage_byte': case 'storage_word': case 'storage_long': {
        const d = D.spin[lw];
        return { title: word.toUpperCase(), detail: [Spin2Hover.SIZE_TEXT[k.slice(8)]], note: d ? d[2] : '' };
      }
      case 'debugMethod': return Spin2Hover.debugDoc(lw);
      case 'register': case 'sysvar': case 'builtin': case 'flow': case 'opword': case 'storage':
      case 'debug': case 'preproc':
        return docOut(D.spin[lw], word.toUpperCase()) || { title: word.toUpperCase(), detail: [k === 'builtin' ? 'built-in method' : k] };
      default:
        if (k.startsWith('block_')) return docOut(D.spin[lw], word.toUpperCase());
        return null;
    }
  }
}
