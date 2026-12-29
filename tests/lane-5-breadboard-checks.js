// LANE 5 OF THE COMFORT AUDIT (24 Dec 2026): THE BREADBOARD WINDOW held to STYLE-GUIDE section 11, rules A to M.
// Chip: "just don't leave the user with having to remember lots of persnickety tricks to get something done" - "click targets are not
// overly tight, but span a reasonable area that is encompassed by some existing outline" - and of M: "verified not just singly, but with
// multiples instantiated at the same time". The circuit here has TWO of everything that is worked (two knobs, two switches, two buttons,
// two uses of one sub-circuit) so that each check presses ONE and looks at the other.
// Alone: node tests/lane-5-breadboard-checks.js   (not registered in run.js: the integrator does that)
const path = require('path');
const SRC = `{ breadboard
  pot    P0 P1 GND 10k 50%
  POT2: pot P12 P13 GND 10k 25%
  r      P8 a 220
  led    a GND red
  button P2 GND
  BTN2: button P14 GND
  switch P3 3V3
  SW2: switch P15 3V3
  c      P4 GND 100n
  ldr    P5 GND light=50%
  r      3V3 P5 10k
  SW9: switch P6 3V3 GND up
  npn    c7 b7 GND
  r      P7 b7 10k
  r      3V3 c7 1k
  gen    sig GND sine 1.65 1 1k
  r      sig P9 1k
  sub RC in out
    r in out 10k
    c out GND 100n
  end
  U1: RC P10 f10
  U2: RC P11 f11
}
PUB go()
  repeat
    waitms(100)
`;
module.exports = async function lane5BreadboardChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  // a row of the typing box's menu, pressed if it is there and can be pressed: a missing or dimmed row makes the check after it fail and say what it got - it does not make the unit throw
  const pickRow = async t => { const b = await pg.$('.field-menu button:has-text("' + t + '")'); if (!b) return false; try { await b.click({ timeout: 3000 }); return true; } catch (x) { return false; } };
  await pg.setViewportSize({ width: 2300, height: 1000 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2breadboard);
  const e = (f, a) => pg.evaluate(f, a), wait = ms => pg.waitForTimeout(ms);
  const poll = async (f, ms = 6000) => { const t0 = Date.now(); for (;;) { let v = null; try { v = await f(); } catch {} if (v) return v; if (Date.now() - t0 > ms) return null; await wait(80); } };
  const start = async src => { await e(t => PropellerBench.open('lane5bb.spin2', t, { top: true, replace: true }), src); await wait(250);
    await e(() => PropellerBench.tool('live_p2', { action: 'start' })); await pg.waitForFunction(() => spin2vp2.active && spin2vp2.state && spin2vp2.state.seconds > 0.02, null, { timeout: 120000 });
    // (beside the other units the machine is slow: the window, if it is open, has this program's parts drawn - or its empty words - before anything is pressed)
    if (/\{ breadboard/.test(src)) await pg.waitForFunction(() => !spin2breadboard.isOpen || (spin2breadboard.view && spin2breadboard.hits.length > 0), null, { timeout: 120000 }).catch(() => {}); };
  const float = (x = 20, y = 20) => e(([x, y]) => { const w = document.getElementById('bb-win'); if (window.spin2dock && spin2dock.isDocked(w)) spin2dock.dock(w, false); w.style.left = x + 'px'; w.style.top = y + 'px'; w.style.right = 'auto'; }, [x, y]);
  // a thing of the picture by its kind and name, the picture scrolled so that it is in sight (cx, cy: where it is on the page now)
  const hit = async (kind, id) => { await e(([kind, id]) => { const h = spin2breadboard.hits.find(h => h.kind === kind && h.id === id), v = document.querySelector('#bb-win .bb-view'); if (!h || !v || h.h > v.clientHeight) return; if (h.y < v.scrollTop || h.y + h.h > v.scrollTop + v.clientHeight - 14) v.scrollTop = Math.max(0, h.y + h.h / 2 - v.clientHeight / 2); if (h.x < v.scrollLeft || h.x + h.w > v.scrollLeft + v.clientWidth - 14) v.scrollLeft = Math.max(0, h.x + h.w / 2 - v.clientWidth / 2); }, [kind, id]);
    return (await e(() => spin2breadboard.hits)).find(h => h.kind === kind && h.id === id) || null; };
  const hits = () => e(() => spin2breadboard.hits.map(h => ({ kind: h.kind, id: h.id, open: h.open, x: h.x, y: h.y, w: h.w, h: h.h, cx: h.cx, cy: h.cy })));
  const text = () => e(() => (window.spin2project && spin2project.top ? spin2project.top.buf.text : window.editor.text));
  const now = (id, k) => e(([id, k]) => spin2breadboard.partNow(id, k), [id, k]);
  const cv = () => e(() => { const r = document.querySelector('#bb-win canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const cursorAt = async (x, y) => { await pg.mouse.move(x, y); await wait(40); return e(() => getComputedStyle(document.querySelector('#bb-win canvas')).cursor); };
  const colY = () => e(() => { const v = document.querySelector('#bb-win .bb-view').getBoundingClientRect(); return Math.round(v.bottom - 34); });
  const sel = () => e(() => { const d = document.querySelector('#bb-win .bb-del'); return { del: !d.disabled }; });
  await start(SRC);
  await e(() => PropellerBench.tool('live_p2', { action: 'open', window: 'breadboard' })); await wait(700); await float(); await wait(400);

  // ── B: a target is the whole thing you see, 20 px at least ──
  { const b = await e(() => [...document.querySelectorAll('#bb-win .vp2-analog-head button:not(.pop-btn):not(.dock-btn):not(.dock-mv)')].filter(x => x.offsetParent && getComputedStyle(x).display !== 'none').map(x => { const r = x.getBoundingClientRect(); return [x.className || x.textContent, Math.round(r.width), Math.round(r.height)]; }));
    const small = b.filter(x => x[1] < 20 || x[2] < 20);
    check('lane 5 breadboard, B: every button of the bar that is the Breadboard\'s own is 20 px or more each way (Add part, Examples, Delete, Make sub, From drawing, Source, ?, close)', b.length >= 8 && !small.length, { small, all: b });
    const H = await hits(), ctl = H.filter(h => /^(knob|light|button|switch)$/.test(h.kind)), tight = ctl.filter(h => h.w < 24 || h.h < 24);
    check('lane 5 breadboard, B: a knob, a light, a push button and a switch are pressed in a box of 24 px or more round what is drawn (room around a small one)', ctl.length >= 7 && !tight.length, { tight, n: ctl.length });
    // the corners and the middle of a switch's box flip it; a press just outside does not
    const s = await hit('switch', 'SW1'), on0 = await now('SW1', 'on'), flips = [];
    for (const [fx, fy] of [[0.08, 0.1], [0.92, 0.1], [0.08, 0.9], [0.92, 0.9], [0.5, 0.5]]) { const c = await cv(); const a = await now('SW1', 'on'); await pg.mouse.click(c.x + s.x + s.w * fx, c.y + s.y + s.h * fy); await wait(60); flips.push((await now('SW1', 'on')) !== a); }
    if ((await now('SW1', 'on')) !== on0) { const c = await cv(); await pg.mouse.click(c.x + s.x + s.w / 2, c.y + s.y + s.h / 2); await wait(60); }
    check('lane 5 breadboard, B: a switch answers a press at each corner of its box and in its middle', flips.every(Boolean), flips);
  }

  // ── A: nothing traps you - the menus ──
  { const open = async c => { await pg.click('#bb-win ' + c); await wait(80); return e(() => document.querySelectorAll('.bb-menu').length); };
    const n1 = await open('.bb-add'); await pg.keyboard.press('Escape'); await wait(80);
    const afterEsc = await e(() => ({ n: document.querySelectorAll('.bb-menu').length, back: document.activeElement && document.activeElement.classList.contains('bb-add') }));
    const n2 = await open('.bb-add'); await pg.mouse.click(2200, 700); await wait(80); const afterOut = await e(() => document.querySelectorAll('.bb-menu').length);
    const n3 = await open('.bb-add'); const n4 = await open('.bb-ex'); const which = await e(() => { const m = document.querySelector('.bb-menu'); return m ? m.firstElementChild.textContent : ''; });
    await pg.keyboard.press('Escape'); await wait(60); const t0 = await text();
    check('lane 5 breadboard, A: the Add part menu shuts on Esc (the focus back on its button), on a press elsewhere on the page, and when Examples is pressed (then only Examples\' menu is there) - and nothing was added',
      n1 === 1 && afterEsc.n === 0 && afterEsc.back && n2 === 1 && afterOut === 0 && n3 === 1 && n4 === 1 && !/Potentiometer/.test(which) && t0 === SRC, { n1, afterEsc, n2, afterOut, n3, n4, which, same: t0 === SRC });
    // J: the menu by the keyboard alone
    await e(() => document.querySelector('#bb-win .bb-add').focus()); await pg.keyboard.press('Enter'); await wait(80); await pg.keyboard.press('ArrowDown'); await wait(40); await pg.keyboard.press('ArrowDown'); await wait(40);
    const k = await e(() => { const m = document.querySelector('.bb-menu'); return m ? { n: m.children.length, at: [...m.children].indexOf(document.activeElement), ring: document.activeElement && getComputedStyle(document.activeElement).outlineStyle } : null; });
    await pg.keyboard.press('Escape'); await wait(60);
    check('lane 5 breadboard, J: the menu by the keyboard - Enter on Add part opens it with its first entry in hand, the arrows walk it (the focus seen), Esc shuts it', k && k.at === 2 && k.ring !== 'none' && (await e(() => document.querySelectorAll('.bb-menu').length)) === 0, k);
  }

  // ── A: the properties of a part ──
  { const p = await hit('part', 'R1'), t0 = await text();
    const openP = async () => { await pg.mouse.click(p.cx, p.cy, { button: 'right' }); await wait(100); return e(() => !!document.querySelector('.bb-props')); };
    const o1 = await openP(); await pg.keyboard.type('470'); await pg.keyboard.press('Escape'); await wait(80);
    const esc = await e(() => ({ gone: !document.querySelector('.bb-props'), back: document.activeElement === document.querySelector('#bb-win .bb-view') }));
    const o2 = await openP(); await pg.keyboard.type('470'); await pg.mouse.click(2220, 800); await wait(100); const out = await e(() => !document.querySelector('.bb-props'));
    const o3 = await openP(); await pg.keyboard.type('470'); const q = await hit('part', 'C1'); await pg.mouse.click(q.cx, await colY()); await wait(100);
    const other = await e(() => !document.querySelector('.bb-props'));
    const o4 = await openP(); await pg.keyboard.type('470'); await pg.click('#bb-win .mon-title'); await wait(100); const bar = await e(() => !document.querySelector('.bb-props'));
    check('lane 5 breadboard, A: a part\'s properties are left by Esc (the focus back in the window), by a press elsewhere on the page, by a press on another part and by a press on the window\'s own bar - and leaving writes nothing (470 was typed each time: the line still says 220)',
      o1 && esc.gone && esc.back && o2 && out && o3 && other && o4 && bar && (await text()) === t0, { o1, esc, o2, out, o3, other, o4, bar, same: (await text()) === t0 });
    await pg.keyboard.press('Escape');
  }

  // ── K: what is typed is forgiven, and what cannot be read is not thrown away ──
  { const p = await hit('part', 'R1'); await pg.mouse.click(p.cx, p.cy, { button: 'right' }); await wait(100);
    const type = async v => { await e(v => { const i = document.querySelector('.bb-props [data-k="v0"]'); i.focus(); i.select(); }, v); await pg.keyboard.type(v); await pg.keyboard.press('Enter'); await wait(120); };
    await type('zz');
    const bad = await e(() => { const P = document.querySelector('.bb-props'); if (!P) return null; const i = P.querySelector('[data-k="v0"]'); return { open: true, val: i.value, err: P.querySelector('.bb-props-err').textContent, edge: getComputedStyle(i).borderTopColor, plain: getComputedStyle(P.querySelector('[data-k="name"]')).borderTopColor, focus: document.activeElement === i }; });
    check('lane 5 breadboard, K: a value that cannot be read (zz for a resistance) is NOT thrown away - the box stays with what was typed, its edge red (not the other fields\'), the reason under it, the focus in it',
      bad && bad.open && bad.val === 'zz' && bad.err.length > 4 && bad.edge !== bad.plain && /^rgb\((2[0-9]{2}), (\d{2,3}), (\d{2,3})\)$/.test(bad.edge) && bad.focus, bad);
    const got = [];
    for (const v of ['$FF', '0xFF', '%1111_1111', '2_55', ' 255 ']) { if (!(await e(() => !!document.querySelector('.bb-props')))) { await pg.mouse.click(p.cx, p.cy, { button: 'right' }); await wait(100); } await type(v); got.push([v, await e(() => !document.querySelector('.bb-props')), ((await text()).match(/r\s+P8 a (\S+)/) || [])[1]]); }
    check('lane 5 breadboard, K: $FF, 0xFF, %1111_1111, 2_55 and " 255 " are all 255 ohms in a part\'s value box', got.every(g => g[1] && g[2] === '255'), got);
    await e(() => { for (let i = 0; i < 12; i++) window.editor.undo(); }); await wait(350);
    if ((await text()) !== SRC) { await e(t => PropellerBench.open('lane5bb.spin2', t, { top: true, replace: true }), SRC); await wait(400); }
  }

  // ── A: a knob in the hand is dropped by Esc ──
  { const k = await hit('knob', 'POT1'), v0 = await now('POT1', 'pos');
    await pg.mouse.move(k.cx, k.cy); await pg.mouse.down(); await pg.mouse.move(k.cx, k.cy - 60, { steps: 4 }); await wait(60); const mid = await now('POT1', 'pos');
    await pg.keyboard.press('Escape'); await wait(60); const esc = await now('POT1', 'pos'); await pg.mouse.move(k.cx, k.cy - 90, { steps: 2 }); await wait(40); const still = await now('POT1', 'pos'); await pg.mouse.up(); await wait(60);
    check('lane 5 breadboard, A: a knob being turned is dropped by Esc - it is back where it was (50%), and the mouse still held moves it no more', Math.abs(mid - v0) > 0.2 && Math.abs(esc - v0) < 1e-9 && Math.abs(still - v0) < 1e-9, { v0, mid, esc, still });
  }

  // ── M / F: with two of each, only the one pressed answers ──
  { const st = async () => ({ p1: await now('POT1', 'pos'), p2: await now('POT2', 'pos'), s1: !!(await now('SW1', 'on')), s2: !!(await now('SW2', 'on')), b1: !!(await now('BTN1', 'pressed')), b2: !!(await now('BTN2', 'pressed')) });
    const a = await st(); const k2 = await hit('knob', 'POT2'); await pg.mouse.move(k2.cx, k2.cy); await pg.mouse.wheel(0, -100); await wait(80); const b = await st();
    const s2 = await hit('switch', 'SW2'); await pg.mouse.click(s2.cx, s2.cy); await wait(80); const c = await st();
    const b2 = await hit('button', 'BTN2'); await pg.mouse.move(b2.cx, b2.cy); await pg.mouse.down(); await wait(80); const d = await st(); await pg.mouse.up(); await wait(80); const f = await st();
    await pg.mouse.click(s2.cx, s2.cy); await wait(60);
    check('lane 5 breadboard, M: two knobs, two switches, two push buttons - the wheel over POT2 turns POT2 alone, a press on SW2 flips SW2 alone, BTN2 held is BTN2 alone (and let go, it is up again)',
      b.p2 !== a.p2 && b.p1 === a.p1 && c.s2 !== b.s2 && c.s1 === b.s1 && d.b2 && !d.b1 && !f.b2, { a, b, c, d, f });
    // two uses of one sub-circuit: one opened, the other stays a box
    const u1 = await hit('sub', 'U1'); await pg.mouse.click(u1.cx, await colY()); await wait(120); const H = await hits();
    const o = { u1open: H.some(h => h.kind === 'sub' && h.id === 'U1' && h.open), u2box: H.some(h => h.kind === 'sub' && h.id === 'U2' && !h.open), u1parts: H.filter(h => h.kind === 'part' && /^U1\./.test(h.id)).length, u2parts: H.filter(h => h.kind === 'part' && /^U2\./.test(h.id)).length };
    const hd = H.find(h => h.kind === 'sub' && h.id === 'U1' && h.open); if (hd) { await pg.mouse.click(hd.cx, hd.cy); await wait(100); }
    check('lane 5 breadboard, M: two uses of one sub-circuit - a press on U1 opens U1 (its two parts) and leaves U2 a box', o.u1open && o.u2box && o.u1parts === 2 && o.u2parts === 0, o);
    const hd2 = (await hits()).find(h => h.kind === 'sub' && h.id === 'U1'); check('lane 5 breadboard, B: an opened sub-circuit\'s header is 20 px high or more (it closes it)', !!hd && hd.h >= 20, hd && { h: hd.h });
    void hd2;
  }

  // ── H: a mistake costs nothing - Ctrl+Z from the window itself ──
  { const p = await hit('part', 'C1'); await pg.mouse.click(p.cx, await colY()); await wait(80); const s1 = await sel();
    await pg.keyboard.press('Delete'); await wait(200); const t1 = await text();
    const inWin = await e(() => document.getElementById('bb-win').contains(document.activeElement));
    await pg.keyboard.press('Control+z'); await wait(350); const t2 = await text(), back = !!(await hit('part', 'C1'));
    await pg.keyboard.press('Control+y'); await wait(350); const t3 = await text();
    await pg.keyboard.press('Control+Shift+z'); await wait(50); await pg.keyboard.press('Control+z'); await wait(350); const t4 = await text();
    check('lane 5 breadboard, H: Delete takes the selected capacitor out, and Ctrl+Z pressed IN THE BREADBOARD WINDOW (the focus is there after a press on a part) brings it back - Ctrl+Y takes it out again, Ctrl+Z back once more',
      s1.del && !/c\s+P4 GND 100n/.test(t1) && inWin && t2 === SRC && back && !/c\s+P4 GND 100n/.test(t3) && t4 === SRC, { del: s1.del, gone: !/c\s+P4 GND 100n/.test(t1), inWin, back2: t2 === SRC, back, redo: !/c\s+P4 GND 100n/.test(t3), again: t4 === SRC });
    if ((await text()) !== SRC) { await e(t => PropellerBench.open('lane5bb.spin2', t, { top: true, replace: true }), SRC); await wait(400); }
  }

  // ── C: a double click opens for change ──
  { const p = await hit('part', 'R2'); await pg.mouse.dblclick(p.cx, await colY()); await wait(150);
    const o = await e(() => { const P = document.querySelector('.bb-props'); return P ? P.querySelector('.bb-props-head').textContent : null; }); await pg.keyboard.press('Escape'); await wait(60);
    const s = await hit('switch', 'SW1'), on0 = await now('SW1', 'on'); await pg.mouse.dblclick(s.cx, s.cy); await wait(150); const o2 = await e(() => !!document.querySelector('.bb-props')), on1 = await now('SW1', 'on');
    check('lane 5 breadboard, C: a double click on a part opens its properties (as its right click does); on a switch it is two flips and no box', /Resistor R2/.test(o || '') && !o2 && !!on1 === !!on0, { o, o2, on0, on1 });
    await pg.keyboard.press('Escape');
  }

  // ── C: the browser's own menu never comes over the app's own parts ──
  { const rc = sel => e(sel => { const x = document.querySelector(sel); if (!x) return 'none'; const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }); x.dispatchEvent(ev); return ev.defaultPrevented; }, sel);
    const r = { bar: await rc('#bb-win .mon-title'), btn: await rc('#bb-win .bb-add'), note: await rc('#bb-win .bb-note'), q: await rc('#bb-win .bb-q') };
    await pg.click('#bb-win .bb-add'); await wait(100); r.menu = await rc('.bb-menu button'); await pg.keyboard.press('Escape'); await wait(60);
    const p = await hit('part', 'R1'); await pg.mouse.click(p.cx, await colY(), { button: 'right' }); await wait(120); r.form = await rc('.bb-props .bb-props-head'); r.label = await rc('.bb-props label span'); r.field = await rc('.bb-props input'); await e(() => { document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
    r.shape = await e(() => { const b = document.querySelector('#bb-win .bb-add'); b.click(); const m = document.querySelector('.bb-menu'), ok = !!m && m.classList.contains('bench-menu'); b.click(); return ok; });
    check('lane 5 breadboard, C: a right click on the window\'s bar, a button of it, the words under the picture, an entry of its menu, a part\'s properties or a field of them does not bring the browser\'s menu; the window\'s menu has the app\'s one shape (.bench-menu)',
      r.bar === true && r.btn === true && r.note === true && r.q === true && r.menu === true && r.form === true && r.label === true && r.field === true && r.shape, r);
    // a field of the properties has the app's own menu, and the menu is no "press elsewhere" to the properties: they stay open under it
    { const f = '.bb-props input:not([type="checkbox"])'; await pg.mouse.click(p.cx, await colY(), { button: 'right' }); await wait(150); await pg.click(f); await pg.keyboard.press('Control+a'); await pg.click(f, { button: 'right' }); await wait(120);
      const m = await e(() => { const m = document.querySelectorAll('.field-menu'); return { n: m.length, items: m[0] ? [...m[0].children].map(b => b.textContent.trim() + (b.disabled || b.hasAttribute('aria-disabled') ? ' (dim)' : '')) : [], props: !!document.querySelector('.bb-props') }; });
      const v0 = await e(f => document.querySelector(f).value, f); await pickRow('Cut'); await wait(250);
      const cut = await e(f => { const x = document.querySelector(f); return x ? { v: x.value, focus: document.activeElement === x } : null; }, f);
      await pg.keyboard.press('Control+z'); await wait(60); await pg.click(f, { button: 'right' }); await wait(100); await pg.keyboard.press('Escape'); await wait(80);
      const esc = await e(f => { const x = document.querySelector(f); return { menu: document.querySelectorAll('.field-menu').length, props: !!x, v: x && x.value, focus: !!x && document.activeElement === x }; }, f);
      // (from lane 6) Apply is a main button: with the keyboard on it, it has the main button's mark - 2 px, the coloured grounds' #4d8dff
      let mark = null; for (let i = 0; i < 8 && !mark; i++) { await pg.keyboard.press('Tab'); mark = await e(() => { const a = document.activeElement; if (!a || !a.matches('.bb-props-btns button.ok')) return null; const c = getComputedStyle(a); return { main: a.classList.contains('main'), outline: c.outlineStyle + ' ' + c.outlineWidth + ' ' + c.outlineColor }; }); }
      check('lane 5 breadboard, J: Apply in a part\'s properties is a main button (class main), and the keyboard on it shows the main button\'s mark - an outline of 2 px, #4d8dff', !!mark && mark.main && mark.outline === 'solid 2px rgb(77, 141, 255)', mark);
      await pg.focus(f);
      await pg.keyboard.press('Escape'); await wait(80); const shut = await e(() => !document.querySelector('.bb-props'));
      check('lane 5 breadboard, C + A: a right click in a field of a part\'s properties gives Cut, Copy, Paste, Select all; a choice in it leaves the properties open with the keyboard in the field; the first Esc shuts the menu only, the second the properties',
        m.n === 1 && m.props && JSON.stringify(m.items) === JSON.stringify(['Cut', 'Copy', 'Paste', 'Select all']) && cut && cut.v === '' && cut.focus && esc.menu === 0 && esc.props && esc.v === v0 && esc.focus && shut, { m, v0, cut, esc, shut }); }
  }

  // ── E: the pointer tells the truth ──
  { const c0 = await cv(), k = await hit('knob', 'POT1'), s = await hit('switch', 'SW1'), p = await hit('part', 'R1'), l = await hit('light', 'LDR1');
    const cur = { knob: await cursorAt(k.cx, k.cy), light: await cursorAt(l.cx, l.cy), sw: await cursorAt(s.cx, s.cy), part: await cursorAt(p.cx, await colY()), gutter: await cursorAt(c0.x + 40, c0.y + 200) };
    const bar = await e(() => getComputedStyle(document.querySelector('#bb-win .vp2-analog-head')).cursor);
    check('lane 5 breadboard, E: the up-down arrows over a knob and a light (they are dragged up and down), the hand over a switch and over a part\'s column, the plain arrow over the row names (a press there does nothing), the move cross on the floating window\'s bar',
      cur.knob === 'ns-resize' && cur.light === 'ns-resize' && cur.sw === 'pointer' && cur.part === 'pointer' && cur.gutter === 'default' && bar === 'move', { cur, bar });
  }

  // ── D: a hover says what a press will do ──
  { const tipAt = async (kind, id) => { const h = await hit(kind, id); await pg.mouse.move(h.cx - 2, h.cy - 2); await pg.mouse.move(h.cx, h.cy); await wait(60); return e(() => document.querySelector('#bb-win canvas').title); };
    const t = { knob: await tipAt('knob', 'POT2'), light: await tipAt('light', 'LDR1'), button: await tipAt('button', 'BTN2'), sw: await tipAt('switch', 'SW2'), toggle: await tipAt('switch', 'SW9'), part: await tipAt('bjt', 'Q1') };
    const v0 = await e(() => { const r = document.querySelector('#bb-win .bb-view').getBoundingClientRect(); return { x: r.left, y: r.top }; }); await pg.mouse.move(v0.x + 38, v0.y + 198); await pg.mouse.move(v0.x + 40, v0.y + 200); await wait(60); const empty = await e(() => document.querySelector('#bb-win canvas').title);
    check('lane 5 breadboard, D: every control of the picture has a hover that says what it is, how it stands and how it is worked - a knob (POT2, 30%, drag or wheel), a light, a push button (hold), a switch (on / off, click), a toggle (up / down), a transistor - and the row names\' hover says the keys',
      /^POT2: a potentiometer \(\d+%\).*drag.*wheel/.test(t.knob) && /^LDR1: the light.*\(50%\)/.test(t.light) && /^BTN2: a push button.*hold/.test(t.button) && /^SW2: a switch \((on|off)\).*click/.test(t.sw) && /^SW9: a toggle switch \((up|down)\)/.test(t.toggle) && /Q1/.test(t.part) && /arrows.*Enter.*Space.*Ctrl\+Z.*Esc/.test(empty) && Object.values(t).every(x => x.length < 420), { t, empty });
  }

  // ── J: the keyboard alone ──
  { // the keyboard comes to the picture by Tab from the bar's last button: the picture is the Tab stop, and the mark is ITS OWN outline (the robot read the window, which had none)
    await e(() => { const B = [...document.querySelectorAll('#bb-win .vp2-analog-head button')].filter(b => b.offsetWidth && !b.disabled); B[B.length - 1].focus(); }); await pg.keyboard.press('Tab'); await wait(60);
    const stop = await e(() => { const a = document.activeElement, c = getComputedStyle(a); return { on: a.className, own: c.outlineStyle + ' ' + c.outlineWidth + ' ' + c.outlineColor, win: document.getElementById('bb-win').tabIndex }; });
    check('lane 5 breadboard, J: Tab from the bar\'s last button goes to the PICTURE (the window itself is no Tab stop), and the picture, having the keyboard, has the mark on itself - an outline of 1 px, #4b78b8',
      /\bbb-view\b/.test(stop.on) && stop.own === 'solid 1px rgb(75, 120, 184)' && stop.win === -1, stop);
    const ring = await e(() => { const w = document.getElementById('bb-win'), v = w.querySelector('.bb-view'); return [getComputedStyle(w).outlineStyle, getComputedStyle(v).outlineStyle, v.matches(':focus-visible')]; });
    const selId = () => e(() => { const P = spin2breadboard.selected; return P === undefined ? '?' : P; });
    await pg.keyboard.press('Home'); await wait(50); const a = await selId(); await pg.keyboard.press('ArrowRight'); await wait(50); const b = await selId(); await pg.keyboard.press('ArrowRight'); await wait(50); const c = await selId(); await pg.keyboard.press('ArrowLeft'); await wait(50); const d = await selId();
    await pg.keyboard.press('Enter'); await wait(120); const box = await e(() => { const P = document.querySelector('.bb-props'); return P ? { head: P.querySelector('.bb-props-head').textContent, in: P.contains(document.activeElement) } : null; });
    await pg.keyboard.press('Escape'); await wait(80); const back = await e(() => document.activeElement === document.querySelector('#bb-win .bb-view'));
    // a knob by the arrows, a switch by Space
    await pg.keyboard.press('Home'); await wait(40); const p0 = await now('POT1', 'pos'); await pg.keyboard.press('ArrowUp'); await wait(60); const p1 = await now('POT1', 'pos'); await pg.keyboard.press('ArrowDown'); await wait(60); const p2 = await now('POT1', 'pos');
    let guard = 0; while ((await selId()) !== 'SW1' && guard++ < 30) { await pg.keyboard.press('ArrowRight'); await wait(30); }
    const s0 = !!(await now('SW1', 'on')); await pg.keyboard.press(' '); await wait(80); const s1 = !!(await now('SW1', 'on')); await pg.keyboard.press(' '); await wait(80);
    check('lane 5 breadboard, J: the keyboard alone - the window in the Tab order shows its focus; Home and the arrows walk the parts (POT1, POT2, R1, back to POT2), Enter opens the part\'s properties with the focus in them, Esc gives the focus back to the window; Up / Down turn the selected knob, Space flips the selected switch',
      (ring[0] !== 'none' || ring[1] !== 'none') && a === 'POT1' && b === 'POT2' && c === 'R1' && d === 'POT2' && box && /POT2/.test(box.head) && box.in && back && p1 > p0 && Math.abs(p2 - p0) < 1e-9 && s1 !== s0, { ring, a, b, c, d, box, back, p0, p1, p2, s0, s1 });
    await pg.keyboard.press('Escape');
  }

  // ── G: it stays still - nothing in the window is written, and the picture is not drawn again, while the circuit stands still ──
  // (a small circuit, so that the simulator keeps up and its reports come 28 times a second: with the 23 columns above they come too seldom to prove anything)
  { const STILL = '{ breadboard\n  pot    P0 P1 GND 10k 50%\n  r      P8 a 220\n  led    a GND red\n  switch P3 3V3\n}\nPUB go()\n  repeat\n    waitms(100)\n';
    await e(() => spin2vp2.stop()); await wait(150); await start(STILL); await wait(900); await pg.mouse.move(2250, 900); await wait(300);
    await e(() => { const c = document.querySelector('#bb-win canvas'), P = CanvasRenderingContext2D.prototype; window.__bbDraws = 0; if (!P.__l5) { P.__l5 = 1; const r = P.reset; if (r) P.reset = function () { if (this.canvas === c) window.__bbDraws++; return r.apply(this, arguments); }; } });
    // (the integrator, after the whole run: this failed beside the other units - it asked the chip for 2 s of its time in 4 s of the clock's, and under load the chip
    // is slower. It WAITS FOR THE CHIP'S TIME now: until 2 s of it have gone, 30 s of the clock at most.)
    const watch = (chip, most) => e(([chip, most]) => new Promise(done => { const w = document.getElementById('bb-win'); let n = 0; const what = {}, s0 = spin2vp2.state.seconds, d0 = window.__bbDraws, t0 = Date.now(); const o = new MutationObserver(q => { for (const m of q) { n++; const k = m.type + ' ' + (m.attributeName || '') + ' ' + (m.target.className || m.target.nodeName); what[k] = (what[k] || 0) + 1; } }); o.observe(w, { subtree: true, childList: true, attributes: true, characterData: true });
      const iv = setInterval(() => { if (spin2vp2.state.seconds - s0 < chip && Date.now() - t0 < most) return; clearInterval(iv); o.disconnect(); done({ n, what, ran: +(spin2vp2.state.seconds - s0).toFixed(2), clock: Date.now() - t0, draws: window.__bbDraws - d0, live: !!spin2breadboard.view }); }, 100); }), [chip, most]);
    const still = await watch(2, 30000);
    const sw = await hit('switch', 'SW1'), d0 = await e(() => window.__bbDraws); await pg.mouse.click(sw.cx, sw.cy); await wait(600); const moved = await poll(async () => (await e(() => window.__bbDraws)) - d0, 8000); await pg.mouse.click(sw.cx, sw.cy); await wait(200);
    check('lane 5 breadboard, G: 2 s of the chip\'s time in a live run with its circuit standing still - a MutationObserver on the window counts NOTHING (the bar\'s hover and the canvas\'s size were written at every report: 843 times in ten seconds) and the picture is drawn at most twice; a switch flipped, it is drawn again at once',
      still.live && still.ran >= 2 && still.n === 0 && still.draws <= 2 && moved >= 1, { still, moved });
    await e(() => spin2vp2.stop()); await wait(150); await start(SRC); await wait(600);
  }

  // ── M: many parts, a short screen - the window keeps inside the page, docked and floating ──
  { const fits = async () => e(() => { const w = document.getElementById('bb-win'), r = w.getBoundingClientRect(), x = w.querySelector('button.x').getBoundingClientRect(), v = w.querySelector('.bb-view'), d = document.getElementById('dock'), dr = d.getBoundingClientRect(), docked = w.classList.contains('docked');
      const top = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2);
      return { docked, win: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)], page: [innerWidth, innerHeight], closeSeen: !!top && !!top.closest('button.x') && x.right <= innerWidth && x.left >= 0 && x.bottom <= innerHeight, inPage: r.left >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5,
        dockScroll: docked ? [d.scrollWidth - d.clientWidth, d.scrollHeight - d.clientHeight] : null, inDock: docked ? r.right <= dr.right + 0.5 && r.bottom <= dr.bottom + 0.5 : null, view: [v.scrollWidth - v.clientWidth, v.scrollHeight - v.clientHeight] }; });
    const out = {};
    for (const [W, H] of [[1900, 1000], [1366, 640]]) { await pg.setViewportSize({ width: W, height: H }); await wait(250);
      await e(() => { const w = document.getElementById('bb-win'); spin2dock.dock(w, true); }); await wait(350); out['docked ' + W + 'x' + H] = await fits();
      await e(() => { const w = document.getElementById('bb-win'); spin2dock.dock(w, false); w.style.left = ''; w.style.top = '80px'; w.style.right = '40px'; }); await wait(450); out['floating ' + W + 'x' + H] = await fits(); }
    const ok = Object.values(out).every(o => o.closeSeen && o.inPage && (!o.docked || (o.inDock && o.dockScroll[0] <= 1 && o.dockScroll[1] <= 1)));
    check('lane 5 breadboard, M: 21 parts on a 1366 x 640 page and on a wide one - docked, the window is no wider and no taller than its column (the column gets no scroll bar of its own: the picture scrolls inside the window) and its close button is on the page; floating, the whole window is on the page',
      ok && out['docked 1366x640'].view[0] > 0, out);
    await pg.setViewportSize({ width: 2300, height: 1000 }); await float(); await wait(300);
  }

  // ── M: many parts - scrolled sideways, the rows are still named ──
  { await e(() => { const w = document.getElementById('bb-win'); spin2dock.dock(w, true); }); await pg.setViewportSize({ width: 1366, height: 640 }); await wait(400);
    const ink = () => e(() => { const v = document.querySelector('#bb-win .bb-view'), c = v.querySelector('canvas'), k = c.width / c.offsetWidth, d = c.getContext('2d').getImageData(Math.round((v.scrollLeft + 6) * k), Math.round(10 * k), Math.round(40 * k), Math.round(20 * k)).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 150 && d[i + 1] < 130 && d[i + 3] > 100) n++; return { n, at: v.scrollLeft }; });
    const a = await ink(); await e(() => { document.querySelector('#bb-win .bb-view').scrollLeft = 700; }); await wait(250); const b = await ink();
    const v = await e(() => { const r = document.querySelector('#bb-win .bb-view').getBoundingClientRect(); return { x: r.left, y: r.top }; });
    await pg.mouse.click(v.x + 50, v.y + 200); await wait(80); const pressed = await e(() => spin2breadboard.selected); await pg.mouse.move(v.x + 50, v.y + 200); await wait(60); const cur = await e(() => getComputedStyle(document.querySelector('#bb-win canvas')).cursor);
    await e(() => { document.querySelector('#bb-win .bb-view').scrollLeft = 0; const w = document.getElementById('bb-win'); spin2dock.dock(w, false); }); await pg.setViewportSize({ width: 2300, height: 1000 }); await float(); await wait(300);
    check('lane 5 breadboard, M: a wide picture scrolled 700 px sideways still has its rows\' names at its left edge (the red 3V3 is drawn there, as at rest), and a press on the names selects no part hidden under them - the plain arrow says so',
      a.n > 20 && b.at === 700 && b.n > 20 && pressed === null && cur === 'default', { a, b, pressed, cur });
  }

  // ── I: it is the same tomorrow - where the floating window was, and which sub-circuits were opened ──
  { const SMALL = '{ breadboard\n  r P8 a 220\n  led a GND red\n}\nPUB go()\n  repeat\n    waitms(100)\n';
    await e(() => spin2vp2.stop()); await wait(150); await start(SMALL); await wait(300); await float(333, 77); await wait(250);
    await e(() => { const h = document.querySelector('#bb-win .vp2-analog-head'), r = h.getBoundingClientRect(), o = { bubbles: true, clientX: r.left + 60, clientY: r.top + 10, button: 0 }; h.dispatchEvent(new MouseEvent('mousedown', o)); window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: r.left + 100, clientY: r.top + 40 })); window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })); }); await wait(150);
    const was = await e(() => { const r = document.getElementById('bb-win').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; });
    // the suite's pages are made with window.__noDock = true (run.js), and with it lane 4's keeper of a window's place (spin2.winPlace) gives nothing back; a check
    // OF the kept places sets window.__keepPlace beside it (STYLE-GUIDE 8, the dock)
    await pg.addInitScript(() => { window.__keepPlace = true; });
    await pg.reload(); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2breadboard); await start(SMALL);
    await e(() => PropellerBench.tool('live_p2', { action: 'open', window: 'breadboard' })); await wait(900);
    const is = await e(() => { const w = document.getElementById('bb-win'), r = w.getBoundingClientRect(); return { at: [Math.round(r.left), Math.round(r.top)], docked: w.classList.contains('docked') }; });
    check('lane 5 breadboard, I: the floating window dragged to a place opens there again after the page is loaded anew (as its docked / floating choice already did)', !is.docked && Math.abs(is.at[0] - was[0]) <= 1 && Math.abs(is.at[1] - was[1]) <= 1, { was, is });
    // which sub-circuits stand open is kept too: U1 opened, U2 left a box; the page loaded anew; U1 is open and U2 is a box
    await e(() => spin2vp2.stop()); await wait(150); await start(SRC); await wait(400);
    const u1 = await hit('sub', 'U1'); await pg.mouse.click(u1.cx, await colY()); await wait(150); const H0 = await hits(), before = { u1: H0.some(h => h.kind === 'sub' && h.id === 'U1' && h.open), u2: H0.some(h => h.kind === 'sub' && h.id === 'U2' && !h.open) };
    await pg.reload(); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2breadboard); await start(SRC);
    await e(() => PropellerBench.tool('live_p2', { action: 'open', window: 'breadboard' })); await wait(900);
    const H1 = await hits(), after = { u1: H1.some(h => h.kind === 'sub' && h.id === 'U1' && h.open), u2: H1.some(h => h.kind === 'sub' && h.id === 'U2' && !h.open), u1parts: H1.filter(h => h.kind === 'part' && /^U1\./.test(h.id)).length };
    const hd = H1.find(h => h.kind === 'sub' && h.id === 'U1' && h.open); if (hd) { await pg.mouse.click(hd.cx, hd.cy); await wait(120); }
    await pg.reload(); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2breadboard); await start(SRC);
    await e(() => PropellerBench.tool('live_p2', { action: 'open', window: 'breadboard' })); await wait(900);
    const H2 = await hits(), shut = H2.some(h => h.kind === 'sub' && h.id === 'U1' && !h.open);
    check('lane 5 breadboard, I + M: of two uses of one sub-circuit, U1 opened and U2 left a box - after the page is loaded anew U1 stands open with its parts and U2 is a box; U1 closed is closed after the next load',
      before.u1 && before.u2 && after.u1 && after.u2 && after.u1parts > 0 && shut, { before, after, shut });
    await e(() => { try { localStorage.removeItem('spin2.bbSubOpen'); } catch {} });
  }

  // ── the bar takes no more room than it holds, and folds when there is none (the integrator's note after stage 1; the robot's sideways bar at 1024 x 700) ──
  { const run = async (src, W, H, docked) => { await e(() => spin2vp2.active && spin2vp2.stop()); await wait(120); await pg.setViewportSize({ width: W, height: H }); await start(src); await wait(300);
      await e(d => { const w = document.getElementById('bb-win'); if (spin2dock.isDocked(w) !== d) spin2dock.dock(w, d); if (!d) { w.style.left = ''; w.style.right = '40px'; w.style.top = '80px'; window.dispatchEvent(new Event('resize')); } }, docked); await wait(500); };      // (put back at its opening place by hand here: the page's resize is what lets the bar look at its room again)
    const m = () => e(() => { const w = document.getElementById('bb-win'), v = w.querySelector('.bb-view'), d = document.getElementById('dock'), h = w.querySelector('.vp2-analog-head'), r = w.getBoundingClientRect(), i = w.querySelector('.bb-info');
      const B = [...h.querySelectorAll('button')].filter(b => b.offsetParent).map(b => { const q = b.getBoundingClientRect(); return { t: b.textContent.trim(), h: Math.round(q.height), l: q.left, r: q.right }; });
      return { win: Math.round(r.width), inPage: r.left >= 0 && r.right <= innerWidth + 0.5, dockOver: d.scrollWidth - d.clientWidth, viewOver: v.scrollWidth - v.clientWidth, headOver: h.scrollWidth - h.clientWidth, tall: B.filter(b => b.h > 24).map(b => b.t), lapped: B.slice(1).filter((b, k) => b.l < B[k].r - 3.5).map(b => b.t), shown: B.map(b => b.t).join('|'), more: !w.querySelector('.bb-more').hidden, info: i.textContent, infoW: Math.round(i.getBoundingClientRect().width), cut: i.scrollWidth > i.clientWidth + 1, tip: i.title }; });
    const NONE = 'PUB go()\n  repeat\n    waitms(100)\n', TWO = '{ breadboard\n  r P8 a 220\n  led a GND red\n}\n' + NONE, BAD = '{ breadboard\n  r P8 a 220\n  led a GND red\n  zork P1 P2 this line is not a part at all and the reader says so at length\n}\n' + NONE;
    await run(NONE, 1366, 640, true); const a = await m();
    check('lane 5 breadboard, the bar: an EMPTY Breadboard docked on a 1366 px page is 712 px wide or less (712 in v261-pre1; 749 once the "?" was in the bar), every button in one line, none folded, no sideways bar in the column or in the picture',
      a.win <= 712 && !a.more && !a.tall.length && !a.lapped.length && a.dockOver <= 0 && a.viewOver <= 0 && a.headOver <= 0 && /From drawing….*Source/.test(a.shown), a);
    await run(BAD, 1366, 640, true); const b = await m();
    check('lane 5 breadboard, the bar: a PROBLEM said in the bar of a docked window (1366 px) does not push the window out of its column (it was 942 px in a column of 820, its buttons wrapped to two lines) - the sentence is cut with "…" in the room there is, its hover has it whole, the buttons stand in one line',
      b.dockOver <= 0 && b.viewOver <= 0 && b.headOver <= 0 && !b.tall.length && !b.lapped.length && /^1 problem/.test(b.info) && b.cut && b.infoW >= 72 && /zork/.test(b.tip), b);
    await run(TWO, 1366, 640, true); const c = await m();
    check('lane 5 breadboard, the bar: the problem gone, the window is narrow again ("live" whole in the bar: no ratchet)', c.win < b.win - 60 && c.info === 'live' && !c.cut && !c.more, { was: b.win, c });
    // the state's words have one set room: a run stopped, the window and the picture in it stand where they stood
    { const at = () => e(() => { const w = document.getElementById('bb-win').getBoundingClientRect(), c = document.querySelector('#bb-win canvas').getBoundingClientRect(), i = document.querySelector('#bb-win .bb-info'); return { win: [Math.round(w.left), Math.round(w.width)], cv: [Math.round(c.left), Math.round(c.width)], info: i.textContent, cut: i.scrollWidth > i.clientWidth + 1, tip: i.title }; });
      const live = await at(); await e(() => spin2vp2.stop()); await wait(500); const off = await at();
      check('lane 5 breadboard, G: a run stopped, the bar says "off" for "live" in the same room - the docked window and the picture in it do not move a pixel (a wider word moved the picture sideways under the pointer); each word whole, its hover saying it at length',
        live.info === 'live' && off.info === 'off' && JSON.stringify(live.win) === JSON.stringify(off.win) && JSON.stringify(live.cv) === JSON.stringify(off.cv) && !live.cut && !off.cut && /^Live: /.test(live.tip) && /^Off: .*Run the program/.test(off.tip), { live, off }); }
    await run(TWO, 1024, 700, true); const d = await m();
    await pg.click('#bb-win .bb-more'); await wait(150); const menu = await e(() => [...document.querySelectorAll('.bb-menu button')].map(x => [x.textContent, x.getAttribute('aria-disabled') === 'true', (x.title || '').length > 10]));
    await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('Escape'); await wait(100); const shut = await e(() => ({ n: document.querySelectorAll('.bb-menu').length, back: document.activeElement && document.activeElement.classList.contains('bb-more') }));
    await pg.click('#bb-win .bb-more'); await wait(120); await e(() => { const x = [...document.querySelectorAll('.bb-menu button')].find(x => /Make sub/.test(x.textContent)); x.click(); }); await wait(150); const dim = await e(() => ({ menu: document.querySelectorAll('.bb-menu').length, box: !!document.querySelector('.ui-ask') })); await pg.keyboard.press('Escape'); await wait(100);
    await pg.click('#bb-win .bb-more'); await wait(120); await e(() => { const x = [...document.querySelectorAll('.bb-menu button')].find(x => /From drawing/.test(x.textContent)); x.click(); }); await wait(300);
    const box = await e(() => { const q = document.querySelector('.ui-ask'); return q ? q.textContent.slice(0, 60) : null; }); await pg.keyboard.press('Escape'); await wait(250); const boxGone = await e(() => !document.querySelector('.ui-ask'));
    check('lane 5 breadboard, the bar FOLDS: docked on a 1024 x 700 page (the column has 614 px, the whole bar needs more) From drawing… and Make sub… go into "More" - the bar is one line, nothing squeezed, lapped or cut, no sideways bar in the column or the picture (the bar was squeezed to two lines of wrapped words before)',
      d.more && d.dockOver <= 0 && d.viewOver <= 0 && d.headOver <= 0 && !d.tall.length && !d.lapped.length && /Add part ▾\|Examples ▾\|Delete\|Source\|More ▾/.test(d.shown) && !/From drawing/.test(d.shown), d);
    check('lane 5 breadboard, More: its menu has what was folded, in the bar\'s order (Make sub…, From drawing…), each with its button\'s hover; Make sub…, which cannot be done now, is dimmed and a press on it does nothing (the menu stays); From drawing… chosen there does what the button does (its box); Esc shuts the menu, the focus back on More',
      JSON.stringify(menu.map(x => x[0])) === JSON.stringify(['Make sub…', 'From drawing…']) && menu[0][1] && !menu[1][1] && menu.every(x => x[2]) && shut.n === 0 && shut.back && dim.menu === 1 && !dim.box && /From drawing/.test(box || '') && boxGone, { menu, shut, dim, box, boxGone });
    // (the newcomer's stopper 2) opened docked under another window on a short page, the Breadboard is brought into view - it stood wholly below the column's fold
    { await run(TWO, 1366, 640, true);
      await e(() => { PropellerBench.tool('live_p2', { action: 'open', window: 'scope' }); }); await wait(600);
      await e(() => { const sc = document.getElementById('sc-win'), bb = document.getElementById('bb-win'), d = document.getElementById('dock'); if (sc && !spin2dock.isDocked(sc)) spin2dock.dock(sc, true); if (sc && bb && bb.compareDocumentPosition(sc) & Node.DOCUMENT_POSITION_FOLLOWING) d.insertBefore(sc, bb); bb.querySelector('.vp2-analog-head button.x').click(); d.scrollTop = 0; }); await wait(300);
      await pg.click('#vp2-breadboard'); await wait(900);
      const o = await e(() => { const d = document.getElementById('dock').getBoundingClientRect(), bb = document.getElementById('bb-win'), r = bb.getBoundingClientRect(), sc = document.getElementById('sc-win'), k = [...document.querySelectorAll('#dock > *')].filter(x => x.offsetWidth).map(x => x.id);
        return { order: k, docked: bb.classList.contains('docked'), h: Math.round(r.height), seen: Math.round(Math.max(0, Math.min(r.bottom, d.bottom, innerHeight) - Math.max(r.top, d.top))), scopeH: sc ? Math.round(sc.getBoundingClientRect().height) : 0, column: Math.round(d.height) }; });
      await e(() => { const sc = document.getElementById('sc-win'); if (sc) { const x = sc.querySelector('.vp2-analog-head button.x'); if (x) x.click(); } }); await wait(200);
      check('lane 5 breadboard, the newcomer\'s stopper 2: opened docked UNDER the Scope on a 1366 x 640 page, the Breadboard is scrolled into view - all of it that the column can show (it opened with 0 px of it seen)',
        o.docked && o.order.indexOf('sc-win') >= 0 && o.order.indexOf('sc-win') < o.order.indexOf('bb-win') && o.scopeH + o.h > o.column && o.seen >= Math.min(o.h, o.column) - 2, o); }
    // (the guide's topic walked) after Add part > an entry, chosen with the mouse, the keyboard is in the window: Delete takes the new part out again at once
    { await run(TWO, 1366, 700, false); const t0 = await text();
      await pg.click('#bb-win .bb-add'); await wait(200); await pg.click('.bb-menu button:has-text("Push button")'); await wait(700);
      const a = await e(() => { const x = document.activeElement, w = document.getElementById('bb-win'); return { inWin: !!x && w.contains(x), on: x ? (x.id || x.className || x.tagName) : '', sel: spin2breadboard.selected }; }), t1 = await text();
      await pg.keyboard.press('Delete'); await wait(500); const t2 = await text();
      check('lane 5 breadboard, J: after Add part > Push button, chosen with the mouse, the keyboard is in the Breadboard window (it was on nothing) - Delete, pressed at once, takes the new part out again',
        a.inWin && t1 !== t0 && /button/.test(t1) && t2 === t0, { a, added: t1 !== t0, back: t2 === t0 }); }
    // a circuit wider than its window pans, and the view says so (data-pans="circuit"); one that fits has no sideways bar and does not say it
    { const WIDE = '{ breadboard\n' + Array.from({ length: 16 }, (x, k) => '  r P' + k + ' n' + k + ' 1k\n').join('') + '}\n' + NONE;
      const st = () => e(() => { const v = document.querySelector('#bb-win .bb-view'); return { over: v.scrollWidth - v.clientWidth, pans: v.dataset.pans || '' }; });
      await run(WIDE, 1024, 700, true); const w1 = await st(); await run(TWO, 1024, 700, true); const w2 = await st();
      check('lane 5 breadboard, for the robot\'s walk: a circuit of 16 columns docked on a 1024 px page pans sideways and its view says data-pans="circuit" (that bar is meant); two parts on the same page: no sideways bar, and nothing said',
        w1.over > 0 && w1.pans === 'circuit' && w2.over <= 0 && w2.pans === '', { w1, w2 }); }
    // narrower still - a page of 440 px, as a detached window made narrow by hand or a column whose divider was dragged far over: Examples and Delete fold too
    await run(TWO, 440, 700, false); const n1 = await m();
    await pg.click('#bb-win .bb-more'); await wait(150); const mm = await e(() => [...document.querySelectorAll('.bb-menu button')].map(x => x.textContent));
    await e(() => { const x = [...document.querySelectorAll('.bb-menu button')].find(x => /^Examples/.test(x.textContent)); x.click(); }); await wait(200);
    const ex = await e(() => { const mn = document.querySelector('.bb-menu'), mo = document.querySelector('#bb-win .bb-more').getBoundingClientRect(); if (!mn) return null; const r = mn.getBoundingClientRect(); return { n: mn.children.length, under: Math.abs(r.top - mo.bottom) <= 4, inPage: r.left >= 0 && r.right <= innerWidth + 0.5 }; });
    await pg.keyboard.press('Escape'); await wait(100);
    check('lane 5 breadboard, the bar FOLDS FURTHER: on a 440 px page Examples (and whatever else does not fit) is in "More" - the bar is one line, the window is in the page, no button cut or lapped; More\'s "Examples…" opens the examples under More',
      n1.inPage && n1.more && !n1.tall.length && !n1.lapped.length && n1.headOver <= 0 && !/Examples/.test(n1.shown) && /Add part/.test(n1.shown) && mm.some(t => /^Examples…/.test(t)) && ex && ex.n >= 3 && ex.under && ex.inPage, { n1, mm, ex });
    await run(BAD, 1024, 700, false); const f = await m();
    check('lane 5 breadboard, the bar: floating on a 1024 x 700 page with a problem said, the picture has no sideways scroll bar (the robot: div.bb-view 998 in 964) and the window is on the page', f.viewOver <= 0 && f.inPage && !f.tall.length, f);
    await run(NONE, 1024, 700, false); const g = await m();
    check('lane 5 breadboard, the bar: the problem and the parts gone, the floating window is as narrow as its bar again', g.win < f.win - 200 && !g.more && g.viewOver <= 0, { was: f.win, g });
    await e(() => spin2vp2.stop()); await wait(120); await pg.setViewportSize({ width: 2300, height: 1000 }); await start(SRC); await float(); await wait(500);
  }

  // ── the two flows that ask in a box (the app's one box now: window.benchFrame) - Make sub… and From drawing… ──
  { const P = id => hit('part', id), y = await colY();
    const r1 = await P('R1'); await pg.mouse.click(r1.cx, y); const l1 = await P('LED1'); await pg.keyboard.down('Shift'); await pg.mouse.click(l1.cx, y); await pg.keyboard.up('Shift'); await wait(120);
    const can = await e(() => !document.querySelector('#bb-win .bb-mksub').disabled), t0 = await text();
    await pg.click('#bb-win .bb-mksub'); await wait(250); const box1 = await e(() => { const q = document.querySelector('.ui-ask'); return q ? { t: q.textContent.slice(0, 50), inp: document.activeElement && document.activeElement.tagName } : null; });
    await pg.keyboard.press('Escape'); await wait(250); const esc = { gone: await e(() => !document.querySelector('.ui-ask')), same: (await text()) === t0, back: await e(() => { const a = document.activeElement; return !!a && !!a.closest && !!a.closest('#bb-win'); }) };
    await pg.click('#bb-win .bb-mksub'); await wait(250); await pg.keyboard.press('Control+a'); await pg.keyboard.type('LAMP'); await pg.keyboard.press('Enter'); await wait(400);
    const t1 = await text(), made = /sub LAMP\b/.test(t1) && /:\s*LAMP\b/.test(t1), H = await hits(), boxUp = H.some(h => h.kind === 'sub' && !h.open);
    await e(() => document.querySelector('#bb-win .bb-view').focus()); await pg.keyboard.press('Control+z'); await wait(400); const undone = (await text()) === t0;
    check('lane 5 breadboard, Make sub…: two parts selected (a press, a Shift-press), the button asks the name in the app\'s box with the keyboard in its field; Esc leaves it and writes nothing (the keyboard back in the Breadboard window); a name and Enter make the sub-circuit - its lines in the block, one box in the picture; one Ctrl+Z in the window takes it back',
      can && box1 && box1.inp === 'INPUT' && esc.gone && esc.same && esc.back && made && boxUp && undone, { can, box1, esc, made, boxUp, undone });
    if ((await text()) !== SRC) { await e(t => PropellerBench.open('lane5bb.spin2', t, { top: true, replace: true }), SRC); await wait(400); }
    // From drawing…: a file with a drawn schematic
    await e(() => spin2vp2.stop()); await wait(120);
    const PT = require('fs').readFileSync(path.join(__dirname, 'fixtures', 'schematic', 'Pot_Schematic.spin2'), 'utf8').replace(/\{ breadboard[\s\S]*?\}\n?/, '');
    await e(t => PropellerBench.open('lane5draw.spin2', t, { top: true, replace: true }), PT); await wait(400);
    await e(() => PropellerBench.tool('live_p2', { action: 'start' })); await pg.waitForFunction(() => spin2vp2.active && spin2vp2.state && spin2vp2.state.seconds > 0.02, null, { timeout: 120000 }); await wait(500);
    const s0 = await text(); await pg.click('#bb-win .bb-draw'); await wait(350);
    const dbox = await e(() => { const q = document.querySelector('.ui-ask'); return q ? { t: q.textContent.slice(0, 40), btns: [...q.querySelectorAll('button')].map(b => b.textContent.trim()), in: q.contains(document.activeElement) } : null; });
    await pg.keyboard.press('Escape'); await wait(250); const e1 = { gone: await e(() => !document.querySelector('.ui-ask')), same: (await text()) === s0 };
    await pg.click('#bb-win .bb-draw'); await wait(350); await pg.keyboard.press('Enter'); await wait(500); const s1 = await text(), wrote = s1 !== s0 && /\{ breadboard/.test(s1) && (await e(() => spin2breadboard.hits.some(h => h.kind === 'knob')));
    await e(() => document.querySelector('#bb-win .bb-view').focus()); await pg.keyboard.press('Control+z'); await wait(400); const s2 = await text();
    check('lane 5 breadboard, From drawing…: the drawing is read back in the app\'s box (the keyboard inside it, "Write the block" its main button); Esc leaves it and writes nothing; Enter writes the block - the drawn pot is a knob in the picture - and ONE Ctrl+Z in the Breadboard window takes the whole block back',
      dbox && /From drawing/.test(dbox.t) && dbox.in && dbox.btns.some(b => /Write the block|Replace the block/.test(b)) && e1.gone && e1.same && wrote && s2 === s0, { dbox, e1, wrote, undone: s2 === s0 });
    await e(() => spin2vp2.stop()); await wait(150); await start(SRC); await wait(400); await float(); await wait(300);
  }

  // ── EVERYWHERE ALIKE: the same window on the Virtual P1 (a .spin program) ──
  { await e(() => spin2vp2.stop()); await wait(150);
    const P1 = SRC.replace(/PUB go\(\)[\s\S]*$/, 'PUB go\n  repeat\n    waitcnt(clkfreq / 10 + cnt)\n');
    await e(t => PropellerBench.open('lane5bb.spin', t, { top: true, replace: true }), P1); await wait(300);
    await e(() => PropellerBench.tool('live_p2', { action: 'start' })); await pg.waitForFunction(() => spin2vp2.active && spin2vp2.state && spin2vp2.state.seconds > 0.02, null, { timeout: 120000 });
    await e(() => PropellerBench.tool('live_p2', { action: 'open', window: 'breadboard' })); await wait(700); await float(); await wait(400);
    const chip = await e(() => document.body.dataset.chip);
    const k = await hit('knob', 'POT2'), v0 = await now('POT2', 'pos'); await pg.mouse.move(k.cx, k.cy); await pg.mouse.down(); await pg.mouse.move(k.cx, k.cy - 60, { steps: 3 }); await wait(60); const mid = await now('POT2', 'pos'), p1mid = await now('POT1', 'pos'); await pg.keyboard.press('Escape'); await wait(60); const esc = await now('POT2', 'pos'); await pg.mouse.up();
    const p = await hit('part', 'C1'); await pg.mouse.click(p.cx, await colY()); await wait(80); await pg.keyboard.press('Delete'); await wait(200); const gone = !/c\s+P4 GND 100n/.test(await text()); await pg.keyboard.press('Control+z'); await wait(350); const back = (await text()) === P1;
    await pg.keyboard.press('Home'); await wait(40); await pg.keyboard.press('ArrowRight'); await wait(40); const at = await e(() => spin2breadboard.selected);
    await pg.click('#bb-win .bb-ex'); await wait(80); const ex = await e(() => document.querySelectorAll('.bb-menu button').length); await pg.keyboard.press('Escape'); await wait(60); const shut = await e(() => document.querySelectorAll('.bb-menu').length);
    check('lane 5 breadboard, EVERYWHERE ALIKE - the Virtual P1 (a .spin program): the same window - POT2 dragged and dropped by Esc is back at 25% (POT1 never moved), Delete and Ctrl+Z in the window, the arrows walk the parts, the P1\'s Examples menu shuts on Esc',
      chip === 'p1' && Math.abs(mid - v0) > 0.2 && p1mid === 0.5 && Math.abs(esc - v0) < 1e-9 && gone && back && at === 'POT2' && ex > 0 && shut === 0, { chip, v0, mid, p1mid, esc, gone, back, at, ex, shut });
  }

  check('lane 5 breadboard, L: no error on the page through all of it', errs.length === 0, errs.slice(0, 4));
  await e(() => { try { localStorage.removeItem('spin2.winPlace'); spin2dock.forget(); } catch {} });
  await e(() => spin2vp2.stop()); await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] }), ctx = await b.newContext({ viewport: { width: 1900, height: 1000 } });
  let n = 0, bad = 0; const check = (name, ok, info) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n       ' + JSON.stringify(info))); };
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } catch (x) { bad++; console.log('FAIL the unit threw: ' + (x && x.stack || x)); }
  console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
