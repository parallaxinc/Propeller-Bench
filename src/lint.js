// ─────────────────────────────────────────────────────────────────────────────
//  A lint for Spin2 / Spin source (v214): the two things the compiler does not say, or says darkly.
//
//  1. A RESERVED WORD USED AS A NAME (P2; the P1 too from v218, by its own word list). PNut-TS answers 'Expected a constant, unary operator, or "("' or the like
//     at the line where the name is USED, and never names it: `step long 0` in DAT, a local called `loc`, a
//     constant called `end`. reservedNames(text) finds the names a program declares - constants, variables, methods,
//     their parameters, results and locals, objects, DAT labels - that are words of the language.
//  2. COLUMNS OUT OF LINE. Assembly and DAT lines are set in columns (label, instruction, operands, comment); a
//     renamed symbol or a hurried edit leaves one line a few columns out of step with the lines above and below it
//     (Chip, 24 Nov 2026: "when a symbol is renamed, check the columns on the line to keep things aligned").
//     misaligned(text) reports a DAT line whose instruction, operand or comment column differs from a column its
//     two neighbours share.
//
//  window.spin2lint(text, chip) -> [{ line, kind: 'reserved' | 'columns', text }]. No DOM; also loads in node.
// ─────────────────────────────────────────────────────────────────────────────
(function (root) {
  const K = typeof SPIN2_KEYWORDS !== 'undefined' ? SPIN2_KEYWORDS : (typeof require === 'function' ? (() => { try { return require('./keywords.js'); } catch (e) { return null; } })() : null);
  // (v218) the P1's words, for a .spin program: the same question asked of OpenSpin's language
  const K1 = typeof SPIN1_KEYWORDS !== 'undefined' ? SPIN1_KEYWORDS : (typeof require === 'function' ? (() => { try { return require('./keywords-p1.js'); } catch (e) { return null; } })() : null);
  const GROUPS = [['block', 'a block name'], ['flow', 'a Spin2 flow word'], ['builtin', 'a built-in method'], ['opword', 'an operator'], ['register', 'a register'], ['sysvar', 'a system variable'],
    ['constant', 'a built-in constant'], ['hwconst', 'a built-in constant'], ['storage', 'a storage word'], ['pasmDirective', 'an assembler directive'], ['pasmInstr', 'an assembly instruction'],
    ['pasmCond', 'an assembly condition'], ['pasmEffect', 'an assembly flag effect'], ['debug', 'a DEBUG word']];
  const RESV = {};
  const reserved = chip => { const c = chip === 'p1' ? 'p1' : 'p2'; if (RESV[c]) return RESV[c]; const RES = RESV[c] = new Map(), T = c === 'p1' ? K1 : K;
    if (T) for (const [g, what] of GROUPS) for (const w of T[g] || []) if (w && /^[a-z_]\w*$/i.test(w) && !RES.has(w.toLowerCase())) RES.set(w.toLowerCase(), c === 'p1' ? what.replace('Spin2', 'Spin') : what); return RES; };
  // a line without its comments and strings (same length, so columns hold)
  const strip = (l, st) => { let o = '', i = 0;
    while (i < l.length) { const c = l[i];
      if (st.brace) { if (c === '}') st.brace--; else if (c === '{') st.brace++; o += ' '; i++; continue; }
      if (c === '{') { st.brace = 1; o += ' '; i++; continue; }
      if (c === "'") { o += ' '.repeat(l.length - i); break; }
      if (c === '"') { const j = l.indexOf('"', i + 1), e = j < 0 ? l.length : j + 1; o += ' '.repeat(e - i); i = e; continue; }
      o += c; i++; }
    return o; };
  const BLOCK = /^(con|var|obj|pub|pri|dat)\b/i, ID = /[A-Za-z_]\w*/g, TYPES = /^(byte|word|long|alignw|alignl)$/i;
  function declared(text, chip) {
    const out = [], st = { brace: 0 }, R = reserved(chip); let blk = 'con';
    const add = (name, line, what) => { if (name) out.push({ name, line, what }); };
    String(text).split(/\r?\n/).forEach((raw, n) => {
      let l = strip(raw, st); const line = n + 1, m = BLOCK.exec(l);
      if (m) { blk = m[1].toLowerCase(); l = ' '.repeat(m[1].length) + l.slice(m[1].length); }
      if (!l.trim()) return;
      if (blk === 'con') { for (const part of l.split(',')) { const q = /^\s*#?\s*([A-Za-z_]\w*)\s*(=|\[|$)/.exec(part); if (q && !/^\s*#/.test(part) && R.get(q[1].toLowerCase()) !== 'a built-in constant') add(q[1], line, 'a constant'); } }   // (_clkfreq, DEBUG_PIN_TX ...: built-in constants a program sets)
      else if (blk === 'var') { for (const part of l.split(',')) { const q = /^\s*(?:(?:byte|word|long)\s+)?([A-Za-z_]\w*)\s*(\[|$)/i.exec(part); if (q && !TYPES.test(q[1])) add(q[1], line, 'a variable'); } }
      else if (blk === 'obj') { const q = /^\s*([A-Za-z_]\w*)\s*(\[[^\]]*\])?\s*:/.exec(l); if (q) add(q[1], line, 'an object'); }
      else if ((blk === 'pub' || blk === 'pri') && m) {
        const q = /^\s*([A-Za-z_]\w*)\s*(\(([^)]*)\))?\s*(?::([^|]*))?(?:\|(.*))?$/.exec(l); if (!q) return;
        add(q[1], line, 'a method');
        const names = (s, what) => { for (const part of String(s || '').split(',')) { const t = part.replace(/\[[^\]]*\]/g, ' ').replace(/=.*$/, '').trim().split(/\s+/).filter(Boolean); const nm = t[t.length - 1]; if (nm && /^[A-Za-z_]\w*$/.test(nm) && !(t.length === 1 && TYPES.test(nm))) add(nm, line, what); } };
        names(q[3], 'a parameter'); names(q[4], 'a result'); names(q[5], 'a local variable');
      } else if (blk === 'dat') {
        const t = l.match(ID) || []; if (!t.length || /^\s/.test(l[0])) return;      // (a label starts in column 0)
        const first = t[0], second = t[1], k = second && R.get(second.toLowerCase());
        if (first.startsWith('.')) return;
        // `name  long 0`, `name  mov x, y`, `name  res 1`, or a name alone on its line: a label
        if (!R.has(first.toLowerCase())) return;                                     // (not a word of the language: nothing to say)
        if (t.length === 1 || (k && /storage|instruction|directive|condition/.test(k)) || /^(res|file)$/i.test(second || '')) add(first, line, 'a DAT label');
      }
    });
    return out;
  }
  function reservedNames(text, chip) {
    const R = reserved(chip), seen = new Set(), out = [];
    for (const d of declared(text, chip)) { const k = d.name.toLowerCase(), what = R.get(k); if (!what || seen.has(k)) continue; seen.add(k);
      if (d.what === 'a DAT label' && /instruction|directive|condition|storage/.test(what) && false) continue;
      out.push({ line: d.line, kind: 'reserved', text: `"${d.name}" is declared as ${d.what} on line ${d.line}, but ${d.name.toUpperCase()} is a reserved word in ${chip === 'p1' ? 'Spin' : 'Spin2'} (${what}) and cannot be a name: the compiler's error at the lines that use it does not say so. Rename it.` }); }
    return out;
  }
  // DAT lines: [label] instruction operands 'comment. The columns of the instruction, of the operands and of the comment
  function misaligned(text) {
    const st = { brace: 0 }, rows = []; let blk = 'con', inl = false;
    String(text).split(/\r?\n/).forEach((raw, n) => {
      const l = strip(raw, st), m = BLOCK.exec(l); if (m) { blk = m[1].toLowerCase(); inl = false; }
      const code = blk === 'dat' || inl;
      if (/^\s*org\b/i.test(l) && blk !== 'dat') inl = true;                          // (inline assembly in a method: ORG .. END)
      if (/^\s*end\b/i.test(l) && inl) { inl = false; return; }
      if (raw.includes('\t') || !l.trim()) { rows.push(null); return; }
      const e0 = l.trimEnd().length, q0 = raw.indexOf("'", e0), cm = q0 >= 0 && !raw.slice(e0, q0).trim() ? q0 : -1;   // (the line's trailing ' comment)
      const ccol = cm >= 0 && l.slice(0, cm).trim() ? cm : -1, len = l.trimEnd().length;
      if (!code) { rows.push({ line: n + 1, ins: -1, op: -1, cm: ccol, len }); return; }
      const body = m ? ' '.repeat(m[1].length) + l.slice(m[1].length) : l, t = [...body.matchAll(/\S+/g)];
      if (!t.length) { rows.push(null); return; }
      const lab = !/^\s/.test(body[0]) && !inl && !(m && true) ? 1 : 0, hasLab = !/^\s/.test(body[0]) && !m && !inl;
      const k = hasLab ? 1 : 0, ins = t[k], op = t[k + 1];
      rows.push({ line: n + 1, ins: ins ? ins.index : -1, op: op ? op.index : -1, cm: ccol, len });
    });
    const out = [], said = new Set();
    // the nearest lines that have this column: up to two above and two below, within 4 lines (a comment: 8 - comments are sparser)
    const near = (i, key) => { const N = []; for (const d of [-1, 1]) { let got = 0; for (let j = i + d; j >= 0 && j < rows.length && Math.abs(j - i) <= (key === 'cm' ? 8 : 4) && got < 2; j += d) { if (rows[j] && rows[j][key] >= 0) { N.push(rows[j]); got++; } } } return N; };
    rows.forEach((r, i) => { if (!r) return;
      for (const [key, what] of [['ins', 'instruction'], ['op', 'operand'], ['cm', 'comment']]) {
        const v = r[key]; if (v < 0) continue; const N = near(i, key);
        if (N.length < 2 || N.some(x => x[key] !== N[0][key]) || N[0][key] === v) continue;
        const want = N[0][key], a = N[0]; if (Math.abs(want - v) > 6) continue;
        if (key === 'cm' && r.len + 1 > want) continue;                              // (the code runs past the comment column: it cannot sit there)
        if (key === 'op' && r.ins !== a.ins) continue;                               // (its instruction column is already reported)
        if (said.has(r.line)) continue; said.add(r.line);
        out.push({ line: r.line, kind: 'columns', text: `line ${r.line}: the ${what} starts in column ${v + 1}, but the lines above and below have theirs in column ${want + 1}: re-pad this line so the columns stay aligned.` });
      } });
    return out;
  }
  function lint(text, chip) { return [...reservedNames(text, chip), ...misaligned(text)].sort((a, b) => a.line - b.line); }
  root.spin2lint = lint; root.spin2lint.reserved = reservedNames; root.spin2lint.columns = misaligned;
  if (typeof module !== 'undefined' && module.exports) module.exports = { lint, reservedNames, misaligned };
})(typeof window !== 'undefined' ? window : globalThis);
