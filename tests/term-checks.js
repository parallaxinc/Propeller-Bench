// (v230) The Terminal's text in the page, piece by piece (DebugDisplays.TermView in src/debugwin.js; flush() in
// src/download.js). Until v229 every frame in which text came gave the element ALL the text: with 320,000 characters
// there the page's thread was full (the QuickStart, 1 Dec 2026). Now only the open block is written. These checks hold
// what must not change - the text in the page is the text that came, a copy of it has no line ends of the page's own,
// backspaces, the front leaving past 400,000 characters, the view staying where the person scrolled it - and what must:
// a frame's cost with the Terminal full.
// Called from run.js; also alone: node tests/term-checks.js
const path = require('path');
module.exports = async function termChecks(ctx, DIST, check) {
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.addInitScript({ path: path.join(__dirname, 'fake-p2.js') });
  await page.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {}
    // what the page's own frame callbacks take (the Terminal's flush is one: its script and the layout it asks for)
    const raf = window.requestAnimationFrame.bind(window); window.__rafMs = [];
    window.requestAnimationFrame = f => raf(t => { const t0 = performance.now(); f(t); if (!f.mine) window.__rafMs.push(performance.now() - t0); }); });
  await page.goto(DIST); await page.waitForFunction(() => window.editor && window.spin2download);
  await page.evaluate(() => spin2build.setView('terminal'));
  const r = await page.evaluate(async () => {
    const out = document.getElementById('term-out'), res = {};
    const feed = s => { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); for (const f of spin2serial.listeners) f(u); };
    const frame = () => new Promise(r => { const w = () => setTimeout(r, 0); w.mine = true; requestAnimationFrame(w); });
    const atBottom = () => out.scrollTop + out.clientHeight >= out.scrollHeight - 4;
    document.getElementById('term-clear').click();
    // 1. the text in the page is the text that came, whatever the pieces it came in
    let want = '', n = 0;
    for (let k = 0; k < 250; k++) { let s = ''; const m = 1 + (k * 7) % 40; for (let i = 0; i < m; i++) s += 'line ' + (++n) + ' ' + 'x'.repeat((n * 13) % 90) + '\r\n'; s += 'part'; feed(s); want += s.replace(/\r\n/g, '\n'); if (k % 9 === 0) await frame(); feed(' ' + k + '\n'); want += ' ' + k + '\n'; }
    feed('end'); want += 'end';
    await frame(); await frame();
    res.same = { ok: out.textContent === want && spin2download.text === want, len: want.length, blocks: out.childNodes.length, bottom: atBottom() };
    // 2. a copy of all of it is the text; and of a stretch across two blocks
    const sel = getSelection(); sel.selectAllChildren(out); res.copy = sel.toString() === want;
    if (out.childNodes.length > 1 && out.childNodes[1].firstChild) { const a = out.childNodes[0].firstChild, z = out.childNodes[1].firstChild, rg = document.createRange(); rg.setStart(a, a.length - 20); rg.setEnd(z, 15); sel.removeAllRanges(); sel.addRange(rg);
      const at = out.childNodes[0].textContent.length; res.copyAcross = sel.toString() === want.slice(at - 20, at + 15); sel.removeAllRanges(); }
    // 3. backspaces: within a line, never over a line's end, across two frames
    feed('\nabc\b\bX\n'); want += '\naX\n'; feed('\b\bq'); want += 'q'; await frame(); feed('\b\b\bzz\n'); want = want.slice(0, -1) + 'zz\n'; await frame(); await frame();
    res.backspace = out.textContent === want;
    // 4. past 400,000 characters the front goes; what is left is the end of what came, from a line's start; textStart says how much went
    const start0 = spin2download.textStart;
    while (want.length < 900000) { let s = ''; for (let i = 0; i < 300; i++) s += 'n=' + (++n) + '\r\n'; feed(s); want += s.replace(/\r\n/g, '\n'); await frame(); }
    await frame(); await frame();
    { const t = out.textContent; res.trim = { len: t.length, isEnd: want.endsWith(t), lineStart: want[want.length - t.length - 1] === '\n', blocks: out.childNodes.length, gone: spin2download.textStart - start0, goneRight: spin2download.textStart - start0 === want.length - t.length, api: spin2download.text === t, bottom: atBottom() }; }
    // 5. THE COST OF A FRAME WITH THE TERMINAL FULL: a line a frame, 200 frames
    window.__rafMs.length = 0;
    for (let i = 0; i < 200; i++) { feed('n=' + (++n) + '\r\n'); await frame(); }
    { const a = window.__rafMs.slice().sort((x, y) => x - y); res.cost = { frames: a.length, median: +a[a.length >> 1].toFixed(2), p95: +a[Math.floor(a.length * 0.95)].toFixed(2), chars: out.textContent.length, bottom: atBottom() }; }
    // 6. scrolled up, the view stays where it is while text comes; back at the bottom it follows again
    //    (the line at the top of the view is the same line after - also when the front has gone meanwhile, which moves every line up)
    const topLine = () => { const b = out.getBoundingClientRect(), c = document.caretRangeFromPoint(b.left + 30, b.top + 12); if (!c || c.startContainer.nodeType !== 3) return null; const t = c.startContainer.data, i = c.startOffset; return t.slice(t.lastIndexOf('\n', i - 1) + 1, (t.indexOf('\n', i) + 1 || t.length + 1) - 1); };
    out.scrollTop = out.scrollHeight * 0.6; await frame(); await frame(); const line0 = topLine(), gone0 = spin2download.textStart;
    for (let k = 0; k < 400 && (k < 20 || spin2download.textStart === gone0); k++) { let s = ''; for (let i = 0; i < 40; i++) s += 'more ' + k + '.' + i + '\r\n'; feed(s); await frame(); }
    await frame();
    res.scrolledUp = { line0, line1: topLine(), frontWent: spin2download.textStart - gone0, notBottom: !atBottom() };
    out.scrollTop = out.scrollHeight; await frame(); for (let k = 0; k < 5; k++) { feed('again ' + k + '\r\n'); await frame(); } res.follows = atBottom() && /again 4\n$/.test(out.textContent);
    // 7. a line with no end: cut into blocks, all of it there
    document.getElementById('term-clear').click(); let big = ''; for (let k = 0; k < 50; k++) { const s = '.'.repeat(1000); feed(s); big += s; if (k % 5 === 0) await frame(); }
    await frame(); await frame();
    res.noEnd = { same: out.textContent === big, blocks: out.childNodes.length };
    // 8. somebody empties the element: the next text brings all of it back (as it always did)
    out.textContent = ''; feed('!\n'); await frame(); await frame(); res.rewritten = out.textContent === big + '!\n';
    // 9. Clear
    document.getElementById('term-clear').click(); res.cleared = out.textContent === '' && spin2download.text === ''; feed('after\n'); await frame(); await frame(); res.afterClear = out.textContent;
    return res;
  });
  check('Terminal: the text in the page is the text that came - 280,000 characters in pieces of every size, held in blocks of whole lines, the view at its end', r.same.ok && r.same.blocks > 20 && r.same.bottom, r.same);
  check('Terminal: a copy of all of it is the text, and a copy across two blocks has no line end of the page\'s own', r.copy && r.copyAcross, { copy: r.copy, across: r.copyAcross });
  check('Terminal: a backspace rubs out within its line, in the frame it comes in or a later one', r.backspace, r.backspace);
  check('Terminal: past 400,000 characters the oldest go - what is left is the end of what came, from a line\'s start, and textStart counts what went', r.trim.isEnd && r.trim.lineStart && r.trim.len > 250000 && r.trim.len <= 400000 && r.trim.goneRight && r.trim.api && r.trim.bottom, r.trim);
  check('Terminal: WITH 400,000 CHARACTERS IN IT a frame in which a line comes costs under 5 ms (v229: 65 ms - all the text written again at every frame)', r.cost.chars > 250000 && r.cost.median < 5 && r.cost.p95 < 15 && r.cost.bottom, r.cost);
  check('Terminal: scrolled up, the line at the top of the view stays there while text comes - and while the oldest 100,000 characters go; put back at the end the view follows again', !!r.scrolledUp.line0 && r.scrolledUp.line1 === r.scrolledUp.line0 && r.scrolledUp.frontWent > 0 && r.scrolledUp.notBottom && r.follows, { ...r.scrolledUp, follows: r.follows });
  check('Terminal: 50,000 characters with no line end are all there (cut into blocks); an element emptied from outside is written whole again; Clear empties it', r.noEnd.same && r.noEnd.blocks > 1 && r.rewritten && r.cleared && r.afterClear === 'after\n', { noEnd: r.noEnd, rewritten: r.rewritten, cleared: r.cleared, after: r.afterClear });
  check('Terminal: no page errors', !errs.length, errs);
  await page.close();
};
if (require.main === module) (async () => {
  let pass = 0, fail = 0;
  const check = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 700)); } else pass++; };
  const { chromium } = require('playwright'); const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } catch (err) { console.log(err); fail++; }
  await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
