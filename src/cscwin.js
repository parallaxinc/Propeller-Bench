// ─────────────────────────────────────────────────────────────────────────────
//  Colorspace Converter window (titled "Colour converter" before v242; its button, "Colorspace...", was "Converter..."): one cog's colour-space converter (cog_csc.sv, cog_csc_mod.sv), the block between the cog's
//  four DAC channels and the pins: SETCMOD picks its mode, SETCY / SETCI / SETCQ are the matrix rows and offsets,
//  SETCFRQ the carrier. The worker replays it clock by clock (p2.cscView): dac_in from the streamer's replay (or
//  SETDACS), the settings from the cog's converter instructions, the pipeline register by register.
//  Like the Streamer window it opens on its Scene: the channel bytes in -> the matrix -> the carrier (composite /
//  S-video) -> the levels out to the pins, with only the rows that mode needs; Details has every register.
//  The Streamer Scene's "colour converter" stage opens it (window.spin2csc.open(cog)).
// ─────────────────────────────────────────────────────────────────────────────
const CscWin = (() => {
  // (lane 4, the flicker sweep) a part is written only when it would say something else, and mended in place (window.spin2still, src/syswin.js)
  const STL = new Proxy({}, { get: (_, k) => window.spin2still[k] });
  const { box, arrow, drawLanes, fmtHz, pinRange, SPANS, isSlow } = XfrWin.scene;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const hex = (v, d = 8) => '$' + (v >>> 0).toString(16).toUpperCase().padStart(d, '0');
  const bin = (v, n) => '%' + (v >>> 0).toString(2).padStart(n, '0');
  const s8 = v => (v << 24) >> 24;
  const KIND = ['(cog stopped: cleared)', 'SETCMOD', 'SETCY', 'SETCI', 'SETCQ', 'SETCFRQ'];
  const MODE = ['Off', 'VGA / YPbPr', 'Composite + S-video', 'Composite'];
  const CH_COL = ['#66e0b8', '#7ce38b', '#5ee0e6', '#a99bff'];
  // what each DAC channel X0..X3 carries, by mode
  const ROLE = [['as it is', 'as it is', 'as it is', 'as it is'], ['sync', 'Q / B', 'I / G', 'Y / R'], ['luma (Y)', 'chroma (C)', 'composite', 'composite'], ['composite', 'composite', 'composite', 'composite']];
  const fmtF = x => x >= 1e6 ? (x / 1e6).toFixed(6).replace(/0+$/, '').replace(/\.$/, '') + ' MHz' : fmtHz(x);
  function create({ send }) {
    let saved = [];
    try { const s = JSON.parse(localStorage.getItem('spin2.cscwin') || 'null'); saved = s && Array.isArray(s.wins) ? s.wins : []; } catch {}
    const wins = [], Z = { z: 90 };
    const save = () => { try { localStorage.setItem('spin2.cscwin', JSON.stringify({ wins: wins.map(w => ({ cog: w.cog(), span: w.span(), mode: w.mode() })) })); } catch {} };
    const shown = () => wins.filter(w => w.isOpen());
    const watching = () => shown().map(w => ({ cog: w.cog(), span: w.span() }));
    const watch = () => send({ type: 'cscState', watch: watching() });
    const ctx = { save, watch, Z };
    const fresh = () => { let w = wins.find(x => !x.isOpen()); if (!w) { const k = wins.length, s = saved[k] || {}; w = makeWin(k, ctx, s.cog >= 0 && s.cog <= 7 ? s.cog : 0, SPANS.includes(s.span) ? s.span : 128, s.mode); wins.push(w); } return w; };
    function open(cog) {
      if (cog >= 0 && cog <= 7) { const w = shown().find(x => x.cog() === cog); if (w) { w.front(); return; } }
      const w = fresh(); w.open(cog >= 0 && cog <= 7 ? cog : w.cog());
    }
    // the bar's button: the first cog with its converter (or HDMI) on not shown yet (else cog 0), another window each click
    function openAnother(cogs) {
      const on = new Set(shown().map(w => w.cog()));
      const cs = []; if (cogs) cogs.forEach((c, i) => { if (c && c.cs) cs.push(i); });
      let c = cs.find(i => !on.has(i));
      if (c === undefined) { if (!on.size) c = cs.length ? cs[0] : 0; else { for (let i = 0; i < 8; i++) if (!on.has(i)) { c = i; break; } } }
      if (c === undefined) return;
      fresh().open(c);
    }
    const take = m => { for (const w of wins) w.take(m); };
    const afterLoad = () => { for (const w of wins) w.afterLoad(); };
    return { open, openAnother, take, afterLoad, isOpen: () => shown().length > 0, watching, wins: () => wins, view: () => { const w = shown()[0]; return w ? w.view() : null; } };
  }
  // the matrix rows: [name, instruction, value, coefficients (as the converter takes them), the 15-bit sum, its byte]
  function matrix(v) {
    const sx = (v.cmod >>> 4) & 1, co = b => sx ? s8(b) : b & 255;
    return [['Y', 'SETCY', v.cy], ['I', 'SETCI', v.ci], ['Q', 'SETCQ', v.cq]].map(([n, ins, k], i) => {
      const sum = v.sums[i], byte = (sum >>> 7) & 255;
      return { n, ins, k, c: [co(k >>> 24), co(k >>> 16), co(k >>> 8)], off: k & 255, sum, byte, val: sx && i ? s8(byte) : byte };
    });
  }
  const pinsOf = (v, ch) => v.pins.filter(x => (x.p & 3) === ch);
  const pinCell = ps => ps.length ? ps.map(x => `<a data-pin="${x.p}" title="P${x.p}: click for its Smart pin window">P${x.p}</a>`).join(' ') : '<span class="dim">no pin</span>';
  const volts = (ps, lvl) => ps.length ? ` <span class="dim">${(ps[0].fs * lvl / 255).toFixed(2)} V</span>` : '';
  const swatch = w => `<span class="xs-sw" style="background:rgb(${w >>> 24},${(w >>> 16) & 255},${(w >>> 8) & 255})"></span>`;
  // the p byte (dac_in[7:0]) in words, by mode
  function pWords(v, p) {
    if (v.mode === 1) return `sync bit p[0] = ${p & 1}` + ((v.cmod & 14) ? `, p added to ${['Y', 'I', 'Q'].filter((_, i) => (v.cmod >>> (3 - i)) & 1).join(', ')}` : '');
    if (v.mode >= 2) return p & 2 ? 'p[1] = 1: sync (luma 0)' : p & 1 ? 'p[0] = 1: blank / burst (luma = SETCI\'s offset)' : 'p[1:0] = 0: visible';
    return '';
  }
  function hdmiBox(v) {
    if (!v.hdmi) return '';
    const b = v.xfr.port, nm = v.hdmiRev ? ['R+', 'R−', 'G+', 'G−', 'B+', 'B−', 'CK+', 'CK−'] : ['CK−', 'CK+', 'B−', 'B+', 'G−', 'G+', 'R−', 'R+'];
    const pins = nm.map((n, i) => `P${(b + i) & 63} ${n}`).reverse().join(' &nbsp;');
    return `<div class="xs-box" style="flex:1 1 100%"><div class="xs-bh">HDMI encoder (SETCMOD D[8])</div><div class="xs-bb">${v.xfr.pinsOn ? pins : 'on, but the streamer isn\'t driving pins now (its mode\'s e bit)'}</div>` +
      `<div class="xs-bs dim">Separate from the converter: each streamer sample (a pixel, or raw TMDS symbols) leaves the streamer's 8 pins as TMDS, 10 bits a pixel, so the streamer runs at 1/10 of the clock${v.hdmiRev ? '; D[7] = 1: the pin order reversed' : ''}. Not replayed here: the HDMI monitor shows the picture.</div></div>`;
  }
  // the pictures across the top
  function flowHtml(v) {
    const m = v.mode, w = v.in5 >>> 0, p = w & 255, src = v.xfr.act ? `<a data-xfr="${v.cog}" title="Click: this cog's Streamer window">the streamer (${esc(v.xfr.name)})</a>` : 'SETDACS (no streamer command running)';
    if (!m) {
      const lv = [3, 2, 1, 0].map(c => `X${c} ${hex((v.out >>> (8 * c)) & 255, 2)}${volts(pinsOf(v, c), (v.out >>> (8 * c)) & 255)} ${pinCell(pinsOf(v, c))}`).join('<br>');
      return `<div class="xs-idle">The converter is off (SETCMOD D[6:5] = %00): the four DAC channel bytes from ${src} go to the pins as they are.<br><span class="dim">SETCMOD %01_x_xxx_x turns on VGA / YPbPr, %10 composite + S-video, %11 composite; SETCY / SETCI / SETCQ set the matrix, SETCFRQ the carrier.</span></div>` +
        box('DAC channels', lv, v.pins.length ? '' : 'no pin is in DAC mode for this cog yet') + hdmiBox(v);
    }
    const M = matrix(v), sx = (v.cmod >>> 4) & 1;
    const inBox = box('DAC channels in', `${swatch(w)} R ${w >>> 24} &nbsp;G ${(w >>> 16) & 255} &nbsp;B ${(w >>> 8) & 255}<br>p ${bin(p, 8)}`,
      `${pWords(v, p)}. X3 X2 X1 = R G B, X0 = p; from ${src}${v.inNow !== v.in5 ? `. In now: ${hex(v.inNow)}` : ''}`);
    const mx = `<div class="xs-box cs-wide"><div class="xs-bh">matrix (${sx ? 'signed' : 'unsigned'}, 128 = 1.0)</div><div class="xs-bb"><table class="cs-mx"><tr><th></th><th>× R</th><th>× G</th><th>× B</th><th>sum ÷ 128</th><th>offset</th></tr>` +
      M.map(r => `<tr title="${r.ins} ${hex(r.k)}: ${r.c.map(c => (c / 128).toFixed(3)).join(', ')}; the 15-bit sum ${hex(r.sum, 4)}, its bits 14:7 = ${hex(r.byte, 2)}"><td>${r.n}</td><td>${r.c[0]}</td><td>${r.c[1]}</td><td>${r.c[2]}</td><td>= ${r.val}</td><td>${m === 1 || r.n === 'Y' ? '+ ' + r.off : r.n === 'I' ? 'blank ' + r.off : 'C mid ' + r.off}</td></tr>`).join('') +
      `</table></div><div class="xs-bs dim">SETCY / SETCI / SETCQ: bits 31:8 the row, 7:0 the offset${m >= 2 ? ' (SETCI\'s: the blank level; SETCQ\'s: the chroma pin\'s mid level)' : ''}</div></div>`;
    let mid = '';
    if (m >= 2) {
      const ang = (v.phs >>> 0) / 4294967296 * 2 * Math.PI, ax = 22 + 18 * Math.cos(ang), ay = 22 - 18 * Math.sin(ang);
      const wheel = `<svg width="44" height="44" viewBox="0 0 44 44"><circle cx="22" cy="22" r="18" fill="none" stroke="#2a3140"/><line x1="22" y1="22" x2="${ax.toFixed(1)}" y2="${ay.toFixed(1)}" stroke="#5ee0e6" stroke-width="2"/></svg>`;
      const amp = v.swing ? (v.swing.c[1] - v.swing.c[0]) / 2 : 0;
      mid = arrow('I, Q') + box('carrier', `${wheel}<br>${v.cfrq ? fmtF(v.cfrq / 4294967296 * v.freq) : 'stopped'}<br>chroma ±${amp % 1 ? amp.toFixed(1) : amp}`, `SETCFRQ ${hex(v.cfrq)}: the phase steps down by it every clock; I and Q turn with it (a CORDIC, gain 1.646)`);
    }
    const rows = [3, 2, 1, 0].map(c => {
      const lvl = (v.out >>> (8 * c)) & 255, ps = pinsOf(v, c);
      const sw = m === 3 || (m === 2 && c >= 2) ? v.swing && v.swing.yc : m === 2 && c === 1 ? v.swing && v.swing.c : null;
      const how = m === 1 ? (c === 0 ? `p[0]${v.cmod & 1 ? ' inverted' : ''} → $00/$FF` : `${' QIY'[c]} + offset${(v.cmod >>> c) & 1 ? ' + p' : ''}`) : m === 2 && c === 0 ? 'luma, sync, blank' : m === 2 && c === 1 ? 'chroma + mid' : 'luma + chroma';
      return `<tr><td><span class="cs-ch" style="background:${CH_COL[c]}"></span>X${c}</td><td>${ROLE[m][c]}</td><td class="dim">${how}</td><td>${hex(lvl, 2)}${volts(ps, lvl)}</td><td>${sw && sw[0] !== sw[1] ? sw[0] + '..' + sw[1] : ''}</td><td>${pinCell(ps)}</td></tr>`;
    }).join('');
    const out = `<div class="xs-box cs-wide"><div class="xs-bh">out to</div><div class="xs-bb"><table class="xs-dt"><tr class="dim"><th>ch</th><th>carries</th><th>made of</th><th>now</th><th>${m >= 2 ? 'swing' : ''}</th><th>pins</th></tr>${rows}</table></div>` +
      `<div class="xs-bs dim">${v.pins.length ? 'pins in DAC mode following this cog (channel = pin & 3)' : 'no pin is in DAC mode for this cog yet (WRPIN P_DAC_… | P_CHANNEL, the cog in bits 11:8)'}</div></div>`;
    return inBox + arrow('× matrix') + mx + mid + arrow(m === 1 ? '+ offset' : '+ luma') + out + hdmiBox(v);
  }
  function caption(v) {
    const sx = (v.cmod >>> 4) & 1, f = v.cfrq ? fmtF(v.cfrq / 4294967296 * v.freq) : 'no';
    switch (v.mode) {
      case 0: return v.hdmi ? 'The DAC channels pass straight through; the HDMI encoder is on.' : 'The DAC channels pass straight through.';
      case 1: return `R, G, B times the matrix (${sx ? 'signed' : 'unsigned'}) plus each row's offset give X3, X2, X1; X0 is the sync bit as $00/$FF. Out 5 clocks after in.`;
      case 2: return `The matrix makes Y, I, Q; I and Q turn with the ${f} carrier into the chroma. X3, X2 = luma + chroma (composite), X1 = chroma, X0 = luma: S-video. Out 5 clocks after in.`;
      case 3: return `The matrix makes Y, I, Q; I and Q turn with the ${f} carrier into the chroma, added to the luma: composite video on all four channels. Out 5 clocks after in.`;
    }
    return '';
  }
  // now / last: the settings in force and the cog's last converter instructions
  function queueHtml(v) {
    const D = (v.hdmi << 8) | (v.hdmiRev << 7) | v.cmod, b = bin(D, 9).slice(1);
    const cmds = v.cmds.slice(-5).map(c => `${KIND[c.kind]}${c.kind ? ' ' + (c.kind === 1 ? bin(c.D, 9) : hex(c.D)) : ''} @${c.t.toLocaleString()}`).join(' · ');
    return `<div><span class="xs-qk">now</span> SETCMOD %${b[0]}_${b[1]}_${b.slice(2, 4)}_${b[4]}_${b.slice(5, 8)}_${b[8]} <span class="dim">(HDMI, reversed, mode, signed, +p to Y I Q, sync inverted)</span></div>` +
      `<div><span class="xs-qk">last</span> ${cmds || 'this cog hasn\'t set its converter up yet'}</div>`;
  }
  // the rows: [kind, label, colour, height, value(j), tip, top, format]
  const envFmt = a => a[0] === a[1] ? String(a[0]) : a[0] + '..' + a[1];
  function lanesOf(v, detail) {
    const R = v.rows, L = [], m = v.mode;
    const chEnv = c => j => [(R.lo[j] >>> (8 * c)) & 255, (R.hi[j] >>> (8 * c)) & 255];
    const pin = c => { const ps = pinsOf(v, c); return ps.length ? ' P' + ps[0].p : ''; };
    const outLane = (c, label, tip) => L.push(['env', label, CH_COL[c], 30, chEnv(c), tip, 255, envFmt]);
    if (detail) for (const [i, nm, col] of [[24, 'R in', '#ff6b7d'], [16, 'G in', '#7ce38b'], [8, 'B in', '#4fb3ff']]) L.push(['ana', nm, col, 18, j => (R.inp[j] >>> i) & 255, `dac_in[${i + 7}:${i}]: the ${nm[0]} byte going in`]);
    else L.push(['color', 'in', '#fff', 14, j => R.inp[j] >>> 0, 'the R, G, B bytes going in (X3, X2, X1), as a colour']);
    if (m || detail) L.push(['bus', 'p', '#e0a3ff', 14, j => R.inp[j] & 255, 'dac_in[7:0], X0 going in: the sync / blank bits (VGA: bit 0 = sync; composite: bit 1 = sync, bit 0 = blank / burst), or an offset byte']);
    if (detail && m) for (const [i, nm, col] of [[16, 'y', '#f5d742'], [8, 'i', '#ff9f5a'], [0, 'q', '#f07ad8']]) L.push(['ana', nm, col, 18, j => (R.yiq[j] >>> i) & 255, `${nm}: the matrix row's sum [14:7], 4 clocks after its input`]);
    if (m >= 2) L.push(['saw', 'carrier', '#5ee0e6', 22, j => R.ph[j] >>> 0, 'phs: the carrier\'s phase, stepping down by SETCFRQ every clock']);
    if (m === 3 && !detail) outLane(3, 'X3..0' + pin(3), 'composite video on all four channels: luma + chroma; the band is the chroma\'s swing within a column');
    else if (m === 2 && !detail) { outLane(3, 'X3,2' + pin(3), 'composite: luma + chroma'); outLane(1, 'X1 C' + pin(1), 'S-video chroma, around SETCQ\'s offset'); outLane(0, 'X0 Y' + pin(0), 'S-video luma, with sync and blank'); }
    else if (m === 1 && !detail) { outLane(3, 'X3' + pin(3), 'Y / R'); outLane(2, 'X2' + pin(2), 'I / G / Pb'); outLane(1, 'X1' + pin(1), 'Q / B / Pr'); L.push(['dig', 'X0' + pin(0), CH_COL[0], 12, j => (R.hi[j] & 255) ? 1 : 0, 'sync: $FF or $00']); }
    else for (const c of [3, 2, 1, 0]) outLane(c, 'X' + c + pin(c), `dac[${8 * c + 7}:${8 * c}]: channel X${c} out (${ROLE[m][c]})`);
    return L;
  }
  function explain(v) {
    const m = v.mode, sx = (v.cmod >>> 4) & 1, P = [];
    P.push(`<b>${MODE[m]}</b> (SETCMOD D[6:5] = ${bin(m, 2)}). The converter sits between the cog's four DAC channel bytes (dac_in: the streamer's DAC output, or SETDACS) and the pins in DAC mode that follow this cog. ` + (m ? 'Its output replaces all four channels, 5 clocks after the input (products, sums, two alignment registers, the output register).' : 'Off, dac_in goes straight to the pins and the converter\'s registers keep what they held.'));
    P.push(`The matrix: each of SETCY / SETCI / SETCQ holds three coefficients (bits 31:24 × R, 23:16 × G, 15:8 × B; ${sx ? 'signed, D[4] = 1: -128..127 = -1.0..+0.99' : 'unsigned, D[4] = 0: 0..255 = 0..1.99'}) and an offset (bits 7:0). Each row's sum of products is 15 bits; its bits 14:7 are the row's byte.`);
    if (m === 1) P.push(`VGA / YPbPr: X3 = Y + SETCY's offset${v.cmod & 8 ? ' + p' : ''}, X2 = I + SETCI's${v.cmod & 4 ? ' + p' : ''}, X1 = Q + SETCQ's${v.cmod & 2 ? ' + p' : ''} (D[3:1] add the p byte, dac_in[7:0], delayed 4 clocks to line up), X0 = p[0]${v.cmod & 1 ? ' inverted (D[0])' : ''} as $00/$FF: the sync. An identity matrix ($80_00_00, $00_80_00, $00_00_80) gives plain RGB.`);
    if (m >= 2) P.push(`Composite: the luma is 0 while p[1] (sync), SETCI's offset while p[0] (blank / colour burst level), else Y + SETCY's offset. The carrier's phase (phs) steps down by SETCFRQ every clock: ${v.cfrq ? fmtF(v.cfrq / 4294967296 * v.freq) : 'stopped'} at ${fmtF(v.freq)}. I and Q (the sums' bits 14:4) are rotated by the phase in a small CORDIC (gain 1.646: prescale the I / Q coefficients by 0.607); the chroma is its result. ` +
      (m === 2 ? 'X3, X2 = luma + chroma; X1 = chroma + SETCQ\'s offset (its mid level); X0 = luma.' : 'All four channels = luma + chroma.') + ' PAL drivers flip the sign of SETCQ\'s row every line.');
    if (v.hdmi) P.push(`HDMI (D[8]) is separate from the converter: the streamer's pin output goes through a TMDS encoder onto its 8 pins${v.hdmiRev ? ', in reverse order (D[7])' : ''}.`);
    P.push('Gotchas: turning the converter on starts the carrier from phase 0 and the pins first show what its registers held; a stopped or restarted cog has all of it cleared; the settings take effect the clock after their instruction.');
    return P.map(p => `<p>${p}</p>`).join('');
  }
  function makeWin(k, { save, watch, Z }, cog0, span0, mode0) {
    let el = null, cog = cog0, view = null, msg = null, span = span0, mode = mode0 === 'detail' ? 'detail' : 'scene', sx = -1, sy = -1, lanes = [];
    const self = { k };
    const isOpen = () => !!el && !el.hidden;
    const front = () => { window.spin2front(el); };
    function open(c) {
      if (c >= 0 && c <= 7) cog = c;
      if (!el) build();
      el.hidden = false; front(); save();
      el.querySelector('.xs-cog').value = cog;
      view = null; draw(); watch();
    }
    function build() {
      el = document.createElement('div'); el.className = 'sc-win ps-win xs-win xs-look cs-win'; el.id = k ? 'cs-win-' + (k + 1) : 'cs-win';
      el.innerHTML = `<div class="vp2-analog-head"><span class="mon-title">Colorspace Converter</span>` +
        `<span class="ps-pick">cog <input class="xs-cog" type="text" inputmode="numeric" spellcheck="false" autocomplete="off" value="${cog}" title="Cog 0..7 (the mouse wheel and the up / down keys step it)"><button class="xs-prev" title="Previous cog">◀</button><button class="xs-next" title="Next cog">▶</button></span>` +
        `<span class="sc-state ps-state"></span><button class="x" title="Close">✕</button></div>` +
        `<div class="ps-mode xs-mode"></div>` +
        `<div class="xs-bar"><span class="xs-tabs"><button class="xs-vs" data-v="scene" title="A picture of what the converter does now: the channel bytes in, the matrix, the carrier, the levels out to the pins">Scene</button><button class="xs-vd" data-v="detail" title="Every register of cog_csc.sv and cog_csc_mod.sv, every row, the mode in words">Details</button></span>` +
        `<span>the last <select class="xs-span" title="How many clocks the rows show">${SPANS.map(n => `<option value="${n}">${n.toLocaleString()}</option>`).join('')}</select> clocks</span>` +
        `<label class="xs-spl" title="The Virtual P2's Speed (the same as the bar's). Slow motion, 1/10k and slower: the window updates every frame while it runs">speed <select class="xs-speed"></select></label><span class="ps-hv"></span></div>` +
        `<div class="xs-scene"><div class="xs-cap"></div><div class="xs-flow"></div><canvas class="ps-cv xs-scv" height="10"></canvas><div class="xs-queue"></div></div>` +
        `<div class="xs-detail"><div class="ps-cfg dim xs-cmd"></div><div class="ps-wave"><canvas class="ps-cv xs-cv" height="10"></canvas></div>` +
        `<table class="ps-tab xs-tab"></table><div class="xs-why"></div><div class="xs-log dim"></div></div><div class="ps-foot dim"></div>`;
      el.style.top = (160 + 28 * (k % 12)) + 'px'; el.style.right = (150 + 28 * (k % 12)) + 'px';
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
      el.addEventListener('click', e => {
        const b = e.target.closest('[data-pin]'); if (b && window.spin2pinstate) window.spin2pinstate.open(+b.dataset.pin);
        const x = e.target.closest('[data-xfr]'); if (x && window.spin2xfr) window.spin2xfr.open(+x.dataset.xfr);
      });
      const wheel = e => { if (!e.deltaY) return; e.preventDefault(); const s = q('.xs-span'), i = Math.max(0, Math.min(SPANS.length - 1, SPANS.indexOf(span) + (e.deltaY < 0 ? -1 : 1))); if (SPANS[i] !== span) { s.value = SPANS[i]; s.dispatchEvent(new Event('change')); } };
      for (const cv of [q('.xs-cv'), q('.xs-scv')]) {
        cv.addEventListener('wheel', wheel, { passive: false });
        cv.addEventListener('mousemove', e => { const r = cv.getBoundingClientRect(); sx = e.clientX - r.left; sy = e.clientY - r.top; drawRows(); });
        cv.addEventListener('mouseleave', () => { sx = -1; drawRows(); });
      }
      for (const b of el.querySelectorAll('.xs-tabs button')) b.onclick = () => { mode = b.dataset.v; save(); showMode(); draw(); };
      const sp = document.getElementById('vp2-speed'), xs = q('.xs-speed');
      if (sp) {
        xs.innerHTML = [...sp.options].map(o => `<option value="${o.value}">${esc(o.text)}</option>`).join('');
        xs.onchange = () => { sp.value = xs.value; sp.dispatchEvent(new Event('change')); };
        sp.addEventListener('change', showSlow);
      } else q('.xs-spl').hidden = true;
      showSlow(); showMode();
      const head = q('.vp2-analog-head'); let dx = 0, dy = 0, mv = false;
      el.addEventListener('mousedown', () => front());
      head.addEventListener('mousedown', e => { if (e.button || e.target.closest('button, input, select, textarea, label, a')) return; const r = el.getBoundingClientRect(); mv = true; dx = e.clientX - r.left; dy = e.clientY - r.top; e.preventDefault(); });
      window.addEventListener('mousemove', e => { if (!mv) return; el.style.left = Math.max(60 - el.offsetWidth, Math.min(window.innerWidth - 60, e.clientX - dx)) + 'px'; el.style.top = Math.max(0, Math.min(window.innerHeight - 40, e.clientY - dy)) + 'px'; el.style.right = 'auto'; });
      window.addEventListener('mouseup', () => { if (mv) { mv = false; drawRows(); } });   // (moved: the boxes may have laid out anew, the rows take the new width)
    }
    function showSlow() { const sp = document.getElementById('vp2-speed'), xs = el && el.querySelector('.xs-speed'); if (!xs || !sp) return; xs.value = sp.value; xs.classList.toggle('on', isSlow()); }
    function showMode() {
      el.querySelector('.xs-scene').hidden = mode !== 'scene'; el.querySelector('.xs-detail').hidden = mode !== 'detail';
      for (const b of el.querySelectorAll('.xs-tabs button')) b.classList.toggle('on', b.dataset.v === mode);
    }
    function take(m) { if (!m.view || m.cog !== cog || (m.span !== undefined && m.span !== span) || !isOpen()) return; msg = m; view = m.view; draw(); }
    function afterLoad() { view = null; if (isOpen()) { draw(); watch(); } }
    let vfix = null;
    function draw() {
      if (!isOpen()) return;
      const q = s => el.querySelector(s), v = view, stb = q('.ps-state');
      if (!v || v.error) {
        STL.text(stb, v && v.error ? 'error' : 'no run'); STL.cls(stb, 'sc-state ps-state');
        STL.text(q('.xs-mode'), v && v.error ? `cog ${cog}: ${v.error}` : `cog ${cog}: run a program in the Virtual P2 to see its colour converter.`);
        for (const c of ['.xs-cmd', '.xs-tab', '.xs-why', '.xs-log', '.ps-foot', '.ps-hv', '.xs-cap', '.xs-flow', '.xs-queue']) STL.put(q(c), '');
        STL.hide(q('.ps-wave'), true); STL.hide(q('.xs-scv'), true); return;
      }
      STL.hide(q('.ps-wave'), false);
      STL.text(stb, msg.running ? 'live' : v.exact && v.data !== false ? 'exact' : 'synced');
      STL.cls(stb, 'sc-state ps-state ' + (msg.running ? 'live' : 'paused'));
      const m = v.mode;
      STL.put(q('.xs-mode'), `<b>cog ${v.cog}</b> <span class="ps-m">${esc(MODE[m])}</span> ` + (m ? `<span class="xs-on">on</span>` : `<span class="xs-off">off</span>`) + (v.hdmi ? ' <span class="xs-on">HDMI</span>' : ''), true);
      STL.put(q('.xs-cap'), `<b>${MODE[m]}</b> · ${esc(caption(v))}`, true);
      STL.put(q('.xs-flow'), flowHtml(v), true);
      STL.put(q('.xs-queue'), queueHtml(v), true);
      // Details: the registers by cog_csc.sv / cog_csc_mod.sv's names
      const pp = v.pipe, h4 = x => hex(x, 4), h3 = x => hex(x & 0xFFF, 3), h2 = x => hex(x, 2);
      STL.put(q('.xs-cmd'), `cmod = ${bin(v.cmod, 7)} = ${bin(m, 2)}_${(v.cmod >>> 4) & 1}_${bin((v.cmod >>> 1) & 7, 3).slice(1)}_${v.cmod & 1} (mode, signed, +p to Y / I / Q, sync inverted); HDMI ${v.hdmi ? 'on' + (v.hdmiRev ? ', reversed' : '') : 'off'}. dac_in = ${hex(v.inNow)}, dac = ${hex(v.out)}.`, true);
      const T = [
        ['cmod', bin(v.cmod, 7), 'SETCMOD D[6:0]: the mode (6:5), signed coefficients (4), add p to Y / I / Q (3:1, VGA mode), invert the sync (0)'],
        ['cy', hex(v.cy), 'SETCY: the Y row (R, G, B coefficients in 31:8) and its offset (7:0)'],
        ['ci', hex(v.ci), 'SETCI: the I row and its offset (composite: the blank level)'],
        ['cq', hex(v.cq), 'SETCQ: the Q row and its offset (S-video: the chroma pin\'s mid level)'],
        ['cfrq', hex(v.cfrq), 'SETCFRQ: the carrier\'s step, subtracted from phs every clock'],
        ['phs', hex(v.phs), 'the carrier\'s phase (0 while the converter is off)'],
        ['dac_in', hex(v.inNow), 'the four channel bytes going in: R, G, B, p (the streamer\'s DAC output, or SETDACS)'],
        ['ryr gyr byr', pp.pr.slice(0, 3).map(h4).join(' '), '1st clock: the Y row\'s products (15 bits)'],
        ['rir gir bir', pp.pr.slice(3, 6).map(h4).join(' '), '1st clock: the I row\'s products'],
        ['rqr gqr bqr', pp.pr.slice(6, 9).map(h4).join(' '), '1st clock: the Q row\'s products'],
        ['syr sir sqr', pp.s.map(h4).join(' '), '2nd clock: the rows\' sums; I and Q go into the rotator from here'],
        ['yx ix qx', pp.x.map(h2).join(' '), '3rd clock: the sums\' bits 14:7'],
        ['y i q', pp.y.map(h2).join(' '), '4th clock: lined up with the chroma'],
        ['p', hex(pp.p), 'dac_in[7:0] delayed 4 clocks (a byte a clock, the oldest in bits 7:0)'],
        ['rx2 ry2 ra2', `${h3(pp.r2[0])} ${h3(pp.r2[1])} ${h2(pp.r2[2])}`, 'the rotator after its 1st and 2nd steps (x, y, the angle left)'],
        ['rx4 ry4 ra4', `${h3(pp.r4[0])} ${h3(pp.r4[1])} ${h2(pp.r4[2])}`, 'after its 3rd and 4th steps; the 5th gives the chroma (iq)'],
        ['dac_csc', hex(pp.dac), '5th clock: the converter\'s output register'],
        ['dac', hex(v.out), 'to the pins: dac_csc while the converter is on, else dac_in'],
      ];
      STL.put(q('.xs-tab'), `<tr><th>cog_csc.sv</th><th>value</th><th>what it is</th></tr>` + T.map(([n, val, w]) => `<tr><td class="ps-n" style="--c:#8fc3ff">${esc(n)}</td><td class="ps-v">${esc(val)}</td><td class="ps-w">${esc(w)}</td></tr>`).join(''), true, vfix);
      STL.put(q('.xs-why'), explain(v), true);
      STL.put(q('.xs-log'), v.cmds.length ? 'The cog\'s last converter instructions: ' + v.cmds.map(c => `${KIND[c.kind]}${c.kind ? ' ' + (c.kind === 1 ? bin(c.D, 9) : hex(c.D)) : ''} @${c.t.toLocaleString()}`).join(' · ') : 'This cog hasn\'t given its converter an instruction yet.', true);
      lanes = lanesOf(v, mode === 'detail');
      drawRows();
      STL.put(q('.ps-foot'), `clock ${v.t.toLocaleString()}. Replayed register by register (cog_csc.sv, cog_csc_mod.sv) over these clocks: dac_in from the streamer's replay, the settings from the cog's converter instructions.` +
        (v.exact ? '' : ' The converter went off inside these clocks: the carrier\'s phase before that is not known (taken from 0).') +
        (v.data === false ? ' <b>The streamer read its data from the FIFO in these clocks before this window was watching: those bytes were not kept, so the channels in and the levels made of them are not known here. Run on a little.</b>' : '') + (v.hdmi ? ' The HDMI encoder isn\'t replayed.' : ''), true);
    }
    function drawRows() {
      if (!isOpen()) return;
      const q = s => el.querySelector(s), cv = q(mode === 'detail' ? '.xs-cv' : '.xs-scv');
      if (!view || !view.rows || !lanes.length) { STL.hide(q('.xs-scv'), true); STL.text(q('.ps-hv'), ''); return; }
      const o = drawLanes(cv, lanes, view.rows, sx, sy);
      STL.text(q('.ps-hv'), o.hv);
      if (cv.title !== o.tip) cv.title = o.tip;
    }
    return Object.assign(self, { open, front, take, afterLoad, isOpen, cog: () => cog, span: () => span, mode: () => mode, view: () => view, el: () => el });
  }
  return { create };
})();
if (typeof window !== 'undefined') window.CscWin = CscWin;
