// ─────────────────────────────────────────────────────────────────────────────
//  Smart pin window: one pin's internal state, the way the Verilog keeps it. Every smart pin has the same pool of
//  state registers (sq[15:0], xq, yq, zq[31:0] and the A / B input histories a[1:0], b[1:0]: 116 bits) and each mode
//  gives that pool's bits its own names (pin_mod / pin_mtr / pin_snc / pin_scp / pin_usb / pin_ser.sv). The worker
//  replays the pin bit for bit beside the run (P2Sim.PinRtl, a port of pin.sv), live while running and exact to the
//  clock when paused or stepping. Shown: the mode, its named registers with their values and meanings, the pool as
//  bits coloured by which name each belongs to, and the pin's signals (DIR / reset, IN, OUT, A, B, C and the result).
// ─────────────────────────────────────────────────────────────────────────────
const PinState = (() => {
  // (lane 4, the flicker sweep) a part is written only when it would say something else, and mended in place (window.spin2still, src/syswin.js)
  const STL = new Proxy({}, { get: (_, k) => window.spin2still[k] });
  const HUES = ['#f5d742', '#5ee0e6', '#f07ad8', '#7ce38b', '#ff9f5a', '#a99bff', '#ff6b7d', '#4fb3ff', '#c9e265', '#e0a3ff', '#ffd1a1', '#66e0b8', '#d99a6c', '#9fb4ff'];
  const REGS = [['sq', 16], ['xq', 32], ['yq', 32], ['zq', 32], ['a', 2], ['b', 2]];
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const hex = (v, bits) => '$' + (v >>> 0).toString(16).toUpperCase().padStart(Math.ceil(bits / 4), '0');
  const bin = (v, bits) => '%' + (v >>> 0).toString(2).padStart(bits, '0');
  const SEL = ['this pin', '+1 pin', '+2 pin', '+3 pin', 'this pin\'s OUT', '-3 pin', '-2 pin', '-1 pin'];
  // (over the gray register labels: what the pool is)
  const POOL_TIP = 'sq, xq, yq, zq, a, b: the smart pin\'s whole state, 116 flip-flops in pin.sv ' +
    '(sq 16 bits; xq, yq, zq 32 bits each; a and b the A and B inputs over the last two clocks).\n' +
    'Every smart pin has this same pool. The mode picks which module runs it (pin_mod, pin_mtr, pin_snc, pin_scp, pin_usb or pin_ser.sv) ' +
    'and that module gives the bits its own names: the coloured fields. Gray bits are not used in this mode.\n' +
    'Nothing else holds the smart pin\'s state, apart from the IN flag, the C / R result RDPIN reads and the A / B filters. ' +
    'So these bits, clock by clock, are exactly what the mode is doing.';
  const regTip = reg => ({ sq: 'sq[15:0]: 16 bits', xq: 'xq[31:0]: 32 bits', yq: 'yq[31:0]: 32 bits', zq: 'zq[31:0]: 32 bits', a: 'a[1:0]: the A input, now and a clock ago', b: 'b[1:0]: the B input, now and a clock ago' }[reg] || reg) + ' of the pool.\n\n' + POOL_TIP;
  const SPANS = [16, 32, 64, 128, 256, 1024, 4096, 16384, 65536];
  // the rows, top to bottom: the cogs' side of pin.sv, then the pad's side (key in view.rows, label, colour, height, tip)
  const LANES = [
    ['g', 'cogs ⇄ smart pin (pin.sv\'s cog side)'],
    ['dir', 'DIR', '#ff9f5a', 14, 'pin_dir: the cogs\' DIR bits ORed, at pin.sv. In a smart mode, low holds the smart pin in reset'],
    ['cout', 'OUT', '#f5d742', 14, 'pin_out: each cog\'s DIR & OUT, ORed, at pin.sv. A smart output or OTHER replaces it at the pad'],
    ['in', 'IN', '#5CF59A', 14, 'IN as a cog reads it (TESTP / INA): the pad\'s level through the input registers, or a smart pin\'s IN flag'],
    ['g', 'smart pin ⇄ pad (pin.sv\'s pad side: the pad has no Verilog)'],
    ['oe', 'OE', '#ff9f5a', 14, 'the pad\'s output enable: DIR, or in a smart mode TT bit 0 (DIR is then the reset)'],
    ['pout', 'OUT', '#f5d742', 14, 'what pin.sv tells the pad to put out: a smart output, OTHER, or the cogs\' OUT (before the pad\'s own output inversion)'],
    ['v', 'pin', '#5ee0e6', 40, 'the pin\'s voltage, 0 .. 3.3 V, the logic threshold dashed'],
    ['pin_', 'IN', '#5CF59A', 14, 'the pad\'s logic level into pin.sv (after its comparator / Schmitt and input inversion; in ADC / DAC modes the ADC\'s bitstream)'],
  ];
  const FFF = ['A, B', 'A AND B, B', 'A OR B, B', 'A XOR B, B', 'A, B filtered (filt0)', 'A, B filtered (filt1)', 'A, B filtered (filt2)', 'A, B filtered (filt3)'];

  // ── the Scene: the mode as a picture, per family of mode (as the Streamer window's, src/xfrwin.js, whose boxes,
  //    arrows, strips and row drawing it shares: XfrWin.scene) - where the input comes from, what the mode does with it,
  //    where the result goes, only the rows that mode needs (from the replay's per-clock ring, view.hist), now / next ──
  const FAM_TITLE = { off: 'Smart pin off', dat: 'Long repository', dac: 'DAC level (noise / dither)', tra: 'Pulse output', edg: 'Transition output', nco: 'NCO', pwm: 'PWM',
    mtr: 'Counting / timing', snc: 'SINC / ADC filter', scp: 'Scope', usb: 'USB', ser: 'Serial' };
  const REL = [0, 1, 2, 3, null, -3, -2, -1];
  const XS = () => (typeof XfrWin !== 'undefined' && XfrWin.scene) || (typeof window !== 'undefined' && window.XfrWin && window.XfrWin.scene) || null;
  const lv = b => `<span class="xs-lv${b ? ' on' : ''}">${b ? 1 : 0}</span>`;
  const plural = (n, w) => `${n.toLocaleString()} ${w}${n === 1 ? '' : 's'}`;
  const fmtT = (clk, f) => { if (!f) return ''; const s = clk / f; return s >= 1 ? +s.toPrecision(3) + ' s' : s >= 1e-3 ? +(s * 1e3).toPrecision(3) + ' ms' : s >= 1e-6 ? +(s * 1e6).toPrecision(3) + ' µs' : +(s * 1e9).toPrecision(3) + ' ns'; };
  const fmtHz = x => x >= 1e6 ? +(x / 1e6).toPrecision(4) + ' MHz' : x >= 1e3 ? +(x / 1e3).toPrecision(4) + ' kHz' : +x.toPrecision(4) + ' Hz';
  const wheelSvg = frac => { const ang = frac * 2 * Math.PI, ax = 22 + 18 * Math.sin(ang), ay = 22 - 18 * Math.cos(ang);
    return `<svg width="44" height="44" viewBox="0 0 44 44"><circle cx="22" cy="22" r="18" fill="none" stroke="#2a3140"/><line x1="22" y1="4" x2="22" y2="9" stroke="#ff9f5a"/><line x1="22" y1="22" x2="${ax.toFixed(1)}" y2="${ay.toFixed(1)}" stroke="#5ee0e6" stroke-width="2"/></svg>`; };
  const barSvg = (frac, mark) => `<svg width="84" height="10" viewBox="0 0 84 10"><rect x="0" y="2" width="84" height="6" rx="3" fill="#1d2430"/><rect x="0" y="2" width="${(84 * Math.max(0, Math.min(1, frac))).toFixed(1)}" height="6" rx="3" fill="#5ee0e6"/>${mark !== undefined ? `<line x1="${(84 * Math.max(0, Math.min(1, mark))).toFixed(1)}" y1="0" x2="${(84 * Math.max(0, Math.min(1, mark))).toFixed(1)}" y2="10" stroke="#f5d742" stroke-width="2"/>` : ''}</svg>`;
  // an input selector's pin (null: this pin's own OUT)
  const selPin = (pin, sel) => REL[sel] === null ? null : (pin + REL[sel]) & 63;
  // ── the pad: what the WRPIN value makes of the pin itself, whatever the smart mode (the Scene's lower half, v100:
  //    Chip's "a low-level pad scene under EVERY smart pin scene ... the full WRPIN value shown and broken down").
  //    %AAAA_BBBB_FFF_MMMMMMMMMMMMM_TT_SSSSS_0: A / B the input selectors, FFF their logic / filter, M the pad (its
  //    receiver, what its output follows, the drive strengths or the DAC / comparator level), TT the output's source
  //    and enable, SSSSS the smart mode. All of it is read off the WRPIN value (v.wq); the levels "now" are the
  //    simulator's (the rows' last column). The simulator's own decode of the same bits: P2.padMode, dacLevelInto ──
  const DRV = ['fast', '1.5 kΩ', '15 kΩ', '150 kΩ', '1 mA', '100 µA', '10 µA', 'float'];
  const DRV_TIP = ['fast: a few ohms, the full drive', 'through 1.5 kΩ', 'through 15 kΩ', 'through 150 kΩ', 'a 1 mA current source', 'a 100 µA current source', 'a 10 µA current source', 'not driven (float)'];
  const FC = { A: '#5ee0e6', B: '#a99bff', F: '#7ce38b', M: '#f5d742', C: '#ff9f5a', I: '#ff6b7d', O: '#f07ad8', H: '#4fb3ff', L: '#66e0b8', D: '#ffd1a1', T: '#e0a3ff', S: '#c9e265', Z: '#59616e' };
  const SELS = ['pin', '+1', '+2', '+3', 'OUT', '−3', '−2', '−1'], FSH = ['A, B', 'A&B', 'A|B', 'A^B', 'filt0', 'filt1', 'filt2', 'filt3'];
  const DAC_R = ['990 Ω', '600 Ω', '124 Ω', '75 Ω'], DAC_V = [3.3, 2.0, 3.3, 2.0];
  const ADC_WHAT = ['GIO: its own ground (a calibration point)', 'VIO: its own 3.3 V (a calibration point)', 'nothing: the input floats', 'the pin, 1×', 'the pin, 3.16×', 'the pin, 10×', 'the pin, 31.6×', 'the pin, 100×'];
  const b2 = (x, n) => (x >>> 0).toString(2).padStart(n, '0');
  // the pad mode M[12:0] by its kind, with its sub-fields as the strip shows them: [bits, colour key, name, short, tip]
  function padOf(wq, pin) {
    const M = (wq >>> 8) & 0x1FFF, o = { M, tt: (wq >>> 6) & 3, sm: (wq >>> 1) & 31, adj: pin ^ 1, C: 0, I: 0, O: 0, inB: false, fb: false, fbn: false };
    const cio = () => { o.C = (M >>> 8) & 1; o.I = (M >>> 7) & 1; o.O = (M >>> 6) & 1; };
    const hl = () => { o.hi = (M >>> 3) & 7; o.lo = M & 7; };
    const fC = () => [String(o.C), 'C', 'C', o.C ? 'sync' : '–', 'C (P_SYNC_IO): ' + (o.C ? 'IN and the output are registered: a clock later' : '0: IN and the output are not registered')];
    const fI = () => [String(o.I), 'I', 'I', o.I ? 'inv' : '–', 'I (P_INVERT_IN): ' + (o.I ? 'IN is inverted' : '0: IN is not inverted')];
    const fO = () => [String(o.O), 'O', 'O', o.O ? 'inv' : '–', 'O (P_INVERT_OUTPUT): ' + (o.O ? 'the output is inverted (a smart output too)' : '0: the output is not inverted')];
    const fH = () => [b2(o.hi, 3), 'H', 'HHH', DRV[o.hi], 'HHH: driving high, ' + DRV_TIP[o.hi]];
    const fL = () => [b2(o.lo, 3), 'L', 'LLL', DRV[o.lo], 'LLL: driving low, ' + DRV_TIP[o.lo]];
    if (!(M >>> 12)) {
      const f = M >>> 9; cio(); hl();
      o.kind = 'logic'; o.recv = f <= 2 ? 'logic' : f <= 5 ? 'schmitt' : 'cmp'; o.inB = f === 2 || f === 5; o.fb = f === 1 || f === 2 || f === 4 || f === 5 || f === 7;
      o.name = ['P_LOGIC_A', 'P_LOGIC_A_FB', 'P_LOGIC_B_FB', 'P_SCHMITT_A', 'P_SCHMITT_A_FB', 'P_SCHMITT_B_FB', 'P_COMPARE_AB', 'P_COMPARE_AB_FB'][f];
      o.parts = [[b2(f, 4), 'M', 'pad mode', o.name.slice(2), o.name], fC(), fI(), fO(), fH(), fL()];
    } else if ((M >>> 10) === 4) {
      o.adc = (M >>> 7) & 7; o.O = (M >>> 6) & 1; hl(); o.kind = 'adc';
      o.name = ['P_ADC_GIO', 'P_ADC_VIO', 'P_ADC_FLOAT', 'P_ADC_1X', 'P_ADC_3X', 'P_ADC_10X', 'P_ADC_30X', 'P_ADC_100X'][o.adc];
      o.parts = [[b2(M >>> 7, 6), 'M', 'pad mode', o.name.slice(2), o.name + ': the pin is an ADC, converting ' + ADC_WHAT[o.adc]], fO(), fH(), fL()];
    } else if ((M >>> 10) === 5) {
      o.dac = (M >>> 8) & 3; o.D = M & 255; o.kind = 'dac';
      o.name = ['P_DAC_990R_3V', 'P_DAC_600R_2V', 'P_DAC_124R_3V', 'P_DAC_75R_2V'][o.dac];
      o.parts = [[b2(M >>> 8, 5), 'M', 'pad mode', o.name.slice(2), o.name + ': the pin is a DAC output, ' + DAC_R[o.dac] + ', 0 .. ' + DAC_V[o.dac] + ' V'], [b2(o.D, 8), 'D', 'DDDDDDDD', '$' + o.D.toString(16).toUpperCase().padStart(2, '0'), 'D: the DAC level, a cog\'s DAC channel (D[3:0] = the cog), or the two BIT_DAC levels (D[7:4] high, D[3:0] low): TT says which']];
    } else {
      const f = (M >>> 9) & 3; o.C = (M >>> 8) & 1; o.D = M & 255; o.kind = 'level'; o.recv = 'level'; o.inB = f >= 2; o.fb = f > 0; o.fbn = !!(f & 1); o.hi = 1; o.lo = 1;
      o.name = ['P_LEVEL_A', 'P_LEVEL_A_FBN', 'P_LEVEL_B_FBP', 'P_LEVEL_B_FBN'][f];
      o.parts = [[b2(M >>> 9, 4), 'M', 'pad mode', o.name.slice(2), o.name], fC(), [b2(o.D, 8), 'D', 'DDDDDDDD', (o.D / 256 * 3.3).toFixed(2) + ' V', 'D: the comparator\'s level, D / 256 × 3.3 V']];
    }
    return o;
  }
  const tg = keys => keys.split('').map(k => `<i class="ps-tg" data-k="${k}" style="--c:${FC[k]}" title="set by the ${{ A: 'AAAA', B: 'BBBB', F: 'FFF', M: 'pad mode', C: 'C', I: 'I', O: 'O', H: 'HHH', L: 'LLL', D: 'D', T: 'TT', S: 'SSSSS' }[k]} field of the WRPIN value">${k}</i>`).join('');
  function padScene(v) {
    const S = XS(); if (!S) return null;
    const { box, arrow } = S, wq = v.wq >>> 0, pin = v.pin, P = padOf(wq, pin), sm = P.sm, tt = P.tt, odd = pin & 1;
    const RR = v.rows && v.rows.pins && v.rows.pins[pin], last = k => { if (!RR || !RR[k]) return null; const a = RR[k][1]; for (let j = a.length - 1; j >= 0; j--) if (a[j] !== null) return a[j]; return null; };
    const now = (k, z) => { const x = last(k); return x === null ? '' : `<br>now ${x < 0 ? (z || 'not driving') : lv(x)}`; };
    const aI = wq >>> 31, aS = (wq >>> 28) & 7, bI = (wq >>> 27) & 1, bS = (wq >>> 24) & 7, fs = (wq >>> 21) & 7;
    // the strip: every field of the 32 bits, in order
    const chip = ([bits, key, name, short, tip]) => `<span class="ps-f" data-k="${key}" style="--c:${FC[key]}" title="${esc(tip)}"><b>${bits}</b><i>${esc(name)}</i><u>${esc(short)}</u></span>`;
    const other = odd ? `NOT P${pin - 1}'s output` : 'a pseudo-random bit';
    const ttTip = !sm ? (P.kind === 'dac' ? ['%00: OUT turns the ADC on; the DAC level is D', '%01: OUT turns the ADC on; the DAC is cog D[3:0]\'s channel', '%10: OUT picks the BIT_DAC level, D[7:4] high / D[3:0] low', '%11: OTHER picks the BIT_DAC level'][tt]
        : (tt & 2 ? 'TT = %1x: OTHER (' + other + ') drives the output' : 'TT = %0x: OUT drives the output') + '; DIR enables it')
      : (tt & 1 ? 'TT bit 0 = 1: the output is enabled, whatever DIR is' : 'TT bit 0 = 0: the output is disabled, whatever DIR is') + '; ' +
        (sm <= 3 ? (tt & 2 ? 'TT bit 1 = 1: OTHER turns the ADC on' : 'TT bit 1 = 0: OUT turns the ADC on') : tt & 2 ? 'TT bit 1 = 1: OTHER, not the smart output, goes to the pad' : 'TT bit 1 = 0: the smart output goes to the pad');
    const fields = [
      [b2(wq >>> 28, 4), 'A', 'AAAA', (aI ? '!' : '') + SELS[aS], `A input: ${aI ? 'NOT ' : ''}${SEL[aS]}`],
      [b2((wq >>> 24) & 15, 4), 'B', 'BBBB', (bI ? '!' : '') + SELS[bS], `B input: ${bI ? 'NOT ' : ''}${SEL[bS]}`],
      [b2(fs, 3), 'F', 'FFF', FSH[fs], 'the A / B logic or filter: ' + FFF[fs]],
      ...P.parts,
      [b2(tt, 2), 'T', 'TT', sm ? (tt & 1 ? 'on' : 'off') + (tt & 2 ? ', OTHER' : '') : P.kind === 'dac' ? ['level', 'cog', 'BIT', 'BIT, OTHER'][tt] : tt & 2 ? 'OTHER' : 'OUT', ttTip],
      [b2(sm, 5), 'S', 'SSSSS', sm ? 'smart' : 'off', 'the smart pin mode: ' + v.modeName + ' (the picture above)'],
      ['0', 'Z', '', '', 'bit 0: not used'],
    ];
    const strip = `<span class="ps-wv" title="The WRPIN value, D[31:0]: %AAAA_BBBB_FFF_MMMMMMMMMMMMM_TT_SSSSS_0. Each field is named under its bits; hover one for what it says. The letters on the boxes below are the fields that set that part of the pad.">WRPIN ${hex(wq, 32)}</span>` + fields.map(chip).join('');
    // ── the output: what the pad is told to put out, whether it is enabled, how it drives ──
    const dacPad = P.kind === 'dac', inv = P.O ? ', inverted (O)' : '';
    let src, srcSub = '', srcTag = 'TS';
    if (dacPad) {
      const fsV = DAC_V[P.dac], volts = d => (d / 255 * fsV).toFixed(2) + ' V';
      const bit = sm > 3 ? (tt & 2 ? 'OTHER' : 'the smart output') : tt & 1 ? 'OTHER' : 'OUT';
      src = !sm && tt === 0 ? `the level D = ${P.D}<br>${volts(P.D)}` : !sm && tt === 1 ? `cog ${P.D & 15}'s DAC channel ${pin & 3}<br><span class="dim">its streamer / SETDACS</span>`
        : sm >= 1 && sm <= 3 ? `the smart pin's level<br><span class="dim">${sm === 1 ? 'noise' : 'Y, dithered'}</span>`
        : `BIT_DAC: ${bit} picks<br>high ${volts(((P.D >>> 4) & 15) * 17)}, low ${volts((P.D & 15) * 17)}`;
      srcSub = !sm && tt < 2 ? 'OUT high turns the pin\'s ADC on' : sm >= 1 && sm <= 3 ? (tt & 2 ? 'OTHER' : 'OUT') + ' high turns the pin\'s ADC on' : 'D[7:4] / D[3:0] × 17 of 255';
      srcTag = 'TSD';
    } else if (P.fb) {
      const what = P.recv === 'cmp' ? 'the comparison' : P.recv === 'level' ? (P.fbn ? 'NOT the comparison' : 'the comparison') : P.inB ? `P${P.adj}'s level` : 'its own IN';
      src = `${what}<br><span class="dim">feedback: not OUT</span>`; srcSub = P.recv === 'level' ? '' : 'the receiver\'s output comes back out' + inv; srcTag = 'M' + (P.O ? 'O' : '');
    } else if (sm) { src = tt & 2 ? `OTHER<br><span class="dim">${other}</span>` : 'the smart output<br><span class="dim">the mode above</span>'; srcSub = (tt & 2 ? 'TT bit 1 = 1' : 'TT bit 1 = 0') + inv; srcTag = 'TS' + (P.O ? 'O' : ''); }
    else { src = tt & 2 ? `OTHER<br><span class="dim">${other}</span>` : 'OUT<br><span class="dim">the cogs\' OUT bits, ORed</span>'; srcSub = (tt & 2 ? 'TT = %1x' : 'TT = %0x') + inv; srcTag = 'T' + (P.O ? 'O' : ''); }
    const en = sm ? (tt & 1 ? 'always on<br><span class="dim">TT bit 0 = 1</span>' : 'always off<br><span class="dim">TT bit 0 = 0</span>') : 'DIR<br><span class="dim">any cog\'s DIR bit</span>';
    const enSub = sm ? 'DIR is the smart pin\'s reset here' : '';
    const drv = dacPad ? `DAC, ${DAC_R[P.dac]}<br>0 .. ${DAC_V[P.dac]} V` : P.kind === 'level' ? 'through 1.5 kΩ<br><span class="dim">high and low</span>' : `high: ${DRV[P.hi]}<br>low: ${DRV[P.lo]}`;
    const drvSub = dacPad ? 'an 8-bit level, not a logic drive' : P.kind === 'level' ? 'fixed in the level modes' : (P.hi === 7 && P.lo === 7 ? 'never drives' : P.hi === 7 ? 'open drain: only pulls low' : P.lo === 7 ? 'open source: only pulls high' : '');
    const volt = last('v'), pinBox = box(`P${pin}`, volt === null ? '—' : volt.toFixed(2) + ' V', 'the pin');
    const bitDac = dacPad && (sm > 3 || (!sm && tt >= 2));     // (a DAC level isn't a bit: no "now 0 / 1" there)
    const out = box('the output follows ' + tg(srcTag), src + (dacPad && !bitDac ? '' : now('pout', '')), srcSub) + arrow('') + box('enabled by ' + tg(sm ? 'TS' : 'S'), en + now('oe', ''), enSub) + arrow('') +
      box('drive ' + tg(dacPad ? 'M' : P.kind === 'level' ? 'M' : 'HL'), drv, drvSub) + arrow('') + pinBox;
    // ── the input: the receiver, I / C, then the A / B selectors and their logic, to IN ──
    const from = P.inB ? `<a href="#" data-goto="${P.adj}" title="Show P${P.adj}">P${P.adj}</a> <span class="dim">the neighbour</span>` : `P${pin}`;
    let rc, rcSub = '';
    if (P.kind === 'adc') { rc = `ADC: a bit stream<br><span class="dim">of ${ADC_WHAT[P.adc]}</span>`; rcSub = 'the density of 1s is the voltage: a SINC or count smart mode reads it'; }
    else if (dacPad) { const adcOn = sm > 3 || (!sm && tt >= 2) ? null : sm && (tt & 2) ? 'OTHER' : 'OUT';
      rc = adcOn ? `the pin's ADC<br><span class="dim">while ${adcOn} is high</span>` : '0<br><span class="dim">BIT_DAC: the ADC is off</span>'; rcSub = 'a DAC pin\'s IN is its ADC\'s bits, else 0: never its own level'; }
    else if (P.recv === 'logic') { rc = `${from} &gt; 1.55 V<br><span class="dim">a logic threshold</span>`; }
    else if (P.recv === 'schmitt') { rc = `${from}, Schmitt<br><span class="dim">high above 2.06 V, low below 1.12 V</span>`; }
    else if (P.recv === 'cmp') { rc = `P${pin} &gt; <a href="#" data-goto="${P.adj}" title="Show P${P.adj}">P${P.adj}</a><br><span class="dim">a comparator: this pin against its neighbour</span>`; }
    else { rc = `${from} &gt; ${(P.D / 256 * 3.3).toFixed(2)} V<br><span class="dim">a comparator against the level D = ${P.D}</span>`; }
    const post = [P.I ? 'inverted (I)' : '', P.C ? 'registered: a clock later (C)' : ''].filter(Boolean).join(', ');
    const sel = (inv2, s, val) => { const p = selPin(pin, s); return `${inv2 ? 'NOT ' : ''}${p === null ? 'this pin\'s OUT' : p === pin ? 'this pad' : `<a href="#" data-goto="${p}" title="Show P${p}">P${p}</a>'s pad`} ${lv(val)}`; };
    const ab = `A = ${sel(aI, aS, v.ain)}<br>B = ${sel(bI, bS, v.bin)}`;
    const inWhat = sm ? `the smart pin's IN flag<br>now ${lv(v.in)}` : `A${fs && fs < 4 ? [' AND B', ' OR B', ' XOR B'][fs - 1] : fs >= 4 ? ', filtered' : ''}<br>now ${lv(v.in)}`;
    const inn = box(P.inB && P.recv !== 'cmp' ? `P${P.adj}` : `P${pin}`, volt === null || (P.inB && P.recv !== 'cmp') ? 'the pin' : volt.toFixed(2) + ' V', P.inB && P.recv !== 'cmp' ? 'its neighbour, not this pin' : '') + arrow('') +
      box('receiver ' + tg('M' + (P.kind === 'level' ? 'D' : '') + (P.I ? 'I' : '') + (P.C ? 'C' : '')), rc + now('pin_', ''), [post, rcSub].filter(Boolean).join('; ')) + arrow('pad IN') +
      box('A / B inputs ' + tg('ABF'), ab, fs ? FFF[fs] : 'each picks a pad\'s IN (or this pin\'s OUT); no logic, no filter') + arrow(sm ? 'to the mode' : '') +
      box('IN ' + tg('S'), inWhat, sm ? 'a cog\'s IN / TESTP reads the flag, not the pad' : 'what a cog\'s IN / TESTP reads');
    return { strip, out, inn, name: P.name };
  }
  function sceneOf(v) {
    const S = XS(); if (!S) return null;
    const { box, arrow } = S;
    const wq = v.wq >>> 0, g = v.group, m = v.mode, x = v.xq >>> 0, y = v.yq >>> 0, z = v.zq >>> 0, sq = v.sq & 0xFFFF, f = v.freq || 0;
    const lo = a => a & 0xFFFF, hi = a => a >>> 16, H = v.hist, RR = v.rows && v.rows.pins && v.rows.pins[v.pin];
    const tt0 = (wq >>> 6) & 1, dacPad = ((wq >>> 18) & 7) === 5;
    const T = c => f ? ` (${fmtT(c, f)})` : '';
    // the inputs: A / B by their selectors, then the logic / filter
    const inBox = (ab, what) => {
      const sel = ab === 'A' ? (wq >>> 28) & 7 : (wq >>> 24) & 7, inv = ab === 'A' ? wq >>> 31 : (wq >>> 27) & 1, p = selPin(v.pin, sel);
      const src = p === null ? 'this pin\'s OUT' : p === v.pin ? `P${p} (this pin)` : `<a href="#" data-goto="${p}" title="Show P${p}">P${p}</a> (${SEL[sel]})`;
      return box(ab + ' input', `${inv ? 'NOT ' : ''}${src}<br>now ${lv(ab === 'A' ? v.ain : v.bin)}`, what || '');
    };
    const aSrc = () => { const p = selPin(v.pin, (wq >>> 28) & 7); return ((wq >>> 31) ? 'NOT ' : '') + (p === null ? 'OUT' : 'P' + p); };
    const fsel = (wq >>> 21) & 7;
    const logic = () => fsel ? arrow('') + box(fsel >= 4 ? 'filter' : 'A / B logic', `${esc(FFF[fsel])}<br>A now ${lv(v.a & 1)}`, fsel >= 4 ? 'A and B each through the hub\'s filter ' + (fsel & 3) : 'A is combined with B') : '';
    const inputs = (useB, wa, wb) => inBox('A', wa) + (useB ? inBox('B', wb) : '') + logic();
    const outBox = what => box('OUT → pin', `P${v.pin} ${lv(v.out)}`, (tt0 ? 'TT bit 0 = 1: drives the pin' : 'TT bit 0 = 0: not driven, the output goes nowhere') + (what ? '; ' + what : ''));
    const resBox = (what, cz) => box('IN / RDPIN', `IN ${lv(v.in)}<br>R ${cz || hex(v.r, 8)}${v.c !== undefined ? ` C ${v.c}` : ''}`, what);
    // the rows: from the replay's ring (columns as the window's span)
    const L = [];
    const has = H && H.n > 0;
    const fl = b => j => H.fo[j] === null ? null : (H.fo[j] >>> b) & 1;
    const lane = (kind, name, col, hh, val, tip, top, fmt) => { if (has) L.push([kind, name, col, hh, val, tip, top, fmt]); };
    const outLane = () => lane('dig', 'OUT', '#f5d742', 12, fl(0), 'out_f: the smart output (it reaches the pin ' + (v.outLag || 6) + ' clocks later)');
    const inLane = (t) => lane('tick', 'IN ↑', '#7ce38b', 9, fl(4), t || 'the mode raises IN (a cog sees it on TESTP / INA; AKPIN / RDPIN lowers it)');
    const aLane = (t) => lane('dig', 'A', '#5ee0e6', 12, fl(2), t || 'the A input, as the mode gets it');
    const bLane = (t) => lane('dig', 'B', '#a99bff', 12, fl(3), t || 'the B input');
    const vLane = () => { if (has && RR && RR.v && RR.v[0].length === H.n) L.push(['ana', 'pin V', '#5ee0e6', 26, j => { const a = RR.v[0][j], b = RR.v[1][j]; return a === null ? null : (a + b) / 2; }, 'the pin\'s voltage, 0 .. 3.3 V', 3.3, a => a.toFixed(2) + ' V']); };
    const zv = j => H.z[j], yv = j => H.y[j], xv = j => H.x[j], sv = j => H.s[j], rv = j => H.r[j];
    const dec = n => (n >>> 0).toLocaleString();
    let cap = '', flow = '', now = '', next = '', idle = '';
    const B = lo(x) || 0x10000, pc = hi(x);   // (pin_mod's base period and its down-counter per~)
    switch (g) {
      case 'off':
        idle = `P${v.pin}'s smart pin is off (mode %00000). Its IN is the A input${fsel ? ' (' + esc(FFF[fsel]) + ')' : ''}: ${(wq >>> 31) ? 'NOT ' : ''}${selPin(v.pin, (wq >>> 28) & 7) === null ? 'its own OUT' : 'P' + selPin(v.pin, (wq >>> 28) & 7)}, now ${v.in}.` +
          `<br><span class="dim">WRPIN sets a smart mode (P_NCO_FREQ, P_PWM_SAWTOOTH, P_ASYNC_TX ...); DIR high then starts it. The pad - what the rest of the WRPIN value makes of the pin - is below.</span>`;
        break;
      case 'dat':
        cap = 'A long WXPIN writes, held in Z for any cog\'s RDPIN; IN rises a clock after each WXPIN.';
        flow = box('WXPIN', 'writes Z', 'any cog') + arrow('') + box('Z (dat)', `${hex(z, 8)}<br>= ${dec(z)}`, 'the long held') + arrow('RDPIN') + resBox('IN high since the last WXPIN, until AKPIN / RDPIN');
        lane('bus', 'Z', '#e0a3ff', 16, zv, 'the long held', 0, a => hex(a, 8)); inLane('a WXPIN: IN rises');
        now = `Z holds ${hex(z, 8)}; IN is ${v.in ? 'high (not acknowledged yet)' : 'low'}.`;
        next = 'The next WXPIN replaces Z and raises IN.';
        break;
      case 'dac': {
        const noise = m === 1, cur = hi(y), nxt = lo(y), d = v.ext && v.ext.dac !== undefined ? v.ext.dac : cur >>> 8;
        cap = noise ? 'The DAC puts out noise: a new random level every clock. Z counts the A highs (the ADC\'s bits) each base period, for RDPIN.' :
          `The DAC puts out Y's 16-bit level: the top byte, ${m === 2 ? 'dithered by noise' : 'dithered by PWM'} with the low byte, so it averages to Y / 256; Z counts A's highs (the ADC) each period.`;
        flow = (noise ? box('noise', 'pin_rnd', 'a new byte a clock') : box('Y (WYPIN)', `cur ${hex(cur, 4)}<br>nxt ${hex(nxt, 4)}`, 'nxt becomes cur at the period\'s end') + arrow(m === 2 ? 'noise dither' : 'PWM dither')) +
          box('DAC → pin', `level ${d} of 255`, dacPad ? 'the pad\'s DAC (P = DAC mode)' : 'P isn\'t a DAC mode: no level reaches the pin') +
          arrow('ADC bits: A') + box('Z (adc)', `${dec(z)}<br>A ${aSrc()} ${lv(v.ain)}`, `A's highs this period (${B} clocks): the ADC`) + arrow('period end') + resBox('Z each period');
        lane('ana', 'level', '#66e0b8', 26, j => H.y[j] === null ? null : H.y[j] >>> 24, 'the DAC\'s level this period (cur\'s top byte; the dither adds its low byte)', 255); vLane(); aLane('A: the ADC\'s bit'); inLane('a base period ends: Z to RDPIN, nxt to cur');
        now = `per~ ${pc} of ${B}; Z ${dec(z)} A highs so far.`;
        next = `In ${plural(Math.max(1, pc), 'clock')}${T(Math.max(1, pc))} the period ends: Z goes to RDPIN, IN rises${noise ? '' : ', nxt (' + hex(nxt, 4) + ') becomes the level'}.`;
        break;
      }
      case 'tra': case 'edg': {
        const pulse = g === 'tra', lev = hi(y);
        cap = pulse ? `Sends Z pulses (WYPIN), one each base period of ${plural(B, 'clock')}: OUT is high while the period's down-counter is above ${lev}, ${plural(Math.max(0, B - lev), 'clock')} a pulse. IN rises when the last one ends.`
          : `Toggles OUT Z times (WYPIN), once each base period of ${plural(B, 'clock')}. IN rises on the last transition.`;
        flow = box('base period', `${plural(B, 'clock')}${T(B)}<br>per~ ${pc}`, 'X[15:0]; per~ counts down to 1') + arrow(pulse ? `per~ > ${lev}` : 'each period') +
          box(pulse ? 'pulses left' : 'transitions left', `Z ${dec(z)}`, 'WYPIN sets it') + arrow('') + outBox() + arrow('') + resBox('raised when Z runs out');
        outLane(); lane('ana', 'per~', '#4fb3ff', 22, j => H.x[j] === null ? null : hi(H.x[j]), 'the base period\'s down-counter: a new period at 1', B);
        lane('bus', 'Z left', '#e0a3ff', 15, zv, pulse ? 'pulses to go' : 'transitions to go', 0, dec); inLane();
        now = z ? `${pulse ? 'Pulse' : 'Transition'}s running: ${dec(z)} to go, per~ ${pc}.` : `Done: Z = 0, OUT ${pulse ? 'low' : 'holds ' + (v.out ? 'high' : 'low')}.`;
        next = z ? `About ${plural(z * B, 'clock')}${T(z * B)} to go; then IN rises.` : 'A WYPIN starts another train.';
        break;
      }
      case 'nco': {
        const duty = m === 7, frac = z / 4294967296, rate = f && y ? f * y / 4294967296 / B : 0;
        cap = `Each base period (${plural(B, 'clock')}) Z += Y; OUT is ${duty ? 'the carry out of Z (a duty: Y / 2^32 of the periods)' : 'Z\'s top bit (a square wave)'}${rate ? ', ' + fmtHz(rate) : ''}. IN rises on each carry.`;
        flow = box('base period', `${plural(B, 'clock')}${T(B)}<br>per~ ${pc}`, 'X[15:0]') + arrow('each period') +
          box('Z += Y', `${wheelSvg(frac)}<br>Y ${hex(y, 8)}<br>Z ${hex(z, 8)}`, `phase ${(frac * 360).toFixed(0)}°`) + arrow(duty ? 'carry' : 'Z[31]') + outBox(rate ? fmtHz(rate) : '') + arrow('') + resBox('IN on each carry; RDPIN reads Z');
        lane('saw', 'Z', '#5ee0e6', 30, zv, 'the NCO accumulator: + Y each base period; the wrap is the carry'); outLane(); inLane('a carry out of Z: IN rises');
        const adds = y ? Math.ceil((4294967296 - z) / y) : 0, toCarry = adds ? (adds - 1) * B + Math.max(1, pc) : 0;
        now = `Z at ${(frac * 100).toFixed(1)}% of a turn, per~ ${pc} of ${B}.`;
        next = y ? `The next add in ${plural(Math.max(1, pc), 'clock')}; the next carry (IN rises) in ${plural(adds, 'add')}, about ${plural(toCarry, 'clock')}${T(toCarry)}.` : 'Y = 0: Z never moves (WYPIN sets the step).';
        break;
      }
      case 'pwm': {
        const fra = hi(z) || 0x10000, ctr = lo(z), cur = hi(y), nxt = lo(y), tri = m === 8, smps = m === 10, up = sq & 1;
        const frame = (tri ? 2 : 1) * fra * B;
        cap = `${tri ? 'A triangle' : smps ? 'A switch-mode (SMPS)' : 'A sawtooth'} PWM: the frame counter steps once per base period (${plural(B, 'clock')}) ${tri ? 'up to ' + fra + ' and back down' : 'from 1 to ' + fra}; OUT is high while the duty (${cur}) ≥ the counter` +
          `${smps ? ', and A / B end the pulse early (V and I feedback)' : ''}. A frame is ${plural(frame, 'clock')}${f ? ' (' + fmtHz(f / frame) + ')' : ''}; IN rises at each frame's end, where the next duty is taken.`;
        flow = (smps ? inputs(true, 'V feedback: high ends the pulse', 'I feedback') + arrow('') : '') +
          box('base period', `${plural(B, 'clock')}${T(B)}<br>per~ ${pc}`, 'X[15:0]') + arrow('steps') +
          box('frame counter', `${barSvg(ctr / fra, cur / fra)}<br>${ctr} of ${fra}${tri ? (up ? ' ↑' : ' ↓') : ''}`, 'X[31:16] = the frame; the yellow mark: the duty') + arrow(`OUT while ${cur} ≥ counter`) +
          outBox(`duty ${cur} / ${fra} = ${(100 * Math.min(cur, fra) / fra).toFixed(1)}%`) + arrow('') + box('next duty', `${nxt}`, 'WYPIN; taken at the frame\'s end') ;
        lane('ana', 'counter', '#4fb3ff', 26, j => H.z[j] === null ? null : lo(H.z[j]), 'the frame counter', fra); outLane();
        lane('bus', 'duty', '#e0a3ff', 15, j => H.y[j] === null ? null : hi(H.y[j]), 'the duty this frame (taken from WYPIN at the frame\'s end)', 0, String); inLane('a frame ends: IN rises, the next duty is taken');
        if (smps) { aLane('A: V feedback'); bLane('B: I feedback'); }
        const left = tri ? (up ? (fra - ctr) * B : (ctr - 1 + fra) * B) : (fra - ctr) * B + Math.max(1, pc);
        now = `counter ${ctr} of ${fra}${tri ? (up ? ', counting up' : ', counting down') : ''}; OUT ${v.out ? 'high' : 'low'}.`;
        next = `The frame ends in about ${plural(Math.max(1, left), 'clock')}${T(Math.max(1, left))}: IN rises and the duty becomes ${nxt}.`;
        break;
      }
      case 'mtr': {
        const mi = m & 31, tmc = (sq >>> 2) & 7, useB = mi === 11 || mi === 12 || mi === 13 || (mi >= 14 && mi <= 15 && (tmc & 1)) || mi >= 19;
        const sz = z | 0;
        const what = {
          11: 'Z goes up or down with each step of the A / B quadrature encoder', 12: 'Z + 1 on each A rise while B is high', 13: 'Z + 1 on an A rise with B high, - 1 with B low',
          14: 'Z + 1 on each A rise' + (tmc & 1 ? ', - 1 on each B rise' : ''), 15: 'Z + 1 each clock A is high' + (tmc & 1 ? ', - 1 each clock B is high' : ''),
          16: 'Z counts the clocks A stays in a state; each A edge sends that time to RDPIN (C = the state that ended)', 17: 'Z counts the clocks since A\'s last edge; each A fall sends the high time to RDPIN',
          18: `Z counts clocks over X A ${['highs', 'rises', 'edges', 'edges'][(tmc >> 1) & 1 ? 2 : tmc & 1]}${tmc & 4 ? ' (or a timeout)' : ''}; Y counts them down`,
          19: 'over X periods (A\'s leading edge to B\'s trailing edge) Z counts the clocks', 20: 'over X periods Z counts A\'s high states', 21: 'over the periods that fill X+ clocks Z counts the clocks',
          22: 'over the periods that fill X+ clocks Z counts A\'s high states', 23: 'Z counts the periods that fill X+ clocks' }[mi] || esc(v.modeName);
        const msr = mi <= 15;
        cap = what.charAt(0).toUpperCase() + what.slice(1) + (msr ? (x ? `, over ${plural(x, 'clock')}${T(x)} (X): then Z goes to RDPIN and starts again.` : '; X = 0: continuous, RDPIN reads the running total.') : '. IN rises with each result.');
        flow = inputs(useB, mi === 11 ? 'the encoder\'s A' : '', mi === 11 ? 'the encoder\'s B' : '') + arrow('') +
          box('Z', `${msr ? sz.toLocaleString() : dec(z)}`, msr ? 'the count being made' : 'clocks / states so far') + (msr && !x ? '' : box('Y', `${dec(y)}${x ? ' of ' + dec(x) : ''}`, msr ? 'clocks left in this period' : mi === 18 ? 'events left' : mi <= 20 ? 'periods left' : 'clocks left, then the period\'s end')) +
          arrow('result') + resBox(msr ? 'the last period\'s count' : 'the last result', hex(v.r, 8) + ' = ' + (msr ? (v.r | 0).toLocaleString() : dec(v.r)));
        aLane(); if (useB) bLane();
        // (Z as a ramp, scaled to its largest value in view; a count that goes negative as values)
        // (Z as a ramp from its smallest to its largest value in view; a count that goes negative as values)
        let zmax = -1, zmin = Infinity, neg = false; if (has) for (let j = 0; j < H.n; j++) if (H.z[j] !== null) { const a = msr ? H.z[j] | 0 : H.z[j]; if (a < 0) neg = true; else { if (a > zmax) zmax = a; if (a < zmin) zmin = a; } }
        if (neg || zmax < 0) lane('bus', 'Z', '#e0a3ff', 15, zv, 'the count / time being made', 0, a => msr ? (a | 0).toLocaleString() : dec(a));
        else { const z0 = zmax > zmin ? zmin : 0; lane('ana', 'Z', '#e0a3ff', 26, j => H.z[j] === null ? null : H.z[j] - z0, `the count / time being made (from ${dec(z0)} at the bottom to ${dec(zmax)} at the top)`, Math.max(1, zmax - z0), a => dec(a + z0)); }
        if (x && !(mi === 16 || mi === 17)) lane('ana', 'Y', '#4fb3ff', 20, yv, 'Y: the period / event counter, down from X', x);
        inLane('a result: IN rises, R takes Z');
        now = `Z ${msr ? sz.toLocaleString() : dec(z)}; RDPIN would read ${msr ? (v.r | 0).toLocaleString() : dec(v.r)}.`;
        next = msr ? (x ? `The next result in ${plural(Math.max(1, y), 'clock')}${T(Math.max(1, y))}.` : 'Continuous: R follows Z every clock (no IN events).')
          : mi === 16 ? 'The next A edge sends Z.' : mi === 17 ? 'The next A fall sends Z (the high time).' : mi === 18 ? `${plural(Math.max(0, y), 'event')} to go${tmc & 4 ? ' (or the timeout)' : ''}.`
          : mi <= 20 ? `${plural(Math.max(0, y), 'period')} to go.` : `${plural(Math.max(0, y), 'clock')} to go, then the result at the next period's end.`;
        break;
      }
      case 'snc': {
        const md = (sq >>> 14) & 3, reload = sq & 0x3FFF, cn = v.ext && v.ext.cntr !== undefined ? v.ext.cntr : 0, ext = (m & 1) === 1;
        const MD = ['SINC2 conversion', 'SINC2 filter', 'SINC3 filter', 'raw bitstream'][md];
        cap = md === 3 ? `Shifts A's bits into Z: RDPIN reads the last 32 (the ADC's raw bitstream${ext ? ', a bit each B rise' : ''}); IN rises every ${plural(reload || 16384, 'clock')}.`
          : `${MD}: A's bits (the ADC's modulator) go through the integrators; every ${plural(reload || 16384, ext ? 'B rise' : 'clock')} a sample is taken${md === 0 ? ' (the count of highs, the conversion)' : ' (the difference, for the cog to finish the filter)'}, IN rises, RDPIN reads it.`;
        flow = inBox('A', 'the ADC bit when this pin is an ADC mode') + (ext ? inBox('B', 'the clock: a step each B rise') : '') + logic() + arrow(ext ? 'each B rise' : 'each clock') +
          (md === 3 ? box('Z: the last 32 bits', S.groupStrip(z, 1, -1, 'Z: the last 32 A bits, each new one in at bit 31'), '') :
            box('integrators', `inta ${dec(x & 0x7FFFFFF)}<br>${md & 2 ? 'intb ' + dec(y & 0x7FFFFFF) + '<br>' : ''}intc ${dec(z & 0x7FFFFFF)}`, md === 0 ? 'inta adds the bit-reversed reload for each high' : '27 bits, wrapping')) +
          arrow(`every ${reload || 16384}`) + resBox(md === 0 ? 'the conversion: A\'s highs in the window' : 'the sample', hex(v.r, 8) + (md === 0 ? ' = ' + dec(v.r & 0x7FFFFFF) : ''));
        vLane(); aLane('A: the bitstream'); lane('ana', 'window', '#4fb3ff', 18, j => { if (H.x[j] === null) return null; return ((H.x[j] >>> 27) & 15) | (((H.y[j] >>> 27) & 31) << 4) | (md === 3 ? 0 : ((H.z[j] >>> 27) & 31) << 9); }, 'the window\'s down-counter: a sample at 1', reload || 16384);
        lane('bus', 'R', '#e0a3ff', 15, rv, 'what RDPIN reads', 0, a => md === 0 ? dec(a & 0x7FFFFFF) : hex(a, 8)); inLane('a sample: IN rises');
        now = `window counter ${cn} of ${reload || 16384}; R ${md === 0 ? dec(v.r & 0x7FFFFFF) : hex(v.r, 8)}.`;
        next = `The next sample in ${plural(Math.max(1, cn), ext ? 'B rise' : 'clock')}${ext ? '' : T(Math.max(1, cn))}.`;
        break;
      }
      case 'scp': {
        const la = (x >>> 2) & 63, lb = (x >>> 10) & 63, filt = x & 3, armed = (z >>> 18) & 1, smp = z & 255;
        const FN = filt & 2 ? '30-tap Hann' : filt & 1 ? '47-tap Tukey' : '70-tap Tukey';
        cap = `A's last 70 bits through a ${FN} window give a sample (0..255) every clock; the trigger arms at level ${la} and fires (IN rises) when the sample crosses ${lb}.`;
        const taps = v.ext && v.ext.taps ? v.ext.taps : '';
        flow = inputs(false, 'the ADC bit when this pin is an ADC mode') + arrow('each clock') + box('tap line', `<span title="${esc(taps)}">${esc(taps.slice(-16))}<br>${(taps.match(/1/g) || []).length} of 70 high</span>`, 'the last 70 A bits (newest 16 shown, newest right; hover: all)') + arrow(FN) +
          box('sample', `${barSvg(smp / 255, lb / 63)}<br>${smp} of 255`, 'RDPIN reads it') + arrow('') + box('trigger', `level a ${la}, b ${lb}<br>armed ${lv(armed)}`, '×4 against the sample\'s top 6 bits') + arrow('') + resBox('IN rises as it disarms (the trigger)', String(v.r & 255));
        vLane(); aLane(); lane('ana', 'sample', '#e0a3ff', 30, j => H.r[j] === null ? null : H.r[j] & 255, 'the filtered sample RDPIN reads', 255); lane('dig', 'armed', '#ff9f5a', 10, fl(6), 'the trigger is armed (C)'); inLane('the trigger fires: IN rises');
        now = `sample ${smp}; ${armed ? 'armed, waiting for the crossing' : 'not armed: waiting for level a'}.`;
        next = armed ? `IN rises when the sample crosses level ${lb} (×4).` : `It arms when the sample reaches level ${la} (×4).`;
        break;
      }
      case 'usb': {
        if (v.odd) { idle = `P${v.pin} is the odd pin of a USB pair: it only passes its output and IN. The even pin <a href="#" data-goto="${v.pin - 1}">P${v.pin - 1}</a> holds all of the pair's logic.`; break; }
        const host = (x >>> 15) & 1, fspd = (x >>> 14) & 1, rmod = z >>> 28, rpre = (z >>> 16) & 3, rbuf = (z >>> 8) & 255, rsta = z & 255, tmod = y >>> 28, tout = (y >>> 16) & 3, tbuf = y & 255;
        const J = fspd ? 2 : 1, LS = s => s === 0 ? 'SE0' : s === 3 ? 'SE1' : s === J ? 'J' : 'K';
        const RM = r => r === 0 ? 'waiting for SOP' : r <= 3 ? 'EOP' : r >= 8 ? 'bit ' + (r - 8) + ' of a byte' : 'state ' + r;
        const TM = t => t <= 3 ? ['idle', 'SE0', 'K', 'J'][t] : t <= 7 ? 'EOP' : 'bit ' + (t - 8) + ' of a byte';
        cap = `A USB ${host ? 'host' : 'device'} at ${fspd ? 'full' : 'low'} speed on P${v.pin} (DM) and P${v.pin + 1} (DP): the receiver follows the line state, gathering bytes and status; IN rises at each status change. WYPIN feeds the transmitter a byte.`;
        flow = box('line', `DP P${v.pin + 1} ${lv(rpre >> 1)}<br>DM P${v.pin} ${lv(rpre & 1)}<br>${LS(rpre)}`, '{DP, DM} sampled') + arrow('receive') +
          box('receiver', `${RM(rmod)}<br>byte ${hex((z >>> 18) & 127, 2)}…`, `${(z >>> 25) & 7} bit times unchanged`) + arrow('') + box('RDPIN', `last byte ${hex(rbuf, 2)}<br>status ${bin(rsta, 8)}`, '7 toggle, 6 error, 5 EOP, 4 SOP, 3 idle, 2 SE0, 1 K, 0 J') +
          arrow('') + box('transmitter', `${TM(tmod)}<br>drives ${['nothing', 'SE0', 'K', 'J'][tout]}<br>buffer ${(sq >>> 1) & 1 ? hex(tbuf, 2) : 'empty'}`, 'WYPIN: the next byte');
        lane('dig', 'DP', '#5ee0e6', 12, fl(3), 'DP (the odd pin)'); lane('dig', 'DM', '#a99bff', 12, fl(2), 'DM (this pin)');
        lane('bus', 'rx', '#e0a3ff', 15, j => H.z[j] === null ? null : H.z[j] >>> 28, 'the receiver\'s state', 0, RM); lane('bus', 'tx', '#ffd1a1', 15, j => H.y[j] === null ? null : H.y[j] >>> 28, 'the transmitter\'s state', 0, TM); inLane('a status change: IN rises');
        now = `line ${LS(rpre)}; receiver ${RM(rmod)}; transmitter ${TM(tmod)}.`;
        next = (sq >>> 1) & 1 ? `Byte ${hex(tbuf, 2)} waits to go out.` : 'The transmit buffer is empty: WYPIN sends a byte.';
        break;
      }
      case 'ser': {
        const sync = m <= 29, tx = !(m & 1), len = (sq & 31) + 1, pos = (sq >>> 6) & 63, full = (sq >>> 12) & 1, frac = (sq >>> 13) & 1, bd = hi(x);
        // (X[31:26] = 0: the bit period is X[25:16] clocks + X[15:10] / 64, pin_ser keeping it as frac.int in xq[31:16])
        const per = frac ? (bd & 1023) + (bd >>> 10) / 64 : bd || 65536;
        const POS = p => sync ? (p >= 4 && p < 4 + len ? 'bit ' + (p - 4) : p === 0 ? 'idle' : 'pos ' + p) : tx ? (p === 0 ? 'idle' : p === 3 ? 'start' : p === len + 4 ? 'stop' : p >= 4 && p < len + 4 ? 'bit ' + (p - 4) : 'pos ' + p)
          : (p === 0 ? 'wait high' : p === 1 ? 'wait start' : p === 2 ? 'half bit' : p === 3 ? 'start' : p >= 4 && p < len + 4 ? 'bit ' + (p - 4) : p === len + 4 ? 'stop' : 'pos ' + p);
        const bits = (n, w) => (n >>> 0).toString(2).padStart(32, '0').slice(32 - w);
        const word = tx ? z & (len >= 32 ? 0xFFFFFFFF : (1 << len) - 1) : len >= 32 ? z : z >>> (32 - len);
        cap = `${sync ? 'Synchronous' : 'Asynchronous'} serial ${tx ? 'transmit' : 'receive'}, ${len}-bit words, ${sync ? 'a bit each B clock' : (Number.isInteger(per) ? per : per.toFixed(3)) + ' clocks a bit' + (f ? ' (' + Math.round(f / per).toLocaleString() + ' baud)' : '')}: ` +
          (tx ? `WYPIN's word goes out of OUT, bit 0 first${sync ? '' : ', framed by a start (low) and a stop (high) bit'}; IN rises when the buffer can take the next.` : `A's bits shift in at Z's top; when a word is done IN rises and RDPIN reads it (in Z's top ${len} bits).`);
        const zs = tx ? bits(z, Math.min(32, len)) : bits(z >>> (32 - len), Math.min(32, len));
        const shBox = box('shifter (Z)', `<span title="${hex(z, 8)}">${zs.length > 16 ? zs.slice(0, zs.length - 16) + '<br>' + zs.slice(-16) : zs}</span>`, tx ? 'bit 0 (right) goes out next' : 'newest bit at the left');
        const bClk = () => { const p = selPin(v.pin, (wq >>> 24) & 7); return `each B rise<br>${p === null ? 'OUT' : `<a href="#" data-goto="${p}">P${p}</a>`} ${lv(v.bin)}`; };
        flow = tx ? box('WYPIN (Y)', full ? `${hex(y, 8)}<br>waiting` : 'empty', 'the next word') + arrow('load') + shBox + arrow(sync ? bClk() : POS(pos)) + outBox() + arrow('') + resBox('IN: the buffer is free')
          : inputs(sync, 'the data line', 'the clock') + arrow(sync ? 'each B clock' : POS(pos)) + shBox + arrow('word done') + resBox('the received word', hex(v.r, 8) + ' → ' + hex(len >= 32 ? v.r : v.r >>> (32 - len), Math.ceil(len / 4)));
        if (tx) outLane(); else aLane('A: the data line'); if (sync) bLane('B: the clock');
        lane('bus', 'pos', '#4fb3ff', 15, j => H.s[j] === null ? null : (H.s[j] >>> 6) & 63, 'where the word is: ' + (sync ? 'the bit' : tx ? 'start, bits, stop' : 'waiting, start, bits, stop'), 0, POS);
        inLane(tx ? 'the buffer took the word: IN rises (WYPIN the next)' : 'a word received: IN rises');
        const bitsLeft = pos >= 4 ? Math.max(0, len + 4 - pos + (tx && !sync ? 1 : 0)) : 0;
        now = `${POS(pos)}${pos >= 4 ? ` of ${len}` : ''}; Z ${hex(z, 8)}${tx ? '' : `, its top ${len} bits ${hex(word >>> 0, Math.ceil(len / 4))}`}.`;
        next = tx ? (full ? `A word waits in Y: it loads when this one ends${bitsLeft && !sync ? ', in about ' + plural(Math.round(bitsLeft * per), 'clock') : ''}; IN is low until then.` : 'The buffer is empty (IN high): WYPIN gives the next word.')
          : pos >= 4 ? `${plural(bitsLeft, 'bit')} to go${sync ? '' : ', about ' + plural(Math.round(bitsLeft * per), 'clock')}; then IN rises.` : 'Waiting for a start bit.';
        break;
      }
    }
    if (!idle && v.reset && m) idle = `P${v.pin} is set to ${esc(v.modeName)}, but held in reset: DIR is low. DIR high (DIRH, or any cog's DIR bit) starts it. WXPIN / WYPIN given now are kept.`;
    return { title: FAM_TITLE[g] || esc(v.title), cap, flow, lanes: idle ? [] : L, now, next, idle };
  }
  // several windows, each on its own pin and span (the first is #ps-win, then #ps-win-2 ...). The worker replays every
  // watched pin (one replay each, clock by clock: the run slows a little with each open window)
  function create({ send }) {
    let saved = [];
    try { const s = JSON.parse(localStorage.getItem('spin2.pinstate') || 'null'); saved = s && Array.isArray(s.wins) ? s.wins : s ? [s] : []; } catch {}
    const wins = [], Z = { z: 80 };
    const save = () => { try { localStorage.setItem('spin2.pinstate', JSON.stringify({ wins: wins.map(w => ({ pin: w.pin(), span: w.span(), mode: w.mode() })) })); } catch {} };
    const shown = () => wins.filter(w => w.isOpen());
    const watching = () => shown().map(w => ({ pin: w.pin(), span: w.span() }));
    const watch = () => send({ type: 'pinState', watch: watching() });
    const ctx = { send, save, watch, Z };
    const fresh = () => { let w = wins.find(x => !x.isOpen()); if (!w) { const k = wins.length, s = saved[k] || {}; w = makeWin(k, ctx, s.pin >= 0 && s.pin <= 63 ? s.pin : k ? -1 : 0, SPANS.includes(s.span) ? s.span : 64, s.mode); wins.push(w); } return w; };
    // a pin's "Smart pin state…": the window already on that pin, else a new one
    function open(p) {
      if (p !== undefined && p >= 0 && p <= 63) { const w = shown().find(x => x.pin() === p); if (w) { w.front(); return; } }
      const w = fresh(); w.open(p !== undefined && p >= 0 && p <= 63 ? p : w.pin() >= 0 ? w.pin() : 0);
    }
    // the bar's button: another window each click. The first on the first smart pin (else its last pin); then the next
    // smart pin not shown yet, else the next pin not shown
    function openAnother(smart) {
      const on = new Set(shown().map(w => w.pin())), sm = [];
      if (smart) for (let i = 0; i < 64; i++) if (smart[i]) sm.push(i);
      if (on.size >= 64) return;
      if (!on.size) { const w = fresh(); w.open(sm.length ? sm[0] : w.pin() >= 0 ? w.pin() : 0); return; }
      const last = shown().reduce((a, w) => w.at > a.at ? w : a).pin();
      let p = sm.find(q => q > last && !on.has(q)); if (p === undefined) p = sm.find(q => !on.has(q));
      if (p === undefined) { p = last; do p = (p + 1) % 64; while (on.has(p)); }
      fresh().open(p);
    }
    const take = m => { for (const w of wins) w.take(m); };
    const afterLoad = () => { for (const w of wins) w.afterLoad(); };
    const first = () => shown().sort((a, b) => a.k - b.k)[0] || wins[0];
    return { open, openAnother, take, afterLoad, isOpen: () => shown().length > 0, watching, wins: () => wins, view: () => first() ? first().view() : null };
  }
  function makeWin(k, { send, save, watch, Z }, pin0, span0, mode0) {
    let el = null, pin = pin0, view = null, msg = null, span = span0, hoverX = -1, hoverY = -1, mode = mode0 === 'detail' ? 'detail' : 'scene', sx = -1, sy = -1, lanes = [], scnR = null;
    const self = { k, at: 0 };
    const isOpen = () => !!el && !el.hidden;
    const front = () => { self.at = window.spin2front(el); };
    function open(p) {
      if (p !== undefined && p >= 0 && p <= 63) pin = p;
      if (pin < 0) pin = 0;
      if (!el) build();
      el.hidden = false; front(); save();
      el.querySelector('.ps-pin').value = pin;
      view = null; draw(); watch();
    }
    function build() {
      el = document.createElement('div'); el.className = 'sc-win ps-win xs-look'; el.id = k ? 'ps-win-' + (k + 1) : 'ps-win';
      el.innerHTML = `<div class="vp2-analog-head"><span class="mon-title">Smart pin</span>` +
        `<span class="ps-pick">P<input class="ps-pin" type="text" inputmode="numeric" spellcheck="false" autocomplete="off" value="${pin}" title="Pin 0..63 (the mouse wheel and the up / down keys step it)"><button class="ps-prev" title="Previous pin">◀</button><button class="ps-next" title="Next pin">▶</button></span>` +      // (lane 4, STYLE-GUIDE 8: the field, then its two arrows - as "cog 0 ◀ ▶" in every other chip window; here alone the field stood between the arrows)
        `<span class="xs-tabs"><button class="xs-vs" data-v="scene" title="A picture of what this mode does: where its input comes from, what it does with it, where the result goes, and only the rows that matter">Scene</button><button class="xs-vd" data-v="detail" title="The named registers of the mode's Verilog, the 116-bit pool, both sides of pin.sv as rows">Details</button></span>` +
        `<span class="sc-state ps-state"></span><button class="x" title="Close">✕</button></div>` +
        `<div class="ps-mode"></div>` +
        `<div class="xs-bar"><span>the last <select class="ps-span" title="How many clocks the rows show, up to the replay's clock">${SPANS.map(n => `<option value="${n}">${n.toLocaleString()}</option>`).join('')}</select> clocks</span><span class="ps-hv"></span></div>` +
        `<div class="xs-scene"><div class="ps-wr"></div><div class="ps-part ps-smarth"></div><div class="xs-cap"></div><div class="xs-flow"></div><canvas class="ps-scv" height="10"></canvas><div class="xs-queue"></div>` +
        `<div class="ps-part ps-padh"></div><div class="xs-flow ps-padout"></div><div class="xs-flow ps-padin"></div></div>` +
        `<div class="xs-detail"><div class="ps-cfg dim"></div><div class="ps-wave"><canvas class="ps-cv" height="10"></canvas><div class="ps-lag dim"></div></div>` +
        `<div class="ps-sig"></div><table class="ps-tab"></table><div class="ps-pool"></div></div><div class="ps-foot dim"></div>`;
      el.style.top = (110 + 28 * (k % 12)) + 'px'; el.style.right = (80 + 28 * (k % 12)) + 'px';
      document.body.append(el);
      const q = s => el.querySelector(s);
      q('.x').onclick = () => { el.hidden = true; watch(); };
      const setPin = (v, typing) => { if (!(v >= 0 && v <= 63)) return; pin = v | 0; if (!typing) q('.ps-pin').value = pin; save(); view = null; draw(); watch(); };
      // (v260-pre33: left with a number that is no pin, the field says again which pin is shown; lane 4, K: $3F, 0x3F and %111111 are read too)
      vfix = STL.values(el, { redraw: () => draw() });      // (lane 4: a row's value flips hex / decimal on a click and has the value's menu)
      STL.numField(q('.ps-pin'), { lo: 0, hi: 63, what: 'A pin', set: setPin, cur: () => pin });
      q('.ps-prev').onclick = () => setPin((pin + 63) % 64);
      q('.ps-next').onclick = () => setPin((pin + 1) % 64);
      q('.ps-pin').addEventListener('wheel', e => { e.preventDefault(); if (e.deltaY) setPin((pin + (e.deltaY < 0 ? 1 : 63)) % 64); }, { passive: false });
      el.addEventListener('click', e => { const b = e.target.closest('[data-goto]'); if (b) { e.preventDefault(); setPin(+b.dataset.goto); } });
      // (over a field of the WRPIN strip: the parts of the pad it sets stay lit, the others dim)
      el.addEventListener('mouseover', e => { const f = e.target.closest && e.target.closest('.ps-f'); if (f && f.dataset.k && f.dataset.k !== 'Z') el.dataset.hl = f.dataset.k; else delete el.dataset.hl; });
      el.addEventListener('mouseleave', () => { delete el.dataset.hl; });
      q('.ps-span').value = span;
      q('.ps-span').onchange = e => { span = +e.target.value; save(); watch(); };
      const cv = q('.ps-cv');
      cv.addEventListener('mousemove', e => { const r = cv.getBoundingClientRect(); hoverX = e.clientX - r.left; hoverY = e.clientY - r.top; drawWave(); });
      cv.addEventListener('mouseleave', () => { hoverX = -1; drawWave(); });
      // (the scroll wheel over the rows steps the span: forward = zoom in, fewer clocks - v212)
      const wheel = e => { if (!e.deltaY) return; e.preventDefault(); const s = q('.ps-span'), i = Math.max(0, Math.min(SPANS.length - 1, SPANS.indexOf(span) + (e.deltaY < 0 ? -1 : 1))); if (SPANS[i] !== span) { s.value = SPANS[i]; s.dispatchEvent(new Event('change')); } };
      cv.addEventListener('wheel', wheel, { passive: false });
      const scv = q('.ps-scv');
      scv.addEventListener('wheel', wheel, { passive: false });
      scv.addEventListener('mousemove', e => { const r = scv.getBoundingClientRect(); sx = e.clientX - r.left; sy = e.clientY - r.top; drawScene(); });
      scv.addEventListener('mouseleave', () => { sx = -1; drawScene(); });
      for (const b of el.querySelectorAll('.xs-tabs button')) b.onclick = () => { mode = b.dataset.v; save(); showMode(); draw(); };
      showMode();
      // drag by the title bar
      const head = q('.vp2-analog-head'); let dx = 0, dy = 0, mv = false;
      el.addEventListener('mousedown', () => front());
      head.addEventListener('mousedown', e => { if (e.button || e.target.closest('button, input, select, textarea, label, a')) return; const r = el.getBoundingClientRect(); mv = true; dx = e.clientX - r.left; dy = e.clientY - r.top; e.preventDefault(); });
      window.addEventListener('mousemove', e => { if (!mv) return; el.style.left = Math.max(60 - el.offsetWidth, Math.min(window.innerWidth - 60, e.clientX - dx)) + 'px'; el.style.top = Math.max(0, Math.min(window.innerHeight - 40, e.clientY - dy)) + 'px'; el.style.right = 'auto'; });
      window.addEventListener('mouseup', () => { mv = false; });
    }
    function showMode() {
      el.querySelector('.xs-scene').hidden = mode !== 'scene'; el.querySelector('.xs-detail').hidden = mode !== 'detail';
      for (const b of el.querySelectorAll('.xs-tabs button')) b.classList.toggle('on', b.dataset.v === mode);
    }
    // the Scene's rows (XfrWin.scene.drawLanes: the Streamer Scene's drawing)
    function drawScene() {
      if (!isOpen() || mode !== 'scene') return;
      const q = s => el.querySelector(s), cv = q('.ps-scv'), S = XS();
      if (!view || !scnR || !lanes.length || !S) { STL.hide(cv, true); STL.text(q('.ps-hv'), ''); return; }
      const o = S.drawLanes(cv, lanes, scnR, sx, sy);
      STL.text(q('.ps-hv'), o.hv);
      if (cv.title !== o.tip) cv.title = o.tip;
    }
    function take(m) { if (!m.view || m.view.pin !== pin || (m.span !== undefined && m.span !== span) || !isOpen()) return; msg = m; view = m.view; draw(); }
    function afterLoad() { view = null; if (isOpen()) { draw(); watch(); } }
    const fmtVal = (v, w) => {
      let s = hex(v, w);
      if (w > 1) s += ` = ${v >>> 0}`;
      if (w === 32 && (v >>> 31)) s += ` (${v | 0})`;
      if (w > 1 && w <= 16) s += `  ${bin(v, w)}`;
      return s;
    };
    let vfix = null;
    function draw() {
      if (!isOpen()) return;
      const q = s => el.querySelector(s), v = view;
      const stb = q('.ps-state');
      if (!v) { STL.text(stb, 'no run'); STL.cls(stb, 'sc-state ps-state'); STL.text(q('.ps-mode'), `P${pin}: run a program in the Virtual P2 to see this pin.`); for (const c of ['.ps-cfg', '.ps-tab', '.ps-pool', '.ps-sig', '.ps-foot', '.ps-lag', '.ps-hv', '.xs-cap', '.xs-flow', '.xs-queue', '.ps-wr', '.ps-smarth', '.ps-padh', '.ps-padout', '.ps-padin']) STL.put(q(c), ''); STL.hide(q('.ps-wave'), true); STL.hide(q('.ps-scv'), true); return; }
      STL.hide(q('.ps-wave'), false);
      // the Scene
      const sc = sceneOf(v);
      if (sc) {
        STL.put(q('.xs-cap'), `<b>${esc(sc.title)}</b>${sc.idle ? '' : ' · ' + sc.cap}`, true);
        STL.put(q('.xs-flow'), sc.idle ? `<div class="xs-idle">${sc.idle}</div>` : sc.flow, true);
        STL.put(q('.xs-queue'), sc.idle ? '' : `<div><span class="xs-qk">now</span> ${sc.now}</div><div><span class="xs-qk wait">next</span> ${sc.next}</div>`, true);
        lanes = sc.lanes; scnR = v.hist;
      } else { lanes = []; scnR = null; }
      // the Scene's two halves under the WRPIN value: the smart mode (above), the pad (below)
      { const pd = padScene(v), sm5 = ((v.wq >>> 0) >>> 1) & 31;
        STL.put(q('.ps-wr'), pd ? pd.strip : '', true);
        STL.put(q('.ps-smarth'), pd ? `the smart pin mode ${tg('S')} <b>%${b2(sm5, 5)}</b> ${esc(v.modeName)}` : '', true);
        STL.put(q('.ps-padh'), pd ? `the pad <b>${esc(pd.name)}</b> <span class="dim">what the rest of the WRPIN value makes of the pin: as an output, then as an input</span>` : '', true);
        STL.put(q('.ps-padout'), pd ? pd.out : '', true); STL.put(q('.ps-padin'), pd ? pd.inn : '', true); }
      drawScene();
      STL.text(stb, !msg.done ? 'replaying…' : msg.running ? 'live' : v.exact ? 'exact' : 'paused');
      STL.cls(stb, 'sc-state ps-state ' + (!msg.done ? 'armed' : msg.running ? 'live' : 'paused'));
      const wq = v.wq >>> 0, mm = (wq >>> 1) & 31;
      STL.put(q('.ps-mode'), `<b>P${v.pin}</b> <span class="ps-m">%${mm.toString(2).padStart(5, '0')}</span> ${esc(v.modeName)}` +
        (mm ? ` <span class="dim">— ${esc(v.title)}, ${esc(v.file)}</span>` : '') + (v.reset && mm ? ' <span class="ps-rst">in reset (DIR low)</span>' : ''), true);
      const P = (wq >>> 8) & 0x1FFF, tt = (wq >>> 6) & 3;
      STL.put(q('.ps-cfg'), `WRPIN ${hex(wq, 32)}: A = ${(wq >>> 31) ? 'NOT ' : ''}${SEL[(wq >>> 28) & 7]}, B = ${((wq >>> 27) & 1) ? 'NOT ' : ''}${SEL[(wq >>> 24) & 7]}, ${FFF[(wq >>> 21) & 7]}; ` +
        `P = ${bin(P, 13)}${(P >>> 10) === 5 ? ' (DAC mode)' : ''}, TT = %${tt.toString(2).padStart(2, '0')}` +
        (v.odd ? `<br>The odd pin of a USB pair: the even pin <a href="#" data-goto="${v.pin - 1}">P${v.pin - 1}</a> holds all of the pair's logic.` : ''), true);
      // the named fields
      const fields = v.fields, color = new Map();
      fields.forEach((f, i) => color.set(f.reg + f.hi + ':' + f.lo, HUES[i % HUES.length]));
      STL.put(q('.ps-tab'), fields.length ? `<tr><th>name</th><th>bits</th><th>value</th><th>what it is</th></tr>` + fields.map((f, i) => {
        const w = f.hi - f.lo + 1;
        return `<tr><td class="ps-n" style="--c:${HUES[i % HUES.length]}">${esc(f.name)}</td><td class="ps-b" title="${esc(regTip(f.reg))}">${f.reg}[${f.hi}${f.hi !== f.lo ? ':' + f.lo : ''}]</td><td class="ps-v">${esc(fmtVal(f.v, w))}</td><td class="ps-w">${esc(f.note)}</td></tr>`;
      }).join('') : `<tr><td class="dim">The smart pin is off (mode %00000): IN is the A input (filtered / combined as set), the pool is not used.</td></tr>`, true, vfix);
      // the pool, bit by bit: each bit coloured by the field it belongs to in this mode (grey: unused here)
      const owner = (reg, b) => { for (let i = 0; i < fields.length; i++) { const f = fields[i]; if (f.reg === reg && b <= f.hi && b >= f.lo) return i; } return -1; };
      let pool = '';
      for (const [reg, n] of REGS) {
        const val = v[reg] >>> 0;
        pool += `<div class="ps-row"><span class="ps-rn" title="${esc(regTip(reg))}">${reg}</span>`;
        for (let b = n - 1; b >= 0; b--) {
          const i = owner(reg, b), on = (val >>> b) & 1, f = i >= 0 ? fields[i] : null;
          const title = `${reg}[${b}]` + (f ? ` = ${f.name}[${b - f.lo}]` : reg === 'a' || reg === 'b' ? (b ? ': the input a clock ago' : ': the input now (registered)') : ': not used in this mode');
          pool += `<span class="ps-bit${on ? ' on' : ''}${f || reg === 'a' || reg === 'b' ? '' : ' un'}${b % 8 === 0 && b ? ' gap' : ''}" style="--c:${f ? HUES[i % HUES.length] : reg === 'a' || reg === 'b' ? '#c8cdd8' : '#59616e'}" title="${esc(title)}">${on}</span>`;
        }
        pool += '</div>';
      }
      STL.put(q('.ps-pool'), pool, true);
      // (clocks from the smart output to the pin as the trace shows it: register stages + the pad's propagation)
      const OUT_LAG = v.outLag !== undefined ? v.outLag : 6;
      const sig = (n, val, t) => `<span class="ps-s${val ? ' on' : ''}" title="${esc(t)}">${n} ${val ? 1 : 0}</span>`;
      // (the pad's side has no Verilog: its values are the simulator's, the rows' last column)
      const RR = v.rows && v.rows.pins && v.rows.pins[v.pin], last = k => { if (!RR || !RR[k]) return null; const a = RR[k][1]; for (let j = a.length - 1; j >= 0; j--) if (a[j] !== null) return a[j]; return null; };
      const grp = (t, s) => `<div class="ps-grp"><span class="ps-gl">${t}</span>${s}</div>`;
      STL.put(q('.ps-sig'),
        grp('cogs ⇄ pin.sv', sig('DIR', !v.reset, 'pin_dir (registered, dirq): the cogs\' DIR bits ORed; in a smart mode, DIR low holds the smart pin in reset') +
          sig('OUT', v.cout, 'pin_out (registered, outq): each cog\'s DIR & OUT, ORed. A smart output or OTHER replaces it at the pad; the A / B selectors can read it (this pin\'s OUT)') +
          sig('IN', v.in, 'pin_in: what a cog reads on IN. Smart pin off: the A input (filtered / combined as set). On: the mode\'s flag, raised by its signal, cleared by AKPIN / RDPIN (ack)') +
          sig('C', v.c, 'pin_czr C: RDPIN / RQPIN WC') + `<span class="ps-s" title="pin_czr R: what RDPIN / RQPIN read (updated when the mode says so)">R ${esc(fmtVal(v.r, 32))}</span>`) +
        grp('inside', sig('out_f', v.out, 'the smart output this clock, before the pad: it reaches the pin ' + OUT_LAG + ' clocks later (as the trace shows the pin)') +
          sig('A', v.ain, 'a_in: the A input selector\'s pin, this clock') + sig('B', v.bin, 'b_in: the B input selector\'s pin, this clock') +
          (v.ext && v.ext.dac !== undefined ? `<span class="ps-s" title="the DAC level the pad gets this clock (pin.sv dacm)">DAC ${v.ext.dac}</span>` : '') +
          (v.ext && v.ext.cntr !== undefined ? `<span class="ps-s" title="the clock counter, gathered from its three parts">cntr ${v.ext.cntr}</span>` : '')) +
        (RR ? grp('pin.sv ⇄ pad', sig('OE', last('oe'), 'the pad\'s output enable: DIR, or TT bit 0 in a smart mode') + sig('OUT', last('pout'), 'what pin.sv tells the pad to put out (out_loc): a smart output, OTHER, or the cogs\' OUT') +
          `<span class="ps-s" title="the pin's voltage">pin ${(last('v') || 0).toFixed(2)} V</span>` + sig('IN', last('pin_'), 'the pad\'s logic level into pin.sv')) : ''), true);
      drawWave();
      const fr = msg.view.now > 0 && v.t < msg.view.now ? ` (catching up: ${(100 * (v.t - v.from) / Math.max(1, msg.view.now - v.from)).toFixed(0)}%)` : '';
      STL.put(q('.ps-foot'), `clock ${v.t.toLocaleString()}${fr}. ` + (v.exact ? 'Replayed bit for bit from the start of the run (pin.sv and its mode modules).'
        : v.seeded ? `Replayed from clock ${v.from.toLocaleString()}, its registers set from the simulator's waveform there: exact for this output mode.`
        : `Replayed from clock ${v.from.toLocaleString()}, starting from the simulator's X / Y / Z: counters settle within a period. Load the program with this window open for an exact replay from the start.`), true);
    }
    // the rows: both sides of pin.sv over the last `span` clocks up to the replay's clock (a column a clock, or several)
    function drawWave() {
      if (!isOpen() || !view) return;
      const q = s => el.querySelector(s), cv = q('.ps-cv'), rows = view.rows, R = rows && rows.pins && rows.pins[view.pin];
      const LX = 74, GH = 15, GAP = 3, W = Math.max(200, cv.parentElement.clientWidth), dpr = window.devicePixelRatio || 1;
      let H = 4; for (const L of LANES) H += L[0] === 'g' ? GH : L[3] + GAP; H += 14;
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
      const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#0f1217'; ctx.fillRect(0, 0, W, H);
      ctx.font = '10px "Spin2Mono", monospace'; ctx.textBaseline = 'alphabetic';
      if (!R) { ctx.fillStyle = '#6b7280'; ctx.fillText('…', 8, 20); STL.text(q('.ps-lag'), ''); return; }
      const n = R.in[0].length, x1 = W - 6, cw = (x1 - LX) / n, xl = j => LX + j * cw;
      const c0 = rows.from, per = (rows.to - rows.from) / n;
      // (clock grid: every clock when they are wide enough, else every 2^k)
      let step = 1; while (step * cw / per < 6) step *= 2;
      ctx.strokeStyle = '#1a1f28'; ctx.lineWidth = 1; ctx.beginPath();
      const g0 = Math.ceil(c0 / step) * step;
      for (let c = g0; c <= rows.to; c += step) { const x = LX + (c - c0) / per * cw; ctx.moveTo(Math.round(x) + 0.5, 2); ctx.lineTo(Math.round(x) + 0.5, H - 14); }
      ctx.stroke();
      let y = 4; const lanesY = [];
      for (const L of LANES) {
        if (L[0] === 'g') { ctx.fillStyle = '#8b93a3'; ctx.textAlign = 'left'; ctx.fillText(L[1], 4, y + 11); ctx.strokeStyle = '#2f3746'; ctx.beginPath(); ctx.moveTo(4, y + 0.5); ctx.lineTo(x1, y + 0.5); ctx.stroke(); y += GH; continue; }
        const [k, name, col, hh, tip] = L, A = R[k]; lanesY.push([k, y, hh, tip]);
        ctx.fillStyle = '#9aa3b2'; ctx.textAlign = 'right'; ctx.fillText(name, LX - 8, y + (hh > 20 ? hh / 2 + 4 : 10));
        if (A) {
          if (k === 'v') {
            const yv = v => y + hh - 1 - Math.max(0, Math.min(1, v / 3.3)) * (hh - 2), vt = rows.vt ? rows.vt[0] || 1.545 : 1.545;
            ctx.strokeStyle = '#5ee0e633'; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(LX, yv(vt)); ctx.lineTo(x1, yv(vt)); ctx.stroke(); ctx.setLineDash([]);
            ctx.strokeStyle = col; ctx.lineWidth = 1.3; ctx.beginPath(); let on = false;
            // (a clock a column: the voltage each clock, held across it, so a ramp is the pin's own RC, not the drawing)
            const steps = per <= 1;
            for (let j = 0; j < n; j++) { const a = A[0][j], b = A[1][j]; if (a === null) { on = false; continue; } const x = xl(j) + cw / 2;
              if (steps) { if (!on) { ctx.moveTo(xl(j), yv(a)); on = true; } else ctx.lineTo(xl(j), yv(a)); ctx.lineTo(xl(j) + cw, yv(a)); continue; }
              if (!on) { ctx.moveTo(xl(j), yv(a)); on = true; } ctx.lineTo(x, yv(a)); if (b !== a) { ctx.lineTo(x, yv(b)); ctx.moveTo(x, yv(a)); } }
            ctx.stroke(); ctx.lineWidth = 1;
          } else {
            // (a column holding both levels: shaded between them; -1: not driving, the middle)
            const yv = v => v < 0 ? y + hh / 2 : v ? y + 1.5 : y + hh - 1.5;
            ctx.strokeStyle = col; ctx.fillStyle = col + '55'; ctx.lineWidth = 1.3; ctx.beginPath(); let prev = null;
            for (let j = 0; j < n; j++) {
              const a = A[0][j], b = A[1][j]; if (a === null) { prev = null; continue; }
              if (a !== b) { ctx.fillRect(xl(j), y + 1.5, Math.max(1, cw), hh - 3); }
              const lv = a === b ? a : b;
              if (prev === null) ctx.moveTo(xl(j), yv(lv)); else if (prev !== lv) { ctx.lineTo(xl(j), yv(prev)); ctx.lineTo(xl(j), yv(lv)); }
              prev = lv; ctx.lineTo(xl(j) + cw, yv(lv));
            }
            ctx.stroke(); ctx.lineWidth = 1;
          }
        }
        y += hh + GAP;
      }
      // (time axis: clocks before the replay's clock)
      ctx.fillStyle = '#6b7280'; ctx.textAlign = 'left'; ctx.fillText('−' + Math.round(rows.to - rows.from).toLocaleString(), LX, H - 3);
      ctx.textAlign = 'right'; ctx.fillText('clock ' + Math.round(rows.to).toLocaleString(), x1, H - 3);
      ctx.textAlign = 'center'; ctx.fillText(step === 1 ? 'a line a clock' : 'a line every ' + step + ' clocks', (LX + x1) / 2, H - 3);
      // (the cursor: every row's value(s) in its column)
      const hv = mode === 'detail' ? q('.ps-hv') : { textContent: '' };
      if (hoverX >= LX && hoverX < x1) {
        const j = Math.min(n - 1, Math.floor((hoverX - LX) / cw)), ca = Math.ceil(c0 + j * per), cb = Math.max(ca, Math.ceil(c0 + (j + 1) * per) - 1);
        ctx.strokeStyle = '#ffffff40'; ctx.beginPath(); ctx.moveTo(xl(j) + cw / 2, 2); ctx.lineTo(xl(j) + cw / 2, H - 14); ctx.stroke();
        const val = k => { const A = R[k]; if (!A || A[0][j] === null) return '–'; const a = A[0][j], b = A[1][j]; if (k === 'v') return a === b ? a.toFixed(2) + ' V' : a.toFixed(2) + '..' + b.toFixed(2) + ' V'; const f = x => x < 0 ? 'z' : x; return a === b ? f(a) : f(a) + '/' + f(b); };
        STL.text(hv, (ca === cb ? 'clock ' + ca : 'clocks ' + ca + '..' + cb) + ':  DIR ' + val('dir') + '  OUT ' + val('cout') + '  IN ' + val('in') + '   |   OE ' + val('oe') + '  OUT ' + val('pout') + '  pin ' + val('v') + '  IN ' + val('pin_'));
      } else STL.text(hv, 'hover for values');
      // (where the clocks between the layers go)
      const Lg = R.lag || {}, pl = (n, w) => n + ' clock' + (n === 1 ? '' : 's') + (w ? ' (' + w + ')' : '');
      const parts = [];
      if (Lg.own === 'smart') parts.push('out_f → pad OUT ' + pl(Lg.smartPad, 'pin.sv\'s registers') + '; the cogs\' OUT doesn\'t reach the pad');
      else parts.push((Lg.own === 'other' ? 'the pad gets OTHER, not OUT; ' : '') + 'cog OUT → pad OUT ' + pl(Lg.cogPad, 'pin.sv\'s registers'));
      parts.push('pad OUT → pin ' + pl(Lg.padPin,Lg.ideal ? 'ideal: no pad delay' : 'the pad\'s ~5.6 ns'));
      parts.push(Lg.padIn !== null && Lg.padIn !== undefined ? 'pad IN → IN ' + pl(Lg.padIn, 'input registers') : 'IN is the smart pin\'s flag, not the pad');
      if (Lg.oeFixed) parts.push('OE is TT bit 0 here (DIR is the smart pin\'s reset)');
      STL.text(q('.ps-lag'), (Lg.ideal ? 'Ideal' : 'Real') + ' timing. ' + parts.join(' · ') + '.');
      // (over the labels: what that row is)
      let tip = '';
      if (hoverX >= 0 && hoverX < LX) for (const [, ly, lh, t] of lanesY) if (hoverY >= ly && hoverY < ly + lh + GAP) tip = t;
      if (cv.title !== tip) cv.title = tip;
    }
    return Object.assign(self, { open, front, take, afterLoad, isOpen, pin: () => pin, span: () => span, mode: () => mode, view: () => view, el: () => el });
  }
  return { create };
})();
if (typeof window !== 'undefined') window.PinState = PinState;
