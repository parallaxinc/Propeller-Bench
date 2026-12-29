// v243-pre15 (Chip, 10 Dec 2026): (1) "can you have TWO programs that start in the editor, if nothing else is running?
// ... blink.spin and blink.spin2. These will give the user some simple starting point for both chips" - samples/start,
// his files. (2) "the P2 xoroshiro128** starts up in the same state every time. The boot ROM initializes it with thermal
// noise from an ADC" - the Virtual P2 a person runs starts its generator from fresh random bits each Run.
// A driven page keeps the old starter and the fixed start (the other units are written on them) unless it sets
// window.__newStart / window.__rndBoot, as this unit does. Called from run.js; also alone.
const path = require('path'), fs = require('fs');
const S1 = fs.readFileSync(path.join(__dirname, '..', 'samples', 'start', 'blink.spin'), 'latin1'), S2 = fs.readFileSync(path.join(__dirname, '..', 'samples', 'start', 'blink.spin2'), 'latin1');
module.exports = async function startChecks(ctx, DIST, check) {
  const open = async init => { const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message)); if (init) await pg.addInitScript(init);
    await pg.addInitScript(() => { try { if (!sessionStorage.getItem('startOnce')) { sessionStorage.setItem('startOnce', '1'); localStorage.removeItem('spin2.tabs'); } } catch {} });
    await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && spin2project.docs.length > 0); await pg.waitForTimeout(300); return { pg, errs }; };
  const nl = t => t.replace(/\r\n?/g, '\n');
  // the P2's first values on P0..P7 (the program writes GETRND to them every 100 ms)
  const run2 = async pg => { await pg.evaluate(() => spin2vp2.simulate());
    await pg.waitForFunction(() => { const v = new Set(); for (const e of spin2vp2.events) if (e.d0 & 0xFF) v.add(e.o0 & 0xFF); return v.size >= 4; }, null, { timeout: 60000 }).catch(() => {});
    const r = await pg.evaluate(() => { const v = []; for (const e of spin2vp2.events) if ((e.d0 & 0xFF) === 0xFF && v[v.length - 1] !== (e.o0 & 0xFF)) v.push(e.o0 & 0xFF); return v.slice(0, 4); });
    await pg.evaluate(() => spin2vp2.stop()); await pg.waitForTimeout(300); return r; };

  const A = await open(() => { window.__newStart = true; window.__rndBoot = true; });
  const st = await A.pg.evaluate(() => ({ docs: spin2project.docs.map(d => ({ name: d.name, starter: !!d.starter, text: d.buf.text, dirty: d.buf.dirty })), top: spin2project.top.name, act: spin2project.active.name, chip: PropellerBench.chip }));
  check('the two starters: with nothing kept from before, the editor opens with blink.spin2 (the top file, in front: the app is set for the P2) and blink.spin beside it - his two files as he wrote them, neither marked as changed',
    st.docs.length === 2 && st.docs[0].name === 'blink.spin2' && st.docs[1].name === 'blink.spin' && st.docs.every(d => d.starter && !d.dirty) && nl(st.docs[0].text) === nl(S2) && nl(st.docs[1].text) === nl(S1) && st.top === 'blink.spin2' && st.act === 'blink.spin2' && /p2/i.test(String(st.chip)), { ...st, docs: st.docs.map(d => [d.name, d.starter, d.dirty, d.text.length]) });
  const a1 = await run2(A.pg), a2 = await run2(A.pg);
  check('the P2\'s random generator starts from fresh noise: blink.spin2 run twice on the Virtual P2 puts different values on P0..P7 each time (it writes GETRND to them)',
    a1.length === 4 && a2.length === 4 && a1.join() !== a2.join(), { a1, a2 });
  // the P1 starter: made the top file, it runs on the Virtual P1 and drives P0..P7
  await A.pg.evaluate(() => { const d = spin2project.byName('blink.spin'); spin2project.setTop(d); spin2project.activate(d); }); await A.pg.waitForTimeout(300);
  await A.pg.evaluate(() => spin2vp2.simulate());
  await A.pg.waitForFunction(() => spin2vp2.state && (spin2vp2.state.dir[0] & 0xFF) === 0xFF && spin2vp2.events.length > 3, null, { timeout: 60000 }).catch(() => {});
  const p1 = await A.pg.evaluate(() => ({ chip: String(PropellerBench.chip), dir: spin2vp2.state && spin2vp2.state.dir[0] & 0xFF, n: spin2vp2.events.length, status: document.getElementById('vp2-status').textContent.slice(0, 80) }));
  await A.pg.evaluate(() => spin2vp2.stop());
  check('the P1 starter: blink.spin made the top file turns the app to the P1 and runs on the Virtual P1, P0..P7 driven and changing', /p1/i.test(p1.chip) && p1.dir === 0xFF && p1.n > 3, p1);
  // the first file opened takes the place of both starters
  const after = await A.pg.evaluate(() => { spin2project.openFile({ name: 'mine.spin2' }, new TextEncoder().encode('PUB go()\n  repeat\n'), {}); return spin2project.docs.map(d => d.name); });
  check('the first file a person opens takes the place of both starters (they were not touched): one tab, theirs', after.join() === 'mine.spin2', after);
  // (pre16; Chip: "The two blink programs didn't show up ... How can I make them appear?") File > Starter programs, any time
  const back = await A.pg.evaluate(() => { document.getElementById('tb-starters').click(); return { docs: spin2project.docs.map(d => d.name), top: spin2project.top.name, act: spin2project.active.name, mine: spin2project.byName('mine.spin2').buf.text.length }; });
  // (v262-pre5; Chip, 25 Dec 22:51, rule 11: "I agree with 1 through 7") the starters are OPENED: the person's program stays the top file - blink.spin2 was made the top file
  check('File > Starter programs opens both again beside what is open (the person\'s file stays, AND STAYS THE TOP FILE): blink.spin2 in front', back.docs.length === 3 && back.docs.includes('mine.spin2') && back.docs.includes('blink.spin') && back.top === 'mine.spin2' && back.act === 'blink.spin2' && back.mine > 0, back);
  // every file closed: an empty Untitled is left; the page opened again has the starters in its place
  const shut = await A.pg.evaluate(async () => { window.spin2NoUnloadPrompt = true; for (const d of spin2project.docs.slice()) { d.buf.markSaved && d.buf.markSaved(); } await spin2project.closeAll(); spin2project.persist(); return spin2project.docs.map(d => d.name + ':' + d.buf.text.length); });
  await A.pg.reload(); await A.pg.waitForFunction(() => window.PropellerBench && window.spin2project && spin2project.docs.length > 0); await A.pg.waitForTimeout(300);
  const again = await A.pg.evaluate(() => spin2project.docs.map(d => d.name));
  check('every file closed leaves one empty Untitled tab; the app opened again has the two starters in its place', shut.join() === 'Untitled.spin2:0' && again.join() === 'blink.spin2,blink.spin', { shut, again });
  // (pre17; Chip: "Maybe there should be buttons in the Getting Started guide to put these programs into the editor.")
  const g = await A.pg.evaluate(async () => { spin2project.openFile({ name: 'other.spin2' }, new TextEncoder().encode('PUB go()\n  repeat\n'), { asTop: true }); const n0 = spin2project.docs.map(d => d.name);
    spin2help.open(0); const b = document.querySelector('#gs-win .gs-page .gs-do'); if (!b) return { n0, none: true }; const label = b.textContent; b.click();
    return { n0, label, done: b.nextElementSibling.textContent.trim(), docs: spin2project.docs.map(d => d.name), act: spin2project.active.name, top: spin2project.top.name, firstShow: (document.querySelector('#gs-win .gs-page .gs-show') || {}).dataset && document.querySelector('#gs-win .gs-page .gs-show').dataset.sel }; });
  check('the guide\'s first step has a button, "Put them in the editor": pressed with the starters gone and another file open, both are there again, blink.spin2 the top file and in front, and the step says so', g && !g.none && g.n0.join() === 'other.spin2' && g.label === 'Put them in the editor' && /in the editor/.test(g.done) && g.docs.includes('blink.spin') && g.docs.includes('blink.spin2') && g.docs.includes('other.spin2') && g.act === 'blink.spin2' && g.top === 'blink.spin2', g);
  check('the starters: no page error', A.errs.length === 0, A.errs); await A.pg.close();

  // a driven page with neither switch: the one starter of before, and the generator from the same start each time
  const B = await open(null);
  const bs = await B.pg.evaluate(() => spin2project.docs.map(d => d.name));
  await B.pg.evaluate(t => spin2project.openFile({ name: 'r.spin2' }, new TextEncoder().encode(t), { asTop: true }), S2); await B.pg.waitForTimeout(300);
  const b1 = await run2(B.pg), b2 = await run2(B.pg);
  check('a page driven by a test program: one starter as before, and the generator starts the same every Run (the checks and an AI\'s private runs repeat exactly)', bs.join() === 'blink.spin2' && b1.length === 4 && b1.join() === b2.join() && B.errs.length === 0, { bs, b1, b2, errs: B.errs });
  await B.pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1200, height: 800 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2400))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
