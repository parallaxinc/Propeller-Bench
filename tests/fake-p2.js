// A pretend P2 behind a pretend Web Serial port, for testing downloads without hardware.
// Installed into the page before it loads (page.addInitScript). It acts like the P2's ROM
// loader: a DTR edge resets it (it listens 100 ms after that, as the ROM does with a flash chip fitted); "> Prop_Chk 0 0 0 0 " soon after gets "Prop_Ver G";
// "> Prop_Txt 0 0 0 0 " then base64 lines ending in "?" (RAM, checksum checked) or "~"
// (flash). After a good RAM load it "runs" the program, which prints a line.
// The faults of a real port (v137, P2-Serial-Reliability.md), each switched on by a field of __fakeP2:
//   flood     the program streams DEBUG text (with "Prop_Ver Z" in it) until a reset; then a backlog of `backlog`
//             bytes still comes for `backlogMs` (the adapter's FIFO, the USB pipe, the queues) unless the reader
//             is cancelled - Web Serial's cancel discards the port's receive buffers
//   overrun   the next read ends with a BufferOverrunError (a new readable stream follows, as Chrome's does)
//   stall     writes never complete (a driver stuck under a flood)
//   wireBaud  writes are taken at once (a deep driver queue) and reach the P2 at this rate, 10 bits a byte
//   sigFail   setSignals throws
//   slowWrite each write takes its wire time at the port's rate before it completes
//   breakLoop a cog held at a breakpoint: its debugger repeats Phase 1 (456 bytes, cog 0) every 20 ms to keep the
//             host's window live, until a reset; two more frames still arrive after it (the queues). 52-byte writes
//             (the host's Phase 2) seen outside 'running' are counted in linkWrites
//   resetOn   'dtr' (default) or 'rts': the line the board's reset is wired to (a rising edge of it resets)
//   openRaises opening the port raises DTR and RTS, as Windows does: the release that follows is a reset edge of its own
//   chip      'p1': a P1 is on the port instead - its ROM booter (booter.src), modelled from the pulses each byte
//             makes on the wire at 115200 (short = 1, long = 0): two calibration pulses, 250 LFSR bits checked, 258
//             answers to $F9, the command / count / longs, the RAM checksum's answer once it has "computed" (60 ms),
//             for the EEPROM two more (300 ms, 150 ms); it listens from 40 to 300 ms after a reset. __fakeP2.p1 holds
//             { ram, eeprom, command, loads }; p1Mode 'corrupt' flips a bit of the image, 'noeeprom' fails programming
//   resetZeros the P2's TX pin floats low while it is in reset: zero bytes arrive just after the reset (four of them
//             look like the start of a debugger breakpoint message from cog 0)
(() => {
  const P2 = window.__fakeP2 = { opens: [], signals: [], ram: null, flash: null, typed: '', typedLoading: '', mode: 'ok', resets: 0, cancels: 0,
    flood: false, resetZeros: false, linkWrites: 0, breakLoop: false, resetOn: 'dtr', openRaises: false, backlog: 0, backlogMs: 0, overrun: false, stall: false, wireBaud: 0, sigFail: false, slowWrite: false, chkAt: [] };
  let brkT = 0, ctrl = null, rx = '', resetAt = -1e9, state = 'idle', dtr = false, rts = false, baud = 0, floodT = 0, backT = 0, backLeft = 0, wireQ = [], wireT = 0;
  const bytes = s => new Uint8Array([...s].map(c => c.charCodeAt(0)));
  const push = b => { try { ctrl && ctrl.enqueue(b); } catch {} };
  const send = s => setTimeout(() => push(bytes(s)), 1);
  const junk = n => { let s = ''; while (s.length < n) s += 'Cog0  DEBUG x = 12345 Prop_Ver Z\r\n'; return bytes(s.slice(0, n)); };
  function startFlood() { stopFlood(); floodT = setInterval(() => push(junk(4096)), 2); }
  function stopFlood() { clearInterval(floodT); floodT = 0; }
  function stopBacklog() { clearInterval(backT); backT = 0; backLeft = 0; }
  const frame = () => { const f = new Uint8Array(456).fill(0x11); f[0] = f[1] = f[2] = f[3] = 0; return f; };
  P2.startBreak = () => { clearInterval(brkT); brkT = setInterval(() => push(frame()), 20); };
  // ── the P1's booter ──
  const P1 = P2.p1 = { ram: null, eeprom: null, command: 0, loads: 0, typed: '' };
  let p1 = null;
  const p1Reset = () => { p1 = { stage: 'cal', lfsr: 0x50, count: 0, bits: [], longs: [], acks: [], aligned: false, first: true }; };
  const p1Step = () => { const b = p1.lfsr & 1; let p = p1.lfsr & 0xB2; p ^= p >> 4; p ^= p >> 2; p ^= p >> 1; p1.lfsr = ((p1.lfsr << 1) | (p & 1)) & 0xFF; return b; };
  const p1Tx = bit => push(new Uint8Array([0xFE | bit]));
  function p1Pulse(short) {
    const s = p1.stage;
    if (s === 'dead' || s === 'ran') return;
    if (s === 'cal') { if (++p1.count === 2) { p1.stage = 'in'; p1.count = 0; } }
    else if (s === 'in') { if (+short !== p1Step()) { p1.stage = 'dead'; return; } if (++p1.count === 250) { p1.stage = 'out'; p1.count = 0; } }
    else if (s === 'out') {
      if (++p1.count % 2) return;
      const k = p1.count / 2; p1Tx(k <= 250 ? p1Step() : k === 251 ? 1 : 0);          // then the version byte: 1
      if (k === 258) { p1.stage = 'longs'; p1.bits = []; }
    } else if (s === 'longs') {
      p1.bits.push(+short); if (p1.bits.length < 32) return;
      let v = 0; p1.bits.forEach((b, i) => { v = (v | (b << i)) >>> 0; }); p1.bits = []; p1.longs.push(v);
      if (p1.longs.length === 1 && !(v >= 1 && v <= 3)) { p1.stage = 'dead'; return; }
      if (p1.longs.length < 2 || p1.longs.length !== 2 + p1.longs[1]) return;
      const ram = new Uint8Array(32768), dv = new DataView(ram.buffer);
      p1.longs.slice(2).forEach((x, i) => dv.setUint32(i * 4, x, true));
      if (P2.p1Mode === 'corrupt') ram[20] ^= 1;
      const dbase = dv.getUint16(10, true);
      if (dbase >= 8 && dbase <= 32768) { dv.setUint32(dbase - 4, 0xFFF9FFFF, true); dv.setUint32(dbase - 8, 0xFFF9FFFF, true); }
      let sum = 0; for (const x of ram) sum += x;
      const ok = !(sum & 255), now = performance.now();
      P1.command = p1.longs[0]; P1.ram = ram; P1.loads++;
      p1.acks = [{ bit: ok ? 0 : 1, at: now + 60 }];
      if (ok && P1.command >= 2) { if (P2.p1Mode === 'noeeprom') p1.acks.push({ bit: 1, at: now + 200 }); else { p1.acks.push({ bit: 0, at: now + 360 }, { bit: 0, at: now + 510 }); P1.eeprom = ram.slice(); } }
      p1.stage = 'ack'; p1.aligned = false;
    } else if (s === 'ack') {
      if (performance.now() < p1.acks[0].at) { p1.aligned = false; return; }             // still busy: not listening
      if (!p1.aligned) { if (!short) { p1.aligned = true; p1.count = 0; } return; }
      if (++p1.count < 2) return;
      const a = p1.acks.shift(); p1Tx(a.bit); p1.aligned = false;
      if (a.bit) p1.stage = 'dead';
      else if (!p1.acks.length) { p1.stage = 'ran'; if (P2.p1Run) { if (P2.p1Live && P2.p1Live.stop) P2.p1Live.stop(); P2.p1Live = P2.p1Run(P1.ram, push); } else if (P1.command !== 2) setTimeout(() => push(bytes('Hello from the P1\r\n')), 30); }      // (p1Run: the test runs the loaded image - a simulated chip on this wire)
    }
  }
  function takeP1(b) {
    if (!p1) return;
    if (p1.stage === 'ran') { if (P2.p1Live) P2.p1Live.write(b); else P1.typed += String.fromCharCode(...b); return; }
    if (baud !== 115200 && !P2.p1AnyBaud) return;                                        // (the booter could make nothing of it; p1AnyBaud: it measures the bit time, as the real one does)
    if (p1.first) { p1.first = false; const since = performance.now() - resetAt; P2.chkAt.push(Math.round(since)); if (P2.mode === 'absent' || since < 40 || since > 300) p1.stage = 'dead'; }
    for (const byte of b) {
      let run = 0;
      for (let i = -1; i < 9; i++) { const lvl = i < 0 ? 0 : i === 8 ? 1 : (byte >> i) & 1; if (!lvl) run++; else if (run) { p1Pulse(run === 1); run = 0; } }
    }
  }
  const reset = () => {
    if (P2.p1Live) { if (P2.p1Live.stop) P2.p1Live.stop(); P2.p1Live = null; }
    if (P2.p2Live) { if (P2.p2Live.stop) P2.p2Live.stop(); P2.p2Live = null; }
    p1Reset();
    if (brkT) { clearInterval(brkT); brkT = 0; setTimeout(() => push(frame()), 3); setTimeout(() => push(frame()), 25); }
    P2.resets++; resetAt = performance.now(); state = 'idle'; rx = '';
    if (P2.resetZeros) setTimeout(() => push(new Uint8Array(12)), 1);
    if (floodT) { stopFlood(); if (P2.backlog) { backLeft = P2.backlog; const per = Math.ceil(P2.backlog / Math.max(1, P2.backlogMs / 2)); stopBacklog(); backLeft = P2.backlog; const t0 = performance.now(), all = P2.backlog, ms = Math.max(1, P2.backlogMs);
        // (by the clock, not by the count of timer turns: on a loaded machine a 2 ms timer comes late, and a backlog dealt out per turn went on
        // long past backlogMs - a stream no adapter's queue makes. Whatever is still owed at a turn is given, all of it by backlogMs.)
        backT = setInterval(() => { const due = Math.min(all, Math.ceil(all * (performance.now() - t0) / ms)), n = Math.max(0, due - (all - backLeft)); backLeft -= n; if (n) push(junk(n)); if (backLeft <= 0) stopBacklog(); }, 2); } }
  };
  function take(b) {
    if (P2.chip === 'p1') return takeP1(b);
    const s = String.fromCharCode(...b);
    if (state !== 'running' && b.length === 52) P2.linkWrites++;
    if (state === 'running') { P2.typed += s; if (P2.p2Live && P2.p2Live.write) P2.p2Live.write(b); return; }
    if (state === 'loading' && /^[^>A-Za-z0-9+/=?~\s]|^[a-z]$/.test(s) && s.length < 3) P2.typedLoading += s;
    rx += s;
    if (state === 'idle') {
      const i = rx.indexOf('> Prop_Chk 0 0 0 0 ');
      if (i >= 0) {
        rx = rx.slice(i + 19);
        const since = performance.now() - resetAt;
        P2.chkAt.push(Math.round(since));
        if (P2.mode !== 'absent' && since > 5 && since < 100) { state = 'ready'; if (backT) setTimeout(() => send('\r\nProp_Ver G\r\n'), 6); else send('\r\nProp_Ver G\r\n'); }   // (behind the stale bytes still coming, if any)
      }
    }
    if (state === 'ready') {
      const i = rx.indexOf('> Prop_Txt 0 0 0 0 ');
      if (i >= 0) { rx = rx.slice(i + 19); state = 'loading'; }
    }
    if (state === 'loading') {
      const end = rx.search(/[?~]/);
      if (end < 0) return;
      const term = rx[end], b64 = rx.slice(0, end).replace(/[>\s]/g, '');
      let bin;
      try { bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); } catch { bin = new Uint8Array(8); }   // (keys typed into the stream break it)
      if (P2.mode === 'corrupt') bin[100] ^= 1;
      rx = '';
      if (term === '~') { P2.flash = bin; state = 'running'; return; }
      let sum = 0;
      for (let o = 0; o < bin.length; o += 4) sum = (sum + (bin[o] | bin[o + 1] << 8 | bin[o + 2] << 16 | bin[o + 3] << 24)) >>> 0;
      if (sum !== 0x706F7250) { send('!'); state = 'idle'; return; }
      P2.ram = bin; state = 'running';
      if (P2.p2Run) { send('.'); if (P2.p2Live && P2.p2Live.stop) P2.p2Live.stop(); setTimeout(() => { if (state === 'running') P2.p2Live = P2.p2Run(bin, push, () => baud); }, 3); }      // (p2Run: the test runs the loaded image - a simulated P2 behind the port, v243)
      else
      send('.Hello from the P2\r\n');
      if (P2.flood) setTimeout(startFlood, 5);
    }
  }
  // the wire: a deep queue drained at wireBaud
  function wire(b) {
    wireQ.push(b);
    if (wireT) return;
    let t0 = performance.now(), sent = 0;
    wireT = setInterval(() => {
      const due = (performance.now() - t0) * P2.wireBaud / 10000;
      while (wireQ.length && sent + wireQ[0].length <= due) { const c = wireQ.shift(); sent += c.length; take(c); }
      if (!wireQ.length) { clearInterval(wireT); wireT = 0; }
    }, 2);
  }
  let readable = null;
  const newReadable = () => {
    readable = new ReadableStream({
      start(c) { ctrl = c; if (P2.overrun) { P2.overrun = false; setTimeout(() => { try { c.error(new DOMException('Buffer overrun', 'BufferOverrunError')); } catch {} ctrl = null; readable = null; }, 5); } },
      // Web Serial: cancelling the readable discards what the port has received and not delivered
      cancel() { P2.cancels++; stopBacklog(); ctrl = null; readable = null; },   // (port.readable then makes a new one, as Chrome's)
    });
  };
  const port = {
    isOpen: false,
    getInfo: () => ({ usbVendorId: 0x1a86, usbProductId: 0x55d3 }),
    get readable() { if (!this.isOpen) return null; if (!readable) newReadable(); return readable; },
    async open(o) {
      if (this.isOpen) throw new Error('The port is already open.');
      P2.opens.push(o.baudRate); baud = o.baudRate; this.isOpen = true; P2.bufferSize = o.bufferSize; if (P2.openRaises) dtr = rts = true;
      newReadable();
      this.writable = new WritableStream({ write(chunk) {
        if (P2.stall) return new Promise(() => {});
        if (P2.wireBaud) { wire(chunk); return; }
        if (P2.slowWrite) return new Promise(res => setTimeout(() => { take(chunk); res(); }, chunk.length * 10000 / baud));
        take(chunk);
      } });
      if (P2.flood && state === 'running') startFlood();
    },
    async close() { if (this.writable && this.writable.locked) throw new Error('Cannot close a locked stream'); try { ctrl && ctrl.close(); } catch {} ctrl = null; this.isOpen = false; this.writable = null; stopFlood(); stopBacklog(); },
    async setSignals(s) {
      if (P2.sigFail) throw new DOMException('Failed to set control signals.', 'NetworkError');
      P2.signals.push({ ...s, t: performance.now() });
      // the P2 resets on the RISING edge of the pin: the line released (false) after being asserted (true)
      let edge = false;
      if ('dataTerminalReady' in s) { if (dtr && !s.dataTerminalReady && P2.resetOn !== 'rts') edge = true; dtr = s.dataTerminalReady; }
      if ('requestToSend' in s) { if (rts && !s.requestToSend && P2.resetOn === 'rts') edge = true; rts = s.requestToSend; }
      if (edge) reset();
    },
    writable: null,
  };
  Object.defineProperty(navigator, 'serial', { value: {
    async requestPort() { return port; },
    async getPorts() { return P2.granted ? [port] : []; },
    addEventListener() {},
  } });
  P2.port = port;
})();
