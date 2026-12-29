// (v247) ONE SHAPE: every field the simulated chips, their cogs and their smart pins ever get is there from the
// constructor on. The engine that runs the page looks a field up fast only while the objects it meets at a place in
// the code all have the same fields in the same order; a field added later, on one cog and not another, makes every
// such place slow for good. By v246 thirteen fields of the P2's cog and fourteen of the chip had come in that way
// since the rule was first kept (src/p2sim.js, Cog's constructor): a Spin2 program with DEBUG ran at 19 MHz where it
// runs at 45, and a copied chip (the thread's cloneSim) ran at a fifth of its speed.
// This unit runs programs of many kinds and fails when a field has appeared that the constructor did not make, when a
// copy differs from a new chip in its fields or their order, or when the thread names a field of the chip
// that the constructor does not have.   Called from run.js; also alone: node tests/shape-checks.js
const fs = require('fs'), path = require('path');
module.exports = async function shapeChecks(ctx, DIST, check) {
  const root = path.join(__dirname, '..');
  const { variants, compile } = require(path.join(root, 'tools', 'bench-jobs.js')), P2 = require(path.join(root, 'src', 'p2sim.js'));
  const keys = o => Object.keys(o).join(' ');
  const fresh = new P2(), K = { chip: keys(fresh), cog: keys(fresh.cogs[0]), smart: keys(fresh.smart[0]), fq: keys(fresh.cogs[0].fq) };
  const late = { chip: new Set(), cog: new Set(), smart: new Set(), fq: new Set(), se: new Set(), xacc: new Set() };
  const more = (set, o, k0) => { if (o) for (const k of Object.keys(o)) if (!k0.includes(k)) set.add(k); };
  const K0 = { chip: K.chip.split(' '), cog: K.cog.split(' '), smart: K.smart.split(' '), fq: K.fq.split(' ') };
  const look = p => { more(late.chip, p, K0.chip.concat('startCog')); for (const c of p.cogs) { more(late.cog, c, K0.cog); more(late.fq, c.fq, K0.fq); if (c.xacc && Object.keys(c.xacc).length !== 10) late.xacc.add(keys(c.xacc)); for (const e of c.se || []) if (e && Object.keys(e).length !== 4) late.se.add(keys(e)); } for (const s of p.smart) more(late.smart, s, K0.smart); };
  // the thread's copy of the chip, as the thread has it
  const ws = fs.readFileSync(path.join(root, 'src', 'p2sim-worker.js'), 'utf8'), a = ws.indexOf('const COPY_SKIP = '), b = ws.indexOf('// the cog to show when stopping');
  const cloneSim = new Function('P2Sim', ws.slice(a, b) + '; return cloneSim;')(P2);
  const copyBad = [];
  const sameCopy = (p, name) => { const q = cloneSim(p); if (keys(q) !== keys(p)) copyBad.push(name + ': chip'); p.cogs.forEach((c, i) => { if (keys(q.cogs[i]) !== keys(c)) copyBad.push(name + ': cog ' + i); if (keys(q.cogs[i].fq) !== keys(c.fq)) copyBad.push(name + ': fq ' + i); }); p.smart.forEach((s, i) => { if (keys(q.smart[i]) !== keys(s)) copyBad.push(name + ': smart pin ' + i); }); if (q.cogs[0].p2 !== q) copyBad.push(name + ': the cog of a copy belongs to another chip'); return q; };
  let ran = 0, t0 = Date.now(), same = true;
  const run = (bin, name, v) => { const p = new P2(); let out = ''; p.onSerial = (pin, c) => { if (pin === 62) out += String.fromCharCode(c); };
    if (v) { p.setWires(v.wires); for (const h of v.highs) p.setInput(h, 1); }
    p.load(bin); let q = null, outQ = '', n = 0;
    while (!/BENCH DONE/.test(out) && p.now < 3e7) { p.run(p.now + 2e6); look(p); p.log.length = 0;
      if (++n === 3) { q = sameCopy(p, name); q.onSerial = (pin, c) => { if (pin === 62) outQ += String.fromCharCode(c); }; outQ = out; }      // (a copy taken on the way: it must go on as the original does)
      else if (q) { q.run(p.now); look(q); q.log.length = 0; if (q.now !== p.now || outQ !== out || q.cogs.some((c, i) => c.instructions !== p.cogs[i].instructions)) same = false; } }
    ran++; };
  for (const f of ['ArrayTiming1', 'HubTimingProbe', 'LongStoreCopyTiming']) run(new Uint8Array(fs.readFileSync(path.join(__dirname, 'tq', f + '.binary'))), f);
  const all = fs.readdirSync(path.join(root, 'bench')).filter(f => /^bench\d+\.spin2$/.test(f)).sort((x, y) => parseInt(x.slice(5)) - parseInt(y.slice(5)));
  for (let i = 0; i < all.length; i += 6) { const v = variants(all[i].replace('.spin2', ''))[0]; run(await compile(v), v.name, v); }
  const said = Object.entries(late).filter(([, s]) => s.size).map(([k, s]) => k + ': ' + [...s].join(' '));
  check(`one shape: ${ran} programs of many kinds (DEBUG, smart pins, streamers, events, locks) leave the P2 chip, its cogs, its smart pins and its FIFOs with the fields their constructors gave them and no other (${((Date.now() - t0) / 1000).toFixed(0)} s)`, !said.length, said);
  check('one shape: a copy of the chip has the fields of a new chip in the same order (chip, cogs, smart pins, FIFOs), its cogs are its own, and it goes on as the original does (the same clocks, instructions and serial output)', !copyBad.length && same, { copyBad: copyBad.slice(0, 8), same });
  // what the thread and the board put on a chip by name
  const names = new Set(); for (const f of ['p2sim-worker.js', 'vboard.js', 'vboard-worker.js']) for (const m of fs.readFileSync(path.join(root, 'src', f), 'utf8').matchAll(/\b(?:p2|q)\.([A-Za-z_]\w*)\s*(?:\|\|=|\?\?=|=(?!=))/g)) names.add(m[1]);
  const stray = [...names].filter(n => !K0.chip.includes(n) && n !== 'startCog' && n !== 'length');      // (q.length: an array of the thread's own)
  check('one shape: every field the P2\'s thread sets on the chip is one its constructor made', !stray.length, stray);
  // (v248) QMUL as a plain 64-bit product (P2.CORDIC.mul) against the CORDIC's own sections (P2.CORDIC.exact), which it stands in for
  { const C = P2.CORDIC; let bad = 0, n = 0; const t = (x, y) => { n++; const r = C.exact(0, x, y, 0), m = C.mul(x, y); if (r.x !== m.x || r.y !== m.y) bad++; };
    const E = [0, 1, 2, 3, 0xFFFF, 0x10000, 0x10001, 0x7FFFFFFF, 0x80000000, 0x80000001, 0xFFFFFFFE, 0xFFFFFFFF, 0xAAAAAAAA, 0x55555555]; for (const x of E) for (const y of E) t(x, y);
    let sd = 0x1234567; const rnd = () => { sd ^= sd << 13; sd ^= sd >>> 17; sd ^= sd << 5; return sd >>> 0; };
    for (let i = 0; i < 1e6; i++) { const k = i & 3, x = rnd(), y = rnd(); t(k === 1 ? x >>> 16 : k === 2 ? (x | 0xFFFF0000) >>> 0 : x, k === 3 ? y >>> 20 : y); }
    check(`QMUL worked out as a 64-bit product gives what the CORDIC's sections give, X and Y, on ${n.toLocaleString('en-US')} pairs (the edges and a million others)`, bad === 0, { bad }); }
  // the P1
  const { P1 } = require(path.join(root, 'src', 'p1sim.js')), OpenSpin = require(path.join(root, 'vendor', 'openspin.browser.js'));
  const rom = new Uint8Array(fs.readFileSync(path.join(__dirname, 'p1rtl', 'p1rom.bin'))), f1 = new P1(), k1 = Object.keys(f1), kc = Object.keys(f1.cogs[0]), late1 = new Set(), bad1 = [];
  for (const name of ['alu', 'counters', 'hub', 'jumps', 'video', 'serial']) {
    const src = fs.readFileSync(path.join(__dirname, 'p1rtl', 'progs', name + '.spin')), p = new P1(); p.setRom(rom); p.setEeprom(OpenSpin.compile({ [name + '.spin']: src }, name + '.spin', { eeprom: true }).binary);
    p.run(3e6); const q = p.clone(); p.run(2e5); q.run(2e5);
    for (const o of [p, q]) { for (const k of Object.keys(o)) if (!k1.includes(k)) late1.add(k); for (const c of o.cogs) for (const k of Object.keys(c)) if (!kc.includes(k)) late1.add('cog.' + k); }
    if (q.clk !== p.clk || q.cnt !== p.cnt || q.pinOut !== p.pinOut || q.cogs.some((c, i) => c.p !== p.cogs[i].p || c.m !== p.cogs[i].m)) bad1.push(name);
  }
  check('one shape: six P1 programs leave the P1 chip and its cogs with the fields their constructors gave them, and a copy goes on as the original does', !late1.size && !bad1.length, { late: [...late1], differs: bad1 });
};
if (require.main === module) (async () => {
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 3000))); };
  await module.exports(null, null, check); console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
