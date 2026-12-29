// SOLVE (v259-pre4): an expression worked through one operation at a time, on the running chip.
//  rogloh, 21 Dec 2026: "If you have a really long expression with nested parentheses you might be able to have the
//  intermediate results printed on screen for each nesting level". Chip: "a special step button that steps through solver
//  steps (I think that would be cleaner, rather than making it modal). Then, we could progressively show what each solver
//  step resolves, converting to constants along the way, keeping track of what each region resolves to at each step."
//
//  Both compilers say which bytes work out which piece of an expression's text (lineMap.exprs / map.exprs, nine numbers a
//  piece: hub address or offset, bytes, file, first line, first column, last line, last column, the operator's column,
//  what it is: 0 a constant, 1 a term, 2 a unary operation, 3 a binary one, 4 parentheses, 5 a ternary). EVERY PIECE
//  LEAVES ONE VALUE ON THE INTERPRETER'S STACK: when the bytecode after its last is fetched, in the same method's frame,
//  the value on top is the piece's. That is all there is to it - nothing is worked out here, the chip's own numbers are read.
//
//  A press runs the REAL chip to just before the next operation (its operands read, its bytecode not yet run) - no copy, so
//  a side effect happens once and the other cogs keep time. A method called is one operation, run whole.
//  STEP & SOLVE (v259-pre10; Chip, 21 Dec 2026: "Could solve also show the method calls like Step does?", then "Maybe we should have a button 'Step
//  & Solve', which does both ... Some people may want to just see what values the solver is seeing") GOES INTO the method (goal.into): its lines
//  are worked in turn, and after its last the caller's line is there again, half worked, with the result in the call's place.
//  This file is in both simulators' threads (src/p2sim-worker.js, src/p1sim-worker.js); the page's part is src/solveview.js.
(function (root) {
  // exprs, base: the pieces, and what to add to their addresses; byteAt(a): the hub's byte; stmtOf(a) -> { key, s, e }: the
  // statement's line the address is in and the bytes it takes (s: where it starts), or null
  function Solver(exprs, base, byteAt, stmtOf) {
    const N = (exprs || []).length / 9 | 0, nodes = [];
    for (let i = 0; i < N; i++) { const x = exprs.slice(i * 9, i * 9 + 9), a = x[0] + base, fx = x[8] === 6; if (fx) x[8] = 1;      // (6: a term that changes its variable, y++ - marked by the page, which has the text: SolveView.mark)
      nodes.push({ i, a, e: a + x[1], file: x[2], l0: x[3], c0: x[4], l1: x[5], c1: x[6], op: x[7], k: x[8], fx, kids: [], up: null }); }
    // outer ones first: by where they start, the longer first, and of two over the same bytes the one noted later
    const order = nodes.slice().sort((p, q) => p.a - q.a || q.e - p.e || q.i - p.i), roots = [], st = [];
    let last = null;
    for (const n of order) {
      if (last && last.a === n.a && last.e === n.e && last.l0 === n.l0 && last.c0 === n.c0 && last.c1 === n.c1) continue;      // (an object used by two others: its code is there once)
      last = n;
      while (st.length && !(n.a >= st[st.length - 1].a && n.e <= st[st.length - 1].e)) st.pop();
      const up = st[st.length - 1];
      // parentheses (or a leading +) are their inside with a wider text: `o` is that text, the value takes its place
      if (up && up.k === 4 && up.a === n.a && up.e === n.e) { const w = up.o || up; n.o = w; n.up = up.up; const L = up.up ? up.up.kids : roots; L[L.indexOf(up)] = n; st[st.length - 1] = n; continue; }
      n.up = up || null; (up ? up.kids : roots).push(n); st.push(n);
    }
    // the operations: what comes after a piece's last inner piece is the piece's own doing; a method called with nothing
    // (bytecodes $00..$03, both chips: the frame's anchor) is an operation too
    const ops = new Map(), ends = new Map(), live = [];
    (function walk(L) { for (const n of L) { walk(n.kids); live.push(n);
      if (n.kids.length) { const at = n.kids.reduce((m, k) => Math.max(m, k.e), n.a); if (at < n.e) n.at = at; } else if (n.fx || (n.k === 1 && byteAt(n.a) <= 3)) n.at = n.a;
      if (n.at !== undefined && !ops.has(n.at)) ops.set(n.at, n);
      const l = ends.get(n.e); if (l) l.push(n); else ends.set(n.e, [n]); } })(roots);
    roots.sort((p, q) => p.a - q.a);
    const opAts = [...ops.keys()].sort((p, q) => p - q);
    const from = (L, f, v) => { let lo = 0, hi = L.length; while (lo < hi) { const m = (lo + hi) >> 1; if (f(L[m]) < v) lo = m + 1; else hi = m; } return lo; };
    const opFrom = (a, e) => { const i = from(opAts, x => x, a); return i < opAts.length && opAts[i] < e ? opAts[i] : -1; };
    const rootsIn = (s, e) => { const out = []; for (let i = from(roots, r => r.a, s); i < roots.length && roots[i].a < e; i++) out.push(roots[i]); return out; };
    const opful = n => n.at !== undefined || n.kids.some(opful);
    const rootOf = n => { while (n.up) n = n.up; return n; };
    // the expression that is all worked out at the bytecode a, with no more to come on its line (a REPEAT's TO and STEP, worked out
    // after its last statement, are bytes of that statement's to the map: another line's)
    const doneAt = (a, t) => { const nx = opFrom(a, t.e); return (ends.get(a) || []).find(r => !r.up && opful(r) && r.a >= t.s && (nx < 0 || rootOf(ops.get(nx)).l0 !== r.l0)); };
    let frames = new Map(), cog = -1;                    // (a method's frame - its DBASE - -> { vals: Map(piece -> value), at })
    this.count = live.length;
    this.reset = () => { frames = new Map(); cog = -1; };
    // a step of cog c begins in the frame db: its values are kept from here on
    this.enter = (c, db, a) => { if (c !== cog) { frames = new Map(); cog = c; } if (!frames.has(db)) frames.set(db, { vals: new Map(), at: a }); };
    // (the real P1: the frames at db and above it are no longer known - the cog has run on in them unwatched)
    this.drop = db => { for (const d of [...frames.keys()]) if (d >= db) frames.delete(d); };
    // the bytecodes of [s, e] at which something is to be seen: the operations, and what comes after each piece
    this.places = (s, e) => { const out = new Set(); for (const a of ops.keys()) if (a >= s && a < e) out.add(a); for (const a of ends.keys()) if (a > s && a <= e) out.add(a); return out; };
    // are values kept for the frame db of cog c? (a caller's line, half worked)
    this.has = (c, db) => c === cog && frames.has(db) && frames.get(db).vals.size > 0;
    // cog c fetches the bytecode at a, in the frame db, top being what is on top of its stack
    this.fetch = (c, db, a, top) => {
      if (c !== cog || !frames.size) return;
      if (frames.size > 1) for (const d of frames.keys()) if (d > db) frames.delete(d);      // (those methods have returned)
      const f = frames.get(db); if (!f) return;
      if (f.vals.size) for (const n of f.vals.keys()) if (n.a >= a) f.vals.delete(n);         // (round again: these are worked out anew)
      const l = ends.get(a), s = l && stmtOf(a - 1), was = l && stmtOf(f.at);
      if (l && s && was && s.key === was.key) for (const n of l) f.vals.set(n, top | 0);
      else if (f.vals.size) { const t = stmtOf(a); if (t && t.s === a) f.vals.clear(); }
      f.at = a;
    };
    // Solve: does the cog stop at this bytecode? goal: { db, key, over } - over: it has gone into the next line already
    this.stop = (goal, db, a) => {
      if (db > goal.db) { if (!goal.into) return false; const t = stmtOf(a); return !!t && t.s === a; }      // (inside a method called: on until it returns - or, Step & Solve, its first statement)
      if (db < goal.db) goal.db = db;                    // (the method has returned: on with its caller)
      if (ops.has(a)) return true;
      const t = stmtOf(a); if (!t) return false;
      if (doneAt(a, t)) return true;      // (all worked out: the line as it is about to be done)
      if (t.s === a && t.key !== goal.key) { goal.key = t.key; if (!goal.over && opFrom(a, t.e) >= 0) { goal.over = true; return false; } return true; }
      return false;
    };
    // what the page shows of the line the cog stands in, at the bytecode a: its pieces with the values they have, and the
    // operation about to run (next: -1 = none left). null: nothing of it is worked out yet, or it has no operations
    this.view = (c, db, a, solved) => {
      const t = stmtOf(a), f = c === cog ? frames.get(db) : null; if (!t || !f) return null;
      const dn = doneAt(a, t); let L = rootsIn(t.s, t.e); if (dn) L = L.filter(r => r.l0 === dn.l0); if (!L.some(opful)) return null;
      const vals = f.vals; if (!vals.size && !(solved && ops.has(a))) return null;
      if (t.s === a && !solved) return null;
      const out = [], put = (n, up) => { const o = n.o || n, i = out.length;
        out.push({ up, l0: o.l0, c0: o.c0, l1: o.l1, c1: o.c1, in: n.o ? [n.l0, n.c0, n.l1, n.c1] : null, op: n.op, k: n.k, v: vals.has(n) ? vals.get(n) : null, oper: n.at !== undefined, call: n.k === 1 && !n.fx && byteAt(n.a) <= 3, next: false }); n.ix = i;
        for (const k of n.kids) put(k, i); };
      for (const r of L) put(r, -1);
      let nx = dn ? -1 : opFrom(a, t.e), next = -1; if (nx >= 0) { const n = ops.get(nx); if (n.ix !== undefined && out[n.ix]) { next = n.ix; out[next].next = true; } }
      return { nodes: out, next, at: nx === a, line: out[next >= 0 ? next : 0].l0 };
    };
  }
  // (v259-pre14; Chip, of dev[1].twice through a pointer: "Yes, we should have this") WHICH OBJECT EACH CALL IS IN, for the call path (src/callpath.js).
  // An object is its code and its variables, pb and vb; an object's own objects are listed at the head of its code, in the order of the OBJ block, an
  // entry for each of an array: kids(pb) -> [[code, variables], ...] as places from pb and vb. calls: innermost first, each { pb, vb, file }.
  // Each gets  as: the nearest caller that is in the very same object;  or  inst: { file: the caller's object it belongs to, path: its entry there - or, further
  // down, the entries on the way to it -, n: how many
  // entries before it have the same code } - looked for in its callers' objects, then (a method pointer) in theirs, down.
  root.ObjWho = (calls, kids) => {
    const memo = new Map(), of = pb => { let k = memo.get(pb); if (!k) { try { k = kids(pb) || []; } catch (e) { k = []; } memo.set(pb, k); } return k; };
    calls.forEach((c, i) => { if (!c.pb) return; for (let j = i + 1; j < calls.length; j++) if (calls[j].pb === c.pb && calls[j].vb === c.vb) { c.as = j; return; }
      let lay = [], seen = new Set(); for (let j = i + 1; j < calls.length; j++) if (calls[j].pb && !seen.has(calls[j].vb)) { seen.add(calls[j].vb); lay.push({ pb: calls[j].pb, vb: calls[j].vb, file: calls[j].file, path: [] }); }
      for (let deep = 0, n = 0; deep < 5 && lay.length && n < 2000; deep++) { const next = []; for (const o of lay) { const K = of(o.pb); for (let k = 0; k < K.length; k++, n++) { const pb = o.pb + K[k][0], vb = o.vb + K[k][1];
            if (pb === c.pb && vb === c.vb) { let same = 0; for (let q = 0; q < k; q++) if (K[q][0] === K[k][0]) same++; c.inst = { file: o.file, path: [...o.path, k], n: same }; return; } next.push({ pb, vb, file: o.file, path: [...o.path, k] }); } } lay = next; } });
    return calls;
  };
  // (v259-pre15) THE WAY DOWN TO EACH OBJECT from the top one, for the app map (src/appmap.js): every object the tables reach, by its code and
  // variables -> the entries on the way there. top: { pb, vb }. ObjPlace gives each call (innermost first) its  way. Two objects of one file with no
  // variables are one and the same to the chip: then it is the one whose owner made the call, else the first.
  root.ObjWays = (top, kids) => { const memo = new Map(), W = new Map(), q = [{ ...top, way: [] }], of = pb => { let k = memo.get(pb); if (!k) { try { k = kids(pb) || []; } catch (e) { k = []; } memo.set(pb, k); } return k; };
    for (let i = 0; i < q.length && i < 4000; i++) { const o = q[i], key = o.pb + ':' + o.vb; if (!W.has(key)) W.set(key, []); W.get(key).push(o.way); if (o.way.length < 12) of(o.pb).forEach((k, j) => q.push({ pb: o.pb + k[0], vb: o.vb + k[1], way: [...o.way, j] })); } return W; };
  root.ObjPlace = (W, calls) => { let up = null; for (let i = calls.length - 1; i >= 0; i--) { const L = W.get(calls[i].pb + ':' + calls[i].vb); calls[i].way = L ? (up && (L.find(w => w.join() === up.join()) || L.find(w => w.slice(0, -1).join() === up.join() && w.length))) || L[0] : null; if (calls[i].way) up = calls[i].way; } return calls; };
  root.Solver = Solver;
  if (typeof module !== 'undefined' && module.exports) module.exports = Solver;
})(typeof self !== 'undefined' ? self : globalThis);
