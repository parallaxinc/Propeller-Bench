// (v226-pre11) The real_board tool: an AI at the person's real P1, with their leave (src/board-ai.js; the tool is
// PropellerBench.tool('real_board', ...) and the Assistant pane's). The "real P1" is the fake port's P1 booter running
// the image it is given on src/p1sim.js, as in p1-realdebug-checks.js - so the loads, the debugger and the kernel are
// the real things. Called from run.js; also alone: node tests/board-ai-checks.js
const path = require('path'), fs = require('fs');
const D = path.join(__dirname, 'p1', 'dbg'), rd = n => fs.readFileSync(path.join(D, n), 'utf8');
const TALK = `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
OBJ
  ser : "FullDuplexSerial"
VAR
  long n
PUB main | c
  dira[16]~~
  ser.start(31, 30, 0, 115200)
  waitcnt(clkfreq / 50 + cnt)              ' (the fake port's chip starts the instant the load ends: a real one takes tens of ms)
  ser.str(string("hello", 13))
  repeat
    n++
    !outa[16]
    ser.str(string("n="))
    ser.dec(n)
    ser.tx(13)
    c := ser.rxcheck
    if c => 0
      ser.str(string("key "))
      ser.hex(c, 2)
      ser.tx(13)
`;
module.exports = async function boardAiChecks(ctx, DIST, check) {
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.addInitScript(() => { try { localStorage.setItem('spin2.dbgcol', '420'); } catch {} });      // (v264-pre8: the real P1's state is in the column beside the code - held wide here, so a row shows its value, its hex and its note as these checks read them)
  await page.addInitScript({ path: path.join(__dirname, 'fake-p2.js') });
  await page.addInitScript({ path: path.join(__dirname, 'lib', 'p1chip.js') });
  // (lane 10, 25 Dec 2026: "THE LEAVE IS KEPT" FAILED 6 OF 20 BESIDE OTHERS - THE OLD FLAKE; this is its cause, and the notes
  // behind this block were on its track: "the key was gone after the reload all the same".) THE TEST BROWSER LOSES THE WHOLE
  // localStorage OF THE PAGE WHEN A SCRIPT TOUCHES IT AT THE VERY START OF A RELOADED DOCUMENT - and three lines here did: the
  // two removals below and the note "PAGE OPENS, the key is ...". Measured by itself (LANES/LANE-10-REPORT.md has the
  // table): a small page that writes one key, waits 0.3 s and is reloaded has NOTHING stored in 4 to 7 rounds of 12 when an
  // init script reads the storage as the new document starts - for that page, for another page of the same context, and
  // after one more reload - and in 0 rounds of 424 when the storage is first touched after the page has loaded. Not the
  // app's doing: no removal and no clear() is seen, and it is the same with a page that has no script of its own.
  // So nothing here touches the storage before the page itself does: the two keys are taken out AT THE PAGE'S OWN FIRST USE
  // of the storage (the same fresh editor: the app reads its tabs after that), and the note of what a page finds is made then.
  await page.addInitScript(() => { window.__p1dbgTimeout = 1500; window.__boardAskMs = 700; window.__boardRefuseMs = 1200; });
  // (and "the browser remembers the port" is carried over a reload by an init script added before it - again(), below - not by a
  // note in sessionStorage read as the document starts: that read met the same loss the other way round, once in two runs of
  // the first mend - a note REMOVED before the reload was still there after it, the page took the port it should not have
  // known, and "ALLOW CHOOSES THE PORT" read "on CH343 1a86:55d3" for "no serial port is chosen yet")
  await page.addInitScript(() => { try { const P = Storage.prototype, rm = P.removeItem, st = P.setItem, cl = P.clear, gt = P.getItem;
    const log = t => st.call(sessionStorage, 'lvlog', (sessionStorage.getItem('lvlog') || '') + ' | ' + t);
    const note = (w, k) => { if (k === 'spin2.aiLeave') log(w + ' ' + String(new Error().stack).split('\n').slice(3, 7).map(x => x.trim().slice(0, 70)).join(' < ')); };
    let first = true; const firstUse = () => { if (!first) return; first = false; try { log('THE PAGE\'S FIRST USE OF THE STORAGE, the key is ' + gt.call(localStorage, 'spin2.aiLeave') + ' (' + localStorage.length + ' keys, ' + location.href.slice(-30) + ')'); rm.call(localStorage, 'spin2.tabs'); rm.call(localStorage, 'spin2.p1dbg.pasm'); } catch (e) {} };
    P.getItem = function () { if (this === localStorage) firstUse(); return gt.apply(this, arguments); };
    P.removeItem = function (k) { if (this === localStorage) { firstUse(); note('REMOVED', k); } return rm.apply(this, arguments); }; P.setItem = function (k) { if (this === localStorage) { firstUse(); note('set', k); } return st.apply(this, arguments); };
    P.clear = function () { if (this === localStorage) { firstUse(); note('CLEARED', 'spin2.aiLeave'); } return cl.apply(this, arguments); }; } catch {} });      // (v233: the failure of the v233 suite showed a set as the last write and no removal - the key was gone after the reload all the same; so clear() is watched too, and the key's value is noted as each page opens and just before each reload)      // (who writes and who removes the kept leave: said with a check that fails)      // (v230: a page opened again, the browser remembering the port)      // (v232: put in BEFORE the first goto - it was put in after, so the first page's writes and removals went unrecorded, and when the leave was lost before a reload the log came back empty)
  await page.goto(DIST); await page.waitForFunction(() => window.editor && window.spin2download && window.spin2project && window.spin2p1dbg && window.spin2board && window.PropellerBench);
  const ready = () => page.waitForFunction(() => window.editor && window.spin2download && window.spin2project && window.spin2p1dbg && window.spin2board && window.PropellerBench);
  const ev = (fn, arg, ms = 240000) => Promise.race([page.evaluate(fn, arg), new Promise(r => setTimeout(() => r({ timedOut: true }), ms))]);
  const chipUp = () => ev(() => {
    const src = id => document.getElementById(id).textContent;
    const mk = new Function(src('p1rom-src') + '\n' + src('p1sim-src') + '\nreturn { P1, rom: Uint8Array.from(atob(P1_ROM_B64), c => c.charCodeAt(0)) };')();
    Object.assign(__fakeP2, { chip: 'p1', p1Run: (ram, push) => {
      const chip = P1Chip(mk.P1, mk.rom, ram, { baud: 115200 }); let on = true; window.__chip = chip;
      const tick = () => { if (!on) return; const t = performance.now(), acc = []; while (performance.now() - t < 12) acc.push(...chip.run(100000)); if (acc.length) push(new Uint8Array(acc)); setTimeout(tick, 0); }; tick();
      return { write: b => chip.write(b), stop: () => { on = false; } };
    } });
  });
  await chipUp();
  const T = (a) => ev(a => PropellerBench.tool('real_board', a), a);
  const FDS = fs.readFileSync(path.join(__dirname, 'p1', 'FullDuplexSerial.spin'), 'latin1');
  await ev(({ FDS, TALK }) => { spin2build.addFile('FullDuplexSerial.spin', new TextEncoder().encode(FDS)); spin2project.openFile({ name: 'talk.spin' }, new TextEncoder().encode(TALK), { asTop: true }); }, { FDS, TALK });
  await page.waitForTimeout(300);

  // ── the person's leave ──
  const tools = await ev(() => PropellerBench.tools().find(t => t.name === 'real_board'));
  const s0 = await T({ action: 'state' });
  const r0 = await T({ action: 'load' });                                  // no port: the question is asked all the same (the person's Allow would open the list)
  const up0 = await ev(() => ({ ask: !document.getElementById('term-ai-ask').hidden, what: document.getElementById('term-ai-ask').textContent, top: document.getElementById('tb-aib').textContent }));
  await ev(() => document.getElementById('term-choose').click()); await page.waitForTimeout(200);
  const r1 = await T({ action: 'load' });                                  // asks; nobody answers in 0.7 s
  const up1 = await ev(() => ({ what: document.getElementById('term-ai-ask').textContent, ask: !document.getElementById('term-ai-ask').hidden, shown: getComputedStyle(document.getElementById('term-ai-ask')).display !== 'none', run: spin2download.running, box: document.getElementById('term-ai').checked }));
  await ev(() => document.getElementById('term-ai-no').click());
  const r2 = await T({ action: 'load' });                                  // refused a moment ago: not asked again
  const up2 = await ev(() => ({ ask: !document.getElementById('term-ai-ask').hidden, run: spin2download.running }));
  check('real_board: nothing touches the board without the person - state says not allowed and no port;  with none the first load raises the question all the same (at the top of the page, saying that Allow opens the list of ports) and with one chosen it names the port - Allow / Not now - and, unanswered, returns "waiting" with nothing loaded; after Not now the next call is refused without asking again',
    tools && s0 && s0.allowed === false && /none chosen/.test(s0.port) && r0 && r0.waiting === true && /no serial port is chosen yet/.test(r0.error) && up0.ask && /no serial port is chosen yet/.test(up0.what) && up0.top === 'AI board: asks' && r1 && / on CH343/.test(up1.what) && r1.waiting === true && r1.allowed === false && up1.ask && up1.shown && !up1.run && !up1.box && r2 && r2.allowed === false && /Not now/.test(r2.error) && !up2.ask && !up2.run, { s0, r0, up0, r1, up1, r2, up2 });
  await page.waitForTimeout(1300);
  const p3 = T({ action: 'load' });                                        // asks again (the refusal has lapsed); the person presses Allow
  await page.waitForFunction(() => !document.getElementById('term-ai-ask').hidden, null, { timeout: 5000 }).catch(() => {});
  await ev(() => document.getElementById('term-ai-yes').click());
  const r3 = await p3;
  const up3 = await ev(() => ({ box: document.getElementById('term-ai').checked, lit: document.body.classList.contains('ai-board'), ask: !document.getElementById('term-ai-ask').hidden }));
  check('real_board: Allow lets the waiting call go on - the program is loaded into the P1\'s RAM, the box "AI may use the board" is ticked and lit, the question gone',
    r3 && r3.loaded === true && /loaded into the P1's RAM/.test(r3.status) && up3.box && up3.lit && !up3.ask, { r3, up3 });

  // ── a plain load: its text, a key, waiting for text ──
  const w1 = await T({ action: 'wait', text: 'n=3', ms: 20000 });
  const t1 = await T({ action: 'text' });
  await T({ action: 'type', text: 'A' });
  const w2 = await T({ action: 'wait', text: 'key 41', ms: 20000 });
  const t2 = await T({ action: 'text', new: true });
  check('real_board: a plain load runs and talks - wait { text } ends on the text the program prints, text reads the Terminal (hello, n=1, n=2, n=3), type sends a key the program answers ("key 41"), and text new: true gives only what came since the last read',
    w1 && w1.ended === 'text' && t1 && /hello\nn=1\nn=2\nn=3/.test(t1.text) && w2 && w2.ended === 'text' && /key 41/.test(w2.new_text) && t2 && !/hello/.test(t2.text) && /key 41/.test(t2.text) && t2.from === t1.next, { w1, t1, w2, t2 });
  // (v230) text new: true keeps its place when the Terminal drops its oldest text (past 400,000 characters): 340,000 characters come and are
  // read, 90,000 more come - the front goes - and the next reads give exactly those, none lost (v229: the place landed at the END)
  const fedLines = (from, k) => ev(({ from, k }) => { let s = ''; for (let i = 0; i < k; i++) s += 'z=' + (from + i) + ' ' + '.'.repeat(60) + '\r\n'; const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    for (const f of spin2serial.listeners) f(u); return new Promise(r => requestAnimationFrame(() => setTimeout(r, 60))); }, { from, k });
  const readNew = async () => { let t = '', r, skipped = 0, calls = 0; do { r = await T({ action: 'text', new: true }); t += (r && r.text) || ''; skipped += (r && r.skipped) || 0; calls++; } while (r && r.more && calls < 80); return { t, skipped, calls }; };
  const zs = t => [...t.matchAll(/z=(\d+) /g)].map(m => +m[1]);
  await fedLines(1, 5000); const rn1 = await readNew(), gone1 = await ev(() => spin2download.textStart);
  await fedLines(5001, 1300); const rn2 = await readNew(), gone2 = await ev(() => spin2download.textStart), z1 = zs(rn1.t), z2 = zs(rn2.t);
  check('real_board: text new: true keeps its place when the Terminal drops its oldest text - 340,000 characters read (20,000 a call, `more` saying how many wait), 90,000 more make the front go, and the next reads give every one of the new lines, none skipped',
    z1.length === 5000 && z1[4999] === 5000 && rn1.calls > 10 && gone2 > gone1 && z2.length === 1300 && z2[0] === 5001 && z2.every((v, i) => v === 5001 + i) && !rn2.skipped, { calls: [rn1.calls, rn2.calls], z1: [z1.length, z1[0], z1[z1.length - 1]], z2: [z2.length, z2[0], z2[z2.length - 1]], gone: [gone1, gone2], skipped: rn2.skipped });
  await ev(() => document.getElementById('term-clear').click());
  const nodbg = await T({ action: 'pins' });
  const st = await T({ action: 'stop' });
  check('real_board: the debugger\'s actions say what is missing after a plain load (load with debug: true), and stop resets the P1', nodbg && /debug: true/.test(nodbg.error) && st && st.stopped && /P1 stopped/.test(st.status), { nodbg, st });

  // ── with the debugger: the assistant's own program, breakpoints, where, step, value, continue, pins, capture ──
  const S1 = rd('session.spin'), LED = rd('session_led.spin'), lineOf = (text, re) => text.split('\n').findIndex(l => re.test(l)) + 1, bl = lineOf(S1, /t := a \+ b/);
  await ev(LED => spin2build.addFile('session_led.spin', new TextEncoder().encode(LED)), LED);
  const t0 = Date.now();
  const L = await T({ action: 'load', source: S1, file: 'ai_board.spin', debug: true, breakpoints: [{ line: bl }] });
  const gap = Date.now() - t0;
  const w3 = await T({ action: 'wait', ms: 30000 });
  const tab = await ev(() => ({ top: spin2project.top && spin2project.top.name, bar: !document.getElementById('p1d-bar').hidden, mark: editor.debugLine }));
  const wh = w3 && w3.where;
  check('real_board: load with source and debug: true opens the program as the top file, sets its breakpoint, loads it with the debugger (not before 1.5 s after the stop) and wait returns the stop - file, line, the call stack add2 < main, and add2\'s a, b and t by name with the object\'s VAR; the person sees the same in the bar and the editor',
    L && L.loaded === true && L.breakpoints.some(b => b.line === bl) && gap >= 1400 && w3 && w3.ended === 'stop' && wh && wh.kind === 'Spin' && wh.line === bl && wh.stack.map(x => x.method).join('<') === 'add2<main' && wh.values.find(v => v.name === 'a') && wh.values.find(v => v.name === 'b').value >= 1 && wh.var.some(v => v.name === 'count') && tab.top === 'ai_board.spin' && tab.bar && tab.mark === bl - 1,
    { L, gap, w3, tab });
  // (v228-pre6) the Values mode by the tool: on, what the boxes on screen show at the stop, off again
  { const v1 = await T({ action: 'values', on: true, line: bl }), names = v1 && v1.lines && v1.lines[bl] ? v1.lines[bl].map(x => x.name) : [], aBox = v1 && v1.lines && v1.lines[bl] ? v1.lines[bl].find(x => x.name === 'a') : null;
    const lit = await ev(() => document.getElementById('p1d-values').getAttribute('aria-pressed')), v0 = await T({ action: 'values', on: false }), lit0 = await ev(() => document.getElementById('p1d-values').getAttribute('aria-pressed'));
    check('real_board, values: with the debugger on and add2 stopped, values { on: true, line } lights the Values button on the debugger\'s bar and gives the boxes over that line\'s names - t, a and b, a with a number (its own, or one per cog); on: false puts it out',
      v1 && v1.on === true && names.includes('a') && names.includes('b') && names.includes('t') && aBox && (/\d/.test(aBox.value || '') || (aBox.cogs && aBox.cogs.some(c => /\d/.test(c.value || '')))) && lit === 'true' && v0 && v0.on === false && lit0 === 'false', { v1, lit, v0, lit0 }); }
  const s1 = await T({ action: 'step', kind: 'over' });
  const v1 = await T({ action: 'value', names: ['t', 'a', 'b', 'count', 'name[1]', 'nosuch'] });
  const up = await T({ action: 'where', depth: 1 });
  const want = wh ? wh.values.find(v => v.name === 'a').value + wh.values.find(v => v.name === 'b').value : -1;
  check('real_board: step over goes to the next line and where shows it; value reads locals of the stopped method (t = a + b), a VAR and an array element by name, and says so for a name that is none; where depth: 1 is the caller\'s frame (main, with i and sum)',
    s1 && s1.stepped === 1 && s1.where.line === bl + 1 && v1 && new RegExp('= ' + want + '\\b').test(v1.values.t) && /count/.test(v1.values.count) && /98|"b"|\$62/.test(v1.values['name[1]']) && /no value/.test(v1.values.nosuch) && up && up.where.method === 'main' && up.where.values.some(v => v.name === 'sum'), { s1, v1, up, want });
  // (changing a value) the tool's set, and the panel's own: click the value, type, Enter
  const set1 = await T({ action: 'set', name: 't', value: 1000 });
  const set2 = await T({ action: 'set', name: 'name[1]', value: '$5A' });
  const setBad = [await T({ action: 'set', name: 'stk', value: 1 }), await T({ action: 'set', name: 'nosuch', value: 1 }), await T({ action: 'set', name: 't', value: 'ten' })];
  await T({ action: 'where' });
  await page.waitForFunction(() => [...document.querySelectorAll('#p1d-pane td.val[data-set]')].some(td => td.parentNode.querySelector('.n').textContent === 'b'), null, { timeout: 10000 }).catch(() => {});
  // (v260-pre9) the panel's field sits on the value it replaces: what is typed starts where the value's first character was, and the row is no higher
  { const ord = await ev(() => [...document.querySelectorAll('#p1d-pane .sy-ptr-go')].map(e => e.closest('tr') && e.closest('tr').querySelector('.n').textContent).filter(n => /^[PDV](BASE|CURR)$/.test(n || '')).slice(0, 5).join());
    const hd = await ev(() => { const t = document.querySelector('#p1d-pane .sy-ptr-go').closest('table'), h = t.previousElementSibling; return h && h.tagName + ':' + h.textContent; });
    check('real P1 debugger: "Spin pointers" lists PBASE, PCURR, VBASE, DBASE, DCURR - the order of every P1 display (v260-pre15), under that heading (pre20)', ord === 'PBASE,PCURR,VBASE,DBASE,DCURR' && hd === 'H4:Spin pointers', { ord, hd }); }
    const wd = await ev(() => [...document.querySelectorAll('#p1d-pane .sy-ptr-go')].map(e => e.closest('tr')).filter(tr => tr && /^[PDV](BASE|CURR)$/.test(tr.querySelector('.n').textContent)).slice(0, 5).map(tr => { const w = spinPtrText('p1', tr.querySelector('.n').textContent); return tr.querySelector('.h').textContent === w[0] && tr.title.startsWith(w[1]); }));
    check('real P1 debugger: the five have the wording every display uses, the longer one on hover (v260-pre16)', wd.length === 5 && wd.every(Boolean), wd);
  // (v260-pre17; Chip's picture: the notes cut off, no divider to drag) the panel's divider, and the notes whole
  { const g = () => ev(() => { const p = document.getElementById('p1d-pane'), r = document.getElementById('dbgcol-grip').getBoundingClientRect() /* (v264-pre8: the real P1's state is in the column beside the code - its divider is the column's) */, pr = p.getBoundingClientRect(), n = [...p.querySelectorAll('tr:has(.sy-ptr-go) td.h')];
      return { w: Math.round(pr.width), out: Math.round(document.getElementById('edcol').getBoundingClientRect().width), x: r.left + 3, y: r.top + r.height / 2, grip: r.width, notes: n.length, cut: n.filter(e => e.getBoundingClientRect().right > pr.right + 1 || e.scrollWidth > e.clientWidth + 1).length }; });
    const a = await g(); if (process.env.SHOT) { await page.screenshot({ path: '/tmp/real-usual.png' }); }
    await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + 50, a.y, { steps: 3 }); await page.mouse.move(a.x + 100, a.y, { steps: 3 }); await page.mouse.up();      /* (v268-pre6: the column is at the LEFT of the code, its divider at its right - a drag to the right widens it) */ await page.waitForTimeout(150); const b = await g(); if (process.env.SHOT) await page.screenshot({ path: '/tmp/real-wide.png' });
    await page.mouse.dblclick(b.x, b.y); await page.waitForTimeout(150); const c = await g();
    check('real P1 debugger: the divider at the column\'s right is dragged to the right - the column 100 px wider, the code narrower by as much; a double-click gives the column its own width (248: v269-pre10, More stands after the cog chips there; it was 216); the notes under "Spin pointers" are whole at the wide ones (v260-pre17; v264-pre8: the state is in the column beside the code)', a.grip === 6 && Math.abs(b.w - a.w - 100) <= 2 && Math.abs(a.out - b.out - 100) <= 2 && c.w === 248 && a.notes === 5 && a.cut === 0 && b.cut === 0, { a, b, c }); await ev(() => window.spin2dbgcol && spin2dbgcol.set(420)); await page.waitForTimeout(150); }
  await ev(() => { const td = [...document.querySelectorAll('#p1d-pane td.val[data-set]')].find(td => td.parentNode.querySelector('.n').textContent === 'b'); if (td) td.scrollIntoView({ block: 'center' }); }); await page.waitForTimeout(200);      // (v264-pre3: under the two-line control row the row stood at the pane's bottom edge, and opening its field scrolled it 4 px)
  const geoA = await ev(() => { const td = [...document.querySelectorAll('#p1d-pane td.val[data-set]')].find(td => td.parentNode.querySelector('.n').textContent === 'b'), rg = document.createRange(); rg.selectNodeContents(td); const t = rg.getBoundingClientRect(), row = td.parentNode.getBoundingClientRect(); window.__setTd = td; return { tl: t.left, tr: t.right, right: /right|end/.test(getComputedStyle(td).textAlign), rowH: row.height, rowTop: row.top }; });
  await ev(() => window.__setTd.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, button: 0 })));      // (v261, his word of 24 Dec: the field opens on a double click; one click flips hex / decimal)
  await page.waitForSelector('#p1d-pane input.p1d-set', { timeout: 5000 }).catch(() => {});
  const geoB = await ev(() => { const i = document.querySelector('#p1d-pane input.p1d-set'); if (!i) return null; const e = i.getBoundingClientRect(), s = getComputedStyle(i), row = i.closest('tr').getBoundingClientRect(); return { tl: e.left + parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft), tr: e.right - parseFloat(s.borderRightWidth) - parseFloat(s.paddingRight), right: /right|end/.test(s.textAlign), rowH: row.height, rowTop: row.top }; });
  check('the real P1 panel\'s field for a variable sits on the value: its text is set on the value\'s own side and edge (a number\'s last digit where it was, within half a pixel) and the row keeps its height', !!geoB && geoB.right === geoA.right && Math.abs(geoA.right ? geoB.tr - geoA.tr : geoB.tl - geoA.tl) < 0.6 && Math.abs(geoB.rowH - geoA.rowH) < 0.6 && Math.abs(geoB.rowTop - geoA.rowTop) < 0.6, { geoA, geoB });
  await page.keyboard.type('%1100100'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => !document.querySelector('#p1d-pane input.p1d-set') && /set to 100/.test(document.getElementById('bp-status').textContent), null, { timeout: 20000 }).catch(() => {});
  const afterSet = await T({ action: 'value', names: ['t', 'b', 'name[1]'] });
  const paneB = await ev(() => { const td = [...document.querySelectorAll('#p1d-pane td.val[data-set]')].find(td => td.parentNode.querySelector('.n').textContent === 'b'); return td && td.textContent; });
  const ret = await T({ action: 'step', kind: 'out' });      // add2 returns twice(t) / 2 = t: main's sum is then the 1000 that was set
  const sumNow = await T({ action: 'value', names: ['sum'] });
  check('changing a value: set writes a local of the stopped method (t = 1000) and a byte of a VAR array by name, and says what it reads back; an array without an index, a name that is none and a value that is no number are refused with the reason; in the panel, a click on b\'s value, %1100100 and Enter set it to 100 in the chip (the panel and value both show it); and the program runs on with them - add2 returns the 1000',
    set1 && /^t = 1000\b/.test(set1.now) && set1.size === 'long' && set2 && set2.size === 'byte' && /name\[1\] = 90/.test(set2.now) && /an array/.test(setBad[0].error) && /not a VAR or DAT name/.test(setBad[1].error) && /a number/.test(setBad[2].error)
    && afterSet && /^t = 1000\b/.test(afterSet.values.t) && /^b = 100\b/.test(afterSet.values.b) && paneB === '100' && ret && ret.stepped === 1 && sumNow && /^sum = 1000\b/.test(sumNow.values.sum), { set1, set2, setBad, afterSet, paneB, ret, sumNow });
  const c1 = await T({ action: 'continue', ms: 20000 });
  const pn = await T({ action: 'pins' });
  const hb = await T({ action: 'hub', addr: 0, len: 16 });
  check('real_board: continue { ms } returns the next stop (the breakpoint again); pins gives INA with the pins that are high; hub reads memory (the clock frequency at $0000: 80 MHz = 00 B4 C4 04)',
    c1 && c1.stopped === true && c1.where.line === bl && pn && /^\$[0-9A-F]{8}$/.test(pn.ina) && Array.isArray(pn.high_pins) && hb && /^\$0000: 00 B4 C4 04/.test(hb.bytes[0]), { c1, pn, hb });
  await T({ action: 'breakpoints', lines: [] });
  const c2 = await T({ action: 'continue' });
  const setLive = await T({ action: 'set', name: 'beats', value: -7, file: 'ai_board.spin', line: 9 });
  const cap = await T({ action: 'capture', us: 100, trigger: '16', pins: [16, 17] });
  const capBad = await T({ action: 'capture', clocks: 10 });
  const w16 = cap && cap.waves && cap.waves.P16 || '';
  check('real_board: with the breakpoints cleared the program runs (a VAR can be set while it does), and capture with a trigger on P16 gives 200 samples as waves (# high, _ low) that begin at P16\'s change, with the samples where each pin changes; a rate under 24 clocks is refused with the reason',
    c2 && c2.running && setLive && setLive.size === 'long' && /while the program runs/.test(setLive.note) && cap && cap.samples === 200 && w16.length === 200 && /^[#_]+$/.test(w16) && /#/.test(w16) && /_/.test(w16) && cap.trigger_came === true && cap.edges_at_sample.P16.length >= 1 && cap.waves.P17 && capBad && /24 clocks/.test(capBad.error), { c2, cap, capBad });
  // (v268; item 12 of the list of 31 Dec 2026) pause with a cog: that cog alone
  const p0 = await T({ action: 'pause', cog: 0 }), p5 = await T({ action: 'pause', cog: 5, ms: 600 });
  check('real_board: pause with a cog pauses THAT COG ALONE - cog 0 stops at its next statement and the answer says so and where; a cog that was never started is not stopped and the answer says why, the others left as they were',
    p0 && p0.stopped === true && /that cog alone was paused/.test(p0.note || '') && p0.where && p0.where.line > 0 && p5 && p5.stopped === false && /cog 5 did not stop/.test(p5.note || ''), { p0, p5 });
  const ps = await T({ action: 'pause' });
  const live = await T({ action: 'end_debug' });
  const after = await ev(() => ({ active: spin2p1dbg.active, bar: !document.getElementById('p1d-bar').hidden }));
  check('real_board: pause stops a Spin cog at its next statement and says where; end_debug takes the debugger out and the program runs on', ps && ps.stopped === true && ps.where && ps.where.line > 0 && live && live.ended && !after.active && !after.bar, { ps, live, after });

  // ── a PASM cog ──
  const P = rd('pasm.spin'), pl = lineOf(P, /wrlong\s+count, par/);
  await T({ action: 'stop' });
  const LP = await T({ action: 'load', source: P, file: 'ai_pasm.spin', debug: true, pasm: true, breakpoints: [{ line: pl }] });
  const wp = await T({ action: 'wait', ms: 30000 });
  const sp = await T({ action: 'step', count: 2 });
  const vp = await T({ action: 'value', names: ['count', 'DIRA', 'PAR', 'spins'] });
  const setP = await T({ action: 'set', name: 'count', value: 40 });
  const setPar = await T({ action: 'set', name: 'PAR', value: 0 });
  const cp = await T({ action: 'continue', ms: 20000 });
  // (v227-pre28) VALUES on the real P1, a PASM debug build, the PASM cog stopped: its names are its REGISTERS, read from the cog
  // (lane 10, 25 Dec 2026: THE PASM-BUILD CHECK BELOW FAILED 2 OF 22 BESIDE OTHERS - vpD: null, and "count": "-") vline read a line's
  // values a fixed 1.5 s after scrolling to it. Beside other units they were not drawn yet by then, or drawn as the dash of a
  // value still being asked of the board. need says what the check that asks is waiting for: names that must have been READ
  // (true: every value of the line); those are waited for, to 15 s, with the 1.5 s the least as before. Where a dash is what
  // the check expects (the plain build, further down) nothing is named and only the line's values being drawn is waited for.
  const vline = (l, need) => ev(async ([l, need]) => { const dd = spin2project.docs.find(x => x.name === 'ai_pasm.spin'); if (spin2project.active !== dd) spin2project.activate(dd); editor.scroller.scrollTop = Math.max(0, editor.tops[l - 1] - 60); await new Promise(r => setTimeout(r, 1500)); for (let t0 = Date.now(); Date.now() - t0 < 15000;) { const a = editor.valueMarks && editor.valueMarks.lines && editor.valueMarks.lines.get(l - 1), nm = k => editor.buf.lines[l - 1].slice(k.s, k.e); if (a && a.length && (!need || (need === true ? !a.some(k => k.dot) : need.every(n => a.some(k => nm(k) === n && !k.dot))))) break; await new Promise(r => setTimeout(r, 50)); } const m = editor.valueMarks, a = m && m.lines && m.lines.get(l - 1); return a ? a.map(k => [editor.buf.lines[l - 1].slice(k.s, k.e), k.dot ? '-' : k.text]) : null; }, [l, need || null]);
  await ev(() => spin2values.set(true)); await page.waitForFunction(() => editor.valuesMode, null, { timeout: 15000 }).catch(() => {});
  const vpI = await vline(pl, ['count']), vpD = await vline(lineOf(P, /^count\s+long/), true); await ev(() => { spin2values.set(false); editor.scroller.scrollTop = 0; });
  const vnum = (a, n) => { const x = (a || []).find(x => x[0] === n); return x ? x[1] : undefined; };
  check('Values on the real P1, a PASM debug build with the PASM cog stopped at its breakpoint: count over "wrlong count, par" and over its own line "count long 0" is the cog\'s REGISTER (a number that has counted up), not the hub copy',
    +vnum(vpI, 'count') > 0 && vpD && vpD.length === 1 && vpD[0][1] === vnum(vpI, 'count'), { vpI, vpD });
  // (v229-pre1) the AI's values gives a reading of its own: a stopped PASM cog's register is there at the FIRST look (it was a
  // dash: the registers come in an exchange of their own), and right after the register is changed the new value (it was one
  // reading old - found on the QuickStart after a step)
  { const al = lineOf(P, /^acc\s+long/), box = v => { const a = v && v.lines && v.lines[al]; let k = a && a[0]; if (!k && v && v.lines) for (const x of Object.values(v.lines)) { k = x.find(y => y.name === 'acc'); if (k) break; }      /* (set shows the cog's place: acc's own line may be out of view then - acc in an instruction is the same register) */ return k ? (k.unreadable ? 'dash' : k.cogs ? k.cogs.map(c => c.cog + ':' + c.value).join() : k.value) : null; };
    const va = await T({ action: 'values', on: true, line: al }), b1 = box(va);
    const sa = await T({ action: 'set', name: 'acc', value: 777 }), vb = await T({ action: 'values', line: al }), b2 = box(vb);      // (line: v259-pre8 - set shows the cog's place, and with the call path's strip acc was then just out of view)
    await T({ action: 'values', on: false }); await ev(() => { editor.scroller.scrollTop = 0; });
    check('real_board values, a PASM cog stopped: the first look has acc as the cog\'s register (a number with the cog\'s tag, not a dash), and the look right after set acc = 777 reads 777', /^1:\d+$/.test(b1 || '') && sa && sa.now === 777 && b2 === '1:777', { b1, b2, sa }); }
  // (a DAT name is a cog register too) stopped: the register first, then the hub copy; running: said, not a 0 from hub
  const cl = lineOf(P, /^count\s+long/);
  const hvS = await ev(async l => { const r = await editor.debugValue(l - 1, 'count', null); return r && { title: r.title, detail: r.detail, note: r.note }; }, cl);
  const tvS = await T({ action: 'value', cog: 0, names: ['count'], file: 'ai_pasm.spin', line: cl });
  const so = await T({ action: 'step', kind: 'out' });
  check('real_board: pasm: true debugs a PASM cog - the stop is in cog 1 (PASM) at the breakpoint with C, Z and the program\'s named registers (count 1); step count: 2 runs two instructions; value reads a register and DIRA of that cog, PAR the same as where gave it (the panel draws while the tool reads: the two must not cross), and a Spin VAR by name; set writes a register of the stopped cog (count 40: the next stop has 41) and refuses PAR; out is refused for PASM',
    LP && LP.loaded && LP.debug.pasm && wp && wp.ended === 'stop' && wp.where.kind === 'PASM' && wp.where.cog === 1 && wp.where.line === pl && wp.where.registers.find(r => r.name === 'count').value === 1 && sp && sp.stepped === 2 && sp.lines.join() === [pl + 1, lineOf(P, /^twice\s/)].join()
    && vp && vp.values.count.value === 1 && vp.values.DIRA.hex === '$00010000' && vp.values.PAR.value > 16 && wp.where.cog_registers.PAR === vp.values.PAR.hex && sp.where.cog_registers.PAR === vp.values.PAR.hex && /^spins = \d+/.test(vp.values.spins) && setP && setP.now === 40 && /read-only/.test(setPar.error) && cp && cp.stopped && cp.where.registers.find(r => r.name === 'count').value === 41 && so && /no Out/.test(so.error), { LP, wp, sp, vp, setP, setPar, cp, so });
  await T({ action: 'breakpoints', lines: [] }); await T({ action: 'continue' }); await page.waitForTimeout(400);
  const hvR = await ev(async l => { const r = await editor.debugValue(l - 1, 'count', null); return r && { title: r.title, detail: r.detail, note: r.note }; }, cl);
  const tvR = await T({ action: 'value', names: ['count'], file: 'ai_pasm.spin', line: cl });
  check('a PASM program\'s name is shown as the cog\'s register as well as the hub long: with the cog stopped, hovering count gives the register\'s value (41) with "cog 1 register $..." first and the hub long (still 0) as the hub copy, and the tool\'s value the same; with the cog running, both say the cog is running and its register cannot be read - not the hub\'s 0 as if it were the count',
    hvS && hvS.title === 'count = 41' && /^cog 1 register \$0[0-9A-F]{2}: 41 /.test(hvS.detail[1]) && hvS.detail.some(t => /^hub copy \$[0-9A-F]{4}:\s+0 /.test(t)) && hvS.note === 'cog 1 · stopped' && tvS && /count = 41 \| DAT long \| cog 1 register/.test(tvS.values.count)
    && hvR && /^count: cog 1 register \$0/.test(hvR.title) && /the cog is running/.test(hvR.detail[1]) && hvR.detail.some(t => /^hub copy/.test(t)) && hvR.note === 'running' && tvR && /the cog is running/.test(tvR.values.count), { hvS, tvS, hvR, tvR });
  await T({ action: 'stop' });

  // ── (a PASM cog watched live) Watch: the cog reports its registers each pass and runs on; it can then be paused. Auto-continue: stops shown and sent on ──
  await T({ action: 'load', source: P, file: 'ai_pasm.spin', debug: true, pasm: true, breakpoints: [{ line: pl }] });
  await T({ action: 'wait', ms: 30000 });
  const btn0 = await ev(() => { const b = document.getElementById('p1d-watch'); return { shown: !b.hidden && getComputedStyle(b).display !== 'none', off: b.disabled, text: b.textContent }; });
  const wa = await T({ action: 'watch' });
  await page.waitForTimeout(700);
  const wr1 = await T({ action: 'watch' }); await page.waitForTimeout(500); const wr2 = await T({ action: 'watch' });
  const wv = await T({ action: 'value', names: ['count', 'shared'], file: 'ai_pasm.spin', line: cl });
  await page.waitForFunction(() => /running, watched at line/.test(document.getElementById('p1d-pane').innerText) && /\d/.test((document.querySelector('#p1d-pane table.p1d-watch [data-w="0"]') || {}).textContent || ''), null, { timeout: 15000 }).catch(() => {});
  const wpane = await ev(() => ({ pane: document.getElementById('p1d-pane').innerText, hidden: document.getElementById('p1d-pane').hidden, bar: document.getElementById('p1d-status').textContent, bps: spin2project.breakpoints().length, run: document.getElementById('p1d-run').textContent }));
  const V1 = wr1 && wr1.watched && wr1.watched[0].values, V2 = wr2 && wr2.watched && wr2.watched[0].values;
  check('Watch: with the PASM cog stopped at a breakpoint the button is there; watch takes the breakpoint out and the cog runs on, reporting its named registers each pass - read twice they have moved on (count grows) and each reading is whole and of one pass (dbl = count x (count - 1), acc under 1000; the moved instruction runs too - the Spin VAR it writes follows count), value gives count live, and the panel shows them under "running, watched at line N"',
    btn0.shown && !btn0.off && btn0.text === 'Watch' && wa && wa.watching === true && wa.debug.running && wa.debug.watched[0].cog === 1 && wa.debug.watched[0].line === pl && wa.debug.watched[0].registers.includes('count')
    && V1 && V2 && V2.count > V1.count && V1.count > 1 && !wr1.watched[0].stale && [V1, V2].every(v => BigInt.asUintN(32, BigInt(v.dbl)) === BigInt.asUintN(32, BigInt(v.count) * BigInt(v.count - 1)) && v.acc < 1000) && V2.acc >= 0 && V2.acc < 1000 && V2.mask === 65536 && V2.limit === 1000
    && wv && /^count = \d+ \| DAT long \| cog 1 register \$0[0-9A-F]{2}: \d+ .*live/.test(wv.values.count) && /^shared = \d+/.test(wv.values.shared) && +/= (\d+)/.exec(wv.values.shared)[1] >= V2.count - 1
    && !wpane.hidden && /cog 1 · running, watched at line/i.test(wpane.pane) && /count\s+\d+/.test(wpane.pane) && wpane.bps === 0 && wpane.run === 'Pause', { btn0, wa, V1, V2, wv, wpane });
  // (Chip, 04:23: whichever register is hovered over) a name that is NOT on the watch's list, and the cog's own DIRA, from the running cog
  const wOnly = await T({ action: 'pause', cog: 1, ms: 20000 }); await T({ action: 'unwatch', cog: 1 }); const wNar = await T({ action: 'watch', cog: 1, names: ['count'] }); await page.waitForTimeout(400);
  const hvA = await ev(async l => { const r = await editor.debugValue(l - 1, 'dbl', null); return r && { title: r.title, detail: r.detail, note: r.note }; }, lineOf(P, /^dbl\s+long/));
  const hvD = await ev(async l => { const r = await editor.debugValue(l - 1, 'dira', null); return r && { title: r.title, detail: r.detail, note: r.note }; }, pl);
  const tvA = await T({ action: 'value', names: ['acc', 'DIRA'], file: 'ai_pasm.spin', line: cl });
  check('Watch: ANY register of the watched cog can be asked for as it runs - with only count on the watch\'s list, hovering dbl gives its value from the running cog ("cog 1 register ...: N - live"), hovering DIRA gives that cog\'s own ($00010000), and the tool\'s value reads acc and DIRA the same way',
    wOnly && wOnly.stopped && wNar && wNar.watching && wNar.debug.watched[0].registers.join() === 'count' && hvA && /^dbl = -?\d+$/.test(hvA.title) && /^cog 1 register \$0[0-9A-F]{2}: -?\d+ .*live/.test(hvA.detail[1]) && hvA.note === 'cog 1 · watched' && hvD && hvD.title === 'DIRA = $00010000' && hvD.note === 'cog 1 · watched'
    && tvA && /^acc = \d+ \| DAT long \| cog 1 register .*live/.test(tvA.values.acc) && tvA.values.DIRA.hex === '$00010000', { wOnly: wOnly && wOnly.stopped, wNar, hvA, hvD, tvA });
  const wps = await T({ action: 'pause', cog: 1, ms: 20000 });
  const R = n => wps && wps.where && wps.where.registers && (wps.where.registers.find(r => r.name === n) || {}).value, big = BigInt.asUintN(32, BigInt(R('count') || 0) * BigInt((R('count') || 0) - 1));
  const wst = await T({ action: 'step', cog: 1 });
  const wc = await T({ action: 'continue' }); await page.waitForTimeout(600); const wr3 = await T({ action: 'watch' });
  if (wc && wc.debug && wc.debug.stopped.length) await T({ action: 'continue' });
  const wps2 = await T({ action: 'pause', cog: 1, ms: 20000 });
  const pcog = r => r && r.debug && r.debug.stopped.find(x => x.kind === 'PASM');
  const un = await T({ action: 'unwatch', cog: 1 });
  const btn1 = await ev(() => document.getElementById('p1d-watch').textContent);
  check('Watch: a watched PASM cog can be PAUSED - it stops at its watch (the watched line, that instruction not yet run; after half a million watched passes its registers are what the program makes them: dbl = count x (count - 1)), Step goes on from there, Continue runs it on still watched (count further on), a second pause stops it again; unwatch there takes the watch out',
    wps && wps.stopped === true && pcog(wps) && pcog(wps).cog === 1 && pcog(wps).line === pl && R('count') > V2.count && BigInt.asUintN(32, BigInt(R('dbl'))) === big && R('acc') < 1000 && wst && wst.stepped === 1 && wst.where.line === pl + 1 && wc && wr3 && wr3.watched && wr3.watched[0].values.count > V2.count
    && wps2 && pcog(wps2) && pcog(wps2).line === pl && un && un.unwatched === 1 && !un.debug.watched && btn1 === 'Watch', { wps, wst, wc, wr3, wps2, un, btn1 });
  // Auto-continue: the breakpoint back, the box ticked - each stop is shown and sent on; unticked, the next stop stays
  await T({ action: 'breakpoints', file: 'ai_pasm.spin', lines: [pl] });
  await ev(() => { document.getElementById('p1d-keep').checked = true; });
  const k0 = await ev(() => spin2p1dbg.state().seq);
  await T({ action: 'continue' });
  // (v227-pre24) a hover meanwhile: every look says "live" - on a stop or between two - so the tip goes on asking, and its value moves
  const ks = []; const kh = []; const khov = () => ev(async pl => { const dd = spin2project.docs.find(x => x.name === 'ai_pasm.spin'); if (spin2project.active !== dd) spin2project.activate(dd); const r = await editor.debugValue(pl - 1, 'count', null); return r && [r.live === true, (/count = (\d+)/.exec(r.title) || [])[1] || null]; }, pl);
  // (lane 10, 25 Dec 2026: FAILED 2 OF 20 BESIDE OTHERS - of the twelve looks ten, and once all twelve, had no value: beside other
  // units the board's answer to a look does not always come within its time, and "three values in twelve looks" is a count
  // that load makes smaller.) TWELVE LOOKS AT THE LEAST, as before, AND ON - to 60 looks - UNTIL WHAT THE THREE CHECKS BELOW
  // LOOK FOR HAS BEEN SEEN: three values under the hover and the last above the first; six stops and three counts in the
  // panel, climbing. Every look made is judged as the twelve were (each says live; the badge keeps at each).
  const kEnough = () => { const v = kh.filter(x => x && x[1] !== null).map(x => +x[1]), c = seen.map(x => x[2]).filter(x => x >= 0); return v.length >= 3 && v[v.length - 1] > v[0] && seen[seen.length - 1][0] > k0 + 6 && c.length >= 3 && c[c.length - 1] > c[0] + 1; };
  const seen = []; for (let i = 0; i < 12 || (i < 60 && !kEnough()); i++) { await page.waitForTimeout(500); kh.push(await khov()); ks.push(await ev(() => document.getElementById('p1d-state').dataset.state)); seen.push(await ev(() => { const s = spin2p1dbg.state(), m = /count\s+(?:\$[0-9A-F]{8}\s+)?(\d+)/.exec(document.getElementById('p1d-pane').innerText); return [s.seq, s.stops.length, m ? +m[1] : -1]; })); }      // (v262, lane 3: a PASM program's named long is the Virtual chips' row here too - the hex stands before the decimal)
  await ev(() => { document.getElementById('p1d-keep').checked = false; });
  await page.waitForFunction(() => spin2p1dbg.state().stops.length === 1, null, { timeout: 30000 }).catch(() => {}); await page.waitForTimeout(1200);
  const kEnd = await ev(() => { const s = spin2p1dbg.state(); return { stops: s.stops.map(x => [x.cog, x.line]), seq: s.seq }; }); await page.waitForTimeout(800);
  const kEnd2 = await ev(() => spin2p1dbg.state().seq);
  const counts = seen.map(x => x[2]).filter(x => x >= 0);
  check('Auto-continue: with the box ticked a cog that stops at a breakpoint is shown and sent on by itself - over six seconds the stops keep coming (the count in the panel climbing, a stop at a time) with nothing pressed; unticked, the next stop stays',
    seen[seen.length - 1][0] > k0 + 6 && counts.length >= 3 && counts[counts.length - 1] > counts[0] + 1 && kEnd.stops.length === 1 && kEnd.stops[0][1] === pl && kEnd2 === kEnd.seq, { k0, seen, kEnd, kEnd2, pane: await ev(() => document.getElementById('p1d-pane').innerText.slice(0, 300)), status: await ev(() => document.getElementById('bp-status').textContent) });
  check('Auto-continue, the state badge: all the while it says RUNNING · SHOWING EACH STOP - it does not flip between running and breakpoint at each stop', ks.length >= 12 && ks.every(x => x === 'keep'), ks);
  { const vals = kh.filter(x => x && x[1] !== null).map(x => +x[1]);
    check('Auto-continue: a hover on a name meanwhile goes on being read - every look, whether it fell on a stop or between two, says it is live (so the tip asks again), and the value it shows climbs', kh.length >= 12 && kh.every(x => x && x[0] === true) && vals.length >= 3 && vals[vals.length - 1] > vals[0], kh); }
  // (v227-pre28) ... and the PLAIN build (the PASM box not ticked): a PASM program's registers cannot be read - a DASH over
  // each of its names, not the 0 of the hub copy (Chip, 30 Nov 01:56); a Spin line's VAR is read as ever
  await T({ action: 'stop' });
  await T({ action: 'load', source: P, file: 'ai_pasm.spin', debug: true, breakpoints: [] }); await page.waitForTimeout(1500);
  await ev(() => spin2values.set(true)); await page.waitForFunction(() => editor.valuesMode, null, { timeout: 15000 }).catch(() => {});
  const vqI = await vline(pl), vqD = await vline(lineOf(P, /^count\s+long/)), vqS = await vline(lineOf(P, /spins\+\+/), ['spins']); await ev(() => { spin2values.set(false); editor.scroller.scrollTop = 0; });
  check('Values on the real P1, the PLAIN build (no PASM debugging): a PASM program\'s names - count in "wrlong count, par" and the element of "count long 0" - are gray DASHES, for the cog\'s registers cannot be read and the hub copy is not them; the Spin line\'s VAR spins has its value',
    vnum(vqI, 'count') === '-' && vqD && vqD.length === 1 && vqD[0][1] === '-' && /^\d+$/.test(vnum(vqS, 'spins') || ''), { vqI, vqD, vqS });
  await T({ action: 'stop' });

  // ── (Chip, 05:37 / 05:39) A WATCH MARK: Shift+click on a PASM line's number, a blue ring - the cog is watched there from its start, with no breakpoint and no stop ──
  await ev(P => PropellerBench.open('ai_mark.spin', P, { top: true, replace: true }), P); await page.waitForTimeout(300);
  const gut = async (line, shift) => { const at = await ev(async l => { editor.scroller.scrollTop = Math.max(0, editor.tops[l - 1] - 30); await new Promise(r => setTimeout(r, 120)); const r = editor.scroller.getBoundingClientRect(); return { x: r.left + 8, y: r.top + (editor.tops[l - 1] + editor.tops[l]) / 2 - editor.scroller.scrollTop }; }, line); if (shift) await page.keyboard.down('Shift'); await page.mouse.click(at.x, at.y); if (shift) await page.keyboard.up('Shift'); await page.waitForTimeout(80); return ev(() => ({ w: [...editor.watches].map(l => l + 1), b: [...editor.breakpoints].map(l => l + 1), status: document.getElementById('bp-status').textContent })); };
  await ev(() => editor.scroller.scrollTop = 0);
  const m1 = await gut(pl, true), m2 = await gut(pl, false), m3 = await gut(pl, true), mSpin = await gut(lineOf(P, /spins\+\+/), true);
  const LM = await T({ action: 'load', debug: true, pasm: true }); await page.waitForTimeout(900);
  const s1m = await T({ action: 'state' }), rm1 = await T({ action: 'watch' }); await page.waitForTimeout(500); const rm2 = await T({ action: 'watch' });
  check('a watch mark: Shift+click on a PASM line\'s number sets it (a plain click there makes it a breakpoint, Shift+click a watch again; on a Spin line it is refused with the reason), and Debug then starts the PASM cog WATCHED at that line - nothing stops, the registers read live from the first moment (count climbing), the panel\'s Pause can stop it',
    m1.w.join() === String(pl) && !m1.b.length && !m2.w.length && m2.b.join() === String(pl) && m3.w.join() === String(pl) && !m3.b.length && mSpin.w.join() === String(pl) && /line of PASM/.test(mSpin.status)
    && LM && LM.loaded && LM.debug.running && !LM.debug.stopped.length && s1m.debug.watched && s1m.debug.watched[0].cog === 1 && s1m.debug.watched[0].line === pl && rm1.watched && rm2.watched && rm2.watched[0].values.count > rm1.watched[0].values.count && rm1.watched[0].values.count > 0, { m1, m2, m3, mSpin, LM, s1m, rm1, rm2 });
  const mv = await T({ action: 'watch', file: 'ai_mark.spin', line: pl + 1 }); await page.waitForTimeout(600);
  const mv2 = await T({ action: 'watch' }); const marksNow = await ev(() => [...spin2project.watchesOf(spin2project.byName('ai_mark.spin'))].map(l => l + 1));
  const two = await gut(pl + 3, true); await page.waitForFunction(l => { const s = spin2p1dbg.session; return s && s.pwatches.length === 1 && s.pwatches[0].probe.line === l && !spin2p1dbg.state().stops.length; }, pl + 3, { timeout: 30000 }).catch(() => {}); const twoSt = await T({ action: 'state' });
  const mOff = await T({ action: 'watch', file: 'ai_mark.spin', line: pl + 3, off: true }); await page.waitForFunction(() => { const s = spin2p1dbg.session; return s && !s.pwatches.length && !spin2p1dbg.state().stops.length; }, null, { timeout: 30000 }).catch(() => {});
  const offSt = await T({ action: 'state' }); const stillRuns = await T({ action: 'value', names: ['shared'], file: 'ai_mark.spin', line: 9 }); await page.waitForTimeout(300); const stillRuns2 = await T({ action: 'value', names: ['shared'], file: 'ai_mark.spin', line: 9 });
  const num = r => +/= (-?\d+)/.exec(r.values.shared)[1];
  check('a watch mark moved while the cog runs moves the watch at once (the cog is asked in at its old watch, changed and sent on: it is running again, watched at the new line, count further on); a program has one watch, so a Shift+click on another of its lines moves the ring and the watch there; the mark cleared, the cog runs on unwatched',
    mv && mv.mark && mv.mark.on && mv.debug.running && mv.debug.watched && mv.debug.watched[0].line === pl + 1 && marksNow.join() === String(pl + 1) && mv2.watched && rm2.watched && mv2.watched[0].values.count > rm2.watched[0].values.count && !mv2.watched[0].stale && two.w.join() === String(pl + 3) && twoSt.debug.running && twoSt.debug.watched && twoSt.debug.watched[0].line === pl + 3
    && mOff && mOff.mark.on === false && offSt.debug.running && !offSt.debug.watched && num(stillRuns2) > num(stillRuns), { mv, marksNow, mv2, two, twoSt, mOff, offSt, stillRuns, stillRuns2 });
  await T({ action: 'stop' });

  // ── the leave is the person's to take back; a P2 program; where am I ──
  await ev(() => { const b = document.getElementById('term-ai'); b.checked = false; b.dispatchEvent(new Event('change')); });
  const off = await T({ action: 'state' });
  const wh2 = await ev(() => PropellerBench.where());
  const g1 = await ev(() => PropellerBench.guide());
  await ev(() => PropellerBench.open('x.spin2', 'PUB go()\n  repeat\n', { replace: true })); await page.waitForTimeout(300);
  const p2 = await T({ action: 'where' });      // (v243: a P2 program has load / text / type / wait / stop through DEBUG - tests/board-p2-checks.js; the debugger's actions are still the P1's)
  const wh3 = await ev(() => PropellerBench.where());
  const newsAll = await ev(() => PropellerBench.news);      // (v238: bench_state gives the newest three; the whole list is PropellerBench.news)
  check('real_board: unticking the box takes the leave back (state: not allowed); bench_state has the board for a P1 program and the news of the tool, the P1\'s instructions have REAL_BOARD ACTIONS and its guide the section; with a P2 program a debugger action is refused (the P2 is worked through DEBUG) and bench_state has the board as a P2',
    off && off.allowed === false && wh2.realBoard && wh2.realBoard.allowed === false && wh2.new.length === 3 && newsAll.some(n => /real_board/.test(n)) && /REAL_BOARD ACTIONS/.test(g1) && /AN AI AT THE REAL BOARD/.test(g1) && /AI may use the board/.test(g1) && p2 && /no debugger to work from here yet/.test(p2.error) && wh3.realBoard && wh3.realBoard.chip === 'P2', { off, rb: wh2.realBoard, p2 });
  const idle = await ev(() => getComputedStyle(document.getElementById('p1d-bar')).display);
  check('real_board: with no session the debugger\'s bar is not shown', idle === 'none', idle);
  const boxes = await ev(() => document.querySelectorAll('#term-ai, #term-ai-label').length);
  check('the box "AI may use the board" is in the port button\'s menu once, and nowhere else (v264-pre8: it was in the real Terminal\'s bar; it had once got into the Virtual chip\'s bar as well)', boxes === 2 && await ev(() => !!document.getElementById('term-ai').closest('#tbm-port .tb-menu-pop')), boxes);
  // ── (v230) THE LEAVE MADE STRAIGHTFORWARD AND KEPT: the top bar's button, a page opened again, the port chosen by Allow ──
  const top = () => ev(() => { const b = document.getElementById('tb-aib'); return { t: b.textContent, on: b.classList.contains('on'), asks: b.classList.contains('asks'), box: document.getElementById('term-ai').checked, kept: localStorage.getItem('spin2.aiLeave'), ask: !document.getElementById('term-ai-ask').hidden }; });
  const openTalk = async () => { await ev(({ FDS, TALK }) => { spin2build.addFile('FullDuplexSerial.spin', new TextEncoder().encode(FDS)); spin2project.openFile({ name: 'talk.spin' }, new TextEncoder().encode(TALK), { asTop: true }); }, { FDS, TALK }); await page.waitForTimeout(300); };
  const again = async granted => { await ev(g => { window.spin2NoUnloadPrompt = true; try { spin2download.stop(); } catch (e) {} }, granted); await page.addInitScript(g => { try { window.__fakeP2.granted = !!g; } catch (e) {} }, !!granted); await page.waitForTimeout(300); await ev(() => sessionStorage.setItem('lvlog', (sessionStorage.getItem('lvlog') || '') + ' | BEFORE THE RELOAD the key is ' + localStorage.getItem('spin2.aiLeave') + ' (' + localStorage.length + ' keys, ' + location.href.slice(-30) + ')')); await page.reload(); await ready(); await page.waitForTimeout(700); };
  await openTalk();
  const b0 = await top();
  await ev(() => document.getElementById('tb-aib').click()); await page.waitForTimeout(200);
  const b1 = await top(), sb1 = await T({ action: 'state' });
  check('the AI board button on the top bar: it says "AI board: off"; a click allows it - ": on", lit, the Terminal bar\'s box ticked with it, state allowed - and the port\'s kind is kept',
    b0.t === 'AI board: off' && !b0.on && b0.kept === null && b1.t === 'AI board: on' && b1.on && b1.box && sb1.allowed === true && /"v":6790/.test(b1.kept || ''), { b0, b1, allowed: sb1.allowed });
  await again(true);                                                       // the page opened again; the browser remembers the port
  const b2 = await top(), sb2 = await T({ action: 'state' });
  check('THE LEAVE IS KEPT: the page opened again (the browser remembering that one port) has it without a question - the button says on, state allowed',
    b2.on && b2.t === 'AI board: on' && b2.box && !b2.ask && sb2.allowed === true, { b2, sb2: { allowed: sb2.allowed, port: sb2.port }, log: await ev(() => (sessionStorage.getItem('lvlog') || '').slice(-1500)) });
  await ev(() => document.getElementById('tb-aib').click()); await page.waitForTimeout(200);
  const b3 = await top(); await again(true); const b4 = await top(), sb4 = await T({ action: 'state' });
  check('a click on the button takes it back - off, nothing kept - and the page opened again has it no longer',
    b3.t === 'AI board: off' && !b3.on && !b3.box && b3.kept === null && !b4.on && sb4.allowed === false, { b3, b4, allowed: sb4.allowed });
  await again(false); await chipUp(); await openTalk();                    // a page with no port chosen at all, and none remembered
  const p9 = T({ action: 'load' });
  await page.waitForFunction(() => !document.getElementById('term-ai-ask').hidden, null, { timeout: 5000 }).catch(() => {});
  const b5 = await top(), what5 = await ev(() => document.getElementById('term-ai-ask').textContent);
  await ev(() => document.getElementById('term-ai-yes').click());
  const r9 = await p9, b6 = await top(), sb6 = await T({ action: 'state' });
  check('ALLOW CHOOSES THE PORT: with no port chosen an assistant\'s load raises the question (the button says asks; the question says no port is chosen yet and that Allow opens the list); the person\'s Allow picks the port and lets the waiting load go on - loaded, the button on, the port named in state, the leave kept',
    b5.asks && b5.t === 'AI board: asks' && b5.ask && /no serial port is chosen yet/.test(what5) && r9 && r9.loaded === true && b6.on && !b6.ask && /CH343/.test(sb6.port) && sb6.allowed === true && !!b6.kept, { b5, what5: what5.slice(0, 120), r9: r9 && { loaded: r9.loaded, error: r9.error, status: r9.status }, b6, port: sb6.port });
  await ev(() => document.getElementById('tb-aib').click()); await page.waitForTimeout(200);      // (left as it was found: off, nothing kept)
  check('real_board: no page errors', errs.length === 0, errs.slice(0, 3));
  await ev(() => { spin2download.stop(); spin2project.closeAll && spin2project.closeAll(); spin2project.openFile({ name: 'x.spin2' }, new TextEncoder().encode('PUB go()\n  repeat\n'), { asTop: true }); }); await page.waitForTimeout(300);
  await page.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0;
  await module.exports(ctx, 'file://' + path.resolve(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, detail) => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '\n     ' + JSON.stringify(detail).slice(0, 2600))); if (!ok) bad++; });
  await b.close(); process.exit(bad ? 1 : 0);
})();
