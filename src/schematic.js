// ─────────────────────────────────────────────────────────────────────────────
//  A DRAWN SCHEMATIC READ BACK AS A CIRCUIT (v255-pre1; Chip, 16 Dec 2026: "a schematic editor, virtual breadboard
//  relationship" - step 2 of the direction he chose: "a drawn schematic read back as the netlist ... so the header's
//  drawing IS the circuit"; and the tool asked about on 16 Dec, 11:57: "A READ-BACK IN WORDS (each part, where, what it
//  joins; what does not join)").
//  A schematic drawn in a comment with the Parallax font's diagram characters (guides/diagram-characters.md,
//  src/diagram.js) is plain text on a grid, and every character has known connection points. So it can be READ:
//    Schematic.read(text, opts)     the parts, the boxes, the nodes, what does not join
//    Schematic.say(reading)         the same in words, for a person or an AI to check a drawing by
//    Schematic.toBreadboard(reading, known)   the lines of a { breadboard } block that make that circuit
//  NO PAGE IS NEEDED: the app's Breadboard window uses it (From drawing...), and an AI's tool read_drawing, in the page
//  and in the helper alike (src/bench-core.js).
//
//  HOW A DRAWING IS READ (the guide says the same to whoever draws: tools/kb-diagram/make.py - KEEP THEM THE SAME):
//  - ONLY COMMENTS are looked at ({ }, {{ }}, after '), and of them only the stretches of lines that hold a schematic
//    part, a ground or a supply: a flow chart, a table or a waveform is not a circuit and is passed over.
//  - WIRES join where their characters reach each other. A dotted character joins all its arms. A plain crossing does
//    NOT join (two wires pass). A plain tee is read as joined, and said (the dot is the schematic's way).
//  - A PART is its recipe's characters in order; a piece on its own is said, not guessed at. Where each takes its
//    wires is PARTS below. The FETs' symbol is the same both ways up, so: N-FET drain on top, source below; P-FET
//    source on top, drain below (each as it is usually drawn). NPN: emitter (the arrow) below; PNP: above.
//    (v256-pre7) The FET's right piece with an ARROW (20 for the N-FET, 21 for the P-FET) says the same: the arrow is on
//    the source. The plain right piece (27) is read as before. 18 27 is a push button drawn open, 19 27 one drawn closed.
//  - A NODE'S NAME is the word at a wire's end (beside an input / output end or a wire's free end, one space away at
//    most; over a supply; over or under a tall arrow): P0..P63 a pin, GND, 3V3 - a voltage (12V, 5V) is a supply of
//    that many volts - any other word a node of the circuit. The ground symbol is GND; a supply symbol with nothing
//    over it is 3V3. Ends with the same name are the same node, wherever they are. A node with no name is n1, n2 ...
//  - A PART'S LABELS are the words nearest to it: its designator (R1, C2, Q1 - a word that begins as its kind does)
//    and its value (10k, 100nF, 470µH; a diode's or transistor's part number; an LED's colour). A sideways part is
//    looked for above and below, an upright one and a transistor to its sides (and the line above / below there).
//  - A BOX WITH A NAME IN IT is a part the font has no symbol for: each wire that meets its wall is a pin, named by the
//    word just inside the wall there. It becomes a use of the sub-circuit of that name, if the block has one.
//    (v256-pre7) A THICK BOX (corners 4 5 6 7, bars 16 17, walls 18 19) is read the same way.
//  Everything that could not be read as meant is in `problems`, each with its line and column.
// ─────────────────────────────────────────────────────────────────────────────
(function (root) {
  const C = n => String.fromCharCode(0xF000 + n);
  const N = 1, E = 2, S = 4, W = 8, OPP = { 1: 4, 2: 8, 4: 1, 8: 2 }, STEP = { 1: [-1, 0], 2: [0, 1], 4: [1, 0], 8: [0, -1] }, SIDES = [N, E, S, W];
  const SIDE_SAYS = { 1: 'upper', 2: 'right', 4: 'lower', 8: 'left' };
  // the wire characters: which sides they reach, and whether they are joined (a dot) - as src/diagram.js has them
  const WIRE = { '─': [10, 0], '│': [5, 0], '┌': [6, 0], '┐': [12, 0], '└': [3, 0], '┘': [9, 0], '├': [7, 0], '┤': [13, 0], '┬': [14, 0],
    '┴': [11, 0], '┼': [15, 0], '┣': [7, 1], '┫': [13, 1], '┳': [14, 1], '┻': [11, 1], '╋': [15, 1] };
  // PARTS: name, the breadboard's kind, the characters, and the pins: [which character, which side, the pin's name]
  const P = (name, kind, chars, pins, upright) => ({ name, kind, chars, pins: pins.map(([i, side, pin]) => ({ i, side, pin })), upright: !!upright });
  const PARTS = [
    P('resistor', 'r', C(189) + C(190), [[0, W, 'a'], [1, E, 'b']]),
    P('capacitor', 'c', C(171), [[0, W, 'a'], [0, E, 'b']]),
    P('inductor', 'l', C(183) + C(184), [[0, W, 'a'], [1, E, 'b']]),
    P('crystal', 'xtal', C(127), [[0, W, 'a'], [0, E, 'b']]),
    P('diode', 'd', C(166) + C(167), [[0, W, 'anode'], [1, E, 'cathode']]),
    P('LED', 'led', C(166) + C(168), [[0, W, 'anode'], [1, E, 'cathode']]),
    P('resistor', 'r', C(188), [[0, N, 'a'], [0, S, 'b']], 1),
    P('capacitor', 'c', C(172) + C(173) + C(174), [[1, N, 'a'], [1, S, 'b']], 1),
    P('inductor', 'l', C(182), [[0, N, 'a'], [0, S, 'b']], 1),
    P('switch', 'switch', '┤' + C(27), [[1, N, 'a'], [1, S, 'b'], [0, W, 'control']], 1),
    P('N-FET', 'nmos', C(25) + C(27), [[1, N, 'drain'], [0, W, 'gate'], [1, S, 'source']], 1),
    P('P-FET', 'pmos', C(26) + C(27), [[1, S, 'drain'], [0, W, 'gate'], [1, N, 'source']], 1),
    P('N-FET', 'nmos', C(25) + C(20), [[1, N, 'drain'], [0, W, 'gate'], [1, S, 'source']], 1),
    P('P-FET', 'pmos', C(26) + C(21), [[1, S, 'drain'], [0, W, 'gate'], [1, N, 'source']], 1),
    // (v256-pre11; Chip, 19 Dec 2026: "an open pushbutton with a wire attached on the left, or this new closed-pushbutton character
    // with a wire on its left half would both make a dynamic analog switch") 14 is 19's block with a wire into its left half: 14 27
    // is a button drawn closed that a wire can reach. A button with a wire into its side is an ANALOG SWITCH (toBreadboard).
    Object.assign(P('push button', 'switch', C(18) + C(27), [[1, N, 'a'], [1, S, 'b'], [0, W, 'control']], 1), { button: 'open' }),
    Object.assign(P('push button', 'switch', C(14) + C(27), [[1, N, 'a'], [1, S, 'b'], [0, W, 'control']], 1), { button: 'closed' }),
    Object.assign(P('push button', 'switch', C(19) + C(27), [[1, N, 'a'], [1, S, 'b']], 1), { button: 'closed' }),
    P('NPN transistor', 'npn', C(28) + C(30), [[1, N, 'collector'], [0, W, 'base'], [1, S, 'emitter']], 1),
    P('PNP transistor', 'pnp', C(28) + C(31), [[1, S, 'collector'], [0, W, 'base'], [1, N, 'emitter']], 1),
    P('phototransistor', 'photo', C(29) + C(30), [[1, N, 'collector'], [1, S, 'emitter']], 1),
    // (v258-pre1; Chip, 20 Dec 2026, of mock-ups: "That will be fine." - "That all looks good.") THE UPRIGHT DIODE AND LED, anode on
    // top: three characters side by side as the upright capacitor, the wire through the middle one (156 157 158; the LED 156 157 159).
    P('diode', 'd', C(156) + C(157) + C(158), [[1, N, 'anode'], [1, S, 'cathode']], 1),
    P('LED', 'led', C(156) + C(157) + C(159), [[1, N, 'anode'], [1, S, 'cathode']], 1),
    // THE LDR: the upright resistor with the light falling in from its left (164 188)
    P('LDR', 'ldr', C(164) + C(188), [[1, N, 'a'], [1, S, 'b']], 1),
    // THE TOGGLE SWITCH: a wire, then 2 (its arm up) or 3 (down), then 27 - the common from the left (the wire into the hinge), the
    // upper throw from above into 27, the lower from below. One throw left open: a switch of one throw (SPST).
    Object.assign(P('toggle switch', 'switch', C(2) + C(27), [[0, W, 'common'], [1, N, 'up'], [1, S, 'down']], 1), { toggle: 'up' }),
    Object.assign(P('toggle switch', 'switch', C(3) + C(27), [[0, W, 'common'], [1, N, 'up'], [1, S, 'down']], 1), { toggle: 'down' }),
    // (v257-pre14) A POTENTIOMETER, of characters the Parallax font has: the upright resistor with an output arrow pointing into
    // its side - 188 186 (the wiper's wire leaves to the right) or 187 188 (to the left). a is its upper end, b its lower, w the
    // wiper; its position is counted from b to a, so "up" is towards the top. (The sideways one - 189 190 with a tall arrow under
    // or over it - is found after the cells are known: POT_H below.)
    P('potentiometer', 'pot', C(188) + C(186), [[0, N, 'a'], [1, E, 'w'], [0, S, 'b']], 1),
    P('potentiometer', 'pot', C(187) + C(188), [[1, N, 'a'], [0, W, 'w'], [1, S, 'b']], 1),
  ].sort((a, b) => b.chars.length - a.chars.length);
  // THE ENDS OF A WIRE: the side its wire is on, what it is, where its name is looked for (the side away from the wire)
  const ENDS = {};
  for (const [n, side, what] of [[24, N, 'ground'], [23, S, 'supply'], [169, E, 'input'], [170, W, 'input'], [186, E, 'output'], [187, W, 'output'],
    [175, E, 'stop'], [180, W, 'stop'], [160, S, 'arrow'], [162, N, 'arrow']]) ENDS[C(n)] = { side, what };
  const POT_H = P('potentiometer', 'pot', C(189) + C(190), [[1, E, 'a'], [0, W, 'b']]);      // (its right end is a: a turn up moves the wiper to the right)
  // (v257-pre14) A BOX NAMED FOR A KIND OF PART THE BREADBOARD HAS IS THAT PART (the block's own words for the kinds: src/p2sim.js
  // BB_KIND - schematic-checks holds the two alike), its pins by the kind's own names, written inside the walls.
  const KINDS = { r: 'r', res: 'r', resistor: 'r', c: 'c', cap: 'c', capacitor: 'c', pot: 'pot', potentiometer: 'pot', trimpot: 'pot',
    led: 'led', d: 'd', diode: 'd', button: 'button', btn: 'button', pushbutton: 'button', switch: 'switch', sw: 'switch', toggle: 'switch',
    ldr: 'ldr', photocell: 'ldr', photoresistor: 'ldr', gen: 'gen', generator: 'gen', siggen: 'gen', asw: 'asw', aswitch: 'asw', analogswitch: 'asw', tgate: 'asw', photo: 'photo', phototransistor: 'photo',
    opamp: 'opamp', comp: 'comp', comparator: 'comp', vreg: 'vreg', regulator: 'vreg', ldo: 'vreg',      // (v258-pre2: the op-amp, the comparators, the regulator)
    l: 'l', ind: 'l', inductor: 'l', coil: 'l', choke: 'l', npn: 'npn', '2n3904': 'npn', q2n3904: 'npn', pnp: 'pnp', '2n3906': 'pnp', q2n3906: 'pnp', nmos: 'nmos', nfet: 'nmos', nch: 'nmos', pmos: 'pmos', pfet: 'pmos', pch: 'pmos' };
  const TWO = [['a', '1', '+'], ['b', '2', '-']], BJT = [['c', 'collector'], ['b', 'base'], ['e', 'emitter']], FET = [['d', 'drain'], ['g', 'gate'], ['s', 'source']], AK = [['a', 'anode', '+'], ['k', 'c', 'cathode', '-']];
  // each kind's pins in the order its line gives them, each with the words a box may use for it (any case); loose: the two ends
  // of a part that is the same both ways round need no names; gnd: a source's other end is ground when the box has no pin for it
  const KIND_PINS = { r: TWO, c: TWO, l: TWO, ldr: TWO, button: TWO, switch: TWO, led: AK, d: AK, npn: BJT, pnp: BJT, nmos: FET, pmos: FET,
    pot: [['a', 'top', 'cw'], ['w', 'wiper'], ['b', 'bottom', 'ccw']], asw: [['a'], ['b'], ['ctl', 'control', 'c', 'en']], gen: [['a', 'out', '+', 'sig'], ['b', 'gnd', '-', 'ref']], photo: [['c', 'collector'], ['e', 'emitter']],
    opamp: [['in+', '+in', 'inp', 'non', '+'], ['in-', '-in', 'inn', 'inv', '-'], ['out', 'o', 'output'], ['vcc', 'v+', 'vdd'], ['vee', 'v-', 'vss']],
    comp: [['in+', '+in', 'inp', 'non', '+'], ['in-', '-in', 'inn', 'inv', '-'], ['out', 'o', 'output'], ['vcc', 'v+', 'vdd'], ['vee', 'v-', 'vss']],
    vreg: [['in', 'vin', 'input'], ['out', 'vout', 'output'], ['gnd', 'com', 'adj', '0v']] };
  // (v258-pre2) a pin a box need not have: what it is then - a generator's other end is ground, an op-amp's or a comparator's supplies are
  // 3.3 V and ground (agreed 05:36: "not drawn, they are 3.3 V and ground"), a regulator's ground is ground
  const KIND_DEF = { gen: { b: 'GND' }, opamp: { vcc: '3V3', vee: 'GND' }, comp: { vcc: '3V3', vee: 'GND' }, vreg: { gnd: 'GND' } };
  const KIND_LOOSE = new Set(['r', 'c', 'l', 'ldr', 'button', 'switch']);
  const KIND_PREFIX = { r: 'R', c: 'C', l: 'L', pot: 'POT', led: 'LED', d: 'D', button: 'BTN', switch: 'SW', ldr: 'LDR', gen: 'GEN', asw: 'ASW', npn: 'Q', pnp: 'Q', nmos: 'Q', pmos: 'Q', photo: 'Q', opamp: 'U', comp: 'U', vreg: 'U' };
  const PIECE = new Set(); for (const p of PARTS) for (const ch of p.chars) if (!WIRE[ch]) PIECE.add(ch);
  // the thick box's pieces (v256-pre7): 18 and 19 are also the push buttons' first characters (a part is looked for first)
  const THICK = { tl: C(4), tr: C(5), bl: C(6), br: C(7), t: C(16), b: C(17), l: C(18), r: C(19) }, THICKS = new Set(Object.values(THICK));
  const isWave = ch => { const k = ch.charCodeAt(0) - 0xF000; return k >= 128 && k <= 143; };
  const PREFIX = { pot: 'POT', r: 'R', c: 'C', l: 'L', d: 'D', led: 'LED', nmos: 'Q', pmos: 'Q', npn: 'Q', pnp: 'Q', switch: 'SW', xtal: 'X', photo: 'Q', ldr: 'LDR' };
  // a word is this kind of part's designator when it begins so (R1, RLOAD, Rsense; LED2 or D2 for an LED)
  const DES = { pot: /^((POT|VR|RV|TRIM)[A-Za-z_]*\d*|R[A-Za-z_]*\d*)$/i, r: /^R[A-Za-z_]*\d*$/, c: /^C[A-Za-z_]*\d*$/, l: /^L[A-Za-z_]*\d*$/, d: /^(D|ZD|CR)[A-Za-z_]*\d*$/i, led: /^(LED|D)[A-Za-z_]*\d*$/i,
    nmos: /^(Q|M|T|TR|FET)\d+$/i, pmos: /^(Q|M|T|TR|FET)\d+$/i, npn: /^(Q|T|TR)\d+$/i, pnp: /^(Q|T|TR)\d+$/i, photo: /^(Q|T|TR|PT)\d+$/i,
    switch: /^(SW|S|BTN|PB|KEY)\d+$/i, xtal: /^(X|Y|XTAL)[A-Za-z_]*\d*$/i, ldr: /^(LDR|PC|CDS)[A-Za-z_]*\d*$/i };
  const COLOURS = ['red', 'orange', 'yellow', 'green', 'blue', 'white', 'ir'];
  const SI = { p: 1e-12, n: 1e-9, u: 1e-6, 'µ': 1e-6, 'μ': 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, G: 1e9, R: 1, r: 1 };
  // a value as it is written beside a part: 10k, 4k7, 220Ω, 3.3Ω, 100nF, 1µF, 470µH, 22pF - [the number, its unit letter or '']
  const valueOf = t => {
    let m = /^(\d+)([pnuµμmkKMGRr])(\d+)\s*(Ω|ohms?|F|H)?$/.exec(t);
    if (m) return [+(m[1] + '.' + m[3]) * SI[m[2]], (m[4] || '').replace(/^ohms?$/, 'Ω'), m[2]];
    m = /^(\d+\.?\d*|\.\d+)\s*([pnuµμmkKMG]?)(Ω|ohms?|R|F|H)?$/.exec(t);
    return m ? [+m[1] * (m[2] ? SI[m[2]] : 1), (m[3] || '').replace(/^ohms?$|^R$/, 'Ω'), m[2] || ''] : null;
  };
  const SMALL = 'pnuµμ';
  // ... written as the breadboard's lines write a value (ASCII: 470u, 3.3, 1k5, 22p)
  const bbValue = t => t.replace(/[µμ]/g, 'u').replace(/\s*(Ω|ohms?|F|H)$/, '').replace(/^(\d+)R$/, '$1');
  // a word at a wire's end as a node: [the breadboard's name for it, a supply's volts or null]
  const nodeOf = t => {
    const s = String(t).replace(/[:,;]+$/, ''), u = s.toUpperCase();
    if (/^P\d\d?$/.test(u) && +u.slice(1) < 64) return ['P' + (+u.slice(1)), null];
    if (u === 'GND' || u === 'VSS' || u === '0V') return ['GND', null];
    if (/^\+?(3V3|VIO|VDD|VCC|3\.3V)$/.test(u)) return ['3V3', null];
    const a = /^([+-]?)(\d+\.?\d*)\s*V(?:DC)?$/.exec(u), b = /^([+-]?)(\d+)V(\d+)$/.exec(u), v = a ? +(a[1] + a[2]) : b ? +(b[1] + b[2] + '.' + b[3]) : NaN;      // 12V, +5V, 3.3V, 1V8
    if (Number.isFinite(v)) return v === 0 ? ['GND', null] : Math.abs(v - 3.3) < 1e-9 ? ['3V3', null] : [(v < 0 ? 'VNEG' : 'V') + String(Math.abs(v)).replace('.', '_'), v];
    return /^[A-Za-z_][\w.]*$/.test(s) ? [s, null] : null;
  };

  // which cells are comment (as src/diagram.js commentMap): a line's { ... } depth at its start, where a ' comment begins
  function commentMap(lines) {
    const tick = new Int32Array(lines.length).fill(-1), spans = [], depth0 = new Int32Array(lines.length + 1);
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
    const fn = (r, c) => (tick[r] >= 0 && c > tick[r] && !(c === tick[r] + 1 && lines[r][c] === "'")) || spans[r].some(s => c >= s[0] && c < s[1]);
    // the last line of the comment that line r is in: a { } comment's closing line, or the last of a run of ' lines
    fn.end = r => { while (r + 1 < lines.length && (depth0[r + 1] > 0 || (tick[r] >= 0 && !lines[r].slice(0, tick[r]).trim() && tick[r + 1] >= 0 && !lines[r + 1].slice(0, tick[r + 1]).trim()))) r++; return r; };
    return fn;
  }

  // READ. text: a source file (its comments are looked at) - or, with opts.plain, a drawing alone (every cell counts).
  // opts.from / opts.to: only these lines (from 1). Returns { drawings, parts, boxes, nets, problems, lines }.
  function read(text, opts) {
    opts = opts || {};
    const lines = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n').map(l => l.indexOf('\t') < 0 ? l : l.replace(/\t/g, (m, o) => ' '.repeat(8 - o % 8)));
    const H = lines.length, inC = opts.plain ? () => true : commentMap(lines), lo = (opts.from || 1) - 1, hi = (opts.to || H) - 1;
    const ch = (r, c) => r >= lo && r <= hi && r >= 0 && r < H && c >= 0 && c < lines[r].length && inC(r, c) ? lines[r][c] : ' ';
    const key = (r, c) => r * 4096 + c, problems = [], seenP = new Set();
    const problem = (r, c, msg) => { const k = r + ',' + c + msg; if (seenP.has(k)) return; seenP.add(k); problems.push({ line: r + 1, col: c + 1, msg }); };
    // ── what each cell is ──
    const cell = new Map();            // key -> { t: 'part', p, i } | { t: 'end', e } | { t: 'wire', m, dot } | { t: 'wall', b } | { t: 'skip' }
    const parts = [], ends = [];
    for (let r = Math.max(0, lo); r <= Math.min(H - 1, hi); r++) {
      const L = lines[r].length;
      for (let c = 0; c < L; c++) {
        const x = ch(r, c); if (x === ' ' || cell.has(key(r, c))) continue;
        if (isWave(x)) { cell.set(key(r, c), { t: 'skip', wave: 1 }); continue; }
        let hit = null; for (const q of PARTS) { let ok = true; for (let i = 0; i < q.chars.length && ok; i++) ok = ch(r, c + i) === q.chars[i]; if (ok) { hit = q; break; } }
        if (hit) { const p = { def: hit, kind: hit.kind, r, c0: c, c1: c + hit.chars.length - 1, pins: hit.pins.map(q => ({ name: q.pin, side: q.side, r, c: c + q.i, node: -1, net: null })) };
          for (let i = 0; i < hit.chars.length; i++) cell.set(key(r, c + i), { t: 'part', p, i }); parts.push(p); c += hit.chars.length - 1; continue; }
        if (ENDS[x]) { const e = { def: ENDS[x], r, c, node: -1 }; ends.push(e); cell.set(key(r, c), { t: 'end', e }); continue; }
        if (THICKS.has(x)) { cell.set(key(r, c), { t: 'thick', x }); continue; }
        if (PIECE.has(x)) { cell.set(key(r, c), { t: 'skip', stray: 1 }); continue; }
        if (WIRE[x]) cell.set(key(r, c), { t: 'wire', m: WIRE[x][0], dot: WIRE[x][1] });
      }
    }
    // (v257-pre14) a sideways resistor with a tall arrow under it (160) or over it (162) is a potentiometer: the arrow is its wiper
    for (const p of parts) { if (p.kind !== 'r' || p.def.upright) continue;
      for (const [dr, code, side] of [[1, 160, S], [-1, 162, N]]) for (let c = p.c0; c <= p.c1 && p.kind === 'r'; c++) {
        const v = cell.get(key(p.r + dr, c)); if (!v || v.t !== 'end' || lines[p.r + dr][c] !== C(code)) continue;
        ends.splice(ends.indexOf(v.e), 1); p.def = POT_H; p.kind = 'pot'; p.wiper = [p.r + dr, c];
        p.pins = [{ name: 'a', side: E, r: p.r, c: p.c1, node: -1, net: null }, { name: 'w', side, r: p.r + dr, c, node: -1, net: null }, { name: 'b', side: W, r: p.r, c: p.c0, node: -1, net: null }];
        cell.set(key(p.r + dr, c), { t: 'part', p, i: 2 }); } }
    // a waveform's float line is the sideways wire: a run of it beside a waveform piece is the waveform's
    for (const [k, v] of [...cell]) if (v.wave) for (const d of [-1, 1]) { let r = k >> 12, c = (k & 4095) + d, w; while ((w = cell.get(key(r, c))) && w.t === 'wire' && w.m === 10) { cell.set(key(r, c), { t: 'skip' }); c += d; } }
    // ── the words (labels): runs of other characters, with where they are ──
    const words = [];                  // { r, c0, c1, text, used }
    for (let r = Math.max(0, lo); r <= Math.min(H - 1, hi); r++) {
      let c = 0; const L = lines[r].length;
      while (c < L) { const x = ch(r, c); if (x === ' ' || x === '{' || x === '}' || cell.has(key(r, c))) { c++; continue; }
        let e = c; while (e + 1 < L) { const y = ch(r, e + 1); if (y === ' ' || y === '{' || y === '}' || cell.has(key(r, e + 1))) break; e++; }
        words.push({ r, c0: c, c1: e, text: lines[r].slice(c, e + 1), used: null }); c = e + 1; }
    }
    const leftWord = (r, c) => words.find(w => w.r === r && !w.used && (w.c1 === c - 1 || w.c1 === c - 2));
    const rightWord = (r, c) => words.find(w => w.r === r && !w.used && (w.c0 === c + 1 || w.c0 === c + 2));
    const overWord = (r, c) => words.find(w => w.r === r - 1 && !w.used && c >= w.c0 - 1 && c <= w.c1 + 1);
    const underWord = (r, c) => words.find(w => w.r === r + 1 && !w.used && c >= w.c0 - 1 && c <= w.c1 + 1);
    const wordAway = (r, c, side) => side === W ? leftWord(r, c) : side === E ? rightWord(r, c) : side === N ? overWord(r, c) : underWord(r, c);
    // ── boxes: a rectangle of wire characters with a name in it (a table - lines inside - is not one) ──
    const boxes = [], wireAt = (r, c) => { const v = cell.get(key(r, c)); return v && v.t === 'wire' ? v : null; };
    for (let r0 = Math.max(0, lo); r0 <= Math.min(H - 1, hi); r0++) for (let c0 = 0; c0 < lines[r0].length; c0++) {
      const tl = wireAt(r0, c0); if (!tl || tl.m !== 6 || tl.dot) continue;
      let c1 = c0 + 1, w; while ((w = wireAt(r0, c1)) && (w.m & 10) === 10) c1++;
      if (!(w = wireAt(r0, c1)) || w.m !== 12 || c1 - c0 < 2) continue;
      let r1 = r0 + 1; while ((w = wireAt(r1, c0)) && (w.m & 5) === 5 && (w = wireAt(r1, c1)) && (w.m & 5) === 5) r1++;
      if (r1 - r0 < 2 || !(w = wireAt(r1, c0)) || w.m !== 3 || !(w = wireAt(r1, c1)) || w.m !== 9) continue;
      let ok = true; for (let c = c0 + 1; c < c1 && ok; c++) ok = !!(w = wireAt(r1, c)) && (w.m & 10) === 10;
      if (!ok) continue;
      let ink = 0, text = 0; for (let r = r0 + 1; r < r1; r++) for (let c = c0 + 1; c < c1; c++) { if (cell.has(key(r, c))) ink++; else if (/[A-Za-z0-9]/.test(ch(r, c))) text++; }
      if (ink) { for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (wireAt(r, c)) cell.set(key(r, c), { t: 'skip' }); continue; }      // a table, or a frame round a drawing: lines, not wires
      if (!text) continue;                                         // a loop of wire
      const b = { r0, c0, r1, c1, pins: [], name: '', id: null, words: words.filter(q => q.r > r0 && q.r < r1 && q.c0 > c0 && q.c1 < c1) };
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (r === r0 || r === r1 || c === c0 || c === c1) {
        const corner = (r === r0 || r === r1) && (c === c0 || c === c1), out = corner ? 0 : c === c0 ? W : c === c1 ? E : r === r0 ? N : S;
        cell.set(key(r, c), { t: 'wall', b, out, tee: !corner && !!(wireAt(r, c).m & out) }); }
      for (const q of b.words) q.used = 'box';
      boxes.push(b);
    }
    // (v256-pre7) THE THICK BOX: corners 4 5 6 7, the top's bars 16, the bottom's 17, the left wall 18, the right wall 19. Read
    // as the box of wire characters is: a name in it, each wire that comes to a wall a pin (a wall has no tee: the wire's
    // end against it is the pin). Thick pieces that make no box are drawing, not circuit.
    const thk = (r, c, x) => { const v = cell.get(key(r, c)); return !!v && v.t === 'thick' && v.x === x; };
    for (let r0 = Math.max(0, lo); r0 <= Math.min(H - 1, hi); r0++) for (let c0 = 0; c0 < lines[r0].length; c0++) {
      if (!thk(r0, c0, THICK.tl)) continue;
      let c1 = c0 + 1; while (thk(r0, c1, THICK.t)) c1++;
      if (!thk(r0, c1, THICK.tr) || c1 - c0 < 2) continue;
      let r1 = r0 + 1; while (thk(r1, c0, THICK.l) && thk(r1, c1, THICK.r)) r1++;
      if (r1 - r0 < 2 || !thk(r1, c0, THICK.bl) || !thk(r1, c1, THICK.br)) continue;
      let ok = true; for (let c = c0 + 1; c < c1 && ok; c++) ok = thk(r1, c, THICK.b);
      if (!ok) continue;
      let ink = 0, text = 0; for (let r = r0 + 1; r < r1; r++) for (let c = c0 + 1; c < c1; c++) { if (cell.has(key(r, c))) ink++; else if (/[A-Za-z0-9]/.test(ch(r, c))) text++; }
      if (ink || !text) continue;                                  // a frame round a drawing, or an empty one: not a part
      const b = { r0, c0, r1, c1, thick: true, pins: [], name: '', id: null, words: words.filter(q => q.r > r0 && q.r < r1 && q.c0 > c0 && q.c1 < c1) };
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (r === r0 || r === r1 || c === c0 || c === c1) {
        const corner = (r === r0 || r === r1) && (c === c0 || c === c1), out = corner ? 0 : c === c0 ? W : c === c1 ? E : r === r0 ? N : S;
        cell.set(key(r, c), { t: 'wall', b, out, tee: false }); }
      for (const q of b.words) q.used = 'box';
      boxes.push(b);
    }
    for (const [k, v] of cell) if (v.t === 'thick') cell.set(k, { t: 'skip' });
    // ── the nodes: every wire cell, part pin, end and box pin is one, and those that touch are made one ──
    const up = []; const mk = () => { up.push(up.length); return up.length - 1; };
    const find = a => { while (up[a] !== a) { up[a] = up[up[a]]; a = up[a]; } return a; };
    const join = (a, b) => { a = find(a); b = find(b); if (a !== b) up[Math.max(a, b)] = Math.min(a, b); };
    const wn = new Map();              // a wire cell's node(s): a plain crossing has two (across, and up and down)
    const wireNode = (r, c, side) => { const v = cell.get(key(r, c)), two = v.m === 15 && !v.dot, k = key(r, c) * 2 + (two && (side & 5) ? 1 : 0); if (!wn.has(k)) wn.set(k, mk()); return wn.get(k); };
    for (const p of parts) for (const q of p.pins) q.node = mk();
    for (const e of ends) e.node = mk();
    const pinAt = (v, r, c, side) => v.p.pins.find(q => q.r === r && q.c === c && q.side === side);
    // what is on the other side of (r, c)'s `side`, if it reaches back: its node (-1: nothing there; -2: something that does not take a wire there)
    const across = (r, c, side, mine, who) => {
      const [dr, dc] = STEP[side], rr = r + dr, cc = c + dc, v = cell.get(key(rr, cc)), back = OPP[side];
      if (!v) return -1;
      if (v.t === 'wire') return v.m & back ? wireNode(rr, cc, back) : -2;
      if (v.t === 'part') { const q = pinAt(v, rr, cc, back); return q ? q.node : -2; }
      if (v.t === 'end') return v.e.def.side === back ? v.e.node : -2;
      if (v.t === 'wall') { if (v.out !== back) return -2; let q = v.b.pins.find(x => x.r === rr && x.c === cc); if (!q) { q = { r: rr, c: cc, side: back, node: mk(), name: null, net: null }; v.b.pins.push(q); } return q.node; }
      return v.stray ? -2 : -1;
    };
    const free = [];                   // the free ends of wires: { r, c, side, node }
    for (const [k, v] of cell) if (v.t === 'wire') { const r = k >> 12, c = k & 4095;
      for (const s of SIDES) if (v.m & s) { const me = wireNode(r, c, s), o = across(r, c, s);
        if (o >= 0) join(me, o); else if (o === -1) free.push({ r, c, side: s, node: me });
        else { const [dr, dc] = STEP[s], n = cell.get(key(r + dr, c + dc));
          if (n && n.t === 'part') problem(r + dr, c + dc, `a wire comes to the ${SIDE_SAYS[OPP[s]]} side of a ${n.p.def.name}, where it takes no wire`);
          else if (n && n.t === 'end') problem(r + dr, c + dc, `a wire comes to the ${SIDE_SAYS[OPP[s]]} side of ${n.e.def.what === 'arrow' ? 'a tall arrow' : n.e.def.what === 'input' || n.e.def.what === 'output' ? 'an ' + n.e.def.what + ' end' : 'a ' + n.e.def.what + ' symbol'}, where it takes no wire`);
          else if (n && n.t === 'wire') problem(r, c, 'a wire ends against another without joining it (a dotted tee there joins them)'); } } }
    for (const p of parts) for (const q of p.pins) { const o = across(q.r, q.c, q.side); if (o >= 0) join(q.node, o); else q.open = true; }
    for (const e of ends) { const o = across(e.r, e.c, e.def.side); if (o >= 0) join(e.node, o); else e.open = true; }
    for (const [k, v] of cell) if (v.stray) problem(k >> 12, k & 4095, 'a piece of a part by itself (chart number ' + (lines[k >> 12].charCodeAt(k & 4095) - 0xF000) + '): a part is its recipe\'s characters, all of them, in order');
    for (const [k, v] of cell) if (v.t === 'wall' && v.tee && !v.b.pins.some(q => q.r === (k >> 12) && q.c === (k & 4095))) problem(k >> 12, k & 4095, 'a tee in a box\'s wall with no wire on it');
    // ── which stretches of lines are schematics: those with a part, a ground or a supply ──
    const rows = new Set(); for (const [k, v] of cell) if (v.t !== 'skip') rows.add(k >> 12);
    const sorted = [...rows].sort((a, b) => a - b), drawings = [];
    for (const r of sorted) { const d = drawings[drawings.length - 1]; if (d && r - d.to <= 3) d.to = r; else drawings.push({ from: r, to: r, n: 0 }); }
    const dOf = r => drawings.find(d => r >= d.from && r <= d.to);
    for (const p of parts) dOf(p.r).n++;
    for (const e of ends) if (e.def.what === 'ground' || e.def.what === 'supply') dOf(e.r).n++;
    // (v257-pre9) opts.named: the lines are a schematic BY NAME ({ schematic NAME): whatever is drawn in them is read - a drawing of
    // sub-circuit boxes and wires alone has no part, ground or supply (a buffer made of two inverter boxes)
    if (opts.named) for (const d of drawings) d.n++;
    const live = r => { const d = dOf(r); return !!d && d.n > 0; };
    const P2 = parts.filter(p => live(p.r)), B2 = boxes.filter(b => live(b.r0));
    // what a word can be to a part, by the part's kind: its designator ('des'), its value ('value'), a part number ('number')
    const known = opts.known || (() => null);      // a part's name -> its kind ('d', 'npn', 'pnp', 'nmos', 'pmos'), for part numbers
    const semi = { d: 'd', nmos: 'nmos', pmos: 'pmos', npn: 'npn', pnp: 'pnp' }, OWN = { r: 1, c: 1, l: 1, led: 1, ldr: 1 };
    // (v257-pre14) opts.params: the names of the values of the sub-circuit this drawing is the inside of (sub NAME a b r=10k from
    // DRAWING): a resistor, capacitor, inductor or pot labelled with one - r - has the value each use gives it
    const params = new Set((opts.params || []).map(x => String(x).toLowerCase()));
    const subNames = new Set((opts.subs || []).map(x => String(x.name || x).toLowerCase()));
    const role = (w, p) => {
      const t = w.text, k = p.kind, v = valueOf(t);
      if (params.has(t.toLowerCase()) && (k === 'r' || k === 'c' || k === 'l' || k === 'pot')) return 'value';
      // (v258-pre1) A MODEL'S NAME BESIDE ANY PART, as in SPICE: a part line of the block's own (part ELKO100 c 100u ...) - looked up first
      if (OWN[k] && known(t) === k) return 'value';
      // (v258-pre1) a phototransistor: the LED whose light it takes (Q1 LED1), or a level of light (40%); an LDR's light the same
      if (k === 'photo' && /^(LED|D)[A-Za-z_]*\d+$/i.test(t)) return 'value';
      if ((k === 'photo' || k === 'ldr') && /^\d+(\.\d+)?%$/.test(t)) return 'pos';
      if (k === 'pot' && /^\d+(\.\d+)?%$/.test(t)) return 'pos';
      if (k === 'pot' && v && (v[1] === 'Ω' || (v[1] === '' && !(v[2] && SMALL.includes(v[2]))))) return 'value';
      if (k === 'r' && v && (v[1] === 'Ω' || (v[1] === '' && !(v[2] && SMALL.includes(v[2]))))) return 'value';
      if (k === 'c' && v && (v[1] === 'F' || (v[1] === '' && v[2] && (SMALL + 'm').includes(v[2])))) return 'value';
      if (k === 'l' && v && (v[1] === 'H' || (v[1] === '' && v[2] && (SMALL + 'm').includes(v[2])))) return 'value';
      if (k === 'led' && COLOURS.includes(t.toLowerCase())) return 'value';
      if (k === 'd' && /^(schottky|1n4148|1n4001|1n5817)$/i.test(t)) return 'value';
      if (semi[k] && known(t) === semi[k]) return 'value';
      if (DES[k] && DES[k].test(t) && !v) return 'des';
      if ((semi[k] || k === 'led') && /^(?=.*\d)(?=.*[A-Za-z])[A-Za-z0-9-]{4,}$/.test(t) && !valueOf(t)) return 'number';      // looks like a part number (BSS123, 1N5819)
      return null;
    };
    // is this word placed as a label of this part is: within 3 cells; above / below a sideways part (2 lines), beside an upright one or a transistor (its line, or the one above / below)
    const fits = (w, p) => { const dy = Math.abs(w.r - p.r), dx = Math.max(0, w.c0 - p.c1 - 1, p.c0 - w.c1 - 1); return dy > (p.def.upright ? 1 : 2) || dx > 3 || (dy === 0 && !p.def.upright) ? -1 : dx + 2.5 * dy; };
    // ── the nodes' names ──
    const labels = [];                 // { node, name, volts, line, col, text, guess }: a name on a node
    const label = (node, o) => { labels.push(Object.assign({ node, root0: find(node) }, o)); };
    const noName = new Set();          // nodes whose word is no name a node can have (said once, there)
    const named = (node, w) => { if (!w) return false; const nm = nodeOf(w.text);
      if (!nm) { if (live(w.r) && !/^[-–.,;:()]+$/.test(w.text) && !valueOf(w.text)) { noName.add(node); problem(w.r, w.c0, `"${w.text}" at a wire's end is not a name a node can have: a pin (P0..P63), GND, 3V3, a voltage (12V) or a word that begins with a letter`); } return false; }
      w.used = 'node'; label(node, { name: nm[0], volts: nm[1], line: w.r + 1, col: w.c0 + 1, text: w.text }); return true; };
    for (const e of ends) { if (!live(e.r)) continue;
      if (e.def.what === 'ground') { label(e.node, { name: 'GND', volts: null, line: e.r + 1, col: e.c + 1, text: 'the ground symbol' }); if (e.open) problem(e.r, e.c, 'a ground symbol with no wire into it'); continue; }
      if (e.def.what === 'supply') { if (!named(e.node, overWord(e.r, e.c))) label(e.node, { name: '3V3', volts: null, line: e.r + 1, col: e.c + 1, text: 'a supply symbol with no voltage over it', guess: true }); if (e.open) problem(e.r, e.c, 'a supply symbol with no wire out of it'); continue; }
      if (e.def.what === 'stop') continue;
      named(e.node, wordAway(e.r, e.c, OPP[e.def.side])); }
    // (a wire's BARE end does not take a word that stands where a part's own label does - its value, or a designator
    // that ends in a number: a wire that stops short beside "10k" has not been named 10k. A word such as RESET is a name.)
    for (const f of free) if (live(f.r)) { const w = wordAway(f.r, f.c, f.side); if (w && !P2.some(p => { const ro = fits(w, p) >= 0 && role(w, p); return ro && (ro !== 'des' || /\d$/.test(w.text)); })) named(f.node, w); }
    // A NAME IS A CONNECTION: every node that carries the same name is one node, wherever it is drawn
    const first = new Map(), spots = new Map();
    for (const l of labels) { if (!spots.has(l.name)) spots.set(l.name, new Set()); spots.get(l.name).add(l.root0); }
    for (const l of labels) { if (first.has(l.name)) join(l.node, first.get(l.name)); else first.set(l.name, l.node); }
    const info = new Map(); for (const l of labels) { const k = find(l.node); if (!info.has(k)) info.set(k, { names: [] }); info.get(k).names.push(l); }
    // ── the boxes' names and their pins' ──
    for (const b of B2) {
      // (v257-pre14) THE BOX'S NAME IS NOT A PIN'S: the word that is a sub-circuit's name (opts.subs, the block's) or a kind of part
      // (gen, ldr, pot ... or a part the breadboard knows by name; a one-letter kind - r, c, l, d - only when it is all the box
      // says but for values), or the only word in the box, is what the box is, wherever it stands - a box three lines tall with a wire into
      // its top has its name on the line a pin's name would be on. A WORD WITH = IN IT (r=4k7) is a value the box gives what
      // it is: a use of a sub-circuit its own r. A word such as GEN1 beside a kind's name is the part's designator.
      const kindOf = t => KINDS[String(t).toLowerCase()] || known(t) || null, isId = w => /^(U|IC|A|X|M)\d+$/i.test(w.text);
      const plain = b.words.filter(w => !/=/.test(w.text)), plainWords = plain.filter(w => !isId(w));
      const subW = plain.find(w => subNames.has(w.text.toLowerCase())) || null;
      const kw = subW ? null : plain.find(w => kindOf(w.text) && (w.text.length > 1 || plainWords.filter(x => !valueOf(x.text)).length === 1)) || null;
      const nameW = subW || kw || (plainWords.length === 1 ? plainWords[0] : null);
      const mid = (b.c0 + b.c1) / 2, take = (w, q) => { if (w && !w.pin) { w.pin = true; q.name = w.text.replace(/[:,;]+$/, ''); } }, can = w => !w.pin && w !== nameW && !/=/.test(w.text);
      for (const q of b.pins) {
        if (q.side === W || q.side === E) { const row = b.words.filter(w => w.r === q.r && can(w));
          const w = q.side === W ? row.find(w => w.c0 - b.c0 <= 3 && (w.c0 + w.c1) / 2 < mid - 0.5) : row.reverse().find(w => b.c1 - w.c1 <= 3 && (w.c0 + w.c1) / 2 > mid + 0.5); take(w, q); }
        else take(b.words.find(w => w.r === (q.side === N ? b.r0 + 1 : b.r1 - 1) && can(w) && q.c >= w.c0 - 1 && q.c <= w.c1 + 1), q); }
      const all = b.words.filter(w => !w.pin).sort((x, y) => x.r - y.r || x.c0 - y.c0), rest = all.filter(w => !/^[A-Za-z_]\w*=\S+$/.test(w.text));
      b.vals = all.filter(w => !rest.includes(w)).map(w => w.text);
      let id = rest.find(w => isId(w) && w !== nameW); if (!id && kw) id = rest.find(w => w !== kw && /^[A-Za-z_]+\d+$/.test(w.text) && !valueOf(w.text) && !known(w.text));      // (v258-pre2: a part number - LM7805 - is not a designator)
      b.id = id ? id.text : null; const nm = rest.filter(w => w !== id); b.name = nameW ? nameW.text : nm.length ? nm[0].text : id ? id.text : ''; b.says = all.map(w => w.text).join(' ');
      b.kind = kw ? kindOf(kw.text) : null; b.model = kw && !KINDS[kw.text.toLowerCase()] ? kw.text : null; b.extra = kw ? rest.filter(w => w !== id && w !== kw).map(w => w.text) : [];
      let k = 0; for (const q of b.pins.sort((x, y) => x.r - y.r || x.c - y.c)) if (!q.name) q.auto = 'pin' + (++k);
    }
    // ── each part's labels: the nearest word that can be its designator, the nearest that can be its value ──
    const pairs = [];
    for (const p of P2) for (const w of words) { if (w.used) continue; const c = fits(w, p); if (c < 0) continue; const ro = role(w, p); if (!ro) continue;
      pairs.push({ p, w, ro, cost: c + (ro === 'number' ? 0.4 : 0) + (ro === 'des' && !/\d$/.test(w.text) ? 0.3 : 0) }); }
    pairs.sort((a, b) => a.cost - b.cost || a.w.r - b.w.r || a.w.c0 - b.w.c0);
    for (const q of pairs) { if (q.w.used) continue; const slot = q.ro === 'des' ? 'ref' : q.ro === 'pos' ? 'pos' : 'value'; if (q.p[slot] !== undefined) continue; q.p[slot] = q.w.text; q.w.used = slot;
      if (slot === 'pos') q.p.posAt = [q.w.r, q.w.c0, q.w.c1];      // (v258: where the drawing writes it - live, the level now is shown there)
      if (slot === 'value') { q.p.valueAt = [q.w.r, q.w.c0, q.w.c1]; q.p.param = params.has(q.w.text.toLowerCase()) && !valueOf(q.w.text); } if (slot === 'value' && semi[q.p.kind]) q.p.known = known(q.w.text) === semi[q.p.kind] || (q.p.kind === 'd' && /^(schottky|1n4148|1n4001|1n5817)$/i.test(q.w.text));
      if (slot === 'value' && OWN[q.p.kind] && known(q.w.text) === q.p.kind) q.p.model = true; }
    // designators: the drawing's, or the kind's letter and the next number (said so: auto)
    const taken = new Set();
    for (const p of P2) if (p.ref) { let id = p.ref.replace(/\W/g, '_'); if (taken.has(id.toUpperCase())) { problem(p.r, p.c0, 'two parts are called ' + p.ref); let k = 2; while (taken.has((id + '_' + k).toUpperCase())) k++; id += '_' + k; } p.id = id; taken.add(id.toUpperCase()); }
    for (const b of B2) if (b.id) taken.add(b.id.toUpperCase());
    const fresh = pre => { let k = 1; while (taken.has((pre + k).toUpperCase())) k++; taken.add((pre + k).toUpperCase()); return pre + k; };
    for (const p of P2) if (!p.id) { p.id = fresh(p.def.button ? 'BTN' : PREFIX[p.kind] || 'U'); p.auto = true; }
    for (const b of B2) if (!b.id) { b.id = fresh((b.kind && KIND_PREFIX[b.kind]) || 'U'); b.auto = true; }
    // ── the nets: every node with a pin of a part or a box on it ──
    const nets = new Map();            // root -> { name, pins: [{ of, pin }], names }
    const netOf = n => { const k = find(n); if (!nets.has(k)) nets.set(k, { root: k, name: null, pins: [], names: (info.get(k) || { names: [] }).names, volts: null, r: 1e9, c: 1e9 }); return nets.get(k); };
    for (const p of P2) for (const q of p.pins) { if (p.kind === 'switch' && (q.name === 'control' || (p.def.toggle && q.name !== 'common')) && q.open) continue;      // (a switch worked by hand: nothing on its side; a toggle's throw left open: one throw)
      const n = netOf(q.node); n.pins.push({ of: p.id, pin: q.name, part: p }); q.net = n; if (q.r < n.r || (q.r === n.r && q.c < n.c)) { n.r = q.r; n.c = q.c; }
      if (q.open && !(p.kind === 'switch' && (q.name === 'control' || (p.def.toggle && q.name !== 'common')))) problem(q.r, q.c, `${p.id}'s ${q.name}${p.pins.filter(x => x.name !== 'control').length === 2 && /^[ab]$/.test(q.name) ? ' (its ' + SIDE_SAYS[q.side] + ' end)' : ''} joins nothing: a wire must reach it from ${q.side === N ? 'above' : q.side === S ? 'below' : q.side === W ? 'the left' : 'the right'}, in line`); }
    for (const b of B2) for (const q of b.pins) { const n = netOf(q.node); n.pins.push({ of: b.id, pin: q.name || q.auto, box: b }); q.net = n; if (q.r < n.r || (q.r === n.r && q.c < n.c)) { n.r = q.r; n.c = q.c; } }
    const RANK = nm => nm.name === 'GND' ? 0 : nm.name === '3V3' ? (nm.guess ? 3.5 : 1) : /^P\d+$/.test(nm.name) ? 2 : nm.volts != null ? 3 : 4;
    const list = [...nets.values()].sort((a, b) => a.r - b.r || a.c - b.c), wires = [];
    for (const n of list) {
      const nm = n.names.slice().sort((a, b) => RANK(a) - RANK(b)), uniq = [...new Set(nm.map(x => x.name))];
      if (!uniq.length) continue;
      n.name = uniq[0]; n.volts = nm[0].volts; n.guess = !!nm[0].guess;
      // a short: ground and a supply on one node, or two supplies (a supply symbol with nothing over it gives way to a written one)
      const sup = uniq.filter(x => nm.some(y => y.name === x && !y.guess && (x === '3V3' || y.volts != null))), gs = nm.some(y => y.guess);
      if ((uniq.includes('GND') && (sup.length || gs)) || sup.length > 1) problem(n.r, n.c, 'this node is ' + uniq.filter(x => x === 'GND' || sup.includes(x) || (x === '3V3' && gs)).join(' and ') + ' at once: a short');
      for (const x of uniq.slice(1)) { if (/^P\d+$/.test(x) && /^P\d+$/.test(n.name)) wires.push([n.name, x]); else if (x !== 'GND' && !sup.includes(x) && !(x === '3V3' && gs)) (n.also = n.also || []).push(x); }
    }
    const out = list;
    for (const n of out) if (n.name) n.places = Math.max(...[n.name].concat(n.also || []).map(x => (spots.get(x) || { size: 1 }).size));
    // a wire with names at both ends and no part on it joins those two (a jumper from pin to pin, a pin given a node's name)
    for (const [k, v] of info) if (!nets.has(k)) { const u = [...new Set(v.names.filter(x => live(x.line - 1)).map(x => x.name))]; for (const x of u.slice(1)) wires.push([u[0], x]); }
    // a wire that joins no part and has no name: said once, where it begins (a long line across only is taken for a rule under a heading)
    { const loose = new Map(); for (const [kk, id] of wn) { const root = find(id); if (nets.has(root) || info.has(root)) continue; const r = (kk >> 1) >> 12, c = (kk >> 1) & 4095; if (!live(r)) continue; const g = loose.get(root) || { r, c, n: 0, flat: true }; g.n++; if (cell.get(key(r, c)).m !== 10) g.flat = false; if (r < g.r || (r === g.r && c < g.c)) { g.r = r; g.c = c; } loose.set(root, g); }
      for (const g of loose.values()) if (!(g.flat && g.n > 8)) problem(g.r, g.c, 'a wire that joins no part and has no name'); }
    let k = 0; const usedNames = new Set(out.filter(n => n.name).map(n => n.name.toUpperCase()));
    for (const n of out) if (!n.name) { do k++; while (usedNames.has('N' + k)); n.name = 'n' + k; n.auto = true; }
    for (const n of out) if (n.pins.length === 1 && n.auto) { const q = n.pins[0]; if (!(q.part && ((q.part.kind === 'switch' && q.pin === 'control') || q.part.pins.find(x => x.name === q.pin).open))) if (![...noName].some(x => find(x) === n.root)) problem(n.r, n.c, `${q.of}'s ${q.pin} is on a wire that goes nowhere else and has no name`); }
    // a word beside a part that was not taken: said when it looks like a label that missed (a value of the wrong kind)
    for (const p of P2) { if (p.value === undefined && ['r', 'c', 'l', 'pot'].includes(p.kind)) problem(p.r, p.c0, `${p.id} (${p.def.name}) has no value beside it`);
      if (p.value !== undefined && semi[p.kind] && p.kind !== 'd' && !p.known) problem(p.r, p.c0, `${p.id}: ${p.value} is not a part the breadboard knows - it is taken as the ordinary ${p.def.name} (a part line in the { breadboard } block, from its data sheet, makes it known)`);
      if (p.value !== undefined && p.kind === 'd' && !p.known) problem(p.r, p.c0, `${p.id}: ${p.value} is not a diode the breadboard knows - it is taken as a 1N4148`); }
    // (v256-pre12, the live schematic) opts.cells: where each node is drawn - its wire cells and its ends, [line, column] from 0
    // (a plain crossing is two nodes' and is left out) - and each part's cells, so that a run can be shown ON the drawing
    if (opts.cells) { const byRoot = new Map(out.map(n => [find(n.root), n])), seen = new Map(); for (const n of out) n.cells = [];
      for (const [kk, id] of wn) { const k1 = kk >> 1; seen.set(k1, (seen.get(k1) || 0) + 1); }
      for (const [kk, id] of wn) { const k1 = kk >> 1, n = byRoot.get(find(id)); if (n && seen.get(k1) === 1) n.cells.push([k1 >> 12, k1 & 4095]); }
      for (const e of ends) { const n = byRoot.get(find(e.node)); if (n) n.cells.push([e.r, e.c]); } }
    return {
      lines: H,
      drawings: drawings.filter(d => d.n > 0).map(d => ({ from: d.from + 1, to: d.to + 1 })),
      parts: P2.map(p => ({ id: p.id, auto: !!p.auto, kind: p.kind, name: p.kind !== 'switch' || p.def.button || p.def.toggle ? p.def.name : !p.pins[2].open ? 'analog switch' : 'switch', button: p.def.button, toggle: p.def.toggle, row: p.r, c0: p.c0, c1: p.c1, upright: p.def.upright && !['switch', 'nmos', 'pmos', 'npn', 'pnp', 'photo'].includes(p.kind), line: p.r + 1, col: p.c0 + 1, value: p.value, known: p.known, model: p.model || undefined, param: p.param || undefined, valueAt: p.valueAt, pos: p.pos, posAt: p.posAt, wiper: p.wiper,
        pins: p.pins.map(q => ({ pin: q.name, node: q.net ? q.net.name : null, open: !!q.open, at: [q.r, q.c, q.side] })) })),
      boxes: B2.map(b => ({ id: b.id, auto: !!b.auto, name: b.name, says: b.says, words: b.words.map(w => ({ r: w.r, c0: w.c0, c1: w.c1, text: w.text })), vals: b.vals, kind: b.kind || undefined, model: b.model || undefined, extra: b.extra, line: b.r0 + 1, col: b.c0 + 1, row0: b.r0, row1: b.r1, c0: b.c0, c1: b.c1, pins: b.pins.map(q => ({ pin: q.name || q.auto, unnamed: !q.name, node: q.net.name, side: SIDE_SAYS[q.side], line: q.r + 1 })) })),
      nets: out.map(n => ({ name: n.name, auto: !!n.auto, volts: n.volts, guess: !!n.guess, also: n.also, places: n.places, cells: opts.cells ? n.cells : undefined, pins: n.pins.map(q => ({ of: q.of, pin: q.pin })) })),
      wires,
      problems: problems.filter(q => live(q.line - 1)).sort((a, b) => a.line - b.line || a.col - b.col),
    };
  }

  // ── the reading as breadboard lines ──
  // known: { subs: [{ name, nodes }] } - the sub-circuits the program's block has (a named box becomes a use of one).
  // Returns { lines: [the block's part lines], notes: [what was left out or assumed] }
  function toBreadboard(R, known) {
    const subs = (known && known.subs) || [], lines = [], notes = [], pad = (a, n) => a + ' '.repeat(Math.max(1, n - a.length));
    const row = (id, kind, rest, note) => lines.push('  ' + pad(id + ':', 7) + pad(kind, 7) + rest + (note ? "   ' " + note : ''));
    const off = (text, why) => { lines.push("  ' " + text + ' - ' + why); notes.push(text + ': ' + why); };
    for (const n of R.nets) if (n.volts != null) lines.push('  ' + pad('gen', 14) + `${n.name} GND dc ${n.volts} r=0.1` + `   ' the ${n.volts} V supply`);
    for (const n of R.nets) if (n.guess) notes.push('a supply symbol with no voltage written over it was taken as 3V3');
    for (const p of R.parts) {
      const N = p.pins.map(q => q.node), v = p.value === undefined ? null : p.param ? '$' + p.value : p.model ? p.value : bbValue(p.value), by = nm => p.pins.find(q => q.pin === nm).node;
      if (p.kind === 'pot') { if (v == null) off(`${p.id}: pot ${N.join(' ')} ?`, 'the potentiometer has no value in the drawing'); else row(p.id, 'pot', [by('a'), by('w'), by('b')].join(' ') + ' ' + v + (p.pos !== undefined ? ' ' + p.pos : '')); }
      else if (p.kind === 'r' || p.kind === 'c' || p.kind === 'l') { if (v == null) off(`${p.id}: ${p.kind} ${N.join(' ')} ?`, `the ${p.name} has no value in the drawing`); else row(p.id, p.kind, N.join(' ') + ' ' + v); }
      else if (p.kind === 'd') row(p.id, 'd', N.join(' ') + (p.value !== undefined && p.known ? ' ' + p.value.toLowerCase() : ''), p.value !== undefined && !p.known ? p.value + ': not a diode the breadboard knows (a 1N4148 is used)' : '');
      else if (p.kind === 'led') row(p.id, 'led', N.join(' ') + ' ' + (p.model ? p.value : p.value !== undefined && COLOURS.includes(p.value.toLowerCase()) ? p.value.toLowerCase() : 'red'), p.value !== undefined && !p.model && !COLOURS.includes(p.value.toLowerCase()) ? p.value : '');
      // (v258-pre1) the LDR: its model's name if it has one, its light (40%) where it starts; the phototransistor: the LED it takes its light from
      else if (p.kind === 'ldr') row(p.id, 'ldr', N.join(' ') + (p.model ? ' ' + p.value : '') + (p.pos !== undefined ? ' light=' + p.pos : ''), p.value !== undefined && !p.model ? p.value + ': no part line of that name (part ' + p.value + ' ldr dark=1M bright=1k)' : '');
      else if (p.kind === 'photo') row(p.id, 'photo', [by('collector'), by('emitter')].join(' ') + (p.value !== undefined ? ' led=' + p.value : '') + (p.pos !== undefined ? ' light=' + p.pos : ''), p.value === undefined ? 'no LED named beside it: its light is set with the mouse' : '');
      else if (p.kind === 'switch' && p.toggle) { const up = p.pins.find(q => q.pin === 'up'), dn = p.pins.find(q => q.pin === 'down'), c = by('common');
        if (up.open && dn.open) off(`${p.id}: toggle switch ${c}`, 'neither of its throws joins anything');
        else if (dn.open) row(p.id, 'switch', [c, up.node].join(' ') + (p.toggle === 'up' ? ' on' : ''), 'one throw (the upper)' + (p.toggle === 'up' ? ': on' : ''));
        else if (up.open) row(p.id, 'switch', [c, dn.node].join(' ') + (p.toggle === 'down' ? ' on' : ''), 'one throw (the lower)' + (p.toggle === 'down' ? ': on' : ''));
        else row(p.id, 'switch', [c, up.node, dn.node, p.toggle].join(' ')); }
      else if (p.kind === 'nmos' || p.kind === 'pmos') row(p.id, p.kind, [by('drain'), by('gate'), by('source')].join(' ') + (p.known ? ' ' + p.value : ''), p.value !== undefined && !p.known ? p.value + ': not a part the breadboard knows (the ordinary ' + (p.kind === 'nmos' ? '2N7000' : 'BS250') + ' is used)' : '');
      else if (p.kind === 'npn' || p.kind === 'pnp') row(p.id, p.kind, [by('collector'), by('base'), by('emitter')].join(' ') + (p.known ? ' ' + p.value : ''), p.value !== undefined && !p.known ? p.value + ': not a part the breadboard knows (the ordinary ' + (p.kind === 'npn' ? '2N3904' : '2N3906') + ' is used)' : '');
      else if (p.kind === 'switch' && p.button) { const ctl = p.pins.find(q => q.pin === 'control'), shut = p.button === 'closed';
        if (ctl && !ctl.open) row(p.id, 'asw', [by('a'), by('b'), ctl.node].join(' ') + (shut ? ' nc' : ''), shut ? 'drawn closed, with a wire into its side: an analog switch that OPENS while that wire is high' : 'drawn open, with a wire into its side: an analog switch, closed while that wire is high');
        else row(p.id, 'button', [by('a'), by('b')].join(' ') + (shut ? ' nc' : ''), shut ? 'drawn closed: a normally closed button' : ''); }      // (v258-pre1; Chip, 05:18: "Let's not give SW1 and special meaning/treatment. It's just a name.")
      else if (p.kind === 'switch') { const ctl = p.pins.find(q => q.pin === 'control');
        if (!ctl.open) row(p.id, 'asw', [by('a'), by('b'), ctl.node].join(' '), 'a switch with a wire into its side: closed while that wire is high');
        else row(p.id, 'switch', [by('a'), by('b')].join(' ')); }      // (v258-pre1: no name has a meaning - the tee switch is a switch, called BTN1 or not)
      else off(`${p.id}: ${p.name} ${N.join(' ')}`, 'the breadboard has no such part');
    }
    for (const b of R.boxes) {
      const S = subs.find(s => s.name.toLowerCase() === String(b.name).toLowerCase()), say = b.pins.map(q => q.pin + '=' + q.node).join(' ');
      if (!b.name) { off(`${b.id}: a box ${say}`, 'it has no name in it'); continue; }
      // (v257-pre14) a box named for a kind of part the breadboard has (gen, ldr, pot ... or a part known by name) is that part
      if (!S && b.kind && KIND_PINS[b.kind]) { const want = KIND_PINS[b.kind], named = b.pins.filter(q => !q.unnamed), nodes = [];
        let bad = null;
        if (!named.length && KIND_LOOSE.has(b.kind) && b.pins.length === 2) nodes.push(b.pins[0].node, b.pins[1].node);
        else { const used = new Set();
          for (const al of want) { const q = b.pins.find(x => !x.unnamed && al.includes(String(x.pin).toLowerCase()) && !used.has(x)); if (q) { used.add(q); nodes.push(q.node); } else if (KIND_DEF[b.kind] && KIND_DEF[b.kind][al[0]]) nodes.push(KIND_DEF[b.kind][al[0]]); else { bad = al[0]; break; } }
          if (!bad && used.size !== b.pins.length) bad = '+'; }
        if (bad) { off(`${b.id}: ${b.name} ${say}`, `a box that is a ${b.name} has its pins named ${want.map(a => a[0]).join(' ')}, one each, just inside its walls` + (KIND_LOOSE.has(b.kind) ? ' (or two wires and no names)' : '')); continue; }
        // (v258-pre2) an op-amp's or comparator's supplies when the box has neither: left out of its line (the same) - and a word in the box that
        // only says what kind it is (opamp beside LM358) is not a value
        let N2 = nodes; if ((b.kind === 'opamp' || b.kind === 'comp') && N2[3] === '3V3' && N2[4] === 'GND') N2 = N2.slice(0, 3);
        const ex = b.extra.filter(x => KINDS[String(x).toLowerCase()] !== b.kind);
        row(b.id, b.kind, N2.join(' ') + (b.model ? ' ' + b.model : '') + ex.concat(b.vals || []).map(x => ' ' + bbValue(x)).join(''), 'a box named for the part');
        continue; }
      if (!S) { off(`${b.id}: ${b.name} ${say}`, `the block has no sub-circuit called ${b.name} (sub ${b.name} ${b.pins.map(q => q.pin).join(' ')} ... end), ${b.name} is no kind of part the breadboard has, and an add-on is a block of its own: { addon ${b.name} ${b.id} ${say} }`); continue; }
      const nodes = S.nodes.map(n => { const q = b.pins.find(x => String(x.pin).toLowerCase() === n.toLowerCase()); return q ? q.node : null; });
      if (nodes.includes(null) || b.pins.length !== S.nodes.length) { off(`${b.id}: ${b.name} ${say}`, `sub ${S.name} has the nodes ${S.nodes.join(' ')}: the box's pins must be named so, one each`); continue; }
      row(b.id, S.name, nodes.join(' ') + (b.vals || []).map(x => ' ' + x).join(''));
    }
    for (const [a, b] of R.wires) lines.push('  ' + pad('wire', 14) + a + ' ' + b);
    return { lines, notes };
  }

  // ── the reading in words ──
  function say(R, known) {
    if (!R.parts.length && !R.boxes.length) return 'No schematic was found' + (R.problems.length ? '' : ': a schematic is read from a comment that holds at least one part, a ground or a supply drawn with the diagram characters (a flow chart, a table or a waveform is not a circuit).') + (R.problems.length ? ':\n' + R.problems.map(q => `  line ${q.line}, column ${q.col}: ${q.msg}`).join('\n') : '');
    const o = [], w = Math.max(4, ...R.parts.map(p => p.id.length), ...R.boxes.map(b => b.id.length)) + 2, pad = (a, n) => a + ' '.repeat(Math.max(1, n - a.length));
    o.push(`A schematic in ${R.drawings.map(d => d.from === d.to ? 'line ' + d.from : 'lines ' + d.from + '-' + d.to).join(' and ')}: ${R.parts.length} part${R.parts.length === 1 ? '' : 's'}${R.boxes.length ? ', ' + R.boxes.length + ' box' + (R.boxes.length === 1 ? '' : 'es') : ''}, ${R.nets.length} node${R.nets.length === 1 ? '' : 's'}.`);
    o.push('', 'PARTS (each with what it is, where its first character is, and the node on each of its ends)');
    for (const p of R.parts) {
      const ownPins = p.pins.filter(q => !(p.kind === 'switch' && q.pin === 'control' && q.open)), two = ownPins.length === 2 && ownPins[0].pin === 'a', ends = two ? ownPins.map(q => q.open ? 'NOTHING' : q.node).join(' - ') : p.pins.filter(q => !(p.kind === 'switch' && q.pin === 'control' && q.open)).map(q => q.pin + ' ' + (q.open ? 'NOTHING' : q.node)).join(', ');
      o.push('  ' + pad(p.id + (p.auto ? '*' : ''), w) + pad(p.name + (p.value !== undefined ? ' ' + p.value : '') + (p.upright ? ', upright' : ''), 30) + pad(`line ${p.line}, column ${p.col}`, 22) + ends);
    }
    for (const b of R.boxes) o.push('  ' + pad(b.id + (b.auto ? '*' : ''), w) + pad('box ' + (b.says || '(no name)'), 30) + pad(`line ${b.line}, column ${b.col}`, 22) + (b.pins.length ? b.pins.map(q => q.pin + (q.unnamed ? '*' : '') + ' ' + q.node).join(', ') : 'NO WIRE MEETS ITS WALL'));
    if (R.parts.some(p => p.auto) || R.boxes.some(b => b.auto || b.pins.some(q => q.unnamed))) o.push('  (* a name given here: the drawing has none beside it)');
    o.push('', 'NODES (each with every end that is on it)');
    for (const n of R.nets) o.push('  ' + pad(n.name + (n.auto ? '*' : ''), 9) + n.pins.map(q => q.of + (q.pin === 'a' || q.pin === 'b' ? '' : ' ' + q.pin)).join(', ')
      + (n.volts != null ? `   (a ${n.volts} V supply)` : '') + (n.guess ? '   (a supply symbol with no voltage over it: taken as 3V3)' : '') + (n.also ? '   (also written ' + n.also.join(', ') + ')' : '') + (n.places > 1 && !/^(GND|3V3)$/.test(n.name) ? `   (named in ${n.places} places: one node)` : ''));
    if (R.nets.some(n => n.auto)) o.push('  (* a node with no name in the drawing)');
    o.push('', R.problems.length ? 'TO LOOK AT (what does not join, or was not read as it may be meant)' : 'Everything joins: no end is left open and every piece is a part.');
    for (const q of R.problems) o.push(`  line ${q.line}, column ${q.col}: ${q.msg}`);
    const B = toBreadboard(R, known);
    o.push('', 'AS A BREADBOARD BLOCK (what the simulator would run)', '{ breadboard', ...B.lines, '}');
    return o.join('\n');
  }

  // the lines of a block that are not parts on the board: its part definitions and its sub ... end
  function kept(blockText) { const keep = []; let open = false; for (const l of String(blockText || '').split(/\r?\n/)) { const t = l.replace(/('|\/\/).*$/, '').trim(); const decl = /^sub\s.*\sfrom\s+[A-Za-z_]\w*$/i.test(t); if (/^sub(\s|$)/i.test(t) && !decl) open = true; if (open || decl || /^part\s/i.test(t)) keep.push(l.replace(/\s+$/, '')); /* (a sub from a schematic is one line, with no end) */ if (/^end$/i.test(t)) open = false; } return keep; }
  // ── a program's block made from its drawing: the block's own part and sub ... end lines are kept, its parts replaced ──
  // src: the program; find: P2.findBreadboard; parse: P2.parseBreadboard. Returns { text (the new program), reading, lines, notes, had (the parts it replaced), errors } or { error }
  function intoBlock(src, find, parse, knownKind) {
    src = String(src || '');
    const b = find(src), had = b ? parse(b.text) : { parts: [], subs: [], insts: [], defs: {} };
    const known = t => { const k = String(t).toLowerCase(); return (had.defs && had.defs[k] && had.defs[k].kind) || (knownKind ? knownKind(t) : null); };
    const R = read(src, { known, subs: had.subs });
    if (!R.parts.length && !R.boxes.length) return { error: say(R), reading: R };
    const B = toBreadboard(R, { subs: had.subs || [] });
    // the lines of the block that are not parts on the board: part definitions, sub ... end, and notes standing alone before them
    const keep = b ? kept(b.text) : [];
    const head = "{ breadboard                   ' made from the drawing in this file's comments (Breadboard > From drawing...)";
    const body = (keep.length ? keep.join('\n') + '\n' : '') + B.lines.join('\n') + '\n';
    let text;
    if (b) { const at = src.indexOf(b.text, b.index), first = /^[^\n]*\n/.exec(b.text); text = src.slice(0, at) + (first ? first[0] : '\n') + body + src.slice(at + b.text.length); }
    else { // a new block goes after the comment the (first) drawing is in, so the drawing stays the header
      const L = src.split('\n'), r = commentMap(L).end(R.drawings[0].to - 1);
      text = L.slice(0, r + 1).join('\n') + '\n' + head + '\n' + body + '}\n' + L.slice(r + 1).join('\n'); }
    const nb = find(text), chk = nb ? parse(nb.text) : { errors: [{ line: 0, msg: 'the block was not written' }] };
    return { text, reading: R, lines: B.lines, notes: B.notes, had: had.parts.filter(p => !p.sub).length + (had.insts || []).filter(u => !/\./.test(u.id)).length, errors: chk.errors || [], line: nb ? nb.line : 0 };
  }

  // ── NAMED SCHEMATICS (v256-pre11) ──
  // Chip, 19 Dec 2026: "There may be multiple schematics, but only one is for the breadboard, at a time. So, there needs to be
  // some way to say which schematic/circuit is for the breadboard. How about a {breadboard from <drawing_name>} kind of mechanism?"
  // - and, of the drawing's own name: "Let's do that, then. I agree." A SCHEMATIC HAS A NAME WHEN ITS COMMENT OPENS WITH IT:
  //     { schematic motor_driver          (or {{ schematic ... ; any case)
  //        ... the drawing ...
  //     }
  // and the program's block picks one:  { breadboard from motor_driver ... } . Then, AT EACH RUN, that drawing's parts and wiring
  // are read and go with the block's own lines (sources with settings, part models, sub definitions, settings), joined by node
  // name. A comment that does not open so is a picture, never a circuit; other named schematics are not looked at.
  // named(text): [{ name, line (the opener's, from 1), from, to (the lines read: after the opener, to the comment's end) }]
  function named(text) {
    const lines = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n'), inC = commentMap(lines), out = [];
    for (let r = 0; r < lines.length; r++) {
      if (lines[r].indexOf('{') < 0) continue;
      const re = /\{\{?[ \t]*schematic\b[ \t]*([A-Za-z_][\w]*)?/gi; let m;
      while ((m = re.exec(lines[r]))) { const c = m.index;
        if (!inC(r, c) || (c > 0 && inC(r, c - 1))) continue;      // (the brace must OPEN a comment: not in a string, not inside another)
        const end = inC.end(r); out.push({ name: m[1] || '', line: r + 1, from: Math.min(r + 2, end + 1), to: end + 1, oneLine: end === r }); }
    }
    return out;
  }
  // the lines the block's "from NAME" brings: { name, line, from, to, lines, notes, problems: [{ line, msg }], reading } - or
  // { error, line } when there is no such schematic, or two. known: a part number's kind; subs: the block's sub-circuits;
  // sources: the nodes the block's own lines put a source on (the drawing's plain supply for such a node is left to the block).
  function forBlock(src, name, known, subs, sources) {
    const all = named(src), want = String(name || '').toLowerCase(), hit = all.filter(d => d.name.toLowerCase() === want);
    if (!hit.length) return { error: `no schematic is called ${name}: a schematic's comment opens with its name - { schematic ${name}` + (all.length ? ' (this file has ' + all.map(d => d.name || '(no name)').join(', ') + ')' : ''), line: 0 };
    if (hit.length > 1) return { error: `two schematics are called ${hit[0].name} (lines ${hit.map(d => d.line).join(' and ')}): the breadboard takes one`, line: hit[1].line };
    const d = hit[0], R = read(src, { known, from: d.from, to: d.to, cells: true, named: true, subs }), B = toBreadboard(R, { subs: subs || [] });
    const has = new Set((sources || []).map(n => String(n).toLowerCase()));
    const lines = B.lines.filter(l => { const m = /^\s*gen\s+(\S+)\s+GND\s+dc\b/.exec(l); return !(m && has.has(m[1].toLowerCase())); });
    const problems = R.problems.map(q => ({ line: q.line, msg: q.msg }));
    if (!R.parts.length && !R.boxes.length && !problems.length) problems.push({ line: d.line, msg: 'no part is drawn in it (a schematic is drawn with the diagram characters: Edit > Diagram...)' });
    return { name: d.name, line: d.line, from: d.from, to: d.to, lines, notes: B.notes, problems, reading: R };
  }

  // (v257-pre3; Chip, 19 Dec 2026: "Is is possible to define a subcircuit schematically?") THE INSIDE OF A SUB-CIRCUIT FROM A
  // SCHEMATIC: the block says  sub INVERTER in out from inverter_cell  and that drawing's parts and wires are the sub's lines.
  // Its pins are the drawing's nodes of those names (a wire's end with the word in, out beside it); every other node of it is
  // each use's own; GND, 3.3V and a pin Pn drawn in it are the board's. sub: { name, nodes, from }. Returns as forBlock does.
  function forSub(src, sub, known, subs) {
    const all = named(src), want = String(sub.from || '').toLowerCase(), hit = all.filter(d => d.name.toLowerCase() === want);
    if (!hit.length) return { error: `sub ${sub.name}: no schematic is called ${sub.from}: a schematic's comment opens with its name - { schematic ${sub.from}` + (all.length ? ' (this file has ' + all.map(d => d.name || '(no name)').join(', ') + ')' : ''), line: 0 };
    if (hit.length > 1) return { error: `two schematics are called ${hit[0].name} (lines ${hit.map(d => d.line).join(' and ')}): sub ${sub.name} takes one`, line: hit[1].line };
    const d = hit[0], R = read(src, { known, from: d.from, to: d.to, cells: true, named: true, subs, params: (sub.params || []).map(q => q.name) }), B = toBreadboard(R, { subs: (subs || []).filter(x => x.name.toLowerCase() !== sub.name.toLowerCase()) });
    const problems = R.problems.map(q => ({ line: q.line, msg: q.msg })), have = new Set(R.nets.map(n => n.name));
    for (const pin of sub.nodes) if (!have.has(pin)) { const near = R.nets.find(n => n.name.toLowerCase() === pin.toLowerCase());
      problems.push({ line: d.line, msg: near ? `sub ${sub.name}'s node ${pin} is written ${near.name} in it: the two must be spelled alike` : `sub ${sub.name}'s node ${pin} is not in it: put the word ${pin} at the end of the wire that is that node` }); }
    if (!R.parts.length && !R.boxes.length && !problems.length) problems.push({ line: d.line, msg: 'no part is drawn in it' });
    return { name: d.name, sub: sub.name, line: d.line, from: d.from, to: d.to, lines: B.lines, notes: B.notes, problems, reading: R };
  }

  const api = { read, say, toBreadboard, intoBlock, kept, named, forBlock, forSub, PARTS, ENDS, nodeOf, valueOf, KINDS, KIND_PINS };
  root.Schematic = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : this);
