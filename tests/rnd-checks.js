// (v242-pre3) THE HUB WINDOW'S RND BOX. Chip, 8 Dec 2026, of the Hub window: "We should have an RND box in here, too."
// The box shows the hub's random generator (xoroshiro128**, a step every clock) as its 64 bits at the window's clock,
// and the cogs' table has what GETRND gives each cog at that clock. Called from run.js; alone: node tests/rnd-checks.js
const path = require('path'), fs = require('fs');
module.exports = async function rndChecks(ctx, DIST, check) {
  const { compile, P2Sim } = require('./simrun.js');
  const r = await compile("DAT org\nloop getrnd r\n nop\n nop\n djnz n, #loop\n hubset ##$8000_1234\nagain getrnd r\n jmp #again\nr long 0\nn long 200\n"), p = new P2Sim(); p.load(r.binary);
  const ra = 8;                 // (r is the program's long 8: six instructions, the ## prefix one more, two more after)
  let last = 0, got = 0, same = 0, seeded = -1, differ = 0; const T0 = Math.floor(p.now), words = new Set(); let v0 = null, prev = null;
  for (let t = T0 + 1; t < T0 + 4000; t++) { p.run(t); const v = p.sysView('hub'), cur = p.cogs[0].reg[ra] >>> 0;
    if (prev && (v.rnd.lo !== prev.lo || v.rnd.hi !== prev.hi)) differ++; prev = v.rnd; if (!v0) v0 = v;
    if (cur !== last) { last = cur; got++; if (v.cogs[0].rnd === cur) same++; }
    if (seeded < 0 && v.rnd.seeds) seeded = t; }
  const v = p.sysView('hub'); for (const c of v.cogs) words.add(c.rnd);
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'syswin.js'), 'utf8');
  check('the Hub window has an RND box (v242-pre3; Chip: "We should have an RND box in here, too"): the hub\'s random generator at the window\'s clock - its 64 bits, a new value every clock - and the cogs\' table says what GETRND gives each cog now (each its own 32 of the 64: eight different words); a program doing GETRND again and again gets, every time, the word the window showed for cog 0 at that clock; and a HUBSET with bit 31 set is said in the box with its value and its clock',
    got > 300 && same === got && differ > 3900 && words.size === 8 && v0.rnd.seeds === 0 && seeded > T0 && v.rnd.seeds === 1 && v.rnd.seedD === 0x1234 && Math.abs(v.rnd.seedT - seeded) <= 8 && /box\('Xoroshiro128\*\*'/.test(src) && /GETRND now/.test(src),
    { got, same, differ, words: words.size, seeded, rnd: v.rnd, T0 });
};
if (require.main === module) (async () => {
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got))); };
  await module.exports(null, null, check); console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
