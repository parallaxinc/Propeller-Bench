// (v259-pre8) THE CALL PATH: a strip over the code that says who called the method the cog is stopped in, back to its first (src/callpath.js).
// rogloh's idea (forum #689, 21 Dec 2026), Chip: "Yes! This is a great idea. We need context." On both Virtual chips here; on a real P1 in
// p1-solve-real-checks.js. Called from run.js; also alone: node tests/callpath-checks.js
const path = require('path');
const T = `CON _clkfreq = 200_000_000
OBJ video : "cp_video"
VAR long total
PUB go() | t
  t := 5
  repeat t from 3 to 4
    draw(t)
  total := fact(4)
  deep(30)
  cogrun()
  repeat
PRI draw(n) | x
  x := n * 10
  video.line(x, n)
PRI fact(n) : r
  if n < 2
    return bottom()
  return n * fact(n - 1)
PRI bottom() : r
  r := 1
PRI deep(n)
  if n
    odd(n - 1)
  else
    bottom()
PRI odd(n)
  deep(n)
PRI cogrun()
  cogspin(NEWCOG, video.line(1, 2), @stk)
DAT
stk long 0[60]
`, V = `VAR long last
PUB line(x, y) | i
  repeat i from 0 to 1
    plot(x + i, y)
PUB plot(x, y)
  last := x << 8 + y
`;
module.exports = async function callPathChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: 1400, height: 860 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && window.spin2build && window.spin2calls);
  await pg.evaluate(() => { window.__noPit = true; const f = document.getElementById('vp2-fly'); if (f.checked) f.click(); });
  const look = () => pg.evaluate(() => { const el = document.getElementById('callpath'); return { on: !el.hidden, run: el.classList.contains('run'), says: [...el.querySelectorAll('.cpath-row > b, .cpath-m, .cpath-p')].map(b => b.innerText.replace(/\s+/g, '')).join(' > '), lit: [...el.querySelectorAll('.cpath-m.on')].map(b => b.innerText.replace(/\s+/g, '')).join(),
    file: spin2project.active && spin2project.active.name, line: editor.debugLine == null ? null : editor.debugLine + 1, blue: !!editor.debugCaller, over: el.querySelector('.cpath-row').scrollWidth - el.querySelector('.cpath-row').clientWidth }; });
  const value = (line, w) => pg.evaluate(async ([l, w]) => { const t = editor.buf.lines[l - 1], s = t.search(new RegExp('\\b' + w + '\\b')), r = await editor.debugValue(l - 1, w, { kind: 'localVar', s, e: s + w.length, ch: s }); return r && r.title; }, [line, w]);
  const at = async (file, line) => { await pg.evaluate(async ([f, l]) => { const d = () => spin2project.docs.find(x => x.name === f); if (!d()) return; spin2project.activate(d()); editor.breakpoints.clear(); editor.toggleBreakpoint(l - 1); }, [file, line]); };
  const run = async () => { const q = await pg.evaluate(() => { const s = spin2vp2.debug; document.getElementById('vp2-run').click(); return s && s.clock; }); await pg.waitForFunction(q => spin2vp2.debug && spin2vp2.debug.clock !== q && !spin2vp2.state.running, q, { timeout: 20000 }).catch(() => {}); await pg.waitForTimeout(120); return look(); };
  const pick = async txt => { await pg.evaluate(t => { const b = [...document.querySelectorAll('.cpath-m')].find(b => b.innerText.replace(/\s+/g, '').startsWith(t)); if (b) b.click(); }, txt); await pg.waitForTimeout(120); return look(); };
  const clear = () => pg.evaluate(() => { for (const d of spin2project.docs) { spin2project.activate(d); editor.breakpoints.clear(); editor._fire('breakpoints'); } });
  for (const chip of ['p2', 'p1']) {
    const ext = chip === 'p2' ? '.spin2' : '.spin', name = chip === 'p2' ? 'the Virtual P2' : 'the Virtual P1', top = 'cp_top' + ext, vid = 'cp_video' + ext;
    const t = chip === 'p2' ? T : T.replace('CON _clkfreq = 200_000_000', 'CON _clkmode = xtal1 + pll16x, _xinfreq = 5_000_000').replace('cogspin(NEWCOG, video.line(1, 2), @stk)', 'bottom').replace(/\(\)/g, ''), v = V;
    await pg.evaluate(async ([top, t, vid, v]) => { await spin2vp2.stop(); PropellerBench.open(vid, v, { replace: true }); PropellerBench.open(top, t, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); }, [top, t, vid, v]);
    const y0 = await pg.evaluate(() => { const r = document.getElementById('editor').getBoundingClientRect(); return Math.round(r.top); });
    await clear(); await at(vid, 6); await pg.evaluate(() => spin2vp2.simulate({})); await pg.waitForFunction(() => spin2vp2.debug, null, { timeout: 20000 }).catch(() => {}); await pg.waitForTimeout(300);
    const s1 = await look();
    check(name + ': stopped in a method of an object, the strip has the whole way there - the cog, each method with the line its call is made from, an object\'s method by the name it is called through', s1.on && s1.says === 'cog0 > go:7 > draw:14 > video.line:4 > video.plot:6' && s1.lit === 'video.plot:6' && !s1.blue, s1);
    const c1 = await pick('draw'), x1 = await value(13, 'x'), n1 = await value(13, 'n'), c2 = await pick('video.line'), xl = await value(2, 'x'), c3 = await pick('go'), tt = await value(6, 't'), back = await pick('video.plot'), xp = await value(6, 'x');
    check(name + ': a caller pressed shows its line, in blue, in its own file, and the names there have that call\'s values; the last name brings the stop back',
      c1.file === top && c1.line === 14 && c1.blue && c1.lit === 'draw:14' && /x = 30\b/.test(x1) && /n = 3\b/.test(n1) && c2.file === vid && c2.line === 4 && /x = 30\b/.test(xl) && c3.line === 7 && /t = 3\b/.test(tt) && back.file === vid && back.line === 6 && !back.blue && /x = 30\b/.test(xp), { c1, x1, n1, c2, xl, c3, tt, back, xp });
    // a step keeps the strip where it is: the code does not move
    const ys = await pg.evaluate(async () => { const el = document.getElementById('callpath'), ed0 = document.getElementById('editor'); const Y = new Set(), t = setInterval(() => Y.add(el.hidden + ':' + Math.round(ed0.getBoundingClientRect().top)), 5); for (let i = 0; i < 4; i++) { document.getElementById('vp2-step').click(); await new Promise(r => setTimeout(r, 200)); } clearInterval(t); return [...Y]; });
    await clear(); await at(top, 20); const r1 = await run(); const f1 = await pick('fact'), v1 = await value(18, 'n'), f2 = await pick('fact'), v2 = await value(18, 'n'), f3 = await pick('fact'), v3 = await value(15, 'n');
    check(name + ': steps leave the strip and the code where they are', ys.length === 1 && /^false:/.test(ys[0]) && +ys[0].split(':')[1] === y0 + 28, { ys, y0 });
    check(name + ': a method calling itself is one name with a count; pressed again and again it goes back through its calls, each with its own values', /^cog0 > go:8 > fact×?\d?/.test(r1.says) && /bottom:20$/.test(r1.says) && /n = 1\b/.test(v1) && /n = 2\b/.test(v2) && /n = 3\b/.test(v3), { r1, f1, v1, f2, v2, f3, v3 });
    const d1 = await run(), pop = await pg.evaluate(async () => { const b = document.querySelector('.cpath-dots'); if (!b) return null; b.click(); const n = document.querySelectorAll('.cpath-pop .cpath-m').length; document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); return { n, t: b.innerText, first: document.querySelector('.cpath-row .cpath-m').innerText.replace(/\s+/g, '') }; });
    check(name + ': 60 calls deep the first and the last names stay and the rest are behind "...", which lists them', d1.over <= 1 && pop && pop.n > 30 && pop.first === 'go:9' && /bottom:20$/.test(d1.says), { d1, pop });
    if (process.env.SHOT) await pg.screenshot({ path: `/tmp/cp_${chip}_deep.png` });
    await pg.evaluate(() => spin2vp2.stop()); const e1 = await look();
    check(name + ': the run stopped, the strip goes and the code is where it was', !e1.on && await pg.evaluate(() => Math.round(document.getElementById('editor').getBoundingClientRect().top)) === y0, e1);
  }
  // (v259-pre9; Chip: "What will this do with method pointers on the P2?")
  await pg.evaluate(async ([t, v]) => { PropellerBench.open('mp_dev.spin2', v, { replace: true }); PropellerBench.open('mp_top.spin2', t, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); }, [`CON _clkfreq = 200_000_000
OBJ dev[2] : "mp_dev"
VAR long hook, table[2]
PUB go() | p, x
  hook := @local
  table[0] := @dev[0].twice
  table[1] := @dev[1].twice
  x := hook(5):1
  x := table[1](6):1
  x := apply(@dev[1].twice, 7)
  x := apply(@local, 8)
  send := @out
  send(9)
  send("a", "b")
  repeat
PRI apply(m, v) : r
  r := m(v):1
PRI local(n) : r
  r := n + 1
PRI out(c)
  hook := c
`, `VAR long last
PUB twice(n) : r
  r := inner(n) * 2
PRI inner(n) : r
  last := n
  r := n
`]);
  await clear(); await pg.evaluate(() => { for (const [n, ls] of [['mp_dev.spin2', [5]], ['mp_top.spin2', [19, 21]]]) { spin2project.activate(spin2project.docs.find(d => d.name === n)); for (const l of ls) editor.toggleBreakpoint(l - 1); } }); await pg.evaluate(() => spin2vp2.simulate({})); await pg.waitForFunction(() => spin2vp2.debug, null, { timeout: 20000 }).catch(() => {}); await pg.waitForTimeout(200);
  const mp = [(await look()).says]; for (let i = 0; i < 6; i++) mp.push((await run()).says);
  check('the Virtual P2, methods called through pointers - in a variable, a table, passed to another method - and SEND, one value and several bytes: the path is as for any call', JSON.stringify(mp) === JSON.stringify(['cog0 > go:8 > local:19', 'cog0 > go:9 > dev[1].twice:3 > dev[1].inner:5', 'cog0 > go:10 > apply:17 > dev[1].twice:3 > dev[1].inner:5', 'cog0 > go:11 > apply:17 > local:19', 'cog0 > go:13 > out:21', 'cog0 > go:14 > out:21', 'cog0 > go:14 > out:21']), mp);
  // ("There is a RECV, too.")
  await pg.evaluate(async ([t, v]) => { await spin2vp2.stop(); PropellerBench.open('rc_dev.spin2', v, { replace: true }); PropellerBench.open('rc_top.spin2', t, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); }, [`CON _clkfreq = 200_000_000
OBJ io : "rc_dev"
VAR long n
PUB go() | x
  recv := @src
  send := @out
  x := recv()
  x := recv() + recv() * 2
  io.echo()
  io.name(string("ok"))
  repeat
PRI src() : c
  c := "0" + n++
PRI out(c)
  n += c & 0
`, `PUB echo() | c
  c := recv()
  send(c)
  send(recv(), "x", recv())
PUB name(p) | c
  repeat while c := byte[p++]
    send(c)
`]);
  await clear(); await pg.evaluate(() => { spin2project.activate(spin2project.docs.find(d => d.name === 'rc_top.spin2')); for (const l of [13, 15]) editor.toggleBreakpoint(l - 1); }); await pg.evaluate(() => spin2vp2.simulate({})); await pg.waitForFunction(() => spin2vp2.debug, null, { timeout: 20000 }).catch(() => {}); await pg.waitForTimeout(200);
  const rc = [(await look()).says]; for (let i = 0; i < 11; i++) rc.push((await run()).says);
  const E4 = w => 'cog0 > go:9 > io.echo:4 > ' + w;
  check('the Virtual P2, RECV and SEND, in the top program and from an object that inherits both: each call of the two methods has the line that asked for it', JSON.stringify(rc) === JSON.stringify(['cog0 > go:7 > src:13', 'cog0 > go:8 > src:13', 'cog0 > go:8 > src:13', 'cog0 > go:9 > io.echo:2 > src:13', 'cog0 > go:9 > io.echo:3 > out:15', E4('src:13'), E4('out:15'), E4('out:15'), E4('src:13'), E4('out:15'), 'cog0 > go:10 > io.name:7 > out:15', 'cog0 > go:10 > io.name:7 > out:15']), rc);
  // ("There are also LongVariable() methods.")
  await pg.evaluate(async ([t, v]) => { await spin2vp2.stop(); PropellerBench.open('lv_dev.spin2', v, { replace: true }); PropellerBench.open('lv_top.spin2', t, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); }, [`{Spin2_v45}
CON _clkfreq = 200_000_000
  struct sDev(long id, long poll)
OBJ io : "lv_dev"
VAR long hook, table[4]
  sDev d
  long stk[60]
PUB go() | f, x, p
  f := @m
  x := f(1):1
  dl := @io.get
  x := dl(2):1
  table[3] := @m
  p := @table[3]
  x := long[p](3):1
  x := long[@table][3](4):1
  pr0 := @m
  x := pr0(5):1
  d.poll := @m
  x := d.poll(6):1
  x := f(f(7):1):1 + dl(8):1
  hook := @loop1
  cogspin(1, hook(9), @stk)
  repeat
PRI m(n) : r
  r := n
PRI loop1(n)
  repeat 2
    n := m(n)
DAT
dl long 0
`, `PUB get(n) : r
  r := n
`]);
  await clear(); await pg.evaluate(() => { for (const [n, l] of [['lv_dev.spin2', 2], ['lv_top.spin2', 26]]) { spin2project.activate(spin2project.docs.find(d => d.name === n)); editor.toggleBreakpoint(l - 1); } }); await pg.evaluate(() => spin2vp2.simulate({})); await pg.waitForFunction(() => spin2vp2.debug, null, { timeout: 20000 }).catch(() => {}); await pg.waitForTimeout(200);
  const lv = [(await look()).says]; for (let i = 0; i < 10; i++) lv.push((await run()).says);
  check('the Virtual P2, methods called through a long of any kind - a local, DAT, long[p](), long[@table][3](), a register, a structure\'s member, one in another\'s argument, a cog started through one', JSON.stringify(lv) === JSON.stringify([...[10, '12io', 15, 16, 18, 20, 21, 21, '21io'].map(l => 'cog0 > go:' + parseInt(l) + ' > ' + (/io/.test(l) ? 'io.get:2' : 'm:26')), 'cog1 > loop1:29 > m:26', 'cog1 > loop1:29 > m:26']), lv);
  // (v259-pre14; Chip, of dev[1].twice instead of dev[].twice: "Yes, we should have this")
  for (const chip of ['p2', 'p1']) { const p2 = chip === 'p2', ext = p2 ? '.spin2' : '.spin', o = p2 ? '()' : '', clk = p2 ? 'CON _clkfreq = 200_000_000\n' : 'CON _clkmode = xtal1 + pll16x, _xinfreq = 5_000_000\n';
    const top = clk + `CON N = 2\nOBJ one : "wh_dev"\n  drv[N] : "wh_dev"\n  box : "wh_box"\n  last[3] : "wh_dev"\nPUB go${o} | i, p\n  i := 1\n  drv[i].hit(1)\n  one.hit(2)\n  last[i + 1].hit(3)\n  box.work(4)\n` + (p2 ? `  p := @last[1].hit\n  p(5)\n  drv[0].pass(p)\n  p := box.deep()\n  p(6)\n` : '') + `  repeat\n`, dev = `VAR long k\nPUB hit(n)\n  k := n\n` + (p2 ? `PUB pass(q)\n  q(7)\n` : ''), box = `OBJ kid[2] : "wh_dev"\nVAR long z\nPUB work(n)\n  kid[n - 3].hit(n)\n` + (p2 ? `PUB deep() : r\n  r := @kid[1].hit\n` : '');
    await pg.evaluate(async ([ext, t, d, b]) => { await spin2vp2.stop(); PropellerBench.open('wh_dev' + ext, d, { replace: true }); PropellerBench.open('wh_box' + ext, b, { replace: true }); PropellerBench.open('wh_top' + ext, t, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); }, [ext, top, dev, box]);
    await clear(); await at('wh_dev' + ext, 3); await pg.evaluate(() => spin2vp2.simulate({})); await pg.waitForFunction(() => spin2vp2.debug, null, { timeout: 20000 }).catch(() => {}); await pg.waitForTimeout(200);
    const S = [(await look()).says]; for (let i = 0; i < (p2 ? 6 : 3); i++) S.push((await run()).says);
    const want = ['cog0 > go:9 > drv[1].hit:3', 'cog0 > go:10 > one.hit:3', 'cog0 > go:11 > last[2].hit:3', 'cog0 > go:12 > box.work:4 > kid[1].hit:3', ...(p2 ? ['cog0 > go:14 > last[1].hit:3', 'cog0 > go:15 > drv[0].pass:5 > last[1].hit:3', 'cog0 > go:17 > box.kid[1].hit:3'] : [])];
    check(`${p2 ? 'the Virtual P2' : 'the Virtual P1'}, which one of an array of objects: drv[i] has its number, two names and an array of the same object are told apart${p2 ? ', and so is one reached by a pointer - from another of the same kind, and one inside another object' : ''}`, JSON.stringify(S) === JSON.stringify(want), S); }
  check('no errors in the page', !errs.length, errs); await pg.close();
};
if (require.main === module) (async () => { const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let f = 0;
  await module.exports(ctx, 'file://' + path.resolve(__dirname, '..', 'dist', 'p2-bench.html'), (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '\n   ' + JSON.stringify(d).slice(0, 1700))); if (!ok) f++; }); await b.close(); process.exit(f ? 1 : 0); })();
