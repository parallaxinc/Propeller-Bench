// ─────────────────────────────────────────────────────────────────────────────
//  The P1's windows (v219; Chip, 25 Nov 2026: "Start the P1 windows" - step 5 of THE PLAN): the chip's own hardware
//  as pictures of what it is doing now, as the P2 has (src/syswin.js shows them: the same window, cog picker, live /
//  paused badge; this file is what is IN them). The Virtual P1's state at the clock shown, from src/p1sim-worker.js
//  sysView - a snapshot, sent again about seven times a second while the program runs and at every stop:
//    p1ctr   Counters: a cog's CTRA and CTRB - the mode in words, what is added to PHS and when, the PLL, the pins
//    p1vid   Video generator: a cog's VCFG and VSCL in words, PLLA and the pixel rate, the frame in hand, the pins
//    p1hub   Hub: the eight cogs (Spin or PASM, where, waiting for what), whose turn it is, the 8 locks, CLK, CNT
//    p1mem   Memory: 128 longs of a cog's RAM (its registers; $1F0..$1FF as the cog reads them) or of hub memory
//            (RAM $0000..$7FFF, ROM $8000..$FFFF), changed values highlighted, the PC and a Spin cog's pointers marked
//  Under Counters, Video generator and Hub a strip of the last clocks, a column a clock (STRIP below; the worker's
//  stripsFor replays the run over them) - as the P2's windows have. Memory has none, as the P2's has none.
// ─────────────────────────────────────────────────────────────────────────────
const P1Win = (() => {
  const { box, arrow } = XfrWin.scene;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const hex = (v, d = 8) => '$' + (v >>> 0).toString(16).toUpperCase().padStart(d, '0');
  const bin = (v, n) => '%' + (v >>> 0).toString(2).padStart(n, '0');
  const num = v => Math.round(v).toLocaleString('en-US');
  const chip = (text, on, title, cls = '') => `<span class="sy-chip${on ? ' on' : ''}${cls ? ' ' + cls : ''}" title="${esc(title || '')}">${text}</span>`;
  // a frequency in words: 3 significant figures or so, never a false precision
  const hz = f => !isFinite(f) || f <= 0 ? '0 Hz' : f >= 1e6 ? +(f / 1e6).toPrecision(6) + ' MHz' : f >= 1e3 ? +(f / 1e3).toPrecision(6) + ' kHz' : +f.toPrecision(6) + ' Hz';
  const secs = s => s >= 1 ? +s.toPrecision(4) + ' s' : s >= 1e-3 ? +(s * 1e3).toPrecision(4) + ' ms' : s >= 1e-6 ? +(s * 1e6).toPrecision(4) + ' us' : +(s * 1e9).toPrecision(4) + ' ns';
  const KINDS = {
    p1ctr: { title: 'Counters', cog: true, what: 'its two counters', p1: true },
    p1vid: { title: 'Video generator', cog: true, what: 'its video generator', p1: true },
    p1hub: { title: 'Hub', cog: false, what: 'the hub', p1: true },
    p1mem: { title: 'Memory', cog: true, what: 'its registers and hub memory', p1: true },
    p1exec: { title: 'Executor', cog: true, what: 'what it is doing: the instruction in hand and, for a Spin cog, the interpreter', p1: true },
    eeprom: { title: 'EEPROM', cog: false, what: 'the board\'s EEPROM', p1: true },      // (v269-pre3: the audit's 21 - a window as the P2's Flash is)
  };

  // ── counters (cog_ctr.v) ──
  // CTR: mode 30:26, PLL tap 25:23, BPIN 14:9, APIN 5:0. Every clock the counter looks at its trigger and, when it
  // is true, adds FRQ to PHS. A1 is APIN as it was a clock ago, A2 a clock before that; B1 is BPIN a clock ago.
  const MODE = ['off', 'PLL internal (for the video generator)', 'PLL single-ended', 'PLL differential', 'NCO single-ended', 'NCO differential', 'DUTY single-ended', 'DUTY differential',
    'POS detector', 'POS detector with feedback', 'POSEDGE detector', 'POSEDGE detector with feedback', 'NEG detector', 'NEG detector with feedback', 'NEGEDGE detector', 'NEGEDGE detector with feedback'];
  const LOGIC = ['never', '!A & !B', 'A & !B', '!B', '!A & B', '!A', 'A <> B', '!A | !B', 'A & B', 'A == B', 'A', 'A | !B', 'B', '!A | B', 'A | B', 'always'];
  const WHEN = m => m === 0 ? 'never' : m <= 7 ? 'every clock' : m <= 9 ? 'while A is high' : m <= 11 ? 'at each rising edge of A' : m <= 13 ? 'while A is low' : m <= 15 ? 'at each falling edge of A' : m === 16 ? 'never' : m === 31 ? 'every clock' : 'while ' + LOGIC[m - 16];
  const modeName = m => m < 16 ? MODE[m] : 'LOGIC ' + LOGIC[m - 16];
  // the trigger now, as cog_ctr.v works it out from the delayed pins
  const trigNow = t => { const m = t.ctr >>> 26 & 31, pick = m & 15, dly = t.dly, d0 = dly & 1; return m & 16 ? pick >> dly & 1 : pick === 0 ? 0 : pick <= 7 ? 1 : pick <= 9 ? d0 : pick <= 11 ? (dly === 1 ? 1 : 0) : pick <= 13 ? d0 ^ 1 : (dly === 2 ? 1 : 0); };
  // the PLL of a counter in a PLL mode: the NCO (PHS bit 31) x 16, then the tap. The chip's oscillator runs to about
  // 227 MHz (measured); the datasheet's range for it is 64 .. 128 MHz, the NCO's 4 .. 8 MHz.
  function pllOf(t, v) {
    const nco = t.frq * v.freq / 4294967296, tap = t.ctr >>> 23 & 7, want = nco * 16, vco = v.silicon ? Math.min(want, v.pllMax) : want;
    return { nco, tap, want, vco, out: vco / (1 << (7 - tap)), div: 1 << (7 - tap), capped: v.silicon && want > v.pllMax, low: want < 64e6 * 0.999, high: want > 128e6 * 1.001 };
  }
  function pinBox(name, pin, t, v, isOut) {
    const lv = v.ina >>> pin & 1, dir = v.dira >>> pin & 1, drv = t.drive >>> pin & 1;
    if (isOut) return `<b>P${pin}</b> ${dir ? `= ${(drv | (v.outa >>> pin & 1))}` : '<span class="p1w-warn" title="This cog\'s DIRA bit for the pin is 0: the counter\'s output does not reach the pin">not an output</span>'}`;
    return `<b>P${pin}</b> reads ${lv}`;
  }
  // the counter's output as a little picture (v219): H = the heights of a row of equal steps (0 / 1), `now` a mark
  // (0..1 along it) where the counter is
  function wave(H, now) {
    const W = 150, T = 4, B = 20, dx = W / H.length; let d = `M0 ${H[0] ? T : B}`;
    H.forEach((h, i) => { d += `H${+(i * dx).toFixed(2)}V${h ? T : B}`; }); d += `H${W}`;
    return `<svg class="p1w-wave" width="${W}" height="24" viewBox="0 0 ${W} 24"><path d="${d}" fill="none" stroke="#5fe36f" stroke-width="1.5"/>${now >= 0 ? `<line x1="${+(now * W).toFixed(1)}" x2="${+(now * W).toFixed(1)}" y1="1" y2="23" stroke="#f5d742" stroke-width="1"/>` : ''}</svg>`;
  }
  function ctrBoxes(L, t, v) {
    const m = t.ctr >>> 26 & 31, ap = t.ctr & 31, bp = t.ctr >>> 9 & 31, F = 'FRQ' + L, P = 'PHS' + L;
    if (!m) return `<div class="xs-flow"><div class="xs-idle dim">CTR${L} is off (mode %00000): PHS${L} holds ${hex(t.phs)} and is an ordinary register.</div></div>`;
    const phs = box(P, `<b>${hex(t.phs)}</b><br>bit 31 = ${t.phs >>> 31}`, `${t.phs >>> 0} · ${(t.phs / 4294967296 * 100).toFixed(2)}% of a turn`);
    let h = '';
    if (m <= 3) {                                   // PLL
      const p = pllOf(t, v);
      h += box(F, `<b>${hex(t.frq)}</b>`, 'added every clock') + arrow('+') + phs + arrow('bit 31') +
        box('NCO', `<b>${hz(p.nco)}</b>`, `${F} x clock / 2^32`) + arrow('x 16') +
        box('PLL', `<b>${hz(p.vco)}</b>${p.capped ? ' <span class="p1w-warn" title="16 x the NCO asks for ' + esc(hz(p.want)) + ': the chip\'s oscillator stops at about 227 MHz">ceiling</span>' : p.low || p.high ? ` <span class="p1w-warn" title="The datasheet's range for the PLL's oscillator is 64 .. 128 MHz (an NCO of 4 .. 8 MHz); outside it the real PLL may not lock">out of range</span>` : ''}${v.silicon && t.lock === 0 ? ` <span class="p1w-warn" title="The PLL is not in step yet: switched on, or FRQ changed, it slews, overshoots and rings for 15 .. 24 us (it is ${Math.abs(t.err).toFixed(3)} of an NCO cycle off now)">settling</span>` : ''}`, 'range 64 .. 128 MHz') + arrow('/ ' + p.div) +
        box('tap', `<b>${hz(p.out)}</b>`, `PLLDIV %${(p.tap).toString(2).padStart(3, '0')}`) + arrow('') +
        (m === 1 ? box('to', 'the video generator', 'no pin') : box(m === 3 ? 'pins' : 'pin', pinBox('A', ap, t, v, true) + (m === 3 ? '<br>' + pinBox('B', bp, t, v, true) + ' (inverted)' : ''), 'APIN' + (m === 3 ? ', BPIN' : ''))) +
        box('waveform', wave([0, 1, 0, 1, 0, 1], -1), `a square wave, period ${secs(1 / p.out)}${p.out > v.freq / 2 ? ' - faster than the clock: the strip below cannot show it' : ''}`);
    } else if (m <= 5) {                            // NCO
      const f = t.frq * v.freq / 4294967296;
      h += box(F, `<b>${hex(t.frq)}</b>`, 'added every clock') + arrow('+') + phs + arrow('bit 31') +
        box(m === 5 ? 'pins' : 'pin', pinBox('A', ap, t, v, true) + (m === 5 ? '<br>' + pinBox('B', bp, t, v, true) + ' (inverted)' : ''), `a square wave at ${hz(f)}`) +
        (f > 0 ? box('waveform', wave([0, 1, 0, 1], t.phs / 4294967296 / 2), `period ${secs(1 / f)}: low while PHS bit 31 is 0, then high · the mark: where it is now`) : '');
    } else if (m <= 7) {                            // DUTY
      const duty = t.frq / 4294967296;
      h += box(F, `<b>${hex(t.frq)}</b>`, 'added every clock') + arrow('+') + phs + arrow('carry') +
        box(m === 7 ? 'pins' : 'pin', pinBox('A', ap, t, v, true) + (m === 7 ? '<br>' + pinBox('B', bp, t, v, true) + ' (inverted)' : ''), `high ${(duty * 100).toFixed(3)}% of the clocks: ${(3.3 * duty).toFixed(3)} V through a filter`) +
        box('waveform', wave((() => { const H = []; let a = t.phs; for (let i = 0; i < 50; i++) { a += t.frq; H.push(a >= 4294967296 ? 1 : 0); a %= 4294967296; } return H; })(), -1), 'the next 50 clocks: high in the clocks PHS carries');
    } else {                                        // detectors and logic: PHS counts FRQ while / when the pins say
      const useB = m >= 16, fb = m < 16 && (m & 1), on = trigNow(t);
      h += box(useB ? 'inputs' : 'input', pinBox('A', ap, t, v, false) + (useB ? '<br>' + pinBox('B', bp, t, v, false) : ''), useB ? 'APIN, BPIN' : 'APIN') + arrow(WHEN(m)) +
        box(F, `<b>${hex(t.frq)}</b>`, on ? 'being added now' : 'not added now') + arrow(on ? '+' : '·') + phs +
        (fb ? arrow('!A') + box('pin', pinBox('B', bp, t, v, true), 'BPIN: the inverse of A, a clock later') : '');
    }
    return `<div class="xs-flow">${h}</div>`;
  }
  function ctrHtml(v) {
    const rows = [];
    for (const [L, t] of [['A', v.a], ['B', v.b]]) {
      const m = t.ctr >>> 26 & 31;
      rows.push(['CTR' + L, hex(t.ctr), `mode ${bin(m, 5)} ${modeName(m)}${m ? ` · APIN P${t.ctr & 31}${m === 3 || m === 5 || m === 7 || m >= 16 || (m >= 8 && (m & 1)) ? ', BPIN P' + (t.ctr >>> 9 & 31) : ''}` : ''}${m >= 1 && m <= 3 ? ' · PLL tap / ' + (1 << (7 - (t.ctr >>> 23 & 7))) : ''}`]);
      rows.push(['FRQ' + L, hex(t.frq), `${t.frq >>> 0}${m ? ' · added to PHS' + L + ' ' + WHEN(m) : ''}`]);
      rows.push(['PHS' + L, hex(t.phs), `${t.phs >>> 0}${m >= 8 ? ' · ' + (t.frq === 1 ? 'the count' : 'the count x FRQ' + L) : ''}`]);
    }
    const busy = [v.a, v.b].filter(t => t.ctr >>> 26 & 31).length;
    return { cap: v.on ? `<b>cog ${v.cog}: ${busy ? busy === 2 ? 'both counters in use' : 'one counter in use' : 'neither counter in use'}</b> · Every clock a counter adds FRQ to PHS when its mode's condition holds; PHS bit 31 (or the carry) can drive a pin or feed the PLL.` : `<b>cog ${v.cog} is not running</b> · its counters are off.`,
      flow: `<div class="p1w-ctr"><h5>CTRA · ${esc(modeName(v.a.ctr >>> 26 & 31))}</h5>${ctrBoxes('A', v.a, v)}<h5>CTRB · ${esc(modeName(v.b.ctr >>> 26 & 31))}</h5>${ctrBoxes('B', v.b, v)}</div>`,
      rows, foot: `System clock ${hz(v.freq)}. A pin shows the level it has now; a counter drives a pin only where this cog's DIRA bit is 1.` };
  }

  // ── video generator (cog_vid.v) ──
  // VCFG: VMode 30:29, CMode 28, Chroma1 27, Chroma0 26, AuralSub 25:23, VGroup 11:9, VPins 7:0.
  // VSCL: PixelClocks 19:12 (PLLA clocks a pixel; 0 = 256), FrameClocks 11:0 (PLLA clocks a frame; 0 = 4096).
  const VMODE = ['off', 'VGA', 'composite, baseband on the lower four pins', 'composite, baseband on the upper four pins'];
  // a colour byte as a swatch: VGA as the usual board wires it (RRGGBBHV: two bits each, then the syncs);
  // composite as its luminance (bits 2:0), the chroma bits said in the hint
  function swatch(c, vga) {
    let r, g, b, tip;
    if (vga) { r = (c >> 6 & 3) * 85; g = (c >> 4 & 3) * 85; b = (c >> 2 & 3) * 85; tip = `${hex(c, 2)}: R ${c >> 6 & 3}, G ${c >> 4 & 3}, B ${c >> 2 & 3}, H sync ${c >> 1 & 1}, V sync ${c & 1} (as the Demo Board wires VGA)`; }
    else { r = g = b = Math.round((c & 7) / 7 * 255); tip = `${hex(c, 2)}: luminance ${c & 7}${c & 8 ? ', chroma on at phase ' + (c >> 4 & 15) : ', no chroma'}`; }
    return `<span class="p1w-sw" style="background:rgb(${r},${g},${b})" title="${esc(tip)}"></span>`;
  }
  function vidHtml(v) {
    const vm = v.vcfg >>> 29 & 3, four = v.vcfg >>> 28 & 1, grp = v.vcfg >>> 9 & 3, mask = v.vcfg & 0xFF, aural = v.vcfg >>> 23 & 7;
    const pc = (v.vscl >>> 12 & 255) || 256, fc = (v.vscl & 0xFFF) || 4096;
    const am = v.a.ctr >>> 26 & 31, pll = am >= 1 && am <= 3 ? pllOf(v.a, v) : null;
    const rows = [
      ['VCFG', hex(v.vcfg), `VMode ${bin(vm, 2)} ${VMODE[vm]} · CMode ${four} ${four ? 'four colours (two bits a pixel)' : 'two colours (a bit a pixel)'} · Chroma1 ${v.vcfg >>> 27 & 1}, Chroma0 ${v.vcfg >>> 26 & 1} · AuralSub cog ${aural} · VGroup ${grp} · VPins ${bin(mask, 8)}`],
      ['VSCL', hex(v.vscl), `PixelClocks ${pc}, FrameClocks ${fc}: ${+(fc / pc).toFixed(2)} pixels a frame`],
      ['CTRA', hex(v.a.ctr), pll ? `${modeName(am)}: PLLA ${hz(pll.out)}` : 'not a PLL mode: the video generator has no clock'],
    ];
    if (!vm) return { cap: `<b>cog ${v.cog}: the video generator is off</b> · VCFG's VMode field (bits 30:29) is %00.`, flow: '<div class="xs-flow"><div class="xs-idle dim">Set VCFG (VMode, VGroup, VPins), VSCL and CTRA (a PLL mode: PLLA is its clock), then feed it with WAITVID colours, pixels.</div></div>', rows, foot: 'WAITVID hands it four colour bytes and 32 pixel bits a frame.' };
    const vga = vm === 1;
    // the frame in hand: the pixels still to come (the shift register's low end is next), each through the colours
    let px = ''; const left = Math.ceil((v.set || fc) / pc), n = Math.max(1, Math.min(four ? 16 : 32, left));      // (only what this frame still has to show: the register's top bits repeat after that)
    for (let i = 0; i < n; i++) { const sel = four ? (v.pixels >>> (2 * i)) & 3 : (v.pixels >>> i) & 1; px += swatch(v.colors >>> (sel * 8) & 255, vga); }
    const cols = [0, 1, 2, 3].slice(0, four ? 4 : 2).map(i => swatch(v.colors >>> (i * 8) & 255, vga) + ' ' + hex(v.colors >>> (i * 8) & 255, 2)).join('<br>');
    const pins = []; for (let b = 7; b >= 0; b--) { const p = grp * 8 + b, used = mask >> b & 1; pins.push(chip(used ? String(v.drive >>> p & 1) : '·', used && (v.drive >>> p & 1), `P${p}: ${used ? 'driven by the video generator' + ((v.dira >>> p & 1) ? '' : ' - but this cog\'s DIRA bit is 0, so it does not reach the pin') : 'not in VPins'}`, used && !(v.dira >>> p & 1) ? 'warn' : '')); }
    const noOut = [...Array(8).keys()].some(b => (mask >> b & 1) && !(v.dira >>> (grp * 8 + b) & 1));
    const flow = box('WAITVID', v.waitvid ? `<b>waiting</b><br>colours ${hex(v.d)}<br>pixels ${hex(v.s)}` : 'the cog is elsewhere', v.waitvid ? 'handed over when this frame ends' : 'the next frame repeats what it is given late') + arrow('each frame') +
      box('colours', cols, four ? 'four, a byte each' : 'two, a byte each') +
      box('pixels', `<div class="p1w-px">${px}</div>`, `${n} still to come, next at the left · ${hex(v.pixels)}`) + arrow(`every ${pc} PLLA`) +
      box('out', vga ? `<b>${hex(v.discrete, 2)}</b> ${swatch(v.discrete, true)}` : `<b>${hex(v.discrete, 2)}</b> ${swatch(v.discrete, false)}<br>baseband ${v.baseband & 7}${v.baseband & 8 ? ' + chroma' : ''}`, vga ? 'the colour byte, as it is' : `colour phase ${v.phase}`) + arrow('& VPins') +
      box(`P${grp * 8 + 7}..P${grp * 8}`, `<div class="sy-locks">${pins.join('')}</div>`, noOut ? '<span class="p1w-warn">some are not outputs (DIRA)</span>' : 'VGroup ' + grp);
    const rate = pll ? pll.out / pc : 0;
    rows.push(['frame', `${v.set || fc} of ${fc}`, `PLLA clocks left in this frame${pll ? ' · a frame lasts ' + secs(fc / pll.out) : ''}`]);
    rows.push(['pixel', `${v.cnt || pc} of ${pc}`, `PLLA clocks left in this pixel${pll ? ' · ' + hz(rate) + ' pixels a second' : ''}`]);
    if (vm >= 2) rows.push(['CTRB', hex(v.b.ctr), 'the broadcast carrier\'s PLL (the upper or lower four pins carry the picture on it)']);
    return { cap: `<b>cog ${v.cog}: ${esc(VMODE[vm])}</b> · ${pll ? `PLLA ${hz(pll.out)}, a pixel every ${pc} of its clocks (${hz(rate)}), a frame of ${+(fc / pc).toFixed(2)} pixels every ${secs(fc / pll.out)}` : '<span class="p1w-warn">CTRA is not in a PLL mode: nothing clocks the video generator</span>'}.`,
      flow, rows, foot: 'The colours are drawn as the Demo Board\'s VGA wiring shows them (two bits each of red, green, blue, then the syncs); a composite colour as its luminance.' };
  }

  // ── hub (hub.v) ──
  const CLKSEL = ['RCFAST (about 12 MHz)', 'RCSLOW (about 20 kHz)', 'XINPUT', 'the PLL x 1', 'the PLL x 2', 'the PLL x 4', 'the PLL x 8', 'the PLL x 16'];
  const WAIT = { hub: 'its hub turn', waitpeq: 'WAITPEQ', waitpne: 'WAITPNE', waitcnt: 'WAITCNT', waitvid: 'WAITVID', wait: 'waiting' };
  function hubHtml(v) {
    const rows = v.cogs.map(c => {
      const state = !c.on ? 'stopped' : c.loading ? 'loading' : c.spin ? 'Spin' : 'PASM';
      const where = c.where && c.where.line ? `${esc(c.where.file)} line ${c.where.line}` : c.run && !c.spin ? `from hub ${hex(c.from, 4)}` : '';
      const wait = c.wait === 'waitcnt' ? `WAITCNT: ${num((c.d - v.cnt) >>> 0)} clocks to go` : c.wait === 'waitpeq' ? `WAITPEQ: INA & ${hex(c.s)} = ${hex(c.d)}` : c.wait === 'waitpne' ? `WAITPNE: INA & ${hex(c.s)} <> ${hex(c.d)}` : c.wait ? WAIT[c.wait] : c.run ? 'running' : '';
      const uses = [c.ctra ? 'CTRA' : '', c.ctrb ? 'CTRB' : '', c.vid ? 'video' : ''].filter(Boolean).join(', ');
      return `<tr class="${c.on ? '' : 'dim'}"><td class="ps-n" style="--c:#8fc3ff">cog ${c.id}</td><td class="ps-v">${state}</td><td class="ps-v">${c.run ? hex(c.pc, 3) : ''}</td><td class="ps-w nw">${where}</td><td class="ps-w">${esc(wait)}</td><td class="ps-v">${c.run ? hex(c.par, 4) : ''}</td><td class="ps-w nw">${uses}</td>` +
        `<td>${v.turn === c.id ? `<span class="sy-slot" title="It is cog ${c.id}'s turn at hub memory now">◀</span>` : ''}</td></tr>`;
    }).join('');
    const locks = [...Array(8).keys()].map(i => { const al = v.lockE >> i & 1, set = v.lockState >> i & 1; return chip(set ? '1' : al ? '0' : '·', !!set, `lock ${i}: ${al ? 'checked out (LOCKNEW)' : 'not checked out'}, ${set ? 'set' : 'clear'}`, al ? 'alloc' : ''); }).join('');
    const sel = v.cfg & 7, osc = v.cfg >>> 3 & 3;
    const flow = box('clock', `<b>${hz(v.freq)}</b><br>CLK ${hex(v.cfg, 2)}`, `from ${CLKSEL[sel]}${sel >= 2 ? ` · crystal or XI ${hz(v.xin)}` : ''}`) +
      box('CNT', `<b>${hex(v.cnt)}</b>`, `<span class="xs-nw">clock ${num(v.t)}</span><br><span class="xs-nw">${v.seconds.toFixed(6)} s</span>`) +      // (lane 4, G: two lines that never wrap - see style.css, end)
      box('locks', `<div class="sy-locks">${locks}</div>`, '8 locks: 1 = set') +
      box('turn', `<b>cog ${v.turn < 0 ? '-' : v.turn}</b>`, 'moves on every 2 clocks');
    const run = v.cogs.filter(c => c.run).length;
    return { cap: `<b>${run} cog${run === 1 ? '' : 's'} running</b> · The hub gives each cog a turn at hub memory, the locks and the cog commands every 16 clocks; a hub instruction waits for its turn (8 to 23 clocks in all).`,
      flow: `<div class="xs-flow">${flow}</div><table class="ps-tab sy-tab"><tr><th>cog</th><th>runs</th><th>PC</th><th>where</th><th>doing</th><th>PAR</th><th>uses</th><th>turn</th></tr>${rows}</table>`,
      rows: [['CLK', bin(v.cfg, 8), `RESET ${v.cfg >>> 7 & 1} · PLLENA ${v.cfg >>> 6 & 1} · OSCENA ${v.cfg >>> 5 & 1} · OSCM ${bin(osc, 2)} · CLKSEL ${bin(sel, 3)} ${CLKSEL[sel]}`],
        ['pins', hex(v.pinIn), `INA now · driven ${hex(v.pinDir)} to ${hex((v.pinOut & v.pinDir) >>> 0)} (every cog's OUTA, counters and video, ORed)`]],
      foot: 'COGNEW takes the lowest cog that is stopped. A Spin cog runs the interpreter from the ROM ($F004); "where" is its Spin line, or a PASM cog\'s DAT line.' };
  }

  // ── hub memory as BYTES (v242-pre6; Chip, 8 Dec 2026: "BTW, hub RAM needs to be shown as bytes, not longs") ──
  // Sixteen rows of sixteen bytes from v.at (the window's own first address; the thread sends 128 longs from v.addr, a
  // little before it at the top end), a gap after the eighth, their characters at the right. Used by the P1's Memory
  // window (below) and the P2's (src/syswin.js). o: digits (of an address), store (what was shown last, by window),
  // mark(a, byte) -> { cls: [...], tip: [...] } for what a window marks. A cell's data-i is its byte's place from v.addr.
  // (v268-pre13) a symbol's colour as a style attribute for the value it marks: only a plain colour of the theme's is taken (#rgb.. or rgb(..)), else nothing
  const inkOk = c => typeof c === 'string' && /^(#[0-9a-fA-F]{3,8}|rgba?\([\d\s.,%]+\))$/.test(c);
  const inkCss = c => inkOk(c) ? ` style="color:${c}"` : '';
  // (v268; item 10) a named variable's byte: its letters in the symbol's colour, and - where it is not a changed byte, whose yellow ground stands - its
  // ground a tint of that colour and the line at its start that colour too. The tint and the line were by kind (VAR / local) beside letters by symbol.
  const inkByte = (c, o) => inkOk(c) ? ` style="color:${c}${o.ch ? '' : `;background:color-mix(in srgb, ${c} 14%, transparent)`}${o.start ? `;box-shadow:-1px 0 0 color-mix(in srgb, ${c} 95%, transparent)` : ''}"` : '';
  // (v269-pre1; Chip, 31 Dec 2026: "In the cog register map, can bytes and words be given individual shimmer effects, within the 32-bit hex values? In
  // the case of \"k\", the lower 2 digits of register $005 would shimmer, and for \"kk\", the next two digits up would shimmer.") A MARK IN A COG'S
  // REGISTERS MAY BE PART OF A LONG: a BYTE or WORD label's own bytes. A long is written most significant digit first, so byte 0 is its LAST two digits.
  // goRange(GO, a) -> null, or [lo, hi): the bytes of register a the mark covers ([0, 4]: the whole long - as every mark was).
  // goPart(text8, [lo, hi), ink) -> the long's eight digits with those bytes' digits in a span that carries the wave and the symbol's colour.
  const goRange = (GO, a) => { if (!GO) return null; if (GO.sub && GO.sub.nb > 0) { const A = GO.addr * 4 + (GO.sub.b0 | 0), B = A + GO.sub.nb, lo = Math.max(A, a * 4), hi = Math.min(B, a * 4 + 4); return hi > lo ? [lo - a * 4, hi - a * 4] : null; } return a >= GO.addr && a < GO.addr + (GO.n > 0 ? GO.n : 1) ? [0, 4] : null; };
  const goPart = (t, r, ink) => t.slice(0, 8 - 2 * r[1]) + `<span class="go"${inkCss(ink)}><i class="sy-wave"></i>${t.slice(8 - 2 * r[1], 8 - 2 * r[0])}</span>` + t.slice(8 - 2 * r[0]);
  // ── the board's EEPROM (v269-pre3; the interface audit's 21: "The P1's opens a pop-up with no title bar, no close button and an empty box where its
  // bytes would be. The P2's opens a full window. An EEPROM window on the Flash window's pattern.") - the part and its bus, what it is doing, its last
  // transfers, its memory in rows from an address (dragged for more, with the bar of the whole part), the files, the part's facts ──
  const eeHex = (v, n) => '$' + (v >>> 0).toString(16).toUpperCase().padStart(n, '0');
  function eeHtml(v) {
    if (v.none) return { cap: '<b>The EEPROM is not shown</b> · ' + esc(v.why || 'A Virtual P2 run is going: stop it to look at the P1 board\'s EEPROM.'), flow: '<div class="xs-idle">The P1 board\'s 24LC256: SCL on P28, SDA on P29, I2C address $50. Its contents are kept in this browser from one visit to the next.</div>', rows: [], foot: '' };
    const st = v.off ? 'no run: as it is kept' : v.busyMs > 0 ? `<b>BUSY</b> (write cycle, ${v.busyMs.toFixed(2)} ms left)` : v.mode === 5 ? `being read at ${eeHex(v.at, 4)}` : v.mode === 4 ? `being written at ${eeHex(v.at, 4)}` : v.mode >= 1 ? 'addressed' : 'ready';
    const cap = `<b>24LC256</b> · SCL P28 · SDA P29 · I2C address $50 · ${st}`;
    const ms = t => t >= 1000 ? (t / 1000).toFixed(3) + ' s' : t.toFixed(2) + ' ms';
    let h = '<div class="fq-head">transfers (newest first)</div>' + (v.log && v.log.length ? '<table class="ps-tab sy-tab ps-log"><tr><th>at</th><th>transfer</th><th>address</th><th>bytes</th></tr>' +
      v.log.map(e => `<tr><td>${ms(e.ms)}</td><td>${e.kind === 'read' ? 'READ' : 'WRITE'}${e.k > 1 ? ` <b>\u00D7 ${e.k}</b>` : ''}</td><td>${eeHex(e.addr, 4)}</td><td>${e.n.toLocaleString('en-US')}</td></tr>`).join('') + '</table>'
      : `<div class="xs-idle">${v.off ? 'No run: Boot starts the P1 from this EEPROM, Load EEPROM writes the program into it first.' : 'No transfer yet.'}</div>`);
    h += `<div class="fq-head">memory from ${eeHex(v.addr, 4)} · ${v.used ? v.used.toLocaleString('en-US') + ' of 32,768 bytes are not $FF' : 'empty: every byte is $FF'} <button class="fl-erase" data-ee="erase" id="vp2-ee-erase" title="Every byte back to $FF: an EEPROM with no program in it">Erase</button><button class="fl-file" data-ee="load" id="vp2-ee-load" title="Put a file's bytes into the EEPROM from address 0 (a .binary or .eeprom file, or an image read from a real board); the rest is $FF. A running P1 has it at once">Load image\u2026</button><button class="fl-file" data-ee="save" id="vp2-ee-save" title="Save all 32,768 bytes to eeprom.bin">Save image\u2026</button></div><table class="sy-mem ps-mem">`;
    for (const r of v.rows) h += `<tr><td class="sy-ma">${eeHex(r.a, 4)}</td><td>${r.b.map(x => x.toString(16).toUpperCase().padStart(2, '0')).join(' ')}</td><td class="sy-mt">${r.b.map(x => x >= 32 && x < 127 ? esc(String.fromCharCode(x)) : '\u00B7').join('')}</td></tr>`;
    h += '</table>';
    const rows = [['part', '24LC256', '256 Kbit (32 KB) I2C EEPROM, 64-byte pages; the P1 boots from it'], ['wiring', 'P28 / P29', 'SCL / SDA, pulled up on the board; device address $50'],
      ['timing', v.off || !v.cycleMs ? 'write cycle' : v.cycleMs.toFixed(2) + ' ms', 'after a write\'s stop the part answers nothing until its write cycle is over']];
    return { cap, flow: h, rows, foot: 'Kept in this browser from one visit to the next: what Load EEPROM or a program writes is there for the next run and the next Boot. Drag the corner for more rows.' };
  }
  // (v269-pre2) how many rows a view is drawn with: v.show (the window's own count, set by it) or v.rows (what was read), sixteen where neither is
  // said (a view made by an older caller), and never more than the data holds. per: the values of a row; size: the bytes of one in v.longs' terms
  const rowsOf = (v, per, div) => Math.max(1, Math.min(v.show > 0 ? v.show : v.rows > 0 ? v.rows : 16, Math.floor(v.longs.length * (div || 1) / per)));
  function hubBytes(v, o) {
    // (v269-pre2: the audit's 13) AS MANY ROWS AS THE WINDOW HAS (rowsOf: what the view was read for, and no more than it holds) - sixteen until it is dragged
    const R = rowsOf(v, 16, 4), off = Math.max(0, Math.min(v.longs.length * 4 - R * 16, ((v.at === undefined ? v.addr : v.at) - v.addr) & ~15)), first = v.addr + off, key = v.cog + 'hub' + v.addr;
    let P = o.store[key]; if (!P || P.t !== v.t) o.store[key] = P = { t: v.t, base: P ? P.last : null, last: v.longs };
    const by = (L, j) => (L[j >> 2] >>> (8 * (j & 3))) & 255, fmt = a => hex(a, o.digits), h2 = b => b.toString(16).toUpperCase().padStart(2, '0');
    // (v260-pre7; rogloh, Parallax forum, 22 Dec 2026: "show the memory dump in a more readable form with the actual methods local or VAR variable
    // names listed next to the addresses") THE NAMES: window.spin2memNames (src/values.js) knows, for this window's cog while it is stopped in
    // Spin, which bytes are a parameter, a result, a local or a VAR variable. Those bytes are tinted and joined as wide as the variable is, their
    // tip says the name, what it is and its value at its size, and a last column lists the names that begin in each row.
    const N = typeof window !== 'undefined' && window.spin2memNames ? window.spin2memNames : null, named = N ? N.want(v) : false;
    let h = '<table class="sy-mem sy-bytes sy-d' + o.digits + (named ? ' sy-named' : '') + '"><tr><th class="sy-mah"></th>' + Array.from({ length: 16 }, (_, i) => `${i === 8 ? '<th class="gp"></th>' : ''}<th class="hb">+${i.toString(16).toUpperCase()}</th>`).join('') + '<th>text</th>' + (N ? '<th class="sy-mnh">names</th>' : '') + '</tr>', changed = 0;      // (v265-pre4: the names' column is ALWAYS there, at one width - it came and went with a stop and was as wide as its names, and the window with it. Chip, 29 Dec 2026: "This window redraws and reshapes wildly. It probably needs some right margin allowance for variable names")
    // (v268-pre8; Chip, 31 Dec 2026: "the hex value in the pane needs to be highlighted in some way, along with the variable name off to the right of the hex
    // memory line. I think some animated sinusoidal +/- 15% brightness change moving at 45 degrees through the hex value and the name of the variable off to
    // the right would be good. The effect only lasts until something else gets clicked.") THE VALUE A LINK JUMPED TO (window.spin2memGo, set by the
    // window's open - src/syswin.js - and taken away at the next press anywhere): its bytes are its link's count, or the variable's own extent by the
    // names (a whole array), or one byte. One <i class="sy-wave"> lies over the bytes of each row (a child of the first: its width is the cells', the
    // space between the eights included) and one over the name at the right.
    const G = typeof window !== 'undefined' && window.spin2memGo && window.spin2memGo.kind === o.kind && window.spin2memGo.cog === v.cog && (window.spin2memGo.space || 'hub') === 'hub' ? window.spin2memGo : null;      // (v268-pre11: a jump into a cog's registers is marked in the longs' view - memHtml, below)
    let gA = -1, gB = -1, gE = null;
    if (G) { const n0 = named ? N.at(G.addr) : null; gE = n0 ? n0.e : null; gA = G.addr; gB = gA + (G.n > 0 ? G.n : n0 ? (n0.i === 0 ? n0.e.size * Math.max(1, n0.e.count | 0) : n0.e.size - (n0.i % n0.e.size)) : 1); }
    // (v268-pre11; Chip, 31 Dec 2026: "This new memory shimmering works haltingly in the real P1 debugger.") THE WAVE'S MARKUP SAYS NOTHING OF TIME. It
    // carried a delay worked out anew at every drawing, to keep the phase when the table was made again - but the window MENDS its table in place, the
    // element stayed, and each new delay threw the running animation forward by the time since the last drawing: twice a second on a real P1, which is
    // read twice a second (a stopped Virtual chip is drawn once). Now the markup is the same from drawing to drawing, so the element and its animation
    // go on untouched; a wave that is made new is set on the page's own clock by the window (src/syswin.js draw: startTime 0).
    const wave = w => `<i class="sy-wave"${w ? ' style="width:' + w + 'px"' : ''}></i>`;
    // (v268-pre13; Chip: "could you make the color of the bytes that shimmer the same color as the symbol? That would make it way more clear.") THE MARKED
    // BYTES ARE WRITTEN IN THE SYMBOL'S OWN COLOUR (G.ink - the colour it has in the code), every one of them, and its name at the right too.
    const gInk = G ? inkCss(G.ink) : '';
    for (let r = 0; r < R; r++) {
      h += `<tr><td class="sy-ma">${fmt(first + r * 16)}</td>`; let txt = ''; const rowNames = [], r0 = v.addr + off + r * 16, gRow = G && gA < r0 + 16 && gB > r0;
      for (let k = 0; k < 16; k++) {
        const j = off + r * 16 + k, a = v.addr + j, val = by(v.longs, j), was = P.base ? by(P.base, j) : val, ch = was !== val; let m = o.mark ? o.mark(a, val) : null; if (ch) changed++;
        const nv = named ? N.at(a) : null; let ntip = '';
        if (nv) { const e = nv.e, el = Math.floor(nv.i / e.size), b0 = nv.i % e.size === 0, at0 = a - (nv.i % e.size) - v.addr; let x = 0, ok = at0 >= 0 && at0 + e.size <= v.longs.length * 4; if (ok) for (let q = e.size - 1; q >= 0; q--) x = x * 256 + by(v.longs, at0 + q);
          const nm = e.name + (e.count > 1 ? `[${el}]` : ''), sv = e.size === 4 ? x | 0 : x; ntip = `${nm}: ${{ 1: 'byte', 2: 'word', 4: 'long' }[e.size]} ${e.kind === 'VAR' ? 'VAR of ' + e.of : e.kind + ' of ' + e.of}${e.depth ? ' (a caller, ' + e.depth + ' up)' : ''}` + (ok ? ` = ${sv} ($${(x >>> 0).toString(16).toUpperCase().padStart(e.size * 2, '0')})` : '');
          if (nv.i === 0 || k === 0) rowNames.push(`<span class="k-${e.kind === 'VAR' ? 'v' : 'l'}${gRow && e === gE ? ' go' : ''}"${(gRow && e === gE && gInk) || inkCss(e.ink)} title="${esc(ntip)}">${nv.i === 0 ? '' : '\u2026'}${esc(e.name)}${e.count > 1 ? '[' + e.count + ']' : ''}${gRow && e === gE ? wave(0) : ''}</span>`);
          (m || (m = {})).cls = (m.cls || []).concat(['nm', e.kind === 'VAR' ? 'nm-v' : 'nm-l', b0 ? 'nm0' : '', nv.i % e.size === e.size - 1 ? 'nm1' : '', nv.i === 0 ? 'nmA' : '']); }
        // (v268-pre3; Chip, 30 Dec 2026: "Why, when a variable is selected that begins in a column after the divider space does the outline box contain
        // an extra chr space before the value?") THE SPACE BETWEEN THE TWO EIGHTS IS A CELL OF ITS OWN. It was the +8 byte's own left padding, so
        // every mark on that byte - a pointer's or the PC's outline, a changed byte's tint, a variable's tint and the line at its start, the
        // editing box's room - took the space in. Now the byte's cell is as tight as the fifteen others, and the space carries a variable's tint
        // only where the variable runs across it (the +8 byte is not its first), so a variable is still joined as wide as it is.
        if (k === 8) h += `<td class="gp${nv && nv.i > 0 ? ' nm' + (nv.e.kind === 'VAR' ? ' nm-v' : '') : ''}"${nv && nv.i > 0 && inkOk(nv.e.ink) ? ` style="background:color-mix(in srgb, ${nv.e.ink} 14%, transparent)"` : ''}></td>`;
        let wv = ''; if (gRow && a >= gA && a < gB && (k === 0 || a === gA)) { const c = Math.min(16 - k, gB - a); wv = wave(c * 21 + (k < 8 && k + c > 8 ? 11 : 0)); }      // (a byte's cell is 21 px, the space between the eights 11)
        const inG = gRow && a >= gA && a < gB, cls = [ch ? 'ch' : '', wv ? 'go' : '', inG && gInk ? 'goc' : ''].concat(m && m.cls || []).filter(Boolean).join(' ');
        const tip = [ntip, `${m && m.what || 'hub'} ${fmt(a)}`, `$${h2(val)} = ${val}${val >= 32 && val < 127 ? ' = "' + String.fromCharCode(val) + '"' : ''}`, `the long here: ${hex(v.longs[j >> 2])}` + (j & 3 ? ` (its byte ${j & 3})` : ''), ch ? `was $${h2(was)} at the last update` : ''].concat(m && m.tip || []).filter(Boolean).join('\n');
        // (v268-pre14; Chip, 31 Dec 2026: "The hex data should always reflect proper colors, along with the names off to the right, whether shimmering is
        // happening, or not. That will convey a lot of information to the user.") A NAMED VARIABLE'S BYTES ARE ALWAYS WRITTEN IN ITS SYMBOL'S COLOUR, as its
        // name at the right is - marked or not (nv.e.ink: src/values.js gives each name the colour it has in the code).
        h += `<td class="${cls}" data-i="${j}"${nv && inkOk(nv.e.ink) ? inkByte(nv.e.ink, { ch, start: nv.i % nv.e.size === 0 }) : inG ? gInk : ''} title="${esc(tip)}">${wv}${h2(val)}</td>`; txt += val >= 32 && val < 127 ? String.fromCharCode(val) : '·';
      }
      h += `<td class="sy-mt">${esc(txt)}</td>` + (N ? `<td class="sy-mn">${rowNames.join(' ')}</td>` : '') + '</tr>';
    }
    return { html: h + '</table>', changed, first, last: first + R * 16 - 1 };
  }
  // ── memory ──
  const SPR = ['PAR', 'CNT', 'INA', 'INB', 'OUTA', 'OUTB', 'DIRA', 'DIRB', 'CTRA', 'CTRB', 'FRQA', 'FRQB', 'PHSA', 'PHSB', 'VCFG', 'VSCL'];
  const SPIN_REG = { 0x1EB: 'PBASE', 0x1EC: 'VBASE', 0x1ED: 'DBASE', 0x1EE: 'PCURR', 0x1EF: 'DCURR' };
  const memPrev = {}, memPrevB = {};
  function memHtml(v) {
    const hub = v.space === 'hub', step = hub ? 4 : 1, key = v.cog + v.space + v.addr;
    let P = memPrev[key];
    if (!hub && (!P || P.t !== v.t)) memPrev[key] = P = { t: v.t, base: P ? P.last : null, baseUn: P ? P.lastUn : null, last: v.longs, lastUn: v.unread || null };      // (baseUn: the places that were not read then - a first reading is not a change)
    const base = P ? P.base : null, at = i => v.addr + i * step, fmt = a => hub ? hex(a, 4) : hex(a, 3);
    if (hub) { const B = hubBytes(v, { kind: 'p1mem', digits: 4, store: memPrevB, mark: a => {
        // (v268-pre4; Chip, 30 Dec 2026: "PBASE, DBASE, DCURR, VBASE always point to longs and PCURR always points to bytes. The boxes reflecting pointer
        // should enclose words, I think.") A POINTER'S BOX IS AS WIDE AS WHAT IT POINTS TO: PCURR's is on its one byte (a bytecode); the other four's is
        // ONE box round the long's four bytes - class ptr4 on the long's first byte, whose ::after is four cells wide (a long never crosses the space
        // between the eights, and the sixteen byte cells are of one width). Each of the four bytes says so in its hint.
        const P = v.ptrs || {}, ks = Object.keys(P), bt = ks.filter(k => k === 'PCURR' && P[k] === a).join(', '), lg = ks.filter(k => k !== 'PCURR' && (P[k] & ~3) === (a & ~3)).join(', '), rom = a >= 0x8000;
        return { what: rom ? 'ROM' : 'hub RAM', cls: [bt ? 'ptr' : '', lg && !(a & 3) ? 'ptr4' : '', rom ? 'rom' : ''], tip: [bt ? `cog ${v.cog}'s ${bt} points here` : '', lg ? `cog ${v.cog}'s ${lg} point${lg.includes(',') ? '' : 's'} to this long` : ''] }; } });
      return { cap: `${v.real ? 'The real P1 · ' : ''}<b>${B.first >= 0x8000 ? 'the ROM' : B.last >= 0x8000 ? 'hub RAM and the ROM' : 'hub RAM'}</b> · ${fmt(B.first)} .. ${fmt(B.last)}${B.changed ? ` · ${B.changed} changed since the last update` : ''}`, flow: B.html, rows: [],
        foot: (v.real ? 'Read from the chip twice a second, running or stopped. ' : '') + 'Hub memory, a byte at a time: RAM $0000..$7FFF, then the ROM (the font, the tables, the booter and the Spin interpreter). Changed bytes are highlighted; a Spin cog\'s pointers are boxed. Hover a byte for its address, its value and the long it is in; click it to change it: type hex over it - two digits and the box is on the next byte; Space moves on, Enter ends. The wheel moves a page; with Shift held, one row ($10 bytes). The bar at the right is the whole space: drag it. Drag the corner for more rows.' }; }
    const name = a => hub ? '' : a >= 0x1F0 ? SPR[a - 0x1F0] : v.spin && SPIN_REG[a] ? SPIN_REG[a] : (v.names && v.names[a]) || '';
    const ptrAt = a => !hub || !v.ptrs ? '' : Object.keys(v.ptrs).filter(k => (v.ptrs[k] & ~3) === a).join(', ');
    const GO = !hub && typeof window !== 'undefined' && window.spin2memGo && window.spin2memGo.kind === 'p1mem' && window.spin2memGo.cog === v.cog && window.spin2memGo.space === 'cog' ? window.spin2memGo : null;
    const goInk = GO ? inkCss(GO.ink) : '';
    const RG = !hub && typeof window !== 'undefined' && window.spin2memNames && window.spin2memNames.regs ? window.spin2memNames.regs(v) : null;      // (v268, item 7: a named register in its symbol's colour)
    let h = '<table class="sy-mem"><tr><th></th>' + [0, 1, 2, 3, 4, 5, 6, 7].map(i => `<th>+${hub ? (i * 4).toString(16).toUpperCase() : i}</th>`).join('') + (hub ? '<th>bytes</th>' : '') + '</tr>';
    const R = rowsOf(v, 8);
    for (let r = 0; r < R; r++) {
      h += `<tr><td class="sy-ma">${fmt(at(r * 8))}</td>`;
      let txt = '';
      for (let k = 0; k < 8; k++) {
        const i = r * 8 + k, a = at(i), val = v.longs[i], was = base ? base[i] : val, ch = was !== val && !(P && P.baseUn && P.baseUn[a]);
        const rn = RG && a < 0x1F0 ? RG.get(a) : null;      // (v269-pre1: asked here - a register's hover has ALL its names: k, kk, l where a BYTE, a BYTE and a WORD share one long)
        const isPc = !hub && v.on && v.pc === a, pt = ptrAt(a), n = rn && rn.name ? rn.name : name(a), rom = hub && a >= 0x8000;
        const un = !hub && v.unread ? v.unread[a] : '';      // (v267-pre13: a running watched cog on a real P1 - a register not read)
        const pl = !hub && v.planted ? v.planted[a] : null, own = !hub && v.own && a >= v.own[0] && a <= v.own[1];      // (v266-pre1: a real P1's breakpoint / watch place, and the debugger's own registers)
        const gr = goRange(GO, a), gone = !!gr && gr[0] === 0 && gr[1] === 4, part = !!gr && !gone;      // (v269-pre1: part - some of its bytes; v268-pre11; Chip: "Could you make it just shimmer the register, without the names hanging off to the right (since there could be 8 of them, which is too many)?" - the register a name in the panel jumped to: the wave over its long, and that is all)
        const cls = [ch && !un ? 'ch' : '', isPc ? 'pc' : '', pt ? 'ptr' : '', n && (a >= 0x1F0 || SPIN_REG[a]) ? 'nm' : '', rom ? 'rom' : '', pl ? 'planted' + (pl.watch ? ' watch' : '') : '', own ? 'dbgown' : '', un ? 'unread' : '', gone ? 'go' : part ? 'gop' : ''].filter(Boolean).join(' ');      // (v268-pre15: a watch's place has the watch mark's blue - class watch)
        const tip = [`${hub ? (rom ? 'ROM' : 'hub RAM') : 'cog register'} ${fmt(a)}${n ? ' (' + n + ')' : ''}`, un ? (un === 'spr' ? 'Not read while the cog runs: PAR, CNT, INA and INB give nothing when another instruction reads them for the debugger. Pause the cog to see them.' : un === 'phs' ? 'Not read while its counter runs: what would be read is the RAM under the register, not the count. Pause the cog to see it.' : 'Not read yet: the cog reads a register for the debugger each time it passes its watch' + (v.live ? ' on line ' + v.live.line : '') + '.') : `${hex(val)} = ${val >>> 0} = ${val | 0}`, !un && !hub && a >= 0x1F0 ? 'as the cog reads it (the register itself, not the RAM under it)' : '',
          ch ? `was ${hex(was)} at the last update` : '', isPc ? 'the PC is here' : '',
          pl ? `A ${pl.watch ? 'watch' : 'breakpoint'} is here. Shown is your program's instruction; the cog holds ${hex(pl.raw)}, the debugger's jump, until the ${pl.watch ? 'watch' : 'breakpoint'} is taken away.` : '', own ? 'The debugger\'s own: its monitor' + (v.own[0] < 0x1E1 ? ' and the watch\'s stub' : '') + ', in registers your program does not use.' : '', pt ? `cog ${v.cog}'s ${pt} point${pt.includes(',') ? '' : 's'} here` : ''].filter(Boolean).join('\n');
        h += `<td class="${cls}" data-i="${i}"${(gone && goInk) || (rn ? inkCss(rn.ink) : '')} title="${esc(tip)}">${gone ? '<i class="sy-wave"></i>' : ''}${part ? goPart(un ? '--------' : (val >>> 0).toString(16).toUpperCase().padStart(8, '0'), gr, GO.ink) : un ? '--------' : (val >>> 0).toString(16).toUpperCase().padStart(8, '0')}</td>`;
        if (hub) for (let b = 0; b < 4; b++) { const c = (val >>> (8 * b)) & 255; txt += c >= 32 && c < 127 ? String.fromCharCode(c) : '·'; }
      }
      h += (hub ? `<td class="sy-mt">${esc(txt)}</td>` : '') + '</tr>';
    }
    h += '</table>';
    const changed = base ? v.longs.filter((x, i) => x !== base[i] && !(v.unread && v.unread[at(i)]) && !(P && P.baseUn && P.baseUn[at(i)])).length : 0;
    const what = hub ? (v.addr >= 0x8000 ? 'the ROM' : at(R * 8 - 1) >= 0x8000 ? 'hub RAM and the ROM' : 'hub RAM') : `cog ${v.cog}'s RAM${v.live ? ' (running, watched on line ' + v.live.line + (v.live.passed ? '' : ': it has not passed its watch') + ')' : v.real ? ' (stopped in its PASM program)' : v.on ? v.spin ? ' (the Spin interpreter)' : '' : ' (the cog is stopped: what it last held)'}`;
    return { cap: `${v.real ? 'The real P1 · ' : ''}<b>${esc(what)}</b> · ${fmt(v.addr)} .. ${fmt(at(R * 8 - 1))}${changed ? ` · ${changed} changed since the last update` : ''}`, flow: h, rows: [],
      foot: hub ? 'Hub memory: RAM $0000..$7FFF, then the ROM (the font, the tables, the booter and the Spin interpreter). Changed values are highlighted; a Spin cog\'s PBASE, PCURR, VBASE, DBASE and DCURR are marked.'
        : 'A cog\'s 496 longs of RAM, then $1F0..$1FF as the cog reads them. Changed values are highlighted; the PC is marked. Hover a value for its address, decimal and what it was; click it to change it: type hex over it - eight digits and the box is on the next long; Space moves on, Enter ends. The wheel moves a page; with Shift held, one row (8 longs). The bar at the right is the whole space: drag it. Drag the corner for more rows.' + (v.real ? ' A breakpoint\'s or watch\'s place (underlined) shows your instruction, not the jump the debugger keeps there; the debugger\'s own registers at the top are dimmed.' : '') + (v.live ? ' This cog runs: each register is read by the cog itself as it passes its watch, so the values follow it; dashes are not read while it runs (PAR, CNT, INA, INB, a counting PHSA / PHSB) or not yet. Pause stops the cog at its watch.' : '') };
  }
  // ── the strips (v219): the last `span` clocks, a column a clock, now at the right - made by the worker (stripsFor:
  // the run replayed clock by clock over the span). S: { from, to, span, since (known from this clock), n, cog, freq,
  // and the kind's arrays, index = clock - since }
  const CC = ['#35d6e8', '#ff9a3c', '#ff7ac8', '#5fe36f', '#4d8dff', '#a66bff', '#ffe14d', '#ff5757'];      // a colour a cog (syswin.js QC)
  const when = (S, t) => `clock ${num(t)}${t === S.to ? ' (now)' : ', ' + num(S.to - t) + ' before now'}`;
  // runs of equal values over the known clocks: fn(first clock, clock after the last, value)
  function runsOf(S, val, fn) { let t0 = S.since, v0 = S.n ? val(0) : 0; for (let i = 1; i <= S.n; i++) { const v = i < S.n ? val(i) : NaN; if (v !== v0) { fn(t0, S.since + i, v0); t0 = S.since + i; v0 = v; } } }
  function stripBase(ctx, S, G) {
    const seg = (a, b, y, h) => { const xa = Math.max(G.LX, G.X(a)), xb = Math.min(G.x1, G.X(b)); if (xb > xa) ctx.fillRect(xa, y, Math.max(1, xb - xa), h); };
    ctx.font = '10px "Spin2Mono", monospace';
    for (const L of G.lanes) { ctx.globalAlpha = 1; ctx.fillStyle = '#9aa3b2'; ctx.textAlign = 'right'; ctx.fillText(L.label, G.LX - 6, L.y + Math.min(L.h, 10) / 2 + 4); ctx.fillStyle = '#141a24'; ctx.fillRect(G.LX, L.y, G.x1 - G.LX, L.h); }
    return seg;
  }
  // before the first clock known (the run began inside the span): darker
  function stripSince(ctx, S, G) { if (S.since > S.from) { ctx.globalAlpha = 0.75; ctx.fillStyle = '#0f1217'; ctx.fillRect(G.LX, 2, Math.min(G.x1, G.X(S.since)) - G.LX, G.H - 15); ctx.globalAlpha = 1; } }
  const level = (ctx, seg, L, t0, t1, v, colour) => { ctx.fillStyle = colour; if (v) { ctx.globalAlpha = 0.9; seg(t0, t1, L.y + 1, L.h - 2); } else { ctx.globalAlpha = 0.35; seg(t0, t1, L.y + L.h - 2, 1); } };
  // Counters: per counter in use its pins as they read, the clocks FRQ was added, and PHS as a height
  const usesB = m => m === 3 || m === 5 || m === 7 || m >= 16 || (m >= 8 && m <= 15 && (m & 1));
  function ctrLanes(S, keep) {
    const lanes = []; let y = 4;
    const add = (id, label, h, x) => { lanes.push({ id, label, y, h, ...x }); y += h + 3; };
    for (const [L, k] of [['A', 0], ['B', 3]]) {
      const ctr = S['ctr' + L], m = S.n ? ctr[S.n - 1] >>> 26 & 31 : 0; let used = false; for (let i = 0; i < S.n && !used; i++) used = (ctr[i] >>> 26 & 31) !== 0;
      if (used) keep[L] = 1; if (!keep[L]) continue;
      const c = S.n ? ctr[S.n - 1] : 0;
      add(L + 'a', 'P' + (c & 31), 9, { ctr: L, bit: k });
      if (usesB(m) || keep[L + 'b']) { keep[L + 'b'] = 1; add(L + 'b', 'P' + (c >>> 9 & 31), 9, { ctr: L, bit: k + 1 }); }
      add(L + '+', '+FRQ' + L, 7, { ctr: L, bit: k + 2 });
      add(L + 'p', 'PHS' + L, 24, { ctr: L, phs: true }); y += 4;
    }
    if (!lanes.length) add('none', '', 9, {});
    return { lanes, H: y + 12 };
  }
  function ctrPaint(ctx, S, G) {
    const seg = stripBase(ctx, S, G);
    for (const L of G.lanes) {
      if (!L.ctr) { ctx.fillStyle = '#6b7484'; ctx.textAlign = 'left'; ctx.fillText('neither counter was in use in these clocks', G.LX + 6, L.y + 8); continue; }
      const col = L.ctr === 'A' ? '#35d6e8' : '#ffe14d';
      if (L.phs) {
        const phs = S['phs' + L.ctr]; ctx.globalAlpha = 0.9;
        runsOf(S, i => phs[i], (t0, t1, v) => { const h = Math.max(1, Math.round(v / 4294967296 * (L.h - 2))); ctx.fillStyle = v >>> 31 ? col : '#4d8dff'; seg(t0, t1, L.y + L.h - 1 - h, h); });
        ctx.globalAlpha = 0.25; ctx.fillStyle = '#ffffff'; ctx.fillRect(G.LX, L.y + Math.round(L.h / 2), G.x1 - G.LX, 1);      // (bit 31 is 1 above this line)
      } else runsOf(S, i => S.bits[i] >> L.bit & 1, (t0, t1, v) => level(ctx, seg, L, t0, t1, v, L.id.endsWith('+') ? '#ffffff' : '#5fe36f'));
    }
    stripSince(ctx, S, G); ctx.globalAlpha = 1;
  }
  function ctrTip(S, t) {
    const out = [`cog ${S.cog} · ${when(S, t)}`]; if (t < S.since) return out[0] + ' · before the run began';
    const i = t - S.since;
    for (const [L, k] of [['A', 0], ['B', 3]]) {
      const c = S['ctr' + L][i], m = c >>> 26 & 31; if (!m) continue;
      const p = S['phs' + L][i], b = S.bits[i];
      out.push(`CTR${L} ${modeName(m)}: PHS${L} ${hex(p)} (bit 31 = ${p >>> 31}), FRQ${L} ${hex(S['frq' + L][i])} ${b >> (k + 2) & 1 ? 'added' : 'not added'} this clock · P${c & 31} = ${b >> k & 1}${usesB(m) ? `, P${c >>> 9 & 31} = ${b >> (k + 1) & 1}` : ''}`);
    }
    if (out.length === 1) out.push('both counters off');
    return out.join(' · ');
  }
  // Video generator: the cog in WAITVID, the frames, the colour byte and the group's eight pins
  const vidColour = (c, vm) => { if (vm === 1) return `rgb(${(c >> 6 & 3) * 85},${(c >> 4 & 3) * 85},${(c >> 2 & 3) * 85})`; const l = Math.max(0, Math.min(100, ((c & 7) - 2) / 5 * 80 + 8)); return c & 8 ? `hsl(${(240 + 22.5 * (c >> 4 & 15)) % 360},70%,${l}%)` : `hsl(0,0%,${l}%)`; };
  function vidLanes(S) {
    const base = S.n ? (S.vcfg[S.n - 1] >>> 9 & 3) * 8 : 0; let y = 4; const lanes = [];
    const add = (id, label, h, x) => { lanes.push({ id, label, y, h, ...x }); y += h + 3; };
    add('wait', 'WAITVID', 9, {}); add('frame', 'frame', 9, {}); add('colour', 'colour', 12, {}); add('pins', `P${base + 7}..`, 40, { base });
    return { lanes, H: y + 12 };
  }
  function vidPaint(ctx, S, G) {
    const seg = stripBase(ctx, S, G), [W, F, C, P] = G.lanes;
    runsOf(S, i => S.flags[i] & 1, (t0, t1, v) => { if (v) { ctx.globalAlpha = 0.85; ctx.fillStyle = '#ff9a3c'; seg(t0, t1, W.y + 1, W.h - 2); } });
    { let k = 0, t0 = S.since; ctx.globalAlpha = 0.8;      // the frames, by turns light and dark; a white tick where one begins
      for (let i = 0; i <= S.n; i++) if (i === S.n || (S.flags[i] & 2)) { if (i > 0) { ctx.fillStyle = k & 1 ? '#4d8dff' : '#2c5aa8'; seg(t0, S.since + i, F.y + 1, F.h - 2); } if (i < S.n) { ctx.fillStyle = '#ffffff'; seg(S.since + i, S.since + i + 1, F.y, F.h); k++; t0 = S.since + i + 1; } } }
    ctx.globalAlpha = 1;
    runsOf(S, i => S.col[i] | (S.vcfg[i] >>> 29 & 3) << 8, (t0, t1, v) => { if (!(v >> 8)) return; ctx.fillStyle = vidColour(v & 255, v >> 8); seg(t0, t1, C.y, C.h); });
    for (let b = 0; b < 8; b++) { const y = P.y + (7 - b) * 5; runsOf(S, i => S.pins[i] >> b & 1, (t0, t1, v) => { ctx.fillStyle = '#5fe36f'; if (v) { ctx.globalAlpha = 0.9; seg(t0, t1, y + 1, 3); } else { ctx.globalAlpha = 0.25; seg(t0, t1, y + 3, 1); } }); }
    ctx.globalAlpha = 1; ctx.fillStyle = '#6b7484'; ctx.font = '8px "Spin2Mono", monospace'; ctx.textAlign = 'right'; ctx.fillText('P' + P.base, G.LX - 4, P.y + P.h - 1); ctx.font = '10px "Spin2Mono", monospace';
    stripSince(ctx, S, G);
  }
  function vidTip(S, t) {
    const head = `cog ${S.cog} · ${when(S, t)}`; if (t < S.since) return head + ' · before the run began';
    const i = t - S.since, vm = S.vcfg[i] >>> 29 & 3, base = (S.vcfg[i] >>> 9 & 3) * 8;
    if (!vm) return head + ' · the video generator is off';
    return `${head} · ${S.flags[i] & 1 ? 'the cog waits in WAITVID' : 'the cog is elsewhere'}${S.flags[i] & 2 ? ' · a frame began: the colours and pixels on the buses were taken' : ''} · colour byte ${hex(S.col[i], 2)} · P${base + 7}..P${base} = ${bin(S.pins[i], 8)} · ${S.set[i]} of PLLA's clocks left in the frame`;
  }
  // Hub: whose turn, each cog's state, the locks
  const HUB_ST = ['not running', 'loading its registers from hub memory', 'running', 'waiting for its hub turn', 'in WAITCNT', 'in WAITPEQ / WAITPNE', 'in WAITVID'];
  function hubLanes(S, keep) {
    const lanes = []; let y = 4, le = 0;
    const add = (id, label, h, x) => { lanes.push({ id, label, y, h, ...x }); y += h + 3; };
    add('turn', 'turn', 9, {}); y += 3;
    for (let c = 0; c < 8; c++) { let on = false; for (let i = 0; i < S.n && !on; i++) on = S.st[i * 8 + c] !== 0; if (on) keep['c' + c] = 1; if (keep['c' + c]) add('c' + c, 'cog ' + c, 11, { cog: c }); }
    for (let i = 0; i < S.n; i++) le |= S.lockE[i];
    y += 3; for (let k = 0; k < 8; k++) { if (le >> k & 1) keep['l' + k] = 1; if (keep['l' + k]) add('l' + k, 'lock ' + k, 7, { lock: k }); }
    return { lanes, H: y + 12 };
  }
  function hubPaint(ctx, S, G) {
    const seg = stripBase(ctx, S, G);
    for (const L of G.lanes) {
      if (L.id === 'turn') { ctx.globalAlpha = 0.9; runsOf(S, i => S.turn[i], (t0, t1, v) => { ctx.fillStyle = CC[v]; seg(t0, t1, L.y + 1, L.h - 2); }); }
      else if (L.cog !== undefined) runsOf(S, i => S.st[i * 8 + L.cog], (t0, t1, v) => {
        if (!v) return;
        ctx.fillStyle = v === 1 ? '#6b7484' : v === 6 ? '#ff9a3c' : CC[L.cog]; ctx.globalAlpha = v === 2 || v === 3 ? 0.85 : v === 4 || v === 5 ? 0.25 : 0.6; seg(t0, t1, L.y + 1, L.h - 2);
        if (v === 3) { ctx.globalAlpha = 1; ctx.fillStyle = '#ffffff'; seg(t0, t1, L.y + 1, 3); }                    // waiting for its hub turn: a white top
        if (v === 5) { ctx.globalAlpha = 0.7; seg(t0, t1, L.y + L.h - 3, 1); }
      });
      else runsOf(S, i => (S.lockE[i] >> L.lock & 1) | (S.lockS[i] >> L.lock & 1) << 1, (t0, t1, v) => { if (!v) return; ctx.fillStyle = '#ffe14d'; if (v & 2) { ctx.globalAlpha = 0.9; seg(t0, t1, L.y + 1, L.h - 2); } else { ctx.globalAlpha = 0.4; seg(t0, t1, L.y + L.h - 2, 1); } });
    }
    stripSince(ctx, S, G); ctx.globalAlpha = 1;
  }
  function hubTip(S, t, L) {
    const head = when(S, t); if (t < S.since) return head + ' · before the run began';
    const i = t - S.since, out = [head, `cog ${S.turn[i]}'s hub turn`];
    if (L && L.cog !== undefined) out.push(`cog ${L.cog}: ${HUB_ST[S.st[i * 8 + L.cog]]}`);
    else if (L && L.lock !== undefined) out.push(`lock ${L.lock}: ${S.lockE[i] >> L.lock & 1 ? 'checked out' : 'not checked out'}, ${S.lockS[i] >> L.lock & 1 ? 'set' : 'clear'}`);
    else { const w = []; for (let c = 0; c < 8; c++) if (S.st[i * 8 + c]) w.push(`cog ${c} ${HUB_ST[S.st[i * 8 + c]]}`); out.push(w.join(', ') || 'no cog running'); }
    return out.join(' · ');
  }
  // ── the Executor (v242-pre20; the thread's execView): a cog's instruction in hand - and for a Spin cog the interpreter ──
  // A Spin bytecode by its name. $40..$7F and $80..$DF are whole families: a variable or a place in memory, and what
  // is done with it (push, pop, an assignment operator that follows, or its address).
  const SPIN_OP = ['frame: call, result kept', 'frame: call, result dropped', 'frame: call with abort trap, result kept', 'frame: call with abort trap, result dropped', 'jump', 'call a method of this object', 'call a method of another object', 'call a method of an object in an array',
    'loop start (jump if the count is zero)', 'REPEAT n: count down and jump', 'jump if zero', 'jump if not zero', 'CASE done', 'CASE: a value', 'CASE: a range', 'LOOKUP / LOOKDOWN done',
    'LOOKUP: a value', 'LOOKDOWN: a value', 'LOOKUP: a range', 'LOOKDOWN: a range', 'pop', 'mark', 'STRSIZE', 'STRCOMP', 'BYTEFILL', 'WORDFILL', 'LONGFILL', 'WAITPEQ', 'BYTEMOVE', 'WORDMOVE', 'LONGMOVE', 'WAITPNE',
    'CLKSET', 'COGSTOP', 'LOCKRET', 'WAITCNT', 'SPR[ ]: read', 'SPR[ ]: write', 'SPR[ ]: assign', 'WAITVID', 'COGINIT (value)', 'LOCKNEW (value)', 'LOCKSET (value)', 'LOCKCLR (value)', 'COGINIT', 'LOCKNEW', 'LOCKSET', 'LOCKCLR',
    'ABORT', 'ABORT with a value', 'RETURN', 'RETURN with a value', 'push -1', 'push 0', 'push 1', 'push a constant made of a mask', 'push a byte constant', 'push a word constant', 'push a 3-byte constant', 'push a long constant', '(not a bytecode)', 'a register\'s bit', 'a register\'s bits', 'a register'];
  const SPIN_MATH = ['-> rotate right', '<- rotate left', '>> shift right', '<< shift left', '#> limit minimum', '<# limit maximum', '- negate', '! bitwise NOT', '& bitwise AND', '|| absolute', '| bitwise OR', '^ bitwise XOR', '+ add', '- subtract', '~> arithmetic shift right', '>< reverse bits',
    'AND', '>| encode', 'OR', '|< decode', '* multiply', '** multiply, high long', '/ divide', '// remainder', '^^ square root', '< less', '> greater', '<> not equal', '== equal', '=< less or equal', '=> greater or equal', 'NOT'];
  const DO = ['push', 'pop (store)', 'assign with an operator', 'address of'];
  function spinOp(b) {
    if (b < 0x40) return SPIN_OP[b];
    if (b < 0x80) return `${b & 0x20 ? 'local' : 'VAR'} long ${b >> 2 & 7}${b & 0x20 && !(b >> 2 & 7) ? ' (RESULT)' : ''}: ${DO[b & 3]}`;
    if (b < 0xE0) return `${['byte', 'word', 'long'][b >> 5 & 3] || 'long'}${b & 0x10 ? ', indexed,' : ''} ${['at an address on the stack', 'in this object (DAT)', 'in VAR', 'in the locals'][b >> 2 & 3]}: ${DO[b & 3]}`;
    return SPIN_MATH[b - 0xE0];
  }
  const COND_IS = [null, 'C=0 and Z=0', 'C=0 and Z=1', 'C=0', 'C=1 and Z=0', 'Z=0', 'C≠Z', 'C=0 or Z=0', 'C=1 and Z=1', 'C=Z', 'Z=1', 'C=0 or Z=1', 'C=1', 'C=1 or Z=0', 'C=1 or Z=1', ''];      // (null: never; '': always)
  const CLOCKS = [[1, 'S', 'reads S: the source register'], [2, 'D', 'reads D: the destination register'], [4, 'next', 'the ALU has S and D; the next instruction is read'], [8, 'write', 'writes the result to D, sets C and Z, moves on']];
  const WAITS = { hub: 'its turn at the hub', waitcnt: 'WAITCNT', waitpeq: 'WAITPEQ', waitpne: 'WAITPNE', waitvid: 'WAITVID', wait: 'a wait' };
  const srcLine = (file, line) => { try { const t = window.spin2build && file && line ? window.spin2build.fileText(file) : null; return t ? (t.split(/\r?\n/)[line - 1] || '').trim() : ''; } catch (e) { return ''; } };
  function execHtml(v) {
    if (!v.on) return { cap: v.loading ? `<b>cog ${v.cog} is loading</b> · its 496 longs are being copied from hub memory` : `<b>cog ${v.cog} is stopped</b>`, flow: '<div class="xs-idle">This cog is not running: COGNEW or COGINIT starts one.</div>', rows: [], foot: '' };
    const dis = w => { try { return P1Disasm.disasm(w >>> 0, { names: v.spin ? null : v.names }); } catch (e) { return { text: '' }; } };
    const txt = w => { const r = dis(w); return esc(String(r && (r.text || r) || '').replace(/\s+/g, ' ').trim()); };
    const cols = w => { const r = dis(w); try { return esc(P1Disasm.columns(r)); } catch (e) { return txt(w); } };      // (the P2 view's columns: condition, mnemonic, operands, effects)
    // (v242-pre26; Chip: "Instead of using the IF_NC_OR_Z, or any other of those symbols, just spell out the formula
    // (i.e. "runs if C=0 or Z=1").") The condition's four bits say for which C and Z it runs: bit C*2+Z.
    const condIs = COND_IS[v.ix >>> 18 & 15], waiting = v.m === 16;
    const will = v.cancel ? 'cancelled by jump' : condIs === null ? 'never runs' : !v.cond ? `skipped: runs if ${condIs}` : condIs ? `runs if ${condIs}` : 'runs';
    const clocks = CLOCKS.map(([m, n, t]) => chip(n, v.m === m, t, 'ex-ck')).join('') + chip('wait', waiting, 'held here until what it waits for comes', 'ex-ck');
    const sIsImm = v.ix >>> 22 & 1, stale = v.m === 1 || v.m === 2, al = v.alu || null, hubWait = waiting && (v.ix >>> 26) <= 3;
    const waitTxt = !waiting ? '' : v.wait === 'waitcnt' ? `WAITCNT: ${num((v.d - v.cnt) >>> 0)} clocks to go (CNT ${hex(v.cnt)}, waiting for ${hex(v.d)})` : v.wait === 'waitpeq' ? `WAITPEQ: INA & ${hex(v.s)} = ${hex((v.ina & v.s) >>> 0)}, waiting for ${hex(v.d)}`
      : v.wait === 'waitpne' ? `WAITPNE: INA & ${hex(v.s)} = ${hex((v.ina & v.s) >>> 0)}, waiting for anything but ${hex(v.d)}` : v.wait === 'hub' ? `its turn at the hub: it is cog ${v.turn < 0 ? '-' : v.turn}'s now (round in 16 clocks)` : v.wait === 'waitvid' ? 'WAITVID: until the video generator takes its next frame' : 'waiting';
    // (v242-pre26; Chip: "make the PC box much narrower so the INSTRUCTION box can be wider, so it doesn't sometimes get
    // taller, causing the disassembly below to jump up and down.") The PC box is its three digits and no more (where
    // that is in the program is in the line at the top); the instruction is on ONE line in a wide box, the rest of a
    // long one behind an ellipsis (the whole of it is the lit row of the table below, and the box's hover); every box
    // has a set width and the row a set height (src/style.css .ex-flow).
    let flow = '<div class="xs-flow ex-flow">' + box('PC', `<b>${hex(v.pc, 3)}</b>`) +
      box('instruction', `<b>${hex(v.ix)}</b><br><span class="ex-dis" title="${txt(v.ix)}">${txt(v.ix)}</span>`, esc(will)) +
      box('clock', `<div class="ex-cks">${clocks}</div>`, waiting ? esc(WAITS[v.wait] || 'waiting') : 'four clocks an instruction') +
      box('S', `<b class="${stale ? 'dim' : ''}">${hex(v.s)}</b>`, stale ? 'not read yet (the last one\'s)' : sIsImm ? 'an immediate value' : 'the source\'s value') +
      box('D', `<b class="${stale ? 'dim' : ''}">${hex(v.d)}</b>`, stale ? 'not read yet (the last one\'s)' : 'the destination\'s value') +
      // (v242-pre25; Chip: "Let's add those things to the P1 executor") the ALU's result: what it makes of S and D, once both are read
      box('result', al && v.cond && !hubWait ? `<b>${hex(al.r)}</b>` : '<b class="dim">—</b>', !al ? 'once S and D are read' : !v.cond ? 'not run: nothing is written' : hubWait ? 'the hub\'s answer, at its turn'
        : (al.wr ? `written to ${hex(v.ix >>> 9 & 0x1FF, 3)}` : 'not written') + (al.c !== null ? ` · C ← ${al.c}` : '') + (al.z !== null ? ` · Z ← ${al.z}` : '')) +
      box('flags', `<div class="ex-cks">${chip('C', !!v.c, 'the carry flag: ' + v.c)}${chip('Z', !!v.z, 'the zero flag: ' + v.z)}</div>`, `C = ${v.c} · Z = ${v.z}`) + '</div>';
    // (v242; Chip, 9 Dec 2026: the amber box under the boxes said what the caption says and pushed everything down when it came - it is gone; the caption's own words about the wait are amber instead)
    const waitCap = () => `<span class="ex-wait">${esc(waitTxt)}</span>`;
    // the code around it
    let code = '<table class="ps-tab sy-tab ex-code"><tr><th></th><th>address</th><th>long</th><th>instruction</th><th></th></tr>';
    v.code.forEach((w, i) => { const a = v.codeAt + i, here = a === v.pc, nm = !v.spin && v.names && v.names[a] ? v.names[a] : '';
      // (a long the program declares as data - long, word, byte, res - is shown as its line says, not as an instruction)
      const st = !v.spin && v.codeLines && v.codeLines[i] ? srcLine(v.file, v.codeLines[i]).replace(/\s*'.*$/, '') : '', dm = /^(?:[\w:.]+\s+)?((?:long|word|byte|res)\b.*)$/i.exec(st), data = dm && !here;
      code += `<tr class="${here ? 'ex-here' : ''}"><td class="ex-mark">${here ? '▶' : ''}</td><td class="ps-v nv">${hex(a, 3)}</td><td class="ps-v nv">${hex(w)}</td><td class="ps-v ex-dis ex-col${data ? ' ex-data' : ''}"${data ? ' title="data, as the program declares it"' : ''}>${data ? esc(' '.repeat(13) + dm[1].trim().replace(/^(\w+)\s+/, (m, k) => k.toLowerCase().padEnd(8))) : cols(w)}</td><td class="ps-w" title="${esc(nm)}">${esc(nm)}</td></tr>`; });
    code += '</table>';
    const rows = [['PAR', hex(v.par, 4), v.spin ? 'the Spin cog\'s start block in hub memory' : 'what COGNEW / COGINIT passed'], ['started', hex(v.from, 4), v.spin ? 'the Spin interpreter, copied from the ROM' : 'the hub address its code was loaded from' + (v.file ? ` (${esc(v.file)})` : '')]];
    if (!v.spin) return { cap: `<b>cog ${v.cog} runs PASM</b> · at ${hex(v.pc, 3)}${v.file && v.line ? ` · ${esc(v.file)} line ${v.line}` : ''} · ${waiting ? waitCap() : esc(will)}`, flow: flow + code, rows,
      foot: 'An instruction takes four clocks: read S, read D, read the next instruction while the ALU works, write the result (with C and Z). A wait - WAITCNT, WAITPEQ, WAITPNE, WAITVID, or a hub instruction\'s turn - holds it before the write. A jump taken cancels the instruction already read after it.' };
    // ── a Spin cog: the interpreter ──
    const sp = v.spin, f0 = sp.frames[0], text = srcLine(f0.file, f0.line);
    const mname = f => { const t = srcLine(f.mfile, f.mline), x = /^(?:pub|pri)\s+(\w+)/i.exec(t); return x ? x[1] : f.mline ? 'line ' + f.mline : '?'; };
    // (lane 4, STYLE-GUIDE 4 "A box never changes height" - Chip, 8 Dec, of this window: a box must not get taller and make what is below "jump up and down")
    // WHILE A SPIN COG RAN THE WINDOW'S HEIGHT WENT BETWEEN FOUR VALUES, 33 px apart, at every report: this row was 70 px or 82 as the bytecode's words took
    // two lines or three, and the line of what is pushed on the stack came and went. The row is one height now (the words are cut at three lines, whole in
    // their hover - class ex-spin), and the stack's line is always there: "nothing" when nothing is pushed.
    const opText = spinOp(sp.op) + (sp.atLoop ? ' · about to be fetched' : ' · being run');
    let h = `<div class="fq-head">the Spin interpreter</div><div class="xs-flow ex-spin">` +
      box('bytecode', `<b>${hex(sp.op, 2)}</b> at ${hex(sp.at, 4)}`, `<span class="ex-op" title="${esc(opText)}">${esc(opText)}</span>`) +
      box('PBASE', `<b class="sy-ptr-go" role="button" tabindex="0" data-memgo="${sp.pbase}" data-memn="4" data-cog="${v.cog}" title="${esc(spinPtrText('p1', 'PBASE')[1])} Click: the Memory window, there.">${hex(sp.pbase, 4)}</b>`, spinPtrText('p1', 'PBASE')[0]) + box('PCURR', `<b class="sy-ptr-go" role="button" tabindex="0" data-memgo="${sp.pcurr}" data-memn="1" data-cog="${v.cog}" title="${esc(spinPtrText('p1', 'PCURR')[1])} Click: the Memory window, there.">${hex(sp.pcurr, 4)}</b>`, spinPtrText('p1', 'PCURR')[0]) +
      box('VBASE', `<b class="sy-ptr-go" role="button" tabindex="0" data-memgo="${sp.vbase}" data-memn="4" data-cog="${v.cog}" title="${esc(spinPtrText('p1', 'VBASE')[1])} Click: the Memory window, there.">${hex(sp.vbase, 4)}</b>`, spinPtrText('p1', 'VBASE')[0]) + box('DBASE', `<b class="sy-ptr-go" role="button" tabindex="0" data-memgo="${sp.dbase}" data-memn="4" data-cog="${v.cog}" title="${esc(spinPtrText('p1', 'DBASE')[1])} Click: the Memory window, there.">${hex(sp.dbase, 4)}</b>`, spinPtrText('p1', 'DBASE')[0]) + box('DCURR', `<b class="sy-ptr-go" role="button" tabindex="0" data-memgo="${sp.dcurr}" data-memn="4" data-cog="${v.cog}" title="${esc(spinPtrText('p1', 'DCURR')[1])} Click: the Memory window, there.">${hex(sp.dcurr, 4)}</b>`, `${spinPtrText('p1', 'DCURR')[0]} · ${num(sp.free)} bytes to $8000`) + '</div>';
    h += `<div class="ex-src">${f0.file && f0.line ? `${esc(f0.file)} line ${f0.line}` : 'not in a statement of the program'}${text ? ` · <span class="ex-text">${esc(text)}</span>` : ''}</div>`;
    h += `<div class="ex-bytes dim" title="hub memory from the bytecode in hand">bytecodes: ${sp.bytes.map((b, i) => `<span class="${i ? '' : 'ex-b0'}">${b.toString(16).toUpperCase().padStart(2, '0')}</span>`).join(' ')}</div>`;
    h += '<div class="fq-head">the calls, innermost first</div><table class="ps-tab sy-tab ex-frames"><tr><th></th><th>method</th><th>where</th><th>DBASE</th><th>its RESULT, parameters and locals</th></tr>';
    sp.frames.forEach((f, i) => { h += `<tr><td class="ps-v nv">${i}</td><td class="ps-n" style="--c:#8fc3ff">${esc(mname(f))}${f.flags & 2 ? ' <span class="dim" title="called with \\ : an ABORT below comes back here">\\ trap</span>' : ''}</td><td class="ps-w nw">${f.file ? esc(f.file) : ''}${f.line ? ' line ' + f.line : ''}</td><td class="ps-v">${hex(f.dbase, 4)}</td>` +
      `<td class="ps-w">${f.vals.map(([n, val]) => `<span class="ex-val" title="${hex(val)}">${esc(n || '?')} = ${val | 0}</span>`).join(' ')}${f.more ? ` <span class="dim">+${f.more} more</span>` : ''}</td></tr>`; });
    h += '</table>';
    h += `<div class="fq-head">pushed on the stack by this method</div><div class="ex-stack">` + (sp.pushed.length ? `${sp.pushed.map((val, i) => `<span class="ex-val" title="at ${hex(sp.pushedAt + i * 4, 4)}: ${val | 0}">${hex(val)}</span>`).join(' ')}${sp.pushedMore ? ` <span class="dim">+${sp.pushedMore} more</span>` : ''} <span class="dim">(top at the right)</span>` : '<span class="dim">nothing</span>') + '</div>';
    h += '<div class="fq-head">the interpreter\'s own PASM, in this cog</div>';
    return { cap: `<b>cog ${v.cog} runs Spin</b> · ${esc(mname(f0))}${f0.file && f0.line ? ` · ${esc(f0.file)} line ${f0.line}` : ''} · ${sp.frames.length} call${sp.frames.length === 1 ? '' : 's'} deep · ${waiting ? waitCap() : esc(spinOp(sp.op))}`,
      flow: h + flow + code, rows,
      foot: 'A Spin cog is the ROM\'s interpreter (PASM, at the bottom) running the program\'s bytecodes. PCURR walks the bytecodes; DBASE is the method\'s own longs (RESULT, parameters, locals) and DCURR the top of what it has pushed above them; a call leaves the caller\'s PBASE, VBASE, DBASE and return address under the new DBASE - that is how the calls are found.' };
  }

  // ── the Executor's strip (v242-pre25; Chip: "Let's add those things to the P1 executor" - a strip of the last
  // clocks). The thread's record (src/p1sim-worker.js stripsFor): for each clock what the cog did in it - m: 1 read S,
  // 2 read D, 4 read the next instruction, 16 waited, 8 wrote (32: loading its registers, 0: not started); pc, ix;
  // fl: 1 cancelled, 2 condition true, 4 writes D, 8 / 16 the C / Z set, 32 / 64 sets C / Z; res: the result (write clock).
  const EX_ROWS = [[1, 'S'], [2, 'D'], [4, 'next'], [8, 'write']], EX_M = { 1: 'reads S', 2: 'reads D', 4: 'reads the next instruction', 8: 'writes', 16: 'waits', 32: 'loading its registers from hub memory' };
  function exLanes() { return { lanes: [{ id: 'ins', label: 'instr', y: 6, h: 12 }, { id: 'ck', label: 'clock', y: 23, h: 17 }, { id: 'pc', label: 'PC', y: 45, h: 26 }], H: 45 + 26 + 15 }; }
  // the instruction a clock belongs to: where it began and ended in the record (-1: outside it)
  function exIns(S, i) { let a = i, b = i; while (a > 0 && S.m[a] !== 1 && S.m[a - 1] !== 8 && S.m[a - 1] !== 0 && S.m[a - 1] !== 32) a--; while (b < S.n - 1 && S.m[b] !== 8) b++; return { a: S.m[a] === 1 ? a : -1, b: S.m[b] === 8 ? b : -1 }; }
  function exPaint(ctx, S, G) {
    const seg = stripBase(ctx, S, G), [IN, CK, PC] = G.lanes, n = S.n;
    const par = new Uint8Array(n); { let p = 0; for (let i = 0; i < n; i++) { if (S.m[i] === 1) p ^= 1; par[i] = p; } }
    // the instructions: a block as long as its clocks, by turns light and dark blue; its waiting clocks orange; grey
    // where it did not run - hollow when its condition was false, filled when it was cancelled after a jump
    runsOf(S, i => { const m = S.m[i]; if (!m) return 0; if (m === 32) return 9; const f = S.fl[i]; return f & 1 ? 8 + par[i] * 16 : !(f & 2) ? 7 + par[i] * 16 : m === 16 ? 5 + par[i] * 16 : 1 + par[i]; }, (t0, t1, v0) => {
      if (!v0) return; ctx.globalAlpha = 1; const v = v0 & 15;      /* (the other bits only part one instruction from the next) */
      if (v === 5) { ctx.fillStyle = '#ff9a3c'; ctx.globalAlpha = 0.75; seg(t0, t1, IN.y + 3, IN.h - 6); return; }
      ctx.fillStyle = v === 9 ? '#3a4252' : v === 8 || v === 7 ? '#6b7484' : v === 2 ? '#4d8dff' : '#35d6e8'; seg(t0, t1, IN.y, IN.h);
      if (v === 7 && G.cw >= 2) { ctx.fillStyle = '#141a24'; seg(t0 + 0.25, t1 - 0.25, IN.y + 2, IN.h - 4); } });
    // its four clocks, a row each: S, D, next, write
    ctx.globalAlpha = 1;
    EX_ROWS.forEach(([m, nm], r) => { const y = CK.y + 1 + r * 4; runsOf(S, i => S.m[i] === m ? (S.fl[i] & 3) === 2 ? 1 : 2 : 0, (t0, t1, v) => { if (!v) return; ctx.fillStyle = v === 2 ? '#6b7484' : m === 8 ? '#ffe14d' : '#cfe3ff'; seg(t0, t1, y, 3); }); });
    // where it ran: low addresses at the bottom
    let lo = Infinity, hi = -Infinity; for (let i = 0; i < n; i++) if (S.m[i] && S.m[i] !== 32) { lo = Math.min(lo, S.pc[i]); hi = Math.max(hi, S.pc[i]); }
    ctx.fillStyle = '#ffe14d'; runsOf(S, i => S.m[i] && S.m[i] !== 32 ? S.pc[i] + 1 : 0, (t0, t1, v) => { if (v) seg(t0, t1, PC.y + PC.h - 3 - (hi > lo ? (v - 1 - lo) / (hi - lo) : 0.5) * (PC.h - 5), 2); });
    stripSince(ctx, S, G); ctx.globalAlpha = 1;
  }
  function exTip(S, t) {
    const head = `cog ${S.cog} · ` + when(S, t); if (t < S.since) return head + ' · before the run began';
    const i = t - S.since, m = S.m[i]; if (!m) return head + ' · the cog is not running';
    if (m === 32) return head + ' · ' + EX_M[32];
    let dis = ''; try { const r = P1Disasm.disasm(S.ix[i] >>> 0, {}); dis = String(r && (r.text || r) || '').replace(/\s+/g, ' ').trim(); } catch (e) {}
    const f = S.fl[i], out = [head, `${hex(S.pc[i], 3)}  ${dis}`, f & 1 ? 'cancelled: fetched after a jump was taken' : !(f & 2) ? 'did not run: its condition was false' : EX_M[m] + (m === 16 ? ' (' + ((S.ix[i] >>> 26) <= 3 ? 'for its turn at the hub' : 'in a WAITxxx') + ')' : '')];
    const x = exIns(S, i);
    if (x.a >= 0 && x.b >= 0) { out.push(`clock ${i - x.a + 1} of ${x.b - x.a + 1}`); const g = S.fl[x.b];
      if ((g & 3) === 2) out.push(`result ${hex(S.res[x.b])}${g & 4 ? ' written to ' + hex(S.ix[x.b] >>> 9 & 0x1FF, 3) : ', not written'}${g & 32 ? ', C ← ' + (g >> 3 & 1) : ''}${g & 64 ? ', Z ← ' + (g >> 4 & 1) : ''}`); }
    else out.push(x.a < 0 ? 'began before the strip' : 'the cog is still in it');
    return out.join(' · ');
  }
  const STRIP = {
    p1exec: { lanes: exLanes, paint: exPaint, tip: exTip,
      hint: 'A column a clock, now at the right. "instr": every instruction a block as long as its clocks, by turns light and dark blue; orange where it waits - for WAITCNT, WAITPEQ, WAITPNE, WAITVID, or its turn at the hub; grey where it did not run - hollow when its condition was false, filled when it was fetched after a jump and cancelled. "clock": which of its four clocks - S, D, next, write (yellow), top to bottom. "PC": where it ran, low addresses at the bottom. A Spin cog shows the interpreter\'s own instructions. Point at a clock for the instruction, and what it wrote.' },
    p1ctr: { lanes: ctrLanes, paint: ctrPaint, tip: ctrTip,
      hint: 'A column a clock, now at the right. For each counter in use: its pins as they read that clock (APIN, and BPIN where the mode uses it); "+FRQ": white in the clocks FRQ was added to PHS - every clock for a PLL, NCO or DUTY mode, only when the pins say so for a detector or LOGIC mode; "PHS": its value as a height, bright while bit 31 is 1 (above the line) - an NCO\'s pin is that bit. Point at a clock for the numbers.' },
    p1vid: { lanes: vidLanes, paint: vidPaint, tip: vidTip,
      hint: 'A column a clock, now at the right. "WAITVID": orange while the cog waits in WAITVID - it must get there before the frame in hand runs out, and how long it then waits is its margin. "frame": the frames, by turns light and dark, a white tick where one begins and takes the waiting colours and pixels. "colour": the colour byte going out. Under it the pin group\'s eight pins as driven, the highest at the top. PLLA may tick several times in a clock: a column shows what the clock ended on. Point at a clock for the numbers.' },
    p1hub: { lanes: hubLanes, paint: hubPaint, tip: hubTip,
      hint: 'A column a clock, now at the right. "turn": the cog whose turn it is to reach hub memory - two clocks each, round in 16. A cog\'s lane: solid while it runs, with a white top while a hub instruction (RDLONG, WRLONG, COGINIT, LOCKSET ...) waits for the cog\'s turn; faint in WAITCNT, WAITPEQ or WAITPNE; orange in WAITVID; grey while it loads its registers. A lock\'s lane: a line while checked out, filled while set. Point at a clock for the details.' } };
  // (v260-pre2) A COG'S COUNTER AND VIDEO REGISTERS IN WORDS, from their values alone - for the real P1's debug panel, where a stopped PASM cog's CTRA ..
  // VSCL stood as bare numbers. R: { CTRA, CTRB, FRQA, FRQB, PHSA, PHSB, VCFG, VSCL }, freq: the clock in Hz -> { name: words } (a name left out: nothing to say)
  function sprWords(R, freq) { const W = {};
    for (const L of ['A', 'B']) { const ctr = R['CTR' + L] >>> 0, frq = R['FRQ' + L] >>> 0, m = ctr >>> 26 & 31, two = m === 3 || m === 5 || m === 7 || m >= 16 || (m >= 8 && (m & 1));
      W['CTR' + L] = m ? `${modeName(m)} \u00b7 APIN P${ctr & 31}${two ? ', BPIN P' + (ctr >>> 9 & 31) : ''}${m <= 3 ? ' \u00b7 PLL tap / ' + (1 << (7 - (ctr >>> 23 & 7))) : ''}` : 'off';
      if (m) { W['FRQ' + L] = `added to PHS${L} ${WHEN(m)}` + (m <= 5 && freq ? ` \u00b7 ${hz(m <= 3 ? Math.min(frq * freq / 4294967296 * 16, 227e6) / (1 << (7 - (ctr >>> 23 & 7))) : frq * freq / 4294967296)}` : ''); if (m >= 8) W['PHS' + L] = frq === 1 ? 'the count' : 'the count x FRQ' + L; } }
    const vc = R.VCFG >>> 0, vs = R.VSCL >>> 0, vm = vc >>> 29 & 3;
    W.VCFG = vm ? `${VMODE[vm]} \u00b7 ${vc >>> 28 & 1 ? 'four' : 'two'} colours \u00b7 VGroup ${vc >>> 9 & 3} \u00b7 VPins ${bin(vc & 0xFF, 8)}` : 'video off';
    if (vm) W.VSCL = `PixelClocks ${(vs >>> 12 & 255) || 256}, FrameClocks ${(vs & 0xFFF) || 4096}`;
    return W; }
  return { KINDS, RENDER: { p1ctr: ctrHtml, p1vid: vidHtml, p1hub: hubHtml, p1mem: memHtml, p1exec: execHtml, eeprom: eeHtml }, spinOp, STRIP, hz, modeName, hubBytes, rowsOf, inkCss, goRange, goPart, sprWords };
})();
