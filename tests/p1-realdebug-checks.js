// The debugger for a real P1 (v226: src/p1debug.js, src/p1debug-ui.js). The "real P1" here is tests/fake-p2.js's P1
// booter, which then RUNS the image it was given: src/p1sim.js on the serial wire (tests/lib/p1chip.js), so the debug
// interpreter, its kernel cog and the session over the wire are all the real things. The chip runs slower than a
// real one, so the session's timeouts are stretched (__p1dbgTimeout).
// Called from run.js; also alone: node tests/p1-realdebug-checks.js
const path = require('path'), fs = require('fs');
const D = path.join(__dirname, 'p1', 'dbg'), rd = n => fs.readFileSync(path.join(D, n), 'utf8');
const SERIAL = `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
OBJ
  ser : "FullDuplexSerial"
VAR
  long n
PUB main | c
  ser.start(31, 30, 0, 115200)
  ser.str(string("hello", 13))
  repeat
    n++
    ser.str(string("n="))
    ser.dec(n)
    ser.tx(13)
    c := ser.rxcheck
    if c => 0
      ser.str(string("key "))
      ser.hex(c, 2)
      ser.tx(13)
`;
module.exports = async function p1RealDebugChecks(ctx, DIST, check) {
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.addInitScript(() => { try { localStorage.setItem('spin2.dbgcol', '420'); } catch {} });      // (v264-pre8: the real P1's state is in the column beside the code - held wide here, so a row shows its value, its hex and its note as these checks read them)
  await page.addInitScript({ path: path.join(__dirname, 'fake-p2.js') });
  await page.addInitScript({ path: path.join(__dirname, 'lib', 'p1chip.js') });
  await page.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} window.__p1dbgTimeout = 1500; });
  await page.goto(DIST); await page.waitForFunction(() => window.editor && window.spin2download && window.spin2project && window.spin2p1dbg);
  const ev = (fn, arg, ms = 120000) => Promise.race([page.evaluate(fn, arg), new Promise(r => setTimeout(() => r({ timedOut: true }), ms))]);
  // the chip behind the port: the simulator's own sources, run in the page
  await ev(() => {
    const src = id => document.getElementById(id).textContent;
    const mk = new Function(src('p1rom-src') + '\n' + src('p1sim-src') + '\nreturn { P1, rom: Uint8Array.from(atob(P1_ROM_B64), c => c.charCodeAt(0)) };')();
    Object.assign(__fakeP2, { chip: 'p1', p1Run: (ram, push) => {
      const chip = P1Chip(mk.P1, mk.rom, ram, { baud: window.__chipBaud || 115200, freq: window.__chipFreq }); let on = true; window.__chip = chip;
      const tick = () => { if (!on) return; const t = performance.now(), acc = []; while (performance.now() - t < 12) acc.push(...chip.run(100000)); if (acc.length) push(new Uint8Array(acc)); setTimeout(tick, 0); }; tick();      // (a handful of bytes at a time, as a USB adapter gives them: an answer and an event together)
      return { write: b => chip.write(b), stop: () => { on = false; } };
    } });
  });
  const open = (files, top) => ev(({ files, top }) => { for (const [n, t] of Object.entries(files)) if (n !== top) spin2build.addFile(n, new TextEncoder().encode(t)); spin2project.openFile({ name: top }, new TextEncoder().encode(files[top]), { asTop: true }); }, { files, top });
  const state = () => ev(() => { const s = spin2p1dbg.state(); return s && { ...s, status: (document.getElementById('bp-status').textContent + ' | ' + document.getElementById('p1d-state').textContent), bar: !document.getElementById('p1d-bar').hidden, pane: document.getElementById('p1d-pane').hidden ? '' : document.getElementById('p1d-pane').innerText, path: (document.getElementById('callpath') || {}).textContent || '', mark: editor.debugLine, tab: spin2project.active && spin2project.active.name, run: document.getElementById('p1d-run').textContent, term: document.getElementById('term-out').textContent }; });
  const waitStop = async (after, ms = 90000) => { await page.waitForFunction(a => { const s = spin2p1dbg.state(); return s && s.stops.length && !s.stepping && s.seq > a; }, after, { timeout: ms }).catch(() => {}); await page.waitForFunction(() => !document.getElementById('p1d-pane').hidden && /pointers/i.test(document.getElementById('p1d-pane').innerText), null, { timeout: 20000 }).catch(() => {}); await page.waitForTimeout(150); return state(); };
  const press = async id => { const b = (await state()).seq; await ev(id => document.getElementById(id).click(), id); return waitStop(b); };
  const lineOf = (text, re) => text.split('\n').findIndex(l => re.test(l)) + 1;

  // ── a program that leaves P30 / P31 alone: breakpoint, stack, locals, VAR, steps, a second cog, pause ──
  const S1 = rd('session.spin'), LED = rd('session_led.spin');
  await open({ 'session.spin': S1, 'session_led.spin': LED }, 'session.spin');
  const btn = await ev(() => { const b = document.getElementById('tb-p1debug'); return { shown: getComputedStyle(b).display !== 'none', text: b.textContent }; });
  check('P1 debugger: with a .spin program the toolbar has + Debug, the second section of Load RAM (v263-pre7; it read Debug)', btn.shown && btn.text === '+ Debug', btn);
  const bl = lineOf(S1, /t := a \+ b/);
  await ev(l => editor.toggleBreakpoint(l - 1), bl);
  await ev(() => { spin2p1dbg.start(); });
  let d = await waitStop(0, 120000);
  const rsRead = () => ev(() => { const r = document.getElementById('p1d-state'), p = r.querySelector('.run-state'); return { shown: !r.hidden && r.offsetHeight > 0, state: r.dataset.state, label: p ? p.querySelector('b').textContent : '', where: p && p.querySelector('span') ? p.querySelector('span').textContent : '', hint: (r.querySelector('.rs-hint') || {}).textContent || '' }; });
  const rsB = await rsRead();   // (v227-pre25) the state badge at the breakpoint
  // (v227-pre26) VALUES on the real P1, at the breakpoint: the bar's own button; what the chip can give is over its name
  const vdump = async () => { const o = {}, pages = await ev(() => Math.ceil(editor.scroller.scrollHeight / Math.max(60, editor.scroller.clientHeight - 60))); for (let pgn = 0; pgn < pages; pgn++) { await ev(n => { editor.scroller.scrollTop = n * Math.max(60, editor.scroller.clientHeight - 60); }, pgn); await page.waitForTimeout(900);
      Object.assign(o, await ev(() => { const m = editor.valueMarks, o = {}; if (m && m.lines) for (const [l, a] of m.lines) o[l + 1] = a.map(k => [editor.buf.lines[l].slice(k.s, k.e), k.dot ? '-' : k.text, k.dir || 0]); return o; })); } return o; };
  const vg = (o, l, n) => ((o[l] || []).find(x => x[0] === n) || [])[1];
  await ev(() => document.getElementById('p1d-values').click()); await page.waitForFunction(() => editor.valuesMode, null, { timeout: 8000 }).catch(() => {});
  const vB = await vdump(), vBs = await ev(() => ({ spread: editor.valuesMode, real: !!(editor.valueMarks && editor.valueMarks.real), lit: document.getElementById('p1d-values').getAttribute('aria-pressed'), lit2: document.getElementById('values-btn').getAttribute('aria-pressed') }));
  const kl0 = lineOf(S1, /k \+= by/), ml = lineOf(S1, /sum := add2/);
  const vTag = await ev(l => { editor.scroller.scrollTop = Math.max(0, editor.tops[l - 1] - 80); return new Promise(r => setTimeout(() => { const m = editor.valueMarks, a = m && m.lines && m.lines.get(l - 1); r({ parts: a ? a.map(k => [editor.buf.lines[l - 1].slice(k.s, k.e), k.parts ? k.parts.map(p => p.cog) : null]) : null, chips: [...document.querySelectorAll('#p1d-values-cogs .val-cog')].map(c => +c.dataset.cog) }); }, 1200)); }, bl);
  check('Values on the real P1: a method\'s locals wear their cog\'s number (a, b and t in add2 are cog 0\'s) and the chips by the P1 debugger\'s Values button list that cog', vTag && vTag.parts && vTag.parts.length >= 2 && vTag.parts.every(x => JSON.stringify(x[1]) === '[0]') && vTag.chips.includes(0), vTag);
  check('Values on the real P1, stopped at the breakpoint in add2: the P1 debugger\'s bar has its own Values button (both buttons light), the lines spread, and the chip\'s values are over the names - the parameters a = 0 and b = 1, the caller\'s locals i = 1 and sum = 0 from main\'s frame, the VAR count = 0; a local of the method that runs in the OTHER cog (k in heart), which no stop has shown, is a gray dash',
    vBs.spread && vBs.real && vBs.lit === 'true' && vBs.lit2 === 'true' && vg(vB, bl, 'a') === '0' && vg(vB, bl, 'b') === '1' && vg(vB, ml, 'i') === '1' && vg(vB, ml, 'sum') === '0' && vg(vB, lineOf(S1, /count\+\+/), 'count') === '0' && vg(vB, kl0, 'k') === '-', { vBs, vB });
  check('P1 debugger: Debug builds the program with the debugger beside it, loads it into RAM, and it runs to the breakpoint in add2 - the bar shows, the line is marked, the status says the file, line and cog',
    d && d.bar && d.stops.length === 1 && d.stops[0].line === bl && d.stops[0].cog === 0 && d.mark === bl - 1 && new RegExp('session\\.spin line ' + bl + '\\b').test(d.status) && d.run === 'Continue' && d.info.size - d.info.plain === 1600 /* (v232: 1,544 and the 56 bytes of a COGINIT by way of the trap - a COGNEW that finds no cog free is said; v230-pre3: 1,484 and the two statements that tell the kernel where its hub buffers are, 12 bytes - the buffers themselves are VAR and not in the download) (v227: 1,516 less cog 7's Spin slot, 32; the kernel's own longs are not in it - it is parked in the stack's space - so v229's R with records, 14 longs, does not show here) */, d && { ...d, term: 0 });
  check('P1 debugger: the strip over the code has the call stack (main, add2), the panel add2\'s parameters and local by name (a = 0, b = 1), and the object\'s VAR (name = "abc")',
    d && /main[\s\S]*add2/.test(d.path) && /\ba\s+0\b/.test(d.pane) && /\bb\s+1\b/.test(d.pane) && /name\[8\]\s+97, 98, 99, 0/.test(d.pane) && /count\s+0/.test(d.pane), d && d.pane);
  const hov = (name, line, word) => ev(async ([name, line, word]) => { const dd = spin2project.docs.find(x => x.name === name); if (spin2project.active !== dd) spin2project.activate(dd); const r = await editor.debugValue(line - 1, word, null); return r && { title: r.title, detail: r.detail, note: r.note }; }, [name, line, word]);
  const hB = await hov('session.spin', bl, 'b'), hI = await hov('session.spin', lineOf(S1, /sum := add2/), 'i'), hT = await hov('session.spin', lineOf(S1, /total := sum/), 'total');
  check('P1 debugger: hovering names reads the chip - the parameter b = 1, main\'s local i = 1 from the caller\'s frame, the VAR total = 0; the notes are short ("cog 0 · caller · stopped")',
    hB && hB.title === 'b = 1' && hI && hI.title === 'i = 1' && /caller/.test(hI.note) && hT && hT.title === 'total = 0' && hT.note === 'stopped' && hB.note === 'cog 0 · stopped' && hI.note === 'cog 0 · caller · stopped', { hB, hI, hT });
  d = await press('p1d-step'); const l1 = d && d.stops[0].line;
  d = await press('p1d-step'); const l2 = d && d.stops[0].line, st2 = d && d.stops[0].stack.join('<');
  check('P1 debugger: Step goes to the next statement (the return line), then into twice() - the stack is twice < add2 < main', l1 === bl + 1 && l2 === lineOf(S1, /return x \* 2/) && st2 === 'twice<add2<main', { l1, l2, st2 });
  await ev(l => editor.toggleBreakpoint(l - 1), bl);                       // the breakpoint out
  d = await press('p1d-out'); const l3 = d && d.stops[0] && d.stops[0].line, st3 = d && d.stops[0] && d.stops[0].stack.join('<');
  check('P1 debugger: Out runs until twice() has returned; add2\'s return line ends with it, so the next statement is main\'s loop line again (i = 2)', st3 === 'main' && l3 === lineOf(S1, /sum := add2/), { l3, st3 });
  d = await press('p1d-over'); const l5 = d && d.stops[0] && d.stops[0].line;
  d = await press('p1d-over'); const l6 = d && d.stops[0] && d.stops[0].line;
  check('P1 debugger: with the breakpoint taken out, Over runs add2 whole - the loop line once more (i = 3), then the line after the loop', l5 === lineOf(S1, /sum := add2/) && l6 === lineOf(S1, /total := sum/), { l5, l6 });
  // on: it runs; the other cog's VAR moves while hovering; Pause stops the cogs at their next statements
  await ev(() => document.getElementById('p1d-run').click()); await page.waitForTimeout(2500);
  const rsR = await rsRead();
  // Values while it runs free: hub is read live - beats (the other cog's count) climbs and is green; main's locals come from cog 0's frame as the stop left it
  const vR1 = await vdump(); await page.waitForTimeout(1500); const vR2 = await vdump();
  const bl2 = lineOf(S1, /beats := k/), beat = o => (o[bl2] || []).find(x => x[0] === 'beats') || [];
  check('Values on the real P1, running free: VAR in hub is read from the chip while the program runs - beats is larger at the second look and green (it went up); main\'s local sum has a value, read from cog 0\'s frame where the stop left it; the breakpoint is still honoured afterwards (nothing was stopped to read these)',
    +beat(vR1)[1] > 0 && +beat(vR2)[1] > +beat(vR1)[1] && beat(vR2)[2] === 1 && /^\d+$/.test(vg(vR2, ml, 'sum') || '') && (await state()).running, { b1: beat(vR1), b2: beat(vR2), sum: vg(vR2, ml, 'sum'), i: vg(vR2, ml, 'i') });
  // (v228-pre12) a scroll asks for a reading at once: lines scrolled into view have their values within the second, not
  // when the timer after a slow reading says (it was up to 1.7 s here - and the check above then found no sum, once)
  { const lat = []; for (let q = 0; q < 8; q++) { await ev(() => { editor.scroller.scrollTop = 0; }); await page.waitForTimeout(700 + (q * 137) % 900);
      lat.push(await ev(l => new Promise(res => { const a0 = performance.now(); editor.scroller.scrollTop = Math.max(0, editor.tops[l - 1] - 40);
        const look = () => { const m = editor.valueMarks, a = m && m.lines && m.lines.get(l - 1); if (a && a.some(k => editor.buf.lines[l - 1].slice(k.s, k.e) === 'sum' && /^\d+$/.test(k.text))) return res(Math.round(performance.now() - a0)); if (performance.now() - a0 > 6000) return res(-1); setTimeout(look, 25); }; look(); }), ml)); }
    check('Values on the real P1, running free: lines scrolled into view have their values at once - eight times main\'s loop line is scrolled in from the top of the file and sum is over its name within 0.9 s each time',
      lat.every(x => x >= 0 && x <= 900), lat); }
  // (v228-pre6) what does not apply in the state is dimmed: it runs, so Step / Over / Out; no breakpoint is set, so Auto-continue
  { const dim = await ev(() => { const o = id => { const e = document.getElementById(id); return [e.disabled === true, +getComputedStyle(e).opacity]; }; const kl = document.getElementById('p1d-keep-label'); return { step: o('p1d-step'), over: o('p1d-over'), out: o('p1d-out'), run: o('p1d-run'), end: o('p1d-end'), keep: [kl.classList.contains('na'), +getComputedStyle(kl).opacity, document.getElementById('p1d-keep').disabled] }; });
    check('P1 debugger, running with no breakpoint set: Step, Over and Out do not apply and are DIMMED (disabled, at 0.4), Pause and End debugging are not; Auto-continue, which acts at breakpoints, is dimmed too but can still be ticked',
      dim && [dim.step, dim.over, dim.out].every(x => x[0] && x[1] < 0.5) && !dim.run[0] && dim.run[1] === 1 && !dim.end[0] && dim.end[1] === 1 && dim.keep[0] && dim.keep[1] < 0.6 && dim.keep[2] === false, dim); }
  // (v228-pre1) Chip, 30 Nov: locals of a cog that never stopped "show grey boxes until I hover over them" - Values now takes the first sample itself
  { const kv = o => (o[kl0] || []).find(x => x[0] === 'k') || []; let k1 = []; for (let q = 0; q < 10 && !/^\d+$/.test(k1[1] || ''); q++) { await page.waitForTimeout(800); k1 = kv(await vdump()); } await page.waitForTimeout(1200); const vR3 = await vdump(), k2 = kv(vR3), al = lineOf(S1, /t := a \+ b/);
    const sm = await ev(() => { const s = spin2p1dbg.session; return { seen: [...s.seen.keys()], n: spin2p1dbg.values.sampled.size, peeking: !!s.peeking }; });
    check('Values on the real P1, running free, NO HOVER: a local of the method running in the other cog, which no stop has shown (k in heart, cog 1), gets its value by itself - Values holds that cog a moment once for its frame - and then reads it live (larger at the next look, by a multiple of 3); by = 3; a method that is only CALLED (add2) keeps its dashes; everything still runs',
      /^\d+$/.test(k1[1] || '') && +k2[1] > +k1[1] && (+k2[1] - +k1[1]) % 3 === 0 /* (v231-pre2: BY a multiple of 3, not one itself. k is a local nobody sets: it starts as what the ROM's launch left in the new cog's stack - with or without the debugger - and that was a multiple of 3 by luck until the wrapper grew 16 bytes) */ && vg(vR3, kl0, 'by') === '3' && !/\d/.test(vg(vR3, al, 'a') || '') && sm.seen.includes(1) && (await state()).running, { k1, k2, by: vg(vR3, kl0, 'by'), a: vg(vR3, al, 'a'), AL: vR3[al], sm }); }
  await ev(() => { document.getElementById('p1d-values').click(); editor.scroller.scrollTop = 0; }); await page.waitForTimeout(400);
  const vOff = await ev(() => ({ spread: editor.valuesMode, marks: !!editor.valueMarks }));
  check('Values on the real P1: the button again turns it off - the lines close and the boxes go', !vOff.spread && !vOff.marks, vOff);
  // (v227-pre31) AUTO-CONTINUE (it was Keep going) AND THE HOVER, in Spin, on a CALLED method's parameter - Chip, 30 Nov 02:48:
  // "Without Values, could you hover over a deep method variable and see it update with Keep going?" The breakpoint in add2
  // (called from main's loop with i = 1, 2, 3): every look at b is live, so the tip asks again, and b is seen with more than
  // one of its values; the panel's own b changes too. Then the box unticked: the next stop stays.
  { const lab = await ev(() => document.getElementById('p1d-keep-label').textContent.trim());
    await ev(l => editor.toggleBreakpoint(l - 1), bl); await ev(() => spin2p1dbg.marks); await ev(() => { document.getElementById('p1d-keep').checked = true; document.getElementById('p1d-keep').dispatchEvent(new Event('change')); });
    const looks = [], panes = new Set(), states = new Set();
    // (v230: the looks are NOT evenly spaced - b goes 1, 2, 3 at the rate of the stops, and with the faster wire three stops took just the 450 ms between two looks: sixteen looks all saw 2)
    for (let q = 0; q < 16; q++) { await page.waitForTimeout(390 + (q * 53) % 170); const h = await ev(async l => { const r = await editor.debugValue(l - 1, 'b', null); return r && [r.live === true, (/^b = (-?\d+)/.exec(r.title || '') || [])[1] || null]; }, bl); looks.push(h);
      const pb = await ev(() => { const m = /\bb\s+(\d+)\b/.exec(document.getElementById('p1d-pane').innerText); return [m ? m[1] : null, document.getElementById('p1d-state').dataset.state]; }); if (pb[0] !== null) panes.add(pb[0]); states.add(pb[1]); }
    // (v230-pre8) AND STILL THE LOOKS CAN FALL IN STEP WITH THE STOPS: in a whole suite, with the knock's three bytes in front of each request, three
    // stops took as long as one look and sixteen looks all saw 1 (alone they see 1, 2, 3). If that is so, more looks at another pace, and the panel
    // read every 30 ms in the page meanwhile
    if (new Set(looks.filter(x => x && x[1] !== null).map(x => x[1])).size < 2 || panes.size < 2) {
      await ev(() => { window.__pb = new Set(); window.__pbT = setInterval(() => { const m = /\bb\s+(\d+)\b/.exec(document.getElementById('p1d-pane').innerText); if (m) window.__pb.add(m[1]); }, 30); });
      for (let q = 0; q < 24 && new Set(looks.filter(x => x && x[1] !== null).map(x => x[1])).size < 2; q++) { await page.waitForTimeout(110 + (q * 37) % 190); looks.push(await ev(async l => { const r = await editor.debugValue(l - 1, 'b', null); return r && [r.live === true, (/^b = (-?\d+)/.exec(r.title || '') || [])[1] || null]; }, bl)); }
      for (const v of await ev(() => { clearInterval(window.__pbT); return [...window.__pb]; })) panes.add(v);
      states.add(await ev(() => document.getElementById('p1d-state').dataset.state));
    }
    const seenB = new Set(looks.filter(x => x && x[1] !== null).map(x => x[1]));
    await ev(() => { document.getElementById('p1d-keep').checked = false; document.getElementById('p1d-keep').dispatchEvent(new Event('change')); });
    await page.waitForFunction(() => spin2p1dbg.state().stops.length === 1, null, { timeout: 30000 }).catch(() => {}); await page.waitForTimeout(1200);
    const stay = await ev(() => { const s = spin2p1dbg.state(); return { stops: s.stops.map(x => [x.cog, x.line]), seq: s.seq }; }); await page.waitForTimeout(900); const stay2 = await ev(() => spin2p1dbg.state().seq);
    check('P1 debugger, Auto-continue (the box that was Keep going) with a hover on a CALLED method\'s parameter, no Values: the breakpoint in add2 stops, shows and continues by itself; every look at b says live, so the tip goes on asking, and b is seen with more than one of its values (1, 2, 3 as main\'s loop calls it); the panel\'s b changes too; the badge stays RUNNING · SHOWING EACH STOP; unticked, the next stop at the breakpoint stays',
      lab === 'Auto-continue' && looks.length >= 16 && looks.every(x => x && x[0] === true) && seenB.size >= 2 && [...seenB].every(v => ['1', '2', '3'].includes(v)) && panes.size >= 2 && states.size === 1 && states.has('keep') && stay.stops.length === 1 && stay.stops[0][1] === bl && stay2 === stay.seq, { lab, looks, panes: [...panes], states: [...states], stay, stay2 });
    // (v229-pre1) ticked AT a stop (it stays there, above): that stop is sent on and the next ones come - it used to sit there
    // under a badge that said RUNNING · SHOWING EACH STOP until Continue was pressed (found on the QuickStart)
    { await ev(() => { document.getElementById('p1d-keep').checked = true; document.getElementById('p1d-keep').dispatchEvent(new Event('change')); });
      await page.waitForFunction(q => spin2p1dbg.state().seq >= q + 4, stay.seq, { timeout: 40000 }).catch(() => {});
      const on2 = await ev(() => ({ seq: spin2p1dbg.state().seq, badge: document.getElementById('p1d-state').dataset.state }));
      await ev(() => { document.getElementById('p1d-keep').checked = false; document.getElementById('p1d-keep').dispatchEvent(new Event('change')); });
      await page.waitForFunction(() => spin2p1dbg.state().stops.length === 1, null, { timeout: 30000 }).catch(() => {}); await page.waitForTimeout(1200);
      check('P1 debugger, Auto-continue ticked while a cog stands at a breakpoint: that stop is sent on and the stops go on coming (the badge RUNNING · SHOWING EACH STOP is true at once)', on2.seq >= stay.seq + 4 && on2.badge === 'keep', { on2, was: stay.seq }); }
    // as it was for what follows: the breakpoint out, running
    await ev(l => editor.toggleBreakpoint(l - 1), bl); await ev(() => spin2p1dbg.marks); await ev(() => document.getElementById('p1d-run').click()); await page.waitForTimeout(2500); }
  check('P1 debugger, the state badge: a row over the bar says AT A BREAKPOINT with the cog, file and line; after Continue it says RUNNING and how to pause or set a breakpoint',
    rsB.shown && rsB.state === 'break' && rsB.label === 'AT A BREAKPOINT' && rsB.where === 'cog 0 · session.spin line ' + bl && rsB.hint === '' && rsR.state === 'running' && rsR.label === 'RUNNING' && /Pause \(F5\)/.test(rsR.hint) && /breakpoint/.test(rsR.hint), { rsB, rsR });
  let r1 = await state(); const hb1 = await hov('session.spin', 1, 'beats'); await page.waitForTimeout(2500); const hb2 = await hov('session.spin', 1, 'beats');
  const num = h => h ? +(/= (-?\d+)/.exec(h.title) || [])[1] : NaN;
  check('P1 debugger: Continue lets it run (the button reads Pause, no line is marked); hovering beats while it runs reads the second cog\'s count from the chip, larger the second time',
    r1 && r1.running && r1.run === 'Pause' && r1.mark === null && num(hb2) > num(hb1) && num(hb1) > 0, { run: r1 && r1.run, hb1, hb2 });
  await ev(() => spin2p1dbg.session.seen.delete(1));   // (v228-pre1: Values has sampled cog 1 by now - for this check it is a cog no stop has shown)
  const kl = lineOf(S1, /k \+= by/), hk1 = await hov('session.spin', kl, 'k'); await page.waitForTimeout(2500); const hk2 = await hov('session.spin', kl, 'k'), hby = await hov('session.spin', kl, 'by');
  const still = await state();
  check('P1 debugger: hovering a LOCAL of a method that is running in another cog (heart, in cog 1, never stopped) - the cog is held for a moment to find its frame and read k, then k is read live from that frame (it has moved on the second time, by a multiple of 3) and the parameter by = 3; nothing is left stopped',
    hk1 && hk2 && /^k = -?\d+/.test(hk1.title) && hk1.note === 'cog 1 · held a moment' && hk2.note === 'cog 1 · live' && num(hk2) !== num(hk1) && (num(hk2) - num(hk1)) % 3 === 0 && hby && hby.title === 'by = 3' && /^parameter · hub/.test(hby.detail[1]) && /^local · hub/.test(hk2.detail[1]) && still && still.running && !still.stepping, { hk1, hk2, hby, running: still && still.running });
  d = await press('p1d-run');
  check('P1 debugger: Pause stops it at a statement of the program (a line of session.spin or of its object marked)', d && d.stops.length >= 1 && d.mark !== null && /session/.test(d.stops[0].file), d && d.stops);
  // the pins: the kernel reads INA and samples it over time
  await ev(() => document.getElementById('p1d-run').click()); await page.waitForTimeout(500);
  const cap = await ev(async () => { const s = spin2p1dbg.session, p = await s.pins(), c = await s.capture(8000, 1 << 16); let flips = 0; for (let i = 1; i < c.samples.length; i++) if ((c.samples[i] ^ c.samples[i - 1]) >>> 16 & 1) flips++; return { dir: (p.ina >>> 31 & 1), n: c.samples.length, flips, us: c.seconds * 1e6 }; });
  check('P1 debugger: the pins - INA read from the chip (P31 idle high) and a capture of 200 samples (the hub buffer, as a download has it when nothing else is asked) 100 µs apart from a change on P16, in which P16 (the LED the program toggles) goes on toggling', cap && cap.dir === 1 && cap.n === 200 && cap.flips >= 2 && Math.abs(cap.us - 100) < 1, cap);
  await ev(() => spin2panes.show('pins', true) /* (v264-pre8: the pins are the row's Pins pane) */);
  const live0 = await ev(() => !document.getElementById('p1d-pinlive') && !document.querySelector('.p1d-live'));
  const idle = await ev(async () => { const s = spin2p1dbg.session; let quiet = false; for (let k = 0; k < 40 && !quiet; k++) { const a0 = s.lastAsk, q = s.pinsIdle(); if (q) { await q; quiet = s.lastAsk === a0 && s.lastIdle > 0; break; } await new Promise(r => setTimeout(r, 25)); }      /* (v265: one idle reading of our own, and lastAsk before and after it - half a second without ANY other ask was not sure beside other units) */ const p = s.pins(), aside = s.pinsIdle() === null; await p; return { quiet, aside }; });
  check('P1 debugger (v265-pre2): no Live tick - the pins are read by themselves while the Pins pane is open, and that reading takes no turn on the wire: it is no "ask" to the look for a stopped cog (lastAsk untouched by it) and it stands aside while any other request is out', live0 && idle && idle.quiet && idle.aside, { live0, idle });
  const seen = new Set(); for (let i = 0; i < 40 && seen.size < 2; i++) { await page.waitForTimeout(400); const t = await ev(() => { const r = document.getElementById('p1d-pinrow'); return r ? r.textContent : ''; }); if (/^[01 ]{35}$/.test(t)) seen.add(t[16]); }
  const hdr = await ev(() => document.getElementById('p1d-pinsbox').innerText);
  check('P1 debugger: Pins shows the 32 pins under their numbers and reads them again by itself while the program runs - P16, which the program toggles, is seen both low and high without anything being pressed', seen.size === 2 && /31\s+24\s+23\s+16\s+15\s+8\s+7\s+0/.test(hdr) /* (v262, lane 3; his word of 25 Dec 22:39: the pins stand in two rows of sixteen, so the numbers are no longer on one line with one space between the bytes) */, { seen: [...seen], hdr: hdr.slice(0, 200) });
  // the trigger: a pattern over the pins, set with the circles
  const tg = await ev(async () => { const s = spin2p1dbg.session, r = [], one = async (m, w) => { const c = await s.capture(2000, m, w), b = c.samples.map(x => x >>> 16 & 1).join(''); return { b0: b[0], run: b.indexOf(b[0] === '1' ? '0' : '1'), w: c.waited }; };
    r.push(await one(1 << 16, 1 << 16), await one(1 << 16, 1 << 16), await one(1 << 16, 0), await one(1 << 16, 0), await one((1 << 16 | 1 << 31) >>> 0, (1 << 16 | 1 << 31) >>> 0)); return r; });
  check('P1 debugger: a capture triggered by a pattern - P16 high starts on its rising edge and P16 low on its falling edge, the same number of samples to the next edge each time (locked), and P16 high with P31 high (the idle line in) is the same again', tg && tg.length === 5 && tg[0].b0 === '1' && tg[1].b0 === '1' && tg[2].b0 === '0' && tg[3].b0 === '0' && tg[4].b0 === '1' && tg.every(x => !x.w && x.run > 2 && Math.abs(x.run - tg[0].run) <= 1) && tg[0].run === tg[1].run && tg[2].run === tg[3].run, tg);
  const circ = await ev(async () => { const el = () => document.querySelector('#p1d-trig .tr[data-p="16"]'), st = () => el().className.slice(-1), seen = [st()]; for (let i = 0; i < 3; i++) { el().click(); seen.push(st()); } el().click(); el().click(); let sent = null; const s = spin2p1dbg.session, was = s.capture; s.capture = function (c, m, w) { sent = [m >>> 0, w >>> 0]; return was.apply(this, arguments); };
    document.getElementById('p1d-cap-go').click(); for (let i = 0; i < 100 && !document.getElementById('p1d-cap'); i++) await new Promise(r => setTimeout(r, 100)); delete s.capture; return { seen, sent, n: document.querySelectorAll('#p1d-trig .tr').length, say: document.getElementById('p1d-trigsay').textContent, drew: !!document.getElementById('p1d-cap'), still: st(), tip: el().title }; });
  check('P1 debugger: the trigger is a circle over each of the 32 pins, clicked through 0 (green), 1 (red) and x (hollow), its tip saying which - P16 set to 1 and Capture pressed asks for that pin high and no other, the capture is drawn, and the circle is still as it was set', circ && circ.n === 32 && circ.seen.join('') === 'x01x' && circ.sent && circ.sent[0] === 0x10000 && circ.sent[1] === 0x10000 && circ.drew && circ.still === '1' && /P16 is set to 1 \(high\) - red/.test(circ.tip) && /when P16=1$/.test(circ.say), circ);
  await ev(() => spin2panes.show('pins', true) /* (v264-pre8: the pins are the row's Pins pane) */);
  // End debugging: detached, the program runs on
  await ev(() => document.getElementById('p1d-end').click()); await page.waitForFunction(() => !spin2p1dbg.active, null, { timeout: 30000 }).catch(() => {});
  const e1 = await ev(() => ({ active: spin2p1dbg.active, bar: !document.getElementById('p1d-bar').hidden, st: document.getElementById('bp-status').textContent, flips0: __chip.p.ram[0] }));
  const o1 = await ev(() => __chip.p.pinOut >>> 16 & 1); await page.waitForTimeout(400); let moved = false; for (let i = 0; i < 20 && !moved; i++) { await page.waitForTimeout(100); moved = (await ev(() => __chip.p.pinOut >>> 16 & 1)) !== o1; }
  check('P1 debugger: End debugging takes the breakpoints out and hides the bar; the program runs on (P16 still toggles)', e1 && !e1.active && !e1.bar && /Debugging ended/.test(e1.st) && moved, { e1, moved });

  // ── a program that prints through FullDuplexSerial on P30: its text comes through the kernel ──
  const FDS = fs.readFileSync(path.join(__dirname, 'p1', 'FullDuplexSerial.spin'), 'latin1');
  await ev(() => spin2project.closeAll && spin2project.closeAll());
  await open({ 'talk.spin': SERIAL, 'FullDuplexSerial.spin': FDS }, 'talk.spin');
  await ev(() => { for (const l of [...editor.breakpoints]) editor.toggleBreakpoint(l); spin2p1dbg.start(); });
  await page.waitForFunction(() => /n=5\b/.test(document.getElementById('term-out').textContent), null, { timeout: 120000 }).catch(() => {});
  let t = await state();
  check('P1 debugger: a program printing with FullDuplexSerial on P30 - its object is passed through the debugger (the status says so) and its text shows in the Terminal as ever, with none of the debugger\'s own traffic in it',
    t && /hello\nn=1\nn=2\nn=3\nn=4\nn=5/.test(t.term) && !/[\x02!]|[0-9A-F]{16}/.test(t.term.replace(/^.*\n/, '')) && /FullDuplexSerial|fullduplexserial/.test(t.status), t && { term: t.term.slice(0, 200), status: t.status });
  await ev(() => { const o = document.getElementById('term-out'); o.focus(); o.dispatchEvent(new KeyboardEvent('keydown', { key: 'A', bubbles: true })); });
  await page.waitForFunction(() => /key 41/.test(document.getElementById('term-out').textContent), null, { timeout: 60000 }).catch(() => {});
  t = await state();
  check('P1 debugger: a key typed in the Terminal reaches the program through the debugger (it answers "key 41")', t && /key 41/.test(t.term), t && t.term.slice(-120));
  const nl = lineOf(SERIAL, /n\+\+/);
  const b0 = (await state()).seq; await ev(l => { const dd = spin2project.docs.find(x => x.name === 'talk.spin'); if (spin2project.active !== dd) spin2project.activate(dd); editor.toggleBreakpoint(l - 1); }, nl);
  d = await waitStop(b0);
  check('P1 debugger: a breakpoint set while it runs and prints flat out is planted (requests are repeated until one gets through) and stops it', d && d.stops.length === 1 && d.stops[0].line === nl && /\bn\s+\d+/.test(d.pane), d && { stops: d.stops, retries: d.retries, asked: d.asked });
  d = await press('p1d-step'); d = await press('p1d-step'); const inFds = d && d.stops[0];
  check('P1 debugger: stepping into ser.str() opens FullDuplexSerial.spin at its str method (its lines are where they were: the passing-through is added after them)', inFds && /FullDuplexSerial/i.test(inFds.file) && inFds.stack.join('<').toLowerCase() === 'str<main' && d.tab === 'FullDuplexSerial.spin', { inFds, tab: d && d.tab });
  // Stop (the toolbar's): the P1 is reset, the session is over
  await ev(() => spin2download.stop()); await page.waitForTimeout(600);
  const e2 = await ev(() => ({ active: spin2p1dbg.active, bar: !document.getElementById('p1d-bar').hidden, mark: editor.debugLine }));
  check('P1 debugger: Stop resets the P1 and the session ends - the bar gone, no line marked', e2 && !e2.active && !e2.bar && e2.mark === null, e2);

  // ── (v227) cogs 0..6 have slots; cog 7 is the kernel and has none (Chip: "We'd just scan 0..6") - cog 6's is the LAST one ──
  await ev(() => spin2project.closeAll && spin2project.closeAll());
  const SEVEN = 'CON\n  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\nVAR\n  long stk[6 * 24]\n  long hits\nPUB main | n\n  repeat n from 0 to 4\n    cognew(idle, @stk[n * 24])\n  cognew(last(7), @stk[5 * 24])\n  repeat\nPUB idle\n  repeat\nPUB last(a) | t\n  repeat\n    t := a + hits\n    hits++\n';
  await open({ 'seven.spin': SEVEN }, 'seven.spin');
  const sl = lineOf(SEVEN, /t := a \+ hits/);
  await ev(l => { for (const b of [...editor.breakpoints]) editor.toggleBreakpoint(b); editor.toggleBreakpoint(l - 1); spin2p1dbg.start(); }, sl);
  d = await waitStop(0, 180000);
  const first7 = d && { stops: d.stops, pane: d.pane, info: d.info };
  // (v230) THE LIST is raw: two bytes of bits (bit c: Spin cog c stopped; bit 7 + c: PASM cog c in its monitor), then five words a stopped Spin cog, one a PASM cog
  const st7 = await ev(() => { const S = b => P1Debug.Session.status(Uint8Array.from(b)); const a = S([0, 0]), b = S([0x40, 0, 0x2C, 0x06, 0x00, 0x07, 0xF0, 0x06, 0x40, 0x06, 0x10, 0x00]), c = S([0, 0x20, 0x05, 0x02]), d = S('0'.repeat(32)), e = S([0x40, 0, 0x2C, 0x06]);
    return { none: !!a && a.length === 8 && a.every(x => x === null), six: !!b && b.length === 8 && !!b[6] && b[6].pcurr === 0x62C && b[6].dcurr === 0x700 && b[7] === null && b.slice(0, 6).every(x => x === null), pasm: !!c && !!c.pasm && c.pasm.length === 8 && c.pasm[6] === 0x205 && c.pasm[7] === 0, old: d, old2: e }; });
  d = await press('p1d-step'); const second7 = d && d.stops;
  d = await press('p1d-step'); const third7 = d && d.stops;
  check('P1 debugger, seven cogs: the program\'s seventh cog - cog 6, the last beside the debugger\'s own cog 7 - stops at its breakpoint (its slot is the last of the array, found by counting back from the trap\'s code), its parameter reads a = 7, and two Steps go on from there in cog 6 (its "go" reaches it; the code after the slots is whole)',
    first7 && first7.stops.length === 1 && first7.stops[0].cog === 6 && first7.stops[0].line === sl && /\ba\s+7\b/.test(first7.pane) && second7 && second7.length === 1 && second7[0].cog === 6 && second7[0].line === sl + 1 && third7 && third7.length === 1 && third7[0].cog === 6 && third7[0].line === sl, { first7, second7, third7 });
  // (v227) the stale event in the gap: with other cogs stopping on a step's temporary breakpoints the kernel tells of every
  // stopped cog again - the stepping one at its OLD place - and one such event between the step's planting ("M") and the
  // answer to its "G" was taken for the step's end (the QuickStart, 29 Nov 2026: two presses a line). Here that event is
  // put in the gap by hand: the kernel's own word on the cogs as they stand, fed back right after the M is answered.
  const gap = await ev(async sl => { const S = spin2p1dbg.session, line = () => { const st = S.stopped.get(6); return st ? st.line : null; };
    const wait = async () => { for (let k = 0; k < 150; k++) { await new Promise(r => setTimeout(r, 100)); if (S.stopped.has(6) && !S.step) { await new Promise(r => setTimeout(r, 300)); return line(); } } return 'no stop'; };
    const out = { start: line(), lines: [], fed: 0 };
    for (let n = 0; n < 4; n++) {
      // (v230: the planting and the go are ONE request now - the kernel's word as the cogs WERE comes in while that request is out, before its answer)
      const body = await S.list(), W = S.o.write; let fed = false;
      S.o.write = function (bytes) { const p = W.call(this, bytes); let go = false, k0 = 0; while (bytes[k0] === 255) k0++; /* (v230-pre5: the knock's $FF bytes come first) */ for (let i = k0 + 3; i < bytes.length - 2; ) { const o = bytes[i]; if (o & 0x80) i += 3; else if (o === 1) i += 4 + bytes[i + 3]; else if (o === 12) i += 2 + 3 * bytes[i + 1]; else if (o === 4) { go = true; break; } else break; }
        if (!fed && go) { fed = true; out.fed++; S.feed(Uint8Array.from([2, 0x21, ...body, 10])); } return p; };
      try { await S.stepCog(6, 'into'); } finally { S.o.write = W; }
      out.lines.push(await wait());
    }
    return out; }, sl);
  check('P1 debugger, seven cogs: a Step is one statement and its line even when the kernel\'s word on the cogs as they WERE arrives while the step\'s planting and its "go" are on their way (it said the stepping cog was still at its old place, and that was taken for the step\'s end - two presses a line on the QuickStart); four Steps go ' + 'line, next, line, next',
    gap && gap.fed === 4 && gap.start === sl && JSON.stringify(gap.lines) === JSON.stringify([sl + 1, sl, sl + 1, sl]), gap);
  check('P1 debugger: the kernel tells of cogs 0..6 (two bytes of bits, then five words for each stopped Spin cog and one for each PASM cog in its monitor) and the app keeps eight places with cog 7 empty; a list whose length does not fit its bits is not taken for one',
    st7 && st7.none && st7.six && st7.pasm && st7.old === null && st7.old2 === null, st7);
  // (v228-pre2) BREAKPOINTS PER COG on the chip: idle's "repeat" is run by cogs 1..5; its breakpoint for COG 3 stops cog 3 alone -
  // the other four come to the same bytecode, are held for the moment it takes to see which cog it is, and are sent on
  { const il = lineOf(SEVEN, /PUB idle/) + 1;
    await ev(l => { for (const b of [...editor.breakpoints]) editor.toggleBreakpoint(b); editor.setBreakpointCogs(l - 1, 1 << 3); }, il); await ev(() => spin2p1dbg.marks);
    const pc = []; for (let q = 0; q < 3; q++) { d = await press('p1d-run'); pc.push(d && d.stops.map(x => [x.cog, x.line])); }
    const st = await ev(() => (document.getElementById('bp-status').textContent + ' | ' + document.getElementById('p1d-state').textContent));
    await ev(l => editor.setBreakpointCogs(l - 1, 1 << 5 | 1 << 1), il); await ev(() => spin2p1dbg.marks);
    const pc2 = new Set(); for (let q = 0; q < 2; q++) { d = await press('p1d-run'); for (const x of (d && d.stops) || []) pc2.add(x.cog); }
    check('P1 debugger, a breakpoint for ONE COG on the chip: idle\'s "repeat", which cogs 1..5 all run, with its breakpoint set for cog 3 - three Continues each stop cog 3 there and no other cog (the others reach it, are seen not to be meant and sent on), and the status says cog 3 at a breakpoint; set for cogs 1 and 5 instead, only those two are ever stopped there',
      pc.length === 3 && pc.every(s => s && s.length === 1 && s[0][0] === 3 && s[0][1] === il) && /AT A BREAKPOINTcog 3 /.test(st) && pc2.size >= 1 && [...pc2].every(c => c === 1 || c === 5), { pc, st, pc2: [...pc2], il });
    await ev(() => { for (const b of [...editor.breakpoints]) editor.toggleBreakpoint(b); }); await ev(() => spin2p1dbg.marks); }
  // (v228-pre4) A BREAKPOINT'S RULE on the chip: "hits++" in last(), which cog 6 runs. With a condition the cog still comes
  // to the breakpoint each time round; the app reads what the condition names, and sends the cog on unless it holds.
  { const hl = sl + 1, hitsOf = x => { const m = x && /\bhits\s+(-?\d+)/.exec(x.pane || ''); return m ? +m[1] : null; }, stat = () => ev(() => (document.getElementById('bp-status').textContent + ' | ' + document.getElementById('p1d-state').textContent));
    await ev(l => { for (const b of [...editor.breakpoints]) editor.toggleBreakpoint(b); editor.setBreakpointRule(l - 1, { when: 'hits // 4 == 1 and a == 7' }); }, hl); await ev(() => spin2p1dbg.marks);
    const r1 = []; for (let q = 0; q < 2; q++) { d = await press('p1d-run'); r1.push(d && [d.stops.map(x => x.cog + ':' + x.line).join(), hitsOf(d)]); }
    const st1 = await stat();
    check('P1 debugger, a breakpoint with a RULE on the chip: "hits // 4 == 1 and a == 7" on "hits++" stops cog 6 there with hits one more than a multiple of four, twice running (four apart: the three passes between were sent on), and the status says "when ..." and the pass',
      r1.length === 2 && r1.every(x => x && x[0] === '6:' + hl && x[1] % 4 === 1) && r1[1][1] === r1[0][1] + 4 && /AT A BREAKPOINTcog 6 · \S+ line \d+ \(when hits \/\/ 4 == 1 and a == 7 · pass 2\)/.test(st1), { r1, st1, hl });
    await ev(l => editor.setBreakpointRule(l - 1, { every: 3 }), hl); await ev(() => spin2p1dbg.marks);
    const r2 = []; for (let q = 0; q < 2; q++) { d = await press('p1d-run'); r2.push(d && [d.stops.map(x => x.cog + ':' + x.line).join(), hitsOf(d)]); }
    const st2 = await stat();
    await ev(l => editor.setBreakpointRule(l - 1, { when: 'hits > 0 and nosuch == 1' }), hl); await ev(() => spin2p1dbg.marks);
    d = await press('p1d-run'); const r3 = d && d.stops.map(x => x.cog + ':' + x.line).join(), st3 = await stat();
    check('P1 debugger, a breakpoint with a COUNT on the chip (the long wait before this check is split in two so the suite\'s stall watch sees it move): "every 3" stops cog 6 three passes on, and three again, saying pass 3 and pass 6; a condition with a name that is not the program\'s stops it at the next pass and the status says which name',
      r1.length === 2 && r1[1] && r2.length === 2 && r2.every(x => x && x[0] === '6:' + hl) && r2[0][1] === r1[1][1] + 3 && r2[1][1] === r2[0][1] + 3 && /\(pass 6, every 3\)/.test(st2) && r3 === '6:' + hl && /COULD NOT BE WORKED OUT: nosuch is not a name/.test(st3), { r1, r2, st2, r3, st3, hl });
    await ev(() => { for (const b of [...editor.breakpoints]) editor.toggleBreakpoint(b); }); await ev(() => spin2p1dbg.marks); }
  const sz = first7 && first7.info ? first7.info.size - first7.info.plain : -1;
  await ev(() => spin2download.stop()); await page.waitForTimeout(600);

  // (v229-pre1) THE FIRST SAMPLE WITH MANY COGS IN ONE METHOD: five cogs in idle(id) | c, none ever stopped. Values takes a
  // sample of each. It used to end a look after three stops of cogs it had seen - with three seen cogs coming round, at once -
  // and never look again: on the QuickStart cogs 1, 3 and 4 had their values and 2 and 5 never.
  { await ev(() => spin2project.closeAll && spin2project.closeAll());
    const FIVE = 'CON\n  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\nVAR\n  long stk[5 * 24]\nPUB main | n\n  repeat n from 0 to 4\n    cognew(idle(n + 1), @stk[n * 24])\n  repeat\nPUB idle(id) | c\n  repeat\n    c += id\n';
    await open({ 'five.spin': FIVE }, 'five.spin');
    await ev(() => { for (const b of [...editor.breakpoints]) editor.toggleBreakpoint(b); spin2p1dbg.start(); });
    await page.waitForFunction(() => spin2p1dbg.session && spin2p1dbg.session.running && !document.getElementById('p1d-bar').hidden, null, { timeout: 120000 }).catch(() => {});
    check('P1 debugger: a program with five cogs in one method is loaded with the debugger and runs, no breakpoint set', await ev(() => !!(spin2p1dbg.session && spin2p1dbg.session.running)), await state());
    await ev(() => { if (!editor.valuesMode) document.getElementById('p1d-values').click(); });
    const il = lineOf(FIVE, /c \+= id/);
    const cogsOf = () => ev(async l => { editor.scroller.scrollTop = Math.max(0, editor.tops[l - 1] - 60); await new Promise(r => setTimeout(r, 700)); const m = editor.valueMarks, a = m && m.lines && m.lines.get(l - 1), k = a && a.find(k => editor.buf.lines[l - 1].slice(k.s, k.e) === 'id'); return k && k.parts ? k.parts.map(p => [p.cog, p.text]) : []; }, il);
    let got = []; for (let q = 0; q < 45; q++) { await page.waitForTimeout(2000); got = await cogsOf(); if (got.length >= 5) break; if (q === 20) check('P1 debugger, the first sample of five cogs in one method: under way (the first cogs have their values)', got.length >= 1, got); }
    check('Values on the real P1, five cogs in one method and none ever stopped: every one of them is sampled - id over its name is 1, 2, 3, 4, 5 for cogs 1 to 5 (a look no longer ends because three cogs it has seen came by)',
      got.length === 5 && got.every(([c, t]) => String(c) === String(t) && c >= 1 && c <= 5), { got, seen: await ev(() => [...spin2p1dbg.session.seen.keys()]) });
    await ev(() => { if (editor.valuesMode) document.getElementById('p1d-values').click(); }); await ev(() => spin2download.stop()); await page.waitForTimeout(600); }

  // ── a program on the RC clock (no _clkmode): loaded and debugged at 19,200 baud, the kernel measuring the bit time ──
  await ev(() => spin2project.closeAll && spin2project.closeAll());
  const RC = 'VAR\n  long n\nPUB main\n  dira[16]~~\n  repeat\n    n++\n    !outa[16]\n';
  await open({ 'rc.spin': RC }, 'rc.spin');
  await ev(() => { __fakeP2.p1AnyBaud = true; window.__chipBaud = 19200; window.__chipFreq = 13_700_000; for (const l of [...editor.breakpoints]) editor.toggleBreakpoint(l); editor.toggleBreakpoint(5); spin2p1dbg.start(); });      // (the chip's RC oscillator really runs at 13.7 MHz, not the 12 MHz the program believes)
  d = await waitStop(0, 180000);
  const rc = await ev(() => ({ opens: __fakeP2.opens.slice(-3), link: spin2p1dbg.state() && spin2p1dbg.state().info.link, st: document.getElementById('bp-status').textContent }));
  check('P1 debugger: a program with no clock settings (RCFAST, here really 13.7 MHz) - it is loaded at 19,200 baud without the port being opened again after (that would reset a real P1), the debugger measures its bit time from the app\'s "U"s, and the breakpoint stops it',
    d && d.stops.length === 1 && d.stops[0].line === 6 && rc && rc.link.auto && rc.link.baud === 19200 && rc.opens[rc.opens.length - 1] === 19200 && /\bn\s+\d+/.test(d.pane), { stops: d && d.stops, rc });
  await ev(() => { spin2download.stop(); }); await page.waitForTimeout(600);
  await ev(() => { __fakeP2.p1AnyBaud = false; window.__chipBaud = 115200; window.__chipFreq = undefined; });

  // (v228-pre7) HOW A NAME IS SHOWN, SAID IN THE SOURCE - {hex} {sdec} {zstr} ... after a name. On the chip a string a
  // pointer points at is read over the wire where it points.
  { await ev(() => spin2project.closeAll && spin2project.closeAll());
    const TAGS = 'CON\n  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\nVAR\n  long total {hex}\n  word w {sdec}\n  byte name[8] {zstr}\nPUB main | i, p {zstr}\n  bytemove(@name, @hello, 6)\n  p := @hello\n  repeat\n    i++\n    total := i\n    w := -i\n    p := p\nDAT\nhello   byte "Hello", 0\n';
    await open({ 'tags.spin': TAGS }, 'tags.spin'); const tl = lineOf(TAGS, /p := p/), dl = lineOf(TAGS, /PUB main/);
    await ev(l => { for (const b of [...editor.breakpoints]) editor.toggleBreakpoint(b); editor.setBreakpointRule(l - 1, { every: 3 }); spin2p1dbg.start(); }, tl);
    d = await waitStop(0, 180000);
    await ev(() => { if (!editor.valuesMode) document.getElementById('p1d-values').click(); }); await page.waitForFunction(() => editor.valuesMode, null, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(1500); const tv = await vdump(), tst = await ev(() => document.getElementById('p1d-state').textContent);
    await ev(() => { if (editor.valuesMode) document.getElementById('p1d-values').click(); });
    const ti = +vg(tv, lineOf(TAGS, /total := i/), 'i'), th = '$' + (ti >>> 0).toString(16).toUpperCase().padStart(8, '0');      // (i is whatever the loop had come to when the breakpoint went in)
    check('P1 debugger, how a name is shown said in the source (on the chip): stopped in the loop with i = n, "long total {hex}" shows n as $ and eight digits, "word w {sdec}" shows -n (not 65536 - n), "byte name[8] {zstr}" shows "Hello" - the bytes are the string - and the local "p {zstr}", which holds @hello, shows "Hello" read from where it points, at its declaration and at its use',
      d && d.stops.length === 1 && /pass 3, every 3/.test(tst) && ti > 0 && vg(tv, lineOf(TAGS, /long total/), 'total') === th && vg(tv, lineOf(TAGS, /word w/), 'w') === String(-ti) && vg(tv, lineOf(TAGS, /byte name/), 'name') === '"Hello"' && vg(tv, dl, 'p') === '"Hello"' && vg(tv, tl, 'p') === '"Hello"' && vg(tv, lineOf(TAGS, /total := i/), 'total') === th,
      { stops: d && d.stops, tst, ti, th, tv });
    await ev(() => { for (const b of [...editor.breakpoints]) editor.toggleBreakpoint(b); spin2download.stop(); }); await page.waitForTimeout(600); }

  // ── a program whose own driver holds P30: said, not left hanging ──
  await ev(() => spin2project.closeAll && spin2project.closeAll());
  await open({ 'own.spin': fs.readFileSync(path.join(__dirname, 'p1', 'tx_serial.spin'), 'utf8') }, 'own.spin');
  await ev(() => { window.__p1dbgTimeout = 400; spin2p1dbg.start(); });
  await page.waitForFunction(() => /does not answer|with the debugger|did not/.test(document.getElementById('bp-status').textContent), null, { timeout: 120000 }).catch(() => {});
  // (v230) THE NEW KERNEL ANSWERS IN ONE RUN, and on the simulated chip the app's next request costs the chip no time (no USB
  // adapter's 16 ms between): the start's last exchange - the list after dbg_begin - can be answered before the program's cog
  // has taken P30 (on a slower machine it is: a tick of the chip is a shorter stretch of its time). Then the start says loaded,
  // as it does for any program that takes the pin later, and it is the FIRST REQUEST AFTER that is not answered: Pause asks.
  const late = await ev(() => { if (!spin2p1dbg.active) return false; document.getElementById('p1d-run').click(); return true; });
  if (late) await page.waitForFunction(() => /does not answer|did not/.test(document.getElementById('bp-status').textContent), null, { timeout: 120000 }).catch(() => {});
  const e3 = await ev(() => ({ st: document.getElementById('bp-status').textContent, active: spin2p1dbg.active, bar: !document.getElementById('p1d-bar').hidden }));
  check('P1 debugger: a program whose own serial code holds P30 high - the debugger cannot be heard, and the status says so and why (at the start, or at the first request after it when the start\'s last answer got out before the program\'s cog took the pin); the session is ended and its bar gone', e3 && /does not answer/.test(e3.st) && /P30/.test(e3.st) && !e3.active && !e3.bar, { ...e3, late });
  check('P1 debugger: no page errors', errs.length === 0, errs.slice(0, 3));
  await ev(() => { spin2project.closeAll && spin2project.closeAll(); spin2project.openFile({ name: 'x.spin2' }, new TextEncoder().encode('PUB go()\n  repeat\n'), { asTop: true }); }); await page.waitForTimeout(300);      // (the checks after this file in run.js start from a P2 top file)
  await page.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0;
  await module.exports(ctx, 'file://' + path.resolve(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, detail) => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '\n     ' + JSON.stringify(detail).slice(0, 1500))); if (!ok) bad++; });
  await b.close(); process.exit(bad ? 1 : 0);
})();
