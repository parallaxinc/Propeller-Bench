// (v256-pre12) THE LIVE SCHEMATIC (src/liveschem.js; the editor's part: src/editor.js liveSchematic). Chip, 19 Dec 2026: "Having the
// breadboard interactive with drawn schematics would be great" - queued as "levels / volts beside the wires as an overlay (never the
// text), LEDs lit, buttons / switches clickable"; 14:12: "Do the live schematic stuff, then the full release."
// Called from run.js; also alone: node tests/live-schematic-checks.js
const path = require('path'), fs = require('fs');
module.exports = async function liveSchematicChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.setViewportSize({ width: 1500, height: 950 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.editor && window.spin2liveschem && window.spin2breadboard);
  const NAMED = fs.readFileSync(path.join(__dirname, 'fixtures', 'schematic', 'Named_Schematic.spin2'), 'utf8');
  const ev = (f, a) => pg.evaluate(f, a);
  await ev(t => { const h = document.querySelector('#help-win'); if (h) h.hidden = true; PropellerBench.open('Named_Schematic.spin2', t, { top: true, replace: true }); }, NAMED); await pg.waitForTimeout(400);
  // what the editor would draw: the overlay it is given for the text in front (null: the drawing as typed)
  const look = () => ev(() => { const s = editor.liveSchematic ? editor.liveSchematic() : null; if (!s) return null; const L = editor.buf.lines, o = { cells: 0, subs: [], glow: [], btn: [], labels: [], col: {} };
    for (const [r, v] of s.lines) { o.cells += v.col.size; for (const [c, ch] of v.sub) o.subs.push(L[r].charCodeAt(c).toString(16) + '>' + ch.charCodeAt(0).toString(16)); for (const g of v.glow) { const what = L[r].slice(g.c, g.c + g.n).split('').map(x => x.charCodeAt(0).toString(16)).join(' '); (/f01b/.test(what) ? o.btn : o.glow).push([what, g.color, +g.a.toFixed(2), !!g.throb]); }
      for (const q of v.labels) o.labels.push(q.text.trim() + '@' + q.side); for (const [c, col] of v.col) { const ch = L[r][c]; if (ch === '\uF0A9') o.col[L[r].slice(c - 3, c).trim()] = col; if (ch === '\uF01B') o.col.contacts = col; } }
    return o; });
  const poll = async (f, ms = 8000) => { const t0 = Date.now(); let v; while (Date.now() - t0 < ms) { v = await f(); if (v) return v; await pg.waitForTimeout(150); } return v; };
  const before = await look();
  await ev(() => document.querySelector('#vp2-run').click());
  const a = await poll(async () => { const o = await look(); return o && o.labels.some(t => /^3\.30V/.test(t)) ? o : null; });
  const cellOf = (word, dc) => ev(([word, dc]) => { const e = editor, R = e.scroller.getBoundingClientRect(), cell = e.adv * e.fontSize, r = e.buf.lines.findIndex(l => l.includes(word)), c = e.buf.lines[r].indexOf(word) + dc; return { x: R.left + e.gutterW + e.padLeft + (c + 0.5) * cell - e.scroller.scrollLeft, y: R.top + e.tops[r] + e._lineHeight(r) / 2 - e.scroller.scrollTop, r, c }; }, [word, dc]);
  const btn = await cellOf('BTN1', 5), far = await cellOf('220', 0), shim = await poll(() => ev(() => editor._shimmering === true), 4000), ink = await ev(() => { const c = editor.diagramInk(2, true), m = /^#(..)(..)(..)$/.exec(c); return m ? m.slice(1).map(x => parseInt(x, 16)) : c.match(/\d+/g).slice(0, 3).map(Number); });
  await pg.mouse.move(far.x, far.y); await pg.waitForTimeout(80); const cur0 = await ev(() => editor.scroller.style.cursor);
  await pg.mouse.move(btn.x, btn.y); await poll(() => ev(() => editor.scroller.style.cursor === 'pointer'), 3000); const cur1 = await ev(() => editor.scroller.style.cursor), sel0 = await ev(() => JSON.stringify(editor.sel));
  // (v258-pre21: the press is shown at once, but P9's 0.00V and the LED the program lights come with the run's later looks - a first
  // look with the bar drawn failed under load: all three are waited for)
  await pg.mouse.down(); const b = await poll(async () => { const o = await look(); return o && o.glow.some(g => g[0] === 'f0a6 f0a8' && g[2] > 0.5) && o.subs.length && o.labels.some(t => t === '0.00V@over') ? o : null; }); const sel1 = await ev(() => JSON.stringify(editor.sel));
  // (v257: the bar is off at once - the part is told so here - but the wire's volts come with the run's next look: both are waited for.
  // This check failed one time in three beside other units: it read the wire before the run had answered.)
  await pg.mouse.up(); const c = await poll(async () => { const o = await look(); return o && !o.subs.length && o.labels.some(t => t === '3.30V@over') ? o : null; });
  const text1 = await ev(() => editor.text);
  check('WHILE THE VIRTUAL P2 RUNS, THE BLOCK\'S SCHEMATIC IS SHOWN AS THE RUN HAS IT, as an overlay: before the run the editor has nothing over the drawing; running, the wires have their levels\' colours (P9, pulled up, the high colour) and volts over them (3.30V on P9\'s wire); a hand shows over the drawn button and not over a resistor\'s value; PRESSING THE DRAWN BUTTON works it - its bar is drawn on the contacts (18 shown as 19) and it is brightened way up, nearly white in a strong steady glow (v257: open, it has no colour from the run - it keeps its own as a component - and a glow of that colour throbs over it to say a click works it; the editor keeps drawing for the throb), P9\'s wire goes to 0.00V and the low colour, the program lights the LED (a glow in the LED\'s green over its two characters) - and the cursor does not move; let go, the bar is off again; the text is what it was, character for character',
    before === null && a && a.cells > 20 && a.col.contacts === undefined && a.btn.length === 1 && a.btn[0][0] === 'f012 f01b' && a.btn[0][3] === true && a.btn[0][1] === ink.join(', ') && b && /^rgb\(2[0-9][0-9],2[0-9][0-9],2[0-9][0-9]\)$/.test(b.col.contacts) && b.btn.length === 1 && b.btn[0][3] === false && b.btn[0][2] === 1 && c && c.col.contacts === undefined && c.btn[0][3] === true && shim === true && a.labels.some(t => t === '3.30V@over') && !a.subs.length && !a.glow.length && /^rgb\(255,/.test(a.col.P9)
    && cur0 !== 'pointer' && cur1 === 'pointer' && b && b.subs.join() === 'f012>f013' && b.labels.some(t => t === '0.00V@over') && /^rgb\(86,/.test(b.col.P9) && b.glow.length === 1 && b.glow[0][0] === 'f0a6 f0a8' && b.glow[0][1] === '70, 230, 90' && b.glow[0][2] > 0.5
    && sel0 === sel1 && c && !c.subs.length && c.labels.some(t => t === '3.30V@over') && text1 === NAMED && !errs.length, { before, a, cur0, cur1, b, c, shim, ink, same: text1 === NAMED, errs });
  // an edit: the drawing as typed at once, then the overlay again for the new text; View > Live schematic; the run's end
  await ev(() => { const n = editor.buf.lineCount - 1; editor.buf.replace({ line: n, ch: editor.buf.lines[n].length }, { line: n, ch: editor.buf.lines[n].length }, ' ', { ...editor.sel }, null); window.__atOnce = editor.liveSchematic(); });      // (looked at in the same breath: under load the next look comes soon)
  const atOnce = await ev(() => window.__atOnce), again = await poll(look);
  await ev(() => document.querySelector('[data-cmd=toggleLiveSchematic]').click()); const off = await poll(async () => (await look()) === null ? 'off' : null) === 'off' ? null : 'still on', offLabel = await ev(() => (b => b.textContent + ': ' + (b.classList.contains('on') ? 'on' : 'off'))(document.getElementById('live-btn')));
  await ev(() => document.querySelector('[data-cmd=toggleLiveSchematic]').click()); const onAgain = await poll(look), onLabel = await ev(() => (b => b.textContent + ': ' + (b.classList.contains('on') ? 'on' : 'off'))(document.getElementById('live-btn')));
  await ev(() => document.querySelector('#vp2-run').click()); await pg.waitForTimeout(300);
  const stopBtn = await ev(() => { const b = [...document.querySelectorAll('#vp2-panel button, .vp2 button')].find(x => /^Stop$/.test(x.textContent.trim())); if (b) b.click(); return !!b; });
  await ev(() => window.spin2vp2 && spin2vp2.stop && spin2vp2.stop()); const ended = await poll(async () => (await look()) === null ? 'gone' : null, 6000);
  check('the overlay is for the text it was made for: an edit shows the drawing as typed at once and the run\'s look comes back for the new text; View, Live schematic turns it off (the button says so) and on again; when the run ends the drawing is as it was typed',
    atOnce === null && again && again.cells > 20 && off === null && offLabel === 'Live schematic: off' && onAgain && onLabel === 'Live schematic: on' && ended === 'gone' && !errs.length, { atOnce, again: !!again, off, offLabel, onAgain: !!onAgain, onLabel, ended, stopBtn, errs });
  // the Virtual P1, and a switch worked by a wire: drawn open, it closes while its wire is high - and is drawn closed (14: the bar with its lead)
  const C = n => String.fromCharCode(0xF000 + n), H = '─', V = '│';
  const g = Array.from({ length: 8 }, () => Array(50).fill(' ')), put = (r, c, s) => [...s].forEach((ch, i) => { g[r][c + i] = ch; });
  put(0, 18, '3.3V'); put(1, 19, C(23)); put(2, 19, V); put(3, 2, 'P17 ' + C(169) + H.repeat(10)); put(3, 17, H + C(18) + C(27)); put(3, 21, 'Q1');
  put(4, 19, '└' + H.repeat(5) + C(189) + C(190) + H.repeat(4) + C(166) + C(168) + H.repeat(3) + '┐'); put(5, 25, '220'); put(5, 31, 'red'); put(5, 36, V); put(6, 36, C(24));
  const P1SRC = 'CON _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\n{ schematic sw\n' + g.map(r => r.join('').replace(/\s+$/, '')).join('\n') + '\n}\n{ breadboard from sw\n}\nPUB go\n  dira[17] := 1\n  repeat\n    outa[17] := 1\n    waitcnt(clkfreq / 4 + cnt)\n    outa[17] := 0\n    waitcnt(clkfreq / 4 + cnt)\n';
  await ev(t => PropellerBench.open('Live_P1.spin', t, { top: true, replace: true }), P1SRC); await pg.waitForTimeout(500);
  const blk = await ev(() => Breadboard.blockOf(editor.text));
  await ev(() => document.querySelector('#vp2-run').click());
  const hi = await poll(async () => { const o = await look(); return o && o.subs.length ? o : null; }, 15000), lo = await poll(async () => { const o = await look(); return o && !o.subs.length && !o.glow.length ? o : null; }, 15000);
  check('ON THE VIRTUAL P1 TOO, AND A SWITCH WORKED BY A WIRE: a schematic with a wire into an open button (wire 18 27) between 3.3V and an LED runs as an analog switch on P17; while the program holds P17 high the switch is drawn closed - the bar with its lead on the contacts (18 shown as 14), brightened, and it does not throb (no click works it) - and the LED glows red; while P17 is low it is drawn open again with no glow and the LED is dark',
    /asw\s+3V3 \w+ P17/.test(blk) && hi && hi.subs.join() === 'f012>f00e' && hi.glow.length === 1 && hi.glow[0][1] === '255, 60, 50' && hi.btn.length === 1 && hi.btn[0][3] === false && lo && !lo.btn.length && !errs.length, { blk, hi, lo, errs });
  // ── (v257-pre3) A SUB-CIRCUIT'S DRAWING SHOWS THE INSIDE OF ONE USE: the chosen use's box glows, a click on another chooses it ──
  // Chip, 19 Dec 2026: "I was just trying to figure out how to resolve the dilemma of multiple subcircuit instances. The instance
  // selected should probably glow, or something. You will find a good way to show this."
  const DSUB = fs.readFileSync(path.join(__dirname, 'fixtures', 'schematic', 'Drawn_Sub_Circuit.spin2'), 'utf8');
  await ev(() => window.spin2vp2 && spin2vp2.stop && spin2vp2.stop()); await ev(t => PropellerBench.open('Drawn_Sub_Circuit.spin2', t, { top: true, replace: true }), DSUB); await pg.waitForTimeout(500);
  await ev(() => { document.querySelector('#vp2-run').click(); editor.scroller.scrollTop = 330; });
  const sub = () => ev(() => { const s = editor.liveSchematic ? editor.liveSchematic() : null; if (!s) return null; const L = editor.buf.lines, cell = L.findIndex(l => /schematic inverter_cell/.test(l)), main = L.findIndex(l => /schematic two_inverters/.test(l));
    const inOf = r => { const o = s.lines.get(r); if (!o) return null; for (const [c, col] of o.col) if (L[r][c] === '\uF0A9') return col; return null; }, inRow = L.findIndex((l, i) => i > cell && i < main && /^\s*in \uF0A9/.test(l));
    const top = main + L.slice(main).findIndex(l => l.includes('\u250C')), lit = (s.lines.get(top) || { lit: new Map() }).lit, frames = []; for (let c = 0; c < L[top].length; c++) if (L[top][c] === '\u250C') { const g = lit.get(c); frames.push(g ? [c, g.a, !!g.throb, top, (s.lines.get(top).col.get(c) || '')] : [c, 0, false, top, '']); }
    return { frames, tag: (s.lines.get(cell) || { labels: [] }).labels.filter(q => q.side === 'tag').map(q => q.text).join(), cellIn: inOf(inRow), p0: spin2breadboard.view ? spin2breadboard.view.nodes.P0 : null, n1: spin2breadboard.view ? spin2breadboard.view.nodes.n1 : null, inked: [...s.lines.keys()].filter(r => r > cell && r < main).length }; });
  const rail = v => v > 3.2 || (v !== null && v < 0.1), agree = (v, c) => v > 3.2 ? hiCol(c) : v < 0.1 ? loCol(c) : false, hiCol = c => /^rgb\(255,/.test(c || ''), loCol = c => /^rgb\(86,/.test(c || '');
  const settled = async () => poll(async () => { const o = await sub(); return o && o.frames.length === 2 && o.cellIn && rail(o.p0) && agree(o.p0, o.cellIn) ? o : null; }, 15000);
  const s1 = await settled(), fr = await ev(f => { const e = editor, R = e.scroller.getBoundingClientRect(), cell = e.adv * e.fontSize; return { x: R.left + e.gutterW + e.padLeft + (f[0] + 3) * cell - e.scroller.scrollLeft, y: R.top + e.tops[f[3] + 2] + 8 - e.scroller.scrollTop }; }, s1.frames[1]);
  await pg.mouse.move(fr.x, fr.y); await pg.waitForTimeout(80); const curBox = await ev(() => editor.scroller.style.cursor), selA = await ev(() => JSON.stringify(editor.sel));
  await pg.mouse.click(fr.x, fr.y); const s2 = await poll(async () => { const o = await sub(); return o && /inside U2/.test(o.tag) && o.cellIn && rail(o.n1) && agree(o.n1, o.cellIn) ? o : null; }, 15000), selB = await ev(() => JSON.stringify(editor.sel));
  check('A SUB-CIRCUIT\'S DRAWING SHOWS THE INSIDE OF ONE OF ITS USES, and the drawing that uses it shows which: running the two-inverter circuit, the cell\'s drawing is live (wires coloured, on its own lines) and says "inside U1 (one of 2: click a box ...)" after its opening line; its in wire has the level of P0, U1\'s in; of the two boxes the first is brightened and glows steadily - ITS OWN CHARACTERS (v257-pre4: no frame is drawn round it) - and the second keeps its colour and its lines throb, with a hand over it; A CLICK ON THE SECOND BOX chooses it - the cursor does not move, the cell says "inside U2", the second box glows and the first throbs, and the cell\'s in wire now has the level of the node between the two (U2\'s in)',
    s1 && /^inside U1   \(one of 2: click a box to look inside another\)$/.test(s1.tag) && s1.inked >= 5 && agree(s1.p0, s1.cellIn) && s1.frames[0][1] === 1 && s1.frames[0][2] === false && /^rgb\(2/.test(s1.frames[0][4]) && s1.frames[1][2] === true && s1.frames[1][4] === ''
    && curBox === 'pointer' && selA === selB && s2 && /^inside U2/.test(s2.tag) && s2.frames[1][1] === 1 && s2.frames[1][2] === false && /^rgb\(2/.test(s2.frames[1][4]) && s2.frames[0][2] === true && s2.frames[0][4] === '' && agree(s2.n1, s2.cellIn) && !errs.length, { s1, curBox, s2, errs });
  // ── (v257-pre9) three levels: a box in a sub-circuit's own drawing chooses a use INSIDE the use that drawing shows ──
  const L3 = fs.readFileSync(path.join(__dirname, 'fixtures', 'schematic', 'Three_Level_Subs.spin2'), 'utf8');
  await ev(() => window.spin2vp2 && spin2vp2.stop && spin2vp2.stop()); await ev(t => PropellerBench.open('Three_Level_Subs.spin2', t, { top: true, replace: true }), L3); await pg.waitForTimeout(500);
  await ev(() => { document.querySelector('#vp2-run').click(); editor.scroller.scrollTop = 470; });
  const tags = () => ev(() => { const s = editor.liveSchematic ? editor.liveSchematic() : null; if (!s) return null; const L = editor.buf.lines, of = n => { const r = L.findIndex(l => l.includes('schematic ' + n)), o = s.lines.get(r); return o ? o.labels.filter(q => q.side === 'tag').map(q => q.text.replace(/\s+\(.*$/, '')).join() : ''; }; return { buf: of('buffer_cell'), inv: of('inverter_cell') }; });
  const boxAt = (sch, nth) => ev(([sch, nth]) => { const e = editor, L = e.buf.lines, m = L.findIndex(l => l.includes('schematic ' + sch)); let r = m, k = -1, c = -1; outer: for (r = m; r < L.length; r++) { for (c = L[r].indexOf('\u250C'); c >= 0; c = L[r].indexOf('\u250C', c + 1)) if (L[r][c + 1] === '\u2500' && ++k === nth) break outer; }
    const R = e.scroller.getBoundingClientRect(), cell = e.adv * e.fontSize; return { x: R.left + e.gutterW + e.padLeft + (c + 3) * cell - e.scroller.scrollLeft, y: R.top + e.tops[r + 2] + 8 - e.scroller.scrollTop }; }, [sch, nth]);
  const want = async (b, i) => poll(async () => { const t = await tags(); return t && t.buf === b && t.inv === i ? t : null; }, 8000);
  const t0 = await poll(async () => { const t = await tags(); return t && t.buf === 'inside U1' && /^inside U/.test(t.inv) ? t : null; }, 8000); let q = await boxAt('top_circuit', 2); await pg.mouse.click(q.x, q.y); const t1 = await want('inside U3', t0 ? t0.inv : '');
  q = await boxAt('buffer_cell', 1); await pg.mouse.click(q.x, q.y); const t2 = await want('inside U3', 'inside U3.U2'); q = await boxAt('top_circuit', 1); await pg.mouse.click(q.x, q.y); const t3 = await want('inside U3', 'inside U2');
  check('THREE LEVELS: at first the buffer\'s drawing shows U1, its first use, and the inverter\'s one of the five (the one chosen before, where there is one of that name: U2 from the last program); a click on the second BUFFER box of the circuit makes the buffer\'s drawing show U3, the inverter\'s as it was; a click on the second INVERTER box IN THE BUFFER\'S DRAWING chooses the inverter inside the buffer that drawing shows - U3.U2; a click on the circuit\'s own INVERTER box chooses U2',
    !!t0 && !!t1 && !!t2 && !!t3 && !errs.length, { t0, t1, t2, t3, now: await tags(), errs });
  // ── (v257-pre14) THE SIX: a drawn sub-circuit's values shown; a drawn pot turned; currents; what is under the mouse ──
  // Chip, 20 Dec 2026, 02:12: "in the fresh chat, do 1 through 6 above, then do a full release without prompting me."
  {
  const SV = fs.readFileSync(path.join(__dirname, 'fixtures', 'schematic', 'Sub_Values.spin2'), 'utf8'), PT = fs.readFileSync(path.join(__dirname, 'fixtures', 'schematic', 'Pot_Schematic.spin2'), 'utf8');
  const see = () => ev(() => { const s = editor.liveSchematic ? editor.liveSchematic() : null; if (!s) return null; const L = editor.buf.lines, o = { labels: [], glow: [], tip: null };
    for (const [r, v] of s.lines) { for (const q of v.labels) o.labels.push(q.text.trim() + '@' + q.side); for (const g of v.glow) o.glow.push([L[r].slice(g.c, g.c + g.n).split('').map(x => x.charCodeAt(0).toString(16)).join(' '), g.color, !!g.throb]); }
    const a = editor._liveAt; o.tip = a && s.tip ? (s.tip(a.line, a.ch) || {}).text || null : null; return o; });
  const spot = (find, dc) => ev(([find, dc]) => { const e = editor, L = e.buf.lines, r = L.findIndex(l => l.includes(find)), c = L[r].indexOf(find) + dc, R = e.scroller.getBoundingClientRect(), cell = e.adv * e.fontSize; return { x: R.left + e.gutterW + e.padLeft + (c + 0.5) * cell - e.scroller.scrollLeft, y: R.top + e.tops[r] + e._lineHeight(r) / 2 - e.scroller.scrollTop }; }, [find, dc]);
  await ev(() => window.spin2vp2 && spin2vp2.stop && spin2vp2.stop()); await ev(t => PropellerBench.open('Sub_Values.spin2', t, { top: true, replace: true }), SV); await pg.waitForTimeout(500);
  await ev(() => { document.querySelector('#vp2-run').click(); editor.scroller.scrollTop = 0; });
  const v1 = await poll(async () => { const o = await see(); return o && o.labels.some(t => /^inside U1/.test(t)) && o.labels.includes('=220@tag') ? o : null; }, 15000);
  await ev(() => { editor.scroller.scrollTop = editor.tops[editor.buf.lines.findIndex(l => l.includes('schematic two_leds'))]; }); await pg.waitForTimeout(150);
  { const q = await spot('r=2k2', 2); await pg.mouse.click(q.x, q.y); }
  const v2 = await poll(async () => { const o = await see(); return o && o.labels.some(t => /^inside U2/.test(t)) && o.labels.includes('=2k2@tag') ? o : null; }, 8000), textV = await ev(() => editor.text);
  check('(v257) LIVE, A DRAWN SUB-CIRCUIT SHOWS THE VALUE THE CHOSEN USE WAS GIVEN: the cell\'s drawing has a resistor whose value is the name r; while it shows the inside of U1 "=220" is written after that r and its opening line says "inside U1  r=220"; a click on the second box - the one with r=2k2 in it - and it is "=2k2" and "inside U2  r=2k2"; nothing of the text changes',
    v1 && v1.labels.some(t => /^inside U1  r=220   \(one of 2/.test(t)) && v2 && v2.labels.some(t => /^inside U2  r=2k2   \(one of 2/.test(t)) && !v2.labels.includes('=220@tag') && textV === SV && !errs.length, { v1, v2, same: textV === SV, errs });
  await ev(() => window.spin2vp2 && spin2vp2.stop && spin2vp2.stop()); await ev(t => PropellerBench.open('Pot_Schematic.spin2', t, { top: true, replace: true }), PT); await pg.waitForTimeout(500);
  await ev(() => { try { localStorage.removeItem('spin2.liveschem.amps'); } catch (e) {} if (spin2liveschem.amps) spin2liveschem.setAmps(false); document.querySelector('#vp2-run').click(); editor.scroller.scrollTop = 0; });
  const POTC = '\uF0BC\uF0BA', pos = () => ev(() => spin2breadboard.partNow('POT1', 'pos'));
  const p0 = await poll(async () => { const o = await see(); return o && o.labels.includes('50%@under') && o.labels.some(t => /V@over$/.test(t)) ? o : null; }, 15000), ampsOff = await ev(() => (b => b.textContent + ': ' + (b.classList.contains('on') ? 'on' : 'off'))(document.getElementById('live-amps-btn')));
  const lft = await spot(POTC, 0), rgt = await spot(POTC, 1), sel0 = await ev(() => JSON.stringify(editor.sel));
  await pg.mouse.move(rgt.x, rgt.y); await poll(() => ev(() => editor.scroller.style.cursor === 'pointer'), 3000); const curPot = await ev(() => editor.scroller.style.cursor);
  await pg.mouse.click(rgt.x, rgt.y); const p1 = await poll(async () => { const o = await see(); return o && o.labels.includes('55%@under') ? o : null; }), pos1 = await pos();
  await pg.mouse.click(lft.x, lft.y); await pg.waitForTimeout(60); await pg.mouse.click(lft.x, lft.y); const p2 = await poll(async () => { const o = await see(); return o && o.labels.includes('45%@under') ? o : null; }), pos2 = await pos();
  await pg.mouse.move(lft.x, lft.y); await pg.mouse.down(); await pg.mouse.move(lft.x + 40, lft.y, { steps: 4 }); await pg.mouse.move(lft.x + 75, lft.y, { steps: 4 }); await pg.mouse.up();
  const p3 = await poll(async () => { const o = await see(); return o && o.labels.includes('95%@under') && o.glow.some(g => g[1] === '70, 230, 90') ? o : null; }, 10000), pos3 = await pos(), sel1 = await ev(() => JSON.stringify(editor.sel)), textP = await ev(() => editor.text);
  check('(v257) A DRAWN POT IS TURNED IN THE DRAWING: running, the pot (188 186) throbs with a glow of the Components colour as a button does and "50%" is written under its arrow; a hand shows over it; a click on its right half turns it up a step (55%), two on its left half down (45%), and a drag of 75 pixels to the right turns it up by half (95%) - then the wiper is over half of 3.3 V and the program lights LED2 (its green glow); the cursor does not move and nothing of the text changes',
    p0 && p0.glow.some(g => g[0] === 'f0bc f0ba' && g[2] === true) && curPot === 'pointer' && p1 && Math.abs(pos1 - 0.55) < 1e-9 && p2 && Math.abs(pos2 - 0.45) < 1e-9 && p3 && Math.abs(pos3 - 0.95) < 1e-9 && sel0 === sel1 && textP === PT && !errs.length, { p0, curPot, pos: [pos1, pos2, pos3], p1: !!p1, p2: !!p2, p3, sel: sel0 === sel1, same: textP === PT, errs });
  // currents: off until asked for; on, each part with a current has it beside it; what is under the mouse says itself either way
  const noAmps = p0 && !p0.labels.some(t => /A@/.test(t));
  const wire = await spot('\u2514', 1), res = await spot('\uF0BD\uF0BE', 0), blank = await spot('breadboard from', 30);      // (the short wire down to P0: no room for its figures)
  await pg.mouse.move(wire.x, wire.y); const tipW = await poll(async () => { const o = await see(); return o && o.tip ? o.tip : null; }, 4000), spotsP0 = p3 && p3.labels.filter(t => /V@/.test(t)).length;
  await pg.mouse.move(res.x, res.y); const tipR = await poll(async () => { const o = await see(); return o && o.tip && /^R1/.test(o.tip) ? o.tip : null; }, 4000);
  await pg.mouse.move(blank.x, blank.y); const tipN = await poll(async () => { const o = await see(); return o && o.tip === null ? 'none' : null; }, 4000);
  await ev(() => document.querySelector('[data-cmd=toggleLiveCurrents]').click());
  const a1 = await poll(async () => { const o = await see(); return o && o.labels.filter(t => /A@under$/.test(t)).length >= 4 && o.labels.some(t => /A@right$/.test(t)) ? o : null; }, 6000), ampsOn = await ev(() => (b => b.textContent + ': ' + (b.classList.contains('on') ? 'on' : 'off'))(document.getElementById('live-amps-btn')));
  await ev(() => document.querySelector('[data-cmd=toggleLiveCurrents]').click()); const a0 = await poll(async () => { const o = await see(); return o && !o.labels.some(t => /A@/.test(t)) ? 'none' : null; }, 6000), ampsOff2 = await ev(() => (b => b.textContent + ': ' + (b.classList.contains('on') ? 'on' : 'off'))(document.getElementById('live-amps-btn')));
  check('(v257) CURRENTS, AND WHAT IS UNDER THE MOUSE: at first no current is written (View says "Live currents: off"); the mouse over the short wire down to P0 - a node - shows "P0" and its volts in a plate, over R1 "R1", the volts across it and its current, over blank text nothing; View > Live currents on, and each resistor and LED has its current under the wire that leaves it (four of them: two in series show one figure each) and the pot\'s is beside the upright wire under it; off again, and they are gone',
    noAmps && ampsOff === 'Live currents: off' && /^P0  \d\.\d\dV$/.test(tipW || '') && /^R1  \d\.\d\dV  [\d.]+[m\u00B5n]?A$/.test(tipR || '') && tipN === 'none' && a1 && ampsOn === 'Live currents: on' && a1.labels.filter(t => /^[\d.]+[m\u00B5n]?A@under$/.test(t)).length === 4 && a0 === 'none' && ampsOff2 === 'Live currents: off' && !errs.length,
    { noAmps, ampsOff, tipW, tipR, tipN, a1, ampsOn, a0, ampsOff2, errs });
    // ── (v258-pre1) THE CONTROLS: A TOGGLE THROWN BY A CLICK, AN LDR'S AND A PHOTOTRANSISTOR'S LIGHT, THE GENERATOR'S BOX ──
    // Chip, 20 Dec 2026: the toggle - "Live: a click shows one character as the other"; the LDR "A Controls part, live"; the
    // phototransistor with no LED named beside it "a level set with the mouse as the LDR's"; the generator "present it as a control so
    // it can be modified live like the pot".
    const CTRL = fs.readFileSync(path.join(__dirname, 'fixtures', 'schematic', 'Controls_Schematic.spin2'), 'utf8'), GBX = fs.readFileSync(path.join(__dirname, 'fixtures', 'schematic', 'Gen_Box_Schematic.spin2'), 'utf8');
    const subs = () => ev(() => { const s = editor.liveSchematic ? editor.liveSchematic() : null; if (!s) return null; const L = editor.buf.lines, o = []; for (const [r, v] of s.lines) for (const [c, ch] of v.sub) o.push(L[r].charCodeAt(c).toString(16) + '>' + ch.charCodeAt(0).toString(16)); return o; });
    await ev(() => window.spin2vp2 && spin2vp2.stop && spin2vp2.stop()); await ev(t => PropellerBench.open('Controls_Schematic.spin2', t, { top: true, replace: true }), CTRL); await pg.waitForTimeout(500);
    await ev(() => { document.querySelector('#vp2-run').click(); editor.scroller.scrollTop = 0; });
    const k0 = await poll(async () => { const o = await see(); return o && o.labels.includes('50%@right') && o.glow.some(g => g[0] === 'f0a4 f0bc') ? o : null; }, 15000), s0 = await subs();
    const tog = await spot('\uF002\uF01B SW1', 0), ldr = await spot('\uF0A4\uF0BC', 1);
    await pg.mouse.click(tog.x, tog.y); const s1 = await poll(async () => { const o = await subs(); return o && o.includes('f002>f003') ? o : null; }, 6000), on1 = await ev(() => spin2breadboard.partNow('SW1', 'on'));
    const p0v = await poll(() => ev(() => { const v = spin2breadboard.view; return v && v.nodes.P0 < 0.1 ? v.nodes.P0 : null; }), 6000);
    await pg.mouse.click(ldr.x, ldr.y); const k1 = await poll(async () => { const o = await subs(); return o && o.includes('30>35') ? o : null; }, 6000), lt1 = await ev(() => spin2breadboard.partNow('LDR1', 'light'));
    check('(v258) THE CONTROLS LIVE: running, the LDR and the phototransistor with no LED throb as a pot does; the phototransistor says its light (50%) beside the wire under it; the LDR\'s is its drawing\'s own 40%, which shows the level as it is changed; a click on the toggle throws it - its arm is drawn down (2 shown as 3: an overlay) and P0 goes from 3.3 V to ground; a click on the LDR\'s right half brightens it a step - 45% shown in place of the drawing\'s 40%',
      k0 && k0.glow.some(g => g[0] === 'f0a4 f0bc' && g[2]) && k0.glow.some(g => g[0] === 'f01d f01e' && g[2]) && s0 && !s0.includes('f002>f003') && s1 && on1 === false && p0v !== null && k1 && Math.abs(lt1 - 0.45) < 1e-9 && !errs.length, { k0, s0, s1, on1, p0v, k1, lt1, errs });
    await ev(() => window.spin2vp2 && spin2vp2.stop && spin2vp2.stop()); await ev(t => PropellerBench.open('Gen_Box_Schematic.spin2', t, { top: true, replace: true }), GBX); await pg.waitForTimeout(500);
    await ev(() => { document.querySelector('#vp2-run').click(); editor.scroller.scrollTop = 0; });
    const lit = () => ev(() => { const s = editor.liveSchematic ? editor.liveSchematic() : null; if (!s) return 0; let n = 0; for (const [, v] of s.lines) for (const [, g] of v.lit) if (g.throb) n++; return n; });
    const g0 = await poll(async () => (await lit()) > 40 ? await see() : null, 15000);
    const hz = await spot('1kHz', 1), kind = await spot('sine', 3);
    await pg.mouse.move(hz.x, hz.y); await pg.mouse.down(); await pg.mouse.move(hz.x, hz.y - 20, { steps: 3 }); await pg.mouse.move(hz.x, hz.y - 40, { steps: 3 }); await pg.mouse.up();
    const g1 = await poll(async () => { const o = await subs(); return o && o.includes('31>32') ? o : null; }, 6000), f1 = await ev(() => (spin2breadboard.partNow('GEN1', 'spec') || {}).f);
    await pg.mouse.click(kind.x, kind.y); const g2 = await poll(async () => { const o = await see(); return o && o.labels.includes('square@over') ? o : null; }, 6000), spec2 = await ev(() => spin2breadboard.partNow('GEN1', 'spec')), textG = await ev(() => editor.text);
    check('(v258) THE GENERATOR\'S BOX IS A CONTROL: running, its frame throbs; a drag of 40 pixels up on its frequency doubles it (1kHz to 2kHz, by octaves) and the new figure is shown bright in the typed one\'s place; a click on the waveform\'s name steps it (sine to square: written over the name, the name greyed, as it does not fit in its place) - the centre and amplitude kept; nothing of the text changes',
      g0 && g1 && f1 === 2000 && g2 && spec2 && spec2.kind === 'square' && spec2.f === 2000 && spec2.v === 1.65 && spec2.amp === 1 && textG === GBX && !errs.length, { g0: !!g0, g1, f1, g2, spec2, same: textG === GBX, errs });
    // ── (v258-pre21) ALL SEVEN WAVEFORMS BY CLICKS, A DOUBLE-CLICK THAT ONLY OPENS THE FORM, THE FORM'S APPLY TAKEN BY THE RUN ──
    const gs = () => ev(() => spin2breadboard.partNow('GEN1', 'spec') || {}), back = await spot('sine', 0), kinds = [];
    await pg.mouse.click(back.x, back.y); await pg.waitForTimeout(700); kinds.push((await gs()).kind);
    for (let i = 0; i < 6; i++) { await pg.mouse.click(kind.x, kind.y); await pg.waitForTimeout(700); const q = await gs(); kinds.push(q.kind); if (q.kind === 'sweep') kinds.push([q.f0, q.f1, q.dur].join()); if (q.kind === 'noise') kinds.push('rms' + q.rms); }
    check('(v258-pre21) A CLICK ON THE WAVEFORM\'S NAME STEPS THROUGH ALL SEVEN: its left half back (square to sine), its right half on (sine, square, triangle, saw, sweep, noise, dc, round again); stepping into sweep fills 100kHz to 1MHz over 100us, into noise 0.1 V rms, when the box has none of its own',
      kinds.join('|') === 'sine|square|triangle|saw|sweep|100000,1000000,0.0001|noise|rms0.1|dc' && !errs.length, { kinds, errs });
    await pg.mouse.click(kind.x, kind.y); await pg.waitForTimeout(700); const before = await gs();
    await pg.mouse.dblclick(kind.x, kind.y); await pg.waitForTimeout(400); const after = await gs(), formUp = await ev(() => !!document.querySelector('.dg-genform'));
    check('(v258-pre21) A DOUBLE-CLICK ON A RUNNING GENERATOR\'S FIGURE OPENS ITS FORM WITHOUT STEPPING IT (the first click\'s step is taken back)',
      formUp && before.kind === 'sine' && after.kind === 'sine' && after.f === before.f && !errs.length, { formUp, before, after, errs });
    await ev(() => { const f = document.querySelector('.dg-genform'), sel = f.querySelector('select[data-k="kind"]'); sel.value = 'dc'; sel.dispatchEvent(new Event('change', { bubbles: true })); });
    await ev(() => { const f = document.querySelector('.dg-genform'), i = f.querySelector('input[data-k="v"]'); i.value = '2.5V'; f.querySelector('.ok').click(); });
    const outV = () => ev(() => { const v = spin2breadboard.view, p = v && v.parts.find(q => q.id === 'GEN1'); return p && p.spec && p.spec.kind === 'dc' ? { kind: p.spec.kind, v: p.spec.v, ov: !!(spin2breadboard.overrides.get('GEN1') || {}).spec, text: /gen +dc/.test(editor.text) && editor.text.includes('2.5V') } : null; });
    const ap = await poll(outV, 6000); const sig = await poll(() => ev(() => { const v = spin2breadboard.view; return v && v.nodes.sig > 1.9 ? v.nodes.sig : null; }), 8000);
    check('(v258-pre21) THE GEN FORM\'S APPLY WHILE RUNNING IS TAKEN AT ONCE: the live setting from the clicks is given up for the new words (dc 2.5V written in the box), and the run follows - the RC node behind it climbs toward 2.5 V',
      ap && ap.kind === 'dc' && ap.v === 2.5 && !ap.ov && ap.text && sig && !errs.length, { ap, sig, errs });
  }
  await pg.close();
};
if (require.main === module) (async () => { const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0;
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, got) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 3000))); }); await b.close(); process.exit(bad ? 1 : 0); })();
