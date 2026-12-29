// v219: the P1's monitors (Chip, 25 Nov 2026: "carry on with the monitors") - VGA and TV pictures made from the Virtual
// P1's PINS (src/p1mon.js, in the P1 worker), shown in the windows the P2's monitors use. tests/p1/p1vga.spin draws
// 640 x 480 colour bars on P16..P23 as the Demo Board wires them; p1ntsc.spin and p1pal.spin draw colour bars as
// composite video on P12..P14, each from one PASM cog feeding the video generator with WAITVID.
// Called from run.js; also alone.
const path = require('path'), fs = require('fs');
const src = n => fs.readFileSync(path.join(__dirname, 'p1', n + '.spin'), 'utf8');
module.exports = async function p1MonitorChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2 && window.PropellerBench);
  const e = (fn, arg) => pg.evaluate(fn, arg);
  await e(() => { try { localStorage.removeItem('spin2.monitorCrop'); localStorage.removeItem('spin2.monitorZoomChoice'); } catch {} });
  const open = (n) => e(([name, s]) => { spin2vp2.stop(); for (const x of document.querySelectorAll('.vp2-monwin .x')) x.click(); PropellerBench.open(name, s, { replace: true }); spin2project.setTop(spin2project.docs.find(d => d.name === name)); }, [n + '.spin', src(n)]);
  const run = () => e(() => document.getElementById('vp2-run').click());
  // the monitor window whose title matches: its size, its info line, the colours at the points asked for, and whether Crop is on
  const look = (re, pts) => e(([re, pts]) => { const w = [...document.querySelectorAll('.vp2-monwin')].find(w => new RegExp(re).test(w.querySelector('.mon-title').textContent)); if (!w) return null;
    const cv = w.querySelector('canvas'), g = cv.getContext('2d'), px = (pts || []).map(([x, y]) => x < cv.width && y < cv.height ? [...g.getImageData(x, y, 1, 1).data.slice(0, 3)] : null);
    return { title: w.querySelector('.mon-title').textContent, info: w.querySelector('.mon-info').textContent, w: cv.width, h: cv.height, px, crop: w.querySelector('.mon-crop').classList.contains('on'), frame: +(/frame (\d+)/.exec(w.querySelector('.mon-info').textContent) || [0, 0])[1] }; }, [re, pts]);
  const frame = (re, n = 1, ms = 120000) => pg.waitForFunction(([re, n]) => { const w = [...document.querySelectorAll('.vp2-monwin')].find(w => new RegExp(re).test(w.querySelector('.mon-title').textContent)); const m = w && /frame (\d+)/.exec(w.querySelector('.mon-info').textContent); return !!m && +m[1] >= n; }, [re, n], { timeout: ms }).then(() => true, () => false);
  const crop = re => e(re => { const w = [...document.querySelectorAll('.vp2-monwin')].find(w => new RegExp(re).test(w.querySelector('.mon-title').textContent)); w.querySelector('.mon-crop').click(); }, re);
  const eq = (a, b) => !!a && a.length === 3 && a.every((v, i) => v === b[i]);

  // ── VGA ──
  await open('p1vga');
  const btn = await e(() => { const b = document.getElementById('vp2-monitor'); return { shown: getComputedStyle(b).display !== 'none', title: b.title }; });
  await run();
  const gotV = await frame('^VGA monitor', 1);
  // a line runs from its H sync: sync 96, back porch 48, 640 pixels, front porch 16; a frame from its V sync: 2 + 33 lines, 480, 10
  const BX = k => 144 + 40 + 80 * k, WANT = [[255, 255, 255], [255, 255, 0], [0, 255, 255], [0, 255, 0], [255, 0, 255], [255, 0, 0], [0, 0, 255]];
  const v = await look('^VGA monitor', [...WANT.map((_, k) => [BX(k), 275]), [704, 275], [705, 275], [706, 275], [707, 275], [100, 275], [790, 275], [400, 20], [400, 520], [144, 35], [783, 514], [143, 35], [144, 34]]);
  check('P1 VGA monitor: for a .spin program Monitor... is in the Tools area; running p1vga.spin (one PASM cog, WAITVID at 25.16 MHz) a VGA monitor opens by itself on the cog\'s pin group as the Demo Board wires it (V P16, H P17, B P18 P19, G P20 P21, R P22 P23) and shows 800 x 525 - the whole frame, sync to sync, a column for each PLLA clock',
    btn.shown && /Demo Board/.test(btn.title) && gotV && v && /cog 1: V P16, H P17, B P18 P19, G P20 P21, R P22 P23, found by itself/.test(v.title) && v.w === 800 && v.h === 525, { btn, v });
  check('P1 VGA monitor, the picture: seven bars 80 pixels wide in exactly white, yellow, cyan, green, magenta, red, blue; the eighth in single pixels, black and white by turns (the dot clock\'s own resolution); black in the blanking; the picture\'s corners at (144, 35) and (783, 514)',
    v && WANT.every((c, k) => eq(v.px[k], c)) && eq(v.px[7], [0, 0, 0]) && eq(v.px[8], [255, 255, 255]) && eq(v.px[9], [0, 0, 0]) && eq(v.px[10], [255, 255, 255]) && [11, 12, 13, 14, 17, 18].every(i => eq(v.px[i], [0, 0, 0])) && eq(v.px[15], [255, 255, 255]) && eq(v.px[16], [255, 255, 255]), v && v.px);
  await crop('^VGA monitor'); await pg.waitForTimeout(80);
  const vc = await look('^VGA monitor', [[40, 240], [600, 240]]);
  check('P1 VGA monitor, Crop: only the picture is left - 640 x 480, white at its left, the single-pixel bar at its right',
    vc && vc.crop && vc.w === 640 && vc.h === 480 && eq(vc.px[0], [255, 255, 255]) && /640 × 480 of 800 × 525/.test(vc.info), vc);
  await crop('^VGA monitor');
  // the popup lists it; a monitor set up by hand on the same pins takes its place - here with red's and green's pins swapped
  const byTool = await e(() => spin2assistant._tool('live_p2', { action: 'open', window: 'monitor' })); await pg.waitForTimeout(100);
  const pop = await e(() => { if (!document.querySelector('.vp2-monpop')) document.getElementById('vp2-monitor').click(); const b = document.querySelector('.vp2-monpop'), o = { text: b.innerText.replace(/\s+/g, ' '), kinds: [...b.querySelectorAll('#mon-kind option')].map(o => o.value), pins: ['mon-v', 'mon-h', 'mon-b0', 'mon-b1', 'mon-g0', 'mon-g1', 'mon-r0', 'mon-r1'].map(id => +b.querySelector('#' + id).value) };
    b.querySelector('#mon-kind').value = 'p1comp'; b.querySelector('#mon-kind').onchange(); o.tv = ['mon-p0', 'mon-p1', 'mon-p2'].map(id => +b.querySelector('#' + id).value); o.tvShown = !b.querySelector('.mon-p1comp').hidden && b.querySelector('.mon-p1vga').hidden;
    b.querySelector('#mon-kind').value = 'p1vga'; b.querySelector('#mon-kind').onchange();
    b.querySelector('#mon-g0').value = 22; b.querySelector('#mon-g1').value = 23; b.querySelector('#mon-r0').value = 20; b.querySelector('#mon-r1').value = 21; b.querySelector('.add').click();
    o.after = b.querySelector('.mon-list').innerText.replace(/\s+/g, ' '); b.querySelector('.x').click(); return o; });
  const gotH = await frame('^VGA monitor  \\(V P16, H P17, B P18 P19, G P22 P23, R P20 P21\\)', 1);
  const vh = await look('^VGA monitor  \\(V P16', WANT.map((_, k) => [BX(k), 275]));
  const found = await e(() => spin2vp2.monitors.map(m => m.title + (m.auto ? ' [auto]' : '')));
  check('P1 monitors, by hand: Monitor... (opened by the assistant\'s live_p2 open \'monitor\') lists the found one, offers VGA (V 16, H 17, B 18 19, G 20 21, R 22 23 - the Demo Board\'s) and TV (pins 12 13 14) and none of the P2\'s kinds; a VGA monitor added with red\'s and green\'s pins swapped shows green where red was and red where green was (yellow stays yellow), and the one found by itself on those pins is gone from the list',
    byTool && byTool.open && /Found by themselves VGA monitor \(cog 1:/i.test(pop.text) && pop.kinds.join() === 'p1vga,p1comp,p1dac' && pop.pins.join() === '16,17,18,19,20,21,22,23' && pop.tv.join() === '12,13,14' && pop.tvShown && /G P22 P23, R P20 P21/.test(pop.after)
    && gotH && vh && eq(vh.px[0], [255, 255, 255]) && eq(vh.px[1], [255, 255, 0]) && eq(vh.px[3], [255, 0, 0]) && eq(vh.px[5], [0, 255, 0]) && eq(vh.px[2], [255, 0, 255]) && eq(vh.px[6], [0, 0, 255]) && found.length === 1 && !/auto/.test(found[0]), { byTool, pop, vh, found });
  // paused and on: the monitor keeps drawing; the assistant sees the picture
  await run(); await pg.waitForFunction(() => spin2vp2.state && !spin2vp2.state.running, null, { timeout: 20000 }).catch(() => {});
  const f0 = (await look('^VGA monitor  \\(V P16')).frame;
  await run();
  const gotB = await frame('^VGA monitor  \\(V P16', f0 + 1);
  const vb = await look('^VGA monitor  \\(V P16', WANT.map((_, k) => [BX(k), 275]));
  const pic = await e(() => spin2assistant._tool('live_p2', { action: 'picture', window: 'VGA monitor', cols: 20 }));
  check('P1 VGA monitor after Pause and Run: frames keep coming and the picture is the same; the assistant\'s live_p2 picture reads the monitor window (800 x 525, most of it lit, eight or more colours)',
    gotB && vb && vb.w === 800 && vb.h === 525 && eq(vb.px[1], [255, 255, 0]) && eq(vb.px[6], [0, 0, 255]) && pic && pic.pictures && pic.pictures[0].width === 800 && pic.pictures[0].height === 525 && pic.pictures[0].lit > 0.5 && pic.pictures[0].colours >= 8, { f0, vb, pic: pic && (pic.error || pic.pictures.map(p => [p.window, p.width, p.height, p.lit, p.colours])) });
  await e(() => { spin2vp2.stop(); spin2vp2.setMonitor(null); });

  // ── composite: NTSC, then PAL ──
  // a colour by what it is, not to the digit: the DAC has eight levels and the colour is a square wave on them
  const hue = { white: c => c.every(x => x > 235), yellow: c => c[0] > 150 && c[1] > 150 && c[2] < c[1] - 80, cyan: c => c[1] > 130 && c[2] > 150 && c[0] < c[2] - 80, green: c => c[1] > c[0] + 70 && c[1] > c[2] + 70,
    magenta: c => c[0] > c[1] + 70 && c[2] > c[1] + 70, red: c => c[0] > c[1] + 70 && c[0] > c[2] + 70, blue: c => c[2] > c[0] + 70 && c[2] > c[1] + 70, black: c => c.every(x => x < 16) }, NAMES = Object.keys(hue);
  const bars = px => !!px && NAMES.every((n, k) => px[k] && hue[n](px[k]));
  await open('p1ntsc'); await run();
  const gotN = await frame('^NTSC monitor', 1);
  // 4 x the subcarrier a column: a line is 910; the bars start 67 half-cycles after the sync's edge and are 47 wide
  const NX = k => Math.round((67 + 23.5 + 47 * k) * 2);
  const n = await look('^NTSC monitor', [...NAMES.map((_, k) => [NX(k), 300]), ...NAMES.map((_, k) => [NX(k), 301]), [60, 300], [NX(0), 10]]);
  check('P1 TV monitor, NTSC: running p1ntsc.spin (composite on the Demo Board\'s P12..P14, PLLA 16 x 3.579545 MHz) an NTSC monitor opens by itself on the three baseband pins and shows 910 x 516 (262 lines, each drawn twice) with the bars white, yellow, cyan, green, magenta, red, blue, black - the hues decoded against the line\'s burst, as a TV does; black in the blanking',
    gotN && n && /^NTSC monitor  \(cog 1: P12 P13 P14, composite, found by itself\)/.test(n.title) && n.w === 910 && n.h >= 510 && n.h <= 524 && bars(n.px.slice(0, 8)) && bars(n.px.slice(8, 16)) && hue.black(n.px[16]) && hue.black(n.px[17]), n);
  await crop('^NTSC monitor'); await pg.waitForTimeout(80);
  const nc = await look('^NTSC monitor', [[20, 240]]);
  check('P1 TV monitor, Crop: the standard\'s active picture - 754 x 480 for NTSC - with the white bar at its left', nc && nc.crop && nc.w === 754 && nc.h === 480 && hue.white(nc.px[0]), nc);
  await crop('^NTSC monitor');
  await open('p1pal'); await run();
  const gotP = await frame('^PAL monitor', 1);
  const PX = k => Math.round((332 + 416 + 230 + 460 * k) / 4);
  const p = await look('^PAL monitor', [...NAMES.map((_, k) => [PX(k), 300]), ...NAMES.map((_, k) => [PX(k), 302])]);
  check('P1 TV monitor, PAL: running p1pal.spin (PLLA 16 x 4.43361875 MHz, the burst swinging line by line and V turned over on every other line) the monitor says PAL and shows 1135 columns x 2 x 308 lines with the same eight bars on lines of both kinds',
    gotP && p && /^PAL monitor  \(cog 1: P12 P13 P14, composite, found by itself\)/.test(p.title) && p.w === 1135 && p.h >= 610 && p.h <= 624 && bars(p.px.slice(0, 8)) && bars(p.px.slice(8, 16)), p);
  // (v224) a TV signal the program makes itself on a 4-bit DAC: tests/p1/p1dac.spin - two cogs in VGA mode taking turns
  // every 16 pixels on P0..P3, a 160 x 96 bitmap in 16 colours, each colour four samples a subcarrier cycle
  await open('p1dac'); await run();
  const gotD = await frame('^NTSC monitor', 1);
  const DAC16 = [[0,0,0],[1,1,1],[.75,.75,.75],[.4,.4,.4],[.75,.75,0],[0,.75,.75],[0,.75,0],[.75,0,.75],[.75,0,0],[0,0,.75],[.9,.5,.1],[.9,.5,.6],[.45,.3,.1],[.4,.6,.9],[.1,.4,.1],[.45,.2,.6]].map(c => c.map(v => Math.round(v * 255)));
  const d = await look('^NTSC monitor', DAC16.map((_, i) => [214 + 40 * i, 144]).concat([[100, 144], [214, 20]]));
  const near = (c, w) => !!c && c.every((v, k) => Math.abs(v - w[k]) <= 34);
  await e(() => PropellerBench.tool('live_p2', { action: 'open', window: 'monitor' })); await pg.waitForTimeout(150);
  const byHand = await e(() => { const ok = !!document.querySelector('#mon-kind option[value="p1dac"]') && document.querySelectorAll('.mon-p1dac').length === 2; const x = document.querySelector('.vp2-monpop .x'); if (x) x.click(); return ok; });
  check('P1 TV on a 4-bit DAC (v224): running p1dac.spin (two cogs in VGA mode taking turns on P0..P3, the PLL at 32 x the subcarrier) an NTSC monitor opens by itself - told from the signal, not from VCFG - and no VGA monitor does; it is 912 columns wide and shows the picture\'s sixteen bars each in its own colour (black, white, two greys, yellow, cyan, green, magenta, red, blue, orange, pink, brown, light blue, dark green, purple), black in the border; Monitor... offers "TV: composite on four pins" to set one by hand',
    gotD && d && /^NTSC monitor  \(cogs 1 and 2: P0 P1 P2 P3, composite on a 4-bit DAC, found by itself from the signal\)/.test(d.title) && d.w === 912 && d.h >= 510 && d.h <= 524 && DAC16.every((w, i) => near(d.px[i], w)) && hue.black(d.px[16]) && hue.black(d.px[17]) && byHand,
    d && { title: d.title, w: d.w, h: d.h, px: d.px, byHand });
  // the same picture as PAL: p1dacpal.spin - 284 subcarrier cycles a line, 312 lines, the burst swinging and a second palette on every other line
  await open('p1dacpal'); await run();
  const gotDP = await frame('^PAL monitor', 1);
  const dp = await look('^PAL monitor', DAC16.map((_, i) => [348 + 40 * i, 190]).concat(DAC16.map((_, i) => [348 + 40 * i, 192]), [[150, 190]]));
  check('P1 TV on a 4-bit DAC, PAL (v224): running p1dacpal.spin the monitor says PAL - told from the burst\'s frequency - and is 1136 columns wide; the sixteen bars are each in their own colour on lines of both kinds (V turned over on every other line, the burst swinging with it), black in the border',
    gotDP && dp && /^PAL monitor  \(cogs 1 and 2: P0 P1 P2 P3, composite on a 4-bit DAC, found by itself from the signal\)/.test(dp.title) && dp.w === 1136 && dp.h >= 606 && dp.h <= 628 && DAC16.every((w, i) => near(dp.px[i], w) && near(dp.px[16 + i], w)) && hue.black(dp.px[32]),
    dp && { title: dp.title, w: dp.w, h: dp.h, px: dp.px });
  // the P2's Monitor... is as it was, and each chip keeps its own setups
  await e(() => { spin2vp2.stop(); spin2vp2.setMonitor({ kind: 'p1comp', p0: 12, p1: 13, p2: 14, std: 'pal' }); for (const x of document.querySelectorAll('.vp2-monwin .x')) if (!/PAL monitor  \(P12/.test(x.closest('.vp2-monwin').textContent)) x.click(); });
  const p2 = await e(() => { PropellerBench.open('other.spin2', 'PUB go()\n  repeat\n', { top: true, replace: true }); const b0 = document.getElementById('vp2-monitor'); b0.click(); const b = document.querySelector('.vp2-monpop');
    const o = { shown: getComputedStyle(b0).display !== 'none', title: b0.title, kinds: [...b.querySelectorAll('#mon-kind option')].map(o => o.value), text: b.querySelector('.mon-list').innerText.replace(/\s+/g, ' ') }; b.querySelector('.x').click();
    spin2project.setTop(spin2project.docs.find(d => d.name === 'p1pal.spin')); spin2project.activate(spin2project.top); document.getElementById('vp2-monitor').click(); const c = document.querySelector('.vp2-monpop'); o.p1text = c.querySelector('.mon-list').innerText.replace(/\s+/g, ' '); c.querySelector('.x').click(); spin2vp2.setMonitor(null); return o; });
  check('the P2\'s Monitor... is unchanged - VGA on DACs or digital pins, component, composite - and does not list a P1 setup; back on the .spin program the PAL monitor set up by hand on P12 P13 P14 is listed',
    p2.shown && /R, G, B \(DAC or digital\)/.test(p2.title) && p2.kinds.join() === 'vga,vgad,ypbpr,composite' && !/P12 P13 P14/.test(p2.text) && /PAL monitor \(P12 P13 P14, composite\)/.test(p2.p1text), p2);
  // ── v221: the window is as wide as the picture, not as its title bar (Chip, 25 Nov 2026: "'frame 131' needs to begin on the next line so the window can shrink") ──
  await open('p1vga'); await run(); await frame('^VGA monitor', 1);
  const fit = await e(async () => { const w = document.querySelector('.vp2-monwin'), q = s => w.querySelector(s), on = b => b.classList.contains('on'), wait = () => new Promise(r => setTimeout(r, 250));
    if (!on(q('.mon-crop'))) q('.mon-crop').click(); if (!on(q('.mon-zoom [data-k="1"]'))) q('.mon-zoom [data-k="1"]').click(); await wait();
    const m = () => ({ win: w.offsetWidth, cv: q('canvas').offsetWidth, below: q('.mon-info').offsetTop > q('.mon-title').offsetTop + 4, right: q('.x').getBoundingClientRect().right <= w.getBoundingClientRect().right + 1 && q('.x').getBoundingClientRect().right > w.getBoundingClientRect().right - 16 && Math.abs(q('.x').getBoundingClientRect().top - q('.mon-title').getBoundingClientRect().top) < 8 && (!q('.dock-btn') || (Math.abs(q('.dock-btn').getBoundingClientRect().top - q('.x').getBoundingClientRect().top) < 3 && q('.dock-btn').getBoundingClientRect().right <= q('.x').getBoundingClientRect().left + 3)) });
    const one = m(); q('.mon-zoom [data-k="3"]').click(); await wait(); const three = m(); q('.mon-zoom [data-k="1"]').click(); await wait(); q('.mon-crop').click(); await wait(); return { one, three }; });
  check('Monitor window (v221): at 1x with Crop on, a 640-wide picture has a window just as wide (the picture and its border, not the width of the title bar) with the frame / size / time text on a line of its own under the title; at 3x there is room, so it is all on one line again; the dock and close buttons stay in the top right corner, on the line of the title, whatever wraps',
    !!fit && fit.one.cv === 640 && fit.one.win <= 660 && fit.one.below && fit.one.right && fit.three.cv === 1920 && fit.three.win <= 1940 && !fit.three.below && fit.three.right, fit);
  check('P1 monitors: no page errors', !errs.length, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  let pass = 0, fail = 0;
  const check = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 2600)); } else pass++; };
  const { chromium } = require('playwright'); const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } catch (err) { console.log(err); fail++; }
  await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
