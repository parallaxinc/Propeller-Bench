// (v230) THE TURNS OF THE LINE, COUNTED: what each thing the real-P1 debugger does costs on the wire - requests (each is a turn of
// the line: some 16 ms through a USB adapter), bytes out, bytes back, and which pieces travelled together (R a read of hub memory with
// its address + length, W bytes written, P bytes here and there (with how many), L a long, S the list of stopped cogs, G a cog sent on, I pins, K a key, C a capture, Z a wait
// for a watched cog, X / J / D a PASM cog's monitor: an instruction run, a jump out, registers read; "~x": a v229 request, by its letter).
// The chip is the simulated one of the checks (tests/lib/p1chip.js), so times mean nothing here - the counts do. Not a check: a ruler.
//   node tests/wire-count.js [a built page; default dist/p2-bench.html]
const { chromium } = require('playwright'), path = require('path'), fs = require('fs');
const T_ = __dirname;
(async () => {
  const b = await chromium.launch(); const page = await (await b.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.addInitScript({ path: path.join(T_, 'fake-p2.js') }); await page.addInitScript({ path: path.join(T_, 'lib', 'p1chip.js') });
  await page.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); localStorage.removeItem('spin2.p1dbg.pasm'); } catch {} window.__p1dbgTimeout = 1500; window.__boardAskMs = 700; window.__boardRefuseMs = 1200; });
  await page.goto('file://' + (process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..', 'dist', 'p2-bench.html'))); await page.waitForFunction(() => window.editor && window.spin2download && window.spin2project && window.spin2p1dbg && window.spin2board && window.PropellerBench);
  const ev = (fn, arg, ms = 240000) => Promise.race([page.evaluate(fn, arg), new Promise(r => setTimeout(() => r({ timedOut: true }), ms))]);
  await ev(() => {
    const src = id => document.getElementById(id).textContent;
    const mk = new Function(src('p1rom-src') + '\n' + src('p1sim-src') + '\nreturn { P1, rom: Uint8Array.from(atob(P1_ROM_B64), c => c.charCodeAt(0)) };')();
    Object.assign(__fakeP2, { chip: 'p1', p1Run: (ram, push) => {
      const chip = P1Chip(mk.P1, mk.rom, ram, { baud: 115200 }); let on = true; window.__chip = chip;
      const tick = () => { if (!on) return; const t = performance.now(), acc = []; while (performance.now() - t < 12) acc.push(...chip.run(100000)); if (acc.length) push(new Uint8Array(acc)); setTimeout(tick, 0); }; tick();
      return { write: b => chip.write(b), stop: () => { on = false; } };
    } });
    // the wire, counted: every writing of the port while a session is on is a turn (a request); what comes back is counted by the session's feed
    window.__w = { log: [], on: false };
    const hook = () => { const d = spin2p1dbg, S = d && d.session; if (!S || S.__counted) return; S.__counted = true;
      const w = S.o.write; S.o.write = bytes => { { let k = ''; if (bytes[0] === 2 && bytes[2] === bytes.length - 4) { let i = 3; const end = bytes.length - 2; while (i < end) { const o = bytes[i]; if (o & 0x80) { k += 'R' + ((o & 0x7F) << 8 | bytes[i + 1]).toString(16) + '+' + bytes[i + 2] + ','; i += 3; } else if (o === 1) { k += 'W'; i += 4 + bytes[i + 3]; } else if (o === 2) { k += 'L'; i += 7; } else if (o === 3) { k += 'S'; i += 1; } else if (o === 4) { k += 'G'; i += 5; } else if (o === 5) { k += 'I'; i += 1; } else if (o === 6) { k += 'K'; i += 2; } else if (o === 7) { k += 'C'; i += 11 + ((bytes[i + 7] | bytes[i + 8] | bytes[i + 9] | bytes[i + 10]) ? 4 : 0); } else if (o === 8) { k += 'Z'; i += 4; } else if (o === 9) { k += 'X'; i += 7 + (bytes[i + 6] ? 4 : 0); } else if (o === 10) { k += 'J'; i += 6; } else if (o === 11) { k += 'D'; i += 4; } else if (o === 12) { k += 'P' + bytes[i + 1]; i += 2 + 3 * bytes[i + 1]; } else { k += '?'; break; } } } else k = '~' + String.fromCharCode(bytes[2]);
        const last = __w.log[__w.log.length - 1]; __w.log.push({ out: bytes.length, cmd: k, t: performance.now() }); }; return w(bytes); };
      const f = S.feed.bind(S); S.feed = bytes => { let n = 0; const o = S.o.text; S.o.text = t => { n += t.length; if (o) o(t); }; f(bytes); S.o.text = o; if (__w.log.length) __w.log[__w.log.length - 1].back = (__w.log[__w.log.length - 1].back || 0) + bytes.length - n; else __w.pre = (__w.pre || 0) + bytes.length - n; }; };
    setInterval(hook, 5);
  });
  const T = a => ev(a => PropellerBench.tool('real_board', a), a);
  const P = fs.readFileSync(path.join(T_, 'p1', 'dbg', 'ai_v229p.spin'), 'utf8');
  const lineOf = re => P.split('\n').findIndex(l => re.test(l)) + 1;
  await ev(P => { spin2project.openFile({ name: 'ai_v229p.spin' }, new TextEncoder().encode(P), { asTop: true }); }, P);
  await page.waitForTimeout(300);
  await ev(() => document.getElementById('term-choose').click()); await page.waitForTimeout(200);
  const first = T({ action: 'load' }); await page.waitForTimeout(400); await ev(() => document.getElementById('term-ai-yes').click()); await first;
  const mark = () => ev(() => { const n = __w.log.length; return n; });
  const since = async (n, name) => { const r = await ev(n => { const L = __w.log.slice(n), by = {}; for (const e of L) by[e.cmd] = (by[e.cmd] || 0) + 1; return { seq: L.map(e => e.cmd).join(' '), turns: L.length, out: L.reduce((a, e) => a + e.out, 0), back: L.reduce((a, e) => a + (e.back || 0), 0), by }; }, n);
    console.log(name.padEnd(46), ('' + r.turns).padStart(4), 'turns', ('' + r.out).padStart(5), 'out', ('' + r.back).padStart(6), 'back  ', r.seq); return r; };
  const quiet = async (ms = 1500) => { let n = await mark(); for (let k = 0; k < 4; k++) { await page.waitForTimeout(ms); const m = await mark(); if (m === n) return; n = m; } };
  const cIdle = lineOf(/c \+= id/), pAdd = lineOf(/add     acc, #1/), pTest = lineOf(/test    acc/);
  let m, r;
  const rd = async () => ev(() => window.__reads | 0);
  await ev(() => { const iv = setInterval(() => { const v = window.spin2values; if (v && v.read && !v.__c) { v.__c = true; } }, 50); });
  m = await mark(); r = await T({ action: 'load', debug: true, pasm: true, breakpoints: [{ line: cIdle }] }); await T({ action: 'wait', ms: 30000 }); await quiet(); await since(m, 'load (PASM build), a Spin breakpoint, a cog stops');
  for (let i = 0; i < 2; i++) { m = await mark(); await T({ action: 'step' }); await quiet(); await since(m, 'Step (Spin)'); }
  m = await mark(); await T({ action: 'where' }); await since(m, 'where (the stack and the locals, again)');
  m = await mark(); await T({ action: 'set', name: 'c', value: 5 }); await quiet(); await since(m, 'set c = 5 (a local)');
  m = await mark(); await T({ action: 'breakpoints', lines: [] }); await T({ action: 'continue' }); await quiet(); await since(m, 'breakpoint off, Continue');
  m = await mark(); await T({ action: 'pause' }); await quiet(); await since(m, 'Pause');
  m = await mark(); await T({ action: 'continue' }); await quiet(); await since(m, 'Continue');
  m = await mark(); await T({ action: 'pins' }); await since(m, 'pins');
  m = await mark(); await T({ action: 'capture', us: 20 }); await since(m, 'capture, all the buffer (200 samples)');
  m = await mark(); r = await T({ action: 'load', debug: true, pasm: true, breakpoints: [{ line: pTest }] }); await T({ action: 'wait', ms: 30000 }); await quiet(); await since(m, 'load, a PASM breakpoint, the cog stops there');
  for (let i = 0; i < 2; i++) { m = await mark(); await T({ action: 'step', cog: 1 }); await quiet(); await since(m, 'Step (PASM)'); }
  m = await mark(); await T({ action: 'set', name: 'acc', value: 777, cog: 1 }); await quiet(); await since(m, 'set acc = 777 (a PASM register)');
  m = await mark(); await T({ action: 'breakpoints', lines: [] }); await T({ action: 'continue' }); await quiet(); await since(m, 'breakpoint off, Continue (PASM)');
  m = await mark(); r = await T({ action: 'load', debug: true, pasm: true, watches: [{ line: pAdd }] }); await quiet(); await since(m, 'load with a watch mark on the PASM loop');
  for (let i = 0; i < 2; i++) { m = await mark(); r = await T({ action: 'watch' }); await since(m, 'watch: the running cog\'s registers read once'); }
  console.log('   watched:', JSON.stringify(r && r.watched).slice(0, 200));
  m = await mark(); await T({ action: 'value', names: ['acc', 'acc2', 'dira', 'outa'], line: pAdd }); await since(m, 'value: acc, acc2, dira, outa of the watched cog');
  if (errs.length) console.log('ERRORS', errs.slice(0, 3));
  await b.close();
})();
