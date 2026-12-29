// (v259-pre15) THE APP MAP (src/appmap.js): View > App map - every object, its file and its methods at the left of the code, read from the text; a click goes
// there; at a stop the call path is tinted, the method shown has the band, each cog's number is on the method it is in. Both Virtual chips here; a real P1 in
// p1-solve-real-checks.js. Called from run.js; also alone: node tests/appmap-checks.js
const path = require('path');
const T2 = `CON _clkfreq = 200_000_000
  KIDS = 2
OBJ
  pad : "am_leaf"
  unit[KIDS] : "am_dev"      ' two of them
{ OBJ no : "am_no"
PUB nor_this() }
VAR long total, stk[64], stk2[64]
PUB go()
  cogspin(NEWCOG, unit[1].work(1), @stk)
  cogspin(NEWCOG, idle(), @stk2)
  coginit(NEWCOG, @blinker, 0)
  waitms(1)
  unit[0].work(3)
  repeat
PRI idle()
  repeat
    total++
PRI unused(a) : r
  r := a
DAT
        org
blinker drvnot #56
        waitx ##1000
        jmp #blinker
DAT
msg     byte "abc"
`, D = `OBJ leaf : "am_leaf"
VAR long n
PUB work(k)
  n := k
  repeat
    leaf.beat(k)
`, L2 = `VAR long last
PUB beat(k) | i
  if k == 3
    last := 0
  repeat i from 1 to 5
    last += k
`;
const T1 = T2.replace('_clkfreq = 200_000_000', '_clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000').replace('cogspin(NEWCOG, unit[1].work(1), @stk)', 'unit[1].start').replace('cogspin(NEWCOG, idle(), @stk2)', 'cognew(idle, @stk2)').replace('coginit(NEWCOG, @blinker, 0)', 'cognew(@blinker, 0)').replace('waitms(1)', 'waitcnt(cnt + 200_000)')
  .replace(/blinker drvnot[\s\S]*$/, 'blinker xor outa, #1\n        jmp #blinker\nDAT\nmsg byte "abc"\n').replace(/\(\)/g, '');
const D1 = D.replace('VAR long n', 'VAR long n, stk[64]') + 'PUB start\n  cognew(work(1), @stk)\n';
module.exports = async function appMapChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: 1400, height: 900 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && window.spin2build && window.spin2map);
  await pg.evaluate(() => { window.__noPit = true; const f = document.getElementById('vp2-fly'); if (f.checked) f.click(); });
  const rows = () => pg.evaluate(() => spin2map.rows), brief = R => R.map(r => (r.object ? '  ' : '') + r.name + (r.object ? '' : '|' + r.file)).join('\n');
  const marks = async () => { const R = await rows(), nm = r => (r.object ? r.object + '.' : '') + r.name; return { path: R.filter(r => r.path).map(nm).join(' '), here: R.filter(r => r.here).map(nm).join(' '), cogs: R.filter(r => r.cogs).map(r => nm(r) + ':' + r.cogs).join(' ; '), band: await pg.evaluate(() => spin2map.bandY), at: R.filter(r => r.at).map(r => r.name).join(), num: R.filter(r => r.n).map(r => r.name + r.n).join(' ') }; };
  const press = (obj, name) => pg.evaluate(async ([o, n]) => { const R = spin2map.rows, i = R.findIndex(r => r.object === o && r.name === n); document.querySelectorAll('#appmap .am-list .am-n')[i].click(); await new Promise(r => setTimeout(r, 200)); const e = editor, l = e.sel.head.line; return { file: spin2project.active.name, line: l + 1, word: e.buf.lines[l], third: Math.round((e.tops[l] - e.scroller.scrollTop) / e.scroller.clientHeight * 100) / 100, foot: document.querySelector('.am-foot').textContent }; }, [obj, name]);
  const off = await pg.evaluate(() => ({ hidden: document.getElementById('appmap').hidden, b: (b => b.textContent + ': ' + (b.classList.contains('on') ? 'on' : 'off'))(document.getElementById('appmap-btn')), x: document.getElementById('editor').getBoundingClientRect().left }));
  await pg.click('#tbm-view .tb-menu-btn'); await pg.click('#appmap-btn'); await pg.keyboard.press('Escape');
  const on = await pg.evaluate(() => { const a = document.getElementById('appmap').getBoundingClientRect(), e = document.getElementById('editor').getBoundingClientRect(); return { w: a.width, gap: e.left - a.right, b: (b => b.textContent + ': ' + (b.classList.contains('on') ? 'on' : 'off'))(document.getElementById('appmap-btn')), kept: localStorage.getItem('spin2.appmap') }; });
  check('App map is off at first; its entry in the View menu puts it at the left of the code, and it is remembered', off.hidden && / off$/.test(off.b) && on.w === 210 && Math.abs(on.gap) < 1 && / on$/.test(on.b) && on.kept === '1', { off, on });
  for (const chip of ['p2', 'p1']) {
    const ext = chip === 'p2' ? '.spin2' : '.spin', who = chip === 'p2' ? 'the Virtual P2' : 'the Virtual P1', t = chip === 'p2' ? T2 : T1, d = chip === 'p2' ? D : D1;
    await pg.evaluate(async ([ext, t, d, l]) => { await spin2vp2.stop(); PropellerBench.open('am_leaf' + ext, l, { replace: true }); PropellerBench.open('am_dev' + ext, d, { replace: true }); PropellerBench.open('am_top' + ext, t, { top: true, replace: true }); await new Promise(r => setTimeout(r, 500)); }, [ext, t, d, chip === 'p2' ? L2 : L2.replace(/\(\)/g, '')]);
    const m1 = brief(await rows()), want = `am_top${ext}|am_top${ext}\n  go\n  idle\n  unused\npad|am_leaf${ext}\n  beat\nunit[2]|am_dev${ext}\n  work${chip === 'p1' ? '\n  start' : ''}\nleaf|am_leaf${ext}`;
    check(who + ': before any compile the map has every object in order, with its count, its file and its methods - an object of an object too; what is in a { } comment is not there; a file used again is folded', m1 === want, { m1, want });
    // while the person types
    const ty = await pg.evaluate(async () => { const P = spin2project, d = P.top, keep = d.buf.text; P.activate(d); const set = async t => { editor.setSelection({ line: 0, ch: 0 }, { line: editor.buf.lineCount - 1, ch: 1e6 }); editor.insertText ? editor.insertText(t) : editor.type(t); await new Promise(r => setTimeout(r, 450)); return spin2map.rows.map(r => r.name).join(' '); };
      const a = await set(keep + 'PUB fresh(((\n  x := := \n'), b = await set(keep.replace('PRI idle', '{ PRI idle')), c = await set(keep.replace(/pad : "am_leaf"/, 'pad : "am_le')), e = await set(keep.replace(/pad : "am_leaf"/, 'pad : "am_gone"')); const gone = [...document.querySelectorAll('#appmap .am-file')].map(x => x.textContent).filter(x => /not found/.test(x)).join(); const f = await set(keep); return { a, b, c, e, gone, f, same: d.buf.text === keep }; });
    check(who + ': it stays right while the program does not compile - a new method is there as it is typed, an open { or a file name half typed leaves the last good reading, a file that is not there is said to be missing', / fresh /.test(ty.a) && / idle /.test(ty.b) && ty.c.startsWith(ty.b.slice(0, 20)) && / pad beat /.test(' ' + ty.c) && /^not found: am_gone\.spin2?$/.test(ty.gone) && ty.f === m1.split('\n').map(x => x.trim().split('|')[0]).join(' ') && ty.same, ty);
    const g1 = await press('unit[2]', 'work'), g2 = await press('am_top' + ext, 'unused');
    check(who + ': a click on a method goes to its own line, in its own file, with the caret on its name', g1.file === 'am_dev' + ext && g1.line === 3 && /^PUB work/.test(g1.word) && g2.file === 'am_top' + ext && /^PRI unused/.test(g2.word), { g1, g2 });
    // (v260-pre2) the filter box and the calls pane
    { const top = 'am_top' + ext, fl = await pg.evaluate(async () => { spin2map.filter('ea'); const a = spin2map.rows.map(r => r.name).join(' '); spin2map.filter('zzz'); const n = document.querySelector('#appmap .am-none'), b = n ? n.textContent : ''; spin2map.filter(''); return { a, b, back: spin2map.rows.map(r => r.name).join(' ') }; });
      check(who + ': the filter box lists only what has the letters in its name - a method by its own, an object\'s by the object\'s, folded ones too - with the objects above them kept; nothing found is said; cleared, the map is as it was',
        fl.a === `${top} pad beat unit[2] leaf beat` && /Nothing here has .zzz. in its name/.test(fl.b) && fl.back === m1.split('\n').map(x => x.trim().split('|')[0]).join(' '), fl);
      const off0 = await pg.evaluate(() => spin2map.calls); await pg.click('#appmap .am-cb'); await press('unit[2]', 'work'); const c1 = await pg.evaluate(() => spin2map.calls);
      const c2 = await pg.evaluate(async () => { document.querySelector('#appmap .am-ce[data-rel="\u2192leaf.beat"]').click(); await new Promise(r => setTimeout(r, 300)); return { ...spin2map.calls, file: spin2project.active.name, word: editor.buf.lines[editor.sel.head.line] }; });
      await press(top, 'unused'); const c3 = await pg.evaluate(() => spin2map.calls); await pg.click('#appmap .am-cb'); const off1 = await pg.evaluate(() => ({ c: spin2map.calls, kept: localStorage.getItem('spin2.appmap.calls') }));
      check(who + ': the Calls button opens a pane under the list - the caret\'s method, what calls it and what it calls; one of them clicked goes there and the pane is then that method\'s; a method nothing calls says so; the button shuts it',
        off0 === null && c1 && c1.of === 'unit.work' && /^\u2190go (\u2190unit\.start )?\u2192leaf\.beat$/.test(c1.list) && c2.of === 'leaf.beat' && c2.list === '\u2190unit.work' && c2.file === 'am_leaf' + ext && /^PUB beat/.test(c2.word) && c3.of === 'unused' && c3.note === 'nothing calls it' && !c3.list && off1.c === null && off1.kept === '0', { off0, c1, c2, c3, off1 }); }
    // at a stop
    const stop = async (file, line) => { await pg.evaluate(async ([f, l]) => { for (const d of spin2project.docs) { spin2project.activate(d); editor.breakpoints.clear(); editor._fire('breakpoints'); } spin2project.activate(spin2project.docs.find(x => x.name === f)); editor.toggleBreakpoint(l - 1); if (!spin2vp2.debug) await spin2vp2.simulate({}); else document.getElementById('vp2-run').click(); }, [file, line]); await pg.waitForFunction(() => spin2vp2.debug && !spin2vp2.state.running, null, { timeout: 30000 }).catch(() => {}); await pg.waitForTimeout(400); };
    const y0 = (await rows()).length;      // (v260-pre1: the leaf under unit is folded - its file is the pad's too - and is NOT opened by hand here)
    await stop('am_leaf' + ext, 4); const s1 = await marks(), at1 = await pg.evaluate(() => ({ calls: spin2calls.path, cog: spin2vp2.debug && spin2vp2.debug.cog.id, status: spin2build.last && !spin2build.last.ok ? JSON.stringify(spin2build.last.rows).slice(0, 300) : '' }));
    if (process.env.SHOT) await pg.screenshot({ path: `/tmp/am_${chip}.png` });
    { const n = (await rows()).length, tw = await pg.evaluate(() => [...document.querySelectorAll('#appmap .am-tw')].filter(e => e.style.visibility !== 'hidden').map(e => e.textContent).join(''));
      check(who + ': a folded object on the call path of the cog shown opens by itself at the stop (v260-pre1)', n === y0 + 1 && !/▸/.test(tw), { n, y0, tw }); }
    const top = 'am_top' + ext;
    check(who + ': at a stop the methods on the call path are marked - in the leaf that is unit\'s, not in the pad\'s, though it is one file - the last one has the band, and every running cog\'s number is where it is, a PASM cog\'s on its object',
      s1.path === `${top}.go unit[2].work leaf.beat` && s1.here === 'leaf.beat' && at1.cog === 0 && new RegExp('^' + top.replace('.', '\\.') + ':cog 3 ; ' + top.replace('.', '\\.') + '\\.idle:cog 2 ; ').test(s1.cogs) && /(leaf\.beat:cogs 0, 1|unit\[2\]\.work:cog 1 ; leaf\.beat:cog 0)$/.test(s1.cogs), { s1, at1 });
    if (process.env.SHOT && chip === 'p1') { await pg.evaluate(() => spin2appTheme.set('light')); await pg.waitForTimeout(900); await pg.screenshot({ path: '/tmp/am_light.png' }); await pg.evaluate(() => spin2appTheme.set('dark')); }
    // (the design pass) the calls numbered in their order; the mouse over a method: who calls it, what it calls
    const hov = await pg.evaluate(async () => { const e = [...document.querySelectorAll('#appmap .am-m')].find(e => e.textContent.trim().startsWith('work')); e.dispatchEvent(new MouseEvent('mouseenter')); const o = { foot: spin2map.foot, rel: spin2map.rows.filter(r => r.rel).map(r => r.rel + r.name).join(' ') }; e.dispatchEvent(new MouseEvent('mouseleave')); o.after = spin2map.foot; o.left = spin2map.rows.filter(r => r.rel).length; return o; });
    check(who + ': the methods on the call path are numbered in the order of the calls; the mouse over a method marks who calls it (an arrow in) and what it calls (an arrow out) and names them under the list; the mouse gone, so are they',
      s1.num === 'go1 work2 beat3' && /^\u2190go (\u2190start )?\u2192beat$/.test(hov.rel.replace(/work\S* ?/, '')) && /^work\s+\u2190 go(, unit\.start)?\s+\u2192 leaf\.beat$/.test(hov.foot) && /methods$/.test(hov.after) && !hov.left, { num: s1.num, hov });
    const up = await (async () => { await pg.evaluate(() => spin2calls.pick(1)); await pg.waitForTimeout(150); const a = await marks(); await pg.evaluate(() => spin2calls.pick(0)); await pg.waitForTimeout(150); return { a, b: await marks() }; })();
    check(who + ': a caller picked in the call path moves the band to it, and back', up.a.here === 'unit[2].work' && up.a.path === s1.path && up.b.here === 'leaf.beat' && !!up.a.band && !!up.b.band && up.a.band !== up.b.band && up.b.band === s1.band, up);
    const br = await press(top, 'unused'), brm = await marks();
    check(who + ': at a stop a click on another method shows it and says that the cog has not moved', /^PRI unused/.test(br.word) && br.foot === 'Browsing unused - cog 0 has not moved' && brm.here === 'leaf.beat' && brm.at === 'unused', { br, brm });
    await pg.click('#appmap .am-cogs button[data-cog="2"]'); await pg.waitForTimeout(400); const c2 = await marks(), l2 = await pg.evaluate(() => ({ cog: spin2vp2.debug.cog.id, file: spin2project.active.name, line: editor.debugLine + 1, x: document.getElementById('editor').getBoundingClientRect().left }));
    check(who + ': a cog\'s number pressed shows that cog: its line in the code, its call path in the map', l2.cog === 2 && l2.file === top && c2.path === top + '.idle' && c2.here === top + '.idle' && c2.cogs === s1.cogs, { c2, l2 });
    await pg.click('#appmap .am-cogs button[data-cog="3"]'); await pg.waitForTimeout(400); const c3 = await marks();
    check(who + ': a PASM cog\'s number too: the band is on the object its code is in', c3.path === '' && c3.here === top, c3);
    await pg.evaluate(() => spin2vp2.stop()); await pg.waitForTimeout(200); const e1 = await marks();
    check(who + ': the run over, the marks are gone and the map stays', !e1.path && !e1.here && !e1.cogs && (await rows()).length === y0, { e1, y0 });
  }
  // the P2 with DEBUG in the program: the same places
  await pg.evaluate(async t => { const c = document.getElementById('bp-debug'); PropellerBench.open('am_top.spin2', t, { top: true, replace: true }); if (!c.checked) c.click(); spin2project.activate(spin2project.docs.find(x => x.name === 'am_leaf.spin2')); if (!editor.breakpoints.has(3)) editor.toggleBreakpoint(3); await spin2vp2.simulate({}); }, T2); await pg.waitForFunction(() => spin2vp2.debug && !spin2vp2.state.running, null, { timeout: 30000 }).catch(() => {}); await pg.waitForTimeout(400);
  { const m = await marks(); check('the P2 with DEBUG: the call path is on the right objects too', m.path === 'am_top.spin2.go unit[2].work leaf.beat' && m.here === 'leaf.beat', m); await pg.evaluate(() => { spin2vp2.stop(); document.getElementById('bp-debug').click(); }); }
  await pg.reload(); await pg.waitForFunction(() => window.spin2map && window.spin2project); await pg.waitForTimeout(300);
  check('it is there again after a reload; its x shuts it', await pg.evaluate(() => { const a = !document.getElementById('appmap').hidden; document.querySelector('#appmap .am-x').click(); return a && document.getElementById('appmap').hidden && localStorage.getItem('spin2.appmap') === '0'; }), null);
  check('no errors in the page', !errs.length, errs); await pg.close();
};
if (require.main === module) (async () => { const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let f = 0;
  await module.exports(ctx, 'file://' + path.resolve(__dirname, '..', 'dist', 'p2-bench.html'), (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok && !process.env.V ? '' : '\n   ' + JSON.stringify(d))); if (!ok) f++; }); await b.close(); process.exit(f ? 1 : 0); })();
