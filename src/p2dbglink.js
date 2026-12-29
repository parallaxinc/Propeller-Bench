// ─────────────────────────────────────────────────────────────────────────────
//  The single-step debugger window (Chip's PASM-level debugger, as Stephen
//  Moraco ported it to TypeScript in PNut-Term-TS: vendor/p2debugger.browser.js)
//  as another DEBUG display. It sits in front of the DEBUG text: a byte 0..7
//  from the P2 starts a breakpoint message from that cog, which goes to the cog's
//  debugger window instead of the text pane, and the window's replies go back to
//  the P2 (the simulator's RX pin, or the serial port).
//
//  Per break (lockstep, one cog at a time under lock 15):
//    P2 → host  Phase 1: 456 bytes (20 longs of cog state, 64 cog/LUT CRCs, 124 hub checksums)
//    host → P2  Phase 2: 52 bytes of requests and the next break condition
//    P2 → host  Phase 3: the requested blocks (a size the window works out from its own
//               requests), then smart-pin data: 8 groups of a mask byte and a long per set bit
// ─────────────────────────────────────────────────────────────────────────────
DebugDisplays.DebuggerLink = class {
  constructor(displays, send) {
    this.d = displays;
    this.send = send;               // bytes → P2
    this.mode = 'text';
    this.buf = [];
    this.win = null;                // the window of the open break
    this.need = 0;                  // Phase-3 bytes still to come before the smart-pin groups
    this.groups = 0; this.longs = 0;
  }
  static available() { return typeof P2Debugger !== 'undefined'; }

  // bytes from the P2 → the bytes that are DEBUG text (everything outside breakpoint messages)
  feed(bytes) {
    if (!DebugDisplays.DebuggerLink.available()) return bytes;
    const text = [];
    for (const b of bytes) {
      switch (this.mode) {
        case 'text':
          if (b <= 7) { this.mode = 'p1'; this.buf = [b]; } else text.push(b);
          break;
        case 'p1':
          this.buf.push(b);
          // the cog number is a long: if bytes 1..3 aren't zero it wasn't a breakpoint after all
          if (this.buf.length <= 4 && b !== 0 && this.buf.length > 1) { text.push(...this.buf); this.buf = []; this.mode = 'text'; break; }
          if (this.buf.length === P2Debugger.SIZE.phase1) this.phase1();
          break;
        case 'p3':
          this.buf.push(b);
          if (--this.need === 0) this.mode = 'pins';
          break;
        case 'pins':
          this.pinByte(b);
          break;
      }
    }
    return text;
  }
  // the smart-pin tail: 8 groups of [mask byte, then one long per set bit]
  pinByte(b) {
    this.buf.push(b);
    if (this.longs > 0) { if (--this.longs === 0 && this.groups === 8) this.phase3(); return; }
    this.groups++;
    let n = 0; for (let k = b; k; k &= k - 1) n++;
    this.longs = n * 4;
    if (!this.longs && this.groups === 8) this.phase3();
  }
  phase1() {
    const bytes = Uint8Array.from(this.buf), cog = bytes[0];
    this.buf = [];
    const w = this.window(cog);
    this.win = w; this.need = -1; this.groups = 0; this.longs = 0;
    w.dbg.phase1(bytes);                       // replies with Phase 2 at once, and sizes Phase 3
    if (this.need < 0) { this.mode = 'text'; return; }   // no size: nothing more is coming
    this.mode = this.need > 0 ? 'p3' : 'pins';
  }
  phase3() {
    const bytes = Uint8Array.from(this.buf);
    this.buf = []; this.mode = 'text';
    const w = this.win; this.win = null;
    if (w) w.dbg.phase3(bytes);
  }
  // the cog's window, made the first time it breaks (and again if it was closed)
  window(cog) {
    const key = 'debugger ' + cog;
    let w = this.d.wins.get(key);
    if (w) return w;
    const canvas = document.createElement('canvas');
    canvas.className = 'dbg-debugger';
    w = { name: key, type: 'DEBUGGER', title: `Debugger - Cog ${cog}`, canvas, w: P2Debugger.SIZE.width, h: P2Debugger.SIZE.height, pos: null, dirty() {} };
    w.dbg = new P2Debugger.Window(canvas, cog, {
      // a window that was closed (or belongs to an earlier run) must not talk to the P2 any more: its timers
      // can still fire, and stray bytes on the RX pin would be taken as replies by the next program's debugger
      send: bytes => { if (!this.dead && this.d.wins.get(key) === w) this.send(bytes); },
      size: n => { this.need = n; },
      cogBrk: mask => { for (const o of this.d.wins.values()) if (o.dbg && o !== w) o.dbg.orCogBrk(mask); w.dbg.orCogBrk(mask); },
    });
    this.d.wins.set(key, w);
    this.d.mount(w);
    return w;
  }
  reset() { this.mode = 'text'; this.buf = []; this.win = null; }
  dispose() { this.dead = true; this.reset(); }
};

// The debugger window's disassembly comes from the editor's own PASM2 disassembler (p2disasm.js, checked
// against what PNut-TS assembles: WC/WZ effects, PTRx expressions, ADDPINS, relative branch targets, register
// names), in PNut's debugger style and columns: condition, mnemonic, operands ($xxx registers, #$xxx
// immediates, no space after commas). Each long shows on its own, so an instruction after AUGS/AUGD shows
// just its 9-bit field.
globalThis.P2DebuggerDisasm = (w, addr) => {
  if (typeof P2Disasm === 'undefined') return '';
  // (the columns: P2Disasm.columns, shared with the Virtual P2's single-stepper since v143)
  return P2Disasm.columns(P2Disasm.disasm(w >>> 0, { pc: addr, pnut: true }));
};
