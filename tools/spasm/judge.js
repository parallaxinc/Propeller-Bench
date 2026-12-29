// node tools/spasm/judge.js ROOT [LIBRARY] [clocks] [only] > judge.json: every .spin program under ROOT run twice in the
// P1 simulator, as bytecode (the ROM's interpreter) and compiled to PASM, and WHAT EACH SPIN COG DOES compared, cog by cog:
//   - every write it makes to the program's memory (VAR, DAT, and memory beyond the program), in order,
//   - every change it makes to its own OUTA and DIRA, and every write to its counters and video registers, in order,
//   - every cog it starts (which cog, Spin or PASM, with what).
// (13 Dec 2026, his "Absolutely!": behave.js compares the pins as they are seen from outside, and cannot tell when video,
// a counter or several cogs are at the pins - the compiled program is faster by design, so the pins' changes fall in
// another order. One cog's own actions do not depend on the speed, unless the program measures time.)
// The two programs' memory is not laid out alike, so the compiler is asked for a map (opts.map) and the bytecode's
// object tables are walked: every address is put into the bytecode's. Not compared: the stacks. A value that differs is
// passed when it is the same ADDRESS in both (a pointer to VAR or DAT, to a string, to a local), or a CLOCK value (CNT
// read at another moment: each is near its own run's CNT). The simulator has no hook for a hub write, and src/ is the
// app's: a copy of its text is patched here, in memory (the patch fails loudly if the text it looks for is gone).
// One program at a time in a child (node judge.js -one FILE LIBRARY CLOCKS), so a hang is a result.
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');
function tree(d, out) { for (const n of fs.readdirSync(d).sort()) { const f = path.join(d, n); if (fs.statSync(f).isDirectory()) tree(f, out); else if (/\.spin$/i.test(n)) out.push(f); } return out; }

// ── the simulator, whose three hooks these are: onHub(cog, address, data, size bits), onReg(cog, register, value), onStart(by, cog, D) ──
function loadSim() {   // (v250-pre18, at the merge) the hooks are the simulator's own since v250-pre17: nothing is patched in any more
  return require('../../src/p1sim.js').P1;
}

const W16 = (b, a) => b[a] | b[a + 1] << 8, L32 = (b, a) => (b[a] | b[a + 1] << 8 | b[a + 2] << 16 | b[a + 3] << 24) >>> 0;
// the bytecode binary's objects, walked beside the compiler's instances: where each instance's VAR is and each file's DAT
function layout(b1, b2, map) {
  const vbase = W16(b1, 8), dbase = W16(b1, 10), segs = [{ kind: 'the first 16 bytes', name: 'memory (CLKFREQ, CLKMODE, the program\'s header)', a: 0, b: 0, n: 16 }], dat = {}, notes = [];
  const walk = (id, ob, vb) => {
    const I = map.insts[id], nm = b1[ob + 2], no = b1[ob + 3], tend = ob + 4 * (nm + no);
    if (I.size) segs.push({ kind: 'VAR', name: I.path || 'the top object', a: vb, b: I.at, n: I.size });
    if (!dat[I.file]) { let lo = Infinity; for (let j = 1; j < nm; j++) lo = Math.min(lo, W16(b1, ob + 4 * j)); dat[I.file] = { ob, a: tend, n: Math.max(0, ob + (lo === Infinity ? 4 * (nm + no) : lo) - tend) }; }
    let j = 0; for (const group of I.kids) for (const kid of group) { walk(kid, ob + W16(b1, ob + 4 * (nm + j)), vb + W16(b1, ob + 4 * (nm + j) + 2)); j++; }
    if (j !== no) notes.push(`${I.file}: ${no} objects in the bytecode, ${j} in the compiler's tree`);
  };
  walk(0, W16(b1, 6), vbase);
  // the compiled program's map (found by its first long)
  let at = -1; for (let a = 0x18; a + 8 <= b2.length; a += 4) if (L32(b2, a) === 0x5A4D4150 && L32(b2, a + 4) === map.files.length + 1) { at = a; break; }
  if (at < 0) throw new Error('judge: the map is not in the compiled program');
  const nd = L32(b2, at + 4), d = []; for (let k = 0; k < nd; k++) d.push(L32(b2, at + 8 + 4 * k));
  const ni = L32(b2, at + 8 + 4 * nd), images = new Map(); for (let k = 0; k < ni; k++) images.set(L32(b2, at + 12 + 4 * nd + 8 * k) >>> 2, L32(b2, at + 16 + 4 * nd + 8 * k));          // (each cog program's place, and the cog register that is its stack pointer - $FFFF: it has no stack)
  const img0 = L32(b2, at + 12 + 4 * nd), end2 = W16(b2, 8), ovn = L32(b2, at + 12 + 4 * nd + 8 * ni);          // (the first cog's program: when it is the last thing in the file, free memory and the stack begin there)
  map.files.forEach((f, k) => { const D = dat[f]; if (!D) { notes.push(f + ': not among the bytecode\'s objects'); return; } const start = (d[k] + 3) & ~3, room = d[k + 1] - start; if (D.n && (room < D.n || (room > D.n + 3 && !(map.varsAfterDat && k === map.files.length - 1)))) notes.push(`${f}: its DAT is ${D.n} bytes in the bytecode, ${room} compiled`); if (D.n) segs.push({ kind: 'DAT', name: f, ob: D.ob, a: D.a, b: start, n: Math.min(D.n, Math.max(0, room)) }); });
  return { vbase, dbase, segs, images, userEnd: d[nd - 1], endC: map.overlay ? img0 : W16(b2, 8), dbaseC: map.overlay ? img0 + 8 : W16(b2, 10), endB: dbase - 8, end2, overlay: !!map.overlay, ovn, notes };
}

function trace(P1, rom, bin, pasm, Lay, clocks, ms) {
  const p = new P1(); p.setRom(rom); require('./harness.js').start(p, bin);          // (with the booter's two longs: a program that ends stops its cog)
  const kind = new Array(8).fill('off'), st = [], last = [], streams = [], pw = new Set(); kind[0] = pasm ? 'boot' : 'spin';
  for (let k = 0; k < 8; k++) { st.push({ lo: 0, hi: 0 }); last.push({}); streams.push([]); }
  st[0] = pasm ? { lo: Lay.dbaseC - 8, hi: Lay.dbaseC, zsp: 0xFFFF } : { lo: Lay.endB, hi: Lay.dbase };
  let lowC = false, ovNext = Lay.endC, ovLeft = Lay.ovn;
  const stacks = []; if (!pasm) stacks.push(st[0]);
  const toBC = a => { for (const s of Lay.segs) if (a >= s.b && a < s.b + s.n) return a - s.b + s.a; return -1; };
  const toA = a => { for (const s of Lay.segs) if (a >= s.a && a < s.a + s.n) return a; return -1; };
  // (the bytecode writes into its own code or tables: a wild pointer - an object that is not a program by itself, run as one.
  //  From then on nothing it does means anything)
  let wrecked = -1, wreckedAt = -1;
  const LIM = 250000; let cut = false;
  const push = (k, e) => { if (streams[k].length < LIM) streams[k].push(e); else cut = true; };
  p.onHub = (k, ac, dc, sc) => {
    if (ac & 0x8000) return; const size = sc & 2 ? 4 : sc & 1 ? 2 : 1, addr = ac & -size, v = size === 4 ? dc >>> 0 : size === 2 ? dc & 0xFFFF : dc & 0xFF, K = kind[k];
    if (!pasm) {
      if (K === 'spin') { const s = st[k], dcurr = p.cogs[k].ram[0x1EF] & 0xFFFF; if (addr >= s.lo && addr <= dcurr + 8) { if (addr + size > s.hi) s.hi = addr + size; return; } if (addr < Lay.endB && toA(addr) < 0) { if (wrecked < 0) { wrecked = p.clk; wreckedAt = addr; } return; } if (wrecked < 0) push(k, ['w', addr, size, v, p.clk]); }
      else for (let q = 0; q < size; q++) pw.add(addr + q);
      return;
    }
    if (K === 'boot') return;
    let a = toBC(addr);
    if (K === 'ours') {
      if (a < 0) { if (addr < Lay.endC) { if (addr < Lay.userEnd) lowC = true; return; }
        // (its first act when its own program is the last thing in the file: it clears that, one long after another)
        if (Lay.overlay && k === 0 && size === 4 && !v && addr === ovNext && ovLeft > 0) { ovNext += 4; ovLeft--; return; } const s = st[k]; if (s.zsp < 512 && addr >= s.lo && addr <= (p.cogs[k].ram[s.zsp] & 0xFFFF) + 8) { if (addr + size > s.hi) s.hi = addr + size; return; } a = addr; }      // (its own tables and frames; its stack)
      push(k, ['w', a, size, v, p.clk]);
    } else { if (a < 0) a = addr; for (let q = 0; q < size; q++) pw.add(a + q); }
  };
  p.onReg = (k, n, r) => { const K = kind[k]; if (K !== 'spin' && K !== 'ours') return; if (wrecked >= 0) return; if (n < 4 || n === 5 || n === 7) return; if (n === 12 || n === 13) { if (!r && !last[k][n - 4]) return; } else { if ((last[k][n] | 0) === (r | 0)) return; last[k][n] = r; } push(k, ['r', n, r, p.clk]); };
  p.onStart = (by, k, dc) => {
    const ptr = dc >>> 4 & 0x3FFF, par = dc >>> 18 << 2, was = wrecked >= 0 ? 'x' : kind[by];
    let K, code = 0, P = par;
    if (!pasm) { K = ptr === 0x3C01 ? 'spin' : 'pasm'; if (K === 'pasm') code = ptr << 2; else { st[k] = { lo: (p.ram[par + 6] | p.ram[par + 7] << 8) - 8, hi: par + 12 }; stacks.push(st[k]); } }
    else { K = Lay.images.has(ptr) ? 'ours' : 'pasm'; if (K === 'pasm') { code = ptr << 2; } else st[k] = k === 0 && !by && kind[0] === 'boot' ? { lo: Lay.dbaseC - 8, hi: Lay.dbaseC, zsp: Lay.images.get(ptr) } : { lo: par, hi: par, zsp: Lay.images.get(ptr) }; }
    if (was === 'spin' || was === 'ours') push(by, ['s', k, K === 'pasm' ? 'PASM' : 'Spin', K === 'pasm' ? P : 0, code, p.clk]);
    kind[k] = K; last[k] = {};
  };
  const t0 = Date.now(); let crashed = null;
  try { while (p.clk < clocks && Date.now() - t0 < ms) p.run(400000); } catch (e) { crashed = String(e.message).slice(0, 120); }
  return { p, streams, stacks, pw, clk: p.clk, crashed, cut, kind, st0: st[0], wrecked, wreckedAt, lowC };
}

function one(f, lib, clocks, pad) {
  const H = require('./harness.js'), { compile } = require('./gen.js'), P1 = loadSim();
  const bytes = {}, text = {};
  for (const dir of [lib, path.dirname(f)]) if (dir && fs.existsSync(dir)) for (const n of fs.readdirSync(dir)) { const g = path.join(dir, n); if (g === f || !fs.statSync(g).isFile()) continue; bytes[n] = fs.readFileSync(g); if (/\.spin$/i.test(n)) text[n] = H.readText(g); }
  const r = { file: f }, src = H.readText(f), name = path.basename(f);
  const os = (files, top) => { const o = H.OpenSpin.compile(files, top, {}); if (!o.binary) throw new Error(o.error ? o.error.line + ':' + o.error.column + ' ' + o.error.message : o.text); return o.binary; };
  let b1, b2, out;
  try { b1 = os(Object.assign({}, bytes, { [name]: fs.readFileSync(f) }), name); } catch (e) { r.skip = 'original: ' + e.message; return r; }
  // the compiled program. (pad: its VARs where the bytecode has them, behind longs of nothing - so that an address worked
  // out from a VAR's address, like a bitmap's 64-byte boundary, is the same in both. Not the first try: a program
  // that uses memory at a fixed address just above itself has no room for that. See the end of this file.)
  const mk = vb => compile(src, name, Object.assign({ files: text, map: true, varBase: vb }, process.env.COPTS ? JSON.parse(process.env.COPTS) : {}));
  // (the map is a few longs more: a program that fits with nothing to spare then does not. Its own _STACK line - there
  //  when cog 0's program is last in the file - is lowered by that much: the test's, not the program's.)
  const asm = t => os(Object.assign(Object.fromEntries(Object.entries(bytes).filter(([n]) => !/\.spin$/i.test(n))), { 'o.spin': /[^\x00-\xff]/.test(t) ? Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from(t, 'utf16le')]) : Buffer.from(t, 'latin1') }), 'o.spin');
  const build = vb => { const o = mk(vb); let b; try { b = asm(o.text); } catch (e) { const m = /exceeds runtime memory limit by (\d+) longs/.exec(e.message), q = /^  _stack = (\d+)/m.exec(o.text); if (!m || +m[1] > 24 || !q || +q[1] < +m[1]) throw e; b = asm(o.text.replace(/^  _stack = \d+/m, '  _stack = ' + (+q[1] - +m[1]))); r.stackLowered = +m[1]; } return { out: o, b2: b, Lay: layout(b1, b, o.map) }; };
  let X;
  try { out = mk(pad ? W16(b1, 8) : 0); if (pad && (out.fit.dense || out.fit.over)) { r.skip = 'no room to move the VARs'; return r; } } catch (e) { r.skip = 'refused: ' + String(e.message).slice(0, 150); return r; }
  try { X = build(pad ? W16(b1, 8) : 0); } catch (e) { r.skip = 'assemble: ' + String(e.message).slice(0, 150); return r; }
  const ms = +(process.env.MS || 12000);
  const A = trace(P1, H.rom, b1, false, X.Lay, clocks, ms);
  if (pad) r.varsMoved = true;
  out = X.out; b2 = X.b2; const Lay = X.Lay; if (Lay.notes.length) r.layout = Lay.notes;
  const B = trace(P1, H.rom, b2, true, Lay, clocks, ms);
  r.clk = [A.clk, B.clk]; r.crashed = A.crashed || B.crashed || undefined; if (A.cut || B.cut) r.cut = true;
  // the stacks (the bytecode's) are left out of both
  const inStack = a => { for (const s of A.stacks) if (a >= s.lo && a < s.hi + 8) return true; return false; };
  const keep = e => e[0] !== 'w' || !inStack(e[1]);
  // A MOVE'S OR A FILL'S WRITES, one after another through memory, are taken upwards whichever way they were made: the
  // interpreter copies from the top down when the destination is above the source, and VAR is above DAT only in the
  // bytecode's layout. (A stretch from the top down that the run's end cut short is left out: its lower part is not there.)
  const blocks = (s, end) => {
    const out = [], gs = [];          // gs: the groups - writes of one size that together cover a stretch of memory once
    for (const e of s) {
      const g = gs.length ? gs[gs.length - 1] : null;
      if (e[0] === 'w' && g && !g.shut && g.size === e[2] && (e[1] === g.hi + g.size || e[1] === g.lo - g.size)) { g.items.push(e); if (e[1] > g.hi) g.hi = e[1]; else g.lo = e[1]; continue; }
      if (e[0] === 'w') {
        const n = { size: e[2], lo: e[1], hi: e[1], items: [e] };
        // (a new stretch right beside the last one, with nothing between them in time: one stretch)
        if (g && !g.shut && g.size === n.size && (n.lo === g.hi + g.size || n.hi + g.size === g.lo)) { g.items.push(e); if (n.lo > g.hi) g.hi = n.hi; else g.lo = n.lo; continue; }
        gs.push(n);
      } else { if (g) g.shut = true; gs.push({ other: e, shut: true }); }
    }
    // two stretches side by side, one after the other in time, are one (col := row := 0, then a move that ends below them)
    for (let k = 0; k + 1 < gs.length;) { const a = gs[k], b = gs[k + 1]; if (!a.other && !b.other && a.size === b.size && (b.lo === a.hi + a.size || b.hi + a.size === a.lo)) { a.items = a.items.concat(b.items); a.lo = Math.min(a.lo, b.lo); a.hi = Math.max(a.hi, b.hi); gs.splice(k + 1, 1); if (k) k--; } else k++; }
    gs.forEach((g, k) => { if (g.other) { out.push(g.other); return; } if (k === gs.length - 1 && g.items.length > 1 && end - g.items[g.items.length - 1][4] < 2e6) return; g.items.sort((x, y) => x[1] - y[1]); for (const e of g.items) out.push(e); });
    return out;
  };
  const where = a => { for (const s of Lay.segs) if (a >= s.a && a < s.a + s.n) return `${s.kind} of ${s.name} + ${a - s.a}`; return '$' + a.toString(16); };
  const ra1 = A.p.ram, ra2 = B.p.ram;
  const toC = a => { for (const s of Lay.segs) if (a >= s.a && a < s.a + s.n) return a - s.a + s.b; return -1; };
  const toBC = a => { for (const s of Lay.segs) if (a >= s.b && a < s.b + s.n) return a - s.b + s.a; return -1; };
  const tol = { pointer: 0, text: 0, local: 0, clock: 0, timed: 0 };
  // what the source says can hold a measured time (the compiler's timed()): those addresses, in the bytecode's memory
  const TM = out.map.timed, timedAt = []; for (const [file, name] of TM.vars) for (const I of out.map.insts) if (I.file === file && I.vars[name]) { const a = toBC(I.vars[name][0]); if (a >= 0) timedAt.push([a, a + I.vars[name][1]]); }
  for (const f of TM.dat) for (const sg of Lay.segs) if (sg.kind === 'DAT' && sg.name === f) timedAt.push([sg.a, sg.a + sg.n]);
  const isTimed = a => { if (TM.wild) return true; for (const [lo, hi] of timedAt) if (a >= lo && a < hi) return true; return false; };
  r.timed = { variables: TM.vars.length + TM.dat.length, flow: TM.flow, wild: TM.wild, reg: TM.reg };
  // a value that differs and still says the same thing
  const soft = new Set();          // (addresses that held a value passed as an address or a time: passed at rest too)
  const same = (x, y, ca, cb, size) => {
    if (x === y) return true; if (size === 1) return false;
    const x0 = x, y0 = y; if (size === 4 && x >>> 16 === y >>> 16) { x &= 0xFFFF; y &= 0xFFFF; }          // (an address in the low word, the same thing above it: a command and its pointer)
    if (x < 0x8000 && y < 0x8000) {
      if (toBC(y) === x) { tol.pointer++; return true; }
      if (toC(x) < 0 && toBC(y) < 0) {
        if (inStack(x) || (x >= Lay.endB && x < A.st0.hi + 8)) { if ((y >= Lay.userEnd && y < Lay.endC) || (y >= Lay.endC && y < B.st0.hi + 64)) { tol.local++; return true; } }
        if (x < Lay.vbase && y >= Lay.userEnd && y < Lay.endC) { let ok = true, n = 0; for (; n < 80; n++) { if (ra1[x + n] !== ra2[y + n]) { ok = false; break; } if (!ra1[x + n]) break; } if (ok && n > 0) { tol.text++; return true; } }
      }
    }
    x = x0; y = y0;
    if (size === 4) { const da = (x - ca) | 0, db = (y - cb) | 0; if (Math.abs(da) < 1 << 27 && Math.abs(db) < 1 << 27 && Math.abs(da - db) < 1 << 20 && Math.abs(ca - cb) > 4096 && x > 65535 && y > 65535) { tol.clock++; return true; } }
    return false;
  };
  const REG = { 4: 'OUTA', 6: 'DIRA', 8: 'CTRA', 9: 'CTRB', 10: 'FRQA', 11: 'FRQB', 12: 'PHSA', 13: 'PHSB', 14: 'VCFG', 15: 'VSCL' };
  const say = e => !e ? 'nothing more' : e[0] === 'w' ? `${{ 4: 'long', 2: 'word', 1: 'byte' }[e[2]]}[${where(e[1])}] := $${e[3].toString(16)}` : e[0] === 'r' ? `${REG[e[1]]} := $${e[2].toString(16)}` : `starts cog ${e[1]} (${e[2]}${e[2] === 'PASM' ? ' at ' + where(e[4]) + ', PAR ' + where(e[3]) : ''})`;
  r.cogs = []; r.diff = []; let total = 0, ahead = false;
  // (the bytecode writes memory at a fixed address beyond its end, and the compiled program - bigger - lies there: the
  //  program takes memory it never reserves with _STACK or _FREE, or reserves less than it takes)
  { const top = out.map.overlay ? Lay.endC : Lay.end2; let hit = -1; for (const st of A.streams) for (const e of st) if (e[0] === 'w' && e[1] >= Lay.endB && e[1] < top && !inStack(e[1]) && toC(e[1]) < 0) { hit = e[1]; break; } if (hit < 0) for (const a of A.pw) if (a >= Lay.endB && a < top && !inStack(a) && toC(a) < 0) { hit = a; break; }
    if (hit >= 0) r.collide = { at: hit, bytecodeEnds: Lay.endB, compiledEnds: top }; }
  for (let k = 0; k < 8; k++) {
    const a = blocks(A.streams[k].filter(keep), A.clk), b = blocks(B.streams[k].filter(keep), B.clk), n = Math.min(a.length, b.length); if (!a.length && !b.length) continue;
    let d = -1;
    for (let i = 0; i < n; i++) {
      const x = a[i], y = b[i]; let ok = x[0] === y[0];
      if (ok) { if (x[0] === 'w') { ok = x[1] === y[1] && x[2] === y[2]; if (ok && x[3] !== y[3]) { if (same(x[3], y[3], x[4], y[4], x[2])) { for (let q = 0; q < x[2]; q++) soft.add(x[1] + q); } else if (isTimed(x[1])) { tol.timed++; for (let q = 0; q < x[2]; q++) soft.add(x[1] + q); } else ok = false; } } else if (x[0] === 'r') { ok = x[1] === y[1]; if (ok && x[2] !== y[2]) { if (TM.reg) tol.timed++; else ok = false; } } else ok = x[1] === y[1] && x[2] === y[2] && (x[2] !== 'PASM' || ((toBC(y[3]) === x[3] || same(x[3], y[3], x[5], y[5], 4)) && toBC(y[4]) === x[4])); }
      if (!ok) { d = i; break; }
    }
    const c = { cog: k, bytecode: a.length, compiled: b.length, same: d < 0 ? n : d }; r.cogs.push(c); total += c.same;
    if (a.length !== b.length) ahead = true;
    for (const e of b) if (e[0] === 's' && !e.shown) { e.shown = true; if (toBC(e[3]) >= 0) e[3] = toBC(e[3]); if (toBC(e[4]) >= 0) e[4] = toBC(e[4]); }
    if (d >= 0) { c.at = d; r.diff.push(`cog ${k}, action ${d + 1}: as bytecode ${say(a[d])}; compiled ${say(b[d])}` + (d ? ` (the one before, the same in both: ${say(a[d - 1])})` : '')); c.ctx = [a.slice(Math.max(0, d - 3), d + 3).map(say), b.slice(Math.max(0, d - 3), d + 3).map(say)]; }
    else if (!n && (a.length > 3 || b.length > 3)) r.diff.push(`cog ${k}: ${a.length} actions as bytecode, ${b.length} compiled (first: ${say(a[0] || b[0])})`);
  }
  // (the bytecode wrecked itself: what it did before that is compared, what the compiled one does after is not)
  if (A.wrecked >= 0) { r.wrecked = A.wrecked; r.wreckedAt = A.wreckedAt; r.diff = r.diff.filter((d, i) => r.cogs.some(c => c.at !== undefined && c.at < c.bytecode)); for (const c of r.cogs) if (c.at === undefined) c.same = Math.min(c.bytecode, c.compiled); }
  r.actions = total; r.tolerated = tol; r.verdict = r.collide ? 'COLLIDES' : !r.diff.length ? (A.wrecked >= 0 ? 'WRECKED' : total ? 'SAME' : 'NOTHING') : TM.flow ? 'TIMED' : 'DIFFERENT'; r.kinds = [A.kind.join(','), B.kind.join(',')];
  // both came to rest at the same place: the memory they leave, byte by byte (the stacks apart)
  if (!r.diff.length && !ahead && A.wrecked < 0) {
    let nb = 0, bad = 0, badPw = 0; const first = [];
    for (const s of Lay.segs) if (s.kind === 'VAR' || s.kind === 'DAT') for (let q = 0; q < s.n; q++) {
      const a = s.a + q; if (inStack(a)) continue; nb++; if (ra1[a] === ra2[s.b + q]) continue; if (soft.has(a) || isTimed(a)) continue;
      const a4 = a & ~3, x = L32(ra1, a4), yb = toC(a4); if (yb >= 0 && (a4 & 3) === (yb & 3) && same(x, L32(ra2, yb), A.clk, B.clk, 4)) continue;
      // (a DAT word or long that holds @label: a place in its own object in the bytecode, in the one object the compiled program is)
      if (s.kind === 'DAT') { let ok = false; for (const z of [2, 4]) { const az = a & -z, bz = s.b + (az - s.a); const xv = z === 2 ? W16(ra1, az) : L32(ra1, az), yv = z === 2 ? W16(ra2, bz) : L32(ra2, bz); if (xv + s.ob < 0x8000 && toC(xv + s.ob) === yv + 16) ok = true; } if (ok) { tol.pointer++; continue; } }
      if (A.pw.has(a) || B.pw.has(a)) { badPw++; continue; } bad++; if (first.length < 4) first.push(`${where(a)}: $${ra1[a].toString(16)} as bytecode, $${ra2[s.b + q].toString(16)} compiled`);
    }
    r.rest = { bytes: nb, differ: bad, differPasm: badPw, first };
  }
  return r;
}

// one program: as the compiler lays it out; and if that differs, once more with the VARs where the bytecode has them
const RANK = r => r.skip ? 9 : r.verdict === 'SAME' ? (r.rest && r.rest.differ ? 1 : 0) : r.verdict === 'TIMED' || r.verdict === 'NOTHING' ? 2 : r.verdict === 'WRECKED' ? 3 : r.verdict === 'COLLIDES' ? 4 : 5;
function oneBest(f, lib, clocks) { const r = one(f, lib, clocks, false); if (r.skip || RANK(r) < 1 || r.verdict === 'TIMED' || r.verdict === 'NOTHING') return r; const q = one(f, lib, clocks, true); if (q.skip) r.moved = q.skip; return RANK(q) < RANK(r) ? q : r; }
if (process.argv[2] === '-one') { let r; try { r = oneBest(process.argv[3], process.argv[4], +process.argv[5]); } catch (e) { r = { file: process.argv[3], skip: 'judge: ' + e.message + String(e.stack).split('\n')[1] }; } process.stdout.write(JSON.stringify(r)); }
else if (require.main === module) {
  const root = process.argv[2], lib = process.argv[3] || '', clocks = process.argv[4] || '160000000', all = [], only = process.argv[5] ? new RegExp(process.argv[5]) : null;
  const list = process.env.LIST ? new Set(fs.readFileSync(process.env.LIST, 'utf8').split('\n').filter(Boolean)) : null;
  for (const f of tree(root, [])) {
    if (only && !only.test(f)) continue; if (list && !list.has(path.relative(root, f))) continue;
    const p = cp.spawnSync(process.execPath, [__filename, '-one', f, lib, clocks], { timeout: 200000, maxBuffer: 1 << 26 });
    let r; try { r = JSON.parse(p.stdout.toString()); } catch (e) { r = { file: f, skip: p.error ? 'timeout' : 'died: ' + p.stderr.toString().slice(-300) }; }
    r.file = path.relative(root, f); all.push(r);
    process.stderr.write(r.skip ? 's' : r.verdict === 'DIFFERENT' ? 'D' : r.verdict === 'TIMED' ? 't' : r.verdict === 'WRECKED' ? 'w' : r.verdict === 'COLLIDES' ? 'c' : r.actions ? '.' : '0');
  }
  process.stderr.write('\n'); process.stdout.write(JSON.stringify(all, null, 1));
}
module.exports = { loadSim, layout, trace, one };
