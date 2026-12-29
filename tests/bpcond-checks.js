// (v228-pre4) A BREAKPOINT'S RULE - "conditional breakpoints and hit counts", item (2) of the list after v227. A breakpoint
// may carry a rule (editor.bpRules; set under the cogs' chips in the chooser a right-click on the line's number opens):
// when - a condition over the names a hover reads at the line (src/bpcond.js) - and every - of the passes that count,
// each Nth stops. Here: the expression itself, the editor's keeping of the rule, the chooser, and on the Virtual P1 and
// the Virtual P2 a Spin local, a count, the two together with a cog chosen, a PASM cog's register, a VAR array's
// element, a name that cannot be read, and the AI's rules. (The real P1's: tests/p1-realdebug-checks.js and
// tests/p1-pasmdebug-checks.js.)
// Called from run.js; also alone: node tests/bpcond-checks.js
const path = require('path');
const PC1 = `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
VAR
  long stkA[20], stkB[20]
  long total
  byte buf[8]
PUB main | i
  cognew(count(1), @stkA)
  cognew(count(5), @stkB)
  cognew(@entry, 0)
  repeat
    i++
    total := i
    buf[i & 7] := i
PUB count(by) | k
  k := 0
  repeat
    k += by
DAT
        org 0
entry   mov dira, mask
loop    add acc, #1
        xor outa, mask
        jmp #loop
mask    long $0001_0000
acc     long 0
`;
const PC2 = `CON _clkfreq = 20_000_000
VAR
  long stkA[40], stkB[40]
  long total
  byte buf[8]
PUB go() | i
  cogspin(NEWCOG, count(1), @stkA)
  cogspin(NEWCOG, count(5), @stkB)
  coginit(NEWCOG, @entry, 0)
  repeat
    i++
    total := i
    buf[i & 7] := i
PRI count(by) | k
  repeat
    k += by
DAT
        org
entry   add acc, #1
        jmp #entry
acc     long 0
`;
module.exports = async function bpCondChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.setViewportSize({ width: 1300, height: 900 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.spin2vp2 && window.editor && window.editor.buf && window.spin2project && typeof BpCond !== 'undefined');
  const open = (name, src) => pg.evaluate(async ([name, src]) => { await window.spin2project.openFile({ name }, new TextEncoder().encode(src), { asTop: true }); }, [name, src]);
  const lineOf = (src, re) => src.split('\n').findIndex(l => re.test(l));          // 0-based

  // ── the expression ──
  const ex = await pg.evaluate(async () => {
    const env = { k: 150, idx: 3, flag: 0, total: -5, acc: 0x80, w: 65533, OUTA: -1 }, asked = [];
    const get = (n, ix) => { asked.push(n); if (n === 'buf') return [10, 11, 12, 13][ix == null ? 0 : ix]; if (!(n in env)) throw new Error('no ' + n); return env[n]; };
    const T = [['k > 100', true], ['k = 150', true], ['k <> 150', false], ['idx == 3 and flag', false], ['idx == 3 OR flag', true], ['not flag', true], ['!!flag', true], ['buf[2] == 12', true], ['buf[idx] => 13', true], ['buf == 10', true],
      ['(acc & $80) and total < 0', true], ['w == $FFFD', true], ['OUTA == $FFFF_FFFF', true], ['k // 7 == 3', true], ['-k < 0', true], ['1 + 2 * 3 == 7', true], ['k >> 1 == 75', true], ['%1010 | 1 == 11', true], ['k =< 150 && k => 150', true], ['0x10 == 16 and %%10 == 4', true],
      ['k > 100 && nosuch', null], ['flag && nosuch', false], ['k or nosuch', true], ['k >', null], ['k ==== 2', null], ['3 # 4', null], ['total / 0', null], ['(k', null], ['buf[1', null], ['', null]];
    const out = []; for (const [t, want] of T) { let got; try { got = await BpCond.test(t, get); } catch (e) { got = null; } if (got !== want) out.push([t, got]); }
    const v = [BpCond.valueOf({ title: 'buf[0..7] = 0, 1, 2, 3, 0, 0, 0, 0' }, 3, 'buf'), BpCond.valueOf({ title: 'stkA[] = 6282, 1054940, …' }, 1, 's'), BpCond.valueOf({ title: 'outa = $FFFF_FFFF' }, null, 'outa'), BpCond.valueOf({ title: 'k = -80,000 (modified)' }, null, 'k'), BpCond.valueOf({ title: 'buf[3] = 7' }, 3, 'buf')];
    const bad = []; for (const [r, ix] of [[null, null], [{ title: 'x' }, null], [{ title: 'stkA[] = 1, 2, …' }, 2], [{ title: 'k = 5' }, 2], [{ title: 'name = "abc"' }, null]]) { try { BpCond.valueOf(r, ix, 'x'); bad.push('no error'); } catch (e) { bad.push(e.message.slice(0, 30)); } }
    return { out, v, bad, check: [BpCond.check('k > 1'), BpCond.check('k > > 1'), BpCond.check('')], say: [BpCond.say({ when: 'k > 1', every: 3 }), BpCond.say({ every: 22 }), BpCond.say({ when: '', every: 1 })], rule: [BpCond.rule({ when: ' ', every: 1 }), BpCond.rule({ when: ' k>1 ', every: '4' })],
      stop: [BpCond.stopText({ pass: 1200, every: 100, when: 'k > 1' }), BpCond.stopText({ pass: 0, every: 1, when: 'q', err: 'q is not' }), BpCond.stopText(null)] };
  });
  check('A breakpoint\'s condition, the expression (src/bpcond.js): numbers in decimal, $hex, %binary, %%quaternary and 0x; names, an array\'s element by a number or a name, an array\'s name alone as its element 0; == = <> != < > <= >= =< =>, and / or / not (&& || !!), + - * / //, & | ^ << >>, brackets - longs compared signed, a word $FFFD equal to 65533, with Spin\'s order (| before ==); the far side of an AND that has failed or an OR that has held is not read; a name that is not there, a divide by 0 and each mistake of writing is an error with words; the value is taken from what a hover says ("k = 42", "buf[0..7] = ...", "outa = $FFFF_FFFF"), an element beyond those shown and a name with no value are errors; a rule that asks nothing is no rule',
    ex.out.length === 0 && JSON.stringify(ex.v) === '[3,1054940,-1,-80000,7]' && ex.bad.every(b => b !== 'no error') && ex.check[0] === null && typeof ex.check[1] === 'string' && typeof ex.check[2] === 'string' &&
    ex.say[0] === 'when k > 1, every 3rd pass' && ex.say[1] === 'every 22nd pass' && ex.say[2] === '' && ex.rule[0] === null && ex.rule[1].when === 'k>1' && ex.rule[1].every === 4 && ex.stop[0] === ' (when k > 1 · pass 1,200, every 100)' && /COULD NOT BE WORKED OUT: q is not/.test(ex.stop[1]) && ex.stop[2] === '', ex);

  // ── the editor: the rule, its moves with the lines, the list the chips get ──
  await open('bpcond.spin', PC1);
  const kl = lineOf(PC1, /k \+= by/), al = lineOf(PC1, /add acc, #1/), tl = lineOf(PC1, /total := i/);
  const e1 = await pg.evaluate(([kl, al]) => { const o = {}, only = () => spin2project.breakpoints().filter(b => /bpcond\.spin$/.test(b[0]));
    o.none = editor.breakpointRule(kl); o.set = editor.setBreakpointRule(kl, { when: ' k > 40 ', every: 1 }); o.has = editor.breakpoints.has(kl); o.list = only();
    o.bad = editor.setBreakpointRule(kl, { when: 'k > > 1' }); o.afterBad = editor.breakpointRule(kl);
    editor.setBreakpointCogs(kl, 1 << 2); editor.setBreakpointRule(kl, { when: 'k > 40', every: 3 }); o.list2 = only();
    editor.buf.replace({ line: 0, ch: 0 }, { line: 0, ch: 0 }, "' a line added\n", null); o.moved = [editor.breakpointRule(kl), editor.breakpointRule(kl + 1)];
    editor.buf.replace({ line: 0, ch: 0 }, { line: 1, ch: 0 }, '', null); o.back = editor.breakpointRule(kl);
    o.count = editor.setBreakpointRule(al, { every: 50 }); o.list3 = only().find(b => b[1] === al + 1);
    o.cleared = editor.setBreakpointRule(al, { when: '', every: 1 }); o.still = [editor.breakpoints.has(al), editor.bpRules.has(al), only().find(b => b[1] === al + 1)];
    editor.toggleBreakpoint(kl); o.off = [editor.breakpointRule(kl), editor.bpRules.has(kl), editor.bpCogs.has(kl)]; editor.toggleBreakpoint(al);
    return o; }, [kl, al]);
  check('A breakpoint\'s rule, the editor: a line has none ("" and 1) until it is given one; setting one sets the breakpoint and trims the words; the chips\' list carries it as a fourth and fifth place (every, when) after the cogs\' mask (0 = every cog); a condition with a mistake in it is refused with the reason and changes nothing; the rule moves with its line; a count alone is a rule; "" and 1 take the rule off and leave the breakpoint; taking the breakpoint off takes rule and mask with it',
    e1.none.when === '' && e1.none.every === 1 && e1.set.when === 'k > 40' && e1.has && JSON.stringify(e1.list) === JSON.stringify([['bpcond.spin', kl + 1, 0, 1, 'k > 40']]) && typeof e1.bad === 'string' && e1.afterBad.when === 'k > 40' &&
    JSON.stringify(e1.list2) === JSON.stringify([['bpcond.spin', kl + 1, 4, 3, 'k > 40']]) && e1.moved[0].when === '' && e1.moved[1].when === 'k > 40' && e1.moved[1].every === 3 && e1.back.every === 3 && e1.count.every === 50 && JSON.stringify(e1.list3) === JSON.stringify(['bpcond.spin', al + 1, 0, 50, '']) &&
    e1.cleared.every === 1 && e1.still[0] === true && e1.still[1] === false && JSON.stringify(e1.still[2]) === JSON.stringify(['bpcond.spin', al + 1]) && e1.off[0].when === '' && e1.off[1] === false && e1.off[2] === false, e1);

  // ── the chooser ──
  const box = await pg.evaluate(l => { const r = editor.scroller.getBoundingClientRect(); return { x: r.left + 10, y: r.top + (editor.tops[l] + editor.tops[l + 1]) / 2 - editor.scroller.scrollTop }; }, kl);
  const frame = () => pg.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  await pg.mouse.click(box.x, box.y, { button: 'right' }); await pg.waitForSelector('.bp-cogs', { timeout: 3000 }).catch(() => {});
  const c1 = await pg.evaluate(() => { const el = document.querySelector('.bp-cogs'); return el && { when: el.querySelector('[data-when]').value, every: el.querySelector('[data-every]').value, chips: el.querySelectorAll('[data-cog]').length, all: !!el.querySelector('[data-all]') }; });
  await pg.click('.bp-cogs [data-when]'); await pg.keyboard.type('k > > 1'); const c2 = await pg.evaluate(() => document.querySelector('.bp-cogs [data-when]').classList.contains('bad'));
  await pg.keyboard.press('Enter'); const c3 = await pg.evaluate(l => ({ open: !!document.querySelector('.bp-cogs'), note: document.querySelector('.bp-cogs [data-note]').textContent, bad: document.querySelector('.bp-cogs [data-note]').classList.contains('bad'), bp: editor.breakpoints.has(l) }), kl);
  await pg.fill('.bp-cogs [data-when]', 'k > 40 and by == 5'); await pg.fill('.bp-cogs [data-every]', '2'); await pg.click('.bp-cogs [data-cog="2"]');
  const c4 = await pg.evaluate(l => ({ rule: editor.breakpointRule(l), cogs: editor.breakpointCogs(l), when: document.querySelector('.bp-cogs [data-when]').value, note: document.querySelector('.bp-cogs [data-note]').textContent }), kl);
  await pg.click('.bp-cogs [data-when]'); await pg.keyboard.press('Enter'); await frame();
  const c5 = await pg.evaluate(l => ({ open: !!document.querySelector('.bp-cogs'), rule: editor.breakpointRule(l), cogs: editor.breakpointCogs(l) }), kl);
  // typed and then clicked away from: it is set as well
  await pg.mouse.click(box.x, box.y, { button: 'right' }); await pg.waitForSelector('.bp-cogs', { timeout: 3000 }).catch(() => {});
  const c6 = await pg.evaluate(() => ({ when: document.querySelector('.bp-cogs [data-when]').value, every: document.querySelector('.bp-cogs [data-every]').value, on: [...document.querySelectorAll('.bp-cogs [data-cog].on')].map(c => c.textContent).join('') }));
  // (v230) the chooser starts listening for a click away one turn of the timers after it opens (so that the click that opened it
  // does not close it): a click that comes within that turn - only a script is that quick - leaves it open, with the count set
  // by the box's own change. Found so once in a whole suite and one time in four alone; the wait is a timer queued after its
  await pg.evaluate(() => new Promise(r => setTimeout(r, 30)));
  await pg.fill('.bp-cogs [data-every]', '7'); await pg.mouse.click(700, 500); await frame();
  const c7 = await pg.evaluate(l => ({ open: !!document.querySelector('.bp-cogs'), rule: editor.breakpointRule(l) }), kl);
  // the mark: a white ? on the pill (cog 2's colour), and on a plain red dot
  await pg.evaluate(l => editor.setBreakpointRule(l, { every: 9 }), tl); await frame();
  const px = await pg.evaluate(([a, b]) => [a, b].map(l => { const c = editor.canvas, dpr = c.width / c.clientWidth, y = Math.round(((editor.tops[l] + editor.tops[l + 1]) / 2 - editor.scroller.scrollTop) * dpr), h = Math.round(6 * dpr); const d = c.getContext('2d').getImageData(0, y - h, Math.round(editor.gutterW * dpr * 0.6), 2 * h).data; let red = 0, white = 0; for (let i = 0; i < d.length; i += 4) { if (d[i] > 190 && d[i + 1] < 110 && d[i + 2] < 110) red++; if (d[i] > 235 && d[i + 1] > 235 && d[i + 2] > 235) white++; } return { red, white }; }), [tl, lineOf(PC1, /buf\[i & 7\]/)]);
  await pg.evaluate(l => editor.toggleBreakpoint(l), tl);
  check('A breakpoint\'s rule, the chooser: a right-click on a line\'s number shows, under the cogs\' chips, "only when" and "every" (empty and 1 for a line with no rule); a condition with a mistake turns the box red as it is typed, and Enter says what is wrong, sets nothing and keeps the chooser open; a good one with a count is set by Enter, which closes it - the chip clicked before is kept beside it; opened again it shows the rule and the cog; a count typed and then clicked away from is set too; a breakpoint with a rule has a white ? in its dot (a line without one has no mark)',
    c1 && c1.when === '' && c1.every === '1' && c1.chips === 8 && c1.all && c2 === true && c3.open && c3.bad && c3.note.length > 10 && c3.bp === false && c4.cogs === 4 && c4.when === 'k > 40 and by == 5' && c5.open === false && c5.rule.when === 'k > 40 and by == 5' && c5.rule.every === 2 && c5.cogs === 4 &&
    c6.when === 'k > 40 and by == 5' && c6.every === '2' && c6.on === '2' && c7.open === false && c7.rule.every === 7 && c7.rule.when === 'k > 40 and by == 5' && px[0].red > 20 && px[0].white > 2 && px[1].red === 0 && px[1].white === 0, { c1, c2, c3, c4, c5, c6, c7, px });

  // ── the two Virtual chips ──
  const stop = () => pg.evaluate(() => { const d = spin2vp2.debug; return d && d.cog ? { cog: d.cog.id, why: d.why, bp: d.bp || null, clock: d.clock, status: (document.getElementById('bp-status').textContent + ' | ' + document.getElementById('vp2-state').textContent) } : null; });
  const waitStop = async (after = -1, ms = 30000) => { await pg.waitForFunction(a => spin2vp2.debug && spin2vp2.debug.cog && spin2vp2.debug.clock !== a, after, { timeout: ms }).catch(() => {}); const s = await stop(); return s && s.clock !== after ? s : null; };
  const go = async ms => { const was = await stop(); await pg.evaluate(() => spin2vp2.runPause()); return waitStop(was ? was.clock : -1, ms); };      // (a stop can come back within a millisecond: told from the last by its clock)
  const val = (line, name, cog) => pg.evaluate(async ([line, name, cog]) => { const r = await spin2vp2.values.read(snap => spin2vp2.values.lookup(snap, line, name, undefined, undefined, cog)); const t = r && String(r.title || ''), m = t && / = (-?[\d,]+)/.exec(t); return m ? +m[1].replace(/,/g, '') : t; }, [line, name, cog]);
  const start = async (line, rule, cogs) => {
    await pg.evaluate(() => { if (spin2vp2.active) spin2vp2.stop(); }); await pg.waitForFunction(() => !spin2vp2.active && !spin2vp2.debug, null, { timeout: 5000 }).catch(() => {});
    await pg.evaluate(([line, rule, cogs]) => { for (const x of [...editor.breakpoints]) editor.toggleBreakpoint(x); editor.setBreakpointRule(line, rule); if (cogs) editor.setBreakpointCogs(line, cogs); }, [line, rule, cogs || 0]);
    const t0 = Date.now(); await pg.evaluate(() => spin2vp2.simulate()); const s = await waitStop(); return s && { ...s, ms: Date.now() - t0 };
  };
  for (const [chip, name, src] of [['P1', 'bpcond.spin', PC1], ['P2', 'bpcond.spin2', PC2]]) {
    await open(name, src);
    const K = lineOf(src, /k \+= by/), A = lineOf(src, /add acc, #1/), T = lineOf(src, /total := i/);
    // a Spin local: cog 2 counts in fives and is past 40 first
    const a1 = await start(K, { when: 'k > 40' }), a1k = a1 && await val(K, 'k', a1.cog), a2 = await go(), a2k = a2 && await val(K, 'k', a2.cog);
    // ... with a second name, for the cog that counts in ones
    const b1 = await start(K, { when: 'k => 40 and by == 1' }), b1k = b1 && await val(K, 'k', b1.cog);
    // a count alone, for cog 2: its 10th and its 20th pass; started again, counted from none
    const c1 = await start(K, { every: 10 }, 1 << 2), c1k = c1 && await val(K, 'k', 2), c2 = await go(), c2k = c2 && await val(K, 'k', 2), c3 = await start(K, { every: 10 }, 1 << 2);
    // the two together: of the passes with k a multiple of ten, each third
    const d1 = await start(K, { when: 'k // 10 == 0', every: 3 }, 1 << 2), d1k = d1 && await val(K, 'k', 2), d2 = await go(), d2k = d2 && await val(K, 'k', 2);
    // the rule changed while it is stopped: the new one holds from the next pass, counted from none
    await pg.evaluate(l => editor.setBreakpointRule(l, { when: 'k == 500' }), K); const d3 = await go(), d3k = d3 && await val(K, 'k', 2);
    // a PASM cog's own register: 500 passes that do not stop, then the one that does
    const p1 = await start(A, { when: 'acc == 500' }), p1v = p1 && await val(A, 'acc', p1.cog);
    // a VAR array's element and a VAR
    const v1 = await start(T, { when: 'buf[3] == 11 and total > 5' }), v1i = v1 && await val(T, 'i', 0);
    // a name that cannot be read: it stops at once and says so
    const n1 = await start(K, { when: 'nosuch > 1' });
    await pg.evaluate(() => spin2vp2.stop()); await pg.waitForTimeout(200);
    check(`A breakpoint's rule, the Virtual ${chip}: "k > 40" on the line two cogs run stops the cog that counts in fives with k = 45 - pass 1, said in the status line - and next with 50; "k => 40 and by == 1" stops the other with k = 40; "every 10" for cog 2 stops at its 10th pass (k = 45) and its 20th (95), and a new run counts from none; "k // 10 == 0, every 3" stops at k = 20 and 50 (passes 3 and 6); changed to "k == 500" while stopped it next stops at 500, pass 1; a PASM cog's "acc == 500" stops it with its register at 500 after 500 passes that did not; "buf[3] == 11 and total > 5" stops cog 0 at i = 12; a name that cannot be read stops the first cog to come and the status line says which name`,
      a1 && a1.cog === 2 && a1.why === 'breakpoint' && a1k === 45 && a1.bp && a1.bp.pass === 1 && /AT A BREAKPOINTcog \d · \S+ line \d+ \(when k > 40 · pass 1\)/.test(a1.status) && a2 && a2.cog === 2 && a2k === 50 && a2.bp.pass === 2 &&
      b1 && b1.cog === 1 && b1k === 40 && c1 && c1.cog === 2 && c1.bp.pass === 10 && c1k === 45 && /\(pass 10, every 10\)/.test(c1.status) && c2 && c2.bp.pass === 20 && c2k === 95 && c3 && c3.bp.pass === 10 &&
      d1 && d1.bp.pass === 3 && d1k === 20 && d2 && d2.bp.pass === 6 && d2k === 50 && d3 && d3k === 500 && d3.bp.pass === 1 && d3.cog === 2 && p1 && p1.why === 'breakpoint' && p1v === 500 && p1.ms < 15000 && v1 && v1.cog === 0 && v1i === 12 &&
      n1 && n1.bp && /nosuch is not a name/.test(n1.bp.err || '') && /COULD NOT BE WORKED OUT: nosuch/.test(n1.status),
      { a1, a1k, a2k, b1: b1 && [b1.cog, b1k], c: [c1 && c1.bp, c1k, c2 && c2.bp, c2k, c3 && c3.bp], d: [d1 && d1.bp, d1k, d2 && d2.bp, d2k, d3 && d3.bp, d3k], p1: p1 && [p1.cog, p1.why, p1v, p1.ms], v1: v1 && [v1.cog, v1i], n1 });
  }

  // ── the AI's hands: rules in live_p2's breakpoints ──
  const live = (action, a) => pg.evaluate(([action, a]) => spin2assistant._tool('live_p2', { action, ...(a || {}) }), [action, a || {}]);
  const K2 = lineOf(PC2, /k \+= by/) + 1;
  const r1 = await live('breakpoints', { lines: [K2], for_cogs: [{ line: K2, cogs: [2] }], rules: [{ line: K2, when: 'k > 40', every: 2 }] }), r2 = await live('breakpoints', { rules: [{ line: K2, when: 'k > > 1' }] });
  await live('start'); const s1 = await waitStop(), dbg = await live('debugger'), kv = s1 && await val(K2 - 1, 'k', 2);
  const r3 = await live('breakpoints', { rules: [{ line: K2, when: '', every: 1 }] }); await live('stop'); await live('breakpoints', { lines: [] });
  check('A breakpoint\'s rule, the assistant: live_p2\'s breakpoints takes rules: [{ line, when, every }] beside lines and for_cogs and lists them back; a when with a mistake comes back under rule_errors and the rule stays; the run stops as the rule says (cog 2, k = 50: the second pass past 40) and "debugger" gives breakpoint: { pass: 2 }; when: "" and every: 1 take the rule off; the tool\'s notes and the news tell of it',
    r1 && JSON.stringify(r1.lines) === `[${K2}]` && JSON.stringify(r1.for_cogs) === JSON.stringify([{ line: K2, cogs: [2] }]) && JSON.stringify(r1.rules) === JSON.stringify([{ line: K2, when: 'k > 40', every: 2 }]) && r2 && r2.rule_errors && r2.rule_errors[0].line === K2 && r2.rules[0].when === 'k > 40' &&
    s1 && s1.cog === 2 && kv === 50 && JSON.stringify(dbg).includes('"pass":2') && r3 && r3.rules === undefined && r3.lines.length === 1 && await pg.evaluate(() => /rules: \[\{ line, when/.test(AI_TOOL_NOTES) && BENCH_NEWS.some(t => /A BREAKPOINT'S RULE/.test(t))),
    { r1, r2, s1, kv, dbg: JSON.stringify(dbg).slice(0, 300), r3 });
  check('A breakpoint\'s rule: no page errors', errs.length === 0, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1300, height: 900 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2500))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
