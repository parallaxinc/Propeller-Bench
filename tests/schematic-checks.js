// (v255-pre1) A DRAWN SCHEMATIC READ BACK AS A CIRCUIT (src/schematic.js): the parts, the wires, the names at the wires'
// ends and each part's labels are read from a drawing made with the diagram characters in a comment; said in words
// (each part, where, what it joins; what does not join); made into the lines of a { breadboard } block. The Breadboard
// window's From drawing... writes the block from it; an AI has the tool read_drawing.
// Chip, 16 Dec 2026: "a schematic editor, virtual breadboard relationship" - "I like your direction" (step 2: "a drawn
// schematic read back as the netlist ... so the header's drawing IS the circuit"); 17 Dec: "proceed to do the next part
// of what we talked about regarding schematics ... the virtual breadboard".
// Called from run.js; also alone: node tests/schematic-checks.js
const path = require('path'), fs = require('fs');
module.exports = async function schematicChecks(ctx, DIST, check) {
  const { compile, P2Sim } = require('./simrun.js'), S = require(path.join(__dirname, '..', 'src', 'schematic.js')), B = require(path.join(__dirname, '..', 'src', 'bbparts.js'));
  const FIX = f => fs.readFileSync(path.join(__dirname, 'fixtures', 'schematic', f), 'utf8');
  const known = t => { const p = B.PARTS[String(t).toLowerCase()]; return p ? p.kind : null; };
  const into = src => S.intoBlock(src, P2Sim.findBreadboard, P2Sim.parseBreadboard, known);
  // a drawing laid out on a grid, as the guide's are (tools/kb-diagram/make.py)
  const C = n => String.fromCharCode(0xF000 + n), H = '─', V = '│';
  const RH = C(189) + C(190), RV = C(188), CH = C(171), CV = C(172) + C(173) + C(174), LED = C(166) + C(168), DIO = C(166) + C(167), NF = C(25) + C(27), PF = C(26) + C(27), NPN = C(28) + C(30), PNP = C(28) + C(31);
  const SUP = C(23), GND = C(24), INL = C(169), OUTR = C(187), SW = '┤' + C(27);
  const grid = (w, h) => { const g = Array.from({ length: h }, () => Array(w).fill(' ')); g.put = (r, c, s) => { [...s].forEach((ch, i) => { g[r][c + i] = ch; }); return g; }; g.text = () => g.map(r => r.join('').replace(/\s+$/, '')).join('\n'); return g; };
  const lines = R => S.toBreadboard(R).lines.map(l => l.trim().replace(/\s+/g, ' '));
  const nodes = R => R.nets.map(n => n.name + ': ' + n.pins.map(q => q.of + (/^[ab]$/.test(q.pin) ? '' : '.' + q.pin)).join(' ')).join(' | ');

  // ── the program whose header drawing is its circuit ──
  const BTN = FIX('Button_LED_Schematic.spin2'), r1 = into(BTN), R = r1.reading;
  const want = ['R2: r 3V3 P9 10k', 'BTN1: button P9 GND', 'R1: r P8 n1 220', 'LED1: led n1 GND green'];
  check('a drawn schematic is read as a circuit (v255, src/schematic.js): a pull-up, a push button, a resistor and an LED drawn in a program\'s {{ }} header - each part with its designator and value from the words beside it (R2 10k beside an upright resistor; R1 over and 220Ω under a sideways one; LED1 / green), the nodes named by the words at the wires\' ends (P9, P8), by the ground symbols (GND, one node though drawn twice) and by the supply symbol with 3.3V over it (3V3); the one node with no name is n1; nothing is left to look at',
    R.parts.map(p => p.id + ' ' + p.kind + ' ' + (p.value || '') + ' ' + p.line).join(',') === 'R2 r 10k 11,BTN1 switch  15,R1 r 220Ω 19,LED1 led green 19' && nodes(R) === '3V3: R2 | P9: R2 BTN1 | GND: BTN1 LED1.cathode | P8: R1 | n1: R1 LED1.anode'
    && !R.problems.length && R.drawings.length === 1 && R.drawings[0].from === 9 && R.drawings[0].to === 21 && JSON.stringify(lines(R)) === JSON.stringify(want), { parts: R.parts, nodes: nodes(R), problems: R.problems, lines: lines(R), drawings: R.drawings });
  // (v256-pre7) THE NEW PIECES: the FETs' right piece with the arrow on the source (20, 21), the push buttons drawn open (18 27) and
  // closed (19 27), and the thick box (corners 4 5 6 7, bars 16 17, walls 18 19) read as a box is
  { const d = ['        3V3        3V3      3V3', '          ' + SUP + '          ' + SUP + '        ' + SUP, '          │          │        │',
      '  P0 ────' + C(26) + C(21) + '         ' + C(18) + C(27) + '       ' + C(19) + C(27), '          │          │        │', '          │     OUT ─┻────────┘',
      '  P1 ────' + C(25) + C(20), '          │', '          ' + GND, '',
      '         ' + C(4) + C(16).repeat(8) + C(5), '         ' + C(18) + ' PSRAM  ' + C(19), '   P2 ───' + C(18) + 'CE      ' + C(19), '         ' + C(18) + '     SIO' + C(19) + '─── P3', '         ' + C(6) + C(17).repeat(8) + C(7),
      '', '   ' + C(4) + C(16) + C(16) + C(5), '   ' + C(6) + C(17) + C(17) + C(7) + '   ' + C(19)].join('\n');
    const R7 = S.read(d, { plain: true }), L7 = lines(R7), b = R7.boxes[0];
    check('the new diagram characters are read (v256-pre7): a P-FET and an N-FET drawn with the arrowed right piece (26 21: source above; 25 20: source below), a push button drawn open (18 27) and one drawn closed (19 27: a normally closed button), each given a name (Q1, Q2, BTN1, BTN2); a thick box with a name in it is a box - the wires that end against its walls are its pins, named by the words inside; thick pieces that make no box with a name in it are drawing, and nothing is said of them',
      R7.parts.map(p => p.id + ' ' + p.kind + (p.button ? ' ' + p.button : '')).join(',') === 'Q1 pmos,BTN1 switch open,BTN2 switch closed,Q2 nmos' && !R7.problems.length
      && JSON.stringify(L7.slice(0, 4)) === JSON.stringify(['Q1: pmos n1 P0 3V3', "BTN1: button 3V3 OUT", "BTN2: button 3V3 OUT nc ' drawn closed: a normally closed button", 'Q2: nmos n1 P1 GND'])
      && R7.boxes.length === 1 && b.name === 'PSRAM' && b.pins.map(q => q.pin + '=' + q.node + ' ' + q.side).join(',') === 'CE=P2 left,SIO=P3 right', { parts: R7.parts, boxes: R7.boxes, problems: R7.problems, lines: L7 });
  }
  const blk = P2Sim.findBreadboard(r1.text), r2 = into(r1.text);
  const rP1 = into(FIX('Button_LED_Schematic.spin'));
  check('the block is written from the drawing (Schematic.intoBlock): with no block in the program one is put under the drawing\'s comment, its lines are taken by the breadboard\'s parser as they are, and made again from the same drawing the program does not change (the four parts replaced by the same four); the same drawing in a P1 program (.spin) makes the same block',
    !r1.errors.length && r1.had === 0 && blk && blk.line === 24 && r1.text.split('\n')[22] === '}}' && /^\{ breadboard +' made from the drawing/.test(r1.text.split('\n')[23]) && /^CON _clkfreq/.test(r1.text.split('\n')[29])
    && P2Sim.parseBreadboard(blk.text).parts.map(p => p.id + ' ' + p.kind + ' ' + p.nets.join(' ')).join(',') === 'R2 r 3V3 P9,BTN1 button P9 GND,R1 r P8 n1,LED1 led n1 GND' && r2.had === 4 && r2.text === r1.text && !r2.errors.length && rP1.lines.join() === r1.lines.join() && !rP1.errors.length && /\}\}\n\{ breadboard[^\n]*\n  R2:/.test(rP1.text),
    { errors: r1.errors, had: [r1.had, r2.had], line: blk && blk.line, same: r2.text === r1.text, head: r1.text.split('\n').slice(21, 30) });
  { // ... and it runs: the button pulls P9 low, the program toggles P8, the LED lights through R1
    const c = await compile(new TextEncoder().encode(r1.text)), p = new P2Sim(); p.load(c.binary); const errs = p.setCircuit(blk.text);      // (compiled as the page hands a file to the compiler: UTF-8 bytes)
    const run = ms => { const end = p.now + 200e6 * ms / 1000; while (p.now < end) p.run(Math.min(end, p.now + 2e6)); }, led = () => +(p.circView().parts.find(x => x.id === 'LED1').i * 1e3).toFixed(2);
    run(30); const a = led(); p.setPart('BTN1', { pressed: true }); run(30); p.setPart('BTN1', { pressed: false }); run(30); const b = led();
    check('the program runs on the Virtual P2 with the circuit its drawing made: the LED is dark, the button is pressed and let go, and the LED is lit through its 220 ohms (about 5 mA)', !errs.length && a < 0.01 && b > 3 && b < 8, { errs, a, b });
  }

  // ── what joins and what does not ──
  { const mk = named => { const g = grid(40, 8);
      if (named) g.put(0, 14, 'X'); g.put(1, 14, V);               // the upper end of the wire that crosses, with or without a word over it
      g.put(2, 0, 'A ' + H.repeat(4) + '┳' + H.repeat(7) + '┼' + H.repeat(7) + '╋' + H.repeat(7) + '┬' + H.repeat(3) + ' B');      // a dotted tee, a plain crossing, a dotted crossing, a plain tee
      [6, 14, 22, 30].forEach((c, i) => { g.put(3, c, V).put(4, c, RV).put(5, c, V).put(6, c, GND).put(4, c - 3, 'R' + (i + 1)).put(4, c + 2, (i + 1) + 'k'); });
      return S.read(g.text(), { plain: true }); }, Ra = mk(true), Rb = mk(false);
    check('wires join where their characters reach each other: a dotted tee and a dotted crossing join the wire across to the one that goes down, a plain crossing does not (the wire down is a node of its own - named by the word over its upper end, or n1 with none), and a plain tee is read as joined; a second word on a node is kept as its other name',
      nodes(Ra) === 'A: R1 R3 R4 | GND: R1 R2 R3 R4 | X: R2' && Ra.nets[0].also && Ra.nets[0].also.join() === 'B' && !Ra.problems.length && nodes(Rb) === 'A: R1 R3 R4 | GND: R1 R2 R3 R4 | n1: R2' && Rb.parts.map(p => p.value).join() === '1k,2k,3k,4k', { a: nodes(Ra), also: Ra.nets[0].also, problems: Ra.problems, b: nodes(Rb) });
  }
  { const g = grid(40, 8);
    g.put(0, 0, 'P1 ' + INL + H.repeat(3) + RH + H.repeat(3) + '┐').put(1, 7, '1k');
    g.put(1, 11, V).put(2, 11, GND);                              // the wire down is one column short of the corner
    g.put(4, 0, 'P2 ' + INL + H.repeat(3) + C(190) + H.repeat(3) + OUTR + ' P3');      // half a resistor
    g.put(6, 0, 'P4 ' + INL + H.repeat(3) + RH + ' ' + H.repeat(2) + OUTR + ' P5').put(7, 7, '2k');      // a gap after the part
    g.put(3, 20, RV).put(3, 22, '10k').put(2, 20, V).put(1, 20, SUP).put(4, 21, V).put(5, 21, GND);      // the wire below is one column off
    const R = S.read(g.text(), { plain: true }), msgs = R.problems.map(q => q.line + ':' + q.col + ' ' + q.msg);
    check('what does not join is said, with its line and column: a wire that stops one column short of the corner over it ("ends against another without joining it"), a piece of a part by itself (half a resistor: "a part is its recipe\'s characters, all of them, in order"), a part\'s end with a gap before its wire ("joins nothing: a wire must reach it from the right, in line"), and an upright part whose wire below is one column off',
      msgs.some(m => /^2:12 a wire ends against another/.test(m)) && msgs.some(m => /^5:8 a piece of a part by itself \(chart number 190\)/.test(m)) && msgs.some(m => /^7:9 R\d's b \(its right end\) joins nothing: a wire must reach it from the right, in line/.test(m))
      && msgs.some(m => /^4:21 R\d's b \(its lower end\) joins nothing: a wire must reach it from below/.test(m)) && /TO LOOK AT/.test(S.say(R)) && /NOTHING/.test(S.say(R)), msgs);
  }
  { // the program's drawing with two faults put in: the wire under R2 moved one column, R1's value taken away
    const t = BTN.split('\n'); t[11] = t[11].replace('│', ' │'); t[19] = t[19].replace('220Ω', '    ');
    const Rf = S.read(t.join('\n')), msgs = Rf.problems.map(q => q.line + ':' + q.col + ' ' + q.msg), Tf = S.toBreadboard(Rf);
    check('a drawing with two faults put in - the wire under the pull-up moved one column to the right, the LED\'s resistor without its value - is read with exactly three things to look at: the resistor\'s lower end joins nothing, the moved wire "joins no part and has no name" (its bare upper end, beside the value 10k, is NOT named 10k: a word that stands where a part\'s label does is the part\'s), and R1 has no value - its line in the block is a note, the other three parts are written',
      msgs.length === 3 && /^11:13 R2's b \(its lower end\) joins nothing/.test(msgs[0]) && msgs[1] === '12:14 a wire that joins no part and has no name' && msgs[2] === '19:15 R1 (resistor) has no value beside it'
      && Rf.parts[0].value === '10k' && Tf.lines.filter(l => !/^\s*'/.test(l)).length === 3 && /^\s*' R1: r P8 n\d \? - the resistor has no value in the drawing$/.test(Tf.lines[2]), { msgs, lines: Tf.lines });
  }
  { // names: a voltage is a supply; the same word twice is one node; two pins on one wire; a short
    const g = grid(50, 10);
    g.put(0, 0, '12V ' + INL + H.repeat(3) + RH + H.repeat(3) + OUTR + ' mid').put(1, 8, '100');
    g.put(3, 0, 'mid ' + INL + H.repeat(3) + CH + H.repeat(4) + '┐').put(2, 8, 'C1').put(4, 7, '10µF').put(4, 13, V).put(5, 13, GND);
    g.put(7, 0, 'P4 ' + INL + H.repeat(8) + OUTR + ' P5');
    g.put(0, 30, '5V').put(1, 30, SUP).put(2, 30, V).put(3, 30, RV).put(3, 32, '1k').put(3, 27, 'R9').put(4, 30, V).put(5, 30, GND);
    g.put(7, 26, '3.3V ' + INL + H.repeat(4) + RH + H.repeat(3) + '┐').put(8, 35, '1R').put(8, 41, V).put(9, 41, GND);
    const R = S.read(g.text(), { plain: true }), L = lines(R), pr = P2Sim.parseBreadboard(S.toBreadboard(R).lines.join('\n'));
    check('the names at the wires\' ends: a voltage makes a supply of that many volts (12V: the node V12 and a generator "gen V12 GND dc 12 r=0.1"; 5V over a supply symbol: V5), the same word in two places is one node (mid), two pins named on one wire are joined by a wire line, 3.3V is the rail 3V3, a value is written as the block writes it (10µF: 10u; 1R: 1); the parser takes every line',
      L.includes('gen V12 GND dc 12 r=0.1 \' the 12 V supply') && L.includes('gen V5 GND dc 5 r=0.1 \' the 5 V supply') && L.includes('wire P4 P5') && L.some(l => /^R\d: r V12 mid 100$/.test(l)) && L.includes('C1: c mid GND 10u') && L.includes('R9: r V5 GND 1k') && L.some(l => /^R\d: r 3V3 GND 1$/.test(l))
      && R.nets.find(n => n.name === 'mid').places === 2 && !pr.errors.length && pr.parts.length === 7 && !R.problems.length, { L, errs: pr.errors, problems: R.problems });
    const g2 = grid(30, 6); g2.put(0, 2, SUP).put(1, 2, V).put(2, 2, RV).put(2, 4, '1k').put(3, 2, V).put(4, 2, GND);
    const Rs = S.read(g2.text(), { plain: true });
    const g3 = grid(30, 6); g3.put(0, 1, '5V').put(1, 2, SUP).put(2, 2, '┣' + H.repeat(3) + RH + H.repeat(2) + ' x').put(3, 2, GND).put(3, 6, '1k');
    const Rs3 = S.read(g3.text(), { plain: true });
    check('a supply symbol with nothing written over it is 3V3, and that is said; a supply wired straight to a ground is "a short"; and a comment with no part, ground or supply in it is not read at all (wires and boxes alone are a flow chart or a table, not a circuit)',
      nodes(Rs) === '3V3: R1 | GND: R1' && S.toBreadboard(Rs).notes.some(n => /no voltage written over it was taken as 3V3/.test(n)) && /taken as 3V3/.test(S.say(Rs)) && Rs3.problems.some(q => /this node is GND and V5 at once: a short/.test(q.msg))
      && /No schematic was found/.test(S.say(S.read('{ just words ' + H.repeat(5) + ' and a box\n ┌──┐\n │ab│\n └──┘ }'))), { nets: nodes(Rs), notes: S.toBreadboard(Rs).notes, p3: Rs3.problems });
  }
  { // transistors: which end is which
    const g = grid(60, 12);
    [[NF, 'Q1', 'AO3400A'], [PF, 'Q2', 'AO3401A'], [NPN, 'Q3', ''], [PNP, 'Q4', 'BC999X']].forEach(([chars, id, num], i) => { const c = 6 + i * 13;
      g.put(0, c + 1, 't' + i).put(1, c + 1, V).put(2, c - 5, 'g' + i + ' ' + INL + H).put(2, c, chars).put(2, c + 3, id).put(3, c + 3, num).put(3, c + 1, V).put(4, c + 1, 'b' + i); });
    const R = S.read(g.text(), { plain: true, known }), L = lines(R);
    check('the transistors\' ends: the N-FET\'s drain is on top and its source below, the P-FET\'s source on top and its drain below, the NPN\'s emitter below, the PNP\'s above - each written drain gate source / collector base emitter; a part number beside one is used when the breadboard knows it (AO3400A, AO3401A) and said when it does not (BC999X: "not a part the breadboard knows"), the line then making the ordinary part',
      L[0] === 'Q1: nmos t0 g0 b0 AO3400A' && L[1] === 'Q2: pmos b1 g1 t1 AO3401A' && L[2] === 'Q3: npn t2 g2 b2' && /^Q4: pnp b3 g3 t3 ' BC999X: not a part the breadboard knows \(the ordinary 2N3906 is used\)$/.test(L[3])
      && R.problems.length === 1 && /Q4: BC999X is not a part the breadboard knows/.test(R.problems[0].msg) && !P2Sim.parseBreadboard(S.toBreadboard(R).lines.join('\n')).errors.length, { L, problems: R.problems });
  }
  { // a switch by hand, a switch with a wire into its side, parts with no value, parts the breadboard has not
    const g = grid(60, 8);
    g.put(0, 4, 'a').put(1, 4, V).put(2, 0, 'SW1').put(2, 3, SW).put(3, 4, V).put(4, 4, 'b');
    g.put(0, 16, 'c').put(1, 16, V).put(2, 9, 'P7 ' + INL + H.repeat(2) + SW).put(3, 16, V).put(4, 16, 'd');
    g.put(6, 0, 'x ' + H.repeat(3) + RH + H.repeat(3) + C(127) + H.repeat(3) + DIO + H.repeat(3) + ' y');
    const R = S.read(g.text(), { plain: true }), T = S.toBreadboard(R), L = T.lines.map(l => l.trim().replace(/\s+/g, ' '));
    check('a switch with nothing on its left side is a switch worked by hand (SW1: "switch a b"; (v258) called BTN1 it would still be a switch - no name has a meaning), one with a wire into its side an analog switch that the wire closes ("asw c d P7"); a resistor with no value is not guessed at - its line is a note, and it is said - and a crystal, which the breadboard has no part for, is read and left out the same way; a diode with nothing beside it is a diode',
      L[0] === 'SW1: switch a b' && /^SW2: asw c d P7 '/.test(L[1]) && /^' R1: r x n1 \? - the resistor has no value in the drawing$/.test(L[2]) && /^' X1: crystal n1 n2 - the breadboard has no such part$/.test(L[3]) && L[4] === 'D1: d n2 y'
      && T.notes.length === 2 && R.problems.some(q => /R1 \(resistor\) has no value beside it/.test(q.msg)) && !P2Sim.parseBreadboard(T.lines.join('\n')).errors.length, { L, notes: T.notes, problems: R.problems });
  }

  { // as Chip drew it in his VGA driver for the Propeller Tool (vga_1600x1200_tile_driver_with_cursor.spin): two resistors
    // into one output, each with its value on the line over it, the pins written as offsets (+7, +6)
    const t = ["''        240Ω                240Ω", "''    +7 " + INL + H + RH + H + H + '┳' + H + OUTR + ' Red   +1 ' + INL + H + RH + H + OUTR + ' H', "''        470Ω │              240Ω", "''    +6 " + INL + H + RH + H + H + '┘' + '         +0 ' + INL + H + RH + H + OUTR + ' V'].join('\n');
    const R = S.read("PUB x\n" + t + "\n"), L = lines(R);
    check('a schematic as it was drawn for the Propeller Tool, after two apostrophes (Chip\'s VGA resistor network): two resistors joined by a dotted tee and a corner into the node Red, each one\'s value taken from the line over it (240Ω over the first, 470Ω between the two over the second), H and V named by their output ends - and the ends written +7, +6 are said to be no node\'s name, once each, with where they are',
      R.parts.length === 4 && L[0] === 'R1: r n1 Red 240' && L[1] === 'R2: r n2 H 240' && L[2] === 'R3: r n3 Red 470' && L[3] === 'R4: r n4 V 240' && R.problems.length === 4 && R.problems.every(q => /^"\+\d" at a wire's end is not a name a node can have/.test(q.msg)) && R.problems[0].line === 3 && R.problems[0].col === 7, { L, problems: R.problems });
  }

  // ── a box with a name in it: a use of the block's sub-circuit ──
  { const BOX = FIX('Box_Sub_Schematic.spin2'), r = into(BOX), b = P2Sim.findBreadboard(r.text), pr = P2Sim.parseBreadboard(b.text), bx = r.reading.boxes[0];
    check('a box with a name in it is a part the font has no symbol for: each wire that meets its wall is a pin, named by the word just inside the wall there (in, out on the sides; vm over the tee in its bottom wall), the other word in it its name. With a sub-circuit of that name in the program\'s block it becomes a use of it, the nodes in the sub\'s order - and the block made from the drawing KEEPS the sub ... end lines while the parts that were there are replaced',
      bx && bx.name === 'HALFBRIDGE' && bx.pins.map(q => q.pin + '=' + q.node).sort().join(' ') === 'in=P8 out=m1 vm=V12' && r.had === 1 && !r.errors.length && /sub HALFBRIDGE in out vm/.test(b.text) && !/r P0 GND 1k/.test(b.text)
      && r.lines.map(l => l.trim().replace(/\s+/g, ' ')).join('|') === "gen V12 GND dc 12 r=0.1 ' the 12 V supply|RL: r V12 m1 100|U1: HALFBRIDGE P8 m1 V12" && pr.insts.length === 1 && pr.parts.some(p => p.id === 'U1.M1') && into(r.text).text === r.text,
      { bx, had: r.had, errors: r.errors, lines: r.lines, block: b.text });
    const R0 = S.read(BOX.replace(/\{ breadboard[\s\S]*?\n\}\n/, ''), { known }), T0 = S.toBreadboard(R0);
    check('... and with no such sub-circuit the box is not guessed at: its line is a note that says what is missing (a sub of that name with those nodes - or an add-on, which is a block of its own)',
      T0.notes.length === 1 && /no sub-circuit called HALFBRIDGE \(sub HALFBRIDGE in out vm \.\.\. end\)/.test(T0.notes[0]) && /\{ addon HALFBRIDGE U1 in=P8 out=m1 vm=V12 \}/.test(T0.notes[0]) && T0.lines.filter(l => !/^\s*'/.test(l)).length === 2, T0);
  }

  // ── the guide's own drawings read as they are meant (they are what an AI copies) ──
  { const w = {}; new Function('window', fs.readFileSync(path.join(__dirname, '..', 'src', 'kb-extra.js'), 'utf8'))(w);
    const G = w.P2KB_EXTRA['guides/diagram-characters.md'], gl = G.split('\n'), from = gl.findIndex(l => /^## A schematic, whole/.test(l)) + 1, to = gl.findIndex(l => /^## A schematic that is the circuit/.test(l));
    const R = S.read(G, { plain: true, from: from + 1, to, known }), L = lines(R);
    check('the knowledge base\'s own schematics (guides/diagram-characters.md: the SEPIC converter, the LED on a pin, the pull-up with its push button, (v258) the toggle switch that gives a pin 3.3 V or ground - the crystal is gone from the guide -, and (v257) the pot between the rails) are read whole: 17 parts, every end joined - the page says how a drawing is read ("A schematic that is the circuit") and its examples keep to it. (The first reading found the LED example\'s wire to ground drawn two columns off: mended in tools/kb-diagram/make.py.)',
      from > 1 && to > from && R.parts.length === 17 && L.includes('POT1: pot 3V3 P0 GND 10k') && L.includes('SW2: switch P5 3V3 GND up') && !/crystal|\uF07F/.test(G) && !R.problems.some(q => /joins nothing|without joining|by itself|goes nowhere/.test(q.msg)) && L.includes('L1: l V12 n1 470u') && L.includes('C1: c n1 n2 1u') && L.includes('D1: d n2 OUT 1n4148') && L.includes('R3: r ISENSE GND 3.3')
      && L.some(l => /^Q1: nmos n1 GATE ISENSE ' BSS123/.test(l)) && L.some(l => /^R\w+: r P16 n\d+ 220$/.test(l)) && L.some(l => /^LED\d: led n\d+ GND red$/.test(l)) && L.some(l => /^SW1: button P4 GND$/.test(l)) && /A PART'S LABELS/.test(G) && /read_drawing/.test(G),
      { from, to, n: R.parts.length, problems: R.problems, L });
  }

  // ── (v258-pre1) THE NEW PARTS DRAWN, A MODEL'S NAME BESIDE A PART, THE GENERATOR'S BOX, NO NAME WITH A MEANING ──
  // Chip, 20 Dec 2026, of mock-ups (04:13 - 05:36): the toggle ("a wire, its arm, 27"), the upright diode and LED ("That will be fine."),
  // the LDR, the phototransistor by its LED's name (his "yes"), "Can we just give a resistor an Rname next to it, like in SPICE?",
  // the generator "presented in a box with setup and value info", and "Let's not give SW1 and special meaning/treatment. It's just a name."
  { const CT = FIX('Controls_Schematic.spin2'), b = P2Sim.findBreadboard(CT), had = P2Sim.parseBreadboard(b.text), f = S.forBlock(CT, b.from, known, had.subs, []), L = f.lines.map(l => l.trim().replace(/\s+/g, ' '));
    check('(v258) THE NEW PARTS READ FROM A DRAWING: a toggle with both throws wired (SW1: switch P0 3V3 GND up - its arm drawn up), a toggle with its upper throw left open (SW2: one throw, drawn off - nothing to look at for the open throw), an upright LED (LED1, anode on top) and an upright diode (D1), an LDR with 40% beside it (light=40%), a phototransistor with LED1 beside it (photo P2 GND led=LED1) and one with none (its light set with the mouse); every end joins and the breadboard takes the lines as they are',
      L.includes('SW1: switch P0 3V3 GND up') && L.some(l => /^SW2: switch 3V3 P6 '/.test(l)) && L.includes('LED1: led n1 GND red') && L.includes('D1: d P5 n2') && L.includes('LDR1: ldr 3V3 P3 light=40%') && L.includes('Q1: photo P2 GND led=LED1') && L.some(l => /^Q2: photo P4 GND '/.test(l))
      && !f.problems.length && !P2Sim.parseBreadboard(b.text + '\n' + f.lines.join('\n')).errors.length, { L, problems: f.problems });
  }
  { const GB = FIX('Gen_Box_Schematic.spin2'), b = P2Sim.findBreadboard(GB), had = P2Sim.parseBreadboard(b.text), kn = t => { const k = String(t).toLowerCase(); return (had.defs[k] && had.defs[k].kind) || known(t); };
    const f = S.forBlock(GB, b.from, kn, had.subs, []), L = f.lines.map(l => l.trim().replace(/\s+/g, ' ').replace(/ ' .*$/, '')), pr = P2Sim.parseBreadboard(b.text + '\n' + f.lines.join('\n')), g = pr.parts.find(p => p.id === 'GEN1'), c1 = pr.parts.find(p => p.id === 'C1');
    check('(v258) THE GENERATOR\'S BOX as the Diagram window drops it (GEN1 gen, its pin out, sine 1.65V \u00B11V 1kHz) is that generator, its figures read with their units and the plus-minus; A MODEL\'S NAME BESIDE A PART (C1 ELKO100, a part line of the block: part ELKO100 c 100u esr=0.1) is written where the value goes and gives the part its figures',
      L.includes('GEN1: gen n1 GND sine 1.65V \u00B11V 1kHz') && L.includes('C1: c sig GND ELKO100') && !f.problems.length && !pr.errors.length && g && g.spec.kind === 'sine' && g.spec.v === 1.65 && g.spec.amp === 1 && g.spec.f === 1000 && c1 && Math.abs(c1.c - 1e-4) < 1e-12 && c1.esr === 0.1, { L, problems: f.problems, errors: pr.errors, g });
  }
  { const g = grid(30, 5); g.put(0, 6, 'a').put(1, 6, V).put(2, 0, 'BTN1').put(2, 5, SW).put(3, 6, V).put(4, 6, 'b');
    g.put(0, 16, 'c').put(1, 16, V).put(2, 10, 'SW7').put(2, 15, C(18) + C(27)).put(3, 16, V).put(4, 16, 'd');
    const L = lines(S.read(g.text(), { plain: true })).map(l => l.replace(/ ' .*$/, ''));
    check('(v258) NO NAME HAS A MEANING: the tee switch called BTN1 is a switch (it was a push button for its name), and a push button called SW7 is a push button (it was a switch)',
      L[0] === 'BTN1: switch a b' && L[1] === 'SW7: button c d', L);
  }

  // ── in the page: the Breadboard window's From drawing…, and the tool ──
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e.message || e)));
  await pg.setViewportSize({ width: 1500, height: 950 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.editor, null, { timeout: 30000 });
  const ev = (f, a) => pg.evaluate(f, a);
  await ev(t => PropellerBench.open('Button_LED_Schematic.spin2', t, { top: true, replace: true }), BTN); await pg.waitForTimeout(300);
  await ev(() => document.querySelector('#vp2-breadboard').click()); await pg.waitForSelector('#bb-win .bb-draw', { state: 'attached', timeout: 10000 }); await pg.waitForTimeout(400);
  const txt = () => ev(() => spin2project.textOf('Button_LED_Schematic.spin2'));
  const box = () => ev(() => { const b = document.querySelector('.ui-ask'); return b && { wide: b.classList.contains('wide'), title: b.querySelector('.ui-ask-title').textContent, text: (b.querySelector('.ui-ask-text') || {}).textContent, rep: (b.querySelector('.ui-ask-pre') || {}).textContent, btns: [...b.querySelectorAll('button')].map(x => x.textContent), w: b.getBoundingClientRect().width, fits: b.getBoundingClientRect().bottom <= innerHeight }; });
  const btn = await ev(() => { const b = document.querySelector('#bb-win .bb-draw'); return b && { text: b.textContent, title: b.title, before: b.nextElementSibling.textContent }; });
  await ev(() => document.querySelector('#bb-win .bb-draw').click()); await pg.waitForTimeout(300); const ask1 = await box();
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(200); const t0 = await txt();
  await ev(() => document.querySelector('#bb-win .bb-draw').click()); await pg.waitForTimeout(300);
  await ev(() => [...document.querySelectorAll('.ui-ask button')].find(b => /Write the block/.test(b.textContent)).click()); await pg.waitForTimeout(500);
  const t1 = await txt(), shown = await ev(() => { const v = window.spin2vp2 && spin2vp2.breadboard; const c = document.querySelector('#bb-win .bb-info'); return c ? c.textContent : ''; });
  await ev(() => document.querySelector('#bb-win .bb-draw').click()); await pg.waitForTimeout(300); const ask2 = await box();
  await ev(() => [...document.querySelectorAll('.ui-ask button')].find(b => /Replace the block/.test(b.textContent)).click()); await pg.waitForTimeout(400); const t2 = await txt();
  await ev(() => { editor.focus(); }); await pg.keyboard.press('Control+z'); await pg.waitForTimeout(300); const t3 = await txt();
  check('Breadboard > From drawing… (the button before Source): the drawing in the top file\'s comments is read and SHOWN IN WORDS in the app\'s own box (wide, in fixed-width letters, within the window) - the parts with the node on each end, the nodes, "Everything joins", the block\'s lines - with Write the block / Cancel; Esc changes nothing; Write the block puts the block under the drawing; done again it offers Replace the block (its 4 parts) and the file stays the same; one Undo takes the block out again',
    btn && btn.text === 'From drawing…' && btn.before === 'Source' && /read back in words/.test(btn.title) && ask1 && ask1.wide && ask1.fits && ask1.title === 'From drawing: 4 parts, 5 nodes' && /A \{ breadboard \} block will be written under the drawing\. One Undo takes it back\./.test(ask1.text)
    && /R2 +resistor 10k, upright +line 11, column 13 +3V3 - P9/.test(ask1.rep) && /Everything joins/.test(ask1.rep) && /BTN1: +button P9 GND/.test(ask1.rep) && ask1.btns.join() === 'Write the block,Cancel' && t0 === BTN
    && t1 === r1.text && ask2.btns[0] === 'Replace the block' && /The block's 4 parts will be replaced/.test(ask2.text) && t2 === t1 && t3 === BTN && !errs.length,
    { btn, ask1: ask1 && { ...ask1, rep: (ask1.rep || '').slice(0, 300) }, t0: t0 === BTN, t1: t1 === r1.text, shown, ask2: ask2 && { text: ask2.text, btns: ask2.btns }, t2: t2 === t1, t3: t3 === BTN, errs });
  // a file with no schematic: said, with what to do
  await ev(() => PropellerBench.open('plain.spin2', "' nothing drawn here\nCON _clkfreq = 20_000_000\nPUB go()\n  repeat\n", { top: true, replace: true })); await pg.waitForTimeout(300);
  await ev(() => document.querySelector('#bb-win .bb-draw').click()); await pg.waitForTimeout(300); const ask3 = await box(); await pg.keyboard.press('Escape'); await pg.waitForTimeout(150);
  // the tool, on a file and on a drawing alone
  await ev(t => PropellerBench.open('Button_LED_Schematic.spin2', t, { top: true, replace: true }), BTN); await pg.waitForTimeout(300);
  const tool = await ev(() => PropellerBench.tool('read_drawing', {}));
  const bad = grid(20, 4); bad.put(0, 0, 'P1 ' + INL + H.repeat(3) + RH + ' ' + H + OUTR + ' P2').put(1, 7, '1k');
  const tool2 = await ev(t => PropellerBench.tool('read_drawing', { text: t }), bad.text()), listed = await ev(() => PropellerBench.tools().find(t => t.name === 'read_drawing'));
  check('with no schematic in the file From drawing… says so and what to do; an AI\'s tool read_drawing reads the file shown (4 parts, 5 nodes, nothing to look at, the block\'s lines, what to do next) or a drawing handed to it alone, where a gap after a resistor is listed with its line and column and "next" says to mend it; the tool changes nothing and its description is within the limit',
    ask3 && ask3.title === 'From drawing: no schematic in this file' && /Edit > Diagram…/.test(ask3.text) && ask3.btns.join() === 'Close' && tool.ok && tool.parts === 4 && tool.nodes === 5 && tool.to_look_at === 0 && tool.breadboard.length === 4 && /PARTS/.test(tool.says) && /breadboard from NAME/.test(tool.next)
    && tool2.ok && tool2.read_as === 'a drawing by itself' && tool2.to_look_at >= 1 && /line 1, column 9: R1's b \(its right end\) joins nothing/.test(tool2.says) && /Mend what TO LOOK AT lists/.test(tool2.next) && (await txt()) === BTN && listed && listed.description.length < 1024 && !errs.length,
    { ask3, tool: { ...tool, says: (tool.says || '').slice(0, 200) }, tool2: { ...tool2, says: (tool2.says || '').slice(0, 600) }, n: listed && listed.description.length, errs });
  // ── (v256-pre11) A NAMED SCHEMATIC IS THE CIRCUIT: { schematic NAME ... } and { breadboard from NAME } ──
  // Chip, 19 Dec 2026: "There may be multiple schematics, but only one is for the breadboard, at a time ... How about a
  // {breadboard from <drawing_name>} kind of mechanism?" - the drawing's comment opens { schematic NAME: "Let's do that, then."
  const NAMED = FIX('Named_Schematic.spin2'), nm = S.named(NAMED), fb = P2Sim.findBreadboard(NAMED);
  const f1 = S.forBlock(NAMED, 'button_led', known, [], []), f2 = S.forBlock(NAMED, 'LED_ONLY', known, [], []), f3 = S.forBlock(NAMED, 'nope', known, [], []);
  const twice = S.forBlock(NAMED.replace('schematic led_only', 'schematic button_led'), 'button_led', known, [], []);
  const notOne = S.named('PUB go()\n  s := string("{ schematic inastring")\n{ a comment { schematic inside }\n}\n\' { schematic aftertick\n{{schematic  Doc_1\n}}\n{ schematic\n}\n');
  const g12 = grid(30, 4); g12.put(0, 4, '12V').put(1, 5, SUP).put(2, 2, 'R1').put(2, 5, RV).put(2, 7, '1k').put(3, 5, GND);
  const sup = '{ schematic s\n' + g12.text() + '\n}\n', s1 = S.forBlock(sup, 's', known, [], []), s2 = S.forBlock(sup, 's', known, [], ['V12']);
  const tidy = r => (r.lines || []).map(l => l.trim().replace(/\s+/g, ' ').replace(/ ' .*$/, ''));
  check('A SCHEMATIC HAS A NAME WHEN ITS COMMENT OPENS WITH IT, AND THE BLOCK NAMES ONE: the two schematics of the file are found with their lines; the block\'s "from button_led" is read off its head (its own text is what follows); that schematic alone gives the four parts, the other its two (any case of the name); a name that is not there and two of one name are errors that say so; a brace in a string, inside another comment or after a tick opens nothing, {{schematic Doc_1 does, and a schematic with no name has none; a supply drawn at 12V brings its source unless the block has one on that node',
    nm.map(d => d.name + '@' + d.line).join() === 'button_led@1,led_only@20' && fb && fb.from === 'button_led' && !/from/.test(fb.text)
    && tidy(f1).join('|') === 'R2: r 3V3 P9 10k|BTN1: button P9 GND|R1: r P8 n1 220|LED1: led n1 GND green' && !f1.problems.length
    && tidy(f2).join('|') === 'R1: r P8 n1 1k|LED1: led n1 GND red' && !f2.problems.length
    && /no schematic is called nope/.test(f3.error) && /button_led, led_only/.test(f3.error) && /two schematics are called button_led \(lines 1 and 20\)/.test(twice.error)
    && notOne.map(d => d.name).join() === 'Doc_1,' && tidy(s1).join('|') === 'gen V12 GND dc 12 r=0.1|R1: r V12 GND 1k' && tidy(s2).join('|') === 'R1: r V12 GND 1k',
    { nm, fb, f1: tidy(f1), p1: f1.problems, f2: tidy(f2), p2: f2.problems, f3, twice, notOne, s1: tidy(s1), s2: tidy(s2) });
  await ev(t => PropellerBench.open('Named_Schematic.spin2', t, { top: true, replace: true }), NAMED); await pg.waitForTimeout(400);
  const bbInfo = () => ev(() => { const B = window.spin2breadboard; B.refresh(); const i = document.querySelector('#bb-win .bb-info'), n = document.querySelector('#bb-win .bb-note-from'); return { info: i.textContent, tip: i.title, note: n ? n.textContent : null, parts: Breadboard.parse(Breadboard.blockOf(editor.text)).parts.map(p => p.id).join() }; });
  const w1 = await bbInfo();
  const run1 = await ev(() => PropellerBench.tool('test_program', { clocks: 30000000, parts: [{ id: 'BTN1', pressed: true }] }));
  const led = r => { const p = r && r.breadboard && r.breadboard.parts.find(q => q.kind === 'led'); return p ? p.avgCurrent_mA : null; };
  // the block names the other schematic: one word changed
  const setFrom = n => ev(n => { const t = editor.text.replace(/\{ breadboard from \w+/, '{ breadboard from ' + n); PropellerBench.open('Named_Schematic.spin2', t, { top: true, replace: true }); }, n);
  await setFrom('led_only'); await pg.waitForTimeout(400); const w2 = await bbInfo(), run2 = await ev(() => PropellerBench.tool('test_program', { clocks: 30000000 }));
  await setFrom('nope'); await pg.waitForTimeout(400); const w3 = await bbInfo();
  await ev(() => document.querySelector('#bb-win .bb-draw').click()); await pg.waitForTimeout(300); const ask4 = await box(); await pg.keyboard.press('Escape'); await pg.waitForTimeout(200);
  await setFrom('button_led'); await pg.waitForTimeout(400);
  // a drawn part selected in the window: it is the drawing's - no Delete, and the window says where to change it
  const hR1 = await ev(() => { const B = window.spin2breadboard; B.refresh(); const h = B.hits.find(x => x.kind === 'part' && x.id === 'R1'); return h && { x: h.cx, y: h.cy }; });
  if (hR1) { await pg.mouse.click(hR1.x, hR1.y); await pg.waitForTimeout(250); }
  const sel = await ev(() => ({ del: document.querySelector('#bb-win .bb-del').disabled, info: document.querySelector('#bb-win .bb-info').textContent })); sel.hit = hR1;
  const tool3 = await ev(() => PropellerBench.tool('read_drawing', { name: 'led_only' })), tool4 = await ev(() => PropellerBench.tool('read_drawing', { name: 'nope' }));
  check('THE BLOCK\'S SCHEMATIC IS READ AT EACH RUN (Chip: "{breadboard from <drawing_name>}"): the Breadboard window shows the four parts of the schematic the block names and says they are the drawing\'s; a private run with the button pressed lights the LED through the drawn 220 ohms; one word changed in the block - from led_only - and the circuit is the other schematic\'s two parts, its LED lit through 1k with no button; a name that is not there is a problem the window says, with the names the file has; From drawing… on such a block says the block already takes its parts from the schematic; a drawn part selected in the window cannot be deleted there and the window says to change it in the drawing; read_drawing { name } reads one schematic alone and says which the block runs from',
    w1.parts === 'R2,BTN1,R1,LED1' && /schematic button_led/.test(w1.note) && !/problem/.test(w1.info) && led(run1) > 3 && led(run1) < 6
    && w2.parts === 'R1,LED1' && /schematic led_only/.test(w2.note) && led(run2) > 0.8 && led(run2) < 2
    && /1 problem: no schematic is called nope/.test(w3.info) && /button_led, led_only/.test(w3.tip) && w3.parts === ''
    && ask4 && /already takes its parts from the schematic nope/.test(ask4.title) && ask4.btns.join() === 'Close'
    && sel.del === true && /R1 is drawn in the schematic button_led: change it in the drawing/.test(sel.info)
    && tool3.ok && tool3.parts === 2 && tool3.to_look_at === 0 && tool3.block_runs_from === 'button_led' && tool3.schematics.length === 2 && /no schematic is called nope/.test(tool4.error) && !errs.length,
    { w1, led1: led(run1), w2, led2: led(run2), w3, ask4, sel, tool3: { ...tool3, says: '' }, tool4, errs });
  // ── (v256-pre11) A BUTTON WITH A WIRE INTO ITS SIDE IS AN ANALOG SWITCH; 14 is the closed button's bar with a lead ──
  // Chip, 19 Dec 2026: "an open pushbutton with a wire attached on the left, or this new closed-pushbutton character with a wire on
  // its left half would both make a dynamic analog switch."
  const BL = C(14) + C(27), BOp = C(18) + C(27);
  const ga = grid(40, 5); for (const [c, pc, ctl] of [[8, BOp, 'P4'], [20, BL, 'P5'], [32, BL, null]]) { ga.put(0, c + 1, SUP).put(1, c + 1, V).put(2, c, pc).put(3, c + 1, V).put(4, c + 1, GND); if (ctl) ga.put(2, c - 5, ctl + ' ' + INL + H); }
  const Ra = S.read(ga.text(), { plain: true }), La = lines(Ra).map(l => l.replace(/ ' .*$/, ''));
  const gs = grid(20, 5); gs.put(0, 9, SUP).put(1, 9, V).put(2, 4, 'SW1').put(2, 8, BOp).put(3, 9, V).put(4, 9, GND); const Ls = lines(S.read(gs.text(), { plain: true })).map(l => l.replace(/ ' .*$/, ''));
  check('A BUTTON WITH A WIRE INTO ITS SIDE IS AN ANALOG SWITCH: an open button (18 27) with a wire up to its bar is an asw closed while that wire is high; the closed button with its lead (14 27) and a wire into the lead is an asw that opens while the wire is high (nc); 14 27 with nothing on its lead is a normally closed button, and nothing is left to look at; (v258; Chip, 20 Dec 2026: "Let\'s not give SW1 and special meaning/treatment. It\'s just a name.") a button named SW1 is a button',
    La.join('|') === 'SW1: asw 3V3 GND P4|SW2: asw 3V3 GND P5 nc|BTN1: button 3V3 GND nc' || La.join('|') === 'BTN1: asw 3V3 GND P4|BTN2: asw 3V3 GND P5 nc|BTN3: button 3V3 GND nc' ? !Ra.problems.length && Ls.join() === 'SW1: button 3V3 GND' : false, { Ls, La, problems: Ra.problems, text: ga.text() });
  // ── (v257-pre3) A SUB-CIRCUIT DRAWN AS A SCHEMATIC:  sub NAME nodes from SCHEMATIC ──
  // Chip, 19 Dec 2026: "Is is possible to define a subcircuit schematically?" - "Yes, that is a great idea."
  const DSUB = FIX('Drawn_Sub_Circuit.spin2'), dOwn = P2Sim.findBreadboard(DSUB), dHad = P2Sim.parseBreadboard(dOwn.text), dS = dHad.subs[0];
  const fS = S.forSub(DSUB, dS, known, dHad.subs), fNo = S.forSub(DSUB, { ...dS, from: 'nope' }, known, dHad.subs), fPin = S.forSub(DSUB, { ...dS, nodes: ['in', 'q', 'OUT'] }, known, dHad.subs);
  const whole = dOwn.text.replace(/\s*$/, '') + '\nsub INVERTER in out\n' + fS.lines.join('\n') + '\nend\n  U1: INVERTER P0 a\n  U2: INVERTER a b\n', pw = P2Sim.parseBreadboard(whole);
  const twoDefs = P2Sim.parseBreadboard('sub X a b from s\nsub X a b\n r a b 1k\nend\nsub X a b\n r a b 2k\nend\n'), twoDecl = P2Sim.parseBreadboard('sub X a b from s\nsub X a b from t\n'), alone = P2Sim.parseBreadboard('sub X a b from s\nU1: X P0 P1\n');
  check('A SUB-CIRCUIT\'S INSIDE CAN BE A SCHEMATIC: the block\'s one line "sub INVERTER in out from inverter_cell" is a sub-circuit with those nodes, of that schematic, and no error by itself; that drawing reads as its two FETs between the wire ends named in and out, the 3.3 V and ground of the board; put after the block as sub ... end it is that sub\'s inside (not a second sub of the name) and two uses are four FETs on the uses\' own nodes; a schematic that is not there, a node the drawing does not have and one spelled otherwise are said; a second inside for the same sub and a second declaration are two sub-circuits of one name; a declared sub with no inside given has its name and nodes and nothing in it',
    dS && dS.name === 'INVERTER' && dS.nodes.join() === 'in,out' && dS.from === 'inverter_cell' && !dHad.errors.length
    && tidy(fS).join('|') === 'Q1: pmos out in 3V3 AO3401A|Q2: nmos out in GND AO3400A' && !fS.problems.length
    && !pw.errors.length && pw.parts.map(p => p.id + ' ' + p.kind + ' ' + p.nets.join(',')).join('|') === 'U1.Q1 pmos a,P0,3V3|U1.Q2 nmos a,P0,GND|U2.Q1 pmos b,a,3V3|U2.Q2 nmos b,a,GND' && pw.subs.length === 1 && pw.subs[0].given === true
    && /sub INVERTER: no schematic is called nope/.test(fNo.error) && fPin.problems.some(q => /node q is not in it/.test(q.msg)) && fPin.problems.some(q => /node OUT is written out in it/.test(q.msg))
    && twoDefs.errors.some(e => /two sub-circuits are called X/.test(e.msg)) && twoDecl.errors.some(e => /two sub-circuits are called X/.test(e.msg)) && !alone.errors.length && alone.insts.length === 1 && !alone.parts.length,
    { dS, dErr: dHad.errors, fS: tidy(fS), fp: fS.problems, pw: pw.parts.map(p => p.id + ' ' + p.kind + ' ' + p.nets.join(',')), pe: pw.errors, fNo, fPin: fPin.problems, twoDefs: twoDefs.errors, twoDecl: twoDecl.errors, alone: [alone.errors, alone.insts.length, alone.parts.length] });
  await ev(t => PropellerBench.open('Drawn_Sub_Circuit.spin2', t, { top: true, replace: true }), DSUB); await pg.waitForTimeout(400);
  await pg.waitForTimeout(5200);      // (the window's line still says which part was clicked, for five seconds)
  const dw = await bbInfo(), dRun = await ev(() => PropellerBench.tool('test_program', { clocks: 12000000 }));
  await ev(() => { const t = editor.text.replace(/^  sub INVERTER in out from inverter_cell/m, '  sub INVERTER in out from no_cell'); PropellerBench.open('Drawn_Sub_Circuit.spin2', t, { top: true, replace: true }); }); await pg.waitForTimeout(400); const dBad = await bbInfo();
  check('IN THE PAGE the drawn sub-circuit runs: the circuit is the two resistors, the two LEDs and each use\'s two FETs, with no problem said; a private run lights one of the two LEDs (the inverters work); a sub whose schematic is not there is a problem the Breadboard window says',
    dw.parts === 'R1,LED1,R2,LED2,U1.Q1,U1.Q2,U2.Q1,U2.Q2' && !/problem/.test(dw.info) && dRun && dRun.breadboard && dRun.breadboard.parts.filter(p => p.kind === 'led' && p.avgCurrent_mA > 1).length >= 1
    && /problem/.test(dBad.info) && /sub INVERTER: no schematic is called no_cell/.test(dBad.tip) && !errs.length, { dw, leds: dRun && dRun.breadboard && dRun.breadboard.parts.filter(p => p.kind === 'led').map(p => p.avgCurrent_mA), dBad, errs });
  // ── (v257-pre9) THREE LEVELS, ALL DRAWN: a sub-circuit whose drawing holds only boxes of another sub-circuit ──
  // Chip, 20 Dec 2026: "Can you build me 3-level subcircuit program, so we can see how it works?" (a buffer of two inverter boxes
  // was not read: its drawing has no part, ground or supply - a schematic BY NAME is read whatever it holds)
  const L3 = FIX('Three_Level_Subs.spin2'), h3 = P2Sim.parseBreadboard(P2Sim.findBreadboard(L3).text), fB = S.forSub(L3, h3.subs.find(x => x.name === 'BUFFER'), known, h3.subs);
  await ev(t => PropellerBench.open('Three_Level_Subs.spin2', t, { top: true, replace: true }), L3); await pg.waitForTimeout(400);
  const p3 = await ev(() => { const p = Breadboard.parse(Breadboard.blockOf(editor.text)); return { errs: p.errors, insts: p.insts.map(i => i.id + ':' + i.of).join(), fets: p.parts.filter(q => /mos/.test(q.kind)).map(q => q.id).join(), trouble: window.spin2breadboard.drawnTrouble(editor.text) }; });
  const run3 = await ev(() => PropellerBench.tool('test_program', { clocks: 12000000 }));
  check('THREE LEVELS OF DRAWN SUB-CIRCUITS: the buffer\'s drawing - two INVERTER boxes and the wire ends in and out, no part of its own - is read as two uses of INVERTER; the circuit of two BUFFER boxes and one INVERTER box is five inverters, U1.U1 U1.U2 U2 U3.U1 U3.U2, ten FETs, with nothing wrong said; a private run lights an LED',
    tidy(fB).join('|') === 'U1: INVERTER in n1|U2: INVERTER n1 out' && !fB.problems.length && !p3.errs.length && p3.trouble === null
    && p3.insts === 'U1:BUFFER,U1.U1:INVERTER,U1.U2:INVERTER,U2:INVERTER,U3:BUFFER,U3.U1:INVERTER,U3.U2:INVERTER' && p3.fets.split(',').length === 10 && /^U1\.U1\.Q1,U1\.U1\.Q2,U1\.U2\.Q1/.test(p3.fets)
    && run3 && run3.breadboard && run3.breadboard.parts.filter(p => p.kind === 'led' && p.avgCurrent_mA > 1).length >= 1 && !errs.length, { fB: tidy(fB), fp: fB.problems, p3, leds: run3 && run3.breadboard && run3.breadboard.parts.filter(p => p.kind === 'led').map(p => p.avgCurrent_mA), errs });
  // ── (v257-pre14) VALUES ON A DRAWN SUB-CIRCUIT; A POT IN A DRAWING; A BOX NAMED FOR A KIND OF PART ──
  // Chip, 20 Dec 2026, 02:12: "in the fresh chat, do 1 through 6 above, then do a full release without prompting me."
  { const SV = FIX('Sub_Values.spin2'), hv = P2Sim.parseBreadboard(P2Sim.findBreadboard(SV).text), sub = hv.subs.find(x => x.name === 'LED_DRV');
    const whole = src => { const b = P2Sim.findBreadboard(src), h = P2Sim.parseBreadboard(b.text), L = []; for (const u of h.subs.filter(x => x.from)) { const r = S.forSub(src, u, known, h.subs); L.push('sub ' + u.name + ' ' + u.nodes.join(' ') + u.params.map(q => ' ' + q.name + '=' + q.def).join(''), ...r.lines, 'end'); }
      return P2Sim.parseBreadboard(b.text + '\n' + L.concat(S.forBlock(src, b.from, known, h.subs, []).lines).join('\n')); };
    const fS = sub ? S.forSub(SV, sub, known, hv.subs) : {}, fM = S.forBlock(SV, 'two_leds', known, hv.subs, []), all = whole(SV), rOf = (a, id) => (a.parts.find(p => p.id === id) || {}).r;
    const noVal = whole(SV.replace('r=2k2', '     ')), badVal = whole(SV.replace('r=2k2', 'x=2k2')), plainR = S.forSub(SV.replace(/( {2,})r( +red)/, '$1470$2').replace(/(\uF0BC\uF0BD.*\n.{10})r /, '$1x '), sub || { name: 'LED_DRV', nodes: ['in'], from: 'led_cell', params: [] }, known, hv.subs);
    check('(v257) A DRAWN SUB-CIRCUIT TAKES VALUES: the block\'s line "sub LED_DRV in r=1k from led_cell" is a sub with the value r (1k unless a use says) and no error; in its drawing the resistor whose value is the NAME r is read as r in n1 $r; the two boxes of the main schematic, with r=220 and r=2k2 written in them under the name, are the uses LED_DRV P0 r=220 and LED_DRV P0 r=2k2 (the word with = is no pin\'s name and not the box\'s); together the two resistors are 220 and 2200 ohms; a box with no value has the sub\'s own (1000); a value the sub does not have is said',
      !hv.errors.length && sub && sub.from === 'led_cell' && sub.params.map(q => q.name + '=' + q.def).join() === 'r=1k' && tidy(fS).join('|') === 'R1: r in n1 $r|LED1: led n1 GND red' && !fS.problems.length
      && tidy(fM).join('|') === 'U1: LED_DRV P0 r=220|U2: LED_DRV P0 r=2k2' && !fM.problems.length && !all.errors.length && rOf(all, 'U1.R1') === 220 && rOf(all, 'U2.R1') === 2200 && all.insts.map(i => i.id + ' ' + i.vals.r).join() === 'U1 220,U2 2k2'
      && !noVal.errors.length && rOf(noVal, 'U2.R1') === 1000 && badVal.errors.some(e => /LED_DRV has no value "x"/.test(e.msg)), { he: hv.errors, sub, fS: tidy(fS), fp: fS.problems, fM: tidy(fM), mp: fM.problems, ae: all.errors, r: [rOf(all, 'U1.R1'), rOf(all, 'U2.R1')], insts: all.insts, nv: [noVal.errors, rOf(noVal, 'U2.R1')], bv: badVal.errors });
    await ev(t => PropellerBench.open('Sub_Values.spin2', t, { top: true, replace: true }), SV); await pg.waitForTimeout(400);
    const pv = await ev(() => { const p = Breadboard.parse(Breadboard.blockOf(editor.text)); return { errs: p.errors, r: p.parts.filter(q => q.kind === 'r').map(q => q.id + '=' + q.r).join(), trouble: window.spin2breadboard.drawnTrouble(editor.text) }; });
    const runV = await ev(() => PropellerBench.tool('test_program', { clocks: 12000000 })), mA = id => { const q = runV && runV.breadboard && runV.breadboard.parts.find(p => p.id === id); return q ? q.avgCurrent_mA : null; };
    check('IN THE PAGE the two uses run with their own values: the circuit has U1.R1 of 220 ohms and U2.R1 of 2200, nothing wrong is said at Run, and in a private run the first use\'s LED carries more than four times the current of the second\'s (which is lit too)',
      !pv.errs.length && pv.r === 'U1.R1=220,U2.R1=2200' && pv.trouble === null && mA('U1.LED1') > 0.5 && mA('U2.LED1') > 0.05 && mA('U1.LED1') > 4 * mA('U2.LED1') && !errs.length, { pv, mA: [mA('U1.LED1'), mA('U2.LED1')], errs });
  }
  { const PT = FIX('Pot_Schematic.spin2'), fP = S.forBlock(PT, 'knob', known, [], []);
    const g = grid(70, 12);
    g.put(0, 9, '5V').put(1, 9, SUP).put(2, 9, V).put(3, 2, 'w ' + H.repeat(4) + OUTR + RV).put(2, 4, 'VR1').put(3, 11, '4k7').put(4, 11, '25%').put(4, 9, V).put(5, 9, GND);      // 187 188: the wiper from the left
    g.put(7, 2, 'lo ' + INL + H.repeat(3) + RH + H.repeat(3) + C(170) + ' hi').put(8, 9, C(160)).put(8, 12, '5k').put(9, 9, V).put(10, 9, '└' + H.repeat(2) + ' tap');      // sideways, the tall arrow under it
    g.put(7, 30, 'x ' + INL + H.repeat(3) + RH + H.repeat(3) + C(170) + ' y').put(6, 37, C(162)).put(5, 37, V).put(4, 36, 'top').put(8, 36, '2k');      // sideways, the tall arrow over it
    g.put(7, 56, RV + C(186) + H.repeat(2) + ' q');      // an upright resistor with the arrow, and no wire above or below: its ends join nothing - said
    const RP = S.read(g.text(), { plain: true, known }), LP = lines(RP), noV = S.read(g.text().replace('4k7', '   '), { plain: true, known });
    const far = grid(30, 3).put(0, 2, 'a ' + INL + H.repeat(3) + RV).put(0, 10, C(186) + H.repeat(3) + ' b'), RF = S.read(far.text(), { plain: true, known });      // (one cell between them: an arrow at a wire's end, not a wiper)
    check('(v257) A POTENTIOMETER IS DRAWN WITH THE FONT\'S OWN CHARACTERS: the upright resistor with an output arrow into its side - 188 186, the wiper\'s wire to the right (the fixture: pot 3V3 P0 GND 10k, between the 3.3 V symbol and ground, with R1 and LED1 on its wiper) or 187 188, to the left (VR1, 4k7, starting at the 25% written beside it; its top on a 5 V supply) - and sideways, 189 190 with the tall arrow 160 under it or 162 over it (its right end is a: pot hi tap lo 5k; pot y top x 2k); the arrow is the wiper and no longer a wire\'s end; a pot with no value is said and left out; one whose ends join nothing is said; an arrow a cell away from a resistor is still a wire\'s end',
      tidy(fP).join('|') === 'POT1: pot 3V3 P0 GND 10k|R1: r P0 n1 220|LED1: led n1 GND red|R2: r P8 n2 220|LED2: led n2 GND green' && !fP.problems.length
      && LP.includes('VR1: pot V5 w GND 4k7 25%') && RP.parts.find(p => p.id === 'VR1').pos === '25%' && LP.includes('POT1: pot hi tap lo 5k') && LP.includes('POT2: pot y top x 2k') && RP.parts.filter(p => p.kind === 'pot').length === 4 && RP.problems.length === 3 && RP.problems.every(q => /POT3/.test(q.msg))
      && noV.problems.some(q => /VR1 \(potentiometer\) has no value/.test(q.msg)) && !lines(noV).some(l => /^VR1: pot/.test(l)) && RF.parts.length === 1 && RF.parts[0].kind === 'r', { fP: tidy(fP), fp: fP.problems, LP, pp: RP.problems, nv: noV.problems, RF: [RF.parts.map(p => p.kind), RF.nets.map(n => n.name)] });
    await ev(t => PropellerBench.open('Pot_Schematic.spin2', t, { top: true, replace: true }), PT); await pg.waitForTimeout(400);
    const pp = await ev(() => { const p = Breadboard.parse(Breadboard.blockOf(editor.text)); return { errs: p.errors, pot: p.parts.filter(q => q.kind === 'pot').map(q => q.id + ' ' + q.nets.join(' ') + ' ' + q.r + ' ' + q.pos).join(), trouble: window.spin2breadboard.drawnTrouble(editor.text), kinds: (() => { const k = editor._diagKinds(editor.buf.lines.findIndex(l => l.includes('POT1'))); return [...k].filter(x => x).join(''); })() }; });
    check('IN THE PAGE the drawn pot is the breadboard\'s pot (POT1 3V3 P0 GND, 10k, at 50%), nothing wrong is said - and the arrow that is its wiper has the Components colour with the resistor, not the Wires\' (the recipe decides before the character)',
      !pp.errs.length && pp.pot === 'POT1 3V3 P0 GND 10000 0.5' && pp.trouble === null && /^22/.test(pp.kinds) && !errs.length, { pp, errs });
  }
  { const KB = FIX('Kind_Boxes.spin2'), fK = S.forBlock(KB, 'named_parts', known, [], []), kinds = Object.keys(P2Sim.BB_KIND).filter(k => !/^(wire|jumper)$/.test(k) && S.KINDS[k] !== P2Sim.BB_KIND[k]);
    const bx = (g, r, c, w, rows) => { g.put(r, c, '┌' + H.repeat(w) + '┐'); rows.forEach((s, i) => g.put(r + 1 + i, c, '│' + s.padEnd(w) + '│')); g.put(r + 1 + rows.length, c, '└' + H.repeat(w) + '┘'); return g; };
    const g = grid(90, 20);
    bx(g, 0, 10, 12, [' d', ' g  AO3400A', ' s       Q7']); g.put(1, 4, 'vm ' + H.repeat(3) + '┤').put(2, 4, 'in ' + H.repeat(3) + '┤').put(3, 3, 'GND ' + H.repeat(3) + '┤');      // a part known by name: its kind's pins
    bx(g, 0, 40, 10, [' a   pot  ', ' w  22k   ', ' b  30%   ']); g.put(1, 34, 'hi ' + H.repeat(3) + '┤').put(2, 34, 'mid' + H.repeat(3) + '┤').put(3, 34, 'lo ' + H.repeat(3) + '┤');
    bx(g, 6, 10, 10, [' x    gen ', ' sine 1 1 ']); g.put(7, 4, 'sig ' + H.repeat(2) + '┤');      // a gen whose pin is not named as a gen's is
    bx(g, 6, 40, 10, [' in+  out ', ' in-      ', '  XAMP    ']); g.put(7, 34, 'p ' + H.repeat(4) + '┤').put(8, 34, 'n ' + H.repeat(4) + '┤').put(7, 51, '├' + H.repeat(3) + ' o');      // no breadboard part: said as before
    bx(g, 12, 10, 12, [' in     out ', ' c  HALF    ']); g.put(13, 4, 'P3 ' + H.repeat(3) + '┤').put(13, 23, '├' + H.repeat(3) + ' m');      // a sub's box with a word that is a kind in it (c): the sub's name comes first
    bx(g, 12, 40, 5, ['  r  ', ' 1k  ']); g.put(13, 36, 'e ' + H.repeat(2) + '┤').put(13, 46, '├' + H.repeat(2) + ' f');      // a one-letter kind, all the box says
    const subs = [{ name: 'HALF', nodes: ['in', 'out'] }], RK = S.read(g.text(), { plain: true, named: true, known, subs }), LK = S.toBreadboard(RK, { subs }).lines.map(l => l.trim().replace(/\s+/g, ' '));
    check('(v257) A BOX NAMED FOR A KIND OF PART THE BREADBOARD HAS IS THAT PART: the fixture\'s box with gen, "square 1.65 1.65 2" and a pin named out is gen n1 GND square 1.65 1.65 2 (its other end ground) and its box with ldr and a wire into its top and bottom is ldr 3V3 P1 (the same both ways round: no pin names; the name is not taken for a pin\'s); a box with a part known by name (AO3400A, pins d g s, Q7 in it) is Q7: nmos vm in GND AO3400A; a pot box (a w b, 22k, 30%) is pot hi mid lo 22k 30%; a 1k box with r alone in it is a resistor; a gen box whose pin is not named as a gen\'s is said with the names it wants; OPAMP is no kind of part and is said as a missing sub-circuit, as before; a sub-circuit\'s box with the word c in it is still the sub\'s use; and the reader\'s kinds are the block\'s own (BB_KIND), every word',
      tidy(fK).join('|') === 'R1: r n1 n2 220|LED1: led n2 GND blue|R2: r P1 GND 10k|GEN1: gen n1 GND square 1.65 1.65 2|LDR1: ldr 3V3 P1' && !fK.problems.length && !kinds.length
      && LK.some(l => /^Q7: nmos vm in GND AO3400A '/.test(l)) && LK.some(l => /^POT1: pot hi mid lo 22k 30% '/.test(l)) && LK.some(l => /^R1: r e f 1k '/.test(l)) && LK.some(l => /^' GEN1: gen .* - a box that is a gen has its pins named a b, one each/.test(l))
      && LK.some(l => /^' U\d: XAMP .*no sub-circuit called XAMP .*XAMP is no kind of part the breadboard has/.test(l)) && LK.some(l => /^U\d: HALF P3 m$/.test(l)) && !P2Sim.parseBreadboard(LK.filter(l => !/^'/.test(l) && !/HALF/.test(l)).join('\n')).errors.length, { fK: tidy(fK), fp: fK.problems, kinds, LK, pe: P2Sim.parseBreadboard(LK.filter(l => !/^'/.test(l) && !/HALF/.test(l)).join('\n')).errors });
    await ev(t => PropellerBench.open('Kind_Boxes.spin2', t, { top: true, replace: true }), KB); await pg.waitForTimeout(400);
    const pk = await ev(() => { const p = Breadboard.parse(Breadboard.blockOf(editor.text)); return { errs: p.errors, parts: p.parts.map(q => q.id + ':' + q.kind).join(), trouble: window.spin2breadboard.drawnTrouble(editor.text) }; });
    const runK = await ev(() => PropellerBench.tool('test_program', { clocks: 12000000 })), led = runK && runK.breadboard && runK.breadboard.parts.find(p => p.id === 'LED1');
    const rd = await ev(() => PropellerBench.tool('read_drawing', { name: 'named_parts' }));
    check('IN THE PAGE the boxes run as their parts: R1, LED1, R2, the generator GEN1 and the light-dependent resistor LDR1, nothing wrong said; in a private run the generator\'s square wave lights the LED; and read_drawing says the same lines to an AI',
      !pk.errs.length && pk.parts === 'R1:r,LED1:led,R2:r,GEN1:gen,LDR1:ldr' && pk.trouble === null && led && led.avgCurrent_mA > 0.3 && rd && rd.ok && rd.to_look_at === 0 && rd.breadboard.some(l => /GEN1:\s+gen\s+n1 GND square 1.65 1.65 2/.test(l)) && !rd.block_errors && !errs.length, { pk, led, rd: rd && { ok: rd.ok, n: rd.to_look_at, bb: rd.breadboard, be: rd.block_errors }, errs });
  }
  // (v258-pre2) THE OP-AMP, THE COMPARATOR AND THE REGULATOR AS BOXES: 13 inside, vcc / vee centred at the top and the bottom
  // (left out: 3V3 and GND - not written in its line), a part number in the box, comp oc an open collector, vreg's gnd at the bottom middle
  { const bx = (g, r, c, rows) => { g.put(r, c, '┌' + H.repeat(13) + '┐'); rows.forEach((s, i) => g.put(r + 1 + i, c, '│' + s.padEnd(13) + '│')); g.put(r + 1 + rows.length, c, '└' + H.repeat(13) + '┘'); return g; };
    const g = grid(90, 24);
    g.put(0, 13, 'VP').put(1, 14, V); bx(g, 2, 7, ['     vcc     ', ' in+     out ', ' in-  MCP6002', ' opamp    U1 ', '     vee     ']); g.put(2, 14, '┴'.replace('┴', '┬'));
    g.put(4, 1, 'a ' + H.repeat(4) + '┤').put(5, 1, 'b ' + H.repeat(4) + '┤').put(4, 21, '├' + H.repeat(3) + ' y'); g.put(8, 14, '┬').put(9, 14, V).put(10, 13, 'VN');
    bx(g, 2, 40, [' in+     out ', ' in-   LM393 ', ' comp oc  U2 ']); g.put(3, 34, 'c ' + H.repeat(4) + '┤').put(4, 34, 'd ' + H.repeat(4) + '┤').put(3, 54, '├' + H.repeat(3) + ' z');
    bx(g, 12, 40, [' in      out ', ' vreg  LM7805', '     gnd     ']); g.put(13, 33, 'VB ' + H.repeat(4) + '┤').put(13, 54, '├' + H.repeat(3) + ' V5'); g.put(16, 47, '┬').put(17, 47, V).put(18, 46, 'GND');
    const R = S.read(g.text(), { plain: true, named: true, known }), Lb = S.toBreadboard(R).lines.map(l => l.trim().replace(/\s+/g, ' ').replace(/ ' .*$/, ''));
    const pr = P2Sim.parseBreadboard('gen VP GND dc 5\ngen VN GND dc -5\ngen VB GND dc 9\n' + Lb.join('\n')), u1 = pr.parts.find(p => p.id === 'U1'), u2 = pr.parts.find(p => p.id === 'U2'), u3 = pr.parts.find(p => /vreg/.test(p.kind));
    check('(v258-pre2) THE OP-AMP, COMPARATOR AND REGULATOR READ FROM THEIR BOXES: U1 (vcc and vee drawn, centred over tees at the top and bottom, MCP6002) is opamp a b y VP VN MCP6002; U2 (no supplies drawn, LM393, comp oc) is comp c d z LM393 oc - 3V3 and GND left out of its line; the regulator (gnd at the bottom middle, LM7805) is vreg VB V5 GND LM7805; the block takes all three with their parts\' figures',
      Lb.includes('U1: opamp a b y VP VN MCP6002') && Lb.some(l => /^U2: comp c d z LM393 oc$/.test(l)) && Lb.some(l => /^U\d: vreg VB V5 GND LM7805$/.test(l)) && !pr.errors.length && u1 && u2 && u3, { Lb, problems: R.problems, errors: pr.errors });
  }
  await pg.close();
};
if (require.main === module) (async () => {
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 5000))); };
  const { chromium } = require('playwright'); const b = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}), ctx = await b.newContext();
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
