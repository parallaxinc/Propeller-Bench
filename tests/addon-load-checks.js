// (v250-pre13) AN ADD-ON A PROGRAM'S BLOCK NAMES IS LOADED BY ITSELF. Chip, 13 Dec 2026: "If we simulate a file with
// add-on blocks, it would be very nice if they could load them automatically, if they are not loaded." - "defaults
// are good": looked for as NAME.addon.txt where the objects are looked for and in an Add-ons folder, put among the
// person's add-ons, said in the status line; one they have is never replaced; an editor add-on is not taken this way.
// src/addonwin.js ensure, src/vp2.js simulate. Called from run.js; also alone: node tests/addon-load-checks.js
const path = require('path'), fs = require('fs');
const AO = fs.readFileSync(path.join(__dirname, 'addons', '74HC595.addon.txt'), 'utf8'), DEMO = fs.readFileSync(path.join(__dirname, 'addons', '74HC595_demo.spin2'), 'utf8');
const LEDS = fs.readFileSync(path.join(__dirname, 'addons', 'leds.addon.txt'), 'utf8'), LDEMO = fs.readFileSync(path.join(__dirname, 'addons', 'leds_demo.spin2'), 'utf8');
const TM = fs.readFileSync(path.join(__dirname, 'addons', 'table_maker.addon.txt'), 'utf8');
module.exports = async function addonLoadChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && window.spin2build && window.spin2addons);
  const e = (f, a) => pg.evaluate(f, a);
  const open = (name, text) => e(async ([name, text]) => { PropellerBench.open(name, text, { top: true, replace: true }); for (const d of spin2project.docs.slice()) if (d.name !== name) { d.buf.markSaved(); await spin2project.close(d); } await new Promise(r => setTimeout(r, 300)); }, [name, text]);
  const run = async () => { await e(() => spin2vp2.simulate()); await pg.waitForTimeout(2500); const s = await e(() => ({ have: spin2addons.get('74HC595') != null, board: spin2addons.current().map(a => a.type), status: document.getElementById('bp-status').textContent, all: /add-on loaded for it: 74HC595 \(74HC595\.addon\.txt\)/.test(document.getElementById('bp-status').textContent), rows: [...document.querySelectorAll('#ao-list .ao-bad')].length })); await e(() => spin2vp2.stop()); await pg.waitForTimeout(300); return s; };
  await e(() => { if (spin2addons.get('74HC595') != null) spin2addons.remove('74HC595'); });
  await open('demo.spin2', DEMO);
  const none = await run();
  check('a program whose block names an add-on the person does not have, with its file nowhere to be found: nothing is loaded and the run goes on without it, as before', !none.have && !none.board.length && !none.all, none);
  check('and the status line still says so once the program runs: the missing add-on is named, and that the program is running all the same (v250-pre20)', /there is no add-on called 74HC595/.test(none.status) && /running all the same/.test(none.status), none.status);
  await e(t => spin2build.addFile('74HC595.addon.txt', new TextEncoder().encode(t)), AO);
  const got = await run();
  check('with 74HC595.addon.txt among the added files the same run loads it by itself: it is one of the person\'s add-ons now, the program has it on its board, and the status line says where it came from', got.have && got.board.includes('74HC595') && got.all, got);
  // one they have is not replaced from the disk
  await e(t => spin2build.addFile('74HC595.addon.txt', new TextEncoder().encode(t.replace("name: '74HC595'", "name: '74HC595'").replace(/describes: '/, "describes: 'CHANGED ON DISK "))), AO);
  await run(); const kept = await e(() => !/CHANGED ON DISK/.test(spin2addons.get('74HC595')));
  check('the add-on the person has is not replaced by a different file of that name on the disk', kept, { kept });
  // an add-on that works with the editor is not taken this way
  await e(() => { if (spin2addons.get('table_maker') != null) spin2addons.remove('table_maker'); });
  await e(t => spin2build.addFile('table_maker.addon.txt', new TextEncoder().encode(t)), TM);
  await open('tm.spin2', '{ addon table_maker\n}\nPUB go()\n  repeat\n'); await e(() => spin2vp2.simulate()); await pg.waitForTimeout(2000);
  const ed = await e(() => spin2addons.get('table_maker') != null); await e(() => spin2vp2.stop());
  check('an add-on that works with the editor is not loaded by a block (adding one asks the person first)', !ed, { ed });
  // out of Add-ons.zip (deflated, in its Add-ons folder, as the release's zip has it)
  { const zlib = require('zlib'), name = Buffer.from('Add-ons/leds.addon.txt'), raw = Buffer.from(LEDS, 'utf8'), def = zlib.deflateRawSync(raw), crc = zlib.crc32 ? zlib.crc32(raw) : 0;
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(def.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(name.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(def.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(0, 42);
    const eo = Buffer.alloc(22); eo.writeUInt32LE(0x06054b50, 0); eo.writeUInt16LE(1, 8); eo.writeUInt16LE(1, 10); eo.writeUInt32LE(46 + name.length, 12); eo.writeUInt32LE(30 + name.length + def.length, 16);
    const zip = Buffer.concat([lh, name, def, ch, name, eo]);
    await e(() => { if (spin2addons.get('leds') != null) spin2addons.remove('leds'); });
    await e(z => spin2build.addFile('Add-ons.zip', new Uint8Array(z)), [...zip]);
    await open('leds_demo.spin2', LDEMO); await e(() => spin2vp2.simulate()); await pg.waitForTimeout(2500);
    const z = await e(() => ({ have: spin2addons.get('leds') != null, board: spin2addons.current().map(a => a.type), status: document.getElementById('bp-status').textContent })); await e(() => spin2vp2.stop());
    check('an add-on that is only inside Add-ons.zip (deflated, in its Add-ons folder) is taken out of it and loaded, and the status line names the zip and the file', z.have && z.board.includes('leds') && /add-ons? loaded for it: leds \(Add-ons\.zip: Add-ons\/leds\.addon\.txt\)/.test(z.status), z); }
  check('no page errors', !errs.length, errs.slice(0, 3));
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let n = 0, bad = 0;
  const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name.slice(0, 150) + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2200))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); await b.close(); console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
