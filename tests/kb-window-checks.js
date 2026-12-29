// v219: the Knowledge Base window (Chip, 25 Nov 2026: "Can they be searched within the app or is it intended that only
// AI would read them?" - "yes, build that"): src/kbwin.js - a person searches and reads the P2 and P1 Knowledge Bases
// that are packed into the page, with the assistant's own loader and ranking. Called from run.js; also alone.
const path = require('path');
module.exports = async function kbWindowChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} });      // (v223) a fresh editor: in the suite the page before this one can still be writing its tabs (a .spin program) as this one loads, and the window then opened on the P1's Knowledge Base - the suite failed here once
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2kb && window.PropellerBench && window.spin2assistant);
  const e = (fn, arg) => pg.evaluate(fn, arg);
  const st = () => e(() => ({ ...spin2kb.state, n: document.querySelector('#kb-win .kb-n').textContent, list: document.querySelector('#kb-win .kb-list').innerText.replace(/\s+/g, ' '), head: document.querySelector('#kb-win .kb-path').innerText, text: document.querySelector('#kb-win .kb-text').innerText,
    marks: document.querySelectorAll('#kb-win .kb-text mark').length, links: [...document.querySelectorAll('#kb-win .kb-text a')].map(a => a.dataset.path), back: !document.querySelector('#kb-win .kb-back').disabled, focus: document.activeElement && document.activeElement.className }));
  const type = async q => { await pg.fill('#kb-win .kb-q', q); await pg.waitForFunction(q => spin2kb.state.query === q && (q ? /page|nothing/.test(document.querySelector('#kb-win .kb-n').textContent) : /pages/.test(document.querySelector('#kb-win .kb-n').textContent)), q, { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(250); };
  // the button; nothing typed: the sections of the chip in hand
  const btn = await e(() => { const b = document.getElementById('tb-kb'); return { shown: getComputedStyle(b).display !== 'none', text: b.getAttribute('aria-label'), title: b.title }; });
  await pg.click('#tb-kb'); await pg.waitForFunction(() => spin2kb.state.pages && spin2kb.state.pages.p2 > 100 && /pages/.test(document.querySelector('#kb-win .kb-n').textContent), null, { timeout: 30000 }).catch(() => {});
  const a = await st();
  check('Knowledge Base window: the toolbar has "Knowledge Base" beside Assistant; it opens a window with the search box in focus, the P2\'s chosen for a .spin2 program, and - nothing typed - the Knowledge Base\'s sections with their page counts (language/pasm2, language/spin2, architecture/smart-pins, hardware ...); both packs are read: over 1,100 P2 pages and nearly 300 P1 pages, this app\'s own among them',
    btn.shown && btn.text === 'Knowledge Base' && /Ctrl\+Shift\+K/.test(btn.title) && a.open && a.chip === 'p2' && /kb-q/.test(a.focus) && a.pages.p2 > 1100 && a.pages.p1 > 290 && /P2 KNOWLEDGE BASE/i.test(a.list) && /language\/pasm2 \d{3}/.test(a.list) && /language\/spin2 \d{3}/.test(a.list) && /architecture\/smart-pins \d+/.test(a.list) && /P2: [\d,]+ pages/.test(a.n), { btn, a: { ...a, list: a.list.slice(0, 300), text: '' } });
  // a search, as typed; Enter opens the first; the page with its words marked and its links
  await type('waitxmt'); const b0 = await st();
  await pg.keyboard.press('Enter'); await pg.waitForFunction(() => spin2kb.state.shown, null, { timeout: 5000 }).catch(() => {}); await pg.waitForTimeout(150);
  const b = await st();
  check('Knowledge Base window, a search: "waitxmt" lists the pages as it is typed, WAITXMT\'s own first (by title, with its path and the place the word was found), then the others that speak of it (the silicon findings, POLLXMT, XCONT ...); Enter opens the first - its text with the YAML keys, the word marked, and the page it names as a link',
    /\d+ pages/.test(b0.n) && b0.results.length >= 5 && b0.results[0].path === 'language/pasm2/waitxmt.yaml' && b0.results[0].title === 'WAITXMT' && b0.results.some(r => /silicon-findings/.test(r.path)) && b0.results.some(r => r.title === 'POLLXMT') && !b0.shown
    && b.shown && b.shown.path === 'language/pasm2/waitxmt.yaml' && /^WAITXMT · P2 Knowledge Base · language\/pasm2\/waitxmt\.yaml · [\d,]+ characters/.test(b.head) && /syntax: WAITXMT \{WC\|WZ\|WCZ\}/.test(b.text) && b.marks >= 5 && b.links.includes('language/pasm2/concepts/instruction_encoding_key.yaml') && !b.back, { n: b0.n, res: b0.results.slice(0, 6), head: b.head, marks: b.marks, links: b.links, back: b.back });
  // a link, then Back
  await pg.click('#kb-win .kb-text a[data-path="language/pasm2/concepts/instruction_encoding_key.yaml"]'); await pg.waitForTimeout(200); const c = await st();
  await pg.click('#kb-win .kb-back'); await pg.waitForTimeout(200); const c2 = await st();
  check('Knowledge Base window, links: a click on a page\'s name inside a page opens that page; Back returns to the one before', c.shown.path === 'language/pasm2/concepts/instruction_encoding_key.yaml' && c.back && c.text.length > 200 && c2.shown.path === 'language/pasm2/waitxmt.yaml', { c: c.shown, c2: c2.shown });
  // several words; the P1's; both
  await type('smart pin pwm sawtooth'); const d = await st();
  await e(() => { const s = document.querySelector('#kb-win .kb-chip'); s.value = 'p1'; s.dispatchEvent(new Event('change', { bubbles: true })); }); await type('waitvid'); const f = await st();
  await e(() => { const s = document.querySelector('#kb-win .kb-chip'); s.value = 'both'; s.dispatchEvent(new Event('change', { bubbles: true })); }); await type('pll'); const g = await st();
  await type('zzqqxx'); const h = await st();
  check('Knowledge Base window, the chips: several words find the pages with all of them first ("smart pin pwm sawtooth": a PWM smart pin page leads); the list beside the box turns to the P1\'s - "waitvid" gives its PASM instruction and its Spin command - and "both" gives one list ("pll") with each result marked P1 or P2; a word no page has says so',
    d.results.length >= 5 && /pwm/i.test(d.results[0].path + d.results[0].title) && f.chip === 'p1' && f.results.slice(0, 3).some(r => r.path === 'pasm/instructions/waitvid.yaml') && f.results.slice(0, 3).some(r => r.path === 'spin/commands/waitvid.yaml') && f.results.every(r => r.chip === 'p1')
    && g.results.some(r => r.chip === 'p1') && g.results.some(r => r.chip === 'p2') && /P1 /.test(g.list) && /P2 /.test(g.list) && h.results.length === 0 && /nothing found/.test(h.n) && /No page has that word/.test(h.list), { d: d.results.slice(0, 3), f: f.results.slice(0, 4), g: g.results.slice(0, 6).map(r => r.chip + ' ' + r.path), h: h.n });
  // browsing: a section, a page of it
  await e(() => { const s = document.querySelector('#kb-win .kb-chip'); s.value = 'p1'; s.dispatchEvent(new Event('change', { bubbles: true })); }); await type('');
  await pg.click('#kb-win .kb-sec[data-sec="registers"]'); await pg.waitForTimeout(200); const i1 = await st();
  await pg.click('#kb-win .kb-r[data-path="registers/ctra.yaml"]'); await pg.waitForTimeout(200); const i2 = await st();
  check('Knowledge Base window, browsing: with nothing typed a click on a section (the P1\'s "registers") lists its pages by title, and a click on one (CTRA) shows it', /P1 · registers/i.test(i1.list) && /registers\/ctra\.yaml/.test(i1.list) && /the sections/.test(i1.list) && i2.shown.path === 'registers/ctra.yaml' && /P1 Knowledge Base · registers\/ctra\.yaml/.test(i2.head) && i2.text.length > 300, { list: i1.list.slice(0, 200), head: i2.head });
  // Escape closes; F1 in the editor looks up the word at the cursor, in the Knowledge Base of the chip in hand
  await pg.keyboard.press('Escape'); const closed = await e(() => spin2kb.isOpen);
  await e(() => { PropellerBench.open('f1.spin', 'PUB main\n  waitcnt(clkfreq + cnt)\n', { top: true, replace: true }); editor.setCursor ? editor.setCursor({ line: 1, ch: 5 }) : (editor.sel = { anchor: { line: 1, ch: 5 }, head: { line: 1, ch: 5 } }); editor.focus(); });
  await pg.keyboard.press('F1'); await pg.waitForFunction(() => spin2kb.isOpen && spin2kb.state.shown && spin2kb.state.query === 'waitcnt', null, { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(200);
  const k = await st();
  await pg.keyboard.press('Escape');
  const sr = await e(() => spin2kb.search('rdlong', 'p2'));
  check('Knowledge Base window, from the editor: Escape closes it; F1 with the cursor on "waitcnt" in a .spin program opens it on the P1\'s Knowledge Base with that word searched and WAITCNT\'s page shown; spin2kb.search gives the same ranking to a script (RDLONG\'s page first for "rdlong")',
    closed === false && k.open && k.chip === 'p1' && k.query === 'waitcnt' && /waitcnt/.test(k.shown.path) && /waitcnt/i.test(k.text) && sr[0].path === 'language/pasm2/rdlong.yaml', { closed, k: { chip: k.chip, query: k.query, shown: k.shown }, sr: sr.slice(0, 3) });
  check('Knowledge Base window: no page errors', !errs.length, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  let pass = 0, fail = 0;
  const check = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 2600)); } else pass++; };
  const { chromium } = require('playwright'); const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } catch (err) { console.log(err); fail++; }
  await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
