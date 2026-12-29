// (v232) A RANDOM WALK OVER THE REAL-P1 DEBUGGER, CHECKED AGAINST THE CHIP ITSELF (Chip, 2 Dec 18:13: "Are there any more of these sleepers? ...
// We need something akin to Monte Carlo simulation, but with layered statefulness.").
//
// The sleepers so far were all of one kind: right with one cog or one program, wrong with several - a watch for the first cog only, a
// register shown from a cog that does not run the line. No check written by hand had four cogs on one program. So: LAYERS, each drawn at
// random from a seed, and after every move EVERYTHING ON SCREEN IS COMPARED WITH WHAT THE SIMULATED CHIP REALLY HOLDS (its cogs' registers
// are read straight out of src/p1sim.js - the debugger is not asked):
//   1. THE PROGRAM  one to three PASM programs and Spin methods, started in two to seven cogs in a random order (seven: one COGNEW must
//                   fail); every instance marks itself with a DIRA bit of its own, so which cog runs what is known from the chip
//   2. THE BUILD    plain, or with the PASM box
//   3. THE WALK     watch marks and breakpoints on random lines of Spin and PASM, Continue, Pause, Step, another cog chosen, Values off / on
//   4. THE LOOK     after each move, the Values boxes of random stretches of the file
// THE RULES a box must keep (a breach is printed with the seed, the moves that led there, the line and the box):
//   own-pasm    over a line of a PASM program, a cog's tag is a cog that RUNS that program
//   own-spin    over a line of Spin, a tag (or the one value shown) is a Spin cog's that runs that method
//   value       a register whose value is known for that cog (its id, its constant, its DIRA) shows it
//   complete    a program with a watch mark that has been running a while: EVERY cog that runs it is in the box
//   alive       the look comes back, the session is still there, the page threw nothing
// Not in the suite (minutes a seed):  node tests/fuzz/p1-debug-fuzz.js [first seed] [how many] [moves a seed]
const path = require('path');
const DIST = 'file://' + path.resolve(process.env.FUZZ_BUILD || path.join(__dirname, '..', '..', 'dist', 'p2-bench.html'));      // (FUZZ_BUILD: another build's file - an old one, to see that the walk finds what is known to be wrong in it)
const seen = { looks: 0, boxes: 0, tagged: 0, values: 0, complete: 0, locals: 0, hub: 0, writes: 0, hovers: 0, moves: {} };
function rng(seed) { let a = seed >>> 0 || 1; const f = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; f.int = (lo, hi) => lo + Math.floor(f() * (hi - lo + 1)); f.pick = a => a[Math.floor(f() * a.length)]; f.chance = p => f() < p; return f; }

// ── layer 1: a program ──
function makeProgram(R) {
  const nP = R.int(1, 3), nS = R.int(0, 2), nI = R.chance(0.2) ? 7 : R.int(2, 6);
  const progs = [...Array(nP).keys()].map(i => ({ tag: 'ABC'[i], con: R.int(1000, 900000), extra: R.chance(0.5) ? R.int(3, 7) : 0 }));
  const inst = []; for (let k = 0; k < nI; k++) inst.push(nS && R.chance(0.3) ? { k, spin: R.int(0, nS - 1) } : { k, prog: R.int(0, nP - 1) });
  const L = [], meta = []; const put = (t, m) => { L.push(t); meta.push(m || {}); return L.length; };
  put('CON'); put('  _clkmode = xtal1 + pll16x'); put('  _xinfreq = 5_000_000'); put('VAR'); put('  long slot[7]', { hub: 'slot' }); put('  long hva, hvb, wv, wcopy', { decl: true }); put('  long stk[7*24]');
  put('PUB main | i, x', { spin: 'main' }); put('  dira := 1', { spin: 'main', stmt: true });
  put('  repeat i from 0 to 6', { spin: 'main' }); put('    slot[i] := i + 1', { spin: 'main' });
  for (const it of inst) put(it.spin !== undefined ? `  cognew(sm${it.spin}(${it.k}), @stk[${it.k}*24])` : `  cognew(@p${progs[it.prog].tag}, @slot[${it.k}])`, { spin: 'main' });
  put('  repeat', { spin: 'main' }); put('    hva++', { spin: 'main', stmt: true }); put('    x := hva & 255', { spin: 'main', stmt: true }); put('    outa[0] := x', { spin: 'main', stmt: true, outa: 'bit' }); put('    wcopy := wv', { spin: 'main', stmt: true });
  for (let j = 0; j < nS; j++) { put(`PUB sm${j}(k) | t`, { spin: 'sm' + j }); put('  dira := 1 << (8 + k)', { spin: 'sm' + j, stmt: true }); put('  repeat', { spin: 'sm' + j });
    put('    t++', { spin: 'sm' + j, stmt: true }); put('    hvb := t', { spin: 'sm' + j, stmt: true }); put('    outa := dira & t', { spin: 'sm' + j, stmt: true, outa: 'all' }); }
  for (const [pi, p] of progs.entries()) { const T = p.tag, m = { pasm: pi };
    put('DAT'); put('        org 0');
    put(`p${T}      rdlong id${T}, par`, m); put(`        mov dm${T}, #1`, m); put(`        mov tt${T}, id${T}`, m); put(`        add tt${T}, #7`, m); put(`        shl dm${T}, tt${T}`, m);
    put(`        mov dira, dm${T}`, { ...m, ins: true });
    put(`lp${T}     add cn${T}, #1`, { ...m, ins: true, loop: true }); put(`        xor outa, dm${T}`, { ...m, ins: true, loop: true }); put(`        cmp cn${T}, kk${T} wz`, { ...m, ins: true, loop: true });
    put(`        mov t2${T}, id${T}`, { ...m, ins: true, loop: true }); put(`        jmp #lp${T}`, { ...m, ins: true, loop: true });
    put(`id${T}     long 0`, m); put(`dm${T}     long 0`, m); put(`tt${T}     long 0`, m); put(`cn${T}     long 0`, m); put(`kk${T}     long ${p.con}`, m); put(`t2${T}     long 0`, m);
    for (let e = 0; e < p.extra; e++) put(`e${e}${T}     long ${e + 1}`, m); }
  return { text: L.join('\n') + '\n', meta, progs, inst, nS, lines: L };
}

async function runSeed(ctx, seed, MOVES, out) {
  const R = rng(seed), P = makeProgram(R), pasm = R.chance(0.8), hist = [];
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.addInitScript({ path: path.join(__dirname, '..', 'fake-p2.js') }); await page.addInitScript({ path: path.join(__dirname, '..', 'lib', 'p1chip.js') });
  await page.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} window.__p1dbgTimeout = 1500; });
  await page.goto(DIST); await page.waitForFunction(() => window.editor && window.spin2download && window.spin2project && window.spin2p1dbg);
  const ev = (fn, arg, ms = 30000) => Promise.race([page.evaluate(fn, arg), new Promise(r => setTimeout(() => r({ timedOut: true }), ms))]);
  const bad = (rule, what) => { out.push({ seed, rule, pasm, moves: hist.slice(-6), ...what }); };
  await ev(() => { const src = id => document.getElementById(id).textContent;
    const mk = new Function(src('p1rom-src') + '\n' + src('p1sim-src') + '\nreturn { P1, rom: Uint8Array.from(atob(P1_ROM_B64), c => c.charCodeAt(0)) };')();
    Object.assign(__fakeP2, { chip: 'p1', p1Run: (ram, push) => { const chip = P1Chip(mk.P1, mk.rom, ram, { baud: 115200 }); let on = true; window.__chip = chip;
      const tick = () => { if (!on) return; const t = performance.now(), acc = []; while (performance.now() - t < 12) acc.push(...chip.run(100000)); if (acc.length) push(new Uint8Array(acc)); setTimeout(tick, 0); }; tick();
      return { write: b => chip.write(b), stop: () => { on = false; } }; } }); });
  await ev(([n, s]) => spin2project.openFile({ name: n }, new TextEncoder().encode(s), { asTop: true }), ['fuzz' + seed + '.spin', P.text]); await page.waitForTimeout(300);
  if (pasm) await ev(() => { const b = document.getElementById('tb-p1pasm'); if (!b.checked) b.click(); });
  // a watch mark or two before the start, sometimes (a watch goes in as the cog starts)
  const loopLines = pi => P.meta.map((m, i) => m.pasm === pi && m.loop ? i + 1 : 0).filter(Boolean), stmts = P.meta.map((m, i) => m.stmt ? i + 1 : 0).filter(Boolean);
  const marks = new Map();      // program -> its watch line, since when
  if (pasm) for (const pi of P.progs.keys()) if (R.chance(0.5)) { const l = R.pick(loopLines(pi)); await ev(l => editor.toggleWatch(l - 1), l); marks.set(pi, { line: l, since: Date.now() }); hist.push('mark p' + P.progs[pi].tag + ' line ' + l + ' (before Debug)'); }
  await ev(() => { spin2p1dbg.start(); }); const up = await page.waitForFunction(() => spin2p1dbg.active, null, { timeout: 150000 }).then(() => true, () => false);
  if (!up) { bad('alive', { what: 'Debug did not start', status: await ev(() => document.getElementById('bp-status').textContent), msgs: await ev(() => document.getElementById('bp-msgs').innerText.slice(0, 300)) }); await page.close(); return P; }
  await page.waitForTimeout(2500);
  // what the chip itself says: which instance each cog is (by its DIRA bit), its registers
  const truth = () => ev(P => { const p = window.__chip.p, cogs = {}; for (let c = 0; c < 7; c++) { const g = p.cogs[c]; if (!g.run) continue; const d = g.dira >>> 0; let k = -2; if (d === 1) k = -1; else for (let i = 0; i < 7; i++) if (d === (1 << (8 + i)) >>> 0) k = i; cogs[c] = { dira: d, k, outa: g.outa >>> 0 }; }
    const s = spin2p1dbg.session, st = spin2p1dbg.state(); return { cogs, stops: st ? st.stops.map(x => ({ cog: x.cog, line: x.line, pasm: !!x.pasm })) : [], sel: st && st.sel, running: st && st.running, watches: s && s.pwatches ? s.pwatches.map(w => w.cog) : [], fail: st && st.cog_not_started ? true : false, keep: !!(document.getElementById('p1d-keep') || {}).checked, status: document.getElementById('bp-status').textContent, pane: document.getElementById('p1d-pane').hidden ? '' : document.getElementById('p1d-pane').innerText }; }, null);
  const num = v => { if (v === null || v === undefined) return null; const t = String(v).replace(/[,_]/g, '').trim(); let m; if ((m = /^\$([0-9A-Fa-f]+)$/.exec(t))) return parseInt(m[1], 16) >>> 0; if ((m = /^%([01]+)$/.exec(t))) return parseInt(m[1], 2) >>> 0; return /^-?\d+$/.test(t) ? (Number(t) >>> 0) : null; };
  const look = async line => {
    const r = await ev(l => spin2values.ai({ on: true, line: l }), line, 25000); if (!r || r.timedOut) { bad('alive', { what: 'the look did not come back', line }); return; }
    seen.looks++; if (!r.lines) return; const T = await truth(); if (!T || T.timedOut) { bad('alive', { what: 'no truth' }); return; }
    const instOf = c => T.cogs[c] ? T.cogs[c].k : -3, kind = k => k === -1 ? 'main' : k >= 0 && P.inst[k] ? (P.inst[k].spin !== undefined ? 'sm' + P.inst[k].spin : 'p' + P.inst[k].prog) : '?';
    for (const [ln, boxes] of Object.entries(r.lines)) { const m = P.meta[ln - 1] || {}, text = P.lines[ln - 1];
      for (const b of boxes) { seen.boxes++; if (b.cogs) seen.tagged += b.cogs.length; const name = String(b.name).toLowerCase(), ctx0 = { line: +ln, text: text.trim(), box: { name, value: b.value, cogs: b.cogs }, truth: T.cogs, stops: T.stops, watches: T.watches };
        const isReg = /^(dira|outa)$/.test(name), own = m.pasm !== undefined && new RegExp('^(id|dm|tt|cn|kk|t2|e\\d)' + P.progs[m.pasm].tag.toLowerCase() + '$').test(name);
        if (m.pasm !== undefined && (isReg || own)) {
          for (const c of b.cogs || []) { const k = instOf(c.cog); if (kind(k) !== 'p' + m.pasm) bad('own-pasm', { ...ctx0, why: `cog ${c.cog} runs ${kind(k)}, the line is of p${m.pasm}` }); else {
              const v = num(c.value), tag = P.progs[m.pasm].tag.toLowerCase(), want = name === 'id' + tag ? [k + 1, 0] : name === 'kk' + tag ? [P.progs[m.pasm].con] : name === 'dm' + tag || name === 'dira' ? [(1 << (8 + k)) >>> 0, 0, 1] : null;
              if (want && v !== null) seen.values++; if (want && v !== null && !want.includes(v)) bad('value', { ...ctx0, why: `cog ${c.cog} (instance ${k}): ${name} should be one of ${want.join(' / ')}` }); } }
          // a watched program, running a while: every cog that runs it
          const mk = marks.get(m.pasm); if (pasm && mk && Date.now() - mk.since > 9000 && T.running && own && (m.ins || true)) { const need = Object.keys(T.cogs).map(Number).filter(c => kind(instOf(c)) === 'p' + m.pasm), have = (b.cogs || []).map(c => c.cog);
            seen.complete++; const miss = need.filter(c => !have.includes(c) && !new RegExp('cog ' + c + ' runs the program marked', 'i').test(T.pane || '')); /* (a cog the pane names as not yet watched - the mark came while it ran - is told, not missing) */ if (miss.length && !/rewrites this instruction|leaves no room|changes the one after|has one watch/i.test(T.status)) bad('complete', { ...ctx0, why: `watched since ${Math.round((Date.now() - mk.since) / 1000)} s: cogs ${miss.join(', ')} run it and are not in the box`, status: T.status }); }
        }
        if (m.spin && isReg) {
          for (const c of b.cogs || []) { const k = instOf(c.cog); if (kind(k) !== m.spin) bad('own-spin', { ...ctx0, why: `cog ${c.cog} runs ${kind(k)}, the line is of ${m.spin}` }); }
          if (!b.cogs && b.value !== undefined && b.value !== null && name === 'dira') { const v = num(b.value), owners = Object.keys(T.cogs).map(Number).filter(c => kind(instOf(c)) === m.spin), ok = owners.some(c => T.cogs[c].dira === v);
            if (v !== null && !ok) bad('own-spin', { ...ctx0, why: `dira shown as ${b.value}: no cog that runs ${m.spin} has that DIRA (they have ${owners.map(c => '$' + T.cogs[c].dira.toString(16)).join(', ') || 'none running'})` }); }
        }
        // a method's locals: tagged by cogs that run that method (main's: cog 0's alone)
        if (m.spin && (name === 't' || name === 'x' || name === 'i') && b.cogs) for (const c of b.cogs) { seen.locals++; const k = instOf(c.cog); if (kind(k) !== m.spin) bad('own-spin', { ...ctx0, why: `the local ${name} tagged cog ${c.cog}, which runs ${kind(k)}; the line is of ${m.spin}` }); }
        // hub variables: one value for all, no tag; slot is as main set it; a written one holds what was written, and its copy follows while main runs
        if (name === 'slot' && m.hub) { seen.hub++; if (b.cogs || !/^\[7\] 1, 2, 3, 4, /.test(String(b.value))) bad('value', { ...ctx0, why: 'slot is [7] 1, 2, 3, 4, ... for all' }); }
        if ((name === 'wv' || name === 'wcopy' || name === 'hva' || name === 'hvb') && b.cogs) bad('own-spin', { ...ctx0, why: `the hub variable ${name} wears a cog's tag` });
        if (name === 'wv' && wrote.v !== null) { seen.hub++; if (num(b.value) !== wrote.v) bad('write', { ...ctx0, why: `wv was written ${wrote.v} and shows ${b.value}` }); }
        if (name === 'wcopy' && wrote.v !== null && Date.now() - wrote.at > 6000 && mainFree.since && Date.now() - mainFree.since > 6000) { seen.hub++; if (num(b.value) !== wrote.v) bad('write', { ...ctx0, why: `wv was written ${wrote.v} ${Math.round((Date.now() - wrote.at) / 1000)} s ago, main runs, and the program's copy of it shows ${b.value}: the chip did not get it` }); }
        if (m.spin && /^sm\d$/.test(m.spin) && name === 'k') for (const c of b.cogs || []) { const k = instOf(c.cog); if (kind(k) !== m.spin) bad('own-spin', { ...ctx0, why: `the parameter k tagged cog ${c.cog}, which runs ${kind(k)}` }); else if (num(c.value) !== null && num(c.value) !== k) bad('value', { ...ctx0, why: `cog ${c.cog} is instance ${k}: k should be ${k}` }); }
      } }
  };
  const wrote = { v: null, at: 0 }, mainFree = { since: Date.now() };      // (main - cog 0 - running free since: its loop copies wv)
  // a hover on a PASM program's own register: every cog it names runs that program
  const hover = async () => { const pi = R.int(0, P.progs.length - 1), l = R.pick(loopLines(pi)), tag = P.progs[pi].tag, r = await ev(([l, w]) => Promise.resolve(editor.debugValue ? editor.debugValue(l - 1, w, null) : null).then(x => x && JSON.stringify(x)).catch(e => 'ERR ' + e.message), [l, 'id' + tag], 15000);
    if (!r || r.timedOut) return; if (/^ERR/.test(r)) { bad('alive', { what: 'a hover threw: ' + r }); return; } seen.hovers++; const T = await truth(); if (!T || T.timedOut) return;
    for (const mm of r.matchAll(/cog (\d)\b/g)) { const c = +mm[1], g = T.cogs[c], k = g ? g.k : -3; if (!(k >= 0 && P.inst[k] && P.inst[k].prog === pi)) bad('own-pasm', { why: `the hover of id${tag} names cog ${c}, which does not run p${pi}`, line: l, hover: r.slice(0, 400), truth: T.cogs }); } };
  const settle = ms => page.waitForTimeout(ms);
  for (let step = 0; step < MOVES; step++) {
    const T = await truth(); if (!T || T.timedOut || !(await ev(() => spin2p1dbg.active))) { bad('alive', { what: 'the session is gone', step }); break; }
    const acts = ['look', 'look'];
    if (pasm) acts.push('mark', 'bp-pasm'); acts.push('bp-spin');
    if (T.stops.length) acts.push('continue', 'continue', 'step', 'step', 'select'); else acts.push('pause');
    acts.push('values', 'write-hub', 'hover', 'keep'); if (T.stops.some(x => !x.pasm)) acts.push('write-reg', 'write-reg');
    const a = R.pick(acts); seen.moves[a] = (seen.moves[a] || 0) + 1;
    try {
      if (a === 'mark') { const pi = R.int(0, P.progs.length - 1), had = marks.get(pi), l = had ? had.line : R.pick(loopLines(pi)); const r = await ev(l => editor.toggleWatch(l - 1), l); if (had) marks.delete(pi); else marks.set(pi, { line: l, since: Date.now() }); hist.push((had ? 'unmark' : 'mark') + ' p' + P.progs[pi].tag + ' line ' + l + (typeof r === 'string' ? ' -> ' + r : '')); await settle(1500); }
      else if (a === 'bp-pasm') { const pi = R.int(0, P.progs.length - 1), l = R.pick(loopLines(pi)); await ev(l => editor.toggleBreakpoint(l - 1), l); hist.push('breakpoint line ' + l + ' (p' + P.progs[pi].tag + ')'); await settle(2500); }
      else if (a === 'bp-spin') { const l = R.pick(stmts); await ev(l => editor.toggleBreakpoint(l - 1), l); hist.push('breakpoint line ' + l + ' (' + P.meta[l - 1].spin + ')'); await settle(2500); }
      else if (a === 'continue' || a === 'pause') { await ev(() => document.getElementById('p1d-run').click()); hist.push(a); await settle(a === 'pause' ? 3000 : 1500); for (const mk of marks.values()) mk.since = Math.max(mk.since, Date.now() - 4000); }
      else if (a === 'step') { const dis = await ev(() => document.getElementById('p1d-step').disabled); if (!dis) { await ev(() => document.getElementById('p1d-step').click()); hist.push('step'); await settle(2500); } }
      else if (a === 'select') { const c = R.pick(T.stops).cog; await ev(c => spin2p1dbg.select(c), c); hist.push('select cog ' + c); await settle(600); }
      else if (a === 'write-hub') { const v = R.int(1, 2000000), dl = P.meta.findIndex(m => m.decl) + 1; const r = await ev(([dl, v]) => spin2values.ai({ on: true, line: dl, set: [{ name: 'wv', line: dl, value: v }] }), [dl, v], 25000); hist.push('write wv = ' + v);
        if (!r || r.timedOut || !r.set || !r.set[0] || r.set[0].ok !== true) bad('write', { what: 'the write of a hub variable was not taken', set: r && r.set, note: r && r.note }); else { wrote.v = v; wrote.at = Date.now(); seen.writes++; } await settle(800); }
      else if (a === 'write-reg') { const st = R.pick(T.stops.filter(x => !x.pasm)), k = (T.cogs[st.cog] || {}).k, kd = k === -1 ? 'main' : k >= 0 && P.inst[k] && P.inst[k].spin !== undefined ? 'sm' + P.inst[k].spin : null;
        const l = kd ? P.meta.findIndex(m => m.spin === kd && m.outa) + 1 : 0; if (l) { await ev(c => spin2p1dbg.select(c), st.cog); await settle(500); const bit = P.meta[l - 1].outa === 'bit', v = bit ? R.int(0, 1) : R.int(0, 0xFFFF);
          const r = await ev(([l, v]) => spin2values.ai({ on: true, line: l, set: [{ name: 'outa', line: l, value: v }] }), [l, v], 25000); hist.push(`write outa${bit ? '[0]' : ''} = ${v} in stopped cog ${st.cog} (${kd})`); await settle(400); const T3 = await truth();
          if (!r || r.timedOut || !r.set || !r.set[0]) bad('write', { what: 'the write of a register did not answer', line: l }); else if (r.set[0].ok !== true) bad('write', { what: 'a stopped Spin cog\'s register was not written: ' + (r.set[0].error || ''), line: l, text: P.lines[l - 1].trim(), stops: T.stops, sel: st.cog });
          else { seen.writes++; const got = T3 && T3.cogs && T3.cogs[st.cog] ? T3.cogs[st.cog].outa : null, still = T3 && T3.stops && T3.stops.some(x => x.cog === st.cog); if (still && got !== null && (bit ? (got & 1) !== v : got !== v)) bad('write', { why: `outa${bit ? '[0]' : ''} of stopped cog ${st.cog} written ${v}: the chip's cog has OUTA $${got.toString(16)}`, line: l, text: P.lines[l - 1].trim(), others: T3.cogs }); } } }
      else if (a === 'hover') { await hover(); hist.push('hover'); }
      else if (a === 'keep') { await ev(() => { const k = document.getElementById('p1d-keep'); if (k && !k.disabled) { k.checked = !k.checked; k.dispatchEvent(new Event('change')); } }); hist.push('auto-continue ' + ((await truth()) || {}).keep); await settle(1500); }
      else if (a === 'values') { await ev(() => { spin2values.set(false); }); await settle(300); hist.push('values off/on'); }
    } catch (e) { bad('alive', { what: 'a move threw: ' + String(e.message || e).slice(0, 200), move: a }); }
    // any stop resets the "running a while" clocks
    const T2 = await truth(); if (T2 && T2.stops && T2.stops.length) for (const mk of marks.values()) mk.since = Date.now();
    if (T2 && T2.stops) { if (T2.stops.some(x => x.cog === 0) || T2.keep) mainFree.since = 0; else if (!mainFree.since) mainFree.since = Date.now(); }
    // the look: two or three stretches of the file
    const spots = [R.pick(stmts), ...P.progs.map((p, pi) => R.pick(loopLines(pi))), 5]; for (const l of [...spots.slice(0, 3), 5]) await look(l);
    if (errs.length) { bad('alive', { what: 'the page threw', errs: errs.splice(0) }); }
  }
  // the end: does a failed COGNEW show when one must have failed?
  { const T = await truth(); if (T && !T.timedOut && P.inst.length === 7 && !T.fail) bad('complete', { what: 'seven COGNEWs (one finds no cog) and nothing said', status: T.status }); }
  await ev(() => document.getElementById('p1d-end') && document.getElementById('p1d-end').click()).catch(() => {}); await page.close(); return P;
}

(async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1400, height: 1000 } });
  const first = +process.argv[2] || 1, count = +process.argv[3] || 4, MOVES = +process.argv[4] || 8, out = [], t0 = Date.now();
  for (let s = first; s < first + count; s++) { const n0 = out.length; let P = null; try { P = await runSeed(ctx, s, MOVES, out); } catch (e) { out.push({ seed: s, rule: 'alive', what: 'the walk itself threw: ' + String(e.message || e).slice(0, 300) }); }
    console.log(`seed ${s}: ${P ? P.inst.map(i => i.spin !== undefined ? 's' + i.spin : 'p' + P.progs[i.prog].tag).join(' ') : '?'} - ${out.length - n0} breaches (${Math.round((Date.now() - t0) / 1000)} s)`); }
  const kinds = {}; for (const o of out) { const k = o.rule + ': ' + (o.why || o.what || '').replace(/\d+/g, 'N').slice(0, 90); (kinds[k] = kinds[k] || []).push(o); }
  console.log('checked: ' + JSON.stringify(seen));
  console.log('\n' + out.length + ' breaches, ' + Object.keys(kinds).length + ' kinds');
  for (const [k, L] of Object.entries(kinds).sort((x, y) => y[1].length - x[1].length)) { console.log('\n== ' + L.length + ' x ' + k); console.log(JSON.stringify(L[0]).slice(0, 1400)); }
  await b.close(); process.exit(out.length ? 1 : 0);
})();
