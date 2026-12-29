// (v250-pre5) THE DIAGRAM CHARACTERS, UPRIGHT AND OF ONE COLOUR - a unit that was owed since v244. Chip, 10 Dec 2026: "no
// tilting, ever, of diagram characters and a global selector for top/middle/bottom rendering color", then "we should have
// a slider to select the color, from top color to bottom color"; of the result: "I think just the diagram chars need to
// be straight. Everything else can follow the styles". src/editor.js DIAGRAM_CH (the Parallax font's arrows, box drawing
// and private-use schematic characters), _flat (one colour of a faded fill: theme.diagramColor), and the upright draw.
// A doc comment ('' ...) leans 14 degrees and fades from #b4ece0 to #5fa8a0: in it a box-drawing bar must stand straight
// in one colour while the ASCII bar beside it leans and fades. Read off the editor's canvas.
// Called from run.js; also alone: node tests/diagram-char-checks.js
const path = require('path');
module.exports = async function diagramCharChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.setViewportSize({ width: 1200, height: 700 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.editor && window.spin2project && window.spin2build);
  try { await pg.evaluate(() => document.fonts && document.fonts.ready); } catch {}
  await pg.evaluate(() => { PropellerBench.open('dia.spin2', "''        │        |\n''\nPUB go()\n", { top: true, replace: true }); editor.setSelection({ line: 2, ch: 0 }, { line: 2, ch: 0 }); });
  await pg.waitForTimeout(700);
  // the ink of line 0, in two clusters (the box-drawing bar, then the ASCII bar): where each stands at its top and at its foot, and its colour there
  const read = () => pg.evaluate(() => {
    const c = editor.canvas, dpr = c.width / c.clientWidth, y0 = Math.round((editor.tops[0] - editor.scroller.scrollTop) * dpr), y1 = Math.round((editor.tops[1] - editor.scroller.scrollTop) * dpr), W = c.width;
    const d = c.getContext('2d').getImageData(0, y0, W, y1 - y0).data, H = y1 - y0, bg = [d[(W - 8) * 4], d[(W - 8) * 4 + 1], d[(W - 8) * 4 + 2]];
    const ink = (x, y) => { const i = (y * W + x) * 4; return Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 90; };
    const cols = []; for (let x = Math.round(70 * dpr); x < W - 40; x++) { let n = 0; for (let y = 0; y < H; y++) if (ink(x, y)) n++; if (n) cols.push(x); }
    const groups = []; for (const x of cols) { const g = groups[groups.length - 1]; if (g && x - g[g.length - 1] < 8 * dpr) g.push(x); else groups.push([x]); }
    const big = groups.filter(g => g.length >= 1).slice(-2);
    return big.map(g => { const xa = g[0], xb = g[g.length - 1]; const rows = []; for (let y = 0; y < H; y++) { let sx = 0, n = 0, r = 0, gg = 0, b = 0; for (let x = xa; x <= xb; x++) if (ink(x, y)) { const i = (y * W + x) * 4; sx += x; n++; r += d[i]; gg += d[i + 1]; b += d[i + 2]; } if (n) rows.push({ y, x: sx / n, rgb: [r / n, gg / n, b / n] }); }
      // (16 Dec 2026: with the text one whole character from the gutter a wire is ONE crisp pixel wide, and its two END rows - half
      // covered, so paler - were a fifth of the top's average: the colour is read from the rows between the ends)
      const mid = rows.length > 8 ? rows.slice(1, -1) : rows, top = mid.slice(0, Math.max(1, mid.length >> 2)), bot = mid.slice(-Math.max(1, mid.length >> 2)), avg = (a, f) => a.reduce((s, v) => s + f(v), 0) / a.length;
      return { rows: rows.length, of: H, lean: +((avg(top, v => v.x) - avg(bot, v => v.x)) / dpr).toFixed(2), fade: Math.round(Math.abs(avg(top, v => v.rgb[0]) - avg(bot, v => v.rgb[0])) + Math.abs(avg(top, v => v.rgb[1]) - avg(bot, v => v.rgb[1])) + Math.abs(avg(top, v => v.rgb[2]) - avg(bot, v => v.rgb[2]))), rgb: rows[rows.length >> 1].rgb.map(Math.round) }; });
  });
  const a = await read(), box = a[0] || {}, bar = a[1] || {};
  check('in a doc comment, which leans and fades down each line, a box-drawing bar stands STRAIGHT (its top over its foot) and is of ONE COLOUR from top to foot, and it fills the line\'s height so that wires join from line to line; the plain ASCII bar beside it leans and fades as the style says',
    a.length === 2 && Math.abs(box.lean) <= 0.6 && box.fade < 14 && box.rows >= box.of - 1 && Math.abs(bar.lean) >= 1.5 && bar.fade > 30 && !errs.length, { box, bar, errs });
  const col = async w => { await pg.evaluate(w => { editor.theme.diagramColor = w; editor._flatCache = null; editor.requestDraw ? editor.requestDraw() : editor.draw(); }, w); await pg.waitForTimeout(250); const r = await read(); return r[0] ? r[0].rgb : null; };
  const top = await col('top'), bot = await col('bottom'), mid = await col(0.5), near = (c, h) => !!c && Math.abs(c[0] - parseInt(h.slice(1, 3), 16)) + Math.abs(c[1] - parseInt(h.slice(3, 5), 16)) + Math.abs(c[2] - parseInt(h.slice(5, 7), 16)) < 45;
  const flat = await pg.evaluate(() => ['top', 0.25, 0.5, 'bottom'].map(w => { editor.theme.diagramColor = w; editor._flatCache = null; return editor._flat(['#000000', '#ff0000']); }));
  check('which colour of the fade a diagram character takes is the Styles window\'s Diagrams setting: the top colour (the lighter, here), the bottom one, or any place between - half way is between the two',
    !!top && !!bot && top[1] > bot[1] + 25 && top[0] > bot[0] + 25 && !!mid && mid[1] < top[1] - 8 && mid[1] > bot[1] + 8 &&      /* (a thin line's ink is mixed with the page behind it: the order is what is read) */ /^(#000000|rgb\(0, ?0, ?0\))$/i.test(flat[0]) && /^(#ff0000|rgb\(255, ?0, ?0\))$/i.test(flat[3]) && flat[1] !== flat[0] && flat[2] !== flat[1], { top, bot, mid, flat });
  const set = await pg.evaluate(() => { const re = /[←-↓─-╿▶◀-]/; return ['←', '↓', '─', '╿', '▶', '◀', '', ''].every(c => re.test(c)) && !['|', '-', '+', 'A', '•', 'µ', 'Ω'].some(c => re.test(c)); });
  check('the diagram characters are the arrows, the box-drawing block, the two triangles and the Parallax font\'s schematic characters - not a bullet, a micro or an omega, which follow the styles like letters', set, set);
  // (v253) THE RECIPES ARE IN THE KNOWLEDGE BASE, for both chips: guides/diagram-characters.md (src/kb-extra.js, its text made by
  // tools/kb-diagram/make.py). Every part's characters in their order, and every one of them a diagram character to the editor.
  const kb = await pg.evaluate(() => { const g = window.P2KB_EXTRA['guides/diagram-characters.md'] || '', u = (...a) => a.map(n => String.fromCharCode(0xF000 + n)).join('');
    const parts = { resistor: u(189, 190), inductor: u(183, 184), diode: u(166, 167), led: u(166, 168), cap: u(172, 173, 174), nfet: u(25, 27), pfet: u(26, 27), nfetArrow: u(25, 20), pfetArrow: u(26, 21), buttonOpen: u(18, 27), buttonClosed: u(19, 27), thickTop: u(4, 16), thickBottom: u(17, 7), npn: u(28, 30), pnp: u(28, 31), diodeUp: u(156, 157, 158), ledUp: u(156, 157, 159), ldr: u(164, 188), toggle: '\u2500' + u(2, 27), toggleDown: '\u2500' + u(3, 27), switch: '\u2500' + u(18, 27), switchClosed: '\u2500' + u(14, 27), bus: u(139, 128, 139) };
    const odd = [...new Set([...g].filter(c => c.charCodeAt(0) >= 0xF000 || (c.charCodeAt(0) >= 0x2500 && c.charCodeAt(0) < 0x2580)).filter(c => !/[←-↓─-╿▶◀-]/.test(c)))];
    return { n: g.length, same: g === window.P1KB_EXTRA['guides/diagram-characters.md'], missing: Object.keys(parts).filter(k => !g.includes(parts[k])), crystal: g.includes(u(127)), buffer: g.includes(u(166, 169)), odd,
      pointed: ['P2KB_EXTRA', 'P1KB_EXTRA'].every(k => /guides\/diagram-characters\.md/.test(window[k]['guides/propeller-bench.md'])) }; });
  check('the knowledge base has the diagram characters\' recipes for both chips (guides/diagram-characters.md): every part\'s characters in their order - (v258) the upright diode and LED, the LDR and the toggle too, and THE CRYSTAL NO LONGER (Chip: "it\'s confusing to present and not support") -, no part that is none (166 + 169), and each app guide points to the page',
    kb.n > 5000 && kb.same && !kb.missing.length && !kb.crystal && !kb.buffer && !kb.odd.length && kb.pointed, kb);
  // (16 Dec 2026; Chip: "Let's do #2. That will be best.") LINE SPACING in Styles: the editor's lines from 1.50 of the text size down
  // to 1.20, and the diagram characters made for the line (the font's second axis), so a wire is as tall as its line at each
  { await pg.click('#tbm-view .tb-menu-btn'); await pg.click('#tbm-view [data-cmd=styles]'); await pg.waitForTimeout(300);
    const set = async v => { await pg.evaluate(v => { const lab = [...document.querySelectorAll('label')].find(l => l.textContent === 'Line spacing'), r = lab.nextElementSibling.querySelector('input[type=range]') || lab.parentElement.querySelector('label + * input[type=range]'); r.value = v; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); }, v); await pg.waitForTimeout(500);
      return pg.evaluate(() => { const e = window.editor, lab = [...document.querySelectorAll('label')].find(l => l.textContent === 'Line spacing'), x = document.createElement('canvas').getContext('2d'); x.font = '400 100px Spin2Mono'; const m = x.measureText('\u2502'), t = x.measureText('M');
        return { f: e.lineHeightFactor, lh: e._lineHeight(0), fs: e.fontSize, says: lab.nextElementSibling.querySelector('.sp-val').textContent, wire: Math.round(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent), cap: Math.round(t.actualBoundingBoxAscent), faces: [...document.fonts].filter(f => f.family.replace(/"/g, '') === 'Spin2Mono').map(f => f.variationSettings), css: getComputedStyle(document.documentElement).getPropertyValue('--dg-line').trim() }; }); };
    const tight = await set(120), mid = await set(135), roomy = await set(150);
    check('Styles > Line spacing: the editor\'s lines go from 1.50 of the text size (roomy) to 1.20 (tight), and the diagram characters are made for the line at each setting - a wire is as tall as its line (it meets the next one), the letters are not changed; the slider says the line\'s pixels (a line is a whole number of them, and the characters are made for that)',
      tight.f === 1.2 && tight.lh === Math.round(tight.fs * 1.2) && tight.says === '1.20 = ' + tight.lh + 'px' && tight.wire >= 120 && tight.wire <= 132 && tight.faces.length === 1 && /YSQZ.*1/.test(tight.faces[0])
      && mid.f === 1.35 && Math.abs(mid.wire - 100 * mid.lh / mid.fs) < 3 && roomy.f === 1.5 && roomy.lh === Math.round(roomy.fs * 1.5) && roomy.says === '1.50 = ' + roomy.lh + 'px' && roomy.wire >= 150 && roomy.wire <= 162 && roomy.faces.length === 1
      && tight.cap === roomy.cap && tight.css === '1.150' && roomy.css === '1.450', { tight, mid, roomy });
  }
  await pg.close();
};
if (require.main === module) (async () => {
  process.env.PLAYWRIGHT_BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let n = 0, bad = 0;
  const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 1800))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); await b.close(); console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
