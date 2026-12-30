// LANE 6 of the comfort audit, stage 2 (24 Dec 2026): THE APP'S SHORTCUTS WHEREVER THE KEYBOARD IS, Ctrl+B and Ctrl+M, THE FIND BAR'S KEYS,
// NO BROWSER MENU ON THE APP'S OWN PARTS, the View menu's width. STYLE-GUIDE 11, rules A C D I J; lane 1's finding on the merged build
// (LANES/FOR-LANE-6.md) and his word of 20:58.
// Not registered by this lane (the integrator does that); it runs alone: node tests/lane-6-keys-checks.js
const path = require('path');
module.exports = async function lane6KeysChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.setViewportSize({ width: 1600, height: 800 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && window.spin2commands && window.spin2build);
  const ev = (f, a) => pg.evaluate(f, a), wait = ms => pg.waitForTimeout(ms);
  const P2 = 'PUB go() | x\n  repeat\n    pintoggle(56)\n    waitms(1)\n    x := undefined_name\n';
  await ev(s => { PropellerBench.open('a.spin2', s, { top: true, replace: true }); PropellerBench.open('b.spin2', s, {}); }, P2); await wait(300);
  // the commands that would open a file window or write are counted, not done
  await ev(() => { window.__n = { save: 0, saveAs: 0, saveAll: 0, open: 0, new: 0 }; const c = window.spin2commands; for (const k of Object.keys(window.__n)) c[k] = () => { window.__n[k]++; }; });
  await pg.click('#tb-compile'); await pg.waitForFunction(() => document.querySelector('#bp-msgs .bp-row.jump'), null, { timeout: 20000 }); await wait(200);

  // ── the shortcuts from six places ──
  const PLACES = {
    'the code': async () => { await ev(() => window.editor.focus()); },
    'Styles': async () => { if (await ev(() => document.getElementById('stylepanel').hidden)) { await ev(() => window.editor.focus()); await pg.keyboard.press('Control+,'); await wait(250); } await ev(() => { const p = document.getElementById('stylepanel'), f = p.querySelector('input, select, button, [tabindex="0"]'); (f || p).focus(); }); },
    'a menu\'s button': async () => { await ev(() => document.querySelector('#tbm-edit .tb-menu-btn').focus()); },
    'a tab': async () => { await ev(() => document.querySelector('#tabs .tab.on').focus()); },
    'the Messages list': async () => { await ev(() => { spin2build.setView && spin2build.setView('messages'); }); await wait(60); await ev(() => document.querySelector('#bp-msgs .bp-row.jump').focus()); },
    'the Find box': async () => { await ev(() => window.editor.focus()); await pg.keyboard.press('Control+f'); await wait(80); },
  };
  const inPlace = { 'the code': () => !!document.activeElement.closest('#editor'), 'Styles': () => !!document.activeElement.closest('#stylepanel'), 'a menu\'s button': () => document.activeElement.classList.contains('tb-menu-btn'), 'a tab': () => document.activeElement.classList.contains('tab'), 'the Messages list': () => document.activeElement.classList.contains('bp-row'), 'the Find box': () => document.activeElement.id === 'find-input' };
  const res = {};
  for (const [name, go] of Object.entries(PLACES)) {
    const r = res[name] = {};
    await go(); r.there = await ev(inPlace[name]);
    // Ctrl+S, Ctrl+Shift+S, Ctrl+Alt+S, Ctrl+O, Ctrl+N: done once each, and the browser is not told
    const n0 = await ev(() => ({ ...window.__n }));
    for (const k of ['Control+s', 'Control+Shift+S', 'Control+Alt+s', 'Control+o', 'Control+n']) { await go(); await pg.keyboard.press(k); await wait(40); }
    const n1 = await ev(() => ({ ...window.__n })); r.cmds = Object.keys(n0).every(k => n1[k] === n0[k] + 1); r.n = Object.keys(n0).map(k => n1[k] - n0[k]).join('');
    // ... and a made key event comes back "prevented" (it never reaches the browser)
    await go(); r.kept = await ev(() => ['s', 'o', 'f', 'n'].every(k => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: k, ctrlKey: true, bubbles: true, cancelable: true })) === false));
    await ev(() => { const f = document.getElementById('findbar'); if (!f.hidden) document.getElementById('find-close').click(); });
    // Ctrl+F opens Find with the keyboard in it; Ctrl+H too
    await go(); if (name !== 'the Find box') { await ev(() => { const f = document.getElementById('findbar'); if (!f.hidden) document.getElementById('find-close').click(); }); await go(); }
    await pg.keyboard.press('Control+f'); await wait(80); r.find = await ev(() => !document.getElementById('findbar').hidden && document.activeElement.id === 'find-input');
    await pg.keyboard.press('Escape'); await wait(60); r.findEsc = await ev(() => document.getElementById('findbar').hidden);
    // Ctrl+PageDown: the next tab
    await go(); const t0 = await ev(() => spin2project.active.name); await pg.keyboard.press('Control+PageDown'); await wait(120); r.tab = (await ev(() => spin2project.active.name)) !== t0;
    await ev(() => { const f = document.getElementById('findbar'); if (!f.hidden) document.getElementById('find-close').click(); });
    // Ctrl+, : Styles, there and back
    await go(); const s0 = await ev(() => document.getElementById('stylepanel').hidden); await pg.keyboard.press('Control+,'); await wait(250); const s1 = await ev(() => document.getElementById('stylepanel').hidden);
    r.styles = s0 !== s1; if (!s1 && name !== 'Styles') { await ev(() => window.spin2commands.styles()); await wait(200); }
    await ev(() => { const f = document.getElementById('findbar'); if (!f.hidden) document.getElementById('find-close').click(); });
    // Ctrl+B: the breakpoint of the cursor's line, on and off
    await ev(() => { window.editor.setSelection ? window.editor.setSelection({ line: 2, ch: 0 }, { line: 2, ch: 0 }) : (window.editor.sel = { anchor: { line: 2, ch: 0 }, head: { line: 2, ch: 0 } }); for (const l of [...window.editor.breakpoints]) window.editor.toggleBreakpoint(l); });
    await go(); await pg.keyboard.press('Control+b'); await wait(60); const b1 = await ev(() => [...window.editor.breakpoints]); await go(); await pg.keyboard.press('Control+b'); await wait(60); const b2 = await ev(() => [...window.editor.breakpoints]);
    r.bp = b1.length === 1 && b1[0] === 2 && b2.length === 0; r.b = [b1, b2];
  }
  const names = Object.keys(PLACES), all = k => names.every(n => res[n][k]);
  check('lane 6, the shortcuts, C + I: the keyboard was put in each of six places - the code, Styles, a menu\'s button, a tab, the Messages list, the Find box', all('there'), res);
  check('lane 6, the shortcuts, C + I: from each of the six, Ctrl+S, Ctrl+Shift+S, Ctrl+Alt+S, Ctrl+O and Ctrl+N each do their one thing, once (Save, Save As, Save All, Open, New)', all('cmds'), Object.fromEntries(names.map(n => [n, res[n].n])));
  check('lane 6, the shortcuts, I: from each of the six, Ctrl+S, Ctrl+O, Ctrl+F and Ctrl+N never reach the browser (the key comes back prevented)', all('kept'), Object.fromEntries(names.map(n => [n, res[n].kept])));
  check('lane 6, the shortcuts, C: from each of the six, Ctrl+F opens Find with the keyboard in its box, and Esc shuts it', all('find') && all('findEsc'), Object.fromEntries(names.map(n => [n, [res[n].find, res[n].findEsc]])));
  check('lane 6, the shortcuts, C: from each of the six, Ctrl+PageDown brings the next file to the front and Ctrl+, shows or puts away Styles', all('tab') && all('styles'), Object.fromEntries(names.map(n => [n, [res[n].tab, res[n].styles]])));
  check('lane 6, Ctrl+B (his word of 20:58): from each of the six it sets the breakpoint of the line the cursor is in (line 3), and takes it off again', all('bp'), Object.fromEntries(names.map(n => [n, res[n].b])));
  await ev(() => { if (!document.getElementById('stylepanel').hidden) window.spin2commands.styles(); const f = document.getElementById('findbar'); if (!f.hidden) document.getElementById('find-close').click(); }); await wait(200);

  // Ctrl+B on a P1 program alike (the breakpoint is the code's, whatever the chip)
  await ev(() => PropellerBench.open('p.spin', 'CON\n  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\nPUB main\n  dira[16]~~\n  repeat\n    !outa[16]\n', {})); await wait(300);
  await ev(() => { window.editor.focus(); window.editor.setSelection({ line: 4, ch: 0 }, { line: 4, ch: 0 }); }); await pg.keyboard.press('Control+b'); await wait(60); const p1b = await ev(() => [...window.editor.breakpoints]); await pg.keyboard.press('Control+b');
  check('lane 6, Ctrl+B, every chip alike: in a P1 program (.spin) it sets the breakpoint of the cursor\'s line as in a P2 one', p1b.length === 1 && p1b[0] === 4, p1b);

  // under one of the app's boxes a shortcut does nothing and is not the browser's; the Virtual chip's terminal keeps its Ctrl keys
  const nb = await ev(() => ({ ...window.__n })); await ev(() => { window.benchAsk('A box', 'is open'); }); await wait(100); await pg.keyboard.press('Control+s'); await pg.keyboard.press('Control+f'); await wait(60);
  const box = await ev(() => ({ kept: document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true })) === false, find: document.getElementById('findbar').hidden, save: window.__n.save }));
  await pg.keyboard.press('Escape'); await wait(80);
  check('lane 6, the shortcuts, under a box: Ctrl+S and Ctrl+F do nothing while one of the app\'s boxes is open, and still do not reach the browser', box.kept && box.find && box.save === nb.save, box);
  const term = await ev(() => { const t = document.getElementById('vp2-serial'); if (!t) return null; const n = window.__n.save; const r = t.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true })); return { saved: window.__n.save - n }; });
  check('lane 6, the shortcuts, what is left alone: in the Virtual chip\'s terminal pane Ctrl+S is the chip\'s (XOFF), not Save', !!term && term.saved === 0, term);

  // ── Ctrl+M ──
  { await ev(() => window.editor.focus()); await pg.keyboard.press('Control+m'); await wait(60); const m1 = await ev(() => document.activeElement === document.querySelector('#tbm-file .tb-menu-btn'));
    await pg.keyboard.press('Control+m'); await wait(60); const m2 = await ev(() => !!document.activeElement.closest('#editor'));
    await pg.keyboard.press('Control+m'); await pg.keyboard.press('ArrowRight'); await wait(60); const m3a = await ev(() => document.activeElement === document.querySelector('#tbm-edit .tb-menu-btn') && document.querySelector('#tbm-edit .tb-menu-pop').hidden);
    await pg.keyboard.press('ArrowDown'); await wait(60); const m3 = m3a && await ev(() => !document.querySelector('#tbm-edit .tb-menu-pop').hidden && !!document.activeElement.closest('#tbm-edit .tb-menu-pop')); await pg.keyboard.press('Escape'); await wait(60); const m4 = await ev(() => document.querySelector('#tbm-edit .tb-menu-pop').hidden && document.activeElement === document.querySelector('#tbm-edit .tb-menu-btn'));
    await pg.keyboard.press('Escape'); await wait(60); const m5 = await ev(() => !!document.activeElement.closest('#editor'));
    // from a field of another part, it comes back to that field
    await pg.keyboard.press('Control+f'); await wait(80); await pg.keyboard.press('Control+m'); await wait(60); const m6 = await ev(() => document.activeElement.classList.contains('tb-menu-btn')); await pg.keyboard.press('Control+m'); await wait(60); const m7 = await ev(() => document.activeElement.id === 'find-input'); await pg.keyboard.press('Escape');
    // Esc on a tab goes back too; the File button's hover names the key
    await ev(() => document.querySelector('#tabs .tab.on').focus()); await pg.keyboard.press('Escape'); await wait(60); const m8 = await ev(() => !!document.activeElement.closest('#editor'));
    const tip = await ev(() => document.querySelector('#tbm-file .tb-menu-btn').title);
    check('lane 6, Ctrl+M (his word of 20:58), J: from the code it puts the keyboard on the File menu\'s button; pressed again the keyboard is back in the code', m1 && m2, { m1, m2 });
    check('lane 6, Ctrl+M, J: then Right goes to the Edit button, Down opens it at its first row, Esc shuts it with the keyboard on its button, and Esc again goes back to the code; Esc on a tab goes back too', m3 && m4 && m5 && m8, { m3, m4, m5, m8 });
    check('lane 6, Ctrl+M, J + D: from the Find box it goes to the menus and comes back to the Find box; the File button\'s hover names the key', m6 && m7 && /Ctrl\+M/.test(tip), { m6, m7, tip });
  }

  // ── the Find bar ──
  { await ev(s => PropellerBench.open('f.spin2', 'PUB go()\n' + '  pinhigh(1)\n'.repeat(12), { top: true, replace: true })); await wait(200); await ev(() => window.editor.focus());
    await pg.keyboard.press('Control+f'); await wait(80); await pg.keyboard.type('pinhigh'); await wait(100);
    const ring = []; for (let i = 0; i < 10; i++) { ring.push(await ev(() => document.activeElement.id || document.activeElement.dataset.cmd || document.activeElement.tagName)); await pg.keyboard.press('Tab'); }
    const back = []; for (let i = 0; i < 3; i++) { await pg.keyboard.press('Shift+Tab'); back.push(await ev(() => document.activeElement.id || document.activeElement.dataset.cmd)); }
    const want = ['find-input', 'find-case', 'find-word', 'findPrev', 'findNext', 'find-close', 'replace-input', 'replace-one', 'replace-all', 'find-input'];
    check('lane 6, the Find bar, J: Tab goes through all of it in the order it is read and stays in it - Find, Aa, ab, the two arrows, the close mark, Replace with, Replace, Replace all, and Find again; Shift+Tab the other way', JSON.stringify(ring) === JSON.stringify(want) && back[0] === 'find-input' && back[1] === 'replace-all' && back[2] === 'replace-one', { ring, back });
    await pg.keyboard.press('Escape'); await ev(() => window.editor.focus()); await pg.keyboard.press('Control+h'); await wait(80); const ctrlH = await ev(() => document.activeElement.id); await pg.keyboard.press('Escape');
    check('lane 6, the Find bar, J: Ctrl+H opens it with the keyboard straight in Replace with (what is to be found is there already)', ctrlH === 'replace-input', ctrlH);
    // Esc from every stop shuts the bar and the keyboard is in the code
    const escs = {};
    for (const id of ['find-input', 'replace-input', 'find-case', 'find-word', 'replace-one', 'replace-all', 'find-close']) { await ev(() => window.editor.focus()); await pg.keyboard.press('Control+f'); await wait(60); await ev(id => document.getElementById(id).focus(), id); await pg.keyboard.press('Escape'); await wait(60); escs[id] = await ev(() => document.getElementById('findbar').hidden && !!document.activeElement.closest('#editor')); }
    check('lane 6, the Find bar, A: Esc shuts it from each of its fields and buttons (seven tried) and the keyboard is back in the code', Object.values(escs).every(Boolean), escs);
    // Aa by the keyboard keeps the keyboard; by the mouse gives it to the Find box
    await pg.keyboard.press('Control+f'); await wait(60); await ev(() => document.getElementById('find-case').focus()); await pg.keyboard.press('Space'); await wait(60); const kAa = await ev(() => [document.activeElement.id, document.getElementById('find-case').classList.contains('on')]);
    await pg.click('#find-case'); await wait(60); const mAa = await ev(() => [document.activeElement.id, document.getElementById('find-case').classList.contains('on')]);
    check('lane 6, the Find bar, J: Aa pressed with Space flips and the keyboard stays on it; pressed with the mouse it flips and the keyboard is in the Find box, as before', kAa[0] === 'find-case' && kAa[1] === true && mAa[0] === 'find-input' && mAa[1] === false, { kAa, mAa });
    // Replace all: "replaced 12", whole in the hover
    await ev(() => { document.getElementById('replace-input').value = 'pinlow'; }); await pg.click('#replace-all'); await wait(150);
    const cnt = await ev(() => { const c = document.getElementById('find-count'); return [c.textContent, c.title]; });
    await ev(() => { const i = document.getElementById('find-input'); i.value = 'pinlow'; i.dispatchEvent(new Event('input', { bubbles: true })); }); await wait(100); const cnt2 = await ev(() => { const c = document.getElementById('find-count'); return [c.textContent, c.title]; });
    await pg.keyboard.press('Escape');
    check('lane 6, the Find bar, L: after Replace all the count says "replaced 12" (it said "replaced 12 · no matches"), and the count\'s whole text is in its hover', cnt[0] === 'replaced 12' && cnt[1] === cnt[0] && cnt2[0] === '12 found' && cnt2[1] === '12 found', { cnt, cnt2 });
  }

  // ── no browser menu on the app's own parts ──
  { await ev(s => { PropellerBench.open('a.spin2', s, { top: true, replace: true }); }, P2); await wait(200); await pg.click('#tb-compile'); await pg.waitForFunction(() => document.querySelector('#bp-msgs .bp-row.jump'), null, { timeout: 20000 }); await wait(200);
    await pg.click('#tb-help'); await wait(300); await pg.keyboard.press('Control+f'); await wait(80);
    const rc = sel => ev(sel => { const e = typeof sel === 'string' ? document.querySelector(sel) : null; if (!e) return 'none'; const r = e.getBoundingClientRect(); return e.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: r.left + 4, clientY: r.top + 4 })) ? 'browser' : 'refused'; }, sel);
    const got = {};
    for (const sel of ['#toolbar', '#tb-compile', '#tbm-file .tb-menu-btn', '#toolbar .cap', '#statusbar', '#st-ins', '#buildpanel', '#bp-msgs .bp-row', '#gs-win .vp2-analog-head', '#gs-win .gs-page', '#gs-win .gs-t', '#find-case', '#tabs', '#tabs .tab-new', '#editor', 'body']) got[sel] = await rc(sel);
    await ev(() => document.querySelectorAll('.tab-menu').forEach(m => m.remove()));
    const tab = await rc('#tabs .tab.on'), tabMenu = await ev(() => !!document.querySelector('.tab-menu')); await pg.keyboard.press('Escape');
    const field = await rc('#find-input'); await wait(150); await pg.keyboard.press('Escape'); await wait(60); const link = await rc('a.brand-link'); await wait(100); await pg.keyboard.press('Escape'); await wait(60);
    // selected text: the app's Copy, not the browser's menu
    const selText = await ev(() => { const p = document.querySelector('#gs-win .gs-page p, #gs-win .gs-page li, #gs-win .gs-step'); const r = document.createRange(); r.selectNodeContents(p); const s = getSelection(); s.removeAllRanges(); s.addRange(r); const b = p.getBoundingClientRect(); const out = p.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: b.left + 4, clientY: b.top + 4 })) ? 'browser' : 'refused'; s.removeAllRanges(); return out; }); await wait(100); await pg.keyboard.press('Escape'); await wait(60);
    await ev(() => { window.benchAsk('A box', 'right clicked'); }); await wait(80); const inBox = await rc('.ui-ask'), onBack = await rc('.ui-ask-back'); await pg.keyboard.press('Escape'); await wait(60);
    await ev(() => { spin2help.close(); document.getElementById('find-close').click(); });
    check('lane 6, C (Q3 agreed): a right click on the app\'s own parts never gives the browser\'s menu - the top bar and its buttons, the status line, the bottom panel, a message, Getting Started, the Find bar\'s button, the tab bar, the code, one of the app\'s boxes (19 places)',
      Object.values(got).every(v => v === 'refused') && inBox === 'refused' && onBack === 'refused' && tab === 'refused', { got, inBox, onBack, tab });
    check('lane 6, C: a thing that has a menu of its own keeps it - a right click on a tab still gives the tab\'s menu', tabMenu, tabMenu);
    check('lane 6, C (his word of 22:30): the browser\'s menu comes nowhere on the app - not over a text field (the Find box), nor a link (the Propeller at the bar\'s left), nor selected text', field === 'refused' && link === 'refused' && selText === 'refused' && await ev(() => window.spin2browserMenu(document.getElementById('find-input')) === false), { field, link, selText });
  }

  // ── the View menu is as wide as its widest row ──
  { await pg.click('#tbm-view .tb-menu-btn'); await wait(100);
    const w = await ev(() => ['app-theme', 'view-theme'].map(id => { const s = document.getElementById(id), c = s.cloneNode(true); c.removeAttribute('id'); c.style.cssText = 'position:fixed;left:-999px;top:0;width:auto;min-width:0;font:' + getComputedStyle(s).font + ';padding:' + getComputedStyle(s).padding; document.body.appendChild(c); const need = c.offsetWidth; c.remove(); const p = s.closest('.tb-menu-pop').getBoundingClientRect(); return { id, has: s.offsetWidth, need, popRight: Math.round(p.right), page: innerWidth }; }));
    await pg.keyboard.press('Escape');
    check('lane 6, the View menu, nothing cut: each of its two drop-downs is as wide as its longest choice needs ("Dark, high contrast" was cut to "Dark, high contra"), and the menu is in the page', w.every(x => x.has >= x.need && x.popRight <= x.page), w);
  }

  // ── the four themes: the words of a box's buttons and of Reset's small print can be read (4.5 to 1 at the least) ──
  { const res = {};
    for (const t of ['dark', 'contrast', 'light', 'light-contrast']) { await ev(t => spin2appTheme.set(t), t); await wait(250); await pg.click('#tbm-file .tb-menu-btn'); await pg.click('#tb-reset'); await wait(120);
      const lumJs = () => { const lum = c => { const m = c.match(/[\d.]+/g).map(Number); if (m.length > 3 && m[3] < 0.5) return null; const [r, g, b] = m.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        const ground = e => { for (let x = e; x && x !== document.documentElement; x = x.parentElement) { const l = lum(getComputedStyle(x).backgroundColor); if (l !== null) return l; } return 0; };
        return [...document.querySelectorAll('.ui-ask button, .ui-ask small, .ui-ask-title, .ui-ask-text')].map(e => { const a = lum(getComputedStyle(e).color), b = ground(e); return [e.textContent.trim().slice(0, 14), +((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(1)]; }); };
      const r1 = await ev(lumJs); await pg.keyboard.press('Escape'); await wait(80); await ev(() => { window.benchAsk('Close it?', 'It has changes.', 'Close it'); }); await wait(100); const r2 = await ev(lumJs); await pg.keyboard.press('Escape'); await wait(80);
      res[t] = [...r1, ...r2].filter(x => x[1] < 4.5); }
    await ev(() => spin2appTheme.set('dark')); await wait(200);
    check('lane 6, the four themes: in Dark, Dark high contrast, Light and Light high contrast every word of the Reset box and of a question - the main button\'s too - stands 4.5 to 1 or more from its ground (the main button was black on blue, 3.2 to 1, in both light themes)', Object.values(res).every(r => !r.length), res);
  }
  // (lane 7's batch 4) the TOP mark in the light themes; the keyboard's place seen in Getting Started's topics and the Knowledge Base's list
  { const lum = "const lum = c => { const [r, g, b] = c.match(/[\\d.]+/g).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };";
    const top = {}; for (const t of ['dark', 'contrast', 'light', 'light-contrast']) { await ev(t => spin2appTheme.set(t), t); await wait(250); top[t] = await ev(new Function(lum + "const e = document.querySelector('#tabs .tab-top'), c = getComputedStyle(e), a = lum(c.color), b = lum(c.backgroundColor); return +((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(1);")); }
    await ev(() => spin2appTheme.set('dark')); await wait(200);
    check('lane 6, the four themes: a tab\'s TOP mark stands 4.5 to 1 or more from its amber in each (it was 2.9 to 1 in the light themes)', Object.values(top).every(k => k >= 4.5), top);
    await pg.click('#tb-help'); await wait(300); await ev(() => document.querySelector('#gs-win .x').focus()); await pg.keyboard.press('Tab'); await wait(60);
    const gsF = await ev(() => { const e = document.activeElement, c = getComputedStyle(e); return [e.className, c.outlineStyle, c.outlineWidth]; }); await ev(() => spin2help.close());
    await pg.click('#tb-kb'); await wait(600); await ev(() => document.querySelector('#kb-win .x').focus()); await pg.keyboard.press('Tab'); await wait(60);
    const kbF = await ev(() => { const e = document.activeElement, c = getComputedStyle(e); return [e.className, c.outlineStyle, c.outlineWidth]; }); await ev(() => document.querySelector('#kb-win .x').click());
    check('lane 6, J: the keyboard\'s place is seen on Getting Started\'s topic and on the Knowledge Base\'s list of pages (each took the focus and showed nothing)', /gs-t/.test(gsF[0]) && gsF[1] === 'solid' && /kb-list/.test(kbF[0]) && kbF[1] === 'solid', { gsF, kbF });
  }
  // the tab's menu wears the one shape of a right-click menu (lane 2's .bench-menu) beside its own class
  { await pg.click('#tabs .tab.on .tab-name', { button: 'right' }); await wait(100); const cls = await ev(() => document.querySelector('.tab-menu').className); await pg.keyboard.press('Escape');
    check('lane 6, one look for a right-click menu: the tab\'s menu has the shared class .bench-menu beside .tab-menu', /\bbench-menu\b/.test(cls) && /\btab-menu\b/.test(cls), cls); }

  // (lane 3's findings, in lane 6's files) the Terminal: Tab is the board's, Shift+Tab leaves it; a dragged panel height is kept
  { const p2 = await ctx.newPage(); const sent = [];
    await p2.addInitScript(() => { window.__sent = [];
      const fake = { getInfo: () => ({ usbVendorId: 0x0403, usbProductId: 0x6015 }), open: async () => { fake.readable = new ReadableStream({ start() {} }); fake.writable = new WritableStream({ write(c) { window.__sent.push([...c]); } }); }, close: async () => { fake.readable = null; fake.writable = null; }, readable: null, writable: null, setSignals: async () => {} };
      Object.defineProperty(navigator, 'serial', { value: { requestPort: async () => fake, getPorts: async () => [], addEventListener() {} }, configurable: true }); });
    await p2.setViewportSize({ width: 1600, height: 800 }); await p2.goto(DIST); await p2.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && window.spin2build && window.spin2serial); await p2.waitForTimeout(300);
    await p2.evaluate(() => spin2build.setView('terminal')); await p2.waitForTimeout(200); await p2.evaluate(() => document.getElementById('term-choose').click()); await p2.waitForTimeout(300);
    const btn = await p2.evaluate(() => { const b = document.getElementById('term-disconnect'); return b ? b.textContent.trim() : null; }); if (!(await p2.evaluate(() => spin2serial.isOpen))) { await p2.evaluate(() => document.getElementById('term-disconnect').click()); await p2.waitForTimeout(400); }
    const isOpen = await p2.evaluate(() => spin2serial.isOpen);
    await p2.evaluate(() => { window.__sent.length = 0; document.getElementById('term-out').focus(); }); await p2.keyboard.press('Tab'); await p2.waitForTimeout(120);
    const tab = await p2.evaluate(() => ({ still: document.activeElement.id === 'term-out', sent: window.__sent.flat() }));
    await p2.keyboard.press('Shift+Tab'); await p2.waitForTimeout(120); const sh = await p2.evaluate(() => ({ left: document.activeElement.id !== 'term-out' && document.activeElement !== document.body, on: document.activeElement.id || document.activeElement.tagName, sent: window.__sent.flat() }));
    check('lane 6, the Terminal, A + J (lane 3\'s finding): with the port open Tab is sent to the board (a 9) and the keyboard stays in the text; Shift+Tab sends nothing and the keyboard goes back to the control before it', isOpen && tab.still && tab.sent.join() === '9' && sh.left && sh.sent.join() === '9', { btn, isOpen, tab, sh });
    // THE TERMINAL'S MENU (Q6-4, answered by lane 1 from his word): Copy (the selected output) and Paste (the clipboard goes to the board)
    { await p2.evaluate(() => { window.__clip = ''; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: t => (window.__clip = String(t), Promise.resolve()), readText: () => Promise.resolve(window.__clip) } }); document.getElementById('term-out').append('hello board\n'); getSelection().removeAllRanges(); window.__sent.length = 0; });
      const tm = () => p2.evaluate(() => { const m = document.querySelector('.name-menu.bench-menu'); return m ? [...m.querySelectorAll('button')].map(b => b.textContent + (b.disabled ? ' (off: ' + b.title + ')' : '')) : null; });
      const at = await p2.evaluate(() => { const o = document.getElementById('term-out'), r = document.createRange(); r.selectNodeContents(o.lastChild); const b = r.getBoundingClientRect(); return [b.left + 12, b.top + b.height / 2 - 1]; });
      await p2.mouse.click(at[0], at[1], { button: 'right' }); await p2.waitForTimeout(150); const t1 = await tm(); await p2.keyboard.press('Escape'); await p2.waitForTimeout(60);
      await p2.evaluate(() => { const o = document.getElementById('term-out'), r = document.createRange(); r.setStart(o.lastChild, 0); r.setEnd(o.lastChild, 11); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
      await p2.mouse.click(at[0], at[1], { button: 'right' }); await p2.waitForTimeout(150); const t2 = await tm(); await p2.click('.name-menu.bench-menu button:has-text("Copy")', { timeout: 1500 }).catch(() => {}); await p2.waitForTimeout(120); const copied = await p2.evaluate(() => window.__clip);
      await p2.evaluate(() => { getSelection().removeAllRanges(); window.__clip = 'AB\nC'; window.__sent.length = 0; }); await p2.mouse.click(at[0], at[1], { button: 'right' }); await p2.waitForTimeout(150); await p2.click('.name-menu.bench-menu button:has-text("Paste")', { timeout: 1500 }).catch(() => {}); await p2.waitForTimeout(200);
      const pasted = await p2.evaluate(() => ({ sent: window.__sent.flat(), focus: document.activeElement.id, menu: !!document.querySelector('.name-menu.bench-menu') }));
      // Ctrl+V with the keyboard in the pane: the same (the browser's paste event)
      await p2.evaluate(() => { window.__sent.length = 0; const dt = new DataTransfer(); dt.setData('text/plain', 'ok\r\n'); document.getElementById('term-out').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }); await p2.waitForTimeout(150); const ctrlV = await p2.evaluate(() => window.__sent.flat());
      // (v262-pre1) opened by the keyboard, the menu leaves the keyboard in the pane (lane 2's keep): the first row is marked, the arrows move the mark, Enter does the marked row, nothing of it goes to the board but the paste
      await p2.evaluate(() => { getSelection().removeAllRanges(); window.__clip = 'Z'; window.__sent.length = 0; document.getElementById('term-out').focus(); }); await p2.keyboard.press('Shift+F10'); await p2.waitForTimeout(200);
      const kb1 = await p2.evaluate(() => { const m = document.querySelector('.name-menu.bench-menu'); return m ? { focus: document.activeElement.id, lit: [...m.querySelectorAll('button.lit')].map(b => b.textContent.trim()), rows: [...m.querySelectorAll('button')].map(b => b.textContent.trim() + (b.disabled ? ' (off)' : '')) } : null; });
      await p2.keyboard.press('ArrowDown'); await p2.keyboard.press('ArrowUp'); await p2.keyboard.press('End'); await p2.waitForTimeout(80); const kb2 = await p2.evaluate(() => { const m = document.querySelector('.name-menu.bench-menu'); return m ? { focus: document.activeElement.id, lit: [...m.querySelectorAll('button.lit')].map(b => b.textContent.trim()), sent: window.__sent.flat() } : null; });
      await p2.keyboard.press('Enter'); await p2.waitForTimeout(250); const kb3 = await p2.evaluate(() => ({ sent: window.__sent.flat(), focus: document.activeElement.id, menu: !!document.querySelector('.name-menu.bench-menu') }));
      await p2.keyboard.press('Shift+F10'); await p2.waitForTimeout(200); await p2.keyboard.press('Escape'); await p2.waitForTimeout(100); const kb4 = await p2.evaluate(() => ({ sent: window.__sent.flat(), focus: document.activeElement.id, menu: !!document.querySelector('.name-menu.bench-menu') }));
      check('lane 6, the Terminal\'s menu, A + J (v262-pre1, lane 2\'s keep): opened by the keyboard (Shift+F10) the keyboard STAYS IN THE PANE and a row is marked; the arrows and End move the mark and send nothing to the board; Enter on Paste sends the clipboard ("Z", 90) and nothing else; Esc shuts the menu, the keyboard still in the pane, nothing more sent', !!kb1 && kb1.focus === 'term-out' && kb1.lit.length === 1 && !!kb2 && kb2.focus === 'term-out' && kb2.lit.join() === 'Paste' && kb2.sent.length === 0 && kb3.sent.join() === '90' && kb3.focus === 'term-out' && !kb3.menu && kb4.sent.join() === '90' && kb4.focus === 'term-out' && !kb4.menu, { kb1, kb2, kb3, kb4 });
      // (v262-pre1, rule J) Shift+F10 is the keyboard's "menu": outside the code it was read as F10 and ran Load RAM on the real board. Plain F10 still does.
      const sf10 = await (async () => { await p2.evaluate(() => { const c = window.spin2commands; window.__ramWas = c.loadRam; window.__ram = 0; c.loadRam = () => { window.__ram++; }; }); const r = {};
        for (const [name, sel, view] of [['terminal', '#term-out', 'terminal'], ['messages', '#bp-body', 'messages'], ['compile', '#tb-compile', null]]) { await p2.evaluate(([sel, view]) => { window.__ram = 0; if (view) spin2build.setView(view); const e = document.querySelector(sel); if (e.tabIndex < 0) e.tabIndex = -1; e.focus(); }, [sel, view]); await p2.waitForTimeout(120); await p2.keyboard.press('Shift+F10'); await p2.waitForTimeout(200); r[name] = await p2.evaluate(() => window.__ram); await p2.keyboard.press('Escape'); await p2.waitForTimeout(60); }
        await p2.evaluate(() => { window.__ram = 0; spin2build.setView('terminal'); document.getElementById('term-out').focus(); }); await p2.keyboard.press('F10'); await p2.waitForTimeout(150); r.plain = await p2.evaluate(() => window.__ram);
        await p2.evaluate(() => { window.spin2commands.loadRam = window.__ramWas; }); return r; })();
      check('lane 6, the keys, J (v262-pre1): Shift+F10 - the keyboard\'s "menu" - does NOT run Load RAM with the keyboard in the Terminal\'s pane, in Messages or on a button of the top bar (it did, in all three: 1, 1, 1); plain F10 there still does', sf10.terminal === 0 && sf10.messages === 0 && sf10.compile === 0 && sf10.plain === 1, sf10);
      // with no port open Paste is dimmed and says why
      if (await p2.evaluate(() => spin2serial.isOpen)) { await p2.evaluate(() => document.getElementById('term-disconnect').click()); await p2.waitForTimeout(400); } const shut = !(await p2.evaluate(() => spin2serial.isOpen));
      await p2.mouse.click(at[0], at[1], { button: 'right' }); await p2.waitForTimeout(150); const t3 = await tm(); await p2.keyboard.press('Escape');
      check('lane 6, the Terminal\'s menu (Q6-4 answered): a right click on the real board\'s Terminal gives Copy and Paste - Copy is dimmed with no output selected and its hover says why; with "hello board" selected Copy puts it on the clipboard', !!t1 && t1.length === 2 && /^Copy \(off: .*No output is selected/.test(t1[0]) && t1[1] === 'Paste' && !!t2 && t2[0] === 'Copy' && copied === 'hello board', { t1, t2, copied });
      check('lane 6, the Terminal\'s menu: Paste sends the clipboard to the board as if typed - "AB", Enter (13), "C" - and the keyboard is in the Terminal; Ctrl+V in the pane sends the same way (it sent nothing before); with no port open Paste is dimmed and says "No port is open"', pasted.sent.join() === '65,66,13,67' && pasted.focus === 'term-out' && !pasted.menu && ctrlV.join() === '111,107,13' && shut && !!t3 && /^Paste \(off: .*No port is open/.test(t3[1]), { pasted, ctrlV, shut, t3 }); }
    // a dragged panel height (lane 3's key 'spin2.bph') is kept when the Virtual chip's tab is chosen; with none chosen the panel still grows for it
    const grow = await p2.evaluate(() => { const p = document.getElementById('buildpanel'); try { localStorage.removeItem('spin2.bph'); } catch (e) {} spin2build.setView('messages'); p.style.height = '160px'; spin2build.setView('vp2'); const a = p.offsetHeight; spin2build.setView('messages'); p.style.height = '160px'; localStorage.setItem('spin2.bph', '160'); spin2build.setView('vp2'); const b = p.offsetHeight; localStorage.removeItem('spin2.bph'); return [a, b]; });
    check('lane 6, the bottom panel, nothing moves by itself (lane 3\'s finding): a panel dragged to 160 px stays 160 when the Virtual chip\'s tab is chosen; with no height chosen it still grows to show the chip', grow[0] >= 240 && grow[1] === 160, grow);
    await p2.close(); }

  // (lane 7's batch 5, rule D) AI Access's two ticks say in a hover what a press does
  { await pg.click('#tb-ailink'); await wait(150); const tips = await ev(() => [...document.querySelectorAll('#ai-access label')].map(l => l.title)); await pg.keyboard.press('Escape');
    check('lane 6, AI Access, D: each of its three ticks (v267-pre5: "The AI may see this tab") has a hover that says what a press does', tips.length === 3 && tips.every(t => /ticks or unticks/.test(t)), tips); }

  // (his word of 22:11: "go by the guide") the buttons of every box are the app's one set of controls
  { const m = {}; const read = () => ev(() => [...document.querySelectorAll('.ui-ask-btns button')].map(e => { const c = getComputedStyle(e), r = e.getBoundingClientRect(); return { t: e.textContent.trim(), main: e.classList.contains('main'), h: Math.round(r.height), font: c.fontSize, bg: c.backgroundColor, edge: c.borderTopColor, words: c.color, r: c.borderTopLeftRadius }; }));
    await ev(() => { window.benchAsk('A question', 'x', 'Do it'); }); await wait(100); m.ask = await read(); await pg.keyboard.press('Escape'); await wait(60);
    await ev(() => { window.benchAskText('A name', 'x', 'a.spin2'); }); await wait(100); m.name = await read(); await pg.keyboard.press('Escape'); await wait(60);
    await pg.click('#tbm-file .tb-menu-btn'); await pg.click('#tb-reset'); await wait(120); m.reset = await read(); await pg.keyboard.press('Escape'); await wait(60);
    await pg.click('#tb-comment'); await wait(150); m.comment = await read(); await pg.keyboard.press('Escape'); await wait(60);
    const all = Object.values(m).flat(), mains = all.filter(b => b.main), plain = all.filter(b => !b.main);
    check('lane 6, the boxes\' buttons by the guide (his word of 22:11): in a question, a name, Reset and Comment every button is 22 high, 12px, 4px corners; a plain one #1d2430 with the #2f3746 edge, the main one #243a5c with the #4d78b8 edge and #e8f1ff words',
      all.length === 8 && all.every(b => b.h === 22 && b.font === '12px' && b.r === '4px') && plain.every(b => b.bg === 'rgb(29, 36, 48)' && b.edge === 'rgb(47, 55, 70)') && mains.length === 3 && mains.every(b => b.bg === 'rgb(36, 58, 92)' && b.edge === 'rgb(77, 120, 184)' && b.words === 'rgb(232, 241, 255)'), m);
    // the keyboard's mark on them is the guide's: 1px #4b78b8, offset 0
    await ev(() => { window.editor.focus(); window.benchAsk('A question', 'x', 'Do it'); }); await wait(100); await pg.keyboard.press('Tab'); const fc = await ev(() => { const c = getComputedStyle(document.activeElement); return [document.activeElement.textContent, c.outlineStyle, c.outlineWidth, c.outlineColor, c.outlineOffset]; }); await pg.keyboard.press('Escape'); await wait(60);
    check('lane 6, the boxes\' buttons, J: the keyboard\'s mark on a box\'s plain button is the guide\'s - outline 1px #4b78b8, offset 0', fc[0] === 'Cancel' && fc[1] === 'solid' && fc[2] === '1px' && fc[3] === 'rgb(75, 120, 184)' && fc[4] === '0px', fc);
    // ... and on a MAIN button the coloured grounds' mark (his word of 20:58, lane 1's answer to Q6-3): 2px #4d8dff - every button.main of the one set
    const mk = () => { const c = getComputedStyle(document.activeElement); return [document.activeElement.textContent.trim(), c.outlineStyle, c.outlineWidth, c.outlineColor, c.outlineOffset]; };
    await ev(() => { window.editor.focus(); window.benchAsk('A question', 'x', 'Do it'); }); await wait(100); await pg.keyboard.press('Tab'); await pg.keyboard.press('Tab'); const fm1 = await ev(mk); await pg.keyboard.press('Escape'); await wait(60);
    await pg.click('#tb-comment'); await wait(150); await pg.keyboard.press('Shift+Tab'); const fm2 = await ev(() => { const b = document.querySelector('.ui-comment button.main'); b.focus(); return null; }).then(() => pg.keyboard.press('Shift+Tab')).then(() => pg.keyboard.press('Tab')).then(() => ev(mk)); await pg.keyboard.press('Escape'); await wait(60);
    const sh = await ev(() => { const b = document.createElement('button'); b.className = 'main'; b.textContent = 'any main'; b.style.cssText = 'position:fixed;left:400px;top:400px;z-index:99999'; b.id = 'l6-main'; document.body.appendChild(b); const c = document.createElement('button'); c.id = 'l6-before'; c.style.cssText = 'position:fixed;left:300px;top:400px;z-index:99999'; document.body.insertBefore(c, b); c.focus(); return 1; }); await pg.keyboard.press('Tab'); const fm3 = await ev(mk); await ev(() => { document.getElementById('l6-main').remove(); document.getElementById('l6-before').remove(); window.editor.focus(); });
    const two = f => f[1] === 'solid' && f[2] === '2px' && f[3] === 'rgb(77, 141, 255)' && f[4] === '1px';
    check('lane 6, a main button, J (Q6-3 answered): the keyboard\'s mark on a MAIN button is the coloured grounds\' - 2px #4d8dff, 1 px off - in a question (Do it), in Comment, and on any button.main wherever it stands', fm1[0] === 'Do it' && two(fm1) && two(fm2) && two(fm3), { fm1, fm2, fm3 }); }

  // ── THE TEXT FIELDS' OWN MENU (his word of about 22:30, 24 Dec: "we should provide the copy/cut/paste drop-down where appropriate. This would
  //    totally eliminate the default browser drop-down menu") - window.benchFieldMenu, one piece for every box that is typed into ──
  { // a clipboard of the test's own: no leave to ask, and it can refuse
    await ev(() => { window.__clip = 'OLD'; window.__clipNo = false; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: t => window.__clipNo ? Promise.reject(new Error('no')) : (window.__clip = String(t), Promise.resolve()), readText: () => window.__clipNo ? Promise.reject(new Error('no')) : Promise.resolve(window.__clip) } }); });
    const menu = () => ev(() => { const ms = document.querySelectorAll('.name-menu.bench-menu'); if (!ms.length) return null; const m = ms[0], r = m.getBoundingClientRect(); return { n: ms.length, cls: m.className, rows: [...m.querySelectorAll('button')].map(b => b.textContent), off: [...m.querySelectorAll('button:disabled')].map(b => b.textContent + ': ' + b.title), tips: [...m.querySelectorAll('button')].every(b => b.title.length > 12), lit: (m.querySelector('button.on') || (m.contains(document.activeElement) && document.activeElement.tagName === 'BUTTON' ? document.activeElement : null) || {}).textContent || null, x: Math.round(r.left), y: Math.round(r.top), inPage: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, top: !!document.elementFromPoint(r.left + 12, r.top + 12).closest('.bench-menu') }; });
    const fld = () => ev(() => { const f = document.activeElement; return [f.id || f.className, f.value, f.selectionStart, f.selectionEnd]; });
    const pick = async name => { await pg.click(`.bench-menu button:has-text("${name}")`, { timeout: 1500 }).catch(() => {}); await wait(160); };      // (no menu, or the entry dimmed: the check after it says so)
    await ev(() => { window.editor.focus(); }); await pg.keyboard.press('Control+f'); await wait(100); await ev(() => { const f = document.getElementById('find-input'); f.value = ''; f.focus(); }); await pg.keyboard.type('hello world'); await ev(() => document.getElementById('find-input').setSelectionRange(0, 5));
    await pg.click('#find-input', { button: 'right', position: { x: 12, y: 10 } }); await wait(150); const m1 = await menu(), f1 = await fld();
    check('lane 6, a text field\'s menu, C: a right click in the Find box gives the app\'s own menu - Cut, Copy, Paste, Select all, in the shape of .bench-menu, in the page and on top, a hover on each - and the keyboard stays in the box with its selection as it was', !!m1 && m1.n === 1 && /\bbench-menu\b/.test(m1.cls) && m1.rows.join() === 'Cut,Copy,Paste,Select all' && !m1.off.length && m1.tips && m1.inPage && m1.top && f1[0] === 'find-input' && f1[2] === 0 && f1[3] === 5, { m1, f1 });
    await pick('Copy'); const c1 = [await ev(() => window.__clip), await fld(), await menu()];
    await pg.click('#find-input', { button: 'right', position: { x: 12, y: 10 } }); await wait(150); await pick('Cut'); const c2 = [await ev(() => window.__clip), (await fld())[1]]; await pg.keyboard.press('Control+z'); await wait(80); const c3 = (await fld())[1];
    await ev(() => { window.__clip = 'PASTED'; document.getElementById('find-input').setSelectionRange(6, 11); }); await pg.click('#find-input', { button: 'right', position: { x: 60, y: 10 } }); await wait(150); await pick('Paste'); await wait(100); const c4 = await fld(); await pg.keyboard.press('Control+z'); await wait(80); const c5 = (await fld())[1];
    await pg.click('#find-input', { button: 'right', position: { x: 60, y: 10 } }); await wait(150); await pick('Select all'); const c6 = await fld();
    check('lane 6, a text field\'s menu: Copy puts the selection on the clipboard and changes nothing; Cut takes it out and Ctrl+Z gives it back; Paste puts the clipboard in place of the selection and Ctrl+Z takes it back; Select all selects the whole box; each choice shuts the menu and leaves the keyboard in the box',
      c1[0] === 'hello' && c1[1][1] === 'hello world' && c1[1][0] === 'find-input' && c1[2] === null && c2[0] === 'hello' && c2[1] === ' world' && c3 === 'hello world' && c4[1] === 'hello PASTED' && c4[0] === 'find-input' && c5 === 'hello world' && c6[2] === 0 && c6[3] === 11, { c1, c2, c3, c4, c5, c6 });
    // what cannot be done is dimmed, and its hover says why
    await ev(() => document.getElementById('find-input').setSelectionRange(3, 3)); await pg.click('#find-input', { button: 'right', position: { x: 12, y: 10 } }); await wait(150); const d1 = await menu(); await pg.keyboard.press('Escape'); await wait(60);
    await ev(() => { const i = document.createElement('input'); i.id = 'l6-ro'; i.readOnly = true; i.value = 'fixed'; i.style.cssText = 'position:fixed;left:300px;top:300px;z-index:900'; document.body.appendChild(i); i.focus(); i.select(); }); await pg.click('#l6-ro', { button: 'right' }); await wait(150); const d2 = await menu(); await pg.keyboard.press('Escape'); await ev(() => document.getElementById('l6-ro').remove());
    check('lane 6, a text field\'s menu, D + L: what cannot be done is dimmed and its hover says why - with nothing selected Cut and Copy ("Nothing is selected"); in a box that cannot be typed in Cut and Paste', !!d1 && d1.off.length === 2 && d1.off.every(o => /^(Cut|Copy): Nothing is selected/.test(o)) && !!d2 && d2.off.length === 2 && d2.off.every(o => /^(Cut|Paste): This box cannot be typed in/.test(o)), { d1: d1 && d1.off, d2: d2 && d2.off });
    // left three ways (rule A)
    await ev(() => { const f = document.getElementById('find-input'); f.focus(); f.setSelectionRange(2, 7); }); await pg.click('#find-input', { button: 'right', position: { x: 20, y: 10 } }); await wait(150); await pg.keyboard.press('Escape'); await wait(80); const a1 = [await menu(), await ev(() => document.getElementById('findbar').hidden), await fld()];
    await pg.click('#find-input', { button: 'right', position: { x: 20, y: 10 } }); await wait(150); await pg.mouse.click(600, 500); await wait(80); const a2 = await menu();
    await ev(() => document.getElementById('replace-input').focus()); await pg.click('#replace-input', { button: 'right', position: { x: 20, y: 10 } }); await wait(150); const a3a = await ev(() => document.activeElement.id); await pg.click('#find-input', { button: 'right', position: { x: 20, y: 10 } }); await wait(200); const a3 = await menu(), a3f = await ev(() => document.activeElement.id); await pg.keyboard.press('Escape'); await wait(60);
    check('lane 6, a text field\'s menu, A: Esc shuts the menu alone (the Find bar stays, the keyboard is in the box, its selection as it was); a press elsewhere shuts it; a right click in another box moves it there - one menu, never two (M)', a1[0] === null && a1[1] === false && a1[2][0] === 'find-input' && a1[2][2] === 2 && a1[2][3] === 7 && a2 === null && !!a3 && a3.n === 1 && a3a === 'replace-input' && a3f === 'find-input', { a1, a2, a3: a3 && a3.n, a3a, a3f });
    // the keyboard alone (rule J): Shift+F10 or the Menu key, under the caret
    await ev(() => { const f = document.getElementById('find-input'); f.focus(); f.setSelectionRange(0, 5); }); await pg.keyboard.press('Shift+F10'); await wait(120); const k1 = await menu(), kr = await ev(() => { const r = document.getElementById('find-input').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), Math.round(r.bottom)]; });
    await pg.keyboard.press('ArrowDown'); const k2 = (await menu()).lit; await pg.keyboard.press('End'); const k3 = (await menu()).lit; await pg.keyboard.press('Home'); await pg.keyboard.press('ArrowDown'); await ev(() => { window.__clip = ''; }); await pg.keyboard.press('Enter'); await wait(150); const k4 = [await ev(() => window.__clip), await menu(), (await fld())[0]];
    await pg.keyboard.press('ContextMenu'); await wait(150); const k5 = await menu(); await pg.keyboard.press('Escape'); await wait(80); const k5b = [await menu(), await fld()];
    await pg.click('#find-input', { button: 'right', position: { x: 12, y: 10 } }); await wait(150); await pg.keyboard.type('x'); await wait(80); const k6 = [await menu(), (await fld())[1]]; await pg.keyboard.press('Control+z');
    check('lane 6, a text field\'s menu, J: Shift+F10 in a box opens it just under the box at the caret with its first entry lit; Down, End and Home go along the entries; Enter does the lit one (Copy); the Menu key opens it too and Esc gives the keyboard back to the box with its selection; in a menu the mouse opened a letter typed shuts it and goes into the box',
      !!k1 && k1.lit === 'Cut' && k1.x >= kr[0] && k1.x <= kr[1] && Math.abs(k1.y - kr[2]) <= 3 && k2 === 'Copy' && k3 === 'Select all' && k4[0] === 'hello' && k4[1] === null && k4[2] === 'find-input' && !!k5 && k5.lit === 'Cut' && k5b[0] === null && k5b[1][0] === 'find-input' && k5b[1][2] === 0 && k5b[1][3] === 5 && k6[0] === null && /x/.test(k6[1]), { k1, kr, k2, k3, k4, k5: k5 && k5.lit, k5b, k6 });
    // refused by the browser: said in the status line, with the key named (rule L)
    await ev(() => { window.__clipNo = true; const f = document.getElementById('find-input'); f.focus(); f.setSelectionRange(0, 5); }); await pg.click('#find-input', { button: 'right', position: { x: 12, y: 10 } }); await wait(150); await pick('Paste'); await wait(150); const l1 = await ev(() => [((document.getElementById('bp-status') || {}).textContent || '') + ' | ' + ((document.getElementById('st-diag') || {}).textContent || ''), document.getElementById('find-input').value]);      // (lane 2's engine said it in the bottom panel's status; from its stage 12 in the status line - either holds)
    await ev(() => { window.__clipNo = false; document.getElementById('find-close').click(); });
    check('lane 6, a text field\'s menu, L: when the browser does not give the page the clipboard, Paste says so (in the status line, or the bottom panel\'s status) and names Ctrl+V - it never fails silently - and the box is as it was', /did not give the clipboard to the page/.test(l1[0]) && /Ctrl\+V/.test(l1[0]) && /hello/.test(l1[1]), l1);
    // every box alike: Comment's text inside a box (Esc shuts the menu, not the box), a name's box, a number box, the Knowledge Base's search box
    const others = {};
    await pg.click('#tb-comment'); await wait(180); await pg.keyboard.type('some words'); await pg.keyboard.press('Shift+Home'); await pg.click('.cm-msg', { button: 'right', position: { x: 20, y: 10 } }); await wait(150); const b1 = await menu(); await pg.keyboard.press('Escape'); await wait(80); const b2 = await ev(() => [!document.querySelector('.name-menu'), !!document.querySelector('.ui-comment')]);
    await pg.keyboard.press('Shift+F10'); await wait(120); await pg.keyboard.press('Enter'); await wait(150); const b3 = await ev(() => [document.querySelector('.cm-msg').value, window.__clip, !!document.querySelector('.ui-comment')]); await pg.keyboard.press('Escape'); await wait(100); await ev(() => { const q = [...document.querySelectorAll('.ui-ask-btns button')].find(b => /discard|close|yes|ok/i.test(b.textContent)); if (document.querySelector('.ui-ask') && q) q.click(); }); await wait(80); await pg.keyboard.press('Escape'); await wait(60);
    others.comment = !!b1 && b1.rows.length === 4 && b1.top && b2[0] && b2[1] && b3[0] === '' && b3[1] === 'some words' && b3[2]; if (!others.comment) others.commentGot = { b1, b2, b3 };
    await ev(() => { spin2build.setView('vp2'); }); await wait(250); const nb = await ev(() => { const n = document.getElementById('vp2-clock-n'); return !!(n && n.offsetParent); });
    if (nb) { await pg.click('#vp2-clock-n'); await pg.keyboard.press('Control+a'); await pg.keyboard.type('12345'); await pg.keyboard.press('Shift+ArrowLeft'); await pg.keyboard.press('Shift+ArrowLeft'); await pg.keyboard.press('Shift+F10'); await wait(150); const n1 = await menu(); await pick('Cut'); const n2 = await ev(() => ['45', document.getElementById('vp2-clock-n').value]); await pg.keyboard.press('Control+z'); await wait(60); const n3 = await ev(() => document.getElementById('vp2-clock-n').value);
      others.number = !!n1 && n1.rows.length === 4 && n2[0] === '45' && n2[1] === '123' && n3 === '12345'; await ev(() => { const n = document.getElementById('vp2-clock-n'); n.value = '1'; n.dispatchEvent(new Event('input', { bubbles: true })); n.dispatchEvent(new Event('change', { bubbles: true })); n.blur(); }); } else others.number = 'not shown';
    await ev(() => { spin2build.setView('messages'); window.editor.focus(); }); await pg.keyboard.press('Control+k'); await wait(50);
    await ev(() => { if (window.spin2kb && spin2kb.open) spin2kb.open(); }); await wait(350); const kq = await ev(() => { const q = document.querySelector('.kb-win .kb-q'); return !!(q && q.offsetParent); });
    if (kq) { await pg.click('.kb-win .kb-q'); await pg.keyboard.type('smart pin'); await pg.keyboard.press('Control+a'); await pg.click('.kb-win .kb-q', { button: 'right', position: { x: 20, y: 8 } }); await wait(150); const q1 = await menu(); await pick('Copy'); others.kb = !!q1 && q1.rows.length === 4 && q1.top && await ev(() => window.__clip) === 'smart pin'; await ev(() => spin2kb.close()); } else others.kb = 'not shown';
    check('lane 6, a text field\'s menu, every box alike: Comment\'s text inside a box (Esc shuts the menu and the box stays; Shift+F10 then Enter cuts), a number box (the Virtual chip\'s clocks per step, by Shift+F10: Cut takes the two selected digits, Ctrl+Z gives them back), the Knowledge Base\'s search box', others.comment === true && others.number === true && others.kb === true, others);
    // a link and selected words: the app's own small menu
    await pg.click('a.brand-link', { button: 'right' }); await wait(150); const li = await menu(); await pick('Copy its address'); const li2 = await ev(() => window.__clip);
    await pg.click('#tb-help'); await wait(300); const st = await ev(() => { const p = document.querySelector('#gs-win .gs-page p, #gs-win .gs-page li, #gs-win .gs-step'); const r = document.createRange(); r.selectNodeContents(p); const s = getSelection(); s.removeAllRanges(); s.addRange(r); const b = p.getBoundingClientRect(); return [b.left + 6, b.top + 6, String(s)]; });
    await pg.mouse.click(st[0], st[1], { button: 'right' }); await wait(150); const se = await menu(); if (se) await pick('Copy'); const se2 = await ev(() => window.__clip); await ev(() => { getSelection().removeAllRanges(); spin2help.close(); });
    check('lane 6, C: over a link the app\'s menu has Open and Copy its address (the address is on the clipboard); over selected words it has Copy, and the words are on the clipboard', !!li && li.rows.join() === 'Open,Copy its address' && /^https?:/.test(li2) && !!se && se.rows.join() === 'Copy' && se2 === st[2] && se2.length > 5, { li: li && li.rows, li2, se: se && se.rows, se2: se2.slice(0, 40) });
    // the four themes: its words can be read
    const th = {}; await ev(() => window.editor.focus()); await pg.keyboard.press('Control+f'); await wait(100);
    for (const t of ['dark', 'contrast', 'light', 'light-contrast']) { await ev(t => spin2appTheme.set(t), t); await wait(250); await ev(() => { const f = document.getElementById('find-input'); f.focus(); f.setSelectionRange(3, 3); }); await pg.click('#find-input', { button: 'right', position: { x: 12, y: 10 } }); await wait(150);
      th[t] = await ev(() => { const lum = c => { const m = c.match(/[\d.]+/g).map(Number); if (m.length > 3 && m[3] < 0.5) return null; const [r, g, b] = m.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        const m = document.querySelector('.name-menu.bench-menu'), g = lum(getComputedStyle(m).backgroundColor); return [...m.querySelectorAll('button')].map(b => { const a = lum(getComputedStyle(b).color); return [b.textContent, b.disabled, +((Math.max(a, g) + 0.05) / (Math.min(a, g) + 0.05)).toFixed(1)]; }); }); await pg.keyboard.press('Escape'); await wait(60); }
    await ev(() => { spin2appTheme.set('dark'); document.getElementById('find-close').click(); try { delete navigator.clipboard; } catch (x) {} }); await wait(200);
    check('lane 6, a text field\'s menu, the four themes: an entry that can be done stands 4.5 to 1 or more from the menu\'s ground in each (the dimmed ones are lane 2\'s colour: measured, not held here)', Object.values(th).every(r => r.length === 4 && r.every(x => x[1] || x[2] >= 4.5)), th); }

  // the Virtual chips' Terminal alike (last: it leaves the Virtual P2 running)
  { await ev(() => { window.__clip = 'hi\nyou'; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: t => (window.__clip = String(t), Promise.resolve()), readText: () => Promise.resolve(window.__clip) } }); PropellerBench.open('ok.spin2', 'PUB go()\n  repeat\n    pintoggle(56)\n    waitms(100)\n', { top: true, replace: true }); spin2build.setView('vp2'); }); await wait(300);
    const tm = () => ev(() => { const m = document.querySelector('.name-menu.bench-menu'); return m ? [...m.querySelectorAll('button')].map(b => b.textContent + (b.disabled ? ' (off)' : '')) : null; });
    await pg.click('#vp2-boot'); await wait(1200); await ev(() => spin2build.setView('vp2')); await wait(200); if (!(await ev(() => document.getElementById('vp2-serial').classList.contains('term')))) { await pg.click('#vp2-term'); await wait(200); }
    await pg.click('#vp2-serial', { button: 'right', position: { x: 60, y: 30 } }); await wait(150); const v1 = await tm(); await pg.click('.name-menu.bench-menu button:has-text("Paste")', { timeout: 1500 }).catch(() => {}); await wait(300);
    const v2 = await ev(() => [document.getElementById('vp2-typed').textContent, document.activeElement.id]);
    await pg.click('#vp2-term'); await wait(200); const shown = await ev(() => { const e = document.getElementById('vp2-serial'); return !e.hidden && !!e.offsetParent; }); let v3 = 'pane not shown';
    if (shown) { await ev(() => getSelection().removeAllRanges()); await pg.click('#vp2-serial', { button: 'right', position: { x: 60, y: 10 } }); await wait(150); v3 = await tm(); await pg.keyboard.press('Escape'); }
    await ev(() => { try { delete navigator.clipboard; } catch (x) {} });
    check('lane 6, the Terminal\'s menu, the Virtual chip\'s alike: with its Terminal on a right click on the pane gives Copy (dimmed, nothing selected) and Paste; Paste sends "hi", Enter, "you" into the chip\'s pin (the typed line shows hi CR you) and the keyboard is in the pane; with the Terminal off the pane has no Paste', !!v1 && v1.join() === 'Copy (off),Paste' && /hi\s*CR\s*you/.test(v2[0]) && v2[1] === 'vp2-serial' && (v3 === 'pane not shown' || v3 === null), { v1, v2, v3 }); }

  check('lane 6, keys: no page error', errs.length === 0, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] }), ctx = await b.newContext({ viewport: { width: 1600, height: 800 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || process.env.L6_SHORT ? '' : '\n     got ' + JSON.stringify(got).slice(0, 1800))); };
  await module.exports(ctx, 'file://' + (process.env.L6_PAGE ? path.resolve(process.env.L6_PAGE) : path.join(__dirname, '..', 'dist', 'p2-bench.html')), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
