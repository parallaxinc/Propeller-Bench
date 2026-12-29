// (v264-pre4) THE FOUR PANES UNDER THE CONTROL ROW, on both Virtual chips. Chip, 27 / 28 Dec 2026: "Instead of Details, wouldn't Pins and Terminal buttons
// suffice ... Then, we need the Messages, Listing"; "all 4 should be showable"; "There needs to be draggable dividers in this area"; "Fixed homes are fine.
// Remember the detach box for the terminal window"; and of Pause / Continue: "they could become one button with a changing face ... sized for the longer
// word Continue, so it can change faces without moving anything to its right".
// Called from run.js; also alone.
const P2 = `CON _clkfreq = 20_000_000
VAR long total
PUB go() | i
  repeat
    total++
    pintoggle(56)
    waitms(20)
`;
const P1 = `CON _clkmode = xtal1 + pll16x
    _xinfreq = 5_000_000
VAR long total
PUB go
  dira[16]~~
  repeat
    total++
    !outa[16]
    waitcnt(clkfreq / 50 + cnt)
`;
module.exports = async function panesChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: 1366, height: 768 });
  await pg.addInitScript(() => { try { if (!sessionStorage.getItem('panes.t')) { sessionStorage.setItem('panes.t', '1'); for (const k of ['spin2.panes', 'spin2.split.left', 'spin2.split.right', 'spin2.bph', 'spin2.details']) localStorage.removeItem(k); } } catch {} });
  const ready = () => pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2build && window.spin2panes);
  await pg.goto(DIST); await ready();
  const w = ms => pg.waitForTimeout(ms);
  const geo = () => pg.evaluate(() => { const o = {}; for (const n of ['pins', 'term', 'msgs', 'list']) { const e = document.getElementById('pane-' + n), r = e.getBoundingClientRect(), b = document.getElementById('pane-b-' + n);
      o[n] = e.offsetWidth ? { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), pop: !!e.querySelector(':scope > .bp-pane-head .pop-btn, :scope > .vp2-main .bp-pane-head .pop-btn') } : null; o[n + 'On'] = b.getAttribute('aria-pressed') === 'true'; o[n + 'Lit'] = getComputedStyle(b).backgroundColor; }
    const p = document.getElementById('buildpanel'), row = document.getElementById('ctl-row'); o.panel = p.offsetHeight; o.row = row.offsetHeight; o.kind = document.getElementById('pane-term').dataset.term;
    o.tabs = document.querySelector('#buildpanel > .bp-head').offsetHeight; o.details = !!document.getElementById('ctl-details'); o.btnRight = Math.round(document.querySelector('#ctl-row .ctl-panes').getBoundingClientRect().right - row.getBoundingClientRect().right); return o; });
  for (const [chip, src, name] of [['P2', P2, 'panes.spin2'], ['P1', P1, 'panes.spin']]) {
    await pg.evaluate(() => { for (const n of ['pins', 'term']) spin2panes.show(n, true); for (const n of ['msgs', 'list']) spin2panes.show(n, false); });
    await pg.evaluate(async ([s, n]) => { spin2project.openFile({ name: n }, new TextEncoder().encode(s), { asTop: true }); await new Promise(r => setTimeout(r, 400)); await spin2vp2.simulate(); }, [src, name]); await w(1500);
    const a = await geo();
    check(`the panes (${chip}) - PINS AND THE TERMINAL ARE THE TWO SHOWN AT FIRST, side by side under the row: Pins at the left, the Terminal at the right; the tabs' row and Details are gone, the four buttons end the row's second line`,
      !!a.pins && !!a.term && !a.msgs && !a.list && a.pins.x < a.term.x && Math.abs(a.pins.y - a.term.y) < 3 && a.tabs === 0 && !a.details && a.pinsOn && a.termOn && !a.msgsOn && !a.listOn && Math.abs(a.btnRight) < 14, JSON.stringify(a));
    check(`the panes (${chip}) - A BUTTON THAT IS ON IS BLUE (as Values), one that is off is not; the Terminal pane holds the Virtual chip's terminal while its run lives`,
      a.pinsLit === 'rgb(45, 74, 115)' && a.termLit === 'rgb(45, 74, 115)' && a.msgsLit !== 'rgb(45, 74, 115)' && a.kind === 'virtual', JSON.stringify([a.pinsLit, a.msgsLit, a.kind]));
    await pg.click('#pane-b-msgs'); await pg.click('#pane-b-list'); await w(300); const f = await geo();
    check(`the panes (${chip}) - ALL FOUR ARE SHOWABLE, EACH IN ITS HOME: Messages under the pins, the Listing under the Terminal; the panel does not grow`,
      !!f.pins && !!f.term && !!f.msgs && !!f.list && Math.abs(f.msgs.x - f.pins.x) < 3 && f.msgs.y > f.pins.y + f.pins.h - 2 && Math.abs(f.list.x - f.term.x) < 3 && f.list.y > f.term.y + f.term.h - 2 && f.panel === a.panel, JSON.stringify(f));
    check(`the panes (${chip}) - EVERY PANE HAS ITS DETACH BUTTON in its head`, f.pins.pop && f.term.pop && f.msgs.pop && f.list.pop, JSON.stringify([f.pins.pop, f.term.pop, f.msgs.pop, f.list.pop]));
    // the three dividers
    const drag = async (sel, dx, dy) => { const r = await pg.evaluate(s => { const e = document.querySelector(s).getBoundingClientRect(); return [e.left + e.width / 2, e.top + e.height / 2]; }, sel); await pg.mouse.move(r[0], r[1]); await pg.mouse.down(); await pg.mouse.move(r[0] + dx / 2, r[1] + dy / 2, { steps: 3 }); await pg.mouse.move(r[0] + dx, r[1] + dy, { steps: 3 }); await pg.mouse.up(); await w(200); };
    await drag('#split-left', 0, -40); const d1 = await geo(); await drag('#split-right', 0, 30); const d2 = await geo(); await drag('.vp2-body > .side-grip', -80, 0); const d3 = await geo();
    check(`the panes (${chip}) - THREE DIVIDERS ARE DRAGGED: the left column's (Messages taller by what it was dragged), the right column's, and the one between the columns`,
      Math.abs((d1.msgs.h - f.msgs.h) - 40) < 6 && d1.list.h === f.list.h && Math.abs((f.list.h - d2.list.h) - 30) < 6 && Math.abs((d3.term.w - d2.term.w) - 80) < 8, JSON.stringify([f.msgs.h, d1.msgs.h, f.list.h, d2.list.h, d2.term.w, d3.term.w]));
    await pg.dblclick('#split-left'); await pg.dblclick('#split-right'); await pg.evaluate(() => spin2grips && spin2grips.vp2 && spin2grips.vp2.set(0)).catch(() => {}); await w(200);
    // one of a column, an empty column, none
    await pg.click('#pane-b-term'); await w(200); const t = await geo();
    check(`the panes (${chip}) - A PANE ALONE IN ITS COLUMN TAKES THE COLUMN'S HEIGHT (the Terminal put away: the Listing is as high as the two were)`, !t.term && !!t.list && Math.abs(t.list.h - (f.term.h + f.list.h)) < 10 && t.list.y === a.term.y, JSON.stringify([t.list, f.term, f.list]));
    await pg.click('#pane-b-list'); await w(200); const e = await geo();
    check(`the panes (${chip}) - AN EMPTY COLUMN GIVES ITS WIDTH TO THE OTHER`, !e.term && !e.list && e.pins.w > a.pins.w + a.term.w - 30, JSON.stringify([e.pins, a.pins.w, a.term.w]));
    await pg.click('#pane-b-pins'); await pg.click('#pane-b-msgs'); await w(300); const z = await geo();
    check(`the panes (${chip}) - NONE SHOWN LEAVES THE ROW ALONE: the panel is as high as the control row, the run goes on`, !z.pins && !z.msgs && z.panel <= z.row + 8 && await pg.evaluate(() => !!(spin2vp2.state && spin2vp2.state.running)), JSON.stringify([z.panel, z.row]));
    await pg.click('#pane-b-pins'); await pg.click('#pane-b-term'); await w(300);
    // one button for Pause and Continue
    const face = () => pg.evaluate(() => { const v = e => e.offsetWidth > 0, r = document.getElementById('vp2-run'), c = document.getElementById('vp2-continue'), o = document.getElementById('vp2-over'), s = v(r) ? r : c; return { both: v(r) && v(c), text: s.textContent.trim(), x: Math.round(s.getBoundingClientRect().left), w: Math.round(s.getBoundingClientRect().width), over: Math.round(o.getBoundingClientRect().left) }; });
    const run = await face(); await pg.click('#vp2-run'); await pg.waitForFunction(() => spin2vp2.debug, null, { timeout: 15000 }).catch(() => {}); await w(300); const stop = await face();
    await pg.keyboard.press('F5'); await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.running, null, { timeout: 8000 }).catch(() => {}); await w(300); const again = await face();
    check(`the panes (${chip}) - ONE BUTTON FOR Pause AND Continue: it reads Pause while the chip runs and Continue while it is stopped, in the same place, as wide as "Continue" - nothing at its right moves`,
      !run.both && !stop.both && run.text === 'Pause' && stop.text === 'Continue' && again.text === 'Pause' && run.x === stop.x && run.w === stop.w && run.w >= 70 && run.over === stop.over && again.over === run.over, JSON.stringify([run, stop, again]));
    // a compile that fails shows Messages; the clean one after it puts them away again; one opened by hand stays
    const bad = src.replace('total++', 'totl++');
    await pg.evaluate(s => editor.setText(s), bad); await w(200); await pg.keyboard.press('F8'); await pg.waitForFunction(() => document.getElementById('pane-msgs').offsetWidth > 0, null, { timeout: 15000 }).catch(() => {}); await w(300); const er = await geo();
    const said = await pg.evaluate(() => document.getElementById('bp-msgs').textContent);
    await pg.evaluate(s => editor.setText(s), src); await w(200); await pg.keyboard.press('F8'); await pg.waitForFunction(() => document.getElementById('pane-msgs').offsetWidth === 0, null, { timeout: 15000 }).catch(() => {}); await w(300); const ok = await geo();
    check(`the panes (${chip}) - A COMPILE THAT FAILS SHOWS Messages BY ITSELF, with the error in it; the compile that comes clean puts them away again (the app opened them, nobody touched the button)`, !!er.msgs && er.msgsOn && /error/i.test(said) && !ok.msgs && !ok.msgsOn, JSON.stringify([!!er.msgs, said.slice(0, 60), !!ok.msgs]));
    await pg.click('#pane-b-msgs'); await w(200); await pg.keyboard.press('F8'); await w(2500); const kept = await geo();
    check(`the panes (${chip}) - Messages OPENED BY HAND STAY through a clean compile`, !!kept.msgs && kept.msgsOn, JSON.stringify(kept.msgsOn));
    await pg.click('#pane-b-msgs'); await pg.click('#pane-b-list'); await w(400);
    const lst = await pg.evaluate(() => ({ n: document.getElementById('bp-list').textContent.length, save: !!document.getElementById('list-savebin') && !document.getElementById('list-savebin').disabled && document.getElementById('list-savebin').offsetWidth > 0, old: document.getElementById('bp-savebin').offsetWidth }));
    check(`the panes (${chip}) - THE LISTING PANE HAS THE BUILD'S LISTING, and Save .bin in its heading (the tabs' row's one is not shown)`, lst.n > 200 && lst.save && lst.old === 0, JSON.stringify(lst));
    await pg.click('#pane-b-list'); await w(200);
    await pg.evaluate(() => { const b = document.getElementById('tb-vstop') || [...document.querySelectorAll('#topbar button')].find(x => /Stop/.test(x.textContent)); if (spin2vp2.stop) spin2vp2.stop(); else if (b) b.click(); }); await w(500);
  }
  // kept over a reload
  await pg.evaluate(() => { spin2panes.show('list', true); spin2panes.show('term', false); }); await w(200); const stored = await pg.evaluate(() => localStorage.getItem('spin2.panes')); await pg.reload(); await ready(); await w(300);
  const kept = await pg.evaluate(() => ({ ...spin2panes.state, ls: localStorage.getItem('spin2.panes') }));      // (the suite's pages begin with an empty store: there the store was read before the reload)
  check('the panes - WHAT IS SHOWN IS THE SAME TOMORROW: the four are kept (spin2.panes) and read at the start', stored === '{"pins":true,"term":false,"msgs":false,"list":true}' && (kept.ls === null || (kept.pins && !kept.term && !kept.msgs && kept.list)), JSON.stringify([stored, kept]));
  await pg.evaluate(() => { spin2panes.show('list', false); spin2panes.show('term', true); });
  check('the panes - no page error', !errs.length, errs.join(' | ').slice(0, 300));
  await pg.close();
};
if (require.main === module) (async () => { const { chromium } = require('playwright'); const path = require('path'); const b = await chromium.launch(); const ctx = await b.newContext(); let bad = 0;
  await module.exports(ctx, 'file://' + path.resolve(process.argv[2] || path.join(__dirname, '..', 'dist', 'p2-bench.html')), (n, ok, d) => { if (!ok) bad++; console.log((ok ? '  ✓ ' : '  ✗ ') + n + (ok ? '' : '\n      ' + d)); });
  await b.close(); process.exit(bad ? 1 : 0); })();
