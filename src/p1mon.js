// ─────────────────────────────────────────────────────────────────────────────
//  The Virtual P1's video monitors (v219): pictures made from the PINS, as a display on them would make them - the
//  P1 worker (src/p1sim-worker.js) hands every pin change here with its time (inside the clock for the video
//  generator's pins: p1sim.js _subEdges), and a finished frame goes to the page as the P2 worker's do ('monitor').
//
//  VGA   eight pins: V sync, H sync, two bits each of blue, green and red (the Demo Board's wiring, P16..P23, is
//        the default: VGroup 2, a colour byte %RRGGBBHV). A sync is the state of its pin that lasts less; lines run
//        from one H sync to the next, blanking included, a column for each clock of PLLA (the dot clock).
//  TV    three pins as a 3-bit DAC (the Demo Board's P12..P14 through 1.1 k / 560 / 270 ohm): level 0 is sync, 2
//        black, 7 white. The decoder works as a TV does: sync pulses by their length, the line's colour burst on the
//        back porch for the phase, luma as the average over a subcarrier cycle, chroma demodulated against the
//        burst and scaled by the burst's size (a TV's ACC). The integrals are exact for the pins' square edges.
//        NTSC (burst = -U) and PAL (swinging burst, V switched line by line); fields woven when interlaced.
//
//  TV on a 4-bit DAC (v224): FOUR pins (2.2 k / 1.1 k / 560 / 270 ohm), driven by one cog or by several taking turns
//        (their outputs are ORed), in VGA mode - the samples are the colour bytes themselves, chroma and all, made
//        by the program. Nothing in VCFG says "television", so it is told from the signal, as a set would: the lowest
//        level comes in pulses of a line sync's length a line apart (tvProbe). The same decoder reads it; its
//        subcarrier is the standard's, NTSC or PAL told from the burst's own frequency, not taken from a cog's PLL.
//
//  A cog whose video generator is on gets its monitor by itself (auto); others are set up by hand in Monitor....
//  Display only: nothing here goes back into the chip.
// ─────────────────────────────────────────────────────────────────────────────
'use strict';
const P1Mon = (() => {
  const LV2 = [0, 85, 170, 255];
  const TWO28 = 2 ** 28;
  // standards: subcarrier (Hz), PAL or not
  const STD = { ntsc: [3579545.45, false], pal: [4433618.75, true], 'pal-m': [3575611.49, true], 'ntsc-4.43': [4433618.75, false] };
  const DEMO_VGA = { v: 16, h: 17, b0: 18, b1: 19, g0: 20, g1: 21, r0: 22, r1: 23 };
  const DEMO_TV = { p0: 12, p1: 13, p2: 14 };
  const VGA_PINS = ['v', 'h', 'b0', 'b1', 'g0', 'g1', 'r0', 'r1'], TV_PINS = ['p0', 'p1', 'p2'];
  const tvPins = c => c.p3 !== undefined ? TV_PINS.concat('p3') : TV_PINS;      // (v224: p3 makes it a 4-bit DAC)
  const pinsOf = c => (c.kind === 'p1comp' ? tvPins(c) : VGA_PINS).map(k => c[k]);
  const maskOf = c => pinsOf(c).reduce((m, p) => (m | 1 << p) >>> 0, 0);
  // a setup as given (the page, the assistant) made safe: pins 0..31, a known kind; null if it is not one of ours
  function norm(c, i) {
    if (!c || (c.kind !== 'p1vga' && c.kind !== 'p1comp')) return null;
    const o = { id: String(c.id || 'hand' + i), kind: c.kind };
    for (const k of c.kind === 'p1comp' ? TV_PINS : VGA_PINS) { const v = c[k]; if (!(v >= 0 && v <= 31)) return null; o[k] = v | 0; }
    if (c.kind === 'p1comp' && c.p3 !== undefined && c.p3 !== null && c.p3 !== '') { if (!(c.p3 >= 0 && c.p3 <= 31)) return null; o.p3 = c.p3 | 0; }
    if (c.kind === 'p1comp') o.std = STD[c.std] ? c.std : 'auto';
    return o;
  }
  const title = (c, std, inter) => c.kind === 'p1comp'
    ? c.p3 !== undefined
      ? `${std || ((c.std || 'auto') === 'auto' ? 'Composite' : c.std.toUpperCase())} monitor  (${c.auto && c.cogs ? (c.cogs.length > 1 ? 'cogs ' + c.cogs.join(' and ') : 'cog ' + c.cogs[0]) + ': ' : ''}P${c.p0} P${c.p1} P${c.p2} P${c.p3}, composite on a 4-bit DAC${inter ? ', interlaced' : ''}${c.auto ? ', found by itself from the signal' : ''})`
      : `${std || ((c.std || 'auto') === 'auto' ? 'Composite' : c.std.toUpperCase())} monitor  (${c.auto ? 'cog ' + c.cog + ': ' : ''}P${c.p0} P${c.p1} P${c.p2}, composite${inter ? ', interlaced' : ''}${c.auto ? ', found by itself' : ''})`
    : `VGA monitor  (${c.auto ? 'cog ' + c.cog + ': ' : ''}V P${c.v}, H P${c.h}, B P${c.b0} P${c.b1}, G P${c.g0} P${c.g1}, R P${c.r0} P${c.r1}${c.auto ? ', found by itself' : ''})`;

  // env: { chip: () => the P1 (cogs, cogEna, silicon, clkHz), freq: () => the system clock in Hz, seconds: clk => s,
  //        post: (message, transfer) => void }
  function create(env) {
    let mons = [], probes = new Map();      // probes: a nibble in VGA mode that may be a TV signal, watched until it is told
    const make = cfg => { const m = { cfg, mask: maskOf(cfg), frames: 0 }; clear(m); return m; };
    function clear(m) {
      m.prev = -1;
      if (m.cfg.kind === 'p1comp') Object.assign(m, { T: [], L: [], lv: -1, lo: 15, hi: 0, autoStd: null, inSync: false, pulseAt: null, lineStart: null, lineSync: 0, lastNormal: null, lineT: 0, inV: false, rows: [], fields: [], delta: null, ended: null, endedPos: null, vSeen: false, vAt: null, fpos: null, burst: undefined, mono: undefined, fieldLines: 0 });
      else Object.assign(m, { T: [], C: [], col: 0, lineStart: null, lineColor: 0, lines: [], last: { h: null, v: null }, dur: { h: [0, 0], v: [0, 0] }, since: { h: 0, v: 0 }, vsyncs: 0 });
    }
    // the monitors set up by hand (the found ones stay)
    function start(list, fresh) {
      if (list && !Array.isArray(list)) list = [list];
      mons = (fresh ? [] : mons.filter(m => m.cfg.auto)).concat((list || []).map(norm).filter(Boolean).map(make)); if (fresh) probes.clear();
    }

    // ── the cogs' video generators: which one a monitor shows, and its clock ──
    const vmode = g => g.vid >>> 29 & 3, vbase = g => (g.vid >>> 9 & 3) * 8;
    const running = k => { const p = env.chip(); return !!(p.cogEna >> k & 1); };
    // PLLA's tap, in cycles a system clock (0: CTRA is not in a PLL mode). silicon: the oscillator's ceiling
    function tapRate(g) {
      const t = g.a, c = t.ctr; if ((c >>> 28 & 7) === 7 || !(c >>> 26 & 3)) return 0;
      const p = env.chip(); let f = t.frq;
      if (p.silicon) { const max = 227e6 / (p.clkHz || env.freq()) * TWO28; if (f > max) f = max; }
      return f / (TWO28 * (1 << (7 - (c >>> 23 & 7))));
    }
    function cogOf(m) {
      const p = env.chip(), c = m.cfg, comp = c.kind === 'p1comp';
      const fits = (g, k) => running(k) && (comp ? vmode(g) >= 2 : vmode(g) === 1);
      if (c.cog !== undefined && fits(p.cogs[c.cog], c.cog)) return p.cogs[c.cog];
      for (let k = 0; k < 8; k++) { const g = p.cogs[k]; if (fits(g, k) && ((g.vid & 0xFF) << vbase(g) & g.dira & m.mask)) return g; }
      for (let k = 0; k < 8; k++) if (fits(p.cogs[k], k)) return p.cogs[k];
      return null;
    }
    // no monitor on its pins yet, and a cog's video generator is on with pins to show for it: VGA on its group as the
    // Demo Board wires it; composite on the three baseband pins (the lower nibble in mode %10, the upper in %11)
    function auto() {
      const p = env.chip(), hand = mons.filter(m => !m.cfg.auto).reduce((x, m) => (x | m.mask) >>> 0, 0), want = [], seen = new Set();
      for (let k = 0; k < 8; k++) {
        const g = p.cogs[k], vm = vmode(g); if (!running(k) || !vm) continue;
        const base = vbase(g), drive = ((g.vid & 0xFF) << base & g.dira) >>> 0;
        let cfg;
        // (v224) VGA mode on exactly one nibble of the group: perhaps a 4-bit DAC carrying composite video. The signal says.
        const nib = vm === 1 ? (drive >>> base & 0xFF) === 0x0F ? base : (drive >>> base & 0xFF) === 0xF0 ? base + 4 : -1 : -1;
        if (nib >= 0) {
          let pr = probes.get(nib); if (!pr) { pr = { nib, mask: (15 << nib) >>> 0, prev: -1, lowAt: null, lastSync: null, good: 0, t0: null, verdict: null, cogs: [] }; probes.set(nib, pr); }
          if (!pr.cogs.includes(k)) pr.cogs.push(k);
          seen.add(nib);
          if (pr.verdict === 'tv') { if (!want.some(w => w.id === 'p1dac' + nib)) { cfg = { id: 'p1dac' + nib, kind: 'p1comp', auto: true, std: 'auto', p0: nib, p1: nib + 1, p2: nib + 2, p3: nib + 3, cogs: pr.cogs.slice().sort() }; if (!(maskOf(cfg) & hand)) want.push(cfg); } continue; }
          if (pr.verdict !== 'vga') continue;      // not told yet: no monitor of either kind
        }
        if (vm === 1) { if (!(drive & 3 << base)) continue; cfg = { id: 'p1vga' + k, kind: 'p1vga', cog: k, auto: true }; VGA_PINS.forEach((n, i) => { cfg[n] = base + i; }); }
        else { const nb = vm === 2 ? base : base + 4; if (!(drive & 7 << nb)) continue; cfg = { id: 'p1comp' + k, kind: 'p1comp', cog: k, auto: true, std: 'auto', p0: nb, p1: nb + 1, p2: nb + 2 }; }
        if (!(maskOf(cfg) & hand)) want.push(cfg);
      }
      for (const n of [...probes.keys()]) if (!seen.has(n)) probes.delete(n);
      const key = c => JSON.stringify(c);
      const keep = mons.filter(m => !m.cfg.auto || want.some(w => key(w) === key(m.cfg)));
      for (const w of want) if (!keep.some(m => key(m.cfg) === key(w))) keep.push(make(w));
      mons = keep;
    }
    const list = () => mons.map(m => ({ id: m.cfg.id, title: m.title || title(m.cfg), auto: !!m.cfg.auto }));

    // every change of the pins: t in system clocks (with the time inside the clock), pins = what the P1 drives
    // (v224) is a nibble carrying a TV signal? A set's own test: the lowest level, 0, in pulses of a line sync's length
    // (3 to 6.5 us) that come a line apart (58 to 70 us). Twelve in a row say yes; 40 ms without them say no (it is VGA).
    function tvProbe(pr, t, pins) {
      const v = (pins & pr.mask) >>> pr.nib; if (v === pr.prev) return; const was = pr.prev; pr.prev = v;
      if (pr.t0 === null) pr.t0 = t;
      const us = 1e6 / env.freq();
      if (v === 0) pr.lowAt = t;
      else if (was === 0 && pr.lowAt !== null) {
        const len = (t - pr.lowAt) * us;
        if (len >= 3 && len <= 6.5) { const gap = pr.lastSync === null ? 0 : (pr.lowAt - pr.lastSync) * us; pr.good = gap >= 58 && gap <= 70 ? pr.good + 1 : 1; pr.lastSync = pr.lowAt; if (pr.good >= 12) pr.verdict = 'tv'; }
      }
      if (!pr.verdict && (t - pr.t0) * us > 40000) pr.verdict = 'vga';
    }
    function feed(t, pins) {
      for (const pr of probes.values()) if (!pr.verdict) tvProbe(pr, t, pins);
      for (let i = 0; i < mons.length; i++) {
        const m = mons[i], x = (pins & m.mask) >>> 0;
        if (x === m.prev) continue;
        m.prev = x;
        if (m.cfg.kind === 'p1comp') tvFeed(m, t, pins); else vgaFeed(m, t, pins);
      }
    }

    // ── VGA ──
    function vgaFeed(m, t, pins) {
      const c = m.cfg;
      const col = LV2[(pins >>> c.r1 & 1) << 1 | (pins >>> c.r0 & 1)] << 16 | LV2[(pins >>> c.g1 & 1) << 1 | (pins >>> c.g0 & 1)] << 8 | LV2[(pins >>> c.b1 & 1) << 1 | (pins >>> c.b0 & 1)];
      if (col !== m.col) { m.col = col; m.T.push(t); m.C.push(col); if (m.T.length > 400000) { m.T.splice(0, 200000); m.C.splice(0, 200000); } }
      vgaSync(m, 'h', pins >>> c.h & 1, t); vgaSync(m, 'v', pins >>> c.v & 1, t);
    }
    function vgaSync(m, s, v, t) {
      if (v === m.last[s]) return;
      const prev = m.last[s]; m.last[s] = v;
      if (prev === null) { m.since[s] = t; return; }
      m.dur[s][prev] = t - m.since[s]; m.since[s] = t;
      // the pulse is the state that lasts less; a change into it is a sync
      const pulse = m.dur[s][0] && m.dur[s][1] ? (m.dur[s][0] < m.dur[s][1] ? 0 : 1) : 0;
      if (v !== pulse) return;
      if (s === 'h') vgaLine(m, t); else vgaFrame(m, t);
    }
    function vgaLine(m, t) {
      const T = m.T, C = m.C;
      if (m.lineStart !== null && m.lines.length < 1300) {
        const t0 = m.lineStart, span = t - t0, g = cogOf(m), rate = g ? tapRate(g) : 0;
        const MW = rate ? Math.max(16, Math.min(4096, Math.round(span * rate))) : 800, row = new Uint8ClampedArray(MW * 3);
        let k = 0, cur = m.lineColor;
        while (k < T.length && T[k] <= t0) cur = C[k++];
        for (let x = 0; x < MW; x++) {
          const tx = t0 + (x + 0.5) * span / MW;
          while (k < T.length && T[k] <= tx) cur = C[k++];
          row[x * 3] = cur >>> 16; row[x * 3 + 1] = cur >>> 8 & 255; row[x * 3 + 2] = cur & 255;
        }
        m.lines.push(row);
      }
      let j = 0; while (j < T.length && T[j] <= t) j++;
      if (j) { T.splice(0, j); C.splice(0, j); }
      m.lineColor = m.col; m.lineStart = t;
    }
    function vgaFrame(m, t) {
      // the first V sync only starts a frame: the lines before it are part of one (and the sync's polarity may not be known yet)
      if (m.vsyncs++ >= 2 && m.lines.length > 8) {
        const H = m.lines.length, W = Math.max(...m.lines.map(r => r.length / 3)), img = new Uint8ClampedArray(W * H * 4);
        m.lines.forEach((row, y) => { const n = row.length / 3; for (let x = 0; x < W; x++) { const o = (y * W + x) * 4, i = Math.min(n - 1, x) * 3; img[o] = row[i]; img[o + 1] = row[i + 1]; img[o + 2] = row[i + 2]; img[o + 3] = 255; } });
        m.frames++; m.title = title(m.cfg);
        env.post({ type: 'monitor', id: m.cfg.id, title: m.title, w: W, h: H, img, frames: m.frames, seconds: env.seconds(t), auto: !!m.cfg.auto, kind: 'vga' }, [img.buffer]);
      }
      m.lines = [];
    }

    // ── composite ──
    function tvFeed(m, t, pins) {
      const c = m.cfg, v = (pins >>> c.p0 & 1) | (pins >>> c.p1 & 1) << 1 | (pins >>> c.p2 & 1) << 2 | (c.p3 !== undefined ? (pins >>> c.p3 & 1) << 3 : 0);
      if (v === m.lv) return;
      m.lv = v; if (v < m.lo) m.lo = v; if (v > m.hi) m.hi = v;
      // a sync is the lowest level seen (0 of 0..7): colour on black - the burst - swings down to 1, half the sync's depth
      const sync = m.hi - m.lo >= 2 && v <= m.lo, was = m.inSync;
      m.T.push(t); m.L.push(v); m.inSync = sync;
      if (sync && !was) m.pulseAt = t;
      if (!sync && was && m.pulseAt !== null) tvPulse(m, m.pulseAt, t - m.pulseAt);
      if (m.T.length > 600000) { m.T.splice(0, 300000); m.L.splice(0, 300000); }
    }
    function tvStd(m) {
      const c = m.cfg, f = env.freq(), std = c.std && c.std !== 'auto' ? STD[c.std] : null;
      if (std) return { fsc: std[0] / f, pal: std[1] };
      if (c.p3 !== undefined) {                                   // (v224) a 4-bit DAC: the samples are the program's own, so no PLL says the subcarrier - the burst does
        if (m.autoStd) return { fsc: STD[m.autoStd][0] / f, pal: STD[m.autoStd][1] };
        const pal4 = m.fieldLines > 290; return { fsc: (pal4 ? STD.pal[0] : STD.ntsc[0]) / f, pal: pal4 };
      }
      const g = cogOf(m), r = g ? tapRate(g) / 16 : 0;            // (the generator's colour phase steps once a PLLA clock, 16 a cycle)
      if (r > 0) return { fsc: r, pal: r * f > 4e6 };
      const pal = m.fieldLines > 290;
      return { fsc: (pal ? STD.pal[0] : STD.ntsc[0]) / f, pal };
    }
    function tvPulse(m, t, len) {
      const us = len / env.freq() * 1e6;
      if (us < 1.5) return;                                       // (not a sync: full white with colour on wraps to level 0 for half a cycle - a TV's sync separator does not see it)
      if (us >= 3 && us <= 6.5) {                                 // a line's H sync
        if (m.inV) { m.inV = false; m.rows = []; }                // (a field starts)
        else if (m.lineStart !== null) {
          const lt = t - m.lineStart;
          if (lt > 0 && (!m.lineT || Math.abs(lt - m.lineT) < m.lineT * 0.1)) {
            if (!m.rows.length) m.fpos = m.vAt != null && m.lineT ? (m.lineStart - m.vAt) / m.lineT : null;
            m.rows.push(tvLine(m, m.lineStart, t, m.lineSync)); m.lineT = m.lineT ? (m.lineT * 7 + lt) / 8 : lt;
          } else if (!m.lineT) m.lineT = lt;
        }
        m.lineStart = t; m.lineSync = len; m.lastNormal = t;
        tvTrim(m, t);
        if (m.rows.length > 700) m.rows.length = 0;
        return;
      }
      if (!m.inV && m.lineT && m.lastNormal !== null) {           // equalizing or broad pulses: vertical sync; the field ends
        m.inV = true; m.ended = m.rows; m.endedPos = m.fpos; m.rows = []; m.lineStart = null; m.vSeen = false;
      }
      // the first broad pulse starts the vertical retrace: a field's place on the screen is how long after it the
      // field's first full line comes (an interlaced pair differs by half a line; the later one is lower)
      if (m.inV && !m.vSeen && us > 10) {
        m.vSeen = true;
        if (m.ended) { tvField(m, m.endedPos, m.ended, t); m.ended = null; }
        m.vAt = t;
      }
    }
    function tvTrim(m, t) {                                       // levels before the line now starting (but a few cycles) are done with
      const T = m.T; if (T.length < 4096) return;
      const k = segAt(T, t - 4 / tvStd(m).fsc);
      if (k > 2048) { T.splice(0, k); m.L.splice(0, k); }
    }
    // the last level change at or before t (-1: none)
    function segAt(T, t) { let lo = -1, hi = T.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (T[mid] <= t) lo = mid; else hi = mid - 1; } return lo; }
    // the integrals of the level, the level x sin(wt) and the level x cos(wt) from a to b (the level is constant
    // between changes, so each piece is exact)
    function integ(m, w, a, b) {
      const T = m.T, L = m.L, n = T.length; let j = segAt(T, a), tp = a, sp = Math.sin(w * a), cp = Math.cos(w * a), i0 = 0, is = 0, ic = 0;
      for (;;) {
        const end = j + 1 < n && T[j + 1] < b ? T[j + 1] : b, l = j >= 0 ? L[j] : 0, s = Math.sin(w * end), c = Math.cos(w * end);
        i0 += l * (end - tp); is += l * (cp - c); ic += l * (s - sp); tp = end; sp = s; cp = c;
        if (end >= b) break; j++;
      }
      return [i0, is / w, ic / w];
    }
    // one line, t0 (its sync's leading edge) to t1 (the next): RGB at 4 x the subcarrier
    // (v224) NTSC or PAL, from the burst itself: its size measured at each standard's subcarrier over the back porch -
    // the right one is several times the other (the two are 8 and 10 cycles in the same 2.2 us). Looked at until told.
    function tvFindStd(m, t0, syncLen) {
      const f = env.freq(), us = f / 1e6, ba = t0 + syncLen + 0.6 * us, bb = ba + 2.2 * us; let best = null, bestA = 0, other = 0;
      for (const name of ['ntsc', 'pal']) { const w = 2 * Math.PI * STD[name][0] / f, I = integ(m, w, ba, bb), mean = I[0] / (bb - ba), I0 = integ0(w, ba, bb);
        const a = Math.hypot(I[1] - mean * I0[0], I[2] - mean * I0[1]) / (bb - ba); if (a > bestA) { other = bestA; bestA = a; best = name; } else if (a > other) other = a; }
      m.stdVotes = m.stdVotes || { ntsc: 0, pal: 0 };
      if (best && bestA > 0.15 && bestA > 2 * other) { m.stdVotes[best]++; if (m.stdVotes[best] >= 4) m.autoStd = best; }
    }
    // the integrals of sin(wt) and cos(wt) from a to b
    const integ0 = (w, a, b) => [(Math.cos(w * a) - Math.cos(w * b)) / w, (Math.sin(w * b) - Math.sin(w * a)) / w];
    function tvLine(m, t0, t1, syncLen) {
      if (m.cfg.p3 !== undefined && !m.autoStd && (m.cfg.std || 'auto') === 'auto') tvFindStd(m, t0, syncLen);
      const { fsc, pal } = tvStd(m), w = 2 * Math.PI * fsc, Tc = 1 / fsc, dg = Tc / 8, N = Math.max(16, Math.round((t1 - t0) * 4 * fsc));
      const T = m.T, L = m.L, n = T.length, f = env.freq();
      // the three integrals from before the line's start, at every eighth of a cycle: pixel k is centred on point 2k + 4
      const G = 2 * N + 9, F0 = new Float64Array(G), Fs = new Float64Array(G), Fc = new Float64Array(G);
      { let tp = t0 - 4 * dg, j = segAt(T, tp), sp = Math.sin(w * tp), cp = Math.cos(w * tp), a0 = 0, as = 0, ac = 0;
        for (let i = 1; i < G; i++) {
          const tg = t0 + (i - 4) * dg;
          while (j + 1 < n && T[j + 1] <= tg) { const tb = T[j + 1], l = j >= 0 ? L[j] : 0, s = Math.sin(w * tb), c = Math.cos(w * tb); a0 += l * (tb - tp); as += l * (cp - c); ac += l * (s - sp); tp = tb; sp = s; cp = c; j++; }
          const l = j >= 0 ? L[j] : 0, s = Math.sin(w * tg), c = Math.cos(w * tg); a0 += l * (tg - tp); as += l * (cp - c); ac += l * (s - sp); tp = tg; sp = s; cp = c;
          F0[i] = a0; Fs[i] = as / w; Fc[i] = ac / w;
        } }
      // levels: the sync tip; blank and the burst from the back porch - a whole number of cycles within 3.4 us of the
      // sync's end (NTSC's burst ends 3.1 us after it, PAL's 3.15; the porch lasts 4.7 / 5.8)
      const us = f / 1e6, tipI = integ(m, w, t0 + 0.2 * syncLen, t0 + 0.8 * syncLen), tip = tipI[0] / (0.6 * syncLen);
      const ba = t0 + syncLen + 0.1 * us, nb = Math.max(1, Math.floor(3.3 * us * fsc)), bb = ba + nb * Tc, bI = integ(m, w, ba, bb);
      const blank = bI[0] / (bb - ba), depth = Math.max(0.5, blank - tip), unit = depth * 2.5;      // (sync : picture = 0.286 : 0.714)
      // burst: chroma = A sin(wt + a) gives <c sin> = A/2 cos a, <c cos> = A/2 sin a
      const ab = Math.atan2(bI[2], bI[1]), want = unit * (pal ? 0.214 : 0.2); let amp = 2 * Math.hypot(bI[1], bI[2]) / (bb - ba);
      // (v224) a 4-bit DAC's burst is the program's own and may be shorter than the window (8 cycles of the 11 looked at):
      // its size is taken from the cycles it is IN - the larger half of the window's cycles - as a set's burst gate does
      if (m.cfg.p3 !== undefined) { const as = []; for (let j = 0; j < nb; j++) { const I = integ(m, w, ba + j * Tc, ba + (j + 1) * Tc); as.push(2 * Math.hypot(I[1], I[2]) / Tc); } as.sort((x, y) => y - x); const h = Math.max(1, nb >> 1); amp = as.slice(0, h).reduce((x, y) => x + y, 0) / h; }
      const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
      // the colour killer: a burst under a quarter of the standard's means no colour (with hysteresis, over a few lines)
      m.burst = m.burst === undefined ? amp : m.burst * 0.75 + amp * 0.25;
      if (m.mono === undefined) m.mono = m.burst < 0.25 * want; else if (m.mono ? m.burst > 0.4 * want : m.burst < 0.25 * want) m.mono = !m.mono;
      const mono = m.mono, acc = mono ? 0 : Math.min(4, want / Math.max(1e-6, m.burst));
      let delta, vs = 1;
      if (mono) delta = m.delta ?? 0;
      else if (!pal) delta = wrap(ab - Math.PI);
      else {
        const dp = wrap(ab - 3 * Math.PI / 4), dm = wrap(ab - 5 * Math.PI / 4);
        if (m.delta === null || Math.abs(wrap(dp - m.delta)) <= Math.abs(wrap(dm - m.delta))) { delta = dp; vs = 1; } else { delta = dm; vs = -1; }
      }
      if (!mono) m.delta = delta;
      const cd = Math.cos(delta), sd = Math.sin(delta), row = new Uint8ClampedArray(N * 3);
      const kv = Math.round(N * 0.15);                              // (the blanking before the picture shows black)
      for (let k = kv; k < N; k++) {
        const i = 2 * k + 4;
        let y, rmy = 0, bmy = 0;
        if (mono) y = ((F0[i + 1] - F0[i - 1]) / (2 * dg) - blank) / unit;
        else {
          y = ((F0[i + 4] - F0[i - 4]) / Tc - blank) / unit;
          const a = 2 * (Fs[i + 4] - Fs[i - 4]) / Tc, b = 2 * (Fc[i + 4] - Fc[i - 4]) / Tc;      // A cos a, A sin a
          bmy = acc * (a * cd + b * sd) / unit / 0.492; rmy = vs * acc * (b * cd - a * sd) / unit / 0.877;
        }
        row[k * 3] = (y + rmy) * 255; row[k * 3 + 1] = (y - 0.509 * rmy - 0.194 * bmy) * 255; row[k * 3 + 2] = (y + bmy) * 255;
      }
      return row;
    }
    function tvField(m, pos, rows, t) {
      if (rows.length < 50 || pos == null) return;
      const prev = m.fields[m.fields.length - 1];
      m.fields.push({ rows, pos }); if (m.fields.length > 2) m.fields.shift();
      // interlaced: this field and the one before sit half a line apart (pos, in lines after their vertical retrace)
      const off = prev ? pos - prev.pos : 0, inter = !!prev && Math.abs(off) < 4 && Math.abs(((off % 1) + 1) % 1 - 0.5) < 0.25;
      m.fieldLines = rows.length;
      const c = m.cfg, { fsc, pal } = tvStd(m), std = c.std && c.std !== 'auto' ? c.std.toUpperCase() : pal ? 'PAL' : 'NTSC';
      let frame;
      if (inter) {                                                 // weave the two fields, the later one's lines between the earlier's
        if (off < 0) return;                                       // (a frame once the lower field is done)
        const top = prev.rows, bot = rows, k = Math.floor(off);
        frame = []; for (let j = 0; j < Math.max(top.length, bot.length + k); j++) { const a = top[j] || bot[j - k], b = bot[j - k] || top[j]; if (a) frame.push(a); if (b) frame.push(b); }
      } else { frame = []; for (const r of rows) frame.push(r, r); }   // not interlaced (240p / 288p): each line twice, as a TV draws it
      const W = Math.max(...frame.map(r => r.length / 3)), H = frame.length, img = new Uint8ClampedArray(W * H * 4);
      frame.forEach((r, y) => { const n = r.length / 3; for (let x = 0; x < n; x++) { const o = (y * W + x) * 4; img[o] = r[x * 3]; img[o + 1] = r[x * 3 + 1]; img[o + 2] = r[x * 3 + 2]; img[o + 3] = 255; } for (let x = 0; x < W; x++) img[(y * W + x) * 4 + 3] = 255; });
      m.frames++; m.title = title(c, std, inter);
      // the standard's active picture (for Crop): a line starts at its sync's leading edge, at 4 x the subcarrier; a
      // field's rows start at its first full line after the vertical sync, the picture at line 21 (NTSC) / 23 (PAL)
      const lineUs = W / (4 * fsc * env.freq()) * 1e6, px = u => Math.round(u / lineUs * W);
      const ax = px(pal ? 10.5 : 9.4), aw = Math.min(W - ax, px(pal ? 52 : 52.66)), ay = Math.min(H - 1, 2 * (pal ? 17 : 11)), ah = Math.max(1, Math.min(H - ay, pal ? 576 : 480));
      env.post({ type: 'monitor', id: c.id, title: m.title, kind: 'composite', auto: !!c.auto, w: W, h: H, img, frames: m.frames, seconds: env.seconds(t), active: { x: ax, y: ay, w: aw, h: ah }, mono: !!m.mono }, [img.buffer]);
    }
    return { start, auto, list, feed, any: () => mons.length > 0 || probes.size > 0, mons: () => mons };
  }
  return { create, title, norm, STD, DEMO_VGA, DEMO_TV };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = P1Mon;
