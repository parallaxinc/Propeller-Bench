// LANE 7, THE ROBOT: the driver every survey and the walk share. Nothing here changes the app; it drives dist/p2-bench.html.
//   open({ chip })      a page with the probe (tests/walk/probe.js) in it; chip: 'p2' | 'p1' (the Virtual chips) | 'real'
//                       (the real P1 as tests/p1-realdebug-checks.js has it: tests/fake-p2.js's booter running src/p1sim.js)
//   start(S, opts)      the many-cogs demo run and paused (Virtual) or stopped at a breakpoint in the debugger (real)
//   scenes(S)           every window and every part of the page, one at a time: [{ name, enter, leave }]
const path = require('path'), fs = require('fs');
const ROOT = path.resolve(__dirname, '..', '..');
const DIST = 'file://' + path.resolve(process.env.WALK_BUILD || path.join(ROOT, 'dist', 'p2-bench.html'));
const OUT = process.env.WALK_OUT || path.join(__dirname, 'out');
function rng(seed) { let a = seed >>> 0 || 1; const f = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; f.int = (lo, hi) => lo + Math.floor(f() * (hi - lo + 1)); f.pick = a => a[Math.floor(f() * a.length)]; f.chance = p => f() < p; return f; }
const MANY = chip => fs.readFileSync(path.join(ROOT, 'demos', 'many', 'Cogs_In_One_Method.spin' + (chip === 'p2' ? '2' : '')), 'utf8');
// (the demo's P1 text starts seven cogs, for the real P1; the Virtual P1 has eight with "0 to 6" - its own comment says so)
const many = (chip, n) => { let t = MANY(chip); if (chip === 'p1') t = t.replace('repeat i from 0 to 5', 'repeat i from 0 to 6').replace('stk[7 * 48]', 'stk[8 * 48]'); return t; };

async function open(o = {}) {
  const { chromium } = require('playwright');
  const browser = o.browser || await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'], args: ['--force-device-scale-factor=' + (o.dsf || 1)] });
  const ctx = await browser.newContext({ viewport: { width: o.w || +process.env.WALK_W || 1920, height: o.h || +process.env.WALK_H || 1080 } });       // (WALK_W, WALK_H, WALK_THEME: any survey at another page size or in another theme - with WALK_OUT, so that it writes beside the usual one)
  const page = await ctx.newPage(), errs = [], cons = [];
  page.on('pageerror', e => errs.push(String(e.message || e).slice(0, 400)));
  page.on('console', m => { if (m.type() === 'error') { const t = m.text(); if (!/parallax\.com|ERR_NAME_NOT_RESOLVED|ERR_INTERNET|ERR_PROXY|ERR_TUNNEL|net::ERR|Failed to load resource/.test(t)) cons.push(t.slice(0, 400)); } });
  page.on('dialog', d => { errs.push('THE BROWSER\'S OWN BOX (' + d.type() + '): ' + d.message().slice(0, 120)); d.dismiss().catch(() => {}); });
  await page.addInitScript({ path: path.join(__dirname, 'probe.js') });
  await page.addInitScript(() => { window.spin2NoUnloadPrompt = true; });
  const chip = o.chip || 'p2';
  if (chip === 'real') { await page.addInitScript({ path: path.join(ROOT, 'tests', 'fake-p2.js') }); await page.addInitScript({ path: path.join(ROOT, 'tests', 'lib', 'p1chip.js') }); await page.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} window.__p1dbgTimeout = 1500; }); }
  await page.goto(DIST); await page.waitForFunction(() => window.PropellerBench && window.spin2sys && window.editor && window.spin2project && window.spin2vp2);
  const ev = (fn, arg, ms = 120000) => Promise.race([page.evaluate(fn, arg), new Promise(r => setTimeout(() => r({ timedOut: true }), ms))]);
  if (!o.theme && process.env.WALK_THEME) o.theme = process.env.WALK_THEME;
  if (o.theme) await ev(t => { const s = document.getElementById('app-theme'); if (s) { s.value = [...s.options].find(q => q.textContent.trim() === t || q.value === t).value; s.dispatchEvent(new Event('change', { bubbles: true })); } }, o.theme);
  return { browser, ctx, page, errs, cons, ev, chip, close: () => Promise.race([browser.close(), new Promise(r => setTimeout(r, 8000))]) };       // (a page that is busy can hold the browser's close: eight seconds, then on)
}

// the program run and held: the Virtual chips paused, the real P1 stopped at a breakpoint in work()
async function start(S, o = {}) {
  const { page, ev, chip } = S, src = o.source || many(chip === 'real' ? 'p1' : chip), name = o.name || ('many.spin' + (chip === 'p2' ? '2' : ''));
  if (chip === 'real') {
    await ev(() => { const src = id => document.getElementById(id).textContent;
      const mk = new Function(src('p1rom-src') + '\n' + src('p1sim-src') + '\nreturn { P1, rom: Uint8Array.from(atob(P1_ROM_B64), c => c.charCodeAt(0)) };')();
      Object.assign(__fakeP2, { chip: 'p1', p1Run: (ram, push) => { const chip = P1Chip(mk.P1, mk.rom, ram, { baud: window.__chipBaud || 115200, freq: window.__chipFreq }); let on = true; window.__chip = chip;
        const tick = () => { if (!on) return; const t = performance.now(), acc = []; while (performance.now() - t < 12) acc.push(...chip.run(100000)); if (acc.length) push(new Uint8Array(acc)); setTimeout(tick, 0); }; tick();
        return { write: b => chip.write(b), stop: () => { on = false; } }; } }); });
    const text = o.source || MANY('p1');
    await ev(({ n, t }) => spin2project.openFile({ name: n }, new TextEncoder().encode(t), { asTop: true }), { n: name, t: text });
    const bl = text.split('\n').findIndex(l => /^\s+w \+= 0/.test(l)) + 1;
    if (bl > 0 && !o.noBreak) await ev(l => editor.toggleBreakpoint(l - 1), bl);
    await ev(() => { spin2p1dbg.start(); });
    await page.waitForFunction(() => { const s = spin2p1dbg.state(); return s && s.stops.length && !s.stepping; }, null, { timeout: 150000 }).catch(() => {});
    await page.waitForFunction(() => !document.getElementById('p1d-pane').hidden && /pointers/i.test(document.getElementById('p1d-pane').innerText), null, { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(o.settle || 2500);            // (the other cogs come to the breakpoint too)
    return ev(() => { const s = spin2p1dbg.state(); return s && { stops: s.stops.length, running: s.running }; });
  }
  await ev(([n, s]) => PropellerBench.open(n, s, { replace: true, top: true }), [name, src]);
  await ev(() => document.getElementById('vp2-run').click());
  await page.waitForFunction(() => spin2vp2.state && spin2vp2.state.running && spin2vp2.state.seconds > 0.05, null, { timeout: 120000 }).catch(() => {});
  await page.waitForTimeout(o.runFor || 600);
  if (!o.running) { await ev(() => document.getElementById('vp2-run').click()); await page.waitForFunction(() => spin2vp2.state && !spin2vp2.state.running, null, { timeout: 20000 }).catch(() => {}); await page.waitForTimeout(400); }
  return ev(() => ({ running: !!(spin2vp2.state && spin2vp2.state.running), active: !!spin2vp2.active }));
}

// every floating window shut, every menu and pop-up put away - by the app's own buttons and Esc
async function shutAll(S) {
  const { page, ev } = S;
  for (let k = 0; k < 3; k++) await page.keyboard.press('Escape').catch(() => {});
  await ev(() => { for (const r of __walk.windows()) { if (r.root.closest('#dock') && !r.root.matches('.sc-win, .bb-win')) continue; const b = r.root.querySelector('.x, .ldd-x, [title="Close"], .dbgwin-x'); if (b) b.click(); else if (r.root.matches('.vp2-pop, .tb-menu-pop')) r.root.hidden = true; } });
  await page.waitForTimeout(150);
  await ev(() => { for (const r of __walk.windows()) { const b = r.root.querySelector('.x, .ldd-x, [title="Close"], .dbgwin-x'); if (b) b.click(); } for (const d of document.querySelectorAll('#dock > *')) { const b = d.querySelector('.x'); if (b) b.click(); } });
  await page.mouse.move(2, 2); await page.waitForTimeout(150);
}

// the scenes: each brings ONE window or one part of the page to the front. enter() returns false when it is not there on this chip.
function scenes(S) {
  const { page, ev, chip } = S, L = [];
  const click = sel => ev(s => { const b = document.querySelector(s); if (!b || !__walk.vis(b) && !b.closest('.tb-menu-pop')) return false; b.click(); return true; }, sel);
  const wait = ms => page.waitForTimeout(ms);
  L.push({ name: 'page', enter: async () => true, leave: async () => {} });
  // the menus of the top bar
  L.push(...['tbm-file', 'tbm-edit', 'tbm-view', 'tbm-vboard', 'tbm-board'].map(id => ({ name: 'menu ' + id.slice(4), enter: async () => { const ok = await ev(id => { const b = document.querySelector('#' + id + ' .tb-menu-btn'); if (!b || !__walk.vis(b)) return false; b.click(); return true; }, id); await wait(200); return ok; }, leave: async () => { await page.keyboard.press('Escape'); await ev(id => { const p = document.querySelector('#' + id + ' .tb-menu-pop'); if (p && !p.hidden) document.querySelector('#' + id + ' .tb-menu-btn').click(); }, id); } })));
  // the bottom panel's tabs
  for (const [n, id] of [['Messages', 'bp-debug'], ['Listing', 'bp-listing'], ['Terminal', 'tb-terminal']]) L.push({ name: 'tab ' + n, enter: async () => { const ok = await ev(n => { const b = [...document.querySelectorAll('#buildpanel button')].find(q => q.textContent.trim() === n && __walk.vis(q)); if (!b) return false; b.click(); return true; }, n); await wait(400); return ok; },
    leave: async () => { await ev(real => { const b = [...document.querySelectorAll('#buildpanel button')].find(q => (real ? /^Terminal$/ : /^Virtual P/).test(q.textContent.trim()) && __walk.vis(q)); if (b) b.click(); }, chip === 'real'); await wait(300); } });
  if (chip === 'real') {
    for (const [n, id] of [['real Pins', 'p1d-pins'], ['real Pin map', 'p1d-pinmap'], ['real Memory', 'p1d-mem'], ['real Values', 'p1d-values']]) L.push({ name: n, enter: async () => { const ok = await click('#' + id); await wait(1800); return ok; }, leave: async () => { if (id === 'p1d-values' || id === 'p1d-pins') await click('#' + id); await shutAll(S); } });
  } else {
    // every window of the Tools list (found by walking its buttons, as tests/space-audit.js does: a new one is surveyed unasked)
    L.dynamic = async () => { const btns = await ev(() => [...document.querySelectorAll('#vp2-tools button')].filter(b => b.offsetParent && !b.disabled && /…$|\.\.\.$/.test(b.textContent.trim())).map(b => ({ id: b.id, label: b.textContent.trim().replace(/…|\.\.\./, '') })));
      return btns.map(b => ({ name: b.label, tool: b.id, enter: async () => { const ok = await click('#' + b.id); await wait(/Add-ons|Breadboard/.test(b.label) ? 1500 : 700); return ok; }, leave: async () => { if (/Monitor|Decode|Listen/.test(b.label)) await click('#' + b.id); await shutAll(S); } })); };
    for (const [n, id] of [['Chips', 'vp2-chips'], ['Boot from', 'vp2-bootcfg']]) L.push({ name: n, enter: async () => { if (chip !== 'p2') return false; await ev(id => document.getElementById(id).click(), id); await wait(400); return ev(id => __walk.vis(document.getElementById(id === 'vp2-chips' ? 'vp2-chips-pop' : 'vp2-boot-pop')), id); }, leave: async () => { await page.keyboard.press('Escape'); await page.mouse.click(900, 300); await wait(200); } });
    L.push({ name: 'Values', enter: async () => { await click('#values-btn'); await wait(1500); return ev(() => !!editor.valuesMode); }, leave: async () => { await ev(() => { if (editor.valuesMode) document.getElementById('values-btn').click(); }); await wait(300); } });
  }
  L.push({ name: 'App map', enter: async () => { await ev(() => { if (!__walk.vis(document.getElementById('appmap'))) document.getElementById('appmap-btn').click(); }); await wait(600); return ev(() => __walk.vis(document.getElementById('appmap'))); }, leave: async () => { await ev(() => { if (__walk.vis(document.getElementById('appmap'))) document.getElementById('appmap-btn').click(); }); await wait(300); } });
  L.push({ name: 'Find / Replace', enter: async () => { await ev(() => document.querySelector('[data-cmd="find"]').click()); await wait(300); return ev(() => __walk.vis(document.getElementById('findbar'))); }, leave: async () => { await ev(() => { const b = document.getElementById('find-close'); if (b && __walk.vis(b)) b.click(); }); } });
  L.push({ name: 'Styles', enter: async () => { await ev(() => document.querySelector('[data-cmd="styles"]').click()); await wait(500); return ev(() => __walk.vis(document.getElementById('stylepanel'))); }, leave: async () => { await ev(() => { if (__walk.vis(document.getElementById('stylepanel'))) document.querySelector('[data-cmd="styles"]').click(); }); await wait(200); } });
  L.push({ name: 'Diagram', enter: async () => { await ev(() => document.querySelector('[data-cmd="diagram"]').click()); await wait(700); return ev(() => !!document.querySelector('.dg-win') && __walk.vis(document.querySelector('.dg-win'))); }, leave: async () => { await shutAll(S); } });
  L.push({ name: 'Getting Started', enter: async () => { await click('#tb-help'); await wait(700); return ev(() => !!document.querySelector('.gs-win') && __walk.vis(document.querySelector('.gs-win'))); }, leave: async () => { await ev(() => { const w = document.querySelector('.gs-win'); if (w && __walk.vis(w)) document.getElementById('tb-help').click(); }); await shutAll(S); } });
  L.push({ name: 'Knowledge Base', enter: async () => { await click('#tb-kb'); await wait(900); return ev(() => !!document.querySelector('.kb-win') && __walk.vis(document.querySelector('.kb-win'))); }, leave: async () => { await shutAll(S); } });
  L.push({ name: 'AI Access', enter: async () => { await click('#tb-ailink'); await wait(500); return ev(() => __walk.vis(document.getElementById('ai-access'))); }, leave: async () => { await ev(() => { if (__walk.vis(document.getElementById('ai-access'))) document.getElementById('tb-ailink').click(); }); await page.keyboard.press('Escape'); await wait(200); } });
  L.push({ name: 'Comment', enter: async () => { await click('#tb-comment'); await wait(500); return ev(() => !!document.querySelector('.ui-ask')); }, leave: async () => { await page.keyboard.press('Escape'); await wait(200); await ev(() => { const b = [...document.querySelectorAll('.ui-ask button')].find(q => /cancel|close/i.test(q.textContent)); if (b) b.click(); }); } });
  L.push({ name: 'box Ask', enter: async () => { await ev(() => { window.__askP = window.benchAsk('A question of the robot', 'The app\'s own box, opened to be measured.', 'Yes'); }); await wait(300); return ev(() => !!document.querySelector('.ui-ask')); }, leave: async () => { await page.keyboard.press('Escape'); await wait(200); } });
  L.push({ name: 'box AskText', enter: async () => { await ev(() => { window.__askP = window.benchAskText('A name for the robot', 'The app\'s own box with a field, opened to be measured.', 'walk'); }); await wait(300); return ev(() => !!document.querySelector('.ui-ask')); }, leave: async () => { await page.keyboard.press('Escape'); await wait(200); } });
  L.push({ name: 'tab menu', enter: async () => { const p = await ev(() => { const t = document.querySelector('#tabs .tab, #tabs > *'); if (!t) return null; const r = t.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); if (!p) return false; await page.mouse.click(p[0], p[1], { button: 'right' }); await wait(300); return ev(() => !!document.querySelector('.tab-menu') && __walk.vis(document.querySelector('.tab-menu'))); }, leave: async () => { await page.keyboard.press('Escape'); await page.mouse.click(1000, 400); await wait(150); } });
  return L;
}
async function allScenes(S) { const L = scenes(S), dyn = L.dynamic ? await L.dynamic() : []; const i = L.findIndex(s => /^(Chips|real Pins)$/.test(s.name)); return [...L.slice(0, i < 0 ? L.length : i), ...dyn, ...L.slice(i < 0 ? L.length : i)]; }

const shot = async (S, file, clip) => { fs.mkdirSync(path.dirname(file), { recursive: true }); const vp = S.page.viewportSize(); if (clip) { clip = { x: Math.max(0, Math.floor(clip.x)), y: Math.max(0, Math.floor(clip.y)), width: Math.ceil(clip.width), height: Math.ceil(clip.height) }; clip.width = Math.min(clip.width, vp.width - clip.x); clip.height = Math.min(clip.height, vp.height - clip.y); if (clip.width < 2 || clip.height < 2) clip = null; } await S.page.screenshot({ path: file, ...(clip ? { clip } : {}) }).catch(() => {}); return file; };
module.exports = { ROOT, DIST, OUT, rng, many, MANY, open, start, shutAll, scenes, allScenes, shot };
