// v197: the assistant's private P2 has the board it asks for - test_program's board option fits PSRAMs, the boot
// flash and an SD card with files, serial_in types on P63 as the Terminal does - so code for those chips can be
// run and checked, not only compiled. No call to Claude: the tools are called as Claude would call them.
// Called from run.js; also alone: node tests/assistant-board-checks.js
const path = require('path'), fs = require('fs');
module.exports = async function assistantBoardChecks(ctx, DIST, check) {
  const FL = fs.readFileSync(path.join(__dirname, 'flash', 'bitbang.spin2'), 'latin1'), PS = fs.readFileSync(path.join(__dirname, 'psram', 'bitbang.spin2'), 'latin1');
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2 && window.spin2project && window.spin2assistant);
  const tool = (name, a) => pg.evaluate(([n, a]) => spin2assistant._tool(n, a), [name, a || {}]);
  await pg.evaluate(() => spin2project.openFile({ name: 'board.spin2' }, new TextEncoder().encode('PUB go()\n  repeat\n'), { asTop: true }));      // (a P2 program on top, whatever an earlier page of this browser left open)
  const hub = async (addr, len) => (await tool('inspect_run', { what: 'hub', addr, len })).longs || [];
  // the flash: without it the program reads no chip; with it, the JEDEC ID, and what it programmed is in the flash
  const none = await tool('test_program', { source: FL, clocks: 4000000 }), id0 = (await hub(0x7F000, 4))[0];
  let fl = await tool('test_program', { source: FL, clocks: 30000000, board: { flash: true } });
  for (let i = 0; i < 8 && (await hub(0x7F03C, 4))[0] !== '$0000600D'; i++) fl = await tool('continue_run', { clocks: 30000000 });
  const id1 = (await hub(0x7F000, 4))[0], mem = await tool('inspect_run', { what: 'flash', addr: 0x100000, len: 8 }), nofl = await pg.evaluate(async () => { await spin2assistant._tool('test_program', { source: 'PUB go()\n  repeat\n', clocks: 100000 }); return spin2assistant._tool('inspect_run', { what: 'flash', addr: 0 }); });
  check('assistant, the board: test_program with board { flash: true } runs a flash program against the W25Q128JV - the JEDEC ID $EF4018 (without the option the run has no chip: no ID, no board in the summary), the summary names the flash with its pins and its sector holding data, inspect_run "flash" reads the bytes the program wrote at $100000 (A0 A1 A2 ...); a run without the flash says so',
    none.compiled && none.board === undefined && id0 !== '$00EF4018' && fl.compiled && id1 === '$00EF4018' && fl.board && fl.board.flash && /P61/.test(fl.board.flash.pins) && fl.board.flash.sectorsWithData >= 1 && fl.board.flash.firstSectors.includes('$100000')
    && /^A0 A1 A2 A3 A4 A5 A6 A7$/.test(mem.hex) && /no flash fitted/.test(nofl.error || ''), { id0, id1, board: fl.board, mem, nofl, err: fl.error });
  // the SD card with files; PSRAM
  const sd = await tool('test_program', { source: 'CON _clkfreq = 200_000_000\nPUB go()\n  repeat\n', clocks: 200000, board: { sd: true, files: [{ path: 'HELLO.TXT', text: 'hi there' }, { path: 'DATA/B.BIN', hex: '00 01 02 ff' }] } });
  const f1 = await tool('inspect_run', { what: 'sd_file', path: 'HELLO.TXT' }), f2 = await tool('inspect_run', { what: 'sd_file', path: '/data/b.bin' }), f3 = await tool('inspect_run', { what: 'sd_file', path: 'NOPE.TXT' });
  const ps = await tool('test_program', { source: PS, clocks: 40000000, board: { psram: 4, timing: 'ideal' } }), pm = await tool('inspect_run', { what: 'psram', chip: 0, addr: 0, len: 4 });
  check('assistant, the board: board { sd, files } gives the run an SD card holding those files as FAT32 - the summary lists them with their sizes, inspect_run "sd_file" reads one as text and one as hex, a missing one names what is there; board { psram: 4 } fits four PSRAMs and "psram" reads a chip\'s bytes',
    sd.compiled && sd.board && Array.isArray(sd.board.sd.files) && sd.board.sd.files.some(f => /HELLO\.TXT$/i.test(f.path) && f.size === 8) && sd.board.sd.files.some(f => /B\.BIN$/i.test(f.path) && f.size === 4)
    && f1.text === 'hi there' && f2.hex === '00 01 02 FF' && /no such file/.test(f3.error || '') && ps.compiled && ps.board && ps.board.psram && ps.board.psram.chips === 4 && typeof pm.hex === 'string' && pm.hex.split(' ').length === 4, { sd: sd.board, f1, f2, f3, ps: ps.board, pm, e: sd.error || ps.error });
  // the terminal's line on P63
  const RX = 'CON _clkfreq = 200_000_000\nPUB go() | i\n  pinstart(63, P_ASYNC_RX, ((clkfreq / 115_200) << 16) | 7, 0)\n  repeat i from 0 to 2\n    repeat until pinread(63)\n    long[$7F000 + i * 4] := rdpin(63) >> 24\n  long[$7F00C] := $600D\n  repeat\n';
  const rx = await tool('test_program', { source: RX, clocks: 12000000, serial_in: 'Hi' }), h1 = await hub(0x7F000, 16);
  const rx2 = await tool('continue_run', { clocks: 4000000, serial_in: '!' }), h2 = await hub(0x7F000, 16);
  check('assistant, the board: serial_in types text on P63 as the Terminal does (a real 8N1 waveform at 115200, 5,000,000 clocks into the run) - a program with an async receiver there gets "H" and "i"; continue_run\'s serial_in types "!" and the program finishes',
    rx.compiled && h1[0] === '$00000048' && h1[1] === '$00000069' && h1[3] !== '$0000600D' && rx2.clocks > rx.clocks && h2[2] === '$00000021' && h2[3] === '$0000600D' && !errs.length, { h1, h2, e: rx.error, errs });
  // the context line and the guide
  const c = await pg.evaluate(async () => ({ ctx: spin2assistant._context(), sys: await spin2assistant._system() }));
  check('assistant, the board: each message\'s context says what the person\'s own board has fitted (Chips...), and the P2 guide in the prompt says the test runs take a board (psram, flash, sd with files) and serial_in, the boot path (v203), and what they still lack',
    /Their Virtual P2 board \(Chips\.\.\.\): /.test(c.ctx) && /THE BOARD YOU ASK FOR with test_program's board option/.test(c.sys) && /THE BOOT PATH \(v203\): board \{ boot: 'flash' \}/.test(c.sys) && /NOT in your private runs: the DEBUG windows/.test(c.sys) && !/IT HAS NO PSRAM, FLASH OR SD CARD FITTED/.test(c.sys), { ctx: c.ctx.slice(0, 260) });
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1500, height: 950 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2500))); };
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } catch (e) { console.log(e); bad++; } finally { await b.close(); }
  console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
