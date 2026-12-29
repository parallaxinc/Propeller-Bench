// (v242-pre20) THE P1's EXECUTOR WINDOW. Chip, 8 Dec 2026: "Why does the P1 not have an executor?" - it had been left
// out because the P2's is mostly Q, SKIP, REP, the call stack and XBYTE; offered a PASM half (the instruction in hand,
// its condition, C and Z, S and D, which of its four clocks, what it waits for) and a Spin half (the interpreter's own
// state: the bytecode, PCURR / DCURR / DBASE / VBASE / PBASE, the calls, the stack): "Yes, that would be good."
// tests/p1/p1exec.spin: cog 0 Spin, main > outer(1, 10) > inner(11) in a WAITCNT; cog 1 PASM in a WAITCNT.
// Called from run.js; also alone.
const path = require('path'), fs = require('fs');
const SRC = fs.readFileSync(path.join(__dirname, 'p1', 'p1exec.spin'), 'utf8');
module.exports = async function p1ExecChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2 && window.spin2sys && window.PropellerBench);
  const e = (fn, arg) => pg.evaluate(fn, arg);
  const btn = await e(src => { PropellerBench.open('p1exec.spin', src, { top: true, replace: true }); const vis = id => { const b = document.getElementById(id); return !!b && getComputedStyle(b).display !== 'none'; };
    const grp = [...document.querySelectorAll('#vp2-tools .vp2-grp')].find(g => /in the chip/i.test(g.querySelector('i') ? g.querySelector('i').textContent : ''));
    return { p1: vis('vp2-p1exec'), p2: vis('vp2-exec'), names: [...grp.querySelectorAll('button')].filter(b => getComputedStyle(b).display !== 'none').map(b => b.textContent.replace(/…/g, '').trim()), kinds: spin2sys.kinds.filter(k => /^p1/.test(k)) }; }, SRC);
  check('P1 Executor, the button: a .spin program\'s Tools list has Executor last under "inside the chip" (Pin map, Hub, Memory, Counters, Video, Executor) - the P1\'s own, not the P2\'s',
    btn.p1 && !btn.p2 && btn.names.join(', ') === 'Pin map, Hub, Memory, Counters, Video, Executor' && btn.kinds.includes('p1exec'), btn);
  await e(() => document.getElementById('vp2-run').click());
  await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.chip === 'p1' && spin2vp2.state.seconds > 0.03, null, { timeout: 90000 }).catch(() => {});
  await e(() => document.getElementById('vp2-run').click());
  await pg.waitForFunction(() => spin2vp2.state && !spin2vp2.state.running, null, { timeout: 20000 }).catch(() => {});
  const view = async cog => { await e(c => spin2sys.open('p1exec', c), cog);
    await pg.waitForFunction(c => { const v = spin2sys.view('p1exec'); return v && !v.error && v.cog === c; }, cog, { timeout: 10000 }).catch(() => {});
    await pg.waitForTimeout(150);
    return e(() => ({ v: spin2sys.view('p1exec'), text: document.getElementById('sy-p1exec').innerText.replace(/\s+/g, ' '), title: document.querySelector('#sy-p1exec .mon-title, #sy-p1exec .vp2-analog-head').textContent, dis: [...document.querySelectorAll('#sy-p1exec .ex-code td.ex-col')].map(t => t.textContent) })); };
  // ── cog 0: Spin, three calls deep ──
  const a = await view(0), sp = a.v && a.v.spin || {}, fr = sp.frames || [], val = (f, n) => { const x = (f.vals || []).find(q => q[0] === n); return x ? x[1] | 0 : null; };
  // (v260-pre15; Chip: "PCURR and PBASE need to swap positions. This order should be for all P1 displays." then "The full order for P1 should be: PBASE PCURR VBASE DBASE DCURR")
  { const t = a.text || '', at = ['PBASE', 'PCURR', 'VBASE', 'DBASE', 'DCURR'].map(n => t.indexOf(n + ' $'));
    check('P1 Executor, A SPIN COG: the pointers\' boxes are in the order of every P1 display - PBASE, PCURR, VBASE, DBASE, DCURR', at.every((x, k) => x >= 0 && (!k || x > at[k - 1])), { at, t: t.slice(0, 400) }); }
    { const w = await e(() => ['PBASE', 'PCURR', 'VBASE', 'DBASE', 'DCURR'].map(n => document.getElementById('sy-p1exec').innerText.replace(/\s+/g, ' ').includes(spinPtrText('p1', n)[0])));
      if (process.env.SHOT) await (await pg.$('#sy-p1exec')).screenshot({ path: '/tmp/ptr-exec.png' }).catch(() => {});
      check('P1 Executor, A SPIN COG: the five boxes have the wording every display uses (v260-pre16)', w.every(Boolean), w); }
  check('P1 Executor, A SPIN COG: cog 0 stopped in inner\'s WAITCNT - the window says it runs Spin, the bytecode in hand is $23 WAITCNT, the interpreter\'s pointers are in hub RAM in their order (PBASE < PCURR, VBASE < DBASE < DCURR), and THE CALLS are found from the stack: inner (x = 11, k = 11) called by outer (a = 1, b = 10, t = 11) called by main (i = 1), each with its file and line and its own DBASE; the statement it is in is shown from the source',
    !!a.v && a.v.on && !!a.v.spin && sp.op === 0x23 && a.v.wait === 'waitcnt' && sp.pbase < sp.pcurr && sp.vbase < sp.dbase && sp.dbase < sp.dcurr && fr.length === 3
    && val(fr[0], 'x') === 11 && val(fr[0], 'k') === 11 && val(fr[1], 'a') === 1 && val(fr[1], 'b') === 10 && val(fr[1], 't') === 11 && val(fr[2], 'i') === 1 && fr[0].line === 16 && fr[1].line === 13 && fr[2].line === 9 && fr[0].dbase > fr[1].dbase && fr[1].dbase > fr[2].dbase
    && /cog 0 runs Spin/.test(a.text) && /inner/.test(a.text) && /outer/.test(a.text) && /main/.test(a.text) && /3 calls deep/.test(a.text) && /WAITCNT: [\d,]+ clocks to go/.test(a.text) && /waitcnt\(clkfreq \/ 10 \+ cnt\)/.test(a.text) && /x = 11/.test(a.text) && /a = 1 b = 10 t = 11/.test(a.text.replace(/result = \d+ /g, '')), { v: a.v, text: a.text.slice(0, 900) });
  // ── cog 1: PASM ──
  const b = await view(1), v = b.v || {};
  check('P1 Executor, A PASM COG: cog 1 stopped in its WAITCNT - the instruction in hand is WAITCNT t1, dly at its address with the program\'s own names, it runs (IF_ALWAYS), it is in the wait state with the clocks to go counted from D and CNT, S is dly (8,000,000) and D the target; the code around it is listed with the place marked - IN THE P2 VIEW\'S COLUMNS AND LOWER CASE (v242-pre21: condition, mnemonic, operands; a data long as its line declares it) - and the window says which DAT line it is',
    v.on && !v.spin && v.wait === 'waitcnt' && v.m === 16 && v.pc === 3 && (v.ix >>> 26) === 0x3E && v.s === 8000000 && v.cond === 1 && v.names && /loop/i.test(v.names[3] || '') && v.line === 23 && v.code.length === 9 && v.codeAt === 0
    && /cog 1 runs PASM/.test(b.text) && /WAITCNT t1, dly/i.test(b.text) && /WAITCNT: [\d,]+ clocks to go/.test(b.text) && /p1exec\.spin line 23/.test(b.text) && /▶ \$003/.test(b.text) && b.dis.some(t => t === '             waitcnt t1, dly') && b.dis.some(t => t === '             xor     outa, pin') && b.dis.some(t => t === '             jmp     #:loop') && b.dis.some(t => t === '             long    1 << 16') && !/[A-Z]{3}/.test(b.dis.join('').replace(/\$[0-9A-F]+/g, '')), { v, dis: b.dis, text: b.text.slice(0, 700) });
  // ── a cog that is not running; no errors ──
  const c = await view(5);
  check('P1 Executor: a cog that is not running says so; the window is titled Executor; nothing threw', c.v && !c.v.on && /cog 5 is stopped/.test(c.text) && /Executor/.test(c.title) && !errs.length, { text: c.text.slice(0, 200), title: c.title, errs });
  // (v242-pre25; Chip: "Let's add those things to the P1 executor.") THE ALU'S RESULT and A STRIP OF THE LAST CLOCKS.
  { await e(() => spin2sys.open('p1exec', 1)); await pg.waitForFunction(() => { const v = spin2sys.view('p1exec'), s = spin2sys.strip('p1exec'); return v && v.cog === 1 && s && s.data && s.data.kind === 'p1exec' && s.data.cog === 1; }, null, { timeout: 15000 }).catch(() => {});
    const r1 = await e(() => { const v = spin2sys.view('p1exec'), w = document.getElementById('sy-p1exec'), bx = [...w.querySelectorAll('.xs-flow .xs-box')].map(b => b.innerText.replace(/\s+/g, ' ')); return { m: v.m, s: v.s, d: v.d, alu: v.alu, box: bx.find(t => /^result/i.test(t)) || null, tops: new Set([...w.querySelectorAll('.xs-flow .xs-box')].map(b => Math.round(b.getBoundingClientRect().top))).size }; });
    check('P1 Executor, THE ALU\'S RESULT (v242; Chip: "Let\'s add those things to the P1 executor"): the PASM cog held in WAITCNT t1, dly - a "result" box after S and D shows what the ALU makes of them, t1 + dly (the next time to wait for), and that it will be written to t1\'s register; WAITCNT sets no flag, so none is named; the seven boxes are on one row',
      r1.m === 16 && !!r1.alu && r1.alu.r === ((r1.s + r1.d) >>> 0) && r1.alu.wr === 1 && r1.alu.c === null && r1.alu.z === null && !!r1.box && r1.box.includes('$' + r1.alu.r.toString(16).toUpperCase().padStart(8, '0')) && /written to \$008/.test(r1.box) && !/C ←|Z ←/.test(r1.box) && r1.tops === 1, r1);
    // the Spin cog: its interpreter's instructions, clock by clock
    // (run on until main is past its three calls and in its endless repeat: the interpreter busy, not in WAITCNT)
    await e(() => { spin2sys.open('p1exec', 0); document.getElementById('vp2-run').click(); }); await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.seconds > 0.45, null, { timeout: 120000 }).catch(() => {});
    await e(() => { if (spin2vp2.state.running) document.getElementById('vp2-run').click(); }); await pg.waitForFunction(() => spin2vp2.state && !spin2vp2.state.running, null, { timeout: 20000 }).catch(() => {});
    await pg.waitForFunction(() => { const s = spin2sys.strip('p1exec'); return s && s.data && s.data.kind === 'p1exec' && s.data.cog === 0 && s.data.n > 100 && s.data.to === spin2sys.view('p1exec').t; }, null, { timeout: 15000 }).catch(() => {});
    const r0 = await e(() => { const st = spin2sys.strip('p1exec'), S = st.data, n = S.n, m = Array.from(S.m), o = { n, span: S.span, lanes: st.lanes.map(l => l.id).join(), kinds: [...new Set(m)].sort((a, b) => a - b).join() };
      // every instruction that is whole in the record: S, D, next, [waits], write - and the write clock's result holds
      let whole = 0, bad = 0, waits = 0, skipped = 0, wrote = 0, i = m.indexOf(1);
      while (i >= 0 && i < n) { let j = i; if (i + 3 >= n) break;      /* (the one in hand now is not whole yet) */ if (m[j] !== 1 || m[j + 1] !== 2 || m[j + 2] !== 4) { bad++; break; } j += 3; while (j < n && m[j] === 16) { j++; waits++; } if (j >= n) break; if (m[j] !== 8) { bad++; break; }
        for (let k = i; k <= j; k++) if (S.pc[k] !== S.pc[i] || S.ix[k] !== S.ix[i]) bad++;
        whole++; if ((S.fl[j] & 3) !== 2) skipped++; else if (S.fl[j] & 4) wrote++; i = j + 1; }
      o.whole = whole; o.bad = bad; o.waits = waits; o.skipped = skipped; o.wrote = wrote;
      // the last write in the record, against the cog's register as it stands now (nothing has written it since, or the check is skipped)
      const v = spin2sys.view('p1exec'); o.pcNow = v.pc;
      const cv = document.querySelector('#sy-p1exec .sy-cv'), r = cv.getBoundingClientRect(), L = st.lanes[0], tip = k => { cv.dispatchEvent(new MouseEvent('mousemove', { clientX: r.left + st.x(S.since + k) + st.cw / 2, clientY: r.top + L.y + 3, bubbles: true })); return (document.querySelector('#sy-p1exec .sy-tip, #sy-p1exec .sy-hint') || {}).textContent || ''; };
      let w = -1; for (let k = n - 1; k >= 0; k--) if (m[k] === 8 && (S.fl[k] & 6) === 6) { w = k; break; }
      o.tip = w >= 0 ? tip(w) : ''; o.res = w >= 0 ? '$' + S.res[w].toString(16).toUpperCase().padStart(8, '0') : ''; o.hintEl = !!document.querySelector('#sy-p1exec .sy-tip, #sy-p1exec .sy-hint'); cv.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
      return o; });
    check('P1 Executor, THE STRIP OF THE LAST CLOCKS (v242): under the code, a column a clock - lanes "instr", "clock" and "PC"; in the record every instruction is S, D, next, any waits, then write, with one address and one long throughout; some did not run (their condition false) and most wrote a result; pointing at a write clock names the instruction, its clock and the result it wrote',
      r0.lanes === 'ins,ck,pc' && r0.n >= 200 && r0.whole >= 40 && r0.bad === 0 && r0.wrote >= 20 && r0.skipped >= 1 && /clock \d of \d+/.test(r0.tip) && r0.tip.includes('result ' + r0.res) && /written to \$[0-9A-F]{3}/.test(r0.tip) && /writes/.test(r0.tip), r0); }
  // (v242-pre24; Chip: "The Address, Long, and Instruction fields need to be in fixed columns because they are always
  // jumping around. Same would need to looked at in the P2 executor.") The chip is run on and stopped a dozen times with
  // the window open; where each column of each table begins is the same every time, and nothing is cut short.
  const cols = async (pg, id, cog, kind, n) => { const seen = {}, cut = [], subs = new Set(); let pcs = new Set();
    for (let i = 0; i < n; i++) { await pg.evaluate(() => document.getElementById('vp2-run').click()); await pg.waitForTimeout(90 + 37 * (i % 4)); await pg.evaluate(() => document.getElementById('vp2-run').click());
      await pg.waitForFunction(() => spin2vp2.state && !spin2vp2.state.running, null, { timeout: 20000 }).catch(() => {}); await pg.evaluate(([k, c]) => spin2sys.open(k, c), [kind, cog]); await pg.waitForTimeout(220);
      const r = await pg.evaluate(id => { const w = document.getElementById(id), x0 = w.getBoundingClientRect().x, o = { t: {}, cut: [], pc: (spin2sys.view(id.slice(3)) || {}).pc };
        // (pre26) the rows of boxes: each box's left edge and width, each row's height; and what the instruction's box says under it
        o.t.boxes = [...w.querySelectorAll('.ex-flow, .ex2-a, .ex2-b')].map(f => Math.round(f.getBoundingClientRect().height) + ':' + [...f.children].map(c => { const b = c.getBoundingClientRect(); return Math.round(b.x - x0) + '+' + Math.round(b.width); }).join()).join(' / ');
        { const b = w.querySelector('.ex-flow .xs-box:nth-child(2), .ex2-a .xs-box:nth-child(1)'); o.sub = b ? (b.querySelector('.xs-bs') || {}).textContent || '' : ''; o.one = b ? [...b.querySelectorAll('.ex-dis, .ex2-dis')].every(d => d.getBoundingClientRect().height < 20) : false; }
        for (const t of w.querySelectorAll('table.ex-code, table.ex-frames, table.sy-rows')) { const k = t.className.split(' ').pop(); o.t[k] = [...t.rows[0] ? t.rows[0].cells : []].map(c => Math.round((c.getBoundingClientRect().x - x0) * 2) / 2).join();
          for (const c of t.querySelectorAll('td.ps-v, td.ps-n')) if (c.scrollWidth > c.clientWidth + 1) o.cut.push(k + ': ' + c.textContent.slice(0, 40)); }
        return o; }, id);
      pcs.add(r.pc); subs.add(r.sub); if (!r.one) cut.push('the instruction is on more than one line'); for (const k in r.t) (seen[k] = seen[k] || new Set()).add(r.t[k]); cut.push(...r.cut); }
    return { subs: [...subs], boxes: seen.boxes ? [...seen.boxes][0] : '', tables: Object.keys(seen).sort().join(), moved: Object.keys(seen).filter(k => seen[k].size > 1).map(k => k + ' ' + [...seen[k]].join(' | ')), cut: [...new Set(cut)].slice(0, 6), places: pcs.size }; };
  const f0 = await cols(pg, 'sy-p1exec', 0, 'p1exec', 12);
  for (let k = 0; k < 8 && !f0.subs.some(t => /runs if/.test(t)); k++) { const x = await cols(pg, 'sy-p1exec', 0, 'p1exec', 8); f0.subs.push(...x.subs); f0.moved.push(...x.moved); f0.cut.push(...x.cut); }      /* (where it stops is chance: on until a conditional instruction is in hand) */
  const f1 = await cols(pg, 'sy-p1exec', 1, 'p1exec', 6);
  const p2 = await ctx.newPage(); await p2.goto(DIST); await p2.waitForFunction(() => window.editor && window.spin2vp2 && window.spin2sys && window.PropellerBench);
  await p2.evaluate(() => PropellerBench.open('p2exec.spin2', 'PUB go() | i\n  repeat\n    i := deeper(i) + 1\nPRI deeper(x) : r\n  r := deepest(x) * 3\nPRI deepest(x) : r | k\n  repeat k from 0 to 50\n    r += k +/ 7\n  waitus(300)\n', { top: true, replace: true }));
  await p2.evaluate(() => document.getElementById('vp2-run').click()); await p2.waitForFunction(() => spin2vp2.state && spin2vp2.state.chip === 'p2' && spin2vp2.state.seconds > 0.03, null, { timeout: 90000 }).catch(() => {});
  await p2.evaluate(() => document.getElementById('vp2-run').click()); await p2.waitForFunction(() => spin2vp2.state && !spin2vp2.state.running, null, { timeout: 20000 }).catch(() => {});
  const f2 = await cols(p2, 'sy-exec', 0, 'exec', 12); await p2.close();
  check('Executor, FIXED COLUMNS (v242; Chip: "The Address, Long, and Instruction fields need to be in fixed columns because they are always jumping around"): the chip run on and stopped a dozen times with the window open - on the P1 the code table\'s address, long and instruction columns, the calls table\'s and the name / value table\'s begin at the same place every time, for the Spin cog and the PASM cog, though the cog was stopped in several places; on the P2 the name / value table\'s do; no address, long, instruction, name or value is cut short',
    /ex-code/.test(f0.tables) && /ex-frames/.test(f0.tables) && /sy-rows/.test(f0.tables) && /ex-code/.test(f1.tables) && /sy-rows/.test(f2.tables) && !f0.moved.length && !f1.moved.length && !f2.moved.length && !f0.cut.length && !f1.cut.length && !f2.cut.length && f0.places >= 3 && f2.places >= 3 && !errs.length, { f0, f1, f2, errs });
  check('Executor, THE BOXES (v242; Chip: "make the PC box much narrower so the INSTRUCTION box can be wider, so it doesn\'t sometimes get taller, causing the disassembly below to jump up and down. This needs to be looked into for both the P1 and P2" and "just spell out the formula (i.e. \"runs if C=0 or Z=1\")"): through the same dozen stops every box of the row is in the same place with the same width and the row the same height - the P1\'s seven on one row, its PC box under 60 px and its instruction box over 200; the P2\'s six in two rows of three; the instruction is on one line; and under the P1\'s instruction it says "runs", "runs if" or "skipped: runs if" with C and Z spelled out (C=0, Z=1, C=Z ...), never an IF_ symbol',
    /^\d+:\d+\+(\d+),\d+\+(\d+),/.test(f0.boxes) && +/^\d+:\d+\+(\d+),\d+\+(\d+),/.exec(f0.boxes)[1] < 60 && +/^\d+:\d+\+(\d+),\d+\+(\d+),/.exec(f0.boxes)[2] > 200 && f0.boxes.split(',').length === 7 && f2.boxes.split(' / ').length === 2 && f2.boxes.split(' / ').every(r => r.split(',').length === 3)
    && f0.subs.every(t => /^(runs|never runs|cancelled by jump|(skipped: )?runs if (C=[01]|Z=[01]|C=Z|C≠Z)( (and|or) Z=[01])?)$/.test(t)) && f0.subs.some(t => /runs if/.test(t)) && !f0.subs.concat(f1.subs).some(t => /IF_/i.test(t)), { p1: f0.boxes, p1subs: f0.subs, pasm: f1.subs, p2: f2.boxes });
  await pg.close();
};
if (require.main === module) (async () => {
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name.slice(0, 170) + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 6000))); };
  const { chromium } = require('playwright'); const b = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}); const ctx = await b.newContext();
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
