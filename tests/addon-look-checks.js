// v260-pre39, the interface audit's batch 5 (findings 44-49): THE ADD-ONS HAVE THE APP'S LOOK.
// The app gives every add-on's page its controls (button, button.main, select, field, check box, radio, slider), its font (Spin2Mono), the dark scheme, its scroll
// bar and its colours as variables (src/addonwin.js LOOK); Bench.fit makes the frame as tall as the page; Bench.look('form') makes a page follow the app's theme
// (a screen stays dark); a window's title says the kind only when it is not the name; the release's add-ons leave no empty band and bring no font of their own.
// Called from run.js; also alone.
const path = require('path'), fs = require('fs');
const AD = path.join(__dirname, 'addons'), rd = f => fs.readFileSync(path.join(AD, f), 'utf8');
// a page with nothing of its own but the controls: a SCREEN (lookscreen) and the same as a FORM (lookform)
const PAGE = form => `addon({
  about: { name: '${form ? 'lookform' : 'lookscreen'}', describes: 'a test page of plain controls', use: 'none' },
  pins: [{ name: 'A', dir: 'in' }],
  make() { return { n: 0 }; },
  edge(s) { s.n++; },
  view(s) { return { n: s.n }; },
  window: \`<style>body { padding: 10px; width: 280px; } #more { height: 60px; display: none; }</style>
<div id="row"><button id="b">Plain</button> <button id="m" class="main">Main</button> <select id="s"><option>one</option></select> <input id="i" value="12"></div>
<div><input id="c" type="checkbox"> <input id="r" type="radio"> <input id="g" type="range"></div>
<div id="fig" style="font: 12px var(--mono)">0123456789</div>
<div id="more">more</div>
<script>
  var seen = [];
  Bench.on(function (d) { seen.push(d.theme); window.themes = seen; if (seen.length === 1) { ${form ? "Bench.look('form'); " : ''}Bench.fit(300); } });
  window.grow = function (on) { document.getElementById('more').style.display = on ? 'block' : 'none'; Bench.fit(300); };
<\\/script>\`,
});
`;
module.exports = async function addonLookChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.setViewportSize({ width: 1600, height: 1000 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2addons && window.spin2appTheme);
  const e = (f, a) => pg.evaluate(f, a), wait = ms => pg.waitForTimeout(ms);
  const frameOf = async name => { const h = await pg.$(`.ao-win[data-addon="${name}"] .ao-frame`); return h ? h.contentFrame() : null; };
  const poll = async (f, ms = 8000) => { const t0 = Date.now(); for (;;) { let v = null; try { v = await f(); } catch {} if (v) return v; if (Date.now() - t0 > ms) return null; await wait(100); } };
  await e(() => spin2appTheme.set('dark'));
  for (const s of [PAGE(false), PAGE(true)]) await e(s => PropellerBench.tool('addon', { action: 'put', source: s }), s);
  await e(() => PropellerBench.open('look.spin2', 'PUB go()\n  repeat\n    waitms(100)\n\n{ addon lookscreen\n  A=P0\n}\n{ addon lookform F\n  A=P1\n}\n', { top: true, replace: true }));
  await e(() => PropellerBench.tool('addon', { action: 'window', name: 'lookscreen' })); await e(() => PropellerBench.tool('addon', { action: 'window', name: 'F' }));
  const fs1 = await poll(() => frameOf('lookscreen')), ff = await poll(() => frameOf('F'));
  await poll(async () => fs1 && ff && (await fs1.evaluate(() => (window.themes || []).length)) && (await ff.evaluate(() => (window.themes || []).length)));
  await wait(500);
  const look = f => f.evaluate(() => { const cs = (id, p) => getComputedStyle(document.getElementById(id))[p], h = getComputedStyle(document.documentElement), b = getComputedStyle(document.body);
    return { scheme: h.colorScheme, body: [b.backgroundColor, b.color], btn: [cs('b', 'backgroundColor'), cs('b', 'color'), cs('b', 'borderTopColor'), cs('b', 'fontSize'), cs('b', 'borderTopLeftRadius')],
      main: [cs('m', 'backgroundColor'), cs('m', 'color')], sel: [cs('s', 'backgroundColor'), cs('s', 'color'), cs('s', 'fontSize')], inp: [cs('i', 'backgroundColor'), cs('i', 'color'), cs('i', 'fontFamily')],
      accent: cs('g', 'accentColor'), mono: cs('fig', 'fontFamily'), font: document.fonts.check('12px Spin2Mono'), figW: document.getElementById('fig').getBoundingClientRect().width > 0 && (() => { const s = document.createElement('span'); s.style.font = '12px Spin2Mono'; s.textContent = '0123456789'; document.body.append(s); const w = s.getBoundingClientRect().width; s.style.font = '12px monospace'; const w2 = s.getBoundingClientRect().width; s.remove(); return [w, w2]; })(),
      themes: window.themes, theme: Bench.theme, inner: [innerWidth, innerHeight], over: [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight],
      bottom: Math.round(Math.max(...[...document.body.querySelectorAll('*')].filter(c => !/SCRIPT|STYLE/.test(c.tagName)).map(c => { const r = c.getBoundingClientRect(); return r.width || r.height ? r.bottom : 0; })) + parseFloat(b.paddingBottom)) }; });
  // the app's own window, to hold the page's colours to
  const app = () => e(() => { const w = document.querySelector('.ao-win[data-addon="F"]'), c = getComputedStyle(w), f = w.querySelector('.ao-frame'); return { bg: c.backgroundColor, fg: c.color, frameBg: getComputedStyle(f).backgroundColor, frame: [f.offsetWidth, f.offsetHeight], form: f.classList.contains('ao-form') }; });
  const s0 = fs1 ? await look(fs1) : null, f0 = ff ? await look(ff) : null, a0 = await app();
  check('add-on look, THE APP\'S CONTROLS IN EVERY PAGE (audit 44, 45): a page that styles nothing has the dark scheme, the app\'s button (ground #1d2430, edge #2f3746, 11 px, 4 px corners), its blue main button, its drop-down and field (ground #0f1217; the field in Spin2Mono), a slider in the app\'s accent - and the app\'s font is in the page (Spin2Mono is loaded there: var(--mono) is it, not the system\'s)',
    s0 && s0.scheme === 'dark' && s0.body[0] === 'rgb(16, 19, 24)' && s0.btn.join('|') === 'rgb(29, 36, 48)|rgb(200, 205, 216)|rgb(47, 55, 70)|11px|4px' && s0.main[0] === 'rgb(36, 58, 92)' && s0.sel[0] === 'rgb(15, 18, 23)' && s0.sel[2] === '11px' &&
    s0.inp[0] === 'rgb(15, 18, 23)' && /Spin2Mono/.test(s0.inp[2]) && /Spin2Mono/.test(s0.mono) && s0.font === true && s0.accent === 'rgb(90, 140, 255)', s0);
  check('add-on look, Bench.fit (audit 48): the frame is as wide as asked and as tall as what the page shows - nothing left over under it, nothing cut (screen and form)',
    s0 && f0 && s0.inner[0] === 300 && Math.abs(s0.inner[1] - s0.bottom) <= 1 && s0.over[0] <= 0 && s0.over[1] <= 0 && Math.abs(f0.inner[1] - f0.bottom) <= 1, { s: s0 && [s0.inner, s0.bottom, s0.over], f: f0 && [f0.inner, f0.bottom] });
  // it grows and SHRINKS with the page
  await fs1.evaluate(() => window.grow(true)); const g1 = await poll(async () => { const l = await look(fs1); return l.inner[1] >= s0.inner[1] + 55 ? l : null; });
  await fs1.evaluate(() => window.grow(false)); const g2 = await poll(async () => { const l = await look(fs1); return l.inner[1] <= s0.inner[1] + 1 ? l : null; });
  check('add-on look, Bench.fit again: a box of 60 px shown, the frame is that much taller; hidden, it is as short as before (the frame grew only, before)',
    g1 && g2 && Math.abs(g1.inner[1] - g1.bottom) <= 1 && g2.inner[1] === s0.inner[1], { was: s0 && s0.inner, g1: g1 && [g1.inner, g1.bottom], g2: g2 && g2.inner });
  // ── a form follows the app's theme, a screen stays dark ──
  check('add-on look, dark theme: the form is as the screen - the window\'s ground and words - and both were told the theme ("dark")',
    f0 && s0 && a0 && f0.body[0] === a0.bg && f0.body[1] === a0.fg && a0.form && s0.themes[0] === 'dark' && f0.themes[0] === 'dark' && f0.theme === 'dark', { f: f0 && f0.body, a0, st: s0 && s0.themes, ft: f0 && f0.themes });
  const turns = {};
  for (const th of ['light', 'light-contrast', 'contrast', 'dark']) {
    await e(t => spin2appTheme.set(t), th);
    await poll(async () => { const a = await app(), f = await look(ff); return f.body[0] === a.bg && f.themes[f.themes.length - 1] === (/^light/.test(th) ? 'light' : 'dark'); }, 4000);
    turns[th] = { a: await app(), f: await look(ff), s: await look(fs1) };
  }
  const L = turns.light, okT = th => { const t = turns[th]; return t.f.body[0] === t.a.bg && t.f.body[1] === t.a.fg && t.s.body[0] === 'rgb(16, 19, 24)' && t.s.scheme === 'dark' && t.s.btn[0] === 'rgb(29, 36, 48)'; };
  check('add-on look, A FORM FOLLOWS THE APP\'S THEME, A SCREEN STAYS DARK (audit 46): in the light theme the form\'s ground and words are the window\'s own light ones, its scheme light, its button and field the app\'s light ones, and Bench.theme / data.theme say "light" (Bench.on is called again); the screen beside it is as dark as before, but is told the theme too',
    L && okT('light') && L.f.scheme === 'light' && L.a.bg !== a0.bg && L.f.btn[0] !== f0.btn[0] && L.f.inp[0] !== f0.inp[0] && L.f.theme === 'light' && L.f.themes[L.f.themes.length - 1] === 'light' && L.s.themes[L.s.themes.length - 1] === 'light' && L.s.theme === 'light',
    L && { a: L.a, f: [L.f.scheme, L.f.body, L.f.btn, L.f.inp, L.f.themes], s: [L.s.scheme, L.s.body, L.s.themes] });
  check('add-on look, all four themes: the form has the window\'s colours in Light high contrast and in High contrast too, and is back to the dark ones in Dark; the screen never changes',
    okT('light-contrast') && okT('contrast') && okT('dark') && turns.dark.f.body[0] === f0.body[0] && turns.dark.f.scheme === 'dark' && turns.dark.f.themes[turns.dark.f.themes.length - 1] === 'dark' && turns['light-contrast'].a.bg !== L.a.bg,
    Object.fromEntries(Object.entries(turns).map(([k, t]) => [k, [t.a.bg, t.f.body, t.s.body[0], t.f.scheme]])));
  // ── the title (audit 47) ──
  const titles = await e(() => Object.fromEntries([...document.querySelectorAll('.ao-win[data-addon]')].map(w => [w.dataset.addon, [w.querySelector('.mon-title').textContent, w.querySelector('.ao-type').textContent]])));
  check('add-on look, THE TITLE SAYS THE NAME ONCE (audit 47): an add-on on the board under its own name is "lookscreen", not "lookscreen lookscreen"; one under another name keeps its kind: "F lookform"',
    titles.lookscreen && titles.lookscreen.join('|') === 'lookscreen|' && titles.F.join('|') === 'F|lookform', titles);
  await e(() => { for (const w of document.querySelectorAll('.ao-win[data-addon]')) w.querySelector('.x').click(); });
  // ── the release's add-ons: no font of their own, no band, both faces one size where they are meant to be ──
  const files = fs.readdirSync(AD).filter(f => /\.addon\.txt$/.test(f)), own = [];
  for (const f of files) { const t = rd(f), at = t.indexOf('window: `'); if (at < 0) continue; const w = t.slice(at);
    const m = w.match(/[^\n]*\b(?:ui-monospace|Consolas|Menlo)\b[^\n]*|[^\n]*font(?:-family)?\s*[:=][^;\n"]*(?<!Spin2Mono, )\bmonospace\b[^\n]*/); if (m) own.push(f + ': ' + m[0].trim().slice(0, 90));
    if (/\bbutton\s*\{[^}]*background\s*:\s*#/.test(w.replace(/\.[\w-]+\s+button|button\.[\w-]+|#[\w-]+\s+button/g, 'X'))) own.push(f + ': a button coloured by the page'); }
  check('add-on look, the release\'s add-ons bring no look of their own for what the app has (audit 44): none names a system fixed-pitch font (figures are in var(--mono)) and none colours its plain buttons', own.length === 0, own);
  for (const f of files) await e(s => PropellerBench.tool('addon', { action: 'put', source: s }), rd(f));
  const inside = f => f.evaluate(() => { const b = getComputedStyle(document.body); return { ih: innerHeight, over: [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight],
    bottom: Math.round(Math.max(0, ...[...document.body.querySelectorAll('*')].filter(c => !/SCRIPT|STYLE/.test(c.tagName)).map(c => { const r = c.getBoundingClientRect(); return r.width || r.height ? r.bottom : 0; })) + parseFloat(b.paddingBottom)), font: document.fonts.check('12px Spin2Mono') }; });
  const JOBS = [['74HC595_demo.spin2', '74HC595', true], ['keypad_demo.spin2', 'keypad4x4', true], ['NCV7724B_demo.spin2', 'NCV7724B', true], ['Encoder_BLDC_1to1.spin', 'encoder', true], ['memory_demo.spin2', 'M1', false], ['table_maker_demo.spin2', 'table_maker', false]];
  const got = {}; let bad = [];
  for (const [file, name, same] of JOBS) {
    await e(([n, s]) => PropellerBench.open(n, s, { top: true, replace: true }), [file, rd(file)]);
    await e(n => PropellerBench.tool('addon', { action: 'window', name: n }), name);
    const fr = await poll(() => frameOf(name)); await wait(1500);
    const su = fr ? await inside(fr) : null;
    await e(() => PropellerBench.tool('live_p2', { action: 'start' }).catch(() => null)); await wait(2500);
    const fr2 = await frameOf(name), lv = fr2 ? await inside(fr2).catch(() => null) : null;
    await e(() => PropellerBench.tool('live_p2', { action: 'stop' }).catch(() => null)); await wait(400);
    got[name] = { su, lv };
    for (const [k, x] of [['setup', su], ['live', lv]]) { if (!x) { bad.push(name + ' ' + k + ': no page'); continue; } if (Math.abs(x.ih - x.bottom) > 2) bad.push(`${name} ${k}: the frame is ${x.ih} px for ${x.bottom} px of page`); if (x.over[0] > 0 || x.over[1] > 0) bad.push(`${name} ${k}: scrolls by ${x.over}`); }
    if (same && su && lv && su.ih !== lv.ih) bad.push(`${name}: setup ${su.ih} px, live ${lv.ih} px`);
    await e(() => { for (const w of document.querySelectorAll('.ao-win[data-addon]')) { if (!w.hidden) w.querySelector('.x').click(); } });
  }
  check('add-on look, NO EMPTY BAND (audit 48): 74HC595, keypad4x4, NCV7724B, encoder, memory and table_maker - in setup and live each frame is as tall as its page (2 px), none scrolls, and the first four are the same size in both faces (nothing jumps at Run)', bad.length === 0, { bad, got });
  // ── the memory add-on's box over a value: as the app's own (pre33, pre36: the press opens it; Tab writes and goes on; a press elsewhere leaves) ──
  { await e(([n, s]) => PropellerBench.open(n, s, { top: true, replace: true }), ['memory_demo.spin2', rd('memory_demo.spin2')]);
    await e(() => PropellerBench.tool('addon', { action: 'window', name: 'M1' })); const fr = await poll(() => frameOf('M1'));
    await e(() => PropellerBench.tool('live_p2', { action: 'start' }).catch(() => null));
    await poll(() => fr.evaluate(() => document.querySelectorAll('#watch .v').length >= 3 && document.querySelectorAll('#dump .v').length >= 16));
    const rect = sel => fr.evaluate(sel => { const r = x => { const q = x.getBoundingClientRect(); return [q.left, q.top, q.width, q.height].map(v => +v.toFixed(1)); }, i = document.querySelector('input.ed'), c = sel ? document.querySelector(sel) : i && i.parentNode; return c && { cell: r(c), inp: i ? r(i) : null, row: c.closest('tr').querySelector('td.n') ? c.closest('tr').querySelector('td.n').textContent : '', val: i ? i.value : null, n: document.querySelectorAll('input.ed').length, win: [innerWidth, innerHeight, document.documentElement.scrollWidth, document.documentElement.scrollHeight] }; }, sel);
    const GAIN = '#watch tr:nth-child(2) .v', before = await rect(GAIN);
    await fr.locator(GAIN).first().dispatchEvent('mousedown', { button: 0 }); await wait(150);
    const open = await rect(null);
    await fr.locator('input.ed').fill('7'); await fr.locator('input.ed').press('Tab'); await wait(250);
    const tab = await rect(null);
    await fr.locator('input.ed').press('Escape');
    const wrote = await poll(() => fr.evaluate(s => document.querySelector(s).textContent === '7' && document.querySelectorAll('input.ed').length === 0, GAIN), 4000);
    await fr.locator(GAIN).first().dispatchEvent('mousedown', { button: 0 }); await wait(100); await fr.locator('h4').first().click(); await wait(300);
    const away = await fr.evaluate(() => document.querySelectorAll('input.ed').length);
    await e(() => PropellerBench.tool('live_p2', { action: 'stop' }).catch(() => null));
    check('add-on look, the memory add-on\'s BOX OVER A VALUE is as the app\'s own: the PRESS opens it (not the click), it lies on the value - the same left edge, no taller than its row by more than 2 px, about as wide as the value - and moves nothing (the page is no bigger); Tab writes 7 into gain and opens the next value (blink); Esc leaves that one; a press elsewhere leaves a box too',
      before && open && open.inp && open.val === '5' && Math.abs(open.inp[0] - before.cell[0]) <= 0.6 && open.inp[3] <= before.cell[3] + 2.1 && open.inp[2] <= before.cell[2] + 12 && open.cell[0] === before.cell[0] && open.win[2] <= open.win[0] && open.win[3] <= open.win[1] + 1 &&
      tab && tab.n === 1 && tab.row === 'blink' && wrote === true && away === 0, { before, open, tab, wrote, away }); }
  check('add-on look: no page error', errs.length === 0, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1600, height: 1000 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2400))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
