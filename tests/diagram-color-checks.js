// (v256-pre11) THE DIAGRAM CHARACTERS' OWN COLOURS IN COMMENTS (Styles, DIAGRAMS IN COMMENTS). Chip, 19 Dec 2026: "Let's give special
// colors to wires, components, and waveforms in Styles, for when they appear in comments. I think just a solid color picker is needed for
// each. Certainly, 'badges' wouldn't apply." - and, of the switch: "That is part of a component, then, but otherwise a box character,
// right?" (a part's recipe comes first, then the character). Called from run.js; also alone: node tests/diagram-color-checks.js
const path = require('path');
module.exports = async function diagramColorChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.setViewportSize({ width: 1300, height: 900 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.editor && window.editor.buf && window.spin2styles);
  const C = n => String.fromCharCode(0xF000 + n);
  const L = [
    '{ a schematic',                                                              // 0
    '   ' + C(23),                                                                // 1  the supply
    '   │',                                                                       // 2
    ' P1' + C(169) + '┫' + C(189) + C(190) + '─┤' + C(27) + '─' + C(18) + C(27) + '─' + C(187),   // 3  input, joined tee, resistor, wire, the old switch, wire, a push button, an output
    '   ' + C(24),                                                                // 4  ground
    '',                                                                           // 5
    '   ┌──┬──┐',                                                                 // 6  a table: no part in its lines
    '   │a ┤b │',                                                                 // 7  (a tee with no 27 after it)
    '   └──┴──┘',                                                                 // 8
    '',                                                                           // 9
    '   ' + C(129) + C(130) + C(134) + C(133) + C(129) + ' ─' + C(143) + '─' + C(142),   // 10  a waveform; a level line beside float pieces; and one line apart from it
    '',                                                                           // 11
    '   ' + C(4) + C(16) + C(5),                                                  // 12  a thick box
    '   ' + C(18) + ' ' + C(19),                                                  // 13
    '   ' + C(6) + C(17) + C(7),                                                  // 14
    '   • ← ▶',                                                                   // 15  a bullet, a short arrow, a triangle: none of the four
    '}',
    'PUB go() | s',
    '  s := string("─' + C(189) + '")',                                           // 18  in a string: not a comment
  ];
  await pg.evaluate(t => { const h = document.querySelector('#help-win'); if (h) h.hidden = true; PropellerBench.open('dg.spin2', t, { replace: true }); }, L.join('\n') + '\n');
  await pg.waitForTimeout(300);
  const kinds = await pg.evaluate(() => [3, 1, 4, 7, 6, 10, 12, 13, 15].map(i => { const a = editor._diagKinds(i); return a ? [...a].join('') : null; }));
  check('WHICH CHARACTER IS WHAT (1 a wire, 2 a component, 3 a waveform, 4 a box or table): in a schematic the input end, the joined tee, the plain wires and the output end are wires, the resistor\'s two characters, the supply and the ground components - and THE PART\'S RECIPE COMES FIRST: the tee before the contacts piece is the old switch\'s left half, the half block before one a push button\'s, and the wire before that button is what makes it a switch worked by the wire - components all; in a drawing with no part the same line characters and a tee are a table\'s; a level line that runs on from waveform pieces is the waveform\'s; the thick box\'s pieces, its walls too, are a box\'s; a bullet, a short arrow and a triangle are none of them',
    kinds[0] === '000' + '11' + '22' + '1' + '22' + '2' + '22' + '1' + '1' && kinds[1] === '0002' && kinds[2] === '0002' && kinds[3] === '0004004004' && kinds[4] === '0004444444'
    && kinds[5] === '00033333' + '0' + '3333' && kinds[6] === '000444' && kinds[7] === '000404' && (kinds[8] === null || /^0+$/.test(kinds[8])) && !errs.length, { kinds, errs });
  // the colours on the canvas: how many pixels of the editor are (nearly) each pure colour
  const count = () => pg.evaluate(async () => { editor.requestDraw(); await new Promise(r => setTimeout(r, 250)); const c = editor.canvas, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, n = { r: 0, g: 0, b: 0, m: 0 };
    for (let i = 0; i < d.length; i += 4) { const R = d[i], G = d[i + 1], B = d[i + 2]; if (R > 200 && G < 60 && B < 60) n.r++; else if (G > 200 && R < 60 && B < 60) n.g++; else if (B > 200 && R < 60 && G < 60) n.b++; else if (R > 200 && B > 200 && G < 60) n.m++; } return n; });
  const set = D => pg.evaluate(D => { const S = window.spin2styles; for (const k in D) Object.assign(S.current.diagram[k], D[k]); S.applyAll(); }, D);
  const c0 = await count();
  await set({ wire: { own: true, color: '#ff0000' }, part: { own: true, color: '#00ff00' }, wave: { own: true, color: '#0000ff' }, box: { own: true, color: '#ff00ff' } }); const c1 = await count();
  await set({ part: { own: false } }); const c2 = await count();
  await set({ wire: { glow: 80 } }); const c3 = await count(), th = await pg.evaluate(() => editor.theme.diagramKinds);
  check('EACH KIND HAS ONE SOLID COLOUR OF ITS OWN IN A COMMENT, or the comment\'s: with none chosen nothing in the editor is pure red, green, blue or magenta; with the four chosen so, wires are red, components green, waveforms blue, boxes magenta; a kind set back to the comment\'s colour loses its own and the others keep theirs; a glow is a kind\'s own too (the theme has it); the characters in a string are not a comment\'s and keep the string\'s colour',
    c0.r + c0.g + c0.b + c0.m === 0 && c1.r > 40 && c1.g > 40 && c1.b > 20 && c1.m > 100 && c2.g === 0 && c2.r > 40 && c2.b > 20 && th && th[1] && th[1].glow > 0 && th[2] === null && th[3].color === '#0000ff' && !errs.length, { c0, c1, c2, c3, th, errs });
  // Styles: the four rows, their controls, kept over Save and a reload, and Defaults
  await pg.evaluate(() => document.querySelector('[data-cmd=styles]').click()); await pg.waitForTimeout(300);
  const rows = await pg.evaluate(() => { const S = window.spin2styles; S.open = 'dg:wave'; S._rebuildList(); const cat = [...document.querySelectorAll('.sp-cat')].map(c => c.textContent).filter(t => /^Diagrams in comments/.test(t));
    const R = ['wire', 'part', 'wave', 'box'].map(k => S.rows['dg:' + k]), o = S.rows['dg:wave'];
    return { cat, names: R.map(r => r.querySelector('.sp-name').textContent), mods: R.map(r => r.querySelector('.sp-mod').textContent), check: o.querySelector('.sp-check input').checked, pick: o.querySelector('input[type=color]').value, pickOff: o.querySelector('input[type=color]').disabled, glow: !!o.querySelector('input[type=range]'), badge: /badge/i.test(o.textContent) }; });
  await pg.evaluate(() => { const S = window.spin2styles, o = S.rows['dg:wave'], c = o.querySelector('.sp-check input'); c.click(); });
  await pg.waitForTimeout(150);
  const off = await pg.evaluate(() => { const S = window.spin2styles, o = S.rows['dg:wave']; return { own: S.current.diagram.wave.own, pickOff: o.querySelector('input[type=color]').disabled, th: editor.theme.diagramKinds && editor.theme.diagramKinds[3] }; });
  await pg.evaluate(() => window.spin2styles.save()); await pg.reload(); await pg.waitForFunction(() => window.PropellerBench && window.editor && window.spin2styles); await pg.waitForTimeout(300);
  const kept = await pg.evaluate(() => ({ d: window.spin2styles.current.diagram, th: editor.theme.diagramKinds }));
  await pg.evaluate(() => { const S = window.spin2styles; for (const k in S.current.diagram) Object.assign(S.current.diagram[k], S.defaults.diagram[k]); S.applyAll(); S.save(); });
  const back = await pg.evaluate(() => editor.theme.diagramKinds);
  check('STYLES HAS THE FOUR UNDER "DIAGRAMS IN COMMENTS" - Wires, Components, Waveforms, Boxes and tables - each with "Use the comment\'s colour", one colour picker and a glow, and no badge; a kind whose box is unticked takes its picker\'s colour; the choices are kept by Save over a reload; with all four back to the comment\'s colour the editor draws as it did',
    rows.cat.length === 1 && rows.names.join() === 'Wires,Components,Waveforms,Boxes and tables' && rows.check === false && rows.pick === '#0000ff' && rows.pickOff === false && rows.glow && !rows.badge
    && off.own === false && off.pickOff === true && off.th === null && kept.d.wire.own === true && kept.d.wire.color === '#ff0000' && kept.d.wire.glow === 80 && kept.d.wave.own === false && kept.d.box.own === true && kept.th && kept.th[1].color === '#ff0000' && back === null && !errs.length,
    { rows, off, kept, back, errs });
  await pg.close();
};
if (require.main === module) (async () => { const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0;
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, got) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2500))); }); await b.close(); process.exit(bad ? 1 : 0); })();
