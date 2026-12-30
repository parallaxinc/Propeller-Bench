// (v259-pre6) SOLVE ON A REAL P1 (src/p1debug.js: solveCog, solvePlaces, nextCode), in Node: the whole debug interpreter, its kernel and the
// session over a serial wire on a simulated P1 (tools/p1debug/harness.js). Its traps stand INSIDE statements, so first the thing that
// must never be wrong: where a Spin bytecode ends. Called from run.js; also alone: node tests/p1-solve-real-checks.js
const fs = require('fs'), path = require('path');
const { make, compile, P1, rom } = require('../tools/p1debug/harness.js');
const Solver = require('../src/solve.js'), SolveView = require('../src/solveview.js'), P1Debug = require('../src/p1debug.js');
const M = `PUB mix(q, r) : z
  z := q * r + 1
`;
const S = `CON _clkmode = xtal1 + pll16x, _xinfreq = 5_000_000
OBJ m : "solve_m"
VAR long x, buf[8], beat, stk[20]
PUB go | a, b, c, p, i
  cognew(heart, @stk)
  a := 7
  b := 3
  c := 20
  buf[2] := 1234
  p := @buf + 8
  x := (a + b * 4) << 2 - ((c - a) / b + long[p]) // 100
  if a * 2 > b++ and buf[i+2] <> c*2
    x := m.mix(a+1, -b) + buf[i | 2] * (2 + 3) ' a (comment)
  repeat i from a-6 to c-18
    x += i*2
  case a + b
    1+2 : x := 1
    b+7, 5 : x := b*2
  x += lookup(i : a * 10, b * 10) + 5
  a += fact(3) * 2
  x := a*b*1_000_000 + x
  repeat
    waitcnt(cnt + 80_000)
PRI fact(n)
  if n < 2
    return 1
  return n * fact(n - 1)
PRI heart
  repeat
    beat := beat * 3 + 1 & $FFFF
`;
// every kind of thing Spin has a bytecode for that takes more bytes than one
const ODD = `CON _clkmode = xtal1 + pll16x, _xinfreq = 5_000_000
OBJ m[2] : "solve_m"
VAR long LL[40], big[60]
    word WW[4]
    byte BB[4]
PUB go | a, b, c, d, e, f, g, h, i, j, k, z
  a := b := 3
  z := -1 + $12345678 + $123456 + $1234 + $7F + $FF00 + %10
  big[50] += LL[a] - WW[b & 1] * BB[1]
  BB[2]++
  ++WW[1]
  LL[2]~~
  b := LL[3]~
  k <<= 2
  big[59] := ?a + ~b - ~~c
  spr[4] |= 1 << 5
  outa[7..4] += 3
  dira[7..4]~~
  outa[a & 7] := !outa[a & 7]
  byte[@BB][1] += 2
  long[@LL + 4] := word[@WW][1] ^ byte[@BB]
  repeat i from 1 to 3
    repeat j from 0 to 6 step 2
      if i == 2
        next
      z += i * j
  repeat 3
    m[i & 1].mix(z, 2)
    z -= m.mix(1, 2)
  repeat a
    quit
  case z & 3
    0..1: z++
    2, 3: --z
    other: z := 0
  z := strsize(string("abc")) + lookdown(z : 1..5, 9) + lookupz(1 : 3, 4, 5)
  z := \\subr(z) + result
  if z
    z := (a => b) and not (c =< d) or (z <> 3)
  elseif a
    z := a #> 2 <# 9
  else
    abort
  bytemove(@BB, string("x"), 2)
  longfill(@LL, 0, 4)
  z := (>|lookup(a : 10, 20)) >< 2 + |<3 ** 4
  z := cnt
  waitcnt(cnt + 1000)
  big[1] := (z := z + 1) * 2
  repeat until a++ > 5
  repeat while a-- > 0
  repeat
    c++
  while c < 4
  repeat
PRI subr(q) : r
  r := q
  abort r + 1
`;
const STAGES = `7 -
8 -
9 -
10 p := $P + 8 | $P + 8
10 p := $P | 
11 x := (7 + 3 * 4) << 2 - ((c - a) / b + long[p]) // 100 | 3 * 4
11 x := (7 + 12) << 2 - ((c - a) / b + long[p]) // 100 | 7 + 12
11 x := 19 << 2 - ((c - a) / b + long[p]) // 100 | 19 << 2
11 x := 76 - ((20 - 7) / b + long[p]) // 100 | 20 - 7
11 x := 76 - (13 / 3 + long[p]) // 100 | 13 / 3
11 x := 76 - (4 + long[$P]) // 100 | long[$P]
11 x := 76 - (4 + 1234) // 100 | 4 + 1234
11 x := 76 - 1238 // 100 | 1238 // 100
11 x := 76 - 38 | 76 - 38
11 x := 38 | 
12 if 7 * 2 > b++ and buf[i+2] <> c*2 | 7 * 2
12 if 14 > b++ and buf[i+2] <> c*2 | b++
12 if 14 > 3 and buf[i+2] <> c*2 | 14 > 3
12 if TRUE and buf[0+2] <> c*2 | 0+2
12 if TRUE and buf[2] <> c*2 | buf[2]
12 if TRUE and 1234 <> 20*2 | 20*2
12 if TRUE and 1234 <> 40 | 1234 <> 40
12 if TRUE and TRUE | TRUE and TRUE
12 if TRUE | 
13 x := m.mix(7+1, -b) + buf[i | 2] * (2 + 3) | 7+1
13 x := m.mix(8, -4) + buf[i | 2] * (2 + 3) | -4
13 x := m.mix(8, -4) + buf[i | 2] * (2 + 3) | m.mix(8, -4)
13 x := -31 + buf[0 | 2] * (2 + 3) | 0 | 2
13 x := -31 + buf[2] * (2 + 3) | buf[2]
13 x := -31 + 1234 * (2 + 3) | 2 + 3
13 x := -31 + 1234 * 5 | 1234 * 5
13 x := -31 + 6170 | -31 + 6170
13 x := 6139 | 
14 repeat i from 7-6 to c-18 | 7-6
14 repeat i from 1 to c-18 | 
15 x += 1*2 | 1*2
15 x += 2 | 
14 repeat i from 7-6 to c-18 | 7-6
14 repeat i from 1 to 20-18 | 20-18
14 repeat i from 1 to 2 | 
15 x += 2*2 | 2*2
15 x += 4 | 
14 repeat i from 7-6 to c-18 | 7-6
14 repeat i from 1 to 20-18 | 20-18
14 repeat i from 1 to 2 | 
16 case 7 + 4 | 7 + 4
16 case 11 | 
17 1+2 : x := 1 | 1+2
17 3 : x := 1 | 
18 4+7, 5 : x := b*2 | 4+7
18 11, 5 : x := b*2 | 
18 b+7, 5 : x := 4*2 | 4*2
18 b+7, 5 : x := 8 | 
19 x += lookup(3 : 7 * 10, b * 10) + 5 | 7 * 10
19 x += lookup(3 : 70, 4 * 10) + 5 | 4 * 10
19 x += lookup(3 : 70, 40) + 5 | lookup(3 : 70, 40)
19 x += 0 + 5 | 0 + 5
19 x += 5 | 
20 a += fact(3) * 2 | fact(3)
20 a += 6 * 2 | 6 * 2
20 a += 12 | 
21 x := 19*4*1_000_000 + x | 19*4
21 x := 76*1_000_000 + x | 76*1_000_000
21 x := 76000000 + 13 | 76000000 + 13
21 x := 76000013 | 
23 waitcnt(N + 80_000) | N + 80_000`.split('\n');
module.exports = async function (ctx, DIST, check) {
  // ── the bytecodes' ends: against the ROM interpreter's own fetches, and every statement of every program here ──
  const next = P1Debug.nextCode, bad = []; let fetched = 0, inside = 0, files = 0, stmts = 0, places = 0;
  const run = (src, top, clocks) => {
    const r = compile(src, top), bin = r.binary, ok = new Uint8Array(65536);
    const obs = r.map.objects, S0 = [...new Set(r.map.spin.map(s => s[0]))].sort((a, b) => a - b);
    S0.forEach((s, i) => { const o = obs.find(o => s >= o.base && s < o.base + o.size), e = Math.min(o ? o.base + o.size : 65536, S0[i + 1] || 65536); for (let a = s; a < e; a = next(bin, a)) ok[a] = 1; });
    const p = new P1(); p.setRom(rom); p.launch(bin); const seen = new Set();
    while (p.clk < clocks) { p.step(); for (const g of p.cogs) if (g.run && (g.ptr & 0x3FFF) === 0x3C01 && ((g.p - 1) & 0x1FF) === 8 && g.m === 1) { const a = g.ram[0x1EE] & 0xFFFF; if (a > 16 && a < bin.length) seen.add(a); } }
    const lo = S0[0], hi = S0[S0.length - 1]; for (const a of seen) if (obs.some(o => a >= o.base && a < o.base + o.size) && a >= lo) { fetched++; if (!ok[a]) bad.push(top + ' fetch ' + a.toString(16)); else inside++; }
  };
  run({ 'odd.spin': ODD, 'solve_m.spin': M }, 'odd.spin', 40e6); run({ 's.spin': S, 'solve_m.spin': M }, 's.spin', 6e6);
  check('a Spin bytecode\'s length: every bytecode the ROM\'s interpreter fetches (a program with every kind that takes operands, and another) begins where the one before it ends', !bad.length && fetched > 300, { bad: bad.slice(0, 9), fetched });
  // every statement of every .spin program in the tree begins where the decoder, run from the statement before, comes to
  { const root = path.join(__dirname, '..'), all = [], skip = new Set(['node_modules', '.git', 'dist']); (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (skip.has(e.name)) continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.spin$/i.test(e.name)) all.push(p); } })(root);
    const lib = {}; for (const p of all) lib[path.basename(p)] = lib[path.basename(p)] || fs.readFileSync(p); const off = []; let lost = 0;
    for (const p of all) { let r; try { r = compile({ ...lib, [path.basename(p)]: fs.readFileSync(p) }, path.basename(p)); } catch { continue; } files++;
      const S0 = [...new Set(r.map.spin.map(s => s[0]))].sort((a, b) => a - b), starts = new Set(S0), meth = []; for (const o of r.map.objects) for (const m of (r.map.syms[o.file] || { methods: [] }).methods) meth.push(o.base + m.at); meth.sort((a, b) => a - b);
      const sv = new Solver(r.map.exprs, 0, a => r.binary[a], () => null), want = sv.places(0, 65536), got = new Set();
      S0.forEach((s, i) => { const e = S0[i + 1], m = meth.filter(x => x <= s).pop(), same = e && meth.filter(x => x <= e).pop() === m; let a = s; const end = same ? e : s + 400; for (; a < end; a = next(r.binary, a)) got.add(a); if (same) { stmts++; if (a !== e) off.push(path.basename(p) + ' ' + s.toString(16) + ' > ' + e.toString(16)); } });
      for (const a of want) { if (got.has(a)) places++; else lost++; } }
    check('and every statement of every .spin program here begins where the decoder comes to from the one before; Solve\'s places are all on bytecodes\' first bytes', files > 40 && !off.length && stmts > 1500 && lost === 0, { files, stmts, places, lost, off: off.slice(0, 6) }); }
  // ── the line worked through on the chip ──
  const H = await make({ 's.spin': S, 'solve_m.spin': M }, 's.spin', { latency: 0.2 });
  try {
    const s = H.s, lines = S.split('\n'), bl = lines.findIndex(l => /a := 7/.test(l)) + 1;
    await s.start([['s.spin', bl]]); let st = await H.waitStop(x => x.cog === 0);
    const go = async kind => { const was = st; if (!st) return 'NOT STOPPED'; await (kind ? s.stepCog(0, kind) : s.solveCog(0)); st = await H.waitStop(x => x.cog === 0 && x !== was, 30000); if (!st) return null;
      const f = st.frames[0], txt = f.file.toLowerCase() === 's.spin' ? lines : M.split('\n'), p = st.solve ? SolveView.plan(txt, f.line - 1, st.solve, 'p1') : null; return p ? (p.line + 1) + ' ' + p.says.trim() + ' | ' + p.next : f.line + ' -'; };
    const all = [], mask = r => r.replace(/\$[0-9A-F]+/g, '$P').replace(/waitcnt\(\d+/, 'waitcnt(N').replace(/\| \d{6,} \+ 80/, '| N + 80');
    for (let i = 0; i < 160; i++) { const r = await go(); if (r === null) { all.push('NO STOP'); break; } all.push(mask(r)); if (i % 16 === 15) check('... ' + (i + 1) + ' presses on, each as expected', all.every((r, j) => r === STAGES[j]), all.slice(-16)); if (/waitcnt/.test(lines[parseInt(r) - 1])) break; }
    if (process.env.SHOW) console.log(all.join('\n'));
    const off = all.findIndex((r, i) => r !== STAGES[i]);
    check('Solve on a real P1: a whole program worked through, press by press - loops, CASE, LOOKUP, a method called and a recursive one as one operation each, a side effect once - reads as on the Virtual P1 at every one of ' + STAGES.length + ' stops', all.length === STAGES.length && off < 0, off < 0 ? { n: all.length } : { at: off, got: all[off], want: STAGES[off] });
    // the program is whole: it ran on in the other cog meanwhile, and with the debugging ended every byte of its code is the compiler's again
    const o = H.map.objects.find(o => /^s\.spin$/i.test(H.map.files[o.file])), code = () => { let n = 0; const S0 = s.methods.filter(m => m.obj === o), lo = S0[0].from; for (let a = lo; a < o.base + o.size; a++) if (H.chip.p.ram[a] !== H.bin[a]) n++; return n; };
    const during = code(); await s.go(); await s.setBreakpoints([]); await H.sleep(300); const after = code();
    check('... and with the cog sent on and nothing planted, every byte of the program\'s code is the compiler\'s again (' + during + ' places held traps during it)', during > 60 && after === 0, { during, after });
  } finally { H.stop(); }
  // ── into the method called and back: what was worked out before the call stands again; a breakpoint inside ends the press there ──
  const G = await make({ 's.spin': S, 'solve_m.spin': M }, 's.spin', { latency: 0.2 });
  try {
    const s = G.s, lines = S.split('\n'), ln = lines.findIndex(l => /m\.mix\(a\+1/.test(l)) + 1; await s.start([['s.spin', ln]]); let st = await G.waitStop(x => x.cog === 0);
    const go = async kind => { const was = st; if (!st) return 'NOT STOPPED'; await (kind ? s.stepCog(0, kind) : s.solveCog(0)); st = await G.waitStop(x => x.cog === 0 && x !== was, 30000); if (!st) return 'NO STOP'; const f = st.frames[0], p = st.solve ? SolveView.plan(/^s\.spin$/i.test(f.file) ? lines : M.split('\n'), f.line - 1, st.solve, 'p1') : null; return f.name.replace(/^.*\./, '') + ' ' + f.line + ' ' + (p ? p.says.trim() + ' | ' + p.next : '-'); };
    const r = []; r.push(await go(), await go(), await go()); r.push(await go('into')); r.push(await go(), await go(), await go(), await go());
    check('... Step at the call goes into the method, Solve works its line there, and the press after it is back in the caller\'s line with the call worked out',
      /13|14/.test('' + ln) && r[2].endsWith('m.mix(8, -4)') && r[3] === 'mix 2 -' && r[4] === 'mix 2 z := 8 * -4 + 1 | 8 * -4' && r[5] === 'mix 2 z := -32 + 1 | -32 + 1' && r[6] === 'mix 2 z := -31 | ' && / x := -31 \+ buf\[0 \| 2\] \* \(2 \+ 3\) \| 0 \| 2$/.test(r[7]), r);
    // (v259-pre10) Step & Solve, on the board: in, out by itself, in again and Out
    { const G2 = await make({ 's.spin': S, 'solve_m.spin': M }, 's.spin', { latency: 0.2 }); try { const s2 = G2.s; await s2.start([['s.spin', ln]]); let t = await G2.waitStop(x => x.cog === 0); await s2.setBreakpoints([]);
      const go2 = async f => { const was = t; await f(); t = await G2.waitStop(x => x.cog === 0 && x !== was, 30000); if (!t) return 'NO STOP'; const q = t.frames[0], p = t.solve ? SolveView.plan(/^s\.spin$/i.test(q.file) ? lines : M.split('\n'), q.line - 1, t.solve, 'p1') : null; return q.name.replace(/^.*\./, '') + ' ' + q.line + ' ' + (p ? p.says.trim() + ' | ' + p.next : '-'); };
      const u = []; for (let i = 0; i < 8; i++) u.push(await go2(() => s2.solveCog(0, { into: true }))); 
      const a = lines.findIndex(l => /a \+= fact/.test(l)) + 1; await s2.setBreakpoints([['s.spin', a]]); await s2.go(); t = await G2.waitStop(x => x.cog === 0 && x.line === a, 30000); await s2.setBreakpoints([]);
      const v = [await go2(() => s2.solveCog(0, { into: true })), await go2(() => s2.solveCog(0, { into: true })), await go2(() => s2.stepCog(0, 'out'))];
      check('... Step & Solve goes in by itself and comes back; Out from inside lands in the line half worked', u[2].endsWith('| m.mix(8, -4)') && u[3] === 'mix 2 -' && u[6].startsWith('mix 2 z := -31') && / x := -31 \+ buf/.test(u[7]) && v[0].endsWith('| fact(3)') && /^fact \d+ -$/.test(v[1]) && /a \+= 6 \* 2 \| 6 \* 2$/.test(v[2]), { u, v }); } finally { G2.stop(); } }
    const ln2 = lines.findIndex(l => /return 1/.test(l)) + 1, l3 = lines.findIndex(l => /a \+= fact/.test(l)) + 1; await s.setBreakpoints([['s.spin', l3], ['s.spin', ln2]]); st = null; await s.go(); st = await G.waitStop(x => x.cog === 0 && x.line === l3, 30000);
    const b = [await go(), await go()], depth = st && st.frames.length;
    check('... a breakpoint inside a method called stops there, in the middle of the operation (fact, three deep), with its callers on the stack', /fact\(3\)$/.test(b[0]) && b[1] === 'fact ' + ln2 + ' -' && depth === 4, { b, depth });
  } finally { G.stop(); }
  // ── in the page: the button, Ctrl+F7, the working line that stays put while the chip runs, and the AI's real_board ──
  const page = await ctx.newPage(), errs = []; page.on('pageerror', e => errs.push(e.message)); await page.setViewportSize({ width: 1500, height: 900 });
  await page.addInitScript(() => { try { localStorage.setItem('spin2.dbgcol', '420'); } catch {} });      // (v264-pre8: the real P1's state is in the column beside the code - held wide here, so a row shows its value, its hex and its note as these checks read them)
  await page.addInitScript({ path: path.join(__dirname, 'fake-p2.js') }); await page.addInitScript({ path: path.join(__dirname, 'lib', 'p1chip.js') });
  await page.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} window.__p1dbgTimeout = 1500; });
  await page.goto(DIST); await page.waitForFunction(() => window.editor && window.spin2download && window.spin2project && window.spin2p1dbg && window.PropellerBench);
  const ev = (fn, arg) => Promise.race([page.evaluate(fn, arg), new Promise(r => setTimeout(() => r({ timedOut: true }), 120000))]);
  await ev(() => { const src = id => document.getElementById(id).textContent, mk = new Function(src('p1rom-src') + '\n' + src('p1sim-src') + '\nreturn { P1, rom: Uint8Array.from(atob(P1_ROM_B64), c => c.charCodeAt(0)) };')();
    Object.assign(__fakeP2, { chip: 'p1', p1Run: (ram, push) => { const chip = P1Chip(mk.P1, mk.rom, ram, { baud: 115200 }); let on = true;
      const tick = () => { if (!on) return; const t = performance.now(), acc = []; while (performance.now() - t < 12) acc.push(...chip.run(100000)); if (acc.length) push(new Uint8Array(acc)); setTimeout(tick, 0); }; tick();
      return { write: b => chip.write(b), stop: () => { on = false; } }; } }); });
  await ev(([a, m]) => { spin2build.addFile('solve_m.spin', new TextEncoder().encode(m)); spin2project.openFile({ name: 's.spin' }, new TextEncoder().encode(a), { asTop: true }); }, [S, M]);
  const xl = S.split('\n').findIndex(l => /x := \(a \+ b/.test(l)); await ev(l => { editor.toggleBreakpoint(l); spin2p1dbg.start(); }, xl);
  await page.waitForFunction(() => { const s = spin2p1dbg.state(); return s && s.stops.length && !s.stepping; }, null, { timeout: 90000 }).catch(() => {});
  const press = async how => { const n = await ev(() => { window.__gone = 0; window.__ly = setInterval(() => { if (editor.debugLine == null || !editor.solveView()) window.__gone++; }, 4); return spin2p1dbg.state().seq; });
    if (how === 'key') await page.keyboard.press('Control+F7'); else await ev(() => document.getElementById('p1d-solve').click());
    await page.waitForFunction(n => { const s = spin2p1dbg.state(); return s && s.stops.length && !s.stepping && s.seq > n; }, n, { timeout: 30000 }).catch(() => {}); await page.waitForTimeout(150);
    return ev(() => { clearInterval(window.__ly); const v = editor.solveView(); return { says: v && v.says.trim(), next: v && v.next, line: v && v.line, dbg: editor.debugLine, gone: window.__gone, status: document.getElementById('p1d-state').textContent }; }); };
  await ev(() => editor.focus && editor.focus()); const q1 = await press(), q2 = await press('key'), q3 = await press();
  check('Solve in the real P1\'s bar: each press (the button, Ctrl+F7) shows the working line under the line in the editor and the operation to come in the status; while the chip runs from one to the next the line is not taken away',
    q1.says === 'x := (7 + 3 * 4) << 2 - ((c - a) / b + long[p]) // 100' && q2.next === '7 + 12' && q3.next === '19 << 2' && q3.line === xl && q3.dbg === xl && /next: 19 << 2/.test(q3.status) && q2.gone === 0 && q3.gone === 0, { q1, q2, q3 });
  const p = ev(() => PropellerBench.tool('real_board', { action: 'step', kind: 'solve', count: 0 })); await page.waitForTimeout(700); await ev(() => { const a = document.getElementById('term-ai-ask'); if (a && !a.hidden) document.getElementById('term-ai-yes').click(); }); let r = await p;
  if (r && r.waiting) r = await ev(() => PropellerBench.tool('real_board', { action: 'step', kind: 'solve', count: 0 }));
  check('the AI\'s real_board step, kind solve, count: 0 works the rest of the line on the board: a stage a press, the last with nothing to come', r && r.stages && r.stages.length === 7 && r.stages[0].next === '20 - 7' && r.stages[6].reads === 'x := 38' && r.stages[6].next === null && r.where && r.where.line === xl + 1, r);
  // (v259-pre16) the Fly box in the P1 debugger's bar: one setting with the Virtual chip's
  { const f = () => ev(() => ({ p1: document.getElementById('p1d-fly').checked, v: document.getElementById('vp2-fly').checked, kept: localStorage.getItem('spin2.fly'), seen: document.getElementById('p1d-fly').offsetParent !== null })); if (process.env.SHOT) await page.locator('#p1d-bar').screenshot({ path: '/tmp/p1bar.png' });
    const f0 = await f(); await page.click('#p1d-fly'); const f1 = await f(); await ev(() => document.getElementById('vp2-fly').click()); const f2 = await f();
    check('the P1 debugger\'s bar has the Fly box: seen, and the same setting as the Virtual chip\'s, whichever is pressed', f0.seen && f0.p1 && f0.v && !f1.p1 && !f1.v && f1.kept === '0' && f2.p1 && f2.v && f2.kept === '1', { f0, f1, f2 }); }
  // (v259-pre13) what the line changes on the way, read from the board: b++
  { const L = []; for (let i = 0; i < 4; i++) { const q = await press(); L.push(await ev(async () => { const v = editor.solveView(); if (v && v.wait) await v.wait; return v && v.next + ' | ' + v.now; })); }
    check('b++ on a real P1: boxed, then its value, and "b is now 4" behind the line, read from the board', L[1] === 'b++ | ' && L[2] === '14 > 3 | b is now 4', L); }
  // (v259-pre8) THE VIRTUAL P1 WORKED WHILE A SESSION IS LEFT OPEN ON THE BOARD (Chip, 21 Dec 2026: "The single-step and solver are not working!")
  { const view = () => ev(() => { const v = editor.solveView(); return { front: spin2p1dbg.front, line: editor.debugLine, says: v && v.says.trim(), tag: document.querySelector('.cpath-row b').textContent, real: spin2p1dbg.state().seq, virt: spin2vp2.debug && spin2vp2.debug.clock }; });
    const key = async k => { await page.evaluate(() => editor.focus && editor.focus()); await page.keyboard.press(k); await page.waitForTimeout(700); return view(); };
    const r0 = await view(); await ev(() => spin2vp2.simulate({ step: true })); await page.waitForFunction(() => spin2vp2.debug, null, { timeout: 20000 }).catch(() => {}); await page.waitForTimeout(400); const v0 = await view(), v1 = await key('F7'), v2 = await key('F7'); let v3 = v2; for (let i = 0; i < 9 && !(v3.says && /3 \* 4/.test(v3.says)); i++) v3 = await key('Control+F7');
    const v4 = await key('Control+F7'); await ev(() => document.querySelector('#p1d-cogs .dbg-cog.on').click()); await page.waitForTimeout(500); const b1 = await view(); await ev(() => document.getElementById('vp2-solve').click()); await page.waitForTimeout(700); const v5 = await view(); await ev(() => spin2vp2.stop()); await page.waitForTimeout(500); const b2 = await view();
    check('the Virtual P1 stepped while the real P1 stands under its debugger: F7 and Ctrl+F7 are the Virtual chip\'s from its start on, its working line and its call path are shown, the board\'s cog has not moved; a press in the board\'s bar gives them to the board, one in the Virtual P1\'s back, and with that stopped they are the board\'s',
      r0.front && !v0.front && v1.virt > v0.virt && v2.virt > v1.virt && /x := \(7 \+ 3 \* 4\)/.test(v3.says || '') && /x := \(7 \+ 12\)/.test(v4.says || '') && v4.tag === 'cog 0' && v4.real === r0.real && b1.front && b1.tag === 'REAL P1 · cog 0' && b1.line === r0.line && !v5.front && /19 << 2/.test(v5.says || '') && b2.front && b2.line === r0.line, { r0, v0, v1, v2, v3, v4, b1, v5, b2 }); }
  // (v259-pre8) the call path over the code, on the board: into mix(), its caller looked at, and gone with the debugging
  const strip = () => ev(() => { const el = document.getElementById('callpath'); return { on: !el.hidden, says: [...el.querySelectorAll('.cpath-row > b, .cpath-m, .cpath-p')].map(b => b.innerText.replace(/\s+/g, '')).join(' > '), line: editor.debugLine == null ? null : editor.debugLine + 1, blue: !!editor.debugCaller, tab: spin2project.active.name }; });
  const ml = S.split('\n').findIndex(l => /m\.mix\(a/.test(l)) + 1; await ev(l => PropellerBench.tool('real_board', { action: 'breakpoints', file: 's.spin', lines: [l] }), ml); await ev(() => PropellerBench.tool('real_board', { action: 'continue', ms: 20000 })); await ev(() => PropellerBench.tool('real_board', { action: 'step', kind: 'into' })); await page.waitForTimeout(400);
  // (v259-pre15) and the app map, the same stop
  const map = () => ev(() => spin2map.rows.filter(r => r.path || r.here || r.cogs).map(r => r.name + (r.here ? '*' : '') + (r.cogs ? ' ' + r.cogs : '')).join(' > ')); await ev(() => spin2map.show(true)); const q0 = await map();
  const k1 = await strip(); await ev(() => document.querySelector('.cpath-m').click()); await page.waitForTimeout(500); const k2 = await strip(), q4 = await map(), va = await ev(async l => { const t = editor.buf.lines[l], s = t.indexOf('a+1'); const r = await editor.debugValue(l, 'a', { kind: 'localVar', s, e: s + 1 }); return r && r.title; }, ml - 1);
  await ev(() => document.getElementById('p1d-end').click()); await page.waitForFunction(() => !spin2p1dbg.active, null, { timeout: 30000 }).catch(() => {}); await page.waitForTimeout(600); const k3 = await strip(); const q5 = await map(); await ev(() => spin2map.show(false));
  check('the app map on a real P1: the same path, the band on the method shown, the stopped cog\'s number; gone when the debugging ends', q0 === 'go > mix* cog 0' && q4 === 'go* > mix cog 0' && q5 === '', { q0, q4, q5 });
  check('the call path on a real P1: go, then m.mix with where it was called from; the caller pressed shows its line, in blue, and its own values; it goes when the debugging ends', k1.on && k1.says === `REALP1·cog0 > go:${ml} > m.mix:2` && k1.tab === 'solve_m.spin' && k2.line === ml && k2.blue && k2.tab === 's.spin' && /a = 7\b/.test(va || '') && !k3.on, { k1, k2, va, k3 });
  // (v259) THE MEMORY WINDOW AND RESTART on a real P1's debugger bar
  { const stopped = () => page.waitForFunction(() => { const s = spin2p1dbg.state(); return s && s.stops.length && !s.stepping; }, null, { timeout: 90000 }).catch(() => {});
    await ev(() => { spin2p1dbg.start(); }); await stopped(); await page.waitForTimeout(300);
    const mem = async (sp, ad) => { await page.waitForFunction(([sp, ad]) => { const v = spin2sys.view('p1mem'); return v && (v.error ? sp === 'cog' : v.space === sp && v.addr === ad); }, [sp, ad], { timeout: 20000 }).catch(() => {}); await page.waitForTimeout(200); return ev(() => { const v = spin2sys.view('p1mem'), e = document.getElementById('sy-p1mem'); return v && { real: v.real, space: v.space, addr: v.addr, l0: v.longs && v.longs[0], sum: v.longs ? v.longs.reduce((a, b) => (a + (b & 255)) | 0, 0) : 0, err: v.error, soft: v.soft, cap: e.querySelector('.xs-cap').textContent, side: e.dataset.side, state: e.querySelector('.ps-state').textContent, foot: e.querySelector('.ps-foot').textContent }; }); };
    await ev(() => spin2p1dbg.memOpen({ space: 'hub', addr: 0 })); const m1 = await mem('hub', 0), want = await ev(async () => { const b = await spin2p1dbg.session.rd(0, 4); return (b[0] | b[1] << 8 | b[2] << 16 | b[3] << 24) >>> 0; });
    // a variable of the program, changed from the window's own typing path, is changed in the chip - and put back
    const pk = await ev(async () => { const s = spin2p1dbg.session, st = s.stopOf(0), V = await s.vars(st, 0), v = V.find(x => x.size === 4 && x.count === 1), a = v.addr, was = (await s.rd(a, 1))[0]; spin2p1dbg.memOpen({ space: 'hub', addr: a & ~255 });
      // (no fixed waits: on a loaded machine the window's reading takes its time - each step is waited for, up to 20 s)
      const until = async f => { for (let i = 0; i < 200; i++) { let r = null; try { r = f(); } catch (e) {} if (r) return r; await new Promise(r => setTimeout(r, 100)); } return null; };
      const byte = () => { const vw = spin2sys.view('p1mem'); return vw && vw.longs && vw.space === 'hub' && vw.addr === (a & ~255) ? { v: (vw.longs[(a - vw.addr) >> 2] >>> (8 * (a & 3))) & 255 } : null; };
      await until(byte); await new Promise(r => setTimeout(r, 300));
      await spin2p1dbg.memPoke({ space: 'hub', addr: a, size: 1, value: was ^ 0x5A }); await until(() => { const x = byte(); return x && x.v === (was ^ 0x5A); }); const now = (await s.rd(a, 1))[0], sh = byte(), shown = sh ? sh.v : -1; await spin2p1dbg.memPoke({ space: 'hub', addr: a, size: 1, value: was }); return { name: v.name, a, was, now, shown, back: (await s.rd(a, 1))[0] }; });
    await ev(() => spin2p1dbg.memOpen({ space: 'hub', addr: 0x8000 })); const m2 = await mem('hub', 0x8000); await ev(() => spin2p1dbg.memOpen({ space: 'cog', addr: 0 })); const m3 = await mem('cog', 0); if (process.env.SHOT) await page.screenshot({ path: '/tmp/p1mem.png' });
    check('Memory... in the real P1\'s bar: the Memory window is the board\'s - hub RAM as the chip has it (long 0, the clock), marked as the real P1\'s; a byte typed over a variable is changed in the chip and shown; the ROM is there from $8000; a Spin cog\'s registers are said not to be read',
      m1 && m1.real && m1.side === 'real' && m1.space === 'hub' && m1.l0 === want && want > 0 && /^The real P1/.test(m1.cap) && pk.now === (pk.was ^ 0x5A) && pk.shown === pk.now && pk.back === pk.was && m2 && m2.addr === 0x8000 && m2.sum !== 0 && /the ROM/.test(m2.cap) && m3 && m3.soft && /runs Spin/.test(m3.cap) && m3.state === 'n/a' && !!m1.foot && !/NaN/.test(m1.foot), { m1, want, pk, m2, m3 });
    // (v260-pre2) the AI's real_board: memory and restart
    { const T = a => ev(a => PropellerBench.tool('real_board', a), a), h = await T({ action: 'memory', addr: 0, count: 2 }), wr = await T({ action: 'memory', addr: pk.a, value: '$5A', size: 1, count: 1 }), back = await T({ action: 'memory', addr: pk.a, value: pk.was, size: 1, count: 1 }), c = await T({ action: 'memory', space: 'cog', cog: 0, addr: 0 }), rom = await T({ action: 'memory', addr: 0x8000, value: 1 });
      check('the AI\'s real_board memory: hub longs by address as the chip has them, a value written and read back, a Spin cog\'s registers and a write to the ROM refused with the reason',
        h && h.longs && h.longs.length === 2 && parseInt(h.longs[0].replace(/[$_]/g, ''), 16) === want && wr.wrote && (parseInt(wr.longs[0].replace(/[$_]/g, ''), 16) >>> (8 * (pk.a & 3)) & 255) === 0x5A && (parseInt(back.longs[0].replace(/[$_]/g, ''), 16) >>> (8 * (pk.a & 3)) & 255) === pk.was && /runs Spin/.test(c.error || '') && /ROM/.test(rom.error || ''), { h, wr, back, c, rom, want });
      await ev(() => { window.__s0 = spin2p1dbg.session; }); const rs = await T({ action: 'restart', ms: 20000 }); await stopped(); await page.waitForTimeout(300); const r0 = await ev(() => ({ fresh: spin2p1dbg.session !== window.__s0, st: spin2p1dbg.state().stops.map(s => s.line) }));
      check('the AI\'s real_board restart: the program is loaded again with the debugger and stops at the breakpoint that was set', rs && !rs.error && r0.fresh && r0.st.length === 1 && r0.st[0] === ml, { rs: JSON.stringify(rs).slice(0, 300), r0 }); }
    const b0 = await ev(() => ({ seq: spin2p1dbg.state().seq, s: spin2p1dbg.session })); await ev(() => { window.__s0 = spin2p1dbg.session; document.getElementById('p1d-restart').click(); });
    await page.waitForFunction(() => spin2p1dbg.session && spin2p1dbg.session !== window.__s0 && !spin2p1dbg.starting, null, { timeout: 90000 }).catch(() => {}); await stopped(); await page.waitForTimeout(300);
    const r1 = await ev(() => ({ fresh: spin2p1dbg.session !== window.__s0, st: spin2p1dbg.state().stops.map(s => s.line), bar: !document.getElementById('p1d-bar').hidden })); await ev(() => document.getElementById('p1d-end').click()); await page.waitForTimeout(1200);
    check('Restart in the real P1\'s bar: the program is loaded again with the debugger, a new session, and stops at the breakpoint that was set', r1.fresh && r1.bar && r1.st.length === 1 && r1.st[0] === ml, r1); }
  if (process.env.SHOW) await page.screenshot({ path: '/tmp/solve_real.png' });
  check('no errors in the page', !errs.length, errs); await page.close();
};
if (require.main === module) (async () => { const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let f = 0;
  await module.exports(ctx, 'file://' + path.resolve(__dirname, '..', 'dist', 'p2-bench.html'), (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '\n   ' + JSON.stringify(d).slice(0, 1600))); if (!ok) f++; }).catch(e => { console.log('FAIL threw ' + e.stack); f++; }); await b.close(); process.exit(f ? 1 : 0); })();
