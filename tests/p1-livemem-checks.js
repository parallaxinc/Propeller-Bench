// (v267-pre13; Chip's order of 30 Dec 2026, items 3 and 4) The real P1's debugger against the simulated chip (as tests/p1-watchpool-checks.js):
// A WATCHED PASM COG THAT RUNS SHOWS ITS REGISTERS LIVE in the Memory window - each read by the cog itself as it passes its watch - and takes a
// value typed there; and THE STRAY NOTE: a watch mark in another tab's file, one this build does not hold, says nothing.
// Called from run.js; also alone: node tests/p1-livemem-checks.js
const path = require('path');
const SRC = `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
PUB main
  cognew(@entry, 0)
  repeat
DAT
        org 0
entry   mov acc, #0
loop    add acc, #1
        mov seen, lim
        add sum, seen
        jmp #loop
lim     long 7
acc     long 0
seen    long 0
sum     long 0
`;
const OTHER = `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
PUB main
  cognew(@go, 0)
  repeat
DAT
        org 0
go      add x, #1
        add x, #2
        add x, #3
        jmp #go
x       long 0
`;
module.exports = async function p1LiveMemChecks(ctx, DIST, check) {
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.setViewportSize({ width: 1400, height: 1000 });
  await page.addInitScript({ path: path.join(__dirname, 'fake-p2.js') });
  await page.addInitScript({ path: path.join(__dirname, 'lib', 'p1chip.js') });
  await page.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} window.__p1dbgTimeout = 1500; });
  await page.goto(DIST); await page.waitForFunction(() => window.editor && window.spin2download && window.spin2project && window.spin2p1dbg);
  const ev = (fn, arg, ms = 150000) => Promise.race([page.evaluate(fn, arg), new Promise(r => setTimeout(() => r({ timedOut: true }), ms))]);
  await ev(() => {
    const src = id => document.getElementById(id).textContent;
    const mk = new Function(src('p1rom-src') + '\n' + src('p1sim-src') + '\nreturn { P1, rom: Uint8Array.from(atob(P1_ROM_B64), c => c.charCodeAt(0)) };')();
    Object.assign(__fakeP2, { chip: 'p1', p1Run: (ram, push) => {
      const chip = P1Chip(mk.P1, mk.rom, ram, { baud: 115200 }); let on = true; window.__chip = chip;
      const tick = () => { if (!on) return; const t = performance.now(), acc = []; while (performance.now() - t < 12) acc.push(...chip.run(100000)); if (acc.length) push(new Uint8Array(acc)); setTimeout(tick, 0); }; tick();
      return { write: b => chip.write(b), stop: () => { on = false; } };
    } });
  });
  const lineIn = (t, re) => t.split('\n').findIndex(l => re.test(l)) + 1;
  const wl = lineIn(SRC, /add sum, seen/), ol = lineIn(OTHER, /add x, #3/);
  // a second tab, NOT part of the build, with a watch mark of its own - then the program, as the top file, with its mark
  await ev(src => spin2project.openFile({ name: 'elsewhere.spin' }, new TextEncoder().encode(src), { asTop: false }), OTHER); await page.waitForTimeout(300);
  const otherMark = await ev(l => { editor.toggleWatch(l - 1); return editor.watches.has(l - 1); }, ol);
  await ev(src => spin2project.openFile({ name: 'livemem.spin' }, new TextEncoder().encode(src), { asTop: true }), SRC); await page.waitForTimeout(300);
  await ev(l => { const b = document.getElementById('tb-p1pasm'); if (!b.checked) b.click(); editor.toggleWatch(l - 1); }, wl);
  await ev(() => { spin2p1dbg.start(); });
  await page.waitForFunction(() => spin2p1dbg.active && spin2p1dbg.session && spin2p1dbg.session.pwatches && spin2p1dbg.session.pwatches.length >= 1, null, { timeout: 150000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const n = await ev(l => { const s = spin2p1dbg.session; if (!s) return { none: true, status: document.getElementById('bp-status').textContent };
    const notes = s.pnotes(), before = (s.pextra || []).slice(); s._wantFrom([['livemem.spin', 5], ['livemem.spin', l]]); const told = (s.pextra || []).slice(); s._wantFrom([['elsewhere.spin', 9], ['livemem.spin', l]]); const quiet = (s.pextra || []).slice();
    return { notes, before, told, quiet, watches: s.pwatches.map(p => [p.cog, p.probe.line]), msgs: (document.getElementById('bp-msgs') || {}).innerText || '', status: document.getElementById('bp-status').textContent + ' ' + document.getElementById('p1d-status').textContent }; }, wl);
  check('real P1, THE STRAY NOTE (the COM6 trial of 29 Dec: "The watch mark on line 28 is not on a PASM program that is debugged." at every call): a watch mark in ANOTHER TAB\'s file, one this build does not hold, says nothing - the cog is watched at its own mark and no note speaks of a watch mark; a mark in a file OF the build that is on no debugged PASM program is told WITH ITS FILE',
    otherMark === true && n && n.watches && n.watches.length === 1 && n.watches[0][1] === wl && n.before.length === 0 && !/watch mark/i.test(n.notes.join(' ') + n.status + n.msgs) && n.quiet.length === 0 && n.told.length === 1 && /The watch mark on line 5 of livemem\.spin is not on a PASM program/.test(n.told[0]), { otherMark, n });
  // the registers, live
  const view = at => ev(async at => { const v = await spin2p1dbg.memView({ cog: 1, mem: { space: 'cog', addr: at } }); return v && { error: v.error, live: v.live, addr: v.addr, longs: v.longs, unread: v.unread, planted: v.planted, own: v.own, names: v.names, on: v.on }; }, at);
  const adr = await ev(() => { const s = spin2p1dbg.session, ps = s.pcogs.get(1), o = {}; for (const q of s.pnames(ps.image)) o[q.name] = q.addr; o.at = ps.probe.at; o.w = ps.planted.get(ps.probe.at).w >>> 0; o.base = ps.probe.base; return o; });
  const t0 = Date.now(); let v1 = await view(0); for (let i = 0; i < 6 && v1 && v1.live && Object.values(v1.unread || {}).includes('yet'); i++) v1 = await view(0);
  const took = Date.now() - t0, v2 = await view(0);
  check('real P1, A WATCHED COG THAT RUNS, in the Memory window: its registers are read while it runs (no stop) - the view says live with the watch\'s line, every one of the 128 shown is read, the watch\'s place shows the program\'s instruction (told as a watch\'s), the constant holds 7 and the copy of it 7, and the counter has moved on between two readings',
    !!v1 && !v1.error && !!v1.live && v1.live.line === wl && Object.keys(v1.unread || {}).length === 0 && v1.longs[adr.lim] === 7 && v1.longs[adr.seen] === 7 && v1.planted && v1.planted[adr.at] && v1.planted[adr.at].watch === true && v1.longs[adr.at] === adr.w && !!v2 && !!v2.live && v2.longs[adr.acc] !== v1.longs[adr.acc] && v1.names && v1.names[adr.acc] === 'acc',
    { took, adr, live: v1 && v1.live, unread: v1 && v1.unread, lim: v1 && v1.longs && v1.longs[adr.lim], acc1: v1 && v1.longs && v1.longs[adr.acc], acc2: v2 && v2.longs && v2.longs[adr.acc], err: v1 && v1.error });
  let vt = await view(0x180); for (let i = 0; i < 6 && vt && vt.live && Object.values(vt.unread || {}).includes('yet'); i++) vt = await view(0x180);
  const un = (vt && vt.unread) || {};
  check('real P1, a running watched cog\'s top registers: PAR, CNT, INA and INB are NOT READ (dashes, with the reason) - everything else is, DIRA and OUTA among them; the debugger\'s own are marked from the watch\'s stub to $1EF',
    !!vt && !!vt.live && un[0x1F0] === 'spr' && un[0x1F1] === 'spr' && un[0x1F2] === 'spr' && un[0x1F3] === 'spr' && Object.keys(un).length === 4 && vt.own && vt.own[0] === adr.base && vt.own[1] === 0x1EF, { un, own: vt && vt.own, base: adr.base });
  // a value written while it runs
  const wr = await ev(async a => { const s = spin2p1dbg.session, out = {}; try { out.ok = await s.pliveWrite(1, a.lim, 12345); } catch (e) { out.err = e.message; }
    for (const [k, x] of [['par', 0x1F0], ['own', 0x1E8], ['place', a.at]]) { try { await s.pliveWrite(1, x, 1); out[k] = 'written'; } catch (e) { out[k] = e.message; } } out.running = !s.pstopped.has(1); return out; }, adr);
  await page.waitForTimeout(400); const v3 = await view(0);
  check('real P1, A VALUE WRITTEN TO A RUNNING WATCHED COG: the cog takes it as it passes its watch and goes on running - the constant is 12345 and the program\'s own copy of it follows; PAR, the debugger\'s own registers and the watch\'s place are refused with the reason',
    wr && wr.ok === true && wr.running === true && !!v3 && v3.longs[adr.lim] === 12345 && v3.longs[adr.seen] === 12345 && /read only/.test(wr.par) && /debugger/.test(wr.own) && /Pause the cog/.test(wr.place), { wr, lim: v3 && v3.longs && v3.longs[adr.lim], seen: v3 && v3.longs && v3.longs[adr.seen] });
  // the window itself
  await ev(() => { spin2sys.open('p1mem', 1, { space: 'cog', addr: 0x180 }); const w = document.getElementById('sy-p1mem'); if (w) w.dataset.side = 'real'; spin2p1dbg.memNow(); });
  await page.waitForFunction(() => { const w = document.getElementById('sy-p1mem'); return w && /running, watched on line/.test(w.innerText) && w.querySelectorAll('td.unread').length === 4 && !/[0-9A-F]{8}/.test([...w.querySelectorAll('td.unread')].map(t => t.textContent).join('')); }, null, { timeout: 20000 }).catch(() => {});
  const win = await ev(l => { const w = document.getElementById('sy-p1mem'); if (!w) return null; const un = [...w.querySelectorAll('td.unread')];
    return { cap: (/The real P1[^\n]*/.exec(w.innerText) || [''])[0], un: un.map(t => t.textContent), tip: un[0] && un[0].title, foot: /each register is read by the cog itself/.test(w.innerText), cells: w.querySelectorAll('table.sy-mem td[data-i]').length, own: w.querySelectorAll('td.dbgown').length }; }, wl);
  check('real P1, the Memory window on that cog: its head says "running, watched on line N", the four registers that are not read stand as dashes with the reason in their hover, the foot says how the values are read, and the window has its 128 places',
    !!win && new RegExp('running, watched on line ' + wl + '\\)').test(win.cap) && win.un.length === 4 && win.un.every(t => t === '--------') && /Pause the cog/.test(win.tip || '') && win.foot && win.cells === 128 && win.own > 0, win);
  // (v268-pre15; Chip, 31 Dec 2026: "I see a red underline is used to show a watch point. Could it be blue, like the watch marker in the source code?")
  { await ev(at => { spin2sys.open('p1mem', 1, { space: 'cog', addr: Math.min(at & ~7, 0x180) }); const w = document.getElementById('sy-p1mem'); if (w) w.dataset.side = 'real'; spin2p1dbg.memNow(); }, adr.at);
    await page.waitForFunction(() => !!document.querySelector('#sy-p1mem td.planted'), null, { timeout: 15000 }).catch(() => {});
    const u = await ev(at => { const w = document.getElementById('sy-p1mem'), ma = w.querySelector('td.sy-ma'), top = ma ? parseInt(ma.textContent.replace(/[^0-9A-Fa-f]/g, ''), 16) : -1; return [...w.querySelectorAll('td.planted')].map(td => ({ a: top + +td.dataset.i, watch: td.classList.contains('watch'), line: getComputedStyle(td).boxShadow, tip: /A watch is here/.test(td.title) })); }, adr.at);
    check('real P1, the Memory window: the watch\'s place is underlined in the watch mark\'s own blue - the ring in the code\'s margin, rgb(74, 163, 255) - and says "A watch is here" (Chip: "Could it be blue, like the watch marker in the source code?"); it was the breakpoint\'s red',
      u.length === 1 && u[0].a === adr.at && u[0].watch && /rgb\(74, 163, 255\)/.test(u[0].line) && /inset/.test(u[0].line) && u[0].tip, { u, at: adr.at }); }
  // (v269-pre2; the audit's 13) THE REAL P1'S MEMORY WINDOW HAS THE ROWS IT IS DRAGGED TO, as the Virtual chips' (tests/memrows-checks.js holds the drag
  // itself): 24 rows of the running watched cog's registers are 192 places read by the cog, 24 rows of the hub are 384 bytes read in one look
  { const win2 = async (sp, addr) => { await ev(([sp, addr]) => { spin2sys.open('p1mem', 1, { space: sp, addr }); const w = document.getElementById('sy-p1mem'); if (w) w.dataset.side = 'real'; spin2p1dbg.memNow(); }, [sp, addr]); };
    const look = () => ev(() => { const w = document.getElementById('sy-p1mem'), t = w && w.querySelector('.sy-body table.sy-mem'), tr = t ? [...t.rows].filter(r => r.cells[0] && r.cells[0].tagName === 'TD') : [], v = spin2sys.view('p1mem'); return { lines: tr.length, first: tr[0] ? tr[0].cells[0].textContent : '', last: tr.length ? tr[tr.length - 1].cells[0].textContent : '', cap: w ? w.querySelector('.xs-cap').textContent : '', real: !!(v && v.real), rows: v && v.rows, longs: v && v.longs ? v.longs.length : 0, live: !!(v && v.live), unread: w ? w.querySelectorAll('td.unread').length : -1, scroll: w ? w.scrollHeight - w.clientHeight : -1 }; });
    await win2('cog', 0); await ev(() => spin2sys.rows('p1mem', 24)); await ev(() => spin2p1dbg.memNow());
    await page.waitForFunction(() => { const v = spin2sys.view('p1mem'); return v && v.real && v.rows === 24 && v.space === 'cog' && document.querySelectorAll('#sy-p1mem .sy-body table.sy-mem tr').length === 25; }, null, { timeout: 20000 }).catch(() => {}); const rc = await look();
    await win2('hub', 0); await page.waitForFunction(() => { const v = spin2sys.view('p1mem'); return v && v.real && v.rows === 24 && v.space === 'hub' && document.querySelectorAll('#sy-p1mem .sy-body table.sy-mem tr').length === 25; }, null, { timeout: 20000 }).catch(() => {}); const rh = await look();
    await ev(() => spin2sys.rows('p1mem', 16)); await ev(() => spin2p1dbg.memNow()); await page.waitForFunction(() => { const v = spin2sys.view('p1mem'); return v && v.rows === 16 && document.querySelectorAll('#sy-p1mem .sy-body table.sy-mem tr').length === 17; }, null, { timeout: 20000 }).catch(() => {}); const r16 = await look();
    check('real P1, THE MEMORY WINDOW WITH 24 ROWS (the audit\'s 13: "dragged taller for more rows"): the running watched cog\'s registers are 192 places from $000 to $0BF, read by the cog as before; the hub is 24 rows, 384 bytes, $0000 to $017F, read from the chip; nothing scrolls inside the window; back at 16 rows it reads 256 bytes again',
      rc.lines === 24 && rc.real && rc.rows === 24 && rc.longs === 192 && rc.live && /\$000 \.\. \$0BF/.test(rc.cap) && rh.lines === 24 && rh.real && rh.longs === 96 && /\$0000 \.\. \$017F/.test(rh.cap) && rh.last === '$0170' && rh.scroll <= 1 && r16.lines === 16 && r16.longs === 64, { rc, rh, r16 }); }
  // Pause: the registers themselves
  await ev(() => spin2p1dbg.session.ppause(1)); await page.waitForFunction(() => spin2p1dbg.session && spin2p1dbg.session.pstopped.has(1), null, { timeout: 30000 }).catch(() => {});
  const vs = await view(0x180);
  check('real P1, the same cog paused at its watch: the view is the stopped cog\'s own again - not live, nothing unread, CNT read as the cog reads it', !!vs && !vs.live && !vs.error && !vs.unread && vs.longs[0x1F1 - 0x180] !== 0, { live: vs && vs.live, unread: vs && vs.unread, err: vs && vs.error });
  await ev(() => document.getElementById('p1d-end') && document.getElementById('p1d-end').click()); await page.waitForFunction(() => !spin2p1dbg.active, null, { timeout: 30000 }).catch(() => {});
  check('real P1, a running watched cog\'s registers: no page errors', errs.length === 0, errs);
  await page.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0, n = 0;
  await module.exports(ctx, 'file://' + path.resolve(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, detail) => { n++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '\n     ' + JSON.stringify(detail).slice(0, 2400))); if (!ok) bad++; });
  console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
