// The serial port's faults (C:\Chip\P2Bench\P2-Serial-Reliability.md, v137) against tests/fake-p2.js: a program
// streaming DEBUG data into the port until it is reset, a backlog arriving after the reset, receive overruns, a
// stalled driver, a deep driver queue, keys typed mid-download, reset lines that can't be set, DEBUG_BAUD rates no
// adapter makes, and a DEBUG rate below 2M used for the download itself.
//   module: await require('./serial-faults.js')(ctx, DIST, check)        alone: node tests/serial-faults.js
const path = require('path');
module.exports = async function serialFaults(ctx, DIST, check) {
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.addInitScript({ path: path.join(__dirname, 'fake-p2.js') });
  await page.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} });
  await page.goto(DIST); await page.waitForFunction(() => window.editor && window.spin2download);
  // (every call into the page has a time limit: a page stuck on a serial call fails its check, the rest go on)
  const ev = (fn, arg) => Promise.race([page.evaluate(fn, arg), new Promise(r => setTimeout(() => r({ timedOut: true }), 20000))]);
  const status = () => ev(() => document.getElementById('bp-status').textContent);
  const term = () => ev(() => document.getElementById('term-out').textContent);
  const debugOn = on => ev(on => { const d = document.getElementById('bp-debug'); if (d.checked !== on) d.click(); }, on);
  const waitIdle = () => ev(async () => { for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 25)); });
  // (a load that never comes back is a failure of its own: given up on after 15 s, the checks go on)
  const loadRam = () => Promise.race([ev(() => spin2download.loadRam()), new Promise(r => setTimeout(r, 15000))]);
  const fake = (o) => ev(o => Object.assign(__fakeP2, o), o);
  const prog = 'CON _clkfreq = 200_000_000\n\nPUB main() | i\n  repeat\n    pintoggle(56)\n    waitms(100)\n';
  const dbg = baud => `CON _clkfreq = 200_000_000${baud ? `\n  debug_baud = ${baud}` : ''}\n\nPUB main() | i\n  repeat\n    debug(udec(i++))\n    waitms(100)\n`;
  await ev(p => editor.setText(p), prog); await waitIdle();

  // 1. a program flooding the port, then reset: the stale stream (with "Prop_Ver Z" in it) is drained and purged
  await fake({ flood: true, backlog: 65536, backlogMs: 110 });
  await loadRam();               // (the first load starts the flood: the program "runs")
  await ev(() => new Promise(r => setTimeout(r, 100)));
  let c0 = await ev(() => __fakeP2.cancels);
  // (the NEW program does not stream: with flood left on, the program just loaded started the same text again 5 ms after its load, and on a loaded
  // machine that reached the terminal before it was read below - the new program's own text, taken for the old stream's. The old one streams on
  // until the reset, and its backlog after it, as before.)
  await fake({ flood: false });
  await loadRam();
  let d = await ev(() => ({ st: document.getElementById('bp-status').textContent, ver: null, cancels: __fakeP2.cancels, chk: __fakeP2.chkAt.slice(-1)[0] }));
  check('serial: a load right after a program streamed DEBUG data succeeds (its tail drained, then purged)', /loaded into RAM/.test(d.st) && d.cancels > c0, d);
  check('serial: the Prop_Chk goes out 15 .. 60 ms after the reset - inside the ROM\'s 100 ms window with a flash chip, however long the old stream goes on', d.chk >= 15 && d.chk < 60, d.chk);
  check('serial: the old stream\'s text never reaches the terminal of the new load', !/Prop_Ver Z|DEBUG x/.test((await term()).split('──').slice(-1)[0]), (await term()).slice(-200));
  // the version the loader took is the P2's reply, not the decoy in the stale stream
  await fake({ flood: true });
  await loadRam(); await ev(() => new Promise(r => setTimeout(r, 100)));   // (the program streams again)
  const ver = await ev(async () => { try { const r = await loadP2(spin2download.serial, ramImage(new Uint8Array(64)), {}); return r.version; } catch (e) { return e.message; } finally { await spin2download.serial.close(); } });
  check('serial: the version taken is the P2\'s own reply, not a "Prop_Ver Z" left in the old stream', ver === 'G', ver);
  const v = await ev(async () => { const s = spin2download.serial; if (!s.drain) return -1; await s.open(2000000); await s.reset('dtr'); const n = await s.drain(); return n; });
  check('serial: drain() discards what is still arriving after a reset (the backlog)', v > 0, v);
  await ev(() => spin2download.serial.close());
  await fake({ flood: false, backlog: 0 });

  // 2. a receive overrun shows in the terminal (bytes lost are said)
  await loadRam();
  await page.evaluate(() => document.getElementById('term-disconnect').click()); await page.waitForTimeout(30);
  await fake({ overrun: true });
  await ev(async () => { const s = spin2download.serial; const b = s.baud; await s.close(); await s.open(b); });      // (a new readable: the fake errors it)
  await page.waitForTimeout(400);
  check('serial: a receive buffer overrun is reported in the terminal', /serial: receive buffer overrun/.test(await term()), (await term()).slice(-200));
  check('serial: the port has a 1 MB receive buffer (over a second of 6M)', (await ev(() => __fakeP2.bufferSize)) === 1 << 20);
  check('serial: the CH343 is named', /CH343/.test(await ev(() => document.getElementById('term-port').textContent)));
  await page.evaluate(() => document.getElementById('term-disconnect').click()); await page.waitForTimeout(30);

  // 3. keys typed and buttons pressed mid-download don't reach the port
  await fake({ slowWrite: true, typedLoading: '' });
  const big = 'CON _clkfreq = 200_000_000\nPUB main()\n  repeat\nDAT\nbuf byte 0[60_000]\n';
  await ev(p => editor.setText(p), big); await waitIdle();
  const pr = loadRam();
  await page.waitForTimeout(120);
  await page.click('#term-out'); await page.keyboard.type('qq');
  await page.evaluate(() => document.getElementById('term-reset').click()); await page.evaluate(() => document.getElementById('term-disconnect').click());
  await pr;
  d = await ev(() => ({ st: document.getElementById('bp-status').textContent, typed: __fakeP2.typedLoading, resets: __fakeP2.resets }));
  check('serial: keys typed and Reset / Disconnect pressed during a download change nothing (the load completes)', /loaded into RAM/.test(d.st) && d.typed === '', d);
  await fake({ slowWrite: false });

  // 4. a deep driver queue: the checksum's timeout starts when the image has left the wire, not at the last write
  await fake({ wireBaud: 2000000 });
  const huge = 'CON _clkfreq = 200_000_000\nPUB main()\n  repeat\nDAT\nbuf byte 0[330_000]\n';
  await ev(p => editor.setText(p), huge); await waitIdle();
  let t0 = Date.now();
  await loadRam();
  d = { st: await status(), ms: Date.now() - t0 };
  check('serial: a 330 KB image through a deep driver queue (2.2 s on the wire) is confirmed, not timed out', /loaded into RAM/.test(d.st) && d.ms > 2000, d);
  await fake({ wireBaud: 0 });
  await ev(p => editor.setText(p), prog); await waitIdle();

  // 5. a stalled driver: the load gives up with a message, the page isn't left "loading"
  await fake({ stall: true });
  t0 = Date.now();
  await loadRam();
  d = { st: await status(), ms: Date.now() - t0, port: await ev(() => document.getElementById('term-port').textContent) };
  check('serial: a driver that never takes a write: "not responding, unplug it" within seconds', /not responding/.test(d.st) && d.ms < 8000 && /not responding/.test(d.port), d);
  await fake({ stall: false });
  await loadRam();
  check('serial: ... and the port stays refused until it is unplugged or chosen again', /not responding/.test(await status()));
  await ev(async () => { await spin2download.serial.forget(); __fakeP2.granted = true; });   // (as the 'disconnect' event does)
  await fake({ stall: false });
  // (the fake's writable from the stalled open is still locked: a real unplug drops it; reopen the pretend port)
  await ev(() => { __fakeP2.port.isOpen = false; __fakeP2.port.writable = null; });
  await loadRam();
  check('serial: after the unplug a load works again', /loaded into RAM/.test(await status()), await status());

  // 6. reset lines that can't be set are reported as such, not as "no P2"
  await fake({ sigFail: true });
  await loadRam();
  check('serial: a port whose DTR can\'t be set says so (not "no Propeller 2 answered")', /Could not pulse DTR/.test(await status()), await status());
  await fake({ sigFail: false });

  // 7. DEBUG_BAUD: a rate no adapter makes is refused before the load; a rate below 2M is used for the load itself
  await debugOn(true);
  await ev(p => editor.setText(p), dbg('5_000_000')); await waitIdle();
  let opens = (await ev(() => __fakeP2.opens.length));
  await loadRam();
  d = { st: await status(), opened: (await ev(() => __fakeP2.opens.length)) - opens };
  check('serial: DEBUG_BAUD = 5_000_000 is refused before anything is sent, with the valid rates listed', /not a rate USB serial adapters make exactly/.test(d.st) && /6_000_000/.test(d.st) && d.opened === 0, d);
  await ev(() => spin2download.serial.close());
  await ev(p => editor.setText(p), dbg('921_600')); await waitIdle();
  opens = (await ev(() => __fakeP2.opens.length));
  await loadRam();
  d = { st: await status(), opens: (await ev(() => __fakeP2.opens.slice())).slice(opens), baud: await ev(() => spin2download.serial.baud) };
  check('serial: a DEBUG program at 921_600 is loaded at 921_600 and the port is not reopened after the load', /loaded into RAM/.test(d.st) && d.opens.length === 1 && d.opens[0] === 921600 && d.baud === 921600, d);
  await ev(() => spin2download.stop());
  await ev(p => editor.setText(p), dbg('3_000_000')); await waitIdle();
  opens = (await ev(() => __fakeP2.opens.length));
  await loadRam();
  d = { st: await status(), opens: (await ev(() => __fakeP2.opens.slice())).slice(opens) };
  check('serial: a DEBUG program at 3_000_000 loads at 2M, then listens at 3M', /loaded into RAM/.test(d.st) && d.opens[0] === 2000000 && d.opens[d.opens.length - 1] === 3000000, d);
  // 7b. zero bytes from the P2's floating TX pin at the reset look like a debugger breakpoint message: they must not
  // arm the debugger link (it would swallow the new program's DEBUG text and send its replies into the download)
  await ev(() => spin2download.stop());
  await ev(p => editor.setText(p), dbg('')); await waitIdle();
  await fake({ resetZeros: true });
  for (let k = 0; k < 2; k++) {
    await ev(() => { document.getElementById('term-out').textContent = ''; });
    await loadRam();
    await page.waitForTimeout(100);
    d = { st: await status(), term: (await term()).slice(-120), ram: await ev(() => !!__fakeP2.ram) };
    check(`serial: zero bytes from the reset don't arm the debugger: a DEBUG load (${k ? 'again, without Stop' : 'first'}) shows the program's output`, /loaded into RAM/.test(d.st) && /Hello from the P2/.test(d.term), d);
  }
  await ev(() => { document.getElementById('term-out').textContent = ''; });
  await page.evaluate(() => document.getElementById('term-reset').click()); await page.waitForTimeout(100);
  await ev(() => __fakeP2.port.isOpen && spin2download.serial.isOpen);
  check('serial: ... nor the terminal\'s Reset (no debugger window opens, nothing is sent back)', !(await ev(() => document.querySelector('.dbg-win, .p2dbg-win'))), await term());
  await fake({ resetZeros: false });
  await ev(() => spin2download.stop());
  await ev(p => editor.setText(p), dbg('3_000_000')); await waitIdle();
  // 7c. Load RAM while a cog is held at a breakpoint (Chip, v138: "Load RAM fails ... I have to hit STOP"): the
  // debugger's repeating exchange must neither reopen the Debugger window during the load nor answer into it
  await ev(() => spin2download.stop());
  await ev(p => editor.setText(p), dbg(''));  await waitIdle();
  await loadRam();
  await ev(() => __fakeP2.startBreak());
  await page.waitForTimeout(150);
  const opened = await ev(() => !!document.querySelector('canvas.dbg-debugger'));
  await fake({ linkWrites: 0 });
  await loadRam();
  await page.waitForTimeout(100);
  d = { opened, st: await status(), linkWrites: await ev(() => __fakeP2.linkWrites), win: await ev(() => !!document.querySelector('canvas.dbg-debugger')) };
  check('serial: Load RAM with a cog held at a breakpoint: the Debugger window was open, the load succeeds, nothing of the debugger is written into it, and the window stays closed', d.opened && /loaded into RAM/.test(d.st) && d.linkWrites === 0 && !d.win, d);
  await ev(() => spin2download.stop());
  await ev(p => editor.setText(p), dbg('3_000_000')); await waitIdle();
  // 7d. a board whose reset is wired to RTS (Chip, v139: "I still have to hit STOP before Load RAM works again"): a
  // load that reuses the port a DEBUG program left open must reset the P2 by its own pulse, not by a port open
  await ev(() => spin2download.stop());
  await fake({ resetOn: 'rts', openRaises: true });
  await ev(p => editor.setText(p), dbg('')); await waitIdle();
  await loadRam();
  d = { first: await status(), open: await ev(() => spin2download.serial.isOpen), resets: await ev(() => __fakeP2.resets) };
  await loadRam();
  d.second = await status(); d.resets2 = await ev(() => __fakeP2.resets);
  check('serial: reset on RTS: a second Load RAM on the port the DEBUG program kept open works without Stop (DTR and RTS pulsed together)', /loaded into RAM/.test(d.first) && d.open && /loaded into RAM/.test(d.second) && d.resets2 > d.resets, d);
  await ev(() => spin2download.stop());
  await fake({ resetOn: 'dtr', openRaises: false });
  await ev(p => editor.setText(p), dbg('3_000_000')); await waitIdle();
  // 8. Stop with reset lines that fail: said, not swallowed
  await fake({ sigFail: true });
  await ev(() => spin2download.stop());
  check('serial: Stop whose reset fails says so (the P2 is still running)', /Could not pulse DTR/.test(await status()) && /not stopped/.test(await term()), await status());
  await fake({ sigFail: false });
  await debugOn(false);
  check('serial: no page errors', !errs.length, errs);
  await page.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright');
  const root = path.join(__dirname, '..');
  const DIST = 'file://' + path.join(root, 'dist', process.env.SPIN2_DIST || 'p2-bench.html');
  const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  let pass = 0, fail = 0;
  const check = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 400)); } else pass++; };
  try { await module.exports(ctx, DIST, check); } catch (e) { console.log(e); fail++; }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
