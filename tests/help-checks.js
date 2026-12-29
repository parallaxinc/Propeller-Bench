// v243, Getting Started (src/help.js): the guide built into the app - the "?" on the top bar, F1 (on no word in the
// editor; on a word F1 is still the Knowledge Base), Shift+F1. Its "Show me" links ring real controls: THIS UNIT FAILS
// WHEN ONE NAMES A CONTROL THAT IS GONE, which is what keeps the guide true to the app. Called from run.js; also alone.
module.exports = async function helpChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.spin2help && window.editor && window.PropellerBench); await pg.waitForTimeout(600);
  const auto = await pg.evaluate(() => spin2help.isOpen);                     // (a driven page: it does not open by itself)
  await pg.click('#tb-help');
  const win = await pg.evaluate(() => { const e = document.getElementById('gs-win'), r = e.getBoundingClientRect(); return { open: !e.hidden, topics: e.querySelectorAll('.gs-t').length, h: e.querySelector('.gs-page h2').textContent, steps: e.querySelectorAll('.gs-step').length, on: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, dock: !!e.querySelector('.dock-btn') }; });
  const missing = () => pg.evaluate(() => spin2help.topics.flatMap((t, i) => t.steps.filter(s => Array.isArray(s) && s[1]).map(s => ({ topic: i + 1, sel: s[1], found: !!spin2help.find(s[1]), when: !!s[2] }))).filter(r => !r.found));
  const idle = await missing();
  // a Show me: the ring is round the control; a second click takes it away
  await pg.click('.gs-page .gs-show');
  const ring = await pg.evaluate(() => { const r = document.querySelector('.gs-ring'), b = document.querySelector('#tbg-virtual .tb-sim'); if (!r || !b) return null; const a = r.getBoundingClientRect(), c = b.getBoundingClientRect(); return { round: a.left < c.left && a.right > c.right && a.top < c.top && a.bottom > c.bottom, text: document.querySelector('.gs-page .gs-show').textContent }; });
  await pg.click('.gs-page .gs-show'); const ringOff = await pg.evaluate(() => !document.querySelector('.gs-ring'));
  // one whose control is not on the screen says when it will be
  const hid = await pg.evaluate(() => { const a = [...document.querySelectorAll('.gs-page .gs-show')][1]; a.click(); return { text: a.textContent, ring: !!document.querySelector('.gs-ring') }; });
  // a program running on the Virtual P2: every Show me finds its control
  await pg.click('#tbg-virtual .tb-sim'); await pg.waitForFunction(() => document.getElementById('vp2-pins') && document.getElementById('vp2-pins').getClientRects().length, null, { timeout: 15000 }); await pg.waitForTimeout(300);
  const running = await missing();
  // Next / Back, the list, the tick
  await pg.click('.gs-next'); const t2 = await pg.evaluate(() => [document.querySelector('.gs-page h2').textContent, document.querySelector('.gs-t.sel').textContent]);
  await pg.click('.gs-t[data-i="11"]'); const last = await pg.evaluate(() => [document.querySelector('.gs-page h2').textContent, document.querySelector('.gs-next').disabled]);
  // (v250-pre3; he: "my phone screen gets clogged up with the getting started guide") not by itself on a narrow screen
  { const vp = pg.viewportSize(); const wide = await pg.evaluate(() => spin2help.opensByItself()); await pg.setViewportSize({ width: 390, height: 800 }); await pg.waitForTimeout(150);
    const narrow = await pg.evaluate(() => { const by = spin2help.opensByItself(); spin2help.open(0); const r = document.getElementById('gs-win').getBoundingClientRect(); return { by, left: r.left, right: r.right, w: innerWidth }; });
    await pg.setViewportSize(vp); await pg.waitForTimeout(150);
    check('Getting Started does not open by itself on a narrow screen (a phone, under 700 px across) - it does on a wide one - and opened there with the ? it fits across the screen', wide === true && narrow.by === false && narrow.left >= 0 && narrow.right <= narrow.w + 1, { wide, narrow }); }
  await pg.click('.gs-auto'); const kept = await pg.evaluate(() => JSON.parse(localStorage.getItem('spin2.help')));
  // the keys
  await pg.evaluate(() => spin2help.close()); await pg.keyboard.press('Shift+F1'); const shiftF1 = await pg.evaluate(() => spin2help.isOpen); await pg.keyboard.press('Escape'); const esc = await pg.evaluate(() => !spin2help.isOpen);
  await pg.click('#editor', { position: { x: 120, y: 40 } }); await pg.keyboard.press('Control+End'); await pg.keyboard.press('F1'); await pg.waitForTimeout(200);
  const noWord = await pg.evaluate(() => ({ help: spin2help.isOpen, kb: !!document.querySelector('#kb-win:not([hidden])') }));
  await pg.evaluate(() => spin2help.close()); await pg.keyboard.press('Control+Home'); await pg.keyboard.press('ArrowRight'); await pg.keyboard.press('F1'); await pg.waitForTimeout(400);
  const word = await pg.evaluate(() => ({ help: spin2help.isOpen, kb: !!document.querySelector('#kb-win:not([hidden])') }));
  // VIRTUAL put away: the guide stays (it is no instrument of the virtual chip)
  await pg.evaluate(() => { spin2kb.close(); spin2help.open(1); document.body.classList.add('virt-away'); });
  const away = await pg.evaluate(() => document.getElementById('gs-win').getClientRects().length > 0); await pg.evaluate(() => document.body.classList.remove('virt-away'));
  check('Getting Started: the ? on the top bar opens a window on the page with its twelve topics, the first one\'s steps, a dock button; a driven page does not get it by itself; every "Show me" names a control that is there once a program runs on the Virtual P2, and one that is not there before says when it will be; a Show me rings its control and a second click takes the ring away; Next, the list and the tick work; Shift+F1 opens it and Escape closes it; F1 in the editor is this guide on no word and the Knowledge Base on a word; it stays when VIRTUAL is put away',
    !auto && win.open && win.topics === 12 && win.h === 'Run your first program' && win.steps === 5 && win.on && win.dock && idle.every(r => r.when) && idle.length > 0 && running.length === 0
    && ring && ring.round && /Showing/.test(ring.text) && ringOff && !hid.ring && /once a program runs/.test(hid.text)
    && t2[0] === 'The top bar: Virtual and Real' && /The top bar/.test(t2[1]) && last[0] === 'Tell us what you think' && last[1] === true && kept && kept.auto === false
    && shiftF1 && esc && noWord.help && !noWord.kb && !word.help && word.kb && away && !errs.length,
    { auto, win, idle: idle.filter(r => !r.when), running, ring, ringOff, hid, t2, last, kept, shiftF1, esc, noWord, word, away, errs });
  // v243: the app's icon is the Propeller hat - in the page itself (a data: URL: the app is one file), as an SVG and as a PNG
  const icon = await pg.evaluate(async () => { const l = [...document.querySelectorAll('head link[rel="icon"]')].map(e => ({ type: e.type, sizes: e.getAttribute('sizes'), data: e.href.startsWith('data:' + e.type + ';base64,'), len: e.href.length }));
    const svg = document.querySelector('head link[rel="icon"][type="image/svg+xml"]'); const img = new Image(); const ok = await new Promise(r => { img.onload = () => r(img.naturalWidth > 0); img.onerror = () => r(false); img.src = svg ? svg.href : ''; });
    const txt = svg ? atob(svg.href.split(',')[1]) : ''; return { l, ok, paths: (txt.match(/<path/g) || []).length, safe: !/<script|<image|href=/i.test(txt) }; });
  check('the app\'s icon: the page names the Propeller hat as its icon, inside the file - a PNG and an SVG that loads as a picture, with nothing in it but shapes',
    icon.l.length === 2 && icon.l.every(x => x.data && x.len > 2000) && icon.l[0].type === 'image/png' && icon.l[1].type === 'image/svg+xml' && icon.l[1].sizes === 'any' && icon.ok && icon.paths >= 6 && icon.safe, icon);
  // v243: the Parallax logo at the top left is a link to parallax.com's Propeller page, in a new tab (the app is not left)
  const link = await pg.evaluate(() => { const a = document.querySelector('#toolbar .brand a.brand-link'), i = a && a.querySelector('img.brand-logo'); return a ? { href: a.href, target: a.target, rel: a.rel, img: !!i && i.getBoundingClientRect().width > 40, title: a.title } : null; });
  const [tab] = await Promise.all([ctx.waitForEvent('page', { timeout: 5000 }).catch(() => null), pg.click('#toolbar .brand a.brand-link')]);
  const went = tab ? tab.url() : null; if (tab) await tab.close();
  check('the Parallax logo is a link: a click opens the Propeller page at parallax.com (/pages/propeller, his choice) in a new tab and the app stays where it is',
    link && link.href === 'https://www.parallax.com/pages/propeller' && link.target === '_blank' && /noopener/.test(link.rel) && link.img && !!tab && /^(https:\/\/www\.parallax\.com\/pages\/propeller|about:blank|chrome-error:)/.test(went) && /p2-bench/.test(pg.url()), { link, went, here: pg.url() });
  // v243: the hat at the top left; Comment is a face with no box round it, and a click on the face still opens the comment box;
  // the bar is one line at a 1500-wide window
  const bar = await pg.evaluate(() => { const h = document.querySelector('#toolbar .brand-hat'), c = document.getElementById('tb-comment'), cs = getComputedStyle(c), i = c.querySelector('img'), hr = h && h.getBoundingClientRect(), lg = document.querySelector('#toolbar .brand-logo').getBoundingClientRect();
    return { hat: !!h && h.src.startsWith('data:image/svg+xml') && h.naturalWidth > 0 && hr.width >= 28 && hr.left < lg.left, noBox: cs.borderTopWidth === '0px' && /rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor), face: !!i && i.naturalWidth > 0 && i.getBoundingClientRect().width >= 24, name: c.getAttribute('aria-label'), tip: /^Comment/.test(c.title), help: (() => { const b = document.getElementById('tb-help'), s = getComputedStyle(b), g = b.querySelector('img'); return s.borderTopWidth === '0px' && !!g && g.naturalWidth > 0 && Math.abs(g.getBoundingClientRect().width - i.getBoundingClientRect().width) < 1 && b.getAttribute('aria-label') === 'Getting Started'; })() }; });
  const r = await pg.locator('#tb-comment').boundingBox(); await pg.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
  const box = await pg.evaluate(() => { const b = document.querySelector('.ui-comment'); const ok = !!b && b.getClientRects().length > 0; if (b) { const x = b.querySelector('button.x, .x, button[title="Close"]'); if (x) x.click(); else b.remove(); } return ok; });
  await pg.setViewportSize({ width: 1500, height: 800 }); await pg.waitForTimeout(150);
  const oneLine = await pg.evaluate(() => { const t = document.getElementById('toolbar'), ys = [...t.children].filter(e => e.offsetParent !== null && e.getBoundingClientRect().width > 0).map(e => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; }); return { h: t.getBoundingClientRect().height, spread: Math.max(...ys) - Math.min(...ys) }; });
  await pg.setViewportSize({ width: 1200, height: 800 });
  check('the top bar: the Propeller hat is at its left, before the Parallax logo; Comment is a face in a speech bubble with no box round it, named Comment, and a click on the face opens the comment box; the help button is a picture of the same size (a green ball with a ?), no box either; at a 1500-wide window the bar is one line',
    bar.hat && bar.noBox && bar.face && bar.name === 'Comment' && bar.tip && bar.help && box && oneLine.spread < 12 && oneLine.h < 56, { bar, box, oneLine });
  await pg.close();
};
if (require.main === module) (async () => {
  const path = require('path');
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1200, height: 800 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2600))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
