// ─────────────────────────────────────────────────────────────────────────────
//  Protocol decoders for the Virtual P2's pin trace: async serial (UART), SPI and I2C. They read the recorded pin
//  changes ({ s: seconds, o0, o1, d0, d1 } — the outputs and drive of both ports) and return labelled spans to draw
//  over the trace rows. A pin nobody drives reads high (an idle serial line, an I2C bus with its pull-ups).
// ─────────────────────────────────────────────────────────────────────────────
const P2Decoders = (() => {
  // the level history of one pin: [[seconds, level], …] (changes only)
  let EC = null;                         // (within one run(): a pin's history is made once)
  function edges(events, pin) {
    if (EC && EC.has(pin)) return EC.get(pin);
    const w = pin >> 5, b = pin & 31, out = []; let prev = -1; if (EC) EC.set(pin, out);
    for (const e of events) {
      const d = ((w ? e.d1 : e.d0) >>> b) & 1, v = d ? ((w ? e.o1 : e.o0) >>> b) & 1 : 1;
      if (v !== prev) { out.push([e.s, v]); prev = v; }
    }
    return out;
  }
  function levelAt(ed, t) {             // level at time t (binary search)
    let lo = 0, hi = ed.length - 1, v = 1;
    if (!ed.length || t < ed[0][0]) return ed.length ? (ed[0][1] ^ 1) : 1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (ed[m][0] <= t) { v = ed[m][1]; lo = m + 1; } else hi = m - 1; }
    return v;
  }
  const show = (v, bits = 8) => bits === 8 && v >= 32 && v < 127 ? `'${String.fromCharCode(v)}'` : '$' + v.toString(16).toUpperCase().padStart(Math.ceil(bits / 4), '0');

  // async serial: idle high, a start bit, `bits` data bits LSB first, a stop bit; `invert` for an idle-low line
  // Every decoder takes a stretch [a, b) of the trace to decode: it starts there knowing nothing (no byte under way),
  // and a byte must end before b. run() gives one stretch for each part of the trace that is whole (below).
  const from = (ed, a) => { let lo = 1, hi = ed.length; while (lo < hi) { const m = (lo + hi) >> 1; if (ed[m][0] < a) lo = m + 1; else hi = m; } return lo; };
  function uart(events, c, end = Infinity, a = -Infinity, b = Infinity) {
    const ed = edges(events, c.pin).map(([t, v]) => [t, c.invert ? v ^ 1 : v]), out = [], T = 1 / c.baud, bits = c.bits || 8;
    let after = -Infinity;
    for (let i = from(ed, a); i < ed.length; i++) {
      const [t, v] = ed[i];
      if (t >= b) break;
      if (v !== 0 || t < after || ed[i - 1][1] !== 1) continue;         // a falling edge out of idle: a start bit
      if (levelAt(ed, t + T / 2) !== 0) continue;                       // (a glitch, not a start bit)
      if (t + (1.5 + bits) * T > end || t + (1.5 + bits) * T >= b) break;   // still arriving: decode it once it has all been seen
      let byte = 0;
      for (let k = 0; k < bits; k++) byte |= levelAt(ed, t + (1.5 + k) * T) << k;
      const stopOk = levelAt(ed, t + (1.5 + bits) * T) === 1;
      out.push({ pin: c.pin, t0: t, t1: t + (bits + 1) * T, label: show(byte, bits) + (stopOk ? '' : ' ✗'), value: byte, error: !stopOk });
      after = t + (bits + 0.5) * T;
    }
    return out;
  }

  // SPI: bits on the sampling edge of SCK (mode 0..3), MSB first unless lsbFirst, framed by CS low when given
  function spi(events, c, end = Infinity, sa = -Infinity, sb = Infinity) {
    const sck = edges(events, c.sck), mo = c.mosi >= 0 ? edges(events, c.mosi) : null, mi = c.miso >= 0 ? edges(events, c.miso) : null;
    const cs = c.cs >= 0 ? edges(events, c.cs) : null, mode = c.mode | 0, cpol = mode >> 1, cpha = mode & 1;
    const sampleOnRise = (cpol ^ cpha) === 0, out = [];
    let n = 0, a = 0, b = 0, tFirst = 0, lastCs = 1;
    if (cs && sa > -Infinity && levelAt(cs, sa) === 0) lastCs = -1;      // (CS already low where this stretch starts: mid-frame, no byte boundary known until it goes high)
    for (let i = from(sck, sa); i < sck.length; i++) {
      const [t, v] = sck[i];
      if (t >= sb) break;
      if (cs) { const lv = levelAt(cs, t); if (lv) { n = 0; lastCs = 1; continue; } if (lastCs < 0) continue; if (lastCs) { n = 0; lastCs = 0; } }
      if (v !== (sampleOnRise ? 1 : 0)) continue;
      if (!n) { tFirst = t; a = 0; b = 0; }
      const ba = mo ? levelAt(mo, t) : 0, bb = mi ? levelAt(mi, t) : 0;
      if (c.lsbFirst) { a |= ba << n; b |= bb << n; } else { a = (a << 1) | ba; b = (b << 1) | bb; }
      if (++n === 8) {
        if (mo) out.push({ pin: c.mosi, t0: tFirst, t1: t, label: show(a), value: a });
        if (mi) out.push({ pin: c.miso, t0: tFirst, t1: t, label: show(b), value: b });
        n = 0;
      }
    }
    if (n) out.pend = tFirst;                                          // (a byte under way: where it began)
    return out;
  }

  // I2C: START / STOP, bytes on SCL rising, the 9th bit ACK (low) or NAK; the first byte after a START is the address
  function i2c(events, c, end = Infinity, a = -Infinity, b = Infinity) {
    const scl = edges(events, c.scl), sda = edges(events, c.sda), out = [];
    // (each list's first entry is the starting level, not a change)
    const all = [...scl.slice(1).map(e => [e[0], 'c', e[1]]), ...sda.slice(1).map(e => [e[0], 'd', e[1]])].sort((x, y) => x[0] - y[0]);
    let inMsg = false, n = 0, v = 0, t0 = 0, first = false, tS = 0;
    for (const [t, kind, lv] of all) {
      if (t < a) continue; if (t >= b) break;
      if (kind === 'd' && levelAt(scl, t) === 1) {                     // SDA changing while SCL is high: START or STOP
        if (lv === 0) { out.push({ pin: c.sda, t0: t, t1: t, label: inMsg ? 'Sr' : 'S', mark: true }); if (!inMsg) tS = t; inMsg = true; n = 0; first = true; }
        else { out.push({ pin: c.sda, t0: t, t1: t, label: 'P', mark: true }); inMsg = false; }
        continue;
      }
      if (!inMsg || kind !== 'c' || lv !== 1) continue;
      const bit = levelAt(sda, t + 1e-12);
      if (n < 8) { if (!n) { t0 = t; v = 0; } v = (v << 1) | bit; n++; continue; }
      const ack = bit === 0;                                            // 9th clock: ACK / NAK
      const label = first ? `$${(v >> 1).toString(16).toUpperCase().padStart(2, '0')} ${v & 1 ? 'R' : 'W'}` : show(v);
      out.push({ pin: c.sda, t0, t1: t, label: label + (ack ? '' : ' NAK'), value: v, error: !ack });
      first = false; n = 0;
    }
    if (inMsg) out.pend = tS;                                           // (a message under way: its START)
    return out;
  }

  // Every decoder over the parts of the trace that are whole. opt.busy: the stretches the trace doesn't have
  // ([{ from, to, m0, m1 }]: too many edges for one report; m0 / m1 the pins that moved in them) - a decoder whose
  // pins moved in one starts again after it, and the stretch gets a mark ('…', gap: true) instead of bytes made of
  // edges that aren't there. opt.sync: Map decoder -> seconds, where its decoding starts (syncAfter, below).
  function run(events, decoders, end = Infinity, opt = {}) {
    const out = []; EC = new Map();
    try {
      for (const d of decoders) {
        const pins = pinsOf(d), s0 = opt.sync && opt.sync.has(d) ? opt.sync.get(d) : -Infinity, G = [];
        for (const z of opt.busy || []) { if (z.to <= s0 || !pins.some(p => ((p < 32 ? z.m0 : z.m1) >>> (p & 31)) & 1)) continue; const l = G[G.length - 1]; if (l && z.from <= l[1]) l[1] = Math.max(l[1], z.to); else G.push([z.from, z.to]); }
        let a = s0;
        try {
          for (let k = 0; k <= G.length; k++) {
            const b = k < G.length ? G[k][0] : Infinity;
            if (b > a) { const r = ({ uart, spi, i2c })[d.kind](events, d, end, a, b); for (const x of r) out.push(x); if (k === G.length && r.pend !== undefined) out.pend = (out.pend || new Map()).set(d, r.pend); }
            if (k < G.length) { out.push({ pin: pins[0], t0: Math.max(G[k][0], s0), t1: G[k][1], label: '…', gap: true, error: true }); a = G[k][1]; }
          }
        } catch (e) { console.warn(e); }
      }
    } finally { EC = null; }
    return out;
  }
  // The trace is about to lose everything before cut (the page keeps the last 40000 changes): where each decoder
  // starts from then on - the first byte (I2C: START) at or after the cut, or the one under way. Without this an SPI
  // bus with no CS was cut into bytes from wherever the trace now began: the same bytes read differently as it scrolled.
  function syncAfter(events, decoders, end, opt, cut) {
    const sync = new Map(), anns = run(events, decoders, end, opt);
    for (const d of decoders) {
      const pins = pinsOf(d), mine = x => !x.gap && x.t0 >= cut && pins.includes(x.pin) && (d.kind !== 'i2c' || x.label === 'S');
      let t = Infinity; for (const x of anns) if (mine(x) && x.t0 < t) t = x.t0;
      if (t === Infinity && anns.pend && anns.pend.has(d) && anns.pend.get(d) >= cut) t = anns.pend.get(d);
      sync.set(d, t === Infinity ? cut : t);
    }
    return sync;
  }
  const pinsOf = d => d.kind === 'uart' ? [d.pin] : d.kind === 'spi' ? [d.sck, d.mosi, d.miso, d.cs].filter(p => p >= 0) : [d.scl, d.sda];
  const describe = d => d.kind === 'uart' ? `UART P${d.pin} ${d.baud} baud${d.invert ? ' inverted' : ''}`
    : d.kind === 'spi' ? `SPI SCK P${d.sck}${d.mosi >= 0 ? ' MOSI P' + d.mosi : ''}${d.miso >= 0 ? ' MISO P' + d.miso : ''}${d.cs >= 0 ? ' CS P' + d.cs : ''} mode ${d.mode | 0}`
    : `I2C SCL P${d.scl} SDA P${d.sda}`;
  return { run, syncAfter, edges, uart, spi, i2c, pinsOf, describe };
})();
if (typeof module !== 'undefined') module.exports = P2Decoders;
