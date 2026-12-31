// ─────────────────────────────────────────────────────────────────────────────
//  Download: send a compiled program to a P2 over a USB serial adapter
//  (Prop Plug or similar) using the browser's Web Serial API, then show what
//  the P2 sends back in the Terminal view.
//
//  The protocol is the P2 ROM loader's, timed as PNut v51 / PNut-Term-TS do it:
//    pulse DTR (the Prop Plug turns the edge into a reset pulse), wait 50 ms,
//    "> Prop_Chk 0 0 0 0 "  → the P2 answers "Prop_Ver G"
//    wait 15 ms, "> Prop_Txt 0 0 0 0 " then the image as base64 in 1 KB lines,
//    each starting with ">" to keep the autobaud locked, then
//      "?"  RAM: the image ends with a checksum long making all longs sum to
//           "Prop" ($706F7250); the P2 answers "." (good) or "!" (bad) and runs it
//      "~"  FLASH: the image is the flash loader followed by the program; the
//           loader checks its own checksum, writes the flash and runs the program
//
//  A P1 program (.spin) goes to a P1 by its ROM booter's protocol: loadP1 below.
// ─────────────────────────────────────────────────────────────────────────────

const P2 = {
  DOWNLOAD_BAUD: 2_000_000,
  CHECK_SUM: 0x706F7250,          // "Prop"
  LINE: 1024,                      // base64 characters per ">" line
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
const latin1 = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return s; };
const toBase64 = b => btoa(latin1(b));
const readLong = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const writeLong = (b, o, v) => { b[o] = v & 255; b[o + 1] = (v >>> 8) & 255; b[o + 2] = (v >>> 16) & 255; b[o + 3] = (v >>> 24) & 255; };

// RAM image: pad to whole longs, append the long that makes every long add up to "Prop"
// (v267-pre7) THE IDLE PROGRAMS the REAL side's Stop loads into RAM - Chip's own, as the app's compilers make them (tests/stop-idle-checks.js compiles
// these sources and compares the bytes):
//   P1 (28 bytes, 30 Dec 2026):   CON  _clkmode = rcslow          P2 (4 bytes, v268-pre7, 31 Dec 2026):   DAT  org
//                                 PUB idle                                                                     hubset #3
// P1: RCSLOW, and its one method returns at once - the interpreter stops cog 0: every cog stopped, about 20 kHz.
// P2 (Chip, 31 Dec 2026, of idle_p2.spin2 in his editor: "This can be the new P2 "Stop" program."; its one line: "hubset #3    'switch to PLL which is
// disabled (stops the clock)"): the clock source becomes the PLL, which is off - THE CHIP'S CLOCK STOPS and nothing runs until the next reset. (Until
// then the P2's was `CON _rcslow / DAT org / cogstop #0`, 68 bytes with the compiler's clock setter: RCSLOW, cog 0 stopped.)
// Either way every pin is an input as the reset left it. RAM only.
const IDLE_IMAGE = { src: { P1: "CON\n  _clkmode = rcslow\n\nPUB idle\n", P2: "DAT   org\n      hubset  #3    'switch to PLL which is disabled (stops the clock)\n" },
  P1: () => Uint8Array.from(atob('IE4AAAHNEAAcACQAGAAoAAwAAgAIAAAAMgAAAA=='), c => c.charCodeAt(0)),
  P2: () => Uint8Array.from(atob('AAZk/Q=='), c => c.charCodeAt(0)) };
function ramImage(binary) {
  const n = (binary.length + 3) & ~3, out = new Uint8Array(n + 4);
  out.set(binary);
  let sum = 0;
  for (let i = 0; i < n; i += 4) sum = (sum + readLong(out, i)) >>> 0;
  writeLong(out, n, (P2.CHECK_SUM - sum) >>> 0);
  return out;
}

// FLASH image: the flash loader, then the program padded to whole longs. The loader's
// long at $004 is a checksum making the whole image sum to zero; its long at $008 is a
// NOP, or (for DEBUG programs) a WRPIN that drives the DEBUG transmit pin high.
function flashImage(binary, loader, { debug = false, debugPinTx = 62 } = {}) {
  const n = (binary.length + 3) & ~3, out = new Uint8Array(loader.length + n);
  out.set(loader); out.set(binary, loader.length);
  writeLong(out, 8, debug ? (readLong(loader, 8) | debugPinTx) >>> 0 : 0);
  writeLong(out, 4, 0);
  let sum = 0;
  for (let i = 0; i < out.length; i += 4) sum = (sum - readLong(out, i)) >>> 0;
  writeLong(out, 4, sum);
  return out;
}

// numbers the program sets for itself: DEBUG_BAUD and DEBUG_PIN_TX in a CON block
function programSettings(source) {
  const num = name => {
    const m = new RegExp('\\b' + name + '\\s*=\\s*([$%]?[0-9A-Fa-f_]+)', 'i').exec(source);
    if (!m) return undefined;
    const t = m[1].replace(/_/g, '');
    return t[0] === '$' ? parseInt(t.slice(1), 16) : t[0] === '%' ? parseInt(t.slice(1), 2) : parseInt(t, 10);
  };
  return { debugBaud: num('debug_baud'), debugPinTx: num('debug_pin_tx'), debugPinRx: num('debug_pin_rx') };
}

// ── serial reliability (C:\Chip\P2Bench\P2-Serial-Reliability.md, PNut's SerialUnit.pas, v137) ─────────────────
// Rates every USB-UART adapter makes exactly (a CH343 asked for 5M makes 6M: every byte a framing error)
const P2_BAUDS = [9_600, 19_200, 38_400, 57_600, 115_200, 230_400, 250_000, 460_800, 500_000, 921_600, 1_000_000, 2_000_000, 3_000_000, 4_000_000, 6_000_000];
const baudOk = b => P2_BAUDS.includes(b);
const fmtBaud = b => b.toLocaleString('en-US').replace(/,/g, '_');
// a serial call that may never come back (a stalled driver): give up after ms with a message that says what to do
class SerialStuck extends Error {}
const STUCK = 'The serial adapter is not responding (its driver is stuck). Unplug it, plug it back in, then try again.';
const within = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new SerialStuck(STUCK)), ms); })]).finally(() => clearTimeout(t)); };
// receive errors Web Serial reports (each ends one read stream; the port goes on with a new one)
const RX_ERRS = { BufferOverrunError: 'receive buffer overrun: bytes lost', FramingError: 'framing error', BreakError: 'break', ParityError: 'parity error' };

// ── one serial port, read continuously ──────────────────────────────────────
class P2Serial {
  constructor() {
    this.port = null; this.isOpen = false; this.baud = 0; this.listeners = new Set(); this.errListeners = new Set();
    this.writer = null; this.reader = null; this.pumping = null; this.stuck = null; this.txDone = 0; this.lastRx = 0; this.onReader = null;
    (P2Serial.all = P2Serial.all || []).push(this);
  }
  get supported() { return !!(navigator.serial && navigator.serial.requestPort); }

  // (v263-pre4) a WCH adapter (USB maker $1A86: CH340, CH343, CH9102): its short name, else ''. Their Windows driver strands bytes from a browser (below).
  wch() { const i = this.port && this.port.getInfo ? this.port.getInfo() : {}; return i.usbVendorId === 0x1a86 ? ({ 0x7523: 'CH340', 0x55d3: 'CH343', 0x55d4: 'CH9102' }[i.usbProductId] || 'WCH') : ''; }
  describe() {
    if (!this.port) return 'no port';
    const i = this.port.getInfo ? this.port.getInfo() : {};
    const hex = v => v.toString(16).padStart(4, '0');
    const known = { '0403:6015': 'Prop Plug (FTDI)', '0403:6001': 'FTDI', '0403:6010': 'FTDI', '0403:6014': 'FTDI FT232H', '10c4:ea60': 'CP210x', '1a86:7523': 'CH340', '1a86:55d3': 'CH343', '1a86:55d4': 'CH9102' };
    if (i.usbVendorId === undefined) return 'serial port';
    const id = `${hex(i.usbVendorId)}:${hex(i.usbProductId)}`;
    return known[id] ? `${known[id]} ${id}` : `USB ${id}`;
  }

  // a port the page already has permission for, or (with a click) ask for one
  async ensurePort(ask) {
    if (this.port) return true;
    const granted = await navigator.serial.getPorts();
    if (granted.length === 1) { this.port = granted[0]; return true; }
    if (!ask) return false;
    try { this.port = await navigator.serial.requestPort(); return true; }
    catch { return false; }
  }
  async choosePort() {
    let p; try { p = await navigator.serial.requestPort(); } catch { return false; }
    if (p !== this.port) { await this.close(); this.port = p; this.stuck = null; }
    return true;
  }

  // the port is configured (rate, 8N1, a 1 MB receive buffer: over a second of 6M) and its reset lines released
  // before anything else happens to it - never a reset pulse from an unknown state
  async open(baud) {
    if (this.stuck) throw new SerialStuck(this.stuck);
    if (this.isOpen && this.baud === baud) return;
    if (this.isOpen) await this.close();
    if (this.stuck) throw new SerialStuck(this.stuck);
    const o = { baudRate: baud, bufferSize: 1 << 20 };
    try { await within(this.port.open(o), 3000); }
    catch (e) {
      if (e instanceof SerialStuck) { this.stuck = STUCK; throw e; }
      // still open from before (a close that didn't finish): close it properly and try once more
      if (!/already open/i.test(e.message)) throw e;
      try { await within(this.port.close(), 1000); } catch {}
      await within(this.port.open(o), 3000);
    }
    this.isOpen = true; this.baud = baud; this.txDone = 0;
    // leave the reset lines released (opening a port can raise them); a port that can't is reported at the reset
    try { await within(this.port.setSignals({ dataTerminalReady: false, requestToSend: false }), 1000); this.signalErr = null; }
    catch (e) { this.signalErr = e; }
    this.writer = this.port.writable.getWriter();
    this.pumping = this._pump();
  }
  async _pump() {
    while (this.isOpen && this.port && this.port.readable) {
      this.reader = this.port.readable.getReader();
      if (this.onReader) { this.onReader(); this.onReader = null; }
      try {
        for (;;) {
          const { value, done } = await this.reader.read();
          if (done) break;
          if (value && value.length) { this.lastRx = performance.now(); for (const fn of this.listeners) fn(value); }
        }
      } catch (e) {
        // a framing error, break or overrun ends one read stream: say so (lost bytes must not pass unnoticed), go on
        const what = e && RX_ERRS[e.name];
        if (what && this.isOpen) for (const fn of this.errListeners) fn(e.name, what);
      }
      finally { try { this.reader.releaseLock(); } catch {} this.reader = null; }
      // (a yield before the next stream: a port handing back a finished one must not spin the page on microtasks)
      await sleep(1);
    }
  }
  // Release everything in order, or the port stays open (and the adapter stuck) until the tab closes: the read
  // loop must have let go of its reader, and the writer its lock, before port.close() can succeed. Each step has a
  // time limit (a driver stalled under a flood can hold a call for ever): a port that doesn't let go is marked
  // stuck, reported by the next open, and freed by unplugging (the 'disconnect' event) or choosing a port again.
  async close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    const r = this.reader, w = this.writer;
    this.writer = null;
    try {
      if (r) await within(r.cancel().catch(() => {}), 1000);
      await within(Promise.resolve(this.pumping).catch(() => {}), 1000);
      if (w) { await within(w.ready.catch(() => {}), 1000); try { w.releaseLock(); } catch {} }
    } catch (e) { if (e instanceof SerialStuck) { this.stuck = STUCK; this.pumping = null; return; } }
    this.pumping = null;
    for (let i = 0; i < 3; i++) {
      try { await within(this.port.close(), 1000); return; }
      catch (e) { if (e instanceof SerialStuck) { this.stuck = STUCK; return; } if (/not open|closed/i.test(e.message)) return; await sleep(20); }
    }
  }
  async forget() { await this.close(); this.port = null; this.stuck = null; }
  // a write may wait for the wire (the browser's queue is small), never longer than its own wire time and 0.5 s
  // more without the driver taking it; txDone is when the bytes written so far will have left the wire (a driver
  // can take a whole program into its own queue at once: a timeout for the reply starts only then)
  async write(data) {
    if (!this.writer) throw new Error('The serial port is not open.');
    const b = typeof data === 'string' ? new TextEncoder().encode(data) : data;
    const ms = b.length * 10000 / this.baud;
    await within(this.writer.write(b), 500 + 2 * ms).catch(e => { if (e instanceof SerialStuck) this.stuck = STUCK; throw e; });
    const now = performance.now();
    this.txDone = Math.max(this.txDone, now) + ms;
  }
  // drop everything received and not yet read: the browser's queue and the system's (cancelling a reader discards
  // the port's receive buffers, Web Serial's readable cancel); the read loop starts a new reader at once
  async purgeRx() {
    const r = this.reader; if (!r || !this.isOpen) return;
    const next = new Promise(res => { this.onReader = res; });
    await within(r.cancel().catch(() => {}), 1000);
    await within(next, 1000).catch(e => { if (e instanceof SerialStuck) this.stuck = STUCK; throw e; });
  }
  // after a reset, the program that ran may have been streaming (6M DEBUG, say): what it sent is still on its way
  // - in the adapter's FIFO, the USB pipe, the system's and the browser's queues - and the P2's TX pin floats while
  // it is in reset. Read and discard for at least 15 ms and until the line has been quiet for 5 ms - at most 40 ms:
  // with a flash chip the ROM listens only ~100 ms before booting it, and a program booted from flash that streams
  // again would hold a quiet-line wait past that on every retry - then purge, which drops whatever is still queued.
  // Returns how many bytes were thrown away.
  async drain() {
    const t0 = performance.now(); let n = 0; const tap = b => { n += b.length; };
    this.listeners.add(tap);
    try {
      for (;;) {
        const now = performance.now();
        if (now - t0 >= 40 || (now - t0 >= 15 && now - Math.max(this.lastRx, t0) >= 5)) break;
        await sleep(2);
      }
    } finally { this.listeners.delete(tap); }
    await this.purgeRx();
    return n;
  }

  // the reset pulse: the line(s) asserted (the pins low) for 5 ms, then released - that rising edge resets the P2.
  // 'both' (the default since v139) pulses DTR and RTS together, as PNut does: boards wire reset to either, and a
  // pulse on the wrong one does nothing - every load that worked had been reset by the port's OPEN (which raises
  // both lines; open() releases them), so loads that reused the open port after a DEBUG run never reset the P2
  // until Stop closed it (Chip, v138). A port whose lines can't be set says so: "no P2 answered" would hide it
  // (the reliability notes, section 10)
  async reset(line = 'both') {
    const keys = line === 'rts' ? ['requestToSend'] : line === 'dtr' ? ['dataTerminalReady'] : ['dataTerminalReady', 'requestToSend'];
    const sig = v => Object.fromEntries(keys.map(k => [k, v]));
    try {
      if (this.signalErr) throw this.signalErr;
      await within(this.port.setSignals(sig(false)), 1000);
      await within(this.port.setSignals(sig(true)), 1000); await sleep(5);
      await within(this.port.setSignals(sig(false)), 1000);
    } catch (e) {
      if (e instanceof SerialStuck) { this.stuck = STUCK; throw e; }
      const name = line === 'rts' ? 'RTS' : line === 'dtr' ? 'DTR' : 'DTR and RTS';
      throw new Error(`Could not pulse ${name} on this port, so the P2 was not reset (${e.message || e}). Check the port.`);
    }
  }
}

// close the port when the page goes away, so the adapter is free for PNut, another tab or a terminal
if (typeof window !== 'undefined') window.addEventListener('pagehide', () => { for (const s of P2Serial.all || []) s.close(); });

// wait until test(text) matches, as soon as the bytes come (not on a timer's tick: a hidden tab's timers run
// once a second), looking once more at the deadline; the deadline moves out while bytes are still going out
function rxWaiter(serial) {
  let rx = '', wake = null;
  const tap = b => { rx += latin1(b); if (wake) wake(); };
  serial.listeners.add(tap);
  return {
    get text() { return rx; }, clear() { rx = ''; }, stop() { serial.listeners.delete(tap); },
    async until(test, ms, { afterTx = false } = {}) {
      let end = performance.now() + ms;
      for (;;) {
        const m = test(rx); if (m) return m;
        const now = performance.now();
        if (afterTx && serial.txDone + ms > end) end = serial.txDone + ms;
        if (now >= end) return test(rx) || null;
        await new Promise(res => { wake = res; setTimeout(res, Math.min(50, end - now)); });
        wake = null;
      }
    },
  };
}

// ── the loader ──────────────────────────────────────────────────────────────
// baud: the download's rate (2M, or the program's DEBUG_BAUD when that is lower and the image goes quickly enough
// at it, so the port need not be reopened after the load - a reopen can raise DTR and reset some boards)
async function loadP2(serial, image, { flash = false, resetLine = 'both', progress = () => {}, baud = P2.DOWNLOAD_BAUD } = {}) {
  await serial.open(baud);
  const rx = rxWaiter(serial);
  try {
    let ver = null, stale = 0;
    for (let attempt = 0; attempt < 3 && !ver; attempt++) {
      progress('Resetting the P2…');
      await serial.reset(resetLine);
      stale += await serial.drain();                  // the old program's tail, discarded (15 ms is enough for the ROM)
      rx.clear();
      await serial.write('> Prop_Chk 0 0 0 0 ');
      // the reply is searched for, not matched at byte 1: stray bytes may still come before it
      ver = await rx.until(s => /Prop_Ver (\w)/.exec(s), 150 + 320_000 / baud, { afterTx: true });
    }
    if (!ver) throw new Error('No Propeller 2 answered on this port. Check the cable, the power and the port, then try again.');
    await sleep(15);
    rx.clear();
    const text = toBase64(image);
    progress(`Sending ${image.length.toLocaleString()} bytes to ${flash ? 'flash' : 'RAM'}…`);
    await serial.write('> Prop_Txt 0 0 0 0 ');
    for (let i = 0; i < text.length; i += P2.LINE) await serial.write('>' + text.slice(i, i + P2.LINE));
    if (flash) { await serial.write('~'); return { version: ver[1], stale }; }
    await serial.write('?');
    // the checksum's answer: counted from when the image has left the wire, not from the last write
    const reply = await rx.until(s => /[.!]/.exec(s), 500 + 40_960_000 / baud, { afterTx: true });
    if (!reply) throw new Error('The P2 did not confirm the download.');
    if (reply[0] === '!') throw new Error('The P2 reported a checksum error; the download was corrupted. Try again, or a lower-speed cable or port.');
    // anything the program sent straight after the '.' belongs to the terminal
    const after = rx.text.slice(reply.index + 1);
    return { version: ver[1], after, stale };
  } finally {
    rx.stop();
  }
}

// ── the P1's loader ─────────────────────────────────────────────────────────
// The P1 ROM booter's protocol (booter.src in github.com/parallaxinc/Propeller_1_Design), at 115200 baud. Every bit
// is a low pulse on the wire: short (one bit time) = 1, long (two) = 0.
//   reset, wait 90 ms (the booter looks at its RX pin ~50 ms after reset, for 150 ms at 20 MHz RC)
//   $F9                 two calibration pulses, 1 and 2 bit times: the booter's threshold is their mean
//   250 x $FE / $FF     the LFSR's bits ("P", taps $B2), which the booter checks
//   258 x $F9           the booter answers one $FE / $FF to each: its next 250 LFSR bits, then 8 version bits
//   command, count, the image's longs: 3 bits a byte ($92 with the data in bits 0, 3 and 6), a long's 11th byte
//                       $F2 with two; command 1 = RAM and run, 2 = EEPROM and stop, 3 = EEPROM and run
//   $F9 every 20 ms     until the booter answers $FE (the RAM checksum is good) or $FF; for the EEPROM two more
//                       answers the same way: programmed, verified
const P1 = { BAUD: 115_200 };
function p1Lfsr(n, state = 0x50) {
  const bits = [];
  for (let i = 0; i < n; i++) {
    bits.push(state & 1);
    let p = state & 0xB2; p ^= p >> 4; p ^= p >> 2; p ^= p >> 1;
    state = ((state << 1) | (p & 1)) & 0xFF;
  }
  return { bits, state };
}
function p1Longs(longs) {
  const out = new Uint8Array(longs.length * 11);
  let o = 0;
  for (let v of longs) {
    for (let i = 0; i < 10; i++) { out[o++] = 0x92 | (v & 1) | ((v & 2) << 2) | ((v & 4) << 4); v >>>= 3; }
    out[o++] = 0xF2 | (v & 1) | ((v & 2) << 2);
  }
  return out;
}
// (baud, v226: the ROM's booter measures the bit time, so any rate does - the real-P1 debugger loads at the rate its
// kernel will talk at, because opening the port again at another rate resets the P1)
async function loadP1(serial, binary, { eeprom = false, resetLine = 'both', progress = () => {}, baud = P1.BAUD } = {}) {
  if (binary.length > 32768) throw new Error(`The program is ${binary.length.toLocaleString()} bytes: a P1 holds 32,768.`);
  await serial.open(baud);
  const rx = rxWaiter(serial);
  try {
    const out = p1Lfsr(250), back = p1Lfsr(250, out.state).bits;
    const hello = new Uint8Array(1 + 250 + 258).fill(0xF9);
    out.bits.forEach((b, i) => { hello[1 + i] = 0xFE | b; });
    let got = '';
    // (v229-pre1) an answer of the right length that is NOT the booter's is tried again as well (it was given up at once: on the
    // QuickStart the first load after the port was opened failed so - bytes of before among the answer - and the same load
    // went in a moment later, 1 Dec 2026)
    const right = s => { for (let i = 0; i < 250; i++) if ((s.charCodeAt(i) | 1) !== 0xFF || (s.charCodeAt(i) & 1) !== back[i]) return false; return true; };
    for (let attempt = 0; attempt < 3 && (got.length < 258 || !right(got)); attempt++) {
      progress('Resetting the P1…');
      await serial.reset(resetLine);
      const t = performance.now();
      await serial.drain();                             // the old program's tail, discarded (15 .. 40 ms)
      await sleep(Math.max(0, 90 - (performance.now() - t)));
      rx.clear();
      await serial.write(hello);
      got = (await rx.until(s => s.length >= 258 ? s : null, 400 * P1.BAUD / baud, { afterTx: true })) || rx.text;
    }
    if (got.length < 258) throw new Error(`No Propeller 1 answered on this port${got.length ? ` (${got.length} of 258 bytes came back)` : ''}. Check the cable, the power and the port, then try again.`);
    for (let i = 0; i < 250; i++) if ((got.charCodeAt(i) | 1) !== 0xFF || (got.charCodeAt(i) & 1) !== back[i]) throw new Error('Something answered on this port, but not as a Propeller 1 does.');
    let version = 0; for (let i = 0; i < 8; i++) version |= (got.charCodeAt(250 + i) & 1) << i;
    const n = (binary.length + 3) >> 2, padded = new Uint8Array(n * 4); padded.set(binary);
    const longs = [eeprom ? 3 : 1, n]; for (let i = 0; i < n; i++) longs.push(readLong(padded, i * 4));
    progress(`Sending ${binary.length.toLocaleString()} bytes to ${eeprom ? 'the EEPROM' : 'RAM'}…`);
    rx.clear();
    const data = p1Longs(longs);
    for (let i = 0; i < data.length; i += 4096) await serial.write(data.subarray(i, i + 4096));
    await sleep(Math.max(0, serial.txDone - performance.now()));
    // an answer: $F9 every 20 ms (the booter gives up after 100 ms without one) until a byte comes back
    const ack = async (ms, what) => {
      const end = performance.now() + ms;
      while (performance.now() < end) {
        await serial.write(new Uint8Array([0xF9]));
        const r = await rx.until(s => s.length ? s : null, 20);
        if (r) { rx.clear(); if (r.charCodeAt(0) === 0xFE) return; throw new Error(`The P1 reported an error: ${what}.`); }
      }
      throw new Error(`The P1 did not answer: ${what}.`);
    };
    await ack(3000, 'the RAM checksum (the download was corrupted)');
    if (eeprom) {
      progress('Programming the EEPROM…');
      await ack(10000, 'programming the EEPROM (is one fitted?)');
      progress('Verifying the EEPROM…');
      await ack(5000, 'verifying the EEPROM');
    }
    return { version, after: '' };
  } finally {
    rx.stop();
  }
}

// ── Terminal view and the Load RAM / Load Flash commands ────────────────────
function setupDownload({ ed, build, host, $, displays }) {
  const serial = new P2Serial();
  window.spin2serial = serial;
  window.spin2flashImage = flashImage;   // (the virtual P2's Load flash builds the same image: v154)
  let chip = 'P2';                       // what the last load went to: the words of Stop and Reset, and (P1) no DEBUG handling
  const out = $('term-out'), portEl = $('term-port');
  let text = '', pending = '', paused = false, raf = 0, loading = false;
  // (v252-pre5) green squiggles from the status line while a transfer to or from a real board is under way (src/iofx.js)
  const ioFx = on => { try { if (window.spin2ioFx) window.spin2ioFx(on); } catch {} };
  const MAX = 400_000;

  // incoming bytes → text; CR, LF and CRLF all end a line
  let lastCR = false;
  const pst = new DebugDisplays.Pst(); let pstOn = false;      // (v243) the Parallax Serial Terminal's cursor, for a P1's text
  const splitter = displays ? new DebugDisplays.LineSplitter(displays) : null;
  // breakpoint messages (a cog number 0..7 first) go to that cog's debugger window, and its replies back out
  // (its replies are dropped while a download or a reset is under way: they would land in the loader's stream)
  // PC_KEY / PC_MOUSE replies from the board's DEBUG windows (v155): out of the serial port to its RX pin
  // (v263-pre4; Chip, 26 Dec 2026, an evening on his real P2.) A P2 ON A WCH ADAPTER (CH343) CAN STAND FOR EVER AT A PC_KEY / PC_MOUSE REQUEST THE PAGE NEVER
  // SAW. What his tests showed, with test builds that tried things and are gone again (v263-pre1..3): the request IS sent; it is not lost; it lies below
  // the browser - the app holds nothing - until the P2 sends more, which it never does, for its debugger waits for the answer with no timeout (8 keys typed
  // to the board freed it, and the old request then came with the next one). Nothing a page can do without writing to the board hands it over: the port's
  // lines read, a new reader, the control lines set again as they are, the browser's reading begun again - none. Brave and Chrome alike. THE SAME P2 AND
  // PROGRAM ON AN FTDI PROP PLUG NEVER LOCK, and PNut on the CH343 never locks (but cannot reload without the adapter unplugged); WCH's newest driver
  // changed nothing. Chromium on Windows reads a port only when the driver announces a byte (SetCommMask(EV_RXCHAR), WaitCommEvent, then ReadFile); this
  // driver does not announce bytes that come as the wait is set up again. NOT THE APP'S TO CURE - and it sends a board nothing its program did not ask
  // for (his rule). SO IT SAYS SO, ONCE A LOAD: on a WCH adapter, a P2 that asked 10 times or more in its last second and then sends nothing for 2 s. Not a
  // P1, not while an AIWAIT answer is held on purpose, not on any other adapter. (A program that asks fast and then pauses 2 s without a word gets the
  // line too, once: it cannot be told apart - hence "may be".)
  const stall = { t: [], said: false };
  if (displays) displays.reply = b => { const now = performance.now(); stall.t.push(now); if (stall.t.length > 40) stall.t.shift(); if (!paused && !loading) serial.write(new Uint8Array(b)).catch(() => {}); };
  if (displays) setInterval(() => {
    if (!serial.isOpen || paused || loading || chip !== 'P2') { stall.t.length = 0; return; }                 // (every load sets stall.said false, where it sets loading)
    if (stall.said || !stall.t.length || (displays.aiHeld && displays.aiHeld.length)) return;
    const wch = serial.wch(); if (!wch) return;
    const now = performance.now(), last = serial.lastRx;
    if (now - last < (window.__stallMs || 2000) || stall.t.filter(t => t > last - 1000).length < 10) return;
    stall.said = true;
    pending += (text.endsWith('\n') || pending.endsWith('\n') || (!text && !pending) ? '' : '\n') + `── the P2 may be waiting for an answer to a request this ${wch} adapter's Windows driver has not handed to the browser (a known fault; an FTDI Prop Plug does not have it) ──\n`;
    if (!raf) raf = requestAnimationFrame(flush);
  }, 250);
  let link = displays && DebugDisplays.DebuggerLink.available() ? new DebugDisplays.DebuggerLink(displays, b => { if (!paused && !loading) serial.write(b).catch(() => {}); }) : null;
  let dbgFilter = null, dbgKey = null;
  const dbgEnd = () => { const on = !!dbgFilter; dbgFilter = null; dbgKey = null; if (on && window.spin2p1dbg) window.spin2p1dbg.ended(); };      // (a reset, a new load, the port let go: the session is over)
  // (v252) THE TERMINAL NOTICES A BAUD MISMATCH (src/baudcheck.js): garbled text or framing errors from the board are
  // said once a connection, with the rate the program's source seems to use and a button that switches to it
  const garble = window.BaudCheck ? window.BaudCheck.watch({ onGarble: info => {
    const B = window.BaudCheck, src = (build.last && build.last.source) || (typeof ed !== 'undefined' && ed.text) || '';
    const prog = B.guess(src), cur = serial.baud || 0;
    const why = B.garbleText(cur, prog, info.frames >= 4 ? info.frames + ' framing errors' : '').replace(/"/g, '&quot;');
    let html = `<span title="${why}">${B.shortText(cur, prog)}</span>`;
    if (prog && prog !== cur) html += ' ' + B.act(`Use ${B.fmt(prog)} baud`, () => { B.pick($('term-baud'), prog); garble.reset(); build.setStatus(`Terminal: ${B.fmt(prog)} baud`, 'ok'); }, 'Set the Terminal to this rate (the Baud list above the text)');
    build.setStatus(html, 'err');
  } }) : null;
  function feed(bytes) {
    // muted (a download, a reset): nothing reaches the debugger link either - the zero bytes the P2's floating TX pin
    // gives at a reset look like a cog-0 breakpoint message, and an armed link swallowed the next program's DEBUG
    // text and answered into the download until Stop reset it (v138)
    if (paused) return;
    if (dbgFilter) { bytes = dbgFilter(bytes); if (!bytes || !bytes.length) return; }      // (v226: the real-P1 debugger's answers come out of the stream; the program's text goes on)
    if (link && chip === 'P2') bytes = link.feed(bytes);      // (a P1 has no debugger: its bytes 0..7 are a terminal's)
    if (garble && !loading && bytes.length) garble.feed(bytes, chip === 'P1');
    let s = '';
    if (chip === 'P1') {                         // (v243) a P1's bytes below 32 are the Parallax Serial Terminal's: home, clear, position...
      pending += pst.code(bytes); pstOn = true;
      if (!raf) raf = requestAnimationFrame(flush);
      return;
    }
    for (const c of bytes) {
      if (c === 13) { s += '\n'; lastCR = true; continue; }
      if (c === 10) { if (!lastCR) s += '\n'; lastCR = false; continue; }
      lastCR = false;
      if (c === 8) { s += '\b'; continue; }
      if (c === 9 || c >= 32) s += String.fromCharCode(c);
    }
    if (splitter && chip === 'P2') s = splitter.feed(s);      // DEBUG display commands go to their windows
    pending += s;
    if (!raf) raf = requestAnimationFrame(flush);
  }
  // a backspace (byte 8) rubs out the character before it, but not a line end. (This was a regex whose \b meant
  // "word boundary", not backspace, so it never removed the byte 8 and looped for ever: DEBUG(8) hung the page.)
  function backspaces(t) {
    const out = [];
    for (const ch of t) { if (ch === '\x08') { if (out.length && out[out.length - 1] !== '\n') out.pop(); } else out.push(ch); }
    return out.join('');
  }
  // (v230) the page holds the text in blocks and only the open one is written (DebugDisplays.TermView): a frame costs what
  // came, not what is there. draw(keep): the first `keep` characters of text are as they were at the last draw.
  const view = new DebugDisplays.TermView(out);
  let gone = 0;                                  // how many characters have left the front since the page began (for a reader's place: textStart)
  function draw(keep) { view.update(text, DebugDisplays.showCommands, false, keep); }
  function flush() {
    raf = 0;
    if (!pending) return;
    const stick = out.scrollTop + out.clientHeight >= out.scrollHeight - 4;
    let keep = text.length;
    if (pstOn && /[\uE000-\uE1FF\x08]/.test(pending) || !pst.end) {      // (v243) a P1's cursor codes: the text is written where the cursor is
      text = pst.apply(text, pending); keep = pst.keep;
      if (pst.wiped) { gone += pst.wiped; view.clear(); }
    } else if (pending.includes('\x08')) {             // a backspace reaches no further back than its line's start
      keep = text.lastIndexOf('\n') + 1;
      text = text.slice(0, keep) + backspaces(text.slice(keep) + pending);
    } else text += pending;
    pending = '';
    if (text.length > MAX) {
      const was = text;
      text = DebugDisplays.trim(text, MAX);
      if (text.length > MAX) text = text.slice(-Math.floor(MAX * 0.75));      // (one line with no end, longer than all of it)
      const cut = was.length - text.length;
      gone += cut;
      pst.cut(cut);
      if (was.endsWith(text)) { view.update(was, DebugDisplays.showCommands, false, keep); view.dropFront(cut, text); }   // only the front went: its blocks go
      else draw(0);                                                            // (window commands were taken out of the middle)
    } else draw(keep);
    if (stick) out.scrollTop = out.scrollHeight;
  }
  window.addEventListener('spin2-show-commands', () => draw(0));
  serial.listeners.add(feed);
  // receive errors (an overrun loses bytes; framing errors and breaks come with a reset or a wrong baud): a line in
  // the terminal, counted per burst, so nothing is lost without a word - not while loading (a reset makes them)
  const rxErr = {}; let rxErrT = 0;
  serial.errListeners.add((name, what) => {
    if (paused || loading) return;
    if (garble && /fram|break|parity/i.test(what)) garble.framing();
    rxErr[what] = (rxErr[what] || 0) + 1;
    if (!rxErrT) rxErrT = setTimeout(() => {
      rxErrT = 0;
      const t = Object.entries(rxErr).map(([w, n]) => (n > 1 ? n + ' x ' : '') + w).join(', ');
      for (const k in rxErr) delete rxErr[k];
      pending += (text.endsWith('\n') || pending.endsWith('\n') || (!text && !pending) ? '' : '\n') + '── serial: ' + t + ' ──\n';
      if (!raf) raf = requestAnimationFrame(flush);
    }, 250);
  });

  function showPort() {
    try { stopLook(); } catch (e) {}      // (Stop is ready while a port is chosen; before its button is known - the first call at the page's start - nothing)
    portEl.textContent = serial.port ? `${serial.describe()}${serial.stuck ? ' · not responding' : serial.isOpen ? ` · ${serial.baud.toLocaleString()} baud` : ''}` : 'no port chosen';
    portEl.classList.toggle('live', serial.isOpen);
    const b = $('term-disconnect');
    if (b) { b.textContent = serial.isOpen ? 'Disconnect' : 'Connect'; b.title = serial.isOpen ? 'Release the serial port' : 'Open the serial port and listen to the P2'; }
  }
  function unsupported() {
    build.setView('terminal');
    const inFrame = window.self !== window.top;
    build.setStatus(inFrame
      ? 'Serial ports are blocked inside this viewer. Download the HTML file and open it in Chrome or Edge, or use the desktop app.'
      : 'This browser has no serial-port support. Use Chrome or Edge (or Firefox 151+ with its Web Serial add-on), or the desktop app.', 'err');
  }
  const blocked = e => /security|permission|not allowed|policy/i.test(e && (e.name + ' ' + e.message));

  async function terminalBaud(result) {
    const sel = $('term-baud').value;
    if (sel !== 'auto') return +sel;
    if (result ? result.chip === 'p1' : chip === 'P1') return P1.BAUD;   // (a P1 program: the usual terminal rate)
    const s = programSettings(result ? result.source : ed.text);
    return s.debugBaud || P2.DOWNLOAD_BAUD;   // PNut uses the download speed unless DEBUG_BAUD says otherwise
  }
  // a DEBUG_BAUD no USB adapter makes exactly is refused before the load (a CH343 asked for 5M makes 6M)
  function badBaud(baud) {
    return baudOk(baud) ? null : `DEBUG_BAUD = ${fmtBaud(baud)} is not a rate USB serial adapters make exactly (they round it, and every byte comes out garbled). Use one of: ${P2_BAUDS.map(fmtBaud).join(', ')}.`;
  }
  // the download's rate: 2M, or the DEBUG rate when that is lower and the image takes under 3 s at it - the port
  // then stays as it is for the program's output (no reopen: that can raise DTR and reset some boards)
  const loadBaud = (debugBaud, bytes) => debugBaud && debugBaud < P2.DOWNLOAD_BAUD && Math.ceil(bytes / 3) * 4 * 10 / debugBaud < 3 ? debugBaud : P2.DOWNLOAD_BAUD;

  // after a download the program runs on the P2; Stop resets it (a RAM program is gone; a program in flash
  // boots again), closes the DEBUG windows and drops any DEBUG/debugger traffic still in flight
  let running = false;
  const stopBtn = $('tb-hwstop');
  // (v262-pre1; Chip, 25 Dec 2026 19:28: "Ha!!!! That is what we need to do.") THE REAL SIDE'S Stop IS ALWAYS SHOWN, in its place and size: with no run or
  // debug session on the real board it is DIMMED (disabled: no press, no Tab stop) and its hover says why; with one alive it is as it was. Nothing in the bar
  // moves when a real run starts or ends. (v261 kept its room empty while it was hidden: an empty stretch in a frame reads as something missing.)
  // (v267-pre8; Chip, 30 Dec 2026: "Can the Stop button always be ready? ... Maybe the only thing we'd need is a valid port and then we would Stop based on P1
  // or P2 mode.") Stop IS READY WHENEVER A SERIAL PORT IS CHOSEN - a chip running what its EEPROM or flash holds, started by nobody here, can be put to rest
  // too; with no port chosen it is dimmed and says so. Which chip's idle program it loads: the one that was loaded here, else the page's (the top file's kind).
  const IDLE = 'No serial port is chosen: choose one with the port button, then Stop can put the chip to rest';
  function stopLook() { const b = stopBtn; if (!b) return; const on = running || !!serial.port; b.hidden = false; b.disabled = !on;
    if (b._run === undefined) b._run = { p2: b.dataset.p2Title !== undefined ? b.dataset.p2Title : b.title, p1: b.dataset.p1Title };      // (its two hovers while it is ready: the P2's and the P1's)
    b.dataset.p2Title = on ? b._run.p2 : IDLE; b.dataset.p1Title = on ? b._run.p1 : IDLE; b.title = on ? (document.body.dataset.chip === 'p1' ? b._run.p1 : b._run.p2) : IDLE; }
  function showRunning(on) { running = on; stopLook(); }
  showRunning(false);
  async function stop() {
    if (loading) return;
    if (!running) chip = document.body.dataset.chip === 'p1' ? 'P1' : 'P2';      // (nothing loaded from here: the page's chip - the top file's kind)
    showRunning(false);
    dbgEnd();
    if (displays) displays.closeAll();
    if (link) link.reset();
    paused = true;
    let err = null;                               // (a reset that failed is said, not swallowed: the P2 is still running)
    // (v267-pre7; Chip, 27 Dec 2026: "we should augment the Stop button to not just end debugging, but to download a program which runs the propeller in a
    // loop in RCSLOW mode. It would be nice to be able to stop the chips, rather than keep some code running that might be moving motors, making noise, etc.")
    // STOP PUTS THE CHIP TO REST: the reset is the loader's own, and after it the IDLE PROGRAM goes into RAM (IDLE_IMAGE above: his two programs of 30 Dec -
    // the P1 on its slow clock with every cog stopped, the P2 with its clock stopped; every pin an input). What is stored in the EEPROM / flash does NOT start again; it is not touched, and runs at the
    // next reset or power-up. Then the port is let go (30 Dec: "Why keep the port open? It can reconnect for a download, right?"). If the chip does not take
    // the idle program (no answer: another chip than the program's kind, no power), it has still been reset - said so, with what it then does.
    let idle = false, why = '';
    try {
      if (!serial.isOpen && serial.port) await serial.open(await terminalBaud(build.last));   // (the port let go by Disconnect while the program ran)
      if (serial.isOpen) {
        try { if (chip === 'P1') await loadP1(serial, IDLE_IMAGE.P1(), { resetLine: $('term-reset-line').value }); else await loadP2(serial, ramImage(IDLE_IMAGE.P2()), { resetLine: $('term-reset-line').value }); idle = true; }
        catch (e) { why = String((e && e.message) || e); await serial.reset($('term-reset-line').value); }      // (not idled: at least reset, as Stop always did)
        await serial.drain();     // what the old program sent is still on its way: discarded
      }
    } catch (e) { err = e; }
    if (link) link.reset();
    paused = false;
    text += (text && !text.endsWith('\n') ? '\n' : '') + (err ? '── not stopped: the reset failed ──\n' : idle ? `── stopped (${chip} idle) ──\n` : `── stopped (${chip} reset) ──\n`);
    draw();
    try { await serial.close(); } catch {}
    showPort();
    const stored = chip === 'P1' ? 'EEPROM' : 'flash';
    if (err) build.setStatus(blocked(err) ? 'Serial ports are blocked here.' : err.message, 'err');
    else if (idle) build.setStatus(chip === 'P1' ? 'P1 stopped: idling in RCSLOW, every cog stopped (RAM only), the serial port released' : 'P2 stopped: its clock stopped (RAM only), the DEBUG windows closed, the serial port released', 'ok');      // (v268-pre7: the P2's idle program stops the clock)
    else build.setStatus(`${chip} stopped: reset${chip === 'P1' ? '' : ', the DEBUG windows closed'} and the serial port released - it did not take the idle program (${why.slice(0, 90)}), so it boots from its ${stored} again`, 'ok');
  }
  if (stopBtn) stopBtn.addEventListener('click', stop);

  async function load(flash) {
    if (loading) return;
    dbgEnd();
    if (!serial.supported) return unsupported();
    try { if (!(await serial.ensurePort(true))) { noPort(); return; } }
    catch (e) { if (blocked(e)) return unsupported(); throw e; }
    showPort();
    // (a binary image taken with the toolbar's "Load binary...": that file goes to the P2 as it is - no compile, no
    // DEBUG handling. For flash the loader comes from the compiler, by way of the editor's program)
    const held = window.spin2raw && window.spin2raw.image;
    let r;
    if (held && held.p1) r = { chip: 'p1', binary: held.bytes, top: held.name, debug: false, source: '', map: null };      // (v219: a P1 image goes to a P1 as it is)
    else if (held) { let fl = null; if (flash) { const c = (build.last && build.last.flashLoader ? build.last : await build.ensureCompiled()); fl = c && c.flashLoader; if (!fl) { build.setStatus('Load Flash needs the compiler\'s flash loader: have a program in the editor that compiles, then try again.', 'err'); return; } }
      r = { binary: held.bytes, top: held.name, debug: false, source: '', flashLoader: fl }; }
    else r = await build.ensureCompiled({ p1: true });
    if (!r) return;                                    // the compile reported why
    if (r.chip === 'p1') return loadToP1(r, flash);
    chip = 'P2';
    if (flash && !r.flashLoader) { build.setStatus('This compiler build has no flash loader.', 'err'); return; }
    const set = programSettings(r.source);
    // (v262-pre3; his word of 25 Dec 22:39, rule 9: "AFTER Load RAM THE PORT STAYS OPEN AND LISTENING ON BOTH CHIPS") `listen`: the rate the Terminal listens at
    // after the load - the Terminal's Baud, or on "auto" the program's DEBUG_BAUD, else the download's own 2M (PNut's rule) - for a DEBUG program as before,
    // AND NOW FOR ANY PROGRAM: the P2's port was let go after a load without DEBUG and a person had to find Connect to see what the board printed; the P1's
    // stayed open. The load goes at that rate when it can (loadBaud), so that the port need not be opened again (that can raise DTR and reset some boards).
    const listen = await terminalBaud(r), dbgBaud = r.debug ? listen : 0, bad = r.debug && badBaud(dbgBaud);
    if (bad) { build.setView('terminal'); build.setStatus(bad, 'err'); return; }
    const image = flash ? flashImage(r.binary, r.flashLoader, { debug: r.debug, debugPinTx: set.debugPinTx ?? 62 }) : ramImage(r.binary);
    loading = true; stall.said = false; ioFx(true); if (garble) garble.reset(); paused = true;
    if (displays) displays.closeAll();
    if (link) link.reset();
    clearTerm();                                      // a fresh terminal for each download
    build.setView('terminal');
    const t0 = performance.now();
    try {
      const res = await loadP2(serial, image, { flash, resetLine: $('term-reset-line').value, progress: m => build.setStatus(m, 'busy'), baud: loadBaud(listen, image.length) });
      const ms = Math.round(performance.now() - t0);
      build.setStatus(`✓ ${r.top} loaded into ${flash ? 'flash' : 'RAM'} — ${image.length.toLocaleString()} bytes in ${ms} ms${r.debug ? ' · DEBUG' : ''}`, 'ok');
      text += (text && !text.endsWith('\n') ? '\n' : '') + `── ${r.top} → ${flash ? 'flash' : 'RAM'} ──\n`;
      draw();
      showRunning(true);
      // THE PORT IS KEPT, LISTENING, after every load (a DEBUG program's as before; rule 9): what the program prints shows in the Terminal with nothing more
      // to press. Stop resets the chip and lets the port go; Disconnect in the Terminal's bar lets it go and leaves the program running.
      if (listen !== serial.baud) await serial.open(listen);   // (a reopen can raise DTR and reset some boards: loadBaud avoids it where it can)
      if (link) link.reset();
      paused = false;
      if (res.after) feed(new Uint8Array([...res.after].map(c => c.charCodeAt(0))));
    } catch (e) {
      paused = false;
      build.setStatus(blocked(e) ? 'Serial ports are blocked here.' : e.message, 'err');
    } finally {
      loading = false; ioFx(false); showPort();
    }
  }

  // a P1 program: into RAM, or (Load Flash) into its EEPROM, and run. The port stays open at the terminal's rate
  // (115200 unless the bar says otherwise) for what the program prints; Stop resets the P1, puts it to rest (the idle program) and lets the port go.
  async function loadToP1(r, eeprom) {
    loading = true; stall.said = false; ioFx(true); if (garble) garble.reset(); paused = true; chip = 'P1';
    if (displays) displays.closeAll();
    if (link) link.reset();
    clearTerm();
    build.setView('terminal');
    const t0 = performance.now(), where = eeprom ? 'the EEPROM' : 'RAM';
    try {
      const res = await loadP1(serial, r.binary, { eeprom, resetLine: $('term-reset-line').value, progress: m => build.setStatus(m, 'busy') });
      const ms = Math.round(performance.now() - t0);
      build.setStatus(`✓ ${r.top} loaded into the P1's ${eeprom ? 'EEPROM (programmed and verified)' : 'RAM'} — ${r.binary.length.toLocaleString()} bytes in ${ms.toLocaleString()} ms`, 'ok');
      text += (text && !text.endsWith('\n') ? '\n' : '') + `── ${r.top} → P1 ${eeprom ? 'EEPROM' : 'RAM'} ──\n`;
      draw(); pst.start(text.length);      // (v243: home is under this line)
      showRunning(true);
      const baud = await terminalBaud(r);
      if (baud !== serial.baud) await serial.open(baud);
      paused = false;
    } catch (e) {
      paused = false;
      build.setStatus(blocked(e) ? 'Serial ports are blocked here.' : e.message, 'err');
    } finally {
      loading = false; ioFx(false); showPort();
    }
  }

  // (v226) the real-P1 debugger (src/p1debug-ui.js): its debug build into RAM, the port then open at the kernel's
  // rate; what arrives goes through `filter` (the session takes its answers out), keys go to `key`. -> true when loaded
  async function loadP1Debug(r, baud, filter, key) {
    if (loading) return false;
    if (!serial.supported) { unsupported(); return false; }
    try { if (!(await serial.ensurePort(true))) { noPort(); return false; } }
    catch (e) { if (blocked(e)) { unsupported(); return false; } throw e; }
    showPort();
    loading = true; stall.said = false; ioFx(true); if (garble) garble.reset(); paused = true; chip = 'P1'; dbgEnd();
    if (displays) displays.closeAll();
    if (link) link.reset();
    clearTerm(); build.setView('terminal');
    try {
      await loadP1(serial, r.binary, { eeprom: false, baud, resetLine: $('term-reset-line').value, progress: m => build.setStatus(m, 'busy') });
      text += `── ${r.top} → P1 RAM, with the debugger ──\n`;
      draw(); pst.start(text.length);      // (v243: home is under this line)
      showRunning(true);
      if (baud !== serial.baud) await serial.open(baud);
      dbgFilter = filter; dbgKey = key; paused = false;
      return true;
    } catch (e) {
      paused = false; build.setStatus(blocked(e) ? 'Serial ports are blocked here.' : e.message, 'err'); return false;
    } finally { loading = false; ioFx(false); showPort(); }
  }
  const dbgLink = { load: loadP1Debug, write: b => serial.write(b), end() { dbgFilter = null; dbgKey = null; }, get on() { return !!dbgFilter; } };

  // load a program into RAM and collect what it sends until `until` matches or the time runs out (the Bench
  // command uses this). The text also shows in the terminal as usual. Returns the raw text received.
  async function capture(binary, source, { until = /\bDONE\b/, timeoutMs = 15000, title = 'program' } = {}) {
    if (loading) throw new Error('A download is already in progress.');
    if (!serial.supported) throw new Error('This browser has no serial-port support (use Chrome or Edge).');
    if (!(await serial.ensurePort(true))) { noPort(); throw new Error(NO_PORT); }
    showPort();
    const image = ramImage(binary);
    const dbgBaud = programSettings(source).debugBaud || P2.DOWNLOAD_BAUD, bad = badBaud(dbgBaud);
    if (bad) throw new Error(bad);
    let got = '';
    const tap = bytes => { for (const c of bytes) got += String.fromCharCode(c); };
    loading = true; stall.said = false; ioFx(true); if (garble) garble.reset(); paused = true;
    if (displays) displays.closeAll();
    if (link) link.reset();
    clearTerm();
    build.setView('terminal');
    try {
      const res = await loadP2(serial, image, { flash: false, resetLine: $('term-reset-line').value, progress: m => build.setStatus(m, 'busy'), baud: loadBaud(dbgBaud, image.length) });
      text += (text && !text.endsWith('\n') ? '\n' : '') + `── ${title} → RAM ──\n`;
      draw();
      if (link) link.reset();
      serial.listeners.add(tap);
      if (res.after) { got += res.after; feed(new Uint8Array([...res.after].map(c => c.charCodeAt(0)))); }
      if (dbgBaud !== serial.baud) await serial.open(dbgBaud);
      paused = false;
      showRunning(true);
      const t0 = performance.now();
      while (!until.test(got) && performance.now() - t0 < timeoutMs) await sleep(50);
      await sleep(100);                              // the rest of the last line
      return { text: got, timedOut: !until.test(got) };
    } finally {
      serial.listeners.delete(tap);
      paused = false; loading = false; ioFx(false); showPort();
    }
  }

  // (v261-pre6, lane 6; the newcomer's stopper 10: Load RAM with no port said "No serial port chosen." in small red, away from the button, and not what
  // to do) NO PORT: the words say where the port is chosen, and that button is ringed for a moment as Show me rings a thing (src/help.js)
  const NO_PORT = 'No serial port chosen: click "no port" in the REAL group on the top bar and pick your board\'s port.';
  function noPort() { build.setStatus('No serial port chosen: click <b>no port</b> in the REAL group on the top bar and pick your board\'s port.', 'err');
    try { if (window.benchSay) window.benchSay(NO_PORT); } catch (x) {}      // (the bottom panel may be put away: the status line is always there)
    try { if (window.spin2help && window.spin2help.show) window.spin2help.show('#tb-realport'); } catch (x) {} }
  // typing in the terminal sends keys to the P2
  out.addEventListener('keydown', async e => {
    if (!serial.isOpen || loading || e.ctrlKey || e.metaKey || e.altKey) return;
    let s = null;
    // (v261-pre3, the comfort audit, lane 6: rules A and J; lane 3's finding) Tab is the board's, but Shift+Tab is not: a board has no use for it, and
    // with both taken the keyboard could not leave the Terminal's text. Shift+Tab goes back to the control before it, as anywhere.
    if (e.key === 'Tab' && e.shiftKey) return;
    if (e.key === 'Enter') s = '\r'; else if (e.key === 'Backspace') s = '\b'; else if (e.key === 'Tab') s = '\t';
    else if (e.key === 'Escape') s = '\x1b'; else if (e.key.length === 1) s = e.key;
    if (s === null) return;
    e.preventDefault();
    if (dbgKey) { dbgKey(s.charCodeAt(0)); return; }      // (the real-P1 debugger passes keys on through its kernel)
    try { await serial.write(s); } catch {}
  });
  // (v261-pre5, lane 6; lane 1's answer to Q6-4 from his word of 22:30) THE TERMINAL TAKES A PASTE, as the Virtual chip's does: the clipboard's text is
  // sent to the board as if typed (a line end is Enter, CR). By Ctrl+V with the keyboard in the pane, and by Paste of the pane's right-click menu
  // (window.benchFieldMenu, src/app.js, which asks the pane: out.benchPaste(text) sends, out.benchPasteWhy() says why it cannot, or '').
  const pasteWhy = () => !serial.isOpen ? 'No port is open: choose the board\'s port first' : loading ? 'A download is in progress' : '';
  const pasteText = async text => { if (pasteWhy()) return false; const t = String(text || '').replace(/\r?\n/g, '\r'); if (!t) return false;
    if (dbgKey) { for (const ch of t) dbgKey(ch.charCodeAt(0) & 255); return true; }      // (the real-P1 debugger passes keys on through its kernel)
    try { await serial.write(t); return true; } catch { return false; } };
  out.benchPaste = pasteText; out.benchPasteWhy = pasteWhy;
  out.addEventListener('paste', e => { const t = e.clipboardData ? e.clipboardData.getData('text') : ''; e.preventDefault(); if (pasteWhy()) { if (window.benchSay) window.benchSay('Nothing was sent to the board. ' + pasteWhy() + '.'); return; } pasteText(t); });
  const busyLoad = () => { if (!loading) return false; build.setStatus('A download is in progress: wait for it to finish.', 'busy'); return true; };
  $('term-choose').addEventListener('click', async () => {
    if (busyLoad()) return;
    if (!serial.supported) return unsupported();
    try { await serial.choosePort(); } catch (e) { if (blocked(e)) return unsupported(); }
    showPort();
  });
  $('term-reset').addEventListener('click', async () => {
    if (busyLoad()) return;
    dbgEnd();
    if (!serial.supported) return unsupported();
    try {
      if (!(await serial.ensurePort(true))) return;
      if (!serial.isOpen) await serial.open(await terminalBaud(null));
      // muted while the old program's tail and the reset's garbage are drained away, as Stop does
      paused = true; if (link) link.reset();
      try { await serial.reset($('term-reset-line').value); await serial.drain(); } finally { paused = false; if (link) link.reset(); }
      build.setStatus(chip + ' reset', 'ok');
    } catch (e) { build.setStatus(blocked(e) ? 'Serial ports are blocked here.' : e.message, 'err'); }
    showPort();
  });
  function clearTerm() { gone += text.length; text = ''; pending = ''; view.clear(); pst.start(0); }
  $('term-clear').addEventListener('click', () => { clearTerm(); out.focus(); });
  // Disconnect / Connect: the port is held while loading, while a loaded program runs (any program, since v262-pre3: rule 9), or after Connect
  $('term-disconnect').addEventListener('click', async () => {
    if (busyLoad()) return;
    dbgEnd();
    if (serial.isOpen) { await serial.close(); showPort(); build.setStatus('Serial port released'); return; }
    if (!serial.supported) return unsupported();
    try {
      if (!(await serial.ensurePort(true))) return;
      await serial.open(await terminalBaud(build.last));
      build.setStatus('Listening to the P2', 'ok');
    } catch (e) { build.setStatus(blocked(e) ? 'Serial ports are blocked here.' : e.message, 'err'); }
    showPort();
  });
  $('term-baud').addEventListener('change', async () => {
    if (garble) garble.reset();
    if (serial.isOpen && !loading) { try { await serial.open(await terminalBaud(build.last)); } catch (e) { build.setStatus(e.message, 'err'); } showPort(); }
  });
  if (navigator.serial && navigator.serial.addEventListener) {
    navigator.serial.addEventListener('disconnect', e => { if (e.target === serial.port || e.port === serial.port) { serial.forget(); showPort(); build.setStatus('The serial adapter was unplugged.', 'err'); } });
  }
  showPort();

  // ── a real board's memories (v183) ──
  // The helper (MemHelpers.p1, bench/mem/p1mem.spin) goes into the P1's RAM through the ROM's booter, then MemTool
  // talks to it over this port: the P1's EEPROM read and written from the host. The terminal is held meanwhile.
  // A port for MemTool on this serial port: what arrives is queued here.
  function memPort() {
    let q = [], have = 0, wake = null;
    const tap = b => { q.push(b.slice()); have += b.length; if (wake) wake(); };
    serial.listeners.add(tap);
    const take = n => { const o = new Uint8Array(Math.min(n, have)); let at = 0;
      while (at < o.length) { const c = q[0], k = Math.min(c.length, o.length - at); o.set(c.subarray(0, k), at); at += k; if (k === c.length) q.shift(); else q[0] = c.subarray(k); }
      have -= o.length; return o; };
    return {
      async write(b) { await serial.write(b); },
      async read(n, ms) {
        let end = performance.now() + ms;
        for (;;) {
          if (have >= n) break;
          const now = performance.now();
          if (serial.txDone > now && serial.txDone + ms > end) end = serial.txDone + ms;      // (the time runs from when what was sent has left)
          if (now >= end) break;
          await new Promise(res => { wake = res; setTimeout(res, Math.min(50, end - now)); }); wake = null;
        }
        return take(n);
      },
      // (Web Serial changes the rate only by closing and opening the port, and opening raises DTR and RTS: the
      // board is reset and the helper gone. So the P1's session never calls this - see withP1Mem)
      async setBaud(b) { await sleep(Math.max(0, serial.txDone - performance.now()) + 20); await serial.open(Math.round(b)); await sleep(30); q = []; have = 0; },
      clear() { q = []; have = 0; }, stop() { serial.listeners.delete(tap); },
    };
  }
  // fn({ port, info, baud }) with the helper running; afterwards the P1 is reset (it boots its EEPROM) and the
  // terminal is back at 115,200. say(text): progress.
  async function withP1Mem(say, fn) {
    if (loading) throw new Error('A download is already in progress.');
    if (!serial.supported) throw new Error('This browser has no serial-port support (use Chrome or Edge).');
    if (!(await serial.ensurePort(true))) { noPort(); throw new Error(NO_PORT); }
    showPort();
    loading = true; stall.said = false; ioFx(true); if (garble) garble.reset(); paused = true; chip = 'P1';
    if (displays) displays.closeAll();
    if (link) link.reset();
    const port = memPort();
    try {
      const start = async () => {              // (a chip that was just reset may still be talking: twice more)
        for (let k = 0; ; k++) { try { await loadP1(serial, MemHelpers.p1, { resetLine: $('term-reset-line').value, progress: say }); break; } catch (e) { if (k === 2 || e instanceof SerialStuck) throw e; await sleep(300); } }
        await sleep(30); port.clear(); };
      // AT 115,200 AND NO OTHER RATE (v184): the ROM's booter loads at 115,200, a page can change the port's rate
      // only by closing and opening it, and the opening resets the board (it raises DTR and RTS) - in v183 every
      // rate was tried, each lost the helper, and it was loaded eight times before the work was done at 115,200
      // anyway. 32 KB reads in under 4 s at this rate. (tools/propmem.py changes the rate in place: 2 Mbaud there.)
      const s = await MemTool.p1Open(port, start, { prefer: 115200 });
      const res = await fn({ port, info: s.info, baud: s.baud });
      try { await MemTool.exit(port); } catch {}
      return res;
    } finally {
      port.stop();
      paused = false; loading = false; ioFx(false); showPort();
    }
  }
  // fn({ port, info, baud, flash }) with the P2's helper running (MemHelpers.p2, bench/mem/p2mem.spin2: the boot
  // flash on P58..P61). The port is opened at 2 Mbaud BEFORE the reset - the ROM takes the load at that rate and
  // the helper is told the same one in its image - so it is never reopened (that would reset the board).
  async function withP2Mem(say, fn, needFlash = true) {
    if (loading) throw new Error('A download is already in progress.');
    if (!serial.supported) throw new Error('This browser has no serial-port support (use Chrome or Edge).');
    if (!(await serial.ensurePort(true))) { noPort(); throw new Error(NO_PORT); }
    showPort();
    loading = true; stall.said = false; ioFx(true); if (garble) garble.reset(); paused = true; chip = 'P2';
    if (displays) displays.closeAll();
    if (link) link.reset();
    const port = memPort(), baud = P2.DOWNLOAD_BAUD;
    try {
      const image = ramImage(MemTool.p2Image(MemHelpers.p2, baud));
      for (let k = 0; ; k++) { try { await loadP2(serial, image, { resetLine: $('term-reset-line').value, progress: say, baud }); break; } catch (e) { if (k === 2 || e instanceof SerialStuck) throw e; await sleep(300); } }
      await sleep(30); port.clear();
      const info = await MemTool.hello(port, 300, 6), flash = await MemTool.p2Id(port);
      if (needFlash && !flash.bytes) throw new Error(`No flash chip answered on P58..P61 (its ID read ${flash.id.map(x => '$' + x.toString(16).toUpperCase().padStart(2, '0')).join(' ')}).`);
      const res = await fn({ port, info, baud, flash });
      try { await MemTool.exit(port); } catch {}
      return res;
    } finally {
      port.stop();
      paused = false; loading = false; ioFx(false); showPort();
    }
  }
  const mem = {
    get supported() { return serial.supported; },
    // the P2 board's SD card (v188). sd(say, fn): fn({ card, read(sector, count, progress), write(sector, bytes, progress), fs() })
    // with the card started - card: { kind, sectors, csd }; fs(): the card's files (FatFs).
    sd: (say, fn) => withP2Mem(say, async ({ port, baud }) => { say('Starting the SD card…');
      const card = await MemTool.sdInit(port);
      const read = (s, n, prog) => MemTool.sdRead(port, s, n, prog, baud), write = (s, b, prog) => MemTool.sdWrite(port, s, b, prog);
      return fn({ card, baud, read, write, fs: () => FatFs.open({ read, write }) }); }, false),
    // count bytes of the P2's boot flash from address 0 (0: the whole chip) -> { bytes, baud, ms, flash }
    p2Read: (count, say = () => {}) => withP2Mem(say, async ({ port, baud, flash }) => { const t = performance.now(), n = Math.min(count || flash.bytes, flash.bytes);
      const bytes = await MemTool.p2Read(port, 0, n, (d, m) => say(`Reading the flash… ${Math.round(100 * d / m)} %`), baud);
      return { bytes, baud, ms: performance.now() - t, flash }; }),
    // bytes into the flash from address 0 (sectors erased as needed), read back and compared -> { baud, ms, diff, count, has, did, flash }
    p2Write: (bytes, say = () => {}, { write = true } = {}) => withP2Mem(say, async ({ port, baud, flash }) => { const t = performance.now();
      if (bytes.length > flash.bytes) throw new Error(`${bytes.length.toLocaleString()} bytes do not fit the ${flash.bytes >> 20} MB flash.`);
      const did = write ? await MemTool.p2Write(port, 0, bytes, (d, m) => say(`Writing the flash… ${Math.round(100 * d / m)} %`), baud) : null;
      const back = await MemTool.p2Read(port, 0, bytes.length, (d, m) => say(`${write ? 'Reading back' : 'Reading the flash'}… ${Math.round(100 * d / m)} %`), baud);
      const diff = MemTool.firstDiff(back, bytes); let count = 0; if (diff >= 0) for (let i = 0; i < bytes.length; i++) if (back[i] !== bytes[i]) count++;
      return { baud, ms: performance.now() - t, diff, count, has: diff >= 0 ? back[diff] : 0, did, flash }; }),
    // count bytes of the P1's EEPROM from address 0 -> { bytes, baud, ms, clkfreq }
    p1Read: (count, say = () => {}) => withP1Mem(say, async ({ port, info, baud }) => { const t = performance.now();
      const bytes = await MemTool.p1Read(port, 0, count, (d, n) => say(`Reading the EEPROM… ${Math.round(100 * d / n)} %`), baud);
      return { bytes, baud, ms: performance.now() - t, clkfreq: info.clkfreq }; }),
    // bytes into the EEPROM from address 0, read back and compared -> { baud, ms, diff } (diff -1: it holds them)
    p1Write: (bytes, say = () => {}, { write = true } = {}) => withP1Mem(say, async ({ port, info, baud }) => { const t = performance.now();
      if (write) await MemTool.p1Write(port, 0, bytes, (d, n) => say(`Writing the EEPROM… ${Math.round(100 * d / n)} %`), baud);
      const back = await MemTool.p1Read(port, 0, bytes.length, (d, n) => say(`${write ? 'Reading back' : 'Reading the EEPROM'}… ${Math.round(100 * d / n)} %`), baud);
      const diff = MemTool.firstDiff(back, bytes); let count = 0; if (diff >= 0) for (let i = 0; i < bytes.length; i++) if (back[i] !== bytes[i]) count++;
      return { baud, ms: performance.now() - t, diff, count, has: diff >= 0 ? back[diff] : 0, clkfreq: info.clkfreq }; }),
  };
  // (v226-pre11) for the real_board tool (src/board-ai.js): the terminal's text as it stands, and keys typed to the program
  // as the terminal's own keys go (through the real-P1 debugger's kernel while a session is on)
  async function type(s) { if (!serial.isOpen || loading) return 0; s = String(s); if (dbgKey) { for (const ch of s) dbgKey(ch.charCodeAt(0) & 255); return s.length; } await serial.write(s); return s.length; }
  return { get displays() { return displays; }, idle: IDLE_IMAGE, loadRam: () => load(false), loadFlash: () => load(true), stop, capture, dbgLink, showPort, get running() { return running; }, serial, get chip() { return chip; }, mem,
    get text() { const t = text + pending.replace(/[\uE000-\uE1FF]/g, ''); return t.includes('\x08') ? backspaces(t) : t; }, get textStart() { return gone; }, type, get loading() { return loading; } };
}
