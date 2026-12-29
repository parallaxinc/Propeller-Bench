// The HyperRAM / HyperFlash board on a pin group (v258-pre5; RossH: "a Board entry which allows you to select the pins
// that it is installed on"). src/p2sim.js setHyper / hy... / hf...: an ISSI IS66WVH16M8BLL (16 MB HyperRAM, two stacked
// dies) and an IS26KL256S (32 MB HyperFlash) on one HyperBus, RESET# held low by the board.
//  1. tests/hyper/host.spin2: a host of our own, bit-banged in Spin2, that COUNTS EVERY CLOCK EDGE - the registers, the
//     latency (RWDS rises with the first data byte and nowhere before), the write mask, the bursts, the flash's
//     commands and its busy times, RESET#.
//  2. tests/hyper/drv.spin2 with rogloh's driver (tests/hyper/rogloh: hyperdrv / hypermemory, MIT, as it is): its
//     reads and writes of both chips at several P2 clocks with its own delay table - that table, measured on the real
//     board, is what the chips' typical output delays here are set by.
//  3. (v258-pre6) one or two chips of either kind on pins of the person's choice: two RAMs / two flashes on one shared
//     bus (tests/hyper/two.spin2), the demo on two separate buses with no RESET#, what cannot be wired so.
//  4. the demo (demos/hyper/HyperRAM_Demo.spin2), an AI's tools, the page.
// Called from run.js; also alone: node tests/hyper-checks.js
const path = require('path'), fs = require('fs');
module.exports = async function hyperChecks(ctx, DIST, check) {
  const { compile, compileFiles, P2Sim } = require('./simrun.js');
  const R = 0x7F000, D = path.join(__dirname, 'hyper'), hx = v => '$' + (v >>> 0).toString(16).toUpperCase();
  const hostSrc = fs.readFileSync(path.join(D, 'host.spin2'), 'latin1'), hostBin = (await compile(hostSrc)).binary;
  const runTo = (p, ms = 60000) => { const t0 = Date.now(); while (p.rdL(R) !== 0x600D && Date.now() - t0 < ms) p.run(p.now + 2e5); return p; };
  const by = (p, a, n) => Array.from({ length: n }, (_, i) => p.rdB(R + a + i)), hex = a => a.map(x => x.toString(16).padStart(2, '0')).join(' ');
  const host = (base, timing) => {
    const p = new P2Sim(); p.load(hostBin); p.setHyper(base, timing);
    if (p.hr) { for (let i = 0; i < 256; i++) p.hr.mem.set(0x3000 + i, i); for (let i = 0; i < 8; i++) { p.hr.mem.set(0x7FFFF8 + i, 0x70 + i); p.hr.mem.set(i, 0xE0 + i); p.hr.mem.set(0xFFFFF8 + i, 0xD0 + i); } }
    const pw = p.hr ? [2, 5].map(i => p.hr.mem.get(0x2000 + i)) : [];
    runTo(p); return { p, pw, v: i => p.rdL(R + 4 * i) >>> 0, view: p.hr ? p.hyView('flash', 0x200, 32) : null };
  };
  const demo = fs.readFileSync(path.join(__dirname, '..', 'demos', 'hyper', 'HyperRAM_Demo.spin2'), 'latin1'), demoBin = (await compile(demo)).binary;
  const custom = demo.replace(/^    RAM_DQ = BASE .*$/m, '    RAM_DQ = 0').replace(/^    RAM_CK = .*$/m, '    RAM_CK = 8').replace(/^    RAM_RWDS = .*$/m, '    RAM_RWDS = 9').replace(/^    RAM_CS = .*$/m, '    RAM_CS = 10').replace(/^    RAM_RST = .*$/m, '    RAM_RST = -1')
    .replace(/^    FLASH_DQ = .*$/m, '    FLASH_DQ = 32').replace(/^    FLASH_CK = .*$/m, '    FLASH_CK = 40').replace(/^    FLASH_RWDS = .*$/m, '    FLASH_RWDS = 41').replace(/^    FLASH_CS = .*$/m, '    FLASH_CS = 42').replace(/^    FLASH_RST = .*$/m, '    FLASH_RST = -1');
  const CUSTOM = { chips: [{ kind: 'ram', dq: 0, ck: 8, rwds: 9, cs: 10, rst: -1 }, { kind: 'flash', dq: 32, ck: 40, rwds: 41, cs: 42, rst: -1 }] };
  const simPart = async () => {
  for (const timing of ['real', 'ideal']) {
    const { p, pw, v, view } = host(16, timing), T = timing === 'real' ? '' : ' (ideal timing)', wc = view.wcount, said = (k, re) => view.warns.some(w => w.kind === k && re.test(w.text));
    check('hyper' + T + ': with RESET# still low (the board holds it) a read gets nothing and is noted; driven high, the RAM answers - RWDS high through Command-Address (twice the latency: this stacked part always), ID0 $0D83 for die 0 and $4D83 for die 1, ID1 0, CR0 $8F1F',
      v(1) === 0 && wc['c1:reset'] === 1 && v(2) === 0x10D83 && v(4) === 0x14D83 && v(5) === 0x10000 && v(6) === 0x18F1F, [1, 2, 4, 5, 6].map(i => hx(v(i))).concat([JSON.stringify(wc)]));
    check('hyper' + T + ': the latency is counted from the third clock - with CR0\'s 6 clocks (12 here) RWDS is low after every edge from the 7th and first high after the 29th, the first data byte\'s; with latency code 15 written to die 0\'s CR0 (4 clocks: 8 here) it is the 21st; die 1\'s CR0 is its own and still $8F1F',
      v(3) === (1 << 22) >>> 0 && v(7) === 0x18FFF && v(8) === 1 << 14 && v(9) === 0x18F1F, [3, 7, 8, 9].map(i => hx(v(i))));
    check('hyper' + T + ': a RAM write of eight bytes with RWDS high on the third and the sixth leaves those two as they were (the power-on noise) and writes the rest; read back the same',
      hex(by(p, 0x100, 8)) === ['a0', 'a1', pw[0].toString(16).padStart(2, '0'), 'a3', 'a4', pw[1].toString(16).padStart(2, '0'), 'a6', 'a7'].join(' ') && pw[0] !== 0xA2 && p.hr.mem.get(0x2001) === 0xA1 && p.hr.mem.get(0x2002) === pw[0], [hex(by(p, 0x100, 8)), pw]);
    check('hyper' + T + ': bursts - wrapped in 16 bytes from byte $300C it goes 0C..0F then 00..03; hybrid (CR0 bit 2 = 0) it wraps once and goes on at $3010; linear off the end of die 0 does not go into die 1 (it wraps in its die, and is noted); die 1\'s last bytes are its own; a read given die 0\'s 8 clocks on die 1 ends before its data and is noted; a register that is not there is noted',
      hex(by(p, 0x110, 8)) === '0c 0d 0e 0f 00 01 02 03' && hex(by(p, 0x120, 20)) === '0c 0d 0e 0f 00 01 02 03 04 05 06 07 08 09 0a 0b 10 11 12 13' && hex(by(p, 0x140, 8)) === '74 75 76 77 e0 e1 e2 e3' && hex(by(p, 0x148, 4)) === 'd4 d5 d6 d7' &&
      wc['c1:die'] === 1 && wc['c1:short'] === 1 && wc['c1:reg'] === 1 && said('short', /12 latency clocks/), [hex(by(p, 0x110, 8)), hex(by(p, 0x120, 20)), hex(by(p, 0x140, 8)), hex(by(p, 0x148, 4)), JSON.stringify(wc)]);
    check('hyper' + T + ': the flash - RWDS low through Command-Address, 16 clocks of latency at power-up (the first byte with the 37th edge), erased = $FFFF; after 98 at 555 the CFI words say "QRY", device ID $007E and $0071 (256 Mbit, 3 V); F0 goes back to the array; the VCR loaded with latency code 0 gives 5 clocks (the 15th edge) and reads back $8E0B',
      v(10) === 0xFFFF && v(11) === (1 << 30) >>> 0 && v(12) === 0x51 && hex(by(p, 0x150, 6)) === '00 51 00 52 00 59' && v(13) === 0x7E && v(14) === 0x71 && v(15) === 0xFFFF && v(16) === 1 << 8 && v(17) === 0x8E0B, [10, 11, 12, 13, 14, 15, 16, 17].map(i => hx(v(i))));
    check('hyper' + T + ': the flash programs - unlock, A0, the word: busy at once (status bit 7 = 0' + (timing === 'real' ? ', 500 us' : '') + '), then ready and read back $1234; 1s programmed over 0s stay 0 ($1230) and are noted; write to buffer (25, the count, three words, 29) programs all three; a blank check of the sector sets status bit 5 (not blank), 71 clears it',
      (timing === 'real' ? v(18) === 0 : true) && v(19) === 0x80 && v(20) === 0x1234 && v(21) === 0x1230 && wc['c2:pgm0'] === 1 && hex(by(p, 0x160, 6)) === '11 11 22 22 33 33' && v(22) === 0xA0 && v(23) === 0x80, [18, 19, 20, 21, 22, 23].map(i => hx(v(i))).concat([hex(by(p, 0x160, 6))]));
    check('hyper' + T + ': the flash erases a sector (80, unlock again, 30 at the sector)' + (timing === 'real' ? ': busy for 930 ms - a read meanwhile gives no data and is noted' : '') + '; ready after, the sector reads $FF and a blank check finds it blank; a broken unlock sequence is noted and dropped',
      (timing === 'real' ? v(24) === 0 && wc['c2:busyrd'] === 1 && p.now / p.freq > 0.93 : true) && v(26) === 0x80 && v(27) === 0xFFFF && v(28) === 0x80 && wc['c2:seq'] === 1 && view.flash.pages === 0, [24, 25, 26, 27, 28].map(i => hx(v(i))).concat([(p.now / p.freq).toFixed(3), JSON.stringify(wc)]));
    check('hyper' + T + ': RESET# pulsed low puts the registers back - the flash reads with 16 clocks again, the RAM\'s CR0 is $8F1F; the window\'s view has both chips\' state, the transfers and the notes; a host this slow holds CS# low far beyond the RAM\'s 4 us, which is noted' + (timing === 'real' ? '' : ' with real timing only'),
      v(29) === 0xFFFF && v(30) === (1 << 30) >>> 0 && v(31) === 0x18F1F && p.rdL(R) === 0x600D && view.reset === 1 && view.resets === 1 && view.ram.cr0[0] === 0x8F1F && view.flash.vcr === 0x8EBB && view.flash.latency === 16 &&
      view.log.some(e => e.chip === 'flash' && /SECTOR ERASE 0/.test(e.name)) && view.log.some(e => e.chip === 'ram' && e.name === 'READ CR0 (die 0)') && (timing === 'real' ? wc['c1:tcsm'] > 10 : !wc['c1:tcsm']), [hx(v(29)), hx(v(30)), hx(v(31)), JSON.stringify(wc)]);
  }
  {
    const a = host(null), b = host(32), c = host(48);
    check('hyper: with no board, or the board on other pins (P32, P48), a host on P16..P31 gets nothing; anything but 0, 16, 32 or 48 fits no board',
      a.v(2) === 0 && !a.p.hr && b.v(2) === 0 && b.p.hr.bursts === 0 && c.v(2) === 0 && (() => { const p = new P2Sim(); p.setHyper(8); return !p.hr && !p.hf; })(), [a.v(2), b.v(2), c.v(2)]);
    const src0 = hostSrc.replace('  B   = 16', '  B   = 0'), src48 = hostSrc.replace('  B   = 16', '  B   = 48');
    const r0 = new P2Sim(); r0.load((await compile(src0)).binary); r0.setHyper(0, 'real'); runTo(r0);
    const r48 = new P2Sim(); r48.load((await compile(src48)).binary); r48.setHyper(48, 'real'); runTo(r48);
    check('hyper: the same host with the board on P0..P15 and on P48..P63 (the upper port) reads the same registers and flash words',
      r0.rdL(R + 8) === 0x10D83 && r0.rdL(R + 80) === 0x1234 && r48.rdL(R + 8) === 0x10D83 && r48.rdL(R + 80) === 0x1234 && r48.rdL(R + 124) === 0x18F1F, [hx(r0.rdL(R + 8)), hx(r0.rdL(R + 80)), hx(r48.rdL(R + 8)), hx(r48.rdL(R + 80))]);
  }
  // ── rogloh's driver ──
  const drvSrc = fs.readFileSync(path.join(D, 'drv.spin2'), 'latin1'), lib = { 'hypermemory.spin2': fs.readFileSync(path.join(D, 'rogloh', 'hypermemory.spin2'), 'latin1'), 'hyperdrv.spin2': fs.readFileSync(path.join(D, 'rogloh', 'hyperdrv.spin2'), 'latin1') };
  const drv = async (mhz, flags, erase) => {
    const top = drvSrc.replace(/^CON _clkfreq = .*$/m, 'CON _clkfreq = ' + mhz + '_000_000').replace(/^  FLAGS = .*$/m, '  FLAGS = ' + flags).replace(/^  ERASE = .*$/m, '  ERASE = ' + (erase ? 1 : 0));
    const p = new P2Sim(); p.load((await compileFiles({ 'top.spin2': top, ...lib }, 'top.spin2')).binary); p.setHyper(16, 'real'); for (let i = 0; i < 64; i++) p.hf.mem.set(0x40000 + i, (i * 5 + 9) & 255);
    runTo(p, 90000); const L = o => p.rdL(R + o) >>> 0, view = p.hyView('ram', 0x100, 16);
    const ramOk = L(24) === 0x12345678 && L(28) === 0xAB00 && L(32) === 0 && by(p, 0x100, 80).every((x, i) => x === (i < 73 ? (i * 7 + 3) & 255 : 0));
    const flashOk = L(16) === 0x0071007E && L(20) === 0x8EBB && by(p, 0x200, 40).every((x, i) => x === (i < 37 ? ((i + 1) * 5 + 9) & 255 : 0)) && L(36) === 0x80 && L(40) === 0 && L(44) === 0xCAFEF00D && L(48) === 0 && by(p, 0x300, 80).every((x, i) => x === (i < 73 ? 200 - i : 0));
    return { p, L, view, ramOk, flashOk, done: p.rdL(R) === 0x600D };
  };
  {
    const r = await drv(200, 0, true), wc = r.view.wcount, others = Object.keys(wc).filter(k => !/marginal/.test(k));
    check('hyper, rogloh\'s driver at 200 MHz as it is: it starts (its reset pulse and waits are enough), reads ID0 of both dies, CR0, ID1 (a version 1 HyperRAM), the flash\'s CFI words and VCR; a long, one byte (its neighbour masked by RWDS) and 73 bytes at an odd address in die 1 are written and read back',
      r.done && r.L(4) < 16 && r.L(8) === 0x4D830D83 && r.L(12) === 0x8F1F && r.ramOk, [r.done, hx(r.L(4)), hx(r.L(8)), hx(r.L(12)), hx(r.L(24)), hx(r.L(28)), r.L(32)]);
    check('hyper, rogloh\'s driver at 200 MHz: the flash - what was in it is read at an odd address; programFlashLong and programFlash (73 bytes: a run of words after A0, status polled) program and read back; eraseFlash of the sector (its time-out from the CFI words $21 / $25) blank-checks, erases for 0.93 s and leaves $FF there and the other sector alone; no note but, at most, marginal reads',
      r.flashOk && r.L(52) === 0 && r.L(56) === 0xFFFFFFFE && r.L(60) === ((9) | (14 << 8) | (19 << 16) | (24 << 24)) >>> 0 && r.p.now / r.p.freq > 0.93 && !others.length,
      [r.flashOk, hx(r.L(16)), hx(r.L(20)), hx(r.L(36)), r.L(40), hx(r.L(44)), r.L(48), r.L(52) | 0, hx(r.L(56)), hx(r.L(60)), (r.p.now / r.p.freq).toFixed(3), JSON.stringify(wc)]);
  }
  {
    // the driver chooses its read delay from its own table by the P2's clock: both chips must read right at each
    const got = []; for (const mhz of [80, 120, 160, 180, 220, 250, 290]) { const r = await drv(mhz, 0, false); got.push(mhz + (r.done && r.ramOk ? ' RAM ok' : ' RAM WRONG') + (r.done && r.flashOk ? ' flash ok' : ' flash WRONG')); }
    check('hyper, rogloh\'s driver from 80 to 290 MHz (sysclk / 2 transfers, its delay table as it is): both chips read and write right at every clock tried - the chips\' output delays (RAM 4 ns, flash 3 ns) are set so', got.every(s => !/WRONG/.test(s)), got);
    const fast = []; for (const mhz of [120, 200, 230]) { const r = await drv(mhz, 'mem.F_FASTREAD', false); fast.push(mhz + (r.done && r.ramOk ? ' RAM ok' : ' RAM WRONG') + (r.done && r.flashOk ? ' flash ok' : ' flash WRONG')); }
    check('hyper, rogloh\'s driver with fast reads (sysclk / 1: CK at half the P2\'s clock) at 120, 200 and 230 MHz: both chips right', fast.every(s => !/WRONG/.test(s)), fast);
  }
  // ── the demo (in the release zip): a second run finds the first one's mark in the flash ──
  {
    const one = mem => { const p = new P2Sim(); p.load(demoBin); p.setHyper(16, 'real', mem); let out = ''; p.onSerial = (pin, b) => { if (pin === 62) out += String.fromCharCode(b); }; const t0 = Date.now(); while (!/keeps the count\./.test(out) && Date.now() - t0 < 40000) p.run(p.now + 2e5); return { p, out }; };
    const a = one(null), b = one(a.p.hf.mem), va = a.p.hyView('ram', 0x100, 16);
    check('hyper, the demo: it names the chips\' pins, reads the RAM\'s ID0 of both dies and CR0, writes a text into each die and reads it back, reads the flash\'s device ID, and counts its runs in the flash - 1, and with the flash\'s memory handed to the next run, 2; no transfer of its own is noted (CS# low under 4 us)',
      /HyperRAM: DQ P16\.\.P23, CS# P28; HyperFlash: DQ P16\.\.P23, CS# P29/.test(a.out) && /ID0 \$0D83 \(die 0\), \$4D83 \(die 1\); CR0 \$8F1F/.test(a.out) && /die 0 at \$000100: Hello, HyperRAM!\r\n/.test(a.out) && /die 1 at \$800000: ABCDEFGHIJKLMNOP\r\n/.test(a.out) && /device ID \$007E, \$0071/.test(a.out) &&
      /run number 1 since/.test(a.out) && /run number 2 since .*: 0000 0001 FFFF/.test(b.out) && !Object.keys(va.wcount).length && String.fromCharCode(...va.rows[0].b) === 'Hello, HyperRAM!', [a.out, b.out, JSON.stringify(va.wcount)]);
    const noBoard = (() => { const p = new P2Sim(); p.load(demoBin); let out = ''; p.onSerial = (pin, b) => { if (pin === 62) out += String.fromCharCode(b); }; const t0 = Date.now(); while (!/No answer/.test(out) && Date.now() - t0 < 15000) p.run(p.now + 2e5); p.run(p.now + 4e6); return out; })();
    check('hyper, the demo with no board fitted says so', /No answer from the HyperRAM\. Are the chips fitted on these pins\?/.test(noBoard), noBoard);
  }
  // ── (v258-pre6) chips on pins of the person's choice ──
  {
    const p = new P2Sim(); p.load((await compile(custom)).binary); const err = p.setHyper(CUSTOM, 'real'); let out = ''; p.onSerial = (pin, b) => { if (pin === 62) out += String.fromCharCode(b); };
    const t0 = Date.now(); while (!/keeps the count\./.test(out) && Date.now() - t0 < 40000) p.run(p.now + 2e5); const v = p.hyView(1, 0x40000, 16);
    check('hyper, chips on pins of their own: the demo with the RAM on P0..P7 (CK P8, RWDS P9, CS# P10) and the flash on a bus of its own, P32..P39 (CK P40, RWDS P41, CS# P42), neither with a RESET# - both answer from power-up; the window\'s view has the two chips, no board and no note',
      !err && /HyperRAM: DQ P0\.\.P7, CS# P10; HyperFlash: DQ P32\.\.P39, CS# P42/.test(out) && /Hello, HyperRAM!/.test(out) && /ABCDEFGHIJKLMNOP/.test(out) && /device ID \$007E, \$0071/.test(out) && /run number 1 since/.test(out) &&
      v.board === null && v.chips[0].kind === 'ram' && v.chips[1].kind === 'flash' && v.chips[0].pins.dq === 0 && v.chips[1].pins.dq === 32 && v.chips.every(c => c.reset === 1) && v.chip === 1 && v.rows[0].b[0] === 0 && !Object.keys(v.wcount).length, [err, out, v && v.wcount]);
    // the same program with the board on P16: its pins are not those, so nothing answers (the chips go where they are put)
    const q = new P2Sim(); q.load((await compile(custom)).binary); q.setHyper(16, 'real'); let o2 = ''; q.onSerial = (pin, b) => { if (pin === 62) o2 += String.fromCharCode(b); };
    const t1 = Date.now(); while (!/No answer/.test(o2) && Date.now() - t1 < 15000) q.run(q.now + 2e5); q.run(q.now + 4e6);
    check('hyper, chips on pins of their own: the same program with the board on P16..P31 instead gets no answer', /No answer from the HyperRAM\. Are the chips fitted/.test(o2), o2);
  }
  {
    const two = fs.readFileSync(path.join(D, 'two.spin2'), 'latin1') + '\n' + demo.slice(demo.indexOf("' One HyperBus transfer."), demo.indexOf('PRI out(c)'));
    const run = async kind => { const p = new P2Sim(); p.load((await compile(two.replace('KIND = 0 ', 'KIND = ' + kind + ' '))).binary); const k = kind ? 'flash' : 'ram';
      const err = p.setHyper({ chips: [{ kind: k, dq: 16, ck: 24, rwds: 26, cs: 28, rst: 31 }, { kind: k, dq: 16, ck: 24, rwds: 26, cs: 30, rst: 31 }] }, 'real'); runTo(p, 20000);
      return { p, err, s: a => String.fromCharCode(...by(p, a, 16)), v: p.hyView(1, 0x100, 16) }; };
    const a = await run(0), b = await run(1);
    check('hyper, two HyperRAMs on one shared bus (DQ P16..P23, CK P24 and RWDS P26 shared, CS# P28 / P30): each answers only its own CS# - both read ID0 $0D83, each keeps its own text at $100 ("chip one, RAM 1!", "chip TWO, RAM 2!"); no contention or other note',
      !a.err && a.p.rdL(R) === 0x600D && hex(by(a.p, 4, 2)) === '0d 83' && hex(by(a.p, 8, 2)) === '0d 83' && a.s(0x100) === 'chip one, RAM 1!' && a.s(0x140) === 'chip TWO, RAM 2!' && String.fromCharCode(...a.v.rows[0].b) === 'chip TWO, RAM 2!' && !Object.keys(a.v.wcount).length && a.v.log.filter(e => e.slot === 0).length === 3 && a.v.log.filter(e => e.slot === 1).length === 3,
      [a.err, hex(by(a.p, 4, 2)), hex(by(a.p, 8, 2)), a.s(0x100), a.s(0x140), a.v.wcount]);
    check('hyper, two HyperFlashes on one shared bus: each takes its own CFI command and gives its device ID word ($007E)', !b.err && b.p.rdL(R) === 0x600D && hex(by(b.p, 4, 2)) === '00 7e' && hex(by(b.p, 8, 2)) === '00 7e' && b.v.chips.every(c => c.kind === 'flash' && c.mode === 'ID / CFI') && !Object.keys(b.v.wcount).length, [b.err, hex(by(b.p, 4, 2)), hex(by(b.p, 8, 2)), b.v.wcount]);
    const bad = cfg => { const p = new P2Sim(); const e = p.setHyper(cfg, 'real'); return [e || '', !p.hy.some(Boolean)]; };
    const sameCs = bad({ chips: [{ kind: 'ram', dq: 0, ck: 8, rwds: 9, cs: 10 }, { kind: 'flash', dq: 0, ck: 11, rwds: 12, cs: 10 }] }),
      overlap = bad({ chips: [{ kind: 'ram', dq: 0, ck: 20, rwds: 21, cs: 22 }, { kind: 'ram', dq: 4, ck: 20, rwds: 21, cs: 23 }] }),
      inDq = bad({ chips: [{ kind: 'ram', dq: 16, ck: 18, rwds: 26, cs: 28 }] }), oneOk = bad({ chips: [null, { kind: 'flash', dq: 56, ck: 50, rwds: 51, cs: 52, rst: -1 }] });
    check('hyper, what cannot be wired so is refused and nothing is fitted: two chips on one CS#, two buses that overlap, a CK among the chip\'s own DQ pins; one flash alone on P56..P63 is fine',
      /a CS# each/.test(sameCs[0]) && sameCs[1] && /overlap/.test(overlap[0]) && overlap[1] && /CK is one of its DQ pins/.test(inDq[0]) && inDq[1] && oneOk[0] === '' && !oneOk[1], [sameCs, overlap, inDq, oneOk]);
  }
  // ── an AI's own run ──
  {
    const os = require('os'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-hy-')), bench = require(path.join(__dirname, '..', 'tools', 'bench-headless.js')).create({ dir });
    const r = await bench.tool('test_program', { chip: 'p2', source: demo, clocks: 60e6, board: { hyper: 16 } }), h = r && r.board && r.board.hyper;
    const ram = await bench.tool('inspect_run', { what: 'hyper', chip: 0, addr: 0x100, len: 16 }), fl = await bench.tool('inspect_run', { what: 'hyper', chip: 1, addr: 0x40000, len: 4 });
    const rc = await bench.tool('test_program', { chip: 'p2', source: custom, clocks: 60e6, board: { hyper: CUSTOM } }), hc = rc && rc.board && rc.board.hyper, flc = await bench.tool('inspect_run', { what: 'hyper', chip: 1, addr: 0x40000, len: 2 });
    const rb = await bench.tool('test_program', { chip: 'p2', source: custom, clocks: 2e6, board: { hyper: { chips: [{ kind: 'ram', dq: 0, ck: 8, rwds: 9, cs: 10 }, { kind: 'ram', dq: 0, ck: 8, rwds: 9, cs: 10 }] } } });
    await bench.tool('test_program', { chip: 'p2', source: demo, clocks: 2e6 }); const none = await bench.tool('inspect_run', { what: 'hyper' });
    check('hyper, an AI\'s tools: test_program board { hyper: 16 } fits the board for its private run (the demo\'s output comes back; the summary\'s board.hyper names the board, each chip\'s pins and state, the last transfers); inspect_run hyper reads chip 0\'s bytes (the RAM) and chip 1\'s (the flash); with no chip it says how to fit one',
      r && /Hello, HyperRAM!/.test(r.debugOutput || '') && /run number 1/.test(r.debugOutput || '') && h && /board on P16\.\.P31/.test(h.board) && /RESET# P31/.test(h.chips[0].pins) && h.chips[0].cr0[0] === '$8F1F' && h.chips[1].latencyClocks === 16 && h.last.some(s => /chip 1 \(flash\) WORD PROGRAM/.test(s)) &&
      ram.hex === '48 65 6C 6C 6F 2C 20 48 79 70 65 72 52 41 4D 21' && ram.chip === 0 && ram.kind === 'ram' && fl.hex === '00 00 FF FF' && fl.kind === 'flash' && none.error && /board \{ hyper: 16 \}/.test(none.error), [r && (r.debugOutput || r.error), h, ram, fl, none]);
    check('hyper, an AI\'s tools: test_program board { hyper: { chips: [...] } } fits two chips on pins of their own (the demo on two buses, no RESET#); the summary says two buses and gives each chip\'s pins; two chips on one CS# are refused, with the reason in the summary',
      rc && /run number 1/.test(rc.debugOutput || '') && hc && hc.buses === 'two buses' && /DQ0\.\.7 P32\.\.P39, CK P40, RWDS P41, CS# P42, RESET# none/.test(hc.chips[1].pins) && flc.hex === '00 00' && rb && rb.board && rb.board.hyper && /a CS# each/.test(rb.board.hyper.error || ''), [rc && (rc.debugOutput || rc.error), hc, flc, rb && rb.board]);
  }
  };
  if (!process.env.HYPER_PAGE_ONLY) await simPart();      // (HYPER_PAGE_ONLY=1: the page's checks alone, while working on them)
  if (!ctx) return;
  // ── the page: Chips…'s HyperRAM line, the run, the window, the flash kept over a restart ──
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.addInitScript(() => { try { if (!sessionStorage.getItem('hy-kept')) { localStorage.removeItem('spin2.tabs'); localStorage.removeItem('spin2.hyper'); localStorage.removeItem('spin2.hyTiming'); localStorage.removeItem('spin2.syswin'); sessionStorage.setItem('hy-kept', '1'); } } catch {} });
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2);
  const e = (fn, arg) => pg.evaluate(fn, arg), view = () => e(() => spin2sys.view('hyper')), term = () => e(() => (spin2vp2.serialText || '').replace(/[\x00-\x08\x0b-\x1f]/g, ''));
  const until = async (fn, ms = 30000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t0 > ms) return v; await pg.waitForTimeout(150); } };
  await e(() => window.spin2hyper.erase()); await pg.waitForTimeout(300);
  await e(x => { editor.setText(x); const d = document.getElementById('bp-debug'); if (d && d.checked) d.click(); }, demo);
  await e(() => document.getElementById('vp2-hyper').click()); await pg.waitForTimeout(400);
  const w0 = await e(() => document.querySelector('.sy-hyper').innerText);
  await e(() => document.querySelector('[data-cmd="simToggle"]').click());
  await until(async () => /No answer from the HyperRAM\. Are the chips fitted/.test(await term()), 30000);
  const t0 = await term();
  const w0b = await e(() => document.querySelector('.sy-hyper').innerText);
  await e(() => { const s = document.getElementById('vp2-hyn'); s.value = '16'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  const lbl = await e(() => document.getElementById('vp2-chips').textContent);
  await e(() => document.getElementById('vp2-restart').click());
  await until(async () => /keeps the count/.test(await term()));
  const t1 = await term(), v1 = await until(async () => { const v = await view(); return v && !v.none && v.flash && v.flash.bursts > 5 ? v : null; });
  const w1 = await until(async () => { const t = await e(() => document.querySelector('.sy-hyper').innerText); return /WORD PROGRAM/.test(t) && /READ ID0 \(die 1\)/.test(t) ? t : null; }, 8000) || await e(() => document.querySelector('.sy-hyper').innerText);      // (the window is drawn a moment after its view comes)
  check('hyper, the page: the HyperRAM window with no board says to choose one in Chips…, and the demo says no answer; Chips… > HyperRAM "board on P16..P31" (the grid filled with its pins) names it on the Chips button and, from the next run, the demo runs - the Terminal shows both dies\' texts and run number 1; the window shows RESET# high, CR0 $8F1F, 12 clocks, the flash ready with 16, the transfers and no note',
    /No HyperRAM or HyperFlash/.test(w0b) && /No answer from the HyperRAM/.test(t0) && /HyperRAM P16/.test(lbl) && /Hello, HyperRAM!/.test(t1) && /ABCDEFGHIJKLMNOP/.test(t1) && /run number 1 since/.test(t1) && v1 && v1.reset === 1 && v1.ram.cr0[0] === 0x8F1F && v1.ram.latency[0] === 12 && v1.flash.latency === 16 && !v1.flash.busy &&
    /P16\.\.P31/.test(w1) && /RESET# P31 high/.test(w1) && /WORD PROGRAM/.test(w1) && /READ ID0 \(die 1\)/.test(w1) && /None so far/.test(w1) && !errs.length, [[/No HyperRAM or HyperFlash/.test(w0b), /No answer from the HyperRAM/.test(t0), /HyperRAM P16/.test(lbl), /run number 1 since/.test(t1), !!v1, v1 && v1.ram.latency, /WORD PROGRAM/.test(w1), /READ ID0 \(die 1\)/.test(w1), /None so far/.test(w1)], w0.slice(0, 80), w0b.slice(0, 80), t0.slice(-80), lbl, t1.slice(-200), v1 && v1.wcount, w1.slice(0, 300), errs]);
  // the memory: RAM at $100, then the flash at $40000 (the chip chosen in the window's title bar)
  await e(() => spin2sys.open('hyper', undefined, { space: 'ram', addr: 0x100 })); const mr = await until(async () => { const v = await view(); return v && v.chip === 0 && v.addr === 0x100 ? v : null; });
  await e(() => { const s = document.querySelector('.sy-hyper .sy-mspace'); s.value = '1'; s.dispatchEvent(new Event('change', { bubbles: true })); const a = document.querySelector('.sy-hyper .sy-maddr'); a.value = '$40000'; a.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
  const mf = await until(async () => { const v = await view(); return v && v.chip === 1 && v.addr === 0x40000 ? v : null; });
  const w2 = await e(() => document.querySelector('.sy-hyper').innerText);
  check('hyper, the window\'s memory: the RAM from $100 holds the demo\'s text; with "chip 2" chosen and $40000 typed it shows the flash\'s mark (00 00, the rest $FF), how many pages hold data, and Erase chip / Load image… / Save image…',
    mr && String.fromCharCode(...mr.rows[0].b) === 'Hello, HyperRAM!' && mf && mf.rows[0].b[0] === 0 && mf.rows[0].b[1] === 0 && mf.rows[0].b[2] === 0xFF && mf.flash.pages === 1 && /chip 2's memory \(HyperFlash\) from \$0040000/.test(w2) && /1 of 8192/.test(w2) && /Erase chip/.test(w2) && /Save image/.test(w2), [mr && mr.rows[0].b, mf && mf.rows[0].b, w2.slice(-400)]);
  // a restart, and then the page loaded anew: the flash remembers
  await e(() => document.getElementById('vp2-restart').click());
  await until(async () => /run number 2 since/.test(await term()));
  const t2 = await term();
  await pg.waitForTimeout(2500);                                   // (the worker saves what changed each 1.5 s)
  await pg.reload(); await pg.waitForFunction(() => window.editor && window.spin2vp2);
  const kept = await e(() => document.getElementById('vp2-hyn').value);
  // (the choice is set again: what is checked is the flash's contents, kept in IndexedDB - localStorage, which keeps the
  // choice, can be emptied by another page of run.js's shared browser context; boot-checks does the same)
  await e(() => { const s = document.getElementById('vp2-hyn'); if (s.value !== '16') { s.value = '16'; s.dispatchEvent(new Event('change', { bubbles: true })); } });
  await e(x => { editor.setText(x); const d = document.getElementById('bp-debug'); if (d && d.checked) d.click(); }, demo);
  await e(() => document.querySelector('[data-cmd="simToggle"]').click());
  await until(async () => /run number \d since/.test(await term()));
  const t3 = await term();
  check('hyper, the flash is kept: stopped and run again the demo says run number 2; with the page loaded anew (and the board fitted on P16) it says run number 3', /run number 2 since/.test(t2) && /run number 3 since/.test(t3) && !errs.length, [t2.slice(-120), kept, t3.slice(-120), errs]);
  // paused and a step on: the look ahead copies the chip with the board on it
  await e(() => document.getElementById('vp2-run').click()); await pg.waitForTimeout(600);
  await e(() => document.getElementById('vp2-step').click()); await pg.waitForTimeout(600);
  await e(() => spin2sys.open('hyper')); const vb = await until(async () => { const v = await view(); return v && !v.none ? v : null; }, 6000);
  check('hyper, paused: Step with the board fitted goes without an error, and the window still has both chips as they were (CR0 $8F1F, the flash\'s one page)', !!vb && vb.ram.cr0[0] === 0x8F1F && vb.flash.pages === 1 && !errs.length, [vb && vb.ram, vb && vb.flash, errs]);
  // an AI in the page: the board fitted and read through live_p2
  const ai = await e(async () => { const A = window.spin2assistant || window.assistant; if (!A || !A._tool) return null; const b = await A._tool('live_p2', { action: 'board' }); const o = await A._tool('live_p2', { action: 'open', window: 'hyper' }); return { b, o }; });
  if (ai) check('hyper, an AI in the page: live_p2 board tells of the HyperRAM / HyperFlash board on P16..P31, and open hyper puts its window in front', /HyperRAM \/ HyperFlash board on P16\.\.P31/.test(JSON.stringify(ai.b)) && ai.o && ai.o.open, ai);
  // (v258-pre6) the grid: chips on pins of the person's choice, two buses; then a wiring that cannot be
  await e(() => { const s = document.getElementById('vp2-hyn'); s.value = 'pins'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  const pick = async (n, f, v) => e(([n, f, v]) => { const s = document.querySelector(`#vp2-hygrid select[data-hy="${n}"][data-f="${f}"]`); s.value = String(v); s.dispatchEvent(new Event('change', { bubbles: true })); }, [n, f, v]);
  for (const [n, c] of CUSTOM.chips.entries()) for (const f of ['kind', 'dq', 'ck', 'rwds', 'cs', 'rst']) await pick(n, f, c[f]);
  const g1 = await e(() => ({ bus: document.getElementById('vp2-hybus').innerText, lbl: document.getElementById('vp2-chips').textContent, cfg: window.spin2hyper.config(), hidden: document.getElementById('vp2-hygrid').hidden }));
  await e(x => editor.setText(x), custom); await e(() => document.getElementById('vp2-restart').click());
  await until(async () => /DQ P32\.\.P39, CS# P42[^]*run number \d since/.test(await term()));
  const tc = await term(), vc = await until(async () => { const v = await view(); return v && !v.none && v.board === null && v.chips[1] && v.chips[1].bursts > 3 ? v : null; }, 8000);
  const wc = await until(async () => { const t = await e(() => document.querySelector('.sy-hyper').innerText); return /two buses/.test(t) ? t : null; }, 6000) || '';
  await pick(1, 'cs', 10); const g2 = await e(() => ({ bus: document.getElementById('vp2-hybus').innerText, red: document.querySelectorAll('#vp2-hygrid .vp2-hybad').length, cfg: window.spin2hyper.config() }));
  await pick(1, 'cs', 42);
  check('hyper, the page\'s grid (Chips… > HyperRAM, "chips on pins you choose"): chip 1 a HyperRAM on P0..P7 (CK P8, RWDS P9, CS# P10), chip 2 a HyperFlash on P32..P39, no RESET# - it says "two buses", the Chips button says HyperBus RAM + flash, and the run uses those pins (the demo with them runs; the window says two buses and shows each chip\'s pins); chip 2 put on chip 1\'s CS# is marked red, said, and fits no chip',
    /two buses: chip 1 on P0\.\.P7, chip 2 on P32\.\.P39/.test(g1.bus) && /HyperBus RAM \+ flash/.test(g1.lbl) && !g1.hidden && g1.cfg && g1.cfg.chips[1].dq === 32 && /Hello, HyperRAM!/.test(tc) && /DQ P32\.\.P39, CS# P42/.test(tc) &&
    vc && vc.chips[0].pins.cs === 10 && /HyperBus chips on their own pins · two buses/.test(wc) && /chip 2 HyperFlash/.test(wc) && /DQ P32\.\.P39 · CK P40 · RWDS P41 · CS# P42 · RESET# none/.test(wc) &&
    /a CS# each/.test(g2.bus) && g2.red > 0 && g2.cfg === null && !errs.length, [g1, tc.slice(-300), vc && vc.chips, wc.slice(0, 400), g2, errs]);
  await pg.close();
};
if (require.main === module) (async () => {
  let n = 0, bad = 0; const check = (name, ok, info) => { n++; if (!ok) { bad++; console.log('FAIL ' + name + '\n     ' + JSON.stringify(info)); } else console.log('ok   ' + name.slice(0, 150)); };
  const DIST = 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html');
  if (process.argv.includes('--sim')) { await module.exports(null, DIST, check); console.log(`${n - bad} / ${n}`); process.exit(bad ? 1 : 0); }
  const { chromium } = require('playwright'); const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await module.exports(ctx, DIST, check); await browser.close(); console.log(`${n - bad} / ${n}`); process.exit(bad ? 1 : 0);
})();
