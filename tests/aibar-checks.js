// (v239-pre2) THE AI-TOOLS PASS, ITS SECOND HALF: the bar above the code has a button for each changed place and "Run it"
// while the visible simulator still runs the old text; PropellerBench.edit (the helper's bench_edit) goes in marked, as
// propose_edits does; live_p2's window actions bring back a VIRTUAL side put away by its caption; the Knowledge Base
// window is neither side's; the REAL caption puts away the windows the real side opened.
// Called from run.js; also alone: node tests/aibar-checks.js
const path = require('path');
module.exports = async function aibarChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.setViewportSize({ width: 1600, height: 800 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && window.spin2build);
  const ev = (f, a) => pg.evaluate(f, a);
  const lines = ['CON _clkfreq = 20_000_000', 'PUB go()', '  repeat', '    pintoggle(8)', '    waitms(1)']; for (let k = 0; k < 40; k++) lines.push("' filler " + k); lines.push('PUB second()', '  pinhigh(9)');
  const SRC = lines.join('\n') + '\n';
  await ev(s => PropellerBench.open('bar.spin2', s, { top: true, replace: true }), SRC); await pg.waitForTimeout(200);
  const bar = () => ev(() => { const b = document.getElementById('aichange'), r = b.querySelector('.aic-run'); return { shown: !b.hidden, what: b.querySelector('.aic-what').textContent, go: [...b.querySelectorAll('.aic-go')].map(x => x.textContent), more: (b.querySelector('.aic-more') || {}).textContent || '', run: !r.hidden && r.offsetParent !== null, marks: [...editor.aiMarks].sort((x, y) => x - y), line: editor.sel ? undefined : undefined }; });

  // ── a button for each changed place; the marks move with the person's typing and the buttons follow ──
  const r1 = await ev(() => PropellerBench.tool('propose_edits', { summary: 'two far edits', edits: [{ find: 'pintoggle(8)', replace: 'pintoggle(10)' }, { find: 'pinhigh(9)', replace: 'pinhigh(11)' }] }));
  const b1 = await bar();
  await pg.click('#aichange .aic-go:nth-of-type(2)'); const at2 = await ev(() => editor.buf.lines[(editor.cursor || editor.sel.head || editor.sel.to || editor.sel).line]);
  await pg.click('#aichange .aic-undo'); const b1u = await bar(), t1u = await ev(() => spin2project.byName('bar.spin2').buf.text);
  check('the AI\'s change bar (v239-pre2): a change of two far edits gets a button for EACH place (the file\'s name on the first), not one span over both; the second button goes to the second place; Undo takes both out and the bar goes',
    r1.applied && b1.shown && b1.go.length === 2 && /^bar\.spin2 line 4$/.test(b1.go[0]) && /^line 47$/.test(b1.go[1]) && /pinhigh\(11\)/.test(at2 || '') && !b1u.shown && t1u === SRC && !errs.length, { r1, b1, at2, b1u, errs });

  // ── PropellerBench.edit (bench_edit) is marked too, and takes a file with unsaved edits ──
  await ev(() => { editor.setSelection({ line: 5, ch: 0 }); editor.insertText ? editor.insertText("' typed by the person\n") : editor.insert("' typed by the person\n"); }).catch(() => {});
  const dirty = await ev(() => spin2project.byName('bar.spin2').buf.dirty);
  let e1, threw = ''; try { e1 = await ev(() => PropellerBench.edit('bar.spin2', [{ find: 'pintoggle(8)', replace: 'pintoggle(12)' }])); } catch (e) { threw = String(e.message || e); }
  const b2 = await bar(), same = await ev(() => { try { return PropellerBench.edit('bar.spin2', [{ find: 'pintoggle(12)', replace: 'pintoggle(12)' }]); } catch (e) { return { threw: String(e.message || e) }; } });
  let none = ''; try { await ev(() => PropellerBench.edit('nofile.spin2', [{ find: 'a', replace: 'b' }])); } catch (e) { none = String(e.message || e); }
  await pg.click('#aichange .aic-keep'); const b2k = await bar(), st2 = await ev(() => PropellerBench.where().lastAiChange);
  check('PropellerBench.edit / bench_edit (v239-pre2): the edit goes into the editor MARKED, with the bar\'s Keep and Undo, as propose_edits\' does - also into a file with the person\'s unsaved edits (it refused those while it wrote unmarked); it answers the changed lines and marked: true; a file that is not open is still refused; Keep clears the marks and bench_state says kept',
    !threw && e1 && e1.edited === 'bar.spin2' && e1.marked === true && e1.changedLines[0] === 4 && e1.changedLines[1] === 4 && b2.shown && b2.marks.length === 1 && b2.marks[0] === 3 && /not open/.test(none) && !b2k.shown && b2k.marks.length === 0 && st2 === 'kept' && !errs.length,
    { dirty, threw, e1, b2, same, none, b2k, st2, errs });

  // ── Run it: only while the visible simulator runs the old text ──
  await ev(s => PropellerBench.open('bar.spin2', s, { top: true, replace: true }), SRC); await pg.waitForTimeout(200);
  await ev(() => PropellerBench.tool('propose_edits', { summary: 'not running', edits: [{ find: 'pintoggle(8)', replace: 'pintoggle(13)' }] })); await pg.waitForTimeout(700);
  const n0 = await bar(); await pg.click('#aichange .aic-keep');
  await ev(() => PropellerBench.tool('live_p2', { action: 'start' })); await pg.waitForFunction(() => spin2vp2.active && spin2vp2.state && spin2vp2.state.seconds > 0.01, null, { timeout: 20000 });
  const p0 = await ev(() => PropellerBench.tool('propose_edits', { summary: 'while running', edits: [{ find: 'pintoggle(13)', replace: 'pintoggle(14)' }] })); await pg.waitForTimeout(800);
  const n1 = await bar(), match1 = await ev(() => spin2vp2.simText === spin2build.sourceKey());
  await pg.click('#aichange .aic-run'); await pg.waitForFunction(() => spin2vp2.active && spin2vp2.simText === spin2build.sourceKey() && spin2vp2.state && spin2vp2.state.seconds > 0.005, null, { timeout: 20000 }); await pg.waitForTimeout(800);
  const n2 = await bar(); await pg.click('#aichange .aic-undo'); await pg.waitForTimeout(800); const n3 = await bar(), match3 = await ev(() => spin2vp2.simText === spin2build.sourceKey());
  check('the AI\'s change bar (v239-pre2): "Run it" is not there for a change made with nothing running; with the virtual chip running the program as it was, it is there (and propose_edits says the visible simulator is still on the old text); a click runs the changed program and the button goes, the bar staying for Keep / Undo; Undo then leaves the simulator on the newer text and the bar gone',
    n0.shown && !n0.run && p0.visibleSimulator && n1.shown && n1.run && !match1 && n2.shown && !n2.run && !n3.shown && !match3 && !errs.length, { n0, p0: p0.visibleSimulator, n1, match1, n2, n3, match3, errs });

  // ── the VIRTUAL side put away: an AI's window action brings it back; the Knowledge Base window is neither side's ──
  await ev(() => PropellerBench.tool('live_p2', { action: 'restart' })); await pg.waitForFunction(() => spin2vp2.active && spin2vp2.state && spin2vp2.state.seconds > 0.005, null, { timeout: 20000 });
  await ev(() => window.spin2kb && window.spin2kb.open && window.spin2kb.open()); await pg.waitForTimeout(300);
  const kbThere = await ev(() => { const k = document.getElementById('kb-win'); return !!k && !k.hidden; });
  await pg.click('#tbg-virtual .cap'); await pg.waitForTimeout(300);
  const side = () => ev(() => { const vis = e => !!e && !e.hidden && getComputedStyle(e).display !== 'none'; return { away: document.body.classList.contains('virt-away'), realAway: document.body.classList.contains('real-away'), panel: vis(document.getElementById('vp2')) && spin2build.open, kb: vis(document.getElementById('kb-win')), pinmap: vis(document.getElementById('sy-pinmap')), pmSide: (document.getElementById('sy-pinmap') || { dataset: {} }).dataset.side || '', term: spin2build.open && spin2build.view === 'terminal' }; });
  const v0 = await side();
  const st = await ev(() => PropellerBench.tool('live_p2', { action: 'state' })); const v1 = await side();
  const pm = await ev(() => PropellerBench.tool('live_p2', { action: 'pin_map' })); await pg.waitForTimeout(300); const v2 = await side();
  check('the VIRTUAL caption and an AI (v239-pre2): with the virtual side put away by its caption the Knowledge Base window STAYS (it is neither side\'s); live_p2 state reads the hidden chip and leaves it hidden; live_p2 pin_map - a window for the person - brings the side back with its panel, and the Pin map shows',
    (!kbThere || v0.kb) && v0.away && !v0.panel && !st.error && v1.away && !pm.error && !v2.away && v2.panel && v2.pinmap && v2.pmSide === '' && !errs.length, { kbThere, v0, st: st.error, v1, pm: pm.error, v2, errs });

  // ── the REAL caption puts away the windows the real side opened (marked data-side="real"), VIRTUAL's does not ──
  await ev(() => { document.getElementById('sy-pinmap').dataset.side = 'real'; });          // (as src/p1debug-ui.js and src/board-ai.js mark the real P1's Pin map)
  await pg.click('#tbg-virtual .cap'); await pg.waitForTimeout(300); const q0 = await side();      // VIRTUAL away: the real side's window stays
  await pg.click('#tbg-real .cap'); await pg.waitForTimeout(300); const q1 = await side();         // REAL shown: the Terminal
  await pg.click('#tbg-real .cap'); await pg.waitForTimeout(300); const q2 = await side();         // REAL away: its window goes
  await pg.click('#tbg-real .cap'); await pg.waitForTimeout(600); const q3 = await side();         // and back
  await ev(() => window.spin2sys.open('pinmap')); const q4 = await side();                         // opened by the virtual side again: no longer the real side's
  await ev(() => spin2vp2.stop());
  // ── (v260-pre14; Jeff Haas, forum #714) a long note and many changed places: the bar still fits, and a panel has all of it ──
  { const many = ['CON _clkfreq = 20_000_000', 'PUB go()']; for (let k = 0; k < 60; k++) many.push(k % 3 === 0 ? '  pinhigh(' + k + ')' : "' filler " + k); await pg.setViewportSize({ width: 1150, height: 800 });
    await ev(s => { const k = document.querySelector('#aichange .aic-keep'); if (!document.getElementById('aichange').hidden && k) k.click(); PropellerBench.open('many.spin2', s, { top: true, replace: true }); }, many.join('\n') + '\n'); await pg.waitForTimeout(200);
    const NOTE = 'Fix the nRF24L01 driver and demos: (1) ReadPayload returns the address of a VAR buffer instead of a dead local array, and the demos read bytes through that pointer; (2) the CE pulse is held for 15 us; (3) the status register is cleared after every packet; (4) the payload width is set before the pipe is opened.';
    const edits = []; for (let k = 0; k < 60; k += 3) edits.push({ find: 'pinhigh(' + k + ')\n', replace: 'pinlow(' + k + ')\n' });
    await ev(([note, edits]) => PropellerBench.tool('propose_edits', { summary: note, edits }), [NOTE, edits]); await pg.waitForTimeout(300);
    const g = await ev(() => { const b = document.getElementById('aichange'), R = b.getBoundingClientRect(), box = q => { const e = b.querySelector(q), r = e.getBoundingClientRect(); return { l: r.left, r: r.right, vis: !e.hidden && r.width > 0 }; }, w = b.querySelector('.aic-what');
      return { bar: { l: R.left, r: R.right, sw: b.scrollWidth, cw: b.clientWidth }, keep: box('.aic-keep'), undo: box('.aic-undo'), shown: [...b.querySelectorAll('.aic-go')].filter(x => !x.hidden).length, all: b.querySelectorAll('.aic-go').length, more: b.querySelector('.aic-more').hidden ? '' : b.querySelector('.aic-more').textContent, whatW: w.getBoundingClientRect().width, cut: w.scrollWidth > w.clientWidth, role: w.getAttribute('role') }; });
    check('a long note and twenty changed places in a narrow window: the bar does not overflow - Keep and Undo are inside it, in view; the note keeps a good part of the bar (cut, with its dots); the places that fit are shown and the rest are counted on a "+N more" button',
      g.bar.sw <= g.bar.cw + 1 && g.keep.vis && g.undo.vis && g.undo.r <= g.bar.r + 0.5 && g.keep.l >= g.bar.l && g.whatW >= 140 && g.cut && g.shown >= 1 && /^\+\d+ more$/.test(g.more) && g.shown + +g.more.replace(/\D/g, '') === 20 && g.role === 'button', g);
    await ev(() => document.querySelector('#aichange .aic-what').click()); await pg.waitForSelector('#aichange-all', { timeout: 3000 }).catch(() => {});
    const p = await ev(() => { const p = document.getElementById('aichange-all'); if (!p) return null; const r = p.getBoundingClientRect(), b = document.getElementById('aichange').getBoundingClientRect(), n = p.querySelector('.aca-note'); return { note: n.textContent, wraps: n.getBoundingClientRect().height > 30, gos: p.querySelectorAll('.aca-go').length, name: p.querySelector('.aca-name').textContent, under: Math.abs(r.top - b.bottom) < 2 && Math.abs(r.left - b.left) < 2, inView: r.bottom <= innerHeight && r.right <= innerWidth + 1, sub: p.querySelector('.aca-sub').textContent }; });
    check('a click on the note opens a panel under the bar with THE WHOLE NOTE (wrapped, to its last word) and a button for EVERY changed place, by file', !!p && p.note === NOTE && p.wraps && p.gos === 20 && p.name === 'many.spin2' && p.under && p.inView && /^20 changed places in 1 file/.test(p.sub), p);
    await ev(() => { [...document.querySelectorAll('#aichange-all .aca-go')][17].click(); }); await pg.waitForTimeout(200);
    const at = await ev(() => ({ line: editor.buf.lines[(editor.cursor || editor.sel.head || editor.sel).line], open: !!document.getElementById('aichange-all') }));
    check('a place\'s button in the panel shows that line (the eighteenth: pinlow(51)), the panel staying open for the next', /pinlow\(51\)/.test(at.line) && at.open, at);
    await pg.keyboard.press('Escape'); const shut1 = await ev(() => !document.getElementById('aichange-all'));
    await ev(() => document.querySelector('#aichange .aic-more').click()); await pg.waitForSelector('#aichange-all', { timeout: 3000 }).catch(() => {}); const open2 = await ev(() => !!document.getElementById('aichange-all'));
    await pg.setViewportSize({ width: 1500, height: 800 }); await pg.waitForTimeout(300); const wide = await ev(() => { const b = document.getElementById('aichange'); return { shown: [...b.querySelectorAll('.aic-go')].filter(x => !x.hidden).length, sw: b.scrollWidth, cw: b.clientWidth }; });
    await ev(() => document.querySelector('#aichange .aic-keep').click()); await pg.waitForTimeout(150); const gone = await ev(() => !document.getElementById('aichange-all') && document.getElementById('aichange').hidden);
    check('Esc shuts the panel; "+N more" opens it too; a wider window shows more places on the bar, still without overflow; Keep takes the bar and the panel away', shut1 && open2 && wide.shown > g.shown && wide.sw <= wide.cw + 1 && gone, { shut1, open2, wide, was: g.shown, gone });
    await pg.setViewportSize({ width: 1400, height: 900 }); }
  check('the REAL caption (v239-pre2): a window the real side opened (the real P1\'s Pin map, marked data-side="real") stays when VIRTUAL is put away; REAL\'s caption shows the Terminal, and clicked again puts the Terminal AND that window away; once more brings both back; the window opened from the virtual side again is the virtual side\'s',
    q0.away && q0.pinmap && q1.term && q1.pinmap && !q2.term && q2.realAway && !q2.pinmap && q3.term && !q3.realAway && q3.pinmap && q4.pmSide === '' && !errs.length, { q0, q1, q2, q3, q4, errs });
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}), ctx = await b.newContext();
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 3000))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
