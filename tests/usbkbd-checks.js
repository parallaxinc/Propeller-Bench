// A USB keyboard on a pin pair (v258-pre3; RossH: Catalina's VGA HMI reads one). tests/usbkbd/host.spin2 is a small
// low-speed host on P16 / P17: it waits for something plugged in, resets the bus, reads the first 8 bytes of the device
// descriptor at address 0, gives address 1, reads the device / configuration / string / report descriptors, configures,
// sets the idle rate and the LEDs, asks for something a low-speed device has not (STALL), then polls endpoint 1 each
// millisecond. The keyboard model (src/p2sim.js setUsbKbd / uk...) answers through the USB smart pins' own logic.
// Called from run.js; also alone: node tests/usbkbd-checks.js
const path = require('path'), fs = require('fs');
module.exports = async function usbkbdChecks(ctx, DIST, check) {
  const { compile, P2Sim } = require('./simrun.js');
  const src = fs.readFileSync(path.join(__dirname, 'usbkbd', 'host.spin2'), 'latin1'), bin = (await compile(src)).binary, R = 0x7F000;
  const U = P2Sim.UK;
  check('usb keyboard: the two checksums give the known values (a token to address 0, endpoint 0 has CRC5 $02; the SETUP data of GET_DESCRIPTOR device, 64 bytes, has CRC16 $94DD), and the report descriptor is the boot keyboard\'s 63 bytes',
    U.crc5(0) === 2 && U.crc16([0x80, 6, 0, 1, 0, 0, 0x40, 0], 0, 8) === 0x94DD && U.REPORT_DESC.length === 63, [U.crc5(0), U.crc16([0x80, 6, 0, 1, 0, 0, 0x40, 0], 0, 8).toString(16)]);
  const mk = (pin, want, leds, idle) => { const p = new P2Sim(); p.load(bin); if (pin !== null) p.setUsbKbd(pin); p.wrL(R - 4, want); p.wrL(R - 8, leds); p.wrL(R - 12, idle); return p; };
  // run until the program says it is done (or ms of the test's own time); each(p) is called between slices
  const runOn = (p, each, ms = 40000) => { const t0 = Date.now(); while (p.rdL(R + 60) !== 0x600D && Date.now() - t0 < ms) { p.run(p.now + 2e5); if (each) each(p); } return p; };
  const L = (p, o) => p.rdL(R + o) | 0, by = (p, a, n) => Array.from({ length: n }, (_, i) => p.rdB(a + i)), hex = a => a.map(x => x.toString(16).padStart(2, '0')).join(' ');
  {
    let typed = false;
    const p = runOn(mk(16, 4, 2, 0), q => { if (!typed && q.uk.cfg && L(q, 48)) { typed = true; q.ukType('aB'); } });
    const s = p.ukState(), dev = by(p, R + 0x50, 18), cfg = by(p, R + 0x70, 34), str = by(p, R + 0xA0, 42);
    check('usb keyboard: plugged in, the host sees J at low speed (D- pulled high through 1.5 k against its 15 k pull-downs), before and after its bus reset; the keyboard counted one reset',
      (L(p, 0) & 7) === 1 && (L(p, 4) & 7) === 1 && s.resets === 1, [L(p, 0), L(p, 4), s.resets]);
    check('usb keyboard: enumeration - 8 bytes of the device descriptor at address 0, SET_ADDRESS 1, then at address 1 the whole device descriptor (USB 1.1, 8-byte endpoint 0, one configuration) and the 34-byte configuration (one HID boot-keyboard interface, an interrupt IN endpoint 1 of 8 bytes each 10 ms)',
      L(p, 8) === 8 && hex(by(p, R + 0x40, 8)) === '12 01 10 01 00 00 00 08' && L(p, 12) === 0 && s.address === 1 && L(p, 16) === 18 && dev[7] === 8 && dev[17] === 1 &&
      L(p, 20) === 34 && cfg[2] === 34 && cfg[14] === 3 && cfg[15] === 1 && cfg[16] === 1 && hex(cfg.slice(27)) === '07 05 81 03 08 00 0a', [L(p, 8), L(p, 12), L(p, 16), L(p, 20), hex(dev), hex(cfg)]);
    check('usb keyboard: a string descriptor comes in six packets ("Virtual USB Keyboard", 42 bytes: a transfer that ends on a short packet), the 63-byte report descriptor in eight (it ends on a short one too)',
      L(p, 24) === 42 && String.fromCharCode(...str.slice(2).filter((_, i) => !(i & 1))) === 'Virtual USB Keyboard' && L(p, 32) === 63 && hex(by(p, R + 0x200, 63)) === hex(U.REPORT_DESC), [L(p, 24), L(p, 32)]);
    check('usb keyboard: SET_CONFIGURATION, SET_IDLE 0, SET_REPORT with one byte (the LEDs: Caps Lock lit), GET_PROTOCOL = 1 (report); a request it has no answer for (a device qualifier) is refused with STALL',
      L(p, 28) === 0 && s.configured && L(p, 36) === 0 && s.idleMs === 0 && L(p, 40) === 1 && s.leds === 2 && L(p, 44) === -9 && L(p, 48) === 1 && p.rdB(R + 0xF0) === 1 && s.log.some(e => /STALL/.test(e.text)) && s.log.some(e => e.text === 'LEDs: Caps'),
      [L(p, 28), L(p, 36), L(p, 40), L(p, 44), L(p, 48), s.leds]);
    check('usb keyboard: typing "aB" gives four reports on endpoint 1 in order - a down, all up, Shift down, Shift + b down - with DATA0 / DATA1 in turn, each with a good CRC16; polls with nothing new get NAK; nothing else came and the keyboard noted no trouble',
      L(p, 52) === 4 && hex(by(p, R + 0x300, 32)) === '00 00 04 00 00 00 00 00 00 00 00 00 00 00 00 00 02 00 00 00 00 00 00 00 02 00 05 00 00 00 00 00' &&
      hex(by(p, R + 0x2C0, 4)) === 'c3 4b c3 4b' && L(p, 56) > 0 && L(p, 72) === 0 && !s.notes.length, [L(p, 52), hex(by(p, R + 0x300, 32)), hex(by(p, R + 0x2C0, 4)), L(p, 56), L(p, 72), s.notes]);
  }
  {
    // seven keys held: the six slots say ErrorRollOver (1); modifiers still true
    let done = false;
    const p = runOn(mk(16, 8, 0, 0), q => { if (!done && q.uk.cfg && L(q, 48)) { done = true; q.ukKey(0xE0, true); for (let u = 4; u <= 10; u++) q.ukKey(u, true); } });
    check('usb keyboard: Ctrl and seven keys held - the seventh report has six keys, the eighth says ErrorRollOver in every slot with Ctrl still set (HID boot keyboard)',
      L(p, 52) === 8 && hex(by(p, R + 0x300 + 48, 16)) === '01 00 04 05 06 07 08 09 01 00 01 01 01 01 01 01', hex(by(p, R + 0x300 + 48, 16)));
  }
  {
    // an idle rate of 4 ms: the report comes again each 4 ms with nothing pressed
    const p = runOn(mk(16, 3, 0, 1));
    const s = p.ukState();
    check('usb keyboard: with SET_IDLE 4 ms and no key touched the (empty) report is sent again each 4 ms - three of them, NAKs between',
      L(p, 52) === 3 && by(p, R + 0x300, 24).every(x => x === 0) && L(p, 56) >= 6 && L(p, 56) <= 12 && s.idleMs === 4, [L(p, 52), L(p, 56), s.idleMs]);
  }
  {
    // plugged in only after 3 ms; unplugged again once configured: the lines fall back to SE0 and it has forgotten its address
    let st = 0, sawNone = false;
    const p = mk(16, 1, 0, 0); p.ukPlug(false, 0);
    const before = () => p.rdL(R) | 0;
    runOn(p, q => {
      if (st === 0 && q.now > 540000) { st = 1; sawNone = before() === 0; q.ukPlug(true); }
      if (st === 1 && q.uk.cfg && L(q, 48)) { st = 2; q.ukType('z'); }
    });
    const ok1 = sawNone && L(p, 52) === 1 && p.rdB(R + 0x302) === 0x1D;
    p.ukPlug(false); p.run(p.now + 2e5);
    const lv = p.usbResult(16, Math.floor(p.now)).v & 7, s = p.ukState();
    check('usb keyboard: not plugged in, the host waits (both lines low); plugged in 3 ms later it is found, set up and read ("z"); unplugged, the lines read SE0 and the keyboard has lost its address and configuration',
      ok1 && lv === 4 && s.address === 0 && !s.configured && !s.plugged, [sawNone, L(p, 52), p.rdB(R + 0x302), lv, s.address]);
  }
  {
    const p = runOn(mk(null, 1, 0, 0), null, 1500), q = runOn(mk(8, 1, 0, 0), null, 1500);
    check('usb keyboard: with no keyboard, or one on another pin pair (P8 / P9), the host on P16 / P17 finds nothing', L(p, 0) === 0 && L(q, 0) === 0 && p.ukState() === null && q.ukState().setups === 0, [L(p, 0), L(q, 0)]);
  }
  // the demo program (demos/usb/USB_Keyboard_Demo.spin2: in the release zip): what is typed comes out of its serial line
  const demo = fs.readFileSync(path.join(__dirname, '..', 'demos', 'usb', 'USB_Keyboard_Demo.spin2'), 'latin1');
  {
    const p = new P2Sim(); p.load((await compile(demo)).binary); p.setUsbKbd(16); let out = '', st = 0; p.onSerial = (pin, b) => { if (pin === 62) out += String.fromCharCode(b); };
    const t0 = Date.now();
    while (Date.now() - t0 < 40000 && st < 2) { p.run(p.now + 2e5);
      if (st === 0 && /Ready/.test(out)) { st = 1; p.ukType('Hello, P2!\n'); p.ukKey(0x39, true); p.ukKey(0x39, false); p.ukType('caps\n'); p.ukKey(0x3A, true); p.ukKey(0x3A, false); }
      if (st === 1 && /<key \$3A>/.test(out)) st = 2; }
    check('usb keyboard, the demo: it names the device ("Virtual USB Keyboard", 1209:0001), prints what is typed with Shift and the punctuation right, Caps Lock makes capitals and lights its lamp beside Num Lock (the program sets them), and a key it has no letter for is said by its number',
      /vendor \$1209, product \$0001 - Virtual USB Keyboard\r\nReady\. Type on it:\r\nHello, P2!\r\nCAPS\r\n<key \$3A>/.test(out) && p.ukState().leds === 3 && !p.ukState().notes.length, [out, p.ukState().leds]);
  }
  // an AI's own run: the board's keyboard, text typed once the program has configured it, more typed later, its state read
  {
    const os = require('os'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-uk-')), bench = require(path.join(__dirname, '..', 'tools', 'bench-headless.js')).create({ dir });
    const r = await bench.tool('test_program', { chip: 'p2', source: demo, clocks: 60e6, board: { usb_keyboard: 16, usb_type: 'Hi 5!\n' } });
    const m = await bench.tool('continue_run', { clocks: 20e6, usb_type: 'more' }), k = await bench.tool('inspect_run', { what: 'usb_keyboard' });
    await bench.tool('test_program', { chip: 'p2', source: demo, clocks: 2e6 }); const none = await bench.tool('inspect_run', { what: 'usb_keyboard' });
    const u = r && r.board && r.board.usb_keyboard;
    check('usb keyboard, an AI\'s tools: test_program board { usb_keyboard: 16, usb_type } fits it and types the text once the program has set it up (it comes back in the program\'s output; the summary\'s board says address 1, configured, the Num lamp, what was asked); continue_run usb_type types more; inspect_run usb_keyboard gives its state; a run without one says how to ask',
      r && /Ready\. Type on it:\nHi 5!\n/.test(r.debugOutput || '') && u && u.address === 1 && u.configured && u.leds === 1 && u.requests.includes('SET_CONFIGURATION 1') && /Hi 5!\nmore/.test(m.debugOutput || '') && k.configured && k.reports > u.reportsSent && /board \{ usb_keyboard: 16 \}/.test(none.error || ''),
      [r && (r.debugOutput || r.error), u, m && m.debugOutput, k && k.reports, none]);
  }
  if (!ctx) return;
  // the page: Chips…'s USB line, the run, the USB keyboard window, keys pressed as a person's
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); localStorage.removeItem('spin2.usbkbd'); } catch {} });
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2);
  const e = (fn, arg) => pg.evaluate(fn, arg), view = () => e(() => spin2sys.view('usbkbd')), term = () => e(() => (spin2vp2.serialText || '').replace(/[\x00-\x08\x0b-\x1f]/g, ''));
  const until = async (fn, ms = 20000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t0 > ms) return v; await pg.waitForTimeout(150); } };
  await e(x => { editor.setText(x); const d = document.getElementById('bp-debug'); if (d && d.checked) d.click(); }, demo);
  await e(() => document.getElementById('vp2-usbkbd').click()); await pg.waitForTimeout(400);
  const w0 = await e(() => document.querySelector('.sy-usbkbd').innerText);
  await e(() => { const s = document.getElementById('vp2-usbk'); s.value = '16'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  const lab = await e(() => [document.getElementById('vp2-chips').textContent, localStorage.getItem('spin2.usbkbd'), document.getElementById('vp2-usbk').options.length]);
  check('usb keyboard, the page: the window before a run says to run a program; Chips…\'s USB line offers none and the 29 pin pairs P0 / P1 .. P56 / P57, the choice shows on the Chips button and is kept',
    /Run a program/.test(w0) && lab[0] === 'Chips: USB keyboard P16' && lab[1] === '16' && lab[2] === 30, [w0.slice(0, 120), lab]);
  await e(() => document.getElementById('vp2-run').click());
  const set = await until(async () => { const v = await view(); return v && v.configured && v.leds === 1 ? v : null; });
  const w1 = await e(() => document.querySelector('.sy-usbkbd').innerText);
  check('usb keyboard, the page: the demo run finds it - the window says its pins, low speed, set up at address 1, the Num lamp lit by the program, and lists what the host asked, newest first',
    !!set && set.address === 1 && set.leds === 1 && /D- P16 · D\+ P17 · low speed · set up · address 1/.test(w1) && /SET_CONFIGURATION 1[\s\S]*GET_DESCRIPTOR device[\s\S]*bus reset/.test(w1) && await e(() => document.querySelector('.sy-usbkbd .uk-led.on').textContent) === 'Num', [set && set.address, w1.slice(0, 400)]);
  // typed as a person types: the box clicked, the keys pressed on the keyboard
  await until(async () => /Ready/.test(await term()));
  await pg.click('.sy-usbkbd .uk-type');
  await pg.keyboard.down('ShiftLeft'); await pg.keyboard.down('KeyH');
  const held = await until(async () => { const v = await view(); return v && v.held.length === 1 && v.modifiers === 2 ? await e(() => document.querySelector('.sy-usbkbd .ps-modes').innerText) : null; });
  await pg.keyboard.up('KeyH'); await pg.keyboard.up('ShiftLeft');
  for (const k of ['KeyI', 'Comma', 'Space', 'Digit2', 'Enter']) { await pg.keyboard.press(k); await pg.waitForTimeout(60); }
  const typed = await until(async () => /Hi, 2\n/.test(await term()) && await term());
  check('usb keyboard, the page: with the box clicked, keys pressed on the PC\'s keyboard go to it - Shift + H held shows as "Left Shift + H" in the window, and "Hi, 2" and Enter come out in the program\'s Terminal text',
    /held: Left Shift \+ H/.test(held || '') && /Ready\. Type on it:\nHi, 2\n/.test(typed || ''), [held, (typed || await term()).slice(-80)]);
  await pg.keyboard.press('CapsLock');
  const caps = await until(async () => { const v = await view(); return v && v.leds === 3; });
  await pg.keyboard.down('KeyQ'); await until(async () => { const v = await view(); return v && v.held.length === 1; });
  await pg.mouse.click(5, 5);                                           // (the box loses the keyboard with Q still down)
  const let_go = await until(async () => { const v = await view(); return v && v.held.length === 0; });
  await pg.keyboard.up('KeyQ');
  const gotQ = await until(async () => /Q$/.test(await term()));      // (v258-pre21: waited for - one look straight after failed under load)
  check('usb keyboard, the page: Caps Lock pressed - the program lights the Caps lamp beside Num; a key still down when the box loses the keyboard is let go on the USB keyboard', !!caps && !!let_go && gotQ, [caps, let_go, (await term()).slice(-20)]);
  // (the window draws its lines anew several times a second: where the button is, is asked of the page)
  const bb = await e(() => { const r = document.querySelector('.sy-usbkbd .uk-plug').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await pg.mouse.click(bb.x, bb.y);
  const off = await until(async () => { const v = await view(); return v && v.plugged === false && v.address === 0 ? await e(() => document.querySelector('.sy-usbkbd').innerText) : null; });
  check('usb keyboard, the page: Unplug pulls it out (the window says unplugged, its address gone, the button now Plug in); nothing in the page threw', /unplugged/.test(off || '') && /Plug in/.test(off || '') && !errs.length, [(off || '').slice(0, 200), errs]);
  await pg.close();
};
if (require.main === module) (async () => {
  let bad = 0, n = 0;
  await module.exports(null, null, (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '  -> ' + JSON.stringify(got))); });
  console.log(bad ? bad + ' of ' + n + ' FAILED' : 'all ' + n + ' passed'); process.exit(bad ? 1 : 0);
})();
