// v243-pre21 (Chip, 10 Dec 2026: "Could you do P2 hardware work using the existing DEBUG, before we add the real stuff?" ...
// "I think your most efficient approach is to read serial data coming back from DEBUG() statements."): the real_board tool
// for a .spin2 program - load (RAM, with DEBUG), text, wait, type, stop; no debugger actions. The board here is a
// simulated P2 behind the fake serial port (tests/fake-p2.js, p2Run): the image the app downloads is run in the app's own
// simulator, its P62 bytes come back up the port, and what is typed goes to its P63.
// Called from run.js; also alone.
const path = require('path');
const PROG = `CON _clkfreq = 20_000_000
    DEBUG_BAUD = 115200
VAR long n
PUB go() | c
  debug("started")
  repeat
    n++
    debug(udec(n), uhex(n * 3))
    waitms(20)
`;
module.exports = async function boardP2Checks(ctx, DIST, check) {
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.addInitScript({ path: path.join(__dirname, 'fake-p2.js') });
  await page.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); localStorage.removeItem('spin2.aiLeave'); } catch {} window.__boardAskMs = 700; window.__boardRefuseMs = 1200; window.__fakeP2.granted = true; });
  await page.goto(DIST); await page.waitForFunction(() => window.editor && window.spin2download && window.spin2project && window.spin2board && window.PropellerBench);
  const ev = (fn, arg, ms = 240000) => Promise.race([page.evaluate(fn, arg), new Promise(r => setTimeout(() => r({ timedOut: true }), ms))]);
  // the simulated P2: the app's own simulator, run in slices; its serial out on P62 goes up the port
  await ev(() => {
    const src = id => document.getElementById(id).textContent;
    new Function(src('p2ops-src') + '\n' + src('p2sim-src'))(); const P2 = window.P2Sim;      // (the simulator's file hangs its class on the window)
    Object.assign(__fakeP2, { p2Run: (bin, push, baud) => {
      const chip = new P2(); chip.load(bin); let on = true, acc = []; chip.onSerial = (pin, byte) => { if (pin === 62) acc.push(byte); }; window.__chip2 = chip;
      const tick = () => { if (!on) return; const t = performance.now(); try { while (performance.now() - t < 12) chip.run(chip.now + 200000); } catch (e) { window.__chip2err = String(e); on = false; } if (acc.length) { push(new Uint8Array(acc)); acc = []; } setTimeout(tick, 0); }; tick();
      return { write: b => { try { chip.serialIn(63, Array.from(b)); } catch (e) { window.__chip2err = String(e); } }, stop: () => { on = false; } };      // (as the Virtual P2 is given a DEBUG window's reply: bytes for the receiver on P63)
    } });
  });
  const T = a => ev(a => PropellerBench.tool('real_board', a), a);
  await ev(s => PropellerBench.open('p2board.spin2', s, { top: true, replace: true }), PROG); await page.waitForTimeout(300);
  // the panel: the tick is there for a P2 program now
  const panel = await ev(() => { document.getElementById('tb-ailink').click(); const b = document.getElementById('aia-board'), t = document.getElementById('aia-bt').textContent; const r = { off: b.disabled, text: t }; document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return r; });
  const s0 = await T({ action: 'state' });
  const no = await T({ action: 'where' });
  const ty = await T({ action: 'type', values: ['zz'] });      // (pre23: type on a P2 queues PC_KEY answers; a value that is no number is refused)
  // the person's leave, asked as for a P1: Allow
  const pl = T({ action: 'load' }); await page.waitForFunction(() => !document.getElementById('term-ai-ask').hidden && getComputedStyle(document.getElementById('term-ai-ask')).display !== 'none', null, { timeout: 8000 }).catch(() => {});
  const asked = await ev(() => getComputedStyle(document.getElementById('term-ai-ask')).display !== 'none' && !document.getElementById('term-ai-ask').hidden);
  await ev(() => document.getElementById('term-ai-yes').click());
  const l1 = await pl;
  const w1 = await T({ action: 'wait', text: 'n = 5', ms: 30000 });
  const t1 = await T({ action: 'text' });
  const dbgBox = await ev(() => document.getElementById('bp-debug').checked);
  check('real_board on a P2 (v243): with a .spin2 program in front the panel\'s "The real board" can be ticked and says what an AI may do; state says chip P2 and its actions (no type); a debugger action is refused with what to do instead; load asks the person as for a P1, and on Allow compiles WITH DEBUG (the box ticked for it), loads the RAM and says it runs; wait finds a debug() line, and text has the lines as DEBUG prints them',
    panel && !panel.off && /real P2's RAM/.test(panel.text) && s0 && s0.chip === 'P2' && /load/.test(s0.tools || '') && no && /debug\(\) lines/.test(no.error || '') && ty && /whole 32-bit/.test(ty.error || '') && asked && l1 && l1.loaded && l1.chip === 'P2' && l1.debug === true && dbgBox
    && w1 && w1.ended === 'text' && t1 && /started/.test(t1.text) && /n = 1\b/.test(t1.text) && /n \* 3 = \$/.test(t1.text.replace(/_/g, '')) || false, { panel, s0, no, asked, l1, w1: w1 && { ended: w1.ended, tail: (w1.new_text || '').slice(-120) }, t1: t1 && t1.text.slice(0, 300), err: await ev(() => window.__chip2err || null) });
  // new text only; then stop: reset, port released, nothing more comes
  const t2 = await T({ action: 'text', new: true }); await page.waitForTimeout(400); const t3 = await T({ action: 'text', new: true });
  const st = await T({ action: 'stop' }); const s1 = await T({ action: 'state' });
  check('real_board on a P2: text with new: true gives only what has come since the last read; stop resets the P2 and lets the port go (state: no program running)',
    t2 && t3 && t3.text.length > 0 && !/started/.test(t3.text) && st && st.stopped && /P2 was reset/.test(st.note || '') && s1 && s1.program_running === false, { t2: t2 && t2.text.slice(-80), t3: t3 && t3.text.slice(0, 120), st, run: s1 && s1.program_running });
  // a program of the AI's own, as source; debug: false says nothing can be read
  const l2 = await T({ action: 'load', source: 'CON _clkfreq = 20_000_000\n    DEBUG_BAUD = 115200\nPUB go() | k\n  repeat k from 1 to 3\n    debug("own ", udec(k))\n  repeat\n' });
  const w2 = await T({ action: 'wait', text: 'k = 3', ms: 30000 });
  const tabs = await ev(() => ({ top: spin2project.top.name, chip: document.body.dataset.chip }));
  await T({ action: 'stop' });
  const l3 = await T({ action: 'load', debug: false }); await T({ action: 'stop' });
  check('real_board on a P2: load with source opens it as ai_board.spin2, the top file, and runs it (its debug() lines are read); debug: false loads without DEBUG and says that nothing can be read then; no page error',
    l2 && l2.loaded && w2 && w2.ended === 'text' && tabs.top === 'ai_board.spin2' && tabs.chip !== 'p1' && l3 && l3.loaded && l3.debug === false && /nothing it prints can be read/.test(l3.note || '') && errs.length === 0, { l2, w2: w2 && w2.ended, tabs, l3, errs });
  // ── (pre23; Chip: "How well could you use PC_KEY to improve your capabilities?") type = the answers to the program's PC_KEY requests ──
  const KEYS = 'CON _clkfreq = 20_000_000\n    DEBUG_BAUD = 115200\nVAR long v, n\nPUB go()\n  debug(`term mon size 20 2)\n  repeat\n    debug(`mon `pc_key(@v))\n    if v\n      n++\n      debug("got ", udec(n), uhex_long(v))\n    waitms(5)\n';
  const l4 = await T({ action: 'load', source: KEYS });
  await T({ action: 'wait', text: 'term mon', ms: 30000 }); await new Promise(r => setTimeout(r, 1500));
  const q1 = await T({ action: 'type', text: 'Hi' });
  const q2 = await T({ action: 'type', value: '$DEADBEEF 305419896 -1' }); const qBig = await T({ action: 'type', value: '$1_0000_0000' });
  const w4 = await T({ action: 'wait', text: 'n = 5', ms: 60000 });
  const t4 = await T({ action: 'text', max: 20000 }); const got = ((t4 && t4.text) || '').replace(/_/g, '').split('\n').filter(l => /got/.test(l)).map(l => (/v = \$([0-9A-F]+)/.exec(l) || [])[1]);
  const s4 = await T({ action: 'state' }); await T({ action: 'stop' });
  check('real_board on a P2, PC_KEY: a program that opens a DEBUG window and asks it for a key every loop gets what type queued, one answer a request and in order - the characters of a text ("Hi" = $48, $69) and WHOLE LONGS, three in one value ($DEADBEEF, 305419896 = $12345678, -1 = $FFFFFFFF: v244, the changed debugger); more than 32 bits is refused - and prints them with debug(); with nothing waiting it gets 0 and prints nothing more; state says none wait; the `mon PC_KEY request lines are left out of the text',
    l4 && l4.loaded && q1 && q1.queued === 2 && q2 && q2.queued === 3 && w4 && w4.ended === 'text' && got.length === 5 && got[0] === '00000048' && got[1] === '00000069' && got[2] === 'DEADBEEF' && got[3] === '12345678' && got[4] === 'FFFFFFFF' && qBig && /whole 32-bit/.test(qBig.error || '')      /* (the two big values come as FFFFFEEF and FFFFF678 from the simulated P2: whether that is the debugger's doing or this simulated port's is to be seen on silicon - HANDOFF.md) */ && s4 && s4.pc_key_answers_waiting === 0 && !/PC_KEY/.test(t4.text) /* (pre25) the request lines are not in what an AI reads */ && errs.length === 0, { l4: l4 && l4.loaded, q1, q2, w4: w4 && w4.ended, got, tail: t4 && t4.text.slice(-300), wait: s4 && s4.pc_key_answers_waiting, errs, err: await ev(() => window.__chip2err || null) });
  // -- (pre24) THE MONITOR of the AI's instructions (taken from them, so what an AI is told is what is tried): peek, poke, go --
  const MON_SRC = require('fs').readFileSync(path.join(__dirname, '..', 'src', 'assistant.js'), 'utf8').replace(/\\n/g, '\n').replace(/\\(["`])/g, '$1');
  const src0 = /CON MONC = [\s\S]*?\n  while stay/.exec(MON_SRC);
  const MONP = 'CON _clkfreq = 20_000_000\n    DEBUG_BAUD = 115200\nVAR long x, y\nPUB go() | i\n  x := $12345678\n  debug("at ", uhex_long(@x), uhex_long(@y))\n  mon(true)\n  debug("released ", uhex_long(x))\n  repeat\n    mon(false)\n    y++\n    waitms(5)\n\n' + (src0 ? src0[0] : '') + '\n';
  const l5 = await T({ action: 'load', source: MONP });
  const w5 = await T({ action: 'wait', text: '@y = $', ms: 30000 }); await new Promise(r => setTimeout(r, 400));      // (the whole line: the address was read off half a line once, as 0)
  const t5 = await T({ action: 'text', max: 20000 }); const adr = /@x = \$([0-9A-F]{4}_[0-9A-F]{4})/.exec((t5 && t5.text) || ''); const ax = adr ? parseInt(adr[1].replace(/_/g, ''), 16) : -1;
  const line = async (re) => { const t = await T({ action: 'text', max: 20000 }); const ls = ((t && t.text) || '').replace(/_/g, '').split('\n').filter(l => re.test(l)); return ls[ls.length - 1] || ''; };
  await new Promise(r => setTimeout(r, 1200)); const sH = await T({ action: 'state' }), tH = await T({ action: 'text', max: 20000 }); const wN = await ev(() => [...document.querySelectorAll('.dbgwin, .debug-win, .dd-win')].filter(e => e.offsetParent).map(e => e.className));      // (pre10) and NO WINDOW is on the screen for it      // (pre8) it stands at ONE held request
  await T({ action: 'type', value: '$6D6F6E02 ' + ax }); await T({ action: 'wait', text: 'long[ma]', ms: 30000 }); const pk = await line(/ mon ma/);
  await T({ action: 'type', value: '$6D6F6E03 ' + (ax + 4) + ' 0' }); await T({ action: 'type', values: ['$6D6F6E03', ax, '$DEADBEEF'] }); await T({ action: 'wait', text: '$DEAD_BEEF written', ms: 30000 }); const po = await line(/written/);
  const held = !/released/.test(((await T({ action: 'text', max: 20000 })) || {}).text || '');
  await T({ action: 'type', value: '$6D6F6E01' }); const w6 = await T({ action: 'wait', text: 'released', ms: 30000 }); const rl = await line(/released/);
  await T({ action: 'type', value: '$6D6F6E02 ' + (ax + 4) }); await new Promise(r => setTimeout(r, 1500)); const py = await line(/ mon ma/);
  await T({ action: 'stop' });
  check('real_board on a P2, the monitor an AI is given (SENDING IT VALUES): a program that calls mon(true) stays there, asking AIWAIT ONCE, with no window opened or shown (v244-pre10) - the request is held, state says it waits for an answer, and the text has left out one request line, not hundreds (v244-pre8); a peek prints the long at the address ($12345678), a poke of 0 and one of $DEADBEEF - command, address and value in one call, a whole long each - are written and printed, go releases it and the program sees the new value; then mon(false) in its loop answers a peek while it runs',
    !!src0 && l5 && l5.loaded && w5 && w5.ended === 'text' && ax > 0 && /12345678/.test(pk) && /DEADBEEF.*written/.test(po) && held && sH && /AIWAIT/.test(sH.waiting_for_your_answer || '') && tH && tH.display_lines_left_out >= 1 && tH.display_lines_left_out <= 3 && !/PC_KEY/.test(tH.text) && Array.isArray(wN) && wN.length === 0 && w6 && w6.ended === 'text' && /DEADBEEF/.test(rl) && new RegExp((ax + 4).toString(16).toUpperCase().padStart(8, '0')).test(py) && errs.length === 0, { src: !!src0, l5, ax, pk, po, held, sH: sH && sH.waiting_for_your_answer, left: tH && tH.display_lines_left_out, rl, py, t5: t5 && t5.text.slice(-200), errs });
  // -- (v246; Chip, 11 Dec 2026, of numbered breakpoints for an AI at the real P2: "Let's do it now") mon(1) .. mon(31), each on or off by its bit in mon_en --
  const BPP = 'CON _clkfreq = 20_000_000\n    DEBUG_BAUD = 115200\nVAR long a, b\nPUB go()\n  debug("bp start")\n  repeat\n    a++\n    mon(1)\n    b++\n    mon(2)\n    waitms(5)\n\n' + (src0 ? src0[0] : '') + '\n';
  const l7 = await T({ action: 'load', source: BPP }); await T({ action: 'wait', text: 'bp start', ms: 30000 });
  await new Promise(r => setTimeout(r, 1200)); const free = await T({ action: 'state' }), tF = await T({ action: 'text', max: 20000 });      // none is on: it runs, stopping nowhere
  await T({ action: 'type', value: '$6D6F6E04 4' }); const wA = await T({ action: 'wait', text: 'mon at 2', ms: 30000 }); await new Promise(r => setTimeout(r, 600));
  const sA = await T({ action: 'state' }), en1 = await line(/mon en/);
  await T({ action: 'type', value: '$6D6F6E04 2' }); await T({ action: 'wait', text: 'mon en $0000_0002', ms: 30000 });      // at the stop: the other one for the next
  const stillA = await T({ action: 'state' });
  await T({ action: 'type', value: '$6D6F6E01' }); const wB = await T({ action: 'wait', text: 'mon at 1', ms: 30000 }); await new Promise(r => setTimeout(r, 400));
  const ats = (((await T({ action: 'text', max: 20000 })) || {}).text || '').split('\n').filter(l => /mon at/.test(l)).map(l => l.replace(/.*mon at /, '').trim());
  await T({ action: 'type', value: '$6D6F6E04 0 $6D6F6E01' }); await T({ action: 'wait', text: 'mon en $0000_0000', ms: 30000 }); await new Promise(r => setTimeout(r, 1200));
  const sEnd = await T({ action: 'state' }), n2 = (((await T({ action: 'text', max: 20000 })) || {}).text || '').split('\n').filter(l => /mon at/.test(l)).length;
  await T({ action: 'stop' });
  check('real_board on a P2, NUMBERED BREAKPOINTS (v246): with mon_en 0 a program with mon(1) and mon(2) in its loop runs and stops nowhere; the mask set to 4 while it runs, it stops at mon(2) and says "mon at 2" (state: it waits for an answer); the mask changed to 2 at the stop is printed and the program still stands there; go, and the next stop is mon(1); the mask set to 0 with go in one call, it runs on and stops no more',
    !!src0 && l7 && l7.loaded && free && !free.waiting_for_your_answer && !/mon at/.test((tF && tF.text) || '') && wA && wA.ended === 'text' && sA && /AIWAIT/.test(sA.waiting_for_your_answer || '') && /0000_?0004/.test(en1) && stillA && /AIWAIT/.test(stillA.waiting_for_your_answer || '') && wB && wB.ended === 'text' && ats.join(',') === '2,1' && sEnd && !sEnd.waiting_for_your_answer && n2 === 2 && errs.length === 0,
    { src: !!src0, l7, free: free && free.waiting_for_your_answer, wA: wA && wA.ended, sA: sA && sA.waiting_for_your_answer, en1, stillA: stillA && stillA.waiting_for_your_answer, wB: wB && wB.ended, ats, sEnd: sEnd && sEnd.waiting_for_your_answer, n2, errs });
  await page.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1200, height: 800 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2600))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
