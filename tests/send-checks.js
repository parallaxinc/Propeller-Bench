// (v246) A PROGRAM SENT FROM ANOTHER EDITOR: the helper's command line  bench send FILE --run  puts a file on the disk,
// with the object it uses, into the open Bench page, compiles it there and starts it (PropellerBench.send, src/ailink.js).
// Called at the end of helper-checks.js (the same ports: the two must not run side by side); alone: node tests/send-checks.js
const path = require('path'), fs = require('fs'), os = require('os'), { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..'), HELPER = process.env.BENCH_HELPER || path.join(ROOT, 'tools', 'bench-mcp.js');
const TOP = 'CON _clkfreq = 20_000_000\nOBJ\n  kid : "sendkid"\nPUB go()\n  repeat\n    kid.flip()\n    waitms(1)\n';
const KID = 'PUB flip()\n  pintoggle(8)\n';
const P1 = 'CON _clkmode = xtal1 + pll16x\n    _xinfreq = 5_000_000\nPUB go\n  dira[16]~~\n  repeat\n    !outa[16]\n    waitcnt(clkfreq / 1000 + cnt)\n';
const send = args => new Promise(res => { const p = spawn(process.execPath, [HELPER, 'send', ...args], { stdio: ['ignore', 'pipe', 'pipe'] }); let o = '', e = '';
  p.stdout.on('data', d => o += d); p.stderr.on('data', d => e += d); p.on('close', code => { let j = null; try { j = JSON.parse(o); } catch {} res({ code, j, o: o.slice(0, 600), e: e.slice(-300) }); }); });
module.exports = async function sendChecks(ctx, DIST, check) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'send-'));
  const LOG = path.join(os.tmpdir(), 'send-helper-log-' + process.pid + '.txt'); process.env.BENCH_LOG = LOG; const logTail = () => { try { return fs.readFileSync(LOG, 'utf8').split('\n').slice(-14); } catch { return []; } };      // (the helpers' own lines: for a failure)
  fs.writeFileSync(path.join(dir, 'sendtop.spin2'), TOP); fs.writeFileSync(path.join(dir, 'sendkid.spin2'), KID); fs.writeFileSync(path.join(dir, 'sendp1.spin'), P1);
  fs.writeFileSync(path.join(dir, 'sendbad.spin2'), TOP.replace('waitms(1)', 'waitms(1'));
  const none = await send([path.join(dir, 'sendtop.spin2'), '--wait', '1']);
  check('send: with no Bench page listening it says how to get one and ends with code 1', none.code === 1 && none.j && /AI Access/.test(none.j.error || ''), none);
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && window.spin2ailink);
  await pg.evaluate(() => spin2ailink.set(true));
  const a = await send([path.join(dir, 'sendtop.spin2'), '--run', '--from', 'Spin Tools']);
  await pg.waitForFunction(() => window.spin2vp2.active, null, { timeout: 15000 }).catch(() => {});
  const pa = await pg.evaluate(() => ({ top: spin2project.top && spin2project.top.name, text: spin2project.top && spin2project.top.buf.text.slice(0, 40), tabs: spin2project.docs.map(d => d.name), active: !!spin2vp2.active, chip: document.body.dataset.chip, files: document.getElementById('bp-msgs').textContent.slice(-120) }));
  check('send: a P2 program with its object goes into the page as the top file (the object given to the compiler, not opened as a tab), compiles and starts on the Virtual P2',
    a.code === 0 && a.j && a.j.sent === 'sendtop.spin2' && a.j.files === 2 && a.j.compiled && a.j.run && a.j.run.restarted && pa.top === 'sendtop.spin2' && pa.active && !pa.tabs.includes('sendkid.spin2') && /sendkid/.test(pa.files), { a, pa });
  // the file changed on the disk and sent again: the tab has the new text; edited in the Bench and not saved, it is refused, then taken with --replace
  fs.writeFileSync(path.join(dir, 'sendtop.spin2'), TOP.replace('waitms(1)', 'waitms(2)'));
  const b = await send([path.join(dir, 'sendtop.spin2')]);
  const pb = await pg.evaluate(() => spin2project.top.buf.text.includes('waitms(2)'));
  await pg.evaluate(() => { const e = window.editor; e.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 0 }); e.insertText("' mine\n"); });
  const dirty = await pg.evaluate(() => spin2project.top.buf.dirty);
  fs.writeFileSync(path.join(dir, 'sendtop.spin2'), TOP.replace('waitms(1)', 'waitms(3)'));
  const c = await send([path.join(dir, 'sendtop.spin2')]), kept = await pg.evaluate(() => spin2project.top.buf.text.startsWith("' mine"));
  const d = await send([path.join(dir, 'sendtop.spin2'), '--replace']), now = await pg.evaluate(() => spin2project.top.buf.text.includes('waitms(3)') && !spin2project.top.buf.text.startsWith("' mine"));
  check('send: sent again after a change on the disk the tab has the new text (compile only: no run); a tab edited in the Bench and not saved is refused and kept, and taken with --replace',
    b.code === 0 && b.j.compiled && !b.j.run && pb && dirty && c.code === 1 && /not saved/.test((c.j || {}).error || '') && kept && d.code === 0 && now, { b: b.j, pb, dirty, c: c.j, kept, d: d.j, now });
  const bad = await send([path.join(dir, 'sendbad.spin2'), '--run']);
  check('send: a program that does not compile comes back with the compiler\'s message and code 1, and is not started', bad.code === 1 && bad.j && bad.j.compiled === false && !bad.j.run && /sendbad\.spin2|line/i.test(JSON.stringify(bad.j.compile)), bad);
  const p1 = await send([path.join(dir, 'sendp1.spin'), '--run']);
  await pg.waitForFunction(() => document.body.dataset.chip === 'p1' && window.spin2vp2.active, null, { timeout: 15000 }).catch(() => {});
  const pp = await pg.evaluate(() => ({ chip: document.body.dataset.chip, top: spin2project.top.name, active: !!spin2vp2.active }));
  check('send: a .spin file turns the page to the P1 and starts on the Virtual P1', p1.code === 0 && p1.j.chip === 'p1' && p1.j.compiled && pp.chip === 'p1' && pp.top === 'sendp1.spin' && pp.active, { p1: p1.j, pp, e: p1.e });
  // with a helper already linked (bench link) a send is handed to it: no wait for the page to dial
  const L = spawn(process.execPath, [HELPER, 'link'], { stdio: 'ignore' });
  await pg.waitForFunction(() => spin2ailink.linked.length > 0, null, { timeout: 15000 }).catch(() => {});
  const t0 = Date.now(), q = await send([path.join(dir, 'sendtop.spin2'), '--run', '--replace']), ms = Date.now() - t0; L.kill();
  await pg.waitForFunction(() => document.body.dataset.chip === 'p2' && window.spin2vp2.active, null, { timeout: 15000 }).catch(() => {});
  const pq = await pg.evaluate(() => ({ chip: document.body.dataset.chip, top: spin2project.top.name, active: !!spin2vp2.active }));
  check('send: with a helper already linked to the page (bench link) the program is handed to it and arrives at once', q.code === 0 && q.j && q.j.compiled && q.j.run && pq.top === 'sendtop.spin2' && pq.active && ms < 3500, { q: q.j, pq, ms, e: q.e });
  // ── (v257-pre11, helper 19; Macca) BOTH WAYS: library folders, the page asking for a file it is missing, read / files / watch, --text, --link / unlink ──
  {
    const cli = args => new Promise(res => { const p = spawn(process.execPath, [HELPER, ...args], { stdio: ['ignore', 'pipe', 'pipe'] }); let o = '', e = '';
      p.stdout.on('data', d => o += d); p.stderr.on('data', d => e += d); p.on('close', code => { let j = null; try { j = JSON.parse(o); } catch {} res({ code, j, o: o.slice(0, 900), e: e.slice(-300) }); }); });
    const lib = fs.mkdtempSync(path.join(os.tmpdir(), 'sendlib-')), outd = fs.mkdtempSync(path.join(os.tmpdir(), 'sendout-'));
    fs.writeFileSync(path.join(lib, 'libkid.spin2'), 'PUB flip()\n  pintoggle(9)\n'); fs.writeFileSync(path.join(lib, 'libtwo.spin2'), 'PUB flop()\n  pintoggle(10)\n');
    fs.writeFileSync(path.join(dir, 'usesl.spin2'), TOP.replace('"sendkid"', '"libkid"'));
    const nolib = await cli(['send', path.join(dir, 'usesl.spin2'), '--replace']);
    const wl = await cli(['send', path.join(dir, 'usesl.spin2'), '--replace', '--lib', lib]);
    check('send --lib FOLDER: an object that is not in the program\'s folder is found in the library folder and goes with it (without --lib it is missing and the compile fails)',
      nolib.code === 1 && nolib.j && nolib.j.compiled === false && wl.code === 0 && wl.j && wl.j.compiled && wl.j.files === 2, { nolib: nolib.j, wl: wl.j, e: wl.e });
    const bt = await cli(['send', path.join(dir, 'sendbad.spin2'), '--text']);
    check('--text: the result is plain lines - the compiler\'s file:line: error line and "did not compile" - and not JSON', bt.code === 1 && !bt.j && /sendbad\.spin2:\d+: error/.test(bt.o) && /did not compile/.test(bt.o), bt);
    // send --link leaves a link running: the page links to it, and it gives the page a file it is missing (an OBJ added IN the Bench)
    // (lane 10, 25 Dec 2026: FAILED BY CHANCE - 1 of 5 alone, "about half the time" in the whole runs - with linked: [] and the file
    // missing) THE WAIT WAS ANSWERED BY THE WRONG HELPER. The send's own helper is linked to the page as "Spin Tools" too, for the
    // moment it takes to hand the program over; then it ends, and the link it leaves behind is found by the page 0.4 s after the
    // first has gone (src/ailink.js). A wait for "a helper called Spin Tools is linked" could see the first, already ending - and
    // the test went on in the gap between the two, with no helper linked at all: nothing to list, nobody to give the file.
    // What is waited for now is THE LINK THAT WAS LEFT, by its own word: the line "link | a Bench page connected" in the helpers'
    // log (BENCH_LOG, above; only what is written from this send on), and then the page showing it. 120 s for the two together
    // (it had 15; the run's stall watch gives a unit 150 s between two checks).
    const logFrom = (() => { try { return fs.statSync(LOG).size; } catch { return 0; } })();
    const sl = await cli(['send', path.join(dir, 'usesl.spin2'), '--replace', '--link', '--lib', lib, '--from', 'Spin Tools']);
    const leftSays = () => { try { return /^\S+ \d+ link \| a Bench page connected/m.test(fs.readFileSync(LOG, 'utf8').slice(logFrom)); } catch { return false; } };      // (a line of that log: the time, the process, its command | what it says)
    const until = Date.now() + 120000; while (!leftSays() && Date.now() < until - 10000) await new Promise(r => setTimeout(r, 50));
    await pg.waitForFunction(() => spin2ailink.linked.some(l => l.client === 'Spin Tools'), null, { timeout: Math.max(10000, until - Date.now()) }).catch(() => {});
    const linked = await pg.evaluate(() => spin2ailink.linked.map(l => l.client));
    await pg.evaluate(() => { const e = window.editor; e.setText(e.text.replace('kid : "libkid"', 'kid : "libkid"\n  two : "libtwo"').replace('kid.flip()', 'kid.flip()\n    two.flop()')); });
    const cm = await pg.evaluate(() => PropellerBench.tool('compile', {}));
    check('send --link leaves bench link running (the page links to it), and that helper gives the page a file it is missing: an OBJ added in the Bench compiles from the --lib folder',
      sl.code === 0 && linked.includes('Spin Tools') && cm && cm.ok && !(cm.missing || []).length, { sl: sl.j, linked, cm, e: sl.e, socks: await pg.evaluate(() => spin2ailink.socks ? spin2ailink.socks() : null), log: logTail() });
    // back to the editor: read (the edit made in the page), files, and watch
    const t0 = Date.now(), rd = await cli(['read']), ms = Date.now() - t0, rj = await cli(['read', 'usesl.spin2', '--json']), ro = await cli(['read', '--out', path.join(outd, 'back.spin2')]), fl = await cli(['files']), ft = await cli(['files', '--text']), nf = await cli(['read', 'nosuch.spin2']);
    check('bench read gives the tab\'s text as it is now in the page - the edit made there - at once through the link (the text itself; --json the object; --out a file); bench files lists the tabs; a tab that is not open is an error',
      rd.code === 0 && /two : "libtwo"/.test(rd.o) && !rd.j && ms < 3500 && rj.j && rj.j.name === 'usesl.spin2' && rj.j.top === true && /libtwo/.test(rj.j.text) && /libtwo/.test(fs.readFileSync(path.join(outd, 'back.spin2'), 'utf8')) && ro.j && ro.j.written &&
      Array.isArray(fl.j) && fl.j.some(f => f.name === 'usesl.spin2' && f.top) && /usesl\.spin2  top/.test(ft.o) && nf.code === 1 && /not open/.test((nf.j || {}).error || ''), { rd: rd.o.slice(0, 200), ms, rj: rj.j, ro: ro.j, fl: fl.j, ft: ft.o, nf: nf.j });
    const W = spawn(process.execPath, [HELPER, 'watch', '--to', outd], { stdio: ['ignore', 'pipe', 'pipe'] }); let wo = ''; W.stdout.on('data', d => wo += d);
    await pg.waitForTimeout(1500);
    await pg.evaluate(() => { const e = window.editor; e.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 0 }); e.insertText("' watched\n"); });
    for (let i = 0; i < 40 && !/"event":"change"/.test(wo); i++) await pg.waitForTimeout(100);
    W.kill(); let wj = null; try { wj = JSON.parse(wo.split('\n').find(l => /"change"/.test(l))); } catch {}
    let wf = ''; try { wf = fs.readFileSync(path.join(outd, 'usesl.spin2'), 'utf8'); } catch {}
    check('bench watch tells a change made in the page a moment after it (a line of JSON: the file, top, unsaved) and, with --to FOLDER, writes the text there', !!wj && wj.file === 'usesl.spin2' && wj.unsaved === true && wj.text === undefined && /^' watched/.test(wf), { wo: wo.slice(0, 300), wf: wf.slice(0, 40) });
    const ul = await cli(['unlink']); await pg.waitForFunction(() => !spin2ailink.linked.length, null, { timeout: 8000 }).catch(() => {});
    const gone = await pg.evaluate(() => spin2ailink.linked.length), ul2 = await cli(['unlink']);
    check('bench unlink stops the link that was left running (the page shows no helper); with none running it says so', ul.j && ul.j.stopped === true && gone === 0 && ul2.j && ul2.j.stopped === false, { ul: ul.j, gone, ul2: ul2.j });
    fs.rmSync(lib, { recursive: true, force: true }); fs.rmSync(outd, { recursive: true, force: true });
  }
  // ── (v257-pre12, helper 20; RossH) THE BUILD COMMAND: bench link --dir FOLDER --build "COMMAND"; an add-on's Bench.build() ──
  {
    const BUILDER = "// BUILDER - asks for the person's build\naddon({\n  // == WHAT IT IS ==\n  about: { name: 'builder', describes: 'asks for a build', from: 'a test', use: 'a test' },\n  // == USES ==\n  uses: ['build'],\n  // == WINDOW ==\n  window: `<div id=\"o\">builder</div><script>window.WHO = 'builder'; Bench.size(240, 60);</script>`,\n});\n";
    const NOUSE = BUILDER.replace(/builder/g, 'nobuild').replace(/BUILDER/, 'NOBUILD').replace("uses: ['build']", "uses: ['results']");
    const tool = (n, a) => pg.evaluate(([n, a]) => PropellerBench.tool(n, a), [n, a]);
    const p1 = await tool('addon', { action: 'put', source: BUILDER }), p2 = await tool('addon', { action: 'put', source: NOUSE });
    await pg.evaluate(() => { const h = document.querySelector('#help-win'); if (h) h.hidden = true; document.querySelector('#vp2-addons').click(); }); await pg.waitForTimeout(500);
    const row = await pg.evaluate(() => { const e = [...document.querySelectorAll('#ao-list .ao-uses')].find(e => /uses build/.test(e.textContent)); return e ? e.title : ''; });
    await pg.evaluate(() => document.querySelector('#ao-list [data-tool="builder"]').click()); await pg.waitForTimeout(700);
    await pg.evaluate(() => document.querySelector('#ao-list [data-tool="nobuild"]').click()); await pg.waitForTimeout(1200);
    const frameOf = async who => { for (const f of pg.frames()) { if (f === pg.mainFrame()) continue; try { if ((await f.evaluate(() => window.WHO)) === who) return f; } catch (e) {} } return null; };
    const F = await frameOf('builder'), N = await frameOf('nobuild');
    const none = F ? await F.evaluate(() => Bench.build()) : null, st0 = F ? await F.evaluate(() => Bench.build.state()) : null;
    fs.writeFileSync(path.join(dir, 'mk.js'), "require('fs').writeFileSync('made.txt', 'built in ' + process.cwd()); console.log('compiling main'); console.error('1 warning'); process.exit(+process.argv[2] || 0);");
    const link = code => spawn(process.execPath, [HELPER, 'link', '--dir', dir, '--build', 'node mk.js ' + code], { stdio: 'ignore' });
    let K = link(0); await pg.waitForFunction(() => spin2ailink.buildState().ready, null, { timeout: 15000 }).catch(() => {});
    const st = F ? await F.evaluate(() => Bench.build.state()) : null, ok = F ? await F.evaluate(() => Bench.build({ command: 'echo not this' })) : null, refused = N ? await N.evaluate(() => Bench.build()) : null;
    let made = ''; try { made = fs.readFileSync(path.join(dir, 'made.txt'), 'utf8'); } catch {}
    const said = await pg.evaluate(() => document.getElementById('bp-msgs').textContent.slice(-200));
    K.kill(); await pg.waitForFunction(() => !spin2ailink.buildState().ready, null, { timeout: 8000 }).catch(() => {});
    K = link(3); await pg.waitForFunction(() => spin2ailink.buildState().ready, null, { timeout: 15000 }).catch(() => {});
    const fail = F ? await F.evaluate(() => Bench.build()) : null; K.kill();
    check('the build command (bench link --dir FOLDER --build "COMMAND"): an add-on that states uses: [\'build\'] gets from Bench.build() the exit code and what the command printed - run in FOLDER, and only that command whatever the add-on passes; ' +
      'a failing build gives its code; with no helper it says how to get one; an add-on that does not state build is refused; the Add-ons window says what build is',
      p1.ok && p2.ok && /build command you gave the helper/.test(row) && !!F && !!N && none && /no helper is linked|not ticked|no build command/.test(none.error || '') && st0 && st0.ready === false &&
      st && st.ready && st.command === 'node mk.js 0' && ok && ok.code === 0 && /compiling main/.test(ok.output) && /1 warning/.test(ok.output) && !/not this/.test(ok.output) && ok.command === 'node mk.js 0' && made === 'built in ' + fs.realpathSync(dir) &&
      refused && /does not state that it uses "build"/.test(refused.error || '') && fail && fail.code === 3,
      { p1, p2, row, F: !!F, N: !!N, none, st0, st, ok, made, refused, fail, said });
  }
  check('send: no page errors', errs.length === 0, errs);
  await pg.evaluate(() => spin2ailink.set(false)); await pg.close(); fs.rmSync(dir, { recursive: true, force: true }); delete process.env.BENCH_LOG; try { fs.unlinkSync(LOG); } catch {}
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1500, height: 950 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 3000))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
