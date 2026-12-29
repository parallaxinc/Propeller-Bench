// (v252) SHARE RUN. Chip, 14 Dec 2026: "Add the 'reproduce this' bundle feature for bug reports." A run of the Virtual
// P2 or P1 saved as one .benchrun file (the program, its start, its memories, every input at its clock), and opened to
// replay exactly: the same instruction, the same Terminal text, paused where it was saved (src/sharerun.js).
// Called from run.js; also alone: node tests/sharerun-checks.js
const path = require('path');
module.exports = async function shareRunChecks(ctx, DIST, check) {
  // the file alone (Node): it reads back as it was written
  { const SR = require(path.join(__dirname, '..', 'src', 'sharerun.js'));
    const rec = { clock: 123456, instructions: 7890, seconds: 0.5, events: [[1000, { type: 'lineIn', pin: 63, bytes: [108, 115], baud: 115200 }], [2000, { type: 'part', id: 'b1', props: { pressed: 1 } }]], flash: [[3, new Uint8Array([1, 2, 3])]], sd: null };
    const R = SR.bundle({ chip: 'p2', top: 'a.spin2', mode: 'load', sources: { 'a.spin2': 'PUB go()\n', 'pic.bmp': new Uint8Array([66, 77, 0]) }, raw: null, ui: { 'vp2-xtal': 'auto' }, start: { image: new Uint8Array([9, 8, 7]), xtal: 0 }, rec, bench: 'v252', by: 'Chip', what: 'x' });
    const back = await SR.decode(await SR.encode(R)), noTyping = SR.bundle({ chip: 'p2', top: 'a.spin2', mode: 'load', sources: null, raw: null, ui: {}, start: {}, rec, bench: 'v252', typed: false });
    const c = SR.contents(R);
    check('a run file reads back as it was written (gzip of JSON, bytes as base64): the program\'s files (a source as text, a picture as bytes), its image, the flash\'s used pages, the inputs at their clocks; left out on request, the typing goes and the rest stays; its contents in words',
      back.format === 'propeller-bench-run' && back.files[0].text === 'PUB go()\n' && back.files[1].bytes instanceof Uint8Array && back.files[1].bytes[1] === 77 && back.start.image[2] === 7 && back.mem.flash[0][1][2] === 3
      && back.events.length === 2 && back.events[0][1].bytes[1] === 115 && noTyping.events.length === 1 && noTyping.events[0][1].type === 'part' && c.keys === 2 && c.other === 1 && /2 keys typed/.test(c.parts.join('|')),
      { back: { files: back.files.length, ev: back.events.length }, parts: c.parts });
    let bad = null; try { await SR.decode(new TextEncoder().encode('{"format":"other"}')); } catch (e) { bad = e.message; }
    check('a file that is not a run is said so', /not a Propeller Bench run file/.test(bad || ''), bad); }

  const pg = await ctx.newPage(); await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2shareRun && window.spin2build);
  // the save: the button on the state row, the panel, Save file - the bytes caught on their way out
  await pg.evaluate(() => { window.__saved = null; window.spin2saveFile = async (name, bytes) => { window.__saved = { name, bytes: Array.from(bytes) }; return { name }; }; });
  const shot = () => pg.evaluate(() => { const s = spin2vp2.state; return { ins: s && s.instructions, sec: s && s.seconds, running: s && s.running, text: (document.getElementById('vp2-serial') || {}).textContent || '' }; });
  const setBaud = v => pg.evaluate(v => window.BaudCheck.pick(document.getElementById('vp2-baud'), v), v);
  async function saveAndReplay(name, src, typeAt, keys, ms, baud = 115200, want = null) {
    await pg.evaluate(([n, s]) => { spin2vp2.stop && spin2vp2.stop(); PropellerBench.open(n, s, { top: true, replace: true }); }, [name, src]);
    await setBaud(baud);
    await pg.evaluate(() => spin2vp2.simulate()); await pg.waitForFunction(() => spin2vp2.active, null, { timeout: 15000 });
    await pg.waitForTimeout(typeAt); await pg.evaluate(k => window.spin2term.send(k), keys);
    await pg.waitForTimeout(ms);
    if (want) await pg.waitForFunction(w => new RegExp(w).test((document.getElementById('vp2-serial') || {}).textContent || ''), want, { timeout: 120000 });      // (by what the chip has done: a busy machine runs it slower)
    await pg.evaluate(() => spin2vp2.runPause()); await pg.waitForTimeout(500);
    const before = await shot();
    const btn = await pg.evaluate(() => { const b = document.querySelector('#vp2-state .rs-share'); return b && !b.hidden && b.offsetWidth > 0 ? b.textContent : null; });
    await pg.evaluate(() => document.querySelector('#vp2-state .rs-share').click());
    await pg.waitForSelector('.share-pop', { timeout: 5000 });
    const panel = await pg.evaluate(() => { const p = document.querySelector('.share-pop'); return { text: p.textContent, tick: !!p.querySelector('.sh-typed') }; });
    await pg.fill('.share-pop .sh-by', 'Tester'); await pg.fill('.share-pop .sh-what', 'the echo is wrong');
    await pg.click('.share-pop .sh-save'); await pg.waitForFunction(() => window.__saved, null, { timeout: 10000 });
    const saved = await pg.evaluate(() => ({ name: window.__saved.name, n: window.__saved.bytes.length, st: document.getElementById('bp-status').textContent }));
    // someone else opens it: another program in the editor first, the Terminal at another rate
    await pg.evaluate(() => { spin2vp2.stop && spin2vp2.stop(); PropellerBench.open('other.spin2', 'PUB go()\n  repeat\n', { top: true, replace: true }); });
    await setBaud(115200);
    await pg.evaluate(() => spin2shareRun.open(new Uint8Array(window.__saved.bytes), window.__saved.name));
    await pg.waitForFunction(() => { const c = spin2shareRun.current(); return c && c.done; }, null, { timeout: 60000 });
    await pg.waitForTimeout(400);
    const after = await shot();
    const note = await pg.evaluate(() => { const e = document.getElementById('bp-status'); return { text: e.textContent, title: (e.querySelector('.rp-what') || {}).title || '' }; });
    return { before, after, btn, panel, saved, note };
  }
  const ECHO = `CON
  _clkfreq = 200_000_000
  BAUD = 115_200
VAR long n
PUB main() | c
  pinstart(62, P_ASYNC_TX | P_OE, ((clkfreq / BAUD) << 16) | 7, 0)
  pinstart(63, P_ASYNC_RX, ((clkfreq / BAUD) << 16) | 7, 0)
  tx(">")
  repeat
    n++
    if pinr(63)
      c := rdpin(63) >> 24
      tx("[")
      tx(c)
      tx("]")
PRI tx(c)
  wypin(62, c)
  waitus(100)
`;
  const a = await saveAndReplay('echo_share.spin2', ECHO, 300, 'ls', 500, 115200, '\\[l\\]\\[s\\]');
  check('Share run on the Virtual P2: the button at the end of the state row, the panel listing what goes in (the file, the 2 keys typed, with a tick to leave them out), Save file - a .benchrun and the forum post on the clipboard',
    a.btn === 'Share run' && /echo_share\.spin2/.test(a.panel.text) && /2 keys typed in the Terminal/.test(a.panel.text) && a.panel.tick && /^echo_share_v\d+[\w-]*_\d{4}-\d\d-\d\d\.benchrun$/.test(a.saved.name) && a.saved.n > 200 && /Saved echo_share_/.test(a.saved.st), a);
  check('opened by someone else, it replays exactly: the same instruction count and time, the same Terminal text (">[l][s]"), paused where it was saved, with REPLAY in the status line - who saved it, the version, "paused where it was saved", what went wrong on hover',
    a.after.ins === a.before.ins && a.after.sec === a.before.sec && a.after.text === a.before.text && /\[l\]\[s\]/.test(a.after.text) && a.after.running === false
    && /REPLAY/.test(a.note.text) && /Tester’s echo_share\.spin2/.test(a.note.text) && /paused where it was saved/.test(a.note.text) && /the echo is wrong/.test(a.note.title) && /Keep its settings/.test(a.note.text),
    { before: a.before, after: a.after, note: a.note });
  // an AI replays it too, in private: in the page the run the person opened ("@open"), and with no page a file on the disk
  { const saved = await pg.evaluate(() => window.__saved.bytes);
    const inPage = await pg.evaluate(async () => { const r = await PropellerBench.tool('test_program', { run_file: '@open' }); return { replayed: r.replayed, out: r.debugOutput, reached: r.reached, savedAt: r.savedAt, lines: r.sourceLines, by: r.file && r.file.by, err: r.error }; });
    const fs = require('fs'), os = require('os'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-run-')); fs.writeFileSync(path.join(dir, 'echo.benchrun'), Buffer.from(saved));
    const bench = require(path.join(__dirname, '..', 'tools', 'bench-headless.js')).create({ dir });
    let off = null; try { const r = await bench.tool('test_program', { run_file: 'echo.benchrun' }); const v = r.replayed ? await bench.tool('inspect_run', { what: 'value', name: 'n', line: 9 }) : null;
      off = { replayed: r.replayed, out: r.debugOutput, reached: r.reached, savedAt: r.savedAt, lines: r.sourceLines, err: r.error, n: v && JSON.stringify(v).slice(0, 200) }; } catch (e) { off = { err: String(e.message || e) }; } finally { try { bench.end(); } catch {} }
    check('an AI replays a shared run in private, exactly, to the clock it was saved at - in the page the run the person opened (test_program run_file "@open"), with no page a .benchrun on the disk; its files compile to the same image, so source lines work (a VAR read with inspect_run)',
      inPage.replayed && /\[l\]\[s\]/.test(inPage.out || '') && inPage.reached && inPage.savedAt && inPage.reached.clock === inPage.savedAt.clock && /^yes/.test(inPage.lines || '') && inPage.by === 'Tester'
      && off.replayed && /\[l\]\[s\]/.test(off.out || '') && off.reached && off.reached.clock === off.savedAt.clock && /^yes/.test(off.lines || '') && /\d/.test(off.n || ''), { inPage, off }); }
  // after it: Step works as on any run; ✕ ends the notice
  const goOn = await pg.evaluate(async () => { const b = spin2vp2.state.instructions; spin2vp2.runPause(); await new Promise(r => setTimeout(r, 400)); spin2vp2.runPause(); await new Promise(r => setTimeout(r, 400)); return { b, n: spin2vp2.state.instructions }; });
  await pg.waitForTimeout(5300);      // (the pause's own message shows over the notice for 5 s, then the notice comes back)
  const back = await pg.evaluate(() => /REPLAY/.test(document.getElementById('bp-status').textContent));
  await pg.evaluate(() => { const x = [...document.querySelectorAll('#bp-status button.st-act')].find(e => e.textContent === '✕'); x && x.click(); });
  const gone = await pg.evaluate(() => ({ cur: !!spin2shareRun.current(), st: document.getElementById('bp-status').textContent }));
  check('after the replay the run is an ordinary one: Continue runs on from there; another message shows over the notice for 5 s, then it is back; ✕ takes it away',
    goOn.n > goOn.b && back && !gone.cur && !/REPLAY/.test(gone.st), { goOn, back, gone });

  // the Virtual P1: a program that counts the bytes it reads on P31 and echoes them, replayed the same way
  const P1 = `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
OBJ
VAR long n
PUB main | c
  outa[30] := 1
  dira[30] := 1
  tx(">")
  repeat
    c := rx
    tx("[")
    tx(c)
    tx("]")
PRI rx : c | t, k
  repeat while ina[31]
  t := cnt + (clkfreq / 9600) * 3 / 2
  c := 0
  repeat k from 0 to 7
    waitcnt(t)
    c |= ina[31] << k
    t += clkfreq / 9600
  waitcnt(t)
PRI tx(c) | t, b
  b := (c | $100) << 1
  t := cnt
  repeat 10
    outa[30] := b & 1
    b >>= 1
    waitcnt(t += clkfreq / 9600)
`;
  const b = await saveAndReplay('p1_share.spin', P1, 600, 'ok', 1500, 9600, '^>\\[o\\]');
  check('Share run on the Virtual P1 (9,600 baud, bit-banged in Spin; opened with the Terminal at 115,200 - the run\'s own rate is used): saved and replayed exactly - the same clock count and Terminal text (">[o][k]"), paused where it was saved',
    b.btn === 'Share run' && b.after.sec === b.before.sec && b.after.text === b.before.text && /^>\[o\]/.test(b.after.text) && /paused where it was saved/.test(b.note.text), { before: b.before, after: b.after, note: b.note.text });
  // a run BOOTED FROM THE FLASH: the flash as the run found it goes in the file; it replays on a Bench whose own flash is
  // blank, and that person's flash is theirs again at their next run
  { const set = (id, v) => pg.evaluate(([id, v]) => window.BaudCheck.pick(document.getElementById(id), v), [id, v]);
    await setBaud(115200); await set('vp2-fln', 'real'); await set('vp2-p61', 'up'); await set('vp2-p59', 'down');      // (P61 up, P59 down: the ROM boots from the flash at once, no serial window)
    await pg.evaluate(s => { spin2vp2.stop && spin2vp2.stop(); PropellerBench.open('flash_share.spin2', s, { top: true, replace: true }); }, ECHO);
    // (by the chip's progress, not the clock on the wall: a busy machine runs the simulator slower)
    const ran = t => pg.waitForFunction(t => spin2vp2.state && spin2vp2.state.seconds > t, t, { timeout: 120000 });      // (simulated seconds)
    await pg.evaluate(() => spin2vp2.simulate({ mode: 'flash' })); await pg.waitForFunction(() => spin2vp2.active, null, { timeout: 15000 });
    const fl = () => pg.evaluate(async () => { const b = await window.spin2flash.read(); let n = 0; for (const x of b) if (x !== 0xFF) n++; return n; });
    // (the flash programmed, not only erased - erased pages read $FF - and done: the same count twice; a loop here, as
    // waitForFunction takes an async function's promise for true at once)
    { let was = -1; for (let k = 0; k < 200; k++) { const n = await fl(); if (n >= 2000 && n === was) break; was = n; await pg.waitForTimeout(900); } }
    const f0 = await fl();
    await pg.evaluate(() => spin2vp2.simulate({ mode: 'boot' })); await pg.waitForFunction(() => spin2vp2.active, null, { timeout: 15000 }); const f1 = await fl(); await ran(0.4); const f2 = await fl();
    await pg.evaluate(k => window.spin2term.send(k), 'f'); const at = await pg.evaluate(() => spin2vp2.state.seconds); await ran(at + 0.2);
    await pg.evaluate(() => spin2vp2.runPause()); await pg.waitForTimeout(500);
    const before = await shot();
    const dbg = await pg.evaluate(async () => { const r = await spin2vp2.share.record(); const L = spin2vp2.share.last(); const b = await window.spin2flash.read(); let n = 0; for (const x of b) if (x !== 0xFF) n++; return { pages: r && r.flash && r.flash.length, mode: L.mode, boot: L.msg.boot, nowFlash: n, top: L.top }; }); dbg.f = [f0, f1, f2];
    await pg.evaluate(() => { window.__saved = null; document.querySelector('#vp2-state .rs-share').click(); });
    await pg.waitForSelector('.share-pop', { timeout: 5000 }); const panel = await pg.evaluate(() => document.querySelector('.share-pop').textContent);
    await pg.click('.share-pop .sh-save'); await pg.waitForFunction(() => window.__saved, null, { timeout: 10000 });
    await pg.evaluate(() => { spin2vp2.stop && spin2vp2.stop(); window.spin2flash.erase(); }); await pg.waitForTimeout(300);
    await pg.evaluate(() => spin2shareRun.open(new Uint8Array(window.__saved.bytes), window.__saved.name));
    await pg.waitForFunction(() => { const c = spin2shareRun.current(); return c && c.done; }, null, { timeout: 90000 }); await pg.waitForTimeout(400);
    const after = await shot();
    // the person's own run next: their flash (erased) is back
    await pg.evaluate(s => { PropellerBench.open('flash_share.spin2', s, { top: true, replace: true }); }, ECHO);
    await pg.evaluate(() => spin2vp2.simulate()); await pg.waitForFunction(() => spin2vp2.active, null, { timeout: 15000 }); await pg.waitForTimeout(500);
    const mine = await pg.evaluate(async () => (await window.spin2flash.read()).length);
    await set('vp2-fln', 'none'); await set('vp2-p61', 'none'); await set('vp2-p59', 'none');
    check('a run booted from the flash: the file has the flash as the run found it ("flash (… used)"); opened on a Bench whose flash is blank it boots and replays exactly, to the same instruction (a blank flash would boot otherwise); that person\'s own flash (blank) is theirs again at their next run',
      /booted through the ROM/.test(panel) && /flash \(\d+ KB used\)/.test(panel) && after.ins === before.ins && after.sec === before.sec && after.text === before.text && after.sec > 0.5 && mine === 0,
      { dbg, panel: panel.replace(/\s+/g, ' ').slice(60, 420), before, after, mine }); }
  await pg.evaluate(() => { spin2vp2.stop && spin2vp2.stop(); });
  await pg.close();
};
if (require.main === module) (async () => {
  process.env.PLAYWRIGHT_BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
  const { chromium } = require('playwright'); const b = await chromium.launch(); const ctx = await b.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
  let fails = 0; const check = (name, ok, info) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) { fails++; console.log('   ', JSON.stringify(info).slice(0, 2500)); } };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check);
  await b.close(); process.exit(fails ? 1 : 0);
})();
