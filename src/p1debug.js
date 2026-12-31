// ─────────────────────────────────────────────────────────────────────────────
//  THE DEBUGGER FOR A REAL P1 (v226). Chip, 28 Nov 2026: "develop a P1 debugger that runs on the silicon" - "The
//  interpreter is in ROM. Do you think you can fake a critical part of it, while relying on the rest to run most
//  bytecodes?"
//
//  How it works. The person's program is compiled as the child of a WRAPPER object made here (tools/p1dbg-wrapper.spin,
//  carried in src/p1dbg-image.js). The wrapper holds a copy of the ROM's Spin interpreter with twelve longs changed -
//  THE DEBUG INTERPRETER - and puts every Spin cog onto it: cog 0 by COGINIT, the others because the copy's COGNEW /
//  COGINIT bytecode starts the copy, not the ROM. The change: bytecode $3C, which Spin never makes, is a TRAP. A
//  breakpoint is $3C written over the first byte of a statement; the cog that reaches it writes where it is into its
//  SLOT (32 bytes a cog: pcurr, dcurr, dbase, vbase, pbase, and a "go" long) and waits there until the go long holds
//  $100 + the bytecode that belongs in that place, then runs that bytecode and carries on. Nothing is lifted to pass a
//  breakpoint, and the other cogs run on meanwhile.
//  A second thing in the wrapper is THE KERNEL: one PASM cog on the Prop Plug's pins that reads and writes hub memory
//  for the app, tells it when a cog stops, sends on what the program prints, and samples the pins (a small logic
//  analyser). The protocol is text: STX, a letter, hex, CR -> STX, text, LF (the list is in the wrapper's source).
//  P30 is wired-OR between the cogs, so a serial driver of the program's own that idles P30 high would hold the line
//  against the kernel: a serial object of the usual shape (FullDuplexSerial, Parallax Serial Terminal and their like)
//  is given two small methods here that pass its bytes through the kernel when it is started on P31 / P30.
//
//  P1Debug.build(...)   the sources to compile: the wrapper as the top file, the program's files (serial objects shimmed)
//  P1Debug.Session      a debugging session over a byte link: breakpoints, stops, go, step / over / out, pause,
//                       memory, names' values, the pins. It knows nothing of the page: src/p1debug-ui.js is that.
// ─────────────────────────────────────────────────────────────────────────────
const P1Debug = (() => {
  const IMG = typeof P1DBG_IMAGE !== 'undefined' ? P1DBG_IMAGE : (typeof require !== 'undefined' ? require('./p1dbg-image.js') : null);
  const WRAP = '_p1debug_.spin';
  // (v259-pre6) A SPIN BYTECODE'S LENGTH: b, the bytes; a, where it starts -> where the next one starts. A trap may stand only on a
  // bytecode's first byte: $3C over an operand would change what the program does (checked against the interpreter's own
  // fetches over many programs: tests/p1-bytecode-checks.js)
  function nextCode(b, a) {
    const c = b[a++], addr = x => x + (b[x] & 0x80 ? 2 : 1), using = x => ((b[x] & 0x7B) === 0x02 ? addr(x + 1) : x + 1);
    if (c < 0x40) {
      if (c === 4 || (c >= 8 && c <= 11) || c === 13 || c === 14) return addr(a);      // the jumps, CASE's
      if (c === 5) return a + 1; if (c === 6 || c === 7) return a + 2;                 // calls
      if (c === 0x26) return using(a);                                                // SPR[] op=
      if (c === 0x37) return a + 1; if (c >= 0x38 && c <= 0x3B) return a + c - 0x37;    // constants
      if (c >= 0x3D && c <= 0x3F) return (b[a] >> 5 & 3) === 2 ? using(a + 1) : a + 1; // a register
      return a;
    }
    if (c < 0x80) return (c & 3) === 2 ? using(a) : a;                                // a long of VAR or a local, the short way
    if (c >= 0xE0) return a;                                                         // the operators
    if (c >> 2 & 3) a = addr(a);
    return (c & 3) === 2 ? using(a) : a;
  }
  const base = n => String(n).toLowerCase().replace(/\\/g, '/').split('/').pop().replace(/\.spin$/, '');
  const hex = (v, n) => (v >>> 0).toString(16).toUpperCase().padStart(n, '0');
  // (v230: the wire's numbers - a request's are sent the high byte first, an answer's come the low byte first)
  const be32 = v => [v >>> 24, v >> 16 & 255, v >> 8 & 255, v & 255], le32 = (b, i) => (b[i] | b[i + 1] << 8 | b[i + 2] << 16 | b[i + 3] << 24) >>> 0;
  const cog7 = c => { if (!(c >= 0 && c <= 6)) throw new Error('Cog 7 is the debugger\'s own cog: it cannot be stopped, stepped or read.'); return c; };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const noComment = l => l.replace(/'.*$/, '').replace(/\{[^}]*\}/g, ' ');

  // the rate the kernel talks at, by the clock the program asks for (an idle look takes the kernel up to ~100 clocks,
  // and a bit must be several of those). An RC clock is not known well enough to work a bit time out: the kernel
  // measures one, from "U"s the app sends (auto: true). RCSLOW is too slow for any of it.
  function linkFor(binary) {
    const clkfreq = (binary[0] | binary[1] << 8 | binary[2] << 16 | binary[3] << 24) >>> 0, sel = binary[4] & 7;
    if (sel === 1 || clkfreq < 1_000_000) return { error: 'The debugger needs a faster clock than this program asks for (RCSLOW, or under 1 MHz): its part of the program could not keep up a serial line.' };
    return { clkfreq, auto: sel < 2, baud: clkfreq >= 40_000_000 ? 115200 : clkfreq >= 10_000_000 ? 19200 : clkfreq >= 4_000_000 ? 9600 : 2400 };
  }
  const baudForText = text => { // before compiling: by the constants' look (the binary settles it after)
    return 115200; };

  // ── a serial object's two methods through the kernel ──
  // A file with PUB start(rxpin, txpin, mode, baudrate) [or StartRxTx], PUB tx(c) [or Char] and PUB rxcheck is taken
  // for a serial object of the usual shape. Those methods are renamed where they stand (so the file's lines stay
  // where they were) and new ones of the old names are added at the end: started on P31 / P30 they use the kernel's
  // rings (dbg_io, at hub $0020 - the wrapper's first data), on other pins they call the renamed ones.
  const IO = 0x20, CAP = (IMG && IMG.cap && IMG.cap.plain) || 140, CAPP = (IMG && IMG.cap && IMG.cap.pasm) || 36;
  // (v230-pre3) THE CAPTURE'S SAMPLES ARE IN HUB MEMORY, as many as the person chooses for a download: 200 if they say nothing, 10 at the least,
  // and no more than the P1's memory holds beside the program (the app cuts the number to that, and says so). FAST: under so many clocks a sample
  // the kernel keeps them in its own cog (CAP / CAPP of them: what the cog has room for) - a hub write may take 23 clocks.
  const KNOCK = 3;      // (v230-pre5) the $FF bytes in front of a request: on the simulated chip one is nearly enough and two always are (tests/p1-duplex.js); three for the board
  const SAMPLES = 200, SAMPLES_MIN = 10, FAST = 44, ROOM = 254, clampSamples = n => Math.max(SAMPLES_MIN, Math.min(8000, Math.round(+n) || SAMPLES));                           // (the kernel's capture: as many samples as its cog has room for)
  function shim(text) {
    const lines = text.split(/\r?\n/), pub = {};
    for (let i = 0; i < lines.length; i++) { const m = /^(pub|pri)\s+(\w+)\s*(\(([^)]*)\))?/i.exec(noComment(lines[i])); if (m) pub[m[2].toLowerCase()] = { i, kw: m[1].toUpperCase(), name: m[2], n: m[4] ? m[4].split(',').length : 0 }; }
    const start = pub.startrxtx && pub.startrxtx.n === 4 ? pub.startrxtx : pub.start && pub.start.n === 4 ? pub.start : null;
    const tx = pub.tx && pub.tx.n === 1 ? pub.tx : pub.char && pub.char.n === 1 ? pub.char : null, rxc = pub.rxcheck && pub.rxcheck.n === 0 ? pub.rxcheck : null;
    if (!start || !tx || !rxc || /\bdbg_x_/i.test(text)) return null;
    const ren = p => { lines[p.i] = lines[p.i].replace(new RegExp('^((?:pub|pri)\\s+)' + p.name + '\\b', 'i'), '$1dbg_x_' + p.name); };
    const stop = pub.stop && pub.stop.n === 0 ? pub.stop : null, cnt = pub.rxcount && pub.rxcount.n === 0 ? pub.rxcount : null;
    for (const p of [start, tx, rxc, stop, cnt]) if (p) ren(p);
    const add = ['', 'VAR', '  long dbg_x_on', '',
      `${start.kw} ${start.name}(dbg_a, dbg_b, dbg_c, dbg_d)`, '  if dbg_a == 31 and dbg_b == 30', '    dbg_x_on := true', '    return true', '  dbg_x_on := false', `  return dbg_x_${start.name}(dbg_a, dbg_b, dbg_c, dbg_d)`, '',
      `${tx.kw} ${tx.name}(dbg_a) | dbg_h`, '  ifnot dbg_x_on', `    return dbg_x_${tx.name}(dbg_a)`, '  dbg_a &= $FF', '  if dbg_a == 2 or dbg_a == 16', `    dbg_h := long[${IO}]`, `    repeat while ((dbg_h + 1) & 127) == long[${IO + 4}]`, `    byte[${IO + 16}][dbg_h] := 16`, `    long[${IO}] := (dbg_h + 1) & 127`, '    dbg_a ^= $40',      // (v230-pre5) THE TEXT IS MARKED: a 2 (STX) or a 16 goes as 16 and the byte with bit 6 turned, so that an STX on the line is a frame's start and nothing else
      `  dbg_h := long[${IO}]`, `  repeat while ((dbg_h + 1) & 127) == long[${IO + 4}]`, `  byte[${IO + 16}][dbg_h] := dbg_a`, `  long[${IO}] := (dbg_h + 1) & 127`, '',
      `${rxc.kw} ${rxc.name} : dbg_b | dbg_t`, '  ifnot dbg_x_on', `    return dbg_x_${rxc.name}`, '  dbg_b := -1', `  dbg_t := long[${IO + 12}]`, `  if dbg_t <> long[${IO + 8}]`, `    dbg_b := byte[${IO + 144}][dbg_t]`, `    long[${IO + 12}] := (dbg_t + 1) & 63`, ''];
    if (stop) add.push(`${stop.kw} ${stop.name}`, '  ifnot dbg_x_on', `    return dbg_x_${stop.name}`, '  dbg_x_on := false', '');
    if (cnt) add.push(`${cnt.kw} ${cnt.name}`, '  ifnot dbg_x_on', `    return dbg_x_${cnt.name}`, `  return (long[${IO + 8}] - long[${IO + 12}]) & 63`, '');
    return { text: lines.concat(add).join('\r\n'), lines: lines.length };
  }

  // ── the sources of a debug build ──
  // topName, sources { name: bytes } as the compiler would get them (the program's top file and what it pulls in)
  // -> { top, sources, shims: { name: lines kept }, first } or { error }
  // (the wrapper's source has parts for the PASM monitor between '#if pasm [ '#else ] '#end lines)
  const parts = (text, on) => { const out = []; let keep = true; for (const l of text.split(/\r?\n/)) { const m = /^'#(if|else|end)\b\s*(\w*)/.exec(l); if (!m) { if (keep) out.push(l); } else keep = m[1] === 'end' ? true : m[1] === 'if' ? !!on[m[2]] : !keep; } return out.join('\n'); };
  function build(topName, sources, { baud = 115200, pasm = false, samples = SAMPLES } = {}) {      // (samples: the longs of the capture's buffer in hub memory - v230)
    if (!IMG) return { error: 'The debug interpreter is not in this build.' };
    // (a file from the Propeller Tool can be UTF-16 with a byte-order mark; it goes back to the compiler the same way)
    const dec = b => typeof b === 'string' ? b : b[0] === 0xFF && b[1] === 0xFE ? new TextDecoder('utf-16le').decode(b.subarray(2)) : new TextDecoder('latin1').decode(b);
    const enc = s => { let wide = false; for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) > 255) { wide = true; break; }
      const b = new Uint8Array(wide ? s.length * 2 + 2 : s.length); if (wide) { b[0] = 0xFF; b[1] = 0xFE; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); b[2 + i * 2] = c & 255; b[3 + i * 2] = c >> 8; } } else for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };
    const topText = dec(sources[topName]), lines = topText.split(/\r?\n/);
    // the first PUB: where the program starts; its parameters are given zeros
    let first = null, block = 'con'; const has = {};
    for (const raw of lines) {
      const l = noComment(raw), b = /^(con|var|obj|pub|pri|dat)\b/i.exec(l); if (b) block = b[1].toLowerCase();
      if (block === 'pub' && b && !first) { const m = /^pub\s+(\w+)\s*(\(([^)]*)\))?/i.exec(l); if (m) first = { name: m[1], n: m[3] ? m[3].split(',').length : 0 }; }
      if (block === 'con') for (const k of ['_clkmode', '_xinfreq', '_clkfreq', '_stack', '_free']) if (new RegExp('(^|[\\s,])' + k + '\\s*=', 'i').test(l.replace(/^con\b/i, ' '))) has[k] = true;
    }
    if (!first) return { error: 'There is no PUB method in ' + topName + ' to start at.' };
    const user = topName.replace(/\.spin$/i, '');
    const cons = Object.keys(has).map(k => `  ${k} = u#${k}`).join('\n');
    const longs = [], bytes = [], W = IMG.interp, R = IMG.run;
    // the loader's table (see the wrapper): the interpreter's registers 42..$1E7 in stretches, from the ROM or from here
    const BLK = 42, differs = new Set(IMG.diff), own = new Map(), L = t => longs.push('              long    ' + t), H = w => '$' + hex(w >>> 0, 8);
    for (const r of IMG.diff) own.set(r, W[r]); own.set(0x0AA, 0x5C680067);      // ((v232) in both builds: the plain one's dbg_ciplain says when no cog was free)      // (if_z jmp #$067: a COGINIT goes by way of dbg_ci)
    own.set(0x1E6, 0x200);                                                                  // (the last loop's step; the interpreter does not use this register)
    const named = { 0x06D: 'dbg_ihb', 0x072: 'dbg_ira' };
    longs.push('dbg_idesc');
    for (let r = BLK; r <= 0x1E7;) {
      const mine = own.has(r); let n = 1; while (r + n <= 0x1E7 && own.has(r + n) === mine) n++;
      L(H(n | r << 9 | (mine ? 0 : 1 << 18)));
      if (mine) for (let k = r; k < r + n; k++) { if (named[k]) longs.push(named[k].padEnd(14) + 'long    0'); else L(H(own.get(k))); }
      r += n;
    }
    L(H(8 | 0x1E8 << 9)); longs.push('dbg_iptr      long    0'); L([BLK, W[0x1EA], 0x08BC0000 | 0x1E8, 0x80BC0000 | 0x1EB << 9 | 0x1E6, 0x80FC0000 | 0x1E8 << 9 | 4, 0xE4FC0000 | 0x1E9 << 9 | 0x1EB, 0x5C7C0000].map(H).join(', '));
    L('0');
    longs.push('dbg_iblk'); for (let i = 0; i < BLK; i += 8) L(W.slice(i, Math.min(BLK, i + 8)).map(H).join(', '));
    longs.push('dbg_itab      byte    ' + IMG.rot.join(', '));
    for (let i = 0; i < R.length; i += 16) bytes.push('        byte    ' + R.slice(i, i + 16).map(b => '$' + hex(b, 2)).join(', '));
    const fill = { samples: String(clampSamples(samples)), user, cons, first: first.name, args: first.n ? '(' + Array(first.n).fill('0').join(', ') + ')' : '', baud: String(baud), bytes: bytes.join('\n'), loader: longs.join('\n') };
    const wrap = parts(IMG.wrapper, { pasm }).replace(/\$\{(\w+)\}/g, (m, k) => fill[k] !== undefined ? fill[k] : m);
    const out = { [WRAP]: enc(wrap.replace(/\r?\n/g, '\r\n')) }, shims = {}, shimNames = [];
    for (const [name, b] of Object.entries(sources)) {
      if (base(name) === base(WRAP)) return { error: 'A file of the program has the debugger\'s own name.' };
      const s = /\.spin$/i.test(name) && name !== topName ? shim(dec(b)) : null;
      if (s) { out[name] = enc(s.text); shims[base(name)] = s.lines; shimNames.push(name.replace(/\.spin$/i, '')); } else out[name] = b;
    }
    return { top: WRAP, sources: out, shims, shimNames, first: first.name, samples: clampSamples(samples) };
  }

  // The kernel's image is not in the compiled program: it is PARKED in the download beyond the program's variables,
  // in what will be the stack's space - 128 bytes up (the wrapper's own start-up needs a little stack), its
  // parameters first (the first is how many longs the kernel is to clear once it has loaded: itself and them).
  // The ROM's loader takes all the longs it is sent, clears the rest, and writes the stack's two first longs below
  // dbase. So the kernel costs the program no memory.  finish(compiled binary, its map, { pasm }) -> { binary } | { error }
  function finish(binary, map, { pasm = false } = {}) {
    const kern = IMG.kern[pasm ? 'pasm' : 'plain'], N = pasm ? 12 : 10, w = a => binary[a] | binary[a + 1] << 8;
    const e = map.dat.find(x => x[4].toLowerCase() === 'dbg_kpar'); if (!e) return { error: 'The debugger\'s part is not in this build.' };
    const par = (w(10) + 128 + 3) & ~3, ka = par + N * 4, end = ka + kern.length;
    if (end > 0x8000) return { error: `The program with the debugger does not fit: it needs ${(end - 0x8000).toLocaleString()} bytes more than the P1's 32 KB.`, over: end - 0x8000 };      // (over: by how much - the capture's samples can be cut by that, four bytes each)
    let sum = 0; for (const b of binary) sum += b; const C = (256 - (sum & 255)) & 255;        // (what the loader's two stack longs add to the checksum)
    const out = new Uint8Array(end); out.set(binary); out.set(kern, ka);
    const put = (a, v) => { out[a] = v & 255; out[a + 1] = v >> 8 & 255; out[a + 2] = v >> 16 & 255; out[a + 3] = v >>> 24; };
    put(par, N + kern.length / 4); put(e[0], par);
    out[5] = 0; sum = C; for (const b of out) sum += b; out[5] = (256 - (sum & 255)) & 255;
    return { binary: out, parked: end - binary.length, free: 0x8000 - end };      // (free: what is left above the parked kernel - room for that many more bytes of samples, and the program's stack)
  }

  // ── PASM under the monitor ──
  // The monitor is 15 longs at the top of a PASM cog ($1E1..$1EF: 4 that run once as the cog starts, then the wrapper's dbg_mon): MON its entry, then the registers below.
  const MON = 0x1E5, MRA = MON + 6, MRB = MON + 7, MZERO = MON + 8, MBP = MON + 9, MCP = MON + 10;
  const u32 = v => v >>> 0;
  const PI = {                                           // instructions the app hands the monitor
    rd: r => u32(0x083C0000 | r << 9 | MBP),             //   wrlong r, box     (the register's value comes out)
    wr: r => u32(0x08BC0000 | r << 9 | MBP),             //   rdlong r, box     (the box's value goes in)
    jmp: a => u32(0x5C7C0000 | a),
    movs: (r, v) => u32(0x50FC0000 | r << 9 | v),
    brk: u32(0x5CFC0000 | MRA << 9 | MON),               //   jmpret dbg_mra, #dbg_mon: a breakpoint
    ifc: u32(0x08300000 | MCP << 9 | MBP),               //   if_c wrlong (not 0), box
    ifz: u32(0x08280000 | MCP << 9 | MBP),               //   if_z wrlong (not 0), box
  };
  const MNEM = new Set('abs absneg add addabs adds addsx addx and andn call clkset cmp cmps cmpsub cmpsx cmpx cogid coginit cogstop djnz hubop jmp jmpret lockclr locknew lockret lockset max maxs min mins mov movd movi movs muxc muxnc muxnz muxz neg negc negnc negnz negz nop or rcl rcr rdbyte rdlong rdword ret rev rol ror sar shl shr sub subabs subs subsx subx sumc sumnc sumnz sumz test testn tjnz tjz waitcnt waitpeq waitpne waitvid wrbyte wrlong wrword xor'.split(' '));
  // what a DAT line is: { kind: 'ins' | 'data' | 'res' | 'org' | 'fit' | '', arg (the rest of the line) }
  // (v269-pre1; Chip, 31 Dec 2026: "In the cog register map, can bytes and words be given individual shimmer effects, within the 32-bit hex values? In
  // the case of \"k\", the lower 2 digits of register $005 would shimmer, and for \"kk\", the next two digits up would shimmer.") HOW MANY BYTES A P1 DAT
  // LINE OF DATA IS: its BYTE / WORD / LONG elements - a string its letters, x[n] n of them, an element's own size where it names one. 0: not data.
  function dataBytes(text) { const m = /^\s*(?:dat\s+)?(?::?[A-Za-z_]\w*\s+)?(long|word|byte)\b(.*)$/i.exec(String(text || '').replace(/\{[^}]*\}/g, ' ')); if (!m) return 0;
    const sz = w => /^long$/i.test(w) ? 4 : /^word$/i.test(w) ? 2 : 1, base = sz(m[1]), els = []; let cur = '', q = false;
    for (const ch of m[2]) { if (ch === '"') q = !q; if (ch === "'" && !q) break; if (ch === ',' && !q) { els.push(cur); cur = ''; } else cur += ch; } els.push(cur);
    let n = 0; for (let e of els) { e = e.trim(); if (!e) continue; let s = base; const o = /^(long|word|byte)\b\s*(.*)$/i.exec(e); if (o) { s = sz(o[1]); e = o[2]; }
      const str = /^"((?:[^"])*)"$/.exec(e), rep = /\[\s*(\d+)\s*\]\s*$/.exec(e); n += s * (str ? Math.max(1, str[1].length) : rep ? Math.max(1, +rep[1]) : 1); }
    return n; }
  function datLine(text) {
    let l = noComment(text).trim(); if (/^dat\b/i.test(l)) l = l.slice(3).trim();
    const t = l.split(/\s+/).filter(Boolean); if (!t.length) return { kind: '' };
    const is = w => { w = w.toLowerCase(); return w === 'org' ? 'org' : w === 'fit' ? 'fit' : w === 'res' ? 'res' : w === 'long' || w === 'word' || w === 'byte' ? 'data' : MNEM.has(w) || /^if_\w+$/.test(w) ? 'ins' : null; };
    let i = 0; if (!is(t[0])) i = 1; if (i >= t.length) return { kind: '' };
    return { kind: is(t[i]) || '', arg: t.slice(i + 1).join(' ') };
  }
  // the PASM programs of a build: each stretch of DAT lines from an ORG (or the DAT's start) to the next ->
  //   [{ hub, file, lines: [{ line, cog, hub, kind, label }], top (the register after its last), ok, why,
  //      at: Map(cog address -> line entry, instructions only), written: Set(cog addresses the program itself writes to) }]
  function pasmImages(map, bin, source, skip) {
    const out = [], end = {};
    for (const ob of map.objects) { const sy = map.syms[ob.file]; let e = ob.base + ob.size; if (sy) for (const m of sy.methods) e = Math.min(e, ob.base + m.at); if (end[ob.file] === undefined) end[ob.file] = e; }
    let cur = null, lastFile = -1, text = null;
    const close = () => { if (cur && cur.lines.some(x => x.kind === 'ins')) out.push(cur); cur = null; };
    map.dat.forEach((e, k) => {
      const [hub, cogB, fi, line, label] = e; if (fi !== lastFile) { close(); lastFile = fi; const t = source(map.files[fi]); text = t ? t.split(/\r?\n/) : null; }
      if (!text || skip(fi, line)) { close(); return; }
      const d = datLine(text[line - 1] || '');
      if (d.kind === 'org') { const more = cur && d.arg && !/^\$?0+$/.test(d.arg.trim()); if (more) cur.multi = true; else close(); return; }      // (an ORG to another place: more of the same program)
      if (d.kind === 'fit' || d.kind === '') return;
      const nx = map.dat[k + 1], same = nx && nx[2] === fi, nextHub = same ? nx[0] : end[fi];
      // (v268-pre14) a WORD or LONG line is aligned too, and a RES: the map gives each line's place before the fill (a long after three bytes stood a register early)
      const dm = d.kind === 'data' ? /^\s*(?:dat\s+)?(?::?\w+\s+)?(long|word|byte)\b/i.exec(text[line - 1] || '') : null, al = d.kind === 'ins' || d.kind === 'res' ? 4 : dm && /^long$/i.test(dm[1]) ? 4 : dm && /^word$/i.test(dm[1]) ? 2 : 1;
      const cog = (cogB + al - 1 & ~(al - 1)) >> 2, h = hub + al - 1 & ~(al - 1);
      if (!cur) { if (cog !== 0) return; cur = { hub: h, file: fi, lines: [], top: 0, at: new Map(), written: new Set() }; }
      const size = d.kind === 'res' ? (same && nx[1] > cogB ? nx[1] - cogB : 4 * (parseInt(d.arg) || 1)) : d.kind === 'ins' ? 4 : Math.max(1, (nextHub || hub + 4) - hub);
      const cogA = cogB + al - 1 & ~(al - 1), db = d.kind === 'data' ? dataBytes(text[line - 1] || '') : 0;      // (v269-pre1: where in its register a line of data begins, and how many bytes it is)
      const L = { line, cog, hub: h, kind: d.kind, label: label || '', longs: Math.max(1, (size + 3) >> 2), boff: cogA & 3, bytes: db > 0 ? db : 0 }; cur.lines.push(L); if (d.kind === 'ins') cur.at.set(cog, L);
      cur.top = Math.max(cur.top, (cogB + size + 3) >> 2); if (d.kind !== 'res') cur.itop = Math.max(cur.itop || 0, (cogB + size + 3) >> 2);      // (itop: past its last instruction or data; top: past its last RES too)
    });
    close();
    for (const im of out) {
      // (written: instructions the program itself writes to. rets: those of them that are a RET written only by CALLs -
      // address -> the places its CALLs return to)
      const by = new Map();
      for (const L of im.lines) if (L.kind === 'ins') { const w = u32(bin[L.hub] | bin[L.hub + 1] << 8 | bin[L.hub + 2] << 16 | bin[L.hub + 3] << 24); L.w = w; if ((w >>> 18 & 15) && (w >>> 23 & 1)) { const d = w >>> 9 & 0x1FF; if (im.at.has(d)) { im.written.add(d); if (!by.has(d)) by.set(d, []); by.get(d).push(L); } } }
      im.rets = new Map();
      im.waits = im.lines.filter(L => L.kind === 'ins' && L.w >>> 26 === 0x3E && (L.w >>> 18 & 15) && !im.written.has(L.cog)).map(L => L.cog);      // its WAITCNTs
      for (const [d, ws] of by) { const w = im.at.get(d).w; if (w >>> 26 === 0x17 && (w >>> 22 & 1) && ws.every(L => L.w >>> 26 === 0x17) && ws.every(L => im.at.has(L.cog + 1) && !im.written.has(L.cog + 1))) im.rets.set(d, ws.map(L => L.cog + 1)); }
      // (the monitor proper is the top 11 registers; the 4 below it run once as the cog starts, where a program may have RES registers - not code or data)
      im.ok = !im.multi && im.top <= MON && (im.itop || 0) <= MON - 4 && (im.hub & 3) === 0;
      im.why = im.ok ? '' : im.multi ? 'it has more than one ORG block' : (im.hub & 3) ? 'it does not begin on a long' : (im.top > MON ? 'it leaves ' + Math.max(0, 0x1F0 - im.top) + ' registers free at the top, and the monitor needs 11' : 'its code and data reach register $' + hex((im.itop || 1) - 1, 3) + ', and the 4 registers below the monitor ($1E1..$1E4) may hold only RES');
    }
    return out;
  }

  // ── a session ──
  // o: { binary, map (the debug build's), shims, write(Uint8Array) -> Promise, text(bytes) (what the program printed),
  //      changed() (stops came or went), log(text) }
  class Session {
    constructor(o) {
      this.o = o; this.bin = o.binary; this.map = o.map; this.link = linkFor(o.binary);
      const lab = n => { const d = this.map.dat.find(e => e[4] && e[4].toLowerCase() === n); return d ? d[0] : -1; };
      this.slots = lab('dbg_slots'); this.io = lab('dbg_io'); this.begin = lab('dbg_begin'); this.failAt = lab('dbg_fail');      // ((v232) dbg_fail: not 0 once a COGNEW of the program found no cog free)
      this.wrapFile = this.map.files.findIndex(f => base(f) === base(WRAP));
      if (this.slots < 0 || this.begin < 0 || this.io !== IO || this.wrapFile < 0) throw new Error('The debug build is not laid out as expected.');
      // the statements a breakpoint can stand on: every Spin statement of the program's own files (not the wrapper's,
      // not the lines added to a serial object), by address; several lines can begin at one address (the last is it)
      this.stmts = new Map();
      for (const [a, fi, line] of this.map.spin) { if (fi === this.wrapFile) continue; const keep = (o.shims || {})[base(this.map.files[fi])]; if (keep !== undefined && line > keep) continue; this.stmts.set(a, { a, file: fi, line }); }
      this.objs = this.map.objects.slice().sort((x, y) => x.base - y.base);
      this.methods = [];                                   // { from, to, obj, file, at, line, locals, first (its first statement) }
      for (const ob of this.objs) { const sy = this.map.syms[ob.file]; if (!sy) continue; const ms = sy.methods.slice().sort((x, y) => x.at - y.at);
        ms.forEach((m, i) => this.methods.push({ from: ob.base + m.at, to: i + 1 < ms.length ? ob.base + ms[i + 1].at : ob.base + ob.size, obj: ob, file: ob.file, line: m.line, locals: m.locals })); }
      for (const m of this.methods) { m.stmts = [...this.stmts.keys()].filter(a => a >= m.from && a < m.to).sort((x, y) => x - y); m.first = m.stmts[0]; }
      this.user = new Set();                               // addresses with a breakpoint of the person's
      this.userCogs = new Map();                           // (v228-pre2) address -> the cogs its breakpoint stops, a mask (every address of `user` has one; $FF = all)
      this.userRules = new Map();                          // (v228-pre4) address -> its breakpoint's rule { every, when, n: the passes counted } (src/bpcond.js); a PASM one's is in its puser entry
      this.temp = new Set();                               // addresses planted for a step or a pause
      this.planted = new Set();                            // what holds $3C in the chip now
      this.stopped = new Map();                            // cog -> { cog, pcurr, at, dcurr, dbase, vbase, pbase, file, line, frames }
      this.step = null;                                    // { cog, kind, accept(stop) }
      this.mem = new Uint8Array(65536); this.have = new Uint8Array(65536); this.gen = 0;
      this.fr = null; this.pending = null; this.lastDone = null; this.opq = []; this.sending = false; this.pumping = false; this.events = Promise.resolve();
      this.seen = new Map();                               // cog -> its last stop (its outermost frame stays where it is while the cog lives)
      // PASM cogs under the monitor (o.pasm, and a build that has it): cog -> { cog, pasm, image, pc, file, line, planted: Map(address -> the instruction there), temp: Set }
      this.pslots = lab('dbg_pslots'); this.ptab = lab('dbg_ptab'); this.pasm = !!o.pasm && this.pslots >= 0 && this.ptab >= 0; this.capN = clampSamples(o.samples);
      this.images = this.pasm ? pasmImages(this.map, this.bin, f => this.o.source ? this.o.source(f) : null, (fi, line) => { if (fi === this.wrapFile) return true; const keep = (o.shims || {})[base(this.map.files[fi])]; return keep !== undefined && line > keep; }) : [];
      this.pcogs = new Map(); this.pstopped = new Map(); this.puser = []; this.pwant = []; this.watchNames = null; this.pgoneAt = [0, 0, 0, 0, 0, 0, 0, 0];
      this.lastAsk = 0; this.pnote = ''; if (this.pasm) this.pinger = setInterval(() => { this._pping().catch(() => {}); }, o.ping || 2000);
      this.rxN = 0; this.goneAt = [0, 0, 0, 0, 0, 0, 0, 0]; this.going = new Set(); this.closed = false; this.retries = 0; this.asked = 0; this.alive = false;
    }
    // ── the wire (v230): RAW BYTES BOTH WAYS, AND ALL THERE IS TO ASK IN ONE REQUEST ──
    // (Chip, 1 Dec 2026: "all serial comms on the P1 debugger need to use massed requests in raw binary, with massed responses in raw
    // binary, whenever it's advantageous to do so. Remember that 115k baud serial and 16ms turnaround is our biggest bottleneck".)
    // A turn of the line costs some 16 ms through a USB adapter - as much as 180 bytes. So nothing here is a request of its own:
    // every thing wanted of the kernel is a PIECE (op) - a few raw bytes, and how many bytes it answers - put in a queue; whenever
    // the line is free ALL the pieces waiting go out as ONE request (as many as fit the kernel's room), and their answers come back
    // in one run, taken by their counts. Pieces asked for together (Promise.all), or while an answer is on its way, share a turn.
    // The format is in tools/p1dbg-kernel.spin. A request that gets no answer goes again WITH THE SAME MARK: the kernel does
    // nothing of it a second time (no cog sent on twice, no instruction run twice), reads again, and ends its answer with CR.
    static listLen(lo, hi) { const m = lo | hi << 8; let n = 0; for (let c = 0; c < 7; c++) n += (m >> c & 1) * 10 + (m >> (7 + c) & 1) * 2; return n; }
    _fopen(F) { F.i = 0; F.out = []; F.all = []; this._fnext(F); return F; }
    _fnext(F) { for (;;) { if (F.i >= F.parts.length) { F.st = 'end'; return; } const b = F.parts[F.i]; F.buf = []; F.head = b === 'list'; F.need = F.head ? 2 : b; F.st = 'data'; if (F.need > 0) return; F.out.push(new Uint8Array(0)); F.i++; } }
    feed(bytes) {
      let text = null; const T = c => (text || (text = [])).push(c);
      for (const c of bytes) {
        const F = this.fr;
        if (!F) { if (c === 2) this.fr = { st: 'mark' }; else if (this.esc) { this.esc = false; T(c ^ 0x40); } else if (c === 16) this.esc = true; else T(c); continue; }      // (v230-pre5: the text is marked - 16, then a 2 or a 16 with bit 6 turned; a frame may come between the two)
        if (F.st === 'mark') {
          const p = this.pending, L = this.lastDone;
          if (c === 0x21) this.fr = this._fopen({ ev: true, parts: ['list'], tagC: c });                           // "!": a cog has stopped or gone on - THE LIST
          else if (p && c === p.tagC) this.fr = this._fopen({ p, parts: p.parts, tagC: c });                       // the answer to the request that is out
          else if (L && c === L.tagC) this.fr = this._fopen({ skip: true, parts: L.parts, tagC: c });              // the last request's answer again (it was sent twice): passed over
          else { this.fr = null; T(2); if (c === 2) this.fr = { st: 'mark' }; else T(c); }                        // not ours: the program's bytes
          continue;
        }
        F.all.push(c);
        if (F.st === 'data') {
          F.buf.push(c); if (F.buf.length < F.need) continue;
          if (F.head) { F.head = false; F.need += Session.listLen(F.buf[0], F.buf[1]); if (F.buf.length < F.need) continue; }
          F.out.push(Uint8Array.from(F.buf)); F.i++; this._fnext(F); continue;
        }
        this.fr = null;                                                                                           // its end: LF, or CR for a request done before
        if (c !== 10 && c !== 13) { T(2); T(F.tagC); for (const x of F.all) T(x); continue; }                      // not an answer after all: the program's bytes
        this.rxN++;
        if (F.ev) {
          this.alive = true; const body = F.out[0], n = this.rxN, skip = new Set(this.going);
          this.events = this.events.then(() => this._status(body, n, skip)).catch(e => this._log('event: ' + e.message));
          // the kernel hears nothing while it sends: a request that was on its way meanwhile is most likely lost, so it
          // goes again at once (the same mark: if the kernel did hear it, it does nothing twice)
          const q = this.pending; if (q && !q.hurried && !q.noHurry) { q.hurried = true; clearTimeout(q.timer); this.pending = null; q.fire(null); }
          continue;
        }
        if (F.skip || this.pending !== F.p) continue;
        const q = F.p; this.pending = null; this.lastDone = q; this.alive = true; clearTimeout(q.timer);
        q.ops.forEach((o, k) => { o.got = F.out[k]; if (o.onAck) { try { o.onAck(o.got); } catch (e) { this._log('ack: ' + e.message); } } });      // (onAck, here and now: an event in the same handful of bytes comes after this answer)
        q.fire(c === 13 ? 'again' : 'ok');
      }
      if (text) this.lastText = Date.now();
      if (text && this.o.text) this.o.text(new Uint8Array(text));
    }
    _log(t) { if (this.o.log) this.o.log(t); }
    // A PIECE: its bytes (see the kernel), how many bytes it answers (or 'list': THE LIST, which says its own length) -> its answer's
    // bytes (or what map makes of them). pre: looked at when it is about to be SENT (false: it is left out, and fails as BUSY - see
    // _pin); onAck: called as its answer arrives, before anything that came after it; act: it DOES something ('x': a PASM
    // instruction run - if the request had to be sent again, only the last such answer in it is the box as it is now, the others
    // fail as BUSY); last: nothing may follow it in its request (a capture: its samples lie where the request was); ms: what it
    // may take in the chip beyond its bytes.
    op(bytes, back = 0, o = {}) {
      if (this.closed) return Promise.reject(new Error('The debugging session is over.'));
      return new Promise((res, rej) => { this.opq.push({ bytes, back, res, rej, ms: o.ms || 0, pre: o.pre || null, onAck: o.onAck || null, act: o.act || null, last: !!o.last, tries: o.tries || 8, noHurry: !!o.noHurry, map: o.map || null }); if (!o.idle) this.lastAsk = Date.now(); this._pump(); });
    }
    _pump() { if (this.pumping || this.sending) return; this.pumping = true; queueMicrotask(() => { this.pumping = false; this._send(); }); }      // (a microtask on: what is asked for in the same breath goes together)
    async _send() {
      if (this.sending) return; this.sending = true;
      const over = () => new Error('The debugging session is over.'), len = o => o.back === 'list' ? 86 : o.back;
      try {
        while (this.opq.length) {
          if (this.closed) { for (const o of this.opq.splice(0)) o.rej(over()); break; }
          const ops = [], room = ROOM; let n = 0, back = 0, ms = 0;      // (a request's 256 bytes in hub memory: a count byte's worth, less the last piece 0)
          while (this.opq.length) {
            const o = this.opq[0]; if (ops.length && (n + o.bytes.length > room || back + len(o) > 480)) break;
            this.opq.shift(); if (o.pre && !o.pre()) { o.rej(new Error('BUSY')); continue; }
            ops.push(o); n += o.bytes.length; back += len(o); ms += o.ms; if (o.last) break;
          }
          if (!ops.length) continue;
          const bytes = new Uint8Array(n + 5), tagC = 97 + (this.tagN = ((this.tagN | 0) + 1) % 26);                // (a..z: never the last request's mark)
          bytes[0] = 2; bytes[1] = tagC; bytes[2] = n + 1; let at = 3, sum = n + 1; for (const o of ops) for (const b of o.bytes) { bytes[at++] = b & 255; sum += b & 255; } bytes[at++] = 0; bytes[at] = -sum & 255;
          // (v230-pre5) THE KNOCK: $FF bytes in front of every request, in the same write. The kernel cannot listen while it sends the program's text,
          // but a counter of its cog counts the falling edges on its line in: a $FF is one low bit and nine at rest, so the kernel, done with the
          // byte it was sending, finds the count not 0, stops the text and listens - passing over what is left of the $FFs - until the STX.
          const knocked = new Uint8Array(KNOCK + bytes.length); knocked.fill(0xFF, 0, KNOCK); knocked.set(bytes, KNOCK);
          const q = { ops, tagC, parts: ops.map(o => o.back), hurried: false, noHurry: ops.some(o => o.noHurry), fire: null, timer: 0 };
          const wait = (this.o.timeout || 90) + (ms + (n + 5 + KNOCK) * 11000 / this.link.baud + back * 10000 / this.link.baud) * (this.o.scale || 1);      // (scale: a simulated chip in the checks runs slower than time)
          const tries = Math.max(...ops.map(o => o.tries)); let r = null; this.turns = (this.turns | 0) + 1; this.bytesOut = (this.bytesOut | 0) + bytes.length;
          for (let t = 0; t < tries && r === null && !this.closed; t++) {
            this.asked++; if (t) this.retries++;
            const got = new Promise(res => { q.fire = res; q.timer = setTimeout(() => { if (this.pending === q) { this.pending = null; const F = this.fr; if (F && F.p === q) { this.fr = null; if (this.o.text) this.o.text(new Uint8Array([2, F.tagC, ...F.all])); } res(null); } }, wait * (t ? 1.5 : 1)); this.pending = q; });
            try { await this.o.write(knocked); } catch (e) { clearTimeout(q.timer); if (this.pending === q) this.pending = null; throw e; }
            r = await got;
          }
          if (r === null) { for (const o of ops) o.rej(this.closed ? over() : new Error('NOANSWER')); continue; }
          const lastX = r === 'again' ? ops.filter(o => o.act === 'x').pop() : null;
          for (const o of ops) { if (r === 'again' && o.act === 'x' && o !== lastX) { o.rej(new Error('BUSY')); continue; } try { o.res(o.map ? o.map(o.got, r === 'again') : o.got); } catch (e) { o.rej(e); } }
        }
      } catch (e) { for (const o of this.opq.splice(0)) o.rej(e); this._log('wire: ' + e.message); }
      finally { this.sending = false; if (this.opq.length) this._pump(); }
    }
    // a long written whole; a wait (some 12 ms at most) until a long is 0 -> true: it is
    long(a, v, o) { v >>>= 0; return this.op([2, a >> 8 & 255, a & 255, v >>> 24, v >> 16 & 255, v >> 8 & 255, v & 255], 0, o); }
    // a wait - n times some 12 ms at the most - until a long is 0 -> how many of the n waits were still to come when it was (n: at once, within the first; 0: it is not)
    zero(a, n = 1, o) { return this.op([8, a >> 8 & 255, a & 255, n], 1, { ms: 15 * n, ...o, map: b => b[0] }); }
    list(o) { return this.op([3], 'list', o); }
    // (v232) has a COGNEW / COGINIT of the program found no cog free? (the trap's dbg_cifail wrote its pc into dbg_fail)
    async cogFailed() { if (!(this.failAt >= 0)) return false; const b = await this.rd(this.failAt, 4); return !!(b[0] | b[1] | b[2] | b[3]); }
    async rd(a, n) { const recs = []; for (let d = 0; d < n; d += 255) recs.push([a + d, Math.min(255, n - d)]); const got = await this.rdMany(recs), out = new Uint8Array(n); let p = 0; for (const b of got) { out.set(b, p); p += b.length; } return out; }
    // SEVERAL PLACES, RAW BYTES BOTH WAYS (v229-pre5; v230: each place is a piece of three bytes - $80 + the address's high byte, its
    // low byte, the length - with no count before them, and they share their request with whatever else is waiting).
    // recs: [[addr, bytes <= 255], ...] -> a Uint8Array for each. RAM only (an address has 15 bits here).
    rdo(a, n, o) { return this.op([0x80 | a >> 8 & 0x7F, a & 255, n], n, o); }      // (one place of 255 bytes at most, with a piece's options)
    rdMany(recs) { return Promise.all(recs.map(([a, n]) => { if (a < 0 || a + n > 0x8000) return Promise.reject(new Error('only the P1\'s RAM ($0000..$7FFF) is read')); return this.op([0x80 | a >> 8, a & 255, n], n); })); }
    async wr(a, bytes) { const k = 120, w = []; for (let d = 0; d < bytes.length; d += k) { const part = [...bytes.slice(d, d + k)]; w.push(this.op([1, (a + d) >> 8 & 255, (a + d) & 255, part.length, ...part])); } await Promise.all(w); this._forget(a, bytes.length); }
    // (v226-pre11) CHANGING A VALUE. A number as it is typed: decimal (a minus allowed), $hex or 0x, %binary, underscores -> a number, or NaN
    static num(t) { if (typeof t === 'number') return Number.isFinite(t) ? Math.trunc(t) : NaN; const x = String(t).replace(/[\s_]/g, ''); let m;      // (lane 3, comfort K: spaces are forgiven as underscores are - "$ FF", "% 1111 1111")
      if ((m = /^(-?)(?:\$|0x)([0-9a-f]{1,8})$/i.exec(x))) return (m[1] ? -1 : 1) * parseInt(m[2], 16); if ((m = /^(-?)%([01]{1,32})$/.exec(x))) return (m[1] ? -1 : 1) * parseInt(m[2], 2); if (/^-?\d{1,10}$/.test(x)) return parseInt(x, 10); return NaN; }
    // a byte, word or long of hub memory (a VAR, a DAT value, a stopped method's local), little end first
    // (v231-pre3) A STOPPED SPIN COG'S OWN REGISTER, read (v undefined) or written: the cog runs one instruction handed to it in its slot's "go"
    // long - "mov $005, reg" or "mov reg, $005" - with the value in the slot's next long (tools/p1dbg-wrapper.spin, dbg_do). One at a time: the
    // instruction is put into the trap's code, which every stopped cog shares. -> the value, or null (the cog is not stopped, or did not answer)
    sreg(c, reg, v) {
      const run = async () => { const slot = this.slots + c * 32, pre = () => this.stopped.has(c) && !this.closed; if (!pre()) return null;
        try { if (v !== undefined) await this.long(slot + 24, v, { pre });
          await this.long(slot + 20, v === undefined ? 0xA0BC0000 | 5 << 9 | reg : 0xA0BC0000 | reg << 9 | 5, { pre });
          // (the cog looks at its slot every few microseconds: it has run the instruction long before the next request can be read. The plain kernel has no "wait until zero")
          for (let k = 0; k < 4; k++) { const b = await this.rd(slot + 20, 8); if (!(b[0] | b[1] | b[2] | b[3])) return (b[4] | b[5] << 8 | b[6] << 16 | b[7] << 24) >>> 0; }
          return null; } catch (e) { return null; } };
      return (this.sregq = (this.sregq || Promise.resolve()).then(run, run));
    }
    // (v255-pre2) the debugger's own places in hub memory: the wrapper object (its dbg_ tables and slots) and, above the
    // program, the kernel's parameters and image. An add-on may write anywhere - a write here is SAID (src/addonmem.js)
    debugArea() { const out = [], O = this.map.objects, par = ((this.bin[10] | this.bin[11] << 8) + 128 + 3) & ~3;
      for (const ob of O) if (ob.file === this.wrapFile) { out.push([ob.base, ob.base + ob.size]);                       // the wrapper's code and DAT (dbg_ tables)
        const nx = Math.min(...O.filter(x => x.vbase > ob.vbase).map(x => x.vbase), this.bin[10] | this.bin[11] << 8); if (nx > ob.vbase) out.push([ob.vbase, nx]); }      // its VAR (the cogs' slots, the stacks)
      if (par < 0x8000) out.push([par, Math.min(0x8000, par + 48 + 1984)]);                                                  // the kernel's parameters, and its image as it was loaded
      return out; }
    async setHub(a, size, v) { const b = []; for (let i = 0; i < size; i++) b.push(v >>> (8 * i) & 255); await this.wr(a, b); }
    // a register of a PASM cog that is in its monitor; one under a breakpoint keeps the breakpoint (the word kept for it is changed)
    async pwrite(c, a, v) { const ps = this.pstopped.get(c); if (!ps) throw new Error('cog ' + c + ' is not stopped in its PASM program'); if (a >= MON && a < 0x1F0) throw new Error('registers $1E1 to $1EF are the debugger\'s'); if (a < 0 || a > 0x1FF || (a >= 0x1F0 && a <= 0x1F3)) throw new Error('that register cannot be written (PAR, CNT, INA are read-only)');
      if (ps.planted.has(a)) { ps.planted.get(a).w = v >>> 0; if (ps.probe && ps.probe.at === a) await this.pset(c, ps.probe.base + 4 + ps.probe.regs.length, v >>> 0); return; }      // (v266-pre1: a watch runs the place's instruction from its stub - the copy there is written too, or the cog went on running the old one)
      await this.pset(c, a, v >>> 0); }
    // single bytes here and there (a breakpoint's place; a Pause puts one on every statement): three bytes a place, 80 places a piece
    async poke(pairs) { const w = []; for (let d = 0; d < pairs.length; d += 80) { const part = pairs.slice(d, d + 80), b = [12, part.length]; for (const [a, v] of part) b.push(a >> 8 & 255, a & 255, v & 255); w.push(this.op(b)); } await Promise.all(w); }
    pins() { return this.op([5], 8, { map: b => ({ ina: le32(b, 0), cnt: le32(b, 4) }) }); }
    // (v265-pre2) THE PINS, READ ONLY WHEN THE WIRE HAS NOTHING ELSE TO DO - the Pins pane's "Live" reading, ten times a second. Chip, 28 Dec 2026, of
    // Live having had to start off: "So, you are saying that reading the pins 10x/sec causes the other communications to drag? ... And it only needs to
    // happen every 100ms." It need not drag: twelve bytes a tenth of a second is nothing on the wire. What dragged was the turn-taking, so this reading
    // takes no turn from anything: (1) not while any request waits, is out, or the look for a stopped cog (_pping) runs - null, and the caller asks again
    // in 100 ms; (2) it is not an "ask" to _pping, whose 600 ms of quiet it used to end each time (lastAsk is left alone: o.idle); (3) while the program's
    // text is coming it is asked twice a second, not ten times - after every answer the kernel keeps text back 25 ms for the USB adapter's sake
    // (tools/p1dbg-kernel.spin, dbg_hd), a quarter of the line at ten a second, a twentieth at two.
    pinsIdle() {
      const now = Date.now();
      if (this.closed || this.opq.length || this.pending || this.sending || this.pinging || this.idleOut) return null;
      if (now - (this.lastText || 0) < 150 && now - (this.lastIdle || 0) < 500) return null;
      this.lastIdle = now; this.idleOut = true;
      return this.op([5], 8, { idle: true, map: b => ({ ina: le32(b, 0), cnt: le32(b, 4) }) }).finally(() => { this.idleOut = false; });
    }
    key(c) { return this.op([6, c & 255], 0, { act: 'k' }); }
    // The pins sampled in the kernel's cog, exactly `clocks` apart (24 at least): 160 samples, 80 in a PASM build (64 in v229; v230's raw requests took fewer longs)
    // (this.cap). With a `mask` the kernel waits until (INA & mask) = want (it sleeps in a WAITPNE on those pins, so the
    // edge that completes the pattern wakes it to the clock, and the first sample is a fixed 60 clocks or so after it).
    // It first waits for the pattern NOT to be so, so it starts where the pattern comes about. The pins of `change`
    // (all of the mask, when no `want` is given) are wanted other than they are now: a change.
    // A pattern that does not come in 2 s: the app sends a byte, which ends the wait (waited: true).
    get cap() { return this.capN; }                    // (a capture's samples: the hub buffer of this download)
    get fastCap() { return this.pasm ? CAPP : CAP; }  // (and of a fast one - under FAST clocks a sample - which the kernel keeps in its own cog)
    get fastUnder() { return FAST; }
    async capture(clocks, mask = 0, want, change = 0, count = 0) {      // (count: how many samples - none: all the buffer holds)
      mask >>>= 0; if (want === undefined) { want = 0; change = mask; }
      change = (change & mask) >>> 0; want = (want & mask & ~change) >>> 0;
      if (change) want = (want | ~(await this.pins()).ina & change) >>> 0;
      const iv = Math.max(24, clocks | 0), fast = iv < FAST, lim = fast ? this.fastCap : this.cap, n = Math.max(1, Math.min(lim, count | 0 || lim)), took = n * iv * 1000 / this.link.clkfreq + n * 80 * 1000 / this.link.baud; let waited = false, done = false;
      const t = mask ? setTimeout(() => { if (!done && !this.closed) { waited = true; Promise.resolve(this.o.write(new Uint8Array([0xFF]))).catch(() => {}); } }, 2000 * (this.o.scale || 1)) : null;
      let f; try { f = await this.op([7, ...be32(iv), n >> 8 & 255, n & 255, ...be32(mask), ...(mask ? be32(want) : [])], n * 4, { ms: took + (mask ? 4500 : 0), tries: mask ? 1 : 2, noHurry: true }); } finally { done = true; clearTimeout(t); }
      const s = []; for (let i = 0; i < n; i++) s.push(le32(f, i * 4));
      return { samples: s, clocks: iv, seconds: iv / this.link.clkfreq, waited, fast, limit: lim };
    }
    // A trigger as it is typed: pins and what they are to be, all at once. "16" - P16 changes; "16=1", "3=0" - a level;
    // "15..8=$3C" - a group as a number ($ hex, % binary, else decimal); several, with spaces or commas, hold together.
    static trigger(text) {
      let mask = 0, want = 0, change = 0;
      for (const tok of String(text || '').toUpperCase().split(/[\s,;&]+/).filter(Boolean)) {
        const m = /^P?(\d+)(?:\.\.P?(\d+))?(?:=([$%]?[0-9A-F_]+))?$/.exec(tok); if (!m) throw new Error('Trigger: "' + tok + '" is not a pin (16), a level (16=1) or a group (15..8=$3C)');
        const a = +m[1], b = m[2] === undefined ? a : +m[2], hi = Math.max(a, b), lo = Math.min(a, b), n = hi - lo + 1;
        if (hi > 31) throw new Error('Trigger: the pins are P0 to P31');
        const f = (n === 32 ? 0xFFFFFFFF : ((1 << n) - 1) << lo) >>> 0;
        if (mask & f) throw new Error('Trigger: P' + (hi === lo ? hi : hi + '..' + lo) + ' is given twice');
        mask = (mask | f) >>> 0;
        if (m[3] === undefined) { change = (change | f) >>> 0; continue; }
        const t = m[3].replace(/_/g, ''), v = t[0] === '$' ? parseInt(t.slice(1), 16) : t[0] === '%' ? parseInt(t.slice(1), 2) : /^\d+$/.test(t) ? parseInt(t, 10) : NaN;
        if (!(v >= 0) || v > (n === 32 ? 0xFFFFFFFF : (1 << n) - 1)) throw new Error('Trigger: "' + m[3] + '" is not a number that fits ' + (n === 1 ? 'a pin (0 or 1)' : n + ' pins'));
        want = (want | (v << lo)) >>> 0;
      }
      return { mask, want, change };
    }
    // ── memory, kept until something runs ──
    _forget(a, n) { if (a === undefined) { this.have.fill(0); this.gen++; if (this.asks && this.asks.length) { this.habits = [this.asks, ...(this.habits || [])].slice(0, 2); } this.asks = []; } else this.have.fill(0, a, a + n); }
    // (v230) WHAT WAS WANTED LAST TIME IS FETCHED WITH THE STOP'S OWN READ. After a stop the panel, the Values boxes and the hovers each
    // ask for their bytes - the VARs, the locals, a caller's frame - one after another, a turn of the line each (16 ms; a step
    // was five such reads). They mostly ask for the same places as at the stop before. So the places asked for while the memory
    // in hand was good are remembered (this.asks; the last two rounds are this.habits), and a stop's first read takes them
    // along - 240 bytes of them at most, which cost less than two turns. What is then asked for is in hand already.
    _habit() { const out = []; let n = 0; for (const h of this.habits || []) for (const [a, k] of h) { if (n + k > 240) continue; if (out.some(([b, m]) => a >= b && a + k <= b + m)) continue; out.push([a, k]); n += k; } return out; }
    // (one at a time: two askers wanting the same bytes read them once)
    // (v229-pre5) EXACTLY THE BYTES NOT YET HAD, ALL THE PLACES IN ONE REQUEST (rdMany). It was: each place rounded out to 16-byte
    // pieces and a request for each stretch (v229-pre4: neighbours within 96 bytes in one, the gap read along - 240 bytes for the
    // 112 wanted, 58 ms a reading on the QuickStart). Two stretches go into one record when 3 bytes or fewer lie between them: a
    // record costs six digits, as three bytes do.
    need(a, n) { return this.needMany([[a, n]]); }
    needMany(ranges) {
      if (this.asks && this.asks.length < 40) for (const [a, n] of ranges) if (n > 0 && n <= 128 && !this.asks.some(([b, m]) => a >= b && a + n <= b + m)) this.asks.push([a, n]);
      const run = async () => {
        const miss = [];
        for (let [a, n] of ranges) { a = Math.max(0, a); const end = Math.min(0x8000, a + n); for (let i = a; i < end; i++) if (!this.have[i]) { let j = i; while (j < end && !this.have[j]) j++; miss.push([i, j]); i = j; } }
        if (!miss.length) return;
        miss.sort((x, y) => x[0] - y[0]); const runs = [];
        for (const m of miss) { const l = runs[runs.length - 1]; if (l && m[0] - l[1] <= 3) l[1] = Math.max(l[1], m[1]); else runs.push(m.slice()); }
        const recs = []; for (const [f, t] of runs) for (let x = f; x < t; x += 255) recs.push([x, Math.min(255, t - x)]);
        const g = this.gen, got = await this.rdMany(recs);
        if (g === this.gen) recs.forEach(([x, k], i) => { this.mem.set(got[i], x); this.have.fill(1, x, x + k); });
      };
      const r = (this.needQ || Promise.resolve()).then(run, run); this.needQ = r.catch(() => {}); return r;
    }
    // the bytes the program was compiled to stand in for what is planted over them
    orig(a) { return this.bin[a]; }
    // ── starting: the kernel answers; the breakpoints go in before the program has got far ──
    // (the program's first method waits for dbg_begin; paused: it stops at its first statement)
    async start(userLines, { paused = false } = {}) {
      if (this.link.auto) for (let i = 0; i < 10 && !this.alive; i++) { await this.o.write(new Uint8Array([0x55])); await sleep(this.o.autoGap || 25); }
      await this.list({ tries: 12 });
      if (this.pasm) { const t = []; for (const im of this.images.filter(i => i.ok).slice(0, 15)) t.push(im.hub & 255, im.hub >> 8); t.push(0, 0); await this.wr(this.ptab, t); }      // the PASM programs to start under the monitor
      if (userLines) await this.setBreakpoints(userLines);
      if (paused) await this.pause();
      await this.long(this.begin, 1);
      await this.sync();
    }
    // every Spin statement there is (a file's name and a line -> the address of the statement on it, or on the next
    // line that makes code, within 20 lines - as the Virtual P1 has it)
    addrOf(file, line) {
      const fi = this.map.files.findIndex(f => base(f) === base(file)); if (fi < 0) return [];
      for (let l = line; l <= line + 20; l++) { const as = [...this.stmts.values()].filter(s => s.file === fi && s.line === l).map(s => s.a); if (as.length) return as; }
      return [];
    }
    // what is planted in the chip made to match what is wanted (one such change at a time: a stop's handling and
    // a button's can both come here)
    _plant() {
      // (v230) with no planting under way the bytes are put in the queue HERE AND NOW, so that what the caller asks for next - the
      // cog sent on (_go) - goes out in the SAME request, after them: a step is one turn of the line out, not two
      const run = () => {
        const want = new Set([...this.user, ...this.temp]), pairs = [];
        for (const a of want) if (!this.planted.has(a)) pairs.push([a, 0x3C]);
        for (const a of this.planted) if (!want.has(a)) pairs.push([a, this.orig(a)]);
        if (!pairs.length) { this.planted = want; return Promise.resolve(); }
        return this.poke(pairs).then(() => { this.planted = want; });
      };
      // (v230-pre8) WITH A PLANTING UNDER WAY this one waits its turn - and so must the "go" its caller asks for next (_go waits for plantWait):
      // else the cog was sent on BEFORE its step's places were in (a breakpoint taken out and Out pressed while that request was still
      // on the line: the cog ran past where it should have stopped - found once the knock made a request three bytes longer)
      let r; if (this.plantN) { r = this.plantQ.then(run, run); const w = r.catch(() => {}); this.plantWait = w; w.then(() => { if (this.plantWait === w) this.plantWait = null; }); } else { try { r = run(); } catch (e) { r = Promise.reject(e); } }
      this.plantN = (this.plantN | 0) + 1; const done = () => { this.plantN--; }; r.then(done, done);
      this.plantQ = r.catch(() => {}); return r;
    }
    // the planting and what goes with it (a cog sent on): both are in the queue already - wait for both
    async _both(p, g) { g = Promise.resolve(g); g.catch(() => {}); await p; return g; }
    // list: [[file, line], …]
    // (a line of a PASM program under the monitor is that program's: it goes into each cog running it, at once if the
    // cog is in its monitor, else when it next comes there)
    // is there a breakpoint of the person's at this address that stops this cog?
    userAt(at, cog) { return this.user.has(at) && !!((this.userCogs.get(at) ?? 0xFF) >> cog & 1); }
    puserAt(ps) { return this.puser.some(p => p.image === ps.image && p.cog === ps.pc && ((p.cogs ?? 0xFF) >> ps.cog & 1)); }
    async setBreakpoints(list) {
      // (v228-pre2) BREAKPOINTS PER COG: an entry's third place is a mask of the cogs it stops (none = every cog). The chip's
      // breakpoint is the same for all - a statement's bytecode, or an instruction of the PASM image, is one thing in memory -
      // so a cog that is not meant comes to it too, is stopped for the moment the app needs to see which cog it is, and is
      // sent on (_status1: as a cog at another cog's step place always was; PASM: its instruction run by its monitor).
      // (v228-pre4) A BREAKPOINT'S RULE - an entry's fourth and fifth place, every and when: a cog that comes to the line is
      // stopped by the chip as ever; the app works the condition out with what it reads then (_rulePass / _prulePass),
      // counts the pass, and sends the cog on unless this is a pass that stops - the same road, and the same cost over the
      // wire, as a cog the breakpoint is not for. The passes counted live on while the rule's words stay the same.
      const oldR = this.userRules, oldP = this.puser;
      this.user = new Set(); this.userCogs = new Map(); this.userRules = new Map(); this.puser = [];
      for (const [f, l, cogs, every, when] of list) { const km = (cogs & 0xFF) || 0xFF, p = this.pasmAt(f, l);
        const rule = every > 1 || when ? { every: Math.max(1, every | 0), when: when ? String(when) : '', n: 0 } : null, kept = o => { if (rule && o && o.every === rule.every && o.when === rule.when) rule.n = Math.max(rule.n, o.n); };
        if (p) { const q = this.puser.find(x => x.image === p.image && x.cog === p.cog); if (q) q.cogs |= km; else { const o = oldP.find(x => x.image === p.image && x.cog === p.cog); kept(o && o.rule); this.puser.push({ ...p, cogs: km, rule }); } }
        else for (const a of this.addrOf(f, l)) { this.user.add(a); this.userCogs.set(a, (this.userCogs.get(a) | 0) | km); if (rule) { kept(oldR.get(a)); this.userRules.set(a, rule); } } }
      await this._plant();
      for (const ps of this.pstopped.values()) await this._psync(ps);
    }
    // (v228-pre4) a cog has come to a breakpoint that has a rule -> true: this pass stops it (st.bp says which pass, or what
    // could not be read - then it stops, and the status line says so); false: on it goes
    async _rulePass(rule, st, c) {
      if (rule.when) {
        let ok;
        try {
          this._forget();
          if (st.dcurr >= st.dbase && st.dcurr - st.dbase < 120) { const lo = Math.max(16, st.dbase - 56) & ~3; await this.need(lo, st.dcurr + 4 - lo); }
          Object.assign(st, this.where(st.at) || {}); st.frames = await this.frames(st);
          const g = this.ghost(st, 0), src = this.o.source || (() => null);
          ok = await BpCond.test(rule.when, async (name, ix) => {
            const U = name.toUpperCase();
            if (U === 'INA' || U === 'CNT') { const p = await this.pins(); return (U === 'INA' ? p.ina : p.cnt) | 0; }
            const r = await this.lookup(snap => { try { return P1DebugView.hover(snap, this.map, st.file, st.line, name, src, c, ix == null ? '' : '[' + ix + ']'); } catch (e) { return null; } }, g);
            return BpCond.valueOf(r, r && /\[\d+\] = /.test(r.title || '') ? null : ix, name);
          });
        } catch (e) { st.bp = { pass: rule.n, every: rule.every, when: rule.when, err: String(e.message || e) }; return true; }
        if (!ok) { this._forget(); return false; }
      }
      rule.n++;
      if (rule.every > 1 && rule.n % rule.every) { this._forget(); return false; }
      st.bp = { pass: rule.n, every: rule.every, when: rule.when }; return true;
    }
    // the same for a PASM cog in its monitor: the names are its program's labels (its own registers) and the special registers
    async _prulePass(rule, ps) {
      if (rule.when) {
        let ok;
        try {
          ok = await BpCond.test(rule.when, async (name, ix) => {
            const r = await this.pname(ps.cog, name, ps);
            if (!r) throw new Error(name + ' is not a name of this PASM program (one of its labels - the cog\'s own register - or OUTA, DIRA, INA, CNT ...)');
            return (ix ? await this.preg(ps.cog, r.addr + ix) : r.value) | 0;
          });
        } catch (e) { ps.bp = { pass: rule.n, every: rule.every, when: rule.when, err: String(e.message || e) }; return true; }
        if (!ok) return false;
      }
      rule.n++;
      if (rule.every > 1 && rule.n % rule.every) return false;
      ps.bp = { pass: rule.n, every: rule.every, when: rule.when }; return true;
    }
    // ── stops ──
    // (v230) the list asked for is put in its place AS IT ARRIVES (in onAck): a cog's stop that comes right behind it - the kernel tells
    // of one unasked - is then dealt with after it, not before (dealt with before, the older list took the stop away again)
    sync() { return new Promise((res, rej) => { this.list({ onAck: f => { const n = this.rxN, skip = new Set(this.going); this.events = this.events.then(() => this._status(f, n, skip)).catch(e => this._log('status: ' + e.message)); res(this.events); } }).catch(rej); }); }
    where(a) { const s = this.stmts.get(a); return s ? { file: this.map.files[s.file], line: s.line } : null; }
    methodAt(pc) { return this.methods.find(m => pc >= m.from && pc < m.to) || null; }
    // the kernel's word on the cogs: for each, where it is stopped (4 digits; 0000: it is not) and, for a stopped one,
    // its dcurr, dbase, vbase and pbase -> [null | { pcurr, dcurr, dbase, vbase, pbase }] x 8 (the kernel tells of cogs 0..6; cog 7, itself, is always null), or null if it is not that
    static status(b) {
      // (v230) THE LIST, raw: two bytes of bits (bit c: Spin cog c is stopped; bit 7 + c: PASM cog c is in its monitor), then five
      // words for each stopped Spin cog and one for each such PASM cog, the low byte first. Cogs 0..6: cog 7 is the kernel itself
      // (tools/p1dbg-kernel.spin). The lists here still have eight places - cog 7's is null / 0 - so nothing that walks them changed.
      if (!b || b.length < 2 || b.length !== 2 + Session.listLen(b[0], b[1])) return null;
      const m = b[0] | b[1] << 8, out = [], pasm = []; let i = 2; const w = () => { const v = b[i] | b[i + 1] << 8; i += 2; return v; };
      for (let c = 0; c < 7; c++) { if (!(m >> c & 1)) { out.push(null); continue; } const pc = w(), k = { pcurr: pc, dcurr: w(), dbase: w(), vbase: w(), pbase: w() & 0xFFFC }; out.push(pc ? k : null); }
      for (let c = 0; c < 7; c++) pasm.push(m >> (7 + c) & 1 ? w() & 0xFFF : 0);
      out.push(null); pasm.push(0);                            // cog 7: the kernel
      out.pasm = pasm; return out;
    }
    // n: which frame this was. What it says of a cog that has been sent on since it was received is old news (the
    // kernel tells afresh when that cog stops again), and acting on it would send the cog on with the wrong bytecode.
    // (v227-pre26) SETTLING: from a stop's news until the cog is in `stopped`, its frames being read, the session still counts
    // as running - and a look that came then (Values asks several times a second) forgot the memory in hand, so the
    // frames were built from stale stack bytes (seen: the stack "twice" where it was twice < add2 < main). lookup() does
    // not forget while a stop is being settled, and Values waits.
    async _status(s, n, skip) { this.settling = (this.settling | 0) + 1; try { return await this._status1(s, n, skip); } finally { this.settling--; } }
    async _status1(s, n, skip) {
      const cogs = Session.status(s); let changed = false;
      for (let c = 0; c < 8; c++) {
        const k = cogs[c];
        if (n <= this.goneAt[c] || (skip && skip.has(c))) continue;
        if (!k) { if (this.stopped.delete(c)) changed = true; continue; }
        const was = this.stopped.get(c); if (was && was.pcurr === k.pcurr && was.dcurr === k.dcurr) continue;
        const st = { cog: c, ...k, at: (k.pcurr - 1) & 0xFFFF };
        let step = this.step, isUser = this.userAt(st.at, c);
        if (isUser) { const rule = this.userRules.get(st.at); if (rule && !(await this._rulePass(rule, st, c))) isUser = false; }      // (v228-pre4: not a pass that stops - it is here as a cog the breakpoint is not for)
        if (step && step.kind === 'peek') {
          if (!isUser && step.accept(st)) {            // a look at a running method's frame: held a moment, read, sent on
            this.step = null; this.temp = new Set(); this._forget();
            let r = null;
            try {
              if (st.dcurr >= st.dbase && st.dcurr - st.dbase < 120) { const lo = Math.max(16, st.dbase - 56) & ~3; await this.need(lo, st.dcurr + 4 - lo); }
              Object.assign(st, this.where(st.at) || {}); st.frames = await this.frames(st); this.seen.set(c, st);
              r = await this.lookup(snap => step.fn(snap, c), this.ghost(st, 0));
            } catch (e) { this._log('peek: ' + e.message); }
            await this._both(this._plant(), this._go(st)); this._forget();
            const last = st.frames && st.frames[st.frames.length - 1];
            step.done({ value: r, cog: c, bottom: !!last && st.frames.length === 1 });
            continue;
          }
          if (isUser) { this.step = null; this.temp = new Set(); this._plant().catch(() => {}); step.done(null); step = null; }      // (a breakpoint of the person's came first: a real stop)
          // (v228-pre1) a first-sample look that meets only cogs it has seen already: after three such stops it ends - a cog
          // looping in the method would have come by - so the cogs in hand are not stopped at every statement for the whole wait
          // (v229-pre1) ... counted PER COG AND PLACE: it ends when ONE cog it has seen has come to the SAME statement a third time
          // (two whole rounds of that cog with no new one). Counted over all, three seen cogs coming round ended it at once:
          // on the QuickStart, five cogs in one method, cogs 1, 3 and 4 were sampled and 2 and 5 never (1 Dec 2026)
          else if (step.fresh && (step.met || (step.met = new Map())).set(c + ':' + st.at, (step.met.get(c + ':' + st.at) | 0) + 1).get(c + ':' + st.at) >= 3) { this.step = null; this.temp = new Set(); await this._both(this._plant(), this._go(st)); step.done({ seenOnly: true })      /* (v229-pre4: said - the cogs that pass here are all seen; Values then waits long before it looks again) */; continue; }
          else { await this._go(st); continue; }
        }
        // (v259-pre6) SOLVE: at each place of the line the value on top of the stack is read; the cog goes on until an operation comes
        if (step && step.kind === 'solve' && step.cog === c) {
          let hit = false;
          if (st.dbase > step.goal.db) hit = this.solver.stop(step.goal, st.dbase, st.at);
          else { this._forget(); try { await this.need(st.dcurr - 4, 4); this.solver.fetch(c, st.dbase, st.at, le32(this.mem, st.dcurr - 4) | 0); hit = this.solver.stop(step.goal, st.dbase, st.at); } catch (e) { hit = true; } }
          if (hit || isUser) st.solve = this.solver.view(c, st.dbase, st.at, hit);
          else { await this._go(st); continue; }
        }
        if (step && (step.cog < 0 || step.cog === c) && (isUser || step.accept(st))) { this.step = null; this._forget(); if (step.kind === 'pause') this.pausing = true; else this._linger(); }      // (v234: A PAUSE STAYS - its places are left in and every Spin cog that comes to one after the first stops too, until Continue or a step: on the QuickStart the first cog ended it and a cog a third of a second into a WAITCNT went on)      // (a breakpoint of the person's on the way ends a step there)
        else if (!isUser && !(this.pausing && !step && this.temp.has(st.at))) { await this._go(st); continue; }   // a step's place, not for this cog (or left over): on it goes - but a pause's place stops every cog (v234)
        this._forget();
        // the frame's links and locals, and its callers' if they lie close under it, in one read - and (v230) what was asked for at the stops before
        { const hab = this._habit(), fr = st.dcurr >= st.dbase && st.dcurr - st.dbase < 120 ? [[Math.max(16, st.dbase - 56) & ~3, 0]] : []; if (fr.length) fr[0][1] = st.dcurr + 4 - fr[0][0];
          if (fr.length || hab.length) { const keep = this.asks; this.asks = null; try { await this.needMany([...fr, ...hab]); } finally { this.asks = keep; } } }
        Object.assign(st, this.where(st.at) || {}); st.frames = await this.frames(st);
        if (!st.file && st.frames[0]) { st.file = st.frames[0].file; st.line = st.frames[0].line; }      // (v259-pre6: stopped inside a statement - Solve)
        if (this.solver && !(step && step.kind === 'solve' && step.cog === c)) this.solver.drop(st.dbase);
        this.stopped.set(c, st); this.seen.set(c, st); changed = true;
      }
      if (cogs.pasm && this.pasm) for (let c = 0; c < 8; c++) {
        const v = cogs.pasm[c];
        if (n <= this.pgoneAt[c] || (skip && skip.has(8 + c)) || this.going.has(8 + c)) continue;
        if (!v) { if (this.pstopped.delete(c)) changed = true; continue; }
        if (this.pstopped.has(c)) continue;
        try { if (await this._pstop(c, v)) changed = true; } catch (e) { this._log('pasm stop: ' + e.message); }
      }
      if (changed && this.o.changed) this.o.changed();
    }
    // a step's places stay planted a moment after it ends: the next step, coming straight after, mostly wants the
    // same ones (a cog of the program's that meets one meanwhile is sent on); then they come out
    _linger() { clearTimeout(this.lazy); this.lazy = setTimeout(() => { if (!this.step && !this.closed && this.temp.size) { this.temp = new Set(); this._plant().catch(() => {}); } }, this.o.linger === undefined ? 200 : this.o.linger); }
    // (until the kernel has said K, whatever arrives about this cog is from before it went: `going`)
    async _go(st) { const c = st.cog; this.going.add(c); try { if (this.plantWait) await this.plantWait; /* (a planting that had to wait its turn goes first) */ return await this.op([4, c, st.pcurr >> 8 & 255, st.pcurr & 255, this.orig(st.at)], 1, { ms: 15, act: 'g', onAck: () => { this.going.delete(c); this.goneAt[c] = this.rxN; }, map: b => b[0] ? 'N' : 'K' }); } finally { this.going.delete(c); } }
    // a cog's frames, innermost first: { pbase, vbase, dbase, pc, method, file, line }. A call leaves four words under
    // the new DBASE: the caller's PBASE (with two flag bits), VBASE, DBASE and the address it returns to.
    async frames(st) {
      const out = [], add = (pbase, vbase, dbase, pc) => { const m = this.methodAt(pc); if (!m || m.file === this.wrapFile) return false; let line = m.line, at = -1; for (const a of m.stmts) if (a <= pc && a > at) at = a; const w = at >= 0 ? this.stmts.get(at) : null;
        out.push({ pbase, vbase, dbase, pc, method: m, file: this.map.files[m.file], line: w ? w.line : m.line, name: this.methodName(m) }); return true; };
      if (!add(st.pbase, st.vbase, st.dbase, st.at)) return out;
      let db = st.dbase;
      for (let n = 1; n < 48 && db >= 16 && db < 0x8000; n++) {
        await this.need(db - 8, 8); const w = a => this.mem[a] | this.mem[a + 1] << 8;
        const pb = w(db - 8) & 0xFFFC, vb = w(db - 6), d2 = w(db - 4), pc = w(db - 2);
        if (pb >= 0x8000 || pc >= 0x8000 || pc < 1 || d2 >= db || d2 < 8) break;
        if (!add(pb, vb, d2, pc - 1)) break; db = d2;
      }
      return out;
    }
    // ── PASM cogs under the monitor ──
    // the instruction line of a PASM program at (or within 20 lines after) a file's line -> { image, cog (address) } or null
    pasmAt(file, line) {
      if (!this.pasm) return null; const fi = this.map.files.findIndex(f => base(f) === base(file)); if (fi < 0) return null;
      for (const im of this.images) { if (im.file !== fi || !im.ok || !im.lines.length || line < im.lines[0].line || line > im.lines[im.lines.length - 1].line) continue;
        for (const L of im.lines) if (L.kind === 'ins' && L.line >= line && L.line <= line + 20) return { image: im, cog: L.cog, line: L.line }; }
      return null;
    }
    // (v226-pre11) IS THE COG IN ITS MONITOR, as far as has been sent? A command for the monitor (X, D) must never go to a cog
    // that has been sent on (J): an unwatched one would only leave it unanswered, but a WATCHED cog looks at its command long
    // each pass - it would take the command for a call to stop, run it, and leave its result in the box as if that were where
    // it stopped (seen in the checks: the panel's reading, queued behind a Continue, stopped the cog "at register $117").
    // So it is asked as each request's turn to be sent comes, and J marks the cog gone as it is sent.
    _pin(c) { const ps = this.pcogs.get(c); return !(ps && ps.gone); }
    // the monitor of cog c runs one instruction (the box given `data` first, if there is any) -> the box after.
    // BUSY: it does not take it (it is inside an instruction that waits, or the cog is no more).
    async px(c, ins, data) {
      for (let t = 0; t < 4; t++) {
        const f = await this.op([9, cog7(c), ...be32(ins), ...(data === undefined ? [0] : [1, ...be32(data)])], 5, { ms: 15, act: 'x', pre: () => this._pin(c) });
        if (!f[0]) return le32(f, 1);
        await sleep(20 * (this.o.scale || 1));
      }
      throw new Error('BUSY');
    }
    async pregs(c, a, n) {
      const out = [];
      const w = []; for (let d = 0; d < n; d += 64) { const k = Math.min(64, n - d); const W = (a + d) << 7 | k; w.push(this.op([11, cog7(c), W >> 8 & 255, W & 255], k * 4 + 1, { ms: 15, pre: () => this._pin(c) })); }      // (the word: a 9-bit address, a 7-bit count)
      for (const f of await Promise.all(w)) { const k = (f.length - 1) >> 2; if (f[k * 4]) throw new Error('BUSY'); for (let i = 0; i < k; i++) out.push(le32(f, i * 4)); }
      return out;
    }
    async preg(c, a) { return (await this.pregs(c, a, 1))[0]; }
    pset(c, a, v) { return this.px(c, PI.wr(a), v); }
    async pflags(c) { const [fc, fz] = await Promise.all([this.px(c, PI.ifc, 0), this.px(c, PI.ifz, 0)]); return { c: fc !== 0, z: fz !== 0 }; }      // (v230: both in one request)
    // a register the chip gives only as a source (PAR, CNT, INA, INB, and PHSA / PHSB as they count): by way of the monitor's spare register
    // (v226-pre11: ONE AT A TIME - it is three requests by way of dbg_mrb, and two of them run together (the panel's
    // drawing and the real_board tool's reading, found on the QuickStart) gave the second one 0: PAR showed as $00000000)
    // (v230: THE THREE GO OUT TOGETHER, in one request - mov dbg_mrb, a / dbg_mrb read / dbg_mrb cleared. Nothing can come between
    // them (the kernel does a request's pieces in their order), so they need no turn each and no waiting for one another.)
    async psrc(c, a) {
      for (let t = 0; t < 4; t++) {
        const pre = () => this._pin(c), [x, d, z] = await Promise.all([
          this.op([9, cog7(c), ...be32(u32(0xA0BC0000 | MRB << 9 | a)), 0], 5, { ms: 15, act: 'x', pre }),
          this.op([11, c, (MRB << 7 | 1) >> 8 & 255, (MRB << 7 | 1) & 255], 5, { ms: 15, pre }),
          this.op([9, c, ...be32(PI.wr(MRB)), 1, 0, 0, 0, 0], 5, { ms: 15, act: 'x', pre })]);
        if (!x[0] && !d[4] && !z[0]) return le32(d, 0);
        await sleep(20 * (this.o.scale || 1));
      }
      throw new Error('BUSY');
    }
    // the names of a PASM program's registers: its labelled LONG / RES lines -> [{ name, addr, count, line }]
    pnames(im) { return im.names || (im.names = im.lines.filter(L => (L.kind === 'data' || L.kind === 'res') && L.label && L.label[0] !== ':').map(L => ({ name: L.label, addr: L.cog, count: L.bytes > 0 ? Math.max(1, (L.boff + L.bytes + 3) >> 2) : L.longs, line: L.line, boff: L.boff | 0, bytes: L.bytes | 0 }))); }
    // a PASM cog in its monitor, to show: where, the flags, its named registers, the cog's own registers
    //   -> { cog, pc, label, file, line, c, z, regs: [{ name, addr, count, values }], code: [{ name, addr, line, value }], spr: [[name, value]] }
    async pview(c) {
      const ps = this.pstopped.get(c); if (!ps) return null;
      // (v230) ALL OF IT ASKED FOR AT ONCE - the flags, the named registers, the special ones, PAR: one request (two when it is much),
      // where each was a turn of the line of its own
      const names = ps.image ? this.pnames(ps.image) : [], regs = [];
      // (v268-pre12; Chip, 31 Dec 2026, of the real P1's panel beside the Virtual P1's: "Why does it show \"j\", but not \"bla\"?" - "The Virtual P1 did
      // show it.") THE LABELLED INSTRUCTIONS TOO (code: [{ name, addr, line, value }]): the Virtual chips' DAT labels are every label of the program, a
      // long or an instruction; here only the labelled LONG / RES lines were listed. Their longs come in the same request where the span allows.
      const codes = ps.image ? (ps.image.codes || (ps.image.codes = ps.image.lines.filter(L => L.kind === 'ins' && L.label && L.label[0] !== ':' && L.cog < MON).map(L => ({ name: L.label, addr: L.cog, line: L.line })))) : [];
      let got = new Map(), lo = 0, hi = 0;
      if (names.length) { lo = Math.min(...names.map(n => n.addr)); hi = Math.min(MON, Math.max(...names.map(n => n.addr + Math.min(n.count, 8)))); if (hi - lo > 192) hi = lo; }
      if (codes.length) { const l2 = Math.min(...codes.map(n => n.addr), names.length ? lo : MON), h2 = Math.min(MON, Math.max(...codes.map(n => n.addr + 1), hi)); if (h2 - l2 <= 192) { lo = l2; hi = h2; } }
      // (v268, item 1) CNT and INA are read too - by the cog itself, as PAR is - so the Registers table has the Virtual P1's thirteen rows
      const [f, v, s, par, cnt, ina] = await Promise.all([this.pflags(c), hi > lo ? this.pregs(c, lo, hi - lo) : [], this.pregs(c, 0x1F4, 12), ps.par === undefined ? this.psrc(c, 0x1F0) : ps.par, this.psrc(c, 0x1F1).catch(() => null), this.psrc(c, 0x1F2).catch(() => null)]);
      v.forEach((x, i) => got.set(lo + i, x)); ps.par = par;
      for (const n of names) { const k = Math.min(n.count, 8), vals = []; for (let i = 0; i < k; i++) { const a = n.addr + i; if (a >= MON) break; vals.push(got.has(a) ? got.get(a) : await this.preg(c, a)); } regs.push({ ...n, values: vals }); }
      const spr = [], [phsa, phsb] = await Promise.all([s[4] ? this.psrc(c, 0x1FC) : 0, s[5] ? this.psrc(c, 0x1FD) : 0]);
      spr.push(['PAR', ps.par]); if (cnt !== null && cnt !== undefined) spr.push(['CNT', cnt >>> 0]); if (ina !== null && ina !== undefined) spr.push(['INA', ina >>> 0]);
      spr.push(['OUTA', s[0]], ['DIRA', s[2]], ['CTRA', s[4]], ['FRQA', s[6]], ['PHSA', s[4] ? phsa : s[8]], ['CTRB', s[5]], ['FRQB', s[7]], ['PHSB', s[5] ? phsb : s[9]], ['VCFG', s[10]], ['VSCL', s[11]]);      // (all of them, in the Virtual P1's order: a counter that is off shows its registers as they stand)
      let label = ''; if (ps.image) { let best = null; for (const L of ps.image.lines) if (L.kind === 'ins' && L.label && L.label[0] !== ':' && L.cog <= ps.pc && (!best || L.cog > best.cog)) best = L; if (best) label = best.label + (ps.pc > best.cog ? ' + ' + (ps.pc - best.cog) : ''); }
      const code = []; for (const n of codes) code.push({ ...n, value: (ps.planted.has(n.addr) ? ps.planted.get(n.addr).w : got.has(n.addr) ? got.get(n.addr) : await this.preg(c, n.addr)) >>> 0 });      // (a breakpoint's or watch's place: the program's instruction, not the debugger's jump)
      return { cog: c, pc: ps.pc, label, file: ps.file, line: ps.line, c: f.c, z: f.z, regs, code, spr };
    }
    // a name of a PASM program, for a cog running it that is in its monitor -> { name, addr, value, kind } or null
    async pname(c, word, ps = this.pstopped.get(c)) {
      if (!ps) return null; const U = String(word).toUpperCase();
      const SPR = ['PAR', 'CNT', 'INA', 'INB', 'OUTA', 'OUTB', 'DIRA', 'DIRB', 'CTRA', 'CTRB', 'FRQA', 'FRQB', 'PHSA', 'PHSB', 'VCFG', 'VSCL'], k = SPR.indexOf(U);
      if (k >= 0) return { name: U, addr: 0x1F0 + k, kind: 'spr', value: k < 4 || k === 12 || k === 13 ? await this.psrc(c, 0x1F0 + k) : await this.preg(c, 0x1F0 + k) };
      const L = ps.image ? ps.image.lines.find(x => x.label && x.label.toUpperCase() === U) : null; if (!L || L.cog >= MON) return null;
      return { name: L.label, addr: L.cog, kind: L.kind, line: L.line, value: ps.planted.has(L.cog) ? ps.planted.get(L.cog).w : await this.preg(c, L.cog) };
    }
    // (v226-pre11; Chip, 29 Nov 03:45: a DAT name "needs to be also shown as a cog register", as the simulators' hover has it)
    // A name of a PASM program is TWO things: the long in hub memory that the cog was loaded from, and a register of each cog
    // running that program - and it is the register the program counts in. -> for each debugged PASM cog running the program
    // that has the name: { cog, addr, value, stopped }; value null while the cog runs (a running cog's registers cannot be read)
    async pdat(file, word, n = 0) {
      const U = String(word).toUpperCase(), out = [];
      for (const [c, ps] of this.pcogs) {
        const im = ps.image; if (!im || base(this.map.files[im.file]) !== base(file)) continue;
        const L = im.lines.find(x => x.label && x.label.toUpperCase() === U); if (!L || L.cog === undefined || L.cog + n >= MON) continue;
        const a = L.cog + n, stopped = this.pstopped.has(c); let v = null;
        let watched = false;
        if (stopped && !ps.busy) { try { v = ps.planted.has(a) ? ps.planted.get(a).w : await this.preg(c, a); } catch (e) {} }
        else if (!stopped && ps.probe) { try { const x = await this.pread(c, a); if (x !== null) { v = x; watched = true; } } catch (e) {} }      // (any register of a watched cog, not only those on its list)
        out.push({ cog: c, addr: a, value: v, stopped, watched, line: watched ? ps.probe.line : 0, line0: !stopped && ps.probe ? ps.probe.line : 0 });
      }
      return out;
    }
    // what P1DebugView.hover says of a DAT name (its hub long), with those registers put first: the title is the register's
    // value when a cog is stopped to read it from, and the hub long is then called what it is, the hub copy
    async pdecorate(r, file, word, rest) {
      if (!r || !this.pasm || !/^DAT /.test((r.detail || [])[0] || '')) return r;
      const ix = /^\s*\[\s*(\d+)\s*\]/.exec(rest || ''); if (ix && !/^DAT (long|res|instruction)/.test(r.detail[0])) return r;
      const L = await this.pdat(file, word, ix ? +ix[1] : 0); if (!L.length) return r;
      const h8 = v => '$' + (v >>> 0).toString(16).toUpperCase().padStart(8, '0'), h3 = v => '$' + v.toString(16).toUpperCase().padStart(3, '0');
      const lines = L.map(x => `cog ${x.cog} register ${h3(x.addr)}: ` + (x.value !== null ? `${x.value | 0} (${h8(x.value)})` + (x.watched ? ` - live: as the cog passed its watch${x.line ? ' on line ' + x.line : ''} just now` : '') : x.stopped ? 'not answering' : (x.line0 ? `the cog has not passed its watch on line ${x.line0} since it was asked` : 'the cog is running - a running cog\'s registers cannot be read: it shows when the cog stops at a breakpoint, or live with Watch')));
      const d = r.detail.map(t => t.replace(/^hub (\$[0-9A-F]{4}:)/, 'hub copy $1 ')).map(t => /^hub copy/.test(t) ? t + ' - what the cog was loaded from' : t); d.splice(1, 0, ...lines);
      const f = L.find(x => x.value !== null), name = String(r.title).split(' = ')[0];
      return { ...r, title: f ? `${name} = ${/instruction/.test(r.detail[0]) ? h8(f.value) : f.value | 0}` : `${name}: cog ${L[0].cog} register ${h3(L[0].addr)}`, detail: d, note: f ? `cog ${f.cog} · ${f.watched ? 'watched' : 'stopped'}` : 'running', live: f ? (f.watched ? true : r.live) : false };
    }
    // ── (v226-pre11; Chip, 29 Nov 03:56: "I want to watch count live, without it stopping at the breakpoint") A WATCH ──
    // A PASM cog cannot be read while it runs, so it is made to look, AS IT PASSES a chosen place, whether the app wants
    // something. The instruction at the place becomes "jmp #stub", and the stub - in registers the program does not use,
    // under the monitor - is
    //   stub   rdlong  x, dbg_mcp          has the app left a command?  (this cog's command long, the monitor's own)
    //          tjz     x, #orig            no (nearly always): on - about 30 clocks a pass in all, the hub's turn among them
    //          wrlong  dbg_mzero, dbg_mcp  yes: taken
    //   x      long    0                   and run, here. Two are ever sent: one that does nothing (never run, not 0) - so the
    //          wrlong  r, p ...              cog falls into these and copies each watched register to a long in hub memory, ALL
    //                                        IN THE ONE PASS, and the app reads them when the command long is 0 again - and
    //                                        "jmpret dbg_mra, #dbg_mon", the breakpoint itself: the cog is in its monitor, stopped,
    //                                        and is shown at the watched place with that instruction not yet run
    //   orig   the instruction that belongs at the place / jmp #place + 1
    //   p ...  the hub addresses, and one more: for a register asked for by itself (pread: the command is that read)
    // No flag is touched. So a watched cog's registers are read while it runs - whole, and of one pass: the first try copied
    // them EVERY pass and the kernel, reading the hub a byte at a time, caught longs half changed (acc = 1010 in a program
    // that never lets it pass 1000) - and a watched cog CAN BE PAUSED, which no other running PASM cog can. The hub longs are
    // the free end of dbg_ptab (the list of programs ends at its first 0; nothing reads beyond). The instruction moved into
    // the stub runs as it would at its place: a CALL returns to the stub's "jmp #place + 1"; one the program rewrites (a RET
    // among them) cannot be watched.
    // (v232-pre4) THE POOL IS ITS OWN 64 LONGS (dbg_wpool in the wrapper) - Chip, 2 Dec 15:54, UTV_Lightbar.spin, four cogs running bldc_driver with a watch
    // mark in it: "There are 4 cogs running this code, but it only sees cog3." The first cog's watch took every long of dbg_ptab's free end (six, with
    // three PASM programs) and the other three got "no hub long is free". Nine a cog (eight registers and the one asked for by itself), seven cogs.
    _ppool() { if (!this.ppoolAll) { const wp = (this.map.dat.find(e => e[4] && e[4].toLowerCase() === 'dbg_wpool') || [-1])[0]; this.ppoolAll = [];
        if (wp >= 0) for (let i = 0; i < 64; i++) this.ppoolAll.push(wp + i * 4); else { const n = this.images.filter(i => i.ok).length + 1, first = (n + 1) >> 1; for (let i = first; i < 8; i++) this.ppoolAll.push(this.ptab + i * 4); } this.ppoolUsed = new Set(); } return this.ppoolAll.filter(a => !this.ppoolUsed.has(a)); }
    // can the stopped cog be watched where it stands? -> { ok, why, max, names: [{ name, addr }] }
    pwatchable(c, at) {
      const ps = at === undefined ? this.pstopped.get(c) : this.pcogs.get(c), im = ps && ps.image; if (!ps) return { ok: false, why: 'the cog is not stopped (a watch is set where the cog stands, at a breakpoint)' }; if (!im) return { ok: false, why: 'the cog is not running a program of this build' };
      const A = at === undefined ? ps.pc : at, L = im.at.get(A); if (!L || L.kind !== 'ins') return { ok: false, why: 'the cog is not at an instruction of the program' };
      if (im.written.has(A) || im.rets.has(A)) return { ok: false, why: 'the program rewrites this instruction as it runs (a RET is such a one): watch at another line' };
      const free = MON - Math.max(im.top, 0), pool = this._ppool().length + (ps.probe ? ps.probe.pool.length : 0), max = Math.min(8, pool - 1, Math.floor((free - 7) / 2));
      if (max < 1) return { ok: false, why: free < 9 ? 'the program leaves no room: a watch needs 9 free registers under the monitor (7 and 2 for each register watched)' : 'no hub long is free for it (other cogs\' watches have them)' };
      return { ok: true, max, names: this.pnames(im).filter(n => n.count === 1).map(n => ({ name: n.name, addr: n.addr })) };
    }
    // ── THE WATCH MARKS (Chip, 05:37: "How can we establish a watch point in PASM without having to initially set a breakpoint?" -
    // 05:39: Shift+click on a PASM line's number, a blue ring) ── the lines marked are given as the breakpoints are (setWatches);
    // each PASM program has ONE watch, at its first marked line. It goes in while the cog is in its monitor: AS IT STARTS (a
    // debugged cog is held there before it has run anything - so no breakpoint, no stop), at any stop, and - a cog that is
    // already watched can be reached - at once, by asking it in at its old watch, changing it, and sending it on.
    // (v267-pre13; the COM6 trial of 29 Dec: every call said "The watch mark on line 28 is not on a PASM program that is debugged." - the mark was
    // in ANOTHER TAB's file, one this build does not hold, and the note named no file.) The marks come from every open tab (wList): a mark in a file
    // that is not part of this build is not this session's and says nothing; one in a file of the build that is not on a debugged PASM program is
    // told WITH ITS FILE.
    _wantFrom(list) { this.pwant = []; this.pextra = []; for (const [f, l] of list || []) { const p = this.pasmAt(f, l); if (!p) { if (this.pasm && this.map.files.some(n => base(n) === base(f))) this.pextra.push(`The watch mark on line ${l} of ${String(f).replace(/\\/g, '/').split('/').pop()} is not on a PASM program that is debugged.`); continue; } const first = this.pwant.find(x => x.image === p.image); if (first) this.pextra.push(`A PASM program has one watch: the mark on line ${first.line} counts, the one on line ${l} does nothing.`); else this.pwant.push(p); } }
    // the cog (in its monitor) given the watch its program's mark asks for -> true if anything changed
    async _pmark(ps) {
      const want = ps.image ? (this.pwant || []).find(p => p.image === ps.image) : null, cur = ps.probe ? ps.probe.at : -1;
      if ((want ? want.cog : -1) === cur) return false;
      try { if (!want) await this.punwatch(ps.cog, true); else await this.pwatch(ps.cog, this.watchNames || null, want.cog); }
      catch (e) { if (e.message === 'BUSY' || /session is over/.test(e.message)) throw e; this.pnote = e.message.replace(/^No watch here: /, 'No watch on line ' + (want ? want.line : '?') + ': '); if (ps.probe && want) await this.punwatch(ps.cog, true).catch(() => {}); }
      return true;
    }
    async setWatches(list) {
      this._wantFrom(list);
      for (const ps of [...this.pcogs.values()]) {
        const want = ps.image ? this.pwant.find(p => p.image === ps.image) : null, cur = ps.probe ? ps.probe.at : -1; if ((want ? want.cog : -1) === cur) continue;
        if (this.pstopped.has(ps.cog)) { await this._pmark(ps); continue; }
        if (!ps.probe || ps.gone !== true) continue;      // (running and not watched: it cannot be reached - at its next stop; pnotes says so)
        ps.moving = true;      // asked in at its old watch, changed, sent on
        try { await this.ppause(ps.cog); const end = Date.now() + 600 * (this.o.scale || 1); while (!this.pstopped.has(ps.cog) && Date.now() < end && !this.closed) await sleep(15);
          if (this.pstopped.has(ps.cog)) { await this._pmark(ps); await this.pgo(ps.cog); } else this.pnote = `Cog ${ps.cog} (PASM) has not passed its watch on line ${ps.probe.line}: the watch moves when it does, or at its next stop.`; }
        finally { ps.moving = false; }
      }
      if (this.o.changed) this.o.changed();
    }
    // watch the stopped cog where it stands: names (default: its program's named single registers, as many as fit) -> the watch, or throws
    //   at: the place (a cog that is in its monitor, stopped or just started); none: where the stopped cog stands
    async pwatch(c, names, at) {
      const w0 = this.pwatchable(c, at); if (!w0.ok) throw new Error('No watch here: ' + w0.why + '.');
      const ps = at === undefined ? this.pstopped.get(c) : this.pcogs.get(c), im = ps.image, A = at === undefined ? ps.pc : at, SPR = ['PAR', 'CNT', 'INA', 'INB', 'OUTA', 'OUTB', 'DIRA', 'DIRB', 'CTRA', 'CTRB', 'FRQA', 'FRQB', 'PHSA', 'PHSB', 'VCFG', 'VSCL'];
      let regs = w0.names;
      if (names && names.length) regs = names.map(n => { const U = String(n).toUpperCase(), k = SPR.indexOf(U); if (k >= 0) return { name: U, addr: 0x1F0 + k }; const L = im.lines.find(x => x.label && x.label.toUpperCase() === U && x.cog < MON); if (!L) throw new Error('No watch: ' + n + ' is not a name of that PASM program, nor a cog register.'); return { name: L.label, addr: L.cog }; });
      if (!regs.length) throw new Error('No watch: the program has no named register (a labelled LONG or RES) - name the registers to watch.');
      if (ps.probe) await this.punwatch(c, true);
      regs = regs.slice(0, w0.max); const N = regs.length, B = MON - (2 * N + 7), pool = this._ppool().slice(0, N + 1), X = B + 3;      // (the pool's last long, and the stub's last pointer: for a register asked for by itself - pread)
      const w = ps.planted.has(A) ? ps.planted.get(A).w : await this.preg(c, A);
      if ((w >>> 23 & 1) && (w >>> 18 & 15) && (w >>> 9 & 0x1FF) === ((A + 1) & 0x1FF)) throw new Error('No watch here: this instruction changes the one after it. Watch at another line.');
      const stub = [u32(0x08BC0000 | X << 9 | MCP), u32(0xEC7C0000 | X << 9 | (B + 4 + N)), u32(0x083C0000 | MZERO << 9 | MCP), 0];      // rdlong x, dbg_mcp / tjz x, #orig / wrlong dbg_mzero, dbg_mcp / x
      for (let i = 0; i < N; i++) stub.push(u32(0x083C0000 | regs[i].addr << 9 | (B + 6 + N + i)));      // wrlong r, p
      stub.push(w, PI.jmp((A + 1) & 0x1FF), ...pool);
      await Promise.all([...stub.map((w, i) => this.pset(c, B + i, w)), this.wr(pool[0], new Array((N + 1) * 4).fill(0))]);      // (v230: all of the stub in two requests, not a turn of the line a long)
      for (const a of pool) this.ppoolUsed.add(a);
      const L = im.at.get(A);
      ps.probe = { at: A, base: B, stop: X, regs, pool, any: B + 6 + 2 * N, line: L ? L.line : 0, clocks: 30, last: null };
      await this._psync(ps); if (this.o.changed) this.o.changed();
      return ps.probe;
    }
    // the watch taken out (the cog must be in its monitor: pause it first)
    async punwatch(c, any) { const ps = any ? this.pcogs.get(c) : this.pstopped.get(c); if (!ps || !ps.probe) return false; for (const a of ps.probe.pool) this.ppoolUsed.delete(a); ps.probe = null; await this._psync(ps); if (this.o.changed) this.o.changed(); return true; }
    // a watched cog's registers now -> [{ name, addr, value }] (+ .stale: it has not passed its watch since it was asked - these
    // are the last it gave; a cog that is stopped: its registers themselves). (Until v229: one at a time - it was three requests.)
    pwatched(c) {
      const run = async () => {
        const ps = this.pcogs.get(c); if (!ps || !ps.probe) return null; const P = ps.probe, cmd = this.pslots + c * 16 + 4;
        if (this.pstopped.has(c)) { const vals = await Promise.all(P.regs.map(r => r.addr >= 0x1F0 && r.addr < 0x1F4 ? this.psrc(c, r.addr) : this.preg(c, r.addr))); return P.regs.map((r, i) => ({ ...r, value: vals[i] })); }
        const mk = (b, stale) => { const out = P.regs.map((r, i) => ({ ...r, value: (b[i * 4] | b[i * 4 + 1] << 8 | b[i * 4 + 2] << 16 | b[i * 4 + 3] << 24) >>> 0 })); out.stale = stale; return out; };
        if (ps.gone !== true) return P.last || mk(new Uint8Array(P.regs.length * 4), true);      // (on its way out of the monitor: not yet)
        // (v230) ONE TURN OF THE LINE: the command left (the one that does nothing: copy them as you pass), the wait until the cog has
        // taken it (three waits of 12 ms at most - the first that finds it taken ends them all at once), and the copies read
        // A reading that is on its way serves everyone who asks meanwhile (the panel, the Values boxes, an AI). The pieces: is the command
        // of the reading before still there? / the command left / the wait - 12 ms at most; three such while the cog is slow (P.slow: it did
        // not come by within the first) / the copies. A cog whose pass takes longer than the wait took the command after the last reading
        // was over: its copies are of that pass, and are shown as good (not stale) - they are a reading old at the most.
        if (P.flight) return P.flight;
        const pre = () => ps.gone === true && !this.pstopped.has(c), left = P.left === true;
        // (the order on the wire: was, the command, the waits, the copies - the copies' piece is asked for last)
        const fl = (async () => {
          const n = P.slow ? 3 : 1, pw = this.rdo(cmd, 4, { pre }), pl = this.long(cmd, 1, { pre }), pz = this.zero(cmd, n, { pre }), pb = this.rdo(P.pool[0], P.regs.length * 4, { pre });
          for (const x of [pw, pl, pz, pb]) x.catch(() => {});
          const was = await pw; await pl; const z = await pz, b = await pb, taken = z > 0, before = left && !(was[0] | was[1] | was[2] | was[3]);
          P.left = !taken; P.slow = z !== n;      // (slow unless it took the command within the first wait)
          if (this.pstopped.has(c) || ps.probe !== P) return P.last;
          if (!taken && !before) { if (P.last) { const o = P.last.map(x => ({ ...x })); o.stale = true; return o; } return mk(new Uint8Array(P.regs.length * 4), true); }
          return (P.last = mk(b, false));
        })();
        P.flight = fl; const clear = () => { if (P.flight === fl) P.flight = null; }; fl.then(clear, clear);
        return fl;
      };
      return run();      // (v230: no waiting for one another - a reading's pieces go out together, in their order, and several readings share a request)
    }
    // (Chip, 04:23: "What if the point at which the probe occurs asks the kernel which register it wants? Then, the kernel could
    // ask for whichever one we are hovering over?") ANY register of a running watched cog: the command it is left is the read
    // itself - "wrlong r, p" with the stub's last pointer - which the cog runs as it passes. -> the value, or null (it has not passed)
    pread(c, a) {
      const run = async () => {
        const ps = this.pcogs.get(c); if (!ps || !ps.probe || this.pstopped.has(c) || ps.gone !== true) return null; const P = ps.probe, cmd = this.pslots + c * 16 + 4, hub = P.pool[P.pool.length - 1];
        if (a < 0 || a > 0x1FF || (a >= 0x1F0 && a <= 0x1F3)) return null;      // (PAR, CNT, INA read as a destination give nothing)
        const pre = () => ps.gone === true && !this.pstopped.has(c);      // (v230: one turn of the line - the read left for the cog, the wait until it has run it, its result)
        // (a register on the watch's own list: the list's reading has it - no pass of the cog and no pieces of its own)
        { const k = P.regs.findIndex(r => r.addr === a); if (k >= 0) { const V = await this.pwatched(c); return V && !V.stale && V[k] && V[k].addr === a ? V[k].value : null; } }
        const n = P.slow ? 4 : 1, pl = this.long(cmd, u32(0x083C0000 | a << 9 | P.any), { pre }), pz = this.zero(cmd, n, { pre }), pb = this.rdo(hub, 4, { pre });      // (one wait of 12 ms; four while the cog is slow)
        for (const x of [pl, pz, pb]) x.catch(() => {});
        await pl; const z = await pz, b = await pb, taken = z > 0;
        P.left = false; if (z !== n) P.slow = true;
        if (!taken || this.pstopped.has(c) || ps.probe !== P) return null;
        return le32(b, 0);
      };
      return run();      // (v230: no waiting for one another - a reading's pieces go out together, in their order, and several readings share a request)
    }
    // (v267-pre13; Chip's order of 30 Dec, item 3: "a watched cog's registers live in the real P1's Memory window") MANY REGISTERS OF A RUNNING
    // WATCHED COG, as pread reads one: for each, the read is left as the command ("wrlong r, p" with the stub's last pointer), the cog runs it as
    // it passes its watch, and its result is read - sixteen registers a request, so 128 are eight turns of the line for a cog that comes by
    // often. A cog that comes by seldom is not waited for: the reading stops at the first register it did not take or after `ms`, and the next
    // reading goes on from there - what was read before is kept (P.live: address -> value), so the window fills and then renews itself in turns.
    // PAR, CNT, INA, INB give nothing read as a destination, and a counting PHSA / PHSB gives the RAM under it: these are not read (null).
    // Nothing is asked while a stop is on its way (ppause's command lies in the same long) or the watch is being moved.
    // -> { longs: [value | null], read: how many were read now, passed: did the cog take the last one asked } or null (not a running watched cog)
    plive(c, a, n, ms = 350) {
      const ps = this.pcogs.get(c); if (!ps || !ps.probe || this.pstopped.has(c) || ps.gone !== true) return Promise.resolve(null);
      const P = ps.probe; if (P.liveQ) return P.liveQ;
      const quiet = () => !ps.moving && !(ps.asked && Date.now() - ps.asked < 1500 * (this.o.scale || 1));
      const run = async () => {
        const cmd = this.pslots + c * 16 + 4, hub = P.pool[P.pool.length - 1], L = P.live || (P.live = new Map()), pre = () => ps.gone === true && !this.pstopped.has(c) && ps.probe === P && quiet();
        const no = x => x < 0 || x > 0x1FF || (x >= 0x1F0 && x <= 0x1F3) || ((x === 0x1FC || x === 0x1FD) && (L.get(x - 4) || 0) !== 0);
        const want = []; for (let i = 0; i < n; i++) { const x = a + i; if (x === 0x1F8 || x === 0x1F9) want.unshift(x); else if (!no(x) || x === 0x1FC || x === 0x1FD) want.push(x); }      // (CTRA / CTRB first: they say whether PHSA / PHSB can be read)
        const from = want.length ? (P.liveAt | 0) % want.length : 0, order = want.slice(from).concat(want.slice(0, from)), end = Date.now() + ms * (this.o.scale || 1);
        let read = 0, passed = true, k = 0;
        try {
          while (k < order.length && passed && Date.now() < end && pre()) {
            const part = order.slice(k, k + 16).filter(x => !no(x)), w = P.slow ? 4 : 1; k += 16;
            const got = part.map(x => { const pl = this.long(cmd, u32(0x083C0000 | x << 9 | P.any), { pre }), pz = this.zero(cmd, w, { pre }), pb = this.rdo(hub, 4, { pre }); for (const q of [pl, pz, pb]) q.catch(() => {}); return Promise.all([pl, pz, pb]).catch(e => e); });
            let bad = null;
            for (let i = 0; i < part.length; i++) { const g = await got[i]; if (g instanceof Error || !Array.isArray(g)) { bad = bad || g; passed = false; continue; } const [, z, b] = g; if (z > 0 && passed) { L.set(part[i], le32(b, 0)); read++; if (z !== w) P.slow = true; else if (w === 1) P.slow = false; } else { if (passed) P.slow = true; passed = false; } }
            P.left = false; if (bad) throw bad;
          }
        } catch (e) { if (!e || (e.message !== 'BUSY' && !/session is over/.test(e.message))) throw e; passed = false; }
        P.liveAt = order.length ? (from + read) % order.length : 0;
        const longs = []; for (let i = 0; i < n; i++) { const x = a + i; longs.push(L.has(x) && !no(x) ? L.get(x) : null); }
        return { longs, read, passed };
      };
      const fl = run(); P.liveQ = fl; const clear = () => { if (P.liveQ === fl) P.liveQ = null; }; fl.then(clear, clear); return fl;
    }
    // a register of a running watched cog WRITTEN: the value is put in the stub's own hub long and "rdlong r, p" left as the command - the cog
    // takes it as it passes its watch. Not a breakpoint's or the watch's place (the program's instruction there is kept by the debugger: stop the
    // cog to change it), not the debugger's own registers, not PAR, CNT, INA, INB. -> true, or throws with the reason
    async pliveWrite(c, a, v) {
      const ps = this.pcogs.get(c); if (!ps || !ps.probe || this.pstopped.has(c) || ps.gone !== true) throw new Error('cog ' + c + ' is not a running watched cog');
      const P = ps.probe, cmd = this.pslots + c * 16 + 4, hub = P.pool[P.pool.length - 1];
      if (a < 0 || a > 0x1FF) throw new Error('a cog has registers $000 to $1FF');
      if (a >= 0x1F0 && a <= 0x1F3) throw new Error('PAR, CNT, INA and INB are read only');
      if (a >= Math.min(P.base, 0x1E1) && a < 0x1F0) throw new Error('these registers are the debugger\'s own (its monitor and the watch\'s stub)');
      if (ps.planted.has(a)) throw new Error('a breakpoint or the watch stands on this instruction: Pause the cog to change it (the debugger keeps your instruction while its own jump is there)');
      if (P.liveQ) await P.liveQ.catch(() => {});
      const pre = () => ps.gone === true && !this.pstopped.has(c) && ps.probe === P, w = 4;
      const pv = this.wr(hub, [v & 255, v >>> 8 & 255, v >>> 16 & 255, v >>> 24 & 255]), pl = this.long(cmd, u32(0x08BC0000 | a << 9 | P.any), { pre }), pz = this.zero(cmd, w, { pre });
      for (const q of [pv, pl, pz]) Promise.resolve(q).catch(() => {});
      await pv; await pl; const z = await pz; P.left = false;
      if (!(z > 0)) { await this.long(cmd, 0, { pre }).catch(() => {}); throw new Error('cog ' + c + ' has not passed its watch on line ' + P.line + ': the register was not written (Pause the cog, or watch a line it passes more often)'); }
      if (P.live) P.live.set(a, v >>> 0);
      return true;
    }
    // a running cog that is watched is asked to stop: it does so the next time it passes its watch (a stop comes as any other does)
    async ppause(c) { const ps = this.pcogs.get(c); if (!ps || !ps.probe || this.pstopped.has(c)) return false; ps.asked = Date.now(); /* (plive leaves the command's long alone while a stop is asked for) */ await this.long(this.pslots + c * 16 + 4, PI.brk, { pre: () => !this.pstopped.has(c) }); return true; }      // (the breakpoint's own instruction, run in the stub)
    get pwatches() { return [...this.pcogs.values()].filter(ps => ps.probe && !this.pstopped.has(ps.cog)); }

    // IS IT STILL THERE? A cog in its monitor answers at once, always. So every 2 s that nothing else is being
    // asked, every PASM cog shown stopped is asked for a register (not oftener: after any request the kernel holds
    // the program's text back a quarter second - measured on the QuickStart, a 440 ms gap in the text each time).
    // No answer (the kernel's own word: a lost request is sent again, not counted) means the program has stopped
    // it (COGSTOP, from Spin or PASM) - it is forgotten, its slot cleared, and this.pnote says so. But one
    // whose last step was an instruction that waits (WAITPEQ, WAITPNE, WAITVID) is waiting: ps.busy, until it answers.
    async _pping() {
      if (this.idleOut && !this.closed) { clearTimeout(this.pingSoon); this.pingSoon = setTimeout(() => { this._pping().catch(() => {}); }, 40); return; }      // (v265-pre2: a Live reading of the pins is out - a moment, and this look is taken then, not at the next turn of its two seconds)
      if (this.closed || !this.pstopped.size || this.pending || this.pinging || Date.now() - this.lastAsk < 600) return;
      this.pinging = true;
      try {
        for (const ps of [...this.pstopped.values()]) {
          if (this.pstopped.get(ps.cog) !== ps || this.going.has(8 + ps.cog)) continue;
          let ok = true; try { await this.pregs(ps.cog, MZERO, 1); } catch (e) { if (e.message !== 'BUSY') throw e; ok = false; }
          if (this.pstopped.get(ps.cog) !== ps || this.going.has(8 + ps.cog)) continue;
          if (ok) { if (ps.busy) { ps.busy = ps.waiting = false; if (this.o.changed) this.o.changed(); } continue; }
          if (ps.waiting) { if (!ps.busy) { ps.busy = true; if (this.o.changed) this.o.changed(); } continue; }
          this.pnote = `Cog ${ps.cog} (PASM) is gone: the program stopped it (COGSTOP) while it was at a breakpoint.`;
          this.pstopped.delete(ps.cog); this.pcogs.delete(ps.cog); await this.wr(this.pslots + ps.cog * 16, new Array(16).fill(0));
          if (this.o.changed) this.o.changed();
        }
      } finally { this.pinging = false; }
    }
    // what a person should be told about their PASM breakpoints -> [text]
    pnotes() {
      const out = [...(this.pextra || [])], lineOf = (im, a) => { const L = im && im.at.get(a); return L ? L.line : 0; };
      for (const ps of this.pcogs.values()) {
        if (this.pstopped.has(ps.cog)) { for (const a of ps.cant || []) out.push(`No breakpoint can stand on line ${lineOf(ps.image, a)}: the program rewrites that instruction as it runs.`); continue; }
        { const want = ps.image ? (this.pwant || []).find(p => p.image === ps.image) : null; if (!ps.probe && want) out.push(`Cog ${ps.cog} (PASM) is running and not yet watched: the watch on line ${want.line} goes in when it next stops (set the mark before Debug and it is in from the start).`); }
        if (this.puser.some(p => p.image === ps.image && !ps.planted.has(p.cog)) || [...ps.planted.entries()].some(([a, e]) => e.k !== 2 && !this.puser.some(p => p.image === ps.image && p.cog === a)))
          out.push(`Cog ${ps.cog} (PASM) is running: a change to its breakpoints goes in when it next stops at one (a PASM cog cannot be reached while it runs).`);
      }
      return out;
    }
    // the breakpoints in a cog that is in its monitor, made what is wanted: the person's for its program, and a step's
    // An instruction the program itself rewrites cannot hold one (ps.cant lists those) - but for a RET, whose target
    // each CALL writes: there the RET becomes "jmpret dbg_mrb, #(the target, as the CALLs go on writing it)", which
    // returns as ever and leaves a mark, and breakpoints go on the places its CALLs return to; a cog that arrives at
    // one with the mark set is shown at the RET (nothing else has run since), one without is sent on.
    // ps.planted: address -> { w: the instruction that belongs there, ret: it is such a RET }
    async _psync(ps) {
      const c = ps.cog, im = ps.image, want = new Map(), ask = new Set(ps.temp); ps.cant = [];
      if (im) for (const p of this.puser) if (p.image === im) ask.add(p.cog);
      for (const a of ask) { if (im && im.rets.has(a)) want.set(a, true); else if (im && im.written.has(a)) ps.cant.push(a); else want.set(a, false); }
      for (const a of ps.guard || []) if (!want.has(a)) want.set(a, false);
      if (ps.probe && !want.has(ps.probe.at)) want.set(ps.probe.at, 'probe');      // (a watch: a breakpoint at the same place comes first - the cog stops there)
      ps.retOf = new Map();
      for (const [a, ret] of [...want]) if (ret === true) for (const s of im.rets.get(a)) { if (!want.has(s)) want.set(s, false); if (!ps.retOf.has(s)) ps.retOf.set(s, []); ps.retOf.get(s).push(a); }
      const kind = v => v === 'probe' ? 2 : v ? 1 : 0;
      // (v230) IN TWO REQUESTS, HOWEVER MANY PLACES: first every register that must be read (a place's own instruction before a
      // breakpoint goes on it; a RET's target as the CALLs have left it), all at once; then every write, all at once. It was a turn
      // of the line for each read and each write.
      const out = [...ps.planted].filter(([a, e]) => !want.has(a) || kind(want.get(a)) !== (e.k | 0)), inn = [...want].filter(([a]) => !ps.planted.has(a) || out.some(([b]) => b === a));
      const need = [...new Set([...out.filter(([, e]) => e.ret).map(([a]) => a), ...inn.filter(([a]) => !out.some(([b]) => b === a)).map(([a]) => a)])], got = new Map((await Promise.all(need.map(a => this.preg(c, a)))).map((w, i) => [need[i], w]));
      const writes = [];
      for (const [a, e] of out) { writes.push([a, e.ret ? u32(e.w & ~0x1FF | got.get(a) & 0x1FF) : e.w]); ps.planted.delete(a); }
      for (const [a, ret] of inn) { const prev = writes.find(x => x[0] === a), w = prev ? prev[1] : got.get(a); if (prev) writes.splice(writes.indexOf(prev), 1);
        writes.push([a, ret === 'probe' ? PI.jmp(ps.probe.base) : ret ? u32(0x5CC00000 | (w >>> 18 & 15) << 18 | MRB << 9 | w & 0x1FF) : PI.brk]); ps.planted.set(a, { w, ret: ret === true, k: kind(ret) }); }
      await Promise.all(writes.map(([a, w]) => this.pset(c, a, w)));
    }
    _pwhere(ps) { const L = ps.image ? ps.image.at.get(ps.pc) : null; ps.file = ps.image ? this.map.files[ps.image.file] : null; ps.line = L ? L.line : 0; }
    // a cog has come into its monitor (v: $200 + the address after the breakpoint; $200: it has just been started)
    // -> true if it stays there
    async _pstop(c, v) {
      let ps = this.pcogs.get(c); if (ps) ps.gone = false;
      if (!(v & 0x1FF)) {
        const b = await this.rd(this.pslots + c * 16 + 8, 2), hub = b[0] | b[1] << 8, im = this.images.find(i => i.hub === hub) || null;
        ps = { cog: c, pasm: true, image: im, hub, pc: 0, planted: new Map(), temp: new Set() };      // (it is in its monitor with its program whole, nothing run)
        this.pcogs.set(c, ps); await this._psync(ps);
        await this._pmark(ps);      // (its program's watch mark: in before it has run anything)
        if (!this.pasmHold) { await this._pjmp(ps); return false; }
      } else {
        if (!ps) { ps = { cog: c, pasm: true, image: null, hub: 0, planted: new Map(), temp: new Set() }; this.pcogs.set(c, ps); }
        ps.pc = (v & 0x1FF) - 1;
        let asked = false; if (ps.probe && ps.pc === ps.probe.stop) { ps.pc = ps.probe.at; asked = true; }      // (it was asked to stop as it passed its watch: it stands at the watched instruction, not yet run)
        ps.bp = null;
        let userHere = this.puserAt(ps);
        if (userHere && !asked && !ps.temp.has(ps.pc)) { const pu = this.puser.find(p => p.image === ps.image && p.cog === ps.pc && p.rule); if (pu && !(await this._prulePass(pu.rule, ps))) userHere = false; }      // (v228-pre4: its rule says this pass does not stop)
        const mine = asked || ps.temp.has(ps.pc) || userHere, notFor = !mine && this.puser.some(p => p.image === ps.image && p.cog === ps.pc), rets = ps.retOf && ps.retOf.get(ps.pc);
        let at = -1;
        if (rets) { const m = (await this.preg(c, MRB)) & 0x1FF; if (m && rets.includes(m - 1)) { at = m - 1; await this.pset(c, MRB, 0); } }      // (it has just come through that RET)
        if (at >= 0) { const e = ps.planted.get(at); if (e) e.w = u32(e.w & ~0x1FF | ps.pc); ps.pc = at; }      // shown at the RET: as it stood, about to return to here
        else if ((rets || notFor) && !mine) { await this._pexec(ps); await this._pjmp(ps); return false; }      // (here some other way, or (v228-pre2) at a breakpoint that is for other cogs: on it goes)
        else if (ps.guard && ps.guard.has(ps.pc) && !mine) { ps.guard.delete(ps.pc); await this._psync(ps); await this._pjmp(ps, (await this._pwait(ps)) ? MRA : ps.pc); return false; }      // a WAITCNT, the first time round after a stop
        if (ps.temp.size) ps.temp = new Set();
        ps.guard = new Set();
        await this._psync(ps);
        if (!ps.moving) await this._pmark(ps);      // (a watch mark that was waiting for this cog to stop)
      }
      this._pwhere(ps); this.pstopped.set(c, ps); return true;
    }
    // the instruction at the cog's place, run by its monitor; the place moves on as the instruction says
    // A WAITCNT whose time went by while the cog was stopped would wait for CNT to come all the way round (53 s at
    // 80 MHz). STEPPED, it is made to have just returned: its register becomes CNT + what it adds. And when a cog
    // GOES ON from a stop, every WAITCNT of its program gets a breakpoint of the app's own (ps.guard); the first time
    // the cog comes to each, one that is overdue (or due within a tenth of a second) has its register made
    // "100 clocks from now" BY THE COG ITSELF as it leaves the monitor (_pwait), so the program is in step from there
    // however long the app's requests took.
    async _pexec(ps) {
      const c = ps.cog, P = ps.pc;
      { const w = ps.planted.has(P) ? ps.planted.get(P).w : ps.preAt === P ? ps.pre : await this.preg(c, P);
        if (w >>> 26 === 0x3E && (w >>> 18 & 15)) {
          const D = w >>> 9 & 0x1FF;
          await this.px(c, u32(0xA0800000 | (w >>> 18 & 15) << 18 | D << 9 | 0x1F1)); await this.px(c, u32(w & 0x03FFFFFF | 0x80000000));      // mov d, cnt / add d, s (with the WAITCNT's own condition and effects)
          ps.preAt = -1; ps.pc = (P + 1) & 0x1FF; this._pwhere(ps); return;
        } }
      const w = ps.preAt === P ? ps.pre : ps.planted.has(P) ? ps.planted.get(P).w : await this.preg(c, P); ps.preAt = -1;
      const cond = w >>> 18 & 15, op = w >>> 26, D = w >>> 9 & 0x1FF, S = w & 0x1FF, imm = w >>> 22 & 1, wr = w >>> 23 & 1;
      let next = (P + 1) & 0x1FF;
      if (cond) {
        if (op === 0x17 || (op >= 0x39 && op <= 0x3B)) {      // JMPRET (JMP, CALL, RET), DJNZ, TJNZ, TJZ: run with the monitor as its target, which tells whether it jumps
          const target = imm ? S : (await this.preg(c, S)) & 0x1FF;
          const took = await this.px(c, u32(w & ~0x1FF | 1 << 22 | MON), 0);
          if (took) { if (op === 0x17 && wr) await this.px(c, PI.movs(D, next)); next = target; }      // (a CALL's return address: the one after its own place, not the monitor's)
        } else {
          if (wr && D === next && !ps.planted.has(next)) { ps.pre = await this.preg(c, next); ps.preAt = next; }
          ps.waiting = op === 0x3C || op === 0x3D || op === 0x3F;      // (WAITPEQ, WAITPNE, WAITVID: it may not answer for a while)      // (the chip has fetched the next instruction by the time this one changes it)
          await this.px(c, w);
        }
      }
      ps.pc = next; this._pwhere(ps);
    }
    // the cog is in its monitor and the WAITCNT at its place (the program's own instruction is there) is next: is
    // it overdue? Then dbg_mra and dbg_mrb are made "add d, cnt" and "jmp #place" and d 100: true = leave by dbg_mra
    async _pwait(ps) {
      const c = ps.cog, P = ps.pc, w = await this.preg(c, P), D = w >>> 9 & 0x1FF, cond = w >>> 18 & 15;
      if (cond !== 15 && !(await this.px(c, u32(0x08000000 | cond << 18 | MCP << 9 | MBP), 0))) return false;      // (a conditional one that the flags, as they are now, will not run)
      if ((((await this.preg(c, D)) - (await this.psrc(c, 0x1F1))) | 0) >= this.link.clkfreq / 10) return false;
      await this.pset(c, D, 100); await this.pset(c, MRA, u32(0x80BC0000 | D << 9 | 0x1F1)); await this.pset(c, MRB, PI.jmp(P)); return true;
    }
    // out of the monitor, into the program at its place
    async _pleave(ps) {
      await this._parm(ps); const P = ps.pc;
      if (ps.guard.has(P) && !ps.temp.has(P) && !this.puser.some(p => p.image === ps.image && p.cog === P)) { ps.guard.delete(P); await this._psync(ps); return this._pjmp(ps, (await this._pwait(ps)) ? MRA : P); }
      if (ps.planted.has(P)) await this._pexec(ps);        // (the instruction a breakpoint stands on: run by the monitor)
      return this._pjmp(ps);
    }
    async _pjmp(ps, at = ps.pc) {
      const c = ps.cog; this.going.add(8 + c);
      try { const r = await this.op([10, cog7(c), ...be32(PI.jmp(at))], 1, { ms: 15, act: 'j', pre: () => { ps.gone = true; return true; }, onAck: () => { this.going.delete(8 + c); this.pgoneAt[c] = this.rxN; }, map: b => b[0] ? 'N' : 'K' }); if (r === 'N') ps.gone = false; return r; } finally { this.going.delete(8 + c); }
    }
    async _parm(ps) { ps.guard = new Set(ps.image ? ps.image.waits : []); await this._psync(ps); }
    // a PASM cog in its monitor goes on
    async pgo(c) {
      const ps = this.pstopped.get(c); if (!ps) return false;
      if (ps.temp.size) ps.temp = new Set();
      this.going.add(8 + c);      // (from here on a status that still shows it stopped is an old one)
      try { this.pstopped.delete(c); await this._pleave(ps); } finally { this.going.delete(8 + c); }
      if (this.o.changed) this.o.changed(); return true;
    }
    // one instruction ('over': a CALL and what it calls, as one)
    async pstep(c, kind = 'into') {
      const ps = this.pstopped.get(c); if (!ps) return false;
      if (kind === 'over') {
        const w = ps.planted.has(ps.pc) ? ps.planted.get(ps.pc).w : await this.preg(c, ps.pc), next = (ps.pc + 1) & 0x1FF;
        if ((w >>> 18 & 15) && w >>> 26 === 0x17 && (w >>> 23 & 1) && !(ps.image && ps.image.written.has(next))) { ps.temp.add(next); this.going.add(8 + c); try { this.pstopped.delete(c); await this._pleave(ps); } finally { this.going.delete(8 + c); } if (this.o.changed) this.o.changed(); return true; }
      }
      await this._pexec(ps); if (this.o.changed) this.o.changed(); return true;
    }
    methodName(m) { const t = this.o.source ? this.o.source(this.map.files[m.file]) : null; const l = t ? (t.split(/\r?\n/)[m.line - 1] || '') : ''; const x = /^(?:pub|pri)\s+(\w+)/i.exec(l); return x ? x[1] : 'line ' + m.line; }
    // ── running ──
    get running() { return this.stopped.size === 0; }
    // (a cog, Spin or PASM, that is stopped)
    stopOf(c) { return this.stopped.get(c) || this.pstopped.get(c) || null; }
    // every stopped cog goes on
    async go() {
      this.pausing = false; if (this.solver) this.solver.reset();
      clearTimeout(this.lazy);
      const all = [...this.stopped.values()]; this._leaving(all.map(st => st.cog));
      try { let p = null; if (!this.step && this.temp.size) { this.temp = new Set(); p = this._plant(); } this.stopped.clear(); this._forget(); const gs = all.map(st => this._go(st)); for (const g of gs) g.catch(() => {}); await p; for (const g of gs) await g; }      // (v230: all of them in one request)
      finally { for (const st of all) this.going.delete(st.cog); }
      if (this.o.changed) this.o.changed();
    }
    // (v227) THESE COGS ARE ABOUT TO BE SENT ON: from this moment what the kernel has said, or says before it answers their
    // G, is of where they WERE. Found on the QuickStart, 29 Nov 2026, with five other cogs looping on a statement that a
    // step had put a temporary breakpoint on: each of them stopping makes the kernel tell of every stopped cog again, the
    // stepping cog among them at its OLD place - and such an event, arriving between the step's "M" (planting) and the
    // answer to its "G", was taken for the step's end, because the cog had just been taken out of `stopped` (so it looked
    // like a new stop) and was not yet in `going` (that began inside _go, after the planting). The line shown stayed, the
    // statement ran all the same, and the next press only caught the display up: two presses a line. With one cog nothing
    // arrives in that gap, which is why it had not been seen.
    // (v262, lane 3; his word of 26 Dec 00:59, rule 19) SOME of the stopped Spin cogs sent on, the others left as they stand (go() sends every one on): under Auto-continue
    // the stops of the cogs that are not watched are sent on without the panel, and the watched cog's when it has been shown
    async goCogs(cogs) {
      const all = cogs.map(c => this.stopped.get(c)).filter(Boolean); if (!all.length) return false;
      clearTimeout(this.lazy); this._leaving(all.map(st => st.cog));
      try { let p = null; if (!this.step && this.temp.size) { this.temp = new Set(); p = this._plant(); } for (const st of all) this.stopped.delete(st.cog); this._forget(); const gs = all.map(st => this._go(st)); for (const g of gs) g.catch(() => {}); await p; for (const g of gs) await g; }      // (all of them in one request, as go())
      finally { for (const st of all) this.going.delete(st.cog); }
      if (this.o.changed) this.o.changed(); return true;
    }
    _leaving(cogs) { for (const c of cogs) { this.going.add(c); this.goneAt[c] = this.rxN; } }
    // (v259-pre6) SOLVE ON THE SILICON (src/solve.js): the cog runs to its next operation. The traps stand on the operations of the
    // methods it is in and on what comes after each piece of an expression - bytecodes' first bytes only (nextCode)
    stmtOf(a) {
      const m = this.methodAt(a); if (!m) return null; let i = -1; m.stmts.forEach((x, k) => { if (x <= a) i = k; }); if (i < 0) return null;
      const L = m.stmts, key = x => { const s = this.stmts.get(x); return s.file * 1e6 + s.line; }, k = key(L[i]); let j = i; while (i > 0 && key(L[i - 1]) === k) i--; while (j < L.length - 1 && key(L[j + 1]) === k) j++;
      return { key: k, s: L[i], e: j + 1 < L.length ? L[j + 1] : m.to };
    }
    solvePlaces(m) {
      if (m.places) return m.places; const out = new Set(m.stmts), L = m.stmts;
      if (L.length) { const want = this.solver.places(L[0], m.to); L.forEach((s, i) => { const e = i + 1 < L.length ? L[i + 1] : m.to; for (let a = s; a < e; a = nextCode(this.bin, a)) if (want.has(a)) out.add(a); }); }
      return m.places = out;
    }
    canSolve(cog) { const st = this.stopped.get(cog); return !!(st && this.map.exprs && this.map.exprs.length && this.o.Solver); }
    // into: Step & Solve - a method called is gone into; out: from inside a method, back to the caller's line that Solve left half worked
    async solveCog(cog, { into = false, out = false } = {}) {
      const st = this.stopped.get(cog); if (!st) return false;
      if (!this.canSolve(cog) || !st.frames[0]) return this.stepCog(cog, 'into');
      clearTimeout(this.lazy);
      if (!this.solver) this.solver = new this.o.Solver(this.map.exprs, 0, a => this.bin[a], a => this.stmtOf(a));
      const fr = out ? st.frames.slice(1) : st.frames, t = this.stmtOf(out ? fr[0].pc : st.at), temp = new Set(); for (const f of fr) for (const a of this.solvePlaces(f.method)) temp.add(a);
      if (into) for (const m of this.methods) if (m.first !== undefined) temp.add(m.first);
      this.pausing = false; this._leaving([cog]); if (!out) this.solver.enter(cog, st.dbase, st.at);
      try {
        this.step = { cog, kind: 'solve', goal: { db: fr[0].dbase, key: t ? t.key : -1, over: false, into }, accept: () => true };
        this.temp = temp; const p = this._plant();
        this.stopped.delete(cog); this._forget(); await this._both(p, this._go(st));
      } finally { this.going.delete(cog); }
      if (this.o.changed) this.o.changed();
      return true;
    }
    // the cog `cog` runs to its next statement: 'into' a method it calls, 'over' calls, or 'out' to its caller
    async stepCog(cog, kind) {
      const st = this.stopped.get(cog); if (!st) return false;
      if (kind === 'out' && this.solver && st.frames[1] && this.solver.has(cog, st.frames[1].dbase)) return this.solveCog(cog, { out: true });
      clearTimeout(this.lazy);
      const fr = st.frames, temp = new Set();
      if (kind !== 'out' && fr[0]) for (const a of fr[0].method.stmts) temp.add(a);
      for (let i = 1; i < fr.length; i++) for (const a of fr[i].method.stmts) temp.add(a);
      if (kind === 'into') for (const m of this.methods) if (m.first !== undefined) temp.add(m.first);
      this.pausing = false;      // (v234: a step ends a standing pause - its places are the step's now)
      if (!temp.size || (kind === 'out' && fr.length < 2)) { this._leaving([cog]); try { this.temp = new Set(); const p = this._plant(); this.stopped.delete(cog); this._forget(); await this._both(p, this._go(st)); } finally { this.going.delete(cog); } if (this.o.changed) this.o.changed(); return true; }
      const d0 = st.dbase;
      this._leaving([cog]);
      try {
        this.step = { cog, kind, accept: kind === 'into' ? () => true : kind === 'over' ? s => s.dbase <= d0 : s => s.dbase < d0 };
        this.temp = temp; const p = this._plant();
        this.stopped.delete(cog); this._forget(); await this._both(p, this._go(st));      // (v230: the step's places and the cog sent on, in one request)
      } finally { this.going.delete(cog); }
      if (this.o.changed) this.o.changed();
      return true;
    }
    // every Spin cog stops at the statement it comes to next (a cog inside a long WAITCNT stops when that ends)
    async pause() {
      clearTimeout(this.lazy); this.pausing = false;
      this.step = { cog: -1, kind: 'pause', accept: () => true };
      this.temp = new Set(this.stmts.keys()); await this._plant();
    }
    async cancelStep() { clearTimeout(this.lazy); this.pausing = false; this.step = null; this.temp = new Set(); await this._plant(); }
    // (v268-pre13; Chip, 31 Dec 2026: "I can keep hitting \"Step\", but I can never go to Cog 1 or Cog 2 until after I hit \"Continue\" and then \"Pause\"."
    // - and, offered a press on a running cog's number that pauses that cog alone: "Yes, please do.") ONE COG IS PAUSED, THE OTHERS RUN ON. A Spin cog stops
    // at the statement it comes to next: every statement's place is planted FOR IT ALONE, as a step's places are - another Spin cog that comes to one is
    // sent on at once (_status1), which slows it while this waits, so the wait is short. A PASM cog stops at its watch (ppause). A cog that is stopped
    // already stays as it is. Not there in `wait` ms: the places are taken out again and the answer says why.
    //   -> true | 'pasm' (a PASM cog with no watch: nothing can stop it) | 'busy' (a step or a look is under way) | 'late' (it came to no statement)
    async pauseCog(c, wait = 2000) {
      if (this.stopOf(c)) return true;
      const till = Date.now() + wait * (this.o.scale || 1), ps = this.pcogs.get(c);
      if (ps) { if (!ps.probe) return 'pasm'; await this.ppause(c); while (!this.pstopped.has(c) && Date.now() < till && !this.closed) await sleep(15); return this.pstopped.has(c) ? true : 'late'; }
      if (this.pausing) { while (!this.stopped.has(c) && this.pausing && Date.now() < till && !this.closed) await sleep(15); return this.stopped.has(c) ? true : 'late'; }      // (a Pause stands: it stops as it comes)
      if (this.step || this.peeking) return 'busy';
      clearTimeout(this.lazy);
      const mine = this.step = { cog: c, kind: 'one', accept: () => true };
      this.temp = new Set(this.stmts.keys()); await this._plant();
      // (its stop is taken - the step is over - a little before it is in `stopped`: its frames are read first. So it is `stopped` that is waited for.)
      while (!this.stopped.has(c) && Date.now() < till && !this.closed) await sleep(15);
      if (this.step === mine) { this.step = null; this.temp = new Set(); await this._plant(); }      // (it did not come: nothing is left in the other cogs' way)
      return this.stopped.has(c) ? true : 'late';
    }
    // (v234) THE CENSUS: which Spin cogs run? The kernel tells only of stopped ones. Every statement is planted for a moment and each
    // cog not seen at a stop yet is held as it comes to one, noted (seen) and sent on - a look as Values' first sample is, over the
    // whole program. A cog inside a long WAITCNT does not come by and stays unknown. -> how many new cogs were met
    async census(ms = 400) {
      if (this.step || this.peeking || !this.running || this.pausing) return 0;
      const all = { stmts: [...this.stmts.keys()], from: 0, to: 0x10000 }, t0 = Date.now(); let n = 0;
      const k = this.o.scale || 1;      // (the simulated chip of the checks is slow: its waits are scaled, as peek's are)
      for (;;) { const left = ms * k - (Date.now() - t0); if (left < 30) break; const r = await this.peek(all, () => 1, left / k, true).catch(() => null); if (!r || r.seenOnly) break; n++; }
      return n;
    }
    // ── what a name holds: a snapshot for P1DebugView.hover, with the memory it asks for fetched as it asks ──
    // ghost: a cog that is running, shown at a frame it was last seen in ({ cog, pbase, vbase, dbase, at }) - for
    // the locals of a method that is still running there
    snap(ghost) {
      const cogs = []; for (let c = 0; c < 8; c++) { const st = this.stopped.get(c) || (Array.isArray(ghost) ? ghost.find(g => g.cog === c) || null : ghost && ghost.cog === c ? ghost : null);   /* (v227-pre26: a list of ghosts - Values reads every running cog's outermost frame in one look) */ cogs.push(st ? { on: true, spin: true, run: true, pbase: st.pbase, vbase: st.vbase, dbase: st.dbase, opAt: st.at, spr: {}, regs: [] } : { on: false, spr: {}, regs: [] }); }
      return { chip: 'p1', real: true, running: this.running, cogs };
    }
    ghost(st, up) { const f = st.frames[up < 0 ? st.frames.length - 1 : up]; return f ? { cog: st.cog, pbase: f.pbase, vbase: f.vbase, dbase: f.dbase, at: f.pc } : null; }
    // the method a line of a file is in
    methodOfLine(file, line) { const fi = this.map.files.findIndex(f => base(f) === base(file)); let m = null; for (const x of this.methods) if (x.file === fi && x.line <= line && (!m || x.line > m.line)) m = x; return m; }
    // a running cog whose OUTERMOST method is m, as last seen (its frame is still there) -> a ghost, or null
    seenIn(m) { for (const st of this.seen.values()) { if (this.stopped.has(st.cog)) continue; const f = st.frames && st.frames[st.frames.length - 1]; if (f && f.method === m) return this.ghost(st, -1); } return null; }
    // a look into a method that is running: its statements are planted, the first cog to reach one is held while
    // fn(snap, cog) reads what it wants, and sent on (some tens of milliseconds). null: no cog came there in time.
    // (v228-pre1) fresh: only a cog that has not been seen at a stop yet is held (Values' first sample of each cog)
    async peek(m, fn, ms = 400, fresh = false) {
      if (this.step || this.peeking || !this.running || !m.stmts.length) return null;
      this.peeking = true; clearTimeout(this.lazy);
      try {
        return await new Promise((res, rej) => {
          const stp = { cog: -1, kind: 'peek', accept: st => st.at >= m.from && st.at < m.to && !(fresh && this.seen.has(st.cog)), fn, fresh, done: r => { clearTimeout(timer); res(r); } };
          const timer = setTimeout(() => { if (this.step === stp) { this.step = null; this.temp = new Set(); this._plant().catch(() => {}); } res(null); }, ms * (this.o.scale || 1));
          this.step = stp; this.temp = new Set(m.stmts); this._plant().catch(e => { clearTimeout(timer); if (this.step === stp) this.step = null; rej(e); });
        });
      } finally { this.peeking = false; }
    }
    // (v255-pre3) ONE LOOKUP AT A TIME. Found on Chip's DOCO controller, 17 Dec 2026: with an add-on's window writing
    // variables back to back (each write looked its names up), a live read of other names came back 0 for some of them.
    // Two lookups ran side by side: the second one's _forget() moved `gen` on while the first one's bytes were on their
    // way, needMany then threw those bytes away (they belonged to the generation before), and the first lookup read its
    // values out of memory that had never been filled. Lookups now wait their turn; and a running lookup whose bytes
    // did not arrive (a step's _forget in between) asks again instead of answering from what is not there.
    lookup(fn, ghost) { const run = () => this._lookup(fn, ghost), p = (this._lq || Promise.resolve()).then(run, run); this._lq = p.then(() => {}, () => {}); return p; }
    async _lookup(fn, ghost) {   // fn(snap) reads snap.hub; run until it has asked for nothing new (4 goes at most)
      if (this.running && !this.settling) this._forget();   // live values: read afresh each time (not while a stop is being settled: see _status)
      const snap = this.snap(ghost); let r = null;
      for (let pass = 0; pass < 5; pass++) {
        const want = new Set();
        snap.hub = new Proxy(this.mem, { get: (t, k) => { if (k === 'length') return 0x8000; const i = typeof k === 'string' && /^\d+$/.test(k) ? +k : -1; if (i >= 0) { if (i < 0x8000 && !this.have[i]) want.add(i); return t[i]; } const v = t[k]; return typeof v === 'function' ? v.bind(t) : v; } });
        r = fn(snap);
        if (!want.size) return r;
        // (v229-pre5) ONE REQUEST FOR ALL OF IT, AND ONLY IT (Chip, 1 Dec 04:17: "every time you switch serial directions, you suffer
        // maybe a 16ms delay. It's best to batch up all your output data and then wait to get your input data"; 05:18: "We need
        // better granularity ... Then we could get back just the data we are looking for."; 05:39: "No need to ask for any more
        // bytes than needed, right?"). EXACTLY the bytes fn touched: a byte variable is one byte, a word two.
        await this.needMany([...want].map(a => [a, 1]));
        if (this.running && (pass >= 2 || [...want].every(a => this.have[a]))) { snap.hub = this.mem; return fn(snap); }
      }
      return r;
    }
    // a stopped cog's method: its RESULT, parameters and locals -> [{ name, value, addr }]
    async locals(st, depth = 0) {
      const f = st.frames[depth]; if (!f) return [];
      const names = [['RESULT', 0], ...f.method.locals].sort((x, y) => x[1] - y[1]), out = [], seen = new Set();
      const last = names.length ? names[names.length - 1][1] : 0; await this.need(f.dbase, last + 4);
      for (const [n, off] of names) { if (seen.has(off)) continue; seen.add(off); const a = f.dbase + off; out.push({ name: n.toLowerCase(), addr: a, value: (this.mem[a] | this.mem[a + 1] << 8 | this.mem[a + 2] << 16 | this.mem[a + 3] << 24) | 0 }); }
      return out;
    }
    // the VAR variables of the object a frame is in -> [{ name, size, count, addr, values }]
    async vars(st, depth = 0) {
      const f = st.frames[depth]; if (!f) return [];
      const sy = this.map.syms[f.method.file], out = []; if (!sy) return out;
      await this.needMany(sy.vars.map(v => [f.vbase + v.at, Math.min(v.count, 8) * v.size]));      // (as few reads as their places allow)
      for (const v of sy.vars) { const a = f.vbase + v.at, n = Math.min(v.count, 8); await this.need(a, n * v.size); const vals = [];
        for (let i = 0; i < n; i++) { const p = a + i * v.size; vals.push(v.size === 1 ? this.mem[p] : v.size === 2 ? this.mem[p] | this.mem[p + 1] << 8 : (this.mem[p] | this.mem[p + 1] << 8 | this.mem[p + 2] << 16 | this.mem[p + 3] << 24) | 0); }
        out.push({ name: v.name.toLowerCase(), size: v.size, count: v.count, addr: a, values: vals }); }
      return out;
    }
    // the end: every breakpoint out, every cog on its way (the program runs on by itself)
    async detach() {
      try {
        clearTimeout(this.lazy); this.step = null; this.user = new Set(); this.userCogs = new Map(); this.temp = new Set(); this.puser = []; await this._plant();
        if (this.pasm) {
          // (a watched cog can be reached: it is asked in as it next passes, so its watch comes out too)
          const W = this.pwatches; for (const ps of W) await this.ppause(ps.cog).catch(() => {});
          if (W.length) { const end = Date.now() + 400 * (this.o.scale || 1); while (W.some(ps => !this.pstopped.has(ps.cog)) && Date.now() < end) await sleep(20); }
          await this.wr(this.ptab, [0, 0]);
          for (const ps of [...this.pstopped.values()]) { ps.temp = new Set(); ps.probe = null; await this._psync(ps); await this.pgo(ps.cog); }
        }
        await this.go();
      } finally { this.closed = true; }
    }
    close() { this.closed = true; clearTimeout(this.lazy); clearTimeout(this.pingSoon); clearInterval(this.pinger); if (this.pending) { const q = this.pending; clearTimeout(q.timer); this.pending = null; q.fire(null); } this.fr = null; this._pump(); }      // (what waits in the queue is refused there: the session is over)
  }
  return { build, finish, shim, linkFor, Session, WRAP, IO, nextCode, dataBytes };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = P1Debug;
