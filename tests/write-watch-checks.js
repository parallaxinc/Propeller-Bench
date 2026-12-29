// v263 (rogloh, the forum #731; Chip, 26 Dec 2026: "both simulators will be able to stop on value-written-to-hub/cog/LUT(P2-only)? I think being able to specify
// a certain trigger value with an optional mask would be good." - "That all sounds good. Proceed."): THE WRITE-WATCH, ALIKE ON THE VIRTUAL P2 AND THE VIRTUAL P1.
//   - a name's menu has "Stop when written", "Log when written", "Which writes..." under "Copy its address"; a row that is on carries the tick;
//   - a stop: the pill says AT A WRITE, which cog wrote, the name, the file and line; "Watched writes" lists it with the value and what it was;
//   - a value under a mask, every Nth write, a choice of cogs; log instead of stop; SEVERAL WATCHES AT ONCE, written by different cogs;
//   - a cog's register (both chips) and a LUT long (the P2) - the P1 has no LUT and leaves such a watch out;
//   - "Hub recently written" has the shown cog's write; a real board's rows are dimmed and say why; the list is kept; a watched name is underlined.
// Runs alone: node tests/write-watch-checks.js
const path = require('path');
const SPIN = { p2: ['ww.spin2', `CON _clkfreq = 20_000_000
VAR
  long count
  long total
  long stack[32]

PUB go() | i
  cogspin(NEWCOG, helper(), @stack)
  repeat
    total += 3
    waitms(2)

PRI helper()
  repeat
    count++
    waitms(1)
`], p1: ['ww.spin', `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
VAR
  long count
  long total
  long stack[32]

PUB go | i
  cognew(helper, @stack)
  repeat
    total += 3
    waitcnt(clkfreq / 500 + cnt)

PRI helper
  repeat
    count++
    waitcnt(clkfreq / 1000 + cnt)
`] };
const PASM = { p2: ['wr.spin2', `CON _clkfreq = 20_000_000
PUB go()
  coginit(NEWCOG, @pasm, 0)
  repeat
    waitms(10)
DAT org
pasm  add x, #1
      wrlut x, #5
      waitx ##20_000
      jmp #pasm
x     long 0
`], p1: ['wr.spin', `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
PUB go
  cognew(@pasm, 0)
  repeat
    waitcnt(clkfreq / 100 + cnt)
DAT org
pasm  add x, #1
      mov t, cnt
      add t, dly
      waitcnt t, #0
      jmp #pasm
x     long 0
t     long 0
dly   long 80_000
`] };
module.exports = async function writeWatchChecks(ctx, DIST, check) {
  const errs = [];
  for (const chip of ['p2', 'p1']) { const V = chip === 'p2' ? 'the Virtual P2' : 'the Virtual P1', say = (t, ok, d) => check(`the write-watch, ${V}: ${t}`, !!ok, d);
    const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(chip + ': ' + e.message)); await pg.setViewportSize({ width: 1330, height: 860 }); await pg.addInitScript(() => { if (!sessionStorage.getItem('ww-kept')) { try { localStorage.clear(); } catch {} } });
    await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2build && window.spin2values && window.spin2writes);
    const ev = (f, a) => pg.evaluate(f, a), wait = ms => pg.waitForTimeout(ms);
    const start = async ([name, src]) => { await ev(async ([name, src]) => { const g = document.getElementById('gs-win'); if (g) { const x = g.querySelector('.x'); if (x) x.click(); } if (spin2vp2.active) await spin2vp2.stop(); PropellerBench.open(name, src, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); editor.breakpoints.clear(); await spin2vp2.simulate({}); }, [name, src]); await wait(500); };
    const pause = async () => { await ev(() => PropellerBench.tool('live_p2', { action: 'pause' }).catch(() => null)); await pg.waitForFunction(() => spin2vp2.debug, null, { timeout: 15000 }); await wait(250); };
    const look = () => ev(() => { const d = spin2vp2.debug; return { stopped: !!d, why: d && d.why, clock: d && d.clock, write: d && d.write || null, pill: (document.querySelector('.run-state') || {}).textContent || '', kind: (document.querySelector('.run-state') || {}).className || '',
      seen: [...document.querySelectorAll('.ww-seen tr')].map(r => [...r.cells].map(c => c.textContent.trim())), dots: [...document.querySelectorAll('.ww-seen .ww-dot')].map(e => e.className.replace('ww-dot ', '')), hub: [...document.querySelectorAll('.ww-hub tr')].map(r => [...r.cells].map(c => c.textContent.trim())) }; });
    // Continue, and the next stop (another clock than the last) - or none within ms
    const go = async (ms = 8000) => { const c0 = await ev(() => spin2vp2.debug && spin2vp2.debug.clock); await ev(() => document.getElementById('vp2-continue').click());
      const got = await pg.waitForFunction(c => spin2vp2.debug && spin2vp2.debug.clock !== c, c0, { timeout: ms }).then(() => true, () => false); await wait(200); return got ? look() : null; };
    const spotOf = name => ev(name => { const ln = editor.buf.lines.findIndex(l => new RegExp('^\\s+' + name + '\\b').test(l) && !/long/.test(l)); editor.scrollIntoView({ line: Math.min(ln + 3, editor.buf.lineCount - 1), ch: 0 }); const r = editor.scroller.getBoundingClientRect(), xs = editor.layout(ln).xs, ch = editor.buf.lines[ln].indexOf(name);
      return { x: r.left - editor.scroller.scrollLeft + editor.gutterW + editor.padLeft + xs[ch] + 6, y: r.top - editor.scroller.scrollTop + editor.tops[ln + 1] - 12, line: ln + 1 }; }, name);
    const menuOn = async name => { const s = await spotOf(name); await wait(250); await pg.mouse.click(s.x, s.y, { button: 'right' }); await pg.waitForSelector('.name-menu', { timeout: 5000 }); await wait(150);
      return ev(() => [...document.querySelectorAll('.name-menu button')].map(b => ({ t: b.textContent, on: b.getAttribute('aria-checked') === 'true', dim: b.disabled, tip: b.title }))); };
    const press = t => ev(t => { const b = [...document.querySelectorAll('.name-menu button')].find(b => b.textContent === t); b.click(); }, t);
    const num = t => parseInt(String(t).replace(/^\$/, ''), 16);

    // ── a variable: the menu, the stop ──
    await start(SPIN[chip]); await pause();
    const m0 = await menuOn('count'), names = m0.map(r => r.t), at = names.findIndex(t => /^Copy its address/.test(t));
    say('a right click on a name in a run has "Stop when written", "Log when written" and "Which writes..." right under "Copy its address", none ticked or dimmed, each with a hover',
      at >= 0 && names[at + 1] === 'Stop when written' && names[at + 2] === 'Log when written' && names[at + 3] === 'Which writes\u2026' && m0.slice(at + 1, at + 4).every(r => !r.on && !r.dim && r.tip.length > 20), m0.map(r => r.t));
    await press('Stop when written'); await wait(200);
    const l1 = await ev(() => spin2writes.list()), m1 = await menuOn('count'); await pg.keyboard.press('Escape');
    say('"Stop when written" makes a watch on the name\'s long in hub - any cog, any value, every write, stopping - and the row then carries the tick ("Log when written" does not)',
      l1.length === 1 && l1[0].space === 'hub' && l1[0].name === 'count' && l1[0].len === 4 && l1[0].unit === 4 && l1[0].stop === true && l1[0].cogs === 255 && l1[0].value === null && l1[0].chip === chip && m1.find(r => r.t === 'Stop when written').on && !m1.find(r => r.t === 'Log when written').on, { l1, m1: m1.map(r => [r.t, r.on]) });
    const s1 = await go(), s2 = await go(), line = (await spotOf('count')).line, file = SPIN[chip][0];
    say('Continue stops at the write: the pill is red, AT A WRITE, "cog 1 wrote count" with the file and the line of count++; and again at the next write, one higher',
      s1 && s2 && s1.why === 'write' && /rs-break/.test(s1.kind) && s1.pill === `AT A WRITEcog 1 wrote count \u00b7 ${file} line ${line}` && s1.write.cog === 1 && s1.write.now === s1.write.was + 1 && s2.write.now === s1.write.now + 1 && s2.write.was === s1.write.now, { s1: s1 && [s1.pill, s1.write], s2: s2 && s2.write });
    say('"Watched writes" lists them, the newest first: the red dot, count and its address, the value written, "was" the one before, "cog 1 \u00b7 line N", "this step" then "1 ago"',
      s2 && s2.seen.length === 2 && s2.dots[0] === 'stop' && /^count \$[0-9A-F]{5}$/.test(s2.seen[0][0]) && num(s2.seen[0][1]) === s2.write.now && s2.seen[0][2] === 'was $' + s2.write.was.toString(16).toUpperCase().padStart(8, '0') && s2.seen[0][3] === `cog 1 \u00b7 line ${line}` && s2.seen[0][4] === 'this step' && s2.seen[1][4] === '1 ago', s2 && s2.seen);
    say('"Hub recently written" - the shown cog\'s own writes - has count\'s long with the same value, "this step"', s2 && s2.hub.some(r => /^count /.test(r[0]) && num(r[1]) === s2.write.now && r[3] === 'this step'), s2 && s2.hub.slice(0, 4));

    // ── a value under a mask; every Nth; a choice of cogs ──
    const id = l1[0].id, want = (s2.write.now + 5) & 0xFF;
    await ev(([id, v]) => { spin2writes.update(id, { value: v, mask: 0xFF }); }, [id, want]); const s3 = await go();
    say('a value under a mask ($FF): the writes between do not stop - it stops when the low byte written is the value', s3 && s3.why === 'write' && (s3.write.now & 0xFF) === want && s3.write.now === s2.write.now + 5, { want, got: s3 && s3.write });
    await ev(id => { spin2writes.update(id, { value: null, mask: null, every: 4 }); }, id); const s4 = await go(), s5 = await go();
    say('every 4th write: each stop is four writes after the last', s4 && s5 && s5.write.now === s4.write.now + 4, { a: s4 && s4.write.now, b: s5 && s5.write.now });
    await ev(id => { spin2writes.update(id, { every: 1, cogs: 1 }); }, id); const s6 = await go(1500), run6 = await ev(() => !spin2vp2.debug);
    say('only cog 0\'s writes count: cog 1 writes count as before and the chip runs on', s6 === null && run6, { s6: s6 && s6.pill, run6 });
    await pause();

    // ── log, and several at once ──
    await ev(id => { spin2writes.update(id, { cogs: 255, stop: false }); }, id); await ev(() => document.getElementById('vp2-continue').click()); await wait(900);
    const ran = await ev(() => !spin2vp2.debug); await pause(); const g1 = await look();
    say('"is logged, the run goes on": the chip did not stop; at a Pause "Watched writes" has the last writes of count, each by cog 1, with the blue ring', ran && g1.seen.length >= 3 && g1.seen.every(r => /^count /.test(r[0]) && /^cog 1/.test(r[3])) && g1.dots.every(d => d === 'log'), { ran, n: g1.seen.length, first: g1.seen[0], dots: g1.dots.slice(0, 3) });
    const mt = await menuOn('total'); await press('Stop when written'); await wait(200); const s7 = await go(), l7 = await ev(() => spin2writes.list().map(w => [w.name, w.stop]));
    say('SEVERAL AT ONCE: count logged and total stopping - the stop is cog 0\'s write of total (three higher), and the list has both names, each with its cog and its mark',
      s7 && s7.why === 'write' && /^AT A WRITEcog 0 wrote total/.test(s7.pill) && s7.write.now === s7.write.was + 3 && s7.seen.some(r => /^total /.test(r[0]) && /^cog 0/.test(r[3])) && s7.seen.some(r => /^count /.test(r[0]) && /^cog 1/.test(r[3])) && s7.dots.includes('stop') && s7.dots.includes('log') && l7.length === 2, { pill: s7 && s7.pill, seen: s7 && s7.seen.slice(0, 4), l7 });
    const und = await ev(() => { const m = editor.writeNamesOf(); return m ? [...m] : null; });
    say('the watched names are underlined in the source: count as logged, total as stopping', und && und.length === 2 && und.some(e => e[0] === 'count' && e[1] === 'log') && und.some(e => e[0] === 'total' && e[1] === 'stop'), und);

    // ── the chooser ──
    await menuOn('total'); await press('Which writes\u2026'); await pg.waitForSelector('.ww-rule', { timeout: 5000 });
    const ch = await ev(() => { const el = document.querySelector('.ww-rule'); return { head: el.querySelector('b').textContent, chips: el.querySelectorAll('i[data-cog]').length, any: el.querySelector('[data-all]').classList.contains('on'), stop: el.querySelector('[data-stop="1"]').checked, val: el.querySelector('[data-val]').placeholder, mask: el.querySelector('[data-mask]').placeholder }; });
    await pg.fill('.ww-rule [data-val]', '$1F'); await pg.fill('.ww-rule [data-mask]', '%1111'); await pg.click('.ww-rule i[data-cog="0"]'); await pg.click('.ww-rule [data-stop="0"]'); await pg.keyboard.press('Escape'); await wait(200);
    const lc = await ev(() => spin2writes.list().find(w => w.name === 'total'));
    say('"Which writes..." opens the chooser in the breakpoint chooser\'s form - "total: a write by", eight cog chips, Any cog lit, the value and the mask empty - and what is set there is the watch: $1F under %1111, cog 0 alone, logged',
      ch.head === 'total: a write by' && ch.chips === 8 && ch.any && ch.stop && ch.val === 'any value' && ch.mask === 'all bits' && lc && lc.value === 0x1F && lc.mask === 0xF && lc.cogs === 1 && lc.stop === false && !(await ev(() => !!document.querySelector('.ww-rule'))), { ch, lc });
    const real = await ev(() => spin2writes.rows({ space: 'hub', addr: 0x100, len: 4, unit: 4, name: 'x' }, false).map(r => [r.can, r.title]));
    say('on a real board the three rows are dimmed and their hover says why', real.length === 3 && real.every(r => r[0] === false && /real board cannot tell a write/.test(r[1])), real);
    const kept = await ev(() => JSON.parse(localStorage.getItem('spin2.writes') || '[]').map(w => w.name));
    say('the list is kept for the next visit', kept.length === 2 && kept.includes('count') && kept.includes('total'), kept);

    // ── a cog's register; the P2's LUT ──
    await ev(() => { for (const w of spin2writes.list()) spin2writes.remove(w.id); }); await start(PASM[chip]); await pause();
    await ev(chip => { spin2writes.toggle({ chip, space: 'reg', cog: 1, addr: 5, len: 1, unit: 4, name: '' }, true); }, chip); const r1 = await go(), r2 = await go();
    say('a cog\'s register (cog 1, $005): it stops when the cog\'s ADD writes it - "cog 1 wrote register $005", one higher each time',
      r1 && r2 && r1.why === 'write' && /^AT A WRITEcog 1 wrote register \$005/.test(r1.pill) && r1.write.space === 'reg' && r1.write.now === r1.write.was + 1 && r2.write.now === r1.write.now + 1, { pill: r1 && r1.pill, a: r1 && r1.write, b: r2 && r2.write });
    await ev(chip => { for (const w of spin2writes.list()) spin2writes.remove(w.id); spin2writes.toggle({ chip, space: 'lut', cog: 1, addr: 5, len: 1, unit: 4, name: '' }, true); }, chip);
    if (chip === 'p2') { const u1 = await go();
      say('a LUT long (cog 1, $005): it stops when the cog\'s WRLUT writes it - "cog 1 wrote LUT $005" - with the register\'s value', u1 && u1.why === 'write' && /^AT A WRITEcog 1 wrote LUT \$005/.test(u1.pill) && u1.write.space === 'lut' && u1.write.now === u1.write.was + 1 && u1.write.now === r2.write.now, { pill: u1 && u1.pill, w: u1 && u1.write }); }
    else { const u1 = await go(1200), sent = await ev(() => spin2writes.forWorker('p1').length);
      say('the P1 has no LUT: such a watch is not sent to the chip, and the run goes on', u1 === null && sent === 0, { u1: u1 && u1.pill, sent }); }
    await ev(() => { for (const w of spin2writes.list()) spin2writes.remove(w.id); }); await pg.close(); }
  check('the write-watch: no page errors on either chip', errs.length === 0, errs.slice(0, 4));
};
if (require.main === module) (async () => { const { chromium } = require('playwright'); const b = await chromium.launch(); const ctx = await b.newContext();
  let bad = 0; const check = (n, ok, d) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '\n     ' + JSON.stringify(d).slice(0, 900))); if (!ok) bad++; };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); await b.close(); process.exit(bad ? 1 : 0); })();
