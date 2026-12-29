// (v248-pre4) STEPPING DOES NOT STOP ON A LINE WITH NO CODE, AND A STEP INTO ANOTHER FILE FLIES.
// Chip, 11 Dec 2026 (a picture of the arrow on the empty line after a method's last statement): "In some cases, the
// simulator stops on empty lines, like it went too far." The compiler files the return it adds at a method's end
// under the line after the last statement; src/compile.js (noBlankStops) takes such places out of the line map.
// And the trial of v248-pre1..3 (src/project.js flyFrom): when a step moves the debugger into another file the two
// pages cross over the editor for 0.6 s - the overlay is there, leaves the line-number bar's width alone, and goes.
// Called from run.js; also alone: node tests/blank-stop-checks.js
const path = require('path');
module.exports = async function blankStopChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.setViewportSize({ width: 1400, height: 800 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && window.spin2build);
  const CHILD = "' child.spin2\n\nVAR long total\n\nPUB put(n) : r\n  total += n\n  r := scale(total)\n\nPRI scale(v) : r\n  r := v * 3 + 1\n\n' a comment after the last method\n";
  const TOP = "CON _clkfreq = 200_000_000\nOBJ c : \"child\"\nVAR long x\n\nPUB go() | i\n  repeat\n    x := c.put(i++) + c.put(i++)\n    pinwrite(0 addpins 7, x)\n\n";
  await pg.evaluate(() => { window.__noPit = true; });      // (v255-pre6: the Virtual P2 gives its calls too - these checks are of where the STEPS stop, not of the levels a return is shown going through)
  await pg.evaluate(async ([CHILD, TOP]) => { PropellerBench.open('child.spin2', CHILD, { replace: true }); PropellerBench.open('top.spin2', TOP, { top: true, replace: true }); const P = spin2project, d = P.byName('top.spin2'); if (P.setTop) P.setTop(d); P.activate(d);
    for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); await spin2vp2.simulate({ step: true }); }, [CHILD, TOP]);
  await pg.waitForFunction(() => window.editor && editor.debugLine != null, null, { timeout: 15000 }).catch(() => {});
  const where = () => pg.evaluate(() => { const d = spin2project.active, l = editor.debugLine; return { file: d && d.name, line: l == null ? null : l + 1, text: l == null ? null : editor.buf.lines[l] }; });
  const stops = [await where()]; let flew = null;
  for (let i = 0; i < 16; i++) { const w0 = stops[stops.length - 1]; await pg.evaluate(() => spin2vp2.step('into'));
    let w = w0; for (let k = 0; k < 80; k++) { await pg.waitForTimeout(25); w = await where(); if (w.line != null && (w.file !== w0.file || w.line !== w0.line)) break; }
    if (w.file !== w0.file && !flew) flew = await pg.evaluate(() => { const o = [...document.body.children].find(e => e.style && e.style.zIndex === '40' && e.querySelectorAll('canvas').length >= 3); if (!o) return null; window.__pipe = o.children.length === 3 && o.children[2].tagName === 'CANVAS'; const r = o.getBoundingClientRect(), c = editor.canvas.getBoundingClientRect(), box = o.children[1].getBoundingClientRect(); return { over: Math.abs(r.left - c.left) < 2 && Math.abs(r.top - c.top) < 2, textLeft: Math.round(box.left - r.left), gutter: Math.round(editor.gutterW) }; });
    stops.push(w); await pg.waitForTimeout(1150); }
  const gone = await pg.evaluate(() => ![...document.body.children].some(e => e.style && e.style.zIndex === '40' && e.querySelectorAll('canvas').length >= 3));
  const blank = stops.filter(s => s.line == null || s.text === undefined || /^\s*('.*)?$/.test(s.text));
  const files = new Set(stops.map(s => s.file));
  check('stepping through a method of another object and back never stops on an empty line, a comment or past the file\'s end (the return the compiler adds at a method\'s end is part of its last statement), and goes through both files',
    !blank.length && files.has('child.spin2') && files.has('top.spin2') && stops.some(s => /v \* 3/.test(s.text || '')) && !errs.length, { blank, stops: stops.map(s => s.file + ':' + s.line), errs });
  // (v248-pre6) his rule for a line that calls twice: down into the child, back to the parent's line, down again, and
  // after the last call on to the next line. And Over goes over them all.
  const seq = stops.map(s => (s.text || '').trim()), short = seq.map(t => /c\.put/.test(t) ? 'CALL' : /total \+=/.test(t) ? 'a' : /scale\(total\)/.test(t) ? 'b' : /v \* 3/.test(t) ? 'c' : /^pinwrite/.test(t) ? 'NEXT' : /^repeat/.test(t) ? 'rep' : '?').join(' ');
  check('Step on a line that calls a child method twice: into the child, back to the parent\'s line (shown again, the second call still to come), into the child again, and after the last call straight to the line after - not the parent\'s line a third time; inside the child, back from scale() goes on (nothing more is called from that line)',
    short.includes('CALL a b c CALL a b c NEXT') && !short.includes('c b') && !short.includes('c CALL a b c CALL a b c CALL NEXT'), { short });
  // Over, from the line that calls: the next line, the child never shown
  const over = []; { for (let k = 0; k < 40; k++) { const w = await where(); if (/c\.put/.test(w.text || '') && w.file === 'top.spin2') break; await pg.evaluate(() => spin2vp2.step('into')); await pg.waitForTimeout(1150); }
    over.push(await where()); await pg.evaluate(() => spin2vp2.step('over')); await pg.waitForTimeout(1250); over.push(await where()); }
  check('Over on that line goes over both calls: the next stop is the line after, in the same file', /c\.put/.test(over[0].text || '') && /^\s*pinwrite/.test(over[1].text || '') && over[1].file === 'top.spin2', over);
  check('a step into another file flies: for a moment two pictures of the text and a blank line-number bar lie over the editor, the text\'s pictures starting where the bar ends; then they are gone',
    !!flew && flew.over && Math.abs(flew.textLeft - flew.gutter) <= 1 && gone, { flew, gone });
  // (17 Dec 2026; Chip: "a 3D rectangular pipe that connects the method names between the parent and child, to show that they are the same")
  { const pipe = await pg.evaluate(() => window.__pipe);
    check('the flight into a child object has a fourth layer over the two pictures: the pipe from the method\'s name where the parent calls it to where the child declares it', pipe === true, { pipe }); }
  // (v248-pre8) the Fly box: there, ticked; unticked, a step into another file shows it with nothing flying; it remembers
  const box0 = await pg.evaluate(() => { const b = document.getElementById('vp2-fly'); return b && { checked: b.checked, text: b.parentElement.textContent.trim(), shown: b.getBoundingClientRect().width > 0 }; });
  await pg.evaluate(() => document.getElementById('vp2-fly').click());
  let plain = null; for (let i = 0; i < 12 && !plain; i++) { const w0 = await where(); await pg.evaluate(() => spin2vp2.step('into'));
    let w = w0; for (let k = 0; k < 80; k++) { await pg.waitForTimeout(25); w = await where(); if (w.line != null && (w.file !== w0.file || w.line !== w0.line)) break; }
    if (w.file !== w0.file) plain = await pg.evaluate(() => ({ flying: [...document.body.children].some(e => e.style && e.style.zIndex === '40' && e.querySelectorAll('canvas').length >= 3), line: editor.debugLine, stored: localStorage.getItem('spin2.fly') })); await pg.waitForTimeout(150); }
  check('the Fly box is beside the step buttons, ticked at first; unticked, a step into another file just shows that file and its line (nothing flies), and the box remembers what it was set to',
    !!box0 && box0.checked && box0.text === 'Fly' && box0.shown && !!plain && !plain.flying && plain.line != null && plain.stored === '0', { box0, plain });
  await pg.evaluate(() => { try { localStorage.removeItem('spin2.fly'); } catch {} document.getElementById('vp2-fly').click(); });
  // (v248-pre9) THE GLIDE: a step to a line out of view in the same file - "start zooming out and accelerate scrolling
  // towards the called method, both zooming in and decelerating as we arrive ... Nearby methods may need little zooming,
  // while distant methods will need more", in the time a flight between files takes
  { const L = ['CON _clkfreq = 200_000_000', 'VAR long x', '', 'PUB go() | i', '  repeat', '    x := near(i)', '    x += far(i++)', '', 'PRI near(v) : r', '  r := v + 1', ''];
    for (let k = 0; k < 25; k++) L.push(`PRI pad_${k}(v) : r`, `  r := v * ${k + 2}`, '');
    const mid = L.length; L.push('PRI far(v) : r', '  r := v * v', '  r += farther(v)', ''); for (let k = 0; k < 600; k++) L.push(`PRI more_${k}(v) : r`, `  r := v - ${k}`, ''); L.push('PRI farther(v) : r', '  r := v + 7', '');
    await pg.evaluate(async src => { await spin2vp2.stop(); PropellerBench.open('glide.spin2', src, { replace: true, top: true }); const P = spin2project, d = P.byName('glide.spin2'); if (P.setTop) P.setTop(d); P.activate(d);
      for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); await spin2vp2.simulate({ step: true }); }, L.join('\n') + '\n');
    await pg.waitForFunction(() => window.editor && editor.debugLine != null && spin2project.active.name === 'glide.spin2', null, { timeout: 15000 }).catch(() => {});
    const seen = [];
    for (let i = 0; i < 6; i++) { const w0 = await where(); await pg.evaluate(() => { window.__glide = null; spin2vp2.step('into'); });
      let w = w0; for (let k = 0; k < 80; k++) { await pg.waitForTimeout(25); w = await where(); if (w.line != null && w.line !== w0.line) break; }
      const g = await pg.evaluate(() => { const o = [...document.body.children].find(e => e.dataset && e.dataset.glide); const p = window.__glide; return { over: !!o, plan: p && { name: !!p.name, D: Math.round(p.D), sMin: +p.sMin.toFixed(3), dur: p.dur, path: p.at ? Array.from({ length: 41 }, (_, i) => p.at(i / 40).map(v => +v.toFixed(5))) : null } }; });
      seen.push({ from: w0.line, to: w.line, ...g }); await pg.waitForTimeout(1750);
      seen[seen.length - 1].at = await pg.evaluate(() => { const sc = editor.scroller, l = editor.debugLine; return l == null ? null : +((editor.tops[l] - sc.scrollTop) / sc.clientHeight).toFixed(3); });
      seen[seen.length - 1].gone = await pg.evaluate(() => ![...document.body.children].some(e => e.dataset && e.dataset.glide)); }
    const nearStep = seen.find(s => s.to === 10), farStep = seen.find(s => /^r := v \* v/.test((L[s.to - 1] || '').trim())), fartherStep = seen.find(s => /v \+ 7/.test(L[s.to - 1] || ''));
    // (v255-pre5; Chip: "I would like it to always glide, since it will then always show the method name and the from and to.")
    { const back = seen[seen.indexOf(nearStep) + 1], plainStep = seen.find(s => s.to === s.from + 1 && /farther\(v\)/.test(L[s.to - 1] || ''));
      check('A CALL AND A RETURN ALWAYS GLIDE: a step into a method a few lines down, in view (nothing scrolls) glides with the method\'s name, and so does the step back out of it; a step to the next line of a method is still only the line moving',
        !!nearStep && nearStep.over && nearStep.plan && nearStep.plan.name && nearStep.plan.dur === 1000 && nearStep.gone && !!back && back.from === 10 && back.over && back.plan.name && back.gone && !!plainStep && !plainStep.over && !errs.length, { nearStep, back, plainStep, errs }); }
    check('a step to a method some screens away glides - the overlay is there with a plan, 1 s long (Styles > Fly time), drawn back to less than 1x - and one much farther away draws back more, but never under a tenth; each glide is gone afterwards and the editor is at the line',
      !!nearStep && !!farStep && farStep.over && farStep.plan && farStep.plan.dur === 1000 && farStep.plan.sMin < 0.9 && farStep.gone && !!fartherStep && fartherStep.over && fartherStep.plan.sMin < farStep.plan.sMin && fartherStep.plan.sMin >= 0.1 && fartherStep.gone && !errs.length, { seen, errs });
    // (v249-pre1; he: "land so that the next line is roughly in the top 1/3 of the editor screen, when possible")
    check('a glide lands with the new line a third of the way down the editor (it was at an edge), leaving room for the steps that follow; at the end of the file, where that cannot be, it is lower; a line already in view stays where it was',
      !!farStep && farStep.at > 0.28 && farStep.at < 0.40 && !!fartherStep && fartherStep.at >= 0.30 && fartherStep.at < 1 && !!nearStep && nearStep.at > 0 && nearStep.at < 1, seen.map(s => ({ to: s.to, at: s.at, over: s.over })));
    // (v248-pre16; he: "The zooming and scrolling feel rectilinear. Is this really an S-curve?") the far glide's path: the
    // place only goes on, the scale goes down to the middle and up again, and what is SEEN to pass (travel x scale) is
    // one swell - greatest about the middle and no more than 1.7 times its mean (pre15's dash was over 4 times)
    { const P = fartherStep && fartherStep.plan && fartherStep.plan.path, sp = P ? P.slice(1).map((q, i) => (q[0] - P[i][0]) * (q[1] + P[i][1]) / 2) : [];
      const mean = sp.reduce((a, b) => a + b, 0) / (sp.length || 1), mx = Math.max(...sp, 0), at = sp.indexOf(mx);
      check('a far glide is one smooth move: the place goes from 0 to 1 and never back, the scale falls to its least at the middle and rises again, the travel is spread (a tenth of the way done before 0.4 of the time) and what is seen to pass swells once - greatest near the middle, at most 1.7 times its mean',
        !!P && P[0][0] === 0 && Math.abs(P[40][0] - 1) < 1e-4 && sp.every(v => v >= 0) && P.every((q, i) => i === 0 || (i <= 20 ? q[1] <= P[i - 1][1] + 1e-9 : q[1] >= P[i - 1][1] - 1e-9)) && Math.abs(P[20][1] - fartherStep.plan.sMin) < 0.002 && P[15][0] > 0.1 && at >= 17 && at <= 22 && mx / mean < 1.7, { ratio: +(mx / mean).toFixed(3), at, u15: P && P[15][0], sMin: fartherStep && fartherStep.plan && fartherStep.plan.sMin }); }
  }
  // (v248-pre14) a line whose code goes on after the call in it (the result is stored into an array): back from the method
  // the step goes on to the next line - the compiler's second place for that line is not a line's start
  { const KID = "PUB limit(v, lo, hi) : r\n  r := lo #> v <# hi\n", TOP2 = 'CON _clkfreq = 200_000_000\nOBJ m : "kid"\nVAR long ring[4], head\n\nPUB go() | i\n  repeat\n    ring[head] := m.limit(i++, 0, 9)\n    head := (head + 1) // 4\n';
    await pg.evaluate(async ([KID, TOP2]) => { await spin2vp2.stop(); PropellerBench.open('kid.spin2', KID, { replace: true }); PropellerBench.open('arr.spin2', TOP2, { replace: true, top: true }); const P = spin2project, d = P.byName('arr.spin2'); if (P.setTop) P.setTop(d); P.activate(d);
      for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); await spin2vp2.simulate({ step: true }); }, [KID, TOP2]);
    await pg.waitForFunction(() => window.editor && editor.debugLine != null && spin2project.active.name === 'arr.spin2', null, { timeout: 15000 }).catch(() => {});
    const got = [await where()];
    for (let i = 0; i < 6; i++) { const w0 = got[got.length - 1]; await pg.evaluate(() => spin2vp2.step('into')); let w = w0; for (let k = 0; k < 80; k++) { await pg.waitForTimeout(25); w = await where(); if (w.line != null && (w.file !== w0.file || w.line !== w0.line)) break; } got.push(w); await pg.waitForTimeout(1150); }
    const sq = got.map(g => /m\.limit/.test(g.text || '') ? 'CALL' : /lo #>/.test(g.text || '') ? 'kid' : /^\s*head :=/.test(g.text || '') ? 'NEXT' : /repeat/.test(g.text || '') ? 'rep' : '?').join(' ');
    check('ring[head] := m.limit(...): back from the method the step goes on to the next line, not to the same line again', sq.includes('CALL kid NEXT') && !sq.includes('kid CALL'), { sq }); }
  // (v248-pre15) "I think they should act the same": the Virtual P1 steps back from a method as the Virtual P2 does
  { const KID = "VAR long total\n\nPUB put(n) : r\n  total += n\n  r := scale(total)\n\nPRI scale(v) : r\n  r := v * 3 + 1\n";
    const TOP1 = 'CON _clkmode = xtal1 + pll16x\n    _xinfreq = 5_000_000\n\nOBJ c : "kid1"\n\nVAR long x\n\nPUB go | i\n  dira[16..23]~~\n  repeat\n    x := c.put(i++) + c.put(i++)\n    outa[16..23] := x\n';
    await pg.evaluate(() => { window.__noPit = true; });      // (v255-pre5: these checks are of where the STEPS stop - the levels a return is shown going through on the way are fly-name-checks' matter)
    await pg.evaluate(async ([KID, TOP1]) => { await spin2vp2.stop(); PropellerBench.open('kid1.spin', KID, { replace: true }); PropellerBench.open('top1.spin', TOP1, { replace: true, top: true }); const P = spin2project, d = P.byName('top1.spin'); if (P.setTop) P.setTop(d); P.activate(d);
      for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); await spin2vp2.simulate({ step: true }); }, [KID, TOP1]);
    await pg.waitForFunction(() => window.editor && editor.debugLine != null && spin2project.active.name === 'top1.spin', null, { timeout: 20000 }).catch(() => {});
    const tag = g => /c\.put/.test(g.text || '') ? 'CALL' : /total \+=/.test(g.text || '') ? 'a' : /scale\(total\)/.test(g.text || '') ? 'b' : /v \* 3/.test(g.text || '') ? 'c' : /^\s*outa/.test(g.text || '') ? 'NEXT' : /repeat/.test(g.text || '') ? 'rep' : /dira/.test(g.text || '') ? 'dir' : '?';
    const got = [await where()];
    for (let i = 0; i < 13; i++) { const w0 = got[got.length - 1]; await pg.evaluate(() => spin2vp2.step('into')); let w = w0; for (let k = 0; k < 120; k++) { await pg.waitForTimeout(25); w = await where(); if (w.line != null && (w.file !== w0.file || w.line !== w0.line)) break; } got.push(w); await pg.waitForTimeout(1150); }
    const sq = got.map(tag).join(' ');
    check('the Virtual P1, Step on a line that calls a child method twice: into the child, back to the parent\'s line, into the child again, and after the last call on to the next line - as the Virtual P2',
      sq.includes('CALL a b c CALL a b c NEXT') && !sq.includes('c b') && !sq.includes('c CALL a b c CALL a b c CALL NEXT'), { sq });
    const ov = []; for (let k = 0; k < 30; k++) { const w = await where(); if (tag(w) === 'CALL' && w.file === 'top1.spin') break; await pg.evaluate(() => spin2vp2.step('into')); await pg.waitForTimeout(1150); }
    ov.push(await where()); await pg.evaluate(() => spin2vp2.step('over')); await pg.waitForTimeout(1200); ov.push(await where());
    check('the Virtual P1, Over on that line goes over both calls: the next stop is the line after, in the same file', tag(ov[0]) === 'CALL' && tag(ov[1]) === 'NEXT' && ov[1].file === 'top1.spin', ov); }
  await pg.evaluate(() => { try { localStorage.removeItem('spin2.fly'); } catch {} });
  await pg.close();
};
if (require.main === module) (async () => {
  process.env.PLAYWRIGHT_BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let n = 0, bad = 0;
  const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 1500))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); await b.close(); console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
