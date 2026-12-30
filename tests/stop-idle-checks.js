// (v267-pre7) THE REAL SIDE'S Stop PUTS THE CHIP TO REST. Chip, 27 Dec 2026: "we should augment the Stop button to not just end debugging, but to download
// a program which runs the propeller in a loop in RCSLOW mode. It would be nice to be able to stop the chips, rather than keep some code running that might
// be moving motors, making noise, etc." His two idle programs of 30 Dec are what goes into RAM. Against tests/fake-p2.js, both chips. Called from run.js; also alone.
const path = require('path');
module.exports = async function stopIdleChecks(ctx, DIST, check) {
  const res = {};
  for (const [chip, name, blink, sim] of [['P2', 'si.spin2', 'CON _clkfreq = 20_000_000\nPUB main()\n  repeat\n    pintoggle(56)\n    waitms(100)\n', 'p2'], ['P1', 'si.spin', 'CON\n  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\nPUB main\n  dira[16]~~\n  repeat\n    !outa[16]\n    waitcnt(clkfreq / 4 + cnt)\n', 'p1']]) {
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.addInitScript({ path: path.join(__dirname, 'fake-p2.js') }); await page.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} });
    await page.goto(DIST); await page.waitForFunction(() => window.editor && window.spin2download && window.spin2project && window.PropellerBench);
    const ev = (fn, arg) => Promise.race([page.evaluate(fn, arg), new Promise(r => setTimeout(() => r({ timedOut: true }), 40000))]);
    if (chip === 'P1') await ev(() => Object.assign(__fakeP2, { chip: 'p1' }));
    // the idle program's bytes are what the app's own compiler makes of its source
    const made = await ev(async ([c, n]) => { const I = spin2download.idle; PropellerBench.open('idle_check' + (c === 'P1' ? '.spin' : '.spin2'), I.src[c], { top: true, replace: true }); await new Promise(r => setTimeout(r, 400)); const d = document.getElementById('bp-debug'); if (d && d.checked) d.click(); await spin2build.compile(); const L = spin2build.last; return { ok: !!(L && L.ok), same: !!(L && L.binary) && JSON.stringify([...L.binary]) === JSON.stringify([...I[c]()]), len: I[c]().length, clk: c === 'P1' ? [...I.P1().slice(0, 5)] : null }; }, [chip, name]);
    // its run on the private simulated chip: the slow clock, no cog running, no pin driven
    const run = await ev(() => PropellerBench.tool('test_program', { clocks: 40000, debug: false }));
    // (v267-pre8) READY WHENEVER A PORT IS CHOSEN: dimmed with none; with one chosen and NOTHING loaded from here, Stop puts the chip to rest by the page's kind
    const none = await ev(() => ({ dim: document.getElementById('tb-hwstop').disabled, tip: document.getElementById('tb-hwstop').title }));
    await ev(async () => { await spin2download.serial.ensurePort(true); spin2download.showPort(); });
    const chosen = await ev(() => ({ dim: document.getElementById('tb-hwstop').disabled, tip: document.getElementById('tb-hwstop').title, resets: __fakeP2.resets }));
    await ev(() => document.getElementById('tb-hwstop').click()); await page.waitForFunction(() => /stopped/.test(document.getElementById('bp-status').textContent), null, { timeout: 20000 }).catch(() => {});
    const cold = await ev(c => { const I = spin2download.idle[c](), ram = c === 'P1' ? (__fakeP2.p1.ram ? [...__fakeP2.p1.ram.slice(0, I.length)] : null) : (__fakeP2.ram ? [...__fakeP2.ram.slice(0, I.length)] : null); return { st: document.getElementById('bp-status').textContent, idleInRam: !!ram && JSON.stringify(ram) === JSON.stringify([...I]), open: spin2download.serial.isOpen, dim: document.getElementById('tb-hwstop').disabled }; }, chip);
    check(`Stop is ready whenever a serial port is chosen (${chip}): with none it is dimmed and its hover says to choose one; with one chosen and nothing loaded from here it is lit, and a press puts the chip to rest by the page's kind - the ${chip}'s idle program in its RAM, "${chip} stopped: idling in RCSLOW", the port let go - and it stays ready`,
      none.dim && /No serial port is chosen/.test(none.tip) && !chosen.dim && /put it to rest/.test(chosen.tip) && cold.idleInRam && new RegExp(chip + ' stopped: idling in RCSLOW').test(cold.st) && !cold.open && !cold.dim, { none, chosen, cold });
    // a program loaded and running; Stop: the idle program is in the chip's RAM, the port let go, the words say so
    await ev(async ([n, s]) => { PropellerBench.open(n, s, { top: true, replace: true }); await new Promise(r => setTimeout(r, 400)); await spin2download.loadRam(); }, [name, blink]);
    const before = await ev(() => ({ st: document.getElementById('bp-status').textContent, stop: !document.getElementById('tb-hwstop').disabled, tip: document.getElementById('tb-hwstop').title, resets: __fakeP2.resets }));
    await ev(() => spin2download.stop());
    const after = await ev(c => { const I = spin2download.idle[c](), ram = c === 'P1' ? (__fakeP2.p1.ram ? [...__fakeP2.p1.ram.slice(0, I.length)] : null) : (__fakeP2.ram ? [...__fakeP2.ram.slice(0, I.length)] : null);
      return { st: document.getElementById('bp-status').textContent, idleInRam: !!ram && JSON.stringify(ram) === JSON.stringify([...I]), open: spin2download.serial.isOpen, term: document.getElementById('term-out').textContent.slice(-80), resets: __fakeP2.resets, dim: document.getElementById('tb-hwstop').disabled, cmd: c === 'P1' ? __fakeP2.p1.command : null }; }, chip);
    // a chip that does not answer the loader: reset all the same, and the words say it boots what is stored
    await ev(async () => { await spin2download.loadRam(); }); await ev(() => Object.assign(__fakeP2, { mode: 'absent' })); await ev(() => spin2download.stop());
    const deaf = await ev(() => ({ st: document.getElementById('bp-status').textContent, open: spin2download.serial.isOpen, term: document.getElementById('term-out').textContent.slice(-60) }));
    res[chip] = { made, run: { freq: run.freq, cogs: (run.cogs || []).filter(c => c.running).length, pins: (run.pins || []).length, compiled: run.compiled }, before, after, deaf, errs };
    const stored = chip === 'P1' ? 'EEPROM' : 'flash';
    check(`Stop puts the real ${chip} to rest: the idle program the app carries is byte for byte what its compiler makes of the source (${made.len} bytes); run on the simulated chip it leaves the clock at about 20 kHz (RCSLOW), no cog running and no pin driven; with a program loaded and running, Stop resets the chip, loads the idle program into its RAM and lets the port go - the status says "idling in RCSLOW, every cog stopped (RAM only) ... the serial port released", the Terminal "stopped (${chip} idle)", and Stop stays ready (a port is chosen); its hover says the ${stored} is not touched`,
      made.ok && made.same && run.compiled && run.freq === 20000 && res[chip].run.cogs === 0 && res[chip].run.pins === 0 && before.stop && new RegExp('idle program into its RAM').test(before.tip) && new RegExp('The ' + stored + ' is not touched').test(before.tip)
        && after.idleInRam && !after.open && new RegExp(chip + ' stopped: idling in RCSLOW, every cog stopped \\(RAM only\\)').test(after.st) && /the serial port released/.test(after.st) && new RegExp('stopped \\(' + chip + ' idle\\)').test(after.term) && !after.dim && after.resets === before.resets + 1 && (chip === 'P2' || after.cmd === 1) && !errs.length, res[chip]);
    check(`Stop, a ${chip} that does not answer the loader: it is reset all the same and the port let go, and the status says it did not take the idle program and boots from its ${stored} again; the Terminal says "stopped (${chip} reset)"`,
      !deaf.open && new RegExp(chip + ' stopped: reset').test(deaf.st) && /did not take the idle program/.test(deaf.st) && new RegExp('boots from its ' + stored + ' again').test(deaf.st) && new RegExp('stopped \\(' + chip + ' reset\\)').test(deaf.term), deaf);
    await page.close(); }
};
