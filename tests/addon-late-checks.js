// (17 Dec 2026, v255-pre4) AN ADD-ON'S SCHEDULE THAT BEGINS IN THE PAST KEEPS ITS SPACING. RossH on the forum (Catalina's blackbox
// debugger as an add-on): "If wake() returns a time already passed, advance() is called with those past times and the drives are
// applied at once, so a byte that should take ~87 us goes out in an instant." The add-on here puts out four levels a millisecond
// apart, counted from a time it kept (0, power-on) - or, asked the other way, from the time act() is now given (its fifth
// argument). The program measures the three widths on the pin. Before: all four levels at one clock (the program never saw them).
// src/p2sim.js (aoRun1's wakes, addonAct), src/p1sim.js (_aoWake, _addons, addonAct).
// Called from run.js; also alone: node tests/addon-late-checks.js
const path = require('path'), fs = require('fs'), os = require('os');
const AO = `addon({
  about: { name: 'late', describes: 'sends a pattern whose times it counts from a time it kept', from: 'a test', use: \`a test\` },
  pins: [{ name: 'TX', dir: 'out', idle: 1 }],
  make() { return { mark: 0, q: [], n: 0, told: null }; },
  status: { n: { is: 'levels put out' } },
  actions: [{ name: 'go', args: {}, says: 'four levels a millisecond apart, counted from the mark' }, { name: 'now', args: {}, says: 'the same, counted from the time act is given' }],
  act(s, a, args, io, t) { s.told = t === undefined ? null : t; var t0 = a === 'now' ? t : s.mark; s.q = [[t0, 1], [t0 + 0.001, 0], [t0 + 0.002, 1], [t0 + 0.003, 0]]; return {}; },
  advance(s, t) { if (!s.q.length || t < s.q[0][0]) return; var e = s.q.shift(); s.n++; return [{ pin: 'TX', level: e[1] }]; },
  wake(s) { return s.q.length ? s.q[0][0] : null; },
  view(s) { return { n: s.n, left: s.q.length, told: s.told }; },
});`;
const P2PROG = "{ addon late TX=P4 }\nCON _clkfreq = 20_000_000\nVAR long w0, w1, w2, done\nPUB go() | t\n  repeat\n    repeat until pinr(4) == 1\n    t := getct()\n    repeat until pinr(4) == 0\n    w0 := getct() - t\n    t += w0\n    repeat until pinr(4) == 1\n    w1 := getct() - t\n    t += w1\n    repeat until pinr(4) == 0\n    w2 := getct() - t\n    done++\n";
const P1PROG = "{ addon late TX=P4 }\nCON\n  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\nVAR long w0, w1, w2, done\nPUB go | t\n  repeat\n    waitpeq(|< 4, |< 4, 0)\n    t := cnt\n    waitpeq(0, |< 4, 0)\n    w0 := cnt - t\n    t += w0\n    waitpeq(|< 4, |< 4, 0)\n    w1 := cnt - t\n    t += w1\n    waitpeq(0, |< 4, 0)\n    w2 := cnt - t\n    done++\n";
// (v255-pre4; RossH: "P_ASYNC_RX does not receive bytes driven by an add-on") a UART add-on: act 'send' queues a byte, 8N1, from the time act is given
const UTX = `addon({
  about: { name: 'utx', describes: 'sends bytes as a UART would', from: 'a test', use: \`a test\` },
  pins: [{ name: 'TX', dir: 'out', pull: 'up' }],
  settings: [{ name: 'baud', default: 115200, min: 300, max: 3000000, says: 'bits a second' }],
  make(set) { return { bit: 1 / (+set.baud || 115200), q: [], n: 0 }; },
  status: { n: { is: 'levels put out' } },
  actions: [{ name: 'send', args: { byte: 'the byte' }, says: 'sends one byte, 8N1' }],
  act(s, a, args, io, t) { var b = (+args.byte) & 255, t0 = s.q.length ? s.q[s.q.length - 1][0] + s.bit : t, k; s.q.push([t0, 0]); for (k = 0; k < 8; k++) s.q.push([t0 + (k + 1) * s.bit, b >> k & 1]); s.q.push([t0 + 9 * s.bit, 1]); return { at: t }; },
  advance(s, t) { var out = null; if (!s.up) { s.up = 1; return [{ pin: "TX", level: 1 }]; } while (s.q.length && t >= s.q[0][0]) { out = [{ pin: 'TX', level: s.q.shift()[1] }]; s.n++; break; } return out; },
  wake(s) { return s.q.length ? s.q[0][0] : null; },
  view(s) { return { n: s.n, left: s.q.length }; },
});`;
const RXPROG = (mode, wait) => "{ addon utx TX=P4 }\nCON _clkfreq = 20_000_000\nVAR long got, cnt\nPUB go() | x\n  pinstart(4, " + mode + ", (clkfreq / 115200) << 16 | 7, 0)\n  repeat\n" + (wait ? "    waitms(3)\n" : "") + "    if pinr(4)\n      x := rdpin(4) >> 24\n      got := (got << 8) | x\n      cnt++\n";
// (v255-pre4; RossH) the model reaches the chip's memory: io.hub in edge / advance / act, for an add-on with  memory: { anywhere: true }
const PEEK = `addon({
  about: { name: 'peeker', describes: 'its model reads and writes the program memory', from: 'a test', use: \`a test\` },
  pins: [{ name: 'GO', dir: 'in' }],
  memory: { anywhere: true },
  make() { return { seen: null, n: 0, err: null, len: 0 }; },
  status: { n: { is: 'edges' } },
  actions: [{ name: 'poke', args: { addr: 'where', value: 'what' }, says: 'writes a long' }, { name: 'peek', args: { addr: 'where' }, says: 'reads a long' }, { name: 'far', args: {}, says: 'reads outside' }],
  edge(s, t, pin, level, more, io) { if (level) { s.n++; s.len = io.hub.length; s.seen = io.hub.read(s.at, 4); io.hub.write(s.at + 4, 4, s.seen * 2); } },
  act(s, a, args, io, t) { if (a === 'poke') { s.at = +args.addr; return { wrote: io.hub.write(+args.addr, 4, +args.value) }; } if (a === 'peek') return { value: io.hub.read(+args.addr, 4), bytes: io.hub.read(+args.addr, 1, 4) }; return { v: io.hub.read(0x7FFFFFF0, 4) }; },
  view(s) { return { seen: s.seen, n: s.n, len: s.len }; },
});`;
const HUBP2 = "{ addon peeker GO=P4 }\nCON _clkfreq = 20_000_000\nVAR long a, b\nPUB go()\n  a := 21\n  waitms(30)\n  a := a + 100\n  pinh(4)\n  waitms(1)\n  repeat\n";
const HUBP1 = "{ addon peeker GO=P4 }\nCON\n  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\nVAR long a, b\nPUB go\n  a := 21\n  waitcnt(clkfreq / 33 + cnt)\n  a := a + 100\n  dira[4] := 1\n  outa[4] := 1\n  repeat\n";
module.exports = async function addonLateChecks(ctx, DIST, check) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-late-')), bench = require(path.join(__dirname, '..', 'tools', 'bench-headless.js')).create({ dir });
  await bench.tool('addon', { action: 'put', source: AO });
  const num = v => +(/= (-?\d+)/.exec((v && v.is) || '') || [0, NaN])[1];
    await bench.tool('addon', { action: 'put', source: UTX });
  const rx = async (mode, wait) => { const tp = await bench.tool('test_program', { source: RXPROG(mode, wait), chip: 'p2', clocks: 20e6 * 0.03 }), told = [];
    for (const b of [0x55, 0x41, 0xC3]) { const a = await bench.tool('addon', { action: 'act', on: 'test', name: 'utx', do: 'send', args: { byte: b } }), c = await bench.tool('continue_run', { clocks: 20e6 * 0.01 }); told.push(Math.round((c.seconds - 0.01 - a.result.at) * 1e6)); }
    const v = ((await bench.tool('inspect_run', { what: 'value', names: ['got', 'cnt'] })) || {}).values || {}; return { ok: tp.compiled !== false, got: num(v.got), cnt: num(v.cnt), told }; };
  const r1 = await rx('P_ASYNC_RX'), r2 = await rx('P_ASYNC_RX | P_HIGH_15K'), r3 = await rx('P_ASYNC_RX | P_HIGH_15K', true);
  check('Virtual P2: a smart pin in P_ASYNC_RX receives the bytes an add-on puts on its pin ($55, $41, $C3 at 115,200 baud) - with the pin\'s pad plain, and with P_HIGH_15K in its mode as a serial object sets it (the pin is on the solver then, which does not know the add-on) - and when the program only looks every 3 ms (its last instruction is long behind the time that is: the act is at the time that is all the same, told to act() to the microsecond)',
    [r1, r2, r3].every(r => r.ok && r.cnt === 3 && r.got === 0x5541C3 && r.told.every(u => Math.abs(u) <= 1)), { r1, r2, r3 });
  const putP = await bench.tool('addon', { action: 'put', source: PEEK }), noDecl = await bench.tool('addon', { action: 'check', source: PEEK.replace("  memory: { anywhere: true },\n", '') });
  const hub = [];
  for (const [chip, src, f] of [['p2', HUBP2, 20e6], ['p1', HUBP1, 80e6]]) {
    await bench.tool('test_program', { source: src, chip, clocks: f * 0.02 });
    const v0 = (await bench.tool('inspect_run', { what: 'value', names: ['a', 'b'] })).values, addr = parseInt(v0.a.hub.slice(1), 16);
    const pk = await bench.tool('addon', { action: 'act', on: 'test', name: 'peeker', do: 'peek', args: { addr } }), po = await bench.tool('addon', { action: 'act', on: 'test', name: 'peeker', do: 'poke', args: { addr, value: 1000 } });
    const c = await bench.tool('continue_run', { clocks: f * 0.03 }), v1 = (await bench.tool('inspect_run', { what: 'value', names: ['a', 'b'] })).values, far = await bench.tool('addon', { action: 'act', on: 'test', name: 'peeker', do: 'far' });
    hub.push({ chip, peek: pk.result, poke: po.result, a: num(v1.a), b: num(v1.b), view: c.addons[0].view, far: far.result && far.result.error });
  }
  check('THE MODEL REACHES THE CHIP\'S MEMORY (memory: { anywhere: true }; no window needed): on both virtual chips its act() reads the program\'s variable through io.hub.read (21, and its four bytes) and writes it (1000: the program adds 100 to what it finds), its edge() reads 1100 and writes the double beside it, io.hub.length is the memory\'s size, and an address outside it throws with the reason; without the declaration there is no io.hub (the check\'s first calls say so)',
    putP.ok && !noDecl.ok && /Cannot read|undefined/.test((noDecl.problems || []).join(' ')) && hub.length === 2 && hub.every(h => h.peek.value === 21 && h.peek.bytes.join() === '21,0,0,0' && h.poke.wrote === 1 && h.a === 1100 && h.b === 2200 && h.view.seen === 1100 && h.view.len === (h.chip === 'p2' ? 0x80000 : 0x8000) && /is outside the memory/.test(h.far)), { putP: putP.ok ? true : putP, noDecl: noDecl.problems, hub });
  for (const [chip, name, src, f] of [['p2', 'Virtual P2', P2PROG, 20e6], ['p1', 'Virtual P1', P1PROG, 80e6]]) {
    const tp = await bench.tool('test_program', { source: src, chip, clocks: f * 0.05 }), got = [];
    for (const act of ['go', 'now', 'go', 'go']) {
      const a = await bench.tool('addon', { action: 'act', on: 'test', name: 'late', do: act });
      const c = await bench.tool('continue_run', { clocks: f * 0.02 });
      const v = ((await bench.tool('inspect_run', { what: 'value', names: ['w0', 'w1', 'w2', 'done'] })) || {}).values || {};
      got.push({ act, told: a.view && a.view.told, at: c.seconds - 0.02, w: [num(v.w0), num(v.w1), num(v.w2)], done: num(v.done), left: ((c.addons || [])[0] || { view: {} }).view.left });
    }
    const ms = f / 1000, near = w => Math.abs(w - ms) < ms * 0.03;
    check(name + ': an add-on whose act() counts its wake-ups on from a time long passed has them served from now on, a millisecond apart as it set them (not all at one clock) - each time it is asked; a schedule counted from the time act() is given goes out the same; act() is told the time',
      tp.compiled !== false && got.every((g, i) => g.done === i + 1 && g.w.every(near) && g.left === 0 && Math.abs(g.told - g.at) < 1e-5), { tp: tp.compiled === false ? tp : undefined, got });
  }
};
if (require.main === module) (async () => { let bad = 0; await module.exports(null, null, (name, ok, got) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got))); }); process.exit(bad ? 1 : 0); })();
