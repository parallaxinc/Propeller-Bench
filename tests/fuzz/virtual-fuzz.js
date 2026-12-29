// (v232) THE RANDOM WALK ON THE VIRTUAL P1 AND THE VIRTUAL P2 (see tests/fuzz/p1-debug-fuzz.js for the why and the layers). The same kind of
// program - PASM programs and Spin methods started in several cogs in a random order, every instance with a DIRA bit of its own - run on the
// Virtual chip, walked at random (pause, run, step, breakpoints, Values off / on, a variable written), and after each move every Values box
// held against what the PROGRAM says must be so. There is no second chip to ask here, so the rules are of consistency:
//   own-pasm    over a PASM program's line, each tagged cog's id / dm / DIRA is that of an INSTANCE OF THAT PROGRAM
//   own-spin    over a Spin method's line, DIRA and the locals are of cogs that run that method
//   same-cog    a cog number means the same instance wherever it stands (cog 3's id on one line, its DIRA on another)
//   complete    running: a PASM program's register shows EVERY instance of it (the Virtual chips can read every cog)
//   value       the constant is the constant; slot is as main set it
//   write       a hub variable written holds it, and the program's copy of it follows
//   alive       the look comes back, the page throws nothing
//   node tests/fuzz/virtual-fuzz.js p1|p2 [first seed] [how many] [moves a seed]
const path = require('path');
const DIST = 'file://' + path.resolve(process.env.FUZZ_BUILD || path.join(__dirname, '..', '..', 'dist', 'p2-bench.html'));
const seen = { looks: 0, boxes: 0, tagged: 0, values: 0, complete: 0, locals: 0, hub: 0, writes: 0, moves: {} };
function rng(seed) { let a = seed >>> 0 || 1; const f = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; f.int = (lo, hi) => lo + Math.floor(f() * (hi - lo + 1)); f.pick = a => a[Math.floor(f() * a.length)]; f.chance = p => f() < p; return f; }

function makeProgram(R, chip) {
  const p2 = chip === 'p2', CAP = 7, nP = R.int(1, 3), nS = R.int(0, 2), nI = R.chance(0.15) ? (p2 ? 8 : 7) : R.int(2, 6);
  const progs = [...Array(nP).keys()].map(i => ({ tag: 'ABC'[i], con: R.int(1000, 900000), extra: R.chance(0.5) ? R.int(3, 7) : 0 }));
  const inst = []; for (let k = 0; k < nI; k++) inst.push(nS && R.chance(0.3) ? { k, spin: R.int(0, nS - 1) } : { k, prog: R.int(0, nP - 1) });
  const L = [], meta = []; const put = (t, m) => { L.push(t); meta.push(m || {}); return L.length; };
  if (p2) { put('CON _clkfreq = 20_000_000'); put('VAR'); put('  long slot[8]', { hub: 'slot' }); put('  long hva, hvb, wv, wcopy', { decl: true }); put('  long stk[8*64]'); put('PUB main() | i, x', { spin: 'main' }); }
  else { put('CON'); put('  _clkmode = xtal1 + pll16x'); put('  _xinfreq = 5_000_000'); put('VAR'); put('  long slot[8]', { hub: 'slot' }); put('  long hva, hvb, wv, wcopy', { decl: true }); put('  long stk[8*24]'); put('PUB main | i, x', { spin: 'main' }); }
  put('  dira := 1', { spin: 'main', stmt: true }); put('  repeat i from 0 to 7', { spin: 'main' }); put('    slot[i] := i + 1', { spin: 'main' });
  for (const it of inst) put(it.spin !== undefined ? (p2 ? `  cogspin(NEWCOG, sm${it.spin}(${it.k}), @stk[${it.k}*64])` : `  cognew(sm${it.spin}(${it.k}), @stk[${it.k}*24])`) : (p2 ? `  coginit(COGEXEC_NEW, @ent${progs[it.prog].tag}, @slot[${it.k}])` : `  cognew(@ent${progs[it.prog].tag}, @slot[${it.k}])`), { spin: 'main' });
  put('  repeat', { spin: 'main' }); put('    hva++', { spin: 'main', stmt: true }); put('    x := hva & 255', { spin: 'main', stmt: true }); put(p2 ? '    outa.[0] := x' : '    outa[0] := x', { spin: 'main', stmt: true }); put('    wcopy := wv', { spin: 'main', stmt: true });
  for (let j = 0; j < nS; j++) { put(p2 ? `PUB sm${j}(k) | t` : `PUB sm${j}(k) | t`, { spin: 'sm' + j }); put('  dira := 1 << (8 + k)', { spin: 'sm' + j, stmt: true }); put('  repeat', { spin: 'sm' + j });
    put('    t++', { spin: 'sm' + j, stmt: true }); put('    hvb := t', { spin: 'sm' + j, stmt: true }); put('    outa := dira & t', { spin: 'sm' + j, stmt: true }); }
  for (const [pi, p] of progs.entries()) { const T = p.tag, m = { pasm: pi };
    put('DAT'); put(p2 ? '        org' : '        org 0');
    put(`ent${T}    rdlong id${T}, ${p2 ? 'ptra' : 'par'}`, m); put(`        mov dm${T}, #1`, m); put(`        mov tt${T}, id${T}`, m); put(`        add tt${T}, #7`, m); put(`        shl dm${T}, tt${T}`, m);
    put(`        mov dira, dm${T}`, { ...m, ins: true });
    put(`lp${T}     add cn${T}, #1`, { ...m, ins: true, loop: true }); put(`        xor outa, dm${T}`, { ...m, ins: true, loop: true }); put(`        cmp cn${T}, kk${T} wz`, { ...m, ins: true, loop: true });
    put(`        mov t2${T}, id${T}`, { ...m, ins: true, loop: true }); put(`        jmp #lp${T}`, { ...m, ins: true, loop: true });
    put(`id${T}     long 0`, m); put(`dm${T}     long 0`, m); put(`tt${T}     long 0`, m); put(`cn${T}     long 0`, m); put(`kk${T}     long ${p.con}`, m); put(`t2${T}     long 0`, m);
    for (let e = 0; e < p.extra; e++) put(`e${e}${T}     long ${e + 1}`, m); }
  return { text: L.join('\n') + '\n', meta, progs, inst: inst.slice(), started: inst.slice(0, CAP), nS, lines: L, p2 };
}

async function runSeed(ctx, chip, seed, MOVES, out) {
  const R = rng(seed), P = makeProgram(R, chip), hist = [];
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto(DIST); await page.waitForFunction(() => window.spin2vp2 && window.spin2values && window.editor && window.editor.buf);
  const ev = (fn, arg, ms = 30000) => Promise.race([page.evaluate(fn, arg), new Promise(r => setTimeout(() => r({ timedOut: true }), ms))]);
  const bad = (rule, what) => { out.push({ seed, chip, rule, moves: hist.slice(-6), ...what }); };
  await ev(([n, s]) => spin2project.openFile({ name: n }, new TextEncoder().encode(s), { asTop: true }), ['vfuzz' + seed + (P.p2 ? '.spin2' : '.spin'), P.text]); await page.waitForTimeout(300);
  await ev(() => spin2vp2.simulate()); const up = await page.waitForFunction(() => spin2vp2.active, null, { timeout: 40000 }).then(() => true, () => false);
  if (!up) { bad('alive', { what: 'the run did not start', status: await ev(() => document.getElementById('bp-status').textContent), msgs: await ev(() => document.getElementById('bp-msgs').innerText.slice(0, 300)) }); await page.close(); return P; }
  await page.waitForTimeout(1500); let ranSince = Date.now();
  const loopLines = pi => P.meta.map((m, i) => m.pasm === pi && m.loop ? i + 1 : 0).filter(Boolean), stmts = P.meta.map((m, i) => m.stmt ? i + 1 : 0).filter(Boolean);
  const state = () => ev(() => { const st = spin2vp2.state; return { active: spin2vp2.active, paused: !!spin2vp2.paused || !(st && st.running), running: !!(st && st.running), status: document.getElementById('bp-status').textContent }; });
  const num = v => { if (v === null || v === undefined) return null; const t = String(v).replace(/[,_]/g, '').trim(); let m; if ((m = /^\$([0-9A-Fa-f]+)$/.exec(t))) return parseInt(m[1], 16) >>> 0; if ((m = /^%([01]+)$/.exec(t))) return parseInt(m[1], 2) >>> 0; return /^-?\d+$/.test(t) ? (Number(t) >>> 0) : null; };
  const kOfDira = v => { if (v === 1) return -1; for (let i = 0; i < 8; i++) if (v === (1 << (8 + i)) >>> 0) return i; return v === 0 ? -9 : -2; };      // (-9: not set yet)
  const kind = k => k === -1 ? 'main' : k >= 0 && P.inst[k] ? (P.inst[k].spin !== undefined ? 'sm' + P.inst[k].spin : 'p' + P.inst[k].prog) : '?';
  const cogMap = new Map(), wrote = { v: null, at: 0 };
  const sameCog = (c, k, ctx0) => { if (k < -1) return; if (!cogMap.has(c)) { cogMap.set(c, k); return; } if (cogMap.get(c) !== k) bad('same-cog', { ...ctx0, why: `cog ${c} was instance ${cogMap.get(c)} (${kind(cogMap.get(c))}) and is instance ${k} (${kind(k)}) here` }); };
  const look = async line => {
    const r = await ev(l => spin2values.ai({ on: true, line: l }), line, 25000); if (!r || r.timedOut) { bad('alive', { what: 'the look did not come back', line }); return; }
    seen.looks++; if (!r.lines) return; const S = await state(); if (!S || S.timedOut) return;
    for (const [ln, boxes] of Object.entries(r.lines)) { const m = P.meta[ln - 1] || {}, text = P.lines[ln - 1];
      for (const b of boxes) { seen.boxes++; if (b.cogs) seen.tagged += b.cogs.length; const name = String(b.name).toLowerCase(), ctx0 = { line: +ln, text: text.trim(), box: { name, value: b.value, cogs: b.cogs }, running: S.running, paused: S.paused };
        const tag = m.pasm !== undefined ? P.progs[m.pasm].tag.toLowerCase() : '', isReg = name === 'dira', own = m.pasm !== undefined && new RegExp('^(id|dm|tt|cn|kk|t2|e\\d)' + tag + '$').test(name);
        if (m.pasm !== undefined && (isReg || own)) {
          const vals = b.cogs || (b.value !== undefined && b.value !== null ? [{ cog: null, value: b.value }] : []);
          for (const c of vals) { const v = num(c.value); if (v === null) continue; let k = null;
            if (name === 'id' + tag) k = v === 0 ? -9 : v - 1; else if (name === 'dm' + tag || name === 'dira') k = v === 1 && name !== 'dira' ? -9 : kOfDira(v);
            if (k !== null && k !== -9) { seen.values++; if (kind(k) !== 'p' + m.pasm) bad('own-pasm', { ...ctx0, why: `${name} = ${c.value}${c.cog !== null ? ' (cog ' + c.cog + ')' : ''} is instance ${k}'s, which runs ${kind(k)}; the line is of p${m.pasm}` }); else if (c.cog !== null) sameCog(c.cog, k, ctx0); }
            if (name === 'kk' + tag) { seen.values++; if (v !== P.progs[m.pasm].con) bad('value', { ...ctx0, why: `the constant should be ${P.progs[m.pasm].con}` }); } }
          // every instance of the program, while it runs (they are all started within the first second)
          if (own && name === 'id' + tag && S.running && !S.paused && Date.now() - ranSince > 800) { seen.complete++; const need = P.started.filter(i => i.prog === m.pasm).length, have = (b.cogs || []).length || (b.value != null ? 1 : 0);
            if (need === 0) { seen.unrun = (seen.unrun || 0) + (have ? 1 : 0); } else if (have !== need) bad('complete', { ...ctx0, why: `${need} cogs run p${m.pasm} and the box has ${have}` }); }
        }
        if (m.spin && isReg) { const vals = b.cogs || (b.value != null ? [{ cog: null, value: b.value }] : []);
          for (const c of vals) { const v = num(c.value); if (v === null) continue; const k = kOfDira(v); if (k === -9) continue; seen.values++; if (kind(k) !== m.spin) bad('own-spin', { ...ctx0, why: `dira = ${c.value}${c.cog !== null ? ' (cog ' + c.cog + ')' : ''} is instance ${k}'s, which runs ${kind(k)}; the line is of ${m.spin}` }); else if (c.cog !== null) sameCog(c.cog, k, ctx0); } }
        if (m.spin && (name === 't' || name === 'x' || name === 'i' || name === 'k') && b.cogs) for (const c of b.cogs) { seen.locals++; if (cogMap.has(c.cog) && kind(cogMap.get(c.cog)) !== m.spin) bad('own-spin', { ...ctx0, why: `the local ${name} tagged cog ${c.cog}, which is instance ${cogMap.get(c.cog)} (${kind(cogMap.get(c.cog))}); the line is of ${m.spin}` });
          if (name === 'k' && /^sm/.test(m.spin) && cogMap.has(c.cog) && num(c.value) !== null && num(c.value) !== cogMap.get(c.cog) && !/PUB/.test(text)) bad('value', { ...ctx0, why: `cog ${c.cog} is instance ${cogMap.get(c.cog)}: its k should be that` }); }
        if (name === 'slot' && m.hub) { seen.hub++; if (b.cogs || !/^\[8\] 1, 2, 3, 4, /.test(String(b.value))) bad('value', { ...ctx0, why: 'slot is [8] 1, 2, 3, 4, ... for all' }); }
        if ((name === 'wv' || name === 'wcopy' || name === 'hva' || name === 'hvb') && b.cogs) bad('own-spin', { ...ctx0, why: `the hub variable ${name} wears a cog's tag` });
        if (name === 'wv' && wrote.v !== null) { seen.hub++; if (num(b.value) !== wrote.v) bad('write', { ...ctx0, why: `wv was written ${wrote.v} and shows ${b.value}` }); }
        if (name === 'wcopy' && wrote.v !== null && S.running && !S.paused && Date.now() - wrote.at > 4000 && Date.now() - ranSince > 4000) { seen.hub++; if (num(b.value) !== wrote.v) bad('write', { ...ctx0, why: `wv was written ${wrote.v}, the program runs, and its copy shows ${b.value}` }); }
      } }
  };
  const settle = ms => page.waitForTimeout(ms), declLine = P.meta.findIndex(m => m.decl) + 1;
  for (let step = 0; step < MOVES; step++) {
    const S = await state(); if (!S || S.timedOut || !S.active) { bad('alive', { what: 'the run is gone', step, S }); break; }
    const acts = ['look', 'values', 'write-hub', 'bp-spin', 'bp-pasm']; if (S.paused) acts.push('run', 'run', 'step', 'step'); else acts.push('pause');
    const a = R.pick(acts); seen.moves[a] = (seen.moves[a] || 0) + 1;
    try {
      if (a === 'run' || a === 'pause') { await ev(() => document.getElementById('vp2-run').click()); hist.push(a); await settle(900); }
      else if (a === 'step') { await ev(() => spin2vp2.step('into')); hist.push('step'); await settle(700); }
      else if (a === 'bp-spin') { const l = R.pick(stmts); await ev(l => editor.toggleBreakpoint(l - 1), l); hist.push('breakpoint line ' + l + ' (' + P.meta[l - 1].spin + ')'); await settle(1200); }
      else if (a === 'bp-pasm') { const pi = R.int(0, P.progs.length - 1), l = R.pick(loopLines(pi)); await ev(l => editor.toggleBreakpoint(l - 1), l); hist.push('breakpoint line ' + l + ' (p' + P.progs[pi].tag + ')'); await settle(1200); }
      else if (a === 'values') { await ev(() => spin2values.set(false)); await settle(250); hist.push('values off/on'); }
      else if (a === 'write-hub') { const v = R.int(1, 2000000), r = await ev(([dl, v]) => spin2values.ai({ on: true, line: dl, set: [{ name: 'wv', line: dl, value: v }] }), [declLine, v], 25000); hist.push('write wv = ' + v);
        if (!r || r.timedOut || !r.set || !r.set[0] || r.set[0].ok !== true) bad('write', { what: 'the write of a hub variable was not taken', set: r && r.set, note: r && r.note }); else { wrote.v = v; wrote.at = Date.now(); seen.writes++; } await settle(500); }
    } catch (e) { bad('alive', { what: 'a move threw: ' + String(e.message || e).slice(0, 200), move: a }); }
    const S2 = await state(); if (S2 && (S2.paused || !S2.running)) ranSince = Date.now() + 1e9; else if (ranSince > Date.now()) ranSince = Date.now();
    for (const l of [R.pick(stmts), ...P.progs.map((p, pi) => R.pick(loopLines(pi))).slice(0, 2), declLine]) await look(l);
    if (errs.length) bad('alive', { what: 'the page threw', errs: errs.splice(0) });
  }
  await ev(() => { try { spin2values.set(false); spin2vp2.stop(); } catch (e) {} }).catch(() => {}); await page.close(); return P;
}

(async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1400, height: 1000 } });
  const chip = process.argv[2] === 'p2' ? 'p2' : 'p1', first = +process.argv[3] || 1, count = +process.argv[4] || 4, MOVES = +process.argv[5] || 8, out = [], t0 = Date.now();
  for (let s = first; s < first + count; s++) { const n0 = out.length; let P = null; try { P = await runSeed(ctx, chip, s, MOVES, out); } catch (e) { out.push({ seed: s, rule: 'alive', what: 'the walk itself threw: ' + String(e.message || e).slice(0, 300) }); }
    console.log(`${chip} seed ${s}: ${P ? P.inst.map(i => i.spin !== undefined ? 's' + i.spin : 'p' + P.progs[i.prog].tag).join(' ') : '?'} - ${out.length - n0} breaches (${Math.round((Date.now() - t0) / 1000)} s)`); }
  console.log('checked: ' + JSON.stringify(seen));
  const kinds = {}; for (const o of out) { const k = o.rule + ': ' + (o.why || o.what || '').replace(/\d+/g, 'N').slice(0, 90); (kinds[k] = kinds[k] || []).push(o); }
  console.log('\n' + out.length + ' breaches, ' + Object.keys(kinds).length + ' kinds');
  for (const [k, L] of Object.entries(kinds).sort((x, y) => y[1].length - x[1].length)) { console.log('\n== ' + L.length + ' x ' + k); console.log(JSON.stringify(L[0]).slice(0, 1300)); }
  await b.close(); process.exit(out.length ? 1 : 0);
})();
