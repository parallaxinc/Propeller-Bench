// LANE 2 OF THE COMFORT AUDIT (24 Dec 2026), stage 6: two things lane 1's FOR-LANE-2 asked after stage 2.
// 1. THE ONE READER OF A TYPED NUMBER (STYLE-GUIDE 8, 11 K): spin2values.numIn takes what lane 4's own reader had and it lacked - %%3333, quaternary as Spin
//    writes it, and numIn(text, { bareHex: true }) for a field of addresses, where a number with no mark is hex - so that there is one reader in the app.
// 2. THE VALUES BOX WITH EIGHT COGS IN ONE METHOD (lane 3: "the whole line wide at 1366 px (seen, not measured)"). Measured: eight three-digit values are a
//    box of 343 px, eight of ten digits and a sign one of 804; a parameter's and a local's on one line are 1035 px from the gutter. The room between the
//    gutter and the minimap is 1090 px in a 1366 page (it fits) and 1004 in a 1280 one: there the last cog's value lay under the minimap and nothing reached
//    it, for the boxes hold on to the gutter while the code goes sideways. Now the page goes sideways by what is over, and that line's boxes go with it.
// It runs alone: node tests/lane-2-widebox-checks.js   (the integrator registers it)
const path = require('path'), fs = require('fs');
const MANY2 = fs.readFileSync(path.join(__dirname, '..', 'demos', 'many', 'Cogs_In_One_Method.spin2'), 'utf8'), MANY1 = fs.readFileSync(path.join(__dirname, '..', 'demos', 'many', 'Cogs_In_One_Method.spin'), 'utf8').replace('i from 0 to 5', 'i from 0 to 6');
module.exports = async function lane2WideBoxChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.addInitScript(() => { try { localStorage.setItem('spin2.dbgcol', '216'); } catch {} });      // (v264: the stopped cog's column at its own 216 px whatever the stop - the page is 216 px wider for it)
  await pg.setViewportSize({ width: 1366 + 216, height: 768 }) /* (v264: + the stopped cog's column, so the code has the width these were measured in) */;
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2build && window.spin2values);
  const wait = ms => pg.waitForTimeout(ms), e = (f, a) => pg.evaluate(f, a), row = (what, rule, thing, ok, got) => check(`lane 2, ${what}, rule ${rule}: ${thing}`, !!ok, got);

  // ── the reader ──
  { const got = await e(() => { const n = spin2values.numIn, h = { bareHex: true }; return {
      as: [n('255'), n('$FF'), n('0xff'), n('%1111_1111'), n('0b1111_1111'), n(' 2_55 '), n('80,000,000'), n('"A"'), n('-5'), n('-$10')],
      quat: [n('%%3333'), n('%%0'), n('-%%10'), n('%%33_33'), n('%%4'), n('%%')],
      hex: [n('1F0', h), n('a0', h), n('10', h), n('-10', h), n('$10', h), n('0x10', h), n('%101', h), n('%%33', h), n('FFFF_FFFF', h), n('0b11', h), n('"A"', h)],
      not: [n('1F0'), n('a0'), n(''), n('$'), n('12x'), n('g1', h), n('', h), n('1,000', h), n('--1'), n('%12')] }; });
    row('the number reader', 'K', 'every form it read before is read as before ($FF, 0xff, %1111_1111, 0b..., 2_55, 80,000,000, "A", -5, -$10)', got.as.join() === '255,255,255,255,255,255,80000000,65,-5,-16', got.as);
    row('the number reader', 'K', '%%3333 is quaternary, as Spin writes it (%%4 and a bare %% are not numbers)', got.quat.slice(0, 4).join() === '255,0,-4,255' && got.quat.slice(4).every(Number.isNaN), got.quat);
    row('the number reader', 'K', 'numIn(text, { bareHex: true }): a number with no mark is hex (1F0, a0, 10 = 16); $, 0x, % and %% mean what they mean; 0b11 is hex there', got.hex.join() === '496,160,16,-16,16,16,5,15,4294967295,2833,65', got.hex);
    row('the number reader', 'L', 'what is no number is NaN in both ways of reading (1F0 and a0 with no mark and no bareHex; "", $, 12x, g1, a comma in an address, --1, %12)', got.not.every(Number.isNaN), got.not.map(String)); }

  // ── eight cogs' longest values on one line ──
  const look = () => e(() => { const sc = editor.scroller, mm = editor.mm.getBoundingClientRect(), r0 = sc.getBoundingClientRect(), edge = Math.round(mm.left - r0.left), a = (editor._valRects || []).map(q => ({ line: q.line, x0: Math.round(q.x), x1: Math.round(q.x + q.w), y: q.y + q.h / 2, cogs: (q.pxs || []).length, last: (q.pxs || [])[(q.pxs || []).length - 1] }));
    return { edge, gutter: editor.gutterW, range: sc.scrollWidth - sc.clientWidth, sl: Math.round(sc.scrollLeft), right: a.length ? Math.max(...a.map(q => q.x1)) : null, under: a.filter(q => q.x1 > edge).length, eight: a.filter(q => q.cogs === 8).length, widest: a.length ? Math.max(...a.map(q => q.x1 - q.x0)) : 0, box: a.filter(q => q.cogs === 8).sort((p, q) => q.x1 - p.x1)[0] || null, left: r0.left, top: r0.top }; });
  for (const [chip, name, src0] of [['P2', 'many.spin2', MANY2], ['P1', 'many.spin', MANY1]]) {
    const src = src0.replace('w := a * 100', 'w := -1_000_000_000 - a'), what = `Values, the Virtual ${chip}, eight cogs in one method`;
    await pg.setViewportSize({ width: 1366 + 216, height: 768 }) /* (v264: + the stopped cog's column, so the code has the width these were measured in) */; await wait(300);
    await e(async ([name, src]) => { if (spin2vp2.active) await spin2vp2.stop(); PropellerBench.open(name, src, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); editor.breakpoints.clear(); await spin2vp2.simulate({}); }, [name, src]);
    await wait(2500); await e(() => PropellerBench.tool('live_p2', { action: 'pause' }).catch(() => null)); await pg.waitForFunction(() => spin2vp2.debug, null, { timeout: 15000 }).catch(() => {});
    await e(() => spin2values.set(true)); await pg.waitForFunction(() => (editor._valRects || []).filter(q => (q.pxs || []).length === 8).length >= 2, null, { timeout: 8000 }).catch(() => {}); await wait(600);
    const wide = await look();
    row(what, '9 M', 'in a 1366 page two eight-cog boxes of the longest values a long has are on one line and end before the minimap; the page has no sideways bar for them', wide.eight >= 2 && wide.widest > 700 && wide.under === 0 && wide.range === 0, wide);
    await pg.setViewportSize({ width: 1280 + 216, height: 768 }); await wait(700); const a = await look();
    row(what, '9', 'in a 1280 page they pass the minimap\'s edge - and the page goes sideways by just what is over, to the pixel (4 px clear of the minimap)', a.under > 0 && a.range === a.right - a.edge + 4, a);
    let calls = 0; await e(() => { window.__sp = 0; const f = editor._updateSpacer.bind(editor); editor.__sp0 = editor._updateSpacer; editor._updateSpacer = () => { window.__sp++; f(); }; }); await e(() => { editor.scroller.scrollTop += 40; }); await wait(400); await e(() => { editor.scroller.scrollTop -= 40; }); await wait(900); calls = await e(() => { const n = window.__sp; delete editor._updateSpacer; return n; });
    const a2 = await look();
    row(what, 'G', 'the room holds still: the page moved up and down and left standing a second, its width is not set again (no bar that comes and goes)', calls === 0 && a2.range === a.range, { calls, before: a.range, after: a2.range });
    await e(() => { editor.scroller.scrollLeft = 1e6; }); await wait(500); const b = await look();
    row(what, '9', 'gone sideways to the end, no box is under the minimap: the last cog\'s value is in sight', b.sl === a.range && b.under === 0 && b.right <= b.edge, b);
    // the last cog's value is the one a press means there (its tip names cog 7); a press in the gutter where a box has gone under it is the gutter's
    await pg.mouse.move(b.left + b.box.x1 - 13, b.top + b.box.y); await pg.mouse.move(b.left + b.box.x1 - 12, b.top + b.box.y); await wait(900); const tip = await e(() => (editor.tip.hidden ? '' : editor.tip.innerText)), hand = await e(() => editor.scroller.style.cursor);
    row(what, 'D E F', 'there the pointer on the last value is a hand and its tip names cog 7', hand === 'pointer' && /cog 7/i.test(tip), { hand, tip: tip.slice(0, 200) });
    const bp0 = await e(() => editor.breakpoints.size); await pg.mouse.move(b.left + 20, b.top + b.box.y); await wait(200); const gut = await e(() => ({ hot: editor._valHot, v: !!editor._valueAt(20, editor._mouseAt ? editor._mouseAt.y : 0) }));
    row(what, 'F', 'a box gone sideways under the gutter is not pressed through the gutter', gut.hot === false && gut.v === false, { gut, bp0 });
    await pg.mouse.move(5, 5); await e(() => { editor.scroller.scrollLeft = 0; }); await wait(300);
    await e(() => spin2values.set(false)); await wait(500); const off = await look();
    row(what, '9', 'Values off: the sideways room is gone again', off.range === 0, off);
    await e(async () => { if (spin2vp2.active) await spin2vp2.stop(); }); await wait(300); }
  // ── (v262; lane 8, turn 19: "EVERYWHERE ALIKE, A LONG STRING'S BOX") byte msg[64] {zstr} holding 34 characters: on the Virtual P2 the box ended after 16 with
  //    dots and its hover had the same cut string (it was made from the sixteen numbers the hover lists); on the Virtual P1 the box had it whole. On both the
  //    box shows sixteen characters and the dots, and the hover the whole (the guides' sentence) ──
  { const body = p2 => `VAR byte msg[64] {zstr}\n  byte big[64] {zstr}\nPUB go${p2 ? '()' : ''} | i\n  bytemove(@msg, @text, 35)\n  bytemove(@big, @sixty, 61)\n  repeat\n    i++\n    msg[0] := msg[0]\nDAT\ntext byte "hello world, this is a long string", 0\nsixty byte "123456789012345678901234567890123456789012345678901234567890", 0\n`, got = {};
    for (const [chip, name, src, bp] of [['P2', 'str.spin2', 'CON _clkfreq = 20_000_000\n' + body(true), 7], ['P1', 'str.spin', 'CON _clkmode = xtal1 + pll16x, _xinfreq = 5_000_000\n' + body(false), 7]]) {
      await pg.setViewportSize({ width: 1366 + 216, height: 768 }) /* (v264: + the stopped cog's column, so the code has the width these were measured in) */; await e(async ([name, src, bp]) => { if (spin2vp2.active) await spin2vp2.stop(); spin2values.set(false); PropellerBench.open(name, src, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); editor.breakpoints.clear(); editor.toggleBreakpoint(bp); await spin2vp2.simulate({}); }, [name, src, bp]);
      await pg.waitForFunction(() => spin2vp2.debug, null, { timeout: 15000 }).catch(() => {}); await e(() => spin2values.set(true)); await pg.waitForFunction(() => (editor._valRects || []).some(q => q.k && q.k.tag), null, { timeout: 8000 }).catch(() => {}); await wait(500);
      const b = await e(() => { const r0 = editor.scroller.getBoundingClientRect(), of = n => (editor._valRects || []).find(q => q.line === 1 + (n === 'big' ? 1 : 0) && editor.buf.lines[q.line].slice(q.k.s, q.k.e) === n), m = of('msg'), g = of('big'); return m && g ? { msg: m.k.text, big: g.k.text, x: r0.left + m.x + m.w / 2, y: r0.top + m.y + m.h / 2 } : null; });
      let tip = ''; if (b) { await pg.mouse.move(b.x + 1, b.y); await pg.mouse.move(b.x, b.y); await wait(1000); tip = await e(() => (editor.tip.hidden ? '' : editor.tip.innerText.split('\n')[0])); await pg.mouse.move(5, 5); } got[chip] = { box: b && b.msg, big: b && b.big, tip };
      row(`Values, the Virtual ${chip}, a string`, 'M', 'a {zstr} byte array holding 34 characters: the box shows sixteen and the dots, the first line of its hover has the string whole; one holding 60: the box sixteen and the dots', !!b && b.msg === '"hello world, thi\u2026"' && tip === 'msg = "hello world, this is a long string"' && b.big === '"1234567890123456\u2026"', got[chip]);
      await e(async () => { spin2values.set(false); if (spin2vp2.active) await spin2vp2.stop(); }); await wait(300); }
    check('lane 2, Values, a string: the Virtual P2 and the Virtual P1 show the same box for the same string', !!got.P2 && !!got.P1 && got.P2.box === got.P1.box && got.P2.big === got.P1.big && got.P2.tip === got.P1.tip, got); }
  check('lane 2, the wide boxes: the page threw no error', errs.length === 0, errs.slice(0, 3));
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] }), ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2400))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
