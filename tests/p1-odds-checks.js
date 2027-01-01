// v219, step 6 of THE PLAN - the P1's odds and ends: Load binary... takes a P1 image (a .binary or .eeprom file, known
// by its header) for the Virtual P1 and for a real P1; the Virtual P1's EEPROM is kept across page reloads (and can be
// erased); three more breadboard examples with the newer parts (a transistor, an inductor and a diode, an analog switch).
// Called from run.js; also alone.
const path = require('path'), fs = require('fs'), vm = require('vm');
const OpenSpin = require('../vendor/openspin.browser.js');
const ECHO = fs.readFileSync(path.join(__dirname, 'p1', 'echo.spin'));
module.exports = async function p1OddsChecks(ctx, DIST, check) {
  const bin = [...OpenSpin.compile({ 'echo.spin': ECHO }, 'echo.spin', {}).binary], ee = [...OpenSpin.compile({ 'echo.spin': ECHO }, 'echo.spin', { eeprom: true }).binary];
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.addInitScript({ path: path.join(__dirname, 'fake-p2.js') });
  await pg.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} });
  const ready = () => pg.waitForFunction(() => window.editor && window.spin2vp2 && window.spin2project && window.spin2eeprom && window.spin2raw && window.spin2download);
  await pg.goto(DIST); await ready();
  const e = (fn, arg) => Promise.race([pg.evaluate(fn, arg), new Promise(r => setTimeout(() => r({ timedOut: true }), 40000))]);
  const waitText = async (re, ms) => { for (let i = 0; i < ms / 100; i++) { const t = await e(() => spin2vp2.serialText); if (re.test(t)) return t; await pg.waitForTimeout(100); } return e(() => spin2vp2.serialText); };
  const look = () => e(() => ({ chip: document.body.dataset.chip, run: spin2vp2.state && spin2vp2.state.chip, held: document.getElementById('tb-binchip').hidden ? '' : document.getElementById('tb-binname').textContent, st: document.getElementById('bp-status').textContent,
    sim: document.querySelector('#toolbar .tb-sim').textContent, fl: document.querySelector('[data-cmd="loadFlash"]').textContent, tb: getComputedStyle(document.getElementById('tb-loadbin')).display !== 'none', vb: document.getElementById('vp2-loadbin').className }));

  // ── Load binary...: a P1 image ──
  const p2img = Array.from({ length: 1024 }, (_, i) => (i * 7 + 3) & 255), bad = bin.slice(); bad[40] ^= 1;
  const is = await e(([a, b, c, d]) => [spin2vp2.isP1Image(new Uint8Array(a), 'echo.binary'), spin2vp2.isP1Image(new Uint8Array(b), 'echo.binary'), spin2vp2.isP1Image(new Uint8Array(c), 'x.bin'), spin2vp2.isP1Image(new Uint8Array(d), 'echo.eeprom'), spin2vp2.isP1Image(new Uint8Array(d), 'e.bin'), spin2vp2.isP1Image(new Uint8Array(c), 'old.eeprom')], [bin, bad, p2img, ee]);
  const before = await look();
  await e(b => { spin2vp2.loadBinary(new Uint8Array(b), 'echo.binary'); }, bin);
  await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.chip === 'p1', null, { timeout: 20000 }).catch(() => {});
  let t = await waitText(/ready/, 15000);
  const a1 = await look();
  check('P1 Load binary: a P1 image is known by its header and checksum (echo.binary and its 32 KB EEPROM image are; the same with a bit flipped and a P2 image are not; a .eeprom file always is); with a .spin2 program in the editor, Load binary... (there for both chips now) runs echo.binary on the Virtual P1 - "ready" on P30 - and the page becomes the P1\'s bench: the chip in the toolbar says "· P1", the buttons read Stop P1 and Load EEPROM',
    is.join() === 'true,false,false,true,true,true' && before.chip === 'p2' && before.tb && !/p2-only/.test(before.vb) && /ready/.test(t) && a1.run === 'p1' && a1.chip === 'p1' && /echo\.binary · 204 bytes · P1/.test(a1.held) && /a P1 image, 204 bytes/.test(a1.st) && a1.sim === 'Stop' && a1.fl === 'Load EEPROM', { is, before, a1, t });
  // Load EEPROM with the image held: written into the EEPROM, booted from it
  await e(() => document.getElementById('vp2-loadflash').click());
  await pg.waitForFunction(() => /EEPROM/.test(document.getElementById('bp-status').textContent), null, { timeout: 10000 }).catch(() => {});
  t = await waitText(/^ready/, 25000);
  const rd = await e(async n => { const b = await spin2eeprom.read(); return b ? { head: [...b.slice(0, n)], rest: b.slice(n, 32768 - 600).reduce((x, y) => x + y, 0) } : null; }, bin.length);
  check('P1 Load binary: Load EEPROM with the image held writes it into the Virtual P1\'s EEPROM and boots it through the ROM\'s booter ("ready" again); the EEPROM then begins with the file\'s bytes',
    /^ready/.test(t) && rd && JSON.stringify(rd.head) === JSON.stringify(bin), { t, head: rd && rd.head.slice(0, 16) });
  // ── the EEPROM is kept across a reload ──
  await e(() => spin2vp2.stop()); await pg.waitForTimeout(700);
  await pg.reload(); await ready();
  const kept = await e(async n => { const b = await spin2eeprom.read(); return b ? [...b.slice(0, n)] : null; }, bin.length);
  // a P1 program in the editor (not echo), then Boot: what comes up is what the EEPROM held before the reload
  await e(() => { PropellerBench.open('idle.spin', 'PUB main\n  repeat\n', { top: true, replace: true }); });
  await pg.waitForFunction(() => document.body.dataset.chip === 'p1', null, { timeout: 5000 }).catch(() => {});
  await e(() => document.getElementById('vp2-boot').click());
  await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.chip === 'p1', null, { timeout: 20000 }).catch(() => {});
  t = await waitText(/^ready/, 25000);
  check('P1 EEPROM, kept: after a reload of the page the Virtual P1\'s EEPROM still holds the program (its first 204 bytes are the file\'s), and Boot - with another program in the editor - starts it: "ready"',
    kept && JSON.stringify(kept) === JSON.stringify(bin) && /^ready/.test(t), { kept: kept && kept.slice(0, 16), t });
  // Erase: all $FF, and that is kept too
  // (v269-pre3: the EEPROM window's Erase asks first - the app's own box - and the window's head says what is left)
  await e(() => { spin2vp2.stop(); document.getElementById('vp2-eeprom').click(); }); await pg.waitForFunction(() => !!document.querySelector('#sy-eeprom [data-ee="erase"]'), null, { timeout: 10000 }).catch(() => {});
  await e(() => document.querySelector('#sy-eeprom [data-ee="erase"]').click()); await pg.waitForSelector('.ui-ask', { timeout: 5000 }).catch(() => {}); await pg.keyboard.press('Enter');
  const er = await e(async () => { await new Promise(r => setTimeout(r, 700)); const b = await spin2eeprom.read(), w = document.getElementById('sy-eeprom'); return { ff: !!b && b.every(x => x === 255), st: document.getElementById('bp-status').textContent, hex: [...w.querySelectorAll('.fq-head')].map(x => x.textContent).find(x => /^memory/.test(x)) || '', head: w.querySelector('.xs-cap').textContent + ' ' + w.querySelector('.ps-foot').textContent }; });
  await pg.waitForTimeout(500); await pg.reload(); await ready();
  const er2 = await e(async () => { const b = await spin2eeprom.read(); return !!b && b.every(x => x === 255); });
  check('P1 EEPROM, Erase: the window\'s Erase button, its question answered, makes every byte $FF (the window then says "empty: every byte is $FF", and that the EEPROM is kept from one visit to the next), and after another reload it is still erased',
    er.ff && /EEPROM erased/.test(er.st) && /empty: every byte is \$FF/.test(er.hex) && /Kept in this browser from one visit to the next/.test(er.head) && er2, { er, er2 });
  // ── a .eeprom file; the ✕ lets it go ──
  await e(b => { spin2vp2.loadBinary(new Uint8Array(b), 'echo.eeprom'); }, ee);
  await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.chip === 'p1', null, { timeout: 20000 }).catch(() => {});
  t = await waitText(/ready/, 15000);
  const a2 = await look();
  await e(() => { spin2vp2.stop(); document.getElementById('tb-binclear').click(); });
  const a3 = await look();
  check('P1 Load binary: a 32 KB .eeprom file runs the same way; the chip\'s ✕ lets the image go and the page is the editor\'s program\'s again (a .spin2: the P2)',
    /ready/.test(t) && a2.chip === 'p1' && /echo\.eeprom · 32,768 bytes · P1/.test(a2.held) && a3.chip === 'p2' && a3.held === '' && /let go/.test(a3.st) && a3.fl === 'Load Flash', { a2, a3, t });
  // ── to a real P1 (tests/fake-p2.js: the P1 ROM's booter) ──
  await e(() => Object.assign(__fakeP2, { chip: 'p1' }));
  await e(b => { spin2raw.set(new Uint8Array(b), 'echo.binary'); }, bin);
  await e(() => spin2download.loadRam());
  const r1 = await e(() => ({ st: document.getElementById('bp-status').textContent, ram: __fakeP2.p1.ram && [...__fakeP2.p1.ram.slice(0, 204)], cmd: __fakeP2.p1.command, p2ram: !!__fakeP2.ram }));
  await e(() => spin2download.loadFlash());
  const r2 = await e(() => ({ st: document.getElementById('bp-status').textContent, eeprom: __fakeP2.p1.eeprom && [...__fakeP2.p1.eeprom.slice(0, 204)], cmd: __fakeP2.p1.command }));
  await e(() => { spin2download.stop && spin2download.stop(); spin2raw.clear(); });
  check('P1 Load binary, a real P1: with the image held Load RAM sends the file as it is through the P1 booter\'s protocol (command 1; the RAM holds its 204 bytes) and Load EEPROM programs and verifies it (the EEPROM holds them) - nothing is compiled, nothing goes the P2\'s way',
    /echo\.binary loaded into the P1's RAM — 204 bytes/.test(r1.st) && r1.cmd === 1 && JSON.stringify(r1.ram) === JSON.stringify(bin) && !r1.p2ram && /echo\.binary loaded into the P1's EEPROM \(programmed and verified\)/.test(r2.st) && r2.cmd >= 2 && JSON.stringify(r2.eeprom) === JSON.stringify(bin), { r1: { ...r1, ram: r1.ram && r1.ram.length }, r2: { ...r2, eeprom: r2.eeprom && r2.eeprom.length } });

  // ── the breadboard examples with the newer parts ──
  const menu = await e(() => BB_EXAMPLES_P1.map(x => x.file));
  const EX = require('../src/bb-examples.js').P1, P2 = require('../src/p2sim.js');
  if (!globalThis.BBParts) globalThis.BBParts = require('../src/bbparts.js');
  // an example on the Virtual P1's own worker (in Node): run in steps, the node voltages after each
  const runEx = (file, steps, clocksAStep, nodes) => {
    const x = EX.find(v => v.file === file), r = OpenSpin.compile({ [file]: Buffer.from(x.text) }, file, {}), blk = /\{\s*breadboard([\s\S]*?)\n\}/.exec(x.text), pr = P2.parseBreadboard(blk[1]);
    if (!r.binary || pr.errors.length) return { error: r.binary ? pr.errors : r.text };
    const w = { console, self: {}, postMessage() {}, importScripts() {}, setTimeout, clearTimeout, performance, atob, BBParts: globalThis.BBParts, P1Sim: require('../src/p1sim.js'), P1Circuit: require('../src/p1circuit.js'), P1Mon: require('../src/p1mon.js') };
    w.globalThis = w; vm.createContext(w); vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'p1rom.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, '..', 'src', 'p1sim-worker.js'), 'utf8'), w);
    const send = d => w.onmessage({ data: d }), out = [];
    send({ type: 'load', run: 1, image: new Uint8Array(r.binary).buffer.slice(0), mode: 'launch', paused: true, baud: 115200, silicon: true, circuit: pr.parts });
    for (let k = 0; k < steps; k++) { send({ type: 'clock', n: clocksAStep }); const v = vm.runInContext('P1Circuit.view(S.circ, S.p1.clk)', w); out.push(nodes.map(n => /^P\d+$/.test(n) ? v.pins[n.slice(1)] : v.nodes[n]).concat([v.parts.filter(p => p.kind === 'npn').map(p => p.st).join()])); }
    return { out };
  };
  // the transistor: 4 ms in steps of 50 us - while P16 is high the 2N3904 is saturated and the collector near 0 V; low, it is off and the collector high
  const tr = runEx('bb_transistor_leds.spin', 80, 4000, ['P16', 'c']), trOn = tr.out ? tr.out.filter(o => o[0] > 3) : [], trOff = tr.out ? tr.out.filter(o => o[0] < 0.3) : [];
  // the boost converter: 24 ms in steps of 2 ms - the output settles a little above 5 V and stays there
  const bo = runEx('bb_boost.spin', 12, 160000, ['out', 'P1']), boEnd = bo.out ? bo.out.slice(4).map(o => o[0]) : [];
  // the sample-and-hold: 24 ms read 1.9 ms after each start - the held voltage is the triangle's at the last sample, 2 ms apart: steps of 0.6 V up, then down
  const sh = runEx('bb_sample_hold.spin', 12, 152000, ['sig', 'held']), held = sh.out ? sh.out.map(o => o[1]) : [], dv = held.slice(1).map((v, i) => v - held[i]);
  check('P1 breadboard examples: the Examples menu has six for a .spin program - the three there were, and a transistor switching two LEDs from 5 V (saturated, the collector under 0.2 V, while P16 is high; off and above 2.5 V while it is low), a boost converter (the output between 5.1 and 5.5 V from 8 ms on) and a sample-and-hold with an analog switch (a staircase after the triangle: steps of about 0.6 V up, then down)',
    menu.join() === 'bb_button_led.spin,bb_duty_dac.spin,bb_pot_rctime.spin,bb_transistor_leds.spin,bb_boost.spin,bb_sample_hold.spin'
    && trOn.length >= 3 && trOn.every(o => o[1] < 0.2 && o[2] === 'sat') && trOff.length >= 20 && trOff.every(o => o[1] > 2.5 && o[2] === 'off')
    && boEnd.length === 8 && boEnd.every(v => v > 5.1 && v < 5.5)
    && dv.length === 11 && dv.filter(d => Math.abs(d - 0.57) < 0.06).length >= 3 && dv.filter(d => Math.abs(d + 0.57) < 0.06).length >= 3 && held.every(v => v > 0.1 && v < 3.2),
    { menu, tr: tr.error || [trOn.length, trOff.length, trOn.slice(0, 2), trOff.slice(0, 2)], bo: bo.error || boEnd, sh: sh.error || held });
  check('P1 odds and ends: no page errors', !errs.length, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  let pass = 0, fail = 0;
  const check = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 2600)); } else pass++; };
  const { chromium } = require('playwright'); const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } catch (err) { console.log(err); fail++; }
  await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
