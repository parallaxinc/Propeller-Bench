// (v242-pre6) WRITING MEMORY FROM THE MEMORY WINDOW. Chip, 8 Dec 2026: "Is there a way to write to cog/lut/hub memory in the
// simulator?" - there was not, but for a program's variables through the Values mode - and to the offer of making the
// Memory window's longs editable: "yes, please". Press a long, type hex, Enter: it is written into the cog's register, its
// LUT or the hub of the chip as it stands. Both chips; each write here is seen to WORK - a program acts on it.
// Called from run.js; alone: node tests/mempoke-checks.js
const path = require('path');
module.exports = async function memPokeChecks(ctx, DIST, check) {
  for (const docked of [false, true]) {
    const pg = await ctx.newPage(); await pg.setViewportSize({ width: 1400, height: 900 }); if (!docked) await pg.addInitScript(() => { window.__noDock = true; });
    await pg.goto(DIST); await pg.waitForTimeout(1200);
    const e = (fn, arg) => pg.evaluate(fn, arg);
    const lvl = async () => { const v = await e(() => { const v = spin2sys.view('pinmap'); return v && v.lvl ? v.lvl[0] >>> 0 : -1; }); return v; };
    // press the long i of the window, type, Enter; says what opened and where it was
    const edit = async (win, i, txt) => { const bx = await e(([win, i]) => { const r = document.querySelector('#' + win + ' .sy-mem td[data-i="' + i + '"]').getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; }, [win, i]); await pg.mouse.click(bx.x + bx.width / 2, bx.y + bx.height / 2); await pg.waitForTimeout(150);
      const ed = await e(([win, i]) => { const x = document.querySelector('#' + win + ' .sy-edit'), td = document.querySelector('#' + win + ' .sy-mem td[data-i="' + i + '"]'); if (!x) return null; const a = x.getBoundingClientRect(), b = td.getBoundingClientRect();
        return { tag: x.tagName, text: x.value || x.textContent, off: Math.round(Math.abs(a.left - (b.left + (parseFloat(getComputedStyle(td).paddingLeft) || 0) - 3)) + Math.abs(a.top - b.top)), cls: x.className }; }, [win, i]);      // (v260-pre8: the box begins 3 px left of the cell's TEXT - past the gap a byte after the eighth has before it)
      if (txt !== null && ed && ed.tag === 'INPUT') { await pg.keyboard.type(txt); await pg.keyboard.press('Enter'); } await pg.waitForTimeout(450);
      return { ed, now: await e(([win, i]) => document.querySelector('#' + win + ' .sy-mem td[data-i="' + i + '"]').textContent, [win, i]), open: await e(win => { const x = document.querySelector('#' + win + ' .sy-edit'); return x ? x.className : ''; }, win) }; };
    const space = async (win, sp, addr) => { await e(([k, sp, addr]) => spin2sys.open(k, 0, { space: sp, addr }), [win.slice(3), sp, addr]); await pg.waitForTimeout(450); };
    const R = { docked };
    // ── the P2: a loop that drives P8 when hub $1000 is not 0, P9 when LUT 5 is not 0, P10 when its register $00A is not 0 ──
    await e(() => PropellerBench.open('poke.spin2', 'DAT org\nloop  rdlong x, ptr\n      tjz x, #a\n      drvh #8\na     rdlut y, #5\n      tjz y, #b\n      drvh #9\nb     tjz flag, #loop\n      drvh #10\n      jmp #loop\nptr   long $1000\nflag  long 0\nx     res 1\ny     res 1\n', { top: true, replace: true }));
    await e(async () => { for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
    await e(() => spin2vp2.simulate()); await pg.waitForTimeout(1200);
    await e(() => { spin2sys.open('pinmap'); spin2sys.open('mem', 0, { space: 'hub', addr: 0x1000 }); }); await pg.waitForTimeout(600);
    R.p2 = { before: await lvl() & 0x700 };
    R.p2.hub = await edit('sy-mem', 0, '1'); R.p2.afterHub = await lvl() & 0x700;
    await space('sy-mem', 'lut', 0); R.p2.lut = await edit('sy-mem', 5, '$0000_0001'); R.p2.afterLut = await lvl() & 0x700;
    await space('sy-mem', 'cog', 0); R.p2.reg = await edit('sy-mem', 10, 'ffff0000'); R.p2.afterReg = await lvl() & 0x700;
    R.p2.bad = await edit('sy-mem', 20, null); await pg.keyboard.type('xyz$_g'); R.p2.badText = await e(() => { const x = document.querySelector('#sy-mem .sy-edit'); return x ? '[' + x.value + ']' : 'closed'; }); await pg.keyboard.press('Escape'); await pg.waitForTimeout(100); R.p2.afterEsc = await e(() => !!document.querySelector('#sy-mem .sy-edit'));
    await pg.keyboard.press('Escape'); await e(() => spin2sys.open('mem', 0, { space: 'hub', addr: 0x2000 })); await pg.waitForTimeout(450); R.p2.word = await edit('sy-mem', 4, 'cafe'); R.p2.wordBytes = await e(() => [4, 5, 6].map(i => document.querySelector('#sy-mem td[data-i="' + i + '"]').textContent).join(' ')); R.p2.long = await edit('sy-mem', 8, '12345678'); R.p2.longBytes = await e(() => [8, 9, 10, 11].map(i => document.querySelector('#sy-mem td[data-i="' + i + '"]').textContent).join(' '));
    // ── (v242-pre7) in place, as a hex editor ──
    { const cells = (a, n) => e(([a, n]) => { const v = spin2sys.view('mem'); return Array.from({ length: n }, (_, k) => { const td = document.querySelector('#sy-mem td[data-i="' + (a - v.addr + k) + '"]'); return td ? td.textContent : '--'; }).join(' '); }, [a, n]);
      const box = () => e(() => { const x = document.querySelector('#sy-mem .sy-edit'), v = spin2sys.view('mem'); if (!x) return 'closed'; const td = [...document.querySelectorAll('#sy-mem td[data-i]')].find(t => Math.abs(t.getBoundingClientRect().left - x.getBoundingClientRect().left) < 6 && Math.abs(t.getBoundingClientRect().top - x.getBoundingClientRect().top) < 6);
        return '[' + x.value + '|' + x.placeholder + '] at ' + (td ? '$' + (v.addr + (+td.dataset.i)).toString(16).toUpperCase() : '?'); });
      const press = async i => { const bx = await e(i => { const r = document.querySelector('#sy-mem td[data-i="' + i + '"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, i); await pg.mouse.click(bx.x, bx.y); await pg.waitForTimeout(150); };
      const T = R.type = {}; await e(() => spin2sys.open('mem', 0, { space: 'hub', addr: 0x3000 })); await pg.waitForTimeout(500);
      await press(2); T.open = await box(); await pg.keyboard.type('1234'); await pg.waitForTimeout(400); T.four = await cells(0x3000, 6) + ' ' + await box();
      await pg.keyboard.type('5 '); await pg.waitForTimeout(400); T.digitSpace = await cells(0x3000, 6) + ' ' + await box();
      await pg.keyboard.type(' AB'); await pg.waitForTimeout(400); T.skip = await cells(0x3000, 8) + ' ' + await box();
      await pg.keyboard.press('Backspace'); await pg.keyboard.press('Backspace'); await pg.keyboard.type('CD'); await pg.waitForTimeout(400); T.back = await cells(0x3000, 8) + ' ' + await box();
      await pg.keyboard.press('ArrowDown'); await pg.keyboard.type('7'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(400); T.down = await cells(0x3010, 8) + ' ' + await box();
      await press(254); await pg.keyboard.type('11223344'); await pg.waitForTimeout(700); T.pageEnd = await e(() => document.querySelector('#sy-mem .sy-maddr').value) + ' ' + await cells(0x30FE, 4) + ' ' + await box(); await pg.keyboard.press('Escape');
      await e(() => spin2sys.open('mem', 0, { space: 'lut', addr: 0 })); await pg.waitForTimeout(500); await press(13); await e(() => { const x = document.querySelector('#sy-mem .sy-edit'); x.value = 'DEADBEEF 0123_4567 89'; x.dispatchEvent(new Event('input', { bubbles: true })); }); await pg.waitForTimeout(500); T.paste = await cells(13, 3) + ' ' + await box();
      await pg.keyboard.press('Tab'); await pg.waitForTimeout(400); T.tab = await cells(13, 3) + ' ' + await box(); await pg.keyboard.press('Escape');
      R.typing = T.open === '[|00] at $3002' && T.four === '00 00 12 34 00 00 [|00] at $3004' && T.digitSpace === '00 00 12 34 05 00 [|00] at $3005' && T.skip === '00 00 12 34 05 00 AB 00 [|00] at $3007' && T.back === '00 00 12 34 05 CD AB 00 [|AB] at $3006'
        && T.down === '00 00 00 00 00 00 07 00 closed' && T.pageEnd === '$03010 11 22 33 44 [|00] at $3102' && T.paste === 'DEADBEEF 01234567 00000000 [89|00000000] at $F' && T.tab === 'DEADBEEF 01234567 00000089 [|00000000] at $10'; }
    await e(() => spin2vp2.stop()); await pg.waitForTimeout(400);
    if (!docked) {
      // ── the P1: Spin that waits for hub $7000 to be other than 0, then drives P8 high and idles; its cog 0's DIRA and OUTA written for P9; what cannot be written says so ──
      await e(() => PropellerBench.open('poke.spin', 'CON _clkmode = xtal1 + pll16x\n    _xinfreq = 5_000_000\nPUB go\n  repeat until long[$7000]\n  dira[8]~~\n  outa[8]~~\n  repeat\n', { top: true, replace: true }));
      await e(async () => { for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
      await e(() => document.getElementById('vp2-run').click());
      await pg.waitForFunction(() => document.body.dataset.chip === 'p1' && spin2vp2.state && spin2vp2.state.running, null, { timeout: 30000 }).catch(() => {}); await pg.waitForTimeout(1500);
      await e(() => { spin2sys.open('pinmap'); spin2sys.open('p1mem', 0, { space: 'hub', addr: 0x7000 }); }); await pg.waitForTimeout(700);
      R.p1 = { before: await lvl() & 0x300 }; if (process.env.DBG) console.log(await e(() => JSON.stringify([spin2vp2.state && spin2vp2.state.chip, spin2vp2.state && spin2vp2.state.seconds, !!document.querySelector('#sy-p1mem'), document.querySelector('#sy-p1mem') && (() => { const v = spin2sys.view('p1mem'); try { P1Win.RENDER.p1mem(v); return [v && v.space, v && v.addr, v && v.at, v && v.error, document.querySelector('#sy-p1mem .xs-cap').textContent, document.querySelectorAll('#sy-p1mem td[data-i]').length, document.querySelector('#sy-p1mem .sy-maddr').value]; } catch (x) { return String(x); } })()])));
      R.p1.hub = await edit('sy-p1mem', 0, '1'); R.p1.afterHub = await lvl() & 0x300;
      await space('sy-p1mem', 'cog', 0x180); R.p1.dira = await edit('sy-p1mem', 0x1F6 - 0x180, '300'); R.p1.outa = await edit('sy-p1mem', 0x1F4 - 0x180, '300'); R.p1.afterReg = await lvl() & 0x300;
      R.p1.cnt = await edit('sy-p1mem', 0x1F1 - 0x180, null); R.p1.ctra = await edit('sy-p1mem', 0x1F8 - 0x180, null);
      await e(() => spin2sys.open('p1mem', 3, { space: 'cog', addr: 0 })); await pg.waitForTimeout(450); R.p1.ram = await edit('sy-p1mem', 16, 'DEADBEEF');
      await space('sy-p1mem', 'hub', 0x8000); R.p1.rom = await edit('sy-p1mem', 0, null);
    }
    const ok = x => x && x.ed && x.ed.tag === 'INPUT' && x.ed.off <= 8 && !x.open, p2 = R.p2, p1 = R.p1;
    const okP2 = p2.before === 0 && ok(p2.hub) && p2.hub.ed.text === '' && p2.hub.now === '01' && p2.afterHub === 0x100 && ok(p2.word) && p2.wordBytes === 'CA FE 00' && ok(p2.long) && p2.longBytes === '12 34 56 78' && ok(p2.lut) && p2.lut.now === '00000001' && p2.afterLut === 0x300 && ok(p2.reg) && p2.reg.now === 'FFFF0000' && p2.afterReg === 0x700
      && p2.bad.ed && p2.badText === '[]' && p2.afterEsc === false && R.typing === true;
    if (docked) check('the Memory window writes memory, DOCKED too (v242-pre6): with the windows in the dock the box opens over the long that was pressed (within 8 px) and the three writes work as they do floating',
      okP2, R);
    else check('THE MEMORY WINDOW WRITES MEMORY (v242-pre6; Chip: "Is there a way to write to cog/lut/hub memory in the simulator?" ... "yes, please"): a value is pressed, a box opens on it, hex typed and Enter writes it - IN PLACE, AS A HEX EDITOR (v242-pre7; Chip: "when two digits or a space is entered, it goes to the next location"): two digits fill a hub byte, it is written and the box is on the next (1234 writes $12 $34 and stands on the third); a digit and a space write that digit ($05) and move on; a space alone moves on; Backspace on an empty box goes back; the arrows move it; typing past the last row scrolls the table a row; eight digits fill a register or a LUT long, pasted hex fills long after long and Tab writes the rest; nothing but hex goes in. On a running Virtual P2 a hub byte ($1000 := 1: the program\'s loop reads the long there and drives P8; the hub is shown and written a byte at a time - Chip: "hub RAM needs to be shown as bytes, not longs" - four digits typed are two bytes in the order typed), a LUT long (5 := 1, typed $0000_0001: P9) and a cog register ($00A := $FFFF0000: P10), each shown in the table at once; Esc leaves it. On a running Virtual P1: a hub byte ($7000 := 1: the Spin program, waiting for it, goes on and drives P8), cog 0\'s DIRA and OUTA ($300: P9 goes high beside P8), a long of a stopped cog\'s RAM; and what cannot be written says so in the box\'s place - CNT is read-only, CTRA not from here, the ROM cannot be written',
      okP2 && p1 && p1.before === 0 && ok(p1.hub) && p1.afterHub === 0x100 && ok(p1.dira) && p1.dira.now === '00000300' && ok(p1.outa) && p1.afterReg === 0x300 && p1.outa.now === '00000300' && ok(p1.ram) && p1.ram.now === 'DEADBEEF'
      && p1.cnt.ed && p1.cnt.ed.tag === 'DIV' && /CNT is read-only/.test(p1.cnt.ed.text) && p1.ctra.ed && /CTRA: not from here/.test(p1.ctra.ed.text) && p1.rom.ed && /the ROM cannot be written/.test(p1.rom.ed.text), R);
    await pg.close();
  }
};
if (require.main === module) (async () => {
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1))); };
  const { chromium } = require('playwright'); const b = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}), ctx = await b.newContext();
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
