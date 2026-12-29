const { compile, P2Sim } = require('../simrun.js');
const fs = require('fs'), path = require('path');
module.exports = async function check(log = console.log) {
  const r = await compile(fs.readFileSync(path.join(__dirname, 'cogs.spin2'), 'latin1'));
  const p = new P2Sim(); p.load(r.binary);
  for (let i = 0; i < 400 && p.rdL(0x7F000 + 400) !== 0xC0DE; i++) p.run(p.now + 2e6);
  const got = i => p.rdL(0x7F000 + i * 4);
  const rev = x => { let v = 0; for (let i = 0; i < 32; i++) v |= ((x >>> i) & 1) << (31 - i); return v >>> 0; };
  const exp = { 0: 1, 1: 50, 2: 1 /* the worker cog has finished, so cog 1 is free again */, 4: 0,
    40: 1234, 41: 0, 42: 1, 43: 30, 44: 15, 45: 300, 46: 205, 47: 0x34, 48: 0x1234567F, 49: rev(0x1234567F), 50: 12, 51: 27,
    52: 0x100, 53: (-12345 * 100) >>> 0, 54: 142857, 55: 1, 56: 411, 57: 822, 58: (-25) >>> 0, 59: (-5) >>> 0, 60: 3, 61: 0x78563412,
    62: 100, 63: 205, 64: 300, 65: 0, 66: 0x600D };
  let bad = 0;
  if (got(3) < 50 || got(3) > 52) { bad++; log(`  #3: waitus(250) measured ${got(3) * 100} clocks`); }
  for (const [k, e] of Object.entries(exp)) { const g = got(+k); if (g !== (e >>> 0)) { bad++; log(`  #${k}: got ${g | 0} ($${g.toString(16)}), expected ${e | 0} ($${(e >>> 0).toString(16)})`); } }
  const pin16 = p.log.filter(e => ((e.d0 >>> 16) & 1)).map(e => (e.o0 >>> 16) & 1);
  return { total: Object.keys(exp).length, bad, done: got(100) === 0xC0DE, pin16: pin16.join(''), cogs: p.cogs.map(c => c.running ? 1 : 0).join('') };
};
if (require.main === module) module.exports().then(r => console.log(r));
