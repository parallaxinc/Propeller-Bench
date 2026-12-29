// ─────────────────────────────────────────────────────────────────────────────
//  Spin2 / PASM2 lexer
//
//  lexLine(text, state) → { tokens: [{s, e, k}], end: state, block, blockIndex, whole }
//    s/e   start/end character index,  k = token kind (a key in SPIN2_THEME.styles)
//    state carries everything that crosses line boundaries: the current block,
//    open { } / {{ }} comments, inline-PASM mode, and the current method.
//    whole = a comment kind if the entire line is comment (lets the line shrink)
//
//  scanSymbols(lines) collects user-defined names (constants, methods, objects,
//  VAR names, DAT labels, method locals) so references can be coloured by kind.
// ─────────────────────────────────────────────────────────────────────────────

class Spin2Lexer {
  // p1: Spin and PASM for the Propeller 1 (v218) - the same lexer with SPIN1_KEYWORDS and the P1's few differences:
  // a local label is :name (not .name), "..." does not continue a line, there is no STRUCT, DEBUG or inline assembly,
  // and an object's constant is written obj#NAME
  constructor(keywords, { p1 = false } = {}) {
    this.p1 = !!p1;
    this.kw = {};
    for (const g in keywords) this.kw[g] = new Set(keywords[g]);
    // words that can't be used as names. DEBUG display words (SIZE, TEXT, COLOR, PLOT, TERM …) only mean
    // something inside a DEBUG display command, so they stay free to use as variable and parameter names.
    this.reserved = new Set(Object.entries(keywords).filter(([g]) => g !== 'debugDirective' && g !== 'debugDisplay').flatMap(([, w]) => w));
    this.symbols = Spin2Lexer.emptySymbols();
  }

  // variable size from a type word (FILE/RES data in DAT count as byte/long)
  static SIZE = { byte: 'byte', bytefit: 'byte', file: 'byte', fvar: 'byte', fvars: 'byte', word: 'word', wordfit: 'word', long: 'long', res: 'long' };

  // special configuration symbols: _CLKFREQ, _XTLFREQ, CLKFREQ_, _AUTOCLK, DEBUG_BAUD, DOWNLOAD_BAUD …
  static isSpecialConst(lw) { return /^_|_$|^debug_|^download_baud$/.test(lw); }

  // BYTE/WORD/LONG (and BYTEFIT/WORDFIT) get a per-size style; RES, FILE, STRUCT … stay 'storage'
  static storageKind(lw) {
    if (lw === 'struct') return 'structKw';
    if (lw === 'fvar' || lw === 'fvars') return 'storage_fvar';          // variable-length data (1–4 bytes)
    return /^(byte|bytefit|word|wordfit|long)$/.test(lw) ? 'storage_' + Spin2Lexer.SIZE[lw] : 'storage';
  }

  // vars/dat: name → size;  locals: method → (name → size)
  static emptySymbols() {
    return { consts: new Set(), methods: new Set(), objs: new Set(), vars: new Map(), dat: new Map(), labels: new Set(), locals: new Map(), defs: new Map(), ptrs: new Set(), roles: new Map(), structs: new Set(), structVars: new Set(), sptrs: new Set() };
  }

  initialState() { return { block: 'con', bi: 0, mi: 0, cmt: 0, doc: false, pasm: false, method: '', cont: false, decl: '' }; }

  static sameState(a, b) {
    return a && b && a.block === b.block && a.bi === b.bi && a.cmt === b.cmt &&
           a.doc === b.doc && a.pasm === b.pasm && a.method === b.method && a.mi === b.mi &&
           !!a.cont === !!b.cont && (a.decl || '') === (b.decl || '');
  }

  lexLine(text, st) {
    const state = { ...st };
    const tokens = [];
    const n = text.length;
    const kw = this.kw;
    let i = 0;
    let lineBlock = state.block, lineBi = state.bi;
    // a line that follows "..." is a continuation of the statement above it
    const contLine = !!state.cont;
    state.cont = false;
    let methodDeclPending = false, inDecl = !!(contLine && state.decl);
    let debugSeen = false;
    let declType = null, declSticky = null, bracket = 0;   // variable declarations
    let declRole = (contLine && state.decl) || 'param', declPtr = false, declInfo = null, declStruct = null;
    let structLine = false, structName = null;   // CON: STRUCT name(member, …)
    state.decl = '';
    let firstWord = null;               // first identifier on the line (lower case)
    let firstWordIdx = -1;
    const startedInComment = state.cmt > 0 || state.doc;
    const push = (s, e, k) => { if (e > s) tokens.push({ s, e, k }); return tokens[tokens.length - 1]; };
    const prevSig = () => {             // previous non-comment token
      for (let t = tokens.length - 1; t >= 0; t--) {
        const k = tokens[t].k;
        if (k !== 'comment' && k !== 'docComment') return tokens[t];
      }
      return null;
    };

    // continue an open {{ doc }} or { nested } comment from the previous line
    if (state.doc) {
      const j = text.indexOf('}}', 0);
      if (j < 0) { push(0, n, 'docComment'); return this._finish(tokens, state, lineBlock, lineBi, n, text, true); }
      push(0, j + 2, 'docComment'); i = j + 2; state.doc = false;
    } else if (state.cmt > 0) {
      let j = 0;
      for (; j < n && state.cmt > 0; j++) {
        if (text[j] === '{') state.cmt++;
        else if (text[j] === '}') state.cmt--;
      }
      push(0, j, 'comment'); i = j;
      if (state.cmt > 0) return this._finish(tokens, state, lineBlock, lineBi, n, text, true);
    }

    while (i < n) {
      const c = text[i];
      if (c === ' ' || c === '\t') { i++; continue; }

      // ── comments ──
      if (c === "'") { push(i, n, text[i + 1] === "'" ? 'docComment' : 'comment'); break; }
      if (c === '{') {
        if (text[i + 1] === '{') {
          const j = text.indexOf('}}', i + 2);
          if (j < 0) { push(i, n, 'docComment'); state.doc = true; break; }
          push(i, j + 2, 'docComment'); i = j + 2; continue;
        }
        let depth = 1, j = i + 1;
        for (; j < n && depth > 0; j++) {
          if (text[j] === '{') depth++; else if (text[j] === '}') depth--;
        }
        push(i, j, 'comment');
        if (depth > 0) { state.cmt = depth; break; }
        i = j; continue;
      }

      // ── strings ──
      if (c === '"') {
        let j = text.indexOf('"', i + 1);
        j = j < 0 ? n : j + 1;
        push(i, j, 'string'); i = j; continue;
      }

      const inPasm = state.block === 'dat' || state.pasm;

      // ── numbers ──
      if (c === '$' && /[0-9a-fA-F]/.test(text[i + 1] || '')) {
        let j = i + 1; while (j < n && /[0-9a-fA-F_]/.test(text[j])) j++;
        push(i, j, 'number'); i = j; continue;
      }
      if (c === '%' && text[i + 1] === '%' && /[0-3]/.test(text[i + 2] || '')) {
        let j = i + 2; while (j < n && /[0-3_]/.test(text[j])) j++;
        push(i, j, 'number'); i = j; continue;
      }
      if (c === '%' && /[01]/.test(text[i + 1] || '')) {
        let j = i + 1; while (j < n && /[01_]/.test(text[j])) j++;
        push(i, j, 'number'); i = j; continue;
      }
      if (c >= '0' && c <= '9') {
        const m = /^[0-9][0-9_]*(\.[0-9_]+)?([eE][+-]?[0-9]+)?/.exec(text.slice(i));
        push(i, i + m[0].length, 'number'); i += m[0].length; continue;
      }

      // ── preprocessor (#define etc.) ──
      if (c === '#' && /[a-zA-Z]/.test(text[i + 1] || '') && text.slice(0, i).trim() === '') {
        const m = /^#[a-zA-Z]+/.exec(text.slice(i));
        if (kw.preproc.has(m[0].toLowerCase())) { push(i, n, 'preproc'); break; }
      }

      // ── identifiers ──
      const localLabel = inPasm && c === (this.p1 ? ':' : '.') && /[A-Za-z_]/.test(text[i + 1] || '');
      if (/[A-Za-z_]/.test(c) || localLabel) {
        let j = i + 1; while (j < n && /[A-Za-z0-9_]/.test(text[j])) j++;
        const word = text.slice(i, j);
        const lw = word.toLowerCase();
        const atCol0 = i === 0;
        if (firstWord === null) { firstWord = lw; firstWordIdx = tokens.length; }
        let k = null;

        if (localLabel) k = 'localLabel';
        else if (structLine) {                                                  // inside a STRUCT definition
          if (!structName) { k = 'structDecl'; structName = lw; }
          else if (kw.storage.has(lw)) k = Spin2Lexer.storageKind(lw);
          else if (/^\s+[A-Za-z_]/.test(text.slice(j))) k = 'structType';      // member of another STRUCT type
          else k = 'structMember';
        }
        else if (!this.p1 && state.block === 'con' && !state.pasm && lw === 'struct' && !inDecl) { k = 'structKw'; structLine = true; }
        else if (atCol0 && kw.block.has(lw)) {
          state.block = lw; state.bi++; state.pasm = false; state.method = '';
          lineBlock = lw; lineBi = state.bi;
          k = 'block_' + lw;
          if (lw === 'pub' || lw === 'pri') { methodDeclPending = true; inDecl = true; state.mi = (state.mi || 0) + 1; }
        }
        else if (methodDeclPending) { k = 'methodDecl'; state.method = lw; methodDeclPending = false; }
        else if ((lw === 'debug' && !this.p1) || kw.debug.has(lw)) { k = 'debug'; debugSeen = true; }
        else if (debugSeen && kw.debugMethod.has(lw)) k = 'debugMethod';
        else if ((inDecl || (state.block === 'var' && !state.pasm)) && bracket === 0 && (lw !== 'debug' || this.p1)) {
          // PUB/PRI parameters, results and locals, or a VAR line
          // types: locals/params are per name; on a VAR line the type carries forward
          if (kw.storage.has(lw)) {
            k = Spin2Lexer.storageKind(lw);
            declType = Spin2Lexer.SIZE[lw] || 'long';
            const pv = prevSig();
            declPtr = !!(pv && text.slice(pv.s, pv.e).endsWith('^'));
            if (!inDecl) declSticky = declType;
          } else if (this.reserved.has(lw)) k = this._spinWord(lw, state, false, prevSig(), text, j);
          else if (/^\s+[A-Za-z_]/.test(text.slice(j))) {                      // a structure type name
            k = 'structType'; declType = 'long'; declStruct = lw;
            const pv = prevSig();
            declPtr = !!(pv && text.slice(pv.s, pv.e).endsWith('^'));
          }
          else {
            const size = declType || declSticky || 'long';
            k = (inDecl ? 'localDecl_' : 'varDecl_') + size;
            const arr = /^\s*\[([^\]]*)\]/.exec(text.slice(j));
            declInfo = { role: inDecl ? declRole : 'var', size, ptr: declPtr, struct: declStruct, type: declType ? null : 'long', array: arr ? arr[1].trim() : null };
            declType = null; declPtr = false; declStruct = null;
          }
        }
        else if (inPasm) k = this._pasmWord(lw, state, tokens, !contLine && firstWordIdx === tokens.length && firstWord === lw);
        else {
          // a member after "structvar." (or after another member)
          const t1 = tokens[tokens.length - 1]; let t2 = tokens[tokens.length - 2];
          // (v228-pre10) ... or after an INDEX on one of those: pts[1].y, mx.list[2].x - the name before the brackets decides
          if (t1 && text.slice(t1.s, t1.e) === '.' && t1.e === i && t2 && text.slice(t2.s, t2.e) === ']') { let d = 0, q = tokens.length - 2; for (; q >= 0; q--) { const x = text.slice(tokens[q].s, tokens[q].e); if (x === ']') d++; else if (x === '[' && --d === 0) break; } t2 = q > 0 ? tokens[q - 1] : null; }
          if (t1 && text.slice(t1.s, t1.e) === '.' && t1.e === i && t2 && (t2.struct || t2.k === 'structMember')) k = 'structMember';
          else if (this.p1 && t1 && t1.e === i && text.slice(t1.s, t1.e) === '#' && t2 && t2.k === 'objRef' && t2.e === t1.s) k = 'constRef';   // obj#NAME: a child object's constant
          else k = this._spinWord(lw, state, inDecl, prevSig(), text, j);
        }

        // inline PASM: ORG … END inside a method
        if (!this.p1 && (state.block === 'pub' || state.block === 'pri') && firstWordIdx === tokens.length && !contLine) {
          if (!state.pasm && (lw === 'org' || lw === 'orgh')) { state.pasm = true; k = 'pasmDirective'; }
          else if (state.pasm && lw === 'end') { state.pasm = false; k = 'pasmDirective'; }
        }
        // DAT data: "name  BYTE/WORD/LONG/RES/FILE …" turns the label into a DAT variable
        if (state.block === 'dat' && k.startsWith('storage') && tokens.length) {
          const t0 = tokens[tokens.length - 1];
          if ((t0.k === 'label' || t0.k === 'localLabel') && tokens.length === 1) {
            t0.k = 'datDecl_' + (Spin2Lexer.SIZE[lw] || 'long');
            t0.info = { role: 'dat', size: Spin2Lexer.SIZE[lw] || 'long', directive: lw.toUpperCase() };
          }
        }
        const tok = push(i, j, k || 'text');
        if (declInfo) {
          tok.info = declInfo; if (declInfo.ptr) tok.ptr = true;
          if (declInfo.struct) { tok.struct = true; if (declInfo.ptr) tok.sptr = true; }
          if (tok.k.startsWith('localDecl_')) tok.role = declInfo.role;          // param / result / local
          declInfo = null;
        }
        else if (/^(local|var)Ref_/.test(tok.k)) {
          const key = tok.k.startsWith('local') ? `local:${state.method}:${lw}` : 'var:' + lw;
          if (this.symbols.ptrs.has(key)) tok.ptr = true;                         // a use of a pointer variable
          if (this.symbols.structVars.has(key)) { tok.struct = true; if (this.symbols.sptrs.has(key)) tok.sptr = true; }
          if (tok.k.startsWith('local')) tok.role = this.symbols.roles.get(key);  // param / result / local
        }
        i = j; continue;
      }

      // ── line continuation: "..." joins the next line; the rest of this line is a comment ──
      if (!this.p1 && c === '.' && text.startsWith('...', i) && text[i + 3] !== '.') {
        push(i, i + 3, 'continuation');
        const rest = text.slice(i + 3);
        const lead = rest.length - rest.trimStart().length;
        if (rest.trim()) push(i + 3 + lead, n, 'comment');
        state.cont = true;
        if (inDecl) state.decl = declRole;
        break;
      }

      // ── punctuation / operators ──
      if ('()[],'.includes(c)) {
        if (c === '[') bracket++;
        else if (c === ']') bracket = Math.max(0, bracket - 1);
        else if (c === ',' && bracket === 0) { declType = null; if (inDecl) { declStruct = null; declPtr = false; } }      /* (v226; Chip: "Each local needs its own type." - a structure type whose name could not be a local's - seg loc, LOC being an instruction - was carried over the comma to the next local) */
        push(i, i + 1, 'punct'); i++; continue;
      }
      if (inPasm && c === '#') {
        const j = text[i + 1] === '#' ? i + 2 : i + 1;
        push(i, j, 'pasmImmediate'); i = j; continue;
      }
      let j = i + 1;
      while (j < n && '+-*/<>=!&|^~@?:.\\#`'.includes(text[j]) &&
             !(text[j] === (this.p1 ? ':' : '.') && /[A-Za-z_]/.test(text[j + 1] || '') && inPasm)) j++;
      if (j === i + 1 && !'+-*/<>=!&|^~@?:.\\%#`$'.includes(c)) { push(i, j, 'text'); i = j; continue; }
      if (inDecl && bracket === 0) {
        const op = text.slice(i, j);
        if (op.includes(':')) declRole = 'result';
        if (op.includes('|')) declRole = 'local';
      }
      push(i, j, 'operator'); i = j;
    }
    return this._finish(tokens, state, lineBlock, lineBi, n, text, startedInComment);
  }

  _finish(tokens, state, block, bi, n, text, startedInComment) {
    // whole-line comment? (also empty lines inside a block comment)
    let whole = null;
    if (tokens.length && tokens.every(t => t.k === tokens[0].k) &&
        (tokens[0].k === 'comment' || tokens[0].k === 'docComment')) whole = tokens[0].k;
    else if (!tokens.length && startedInComment && (state.cmt > 0 || state.doc)) whole = state.doc ? 'docComment' : 'comment';
    for (const t of tokens) if (t.k === 'comment' || t.k === 'docComment') t.sec = block;   // (v217) a comment knows its section: Styles can colour comments section by section
    return { tokens, end: state, block, blockIndex: bi, methodIndex: state.mi || 0, whole };
  }

  _spinWord(lw, state, inDecl, prev, text, after) {
    const kw = this.kw, sym = this.symbols;
    const prevK = prev ? prev.k : null;
    const prevText = prev ? text.slice(prev.s, prev.e) : '';
    const nextCh = (text.slice(after).match(/^\s*(\S)/) || [])[1] || '';

    if (inDecl) return kw.storage.has(lw) ? Spin2Lexer.storageKind(lw) : 'text';
    // member after "obj." → method call
    if (prevText === '.' && prev) return 'methodCall';

    if (kw.flow.has(lw)) return 'flow';
    if (kw.storage.has(lw)) return Spin2Lexer.storageKind(lw);
    if (kw.builtin.has(lw)) return 'builtin';
    if (kw.opword.has(lw)) return 'opword';
    if (kw.register.has(lw)) return 'register';
    if (kw.sysvar.has(lw)) return 'sysvar';
    if (kw.constant.has(lw)) return Spin2Lexer.isSpecialConst(lw) ? 'specialConst' : 'constant';
    if (kw.hwconst.has(lw) || kw.pasmModcz.has(lw)) return 'hwconst';
    if (kw.pasmDirective.has(lw)) return 'pasmDirective';

    const stmtStart = !prev || prevK.startsWith('block_') || prevText === ',' || (prevK === 'operator' && prevText.startsWith('#') && state.block === 'con');
    if (state.block === 'con' && stmtStart && nextCh !== '(' && nextCh !== '.') return 'constDecl';
    if (state.block === 'obj' && (stmtStart || prevK === null)) return 'objDecl';

    const loc = state.method && sym.locals.get(state.method);
    if (loc && loc.has(lw)) return 'localRef_' + loc.get(lw);
    if (sym.objs.has(lw)) return 'objRef';
    if (sym.consts.has(lw)) return 'constRef';
    if (sym.structs.has(lw)) return 'structType';
    if (sym.methods.has(lw)) return 'methodCall';
    if (sym.vars.has(lw)) return 'varRef_' + sym.vars.get(lw);
    if (sym.dat.has(lw)) return 'datRef_' + sym.dat.get(lw);
    if (sym.labels.has(lw)) return 'labelRef';
    if (nextCh === '(') return 'methodCall';
    return 'text';
  }

  _pasmWord(lw, state, tokens, isFirst) {
    const kw = this.kw, sym = this.symbols;
    const loc = state.pasm && state.method && sym.locals.get(state.method);
    const isLocal = loc && loc.has(lw);
    if (kw.pasmCond.has(lw)) return 'pasmCond';
    if (kw.pasmEffect.has(lw)) return 'pasmEffect';
    if (kw.pasmInstr.has(lw)) return 'pasmInstr';      // every mnemonic gets the same style
    if (kw.pasmDirective.has(lw)) return 'pasmDirective';
    if (kw.storage.has(lw)) return Spin2Lexer.storageKind(lw);
    if (isLocal) return 'localRef_' + loc.get(lw);
    if (isFirst) return 'label';                     // first word, not reserved → a label
    if (kw.register.has(lw)) return 'register';
    if (kw.sysvar.has(lw)) return 'sysvar';
    if (kw.constant.has(lw)) return Spin2Lexer.isSpecialConst(lw) ? 'specialConst' : 'constant';
    if (kw.hwconst.has(lw) || kw.pasmModcz.has(lw)) return 'hwconst';
    if (kw.opword.has(lw)) return 'opword';
    if (kw.builtin.has(lw)) return 'builtin';
    if (sym.dat.has(lw)) return 'datRef_' + sym.dat.get(lw);
    if (sym.labels.has(lw)) return 'labelRef';
    if (sym.consts.has(lw)) return 'constRef';
    if (sym.vars.has(lw)) return 'varRef_' + sym.vars.get(lw);
    return 'text';
  }

  // Collect user-defined names from the whole document.
  scanSymbols(lines) {
    const saved = this.symbols;
    this.symbols = Spin2Lexer.emptySymbols();
    const sym = Spin2Lexer.emptySymbols();
    let st = this.initialState();
    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      const r = this.lexLine(line, st);
      for (let ti = 0; ti < r.tokens.length; ti++) {
        const t = r.tokens[ti];
        const name = line.slice(t.s, t.e).toLowerCase();
        const v = /^(var|dat|local)Decl_(byte|word|long)$/.exec(t.k);
        const key = v ? (v[1] === 'local' ? `local:${r.end.method}:${name}` : `${v[1]}:${name}`)
          : t.k === 'constDecl' ? 'con:' + name : t.k === 'methodDecl' ? 'method:' + name
          : t.k === 'objDecl' ? 'obj:' + name : t.k === 'label' ? 'label:' + name : null;
        if (key && t.info && t.info.ptr) sym.ptrs.add(key);
        if (key && t.info && t.info.struct) { sym.structVars.add(key); if (t.info.ptr) sym.sptrs.add(key); }
        if (t.k === 'structDecl') sym.structs.add(name);
        if (key && !sym.defs.has(key)) {
          const d = { line: li, ...(t.info || {}) };
          if (t.k === 'methodDecl') d.block = r.block;
          if (t.k === 'objDecl') { const f = r.tokens.slice(ti).find(x => x.k === 'string'); d.file = f ? line.slice(f.s, f.e) : ''; }
          sym.defs.set(key, d);
        }
        if (v) {
          if (v[1] === 'var') sym.vars.set(name, v[2]);
          else if (v[1] === 'dat') sym.dat.set(name, v[2]);
          else {
            const m = r.end.method;
            if (!sym.locals.has(m)) sym.locals.set(m, new Map());
            sym.locals.get(m).set(name, v[2]);
            if (t.info && t.info.role) sym.roles.set(`local:${m}:${name}`, t.info.role);
          }
          continue;
        }
        switch (t.k) {
          case 'constDecl':  sym.consts.add(name); break;
          case 'methodDecl': sym.methods.add(name); break;
          case 'objDecl':    sym.objs.add(name); break;
          case 'label':      sym.labels.add(name); break;
        }
      }
      st = r.end;
    }
    this.symbols = saved;
    return sym;
  }

  static symbolsKey(sym) {
    const parts = [];
    for (const k of ['consts', 'methods', 'objs', 'labels']) parts.push([...sym[k]].sort().join(','));
    for (const k of ['vars', 'dat']) parts.push([...sym[k]].map(e => e.join('=')).sort().join(','));
    for (const k of ['ptrs', 'structs', 'structVars', 'sptrs']) parts.push([...sym[k]].sort().join(','));
    parts.push([...sym.roles].map(e => e.join('=')).sort().join(','));
    for (const [m, s] of [...sym.locals].sort()) parts.push(m + ':' + [...s].map(e => e.join('=')).sort().join(','));
    return parts.join('|');
  }
}
