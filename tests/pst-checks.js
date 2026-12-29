// v243: the Parallax Serial Terminal's control codes in the Bench's terminals (forum, pilot0315, Dec 2026: on a real P1
// "the terminal does not seem to like fullduplexserial home command ... the numbers splash all over the screen").
// A P1's bytes below 32 move a cursor (src/debugwin.js, DebugDisplays.Pst): 0/16 clear, 1 home, 2 x y, 3..6 left right
// up down, 8 backspace, 9 tab, 11 clear to end of line, 12 clear below, 13 new line, 14 x, 15 y.
// Three places: the model by itself, the Virtual P1's serial pane, a real P1's Terminal (a simulated chip on a fake port).
// Called from run.js; also alone.
const path = require('path'), fs = require('fs');
const FDS = fs.readFileSync(path.join(__dirname, 'p1', 'FullDuplexSerial.spin'), 'latin1');
const SRC = `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
OBJ
  ser : "FullDuplexSerial"
VAR
  long n
PUB main
  ser.start(31, 30, 0, 115200)
  waitcnt(clkfreq / 10 + cnt)
  ser.str(string("junk", 13, "more junk", 13))
  ser.tx(16)
  ser.str(string("Encoder test", 13))
  repeat
    n++
    ser.tx(1)
    ser.tx(6)
    ser.tx(9)
    ser.dec(n)
    ser.tx(9)
    ser.str(string("counts"))
    ser.tx(11)
    ser.tx(2)
    ser.tx(3)
    ser.tx(3)
    ser.str(string("at 3,3"))
    waitcnt(clkfreq / 50 + cnt)
`;
module.exports = async function pstChecks(ctx, DIST, check) {
  // ── the model ──
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2 && typeof DebugDisplays !== 'undefined' && window.PropellerBench);
  const m = await pg.evaluate(() => {
    const run = (...parts) => { const p = new DebugDisplays.Pst(); let t = ''; const keeps = []; for (const b of parts) { t = p.apply(t, p.code(typeof b === 'string' ? [...b].map(c => c.charCodeAt(0)) : b)); keeps.push(p.keep); } return { t, keeps, end: p.end }; };
    return {
      plain: run('one\r\ntwo\rthree\nfour').t,
      home: run('12345\r67890\r', [1], 'ab').t,
      clear: run('old\rold\r', [16], 'new').t, clear0: run('old', [0], 'x').t,
      pos: run([2, 4, 2], 'X', [2, 0, 0], 'Y').t,
      posSplit: run([2], [4], [2], 'X').t,
      moves: run('abcdef\rghijkl', [5, 3, 3], 'Z', [6], 'W', [4], 'V').t,
      tab: run('a\tb\t\tc').t, tabBack: run('0123456789abcdefgh', [1], '\t', 'T').t,
      bs: run('abc', [8], 'd').t, bsMid: run('abcdef', [14, 3], [8], '!').t,
      eol: run('abcdef\rxyz', [2, 2, 0, 11]).t, below: run('a\rb\rc\rd', [2, 1, 1, 12]).t,
      xy: run('aaaa\rbbbb\rcccc', [14, 1, 15, 0], 'X', [15, 2], 'Y').t,
      beep: run('a', [7], 'b', [17, 31], 'c').t,
      keep: run('row0\rrow1\rrow2\r', [2, 0, 1, 0x51]).keeps, endAfter: run('ab\rcd', [1], 'x').end, endPlain: run('ab\rcd').end,
      loop: (() => { const p = new DebugDisplays.Pst(); let t = ''; for (let i = 0; i < 500; i++) t = p.apply(t, p.code([1, ...[...('count ' + i + '   ')].map(c => c.charCodeAt(0)), 13, 104, 105])); return t; })(),
    };
  });
  check('Serial Terminal codes, the model: CR, LF and CR LF are each one line end; home (1) writes over the first line; 16 and 0 clear all the text; 2 x y, 14 x and 15 y place the cursor (their numbers may come in later bytes) and a line is filled with spaces up to it; 3 4 5 6 move it; a tab goes to the next eighth column and moves over text without rubbing it out; a backspace takes the character before the cursor; 11 clears to the end of the line, 12 that and the lines below; 7 and the codes above 16 show nothing; a loop of home and a number stays two lines',
    m.plain === 'one\ntwo\nthree\nfour' && m.home === 'ab345\n67890\n' && m.clear === 'new' && m.clear0 === 'x' && m.pos === 'Y\n\n    X' && m.posSplit === '\n\n    X' && m.moves === 'abcdZf\nghijkW V' && m.tab === 'a       b               c' && m.tabBack === '01234567T9abcdefgh'
    && m.bs === 'abd' && m.bsMid === 'ab!def' && m.eol === 'ab\nxyz' && m.below === 'a\nb' && m.xy === 'aXaa\nbbbb\nccYc' && m.beep === 'abc' && m.keep[1] === 5 && m.endAfter === false && m.endPlain === true && m.loop === 'count 499   \nhi', m);

  // ── the Virtual P1 ──
  await pg.evaluate(({ FDS, SRC }) => { spin2build.addFile('FullDuplexSerial.spin', new TextEncoder().encode(FDS)); PropellerBench.open('pst.spin', SRC, { replace: true }); }, { FDS, SRC });
  await pg.waitForTimeout(300);
  await pg.evaluate(() => spin2vp2.simulate());
  await pg.waitForFunction(() => /at 3,3/.test(spin2vp2.serialText) && / 1\d /.test(spin2vp2.serialText), null, { timeout: 90000 }).catch(() => {});
  const v = await pg.evaluate(() => ({ t: spin2vp2.serialText, shown: document.getElementById('vp2-serial') ? document.getElementById('vp2-serial').innerText : null }));
  const want = /^Encoder test\n        \d+ +counts\n\n   at 3,3$/;
  check('Serial Terminal codes, the Virtual P1: a program that clears (16), prints a heading, then for ever goes home (1), down (6), tabs, prints a growing number, clears to the line\'s end (11) and writes at 3,3 (2) shows four lines that stay four lines - nothing of what was printed before the clear, the number in place',
    want.test(v.t) && +v.t.match(/ (\d+) /)[1] >= 10 && (v.shown === null || want.test(v.shown.replace(/\n$/, ''))), v);
  await pg.evaluate(() => { try { spin2vp2.stop(); } catch {} });
  check('Serial Terminal codes: no page error on the Virtual P1 page', errs.length === 0, errs);
  await pg.close();

  // ── a real P1 (a simulated chip behind a fake serial port) ──
  const page = await ctx.newPage(); const errs2 = []; page.on('pageerror', e => errs2.push(e.message));
  await page.addInitScript({ path: path.join(__dirname, 'fake-p2.js') });
  await page.addInitScript({ path: path.join(__dirname, 'lib', 'p1chip.js') });
  await page.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} window.__fakeP2.granted = true; });
  await page.goto(DIST); await page.waitForFunction(() => window.editor && window.spin2download && window.spin2project && window.PropellerBench);
  await page.evaluate(() => {
    const src = id => document.getElementById(id).textContent;
    const mk = new Function(src('p1rom-src') + '\n' + src('p1sim-src') + '\nreturn { P1, rom: Uint8Array.from(atob(P1_ROM_B64), c => c.charCodeAt(0)) };')();
    // (lane 10, 25 Dec 2026) WHOLE PASSES ON ASK: the chip's bytes go to the port in chunks that end wherever its 12 ms of work
    // ended - in the middle of a pass of the program's loop as often as not, which is right (the model must take a code whose
    // numbers come in a later chunk) and stays so. With __fakeP2.wholePasses set, a chunk ends only where a pass ends (the ",3"
    // of "at 3,3": nothing else in the loop has those two bytes) and the rest waits for the next chunk; wholeSent counts them.
    Object.assign(__fakeP2, { chip: 'p1', wholePasses: false, wholeSent: 0, p1Run: (ram, push) => {
      const chip = P1Chip(mk.P1, mk.rom, ram, { baud: 115200 }); let on = true, held = [];
      const tick = () => { if (!on) return; const t = performance.now(), acc = held; held = []; while (performance.now() - t < 12) acc.push(...chip.run(100000));
        if (__fakeP2.wholePasses) { let k = acc.length - 1; while (k > 0 && !(acc[k] === 0x33 && acc[k - 1] === 0x2C)) k--; held = k > 0 ? acc.splice(k + 1) : acc.splice(0); if (acc.length) __fakeP2.wholeSent++; }
        if (acc.length) push(new Uint8Array(acc)); setTimeout(tick, 0); }; tick();
      return { write: b => chip.write(b), stop: () => { on = false; } };
    } });
  });
  await page.evaluate(({ FDS, SRC }) => { spin2build.addFile('FullDuplexSerial.spin', new TextEncoder().encode(FDS)); spin2project.openFile({ name: 'pst.spin' }, new TextEncoder().encode(SRC), { asTop: true }); }, { FDS, SRC });
  await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('button[data-cmd="loadRam"]').click());
  const out = () => page.evaluate(() => document.getElementById('term-out').innerText.replace(/\n$/, ''));
  await page.waitForFunction(() => /at 3,3/.test(document.getElementById('term-out').innerText) && / 1\d /.test(document.getElementById('term-out').innerText), null, { timeout: 120000 }).catch(() => {});
  const n = t => { const k = t.match(/\n {8}(\d+) +counts/); return k ? +k[1] : -1; };
  // (lane 10: FAILED BESIDE OTHERS) "later" was 0.7 s of the wall clock, and the check wants the number HIGHER by then: the chip
  // is a simulated one on this page's own timers, and beside other units 0.7 s is not always one more pass of its loop.
  // What is waited for is the number itself, higher than the one just read (as long as it takes, to a limit); then it is read.
  const r1 = await out(); await page.waitForFunction(was => { const k = document.getElementById('term-out').innerText.match(/\n {8}(\d+) +counts/); return !!k && +k[1] > was; }, n(r1), { timeout: 60000 }).catch(() => {}); const r2 = await out();
  check('Serial Terminal codes, a real P1\'s Terminal: the same program loaded into a P1 shows its heading and the number counting in one place (four lines, and still four lines later, the number higher) - the forum\'s report, where the numbers ran across the page',
    want.test(r1) && want.test(r2) && n(r2) > n(r1) && n(r1) >= 10, { r1, r2 });
  // (lane 10: FAILED BY CHANCE, ALONE TOO - about one run in ten - AND MORE OFTEN BESIDE OTHERS) Two causes, both the test's:
  // 1. WHERE THE CLEAR FELL. It was pressed whenever the test came to it. When the bytes the port had given by then ended in the
  //    middle of a pass - after the pass's home and down, before its number - the rest of that pass was printed at the top of
  //    the emptied pane and stayed there for good ("        14      counts" above the counting line: five lines, not four).
  //    That is what a terminal does with a pass cut in two, not a fault: the check is about the program's NEXT home. So the
  //    chip is asked for whole passes (above), one such chunk is waited for, and the Clear is pressed in the same breath.
  // 2. HOW LONG AFTER. It read the pane a fixed 0.5 s later; beside other units the chip had not always finished a pass by
  //    then. What is waited for now is a whole pass in the emptied pane (its last words, "at 3,3"), to a limit.
  // The comparison is the one it was.
  await page.evaluate(() => { __fakeP2.wholeSent = 0; __fakeP2.wholePasses = true; });
  await page.waitForFunction(() => __fakeP2.wholeSent >= 1, null, { timeout: 60000 }).catch(() => {});
  await page.evaluate(() => { document.getElementById('term-clear') && document.getElementById('term-clear').click(); __fakeP2.wholePasses = false; });
  await page.waitForFunction(() => /at 3,3/.test(document.getElementById('term-out').innerText), null, { timeout: 60000 }).catch(() => {});
  const r3 = await out();
  check('Serial Terminal codes, a real P1\'s Terminal: after the Terminal\'s own Clear the program\'s next home starts at the top of the empty pane', /^\n? {8}\d+ +counts\n\n   at 3,3$/.test(r3), r3);
  await page.evaluate(() => spin2download.stop()); await page.waitForTimeout(300);
  check('Serial Terminal codes: no page error on the real-board page', errs2.length === 0, errs2);
  await page.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1200, height: 800 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2400))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
