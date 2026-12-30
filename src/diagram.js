// ─────────────────────────────────────────────────────────────────────────────
//  Diagram characters (v253-pre10; Chip, 16 Dec 2026: "a schematic editor, virtual breadboard relationship" - step 1,
//  his yes to the picture: Edit > Diagram…, tools act in comments only, everything overwrites cells and nothing
//  shifts text, two rows for every waveform character, "aside from box, there is table").
//  A window of the Parallax font's diagram characters arranged by what they make, and tools that draw with them IN A
//  COMMENT of the file in the editor:
//    Wire    click, move, click (16 Dec 2026, Chip: "once a point in the editor is clicked and the mouse moves, the
//            new wire should follow from the last click point. Another click will set a point and a move will
//            continue the line from the last click point, possibly making a corner. If the same point is clicked
//            twice, the wire ends. If a click occurs on another wire, a connection is made."): each stretch from the
//            last point to the mouse has one bend at most; Esc ends the wire at its last point; a press dragged and
//            let go somewhere else ends it there (the old drag). Two clicks on a crossing or a tee with no wire
//            laid: its connection point on / off (joinToggle). The corner, tee or joined (dotted) character of
//            every cell is chosen from the wires that meet there. Straight across another wire: a plain crossing
//            (not joined). Wires do not write over parts or text. THE WHOLE WIRE IS ONE UNDO STEP: every move takes
//            it back and draws it again from the text as it was at the first click (see wireDraw).
//    Table   as Wire, but lines meet in the plain tees and the plain crossing: the dividers of a table.
//    Box     drag: a rectangle of the plain wire characters (a box shares its edges with what is there).
//    Thick box  drag: a rectangle of the thick box's eight pieces (v256-pre7: rounded corners 4 5 6 7, the top and
//            bottom bars 16 17, the walls 18 19 - not in the Parallax font). It writes on blank cells and on its own
//            kind only: a wire, a part or a letter in its way is left as it is.
//            (16 Dec 2026: THE ERASE TOOL IS GONE - Chip, once Delete erased a selection: "that means we don't need X
//            erase, right?") Delete / Backspace: the rectangle's cells are blanked, and a wire that led into one
//            loses that arm. Ctrl+C / Ctrl+X: its text to the clipboard. Ctrl+V: a block of text put in at the mouse.
//    Select  drag: a rectangle; drag inside it: its cells move, and the wires that join it stay joined (moveBlock).
//    a part  click: its one, two or three characters, with the character that sits in the wire under the mouse.
//            A part of Sideways, Upright or Transistors dragged: a wire is drawn out of it (see `leads`).
//            A waveform piece dragged to the side: what joins it goes on from it (see STEADY). A wire's end
//            dragged: its wire is drawn with it (see `end`).
//  The recipes are the knowledge base's (guides/diagram-characters.md, tools/kb-diagram/make.py): keep them the same.
//    Symbols a box of the 23 label characters (see SYMS): a pick is in hand as a part is; it goes anywhere in the file.
//  One drag is one undo step (each move takes the last one back and writes the new one).
//  window.spin2diagram: { open(), close(), tool(name), tools, parts, el, cellAt(e), isComment(r, c) }
// ─────────────────────────────────────────────────────────────────────────────
(() => {
  if (typeof document === 'undefined') return;
  const C = n => String.fromCharCode(0xF000 + n), H = '─', V = '│';
  // the wire characters: which sides they reach (N 1, E 2, S 4, W 8) and whether they are joined (a dot)
  const WIRE = { '─': [10, 0], '│': [5, 0], '┌': [6, 0], '┐': [12, 0], '└': [3, 0], '┘': [9, 0], '├': [7, 0], '┤': [13, 0], '┬': [14, 0],
    '┴': [11, 0], '┼': [15, 0], '┣': [7, 1], '┫': [13, 1], '┳': [14, 1], '┻': [11, 1], '╋': [15, 1] };
  const PLAIN = {}, DOT = {}; for (const k in WIRE) (WIRE[k][1] ? DOT : PLAIN)[WIRE[k][0]] = k;
  const bits = p => (p & 1) + (p >> 1 & 1) + (p >> 2 & 1) + (p >> 3 & 1);
  const charFor = (p, dot) => { const n = bits(p); return !n ? ' ' : n === 1 ? (p & 10 ? H : V) : n === 2 ? PLAIN[p] : (dot ? DOT : PLAIN)[p]; };

  // name, the characters, which of them sits in the wire (under the mouse), the text under its button
  const P = (name, chars, at, label) => ({ name, chars, at: at || 0, label: label || name });
  // (v258-pre1; Chip, 20 Dec 2026, 04:13 - 05:28, of mock-ups: "Looks good." - "That all looks good." - "give Active a 2nd line and
  // also move the active switches there" - "Move the FETs down to the line below and you can save a column") THE ROWS ARE PASSIVE,
  // ACTIVE (two lines) and CONTROLS, in EIGHT COLUMNS; the crystal is gone ("it's confusing to present and not support" - the reader
  // still knows it and passes it over). null: an empty place, so that ACTIVE's second line starts a line of its own. THE FOUR
  // CHIPS' BUTTONS (op-amp, comparators, regulator) COME WITH THE PARTS THEMSELVES: nothing is shown that is not supported.
  const GAP = null;
  // (v258-pre2) a box dropped ready-made: rows of 13 inside walls, a wire into the left wall on the rows `lp`, out of the right wall on `rp`
  // (from 1), and one out of the bottom wall's middle when `gnd`; its designator (U1 ...) is made the next free one when it is dropped
  // (v258-pre9; Chip, 21 Dec 2026: "How do we give the users all these options for the Gen button and box?" - the seven
  // waveforms; "for the sweep, default should be f0=100kHz, f1=1MHz, dur=100us. For the sine/square/triangle/saw, default
  // should be 100KHz ... it is going to take too long to see a 1kHz signal, but a 100KHz will show up right away.") A GEN BOX
  // IS WRITTEN FROM ITS SETTINGS: 13 cells inside as the other boxes are, its name and pin on the first line, gen and the
  // waveform on the second, then the figures that waveform uses, two to a line where they fit. The Gen button's menu drops
  // one of each; a double-click on a box already drawn opens a form that writes it again (genForm).
  const GEN_KINDS = ['dc', 'sine', 'square', 'triangle', 'saw', 'sweep', 'noise'];
  const GEN_DEF = { dc: { v: '3.3V' }, sine: { v: '1.65V', amp: '\u00B11V', f: '100kHz' }, square: { v: '1.65V', amp: '\u00B11V', f: '100kHz', duty: '50%' },
    triangle: { v: '1.65V', amp: '\u00B11V', f: '100kHz' }, saw: { v: '1.65V', amp: '\u00B11V', f: '100kHz' },
    sweep: { v: '1.65V', amp: '\u00B11V', f0: '100kHz', f1: '1MHz', dur: '100us' }, noise: { v: '1.65V', rms: '0.1V' } };
  const GEN_W = 13;
  // the inside of a Gen box, line by line (each w cells): null when a word is wider than the box
  function genInner(g, w) {
    w = w || GEN_W; const pm = a => (a && !/^(\u00B1|\+-|\+\/-)/.test(a) ? '\u00B1' + a.replace(/^[+-]/, '') : a);
    const pairs = [[g.id || '', g.pin || 'out'], ['gen', g.kind]], one = (...t) => pairs.push([t.join(' ')].concat(['']).slice(0, 2)), k = g.kind;
    if (k === 'dc') pairs.push([g.v || '', '']);
    else if (k === 'noise') pairs.push([g.v || '', '']);
    else { pairs.push([g.v || '', pm(g.amp) || '']); if (k !== 'sweep') pairs.push([g.f || '', '']); }
    if (k === 'square') one('duty=' + (g.duty || '50%'));
    if (k === 'sweep') { one('f0=' + (g.f0 || '')); one('f1=' + (g.f1 || '')); one('dur=' + (g.dur || '')); if (g.log) one('log'); }
    if (g.phase && !/^0(\.0*)?\s*(\u00B0|deg)?$/.test(g.phase) && k !== 'dc' && k !== 'noise') one('phase=' + g.phase);
    if (g.rms && (k === 'noise' || !/^0(\.0*)?V?$/.test(g.rms))) one('rms=' + g.rms);
    if (g.r) one('r=' + g.r);
    for (const x of g.rest || []) one(x);
    const out = [];
    for (const [a, b] of pairs) {
      if (!a && !b) continue;
      if (a.length + b.length + 3 <= w) out.push(' ' + a + ' '.repeat(w - 2 - a.length - b.length) + b + ' ');
      else if (a.length + b.length + 2 <= w) out.push(' ' + a + ' ' + b);
      else { for (const t of [a, b]) if (t) { if (t.length + 2 > w) return null; out.push((' ' + t).padEnd(w, ' ')); } }
    }
    return out;
  }
  const genBlock = g => { const inn = genInner(g); return ['\u250C' + H.repeat(GEN_W) + '\u2510'].concat(inn.map((t, i) => '\u2502' + t + (i ? '\u2502' : '\u251C' + H)), ['\u2514' + H.repeat(GEN_W) + '\u2518']); };
  const genOf = k => Object.assign({ id: 'GEN1', pin: 'out', kind: k }, GEN_DEF[k]);
  // the waveforms' pictures in the menu: two whole periods each (his: "The period needs to be consistent."), the saw with a
  // vertical at each end as the square has ("Add verticals onto the ends of the saw wave like the square wave has.")
  const GEN_PIC = (() => {
    let chirp = 'M2 13', noise = 'M2 13', s = 7;
    for (let x = 2; x <= 40; x += 0.5) { const t = (x - 2) / 38; chirp += ` L${x.toFixed(1)} ${(13 - 8 * Math.sin(2 * Math.PI * (1.2 * t + 3.2 * t * t))).toFixed(2)}`; }
    for (let x = 3; x <= 40; x += 1.5) { s = (s * 1103515245 + 12345) % 2147483648; noise += ` L${x} ${(13 + (s / 2147483648 - 0.5) * 16).toFixed(1)}`; }
    const d = { dc: 'M2 8H40', sine: 'M2 13Q6.75 -1 11.5 13T21 13T30.5 13T40 13', square: 'M2 21V5H11.5V21H21V5H30.5V21H40V5', triangle: 'M2 21L11.5 5L21 21L30.5 5L40 21',
      saw: 'M2 5V21L21 5V21L40 5V21', sweep: chirp, noise }, S = 'stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round"';
    const o = {}; for (const k of GEN_KINDS) o[k] = `<svg width="42" height="26" viewBox="0 0 42 26" aria-hidden="true"><path ${S} stroke-width="1.5" d="${d[k]}"/>${k === 'dc' ? `<path ${S} stroke-width="1" stroke-dasharray="2 2" opacity=".5" d="M2 21H40"/>` : ''}</svg>`;
    return o;
  })();
  // (v258-pre9; Chip: "These symbols are way undersized and unreadable. These should fill the area like the other larger symbols
  // do and have the '+' and '-' marks on them." - mocked up over four tries, "These look good now. Make pre9.") Drawn pictures
  // for the boxes' buttons; the part's own characters (chars) are unchanged.
  const ICONS = (() => {
    const S = 'stroke="currentColor" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"';
    const tri = `<path ${S} d="M6.5 0.3L38.5 15L6.5 29.7Z"/><path ${S} d="M2 9.5h4.5M2 20.5h4.5M38.5 15h4"/>`;
    const pm = `<path ${S} stroke-width="1.4" d="M9.8 9.5h4.4M12 7.3v4.4M9.8 20.5h4.4"/>`;
    const svg = (vb, body, h = 30) => `<svg width="44" height="${h}" viewBox="${vb}" aria-hidden="true">${body}</svg>`;
    const comp = svg('0 0 44 30', tri + pm + `<path ${S} stroke-width="1.3" d="M17.5 18h3.6v-6h3.6"/>`);
    // Gen (his 00:28: "Make it look like Vreg, but with no left pin and a sine wave where 'REG' is in Vreg")
    const gnd = `<path ${S} d="M22 18.5v8M16.5 26.5h11M19 29.2h6M21.2 31.9h1.6"/>`, box = `<rect ${S} x="10" y="1.5" width="24" height="17" rx="1.5"/>`;
    // (v258-pre16; Chip: "Let's make this arrow solid and 50% bigger." - of the two shown, "B, for sure.") Select: a solid pointer
    const pointer = '<svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path fill="currentColor" d="M5 2 L5 18.5 L9.2 14.6 L12.2 21 L15 19.7 L12.1 13.4 L17.8 13.2 Z"/></svg>';
    return { 'Select': pointer, 'Gen': svg('0 -0.5 44 34', box + gnd + `<path ${S} d="M34 10h8"/><path ${S} stroke-width="1.5" d="M15.6 10Q18.8 2.6 22 10T28.4 10"/>`, 34),
      'Op-amp': svg('0 0 44 30', tri + pm), 'Comp': comp, 'Comp OC': comp,
      'Vreg': svg('0 -0.5 44 34', `<rect ${S} x="10" y="1.5" width="24" height="17" rx="1.5"/><path ${S} d="M2 10h8M34 10h8M22 18.5v8M16.5 26.5h11M19 29.2h6M21.2 31.9h1.6"/><text x="22" y="13" text-anchor="middle" font-family="Bench UI, system-ui,sans-serif" font-size="8.2" font-weight="700" fill="currentColor">REG</text>`, 34) };
  })();
  function BOX(name, glyph, idp, inner, lp, rp, hint, gnd) {
    const top = ' \u250C' + H.repeat(13) + '\u2510', bot = ' \u2514' + (gnd ? H.repeat(6) + '\u252C' + H.repeat(6) : H.repeat(13)) + '\u2518';
    const rows = [top].concat(inner.map((t, i) => (lp.includes(i + 1) ? H + '\u2524' : ' \u2502') + t + (rp.includes(i + 1) ? '\u251C' + H : '\u2502')), [bot]).concat(gnd ? ['        \u2502'] : []);
    return Object.assign(P(name, glyph, 0, name), { block: rows, idp, hint });
  }
  const GROUPS = [
    ['Passive', [P('Resistor', C(189) + C(190)), P('Resistor upright', C(188), 0, 'Resistor'), P('Capacitor', C(171)), P('Capacitor upright', C(172) + C(173) + C(174), 1, 'Capacitor'),
      P('Inductor', C(183) + C(184)), P('Inductor upright', C(182), 0, 'Inductor'), P('Supply', C(23)), P('Ground', C(24))]],
    // the upright diode and LED, anode on top: three characters side by side, the wire through the middle one (156 157 158 / 159)
    ['Active', [P('Diode', C(166) + C(167)), P('Diode upright', C(156) + C(157) + C(158), 1, 'Diode'), P('LED', C(166) + C(168)), P('LED upright', C(156) + C(157) + C(159), 1, 'LED'),
      P('Phototransistor', C(29) + C(30), 1, 'Photo'), P('NPN', C(28) + C(30), 1), P('PNP', C(28) + C(31), 1), GAP,
      // (v256-pre7) THE FETS ARE PUT WITH THE ARROWED RIGHT PIECE (20 for the N-FET, 21 for the P-FET: the arrow is on the source);
      // the recipe before - 25 27, 26 27 - is still a part to Select (OLD below) and to the reader.
      P('N-FET', C(25) + C(20), 1), P('P-FET', C(26) + C(21), 1),
      // (v256-pre11) A SWITCH WORKED BY A WIRE IS THREE characters: a wire, then 18 27 (drawn open) or 14 27 (drawn closed: 14 is 19's
      // bar with a lead in its left half). The switch before - the tee and 27 - is in OLD: still a part.
      P('Switch open', H + C(18) + C(27), 2, 'Sw open'), P('Switch closed', H + C(14) + C(27), 2, 'Sw closed'),
      // (v258-pre2; Chip, 05:20 - 05:36: "I think we need both comparators"; his rules for the boxes: left words ONE SPACE from the left
      // wall, right words ending ONE SPACE from the right wall; every box has a centre character - an odd inner width, 13 - so a word
      // such as gnd goes down the middle, its wire on the centre column. THE OP-AMP, THE COMPARATORS AND THE REGULATOR ARE BOXES,
      // dropped ready-made; their supplies, vcc and vee, are drawn only when they are not 3.3 V and ground (centred, top and bottom).
      BOX('Op-amp', '\u25B7', 'U', [' in+     out ', ' in-   LM358 ', ' opamp    U1 '], [1, 2], [1], 'Op-amp: click drops an op-amp\'s box (LM358: change the part number, or take it out for an ordinary rail-to-rail one). Its pins in+ in- out; vcc and vee, centred at its top and bottom, when they are not 3.3 V and ground.'),
      BOX('Comp', '\u22B3', 'U', [' in+     out ', ' in-         ', ' comp     U2 '], [1, 2], [1], 'Comp: click drops a comparator\'s box: its output high while in+ is above in-, low while below (push-pull). A part number may be added: MCP6541.'),
      BOX('Comp OC', '\u22B3\u23DA', 'U', [' in+     out ', ' in-   LM393 ', ' comp oc  U3 '], [1, 2], [1], 'Comp OC: click drops an open-collector comparator\'s box (LM393): its output only pulls down - give it a pull-up resistor.'),
      BOX('Vreg', '\u2393', 'U', [' in      out ', ' vreg   3.3V '], [1], [1], 'Vreg: click drops a voltage regulator\'s box: out held at 3.3V above ground while in is high enough (its ground is GND; a gnd pin may be added to the box). A part number may be added: LM1117-3.3, MCP1700-3.3, LM7805.')]],
    // CONTROLS: what a click or a drag works while it runs (the live schematic)
    ['Controls', [
      // (v257-pre14) A POTENTIOMETER, of the Parallax font's own characters: the upright resistor with an output arrow into its side
      P('Pot', C(187) + C(188), 1, 'Pot'), P('Pot right', C(188) + C(186), 0, 'Pot'),
      // (v258-pre1) THE LDR: the light falling in from the left of the upright resistor (164 188)
      P('LDR', C(164) + C(188), 1, 'LDR'),
      // A BUTTON IS TWO CHARACTERS (18 27 open, 19 27 closed)
      P('Button open', C(18) + C(27), 1, 'Open'), P('Button closed', C(19) + C(27), 1, 'Closed'),
      // (v258-pre1) THE TOGGLE SWITCH (SPDT): a wire, its arm (2 up, 3 down), then 27's two contacts. One button (arm up); a click on a
      // placed one with it in hand flips its arm.
      Object.assign(P('Toggle', H + C(2) + C(27), 2, 'Toggle'), { hint: 'Toggle: click puts a toggle switch - its common from the left, a throw above and below. A click on one already drawn turns its arm over.' }),
      // (v258-pre1) THE GENERATOR IS A BOX AND A CONTROL (he: "presented in a box with setup and value info" - "present it as a
      // control so it can be modified live like the pot"): the button drops the box; its words are its line's
      Object.assign(P('Gen', '\u223F', 0, 'Gen'), { idp: 'GEN', gen: 'sine', hint: 'Gen: pick a waveform (sine is in hand); click drops its box: its words are its settings, out its pin. Double-click a box to change it. Running, drag a figure up or down.', block: genBlock(genOf('sine')) })]],
    // (Chip, 16 Dec 2026, with a picture: "Can we arrange the buttons like this?") The Ends: both inputs, both outputs, both
    // stops, then the tall arrows. The Waveform in two rows of eight, each piece over its opposite.
    ['Ends', [P('Input left', C(169), 0, 'Input'), P('Input right', C(170), 0, 'Input'), P('Output left', C(186), 0, 'Output'), P('Output right', C(187), 0, 'Output'),
      P('Stop left', C(175), 0, 'Stop'), P('Stop right', C(180), 0, 'Stop'), P('Arrow up', C(160), 0, 'Up'), P('Arrow down', C(162), 0, 'Down')]],
    ['Waveform', [P('High', C(134)), P('High to low', C(133), 0, 'H→L'), P('Low to bus', C(131), 0, 'L→B'), P('Bus', C(139)),
      P('Bus to high', C(138), 0, 'B→H'), P('High to float', C(136), 0, 'H→F'), P('Float to bus', C(143), 0, 'F→B'), P('Float to high', C(142), 0, 'F→H'),
      P('Low', C(129)), P('Low to high', C(130), 0, 'L→H'), P('High to bus', C(135), 0, 'H→B'), P('Bus crossing', C(128), 0, 'Cross'),
      P('Bus to low', C(137), 0, 'B→L'), P('Low to float', C(132), 0, 'L→F'), P('Bus to float', C(140), 0, 'B→F'), P('Float to low', C(141), 0, 'F→L')]],
  ];
  const ROW = name => GROUPS.find(g => g[0] === name)[1].filter(Boolean), PART = name => GROUPS.flatMap(g => g[1]).find(p => p && p.name === name);
  // (v253-pre11; Chip: "When we select a waveform char, and then drag left or right, it should not repeat the same char,
  // but the type that would connect before (for drag left) or the type that would come after (drag right).") What goes
  // on from a one-character part along a drag to the side: a waveform piece is followed by the steady line of the state
  // on its right and led up to by the steady line of the state on its left; a wire's end by the wire.
  const STEADY = [C(129), C(134), C(139), H];                     // low, high, bus, float
  for (const p of ROW('Waveform')) { const n = p.chars.charCodeAt(0) - 0xF000, from = n === 128 ? 2 : (n - 129) >> 2, to = n === 128 ? 2 : (n - 129) & 3; p.cont = { l: STEADY[from], r: STEADY[to] }; }
  // (v253-pre13; Chip, of the Ends: "These characters don't drag and draw like they should.") An end of a wire: `end` is
  // the way its wire leaves it. Dragged that way it stays where the press was and the wire is drawn out to the mouse;
  // dragged the other way it goes with the mouse and the wire is drawn back to where the press was - so an arrow to the
  // right dragged right is a wire with its arrow at the mouse. The tall arrows the same, up and down.
  for (const p of ROW('Ends')) p.end = /left$/.test(p.name) ? { dr: 0, dc: 1 } : /right$/.test(p.name) ? { dr: 0, dc: -1 } : /up$/.test(p.name) ? { dr: 1, dc: 0 } : { dr: -1, dc: 0 };
  // (v253-pre16; Chip, of Sideways, Upright and Transistors: "These can all be made draggable with wires, as well.") A part
  // stays where it is put and a drag draws a wire out of it, with one bend, to the mouse: `leads` says which ways a wire
  // may leave it - a sideways part to the left and right of its characters; an upright one up and down from the
  // character in the wire (the supply only down, the ground only up); a transistor up and down from its channel, and
  // its gate / base straight to the left.
  // (v253-pre19; Chip, of the transistors: "If these are clicked and dragged right, start a wire place the part where the
  // drag ends. Same things can be done vertically for supply and ground.") `tail` is the way from the part to the wire
  // that such a drag lays: a transistor dragged to the right is put where the drag ends, its gate / base wire run back to
  // where the press was (across first, then up or down, into the gate); the supply dragged up and the ground dragged
  // down likewise, at the end of an upright wire.
  // (v253-pre23; Chip: "The switch component needs to be click-and-draggable left and right, too.") The switch is drawn
  // as the transistors are - its first character reaches out to the left - and drags as they do. The phototransistor
  // has no base: no wire to its left, and it is not put at the end of one. (v258-pre1: by name, as the rows have changed.)
  const SIDEWAYS = new Set(['Resistor', 'Capacitor', 'Inductor', 'Diode', 'LED']);
  const ARMED = new Set(['N-FET', 'P-FET', 'NPN', 'PNP', 'Pot', 'Switch open', 'Switch closed', 'Toggle']);      // (a wire into the side of it: up, down and left)
  for (const [, parts] of GROUPS) for (const p of parts) { if (!p || p.block || p.end || p.cont) continue;
    if (SIDEWAYS.has(p.name)) p.leads = 'lr';
    else if (ARMED.has(p.name)) { p.leads = 'udl'; p.tail = { dr: 0, dc: -1 }; }
    else if (p.name === 'Pot right') p.leads = 'udr';      // (its wiper's wire leaves to the right)
    else if (p.name === 'Supply') { p.leads = 'd'; p.tail = { dr: 1, dc: 0 }; }
    else if (p.name === 'Ground') { p.leads = 'u'; p.tail = { dr: -1, dc: 0 }; }
    else p.leads = 'ud'; }
  const OLD = [C(25) + C(27), C(26) + C(27), '┤' + C(27), C(14) + C(27), H + C(3) + C(27)];      // (v258: the toggle with its arm down, as a click leaves it)                   // recipes no longer on a button, still parts in a drawing
  const TOOLS = [
    { name: 'Select', glyph: '↖', hint: 'Select: drag a rectangle - from anywhere, a thick box\'s wall too (a press on a part takes the part and its labels) and drag it to move it: its wires follow, from whichever side they now meet it (red: it would land on something). Delete erases it. Ctrl+C, Ctrl+X, Ctrl+V: copy, cut, paste at the mouse.' },
    { name: 'Wire', glyph: H + '┳' + H, hint: 'Wire: click, move, click to set a corner. The same spot twice, or another wire, ends it (Esc too). Double-click a crossing or a tee: its dot on or off.' },
    { name: 'Table', glyph: H + '┼' + H, hint: 'Table: click, move, click, as Wire. Lines meet in plain tees and crossings, as the dividers of a table do.' },
    { name: 'Box', glyph: '┌' + H + '┐', hint: 'Box: drag a rectangle.' },
    { name: 'Thick box', glyph: C(4) + C(16) + C(5), label: 'Thick', hint: 'Thick box: drag a rectangle. A box with thick walls and round corners, for a chip (these eight characters are not in the Propeller Tool\'s font: it shows blanks).' },
  ];
  // (16 Dec 2026; Chip, with a picture of the Propeller Tool's 23 label characters: "a slightly-different-colored box in the
  // upper-right of the Diagram characters pane and when you click on it, it lets you select one of the 23 symbols in a
  // temporary box laid over the other stuff ... My only concern is that it doesn't waste a bunch of space" - then, of
  // what was drawn for him: "Do what you think is right.") THE SYMBOLS: one button at the right end of the Tools row;
  // a press drops a box of the 23 over the rows below; a pick shuts the box and puts the symbol IN HAND as a part is
  // (the button shows it), so nothing covers the window while it is placed, and it can be placed again and again.
  // A symbol is ordinary text and goes ANYWHERE in the file: in a comment it overwrites the cell, as everything of
  // this window does (a drawing stays in line); outside a comment it is INSERTED there, as if typed (see onDown).
  // All are the characters' usual codes; the -1 is the Parallax font's own (its character 22, U+F016).
  const SYMS = [['Plus or minus', '±'], ['Times', '×'], ['Divide', '÷'], ['About equal', '≈'], ['Square root', '√'], ['Infinity', '∞'], ['Delta', 'Δ'], ['Sigma', 'Σ'],
    ['Micro', 'µ'], ['Pi', 'π'], ['Omega', 'Ω'], ['To the minus one', C(22)], ['Superscript 1', '¹'], ['Squared', '²'], ['Cubed', '³'], null,
    ['Left arrow', '←'], ['Right arrow', '→'], ['Up arrow', '↑'], ['Down arrow', '↓'], ['Left triangle', '◀'], ['Right triangle', '▶'], ['Block', '\u2023'], ['Bullet', '•']]
    .map(q => q && { name: q[0], chars: q[1], at: 0, label: q[0], sym: true, hint: q[1] + ' ' + q[0] + ': click puts it there - over the cell in a comment, inserted anywhere else. Esc puts it down; Symbols has the others.' });
  const SYM_REST = 'Ω±√';
  // the Gen menu's waveforms: each a part in hand as Gen is (sine IS the Gen button's part)
  const GEN_TOOLS = GEN_KINDS.map(k => k === 'sine' ? null : Object.assign(P('Gen ' + k, '\u223F', 0, k), { idp: 'GEN', gen: k, hint: 'Gen ' + k + ': click drops a ' + k + ' generator\'s box; its words are its settings. Double-click a box to change it.', block: genBlock(genOf(k)) }));
  const genTool = k => (k === 'sine' ? GROUPS.find(g => g[0] === 'Controls')[1].find(q => q && q.name === 'Gen') : GEN_TOOLS[GEN_KINDS.indexOf(k)]);
  const IDLE = 'Pick a tool or a part, then click or drag in a comment. Click it again (or press Esc) to go back to typing. A drag past the top or bottom of a { } comment adds lines to it.';
  const ed = () => window.editor;
  let el = null, tool = null, sel = null, mark = null, selBad = false;      // tool: a TOOLS entry or a part; sel: { r0, c0, r1, c1 } the Select rectangle
  // (v253-pre25; Chip: "Does undo work with all these features we've added?") A drag shows itself by writing the text and
  // taking it back at every move: what is taken back must not stay behind as something Redo could bring back (a wire
  // started and given up with Esc did). And when the text is changed by anything but these tools - an Undo, typing -
  // the Select rectangle is let go: it would be marking cells that are no longer what was selected.
  let busy = 0;
  const takeBack = () => { const b = ed().buf; busy++; try { b.undo(); b.redoStack.pop(); } finally { busy--; } };
  let hover = null;                                         // the cell the mouse was last over with Select in hand (where a paste goes)
  let wire = null, dot = null;                              // a wire being laid by clicks (see wireStart); the mark on its last point

  // ── the text as a grid ──
  // which cells are comment: a line's { ... } depth at its start, and where a ' comment begins on it
  function commentMap(lines) {
    const depth0 = new Int32Array(lines.length + 1), tick = new Int32Array(lines.length).fill(-1), spans = [];
    let d = 0;
    for (let r = 0; r < lines.length; r++) {
      depth0[r] = d; const t = lines[r], sp = []; let inStr = false, from = d ? 0 : -1;
      for (let c = 0; c < t.length; c++) {
        const ch = t[c];
        if (d) { if (ch === '{') d++; else if (ch === '}' && !--d) { sp.push([from, c + 1]); from = -1; } continue; }
        if (inStr) { if (ch === '"') inStr = false; continue; }
        if (ch === '"') inStr = true; else if (ch === '{') { d = 1; from = c; } else if (ch === "'") { tick[r] = c; break; }
      }
      if (d && from >= 0) sp.push([from, Infinity]);
      spans.push(sp);
    }
    depth0[lines.length] = d;
    const fn = (r, c) => r >= 0 && r < lines.length && ((tick[r] >= 0 && c > tick[r]) || spans[r].some(s => c >= s[0] && c < s[1]));
    // the { } comment of several lines that line r is in: S the line it opens on, E the line it closes on
    fn.span = r => { if (r < 0 || r >= lines.length || !(depth0[r] > 0 || depth0[r + 1] > 0)) return null; let S = r, E = r; while (S > 0 && depth0[S] > 0) S--; while (E < lines.length - 1 && depth0[E + 1] > 0) E++; return E > S ? { S, E } : null; };
    return fn;
  }
  // (v253-pre18; Chip: "If something is getting dragged up or down, beyond the block comment, can you insert extra lines to
  // accommodate it?") A DRAG THAT GOES PAST THE TOP OR THE BOTTOM OF ITS { } COMMENT MAKES THE COMMENT LONGER: blank lines
  // are put in after the line it opens on, or before the line it closes on - as many as the drag is past it (60 at most),
  // fewer again as it comes back, none left when it ends inside. It is all one undo step with the drawing.
  // A session is the text at the press (base) and the comment the press was in. Every place in a session is in BASE
  // rows: a row on or above the opening line (S), or on or below the closing one (E), is a row that is not there yet.
  // stage() makes the text with the lines put in for the rows asked for, and map() takes a base place to its place in
  // that text. A press ON the opening or closing line itself draws there, and does not grow the comment that way.
  const GROW = 60;
  function Sess(base, a, grow) { const ok = commentMap(base), sp = grow ? ok.span(a.r) : null; return { base, ok, S: sp ? sp.S : -1, E: sp ? sp.E : -1, top: !!sp && a.r > sp.S, bot: !!sp && a.r < sp.E, nTop: 0, nBot: 0, map: p => p }; }
  // a place the mouse is at in the text as it stands now (with the session's lines in it), as a base place
  const toBase = (ss, p) => (ss.top && p.r > ss.S ? { r: p.r - ss.nTop, c: p.c } : p);
  function stage(ss, rows) {
    const lo = Math.min(...rows), hi = Math.max(...rows);
    const nTop = ss.top && lo <= ss.S ? Math.min(ss.S - lo + 1, GROW) : 0, nBot = ss.bot && hi >= ss.E ? Math.min(hi - ss.E + 1, GROW) : 0;
    const lines = ss.base.slice(); if (nBot) lines.splice(ss.E, 0, ...Array(nBot).fill('')); if (nTop) lines.splice(ss.S + 1, 0, ...Array(nTop).fill(''));
    ss.nTop = nTop; ss.nBot = nBot;
    ss.map = p => ({ r: Math.min(ss.top ? Math.max(p.r, ss.S - nTop + 1) : p.r, ss.bot ? ss.E + nBot - 1 : Infinity) + nTop, c: p.c });
    return { g: Grid(lines), ok: commentMap(lines), map: ss.map };
  }
  function commitS(ss, st) {
    if (!ss.nTop && !ss.nBot) return commit(ss.base, st.g);
    const e = ed(), text = st.g.lines.slice(ss.S, ss.E + ss.nTop + ss.nBot + 1).map((t, i) => (st.g.touched.has(ss.S + i) ? t.replace(/ +$/, '') : t)).join('\n');
    busy++; try { e.buf.replace({ line: ss.S, ch: 0 }, { line: ss.E, ch: ss.base[ss.E].length }, text, { ...e.sel }, null); } finally { busy--; }
    return true;
  }
  function Grid(lines) {
    const L = lines.slice(), touched = new Set();
    return { lines: L, rows: L.length,
      get: (r, c) => (r >= 0 && r < L.length && c >= 0 && c < L[r].length ? L[r][c] : ' '),
      set(r, c, ch) { if (r < 0 || r >= L.length || c < 0) return; let t = L[r]; if (c >= t.length) { if (ch === ' ') return; t = t.padEnd(c, ' ') + ch; } else t = t.slice(0, c) + ch + t.slice(c + 1); if (t !== L[r]) { L[r] = t; touched.add(r); } },
      touched };
  }
  // write a grid's changed lines into the buffer as one step (trailing blanks the drawing left are trimmed)
  function commit(base, g) {
    const rs = [...g.touched].filter(r => g.lines[r].replace(/ +$/, '') !== base[r]).sort((a, b) => a - b);
    if (!rs.length) return false;
    const e = ed(), a = rs[0], b = rs[rs.length - 1], text = g.lines.slice(a, b + 1).map((t, i) => (g.touched.has(a + i) ? t.replace(/ +$/, '') : t)).join('\n');
    busy++; try { e.buf.replace({ line: a, ch: 0 }, { line: b, ch: base[b].length }, text, { ...e.sel }, null); } finally { busy--; }
    return true;
  }
  function cellAt(ev) {
    const e = ed(), r = e.scroller.getBoundingClientRect();
    const x = ev.clientX - r.left + e.scroller.scrollLeft - e.gutterW - e.padLeft, y = ev.clientY - r.top + e.scroller.scrollTop;
    const line = e.lineAtY(Math.max(0, y)), { xs } = e.layout(line), n = xs.length - 1, cell = e.adv * e.fontSize;
    let c = 0;
    if (x >= xs[n]) c = n + Math.floor((x - xs[n]) / cell); else for (let i = 0; i < n; i++) if (xs[i + 1] > x) { c = i; break; }
    return { r: line, c: Math.max(0, c) };
  }
  // a cell's place on the screen (for the Select rectangle)
  function cellBox(r, c) {
    const e = ed(), R = e.scroller.getBoundingClientRect(), { xs } = e.layout(r), n = xs.length - 1, cell = e.adv * e.fontSize;
    return { x: R.left + e.gutterW + e.padLeft - e.scroller.scrollLeft + (c <= n ? xs[c] : xs[n] + (c - n) * cell), y: R.top + e.tops[r] - e.scroller.scrollTop, w: cell, h: e._lineHeight(r) };
  }

  // ── what the tools do to a grid ──
  // a wire from a to b with one bend (across first when the drag began sideways); plain: no dots (Table)
  function route(a, b, acrossFirst) {
    const out = [], step = (r, c) => { const l = out[out.length - 1]; if (!l || l.r !== r || l.c !== c) out.push({ r, c }); };
    const across = (r, c0, c1) => { for (let c = c0; c !== c1; c += Math.sign(c1 - c0)) step(r, c); step(r, c1); };
    const down = (c, r0, r1) => { for (let r = r0; r !== r1; r += Math.sign(r1 - r0)) step(r, c); step(r1, c); };
    if (acrossFirst) { across(a.r, a.c, b.c); down(b.c, a.r, b.r); } else { down(a.c, a.r, b.r); across(b.r, a.c, b.c); }
    return out;
  }
  function drawWire(g, ok, path, plain) {
    const add = new Map(), key = p => p.r + ',' + p.c, side = (p, q) => (q.r < p.r ? 1 : q.r > p.r ? 4 : q.c > p.c ? 2 : 8);
    for (let i = 0; i + 1 < path.length; i++) { const p = path[i], q = path[i + 1]; add.set(key(p), (add.get(key(p)) || 0) | side(p, q)); add.set(key(q), (add.get(key(q)) || 0) | side(q, p)); }
    for (const p of path) {
      const a = add.get(key(p)); if (!a || !ok(p.r, p.c)) continue;
      const ch = g.get(p.r, p.c), w = WIRE[ch];
      if (!w && ch !== ' ') continue;                              // a part or a letter: the wire stops at it
      const was = w ? w[0] : 0, ports = was | a;
      if (w && ports === was) continue;                            // (v258-pre7: nothing new there - a crossing stays a crossing, a dot stays as it is)
      const through = !plain && w && !w[1] && bits(ports) === 4 && (was === 10 || was === 5) && (a === 10 || a === 5);      // straight across a wire: a crossing
      g.set(p.r, p.c, charFor(ports, !plain && !through && (bits(ports) >= 3 || (w && w[1]))));
    }
  }
  function drawBox(g, ok, a, b) {
    const r0 = Math.min(a.r, b.r), r1 = Math.max(a.r, b.r), c0 = Math.min(a.c, b.c), c1 = Math.max(a.c, b.c);
    if (r1 === r0 || c1 === c0) return;
    const path = [];
    for (let c = c0; c <= c1; c++) path.push({ r: r0, c }); for (let r = r0 + 1; r <= r1; r++) path.push({ r, c: c1 });
    for (let c = c1 - 1; c >= c0; c--) path.push({ r: r1, c }); for (let r = r1 - 1; r >= r0; r--) path.push({ r, c: c0 });
    drawWire(g, ok, path, true);
  }
  // the thick box: its pieces go on blank cells and over pieces of its own kind
  const THICK = { tl: C(4), tr: C(5), bl: C(6), br: C(7), t: C(16), b: C(17), l: C(18), r: C(19) }, THICKS = new Set(Object.values(THICK));
  function drawThick(g, ok, a, b) {
    const r0 = Math.min(a.r, b.r), r1 = Math.max(a.r, b.r), c0 = Math.min(a.c, b.c), c1 = Math.max(a.c, b.c);
    if (r1 === r0 || c1 === c0) return;
    const put = (r, c, x) => { if (!ok(r, c)) return; const was = g.get(r, c); if (was === ' ' || THICKS.has(was)) g.set(r, c, x); };
    for (let c = c0 + 1; c < c1; c++) { put(r0, c, THICK.t); put(r1, c, THICK.b); }
    for (let r = r0 + 1; r < r1; r++) { put(r, c0, THICK.l); put(r, c1, THICK.r); }
    put(r0, c0, THICK.tl); put(r0, c1, THICK.tr); put(r1, c0, THICK.bl); put(r1, c1, THICK.br);
  }
  const NB = [[-1, 0, 1, 4], [0, 1, 2, 8], [1, 0, 4, 1], [0, -1, 8, 2]];      // dr, dc, my side, the neighbour's side toward me
  function erase(g, ok, a, b) {
    const r0 = Math.min(a.r, b.r), r1 = Math.max(a.r, b.r), c0 = Math.min(a.c, b.c), c1 = Math.max(a.c, b.c), inside = (r, c) => r >= r0 && r <= r1 && c >= c0 && c <= c1;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      if (!ok(r, c)) continue;
      const w = WIRE[g.get(r, c)];
      if (w) for (const [dr, dc, mine, theirs] of NB) {            // the wire beside it loses the arm that led here
        const nr = r + dr, nc = c + dc, n = WIRE[g.get(nr, nc)];
        if ((w[0] & mine) && n && (n[0] & theirs) && !inside(nr, nc) && ok(nr, nc) && bits(n[0]) > 2) g.set(nr, nc, charFor(n[0] & ~theirs, n[1] && bits(n[0]) > 3));
      }
      g.set(r, c, ' ');
    }
  }
  function place(g, ok, part, at) { for (let i = 0; i < part.chars.length; i++) { const c = at.c - part.at + i; if (ok(at.r, c)) g.set(at.r, c, part.chars[i]); } }
  // (v253-pre17; Chip: "If in Select mode and I grab a component, can the wires be made to drag with it?") THE WIRES THAT
  // JOIN THE RECTANGLE STAY JOINED, whichever way it moves. A wire joins it where a cell on its edge - a wire that
  // reaches out, or a part's terminal - has outside it a wire that reaches in (or a part's terminal: see abut): I inside, O outside, u the way out. After the move
  // by (dr, dc) the cell beside the moved I is T = O + (dr, dc). The wire is first TAKEN BACK from its end at O for as
  // long as it has not come as far out (along u) as T - cell by cell along a plain wire, round its corners; it stops at
  // a junction, a part or the wire's free end - and from the cell F it is taken back to it is drawn to T: first across
  // u, then along it, so the lead into the part is straight. So a move away or across leaves the wire whole and adds
  // to it (F = O), and a move toward it shortens it, or carries its corner along.
  // F is written anew from the arms it really has (a wire's end is a straight character, which claims two). All the
  // wires are taken back before any is drawn: one's new stretch may lie where another's old corner was.
  const isPart = ch => { const k = ch.charCodeAt(0); return k >= 0xF000 && k <= 0xF0FF; };
  // (v253-pre21) where a part's character takes a wire (N 1, E 2, S 4, W 8) - its terminals. The characters of a part of
  // several join each other and are not in it for those sides.
  const TERM = {}; for (const [m, codes] of [[8, [189, 183, 166, 25, 26, 28, 170, 187, 180, 18, 14, 2, 3]], [2, [190, 184, 167, 168, 169, 186, 175, 19]], [10, [171, 127]], [5, [188, 173, 182, 27, 30, 31, 20, 21, 157]], [4, [23, 160, 17]], [1, [24, 162, 16]]]      /* (18 19 16 17: a thick box's walls - a wire into one is its pin) */) for (const n of codes) TERM[C(n)] = m;
  const OPP = { 1: 4, 2: 8, 4: 1, 8: 2 }, STEP = { 1: [-1, 0], 2: [0, 1], 4: [1, 0], 8: [0, -1] };
  // (v258-pre7; Chip, 20 Dec 2026, of a pin label's lead moved from below its wire to above it - the lead still opening
  // downward and the wire laid through the label: "Can you think of other such things ...? We should fix these in some
  // way." - "Let's try all five.") A MOVE THAT TAKES A JOINED CELL PAST THE WIRE IT JOINS: the wire is taken back as
  // before, and if what is left of it (F) is then no longer beyond the moved cell (I') on its side, the move has CROSSED:
  //  - a wire's end or corner is turned to open the other way (a lead's corner from up to down) and its wire laid to
  //    that side; a one-character end with a mirror (the inputs, outputs, stops, tall arrows) the same, and on a sideways
  //    one its word goes to its other side with it ("P8 >" moved past its wire is "< P8");
  //  - any other part (a diode, an LED, a transistor, a ground, a supply ...) is NOT turned - its direction is the
  //    circuit - and its wire goes round the moved rectangle back to the terminal it was on;
  //  - and a moved cell that would land on a wire or a part (after its own wire is taken back) REFUSES the move: false.
  const MIRROR = {}; for (const [a, b] of [[169, 170], [186, 187], [175, 180], [160, 162]]) { MIRROR[C(a)] = C(b); MIRROR[C(b)] = C(a); }
  // (v258-pre21) why the last move was refused, when it is not that it would land on something: said by the caller
  let moveWhy = null;
  const wordAt = (g, r, c) => { const t = ch => /[A-Za-z0-9_.]/.test(ch || ''); if (!t(g.get(r, c))) return ''; let a = c, b = c; while (t(g.get(r, a - 1))) a--; while (t(g.get(r, b + 1))) b++; let o = ''; for (let k = a; k <= b; k++) o += g.get(r, k); return o; };
  function moveBlock(g, ok, s, dr, dc) {
    moveWhy = null;
    const cells = [], inside = (r, c) => r >= s.r0 && r <= s.r1 && c >= s.c0 && c <= s.c1, att = [], paths = [];
    const R2 = { r0: s.r0 + dr, r1: s.r1 + dr, c0: s.c0 + dc, c1: s.c1 + dc }, inNew = p => p.r >= R2.r0 && p.r <= R2.r1 && p.c >= R2.c0 && p.c <= R2.c1;
    for (let r = s.r0; r <= s.r1; r++) for (let c = s.c0; c <= s.c1; c++) cells.push([r, c, g.get(r, c)]);
    for (const [r, c, ch] of cells) {
      if (ch === ' ') continue; const wI = WIRE[ch];
      for (const [ur, uc, mine, theirs] of NB) {
        const O = { r: r + ur, c: c + uc }; if (inside(O.r, O.c) || !((wI ? wI[0] : TERM[ch] || 0) & mine)) continue;
        const o = g.get(O.r, O.c), wO = WIRE[o];
        if (wO ? wO[0] & theirs : (TERM[o] || 0) & theirs) att.push({ I: { r, c }, O, ur, uc, mine, theirs, abut: !wO });
      }
    }
    // (v258-pre15; Chip, 21 Dec 2026, of an op-amp dragged left whose out lead became a long wire: "Special-function boxes' initial
    // wire stubs that don't have anything connected to them should just be treated as stubs, not wires ... It should not pull
    // wires along until more than the stubs are there.") A STUB GOES WITH ITS PART: a lead one cell long, straight out of a pin,
    // with nothing beyond it (no wire, no name a space on) is one of the moved cells, not a wire to stretch
    for (let i = att.length - 1; i >= 0; i--) { const a = att[i]; if (a.abut) continue;
      const o = g.get(a.O.r, a.O.c), w = WIRE[o]; if (!w || (w[0] & ~a.theirs) !== a.mine) continue;
      const n1 = g.get(a.O.r + a.ur, a.O.c + a.uc), n2 = g.get(a.O.r + 2 * a.ur, a.O.c + 2 * a.uc);
      if (n1 !== ' ' || /[A-Za-z0-9]/.test(n2 || '')) continue;
      cells.push([a.O.r, a.O.c, o]); att.splice(i, 1); }
    // (v258-pre4; Chip, 20 Dec 2026, of half a thick box selected and dragged away, which tore it: "Dragging a thick box
    // selection should grow it, right?") A THICK BOX'S WALL CUT BY THE RECTANGLE'S EDGE STAYS WHOLE: moved straight away from
    // the part left behind, the gap is filled with the wall's own piece - top or bottom bars for a move sideways, left or
    // right walls for a move up or down (moved toward it, the moved cells cover the wall and the box is smaller).
    const grow = [];
    if ((dr === 0) !== (dc === 0)) for (const [r, c, ch] of cells) {
      if (!THICKS.has(ch)) continue;
      for (const [ur, uc] of dc ? [[0, dc > 0 ? -1 : 1]] : [[dr > 0 ? -1 : 1, 0]]) {
        const O = { r: r + ur, c: c + uc }; if (inside(O.r, O.c)) continue;
        const o = g.get(O.r, O.c), T = THICK, top = [T.t, T.tl, T.tr], bot = [T.b, T.bl, T.br], lef = [T.l, T.tl, T.bl], rig = [T.r, T.tr, T.br];
        // (the piece the two share a wall through: neither may be the corner that ends the wall on that side)
        const ends = uc ? (uc > 0 ? [[T.tr, T.br], [T.tl, T.bl]] : [[T.tl, T.bl], [T.tr, T.br]]) : (ur > 0 ? [[T.bl, T.br], [T.tl, T.tr]] : [[T.tl, T.tr], [T.bl, T.br]]);
        if (ends[0].includes(ch) || ends[1].includes(o)) continue;
        const wall = uc ? (top.includes(ch) && top.includes(o) ? T.t : bot.includes(ch) && bot.includes(o) ? T.b : '') : (lef.includes(ch) && lef.includes(o) ? T.l : rig.includes(ch) && rig.includes(o) ? T.r : '');
        if (wall) for (let k = 1, n = Math.abs(dr || dc); k <= n; k++) grow.push([r + dr + ur * k, c + dc + uc * k, wall]);
      }
    }
    for (const [r, c] of cells) if (ok(r, c)) g.set(r, c, ' ');
    const put = new Map(), key = (r, c) => r + ',' + c;               // (the moved cells as they go down: some turned, some moved along their row)
    for (const [r, c, ch] of cells) put.set(key(r, c), ch);
    // which of a wire cell's arms are met by what is beside it (a wire that reaches back, or a part), but for the arm `from`
    const realArms = (X, from) => { const w = WIRE[g.get(X.r, X.c)]; let m = 0; if (w) for (const b of [1, 2, 4, 8]) if ((w[0] & b) && b !== from) { const n = g.get(X.r + STEP[b][0], X.c + STEP[b][1]), wn = WIRE[n]; if (wn ? wn[0] & OPP[b] : isPart(n)) m |= b; } return m; };
    // a wire from F round the moved rectangle (on the side nearer F) to T, beside the terminal facing (ur, uc)
    const around = (F, T, ur, uc) => {
      const out = [], add = q => { for (const p of q) { const l = out[out.length - 1]; if (!l || l.r !== p.r || l.c !== p.c) out.push(p); } };
      if (ur) { const cs = F.c <= (R2.c0 + R2.c1) / 2 ? R2.c0 - 1 : R2.c1 + 1; add(route(F, { r: F.r, c: cs }, true)); add(route({ r: F.r, c: cs }, { r: T.r, c: cs }, false)); add(route({ r: T.r, c: cs }, T, true)); }
      else { const rs = F.r <= (R2.r0 + R2.r1) / 2 ? R2.r0 - 1 : R2.r1 + 1; add(route(F, { r: rs, c: F.c }, false)); add(route({ r: rs, c: F.c }, { r: rs, c: T.c }, true)); add(route({ r: rs, c: T.c }, T, false)); }
      return out;
    };
    // (v258-pre10: a box's pins, moved across: two wires to the same side would take the same column and join) THE WIRES TO ONE
    // SIDE ARE STAGGERED: moved across that side, the wire that trails turns nearest the box, each one ahead a cell further
    // out, so they nest and none crosses or meets another
    if (dr || dc) for (const [ur, uc] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const m = uc ? dr : dc; if (!m) continue;
      const side = att.filter(a => !a.abut && a.ur === ur && a.uc === uc).sort((x, y) => m * ((uc ? x.I.r : x.I.c) - (uc ? y.I.r : y.I.c)));
      side.forEach((a, i) => { a.k = i; });
    }
    // (v258-pre21; the handoff's item 6: a diagonal move of a box with wires to two sides) A WIRE NEVER DOUBLES BACK OVER ITSELF: a
    // staggered wire stopped at its own corner, routed toward the box down the very wire it came by, made a spur - F, then back
    // over the wire - a junction there and a stub into its neighbour's wire. The spur (A, F, A with F emptied) is cut out, and the
    // wire it ran back over, now leading nowhere from the path's start, is taken back: the wire shortens along itself and turns
    const armTo = (p, q) => (q.r < p.r ? 1 : q.r > p.r ? 4 : q.c > p.c ? 2 : 8), same = (p, q) => p && q && p.r === q.r && p.c === q.c;
    const drop = (p, b) => { const w = WIRE[g.get(p.r, p.c)]; if (!w || !ok(p.r, p.c)) return; const m = w[0] & ~b; g.set(p.r, p.c, bits(m) >= 2 ? charFor(m, w[1] && bits(m) >= 3) : bits(m) === 1 ? charFor(m, false) : ' '); };
    const unspur = path => { let cut = false;
      for (let i = 0; i + 2 < path.length; i++) if (same(path[i], path[i + 2]) && g.get(path[i + 1].r, path[i + 1].c) === ' ') { drop(path[i], armTo(path[i], path[i + 1])); path.splice(i + 1, 2); cut = true; i = -1; }
      if (cut) while (path.length > 2) { const A = path[0], B = path[1], w = WIRE[g.get(A.r, A.c)]; if (!w || !ok(A.r, A.c) || (w[0] & ~armTo(A, B))) break; g.set(A.r, A.c, ' '); drop(B, armTo(B, A)); path.shift(); }
      return path; };
    if (dr || dc) for (const a of att) {
      const T = { r: a.O.r + dr, c: a.O.c + dc }, out = p => p.r * a.ur + p.c * a.uc;
      // (v253-pre21; Chip: "If component terminals abut (ie resistors in series, stacked FETs) and they get dragged away, a
      // wire should be introduced between them.") O is a part's terminal, not a wire: moved away from it (at all - a move
      // only across it has no room for a wire), a wire is laid from the cell beside O, where I was, to T
      if (a.abut) {
        if (dr * a.ur + dc * a.uc >= 0) continue;
        const path = [a.O]; for (const p of route(a.I, T, !a.uc)) path.push(p);
        path.push({ r: a.I.r + dr, c: a.I.c + dc }); paths.push(path); continue;
      }
      let F = a.O, from = a.theirs, gone = false;
      const tgt = a.k ? Math.max(out(T), out(a.O)) + a.k : out(T);
      for (let n = 0; n < 2000 && out(F) < tgt; n++) {      // (a staggered wire: k cells further out than where it would turn)
        const w = WIRE[g.get(F.r, F.c)], real = realArms(F, from);
        if (!w || !ok(F.r, F.c) || bits(real) > 1) break;          // a junction (or the comment's edge): from here
        if (!real && a.k && out(F) >= out(T)) { a.endArm = w[0] & ~from; a.endF = { r: F.r, c: F.c }; break; }      // (staggering never takes a wire back to nothing: its end keeps its arm to its name)
        if (!real) { const st1 = STEP[OPP[from]], n1 = g.get(F.r + st1[0], F.c + st1[1]), n2 = g.get(F.r + 2 * st1[0], F.c + 2 * st1[1]);
          if (/[A-Za-z0-9]/.test(n1 === ' ' ? n2 : n1)) { const k = n1 === ' ' ? 2 : 1, nm = wordAt(g, F.r + k * st1[0], F.c + k * st1[1]);      // (v258-pre10) a wire to a name is never taken back to nothing: the move is refused
            moveWhy = 'That would take the wire to ' + (nm || 'its name') + ' back to nothing: move it less far, or the other way.'; return false; }
          if (!isPart(n1) && bits(w[0]) <= 2) { g.set(F.r, F.c, ' '); gone = true; } break; }   // the wire's free end: all of it taken back
        const nx = { r: F.r + STEP[real][0], c: F.c + STEP[real][1] }; if (isPart(g.get(nx.r, nx.c))) break;      // it ends at a part: from here
        g.set(F.r, F.c, ' '); F = nx; from = OPP[real];
      }
      if (gone || !WIRE[g.get(F.r, F.c)] || !ok(F.r, F.c)) continue;
      const real = realArms(F, from), path = [], add = p => { const l = path[path.length - 1]; if (!l || l.r !== p.r || l.c !== p.c) path.push(p); };
      if (!real && !a.endF) { a.endArm = WIRE[g.get(F.r, F.c)][0] & ~from; a.endF = { r: F.r, c: F.c }; }      // (an end at its name keeps its arm to it)
      { const w0 = WIRE[g.get(F.r, F.c)]; g.set(F.r, F.c, bits(real) >= 2 ? charFor(real, w0[1] && bits(real) >= 3) : ' '); }      // (v258-pre7: F keeps the arms it really has at once, so a wire laid across it later crosses it plainly)
      for (const b of [1, 2, 4, 8]) if (real & b) { add({ r: F.r + STEP[b][0], c: F.c + STEP[b][1] }); add(F); }
      add(F);
      let I2 = { r: a.I.r + dr, c: a.I.c + dc };
      if (out(F) > out(I2)) for (const p of route(F, T, !a.uc)) add(p);       // F still beyond the moved cell: as before
      else {                                                       // CROSSED: the wire's side is now the other one
        const ch = put.get(key(a.I.r, a.I.c)), w = WIRE[ch], back = { r: a.I.r - a.ur, c: a.I.c - a.uc };
        const turned = w ? charFor((w[0] & ~a.mine) | OPP[a.mine], w[1] && bits(w[0]) >= 3) : MIRROR[ch];
        // (a sideways end with its word on the row: the word goes to the end's other side, the end to the edge it now faces)
        let moveRow = null, g0row = null;
        if (turned && !w && a.uc) {
          const cs = []; for (let c = s.c0; c <= s.c1; c++) cs.push(put.get(key(a.I.r, c)) || ' '); g0row = cs.slice();
          const row = cs.join(''), at = a.I.c - s.c0, text = (row.slice(0, at) + ' ' + row.slice(at + 1)).trim().replace(/ {2,}/g, ' ');
          const nr = (TERM[turned] === 8 ? turned + (text ? ' ' + text : '') : (text ? text + ' ' : '') + turned);
          if (nr.length <= row.length && !/[^\S ]/.test(nr)) { const padded = TERM[turned] === 8 ? nr.padEnd(row.length) : nr.padStart(row.length); moveRow = padded; }
        }
        if (moveRow !== null) { for (let k = 0; k < moveRow.length; k++) put.set(key(a.I.r, s.c0 + k), moveRow[k]); I2 = { r: a.I.r + dr, c: s.c0 + dc + moveRow.indexOf(turned) }; }
        const T2 = { r: I2.r - a.ur, c: I2.c - a.uc }, B = { r: T2.r - dr, c: T2.c - dc };      // (B: where T2 was in the rectangle before)
        const free = !inNew(T2) || (put.get(key(B.r, B.c)) || ' ') === ' ';                       // (the wire can come in there)
        const takes = turned && (w || (TERM[turned] || 0) & OPP[a.mine]);
        if (takes && free) {
          if (moveRow === null) put.set(key(a.I.r, a.I.c), turned);
          for (const p of route(F, T2, !a.uc)) add(p); add(I2); paths.push(unspur(path)); a.path = path; continue;
        }
        if (moveRow !== null) for (let c = s.c0; c <= s.c1; c++) put.set(key(a.I.r, c), g0row[c - s.c0]);       // (not turned after all: the row as it was)
        I2 = { r: a.I.r + dr, c: a.I.c + dc };
        for (const p of around(F, T, a.ur, a.uc)) add(p);          // not turned: round to the terminal it was on
      }
      add(I2);
      paths.push(unspur(path)); a.path = path;
    }
    // (iv) what would land on a wire or a part - or on a wire about to be laid - is no move at all
    const laid = new Set(); for (const path of paths) for (let k = 0; k < path.length - 1; k++) laid.add(key(path[k].r, path[k].c));
    for (const [r, c] of cells) { const x = put.get(key(r, c)); if (x !== ' ' && ok(r + dr, c + dc) && ((g.get(r + dr, c + dc) !== ' ' && !(THICKS.has(x) && THICKS.has(g.get(r + dr, c + dc)))) || laid.has(key(r + dr, c + dc)))) return false; }      // (a thick box's piece over its own kind: the box made smaller)
    for (const path of paths) drawWire(g, ok, path);
    // (the end of a wire at its name, walked back to: its arms are the path's at it and the one to the name)
    for (const a of att) if (a.endArm && a.endF && a.path && ok(a.endF.r, a.endF.c)) { let m = a.endArm; const P = a.path, F = a.endF;
      for (let k = 0; k < P.length; k++) if (P[k].r === F.r && P[k].c === F.c) for (const q of [P[k - 1], P[k + 1]]) if (q) for (const b of [1, 2, 4, 8]) if (q.r === F.r + STEP[b][0] && q.c === F.c + STEP[b][1]) m |= b;
      if (bits(m) >= 2) g.set(F.r, F.c, charFor(m, false)); }
    for (const [r, c] of cells) { const x = put.get(key(r, c)); if (x !== ' ' && ok(r + dr, c + dc)) g.set(r + dr, c + dc, x); }
    for (const [r, c, ch] of grow) if (ok(r, c) && g.get(r, c) === ' ') g.set(r, c, ch);
    return true;
  }
  // (v258-pre7, item 5) A PRESS ON A PART TAKES ITS LABELS TOO: the words on the line above and below over its characters (one
  // to either side), and a word beside it on its own line, one space away - with that word's own words above and below
  const isWordCh = ch => ch && ch !== ' ' && !WIRE[ch] && !isPart(ch) && !THICKS.has(ch);
  function withLabels(lines, p, ok) {
    const R = { ...p }, at = (r, c) => (lines[r] || '')[c], word = (r, c) => { let a = c, b = c; while (isWordCh(at(r, a - 1)) && ok(r, a - 1)) a--; while (isWordCh(at(r, b + 1)) && ok(r, b + 1)) b++; return { r, a, b }; };
    const take = w => { R.r0 = Math.min(R.r0, w.r); R.r1 = Math.max(R.r1, w.r); R.c0 = Math.min(R.c0, w.a); R.c1 = Math.max(R.c1, w.b); };
    const over = (r, c0, c1) => { const got = []; for (let c = c0; c <= c1; c++) if (isWordCh(at(r, c)) && ok(r, c)) { const w = word(r, c); got.push(w); c = w.b; } return got; };
    for (const r of [p.r0 - 1, p.r1 + 1]) for (const w of over(r, p.c0 - 1, p.c1 + 1)) take(w);
    for (const [gap, edge] of [[-2, p.c0], [2, p.c1]]) { const c = edge + gap; if (at(p.r0, edge + Math.sign(gap)) === ' ' && isWordCh(at(p.r0, c)) && ok(p.r0, c)) { const w = word(p.r0, c); take(w); for (const r of [p.r0 - 1, p.r0 + 1]) for (const x of over(r, w.a, w.b)) take(x); } }
    return R;
  }

  // ── the mouse in the editor ──
  function say(text, bad) { if (!el) return; const h = el.querySelector('.dg-hint'); h.textContent = text; h.classList.toggle('bad', !!bad); }
  const hintOf = t => t.hint || 'Click in a comment puts ' + t.name + ' there. ' + (t.end ? 'Drag ' + (t.end.dc ? 'left or right' : 'up or down') + ' and its wire is drawn with it.' : t.leads ? 'Drag ' + ({ lr: 'left or right', ud: 'up or down', d: 'down', u: 'up', udl: 'up, down or left', udr: 'up, down or right' })[t.leads] + ' and a wire is drawn out of it.' + (t.tail ? ' Drag ' + (t.tail.dc ? 'right' : t.tail.dr > 0 ? 'up' : 'down') + ': a wire first, with it at the end.' : '') : t.cont ? 'Drag to the side and what joins it goes on from it.' : '');
  function showMark() {
    if (wire && el && !el.hidden) {
      if (!dot) { dot = document.createElement('div'); dot.className = 'dg-mark dg-point'; document.body.append(dot); }
      const p = wire.ss.map(wire.pts[wire.pts.length - 1]), a = cellBox(p.r, p.c), R = ed().scroller.getBoundingClientRect();
      dot.hidden = a.y + 4 < R.top || a.y + a.h - 4 > R.bottom;
      Object.assign(dot.style, { left: a.x + 'px', top: a.y + 'px', width: a.w + 'px', height: a.h + 'px' });
    } else if (dot) dot.hidden = true;
    const sl = sel;
    if (!sl || !el || el.hidden) { if (mark) mark.hidden = true; return; }
    if (!mark) { mark = document.createElement('div'); mark.className = 'dg-mark'; document.body.append(mark); }
    mark.classList.toggle('bad', !!selBad);
    const e = ed(); if (sl.r1 >= e.buf.lineCount) { sel = null; mark.hidden = true; return; }
    const a = cellBox(sl.r0, sl.c0), b = cellBox(sl.r1, sl.c1), R = e.scroller.getBoundingClientRect();
    mark.hidden = a.y + 4 < R.top || b.y + b.h - 4 > R.bottom;
    Object.assign(mark.style, { left: a.x + 'px', top: a.y + 'px', width: (b.x + b.w - a.x) + 'px', height: (b.y + b.h - a.y) + 'px' });
  }
  // ── a wire laid by clicks ──
  // wire: { ss (the session: the text at the first click), plain (Table), pts (the points set, base places), ac (each
  // stretch: across first?), across (the stretch to the mouse), wrote, on (the cells of the stretches that are set) }
  const same = (p, q) => p.r === q.r && p.c === q.c, inEditor = v => { const e = ed(), R = e.scroller.getBoundingClientRect(), x = v.clientX - R.left, y = v.clientY - R.top; return x >= e.gutterW && x < e.scroller.clientWidth && y >= 0 && y < e.scroller.clientHeight; };
  const ONLY = 'The diagram tools draw in comments only: between { and }, or after \' on a line.';
  function wireDraw(b) {                                           // the wire through its points, and on to b (null: the points alone)
    const e = ed(), w = wire, path = [], add = (from, to, ac) => { for (const p of route(from, to, ac)) if (!path.length || !same(path[path.length - 1], p)) path.push(p); };
    if (w.wrote) { takeBack(); w.wrote = false; }
    for (let i = 0; i + 1 < w.pts.length; i++) add(w.pts[i], w.pts[i + 1], w.ac[i]);
    const last = w.pts[w.pts.length - 1];
    if (b) { if (same(b, last)) w.across = null; else if (w.across === null) w.across = b.c !== last.c; add(last, b, w.across !== false); }
    const st = stage(w.ss, w.pts.map(p => p.r).concat(b ? [b.r] : [])), mp = [];
    for (const p of path) { const q = st.map(p); if (!mp.length || !same(mp[mp.length - 1], q)) mp.push(q); }
    const mb = b && st.map(b), there = b ? st.g.get(mb.r, mb.c) : ' ', okB = !b || st.ok(mb.r, mb.c);
    drawWire(st.g, st.ok, mp, w.plain); w.wrote = commitS(w.ss, st); showMark();
    return { path, there, okB };
  }
  function wireEnd() {                                             // the wire stays as far as its last point
    if (!wire) return;
    wireDraw(null); wire = null; window.removeEventListener('mousemove', wireMove, true); showMark();
  }
  function wireMove(v) {
    if (!wire) return;
    const e = ed(), sc = e.scroller;
    if (v.buttons & 1) { const rr = sc.getBoundingClientRect(); if (v.clientY < rr.top) sc.scrollTop -= rr.top - v.clientY; else if (v.clientY > rr.bottom) sc.scrollTop += v.clientY - rr.bottom; }
    else if (!inEditor(v)) return;                                 // on its way to the window or a menu: the wire waits
    wireDraw(toBase(wire.ss, cellAt(v)));
  }
  // (v253-pre14; Chip: "some way in wire mode to click on a 4-way cross-connect and toggle the connection point. Maybe a
  // double-click without moving?") Two clicks on one cell with no wire laid between them: a crossing or a tee there
  // changes between its plain and its joined character. One undo step.
  function joinToggle(b) {
    const e = ed(), base = e.buf.lines.slice(), w = WIRE[(base[b.r] || '')[b.c]];
    if (!w || bits(w[0]) < 3 || !commentMap(base)(b.r, b.c)) return false;
    const g = Grid(base); g.set(b.r, b.c, (w[1] ? PLAIN : DOT)[w[0]]); return commit(base, g);
  }
  // a point is set at b. True: the wire goes on from it.
  function wirePoint(b) {
    const w = wire, last = w.pts[w.pts.length - 1];
    if (same(b, last)) {                                           // the same point twice: the end
      const lone = w.pts.length === 1 && !w.plain; wireEnd();
      if (lone) joinToggle(b);                                     // ... and with no wire laid, on a crossing or a tee: its dot on / off
      return false;
    }
    const d = wireDraw(b);
    if (!d.okB) { say(ONLY, true); return true; }
    const joins = d.there !== ' ' || w.on.has(b.r + ',' + b.c);
    w.pts.push(b); w.ac.push(w.across !== false); w.across = null; for (const p of d.path) w.on.add(p.r + ',' + p.c);
    if (joins) { wireEnd(); return false; }                        // on another wire (or a part): joined, and done
    showMark(); return true;
  }
  function wireDown(ev, at) {
    const e = ed(); let a = at;
    if (!wire) {
      const base = e.buf.lines.slice(), ss = Sess(base, a, true);
      if (!ss.ok(a.r, a.c)) { say(ONLY, true); return; }
      wire = { ss, plain: tool.name === 'Table', pts: [a], ac: [], across: null, wrote: false, on: new Set() };
      window.addEventListener('mousemove', wireMove, true); say(tool.hint); showMark();
    } else { a = toBase(wire.ss, at); if (!wirePoint(a)) return; }
    // the press dragged and let go somewhere else: the wire ends there
    const up = v => { window.removeEventListener('mouseup', up, true); if (!wire || v.button !== 0) return; const b = toBase(wire.ss, cellAt(v)); if (!same(b, a)) { if (wirePoint(b)) wireEnd(); } };
    window.addEventListener('mouseup', up, true);
  }
  // the part a cell belongs to, as a rectangle: a part of several characters when the cell's character and the ones
  // beside it are that part's, in its order (the switch's first is a wire character); else a part's lone character
  function partAt(lines, p) {
    const t = lines[p.r] || '', ch = t[p.c]; if (!ch || ch === ' ') return null;
    for (const [, parts] of GROUPS) for (const q of parts) if (q && !q.block && q.chars.length > 1) for (let i = 0; i < q.chars.length; i++)
      if (q.chars[i] === ch && p.c >= i && t.substr(p.c - i, q.chars.length) === q.chars) return { r0: p.r, c0: p.c - i, r1: p.r, c1: p.c - i + q.chars.length - 1 };
    for (const q of OLD) for (let i = 0; i < q.length; i++) if (q[i] === ch && p.c >= i && t.substr(p.c - i, q.length) === q) return { r0: p.r, c0: p.c - i, r1: p.r, c1: p.c - i + q.length - 1 };
    return isPart(ch) ? { r0: p.r, c0: p.c, r1: p.r, c1: p.c } : null;
  }
  // (v258-pre2) a dropped box's rows with its designator the next one free in the file (U1 is taken: U2); the row keeps its width - the
  // longest run of spaces in it gives or takes the difference
  function blockRows(t, lines) {
    if (!t.idp) return t.block; const re = new RegExp('\\b' + t.idp + '(\\d+)\\b', 'g'), used = new Set(); for (const l of lines) for (const m of l.matchAll(re)) used.add(+m[1]);
    let k = 1; while (used.has(k)) k++; const id = t.idp + k;
    return t.block.map(r => { const m = new RegExp('\\b' + t.idp + '\\d+\\b').exec(r); if (!m) return r; let out = r.slice(0, m.index) + id + r.slice(m.index + m[0].length), d = out.length - r.length;
      while (d > 0) { const sp = [...out.matchAll(/ {2,}/g)].sort((a, b) => b[0].length - a[0].length)[0]; if (!sp) break; out = out.slice(0, sp.index) + out.slice(sp.index + 1); d--; }
      while (d < 0) { const sp = [...out.matchAll(/ {2,}/g)].sort((a, b) => b[0].length - a[0].length)[0]; if (!sp) break; out = out.slice(0, sp.index) + ' ' + out.slice(sp.index); d++; }
      return out; });
  }
  // the box (the reader's: a frame of wire characters with words in it, a part or a sub-circuit) a cell is on or in
  let boxCache = null;      // (the reader's boxes for the text as it stands: read once a version, not at each mouse move)
  function boxesOf(lines) {
    const e = ed(), mine = e && e.buf && lines === e.buf.lines;
    if (mine && boxCache && boxCache.buf === e.buf && boxCache.ver === e.buf.version) return boxCache.boxes;
    if (typeof Schematic === 'undefined') return []; let R; try { R = Schematic.read(lines.join('\n'), { cells: true, named: true }); } catch (x) { return []; }
    if (mine) boxCache = { buf: e.buf, ver: e.buf.version, boxes: R.boxes || [] }; return R.boxes || [];
  }
  function boxAt(lines, p) {
    const b = boxesOf(lines).find(q => q.row0 != null && p.r >= q.row0 && p.r <= q.row1 && p.c >= q.c0 && p.c <= q.c1 && !THICKS.has((lines[q.row0] || '')[q.c0]));
    return b ? { r0: b.row0, c0: b.c0, r1: b.row1, c1: b.c1 } : null;
  }
  // (v258-pre11; Chip, 21 Dec 2026: "When I hover over one these structures, it should throb and glow like they do when you can
  // select them at simulation-time for viewing subcircuits.") WHILE THE DIAGRAM WINDOW IS OPEN, THE PART OR BOX UNDER THE MOUSE
  // THROBS AND GLOWS: its own characters lit, as the live schematic lights a sub-circuit's box that a click opens (the editor's
  // overlay - e.liveSchematic - is given these lines when no run's overlay is there). A box: its frame; a part: its characters.
  let hov = null;      // { key, cells: [[r, c]] }
  function hoverAt(ev) {
    const e = ed(); if (!e || !el || el.hidden) return setHover(null);
    const lines = e.buf.lines, p = cellAt(ev), ok = commentMap(lines); if (!ok(p.r, p.c)) return setHover(null);
    const q = partAt(lines, p); let cells = [];
    if (q && !(q.c0 === q.c1 && THICKS.has((lines[p.r] || '')[p.c]))) { for (let r = q.r0; r <= q.r1; r++) for (let c = q.c0; c <= q.c1; c++) if ((lines[r] || '')[c] && lines[r][c] !== ' ') cells.push([r, c]); }
    else { const b = boxAt(lines, p); if (b) for (let r = b.r0; r <= b.r1; r++) for (let c = b.c0; c <= b.c1; c++) if ((r === b.r0 || r === b.r1 || c === b.c0 || c === b.c1) && (lines[r] || '')[c] && lines[r][c] !== ' ') cells.push([r, c]); }
    setHover(cells.length ? { key: e.buf.version + ':' + cells[0].join() + ':' + cells.length, cells, buf: e.buf, ver: e.buf.version } : null);
  }
  function setHover(h) {
    if ((hov ? hov.key : '') === (h ? h.key : '')) return; hov = h; const e = ed(); if (!e) return;
    if (h && e.liveSchematic !== hoverLive) { const run = e.liveSchematic; hoverLive.run = run; e.liveSchematic = hoverLive; }
    e.requestDraw && e.requestDraw();
  }
  const rgb = css => { const t = String(css || '').trim(); let m = /^#([0-9a-f]{3}|[0-9a-f]{6})/i.exec(t); if (m) { let x = m[1]; if (x.length === 3) x = [...x].map(d => d + d).join(''); return [0, 2, 4].map(i => parseInt(x.slice(i, i + 2), 16)); }
    m = /^rgba?\(([^)]+)\)/i.exec(t); if (m) { const v = m[1].split(/[\s,\/]+/).map(Number); if (v.length >= 3) return v.slice(0, 3).map(Math.round); } return [255, 214, 102]; };
  function hoverLive() {
    const run = hoverLive.run ? hoverLive.run() : null; if (run) return run;
    const e = ed(); if (!hov || !el || el.hidden || hov.buf !== e.buf || hov.ver !== e.buf.version) return null;      // (only for the text it was found in, as it was)
    let ink = [255, 214, 102]; try { const sp = commentMap(e.buf.lines).span(hov.cells[0][0]); ink = rgb(e.diagramInk(2, !!sp && /\{\{/.test(e.buf.lines[sp.S]))); } catch (x) {}
    const halo = ink.map(v => Math.round(v + (255 - v) * 0.35)).join(', '), lines = new Map(), at = r => { let o = lines.get(r); if (!o) lines.set(r, o = { col: new Map(), sub: new Map(), glow: [], labels: [], lit: new Map() }); return o; };
    for (const [r, c] of hov.cells) at(r).lit.set(c, { color: halo, ink: ink.join(','), a: 1, throb: true });
    // (his 02:07: "the glow is way too bright. It needs to be the same glow that is used for subcircuit selection during
    // simulation") just the lit characters, as liveschem lights a use of a sub-circuit that a click can choose: no glow behind
    return { lines };
  }
  function onDown(ev) {
    if (!tool || !el || el.hidden || ev.button !== 0) return;
    const e = ed(), R = e.scroller.getBoundingClientRect();
    if (ev.clientX - R.left >= e.scroller.clientWidth || ev.clientY - R.top >= e.scroller.clientHeight || ev.clientX - R.left < e.gutterW) return;      // the scroll bars, the line numbers
    ev.preventDefault(); ev.stopImmediatePropagation(); e.hideTip && e.hideTip();
    // (v253-pre26; Chip: "I just erased a block of diagram stuff and Ctrl+Z doesn't bring it back.") The press is kept from
    // the editor, so the editor was never given the keyboard: after Edit > Diagram... it was the page that had it, and
    // Ctrl+Z, Ctrl+Y, Ctrl+C / X / V went nowhere. A tool used in the editor gives the editor the keyboard.
    if (!e.focused) e.focus();
    if (tool.name === 'Wire' || tool.name === 'Table') return wireDown(ev, cellAt(ev));
    const base = e.buf.lines.slice(), a0 = cellAt(ev);
    let moving = tool.name === 'Select' && sel && a0.r >= sel.r0 && a0.r <= sel.r1 && a0.c >= sel.c0 && a0.c <= sel.c1 ? { ...sel } : null;
    // (v253-pre20; Chip: "If in Select mode and a multi-character component is clicked, select the whole thing (all the
    // associated chars).") A press on a part outside the rectangle takes the WHOLE part - all its characters - as the
    // rectangle, and the same drag moves it.
    // (v258-pre8; Chip, 20 Dec 2026, of a rectangle that could be dragged from its lower right but not from its upper left, which
    // was on a thick box's wall: "Let's do 1") a thick box's wall or corner is not a part to pick up on its own: a press there
    // starts a rectangle, as on an empty cell (to move or grow a box: a rectangle round it or part of it, then drag)
    if (tool.name === 'Select' && !moving) { let p = partAt(base, a0); if (p && p.c0 === p.c1 && THICKS.has((base[a0.r] || '')[a0.c])) p = null; if (p) {      // (only a lone thick cell: a push button's 18 27 / 19 27 is still a part)
      p = withLabels(base, p, commentMap(base)); sel = p; moving = { ...p }; showMark(); }
      // (v258-pre10; Chip, 21 Dec 2026: "When I am in 'Select' mode, I would like to be able to click and drag a special-function
      // box (opamp, comp, vreg, gen), just like I can a discrete, where the wires stay attached and move around with it.") A press
      // on a box - its wall, a corner, a word in it or a blank inside it - takes the whole box; the drag moves it, and the wires
      // to its pins stretch as a part's do. (A thick box stays as v258-pre8 left it: a press on its wall starts a rectangle.)
      else { const b = boxAt(base, a0); if (b) { sel = b; moving = { ...b }; showMark(); } } }
    const ss = Sess(base, a0, tool.name !== 'Select' || !!moving);      // (a rectangle being marked does not make the comment longer)
    if (tool.sym && !ss.ok(a0.r, a0.c)) {                               // a symbol outside a comment: typed in there (one undo step)
      const ln = base[a0.r] || '', at = { line: a0.r, ch: Math.min(a0.c, ln.length) };
      e.setSelection(e.buf.replace(at, at, ' '.repeat(Math.max(0, a0.c - ln.length)) + tool.chars, { ...e.sel }, null)); say(hintOf(tool)); return;
    }
    if (!ss.ok(a0.r, a0.c)) { say(ONLY, true); return; }
    // (v258-pre1; Chip, 05:13: "ONE Toggle button (arm up; a click on a placed one flips it)") the Toggle in hand, pressed on a toggle
    // already drawn - its wire, its arm or its contacts - turns its arm over: one undo step
    if (tool.name === 'Toggle') { const t = base[a0.r] || '', armAt = [a0.c, a0.c + 1, a0.c - 1].find(k => (t[k] === C(2) || t[k] === C(3)) && t[k + 1] === C(27));
      if (armAt !== undefined && ss.ok(a0.r, armAt)) { const g = Grid(base); g.set(a0.r, armAt, t[armAt] === C(2) ? C(3) : C(2)); commit(base, g); say('Toggle: its arm turned over. Click it again to turn it back.'); return; } }
    say(hintOf(tool));
    if (tool.name === 'Select' && !moving) { sel = { r0: a0.r, c0: a0.c, r1: a0.r, c1: a0.c }; showMark(); }
    let wrote = false;
    const apply = at => {
      const b0 = toBase(ss, at);                                   // (before the undo: by the lines that are in the text now)
      if (wrote) { takeBack(); wrote = false; }
      let rows = tool.block ? [b0.r, b0.r + tool.block.length - 1] : [a0.r, b0.r], dr = 0, dc = 0;
      if (moving) {
        dr = Math.max(ss.top ? ss.S + 1 - GROW - moving.r0 : -moving.r0, Math.min(ss.bot ? ss.E - 1 + GROW - moving.r1 : base.length - 1 - moving.r1, b0.r - a0.r)); dc = Math.max(-moving.c0, b0.c - a0.c);
        rows = [moving.r0 + dr, moving.r1 + dr];
      }
      const st = stage(ss, rows), g = st.g, ok = st.ok, a = st.map(a0), b = st.map(b0);
      if (tool.block) { const B = blockRows(tool, base); for (let i = 0; i < B.length; i++) for (let k = 0; k < B[i].length; k++) if (ok(b.r + i, b.c + k)) g.set(b.r + i, b.c + k, B[i][k]); }      // (v258: a box dropped whole - its top left at the mouse; a drag moves it)
      else if (tool.end) {
        const far = tool.end.dc ? { r: a.r, c: b.c } : { r: b.r, c: a.c }, d = tool.end.dc ? Math.sign(b.c - a.c) : Math.sign(b.r - a.r);
        const at = !d || d === (tool.end.dc || tool.end.dr) ? a : far, to = at === a ? far : a;      // where the end is, where its wire stops
        if (d) drawWire(g, ok, route(at, to, true));
        place(g, ok, tool, at);
      }
      else if (tool.tail && (tool.tail.dc ? b.c - tool.at - 1 >= a.c : tool.tail.dr > 0 ? b.r < a.r : b.r > a.r)) {
        const pc = { r: b.r, c: b.c - (tool.tail.dc ? tool.at : 0) }, path = route(a, { r: pc.r + tool.tail.dr, c: pc.c + tool.tail.dc }, true);      // pc: the part's cell the wire comes into
        path.push(pc); drawWire(g, ok, path); place(g, ok, tool, b);
      }
      else if (tool.leads) {
        place(g, ok, tool, a);
        const c0 = a.c - tool.at, c1 = c0 + tool.chars.length - 1, has = s => tool.leads.includes(s);
        const cl = WIRE[tool.chars[0]] ? c0 - 1 : c0;              // (the switch's first character is a wire character: its lead starts beside it, and leaves it as it is)
        const path = b.r !== a.r && has(b.r < a.r ? 'u' : 'd') ? route(a, b, false)
          : b.c < cl && has('l') && (b.r === a.r || !has('u')) ? route({ r: a.r, c: cl }, b, true)
          : b.c > c1 && has('r') ? route({ r: a.r, c: c1 }, b, true) : null;
        if (path && path.length === 1) { if (ok(path[0].r, path[0].c) && g.get(path[0].r, path[0].c) === ' ') g.set(path[0].r, path[0].c, H); }
        else if (path) drawWire(g, ok, path);                      // (from the part's own cell, which the wire does not write over)
      }
      else if (tool.chars) { place(g, ok, tool, a); const go = tool.cont && b.c !== a.c && (b.c > a.c ? tool.cont.r : tool.cont.l); if (go) for (let c = a.c + Math.sign(b.c - a.c); c !== b.c + Math.sign(b.c - a.c); c += Math.sign(b.c - a.c)) if (ok(a.r, c)) g.set(a.r, c, go); }
      else if (tool.name === 'Box') drawBox(g, ok, a, b);
      else if (tool.name === 'Thick box') drawThick(g, ok, a, b);
      else if (moving) { const m = { r0: moving.r0 + ss.nTop, c0: moving.c0, r1: moving.r1 + ss.nTop, c1: moving.c1 };
        if (!moveBlock(g, ok, m, dr, dc)) { sel = { r0: moving.r0 + dr, c0: moving.c0 + dc, r1: moving.r1 + dr, c1: moving.c1 + dc }; selBad = true; showMark(); say(moveWhy || 'It would land on a wire or a part there: let go somewhere clear (or back where it was).', true); return; }
        selBad = false; sel = { r0: m.r0 + dr, c0: m.c0 + dc, r1: m.r1 + dr, c1: m.c1 + dc }; }
      else { sel = { r0: Math.min(a.r, b.r), c0: Math.min(a.c, b.c), r1: Math.max(a.r, b.r), c1: Math.max(a.c, b.c) }; }
      wrote = commitS(ss, st); showMark();
    };
    apply(a0);
    const move = v => { const sc = e.scroller, rr = sc.getBoundingClientRect(); if (v.clientY < rr.top) sc.scrollTop -= rr.top - v.clientY; else if (v.clientY > rr.bottom) sc.scrollTop += v.clientY - rr.bottom; apply(cellAt(v)); };
    const up = () => { window.removeEventListener('mousemove', move, true); window.removeEventListener('mouseup', up, true); if (selBad) { selBad = false; sel = moving ? { ...moving } : null; showMark(); say(hintOf(tool)); } };
    window.addEventListener('mousemove', move, true); window.addEventListener('mouseup', up, true);
  }

  // ── the selection: erased, copied, cut, pasted ──
  function eraseSel() {
    const base = ed().buf.lines.slice(), g = Grid(base); erase(g, commentMap(base), { r: sel.r0, c: sel.c0 }, { r: sel.r1, c: sel.c1 }); commit(base, g);
    sel = null; showMark();
  }
  // (v253-pre22; Chip: "And Ctrl-C for cut should make it pasteable elsewhere.") With Select in hand the editor's copy, cut
  // and paste are the rectangle's: copy / cut put its rows on the clipboard as text (so it pastes anywhere - another
  // file, another program), cut then erases it; paste puts a block of text in at the cell the mouse is over (else at
  // the rectangle's corner), over what is there, blanks left out, in a comment only - the comment made longer if the
  // block reaches past its end - and the block is then the rectangle, to be dragged into place.
  const mine = ev => !!tool && tool.name === 'Select' && el && !el.hidden && !/^(INPUT|SELECT)$/.test((ev.target && ev.target.tagName) || '') && !(ev.target && ev.target.closest && ev.target.closest('.sc-win, .tb-menu'));
  function onCopy(ev, cut) {
    if (!mine(ev) || !sel || !ev.clipboardData) return;
    const L = ed().buf.lines, w = sel.c1 - sel.c0 + 1, rows = [];
    for (let r = sel.r0; r <= sel.r1; r++) rows.push((L[r] || '').slice(sel.c0, sel.c1 + 1).padEnd(w, ' '));
    ev.clipboardData.setData('text/plain', rows.join('\n')); ev.preventDefault(); ev.stopImmediatePropagation();
    say((cut ? 'Cut: ' : 'Copied: ') + rows.length + (rows.length === 1 ? ' row' : ' rows') + ' of ' + w + '. Ctrl+V puts it in at the mouse.');
    if (cut) eraseSel();
  }
  function onPaste(ev) {
    if (!mine(ev) || !ev.clipboardData) return;
    const rows = ev.clipboardData.getData('text/plain').replace(/\r/g, '').replace(/\n+$/, '').split('\n'); if (!rows.join('').trim() || rows.length > 400) return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    const e = ed(), base = e.buf.lines.slice(), a = hover && hover.r < base.length ? hover : sel ? { r: sel.r0, c: sel.c0 } : null;
    const ss = a && Sess(base, a, true); if (!a || !ss.ok(a.r, a.c)) { say(ONLY, true); return; }
    const st = stage(ss, [a.r, a.r + rows.length - 1]), w = Math.max(...rows.map(t => t.length)), A = st.map(a);
    for (let i = 0; i < rows.length; i++) for (let k = 0; k < rows[i].length; k++) if (rows[i][k] !== ' ' && st.ok(A.r + i, A.c + k)) st.g.set(A.r + i, A.c + k, rows[i][k]);
    commitS(ss, st); sel = { r0: A.r, c0: A.c, r1: Math.min(A.r + rows.length - 1, st.g.rows - 1), c1: A.c + w - 1 }; showMark();
    say('Pasted. Drag it to where it goes.');
  }

  // ── the window ──
  function setTool(t) {
    wireEnd(); tool = t && tool === t ? null : t || null; sel = null; showMark();
    if (!el) return;
    for (const b of el.querySelectorAll('.dg-b')) b.classList.toggle('on', !!tool && (b.dataset.name === tool.name || (b.dataset.name === 'Symbols' && !!tool.sym) || (b.dataset.name === 'Gen' && !!tool.gen)));
    popShut(); el.querySelector('.dg-sym .dg-g').textContent = tool && tool.sym ? tool.chars : SYM_REST;
    say(tool ? hintOf(tool) : IDLE);
    // (v258-pre8; Chip: "When it is in diagram mode, it should never leave crosshair mode while in the editor, unless, of course, ESC
    // is hit or some other mechanism gets it out of diagram mode.") The crosshair is a class on the editor, above anything the
    // editor sets on its own (a live control's finger, the Values hand): not the inline cursor, which those overwrite.
    const e = ed(); if (e) { e.scroller.style.cursor = ''; e.scroller.classList.toggle('dg-tool', !!tool); if (tool && !e.focused && !el.hidden) e.focus(); }
  }
  // the box of symbols: under its button, its right edge on the button's, over the rows below
  const pop = () => el.querySelector('.dg-pop');
  const gpop = () => el.querySelector('.dg-gpop');
  function popShut() { if (el && (!pop().hidden || !gpop().hidden)) { pop().hidden = true; gpop().hidden = true; say(tool ? hintOf(tool) : IDLE); } }
  // the Gen menu: under the Gen button, its right edge on the button's (kept inside the window), the waveform in hand marked
  function gpopOpen() {
    const p = gpop(), b = el.querySelector('.dg-b[data-name="Gen"]'); p.hidden = false;
    for (const x of p.querySelectorAll('.dg-w')) x.classList.toggle('on', !!tool && tool.gen === x.dataset.gen);
    p.style.top = (b.offsetTop + b.offsetHeight + 3) + 'px'; p.style.left = Math.max(4, b.offsetLeft + b.offsetWidth - p.offsetWidth) + 'px';
    say('Gen: pick a waveform - ' + (tool && tool.gen ? tool.gen + ' is in hand' : 'sine') + '. Then click in a comment to drop its box.');
  }
  function popOpen(on) {
    if (!on) return popShut();
    const p = pop(), b = el.querySelector('.dg-sym'); p.hidden = false;
    p.style.top = (b.offsetTop + b.offsetHeight + 3) + 'px'; p.style.left = (b.offsetLeft + b.offsetWidth - p.offsetWidth) + 'px';
    say('Symbols: pick one. It is then in hand, as a part is: click where it goes.');
  }
  // (v257-pre14) CHECK: one press reads the schematic the cursor is in - no run is needed - and says in the window what was
  // understood (the breadboard's lines it makes) and what was not, each with its line; a click on one of those goes to its place.
  // Which schematic: the named one ({ schematic NAME) the cursor's line is in; else the drawing the cursor is in; else the only one.
  function checkShut() { if (!el) return; const p = el.querySelector('.dg-read'); if (!p.hidden) { p.hidden = true; p.innerHTML = ''; say(tool ? hintOf(tool) : IDLE); } }
  function check() {
    const e = ed(), Sch = typeof Schematic !== 'undefined' ? Schematic : null, pane = el.querySelector('.dg-read'); if (!e || !Sch) return;
    const text = e.text, at = e.sel.head.line + 1, esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    let had = { defs: {}, subs: [] }, PS = null; try { PS = typeof Breadboard !== 'undefined' && Breadboard.sim ? Breadboard.sim() : null; const b = PS && PS.findBreadboard(text); if (b) had = PS.parseBreadboard(b.text); } catch (x) {}
    const B = typeof BBParts !== 'undefined' ? BBParts : null, known = t => { const k = String(t).toLowerCase(), p = (had.defs && had.defs[k]) || (B && B.PARTS && B.PARTS[k]); return p ? p.kind : null; };
    const names = Sch.named(text), o = { known, subs: had.subs || [] }; let what = '', hit = names.find(d => at >= d.line && at <= d.to);
    if (!hit) { const all = Sch.read(text, o).drawings, d = all.find(d => at >= d.from - 1 && at <= d.to + 1) || (names.length + all.length === 1 || (names.length === 1 && all.length === 1) ? null : undefined);
      if (d) { o.from = d.from; o.to = d.to; what = 'The drawing in lines ' + d.from + '-' + d.to; }
      else if (names.length === 1) hit = names[0];
      else if (all.length === 1) { o.from = all[0].from; o.to = all[0].to; what = 'The drawing in lines ' + all[0].from + '-' + all[0].to; }
      else { pane.hidden = true; pane.innerHTML = ''; return say(all.length || names.length ? 'Check: put the cursor in the schematic to read (this file has ' + Math.max(all.length, names.length) + ').' : 'Check: no schematic is drawn in this file\'s comments yet (a part, a ground or a supply makes a drawing one).', true); } }
    if (hit) { o.from = hit.from; o.to = hit.to; o.named = true; what = 'Schematic ' + (hit.name || '(no name)') + ', lines ' + hit.line + '-' + hit.to;
      const S = (had.subs || []).find(s => s.from && s.from.toLowerCase() === hit.name.toLowerCase()); if (S) { o.params = (S.params || []).map(q => q.name); what += ' (the inside of sub ' + S.name + ')'; } }
    const R = Sch.read(text, o), bb = Sch.toBreadboard(R, { subs: had.subs || [] }), probs = R.problems.map(q => ({ line: q.line, col: q.col, msg: q.msg }));
    for (const l of bb.lines) if (/^\s*'/.test(l) && !/has no value in the drawing$/.test(l)) probs.push({ line: 0, col: 0, msg: l.replace(/^\s*'\s*/, '') });      // (a part or a box that was left out, and why)
    try { if (PS && bb.lines.length) for (const er of PS.parseBreadboard(Sch.kept(PS.findBreadboard(text) ? PS.findBreadboard(text).text : '').concat(o.params ? ['sub _ a ' + o.params.map(n => n + '=1k').join(' ')] : [], bb.lines, o.params ? ['end'] : []).join('\n')).errors) probs.push({ line: 0, col: 0, msg: er.msg }); } catch (x) {}
    const n = R.parts.length + R.boxes.length, good = bb.lines.filter(l => !/^\s*'/.test(l));
    let h = '<div class="dg-rh"><span>' + esc(what + ': ' + (n ? R.parts.length + ' part' + (R.parts.length === 1 ? '' : 's') + (R.boxes.length ? ', ' + R.boxes.length + ' box' + (R.boxes.length === 1 ? '' : 'es') : '') + ', ' + R.nets.length + ' node' + (R.nets.length === 1 ? '' : 's') : 'no part was read') + '.') + '</span><button class="dg-rx" title="Close">\u2715</button></div>';
    if (good.length) h += '<div class="dg-rt">Understood as these breadboard lines:</div><pre class="dg-rl">' + esc(good.map(l => l.replace(/^  /, '')).join('\n')) + '</pre>';
    h += probs.length ? '<div class="dg-rt bad">To look at (' + probs.length + '):</div>' + probs.map(q => `<div class="dg-p${q.line ? ' go' : ''}" data-line="${q.line}" data-col="${q.col}"${q.line ? ' title="Go there"' : ''}>${q.line ? 'line ' + q.line + ', column ' + q.col + ': ' : ''}${esc(q.msg)}</div>`).join('') : n ? '<div class="dg-rt ok">Everything joins: no end is left open and every piece is a part.</div>' : '';
    pane.innerHTML = h; pane.hidden = false; pane.scrollTop = 0;
    say(probs.length ? 'Check: ' + probs.length + ' thing' + (probs.length === 1 ? '' : 's') + ' to look at. Click one to go to its place.' : n ? 'Check: the drawing reads as a whole circuit.' : 'Check: nothing in it was read as a part.', probs.length > 0 || !n);
    api.checked = { what, parts: R.parts.length, boxes: R.boxes.length, nodes: R.nets.length, lines: good, problems: probs };
  }
  function build() {
    el = document.createElement('div'); el.className = 'sc-win dg-win'; el.id = 'dg-win'; el.hidden = true;
    const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;'), btn = (name, glyph, label, title) => `<button class="dg-b" data-name="${esc(name)}" title="${esc(title)}">${ICONS[name] ? '<span class="dg-g dg-icon">' + ICONS[name] + '</span>' : '<span class="dg-g">' + glyph + '</span>'}<span class="dg-l">${esc(label)}</span></button>`;
    let h = '<div class="vp2-analog-head"><span class="mon-title">Diagram characters</span><span class="dg-fill"></span><button class="x" title="Close">✕</button></div><div class="dg-body">';
    h += '<div class="dg-row"><span class="dg-n">Tools</span><div class="dg-grid">' + TOOLS.map(t => btn(t.name, t.glyph, t.label || t.name, t.hint)).join('') + btn('Check', '\u2713', 'Check', 'Check: reads the schematic the cursor is in as a circuit and says what was understood, and what was not').replace('class="dg-b"', 'class="dg-b dg-chk"') + btn('Symbols', SYM_REST, 'Symbols', 'Symbols: \u03A9, \u00B5, \u00B1 and the other label characters').replace('class="dg-b"', 'class="dg-b dg-sym"') + '</div></div>';
    for (const [name, parts] of GROUPS) h += `<div class="dg-row"><span class="dg-n">${name}</span><div class="dg-grid">` + parts.map(p => p ? btn(p.name, p.chars, p.label, p.name + ': click in a comment to put it there') : '<span class="dg-gap"></span>').join('') + '</div></div>';
    h += '<div class="dg-pop" hidden>' + SYMS.map(q => q ? `<button class="dg-s" data-name="${esc(q.name)}" title="${esc(q.name)}"><span class="dg-g">${q.chars}</span></button>` : '<span></span>').join('') + '</div>';
    h += '<div class="dg-pop dg-gpop" hidden><div class="dg-gh">Gen: pick a waveform</div>' + GEN_KINDS.map(k => `<button class="dg-s dg-w" data-name="${k === 'sine' ? 'Gen' : 'Gen ' + k}" data-gen="${k}" title="${k}"><span class="dg-g">${GEN_PIC[k]}</span><span class="dg-wl">${k}</span></button>`).join('') + '</div>';
    el.innerHTML = h + '<div class="dg-read" hidden></div><div class="dg-hint"></div></div>';
    document.body.append(el);
    const all = TOOLS.concat(...GROUPS.map(g => g[1].filter(Boolean)), SYMS.filter(Boolean), GEN_TOOLS.filter(Boolean));
    el.addEventListener('mousedown', ev => {
      const s = ev.target.closest('.dg-s'), b = ev.target.closest('.dg-b');
      if (s && s.classList.contains('dg-w')) { ev.preventDefault(); const t = genTool(s.dataset.gen); if (tool !== t) setTool(t); popShut(); }
      else if (s) { ev.preventDefault(); const t = all.find(t => t.name === s.dataset.name); if (tool === t) popShut(); else setTool(t); }
      else if (b && b.dataset.name === 'Gen') { ev.preventDefault(); if (tool && tool.gen && !gpop().hidden) setTool(null); else { if (!(tool && tool.gen)) setTool(genTool('sine')); gpopOpen(); } }
      else if (b && b.dataset.name === 'Symbols') { ev.preventDefault(); popOpen(pop().hidden); }
      else if (b && b.dataset.name === 'Check') { ev.preventDefault(); popShut(); check(); }
      else if (ev.target.closest('.dg-read')) { const p = ev.target.closest('.dg-p'), x = ev.target.closest('.dg-rx'); ev.preventDefault();
        if (x) checkShut(); else if (p && +p.dataset.line) { const e = ed(), line = Math.min(e.buf.lineCount - 1, +p.dataset.line - 1), pos = { line, ch: Math.min(e.buf.lines[line].length, Math.max(0, (+p.dataset.col || 1) - 1)) }; e.setSelection(pos, pos); e.scrollIntoView(pos); e.focus(); } }
      else if (b) { ev.preventDefault(); setTool(all.find(t => t.name === b.dataset.name)); }
      else popShut();
    });
    document.addEventListener('mousedown', ev => { if (el && !el.contains(ev.target)) popShut(); }, true);
    el.querySelector('.x').onclick = () => api.close();
    // (v253-pre27; Chip: "Why can't the Diagram Characters box be dragged around?" - it had been left out: every window
    // does its own.) Dragged by its title bar, as the other windows are; where it was put is kept for the next time.
    { const head = el.querySelector('.vp2-analog-head'); let dx = 0, dy = 0, mv = false;
      const put = (x, y) => { el.style.left = Math.max(60 - el.offsetWidth, Math.min(window.innerWidth - 60, x)) + 'px'; el.style.top = Math.max(0, Math.min(window.innerHeight - 40, y)) + 'px'; el.style.right = 'auto'; };
      el.addEventListener('mousedown', () => { window.spin2front && window.spin2front(el); });
      head.addEventListener('mousedown', e => { if (e.button || e.target.closest('button, input, select, textarea, label, a') || el.classList.contains('docked') || el.classList.contains('popped')) return; const r = el.getBoundingClientRect(); mv = true; dx = e.clientX - r.left; dy = e.clientY - r.top; e.preventDefault(); });
      window.addEventListener('mousemove', e => { if (mv) put(e.clientX - dx, e.clientY - dy); });
      window.addEventListener('mouseup', () => { if (!mv) return; mv = false; try { localStorage.setItem('spin2.dgPos', JSON.stringify([parseInt(el.style.left), parseInt(el.style.top)])); } catch {} });
      try { const p = JSON.parse(localStorage.getItem('spin2.dgPos') || 'null'); if (p && isFinite(p[0]) && isFinite(p[1])) { el.hidden = false; put(p[0], p[1]); el.hidden = true; } } catch {}
    }
    const e = ed();
    e.scroller.addEventListener('mousedown', onDown, true);
    e.scroller.addEventListener('scroll', showMark); window.addEventListener('resize', showMark);
    e.scroller.addEventListener('mousemove', ev => { if (tool && tool.name === 'Select') hover = cellAt(ev); if (!ev.buttons) hoverAt(ev); else setHover(null); });
    e.scroller.addEventListener('mouseleave', () => setHover(null));
    e.on('change', () => { if (!busy && sel) { sel = null; showMark(); } });
    document.addEventListener('copy', ev => onCopy(ev, false), true); document.addEventListener('cut', ev => onCopy(ev, true), true); document.addEventListener('paste', onPaste, true);
    // a key while a wire is being laid ends it at its last point first (Esc does only that; again, and the tool is put down)
    document.addEventListener('keydown', ev => {
      if (wire && !/^(Shift|Control|Alt|Meta)$/.test(ev.key)) { wireEnd(); if (ev.key === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); return; } }
      // (v253-pre22; Chip: "If an area is selected and backspace or delete is hit, it should erase it.") as Erase dragged over it
      if ((ev.key === 'Delete' || ev.key === 'Backspace') && sel && tool && tool.name === 'Select' && el && !el.hidden && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !/^(INPUT|SELECT)$/.test(ev.target.tagName || '')) {
        ev.preventDefault(); ev.stopImmediatePropagation();
        eraseSel(); return;
      }
      // (and should the keyboard still be elsewhere - a click on the window's own face: Undo and Redo with a tool in hand are the editor's)
      if (tool && el && !el.hidden && (ev.ctrlKey || ev.metaKey) && !ev.altKey && /^[zy]$/i.test(ev.key) && !ed().focused && !/^(INPUT|SELECT|TEXTAREA)$/.test(ev.target.tagName || '')) {
        ev.preventDefault(); ev.stopImmediatePropagation(); ed().focus();
        if (/y/i.test(ev.key) || ev.shiftKey) ed().redo(); else ed().undo(); return;
      }
      if (ev.key === 'Escape' && el && !el.hidden && (!pop().hidden || !gpop().hidden)) { ev.preventDefault(); ev.stopImmediatePropagation(); popShut(); return; }
      if (ev.key === 'Escape' && tool && el && !el.hidden) setTool(null);
    }, true);
    say(IDLE);
  }
  // (v258-pre9; his "Okay, looks good" to the mock-up) A DOUBLE-CLICK ON A GEN BOX OPENS ITS FORM: name, output and reference
  // (from the wiring: shown, not changed here), the waveform, and the figures that waveform uses - a change of waveform
  // swaps them, keeping the centre, amplitude and output resistance. Apply writes the box again (genInner): its first line
  // and the wire on it stay where they are, the box grows or shrinks downward (a { } comment gets lines before its
  // closing one if it must), as one Undo. Words the form does not know are kept, each on a line of its own.
  const GEN_KEYS = ['v', 'amp', 'f', 'phase', 'duty', 'f0', 'f1', 'dur', 'log', 'rms', 'r'];
  const GEN_FIELDS = { dc: ['v', 'rms', 'r'], sine: ['v', 'amp', 'f', 'phase', 'r'], square: ['v', 'amp', 'f', 'duty', 'phase', 'r'], triangle: ['v', 'amp', 'f', 'phase', 'r'],
    saw: ['v', 'amp', 'f', 'phase', 'r'], sweep: ['v', 'amp', 'f0', 'f1', 'dur', 'log', 'r'], noise: ['v', 'rms', 'r'] };
  const GEN_LABEL = { v: 'Centre', amp: 'Amplitude', f: 'Frequency', phase: 'Phase', duty: 'Duty', f0: 'Start frequency', f1: 'End frequency', dur: 'Sweep time', log: 'Logarithmic', rms: 'Noise (rms)', r: 'Output resistance' };
  const genNumOk = t => /^(\u00B1|\+-|\+\/-)?[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?\s*([pnuµmkKMG]?)(ohms?|Ω|hz|Hz|V|v|s|deg|\u00B0)?%?$/.test(String(t).trim());
  // the settings of a box as the reader found it
  function genRead(b) {
    const g = { id: b.auto ? '' : b.id || '', kind: 'sine', rest: [] }, nums = [];
    for (const w of b.extra || []) { const t = String(w), low = t.toLowerCase(), m = /^([A-Za-z][\w]*)=(.*)$/.exec(t);
      if (GEN_KINDS.includes(low)) g.kind = low; else if (low === 'log') g.log = true;
      else if (m && GEN_KEYS.includes(m[1].toLowerCase())) g[m[1].toLowerCase()] = m[2];
      else if (!m && genNumOk(t) && nums.length < 3) nums.push(t); else g.rest.push(t); }
    const pos = g.kind === 'dc' || g.kind === 'noise' ? ['v'] : g.kind === 'sweep' ? ['v', 'amp'] : ['v', 'amp', 'f'];
    nums.forEach((t, i) => { if (pos[i] && g[pos[i]] == null) g[pos[i]] = t; else g.rest.push(t); });
    return g;
  }
  let gform = null;
  function genFormShut() { if (gform) { gform.remove(); gform = null; } }
  function genForm(b, ev) {
    genFormShut(); const e = ed(), L = e.buf.lines, esc = t => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    const g = genRead(b), out = (b.pins || []).find(q => q.side === 'right') || (b.pins || [])[0], ref = (b.pins || []).find(q => q !== out);
    g.pin = out ? out.pin : 'out';
    const f = document.createElement('div'); f.className = 'bb-props dg-genform'; gform = f;
    const fields = k => GEN_FIELDS[k].map(key => key === 'log' ? `<label><span>${GEN_LABEL[key]}</span><input type="checkbox" data-k="log" style="flex:0 0 auto"${g.log ? ' checked' : ''}></label>`
      : `<label><span>${key === 'v' && k === 'dc' ? 'Level' : GEN_LABEL[key]}</span><input data-k="${key}" value="${esc(g[key] != null ? g[key] : (GEN_DEF[k][key] || ''))}" placeholder="${key === 'r' ? (k === 'dc' ? '0.1' : '50') + ' (default)' : key === 'phase' ? '0' : key === 'rms' && k !== 'noise' ? 'none' : ''}"></label>`).join('');
    const draw = () => { f.innerHTML = `<div class="bb-props-head">Signal generator ${esc(g.id || b.id)}</div>`
      + `<label><span>Name</span><input data-k="id" value="${esc(g.id || b.id)}"></label>`
      + `<label><span>Output</span><input value="${esc(out ? out.node : '')}" readonly tabindex="-1" class="ro"></label><label><span>Reference</span><input value="${esc(ref ? ref.node : 'GND')}" readonly tabindex="-1" class="ro"></label>`
      + `<label><span>Waveform</span><select data-k="kind">${GEN_KINDS.map(k => `<option${k === g.kind ? ' selected' : ''}>${k}</option>`).join('')}</select></label>`
      + fields(g.kind) + `<div class="bb-props-err"></div><div class="bb-props-btns"><button class="ok">Apply</button><button class="no">Close</button></div>`; };
    const take = () => { for (const i of f.querySelectorAll('[data-k]')) { const k = i.dataset.k; if (k === 'kind') continue; if (k === 'log') g.log = i.checked; else g[k] = i.value.trim(); } };
    draw(); document.body.append(f);
    const R = e.scroller.getBoundingClientRect(), cell = e.adv * e.fontSize, x = R.left + e.gutterW + e.padLeft + (b.c1 + 3) * cell - e.scroller.scrollLeft, y = R.top + e.tops[b.row0] - e.scroller.scrollTop;
    f.style.left = Math.max(4, Math.min(window.innerWidth - f.offsetWidth - 4, x)) + 'px'; f.style.top = Math.max(4, Math.min(window.innerHeight - f.offsetHeight - 4, y)) + 'px';
    const err = t => { f.querySelector('.bb-props-err').textContent = t; };
    f.addEventListener('change', ev2 => { if (ev2.target.dataset.k !== 'kind') return; take(); const was = g.kind; g.kind = ev2.target.value;
      for (const k of GEN_KEYS) if (!GEN_FIELDS[g.kind].includes(k)) delete g[k];
      for (const [k, v] of Object.entries(GEN_DEF[g.kind])) if (g[k] == null || g[k] === '' || (k === 'v' && (was === 'dc') !== (g.kind === 'dc'))) g[k] = v;
      draw(); });
    f.addEventListener('keydown', ev2 => { if (ev2.key === 'Escape') { ev2.preventDefault(); ev2.stopPropagation(); genFormShut(); e.focus(); } else if (ev2.key === 'Enter') { ev2.preventDefault(); f.querySelector('.ok').click(); } });
    f.addEventListener('click', ev2 => {
      if (ev2.target.closest('.no')) { genFormShut(); e.focus(); return; }
      if (!ev2.target.closest('.ok')) return;
      take(); if (!/^[A-Za-z][\w]*\d*$/.test(g.id || 'GEN1')) return err('The name begins with a letter (GEN2).');
      for (const k of GEN_FIELDS[g.kind]) if (k !== 'log' && g[k] && !genNumOk(g[k])) return err(GEN_LABEL[k] + ': "' + g[k] + '" is not a figure (100kHz, 1.65V, 50%, 100us).');
      for (const k of ['v', 'amp', 'f', 'f0', 'f1', 'dur', 'rms']) if (GEN_FIELDS[g.kind].includes(k) && (k !== 'rms' || g.kind === 'noise') && !g[k]) return err(GEN_LABEL[k] + ' is needed.');
      // (v258-pre21) WHILE IT RUNS THE NEW WORDS TAKE AT ONCE: a figure changed by a live click is kept as a setting of the
      // run (the breadboard's overrides) and would mask the box's new text, so that setting goes first; the edit then
      // rewires the running circuit as any edit of the block does (breadboard.js edited). Put back if the box cannot be written.
      const BB = window.spin2breadboard, ov = BB && BB.overrides, keep = ov && BB.unset ? [...new Set([b.id, g.id].filter(Boolean))].map(id => [id, ov.get(id) && Object.assign({}, ov.get(id))]) : [];
      for (const [id] of keep) BB.unset(id, 'spec');
      const why = genWrite(b, g); if (why) { for (const [id, o] of keep) if (o) ov.set(id, o); return err(why); }
      genFormShut(); e.focus();
    });
    setTimeout(() => { const i = f.querySelector('select'); if (i) i.focus(); }, 0);
  }
  // write the box again from its settings; a reason when it cannot
  function genWrite(b, g) {
    const e = ed(), base = e.buf.lines.slice(), w = b.c1 - b.c0 - 1, inn = genInner(g, w);
    if (!inn) return 'A setting is wider than the box: shorten it, or widen the box first.';
    if (base[b.row0 + 1][b.c1] !== '\u251C') return 'This box\'s pin is not on its first line: change its words by typing them.';
    const oldH = b.row1 - b.row0 + 1, n = inn.length + 2, bot = base[b.row1].slice(b.c0, b.c1 + 1);
    if (n !== oldH && /[^\u2500\u2514\u2518]/.test(bot)) return 'A wire leaves the box\'s bottom: the box cannot grow or shrink. Take that wire off first.';
    const ss = Sess(base, { r: b.row0, c: b.c0 }, true), st = stage(ss, [b.row0, b.row0 + n - 1]), at = r => st.map({ r, c: 0 }).r;
    for (let r = b.row1 + 1; r < b.row0 + n; r++) { const rr = at(r); if (rr >= st.g.rows || !st.ok(rr, b.c0) || !st.ok(rr, b.c1)) return 'The box would go past the end of its comment.';
      for (let c = b.c0; c <= b.c1; c++) if (st.g.get(rr, c) !== ' ') return 'Something is drawn under the box: make room for ' + (b.row0 + n - 1 - b.row1) + ' more line' + (b.row0 + n - 1 - b.row1 > 1 ? 's' : '') + ' there first.'; }
    const put = (r, txt) => { const rr = at(r); for (let i = 0; i < txt.length; i++) st.g.set(rr, b.c0 + i, txt[i]); };
    for (let i = 1; i < n - 1; i++) { const r = b.row0 + i, old = i < oldH - 1 ? base[r] : null;
      put(r, (old ? old[b.c0] : '\u2502') + inn[i - 1] + (old ? old[b.c1] : '\u2502')); }
    put(b.row0 + n - 1, bot);
    for (let r = b.row0 + n; r <= b.row1; r++) put(r, ' '.repeat(b.c1 - b.c0 + 1));
    commitS(ss, st); return null;
  }
  // (v258-pre12; Chip, 21 Dec 2026: "It would also be nice to be able to double-click on any of these structures (discreet
  // and special-function boxes) and be able to reconfigure them, like I can with a Gen box. This would be great for setting
  // resistor and cap values, etc." - "go") A DOUBLE-CLICK ON A PART, ITS NAME OR ITS VALUE, OR ON AN OP-AMP'S, A COMPARATOR'S
  // OR A REGULATOR'S BOX, OPENS ITS FORM: its name and the words that set it (a resistor's value, a pot's value and position,
  // an LED's colour, a diode's type, a box's part number, a regulator's voltage). Apply writes each changed word where it
  // is - a longer one only into blank cells beside it (the form says so when there is no room) - and a word that is not
  // there yet under the name (a part) or on a blank line of the box, right-aligned (a box). One Undo.
  const PART_FIELDS = { r: [['value', 'Resistance', '220, 4k7, 1M']], c: [['value', 'Capacitance', '100n, 10u']], l: [['value', 'Inductance', '1m, 47u']],
    pot: [['value', 'Resistance', '10k'], ['pos', 'Position', '50%']], ldr: [['value', 'Light', '50%']], led: [['value', 'Colour', 'red']], d: [['value', 'Type', '1N4148']] };
  const TRANSISTOR = { npn: ['2N3904'], pnp: ['2N3906'], nmos: ['2N7000'], pmos: ['BS250'] };
  const partsOf = kind => { const B = window.BBParts, o = []; try { for (const p of Object.values((B && B.PARTS) || {})) if (p && p.kind === kind && p.name) o.push(p.name); } catch (x) {} return o.length ? [...new Set(o)] : TRANSISTOR[kind]; };
  // (v258-pre21) what a switch is drawn as, by its characters: a push button 18 / 19 (a wire into its side: 18 / 14), a toggle's arm 2 / 3
  const wired = q => (q.pins || []).some(x => x.pin === 'control' && !x.open);
  const SW_STATES = [{ when: q => q.toggle, label: 'Arm', chars: { up: C(2), down: C(3) } },
    { when: q => q.button && wired(q), label: 'Drawn', chars: { 'open (closed while high)': C(18), 'closed (open while high)': C(14) } },
    { when: q => q.button, label: 'Drawn', chars: { 'open (NO)': C(18), 'closed (NC)': C(19) } }];
  const LED_COLOURS = ['red', 'orange', 'yellow', 'green', 'blue', 'white', 'ir'], DIODE_TYPES = ['1N4148', '1N4001', '1N5817', 'schottky'];
  const BOX_MODELS = { opamp: ['LM358', 'MCP6002'], comp: ['LM393', 'MCP6541'], vreg: ['LM1117-3.3', 'MCP1700-3.3', 'LM7805'] };
  const figOk = t => /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?\s*([pnuµmkKMGR]\d*)?(ohms?|Ω|F|H|V|%)?$/.test(String(t).trim()) || /^\d+[pnuµmkKMGR]\d+$/.test(String(t).trim());
  // the place of a word in the rows near a part (its name): [r, c0, c1]
  function wordNear(lines, text, r0, r1, c0, c1) { if (!text) return null; const re = new RegExp('(^|[^\\w.%])' + String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w.%])', 'g');
    let best = null; for (let r = Math.max(0, r0); r <= Math.min(lines.length - 1, r1); r++) for (const m of (lines[r] || '').matchAll(re)) { const a = m.index + m[1].length, b = a + String(text).length - 1, d = Math.abs(r - (r0 + r1) / 2) + Math.max(0, c0 - b, a - c1) / 4;
      if (a <= c1 + 10 && b >= c0 - 10 && (!best || d < best.d)) best = { at: [r, a, b], d }; } return best && best.at; }
  // what a double-click is on: { part } or { box }, with its fields
  function formOf(lines, R, p) {
    for (const b of R.boxes || []) if (b.row0 != null && p.r >= b.row0 && p.r <= b.row1 && p.c >= b.c0 && p.c <= b.c1) {
      if (b.kind === 'gen') return { gen: b };
      // (v258-pre21) A SUB-CIRCUIT'S USE: its name, and each key=value word in it a field of its own (r=220: Resistance r)
      if (!b.kind && b.name) { const F = [{ k: 'id', label: 'Name', val: b.auto ? '' : b.id, at: b.auto ? null : (q => q ? [q.r, q.c0, q.c1] : null)((b.words || []).find(x => x.text === b.id)), ph: b.id }];
        for (const q of b.words || []) { const m = /^([A-Za-z_]\w*)=(.+)$/.exec(q.text); if (m) F.push({ k: 'v:' + m[1], label: m[1] + ' =', val: m[2], at: [q.r, q.c0 + m[1].length + 1, q.c1], ph: m[2] }); }
        return { box: b, sub: true, title: b.name + ' ' + b.id, F }; }
      if (!BOX_MODELS[b.kind]) return null;
      const w = t => { const q = (b.words || []).find(x => x.text === t); return q ? [q.r, q.c0, q.c1] : null; }, F = [];
      F.push({ k: 'id', label: 'Name', val: b.auto ? '' : b.id, at: b.auto ? null : w(b.id), ph: b.id });
      if (b.kind === 'vreg') { const v = (b.words || []).find(x => /^[\d.]+V$/i.test(x.text)); F.push({ k: 'volts', label: 'Voltage', val: v ? v.text : '', at: v ? [v.r, v.c0, v.c1] : null, ph: '3.3V' }); }
      const model = b.model || (b.extra || []).find(t => !/^[\d.]+V$/i.test(t) && !/^(oc|od|opendrain|opencollector)$/i.test(t) && !/=/.test(t)) || '';
      F.push({ k: 'model', label: 'Part number', val: model, at: model ? w(model) : null, list: BOX_MODELS[b.kind], ph: b.kind === 'vreg' ? 'none' : 'none (ideal)' });
      return { box: b, title: ({ opamp: 'Op-amp', comp: 'Comparator', vreg: 'Regulator' })[b.kind] + ' ' + b.id, F };
    }
    const ext = partAt(lines, p);
    for (const q of R.parts || []) {
      const rows = q.upright ? 2 : 0, on = (ext && q.row >= ext.r0 - rows && q.row <= ext.r1 && q.c0 <= ext.c1 && q.c1 >= ext.c0)
        || [q.valueAt, q.posAt].some(a => a && a[0] === p.r && p.c >= a[1] && p.c <= a[2]);
      const idAt = q.auto ? null : wordNear(lines, q.id, q.row - 3, q.row + 3, q.c0, q.c1);
      if (!on && !(idAt && idAt[0] === p.r && p.c >= idAt[1] && p.c <= idAt[2])) continue;
      const F = [{ k: 'id', label: 'Name', val: q.auto ? '' : q.id, at: idAt, ph: q.id }];
      for (const [k, label, ph] of PART_FIELDS[q.kind] || []) F.push({ k, label, val: (k === 'pos' ? q.pos : q.value) || '', at: k === 'pos' ? q.posAt || null : q.valueAt || null, ph,
        list: q.kind === 'led' ? LED_COLOURS : q.kind === 'd' ? DIODE_TYPES : null });
      // (v258-pre21) A TRANSISTOR'S PART NUMBER is its value word (2N3904 ...: the breadboard's own list for its kind)
      if (TRANSISTOR[q.kind]) F.push({ k: 'value', label: 'Part number', val: q.value || '', at: q.valueAt || null, ph: TRANSISTOR[q.kind][0], list: partsOf(q.kind) });
      // (v258-pre21) A BUTTON, A SWITCH OR A TOGGLE: drawn open or closed (up or down) - the one character that says it
      if (q.kind === 'switch') { const row = lines[q.row] || '', set = SW_STATES.find(S => S.when(q)), at = set && [...Array(q.c1 - q.c0 + 1).keys()].map(i => q.c0 + i).find(c => Object.values(set.chars).includes(row[c]));
        if (set && at != null) F.push({ k: 'state', label: set.label, val: Object.keys(set.chars).find(k => set.chars[k] === row[at]), choice: Object.keys(set.chars), cell: [q.row, at], chars: set.chars }); }
      return { part: q, idAt, title: (q.name ? q.name[0].toUpperCase() + q.name.slice(1) : q.kind) + ' ' + q.id, F };
    }
    return null;
  }
  // write the changed words: a reason when one cannot be
  function formWrite(it, vals, all) {
    const e = ed(), base = e.buf.lines.slice(), g = Grid(base), ok = commentMap(base), b = it.box, q = it.part, taken = new Set(all.map(x => x.id));
    if (vals.id && vals.id !== (it.F[0].val || it.F[0].ph) && taken.has(vals.id)) return 'There is already a ' + vals.id + ': choose another name.';
    const blank = (r, c) => { const ch = g.get(r, c); return ch === ' ' && ok(r, c); };
    for (const f of it.F) {
      const t = (vals[f.k] || '').trim(); if (t === (f.val || '')) continue;
      if (f.k === 'id' && !t) continue;                            // (a name taken away: kept - the reader gives one anyway)
      if (f.chars) { if (!f.chars[t]) return f.label + ': ' + Object.keys(f.chars).join(' or ') + '.'; g.set(f.cell[0], f.cell[1], f.chars[t]); continue; }
      if (/\s/.test(t)) return f.label + ': one word, no spaces.';
      if (f.at) { const [r, c0, c1] = f.at, n = c1 - c0 + 1, right = !!b && c1 === b.c1 - 2;
        if (!t) { for (let c = c0; c <= c1; c++) g.set(r, c, ' '); continue; }
        if (right) { const s0 = c1 - t.length + 1; for (let c = s0 - 1; c < c0; c++) if (!blank(r, c)) return 'No room for ' + t + ' in the box: make it wider first.'; for (let c = c0; c <= c1; c++) g.set(r, c, ' '); for (let i = 0; i < t.length; i++) g.set(r, s0 + i, t[i]); }
        else { const lim = b ? b.c1 - 1 : Infinity, need = c0 + t.length;
          // (v258-pre21) A LABEL IN THE WAY IS NUDGED OVER: the first word after this one on its row, when it is in the way, moves
          // right by the shortfall (one space kept between) if the cells beyond it are blank, inside the comment; nothing else moves
          { let x = c1 + 1; while (x <= need && blank(r, x)) x++;
            if (x <= need && isWordCh(g.get(r, x))) { let xe = x; while (isWordCh(g.get(r, xe + 1))) xe++; const by = need + 1 - x;
              let fine = xe + by < lim; for (let c = xe + 1; c <= xe + by + 1 && fine; c++) fine = c === xe + by + 1 ? (g.get(r, c) === ' ' || !g.get(r, c)) : blank(r, c);
              if (fine) { const w = []; for (let c = x; c <= xe; c++) { w.push(g.get(r, c)); g.set(r, c, ' '); } w.forEach((ch, i) => g.set(r, x + by + i, ch));
                for (const f2 of it.F) if (f2.at && f2.at[0] === r && f2.at[1] >= x && f2.at[2] <= xe) f2.at = [r, f2.at[1] + by, f2.at[2] + by]; } } }
          for (let c = c1 + 1; c <= need; c++) if (c >= lim || (c < need && !blank(r, c)) || (c === need && g.get(r, c) !== ' ')) return 'No room for ' + t + ' there: move what is beside it first.';
          for (let c = c0; c <= c1; c++) g.set(r, c, ' '); for (let i = 0; i < t.length; i++) g.set(r, c0 + i, t[i]); }
        continue; }
      if (!t) continue;
      // not written yet: a part's under its name (or under the part); a box's on a blank line of it, right-aligned
      let spot = null;
      if (b) { for (let r = b.row0 + 1; r < b.row1 && !spot; r++) { const s0 = b.c1 - 1 - t.length; let fine = s0 > b.c0 + 1; for (let c = s0 - 1; c <= b.c1 - 1 && fine; c++) fine = blank(r, c); if (fine) spot = [r, s0]; }
        if (!spot) return 'No blank line in the box for ' + t + ': type it in.'; }
      else { const idA = it.idAt, r = idA ? q.row + (q.row - idA[0]) : q.row + 1, c0 = idA ? idA[1] : q.c0; let fine = r >= 0 && r < g.rows; for (let c = c0 - 1; c <= c0 + t.length && fine; c++) fine = c < 0 || blank(r, c) || (c === c0 - 1 || c === c0 + t.length) && g.get(r, c) === ' ';
        if (!fine) return 'No room for ' + t + ' beside ' + q.id + ': type it in.'; spot = [r, c0]; }
      for (let i = 0; i < t.length; i++) g.set(spot[0], spot[1] + i, t[i]);
    }
    commit(base, g); return null;
  }
  function partForm(it, R) {
    genFormShut(); const e = ed(), esc = t => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    const f = document.createElement('div'); f.className = 'bb-props dg-genform dg-partform'; gform = f;
    f.innerHTML = `<div class="bb-props-head">${esc(it.title)}</div>` + it.F.map((x, i) => x.choice ? `<label><span>${esc(x.label)}</span><select data-k="${x.k}">${x.choice.map(o => `<option${o === x.val ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`
      : `<label><span>${esc(x.label)}</span><input data-k="${x.k}" value="${esc(x.val)}" placeholder="${esc(x.ph || '')}"${x.list ? ` list="dg-list-${i}"` : ''}>${x.list ? `<datalist id="dg-list-${i}">${x.list.map(o => `<option value="${esc(o)}">`).join('')}</datalist>` : ''}</label>`).join('')
      + `<div class="bb-props-err"></div><div class="bb-props-btns"><button class="ok">Apply</button><button class="no">Close</button></div>`;
    document.body.append(f);
    const r0 = it.box ? it.box.row0 : it.part.row, c1 = it.box ? it.box.c1 : it.part.c1, Rr = e.scroller.getBoundingClientRect(), cell = e.adv * e.fontSize;
    const x = Rr.left + e.gutterW + e.padLeft + (c1 + 4) * cell - e.scroller.scrollLeft, y = Rr.top + e.tops[r0] - e.scroller.scrollTop;
    f.style.left = Math.max(4, Math.min(window.innerWidth - f.offsetWidth - 4, x)) + 'px'; f.style.top = Math.max(4, Math.min(window.innerHeight - f.offsetHeight - 4, y)) + 'px';
    const err = t => { f.querySelector('.bb-props-err').textContent = t; };
    f.addEventListener('keydown', ev => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); genFormShut(); e.focus(); } else if (ev.key === 'Enter') { ev.preventDefault(); f.querySelector('.ok').click(); } });
    f.addEventListener('click', ev => {
      if (ev.target.closest('.no')) { genFormShut(); e.focus(); return; }
      if (!ev.target.closest('.ok')) return;
      const vals = {}; for (const i of f.querySelectorAll('input[data-k], select[data-k]')) vals[i.dataset.k] = i.value.trim();
      for (const x of it.F) if (/^v:/.test(x.k) && !vals[x.k]) return err(x.label + ' needs a value (or type the box\'s words).');
      if (vals.id && !/^[A-Za-z][\w]*$/.test(vals.id)) return err('The name begins with a letter (R2, U3).');
      const q = it.part;
      if (q && ['r', 'c', 'l', 'pot'].includes(q.kind) && vals.value && !figOk(vals.value)) return err('"' + vals.value + '" is not a value (220, 4k7, 100n, 1m).');
      if (vals.pos && !/^\d+(\.\d+)?%$|^0?\.\d+$|^1$/.test(vals.pos)) return err('Position: a percentage, 0% to 100%.');
      if (q && q.kind === 'led' && vals.value && !LED_COLOURS.includes(vals.value.toLowerCase())) return err('Colour: ' + LED_COLOURS.join(', ') + '.');
      if (vals.volts && !/^\d+(\.\d+)?V$/i.test(vals.volts)) return err('Voltage: 3.3V, 5V ...');
      const why = formWrite(it, vals, (R.parts || []).concat(R.boxes || [])); if (why) return err(why);
      genFormShut(); e.focus();
    });
    setTimeout(() => { const i = f.querySelector('input[data-k]:not([data-k="id"]), select[data-k]') || f.querySelector('input'); if (i) { i.focus(); if (i.select) i.select(); } }, 0);
  }
  function genDbl(ev) {
    if (tool || ev.button !== 0 || typeof Schematic === 'undefined') return;
    const e = ed(), p = cellAt(ev); if (!commentMap(e.buf.lines)(p.r, p.c)) return;
    let R; try { R = Schematic.read(e.text, { cells: true, named: true }); } catch (x) { return; }
    const it = formOf(e.buf.lines, R, p); if (!it) return;
    ev.preventDefault(); ev.stopImmediatePropagation(); const at = { line: p.r, ch: Math.min(e.buf.lines[p.r].length, p.c) }; e.setSelection(at, at);
    if (it.gen) genForm(it.gen, ev); else partForm(it, R);
  }
  { const hook = () => { const e = ed(); if (!e || !e.scroller) return void setTimeout(hook, 300); e.scroller.addEventListener('dblclick', genDbl, true);
      document.addEventListener('mousedown', ev => { if (gform && !gform.contains(ev.target)) genFormShut(); }, true); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hook); else hook(); }
  const api = {
    open() { if (!ed()) return; if (!el) build(); el.hidden = false; setTool(null); },
    close() { if (el) { const had = !el.hidden && (el.contains(document.activeElement) || document.activeElement === document.body); setTool(null); checkShut(); el.hidden = true; setHover(null); if (had) { const e = ed(); if (e) { try { e.focus(); } catch (x) {} } } } },      // (lane 2, rule J: its x pressed, the keyboard was left on the page's body - it goes to the code)
    check() { if (!el) build(); check(); return api.checked; }, checked: null,
    tool(name) { if (!el) build(); const all = TOOLS.concat(...GROUPS.map(g => g[1].filter(Boolean)), SYMS.filter(Boolean), GEN_TOOLS.filter(Boolean)), t = all.find(x => x.name === name); if (tool !== t) setTool(t); return !!t; },
    get tools() { return TOOLS.map(t => t.name); }, get symbols() { return SYMS.filter(Boolean).map(q => ({ name: q.name, chars: q.chars })); }, get parts() { return GROUPS.map(g => [g[0], g[1].filter(Boolean).map(p => ({ name: p.name, chars: p.chars, at: p.at, block: p.block }))]); },
    get el() { return el; }, get now() { return tool && tool.name; }, get wire() { return wire && wire.pts.map(p => ({ ...p })); }, get selection() { return sel && { ...sel }; }, cellAt, isComment: (r, c) => commentMap(ed().buf.lines)(r, c),
    // (tests) a move done on text lines, as a drag would: { lines, ok: false when it would land on something }; a press's selection
    _move(lines, s, dr, dc) { const g = Grid(lines), done = moveBlock(g, commentMap(lines), s, dr, dc); return { lines: done ? g.lines.map(l => l.replace(/ +$/, '')) : lines.slice(), ok: done, why: done ? null : moveWhy }; },
    get hover() { return hov && hov.cells.map(x => x.join(',')); },
    _formOf: (lines, r, c) => { const R = Schematic.read(lines.join('\n'), { cells: true, named: true }), it = formOf(lines, R, { r, c }); return it && { title: it.title, gen: !!it.gen, F: it.F && it.F.map(f => ({ k: f.k, val: f.val, at: f.at })) }; },
    _genInner: genInner, _genRead: genRead, get genForm() { return gform; },
    _press(lines, r, c) { const p = partAt(lines, { r, c }); return p && withLabels(lines, p, commentMap(lines)); },
  };
  window.spin2diagram = api;
})();
