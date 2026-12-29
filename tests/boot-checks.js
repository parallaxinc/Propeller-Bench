// Booting through the P2's own boot ROM (v154): Load flash (the compiler's flash loader + the program, loaded as the ROM's
// serial load leaves it, which writes the program into the simulated W25Q128JV and runs it), then a power-on (coldBoot)
// that runs the ROM: P61's 10k pull-up says a flash is there; P59 none = 100 ms serial window then the flash, pull-down =
// the flash at once; no P61 pull-up = no flash boot. The SD card: _BOOT_P2.BIX / .BIY from FAT32. In the page: the board
// group's Load flash and Boot buttons, the Chips panel's P61 / P59 pulls, and the flash's and the card's contents kept
// across a page reload (IndexedDB).
// Called from run.js (last: it leaves the flash and the card with contents); also runs alone: node tests/boot-checks.js [--no-page]
const path = require('path');
module.exports = async function bootChecks(ctx, DIST, check) {
  const { compile, P2Sim } = require('./simrun.js');
  const rd = (b, i) => (b[i] | b[i + 1] << 8 | b[i + 2] << 16 | b[i + 3] << 24) >>> 0, wr = (b, i, v) => { b[i] = v; b[i + 1] = v >> 8; b[i + 2] = v >> 16; b[i + 3] = v >>> 24; };
  const flashImage = (binary, loader) => { const n = (binary.length + 3) & ~3, out = new Uint8Array(loader.length + n); out.set(loader); out.set(binary, loader.length); wr(out, 8, 0); wr(out, 4, 0); let sum = 0; for (let i = 0; i < out.length; i += 4) sum = (sum - rd(out, i)) >>> 0; wr(out, 4, sum); return out; };
  const r = await compile('CON _clkfreq = 200_000_000\nPUB go() | n\n  long[$7F03C] := $600D\n  repeat\n    n++\n    long[$7F040] := n\n');
  const until = (p, simMs) => { const t0 = Date.now(); while (p.rdL(0x7F03C) !== 0x600D && p.seconds() * 1e3 < simMs && Date.now() - t0 < 120000) p.run(p.now + 1e6); return p.rdL(0x7F03C) === 0x600D; };
  const mem = new P2Sim.PsMem(0, null);
  {
    const p = new P2Sim(); p.load(flashImage(r.binary, r.flashLoader)); p.setFlash('ideal', mem); p.setPulls({ 61: 1, 59: 2 });
    const ok = until(p, 200); p.devRun(p.fl, p.now);
    const cmds = new Set(p.fl.log.map(e => e.name));
    check('boot: Load flash - the flash loader (GETPTR gives the loaded length) programs the flash and runs the program', ok && cmds.has('PAGE PROGRAM') && mem.pages.size > 0, [...cmds]);
  }
  const boot = (pulls, simMs) => { const p = new P2Sim(); p.coldBoot(); p.setFlash('ideal', mem); p.setPulls(pulls); const ok = until(p, simMs); return { p, ok, ms: p.seconds() * 1e3 }; };
  {
    const a = boot({ 61: 1, 59: 2 }, 400);
    check('boot: power-on through the ROM, P61 pulled up, P59 no pull - the 100 ms serial window, then the flash', a.ok && a.ms > 100 && a.ms < 300, a.ms);
    const b = boot({ 61: 1, 59: -1 }, 200);
    check('boot: P61 pulled up, P59 pulled down - the flash at once (no serial window)', b.ok && b.ms < 60, b.ms);
    const c = boot({ 61: 2, 59: -1 }, 150);
    check('boot: no pull-up on P61 - the ROM does not boot from the flash', !c.ok && !c.p.fl.log.length, c.p.fl.log.length);
  }
  for (const [name, timing] of [['_BOOT_P2.BIX', 'ideal'], ['_BOOT_P2.BIY', 'real']]) {
    const card = P2Sim.sdCard(P2Sim.fatBuild([{ path: name, bytes: r.binary }]));
    const p = new P2Sim(); p.coldBoot(); p.setSd(timing, card); p.setPulls({ 61: 2, 60: 1, 59: 2 });
    const ok = until(p, 600); p.devRun(p.sd, p.now);
    check(`boot: SD card (${timing}) - the ROM reads FAT32 and boots ${name}; its fast init clock noted once`, ok && (p.sd.wcount.mhzInit | 0) === 1 && !p.sd.wcount.mhz, [ok, p.sd.wcount]);
  }
  // the serial line (v155): keystrokes as a real 8N1 waveform on P63 - the ROM's autobaud, its loader, the Monitor
  {
    const p = new P2Sim(); p.coldBoot(); p.setPulls({ 61: 2, 60: 2, 59: 2 });
    let out = ''; p.onSerial = (pin, b) => { out += String.fromCharCode(b); };
    const runTo = ms => { while (p.seconds() * 1e3 < ms) p.run(p.now + 2e4); };
    const send = (str, ms) => { out = ''; p.lineSend(63, Array.from(Buffer.from(str, 'latin1')), 115200); runTo(p.seconds() * 1e3 + ms); return out; };
    runTo(5);
    const a = send('> Prop_Chk 0 0 0 0\r', 30);
    check('boot: a serial line on P63 - the ROM autobauds from "> " (P63 X = 115200 at 20 MHz) and answers Prop_Chk with Prop_Ver G', /Prop_Ver G/.test(a) && (p.smart[63].x >>> 16) === 0xAD, [a, (p.smart[63].x >>> 0).toString(16)]);
    const m = send('> \x04', 30), d = send('01000: 12 34 56 78\r', 40) + send('01000-0100F\r', 60);
    check('boot: "> " Ctrl-D - the ROM Monitor (P2-MONITOR V1.3): bytes stored at 01000 and listed back', /P2-MONITOR V1\.3/.test(m) && /01000: 12 34 56 78  00/.test(d), [m, d]);
  }
  if (!ctx) return;
  // the page: Load flash, Boot, the pulls; then a reload keeps the flash
  const own = null;
  const pg = await (own || ctx).newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('crash', () => errs.push('CRASH')); pg.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await pg.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} });
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2);
  const e = (fn, arg) => pg.evaluate(fn, arg);
  const prog = 'CON _clkfreq = 200_000_000\nPUB go() | p\n  pinstart(62, P_ASYNC_TX | P_OE, (_clkfreq / 115_200) << 16 | 7, 0)\n  p := string("BOOTED", 13, 10)\n  repeat while byte[p]\n    wypin(62, byte[p++])\n    waitus(200)\n  repeat\n';
  const sel = (id, v) => e(([i, x]) => { const s = document.getElementById(i); if (s.type === 'checkbox') s.checked = x; else s.value = x; s.dispatchEvent(new Event('change')); }, [id, v]);
  const serialAfter = async (btn, ms) => {
    await e(b => document.getElementById(b).click(), btn);
    for (let i = 0; i < 20 && !(await e(() => document.getElementById('vp2-serial').hidden)); i++) await pg.waitForTimeout(100);   // (the new run's empty pane first)
    for (let i = 0; i < ms / 200; i++) { if (await e(() => { const x = document.getElementById('vp2-serial'); return !x.hidden && /BOOTED/.test(x.innerText); })) return true; await pg.waitForTimeout(200); }
    return false;
  };
  const status = () => e(() => document.getElementById('bp-status').innerText);
  await e(x => { editor.setText(x); const d = document.getElementById('bp-debug'); if (d.checked) d.click(); }, prog);
  await sel('vp2-fln', 'none');
  await e(() => document.getElementById('vp2-loadflash').click()); await pg.waitForTimeout(800);
  check('page: Load flash with no flash fitted says to fit one', /needs the flash fitted/.test(await status()), await status());
  await sel('vp2-fln', 'ideal'); await sel('vp2-sdn', 'none'); await sel('vp2-p61', 'up'); await sel('vp2-p59', 'down');
  check('page: Load flash writes the program into the flash and runs it', await serialAfter('vp2-loadflash', 30000));
  check('page: Boot (P61 pulled up, P59 pulled down) - the ROM boots the program from the flash', await serialAfter('vp2-boot', 30000),
    await e(() => [document.getElementById('vp2-status').innerText, document.getElementById('vp2-p59').value, document.getElementById('vp2-fln').value, JSON.stringify(localStorage).slice(0, 300), (document.querySelector('.sy-flash') || {}).innerText]));
  await sel('vp2-p61', 'none');
  const noBoot = await serialAfter('vp2-boot', 4000);
  check('page: Boot without the P61 pull-up does not boot from the flash (status says it waits for a serial load)', !noBoot && /serial load/.test(await status()), await status());
  await sel('vp2-p61', 'up');
  await pg.waitForTimeout(2500);   // (the worker saves the flash every 1.5 s)
  await pg.reload(); await pg.waitForFunction(() => window.editor && window.spin2vp2);
  await e(x => editor.setText(x), 'PUB go()\n  repeat\n');
  // (the chips and pulls set again: what is checked is the flash's contents, kept in IndexedDB - localStorage, which keeps
  // the settings, can be emptied by another page of run.js's shared browser context)
  await sel('vp2-sdn', 'none'); await sel('vp2-fln', 'ideal'); await sel('vp2-p61', 'up'); await sel('vp2-p59', 'down');
  check('page: after a reload the flash still holds the program - Boot runs it (its contents kept in IndexedDB)',
    await serialAfter('vp2-boot', 30000),
    await e(() => [document.getElementById('vp2-p59').value, document.getElementById('vp2-fln').value, document.getElementById('vp2-p61').value, document.getElementById('vp2-status').innerText, document.getElementById('vp2-serial').innerText, Object.keys(localStorage).map(k => k + ':' + String(localStorage.getItem(k)).length).join(' '), location.href.slice(-40)]));
  // the SD card: a _BOOT_P2.BIX added in the SD card window boots, and is still on the card after a reload
  await sel('vp2-fln', 'none'); await sel('vp2-sdn', 'ideal'); await sel('vp2-p61', 'none'); await sel('vp2-p59', 'none');
  const pb = (await compile(prog)).binary;
  await e(() => document.getElementById('vp2-sd').click()); await pg.waitForTimeout(1200);
  const [fc] = await Promise.all([pg.waitForEvent('filechooser'), e(() => document.querySelector('.sy-sd [data-sd="files"]').click())]);
  await fc.setFiles([{ name: '_BOOT_P2.BIX', mimeType: 'application/octet-stream', buffer: Buffer.from(pb) }]); await pg.waitForTimeout(1200);
  check('page: Boot with a card holding _BOOT_P2.BIX (no P61 pull-up) boots it from the card', await serialAfter('vp2-boot', 30000), await status());
  await pg.waitForTimeout(2500);
  await pg.reload(); await pg.waitForFunction(() => window.editor && window.spin2vp2);
  await e(() => document.getElementById('vp2-sd').click()); await pg.waitForTimeout(1500);
  const w = await e(() => { const x = document.querySelector('.sy-sd'); return x ? x.innerText : ''; });
  check('page: after a reload the SD card still has _BOOT_P2.BIX', new RegExp('_BOOT_P2\\.BIX\\s+' + pb.length.toLocaleString('en-US')).test(w), w.slice(0, 500));
  // the Boot from… panel (v155): a mode sets its pulls; a conflict with the chips is asked about, with a fix
  const bs = () => e(() => ({ mode: spin2boot.mode(), pulls: spin2boot.pulls(), fln: document.getElementById('vp2-fln').value, sdn: document.getElementById('vp2-sdn').value, btn: document.getElementById('vp2-bootcfg').textContent,
    ask: document.getElementById('vp2-boot-ask').hidden ? '' : document.getElementById('vp2-boot-ask').innerText, cask: document.getElementById('vp2-chips-ask').hidden ? '' : document.getElementById('vp2-chips-ask').innerText, sum: document.getElementById('vp2-boot-sum').textContent }));
  const pick = m => e(x => { document.getElementById('vp2-bootcfg').click(); const r = document.querySelector(`input[name="vp2-bootmode"][value="${x}"]`); r.checked = true; r.dispatchEvent(new Event('change')); }, m);
  const fix = (where, which) => e(([w, b]) => document.querySelector(`#vp2-${w}-ask [data-ask="${b}"]`).click(), [where, which]);
  await sel('vp2-sdn', 'none'); await sel('vp2-fln', 'real');
  let b = await bs();
  check('page: Boot from… - fitting the flash sets P61\'s 10k pull-up; the button names the mode', b.pulls[61] === 1 && /^Boot from: flash/.test(b.btn), b);
  await pick('sd'); b = await bs();
  check('page: Boot from… - SD card with the flash fitted and no card: the panel asks, naming both', /No SD card is fitted/.test(b.ask) && /flash is fitted/.test(b.ask) && b.pulls[61] === 2, b);
  await fix('boot', 'fix'); b = await bs();
  check('page: Boot from… - its fix fits the card and takes the flash out; P60 up (the card\'s own), P61 none - the mode is SD', b.sdn !== 'none' && b.fln === 'none' && b.pulls[60] === 1 && b.pulls[61] === 2 && b.mode === 'sd' && !b.ask, b);
  await pick('flashnow'); b = await bs();
  check('page: Boot from… - Flash only with a card fitted: asks to fit the flash and take the card out', /No flash is fitted/.test(b.ask) && /card is fitted/.test(b.ask), b);
  await fix('boot', 'fix'); b = await bs();
  check('page: Boot from… - fixed: flash fitted, card out, P61 up, P59 pulled down', b.fln !== 'none' && b.sdn === 'none' && b.pulls[61] === 1 && b.pulls[59] === -1 && b.mode === 'flashnow', b);
  await e(() => document.getElementById('vp2-chips').click()); await sel('vp2-sdn', 'real'); b = await bs();
  check('page: Chips… - fitting the card with the flash fitted and P61 pulled up: Chips asks (both on P58..P61, P61 tries the flash first)', /share P58..P61/.test(b.cask) && /P61 is pulled up/.test(b.cask), b);
  await fix('chips', 'leave'); b = await bs();
  check('page: Chips… - Leave it keeps both chips and the pulls as they were', !b.cask && b.fln !== 'none' && b.sdn !== 'none' && b.pulls[61] === 1, b);
  await pick('serial'); b = await bs();
  check('page: Boot from… - Serial load only pulls P59 up; the summary says the ROM looks at neither chip', b.pulls[59] === 1 && b.mode === 'serial' && /serial load only/.test(b.sum), b);
  // the terminal (v155): Boot from serial, then TAQOZ and the Monitor typed at the keyboard into the serial pane
  await pick('serial60'); await e(() => { for (const id of ['vp2-fln', 'vp2-sdn']) { const x = document.getElementById(id); x.value = 'none'; x.dispatchEvent(new Event('change')); } });
  const ser = () => e(() => spin2vp2.serialText);
  const waitSer = async (re, ms) => { for (let i = 0; i < ms / 250; i++) { if (re.test(await ser())) return true; await pg.waitForTimeout(250); } return false; };
  await e(() => document.getElementById('vp2-boot').click()); await pg.waitForTimeout(1500);
  if (!(await e(() => document.getElementById('vp2-term').classList.contains('on')))) await e(() => document.getElementById('vp2-term').click());
  await pg.click('#vp2-serial'); await pg.keyboard.type('> '); await pg.keyboard.press('Escape');
  const tq = await waitSer(/TAQOZ/, 60000); await pg.waitForTimeout(1500);
  await pg.keyboard.type('12 34 * .'); await pg.keyboard.press('Enter');
  check('page: Terminal - "> " Esc typed into the serial pane starts TAQOZ; 12 34 * . answers 408 ok', tq && await waitSer(/408 ok/, 60000), (await ser()).slice(-300));
  await pg.keyboard.type('7x'); await pg.keyboard.press('Backspace'); await pg.keyboard.type(' .');
  const ty = await e(() => { const t = document.getElementById('vp2-typed'); return t.hidden ? '' : t.innerText; });
  check('page: Terminal - the typed line shows what went in (the line before with its CR tag, this one with the backspace applied)', /12 34 \* \.\s*CR\s+7 \.$/.test(ty.replace(/^TYPED\s*/i, '').trim()), ty);
  check('page: Terminal - TAQOZ\'s echoed backspace rubs out the character in the pane (no BS left in the text)', await waitSer(/TAQOZ# 7 \.$/m, 20000) && !/\x08/.test(await ser()), (await ser()).slice(-120));
  // Clear (v159): the pane and the typed line empty; what comes next is all there is
  await e(() => document.getElementById('vp2-termclear').click()); await pg.waitForTimeout(300);
  const cl = await e(() => ({ ser: spin2vp2.serialText, pane: document.getElementById('vp2-serial').textContent, typed: document.querySelector('#vp2-typed .t-cur').textContent + document.querySelector('#vp2-typed .t-prev').textContent, focus: document.activeElement && document.activeElement.id }));
  await pg.keyboard.type('1 2 + .'); await pg.keyboard.press('Enter');
  const after = await waitSer(/ ok/, 30000), st2 = await ser();
  check('page: Terminal - Clear empties the pane and the typed line, keeps the focus; the next answer is all the pane then shows', !cl.ser && !cl.pane && !cl.typed && cl.focus === 'vp2-serial' && after && !/Cold start|408 ok/.test(st2), [cl, st2.slice(-200)]);
  await e(() => document.getElementById('vp2-boot').click()); await pg.waitForTimeout(1500);
  await pg.click('#vp2-serial'); await pg.keyboard.type('> '); await pg.keyboard.press('Control+D');
  const mo = await waitSer(/P2-MONITOR/, 60000);
  await pg.keyboard.type('FC000-FC00F'); await pg.keyboard.press('Enter');
  check('page: Terminal - "> " Ctrl-D starts the Monitor; FC000-FC00F lists hub memory', mo && await waitSer(/FC000: [0-9A-F]{2} /, 60000), (await ser()).slice(-300));
  check('page: no page errors', !errs.length, errs);
  await pg.close(); if (own) await own.close();
};
if (require.main === module) (async () => {
  let pass = 0, fail = 0;
  const check = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 500)); } else pass++; };
  let browser = null, ctx = null;
  if (!process.argv.includes('--no-page')) { const { chromium } = require('playwright'); browser = await chromium.launch(); ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true }); }
  const DIST = 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html');
  try { await module.exports(ctx, DIST, check); } catch (e) { console.log(e); fail++; }
  if (browser) await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
