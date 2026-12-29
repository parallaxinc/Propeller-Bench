// LANE 4, THE TARGET SURVEY (STYLE-GUIDE 11 B, D, E). Not a unit: a tool that prints a worklist, and at the end the proof.
// Chip, 24 Dec 2026: "click targets are not overly tight, but span a reasonable area that is encompassed by some existing outline, where one exists."
//
// It opens every window the Tools list opens, ONE AT A TIME (so nothing lies over it), on the Virtual P2 and the Virtual P1 with a program paused, and on a
// real P1 (the simulated board) the Pin map and the Memory. For everything in the window that can be pressed - a button, a drop-down, a field, a check box
// with its label, and anything else that shows the hand - it measures:
//   small     the target is under 20 px wide or 20 px high (rule B)
//   dead      a press at one of its four corners (1.5 px in) or its middle lands on something else (rule B: no dead margin inside the outline)
//   no hint   a button with no hover text (rule D: a hover says what a press will do)
//   pointer   a button that can be pressed without the hand, or one that cannot with it (rule E)
//   room      (with VIEW=1366x640, STYLE-GUIDE 9) the window is cut by the page's edge with no scroll bar of its own to reach the rest, or its title bar is
//             off the page, or its bar is wider than the window
//     node tests/lane-4-target-survey.js [p2] [p1] [real]       the table, and tests/lane-4-target-survey.json
//     VIEW=1366x640 node tests/lane-4-target-survey.js          on a laptop's page
//     KEYS=1 node tests/lane-4-target-survey.js                 rule J too: what can be pressed is reached with Tab and shows that it has the keyboard
const path = require('path'), fs = require('fs');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..'), DIST = process.env.DIST || 'file://' + path.join(ROOT, 'dist', 'p2-bench.html');      // (DIST=file:///.../p2-bench.html: another build, for the before)
const ARGS = process.argv.slice(2), WANT = b => !ARGS.length || ARGS.includes(b);
const [VW, VH] = (process.env.VIEW || '1920x1080').split('x').map(Number);
const NOT_MINE = /^(Add-ons|Breadboard|Terminal)/;
const rd = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

const INSTALL = () => {
  if (window.__tg) return;
  const floating = () => [...document.body.querySelectorAll('*')].filter(x => { if (x.hidden) return false; const s = getComputedStyle(x); if (s.position !== 'fixed' || s.display === 'none' || s.visibility === 'hidden') return false;
    const r = x.getBoundingClientRect(); return r.width > 120 && r.height > 50 && !x.parentElement.closest('[style*="fixed"]') && x.id !== 'ai-pane'; })
    .concat([...document.querySelectorAll('#dock > *')].filter(x => !x.hidden && x.getClientRects().length && x.getBoundingClientRect().width > 120))
    .filter((x, i, A) => !A.some(y => y !== x && y.contains(x)));
  const say = c => (c.tagName.toLowerCase() + (c.id ? '#' + c.id : '') + (typeof c.className === 'string' && c.className ? '.' + c.className.trim().split(/\s+/).slice(0, 2).join('.') : '') + ' "' + (c.textContent || c.value || '').trim().replace(/\s+/g, ' ').slice(0, 18) + '"');
  window.__tg = { floating,
    old: () => { for (const x of floating()) x.dataset.tgOld = '1'; },
    fresh: () => floating().filter(x => !x.dataset.tgOld),
    measure: el => {
      const out = [], seen = new Set(), vis = n => { const s = getComputedStyle(n); return s.visibility !== 'hidden' && s.display !== 'none' && n.getClientRects().length; };
      const add = (c, kind) => { if (seen.has(c) || !vis(c)) return; seen.add(c);
        // a check box or a radio is pressed by its label: the label is the target
        let t = c; if (c.tagName === 'INPUT' && /checkbox|radio/.test(c.type)) { const l = c.closest('label') || (c.id && el.querySelector(`label[for="${c.id}"]`)); if (l) { if (seen.has(l)) return; seen.add(l); t = l; } }
        const r = t.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return;
        if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return;
        const off = t.disabled || t.classList.contains('na') || t.getAttribute('aria-disabled') === 'true', cs = getComputedStyle(t), finds = [];
        if (r.width < 19.5 || r.height < 19.5) finds.push(`small ${Math.round(r.width * 10) / 10} x ${Math.round(r.height * 10) / 10}`);
        if (!off) { const k = Math.max(1.5, 0.3 * (parseFloat(cs.borderTopLeftRadius) || 0) + 0.8);      /* (a corner that is round: the press is inside the curve) */
          const pts = [[r.left + k, r.top + k], [r.right - k, r.top + k], [r.left + k, r.bottom - k], [r.right - k, r.bottom - k], [(r.left + r.right) / 2, (r.top + r.bottom) / 2]], dead = [];
          pts.forEach(([x, y], i) => { if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return; const h = document.elementFromPoint(x, y); if (!h || !(t.contains(h) || (h.closest && h.closest('label') === t))) dead.push(['top left', 'top right', 'bottom left', 'bottom right', 'middle'][i] + ' -> ' + (h ? say(h) : 'nothing')); });
          if (dead.length) finds.push('dead: ' + dead.join('; ')); }
        if (kind === 'button' && !(t.title || t.getAttribute('aria-label') || (t.closest('[title]') && t.closest('[title]') !== el))) finds.push('no hint');
        if (kind === 'button' && !off && cs.cursor !== 'pointer') finds.push('pointer: ' + cs.cursor);
        if (off && cs.cursor === 'pointer') finds.push('pointer: the hand on what is off');
        // (KEYS=1, rule J: "with the keyboard alone") what can be pressed can be reached with Tab, and shows that it has the keyboard
        // (a value that only flips hex / decimal on a click is no field: it is not a stop of Tab, by design - one that can be set is)
        if (window.__tgKeys && !off && !(t.matches('td.vnum') && !t.hasAttribute('tabindex'))) { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); const f = c.tabIndex >= 0 ? c : t.tabIndex >= 0 ? t : [...t.querySelectorAll('*')].find(x => x.tabIndex >= 0 && vis(x));
          if (!f) finds.push('keys: Tab does not reach it');
          else { const look = () => { const q = getComputedStyle(f), l = f !== t ? getComputedStyle(t) : q; return [q.outlineStyle, q.outlineWidth, q.outlineColor, q.boxShadow, q.borderColor, q.backgroundColor, l.outlineStyle, l.boxShadow, l.borderColor, l.backgroundColor].join('|'); };
            const was = document.activeElement, a = look(); f.focus({ preventScroll: true }); const on = document.activeElement === f, b = look(); if (was && was.focus && was !== f) was.focus({ preventScroll: true }); else f.blur();
            if (!on) finds.push('keys: it does not take the keyboard'); else if (a === b) finds.push('keys: nothing shows that it has the keyboard'); } }
        out.push({ what: say(t), kind, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, off, finds }); };
      for (const c of el.querySelectorAll('button, [role="button"], summary, a[href]')) add(c, 'button');
      for (const c of el.querySelectorAll('select')) add(c, 'drop-down');
      for (const c of el.querySelectorAll('input, textarea')) add(c, /checkbox|radio/.test(c.type) ? 'check' : c.type === 'range' ? 'slider' : 'field');
      // anything else that shows the hand (and whose parent does not: the outermost thing that is pressed)
      for (const c of el.querySelectorAll('*')) { if (seen.has(c) || c.closest('button, select, label, a[href], summary')) continue; const cs = getComputedStyle(c); if (cs.cursor === 'pointer' && getComputedStyle(c.parentElement).cursor !== 'pointer') add(c, 'pressed'); }
      return out; },
    room: el => { const r = el.getBoundingClientRect(), h = el.querySelector('.vp2-analog-head, .dbgwin-title'), hr = h && h.getBoundingClientRect(), finds = [], cs = getComputedStyle(el);
      const docked = el.classList.contains('docked') || !!el.closest('#dock'), scrollsY = /auto|scroll/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1;
      if (!docked && (r.bottom > innerHeight + 1 || r.top < -1)) finds.push(`cut at the page's ${r.top < -1 ? 'top' : 'bottom'} by ${Math.round(r.top < -1 ? -r.top : r.bottom - innerHeight)} px (${Math.round(r.width)} x ${Math.round(r.height)})`);
      if (!docked && (r.right > innerWidth + 1 || r.left < -1)) finds.push(`cut at the page's side by ${Math.round(r.left < -1 ? -r.left : r.right - innerWidth)} px`);
      if (hr && (hr.top < -1 || hr.bottom > innerHeight + 1)) finds.push('the title bar is off the page');
      if (h && h.scrollWidth > h.clientWidth + 1) finds.push(`the title bar is ${h.scrollWidth - h.clientWidth} px wider than the window`);
      if (el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'hidden') finds.push('scrolls sideways');
      return { size: [Math.round(r.width), Math.round(r.height)], docked, scrollsY, finds }; },
    closeAll: () => { for (const x of floating()) { const b = x.querySelector('.x, .ldd-x, [title="Close"]'); if (b && !x.classList.contains('vp2-pop')) b.click(); } } };
};

(async () => {
  const browser = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] });
  const all = [];
  const table = (board, name, rows) => { const bad = rows.filter(r => r.finds.length); all.push({ board, name, n: rows.length, bad });
    console.log(`${bad.length ? 'FAIL' : ' ok '}  ${board} ${name.padEnd(16)} ${String(rows.length).padStart(3)} targets${bad.length ? ', ' + bad.length + ' at fault' : ''}`);
    for (const r of bad) console.log(`        ${r.kind.padEnd(9)} ${r.what.padEnd(46)} ${r.finds.join(' | ')}`); };
  const each = async (pg, board, clicks) => { const e = (f, a) => pg.evaluate(f, a);
    for (const [name, press] of clicks) {
      await e(() => { window.__tg.closeAll(); }); await pg.waitForTimeout(250); await e(() => window.__tg.old());
      await press(); await pg.waitForTimeout(board === 'real P1' ? 4000 : 1200);
      const hs = await pg.evaluateHandle(() => window.__tg.fresh()), n = await e(a => a.length, hs);
      for (let k = 0; k < n; k++) { const h = await pg.evaluateHandle(([a, k]) => a[k], [hs, k]); if (process.env.KEYS) { await pg.keyboard.press('Shift'); await e(() => { window.__tgKeys = true; }); }      /* (a key was the last thing done: the focus that follows shows as a keyboard's does) */ const rows = await e(x => window.__tg.measure(x), h), room = await e(x => window.__tg.room(x), h);
        if (room.finds.length) rows.push({ what: `the window, ${room.size.join(' x ')}${room.docked ? ', docked' : ''}`, kind: 'room', finds: room.finds });
        table(board, name + (n > 1 ? ' ' + (k + 1) : ''), rows);
        if (process.env.SHOTS) await h.asElement().screenshot({ path: path.join(process.env.SHOTS, (board + ' ' + name + (n > 1 ? ' ' + (k + 1) : '')).replace(/[^\w.-]+/g, '_') + '.png') }).catch(() => {}); }
      await e(() => document.querySelectorAll('[data-tg-old]').forEach(x => { delete x.dataset.tgOld; })); } };

  for (const [board, file] of [['p2', 'Cogs_In_One_Method.spin2'], ['p1', 'Cogs_In_One_Method.spin']]) {
    if (!WANT(board)) continue;
    const ctx = await browser.newContext({ viewport: { width: VW, height: VH } }), pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2sys);
    const e = (f, a) => pg.evaluate(f, a); await e(INSTALL);
    let src = rd('demos/many/' + file); if (board === 'p1') src = src.replace('from 0 to 5', 'from 0 to 6');
    await e(([n, s]) => PropellerBench.open(n, s, { replace: true, top: true }), [file, src]);
    await e(() => document.getElementById('vp2-run').click());
    await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.running && spin2vp2.state.seconds > 0.05, null, { timeout: 120000 });
    await e(() => document.getElementById('vp2-run').click());
    await pg.waitForFunction(() => spin2vp2.state && !spin2vp2.state.running, null, { timeout: 20000 });
    const labels = await e(() => [...document.querySelectorAll('#vp2-tools button')].filter(b => b.offsetParent && !b.disabled && /…$|\.\.\.$/.test(b.textContent.trim())).map(b => b.textContent.trim()));
    await each(pg, board, labels.filter(l => !NOT_MINE.test(l)).map(lab => [lab.replace(/…|\.\.\./, ''), () => e(lab => { const q = [...document.querySelectorAll('#vp2-tools button')].find(x => x.offsetParent && x.textContent.trim() === lab); if (q) q.click(); }, lab)]));
    if (errs.length) console.log('PAGE ERRORS', board, errs);
    await ctx.close();
  }
  if (WANT('real')) {
    const ctx = await browser.newContext({ viewport: { width: VW, height: VH } }), pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    await pg.addInitScript({ path: path.join(__dirname, 'fake-p2.js') }); await pg.addInitScript({ path: path.join(__dirname, 'lib', 'p1chip.js') });
    await pg.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} window.__p1dbgTimeout = 1500; });
    await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2download && window.spin2project && window.spin2p1dbg);
    const e = (f, a) => pg.evaluate(f, a); await e(INSTALL);
    await e(() => { const src = id => document.getElementById(id).textContent;
      const mk = new Function(src('p1rom-src') + '\n' + src('p1sim-src') + '\nreturn { P1, rom: Uint8Array.from(atob(P1_ROM_B64), c => c.charCodeAt(0)) };')();
      Object.assign(__fakeP2, { chip: 'p1', p1Run: (ram, push) => { const chip = P1Chip(mk.P1, mk.rom, ram, { baud: window.__chipBaud || 115200, freq: window.__chipFreq }); let on = true; window.__chip = chip;
        const tick = () => { if (!on) return; const t = performance.now(), acc = []; while (performance.now() - t < 12) acc.push(...chip.run(100000)); if (acc.length) push(new Uint8Array(acc)); setTimeout(tick, 0); }; tick();
        return { write: b => chip.write(b), stop: () => { on = false; } }; } }); });
    const src = rd('demos/many/Cogs_In_One_Method.spin');
    await e(([n, t]) => spin2project.openFile({ name: n }, new TextEncoder().encode(t), { asTop: true }), ['Cogs_In_One_Method.spin', src]);
    await e(l => editor.toggleBreakpoint(l), src.split('\n').findIndex(l => /w \+= 0/.test(l)));
    await e(() => { spin2p1dbg.start(); });
    await pg.waitForFunction(() => { const s = spin2p1dbg.state(); return s && s.stops.length && !s.stepping; }, null, { timeout: 180000 }).catch(() => console.log('real P1: no stop'));
    await pg.waitForTimeout(2500);
    await each(pg, 'real P1', [['Pin map', () => e(() => document.getElementById('p1d-pinmap').click())], ['Memory', () => e(() => document.getElementById('p1d-mem').click())]]);
    if (errs.length) console.log('PAGE ERRORS real', errs);
    await ctx.close();
  }
  fs.writeFileSync(path.join(__dirname, 'lane-4-target-survey.json'), JSON.stringify(all, null, 1));
  const nb = all.reduce((a, w) => a + w.bad.length, 0), nt = all.reduce((a, w) => a + w.n, 0);
  console.log(`\n${all.length} windows, ${nt} targets, ${nb} at fault`);
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
