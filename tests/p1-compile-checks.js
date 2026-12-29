// The P1's compiler (v160): OpenSpin as WebAssembly (vendor/openspin.browser.js, built by tools/build-openspin.js).
// A top file named .spin is a P1 program and is compiled with it; .spin2 goes to PNut-TS as before.
// The binary below's SHA-256 is what the native openspin 1.00.81 writes for the same two files
// (tests/openspin-compare.js holds the WebAssembly build to the native one over a whole library).
// Called from run.js; also alone: node tests/p1-compile-checks.js [--no-page]
const path = require('path'), crypto = require('crypto');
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
const SHA = 'af857b73a3fcc0d69155f9deb7c53b57a31e056c7c6eb473014962e4cdea94d9';
const sha = b => crypto.createHash('sha256').update(Buffer.from(b)).digest('hex');

function nodeChecks(check) {
  const OpenSpin = require('../vendor/openspin.browser.js');
  const r = OpenSpin.compile({ 'top.spin': TOP, 'sub.spin': SUB }, 'top.spin');
  check('OpenSpin (WebAssembly): a P1 program with a child object compiles to the binary the native compiler writes', r.ok && r.binary.length === 72 && sha(r.binary) === SHA, { ok: r.ok, n: r.binary && r.binary.length, text: r.text.slice(-200) });
  const b = r.binary || new Uint8Array(16), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let sum = 0; for (const x of b) sum += x;
  check('OpenSpin: the P1 image header - clkfreq 80 MHz, clkmode $6F (xtal1 + pll16x), the object at $0010, the checksum byte', dv.getUint32(0, true) === 80000000 && b[4] === 0x6F && dv.getUint16(6, true) === 0x0010 && (sum & 255) === 0x14, { f: dv.getUint32(0, true), m: b[4], pbase: dv.getUint16(6, true), sum: sum & 255 });
  const e = OpenSpin.compile({ 'top.spin': TOP.replace('s.go(1)', 's.go('), 'sub.spin': SUB }, 'top.spin');
  check('OpenSpin: an error has its file, line and message', !e.ok && e.error && e.error.file === 'top.spin' && e.error.line === 11 && /Expected an expression term/.test(e.error.message), e.error);
  // (16 Dec 2026, Chip) jmp #$-1 at cog address 0: the range check compared as signed, so -1 passed and was ORed whole
  // into the instruction ($FFFFFFFF). tools/openspin-web/range.patch: refused, as the Propeller Tool refuses it.
  const NEG = (ins) => OpenSpin.compile({ 'n.spin': 'PUB go\n  cognew(@entry, 0)\nDAT\n        org 0\nentry   ' + ins + '\n' }, 'n.spin');
  const n1 = NEG('jmp #$-1'), n2 = NEG('mov $-1, #1'), n3 = NEG('coginit $-1'), n4 = NEG('nop\n        jmp #$-1'), n5 = NEG('jmp #$1FF');
  check('OpenSpin: a negative source or destination is refused (jmp #$-1 at cog address 0), and what is in range compiles as before',
    !n1.ok && /Source register\/constant cannot exceed \$1FF/.test(n1.error.message) && n1.error.line === 5 && !n2.ok && /Destination register cannot exceed \$1FF/.test(n2.error.message) && !n3.ok && /Destination/.test(n3.error.message)
    && n4.ok && n5.ok, { n1: n1.error, n2: n2.error, n3: n3.error, n4: n4.ok, n5: n5.ok });
  const m = OpenSpin.compile({ 'top.spin': TOP }, 'top.spin');
  check('OpenSpin: a child object that is not there is named', !m.ok && m.error && /sub\.spin/i.test(m.error.file) && /find\/open/.test(m.error.message), m.error);
  const c = OpenSpin.compile({ 'Top.spin': TOP.replace('"sub"', '"SUB"'), 'lib/Sub.spin': SUB }, 'Top.spin');
  check('OpenSpin: an OBJ name finds its file whatever the case or folder (as on Windows)', c.ok && sha(c.binary) === SHA, c.error);
  const ee = OpenSpin.compile({ 'top.spin': TOP, 'sub.spin': SUB }, 'top.spin', { eeprom: true });
  check('OpenSpin: the EEPROM image is 32 KB and starts as the binary does', ee.ok && ee.binary.length === 32768 && sha(ee.binary.subarray(0, 4)) === sha(b.subarray(0, 4)), { n: ee.binary && ee.binary.length });
}

module.exports = async function p1CompileChecks(ctx, DIST, check) {
  nodeChecks(check);
  if (!ctx) return;
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2build && window.spin2project);
  const e = (fn, arg) => pg.evaluate(fn, arg);
  const enc = s => [...Buffer.from(s)];
  await e(({ top, sub }) => { spin2project.openFile({ name: 'top.spin' }, new Uint8Array(top), { asTop: true }); spin2build.addFile('sub.spin', new Uint8Array(sub)); }, { top: enc(TOP), sub: enc(SUB) });
  await e(() => spin2build.compile());
  await pg.waitForFunction(() => spin2build.last && !spin2build.busy, null, { timeout: 30000 });
  const r = await e(() => ({ ok: spin2build.last.ok, chip: spin2build.last.chip, top: spin2build.last.top, bin: spin2build.last.binary && [...spin2build.last.binary], status: document.getElementById('bp-status').textContent, rows: document.getElementById('bp-msgs').textContent }));
  check('The page: a .spin top file is compiled as a P1 program with OpenSpin - the same binary, "P1" and the size in the status, the size and objects in the messages',
    r.ok && r.chip === 'p1' && r.top === 'top.spin' && sha(r.bin) === SHA && /top\.spin.*P1.*72 bytes/.test(r.status) && /Program size is 72 bytes/.test(r.rows) && /sub\.spin/.test(r.rows), { ...r, bin: r.bin && r.bin.length });
  // (since v164 the toolbar's simulator runs a P1 program on the virtual P1: tests/p1-virtual-checks.js)
  await e(() => spin2vp2.simulate());
  await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.chip === 'p1', null, { timeout: 20000 }).catch(() => {});
  const v = await e(() => ({ status: document.getElementById('bp-status').textContent, chip: spin2vp2.state && spin2vp2.state.chip }));
  check('The page: the simulator button with a P1 program runs it on the virtual P1', v.chip === 'p1' && /virtual P1/.test(v.status), v);
  await e(() => spin2vp2.stop());
  await e(t => { editor.setText(t); }, TOP.replace('s.go(1)', 's.go('));
  await e(() => spin2build.compile());
  await pg.waitForFunction(() => spin2build.last && !spin2build.busy && !spin2build.last.ok, null, { timeout: 30000 });
  const x = await e(() => ({ status: document.getElementById('bp-status').textContent, diag: editor.diagnostics.map(d => [d.line, d.message]), rows: document.getElementById('bp-msgs').textContent }));
  check('The page: a P1 compile error marks its line in the editor and shows in the messages', /error/.test(x.status) && x.diag.length === 1 && x.diag[0][0] === 10 && /Expected an expression term/.test(x.diag[0][1]) && /top\.spin:11/.test(x.rows), x);
  // and the P2 side is as it was: a .spin2 file goes to PNut-TS
  await e(() => { spin2project.openFile({ name: 'blink.spin2' }, new TextEncoder().encode('PUB go()\n  repeat\n    pintoggle(56)\n    waitms(100)\n'), { asTop: true }); });
  await e(() => spin2build.compile());
  await pg.waitForFunction(() => spin2build.last && !spin2build.busy && spin2build.last.top === 'blink.spin2', null, { timeout: 60000 });
  const p2 = await e(() => ({ ok: spin2build.last.ok, chip: spin2build.last.chip, n: spin2build.last.binary && spin2build.last.binary.length, listing: !!spin2build.last.listing, status: document.getElementById('bp-status').textContent }));
  check('The page: a .spin2 file is still a P2 program for PNut-TS (a listing, no "P1" in the status)', p2.ok && p2.chip === 'p2' && p2.n > 100 && p2.listing && !/P1/.test(p2.status), p2);
  check('P1 compile: no page errors', !errs.length, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  let pass = 0, fail = 0;
  const check = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 700)); } else pass++; };
  if (process.argv.includes('--no-page')) { await module.exports(null, null, check); }
  else {
    const { chromium } = require('playwright'); const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
    try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } catch (err) { console.log(err); fail++; }
    await browser.close();
  }
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
