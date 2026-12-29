// LANE 7: THE TARGET SURVEY (STYLE-GUIDE 11, rule B: "a target is the whole thing you see").
// Every button, switch, row, chip, link, tab and handle of every window and every part of the page, on the Virtual P2,
// the Virtual P1 and the real P1 (the simulated board): its pressable box in pixels; what is under its middle and its
// four corners; the outline it stands in and whether the margin between the two is dead. A fault is one of
//   small          under 20 px wide or high (a field under 18 high; a divider under 6)
//   dead margin    it stands in a box with an edge, a ground or a hover look, alone - and a press in the box beside it counts for nothing
//   corner covered / covered     something else is under a corner / under its middle
//   cut off        part of it is outside a box that hides what overflows (no scroll bar reaches it)
//   off the page   part of it is outside the page
// and it writes down, for the lanes' tables, the pointer over each (rule E) and whether it has a hover hint (rule D).
//     node tests/walk/target-survey.js [p2] [p1] [real] [--only WORD] [--many]     -> tests/walk/out/targets-<chip>.json and pictures
//     at another page size or in another theme: WALK_W=1366 WALK_H=640 WALK_OUT=tests/walk/out/at-1366x640 node tests/walk/target-survey.js
//                                               WALK_THEME=Light WALK_OUT=tests/walk/out/in-light node tests/walk/target-survey.js      then tests/walk/variant.js
const path = require('path'), fs = require('fs'), W = require('./lib');
const args = process.argv.slice(2), chips = args.filter(a => /^(p2|p1|real)$/.test(a)), only = (args[args.indexOf('--only') + 1] || '').toLowerCase(), ONLY = args.includes('--only') ? only : '';
(async () => {
  for (const chip of chips.length ? chips : ['p2', 'p1', 'real']) {
    const S = await W.open({ chip }), st = await W.start(S), seen = new Map(), falses = new Map(), log = [], health = [], contrast = new Map(), __laneOf = { page: 6, dock: 4, 'Tools list': 4 };
    console.log(`\n== ${chip}: ${JSON.stringify(st)}`);
    const dir = path.join(W.OUT, 'targets-' + chip); fs.mkdirSync(dir, { recursive: true });
    for (const sc of await W.allScenes(S)) {
      if (ONLY && !sc.name.toLowerCase().includes(ONLY) && sc.name !== 'page') continue;
      let ok = false; try { ok = await sc.enter(); } catch (e) { log.push(sc.name + ': enter failed: ' + e.message.slice(0, 100)); }
      if (!ok) { log.push(sc.name + ': not here'); try { await sc.leave(); } catch {} continue; }
      await S.page.mouse.move(3, 3); await S.page.waitForTimeout(250);
      const r = await S.ev(() => ({ t: __walk.targets(document.body), f: __walk.falseTargets(document.body), regs: __walk.regions().map(r => ({ lane: r.lane, name: r.name })), h: __walk.health(), c: __walk.contrast(3) }));
      if (!r || r.timedOut) { log.push(sc.name + ': the survey did not come back'); await sc.leave().catch(() => {}); continue; }
      for (const h of r.h || []) health.push({ scene: sc.name, ...h, lane: h.lane || (__laneOf[h.what] || 0) });      // (the walk's questions, asked of every scene: a window partly off the page, a sideways bar - what another page size brings)
      { const dim = (r.c || []).filter(c => { const k = [c.win, c.what, c.text].join('|'); if (contrast.has(k)) return false; contrast.set(k, { ...c, scene: sc.name }); return true; });
        if (dim.length && process.env.WALK_THEME) { await S.ev(list => { const o = document.createElement('div'); o.id = 'walk-marks'; o.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none'; for (const b of list) { const d = document.createElement('div'); d.style.cssText = `position:fixed;left:${b.x - 2}px;top:${b.y - 2}px;width:${b.w + 2}px;height:${b.h + 2}px;border:1px solid #ff3b6b;box-sizing:content-box;pointer-events:none`; o.append(d); } document.body.append(o); }, dim);
          const M = 60, x0 = Math.min(...dim.map(t => t.x)) - M, y0 = Math.min(...dim.map(t => t.y)) - M, x1 = Math.max(...dim.map(t => t.x + t.w)) + M, y1 = Math.max(...dim.map(t => t.y + t.h)) + M; await W.shot(S, path.join(dir, 'contrast-' + sc.name.replace(/[^\w.-]+/g, '_') + '.png'), { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }); await S.ev(() => { const o = document.getElementById('walk-marks'); if (o) o.remove(); }); } }
      let fresh = 0, bad = [];
      for (const t of r.t) { const key = [t.win, t.what, t.text, t.kind].join('|'); const old = seen.get(key);
        if (old) { old.n++; if (!old.sizes.includes(t.w + 'x' + t.h)) old.sizes.push(t.w + 'x' + t.h); continue; } t.scene = sc.name; t.n = 1; t.sizes = [t.w + 'x' + t.h]; seen.set(key, t); fresh++; if (t.faults.length) bad.push(t); }
      for (const f of r.f) falses.set([f.win, f.what, f.text].join('|'), { ...f, scene: sc.name });
      // a picture of the page with the faulty targets of this scene boxed (the box is drawn over the page for the picture only)
      if (bad.length) { await S.ev(list => { const o = document.createElement('div'); o.id = 'walk-marks'; o.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none';
          for (const b of list) { const d = document.createElement('div'); d.style.cssText = `position:fixed;left:${b.x - 1}px;top:${b.y - 1}px;width:${Math.max(2, b.w)}px;height:${Math.max(2, b.h)}px;border:1px solid ${b.c};box-sizing:content-box;pointer-events:none`; o.append(d); } document.body.append(o); },
          bad.filter(t => !t.hidden).map(t => ({ x: t.x, y: t.y, w: t.w, h: t.h, c: t.faults.some(f => /dead|covered|cut|off/.test(f.f)) ? '#ff3b6b' : '#ffd23b' })));
        const vb = bad.filter(t => !t.hidden), M = 70, x0 = Math.min(...vb.map(t => t.x)) - M, y0 = Math.min(...vb.map(t => t.y)) - M, x1 = Math.max(...vb.map(t => t.x + t.w)) + M, y1 = Math.max(...vb.map(t => t.y + t.h)) + M;
        if (vb.length) await W.shot(S, path.join(dir, sc.name.replace(/[^\w.-]+/g, '_') + '.png'), { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }); await S.ev(() => { const o = document.getElementById('walk-marks'); if (o) o.remove(); }); }
      console.log(`  ${sc.name.padEnd(22)} ${String(r.t.length).padStart(4)} targets, ${String(fresh).padStart(4)} new, ${String(bad.length).padStart(3)} with a fault   [${[...new Set(r.regs.filter(x => !x.lane).map(x => x.name))].join('; ')}]`);
      try { await sc.leave(); } catch (e) { log.push(sc.name + ': leave failed: ' + e.message.slice(0, 100)); }
    }
    const all = [...seen.values()];
    fs.writeFileSync(path.join(W.OUT, `targets-${chip}.json`), JSON.stringify({ chip, when: new Date().toISOString(), view: S.page.viewportSize(), theme: process.env.WALK_THEME || 'Dark', targets: all, falseTargets: [...falses.values()], health, contrast: [...contrast.values()], log, errs: S.errs, cons: S.cons }, null, 1));
    const by = {}; for (const t of all) for (const f of t.faults) by[t.lane + ' ' + f.f] = (by[t.lane + ' ' + f.f] || 0) + 1;
    console.log(`  ${all.length} targets; faults by lane:`, JSON.stringify(by)); if (log.length) console.log('  log:', log.join(' | ')); if (S.errs.length) console.log('  PAGE ERRORS:', S.errs.slice(0, 5)); if (S.cons.length) console.log('  CONSOLE ERRORS:', S.cons.slice(0, 5));
    await S.close();
  }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
