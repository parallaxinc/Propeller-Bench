// (v256-pre3) THE AI WRITES THE BOARD'S OWN MEMORY. Chip, 18 Dec 2026, 14:22: "The AI needs to be able to download to Flash/EEPROM."
// real_board load { to: 'flash' } (a P2) / { to: 'eeprom' } (a P1) goes through the same Load Flash / Load EEPROM as the person's F11, and
// (v256-pre5) no question of its own: the leave to use the board covers it. The board is the pretend one behind a pretend serial port
// (tests/fake-p2.js: a P2's ROM loader, or a P1's booter with its EEPROM). Called from run.js; also alone: node tests/board-mem-checks.js
const path = require('path');
module.exports = async function boardMemChecks(ctx, DIST, check) {
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.addInitScript({ path: path.join(__dirname, 'fake-p2.js') });
  await page.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); localStorage.removeItem('spin2.aiLeave'); } catch {} window.__boardAskMs = 700; window.__fakeP2.granted = true; });
  await page.goto(DIST); await page.waitForFunction(() => window.editor && window.spin2download && window.spin2project && window.spin2board && window.PropellerBench);
  const ev = (fn, arg, ms = 120000) => Promise.race([page.evaluate(fn, arg), new Promise(r => setTimeout(() => r({ timedOut: true }), ms))]);
  const T = a => ev(a => PropellerBench.tool('real_board', a), a);
  const answer = lab => ev(l => { const b = [...document.querySelectorAll('.ui-ask button')].find(x => x.textContent === l); if (b) b.click(); return !!b; }, lab);
  const asked = () => ev(() => { const b = document.querySelector('.ui-ask'); return b ? b.querySelector('.ui-ask-title').textContent : null; });
  // the leave to use the board, given once
  await ev(() => { const P = window.spin2project; P.openFile({ name: 'keep.spin2' }, new TextEncoder().encode("CON _clkfreq = 20_000_000\nPUB go()\n  repeat\n    pintoggle(56)\n    waitms(100)\n"), { asTop: true }); });
  const lv = T({ action: 'stop' }); await page.waitForFunction(() => !document.getElementById('term-ai-ask').hidden, null, { timeout: 8000 }).catch(() => {}); await ev(() => document.getElementById('term-ai-yes').click()); await lv;
  // ── a P2: flash ── (v256-pre5; Chip: "You don't need to ask them permission to do this." - the board's leave covers it)
  const r1 = await T({ action: 'load', to: 'flash', debug: false }); const q1 = await asked();
  const f1 = await ev(() => ({ flash: __fakeP2.flash ? __fakeP2.flash.length : 0, st: document.getElementById('bp-status').textContent }));
  check('real_board on a P2, to: "flash": written through Load Flash with no question of its own (the leave to use the board covers it) - the answer says it runs at every reset',
    !q1 && r1.loaded === true && r1.to === 'flash' && f1.flash > 0 && /loaded into flash/.test(f1.st) && /every reset/.test(r1.note || '') && !errs.length, { q1, r1, f1, errs });
  const r4 = await T({ action: 'load', to: 'disk' });
  check('to is ram, flash or eeprom - anything else is refused with the choices', /to is "ram"/.test(r4.error || ''), r4);
  await T({ action: 'stop' });
  // ── a P1: EEPROM ──
  await ev(() => { __fakeP2.chip = 'p1'; spin2project.openFile({ name: 'keep1.spin' }, new TextEncoder().encode("PUB go\n  dira[16]~~\n  repeat\n    !outa[16]\n    waitcnt(clkfreq/2 + cnt)\n"), { asTop: true }); }); await page.waitForTimeout(300);
  const e0 = await T({ action: 'load', to: 'eeprom', debug: true });
  const e1 = await T({ action: 'load', to: 'eeprom' });
  const p1d = await ev(() => ({ cmd: __fakeP2.p1 && __fakeP2.p1.command, same: !!(__fakeP2.p1 && __fakeP2.p1.eeprom && __fakeP2.p1.eeprom.every((b, i) => b === __fakeP2.p1.ram[i])), st: document.getElementById('bp-status').textContent }));
  check('real_board on a P1, to: "eeprom": with the debugger it is refused (the debugger is RAM only); without, it writes the EEPROM through Load EEPROM (the booter\'s command 3, programmed and verified) - not asked',
    /RAM only/.test(e0.error || '') && e1.loaded === true && e1.to === 'eeprom' && p1d.cmd === 3 && p1d.same && /EEPROM \(programmed and verified\)/.test(p1d.st) && !errs.length, { e0, e1, p1d, errs });
  await T({ action: 'stop' });
  await page.close();
};
if (require.main === module) (async () => { const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1200, height: 800 } }); let bad = 0;
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, got) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2500))); }); await b.close(); process.exit(bad ? 1 : 0); })();
