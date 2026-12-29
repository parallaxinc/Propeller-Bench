// v217: a section's background can FADE from its first shade to its second over 1..8 text lines, instead of the two
// shades alternating section by section (Chip). In the Styles panel: the two swatches, a select Alternate / Fade, and
// a slider for the lines. Called from run.js; also alone.
const path = require('path');
module.exports = async function styleFadeChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2styles);
  const r = await pg.evaluate(async () => {
    const S = spin2styles, ed = S.ed, o = {}, wait = ms => new Promise(r => setTimeout(r, ms));
    PropellerBench.open('fade.spin2', 'CON a = 1\n  b = 2\n  c = 3\n  d = 4\n  e = 5\n  f = 6\nVAR long x\nCON g = 7\n  h = 8\nPUB go()\n  repeat\n', { replace: true }); await wait(200);
    const was = JSON.stringify(S.current.bands.con), bands = () => [0, 1, 2, 3, 4, 5, 7, 8].map(i => ed._band(ed.lex[i], i));
    o.alt = bands();
    if (document.getElementById('stylepanel').hidden) document.querySelector('[data-cmd="styles"]').click(); await wait(200);
    const head = [...document.querySelectorAll('#stylepanel .sp-rowhead')].find(h => h.querySelector('.sp-name').textContent === 'CON'); if (!head.parentNode.classList.contains('open')) head.click(); await wait(200);
    const row = () => [...document.querySelectorAll('#stylepanel .sp-row.open')].find(x => x.querySelector('.sp-name').textContent === 'CON'), q = s => row().querySelector(s);
    const cols = () => [...[...row().querySelectorAll('.sp-field')].find(f => f.querySelector('label').textContent === 'Background').querySelectorAll('input[type=color]')], sel = () => document.querySelector('#stylepanel .sp-bandmode select'), lenHid = () => document.querySelector('#stylepanel .sp-bandmode .sp-slider').hidden, tb = () => JSON.stringify(ed.theme.blockBands.con);
    const setC = (i, v) => { const c = cols()[i]; c.value = v; c.dispatchEvent(new Event('input')); };
    o.ui0 = { mode: sel().value, len: lenHid(), above: !!(sel().compareDocumentPosition([...document.querySelectorAll('#stylepanel .sp-preset select')].pop()) & Node.DOCUMENT_POSITION_FOLLOWING), opts: [...sel().options].map(x => x.textContent).join('|') };
    // No alternation: one shade, the second swatch put away - and brought back, with its colour, by Alternate
    sel().value = 'none'; sel().dispatchEvent(new Event('change')); await wait(100); o.one = { band: tb(), kept: JSON.stringify(S.current.bands.con), p1: cols().length === 1, mode: sel().value, b: bands(), vband: JSON.stringify(ed.theme.blockBands.var) };
    sel().value = 'alt'; sel().dispatchEvent(new Event('change')); await wait(100); o.two = { band: tb(), p1: cols().length === 1 };
    sel().value = 'top'; sel().dispatchEvent(new Event('change')); await wait(100);
    const rng = () => document.querySelector('#stylepanel .sp-bandmode input[type=range]');
    rng().value = 4; rng().dispatchEvent(new Event('input')); await wait(150);
    o.band = tb(); o.vfade = JSON.stringify(ed.theme.blockBands.var); o.note = [...row().querySelectorAll('.sp-note')].map(n => n.textContent).find(t => /fades/.test(t)); o.fade4 = bands();
    o.ui1 = { len: lenHid(), val: document.querySelector('#stylepanel .sp-bandmode .sp-val').textContent };
    // what is drawn: the pixel at the right of line 1 (shade at the top of the line) and of line 6 (past the fade)
    const cv = document.querySelector('#editor canvas, canvas#editor, .ed-canvas') || ed.canvas, k = cv.width / cv.clientWidth, px = i => { const y = Math.round((ed.tops[i] - (ed.scrollTop || 0) + 1) * k); return [...cv.getContext('2d').getImageData(cv.width - 40 * k, y, 1, 1).data].slice(0, 3); };
    await wait(200); o.px = [px(2), px(5)];
    // a section's last line does not blend toward the next section: two PRI methods one after the other, strong shades
    { const wasP = JSON.stringify(S.current.bands.pri), wasN = S.current.bandLines; S.current.bands.pri = ['#400000', '#000040']; S.current.bands.pub = ['#400000', '#000040']; S.current.bandLines = 2; S.applyAll();
      PropellerBench.open('fade2.spin2', 'PRI a()\n  x := 1\n  x := 2\n  x := 3\nPRI b()\n  x := 4\n', { replace: true }); await wait(300);
      const cv2 = ed.canvas, k2 = cv2.width / cv2.clientWidth, at = (i, f) => { const y = Math.round((ed.tops[i] + (ed.tops[i + 1] - ed.tops[i]) * f - (ed.scrollTop || 0)) * k2); return [...cv2.getContext('2d').getImageData(cv2.width - 40 * k2, y, 1, 1).data].slice(0, 3); };
      o.last = [at(3, 0.1), at(3, 0.9)]; o.first = at(4, 0.1);
      S.current.bands.pri = JSON.parse(wasP); S.current.bands.pub = JSON.parse(wasP); S.current.bandLines = wasN; S.applyAll(); PropellerBench.open('fade.spin2', 'CON a = 1\n  b = 2\n  c = 3\n  d = 4\n  e = 5\n  f = 6\nVAR long x\nCON g = 7\n  h = 8\nPUB go()\n  repeat\n', { replace: true }); await wait(200); }
    rng().value = 1; rng().dispatchEvent(new Event('input')); await wait(100); o.fade1 = bands();
    // fade at the bottom, 2 lines, the shades reversed: the first CON section (6 lines) is the SECOND shade down to its 5th
    // line, whose top is still the second shade; the last line's top is half way, and it ends on the FIRST shade
    sel().value = 'bottom'; sel().dispatchEvent(new Event('change')); await wait(50); rng().value = 2; rng().dispatchEvent(new Event('input')); await wait(200);
    o.bot = { order: cols().map(c => c.value).join('>'), band: tb(), b: bands(), note: [...row().querySelectorAll('.sp-note')].map(n => n.textContent).find(t => /last 2 text lines/.test(t)),
      px: (() => { const cvb = ed.canvas, kb2 = cvb.width / cvb.clientWidth, at = (i, f) => { const y = Math.round((ed.tops[i] + (ed.tops[i + 1] - ed.tops[i]) * f - (ed.scrollTop || 0)) * kb2); return [...cvb.getContext('2d').getImageData(cvb.width - 40 * kb2, y, 1, 1).data].slice(0, 3); }; return [at(3, 0.5), at(5, 0.97)]; })() };
    sel().value = 'alt'; sel().dispatchEvent(new Event('change')); await wait(100); o.back = tb(); o.alt2 = bands();
    // kept: Save, and a fresh panel reads it back
    sel().value = 'top'; sel().dispatchEvent(new Event('change')); o.stored = JSON.stringify([S._diff().bandMode, S._diff().bandLines]);
    S.current.bands.con = JSON.parse(was); S.current.bandMode = 'alt'; S.current.bandLines = 4; S.applyAll(); S.save(); ed.requestDraw();
    return o;
  });
  // the mix is gamma-corrected (gamma 2.0: square, mix, square root), so a fade between dark shades moves evenly to the eye
  const mixL = t => '#' + [0x1c, 0x1b, 0x13].map((x, k) => Math.round(Math.sqrt(x * x * (1 - t) + [0x20, 0x1f, 0x15][k] ** 2 * t)).toString(16).padStart(2, '0')).join('');
  check('a section\'s background can fade: at the top of the Styles panel, above Key badges, a Backgrounds select - Alternate / No alternation / Fade at top / Fade at bottom - sets how EVERY section kind uses its two shades (CON and VAR both follow), with the fade\'s length beside it; Alternate is as before (one shade through a section); No alternation gives every section the first shade and puts the second swatch away, and Alternate brings it back with its colour; Fade at top with the slider at 4 lines makes every CON section start at the first shade and reach the second on its 5th line (quarter steps of light between - gamma-corrected: square, mix, square root, so dark shades fade evenly to the eye - the same for the second CON section), drawn so on the screen; a method\'s last line keeps its shade to its bottom edge and the next method starts at the first shade, sharp against it; Fade at bottom over 2 lines is the mirror, the shades the other way round - the second shade down to the section\'s last two lines, ending on the first at its bottom edge, and the group shows its two swatches in that order, second then first; at 1 line the second line is already the second shade; back to Alternate the band is two shades again; a fading band is part of what Save stores',
    r.alt[0] === r.alt[1] && r.alt[5] === r.alt[0] && r.ui0.mode === 'alt' && r.ui0.len && r.ui0.opts === 'Alternate|No alternation|Fade at top|Fade at bottom' && r.ui0.above && r.one.band === '["#1c1b13","#1c1b13"]' && r.one.kept === '["#1c1b13","#201f15"]' && /^\["(#[0-9a-f]{6})","\1"\]$/.test(r.one.vband) && r.one.p1 && r.one.mode === 'none' && r.one.b.every(x => x === '#1c1b13') && r.two.band === '["#1c1b13","#201f15"]' && !r.two.p1 && r.band === '["#1c1b13","#201f15",4]' && /,4\]$/.test(r.vfade) && /fades to the second over 4 text lines/.test(r.note || '') && !r.ui1.len && r.ui1.val === '4 lines'
    && JSON.stringify(r.fade4) === JSON.stringify([mixL(0), mixL(0.25), mixL(0.5), mixL(0.75), '#201f15', '#201f15', mixL(0), mixL(0.25)]) && JSON.stringify(r.px[0]) === JSON.stringify([1, 3, 5].map(k => parseInt(mixL(0.5).slice(k, k + 2), 16))) && JSON.stringify(r.px[1]) === '[32,31,21]'
    && JSON.stringify(r.last[0]) === '[0,0,64]' && JSON.stringify(r.last[1]) === '[0,0,64]' && r.first[0] > 55 && r.first[2] < 16
    && r.bot.order === '#201f15>#1c1b13' && r.bot.band === '["#1c1b13","#201f15",-2]' && JSON.stringify(r.bot.b.slice(0, 6)) === JSON.stringify(['#201f15', '#201f15', '#201f15', '#201f15', '#201f15', mixL(0.5)]) && /last 2 text lines/.test(r.bot.note || '') && JSON.stringify(r.bot.px[0]) === '[32,31,21]' && JSON.stringify(r.bot.px[1]) === '[28,27,19]'
    && r.fade1[0] === '#1c1b13' && r.fade1[1] === '#201f15' && r.back === '["#1c1b13","#201f15"]' && JSON.stringify(r.alt2) === JSON.stringify(r.alt) && /^\["top",\d\]$/.test(r.stored || '') && !errs.length, { r, errs });
  // (v217) key badges: the word keeps its own colours; the face is built from the word's colour or, by the Styles
  // panel's "Key badges" select, from the section's background
  const kb = await pg.evaluate(async () => {
    const S = spin2styles, ed = S.ed, E = ed.constructor, o = {}, wait = ms => new Promise(r => setTimeout(r, ms));
    PropellerBench.open('badge.spin2', 'PUB go()\n  repeat\nDAT\nx long 0\n', { replace: true }); await wait(300);
    const look = i => { const t = ed.lex[i].tokens.find(t => ed.style(ed.kindOf(t)).badge), st = ed.style(ed.kindOf(t)), L = ed._badgeLook(i, st, ed.kindOf(t));
      const face = E.rgb(L.face[0]), word = E.rgb(String((Array.isArray(st.fill) ? st.fill : [st.fill])[0]).split('@')[0]), band = E.rgb(ed._band(ed.lex[i], i) || ed.theme.background);
      return { ink: L.ink, faceHue: Math.round(E.toHsl(face)[0]), wordHue: Math.round(E.toHsl(word)[0]), bandHue: Math.round(E.toHsl(band)[0]), faceL: +E.toHsl(face)[2].toFixed(2), bandL: +E.toHsl(band)[2].toFixed(2) }; };
    const sel = document.querySelector('#stylepanel .sp-preset select + .sp-presetdesc ~ select') || [...document.querySelectorAll('#stylepanel .sp-preset select')][1];
    o.sel0 = sel.value; o.word = [look(0), look(2)];
    sel.value = 'surface'; sel.dispatchEvent(new Event('change')); await wait(150); o.tint = S.current.look.tint; o.surf = [look(0), look(2)];
    sel.value = 'word'; sel.dispatchEvent(new Event('change')); await wait(100); o.back = S.current.look.tint;
    return o; });
  const near = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b)) <= 12;
  check('key badges: the word on a key keeps its own colours (never re-inked); the Styles panel\'s "Key badges" select starts at "From the word\'s colour" - the face has the word\'s hue, at a lightness between the page and the word - and "From the section\'s background" gives the face the background\'s hue instead (PUB and DAT), still lighter than the page',
    kb.sel0 === 'word' && kb.word.every(x => x.ink === null && near(x.faceHue, x.wordHue) && x.faceL >= 0.2 && x.faceL <= 0.42 && x.faceL > x.bandL + 0.08) && kb.tint === 'surface' && kb.surf.every(x => x.ink === null && near(x.faceHue, x.bandHue) && x.faceL > x.bandL + 0.08) && kb.back === 'word' && !errs.length, { kb, errs });
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1200, height: 800 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 3000))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
