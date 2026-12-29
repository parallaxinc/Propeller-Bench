// a9 (v98, Chip's item 0, the page side): what the Virtual P2's trace DRAWS against the run. The real page in a browser
// (Playwright, dist build): a program is run, paused, stepped by Clock, run on; at each stop
//   - the page's own lists (pin changes, DAC levels) are compared with a reference's, clock by clock over the window
//     and past "now";
//   - the trace canvas's pixels are read row by row and compared with the reference: logic rows (high / low / not
//     driven), DAC rows (the level's height), and a pin shown as OUT / pin / IN rows (the worker's columns).
// The reference: a second worker that loads the same image paused and takes one Clock step to the same clock.
//   node tests/audit/a9.js [dig] [dac]        (PW_CHANNEL=msedge on Windows; NODE_PATH = npm root -g)
const path = require('path');
const { chromium } = require('playwright');
const ROOT = process.env.SPIN2_ROOT || path.join(__dirname, '..', '..');
const DIST = 'file://' + path.join(ROOT, 'dist', 'p2-bench.html');

const PROGS = {
  dig: `CON _clkfreq = 200_000_000
DAT org
        dirh    #0 addpins 2
        wrpin   ##P_NCO_FREQ | P_OE, #4
        wxpin   #50, #4
        wypin   ##$1000_0000, #4
        dirh    #4
.l      outnot  #0
        waitx   #37
        outnot  #1
        waitx   #90
        add     n, #1
        test    n, #7 wz
 if_z   outnot  #2
        test    n, #15 wz
 if_z   dirnot  #3
        test    n, #3 wz
 if_z   outnot  #3
        jmp     #.l
n       long    0
`,
  dac: `CON _clkfreq = 200_000_000
DAT org
        dirh    #0
.l      mov     dv, n
        and     dv, #$FF
        shl     dv, #8
        or      dv, base
        wrpin   dv, #16
        dirh    #16
        outnot  #0
        waitx   #150
        add     n, #37
        test    n, #1 wz
 if_z   wrpin   dv, #17
 if_z   dirh    #17
        jmp     #.l
base    long    P_DAC_990R_3V
dv      long    0
n       long    0
`,
};

(async () => {
  const want = process.argv.slice(2).filter(a => PROGS[a]), names = want.length ? want : Object.keys(PROGS);
  const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(DIST); await page.waitForFunction(() => window.editor && window.styleSettings);
  await page.evaluate(() => localStorage.setItem('spin2.pinRows', '[1,4]'));                // (P1 and P4 as OUT / pin / IN rows)
  await page.reload(); await page.waitForFunction(() => window.editor && window.styleSettings);
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const wait = ms => page.waitForTimeout(ms);
  const stopped = async prevS => { for (let i = 0; i < 100; i++) { await wait(60); const s = await ev(() => spin2vp2.state && { r: spin2vp2.state.running, s: spin2vp2.state.seconds }); if (s && !s.r && (prevS === undefined || s.s !== prevS)) return s.s; } return null; };

  async function look(label) {
    await wait(300);                           // (the rows asked of the worker have come back and are drawn)
    const r = await ev(async () => {
      const st = spin2vp2.state, g = spin2vp2.traceView, freq = st.freq;
      const clocks = spin2vp2.paused && spin2vp2.paused.clock !== undefined ? spin2vp2.paused.clock : Math.round(st.seconds * freq);
      const b = await spin2build.ensureCompiled();
      const cv = document.getElementById('vp2-trace'), c2 = cv.getContext('2d');
      const W = g.w, x0 = g.x0, t0 = g.now - g.span, tx = x => t0 + (x - x0) / (W - x0 - 8) * g.span, cols = Math.max(1, Math.round(W - x0 - 8));
      // the reference
      const w = spin2vp2.newWorker(), ref = [], rdac = []; let refRows = null, refNow = 0;
      const spread = document.getElementById('vp2-spread').value;
      await new Promise(res => {
        let left = clocks, asked = false;
        const next = () => { if (left <= 0) { const ex = g.rows.map(r => r.p).filter(p => g.expanded.includes(p)); if (ex.length && !asked) { asked = true; w.postMessage({ type: 'pinRows', pins: ex, span: g.span, cols }); return; } return res(); } const n = Math.min(left, 10_000_000); left -= n; w.postMessage({ type: 'clock', n }); };
        w.onmessage = e => { const s = e.data; if (s.type === 'pinRows') { refRows = s; return res(); } if (s.type !== 'state') return;
          if (s.resendFrom != null) while (ref.length && ref[ref.length - 1].s >= s.resendFrom) ref.pop();
          for (const c of s.changes) ref.push(c); for (const d of s.dacChanges || []) rdac.push(d); refNow = s.seconds; next(); };
        w.postMessage({ type: 'load', run: 1, image: b.binary, paused: true, adcSpread: spread === 'off' ? null : spread, adcSeed: 1, ideal: document.getElementById('vp2-timing').value === 'ideal' });
        next();
      });
      w.terminate();
      const at = (L, p, t) => {                 // the pin at t: 'z' not driven, 1, 0; null: before what L has
        let lo = 0, hi = L.length; while (lo < hi) { const m = (lo + hi) >> 1; if (L[m].s <= t) lo = m + 1; else hi = m; }
        if (!lo) return null; const e = L[lo - 1], wd = p >> 5, bt = p & 31;
        return (((wd ? e.d1 : e.d0) >>> bt) & 1) ? (((wd ? e.o1 : e.o0) >>> bt) & 1) : 'z';
      };
      const byPin = new Map(), dacAt = (L, p, t) => { let m = byPin.get(L); if (!m) byPin.set(L, m = new Map()); let A = m.get(p); if (!A) m.set(p, A = L.filter(d => d[1] === p)); let lo = 0, hi = A.length; while (lo < hi) { const k = (lo + hi) >> 1; if (A[k][0] <= t) lo = k + 1; else hi = k; } return lo ? A[lo - 1][2] : undefined; };
      const out = { clocks, span: g.span, rows: [], nowOk: Math.abs(refNow - st.seconds) < 1e-12, issues: [] };
      const E = spin2vp2.events, D = spin2vp2.dacEvents, pins = g.rows.map(r => r.p);
      // the lists: every clock of the window, and whatever either side has past now
      { const c0 = Math.max(0, Math.ceil(t0 * freq)), c1 = Math.round(st.seconds * freq); let d = 0, first = null;
        for (let c = c0; c < c1 + 40; c++) for (const p of pins) { const a = at(ref, p, (c + 0.5) / freq), b2 = at(E, p, (c + 0.5) / freq); if (a === null || b2 === null) continue; if (a !== b2) { d++; if (!first) first = { p, c: c - c1, ref: a, page: b2 }; } }
        if (d) out.issues.push({ what: 'pin changes differ', d, first });
        const fp = E.filter(e => e.s > st.seconds + 1e-12).length, fr = ref.filter(e => e.s > st.seconds + 1e-12).length; out.future = [fp, fr];
        if (fp !== fr) out.issues.push({ what: 'changes past now', page: fp, ref: fr });
        const dp = [...new Set(rdac.concat(D).map(x => x[1]))]; let dd = 0, df = null;
        for (const p of dp) for (let c = c0; c < c1 + 40; c++) { const a = dacAt(rdac, p, (c + 0.5) / freq), b2 = dacAt(D, p, (c + 0.5) / freq); if (a === undefined || b2 === undefined) continue; if (a !== b2) { dd++; if (!df) df = { p, c: c - c1, ref: a, page: b2 }; } }
        if (dd) out.issues.push({ what: 'DAC levels differ', dd, first: df });
        const dfp = D.filter(e => e[0] > st.seconds + 1e-12).length, dfr = rdac.filter(e => e[0] > st.seconds + 1e-12).length;
        if (dfp !== dfr) out.issues.push({ what: 'DAC levels past now', page: dfp, ref: dfr });
      }
      // the windows: each one's view is of the chip's clock now (not an older report's), and says so
      { const pv = spin2pinstate.view(), xv = spin2xfr.view(), cv2 = spin2csc.view(), W3 = [['Smart pin', pv, '#ps-win'], ['Streamer', xv, '#xs-win'], ['Converter', cv2, '#cs-win']];
        out.wins = W3.map(([name, v, sel]) => { const el = document.querySelector(sel), stb = el && !el.hidden ? el.querySelector('.ps-state') : null; return { name, t: v ? v.t : null, now: v ? v.now : null, state: stb ? stb.textContent : null }; });
        for (const w3 of out.wins) if (w3.state !== null && (w3.t === null || Math.abs((w3.now ?? w3.t) - clocks) > 0 || !/exact|paused|synced/.test(w3.state))) out.issues.push({ what: 'a window is not at the chip\'s clock', ...w3, clocks }); }
      // the pixels
      const img = c2.getImageData(0, 0, cv.width, cv.height).data, px = (x, y) => { const k = (y * cv.width + x) * 4; return [img[k], img[k + 1], img[k + 2], img[k + 3]]; };
      const green = c => c[3] > 110 && c[1] > 150 && c[0] < 160 && c[1] > c[0] + 40, yellow = c => c[3] > 110 && c[0] > 140 && c[1] > 120 && c[0] > c[2] + 60, amber = c => c[3] > 110 && c[0] > 150 && c[1] > 90 && c[1] < 200 && c[2] < 110 && c[0] > c[1] + 30;   // (looser than the line's own colour: over a grid line it is blended)
      const near = (x, y, is) => { for (const yy of [Math.floor(y - 1), Math.floor(y), Math.ceil(y)]) if (is(px(x, yy))) return true; return false; };
      for (const row of g.rows) {
        const p = row.p, hgt = row.y1 - row.y0; let n = 0, bad = 0, first = null, kind = 'logic';
        const miss = (x, wantV, got) => { bad++; if (!first) first = { x, want: wantV, got, clk: Math.round(tx(x) * freq) - Math.round(st.seconds * freq) }; };
        if (g.expanded.includes(p)) {
          kind = 'rows'; const R = refRows && refRows.pins[p], P = g.rowsCache && g.rowsCache.pins && g.rowsCache.pins[p];
          if (!R || !P) { out.issues.push({ what: 'no rows', p, ref: !!R, page: !!P }); continue; }
          if (JSON.stringify(R) !== JSON.stringify(P) || Math.abs(refRows.to - g.rowsCache.to) > 1e-12 || Math.abs(refRows.from - g.rowsCache.from) > 1e-12) out.issues.push({ what: 'the rows the page holds are not the reference\'s', p, to: [g.rowsCache.to, refRows.to] });
          const nC = R.out[0].length, cx = j => x0 + ((refRows.from + (refRows.to - refRows.from) * (j + 0.5) / nC) - t0) / g.span * (W - x0 - 8);
          for (const [A, y0, hh, is] of [[R.out, row.y0 + 2, 14, yellow], [R.in, row.y0 + 60, 14, green]]) for (let j = 2; j < nC - 2; j++) {
            const a = A[0][j]; if (a === null) continue; let flat = true; for (let d = -2; d <= 2; d++) if (A[0][j + d] !== a || A[1][j + d] !== a) flat = false; if (!flat) continue;
            const x = Math.round(cx(j)); if (x < x0 + 2 || x > W - 10) continue;
            const hi = near(x, y0 + 1, is), lo = near(x, y0 + hh - 1, is), mid = near(x, y0 + hh / 2, is);
            const got = hi && !lo ? 1 : lo && !hi ? 0 : mid && !hi && !lo ? -1 : hi && lo ? 'both' : 'none';
            n++; if (got !== a) miss(x, a, got);
          }
        } else if (hgt === 46 && D.some(d => d[1] === p)) {
          kind = 'dac'; const yHi = row.y0 + 3, yLo = row.y1 - 4;
          for (let x = x0 + 3; x < W - 70; x++) {
            const a = dacAt(rdac, p, tx(x)); if (a === undefined || a === null || tx(x - 2) < 0) continue; let flat = true; for (let d = -2; d <= 2; d++) if (dacAt(rdac, p, tx(x + d)) !== a) flat = false; if (!flat) continue;
            const y = yLo - (a < 0 ? 0.5 : a / 255) * (yLo - yHi); let on = false, off = null;
            for (let yy = row.y0; yy < row.y1; yy++) if (amber(px(x, yy))) { if (Math.abs(yy + 0.5 - y) <= 2) on = true; else off = yy; }
            n++; if (!on || off !== null) miss(x, a, on ? 'also at y ' + off : 'not at its level');
          }
        } else if (hgt === 18) {
          const yHi = row.y0 + 3, yLo = row.y1 - 4, yMid = (yHi + yLo) / 2;
          for (let x = x0 + 3; x < W - 8; x++) {
            const a = at(ref, p, tx(x)); if (a === null || tx(x - 2) < 0) continue; let flat = true; for (let d = -2; d <= 2; d++) if (at(ref, p, Math.min(st.seconds, tx(x + d))) !== a) flat = false; if (!flat) continue;
            const s = px(x, Math.round(yMid)); if (s[3] > 40 && s[3] < 110 && s[1] > 180) continue;            // (a busy stretch's shading)
            const hi = near(x, yHi, green), lo = near(x, yLo, green), mid = near(x, yMid, green);
            const got = hi && !lo ? 1 : lo && !hi ? 0 : mid && !hi && !lo ? 'z' : hi && lo ? 'both' : 'none';
            n++; if (got !== a) miss(x, a, got);
          }
          // (the margin right of "now": nothing but the line's own end)
          for (let x = W - 6; x < W; x++) for (let yy = row.y0; yy < row.y1; yy++) if (green(px(x, yy))) { miss(x, 'nothing past now', 'drawn'); yy = row.y1; }
        } else kind = 'other';
        out.rows.push({ p, kind, n, bad, first });
      }
      return out;
    });
    const bad = r.rows.filter(x => x.bad);
    console.log(`  ${label.padEnd(26)} clock ${String(r.clocks).padStart(9)}  span ${(r.span * 1e6).toFixed(2).padStart(7)} µs  ` + r.rows.map(x => 'P' + x.p + (x.kind === 'logic' ? '' : ' ' + x.kind) + ':' + (x.bad ? x.bad + '/' : '') + x.n).join('  ') + `  past now ${r.future}` +
      (r.nowOk ? '' : '\n      the reference is not at the same time') + r.issues.map(i => '\n      DATA ' + JSON.stringify(i)).join('') + (bad.length ? '\n      PIXELS ' + JSON.stringify(bad.map(x => ({ p: x.p, ...x.first }))) : ''));
    return bad.length + r.issues.length;
  }

  let fails = 0;
  for (const name of names) {
    console.log(name);
    await ev(t => editor.setText(t), PROGS[name]);
    await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
    await ev(() => { spin2pinstate.open(name === 'dig' ? 4 : 16); spin2xfr.open(0); spin2csc.open(0); });
    await ev(() => spin2vp2.simulate());
    await wait(700); await ev(() => spin2vp2.runPause()); let s = await stopped();
    if (name === names[0]) console.log('  windows:', JSON.stringify(await ev(() => [spin2pinstate.view() && Object.keys(spin2pinstate.view()).slice(0, 12), spin2xfr.view() && Object.keys(spin2xfr.view()).slice(0, 12), spin2csc.view() && Object.keys(spin2csc.view()).slice(0, 12), [...document.querySelectorAll('.sc-win')].map(e => e.id)])));
    fails += await look('run, pause');
    await ev(() => spin2vp2.clock(777)); s = await stopped(s); fails += await look('Clock 777');
    await ev(() => spin2vp2.clock(5)); s = await stopped(s); fails += await look('Clock 5');
    await ev(() => spin2vp2.clock(3)); s = await stopped(s); fails += await look('Clock 3');
    await ev(() => spin2vp2.step('into')); s = await stopped(s); fails += await look('Step');
    await ev(() => spin2vp2.clock(3000)); s = await stopped(s);
    fails += await look('Clock 3000');
    await ev(() => spin2vp2.runPause()); await wait(400); await ev(() => spin2vp2.runPause()); s = await stopped(s); fails += await look('run on, pause');
    await ev(() => spin2vp2.clock(100000)); s = await stopped(s); fails += await look('Clock 100000');
    await ev(() => spin2vp2.stop());
  }
  console.log(errs.length ? 'page errors: ' + JSON.stringify(errs.slice(0, 5)) : 'no page errors');
  console.log(fails ? `${fails} differences` : 'all the same');
  await browser.close();
})();
