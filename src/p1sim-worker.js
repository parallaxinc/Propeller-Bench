// ─────────────────────────────────────────────────────────────────────────────
//  The Virtual P1's thread: src/p1sim.js (the P1 from its Verilog) run in real time, speaking the part of the
//  Virtual P2 worker's protocol (src/p2sim-worker.js) the view needs, so src/vp2.js shows a P1 as it shows a P2:
//  'state' reports (pins as the first 32 of 64, cogs, pin changes, serial bytes), load / run / pause / stop /
//  speed / clock / lineIn (the terminal's keys, as 8N1 on P31) / input (a pin clicked high). Messages for the P2's
//  own windows are not for a P1 and are ignored.
//  Starting: 'launch' - the program in hub RAM as the booter leaves it after a serial load (the stack marks at DBASE-8
//  / -4, cog 0 started on the interpreter, the clock mode set); 'eeprom' - the program written into the board's
//  24LC256, then power-on: the ROM's booter reads it and starts it; 'boot' - power-on with the EEPROM as it is.
//  The P1's serial output (P30) is decoded at the terminal's baud (8N1, idle high) and reported as pin 30's bytes.
//  The ROM (P1_ROM_B64: src/p1rom.js) is Parallax's, from github.com/parallaxinc/Propeller_1_Design (released here by Parallax, Inc. under MIT), with
//  $F000..$FFFF as read from Chip's P1 (bench/p1/results/p1bench2.txt).
// ─────────────────────────────────────────────────────────────────────────────
'use strict';
if (typeof P1Sim === 'undefined' && typeof importScripts === 'function') importScripts('p1rom.js', 'addons.js', 'p1sim.js', 'bbparts.js', 'p1circuit.js', 'p1mon.js', 'solve.js');
const P1Cls = (typeof P1Sim !== 'undefined' ? P1Sim : self.P1Sim).P1;
const ROM = (() => { const s = atob(P1_ROM_B64), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; })();

// (v259) rate: the chip's seconds per second of the watcher's, measured - an LED's glow is averaged over 30 ms of the watcher's time
let rate = 1, rateW = 0, rateS = 0;
const ledWin = () => 0.03 * Math.min(1, Math.max(1e-9, rate));
const rateNote = s => { const w = performance.now(); if (!rateW || w - rateW > 1000) { rateW = w; rateS = s; } else if (w - rateW >= 100) { rate = Math.max(0, s - rateS) / ((w - rateW) / 1000); rateW = w; rateS = s; } };
let runId = 0, running = false, speed = 1, timer = 0, lastWall = 0, simGoal = 0, halted = null, baud = 115200;
let eeprom = new Uint8Array(32768).fill(0xFF);     // the board's EEPROM: kept from run to run (Load EEPROM writes it)
let changes = [], serial = [];                      // for the next report
const FRAME = 33;
// The run: the chip and everything that follows it clock by clock, copied whole for the windows' strips (snaps).
//   p1: the simulator; xin: the crystal; secBase / clkBase / freq / cfgSeen: seconds against clocks across CLKSETs;
//   P30's decoder (frame, rxLevel, lastOut, lastDir); rxEnd: where the terminal's next byte goes on P31;
//   extBits: pins clicked high; quiet: replaying (nothing reported)
let S = null;
//   circ: the breadboard (src/p1circuit.js), stepped at clocks circ.t0 + k * circ.dtClk
const newRun = () => ({ p1: null, xin: 5e6, secBase: 0, clkBase: 0, freq: 12e6, cfgSeen: -1, frame: null, rxLevel: 1, lastOut: 0, lastDir: 0, rxEnd: 0, extBits: 0, quiet: false, circ: null });
const copyRun = r => ({ ...r, p1: r.p1.clone(), frame: r.frame ? { ...r.frame, edges: r.frame.edges.slice() } : null, quiet: false, circ: r.circ ? JSON.parse(JSON.stringify(r.circ)) : null });
// the inputs from outside, with the clock each arrived at, so a replay meets them again there: [clk, message]
let inputs = [];

// the clock the chip runs at for a clock mode (CLKSET's byte): RCFAST 12 MHz, RCSLOW 20 kHz, XINPUT, the PLL x1..x16
function freqOf(cfg) {
  const sel = cfg & 7;
  return sel === 0 ? 12e6 : sel === 1 ? 20e3 : sel === 2 ? S.xin : S.xin * (1 << (sel - 3));
}
const seconds = clk => S.secBase + (clk - S.clkBase) / S.freq;
// a CLKSET since the last look: seconds go on at the new rate. On the chip every write to the CLK register (the same
// value too) stops the clock for about 75 us (CLK_STALL; p1.silicon): each write the simulator noted (p1.cfgW) puts
// that gap into the seconds - the trace, the Scope, the terminal's decoder and the breadboard see it; CNT does not.
const CLK_STALL = 75e-6;
function clockAt(at, cfg, gap) {
  at = Math.max(S.clkBase, Math.min(S.p1.clk, at));      // the clock it changed on, however the run was sliced
  S.secBase = seconds(at) + gap; S.clkBase = at; S.cfgSeen = cfg; S.freq = freqOf(cfg); S.p1.clkHz = S.freq;
  if (gap && S.circ) { P1Circuit.hold(S.circ, gap); S.p1.inBits = S.circ.inBits; }
}
// ── SERIAL ON THE OTHER PINS (v264-pre5; Chip, 28 Dec 2026, of the Virtual P2's "Show serial data from other pins": "The virtual P1 should have this
// feature, too"). The P2's smart pins say what they send; a P1 sends serial by its own timing, so a pin is LISTENED TO: its driven level (not driven =
// high, the idle of 8N1) is logged; when the shortest pulse fits a standard baud rate (4%) and the log reads as at least three good frames - with an
// idle gap or two different bytes among them, so a square wave is not taken for a stream of "U" - the pin is serial at that rate and its bytes are
// reported as the P2's are ([pin, byte]; the page lists them "P25: ..."). Eight framing errors in sixteen frames: it is listened to again (the rate may
// have changed). A pin faster than 3 Mbaud (a counter's PLL, video) is left alone for half a second of the chip's time. P30 is the Terminal's own.
const OTH_BAUDS = [300, 600, 1200, 2400, 4800, 9600, 14400, 19200, 28800, 31250, 38400, 57600, 76800, 115200, 230400, 250000, 460800, 500000, 921600, 1000000, 2000000, 3000000];
const othSnap = w => { const b = 1 / w; for (const r of OTH_BAUDS) if (Math.abs(b - r) / r < 0.04) return r; return 0; };
function othEdges(t, lv, ch) {
  const P = S.oth.pins;
  while (ch) { const bit = ch & -ch, p = 31 - Math.clz32(bit), L = lv >>> p & 1; ch ^= bit;
    const q = P[p] || (P[p] = { e: [], on: 0, cpb: 0, frame: null, lvl: 1, n: 0, bad: 0, sleep: 0 });
    if (q.on) othAt(p, q, t, L); else if (t >= q.sleep) { const e = q.e; e.push(t, L); if (e.length > 1024) e.splice(0, 512); } }
}
function othAt(p, q, t, L) { othDone(p, q, t); if (q.frame) q.frame.edges.push([t, L]); else if (q.lvl === 1 && L === 0) q.frame = { t0: t, edges: [[t, 0]] }; q.lvl = L; }
function othDone(p, q, now) {
  const f = q.frame, cpb = q.cpb; if (!f || now < f.t0 + cpb * 9.5) return;
  const lvl = t => { let v = 1; for (const [c, x] of f.edges) { if (c > t) break; v = x; } return v; };
  let b = 0; for (let k = 0; k < 8; k++) b |= lvl(f.t0 + cpb * (1.5 + k)) << k;
  if (lvl(f.t0 + cpb * 9.5)) { serial.push([p, b]); q.n++; } else q.bad++;
  const after = f.edges.filter(([c]) => c > f.t0 + cpb * 9.5); q.frame = null; q.lvl = 1;
  if (q.n + q.bad >= 16) { if (q.bad >= 8) { q.on = 0; q.e = []; for (const [c, x] of after) q.e.push(c, x); q.n = q.bad = 0; return; } q.n = q.bad = 0; }
  for (const [c, x] of after) othAt(p, q, c, x);
}
// the log e ([t, level, t, level ...]) read as 8N1 from the falling edge at index i: the bytes, whether a frame was bad, whether the line idled, where it ends
function othDecode(e, i, cpb, now) {
  const bytes = []; let gap = false, k = i;
  for (;;) { const t0 = e[k], end = t0 + cpb * 9.5; if (end > now) break;
    let j = k, b = 0; const at = t => { while (j + 2 < e.length && e[j + 2] <= t) j += 2; return e[j + 1]; };
    for (let n = 0; n < 8; n++) b |= at(t0 + cpb * (1.5 + n)) << n;
    if (!at(end)) return null; bytes.push(b);
    let m = j + 2; while (m < e.length && e[m + 1] !== 0) m += 2;      // (the line is high at the stop bit: the next edge is the next start)
    if (m >= e.length) { k = m; if (now - end > cpb * 2) gap = true; break; }
    if (e[m] - end > cpb * 2) gap = true; k = m; }
  return { bytes, gap, rest: k };
}
function othLearn(p, q, now) {
  const e = q.e; if (e.length < 24) return;
  let w = Infinity; for (let i = 2; i < e.length; i += 2) { const d = e[i] - e[i - 2]; if (d < w) w = d; }
  if (w < 3e-7) { q.e = []; q.sleep = now + 0.5; return; }
  const baud = othSnap(w); if (!baud) return; const cpb = 1 / baud;
  const starts = [], late = []; for (let i = 0; i < e.length && starts.length + late.length < 12; i += 2) if (e[i + 1] === 0) (i === 0 || e[i] - e[i - 2] >= cpb * 10 ? starts : late).push(i);
  for (const i of starts.concat(late)) { const r = othDecode(e, i, cpb, now); if (!r || r.bytes.length < 3 || !(r.gap || r.bytes.some(b => b !== r.bytes[0]))) continue;
    for (const b of r.bytes) serial.push([p, b]);
    q.on = 1; q.cpb = cpb; q.frame = null; q.lvl = 1; q.n = q.bad = 0; q.e = []; q.baud = baud;
    for (let m = r.rest; m < e.length; m += 2) othAt(p, q, e[m], e[m + 1]);
    return; }
}
function othFlush(now) { const O = S.oth; if (!O) return; for (let p = 0; p < 32; p++) { const q = O.pins[p]; if (q) { if (q.on) othDone(p, q, now); else othLearn(p, q, now); } } }
function clockCheck() {
  const p1 = S.p1, W = p1.cfgW;
  if (W.length) { for (let i = 0; i < W.length; i += 2) clockAt(W[i], W[i + 1], CLK_STALL); W.length = 0; }
  if (p1.cfg !== S.cfgSeen) clockAt(p1.cfgClk || p1.clk, p1.cfg, 0);      // (the RTL's way, and a reset)
}

// P30's 8N1 at the terminal's baud: a frame starts at a falling edge from idle; each bit is read at its middle
// (in seconds since v179, not clocks: a clock that changes or stalls inside a byte is read as a terminal reads it)
function uartEdge(clk, level) { uartAt(seconds(clk), level); }
function uartAt(t, level) {
  uartFlushAt(t);
  if (S.frame) S.frame.edges.push([t, level]);
  else if (S.rxLevel === 1 && level === 0) S.frame = { t0: t, cpb: 1 / baud, edges: [[t, 0]] };
  S.rxLevel = level;
}
function uartFlush(clk) { uartFlushAt(seconds(clk)); }
function uartFlushAt(now) {
  const f = S.frame;
  if (!f || now < f.t0 + f.cpb * 9.5) return;
  const lvl = t => { let v = 1; for (const [c, x] of f.edges) { if (c > t) break; v = x; } return v; };
  let b = 0; for (let k = 0; k < 8; k++) b |= lvl(f.t0 + f.cpb * (1.5 + k)) << k;
  if (lvl(f.t0 + f.cpb * 9.5)) { if (!S.quiet) serial.push([30, b]); }      // (a missing stop bit: not a byte)
  else if (!S.quiet) S.frameErr = (S.frameErr || 0) + 1;      // (v252: ... but a framing error, counted - the Terminal's baud check: src/baudcheck.js)
  const after = f.edges.filter(([c]) => c > f.t0 + f.cpb * 9.5);
  S.frame = null; S.rxLevel = 1;
  for (const [c, x] of after) uartAt(c, x);
}
// The trace's P31: the host's serial line (a Prop Plug drives it; idle high) wherever the P1 does not drive the pin
// itself - so what is typed into the terminal shows there, bit by bit.
const withHost = (t, out, dir, rx) => ({ t, s: seconds(t), o0: (dir >>> 31 & 1) ? out : ((out & 0x7FFFFFFF) | (rx << 31)) >>> 0, o1: 0, d0: (dir | 0x80000000) >>> 0, d1: 0 });
// the host's edges the chip has taken since the last look (p1.rxWave up to rxWaveI), into the pin changes
function rxFlush() {
  const p1 = S.p1, w = p1.rxWave; if (!w) return;
  let i = p1.rxLogI | 0;
  for (; i < p1.rxWaveI; i++) { const [c, v] = w[i]; if (v === p1.rxLogV) continue; p1.rxLogV = v; if (!S.quiet) { const e = withHost(c, S.lastOut, S.lastDir, v); changes.push(e); logPin(e); } }
  p1.rxLogI = i;
}
// Too many pin changes to send (a counter or the video generator toggling a pin every few clocks): all but the last
// `keep` are folded - the pins that changed often in them become a "busy" stretch (the trace hatches it: from, to,
// their mask), and only the changes of the OTHER pins are kept, so a slow signal beside a fast one (the terminal's
// bytes on P31 next to a duty-mode pin) is still all there.
let foldBusy = null;
function fold(keep) {
  const cut = changes.length - keep; if (cut < 2) return;
  const n = new Uint32Array(32);
  for (let i = 1; i <= cut; i++) { let x = (changes[i].o0 ^ changes[i - 1].o0) | (changes[i].d0 ^ changes[i - 1].d0); while (x) { const b = 31 - Math.clz32(x); n[b]++; x &= ~(1 << b); } }
  let fast = 0; for (let b = 0; b < 32; b++) if (n[b] > 64) fast |= 1 << b;
  fast >>>= 0;
  if (!fast) { changes.splice(0, 0); return; }
  const out = [changes[0]];
  for (let i = 1; i < cut; i++) if ((((changes[i].o0 ^ changes[i - 1].o0) | (changes[i].d0 ^ changes[i - 1].d0)) & ~fast) !== 0) out.push(changes[i]);
  const from = changes[0].s, to = changes[cut].s;
  if (foldBusy) { foldBusy.to = to; foldBusy.m0 = (foldBusy.m0 | fast) >>> 0; } else foldBusy = { from, to, m0: fast, m1: 0 };
  changes = out.concat(changes.slice(cut));
}
// the video monitors (v219: src/p1mon.js): VGA and composite pictures made from the pin changes
const Mon = typeof P1Mon !== 'undefined' ? P1Mon.create({ chip: () => S.p1, freq: () => S.freq, seconds: clk => seconds(clk), post: (m, tr) => postMessage({ ...m, run: runId }, tr) }) : null;
// (v242) LISTEN: THE ONE RECORDER (BBParts.listenRec, src/bbparts.js - the P2's thread uses the same; before it,
// v242-pre11, the P1 had its own). A P1 has no DAC: its sound is a pin switching fast - a counter in DUTY mode, or
// PWM - and the speaker's filter makes the average. Every change of a pin's output (driven high: 3.3 V, else 0) is
// handed to the recorder as it comes (every one: the page's log folds fast pins away), and so is each breadboard
// node's voltage at each of the circuit's steps ("n:NAME"). The page asks ('listen') for what has changed, or for
// one source's boxes (volts).
const AUR = typeof BBParts !== 'undefined' && BBParts.listenRec ? BBParts.listenRec() : null;
let AU = null;
function auReset() { if (AUR) AUR.reset(); AU = AUR ? { hi: 0, x: null, l: null, k: null, c: null } : null; }
function auPins(clk, hi) {
  let ch = (hi ^ AU.hi) >>> 0; if (!ch) return; const sec = seconds(clk);
  while (ch) { const q = 31 - Math.clz32(ch); ch = (ch & ~(1 << q)) >>> 0; AUR.note(q, sec, hi >>> q & 1 ? 3.3 : 0); }
  AU.hi = hi;
}
// the breadboard's nodes after a step that ended at `sec` (it began at `s0`): each one's mean over the step, said
// only when it has moved (0.2 mV)
function auNodes(c, s0) {
  const x = c.x, nv = c.nv;
  if (AU.c !== c) { AU.c = c; AU.x = Float64Array.from(x); AU.l = new Float64Array(nv).fill(NaN); AU.k = c.names.map(nm => 'n:' + nm); return; }
  const X = AU.x, Lm = AU.l, K = AU.k;
  for (let j = 0; j < nv; j++) { const m = (X[j] + x[j]) / 2; X[j] = x[j]; if (!(Math.abs(m - Lm[j]) < 2e-4)) { Lm[j] = m; AUR.note(K[j], s0, m); } }
}
// -> { pins: [[key, changes, '']] } or, for one (pin: its key), { pin, buf (each box's mean voltage), rate, seconds }
function auAnswer(m) {
  if (!AU || !S) return { pins: [] };
  if (m.pin == null) return { pins: AUR.list().map(([k, n]) => [k, n, '']) };
  const key = typeof m.pin === 'string' && !/^\d+$/.test(m.pin) ? m.pin : +m.pin & 31, r = AUR.answer(key, m.seconds, seconds(S.p1.clk));
  return { pin: key, none: r.none, buf: r.buf, rate: r.rate, seconds: r.seconds, changes: r.changes };
}
function onPins(clk, out, dir) {
  if (S.bl) S.bl.push(clk, out >>> 0, dir >>> 0);      // (v242-pre10: a chip of a board - its pins' changes, for the board's wires)
  const t = Math.floor(clk);
  if (S.p1.cfgW.length || S.p1.cfg !== S.cfgSeen) clockCheck();
  rxFlush();
  if (!S.quiet) { const e = withHost(clk, out, dir, S.p1.rx); changes.push(e); logPin(e); if (changes.length > 12000) fold(300); }      // (v193: the log has the time inside the clock - a PLL pin's or the video generator's edges; the breadboard takes whole clocks)
  if (Mon && !S.quiet && !ai && Mon.any()) Mon.feed(clk, (out & dir) >>> 0);
  if (AU && !S.quiet && !ai) auPins(clk, (out & dir) >>> 0);
  const c = S.circ;
  if (c && S.stillRun) circUpTo(t);                 // (v241-pre5: a still circuit, passed over up to this change - every grid clock at or before it)
  if (c && P1Circuit.pinEdge(c, t, out, dir)) { if (!c.dyn) circSolve(t); else if (S.stillRun) S.p1.halt = 1; }      // (... which ends the chip's long run: the circuit is stepped again)
  const tx = (dir >>> 30 & 1) ? (out >>> 30 & 1) : 1;
  if (tx !== ((S.lastDir >>> 30 & 1) ? (S.lastOut >>> 30 & 1) : 1)) uartEdge(t, tx);
  if (!S.quiet && !ai) { const lv = ((out & dir) | ~dir) >>> 0, O = S.oth || (S.oth = { lv: 0xFFFFFFFF, pins: [] }), ch = (lv ^ O.lv) & 0xBFFFFFFF; O.lv = lv; if (ch) othEdges(seconds(clk), lv, ch); }      // (serial on the other pins: above)
  S.lastOut = out; S.lastDir = dir;
}

// an input from outside, now (and, replaying, again at its clock)
function apply(m) {
  const p1 = S.p1;
  if (m.type === 'lineIn' || m.type === 'serialIn') {                 // the terminal's bytes on P31, 8N1, after the last queued
    clockCheck();
    const cpb = S.freq / (m.baud || baud);
    if (!p1.rxWave) { p1.rxWave = []; p1.rxWaveI = 0; }
    let t = Math.max(p1.clk + 1, S.rxEnd);
    const put = (at, v) => p1.rxWave.push([Math.round(at), v]);
    for (const b of m.bytes) { put(t, 0); for (let k = 0; k < 8; k++) put(t + cpb * (k + 1), b >> k & 1); put(t + cpb * 9, 1); t += cpb * 10; }
    S.rxEnd = Math.ceil(t);
    if (p1.rxWaveI > 4096) { rxFlush(); p1.rxWave.splice(0, p1.rxWaveI); p1.rxWaveI = 0; p1.rxLogI = 0; }
  } else if (m.type === 'addonAct') {
    p1.addonAct(m.name, m.action, m.args);
  } else if (m.type === 'part') {
    if (S.circ) { circSolve(p1.clk); P1Circuit.setPart(S.circ, m.id, m.props); circSolve(Math.max(p1.clk, S.circ.last) + 1); }      /* (v224; findings 4) after the last solve, whenever that was: a private run sets its parts at clock 0, where the circuit had just been solved at clock 1 - and the press was never solved at all */
  } else if (m.type === 'circuit') {
    circSet(m.parts);
  } else if (m.type === 'input' && m.pin < 32) {
    S.extBits = m.level ? (S.extBits | (1 << m.pin)) >>> 0 : (S.extBits & ~(1 << m.pin)) >>> 0; p1.ext = S.extBits;
  }
}
function input(m) { inputs.push([S.p1.clk, m]); apply(m); }
// the breadboard: built at this clock; what its pins read goes to the chip
function circSet(parts) {
  const p1 = S.p1;
  clockCheck();
  if (!S.quiet) { hist = []; histMix = false; }      // (the nodes are numbered anew)
  // (v239-pre15) the add-ons' nodes are parts of the circuit, each on the net its block names - with no breadboard too
  const aon = []; (p1.aoAll || []).forEach((d, ai) => { for (const nm in d.nodes || {}) aon.push({ kind: 'aon', id: '~N' + ai + '.' + nm, nets: [d.nodes[nm].net], ao: ai, pin: nm }); });
  S.userParts = parts || null;
  S.circ = (parts && parts.length) || aon.length ? P1Circuit.build((parts || []).concat(aon), p1.clk, S.freq) : null;
  if (S.circ) for (const q of S.circ.terms) { const N = p1.aoAll[q.ao].nodes[q.name]; q.g = N.g; q.v = N.v; }      // (what each puts there now)
  if (S.circ) { P1Circuit.pinEdge(S.circ, p1.clk, p1.pinOut, p1.pinDir); circSolve(p1.clk + 1); }
  else { p1.inMask = 0; p1.inBits = 0; }
}
function circSolve(t) {
  const c = S.circ; if (!c) return;
  clockCheck();
  // (for the Scope; the steps at a pin's edges inside a grid step too. Each entry has its own time in seconds, s:
  // the map from clocks changes with a CLKSET. m: a step the pins changed too fast in to be stepped at their edges -
  // the nodes under each drive the pins had, the stretches in order, the rate they were at: see scNodeEv)
  const keep = at => { if (!S.quiet) hist.push({ t: at, s: seconds(at), x: Float32Array.from(c.x), h: c.dyn ? 0 : 1 }); };      // (h: held - a circuit solved only at changes steps there)
  const auS0 = c.lastSec;
  P1Circuit.step(c, t, seconds(t), S.freq, keep, !S.quiet);
  keep(t);
  if (AU && !S.quiet && c.nv) auNodes(c, auS0 === undefined ? seconds(t) : auS0);      // (Listen: the nodes over this step)
  if (c.mix) {
    const M = c.mix, n = c.x.length, xs = new Float32Array(M.xs.length * n); c.mix = null;
    for (let j = 0; j < M.xs.length; j++) xs.set(M.xs[j], j * n);
    if (!S.quiet) { hist[hist.length - 1].m = { s0: seconds(M.t0), f: S.freq, span: M.span, n, xs, runs: M.runs ? Float32Array.from(M.runs) : null }; histMix = true; }
  }
  // (v263-pre8; Chip, 27 Dec 2026, of the duty-mode DAC example on the Virtual P1: "The scope hardly ever updates. Why?") THE RECORD MUST REACH BACK AS FAR
  // AS THE SCOPE LOOKS. A circuit a counter switches at megahertz makes an entry about every microsecond, so 80,000 of them were 60 to 80 ms - and that
  // example's own Scope looks at 200 ms with its trigger in the middle: the crossing was never 100 ms old and still on record, so it never triggered, and
  // its untriggered sweeps showed the last third of the screen. When the record is full and does not yet span what the Scope needs (2.2 of its windows),
  // its older three quarters are THINNED - every second entry kept - and nothing is cut off; the newest quarter stays whole. Old entries get sparser each
  // time, which a screen of a few hundred columns over that span cannot tell. With no Scope, or a record that is long enough, the oldest quarter goes as before.
  if (hist.length > (histMix ? 80000 : 240000)) {
    const need = scope ? scope.win * 2.2 : 0, span = hist[hist.length - 1].s - hist[0].s;
    if (need > 0 && span * 0.75 < need) { const cut = hist.length - (hist.length >> 2); let w = 0; for (let i = 0; i < cut; i += 2) hist[w++] = hist[i]; for (let i = cut; i < hist.length; i++) hist[w++] = hist[i]; hist.length = w; }
    else hist.splice(0, hist.length >> 2);
  }
  if (c.dyn && c.freq !== S.freq && (t - c.t0) % c.dtClk === 0) P1Circuit.regrid(c, t, S.freq);      // a CLKSET: the grid at the new rate, from a grid point
  S.p1.inMask = c.inMask; S.p1.inBits = c.inBits;
  // (v242) the add-ons' logic pins on nodes look at what was solved; what one answers is on its node from here (solved again, looked at again)
  if (c.terms.length && S.p1.aoAll && !S.aoLook) { S.aoLook = 1; try { for (let g = 0; g < 4 && S.p1.aoLogicScan((ai, nm) => P1Circuit.nodeV(c, ai, nm)); g++); } finally { S.aoLook = 0; } }
}
// (v241-pre5) the circuit brought to the last grid clock at or before t: passed over while nothing in it moves
// (P1Circuit.skip - no solve, no step), else step by step
function circUpTo(t) {
  const c = S.circ; if (!c || !c.dyn) return;
  const g = c.t0 + Math.floor((t - c.t0) / c.dtClk) * c.dtClk; if (g <= c.last) return;
  if (P1Circuit.skip(c, g, seconds(g), S.freq)) { if (!S.quiet) hist.push({ t: g, s: seconds(g), x: Float32Array.from(c.x), h: 0 }); return; }
  for (let q = c.t0 + (Math.floor((c.last - c.t0) / c.dtClk) + 1) * c.dtClk; q <= g; q += c.dtClk) circSolve(q);
}
// run the chip to clock `to`, the breadboard stepped on its grid (the same clocks however the run is sliced)
function runTo(to) {
  const p1 = S.p1, c = S.circ;
  while (p1.clk < to) {
    // (v241-pre5) NOTHING MOVING IN THE CIRCUIT: the chip is not cut into the grid's steps (6 clocks with a MOSFET's gate
    // resistor - and so never passed over its own waits either). It runs on until a circuit pin's drive changes
    // (onPins: the circuit is brought up to there, the run handed back) or the clock mode does; the circuit is then
    // where its steps would have left it. The Virtual P1 ran such a circuit at a hundredth of real time.
    if (c && c.dyn && c.still && c.freq === S.freq && !p1.cfgW.length && p1.cfg === S.cfgSeen) {
      S.stillRun = 1; p1.halt = 0; p1.haltCfg = S.cfgSeen;
      try { p1.run(to - p1.clk); } finally { S.stillRun = 0; p1.halt = 0; p1.haltCfg = undefined; }
      circUpTo(p1.clk);
      if (p1.hit) return;
      continue;
    }
    let next = to;
    if (c && c.dyn) { const k = Math.floor((p1.clk - c.t0) / c.dtClk) + 1; next = Math.min(to, c.t0 + k * c.dtClk); }
    p1.run(next - p1.clk);
    if (c && c.dyn && (p1.clk - c.t0) % c.dtClk === 0) circSolve(p1.clk);
    if (p1.hit) return;                             // (a watched place: the caller looks)
  }
}

// (v252) SHARE RUN (src/sharerun.js): what a run started from - the load message, the EEPROM as it found it - and its
// inputs with their clocks; a replay meets them again at their clocks, as fast as it goes, and pauses where it was saved
let eeStart = null, eeMine = null, rp = null;
function start(m) {
  if (m.replay) { if (!eeMine) eeMine = eeprom; eeprom = new Uint8Array(32768).fill(0xFF); if (m.replay.eeprom) eeprom.set(new Uint8Array(m.replay.eeprom).subarray(0, 32768)); }
  else if (eeMine) { eeprom = eeMine; eeMine = null; }
  eeStart = eeprom.slice();
  rp = null;
  S = newRun();
  const p1 = S.p1 = new P1Cls();
  p1.setRom(ROM);
  p1.silicon = m.silicon !== false; p1.clkHz = S.freq;      // (the chip where it is not its Verilog: src/p1sim.js)
  auReset();
  runId = m.run; halted = null; changes = []; serial = []; inputs = []; snaps = []; stripAt = 0; stepGoal = null; plog = []; hist = [];
  if (scope) { scope.scanT = -Infinity; scope.trigS = -Infinity; scope.lastT = null; scope.lastCapS = -Infinity; scope.state = ''; }
  ruleAt = new Map(); rulePasm = new Map(); asking = null;      // (a new run: every breakpoint's passes are counted from none)
  setMap(m.map); setBreakpoints(m.breakpoints); setProfiling(!!m.profile);
  wwSeen = []; wwMarks = []; wwSeq = 0; wwPend = null; wwHw = wwNewHw(); setWrites(m.writes || []);      // (v263: the watched writes - a new run counts from none)
  if (Mon) Mon.start(m.monitors || null, true);
  baud = m.baud || 115200;
  p1.rxLogI = 0; p1.rxLogV = 1;
  p1.rx = 1;                                        // (the serial line idles high, as with a Prop Plug on P31 / P30)
  p1.ext = 0;
  if (m.addons && m.addons.length) p1.setAddons(m.addons, clk => seconds(clk));      // (add-ons that are code, as their texts: v239-pre14)
  // (v239-pre15) their nodes: set in the circuit from this clock on (solved up to it first, as a part's change is), read as it stands at this clock
  p1.aoNodeSet = (ai, name, g, v) => { const c = S.circ; if (!c) return; circSolve(S.p1.clk); if (P1Circuit.setNode(c, ai, name, g, v)) circSolve(Math.max(S.p1.clk, c.last) + 1); };
  p1.aoNodeGet = (ai, name) => { const c = S.circ; if (!c) return 0; if (S.p1.clk > c.last) circSolve(S.p1.clk); return P1Circuit.nodeV(c, ai, name); };
  const img = m.image ? new Uint8Array(m.image) : null;
  runImg = img;                                     // (for Solve: a step asked for with the load finds the hub's RAM still empty)
  if (img && img.length >= 8) {
    const dv = new DataView(img.buffer, img.byteOffset, img.byteLength);
    const clkfreq = dv.getUint32(0, true), mode = img[4] & 7;
    S.xin = mode >= 3 ? clkfreq / (1 << (mode - 3)) : mode === 2 ? clkfreq : S.xin;
  }
  // hub RAM as the booter leaves it after a serial load: the image, zeros, the stack marks below DBASE ($FFF9FFFF
  // twice) - what Load RAM runs, and what Load EEPROM writes into the EEPROM (the booter programs all 32 KB of RAM)
  const ramImage = () => {
    const im = new Uint8Array(32768); im.set(img.subarray(0, 32768));
    const dbase = im[10] | im[11] << 8;
    if (dbase >= 8 && dbase <= 32768) for (const a of [dbase - 4, dbase - 8]) { im[a] = 0xFF; im[a + 1] = 0xFF; im[a + 2] = 0xF9; im[a + 3] = 0xFF; }
    return im;
  };
  if (m.mode === 'eeprom' && img) eeprom = ramImage();
  p1.setEeprom(eeprom);
  p1.eeprom.mem = eeprom;                           // (one EEPROM, the board's: what a program writes into it stays)
  if (m.mode === 'launch' && img) p1.launch(ramImage());
  p1.onPins = onPins;
  clockCheck();
  if (m.circuit || (p1.aoAll || []).some(d => d.nodeN)) circSet(m.circuit || []);      // (an add-on's nodes make a circuit with no breadboard too)
  running = !m.paused && !m.step; lastWall = performance.now(); simGoal = 0;
  if (m.replay) { rp = { inputs: m.replay.inputs || [], ei: 0, until: m.replay.until || 0 }; running = true; }
  clockCheck();
  snapNow();
  setWatch();
  if (m.step) { beginStep(0, 'into', m.opts); running = true; tick(); return; }
  report();
  if (running) tick();
}
// run on: the chip, with the inputs logged and a copy for the strips now and then
function advance(n) {
  const p1 = S.p1, end = p1.clk + n;
  while (p1.clk < end) {
    snapDue();
    runTo(Math.min(end, snaps[snaps.length - 1].clk + snapGap()));
    if (p1.hit) return;
  }
}

// ── the Scope window (src/scope.js; the P2 worker's protocol): triggered captures of up to 4 channels - a pin (its
// drive from the pin log: 3.3 V / 0 V, nothing where nobody drives it; a pin on the breadboard: its node's voltage) or
// a breadboard node by name. Display only. plog: the pin changes kept (the host's line on P31 in them); hist: the
// breadboard's node voltages after each step. { from, to, trig, cols, ch: [{ pin, kind, mn, mx } | null], meas }
let scope = null, plog = [], hist = [], histMix = false;
// (v258-pre17; Chip, 21 Dec 2026: "And I don't get a waveform, like on the Propeller 2.") THE TRACE'S ANALOG ROWS: a pin on the
// breadboard shows its node's voltage over the trace's window, a column at a time (min and max), as the P2's p2.srcWave
// does - from hist, the steps the circuit was solved at. srcTr: { span, cols }, as the window asks (its 'srcTrace' message)
let srcTr = null;
function p1Wave(from, to, cols) {
  const out = { from, to, cols, pins: {} }, c = S && S.circ; if (!c || !(to > from) || cols < 1) return out;
  const dt = (to - from) / cols, fix = k => (k === -2 ? 3.3 : 0);
  let lo = 0, hi = hist.length; while (lo < hi) { const m = (lo + hi) >> 1; if (hist[m].s < from) lo = m + 1; else hi = m; }
  const first = lo, nowS = seconds(S.p1.clk);
  for (const p of c.pins) {
    const k = c.pinNode[p]; if (k === -3 || k === undefined) continue;
    const mn = new Array(cols).fill(null), mx = new Array(cols).fill(null);
    if (k < 0) { mn.fill(fix(k)); mx.fill(fix(k)); out.pins[p] = [mn, mx]; continue; }
    let i = first, prev = first > 0 ? hist[first - 1].x[k] : (hist.length ? null : c.x[k]);
    for (let j = 0; j < cols; j++) {
      const a = from + j * dt, b = a + dt; if (a > nowS) break;
      let l = prev, h = prev;
      for (; i < hist.length && hist[i].s < b; i++) { const e = hist[i], v = e.x[k];
        if (l === null || v < l) l = v; if (h === null || v > h) h = v;
        if (e.m && e.m.xs) { const n = e.m.n; for (let q = k; q < e.m.xs.length; q += n) { const w = e.m.xs[q]; if (w < l) l = w; if (w > h) h = w; } }
        prev = v; }
      if (l === null) continue;
      mn[j] = Math.max(-0.3, Math.min(3.6, l)); mx[j] = Math.max(-0.3, Math.min(3.6, h));
    }
    out.pins[p] = [mn, mx];
  }
  return out;
}
function logPin(e) { plog.push(e); if (plog.length > 600000) { plog.splice(0, 150000); if (ai) ai.dropped = true; } }
const SC_EDGE = { rise: 1, fall: 2, either: 3 };
function scChan(p) {
  if (p === null || p === undefined || p === '' || (typeof p === 'number' && p < 0)) return -1;
  if (typeof p === 'number') return p & 31;
  const t = String(p).trim(), m = /^p?(\d+)$/i.exec(t);
  return m ? (+m[1] & 31) : t || -1;
}
function scopeSet(cfg) {
  if (!cfg) { scope = null; return; }
  const C = scope || { scanT: -Infinity, lastT: null, wall: 0, lastCapS: -Infinity, state: '', run: true, trigS: -Infinity };
  C.ch = (cfg.ch || []).slice(0, 16).map(scChan); while (C.ch.length < 4) C.ch.push(-1);
  const t = cfg.trig || {};
  C.trig = { ch: Math.max(0, Math.min(15, t.ch | 0)), edge: SC_EDGE[t.edge] ? t.edge : 'rise', level: Number.isFinite(+t.level) ? +t.level : 1.65 };
  C.win = Math.max(1e-9, +cfg.win || 1e-3); C.pre = Math.max(0, Math.min(1, cfg.pre ?? 0.5));
  C.mode = cfg.mode === 'normal' || cfg.mode === 'single' ? cfg.mode : 'auto';
  C.cols = Math.max(16, Math.min(2000, cfg.cols | 0 || 500));
  C.view = Number.isFinite(cfg.view) ? +cfg.view : null;      // (v216: looking back - the window's start, set by a drag or a zoom while stopped)
  if (cfg.run !== undefined && cfg.run !== C.run) { C.run = !!cfg.run; if (C.run) { C.scanT = S ? seconds(S.p1.clk) : -Infinity; C.trigS = C.scanT; } }
  scope = C;
}
function scNode(name) {
  const u = name.toUpperCase();
  if (u === 'GND' || u === 'VSS' || u === '0V') return -1;
  if (u === '3V3' || u === 'VIO' || u === 'VDD' || u === 'VCC' || u === '3.3V') return -2;
  const c = S.circ; if (!c) return null;
  let r = c.ref[name];
  if (r === undefined) { const k = Object.keys(c.ref).find(x => x.toUpperCase() === u); if (k !== undefined) r = c.ref[k]; }
  return r === undefined || r === -3 ? null : r;
}
function scKind(pin) {
  if (typeof pin === 'string') { const r = scNode(pin); return r === null ? { kind: 'none', pin } : { kind: 'node', pin, r }; }
  if (S.circ && S.circ.pinNode[pin] !== -3) return { kind: 'bb', pin, r: S.circ.pinNode[pin] };
  return { kind: 'dig', pin };
}
// a pin's drive from the pin log over [from, to) (seconds): { v0, ev: [[s, v]] }
function scDig(pin, from, to) {
  const L = plog, val = e => (e.d0 >>> pin) & 1 ? ((e.o0 >>> pin) & 1 ? 3.3 : 0) : NaN;
  let lo = 0, hi = L.length; while (lo < hi) { const m = (lo + hi) >> 1; if (L[m].s < from) lo = m + 1; else hi = m; }
  const v0 = lo > 0 ? val(L[lo - 1]) : L.length ? NaN : val(withHost(0, S.p1.pinOut, S.p1.pinDir, S.p1.rx));
  const ev = []; let prev = v0;
  for (let i = lo; i < L.length && L[i].s < to; i++) { const v = val(L[i]); if (v !== prev && !(v !== v && prev !== prev)) { ev.push([L[i].s, v]); prev = v; } }
  return { v0, ev };
}
// a breadboard node's voltage steps over clocks [c0, c1): the same shape (NaN before what is kept)
const scFix = r => r === -2 ? 3.3 : 0;
// (v193) A step the pins changed too fast in (m): the node is given as it was under each stretch of drive, at the
// stretch's time - or, where a column (res seconds) is wider than the step or the stretches were too many to keep,
// as its lowest and its highest in the step, so the column shows the band it swung through. Times are each entry's
// own seconds (s), so a capture is right across a change of the clock's rate.
function scNodeEv(r, from, to, res) {
  if (r < 0) return { v0: scFix(r), ev: [] };
  const H = hist;
  let lo = 0, hi = H.length; while (lo < hi) { const m = (lo + hi) >> 1; if (H[m].s < from) lo = m + 1; else hi = m; }
  let v0 = NaN; const ev = [];
  const put = (s, v, held) => { if (s < from) v0 = v; else if (s < to) ev.push([s, v, held]); };      // (held: a level from then on, not a sample of a slope - scFind)
  for (let i = Math.max(0, lo - 1); i < H.length; i++) {
    const e = H[i], m = e.m;
    if (!m) { put(e.s, e.x[r], e.h); if (e.s >= to) break; continue; }
    const ns = m.xs.length / m.n;
    if (m.runs && !(res > m.span / m.f)) { let at = 0; for (let j = 0; j < m.runs.length; j += 2) { put(m.s0 + at / m.f, m.xs[m.runs[j + 1] * m.n + r], 1); at += m.runs[j]; } }
    else { let a = Infinity, b = -Infinity; for (let j = 0; j < ns; j++) { const v = m.xs[j * m.n + r]; if (v < a) a = v; if (v > b) b = v; } put(m.s0, a, 1); put(m.s0 + m.span / m.f / 2, b, 1); }
    if (m.s0 >= to) break;
  }
  return { v0, ev };
}
// a pin on the breadboard: while the P1 drives it, its drive (3.3 V / 0 V, edge for edge from the pin log - the
// solver's node there is the drive averaged over its step, which would smear a counter's one-clock pulses into
// their mean); while it does not, its node's voltage
function scPinEv(pin, r, from, to, res) {
  const d = scDig(pin, from, to); if (pin === 31) return scNodeEv(r, from, to, res);      // (P31's "drive" in the log is the host's line: the node has it)
  const n = scNodeEv(r, from, to, res), ev = [];
  let dv = d.v0, nv = n.v0, i = 0, j = 0;
  const cur = () => dv === dv ? dv : nv;
  const v0 = cur(); let prev = v0;
  while (i < d.ev.length || j < n.ev.length) {
    let t;
    if (j >= n.ev.length || (i < d.ev.length && d.ev[i][0] <= n.ev[j][0])) { t = d.ev[i][0]; dv = d.ev[i][1]; i++; } else { t = n.ev[j][0]; nv = n.ev[j][1]; j++; }
    const v = cur(); if (v !== prev && !(v !== v && prev !== prev)) { ev.push([t, v]); prev = v; }
  }
  return { v0, ev };
}
const scRead = (k, from, to, res) => k.kind === 'dig' ? scDig(k.pin, from, to) : k.kind === 'bb' ? scPinEv(k.pin, k.r, from, to, res) : scNodeEv(k.r, from, to, res);
function scCols(r, from, to, cols) {
  const mn = new Float32Array(cols).fill(NaN), mx = new Float32Array(cols).fill(NaN), dt = (to - from) / cols, ev = r.ev;
  let a = r.v0, j = 0;
  for (let c = 0; c < cols; c++) {
    const e1 = from + (c + 1) * dt; let lo = a, hi = a;
    while (j < ev.length && ev[j][0] < e1) { a = ev[j][1]; if (a === a) { if (!(lo <= a)) lo = a; if (!(hi >= a)) hi = a; } j++; }
    mn[c] = lo; mx[c] = hi;
  }
  return [mn, mx];
}
// trigger crossings of the trigger channel in (from, to]: the first, the last, or all (seconds); a breadboard
// voltage must have been 40 mV past the level the other way first (noise does not retrigger), its crossing
// placed linearly between the two steps (a held level - a circuit solved only at changes, a stretch of a fast
// pin's drive - crosses where it begins)
function scFind(from, to, which) {
  const C = scope, pin = C.ch[C.trig.ch]; if (pin === -1 || !(to > from)) return which === 'all' ? [] : null;
  const L = C.trig.level, E = SC_EDGE[C.trig.edge], k = scKind(pin), out = [];
  if (k.kind === 'none' || (k.kind !== 'dig' && k.r < 0)) return which === 'all' ? [] : null;
  const r = scRead(k, from, to), H = k.kind === 'node' ? 0.04 : 0;
  let u = r.v0, us = from, arm = 0;
  if (u <= L - H) arm |= 1; if (u >= L + H) arm |= 2;
  for (const [s, v, held] of r.ev) {
    if (s > from && u === u && v === v) {
      const dir = (E & 1) && (arm & 1 || !H) && u < L && v >= L ? 1 : (E & 2) && (arm & 2 || !H) && u >= L && v < L ? 2 : 0;
      if (dir) { const T = k.kind !== 'node' || held ? s : us + (v !== u ? (L - u) / (v - u) : 1) * (s - us); if (which === 'first') return T; out.push(T); arm = 0; }
    }
    if (v <= L - H) arm |= 1; if (v >= L + H) arm |= 2;
    u = v; us = s;
  }
  return which === 'all' ? out : out.length ? out[out.length - 1] : null;
}
function scCapture(from, to, trig) {
  const C = scope, cols = C.cols, ch = [];
  for (let q = 0; q < C.ch.length; q++) {
    const pin = C.ch[q]; if (pin === -1) { ch.push(null); continue; }
    const k = scKind(pin); let mn, mx;
    if (k.kind === 'none') { mn = new Float32Array(cols).fill(NaN); mx = new Float32Array(cols).fill(NaN); }
    else [mn, mx] = scCols(scRead(k, from, to, (to - from) / cols), from, to, cols);
    ch.push({ pin, kind: k.kind, mn, mx });
  }
  let period = null;
  { const all = scFind(from, to, 'all'); if (all.length >= 2) period = (all[all.length - 1] - all[0]) / (all.length - 1); }
  return { from, to, trig, cols, ch, meas: { period }, at: seconds(S.p1.clk) };
}
function scSend(state, cap) { if (scope) scope.state = state; postMessage({ type: 'scope', run: runId, state, cap: cap || null, running }); }
// after each running report: look for the trigger in what has run since, send a capture when one is complete
function scTick() {
  const C = scope; if (!C || !S) return;
  if (!C.run) { if (C.state !== 'stop') scSend('stop'); return; }
  const now = seconds(S.p1.clk), pre = C.win * C.pre, post = C.win - pre, wall = performance.now();
  if (C.mode !== 'single' && wall - C.wall < 45) return;
  const to = now - post - 2 / S.freq;
  let from = C.scanT; const span = (C.mode === 'single' ? 200 : 2) * C.win;
  const from0 = from; if (from < to - span) from = to - span;
  let T = null;
  if (to > from) { T = scFind(from, to, C.mode === 'single' ? 'first' : 'last'); C.scanT = to;
    // (v208) A pin's edges that fell in what that skipped: a short burst now and then - a 30 ns byte every 20 ms -
    // was nearly never inside the last two windows when the Scope looked, so it never triggered. Where the trigger
    // channel is a pin's logic (its edges are a list, cheap to search however long the time), the skipped stretch is
    // searched too: newest first (Single: oldest first), in growing pieces, for a few milliseconds at most
    if (T === null && from > from0 && C.ch[C.trig.ch] !== -1) { const kk = scKind(C.ch[C.trig.ch]);
      if (kk.kind === 'dig') { const t0 = performance.now(); let w = span * 16;
        if (C.mode === 'single') { let lo = from0; while (T === null && lo < from && performance.now() - t0 < 6) { const hi = Math.min(from, lo + w); T = scFind(lo, hi, 'first'); lo = hi; w *= 8; } }
        else { let hi = from; while (T === null && hi > from0 && performance.now() - t0 < 6) { const lo = Math.max(from0, hi - w); T = scFind(lo, hi, 'last'); hi = lo; w *= 8; } } } } }
  if (T !== null) {
    C.lastT = T; C.trigS = T; C.wall = wall; C.lastCapS = now;
    if (C.mode === 'single') C.run = false;
    scSend(C.mode === 'single' ? 'stop' : 'trig', scCapture(T - pre, T + post, T));
  } else if (C.mode === 'auto' && wall - C.wall > 150 && now - C.trigS > 2 * C.win && now - C.lastCapS >= C.win) {
    C.wall = wall; C.lastCapS = now; C.lastT = null;
    scSend('auto', scCapture(Math.max(0, now - C.win), Math.max(0, now - C.win) + C.win, null));
  } else if (C.state !== 'armed' && (wall - C.wall > 300 || !C.state)) scSend('armed');
}
function scNow(force) {
  const C = scope; if (!C || !S) return;
  const now = seconds(S.p1.clk), pre = C.win * C.pre;
  if (force) C.view = null;
  // (v216) looking back: the window where the person put it, as far as the record reaches (not past now); the trigger
  // time goes with it, so times read from the trigger and its mark shows when it is in view
  if (C.view !== null) { const a = Math.max(0, Math.min(C.view, Math.max(0, now - C.win))); scSend(C.run ? C.state || 'armed' : 'stop', scCapture(a, a + C.win, C.lastT)); return; }
  if (!force && C.lastT !== null && C.lastT + C.win - pre <= now) { scSend(C.run ? C.state || 'armed' : 'stop', scCapture(C.lastT - pre, C.lastT - pre + C.win, C.lastT)); return; }
  const a = Math.max(0, now - C.win); C.lastT = null; C.wall = performance.now(); C.lastCapS = now;
  if (force && C.mode === 'single') C.run = false;
  scSend(C.run ? 'auto' : 'stop', scCapture(a, a + C.win, null));
}

// ── the source map (OpenSpin's, tools/openspin-web: where each Spin statement and DAT line is in hub RAM) ──
// stmtAt[a]: a Spin statement starts at hub byte a; bpAt[a]: with a breakpoint; bpPasm[long]: a DAT line's long with one
// (v259-pre4) SOLVE (src/solve.js): the expressions' pieces, and the bytes of the statement an address is in
let solver = null, solving = null, runImg = null;
function stmtOf(a) {
  if (!map) return null; const S0 = map.spin; let lo = 0, hi = S0.length - 1, at = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (S0[m][0] <= a) { at = m; lo = m + 1; } else hi = m - 1; }
  if (at < 0) return null; const key = S0[at][1] * 1e6 + S0[at][2]; let i = at, j = at;
  while (i > 0 && S0[i - 1][1] * 1e6 + S0[i - 1][2] === key) i--; while (j < S0.length - 1 && S0[j + 1][1] * 1e6 + S0[j + 1][2] === key) j++;
  const o = map.objects.find(o => a >= o.base && a < o.base + o.size); if (!o || S0[i][0] < o.base) return null;
  return { key, s: S0[i][0], e: Math.min(o.base + o.size, j + 1 < S0.length ? S0[j + 1][0] : 65536) };
}
const topOf = g => { const p1 = S.p1, a = (g.ram[DCURR] - 4) & 0x7FFC; return p1.ram[a] | p1.ram[a + 1] << 8 | p1.ram[a + 2] << 16 | p1.ram[a + 3] << 24; };
let map = null, stmtAt = new Uint8Array(65536), bpAt = new Uint8Array(65536), bpPasm = new Uint8Array(16384), bps = [], anyBp = false;
// (v228-pre4) a breakpoint's RULE (src/bpcond.js; an entry's fourth and fifth place: every, when): ruleAt - a statement's hub
// address -> { every, when, n: the passes counted }; rulePasm - a DAT long's index -> the same. A count alone is kept
// here (bpCome); a condition is the page's to work out - it is asked (askCond) and the chip stands still for its answer.
let ruleAt = new Map(), rulePasm = new Map(), asking = null, askSeq = 0, askShown = 0;
const ALL = new Uint8Array(65536).fill(0xFF);       // (v228-pre2: the watch tables hold a mask of cogs - bit n = cog n is stopped there)
const INTERP = 0x3C01, LOOP = 8, PBASE = 0x1EB, VBASE = 0x1EC, DBASE = 0x1ED, PCURR = 0x1EE, DCURR = 0x1EF;      // (the ROM's interpreter: $F004, its fetch loop, its pointers)
const isSpin = g => (g.ptr & 0x3FFF) === INTERP;
const sameFile = (a, b) => { a = String(a).toLowerCase().replace(/\\/g, '/').split('/').pop().replace(/\.spin$/, ''); b = String(b).toLowerCase().replace(/\\/g, '/').split('/').pop().replace(/\.spin$/, ''); return a === b; };
// ── profiling (v248; as the Virtual P2's): clocks per source line, sent with each state report. A Spin cog's clocks
// go to the statement of the bytecode the interpreter is in (its many instructions for it), and the line is HIT when
// the interpreter fetches the statement's first bytecode; a PASM cog's go to the DAT line the instruction was loaded
// from (hub address = where the cog was loaded from + its place), hit at each run of it. The key: file * 1e6 + line.
let prof = null, profT0 = 0, profSpin = null, profDat = null, profEnt = null;      // (profEnt, v260-pre5: the times a method was entered - the P2 worker's note)
function profKeyOf(k, g) {
  if (!g.run || !map) return -1;
  const from = g.ptr & 0x3FFF, pc = (g.p - 1) & 0x1FF;
  if (from === INTERP) {
    let ent = false;
    if (pc === LOOP) { g.profOp = g.opAt; if (stmtAt[g.opAt]) S.p1.profHit = 1;
      const db = g.ram[DBASE] & 0xFFFF; ent = !!stmtAt[g.opAt] && (g.opPrev === 0 || db > g.profD); g.profD = db; }      // (a higher frame base than at the fetch before: a method just called; the cog's first fetch: the method it was started on)
    const a = g.profOp; if (a < 0) return -1;
    let key = profSpin[a];
    if (key === -3) {
      key = -1;
      const o = map.objects.find(o => a >= o.base && a < o.base + o.size);
      if (o) { let lo = 0, hi = map.spin.length - 1, at = -1;
        while (lo <= hi) { const mid = (lo + hi) >> 1; if (map.spin[mid][0] <= a) { at = mid; lo = mid + 1; } else hi = mid - 1; }
        if (at >= 0 && map.spin[at][0] >= o.base) key = map.spin[at][1] * 1e6 + map.spin[at][2]; }
      profSpin[a] = key;
    }
    if (ent && key >= 0 && profEnt) profEnt.set(key, (profEnt.get(key) || 0) + 1);
    return key;
  }
  const key = profDat.get(((from + pc) & 0x3FFF) << 2);
  if (key === undefined) return -1;
  S.p1.profHit = 1; return key;
}
// (the chip in hand counts into the worker's one table: a copy does not - clone)
function profApply() {
  if (!S) return;
  const p1 = S.p1; p1.prof = prof; p1.profKey = prof ? profKeyOf : null;
  for (const g of p1.cogs) { g.profK = -9; g.profT = p1.clk; }
}
function setProfiling(on) {
  prof = on ? new Map() : null; profEnt = on ? new Map() : null; profT0 = S ? S.p1.clk : 0;
  if (on) { profSpin = new Int32Array(65536).fill(-3); profDat = new Map();
    if (map) for (const [a, org, fi, line] of map.dat || []) if (!(a & 3)) profDat.set(a, fi * 1e6 + line); }      // (several lines at one address - a label alone, an ORG: the last is the instruction's)
  profApply();
}
function profileReport() {
  if (!S || !prof || !map) return null;
  S.p1.profFlush();
  const lines = [];
  for (const [k, e] of prof) if (k >= 0 && e[0] > 0) lines.push([map.files[Math.floor(k / 1e6)], k % 1e6, e[0], e[1], e[2], e[3] || 0]);
  const other = prof.get(-1);
  const entries = []; if (profEnt) for (const [k, n] of profEnt) entries.push([map.files[Math.floor(k / 1e6)], k % 1e6, n]);
  return { span: S.p1.clk - profT0, freq: S.freq, lines, entries, other: other ? other[0] : 0, debug: 0 };
}
// (the AI's: as the P2 worker's rows)
function profileSummary() {
  const r = profileReport(); if (!r) return undefined;
  let total = r.other; for (const l of r.lines) total += l[2];
  const row = ([file, line, clk, n, wait, hits]) => ({ file, line, clocks: clk, seconds: +(clk / S.freq).toPrecision(4), hits, instructions: n, pct: +(100 * clk / (total || 1)).toFixed(2), waitingClocks: wait });
  const byClk = r.lines.slice().sort((a, b) => b[2] - a[2]), SHOWN = 40, rest = byClk.slice(SHOWN).reduce((s, l) => s + l[2], 0);
  return { clocksCounted: total, note: `clocks per source line (all cogs), including waiting (the hub's slot, WAITCNT / WAITPEQ / WAITVID); seconds = the clocks at the clock frequency now; hits = the times the line was come to (a Spin line each time the interpreter takes its first bytecode, an assembly line each run); instructions = the cog's own (for a Spin line: the interpreter's). ${r.lines.length} lines have clocks: "lines" is the ${Math.min(SHOWN, r.lines.length)} with the most${byClk.length > SHOWN ? `, and the other ${byClk.length - SHOWN} add up to ${rest.toLocaleString('en-US')} clocks (restClocks)` : ''}; "busiest" is the 20 with the most clocks NOT spent waiting`,
    entered: (r.entries || []).slice().sort((a, b) => b[2] - a[2]).slice(0, 40).map(e => ({ file: e[0], line: e[1], times: e[2] })),      // (v260-pre5) Spin methods by the times they were entered - the line is the statement a call arrives at: its method's first
    unmapped: r.other, linesWithClocks: r.lines.length, restClocks: rest, lines: byClk.slice(0, SHOWN).map(row),
    busiest: r.lines.slice().sort((a, b) => (b[2] - (b[4] || 0)) - (a[2] - (a[4] || 0))).slice(0, 20).map(l => ({ file: l[0], line: l[1], busyClocks: l[2] - (l[4] || 0), instructions: l[3] })) };
}
function setMap(m) {
  map = m && m.spin ? m : null; stmtAt = new Uint8Array(65536); solver = null; solving = null;
  if (map) { for (const [a] of map.spin) if (a < 65536) stmtAt[a] = 0xFF; }
}
function setBreakpoints(list) {
  bps = list || []; bpAt = new Uint8Array(65536); bpPasm = new Uint8Array(16384); anyBp = false;
  const oldA = ruleAt, oldP = rulePasm; ruleAt = new Map(); rulePasm = new Map();
  if (!map) return;
  for (const [file, line, cogs, every, when] of bps) { const km = (cogs & 0xFF) || 0xFF;      // (v228-pre2) the cogs it stops; none given = every cog
    const rule = every > 1 || when ? { every: Math.max(1, every | 0), when: when ? String(when) : '', n: 0 } : null, kept = o => { if (o && o.every === rule.every && o.when === rule.when) rule.n = Math.max(rule.n, o.n); };
    const fi = map.files.findIndex(f => sameFile(f, file)); if (fi < 0) continue;
    // the line's statement(s); a line with none: the next line of that file that has one (at most 20 on)
    let spin = map.spin.filter(e => e[1] === fi && e[2] === line), dat = map.dat.filter(e => e[2] === fi && e[3] === line && !(e[0] & 3));
    for (let l = line + 1; !spin.length && !dat.length && l <= line + 20; l++) { spin = map.spin.filter(e => e[1] === fi && e[2] === l); dat = map.dat.filter(e => e[2] === fi && e[3] === l && !(e[0] & 3)); }
    for (const e of spin) { bpAt[e[0]] |= km; anyBp = true; if (rule) { kept(oldA.get(e[0])); ruleAt.set(e[0], rule); } }
    if (!spin.length) for (const e of dat) { bpPasm[e[0] >> 2] |= km; anyBp = true; if (rule) { kept(oldP.get(e[0] >> 2)); rulePasm.set(e[0] >> 2, rule); } }
  }
}
// (v228-pre4) cogs have come to breakpoints (mask: p1.hit). -> true: the run has stopped, or waits for the page's word on a
// condition; false: none of them stops - on it goes. The lowest cog first, as ever.
function ruleOf(c) { const g = S.p1.cogs[c]; if (!ruleAt.size && !rulePasm.size) return null; return isSpin(g) ? ruleAt.get(g.opAt) || null : rulePasm.get(((g.ptr & 0x3FFF) + ((g.p - 1) & 0x1FF)) & 0x3FFF) || null; }
// (v262, lane 3; HIS WORD OF 26 DEC 00:59, rule 18 - as src/p2sim-worker.js) Step STAYS WITH THE COG IT WAS PRESSED FOR. Here it did already: while one cog steps the
// other cogs' breakpoints were not watched at all. They are now (setWatch), only to be NOTED: a cog that comes to a breakpoint during another cog's step runs on, and
// the page lights its chip (stepOthers -> the report's others). A breakpoint with a rule counts its pass, and lights the chip on the pass that would have stopped;
// one with a condition is not asked (the page answers those, and a step does not wait for it).
let stepOthers = 0;
const othersNow = c => { const m = stepOthers & ~(1 << c); stepOthers = 0; return m; };
const stepSeen = mask => { for (let c = 0; c < 8; c++) if (mask >> c & 1) { const r = ruleOf(c); if (!r) stepOthers |= 1 << c; else if (!r.when) { r.n++; if (!(r.every > 1 && r.n % r.every)) stepOthers |= 1 << c; } } };
const stepW = new Uint8Array(65536);
// ── THE WRITE-WATCH (v263; the Virtual P2's - src/p2sim-worker.js - for the P1: main memory and a cog's registers; the P1 has no LUT) ── the page's list:
// [{ id, space: 'hub' | 'reg', addr, len, unit, cog (reg: whose RAM), cogs (hub: the cogs whose writes count), value, mask, every, stop }]. The chip tells a
// cog's write to main memory BEFORE it is made (p1.onHub: cog, address, data, size) and a marked register's AFTER (p1.onRam). A write that counts is kept
// in wwSeen with the cog and its place in the source; one that stops ends the run AT THE CLOCK OF THE WRITE (the cog is inside its instruction: a P1
// stops between clocks, as at a Pause) - p1.hit's bit 8, which is no cog's, hands the run back and wwPend says why. Rule 18: during another cog's step it
// is listed and does not stop. Each cog's last writes to main memory are kept in 32 places by address (wwHw), as the P2's: "Hub recently written".
let wwList = [], wwSeen = [], wwMarks = [], wwSeq = 0, wwHub = null, wwReg = null, wwPend = null, wwHw = null;
const wwNewHw = () => Array.from({ length: 8 }, () => ({ A: new Uint32Array(32), W: new Uint32Array(32), N: new Uint32Array(32), S: new Float64Array(32) }));
function setWrites(list) {
  wwList = (list || []).filter(w => w.space !== 'lut').map(w => ({ ...w, n: 0 })); wwHub = null; wwReg = null; if (!wwHw) wwHw = wwNewHw();
  const p1 = S && S.p1; if (!p1) return;
  for (const g of p1.cogs) g.ww = null;
  for (const w of wwList) {
    if (w.space === 'hub') { if (!wwHub) wwHub = new Map(); for (let q = w.addr >>> 2; q <= (w.addr + w.len - 1) >>> 2; q++) { const l = wwHub.get(q); if (l) l.push(w); else wwHub.set(q, [w]); } }
    else { const g = p1.cogs[w.cog]; if (!g) continue; if (!g.ww) g.ww = new Uint8Array(512); if (!wwReg) wwReg = new Map(); for (let i = 0; i < w.len; i++) { const a = (w.addr + i) & 0x1FF, k = w.cog << 9 | a; g.ww[a] = 1; const l = wwReg.get(k); if (l) l.push(w); else wwReg.set(k, [w]); } }
  }
  p1.onHub = wwOnHub; p1.onRam = wwReg ? wwOnRam : null;
}
function wwWhere(k) {
  const p1 = S.p1, g = p1.cogs[k]; if (!map) return null;
  if (isSpin(g)) { const l = spinLine(g.opAt); return l ? { file: l.file, line: l.line } : null; }
  const d = datOf((g.ptr & 0x3FFF) << 2), pc = (g.p - 1) & 0x1FF; return d && d.lines[pc] !== undefined ? { file: d.file, line: d.lines[pc] } : null;
}
function wwCome(w, k, addr, was, now) {
  if (w.space === 'hub' && !(w.cogs >> k & 1)) return;
  if (w.value !== null && w.value !== undefined) { const m = w.mask === null || w.mask === undefined ? 0xFFFFFFFF : w.mask; if (((now ^ w.value) & m) !== 0) return; }
  w.n++; if (w.every > 1 && w.n % w.every) return;
  const stops = !!w.stop && !rp && (running || !!stepGoal) && !(stepGoal && stepGoal.cog !== k) && !wwPend;
  const e = { id: w.id, space: w.space, own: w.space === 'hub' ? null : w.cog, cog: k, addr, was: was >>> 0, now: now >>> 0, loc: wwWhere(k), stop: stops, n: w.n, seq: ++wwSeq, clock: S.p1.clk };
  wwSeen.unshift(e); if (wwSeen.length > 12) wwSeen.pop();
  if (stops) { wwPend = e; S.p1.hit |= 0x100; }
}
function wwOnHub(k, ac, dc, sc) {
  const R = S.p1.ram, base = ((ac >>> 2) & 0x1FFF) << 2, a = sc & 2 ? base : sc & 1 ? base + (ac & 2) : base + (ac & 3), n = sc & 2 ? 4 : sc & 1 ? 2 : 1;
  const rd = (x, u, wr) => { let v = 0; for (let j = u - 1; j >= 0; j--) { const q = x + j; v = (v << 8 | (wr && q >= a && q < a + n ? dc >>> 8 * (q - a) & 0xFF : R[q & 0x7FFF])) >>> 0; } return v; };
  const h = wwHw[k], i = (base >>> 2) & 31; h.A[i] = base; h.W[i] = rd(base, 4, false); h.N[i] = rd(base, 4, true); h.S[i] = ++wwSeq;
  if (!wwHub) return;
  const l = wwHub.get(base >>> 2); if (!l) return;
  for (const w of l) if (w.addr < a + n && w.addr + w.len > a) { const el = w.addr + Math.floor((Math.max(a, w.addr) - w.addr) / w.unit) * w.unit; wwCome(w, k, el, rd(el, w.unit, false), rd(el, w.unit, true)); }
}
function wwOnRam(k, a, was, now) { const l = wwReg && wwReg.get(k << 9 | a); if (l) for (const w of l) wwCome(w, k, a, was, now); }
function wwMark() { wwMarks.push(wwSeq); if (wwMarks.length > 200) wwMarks.shift(); }
function wwAgo(seq) { let n = 0; for (let i = wwMarks.length - 1; i >= 0 && wwMarks[i] >= seq; i--) n++; return Math.max(0, n - 1); }
function wwState(k) { const h = wwHw && wwHw[k]; return { seen: wwSeen.map(e => ({ ...e, ago: wwAgo(e.seq) })), hub: h ? Array.from(h.S, (q, i) => q ? { addr: h.A[i], was: h.W[i], now: h.N[i], seq: q, ago: wwAgo(q) } : null).filter(Boolean).sort((x, y) => y.seq - x.seq) : [] }; }
// a watched write that stops: the run is handed back at its clock (wwPend) - the report says who wrote
function wwStopNow() { const e = wwPend; wwPend = null; S.p1.hit = 0; stepGoal = null; running = false; setWatch(); simGoal = seconds(S.p1.clk); report({ debug: { ...dbgState(alive(e.cog), 'write'), others: othersNow(alive(e.cog)), write: { ...e, ago: 0 } } }); }
function bpStop(c, rule, err) { running = false; simGoal = seconds(S.p1.clk); report({ debug: { ...dbgState(c, 'breakpoint'), others: othersNow(c), ...(rule ? { bp: { pass: rule.n, every: rule.every, when: rule.when, err } } : {}) } }); return true; }
function bpCome(mask) {
  for (let c = 0; c < 8; c++) {
    if (!(mask >> c & 1)) continue;
    const rule = ruleOf(c);
    if (!rule) return bpStop(c, null);
    if (rule.when) { askCond(c, rule, mask & ~((2 << c) - 1)); return true; }
    rule.n++; if (!(rule.every > 1 && rule.n % rule.every)) return bpStop(c, rule);
  }
  return false;
}
// the page is sent what a hover would get and says whether cog c's condition holds (see src/p2sim-worker.js: askCond)
function askCond(c, rule, rest) {
  const d = dbgState(c, 'breakpoint'), loc = d && d.cog && d.cog.loc, snap = peekSnap(); snap.running = false;
  asking = { id: ++askSeq, cog: c, rule, rest };
  if (performance.now() - askShown > 120) { askShown = performance.now(); report(); }      // (passes that do not stop, one after another: the page still sees the run go on)
  postMessage({ type: 'bpAsk', id: asking.id, cog: c, when: rule.when, file: loc ? loc.file : null, line: loc ? loc.line : 0, snap }, [snap.hub.buffer]);
}
function bpAnswer(m) {
  if (!asking || asking.id !== m.id) return;
  const a = asking; asking = null;
  if (!S || !running) return;
  if (m.err) { bpStop(a.cog, a.rule, String(m.err)); return; }
  if (m.ok) { a.rule.n++; if (!(a.rule.every > 1 && a.rule.n % a.rule.every)) { bpStop(a.cog, a.rule); return; } }
  if (a.rest && bpCome(a.rest)) return;               // (another cog came to a breakpoint at the same clock)
  tick();
}
function peekSnap() {
  const p1 = S.p1;
  const spr = g => ({ PAR: (g.ptr >>> 14 & 0x3FFF) << 2, CNT: p1.cnt, INA: p1.pinIn, OUTA: g.outa, DIRA: g.dira, CTRA: g.a.ctr, CTRB: g.b.ctr, FRQA: g.a.frq, FRQB: g.b.frq, PHSA: g.a.phs, PHSB: g.b.phs, VCFG: g.vid, VSCL: g.scl });
  return { chip: 'p1', running, clock: p1.clk, hub: p1.ram.slice(), cogs: p1.cogs.map((g, k) => {
    const on = !!(p1.cogEna >> k & 1) && !!g.run; if (!on) return { on: false };
    if (isSpin(g)) return { on, spin: true, spr: spr(g), pbase: g.ram[PBASE] & 0xFFFF, vbase: g.ram[VBASE] & 0xFFFF, dbase: g.ram[DBASE] & 0xFFFF, pcurr: g.ram[PCURR] & 0xFFFF, opAt: g.opAt };
    const d = datOf((g.ptr & 0x3FFF) << 2);
    return { on, spin: false, spr: spr(g), from: (g.ptr & 0x3FFF) << 2, regs: Array.from(g.ram), names: d ? d.names : null, labels: d ? d.labels : null, file: d ? d.file : null,
      /* (v227) for the Values mode: the flags, and the lines this cog's program was assembled from */ c: g.c & 1, z: g.z & 1, pc: g.p & 0x1FF, lines: d ? d.lines : null };
  }) };
}
// what the chip watches for: a step's places, or the breakpoints, or nothing
function setWatch() {
  const p1 = S.p1; p1.hit = 0;
  if (stepGoal && stepGoal.spin) {      // (v248-pre15: every bytecode, for all three kinds - stepSpin looks for a return as well as for a statement's start)
    if (!anyBp) { p1.watch = ALL; p1.watchPasm = null; p1.watchCogs = 1 << stepGoal.cog; }
    else { const b = 1 << stepGoal.cog; for (let i = 0; i < 65536; i++) stepW[i] = bpAt[i] | b; p1.watch = stepW; p1.watchPasm = bpPasm; p1.watchCogs = 0xFF; }      // (v262, rule 18: and the other cogs' breakpoints, to be noted)
  }
  else if (stepGoal && anyBp) { p1.watch = bpAt; p1.watchPasm = bpPasm; p1.watchCogs = 0xFF & ~(1 << stepGoal.cog); }      // (v262, rule 18: a PASM cog's step - the other cogs' breakpoints, to be noted)
  else if (anyBp && !stepGoal) { p1.watch = bpAt; p1.watchPasm = bpPasm; p1.watchCogs = 0xFF; }
  else { p1.watch = null; p1.watchPasm = null; p1.watchCogs = 0xFF; }
}
// the source line of a hub address: Spin - the statement it is in (the last start at or before it, in its object)
function spinLine(a, idx) {
  if (!map) return null;
  const o = map.objects.find(o => a >= o.base && a < o.base + o.size); if (!o) return null;
  let lo = 0, hi = map.spin.length - 1, at = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (map.spin[mid][0] <= a) { at = mid; lo = mid + 1; } else hi = mid - 1; }
  if (at < 0 || map.spin[at][0] < o.base) return null;
  // several statements at one address (a plain REPEAT makes no code: it shares its first statement's): the idx-th
  let first = at; while (first > 0 && map.spin[first - 1][0] === map.spin[at][0]) first--;
  const n = at - first + 1, exact = map.spin[at][0] === a, k = exact && idx !== undefined ? first + Math.max(0, Math.min(n - 1, idx)) : at;
  return { file: map.files[map.spin[k][1]], line: map.spin[k][2], at: exact, n, idx: k - first };
}
// a Spin cog at a statement's start that shares its address with others: which one it is at. Come from above (not
// by a jump back up), it is at the first - the REPEAT line - and Step walks the lines without running anything
// (virt: set by those steps, good for that clock only); come round the loop, it is at the last.
let virt = null;
const BRANCH = new Set([0x04, 0x08, 0x09, 0x0A, 0x0B]);
function stmtIdx(cog) {
  const p1 = S.p1, g = p1.cogs[cog];
  if (virt && virt.clk === p1.clk && virt.cog === cog) return virt.idx;
  const pcurr = g.ram[PCURR] & 0xFFFF;
  return g.opPrev > pcurr && BRANCH.has(p1.ram[g.opPrev & 0x7FFF]) ? 99 : 0;
}
const atStmt = g => g.run && g.m === 1 && !g.cancel && ((g.p - 1) & 0x1FF) === LOOP && isSpin(g) && !!stmtAt[g.ram[PCURR] & 0xFFFF];
// a PASM cog loaded from hub address h: per cog address its DAT line and label (the map's lines from h on, while the
// cog address goes up)
function datOf(h) {
  if (!map) return null;
  let i = map.dat.findIndex(e => e[0] === h && e[1] === 0); if (i < 0) return null;
  // (an ORG line itself is listed with the cog address before it: start at the first line at h that is at 0)
  // (v268-pre14; Chip, 31 Dec 2026, of "k byte 1,2 / l word 3": "The variable 'l' was not shown in the debugger list.") labels: EVERY label of the
  // program, [the cog's byte address as the map has it, the name, its line] - names[] keeps one name a register, and only of a line that begins on
  // a long, so a WORD or BYTE label in the middle of a long (l, two bytes into k's) was in no list. The panel rounds the address by the line's size.
  const lines = {}, names = {}, labels = []; let last = -1, file = null;
  for (; i < map.dat.length; i++) {
    const [a, org, fi, line, label] = map.dat[i];
    if (org < last || a < h || (org >> 2) > 0x1F0) break;
    if (!(org & 3)) { const r = org >> 2; lines[r] = line; if (label && names[r] === undefined) names[r] = label; }
    if (label) labels.push([org, label, line]);
    last = org; file = map.files[fi];
  }
  return { file, lines, names, labels };
}

// ── stepping (PASM: an instruction of the selected cog) ──
// A cog's instruction begins when it goes from writing its result (m = 8) to reading S (m = 1); one the jump before
// it cancelled (a DJNZ / TJxx not taken: its fetched target) runs as a no-op and is not a place to stop.
const atStart = (g, m0) => g.run && g.m === 1 && m0 === 8 && !g.cancel;
let stepGoal = null;
function beginStep(cog, kind, opts) {
  if (!solver && map && map.exprs && map.exprs.length && typeof Solver !== 'undefined') solver = new Solver(map.exprs, 0, a => (runImg && runImg.length > a ? runImg[a] : S.p1.ram[a & 0x7FFF]), stmtOf);
  const g = S.p1.cogs[cog], op = g.ix >>> 26, wr = g.ix >>> 23 & 1, im = g.ix >>> 22 & 1;
  // Over a CALL (JMPRET with R and #): run until it returns - calls and returns counted (a P1 RET is JMP #x)
  stepOthers = 0;
  stepGoal = { cog, kind, depth: 0, call: kind === 'over' && g.run && op === 0x17 && wr && im, from: S.p1.clk };
  // a Spin cog (the ROM's interpreter) steps by Spin statement, unless asked into the interpreter's PASM
  if (kind === 'solve' && !(map && solver && isSpin(g))) kind = stepGoal.kind = 'into';      // (a PASM cog has no expressions: a Step)
  const into = !!(opts && opts.into);      // (v259-pre10: Step & Solve)
  if (kind === 'solve') opts = null;
  if (map && (isSpin(g) || (S.p1._launch && cog === 0)) && !(opts && opts.interp)) { stepGoal.spin = true; stepGoal.dbase = g.ram[DBASE] & 0xFFFF;
    if (solver && isSpin(g)) { const a = atStmt(g) || ((g.p - 1) & 0x1FF) === LOOP ? g.ram[PCURR] & 0xFFFF : g.opAt, t = stmtOf(a); solver.enter(cog, stepGoal.dbase, a); stepGoal.goal = { db: stepGoal.dbase, key: t ? t.key : -1, over: false, into }; stepGoal.at0 = a; } }      // (a launch not begun: cog 0 will be the interpreter)
  solving = { cog, solved: false };
  setWatch();
}
// a Spin step: run (fast, the chip watching) until the cog is at its fetch loop with PCURR at a statement's start -
// Step: the next one; Over: the next one not deeper in calls (DBASE no higher); Out: the first bytecode after this
// method returns (DBASE lower). A breakpoint on the way ends it.
function stepSpin(budgetMs) {
  const p1 = S.p1, g = p1.cogs[stepGoal.cog], t0 = performance.now(), bit = 1 << stepGoal.cog;
  for (;;) {
    advance(Math.max(1, Math.min(200000, Math.ceil(S.freq * 0.002))));
    if (wwPend) return true;
    if (p1.hit & ~bit) { stepSeen(p1.hit & ~bit); p1.hit &= bit; }      // (v262, rule 18: other cogs at their breakpoints - noted, and on they go)
    if (p1.hit) {
      p1.hit = 0;
      const pcurr = g.ram[PCURR] & 0xFFFF, dbase = g.ram[DBASE] & 0xFFFF, k = stepGoal.kind, at = stmtAt[g.opAt] & bit;
      if (solver) solver.fetch(stepGoal.cog, dbase, g.opAt, topOf(g));
      // (v248-pre15; Chip, 12 Dec 2026, of the two virtual chips: "I think they should act the same.") BACK FROM A METHOD, AS
      // THE VIRTUAL P2 (src/p2sim-worker.js watch): Step stops back in the caller's line if another method is still to
      // be called from that line (callAhead), and after the line's last call goes on to the next line; Over never
      // stops in the middle of a line and, from where it came back to, goes over the calls that follow.
      const back = stepGoal.seen !== undefined && dbase < stepGoal.seen; stepGoal.seen = dbase;
      if ((bpAt[pcurr] >> stepGoal.cog & 1) && p1.clk > stepGoal.from + 1) return true;
      if (k === 'solve') { if (p1.clk > stepGoal.from + 1 && solver.stop(stepGoal.goal, dbase, g.opAt)) { solving = { cog: stepGoal.cog, solved: true }; virt = { clk: p1.clk, cog: stepGoal.cog, idx: 99 }; return true; } }
      else if (k === 'out') { if (dbase < stepGoal.dbase) return true; }
      else if (at) { if (k === 'into' || dbase <= stepGoal.dbase) return true; }
      else if (back) { if (k === 'over') { if (dbase < stepGoal.dbase) stepGoal.dbase = dbase; } else if (callAhead(stepGoal.cog, dbase)) return true; }
    }
    if ((!(p1.cogEna >> stepGoal.cog & 1) || !isSpin(g)) && p1.clk > stepGoal.from + 64) return true;          // (the cog stopped, or became a PASM cog)
    if (performance.now() - t0 > budgetMs) return false;
  }
}
// Is another method still to be called from the line this cog has come back into? A copy of the chip is run on until
// the cog is at a statement's start: in a deeper frame, a method called from this line; if it has left this method
// first, or the statement is no deeper, no. The copy is dropped. (As the Virtual P2's callAhead.)
function callAhead(cog, d0) {
  let q; try { q = S.p1.clone(); } catch (e) { return false; }
  q.onHub = null; q.onRam = null;      // (v263: a look ahead on a copy - its writes are no one's)
  const g = q.cogs[cog], bit = 1 << cog, end = q.clk + 4_000_000;
  q.watch = ALL; q.watchPasm = null; q.watchCogs = bit; q.hit = 0;
  for (let n = 0; n < 20000 && q.clk < end; ) {
    q.run(Math.min(200000, end - q.clk));
    if (!q.hit) { if (!(q.cogEna >> cog & 1)) return false; continue; }
    q.hit = 0; n++;
    const db = g.ram[DBASE] & 0xFFFF;
    if (db < d0) return false;
    if (stmtAt[g.opAt] & bit) return db > d0;
  }
  return false;
}
function stepRun(budgetMs) {
  if (stepGoal.spin) return stepSpin(budgetMs);
  const p1 = S.p1, g = p1.cogs[stepGoal.cog], t0 = performance.now();
  let n = 0;
  for (;;) {
    const m0 = g.m, ix = g.ix, cond = ((ix >>> 18 & 15) >> ((g.c << 1) | g.z) & 1) && !g.cancel;
    p1.step(); n++;
    if (wwPend) return true;
    if (p1.hit) { stepSeen(p1.hit & ~(1 << stepGoal.cog)); p1.hit = 0; }      // (v262, rule 18)
    if (S.circ && S.circ.dyn && (p1.clk - S.circ.t0) % S.circ.dtClk === 0) circSolve(p1.clk);
    // an instruction ended: a CALL / RET counted for Over / Out
    if (m0 === 8 && g.run && cond && (ix >>> 26) === 0x17) {
      if ((ix >>> 23 & 1) && (ix >>> 22 & 1)) stepGoal.depth++;                 // CALL #x
      else if (!(ix >>> 23 & 1)) stepGoal.depth--;                             // JMP (a RET, or a jump)
    }
    if (atStart(g, m0)) {      // (v259-pre6: it was also: not on the first clock - a pause on an instruction's last clock then made the first Step pass over one. m0 = 8 is always an instruction ended since the press)
      const k = stepGoal.kind;
      if (k === 'into' || (k === 'over' && (!stepGoal.call || stepGoal.depth <= 0)) || (k === 'out' && stepGoal.depth < 0)) return true;
    }
    if (!(p1.cogEna >> stepGoal.cog & 1) && n > 8) return true;               // (the cog stopped)
    if ((n & 1023) === 0) {
      snapDue();
      if (performance.now() - t0 > budgetMs) return false;
    }
  }
}

// replay a copied run to clock `to`, the inputs met again at their clocks
function replay(run, to) {
  S = run; S.quiet = true; S.p1.onPins = onPins; S.p1.watch = null; S.p1.watchPasm = null; S.p1.hit = 0;
  let i = inputs.findIndex(([c]) => c >= S.p1.clk); if (i < 0) i = inputs.length;
  while (S.p1.clk < to) {
    while (i < inputs.length && inputs[i][0] <= S.p1.clk) apply(inputs[i++][1]);
    runTo(Math.min(to, i < inputs.length ? Math.max(inputs[i][0], S.p1.clk + 1) : to));
  }
  S.quiet = false;
}
// ── the reports ──
// the cog to show at a pause: the one asked for, or if it has stopped the lowest one running
function alive(cog) { const e = S.p1.cogEna; if (e >> cog & 1 || !e) return cog; for (let i = 0; i < 8; i++) if (e >> i & 1) return i; return cog; }
let dbgSeq = 0;
// an object's own objects, from the table at the head of its code (src/solve.js ObjWho, ObjWays)
const p1Kids = p1 => pb => { const w = a => p1.ram[a & 0x7FFF] | p1.ram[(a + 1) & 0x7FFF] << 8, nm = p1.ram[pb + 2], K = []; for (let k = 0; k < p1.ram[pb + 3]; k++) K.push([w(pb + 4 * (nm + k)), w(pb + 4 * (nm + k) + 2)]); return K; };
// the calls a Spin cog is in, innermost first. q: { pbase, vbase, dbase, opAt }, l: the line it stands at
function p1Calls(p1, q, l) {
  const w = a => p1.ram[a & 0x7FFF] | p1.ram[(a + 1) & 0x7FFF] << 8;
  // (each with the line its method is declared on: whose NAME it is - the page shows that name fly, and never guesses one)
  const decl = (pbase, a) => { const ob = map && map.objects.find(x => x.base === pbase), sy = ob && map.syms && map.syms[ob.file], m = sy && sy.methods.reduce((best, x) => ob.base + x.at <= a && (!best || x.at > best.at) ? x : best, null); return m ? m.line : 0; };
  const calls = [{ pb: q.pbase, vb: q.vbase, db: q.dbase, id: q.dbase + ':' + w(q.dbase - 2), file: l ? l.file : null, line: l ? l.line : 0, mline: decl(q.pbase, q.opAt) }];
  for (let db = q.dbase, n = 1; n < 2000 && db >= 16 && db < 0x8000; n++) { const pb = w(db - 8) & 0xFFFC, d2 = w(db - 4), ret = w(db - 2); if (pb >= 0x8000 || ret >= 0x8000 || ret < 1 || d2 >= db || d2 < 8) break;
    const ln = spinLine(ret - 1); calls.push({ pb, vb: w(db - 6), db: d2, id: d2 + ':' + w(d2 - 2), file: ln ? ln.file : null, line: ln ? ln.line : 0, mline: decl(pb, ret - 1), pc: ret }); db = d2; }      // (pc: where this caller goes on - the panel's PCURR when it is looked at)
  return typeof ObjWho === 'undefined' ? calls : ObjWho(calls, p1Kids(p1));      // (a private run, an AI's or a test's, is made without src/solve.js: no objects told there)
}
function dbgState(sel, why) {
  const p1 = S.p1, g = p1.cogs[sel];
  // (v259-pre15) with each cog's line and which object it is in - `way`: the entries down the object tables from the top one (src/solve.js) - for the app map
  const top = { pb: p1.ram[6] | p1.ram[7] << 8, vb: p1.ram[8] | p1.ram[9] << 8 }, ways = map && typeof ObjWays !== 'undefined' ? ObjWays(top, p1Kids(p1)) : null, place = L => ways ? ObjPlace(ways, L) : L;
  const cogs = p1.cogs.map((c, k) => { const live = !!(p1.cogEna >> k & 1), o = { on: live, run: c.run, pc: (c.p - 1) & 0x1FF, wait: c.m === 16, spin: isSpin(c), loc: null, way: null };
    if (!live || !c.run || !map) return o;
    if (o.spin) { const r = c.ram, at = o.pc === LOOP && c.m === 1 ? r[PCURR] & 0xFFFF : c.opAt, l = spinLine(at); if (l) { o.loc = { file: l.file, line: l.line }; o.way = place(p1Calls(p1, { pbase: r[PBASE] & 0xFFFF, vbase: r[VBASE] & 0xFFFF, dbase: r[DBASE] & 0xFFFF, opAt: at }, l))[0].way; } }
    else { const d = datOf((c.ptr & 0x3FFF) << 2); if (d && d.lines[o.pc] !== undefined) o.loc = { file: d.file, line: d.lines[o.pc], pasm: true }; }
    return o; });
  // where it is in the source: a Spin cog by PCURR (the bytecode it is in or about to fetch), a PASM cog by its PC
  const on = !!(p1.cogEna >> sel & 1) && g.run, pc = (g.p - 1) & 0x1FF;
  let loc = null, spin = null, dat = null;
  if (on && isSpin(g)) {
    const pcurr = g.ram[PCURR] & 0xFFFF, l = pc === LOOP && g.m === 1 ? spinLine(pcurr, stmtIdx(sel)) : spinLine(g.opAt);      // (inside a bytecode: the statement of the one it fetched)
    spin = { pcurr, pbase: g.ram[PBASE] & 0xFFFF, vbase: g.ram[VBASE] & 0xFFFF, dbase: g.ram[DBASE] & 0xFFFF, dcurr: g.ram[DCURR] & 0xFFFF, atLoop: pc === LOOP, line: l, solve: solver && solving && solving.cog === sel && pc === LOOP ? solver.view(sel, g.ram[DBASE] & 0xFFFF, pcurr, solving.solved) : null, opAt: pc === LOOP && g.m === 1 ? pcurr : g.opAt,
      code: Array.from(p1.ram.subarray(Math.min(pcurr, 32752), Math.min(pcurr, 32752) + 16)), stack: Array.from(p1.ram.subarray((g.ram[DBASE] & 0x7FFC), Math.min(32768, (g.ram[DBASE] & 0x7FFC) + 256))),      /* (256, v260-pre33: a local array's elements; it was 48) */
      vars: Array.from(p1.ram.subarray(g.ram[VBASE] & 0x7FFF, Math.min(32768, (g.ram[VBASE] & 0x7FFF) + 1024))) };      // (vars, v260-pre11: the object's VAR, for the panel's VAR table)
    if (l) loc = { file: l.file, line: l.line };
    // (v255-pre5) THE CALLS IT IS IN, innermost first - each with the line it stands at (a caller: the line of its call) and what tells one
    // call from another (its frame's place and where it returns to): the page shows a return through several levels level by level
    spin.calls = place(p1Calls(p1, spin, l));
  } else if (on) {
    dat = datOf((g.ptr & 0x3FFF) << 2);
    if (dat && dat.lines[pc] !== undefined) loc = { file: dat.file, line: dat.lines[pc] };
  }
  return {
    chip: 'p1', why, sel, seq: ++dbgSeq, clock: p1.clk, cnt: p1.cnt, ina: p1.pinIn, cogs,
    cog: { id: sel, on: !!(p1.cogEna >> sel & 1), run: g.run, pc: (g.p - 1) & 0x1FF, m: g.m, cancel: g.cancel, ix: g.ix, s: g.s, d: g.d, cnt: p1.cnt,
      c: g.c, z: g.z, regs: Array.from(g.ram), ptr: g.ptr, par: (g.ptr >>> 14 & 0x3FFF) << 2, outa: g.outa, dira: g.dira,
      ctra: g.a.ctr, frqa: g.a.frq, phsa: g.a.phs, ctrb: g.b.ctr, frqb: g.b.frq, phsb: g.b.phs, vcfg: g.vid, vscl: g.scl, loc, spin, names: dat ? dat.names : null, labels: dat ? dat.labels : null, lines: dat ? dat.lines : null, file: dat ? dat.file : null },
  };
}
// ── the P1's windows (v219; src/p1win.js, shown by src/syswin.js as the P2's are): Counters and Video generator (a
// cog's), Hub, Memory - the simulator's state at this clock, one 'sysState' message for each open window ──
let sysWatchL = [], sysSentAt = 0;
const P1_SYS = new Set(['p1ctr', 'p1vid', 'p1hub', 'p1mem', 'p1exec', 'eeprom', 'pinmap', 'addons']);
// ── the strips under the windows (v219): the last `span` clocks, a column a clock. Nothing is recorded while the
// program runs - that would cost every run its speed. A copy of the run is kept now and then, the last three: every
// SNAP_EVERY clocks while a window with a strip is open, else every SNAP_IDLE (0.4 ms each), so that a window opened
// at a stop has its strip at once. A strip is made by running a copy again from the newest one old enough, with the
// same inputs at the same clocks, fast up to the span's start and then clock by clock, noting what each window shows.
// Exact at a stop; while running it is made again as often as its cost allows.
const STRIP_KINDS = new Set(['p1ctr', 'p1vid', 'p1hub', 'p1exec']), SNAP_EVERY = 65536, SNAP_IDLE = 500_000;
let snaps = [], stripAt = 0, stripCost = 0;
const stripOn = () => sysWatchL.some(e => e.span);
function snapNow() { snaps.push({ clk: S.p1.clk, run: copyRun(S) }); if (snaps.length > 3) snaps.shift(); }
const snapGap = () => stripOn() ? SNAP_EVERY : SNAP_IDLE;
function snapDue() { if (!snaps.length || S.p1.clk - snaps[snaps.length - 1].clk >= snapGap()) snapNow(); }
const trigOf = t => { const m = t.ctr >>> 26 & 31, pick = m & 15, dly = t.dly, d0 = dly & 1; return m & 16 ? pick >> dly & 1 : pick === 0 ? 0 : pick <= 7 ? 1 : pick <= 9 ? d0 : pick <= 11 ? (dly === 1 ? 1 : 0) : pick <= 13 ? d0 ^ 1 : (dly === 2 ? 1 : 0); };
const cogState = (p1, k) => { const g = p1.cogs[k]; if (!(p1.cogEna >> k & 1)) return 0; if (!g.run) return 1; if (g.m !== 16) return 2; const op = g.ix >>> 26; return op <= 3 ? 3 : op === 0x3E ? 4 : op === 0x3F ? 6 : 5; };
function stripsFor(list) {
  const out = new Map(), now = S.p1.clk, here = S, span = Math.max(...list.map(e => e.span)), from = Math.max(1, now - span + 1);
  // the newest copy from before the span, else the oldest there is
  let base = null;
  for (const c of snaps) if (c.clk <= from - 1 && (!base || c.clk > base.clk)) base = c;
  if (!base) for (const c of snaps) if (c.clk < now && (!base || c.clk < base.clk)) base = c;
  if (!base) return out;
  const first = Math.max(from, base.clk + 1);     // (a run younger than the span, or no copy from before it: the strip is known from here)
  const R = list.map(e => {
    const since = Math.max(first, now - e.span + 1), n = Math.max(0, now - since + 1), o = { e, n, since, d: null };
    if (e.kind === 'p1ctr') o.d = { phsA: new Uint32Array(n), phsB: new Uint32Array(n), frqA: new Uint32Array(n), frqB: new Uint32Array(n), ctrA: new Uint32Array(n), ctrB: new Uint32Array(n), bits: new Uint8Array(n) };
    else if (e.kind === 'p1exec') o.d = { m: new Uint8Array(n), pc: new Uint16Array(n), ix: new Uint32Array(n), fl: new Uint8Array(n), res: new Uint32Array(n) };      // (v242-pre25: a clock's part of its instruction)
    else if (e.kind === 'p1vid') o.d = { pins: new Uint8Array(n), col: new Uint8Array(n), flags: new Uint8Array(n), set: new Uint16Array(n), vcfg: new Uint32Array(n) };
    else o.d = { turn: new Uint8Array(n), st: new Uint8Array(n * 8), lockS: new Uint8Array(n), lockE: new Uint8Array(n) };
    return o;
  });
  try {
    replay(copyRun(base.run), Math.max(base.clk, from - 1));
    S.quiet = true;
    const p1 = S.p1; let i = inputs.findIndex(([c]) => c >= p1.clk); if (i < 0) i = inputs.length;
    const prevSet = R.map(o => p1.cogs[o.e.cog].set);
    while (p1.clk < now) {
      while (i < inputs.length && inputs[i][0] <= p1.clk) apply(inputs[i++][1]);
      const trig = R.map(o => o.e.kind === 'p1ctr' ? trigOf(p1.cogs[o.e.cog].a) | trigOf(p1.cogs[o.e.cog].b) << 1 : 0);
      // (the Executor's strip: what the cog does IN this clock - its state as the clock begins. m: 1 reads S, 2 reads D,
      // 4 reads the next instruction, 16 waits, 8 writes; fl: 1 cancelled, 2 its condition is true, 4 it writes D,
      // 8 / 16 the C / Z it sets, 32 / 64 that it sets C / Z, 128 a Spin cog; res: the ALU's result, in the write clock)
      const ex = R.map(o => { if (o.e.kind !== 'p1exec') return null; const g = p1.cogs[o.e.cog]; if (!(p1.cogEna >> o.e.cog & 1)) return null;
        const ix = (g.run ? g.ix : ((0x221 << 18) | (g.p << 9))) >>> 0, cond = (ix >>> 18 & 15) >> ((g.c << 1) | g.z) & 1 && !g.cancel ? 1 : 0, x = { m: g.run ? g.m : 32, pc: (g.p - 1) & 0x1FF, ix, fl: (g.cancel ? 1 : 0) | cond << 1 | (g.run && isSpin(g) ? 128 : 0), res: 0 };
        if (g.m === 8 && cond) { const a = p1.aluPeek(o.e.cog); x.res = a.r; x.fl |= (a.wr ? 4 : 0) | (a.c ? 8 : 0) | (a.z ? 16 : 0) | (a.c === null ? 0 : 32) | (a.z === null ? 0 : 64); }
        return x; });
      runTo(p1.clk + 1);
      const t = p1.clk;
      // what the cogs drive after this clock, from their registers as they stand now (the chip's own pinOut is a
      // video clock behind inside a clock)
      let out = 0, dir = 0; { const plls = p1._plls(); for (const c of p1.cogs) if (c.dira) { out |= (c.outa | p1._ctrOut(c.a) | p1._ctrOut(c.b) | p1._vidOut(c, plls)) & c.dira; dir |= c.dira; } }
      for (let r = 0; r < R.length; r++) {
        const o = R[r], k = t - o.since; if (k < 0) continue;
        const g = p1.cogs[o.e.cog], d = o.d, pin = b => (dir >>> b & 1 ? out : p1.pinIn) >>> b & 1;      // (a driven pin: what is on it after this clock)
        if (o.e.kind === 'p1ctr') {
          d.phsA[k] = g.a.phs; d.phsB[k] = g.b.phs; d.frqA[k] = g.a.frq; d.frqB[k] = g.b.frq; d.ctrA[k] = g.a.ctr; d.ctrB[k] = g.b.ctr;
          d.bits[k] = pin(g.a.ctr & 31) | pin(g.a.ctr >>> 9 & 31) << 1 | (trig[r] & 1) << 2 | pin(g.b.ctr & 31) << 3 | pin(g.b.ctr >>> 9 & 31) << 4 | (trig[r] >> 1 & 1) << 5;
        } else if (o.e.kind === 'p1exec') { const x = ex[r]; if (x) { d.m[k] = x.m; d.pc[k] = x.pc; d.ix[k] = x.ix; d.fl[k] = x.fl; d.res[k] = x.res; }
        } else if (o.e.kind === 'p1vid') {
          d.pins[k] = out >>> ((g.vid >>> 9 & 3) * 8) & 0xFF; d.col[k] = g.discrete; d.set[k] = g.set; d.vcfg[k] = g.vid;
          d.flags[k] = (waitOf(g) === 'waitvid' ? 1 : 0) | (g.set > prevSet[r] ? 2 : 0); prevSet[r] = g.set;
        } else {
          let turn = 0; for (let c = 0; c < 8; c++) { if (p1.busSel >> c & 1) turn = c; d.st[k * 8 + c] = cogState(p1, c); }
          d.turn[k] = turn; d.lockS[k] = p1.lockState; d.lockE[k] = p1.lockE;
        }
      }
    }
  } finally { S = here; }
  for (const o of R) out.set(o.e, { kind: o.e.kind, cog: o.e.cog, span: o.e.span, to: now, from: now - o.e.span + 1, since: o.since, n: o.n, freq: S.freq, ...o.d });
  return out;
}
const sysWatchOf = list => (Array.isArray(list) ? list : []).filter(e => e && P1_SYS.has(e.kind)).map(e => ({ kind: e.kind, cog: e.cog >= 0 && e.cog <= 7 ? e.cog | 0 : 0, span: STRIP_KINDS.has(e.kind) && e.span >= 16 && e.span <= 2048 ? e.span | 0 : 0, mem: e.mem && typeof e.mem === 'object' ? { space: e.mem.space === 'hub' ? 'hub' : 'cog', addr: e.mem.addr | 0, sel: e.mem.sel | 0, rows: e.mem.rows >= 4 && e.mem.rows <= 64 ? e.mem.rows | 0 : 16 } : null }));
// what a cog that is waiting waits for (its instruction's opcode)
const waitOf = g => { if (g.m !== 16) return ''; const op = g.ix >>> 26; return op <= 3 ? 'hub' : op === 0x3C ? 'waitpeq' : op === 0x3D ? 'waitpne' : op === 0x3E ? 'waitcnt' : op === 0x3F ? 'waitvid' : 'wait'; };
// the Pin map (v233): each cog's DIRA and OUTA, the pins its counters and video generator want, where it is, and the pins
const ctrMask = t => { const c = t.ctr; if (c >>> 30 & 1) return 0; const m = c >>> 26 & 15, A = 1 << (c & 31), B = 1 << (c >>> 9 & 31);
  return (m === 2 || m === 4 || m === 6 ? A : m === 3 || m === 5 || m === 7 ? A | B : m === 9 || m === 11 || m === 13 || m === 15 ? B : 0) >>> 0; };
function pinmapView(e) {
  const p1 = S.p1;
  const cogs = p1.cogs.map((c, k) => { const live = !!(p1.cogEna >> k & 1), run = live && !!c.run, sp = run && isSpin(c), pc = (c.p - 1) & 0x1FF; let where = null;
    if (sp) { const l = spinLine(c.opAt); if (l) where = { file: l.file, line: l.line }; } else if (run) { const d = datOf((c.ptr & 0x3FFF) << 2); if (d) where = { file: d.file, line: d.lines[pc] }; }
    const vm = (c.vid >>> 29 & 3) ? ((c.vid & 0xFF) << ((c.vid >>> 9 & 3) * 8)) >>> 0 : 0;
    return { id: k, on: live, run, spin: sp, where, dir: [c.dira >>> 0, 0], out: [c.outa >>> 0, 0], ctr: [(ctrMask(c.a) | ctrMask(c.b)) >>> 0, 0], vid: [vm, 0],
      drv: [((c.outa | p1._ctrOut(c.a) | p1._ctrOut(c.b)) & c.dira) >>> 0, 0] }; });
  return { kind: 'pinmap', chip: 'p1', t: p1.clk, n: 32, freq: S.freq, cog: 0, lvl: [p1.pinIn >>> 0, 0], dir: [p1.pinDir >>> 0, 0], out: [p1.pinOut >>> 0, 0], ext: [S.extBits >>> 0, 0], smart: null, cogs };
}
// ── the P1's Executor window (v242-pre20). Chip, 8 Dec 2026: "Why does the P1 not have an executor?" - and to a PASM
// half (the instruction in hand, its condition, C and Z, S and D, which of its four clocks it is in, what it waits for)
// and a Spin half (the interpreter's own state: the bytecode, its pointers, the stack, the calls): "Yes, that would be
// good." A call leaves four words under the new DBASE - the caller's PBASE (two flag bits in it), VBASE, DBASE and the
// address it returns to (as src/p1debug.js frames reads them on a real board).
function execView(e, base, g) {
  const p1 = S.p1, pc = (g.p - 1) & 0x1FF, ix = g.ix >>> 0, sp = base.on && isSpin(g), from = (g.ptr & 0x3FFF) << 2;
  const lo = Math.max(0, Math.min(0x1F0 - 9, pc - 3)), code = []; for (let a = lo; a < lo + 9; a++) code.push(g.ram[a] >>> 0);
  const dat = base.on && !sp ? datOf(from) : null; let turn = -1; for (let k = 0; k < 8; k++) if (p1.busSel >> k & 1) turn = k;
  const o = { ...base, pc, m: g.m, cancel: g.cancel ? 1 : 0, ix, s: g.s >>> 0, d: g.d >>> 0, c: g.c & 1, z: g.z & 1, cond: (ix >>> 18 & 15) >> ((g.c << 1) | g.z) & 1, wait: waitOf(g),
    par: (g.ptr >>> 14 & 0x3FFF) << 2, from, loading: !!(p1.cogEna >> e.cog & 1) && !g.run, codeAt: lo, code, codeLines: dat ? code.map((x, i) => dat.lines[lo + i] || 0) : null, names: dat ? dat.names : null, labels: dat ? dat.labels : null, file: dat ? dat.file : null, line: dat && dat.lines[pc] !== undefined ? dat.lines[pc] : 0,
    ina: p1.pinIn >>> 0, turn, spin: null, alu: base.on && (g.m === 8 || g.m === 16) ? p1.aluPeek(e.cog) : null };      // (alu: v242-pre25 - what the ALU makes of S and D, once both are read)
  if (!sp) return o;
  const w = a => p1.ram[a & 0x7FFF] | p1.ram[(a + 1) & 0x7FFF] << 8, l = a => (w(a) | w(a + 2) << 16) >>> 0;
  const pcurr = g.ram[PCURR] & 0xFFFF, atLoop = pc === LOOP && g.m === 1, at = atLoop ? pcurr : g.opAt, dbase = g.ram[DBASE] & 0xFFFF, dcurr = g.ram[DCURR] & 0xFFFF;
  const meth = (pbase, a) => { const ob = map && map.objects.find(x => x.base === pbase), sy = ob && map.syms && map.syms[ob.file];
    const m = sy && sy.methods.reduce((best, x) => ob.base + x.at <= a && (!best || x.at > best.at) ? x : best, null); return { file: ob ? (typeof ob.file === 'number' ? map.files[ob.file] : ob.file) : null, m }; };
  const frames = [], add = (pbase, vbase, db, a, flags) => { const mm = meth(pbase, a), ln = spinLine(a), names = {}; let n = 1;
    if (mm.m) for (const [nm, off] of mm.m.locals) if (off > 0 && names[off >> 2] === undefined) { names[off >> 2] = String(nm).toLowerCase(); n = Math.max(n, (off >> 2) + 1); }
    const vals = []; for (let i = 0; i < Math.min(n, 12) && db + i * 4 < 0x8000; i++) vals.push([i ? names[i] || '' : 'result', l(db + i * 4)]);
    frames.push({ pbase, vbase, dbase: db, at: a, flags: flags | 0, file: ln ? ln.file : mm.file, line: ln ? ln.line : 0, mline: mm.m ? mm.m.line : 0, mfile: mm.file, vals, more: Math.max(0, n - 12) }); };
  add(g.ram[PBASE] & 0xFFFF, g.ram[VBASE] & 0xFFFF, dbase, at, 0);
  for (let db = dbase, n = 1; n < 24 && db >= 16 && db < 0x8000; n++) {
    const pw = w(db - 8), pb = pw & 0xFFFC, vb = w(db - 6), d2 = w(db - 4), ret = w(db - 2);
    if (pb >= 0x8000 || ret >= 0x8000 || ret < 1 || d2 >= db || d2 < 8) break;
    add(pb, vb, d2, ret - 1, pw & 3); db = d2;
  }
  // the stack above this method's own longs: what it has pushed (to DCURR)
  const own = frames[0].vals.length + frames[0].more, st0 = dbase + own * 4, pushed = [];
  for (let a = st0; a < dcurr && a < 0x8000 && pushed.length < 16; a += 4) pushed.push(l(a));
  o.spin = { pcurr, pbase: g.ram[PBASE] & 0xFFFF, vbase: g.ram[VBASE] & 0xFFFF, dbase, dcurr, atLoop, at, op: p1.ram[at & 0x7FFF], bytes: Array.from(p1.ram.subarray(Math.min(at, 32752), Math.min(at, 32752) + 12)),
    frames, pushed, pushedAt: st0, pushedMore: Math.max(0, ((dcurr - st0) >> 2) - pushed.length), free: Math.max(0, 0x8000 - dcurr) };
  return o;
}
// (v269-pre3; the audit's 21) THE EEPROM WINDOW'S VIEW: the part's state on its bus, its last transfers, and rows of its memory from an address -
// from the running chip's EEPROM, or, with no run, from the board's kept one (the window shows it before a Boot too).
function eeView(mem) {
  const p1 = S && S.p1 ? S.p1 : null, d = p1 ? p1.eeprom : null, M = d ? d.mem : eeprom, n = mem && mem.rows >= 4 && mem.rows <= 64 ? mem.rows | 0 : 8;
  const addr = Math.max(0, Math.min(32768 - n * 16, (mem ? mem.addr | 0 : 0) & ~15)), rows = [];
  for (let a = addr; a < addr + n * 16; a += 16) rows.push({ a, b: Array.from(M.subarray(a, a + 16)) });
  let used = 0; for (let i = 0; i < 32768; i++) if (M[i] !== 0xFF) used++;
  const clk = p1 ? p1.clk : 0, ms = c => (seconds(c) - seconds(0)) * 1e3;
  return { kind: 'eeprom', t: p1 ? clk : undefined, off: !p1, addr, rows, used, mode: d ? d.mode : 0, at: d ? d.addr & 0x7FFF : 0, busyMs: d && clk < d.busyUntil ? ms(d.busyUntil) - ms(clk) : 0, cycleMs: p1 ? ms((d.busyClocks || 0)) : 0,
    xfers: d ? d.xfers : 0, log: d ? d.log.slice().reverse().map(e => ({ ms: seconds(e.clk) * 1e3, kind: e.kind, addr: e.addr, n: e.n, k: e.k })) : [] };
}
function sysView(e) {
  if (e.kind === 'pinmap') return pinmapView(e);
  if (e.kind === 'eeprom') return eeView(e.mem);
  if (e.kind === 'addons') return { kind: 'addons', t: S.p1.clk, cog: 0, chip: 'p1', secs: seconds(S.p1.clk), list: S.p1.addonsNow() };      // (v239-pre14: the add-ons' windows, as the P2's)
  const p1 = S.p1, g = p1.cogs[e.cog], on = !!(p1.cogEna >> e.cog & 1) && !!g.run;
  const base = { kind: e.kind, t: p1.clk, cnt: p1.cnt >>> 0, freq: S.freq, seconds: seconds(p1.clk), cog: e.cog, on, spin: on && isSpin(g) };
  const ctr = t => ({ ctr: t.ctr >>> 0, frq: t.frq >>> 0, phs: t.phs >>> 0, phs32: t.phs32, dly: t.dly, pllOut: t.pllOut(), drive: p1._ctrOut(t) >>> 0, lock: t.lk, err: t.le / 8589934592 });      // (lock, err: the PLL in step, or how far off it is in NCO cycles - v219)
  if (e.kind === 'p1exec') return execView(e, base, g);
  if (e.kind === 'p1ctr') return { ...base, a: ctr(g.a), b: ctr(g.b), ina: p1.pinIn >>> 0, dira: g.dira >>> 0, outa: g.outa >>> 0, silicon: !!p1.silicon, pllMax: 227e6 };
  if (e.kind === 'p1vid') return { ...base, vcfg: g.vid >>> 0, vscl: g.scl >>> 0, cnt: g.cnt, cnts: g.cnts, set: g.set, pixels: g.pixels >>> 0, colors: g.colors >>> 0, discrete: g.discrete, baseband: g.baseband, composite: g.composite,
    phase: g.phase, cap: g.cap, snc: g.snc, a: ctr(g.a), b: ctr(g.b), drive: p1._vidOut(g, p1._plls()) >>> 0, dira: g.dira >>> 0, waitvid: waitOf(g) === 'waitvid', s: g.s >>> 0, d: g.d >>> 0, sysCnt: p1.cnt >>> 0, silicon: !!p1.silicon, pllMax: 227e6 };
  if (e.kind === 'p1hub') {
    let turn = -1; for (let k = 0; k < 8; k++) if (p1.busSel >> k & 1) turn = k;
    return { ...base, cfg: p1.cfg, xin: S.xin, turn, enaBus: p1.enaBus, lockE: p1.lockE, lockState: p1.lockState, pinOut: p1.pinOut >>> 0, pinDir: p1.pinDir >>> 0, pinIn: p1.pinIn >>> 0,
      cogs: p1.cogs.map((c, k) => { const live = !!(p1.cogEna >> k & 1), run = live && !!c.run, sp = run && isSpin(c), pc = (c.p - 1) & 0x1FF; let where = null;
        if (sp) { const l = spinLine(c.opAt); if (l) where = { file: l.file, line: l.line }; } else if (run) { const d = datOf((c.ptr & 0x3FFF) << 2); if (d) where = { file: d.file, line: d.lines[pc] }; }
        return { id: k, on: live, run, loading: live && !c.run, spin: sp, pc, wait: waitOf(c), par: (c.ptr >>> 14 & 0x3FFF) << 2, from: (c.ptr & 0x3FFF) << 2, where, s: c.s >>> 0, d: c.d >>> 0, ctra: (c.a.ctr >>> 26 & 31) ? 1 : 0, ctrb: (c.b.ctr >>> 26 & 31) ? 1 : 0, vid: c.vid >>> 29 & 3 }; }) };
  }
  // memory: 128 longs of the cog's RAM (its registers; $1F0..$1FF as the cog reads them, not the RAM under them) or of
  // hub memory ($0000..$7FFF RAM, $8000..$FFFF the ROM)
  // (v269-pre2) as many rows as the window has (e.mem.rows, sixteen where it says nothing): rows x 8 longs - the hub twice what is shown, as before
  const rows = e.mem && e.mem.rows >= 4 && e.mem.rows <= 64 ? e.mem.rows | 0 : 16, n = rows * 8;
  const hub = e.mem && e.mem.space === 'hub', addr = hub ? Math.max(0, Math.min(0x10000 - n * 4, (e.mem ? e.mem.addr : 0) & ~3)) : Math.max(0, Math.min(0x200 - n, e.mem ? e.mem.addr : 0)), longs = [];
  const spr = [(g.ptr >>> 14 & 0x3FFF) << 2, p1.cnt, p1.pinIn, 0, g.outa, 0, g.dira, 0, g.a.ctr, g.b.ctr, g.a.frq, g.b.frq, g.a.phs, g.b.phs, g.vid, g.scl];
  for (let i = 0; i < n; i++) {
    if (!hub) { const r = addr + i; longs.push((r >= 0x1F0 ? spr[r - 0x1F0] : g.ram[r]) >>> 0); continue; }
    const a = addr + i * 4;
    longs.push(a < 0x8000 ? (p1.ram[a] | p1.ram[a + 1] << 8 | p1.ram[a + 2] << 16 | p1.ram[a + 3] << 24) >>> 0 : p1.rom[(a - 0x8000) >> 2] >>> 0);
  }
  const sp = on && isSpin(g);
  return { ...base, space: hub ? 'hub' : 'cog', addr, rows, longs, pc: (g.p - 1) & 0x1FF,
    ptrs: sp ? { PBASE: g.ram[PBASE] & 0xFFFF, VBASE: g.ram[VBASE] & 0xFFFF, DBASE: g.ram[DBASE] & 0xFFFF, PCURR: g.ram[PCURR] & 0xFFFF, DCURR: g.ram[DCURR] & 0xFFFF } : null,
    names: !hub && on && !sp ? ((datOf((g.ptr & 0x3FFF) << 2) || {}).names || null) : null };
}
function sysSend(force) {
  if (!S || !S.p1 || !sysWatchL.length) return;
  const now = performance.now(); if (!force && now - sysSentAt < 150) return; sysSentAt = now;
  // the strips: at a stop always; while running only as often as making them costs a tenth of the time at most
  const want = sysWatchL.filter(e => e.span); let strips = null;
  if (want.length && (force || !running || now >= stripAt)) {
    const t0 = performance.now();
    try { strips = stripsFor(want); } catch (err) { strips = new Map(); }
    stripCost = performance.now() - t0; stripAt = performance.now() + Math.max(150, stripCost * 10);
  }
  for (const e of sysWatchL) {
    let view = null;
    try { view = sysView(e); } catch (err) { view = { error: String(err && err.message || err) }; }
    postMessage({ type: 'sysState', run: runId, running, view, strip: strips ? strips.get(e) || null : null, stripKeep: !strips && !!e.span, kind: e.kind, cog: e.cog });
  }
}
function report(extra) {
  clockCheck();
  rxFlush();
  uartFlush(S.p1.clk);
  if (!S.quiet && !ai) othFlush(seconds(S.p1.clk));
  const p1 = S.p1;
  const cogs = p1.cogs.map((g, k) => ({ on: !!(p1.cogEna >> k & 1), pc: (g.p - 1) & 0x1FF, wait: g.m === 16, xs: false, cs: false }));
  const s = seconds(p1.clk);
  if (Mon) Mon.auto();                              // (a cog's video generator switched on: its monitor, by itself)
  if (changes.length > 1500) fold(300);
  const busy = foldBusy; foldBusy = null;
  postMessage({
    type: 'state', run: runId, running, seconds: s, freq: S.freq, instructions: p1.instr, chip: 'p1', clkmode: p1.cfg, frameErr: S.frameErr || 0,
    out: [p1.pinOut, 0], dir: [p1.pinDir, 0], inp: [p1.pinIn, 0], ext: [S.extBits, 0], smart: new Array(64).fill(0),
    cogs, changes, serial, monitors: Mon ? Mon.list() : [], dac: null, dacChanges: [], busy, busyW: null, halted, circ: S.circ ? (P1Circuit.glow(S.circ, S.p1.clk, S.freq), P1Circuit.view(S.circ, S.p1.clk, ledWin(), S.freq)) : null,
    realtime: running && simGoal - s < 0.02, ...(prof ? { profile: profileReport() } : {}), ...(srcTr && S.circ ? { srcWave: p1Wave(s - srcTr.span, s, srcTr.cols) } : {}), ...(extra || {}), ...(extra && extra.debug ? { debug: (extra.debug.why !== 'inspect' && extra.debug.why !== 'ai' && wwMark(), { ...extra.debug, ww: wwState(extra.debug.sel) }) } : {}),
  });
  if (sysWatchL.length) sysSend(!running);
  changes = []; serial = [];
}

let slice = 0;
function tick() {
  timer = 0;
  if (!S || !running) return;
  const wall = performance.now(), dt = Math.min(0.25, (wall - lastWall) / 1000); lastWall = wall;
  if (rp) {                                         // (v252: Share run's replay)
    const ins = rp.inputs;
    while (performance.now() - wall < 60 && S.p1.clk < rp.until) {
      while (rp.ei < ins.length && ins[rp.ei][0] <= S.p1.clk) input(ins[rp.ei++][1]);
      clockCheck();
      const next = rp.ei < ins.length ? Math.min(ins[rp.ei][0], rp.until) : rp.until;
      advance(Math.max(1, Math.min(next - S.p1.clk, 400000)));
      S.p1.hit = 0;
    }
    if (S.p1.clk >= rp.until) { rp = null; running = false; simGoal = seconds(S.p1.clk); setWatch(); report({ replayed: true, debug: dbgState(alive(0), 'pause') }); return; }
    report({ replaying: true }); timer = setTimeout(tick, 0); return;
  }
  if (stepGoal) {                                   // a step: clock by clock, as fast as it goes, until it ends
    const done = stepRun(20);
    if (wwPend) { wwStopNow(); return; }            // (v263: the stepping cog wrote a watched place - the step ends there)
    if (done) { const c = stepGoal.cog; stepGoal = null; running = false; setWatch(); simGoal = seconds(S.p1.clk); report({ debug: { ...dbgState(alive(c), 'step'), others: othersNow(alive(c)) } }); return; }
    report();
    timer = setTimeout(tick, 0);
    return;
  }
  simGoal += dt * speed;
  const t0 = performance.now();
  while (seconds(S.p1.clk) < simGoal && performance.now() - t0 < 20) {
    clockCheck();
    const n = Math.max(1, Math.min(Math.ceil((simGoal - seconds(S.p1.clk)) * S.freq), Math.ceil(S.freq * (0.0013 + 0.0007 * (slice = (slice + 0.6180339887) % 1))), 400000));      // (v259-pre6: slices of no even length - at 2 ms each, a run slower than real time was always looked at at the same point of a 500 Hz, 1 kHz ... generator, whose voltage then stood still in the breadboard's view)
    advance(n);
    if (wwPend) { wwStopNow(); return; }            // (v263: a watched write that stops)
    if (S.p1.hit) {                                 // a breakpoint: the lowest cog at one (v228-pre4: that its rule lets stop - bpCome)
      const mask = S.p1.hit; S.p1.hit = 0;
      if (bpCome(mask)) return;                     // (stopped - or the page is asked: the frame's goal stands, and the run takes it up again from the answer)
    }
  }
  const behind = simGoal - seconds(S.p1.clk);
  if (behind > 0.1) simGoal = seconds(S.p1.clk) + 0.1;
  rateNote(seconds(S.p1.clk));
  report();
  if (scope) scTick();
  if (running) timer = setTimeout(tick, Math.max(0, FRAME - (performance.now() - wall)));
}

// ── the assistant's private runs (v194; the P2 worker's 'ai-run' / 'ai-more' / 'ai-query', for the P1): a program run
// as fast as it goes on a worker of the assistant's own, then asked about. The run is this worker's ordinary run (S),
// without copies or reports; its serial output on P30 is gathered as text, its pin changes stay in plog.
let ai = null;
const aiHx = v => '$' + (v >>> 0).toString(16).toUpperCase().padStart(8, '0');
// (v224-pre6) RUN UNTIL, as the P2 worker's: [{ kind: 'pin' | 'serial' | 'line' | 'hub', ... }], the first met ends the
// run. A line is the chip's own breakpoint watch (exact); the others are looked at every 2,000 clocks.
const aiBase = f => String(f || '').toLowerCase().replace(/\\/g, '/').split('/').pop().replace(/\.spin$/, '');
function aiHubVal(a, size) { const M = S.p1.ram, x = a & 0x7FFF; return size === 1 ? M[x] : size === 2 ? M[x] | M[(x + 1) & 0x7FFF] << 8 : (M[x] | M[(x + 1) & 0x7FFF] << 8 | M[(x + 2) & 0x7FFF] << 16 | M[(x + 3) & 0x7FFF] << 24) >>> 0; }
function aiWatchBegin(U) {
  const p1 = S.p1, W = { U, t0: p1.clk, lastT: p1.clk, textLen: ai.text.length, prev: {}, hub: {}, res: null, notes: [] }, bl = [];
  U.forEach((u, i) => {
    if (u.kind === 'pin') W.prev[u.pin] = (p1.pinDir >>> u.pin) & 1 ? (p1.pinOut >>> u.pin) & 1 : 'z';
    else if (u.kind === 'hub') W.hub[i] = aiHubVal(u.addr, u.size);
    else if (u.kind === 'line') {
      if (!map) { W.notes.push('no source map for this program: the line cannot be watched'); return; }
      const f = u.file ? map.files.find(x => aiBase(x) === aiBase(u.file)) : map.files[0];
      if (!f) { W.notes.push('no file "' + u.file + '" in this program (' + map.files.map(aiBase).join(', ') + ')'); return; }
      const fi = map.files.indexOf(f);
      if (!map.spin.some(e => e[1] === fi && e[2] === u.line) && !map.dat.some(e => e[2] === fi && e[3] === u.line && !(e[0] & 3))) { W.notes.push('line ' + u.line + ' of ' + aiBase(f) + ' makes no code: give a line with a statement or an instruction'); return; }
      bl.push([f, u.line]); u._f = f;
    }
  });
  if (bl.length) { setBreakpoints(bl); stepGoal = null; setWatch(); W.bp = true; }
  return W;
}
function aiWatchCheck(W) {
  const p1 = S.p1, U = W.U;
  if (W.bp && p1.hit) {
    let c = 0; while (!(p1.hit >> c & 1)) c++; p1.hit = 0;
    const loc = dbgState(c, 'ai').cog.loc || null;
    let i = loc ? U.findIndex(u => u.kind === 'line' && aiBase(u._f) === aiBase(loc.file) && u.line === loc.line) : -1; if (i < 0) i = U.findIndex(u => u.kind === 'line');
    W.res = { met: true, condition: i, what: (loc ? 'line ' + loc.line + ' of ' + aiBase(loc.file) + '.spin' : 'the line') + ' reached by cog ' + c + ' (stopped before it runs)', clock: p1.clk, cog: c }; return true;
  }
  let best = null;
  if (U.some(u => u.kind === 'pin')) {
    let k = plog.length; while (k > 0 && plog[k - 1].t > W.lastT) k--;
    for (; k < plog.length && !best; k++) { const e = plog[k];
      for (let i = 0; i < U.length; i++) { const u = U[i]; if (u.kind !== 'pin') continue;
        const lv = (e.d0 >>> u.pin) & 1 ? (e.o0 >>> u.pin) & 1 : 'z', pv = W.prev[u.pin];
        if (lv === pv) continue; W.prev[u.pin] = lv;
        const ok = u.want === 'any' ? true : u.want === 'rise' ? lv === 1 : u.want === 'fall' ? lv === 0 && pv === 1 : lv === u.want;
        if (ok && !best) best = { met: true, condition: i, what: 'P' + u.pin + ' went ' + (pv === 'z' ? 'from not driven' : 'from ' + pv) + ' to ' + (lv === 'z' ? 'not driven' : lv), clock: e.t }; } }
    if (plog.length) W.lastT = Math.max(W.lastT, plog[plog.length - 1].t);
    if (!best && W.first === undefined) for (let i = 0; i < U.length && !best; i++) { const u = U[i]; if (u.kind === 'pin' && (u.want === 0 || u.want === 1) && W.prev[u.pin] === u.want && W.t0 === p1.clk) best = { met: true, condition: i, what: 'P' + u.pin + ' is already ' + u.want, clock: p1.clk }; }
    W.first = false;
  }
  for (let i = 0; i < U.length && !best; i++) { const u = U[i];
    if (u.kind === 'serial') { if (ai.text.length < W.textLen) W.textLen = 0; if (ai.text.indexOf(u.text, Math.max(0, W.textLen)) >= 0) best = { met: true, condition: i, what: 'the program sent ' + JSON.stringify(u.text), clockAbout: p1.clk }; }
    else if (u.kind === 'hub') { const v = aiHubVal(u.addr, u.size), was = W.hub[i];
      const ok = u.op === 'change' ? v !== was : u.op === 'ne' ? v !== (u.value >>> 0) : u.op === 'ge' ? v >= u.value : u.op === 'le' ? v <= u.value : v === (u.value >>> 0);
      if (ok) best = { met: true, condition: i, what: (u.name ? u.name + ' (hub $' + u.addr.toString(16).toUpperCase() + ')' : 'hub $' + u.addr.toString(16).toUpperCase()) + ' = ' + v + ' ($' + v.toString(16).toUpperCase() + ')' + (u.op === 'change' ? ', was ' + was : ''), value: v, clockAbout: p1.clk }; }
  }
  if (best) { W.res = best; return true; }
  return false;
}
function aiWatchEnd(W, ran) {
  if (W.bp) { setBreakpoints([]); setWatch(); S.p1.hit = 0; }
  const r = W.res || { met: false, note: 'none of the conditions was met in the ' + Math.round(ran).toLocaleString('en-US') + ' clocks run' };
  r.stoppedAtClock = S.p1.clk; if (W.notes.length) r.problems = W.notes;
  return r;
}
function aiStep(clocks, maxMs, U) {
  const p1 = S.p1, start = p1.clk, end = p1.clk + clocks, t0 = performance.now();
  const W = U && U.length ? aiWatchBegin(U) : null, CH = W ? 2000 : 400000;
  ai.until = undefined; let met = W ? aiWatchCheck(W) : false;
  while (!met && p1.clk < end && performance.now() - t0 < maxMs) {
    runTo(Math.min(end, p1.clk + CH));
    clockCheck(); rxFlush(); uartFlush(p1.clk);
    for (const [pin, b] of serial) if (pin === 30) ai.text += b === 13 ? '' : b === 10 || (b >= 32 && b < 127) ? String.fromCharCode(b) : '<$' + b.toString(16) + '>';
    if (ai.text.length > 200000) ai.text = ai.text.slice(-100000);
    serial = []; changes = []; foldBusy = null;
    if (W) met = aiWatchCheck(W);
  }
  if (W) { ai.until = aiWatchEnd(W, p1.clk - start); if (ai.until.met) return true; }
  return p1.clk >= end;
}
function aiSummary() {
  const p1 = S.p1, pins = [];
  for (let pin = 0; pin < 32; pin++) {
    let edges = 0, first = null, last = null, prev = null;
    for (const e of plog) { const lv = (e.d0 >>> pin) & 1 ? (e.o0 >>> pin) & 1 : null; if (lv !== prev) { if (prev !== null) { edges++; if (first === null) first = e.t; last = e.t; } prev = lv; } }
    const driven = (p1.pinDir >>> pin) & 1;
    if (edges || driven) pins.push({ pin, dir: driven, out: (p1.pinOut >>> pin) & 1, in: (p1.pinIn >>> pin) & 1, edges, span: edges > 1 ? [first, last] : null });
  }
  const v = S.circ ? (P1Circuit.glow(S.circ, p1.clk, S.freq), P1Circuit.view(S.circ, p1.clk, 0, S.freq)) : null;
  return {
    ...((p1.aoAll && p1.aoAll.length) || (p1.aoBad && p1.aoBad.length) ? { addons: p1.addonsNow().map(a => ({ name: a.name, addon: a.type, pins: Object.fromEntries(Object.entries(a.pins).map(([k, v]) => [k, 'P' + v])), drives: a.drives, nodes: a.nodes, view: a.view, status: a.status, notes: a.notes, history: a.history, signals: a.signals && a.signals.length ? a.signals : undefined, calls: a.calls, warning: a.warning, error: a.error ? 'STOPPED - its ' + a.error.during + ' threw: ' + a.error.message + (a.error.at != null ? ' (at ' + (+a.error.at).toFixed(6) + ' s)' : '') : undefined })) } : {}),
    ...(prof ? { profile: profileSummary() } : {}),
    chip: 'P1', ...(ai.boot ? { boot: 'from the EEPROM, through the ROM\'s booter: the clocks count from power-on' } : {}), clocks: p1.clk, seconds: +seconds(p1.clk).toFixed(9), freq: S.freq, clkmode: '$' + (p1.cfg & 0xFF).toString(16).toUpperCase().padStart(2, '0'), cnt: aiHx(p1.cnt),
    cogs: p1.cogs.map((g, k) => { const on = !!(p1.cogEna >> k & 1); if (!on) return { id: k, running: false }; const d = dbgState(k, 'ai').cog; return { id: k, running: true, kind: isSpin(g) ? 'Spin interpreter' : 'PASM', pc: '$' + ((g.p - 1) & 0x1FF).toString(16).toUpperCase(), waiting: g.m === 16, loc: d.loc || null }; }),
    serialOutput: ai.text.slice(-6000), serialOutputTruncated: ai.text.length > 6000, serialNote: 'what the program sent on P30 (8N1, ' + baud + ' baud: the terminal\'s rate)',
    pins, ...(plog.length && plog[0].t > 0 && ai.dropped ? { historyFrom: plog[0].t, historyNote: 'pin changes before clock ' + plog[0].t + ' are no longer kept (a long run)' } : {}),
    breadboard: v ? { nodes: Object.fromEntries(Object.entries(v.nodes).map(([k, x]) => [k, +x.toFixed(4)])),
      parts: v.parts.map(q => ({ id: q.id, kind: q.kind, nets: q.nets.join(' '), ...(q.kind === 'nmos' || q.kind === 'pmos' ? { part: q.model, state: q.st === 'lim' ? 'lim (LIMITING the current: not a closed switch)' : q.st, mA: +((q.i || 0) * 1e3).toFixed(3), ...(q.st === 'on' ? { ron_ohms: +(+q.ron).toPrecision(3) } : {}) } : q.kind === 'npn' || q.kind === 'pnp' ? { part: q.model, state: q.st, mA: +((q.i || 0) * 1e3).toFixed(3) } : {}), ...(q.pos !== undefined ? { pos: q.pos } : {}), ...(q.pressed !== undefined ? { pressed: q.pressed } : {}), ...(q.on !== undefined ? { on: q.on } : {}), ...(q.light !== undefined ? { light: q.light } : {}), ...(q.kind === 'led' ? { avgCurrent_mA: +(((q.glowI ?? q.i) || 0) * 1e3).toFixed(3), mA: +((q.i || 0) * 1e3).toFixed(3) } : {}) })) } : undefined,
  };
}
const AI_SPR = ['PAR', 'CNT', 'INA', 'INB', 'OUTA', 'OUTB', 'DIRA', 'DIRB', 'CTRA', 'CTRB', 'FRQA', 'FRQB', 'PHSA', 'PHSB', 'VCFG', 'VSCL'];
function aiQuery(q) {
  const p1 = S.p1;
  switch (q.what) {
    case 'regs': {
      const k = (q.cog | 0) & 7, g = p1.cogs[k], d = dbgState(k, 'ai').cog, a = Math.max(0, q.from | 0), b = Math.min(0x1EF, q.to ?? a + 31), out = {};
      for (let i = a; i <= b && i < a + 256; i++) out['$' + i.toString(16).toUpperCase().padStart(3, '0')] = aiHx(g.ram[i]);
      return { cog: k, running: !!(p1.cogEna >> k & 1), kind: isSpin(g) ? 'Spin interpreter' : 'PASM', pc: (g.p - 1) & 0x1FF, c: g.c, z: g.z, values: out,
        special: { PAR: aiHx(d.par), CNT: aiHx(p1.cnt), INA: aiHx(p1.pinIn), OUTA: aiHx(g.outa), DIRA: aiHx(g.dira), CTRA: aiHx(d.ctra), CTRB: aiHx(d.ctrb), FRQA: aiHx(d.frqa), FRQB: aiHx(d.frqb), PHSA: aiHx(d.phsa), PHSB: aiHx(d.phsb), VCFG: aiHx(d.vcfg), VSCL: aiHx(d.vscl) },
        spin: d.spin ? { pcurr: d.spin.pcurr, pbase: d.spin.pbase, vbase: d.spin.vbase, dbase: d.spin.dbase, dcurr: d.spin.dcurr, line: d.spin.line || null } : undefined, loc: d.loc || null,
        note: 'values: cog RAM $000..$1EF (a PASM cog\'s code and data; the Spin interpreter\'s own for a Spin cog); special: the registers at $1F0..$1FF as this cog has them' };
    }
    case 'hub': {
      const a = (q.addr | 0) & 0xFFFF, n = Math.min(4096, q.len || 64), longs = [], rd = x => x < 0x8000 ? p1.ram[x] : (p1.rom[(x - 0x8000) >> 2] >>> ((x & 3) * 8)) & 0xFF;
      for (let i = 0; i < n; i += 4) { const x = (a + i) & 0xFFFC; longs.push(aiHx(rd(x) | rd(x + 1) << 8 | rd(x + 2) << 16 | rd(x + 3) << 24)); }
      return { addr: '$' + a.toString(16).toUpperCase(), longs, note: 'longs (little-endian) from the long-aligned address; $0000..$7FFF is RAM, $8000..$FFFF the ROM' };
    }
    case 'pins': {
      const from = q.from ?? 0, to = q.to ?? p1.clk, res = {};
      for (const pin of (q.pins || []).slice(0, 16)) {
        const b = pin & 31, ev = []; let prev;
        for (const e of plog) { if (e.t > to) break; const v = (e.d0 >>> b) & 1 ? (e.o0 >>> b) & 1 : 'z'; if (v !== prev) { if (e.t >= from) ev.push([e.t, v]); else ev[0] = [from, v]; prev = v; } }
        res['P' + b] = ev.length > (q.max || 400) ? { first: ev.slice(0, q.max || 400), more: ev.length - (q.max || 400) } : ev;
      }
      return { clocksPerSecond: S.freq, from, to, edges: res, ...(ai.dropped && plog.length ? { historyFrom: plog[0].t } : {}),
        note: 'each entry is [clock, level]; z = not driven by the P1 (P31 shows the host\'s serial line). A pin from a counter\'s PLL or the video generator has times inside a clock. clocksPerSecond is the rate now: after a CLKSET earlier clocks ran at another' };
    }
    case 'serial': return { p30: ai.text.slice(-(q.chars || 20000)), baud };
    case 'eeprom': {
      const a = (q.addr | 0) & 0x7FFF, n = Math.min(4096, q.len || 64), M = p1.eeprom.mem, b = []; for (let i = 0; i < n && a + i < 32768; i++) b.push(M[a + i]);
      return { addr: '$' + a.toString(16).toUpperCase().padStart(4, '0'), hex: b.map(x => x.toString(16).toUpperCase().padStart(2, '0')).join(' '),
        note: 'the board\'s 24LC256 (32 KB on P28 SCL / P29 SDA) as this run left it; erased ($FF) at the start of a test_program run unless it booted from the EEPROM (boot: eeprom), which puts the program image at $0000' };
    }
    case 'addons': { const x = aiSummary(); return x.addons ? { addons: x.addons } : { error: 'this run has no add-ons' }; }
    case 'addon': { const T = (c, sec) => sec !== undefined && sec !== null ? +sec : c !== undefined && c !== null ? seconds(+c) : undefined, L = p1.aoAll || [];      // (v242-pre8: one add-on's status and its log)
      if (!q.name) return { error: 'give name: the add-on\'s name on the board' + (L.length ? ' (there: ' + L.map(x => x.name).join(', ') + ')' : ' (this run has no add-ons)') };
      return p1.addonStatus(q.name, { at: T(q.at, q.at_s), from: T(q.from, q.from_s), to: T(q.to, q.to_s), max: q.max }); }
    case 'lut': case 'dac': case 'smart': return { error: 'the P1 has no ' + (q.what === 'lut' ? 'LUT' : q.what === 'dac' ? 'DACs' : 'smart pins') + ': ask for regs, hub, pins, serial, eeprom or value' };
  }
  return { error: 'unknown query ' + q.what };
}
function aiInputs(m) {
  for (const [pin, lv] of m.inputs || []) apply({ type: 'input', pin, level: lv });
  for (const [id, props] of m.parts || []) apply({ type: 'part', id, props });
  if (m.serialIn && m.serialIn.length) apply({ type: 'serialIn', bytes: m.serialIn, baud: m.baud || baud });
}
function aiMessage(m) {
  try {
    if (m.type === 'ai-run' && m.replay) {
      // (v252) a Share run file replayed in private (test_program run_file): its start, its EEPROM, its inputs at their clocks
      const R = m.replay, S0 = R.start || {};
      scope = null; timer = 0;
      eeprom = new Uint8Array(32768).fill(0xFF); if (R.mem && R.mem.eeprom) eeprom.set(new Uint8Array(R.mem.eeprom).subarray(0, 32768));
      start({ run: -1, image: S0.image, mode: S0.mode || 'launch', paused: true, baud: S0.baud || 115200, map: m.map || null, silicon: true, circuit: S0.circuit || null, addons: S0.addons || null });
      ai = { text: '', dropped: false, boot: S0.mode === 'boot' || S0.mode === 'eeprom' ? S0.mode : null }; snaps = [];
      let done = true;
      for (const [c, e] of R.events || []) { if (c > S.p1.clk) done = aiStep(c - S.p1.clk, m.maxMs || 60000); if (!done) break; input(e); }
      if (done && R.at.clock > S.p1.clk) done = aiStep(R.at.clock - S.p1.clk, m.maxMs || 60000);
      postMessage({ type: 'ai', id: m.id, result: { finished: done, replayed: { savedAt: R.at, reached: { clock: S.p1.clk } }, ...aiSummary() } });
    } else if (m.type === 'ai-run') {
      scope = null; timer = 0;
      // (v203) boot 'eeprom': the program is written into the board's EEPROM and the chip powers on - the ROM's booter
      // reads it in and starts it, as after Load EEPROM (the clocks count from power-on; the booter runs at RCFAST).
      // Each private run starts with an erased EEPROM, so a run does not depend on the one before
      eeprom = new Uint8Array(32768).fill(0xFF);
      start({ run: -1, image: m.image, mode: m.boot === 'eeprom' ? 'eeprom' : 'launch', paused: true, baud: m.baud || 115200, map: m.map || null, silicon: true, circuit: m.circuit || null, addons: m.addons || null, profile: !!m.profile });
      ai = { text: '', dropped: false, boot: m.boot === 'eeprom' ? 'eeprom' : null }; snaps = [];
      // (the terminal's text is typed a while into the run - serialAt clocks, 8,000,000 unless given - so the program has its receiver running)
      const sin = m.serialIn; aiInputs({ ...m, serialIn: null });
      let typed = 0; if (sin && sin.length) { typed = Math.max(0, Math.min(m.clocks, m.serialAt ?? 8_000_000)); aiStep(typed, m.maxMs || 15000); aiInputs({ serialIn: sin, baud: m.baud }); }
      const done = aiStep(m.clocks - typed, m.maxMs || 15000, m.until);
      postMessage({ type: 'ai', id: m.id, result: { finished: done, until: ai.until, ...aiSummary() } });
    } else if (m.type === 'ai-addon-editor') {       // (v249) one command of an add-on's editor part, on the project it is given: what it wants done (the page does it)
      postMessage({ type: 'ai', id: m.id, result: VAddons.editorRun(m.text, m.command, m.args, m.project) });
    } else if (m.type === 'ai-addon-check') {          // (v239-pre14: the add-on messages of the P2's thread, answered here too)
      postMessage({ type: 'ai', id: m.id, result: VAddons.check(m.text) });
    } else if (m.type === 'ai-addon-act') {
      if (!ai || !S) return postMessage({ type: 'ai', id: m.id, result: { error: 'no run yet: test_program first' } });
      const r = S.p1.addonAct(m.name, m.action, m.args), now = S.p1.addonsNow().find(a => a.name.toLowerCase() === String(m.name).toLowerCase());
      postMessage({ type: 'ai', id: m.id, result: { result: r, view: now ? now.view : undefined, drives: now ? now.drives : undefined } });
    } else if (m.type === 'ai-more') {
      if (!ai || !S) return postMessage({ type: 'ai', id: m.id, result: { error: 'no run yet' } });
      aiInputs(m);
      const done = aiStep(m.clocks, m.maxMs || 15000, m.until);
      postMessage({ type: 'ai', id: m.id, result: { finished: done, until: ai.until, ...aiSummary() } });
    } else if (m.type === 'ai-query') {
      postMessage({ type: 'ai', id: m.id, result: ai && S ? aiQuery(m.q) : { error: 'no run yet' } });
    }
  } catch (e) { postMessage({ type: 'ai', id: m.id, result: { error: String(e && e.message || e) } }); }
}

// ── (v242-pre10) A CHIP OF A BOARD ──
// Chip, 8 Dec 2026: "We need to make the app capable of debugging multiple propeller chips simultaneously. We have
// projects where we have multiple Propeller chips communicating." - any P1 / P2 mix, many of them, all virtual, async
// serial between them, multi-drop and both ways on one wire. A board (src/vboard.js) runs each of its chips as a
// PRIVATE RUN of this thread's code (one copy of the code a chip, all in one thread) and steps them along one time.
// This is what the board asks of a chip: its time in seconds, to run to a time, the level one of its pins reads from
// the wire it is on, and what its pins on wires did since last asked - [seconds, pin, 0 | 1 | 'z'] for each change.
self.boardChip = {
  kind: 'p1',
  seconds: () => seconds(S.p1.clk),
  runTo(sec) { const p1 = S.p1, n = Math.ceil((sec - seconds(p1.clk)) * S.freq - 1e-6); if (n > 0) { runTo(p1.clk + n); if (p1.cfgW.length || p1.cfg !== S.cfgSeen) clockCheck(); } },
  setIn(pin, lv) { const p1 = S.p1, b = (1 << (pin & 31)) >>> 0; p1.wMask = (p1.wMask | b) >>> 0; p1.wBits = lv ? (p1.wBits | b) >>> 0 : (p1.wBits & ~b) >>> 0; },
  watch(pins) { this.mask = 0; for (const q of pins) this.mask = (this.mask | (1 << (q & 31))) >>> 0; S.bl = []; this.o = S.p1.pinOut >>> 0; this.d = S.p1.pinDir >>> 0; },
  // the watched pins' changes since the last call, oldest first
  edges() { const out = [], m = this.mask, L = S.bl; if (!L.length) return out;
    for (let i = 0; i < L.length; i += 3) { const o = L[i + 1], d = L[i + 2], ch = (((o ^ this.o) & d) | (d ^ this.d)) & m; if (ch) { const ts = seconds(L[i]); for (let q = 0; q < 32; q++) if (ch >>> q & 1) out.push([ts, q, (d >>> q & 1) ? (o >>> q & 1) : 'z']); } this.o = o; this.d = d; }
    S.bl = []; return out; },
  out(pin) { const p1 = S.p1; return (p1.pinDir >>> pin & 1) ? (p1.pinOut >>> pin & 1) : 'z'; },
  // now and then, and at the end of a board's run: the serial text gathered, the lists kept short (as aiStep does)
  tidy() { const p1 = S.p1; clockCheck(); rxFlush(); uartFlush(p1.clk);
    for (const [pin, b] of serial) if (pin === 30) ai.text += b === 13 ? '' : b === 10 || (b >= 32 && b < 127) ? String.fromCharCode(b) : '<$' + b.toString(16) + '>';
    if (ai.text.length > 200000) ai.text = ai.text.slice(-100000); serial = []; changes = []; foldBusy = null; },
  text: () => ai.text, summary: () => aiSummary(), query: q => aiQuery(q),
};

onmessage = e => {
  const m = e.data;
  if (m.type === 'ai-run' || m.type === 'ai-more' || m.type === 'ai-query' || m.type === 'ai-addon-check' || m.type === 'ai-addon-editor' || m.type === 'ai-addon-act') { aiMessage(m); return; }
  if (m.type === 'load') { start(m); return; }
  if (m.type === 'runSave') { postMessage(S ? { type: 'runSaved', id: m.id, clock: S.p1.clk, seconds: seconds(S.p1.clk), instructions: S.p1.instr, inputs: inputs.map(([c, x]) => [c, x]), eeprom: eeStart ? eeStart.slice() : null } : { type: 'runSaved', id: m.id, error: 'no run' }); return; }      // (v252: Share run)
  if (m.type === 'sysState') { sysWatchL = sysWatchOf(m.watch); sysSend(true); return; }      // (the P1's windows: [{ kind, cog, mem }, ...])
  if (m.type === 'speed') { speed = m.speed; rate = Math.min(1, speed); rateW = 0; if (S) { simGoal = seconds(S.p1.clk); lastWall = performance.now(); } return; }
  // the board's EEPROM to and from the host (v182): { bytes } puts an image in (what it does not cover is $FF; a
  // running chip has it at once), and either way the contents come back (save: for a file)
  if (m.type === 'eeprom') {
    if (m.bytes) { const img = new Uint8Array(32768).fill(0xFF); img.set(new Uint8Array(m.bytes).subarray(0, 32768)); if (S && S.p1) { S.p1.eeprom.mem.set(img); eeprom = S.p1.eeprom.mem; } else eeprom = img; }
    else if (S && S.p1) eeprom = S.p1.eeprom.mem;
    postMessage({ type: 'p1eeprom', bytes: eeprom.slice().buffer, save: !!m.save, loaded: m.bytes ? new Uint8Array(m.bytes).length : 0, view: m.view ? eeView(m.view) : null }); return;      // (v269-pre3: view - the EEPROM window's, with or without a run)
  }
  if (!S) return;
  if (m.type === 'breakpoints') { setBreakpoints(m.list); if (!stepGoal) setWatch(); return; }
  if (m.type === 'writes') { setWrites(m.list); return; }
  if (m.type === 'bpAnswer') { bpAnswer(m); return; }
  if (m.type === 'run') { if (!running) { stepGoal = null; solving = null; if (solver) solver.reset(); setWatch(); running = true; lastWall = performance.now(); simGoal = seconds(S.p1.clk); tick(); } }
  else if (m.type === 'pause') { running = false; asking = null; stepGoal = null; rp = null; setWatch(); report({ debug: dbgState(alive(m.cog | 0), 'pause') }); }
  else if (m.type === 'stop') { running = false; asking = null; S = null; }
  else if (m.type === 'clock') { if (!running) { solving = null; if (solver) solver.reset(); advance(Math.max(1, m.n | 0)); S.p1.hit = 0; report({ debug: dbgState(alive(m.cog | 0), 'step') }); } }
  else if (m.type === 'step') {
    // at a REPEAT line that shares its address with the statement after it: Step / Over go to that line, running nothing
    const c = m.cog | 0, g = S.p1.cogs[c];
    if (!running && map && m.kind !== 'out' && m.kind !== 'solve' && !(m.opts && m.opts.interp) && atStmt(g)) {
      const l = spinLine(g.ram[PCURR] & 0xFFFF, stmtIdx(c));
      if (l && l.idx < l.n - 1) { virt = { clk: S.p1.clk, cog: c, idx: l.idx + 1 }; report({ debug: dbgState(c, 'step') }); return; }
    }
    if (!running) { beginStep(m.cog | 0, m.kind || 'into', m.opts); running = true; tick(); }
  }
  else if (m.type === 'inspect') { if (!running) report({ debug: dbgState(m.cog | 0, 'inspect') }); }
  else if (m.type === 'lineIn' || m.type === 'serialIn' || m.type === 'input' || m.type === 'part' || m.type === 'circuit') { input(m); if (m.type !== 'lineIn' && m.type !== 'serialIn' && !running) report(); }
  else if (m.type === 'addonWindow') { const d = S && (S.p1.aoAll || []).find(x => x.name === m.name); postMessage({ type: 'addonActed', id: m.id, result: d && typeof d.ao.window === 'string' ? { window: d.ao.window } : { error: 'no window' } }); }
  else if (m.type === 'addonAct') { let r; if (!S) r = { error: 'no run: Run the program first' }; else { inputs.push([S.p1.clk, { type: 'addonAct', name: m.name, action: m.action, args: m.args }]); r = S.p1.addonAct(m.name, m.action, m.args); }      // (a click in an add-on's window: logged, so a replay meets it again)
    postMessage({ type: 'addonActed', id: m.id, result: r }); if (S) { sysSend(true); if (!running) report(); } }
  else if (m.type === 'profile') { if (S) { setProfiling(!!m.on); if (!running) report(); } }
  else if (m.type === 'profileReset') { if (S && prof) { setProfiling(true); if (!running) report(); } }
  else if (m.type === 'baud') baud = m.baud || baud;
  else if (m.type === 'monitor') { if (Mon) Mon.start(m.cfgs || m.cfg || null); }
  else if (m.type === 'scope') { scopeSet(m.cfg); if (scope && (!running || !scope.run)) scNow(false); }
  else if (m.type === 'scopeForce') { if (scope) scNow(true); }
  else if (m.type === 'srcTrace') { srcTr = m.span > 0 && m.cols > 0 ? { span: m.span, cols: m.cols } : null; if (srcTr && S && S.circ && !running) { const t = seconds(S.p1.clk); postMessage({ type: 'srcWave', run: runId, ...p1Wave(t - srcTr.span, t, srcTr.cols) }); } }
  // (v242-pre6) the Memory window writes a long: hub RAM, or a cog's RAM - and of its registers those a write reaches as the
  // cog's own does (OUTA, DIRA, FRQx, PHSx)
  else if (m.type === 'listen') { const r = auAnswer(m); postMessage({ type: 'listen', id: m.id, ...r }, r.buf ? [r.buf.buffer] : []); }
  else if (m.type === 'memPoke') { if (S) { const v = m.value >>> 0;
      if (m.space === 'hub') { const a = m.addr & 0xFFFF, n = m.size === 1 || m.size === 2 ? m.size : 4; for (let k = 0; k < n && a + k < 0x8000; k++) S.p1.ram[a + k] = v >>> (8 * k) & 255; }      // (1, 2 or 4 bytes, low byte first; never the ROM)
      else S.p1.pokeCog(m.cog & 7, m.addr & 0x1FF, v);
      sysSend(true); if (!running) report(); } }
  // (v261, lane 3 - Chip, 24 Dec: "Yes, do the 3rd") A REGISTER OF A COG'S OWN RAM ($000..$1EF: a PASM program's longs) written from the debugger's panel while the chip stands;
  // then the stop again with the value in it, as a hub write. The sixteen special registers are the chip's own and are not written here.
  else if (m.type === 'pokeReg') { if (S && !running && Number.isInteger(m.cog) && Number.isInteger(m.reg)) { const g = S.p1.cogs[m.cog & 7], r = m.reg & 0x1FF; if (g && r < 0x1F0) g.ram[r] = m.value | 0; sysSend(true); report({ debug: { ...dbgState(m.cog & 7, 'inspect'), poke: true } }); } }
  else if (m.type === 'poke') { if (S && Array.isArray(m.bytes)) { const a = m.addr & 0x7FFF; for (let k = 0; k < m.bytes.length && a + k < 0x8000; k++) S.p1.ram[a + k] = m.bytes[k] & 255; sysSend(true); if (!running) report(Number.isInteger(m.cog) ? { debug: { ...dbgState(m.cog | 0, 'inspect'), poke: true } } : undefined); } }      // (the stopped cog's panel again, with what was written)      // (sysSend, v260-pre10: the open Memory window shows it at once) (v231-pre1) a variable written from the Values mode
  else if (m.type === 'peek' && m.addr === undefined) {
    // hovering a name in the editor: hub RAM and each cog - a Spin cog's pointers, a PASM cog's registers and labels
    postMessage({ type: 'peek', id: m.id, snap: peekSnap() });
  }
  else if (m.type === 'peek') postMessage({ type: 'peek', id: m.id, snap: null, hub: S && m.addr !== undefined ? Array.from(S.p1.ram.subarray(m.addr & 0x7FFF, (m.addr & 0x7FFF) + (m.n || 4))) : null });
};

// ── The EEPROM across page reloads (v219) ─────────────────────────────────────
// As the P2 worker keeps its flash and SD card: the same IndexedDB ('p2bench-chips', store 'pages'), one record,
// 'e:all' - the 32 KB as they stand. Looked at every 1.5 s and written when they have changed, and at once at a
// pause, a stop or an image loaded into it. Messages wait until it has been read back. A private run of the
// assistant's (ai-run) starts from an erased EEPROM as before and never writes the board's. Without IndexedDB (Node,
// a locked-down viewer) nothing is kept.
const EKEEP = { db: null, last: null, busy: false, ready: false, queue: [], ai: false, got: false };
function eeSave() {
  if (!EKEEP.db || EKEEP.busy || EKEEP.ai) return;
  const mem = S && S.p1 ? S.p1.eeprom.mem : eeprom, last = EKEEP.last;
  if (last) { let same = true; for (let i = 0; i < 32768; i++) if (mem[i] !== last[i]) { same = false; break; } if (same) return; }
  else if (!EKEEP.got && mem.every(b => b === 0xFF)) return;      // (never used, and nothing kept: nothing to keep)
  try {
    const copy = mem.slice(), tx = EKEEP.db.transaction('pages', 'readwrite'); EKEEP.busy = true;
    tx.objectStore('pages').put(copy, 'e:all');
    tx.oncomplete = () => { EKEEP.busy = false; EKEEP.last = copy; };
    tx.onerror = tx.onabort = () => { EKEEP.busy = false; };
  } catch { EKEEP.busy = false; }
}
if (typeof indexedDB === 'undefined') EKEEP.ready = true;
else {
  const handle = onmessage;
  const take = e => {
    const t = e.data && e.data.type;
    if (t === 'ai-run' && !EKEEP.ai) { EKEEP.ai = true; if (EKEEP.got && !S) eeprom = new Uint8Array(32768).fill(0xFF); }
    handle(e);
    if (t === 'stop' || t === 'pause' || t === 'eeprom') eeSave();
  };
  onmessage = e => { if (EKEEP.ready) take(e); else EKEEP.queue.push(e); };
  const done = () => { EKEEP.ready = true; for (const e of EKEEP.queue.splice(0)) take(e); };
  new Promise(res => {
    try {
      const r = indexedDB.open('p2bench-chips', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('pages');
      r.onsuccess = () => res(r.result); r.onerror = () => res(null); r.onblocked = () => res(null);
    } catch { res(null); }
  }).then(db => new Promise(res => {
    if (!db) return res(null);
    try {
      const rq = db.transaction('pages', 'readonly').objectStore('pages').get('e:all');
      rq.onsuccess = () => { const v = rq.result; if (v instanceof Uint8Array && v.length === 32768) { eeprom = v.slice(); EKEEP.last = v; EKEEP.got = true; } res(db); };
      rq.onerror = () => res(db);
    } catch { res(db); }
  })).then(db => { EKEEP.db = db; done(); if (db) setInterval(eeSave, 1500); }).catch(done);
}
