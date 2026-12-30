// (v267-pre14; Chip, 29 Dec 2026: "Can you make all these kinds of editing boxes aligned over the data they affect?" - the two places v267-pre4 had not
// looked at.) AN ARRAY PANE'S FIELD has its digits on the cell's digits, decimal and hex, a long and a byte, on both Virtual chips; THE BREADBOARD'S
// PART FIELDS stand at the part - beside its column of the picture, their top at the part's own drawing - and not at the pointer: the same place
// by a right click and by a double click somewhere else on the part, and never over the part they change.
// Called from run.js; also alone: node tests/fieldplace-checks.js
const path = require('path');
const BODY = n => `long big[300], n
  byte bs[40]
PUB ${n} | i
  repeat i from 0 to 299
    big[i] := i * 1001
  repeat i from 0 to 39
    bs[i] := i * 5
  repeat
    n++
`;
const P2 = 'CON _clkfreq = 20_000_000\nVAR ' + BODY('go()'), P1 = 'CON\n  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\nVAR\n  ' + BODY('main');
const BB = `{ breadboard
  r    P8 a 220
  led  a GND green
  r    3V3 P9 10k
  button P9 GND
  nmos d P10 GND
  r    3V3 d 1k
  pot  P11 10k 50%
  c    P11 GND 100n
}
CON _clkfreq = 20_000_000
PUB go()
  repeat
    pintoggle(8)
    waitms(100)
`;
module.exports = async function fieldPlaceChecks(ctx, DIST, check) {
  const errs = [];
  { const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: 1400, height: 1000 });
    await pg.goto(DIST); await pg.waitForFunction(() => window.spin2vp2 && window.spin2values && window.editor && window.editor.buf);
    const box = name => pg.evaluate(name => { const m = editor.valueMarks, r0 = editor.scroller.getBoundingClientRect(); if (!m || !m.lines) return null; for (const [l, a] of m.lines) for (const k of a) if (editor.buf.lines[l].slice(k.s, k.e).toLowerCase() === name) { const q = (editor._valRects || []).find(r => r.k === k) || (editor._valRects || []).find(r => r.k.key && JSON.stringify(r.k.key) === JSON.stringify(k.key)); if (!q) continue; return { x: r0.left + q.x, y: r0.top + q.y, w: q.w, h: q.h, cx: q.cx ? r0.left + q.cx : 0 }; } return null; }, name);
    for (const [chip, name, src] of [['P2', 'fplace.spin2', P2], ['P1', 'fplace.spin', P1]]) {
      await pg.evaluate(async ([name, src]) => { await window.spin2project.openFile({ name }, new TextEncoder().encode(src), { asTop: true }); }, [name, src]); await pg.waitForTimeout(200);
      await pg.evaluate(() => spin2vp2.simulate()); await pg.waitForFunction(() => spin2vp2.active, null, { timeout: 30000 }); await pg.waitForTimeout(700);
      await pg.evaluate(() => spin2values.set(true)); await pg.waitForFunction(() => { const m = editor.valueMarks; return m && m.lines && m.lines.size; }, null, { timeout: 15000 }); await pg.waitForTimeout(900);
      const seen = [];
      for (const [nm, hex] of [['big', false], ['big', true], ['bs', false], ['bs', true]]) {
        const b0 = await box(nm); if (!b0) { seen.push({ nm, hex, none: true }); continue; }
        await pg.mouse.click(b0.cx - 6, b0.y + b0.h / 2); await pg.waitForSelector('.arr-pane .arr-v[data-i="5"]', { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(500);
        if (hex) { await pg.click('.arr-pane .arr-hex'); await pg.waitForTimeout(400); }
        const before = await pg.evaluate(() => { const c = document.querySelector('.arr-pane .arr-v[data-i="5"]'); if (!c) return null; const rg = document.createRange(); rg.selectNodeContents(c); const t = rg.getBoundingClientRect(), r = c.getBoundingClientRect(); return { text: c.textContent, tl: t.left, tr: t.right, mid: (t.top + t.bottom) / 2, x: r.left + r.width / 2, y: r.top + r.height / 2, font: getComputedStyle(c).fontSize + ' ' + getComputedStyle(c).fontFamily }; });
        if (!before) { seen.push({ nm, hex, noCell: true }); continue; }
        await pg.mouse.click(before.x, before.y); await pg.waitForSelector('.arr-pane .arr-v input.val-set', { timeout: 5000 }).catch(() => {}); await pg.waitForTimeout(150);
        const f = await pg.evaluate(() => { const f = document.querySelector('.arr-pane .arr-v input.val-set'); if (!f) return null; const r = f.getBoundingClientRect(), cs = getComputedStyle(f), m = document.createElement('span'); m.textContent = f.value; m.style.cssText = `position:fixed;left:0;top:0;font:${cs.font};letter-spacing:${cs.letterSpacing};white-space:pre`; document.body.appendChild(m); const w = m.getBoundingClientRect().width; m.remove();
          const right = r.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight); return { value: f.value, right, left: right - w, mid: (r.top + r.bottom) / 2, align: cs.textAlign, font: cs.fontSize + ' ' + cs.fontFamily }; });
        seen.push({ nm, hex, shown: before.text, field: f && f.value, dx: f ? +(f.left - before.tl).toFixed(2) : null, dxr: f ? +(f.right - before.tr).toFixed(2) : null, dy: f ? +(f.mid - before.mid).toFixed(2) : null, fonts: f ? f.font === before.font : false });
        await pg.keyboard.press('Escape'); await pg.waitForTimeout(100); await pg.click('.arr-pane .arr-x').catch(() => {}); await pg.waitForTimeout(300);
      }
      check(`an editing field over its value, Virtual ${chip}, AN ARRAY'S PANE: the field a click opens on an element has ITS DIGITS ON THE ELEMENT'S DIGITS - the same text, the same font, within half a pixel sideways and in height - for a long and a byte, in decimal and in hex`,
        seen.length === 4 && seen.every(s => s.field === s.shown && s.fonts && Math.abs(s.dx) <= 0.5 && Math.abs(s.dxr) <= 0.5 && Math.abs(s.dy) <= 0.75), seen);
      await pg.evaluate(() => { spin2values.set(false); spin2vp2.stop(); }); await pg.waitForTimeout(300);
    }
    await pg.close(); }
  // the breadboard's part fields: at the part
  for (const wide of [1400, 1024]) { const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: wide, height: 900 });
    await pg.goto(DIST); await pg.waitForFunction(() => window.spin2vp2 && window.editor && window.editor.buf && window.spin2project);
    await pg.evaluate(async src => { await window.spin2project.openFile({ name: 'bbf.spin2' }, new TextEncoder().encode(src), { asTop: true }); }, BB); await pg.waitForTimeout(300);
    await pg.evaluate(() => document.getElementById('vp2-breadboard').click()); await pg.waitForFunction(() => window.spin2breadboard && spin2breadboard.hits && spin2breadboard.hits.length > 3, null, { timeout: 20000 }).catch(() => {}); await pg.waitForTimeout(600);
    const ids = await pg.evaluate(() => { const r = document.querySelector('.bb-view canvas').getBoundingClientRect(), v = document.querySelector('.bb-view').getBoundingClientRect(); return spin2breadboard.hits.filter(h => h.kind === 'part' && r.left + h.x + h.w <= Math.min(innerWidth, v.right) - 2).map(h => h.id); }), out = [];      // (the parts whose column is in view: on a narrow page the picture scrolls sideways)
    const openAt = async (id, how, dx, y) => { const h = await pg.evaluate(id => { const cv = document.querySelector('.bb-view canvas'), r = cv.getBoundingClientRect(), col = spin2breadboard.hits.find(h => h.id === id && h.kind === 'part'), own = spin2breadboard.hits.filter(h => h.id === id && h.kind !== 'part').pop(); return col && { top: r.top, L: r.left + col.x, R: r.left + col.x + col.w, ownTop: own ? r.top + own.y : r.top }; }, id); if (!h) return null;
      const px = h.L + dx, py = h.top + y; if (how === 'right') await pg.mouse.click(px, py, { button: 'right' }); else await pg.mouse.dblclick(px, py); await pg.waitForTimeout(300);
      const f = await pg.evaluate(() => { const f = document.querySelector('.bb-props'); if (!f) return null; const r = f.getBoundingClientRect(); return { head: f.querySelector('.bb-props-head').textContent, l: r.left, t: r.top, r: r.right, b: r.bottom, in: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight }; });
      await pg.evaluate(() => { const f = document.querySelector('.bb-props .no'); if (f) f.click(); }); await pg.waitForTimeout(150); return { id, how, px, py, h, f }; };
    for (const id of ids.filter((x, i) => i === 0 || /^(M|Q)\d/.test(x) || i === ids.length - 1)) { const a = await openAt(id, 'right', 30, 60), b = await openAt(id, 'dbl', 55, 190); out.push({ id, a, b }); }
    const ok = o => o.a && o.b && o.a.f && o.b.f && o.a.f.in && Math.abs(o.a.f.l - o.b.f.l) < 1 && Math.abs(o.a.f.t - o.b.f.t) < 1 && (o.a.f.l >= o.a.h.R + 4 || o.a.f.r <= o.a.h.L - 4) && (Math.abs(o.a.f.l - (o.a.h.R + 6)) < 1.5 || Math.abs(o.a.f.r - (o.a.h.L - 6)) < 1.5) && (Math.abs(o.a.f.t - Math.max(4, o.a.h.ownTop)) < 1.5 || o.a.f.b >= innerHeightOf(wide) - 10);
    function innerHeightOf() { return 900; }
    check(`an editing field at its value, THE BREADBOARD'S PART FIELDS on a page ${wide} wide: a part's fields stand BESIDE ITS COLUMN of the picture (6 px from it: at its right, or at its left where the page has no room), their top at the part's own drawing - the same place by a right click and by a double click at another spot of the part (they stood at the pointer), wholly on the page, and never over the part they change; the first part, the transistor and the last part`,
      out.length >= 2 && out.every(ok), out.map(o => ({ id: o.id, col: o.a && [o.a.h.L, o.a.h.R, o.a.h.ownTop], right: o.a && o.a.f && [o.a.f.l, o.a.f.t, o.a.f.r, o.a.f.b], dbl: o.b && o.b.f && [o.b.f.l, o.b.f.t] })));
    await pg.close(); }
  check('an editing field over its value: no page errors', errs.length === 0, errs);
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0, n = 0;
  await module.exports(ctx, 'file://' + path.resolve(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, detail) => { n++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '\n     ' + JSON.stringify(detail).slice(0, 2400))); if (!ok) bad++; });
  console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
