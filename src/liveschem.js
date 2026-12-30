// ─────────────────────────────────────────────────────────────────────────────
//  THE LIVE SCHEMATIC (v256-pre12). Chip, 19 Dec 2026, 01:03: "Having the breadboard interactive with drawn schematics would be
//  great" - queued as "levels / volts beside the wires as an overlay (never the text), LEDs lit, buttons / switches clickable";
//  14:12: "Do the live schematic stuff, then the full release."
//  While a virtual chip runs a program whose block says { breadboard from NAME }, the schematic of that name is shown in the
//  editor AS THE RUN HAS IT:
//    - each wire in the colour of its node's level (blue at ground, through grey, to red at the highest voltage in the circuit),
//    - its volts in small figures over a level stretch of it (or beside an upright one), where there is room,
//    - an LED lit as bright as its current makes it, in its own colour,
//    - a button, a switch and a switch worked by a wire drawn as they stand now (the bar on its contacts or off them); one
//      that a click works keeps its component colour and throbs with a glow, and closed it is brightened way up,
//    - and a press on a button or a switch works it, as a press in the Breadboard window does.
//  IT IS AN OVERLAY: the editor draws the same text with other colours, and for a button's bar another character of the same
//  width; nothing of the file changes, and when the run ends or the text is edited the drawing is as it was typed.
//  The run's values are the Breadboard's (spin2breadboard.view / onView); where each node and part is drawn is the reader's
//  (Schematic.forBlock - opts.cells). The editor's part: src/editor.js liveSchematic. View > Live schematic turns it off.
// ─────────────────────────────────────────────────────────────────────────────
(function () {
  'use strict';
  const C = n => String.fromCharCode(0xF000 + n), BAR_OFF = C(18), BAR_ON = C(19), BAR_LEAD = C(14), CONTACTS = C(27);
  let on = true; try { on = localStorage.getItem('spin2.liveschem') !== '0'; } catch (e) {}
  // (v257-pre14) each part's current beside it: off until asked for (View > Live currents), so that a drawing is not crowded unasked
  let amps = false; try { amps = localStorage.getItem('spin2.liveschem.amps') === '1'; } catch (e) {}
  let hov = null;             // the cell the mouse is over: [line, ch] (the editor says: over())
  let turn = null;            // a drawn pot in hand: { id, key ('pos', or an LDR's 'light'), x0, y0, pos0, step, moved }
  let gturn = null;           // (v258-pre1) a generator's figure in hand: { id, what ('v', 'amp', 'f', 'kind'), y0, v0, half, moved }
  // (v258-pre21) all seven waveforms, as the overlay and the form know them: a click on the right half of the waveform's name
  // steps forward, on its left half back; stepping into a kind fills what it needs when the spec has none of its own
  const GEN_KINDS = ['dc', 'sine', 'square', 'triangle', 'saw', 'sweep', 'noise'];
  const kindFill = (k, s) => k === 'sweep' && (!(s.f0 > 0) || !(s.f1 > 0) || (s.f0 === 100 && s.f1 === 10000 && s.dur === 0.01)) ? { f0: 1e5, f1: 1e6, dur: 1e-4 }
    : k === 'noise' && !(s.rms > 0) ? { rms: 0.1 } : k === 'square' && !(s.duty > 0 && s.duty < 1) ? { duty: 0.5 } : {};
  let genPre = null;          // (v258-pre21) a generator's spec as the first click of a double-click found it: { id, spec, at }
  const setSpec = (b, id, patch) => b.setPart(id, { spec: Object.assign({}, b.partNow(id, 'spec') || {}, patch) });      // (the whole spec each time: the window keeps what it is given)
  const genNum = t => { const m = /^(?:±|\+-|\+\/-)?([+-]?(?:\d+\.?\d*|\.\d+))\s*([pnuµmkKM]?)(?:V|Hz|hz)?$/.exec(String(t)); return m ? +m[1] * ({ p: 1e-12, n: 1e-9, u: 1e-6, 'µ': 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6 }[m[2]] || 1) : NaN; };
  const genFmt = (what, v) => { if (what === 'f') { const a = Math.abs(v), t = a >= 1e6 ? [v / 1e6, 'MHz'] : a >= 1e3 ? [v / 1e3, 'kHz'] : [v, 'Hz']; return +t[0].toPrecision(3) + t[1]; }
    const x = +v.toFixed(2); return (what === 'amp' ? '\u00B1' : '') + x + 'V'; };
  const clamp01 = v => Math.max(0, Math.min(1, v));
  const ampsOf = i => { const B = typeof Breadboard !== 'undefined' && Breadboard.fmt ? Breadboard.fmt(Math.abs(i) < 5e-10 ? 0 : Math.abs(i), 'A') : ''; return (B || (Math.abs(i) * 1000).toFixed(2) + ' mA').replace(' ', ''); };      // (5.76mA: written close, as the volts are, to go under four cells of wire)
  let read = null;            // { buf, ver, d } - the block's schematic as read from the text in front (d: Breadboard.drawnOf's account, or null)
  let shown = null, sig = '', timer = 0, last = 0;
  const ed = () => window.editor, bb = () => window.spin2breadboard, P = () => window.spin2project;
  // the level's colour: 0 V blue, half way grey, the top red (the top: 3.3 V, or the highest voltage of the circuit)
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const LO = [86, 156, 255], MID = [176, 184, 196], HI = [255, 110, 90];
  const levelColor = (v, top) => { const t = Math.max(0, Math.min(1, v / top)), c = t < 0.5 ? mix(LO, MID, t * 2) : mix(MID, HI, (t - 0.5) * 2); return `rgb(${c.join(',')})`; };
  const volts = v => { const a = Math.abs(v); return (a >= 99.95 ? v.toFixed(0) : a >= 9.995 ? v.toFixed(1) : v.toFixed(2)) + 'V'; };
  // the schematic of the text in front, read once for each state of the text
  // the schematics of the text in front - the block's own (d) and each sub-circuit's drawn inside (subs) - read once for
  // each state of the text; insts: every use of a sub-circuit in the circuit, { id, of, nets }
  function reading() {
    const e = ed(), p = P(); if (!e || !e.buf || typeof Breadboard === 'undefined' || !Breadboard.drawnAll) return null;
    if (p && p.top && p.active !== p.top) return null;                     // (the block and its schematics are the top file's)
    if (!read || read.buf !== e.buf || read.ver !== e.buf.version) { let a = null, insts = []; const ok = d => !!(d && !d.error && d.reading);
      try { a = Breadboard.drawnAll(e.text); if (a && a.subs.some(ok)) insts = Breadboard.parse(Breadboard.blockOf(e.text)).insts || []; } catch (x) {}
      read = { buf: e.buf, ver: e.buf.version, d: a && ok(a.main) ? a.main : null, subs: a ? a.subs.filter(ok) : [], insts }; }
    return read.d || read.subs.length ? read : null;
  }
  // the Components colour of the comment the schematic is in, as [r, g, b] (Styles' own colour for components, or the comment's)
  const rgbOf = css => { const s = String(css || '').trim(); let m = /^#([0-9a-f]{3,8})$/i.exec(s); if (m) { let x = m[1]; if (x.length < 6) x = [...x.slice(0, 3)].map(d => d + d).join(''); return [0, 2, 4].map(i => parseInt(x.slice(i, i + 2), 16)); }
    m = /^rgba?\(([^)]+)\)/i.exec(s); if (m) { const v = m[1].split(/[\s,\/]+/).map(Number); if (v.length >= 3 && v.slice(0, 3).every(Number.isFinite)) return v.slice(0, 3).map(Math.round); } return null; };
  function partInk(rd, d) { if (d.ink && d.inkTheme === ed().theme && d.inkKinds === ed().theme.diagramKinds) return d.ink; const e = ed(), doc = /\{\{/.test(rd.buf.lines[d.line - 1] || '');
    let c = null; try { c = rgbOf(e.diagramInk(2, doc)); } catch (x) {} d.ink = c || [255, 214, 102]; d.inkTheme = e.theme; d.inkKinds = e.theme.diagramKinds; return d.ink; }
  // where a node's figures go: over a level stretch of its wire four cells long (the first, left to right, top to bottom) - or
  // beside an upright cell of it with five blank cells to its right - or nowhere
  function spotsOf(rd, d) {
    if (d.spots) return d.spots;
    const L = rd.buf.lines, spots = new Map(), taken = new Set(), key = (r, c) => r * 4096 + c;
    const R = d.reading, inked = new Set(); for (const n of R.nets) for (const [r, c] of n.cells || []) inked.add(key(r, c));
    for (const n of R.nets) {
      if (n.name === 'GND' || n.name === '3V3' || n.volts != null) continue;         // (a rail's volts are written on the drawing)
      const cells = (n.cells || []).slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); let got = null;
      for (let i = 0; i < cells.length && !got; i++) { const [r, c] = cells[i]; let k = 0; while (k < 4 && L[r] && L[r][c + k] === '─' && cells.some(q => q[0] === r && q[1] === c + k) && !taken.has(key(r, c + k))) k++;
        if (k === 4) got = { r, c, side: 'over', w: 4 }; }
      for (let i = 0; i < cells.length && !got; i++) { const [r, c] = cells[i]; if (!L[r] || L[r][c] !== '│') continue; let ok = true; for (let k = 1; k <= 5 && ok; k++) ok = (L[r][c + k] === undefined || L[r][c + k] === ' ') && !taken.has(key(r, c + k)) && !inked.has(key(r, c + k));
        if (ok) got = { r, c: c + 1, side: 'right', w: 5, pad: true }; }
      if (got) { for (let k = 0; k < got.w; k++) taken.add(key(got.r, got.c + k)); spots.set(n.name, got); }
    }
    // (v257-pre14) WHERE A PART'S CURRENT GOES: under the wire that leaves it to the side, four cells of it (the volts are over
    // a wire, the amps under one) - or beside the upright wire over or under it, where five cells to its right are blank -
    // or nowhere (then the mouse over the part says it). Not on a gate's, a base's or a wiper's wire.
    const amp = new Map(), under = new Set();
    for (const p of R.parts) { if (p.row == null) continue; let got = null;
      const pins = (p.pins || []).filter(q => q.at && !/^(gate|base|control|w)$/.test(q.pin)).sort((x, y) => [2, 8, 4, 1].indexOf(x.at[2]) - [2, 8, 4, 1].indexOf(y.at[2]));      // (the right lead first, then the left, below, above)
      for (const q of pins) { if (got) break; const [r, c, side] = q.at, row = L[r] || '';
        if (side === 2 || side === 8) { const c0 = side === 2 ? c + 1 : c - 4; let ok = c0 >= 0; for (let k = 0; k < 4 && ok; k++) ok = row[c0 + k] === '─' && !under.has(key(r, c0 + k)); if (ok) got = { r, c: c0, side: 'under', w: 4 }; }
        else { const r1 = side === 4 ? r + 1 : r - 1, row1 = L[r1]; if (row1 === undefined || row1[c] !== '│') continue; let ok = true; for (let k = 1; k <= 5 && ok; k++) ok = (row1[c + k] === undefined || row1[c + k] === ' ') && !taken.has(key(r1, c + k)) && !inked.has(key(r1, c + k));
          if (ok) got = { r: r1, c: c + 1, side: 'right', w: 5, pad: true }; } }
      if (got) { for (let k = 0; k < got.w; k++) (got.side === 'under' ? under : taken).add(key(got.r, got.c + k)); amp.set(p.id, got); } }
    d.spots = spots; d.amp = amp; return spots;
  }
  // the overlay for the run's view now (null: nothing to show)
  // (v257-pre3; Chip, 19 Dec 2026, of a sub-circuit drawn once and used several times: "I was just trying to figure out how
  // to resolve the dilemma of multiple subcircuit instances. The instance selected should probably glow, or something.")
  // A SUB-CIRCUIT'S DRAWING SHOWS THE INSIDE OF ONE USE OF IT: the one chosen for that sub (at first its first use). In the
  // drawing that uses it THAT USE'S BOX GLOWS, steadily - its own lines and words, brightened (no frame is drawn round it);
  // the other boxes of the same sub throb faintly - a click on one chooses it. The sub's drawing says which it shows, in small figures after its opening line ("inside U2").
  const chosen = new Map();      // sub's name (lower case) -> the id of the use shown
  const usesOf = (rd, S) => rd.insts.filter(i => i.of.toLowerCase() === S.sub.toLowerCase());
  const chosenOf = (rd, S) => { const list = usesOf(rd, S), c = chosen.get(S.sub.toLowerCase()); return list.some(i => i.id === c) ? c : list.length ? list[0].id : null; };
  // the overlay for the run's view now (null: nothing to show)
  function build() {
    const B = bb(), view = on && B ? B.view : null, rd = view ? reading() : null; if (!rd) return null;
    const L = rd.buf.lines, lines = new Map(), hits = [], tips = new Map(), tkey = (r, c) => r * 4096 + c;
    const at = r => { let o = lines.get(r); if (!o) lines.set(r, o = { col: new Map(), sub: new Map(), glow: [], labels: [], lit: new Map() }); return o; };
    let top = 3.3; for (const k in view.nodes) if (Number.isFinite(view.nodes[k]) && view.nodes[k] > top) top = view.nodes[k];
    // one drawing: d its reading's account; node(name) and pid(id): what the drawing's node and part are called in the circuit
    const sheet = (d, node, pid, vals) => { const R = d.reading, spots = spotsOf(rd, d), ink = partInk(rd, d), pale = `rgb(${mix(ink, [255, 255, 255], 0.45).join(',')})`;
      for (const n of R.nets) { const v = view.nodes[node(n.name)]; if (!Number.isFinite(v)) continue; const col = levelColor(v, top);
        for (const [r, c] of n.cells || []) { at(r).col.set(c, col); tips.set(tkey(r, c), { text: node(n.name) + '  ' + volts(v), color: col }); }      // (v257-pre14: every wire says its node and volts under the mouse - where its figures had no room too)
        const s = spots.get(n.name); if (s) at(s.r).labels.push({ c: s.c, text: (s.pad ? ' ' : '') + volts(v), color: col, side: s.side }); }
      for (const p of R.parts) { const id = pid(p.id), q = view.parts.find(x => x.id === id); if (!q || p.row == null) continue; const o = at(p.row);
        // (v257-pre14) a value the sub-circuit's use gave this part (a resistor labelled r, the use's r=4k7): said after the word
        if (vals && p.param && p.valueAt && vals[String(p.value).toLowerCase()] !== undefined) at(p.valueAt[0]).labels.push({ c: p.valueAt[2] + 1, text: '=' + vals[String(p.value).toLowerCase()], color: pale, side: 'tag' });
        // the part under the mouse: what it is called, the volts across it, its current
        { const two = /^(r|led|d|l|c|ldr)$/.test(q.kind), st = q.kind === 'button' ? (!!q.pressed !== !!q.nc ? 'closed' : 'open') : q.kind === 'switch' ? (q.on ? 'closed' : 'open') : q.kind === 'asw' ? (q.closed ? 'closed' : 'open') : q.kind === 'pot' ? Math.round((q.pos ?? 0.5) * 100) + '%' : q.st || '';
          const say = id + (st ? '  ' + st : '') + (two && Number.isFinite(q.v) ? '  ' + volts(Math.abs(q.v)) : '') + (Number.isFinite(q.i) ? '  ' + ampsOf(q.i) : '');
          for (let c0 = p.c0; c0 <= p.c1; c0++) tips.set(tkey(p.row, c0), { text: say, color: pale }); if (p.wiper) tips.set(tkey(p.wiper[0], p.wiper[1]), { text: say, color: pale }); }
        if (amps && Number.isFinite(q.i)) { const s = d.amp && d.amp.get(p.id); if (s) at(s.r).labels.push({ c: s.c, text: (s.pad ? ' ' : '') + ampsOf(q.i), color: pale, side: s.side }); }
        // (v257-pre14) A DRAWN POT: it throbs as a button does (a click works it) and says where it stands; a click on its left
        // half turns it down a step, on its right half up, and a drag turns it as the knob in the Breadboard window is turned
        if (q.kind === 'pot') { const pos = clamp01(q.pos ?? 0.5), row = L[p.row] || '';
          o.glow.push({ c: p.c0, n: p.c1 - p.c0 + 1, color: ink.join(', '), a: 0.62, throb: true });
          if (p.wiper) at(p.wiper[0]).labels.push({ c: p.wiper[1] + 1, text: ' ' + Math.round(pos * 100) + '%', color: pale, side: 'right' });
          else o.labels.push({ c: row[p.c0] === C(187) ? p.c0 : p.c1, text: Math.round(pos * 100) + '%', color: pale, side: 'under' });
          hits.push({ r0: p.row, r1: p.row, c0: p.c0, c1: p.c1, id, kind: 'pot' }); }
        // (v258-pre1) AN LDR, AND A PHOTOTRANSISTOR WITH NO LED NAMED BESIDE IT: its light is set as a pot is turned - a click on its right
        // half brightens it a step, on its left half darkens it, a drag sets it; it throbs, and says its light under it
        if (q.kind === 'ldr' || (q.kind === 'photo' && !q.led)) { const lt = clamp01(q.light ?? 0.5), say = Math.round(lt * 100) + '%';
          o.glow.push({ c: p.c0, n: p.c1 - p.c0 + 1, color: ink.join(', '), a: 0.62, throb: true });
          // where its level is said: IN PLACE OF the drawing's own 40% (bright once it has been changed); with none, beside the wire over or
          // under the part where four cells to its right are blank; else under the part
          if (p.posAt) { const [r, c0, c1] = p.posAt, row = L[r] || '', o2 = at(r), was = row.slice(c0, c1 + 1), lit = `rgb(${mix(ink, [255, 255, 255], 0.85).join(',')})`; let room = c1; while (row[room + 1] === ' ' && room - c0 + 1 < say.length) room++;
            if (say !== was) { if (room - c0 + 1 >= say.length) for (let c = c0; c <= room; c++) { o2.sub.set(c, say[c - c0] || ' '); o2.col.set(c, lit); } else o2.labels.push({ c: c0, text: say, color: lit, side: 'over' }); } }
          else { const wc = q.kind === 'ldr' ? p.c1 : p.c1, spot = [p.row - 1, p.row + 1].find(r => (L[r] || '')[wc] === '\u2502' && [1, 2, 3, 4].every(k => ((L[r] || '')[wc + k] ?? ' ') === ' '));
            if (spot !== undefined) at(spot).labels.push({ c: wc + 1, text: ' ' + say, color: pale, side: 'right' }); else o.labels.push({ c: p.c0, text: say, color: pale, side: 'under' }); }
          hits.push({ r0: p.row, r1: p.row, c0: p.c0, c1: p.c1, id, kind: 'light' }); }
        if (q.kind === 'led') { const rgb = (Breadboard.LED_RGB && Breadboard.LED_RGB[q.color]) || [255, 60, 50], a = Math.min(1, Math.sqrt(Math.max(0, (q.glowI ?? q.i) || 0) / 0.006));
          if (a > 0.04) { o.glow.push({ c: p.c0, n: p.c1 - p.c0 + 1, color: rgb.join(', '), a }); const c = `rgb(${mix([150, 150, 150], rgb, 0.35 + 0.65 * a).join(',')})`; for (let c0 = p.c0; c0 <= p.c1; c0++) o.col.set(c0, c); } }
        // (v258-pre1) A TOGGLE SWITCH: its arm drawn as it stands (2 up, 3 down) - with two throws on is up; with one, on is the arm on
        // the throw that is wired. It throws as a button does (a click works it); it is never "closed" brightened: it always joins one side.
        else if (q.kind === 'switch' && p.toggle) { const row = L[p.row] || '', pin = nm => (p.pins || []).find(x => x.pin === nm) || {}, upOnly = !pin('up').open && pin('down').open;
          const up = q.throws ? !!q.on : upOnly ? !!q.on : !q.on, want = up ? C(2) : C(3);
          if (row[p.c0] !== want) o.sub.set(p.c0, want);
          o.glow.push({ c: p.c0, n: p.c1 - p.c0 + 1, color: ink.join(', '), a: 0.62, throb: true });
          hits.push({ r0: p.row, r1: p.row, c0: p.c0, c1: p.c1, id, kind: 'switch' }); }
        else if (q.kind === 'button' || q.kind === 'switch' || q.kind === 'asw') {
          const closed = q.kind === 'button' ? !!q.pressed !== !!q.nc : q.kind === 'switch' ? !!q.on : !!q.closed, row = L[p.row] || '', bar = row[p.c0];
          if ((bar === BAR_OFF || bar === BAR_ON || bar === BAR_LEAD) && row[p.c1] === CONTACTS) {      // (the bar where the part stands: on the contacts, or off them - with its lead where a wire comes to it)
            const wired = p.c0 > 0 && /[─┬┴┼├┌└┣┳┻╋]/.test(row[p.c0 - 1]) || bar === BAR_LEAD, want = closed ? (wired ? BAR_LEAD : BAR_ON) : BAR_OFF;
            if (want !== bar) o.sub.set(p.c0, want); }
          // (v257-pre1; Chip, 19 Dec 2026, of an open button drawn grey: "Why does BTN not follow the component color?") and
          // (v257-pre2; his: "it is necessary to show that a button is operable, not just passive, right? Maybe we can keep the
          // component color, but add some kind of attention attractant, like a throbbing glow, then brighten it way up when
          // pressed.") A PART A CLICK WORKS KEEPS ITS COMPONENT COLOUR AND THROBS WITH A GLOW OF IT; CLOSED, it is brightened
          // way up - nearly white, in a strong steady glow. A switch worked by a wire is not clicked: no throb, bright when closed.
          const works = q.kind !== 'asw';
          if (closed) { const c = `rgb(${mix(ink, [255, 255, 255], 0.78).join(',')})`; for (let c0 = p.c0; c0 <= p.c1; c0++) o.col.set(c0, c); o.glow.push({ c: p.c0, n: p.c1 - p.c0 + 1, color: mix(ink, [255, 255, 255], 0.35).join(', '), a: 1 }); }
          else if (works) o.glow.push({ c: p.c0, n: p.c1 - p.c0 + 1, color: ink.join(', '), a: 0.62, throb: true });
          if (works) hits.push({ r0: p.row, r1: p.row, c0: p.c0, c1: p.c1, id, kind: q.kind }); } }
      // (v258-pre1; Chip, 20 Dec 2026: "present it as a control so it can be modified live like the pot") A GENERATOR'S BOX IS A CONTROL:
      // its frame throbs; a drag up or down on its centre, its amplitude or its frequency (by octaves) changes that one, a click on a
      // figure's right half steps it up and on its left half down, a click on the waveform's name steps through the seven (left half back);
      // a figure changed is shown bright over the typed one (an overlay: the text is not changed).
      for (const b of R.boxes || []) { if (b.kind !== 'gen' || b.row0 == null) continue; const id = pid(b.id), q = view.parts.find(x => x.id === id); if (!q || !q.spec) continue;
        const bright = `rgb(${mix(ink, [255, 255, 255], 0.85).join(',')})`, halo = mix(ink, [255, 255, 255], 0.35).join(', ');
        for (let r = b.row0; r <= b.row1; r++) { const row = L[r] || '', o = at(r); for (let c = b.c0; c <= b.c1; c++) if ((r === b.row0 || r === b.row1 || c === b.c0 || c === b.c1) && row[c] && row[c] !== ' ') o.lit.set(c, { color: halo, ink: ink.join(','), a: 1, throb: true }); }
        const ws = (b.words || []).slice().sort((x, y) => x.r - y.r || x.c0 - y.c0), nums = ['v', 'amp', 'f']; let k = 0;
        for (const w of ws) { const t = w.text, low = t.toLowerCase(); let what = null;
          if (['dc', 'sine', 'square', 'triangle', 'saw', 'sweep', 'noise'].includes(low)) what = 'kind';
          else if (/^(±|\+-|\+\/-)?[+-]?[\d.]/.test(t) && Number.isFinite(genNum(t)) && k < 3) what = nums[k++];
          if (!what) continue;
          const now = what === 'kind' ? q.spec.kind : q.spec[what], typed = what === 'kind' ? low : genNum(t);
          if (what === 'kind' ? now !== typed : Math.abs(now - typed) > 1e-9 * Math.max(1, Math.abs(typed))) {
            const text = what === 'kind' ? String(now) : genFmt(what, now), row = L[w.r] || '', o = at(w.r); let room = w.c1; while (room + 1 < b.c1 - 1 && row[room + 1] === ' ' && room - w.c0 + 1 < text.length) room++;
            if (room - w.c0 + 1 >= text.length) for (let c = w.c0; c <= room; c++) { o.sub.set(c, text[c - w.c0] || ' '); o.col.set(c, bright); }      // (in its place when it fits there)
            else { for (let c = w.c0; c <= w.c1; c++) o.col.set(c, pale); o.labels.push({ c: w.c0, text, color: bright, side: 'over' }); } }      // (else over the typed word, which is greyed)
          hits.push({ r0: w.r, r1: w.r, c0: w.c0, c1: w.c1, id, kind: 'gen', what }); } }
      // a box that is a use of a sub-circuit drawn as a schematic: the chosen one glows, another can be chosen by a click
      for (const b of R.boxes || []) { const id = pid(b.id), inst = rd.insts.find(i => i.id === id), S = inst && rd.subs.find(x => x.sub.toLowerCase() === inst.of.toLowerCase()); if (!S || b.row0 == null) continue;
        const is = chosenOf(rd, S) === id, many = usesOf(rd, S).length > 1;
        // (v257-pre4; Chip: "Can we achieve selection and awareness by modulating the actual subcircuit box, rather that resorting to
        // special overlays?") THE BOX'S OWN CHARACTERS SAY IT: the chosen use's box - its lines and the words in it - is brightened
        // nearly to white and glows steadily; another box of the same sub keeps its colour and its lines throb with a glow of it
        const bright = `rgb(${mix(ink, [255, 255, 255], 0.8).join(',')})`, halo = mix(ink, [255, 255, 255], 0.35).join(', ');
        for (let r = b.row0; r <= b.row1; r++) { const row = L[r] || '', o = at(r); for (let c = b.c0; c <= b.c1; c++) { const edge = r === b.row0 || r === b.row1 || c === b.c0 || c === b.c1, ch = row[c]; if (!ch || ch === ' ') continue;
          if (is) { o.col.set(c, bright); o.lit.set(c, { color: halo, a: edge ? 1 : 0.6 }); } else if (many && edge) o.lit.set(c, { color: halo, ink: ink.join(','), a: 1, throb: true }); } }
        if (many) hits.push({ r0: b.row0, r1: b.row1, c0: b.c0, c1: b.c1, id, kind: 'use', sub: S.sub.toLowerCase(), is, of: S.sub }); } };
    if (rd.d) sheet(rd.d, n => n, id => id, null);
    for (const S of rd.subs) { const list = usesOf(rd, S), id = chosenOf(rd, S), row = S.line - 1, ink = partInk(rd, S);
      const given = id ? (list.find(i => i.id === id).vals || {}) : {}, gv = Object.keys(given).map(k => k + '=' + given[k]).join(' ');
      at(row).labels.push({ c: (L[row] || '').length + 2, text: id ? 'inside ' + id + (gv ? '  ' + gv : '') + (list.length > 1 ? '   (one of ' + list.length + ': click a box to look inside another)' : '') : 'not used in the circuit', color: `rgb(${mix(ink, [255, 255, 255], 0.5).join(',')})`, side: 'tag' });
      if (!id) continue; const inst = list.find(i => i.id === id), pins = new Map(S.nodes.map((n, i) => [n, inst.nets[i]]));
      sheet(S, n => pins.has(n) ? pins.get(n) : /^(P\d+|GND|3V3)$/.test(n) ? n : id + '.' + n, x => id + '.' + x, given); }
    // (lane 5, the comfort audit: rules D and B, found by asking the overlay cell by cell - lane5 audit_live) EVERY THING IN THE DRAWING THAT A PRESS WORKS SAYS
    // WHAT A PRESS WILL DO, in the plate that already says its figures: a switch "click to throw", a button "hold to press", a pot and an LDR their halves and
    // the drag. A generator's figures and a sub-circuit's boxes showed the hand and said nothing at all: they have a plate now.
    // AND A POT'S OR AN LDR'S HALVES ARE NOT 9 PIXELS WIDE: its symbol is two characters, a click on the left one steps it down and on the right one up - the
    // character beside each is its half's too now (18 px a half), where that one is no other control's. Which half a press is in is told by the symbol's own middle.
    { const quiet = `rgb(${mix([150, 170, 200], [255, 255, 255], 0.45).join(',')})`, owned = new Set(); for (const h of hits) for (let r = h.r0; r <= h.r1; r++) for (let c = h.c0; c <= h.c1; c++) owned.add(tkey(r, c));
      const GEN = { kind: ['shape', 'click its right half: the next shape, its left: the one before'], f: ['frequency', 'click its right half: twice, its left: half; or drag up or down'],
        amp: ['amplitude', 'click its right half: 0.05 V more, its left: less; or drag up or down'], v: ['centre', 'click its right half: 0.05 V more, its left: less; or drag up or down'] };
      for (const h of hits) { const first = tips.get(tkey(h.r0, h.c0)); let text = first ? first.text : h.id;
        if (h.kind === 'pot' || h.kind === 'light') { h.mid = h.c0 + h.c1 + 1; const row = L[h.r0] || '';
          if (h.c0 > 0 && !owned.has(tkey(h.r0, h.c0 - 1))) { h.c0--; owned.add(tkey(h.r0, h.c0)); } if (h.c1 + 1 < row.length && !owned.has(tkey(h.r0, h.c1 + 1))) { h.c1++; owned.add(tkey(h.r0, h.c1)); }
          text += '  \u00B7  ' + (h.kind === 'light' ? 'its light: ' : '') + 'click its right or left half, or drag'; }
        else if (h.kind === 'button') text += '  \u00B7  hold to press';
        else if (h.kind === 'switch') text += '  \u00B7  click to throw';
        else if (h.kind === 'gen') { const g = GEN[h.what] || GEN.v; text = h.id + '  ' + g[0] + '  \u00B7  ' + g[1] + '  \u00B7  double-click: its form'; }
        else if (h.kind === 'use') text = h.id + '  \u00B7  ' + (h.is ? 'the one shown inside the drawing of ' + h.of : 'click to see inside this one');
        const tp = { text, color: first ? first.color : quiet }; for (let r = h.r0; r <= h.r1; r++) for (let c = h.c0; c <= h.c1; c++) tips.set(tkey(r, c), tp); } }
    const hit = (line, ch, what, ev) => { const h = hits.find(x => line >= x.r0 && line <= x.r1 && ch >= x.c0 && ch <= x.c1);
      if (what === 'up' && turn) { const t = turn, b = bb(); turn = null; if (b && !t.moved) b.setPart(t.id, { [t.key]: clamp01(Math.round((t.pos0 + t.step) * 100) / 100) }); return true; }
      if (what === 'up' && gturn) { const t = gturn, b = bb(); gturn = null; if (!b || t.moved) return true; const s = b.partNow(t.id, 'spec') || {};
        if (t.what === 'kind') { const n = GEN_KINDS.length, i = GEN_KINDS.indexOf(s.kind), k = GEN_KINDS[((i < 0 ? 0 : i) + (t.half < 0 ? -1 : 1) + n) % n]; setSpec(b, t.id, Object.assign({ kind: k }, kindFill(k, s))); }
        else if (t.what === 'f') setSpec(b, t.id, { f: Math.max(0.01, t.v0 * (t.half > 0 ? 2 : 0.5)) });
        else setSpec(b, t.id, { [t.what]: Math.round((t.what === 'amp' ? Math.max(0, t.v0 + 0.05 * t.half) : t.v0 + 0.05 * t.half) * 1000) / 1000 });
        return true; }
      if (!h) return false; if (what === 'over') return true;
      if (h.kind === 'use') { if (what === 'down') { chosen.set(h.sub, h.id); soon(true); } return true; }
      const b = bb(); if (!b) return false;
      if (h.kind === 'pot' || h.kind === 'light') { const key = h.kind === 'pot' ? 'pos' : 'light'; if (what === 'down') turn = { id: h.id, key, x0: ev ? ev.clientX : 0, y0: ev ? ev.clientY : 0, pos0: clamp01(b.partNow(h.id, key) ?? 0.5), step: ch * 2 < (h.mid || h.c0 + h.c1 + 1) ? -0.05 : 0.05, moved: false }; return true; }
      // (v258-pre21) A DOUBLE-CLICK OPENS THE FORM, IT DOES NOT STEP: the first click's 'up' stepped the figure, so the second 'down'
      // puts back what the first found and takes nothing in hand; the editor's dblclick then opens the form (diagram.js genDbl)
      if (h.kind === 'gen' && what === 'down' && ev && ev.detail >= 2 && genPre && genPre.id === h.id && Date.now() - genPre.at < 700) { b.setPart(h.id, { spec: genPre.spec }); genPre = null; gturn = null; return true; }
      if (h.kind === 'gen') { if (what === 'down') { const s = b.partNow(h.id, 'spec') || {}; if (ev && ev.detail === 1) genPre = { id: h.id, spec: Object.assign({}, s), at: Date.now() }; gturn = { id: h.id, what: h.what, y0: ev ? ev.clientY : 0, v0: h.what === 'kind' ? 0 : +s[h.what] || 0, half: ch * 2 < (h.mid || h.c0 + h.c1 + 1) ? -1 : 1, moved: false }; } return true; }
      if (h.kind === 'button') b.setPart(h.id, { pressed: what === 'down' }); else if (what === 'down') b.setPart(h.id, { on: !b.partNow(h.id, 'on') });
      return true; };
    // a pot in hand, dragged: to the right or up turns it up (150 pixels the whole way, as the Breadboard window's knob)
    const drag = ev => { const b = bb(); if (!b) return;
      if (gturn && gturn.what !== 'kind') { const dy = gturn.y0 - ev.clientY; if (!gturn.moved && Math.abs(dy) < 4) return; gturn.moved = true; const w = gturn.what;
        setSpec(b, gturn.id, { [w]: w === 'f' ? +(gturn.v0 * Math.pow(2, dy / 40)).toPrecision(3) : Math.round((w === 'amp' ? Math.max(0, gturn.v0 + dy / 100) : gturn.v0 + dy / 100) * 100) / 100 }); return; }      // (40 pixels an octave; 100 pixels a volt)
      if (!turn) return; const dx = ev.clientX - turn.x0, dy = ev.clientY - turn.y0; if (!turn.moved && Math.abs(dx) + Math.abs(dy) < 4) return; turn.moved = true; b.setPart(turn.id, { [turn.key]: clamp01(Math.round((turn.pos0 + (dx - dy) / 150) * 100) / 100) }); };
    const tip = (line, ch) => tips.get(tkey(line, ch)) || null;
    const over = (line, ch) => { const was = hov; hov = line >= 0 ? [line, ch] : null; const t = hov ? tip(line, ch) : null; if ((was ? was.join() : '') !== (hov ? hov.join() : '')) soon(false); return { pointer: !!(hov && hits.some(x => line >= x.r0 && line <= x.r1 && ch >= x.c0 && ch <= x.c1)), tip: t }; };
    const tipNow = hov ? tip(hov[0], hov[1]) : null;
    return { lines, hit, drag, tip, over, parts: hits.map(h => ({ id: h.id, kind: h.kind, r0: h.r0, r1: h.r1, c0: h.c0, c1: h.c1 })) /* (v267-pre14: where each live part is drawn - an AI's press finds it there) */, tipSig: tipNow ? tipNow.text : '', sig: JSON.stringify([tipNow ? hov.join() + tipNow.text : '', amps]) + JSON.stringify([...lines].map(([r, o]) => [r, [...o.col], [...o.sub], [...o.lit].map(([c, g]) => [c, g.color, g.a, !!g.throb]), o.glow.map(g => [g.c, g.color, Math.round(g.a * 20), !!g.throb]), o.labels.map(q => [q.c, q.text])])) };
  }
  function refresh() {
    timer = 0; last = Date.now(); const e = ed(); if (!e) return;
    const o = build(), s = o ? o.sig : '';
    if (s === sig && !!o === !!shown) { if (o) shown = Object.assign(o, { buf: e.buf, ver: e.buf.version }); return; }
    sig = s; shown = o ? Object.assign(o, { buf: e.buf, ver: e.buf.version }) : null; e.requestDraw();
  }
  const soon = now => { if (now) { clearTimeout(timer); timer = 0; return refresh(); } if (timer) return; timer = setTimeout(refresh, Math.max(0, 90 - (Date.now() - last))); };
  function hook() {
    const e = ed(), B = bb(); if (!e || !B || !B.onView) return void setTimeout(hook, 300);
    // the editor asks at each draw: only for the text the overlay was made for (an edit shows the drawing as typed until the next look)
    e.liveSchematic = () => shown && shown.buf === e.buf && shown.ver === e.buf.version ? shown : null;
    { const b = document.getElementById('live-btn'); if (b) b.classList.toggle('on', !!on); }
    { const b = document.getElementById('live-amps-btn'); if (b) b.classList.toggle('on', !!amps); }
    B.onView((v, pressed) => soon(false));
    e.on('change', () => soon(false));
    const p = P(); if (p && p.on) { try { p.on('active', () => soon(true)); } catch (x) {} try { p.on('top', () => soon(true)); } catch (x) {} }
  }
  // (lane 5, comfort A) WHAT IS IN THE HAND IS DROPPED BY ESC, in the drawing as in the Breadboard window: a drawn pot (or a light) being dragged goes back where
  // it was, a generator's figure too - and the mouse, still held, moves it no more. The key is taken here, before the editor, only while something is in the hand.
  if (typeof window !== 'undefined') window.addEventListener('keydown', e => { if (e.key !== 'Escape' || (!turn && !gturn)) return; const b = bb();
    if (turn) { if (b && turn.moved) b.setPart(turn.id, { [turn.key]: turn.pos0 }); turn = null; }
    if (gturn) { if (b && gturn.moved && gturn.what !== 'kind') setSpec(b, gturn.id, { [gturn.what]: gturn.v0 }); gturn = null; genPre = null; }
    e.preventDefault(); e.stopPropagation(); soon(true); }, true);
  window.spin2liveschem = {
    get on() { return on; }, get shown() { return shown; }, get amps() { return amps; },
    setAmps(v) { amps = !!v; try { localStorage.setItem('spin2.liveschem.amps', amps ? '1' : '0'); } catch (e) {} soon(true); return amps; },
    set(v) { on = !!v; try { localStorage.setItem('spin2.liveschem', on ? '1' : '0'); } catch (e) {} soon(true); return on; },
    refresh: () => soon(true),
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hook); else hook();
})();
