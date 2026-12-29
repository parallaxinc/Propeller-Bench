// ──────────────────────────────────────────────────────────────────────────
//  (v228-pre4) A BREAKPOINT'S CONDITION - item (2) of the list after v227: "conditional breakpoints and hit counts".
//
//  A breakpoint may carry a rule (src/editor.js: bpRules; set in the chooser a right-click on the line's number opens):
//    when  - an expression over the names that can be hovered at that line (a local or parameter of the line's method,
//            a VAR, a DAT name, a register; in a PASM line the cog's own registers). The cog stops only if it is true.
//    every - a count N: of the passes that are for this cog and whose condition holds, every Nth stops (N, 2N, 3N ...).
//  This file is the expression: read (parse), checked as it is typed (check), and worked out at a stop (test) with the
//  values THE HOVER GIVES - the same reader as the Values boxes, so what stops the chip is what the person sees.
//
//  The expression, in either Spin's words:   k > 100        idx == 3 and flag        buf[2] <> $FF        (acc & $80) or total => 1000
//    numbers   123  1_000  $FF  %1010  %%3210  0x1F          names   k   buf[3]   buf[i]   OUTA   (an array's name alone is its element 0)
//    (v228-pre10) a Spin2 structure's member - pt.x, sg.b.x, pp.y through a pointer - is one name; a pointer's name is what it points at
//    lowest    OR ||        AND &&        NOT !!        == = <> != < > <= >= =< =>        | ^        &        << >>        + -        * / //        - ! ~   highest
//  Longs, compared signed, as Spin compares; true is any value but 0.
// ──────────────────────────────────────────────────────────────────────────
const BpCond = (() => {
  const cache = new Map();
  function tokens(text) {
    const out = [], s = String(text); let i = 0;
    const re = /\s+|(0[xX][0-9A-Fa-f_]+|\$[0-9A-Fa-f_]+|%%[0-3_]+|%[01_]+|\d[\d_]*)|([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)|(\|\||&&|!!|==|<>|!=|<=|>=|=<|=>|<<|>>|\/\/|[-+*\/&|^!~<>=()\[\]])/y;
    while (i < s.length) {
      re.lastIndex = i; const m = re.exec(s);
      if (!m) throw new Error(`"${s.slice(i, i + 12)}" is not part of a condition (a name, a number, == <> < > <= >=, and, or, not, + - * / & | ^ << >>, brackets)`);
      i = re.lastIndex;
      if (m[1] !== undefined) { const t = m[1].replace(/_/g, ''); out.push({ t: 'num', v: (/^0x/i.test(t) ? parseInt(t.slice(2), 16) : t[0] === '$' ? parseInt(t.slice(1), 16) : t.startsWith('%%') ? parseInt(t.slice(2), 4) : t[0] === '%' ? parseInt(t.slice(1), 2) : Number(t)) | 0 }); }
      else if (m[2] !== undefined) { const u = m[2].toUpperCase(); out.push(u === 'AND' || u === 'OR' || u === 'NOT' ? { t: 'op', v: u === 'AND' ? '&&' : u === 'OR' ? '||' : '!!' } : { t: 'id', v: m[2] }); }
      else if (m[3] !== undefined) out.push({ t: 'op', v: m[3] });
    }
    return out;
  }
  const BIN = [['||'], ['&&'], null /* NOT sits here */, ['==', '=', '<>', '!=', '<', '>', '<=', '>=', '=<', '=>'], ['|', '^'], ['&'], ['<<', '>>'], ['+', '-'], ['*', '/', '//']];
  // -> { ast, names: [name, ...] } ; throws an Error whose message a person can read
  function parse(text) {
    const key = String(text); if (cache.has(key)) return cache.get(key);
    const T = tokens(key); let p = 0; const names = [];
    if (!T.length) throw new Error('the condition is empty');
    const is = v => T[p] && T[p].t === 'op' && T[p].v === v;
    const primary = () => {
      const t = T[p++];
      if (!t) throw new Error('the condition ends where a name or a number should come');
      if (t.t === 'num') return { k: 'num', v: t.v };
      if (t.t === 'id') { if (!names.includes(t.v)) names.push(t.v); let ix = null; if (is('[')) { p++; ix = level(0); if (!is(']')) throw new Error('a ] is missing after ' + t.v + '['); p++; } return { k: 'name', n: t.v, ix }; }
      if (t.v === '(') { const e = level(0); if (!is(')')) throw new Error('a ) is missing'); p++; return e; }
      if (t.v === '-' || t.v === '!' || t.v === '~' || t.v === '+') return { k: 'un', op: t.v, a: primary() };
      if (t.v === '!!') return { k: 'un', op: '!!', a: level(3) };
      throw new Error(`"${t.v}" stands where a name or a number should come`);
    };
    const level = L => {
      if (L >= BIN.length) return primary();
      if (L === 2) { if (is('!!')) { p++; return { k: 'un', op: '!!', a: level(2) }; } return level(3); }
      let a = level(L + 1);
      while (T[p] && T[p].t === 'op' && BIN[L].includes(T[p].v)) { const op = T[p++].v; a = { k: 'bin', op, a, b: level(L + 1) }; }
      return a;
    };
    const ast = level(0);
    if (p < T.length) throw new Error(`"${T[p].v}" is not expected there`);
    const r = { ast, names }; if (cache.size > 200) cache.clear(); cache.set(key, r); return r;
  }
  // null if the text can be read as a condition, else what is wrong with it
  function check(text) { try { parse(text); return null; } catch (e) { return e.message; } }
  function bin(op, x, y) {
    switch (op) {
      case '||': return x || y ? -1 : 0; case '&&': return x && y ? -1 : 0;
      case '==': case '=': return x === y ? -1 : 0; case '<>': case '!=': return x !== y ? -1 : 0;
      case '<': return x < y ? -1 : 0; case '>': return x > y ? -1 : 0; case '<=': case '=<': return x <= y ? -1 : 0; case '>=': case '=>': return x >= y ? -1 : 0;
      case '|': return x | y; case '^': return x ^ y; case '&': return x & y; case '<<': return x << (y & 31); case '>>': return x >>> (y & 31) | 0;
      case '+': return (x + y) | 0; case '-': return (x - y) | 0; case '*': return Math.imul(x, y);
      case '/': if (!y) throw new Error('the condition divides by 0'); return (x / y) | 0;
      case '//': if (!y) throw new Error('the condition divides by 0'); return (x % y) | 0;
    }
    throw new Error('"' + op + '" is not known');
  }
  // get(name, index | null) -> a number (or a promise of one); it throws for a name it cannot read. -> the long the expression comes to
  async function value(text, get) {
    const { ast } = parse(text);
    const ev = async n => {
      if (n.k === 'num') return n.v;
      if (n.k === 'name') { const ix = n.ix ? await ev(n.ix) : null; const v = await get(n.n, ix); if (typeof v !== 'number' || Number.isNaN(v)) throw new Error(n.n + ' could not be read'); return v | 0; }
      if (n.k === 'un') { const a = await ev(n.a); return n.op === '-' ? (-a) | 0 : n.op === '+' ? a : n.op === '!!' ? (a ? 0 : -1) : ~a; }
      const a = await ev(n.a);
      if (n.op === '&&' && !a) return 0;                    // (a name on the far side of an AND that has already failed is not read)
      if (n.op === '||' && a) return -1;
      return bin(n.op, a, await ev(n.b));
    };
    return ev(ast);
  }
  async function test(text, get) { return (await value(text, get)) !== 0; }
  // the number in what a hover says of a name ({ title: "k = 42", ... }; an array's: "buf[0..7] = 0, 1, 2, …" / "buf[] = …")
  function valueOf(r, index, name) {
    name = name || 'the name';
    if (!r) throw new Error(`${name} is not a name that can be read at this line (a local or parameter of the line's method, a VAR, a DAT name, a register)`);
    const t = String(r.title || ''), eq = t.indexOf(' = ');
    if (eq < 0) throw new Error(`${name} has no value that can be read now`);
    let v = t.slice(eq + 3).replace(/\s+\(modified\)$/, '').trim();
    if (/\[(?:0\.\.\d+)?\]$/.test(t.slice(0, eq))) {
      const list = v.split(/,\s*/), i = index == null ? 0 : index | 0;
      if (i < 0 || i >= list.length || /^…|^\.\.\./.test(list[i])) throw new Error(`${name}[${i}] is beyond the elements that are read (the first ${list.filter(x => !/^…|^\.\.\./.test(x)).length})`);
      v = list[i];
    } else if (index != null && index !== 0 && !/\[\d+\] = /.test(t)) throw new Error(`${name} is not an array`);
    const w = v.split(/\s+/)[0].replace(/[_,]/g, '');
    if (/^-?\d+$/.test(w)) return Number(w) | 0;
    if (/^\$[0-9A-Fa-f]+$/.test(w)) return parseInt(w.slice(1), 16) | 0;
    if (/^%[01]+$/.test(w)) return parseInt(w.slice(1), 2) | 0;
    throw new Error(`${name} is "${v.slice(0, 24)}": not a number`);
  }
  // a rule as the lists carry it: { when: text | '', every: N >= 1 } -> null when it asks for nothing
  function rule(x) {
    if (!x) return null;
    const when = String(x.when == null ? '' : x.when).trim(), every = Math.max(1, Math.min(1e9, Math.floor(+x.every || 1)));
    return when || every > 1 ? { when, every } : null;
  }
  // "when k > 100, every 3rd pass" - for a tip, the status line, the AI
  function say(r) { r = rule(r); if (!r) return ''; const nth = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'); return [r.when ? 'when ' + r.when : '', r.every > 1 ? 'every ' + nth(r.every) + ' pass' : ''].filter(Boolean).join(', '); }
  // what a stop at a breakpoint with a rule adds to the status line (bp: { pass, every, when, err } - the chips' word)
  function stopText(bp) {
    if (!bp) return '';
    if (bp.err) return ` — ITS CONDITION "${bp.when}" COULD NOT BE WORKED OUT: ${bp.err}`;
    return ` (${[bp.when ? 'when ' + bp.when : '', 'pass ' + Number(bp.pass).toLocaleString('en-US') + (bp.every > 1 ? ', every ' + Number(bp.every).toLocaleString('en-US') : '')].filter(Boolean).join(' · ')})`;
  }
  return { parse, check, value, test, valueOf, rule, say, stopText };
})();
if (typeof module !== 'undefined') module.exports = BpCond;
