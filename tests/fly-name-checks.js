// (18 Dec 2026, v255-pre5) THE NAME FLIES AT EVERY CALL AND RETURN BETWEEN FILES. Chip, on the Virtual P1 with the Fly demos: "It just
// doesn't fly the name around. It does the telescopic move between files, but does not do the method name animation" - "not working
// most of the time". Which way a flight goes and whose name it carries came from a record of the calls gone into; a return
// through two levels (Fly_Math's mean, under scale, back to Fly_Parser) was not in it, nor a Pause inside a child, and after one
// miss the record stayed wrong. Now both are read from the two places themselves (src/project.js callNear).
// demos/fly: Fly_Parser.spin -> Fly_Ring.spin -> Fly_Math.spin. Called from run.js; also alone: node tests/fly-name-checks.js
const fs = require('fs'), path = require('path');
// (lane 10, 25 Dec 2026: FAILED 10 OF 20 BESIDE OTHERS, four checks) A STEP WAS TAKEN TO HAVE LANDED AFTER A FIXED TIME - 330 ms,
// 500 ms, and 1.5 s where a return makes its stops - and beside other units it had not. The next step was then pressed while the
// chip was still in the last one, and the line read to decide what to do next (stop at ringPut; wait longer here) was the line
// of the step before: the walk ran past where it was meant to end ("Parser 494 glide:ringput<" and on into decToText), and a
// return's stops were cut short by the step behind it ("Ring 51 FLY:scale<" and no "Parser 493 FLY:figure<").
// land(act, pad) does act and waits for THE STEP ITSELF: the debugger has a new stop (spin2vp2.paused is another object than
// before) and the editor's line is that stop's own line in its own file - which it is only when the stops of a return through
// several levels have all been shown (src/project.js setDebugLine puts the stop's line last). Then it waits out what is left
// of the old fixed time, so that alone the walk has the pace it always had; under load it is as slow as the chip is.
// A loop's waits for landings share 100 s (land.fresh() before each loop): the run's stall watch allows 150 s between two checks.
const lander = pg => { let left = 100000;
  const land = async (act, pad = 0) => { const t0 = Date.now(); await pg.evaluate(() => { window.__was = spin2vp2.paused; }); await act();
    await pg.waitForFunction(() => { const p = spin2vp2.paused, loc = p && p.cog && p.cog.loc; return !!p && p !== window.__was && !!loc && spin2project.active.name === loc.file && editor.debugLine === loc.line - 1; }, null, { timeout: Math.max(pad, 400, Math.min(30000, left)), polling: 20 }).catch(() => {});
    const took = Date.now() - t0; left -= Math.max(0, took - pad); if (took < pad) await pg.waitForTimeout(pad - took); };
  land.fresh = () => { left = 100000; }; return land; };
module.exports = async function flyNameChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e.message || e)));
  await pg.setViewportSize({ width: 1300, height: 900 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && window.spin2build && window.editor);
  const F = n => fs.readFileSync(path.join(__dirname, '..', 'demos', 'fly', n), 'latin1');
  await pg.evaluate(async ([M, R, T]) => { const h = document.querySelector('#help-win'); if (h) h.hidden = true; PropellerBench.open('Fly_Math.spin', M, { replace: true }); PropellerBench.open('Fly_Ring.spin', R, { replace: true }); PropellerBench.open('Fly_Parser.spin', T, { replace: true, top: true });
    const P = spin2project, d = P.byName('Fly_Parser.spin'); if (P.setTop) P.setTop(d); P.activate(d); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); await spin2vp2.simulate({ step: true }); }, [F('Fly_Math.spin'), F('Fly_Ring.spin'), F('Fly_Parser.spin')]);
  await pg.waitForFunction(() => editor.debugLine != null, null, { timeout: 20000 }).catch(() => {}); await pg.waitForTimeout(300);
  const where = () => pg.evaluate(() => ({ f: spin2project.active.name.replace(/^Fly_|\.spin$/g, ''), l: editor.debugLine == null ? null : editor.debugLine + 1, t: editor.debugLine == null ? '' : editor.buf.lines[editor.debugLine].trim() }));
  const clear = () => pg.evaluate(() => { for (const e of [...document.body.children]) if (e.style && e.style.zIndex === '40') e.remove(); });      // (the flight is not waited for: its overlay is taken away)
  const land = lander(pg);
  const step = async kind => { const w0 = await where(); await land(() => pg.evaluate(k => { window.__glide = null; spin2vp2.step(k); }, kind)); const w = await where();
    await pg.waitForTimeout(120); const g = await pg.evaluate(() => { const o = [...document.body.children].find(e => e.style && e.style.zIndex === '40'); return !o ? '-' : o.dataset.glide ? (window.__glide && window.__glide.name ? 'glide+name' : 'glide') : o.querySelectorAll('canvas').length >= 4 ? 'FLIGHT+name' : 'FLIGHT'; });
    await clear(); return { from: w0.f + ' ' + w0.l, to: w.f + ' ' + w.l, how: g, text: w.t }; };
  land.fresh(); for (let i = 0; i < 12; i++) { const w = await where(); if (/report\(x\)/.test(w.t)) break; await step('over'); }
  // every place the debugger's line is put, with what flew there: FLY:name> into a child, FLY:name< back; glide:name> / < within a file
  await pg.evaluate(() => { window.__pitWait = 300; window.__log = []; window.__flew = null; window.__glide = null; let last = ''; window.__lg = setInterval(() => { const k = spin2project.active.name.replace(/^Fly_|\.spin$/g, '') + ' ' + (editor.debugLine == null ? '-' : editor.debugLine + 1); if (k !== last && editor.debugLine != null) { last = k; const f = window.__flew, g = window.__glide;
    if ((f && !f.exact) || (g && !g.exact)) window.__guess = (window.__guess || 0) + 1; window.__log.push(k + (f ? ' FLY:' + f.name + (f.back ? '<' : '>') : g && g.name ? ' glide:' + g.text + (g.back ? '<' : '>') : '')); window.__flew = null; window.__glide = null; } }, 15); });
  land.fresh(); for (let i = 0; i < 60; i++) { const w = await where(); if (/^ringPut/.test(w.t)) break; await land(() => pg.evaluate(() => spin2vp2.step('into')), /total \+ n \/ 2|ring\[\(head - 1/.test(w.t) ? 1500 : 330); }
  const log = await pg.evaluate(() => { clearInterval(window.__lg); return window.__log; }), all = log.join(' | ');
  const fl = log.filter(x => / FLY:/.test(x)), backs = log.filter(x => /[<]$/.test(x));
  // (Chip, 02:04: "There is only one right answer and that is what we must go on. There is no guessing in this process.")
  const guess = await pg.evaluate(() => window.__guess || 0);
  check('on the P1 nothing is read from the text to decide which way a step went or whose name flies: every flight and glide here went by the calls the debugger gave with the line (the chip\'s own call stack at each stop)', guess === 0 && fl.length >= 12, { guess });
  check('the Virtual P1 stepped through report() of the Fly demo (Fly_Parser -> Fly_Ring -> Fly_Math): every flight between files carries a name - going in, the method called; coming back, THE METHOD THAT WAS LEFT (mean back to the line after its call, though that line calls spread next) - and the calls and returns within a file glide with theirs',
    fl.length >= 12 && fl.every(x => !/FLY:null/.test(x)) && /Math 10 FLY:mean> \| Math 12 \| Ring 49 FLY:mean</.test(all) && /Math 16 FLY:spread> \| Ring 50 FLY:spread</.test(all) && /Ring 50 FLY:bits</.test(all) && /Ring 51 FLY:limit</.test(all) && /Ring 25 glide:get>/.test(all) && /Ring 29 glide:sum>/.test(all) && !errs.length, { log, errs });
  // (Chip, 18 Dec 2026: "multi-deep method returns make pit stops as they return through objects, flying appropriate method names on the way back at each step")
  check('A RETURN THROUGH SEVERAL LEVELS MAKES ITS STOPS: out of mean (under scale, under figure) the line goes to scale\'s call of it in Fly_Math (mean glides back), to figure\'s call of scale in Fly_Ring (scale flies back), and then to the line after report\'s call of figure in Fly_Parser (figure flies back); and get, under sum, under figure in one file: to sum\'s call of get, then on',
    /Math 12 \| Math 25 glide:mean< \| Ring 51 FLY:scale< \| Parser 493 FLY:figure</.test(all) && /Ring 26 \| Ring 30 glide:get< \| Ring 48 glide:sum</.test(all) && backs.length >= 10 && !errs.length, { log, errs });
  // (Chip, 02:00: "it is flying to IsSpace and rather that return to IsSpace, it is using the method name IsDigit on the return trip. Wrong.
  // It needs to return to IsSpace, even though that will not be the next line to executre.") tokenize: isSpace is called from a line three
  // lines of code above where its return lands (the lines between are skipped), and that line calls isDigit
  await pg.evaluate(() => { window.__log = []; window.__flew = null; window.__glide = null; let last = ''; window.__lg = setInterval(() => { const k = spin2project.active.name.replace(/^Fly_|\.spin$/g, '') + ' ' + (editor.debugLine == null ? '-' : editor.debugLine + 1); if (k !== last && editor.debugLine != null) { last = k; const g = window.__glide; window.__log.push(k + (g && g.name ? ' glide:' + g.text + (g.back ? '<' : '>') : '')); window.__glide = null; } }, 15); });
  land.fresh(); for (let i = 0; i < 20; i++) { const w = await where(); if (/tokenize\(@source\)/.test(w.t)) break; await land(() => pg.evaluate(() => spin2vp2.step('over')), 500); }
  for (let i = 0; i < 14; i++) await land(() => pg.evaluate(() => spin2vp2.step('into')), 330);
  const log2 = (await pg.evaluate(() => { clearInterval(window.__lg); return window.__log; })).join(' | ');
  check('a return carries the name of the method it comes out of, back to the line that called it - isSpace back to "if isSpace(c)", though the step lands three lines on, at a line that calls isDigit (it flew isdigit)',
    /Parser 77 glide:isspace> \| Parser 125 glide:isspace</.test(log2) && /Parser 67 glide:isdigit> \| Parser 132 glide:isdigit</.test(log2) && !/glide:isdigit< \| Parser 125|Parser 125 glide:isdigit</.test(log2) && !errs.length, { log2, errs });
  // a Pause that lands inside a child: nothing was seen of how it got there - the steps from there still carry their names
  land.fresh(); let at = null; for (let n = 0; n < 30 && !(at && at.f !== 'Parser'); n++) { await pg.evaluate(() => document.getElementById('vp2-run').click()); await pg.waitForTimeout(40 + n * 17); await land(() => pg.evaluate(() => document.getElementById('vp2-run').click()), 500); await clear(); at = await where(); }
  const after = []; for (let i = 0; i < 8; i++) { const s = await step('out'); after.push(s); if (/^Parser/.test(s.to)) break; }
  const fl2 = after.filter(s => /^FLIGHT/.test(s.how));
  check('after a Pause that stopped inside a child object (the debugger saw none of the calls that led there), stepping Out from there carries the name on the flight back to the parent', !!at && at.f !== 'Parser' && fl2.length >= 1 && /^Parser/.test(after[after.length - 1].to) && fl2.every(s => s.how === 'FLIGHT+name') && !errs.length, { at, flights: fl2.map(s => s.from + ' > ' + s.to + ' ' + s.how), errs });
  await pg.close();
  // ── (v255-pre6) THE VIRTUAL P2 THE SAME (Chip, 18 Dec 2026, 02:30, of the P1's moves: "Perfect! You absolutely nailed it for the P1" -
  // "do the same for the P2"): its calls are read from the Spin2 interpreter's frames in the hub at each stop (src/p2sim-worker.js
  // spinCalls); nothing is read from the text to decide. demos/fly's .spin2 set, the same walk.
  { const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e.message || e)));
    await pg.setViewportSize({ width: 1300, height: 900 });
    await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && window.spin2build && window.editor);
    await pg.evaluate(async ([M, R, T]) => { const h = document.querySelector('#help-win'); if (h) h.hidden = true; PropellerBench.open('Fly_Math.spin2', M, { replace: true }); PropellerBench.open('Fly_Ring.spin2', R, { replace: true }); PropellerBench.open('Fly_Parser.spin2', T, { replace: true, top: true });
      const P = spin2project, d = P.byName('Fly_Parser.spin2'); if (P.setTop) P.setTop(d); P.activate(d); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); await spin2vp2.simulate({ step: true }); }, [F('Fly_Math.spin2'), F('Fly_Ring.spin2'), F('Fly_Parser.spin2')]);
    await pg.waitForFunction(() => editor.debugLine != null, null, { timeout: 20000 }).catch(() => {}); await pg.waitForTimeout(300);
    const where = () => pg.evaluate(() => ({ f: spin2project.active.name.replace(/^Fly_|\.spin2$/g, ''), l: editor.debugLine == null ? null : editor.debugLine + 1, t: editor.debugLine == null ? '' : editor.buf.lines[editor.debugLine].trim() }));
    const clear = () => pg.evaluate(() => { for (const e of [...document.body.children]) if (e.style && e.style.zIndex === '40') e.remove(); });
    const land = lander(pg);
    const step = async kind => { const w0 = await where(); await land(() => pg.evaluate(k => { window.__glide = null; spin2vp2.step(k); }, kind)); const w = await where();
      await pg.waitForTimeout(120); const g = await pg.evaluate(() => { const o = [...document.body.children].find(e => e.style && e.style.zIndex === '40'); return !o ? '-' : o.dataset.glide ? (window.__glide && window.__glide.name ? 'glide+name' : 'glide') : o.querySelectorAll('canvas').length >= 4 ? 'FLIGHT+name' : 'FLIGHT'; });
      await clear(); return { from: w0.f + ' ' + w0.l, to: w.f + ' ' + w.l, how: g, text: w.t }; };
    const watch = () => pg.evaluate(() => { window.__pitWait = 300; window.__log = []; window.__flew = null; window.__glide = null; window.__guess = 0; window.__bare = 0; let last = ''; window.__lg = setInterval(() => { const k = spin2project.active.name.replace(/^Fly_|\.spin2$/g, '') + ' ' + (editor.debugLine == null ? '-' : editor.debugLine + 1); if (k !== last && editor.debugLine != null) { last = k; const f = window.__flew, g = window.__glide;
      if ((f && !f.exact) || (g && !g.exact)) window.__guess++; window.__log.push(k + (f ? ' FLY:' + f.name + (f.back ? '<' : '>') : g && g.name ? ' glide:' + g.text + (g.back ? '<' : '>') : '')); window.__flew = null; window.__glide = null; } }, 15); });
    // the stacks as the page is given them: every stop must come WITH the cog's calls
    await pg.evaluate(() => { const P = spin2project, o = P.setDebugLine.bind(P); window.__stops = 0; window.__noCalls = 0; P.setDebugLine = (f, l, st, inner) => { if (!inner && f != null) { window.__stops++; if (!Array.isArray(st) || !st.length || st.some(x => !x.file || x.line < 0 || x.mline < 0 || !x.id)) window.__noCalls++; } return o(f, l, st, inner); }; });
    land.fresh(); for (let i = 0; i < 12; i++) { const w = await where(); if (/report\(x\)/.test(w.t)) break; await step('over'); }
    await watch();
    land.fresh(); for (let i = 0; i < 70; i++) { const w = await where(); if (/^ringPut/.test(w.t)) break; await land(() => pg.evaluate(() => spin2vp2.step('into')), /total \+ n \/ 2|ring\[\(head - 1/.test(w.t) ? 1500 : 330); }
    const log = await pg.evaluate(() => { clearInterval(window.__lg); return window.__log; }), all = log.join(' | ');
    const fl = log.filter(x => / FLY:/.test(x)), backs = log.filter(x => /[<]$/.test(x));
    const n = await pg.evaluate(() => ({ guess: window.__guess || 0, stops: window.__stops, noCalls: window.__noCalls }));
    check('ON THE VIRTUAL P2 every stop in a Spin2 method comes with the cog\'s calls, read from the interpreter\'s own frames (each with its file, its line, its method\'s PUB / PRI line and an id), and no flight or glide went by anything else',
      n.guess === 0 && n.stops >= 40 && n.noCalls === 0 && fl.length >= 12, n);
    check('the Virtual P2 stepped through report() of the Fly demo (Fly_Parser.spin2 -> Fly_Ring.spin2 -> Fly_Math.spin2): every flight between files carries a name - going in, the method called; coming back, the method that was left - and the calls and returns within a file glide with theirs',
      fl.length >= 12 && fl.every(x => !/FLY:null/.test(x)) && /Ring 18 FLY:put> \| Math 6 FLY:limit> \| Ring 19 FLY:limit</.test(all) && /Math 10 FLY:mean> \| Math 12 \| Ring 49 FLY:mean</.test(all) && /Math 16 FLY:spread> \| Ring 50 FLY:spread</.test(all) && /Ring 50 FLY:bits< \| Math 6 FLY:limit> \| Ring 51 FLY:limit</.test(all) && /Ring 25 glide:get>/.test(all) && /Ring 29 glide:sum>/.test(all) && /Parser 484 glide:report>/.test(all) && !errs.length, { log, errs });
    // (the step's own fault, mended with it: a step that began on a method's closing return ran on into the next method the caller's line calls)
    check('BACK IN THE PARENT BETWEEN TWO CALLS OF ONE LINE, as the Virtual P1 is: out of sum() - a method that ends with its loop - the step stops on "average := math.mean(sum(), count)" (sum glides back) before mean is gone into; and out of least() and most() on the line that then calls spread',
      /Ring 30 \| Ring 48 glide:sum< \| Math 10 FLY:mean>/.test(all) && /Ring 49 glide:least< \| Ring 40 glide:most>/.test(all) && /Ring 49 glide:most< \| Math 16 FLY:spread>/.test(all) && !errs.length, { log });
    check('A RETURN THROUGH SEVERAL LEVELS MAKES ITS STOPS ON THE P2 TOO: out of mean (under scale, under figure) the line goes to scale\'s call of it in Fly_Math (mean glides back), to figure\'s call of scale in Fly_Ring (scale flies back), and then to the line after report\'s call of figure in Fly_Parser (figure flies back)',
      /Math 12 \| Math 25 glide:mean< \| Ring 51 FLY:scale< \| Parser 486 FLY:figure</.test(all) && backs.length >= 10 && !errs.length, { log, errs });
    await watch();
    land.fresh(); for (let i = 0; i < 20; i++) { const w = await where(); if (/tokenize\(@source\)/.test(w.t)) break; await land(() => pg.evaluate(() => spin2vp2.step('over')), 500); }
    for (let i = 0; i < 14; i++) await land(() => pg.evaluate(() => spin2vp2.step('into')), 330);
    const log2 = (await pg.evaluate(() => { clearInterval(window.__lg); return window.__log; })).join(' | ');
    check('on the P2 a return carries the name of the method it comes out of, back to the line that called it - isSpace back to "if isSpace(c)", though the step lands lines further on, at a line that calls isDigit',
      /glide:isspace> \| Parser \d+ glide:isspace</.test(log2) && /glide:isdigit> \| Parser \d+ glide:isdigit</.test(log2) && !/glide:isspace> \| Parser \d+ glide:isdigit</.test(log2) && !errs.length, { log2, errs });
    land.fresh(); let at = null; for (let k = 0; k < 30 && !(at && at.f !== 'Parser'); k++) { await pg.evaluate(() => document.getElementById('vp2-run').click()); await pg.waitForTimeout(40 + k * 17); await land(() => pg.evaluate(() => document.getElementById('vp2-run').click()), 500); await clear(); at = await where(); }
    const after = []; for (let i = 0; i < 8; i++) { const s = await step('out'); after.push(s); if (/^Parser/.test(s.to)) break; }
    const fl2 = after.filter(s => /^FLIGHT/.test(s.how));
    check('on the P2, after a Pause that stopped inside a child object, stepping Out from there carries the name on the flight back to the parent', !!at && at.f !== 'Parser' && fl2.length >= 1 && /^Parser/.test(after[after.length - 1].to) && fl2.every(s => s.how === 'FLIGHT+name') && !errs.length, { at, flights: fl2.map(s => s.from + ' > ' + s.to + ' ' + s.how), errs });
    await pg.close(); }
};
if (require.main === module) (async () => { const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0;
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, got) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2500))); }); await b.close(); process.exit(bad ? 1 : 0); })();
