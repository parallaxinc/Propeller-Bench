// (v242-pre10, stage 1) A BOARD OF SEVERAL CHIPS. Chip, 8 Dec 2026: "We need to make the app capable of debugging multiple
// propeller chips simultaneously. We have projects where we have multiple Propeller chips communicating." - "The chips
// could be in any p1/p2 combination and there could be way more than two. Async serial would probably be the best
// communication medium, though it could be multi drop and have duplex on the same wire. Maybe multiples of those. I
// don't think we could mix virtual and real, so it would all be virtual."
// The board's description (src/vboard.js parse), the run of several private chips slice by slice (Board), a shared
// two-way bus with who drove each byte, smart-pin serial between two P2s, contention, ten mixed chips, the board's
// thread against chips kept wholly apart, and the tool in the page. No window yet: an AI's tool (test_board) drives it.
// Called from run.js; also alone: node tests/board-checks.js
const path = require('path'), fs = require('fs'), os = require('os');
module.exports = async function boardChecks(ctx, DIST, check) {
  const ROOT = path.join(__dirname, '..'), VBoard = require('../src/vboard.js'), rd = f => fs.readFileSync(path.join(__dirname, 'board', f), 'utf8');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-board-')), bench = require(path.join(ROOT, 'tools', 'bench-headless.js')).create({ dir });
  const MASTER = n => rd('master.spin2').replace('NODES = 2', 'NODES = ' + n), FILES = n => ({ 'master.spin2': MASTER(n), 'node.spin': rd('node.spin'), 'node.spin2': rd('node.spin2') });
  // a master and n nodes on one bus, P1 and P2 by turns, each node's number strapped on P4..P7
  const busBoard = n => { let b = 'chip M p2 master.spin2\n', bus = 'wire BUS M.P0', straps = '';
    for (let i = 0; i < n; i++) { const nm = 'N' + i; b += `chip ${nm} ${i % 2 === 0 ? 'p1 node.spin' : 'p2 node.spin2'}\n`; bus += ` ${nm}.P0`; for (let k = 0; k < 4; k++) straps += `${(i >> k) & 1 ? 'high' : 'low'} ${nm}.P${4 + k}\n`; }
    return b + bus + ' pullup\n' + straps; };
  const talk = u => (u || []).map(x => x.from + ':' + x.text).join(' ');

  // ── 1. the description ──
  { const D = VBoard.parse("' a board\nchip A p2 master.spin2\nchip B p1 node.spin   // a P1\nwire BUS A.P0 B.P0 pullup\nwire CLK A.P1 B.P1\nhigh B.P4\nlow B.P5 B.P6\ndelay 250ns\n");
    const E = t => VBoard.parse(t).errors.map(e => e.line + ': ' + e.msg).join(' | ');
    check('board, THE DESCRIPTION: chip NAME p1|p2 FILE, wire NAME pins [pullup|pulldown], high / low pins, delay - read into chips, wires (their ends and pull), ties and the delay (1 us when not given); and what is wrong is said with its line: a pin of a chip there is not, a P1\'s P32, a P2 given a .spin, two chips of one name, a pin on two things, a wire of one pin, a word that is no line, no chip at all',
      D.errors.length === 0 && D.chips.length === 2 && D.chips[1].kind === 'p1' && D.wires.length === 2 && D.wires[0].pull === 1 && D.wires[1].pull === null && D.wires[0].ends[1].chip === 'B' && D.ties.length === 3 && D.ties[0].level === 1 && Math.abs(D.delay - 250e-9) < 1e-15
      && VBoard.parse('chip A p2 a.spin2').delay === 1e-6
      && /2: there is no chip called Q \(there: A\)/.test(E('chip A p2 a.spin2\nwire W A.P0 Q.P1')) && /its pins are P0\.\.P31/.test(E('chip A p1 a.spin\nchip B p2 b.spin2\nwire W A.P32 B.P0'))
      && /a P2's program is a \.spin2 file/.test(E('chip A p2 a.spin')) && /two chips are called a/i.test(E('chip A p2 a.spin2\nchip a p2 a.spin2')) && /A\.P0 is on wire W already/.test(E('chip A p2 a.spin2\nchip B p2 a.spin2\nwire W A.P0 B.P0\nhigh A.P0'))
      && /joins fewer than two pins/.test(E('chip A p2 a.spin2\nwire W A.P0')) && /is not a line of a board/.test(E('chip A p2 a.spin2\nresistor A.P0')) && /at least one chip/.test(E("' nothing\n")), { D, e: E('chip A p2 a.spin2\nwire W A.P0 Q.P1') });
  }

  // ── 2. a shared two-way bus: a P2 master, a P1 node and a P2 node, bit-banged open drain at 9600 baud ──
  let r2;
  { const r = r2 = await bench.tool('test_board', { board: busBoard(2), files: FILES(2), seconds: 0.02, uart: [{ wire: 'BUS', baud: 9600 }] });
    const more = await bench.tool('test_board', { continue: true, seconds: 0.012, uart: [{ wire: 'BUS', baud: 9600 }], look: { chip: 'N0', pins: [0] } });
    const w = (more.wires || [])[0] || {}, e = more.look && more.look.edges && more.look.edges.P0 || [];
    check('board, A SHARED TWO-WAY BUS, P1 AND P2 TOGETHER: a P2 master asks two nodes in turn on one pulled-up wire all three sit on - a P1 at 80 MHz and a P2 at 20 MHz, each strapped its letter - and each answers on the same wire; read as 9600 baud serial the wire says who sent every byte (M:?A N0:A:K M:?B N1:B:K), nobody drove against anybody, each chip is at the board\'s time; the run goes on (continue) from where it stopped - a byte half sent when it stopped is not misread - and one chip\'s own pin edges can be looked at',
      r.compiled === true && !r.error && /^M:\?A N0:A:K M:\?$/.test(talk(r.uart && r.uart.BUS)) && talk(more.uart && more.uart.BUS) === 'M:?A N0:A:K M:?B N1:B:K' && more.contention.count === 0 && Math.abs(more.seconds - 0.032) < 1e-9
      && Math.abs(more.chips.M.seconds - 0.032) < 1e-6 && Math.abs(more.chips.N0.seconds - 0.032) < 1e-6 && more.chips.N0.kind === 'p1' && more.chips.N1.kind === 'p2' && w.level === 1 && w.pull === 'up' && w.pins.length === 3
      && e.length > 10 && e.every(x => x[1] === 'z' || x[1] === 0), { first: talk(r.uart && r.uart.BUS), more: talk(more.uart && more.uart.BUS), err: r.error || more.error, w, e: e.slice(0, 6), chips: more.chips });
  }

  // ── 3. two P2s, smart-pin serial both ways at 115200 baud ──
  { const A = 'CON _clkfreq = 20_000_000\n  TXP = 0\n  RXP = 1\nVAR byte got[8]\nPUB go() | x, k\n  x := muldiv64(clkfreq, $1_0000, 115_200) & $FFFFFC00 | 7\n  pinstart(TXP, P_ASYNC_TX | P_OE, x, 0)\n  pinstart(RXP, P_ASYNC_RX, x, 0)\n  waitms(2)\n  repeat k from 0 to 4\n    wypin(TXP, byte[@msg][k])\n    repeat until pinr(RXP)\n    got[k] := rdpin(RXP) >> 24\n  debug("got ", zstr(@got))\n  repeat\nDAT msg byte "HELLO"\n';
    const B = 'CON _clkfreq = 20_000_000\n  TXP = 5\n  RXP = 4\nPUB go() | x, c\n  x := muldiv64(clkfreq, $1_0000, 115_200) & $FFFFFC00 | 7\n  pinstart(TXP, P_ASYNC_TX | P_OE, x, 0)\n  pinstart(RXP, P_ASYNC_RX, x, 0)\n  repeat\n    if pinr(RXP)\n      c := rdpin(RXP) >> 24\n      wypin(TXP, c + 1)\n';
    const r = await bench.tool('test_board', { board: 'chip A p2 a.spin2\nchip B p2 b.spin2\nwire AB A.P0 B.P4\nwire BA B.P5 A.P1\n', files: { 'a.spin2': A, 'b.spin2': B }, seconds: 0.045, debug: true, uart: [{ wire: 'AB', baud: 115200 }, { wire: 'BA', baud: 115200 }] });
    check('board, SMART PINS TALK TO SMART PINS: two P2s, each an async transmitter and an async receiver (smart pins) at 115200 baud on two wires - A sends HELLO a byte at a time, B answers each byte plus one, and A\'s receiver takes every answer from the wire\'s own edges: the wires read HELLO and IFMMP, and A\'s DEBUG says what it got',
      !r.error && talk(r.uart && r.uart.AB) === 'A:HELLO' && talk(r.uart && r.uart.BA) === 'B:IFMMP' && /"IFMMP"/.test(r.chips.A.debug_text || '') && r.contention.count === 0, { ab: r.uart && r.uart.AB, ba: r.uart && r.uart.BA, A: r.chips && r.chips.A, err: r.error });
  }

  // ── 4. contention: two chips drive one wire against each other ──
  { const HI = 'CON _clkfreq = 20_000_000\nPUB go()\n  waitms(1)\n  pinh(0)\n  waitms(2)\n  pinf(0)\n  repeat\n', LO = 'CON _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\nPUB go\n  waitcnt(clkfreq / 200 + cnt)\n  outa[0]~\n  dira[0]~~\n  waitcnt(clkfreq / 1000 * 7 + cnt)\n  dira[0]~\n  repeat\n';
    const r = await bench.tool('test_board', { board: 'chip A p2 hi.spin2\nchip B p1 lo.spin\nwire W A.P0 B.P0 pulldown\n', files: { 'hi.spin2': HI, 'lo.spin': LO }, seconds: 0.016 });
    const c = (r.contention && r.contention.list || [])[0] || {};
    check('board, CONTENTION IS SEEN AND SAID: a P1 drives a wire low from 5 ms to 12 ms and a P2 drives it high for 2 ms from about 11 ms (its Spin2 program is up 10 ms after its start) - the board notes one contention, on which wire, between which pins (A.P0 B.P0), from when the P2 began to when the P1 let go, about a millisecond',
      !r.error && r.contention.count === 1 && c.wire === 'W' && c.who === 'A.P0 B.P0' && c.from > 0.0105 && c.from < 0.0118 && c.to > 0.0118 && c.to < 0.0125 && c.seconds > 0.0003 && c.seconds < 0.0016 && r.wires[0].level === 0, { c, n: r.contention, err: r.error, w: r.wires });
  }

  // ── 5. ten chips: a P2 master, five P1s and four P2s on one bus ──
  { const t0 = Date.now(), r = await bench.tool('test_board', { board: busBoard(9), files: FILES(9), seconds: 0.063, uart: [{ wire: 'BUS', baud: 9600 }] }), ms = Date.now() - t0;
    const want = 'ABCDEFGHI'.split('').map((c, i) => `M:?${c} N${i}:${c}:K`).join(' ');
    check('board, TEN CHIPS ON ONE WIRE: a P2 master, five P1s and four P2s all on one bus - the master asks all nine nodes in turn and each answers, alone, in its turn; nobody drives against anybody; the ten chips\' 63 ms take well under a minute here (' + ms + ' ms)',
      !r.error && !r.stopped && talk(r.uart && r.uart.BUS) === want && r.contention.count === 0 && Object.keys(r.chips).length === 10 && ms < 60000, { said: talk(r.uart && r.uart.BUS), err: r.error, stopped: r.stopped, ms });
  }

  // ── 6. the board's thread shares the simulators between its chips: against chips kept wholly apart ──
  { const BH = require(path.join(ROOT, 'tools', 'board-headless.js')), b = await BH.make(busBoard(2), FILES(2)); if (!b.errors) b.run(0.03);
    const apart = b.errors ? null : b.said('BUS', 9600), same = (x, y) => x && y && x.length === y.length && x.every((v, i) => v.from === y[i].from && v.text === y[i].text && v.at_ms === y[i].at_ms);
    const again = await bench.tool('test_board', { board: busBoard(2), files: FILES(2), seconds: 0.03, uart: [{ wire: 'BUS', baud: 9600 }] });
    check('board, THE CHIPS DO NOT LEAK INTO EACH OTHER: the three-chip bus run with each chip in a context all its own (nothing shared) gives the same bytes from the same chips at the same times, to a tenth of a microsecond, as the board\'s thread - where the chips share the simulator classes - and a board run a second time gives the same again',
      same(apart, again.uart && again.uart.BUS) && talk(apart) === 'M:?A N0:A:K M:?B N1:B:K', { apart, thread: again.uart && again.uart.BUS, err: b.errors || again.error });
  }

  // ── 7. what goes wrong is said ──
  { const bad = await bench.tool('test_board', { board: 'chip A p2 a.spin2\nchip B p1 nothere.spin\nwire W A.P0 B.P0\n', files: { 'a.spin2': 'PUB go()\n  repeat\n' } });
    const err = await bench.tool('test_board', { board: 'chip A p2 a.spin2\nchip B p2 a.spin2\nwire W A.P0 B.P0\n', files: { 'a.spin2': 'PUB go()\n  x := 1\n  repeat\n' } });
    const none = await bench.tool('test_board', { board: 'wire W A.P0 B.P0' }), tool = bench.tools().find(t => t.name === 'test_board');
    check('board, WHAT IS WRONG IS SAID: a chip whose program is not there (which chip, which file), a program that does not compile (the file and the compiler\'s errors with their lines), a board text with mistakes (each with its line); and test_board is among the tools with no page',
      /chip B: there is no file nothere\.spin/.test(bad.error || '') && err.compiled === false && err.file === 'a.spin2' && /a\.spin2:2: error/.test((err.errors || []).join('\n')) && /line 1: there is no chip called A/.test(none.error || '') && !!tool && Buffer.byteLength(tool.description) <= 900, { bad, err, none });
  }

  // ── 8. in the page: the tool, the board's thread made from the page's own sources ──
  if (ctx) {
    const pg = await ctx.newPage(); await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && PropellerBench.tools().some(t => t.name === 'test_board'), null, { timeout: 30000 });
    const r = await pg.evaluate(a => PropellerBench.tool('test_board', a), { board: busBoard(2), files: FILES(2), seconds: 0.03, uart: [{ wire: 'BUS', baud: 9600 }] });
    const again = r2 && await bench.tool('test_board', { board: busBoard(2), files: FILES(2), seconds: 0.03, uart: [{ wire: 'BUS', baud: 9600 }] });
    check('board, IN THE PAGE: the same three-chip bus run by the app itself - its board thread made from the page\'s own copies of the two simulators - says the same bytes from the same chips at the same times as the helper\'s',
      r && !r.error && talk(r.uart && r.uart.BUS) === 'M:?A N0:A:K M:?B N1:B:K' && JSON.stringify(r.uart) === JSON.stringify(again.uart) && r.contention.count === 0, { said: talk(r && r.uart && r.uart.BUS), err: r && r.error, r: JSON.stringify(r).slice(0, 600) });
    await pg.close();
  }
  if (bench.end) bench.end();
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { }
};
if (require.main === module) (async () => {
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name.slice(0, 160) + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 7000))); };
  let b = null, ctx = null; if (!process.env.NO_PAGE) { const { chromium } = require('playwright'); b = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}); ctx = await b.newContext(); }
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); if (b) await b.close(); process.exit(bad ? 1 : 0);
})();
