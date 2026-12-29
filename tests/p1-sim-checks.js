// The P1 simulator (src/p1sim.js) held to the P1's RTL without Verilator: for each program of tests/p1rtl/progs,
// tests/p1rtl/golden.json has what the RTL printed (tests/p1rtl/check.js --golden: every pin change after each
// clock edge and the whole state every few clocks) as a line count and a SHA-256; p1sim.js must print the same.
// (tests/p1rtl/check.js compares with the RTL itself, line by line, where Verilator is installed.)
// Called from run.js; also alone: node tests/p1-sim-checks.js [names...]
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { P1 } = require('../src/p1sim.js');
const { digest } = require('./p1rtl/jsrun.js');
const { wave } = require('./p1rtl/hostwave.js');
const OpenSpin = require('../vendor/openspin.browser.js');
const hex = v => (v >>> 0).toString(16).toUpperCase().padStart(8, '0');
module.exports = async function p1SimChecks(check, only = []) {
  const G = JSON.parse(fs.readFileSync(path.join(__dirname, 'p1rtl', 'golden.json'), 'utf8'));
  const rom = new Uint8Array(fs.readFileSync(path.join(__dirname, 'p1rtl', 'p1rom.bin')));
  for (const [name, g] of Object.entries(G)) {
    if (only.length && !only.includes(name)) continue;
    const src = fs.readFileSync(path.join(__dirname, 'p1rtl', 'progs', name + '.spin'));
    const ee = OpenSpin.compile({ [name + '.spin']: src }, name + '.spin', { eeprom: true }).binary;
    const p = new P1(); p.silicon = false; p.setRom(rom); p.halfPins = true;      // (the RTL, not the chip where it differs)
    if (/serial/.test(g.how)) { p.setEeprom(new Uint8Array(32768).fill(0xFF)); p.rxWave = wave(OpenSpin.compile({ [name + '.spin']: src }, name + '.spin', {}).binary); }
    else { p.setEeprom(ee); p.rx = +g.rx; }
    p.ext = g.ext >>> 0; p.eeprom.busyClocks = g.busy;
    if (/launch/.test(g.how) || g.how === 'nofinish') p.launch(ee);
    const h = crypto.createHash('sha256'); let lines = 0, buf = [];
    const put = l => { buf.push(l); lines++; if (buf.length >= 4096) { h.update(buf.join('\n') + '\n'); buf = []; } };
    p._lastOut = 0xFFFFFFFF; p._lastDir = 0xFFFFFFFF;
    p.onPins = (clk, o, d) => put(`P ${clk} ${hex(o)} ${hex(d)}`);
    const t0 = Date.now();
    for (let c = 0; c < g.clocks; c++) { p.step(); if (p.clk % g.every === 0) put(digest(p)); }
    h.update(buf.join('\n') + '\n');
    const got = h.digest('hex');
    // (the RTL's text ends with a newline, so its split has one empty line more)
    check(`P1 simulator = the RTL: ${name} (${g.clocks.toLocaleString()} clocks, ${lines.toLocaleString()} lines: every pin change and the whole state every ${g.every} clocks) - ${Date.now() - t0} ms`, got === g.sha256 && lines === g.lines - 1, { lines, want: g.lines - 1 });
  }
};
// the fast edge (step) against the reference edge (stepRef: every register every clock), the whole state compared
// every few clocks; and run()'s jumps over all-waiting stretches against plain stepping, after chunks of random length
module.exports.fast = function p1FastChecks(check) {
  const { lockstep } = require('./p1rtl/lockstep.js');
  const rom = new Uint8Array(fs.readFileSync(path.join(__dirname, 'p1rtl', 'p1rom.bin')));
  const img = n => OpenSpin.compile({ [n + '.spin']: fs.readFileSync(path.join(__dirname, 'p1rtl', 'progs', n + '.spin')) }, n + '.spin', { eeprom: true }).binary;
  // (v250-pre17) the three hooks a tool may set (the P1 compiler lane's checker): each is told of its event and of the cog that did it;
  // with none set the run is the same, clock for clock
  { const src = 'CON\n  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\nPUB go\n  coginit(0, @a, $7000)\nDAT\n      org 0\na     mov t, #$55\n      wrlong t, par\n      mov outa, #9\n      mov t, par\n      shl t, #16\n      or t, c\n      coginit t\nb     jmp #b\nc     long (@d + 16) << 2 | 1\nt     long 0\n      org 0\nd     wrbyte one, two\ne     jmp #e\none   long $AB\ntwo   long $7010\n';
    const bin = OpenSpin.compile({ 'h.spin': Buffer.from(src) }, 'h.spin', {}).binary, go = hooks => { const p = new P1(); p.setRom(rom); const ev = []; if (hooks) { p.onHub = (k, a, d, sc) => { if (a >= 0x7000) ev.push(`hub ${k} ${a.toString(16)} ${d & 255} ${sc}`); }; p.onReg = (k, r, v) => { if (r === 4) ev.push(`reg ${k} ${r} ${v}`); }; p.onStart = (by, k) => { if (by === 0 && k === 1) ev.push(`start ${by} ${k}`); }; } p.launch(bin); p.run(300000); return { ev, clk: p.clk, m: p.ram[0x7000] + ' ' + p.ram[0x7010], pc: p.cogs.map(g => g.p).join() }; };
    const a = go(true), b = go(false);
    check('p1sim: the hooks onHub, onReg and onStart are told of a hub write (with the cog that made it), a write to OUTA and a COGINIT; a run with none set ends in the same state', a.ev.includes('hub 0 7000 85 2') && a.ev.includes('reg 0 4 9') && a.ev.includes('start 0 1') && a.ev.some(x => /^hub 1 7010 171 0$/.test(x)) && a.m === '85 171' && b.m === a.m && b.pc === a.pc && b.clk === a.clk && !b.ev.length, { a, b }); }
  for (const n of ['hub', 'counters', 'video', 'idle']) {
    const t0 = Date.now(), r = lockstep(rom, img(n), 60000, { every: 7 });
    check(`P1 simulator: the fast edge = the reference edge on ${n} (60,000 clocks, every pin change, the whole state every 7 clocks) - ${Date.now() - t0} ms`, !r, r);
  }
  for (const n of ['idle', 'counters']) {
    const im = img(n), mk = () => { const p = new P1(); p.silicon = false; p.setRom(rom); p.setEeprom(im); p.launch(im); p.halfPins = true; return p; };
    const a = mk(), b = mk(), pa = [], pb = []; a.onPins = (t, o, d) => pa.push(t + ' ' + o + ' ' + d); b.onPins = (t, o, d) => pb.push(t + ' ' + o + ' ' + d);
    let seed = 7, bad = null;
    while (a.clk < 300000 && !bad) {
      seed = (seed * 1103515245 + 12345) >>> 0; const k = 1 + (seed >>> 8) % 997;
      for (let j = 0; j < k; j++) a.step();
      b.run(k);
      if (digest(a) !== digest(b) || pa.join() !== pb.join()) bad = { clk: a.clk };
      pa.length = 0; pb.length = 0;
    }
    check(`P1 simulator: run()'s jumps over all-waiting stretches = stepping, on ${n} (300,000 clocks in chunks of 1..997, ${b.skipped.toLocaleString()} jumped)`, !bad && (n !== 'idle' || b.skipped > 50000), bad || { skipped: b.skipped });
  }
};
if (require.main === module) (async () => {
  let pass = 0, fail = 0;
  const check = (n, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${n}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 300)); } else pass++; };
  await module.exports(check, process.argv.slice(2));
  if (!process.argv.slice(2).length) module.exports.fast(check);
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
