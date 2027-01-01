// Background thread for the virtual P2: runs the simulator in real time (or as close as it can)
// and reports pins, cogs and pin changes about 30 times a second.
// In the single-file build p2ops.js and p2sim.js are bundled in front of this script.
if (typeof P2Sim === 'undefined') importScripts('p2ops.js', 'bbparts.js', 'addons.js', 'p2sim.js', 'solve.js');

// (v259) rate: the chip's seconds per second of the watcher's, measured - an LED's glow is averaged over 30 ms of the watcher's time
let rate = 1, rateW = 0, rateS = 0;
const ledWin = () => 0.03 * Math.min(1, Math.max(1e-9, rate));
const rateNote = s => { const w = performance.now(); if (!rateW || w - rateW > 1000) { rateW = w; rateS = s; } else if (w - rateW >= 100) { rate = Math.max(0, s - rateS) / ((w - rateW) / 1000); rateW = w; rateS = s; } };
let runId, p2 = null, running = false, speed = 1, lastWall = 0, simGoal = 0, sent = 0, timer = 0, serial = [];
const onSer = (pin, byte) => { serial.push([pin, byte]); };
const FRAME = 33;

// ── source-level debugger ───────────────────────────────────────────────────
// lineMap (from the compiler): files[], base, sites [offset, file, line, …] — each site starts a run of bytes
// from one source line. A cog is "on a line" when the next instruction it runs came from there (PASM, by
// where its register/LUT long was loaded from), or when the bytecode it just fetched did (Spin2).
const DBASE = 0x1D0, PBASE = 0x1CE, VBASE = 0x1CF;          // Spin2 interpreter registers
let map = null, bpStarts = new Map(), bpLines = new Map(), bpRules = new Map(), step = null, skip = null, lastSpin = [];
let asking = null, askSeq = 0, askShown = 0;      // (v228-pre4) a cog is at a breakpoint that has a condition: the page has been asked, and the run waits for its answer
// Too many DAC changes to send: per pin, split the time covered into `buckets` slices and keep each
// slice's first, lowest, highest and last change, in order. The whole stretch stays visible as an envelope
// (cutting to the newest few thousand left only a few microseconds of history for fast DACs).
function thinDac(list, buckets) {
  const from = list[0][0], span = Math.max(list[list.length - 1][0] - from, 1e-12), keep = new Uint8Array(list.length), slot = new Map();
  for (let i = 0; i < list.length; i++) {
    const e = list[i], k = e[1] * 4096 + Math.min(buckets - 1, Math.floor((e[0] - from) / span * buckets));
    let b = slot.get(k);
    if (!b) { slot.set(k, b = { f: i, lo: i, hi: i, l: i }); continue; }
    const lo = x => x[4] ?? x[2] ?? 0, hi = x => x[5] ?? x[2] ?? 0;   // (a converter pin's swing counts)
    if (lo(e) < lo(list[b.lo])) b.lo = i;
    if (hi(e) > hi(list[b.hi])) b.hi = i;
    b.l = i;
  }
  for (const b of slot.values()) keep[b.f] = keep[b.lo] = keep[b.hi] = keep[b.l] = 1;
  const out = []; for (let i = 0; i < list.length; i++) if (keep[i]) out.push(list[i]);
  return out;
}

function setMap(m) {
  map = null; solver = null; solving = null;
  if (!m || !m.sites || !m.sites.length) return;
  const n = m.sites.length / 3, addr = new Int32Array(n), file = new Int16Array(n), line = new Int32Array(n);
  const order = [...Array(n).keys()].sort((a, b) => m.sites[a * 3] - m.sites[b * 3]);
  order.forEach((k, i) => { addr[i] = m.base + m.sites[k * 3]; file[i] = m.sites[k * 3 + 1]; line[i] = m.sites[k * 3 + 2]; });
  map = { files: m.files, addr, file, line, end: addr[n - 1] + 64 };
  map.exprs = m.exprs || []; map.base = m.base; map.top = m.objBytes ? { pb: m.base + 8, vb: m.base + 8 + m.objBytes } : null;      // (v259-pre15: the top object's code and variables)
}
// index of the site holding hub address a, or -1
// (a DEBUG build boots a launcher that sits where the program will be until it moves the program into place and
// restarts cog 0 on it: until a cog starts after the boot, no address is the program's - the stepper took the
// launcher's instructions for the program's lines. v142)
let mapLive = true;
function siteOf(a) {
  if (!map || !mapLive || a < map.addr[0] || a >= map.end) return -1;
  let lo = 0, hi = map.addr.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (map.addr[mid] <= a) lo = mid; else hi = mid - 1; }
  return lo;
}
const keyOf = i => map.file[i] * 1e6 + map.line[i];
let solver = null, solving = null; const TOS = 0x1D5;      // (the interpreter's register x: the top of its stack)
const tosOf = c => { const p = pendOf(c); return p && p.r === TOS ? p.v : c.reg[TOS]; };      // (a variable just read is on its way into x when the next bytecode begins)
// (v259-pre4) SOLVE (src/solve.js): made at the first step of a run (the program is where it runs by then)
function needSolver() { if (!solver && map && map.exprs.length && mapLive && typeof Solver !== 'undefined') solver = new Solver(map.exprs, map.base, a => p2.rdB(a & 0xFFFFF), stmtOf); return solver; }
// the statement line the hub address a is in, and the bytes it takes
function stmtOf(a) {
  const i = siteOf(a); if (i < 0) return null; const key = keyOf(i); let lo = i, hi = i;
  while (lo > 0 && keyOf(lo - 1) === key) lo--; while (hi < map.addr.length - 1 && keyOf(hi + 1) === key) hi++;
  return { key, s: map.addr[lo], e: hi + 1 < map.addr.length ? map.addr[hi + 1] : map.end };
}
function setBreakpoints(list) {                              // list: [[fileName, line], …]
  // (v228-pre2) a third place in an entry: the cogs it stops, a mask (none = every cog); both tables hold the mask
  // (v228-pre4) a fourth and a fifth place: every and when - the breakpoint's RULE (src/bpcond.js). bpRules: the line's key
  // -> { every, when, n: the passes counted }. A count alone is kept here, in watch(); a condition is worked out by the
  // page (it has the names: the hover's reader) - tick() asks it and waits (askCond / bpAnswer). n lives on while the
  // rule's words stay the same.
  const old = bpRules; bpLines = new Map(); bpStarts = new Map(); bpRules = new Map();
  if (!map) return;
  for (const [f, l, cogs, every, when] of list) { const fi = map.files.indexOf(f); if (fi < 0) continue; const key = fi * 1e6 + l; bpLines.set(key, (bpLines.get(key) | 0) | ((cogs & 0xFF) || 0xFF));
    if (every > 1 || when) { const o = old.get(key), r = { every: Math.max(1, every | 0), when: when ? String(when) : '', n: 0 }; if (o && o.every === r.every && o.when === r.when) r.n = o.n; bpRules.set(key, r); } }
  for (let i = 0; i < map.addr.length; i++) { const k = bpLines.get(keyOf(i)); if (k) bpStarts.set(map.addr[i], k); }
  arm();
}
// (v228-pre3) a cog's registers and flags AS ITS PROGRAM HAS THEM for the debugger, Values, the Memory window and the
// assistant: with a hub read that is done but not written yet (p2sim.js pendView) put in
const pendOf = c => (c && !c.inDebug && c.pendRd ? p2.pendView(c) : null);
const withPend = (c, arr) => { const p = pendOf(c); if (p && p.r >= 0 && p.r < arr.length) arr[p.r] = arr instanceof Int32Array ? p.v | 0 : p.v >>> 0; return arr; };
const flagC = c => { const p = pendOf(c); return p && (p.w >>> 20 & 1) ? p.C : c.c; }, flagZ = c => { const p = pendOf(c); return p && (p.w >>> 19 & 1) ? p.Z : c.z; };
// where cog c is about to run: { kind: 'pasm' | 'spin', site, addr } or null
function locate(c, consume) {
  const src = p2.srcOf(c);
  let i = src >= 0 ? siteOf(src) : -1;
  if (i >= 0) return { kind: 'pasm', site: i, addr: src };
  if (c.bcNew) {
    if (consume) c.bcNew = false;
    i = siteOf(c.bcAddr);
    if (i >= 0) return { kind: 'spin', site: i, addr: c.bcAddr };
  }
  return null;
}
function hereOf(c) {                                          // current line, even between bytecodes
  const src = p2.srcOf(c);
  let i = src >= 0 ? siteOf(src) : -1;
  if (i >= 0) return { kind: 'pasm', site: i, addr: src };
  if (c.bcAddr >= 0 && (i = siteOf(c.bcAddr)) >= 0) return { kind: 'spin', site: i, addr: c.bcAddr };
  return null;
}
// the step-into switches (v142): Step goes into the Spin2 interpreter's PASM and / or the DEBUG interrupt
let stepOpts = { interp: false, isr: false };
// the kind of place the last stop was (a stop on a Spin2 line has consumed the bytecode's mark, so the cog alone
// can't tell a Spin2 line from the middle of the interpreter); a pause leaves it unset
let stopCtx = null;
// the addresses the stepping cog passed over as skipped since the step began (v143: marked behind the arrow)
let passed = [], fastOver = null;
// what cog c is about to run: its program's source ('src'), the Spin2 interpreter (no source line, running
// bytecode), the DEBUG interrupt, or other code without source
function ctxOf(c, L) { return c.inDebug ? 'isr' : L ? 'src' : c.bcAddr >= 0 ? 'interp' : 'none'; }
// a step at the instruction level; true: stop here, false: run on, null: the source-level rules decide
function lowWatch(c, L) {
  // (an interpreter instruction that begins a new bytecode is still the interpreter's while stepping instructions: only
  // Out stops there as the Spin2 line)
  const k = L && L.kind === 'spin' && stepOpts.interp && step.kind !== 'out' && (step.low || step.ctx === 'interp') ? 'interp' : ctxOf(c, L), isr = k === 'isr';
  const stop = () => { hit = { cog: c.id, why: 'step', ctx: k }; return true; };
  // the instruction it stopped before: run on - but a Step from a Spin2 line into the interpreter lands on that
  // instruction itself, the bytecode's first (nothing has run of it yet)
  if (step.first) { step.first = false; return !step.low && step.kind === 'into' && step.ctx === 'src' && k === 'interp' && stepOpts.interp ? stop() : false; }
  const allowed = k === 'src' || k === 'none' || (isr && stepOpts.isr) || (k === 'interp' && stepOpts.interp);
  if (step.low) {                                                    // started inside the interpreter or the interrupt
    if (step.kind === 'out') {
      if (step.ctx === 'isr') return !isr && allowed ? stop() : false;          // out of the interrupt
      return L && !isr && (L.kind === 'pasm' || keyOf(L.site) !== step.key) ? stop() : false;   // to the next bytecode's line
    }
    if (step.kind === 'over' && step.isCall) return c.pc === step.ret && isr === step.inDebug ? stop() : false;
    return allowed ? stop() : false;
  }
  // started at a source line: into the interpreter / the interrupt only with Step (into) and its switch on
  if (step.kind === 'into' && ((isr && stepOpts.isr) || (k === 'interp' && stepOpts.interp))) return stop();
  // a debug interrupt is pending (the BRK just run): the next thing the cog does is enter it - not this instruction
  if (step.kind === 'into' && stepOpts.isr && c.debugPending && !isr) return false;
  if (isr) return false;
  return null;
}
function watch(c) {
  // an instruction the SKIP / SKIPF / EXECF / XBYTE pattern passes over never runs (under SKIPF it isn't even fetched):
  // no step, Over, Out or breakpoint stops on it - as the chip's own single-step (p2sim.js's MAIN break) - and its
  // bytecode mark waits for the next instruction that does run (v143; Chip: "you can't even tell what is happening")
  // (v234: the skip logic is the chip's. A skipped instruction is either CANCELLED - it comes up at PC and takes its 2
  // clocks: c.skCancel - or, under SKIPF in cog RAM, stepped over with the instruction before it: c.skAdv of them, PC
  // never on them. Both are "passed": the first here, the second when PC has landed behind them.)
  const heldI = c.intState && (c.intState[1] === 3 || c.intState[2] === 3 || c.intState[3] === 3);
  if (step && step.cog === c.id) {
    if (fastOver && fastOver.to === c.pc) for (const a of fastOver.list) if (passed.length < 64) passed.push(a);
    fastOver = c.skAdv && c.pc < 0x400 && !heldI ? { to: (c.pc + 1 + c.skAdv) & 0x3FF, list: Array.from({ length: c.skAdv }, (_, i) => (c.pc + 1 + i) & 0x3FF) } : null;
  }
  if (c.skCancel && !heldI) {
    if (step && step.cog === c.id) { if (step.first) step.first = false; if (passed.length < 64) passed.push(c.pc); }   // (shown as skipped behind the arrow)
    return false;
  }
  const L = c.inDebug ? null : locate(c, true);                       // (inside the interrupt srcOf is the program's PC)
  if (step && step.cog === c.id && step.opts) { const r = lowWatch(c, L); if (r !== null) return r; }
  if (!L) return false;
  if (solver && step && step.cog === c.id && L.kind === 'spin') solver.fetch(c.id, c.reg[DBASE] >>> 0, L.addr, tosOf(c));
  const key = keyOf(L.site), prevSpin = lastSpin[c.id];
  if (L.kind === 'spin') lastSpin[c.id] = key;
  if (skip && skip.cog === c.id) { const same = skip.addr === L.addr; skip = null; if (same) return false; }
  const isStart = map.addr[L.site] === L.addr;
  // breakpoints: PASM stops each time a breakpointed instruction comes up; Spin2 when a line is entered
  if (L.kind === 'pasm' ? (bpStarts.get(L.addr) >> c.id & 1) : ((bpLines.get(key) >> c.id & 1) && prevSpin !== key)) {
    const rule = bpRules.size ? bpRules.get(key) : undefined;      // (v228-pre4) a count with no condition: this pass is counted, and all but each Nth run on
    if (rule && !rule.when) { rule.n++; if (rule.every > 1 && rule.n % rule.every) return false; }
    // (v262, lane 3; HIS WORD OF 26 DEC 00:59, rule 18) Step STAYS WITH THE COG IT WAS PRESSED FOR: while a step of one cog is under way another cog's breakpoint is not a
    // stop - the cog is noted (stepOthers: the page lights its chip) and runs on; it comes to the breakpoint again and stops there at the next Continue. With eight cogs
    // in one method each Step ended in whichever cog came to the breakpoint first, and the cog being followed was gone from the panel.
    if (step && step.cog !== c.id) { stepOthers |= 1 << c.id; return false; }
    hit = { cog: c.id, why: 'breakpoint', rule }; return true;
  }
  if (!step || step.cog !== c.id) return false;
  // (v259-pre4) Solve: to just before the next operation of the line's expressions, or the next line (src/solve.js)
  if (step.kind === 'solve' && L.kind === 'spin') { if (!solver.stop(step.goal, c.reg[DBASE] >>> 0, L.addr)) return false; hit = { cog: c.id, why: 'step', solved: true }; return true; }
  if (step.kind === 'out') {
    if (step.spin ? (c.reg[DBASE] >>> 0) < step.dbase && key !== step.key : (c.pc === step.ret)) { hit = { cog: c.id, why: 'step' }; return true; }
    return false;
  }
  if (L.kind === 'pasm') {
    if (L.addr === step.addr || !isStart) return false;
    if (step.kind === 'over' && step.ret >= 0 && c.pc !== step.ret && step.isCall) return false;
    hit = { cog: c.id, why: 'step' }; return true;
  }
  // (v248-pre6) HOW A STEP COMES BACK FROM A METHOD. pre5 let no step stop in the middle of a line, so back from a
  // method it went on to the line after the call. Chip, 12 Dec 2026, of x := c.put(i++) + c.put(i++) + c.put(i++):
  // "It was more accurate before, since you could see it returning to the parent each time ... it should descend
  // three times into the child, returning to the parent each time, and after the last time, return to the next line
  // in the parent ... we need some way to also just skip them, like maybe via the Over button?"
  //   Step: back in the caller's line (the frame has dropped: seen), the step stops there IF ANOTHER METHOD IS STILL
  //         TO BE CALLED FROM THAT LINE (callAhead, on a copy of the chip); after the line's last call it runs the
  //         rest of the line and stops where the next line begins.
  //   Over: never stops in the middle of a line, and from where it comes back it goes over the calls that follow.
  const db = c.reg[DBASE] >>> 0, back = step.seen !== undefined && db < step.seen; step.seen = db;
  if (key === step.key) return false;
  if (!isStart) {
    if (!back) return false;
    if (step.kind === 'over') { if (db < step.dbase) step.dbase = db; return false; }
    if (!callAhead(c)) return false;
  }
  if (step.kind === 'over' && step.spin && (c.reg[DBASE] >>> 0) > step.dbase) return false;
  hit = { cog: c.id, why: 'step' }; return true;
}
// Is another method still to be called from the line this cog has come back into? A copy of the chip (cloneSim) is
// run on until this cog is where a line begins: in a deeper frame, a method called from this line; else the line is over. The copy says nothing to anyone and is dropped. (Decoding the bytecodes
// ahead would need every operand's length; the chip itself knows.)
function callAhead(c0) {
  const d0 = c0.reg[DBASE] >>> 0, id = c0.id, q = cloneSim(p2), save = p2; let ans = false, n = 0;
  q.onSerial = () => {}; q.prof = null;
  q.watch = c => { if (c.id !== id) return false; if (++n > 400000) return true;
    if ((c.reg[DBASE] >>> 0) < d0) return true;                   // (it has left this method: whatever is called next is the caller's to show)
    const L = hereOf(c); if (!L || L.kind !== 'spin' || map.addr[L.site] !== L.addr) return false;
    if (n === 1) return false;                                   // (where it stands now)
    ans = (c.reg[DBASE] >>> 0) > d0; return true; };
  p2 = q; try { q.run(q.now + 4_000_000, 2_000_000); } catch (e) { ans = false; } finally { p2 = save; }
  return ans;
}
let hit = null, stepOthers = 0;      // (stepOthers: the cogs that came to a breakpoint during the step under way - a mask)
function arm() { if (p2) { p2.watch = (map && (bpStarts.size || bpLines.size || step)) ? watch : null; p2.watchIsr = !!(step && step.opts && (stepOpts.isr || step.ctx === 'isr')); } }
function beginStep(cog, kind, opts) {
  const c = p2.cogs[cog];
  if (!c || !c.running) return false;
  needSolver();
  const into = !!(opts && opts.into);      // (v259-pre10: Step & Solve)
  if (kind === 'solve') { const h = c.inDebug ? null : hereOf(c); if (!solver || !h || h.kind !== 'spin') kind = 'into'; else opts = {}; }      // (a PASM cog has no expressions: a Step)
  if (opts) stepOpts = { interp: !!opts.interp, isr: !!opts.isr };
  const L = c.inDebug ? null : hereOf(c), src = c.inDebug ? -1 : p2.srcOf(c);
  const cx = c.inDebug ? 'isr' : stopCtx && stopCtx.cog === cog ? stopCtx.ctx : src >= 0 && siteOf(src) >= 0 ? 'src' : c.bcAddr >= 0 ? 'interp' : 'none';
  stopCtx = null; passed = []; fastOver = null; stepOthers = 0;
  const w = c.pc < 0x200 ? c.reg[c.pc] : c.pc < 0x400 ? c.lut[c.pc - 0x200] : p2.rdL(c.pc);
  const name = P2Sim.decode(w >>> 0).name || '';
  const next = c.pc >= 0x400 ? c.pc + 4 : c.pc + 1;
  step = { cog, kind, key: L ? keyOf(L.site) : -1, addr: L ? L.addr : -1, spin: !!L && L.kind === 'spin', dbase: c.reg[DBASE] >>> 0,
    isCall: /^CALL/.test(name), ret: kind === 'out' ? (c.stack[0] & 0xFFFFF) : next,
    // (v142) the step-into switches: on, or a step from inside the interpreter / the interrupt, steps instructions
    opts: !!(stepOpts.interp || stepOpts.isr || cx === 'isr' || cx === 'interp'), ctx: cx, low: cx === 'isr' || (cx === 'interp' && stepOpts.interp), first: true, inDebug: !!c.inDebug };
  if (step.low && kind === 'over' && step.isCall) step.ret = next;
  // (v255-pre6) A STEP THAT BEGINS ON A METHOD'S LAST BYTECODE - its return, which has a place of its own in the line map (a method that
  // ends with a loop stops there) - is in the caller at the very next bytecode: `seen` was not set yet, the return went unnoticed, and
  // the step ran on INTO THE NEXT METHOD the caller's line calls (average := math.mean(sum(), count): from sum() straight into mean(),
  // with no stop on the line between - the Virtual P1 stops there). The frame the step begins in is the first one seen.
  if (step.spin && !step.low) step.seen = step.dbase;
  if (solver && step.spin) { solver.enter(cog, step.dbase, L.addr); if (kind === 'solve') step.goal = { db: step.dbase, key: step.key, over: false, into }; }
  if (step.kind === 'out' && !step.spin && !step.low && !(c.stack[0] & 0xFFFFF)) step.kind = 'into';
  if (L) skip = { cog, addr: L.addr };
  arm();
  return true;
}
// the debug state of cog c, for the DEBUG section of the cog's details (v142): debug enable, hub protection, the
// break condition (armed for after RETI0, or set by the ISR's BRK), the last BRK code, the three GETBRK readings
// (computed without touching the cog), and inside the DEBUG interrupt: why it was entered, IRET0 / IJMP0, the SKIP /
// REP state held aside, the interrupt's own PC, flags and $000-$00F, and the ROM's save buffer with the ISR image
function debugInfo(c) {
  const P2 = self.P2 || p2.constructor, prog16 = c.dbgRegs ? Array.from(c.dbgRegs.subarray(0, 16), v => v >>> 0) : null, g = (wc, wz) => { const r = P2.getbrk(p2, c, wc, wz); return [r.v, r.c, r.z]; };
  const buf = (0xFFF80 - c.id * 0x80) >>> 0, rdL = a => p2.rdL(a) >>> 0;
  const o = { enabled: (p2.debugEnable >>> c.id) & 1, protect: !!p2.protect, inDebug: !!c.inDebug, pending: c.debugPending ? c.debugPending.why || '?' : '',
    brkCond: c.brkCond >>> 0, brkCode: c.brkCode === undefined ? null : c.brkCode & 0xFF,
    getbrk: { wcz: g(true, true), wc: g(true, false), wz: g(false, true) }, buf, save: [], image: [], prog16 };
  for (let i = 0; i < 16; i++) { o.save.push(rdL(buf + i * 4)); o.image.push(rdL(buf + 64 + i * 4)); }
  if (c.inDebug) {
    const sv = c.dbgSaved || {};
    Object.assign(o, { why: c.dbgWhy || '', from: c.dbgFrom ?? -1, status: c.dbgStatus >>> 0, iret0: c.dbgRet >>> 0, ijmp0: (c.dbgIjmp ?? 0x1F8) >>> 0,
      held: { skip: (sv.skip || 0) >>> 0, skipf: !!sv.skipf, depth: sv.skipDepth || 0, rep: !!sv.rep },
      isr: { pc: c.pc, c: c.c, z: c.z, regs: Array.from(c.reg.subarray(0, 16), v => v >>> 0) } });
  }
  return o;
}
// (v255-pre6; Chip, 18 Dec 2026, 02:30, of the P1's exact moves: "do the same for the P2") THE CALLS A SPIN2 COG IS IN, innermost first,
// READ FROM THE INTERPRETER'S OWN FRAMES IN THE HUB at a stop - as src/p1sim-worker.js dbgState gives spin.calls. A method's frame
// (Spin2_interpreter.spin2, "Drop anchor" and callhot): below DBASE lie the caller's v, pbase | flags, vbase, DBASE, mrecv, msend and
// the long with where it returns to (the bytecode after the call, in its low 20 bits):
//   long[DBASE - 24] pbase | trap << 1 | push     long[DBASE - 16] the caller's DBASE     long[DBASE - 4] the return address
// The outermost method of a cog (launch_method: cog 0's, a COGSPIN's, a task's) has the trap flag and ITS OWN DBASE there: the walk
// must end at such a frame, or the cog is no Spin2 cog (PASM: its register $1D0 is anything) and no calls are given - null.
// Each: { id (the frame's place : what it returns to - the same from stop to stop), file, line (a caller: the line of its call) }.
// The method's own line (PUB / PRI) is found by the page, which has the text (src/vp2.js).
const hubL = a => (p2.rdB(a & 0xFFFFF) | p2.rdB((a + 1) & 0xFFFFF) << 8 | p2.rdB((a + 2) & 0xFFFFF) << 16 | p2.rdB((a + 3) & 0xFFFFF) << 24) >>> 0;
// an object's own objects, from the table at the head of its code: [[code, variables], ...] as places from its own (src/solve.js ObjWho, ObjWays)
const objKids = pb => { const K = []; for (let k = 0; k < 1024; k++) { const a = hubL(pb + k * 8); if (a >>> 31) break; K.push([a, hubL(pb + k * 8 + 4)]); } return K; };
function spinCalls(c, L) {
  if (!map || !c.running) return null;
  const rl = hubL; let db = p2.userRegs(c)[DBASE] >>> 0;
  if (db < 0x40 || db > 0xFFFFF || db & 3) return null;
  // (v259-pre8) and db, vb: the frame's place and its object's VAR - the names in a caller's line are read there (src/debugview.js)
  const out = [{ id: db + ':' + rl(db - 4), file: L ? map.files[map.file[L.site]] : null, line: L ? map.line[L.site] : 0, db, vb: p2.userRegs(c)[VBASE] >>> 0, pb: p2.userRegs(c)[PBASE] >>> 0 }];
  for (let n = 0; n < 2000; n++) {
    const pbf = rl(db - 24), d2 = rl(db - 16), ret = rl(db - 4) & 0xFFFFF;
    if (d2 === db) return pbf & 2 ? (typeof ObjWho === 'undefined' ? out : ObjWho(out, objKids)) : null;                    // (the outermost: launch_method's frame)
    if (d2 > db || d2 < 0x40 || d2 & 3) return null;
    // (v259-pre9: a return into bytecode with no source is the interpreter's own method - SEND("a", "b") calls a hidden sendb, which calls the
    // SEND method for each byte: it is passed over, its caller is the next)
    const s = siteOf(ret - 1); if (s < 0) { db = d2; continue; }
    out.push({ id: d2 + ':' + rl(d2 - 4), file: map.files[map.file[s]], line: map.line[s], db: d2, vb: rl(db - 20), pb: (pbf & ~3) >>> 0, pc: ret }); db = d2;      // (pc: where this caller goes on - the panel's "bytecode" when it is looked at)
  }
  return null;
}
// what the editor shows while paused: every cog's line, and the details of one cog
function debugState(sel) {
  const where = L => L && { kind: L.kind, file: map.files[map.file[L.site]], line: map.line[L.site] };
  // (v259-pre15) and which object each is in - `way`: the entries down the object tables from the top object (src/solve.js), for the app map
  const ways = map && map.top && typeof ObjWays !== 'undefined' ? ObjWays(map.top, objKids) : null, placed = (c, L) => { const k = spinCalls(c, L); return k && ways ? ObjPlace(ways, k) : k; };      // (a private run, an AI's or a test's, is made without src/solve.js: no objects told there)
  const cogs = p2.cogs.map(c => { const L = c.running && map ? hereOf(c) : null, k = L && L.kind === 'spin' ? placed(c, L) : null; return { on: c.running, loc: L ? where(L) : null, way: k ? k[0].way : null }; });
  const c = p2.cogs[sel] || p2.cogs[0];
  const hub = (a, n) => { const b = new Uint8Array(n); for (let i = 0; i < n; i++) b[i] = p2.rdB((a + i) & 0xFFFFF); return b; };
  const L = map ? hereOf(c) : null;
  const R = p2.userRegs(c), inD = c.inDebug && c.dbgRegs;
  const dbase = R[DBASE] >>> 0, vbase = R[VBASE] >>> 0;
  return {
    cogs, sel: c.id, files: map ? map.files : [],
    cog: { id: c.id, on: c.running, pc: p2.userPc(c), c: inD ? c.dbgRet >>> 31 : flagC(c), z: inD ? (c.dbgRet >>> 30) & 1 : flagZ(c), regs: withPend(c, Array.from(R)), lut: Array.from(c.lut), lutSrc: Array.from(c.lutSrc), stack: Array.from(c.stack),
      regSrc: Array.from(c.regSrc), loc: L && where(L), at: L && L.kind === 'spin' && typeof L.addr === 'number' ? L.addr >>> 0 : null /* (v260-pre13) where the statement's bytecode is, for the panel's pointers */, spin: !!L && L.kind === 'spin', calls: placed(c, L), solve: solver && solving && solving.cog === c.id && L && L.kind === 'spin' ? solver.view(c.id, c.reg[DBASE] >>> 0, L.addr, solving.solved) : null,
      dbase, vbase, pbase: R[PBASE] >>> 0, frame: hub(dbase, 256), vars: hub(vbase, 512), dbg: c.running ? debugInfo(c) : null,
      // (v142) where it really is: the interpreter / the DEBUG interrupt / its source; the real PC and, inside the
      // interrupt, the live registers (the ones above are the program's); the bytecode the interpreter is on; hub code
      // around a hub-exec PC (the program's bytes alone don't reach the ROM / debugger area)
      // (a stop records what kind of place it was: a stop on a Spin2 line is 'src' though the cog is in the interpreter)
      ctx: c.running ? (c.inDebug ? 'isr' : stopCtx && stopCtx.cog === c.id ? stopCtx.ctx : (() => { const s2 = p2.srcOf(c); return s2 >= 0 && siteOf(s2) >= 0 ? 'src' : c.bcAddr >= 0 ? 'interp' : 'none'; })()) : 'none',
      ipc: c.pc, live: c.inDebug ? Array.from(c.reg, v => v >>> 0) : null,
      // (v143) the SKIP / SKIPF / EXECF / XBYTE pattern now in force (the running code's: the interrupt's own inside it),
      // for marking the code rows it will skip; paused under a CALL or in an INT1-3 routine it waits
      passed: passed.slice(),
      skip: c.running ? { pat: p2.skipAhead(c), f: !!c.skipf, depth: c.skipDepth | 0, held: !!(c.intState && (c.intState[1] === 3 || c.intState[2] === 3 || c.intState[3] === 3)), repEnd: c.rep ? c.rep.end : -1 } : null,
      bc: c.bcAddr >= 0 ? { addr: c.bcAddr, op: p2.rdB(c.bcAddr) } : null,
      hubWin: c.pc >= 0x400 ? { at: (c.pc - 8) >>> 0, longs: Array.from({ length: 8 }, (_, i) => p2.rdL(c.pc - 8 + i * 4) >>> 0) } : null },
    // the program's own hub bytes (code and DAT), for hovering DAT names
    objBase: map ? map.addr[0] : 0, obj: map ? hub(map.addr[0], Math.min(0x10000, map.end - map.addr[0])) : new Uint8Array(0),
    ins: [p2.inPort(0, p2.now), p2.inPort(1, p2.now)], clock: p2.now, ww: wwState(c),
  };
}

// where each object's VAR block is: the VBASE a cog has while running Spin2 code from that file, counted per
// sample (a cog caught mid-call may pair a file with its caller's or callee's VBASE now and then)
let vbaseOf = {};
function noteVbases() {
  if (!map || !p2) return;
  for (const c of p2.cogs) {
    if (!c.running) continue;
    const L = hereOf(c);
    if (!L || L.kind !== 'spin') continue;
    const f = map.files[map.file[L.site]], m = vbaseOf[f] || (vbaseOf[f] = new Map()), vb = p2.userRegs(c)[VBASE] >>> 0;
    m.set(vb, (m.get(vb) || 0) + 1);
  }
}
// everything a hover needs, running or stopped: all of hub RAM and every cog's registers and line
function peek(id) { const snap = peekSnap(); postMessage({ type: 'peek', id, snap }, [snap.hub.buffer]); }
// (v228-pre4) A BREAKPOINT WITH A CONDITION has come up for cog h.cog: the page is sent what a hover would get (a snapshot)
// and says whether the condition holds (bpAnswer: ok, or err - a name it cannot read: the cog stops and the status line says so).
// The chip stands still meanwhile; `running` stays true - to the page the run has not stopped. A pass that does not
// stop costs the two messages and the page's lookup (about a millisecond or two): a line passed a million times a second
// runs far below the chip's speed while its breakpoint has a condition.
function askCond(h) {
  const L = map && hereOf(p2.cogs[h.cog]), snap = peekSnap(); snap.running = false;
  asking = { id: ++askSeq, h };
  if (performance.now() - askShown > 120) { askShown = performance.now(); snapshot({ realtime: false }); }      // (passes that do not stop, one after another: the page still sees the run go on)
  postMessage({ type: 'bpAsk', id: asking.id, cog: h.cog, when: h.rule.when, file: L ? map.files[map.file[L.site]] : null, line: L ? map.line[L.site] : 0, snap }, [snap.hub.buffer]);
}
function bpAnswer(m) {
  if (!asking || asking.id !== m.id) return;
  const h = asking.h, rule = h.rule; asking = null;
  if (!p2 || !running) return;
  if (m.err) { h.err = String(m.err); stopAt(h); return; }
  if (m.ok) { rule.n++; if (!(rule.every > 1 && rule.n % rule.every)) { stopAt(h); return; } }
  const c = p2.cogs[h.cog], L = c && map && hereOf(c); if (L) skip = { cog: h.cog, addr: L.addr };      // (on it goes, as Continue goes on from a stop)
  tick();
}
// the run stops for h: { cog, why, ctx, rule, err }
// ── THE WRITE-WATCH (v263; src/p2sim.js: wwSet / onWW) ── the page's list: [{ id, space: 'hub' | 'reg' | 'lut', addr, len, unit, cog (reg / lut: whose RAM),
// cogs (hub: a mask of the cogs whose writes count), value, mask (null: any value / all bits), every, stop }]. A write that counts is kept in wwSeen (the
// newest first, 12) with the cog that wrote and where its instruction is in the source; one of a watch that stops ends the run after that instruction.
// (Rule 18: while a step of one cog is under way another cog's watched write is listed and that cog runs on, as at a breakpoint.)
let wwList = [], wwSeen = [], wwMarks = [];      // (wwMarks: the simulator's write count at each stop - an entry's "N stops ago" is the marks at or after it)
function setWrites(list) { wwList = (list || []).map(w => ({ ...w, n: 0 })); if (p2) { p2.onWW = wwCome; p2.wwLog = true; p2.wwSet(wwList); } }
function wwWhere(c) {
  if (!map || c.inDebug) return null;
  const pc = c.wwPc, src = pc < 0x200 ? c.regSrc[pc] : pc < 0x400 ? c.lutSrc[pc - 0x200] : pc; let i = src >= 0 ? siteOf(src) : -1;
  if (i < 0 && c.bcAddr >= 0) i = siteOf(c.bcAddr);
  return i >= 0 ? { file: map.files[map.file[i]], line: map.line[i] } : null;
}
function wwCome(w, c, addr, was, now) {
  if (w.space === 'hub' && !(w.cogs >> c.id & 1)) return false;
  if (w.value !== null && w.value !== undefined) { const m = w.mask === null || w.mask === undefined ? 0xFFFFFFFF : w.mask; if (((now ^ w.value) & m) !== 0) return false; }
  w.n++; if (w.every > 1 && w.n % w.every) return false;
  const stops = !!w.stop && (running || !!step) && !(step && step.cog !== c.id);
  const e = { id: w.id, space: w.space, own: w.space === 'hub' ? null : w.cog, cog: c.id, addr, was: was >>> 0, now: now >>> 0, loc: wwWhere(c), stop: stops, n: w.n, seq: ++p2.wwSeq, clock: p2.now };
  wwSeen.unshift(e); if (wwSeen.length > 12) wwSeen.pop();
  if (!stops) return false;
  hit = { cog: c.id, why: 'write', write: e }; return true;
}
function wwMark() { if (!p2) return; wwMarks.push(p2.wwSeq); if (wwMarks.length > 200) wwMarks.shift(); }
function wwAgo(seq) { let n = 0; for (let i = wwMarks.length - 1; i >= 0 && wwMarks[i] >= seq; i--) n++; return Math.max(0, n - 1); }
function wwState(c) { return { seen: wwSeen.map(e => ({ ...e, ago: wwAgo(e.seq) })), hub: Array.from(c.hwS, (q, k) => q ? { addr: c.hwA[k], was: c.hwW[k], now: c.hwN[k], seq: q, ago: wwAgo(q) } : null).filter(Boolean).sort((x, y) => y.seq - x.seq) }; }
function stopAt(h) {
  wwMark();
  running = false; step = null; arm(); simGoal = p2.seconds(); solving = { cog: h.cog, solved: !!h.solved };
  stopCtx = { cog: h.cog, ctx: h.ctx || 'src' };              // (where the next step starts from: v142)
  const r = h.rule;
  const others = stepOthers & ~(1 << h.cog); stepOthers = 0;
  snapshot({ debug: { ...debugState(h.cog), why: h.why, others, ...(h.write ? { write: { ...h.write, ago: 0 } } : {}), ...(r ? { bp: { pass: r.n, every: r.every, when: r.when, err: h.err } } : {}) } });
}
function peekSnap() {
  noteVbases();
  const where = L => L && { kind: L.kind, file: map.files[map.file[L.site]], line: map.line[L.site] };
  const hub = p2.hub.slice();
  // a cog inside the DEBUG ISR shows its program's registers, PC and flags as they were when it went in
  const cogs = p2.cogs.map(c => { const R = p2.userRegs(c), inD = c.inDebug && c.dbgRegs;
    return { id: c.id, on: c.running, pc: p2.userPc(c), c: inD ? c.dbgRet >>> 31 : flagC(c), z: inD ? (c.dbgRet >>> 30) & 1 : flagZ(c), regs: withPend(c, Int32Array.from(R)), lut: Int32Array.from(c.lut),
    regSrc: Array.from(c.regSrc), lutSrc: Array.from(c.lutSrc), loc: c.running && map ? where(hereOf(c)) : null,
    pbase: R[PBASE] >>> 0, vbase: R[VBASE] >>> 0, dbase: R[DBASE] >>> 0, inDebug: !!c.inDebug, calls: c.running && map ? spinCalls(c, hereOf(c)) : null }; });
  const vb = {}; for (const f in vbaseOf) vb[f] = [...vbaseOf[f]];
  return { running, hub, cogs, ins: [p2.inPort(0, p2.now), p2.inPort(1, p2.now)], vbaseOf: vb, clock: p2.now /* (v227) the Values mode tells a step from a second look by it */ };
}

// profiling: clocks per source line (the debugger's map), sent with each state report
let profT0 = 0, profEnt = null;
// (v260-pre5; rogloh, Parallax forum, 22 Dec 2026: "another small number which keeps the total counts for each method being entered") THE
// TIMES A SPIN2 METHOD WAS ENTERED: a cog's bytecode fetch with a higher frame base (DBASE) than at its fetch before is the first bytecode
// of a method just called (a call makes a frame above the caller's; a return, a jump and the next bytecode do not), and a cog's first fetch
// is the method it was started on. Counted at the statement that starts there (key: file * 1e6 + line, as the lines'), so a method's count
// is its lines' counts together. A recursion counts each call; a REPEAT coming round to the method's first line does not.
function setProfiling(on) {
  if (!p2) return;
  p2.prof = on ? new Map() : null; profT0 = p2.now; profEnt = on ? new Map() : null; for (const c of p2.cogs) { c.profB = c.bcAddr; c.profD = c.bcAddr < 0 ? undefined : Infinity; }      // (a cog under way: its next call counts, not the bytecode it is in)
  // (v247) a hit: the cog has come to the line - a Spin2 line at its first bytecode (the interpreter's many instructions
  // for it are one hit, and coming back into the line from a method it called is none), an assembly line at each run of it
  p2.profKey = c => { if (!map) return -1;
    { const b = c.bcAddr; if (b < 0) { c.profB = -1; c.profD = undefined; } else if (b !== c.profB) { const db = c.reg[DBASE] >>> 0;
        if (!(db <= c.profD)) { const i = siteOf(b); if (i >= 0 && map.addr[i] === b) { const k = keyOf(i); profEnt.set(k, (profEnt.get(k) || 0) + 1); } }
        c.profB = b; c.profD = db; } }
    const L = hereOf(c); if (!L) { c.profA = -1; return -1; }
    if (L.kind === 'pasm') p2.profHit = 1; else if (L.addr !== c.profA && L.addr === map.addr[L.site]) p2.profHit = 1;
    c.profA = L.addr; return keyOf(L.site); };
}
function profileReport() {
  if (!p2 || !p2.prof || !map) return null;
  const lines = [];
  for (const [k, e] of p2.prof) if (k >= 0) lines.push([map.files[Math.floor(k / 1e6)], k % 1e6, e[0], e[1], e[2], e[3] || 0]);
  const other = p2.prof.get(-1), dbg = p2.prof.get(-2);
  const entries = []; if (profEnt) for (const [k, n] of profEnt) entries.push([map.files[Math.floor(k / 1e6)], k % 1e6, n]);
  return { span: p2.now - profT0, freq: p2.freq, lines, entries, other: other ? other[0] : 0, debug: dbg ? dbg[0] : 0 };
}
// ── VGA monitor: builds frames from the pins: R, G, B DAC levels (or digital pins) between H sync pulses, lines
// between V sync pulses. Each line (sync to sync, blanking included) is sampled to MON_W columns; a frame is sent
// when V sync comes. Sync polarity is found from the pulses themselves (the shorter state is the pulse).
const MON_W = 800;
// several monitors at once: the ones set up by hand (Monitor…) and the ones found by themselves (a cog's colour-space
// converter driving VGA or component video); each keeps its own state. The functions below work on `mon`, which
// monFeed points at each monitor in turn. HDMI has its own decoder per cog (hdPix).
let mons = [], mon = null, monLogAt = 0, monDacAt = 0;
function monMake(cfg) {
  return { cfg, lv: [0, 0, 0], segs: [], lineStart: null, lines: [], last: { h: null, v: null }, dur: { h: [0, 0], v: [0, 0] }, since: { h: 0, v: 0 }, frames: 0, vsyncs: 0, max: 1 };
}
// the monitors set up by hand: [{ id, kind: 'vga' | 'ypbpr', r, g, b, h, v, digital } or { y, pb, pr }]
function monStart(list) {
  if (list && !Array.isArray(list)) list = [list];
  mons = mons.filter(m => m.cfg.auto).concat((list || []).map((c, i) => monMake({ id: c.id || 'hand' + i, ...c })));
  if (p2) { monLogAt = p2.log.length; monDacAt = p2.dacTotal || 0; }
}
const monPins = c => [c.r, c.g, c.b, c.h, c.v, c.y, c.pb, c.pr, c.pin].filter(p => p !== undefined);
const monTitle = c => c.kind === 'composite' ? `${(c.std || 'auto') === 'auto' ? 'Composite' : c.std.toUpperCase()} monitor  (P${c.pin}, composite)` : (c.kind === 'ypbpr' ? `Component monitor  (Y P${c.y} Pb P${c.pb} Pr P${c.pr})` : `VGA monitor  (H P${c.h} V P${c.v}, R G B P${c.r} P${c.g} P${c.b})`) + (c.auto ? ', found by itself' : '');
function monLevel(e, pin) { const w = pin >> 5, b = pin & 31; return ((w ? e.o1 : e.o0) >>> b) & 1; }
function monFeed() {
  if (!p2) return;
  if (!mons.length) { monLogAt = p2.log.length; monDacAt = p2.dacTotal || 0; return; }
  // digital changes from the pin log and DAC levels since the last time, for every monitor
  const log = [], dac = [];
  for (let i = Math.min(monLogAt, p2.log.length); i < p2.log.length; i++) log.push([p2.log[i].t, 'L', p2.log[i]]);
  monLogAt = p2.log.length;
  if (p2.dacLog) {
    const total = p2.dacTotal || 0, n = Math.min(p2.dacLog.length, total - monDacAt);
    for (let i = p2.dacLog.length - n; i < p2.dacLog.length; i++) dac.push(p2.dacLog[i]);
    monDacAt = total;
  }
  for (const m of mons) {
    if (m.cfg.kind === 'composite') {                         // composite by hand: from the converter's samples if the pin shows one, else from the pin
      if (cpCogOf(m.cfg.pin) >= 0) continue;
      if (!m.cp) m.cp = cpMake(null, m.cfg.pin);
      cpPinFeed(m.cp, dac);
      continue;
    }
    mon = m; monRun(m.cfg, log, dac);
  }
  mon = null;
}
// A VGA / component monitor on a pin the colour-space converter drives in NTSC / PAL mode sees luma plus the chroma
// subcarrier, which moves every clock: such a channel's segment carries { cog, w, ch } and monLine takes its level
// at each pixel's clock from cscComposite (the word's level CSC_DLY clocks after it went in, at the NCO phase then)
function monChroma(k, e) { mon.cx = mon.cx || [null, null, null]; mon.cx[k] = e.lo !== undefined && e.w !== undefined ? { cog: e.cog, w: e.w, ch: e.pin & 3 } : null; }
function monSeg(sg) { if (mon.cx && (mon.cx[0] || mon.cx[1] || mon.cx[2])) sg.cx = mon.cx.slice(); mon.segs.push(sg); }
function monCompLevel(x, t) {
  const c = p2.cogs[x.cog], mode = ((c.cmod || 0) >>> 5) & 3; if (mode < 2) return null;
  const tin = Math.floor(t) - CSC_DLY, r = P2Sim.cscComposite(x.w, c.cy >>> 0, c.ci >>> 0, c.cq >>> 0, c.cmod, P2Sim.cscPhase(c, tin + CSC_PH));
  return mode === 3 || x.ch >= 2 ? r.fyc : x.ch === 1 ? r.fiq : r.fys;
}
function monRun(c, log, dac) {
  const pins = new Set(monPins(c)), items = log.slice();
  for (const e of dac) if (pins.has(e.pin)) items.push([e.t, 'D', e]);
  items.sort((x, y) => x[0] - y[0]);
  for (const [t, kind, e] of items) {
    if (kind === 'D' && c.kind === 'ypbpr') {
      if (Number.isNaN(e.v) || e.v < 0) continue;            // (not a DAC pin yet)
      const v = e.v, k = e.pin === c.y ? 0 : e.pin === c.pb ? 1 : 2;
      if (k === 0) ypbprSync(v, t);                         // (before the new level: black is read from the old one)
      else { mon.was = mon.was || [0, 0, 0, 0, 0, 0]; mon.was[k] = mon.lv[k]; mon.was[k + 3] = t; }   // (Pb / Pr just before a change at the same clock)
      mon.lv[k] = v; monChroma(k, e);
      if (mon.inSync && k === 0 && !mon.yLow && mon.cal && Math.abs(v - mon.cal.black) <= 3) mon.inSync = false;   // (back at black: the sync, both halves of it, is over)
      monSeg([t, mon.lv[0], mon.lv[1], mon.lv[2], mon.inSync ? 1 : 0]);
      continue;
    }
    if (kind === 'L' && c.kind === 'ypbpr') continue;
    if (kind === 'D') {
      const v = Number.isNaN(e.v) ? 0 : Math.max(0, e.v);
      if (e.pin === c.h || e.pin === c.v) { monSync(e.pin === c.h ? 'h' : 'v', v >= 128 ? 1 : 0, t); continue; }   // a sync on a DAC pin (VGA from the colour-space converter)
      const k = e.pin === c.r ? 0 : e.pin === c.g ? 1 : 2;
      mon.lv[k] = v; monChroma(k, e); mon.max = Math.max(mon.max, e.hi !== undefined ? Math.max(v, e.hi) : v); monSeg([t, mon.lv[0], mon.lv[1], mon.lv[2]]); continue;
    }
    for (const [k, i] of [[c.r, 0], [c.g, 1], [c.b, 2]]) if (c.digital) { const v = monLevel(e, k) * 255; if (v !== mon.lv[i]) { mon.lv[i] = v; monSeg([t, mon.lv[0], mon.lv[1], mon.lv[2]]); } }
    for (const s of ['h', 'v']) if (!isDacPin(c[s])) monSync(s, monLevel(e, c[s]), t);
  }
  if (mon.segs.length > 200000) mon.segs.splice(0, mon.segs.length - 100000);
}
const isDacPin = p => ((p2.smart[p].mode >>> 18) & 7) === 5;
// component video (Y, Pb, Pr, sync on Y): the sync tip is the lowest Y level; Y going below it + 16 is a sync pulse.
// A short one starts a line; a broad one (over a fifth of a line) is vertical sync, and the first of a run ends the
// frame. Black and the Pb / Pr zero levels are read just before each line's sync; the sync depth sets the scale
// (sync : picture = 0.3 : 0.7, as the standard), and BT.709 turns Y'PbPr into R'G'B'.
function ypbprSync(v, t) {
  const m = mon;
  m.ymin = m.ymin === undefined ? v : Math.min(m.ymin, v);
  const low = v < m.ymin + 16;
  if (low === !!m.yLow) return;
  m.yLow = low;
  if (low) {
    const before = k => m.was && m.was[k + 3] === t ? m.was[k] : m.lv[k];      // (the sync level reaches Pb / Pr at the same clock)
    m.lowAt = t; m.inSync = true; m.cal = { black: m.lv[0] >= m.ymin + 16 ? m.lv[0] : (m.cal ? m.cal.black : m.lv[0]), pb: before(1), pr: before(2) };
    return;
  }
  const d = t - m.lowAt;
  if (m.lineT && d > m.lineT * 0.2) { m.broad = true; if (!m.inV) { m.inV = true; monFrame(m.lowAt); } return; }
  if (m.lastFall !== undefined) { const lt = m.lowAt - m.lastFall; if (lt > 0) m.lineT = m.lineT ? (m.lineT * 7 + lt) / 8 : lt; }
  m.lastFall = m.lowAt;
  if (!m.broad) m.inV = false;
  m.broad = false;
  if (m.cal) m.calLine = m.cal;
  monLine(m.lowAt);
}
function ypbprToRgb() {
  const c = mon.calLine || mon.cal || { black: 80, pb: 128, pr: 128 }, depth = Math.max(4, c.black - (mon.ymin ?? 0)), u = depth * 7 / 3;
  return (y, pb, pr) => {
    if (y < c.black - depth / 2) return [0, 0, 0];
    const Y = (y - c.black) / u, Pb = (pb - c.pb) / u, Pr = (pr - c.pr) / u;
    return [Y + 1.5748 * Pr, Y - 0.1873 * Pb - 0.4681 * Pr, Y + 1.8556 * Pb].map(x => Math.max(0, Math.min(255, Math.round(x * 255))));
  };
}
function monSync(s, v, t) {
  if (v === mon.last[s]) return;
  const prev = mon.last[s]; mon.last[s] = v;
  if (prev === null) { mon.since[s] = t; return; }
  mon.dur[s][prev] = t - mon.since[s]; mon.since[s] = t;
  // the pulse is the state that lasts less; a change into it is a sync
  const pulse = mon.dur[s][0] && mon.dur[s][1] ? (mon.dur[s][0] < mon.dur[s][1] ? 0 : 1) : 0;
  if (v !== pulse) return;
  if (s === 'h') monLine(t); else monFrame(t);
}
// no monitor set up, and a cog's colour-space converter is in VGA mode (SETCMOD %01_xxxx) feeding four DAC pins
// (cog DAC channel mode, pins n..n+3 with n & 3 = 0): watch them as VGA, H sync on n, B G R on n+1..n+3, V sync on
// n+4 (the A/V board's layout)
function monAuto() {
  if (!p2) return;
  const handPins = new Set(mons.filter(m => !m.cfg.auto).flatMap(m => monPins(m.cfg)));
  const want = [];
  for (const c of p2.cogs) {
    if (!c.running || ((c.cmod || 0) >>> 5 & 3) !== 1) continue;
    const onCog = p => { const m = p2.smart[p].mode >>> 0; return ((m >>> 18) & 7) === 5 && ((m >>> 6) & 3) === 1 && ((m >>> 8) & 15) === c.id; };
    const cpp = c.xfrq ? 2 ** 31 / c.xfrq : 0;
    for (let n = 0; n < 64; n += 4) {
      let cfg = null;
      if (onCog(n)) cfg = { id: `auto${c.id}`, h: n, b: n + 1, g: n + 2, r: n + 3, v: (n + 4) & 63, digital: false };   // channel 0 on a pin: VGA, with its sync
      else if (onCog(n + 1) && onCog(n + 2) && onCog(n + 3) && (c.cmod & 14)) cfg = { id: `auto${c.id}`, kind: 'ypbpr', y: n + 3, pb: n + 2, pr: n + 1 };   // channels 1-3 with sync added: Y Pb Pr
      if (!cfg) continue;
      if (!monPins(cfg).some(p => handPins.has(p))) want.push({ ...cfg, auto: true, cpp });
      break;
    }
  }
  const key = c => JSON.stringify(c);
  const keep = mons.filter(m => !m.cfg.auto || want.some(w => key(w) === key(m.cfg)));
  for (const w of want) if (!keep.some(m => key(m.cfg) === key(w))) keep.push(monMake(w));
  mons = keep;
}
// clocks per pixel: the streamer's sample period (2^31 / SETXFRQ) of the cog making the picture, if one is running
function monCpp() {
  if (mon.cfg.cpp) return mon.cfg.cpp;
  for (const c of p2.cogs) if (c.running && c.xfrq && ((c.cmod || 0) >>> 5 & 3)) return 2 ** 31 / c.xfrq;
  for (const c of p2.cogs) if (c.running && c.stream && c.xfrq) return 2 ** 31 / c.xfrq;
  return 0;
}
function monLine(t) {
  if (mon.lineStart !== null && mon.lines.length < 1300) {
    const t0 = mon.lineStart, span = t - t0, cpp = monCpp();
    const MW = cpp ? Math.max(16, Math.min(4096, Math.round(span / cpp))) : MON_W, row = new Uint8ClampedArray(MW * 3);
    const yc = mon.cfg.kind === 'ypbpr' ? ypbprToRgb() : null;
    let k = 0; const segs = mon.segs; let cur = mon.lineColor || [0, 0, 0], cx = mon.lineCx || null;
    while (k < segs.length && segs[k][0] <= t0) { cur = segs[k].slice(1); cx = segs[k].cx || null; k++; }
    for (let x = 0; x < MW; x++) {
      const tx = t0 + (x + 0.5) * span / MW;
      while (k < segs.length && segs[k][0] <= tx) { cur = segs[k].slice(1); cx = segs[k].cx || null; k++; }
      if (cx) { cur = cur.slice(); for (let i = 0; i < 3; i++) if (cx[i]) { const v = monCompLevel(cx[i], tx); if (v !== null) cur[i] = v; } }
      if (yc) { const [r, g, b] = cur[3] ? [0, 0, 0] : yc(cur[0], cur[1], cur[2]); row[x * 3] = r; row[x * 3 + 1] = g; row[x * 3 + 2] = b; }   // (sync pulses show black)
      else { row[x * 3] = cur[0]; row[x * 3 + 1] = cur[1]; row[x * 3 + 2] = cur[2]; }
    }
    mon.lines.push(row);
    mon.lineColor = [mon.lv[0], mon.lv[1], mon.lv[2]]; mon.lineCx = mon.cx && (mon.cx[0] || mon.cx[1] || mon.cx[2]) ? mon.cx.slice() : null;
    let j = 0; while (j < segs.length && segs[j][0] <= t) j++; mon.segs = segs.slice(Math.max(0, j - 1));
  }
  mon.lineStart = t;
}
// ── HDMI: a cog whose streamer is in HDMI mode (SETCMOD D[8]) hands each sample here (P2.hdmiSink). Raw TMDS
// samples (bit 1 set) carry the control symbols: blue's C0 / C1 are H and V sync. Other samples are pixels
// (R, G, B in bits 31:8). Lines are the pixels between H sync pulses, frames the lines between V sync pulses
// (the pulse is the shorter state); blanking has no pixels, so a frame is just the picture.
let hd = null;
const TMDS_CTL = { 0x354: 0, 0x0AB: 1, 0x154: 2, 0x2AB: 3 };
// the recent HDMI samples (a ring of the last 2^18, a few ms), each with its three 10-bit TMDS symbols as the
// encoder makes them (cog_xfr_hdmi_tmds.sv: 8b/10b with DC balance, or raw symbols), so the trace can draw the
// pins' bits for a short window on request (hdBits) without logging every pin edge
const HR = 1 << 18, HRM = HR - 1;
let hr = null;
const TMDS8 = (() => {                     // per byte: [xnr, m (8 bits), bal_m (4-bit signed)]
  const t = [];
  for (let v = 0; v < 256; v++) {
    let ones = 0; for (let i = 0; i < 8; i++) ones += (v >> i) & 1;
    const xnr = ones > 4 || (ones === 4 && !(v & 1)) ? 1 : 0;
    let m = v & 1; for (let i = 1; i < 8; i++) { const prev = (m >> (i - 1)) & 1, b = (v >> i) & 1; m |= (xnr ? 1 - (prev ^ b) : prev ^ b) << i; }
    let n = 0; for (let i = 0; i < 8; i++) n += (m >> i) & 1;
    t.push([xnr, m, (n - 4) & 15]);
  }
  return t;
})();
function tmdsSym(v8, bal, ch) {            // → symbol; bal[ch] updated
  const [xnr, m, bm] = TMDS8[v8], b = bal[ch];
  const zero = b === 0 || bm === 0, sign = (b >> 3) === (bm >> 3) ? 1 : 0;
  const inv = zero ? xnr : sign;
  const add = zero ? (xnr ? -bm : bm) : (sign ? -bm + (xnr ? 0 : 1) : bm - (xnr ? 1 : 0));
  bal[ch] = (b + add) & 15;
  return (inv << 9) | ((xnr ? 0 : 1) << 8) | ((inv ? 0xFF : 0) ^ m);
}
function hrPush(t, c, d, rol) {
  const st = hr.enc[c.id] || (hr.enc[c.id] = [0, 0, 0]);
  let sym;
  if (d & 2) { sym = (((d >>> 22) & 0x3FF) | (((d >>> 12) & 0x3FF) << 10) | (((d >>> 2) & 0x3FF) << 20)) >>> 0; st[0] = st[1] = st[2] = 0; }
  else sym = (tmdsSym((d >>> 24) & 255, st, 0) | (tmdsSym((d >>> 16) & 255, st, 1) << 10) | (tmdsSym((d >>> 8) & 255, st, 2) << 20)) >>> 0;
  const i = hr.w; hr.w = (hr.w + 1) & HRM; if (hr.n < HR) hr.n++;
  hr.clk[i] = t; hr.sec[i] = p2.seconds(t); hr.sym[i] = sym; hr.pin[i] = (rol & 63) | ((c.hdmiRev ? 1 : 0) << 6);
}
const hrAt = k => (hr.w - hr.n + k) & HRM;          // k-th oldest
// the HDMI pins' levels from `from` to `to` (seconds): { groups: [{ base, rev }], pins: { P: [initial, t1, t2, …] } } (toggle
// times), or { wide: true } past maxClocks. Each sample's bits start HD_DLY clocks after it (capture, then the
// output register), LSB first, one per clock; the clock pair is high for bits 0-4.
const HD_DLY = 2;
function hdBits(from, to, maxClocks = 40000) {
  if (!hr || !hr.n) return { none: true };
  let lo = 0, hi = hr.n - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (hr.sec[hrAt(m)] <= from) lo = m; else hi = m - 1; }
  const spc = 1 / p2.freq, out = {}, groups = new Map(), refClk = hr.clk[hrAt(lo)], refSec = hr.sec[hrAt(lo)];   // (times from clock counts: no rounding steps)
  let clocks = 0;
  for (let k = lo; k < hr.n; k++) {
    const i = hrAt(k), t0 = hr.clk[i] + HD_DLY, s0 = refSec + (t0 - refClk) * spc;
    if (s0 > to) break;
    const next = k + 1 < hr.n ? hr.clk[hrAt(k + 1)] + HD_DLY : Math.min(t0 + 10, p2.now);
    const sym = hr.sym[i], base = hr.pin[i] & 63, rev = hr.pin[i] >> 6;
    groups.set(base, rev);
    const r = sym & 0x3FF, g = (sym >>> 10) & 0x3FF, b = (sym >>> 20) & 0x3FF;
    for (let c = 0; c < next - t0; c++) {
      const tc = s0 + c * spc; if (tc > to) break;
      if (++clocks > maxClocks) return { wide: true };
      const cnt = c & 15, bit = v => cnt < 10 ? (v >> cnt) & 1 : 0;
      const red = bit(r), grn = bit(g), blu = bit(b), tic = cnt < 5 ? 1 : 0;
      const lv = rev ? [red, 1 - red, grn, 1 - grn, blu, 1 - blu, tic, 1 - tic] : [1 - tic, tic, 1 - blu, blu, 1 - grn, grn, 1 - red, red];
      for (let j = 0; j < 8; j++) {
        const P = base + j, a = out[P] || (out[P] = { init: null, last: null, t: [] }), v = lv[j];
        if (tc < from) { a.last = v; continue; }
        if (a.init === null) { a.init = a.last ?? v; a.last = a.init; }
        if (v !== a.last) { a.t.push(tc); a.last = v; }
      }
    }
  }
  const pins = {}; for (const P in out) pins[P] = [out[P].init ?? out[P].last ?? 0, ...out[P].t];
  return { groups: [...groups].map(([base, rev]) => ({ base, rev })), pins, from, to };
}
// ── NTSC / PAL: a cog whose colour-space converter makes composite video (SETCMOD %1x_xxxx_x) hands each streamer
// sample here (P2.cscSink). The decoder works like a TV: sync pulses from the signal (from the sync / blank bits:
// those samples are the sync level exactly), and for each line the composite signal at 4 × the colour subcarrier,
// rebuilt bit for bit (P2.cscComposite, with the NCO phase and SETCQ as they were at that clock). Luma is the average
// over a subcarrier cycle; chroma is demodulated against the line's colour burst (NTSC: burst = −U; PAL: ±135°, which
// also gives the line's V switch); levels from the sync depth. Interlaced fields (half-line offset vertical sync) are
// woven into frames.
let cps = [];
// a decoder: from a cog's samples (c), or from a DAC pin's levels (pin, for composite made without the converter)
function cpMake(c, pin) {
  return { cog: c ? c.id : -1, pin, T: [], W: [], Q: [], lineStart: null, lastNormal: null, lineT: 0, inV: false, rows: [], fields: [], frames: 0, delta: null, pulseAt: null, base: 0, lo: Infinity, hi: -Infinity, lpf: 0 };
}
// standards: subcarrier (Hz), and whether it is PAL
const STD = { ntsc: [3579545.45, false], pal: [4433618.75, true], 'pal-m': [3575611.49, true], 'ntsc-4.43': [4433618.75, false] };
// the hand-made composite monitor watching a decoder's pin(s), if any: { id, kind: 'composite', pin, std }
function cpHand(d) {
  for (const m of mons) {
    const c = m.cfg; if (c.kind !== 'composite') continue;
    if (d.pin !== undefined ? c.pin === d.pin : cpCogOf(c.pin) === d.cog) return c;
  }
  return null;
}
function cpCogOf(pin) {                                        // the cog whose converter a DAC pin shows (cog DAC channel mode)
  const m = p2.smart[pin].mode >>> 0;
  if (((m >>> 18) & 7) !== 5 || ((m >>> 6) & 3) !== 1) return -1;
  const id = (m >>> 8) & 15, c = p2.cogs[id];
  return c && ((c.cmod || 0) >>> 5 & 3) >= 2 ? id : -1;
}
// the subcarrier frequency (per clock) and PAL-ness a decoder uses: the standard chosen by hand, else the cog's NCO
// (the converter), else from the line count (pin)
function cpStd(d, c) {
  const h = cpHand(d), std = h && h.std && h.std !== 'auto' ? STD[h.std] : null;
  if (std) return { fsc: std[0] / p2.freq, pal: std[1] };
  if (c) { const fsc = (c.cfrq >>> 0) / 4294967296; return { fsc, pal: fsc * p2.freq > 4e6 }; }
  const pal = (d.fieldLines || 0) > 290;
  return { fsc: (pal ? STD.pal[0] : STD.ntsc[0]) / p2.freq, pal };
}
// composite on a DAC pin (no converter): its levels from the DAC log; a sync is the level below 15% of its range
function cpPinFeed(d, dac) {
  for (const e of dac) {
    if (e.pin !== d.pin || Number.isNaN(e.v) || e.v < 0) continue;
    const v = e.v; d.lo = Math.min(d.lo, v); d.hi = Math.max(d.hi, v);
    const thr = d.lo + 0.15 * (d.hi - d.lo), sync = d.hi - d.lo > 20 && v < thr, n = d.T.length, was = !!d.inSync;
    d.T.push(e.t); d.W.push(v); d.Q.push(0); d.inSync = sync;
    if (sync && !was) d.pulseAt = e.t;
    if (!sync && was && d.pulseAt !== null) cpPulse(d, null, d.pulseAt, e.t - d.pulseAt);
  }
}
function cpSink(t, c, w) {
  crPush(t, c, w);
  const d = cps[c.id] || (cps[c.id] = cpMake(c));
  // a sync sample (the sync bit, byte 0 bit 1) starts or ends a pulse
  const sync = (w & 2) !== 0, n = d.T.length;
  const was = n ? (d.W[n - 1] & 2) !== 0 : false;
  d.T.push(t); d.W.push(w); d.Q.push(cqAt(c, t));
  if (sync && !was) d.pulseAt = t;
  if (!sync && was && d.pulseAt !== null) cpPulse(d, c, d.pulseAt, t - d.pulseAt);
}
// the recent composite samples (a ring of the last 2^18, about 15 ms at NTSC dot rates), so the trace can draw the
// DAC pins' real waveform, chroma included (compWave), not just the luma levels the pin log holds
const CR = 1 << 18, CRM = CR - 1;
const CSC_DLY = 5, CSC_PH = 2;
let cr = null;
function crPush(t, c, w) {
  if (!cr) cr = { w: 0, n: 0, clk: new Float64Array(CR), sec: new Float64Array(CR), dat: new Uint32Array(CR), q: new Uint32Array(CR), cog: new Uint8Array(CR) };
  const i = cr.w; cr.w = (cr.w + 1) & CRM; if (cr.n < CR) cr.n++;
  cr.clk[i] = t; cr.sec[i] = p2.seconds(t); cr.dat[i] = w; cr.q[i] = cqAt(c, t); cr.cog[i] = c.id;
}
const crAt = k => (cr.w - cr.n + k) & CRM;
// the converter going off and on (P2.cscSwitch), per cog, oldest first: { t, on, out }. Off, the pins show dac_in (the
// DAC log's levels, so compWave leaves those clocks out); on again, the first CSC_DLY clocks are the levels the held
// registers give (out: the dac words, exact), and the word going in then is a sample like the streamer's
let cscEv = [];
function cscSwitch(t, c, on, out, word) {
  const l = cscEv[c.id] || (cscEv[c.id] = []);
  l.push({ t, on, out }); if (l.length > 64) l.splice(0, 32);
  if (on && ((c.cmod >>> 5) & 3) >= 2) cpSink(t, c, word);
}
// the cog's last switch at or before clock t (null: none)
function cscEvAt(cog, t) { const l = cscEv[cog]; if (!l) return null; for (let i = l.length - 1; i >= 0; i--) if (l[i].t <= t) return l[i]; return null; }
// the trace's window while running (span in seconds, pixel columns; null: no composite pin shown): each state report
// carries the waveform for the window ending at its own time, so the two always line up (a separate request answered
// a slice later drew the waveform where it was a slice ago, off to the left)
let compTrace = null;
let srcTrace = null;      // { span, cols }: the trace wants the analog sources' waveforms for its window (p2.srcWave)
let pinRowsWant = null;   // { pins, span, cols }: pins the trace shows as OUT / pin voltage / IN rows (p2.pinRows)
// the DAC pins that show a cog's composite output: { pin: [cog, channel] }
function compPins() {
  const out = {};
  for (let p = 0; p < 64; p++) {
    const m = p2.smart[p].mode >>> 0;
    if (((m >>> 18) & 7) !== 5 || ((m >>> 6) & 3) !== 1 || ((m >>> 1) & 31)) continue;
    const c = p2.cogs[(m >>> 8) & 15]; if (c && ((c.cmod >>> 5) & 3) >= 2) out[p] = [c.id, p & 3];
  }
  return out;
}
// the composite DAC pins' levels (0..255) from `from` to `to` (seconds) in `cols` columns: { pins: { P: [mn[], mx[]] } }.
// Narrow columns take the level at every clock (cscComposite with the NCO phase there); wide ones take each sample's
// luma plus its chroma's swing (the extremes over 16 phases)
function compWave(from, to, cols) {
  const P = compPins(), list = Object.keys(P).map(Number);
  if (!cr || !cr.n || !list.length) return { none: true };
  const first = cr.sec[crAt(0)];
  let last = cr.sec[crAt(cr.n - 1)];                            // (and the held clocks after a switch on)
  for (const l of cscEv) if (l) for (const ev of l) if (ev.on) last = Math.max(last, p2.seconds(ev.t + CSC_DLY - 1));
  if (to < first) return { none: true };
  cols = Math.max(1, Math.min(4000, cols | 0));
  const f = p2.freq, out = {}, swing = new Map();
  const val = (p, w, q, ph) => {
    const [cog, ch] = P[p], c = p2.cogs[cog], r = P2Sim.cscComposite(w, c.cy >>> 0, c.ci >>> 0, q, c.cmod, ph);
    return ((c.cmod >>> 5) & 3) === 3 || ch >= 2 ? r.fyc : ch === 1 ? r.fiq : r.fys;
  };
  const range = (p, w, q) => {
    const k = p + ':' + w + ':' + q; let r = swing.get(k);
    if (!r) { let a = 255, b = 0; for (let j = 0; j < 16; j++) { const v = val(p, w, q, (j << 28) >>> 0); if (v < a) a = v; if (v > b) b = v; } swing.set(k, r = [a, b]); }
    return r;
  };
  // the sample in force at time s (seconds): its index (k-th oldest), or -1 before the ring
  const at = s => { let lo = 0, hi = cr.n - 1; if (cr.sec[crAt(0)] > s) return -1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (cr.sec[crAt(m)] <= s) lo = m; else hi = m - 1; } return lo; };
  for (const p of list) {
    const cog = P[p][0], mn = new Array(cols).fill(null), mx = new Array(cols).fill(null);
    for (let x = 0; x < cols; x++) {
      const s0 = from + (to - from) * x / cols, s1 = from + (to - from) * (x + 1) / cols;
      if (s1 <= first || s0 > last) continue;
      let k = at(Math.max(s0, first)); if (k < 0) continue;
      let a = Infinity, b = -Infinity;
      // clocks from seconds through a sample's own pair (seconds don't scale from clock 0: the clock may have changed)
      const ri = crAt(k), c0r = cr.clk[ri] + (Math.max(s0, first) - cr.sec[ri]) * f, c1r = cr.clk[ri] + (s1 - cr.sec[ri]) * f;
      let c0 = Math.ceil(c0r), c1 = Math.floor(c1r);
      if (c1 < c0) c0 = c1 = Math.round((c0r + c1r) / 2);            // (a column narrower than a clock: the clock nearest its middle)
      if (c1 - c0 <= 64) {
        // the converter's pipeline (cog_csc_mod.sv): a word's level reaches the DAC CSC_DLY clocks after it goes in
        // (products, sums, [14:7], alignment, the output register), rotated by the phase register as it was when its
        // sums were made (CSC_PH clocks in)
        if (k > 0 && cr.clk[crAt(k)] > c0 - CSC_DLY) k = Math.max(0, k - 2);
        for (let t = Math.max(c0, cr.clk[crAt(0)]); t <= c1; t++) {
          const ev = cscEvAt(cog, t);
          if (ev && !ev.on) continue;                            // (off: the pins show dac_in, the luma line has it)
          if (ev && t < ev.t + CSC_DLY) { const v = (ev.out[t - ev.t] >>> (8 * P[p][1])) & 255; if (v < a) a = v; if (v > b) b = v; continue; }
          const tin = t - CSC_DLY;
          while (k + 1 < cr.n && cr.clk[crAt(k + 1)] <= tin) k++;
          const i = crAt(k); if (cr.cog[i] !== cog || cr.clk[i] > tin) continue;
          const v = val(p, cr.dat[i], cr.q[i], P2Sim.cscPhase(p2.cogs[cog], tin + CSC_PH)); if (v < a) a = v; if (v > b) b = v;
        }
      } else {
        const ev0 = cscEvAt(cog, c0);
        if (ev0 && !ev0.on && cr.clk[crAt(k)] < c0) k++;            // (the sample in force went in before the converter went off)
        for (const ev of cscEv[cog] || []) if (ev.on && ev.t + CSC_DLY > c0 && ev.t <= c1)
          for (let j = 0; j < CSC_DLY; j++) if (ev.t + j >= c0 && ev.t + j <= c1) { const v = (ev.out[j] >>> (8 * P[p][1])) & 255; if (v < a) a = v; if (v > b) b = v; }
        for (; k < cr.n; k++) {
          const i = crAt(k); if (cr.sec[i] >= s1 && a <= b) break; if (cr.sec[i] >= s1) break;
          if (cr.cog[i] !== cog) continue;
          const [u, v] = range(p, cr.dat[i], cr.q[i]); if (u < a) a = u; if (v > b) b = v;
        }
      }
      if (a <= b) { mn[x] = a; mx[x] = b; }
    }
    out[p] = [mn, mx];
  }
  return { pins: out, from, to, cols };
}
function cqAt(c, t) {
  const h = c.cqHist; if (!h || !h.length) return c.cq >>> 0;
  let i = h.length - 1; while (i > 0 && h[i][0] > t) i--;
  return h[i][0] <= t ? h[i][1] : (c.cq >>> 0);
}
function cpPulse(d, c, t, len) {
  const us = len / p2.freq * 1e6;
  if (us >= 3 && us <= 6.5) {                                 // a line's H sync
    if (d.inV) { d.inV = false; d.rows = []; d.lineStart = t; }   // (a field starts)
    else {
      if (d.lineStart !== null) { const lt = t - d.lineStart; if (lt > 0 && (!d.lineT || Math.abs(lt - d.lineT) < d.lineT * 0.1)) { if (!d.rows.length) d.fpos = d.vAt != null && d.lineT ? (d.lineStart - d.vAt) / d.lineT : null; d.rows.push(cpLine(d, c, d.lineStart, t)); d.lineT = d.lineT ? (d.lineT * 7 + lt) / 8 : lt; } else if (!d.lineT) d.lineT = lt; }
      d.lineStart = t;
    }
    d.lastNormal = t;
    cpTrim(d, t);
    if (d.rows.length > 700) d.rows.length = 0;
    return;
  }
  if (!d.inV && d.lineT && d.lastNormal !== null) {           // equalizing or broad pulses: vertical sync; the field ends
    d.inV = true; d.ended = d.rows; d.endedPos = d.fpos; d.rows = []; d.lineStart = null; d.vSeen = false;
  }
  // the first broad pulse starts the vertical retrace: a field's place on the screen is how long after it the field's
  // first full line comes (an interlaced pair differs by half a line; the later one is lower). The field that just
  // ended is shown now, with the place measured at its own start
  if (d.inV && !d.vSeen && us > 10) {
    d.vSeen = true;
    if (d.ended) { cpField(d, c, d.endedPos, d.ended); d.ended = null; }
    d.vAt = t;
  }
}
function cpTrim(d, t) {                                        // samples before the line now starting are done with
  let k = 0; while (k < d.T.length - 1 && d.T[k + 1] <= t) k++;
  if (k > 4096) { d.T.splice(0, k); d.W.splice(0, k); d.Q.splice(0, k); }
}
// the composite level for a word: it depends only on the NCO phase's top 8 bits (cscComposite), so each word's 256
// levels are kept (filled as met) while the settings stay the same
function cpLevel(d, c, w, q, ph) {
  const cy = c.cy >>> 0, ci = c.ci >>> 0, cm = c.cmod || 0;
  let T = d.cTab;
  if (!T || T.cy !== cy || T.ci !== ci || T.cm !== cm || T.q !== q || T.map.size > 4096) T = d.cTab = { cy, ci, cm, q, map: new Map() };
  let tab = T.map.get(w);
  if (!tab) { tab = new Int16Array(256).fill(-1); T.map.set(w, tab); }
  const k = ph >>> 24;
  let v = tab[k];
  if (v < 0) v = tab[k] = P2Sim.cscComposite(w, cy, ci, q, cm, ph).fyc;
  return v;
}
// the 5-tap low-pass (½ 1 1 1 ½) / 4 at k, the ends held
function cpLp(a, k, N) { return (a[Math.max(0, k - 2)] * 0.5 + a[Math.max(0, k - 1)] + a[k] + a[Math.min(N - 1, k + 1)] + a[Math.min(N - 1, k + 2)] * 0.5) / 4; }
// one line, t0 (its sync) to t1 (the next sync): RGB at 4 × the subcarrier
function cpLine(d, c, t0, t1) {
  const { fsc, pal } = cpStd(d, c), dt = 1 / (4 * fsc), N = Math.max(16, Math.round((t1 - t0) / dt));
  const s = new Float32Array(N), th = new Float32Array(N), sn = new Float64Array(N), cs = new Float64Array(N);
  let j = 0; while (j < d.T.length - 1 && d.T[j + 1] <= t0) j++;
  const cy = c ? c.cy >>> 0 : 0, ci = c ? c.ci >>> 0 : 0, cm = c ? c.cmod || 0 : 0, f = Math.round(fsc * 4294967296) >>> 0;
  for (let k = 0; k < N; k++) {
    const t = Math.round(t0 + k * dt);
    while (j < d.T.length - 1 && d.T[j + 1] <= t) j++;
    s[k] = c ? cpLevel(d, c, d.W[j], d.Q[j], P2Sim.cscPhase(c, t)) : d.W[j];
    th[k] = (Math.imul(f, t | 0) >>> 0) / 4294967296 * 2 * Math.PI;   // the TV's own oscillator, locked in frequency
    sn[k] = Math.sin(th[k]); cs[k] = Math.cos(th[k]);
  }
  // levels: the sync tip, and blank (the back porch, averaged over the burst)
  const avg = (a, b) => { let x = 0; for (let k = a; k < b; k++) x += s[k]; return x / Math.max(1, b - a); };
  const kb0 = Math.round(N * 0.088), kb1 = Math.round(N * 0.118);
  const tip = avg(Math.round(N * 0.01), Math.round(N * 0.05)), blank = avg(kb0, kb1), depth = Math.max(4, blank - tip);
  // burst phase: chroma = A·sin(θ + α) → <c·sin θ> = A/2 cos α, <c·cos θ> = A/2 sin α
  let bs = 0, bc = 0; for (let k = kb0; k < kb1; k++) { bs += (s[k] - blank) * sn[k]; bc += (s[k] - blank) * cs[k]; }
  const ab = Math.atan2(bc, bs);
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  // levels in volts at the TV: the DAC's full scale (2.0 or 3.3 V) halved by the 75 Ω termination; blank to white is
  // 0.714 V for NTSC (with 7.5 IRE setup) and 0.7 V for PAL. (A sync-depth AGC would do the same for a signal with a
  // standard 0.286 / 0.3 V sync.)
  // the colour killer: a burst much weaker than the standard's (±20 IRE, 0.3 V p-p PAL: about 0.2 of blank to white; Chip's driver makes about 0.12)
  // means no colour, and the picture is shown in grey; a few lines' average, with hysteresis, as a TV does it
  const unit = 255 / (cpFs(c, d.pin) / 2) * (pal ? 0.7 : 0.714), setup = pal ? 0 : 0.075;
  const burst = 2 * Math.hypot(bs, bc) / Math.max(1, kb1 - kb0) / unit;
  d.burst = d.burst === undefined ? burst : d.burst * 0.75 + burst * 0.25;
  if (d.mono === undefined) d.mono = d.burst < 0.03; else if (d.mono ? d.burst > 0.05 : d.burst < 0.03) d.mono = !d.mono;
  const mono = d.mono;
  let delta, vs = 1;
  if (mono) delta = d.delta ?? 0;
  else if (!pal) delta = wrap(ab - Math.PI);
  else {
    const dp = wrap(ab - 3 * Math.PI / 4), dm = wrap(ab - 5 * Math.PI / 4);
    if (d.delta === null || Math.abs(wrap(dp - d.delta)) <= Math.abs(wrap(dm - d.delta))) { delta = dp; vs = 1; } else { delta = dm; vs = -1; }
  }
  if (!mono) d.delta = delta;
  const cd = Math.cos(delta), sd = Math.sin(delta);
  const row = new Uint8ClampedArray(N * 3);
  const us = new Float32Array(N), vc = new Float32Array(N), Y = new Float32Array(N);
  for (let k = 0; k < N; k++) Y[k] = cpLp(s, k, N);
  for (let k = 0; k < N; k++) { const ch = s[k] - Y[k]; us[k] = ch * sn[k]; vc[k] = ch * cs[k]; }
  const kv = Math.round(N * 0.15);                              // (the blanking before the picture shows black)
  for (let k = kv; k < N; k++) {
    const a = 2 * cpLp(us, k, N), b = 2 * cpLp(vc, k, N);     // A cos α, A sin α
    const U = mono ? 0 : (a * cd + b * sd) / unit, V = mono ? 0 : vs * (b * cd - a * sd) / unit;
    const y = ((Y[k] - blank) / unit - setup) / (1 - setup);
    const bmy = U / 0.492, rmy = V / 0.877;
    row[k * 3] = (y + rmy) * 255; row[k * 3 + 1] = (y - 0.509 * rmy - 0.194 * bmy) * 255; row[k * 3 + 2] = (y + bmy) * 255;
  }
  return row;
}
function cpFs(c, pin) {                                       // full scale of the DAC pin(s) (2.0 V or 3.3 V modes)
  if (pin !== undefined) { const m = p2.smart[pin].mode >>> 0; return P2Sim.DAC_FS[(m >>> 16) & 3]; }
  for (let p = 0; p < 64; p++) { const m = p2.smart[p].mode >>> 0; if (((m >>> 18) & 7) === 5 && ((m >>> 6) & 3) === 1 && ((m >>> 8) & 15) === c.id) return P2Sim.DAC_FS[(m >>> 16) & 3]; }
  return 2.0;
}
function cpField(d, c, pos, rows) {
  if (rows.length < 50 || pos == null) return;
  const prev = d.fields[d.fields.length - 1];
  d.fields.push({ rows, pos }); if (d.fields.length > 2) d.fields.shift();
  // interlaced: this field and the one before sit half a line apart (pos, in lines after their vertical retrace)
  const off = prev ? pos - prev.pos : 0, inter = !!prev && Math.abs(off) < 4 && Math.abs(((off % 1) + 1) % 1 - 0.5) < 0.25;
  d.fieldLines = rows.length;
  const hand = cpHand(d), { fsc, pal } = cpStd(d, c);
  const std = hand && hand.std && hand.std !== 'auto' ? hand.std.toUpperCase() : pal ? 'PAL' : 'NTSC';
  let frame;
  if (inter) {                                                 // interlaced: weave the two fields, the later one's lines between the earlier's
    if (off < 0) return;                                       // (a frame once the lower field is done)
    const top = prev.rows, bot = rows, k = Math.floor(off);    // bot[i] lies between top[i + k] and top[i + k + 1]
    frame = []; for (let j = 0; j < Math.max(top.length, bot.length + k); j++) { const a = top[j] || bot[j - k], b = bot[j - k] || top[j]; if (a) frame.push(a); if (b) frame.push(b); }
  } else { frame = []; for (const r of rows) frame.push(r, r); }   // progressive (240p / 288p): each line twice, as a TV draws it
  const W = Math.max(...frame.map(r => r.length / 3)), H = frame.length, img = new Uint8ClampedArray(W * H * 4);
  frame.forEach((r, y) => { const n = r.length / 3; for (let x = 0; x < n; x++) { const o = (y * W + x) * 4; img[o] = r[x * 3]; img[o + 1] = r[x * 3 + 1]; img[o + 2] = r[x * 3 + 2]; img[o + 3] = 255; } });
  d.frames++;
  const where = d.pin !== undefined ? `P${d.pin}` : `cog ${d.cog}`, il = inter ? ', interlaced' : '';
  // the standard's active picture (for Crop): lines start at the H sync's leading edge, at 4 × the subcarrier; a field's
  // rows start at its first full line after the vertical sync (line 10 NTSC, 6 PAL), and the picture at line 21 / 23
  const lineUs = W / (4 * fsc * p2.freq) * 1e6, px = us => Math.round(us / lineUs * W);
  const ax = px(pal ? 10.5 : 9.4), aw = Math.min(W - ax, px(pal ? 52 : 52.66)), ay = Math.min(H - 1, 2 * (pal ? 17 : 11)), ah = Math.max(1, Math.min(H - ay, pal ? 576 : 480));
  postMessage({ type: 'monitor', id: hand ? hand.id : 'comp' + d.cog, title: `${std} monitor  (${where}, composite${il}${hand ? '' : ', found by itself'})`, kind: 'composite', auto: !hand, w: W, h: H, img, frames: d.frames, seconds: p2.seconds(), active: { x: ax, y: ay, w: aw, h: ah } }, [img.buffer]);
}
// (v242) LISTEN: THE ONE RECORDER (BBParts.listenRec, src/bbparts.js - the P1's thread uses the same). Chip, 9 Dec
// 2026: "The Listener module seems like it's full of caveats. Is there a way to generalize its approach for I/O
// pins?" Whatever sets a pin's or a node's voltage hands it over (P2.auSink(key, seconds, volts)): recordPins a plain
// pin's change, flushWaves / auFlush a smart output's (a PWM, an NCO, serial), dacRecord / dacDynFlush a DAC's level,
// bbPush a breadboard node's at each step ("n:NAME"). The recorder adds it up in 1/48000 s boxes, the last 12 s.
// Not in the assistant's private runs nor in a copy of the chip: only this thread's own simulator has the sink.
const AU = typeof BBParts !== 'undefined' && BBParts.listenRec ? BBParts.listenRec() : null;
function auReset() { if (AU) AU.reset(); }
const auSink = AU ? AU.note : null;
// -> { pins: [[key, changes, what]] } (what: 'dac' for a pin that is a DAC now) or, for one (pin: its key),
//    { pin, buf (each box's mean voltage), rate, seconds, changes }
function auAnswer(m) {
  if (!AU || !p2) return { pins: [] };
  if (!running) p2.flushWaves();                  // (the smart outputs up to now)
  if (m.pin == null) return { pins: AU.list().map(([k, n]) => [k, n, typeof k === 'number' && (((p2.smart[k].mode >>> 0) >>> 18) & 7) === 5 ? 'dac' : '']) };
  const key = typeof m.pin === 'string' && !/^\d+$/.test(m.pin) ? m.pin : +m.pin & 63, r = AU.answer(key, m.seconds, p2.seconds());
  return { pin: key, none: r.none, buf: r.buf, rate: r.rate, seconds: r.seconds, changes: r.changes };
}
let hds = [];                              // an HDMI decoder per cog
function hdStart() {
  hr = { clk: new Float64Array(HR), sec: new Float64Array(HR), sym: new Uint32Array(HR), pin: new Uint8Array(HR), w: 0, n: 0, enc: [] };
  hds = []; hd = null; cps = []; cr = null; cscEv = [];
  if (p2) { p2.hdmiSink = hdPix; p2.cscSink = cpSink; p2.cscSwitch = cscSwitch; p2.onLogFull = logFull; p2.auSink = auSink; }
  auReset();
}
const hdMake = () => ({ line: new Uint32Array(4096), n: 0, lines: [], w: 0, last: [null, null], since: [0, 0], dur: [[0, 0], [0, 0]], vs: 0, frames: 0, tl: -1, dt: 10, mis: 0, misAt: 0, misDt: 0, au: auMake() });
function hdPix(t, c, d, rol) {
  hrPush(t, c, d, rol || 0);
  hd = hds[c.id] || (hds[c.id] = hdMake()); hd.cog = c.id; hd.base = rol || 0;
  if (hd.tl >= 0) hd.dt = t - hd.tl; hd.tl = t;      // (clocks a character: the pixel clock, for the audio clock packet's N / CTS)
  // (v128: the encoder shifts 10 bits a sample, a bit a clock - cog_xfr_hdmi.sv: a sample that comes after 9 or 11
  // clocks is a character cut short or run over, on the clock pair too. It happens to a driver that never sends XZERO:
  // the NCO's phase left over adds up - bench108. Counted, the first one kept, for the frame's message)
  if (hd.dt !== 10 && hd.dt < 20 && !hd.mis++) { hd.misAt = t; hd.misDt = hd.dt; }
  if (d & 2) { hdRaw(d, t); return; }
  const a = hd.au; if (a.on) { a.on = false; a.bad.frame++; } a.pre = 0;   // (a pixel inside a data island: it ended without its guard band)
  if (hd.n < 4096) hd.line[hd.n++] = d >>> 8;
}
// ── HDMI data islands (v122): what HDMI carries in the blanking, sound first of all. The P2's encoder makes pixels and
// passes raw symbols, so a program that sends sound builds the islands itself as raw samples (bench/hdmi-audio.spin2);
// the monitor reads them back as a receiver does. On the three channels (blue = 0, green = 1, red = 2):
//   preamble   8 control characters with CTL0 and CTL2 high (green = %01, red = %01) say a data island follows
//   guard band 2 characters: green = red = %0100110011, blue = TERC4 of %11vh
//   packets    32 characters each, every channel a TERC4 symbol (4 bits): blue = { bit 3, header bit n, VSYNC, HSYNC },
//              green bit k = bit 2n of subpacket k, red bit k = bit 2n + 1 (a header of 3 bytes + 8 check bits, four
//              subpackets of 7 bytes + 8 check bits: BCH, 1 + x^6 + x^7 + x^8)
//   guard band 2 characters again
// H and V sync are taken from blue inside an island too (it may sit across the H sync pulse). Packets whose check bits
// are wrong are counted and not used (no correction). Read: audio sample packets ($02: IEC 60958 subframes, 2-channel
// layout; of the 8-channel layout the front pair), audio clock regeneration ($01: N, CTS), the AVI ($82) and Audio ($84)
// InfoFrames, general control ($03) and null packets; the rest are counted. Checked against hdl-util/hdmi's encoder
// (tmds_channel.sv, packet_assembler.sv, audio_sample_packet.sv); that one sends blue's bit 3 high in every
// character, others low in an island's first: the monitor does not look at it.
const TERC4 = [0b1010011100, 0b1001100011, 0b1011100100, 0b1011100010, 0b0101110001, 0b0100011110, 0b0110001110, 0b0100111100,
  0b1011001100, 0b0100111001, 0b0110011100, 0b1011000110, 0b1010001110, 0b1001110001, 0b0101100011, 0b1011000011];
const TERC4_OF = new Map(TERC4.map((s, i) => [s, i])), HD_GUARD = 0b0100110011;
const ECC8 = (() => { const t = new Uint8Array(256); for (let v = 0; v < 256; v++) { let x = v; for (let i = 0; i < 8; i++) x = (x >> 1) ^ (x & 1 ? 0x83 : 0); t[v] = x; } return t; })();
const hdEcc = (b, n) => { let e = 0; for (let i = 0; i < n; i++) e = ECC8[e ^ b[i]]; return e; };
const hdPar = x => { x ^= x >>> 16; x ^= x >>> 8; x ^= x >>> 4; x ^= x >>> 2; return (x ^ (x >>> 1)) & 1; };
const HD_FS = { 0: 44100, 2: 48000, 3: 32000, 8: 88200, 10: 96000, 12: 176400, 14: 192000 };
const HD_WL = [{ 1: 16, 2: 18, 4: 19, 5: 20, 6: 17 }, { 1: 20, 2: 22, 4: 23, 5: 24, 6: 21 }];   // (IEC 60958 byte 4: bit 0 = up to 24 bits, bits 3:1 the length)
const auMake = () => ({ pre: 0, on: false, n: 0, gt: 0, nib: new Uint8Array(96), islands: 0,
  pk: { audio: 0, acr: 0, avi: 0, aif: 0, gcp: 0, nul: 0, other: 0 }, bad: { header: 0, sub: 0, symbol: 0, frame: 0, preamble: 0, parity: 0 },
  L: [], R: [], at: null, total: 0, tFirst: 0, tLast: 0, N: 0, CTS: 0, per: 10, cs: new Uint8Array(5), csN: -1, fsCs: 0, bits: 0, pcm: true, layout: 0, vic: null, ch: null });
function hdRaw(d, t) {
  const b = (d >>> 2) & 0x3FF, g = (d >>> 12) & 0x3FF, r = d >>> 22, a = hd.au, k = TMDS_CTL[b], nb = TERC4_OF.get(b);
  const guard = g === HD_GUARD && r === HD_GUARD && nb >= 12;
  if (a.on) {
    if (guard) {                                     // the leading band's second character, or the trailing two
      hdSync(0, nb & 1, t); hdSync(1, (nb >> 1) & 1, t);
      if (a.n === 1) { a.n = 2; return; }
      if (!a.gt && (a.n - 2) % 32) a.bad.frame++;    // (it came in the middle of a packet)
      if (++a.gt === 2) a.on = false;
      return;
    }
    const ng = TERC4_OF.get(g), nr = TERC4_OF.get(r);
    if (nb === undefined || ng === undefined || nr === undefined || a.n < 2 || a.gt) { a.on = false; a.bad[k !== undefined || a.n < 2 || a.gt ? 'frame' : 'symbol']++; }
    else {
      hdSync(0, nb & 1, t); hdSync(1, (nb >> 1) & 1, t);
      const i = (a.n - 2) % 32; a.nib[i] = nb; a.nib[32 + i] = ng; a.nib[64 + i] = nr; a.n++;
      if (i === 31) hdPacket(a, t);
      return;
    }
  }
  if (k !== undefined) { hdSync(0, k & 1, t); hdSync(1, k >> 1, t); a.pre = TMDS_CTL[g] === 1 && TMDS_CTL[r] === 1 ? a.pre + 1 : 0; return; }
  if (guard) { a.on = true; a.n = 1; a.gt = 0; a.islands++; if (a.pre < 8) a.bad.preamble++; hdSync(0, nb & 1, t); hdSync(1, (nb >> 1) & 1, t); }
  a.pre = 0;
}
function hdPacket(a, t) {
  const h = new Uint8Array(4), s = [new Uint8Array(8), new Uint8Array(8), new Uint8Array(8), new Uint8Array(8)];
  for (let i = 0; i < 32; i++) {
    h[i >> 3] |= ((a.nib[i] >> 2) & 1) << (i & 7);
    const g = a.nib[32 + i], r = a.nib[64 + i], j = i >> 2, sh = (i & 3) * 2;
    for (let k = 0; k < 4; k++) s[k][j] |= (((g >> k) & 1) << sh) | (((r >> k) & 1) << (sh + 1));
  }
  if (hdEcc(h, 3) !== h[3]) { a.bad.header++; return; }
  const ok = s.map(x => hdEcc(x, 7) === x[7]), type = h[0];
  a.bad.sub += ok.filter(x => !x).length;
  if (type === 0) a.pk.nul++;
  else if (type === 1) { a.pk.acr++; if (ok[0]) { const x = s[0]; a.CTS = ((x[1] & 15) << 16) | (x[2] << 8) | x[3]; a.N = ((x[4] & 15) << 16) | (x[5] << 8) | x[6]; a.per = hd.dt; } }
  else if (type === 2) {
    a.pk.audio++; a.layout = (h[1] >> 4) & 1;
    for (let k = 0; k < 4; k++) {
      if (!((h[1] >> k) & 1) || !ok[k]) continue;                     // (no sample in this subpacket, or its check bits are wrong)
      const x = s[k], f = x[6], l = x[0] | (x[1] << 8) | (x[2] << 16), r = x[3] | (x[4] << 8) | (x[5] << 16);
      if (hdPar(l | ((f & 15) << 24)) || hdPar(r | ((f >> 4) << 24))) a.bad.parity++;   // (the sample's bits with V U C P: even)
      if (a.layout && k) continue;                                    // (8 channels: the subpackets are one sample's pairs; the front pair is taken)
      if ((h[2] >> (4 + k)) & 1) { a.csN = 0; a.cs.fill(0); }         // B: a channel status block starts (192 samples, a bit each)
      if (a.csN >= 0 && a.csN < 40) {
        a.cs[a.csN >> 3] |= ((f >> 2) & 1) << (a.csN & 7);
        if (++a.csN === 40) { a.pcm = !(a.cs[0] & 2); a.fsCs = HD_FS[a.cs[3] & 15] || 0; a.bits = HD_WL[a.cs[4] & 1][(a.cs[4] >> 1) & 7] || 0; }
      }
      if (a.at === null) a.at = p2.seconds(t);
      if (!a.total) a.tFirst = t;
      a.tLast = t; a.total++;
      if (a.L.length < 192000) { a.L.push((l << 8 >> 8) / 8388608); a.R.push((r << 8 >> 8) / 8388608); }
    }
  }
  else if (type === 3) a.pk.gcp++;
  else if (type === 0x82) { a.pk.avi++; if (ok[0]) a.vic = s[0][4] & 127; }
  else if (type === 0x84) { a.pk.aif++; if (ok[0]) a.ch = (s[0][1] & 7) + 1; }
  else a.pk.other++;
}
// what a frame's message says of the sound: the samples decoded since the last one (L, R: -1..1) and what is known of
// the stream. rate: from the audio clock packet (128 fs = pixel clock x N / CTS), else the channel status, else counted
function hdAudio(hd, xfer) {
  const a = hd.au; if (!a.islands) return null;
  const acr = a.N && a.CTS ? p2.freq / a.per * a.N / (128 * a.CTS) : 0;
  const measured = a.total > 100 && a.tLast > a.tFirst ? (a.total - 1) / ((a.tLast - a.tFirst) / p2.freq) : 0;
  const L = Float32Array.from(a.L), R = Float32Array.from(a.R), at = a.at;
  a.L = []; a.R = []; a.at = null; xfer.push(L.buffer, R.buffer);
  return { rate: Math.round(acr) || a.fsCs || Math.round(measured), acrRate: acr, N: a.N, CTS: a.CTS, fsCs: a.fsCs, measured, bits: a.bits, pcm: a.pcm, layout: a.layout, channels: a.ch, vic: a.vic,
    islands: a.islands, packets: { ...a.pk }, bad: { ...a.bad }, total: a.total, at, L, R };
}
function hdSync(s, v, t) {                 // s: 0 = H, 1 = V
  const prev = hd.last[s]; if (v === prev) return;
  hd.last[s] = v;
  if (prev === null) { hd.since[s] = t; return; }
  hd.dur[s][prev] = t - hd.since[s]; hd.since[s] = t;
  const dd = hd.dur[s], pulse = dd[0] && dd[1] ? (dd[0] < dd[1] ? 0 : 1) : 1;
  if (v !== pulse) return;
  if (s === 0) { if (hd.n) { hd.lines.push(hd.line.slice(0, hd.n)); hd.w = Math.max(hd.w, hd.n); hd.n = 0; } if (hd.lines.length > 2400) hd.lines.length = 0; return; }
  if (hd.vs++ >= 1 && hd.lines.length > 8) {
    // the pins must carry the bits (p2sim.js hdmiPinsProblem: driven, following OUT, swinging the line): else the monitor
    // shows no signal, and why (a likely mistake in the program: the streamer runs, the pins aren't set up)
    const W = hd.w, H = hd.lines.length, img = new Uint8ClampedArray(W * H * 4), nosig = p2.hdmiPinsProblem(hd.base);
    if (!nosig) hd.lines.forEach((row, y) => { for (let x = 0; x < row.length; x++) { const o = (y * W + x) * 4, p = row[x]; img[o] = p >>> 16; img[o + 1] = (p >>> 8) & 255; img[o + 2] = p & 255; img[o + 3] = 255; } });
    else for (let o = 3; o < img.length; o += 4) img[o] = 255;
    hd.frames++;
    const xfer = [img.buffer], audio = hdAudio(hd, xfer);             // (no signal: no sound either)
    postMessage({ type: 'monitor', id: 'hdmi' + hd.cog, title: `HDMI monitor  (cog ${hd.cog}, P${hd.base}-P${hd.base + 7})`, hdmi: true, kind: 'hdmi', pins: [hd.base, hd.base + 7], mistimed: hd.mis ? { n: hd.mis, at: p2.seconds(hd.misAt), dt: hd.misDt } : null, auto: true, w: W, h: H, img, frames: hd.frames, seconds: p2.seconds(), nosig, audio: nosig ? null : audio }, xfer);
  }
  hd.lines = []; hd.w = 0; hd.n = 0;
}
function monFrame(t) {
  // the first V sync only starts a frame: the lines before it are part of one (and the sync polarity may not be known yet)
  if (mon.vsyncs++ >= 2 && mon.lines.length > 8) {
    const H = mon.lines.length, Wd = Math.max(...mon.lines.map(r => r.length / 3)), img = new Uint8ClampedArray(Wd * H * 4), g = mon.cfg.kind === 'ypbpr' ? 1 : 255 / Math.max(1, mon.max);
    mon.lines.forEach((row, y) => { const n = row.length / 3; for (let x = 0; x < Wd; x++) { const o = (y * Wd + x) * 4, i = Math.min(n - 1, x) * 3; img[o] = row[i] * g; img[o + 1] = row[i + 1] * g; img[o + 2] = row[i + 2] * g; img[o + 3] = 255; } });
    mon.frames++;
    postMessage({ type: 'monitor', id: mon.cfg.id, title: monTitle(mon.cfg), w: Wd, h: H, img, frames: mon.frames, seconds: p2.seconds(t), auto: !!mon.cfg.auto, kind: mon.cfg.kind || 'vga' }, [img.buffer]);
  }
  mon.lines = [];
}
let dacSent = 0, dacPend = [], logDroppedSeen = 0, gapSentAt = -1;
// DAC changes since the last report, collected after each run slice (the simulator's own log only holds the last
// 100-200 thousand); when there are too many, the newest 16000 stay at full detail and the rest become an outline
function drainDac() {
  if (!p2 || !p2.dacLog) return;
  const total = p2.dacTotal || 0, n = Math.min(p2.dacLog.length, total - dacSent);
  for (let i = p2.dacLog.length - n; i < p2.dacLog.length; i++) { const e = p2.dacLog[i]; dacPend.push(e.lo !== undefined ? [e.s, e.pin, Number.isNaN(e.v) ? null : e.v, e.fs, e.lo, e.hi] : [e.s, e.pin, Number.isNaN(e.v) ? null : e.v, e.fs]); }   // (lo, hi: a converter pin's chroma swing)
  dacSent = total;
  if (dacPend.length > 64000) dacPend = thinDac(dacPend.slice(0, -16000), 1000).concat(dacPend.slice(-16000));
}
// The pin log's new entries, taken for the page (logPend) and the monitors. Called by every snapshot, and by the
// simulator just before it trims a full log (p2.onLogFull: a streamer or a smart pin can write more than the log
// holds between two snapshots; before v97 those entries were gone unseen: the trace was flat there with no busy mark
// and a monitor lost the lines). Too many for one report: the last 6000 stay, the pins that toggled in the rest are
// kept as a busy stretch (logBusy).
let logPend = [], logBusy = null, logResend = null;
function logEat() {
  { const dd = (p2.logDropped || 0) - logDroppedSeen; if (dd) { logDroppedSeen += dd; sent = Math.max(0, sent - dd); monLogAt = Math.max(0, monLogAt - dd); } }   // (the simulator trimmed its log)
  monAuto();
  // smart pin edges can land before entries already sent (a cog runs ahead of the flush point): resend from there
  if (p2.logRewritten != null) {
    if (p2.logRewritten < sent) {
      sent = p2.logRewritten; const rs = p2.log[sent] ? p2.log[sent].s : null;
      if (rs !== null) { while (logPend.length && logPend[logPend.length - 1].s >= rs) logPend.pop(); if (logResend === null || rs < logResend) logResend = rs; if (logBusy && logBusy.to > rs) logBusy.to = rs; }
    }
    p2.logRewritten = null;
  }
  monFeed();
  for (let i = sent; i < p2.log.length; i++) logPend.push(p2.log[i]);
  sent = p2.log.length;
  if (logPend.length > 12000) logFold(logPend.length - 6000);
}
function logFull() { if (this === p2) logEat(); }       // (not a copy of the chip)
// (v178, as the P1's fold since v173: only the pins that changed OFTEN in the part left out become the busy stretch,
// and every change of the other pins in it is kept - so a slow signal beside a fast one (the terminal's bytes on P63
// next to a pin toggling every few clocks) is all there. It was: every pin that toggled, and no entry kept.)
const FOLD_OFTEN = 256;                                 // (changes of one pin in the part left out: more, and it is "busy")
function logFold(cut) {
  if (cut < 2) return;
  const n = new Uint32Array(64);
  const dif = i => { const e = logPend[i], p = logPend[i - 1]; return [(e.o0 ^ p.o0) | (e.d0 ^ p.d0), (e.o1 ^ p.o1) | (e.d1 ^ p.d1)]; };
  for (let i = 1; i <= cut; i++) { let [x0, x1] = dif(i); while (x0) { const k = 31 - Math.clz32(x0); n[k]++; x0 &= ~(1 << k); } while (x1) { const k = 31 - Math.clz32(x1); n[32 + k]++; x1 &= ~(1 << k); } }
  let m0 = 0, m1 = 0; for (let k = 0; k < 32; k++) { if (n[k] > FOLD_OFTEN) m0 |= 1 << k; if (n[32 + k] > FOLD_OFTEN) m1 |= 1 << k; }
  m0 >>>= 0; m1 >>>= 0;
  if (!(m0 | m1)) return;                                // (no pin changed often: nothing to leave out)
  const keep = [];
  for (let i = 1; i < cut; i++) { const [x0, x1] = dif(i); if ((x0 & ~m0) | (x1 & ~m1)) keep.push(logPend[i]); }
  if (logBusy) { logBusy.to = logPend[cut].s; logBusy.m0 = (logBusy.m0 | m0) >>> 0; logBusy.m1 = (logBusy.m1 | m1) >>> 0; }
  else logBusy = { from: logPend[0].s, to: logPend[cut].s, m0, m1 };
  logPend = keep.concat(logPend.slice(cut));
}
// (v252) SHARE RUN (src/sharerun.js): the record of the run - what it started from, and every input with
// the clock it came at - written out, and read back to replay a run exactly. A memory's pages go as [page, bytes],
// only those that are not blank ($FF for the flash, zeros for the card).
const memOut = (mem, blank) => { const out = []; if (!mem) return out; for (const [k, p] of mem.pages) { const b = p.b; let used = false; for (let i = 0; i < b.length; i++) if (b[i] !== blank) { used = true; break; } if (used) out.push([k, b.slice()]); } return out; };
function memIn(mem, pages) { for (const [k, b] of pages || []) mem.pages.set(k, { b: new Uint8Array(b), o: mem.own }); return mem; }
function runSave() {
  if (!p2 || !rec) return { error: 'no run' };
  return { clock: p2.now, instructions: p2.instructions, seconds: p2.seconds(), events: rec.events.map(([t, msg]) => [t, msg]),
    flash: rec.flashMem ? memOut(rec.flashMem, 0xFF) : null, hyper: rec.hyMems ? rec.hyMems.map(m => m ? memOut(m, 0xFF) : null) : null,
    sd: rec.sdCard ? { label: rec.sdCard.label, sectors: rec.sdCard.sectors, pages: memOut(rec.sdCard.mem, 0) } : null };
}
// a replay under way: the recorded inputs are met at their clocks, as fast as it goes, to the instruction the run was
// saved at; then it pauses there. The person's own flash and card are put back at the next run that is not a replay.
let rp = null, rpMine = null;
function rpTick(t0) {
  const evs = rp.events;
  while (performance.now() - t0 < 60 && !p2.halted) {
    while (rp.ei < evs.length && evs[rp.ei][0] <= p2.now) { const e = evs[rp.ei++][1]; recEvent(e); applyEvent(e); if (e.type === 'lineIn' && e.baud) termBaud = e.baud; }
    if (p2.now >= rp.until) break;
    const until = Math.min(rp.ei < evs.length ? evs[rp.ei][0] : Infinity, rp.until);      // (to the clock it was saved at: a pause stops on a whole clock)
    p2.run(until, 400_000);
    if (p2.rtl) p2.rtlRun(p2.now);
    drainDac();
    p2.paused = null;
  }
  if (p2.now >= rp.until || p2.halted) {
    rp = null; running = false; simGoal = p2.seconds();
    wwMark(); snapshot({ replayed: true, ...(map ? { debug: { ...debugState(pickCog(0)), why: 'pause' } } : {}) });
    return true;
  }
  return false;
}
// (v252) THE TERMINAL NOTICES A BAUD MISMATCH (src/baudcheck.js says why): the program's async receiver on P63 and
// transmitter on P62 - their bit periods, X[31:10] as 16.6 clocks (X[31:16] whole clocks when X[31:26] is set) - and
// the program's clock record against the chip's clock. Each is said once a run, as { kind, ... } in a snapshot's notes.
let termBaud = 0, noteSaid = new Set();
const BAUDS_USUAL = [9600, 19200, 38400, 57600, 115200, 230400, 250000, 460800, 500000, 921600, 1000000, 1500000, 2000000, 2500000, 3000000, 4000000];
function smartBaud(pin) {
  const sp = p2.smart[pin], m = (sp.mode >>> 1) & 31, w = pin >> 5, b = pin & 31;
  if ((m !== 0x1F && m !== 0x1E) || !((p2.pinsDir[w] >>> b) & 1) || !sp.x) return null;
  const x = sp.x >>> 0, per = (x >>> 26) ? (x >>> 16) : (x >>> 10) / 64;
  if (per < 1) return null;
  // (the bit period is whole clocks, or 64ths: 230,400 at 200 MHz is 868 clocks, 230,415 baud - said as the usual rate it is meant to be)
  const baud = p2.freq / per, near = BAUDS_USUAL.find(u => Math.abs(baud / u - 1) < 0.005);
  return { rx: m === 0x1F, baud: near || baud, bits: (x & 31) + 1 };
}
// (v260-pre3) the run's notes: the baud check's, and - once a run - that the program reset the chip
function runNotes() { const b = baudNotes(), out = b ? b.slice() : [];
  if (p2 && p2.resets && !noteSaid.has('reset')) { noteSaid.add('reset'); out.push({ kind: 'reset', text: `The program reset the chip (HUBSET with %0001 in its top four bits) at ${(+p2.resetAt).toFixed(6)} s: every cog stopped, every pin floats, and 3 ms later (the chip's reset timer) the boot ROM runs again. It loads from the flash or the SD card if Chips\u2026 has one with a program in it; otherwise it waits for a serial load and then gives up, and a program that was only loaded into RAM is gone - press Run to load it again.` }); }
  return out.length ? out : null; }
function baudNotes() {
  if (!p2 || !p2.freq) return null;
  const out = [], say = (key, v) => { if (!noteSaid.has(key)) { noteSaid.add(key); out.push(v); } };
  const off = (a, b) => Math.abs(a / b - 1);
  // the program's clock against the chip's: its record's sysclk (PNut $44, FlexProp $14) once the program has switched
  if (p2.clkRec && p2.freq !== 20e6 && p2.freq > 1e6) {
    const want = (p2.clkRec.find(([, f]) => f > 1e6 && f < 400e6) || [])[1];
    if (want && off(p2.freq, want) > 0.01) say('clk', { kind: 'clock', want, have: p2.freq, xtal: p2.xtalFrom || null });
  }
  if (termBaud && !rec?.debugBuild) {
    const rx = smartBaud(63), tx = smartBaud(62);
    if (rx && rx.rx && off(rx.baud, termBaud) > 0.03) say('rx', { kind: 'rx', pin: 63, prog: Math.round(rx.baud), term: termBaud });
    if (tx && !tx.rx && off(tx.baud, termBaud) > 0.03) say('tx', { kind: 'tx', pin: 62, prog: Math.round(tx.baud), term: termBaud });
  }
  return out.length ? out : null;
}
function snapshot(extra) {
  if (p2.flushWaves) p2.flushWaves();
  logEat();
  const cogs = p2.cogs.map(c => ({ on: c.running, pc: c.pc, wait: c.t === Infinity, xs: !!c.stream || !!c.xq || (c.xlog && c.xlog.length > 0), cs: !!(((c.cmod || 0) >>> 5 & 3) || c.hdmi) }));
  if (p2.log.length > 100_000) { p2.log.splice(0, 50_000); sent -= 50_000; monLogAt = Math.max(0, monLogAt - 50_000); }
  // too many edges to send: keep the last 6000, and tell which pins toggled in the part left out
  if (logPend.length > 6000) logFold(logPend.length - 6000);
  const changes = logPend, busy = logBusy, resendFrom = logResend; logPend = []; logBusy = null; logResend = null;
  // stretches of smart pins' outputs the log doesn't have (a waveform with too many edges to keep: p2.waveGaps), new
  // since the last report: the trace marks them as it does the edges left out above
  let busyW = null;
  { const G = p2.waveGaps; if (G && G.length && G[G.length - 2] > gapSentAt) {
      const by = new Map(); let top = gapSentAt;
      for (let i = 0; i < G.length; i += 3) { if (G[i + 1] <= gapSentAt) continue; const k = G[i] + ':' + G[i + 1], p = G[i + 2]; let e = by.get(k); if (!e) by.set(k, e = { from: p2.seconds(Math.max(G[i], gapSentAt)), to: p2.seconds(G[i + 1]), m0: 0, m1: 0 }); if (p < 32) e.m0 = (e.m0 | (1 << p)) >>> 0; else e.m1 = (e.m1 | (1 << (p - 32))) >>> 0; if (G[i + 1] > top) top = G[i + 1]; }
      gapSentAt = top; busyW = [...by.values()];
    } }
  // DAC levels: the changes since the last report, and the level of every pin now (null if not in DAC mode)
  let dacChanges = [], dac = null;
  if (p2.dacLog) {
    drainDac(); dacChanges = dacPend; dacPend = [];
    dac = Array.from(p2.dacNow, (v, i) => Number.isNaN(v) ? null : p2.dacLo && !Number.isNaN(p2.dacLo[i]) ? [v, p2.dacFs[i], p2.dacLo[i], p2.dacHi[i]] : [v, p2.dacFs[i]]);
  }
  let compNow;
  if (running && compTrace) { const t = p2.seconds(); compNow = compWave(t - compTrace.span, t, compTrace.cols); }
  let srcNow;
  if (srcTrace && (p2.analogLog || p2.circ)) { const t = p2.seconds(); srcNow = p2.srcWave(t - srcTrace.span, t, srcTrace.cols); }
  let rowsNow;
  if (pinRowsWant) { const t = p2.seconds(); rowsNow = p2.pinRows(pinRowsWant.pins, t - pinRowsWant.span, t, pinRowsWant.cols); }
  const circ = p2.circ ? p2.circView(ledWin()) : null;          // (the breadboard: node voltages, LED brightness, part settings)
  postMessage({
    type: 'state', run: runId, running, notes: runNotes(), resets: p2.resets | 0, seconds: p2.seconds(), compWave: compNow, srcWave: srcNow, pinRows: rowsNow, ideal: !!p2.ideal, freq: p2.freq, instructions: p2.instructions, dacChanges, dac,
    out: p2.pinsOut, dir: p2.pinsDir, inp: [p2.inPort(0, p2.now), p2.inPort(1, p2.now)], ext: p2.ext,
    smart: p2.smart.map(s => s.mode ? 1 : 0), cogs, changes, resendFrom, busy, busyW, monitors: mons.map(m => ({ id: m.cfg.id, title: monTitle(m.cfg), auto: !!m.cfg.auto })).concat(hds.map((h, i) => h && { id: 'hdmi' + i, title: `HDMI monitor  (cog ${i}, P${h.base}-P${h.base + 7})`, auto: true }).filter(Boolean)).concat(cps.map((d, i) => d && !cpHand(d) && { id: 'comp' + i, title: `${cpStd(d, p2.cogs[i]).pal ? 'PAL' : 'NTSC'} monitor  (cog ${i}, composite)`, auto: true }).filter(Boolean)), comp: cr && cr.n ? (() => { const P = compPins(), k = Object.keys(P).map(Number); return k.length ? { from: cr.sec[crAt(0)], to: cr.sec[crAt(cr.n - 1)], pins: k } : null; })() : null, hdmi: hr && hr.n ? { from: hr.sec[hrAt(0)], to: hr.sec[hrAt(hr.n - 1)], bases: [...new Set(Array.from({ length: Math.min(hr.n, 64) }, (_, k) => hr.pin[hrAt(hr.n - 1 - k)] & 63))] } : null, serial: serial.splice(0), halted: p2.halted, profile: profileReport(), circ, ...extra,
  });
  if (pinWatch.length) pinSend(!running);
  if (xfrWatchL.length) xfrSend(!running);
  if (cscWatchL.length) cscSend(!running);
  if (sysWatchL.length) sysSend(!running);
}

// ── the Streamer windows (src/xfrwin.js): a cog's streamer register by register, cog_xfr.sv replayed from the cog's
// streamer instructions (P2Sim.XfrRtl, p2.xfrView). xfrWatchL: every open window's { cog, span }; one 'xfrState'
// message per entry. While a cog is watched its FIFO data is kept (p2.xfrWatch) ──
let xfrWatchL = [], xfrSentAt = 0;
function xfrWatchOf(list) {
  return (Array.isArray(list) ? list : []).filter(e => e && e.cog >= 0 && e.cog <= 7).map(e => ({ cog: e.cog | 0, span: Math.max(8, Math.min(65536, (e.span | 0) || 256)) }));
}
function xfrSend(force) {
  if (!p2 || !xfrWatchL.length) return;
  // (every frame in slow motion, where a frame is a few clocks; else ~7 a second)
  const now = performance.now(); if (!force && now - xfrSentAt < (speed * p2.freq < 1e5 ? 0 : 150)) return; xfrSentAt = now;
  for (const e of xfrWatchL) {
    let view = null;
    try { view = p2.xfrView(e.cog, p2.now, e.span); } catch (err) { view = { error: String(err && err.message || err), cog: e.cog }; }
    postMessage({ type: 'xfrState', run: runId, running, view, cog: e.cog, span: e.span });
  }
}

// ── the Colour converter windows (src/cscwin.js): a cog's converter (cog_csc.sv) register by register, p2.cscView.
// cscWatchL: every open window's { cog, span }; one 'cscState' message per entry ──
let cscWatchL = [], cscSentAt = 0;
// -- the system windows (src/syswin.js): FIFO, events, CORDIC, hub, executor - p2.sysView's snapshot. sysWatchL: every
// open window's { kind, cog }; one 'sysState' message each --
let sysWatchL = [], sysSentAt = 0;
const SYS_KINDS = new Set(['fifo', 'events', 'cordic', 'hub', 'exec', 'mem', 'psram', 'flash', 'sd', 'usbkbd', 'hyper', 'pinmap', 'addons']);
function sysWatchOf(list) { return (Array.isArray(list) ? list : []).filter(e => e && SYS_KINDS.has(e.kind)).map(e => ({ kind: e.kind, cog: e.cog >= 0 && e.cog <= 7 ? e.cog | 0 : 0, span: Math.max(8, Math.min(4096, (e.span | 0) || 256)),
  mem: (e.kind === 'mem' || e.kind === 'psram' || e.kind === 'flash' || e.kind === 'sd' || e.kind === 'hyper') && e.mem ? { space: ['cog', 'lut', 'hub'].includes(e.mem.space) || (e.kind === 'hyper' && ['0', '1', 'ram', 'flash'].includes(String(e.mem.space))) ? e.mem.space : 'cog', addr: Math.max(0, (e.mem.addr | 0)), rows: memRows(e.mem.rows, e.kind === 'mem' ? 16 : 8) } : null })); }
// the Memory window (v146): 128 longs of a cog's registers (inside the DEBUG interrupt, the live ones), its LUT, or hub
// RAM from an address, with where its PC and PTRA / PTRB point
// (v269-pre2: the audit's 13 - "A Memory window always shows 16 rows, however big the screen. Let the windows that are rows of memory be dragged taller
// for more rows.") A WINDOW OF MEMORY SAYS HOW MANY ROWS IT HAS (mem.rows; 4 .. 64, sixteen - the chips' windows eight - where it says nothing):
// a Memory window's view is rows x 8 longs (a cog's registers or its LUT: eight a row; the hub: twice what is shown, as it has always been read),
// a memory chip's rows x 16 bytes.
const memRows = (r, usual) => r >= 4 && r <= 64 ? r | 0 : usual;
function memView(e) {
  const c = p2.cogs[e.cog], sp = e.mem ? e.mem.space : 'cog', hub = sp === 'hub', rows = memRows(e.mem && e.mem.rows, 16), n = rows * 8;
  const top = hub ? 0x80000 - n * 4 : 0x200 - n, addr = Math.min(top, hub ? (e.mem.addr & ~3) : e.mem.addr & 0x1FF);
  const longs = [];
  for (let i = 0; i < n; i++) longs.push((hub ? p2.rdL(addr + i * 4) : sp === 'lut' ? c.lut[addr + i] : c.reg[addr + i]) >>> 0);
  if (sp === 'cog') { const p = pendOf(c); if (p && p.r >= addr && p.r < addr + n) longs[p.r - addr] = p.v >>> 0; }      // (v228-pre3: a hub read done but not written yet)
  // (v268-pre5; Chip, 30 Dec 2026: "On the virtual P2, the pointers would all be longs, except "bytecode", which would always point to a byte." "For
  // Spin2, only, of course.") A SPIN2 COG'S FIVE POINTERS, the ones the debugger's panel links (debugState): PBASE, VBASE, DBASE and PTRA (the stack's
  // top) point to longs, "bytecode" to the byte of the statement the cog is at. A cog is a Spin2 cog here by the panel's own test - it is at a Spin2
  // statement of the program's map - so a PASM cog (and one running its own XBYTE engine) has none and keeps its raw PTRA / PTRB marks.
  const L = hub && c.running && map ? hereOf(c) : null, R = p2.userRegs(c);
  const ptrs = L && L.kind === 'spin' && typeof L.addr === 'number' ? { PBASE: R[PBASE] & 0xFFFFF, bytecode: L.addr & 0xFFFFF, VBASE: R[VBASE] & 0xFFFFF, DBASE: R[DBASE] & 0xFFFFF, PTRA: R[0x1F8] & 0xFFFFF } : null;
  return { kind: 'mem', t: p2.now, cog: e.cog, space: sp, addr, rows, longs, running: !!c.running, pc: c.pc, inDebug: !!c.inDebug, ptra: c.reg[0x1F8] >>> 0, ptrb: c.reg[0x1F9] >>> 0, ptrs };
}
// the Pin map (v233): each cog's DIR and OUT (with what its streamer drives), where it is, each pin's level and smart mode
function pinmapView() {
  const where = L => L && { kind: L.kind, file: map.files[map.file[L.site]], line: map.line[L.site] };
  const cogs = p2.cogs.map(c => { const r = c.reg, run = !!c.running, L = run && map ? hereOf(c) : null, x = c.xOut || [0, 0];
    return { id: c.id, on: run, run, spin: !!(L && L.kind === 'spin'), where: L ? where(L) : null, dir: run ? [r[0x1FA] >>> 0, r[0x1FB] >>> 0] : [0, 0], out: run ? [r[0x1FC] >>> 0, r[0x1FD] >>> 0] : [0, 0],
      xout: run ? [x[0] >>> 0, x[1] >>> 0] : [0, 0], drv: run ? [(r[0x1FA] & (r[0x1FC] | x[0])) >>> 0, (r[0x1FB] & (r[0x1FD] | x[1])) >>> 0] : [0, 0] }; });
  return { kind: 'pinmap', chip: 'p2', t: Math.floor(p2.now), n: 64, freq: p2.freq, cog: 0, lvl: [p2.pinsIn[0] >>> 0, p2.pinsIn[1] >>> 0], dir: [p2.pinsDir[0] >>> 0, p2.pinsDir[1] >>> 0], out: [p2.pinsOut[0] >>> 0, p2.pinsOut[1] >>> 0],
    smart: p2.smart.map(s => (s.mode >>> 1) & 31), cogs };
}
function sysSend(force) {
  if (!p2 || !sysWatchL.length) return;
  const now = performance.now(); if (!force && now - sysSentAt < (speed * p2.freq < 1e5 ? 0 : 150)) return; sysSentAt = now;
  for (const e of sysWatchL) {
    let view = null, strip = null;
    // (strip: the last e.span clocks of the subsystem, a column a clock - p2.sysSpan; null for a kind that has none yet)
    try { if (e.kind === 'addons') view = { kind: 'addons', t: Math.floor(p2.now), cog: 0, chip: 'p2', secs: p2.seconds(), list: p2.addonsNow() }; else if (e.kind === 'pinmap') view = pinmapView(); else if (e.kind === 'mem') view = memView(e); else if (e.kind === 'sd') view = sdView(e.mem ? e.mem.addr : 0); else if (e.kind === 'usbkbd') view = p2.uk ? { kind: 'usbkbd', t: Math.floor(p2.now), freq: p2.freq, ...p2.ukState() } : { kind: 'usbkbd', none: true, t: Math.floor(p2.now) }; else if (e.kind === 'hyper') view = p2.hy && p2.hy.some(Boolean) ? { kind: 'hyper', ...p2.hyView(e.mem ? e.mem.space : 0, e.mem ? e.mem.addr : 0, memRows(e.mem && e.mem.rows, 8) * 16) } : { kind: 'hyper', none: true, t: p2.now }; else if (e.kind === 'flash') view = p2.fl ? { kind: 'flash', ...p2.flView(e.mem ? e.mem.addr : 0, memRows(e.mem && e.mem.rows, 8) * 16) } : { kind: 'flash', none: true, t: p2.now }; else if (e.kind === 'psram') view = p2.ps ? { kind: 'psram', ...p2.psView(e.mem ? e.mem.addr : 0, memRows(e.mem && e.mem.rows, 8) * 16) } : { kind: 'psram', none: true, t: p2.now }; else { view = p2.sysView(e.kind, e.cog); strip = p2.sysSpan(e.kind, e.cog, p2.now, e.span); } } catch (err) { view = { error: String(err && err.message || err) }; }
    postMessage({ type: 'sysState', run: runId, running, view, strip, kind: e.kind, cog: e.cog });
  }
}
// the cogs whose FIFO data is kept: the Streamer windows' and the Colour converter windows' (its channel bytes come from
// the streamer's replay; without the data an RFBYTE / RFLONG driver's dac_in, and so every output, was wrong: v94)
function fifoWatch() { if (p2) { p2.xfrWatch([...new Set([...xfrWatchL, ...cscWatchL].map(e => e.cog))]); p2.sysWatch(sysWatchL); } }   // (sysWatch: the Events / FIFO / Executor windows' logs)
function cscSend(force) {
  if (!p2 || !cscWatchL.length) return;
  const now = performance.now(); if (!force && now - cscSentAt < (speed * p2.freq < 1e5 ? 0 : 150)) return; cscSentAt = now;
  for (const e of cscWatchL) {
    let view = null;
    try { view = p2.cscView(e.cog, p2.now, e.span); } catch (err) { view = { error: String(err && err.message || err), cog: e.cog }; }
    postMessage({ type: 'cscState', run: runId, running, view, cog: e.cog, span: e.span });
  }
}

// ── the Smart pin windows (src/pinstate.js): each one pin's registers, replayed bit for bit beside the run
// (P2Sim.PinRtl, p2.rtlRun: it also catches up before each pin write, so the run slows a little with each watched pin).
// pinWatch: every open window's { pin, span }; one 'pinState' message per entry ──
let pinWatch = [], pinSentAt = 0, pinTimer = 0;
const PIN_SPAN0 = 64;
// (a load's pinWatch / a pinState message: a list of { pin, span } or pins, or the older single pin (-1: none) and span)
function pinWatchOf(list, span) {
  const sp = s => s >= 0 ? Math.min(1 << 20, s | 0) : PIN_SPAN0;
  const a = Array.isArray(list) ? list : list === undefined || list === null ? [] : [{ pin: list, span }];
  return a.map(e => typeof e === 'number' ? { pin: e, span: sp(span) } : { pin: e.pin, span: sp(e.span !== undefined ? e.span : span) }).filter(e => e.pin >= 0 && e.pin <= 63);
}
// (the Scene's rows: each replay keeps its last PIN_HIST clocks - X, Y, Z, sq, R and the flags - in a ring, written by
// its onStep hook; pinHist folds them into the window's columns, the last value of each column and its flags ORed /
// ANDed. Flags: 1 out_f, 2 IN (pin_in), 4 A, 8 B, 16 signal (IN raised), 32 update (C / R taken), 64 C, 128 reset)
const PIN_HIST = 1 << 16, PIN_HM = PIN_HIST - 1;
// (the hook writes the ring its replay carries, w.hist: a copy of the simulator has its own ring
// and goes on writing that one)
function pinStep(s, w) {
  const h = w.hist, t = s.t; if (t <= h.t1) h.t0 = t;   // (a replay begun again: the ring starts over)
  const i = t & PIN_HM; h.x[i] = s.xq; h.y[i] = s.yq; h.z[i] = s.zq; h.s[i] = s.sq; h.r[i] = s.r;
  h.f[i] = (s.out & 1) | ((s.pin_in & 1) << 1) | ((s.ain & 1) << 2) | ((s.bin & 1) << 3) | ((s.sig & 1) << 4) | ((s.upd & 1) << 5) | ((s.c & 1) << 6) | (s.dirq ? 0 : 128);
  h.t1 = t;
}
function pinHistOf(w) {
  if (!w.hist) w.hist = { x: new Int32Array(PIN_HIST), y: new Int32Array(PIN_HIST), z: new Int32Array(PIN_HIST), s: new Uint16Array(PIN_HIST), r: new Int32Array(PIN_HIST), f: new Uint8Array(PIN_HIST), t0: w.s.t + 1, t1: w.s.t };
  w.onStep = pinStep;
  return w.hist;
}
// watch these pins, each replay with its ring from its first clock (the load, a window opened)
function pinWatchSet(pins) { p2.rtlWatchSet(pins); for (const w of p2.rtls) pinHistOf(w); }
function pinHist(w, from, to, n) {
  const h = w.hist; if (!h || n <= 0) return null;
  const lo = Math.max(h.t0, h.t1 - PIN_HIST + 1), per = (to - from) / n;
  const out = { n, from, to, x: [], y: [], z: [], s: [], r: [], fo: [], fa: [] };
  for (let j = 0; j < n; j++) {
    const ca = Math.ceil(from + j * per), cb = Math.min(h.t1, Math.max(ca, Math.ceil(from + (j + 1) * per) - 1));
    if (cb < lo || ca > h.t1) { out.x.push(null); out.y.push(null); out.z.push(null); out.s.push(null); out.r.push(null); out.fo.push(null); out.fa.push(null); continue; }
    const i = cb & PIN_HM; let fo = 0, fa = 255;
    for (let c = Math.max(ca, lo); c <= cb; c++) { const f = h.f[c & PIN_HM]; fo |= f; fa &= f; }
    out.x.push(h.x[i] >>> 0); out.y.push(h.y[i] >>> 0); out.z.push(h.z[i] >>> 0); out.s.push(h.s[i]); out.r.push(h.r[i] >>> 0); out.fo.push(fo); out.fa.push(fa);
  }
  return out;
}
function pinSend(force) {
  if (!p2 || !pinWatch.length) return;
  const pins = [...new Set(pinWatch.map(e => e.pin))];
  if (pins.length !== p2.rtls.length || pins.some(p => !p2.rtls.find(w => w.pin === p))) pinWatchSet(pins);
  for (const w of p2.rtls) pinHistOf(w);
  const now = performance.now(); if (!force && now - pinSentAt < (speed * p2.freq < 1e5 ? 0 : 100)) return; pinSentAt = now;   // (every frame in slow motion)
  const done = p2.rtlRun(p2.now, running ? 12 : 200);
  for (const e of pinWatch) {
    const view = p2.rtlView(e.pin);
    // (the window's rows: the last span clocks up to the replay's clock, both sides of pin.sv; the Scene's from the replay's ring)
    if (view && e.span > 0) { const t = view.t, cols = Math.min(e.span, 600); view.rows = p2.pinRows([e.pin], t - e.span, t, cols, { clk: true, full: true });
      view.hist = pinHist(p2.rtls.find(w => w.pin === e.pin), t - e.span, t, cols); view.freq = p2.freq; }
    postMessage({ type: 'pinState', run: runId, running, done, view, span: e.span });
  }
  if (!done && !running && !pinTimer) pinTimer = setTimeout(() => { pinTimer = 0; pinSend(true); }, 0);   // (a long catch-up, in pieces)
}

// ── stepping by clocks (the Clock button): run exactly n clocks from where the chip is stopped, whatever the cogs
// do (an instruction issued in those clocks runs whole, as always; breakpoints don't stop it), then stop again.
// The Smart pin window's replay is brought to the same clock.
const CLOCK_MAX = 10_000_000;
function clockStep(n, cog) {
  n = Math.max(1, Math.min(CLOCK_MAX, Math.floor(+n) || 1));
  const end = p2.now + n;
  p2.watch = null;
  while (p2.now < end && !p2.halted) {
    p2.run(end, 200_000);
    if (p2.rtl) p2.rtlRun(p2.now);
    drainDac();
  }
  p2.paused = null; step = null; skip = null; hit = null; arm();
  simGoal = p2.seconds(); wwMark();
  snapshot(map ? { debug: { ...debugState(pickCog(cog)), why: 'clock' } } : {});
}

function tick() {
  timer = 0;
  if (!p2 || !running) return;
  const wall = performance.now(), dt = Math.min(0.25, (wall - lastWall) / 1000); lastWall = wall;
  if (rp) { if (rpTick(wall)) return; snapshot({ replaying: true }); if (scope) scTick(); timer = setTimeout(tick, 0); return; }   // (v252: Share run's replay, as fast as it goes)
  simGoal += dt * speed;
  const t0 = performance.now();
  p2.paused = null;
  // run in slices until simulated time catches up or this frame's budget (about 20 ms) is spent
  while (p2.seconds() < simGoal && performance.now() - t0 < 20 && !p2.halted) {
    const clocksLeft = (simGoal - p2.seconds()) * p2.freq;
    // (to a whole clock: the chip stops between clocks nowhere, and Pause / Clock count from where it stopped)
    p2.run(Math.ceil(p2.now + Math.min(clocksLeft, p2.freq * 0.005, p2.dacLog ? 40_000 : Infinity)), 200_000);   // (short slices while DACs are logging)
    if (p2.rtl) p2.rtlRun(p2.now);                            // (the Smart pin window's replay keeps up: the run goes at its pace)
    drainDac();
    if (p2.paused !== null) break;
    if (p2.nextTime() === Infinity) { simGoal = p2.seconds(); break; }
  }
  if (p2.paused !== null) {                                   // a breakpoint or a finished step
    const h = hit || { cog: p2.paused, why: 'step' }; hit = null;
    if (h.why === 'breakpoint' && h.rule && h.rule.when) { askCond(h); return; }      // (v228-pre4: its condition first - the page's to say; the frame's goal stands, and the run takes it up again from the answer)
    stopAt(h);
    return;
  }
  noteVbases();
  const behind = simGoal - p2.seconds();
  if (behind > 0.1) simGoal = p2.seconds() + 0.1;           // can't keep up: don't let the backlog grow
  rateNote(p2.seconds());
  if (p2.halted) running = false;      // (v269-pre6: BEFORE the report - the last one said "running" of a chip whose clock had just stopped. Nothing set halted until now.)
  snapshot({ realtime: behind < 0.02 });
  if (scope) scTick();
  if (running) timer = setTimeout(tick, Math.max(0, FRAME - (performance.now() - wall)));
}

// ── headless runs for the AI assistant: a separate simulator in this thread, run as fast as possible, kept for
// queries until the next run ──────────────────────────────────────────────────────────────────────────────────
let ai = null;
const hx = v => '$' + (v >>> 0).toString(16).toUpperCase().padStart(8, '0');
// (v201) THE TERMINAL'S LINE IS ON P63 FROM THE START OF A RUN, idle high, as a Prop Plug holds a real board's RX: a
// program's async receiver then finds it when it is set up, and what is typed later arrives right (a line made
// after the receiver was running did not: P2.lineSend's known fault). Not for a DEBUG build (the debugger uses P63
// itself) nor a boot (coldBoot drives P63 high its own way, and the ROM's receiver is another).
// (v250-pre1; RossH, the forum #523: Catalyst booted from the card echoed garbage for what he typed.) AND AFTER A BOOT
// TOO: it was left out there, so the program the ROM started set its receiver up with no line on P63 and the first key
// made one under it - the known fault. coldBoot holds P63 high; the line, idle high, is the same level to the ROM
// (whose autobaud already took the Terminal's line, made at the first key).
function termLine(p, boot, debugBuild) { if (boot && typeof process !== 'undefined' && process.env && process.env.P2_LATE_LINE) return; if (!debugBuild) p.lineSend(63, [], 115200); }      // (P2_LATE_LINE: a test's - the line made at the first key, as it was after a boot until v250)
// (v224-pre6) RUN UNTIL: a private run that stops when something happens - a pin's edge or level, text from the
// program, a source line reached, a hub value - in place of "run a while, look, run again". U: [{ kind: 'pin', pin,
// want: 0 | 1 | 'rise' | 'fall' | 'any' } | { kind: 'serial', text } | { kind: 'line', file, line } | { kind: 'hub',
// addr, size, op: 'eq' | 'ne' | 'ge' | 'le' | 'change', value }]; the first met ends the run. A line is the debugger's
// own breakpoint (exact: the run stops before the line's first instruction); the others are looked at every 2,000
// clocks, so the run stops up to 2,000 clocks after - the clock it HAPPENED at is given for a pin, from the pin log.
const aiBase = f => String(f || '').toLowerCase().replace(/\\/g, '/').split('/').pop();
function aiHubVal(p, a, size) { const v = p.rdL(a & 0xFFFFF) >>> 0; return size === 1 ? v & 0xFF : size === 2 ? v & 0xFFFF : v; }
function aiWatchBegin(U) {
  const p = ai.p2, W = { U, t0: p.now, lastT: p.now, textLen: ai.text.length, prev: {}, hub: {}, res: null, notes: [] };
  const bl = [];
  U.forEach((u, i) => {
    if (u.kind === 'pin') { const w = u.pin >> 5, b = u.pin & 31; W.prev[u.pin] = (p.pinsDir[w] >>> b) & 1 ? (p.pinsOut[w] >>> b) & 1 : 'z'; }
    else if (u.kind === 'hub') W.hub[i] = aiHubVal(p, u.addr, u.size);
    else if (u.kind === 'line') {
      if (!map) { W.notes.push('no source map yet (a boot through the ROM?): the line cannot be watched'); return; }
      const want = aiBase(u.file), f = u.file ? map.files.find(x => aiBase(x) === want) : map.files[0];
      if (!f) { W.notes.push('no file "' + u.file + '" in this program (' + map.files.map(aiBase).join(', ') + ')'); return; }
      const fi = map.files.indexOf(f); let has = false; for (let k = 0; k < map.line.length && !has; k++) has = map.file[k] === fi && map.line[k] === u.line;
      if (!has) { W.notes.push('line ' + u.line + ' of ' + aiBase(f) + ' makes no code: give a line with an instruction or a statement'); return; }
      bl.push([f, u.line]); u._f = f;
    }
  });
  if (bl.length) {
    setBreakpoints(bl); W.bp = true; skip = null; hit = null;
    // a cog standing ON one of the lines now: the run goes on from there and stops when the line comes up AGAIN
    for (const c of p.cogs) { if (!c.running) continue; const L = hereOf(c); if (!L) continue; const key = keyOf(L.site); if (!bpLines.has(key)) continue;
      if (L.kind === 'spin') lastSpin[c.id] = key; else if (!skip) skip = { cog: c.id, addr: L.addr }; }
  }
  return W;
}
function aiWatchCheck(W) {
  const p = ai.p2, U = W.U;
  if (W.bp && p.paused !== null) {
    const c = p.cogs[hit ? hit.cog : p.paused], L = c && hereOf(c), file = L ? map.files[map.file[L.site]] : null, line = L ? map.line[L.site] : null; hit = null;
    let i = U.findIndex(u => u.kind === 'line' && u._f === file && u.line === line); if (i < 0) i = U.findIndex(u => u.kind === 'line');
    W.res = { met: true, condition: i, what: 'line ' + line + ' of ' + aiBase(file) + ' reached by cog ' + c.id + ' (stopped before it runs)', clock: p.now, cog: c.id }; return true;
  }
  let best = null;
  if (U.some(u => u.kind === 'pin')) {
    if (p.flushWaves) p.flushWaves();
    const log = p.log; let k = log.length; while (k > 0 && log[k - 1].t > W.lastT) k--;
    for (; k < log.length && !best; k++) { const e = log[k];
      for (let i = 0; i < U.length; i++) { const u = U[i]; if (u.kind !== 'pin') continue;
        const w = u.pin >> 5, b = u.pin & 31, lv = ((w ? e.d1 : e.d0) >>> b) & 1 ? ((w ? e.o1 : e.o0) >>> b) & 1 : 'z', pv = W.prev[u.pin];
        if (lv === pv) continue; W.prev[u.pin] = lv;
        const ok = u.want === 'any' ? pv !== 'z' || lv !== 'z' : u.want === 'rise' ? lv === 1 : u.want === 'fall' ? lv === 0 && pv === 1 : lv === u.want;
        if (ok && !best) best = { met: true, condition: i, what: 'P' + u.pin + ' went ' + (pv === 'z' ? 'from not driven' : 'from ' + pv) + ' to ' + (lv === 'z' ? 'not driven' : lv), clock: e.t }; } }
    if (log.length) W.lastT = Math.max(W.lastT, log[log.length - 1].t);
    // (a level that already holds when the run begins)
    if (!best && W.first === undefined) for (let i = 0; i < U.length && !best; i++) { const u = U[i]; if (u.kind === 'pin' && (u.want === 0 || u.want === 1) && W.prev[u.pin] === u.want && W.t0 === p.now) best = { met: true, condition: i, what: 'P' + u.pin + ' is already ' + u.want, clock: p.now }; }
    W.first = false;
  }
  for (let i = 0; i < U.length && !best; i++) { const u = U[i];
    if (u.kind === 'serial') { if (ai.text.length < W.textLen) W.textLen = 0; const at = ai.text.indexOf(u.text, Math.max(0, W.textLen)); if (at >= 0) best = { met: true, condition: i, what: 'the program sent ' + JSON.stringify(u.text), clockAbout: p.now }; }
    else if (u.kind === 'hub') { const v = aiHubVal(p, u.addr, u.size), was = W.hub[i];
      const ok = u.op === 'change' ? v !== was : u.op === 'ne' ? v !== (u.value >>> 0) : u.op === 'ge' ? v >= u.value : u.op === 'le' ? v <= u.value : v === (u.value >>> 0);
      if (ok) best = { met: true, condition: i, what: (u.name ? u.name + ' (hub $' + u.addr.toString(16).toUpperCase() + ')' : 'hub $' + u.addr.toString(16).toUpperCase()) + ' = ' + v + ' ($' + v.toString(16).toUpperCase() + ')' + (u.op === 'change' ? ', was ' + was : ''), value: v, clockAbout: p.now }; }
  }
  if (best) { W.res = best; return true; }
  return false;
}
function aiWatchEnd(W, ran) {
  const p = ai.p2;
  if (W.bp) { setBreakpoints([]); skip = null; hit = null; p.paused = null; }
  const r = W.res || { met: false, note: 'none of the conditions was met in the ' + ran.toLocaleString('en-US') + ' clocks run' };
  r.stoppedAtClock = p.now; if (W.notes.length) r.problems = W.notes;
  return r;
}
function aiStep(clocks, maxMs, U) {
  const p = ai.p2, start = p.now, end = p.now + clocks, t0 = performance.now();
  const W = U && U.length ? aiWatchBegin(U) : null, CH = W ? 2000 : 2_000_000;
  ai.until = undefined;
  if (W && aiWatchCheck(W)) { ai.until = aiWatchEnd(W, 0); return true; }
  while (p.now < end && !p.halted && performance.now() - t0 < maxMs) {
    p.run(Math.min(end, p.now + CH), 2_000_000);
    if (W && aiWatchCheck(W)) break;
    if (p.nextTime() === Infinity) break;
  }
  if (p.flushWaves) p.flushWaves();               // (smart pin outputs into the pin log)
  if (W) { ai.until = aiWatchEnd(W, p.now - start); if (ai.until.met) return true; }
  return p.now >= end || p.halted || p.nextTime() === Infinity;
}
// what of the pins' history the assistant's simulator still has: the clock the pin log starts at (its oldest part is
// dropped in a long run) and the stretches where a smart pin's output had too many edges to keep. Before v97 neither
// was said: an edge count or an edge list was simply short, and looked like the whole truth.
function aiKept(pins, from, to) {
  const p = ai.p2, out = {};
  if (p.logDropped && p.log.length && p.log[0].t > from) { out.historyFrom = p.log[0].t; out.historyNote = 'pin changes before clock ' + p.log[0].t + ' are no longer kept (a long run): edges and counts cover the clocks from there on'; }
  const G = p.waveGaps, nk = {};
  if (G) for (let i = 0; i < G.length; i += 3) { const pin = G[i + 2]; if ((pins && !pins.includes(pin)) || G[i + 1] <= from || G[i] >= to) continue; const L = nk['P' + pin] || (nk['P' + pin] = []), l = L[L.length - 1]; if (l && G[i] <= l[1]) l[1] = Math.max(l[1], G[i + 1]); else L.push([G[i], G[i + 1]]); }
  if (Object.keys(nk).length) { out.notKept = nk; out.notKeptNote = 'smart pin outputs toggling too fast to keep every edge: [from clock, to clock] stretches whose edges are missing from the lists and counts (the pin did toggle there)'; }
  return out;
}
function aiSummary() {
  const p = ai.p2;
  const pins = [];
  for (let pin = 0; pin < 64; pin++) {
    const w = pin >> 5, b = pin & 31; let edges = 0, last = null, first = null, prev = null, hi = 0, tPrev = null;
    for (const e of p.log) { const v = ((w ? e.o1 : e.o0) >>> b) & 1, d = ((w ? e.d1 : e.d0) >>> b) & 1, lv = d ? v : null;
      if (lv !== prev) { if (prev !== null) { edges++; if (first === null) first = e.t; last = e.t; } prev = lv; } }
    const mode = p.smart[pin].mode >>> 0, driven = ((p.pinsDir[w] >>> b) & 1);
    if (edges || mode || driven) pins.push({ pin, mode: mode ? hx(mode) : 0, dir: driven, out: (p.pinsOut[w] >>> b) & 1, edges,
      span: edges > 1 ? [first, last] : null });
  }
  return {
    clocks: p.now, seconds: +p.seconds().toFixed(9), freq: p.freq, halted: !!p.halted, halted_why: p.halted ? String(p.halted) : undefined, resets: p.resets ? p.resets : undefined, reset_note: p.resets ? 'the program reset the chip with HUBSET ' + p.resets + ' time' + (p.resets === 1 ? '' : 's') + ' (last at ' + (+p.resetAt).toFixed(6) + ' s): the boot ROM ran again - a flash or SD boot starts the program over; a program only in RAM is gone - the ROM waits for a serial load, then gives up' : undefined,
    cogs: p.cogs.map(c => ({ id: c.id, running: !!c.running, pc: c.running ? '$' + p.userPc(c).toString(16).toUpperCase() : null,
      waiting: c.running && c.t === Infinity, loc: c.running && map ? (L => L && { file: map.files[map.file[L.site]], line: map.line[L.site] })(hereOf(c)) : null })),
    debugOutput: ai.text.slice(-6000), debugOutputTruncated: ai.text.length > 6000, otherSerial: Object.fromEntries(Object.entries(ai.other).map(([k, v]) => [k, v.slice(-1500)])),
    pins, ...aiKept(null, 0, p.now),
    board: ai.board && (ai.board.psram || ai.board.flash || ai.board.sd || ai.board.boot || ai.board.usbKbd !== null && ai.board.usbKbd !== undefined || ai.board.hyper !== null && ai.board.hyper !== undefined || ai.board.hyperError) ? aiBoard() : undefined,
    addons: (p.aos && p.aos.length) || (p.aoBad && p.aoBad.length) ? p.addonsNow().map(a => ({ name: a.name, addon: a.type, pins: Object.fromEntries(Object.entries(a.pins).map(([k, v]) => [k, 'P' + v])), drives: a.drives, nodes: a.nodes, view: a.view, status: a.status, notes: a.notes, history: a.history, signals: a.signals && a.signals.length ? a.signals : undefined, calls: a.calls, warning: a.warning, error: a.error ? 'STOPPED - its ' + a.error.during + ' threw: ' + a.error.message : undefined })) : undefined,
    padReceivers: p.circ && p.circ.pads.length ? Object.fromEntries(Object.entries(p.circView().pads).map(([k, v]) => ['P' + k, { mode: v.mode, in: v.in, volts: +(v.v || 0).toFixed(3) }])) : undefined,
    breadboard: p.circ && p.circ.user ? (v => ({ nodes: Object.fromEntries(Object.entries(v.nodes).map(([k, x]) => [k, +x.toFixed(4)])),
      parts: v.parts.map(q => ({ id: q.id, kind: q.kind, nets: q.nets.join(' '), ...(q.pos !== undefined ? { pos: q.pos } : {}), ...(q.pressed !== undefined ? { pressed: q.pressed } : {}), ...(q.on !== undefined ? { on: q.on } : {}), ...(q.light !== undefined ? { light: q.light } : {}),
        ...(q.kind === 'nmos' || q.kind === 'pmos' ? { part: q.model, state: q.st === 'lim' ? 'lim (LIMITING the current: not a closed switch)' : q.st, mA: +((q.i || 0) * 1e3).toFixed(3), ...(q.st === 'on' ? { ron_ohms: +(+q.ron).toPrecision(3) } : {}) } : q.kind === 'npn' || q.kind === 'pnp' ? { part: q.model, state: q.st, mA: +((q.i || 0) * 1e3).toFixed(3) } : {}), ...(q.kind === 'led' ? { avgCurrent_mA: +(((q.glowI ?? q.i) || 0) * 1e3).toFixed(3), mA: +((q.i || 0) * 1e3).toFixed(3) } : {}) })), errors: ai.circuitErrors && ai.circuitErrors.length ? ai.circuitErrors : undefined }))(p.circView()) : undefined,
    profile: (() => { const r = profileReport(); if (!r) return undefined; let total = r.other + r.debug; for (const l of r.lines) total += l[2];
      // (v224; findings 3) The list was the 25 lines with the most clocks and did not say so: read as the whole profile, a
      // game loop of 400 lines looked as if it had run five of them. Now 40, how many lines there are in all and what the
      // ones left out add up to - and the lines where the cogs were BUSY, which waiting lines otherwise crowd out.
      const row = ([file, line, clk, n, wait, hits]) => ({ file, line, clocks: clk, seconds: +(clk / p2.freq).toPrecision(4), hits, instructions: n, pct: +(100 * clk / total).toFixed(2), waitingClocks: wait });
      const byClk = r.lines.slice().sort((a, b) => b[2] - a[2]), SHOWN = 40, rest = byClk.slice(SHOWN).reduce((s, l) => s + l[2], 0);
      return { clocksCounted: total, note: `clocks per source line (all cogs), including waiting; seconds = the clocks at the clock frequency now; hits = the times the line was come to (a Spin2 line once a pass, an assembly line each run); entered = the times a Spin2 method was called or a cog started on it, by its first statement (a method not listed was not entered since the profile began); debug = time in DEBUG. ${r.lines.length} lines have clocks: "lines" is the ${Math.min(SHOWN, r.lines.length)} with the most${byClk.length > SHOWN ? `, and the other ${byClk.length - SHOWN} add up to ${rest.toLocaleString('en-US')} clocks (restClocks)` : ''}; "busiest" is the 20 with the most clocks NOT spent waiting`,
        entered: (r.entries || []).slice().sort((a, b) => b[2] - a[2]).slice(0, 40).map(e => ({ file: e[0], line: e[1], times: e[2] })),      // (v260-pre5) Spin methods by the times they were entered - the line is the statement a call arrives at: its method's first
        debug: r.debug, unmapped: r.other, linesWithClocks: r.lines.length, restClocks: rest, lines: byClk.slice(0, SHOWN).map(row),
        busiest: r.lines.slice().sort((a, b) => (b[2] - (b[4] || 0)) - (a[2] - (a[4] || 0))).slice(0, 20).map(l => ({ file: l[0], line: l[1], busyClocks: l[2] - (l[4] || 0), instructions: l[3] })) }; })(),
  };
}
// the private run's board after the run: the flash's sectors that hold data, the card's files
function aiBoard() {
  const p = ai.p2, B = ai.board, out = { timing: B.timing }; if (B.boot) out.boot = B.boot;
  if (B.psram) out.psram = { chips: B.psram, pins: 'CSn P57, CLK P56, data P55 downwards (4 a chip)' };
  if (B.flash && p.fl) { const used = []; for (const [k, pg] of p.fl.mem.pages) if (pg.b.some(x => x !== 0xFF)) used.push(k); used.sort((a, b) => a - b);
    out.flash = { pins: 'CS# P61, CLK P60, DI P59, DO P58', sectorsWithData: used.length, firstSectors: used.slice(0, 16).map(k => '$' + (k * 4096).toString(16).toUpperCase()), note: 'erased ($FF) at the start of each test_program run, then board.flash_data and (boot: flash) the program; read it with inspect_run what flash' }; }
  if (B.sd && p.sd) { let fs; try { const f = P2Sim.fatOpen(p.sd.card.mem, p.sd.card.sectors); fs = f ? f.files.filter(x => !x.dir).slice(0, 60).map(x => ({ path: x.path, size: x.size })) : 'no FAT file system found on the card'; } catch (e) { fs = 'the card\'s file system could not be read: ' + (e.message || e); }
    out.sd = { pins: P2Sim.sdPinsText(p.sd.P) + (p.sd.P.base === null ? ' (SPI: CS P60, CLK P61, DI P59, DO P58)' : ' (SPI there: CS = DAT3, DI = CMD, DO = DAT0)'), bus: p.sdView(0).bus, files: fs, note: 'read a file with inspect_run what sd_file (path)' }; }
  if (p.uk) { const u = p.ukState(); out.usb_keyboard = { pins: 'D- P' + u.pins[0] + ', D+ P' + u.pins[1] + ' (low speed)', address: u.address, configured: u.configured, leds: u.leds, reportsSent: u.reports, keysWaiting: u.waiting, requests: u.log.slice(-16).map(e => e.text), notes: u.notes.map(e => e.text) }; }
  if (p.hy && p.hy.some(Boolean)) out.hyper = hyBrief(p);
  else if (B.hyperError) out.hyper = { error: B.hyperError + ' - no HyperRAM / HyperFlash chip was fitted' };
  return out;
}
// the HyperRAM / HyperFlash board in a few words: where it is, each chip's state, the last transfers, the notes
function hyBrief(p) {
  const v = p.hyView(0, 0, 16), hx = (x, n) => '$' + x.toString(16).toUpperCase().padStart(n, '0');
  const pins = c => `${c.kind === 'flash' ? 'HyperFlash' : 'HyperRAM'}: DQ0..7 P${c.pins.dq}..P${c.pins.dq + 7}, CK P${c.pins.ck}, RWDS P${c.pins.rwds}, CS# P${c.pins.cs}, RESET# ${c.pins.rst >= 0 ? 'P' + c.pins.rst + ' (low until driven high)' : 'none (tied high)'}`;
  const one = c => !c ? null : c.kind === 'ram' ? { chip: c.slot, kind: 'ram', pins: pins(c), reset: c.reset ? 'high' : 'LOW: takes nothing', cr0: c.cr0.map(x => hx(x, 4)), latencyClocks: c.latency[0], transfers: c.bursts }
    : { chip: c.slot, kind: 'flash', pins: pins(c), reset: c.reset ? 'high' : 'LOW: takes nothing', status: hx(c.sr, 2), vcr: hx(c.vcr, 4), latencyClocks: c.latency, mode: c.mode, busy: c.busy ? c.busyWhat + ', ' + (c.busyLeft * 1e3).toFixed(2) + ' ms left' : false, pagesWritten: c.pages, transfers: c.bursts };
  return { board: v.board !== null ? `the HyperRAM / HyperFlash board on P${v.board}..P${v.board + 15}` : 'chips on pins of their own', chips: v.chips.map(one),
    buses: v.chips[0] && v.chips[1] ? (v.chips[0].pins.dq === v.chips[1].pins.dq ? 'one shared bus' : 'two buses') : 'one chip',
    last: v.log.slice(-24).map(e => `${(e.t0 / p.freq * 1e3).toFixed(4)} ms chip ${e.slot} (${e.chip}) ${e.name} ${hx(e.addr, 6)}${e.n ? ' ' + e.n + ' bytes' : ''}${e.masked ? ' (' + e.masked + ' masked)' : ''}${e.data !== undefined ? ' = ' + hx(e.data, 4) : ''} ${e.mhz} MHz`),
    notes: v.warns.slice(-12).map(w => w.text), noteCounts: v.wcount };
}
function aiQuery(q) {
  const p = ai.p2;
  switch (q.what) {
    case 'flash': {
      if (!p.fl) return { error: 'no flash fitted in this run: test_program board { flash: true }' };
      const a = (q.addr | 0) & 0xFFFFFF, n = Math.min(4096, q.len || 64), b = []; for (let i = 0; i < n; i++) b.push(p.fl.mem.get(a + i));
      return { addr: '$' + a.toString(16).toUpperCase(), hex: b.map(x => x.toString(16).toUpperCase().padStart(2, '0')).join(' ') };
    }
    case 'psram': {
      if (!p.ps || !p.ps.chips) return { error: 'no PSRAM fitted in this run: test_program board { psram: 1 }' };
      const c = p.ps.chips[Math.max(0, Math.min(p.ps.chips.length - 1, q.chip | 0))], a = (q.addr | 0) & 0xFFFFFF, n = Math.min(4096, q.len || 64), b = []; for (let i = 0; i < n; i++) b.push(c.mem.get(a + i));
      return { chip: q.chip | 0, addr: '$' + a.toString(16).toUpperCase(), hex: b.map(x => x.toString(16).toUpperCase().padStart(2, '0')).join(' '), note: 'what was never written reads as the chip\'s power-on noise' };
    }
    case 'hyper': {
      if (!p.hy || !p.hy.some(Boolean)) return { error: 'no HyperRAM / HyperFlash chip in this run: test_program board { hyper: 16 } (the board on P16..P31) or { hyper: { chips: [{ kind: \'ram\', dq, ck, rwds, cs, rst }, ...] } }' };
      const d = (q.chip === 'ram' ? p.hr : q.chip === 'flash' ? p.hf : p.hy[q.chip | 0]) || p.hy.find(Boolean), fl = d.fl, mem = d.mem; a = Math.max(0, q.addr | 0) % (fl ? 0x2000000 : 0x1000000), n = Math.min(4096, q.len || 64), b = []; for (let i = 0; i < n; i++) b.push(mem.get(a + i));
      return { chip: d.slot, kind: fl ? 'flash' : 'ram', addr: '$' + a.toString(16).toUpperCase(), hex: b.map(x => x.toString(16).toUpperCase().padStart(2, '0')).join(' '), ...hyBrief(p), note: fl ? 'byte addresses (a word address x 2); erased = $FF' : 'byte addresses (a word address x 2; die 1 from $800000); what was never written reads as power-on noise' };
    }
    case 'usb_keyboard': return p.uk ? p.ukState() : { error: 'no USB keyboard in this run: test_program board { usb_keyboard: 16 } (the D- pin, an even one; D+ is the next)' };
    case 'sd_file': {
      if (!p.sd) return { error: 'no SD card fitted in this run: test_program board { sd: true }' };
      const f = P2Sim.fatOpen(p.sd.card.mem, p.sd.card.sectors); if (!f) return { error: 'no FAT file system found on the card' };
      const want = String(q.path || '').replace(/^\/+/, '').toLowerCase(), x = f.files.find(y => !y.dir && y.path.toLowerCase() === want);
      if (!x) return { error: 'no such file on the card: ' + q.path, files: f.files.filter(y => !y.dir).slice(0, 60).map(y => y.path) };
      const b = f.read(x), n = Math.min(b.length, q.len || 4000), part = b.subarray(0, n), text = Array.from(part).every(c => c === 9 || c === 10 || c === 13 || (c >= 32 && c < 127));
      return { path: x.path, size: b.length, shown: n, ...(text ? { text: String.fromCharCode(...part) } : { hex: Array.from(part.subarray(0, 1024)).map(c => c.toString(16).toUpperCase().padStart(2, '0')).join(' ') }) };
    }
    case 'regs': case 'lut': {
      const c = p.cogs[q.cog | 0]; const src = q.what === 'regs' ? withPend(c, Array.from(p.userRegs(c))) : c.lut;
      const a = Math.max(0, q.from | 0), b = Math.min(q.what === 'regs' ? 0x1FF : 0x1FF, q.to ?? a + 31);
      const out = {}; for (let i = a; i <= b && i < a + 256; i++) out['$' + i.toString(16).toUpperCase()] = hx(src[i]);
      return { cog: c.id, running: !!c.running, pc: p.userPc(c), c: c.c, z: c.z, values: out };
    }
    case 'hub': {
      const a = (q.addr | 0) & 0xFFFFF, n = Math.min(4096, q.len || 64), longs = [];
      for (let i = 0; i < n; i += 4) longs.push(hx(p.rdL((a + i) & 0xFFFFF)));
      return { addr: '$' + a.toString(16).toUpperCase(), longs };
    }
    case 'pins': {
      const from = q.from ?? 0, to = q.to ?? p.now, res = {};
      for (const pin of (q.pins || []).slice(0, 16)) {
        const w = pin >> 5, b = pin & 31, ev = []; let prev = undefined;
        for (const e of p.log) { if (e.t > to) break; const d = ((w ? e.d1 : e.d0) >>> b) & 1, v = d ? ((w ? e.o1 : e.o0) >>> b) & 1 : 'z';
          if (v !== prev) { if (e.t >= from) ev.push([e.t, v]); else ev[0] = [from, v]; prev = v; } }
        res['P' + pin] = ev.length > (q.max || 400) ? { first: ev.slice(0, q.max || 400), more: ev.length - (q.max || 400) } : ev;
      }
      return { clocksPerSecond: p.freq, from, to, edges: res, ...aiKept((q.pins || []).slice(0, 16), from, to), note: 'each entry is [clock, level]; z = not driven' };
    }
    case 'dac': {
      const from = q.from ?? 0, to = q.to ?? p.now, res = {};
      for (const pin of (q.pins || []).slice(0, 8)) {
        const ev = (p.dacLog || []).filter(e => e.pin === pin && e.t >= from && e.t <= to).map(e => e.lo !== undefined ? [e.t, Number.isNaN(e.v) ? null : +e.v.toFixed(2), e.lo, e.hi] : [e.t, Number.isNaN(e.v) ? null : +e.v.toFixed(2)]);
        res['P' + pin] = ev.length > (q.max || 600) ? { every: Math.ceil(ev.length / (q.max || 600)), samples: ev.filter((_, i) => i % Math.ceil(ev.length / (q.max || 600)) === 0) } : ev;
      }
      return { note: 'each entry is [clock, level 0..255]; a pin fed by the colour-space converter in NTSC/PAL mode has [clock, luma level, lowest, highest]: the chroma subcarrier swings the pin between lowest and highest (its clock-by-clock waveform is in the Virtual P2 trace); converter outputs are timed as they reach the pin, 5 clocks after their input', levels: res };
    }
    case 'smart': {
      const sp = p.smart[q.pin & 63], m = sp.mode >>> 0;
      return { pin: q.pin & 63, wrpin: hx(m), mode: '%' + ((m >>> 1) & 31).toString(2).padStart(5, '0'), x: hx(sp.x), y: hx(sp.y), z: hx(sp.z), in: p.flagAt ? p.flagAt(sp, p.now) : null };
    }
    case 'serial': return { debug: ai.text.slice(-(q.chars || 20000)), other: ai.other };
  }
  if (q.what === 'addons') { const s = aiSummary(); return s.addons ? { addons: s.addons } : { error: 'this run has no add-ons' }; }
  // (v242-pre8) one add-on's status: as it was at a time (at: a clock, or at_s: seconds), and its log between two (from / to, from_s / to_s)
  if (q.what === 'addon') { const p = ai.p2, T = (c, sec) => sec !== undefined && sec !== null ? +sec : c !== undefined && c !== null ? p.seconds(+c) : undefined;
    if (!q.name) return { error: 'give name: the add-on\'s name on the board' + (p.aos && p.aos.length ? ' (there: ' + p.aos.map(x => x.name).join(', ') + ')' : ' (this run has no add-ons)') };
    return p.addonStatus(q.name, { at: T(q.at, q.at_s), from: T(q.from, q.from_s), to: T(q.to, q.to_s), max: q.max }); }
  return { error: 'unknown query ' + q.what };
}
function aiMessage(m) {
  try {
    if (m.type === 'ai-run' && m.replay) {
      // (v252) A SHARE RUN FILE REPLAYED IN PRIVATE (test_program run_file): the run's own start - as the page's load
      // does it - and its inputs met at their clocks, to the clock it was saved at; then inspect_run, continue_run...
      const R = m.replay, S0 = R.start || {}, p = new P2Sim(); p.logLimit = 400_000; p.dacTrace = true;
      p.setXtal(S0.xtal || 0); p.setXtalHint(S0.xtalHint || 0);
      if (S0.adcSpread) p.setAdcSpread(S0.adcSpread, S0.adcSeed); p.setIdeal(!!S0.ideal); if (S0.rndBoot) p.setRndBoot(S0.rndBoot);
      ai = { p2: p, text: '', other: {} }; p2 = p;
      const dbgPin = m.debugPin ?? 62;
      p.onSerial = (pin, byte) => { const ch = byte === 13 ? '' : byte === 10 || byte >= 32 && byte < 127 ? String.fromCharCode(byte) : '<$' + byte.toString(16) + '>';
        if (pin === dbgPin) { ai.text += ch; if (ai.text.length > 200000) ai.text = ai.text.slice(-100000); } else { ai.other[pin] = (ai.other[pin] || '') + ch; if (ai.other[pin].length > 20000) ai.other[pin] = ai.other[pin].slice(-10000); } };
      if (S0.boot) p.coldBoot(); else p.load(new Uint8Array(S0.image));
      termLine(p, !!S0.boot, !!S0.debugBuild);
      if (S0.psram) p.setPsram(S0.psram, S0.psTiming);
      if (S0.flash) p.setFlash(S0.flash, memIn(new P2Sim.PsMem(0, null), R.mem && R.mem.flash));
      if (S0.sd) { const c = R.mem && R.mem.sd; p.setSd(S0.sd, P2Sim.sdCard(memIn(new P2Sim.SdMem(), c ? c.pages : []), c ? c.sectors : undefined, c ? c.label : undefined), Number.isInteger(S0.sdBase) ? { base: S0.sdBase } : undefined); }
      if (S0.pulls) p.setPulls(S0.pulls);
      if (S0.usbKbd !== undefined && S0.usbKbd !== null && S0.usbKbd >= 0) p.setUsbKbd(S0.usbKbd);
      if (S0.hyper !== undefined && S0.hyper !== null && S0.hyper !== -1) { const H = R.mem && R.mem.hyper, hm = Array.isArray(H) ? H : [null, H]; p.setHyper(S0.hyper, S0.hyTiming, hm.map(x => x ? memIn(new P2Sim.PsMem(0, null, 0x1FFFFFF), x) : null)); }
      if (S0.addons && S0.addons.length) p.setAddons(S0.addons);
      if (S0.circuit) ai.circuitErrors = p.setCircuit(S0.circuit);
      setMap(m.lineMap || null);
      let done = true;
      for (const [t, e] of R.events || []) { if (t > p.now) done = aiStep(t - p.now, m.maxMs || 60000); if (!done) break; applyEvent(e); }
      if (done && R.at.clock > p.now) done = aiStep(R.at.clock - p.now, m.maxMs || 60000);
      postMessage({ type: 'ai', id: m.id, result: { finished: done, replayed: { savedAt: R.at, reached: { clock: p.now, instructions: p.instructions } }, ...aiSummary() } });
    } else if (m.type === 'ai-run') {
      const p = new P2Sim(); p.logLimit = 400_000;   // (the simulator drops the log's oldest quarter when full, and counts it: aiKept)
      p.setXtal(m.xtal || 0); p.setXtalHint(m.xtalHint || 0);
      if (m.adcSpread) p.setAdcSpread(m.adcSpread, m.adcSeed);
      ai = { p2: p, text: '', other: {} };
      p2 = p;                               // (this thread runs only the assistant's simulator: the debugger helpers use p2)
      p.onSerial = (pin, byte) => { const ch = byte === 13 ? '' : byte === 10 || byte >= 32 && byte < 127 ? String.fromCharCode(byte) : '<$' + byte.toString(16) + '>';
        if (pin === (m.debugPin ?? 62)) { ai.text += ch; if (ai.text.length > 200000) ai.text = ai.text.slice(-100000); }
        else { ai.other[pin] = (ai.other[pin] || '') + ch; if (ai.other[pin].length > 20000) ai.other[pin] = ai.other[pin].slice(-10000); } };
      if (m.wires && m.wires.length) p.setWires(m.wires);
      for (const [pin, lv] of m.inputs || []) p.setInput(pin, lv);
      // (v203) THE BOOT PATH of a private run: board.boot 'flash' - Load flash is done for real on a board of its own
      // (the compiler's flash loader programs the chip), then THIS chip powers on with P61 pulled up and P59 down and
      // its ROM boots from the flash at once; 'sd' - the program is _BOOT_P2.BIX on the card, P60 pulled up, and the
      // ROM boots it. The clocks count from power-on. The source map is set when the ROM's work starts the program
      const B0 = m.board || {}, boot = B0.boot === 'flash' || B0.boot === 'sd' ? B0.boot : null;
      let bootMem = null, bootNote = null;
      if (boot === 'flash') {
        bootMem = new P2Sim.PsMem(0, null);
        for (const f of B0.flashData || []) { const b = f.bytes; for (let i = 0; i < b.length; i++) bootMem.set((f.addr + i) & 0xFFFFFF, b[i]); }
        const q = new P2Sim(); q.load(m.loaderImage); q.setFlash('ideal', bootMem); q.setPulls({ 61: 1, 59: 2 });
        let last = null, quiet = 0, wrote = false;
        for (let i = 0; i < 600 && quiet < 3; i++) { q.run(q.now + 1_000_000); q.devRun(q.fl, q.now); const L = q.fl.log, e = L[L.length - 1] || null; if (L.some(x => x.name === 'PAGE PROGRAM')) wrote = true; quiet = wrote && e === last ? quiet + 1 : 0; last = e; }
        if (!wrote) throw new Error('the flash loader did not program the flash');
        bootNote = { mode: 'flash', loadFlash: 'the flash loader programmed ' + bootMem.pages.size + ' sector(s) in ' + Math.round(q.seconds() * 1e3) + ' ms (on its own run, not counted)', pulls: 'P61 up, P59 down: the ROM boots from the flash at once' };
      } else if (boot === 'sd') bootNote = { mode: 'sd', pulls: 'P60 up (the card): the ROM reads _BOOT_P2.BIX from the card\'s FAT32' };
      if (boot) { p.coldBoot(); p2 = p; } else p.load(m.image);
      // (v197) THE BOARD of the private run, as the Chips panel fits the person's: PSRAMs (P57 / P56 / P55 down), the
      // boot flash (P61..P58; erased at the start of each run), an SD card (P60 CS / P61 CLK / P59 / P58) built as FAT32
      // from the files given; and the terminal's line on P63 (serialIn)
      let hyErr = null;
      { const B = m.board || {}, T = B.timing === 'ideal' ? 'ideal' : 'real';
        if (B.psram) p.setPsram([1, 2, 4, 8].includes(B.psram | 0) ? B.psram | 0 : 1, T);
        if (B.flash || boot === 'flash') { const fm = bootMem || new P2Sim.PsMem(0, null); if (!bootMem) for (const f of B.flashData || []) { const b = f.bytes; for (let i = 0; i < b.length; i++) fm.set((f.addr + i) & 0xFFFFFF, b[i]); } p.setFlash(T, fm); }
        if ((B.sd || boot === 'sd') && boot !== 'flash') p.setSd(T, P2Sim.sdCard(P2Sim.fatBuild((B.files || []).map(f => ({ path: f.path, bytes: new Uint8Array(f.bytes) }))), undefined, 'FAT32'), Number.isInteger(B.sdBase) && boot !== 'sd' ? { base: B.sdBase } : undefined);
        if (boot) p.setPulls(boot === 'flash' ? { 61: 1, 60: 2, 59: -1 } : { 61: 2, 60: 1, 59: 2 });
        if (B.usbKbd !== undefined && B.usbKbd !== null && B.usbKbd >= 0) { p.setUsbKbd(B.usbKbd); if (B.usbType) p.uk.later = String(B.usbType); }   // (v258-pre3; its text is typed once the program has configured it)
        if (B.hyper !== undefined && B.hyper !== null && B.hyper !== -1) { const fm = new P2Sim.PsMem(0, null, 0x1FFFFFF); for (const f of B.hyperFlashData || []) { const b = f.bytes; for (let i = 0; i < b.length; i++) fm.set(f.addr + i, b[i]); } const L = P2Sim.HY.chips(B.hyper), e = p.setHyper(B.hyper, T, L ? L.map(c => c && c.kind === 'flash' ? fm : null) : null); if (e) hyErr = e; }   // (v258-pre5 / pre6: the HyperRAM board, or one or two chips on pins of their own; a flash starts erased but for hyper_flash_data)
        if (m.addons && m.addons.length) p.setAddons(m.addons);       // (add-ons: v239-pre5)
        ai.board = { psram: B.psram ? p.ps && p.ps.chips ? p.ps.chips.length : B.psram | 0 : 0, flash: !!p.fl, sd: !!p.sd, usbKbd: p.uk ? p.uk.e : null, hyper: p.hy && p.hy.some(Boolean) ? (p.hyBoardBase !== null ? p.hyBoardBase : { chips: p.hy.map(d => d && d.spec) }) : null, hyperError: hyErr || undefined, timing: T, boot: bootNote }; }
      if (m.circuit) ai.circuitErrors = p.setCircuit(m.circuit);
      for (const [id, pr] of m.parts || []) p.setPart(id, pr);
      for (const [id, w] of m.wavs || []) P2Sim.addWav(id, w.rate, w.data);
      for (const [pin, v] of m.analog || []) p.setSource(pin, v);
      if (boot) { setMap(null); const sc = p.startCog.bind(p); p.startCog = (...a) => { p.startCog = sc; setMap(m.lineMap); bootNote.programStartedAtClock = p.now; bootNote.programStartedAt_ms = +(p.seconds() * 1e3).toFixed(3); return sc(...a); }; }
      else setMap(m.lineMap);
      if (m.profile) setProfiling(true);
      // (the terminal's text is typed a while into the run - serialAt clocks, 5,000,000 unless given - so the program has set its receiver up)
      let done, typed = 0;
      termLine(p, !!boot, m.debug);
      if (m.serialIn && m.serialIn.length) { typed = Math.max(0, Math.min(m.clocks, m.serialAt ?? 5_000_000)); aiStep(typed, m.maxMs || 15000); p.lineSend(63, m.serialIn, m.baud || 115200); }
      done = aiStep(m.clocks - typed, m.maxMs || 15000, m.until);
      postMessage({ type: 'ai', id: m.id, result: { finished: done, until: ai.until, ...aiSummary() } });
    } else if (m.type === 'ai-more') {
      if (!ai) return postMessage({ type: 'ai', id: m.id, result: { error: 'no run yet' } });
      for (const [pin, v] of m.analog || []) ai.p2.setSource(pin, v);
      for (const [pin, lv] of m.inputs || []) ai.p2.setInput(pin, lv);
      for (const [id, pr] of m.parts || []) ai.p2.setPart(id, pr);
      if (m.serialIn && m.serialIn.length) ai.p2.lineSend(63, m.serialIn, m.baud || 115200);
      if (m.usbType || m.usbKeys) usbKeyDo(ai.p2, { text: m.usbType || undefined, keys: m.usbKeys });
      const done = aiStep(m.clocks, m.maxMs || 15000, m.until);
      postMessage({ type: 'ai', id: m.id, result: { finished: done, until: ai.until, ...aiSummary() } });
    } else if (m.type === 'ai-addon-editor') {       // (v249) one command of an add-on's editor part, on the project it is given: what it wants done (the page does it)
      postMessage({ type: 'ai', id: m.id, result: VAddons.editorRun(m.text, m.command, m.args, m.project) });
    } else if (m.type === 'ai-addon-check') {
      postMessage({ type: 'ai', id: m.id, result: VAddons.check(m.text) });
    } else if (m.type === 'ai-addon-preview') {      // (v239-pre6) an add-on with no chip: its window's text, its settings with the defaults in, its view at power-on
      const c = VAddons.compile(m.text); let r;
      if (c.error) r = { error: { during: 'reading it', message: c.error } };
      else { const d = c.def, C = VAddons.connect(d, { pins: m.pins || {}, settings: m.settings || {} }), sets = VAddons.settingsOf(d, C.settings); r = { window: typeof d.window === 'string' ? d.window : null, settings: sets, nodes: Object.fromEntries(Object.entries({ ...C.nodes, ...(C.lnodes || {}) }).map(([k, net]) => [k, { node: net }])), said: C.errors, defs: (d.settings || []).map(x => ({ name: x.name, default: x.default, min: x.min, max: x.max, unit: x.unit, says: x.says })), actions: (d.actions || []).map(a => ({ name: a.name, args: a.args, says: a.says })), editor: VAddons.hasEditor(d) ? VAddons.editorDecl(d) : undefined, view: null, signals: [] };
        try { const st = d.make({ ...sets }, Object.assign(Object.fromEntries(Object.entries(C.pins || {}).map(([k, p]) => [k, 'P' + p])), C.nodes || {}, C.lnodes || {})); r.view = d.view ? d.view(st) : null; r.signals = d.signals ? d.signals(st) || [] : []; } catch (e) { r.error = { during: 'make / view', message: String(e && e.message || e) }; } }
      postMessage({ type: 'ai', id: m.id, result: r });
    } else if (m.type === 'ai-addon-act') {
      if (!ai) return postMessage({ type: 'ai', id: m.id, result: { error: 'no run yet: test_program first' } });
      const r = ai.p2.addonAct(m.name, m.action, m.args), now = ai.p2.addonsNow().find(a => a.name.toLowerCase() === String(m.name).toLowerCase());
      postMessage({ type: 'ai', id: m.id, result: { result: r, view: now ? now.view : undefined, drives: now ? now.drives : undefined } });
    } else if (m.type === 'ai-query') {
      postMessage({ type: 'ai', id: m.id, result: ai ? aiQuery(m.q) : { error: 'no run yet' } });
    }
  } catch (e) { postMessage({ type: 'ai', id: m.id, result: { error: String(e && e.message || e) } }); }
}
// ── the record of the run (Share run): what came from outside - pin clicks, analog voltages, serial input - with its
// clock. The simulator is deterministic, so the same start and the same events at the same clocks give the same run.
let rec = null;            // { events: [[clock, msg]], debugBuild, flashMem, hyMems, sdCard: the memories as the run began }
// (v258-pre3) the USB keyboard's keys: one key down / up (usage), typed text, or plugged / unplugged
function usbKeyDo(p, m) {
  if (!p || !p.uk) return;
  if (m.plug !== undefined) p.ukPlug(!!m.plug);
  if (m.text !== undefined) p.ukType(m.text);
  for (const k of m.keys || []) p.ukKey(k[0], !!k[1]);
  if (m.usage !== undefined) p.ukKey(m.usage, !!m.down);
}
function recEvent(msg) { if (rec && p2) rec.events.push([p2.now, msg]); }
function applyEvent(msg) {
  if (msg.type === 'input') p2.setInput(msg.pin, msg.level);
  else if (msg.type === 'analog') p2.setAnalog(msg.pin, msg.volts);
  else if (msg.type === 'source') p2.setSource(msg.pin, msg.spec);
  else if (msg.type === 'circuit') p2.setCircuit(msg.text);
  else if (msg.type === 'part') p2.setPart(msg.id, msg.props);
  else if (msg.type === 'addonAct') p2.addonAct(msg.name, msg.action, msg.args);
  else if (msg.type === 'serialIn') p2.serialIn(msg.pin, msg.bytes);
  else if (msg.type === 'usbKey') usbKeyDo(p2, msg);
  else if (msg.type === 'lineIn') p2.lineSend(msg.pin, msg.bytes, msg.baud);
  else if (msg.type === 'poke') { const a = msg.addr >>> 0; for (let k = 0; k < msg.bytes.length && a + k < p2.hub.length; k++) p2.hub[a + k] = msg.bytes[k] & 255; }   // (v252: Share run replays them too)
  else if (msg.type === 'pokeReg') { const c = p2.cogs[msg.cog & 7]; if (c) p2.userRegs(c)[msg.reg & 0x1FF] = msg.value | 0; }      // (v261: a cog's register written from the panel)
}
let hyMems = [null, null];                                      // (each HyperFlash slot's contents from run to run: v258-pre5 / pre6)
const hyFlashSlot = m => m && m.slot !== undefined && m.slot !== null ? m.slot | 0 : p2 && p2.hf ? p2.hf.slot : 1;   // (the window's chip; else the first flash; else slot 1, the board's)
let flashMem = null;                                            // (the flash's contents from run to run: v150)
// the SD card (v153): the card in the socket, kept from run to run (a run's writes stay on it); built as FAT32 from files,
// or an image. Card management works with or without a run (sdCard messages, not run-gated)
let sdCard = null, sdFilesCache = null;
const sdCur = () => (p2 && p2.sd ? p2.sd.card : null) || sdCard || (sdCard = P2Sim.sdCard(P2Sim.fatBuild([]), undefined, 'empty FAT32'));
function sdFiles(card) {
  if (sdFilesCache && sdFilesCache.card === card && sdFilesCache.gen === card.gen) return sdFilesCache.v;
  let v = null; try { const f = P2Sim.fatOpen(card.mem, card.sectors); v = f ? { type: f.type, label: f.label, files: f.files.map(x => ({ path: x.path, size: x.size, dir: x.dir })) } : { none: true }; } catch (err) { v = { error: String(err.message || err) }; }
  sdFilesCache = { card, gen: card.gen, v }; return v;
}
function sdCardInfo(card) { return { label: card.label, sectors: card.sectors, pages: card.mem.pages.size, gen: card.gen, fs: sdFiles(card) }; }
function sdView(sector) {
  const card = sdCur(), base = { kind: 'sd', card: sdCardInfo(card) };
  if (p2 && p2.sd) return { ...base, ...p2.sdView(sector) };
  const s = Math.max(0, Math.min(card.sectors - 1, sector | 0));
  return { ...base, off: true, t: p2 ? p2.now : 0, sector: s, data: Array.from(card.mem.sector(s)), sectors: card.sectors };
}
function sdSwap(card) { sdCard = card; sdFilesCache = null; if (p2 && p2.sd) { p2.sd.card = card; p2.sd.x.st = 'off'; p2.sd.x.talk = false; p2.sd.x.pend = null; p2.sd.x.q.length = 0; p2.sd.x.wst = null; const n = p2.sd.x.n; p2.sdnOff(); if (n && n.on) { p2.sd.x.n.on = true; p2.sdnPut(p2.sdn, p2.sdn.t, 15, 1, true); } } }
function sdMessage(m) {
  if (m.type === 'sdFiles') {               // add files (paths with '/' make folders) to the card's FAT32 files, rebuilt
    const cur = sdCur(), have = new Map();
    if (!m.replace) { const f = P2Sim.fatOpen(cur.mem, cur.sectors); if (f) for (const x of f.files) if (!x.dir) have.set(x.path.toLowerCase(), { path: x.path, bytes: f.read(x) }); }
    for (const x of m.files) have.set(x.path.toLowerCase(), { path: x.path, bytes: new Uint8Array(x.bytes) });
    sdSwap(P2Sim.sdCard(P2Sim.fatBuild([...have.values()]), undefined, 'FAT32, ' + have.size + ' file' + (have.size === 1 ? '' : 's')));
  } else if (m.type === 'sdDelete') {
    const cur = sdCur(), f = P2Sim.fatOpen(cur.mem, cur.sectors); if (!f) return;
    const keep = f.files.filter(x => !x.dir && !(x.path === m.path || x.path.startsWith(m.path.endsWith('/') ? m.path : m.path + '/'))).map(x => ({ path: x.path, bytes: f.read(x) }));
    sdSwap(P2Sim.sdCard(P2Sim.fatBuild(keep), undefined, 'FAT32, ' + keep.length + ' file' + (keep.length === 1 ? '' : 's')));
  } else if (m.type === 'sdImage') sdSwap(P2Sim.sdFromImage(new Uint8Array(m.bytes), m.name));
  else if (m.type === 'sdFormat') sdSwap(P2Sim.sdCard(P2Sim.fatBuild([]), undefined, 'empty FAT32'));
  else if (m.type === 'sdGet') {
    const cur = sdCur(), f = P2Sim.fatOpen(cur.mem, cur.sectors), x = f && f.files.find(y => y.path === m.path);
    if (x) { const b = f.read(x); postMessage({ type: 'sdFile', path: x.path, bytes: b.buffer }, [b.buffer]); }
    else postMessage({ type: 'sdFile', path: m.path, missing: true });      // (v201: the asker is told)
    return;
  } else if (m.type === 'sdGetImage') { const b = P2Sim.sdToImage(sdCur(), m.full); postMessage({ type: 'sdImageOut', bytes: b.buffer, full: !!m.full, sectors: sdCur().sectors }, [b.buffer]); return; }
  postMessage({ type: 'sdCard', view: sdView(m.sector || 0) });
}
// a copy of the chip as it stands, for looking ahead (callAhead): it runs on by itself and is dropped
const COPY_SKIP = new Set(['log', 'dacLog', 'hdmiSink', 'cscSink', 'onSerial', 'watch', 'prof', 'profKey', 'paused', 'xfrW']);   // (xfrW: the Streamer windows' replays, rebuilt on demand)
function cloneSim(src) {
  const seen = new Map(), bufs = new Map();
  const copy = (v, top) => {
    if (v === null || typeof v !== 'object') return v;
    if (seen.has(v)) return seen.get(v);
    if (typeof v.cowClone === 'function') { const o = v.cowClone(); seen.set(v, o); return o; }   // (a PSRAM's memory: shared pages, copy-on-write)
    if (ArrayBuffer.isView(v)) {
      let nb = bufs.get(v.buffer); if (!nb) { nb = v.buffer.slice(0); bufs.set(v.buffer, nb); }
      const o = new v.constructor(nb, v.byteOffset, v.length); seen.set(v, o); return o;
    }
    // (by their tags, not instanceof: the tests run this file in a context of its own, where the simulator's Maps and
    // Sets are another realm's - copied as plain objects there, a copy threw on the first Set it met)
    const tag = Object.prototype.toString.call(v);
    if (tag === '[object Map]') { const o = new Map(); seen.set(v, o); for (const [k, x] of v) o.set(copy(k), copy(x)); return o; }
    if (tag === '[object Set]') { const o = new Set(); seen.set(v, o); for (const x of v) o.add(copy(x)); return o; }
    if (Array.isArray(v)) { const o = new Array(v.length); seen.set(v, o); for (let i = 0; i < v.length; i++) o[i] = copy(v[i]); return o; }
    // (v247) THE COPY KEEPS THE ENGINE'S FAST LAYOUT. Built field by field on an empty object (as until v246) the chip, its
    // cogs and its smart pins came out in the engine's slow dictionary form: it ran at a fifth of its speed,
    // and so did every chip loaded after it until the page was loaded again. Now the copy of the chip is a chip
    // the constructor made (below: fill), written over in place, and any other object is { ...v }, which has v's layout.
    const proto = Object.getPrototypeOf(v), o = { ...v }; if (proto !== Object.prototype) Object.setPrototypeOf(o, proto); seen.set(v, o);
    for (const k of Object.keys(v)) o[k] = copy(v[k]);
    return tickOf(v, o);
  };
  // (a streamer command's own clocks. Its first sample is at its start - not at T, which for a continued XCONT is the
  // command's before it, where the NCO's count began: until v96 a copy had its first sample there, so in a copy a
  // capture under way read its first sample at the wrong clock)
  const tickOf = (v, o) => { if (typeof v.tick === 'function' && 'kOff' in v) { const xr = P2Sim.xRoll; o.tick = k => k === 0 ? o.start : xr(o, k); o.at = k => k === 0 ? o.start + 1 : xr(o, k) + 1; } return o; };
  // an object with fields of its own (not an array, a typed array, a Map, a Set or a memory that copies itself)
  const rec = v => v !== null && typeof v === 'object' && !Array.isArray(v) && !ArrayBuffer.isView(v) && typeof v.cowClone !== 'function' && Object.prototype.toString.call(v) === '[object Object]';
  // may w, an object the constructor made, become the copy of v? The same class, the same fields, not taken yet
  const used = new Set();
  const fits = (w, v) => rec(w) && rec(v) && w !== v && !seen.has(v) && !used.has(w) && Object.getPrototypeOf(w) === Object.getPrototypeOf(v) && Object.keys(w).length === Object.keys(v).length;
  // write v over o, an object the constructor made: its cogs, its smart pins and whatever else it made of the same
  // class and fields are written over in their turn, so each keeps the layout every new chip has
  const fill = (o, v, top) => {
    seen.set(v, o); used.add(o);
    for (const k of Object.keys(v)) {
      if (top && COPY_SKIP.has(k)) { o[k] = undefined; continue; }
      const x = v[k], w = o[k];
      if (fits(w, x)) fill(w, x, false);
      else if (Array.isArray(x) && Array.isArray(w) && !seen.has(x)) { const a = new Array(x.length); seen.set(x, a); for (let i = 0; i < x.length; i++) a[i] = fits(w[i], x[i]) ? fill(w[i], x[i], false) : copy(x[i]); o[k] = a; }
      else o[k] = copy(x);
    }
    return tickOf(v, o);
  };
  const o = fill(new src.constructor(), src, true);
  const tails = src.copyLogs ? src.copyLogs() : { log: [], dacLog: src.dacLog ? [] : undefined };   // (with a breadboard: what its next steps need)
  o.log = tails.log; o.dacLog = tails.dacLog; o.watch = null; o.paused = null; o.prof = null; o.hdmiSink = null; o.auSink = null; o.cscSink = null; o.cscSwitch = null; o.onSerial = null; o.onLogFull = null;
  return o;
}
// the cog to show when stopping: the one asked for if it is running, else a running cog at a source line, else any running one
function pickCog(want) {
  const c = p2.cogs[want ?? 0];
  if (c && c.running) return c.id;
  const run = p2.cogs.filter(x => x.running);
  return (run.find(x => map && hereOf(x)) || run[0] || c || p2.cogs[0]).id;
}
// ── the Scope window: triggered captures of up to 4 pins' voltages (display only: nothing here is recorded or
// changes the run). Each report while running looks for the trigger in what has run since the last look (the
// trigger pin's own changes: pin log / DAC log entries; analog sources and breadboard nodes sampled twice per
// column, a source's crossing found to a fraction of a clock); a capture is sent once its post-trigger part has
// run: { from, to, trig, cols, ch: [{ pin, kind, mn, mx } | null] (volts per column, NaN: nothing there), meas }.
let scope = null;   // { ch: [pin | -1 x4], trig: { ch, edge, level }, win, pre, mode, cols, run, scanT, lastT, wall, lastCapS, state }
const SC_EDGE = { rise: 1, fall: 2, either: 3 };
function scopeSet(cfg) {
  if (!cfg) { scope = null; return; }
  const S = scope || { scanT: -Infinity, lastT: null, wall: 0, lastCapS: -Infinity, state: '', run: true, trigS: -Infinity };
  S.ch = (cfg.ch || []).slice(0, 16).map(scChan); while (S.ch.length < 4) S.ch.push(-1);
  const t = cfg.trig || {};
  S.trig = { ch: Math.max(0, Math.min(15, t.ch | 0)), edge: SC_EDGE[t.edge] ? t.edge : 'rise', level: Number.isFinite(+t.level) ? +t.level : 1.65 };
  S.win = Math.max(1e-9, +cfg.win || 1e-3); S.pre = Math.max(0, Math.min(1, cfg.pre ?? 0.5));
  S.mode = cfg.mode === 'normal' || cfg.mode === 'single' ? cfg.mode : 'auto';
  S.cols = Math.max(16, Math.min(2000, cfg.cols | 0 || 500));
  S.view = Number.isFinite(cfg.view) ? +cfg.view : null;      // (v216: looking back - the window's start, set by a drag or a zoom while stopped)
  if (cfg.run !== undefined && cfg.run !== S.run) { S.run = !!cfg.run; if (S.run) { S.scanT = p2 ? p2.seconds() : -Infinity; S.trigS = S.scanT; } }
  scope = S; thinWants();
}
// the breadboard's thinned histories the scope and the trace read past the history of steps (p2.bbThinWant): the
// scope's at half a column, for 32768 of them; when its time/div changes the previous one is kept too (a stopped
// capture zoomed in or out is drawn from what was kept)
let thinScope = 0;
function thinWants() {
  if (!p2) return;
  const r = scope ? scope.win / scope.cols / 2 : 0;
  if (r !== thinScope) { if (thinScope > 0) p2.bbThinWant('scopeOld', thinScope, 32768); thinScope = r; }
  if (!r) p2.bbThinWant('scopeOld', 0, 0);
  p2.bbThinWant('scope', r, 32768);
  p2.bbThinWant('trace', srcTrace ? srcTrace.span / srcTrace.cols : 0, srcTrace ? Math.max(4096, 4 * srcTrace.cols) : 0);
}
// a channel: a pin number (0..63, "8" or "P8" too), a breadboard node's name ("a", "led1", GND, 3V3), or -1 (off)
function scChan(p) {
  if (p === null || p === undefined || p === '' || (typeof p === 'number' && p < 0)) return -1;
  if (typeof p === 'number') return p & 63;
  const t = String(p).trim(), m = /^p?(\d+)$/i.exec(t);
  return m ? (+m[1] & 63) : t || -1;
}
// a breadboard node by name: its index in the solver, -1 GND, -2 3V3, or null (no circuit, no such node). Looked up
// each time: editing the block while it runs renumbers the nodes
function scNode(name) {
  const u = name.toUpperCase();
  if (u === 'GND' || u === 'VSS' || u === '0V') return -1;                 // (the rails always exist, circuit or not)
  if (u === '3V3' || u === 'VIO' || u === 'VDD' || u === 'VCC' || u === '3.3V') return -2;
  const c = p2.circ; if (!c) return null;
  const n = name;
  let r = c.ref[n];
  if (r === undefined) { const k = Object.keys(c.ref).find(x => x.toUpperCase() === u); if (k !== undefined) r = c.ref[k]; }
  return r === undefined || r === -3 ? null : r;
}
const scClk = sec => p2.clkBase + (sec - p2.secBase) * p2.freq;
function scLogIdx(L, s) { let lo = 0, hi = L.length; while (lo < hi) { const m = (lo + hi) >> 1; if (L[m].s < s) lo = m + 1; else hi = m; } return lo; }
// a pin's level changes from the pin log over [from, to): { v0, ev: [[s, v, v]] } (volts; NaN where nothing drives it:
// a pin jumpered to a driven one shows that one)
function scDig(pin, from, to) {
  if (p2.bbSmartOut(p2.smart[pin])) {
    // (v208) an async transmit pin: its words' edges are put into the pin log up to here and read from there, exactly -
    // however long the stretch. (scSmart samples a long stretch at 4,000 points, and a 30 ns byte fell between them:
    // the Scope could not trigger on a fast, sparse serial line.) Not the DEBUG line, which is never logged
    const sp = p2.smart[pin];
    if (((sp.mode >>> 1) & 31) === 0x1E && pin !== (p2.debugTxPin ?? 62)) { const up = Math.min(Math.ceil(scClk(to)), Math.floor(p2.now)); if (up > Math.max(p2.waveFlushed ?? 0, p2.waveAt[pin])) p2.flushWaves(up, pin); }
    else return scSmart(pin, from, to);
  }
  const L = p2.log, w = pin >> 5, b = pin & 31, y = p2.wireOf && p2.wireOf.get(pin);
  const val = e => { if (((w ? e.d1 : e.d0) >>> b) & 1) return ((w ? e.o1 : e.o0) >>> b) & 1 ? 3.3 : 0;
    if (y !== undefined && y !== pin) { const wy = y >> 5, by = y & 31; if (((wy ? e.d1 : e.d0) >>> by) & 1) return ((wy ? e.o1 : e.o0) >>> by) & 1 ? 3.3 : 0; }
    return NaN; };
  const i0 = scLogIdx(L, from);
  let v0 = i0 > 0 ? val(L[i0 - 1]) : !L.length ? val({ o0: p2.pinsOut[0], o1: p2.pinsOut[1], d0: (p2.pinsDrive || p2.pinsDir)[0], d1: (p2.pinsDrive || p2.pinsDir)[1] }) : NaN;
  const ev = []; let prev = v0;
  for (let i = i0; i < L.length && L[i].s < to; i++) { const v = val(L[i]); if (v !== prev && !(v !== v && prev !== prev)) { ev.push([L[i].s, v, v]); prev = v; } }
  return { v0, v0b: v0, ev };
}
// a smart pin making its own output (a waveform, serial, SMPS, OTHER): its level as drivenLevel gives it (the pin
// log has a fast one's edges only when there are few enough): a waveform's edges when there aren't too many to step
// through, else every clock of a short window, or 8 points a column of a long one (a sampling scope's view)
function scSmart(pin, from, to) {
  const sp = p2.smart[pin], c0 = Math.floor(scClk(from)), c1 = Math.ceil(scClk(to));
  // (a waveform pin before the last flush: from the pin log, which has the trains before a re-arm; its description
  // only reaches back to its last change - v96: a pulse pin's capture showed its last two trains only)
  const V = t => { p2.histRead = true; const l = p2.drivenLevel(pin, t); p2.histRead = false; return l === null ? NaN : l ? 3.3 : 0; };
  const v0 = V(c0), ev = []; let prev = v0;
  const put = t => { const v = V(t); if (v !== prev && !(v !== v && prev !== prev)) { ev.push([p2.seconds(t), v, v]); prev = v; } };
  const off = 1 - p2.padProp(), we = sp.wv && p2.isWave(sp) && c0 >= Math.max(p2.waveFlushed ?? 0, p2.waveAt[pin]) ?p2.waveEdges(sp, c0 + off, c1 - 1 + off, 20000) : null;   // (null when too many to step through, or logged: sampled)
  if (we) {                                   // (the edges' own levels, through the pad's O inversion as drivenLevel has it)
    const m = sp.mode >>> 0, oi = m && !((m >>> 20) & 1) ? (m >>> 14) & 1 : 0;
    if (prev === prev) for (const x of we) { const v = (x[1] ^ oi) ? 3.3 : 0; if (v !== prev) { ev.push([p2.seconds(Math.round(x[0] - off)), v, v]); prev = v; } }
  }
  else if (c1 - c0 <= 60000) for (let t = c0 + 1; t < c1; t++) put(t);
  else { const n = (scope ? scope.cols : 500) * 8; for (let i = 1; i < n; i++) put(Math.floor(c0 + (c1 - c0) * i / n)); }
  return { v0, v0b: v0, ev };
}
// a DAC pin's levels from the DAC log (a converter pin's chroma swing as the range): null if it isn't a DAC pin then
function scDac(pin, from, to) {
  const L = p2.dacLog; if (!L) return null;
  if ((p2.pinCfg || p2.buildPinCfg()).dacDynM[pin]) return scDacDyn(pin, from, to);
  const V = e => { const v = e.v; if (v === null || v !== v) return [NaN, NaN]; if (v < 0) return [e.fs / 2, e.fs / 2]; return e.lo !== undefined ? [e.fs * e.lo / 255, e.fs * e.hi / 255] : [e.fs * v / 255, e.fs * v / 255]; };
  const i0 = scLogIdx(L, from), ev = []; let v0 = null;
  for (let i = i0; i < L.length && L[i].s < to; i++) if (L[i].pin === pin) { const [a, b] = V(L[i]); ev.push([L[i].s, a, b]); }
  const dacNowMode = (((p2.smart[pin].mode >>> 0) >>> 18) & 7) === 5;
  if (dacNowMode || ev.length) for (let i = i0 - 1, n = 0; i >= 0 && n < 400000; i--, n++) if (L[i].pin === pin) { v0 = V(L[i]); break; }   // (the level before: not looked for on a pin that isn't a DAC)
  if (!v0 && !ev.length) { const dn = p2.dacNow; if (!dn || !(dn[pin] === dn[pin])) return null; v0 = V({ v: dn[pin], fs: p2.dacFs[pin] }); }
  if (!v0) v0 = [NaN, NaN];
  return { v0: v0[0], v0b: v0[1], ev };
}
// a DAC whose level moves on its own (the noise / dither modes, BIT_DAC of a moving output): the DAC log has only
// the last part of each report's stretch, so its level is read clock by clock (padDacAt), 8 points a column when long
function scDacDyn(pin, from, to) {
  const fs = P2Sim.DAC_FS[((p2.smart[pin].mode >>> 0) >>> 16) & 3], c0 = Math.floor(scClk(from)), c1 = Math.ceil(scClk(to));
  const V = t => { const l = p2.padDacAt(pin, t); return l !== l ? NaN : fs * l / 255; };
  const v0 = V(c0), ev = []; let prev = v0;
  const put = t => { const v = V(t); if (v !== prev && !(v !== v && prev !== prev)) { ev.push([p2.seconds(t), v, v]); prev = v; } };
  if (c1 - c0 <= 60000) for (let t = c0 + 1; t < c1; t++) put(t);
  else { const n = (scope ? scope.cols : 500) * 8; for (let i = 1; i < n; i++) put(Math.floor(c0 + (c1 - c0) * i / n)); }
  return { v0, v0b: v0, ev };
}
// what a channel shows: 'bb' (a breadboard node), 'src' (an analog source; the pin's drive where it drives), 'dac', 'dig'
function scKind(pin, from, to) {
  if (typeof pin === 'string') { const r = scNode(pin); return r === null ? { kind: 'none', pin } : { kind: 'node', pin, r }; }
  if (p2.circ && p2.circ.pinNode[pin] !== -3) return { kind: 'bb', pin };
  if (p2.analogLog && p2.analogLog.some(e => e.pin === pin)) return { kind: 'src', pin };
  let d = scDac(pin, from, to); if (d) return { kind: 'dac', pin, d };
  const y = p2.wireOf && p2.wireOf.get(pin);
  if (y !== undefined && y !== pin && !((((p2.pinsDrive || p2.pinsDir)[pin >> 5]) >>> (pin & 31)) & 1)) {
    if (p2.analogLog && p2.analogLog.some(e => e.pin === y)) return { kind: 'src', pin: y };
    d = scDac(y, from, to); if (d) return { kind: 'dac', pin: y, d };
  }
  return { kind: 'dig', pin };
}
function scCols(r, from, to, cols) {
  const mn = new Float32Array(cols).fill(NaN), mx = new Float32Array(cols).fill(NaN), dt = (to - from) / cols, ev = r.ev;
  let a = r.v0, b = r.v0b, j = 0;
  while (j < ev.length && ev[j][0] < from) { a = ev[j][1]; b = ev[j][2]; j++; }
  for (let c = 0; c < cols; c++) {
    const e1 = from + (c + 1) * dt; let lo = a, hi = b;
    while (j < ev.length && ev[j][0] < e1) { a = ev[j][1]; b = ev[j][2]; if (a === a) { if (!(lo <= a)) lo = a; if (!(hi >= b)) hi = b; } j++; }
    mn[c] = lo; mx[c] = hi;
  }
  return [mn, mx];
}
// a source / breadboard pin's voltage at clock c (fractional: the source between clocks), for the trigger search
function scAnalog(k, c, quiet) {
  if (k.kind === 'node') return k.r >= 0 ? p2.bbVal(p2.circ, k.r, Math.min(Math.floor(c), p2.now)) : k.r === -2 ? 3.3 : 0;   // (NaN older than what's kept)
  if (k.kind === 'bb') return p2.bbVal(p2.circ, p2.circ.pinNode[k.pin], Math.min(Math.floor(c), p2.now));
  const s = p2.srcAt(k.pin, Math.floor(c)); if (!s) return NaN;
  return p2.srcValue(quiet && s.rms ? { ...s, rms: 0 } : s, k.pin, c);
}
// trigger crossings of the trigger channel in (from, to]: the first, the last, or all (seconds)
function scFind(from, to, which) {
  const S = scope, pin = S.ch[S.trig.ch]; if (pin === -1 || !(to > from)) return which === 'all' ? [] : null;
  const L = S.trig.level, E = SC_EDGE[S.trig.edge], k = scKind(pin, from, to), out = [];
  if (k.kind === 'none' || (k.kind === 'node' && k.r < 0)) return which === 'all' ? [] : null;
  const hit = (u, v) => ((E & 1) && u < L && v >= L) || ((E & 2) && u >= L && v < L);
  if (k.kind === 'dig' || k.kind === 'dac') {
    const r = k.kind === 'dac' ? k.d : scDig(pin, from, to); let u = (r.v0 + r.v0b) / 2;
    for (const e of r.ev) { const v = (e[1] + e[2]) / 2; if (e[0] > from && u === u && v === v && hit(u, v)) { if (which === 'first') return e[0]; out.push(e[0]); } u = v; }
  } else {
    // sampled twice per column; a crossing needs the signal to have been past the level the other way by H first
    // (noise doesn't retrigger), then a source's crossing is found by halving to the clock, and within it linearly
    const H = 0.04, c0 = scClk(from), c1 = scClk(to), n = Math.min(400000, Math.max(2, Math.ceil((to - from) / (S.win / S.cols / 2))));
    const step = (c1 - c0) / n; let arm = 0, pc = c0, pv = scAnalog(k, c0, true);
    if (pv <= L - H) arm |= 1; if (pv >= L + H) arm |= 2;
    for (let i = 1; i <= n; i++) {
      const c = c0 + i * step, v = scAnalog(k, c, true);
      if (v === v && pv === pv) {
        let dir = 0;
        if ((E & 1) && (arm & 1) && pv < L && v >= L) dir = 1; else if ((E & 2) && (arm & 2) && pv >= L && v < L) dir = 2;
        if (dir) {
          let a = pc, b = c, va = pv, vb = v;
          if (k.kind === 'src') {                      // (on whole clocks, so a step's crossing lands at the same place every time)
            const af = Math.floor(a), vf = scAnalog(k, af, true), bc = Math.ceil(b), vc = scAnalog(k, bc, true);
            if ((dir === 1) === (vf < L)) { a = af; va = vf; } if ((dir === 1) === (vc >= L)) { b = bc; vb = vc; }
            while (b - a > 1) { const m = Math.floor((a + b) / 2), vm = scAnalog(k, m, true); if (m <= a || m >= b) break; if ((dir === 1) === (vm >= L)) { b = m; vb = vm; } else { a = m; va = vm; } }
          }
          const T = p2.seconds(a + (vb !== va ? (L - va) / (vb - va) : 0) * (b - a));
          if (which === 'first') return T; out.push(T); arm = 0;
        }
        if (v <= L - H) arm |= 1; if (v >= L + H) arm |= 2;
      }
      pc = c; pv = v;
    }
  }
  return which === 'all' ? out : out.length ? out[out.length - 1] : null;
}
function scCapture(from, to, trig) {
  const S = scope, cols = S.cols, ch = [];
  let sw = null, cw = null;
  for (let q = 0; q < S.ch.length; q++) {
    const pin = S.ch[q]; if (pin === -1) { ch.push(null); continue; }
    const k = scKind(pin, from, to); let mn, mx;
    if (k.kind === 'none') { mn = new Float32Array(cols).fill(NaN); mx = new Float32Array(cols).fill(NaN); }
    else if (k.kind === 'node') {                   // (a breadboard node: 4 points a column and the column's ends)
      mn = new Float32Array(cols).fill(NaN); mx = new Float32Array(cols).fill(NaN); const c0 = scClk(from), c1 = scClk(to), lim = p2.now, o = [0, 0];
      if (k.r < 0) { mn.fill(k.r === -2 ? 3.3 : 0); mx.fill(k.r === -2 ? 3.3 : 0); }
      else for (let j = 0; j < cols; j++) {           // (the history of steps, else the thinned history, as the trace)
        const a = c0 + (c1 - c0) * j / cols, b = Math.min(lim, c0 + (c1 - c0) * (j + 1) / cols); if (a > lim) break;
        if (b >= p2.circ.t) p2.bbAdvance(p2.circ, b + 1);
        if (p2.bbCol(p2.circ, k.r, a, b, o)) { mn[j] = o[0]; mx[j] = o[1]; }
      }
    } else if (k.kind === 'bb' || k.kind === 'src') {
      sw = sw || p2.srcWave(from, to, cols); const w = sw.pins[k.pin];
      mn = new Float32Array(cols).fill(NaN); mx = new Float32Array(cols).fill(NaN);
      if (w) for (let j = 0; j < cols; j++) if (w[0][j] !== null) { mn[j] = w[0][j]; mx[j] = w[1][j]; }
      if (k.kind === 'src') { const [a, b] = scCols(scDig(pin, from, to), from, to, cols); for (let j = 0; j < cols; j++) if (a[j] === a[j]) { mn[j] = a[j]; mx[j] = b[j]; } }   // (where the pin drives: its drive)
    } else if (k.kind === 'dac') {
      [mn, mx] = scCols(k.d, from, to, cols);
      if (cr && cr.n) { cw = cw || compWave(from, to, cols); const w = cw.pins && cw.pins[k.pin];
        if (w) { const fs = P2Sim.DAC_FS[((p2.smart[k.pin].mode >>> 0) >>> 16) & 3]; for (let j = 0; j < cols; j++) if (w[0][j] !== null) { mn[j] = fs * w[0][j] / 255; mx[j] = fs * w[1][j] / 255; } } }
    } else [mn, mx] = scCols(scDig(pin, from, to), from, to, cols);
    ch.push({ pin, kind: k.kind, via: typeof pin === 'number' && k.pin !== pin ? k.pin : undefined, mn, mx });
  }
  let period = null;
  { const all = scFind(from, to, 'all'); if (all.length >= 2) period = (all[all.length - 1] - all[0]) / (all.length - 1); }
  return { from, to, trig, cols, ch, meas: { period }, at: p2.seconds() };
}
function scSend(state, cap) { if (scope) scope.state = state; postMessage({ type: 'scope', run: runId, state, cap: cap || null, running }); }
// after each running report: look for the trigger in what has run since, send a capture when one is complete
function scTick() {
  const S = scope; if (!S || !p2) return;
  if (!S.run) { if (S.state !== 'stop') scSend('stop'); return; }
  const now = p2.seconds(), pre = S.win * S.pre, post = S.win - pre, wall = performance.now();
  if (S.mode !== 'single' && wall - S.wall < 45) return;                                // (about 20 captures a second is plenty to watch)
  const to = now - post - 2 / p2.freq;
  let from = S.scanT; const span = (S.mode === 'single' ? 200 : 2) * S.win;
  const from0 = from; if (from < to - span) from = to - span;
  let T = null;
  if (to > from) { T = scFind(from, to, S.mode === 'single' ? 'first' : 'last'); S.scanT = to;
    // (v208) A pin's edges that fell in what that skipped: a short burst now and then - a 30 ns byte every 20 ms -
    // was nearly never inside the last two windows when the Scope looked, so it never triggered. Where the trigger
    // channel is a pin's logic (its edges are a list, cheap to search however long the time), the skipped stretch is
    // searched too: newest first (Single: oldest first), in growing pieces, for a few milliseconds at most
    if (T === null && from > from0 && S.ch[S.trig.ch] !== -1) { const kk = scKind(S.ch[S.trig.ch], S.scanT, to);
      if ((kk.kind === 'dig' || kk.kind === 'dac')) { const t0 = performance.now(); let w = span * 16;
        if (S.mode === 'single') { let lo = from0; while (T === null && lo < from && performance.now() - t0 < 6) { const hi = Math.min(from, lo + w); T = scFind(lo, hi, 'first'); lo = hi; w *= 8; } }
        else { let hi = from; while (T === null && hi > from0 && performance.now() - t0 < 6) { const lo = Math.max(from0, hi - w); T = scFind(lo, hi, 'last'); hi = lo; w *= 8; } } } } }
  if (T !== null) {
    S.lastT = T; S.trigS = T; S.wall = wall; S.lastCapS = now;
    if (S.mode === 'single') S.run = false;
    scSend(S.mode === 'single' ? 'stop' : 'trig', scCapture(T - pre, T + post, T));
  } else if (S.mode === 'auto' && wall - S.wall > 150 && now - S.trigS > 2 * S.win && now - S.lastCapS >= S.win) {
    S.wall = wall; S.lastCapS = now; S.lastT = null;
    scSend('auto', scCapture(Math.max(0, now - S.win), Math.max(0, now - S.win) + S.win, null));
  } else if (S.state !== 'armed' && (wall - S.wall > 300 || !S.state)) scSend('armed');
}
// Force (or a setting changed while stopped / paused): capture now, or again around the last trigger
function scNow(force) {
  const S = scope; if (!S || !p2) return;
  const now = p2.seconds(), pre = S.win * S.pre;
  if (force) S.view = null;
  // (v216) looking back: the window where the person put it, as far as the record reaches (not past now); the trigger
  // time goes with it, so times read from the trigger and its mark shows when it is in view
  if (S.view !== null) { const a = Math.max(0, Math.min(S.view, Math.max(0, now - S.win))); scSend(S.run ? S.state || 'armed' : 'stop', scCapture(a, a + S.win, S.lastT)); return; }
  if (!force && S.lastT !== null && S.lastT + S.win - pre <= now) { scSend(S.run ? S.state || 'armed' : 'stop', scCapture(S.lastT - pre, S.lastT - pre + S.win, S.lastT)); return; }
  const a = Math.max(0, now - S.win); S.lastT = null; S.wall = performance.now(); S.lastCapS = now;
  if (force && S.mode === 'single') S.run = false;
  scSend(S.run ? 'auto' : 'stop', scCapture(a, a + S.win, null));
}

// ── (v242-pre10) A CHIP OF A BOARD (as the P1's thread has it: src/p1sim-worker.js, src/vboard.js) ──
// A board runs each of its chips as a private run of this thread's code and steps them along one time. What it asks
// of a chip: its time in seconds, to run to a time, the level a pin reads from its wire, and what its pins on wires
// did since last asked - [seconds, pin, 0 | 1 | 'z'] a change (the pin log, with the smart pins' own output in it).
self.boardChip = {
  kind: 'p2',
  seconds: () => ai.p2.seconds(),
  runTo(sec) { const p = ai.p2, n = Math.ceil((sec - p.seconds()) * p.freq - 1e-6); if (n > 0) p.run(p.now + n); },
  // a wire's level into a pin: a logic line on it (as the Terminal's: v155), as well as the
  // outside level a cog's pin read takes, so a smart pin reads the waveform itself: an async receiver takes its bytes
  // from the wire's own edges
  setIn(pin, lv) { const p = ai.p2; pin &= 63; lv = lv ? 1 : 0; let s = p.sources && p.sources[pin];
    p.setInput(pin, lv);                                  // (what a cog's own pin read and its waits take)
    if (!s || s.kind !== 'line') return;
    const E = s.edges; if ((s.lv0 ^ (E.length & 1)) === lv) return;
    E.push(Math.max(Math.floor(p.now) + 1, E.length ? E[E.length - 1] + 1 : 0)); },
  line(pin) { const p = ai.p2; pin &= 63; const s = p.sources && p.sources[pin]; if (!s || s.kind !== 'line') p.setSource(pin, { kind: 'line' }); },
  watch(pins) { this.pins = pins.map(q => q & 63); const p = ai.p2; this.at = p.log.length ? p.log[p.log.length - 1].t : -1; this.v = {}; for (const q of this.pins) { this.v[q] = this.out(q); this.line(q); } },
  edges() { const p = ai.p2, out = []; let sm = false; for (const q of this.pins) if (p.smart[q].mode) { sm = true; break; }
    if (sm) p.flushWaves();      // (a smart pin's own output goes into the log only when asked: asked only where a wire's pin is one)
    const L = p.log; let i = L.length; if (!i || L[i - 1].t <= this.at) return out; while (i > 0 && L[i - 1].t > this.at) i--;
    for (; i < L.length; i++) { const e = L[i]; for (const q of this.pins) { const w = q >> 5, b = q & 31, v = ((w ? e.d1 : e.d0) >>> b) & 1 ? ((w ? e.o1 : e.o0) >>> b) & 1 : 'z'; if (v !== this.v[q]) { this.v[q] = v; out.push([e.s, q, v]); } } this.at = e.t; }
    return out; },
  out(pin) { const p = ai.p2, L = p.log, e = L.length ? L[L.length - 1] : null, w = pin >> 5, b = pin & 31; return e ? (((w ? e.d1 : e.d0) >>> b) & 1 ? ((w ? e.o1 : e.o0) >>> b) & 1 : 'z') : 'z'; },
  tidy() { },
  text: () => ai.text, summary: () => aiSummary(), query: q => aiQuery(q),
};

onmessage = e => {
  const m = e.data;
  if (m.type && m.type.startsWith('ai-')) return aiMessage(m);
  if (m.type && m.type.startsWith('sd')) return sdMessage(m);
  // the flash's contents to and from the host (v182), with or without a run: the whole 16 MB, or up to the last
  // 4 KB sector that holds data; an image loaded takes the place of everything (what it does not cover is erased)
  if (m.type === 'flashGet') {
    const hs = hyFlashSlot(m), fm = m.hyper ? (p2 && p2.hy && p2.hy[hs] && p2.hy[hs].fl ? p2.hy[hs].mem : null) || hyMems[hs] : (p2 && p2.fl ? p2.fl.mem : null) || flashMem; let top = 0;      // (m.hyper: the HyperFlash, 32 MB - v258-pre5)
    if (fm) for (const [k, p] of fm.pages) if (k >= top && p.b.some(x => x !== 0xFF)) top = k + 1;
    const b = new Uint8Array(m.full ? (m.hyper ? 0x2000000 : 0x1000000) : top * 4096).fill(0xFF);
    if (fm) for (const [k, p] of fm.pages) if (k * 4096 < b.length) b.set(p.b, k * 4096);
    postMessage({ type: 'flashImageOut', bytes: b.buffer, full: !!m.full, sectors: top, hyper: !!m.hyper, slot: m.hyper ? hs : undefined }, [b.buffer]); return;
  }
  if (m.type === 'flashImage') {
    const SZ = m.hyper ? 0x2000000 : 0x1000000, src = new Uint8Array(m.bytes), fm = m.hyper ? new P2Sim.PsMem(0, null, 0x1FFFFFF) : new P2Sim.PsMem(0, null); let n = 0;
    for (let a = 0; a < Math.min(src.length, SZ); a += 4096) {
      const part = src.subarray(a, Math.min(src.length, a + 4096)); if (!part.some(x => x !== 0xFF)) continue;
      const pg = new Uint8Array(4096).fill(0xFF); pg.set(part); fm.pages.set(a >>> 12, { b: pg, o: fm.own }); n++;
    }
    if (m.hyper) { const hs = hyFlashSlot(m); hyMems[hs] = fm; if (p2 && p2.hy && p2.hy[hs] && p2.hy[hs].fl) p2.hy[hs].mem = fm; } else { flashMem = fm; if (p2 && p2.fl) p2.fl.mem = fm; }
    postMessage({ type: 'flashLoaded', bytes: src.length, sectors: n, over: src.length > SZ, hyper: !!m.hyper, slot: m.hyper ? hyFlashSlot(m) : undefined }); sysSend(true); return;
  }
  if (m.type === 'flashErase' && m.hyper) { const hs = hyFlashSlot(m); hyMems[hs] = new P2Sim.PsMem(0, null, 0x1FFFFFF); if (p2 && p2.hy && p2.hy[hs] && p2.hy[hs].fl) p2.hy[hs].mem = hyMems[hs]; sysSend(true); return; }
  if (m.type === 'flashErase') { flashMem = new P2Sim.PsMem(0, null); if (p2 && p2.fl) p2.fl.mem = flashMem; sysSend(true); return; }
  if (m.type === 'load') {
    if (p2 && p2.fl) flashMem = p2.fl.mem;                       // (the flash keeps what the last run left in it: v150)
    if (p2 && p2.sd) sdCard = p2.sd.card;                        // (and the SD card what it left on the card: v153)
    if (p2 && p2.hy) p2.hy.forEach((d, i) => { if (d && d.fl) hyMems[i] = d.mem; });   // (and each HyperFlash: v258-pre5)
    rp = null;
    if (m.replay) {                                             // (v252: Share run - the run's own flash and card for this run, the person's kept aside)
      if (!rpMine) rpMine = { flash: flashMem, sd: sdCard, hyper: hyMems };
      flashMem = memIn(new P2Sim.PsMem(0, null), m.replay.flash); { const H = m.replay.hyper, hm = Array.isArray(H) ? H : [null, H]; hyMems = [0, 1].map(i => hm[i] ? memIn(new P2Sim.PsMem(0, null, 0x1FFFFFF), hm[i]) : null); }
      const c = m.replay.sd; sdCard = P2Sim.sdCard(memIn(new P2Sim.SdMem(), c ? c.pages : []), c ? c.sectors : undefined, c ? c.label : undefined); sdFilesCache = null;
    } else if (rpMine) { flashMem = rpMine.flash; hyMems = rpMine.hyper || [null, null]; sdCard = rpMine.sd; sdFilesCache = null; rpMine = null; }
    p2 = new P2Sim(); p2.dacTrace = true;                       // (the trace shows DACs that move on their own as they go)
    termBaud = m.termBaud || termBaud; noteSaid = new Set();     // (v252: the baud check - each note once a run)
    p2.setXtal(m.xtal || 0); p2.setXtalHint(m.xtalHint || 0);   // (v252-pre3: the crystal - Chips…'s choice, the compiler's XINFREQ)
    if (m.adcSpread) p2.setAdcSpread(m.adcSpread, m.adcSeed);   // (each pin's ADC as on a real chip: a property of the chip, before anything runs)
    p2.setIdeal(!!m.ideal);                                     // (Timing: real, or ideal - no analog delays)
    if (m.rndBoot) p2.setRndBoot(m.rndBoot);                    // (v243-pre15: the hub's random generator starts where noise left it)
    p2.onSerial = onSer; serial.length = 0;
    if (m.boot) p2.coldBoot(); else p2.load(m.image);           // (boot: power-on through the ROM, which reads the flash or SD card: v154)
    termLine(p2, m.boot, m.debugBuild);
    if (m.psram) p2.setPsram(m.psram, m.psTiming);                // (PSRAMs on P57 / P56 / P55 down: v149)
    if (m.flash) { flashMem = flashMem || new P2Sim.PsMem(0, null); p2.setFlash(m.flash, flashMem); }   // (the W25Q128JV on P61..P58: v150)
    if (m.sd) p2.setSd(m.sd, sdCur(), Number.isInteger(m.sdBase) ? { base: m.sdBase } : undefined);                            // (the microSD socket on P61..P58: v153)
    if (m.pulls) p2.setPulls(m.pulls);                            // (board pull resistors: P61 10k up = boot from flash, P60, P59: v154)
    if (m.usbKbd !== undefined && m.usbKbd !== null && m.usbKbd >= 0) p2.setUsbKbd(m.usbKbd);   // (a USB keyboard on a pin pair: v258-pre3)
    if (m.hyper !== undefined && m.hyper !== null && m.hyper !== -1) {      // (the HyperRAM board on a pin group, or one or two chips on pins of the person's choice: v258-pre5 / pre6)
      const L = P2Sim.HY.chips(m.hyper); if (L) L.forEach((c, i) => { if (c && c.kind === 'flash' && !hyMems[i]) hyMems[i] = new P2Sim.PsMem(0, null, 0x1FFFFFF); });
      const e = p2.setHyper(m.hyper, m.hyTiming, hyMems); if (e) postMessage({ type: 'status', level: 'err', text: 'HyperRAM: ' + e + ' - no chip fitted' });
    }
    if (m.addons && m.addons.length) p2.setAddons(m.addons);      // (add-ons that are code, as their texts - v239-pre5)
    mapLive = !m.debugBuild && !m.boot && !m.mapLate;
    if (!mapLive) { const start = p2.startCog.bind(p2); p2.startCog = (...a) => { mapLive = true; p2.startCog = start; return start(...a); }; }
    if (m.pinWatch !== undefined) pinWatch = pinWatchOf(m.pinWatch, pinWatch.length ? pinWatch[0].span : PIN_SPAN0);
    if (pinWatch.length) pinWatchSet(pinWatch.map(e => e.pin));   // (watched from the start: exact, the Scene's rows from the first clock)
    if (m.xfrWatch !== undefined) xfrWatchL = xfrWatchOf(m.xfrWatch);
    if (m.cscWatch !== undefined) cscWatchL = xfrWatchOf(m.cscWatch);
    fifoWatch();                                                     // (the windows' cogs keep their FIFO data from the start)
    if (m.circuit) p2.setCircuit(m.circuit);
    rec = { debugBuild: !!m.debugBuild, hyMems: p2.hy ? [0, 1].map(i => p2.hy[i] && p2.hy[i].fl ? p2.hy[i].mem.cowClone() : null) : null, flashMem: m.flash ? flashMem.cowClone() : null, sdCard: m.sd ? { ...p2.sd.card, mem: p2.sd.card.mem.cowClone() } : null, events: [] };
    setMap(m.lineMap); vbaseOf = {}; lastSpin = []; step = null; skip = null; hit = null;
    bpRules = new Map(); asking = null;                         // (a new run: every breakpoint's passes are counted from none)
    setBreakpoints(m.breakpoints || []);
    wwSeen = []; wwMarks = []; setWrites(m.writes || []);       // (v263: the watched writes - counted from none too)
    sent = 0; logPend = []; logBusy = null; logResend = null; dacSent = 0; dacPend = []; logDroppedSeen = 0; gapSentAt = -1; simGoal = 0; runId = m.run; running = !m.paused; lastWall = performance.now();
    if (m.step) { step = { cog: 0, kind: 'into', key: -1, addr: -1, spin: false, dbase: 0, isCall: false, ret: -1 }; arm(); }
    if (m.profile) setProfiling(true);
    if (m.replay) { rp = { events: m.replay.events || [], ei: 0, until: m.replay.until || 0 }; running = true; }      // (v252: Share run)
    mons = []; monStart(m.monitors || m.monitor || null); hdStart(); scope = null; thinScope = 0; thinWants();   // (the Scope window sends its settings again after the load)
    if (!timer) tick();
  } else if (!p2) return;
  if (m.type === 'run' || m.type === 'pause' || m.type === 'clock') { stopCtx = null; passed = []; fastOver = null; solving = null; if (solver) solver.reset(); }
  if (m.type === 'run') {
    if (!running) {
      // continuing from a stop: don't stop again on the line it is sitting on
      if (m.from !== undefined) { const c = p2.cogs[m.from], L = c && map && hereOf(c); if (L) skip = { cog: m.from, addr: L.addr }; }
      running = true; lastWall = performance.now(); simGoal = p2.seconds(); tick();
    }
  }
  else if (m.type === 'bpAnswer') bpAnswer(m);
  else if (m.type === 'pause') { running = false; asking = null; rp = null; wwMark(); snapshot(map ? { debug: { ...debugState(pickCog(m.cog)), why: 'pause' } } : {}); }
  else if (m.type === 'step') { if (!running && beginStep(m.cog, m.kind, m.opts)) { running = true; lastWall = performance.now(); simGoal = p2.seconds(); tick(); } }
  else if (m.type === 'clock') { if (!running) clockStep(m.n, m.cog); }
  else if (m.type === 'breakpoints') { setBreakpoints(m.list); }
  else if (m.type === 'writes') { setWrites(m.list); }
  else if (m.type === 'inspect') { if (!running) snapshot(map ? { debug: { ...debugState(m.cog), why: 'inspect' } } : {}); }
  else if (m.type === 'poke') { if (p2 && Array.isArray(m.bytes)) { recEvent({ type: 'poke', addr: m.addr, bytes: m.bytes.slice() }); const a = m.addr >>> 0; for (let k = 0; k < m.bytes.length && a + k < p2.hub.length; k++) { if (p2.hxAny) p2.hxNote(a + k); p2.hub[a + k] = m.bytes[k] & 255; }
      // (v260-pre10; rogloh, forum #711: the open Memory window and the stopped cog's panel were "showing stale prior data after the variable is updated")
      sysSend(true); if (!running && map && Number.isInteger(m.cog)) snapshot({ debug: { ...debugState(pickCog(m.cog)), why: 'inspect', poke: true } }); } }      // (v231-pre1) a variable written from the Values mode
  // (v261, lane 3 - Chip, 24 Dec: "Yes, do the 3rd") A COG'S OWN REGISTER WRITTEN FROM THE DEBUGGER'S PANEL, while the chip stands: the register the cog's program has (the ones
  // set aside when the debug interrupt took it), then the stop again with the value in it - as a hub write does. Share run keeps and replays it.
  else if (m.type === 'pokeReg') { if (p2 && !running && Number.isInteger(m.cog) && Number.isInteger(m.reg)) { const c = p2.cogs[m.cog & 7], r = m.reg & 0x1FF; if (c) { recEvent({ type: 'pokeReg', cog: m.cog & 7, reg: r, value: m.value | 0 }); p2.userRegs(c)[r] = m.value | 0; }
      sysSend(true); if (map) snapshot({ debug: { ...debugState(pickCog(m.cog)), why: 'inspect', poke: true } }); } }
  else if (m.type === 'peek') { peek(m.id); }
  else if (m.type === 'listen') { const r = auAnswer(m); postMessage({ type: 'listen', id: m.id, ...r }, r.buf ? [r.buf.buffer] : []); }
  else if (m.type === 'serialIn') { recEvent(m); p2.serialIn(m.pin, m.bytes); }
  else if (m.type === 'usbKey') { if (p2 && p2.uk) { recEvent(m); usbKeyDo(p2, m); sysSend(true); } }
  else if (m.type === 'lineIn') { if (p2) { recEvent(m); if (m.baud) termBaud = m.baud; p2.lineSend(m.pin, m.bytes, m.baud); } }
  else if (m.type === 'runSave') postMessage({ type: 'runSaved', id: m.id, ...runSave() });      // (v252: Share run)
  else if (m.type === 'termBaud') { termBaud = m.baud || 0; noteSaid.delete('rx'); noteSaid.delete('tx'); }      // (v252: the Terminal's rate changed - the check looks again)   // (the terminal: keystrokes as a serial waveform on P63, v155)
  else if (m.type === 'speed') { speed = m.speed; rate = Math.min(1, speed); rateW = 0; if (p2) { simGoal = p2.seconds(); lastWall = performance.now(); } }   // (from now: no backlog run at the old speed into slow motion)
  else if (m.type === 'addonWindow') { const d = p2 && (p2.aos || []).find(x => x.name === m.name); postMessage({ type: 'addonActed', id: m.id, result: d && typeof d.ao.window === 'string' ? { window: d.ao.window } : { error: 'no window' } }); }
  else if (m.type === 'addonAct') { let r; if (!p2) r = { error: 'no run: Run the program first' }; else { recEvent({ type: 'addonAct', name: m.name, action: m.action, args: m.args }); r = p2.addonAct(m.name, m.action, m.args); }   // (a click in an add-on's window, or an AI: v239-pre5)
    postMessage({ type: 'addonActed', id: m.id, result: r }); if (p2) { sysSend(true); if (!running) snapshot(); } }
  else if (m.type === 'input') { recEvent(m); p2.setInput(m.pin, m.level); if (!running) snapshot(); }
  else if (m.type === 'monitor') { monStart(m.cfgs || m.cfg || null); }
  else if (m.type === 'compWave') { postMessage({ type: 'compWave', id: m.id, ...compWave(m.from, m.to, m.cols) }); }
  else if (m.type === 'compTrace') compTrace = m.span > 0 && m.cols > 0 ? { span: m.span, cols: m.cols } : null;
  else if (m.type === 'pinRows') { pinRowsWant = m.pins && m.pins.length && m.span > 0 && m.cols > 0 ? { pins: m.pins, span: m.span, cols: m.cols } : null; if (pinRowsWant && p2 && !running) { const t = p2.seconds(); postMessage({ type: 'pinRows', run: runId, ...p2.pinRows(pinRowsWant.pins, t - pinRowsWant.span, t, pinRowsWant.cols) }); } }
  else if (m.type === 'srcTrace') { srcTrace = m.span > 0 && m.cols > 0 ? { span: m.span, cols: m.cols } : null; thinWants(); if (srcTrace && p2 && !running && (p2.analogLog || p2.circ)) { const t = p2.seconds(); postMessage({ type: 'srcWave', run: runId, ...p2.srcWave(t - srcTrace.span, t, srcTrace.cols) }); } }
  else if (m.type === 'hdmiBits') { postMessage({ type: 'hdmiBits', id: m.id, ...hdBits(m.from, m.to) }); }
  else if (m.type === 'profile') { setProfiling(!!m.on); if (!running) snapshot(); }
  else if (m.type === 'profileReset') { if (p2 && p2.prof) { p2.prof = new Map(); profEnt = new Map(); profT0 = p2.now; } if (!running) snapshot(); }
  else if (m.type === 'analog') { recEvent(m); p2.setAnalog(m.pin, m.volts); if (!running) snapshot(); }
  else if (m.type === 'source') { recEvent(m); p2.setSource(m.pin, m.spec); if (!running) snapshot(); }
  else if (m.type === 'circuit') { recEvent(m); p2.setCircuit(m.text); if (!running) snapshot(); }   // (the breadboard block edited while running)
  else if (m.type === 'part') { recEvent(m); p2.setPart(m.id, m.props); if (!running) snapshot(); }   // (a knob turned, a button pressed)
  else if (m.type === 'wav') { P2Sim.addWav(m.id, m.rate, m.data); }   // (a recording a source plays: shared, never copied)
  else if (m.type === 'scope') { scopeSet(m.cfg); if (scope && (!running || !scope.run)) scNow(false); }   // (the Scope window's settings; stopped: shown again with them)
  else if (m.type === 'scopeForce') { if (scope) scNow(true); }
  else if (m.type === 'xfrState') { xfrWatchL = xfrWatchOf(m.watch); fifoWatch(); xfrSend(true); }   // (the Streamer windows: [{ cog, span }, ...])
  // (v242-pre6) the Memory window writes a long: a cog's register (as an instruction's write does - the pins follow DIR and OUT),
  // its LUT, or hub RAM (the top 16 KB too: this is the bench's hand, not the program's)
  else if (m.type === 'memPoke') { if (p2) { const c = p2.cogs[m.cog & 7], v = m.value >>> 0;
      if (m.space === 'hub') { const a = m.addr & 0xFFFFF, n = m.size === 1 || m.size === 2 ? m.size : 4; for (let k = 0; k < n && a + k < p2.hub.length; k++) { if (p2.hxAny) p2.hxNote(a + k); p2.hub[a + k] = v >>> (8 * k) & 255; } }      // (1, 2 or 4 bytes, low byte first)
      else if (m.space === 'lut') c.lut[m.addr & 0x1FF] = v; else p2.wrReg(c, m.addr & 0x1FF, v);
      sysSend(true); } }
  else if (m.type === 'sysState') { sysWatchL = sysWatchOf(m.watch); if (p2) p2.sysWatch(sysWatchL); sysSend(true); }   // (the system windows: [{ kind, cog }, ...])
  else if (m.type === 'cscState') { cscWatchL = xfrWatchOf(m.watch); fifoWatch(); cscSend(true); }   // (the Colour converter windows: [{ cog, span }, ...])
  else if (m.type === 'pinState') { pinWatch = pinWatchOf(m.watch !== undefined ? m.watch : m.pin, m.span >= 0 ? m.span : pinWatch.length ? pinWatch[0].span : PIN_SPAN0); if (!p2) return; if (!pinWatch.length) p2.rtlWatch(-1); else pinSend(true); }   // (the Smart pin windows: [{ pin, span }, ...], or the older { pin (-1: none), span })
  else if (m.type === 'stop') { running = false; asking = null; p2 = null; }
};

// ── The flash's and the SD card's contents across page reloads (v154) ──────
// Kept in IndexedDB, one record per 4 KB page ('f:<page>' / 's:<page>') plus the card's label and size ('s:meta').
// The memories are copy-on-write: after each save the live memory is marked shared (cowClone), so any write after that
// makes a new page object - a save compares page objects with the last save's and writes only the pages that changed.
// Messages wait until the restore is done. Without IndexedDB (Node, a locked-down viewer) nothing is kept.
const KEEP = { db: null, flash: null, sd: null, hyper: null, hyper0: null, sdMeta: '', busy: false, ready: false, queue: [] };
function keepOpen() {
  return new Promise(res => {
    try {
      if (typeof indexedDB === 'undefined') return res(null);
      const r = indexedDB.open('p2bench-chips', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('pages');
      r.onsuccess = () => res(r.result); r.onerror = () => res(null); r.onblocked = () => res(null);
    } catch { res(null); }
  });
}
function keepLoad(db) {
  return new Promise(res => {
    try {
      const tx = db.transaction('pages', 'readonly'), st = tx.objectStore('pages'), out = { f: new Map(), s: new Map(), h: new Map(), g: new Map(), meta: null };
      const rq = st.openCursor();
      rq.onsuccess = () => { const c = rq.result; if (!c) return; const k = String(c.key);
        if (k === 's:meta') out.meta = c.value; else if (k[1] === ':') { const m = k[0] === 'f' ? out.f : k[0] === 's' ? out.s : k[0] === 'h' ? out.h : k[0] === 'g' ? out.g : null; if (m && c.value instanceof Uint8Array && c.value.length === 4096) m.set(+k.slice(2), c.value); }
        c.continue(); };
      tx.oncomplete = () => res(out); tx.onerror = () => res(null); tx.onabort = () => res(null);
    } catch { res(null); }
  });
}
function keepDiff(tx, pre, mem, snap) {   // write the pages of mem that differ from snap; delete those gone. Returns the new snapshot
  const st = tx.objectStore('pages'), now = new Map(mem.pages);
  for (const [k, p] of now) if (!snap || snap.get(k) !== p) st.put(p.b.slice(), pre + k);
  if (snap) for (const k of snap.keys()) if (!now.has(k)) st.delete(pre + k);
  mem.cowClone();   // (marks the live memory shared: its next write to any page makes a new page object)
  return now;
}
function keepChanged(mem, snap) {
  if (!snap) return mem.pages.size > 0;
  if (snap.size !== mem.pages.size) return true;
  for (const [k, p] of mem.pages) if (snap.get(k) !== p) return true;
  return false;
}
function keepSave() {
  if (!KEEP.db || KEEP.busy) return;
  const fm = (p2 && p2.fl ? p2.fl.mem : null) || flashMem, card = (p2 && p2.sd ? p2.sd.card : null) || sdCard;
  const meta = card ? JSON.stringify({ label: card.label, sectors: card.sectors }) : '';
  const hmOf = i => (p2 && p2.hy && p2.hy[i] && p2.hy[i].fl ? p2.hy[i].mem : null) || hyMems[i], hm = hmOf(1), hm0 = hmOf(0);   // (the HyperFlashes: slot 1's pages under 'h:', slot 0's under 'g:' - v258-pre5 / pre6)
  const doF = fm && keepChanged(fm, KEEP.flash), doS = card && (keepChanged(card.mem, KEEP.sd) || meta !== KEEP.sdMeta), doH = hm && keepChanged(hm, KEEP.hyper), doG = hm0 && keepChanged(hm0, KEEP.hyper0);
  if (!doF && !doS && !doH && !doG) return;
  try {
    const tx = KEEP.db.transaction('pages', 'readwrite'); KEEP.busy = true;
    let nf = KEEP.flash, ns = KEEP.sd, nh = KEEP.hyper, ng = KEEP.hyper0;
    if (doF) nf = keepDiff(tx, 'f:', fm, KEEP.flash);
    if (doH) nh = keepDiff(tx, 'h:', hm, KEEP.hyper);
    if (doG) ng = keepDiff(tx, 'g:', hm0, KEEP.hyper0);
    if (doS) { ns = keepDiff(tx, 's:', card.mem, KEEP.sd); tx.objectStore('pages').put(JSON.parse(meta), 's:meta'); }
    tx.oncomplete = () => { KEEP.busy = false; KEEP.flash = nf; KEEP.sd = ns; KEEP.hyper = nh; KEEP.hyper0 = ng; if (doS) KEEP.sdMeta = meta; };
    tx.onerror = tx.onabort = () => { KEEP.busy = false; };
  } catch { KEEP.busy = false; }
}
if (typeof indexedDB === 'undefined') KEEP.ready = true;   // (no IndexedDB - Node, run.js's vm: messages go straight in)
else {
  const handle = onmessage;
  onmessage = e => { if (KEEP.ready) handle(e); else KEEP.queue.push(e); };
  const done = () => { KEEP.ready = true; for (const e of KEEP.queue.splice(0)) handle(e); };
  keepOpen().then(async db => {
    if (!db) return done();
    const got = await keepLoad(db);
    if (got) {
      if (got.f.size && !flashMem) { const m = new P2Sim.PsMem(0, null); for (const [k, b] of got.f) m.pages.set(k, { b, o: m.own }); flashMem = m; KEEP.flash = new Map(m.pages); m.cowClone(); }
      for (const [k, i] of [['h', 1], ['g', 0]]) if (got[k].size && !hyMems[i]) { const m = new P2Sim.PsMem(0, null, 0x1FFFFFF); for (const [pg, b] of got[k]) m.pages.set(pg, { b, o: m.own }); hyMems[i] = m; KEEP[i ? 'hyper' : 'hyper0'] = new Map(m.pages); m.cowClone(); }
      if (got.s.size && got.meta && !sdCard) {
        const m = new P2Sim.SdMem(); for (const [k, b] of got.s) m.pages.set(k, { b, o: m.own });
        sdCard = P2Sim.sdCard(m, got.meta.sectors, got.meta.label); KEEP.sd = new Map(m.pages); KEEP.sdMeta = JSON.stringify({ label: sdCard.label, sectors: sdCard.sectors }); m.cowClone();
      }
    }
    KEEP.db = db; done();
    setInterval(keepSave, 1500);
  }).catch(done);
}
