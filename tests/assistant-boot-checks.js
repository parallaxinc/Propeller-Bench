// v203: what the assistant's private test runs lacked - the boot path (a P2 booted through its ROM from the flash,
// which Load flash's own loader programmed, or from the card; a P1 booted from its EEPROM), bytes put into the flash
// beforehand, values BY NAME (as the editor's hover gives them), the P1's EEPROM read back, and a picture window of
// the person's run as a grid of colours. No call to Claude. Called from run.js; also alone.
const path = require('path');
module.exports = async function assistantBootChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project);
  const P2SRC = 'CON _clkfreq = 20_000_000\nVAR long count, arr[4]\n    byte flag\nPUB go() | i\n  flag := 7\n  arr[2] := 1234\n  repeat\n    pintoggle(8)\n    count++\n    bump(count)\n    waitms(1)\nPRI bump(n) : r | tmp\n  tmp := n * 2\n  r := tmp + 1\n  total := r\n  repeat while n == 40\nDAT\ntotal long 5\n';
  const r = await pg.evaluate(async SRC => {
    const B = PropellerBench, o = {}, T = (n, a) => B.tool(n, a);
    B.open('boot.spin2', SRC);
    o.ram = await T('test_program', { clocks: 3000000 });
    o.v = await T('inspect_run', { what: 'value', names: ['count', 'arr', 'flag', 'total', 'nope'] });
    o.loc = await T('inspect_run', { what: 'value', names: ['n', 'tmp'], line: 13 });
    o.fl = await T('test_program', { clocks: 3000000, board: { boot: 'flash', flash_data: [{ addr: 0x100000, text: 'HELLO' }] } });
    o.flv = await T('inspect_run', { what: 'value', name: 'flag' }); o.flr = await T('inspect_run', { what: 'flash', addr: 0x100000, len: 5 }); o.fl0 = await T('inspect_run', { what: 'flash', addr: 0, len: 8 });
    o.sd = await T('test_program', { clocks: 8000000, board: { boot: 'sd' } }); o.sdv = await T('inspect_run', { what: 'value', name: 'flag' });
    return o;
  }, P2SRC);
  const val = (o, n) => o && o.values && o.values[n] && o.values[n].is;
  check('assistant, by name: inspect_run "value" reads a private run\'s VAR long (count: the loop\'s count, stopped at 40 by the program), a VAR array (arr[2] = 1234), a VAR byte (flag = 7) and a DAT long (total = 81) as the editor\'s hover does, says so for a name that is not there, and with a line inside the method gives its parameter and local (n = 40, tmp = 80)',
    r.ram.compiled && val(r.v, 'count') === 'count = 40' && /1234/.test(val(r.v, 'arr')) && val(r.v, 'flag') === 'flag = 7' && val(r.v, 'total') === 'total = 81' && /no such name/.test(r.v.values.nope.error || '') && val(r.loc, 'n') === 'n = 40' && val(r.loc, 'tmp') === 'tmp = 80', { v: r.v, loc: r.loc, e: r.ram.errors });
  const fb = r.fl.board && r.fl.board.boot, sb = r.sd.board && r.sd.board.boot;
  check('assistant, the boot path of a private P2: board { boot: "flash" } - Load flash\'s loader programs the flash, the chip powers on and its ROM boots the program from it (started within 20 ms; flag = 7 says it ran), and bytes given as flash_data are in the flash beside it; board { boot: "sd" } - the ROM boots _BOOT_P2.BIX from the card (started 100 .. 400 ms in)',
    r.fl.compiled && fb && fb.mode === 'flash' && fb.programStartedAt_ms > 1 && fb.programStartedAt_ms < 20 && val(r.flv, 'flag') === 'flag = 7' && r.flr.hex === '48 45 4C 4C 4F' && r.fl0.hex !== 'FF FF FF FF FF FF FF FF'
    && r.sd.compiled && sb && sb.mode === 'sd' && sb.programStartedAt_ms > 100 && sb.programStartedAt_ms < 400 && val(r.sdv, 'flag') === 'flag = 7' && r.sd.board.sd.files[0].path === '_BOOT_P2.BIX', { fb, sb, flv: r.flv, flr: r.flr, fl0: r.fl0, sdv: r.sdv, e: r.fl.error || r.sd.error });
  // the P1: boot from the EEPROM, the EEPROM read back, values by name
  const P1SRC = 'CON _clkmode = xtal1 + pll16x\n    _xinfreq = 5_000_000\nVAR long count\n    byte flag\nPUB go | i\n  flag := 9\n  dira[0]~~\n  repeat\n    !outa[0]\n    count++\n    total := count * 3\n    if count == 25\n      repeat\nDAT\ntotal long 5\n';
  const q = await pg.evaluate(async SRC => {
    const B = PropellerBench, o = {}, T = (n, a) => B.tool(n, a);
    B.open('boot1.spin', SRC);
    o.ram = await T('test_program', { clocks: 4000000 });
    o.v = await T('inspect_run', { what: 'value', names: ['count', 'flag', 'total', 'outa', 'nope'] }); o.ee0 = await T('inspect_run', { what: 'eeprom', addr: 0, len: 8 });
    o.ee = await T('test_program', { clocks: 40000000, boot: 'eeprom' });
    for (let i = 0; i < 6 && !(o.ee.pins || []).some(p => p.pin === 0 && p.edges > 10); i++) o.ee = await T('continue_run', { clocks: 20000000 });
    o.eev = await T('inspect_run', { what: 'value', names: ['count', 'flag'] }); o.ee1 = await T('inspect_run', { what: 'eeprom', addr: 0, len: 8 });
    return o;
  }, P1SRC);
  check('assistant, a private P1: inspect_run "value" reads a VAR long, a VAR byte and a DAT long by name (count = 25, flag = 9, total = 75) and OUTA; "eeprom" reads the board\'s EEPROM (erased in a Load RAM run); boot: "eeprom" writes the program into the EEPROM and powers on - the ROM\'s booter loads and starts it (the same values after it; the EEPROM begins with the image: clkfreq 80,000,000)',
    q.ram.compiled && val(q.v, 'count') === 'count = 25' && val(q.v, 'flag') === 'flag = 9' && val(q.v, 'total') === 'total = 75' && /^outa = /i.test(val(q.v, 'outa') || '') && /^FF FF FF FF/.test(q.ee0.hex || '')
    && /EEPROM/.test(q.ee.boot || '') && val(q.eev, 'count') === 'count = 25' && val(q.eev, 'flag') === 'flag = 9' && /^00 B4 C4 04/.test(q.ee1.hex || ''), { v: q.v, ee0: q.ee0, boot: q.ee.boot, clocks: q.ee.clocks, eev: q.eev, ee1: q.ee1, e: q.ram.errors || q.ee.error });
  // a picture window of the person's run
  const DSRC = 'CON _clkfreq = 20_000_000\nPUB go() | i\n  debug(`plot p size 200 100 backcolor black update)\n  debug(`p clear set 0 0 red box 200 50 update)\n  repeat\n    waitms(100)\n';
  const pic = await pg.evaluate(async SRC => {
    const B = PropellerBench, o = {}, L = (action, a) => B.tool('live_p2', { action, ...(a || {}) });
    o.none = await L('picture', { window: 'nothing-like-this' });
    B.open('pic.spin2', SRC); document.getElementById('bp-debug').checked = true;
    o.start = await L('start');
    for (let i = 0; i < 60; i++) { await new Promise(r => setTimeout(r, 250)); o.p = await L('picture', { window: 'p', cols: 16 }); if (o.p.pictures && o.p.pictures.some(x => x.lit > 0.05)) break; }
    await L('stop'); document.getElementById('bp-debug').checked = false;
    return o;
  }, DSRC);
  const P = pic.p && pic.p.pictures && pic.p.pictures.find(x => x.lit > 0.05), cells = P && Array.isArray(P.grid) ? P.grid.join(' ').split(' ') : [];
  check('assistant, seeing: live_p2 "picture" gives the person\'s DEBUG PLOT window as a grid of colours - 16 columns, red cells where the program drew its red box and black elsewhere - and says so when no such window is open',
    /no open picture window/.test(pic.none.error || '') && P && P.grid.length >= 4 && P.grid[0].split(' ').length === 16 && cells.some(c => /^[c-f][0-3][0-3]$/.test(c)) && cells.some(c => c === '000') && !errs.length, { none: pic.none, p: pic.p, start: pic.start, errs });
  // (v204) a DAC pin floats unless it is driven: with the smart pin off, DIR is the DAC's output enable (Chip, 24 Nov 2026)
  const dac = await pg.evaluate(async () => {
    const B = PropellerBench, o = {}, src = dir => 'CON _clkfreq = 20_000_000\nPUB go()\n  wrpin(4, P_DAC_990R_3V | $80_00)\n' + dir + '  repeat\n';
    for (const [k, d] of [['low', ''], ['high', '  dira.[4] := 1\n'], ['later', '  waitms(1)\n  dira.[4] := 1\n  waitms(1)\n  dira.[4] := 0\n']]) {
      B.open('dac.spin2', src(d), { replace: true }); const t = await B.tool('test_program', { clocks: 1200000 });
      o[k] = { ok: t.compiled, dac: (await B.tool('inspect_run', { what: 'dac', pins: [4] })).levels.P4, pin: (await B.tool('inspect_run', { what: 'pins', pins: [4] })).edges.P4 };
    }
    return o;
  });
  const lv = x => (Array.isArray(x) ? x : (x && (x.samples || x.first)) || []);
  check('a DAC pin floats unless it is driven (v204; "with TT = 0 and DIR = 0, a DAC pin floats"): WRPIN to a DAC mode with DIR low gives no level and an undriven pin; with DIRH the pin takes its level ($80); and a pin driven for a while has its level only for that while',
    dac.low.ok && lv(dac.low.dac).length === 0 && lv(dac.low.pin).every(e => e[1] === 'z') && lv(dac.high.dac).some(e => e[1] === 128) && lv(dac.later.dac).some(e => e[1] === 128) && lv(dac.later.dac).length >= 2 && lv(dac.later.dac)[lv(dac.later.dac).length - 1][1] !== 128, dac);
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext();
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 3500))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
