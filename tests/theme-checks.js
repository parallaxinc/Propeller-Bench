// (v227) View | App theme (the whole page: Dark, High contrast, Light, Light high contrast) and View | Editor theme: the
// whole looks of Styles to choose in the View menu, with High contrast among them
// (JonnyMac, 29 Nov 2026: "Is there an overall page theme setting? I'm finding the dark gray text on black background
// difficult to read"; Chip: "Some theme options under View would be good"). Called from run.js; also alone.
const path = require('path');
module.exports = async function themeChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.spin2styles && window.editor && window.editor.buf);
  await pg.evaluate(() => { try { localStorage.clear(); } catch {} }); await pg.reload(); await pg.waitForFunction(() => window.spin2styles && window.editor && window.editor.buf);
  const lum = c => { const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(String([].concat(c)[0])); return m ? (parseInt(m[1], 16) * 0.2126 + parseInt(m[2], 16) * 0.7152 + parseInt(m[3], 16) * 0.0722) / 255 : -1; };
  const look = () => pg.evaluate(() => ({ theme: spin2styles.theme, sel: document.getElementById('view-theme').value, bg: editor.theme.background, gut: editor.theme.gutterText, cmt: editor.theme.styles.comment.fill, own: spin2styles.hasOwnChanges() }));
  const first = await look(), opts = await pg.evaluate(() => [...document.getElementById('view-theme').options].map(o => o.value));
  await pg.click('#tbm-view .tb-menu-btn'); await pg.selectOption('#view-theme', 'contrast'); await pg.waitForTimeout(200);
  const hc = await look(), open = await pg.evaluate(() => !document.querySelector('#tbm-view .tb-menu-pop').hidden);
  await pg.reload(); await pg.waitForFunction(() => window.spin2styles && window.editor && window.editor.buf); await pg.waitForTimeout(200);
  const kept = await look();
  check('View | Theme: the menu lists the looks (Classic first, then High contrast, then the others of Styles) and shows the one in use; High contrast puts brighter comments and line numbers on a black page, at once, and is still there after a reload - with nothing counted as the person\'s own change',
    opts[0] === 'classic' && opts[1] === 'contrast' && opts.length >= 6 && first.theme === 'classic' && first.sel === 'classic' && !first.own
    && hc.theme === 'contrast' && hc.bg === '#000000' && lum(hc.cmt) > lum(first.cmt) + 0.1 && lum(hc.gut) > lum(first.gut) + 0.2 && open
    && kept.theme === 'contrast' && kept.sel === 'contrast' && kept.bg === '#000000' && !kept.own, { opts, first, hc, open, kept });
  // a change of the person's own in Styles is not thrown away without asking
  const asked = await pg.evaluate(() => { spin2styles.current.chrome.cursor = '#00ff00'; spin2styles.applyAll(); const q = []; const no = spin2styles.chooseTheme('classic', m => { q.push(m); return false; }); const stay = spin2styles.theme;
    const yes = spin2styles.chooseTheme('classic', m => { q.push(m); return true; }); return { no, stay, yes, now: spin2styles.theme, q: q.length, sel: document.getElementById('view-theme').value, cursor: editor.theme.cursor }; });
  // (v240-pre4) the menu asks in the page, not with confirm() (refused unseen in the claude.ai pane)
  const menu = await pg.evaluate(async () => { window.confirm = () => false; spin2styles.current.chrome.cursor = '#00ff00'; spin2styles.applyAll(); const sel = document.getElementById('view-theme'), was = spin2styles.theme, to = was === 'contrast' ? 'classic' : 'contrast';
    const pick = async lab => { sel.value = to; sel.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 100)); const box = document.querySelector('.ui-ask'), t = box && box.querySelector('.ui-ask-title').textContent, b = box && [...box.querySelectorAll('button')].find(x => x.textContent === lab); if (b) b.click(); await new Promise(r => setTimeout(r, 100)); return { t, theme: spin2styles.theme, sel: sel.value }; };
    const no = await pick('Cancel'), yes = await pick('Change it'); return { was, to, no, yes }; });
  check('View | Theme asks in the page (v240-pre4): with changes of the person\'s own, the menu shows the app\'s own box - Cancel leaves the theme and the menu as they were, Change it changes it - with confirm() answering No throughout, as in the claude.ai pane',
    menu.no.t === 'Change the theme?' && menu.no.theme === menu.was && menu.no.sel === menu.was && menu.yes.theme === menu.to && menu.yes.sel === menu.to, menu);
  check('View | Theme: with a change of the person\'s own in Styles it asks first - No leaves everything, Yes gives the theme (Classic again: the built-in cursor colour)', asked.no === false && asked.stay === 'contrast' && asked.yes === true && asked.now === 'classic' && asked.q === 2 && asked.sel === 'classic' && asked.cursor !== '#00ff00', asked);
  check('the built-in look is a little brighter than v226\'s where it was dimmest (comments were #7e8a96, line numbers #4b5263)', lum(first.cmt) > lum('#7e8a96') && lum(first.gut) > lum('#4b5263') && lum(first.gut) < 0.5, first);
  // ── the app's own theme (the whole page) ──
  // a test picture: bars of the purest colours in a canvas, to be read back off the screen in each theme
  await pg.evaluate(() => { const c = document.createElement('canvas'); c.id = 'bars'; c.width = 160; c.height = 20; c.style.cssText = 'position:fixed;left:600px;top:300px;z-index:99999;width:160px;height:20px';
    const g = c.getContext('2d'); ['#0000ff', '#ff0000', '#00ff00', '#ffff00', '#00ffff', '#ff00ff', '#ffffff', '#808080'].forEach((k, i) => { g.fillStyle = k; g.fillRect(i * 20, 0, 20, 20); }); document.body.appendChild(c); });
  const bars = async () => { const shot = await pg.screenshot({ clip: { x: 600, y: 300, width: 160, height: 20 } });
    return pg.evaluate(async b64 => { const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode(); const c = document.createElement('canvas'); c.width = 160; c.height = 20; const g = c.getContext('2d'); g.drawImage(im, 0, 0); return [0, 1, 2, 3, 4, 5, 6, 7].map(i => [...g.getImageData(i * 20 + 10, 10, 1, 1).data].slice(0, 3).join(',')).join(' '); }, shot.toString('base64')); };
  const TRUE = '0,0,255 255,0,0 0,255,0 255,255,0 0,255,255 255,0,255 255,255,255 128,128,128';
  const cls = async () => ({ ...(await pg.evaluate(() => { const lum = c => { const m = /(\d+), (\d+), (\d+)/.exec(c); return m ? Math.round((+m[1] * 0.2126 + +m[2] * 0.7152 + +m[3] * 0.0722) / 2.55) : -1; };
    const st = document.getElementById('statusbar'), btn = document.querySelector('#toolbar .tb-menu-btn');
    return { cls: [...document.documentElement.classList].filter(c => /^app-/.test(c)), sel: document.getElementById('app-theme').value,
      page: lum(getComputedStyle(document.body).backgroundColor), words: lum(getComputedStyle(document.body).color), dim: lum(getComputedStyle(st).color), btnBg: lum(getComputedStyle(btn).backgroundColor), btnFg: lum(getComputedStyle(btn).color),
      bodyBg: getComputedStyle(document.body).backgroundColor, canvas: getComputedStyle(document.querySelector('#editor canvas')).filter,
      filtered: [...document.querySelectorAll('html, body *')].filter(e => getComputedStyle(e).filter !== 'none').length, get: spin2appTheme.get() }; })), bars: await bars() });
  const a0 = await cls(), aopts = await pg.evaluate(() => [...document.getElementById('app-theme').options].map(o => o.value));
  await pg.click('#tbm-view .tb-menu-btn'); await pg.selectOption('#app-theme', 'contrast'); const a1 = await cls();
  await pg.selectOption('#app-theme', 'light'); const a2 = await cls();
  await pg.selectOption('#app-theme', 'light-contrast'); const a3 = await cls();
  await pg.reload(); await pg.waitForFunction(() => window.spin2appTheme && window.editor && window.editor.buf); const a4 = await pg.evaluate(() => ({ cls: [...document.documentElement.classList].filter(c => /^app-/.test(c)), sel: document.getElementById('app-theme').value, get: spin2appTheme.get() }));
  await pg.evaluate(() => spin2appTheme.set('dark')); const a5 = await cls();
  check('View | App theme: four schemes of real colours (percent of white: the page, its words, its dimmest words) - Dark is the page as it was written (a #121419 page); High contrast has brighter words on a darker page; Light has dark words on a pale page; Light, high contrast darker words on a whiter one. One at a time, kept over a reload, and Dark again is Dark exactly',
    JSON.stringify(aopts) === JSON.stringify(['dark', 'contrast', 'light', 'light-contrast']) && a0.cls.length === 0 && a0.sel === 'dark' && a0.bodyBg === 'rgb(18, 20, 25)'
    && JSON.stringify(a1.cls) === '["app-contrast"]' && a1.page < a0.page && a1.words > a0.words && a1.dim > a0.dim + 8
    && JSON.stringify(a2.cls) === '["app-light"]' && a2.page > 80 && a2.words < 30 && a2.dim < 60 && a2.btnBg > 60 && a2.btnFg < 40
    && JSON.stringify(a3.cls) === '["app-light-contrast"]' && a3.page > a2.page && a3.words < a2.words && a3.dim < a2.dim - 8
    && JSON.stringify(a4.cls) === '["app-light-contrast"]' && a4.sel === 'light-contrast' && a4.get === 'light-contrast' && a5.cls.length === 0 && a5.sel === 'dark' && JSON.stringify({ ...a5, bars: 0 }) === JSON.stringify({ ...a0, bars: 0 }), { aopts, a0, a1, a2, a3, a4, a5 });
  check('View | App theme: NOTHING IS FILTERED in any theme (Chip: "have the actual colors stored for each theme, so no filters are needed") - not the page, not a part of it, not the editor\'s canvas', [a0, a1, a2, a3].every(x => x.filtered === 0 && x.canvas === 'none'), [a0.filtered, a1.filtered, a2.filtered, a3.filtered]);
  check('View | App theme: A PICTURE COMES OUT EXACTLY AS IT IS DRAWN in every theme - bars of pure blue, red, green, yellow, cyan, magenta, white and mid grey in a canvas read back off the screen unchanged (the first filter way lost the blue: Chip, "like some blue-light blocker has been enabled")',
    a0.bars === TRUE && a1.bars === TRUE && a2.bars === TRUE && a3.bars === TRUE, { a0: a0.bars, a1: a1.bars, a2: a2.bars, a3: a3.bars });
  // the build's step itself: every colour of a declaration is a variable, with a colour of its own in each theme
  { const { themeCss } = require('../tools/app-themes.js'), fs = require('fs'), t = themeCss(fs.readFileSync(path.join(__dirname, '..', 'src', 'style.css'), 'utf8'));
    const lines = t.css.split('\n'), n = k => (lines[k].match(/--a[fbe][0-9a-z]+:/g) || []).length, rules = lines.slice(5).join('\n').replace(/@keyframes\s+tb-brain-[\w-]+\s*\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, '').replace(/[^{}]*\.tb-brain\b[^{}]*\{[^{}]*\}/g, '').replace(/[^{}]*html\.app-(?:light|contrast)[^{}]*\{[^{}]*\}/g, '');   // (v260-pre22: nor the rules written for a theme - their colours are that theme's as written)
    const ownKept = /html\.app-light \.rs-row \.rs-share \{ background: #e8f6ec; color: #145c30;/.test(t.css);
      // (v245: without the pictures' rules - the brain keeps its colours in every theme)
    const brainKept = ownKept && /\.tb-brain\.on \.bd \{ fill: #ff6fb0; \}/.test(t.css) && /@keyframes tb-brain-bd \{ 0%, 100% \{ fill: #ff6fb0; \} 50% \{ fill: #fff0f7; \} \}/.test(t.css) && /html\.app-light #toolbar \.tb-brain::before[^{]*\{ display: none; \}/.test(t.css);
    const loose = (rules.match(/(?:^|[;{\s])(?:color|background(?:-color)?|border(?:-[a-z]+)*|outline(?:-color)?|fill|stroke)\s*:[^;{}]*?(?:#[0-9a-fA-F]{3,8}\b|rgba?\()/g) || []);
    const sample = themeCss('#abc { color: #fff; background: #000 url(x#fff.png); box-shadow: 0 0 2px #000; } @media (min-width: 1px) { .x { border: 1px solid rgba(255, 0, 0, 0.5); } }').css.split('\n').pop();
    check('the build\'s theme step (tools/app-themes.js): every colour in a colour, background, border, outline, fill or stroke of style.css has become a variable (none left written out - but a picture\'s: the top bar\'s brain keeps its own colours in every theme, v245, and has no halo in the light ones - nor a rule written for a theme, which keeps its colours as written), each of the three themes lists a colour for every one of them, and selectors, url()s and shadows are left alone',
      t.count > 250 && n(1) === t.count && n(2) === t.count && n(3) === t.count && n(4) === t.count && loose.length === 0 && brainKept
      && /^#abc \{ color: var\(--af\w+\); background: var\(--ab\w+\) url\(x#fff\.png\); box-shadow: 0 0 2px #000; \} @media \(min-width: 1px\) \{ \.x \{ border: 1px solid var\(--ae\w+\); \} \}$/.test(sample), { count: t.count, n: [n(1), n(2), n(3), n(4)], loose: loose.slice(0, 5), sample, brainKept }); }
  // (v228-pre1) Chip, 30 Nov 09:11: "The vertical column that shows source line numbers needs to follow the light or dark app theme."
  { const gut = async id => pg.evaluate(async id => { spin2appTheme.set(id); await new Promise(r => setTimeout(r, 300)); const c = editor.canvas, d = c.getContext('2d').getImageData(3, Math.round(c.height / 2), 1, 1).data; return { ink: editor.gutterInk, px: Math.round((d[0] + d[1] + d[2]) / 3) }; }, id);
    const g0 = await gut('dark'), g1 = await gut('contrast'), g2 = await gut('light'), g3 = await gut('light-contrast'), g4 = await gut('dark');
    check('View | App theme: the editor\'s line-number column follows the app theme - in Light and Light high contrast it is a light strip (the page\'s own colours for it, dark numbers), in Dark and Dark high contrast it is the editor theme\'s own dark one, and it goes back with the theme',
      g0.ink === null && g1.ink === null && g0.px < 40 && g1.px < 40 && g2.ink && g3.ink && g2.px > 200 && g3.px >= g2.px && g4.ink === null && g4.px === g0.px, { g0, g1, g2, g3, g4 }); }
  // (v228-pre11) the editor's scroll bars are the editor's: their thumb is LIGHT over the editor's dark background in every app
  // theme (the build had turned it black in the two light ones - Chip, 1 Dec: "the vertical scroll bar has disappeared")
  { const thumb = id => pg.evaluate(async id => { spin2appTheme.set(id); editor.requestDraw(); await new Promise(r => setTimeout(r, 120));
      const m = getComputedStyle(editor.scroller, '::-webkit-scrollbar-thumb').backgroundColor.match(/[\d.]+/g) || [], bg = Spin2Editor.rgb(editor.theme.background);
      return { id, sum: +m[0] + +m[1] + +m[2], a: m.length > 3 ? +m[3] : 1, dark: Spin2Editor.luma(bg) < 0.18 }; }, id);
    const t = []; for (const id of ['dark', 'contrast', 'light', 'light-contrast', 'dark']) t.push(await thumb(id));
    check('View | App theme: the editor\'s scroll bar can be seen in every app theme - its thumb is light (and at least 18% there) over the editor\'s own dark background, in Light and Light high contrast as in the dark ones',
      t.every(x => x.dark && x.sum === 765 && x.a >= 0.18), t); }
  await pg.evaluate(() => { try { localStorage.clear(); } catch {} });
  // (v232) the browser's own parts follow the theme (scroll bars, the lists of a select), and a label whose colour comes from the code is darkened on a light page
  { await pg.evaluate(async () => { await spin2project.openFile({ name: 'themed.spin2' }, new TextEncoder().encode('CON _clkfreq = 20_000_000\nPUB go() | x, y\n  repeat\n    x, y := rotxy(1000, 0, 5)\n'), { asTop: true }); });
    await pg.waitForTimeout(200); await pg.evaluate(() => spin2vp2.simulate()); await pg.waitForFunction(() => spin2vp2.active, null, { timeout: 30000 }); await pg.waitForTimeout(500);
    await pg.evaluate(() => { if (window.spin2tools && !spin2tools.shown) spin2tools.show(true); document.getElementById('vp2-cordic').click(); }); await pg.waitForSelector('.sy-cordic .sy-qk', { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(500);
    const look = id => pg.evaluate(async id => { spin2appTheme.set(id); await new Promise(r => setTimeout(r, 250)); const lum = e => { if (!e) return null; const m = /rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)/.exec(getComputedStyle(e).color) || /color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/.exec(getComputedStyle(e).color); if (!m) return getComputedStyle(e).color; const k = /^color/.test(getComputedStyle(e).color) ? 255 : 1; return Math.round(0.2126 * m[1] * k + 0.7152 * m[2] * k + 0.0722 * m[3] * k); };
      const w = document.querySelector('.sy-cordic'), qs = [...w.querySelectorAll('.sy-qk')]; return { scheme: getComputedStyle(document.documentElement).colorScheme, q: qs.map(lum), dim: qs.length ? +getComputedStyle(qs.find(e => !e.classList.contains('on')) || qs[0]).opacity : null, n: lum(w.querySelector('.ps-n')) }; }, id);
    const D = await look('dark'), Lt = await look('light'), Lc = await look('light-contrast'), Dc = await look('contrast'); await pg.evaluate(() => { spin2appTheme.set('dark'); spin2vp2.stop(); });
    check('themes, the browser\'s own parts and the coloured labels (v232): the page says color-scheme dark in Dark and High contrast and light in the two Light themes (scroll bars and the lists of selects follow); the CORDIC window\'s command names and a table\'s name column - whose colours come from the code - are bright on the dark page and DARKENED on a light one (they were the same pastel: QLOG could not be read), a command not in the pipeline dimmed less there',
      D.scheme === 'dark' && Dc.scheme === 'dark' && Lt.scheme === 'light' && Lc.scheme === 'light' && D.q.length === 8 && D.q.every(v => v > 110) && Lt.q.every(v => v < 125) && Lc.q.every(v => v < 90) && D.n > 150 && Lt.n < 110 && D.dim < 0.5 && Lt.dim > 0.55, { D, Lt, Lc, Dc }); }
  check('View | Theme: no page errors', errs.length === 0, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1300, height: 900 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2500))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
