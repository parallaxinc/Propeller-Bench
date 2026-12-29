// v201: the assistant OPERATES the person's visible simulator and reads it back (live_p2's new actions): stepping and
// breakpoints, windows, the terminal, the breadboard's knobs and buttons, the Scope, decoders, the board's chips and
// the card's files - and the P2 Knowledge Base is in the page itself (the standalone file searches its whole text).
// No call to Claude: the tool is called as Claude would call it. Called from run.js; also alone.
const path = require('path');
module.exports = async function assistantLiveChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2 && window.spin2project && window.spin2assistant);
  const live = (action, a) => pg.evaluate(([action, a]) => spin2assistant._tool('live_p2', { action, ...(a || {}) }), [action, a || {}]);
  const tool = (name, a) => pg.evaluate(([n, a]) => spin2assistant._tool(n, a), [name, a || {}]);
  const open = (name, text) => pg.evaluate(([n, t]) => spin2project.openFile({ name: n }, new TextEncoder().encode(t), { asTop: true }), [name, text]);
  // ── the knowledge base in the page ──
  const kb = await tool('kb_search', { query: 'rdlong', max: 3 }), wx = await tool('kb_read', { path: 'language/pasm2/waitxmt.yaml', chars: 30000 }), mode = await pg.evaluate(() => spin2assistant.kbMode);
  check('assistant: the P2 Knowledge Base is in the page itself - a standalone file (no network) searches its whole text: "rdlong" finds RDLONG\'s page first, with a snippet, and WAITXMT\'s page comes with what the chip showed',
    mode === 'packed' && kb.results && kb.results[0].path === 'language/pasm2/rdlong.yaml' && kb.results[0].snippet.length > 50 && /measured_on_silicon:/.test(wx.text || ''), { mode, kb: kb.results && kb.results.map(r => r.path), e: kb.error });
  // ── a P2 program with a breadboard, run on the visible Virtual P2 ──
  const P2SRC = 'CON _clkfreq = 20_000_000\n{ breadboard\npot P0 10k 50%\nr P8 a 220\nled a GND red\nbutton P9 3V3\nr P9 GND 10k\n}\nPUB go() | i\n  repeat\n    pintoggle(8)\n    i++\n    waitms(1)\n';
  await open('live.spin2', P2SRC);
  const notRunning = await live('breadboard'), st0 = await live('start');
  await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.seconds > 0.05, null, { timeout: 30000 });
  const bb0 = await live('breadboard'), setp = await live('part', { id: 'POT1', pos: 0.25 }), press = await live('part', { id: 'BTN1', pressed: true });
  await pg.waitForTimeout(400);
  const bb1 = await live('breadboard'), nopart = await live('part', { id: 'XYZ', pos: 0.5 });
  check('assistant, the visible Virtual P2: "breadboard" reads the person\'s circuit (the pot at 50%: 1.65 V on P0; the button open: P9 low); "part" turns the pot to 25% and presses the button, and the circuit follows (0.83 V, P9 at 3.3 V); a part that is not there is named with the ones that are; before a run it says to start one',
    /no breadboard/.test(notRunning.error || '') && st0.started && Math.abs(bb0.nodes.P0 - 1.65) < 0.02 && bb0.nodes.P9 < 0.1 && setp.set === 'POT1' && press.set === 'BTN1' && Math.abs(bb1.nodes.P0 - 0.825) < 0.02 && bb1.nodes.P9 > 3.2 && /no part XYZ/.test(nopart.error || '') && nopart.parts.length >= 4, { bb0: bb0.nodes, bb1: bb1.nodes, nopart });
  const ss = await live('scope_set', { channels: ['P8', 'a'], time_div: 0.0005, volts_div: 1, trigger: { channel: 1, edge: 'rising', level: 1.65 }, mode: 'normal' });
  let sc = null; for (let i = 0; i < 40; i++) { await pg.waitForTimeout(150); sc = await live('scope'); if (sc && sc.triggered && sc.period_seconds) break; }
  const scOpen = await pg.evaluate(() => { const r = document.querySelector('.sc-row[data-i="0"]'); return !!r && r.offsetParent !== null; });
  check('assistant, the visible Virtual P2: "scope_set" opens the person\'s Scope on P8 and the node "a", 500 us/div, triggered on P8\'s rise; "scope" reads the capture back - P8 from 0 to 3.3 V, a period of about 2 ms (the program toggles every millisecond), the LED\'s node in between',
    ss.set && scOpen && sc && sc.triggered && Math.abs(sc.period_seconds - 0.002) < 0.0003 && sc.channels.length === 2 && sc.channels[0].what === 'P8' && sc.channels[0].lowest < 0.2 && sc.channels[0].highest > 3.0 && sc.channels[1].what === 'a' && sc.channels[1].highest > 1.2 && sc.channels[1].highest < 2.6, { ss: ss.error, sc, scOpen });
  // stepping, the debugger, breakpoints, windows
  const pz = await live('pause'); await pg.waitForFunction(() => spin2vp2.state && !spin2vp2.state.running, null, { timeout: 5000 });
  const d0 = await live('debugger'), s1 = await live('step', { kind: 'into' }), s2 = await live('step', { clocks: 200 }), s3 = await live('step', { kind: 'back' });
  const bp = await live('breakpoints', { lines: [11, 12] }), bpl = await live('breakpoints'), bp0 = await live('breakpoints', { lines: [] });
  const w1 = await live('open', { window: 'memory' }), w2 = await live('open', { window: 'nonsense' }), memOpen = await pg.evaluate(() => !!document.querySelector('.sy-win, [class*="sy-"]'));
  check('assistant, the visible Virtual P2: paused, "debugger" says where cog 0 is (the file and line); "step" runs one line, then exactly 200 clocks; asked to step back it says that is gone (v259); "breakpoints" sets lines 11 and 12 in the editor, lists them and clears them; "open" puts the Memory window up, and an unknown window gets the list',
    /live\.spin2 line \d+/.test(d0.at || '') && d0.cog === 0 && s1.moved && /line \d+/.test(s1.at || '') && s2.moved && s2.seconds > s1.seconds && /no step back/.test(s3.error || '') && JSON.stringify(bp.lines) === '[11,12]' && JSON.stringify(bpl.lines) === '[11,12]' && bp0.lines.length === 0 && w1.open && memOpen && /no such window/.test(w2.error || '') && w2.windows.includes('scope'), { d0, s1, s2, s3, bp, w1, w2 });
  // the board: chips, the card's files, the flash
  const b0 = await live('board'), b1 = await live('board', { psram: 2, flash: true, sd: true, boot: 'flash' }), put = await live('card_put', { files: [{ path: 'NOTE.TXT', text: 'from the assistant' }] }), cf = await live('card_files'), cr = await live('card_read', { path: 'NOTE.TXT' }), cn = await live('card_read', { path: 'NO.TXT' });
  const rs = await live('restart'); await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.seconds > 0.02, null, { timeout: 30000 });
  const fl = await live('flash_read', { addr: 0, len: 8 }), ctxNow = await pg.evaluate(() => spin2assistant._context()), b2 = await live('board', { psram: 0, flash: false, sd: false, boot: 'serial60' });
  check('assistant, the visible Virtual P2: "board" tells what is fitted, then fits two PSRAMs, the flash and a card and sets the boot pulls for the flash; "card_put" adds a file to the person\'s card, "card_files" lists it and "card_read" reads it back (a missing one says so); "restart" runs with the new board; "flash_read" reads the simulated flash; the context line names the board',
    /Their Virtual P2 board/.test(b0.fitted) && /2 PSRAM/.test(b1.fitted) && /the flash/.test(b1.fitted) && /an SD card/.test(b1.fitted) && b1.bootMode === 'flash' && put.put[0] === 'NOTE.TXT' && cf.files.some(f => /NOTE\.TXT$/i.test(f.path) && f.size === 18) && cr.text === 'from the assistant' && /no such file/.test(cn.error || '')
    && rs.restarted && typeof fl.hex === 'string' && /2 PSRAM, the flash, an SD card/.test(ctxNow) && /no PSRAM, flash or SD card/.test(b2.fitted), { b0, b1, put, cf, cr, cn, fl, ctx: ctxNow.slice(0, 200) });
  // the terminal: a program that answers what is typed on P63
  const ECHO = 'CON _clkfreq = 20_000_000\nPUB go() | c\n  pinstart(63, P_ASYNC_RX, ((clkfreq / 115_200) << 16) | 7, 0)\n  pinstart(62, P_ASYNC_TX | P_OE, ((clkfreq / 115_200) << 16) | 7, 0)\n  repeat\n    repeat until pinread(63)\n    c := rdpin(63) >> 24\n    wypin(62, c + 1)\n';
  await open('echo.spin2', ECHO); await live('start'); await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.seconds > 0.05, null, { timeout: 30000 });
  await pg.evaluate(() => { const b = document.getElementById('vp2-baud'); if (b) { b.value = '115200'; b.dispatchEvent(new Event('change')); } });
  const ty = await live('type', { text: 'HAL' }); await pg.waitForTimeout(600); const out = await live('debug_output');
  check('assistant, the visible Virtual P2: "type" types into the person\'s Terminal (on P63, as a real 8N1 waveform at its baud) - a program that answers each character with the next one sends "IBM" for "HAL", read back with "debug_output"',
    /3 characters on P63/.test(ty.typed || '') && /IBM/.test(out.text || ''), { ty, out: (out.text || '').slice(-60) });
  await live('stop');
  // ── a P1 program on the visible Virtual P1 ──
  const P1SRC = 'CON _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\n{ breadboard\nr P16 a 220\nled a GND red\nbutton P0 3V3\nr P0 GND 10k\n}\nPUB go\n  dira[16] := 1\n  repeat\n    outa[16] := ina[0]\n';
  await open('live.spin', P1SRC); await live('start'); await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.chip === 'p1' && spin2vp2.state.seconds > 0.02, null, { timeout: 30000 });
  // (v258-pre21: the P2 section above left its BTN1 pressed, and a live setting is kept for the next run - on the P1 too since
  // pre18: let go of it first, so the P1 program starts with the button up)
  await live('part', { id: 'BTN1', pressed: false }); await pg.waitForTimeout(300);
  const q0 = await live('breadboard'); await live('part', { id: 'BTN1', pressed: true }); await pg.waitForTimeout(500); const q1 = await live('breadboard');
  const led = b => b.parts.find(p => p.kind === 'led').avgCurrent_mA, no = await live('board', { psram: 1 }), ee = await live('eeprom_read', { addr: 0, len: 4 });
  await live('pause'); await pg.waitForFunction(() => spin2vp2.state && !spin2vp2.state.running, null, { timeout: 5000 });
  const pd = await live('debugger'), ps = await live('step', { kind: 'into' }), w3 = await live('open', { window: 'smart_pin' });
  await live('stop');
  check('assistant, the visible Virtual P1: the same hands on a .spin program - "part" presses the breadboard\'s button and the LED the program copies it to lights (0 mA, then some); "debugger" and "step" go by Spin statement; "eeprom_read" reads the board\'s EEPROM; the board\'s chips and the P2\'s windows are refused as the P2\'s',
    led(q0) < 0.01 && led(q1) > 1 && q1.nodes.P0 > 3.2 && /live\.spin line \d+/.test(pd.at || '') && ps.moved && typeof ee.hex === 'string' && /for a P2 program/.test(no.error || '') && /not there for this chip/.test(w3.error || '') && !errs.length, { l0: led(q0), l1: led(q1), pd, ps, ee, no, w3, errs });
  const sys = await pg.evaluate(async () => { const A = spin2assistant, p1 = await A._system(); spin2project.openFile({ name: 'q.spin2' }, new TextEncoder().encode('PUB go()\n  repeat\n'), { asTop: true }); return { p1, p2: await A._system() }; });
  check('assistant: both prompts say live_p2 is its hands on the person\'s visible run (use it, do not only describe; a real board is never touched), and each chip\'s guide lists what it can do there',
    /live_p2 is your hands on the person's VISIBLE Virtual P1/.test(sys.p1) && /Your hands on THEIR Virtual P1/.test(sys.p1) && /live_p2 is your hands on the person's VISIBLE Virtual P2/.test(sys.p2) && /Your hands on THEIR Virtual P2/.test(sys.p2) && /It never touches a real board/.test(sys.p2), { p1: sys.p1.length, p2: sys.p2.length });
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1500, height: 950 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2600))); };
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } catch (e) { console.log(e); bad++; } finally { await b.close(); }
  console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
