// LANE 4, THE STILLNESS SURVEY (STYLE-GUIDE 4 "NOTHING FLICKERS", 11 G and M). Not a unit: a tool that prints a worklist, and at the end the proof.
// Chip, 24 Dec 2026, of the real P1's Memory window: "This window constantly flickers as it redraws."
//
// It opens EVERY window the Tools list opens (found by walking the list's buttons, so a new window is surveyed without anyone adding it here) - all of them
// at once, which is rule M's "many" as well - on the Virtual P2, the Virtual P1 and a real P1 (the simulated board of tests/p1-realdebug-checks.js), and
// watches each for SECS seconds (10) with a MutationObserver while the program is PAUSED (the data stands still: every count must be 0) and while it RUNS a
// program whose pins and memory stand still (what does not change must not be written: the counts say what is written anyway).
// For each window: the records the observer was given (nodes put in or taken out, attributes set, text set), which parts they were on, and how many times
// each canvas was drawn on (a drawing call counted on the 2D context).
//     node tests/lane-4-still-survey.js                 all three boards, 10 s a state
//     SECS=3 node tests/lane-4-still-survey.js p2 p1    a quick look at the Virtual chips
//     TWICE=1 ...                                       two windows of each kind that can be open twice (rule M)
// The table is printed and written to tests/lane-4-still-survey.json.
const path = require('path'), fs = require('fs');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..'), DIST = process.env.DIST || 'file://' + path.join(ROOT, 'dist', 'p2-bench.html');      // (DIST=file:///.../p2-bench.html: another build, for the before)
const SECS = +(process.env.SECS || 10), ARGS = process.argv.slice(2), WANT = b => !ARGS.length || ARGS.includes(b);
const NOT_MINE = /^(Add-ons|Breadboard|Terminal)/;      // (lane 5's and lane 6's)
const rd = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

// in the page: the watch
const INSTALL = () => {
  if (window.__still) return;
  const draws = new WeakMap(), P = CanvasRenderingContext2D.prototype;
  for (const m of ['clearRect', 'fillRect', 'strokeRect', 'fill', 'stroke', 'drawImage', 'putImageData', 'fillText', 'strokeText']) {
    const f = P[m]; P[m] = function () { draws.set(this.canvas, (draws.get(this.canvas) || 0) + 1); return f.apply(this, arguments); }; }
  const floating = () => [...document.body.querySelectorAll('*')].filter(x => { if (x.hidden) return false; const s = getComputedStyle(x); if (s.position !== 'fixed' || s.display === 'none' || s.visibility === 'hidden') return false;
    const r = x.getBoundingClientRect(); return r.width > 120 && r.height > 50 && !x.parentElement.closest('[style*="fixed"]') && x.id !== 'ai-pane'; })
    .concat([...document.querySelectorAll('#dock > *')].filter(x => !x.hidden && x.getClientRects().length && x.getBoundingClientRect().width > 120))
    .filter((x, i, A) => !A.some(y => y !== x && y.contains(x)));
  const nameOf = n => { const el = n.nodeType === 1 ? n : n.parentElement; if (!el) return '#text'; return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''); };
  window.__still = { floating,
    mark: label => { let k = 0; for (const x of floating()) if (!x.dataset.still) { x.dataset.still = label + (k ? ' ' + (k + 1) : ''); k++; } return k; },
    // a record is SAME (what was written is what was there: waste, and the flicker), REPLACED (elements taken out and others put in though only some of
    // their text differs: it should have been mended in place - a hover, a selection or a press on them is lost) or CHANGED (a text or an attribute that
    // now says something else: the data moved, and that is what a window is for)
    watch: async secs => {
      const wins = [...document.querySelectorAll('[data-still]')].filter(x => !x.hidden && x.getClientRects().length), out = [];
      const ser = l => [...l].map(n => n.nodeType === 1 ? n.outerHTML : n.nodeValue).join('');
      const W = wins.map(el => { const rec = { name: el.dataset.still, same: 0, replaced: 0, changed: 0, parts: {}, cv: 0 };
        const cvs = [...el.querySelectorAll('canvas')]; const c0 = cvs.map(c => draws.get(c) || 0), pics = cvs.map(() => new Set());
        const mo = new MutationObserver(l => { for (const m of l) { let k;
          if (m.type === 'attributes') k = m.oldValue === m.target.getAttribute(m.attributeName) ? 'same' : 'changed';
          else if (m.type === 'characterData') k = m.oldValue === m.target.nodeValue ? 'same' : 'changed';
          else { const o = ser(m.removedNodes), n = ser(m.addedNodes); k = o === n ? 'same' : [...m.removedNodes, ...m.addedNodes].every(x => x.nodeType === 3) ? 'changed' : 'replaced'; }
          rec[k]++; if (k !== 'changed' || window.__stillChanged) { const key = k + ' ' + (m.type === 'attributes' ? '@' + m.attributeName + ' ' : m.type === 'characterData' ? 'text ' : 'nodes ') + nameOf(m.target) + (k === 'changed' ? ' "' + String(m.oldValue ?? ser(m.removedNodes)).slice(0, 40) + '" -> "' + String(m.type === 'attributes' ? m.target.getAttribute(m.attributeName) : m.type === 'characterData' ? m.target.nodeValue : ser(m.addedNodes)).slice(0, 40) + '"' : ''); rec.parts[key] = (rec.parts[key] || 0) + 1; } } });
        mo.observe(el, { childList: true, subtree: true, attributes: true, characterData: true, attributeOldValue: true, characterDataOldValue: true });
        return { el, rec, mo, cvs, c0, pics, sizes: new Set([el.offsetWidth + 'x' + el.offsetHeight]) }; });
      const snap = () => { for (const w of W) w.cvs.forEach((c, i) => { try { if (c.width && c.height) w.pics[i].add(c.toDataURL()); } catch {} }); };
      // (the window's size is read ten times a second: "a box never changes height" - a window that is 886 px, then 919, then 886 jumps, though it ends as it began)
      for (let t = 0; t < secs * 10; t++) { if (t % 5 === 0) snap(); for (const w of W) w.sizes.add(w.el.offsetWidth + 'x' + w.el.offsetHeight); await new Promise(r => setTimeout(r, 100)); } snap();
      for (const w of W) { w.mo.disconnect();
        w.rec.cv = 0; w.rec.idle = 0; w.cvs.forEach((c, i) => { const d = (draws.get(c) || 0) - w.c0[i]; w.rec.cv += d; if (d && w.pics[i].size <= 1) w.rec.idle += d; }); w.rec.ncv = w.cvs.length;
        w.rec.grew = w.sizes.size > 1 ? [...w.sizes] : 0;
        w.rec.parts = Object.entries(w.rec.parts).sort((a, b) => b[1] - a[1]).slice(0, window.__stillParts || 6).map(([k, n]) => n + ' ' + k); out.push(w.rec); }
      return out; },
    closeAll: () => { for (const x of floating()) { const b = x.querySelector('.x, .ldd-x, [title="Close"]'); if (b && !x.classList.contains('vp2-pop')) b.click(); } for (const x of document.querySelectorAll('[data-still]')) delete x.dataset.still; } };
};

(async () => {
  const browser = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] });
  const all = [];
  const openTools = async (pg, twice) => {
    const e = (f, a) => pg.evaluate(f, a);
    const labels = await e(() => [...document.querySelectorAll('#vp2-tools button')].filter(b => b.offsetParent && !b.disabled && /…$|\.\.\.$/.test(b.textContent.trim())).map(b => b.textContent.trim()));
    for (const lab of labels) { const name = lab.replace(/…|\.\.\./, ''); if (NOT_MINE.test(name)) continue;
      for (let t = 0; t < (twice ? 2 : 1); t++) {
        await e(lab => { const q = [...document.querySelectorAll('#vp2-tools button')].find(x => x.offsetParent && x.textContent.trim() === lab); if (q) q.click(); }, lab); await pg.waitForTimeout(350);
        const n = await e(name => window.__still.mark(name), name + (t ? ' (2nd)' : '')); if (t && !n) break; } }
    await e(() => { const v = document.getElementById('vp2'); if (v && !v.hidden && v.getClientRects().length) v.dataset.still = 'Virtual pane (Pins)'; });
    await pg.waitForTimeout(1500);
    return labels;
  };
  const table = (board, state, rows) => { const still = /paused/.test(state);      /* (a real P1 stopped at a breakpoint is one cog stopped: the chip's clock goes on, and the Pin map's foot says it) */
    for (const r of rows) { r.bad = !!(r.same || r.grew || (still && (r.changed || r.replaced || r.cv))); /* running: REPLACED and idle draws are printed to be looked at - a part whose shape changed with its data, a strip whose clock moved */ all.push({ board, state, ...r }); }
    console.log(`\n== ${board}, ${state}, ${SECS} s ==   (same: written though nothing changed . replaced: swapped, not mended . changed: the data moved . idle draws: drawn again, the same picture)`);
    for (const r of rows) console.log(`${r.bad ? 'FAIL' : ' ok '}  ${r.name.padEnd(22)} same ${String(r.same).padStart(5)}  replaced ${String(r.replaced).padStart(5)}  changed ${String(r.changed).padStart(5)}   canvas draws ${String(r.cv).padStart(6)}, idle ${String(r.idle).padStart(6)} (${r.ncv})${r.grew ? '  SIZE ' + JSON.stringify(r.grew) : ''}${r.parts.length ? '\n        ' + r.parts.join('\n        ') : ''}`); };

  // ── the Virtual chips ──
  for (const [board, file] of [['p2', 'Cogs_In_One_Method.spin2'], ['p1', 'Cogs_In_One_Method.spin']]) {
    if (!WANT(board)) continue;
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } }), pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2sys);
    const e = (f, a) => pg.evaluate(f, a); await e(INSTALL); await e(([n, c]) => { window.__stillParts = n; window.__stillChanged = c; }, [+(process.env.PARTS || 6), !!process.env.CHANGED]);      // (CHANGED=1: the parts whose data moved are listed too)
    let src = rd('demos/many/' + file); if (board === 'p1') src = src.replace('from 0 to 5', 'from 0 to 6');      // (eight cogs on the Virtual P1)
    await e(([n, s]) => PropellerBench.open(n, s, { replace: true, top: true }), [file, src]);
    await e(() => document.getElementById('vp2-run').click());
    await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.running && spin2vp2.state.seconds > 0.05, null, { timeout: 120000 });
    await openTools(pg, !!process.env.TWICE);
    table(board, 'running', await e(s => window.__still.watch(s), SECS));
    await e(() => document.getElementById('vp2-run').click());
    await pg.waitForFunction(() => spin2vp2.state && !spin2vp2.state.running, null, { timeout: 20000 }); await pg.waitForTimeout(1500);
    table(board, 'paused', await e(s => window.__still.watch(s), SECS));
    if (errs.length) console.log('PAGE ERRORS', board, errs);
    await ctx.close();
  }

  // ── a real P1: the simulated board (tests/fake-p2.js's P1 booter runs the image in src/p1sim.js on the serial wire) ──
  if (WANT('real')) {
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } }), pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    await pg.addInitScript({ path: path.join(__dirname, 'fake-p2.js') }); await pg.addInitScript({ path: path.join(__dirname, 'lib', 'p1chip.js') });
    await pg.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} window.__p1dbgTimeout = 1500; });
    await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2download && window.spin2project && window.spin2p1dbg);
    const e = (f, a) => pg.evaluate(f, a); await e(INSTALL); await e(([n, c]) => { window.__stillParts = n; window.__stillChanged = c; }, [+(process.env.PARTS || 6), !!process.env.CHANGED]);      // (CHANGED=1: the parts whose data moved are listed too)
    await e(() => { const src = id => document.getElementById(id).textContent;
      const mk = new Function(src('p1rom-src') + '\n' + src('p1sim-src') + '\nreturn { P1, rom: Uint8Array.from(atob(P1_ROM_B64), c => c.charCodeAt(0)) };')();
      Object.assign(__fakeP2, { chip: 'p1', p1Run: (ram, push) => { const chip = P1Chip(mk.P1, mk.rom, ram, { baud: window.__chipBaud || 115200, freq: window.__chipFreq }); let on = true; window.__chip = chip;
        const tick = () => { if (!on) return; const t = performance.now(), acc = []; while (performance.now() - t < 12) acc.push(...chip.run(100000)); if (acc.length) push(new Uint8Array(acc)); setTimeout(tick, 0); }; tick();
        return { write: b => chip.write(b), stop: () => { on = false; } }; } }); });
    const src = rd('demos/many/Cogs_In_One_Method.spin');
    await e(([n, t]) => spin2project.openFile({ name: n }, new TextEncoder().encode(t), { asTop: true }), ['Cogs_In_One_Method.spin', src]);
    const bl = src.split('\n').findIndex(l => /w \+= 0/.test(l));
    await e(l => editor.toggleBreakpoint(l), bl);
    await e(() => { spin2p1dbg.start(); });
    await pg.waitForFunction(() => { const s = spin2p1dbg.state(); return s && s.stops.length && !s.stepping; }, null, { timeout: 180000 }).catch(() => console.log('real P1: no stop'));
    await pg.waitForTimeout(2500);
    // (a real P1's windows are opened from its debugger's bar: the Pin map and the Memory)
    for (const [id, name] of [['p1d-pinmap', 'Pin map'], ['p1d-mem', 'Memory']]) for (let t = 0; t < (process.env.TWICE ? 2 : 1); t++) {
      await e(id => document.getElementById(id).click(), id); await pg.waitForTimeout(600); const n = await e(nm => window.__still.mark(nm), name + (t ? ' (2nd)' : '')); if (t && !n) break;
      console.log(`real P1, ${name}, 0.6 s after it is opened: ` + await e(() => { const w = [...document.querySelectorAll('.sy-win')].filter(x => x.getClientRects().length).pop(); return w ? '[' + w.querySelector('.ps-state').textContent + '] ' + w.querySelector('.xs-cap').textContent.slice(0, 90) : 'no window'; })); }
    // (the simulated board answers slowly: wait until each window has been still in size for two seconds)
    for (let t = 0, last = '', same = 0; t < 60 && same < 4; t++) { const z = await e(() => [...document.querySelectorAll('[data-still]')].map(x => x.offsetWidth + 'x' + x.offsetHeight + (x.offsetHeight < 120 ? ' (empty yet)' + Math.random() : '')).join()); same = z === last ? same + 1 : 0; last = z; await pg.waitForTimeout(500); }
    table('real P1', 'stopped at a breakpoint', await e(s => window.__still.watch(s), SECS));
    // ... and running: the breakpoint out, Continue - the windows are read twice a second from a chip whose memory and pins stand still
    await e(l => editor.toggleBreakpoint(l), bl); await pg.waitForTimeout(300);
    await e(() => document.getElementById('p1d-run').click());
    await pg.waitForFunction(() => { const s = spin2p1dbg.state(); return s && !s.stops.length; }, null, { timeout: 30000 }).catch(() => console.log('real P1: did not run on'));
    await pg.waitForTimeout(4000);
    table('real P1', 'running', await e(s => window.__still.watch(s), SECS));
    if (errs.length) console.log('PAGE ERRORS real', errs);
    await pg.screenshot({ path: '/tmp/real-p1.png' }).catch(() => {});
    await ctx.close();
  }
  fs.writeFileSync(path.join(__dirname, 'lane-4-still-survey.json'), JSON.stringify(all, null, 1));
  const bad = all.filter(r => r.bad);
  console.log(`\n${all.length} windows watched, ${bad.length} not still`);
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
