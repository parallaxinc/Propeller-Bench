// (v264-pre7) THE KNOWLEDGE BASE'S OPENING PAGE: "Guides worth reading". Chip, 28 Dec 2026, of the XBYTE guide: "should be somewhat prominent, I think";
// of the two pictures: "They look good. Go with B, please." The page pane, empty when the window opens, shows the guides as cards (src/kbwin.js FEATURED);
// a click opens one; they are shown while no page is, and the list's first row brings them back. Called from run.js; also alone.
module.exports = async function kbHomeChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: 1366, height: 900 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2kb);
  await pg.click('#tb-kb'); await pg.waitForSelector('.kb-win .kb-sec', { timeout: 20000 }); await pg.waitForTimeout(400);
  const look = () => pg.evaluate(() => { const w = document.querySelector('.kb-win'), v = e => !!e && e.getClientRects().length > 0, h = w.querySelector('.kb-home');
    return { home: v(h), head: h.querySelector('.kb-fh') ? h.querySelector('.kb-fh').textContent : '', cards: [...h.querySelectorAll('.kb-card')].filter(v).map(c => [c.querySelector('b').textContent, c.dataset.path, c.title, c.tabIndex, c.querySelector('span').textContent.length]),
      tipHome: v(h.querySelector('.kb-tip')), tipList: v(w.querySelector('.kb-list > .kb-tip')), link: v(w.querySelector('.kb-homelink')), first: (w.querySelector('.kb-list').firstElementChild || {}).textContent, path: w.querySelector('.kb-path').textContent.slice(0, 60), text: v(w.querySelector('.kb-text')), inPane: h.parentNode.classList.contains('kb-page') }; });
  const a = await look();
  check('Knowledge Base, the opening page (P2): "Guides worth reading" stands on the page pane as two cards - Building on XBYTE (guides/xbyte-engine-design.md) first, Never wait (guides/never-wait-task-polling.md) second - each a title, one sentence and its page, a stop of Tab whose hover names the page; the search tip is under them (once: not in the list too); the list of sections is as it was, with "Guides worth reading" as its first row',
    a.home && a.inPane && a.head === 'Guides worth reading' && a.cards.length === 2 && a.cards[0][0] === 'Building on XBYTE' && a.cards[0][1] === 'guides/xbyte-engine-design.md' && a.cards[1][0] === 'Never wait' && a.cards[1][1] === 'guides/never-wait-task-polling.md' && a.cards.every(c => c[2] === 'Open ' + c[1] && c[3] === 0 && c[4] > 40) && a.tipHome && !a.tipList && a.link && a.first === 'Guides worth reading' && !a.text, a);
  await pg.click('.kb-win .kb-card >> nth=0'); await pg.waitForTimeout(400); const b = await look();
  check('Knowledge Base, the opening page: a click on the first card opens the XBYTE guide - its page shows, the cards go', !b.home && b.text && /^xbyte engine design · P2 Knowledge Base · guides\/xbyte-engin/.test(b.path), b);
  await pg.click('.kb-win .kb-homelink'); await pg.waitForTimeout(300); const c = await look(); await pg.focus('.kb-win .kb-card >> nth=1'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(400); const d = await look();
  check('Knowledge Base, the opening page: the list\'s first row brings the cards back; Enter on the second card opens the never-wait guide', c.home && c.cards.length === 2 && !d.home && /^never wait task polling · P2 Knowledge Base · guides\/never-w/.test(d.path), { c: c.home, d: d.path });
  await pg.fill('.kb-win .kb-q', 'smart pin'); await pg.waitForTimeout(500); const e = await look(); await pg.click('.kb-win .kb-homelink').catch(() => {}); await pg.fill('.kb-win .kb-q', ''); await pg.waitForTimeout(500); const f = await look();
  check('Knowledge Base, the opening page: while a search is typed the cards are not shown (the page read stays); with the search cleared the page read is still there, and the list\'s first row is there again', !e.home && e.text && !f.home && f.text && f.link, { e: [e.home, e.text], f: [f.home, f.text, f.link] });
  await pg.selectOption('.kb-win .kb-chip', 'p1'); await pg.waitForTimeout(600); await pg.evaluate(() => { const l = document.querySelector('.kb-win .kb-homelink'); if (l) l.click(); }); const g = await look();
  check('Knowledge Base, the opening page (P1): the two guides are about the P2 alone - the P1\'s list has no "Guides worth reading" row and shows no card; no error on the page', !g.link && g.cards.length === 0 && !errs.length, { g: [g.link, g.cards.length], errs });
  await pg.close();
};
if (require.main === module) (async () => { const { chromium } = require('playwright'); const path = require('path'); const b = await chromium.launch(); const ctx = await b.newContext(); let bad = 0;
  await module.exports(ctx, 'file://' + path.resolve(process.argv[2] || path.join(__dirname, '..', 'dist', 'p2-bench.html')), (n, ok, d) => { if (!ok) bad++; console.log((ok ? '  ✓ ' : '  ✗ ') + n.slice(0, 160) + (ok ? '' : '\n      ' + JSON.stringify(d))); });
  await b.close(); process.exit(bad ? 1 : 0); })();
