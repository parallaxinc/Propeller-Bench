// The P1's loader (v161): Load RAM / Load EEPROM with a .spin program, against tests/fake-p2.js with chip 'p1' - a
// model of the P1 ROM's booter (booter.src) that takes each byte as the low pulses it makes on the wire.
// (tools/p1run.py is the same protocol for the bench; python tools/p1run.py --selftest holds it to its own model.)
// Called from run.js; also alone: node tests/p1-load-checks.js
const path = require('path');
const TOP = `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
OBJ
  s : "sub"
PUB main | i
  dira[16]~~
  repeat
    !outa[16]
    waitcnt(clkfreq/2 + cnt)
    s.go(1)
`;
const SUB = `PUB go(x)\n  return x+1\n`;
module.exports = async function p1LoadChecks(ctx, DIST, check) {
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.addInitScript({ path: path.join(__dirname, 'fake-p2.js') });
  await page.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} });
  await page.goto(DIST); await page.waitForFunction(() => window.editor && window.spin2download && window.spin2project);
  const ev = (fn, arg) => Promise.race([page.evaluate(fn, arg), new Promise(r => setTimeout(() => r({ timedOut: true }), 30000))]);
  const status = () => ev(() => document.getElementById('bp-status').textContent);
  const fake = o => ev(o => Object.assign(__fakeP2, o), o);
  const enc = s => [...Buffer.from(s)];
  await fake({ chip: 'p1' });
  await ev(({ top, sub }) => { spin2project.openFile({ name: 'top.spin' }, new Uint8Array(top), { asTop: true }); spin2build.addFile('sub.spin', new Uint8Array(sub)); }, { top: enc(TOP), sub: enc(SUB) });
  const btn = await ev(() => ({ fl: document.querySelector('[data-cmd="loadFlash"]').textContent, chip: document.body.dataset.chip, t: document.querySelector('[data-cmd="loadRam"]').title }));
  check('P1 load: with a .spin top file the flash button reads "Load EEPROM" and Load RAM\'s hint names the P1', btn.fl === 'Load EEPROM' && btn.chip === 'p1' && /P1's RAM/.test(btn.t), btn);

  await ev(() => spin2download.loadRam());
  let d = await ev(() => ({ st: document.getElementById('bp-status').textContent, bin: [...spin2build.last.binary], ram: __fakeP2.p1.ram && [...__fakeP2.p1.ram.slice(0, 72)], rest: __fakeP2.p1.ram && __fakeP2.p1.ram.slice(72).reduce((a, b) => a + b, 0),
    cmd: __fakeP2.p1.command, opens: __fakeP2.opens.slice(), at: __fakeP2.chkAt.slice(-1)[0], open: spin2download.serial.isOpen, baud: spin2download.serial.baud, resets: __fakeP2.resets, p2ram: __fakeP2.ram }));
  check('P1 load: Load RAM sends the image through the booter\'s handshake - command 1, the RAM holds the binary, the checksum is good, the status says so',
    /top\.spin loaded into the P1's RAM — 72 bytes/.test(d.st) && d.cmd === 1 && JSON.stringify(d.ram) === JSON.stringify(d.bin) && d.rest === 0xFF * 6 + 0xF9 * 2 && !d.p2ram, { ...d, bin: 0, ram: d.ram && d.ram.length });
  check('P1 load: at 115200, the first byte 90 .. 150 ms after the reset, one reset; the port stays open at 115200 for the program', d.opens.every(b => b === 115200) && d.at >= 85 && d.at <= 160 && d.resets === 1 && d.open && d.baud === 115200, { opens: d.opens, at: d.at, resets: d.resets, open: d.open });
  await page.waitForFunction(() => /Hello from the P1/.test(document.getElementById('term-out').textContent), null, { timeout: 5000 }).catch(() => {});
  const t = await ev(() => document.getElementById('term-out').textContent);
  check('P1 load: what the program prints shows in the terminal, under "top.spin → P1 RAM"', /top\.spin → P1 RAM/.test(t) && /Hello from the P1/.test(t), t);
  await ev(() => spin2download.stop());
  d = await ev(() => ({ st: document.getElementById('bp-status').textContent, resets: __fakeP2.resets, open: spin2download.serial.isOpen, term: document.getElementById('term-out').textContent }));
  check('P1 load: Stop resets the P1, puts it to rest (v267-pre7: the idle program into its RAM) and lets the port go ("P1 stopped: idling", "stopped (P1 idle)")', /P1 stopped: idling in RCSLOW/.test(d.st) && d.resets === 2 && !d.open && /stopped \(P1 idle\)/.test(d.term), d);

  await ev(() => spin2download.loadFlash());
  d = await ev(() => ({ st: document.getElementById('bp-status').textContent, cmd: __fakeP2.p1.command, same: __fakeP2.p1.eeprom && __fakeP2.p1.eeprom.every((b, i) => b === __fakeP2.p1.ram[i]), n: __fakeP2.p1.eeprom && __fakeP2.p1.eeprom.length }));
  check('P1 load: Load EEPROM - command 3, the three answers waited for, the EEPROM holds the 32 KB image, "programmed and verified"', /loaded into the P1's EEPROM \(programmed and verified\)/.test(d.st) && d.cmd === 3 && d.same && d.n === 32768, d);
  await ev(() => spin2download.stop());

  await fake({ p1Mode: 'corrupt' });
  await ev(() => spin2download.loadRam());
  let s = await status();
  check('P1 load: a corrupted download is reported (the booter\'s checksum answer)', /P1 reported an error: the RAM checksum/.test(s), s);
  await fake({ p1Mode: 'noeeprom' });
  await ev(() => spin2download.loadFlash());
  s = await status();
  check('P1 load: an EEPROM that does not program is reported', /P1 reported an error: programming the EEPROM/.test(s), s);
  await fake({ p1Mode: '', mode: 'absent' });
  let r0 = (await ev(() => __fakeP2.resets));
  await ev(() => spin2download.loadRam());
  d = await ev(() => ({ st: document.getElementById('bp-status').textContent, resets: __fakeP2.resets }));
  check('P1 load: no P1 on the port - three tries, then "No Propeller 1 answered"', /No Propeller 1 answered/.test(d.st) && d.resets - r0 === 3, d);
  // a P2 on the port, a P1 program in the editor: nothing of the P2's protocol is sent, nothing is loaded
  await fake({ mode: 'ok', chip: 'p2', ram: null });
  await ev(() => spin2download.loadRam());
  d = await ev(() => ({ st: document.getElementById('bp-status').textContent, ram: __fakeP2.ram }));
  check('P1 load: a P1 program with a P2 on the port loads nothing and says no P1 answered', /No Propeller 1 answered|not as a Propeller 1/.test(d.st) && !d.ram, d);
  // and back: a .spin2 program goes to the P2 as before, the button reads Load Flash again
  // (DEBUG off: an earlier page in run.js may have left it on in localStorage; this check is about the plain load)
  await ev(() => { const d = document.getElementById('bp-debug'); if (d.checked) d.click(); });
  await ev(() => { spin2project.openFile({ name: 'blink.spin2' }, new TextEncoder().encode('CON _clkfreq = 200_000_000\nPUB go()\n  repeat\n    pintoggle(56)\n    waitms(100)\n'), { asTop: true }); });
  await ev(() => spin2download.loadRam());
  await page.waitForFunction(() => /Hello from the P2/.test(document.getElementById('term-out').textContent), null, { timeout: 5000 }).catch(() => {});
  d = await ev(() => ({ st: document.getElementById('bp-status').textContent, ram: !!__fakeP2.ram, fl: document.querySelector('[data-cmd="loadFlash"]').textContent, term: document.getElementById('term-out').textContent }));
  check('P1 load: afterwards a .spin2 program loads into the P2 as before, and the button reads "Load Flash"', /blink\.spin2 loaded into RAM/.test(d.st) && d.ram && d.fl === 'Load Flash' && /Hello from the P2/.test(d.term), d);
  check('P1 load: no page errors', !errs.length, errs);
  await page.close();
};
if (require.main === module) (async () => {
  let pass = 0, fail = 0;
  const check = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 700)); } else pass++; };
  const { chromium } = require('playwright'); const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } catch (err) { console.log(err); fail++; }
  await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
