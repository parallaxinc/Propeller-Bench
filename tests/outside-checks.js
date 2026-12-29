// v224: what an assistant driving the page from outside found on 27 Nov 2026 (C:\Chip\P2Bench\propeller-bench-v223-findings.md,
// written by Claude after building two games through window.PropellerBench in Chrome). Called from run.js; also alone.
const path = require('path');
module.exports = async function outsideChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} });      // (v234: a board with LED strings or motors left by an earlier section opens its LEDs / Motor window at every run - the dock then held more windows than the docked-column check counts)
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.PropellerBench && window.spin2assistant);
  const T = (n, a) => pg.evaluate(([n, a]) => PropellerBench.tool(n, a), [n, a]);
  const open = async (name, text) => { await pg.evaluate(([n, t]) => { PropellerBench.open(n, t, { replace: true }); }, [name, text]); await pg.waitForTimeout(300); };

  // 1: VAR arrays sized by constant expressions
  await open('vars.spin2', `CON
  MAX_SPR = 240
  STORE_LONGS = 10_400
VAR
  long  vparm[6]
  long  voice[4 * 5]
  long  slist[MAX_SPR * 2]
  long  store[STORE_LONGS]
  long  glyph[3 * 36]
  long  score, gstate
PUB go() | i
  vparm[0] := 111
  score := 4242
  gstate := 7
  repeat
    i++
`);
  await T('test_program', { clocks: 2000000 });
  const v = (await T('inspect_run', { what: 'value', names: ['vparm', 'score', 'gstate'] })).values;
  const at = x => parseInt(String(x.hub || '').replace(/[$_]/g, ''), 16), longs = 6 + 20 + 480 + 10400 + 108;
  check('Outside (v224, findings 1): a VAR after arrays sized by constant expressions (voice[4 * 5], slist[MAX_SPR * 2], store[STORE_LONGS]) is read from where the compiler put it - score 4242 and gstate 7, ' + longs + ' and ' + (longs + 1) + ' longs after the first VAR; every value says where it is in hub',
    /= 4242$/.test(v.score.is) && /= 7$/.test(v.gstate.is) && at(v.score) - at(v.vparm) === longs * 4 && at(v.gstate) - at(v.vparm) === longs * 4 + 4, { v });

  // 2: a cog register the program has loaded from somewhere else; 3: the profile says how much it lists
  await open('regs.spin2', `VAR
  long  voice[3]
PUB go() | i
  voice[0] := 1111
  voice[1] := 2222
  voice[2] := 3333
  coginit(1, @entry, @voice)
  repeat
    i++
DAT           org
entry         setq    #3 - 1
              rdlong  a_fr0, ptra
loop          add     a_n, #1
              mov     a_mix, a_vo0
              jmp     #loop
a_n           long    0
a_fr0         long    0
a_sl0         long    0
a_vo0         long    0
a_mix         res     1
`);
  const pr = await T('test_program', { clocks: 2000000, profile: true });
  const w = (await T('inspect_run', { what: 'value', names: ['a_fr0', 'a_sl0', 'a_vo0', 'a_mix', 'a_n'] })).values, num = x => +String(x.is).split('= ')[1];
  check('Outside (v224, findings 2): cog registers the program filled from a VAR with SETQ + RDLONG are still found by their names and read from the COG - 1111, 2222, 3333, and a_mix, a RES after them, 3333 - not from their hub copies, which are 0',
    num(w.a_fr0) === 1111 && num(w.a_sl0) === 2222 && num(w.a_vo0) === 3333 && num(w.a_mix) === 3333 && num(w.a_n) > 1000 && /cog register/.test(JSON.stringify(w.a_vo0.detail)), { w });
  const P = pr.profile || {};
  check('Outside (v224, findings 3): a profile says how many lines have clocks, lists the 40 with the most (it listed 25 and did not say so), gives what the others add up to, and lists the lines the cogs were busiest on',
    P.linesWithClocks >= 5 && P.lines.length === Math.min(40, P.linesWithClocks) && typeof P.restClocks === 'number' && Array.isArray(P.busiest) && P.busiest.length > 0 && P.busiest[0].busyClocks > 0 && /lines have clocks/.test(P.note), { n: P.linesWithClocks, shown: P.lines && P.lines.length, rest: P.restClocks, note: P.note });

  // 4: a button of a P1 breadboard, in a private run and in the visible one
  await open('pads.spin', `{ breadboard
  r      P7 3V3 10k
  START: button P7 GND
}
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
PUB main
  dira[16]~~
  repeat
    outa[16] := ina[7]
`);
  const p16 = r => ((r.pins || []).find(p => p.pin === 16) || {}).out;
  const a = await T('test_program', { clocks: 3000000 }), b = await T('test_program', { clocks: 3000000, parts: [{ id: 'START', pressed: true }] }), c = await T('continue_run', { clocks: 2000000, parts: [{ id: 'START', pressed: false }] });
  await T('live_p2', { action: 'start' }); await pg.waitForTimeout(900);
  const see = async () => { const s = await T('live_p2', { action: 'state' }), bb = await T('live_p2', { action: 'breadboard' }); return [bb.nodes.P7, p16(s)]; };
  const l0 = await see(); await T('live_p2', { action: 'part', id: 'START', pressed: true }); await pg.waitForTimeout(700);
  const l1 = await see(); await T('live_p2', { action: 'part', id: 'START', pressed: false }); await pg.waitForTimeout(700);
  const l2 = await see(); await T('live_p2', { action: 'stop' });
  check('Outside (v224, findings 4): a P1 button with a pull-up and nothing else on its pin - a private run with the button pressed reads it low (it was never pressed), and released it reads high again; in the visible Virtual P1 the node is 3.3 V, 0 V pressed, and back at 3.3 V a moment after it is let go (it stayed at 0.66 V and went on reading as pressed)',
    a.breadboard.nodes.P7 > 3.2 && p16(a) === 1 && b.breadboard.nodes.P7 < 0.1 && p16(b) === 0 && c.breadboard.nodes.P7 > 3.2 && p16(c) === 1 &&
    l0[0] > 3.2 && l0[1] === 1 && l1[0] < 0.1 && l1[1] === 0 && l2[0] > 3.2 && l2[1] === 1, { priv: [a.breadboard.nodes.P7, p16(a), b.breadboard.nodes.P7, p16(b), c.breadboard.nodes.P7, p16(c)], live: [l0, l1, l2] });

  // 5 and 10: a run cut short says so near the top; begin / result
  const id = await pg.evaluate(() => PropellerBench.begin('test_program', { clocks: 2000000000 })); const first = await pg.evaluate(id => PropellerBench.result(id), id);
  let r = first, n = 0; while (!r.done && n++ < 45) { await pg.waitForTimeout(1000); r = await pg.evaluate(id => PropellerBench.result(id), id); }
  const keys = Object.keys(r.result || {}), again = await pg.evaluate(id => PropellerBench.result(id), id);
  check('Outside (v224, findings 5 and 10): PropellerBench.begin starts a tool and returns a job id at once, result says { done: false } until it has finished and then gives the result once; a run the 20 second limit cut short says so in ranShort, the second thing in its result, with the clock it reached and the clocks asked for',
    typeof id === 'string' && first.done === false && r.done === true && keys[1] === 'ranShort' && /STOPPED EARLY/.test(r.result.ranShort) && /2,000,000,000 asked/.test(r.result.ranShort) && r.result.finished === false && !!again.error && !errs.length, { id, first, keys: keys.slice(0, 4), ranShort: r.result && r.result.ranShort, again, errs });

  // 7, 8, 10: the named examples can be read; peek says what len counts; the driver's guide says how to begin
  await open('x.spin2', 'PUB go()\n  repeat\n');
  const ex = []; for (const nm of ['hdmi-audio', 'converter-modes', 'streamer-modes', 'smart-pin-modes']) { const d = await T('kb_read', { path: 'bench/' + nm + '.spin2' }); ex.push(JSON.stringify(d).length > 5000 && !d.error); }
  const g = await pg.evaluate(() => PropellerBench.guide()), tools = await pg.evaluate(() => JSON.stringify(PropellerBench.tools()));
  check('Outside (v224, findings 7, 8, 10): the four example programs the guides name are read with kb_read by those names; the live tool\'s notes say that peek\'s len counts bytes of hub and registers of a cog; the guide for an assistant outside tells it to serve the page over http, to use begin / result, and where the examples are',
    ex.every(Boolean) && /len BYTES/.test(g + tools) && /file:\/\/ page/.test(g) && /PropellerBench\.begin\(name, args\)/.test(g) && /bench\/hdmi-audio\.spin2/.test(g), { ex, peek: /len BYTES/.test(g + tools) });

  // ── v224-pre6: six things that make the page better to drive (Chip, 28 Nov: "do all 6") ──
  await (async () => {
  const SIX = `CON
  _clkfreq = 20_000_000
VAR
  long  count
  word  small
PUB go() | i, t
  pinstart(8, P_DAC_DITHER_RND | P_DAC_990R_3V | P_OE, 256, 0)
  pinstart(20, P_ASYNC_TX | P_OE, 7 | (20_000_000 / 115200) << 16, 0)
  pinh(20)
  repeat i from 0 to 4
    wypin(20, byte[@msg][i])
    waitms(1)
  t := getct()
  repeat
    count++
    small := count
    wypin(8, (count & 1) * $8000 + $2000)
    pintoggle(16)
    waitct(t += 20_000_000 / 880)
DAT
msg byte "Ready"
`;
  await open('six.spin2', SIX);
  // 3 + 1: run until a value, with expectations checked in the same call
  let r = await T('test_program', { clocks: 60000000, until: [{ value: 'count', equals: 20 }], expect: [{ uart: { pin: 20, baud: 115200 }, text: 'Ready' }, { uart: { pin: 20, baud: 115200 }, text: 'Nope' }] });
  const u1 = r.until || {}, c20 = (await T('inspect_run', { what: 'value', name: 'count' })).values.count.is;
  check('Outside (v224-pre6, run until): test_program with until [{ value: "count", equals: 20 }] stops when the VAR is 20 - long before the 60,000,000 clocks asked, with until.met, what was met and the clock, no ranShort, and count read back as 20; the expect list sent with it comes back checked in the same result (the UART on P20 did send "Ready": passed; "Nope": failed, with what it did send)',
    u1.met === true && u1.condition === 0 && /count \(hub \$[0-9A-F]+\) = 20/.test(u1.what) && r.clocks < 3000000 && r.clocks === u1.stoppedAtClock && !r.ranShort && r.finished === true && /= 20$/.test(c20)
    && r.expect && r.expect.passed === 1 && r.expect.failed === 1 && r.expect.results[0].ok && /"Ready"/.test(r.expect.results[0].measured) && !r.expect.results[1].ok, { u1, clocks: r.clocks, c20, x: r.expect });
  const l1 = await T('continue_run', { clocks: 40000000, until: [{ line: 16 }] }), l2 = await T('continue_run', { clocks: 40000000, until: [{ line: 16 }] });
  const pe = await T('continue_run', { clocks: 40000000, until: [{ pin: 16, edge: 'rising' }, { serial: 'never' }] }), nl = await T('continue_run', { clocks: 200000, until: [{ line: 3 }] });
  let badU = await T('continue_run', { clocks: 1000, until: [{ pin: 16 }] });
  check('Outside (v224-pre6, run until): a source line is a real breakpoint - until [{ line: 16 }] stops cog 0 before line 16 runs, and asked again from there it stops the NEXT time round (one 880 Hz loop later: 22,727 clocks); a pin\'s rising edge is given at its exact clock, the run stopping within 2,000 clocks after it; a line that makes no code is said to be one, and the clocks run out with met: false; a condition that is not one is refused with the forms it may take',
    l1.until.met && /line 16 of six\.spin2 reached by cog 0/.test(l1.until.what) && l1.cogs[0].loc.line === 16 && l1.clocks === l1.until.clock && l2.until.met && Math.abs(l2.until.clock - l1.until.clock - 22727) < 40
    && pe.until.met && pe.until.condition === 0 && /P16 went from 0 to 1/.test(pe.until.what) && pe.until.stoppedAtClock - pe.until.clock >= 0 && pe.until.stoppedAtClock - pe.until.clock <= 2000
    && nl.until.met === false && /makes no code/.test((nl.until.problems || [])[0] || '') && /edge 'rising'/.test(badU.error || ''), { l1: l1.until, l2: l2.until, pe: pe.until, nl: nl.until, badU });
  // 1: expectations
  r = await T('continue_run', { clocks: 10000000, expect: [{ pin: 16, freq: 440, tol: 0.001 }, { pin: 16, freq: 500 }, { pin: 16, duty: 0.5 }, { pin: 16, high_s: 1 / 880 }, { pin: 16, edges: { min: 400 } }, { pin: 3, level: 'z' },
    { value: 'small', min: 21 }, { value: 'nosuch', min: 1 }, { dac: 8, min: 0, max: 160 }, { sound: 8, freq: 440 }, { sound: 16, freq: 440 }, { sound: 16, freq: 1000 }, { pin: 16 }, { pin: 5, freq: 100 }] });
  const X = r.expect || {}, R = X.results || [], oks = R.map(x => x.ok ? 1 : 0).join('');
  const cr = await T('check_run', { expect: [{ pin: 16, period_s: 1 / 440, tol: 0.001 }, { serial_matches: '^$' }] });
  check('Outside (v224-pre6, expect): what should be true of a run is checked by the app - on a P2 toggling P16 at 880 Hz from WAITCT: 440 Hz within 0.1% passes (measured 439.986 Hz, steady), 500 Hz fails with the same measurement, duty 50%, high pulses of 1.136 ms, at least 400 edges, P3 never driven, a VAR at least 21, DAC levels within 0..160, the loudest tone of the DAC pin and of the toggling pin 440 Hz; a name that is not there, a tone that is not there, a pin with no kind of check and a pin that never moves each fail and say why; check_run does the same on the run as it stands',
    oks === '10111110111000' && X.passed === 9 && X.failed === 5 && /439\.98\d Hz over \d+ cycles$/.test(R[0].measured) && /439\.98/.test(R[1].measured) && /no such name|nosuch/.test(JSON.stringify(R[7])) && /needs freq/.test(R[12].problem || '') && /was not driven/.test(R[13].measured || '')
    && cr.expect.passed === 2 && /2\.272[78]\d* ms/.test(cr.expect.results[0].measured), { oks, X, cr });
  // 6: sound as numbers
  const snd = await T('inspect_run', { what: 'sound', pin: 8 }), sq = await T('inspect_run', { what: 'sound', pin: 16, from: 4000000, to: 9000000 }), none = await T('inspect_run', { what: 'sound', pin: 30 });
  check('Outside (v224-pre6, sound): inspect_run what "sound" gives a pin as a loudspeaker would - the DAC pin\'s levels (source: the DAC levels), loudest tone 440 Hz, not silent, slices through time each with 440 Hz first; the toggling pin from its edges: 440 Hz at loudness 0.49 (a full-scale square wave is 0.5) with its third harmonic at 1,320 Hz a third as strong; a pin where nothing changes is silent',
    /DAC levels of P8/.test(snd.source) && Math.abs(snd.loudestHz - 440) < 2 && !snd.silent && snd.slices.length >= 4 && snd.slices.slice(1).every(x => Math.abs(x.hz[0] - 440) < 3)
    && /edges of P16/.test(sq.source) && Math.abs(sq.loudestHz - 440) < 2 && Math.abs(sq.loudness - 0.49) < 0.02 && sq.tones.some(t => Math.abs(t.hz - 1320) < 6 && Math.abs(t.rel - 0.33) < 0.06) && none.silent === true, { snd, sq, none });
  // 2: edits as patches
  r = await T('test_program', { on_last_test: true, edits: [{ from_line: 19, replace: '    waitct(t += 20_000_000 / 2000)' }, { find: 'count++', replace: 'count += 2' }, { from_line: 3, to_line: 2, replace: '  SPARE = 1' }], clocks: 6000000, expect: [{ pin: 16, freq: 1000, tol: 0.001 }] });
  const lt = await T('get_source', { file: '@last_test', from_line: 3, to_line: 20 }), edNow = await pg.evaluate(() => editor.text.includes('20_000_000 / 880'));
  const ov = await T('test_program', { on_last_test: true, edits: [{ from_line: 5, to_line: 7, replace: 'x' }, { from_line: 7, replace: 'y' }], clocks: 1000 }), far = await T('test_program', { on_last_test: true, edits: [{ from_line: 900, replace: 'x' }], clocks: 1000 });
  const pe2 = await pg.evaluate(() => PropellerBench.edit('six.spin2', [{ from_line: 19, replace: '    waitct(t += 20_000_000 / 4000)' }], { replace: true })); await pg.waitForTimeout(300);
  const after = await T('test_program', { clocks: 6000000, expect: [{ pin: 16, freq: 2000, tol: 0.001 }] });
  await T('propose_edits', { summary: 'slower', edits: [{ from_line: 19, replace: '    waitct(t += 20_000_000 / 100)' }] }); const card = await pg.evaluate(() => ({ line: editor.text.split('\n')[18], marks: [...editor.aiMarks], where: document.querySelector('#aichange .aic-where').textContent }));   // (v238: in the editor at once, marked - no diff card)
  await pg.evaluate(() => document.querySelector('#aichange .aic-keep').click()); await pg.waitForTimeout(200); const acc = await pg.evaluate(() => editor.text.split('\n')[18]);
  check('Outside (v224-pre6, edits): a program is sent whole once - test_program with on_last_test: true and edits by line numbers ({ from_line, to_line, replace }: a line replaced, a line inserted with to_line = from_line - 1, all numbered as the text was) and by find changes the text of the LAST test, not the editor\'s, and the new text runs (P16 at 1,000 Hz: passed); get_source "@last_test" shows it; overlapping lines and lines past the end are refused; PropellerBench.edit changes an open file the same way and says which lines changed; propose_edits takes line numbers too: the new line is in the editor at once, that one line marked and named on the bar, and Keep leaves it (v238)',
    r.compiled && r.expect.passed === 1 && /SPARE = 1/.test(lt.text) && /count \+= 2/.test(lt.text) && /20\|     waitct\(t \+= 20_000_000 \/ 2000\)/.test(lt.text) && edNow && /overlap/.test(ov.error || '') && /not in the text/.test(far.error || '')
    && pe2.edited === 'six.spin2' && pe2.changedLines[0] === 19 && pe2.changedLines[1] === 19 && after.expect.passed === 1 && /\/ 100\)/.test(card.line) && card.marks.length === 1 && card.marks[0] === 18 && /six\.spin2 line 19/.test(card.where) && /\/ 100\)/.test(acc), { x: r.expect, err: r.error || r.errors, lt, edNow, ov, far, pe2, after: after.expect, card, acc });
  // 4 + 5: where am I; a note for the makers
  await pg.evaluate(() => PropellerBench.reports({ clear: true }));
  const news = await pg.evaluate(() => PropellerBench.news);   // (v238) bench_state gives the newest three; the whole list is PropellerBench.news
  const st0 = await T('bench_state', {}), hid0 = await pg.evaluate(() => { spin2ailink.open(true); const h = document.getElementById('aia-notes').hidden; spin2ailink.open(false); return h; });   // (v238: the notes' link is in the AI Access panel)
  const n1 = await T('note_problem', { text: 'the DAC check said 0..160 and I had expected volts', kind: 'confusing', tool: 'expect' }), n2 = await pg.evaluate(() => PropellerBench.report('begin/result: fine', { kind: 'wish' })), n0 = await T('note_problem', { text: ' ' });
  const wh = await pg.evaluate(() => PropellerBench.where()), reps = await pg.evaluate(() => PropellerBench.reports());
  await pg.evaluate(() => { spin2ailink.open(true); document.getElementById('aia-notes').click(); }); await pg.waitForTimeout(300);
  const notesTab = await pg.evaluate(() => ({ name: spin2project.active.name, text: editor.text, top: spin2project.top.name }));
  check('Outside (v224-pre6, where am I / notes): bench_state (PropellerBench.where() outside) says in one call the app and version, the chip, each open file with its lines and which is the top file and which is shown, the private run, the visible simulator, the open windows and what is new for an assistant in this version; note_problem and PropellerBench.report keep a note for the makers (an empty one is refused), bench_state counts them, and the Assistant pane then shows a "Notes (2)" button that opens them as assistant-notes.md - not as the top file',
    /^Propeller Bench v\d+/.test(st0.app) && st0.chip === 'P2' && st0.files.some(f => f.name === 'six.spin2' && f.top && f.shown && f.lines === 22) && st0.privateRun.chip === 'p2' && /not started/.test(st0.visible) && Array.isArray(st0.windows) && st0.new.length === 3 && /older entries/.test(st0.olderNews || '') && news.length >= 5 && news.some(n => /expect - say what should be true/.test(n)) && st0.notesLeft === 0 && hid0 === true
    && n1.noted && n2.notes === 2 && /give text/.test(n0.error || '') && wh.notesLeft === 2 && reps.length === 2 && reps[0].kind === 'confusing' && reps[0].tool === 'expect' && /^v\d+/.test(reps[0].version) && reps[1].from === 'an outside assistant'
    && notesTab.name === 'assistant-notes.md' && /## 1\. confusing - expect/.test(notesTab.text) && /begin\/result: fine/.test(notesTab.text) && notesTab.top === 'six.spin2', { st0, hid0, n1, n2, n0, reps, notesTab });
  await pg.evaluate(() => { PropellerBench.reports({ clear: true }); const p = spin2project, d = p.byName('six.spin2'); p.activate(d); }); await pg.waitForTimeout(200);
  // 6: the visible run's sound and picture as numbers
  await pg.evaluate(t => PropellerBench.open('six.spin2', t, { replace: true }), SIX); await pg.waitForTimeout(300);
  await T('live_p2', { action: 'start' }); await pg.waitForTimeout(2500); await T('live_p2', { action: 'open', window: 'scope' }); await pg.waitForTimeout(900);
  const ls = await T('live_p2', { action: 'sound', seconds: 0.5 }), p1 = await T('live_p2', { action: 'picture', cols: 8 }), p2 = await T('live_p2', { action: 'picture', cols: 8 }), stL = await T('bench_state', {});
  await T('live_p2', { action: 'stop' });
  const ps = p1.pictures && p1.pictures[0] && p1.pictures[0].stats, ps2 = p2.pictures && p2.pictures[0] && p2.pictures[0].stats, ch = ls.sources && ls.sources[0];
  check('Outside (v224-pre6, senses): live_p2 "sound" gives the visible P2\'s newest DAC sound as numbers (P8: 440 Hz, loud, through time); live_p2 "picture" has stats for each picture window - the colours found with each one\'s share (the Scope: nearly all its dark background, whose box is the whole picture) and box in percent, and changedSinceLastLook: "first look", then a share between 0 and 1; bench_state then names the visible simulator as running and the Scope among the open windows',
    ch && /^P8 \(DAC\)/.test(ch.source) && Math.abs(ch.channels[0].loudestHz - 440) < 3 && ch.channels[0].loudness > 0.3 && ps && ps.colours.length >= 2 && ps.colours[0].share > 0.8 && ps.colours[0].box.join() === '0,0,100,100' && ps.colours.every(c => /^[0-9a-f]{3}$/.test(c.rgb) && c.box.length === 4)
    && ps.changedSinceLastLook === 'first look' && typeof ps2.changedSinceLastLook === 'number' && ps2.changedSinceLastLook >= 0 && ps2.changedSinceLastLook <= 1 && stL.visible.running === true && stL.windows.some(w => /Scope/.test(w)), { ls, ps, ps2, stL });
  // the same on a P1
  await open('six1.spin', `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
VAR
  long  n
PUB main | t
  dira[4]~~
  t := cnt
  repeat
    !outa[4]
    n++
    waitcnt(t += clkfreq / 880)
`);
  const q1 = await T('test_program', { clocks: 80000000, until: [{ value: 'n', equals: 10 }] }), q2 = await T('continue_run', { clocks: 80000000, until: [{ line: 11 }] }), q3 = await T('continue_run', { clocks: 80000000, until: [{ line: 11 }] });
  const q4 = await T('continue_run', { clocks: 80000000, until: [{ pin: 4, edge: 'falling' }] }), q5 = await T('continue_run', { clocks: 40000000, expect: [{ pin: 4, freq: 440, tol: 0.001 }, { sound: 4, freq: 440 }, { value: 'n', min: 100 }, { pin: 4, duty: 0.5 }, { dac: 4, min: 0 }] }), st1 = await T('bench_state', {});
  check('Outside (v224-pre6, a P1): the same on the Virtual P1 - until a VAR is 10 (met, with its hub address), until line 11 (the chip\'s own breakpoint: cog 0 stopped before it, and again one loop later, 90,909 clocks on), until P4 falls (its exact clock); expect: P4 at 440 Hz within 0.1%, the same heard as a 440 Hz tone, n at least 100, duty 50% - and a DAC check says a P1 has none; bench_state says the chip is a P1',
    q1.until.met && /n \(hub \$[0-9A-F]+\) = 10/.test(q1.until.what) && q2.until.met && /line 11 of six1\.spin reached by cog 0/.test(q2.until.what) && Math.abs(q3.until.clock - q2.until.clock - 90909) < 40 && q4.until.met && /P4 went from 1 to 0/.test(q4.until.what) && q4.until.stoppedAtClock - q4.until.clock <= 2000
    && q5.expect.passed === 4 && q5.expect.failed === 1 && /no DACs/.test(q5.expect.results[4].problem || '') && /^P1/.test(st1.chip), { q1: q1.until, q2: q2.until, q3: q3.until, q4: q4.until, x: q5.expect, chip: st1.chip });
  // the DAC log of a random-dither pin: each latch at its own clock (Chip: "That doesn't happen on the silicon.")
  await open('six.spin2', SIX); await T('test_program', { clocks: 12000000 });
  const dl = (await T('inspect_run', { what: 'dac', pins: [8], max: 5000 })).levels.P8, gaps = dl.slice(3).map((e, i) => e[0] - dl[i + 2][0]), sn = await T('inspect_run', { what: 'sound', pin: 8 });
  const kbd = await T('kb_search', { query: 'P_DAC_DITHER_PWM sound quality multiple of 256' }), kbt = await T('kb_read', { path: 'architecture/dac-modes-sim.md' });
  check('Outside (v224-pre6, the DAC log): a P_DAC_DITHER_RND pin whose Y is written every 22,727 clocks changes level in the DAC log once per write, each within one 256-clock period of an even 22,727 apart - before, about one in ten was logged a whole write late, 25 clocks before the next (the log looked at such a pin only in the last 16,000 clocks before a flush; the chip itself was right); its sound is then the 440 Hz square wave and its odd harmonics, with no tones below it; the knowledge base says which dither mode to use for sound (P_DAC_DITHER_PWM, a period that is a multiple of 256 clocks: two transitions a period) in the DAC modes page',
    dl.length > 400 && gaps.every(g => g > 22727 - 300 && g < 22727 + 300) && Math.abs(sn.loudestHz - 440) < 2 && sn.tones.every(t => t.hz > 400) && /dac-modes-sim/.test(JSON.stringify(kbd).slice(0, 3000)) && /MULTIPLE OF 256 CLOCKS/.test(kbt.text) && /only\s+2 transitions/.test(kbt.text),
    { n: dl.length, odd: gaps.filter(g => !(g > 22727 - 300 && g < 22727 + 300)).slice(0, 8), tones: sn.tones, kb: JSON.stringify(kbd).slice(0, 300) });
  // Kaio's points (forum, 27 Nov): the Memory window's width, the docked column's order and width, the Board menu, the Scope
  await T('live_p2', { action: 'start' }); await pg.waitForTimeout(1500);
  for (const w of ['scope', 'memory', 'hub']) { await T('live_p2', { action: 'open', window: w }); await pg.waitForTimeout(400); }
  const mw = await pg.evaluate(() => { const t = document.querySelector('.sy-mem'), w = t.closest('.sc-win'); return [w.offsetWidth, t.offsetWidth, w.querySelector(':scope > .dim').offsetHeight]; });
  await pg.evaluate(() => { spin2dock.setWidth(0); for (const w of document.querySelectorAll('.sc-win')) if (w.offsetWidth && !w.classList.contains('docked')) spin2dock.dock(w, true); }); await pg.waitForTimeout(400);
  const ordr = () => pg.evaluate(() => [...document.querySelectorAll('#dock > .docked')].filter(e => !e.hidden).map(e => e.querySelector('.sy-mem') ? 'memory' : e.id === 'sc-win' ? 'scope' : 'hub').join());
  const o0 = await ordr(); await pg.evaluate(() => { const m = document.querySelector('.sy-mem').closest('.docked'); m.querySelectorAll('.dock-mv')[0].click(); }); const o1 = await ordr();
  const dis = await pg.evaluate(() => { const K = [...document.querySelectorAll('#dock > .docked')].filter(e => !e.hidden); return [K[0].querySelectorAll('.dock-mv')[0].disabled, K[K.length - 1].querySelectorAll('.dock-mv')[1].disabled, K[0].querySelectorAll('.dock-mv')[1].disabled]; });
  await pg.evaluate(() => { const m = document.querySelector('.sy-mem').closest('.docked'); spin2dock.dock(m, false); spin2dock.dock(m, true); }); await pg.waitForTimeout(200); const o2 = await ordr();
  const gp = await pg.evaluate(() => { const r = document.getElementById('dock-grip').getBoundingClientRect(); return [r.left + 2, r.top + 200, document.getElementById('dock').offsetWidth, document.getElementById('editor').getBoundingClientRect().width]; });
  await pg.mouse.move(gp[0], gp[1]); await pg.mouse.down(); await pg.mouse.move(gp[0] + 150, gp[1], { steps: 4 }); await pg.mouse.up(); await pg.waitForTimeout(200);
  const w1 = await pg.evaluate(() => [document.getElementById('dock').offsetWidth, +localStorage.getItem('spin2.dockW'), document.getElementById('dock').scrollWidth > document.getElementById('dock').clientWidth, document.getElementById('editor').getBoundingClientRect().width]);
  await pg.evaluate(() => { [...document.querySelectorAll('#toolbar button')].find(x => /^Board/.test(x.textContent.trim())).click(); }); await pg.waitForTimeout(250);
  const menu = await pg.evaluate(() => { const p = document.querySelector('#toolbar .tb-menu-pop:not([hidden])'), d = document.querySelector('#dock > .docked'); d.style.zIndex = '950'; const r = p.getBoundingClientRect(), pts = [[r.left + 10, r.top + 10], [r.right - 10, r.bottom - 8]]; const ok = pts.every(([x, y]) => p.contains(document.elementFromPoint(x, y))); document.body.click(); return ok; });
  await pg.dblclick('#dock-grip'); await pg.waitForTimeout(200); const w2 = await pg.evaluate(() => [document.getElementById('dock').offsetWidth, localStorage.getItem('spin2.dockW')]);
  await T('live_p2', { action: 'stop' }); await pg.evaluate(() => { document.querySelectorAll('#dock > .docked').forEach(w => { const x = w.querySelector('button.x, button[title="Close"]'); if (x) x.click(); }); try { localStorage.removeItem('spin2.dockOrder'); } catch (e) {} }); await pg.waitForTimeout(300);
  check('Outside (v224-pre6, Kaio\'s points): the Memory window is as wide as its table, the words under it wrapped (it was as wide as that sentence on one line, half as wide again and more); a docked window has up and down buttons - Memory moved above the Scope, the first one\'s up and the last one\'s down disabled, and floated and docked again it comes back to its place, not the end; the grip at the column\'s left edge sets its width (150 px narrower, remembered, the editor that much wider, the column scrolling sideways) and a double-click gives the width back; the Board menu opens OVER a docked window',
    mw[0] < mw[1] + 40 && mw[2] > 20 && o0 === 'scope,memory,hub' && o1 === 'memory,scope,hub' && dis.join() === 'true,true,false' && o2 === 'memory,scope,hub'
    && Math.abs(w1[0] - (gp[2] - 150)) < 4 && w1[1] === w1[0] && w1[2] && Math.abs(w1[3] - gp[3] - 150) < 6 && menu === true && Math.abs(w2[0] - gp[2]) < 4 && w2[1] === null, { mw, o0, o1, dis, o2, gp, w1, menu, w2 });
  const SC = '{ scope ch1=P16 time=1ms }\nPUB go()\n  repeat\n    pintoggle(16)\n    waitms(1)\n';
  await open('sc.spin2', SC); const scOpen = () => pg.evaluate(() => spin2scope.open_);
  await T('live_p2', { action: 'start' }); await pg.waitForTimeout(1200); const s1 = await scOpen(); await pg.evaluate(() => spin2scope.close()); await T('live_p2', { action: 'restart' }); await pg.waitForTimeout(1200); const s2 = await scOpen();
  await T('live_p2', { action: 'stop' }); await open('sc.spin2', SC.replace('1ms', '2ms')); await T('live_p2', { action: 'start' }); await pg.waitForTimeout(1200); const s3 = await scOpen(); await T('live_p2', { action: 'stop' }); await pg.evaluate(() => spin2scope.close());
  check('Outside (v224-pre6, Kaio: "On each start of the Virtual P2 the Scope opens."): a program\'s { scope } block opens the Scope the first time it is run; closed by the person it stays closed when the program is run again, and opens again when the block has changed',
    s1 === true && s2 === false && s3 === true, { s1, s2, s3 });
  // (v226) two cogs' PLLs started on one clock are in step every time, as on the chip (measured on a QuickStart, 28 Nov 2026)
  { const fs = require('fs'); let src = fs.readFileSync(path.join(__dirname, 'p1', 'pllsync.spin'), 'utf8').replace(/\r/g, '');
    src = src.replace('TRIALS   = 6', 'TRIALS   = 3').replace('waitcnt(clkfreq / 2 + cnt)', 'waitcnt(clkfreq / 100 + cnt)').replace('waitcnt(clkfreq / 10 + cnt)', 'waitcnt(clkfreq / 25 + cnt)').replace('waitcnt(5_000_000 + cnt)', 'waitcnt(500_000 + cnt)');
    await open('pllsync.spin', src); let rr = await T('test_program', { clocks: 60000000, until: [{ serial: 'done' }] });
    for (let k = 0; k < 8 && !(rr.until && rr.until.met); k++) rr = await T('continue_run', { clocks: 60000000, until: [{ serial: 'done' }] });
    const rows = [...String(rr.serialOutput || '').matchAll(/(sync|free) (\d): differ (\d+) high (\d+)/g)].map(m => [m[1], +m[3], +m[4]]), sy = rows.filter(x => x[0] === 'sync'), fr = rows.filter(x => x[0] === 'free');
    check('Virtual P1 (v226; measured on a real P1, a QuickStart, 28 Nov 2026 - 60 of 60 starts in step): two cogs that start their video generators\' PLLs on the same clock by the 1600x1200 VGA driver\'s recipe send the same square wave on P8 and P9 with no clock on which the pins differ - on the first start and on the ones after it, the cogs having been stopped at different moments (the second start came up 0.27 VCO clocks apart here, the third 0.54: the oscillator began from the phase its counter was left with); started each in its own time they are apart, by a different amount each time',
      sy.length === 3 && sy.every(x => x[1] === 0 && Math.abs(x[2] - 250000) < 2500) && fr.length === 3 && fr.every(x => x[1] > 20000) && new Set(fr.map(x => x[1])).size === 3, { rows, until: rr.until, out: String(rr.serialOutput || '').slice(-400) }); }
  const g6 = await pg.evaluate(() => PropellerBench.guide());
  check('Outside (v224-pre6, the guide): what an assistant is told names all of it - PropellerBench.where / edit / report, and EDITS, UNTIL, EXPECT, SOUND AND PICTURES AS NUMBERS and WHERE YOU ARE, AND TROUBLE with their forms; no page errors through all of this',
    ['PropellerBench.where()', 'PropellerBench.edit(name, edits)', 'PropellerBench.report(text', '\nEDITS (', '\nUNTIL (', '\nEXPECT (', 'SOUND AND PICTURES AS NUMBERS', 'WHERE YOU ARE, AND TROUBLE', 'on_last_test: true', "{ line: N, file }", '{ pin, freq: Hz, tol }'].every(w => g6.includes(w)) && !errs.length, { miss: ['PropellerBench.where()', 'PropellerBench.edit(name, edits)', 'PropellerBench.report(text', '\nEDITS (', '\nUNTIL (', '\nEXPECT (', 'SOUND AND PICTURES AS NUMBERS', 'WHERE YOU ARE, AND TROUBLE', 'on_last_test: true', "{ line: N, file }", '{ pin, freq: Hz, tol }'].filter(w => !g6.includes(w)), errs });
  })();
  await open('x.spin2', 'PUB go()\n  repeat\n');      // (the checks after this file in run.js start from a P2 top file)
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1400, height: 900 } }); let n = 0, bad = 0;
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, got) => { n++; if (!ok) { bad++; console.log('  ✗ ' + name + '\n      ' + JSON.stringify(got).slice(0, 6000)); } else console.log('  ✓ ' + name.slice(0, 110)); });
  console.log(`${n - bad} passed, ${bad} failed`); await b.close(); process.exit(bad ? 1 : 0);
})();
