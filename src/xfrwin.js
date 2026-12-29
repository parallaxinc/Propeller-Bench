// ─────────────────────────────────────────────────────────────────────────────
//  Streamer window: one cog's streamer, register by register, by the names cog_xfr.sv gives them. The worker
//  replays cog_xfr.sv clock by clock from the cog's streamer instructions (P2Sim.XfrRtl, p2.xfrView): exact from the
//  cog's first streamer instruction or an XINIT, else synced from the simulator's own command at its first clock.
//  Shown: the running command (its mode decoded to the Verilog's m_* name), the NCO and the command buffer, the rows
//  clock by clock (strobes, buff_xfull, go, act, the NCO's sawtooth and nco[31], cnt, gets / puts, imm2, outp, dac),
//  which pins and DAC channels it drives or reads, every register, and a plain account of the mode.
//  That is the Details tab; the window opens on its Scene: one picture per kind of mode (immediate, LUT, hub to pins,
//  pixels, pins to hub, DDS / Goertzel, idle): source -> what is done -> destination, only the rows that kind needs
//  (pins as logic, DAC channels as levels, a colour scan line for pixels), and now / next (the command, the buffer).
// ─────────────────────────────────────────────────────────────────────────────
const XfrWin = (() => {
  // (lane 4, the flicker sweep) the window is drawn at every report of a running chip: a part is written only when it would say something else, and a part that
  // changed is mended in place (window.spin2still, src/syswin.js - looked up when used: that file comes after this one)
  const STL = new Proxy({}, { get: (_, k) => window.spin2still[k] });
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const hex = (v, d = 8) => '$' + (v >>> 0).toString(16).toUpperCase().padStart(d, '0');
  const bin = (v, n) => '%' + (v >>> 0).toString(2).padStart(n, '0');
  const SPANS = [16, 32, 64, 128, 256, 512, 1024, 4096, 16384, 65536];
  const KIND = ['', 'XINIT', 'XZERO', 'XCONT', 'SETXFRQ', 'SETDACS', 'GETXACC'];
  // the dddd field (D[27:24], mod[11:8] = dacm): which data byte (or bit / nibble group) each DAC channel X3..X0 gets
  // ('!' inverted, '-' the channel keeps its SETDACS value), cog_xfr.sv's table
  const DDDD = ['- - - -', '0 0 0 0', '- - 0 0', '0 0 - -', '- - - 0', '- - 0 -', '- 0 - -', '0 - - -', '!0 0 !0 0', '- - !0 0', '!0 0 - -', '1 0 1 0', '- - 1 0', '1 0 - -', '!1 1 !0 0', '3 2 1 0'];
  // the rows (key, label, colour, height, tip): flags are bits of the row word (p2sim.js xfrReplay)
  const LANES = [
    ['xin', 'cmd', '#ff9f5a', 16, 'the cog\'s streamer instruction this clock: XINIT (I), XZERO (Z) or XCONT (C). An XZERO / XCONT held over several clocks is the cog stalled on a full buffer (buff_xfull, waiting for go)'],
    ['f4', 'buff_xfull', '#ff6b7d', 12, 'buff_xfull: an XZERO / XCONT waits in the one-command buffer (buff_d / buff_s) for the running command\'s last rollover (go)'],
    ['f6', 'go', '#c9e265', 12, 'go = (cnt = 1 or $FFFF) & nco[31], or cnt = 0: the running command ends this clock (or nothing runs), so a buffered command can start'],
    ['f8', 'inix', '#f07ad8', 12, 'inix: a command starts this clock (buff_xinit, or the buffer\'s XZERO / XCONT with go): mod, imm, cnt are loaded, the NCO reset (XINIT / XZERO) or carried on (XCONT)'],
    ['f0', 'act', '#7ce38b', 12, 'act[0]: the streamer is running a command'],
    ['nco', 'nco', '#5ee0e6', 34, 'nco: the NCO accumulator; each clock {0, nco[30:0]} + frq. nco[31] set is a rollover: the next sample (tic), the count goes down'],
    ['f19', 'nco[31]', '#4fb3ff', 12, 'nco[31]: a rollover this clock: a sample is taken (tic next clock), cnt counts down'],
    ['cnt', 'cnt', '#f5d742', 16, 'cnt: samples left in the command ($FFFF: forever)'],
    ['get', 'get', '#a99bff', 12, 'get: the streamer reads hub RAM through the FIFO this clock (RFBYTE / RFWORD / RFLONG modes): 1 byte, 2 word, 3 long'],
    ['put', 'put', '#ffd1a1', 12, 'put: the streamer writes hub RAM through the FIFO this clock (WFBYTE / WFWORD / WFLONG modes)'],
    ['imm2', 'imm2', '#e0a3ff', 16, 'imm2: the sample data on its way out: new data (imm, the FIFO\'s get_q) each long / byte, shifted down a group each sample'],
    ['outp', 'outp', '#f5d742', 16, 'outp: the streamer\'s 64 pin outputs (ORed with the cog\'s OUT where its DIR is high); shown as the pins it drives'],
    ['dac', 'dac', '#66e0b8', 16, 'dac: the four DAC channel bytes X3..X0 (to pins in DAC mode whose P[3:0] names this cog)'],
  ];
  function create({ send }) {
    let saved = [];
    try { const s = JSON.parse(localStorage.getItem('spin2.xfrwin') || 'null'); saved = s && Array.isArray(s.wins) ? s.wins : []; } catch {}
    const wins = [], Z = { z: 90 };
    const save = () => { try { localStorage.setItem('spin2.xfrwin', JSON.stringify({ wins: wins.map(w => ({ cog: w.cog(), span: w.span(), mode: w.mode() })) })); } catch {} };
    const shown = () => wins.filter(w => w.isOpen());
    const watching = () => shown().map(w => ({ cog: w.cog(), span: w.span() }));
    const watch = () => send({ type: 'xfrState', watch: watching() });
    const ctx = { send, save, watch, Z };
    const fresh = () => { let w = wins.find(x => !x.isOpen()); if (!w) { const k = wins.length, s = saved[k] || {}; w = makeWin(k, ctx, s.cog >= 0 && s.cog <= 7 ? s.cog : 0, SPANS.includes(s.span) ? s.span : 128, s.mode); wins.push(w); } return w; };
    function open(cog) {
      if (cog >= 0 && cog <= 7) { const w = shown().find(x => x.cog() === cog); if (w) { w.front(); return; } }
      const w = fresh(); w.open(cog >= 0 && cog <= 7 ? cog : w.cog());
    }
    // the bar's button: the first cog with a streamer not shown yet (else cog 0), another window each click
    function openAnother(cogs) {
      const on = new Set(shown().map(w => w.cog()));
      const xs = []; if (cogs) cogs.forEach((c, i) => { if (c && c.xs) xs.push(i); });
      let c = xs.find(i => !on.has(i));
      if (c === undefined) { if (!on.size) c = xs.length ? xs[0] : 0; else { for (let i = 0; i < 8; i++) if (!on.has(i)) { c = i; break; } } }
      if (c === undefined) return;
      fresh().open(c);
    }
    const take = m => { for (const w of wins) w.take(m); };
    const afterLoad = () => { for (const w of wins) w.afterLoad(); };
    return { open, openAnother, take, afterLoad, isOpen: () => shown().length > 0, watching, wins: () => wins, view: () => { const w = shown()[0]; return w ? w.view() : null; } };
  }
  // ── what a mode does, in words, from its decodes and D / S ──
  function explain(v) {
    const r = v.regs, mod = r.mod, top = mod >>> 12, lo = mod & 15, dacm = (mod >>> 8) & 15, e = (mod >>> 7) & 1, port = (mod >>> 4) & 7, imm = r.imm >>> 0;
    const nm = v.modeName, freq = v.freq || 0, frq = r.frq >>> 0;
    const per = frq ? Math.min(1, frq / 2147483648) : 0, rate = per * freq;
    const fmtHz = x => x >= 1e6 ? (x / 1e6).toPrecision(4) + ' MHz' : x >= 1e3 ? (x / 1e3).toPrecision(4) + ' kHz' : x.toPrecision(4) + ' Hz';
    const bitsOf = /_1b$|_1p\dd$/.test(nm) ? 1 : /_2b$|_2p\dd$/.test(nm) ? 2 : /_4b$|_4p\dd$/.test(nm) ? 4 : /_8b$|_8p\dd$|_8p1a$/.test(nm) ? 8 : /_16p\dd$|_16p2a$|_2a$/.test(nm) ? 16 : /_32p4d$|_4a$/.test(nm) ? 32 : /rgb|luma/.test(nm) ? 24 : /1a$/.test(nm) ? 8 : 0;
    const P = [];
    if (!nm || nm === 'm_?') return 'No mode decoded yet: the streamer hasn\'t been given a command.';
    const src = top <= 3 ? `S (imm, ${hex(imm)}) is ${32 / [1, 2, 4, 8][top]} ${[1, 2, 4, 8][top]}-bit LUT offsets; each picks a long from the LUT at ${hex((mod & 15) << 5, 3)} + offset, and that long is the sample`
      : top <= 6 || (top === 7 && lo <= 1) ? `S (imm, ${hex(imm)}) is the data: ${bitsOf} bit${bitsOf > 1 ? 's' : ''} a sample, the low group first${(mod & 1) && bitsOf < 8 ? ' (alt: each byte\'s groups in the other order, the high group first)' : ''}`
      : top === 7 ? `RFLONG reads longs from hub RAM through the FIFO (RDFAST must be set first); each holds ${32 / bitsOf} ${bitsOf}-bit LUT offsets from the LUT base S[3:0] = ${hex((imm & 15) << 5, 3)}, and the LUT long is the sample`
      : top <= 10 && !/8p|16p/.test(nm) ? `RFBYTE reads bytes from hub RAM through the FIFO (RDFAST first), ${8 / bitsOf} ${bitsOf}-bit sample${8 / bitsOf > 1 ? 's' : ''} a byte${(mod & 1) ? ' (alt: the high group first)' : ''}`
      : top <= 11 && !/rgb|luma/.test(nm) ? `${/rfword/.test(nm) ? 'RFWORD' : /rflong/.test(nm) ? 'RFLONG' : 'RFBYTE'} reads a ${bitsOf}-bit sample from hub RAM through the FIFO each rollover (RDFAST first)`
      : top === 11 ? `${nm.includes('rgb24') ? 'RFLONG' : nm.includes('rgb16') ? 'RFWORD' : 'RFBYTE'} reads a pixel from hub RAM (RDFAST first) and turns it into 8:8:8 RGB on 24 pins / 3 DAC channels${nm.includes('luma8') ? ` (LUMA8: the byte is the brightness of colour S[2:0] = ${imm & 7}${imm & 7 ? '' : ', orange'})` : nm.includes('rgbi8') ? ' (RGBI8: 3 colour bits, 5 intensity bits)' : ''}`
      : nm === 'm_dds' ? `DDS / Goertzel: the NCO's phase (nco[30:22], scaled by S[11:9] = ${(imm >>> 9) & 7} and placed at the LUT base S[8:0] = ${hex(imm & 0x1FF, 3)}) addresses the LUT every clock; its long goes to the DACs with each byte's msb inverted, and its top two bytes (sine, cosine) are multiplied by up to four input pins (S[15:12] = ${bin((imm >>> 12) & 15, 4)} enabled, S[19:16] inverted) and summed into the X / Y accumulators GETXACC reads (${(mod >>> 7) & 1 ? 'SINC2' : 'SINC1'})`
      : /_\da$|8p1a|16p2a/.test(nm) ? `the cog's scope bus (SETSCP's four pins${v.scpSel & 16 ? `, P${(v.scpSel & 15) * 4}..P${(v.scpSel & 15) * 4 + 3}` : ', off now: it holds its last bytes'}; each pin's result byte - a scope pin's sample every clock, a SINC pin's last conversion, held between) is sampled each rollover: ${/_4a$/.test(nm) ? 'all four bytes, a long' : /_2a$|16p2a/.test(nm) ? `the ${imm & 2 ? 'high' : 'low'} word (S[1] = ${(imm >>> 1) & 1})` : `pin +${imm & 3}'s byte (S[1:0] = ${imm & 3})`}${/8p1a/.test(nm) ? `, over the 8 pins from P${port * 8} (a word)` : /16p2a/.test(nm) ? `, over the 16 pins from P${port * 8} (a long)` : ''}` + ((mod >>> 7) & 1 ? '; written to hub RAM through the FIFO (WRFAST must be set first)' : ' (w = 0: not written to hub, the DACs only)')
      : `the pins (${bitsOf || '?'} of them from P${port * 8}${top >= 12 && /_1p|_2p|_4p/.test(nm) ? ', within the port' : ''}) are sampled each rollover` + ((mod >>> 7) & 1 ? ' and written to hub RAM through the FIFO (WRFAST must be set first)' : ' (w = 0: not written to hub, the DACs only)');
    P.push(`<b>${esc(nm)}</b>: ${src}.`);
    if (top < 12) P.push(e ? `The output goes to the pins (e = 1): the 8-pin port P${port * 8}..P${port * 8 + 7} and up, wrapping at P63${/_1p|_2p|_4p/.test(nm) ? `, the group shifted left ${((mod & 8) ? 4 : 0) + ((mod & 4) && bitsOf <= 2 ? 2 : 0) + ((mod & 2) && bitsOf === 1 ? 1 : 0)} pins in the port (D[19:17])` : ''}; outp is ORed with the cog's OUT where its DIR is high.` : 'No pin output (e = 0): the DACs only.');
    P.push(`DAC channels (dddd = ${bin(dacm, 4)}): X3 X2 X1 X0 = ${DDDD[dacm]}` + (dacm ? '; they reach the pins in DAC mode whose P[3:0] is this cog (channel = pin & 3)' : ' (the DACs keep their SETDACS values)') + '.');
    P.push(`NCO: frq = ${hex(frq)} adds each clock, a rollover every ${per ? (1 / per).toFixed(per >= 0.999 ? 0 : 3) : '∞'} clock${per >= 0.999 ? '' : 's'}: ${rate ? fmtHz(rate) : '—'} samples/s at ${fmtHz(freq)}. cnt = ${(r.buff_d & 0xFFFF) === 0xFFFF ? '$FFFF (forever)' : 'the count, D[15:0]'}.`);
    P.push('Gotchas: XINIT starts at once (the buffer is cleared); XZERO / XCONT wait in a one-command buffer and start on the running command\'s last rollover (a second one stalls the cog until then: the held cmd row); XZERO restarts the NCO, XCONT keeps its phase (even from idle); WAITXMT / XMT is the buffer emptying, XRO a rollover, XFI the streamer stopping. RDFAST / WRFAST must be set up before an RF / WF mode starts; SETQ before XINIT / XZERO / XCONT sets frq.');
    return P.map(p => `<p>${p}</p>`).join('');
  }
  // ── the scene: one picture per kind of mode (where the samples come from, what is done to them, where they go),
  //    and only the rows that kind needs ──
  const fmtHz = x => x >= 1e6 ? +(x / 1e6).toPrecision(4) + ' MHz' : x >= 1e3 ? +(x / 1e3).toPrecision(4) + ' kHz' : +x.toPrecision(4) + ' Hz';
  const fmtPer = x => x >= 1e6 ? +(x / 1e6).toPrecision(4) + ' M' : x >= 1e3 ? +(x / 1e3).toPrecision(4) + ' k' : +x.toPrecision(4) + ' ';
  const pinRange = ps => { if (!ps.length) return '—'; const s = [...ps].sort((a, b) => a - b), out = []; let a = s[0], b = s[0]; for (const p of s.slice(1)) { if (p === b + 1) b = p; else { out.push(a === b ? 'P' + a : `P${a}–P${b}`); a = b = p; } } out.push(a === b ? 'P' + a : `P${a}–P${b}`); return out.join(', '); };
  const FAM_TITLE = { idle: 'Idle', imm: 'Immediate → pins / DACs', lut: 'Look-up table → pins / DACs', rf: 'Hub RAM → pins / DACs', rgb: 'Hub RAM pixels → colour', wf: 'Pins → hub RAM', dds: 'DDS / Goertzel' };
  // what the scene needs to know about the running mode
  function sceneInfo(v, pinUse) {
    const r = v.regs, mod = r.mod, d = v.dec || {}, R = v.rows, n = R ? R.n : 0;
    let any = false; for (let j = 0; j < n && !any; j++) if (R.f_or[j] & 1) any = true;
    const act = !!(r.act & 1);
    const fam = !act && !any ? 'idle' : d.dds ? 'dds' : d.wf ? 'wf' : d.rf_rgb ? 'rgb' : d.immlut || d.rflut ? 'lut' : d.rf ? 'rf' : d.imm ? 'imm' : 'idle';
    const bits = d.b1 ? 1 : d.b2 ? 2 : d.b4 ? 4 : d.b8 ? 8 : d.b16 ? 16 : 32;
    const obits = d.immlut_1b || d.rflut_1b ? 1 : d.immlut_2b || d.rflut_2b ? 2 : d.immlut_4b || d.rflut_4b ? 4 : 8;
    const dacm = (mod >>> 8) & 15, dpat = [0x0000, 0x8888, 0x0088, 0x8800, 0x0008, 0x0080, 0x0800, 0x8000, 0xC8C8, 0x00C8, 0xC800, 0x9898, 0x0098, 0x9800, 0xD9C8, 0xBA98][dacm];
    const dsz = d.dac1 ? 'bit' : d.dac2 ? '2-bit group' : d.dac4 ? 'nibble' : 'byte';
    const ch = [0, 1, 2, 3].map(c => { const f = (dpat >>> (4 * c)) & 15; return { c, used: !!(f & 8), src: f & 3, inv: !!(f & 4), pins: (v.dacPins || []).filter(p => (p & 3) === c) }; });
    const use = pinUse(v), outs = [], ins = [];
    for (const [p, u] of use) { if (u.includes('o')) outs.push(p); if (u.includes('i')) ins.push(p); }
    outs.sort((a, b) => a - b); ins.sort((a, b) => a - b);
    const frq = r.frq >>> 0, per = frq ? Math.min(1, frq / 2147483648) : 0;
    return { r, mod, d, fam, act, bits, obits, dacm, ch, dsz, outs, ins, e: !!((mod >>> 7) & 1), port: ((mod >>> 4) & 7) * 8, rate: per * (v.freq || 0), per };
  }
  // the bit group of S now going out (imm2 is S shifted down a group a sample, the top group kept), -1 when unsure
  function curGroup(imm, imm2, n) {
    if (n >= 32) return 0;
    let x = imm >>> 0; const keep = ~(0xFFFFFFFF >>> n);
    for (let k = 0; k < 32 / n; k++) { if (x === imm2 >>> 0) return k; x = ((x >>> n) | (x & keep)) >>> 0; }
    return -1;
  }
  // the group of a hub long / byte now going out, from the streamer's nth counter (cog_xfr.sv: 32 as the value is
  // loaded, then + inc a sample); with the alternate bit order the groups of each byte go out top first
  function rfGroup(r, n, inc, alt) {
    let k = ((r.nth & 31) / inc) | 0;
    // (nth steps a clock before the shifter: in that clock the group before is still the one out)
    if ((r.act & 1) && r.tic) { if (r.nth & 32 || !k) return -1; k--; }
    if (!alt) return k;
    const per = 8 / n; return ((k / per) | 0) * per + (per - 1 - k % per);
  }
  // a capture bit mode's byte as it is built (cog_xfr.sv wfb): each sample's n bits enter at the top and shift down
  // (alt: at the bottom, shifting up); 8 / n samples fill it and it goes to hub RAM. Bit 7 at the left; the groups
  // not in yet are dim, the sample just taken is boxed. How many are in: the nth counter (see rfGroup).
  function wfBuild(r, n, alt) {
    const G = 8 / n, inc = 4 * n; let fill = r.nth & 32 ? 1 : (((r.nth & 31) / inc) | 0) + 1;
    if ((r.act & 1) && r.tic) { fill--; if (!fill) fill = G; }
    const cells = [];
    for (let k = G - 1; k >= 0; k--) {
      const inn = alt ? k < fill : k >= G - fill, cur = alt ? k === 0 : k === G - 1, g = (r.wfb >>> (k * n)) & ((1 << n) - 1);
      cells.push(`<span class="xs-g${cur ? ' cur' : inn ? '' : ' mt'}" title="bits ${k * n + n - 1}:${k * n}${cur ? ': the sample just taken' : inn ? ': taken earlier' : ': not in yet'}">${inn ? g.toString(2).padStart(n, '0') : '·'.repeat(n)}</span>`);
    }
    return { fill, G, html: `<div class="xs-gs" data-fill="${fill}" style="grid-template-columns:repeat(${G},max-content)">${cells.join('')}</div><div class="xs-gk dim"><span>bit 7</span><span>0</span></div>` };
  }
  function groupStrip(val, n, cur, title, width = 32) {
    const G = Math.max(1, width / n), cells = [];
    for (let k = 0; k < G; k++) { const g = n >= 32 ? val >>> 0 : (val >>> (k * n)) & ((1 << n) - 1); cells.push(`<span class="xs-g${k === cur ? ' cur' : ''}" title="group ${k}${k === cur ? ': going out now' : ''}">${n >= 8 ? hex(g, n / 4).slice(1) : g.toString(2).padStart(n, '0')}</span>`); }
    // (a grid: up to 16 groups a row, so 32 one-bit groups take two rows, first out at the top left)
    return `<div class="xs-gs${G >= 16 ? ' tight' : ''}" style="grid-template-columns:repeat(${Math.min(G, 16)},max-content)" title="${esc(title)}">${cells.join('')}</div><div class="xs-gk dim"><span>first out</span><span>last</span></div>`;
  }
  // the value last taken from the FIFO and the hub address it was read at (v.getAddr, -1: not known)
  function fromLine(v, val, digits) {
    return `<div class="xs-from" data-get="${v.getT}" title="The value the streamer last took from the RDFAST FIFO${v.getAddr >= 0 ? ' and the hub address it was read at' : ''}"><b>${hex(val, digits)}</b>${v.getAddr >= 0 ? ` from <b>${hex(v.getAddr, 5)}</b>` : ''}</div>`;
  }
  // "NEW" after a hub RAM box's head (Chip, v107 / v108: instead of flashing the value, and not fading with the
  // value's samples either): it flashes once on the update that first shows a new take from the FIFO (v.getT: the
  // take's clock; a redraw at the same clock keeps it), and is not there otherwise
  const seenGet = {};
  function newTag(v) {
    const s = seenGet[v.cog] || (seenGet[v.cog] = { getT: -1, t: -1, fresh: false });
    const fresh = v.getT >= 0 && (v.getT !== s.getT || (v.t === s.t && s.fresh));
    s.getT = v.getT; s.t = v.t; s.fresh = fresh;
    return ` <span class="xs-new${fresh ? ' on' : ''}" title="NEW flashes as a value is taken from the FIFO">new</span>`;
  }
  const box = (head, body, sub = '') => `<div class="xs-box"><div class="xs-bh">${head}</div><div class="xs-bb">${body}</div>${sub ? `<div class="xs-bs dim">${sub}</div>` : ''}</div>`;
  const arrow = t => `<div class="xs-arr"><span>${t || ''}</span>→</div>`;
  const rgbOf = w => [w >>> 24, (w >>> 16) & 255, (w >>> 8) & 255];
  const swatch = w => { const [R, G, B] = rgbOf(w); return `<span class="xs-sw" style="background:rgb(${R},${G},${B})"></span> ${R}, ${G}, ${B}`; };
  // the destination box: the pins (e = 1) and the DAC channels in use
  function destBox(v, I) {
    const parts = [];
    if (I.e && I.outs.length) parts.push(`<b>pins</b> ${esc(pinRange(I.outs))}`);
    const used = I.ch.filter(c => c.used);
    if (used.length) parts.push(dacMap(v, I));
    if (!parts.length) parts.push('<span class="dim">nowhere yet: e = 0 and no DAC channels (dddd = %0000)</span>');
    return box('out to', parts.join('<br>'), v.hdmi ? 'HDMI encoder on (SETCMOD)' : used.length && !used.some(c => c.pins.length) ? 'no pin is in DAC mode for this cog yet' : '') + cscStage(v);
  }
  // the colour-space converter after the DAC channels (SETCMOD D[6:5]), or the HDMI encoder on the pins (D[8]): a
  // stage of its own, a click opens the cog's Colour converter window
  const CSC_MODE = ['', 'VGA / YPbPr', 'composite + S-video', 'composite'];
  function cscStage(v) {
    const m = ((v.cmod || 0) >>> 5) & 3; if (!m && !v.hdmi) return '';
    const what = [m ? `${CSC_MODE[m]}<br><span class="dim">the DAC channels, 5 clocks on</span>` : '', v.hdmi ? `HDMI encoder<br><span class="dim">the 8 pins${v.hdmiRev ? ', reversed' : ''}</span>` : ''].filter(Boolean).join('<br>');
    return arrow(m ? 'X3..X0' : 'pins') + `<div class="xs-box xs-link" data-csc="${v.cog}" title="This cog's colour-space converter (SETCMOD ${bin((v.hdmi << 8) | (v.hdmiRev << 7) | (v.cmod || 0), 9)}). Click: its Colour converter window"><div class="xs-bh">colorspace converter</div><div class="xs-bb">${what}</div><div class="xs-bs dim">click to open</div></div>`;
  }
  // which bits of the sample each DAC channel X0..X3 gets (cog_xfr.sv: dddd picks a bit / 2-bit group / nibble / byte per
  // channel, '!' inverted; a bit is spread to $00/$FF, a 2-bit group repeated x$55, a nibble x$11), its level now, its pins
  function dacMap(v, I, fields) {
    const n = { bit: 1, '2-bit group': 2, nibble: 4, byte: 8 }[I.dsz], d = I.d, r = I.r;
    const lutData = I.fam === 'lut' || I.fam === 'dds';
    const what = lutData ? 'LUT long' : I.fam === 'rgb' ? 'pixel' : 'sample';
    // (a capture mode: which part of the sample those bits are - a scope pin's byte, the pins)
    const partOf = (lo, hi) => { const f = fields && fields.length > 1 && fields.find(f => lo >= f.lo && hi <= f.hi); return f ? ` <span class="dim">${esc(f.label)}</span>` : ''; };
    const width = lutData || I.fam === 'rgb' ? 32 : I.bits;
    const spread = n === 1 ? ' → $00/$FF' : n === 2 ? ' ×$55' : n === 4 ? ' ×$11' : '';
    const rows = [0, 1, 2, 3].map(k => {
      const c = I.ch[k], lvl = (r.dac >>> (8 * k)) & 255;
      if (!c.used) return `<tr class="dim"><td>X${k}</td><td title="This mode doesn't drive X${k}: it keeps byte ${k} of the last SETDACS value">SETDACS [${8 * k + 7}:${8 * k}]</td><td>${hex(lvl, 2)}</td><td>${c.pins.length ? esc(pinRange(c.pins)) : ''}</td></tr>`;
      const lo = c.src * n, hi = lo + n - 1, bits = n === 1 ? `bit ${lo}` : `[${hi}:${lo}]`;
      const zero = lo >= width ? ` <span class="dim">(0: a ${width}-bit sample)</span>` : '';
      return `<tr><td>X${k}</td><td>${c.inv ? '!' : ''}${bits}${spread}${zero}${zero ? '' : partOf(lo, hi)}</td><td>${hex(lvl, 2)}</td><td>${c.pins.length ? esc(pinRange(c.pins)) : '<span class="dim">no pin</span>'}</td></tr>`;
    }).reverse();
    return `<b>DAC</b> <span class="dim">from the ${what}${d.dds ? ' (each byte\'s msb inverted)' : ''}</span><table class="xs-dt"><tr class="dim"><th>ch</th><th>bits</th><th>now</th><th>pins</th></tr>${rows.join('')}</table>`;
  }
  // a capture mode's sample, field by field, the highest first (cog_xfr.sv wflx): { hi, lo, kind: 'scp' (a scope bus
  // byte: j its place on the bus, pin) | 'pins' (n of them), label, val: its value in the last sample (imm2) }
  function wfFields(v, I) {
    const d = I.d, r = I.r, s = r.imm2 >>> 0, sel = v.scpSel | 0, sb = (sel & 15) << 2, on = !!(sel & 16);
    const first = d.wflong_4a ? 0 : d.wfword_2a || d.wflong_16p2a ? (r.imm & 2) : (r.imm & 3);
    const scp = (j, lo) => ({ hi: lo + 7, lo, kind: 'scp', j, pin: sb + j, label: on ? 'P' + (sb + j) : 'bus byte ' + j, val: (s >>> lo) & 255 });
    const pins = n => ({ hi: n - 1, lo: 0, kind: 'pins', n, val: n >= 32 ? s : s & ((1 << n) - 1),
      label: d.wf_scp || !I.ins.length ? (n === 1 ? 'P' + I.port : `P${I.port}–P${(I.port + n - 1) & 63}`) : pinRange(I.ins) });
    if (d.wfbyte_1a) return [scp(first, 0)];
    if (d.wfword_8p1a) return [scp(first, 8), pins(8)];
    if (d.wfword_2a) return [scp(first + 1, 8), scp(first, 0)];
    if (d.wflong_16p2a) return [scp(first + 1, 24), scp(first, 16), pins(16)];
    if (d.wflong_4a) return [scp(3, 24), scp(2, 16), scp(1, 8), scp(0, 0)];
    return [pins(I.bits)];
  }
  // the pictures across the top, per kind of mode
  function flowHtml(v, I) {
    const r = I.r, d = I.d, rate = I.rate ? fmtPer(I.rate) + (I.fam === 'rgb' ? 'pixels/s' : 'samples/s') : 'no rollovers (frq = 0)';
    const tick = `each rollover<br><span class="dim">${rate}</span>`;
    switch (I.fam) {
      case 'idle': {
        const last = (v.cmds || []).filter(c => c.kind <= 3).slice(-1)[0];
        const used = I.ch.filter(c => c.pins.length);
        return `<div class="xs-idle">The streamer isn't running. ${last ? `Its last command was ${KIND[last.kind]} at clock ${last.t.toLocaleString()}.` : 'This cog hasn\'t given it a command yet.'}` +
          (used.length ? ` Its DAC pins (${esc(pinRange(v.dacPins))}) hold the SETDACS levels: X3..X0 = ${[3, 2, 1, 0].map(c => (r.setdacv >>> (8 * c)) & 255).join(' ')}.` : '') + `<br><span class="dim">An XINIT starts one at once; an XZERO / XCONT waits in the one-command buffer.</span></div>`;
      }
      case 'imm': {
        const cur = d.alt1 || d.alt2 || d.alt4 ? -1 : curGroup(r.imm, r.imm2, I.bits);
        return box('S (immediate)', groupStrip(r.imm, I.bits, cur, 'S split into ' + 32 / I.bits + ' groups of ' + I.bits + ' bits'), `${32 / I.bits} sample${I.bits < 32 ? 's' : ''} of ${I.bits} bit${I.bits > 1 ? 's' : ''}${d.alt1 || d.alt2 || d.alt4 ? ', alt order' : ''}`) +
          arrow(tick) + destBox(v, I);
      }
      case 'lut': {
        const src = d.immlut ? box('S (immediate)', groupStrip(r.imm, I.obits, curGroup(r.imm, r.imm2, I.obits), 'S split into LUT offsets'), `${32 / I.obits} offsets of ${I.obits} bit${I.obits > 1 ? 's' : ''}`)
          : box('hub RAM long' + newTag(v, I, 32 / I.obits), fromLine(v, r.get_q, 8) + groupStrip(r.get_q, I.obits, rfGroup(r, I.obits, I.obits, d.alt1 || d.alt2 || d.alt4), 'the long from hub RAM (RFLONG via the FIFO) split into LUT offsets'), `${32 / I.obits} offsets of ${I.obits} bit${I.obits > 1 ? 's' : ''} a long${d.alt1 || d.alt2 || d.alt4 ? ', alt order' : ''}`);
        const base = d.immlut ? (I.mod & 15) << 5 : (r.imm & 15) << 5, off = r.imm2 & ((1 << I.obits) - 1);
        return src + arrow('offset') + box('LUT', `[${hex(base, 3)} + ${off}]<br>= ${hex(r.lut_q)}`, 'the LUT long is the sample') + arrow(tick) + destBox(v, I);
      }
      case 'rf':
        return (d.rf_whole ? box(`hub RAM ${I.bits === 32 ? 'long' : I.bits === 16 ? 'word' : 'byte'}` + newTag(v, I, 1), fromLine(v, r.get_q, I.bits >= 32 ? 8 : I.bits >= 16 ? 4 : 2), 'RDFAST FIFO, read as needed')
          : box('hub RAM byte' + newTag(v, I, 8 / I.bits), fromLine(v, r.get_q & 255, 2) + groupStrip(r.get_q & 255, I.bits, rfGroup(r, I.bits, 32 * I.bits / 8, d.alt1 || d.alt2 || d.alt4), 'the byte from hub RAM (RDFAST FIFO) split into samples', 8), `${8 / I.bits} samples of ${I.bits} bit${I.bits > 1 ? 's' : ''} a byte${d.alt1 || d.alt2 || d.alt4 ? ', alt order' : ''}`)) +
          arrow(d.rf_whole ? tick : `${8 / I.bits} × ${I.bits}-bit a byte<br><span class="dim">${rate}</span>`) + destBox(v, I);
      case 'rgb': {
        const kind = d.rfbyte_luma8 ? 'LUMA8' : d.rfbyte_rgbi8 ? 'RGBI8' : d.rfbyte_rgb8 ? 'RGB8 (3:3:2)' : d.rfword_rgb16 ? 'RGB16 (5:6:5)' : 'RGB24';
        const w = I.e ? pixWord(r.outpLo, r.outpHi, I.port) : r.dac >>> 0;
        return box(`hub RAM ${d.rflong_rgb24 ? 'long' : d.rfword_rgb16 ? 'word' : 'byte'}` + newTag(v, I, 1), fromLine(v, r.get_q, d.rflong_rgb24 ? 8 : d.rfword_rgb16 ? 4 : 2), 'a pixel each rollover') +
          arrow(kind) + box('pixel', swatch(w), '8:8:8 R, G, B') + arrow(rate) + destBox(v, I);
      }
      case 'wf': {
        // The capture modes, as cog_xfr.sv has them: each rollover ONE sample is put together - pins from the port
        // (wfd), and in the scope / ADC modes one, two or four bytes of the cog's scope bus (scp1 / scp2 / scp4:
        // SETSCP's four pins, a result byte each, S[1:0] picking the byte or word) laid over them - and that one
        // sample goes two ways at once: to hub RAM through the WRFAST FIFO (w = 1), and into the DAC data register
        // (imm2), from where dddd gives its bytes to the DAC channels. Hub RAM does not feed the DACs.
        // (Until v99 the picture was a chain: scope bus + pins -> sample -> hub RAM -> out to, the pins box's "now"
        // was the last sample, and the DAC table said "from the pins sampled".)
        const F = wfFields(v, I), sel = v.scpSel | 0, sb = (sel & 15) << 2, bus = v.scpBus >>> 0, on = !!(sel & 16);
        const unit = d.wflong ? 'long' : d.wfword ? 'word' : 'byte', usedBy = j => F.find(f => f.kind === 'scp' && f.j === j);
        const KIND = { scope: ['scope', 'a scope pin: its filtered sample, new every clock'], sinc: ['SINC', 'a SINC filter pin: the low byte of its last result, held until the next'], z: ['Z[7:0]', 'the low byte of its Z register'], off: ['off', 'no smart mode: 0'] };
        const scpBox = !d.wf_scp ? '' : box('scope bus',
          `<table class="xs-dt"><tr class="dim"><th>pin</th><th>its byte</th><th>now</th><th>to</th></tr>` + [3, 2, 1, 0].map(j => {
            const u = usedBy(j), sp = (v.scpPins || [])[j] || { pin: sb + j, kind: 'off', name: '' }, k = KIND[sp.kind] || KIND.off;
            return `<tr${u ? '' : ' class="dim"'}><td>${on ? `<a data-pin="${sp.pin}" title="P${sp.pin}: ${esc(sp.name)}${sp.reset ? ' (in reset: DIR low)' : ''} - ${k[1]}. Click for its Smart pin window">P${sp.pin}</a>` : 'byte ' + j}</td><td>${on ? k[0] + (sp.reset ? ' <span class="dim">(reset)</span>' : '') : 'held'}</td><td>${hex((bus >>> (8 * j)) & 255, 2)}</td><td>${u ? `[${u.hi}:${u.lo}]` : ''}</td></tr>`;
          }).join('') + '</table>',
          on ? `SETSCP: P${sb}..P${sb + 3}, a result byte each, every clock; ${d.wflong_4a ? 'all four are taken' : d.wfword_2a || d.wflong_16p2a ? `S[1] = ${(r.imm >>> 1) & 1} picks P${sb + (r.imm & 2)}, P${sb + (r.imm & 2) + 1}` : `S[1:0] = ${r.imm & 3} picks P${sb + (r.imm & 3)}`}` : 'SETSCP is off (D[6] = 0): the bus holds its last bytes');
        const pf = F.find(f => f.kind === 'pins');
        const pinBox = !pf ? '' : box('pins', esc(pf.label), d.wf_bits ? `${pf.n} bit${pf.n > 1 ? 's' : ''} a sample; ${8 / pf.n} samples fill a byte, the first in its ${I.mod & 1 ? 'high' : 'low'} bits${I.mod & 1 ? ' (alt)' : ''}` : 'read at each rollover');
        const whole = d.wflong ? r.imm2 >>> 0 : r.imm2 & (d.wfword ? 0xFFFF : 255);
        const wb = d.wf_bits ? wfBuild(r, pf.n, !!(I.mod & 1)) : null;
        const sampleBox = wb ? box('byte being built', wb.html, `${wb.fill} of ${wb.G} samples in${wb.fill === wb.G ? ': it goes to hub RAM' : ''}; each enters at the ${I.mod & 1 ? 'bottom and shifts up (alt)' : 'top and shifts down'}`) : box('sample', d.wf_bits ? pf.val.toString(2).padStart(pf.n, '0') : `<b>${hex(whole, d.wflong ? 8 : d.wfword ? 4 : 2)}</b>` + (F.length > 1 ? `<table class="xs-dt">${F.map(f => `<tr><td class="dim">[${f.hi}:${f.lo}]</td><td>${esc(f.label)}${f.kind === 'scp' ? ' <span class="dim">scope byte</span>' : ''}</td><td>${hex(f.val, (f.hi - f.lo + 1) / 4)}</td></tr>`).join('')}</table>` : ''),
          d.wf_bits ? 'the last one taken' : `a ${unit}: the last one taken`);
        const used = I.ch.filter(c => c.used);
        const hubLine = I.e ? `<b>hub RAM</b> a ${unit} ${d.wf_bits ? `every ${8 / I.bits} samples` : 'each sample'} <span class="dim">through the WRFAST FIFO (w = 1)</span>` : '<span class="dim">hub RAM: not written (w = 0)</span>';
        const dacLine = used.length ? dacMap(v, I, F) : '<span class="dim">no DAC channel takes it (dddd = %0000)</span>';
        return [scpBox, pinBox].filter(Boolean).join(arrow(d.wf_scp && pf ? 'over' : '')) + arrow('') + sampleBox + arrow(tick) +
          box('the sample goes to', hubLine + '<br>' + dacLine, used.length ? (I.e ? 'both at once: hub RAM does not feed the DACs' : '') + (used.some(c => c.pins.length) ? '' : (I.e ? '; ' : '') + 'no pin is in DAC mode for this cog yet') : '') + (used.length ? cscStage(v) : '');
      }
      case 'dds': {
        const ang = (r.nco >>> 0) / 4294967296 * 2 * Math.PI, ax = 22 + 18 * Math.cos(ang), ay = 22 - 18 * Math.sin(ang);
        const ena = (r.imm >>> 12) & 15, b = I.port + ((I.mod >>> 3) & 1) * 4, inp = [0, 1, 2, 3].filter(j => (ena >>> j) & 1).map(j => 'P' + (b + j) + ((r.imm >>> (16 + j)) & 1 ? '(inv)' : ''));
        const mag = Math.max(1, Math.abs(r.accx), Math.abs(r.accy)), vx = 22 + 18 * r.accx / mag, vy = 22 - 18 * r.accy / mag;
        const wheel = `<svg width="44" height="44" viewBox="0 0 44 44"><circle cx="22" cy="22" r="18" fill="none" stroke="#2a3140"/><line x1="22" y1="22" x2="${ax.toFixed(1)}" y2="${ay.toFixed(1)}" stroke="#5ee0e6" stroke-width="2"/></svg>`;
        const vec = `<svg width="44" height="44" viewBox="0 0 44 44"><line x1="4" y1="22" x2="40" y2="22" stroke="#2a3140"/><line x1="22" y1="4" x2="22" y2="40" stroke="#2a3140"/><line x1="22" y1="22" x2="${vx.toFixed(1)}" y2="${vy.toFixed(1)}" stroke="#f5d742" stroke-width="2"/></svg>`;
        // (the LUT long goes two ways at once: to the DAC channels, and - its sine and cosine bytes - to the multipliers
        // with the input pins, summed into X and Y. Until v99 the picture was a chain, the DACs feeding the "x".)
        const used = I.ch.filter(c => c.used);
        const dacPart = used.length ? dacMap(v, I) : '<span class="dim">no DAC channel takes it (dddd = %0000)</span>';
        const gz = inp.length ? `<b>X, Y</b> <span class="dim">its sine [31:24] and cosine [23:16] × the input pins, summed (GETXACC)</span><div style="display:flex;align-items:center;gap:8px">${vec}<span>${inp.join(' ')}<br>X ${r.accx}<br>Y ${r.accy}</span></div>`
          : '<span class="dim">X, Y: no input pin enabled (S[15:12] = %0000)</span>';
        return box('NCO phase', wheel, `${I.rate ? fmtHz(I.rate / 2) : '—'} a turn`) + arrow('address') + box('LUT', `[${hex(v.wires.lut_a || 0, 3)}]<br>= ${hex(r.lut_q)}`, 'sine / cosine') + arrow('every clock') +
          box('the LUT long goes to', dacPart + '<br>' + gz, (inp.length && used.length ? 'both at once' : '') + (used.length && !used.some(c => c.pins.length) ? (inp.length ? '; ' : '') + 'no pin is in DAC mode for this cog yet' : '')) + (used.length ? cscStage(v) : '');
      }
    }
    return '';
  }
  function pixWord(lo, hi, port) { return port === 0 ? lo >>> 0 : port < 32 ? ((lo >>> port) | (hi << (32 - port))) >>> 0 : port === 32 ? hi >>> 0 : ((hi >>> (port - 32)) | (lo << (64 - port))) >>> 0; }
  // one line in words: what it does
  function caption(v, I) {
    const d = I.d, rate = I.rate ? fmtPer(I.rate).trim() : 'no';
    const to = (I.e && I.outs.length ? pinRange(I.outs) : '') + (I.ch.some(c => c.used) ? (I.e && I.outs.length ? ' and ' : '') + 'DAC channels ' + I.ch.filter(c => c.used).map(c => 'X' + c.c).join(' ') : '') || 'nowhere';
    switch (I.fam) {
      case 'imm': return `Sends S out ${I.bits} bit${I.bits > 1 ? 's' : ''} at a time to ${to}, a new group each rollover (${rate} samples/s).`;
      case 'lut': return `Each ${I.obits}-bit offset ${d.immlut ? 'in S' : 'in the longs from hub RAM'} picks a long from the LUT; that long goes to ${to} (${rate} samples/s).`;
      case 'rf': return `Streams ${I.bits}-bit samples from hub RAM (RDFAST) to ${to} at ${rate} samples/s.`;
      case 'rgb': return `Reads pixels from hub RAM, turns each into 8:8:8 colour and sends it to ${to} at ${rate} pixels/s${v.hdmi ? ' (HDMI on)' : ''}.`;
      case 'wf': {
        const F = wfFields(v, I), unit = d.wflong ? 'long' : d.wfword ? 'word' : 'byte', used = I.ch.filter(c => c.used);
        const part = f => (f.kind === 'scp' ? `${f.label}'s scope byte` : `pin${f.n > 1 ? 's' : ''} ${f.label}`) + (F.length > 1 ? ` (bits ${f.hi}:${f.lo})` : '');
        const made = d.wflong_4a ? `the scope bus's four bytes, ${F[0].label} at the top down to ${F[3].label}` : F.map(part).join(F.length === 2 ? ' over ' : ', ');
        return `Each rollover (${rate} a second) takes ${d.wf_bits ? `${I.bits} bit${I.bits > 1 ? 's' : ''} from ${F[0].label}` : `a ${unit}: ${made}`}. ` +
          (I.e ? `It is written to hub RAM (WRFAST)${d.wf_bits ? `, ${8 / I.bits} samples to a byte` : ''}` : 'It is not written to hub RAM (w = 0)') +
          (used.length ? `${I.e ? ' and, at the same time,' : ';'} its ${I.dsz}s go to DAC channel${used.length > 1 ? 's' : ''} ${used.map(c => 'X' + c.c).reverse().join(' ')}` : '') + '.';
      }
      case 'dds': return `The NCO's phase walks the LUT every clock: its sine goes to the DACs${(I.r.imm >>> 12) & 15 ? ', and the input pins times sine / cosine add up in X and Y (GETXACC)' : ''}.`;
    }
    return '';
  }
  // now / next: the running command and the one-command buffer
  function queueHtml(v, I) {
    const r = I.r, cmds = (v.cmds || []).filter(c => c.kind <= 3);
    const start = [...cmds].reverse().find(c => (c.D >>> 16) === I.mod), total = start ? start.D & 0xFFFF : 0;
    const left = r.cnt === 0xFFFF ? 'forever ($FFFF)' : `${r.cnt.toLocaleString()}${total && total !== 0xFFFF ? ' of ' + total.toLocaleString() : ''} sample${r.cnt === 1 ? '' : 's'} left`;
    const pct = r.cnt !== 0xFFFF && total && total !== 0xFFFF ? Math.max(0, Math.min(100, 100 * (1 - r.cnt / total))) : r.cnt === 0xFFFF ? 100 : 0;
    const now = I.act ? `<span class="xs-qk">now</span> ${start ? KIND[start.kind] : 'command'} <span class="xs-qb"><i style="width:${pct.toFixed(1)}%"></i></span> ${left}` : `<span class="xs-qk">now</span> idle`;
    const bn = v.bufName || '';
    const next = r.buff_xfull ? `<span class="xs-qk wait">next</span> ${r.buff_xmode ? 'XZERO' : 'XCONT'} ${esc(bn)} waits in the buffer, to start on this one's last rollover${r.buff_xmode ? ' (the NCO restarts)' : ' (the NCO keeps its phase)'}; one more now would stall the cog`
      : `<span class="xs-qk">next</span> buffer empty: ${I.act ? 'an XZERO / XCONT would wait for this one to end' : 'an XZERO / XCONT would start at once'}`;
    return `<div>${now}</div><div>${next}</div>`;
  }
  // the rows the scene draws: [kind, label, colour, height, value(j), tip]
  function sceneLanes(v, I) {
    const R = v.rows, L = [], d = I.d, r = I.r;
    const bitOf = p => j => (p < 32 ? R.oLo[j] >>> p : R.oHi[j] >>> (p - 32)) & 1;
    const dacLanes = () => { for (const c of I.ch) if (c.used) L.push(['ana', 'X' + c.c + (c.pins.length ? ' P' + c.pins[0] : ''), ['#66e0b8', '#7ce38b', '#5ee0e6', '#a99bff'][c.c], 30, j => (R.dac[j] >>> (8 * c.c)) & 255, `DAC channel X${c.c}: ${c.inv ? 'the inverse of ' : ''}${I.dsz} ${c.src} of each sample${c.pins.length ? ', on ' + pinRange(c.pins) : ' (no pin in DAC mode for this cog takes it)'}`]); };
    const pinLanes = () => {
      if (!I.e || !I.outs.length) return;
      if (I.outs.length <= 8) for (const p of I.outs) L.push(['dig', 'P' + p, '#f5d742', 11, bitOf(p), `P${p}: the streamer's output`]);
      else L.push(['bus', pinRange(I.outs).replace(/P/g, ''), '#f5d742', 16, j => pixWord(R.oLo[j], R.oHi[j], I.port) & (I.outs.length >= 32 ? 0xFFFFFFFF : (1 << I.outs.length) - 1), `the output pins ${pinRange(I.outs)}, as a number`]);
    };
    const ticks = () => L.push(['tick', 'sample', '#4fb3ff', 10, j => (R.f_or[j] >>> 19) & 1, 'a tick each rollover of the NCO: the next sample']);
    const reads = () => L.push(['tick', 'hub read', '#a99bff', 10, j => (R.f_or[j] >>> 11) & 3 ? 1 : 0, 'the streamer reads hub RAM through the FIFO (RDFAST)']);
    const cmd = () => L.push(['cmd', 'command', '#ff9f5a', 12, j => (R.f_or[j] >>> 9) & 3, 'the cog\'s streamer instructions: I XINIT, Z XZERO, C XCONT; a long block is the cog stalled, the buffer full']);
    switch (I.fam) {
      case 'imm': cmd(); if (!(I.e && I.bits <= 8)) L.push(['bus', 'sample', '#e0a3ff', 16, j => R.imm2[j] & (I.bits >= 32 ? 0xFFFFFFFF : (1 << I.bits) - 1), 'the sample going out']); pinLanes(); dacLanes(); ticks(); break;
      case 'lut': cmd(); if (!d.immlut) reads(); L.push(['bus', 'offset', '#e0a3ff', 16, j => R.imm2[j] & ((1 << I.obits) - 1), 'the LUT offset now']); pinLanes(); dacLanes(); ticks(); break;
      case 'rf': cmd(); reads(); if (!(I.e && I.bits <= 8)) L.push(['bus', 'sample', '#e0a3ff', 16, j => R.imm2[j] & (I.bits >= 32 ? 0xFFFFFFFF : (1 << I.bits) - 1), 'the sample going out']); pinLanes(); dacLanes(); ticks(); break;
      case 'rgb': cmd(); reads(); L.push(['color', 'pixels', '#fff', 26, j => I.e ? pixWord(R.oLo[j], R.oHi[j], I.port) : R.dac[j] >>> 0, 'each pixel\'s colour, oldest at the left: a scan line']);
        for (const [i, nm, col] of [[24, 'R', '#ff6b7d'], [16, 'G', '#7ce38b'], [8, 'B', '#4fb3ff']]) L.push(['ana', nm, col, 24, j => ((I.e ? pixWord(R.oLo[j], R.oHi[j], I.port) : R.dac[j]) >>> i) & 255, nm + ' level']);
        ticks(); break;
      case 'wf': cmd();
        if (I.bits <= 8 && I.ins.length && !I.d.wf_scp) I.ins.forEach((p, i) => L.push(['dig', 'P' + p, '#5ee0e6', 11, j => (R.imm2[j] >>> i) & 1, `P${p} as sampled`]));
        // (a scope / ADC mode: each part of the sample on its own row - a scope byte as a level 0..255, as a scope
        // draws it; the pins as a number - not the 32-bit DAC register, whose upper bits are other pins)
        else if (I.d.wf_scp) for (const f of wfFields(v, I)) {
          if (f.kind === 'scp') L.push(['ana', f.label + ' scp', ['#5ee0e6', '#7ce38b', '#f5d742', '#f07ad8'][f.j & 3], 26, j => (R.imm2[j] >>> f.lo) & 255, `${f.label}'s scope byte as sampled, 0..255: bits ${f.hi}:${f.lo} of the sample`]);
          else L.push(['bus', f.label.replace(/P/g, ''), '#e0a3ff', 16, j => R.imm2[j] & (f.n >= 32 ? 0xFFFFFFFF : (1 << f.n) - 1), `pins ${f.label} as sampled: bits ${f.hi}:${f.lo} of the sample`, 0, a => hex(a, f.n / 4)]);
        }
        else L.push(['bus', 'pins', '#5ee0e6', 16, j => I.bits >= 32 ? R.imm2[j] >>> 0 : R.imm2[j] & ((1 << I.bits) - 1), 'the pins as sampled']);
        L.push(['tick', 'rollover', '#4fb3ff', 10, j => (R.f_or[j] >>> 19) & 1, 'a tick each rollover of the NCO: a sample is taken']); if (I.e) L.push(['tick', 'hub write', '#ffd1a1', 10, j => (R.f_or[j] >>> 13) & 3 ? 1 : 0, 'the streamer writes hub RAM through the FIFO (WRFAST)']); dacLanes(); break;
      case 'dds': cmd(); L.push(['saw', 'phase', '#5ee0e6', 30, j => R.nco[j] >>> 0, 'the NCO: its top bits address the LUT every clock']); dacLanes(); break;
    }
    return L;
  }
  // (slow motion: Speed 1/10k or slower, where the worker sends a view every frame)
  const isSlow = () => { const s = typeof document !== 'undefined' && document.getElementById('vp2-speed'); return !!s && +s.value <= 0.0001; };
  function makeWin(k, { send, save, watch, Z }, cog0, span0, mode0) {
    let el = null, cog = cog0, view = null, msg = null, span = span0, hoverX = -1, hoverY = -1, mode = mode0 === 'detail' ? 'detail' : 'scene', sx = -1, sy = -1, lanes = [];
    const self = { k, at: 0 };
    const isOpen = () => !!el && !el.hidden;
    const front = () => { self.at = window.spin2front(el); };
    function open(c) {
      if (c >= 0 && c <= 7) cog = c;
      if (!el) build();
      el.hidden = false; front(); save();
      el.querySelector('.xs-cog').value = cog;
      view = null; draw(); watch();
    }
    function build() {
      el = document.createElement('div'); el.className = 'sc-win ps-win xs-win xs-look'; el.id = k ? 'xs-win-' + (k + 1) : 'xs-win';
      el.innerHTML = `<div class="vp2-analog-head"><span class="mon-title">Streamer</span>` +
        `<span class="ps-pick">cog <input class="xs-cog" type="text" inputmode="numeric" spellcheck="false" autocomplete="off" value="${cog}" title="Cog 0..7 (the mouse wheel and the up / down keys step it)"><button class="xs-prev" title="Previous cog">◀</button><button class="xs-next" title="Next cog">▶</button></span>` +
        `<span class="sc-state ps-state"></span><button class="x" title="Close">✕</button></div>` +
        `<div class="ps-mode xs-mode"></div>` +
        `<div class="xs-bar"><span class="xs-tabs"><button class="xs-vs" data-v="scene" title="A picture of what this mode does: where the samples come from, where they go, and only the rows that matter">Scene</button><button class="xs-vd" data-v="detail" title="Every register of cog_xfr.sv, every row, the 64 pins, the mode in words">Details</button></span>` +
        `<span>the last <select class="xs-span" title="How many clocks the rows show">${SPANS.map(n => `<option value="${n}">${n.toLocaleString()}</option>`).join('')}</select> clocks</span>` +
        `<label class="xs-spl" title="The Virtual P2's Speed (the same as the bar's). Slow motion, 1/10k and slower: the window updates every frame and its rows scroll clock by clock while it runs (at 200 MHz: 1/1M = 200 clocks a second, 1/10M = 20)">speed <select class="xs-speed"></select></label><span class="ps-hv"></span></div>` +
        `<div class="xs-scene"><div class="xs-cap"></div><div class="xs-flow"></div><canvas class="ps-cv xs-scv" height="10"></canvas><div class="xs-queue"></div></div>` +
        `<div class="xs-detail"><div class="ps-cfg dim xs-cmd"></div><div class="ps-wave"><canvas class="ps-cv xs-cv" height="10"></canvas></div>` +
        `<div class="xs-pins"></div><table class="ps-tab xs-tab"></table><div class="xs-why"></div><div class="xs-log dim"></div></div><div class="ps-foot dim"></div>`;
      el.style.top = (130 + 28 * (k % 12)) + 'px'; el.style.right = (110 + 28 * (k % 12)) + 'px';
      document.body.append(el);
      const q = s => el.querySelector(s);
      q('.x').onclick = () => { el.hidden = true; watch(); };
      const setCog = (v, typing) => { if (!(v >= 0 && v <= 7)) return; cog = v | 0; if (!typing) q('.xs-cog').value = cog; save(); view = null; draw(); watch(); };
      // (v260-pre33: left with a number that took no effect, the field says again which cog is shown; lane 4, K: $7, 0x7 and %111 are read too)
      vfix = STL.values(el, { cog: () => cog, redraw: () => draw() });      // (lane 4: a row's value flips hex / decimal on a click and has the value's menu)
      STL.numField(q('.xs-cog'), { lo: 0, hi: 7, what: 'A cog', set: setCog, cur: () => cog });
      q('.xs-prev').onclick = () => setCog((cog + 7) % 8);
      q('.xs-next').onclick = () => setCog((cog + 1) % 8);
      q('.xs-cog').addEventListener('wheel', e => { e.preventDefault(); if (e.deltaY) setCog((cog + (e.deltaY < 0 ? 1 : 7)) % 8); }, { passive: false });
      q('.xs-span').value = span;
      q('.xs-span').onchange = e => { span = +e.target.value; save(); watch(); };
      el.addEventListener('click', e => { const b = e.target.closest('[data-pin]'); if (b && window.spin2pinstate) window.spin2pinstate.open(+b.dataset.pin); const k = e.target.closest('[data-csc]'); if (k && window.spin2csc) window.spin2csc.open(+k.dataset.csc); });
      const cv = q('.xs-cv');
      cv.addEventListener('mousemove', e => { const r = cv.getBoundingClientRect(); hoverX = e.clientX - r.left; hoverY = e.clientY - r.top; drawWave(); });
      cv.addEventListener('mouseleave', () => { hoverX = -1; drawWave(); });
      // (the scroll wheel over the rows steps the span: forward = zoom in, fewer clocks - v212)
      const wheel = e => { if (!e.deltaY) return; e.preventDefault(); const s = q('.xs-span'), i = Math.max(0, Math.min(SPANS.length - 1, SPANS.indexOf(span) + (e.deltaY < 0 ? -1 : 1))); if (SPANS[i] !== span) { s.value = SPANS[i]; s.dispatchEvent(new Event('change')); } };
      cv.addEventListener('wheel', wheel, { passive: false });
      const scv = q('.xs-scv');
      scv.addEventListener('wheel', wheel, { passive: false });
      scv.addEventListener('mousemove', e => { const r = scv.getBoundingClientRect(); sx = e.clientX - r.left; sy = e.clientY - r.top; drawScene(); });
      scv.addEventListener('mouseleave', () => { sx = -1; drawScene(); });
      for (const b of el.querySelectorAll('.xs-tabs button')) b.onclick = () => { mode = b.dataset.v; save(); showMode(); draw(); };
      // the speed: a copy of the bar's Speed (#vp2-speed), the two kept in step
      const sp = document.getElementById('vp2-speed'), xs = q('.xs-speed');
      if (sp) {
        xs.innerHTML = [...sp.options].map(o => `<option value="${o.value}">${esc(o.text)}</option>`).join('');
        xs.onchange = () => { sp.value = xs.value; sp.dispatchEvent(new Event('change')); };
        sp.addEventListener('change', showSlow);
      } else q('.xs-spl').hidden = true;
      showSlow();
      showMode();
      const head = q('.vp2-analog-head'); let dx = 0, dy = 0, mv = false;
      el.addEventListener('mousedown', () => front());
      head.addEventListener('mousedown', e => { if (e.button || e.target.closest('button, input, select, textarea, label, a')) return; const r = el.getBoundingClientRect(); mv = true; dx = e.clientX - r.left; dy = e.clientY - r.top; e.preventDefault(); });
      window.addEventListener('mousemove', e => { if (!mv) return; el.style.left = Math.max(60 - el.offsetWidth, Math.min(window.innerWidth - 60, e.clientX - dx)) + 'px'; el.style.top = Math.max(0, Math.min(window.innerHeight - 40, e.clientY - dy)) + 'px'; el.style.right = 'auto'; });
      window.addEventListener('mouseup', () => { mv = false; });
    }
    // (the window's speed follows the bar's; lit in slow motion)
    function showSlow() { const sp = document.getElementById('vp2-speed'), xs = el && el.querySelector('.xs-speed'); if (!xs || !sp) return; xs.value = sp.value; xs.classList.toggle('on', isSlow()); }
    function showMode() {
      el.querySelector('.xs-scene').hidden = mode !== 'scene'; el.querySelector('.xs-detail').hidden = mode !== 'detail';
      for (const b of el.querySelectorAll('.xs-tabs button')) b.classList.toggle('on', b.dataset.v === mode);
    }
    function take(m) { if (!m.view || m.cog !== cog || (m.span !== undefined && m.span !== span) || !isOpen()) return; msg = m; view = m.view; draw(); }
    function afterLoad() { view = null; if (isOpen()) { draw(); watch(); } }
    // which pins the streamer drives / reads, and its DAC pins
    function pinUse(v) {
      const r = v.regs, mod = r.mod, nm = v.modeName, top = mod >>> 12, port = ((mod >>> 4) & 7) * 8, out = new Map();
      const add = (p, k) => { p &= 63; out.set(p, (out.get(p) || '') + k); };
      const bits = /_1p|_1b$/.test(nm) ? 1 : /_2p|_2b$/.test(nm) ? 2 : /_4p|_4b$/.test(nm) ? 4 : /_8p|_8b$|_1a$/.test(nm) ? 8 : /_16p|_2a$/.test(nm) ? 16 : 32;
      if (top < 12 && (mod & 128)) {
        if (v.hdmi) for (let i = 0; i < 8; i++) add(port + i, 'o');
        else if (/rgb|luma/.test(nm)) for (let i = 8; i < 32; i++) add(port + i, 'o');
        else if (bits < 8 && !/lut/.test(nm)) { const sh = ((mod & 8) && bits <= 4 ? 4 : 0) + ((mod & 4) && bits <= 2 ? 2 : 0) + ((mod & 2) && bits === 1 ? 1 : 0); for (let i = 0; i < bits; i++) add(port + sh + i, 'o'); }
        else for (let i = 0; i < (/lut/.test(nm) ? 32 : bits); i++) add(port + i, 'o');
      } else if (nm === 'm_dds') { const ena = (r.imm >>> 12) & 15, b = port + ((mod >>> 3) & 1) * 4; for (let j = 0; j < 4; j++) if ((ena >>> j) & 1) add(b + j, 'i'); }
      else if (top >= 12) {
        if (bits < 8) { const off = bits === 1 ? (mod >>> 1) & 7 : bits === 2 ? ((mod >>> 2) & 3) * 2 : ((mod >>> 3) & 1) * 4; for (let i = 0; i < bits; i++) add(port + off + i, 'i'); }
        else if (!/_[124]a$/.test(nm)) for (let i = 0; i < (/8p1a/.test(nm) ? 8 : /16p2a/.test(nm) ? 16 : bits); i++) add(port + i, 'i');
      }
      for (const p of v.dacPins || []) add(p, 'd');
      return out;
    }
    let vfix = null;
    function draw() {
      if (!isOpen()) return;
      const q = s => el.querySelector(s), v = view, stb = q('.ps-state');
      if (!v || v.error) {
        STL.text(stb, v && v.error ? 'error' : 'no run'); STL.cls(stb, 'sc-state ps-state');
        STL.text(q('.xs-mode'), v && v.error ? `cog ${cog}: ${v.error}` : `cog ${cog}: run a program in the Virtual P2 to see its streamer.`);
        for (const c of ['.xs-cmd', '.xs-tab', '.xs-pins', '.xs-why', '.xs-log', '.ps-foot', '.ps-hv', '.xs-cap', '.xs-flow', '.xs-queue']) STL.put(q(c), '');
        STL.hide(q('.ps-wave'), true); STL.hide(q('.xs-scv'), true); return;
      }
      STL.hide(q('.ps-wave'), false);      // (lane 4: the scene's canvas is shown by drawScene when it has rows - shown here and hidden there, it was switched twice at every report of an idle streamer)
      STL.text(stb, msg.running ? 'live' : v.exact ? 'exact' : 'synced');
      STL.cls(stb, 'sc-state ps-state ' + (msg.running ? 'live' : 'paused'));
      const r = v.regs, mod = r.mod, act = r.act & 1;
      const D = ((mod << 16) | 0) >>> 0;
      STL.put(q('.xs-mode'), `<b>cog ${v.cog}</b> <span class="ps-m">${esc(v.modeName)}</span> ` + (act ? `<span class="xs-on">running</span>` : `<span class="xs-off">idle</span>`) +
        (r.buff_xfull ? ` <span class="ps-rst" title="buff_xfull: a command waits in the buffer">buffer full</span>` : '') + (v.hdmi ? ' <span class="dim">(HDMI on, SETCMOD)</span>' : ''), true);
      const dd = r.buff_d >>> 0;
      STL.put(q('.xs-cmd'), `mod = ${hex(mod, 4)} = ${bin(mod >>> 12, 4)}_${bin((mod >>> 8) & 15, 4).slice(1)}_${bin((mod >>> 4) & 15, 4).slice(1)}_${bin(mod & 15, 4).slice(1)} (mode, dddd, ${mod >>> 12 >= 12 ? 'wppp' : 'eppp'}, the low nibble), imm = ${hex(r.imm)}, cnt = ${r.cnt === 0xFFFF ? '$FFFF' : r.cnt}; ` +
        `buffer: ${r.buff_xfull ? (r.buff_xmode ? 'XZERO' : 'XCONT') + ' D = ' + hex(dd) + ', S = ' + hex(r.buff_s) : 'empty'}${r.buff_xinit ? ' (an XINIT starting)' : ''}. ` +
        `frq = ${hex(r.frq)}${r.buff_xfreq ? ' (SETQ: the buffered command sets frq)' : ''}.`, true);
      void D;
      // the pin strip: 64 cells, o = driven, i = read, d = a DAC channel pin; a click opens its Smart pin window
      const use = pinUse(v);
      let strip = '<div class="xs-strip">';
      for (let row = 0; row < 2; row++) {
        strip += '<div class="xs-srow">';
        for (let i = 0; i < 32; i++) {
          const p = row * 32 + i, u = use.get(p) || '', on = p < 32 ? (v.regs.outpLo >>> p) & 1 : (v.regs.outpHi >>> (p - 32)) & 1;
          const t = `P${p}` + (u.includes('o') ? ': the streamer drives it (outp ' + on + ')' : '') + (u.includes('i') ? ': the streamer reads it' : '') + (u.includes('d') ? `: DAC channel X${p & 3} (DAC mode, P[3:0] = cog ${v.cog})` : '') + (u ? '. Click: its Smart pin window' : '');
          strip += `<span class="xs-p${u.includes('o') ? ' o' : ''}${u.includes('i') ? ' i' : ''}${u.includes('d') ? ' d' : ''}${on ? ' on' : ''}" data-pin="${p}" title="${esc(t)}">${p}</span>`;
        }
        strip += '</div>';
      }
      strip += '</div><div class="xs-key dim"><span class="xs-p o">o</span> driven <span class="xs-p o on">1</span> outp high <span class="xs-p i">i</span> read <span class="xs-p d">d</span> a DAC channel\'s pin</div>';
      STL.put(q('.xs-pins'), strip, true);
      // the registers, by cog_xfr.sv's names
      const dac = r.dac >>> 0, R = [
        ['mod', 16, hex(mod, 4), 'the running command\'s D[31:16]: mode, dddd (DAC channels), e / w + ppp (port), the mode\'s low bits'],
        ['imm', 32, hex(r.imm), 'the running command\'s S: the data (imm modes), the LUT base (RFLONG→LUT), the colour (LUMA8), or the DDS / Goertzel settings'],
        ['cnt', 16, r.cnt === 0xFFFF ? '$FFFF (forever)' : String(r.cnt), 'samples left; the command ends on the rollover with cnt = 1'],
        ['frq', 32, hex(r.frq), 'the NCO frequency (SETXFRQ, or SETQ before XINIT / XZERO / XCONT)'],
        ['nco', 32, hex(r.nco), 'the NCO: {0, nco[30:0]} + frq each clock while active; nco[31] = rollover'],
        ['act', 2, bin(r.act, 2), 'act[0]: running; act[1]: running a clock ago (its fall updates the DACs once more)'],
        ['ini / tic / rol', 3, `${r.ini} / ${r.tic} / ${r.rol}`, 'ini: a command started last clock; tic: a sample this clock (a start or a rollover); rol: the rollover event (XRO)'],
        ['nth', 6, bin(r.nth, 6), 'when to get / put in the bit modes: counts up by the group size, nth[5] = a new byte / long'],
        ['buff_xinit / buff_xfull / buff_xmode', 3, `${r.buff_xinit} / ${r.buff_xfull} / ${r.buff_xmode}`, 'the one-command buffer: an XINIT this clock / an XZERO or XCONT waiting / it is an XZERO'],
        ['buff_d / buff_s / buff_q', 96, `${hex(r.buff_d)} ${hex(r.buff_s)} ${hex(r.buff_q)}`, 'the buffered command\'s D, S and Q (Q: its frq with SETQ, buff_xfreq)'],
        ['imm2', 32, hex(r.imm2), 'the sample on its way out (shifted down a group each sample)'],
        ['get_q / lut_q', 64, `${hex(r.get_q)} ${hex(r.lut_q)}`, 'the FIFO\'s last data (hub RAM), the LUT\'s last read (now: the LUT as it is)'],
        ['wfb', 8, hex(r.wfb, 2), 'the WFBYTE bit modes\' byte being gathered from the pins'],
        ['datm / datz / dacm / dacz', 0, `${r.datm} / ${bin(r.datz, 5)} / ${bin(r.dacm, 4)} / ${bin(r.dacz, 2)}`, 'the DAC side: LUT data or imm2; the data size mask; the dddd channel map; the DAC size (8 / 4 / 2 / 1 bit)'],
        ['dac', 32, `${hex(dac)}  X3..X0 = ${[3, 2, 1, 0].map(i => (dac >>> (8 * i)) & 255).join(' ')}`, 'the four DAC channel bytes'],
        ['setdacv', 32, hex(r.setdacv), 'SETDACS\'s value: the channels the mode doesn\'t use (dddd \'-\')'],
        ['pinv / pinu / pinshl / pinrol', 0, `${r.pinv} / ${r.pinu} / ${r.pinshl} / ${r.pinrol}`, 'pin output valid / updated this clock / the group\'s shift in the port / the port (x 8 pins)'],
        ['outp', 64, `${hex(r.outpHi)}${hex(r.outpLo).slice(1)}`, 'the 64 pin outputs (P63..P0)'],
        ['dds_in / acca / accb / accx / accy', 0, `${r.dds_in} / ${r.acca} / ${r.accb} / ${r.accx} / ${r.accy}`, 'Goertzel: the inputs\' sum (-4..4), the products, and the X / Y sums GETXACC reads'],
      ];
      STL.put(q('.xs-tab'), `<tr><th>cog_xfr.sv</th><th>value</th><th>what it is</th></tr>` + R.map(([n, , val, w]) => `<tr><td class="ps-n" style="--c:#8fc3ff">${esc(n)}</td><td class="ps-v">${esc(val)}</td><td class="ps-w">${esc(w)}</td></tr>`).join(''), true, vfix);
      STL.put(q('.xs-why'), explain(v), true);
      STL.put(q('.xs-log'), v.cmds.length ? 'The cog\'s last streamer instructions: ' + v.cmds.slice(-8).map(c => `${KIND[c.kind]} ${c.kind <= 3 ? hex(c.D) + ', ' + hex(c.S) : c.kind <= 5 ? hex(c.D) : ''}${c.xfreq ? ' (SETQ ' + hex(c.Q) + ')' : ''} @${c.t.toLocaleString()}${c.stall ? ' (stalled ' + c.stall + ')' : ''}`).join(' · ') : 'This cog hasn\'t given its streamer an instruction yet.', true);
      drawWave();
      // the scene
      const I = sceneInfo(v, pinUse);
      STL.put(q('.xs-cap'), `<b>${FAM_TITLE[I.fam]}</b>${I.fam === 'idle' ? '' : ' · ' + esc(caption(v, I))}`, true);
      STL.put(q('.xs-flow'), flowHtml(v, I), true);
      STL.put(q('.xs-queue'), queueHtml(v, I), true);
      lanes = sceneLanes(v, I);
      drawScene();
      STL.put(q('.ps-foot'), `clock ${v.t.toLocaleString()}. ` + (v.exact ? `Replayed register by register (cog_xfr.sv) from clock ${v.from.toLocaleString()}${v.how === 'xinit' ? ' (an XINIT)' : ''}.`
        : v.how === 'seeded' ? `Replayed from clock ${v.from.toLocaleString()}, a command's first clock, its NCO and count set from the simulator's.` : `Replayed from clock ${v.from.toLocaleString()} from reset: approximate until the next command starts.`) +
        (v.data ? '' : ' Hub data (RF modes) shows from when the window opened: load the program with it open to see all of it.') + ' The LUT is read as it is now; the HDMI encoder isn\'t replayed.', true);
    }
    // the rows over the last span clocks
    function drawWave() {
      if (!isOpen() || !view || !view.rows || mode !== 'detail') return;
      const q = s => el.querySelector(s), cv = q('.xs-cv'), R = view.rows, n = R.n;
      const LX = 74, GAP = 3, W = Math.max(200, cv.parentElement.clientWidth), dpr = window.devicePixelRatio || 1;
      let H = 4; for (const L of LANES) H += L[3] + GAP; H += 14;
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
      const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#0f1217'; ctx.fillRect(0, 0, W, H);
      ctx.font = '10px "Spin2Mono", monospace'; ctx.textBaseline = 'alphabetic';
      if (!n) return;
      const x1 = W - 6, cw = (x1 - LX) / n, xl = j => LX + j * cw, per = (R.to - R.from) / n;
      let step = 1; while (step * cw / per < 6) step *= 2;
      ctx.strokeStyle = '#1a1f28'; ctx.lineWidth = 1; ctx.beginPath();
      for (let c = Math.ceil(R.from / step) * step; c <= R.to; c += step) { const x = LX + (c - R.from) / per * cw; ctx.moveTo(Math.round(x) + 0.5, 2); ctx.lineTo(Math.round(x) + 0.5, H - 14); }
      ctx.stroke();
      const use = pinUse(view), outPins = [...use].filter(([, u]) => u.includes('o')).map(([p]) => p).sort((a, b) => a - b);
      const outVal = j => { let v = 0; outPins.slice(0, 32).forEach((p, i) => { v |= ((p < 32 ? R.oLo[j] >>> p : R.oHi[j] >>> (p - 32)) & 1) << i; }); return v >>> 0; };
      let y = 4; const lanesY = [];
      for (const L of LANES) {
        const [k, name, col, hh, tip] = L; lanesY.push([k, y, hh, tip]);
        ctx.fillStyle = '#9aa3b2'; ctx.textAlign = 'right'; ctx.fillText(name, LX - 6, y + (hh > 20 ? hh / 2 + 4 : hh - 2));
        if (k === 'nco') {
          const yv = v => y + hh - 1 - (v / 4294967296) * (hh - 2);
          ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.beginPath();
          for (let j = 0; j < n; j++) { const a = R.nco[j] >>> 0; if (!j) ctx.moveTo(xl(j), yv(a)); else ctx.lineTo(xl(j), yv(a)); ctx.lineTo(xl(j) + cw, yv(a)); }
          ctx.stroke(); ctx.lineWidth = 1;
          ctx.strokeStyle = '#5ee0e633'; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(LX, yv(2147483648)); ctx.lineTo(x1, yv(2147483648)); ctx.stroke(); ctx.setLineDash([]);
        } else if (k === 'xin') {
          for (let j = 0; j < n; j++) { const f = (R.f_or[j] >>> 9) & 3; if (!f) continue; ctx.fillStyle = col + (f === 1 ? 'ff' : 'aa'); ctx.fillRect(xl(j), y + 2, Math.max(1, cw - (cw > 4 ? 1 : 0)), hh - 4); if (cw >= 9) { ctx.fillStyle = '#0b0e12'; ctx.textAlign = 'center'; ctx.fillText('IZC'[f - 1], xl(j) + cw / 2, y + hh - 4); } }
          for (let j = 0; j < n; j++) if ((R.f_or[j] >>> 7) & 1) { ctx.fillStyle = '#ffffff'; ctx.fillRect(xl(j) + cw / 2 - 0.5, y, 1, 3); }   // (buff_go: taken into the buffer)
        } else if (k === 'cnt' || k === 'imm2' || k === 'outp' || k === 'dac') {
          // a bus: a box per value, its value written when it fits
          const val = j => k === 'cnt' ? R.cnt[j] : k === 'imm2' ? R.imm2[j] >>> 0 : k === 'outp' ? outVal(j) : R.dac[j] >>> 0;
          const txt = v => k === 'cnt' ? (v === 0xFFFF ? '$FFFF' : String(v)) : k === 'outp' ? (outPins.length <= 8 ? bin(v, outPins.length || 1).slice(1) : hex(v, Math.ceil(Math.min(32, outPins.length) / 4))) : hex(v);
          ctx.strokeStyle = col; ctx.lineWidth = 1;
          let j0 = 0;
          for (let j = 1; j <= n; j++) {
            if (j < n && val(j) === val(j0)) continue;
            const a = xl(j0), b = xl(j), v0 = val(j0);
            ctx.beginPath(); ctx.moveTo(a + 1.5, y + 1); ctx.lineTo(b - 1.5, y + 1); ctx.lineTo(b, y + hh / 2); ctx.lineTo(b - 1.5, y + hh - 1); ctx.lineTo(a + 1.5, y + hh - 1); ctx.lineTo(a, y + hh / 2); ctx.closePath();
            ctx.strokeStyle = v0 ? col : col + '55'; ctx.stroke();
            const t = txt(v0); ctx.textAlign = 'center'; ctx.fillStyle = v0 ? col : col + '88';
            if (ctx.measureText(t).width + 4 < b - a) ctx.fillText(t, (a + b) / 2, y + hh - 4);
            j0 = j;
          }
        } else {
          // a flag (f<bit>) or a 2-bit strobe (get / put): high where any clock in the column has it
          const bit = k === 'get' ? 11 : k === 'put' ? 13 : +k.slice(1), two = k === 'get' || k === 'put';
          ctx.strokeStyle = col; ctx.fillStyle = col + '44'; ctx.lineWidth = 1.3; ctx.beginPath(); let prev = null;
          const yv = v => v ? y + 1.5 : y + hh - 1.5;
          for (let j = 0; j < n; j++) {
            const o = two ? ((R.f_or[j] >>> bit) & 3 ? 1 : 0) : (R.f_or[j] >>> bit) & 1, a = two ? ((R.f_and[j] >>> bit) & 3 ? 1 : 0) : (R.f_and[j] >>> bit) & 1;
            if (o !== a) ctx.fillRect(xl(j), y + 1.5, Math.max(1, cw), hh - 3);
            const lv = o;
            if (prev === null) ctx.moveTo(xl(j), yv(lv)); else if (prev !== lv) { ctx.lineTo(xl(j), yv(prev)); ctx.lineTo(xl(j), yv(lv)); }
            prev = lv; ctx.lineTo(xl(j) + cw, yv(lv));
          }
          ctx.stroke(); ctx.lineWidth = 1;
        }
        y += hh + GAP;
      }
      ctx.fillStyle = '#6b7280'; ctx.textAlign = 'left'; ctx.fillText('−' + Math.round(R.to - R.from).toLocaleString(), LX, H - 3);
      ctx.textAlign = 'right'; ctx.fillText('clock ' + Math.round(R.to).toLocaleString(), x1, H - 3);
      ctx.textAlign = 'center'; ctx.fillText(step === 1 ? 'a line a clock' : 'a line every ' + step + ' clocks', (LX + x1) / 2, H - 3);
      const hv = q('.ps-hv');
      if (hoverX >= LX && hoverX < x1) {
        const j = Math.min(n - 1, Math.floor((hoverX - LX) / cw)), ca = Math.ceil(R.from + j * per), cb = Math.max(ca, Math.ceil(R.from + (j + 1) * per) - 1), f = R.f_or[j];
        ctx.strokeStyle = '#ffffff40'; ctx.beginPath(); ctx.moveTo(xl(j) + cw / 2, 2); ctx.lineTo(xl(j) + cw / 2, H - 14); ctx.stroke();
        const xi = (f >>> 9) & 3;
        STL.text(hv, (ca === cb ? 'clock ' + ca : 'clocks ' + ca + '..' + cb) + ':' + (xi ? ' ' + KIND[xi] : '') + '  nco ' + hex(R.nco[j]) + '  cnt ' + R.cnt[j] + '  act ' + (f & 1) + (f >>> 4 & 1 ? '  buff_xfull' : '') + ((f >>> 11) & 3 ? '  get' : '') + ((f >>> 13) & 3 ? '  put' : '') + '  imm2 ' + hex(R.imm2[j]) + '  outp ' + hex(outVal(j)) + '  dac ' + hex(R.dac[j]));
      } else STL.text(hv, 'hover for values');
      let tip = '';
      if (hoverX >= 0 && hoverX < LX) for (const [, ly, lh, t] of lanesY) if (hoverY >= ly && hoverY < ly + lh + GAP) tip = t;
      if (cv.title !== tip) cv.title = tip;
    }
    // the scene's rows: only what this kind of mode needs, the DACs as levels, the pins as logic
    function drawScene() {
      if (!isOpen() || mode !== 'scene') return;
      const q = s => el.querySelector(s), cv = q('.xs-scv');
      // (no rows yet, or idle: no picture, not the last run's left on the canvas)
      if (!view || !view.rows || !lanes.length) { STL.hide(cv, true); STL.text(q('.ps-hv'), ''); return; }
      const o = drawLanes(cv, lanes, view.rows, sx, sy);
      STL.text(q('.ps-hv'), o.hv);
      if (cv.title !== o.tip) cv.title = o.tip;
    }
    return Object.assign(self, { open, front, take, afterLoad, isOpen, cog: () => cog, span: () => span, mode: () => mode, view: () => view, el: () => el });
  }
  // a Scene's rows (shared with the Smart pin window, src/pinstate.js): lanes [kind, label, colour, height, value(j), tip,
  // top (ana: the full-scale value, else 255)], R { n, from, to } the columns' clocks, (sx, sy) the mouse over the canvas.
  // Kinds: dig (a logic level), ana / saw (a level filled under), tick (a mark where set), cmd (I / Z / C), color, bus
  // (a box per value). Returns the hover text and the row's tip under the mouse. A value of null leaves that column empty
  function drawLanes(cv, lanes, R, sx, sy) {
      const n = R.n;
      const LX = 64, GAP = 4, W = Math.max(200, cv.parentElement.clientWidth), dpr = window.devicePixelRatio || 1;
      STL.hide(cv, false);
      let H = 4; for (const L of lanes) H += L[3] + GAP; H += 14;
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
      const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#0f1217'; ctx.fillRect(0, 0, W, H);
      ctx.font = '10px "Spin2Mono", monospace';
      if (!n) return { hv: '', tip: '' };
      const x1 = W - 6, cw = (x1 - LX) / n, xl = j => LX + j * cw, per = (R.to - R.from) / n;
      let y = 4; const ys = [];
      for (const L of lanes) {
        const [kind, name, col, hh, val] = L; ys.push([y, hh, L]);
        ctx.fillStyle = '#9aa3b2'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillText(name, LX - 6, y + hh / 2);
        ctx.fillStyle = '#151a22'; ctx.fillRect(LX, y, x1 - LX, hh);
        if (kind === 'dig') {
          ctx.strokeStyle = col; ctx.lineWidth = 1.3; ctx.beginPath(); let p = null;
          const yv = b => b ? y + 1.5 : y + hh - 1.5;
          for (let j = 0; j < n; j++) { const b = val(j); if (b === null) { p = null; continue; } if (p === null) ctx.moveTo(xl(j), yv(b)); else if (p !== b) ctx.lineTo(xl(j), yv(b)); ctx.lineTo(xl(j) + cw, yv(b)); p = b; }
          ctx.stroke(); ctx.lineWidth = 1;
        } else if (kind === 'ana' || kind === 'saw') {
          const top = L[6] || (kind === 'saw' ? 4294967296 : 255), yv = a => y + hh - 1 - Math.max(0, Math.min(1, a / top)) * (hh - 2);
          const runs = []; let r0 = -1;   // (the columns with values, a run at a time)
          for (let j = 0; j <= n; j++) { const has = j < n && val(j) !== null; if (has && r0 < 0) r0 = j; else if (!has && r0 >= 0) { runs.push([r0, j]); r0 = -1; } }
          for (const [ja, jb] of runs) {
            ctx.fillStyle = col + '22'; ctx.beginPath(); ctx.moveTo(xl(ja), y + hh);
            for (let j = ja; j < jb; j++) { const a = val(j); ctx.lineTo(xl(j), yv(a)); ctx.lineTo(xl(j) + cw, yv(a)); }
            ctx.lineTo(xl(jb), y + hh); ctx.closePath(); ctx.fill();
            ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.beginPath();
            for (let j = ja; j < jb; j++) { const a = val(j); if (j === ja) ctx.moveTo(xl(j), yv(a)); else ctx.lineTo(xl(j), yv(a)); ctx.lineTo(xl(j) + cw, yv(a)); }
            ctx.stroke(); ctx.lineWidth = 1;
          }
        } else if (kind === 'env') {
          // a level that swings within a column: the band from its lowest to its highest ([lo, hi]), one line where equal
          const top = L[6] || 255, yv = a => y + hh - 1 - Math.max(0, Math.min(1, a / top)) * (hh - 2);
          ctx.fillStyle = col + '55'; ctx.strokeStyle = col; ctx.lineWidth = 1.2;
          let p = null;
          for (let j = 0; j < n; j++) {
            const a = val(j); if (!a) { p = null; continue; }
            const yl = yv(a[0]), yh = yv(a[1]);
            if (yl - yh > 0.5) ctx.fillRect(xl(j), yh, cw + 0.3, yl - yh);
            ctx.beginPath();
            if (p) { ctx.moveTo(xl(j), yv(p[1])); ctx.lineTo(xl(j), yh); } else ctx.moveTo(xl(j), yh);
            ctx.lineTo(xl(j) + cw, yh);
            if (yl - yh > 0.5) { if (p) { ctx.moveTo(xl(j), yv(p[0])); ctx.lineTo(xl(j), yl); } else ctx.moveTo(xl(j), yl); ctx.lineTo(xl(j) + cw, yl); }
            ctx.stroke(); p = a;
          }
          ctx.lineWidth = 1;
        } else if (kind === 'tick') {
          ctx.fillStyle = col;
          for (let j = 0; j < n; j++) if (val(j)) ctx.fillRect(xl(j), y + 1, Math.max(1, cw - (cw > 3 ? 1 : 0)), hh - 2);
        } else if (kind === 'cmd') {
          for (let j = 0; j < n; j++) { const f = val(j); if (!f) continue; ctx.fillStyle = col; ctx.fillRect(xl(j), y + 1, Math.max(1.5, cw - (cw > 4 ? 1 : 0)), hh - 2); if (cw >= 9) { ctx.fillStyle = '#0b0e12'; ctx.textAlign = 'center'; ctx.fillText('IZC'[f - 1], xl(j) + cw / 2, y + hh / 2 + 1); } }
        } else if (kind === 'color') {
          for (let j = 0; j < n; j++) { const [r0, g0, b0] = rgbOf(val(j)); ctx.fillStyle = `rgb(${r0},${g0},${b0})`; ctx.fillRect(xl(j), y, cw + 0.5, hh); }
        } else if (kind === 'bus') {
          let j0 = 0;
          for (let j = 1; j <= n; j++) {
            if (j < n && val(j) === val(j0)) continue;
            const a = xl(j0), b = xl(j), v0 = val(j0);
            if (v0 !== null) {
              ctx.beginPath(); ctx.moveTo(a + 1.5, y + 1); ctx.lineTo(b - 1.5, y + 1); ctx.lineTo(b, y + hh / 2); ctx.lineTo(b - 1.5, y + hh - 1); ctx.lineTo(a + 1.5, y + hh - 1); ctx.lineTo(a, y + hh / 2); ctx.closePath();
              ctx.strokeStyle = col; ctx.stroke();
              const t = L[7] ? L[7](v0) : v0 <= 255 ? String(v0) : hex(v0); ctx.textAlign = 'center'; ctx.fillStyle = col;
              if (ctx.measureText(t).width + 4 < b - a) ctx.fillText(t, (a + b) / 2, y + hh / 2 + 1);
            }
            j0 = j;
          }
        }
        y += hh + GAP;
      }
      ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#6b7280'; ctx.textAlign = 'left'; ctx.fillText('−' + Math.round(R.to - R.from).toLocaleString() + ' clocks', LX, H - 3);
      ctx.textAlign = 'right'; ctx.fillText('now: clock ' + Math.round(R.to).toLocaleString(), x1, H - 3);
      let hv = 'hover for values';
      if (sx >= LX && sx < x1) {
        const j = Math.min(n - 1, Math.floor((sx - LX) / cw)), ca = Math.ceil(R.from + j * per), cb = Math.max(ca, Math.ceil(R.from + (j + 1) * per) - 1);
        ctx.strokeStyle = '#ffffff50'; ctx.beginPath(); ctx.moveTo(xl(j) + cw / 2, 2); ctx.lineTo(xl(j) + cw / 2, H - 14); ctx.stroke();
        const parts = lanes.filter(L => L[0] !== 'tick' && L[0] !== 'cmd').map(L => { const x = L[4](j); return L[1] + ' ' + (x === null ? '–' : L[7] ? L[7](x) : L[0] === 'color' ? rgbOf(x).join(',') : L[0] === 'saw' ? hex(x) : L[0] === 'bus' && x > 255 ? hex(x) : x); });
        const tk = lanes.filter(L => L[0] === 'tick' && L[4](j)).map(L => L[1]);
        hv = (ca === cb ? 'clock ' + ca : 'clocks ' + ca + '..' + cb) + ': ' + parts.join('  ') + (tk.length ? '  [' + tk.join(', ') + ']' : '');
      }
      let tip = '';
      if (sx >= 0 && sx < LX) for (const [ly, lh, L] of ys) if (sy >= ly && sy < ly + lh + GAP) tip = L[5];
      return { hv, tip };
  }
  return { create, scene: { box, arrow, groupStrip, drawLanes, fmtHz, pinRange, SPANS, isSlow } };
})();
if (typeof window !== 'undefined') window.XfrWin = XfrWin;
