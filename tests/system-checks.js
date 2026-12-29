// (v245-pre1) THE SYSTEM OF CHIPS, PART 1: THE SYMBOLS A SYSTEM GIVES EACH CHIP. Chip, 10 Dec 2026: "something like
// "id", which can be used in a pre-processor (#IFDEF) and as a CON". A chip line of the system's text has the chip's
// id and symbols after its program (chip logger p1 logger.spin id=7 ROLE=3); each chip's program is compiled with
// _CHIP_ID=<id>, _CHIP_<NAME> and the line's own symbols. Both compilers take NAME=value from outside (the builds'
// patches: tools/pnut-web/patches.js, tools/openspin-web/chipsym.patch) and are otherwise as they were.
// Called from run.js; also alone: NO_PAGE=1 node tests/system-checks.js
const path = require('path'), fs = require('fs'), os = require('os');
module.exports = async function systemChecks(ctx, DIST, check) {
  const ROOT = path.join(__dirname, '..'), VBoard = require('../src/vboard.js'), rd = f => fs.readFileSync(path.join(__dirname, 'system', f), 'utf8');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-system-')), bench = require(path.join(ROOT, 'tools', 'bench-headless.js')).create({ dir });
  const S = bench.sandbox;
  // the three longs after $DEADBEEF in a compiled image (null: it did not compile)
  const after = bin => { if (!bin) return null; const b = Buffer.from(bin), i = b.indexOf(Buffer.from([0xEF, 0xBE, 0xAD, 0xDE])); return i < 0 ? null : [1, 2, 3].map(k => b.readUInt32LE(i + 4 * k)).join(','); };
  const p2 = async (src, defines, extra) => { const r = await S.PNutTS.compile({ 'top.spin2': src, ...(extra || {}) }, 'top.spin2', defines ? { defines } : {}); return r.ok ? after(r.binary) : 'no'; };
  const p1 = (src, defines, extra) => { const r = S.OpenSpin.compile({ 'top.spin': src, ...(extra || {}) }, 'top.spin', defines ? { defines } : {}); return r.ok ? after(r.binary) : 'no'; };
  const GUARD = '#ifndef _CHIP_ID\nCON _CHIP_ID = 0\n#endif\n#ifdef _CHIP_LOGGER\nCON W = 100\n#else\nCON W = 200\n#endif\n';
  const talk = u => (u || []).map(x => x.from + ':' + x.text).join(' ');

  // ── 1. the P2's compiler ──
  { const T = GUARD + 'DAT long $DEADBEEF, _CHIP_ID, W, 0\nPUB go()\n', CH = '#ifdef _CHIP_LOGGER\nCON W = 100\n#else\nCON W = 200\n#endif\nDAT long $DEADBEEF, W, _CHIP_ID, 0\nPUB f()\n', TOP = 'OBJ c : "child"\nDAT long 0\nPUB go()\n  c.f()\n';
    const got = { alone: await p2(T), id7: await p2(T, ['_CHIP_ID=7', '_CHIP_LOGGER']), hex: await p2(T, ['_CHIP_ID=$1F']), 
      child: await p2(TOP, ['_CHIP_ID=9', '_CHIP_LOGGER'], { 'child.spin2': CH }), define: await p2('#define MYID 5\nCON K = MYID + 1\nDAT long $DEADBEEF, MYID, K, 0\nPUB go()\n'),
      bare: await p2('#ifdef FOO\nCON W = 1\n#else\nCON W = 2\n#endif\nDAT long $DEADBEEF, W, 0, 0\nPUB go()\n', ['FOO']), own: await p2('DAT long $DEADBEEF, ROLE, 0, 0\nPUB go()\n', ['ROLE=3']) };
    check('system, THE P2\'S COMPILER TAKES A SYMBOL WITH A VALUE FROM OUTSIDE: _CHIP_ID=7 is a constant in code (a DAT long holds 7; $1F too) and its being defined is seen by #IFNDEF, so the guard  #IFNDEF _CHIP_ID / CON _CHIP_ID = 0 / #ENDIF  gives 0 only when the program is compiled alone; _CHIP_LOGGER chooses the #IFDEF side; an object below the top file is given the same symbols; a symbol of the person\'s own (ROLE=3) likewise; and what was there before is as it was - #define NAME value in a file, a bare symbol from outside',
      got.alone === '0,200,0' && got.id7 === '7,100,0' && got.hex === '31,200,0' && got.child === '100,9,0' && got.define === '5,6,0' && got.bare === '1,0,0' && got.own === '3,0,0', got);
  }
  // ── 2. the P1's compiler ──
  { const T = GUARD + 'PUB go\nDAT long $DEADBEEF, _CHIP_ID, W, 0\n', CH = '#ifdef _CHIP_LOGGER\nCON W = 100\n#else\nCON W = 200\n#endif\nPUB f\nDAT long $DEADBEEF, W, _CHIP_ID, 0\n', TOP = 'OBJ c : "child"\nPUB go\n  c.f\n';
    const got = { alone: p1(T), id7: p1(T, ['_CHIP_ID=7', '_CHIP_LOGGER']), hex: p1(T, ['_CHIP_ID=$1F']), child: p1(TOP, ['_CHIP_ID=9', '_CHIP_LOGGER'], { 'child.spin': CH }),
      define: p1('#define MYID 5\nCON K = MYID + 1\nPUB go\nDAT long $DEADBEEF, MYID, K, 0\n'), bare: p1('PUB go\nDAT long $DEADBEEF, FOO, 0, 0\n', ['FOO']), own: p1('PUB go\nDAT long $DEADBEEF, ROLE, 0, 0\n', ['ROLE=3']),
      // stock OpenSpin: a name with a leading underscore is defined but never replaced - kept for every name but _CHIP_...
      under: p1('#define _MINE 5\nCON _MINE = 6\nPUB go\nDAT long $DEADBEEF, _MINE, 0, 0\n') };
    check('system, THE P1\'S COMPILER (OpenSpin) LIKEWISE: _CHIP_ID=7 from outside is a constant in code and seen by #IFNDEF, _CHIP_LOGGER chooses the #IFDEF side, an object below the top file has them too, ROLE=3 of the person\'s own; what was there before is as it was - #define NAME value in a file, a bare symbol from outside is 1, and a name with a leading underscore other than _CHIP_... is still not replaced (stock OpenSpin)',
      got.alone === '0,200,0' && got.id7 === '7,100,0' && got.hex === '31,200,0' && got.child === '100,9,0' && got.define === '5,6,0' && got.bare === '1,0,0' && got.own === '3,0,0' && got.under === '6,0,0', got);
  }
  // ── 3. the chip line ──
  { const D = VBoard.parse('chip a p2 node.spin2 id=1\nchip b p2 my node.spin2\nchip logger p1 logger.spin id=7 ROLE=3 has_display   \' the logger\nchip d p2 node.spin2 id=$10 K=-2\nwire bus a.P0 b.P0 logger.P0 pullup\n');
    const E = t => VBoard.parse(t).errors.map(e => e.line + ': ' + e.msg).join(' | '), c = D.chips;
    check('system, THE CHIP LINE: after the program\'s name (which may hold spaces and ends at .spin / .spin2) come id=N and symbols of the person\'s own, a name or NAME=number; a chip with no id= has its place among the chips, from 1; each chip is given _CHIP_ID=<id>, _CHIP_<NAME> and its own symbols, in capitals; and said with the line: two chips with one id, an id that is not a number, a value that is not a number, a name that begins _CHIP_, a symbol given twice',
      D.errors.length === 0 && c[0].id === 1 && c[1].id === 2 && c[1].file === 'my node.spin2' && c[2].id === 7 && c[3].id === 16 && c[2].file === 'logger.spin'
      && c[0].defines.join(' ') === '_CHIP_ID=1 _CHIP_A' && c[2].defines.join(' ') === '_CHIP_ID=7 _CHIP_LOGGER ROLE=3 HAS_DISPLAY' && c[3].defines.join(' ') === '_CHIP_ID=16 _CHIP_D K=-2'
      && /2: b and a both have the id 1 \(a chip with no id= has its place among the chips: a is chip 1\)/.test(E('chip a p2 n.spin2\nchip b p2 n.spin2 id=1')) && /both have the id 5$/.test(E('chip a p2 n.spin2 id=5\nchip b p2 n.spin2 id=5'))
      && /the id is a number: id=7/.test(E('chip a p2 n.spin2 id')) && /ROLE=x: the value is a number/.test(E('chip a p2 n.spin2 ROLE=x')) && /names that begin _CHIP_ are given by the system/.test(E('chip a p2 n.spin2 _CHIP_ID=3'))
      && /ROLE is given twice/i.test(E('chip a p2 n.spin2 ROLE=1 role=2')) && /a P2's program is a \.spin2 file/.test(E('chip a p2 n.spin id=1')) && /begins with a letter/.test(E('chip a p2 n.spin2 _X=1')),
      { e: D.errors, c, e1: E('chip a p2 n.spin2\nchip b p2 n.spin2 id=1') });
    const U = VBoard.usedDefines({ 'a.spin2': 'CON X = _chip_id\n', 'b.spin2': "' _CHIP_LOGGERS no\n", 'c.txt': 'ROLE' }, ['_CHIP_ID=7', '_CHIP_LOGGER', 'ROLE=3']);
    check('system, ONLY THE SYMBOLS A PROGRAM NAMES ARE GIVEN TO THE COMPILER (in any letters, as a whole word, in any of its Spin files) - so chips whose program names none share one image, as before', U.join(' ') === '_CHIP_ID=7', U);
  }
  // ── 4. the same program on several chips, P2 and P1 ──
  { const board = 'chip a p2 peer.spin2\nchip b p1 peer.spin\nchip logger p2 peer.spin2 id=4 ROLE=7\nchip c p1 peer.spin id=6 ROLE=2\nwire bus a.P0 b.P0 logger.P0 c.P0 pullup\n';
    const r = await bench.tool('test_board', { board, files: { 'peer.spin2': rd('peer.spin2'), 'peer.spin': rd('peer.spin') }, seconds: 0.13, uart: [{ wire: 'bus', baud: 9600 }] });
    check('system, ONE PROGRAM ON SEVERAL CHIPS, EACH KNOWING WHICH IT IS: four chips on one bus - two P2s and two P1s, each kind running one file - say their _CHIP_ID in turn (20 ms an id): a is 1 and b is 2 by their places, logger is 4 and c is 6 by id=; only the chip called logger takes the #IFDEF _CHIP_LOGGER side; the two with ROLE= say it; nobody drives against another; and each chip\'s id is in what the tool answers',
      r.compiled === true && !r.error && talk(r.uart && r.uart.bus) === 'a:1 b:2 logger:4Lr7 c:6r2' && r.contention.count === 0 && r.chips.a.id === 1 && r.chips.b.id === 2 && r.chips.logger.id === 4 && r.chips.c.id === 6, { talk: talk(r.uart && r.uart.bus), err: r.error, r });
    // a program that names no symbol: compiled once, as alone
    let n = 0; const was = S.PNutTS; S.PNutTS = { extFile: was.extFile, compile() { n++; return was.compile.apply(was, arguments); } };
    const plain = "CON _clkfreq = 20_000_000\nPUB go()\n  pinh(0)\n  repeat\n";
    const r2 = await bench.tool('test_board', { board: 'chip a p2 plain.spin2\nchip b p2 plain.spin2\nchip c p2 plain.spin2\nwire w a.P1 b.P1 c.P1\n', files: { 'plain.spin2': plain }, seconds: 0.001 });
    const n2 = n; n = 0; const r3 = await bench.tool('test_board', { board: 'chip a p2 peer.spin2\nchip b p2 peer.spin2\nwire bus a.P0 b.P0 pullup\n', files: { 'peer.spin2': rd('peer.spin2') }, seconds: 0.001 });
    S.PNutTS = was;
    check('system, A PROGRAM THAT NAMES NO SYMBOL IS COMPILED ONCE FOR ALL ITS CHIPS, one that names _CHIP_ID once for each', r2.compiled === true && n2 === 1 && r3.compiled === true && n === 2, { n2, n, e2: r2.error, e3: r3.error });
    // an error in a chip's program names the chip
    const bad = await bench.tool('test_board', { board: 'chip a p2 peer.spin2\nchip b p2 bad.spin2\nwire bus a.P0 b.P0\n', files: { 'peer.spin2': rd('peer.spin2'), 'bad.spin2': 'PUB go()\n  x := _CHIP_ID +\n' }, seconds: 0.001 });
    check('system, A PROGRAM THAT DOES NOT COMPILE: the chip, its file and the errors are answered', bad.compiled === false && bad.chip === 'b' && bad.file === 'bad.spin2' && bad.errors.length > 0, bad);
  }
  // ── 5. the board's thread against chips kept wholly apart (the reference), with symbols ──
  { const BH = require(path.join(ROOT, 'tools', 'board-headless.js'));
    const b = await BH.make('chip a p2 peer.spin2\nchip logger p1 peer.spin id=3\nwire bus a.P0 logger.P0 pullup\n', { 'peer.spin2': rd('peer.spin2'), 'peer.spin': rd('peer.spin') });
    if (b.errors) check('system, THE REFERENCE BOARD takes the symbols', false, b.errors);
    else { b.run(0.07); check('system, THE REFERENCE BOARD (every chip in a context of its own) is given the same symbols: the same talk', talk(b.said('bus', 9600)) === 'a:1 logger:3L', talk(b.said('bus', 9600))); }
  }
  if (bench.end) bench.end();
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { }
};
if (require.main === module) (async () => {
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name.slice(0, 160) + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 5000))); };
  await module.exports(null, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
