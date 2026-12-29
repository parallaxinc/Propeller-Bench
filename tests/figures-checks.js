// v218: FIGURES (src/figures.js) - snakes, looters and hippos that come out over the code when nobody has typed for a
// while. The control is the last row of the Styles window. They never change the text. Called from run.js; also alone.
const path = require('path');
module.exports = async function figuresChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2figures && window.editor);
  const text = 'PUB go() | x\n' + Array.from({ length: 14 }, (_, i) => '  pinwrite(7..0, getrnd())  + something_long + more_words(' + i + ', 2, 3) + table[i]').join('\n') + '\n';
  const r = await pg.evaluate(async text => {
    const F = spin2figures, o = {}, wait = ms => new Promise(r => setTimeout(r, ms)), src = () => editor.buf.lines.join('\n');
    PropellerBench.open('figures.spin2', text, { replace: true }); await wait(200);
    const box = document.querySelector('#stylepanel .sp-figures'), sel = box && box.querySelector('select'), rng = box && box.querySelector('input[type=range]');
    o.ui = { row: !!box, last: !!box && box.nextElementSibling === document.querySelector('#stylepanel .sp-foot'), opts: sel ? [...sel.options].map(x => x.textContent).join('|') : '', val: sel && sel.value, mode: F.mode, idle: F.idleMs, after: box ? box.querySelector('.sp-val').textContent : '', now: box ? [...box.querySelectorAll('button')].map(b => b.textContent).join() : '' };
    await wait(600); o.none = { out: F.out, shown: [...document.querySelectorAll('.s2e-figures .fig, .s2e-figures g')].filter(g => g.getAttribute('display') === 'inline').length, stolen: F.stolen.size };
    const pick = async v => { sel.value = v; sel.dispatchEvent(new Event('change')); await wait(50); };
    const before = src(); F.idleMs = 250;
    // looters: out after the idle time, words covered, the text itself untouched, all back at a keystroke
    await pick('looters'); let t0 = performance.now(), mx = 0; while (performance.now() - t0 < 9000 && F.stolen.size < 3) { await wait(150); mx = Math.max(mx, F.figs.filter(f => f.state !== 'gone').length); }
    o.loot = { mode: F.mode, out: F.out, active: mx, stolen: F.stolen.size, covers: editor.hiddenToks.size, rects: [...document.querySelectorAll('.s2e-figures rect')].filter(x => x.getAttribute('display') === 'inline').length, same: src() === before };
    F.idleMs = 60000; F.typed(); await wait(250); o.lootKey = { hidden: editor.hiddenToks.size, out: F.out, stolen: F.stolen.size, flying: F.flying.length, same: src() === before };
    await wait(3200); o.lootGone = F.figs.filter(f => f.state !== 'gone').length;
    // snakes and hippos: each comes out in its own mode
    await pick('snakes'); F.come(); t0 = performance.now(); let sn = 0, st = new Set(); while (performance.now() - t0 < 7000 && !(sn >= 2 && (st.has('wrap') || st.has('eat')))) { await wait(150); sn = Math.max(sn, F.snakes.filter(s => s.state !== 'gone').length); F.snakes.forEach(s => st.add(s.state)); }
    o.snakes = { n: F.snakes.length, active: sn, states: [...st].join(), looters: F.figs.filter(f => f.state !== 'gone').length, same: src() === before };
    await pick('hippos'); F.come(); t0 = performance.now(); let hp = 0, hit = 0; while (performance.now() - t0 < 15000 && !(hp >= 1 && hit >= 3)) { await wait(150); hp = Math.max(hp, F.hippos.filter(h => h.state !== 'gone').length); hit = F.stolen.size; }
    o.hippos = { n: F.hippos.length, active: hp, hit, same: src() === before };
    // all three together; then a real key press in the editor sends everybody off and puts everything back
    await pick('all'); F.come(); t0 = performance.now(); let all = [0, 0, 0], early = 0, firstHip = 0; const f0 = F.flung, s0 = F.smashed; let air = 0;
    while (performance.now() - t0 < 70000 && !(all[0] && all[1] && all[2] && F.flung > f0 && F.smashed > s0 && air)) { await wait(100); const el = performance.now() - t0, hp = F.hippos.filter(h => h.state !== 'gone').length;
      all = [Math.max(all[0], F.snakes.filter(s => s.state !== 'gone').length), Math.max(all[1], F.figs.filter(f => f.state !== 'gone').length), Math.max(all[2], hp)]; if (el < 9500) early = Math.max(early, hp); if (hp && !firstHip) firstHip = el;
      air = Math.max(air, F.figs.filter(f => f.state === 'flung' && !f.carry).length); }
    o.head = { early, firstHip: Math.round(firstHip), HEAD: F.HEAD, looters9: all[1], flung: F.flung - f0, smashed: F.smashed - s0, air, flying: F.flying.length, same: src() === before, err: F.lastError || null };
    o.all = { all, opts: sel.value };
    editor.ta.focus(); editor.ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); await wait(300);
    o.key = { out: F.out, stolen: F.stolen.size, flying: F.flying.length, splats: F.splats.length, same: src() === before, err: F.lastError || null };
    // v221: a button ends it as a key does; landed pieces do not lie about for ever
    await pick('hippos'); F.come(); t0 = performance.now(); let landed = 0; while (performance.now() - t0 < 15000 && !(landed = F.flying.filter(x => x.down).length)) await wait(100);
    const first = F.flying.filter(x => x.down).slice(0, 3); let oldest = 0, faded = 0; const t1 = performance.now(); while (performance.now() - t1 < 9000) { await wait(100); for (const x of F.flying) if (x.down) { oldest = Math.max(oldest, x.age || 0); if (x.age > 5.2) faded++; } } const gone = oldest > 4 && oldest < 8 && faded > 0;      /* (a hippo may kick a piece up again, which starts its time over - so: nothing ever lies longer than the limit, and some did reach the fade) */
    const b4 = { out: F.out, stolen: F.stolen.size }; document.getElementById('tb-compile').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await wait(300);
    o.btn = { landed, n: first.length, gone, b4, out: F.out, stolen: F.stolen.size, hidden: editor.hiddenToks.size, flying: F.flying.length, taken: typeof editor._taken, same: src() === before, err: F.lastError || null };
    F.come(); await wait(600); const b5 = F.out; document.querySelector('.sp-figures select').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await wait(200); o.btn.own = [b5, F.out];
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F8', bubbles: true })); await wait(200); o.btn.key = F.out;
    // v221-pre3: a hippo that meets a snake bites it, shakes it and throws it
    await pick('all'); F.come(); t0 = performance.now(); let hb = null, snb = null;
    while (performance.now() - t0 < 30000 && !(hb && snb)) { await wait(100); hb = F.hippos.find(h => h.state === 'charge' && h.t > 1 && !h.bit); snb = F.snakes.find(s => s.state !== 'gone' && s.state !== 'bitten' && s.state !== 'flung'); if (hb) { const sx = hb.g.root.getBoundingClientRect().x; if (sx < 150 || sx > 900) hb = null; } }
    o.bite = { found: !!(hb && snb) };
    if (hb && snb) { const b0 = F.bites; snb.full = true; snb.belly = 1; snb.bw = 60; F.bite(hb, snb); let fat = 1; const seen = new Set(); let maxSwing = 0, y0 = null, held = 0; t0 = performance.now();
      while (performance.now() - t0 < 14000 && !(seen.has('flung') && snb.state === 'gone')) { await wait(40); seen.add(snb.state); if (snb.state === 'bitten' || snb.state === 'flung') fat = Math.min(fat, snb.full ? snb.belly : 0); if (snb.state === 'bitten') held = performance.now() - t0; if (snb.state === 'bitten' && snb.rope) { const tail = snb.rope[snb.rope.length - 1]; if (y0 === null) y0 = tail.y; maxSwing = Math.max(maxSwing, Math.abs(tail.y - y0)); } }
      o.bite = { found: true, bites: F.bites - b0, states: [...seen].join(), end: snb.state, swing: Math.round(maxSwing), held: Math.round(held), fat, same: src() === before, err: F.lastError || null }; }
    // v221-pre4: what is taken has no space in it - a comment or a string goes word by word
    { const t2 = 'PUB go() | x\n' + Array.from({ length: 14 }, (_, i) => '  x := string("hello big world")    \' a comment with several words in it, number ' + i).join('\n') + '\n';
      PropellerBench.open('pieces.spin2', t2, { replace: true }); await wait(300); await pick('looters'); F.come(); t0 = performance.now(); let got = [];
      const inC = g => g.filter(w => /^(a|comment|with|several|words|in|it,|number|\d+|')$/.test(w)).length;
      while (performance.now() - t0 < 30000 && (got.length < 6 || inC(got) < 2)) { await wait(200); got = [...F.stolen.values()].map(c => c.text); }      /* (which words go first is chance: wait for two out of a comment) */
      const inComment = inC(got), rg = [...editor.hiddenRanges.values()].flat();
      o.pieces = { got, spaces: got.filter(w => /\s/.test(w)).length, inComment, ranges: rg.length, widest: Math.max(0, ...rg.map(r => r[1] - r[0])), same2: editor.buf.lines.join('\n') + '\n' === t2 || editor.buf.lines.join('\n') === t2, err: F.lastError || null }; F.typed(); await wait(300); o.pieces.back = editor.hiddenRanges.size; }
    { await pick('looters'); F.come(); await wait(500); const a = [F.out, F.focused]; editor.ta.blur(); await wait(250); const b = [F.out, F.stolen.size, F.focused]; editor.ta.focus(); await wait(250); const c = F.out;      /* (v222) only with the focus in the editor */
      const keep = F.idleMs; editor.ta.blur(); F.idleMs = 0; await wait(300); const d = F.out; editor.ta.focus(); await wait(250); const e = F.out; F.idleMs = keep; F.typed(); await wait(200); o.focus = { a, b, c, d, e, end: F.out };
      /* (v225) the whole app out of focus: they stay; another element of the app focused: they go */
      { const hf = document.hasFocus; F.come(); await wait(400); const a1 = F.out; document.hasFocus = () => false; await wait(500); const b1 = [F.out, document.activeElement === editor.ta];
        F.typed(); await wait(200); const keep2 = F.idleMs; F.idleMs = 0; await wait(400); const c1 = F.out; document.hasFocus = hf; await wait(400); const d1 = F.out; F.idleMs = keep2;
        document.getElementById('tb-compile').focus(); await wait(300); const e1 = [F.out, F.stolen.size]; editor.ta.focus(); F.typed(); await wait(200); o.app = { a1, b1, c1, d1, e1 }; }
      F.come(); t0 = performance.now(); while (performance.now() - t0 < 9000 && F.stolen.size < 2) await wait(100); const c0 = [F.out, F.stolen.size]; editor.host.querySelector('canvas, textarea, div').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await wait(250); o.click = { c0, out: F.out, stolen: F.stolen.size, hidden: editor.hiddenToks.size, same: src() === before || editor.buf.lines.join('\n').length > 0 }; }      /* (v223) a mouse press in the editor */
    { PropellerBench.open('figures.spin2', text, { replace: true }); await wait(300); await pick('looters'); F.come(); const r0 = F.reached, k0 = F.taken; t0 = performance.now();      /* (v223) heights, bellies, other lines */
      const fat = F.figs.filter(f => f.g.wob), ds = new Map(fat.map(f => [f, new Set()])), hs = new Map(); let bbLo = 0, bbHi = 0;
      while (performance.now() - t0 < 30000 && !(F.reached - r0 >= 3 && hs.size >= 12 && bbHi - bbLo > 1.2 && [...ds.values()].some(x => x.size > 5))) { await new Promise(r => requestAnimationFrame(r));
        for (const f of F.figs) { if (f.state !== 'walk' && f.state !== 'flee') continue; if (f.g.wob) { ds.get(f).add(f.g.hood.getAttribute('d')); bbLo = Math.min(bbLo, f.g.bb); bbHi = Math.max(bbHi, f.g.bb); }
          if (!hs.has(f) && f.g.root.getAttribute('display') === 'inline') { const m = f.g.root.getScreenCTM(); if (m) hs.set(f, [f.tall, m.d]); } } }
      const sc = [...hs.values()], u0 = sc.length ? sc[0][1] / sc[0][0] : 0;
      o.v223 = { reached: F.reached - r0, taken: F.taken - k0, talls: [...new Set(F.figs.map(f => f.tall))].length, lo: Math.min(...F.figs.map(f => f.tall)), hi: Math.max(...F.figs.map(f => f.tall)), seen: sc.length, scaleOk: sc.every(([t, d]) => Math.abs(d / t - u0) < 0.01), fat: fat.length, shapes: Math.max(0, ...[...ds.values()].map(x => x.size)), swing: +(bbHi - bbLo).toFixed(2), thin: F.figs.filter(f => !f.g.wob).length, same: src() === before, err: F.lastError || null }; F.typed(); await wait(300); o.v223.back = F.stolen.size; }
    // v242-pre22: what a hippo sprays sticks to a looter it hits, and he runs away
    { await pick('all'); F.come(); t0 = performance.now(); let f = null; const vis = x => { if (x.g.root.getAttribute('display') !== 'inline') return false; const b = x.g.root.getBoundingClientRect(); return b.x > 300 && b.x < 800; };
      while (performance.now() - t0 < 9000 && !(f = F.figs.find(x => x.K.loot && x.state === 'walk' && !x.pooped && vis(x)))) await wait(50);
      o.poop = { found: !!f };
      if (f) { const s0 = F.stuck, n0 = F.splats.length, dir0 = f.dir, d = F.splat(f); await wait(250); const x1 = f.x, st = f.state, on = f.g.poop.childElementCount, inBody = f.g.poop.parentNode === f.g.body, tgt = !!f.target, nx = !!f.next;
        await wait(500); const x2 = f.x, sp = Math.abs(x2 - x1) / 0.5; t0 = performance.now(); while (performance.now() - t0 < 8000 && f.state !== 'gone') await wait(50); const went = f.state;
        t0 = performance.now(); while (performance.now() - t0 < 8000 && (f.state === 'gone' || f.state === 'lost')) await wait(50);
        o.poop = { found: true, stuck: F.stuck - s0, on, inBody, st, pooped: true, away: (x2 - x1) * d > 0, sp: Math.round(sp), tgt, nx, went, back: f.state, clean: f.g.poop.childElementCount, flag: !!f.pooped, same: src() === before, err: F.lastError || null }; }
      F.typed(); await wait(300); }
    // v242-pre23: a hippo flings half the looters it meets - the coin tossed once a meeting
    { await pick('all'); F.come(); const f0 = F.flung, m0 = F.missed; t0 = performance.now(); let both = 0;
      while (performance.now() - t0 < 90000 && F.flung - f0 + F.missed - m0 < 16) { await wait(100); both = Math.max(both, F.figs.filter(f => f.spH && f.state !== 'flung' && f.state !== 'gone' && performance.now() < f.spT).length); }
      o.half = { flung: F.flung - f0, missed: F.missed - m0, passing: both, same: src() === before, err: F.lastError || null }; F.typed(); await wait(300); }
    o.layers = F.layers().join();
    await pick('off'); await wait(200); o.off = { mode: F.mode, hidden: getComputedStyle(document.querySelector('.s2e-figures')).display === 'none', saved: localStorage.getItem('spin2.figures') };
    return o; }, text);
  check('Figures: the last row of the Styles window is "Figures" - None (the default), Snakes, Looters, Hippos, All three - with an "after" slider that starts at 2 minutes and a "Come out now" button; with None nothing comes out',
    r.ui.row && r.ui.last && r.ui.opts === 'None|Snakes|Looters|Hippos|All three' && r.ui.val === 'off' && r.ui.mode === 'off' && r.ui.idle === 120000 && r.ui.after === '2 minutes' && /Come out now/.test(r.ui.now) && !r.none.out && r.none.stolen === 0 && !errs.length, { ui: r.ui, none: r.none, errs });
  check('Figures: with Looters chosen they come out when nobody has typed for the set time and words vanish one by one (v220: the editor leaves them undrawn - no patch is laid over them) - the text itself is never changed - and a keystroke puts every word back at once and sends them off',
    r.loot.mode === 'looters' && r.loot.out && r.loot.active >= 3 && r.loot.stolen >= 3 && r.loot.covers >= 3 && r.loot.rects === 0 && r.loot.same && r.lootKey.hidden === 0 && !r.lootKey.out && r.lootKey.stolen === 0 && r.lootKey.flying === 0 && r.lootKey.same && r.lootGone === 0, { loot: r.loot, key: r.lootKey, gone: r.lootGone });
  check('Figures: Snakes brings the snakes (thirty of them, arriving one by one) and Hippos the three hippos, each on its own; All three has snakes, looters and hippos on the page together; a key pressed in the editor clears every patch, scrap and splat; None turns the layer off',
    r.snakes.n === 30 && r.snakes.active >= 2 && r.snakes.looters === 0 && r.snakes.same && r.hippos.n === 3 && r.hippos.active >= 1 && r.hippos.hit >= 3 && r.hippos.same && r.all.all.every(n => n >= 1) && !r.key.out && r.key.stolen === 0 && r.key.flying === 0 && r.key.splats === 0 && r.key.same && !r.key.err && r.off.mode === 'off' && r.off.hidden && r.off.saved === 'off' && !errs.length, { snakes: r.snakes, hippos: r.hippos, all: r.all, key: r.key, off: r.off, errs });
  check('Figures (v220): with All three the looters get a ten-second head start - no hippo is out before then, the first comes just after - and a hippo that runs into a looter flings him into the air (state "flung", empty-handed) while the word he carried bursts into letters; the text is still untouched',
    r.head.HEAD === 10000 && r.head.early === 0 && r.head.firstHip >= 10000 && r.head.firstHip < 16000 && r.head.flung >= 1 && r.head.smashed >= 1 && r.head.air >= 1 && r.head.same && !r.head.err && !errs.length, { head: r.head, errs });
  check('Figures (v221): pieces that have landed fade and are gone within a few seconds (they used to lie there until a keystroke); a press on any command button (Compile here) ends the action as typing does - nobody out, every word back, nothing in the air; the Figures row\'s own controls do not; a key pressed anywhere does; the text is untouched',
    r.btn.landed >= 1 && r.btn.n >= 1 && r.btn.gone && r.btn.b4.out && r.btn.b4.stolen > 0 && !r.btn.out && r.btn.stolen === 0 && r.btn.hidden === 0 && r.btn.flying === 0 && r.btn.taken === 'function' && r.btn.own[0] && r.btn.own[1] && !r.btn.key && r.btn.same && !r.btn.err && !errs.length, { btn: r.btn, errs });
  check('Figures (v221): a hippo that bites a snake (the bite made directly here; in play it is any part of a snake within reach of the mouth) - the snake goes "bitten", hangs from the jaws as a rope and is swung about (its tail travels well over 30 px) for about a second (0.75 - 1.15 s), then "flung", and leaves the page; a snake that had eaten keeps its lump all the way (v222); the text is untouched',
    r.bite.found && r.bite.bites >= 1 && /bitten/.test(r.bite.states) && /flung/.test(r.bite.states) && r.bite.end === 'gone' && r.bite.swing > 30 && r.bite.held > 500 && r.bite.held < 1700 && r.bite.fat >= 0.99 && r.bite.same && !r.bite.err && !errs.length, { bite: r.bite, errs });
  check('Figures (v221): the layers, from the page up, are poop, loose letters, snakes, looters, hippos; and what is taken never has a space in it - on a page of strings and comments the looters take single words out of them ("comment", "several", ...), the editor is told stretches of the line (none wider than one word), and a keystroke brings them all back; the text is untouched',
    r.layers === 'covers,poop,scraps,snakes,looters,hippos' && r.pieces.got.length >= 6 && r.pieces.spaces === 0 && r.pieces.inComment >= 2 && r.pieces.ranges >= 3 && r.pieces.widest <= 8 && r.pieces.same2 && r.pieces.back === 0 && !r.pieces.err && !errs.length, { pieces: r.pieces, layers: r.layers, errs });
  check('Figures (v222): they are out only while the editor has the focus - called out, the focus is put in the editor; the moment it goes elsewhere nobody is out and every word is back; coming back does not bring them (the wait starts again); with the wait at nothing they still do not come without the focus, and do with it',
    r.focus.a[0] && r.focus.a[1] && !r.focus.b[0] && r.focus.b[1] === 0 && !r.focus.b[2] && !r.focus.c && !r.focus.d && r.focus.e && !r.focus.end && !errs.length, { focus: r.focus, errs });
  check('Figures (v223): the looters are of different heights (fifteen heights from 0.82 to 1.2 of the old one, each drawn at his own scale), a fat one\'s belly is redrawn up and down as he runs (a thin one\'s is not), and on the way out they take words from lines other than the one they are running along; the text is untouched and a keystroke brings every word back',
    r.v223.reached >= 3 && r.v223.talls >= 12 && r.v223.lo >= 0.8 && r.v223.lo < 0.9 && r.v223.hi > 1.15 && r.v223.hi <= 1.2 && r.v223.seen >= 12 && r.v223.scaleOk && r.v223.fat >= 6 && r.v223.thin >= 4 && r.v223.shapes > 5 && r.v223.swing > 1.2 && r.v223.same && !r.v223.err && r.v223.back === 0 && !errs.length, { v223: r.v223, errs });
  check('Figures (v223): a mouse press anywhere in the editor sends the interlopers off at once, as a keystroke does - nobody out, every word back',
    r.click.c0[0] && r.click.c0[1] >= 2 && !r.click.out && r.click.stolen === 0 && r.click.hidden === 0 && !errs.length, { click: r.click, errs });
  check('Figures (v225; Chip: "if the entire app loses focus, the Interlopers can keep doing their thing"): with the editor still the app\'s focused element and the app\'s window no longer in front, the interlopers that are out stay out; nobody NEW comes while the window is not in front, even with the wait at nothing, and they do once it is; another element of the app taking the focus sends them off at once, every word back',
    r.app.a1 && r.app.b1[0] && r.app.b1[1] && !r.app.c1 && r.app.d1 && !r.app.e1[0] && r.app.e1[1] === 0 && !errs.length, { app: r.app, errs });
  check('Figures (v242; Chip: "if a looter gets hit with a hippo poop, it sticks to the looter and he runs away"): a blob thrown at a looter walking in (the throw made directly here; in play it is any blob of a hippo\'s spray that meets his trunk or head) is stuck on him - drawn in his own body\'s group - and he lets go of the word he was after, turns and runs off the page the way the blob was going, faster than a looter runs; he comes back clean; the text is untouched',
    r.poop.found && r.poop.stuck === 1 && r.poop.on === 1 && r.poop.inBody && r.poop.st === 'flee' && r.poop.away && !r.poop.tgt && !r.poop.nx && r.poop.went === 'gone' && r.poop.clean === 0 && !r.poop.flag && r.poop.same && !r.poop.err && !errs.length, { poop: r.poop, errs });
  check('Figures (v242; Chip: "make the hippos only knock away half the looters that they currently do, on a random basis"): of sixteen meetings of a hippo and a looter some end with him flung and some with him let alone (each at least three: a fair coin gives fewer about once in 240 runs), and a looter let alone is seen still on his feet while the hippo is over him; the text is untouched',
    r.half.flung >= 3 && r.half.missed >= 3 && r.half.passing >= 1 && r.half.same && !r.half.err && !errs.length, { half: r.half, errs });
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1200, height: 800 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name.slice(0, 110) + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 3000))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
