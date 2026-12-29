// (v250-pre7) THE hex_convert ADD-ON (tests/addons/hex_convert.addon.txt) - Chip, 12 Dec 2026: "Can we make an add-on that
// converts 0xFF type hex data to $FF type hex data? It should work from either highlighted text in the current window or
// the clipboard, and then output either to the current window or to the clipboard." With it, in the app: project.range
// (where the selection is) and project.clipboard (args.clipboard: true, on a press) - src/addonwin.js, src/addons.js.
// Called from run.js; also alone: node tests/hex-convert-checks.js
const path = require('path'), fs = require('fs');
const AO = fs.readFileSync(path.join(__dirname, 'addons', 'hex_convert.addon.txt'), 'utf8');
module.exports = async function hexConvertChecks(ctx, DIST, check) {
  try { await ctx.grantPermissions(['clipboard-read', 'clipboard-write']); } catch {}
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.editor && window.spin2project && window.spin2addons);
  const e = (f, a) => pg.evaluate(f, a), tool = (n, a) => pg.evaluate(([n, a]) => PropellerBench.tool(n, a), [n, a]);
  const SRC = "DAT\n  byte 0x1F, 0xa0U, 10, 0xFF'FFul\n  byte x0x1, 0b101\nPUB go()\n";
  await e(s => { try { localStorage.removeItem('spin2.addonEdits'); } catch {} PropellerBench.open('data.spin2', s, { top: true, replace: true }); }, SRC);
  const put = await tool('addon', { action: 'put', source: AO });
  const ai = await tool('addon', { action: 'run', name: 'hex_convert', do: 'convert', args: { from: 'text', text: 'x = 0X7f; y = 0b11; z = 0x10UL', to: 'clipboard', binary: true } });
  check('hex_convert is taken by the check, and an AI can use it without touching anything: 0X7f, 0b11 (with binary) and 0x10UL come back as $7f, %11 and $10',
    put && put.ok && JSON.stringify(ai).includes('x = $7f; y = %11; z = $10'), { put: put && (put.problems || put.ok), ai });
  await e(() => spin2addons.openTool('hex_convert'));
  await pg.waitForSelector('.ao-win[data-addon="hex_convert"] iframe', { state: 'attached', timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(900);
  const h = await pg.$('.ao-win[data-addon="hex_convert"] iframe'), fr = h ? await h.contentFrame() : null;
  const msg = async () => { await pg.waitForTimeout(700); return fr.evaluate(() => document.getElementById('msg').textContent); };
  const text = () => e(() => editor.text);
  // nothing highlighted
  await e(() => editor.setSelection({ line: 3, ch: 0 }, { line: 3, ch: 0 })); await fr.click('#go'); const m0 = await msg(), t0 = await text();
  // the highlighted text -> the file
  await e(() => editor.setSelection({ line: 1, ch: 0 }, { line: 2, ch: 18 })); await fr.click('#go'); const m1 = await msg(), t1 = await text();
  await e(() => editor.undo()); const tU = await text();
  check('from the highlighted text into the file: with nothing highlighted it says so and changes nothing; with two lines highlighted the 0x numbers in them become $ numbers IN PLACE (a suffix dropped, the digit separator made _, x0x1 and 0b101 left), as one edit that Ctrl+Z takes back',
    !!fr && /Nothing is highlighted in data\.spin2/.test(m0) && t0 === SRC && /^3 hex numbers converted, in place of the highlighted text in data\.spin2/.test(m1) && t1 === "DAT\n  byte $1F, $a0, 10, $FF_FF\n  byte x0x1, 0b101\nPUB go()\n" && tU === SRC, { m0, m1, t1, tU });
  // the highlighted text -> the clipboard
  await e(() => editor.setSelection({ line: 1, ch: 0 }, { line: 1, ch: 40 })); await fr.click('input[name=to][value=clipboard]'); await pg.waitForTimeout(300); await fr.click('#go'); const m2 = await msg(), t2 = await text();
  const clip2 = await e(() => navigator.clipboard.readText().catch(() => null));
  // the clipboard -> the file, at the cursor
  const wrote = await e(() => navigator.clipboard.writeText('0xDEAD, 0xBEEF').then(() => true, () => false));
  await e(() => editor.setSelection({ line: 3, ch: 0 }, { line: 3, ch: 0 })); await fr.click('input[name=from][value=clipboard]'); await fr.click('input[name=to][value=editor]'); await pg.waitForTimeout(300); await fr.click('#go'); const m3 = await msg(), t3 = await text();
  const canClip = wrote && clip2 !== null;
  check('to the clipboard the file is not touched and the clipboard has the converted text; from the clipboard into the file the converted text goes in at the cursor. Where the browser does not give the clipboard, the add-on says so and shows a box to paste into',
    t2 === SRC && /result is on the clipboard|could not be filled/.test(m2) && (canClip ? clip2 === "  byte $1F, $a0, 10, $FF_FF" && /^2 hex numbers converted, put at the cursor in data\.spin2/.test(m3) && t3 === SRC.replace('PUB go()', '$DEAD, $BEEFPUB go()')
      : /could not be read here: paste the text into the box/.test(m3) && t3 === SRC), { canClip, m2, clip2, m3, t3 });
  // the box (what the person gets where the clipboard cannot be read)
  if (canClip) await e(() => editor.undo());
  await e(() => editor.setSelection({ line: 3, ch: 0 }, { line: 3, ch: 0 }));
  const box = await fr.evaluate(() => { const b = document.getElementById('box'); b.style.display = 'block'; document.getElementById('gobox').style.display = ''; const ta = document.getElementById('ta'); ta.readOnly = false; ta.value = 'k = 0x0F'; return true; });
  await fr.click('#gobox'); const m4 = await msg(), t4 = await text();
  check('the box: text pasted into it is converted and put at the cursor', box && /^1 hex number converted, put at the cursor/.test(m4) && t4 === SRC.replace('PUB go()', 'k = $0FPUB go()') && !errs.length, { m4, t4, errs });
  // (pre8; Chip: "Let's add the ability to get rid of whitespace after commas.")
  await e(s => { PropellerBench.open('data.spin2', s, { top: true, replace: true }); }, "DAT\n  byte 0x1F, 0xA0,\t10,  0xFF, \n  byte 1, 2\n");
  await pg.waitForTimeout(300); await e(() => editor.setSelection({ line: 1, ch: 0 }, { line: 2, ch: 11 }));
  await fr.click('input[name=from][value=selection]'); await pg.waitForTimeout(300); await e(() => editor.setSelection({ line: 1, ch: 0 }, { line: 2, ch: 11 }));
  await fr.click('#tight'); await pg.waitForTimeout(300); await fr.click('#go'); const m5 = await msg(), t5 = await text();
  await e(() => editor.setSelection({ line: 2, ch: 0 }, { line: 2, ch: 9 })); await fr.click('#go'); const m6 = await msg();
  check('"No spaces after commas": the spaces and tabs after each comma go with the conversion ($1F,$A0,10,$FF), a comma at a line\'s end keeps what follows it so the lines stay, and text with commas but no 0x numbers is tightened too; with nothing to do it says so',
    /^3 hex numbers converted, the spaces after 4 commas taken out, in place/.test(m5) && t5 === "DAT\n  byte $1F,$A0,10,$FF, \n  byte 1,2\n" && /^No 0x numbers and no spaces after commas in the highlighted text/.test(m6) && !errs.length, { m5, t5, m6, errs });
  // (pre9; Chip: "Let's make it go between both format's in case the user wants to export data.")
  await e(s => { PropellerBench.open('data.spin2', s, { top: true, replace: true }); }, "DAT\n  byte $1F, $a0, 10, %1010, $FF_FF\n  jmp #$\n  long %%3210\n");
  await pg.waitForTimeout(300); await fr.click('#tight'); await fr.click('input[name=dir][value=c]'); await pg.waitForTimeout(300);
  await e(() => editor.setSelection({ line: 1, ch: 0 }, { line: 4, ch: 0 })); await fr.click('#go'); const m7 = await msg(), t7 = await text();
  await e(() => editor.undo()); await fr.click('#binary'); await pg.waitForTimeout(300); await e(() => editor.setSelection({ line: 1, ch: 0 }, { line: 4, ch: 0 })); await fr.click('#go'); const m8 = await msg(), t8 = await text();
  const ai2 = await tool('addon', { action: 'run', name: 'hex_convert', do: 'convert', args: { dir: 'c', from: 'text', text: 'a := $7F + $1_00', to: 'clipboard' } });
  check('the other way, for data going out: with "$FF -> 0xFF" chosen Spin\'s $ numbers become 0x numbers (an underscore dropped), a lone $ and a %% number stay, and with Binary ticked %1010 becomes 0b1010; an AI asks for it with dir: "c"',
    /^3 hex numbers converted, in place/.test(m7) && t7 === "DAT\n  byte 0x1F, 0xa0, 10, %1010, 0xFFFF\n  jmp #$\n  long %%3210\n" && /^4 hex or binary numbers converted/.test(m8) && t8 === "DAT\n  byte 0x1F, 0xa0, 10, 0b1010, 0xFFFF\n  jmp #$\n  long %%3210\n" && JSON.stringify(ai2).includes('a := 0x7F + 0x100') && !errs.length, { m7, t7, m8, t8, ai2, errs });
  await pg.close();
};
if (require.main === module) (async () => {
  process.env.PLAYWRIGHT_BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let n = 0, bad = 0;
  const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name.slice(0, 150) + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2200))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); await b.close(); console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
