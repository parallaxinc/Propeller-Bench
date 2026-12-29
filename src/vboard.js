// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
//  A BOARD OF SEVERAL CHIPS (v242-pre10, stage 1: no window of its own yet - an AI's tools and the tests drive it)
//
//  Chip, 8 Dec 2026: "We need to make the app capable of debugging multiple propeller chips simultaneously. We have
//  projects where we have multiple Propeller chips communicating." - "The chips could be in any p1/p2 combination
//  and there could be way more than two. Async serial would probably be the best communication medium, though it
//  could be multi drop and have duplex on the same wire. Maybe multiples of those. I don't think we could mix virtual
//  and real, so it would all be virtual." - "You can start now."
//
//  THE DESCRIPTION, a text of lines (parse):
//      chip A p2 master.spin2          a chip: its name, p1 or p2, its program (several chips may run one program)
//      chip B p1 node.spin
//      chip B p1 node.spin  id=7 ROLE=3 HAS_DISPLAY     (v245) after the program: the chip's id (its place among
//                                      the chips, from 1, when not given) and symbols of the person's own, each a
//                                      name or NAME=number. What a chip's program is compiled with (symbols):
//                                      _CHIP_ID=<id>, _CHIP_<NAME> and the person's - for #IFDEF, and as constants
//      wire BUS A.P0 B.P0 C.P0 pullup  a wire: its name, the pins on it, and what it is when nobody drives it -
//                                      pullup, pulldown, or nothing (it then stays as it was)
//      high B.P4 C.P5                  pins held high / low from outside (an address strap)
//      low  C.P4
//      delay 1us                       the wires' delay (below; 1 us when not given)
//  ' and // begin a comment.
//
//  THE RUN (Board). Each chip is a private run of its own simulator - the P1's or the P2's thread code, one copy a
//  chip, all in one thread - which the board asks four things of (the threads' boardChip): its time in seconds, to
//  run to a time, to make a pin read a level, and what its pins on wires did since last asked.
//
//  ONE TIME FOR ALL, AND A WIRE HAS A DELAY. The chips have clocks of their own (a P1 at 80 MHz, a P2 at 200), so
//  the board keeps time in seconds. A change one chip makes on a wire reaches the others' pins a fixed DELAY later
//  (1 us unless the description says - a hundredth of a bit at 9600 baud, a ninth at 115200; a board with faster
//  signals between its chips says less, and runs slower for it: at 100 ns three times slower). That is
//  what lets the chips be run one after the other: in a slice of time as long as the delay, nothing a chip does can
//  reach another before the slice's end. So the board goes slice by slice; in each, a chip is first given the other
//  chips' changes of the slice before - each at its own time plus the delay, the chip run up to it - and then run to
//  the slice's end. The delay is exact and the same for every edge: a bit is not made longer or shorter by it.
//
//  A WIRE WITH SEVERAL DRIVERS. Each pin on a wire drives 0, drives 1, or is let go (z). A pin reads what the OTHER
//  pins on its wire make of it: a 0 if any drives 0, else a 1 if any drives 1, else the pull, else what it was. Two
//  pins driving opposite levels at once is CONTENTION: the wire reads 0 (the low side wins, as it mostly does) and
//  the board notes who, on which wire, from when to when - the thing a logic analyser on a real bus cannot say.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
(function (root) {
  const NAME = /^[A-Za-z_][A-Za-z0-9_]{0,23}$/;
  const NUM = /^-?(?:[0-9][0-9_]*|\$[0-9A-Fa-f][0-9A-Fa-f_]*|%[01][01_]*)$/;
  const numOf = v => { const t = v.replace(/_/g, ''); return t[0] === '$' ? parseInt(t.slice(1), 16) : t[0] === '%' ? parseInt(t.slice(1), 2) : parseInt(t, 10); };
  // (v245) the symbols of `defines` (NAME or NAME=value) that a program names at all - in any of its files' texts
  // (sources: { name: text or bytes }). A program that names none is compiled as it is alone: chips share its image.
  const usedDefines = (sources, defines) => {
    if (!defines || !defines.length) return [];
    let all = ''; const dec = typeof TextDecoder !== 'undefined' ? new TextDecoder('latin1') : null;
    for (const k of Object.keys(sources || {})) { if (!/\.spin2?$/i.test(k)) continue; const v = sources[k]; all += (typeof v === 'string' ? v : dec ? dec.decode(v) : '') + '\n'; }
    all = all.toUpperCase();
    return defines.filter(d => new RegExp('(^|[^A-Z0-9_])' + d.split('=')[0] + '($|[^A-Z0-9_])').test(all));
  };
  const timeOf = t => { const m = /^([0-9]*\.?[0-9]+)\s*(ns|us|ms|s)$/i.exec(t); return m ? +m[1] * { ns: 1e-9, us: 1e-6, ms: 1e-3, s: 1 }[m[2].toLowerCase()] : NaN; };

  // the description -> { chips: [{ name, kind, file, line }], wires: [{ name, ends: [{ chip, pin }], pull: 1 | 0 | null, line }],
  //                      ties: [{ chip, pin, level, line }], delay (seconds), errors: [{ line, msg }] }
  function parse(text) {
    const chips = [], wires = [], ties = [], errors = []; let delay = 1e-6;
    const err = (line, msg) => errors.push({ line, msg });
    const lines = String(text || '').replace(/\r/g, '').split('\n');
    const byName = () => new Map(chips.map(c => [c.name.toLowerCase(), c]));
    const end = (tok, line, B) => {      // "A.P0" -> { chip, pin }
      const m = /^([A-Za-z_][A-Za-z0-9_]*)\.P?(\d+)$/i.exec(tok); if (!m) { err(line, `"${tok}" is not a pin of a chip: write it as NAME.Pn (A.P0)`); return null; }
      const c = B.get(m[1].toLowerCase()); if (!c) { err(line, `there is no chip called ${m[1]}` + (chips.length ? ` (there: ${chips.map(x => x.name).join(', ')})` : ': a chip line comes before the wires that use it')); return null; }
      const pin = +m[2], top = c.kind === 'p1' ? 31 : 63; if (pin > top) { err(line, `${c.name} is a ${c.kind.toUpperCase()}: its pins are P0..P${top}`); return null; }
      return { chip: c.name, pin };
    };
    lines.forEach((raw, i) => {
      const line = i + 1, t = raw.replace(/('|\/\/).*$/, '').trim(); if (!t) return;
      const w = t.split(/\s+/), k = w[0].toLowerCase(), B = byName();
      if (k === 'chip') {
        if (w.length < 4) return err(line, 'a chip line is: chip NAME p1|p2 PROGRAM (chip A p2 master.spin2)');
        // (v245) the program's name ends at the first word that ends .spin / .spin2; after it: id=N and symbols
        let fe = 3; while (fe < w.length && !/\.spin2?$/i.test(w[fe])) fe++;
        const kind = w[2].toLowerCase(), file = w.slice(3, fe + 1).join(' '), opts = w.slice(fe + 1);
        if (!NAME.test(w[1])) return err(line, `"${w[1]}" is not a name: letters, digits and _, a letter first`);
        if (B.has(w[1].toLowerCase())) return err(line, `two chips are called ${w[1]}`);
        if (kind !== 'p1' && kind !== 'p2') return err(line, `a chip is a p1 or a p2 (got "${w[2]}")`);
        if (kind === 'p1' ? !/\.spin$/i.test(file) : !/\.spin2$/i.test(file)) return err(line, `a ${kind.toUpperCase()}'s program is a ${kind === 'p1' ? '.spin' : '.spin2'} file (got "${file}")`);
        let id = null; const syms = [];
        for (const o of opts) {
          const m = /^([A-Za-z_][A-Za-z0-9_]*)(?:=(.*))?$/.exec(o); if (!m) return err(line, `"${o}" is not id=N, a symbol or SYMBOL=number`);
          const n = m[1].toUpperCase(), v = m[2];
          if (v !== undefined && !NUM.test(v)) return err(line, `${m[1]}=${v}: the value is a number (7, $1F, %101)`);
          if (n === 'ID') { if (v === undefined || v[0] === '-') return err(line, 'the id is a number: id=7'); if (id !== null) return err(line, 'the id is given twice'); id = v; continue; }
          if (n.startsWith('_CHIP_')) return err(line, `${m[1]}: the names that begin _CHIP_ are given by the system (_CHIP_ID from id=, _CHIP_${w[1].toUpperCase()} from the chip's name)`);
          if (!/^[A-Z]/.test(n)) return err(line, `${m[1]}: a symbol of your own begins with a letter`);
          if (syms.some(x => x.split('=')[0] === n)) return err(line, `${m[1]} is given twice`);
          syms.push(v === undefined ? n : n + '=' + v.toUpperCase());
        }
        chips.push({ name: w[1], kind, file, line, id, idGiven: id !== null, syms });
      } else if (k === 'wire') {
        if (w.length < 3) return err(line, 'a wire line is: wire NAME A.P0 B.P0 ... [pullup | pulldown]');
        if (!NAME.test(w[1])) return err(line, `"${w[1]}" is not a name: letters, digits and _, a letter first`);
        if (wires.some(x => x.name.toLowerCase() === w[1].toLowerCase())) return err(line, `two wires are called ${w[1]}`);
        let pull = null; const ends = [];
        for (const tok of w.slice(2)) { const lc = tok.toLowerCase(); if (lc === 'pullup' || lc === 'pulldown') { pull = lc === 'pullup' ? 1 : 0; continue; } const e = end(tok, line, B); if (e) ends.push(e); }
        if (ends.length < 2) return err(line, `wire ${w[1]} joins fewer than two pins`);
        wires.push({ name: w[1], ends, pull, line });
      } else if (k === 'high' || k === 'low') {
        if (w.length < 2) return err(line, `${k} wants pins: ${k} B.P4 C.P5`);
        for (const tok of w.slice(1)) { const e = end(tok, line, B); if (e) ties.push({ ...e, level: k === 'high' ? 1 : 0, line }); }
      } else if (k === 'delay') {
        const d = timeOf(w.slice(1).join('')); if (!(d >= 1e-9 && d <= 1e-3)) return err(line, 'delay wants a time from 1ns to 1ms: delay 100ns'); delay = d;
      } else err(line, `"${w[0]}" is not a line of a board: chip, wire, high, low or delay`);
    });
    // a pin is on one thing only
    const seen = new Map(); const use = (e, what, line) => { const k = e.chip.toLowerCase() + '.' + e.pin; if (seen.has(k)) err(line, `${e.chip}.P${e.pin} is on ${seen.get(k)} already`); else seen.set(k, what); };
    for (const x of wires) for (const e of x.ends) use(e, 'wire ' + x.name, x.line);
    for (const x of ties) use(x, x.level ? 'high' : 'low', x.line);
    // (v245) each chip's id (given, or its place among the chips from 1) and the symbols its program is compiled with
    { const ids = new Map();
      chips.forEach((c, i) => { c.id = numOf(c.id === null ? String(i + 1) : c.id); const was = ids.get(c.id); if (was) err(c.line, `${c.name} and ${was.name} both have the id ${c.id}` + (c.idGiven && was.idGiven ? '' : ` (a chip with no id= has its place among the chips: ${(c.idGiven ? was : c).name} is chip ${c.id})`)); else ids.set(c.id, c);
        c.defines = ['_CHIP_ID=' + c.id, '_CHIP_' + c.name.toUpperCase()].concat(c.syms); delete c.syms; }); }
    if (!chips.length && !errors.length) err(1, 'a board has at least one chip: chip NAME p1|p2 PROGRAM');
    return { chips, wires, ties, delay, errors };
  }

  // what a pin reads from its wire: the others' outputs (0, 1 or 'z' each), the pull, what it read before
  const reads = (outs, skip, pull, was) => { let lo = false, hi = false; for (let i = 0; i < outs.length; i++) { if (i === skip) continue; if (outs[i] === 0) lo = true; else if (outs[i] === 1) hi = true; } return lo ? 0 : hi ? 1 : pull !== null ? pull : was; };

  // desc: what parse answered (no errors). chips: { NAME: boardChip } - each one started (its program loaded, at time 0).
  function Board(desc, chips) {
    this.desc = desc; this.delay = desc.delay; this.t = 0;
    this.chips = desc.chips.map(c => ({ name: c.name, kind: c.kind, file: c.file, id: c.id, api: chips[c.name], pins: [], inq: [] }));
    const byName = new Map(this.chips.map(c => [c.name, c]));
    // a wire: its ends' outputs now (out), as they were one delay ago for each reader (seen[i] = what end i reads), and its contention
    this.wires = desc.wires.map(w => ({ name: w.name, pull: w.pull, ends: w.ends.map(e => ({ chip: byName.get(e.chip), pin: e.pin })), out: w.ends.map(() => 'z'), late: w.ends.map(() => 'z'), seen: w.ends.map(() => null), clash: null, lv: w.pull === null ? 0 : w.pull, who: -1, log: [], logFull: false }));
    this.contention = []; this.events = 0;
    for (const w of this.wires) w.ends.forEach((e, i) => { e.chip.pins.push(e.pin); e.w = w; e.i = i; (e.chip.on || (e.chip.on = {}))[e.pin] = e; });
    for (const c of this.chips) c.api.watch(c.pins);
    for (const x of desc.ties) byName.get(x.chip).api.setIn(x.pin, x.level);
    // as the chips stand at the start: what each pin drives, what each reads
    for (const w of this.wires) { w.ends.forEach((e, i) => { w.out[i] = w.late[i] = e.chip.api.out(e.pin); });
      w.ends.forEach((e, i) => { const v = reads(w.late, i, w.pull, w.pull === null ? 0 : w.pull); w.seen[i] = v; e.chip.api.setIn(e.pin, v); }); this.clashLook(w, 0); }
    this.pending = [];      // the changes of the slice before: [t, wire, end index, level], in time order
  }
  // two ends driving opposite levels: noted from when to when, with who
  Board.prototype.clashLook = function (w, t) {
    let lo = null, hi = null; for (let i = 0; i < w.out.length; i++) { if (w.out[i] === 0) (lo || (lo = [])).push(i); else if (w.out[i] === 1) (hi || (hi = [])).push(i); }
    const now = lo && hi ? lo.concat(hi).sort((a, b) => a - b).map(i => w.ends[i].chip.name + '.P' + w.ends[i].pin).join(' ') : null;
    if (w.clash && w.clash.who !== now) { const c = w.clash; w.clash = null; c.to = t; if (this.contention.length < 2000) this.contention.push(c); else this.contentionMore = (this.contentionMore | 0) + 1; }
    if (now && !w.clash) w.clash = { wire: w.name, who: now, from: t, to: null };
  };
  // on by `seconds`: slice by slice, each as long as the wires' delay
  Board.prototype.run = function (seconds, maxMs) {
    const D = this.delay, end = this.t + seconds, t0 = Date.now(), wired = this.chips.filter(c => c.pins.length), free = this.chips.filter(c => !c.pins.length);
    let n = 0;
    while (this.t < end - 1e-15) {
      const T1 = Math.min(end, this.t + D), P = this.pending; this.pending = [];
      // the slice before's changes reach the other pins now, each a delay after it was made: per chip, in time order
      for (const c of wired) c.inq.length = 0;
      for (let k = 0; k < P.length; k++) { const [te, w, i, v] = P[k]; w.late[i] = v;
        for (let j = 0; j < w.ends.length; j++) { if (j === i) continue; const r = reads(w.late, j, w.pull, w.seen[j]); if (r !== w.seen[j]) { w.seen[j] = r; w.ends[j].chip.inq.push(te + D, w.ends[j].pin, r); } } }
      for (const c of wired) {
        const q = c.inq, a = c.api; for (let k = 0; k < q.length; k += 3) { a.runTo(q[k]); a.setIn(q[k + 1], q[k + 2]); }
        a.runTo(T1);
        const E = a.edges(); for (let k = 0; k < E.length; k++) { const e = c.on[E[k][1]]; if (e) this.pending.push([E[k][0], e.w, e.i, E[k][2]]); }
      }
      if (this.pending.length) { const Q = this.pending; if (Q.length > 1) Q.sort((x, y) => x[0] - y[0]); this.events += Q.length;
        for (let k = 0; k < Q.length; k++) { const [te, w, i, v] = Q[k]; w.out[i] = v; this.clashLook(w, te);
          // the wire's own trace: [seconds, level, who drives it (an end's index; -1 nobody; -2 several)] at each change of either
          const lv = reads(w.out, -1, w.pull, w.lv); let who = -1; for (let j = 0; j < w.out.length; j++) if (w.out[j] !== 'z') who = who === -1 ? j : -2;
          if (lv !== w.lv || who !== w.who) { w.lv = lv; w.who = who; if (w.log.length < 3 * 400000) w.log.push(te, lv, who); else w.logFull = true; } } }
      this.t = T1;
      if ((++n & 0x3FFF) === 0) { for (const c of free) c.api.runTo(this.t); for (const c of this.chips) c.api.tidy(); if (maxMs && Date.now() - t0 > maxMs) break; }
    }
    for (const c of free) c.api.runTo(this.t); for (const c of this.chips) c.api.tidy();
    return this.t >= end - 1e-15;
  };
  // what the board is now: its time, each wire (who drives what, what it reads as, its contention), the contention noted
  Board.prototype.state = function () {
    return { seconds: +this.t.toFixed(9), delay: this.delay, slices: Math.round(this.t / this.delay), events: this.events,
      wires: this.wires.map(w => ({ name: w.name, pull: w.pull === null ? 'none' : w.pull ? 'up' : 'down', level: reads(w.out, -1, w.pull, w.seen[0] === null ? 0 : w.seen[0]),
        pins: w.ends.map((e, i) => ({ pin: e.chip.name + '.P' + e.pin, drives: w.out[i] })), contention: w.clash ? { who: w.clash.who, since: +w.clash.from.toFixed(9) } : undefined })),
      contention: this.contention.slice(0, 50).map(c => ({ wire: c.wire, who: c.who, from: +c.from.toFixed(9), to: +c.to.toFixed(9), seconds: +(c.to - c.from).toPrecision(4) })), contentionCount: this.contention.length + (this.contentionMore | 0) };
  };

  // a wire's trace read as async serial, 8N1, idle high: [{ t (seconds, the start bit's edge), byte, from (the chip that
  // drove the start bit; '(several)' when more than one did), bad: true when the stop bit read low }]
  Board.prototype.uart = function (wire, baud) {
    const w = this.wires.find(x => x.name.toLowerCase() === String(wire).toLowerCase()); if (!w) return null;
    const L = w.log, bit = 1 / (baud || 115200), out = [], idle = w.pull === null ? 0 : w.pull; let i = 0, prev = idle, k0 = 0;
    const at = t => { while (k0 + 3 < L.length && L[k0 + 3] <= t) k0 += 3; while (k0 > 0 && L[k0] > t) k0 -= 3; return L.length && L[k0] <= t ? L[k0 + 1] : idle; };
    while (i < L.length) { const t = L[i], lv = L[i + 1], who = L[i + 2]; i += 3; if (!(prev === 1 && lv === 0)) { prev = lv; continue; }
      const tEnd = t + 9.5 * bit; if (tEnd > this.t) break;        // (a byte still on its way when the run stopped: next time)
      let b = 0; for (let k = 0; k < 8; k++) b |= at(t + (1.5 + k) * bit) << k; const stop = at(tEnd);
      const o = { t, byte: b, from: who >= 0 ? w.ends[who].chip.name : who === -2 ? '(several)' : '?' }; if (!stop) o.bad = true; out.push(o);
      while (i < L.length && L[i] <= tEnd) i += 3; prev = stop; }
    return out;
  };
  // the same, as it reads: one entry a run of bytes from one chip - { from, at_ms, text, bytes, bad }
  Board.prototype.said = function (wire, baud) {
    const u = this.uart(wire, baud); if (!u) return null; const out = []; let cur = null;
    for (const x of u) { if (!cur || cur.from !== x.from || cur.bytes.length >= 256) out.push(cur = { from: x.from, at_ms: +(x.t * 1e3).toFixed(4), text: '', bytes: [] });
      cur.bytes.push(x.byte); cur.text += x.byte >= 32 && x.byte < 127 ? String.fromCharCode(x.byte) : x.byte === 10 ? '\\n' : x.byte === 13 ? '\\r' : '.'; if (x.bad) cur.bad = (cur.bad | 0) + 1; }
    return out;
  };

  const api = { parse, Board, reads, usedDefines };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.VBoard = api;
})(typeof self !== 'undefined' ? self : this);
