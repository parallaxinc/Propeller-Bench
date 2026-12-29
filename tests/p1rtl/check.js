// Holds src/p1sim.js to the RTL: each tests/p1rtl/progs/*.spin is compiled (OpenSpin), launched in both (no booter:
// P1.launch / p1tb launch 1) and run for its clocks; every pin change and the whole state every <every> clocks must
// be the same.   node tests/p1rtl/check.js [names...]     (needs the testbench built: tests/p1rtl/build.sh)
const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
const OpenSpin = require('../../vendor/openspin.browser.js');
const HERE = __dirname, TB = path.join(HERE, 'obj2', 'Vp1tb'), ROM = process.env.P1ROM || path.join(HERE, 'p1rom.bin');
// --golden: also write golden.json - each program's RTL output as a line count and a SHA-256, which
// tests/p1-sim-checks.js holds p1sim.js to without Verilator
const GOLDEN = process.argv.includes('--golden'), golden = {};
const sha = t => require('crypto').createHash('sha256').update(t).digest('hex');
// name: [clocks, every, rx, ext, busy, how]  (the clocks each program needs to finish what it tests)
//   how: 'launch' (default) - no booter; 'serial' - from power-on, the booter loads the .binary from a host's waveform
//   on RX (hostwave.js); 'eeprom' - from power-on, the booter boots the EEPROM; 'nofinish' after any: the program does
//   not end with a mark at $7FFC (a reboot)
const PROGS = {
  alu: [9_000_000, 2000],
  jumps: [2_500_000, 1000],
  hub: [600_000, 200],
  counters: [600_000, 500],
  video: [800_000, 200],
  serial: [3_000_000, 1000, 0, 0, 60000, 'serial'],
  reboot: [400_000, 200, 0, 0, 60000, 'nofinish'],
  idle: [300_000, 100],
};
const only = process.argv.slice(2).filter(a => !a.startsWith('--'));
let bad = 0;
for (const [name, [clocks, every, rx = 0, ext = 0, busy = 60000, how = 'launch']] of Object.entries(PROGS)) {
  if (only.length && !only.includes(name)) continue;
  const src = fs.readFileSync(path.join(HERE, 'progs', name + '.spin'));
  const r = OpenSpin.compile({ [name + '.spin']: src }, name + '.spin', { eeprom: true });
  if (!r.ok) { console.log(`${name}: does not compile: ${JSON.stringify(r.error)}`); bad++; continue; }
  const ee = path.join(os.tmpdir(), `p1rtl-${name}.eeprom`); fs.writeFileSync(ee, r.binary);
  let rxArg = String(rx), eeArg = ee;
  if (/serial/.test(how)) {
    const b = OpenSpin.compile({ [name + '.spin']: src }, name + '.spin', {}).binary;
    rxArg = path.join(os.tmpdir(), `p1rtl-${name}.rx`);
    fs.writeFileSync(rxArg, require('./hostwave.js').wave(b).map(([c, v]) => c + ' ' + v).join('\n') + '\n');
    eeArg = path.join(os.tmpdir(), 'p1rtl-blank.eeprom'); fs.writeFileSync(eeArg, new Uint8Array(32768).fill(0xFF));
  }
  const args = [ROM, eeArg, String(clocks), String(every), rxArg, String(busy), String(ext), /launch/.test(how) || how === 'nofinish' ? '1' : '0'];
  let t = Date.now();
  const a = execFileSync(TB, args, { maxBuffer: 1 << 30 }).toString('latin1');
  const ta = Date.now() - t; t = Date.now();
  // (the program ends by writing a non-zero long at $7FFC: p1sim.js says what it holds at the end - a test that ran out
  // of clocks before it got there has not tested everything it should)
  let b = execFileSync(process.execPath, [path.join(HERE, 'jsrun.js'), ...args], { maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, P1RTL_END: '1' } }).toString('latin1');
  const end = /\nE ([0-9A-F]{8})\n$/.exec(b); b = b.replace(/E [0-9A-F]{8}\n$/, '');
  if (!/nofinish/.test(how) && (!end || end[1] === '00000000')) { bad++; console.log(`${name}: did not finish in ${clocks.toLocaleString()} clocks (nothing at $7FFC)`); }
  const tb = Date.now() - t;
  const A = a.split('\n'), B = b.split('\n');
  let i = 0; while (i < A.length && i < B.length && A[i] === B[i]) i++;
  const pins = A.filter(l => l[0] === 'P').length, states = A.filter(l => l[0] === 'S').length;
  if (GOLDEN) golden[name] = { clocks, every, rx, ext, busy, how, lines: A.length, sha256: sha(a) };
  if (i === A.length && A.length === B.length) console.log(`${name}: the same - ${clocks.toLocaleString()} clocks, ${pins.toLocaleString()} pin changes, ${states.toLocaleString()} state digests (RTL ${ta} ms, p1sim.js ${tb} ms)`);
  else { bad++; console.log(`${name}: DIFFERS at line ${i + 1}\n  RTL ${(A[i] || '(end)').slice(0, 400)}\n  JS  ${(B[i] || '(end)').slice(0, 400)}`); }
}
if (GOLDEN && !bad) { fs.writeFileSync(path.join(HERE, 'golden.json'), JSON.stringify(golden, null, 1) + '\n'); console.log('wrote tests/p1rtl/golden.json'); }
process.exit(bad ? 1 : 0);
