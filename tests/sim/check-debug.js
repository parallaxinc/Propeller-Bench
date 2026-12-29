// Runs tests/sim/debug.spin2 compiled WITH DEBUG on the simulator: the real Spin2 debugger (prepended by the
// compiler) handles every DEBUG through the debug interrupt and sends text out of P62.
const { compile, P2Sim } = require('../simrun.js');
const fs = require('fs'), path = require('path');
module.exports = async function check() {
  const r = await compile(fs.readFileSync(path.join(__dirname, 'debug.spin2'), 'latin1'), { debug: true });
  const p = new P2Sim(); let out = '';
  p.onSerial = (pin, b) => { if (pin === 62) out += String.fromCharCode(b); };
  p.load(r.binary);
  for (let i = 0; i < 40 && !/ pasm x/.test(out); i++) p.run(p.now + p.freq * 0.01);
  const lines = out.split('\r\n').filter(Boolean);
  const want = [
    'Cog0  INIT $0000_0000 $0000_0000 load',
    /^Cog0 {2}INIT \$0000_0FA8 \$0000_[0-9A-F]{4} jump$/,
    'Cog0  Hello i = 1',
    'Cog0  Hello i = 2',
    'Cog0  float f = 3.141590e+00 arr @arr = 10 -20 30 40',
    'Cog0  @msg = "text" i = $0000_0003 -42 = -42 5 = %00000101',
    /^Cog1 {2}INIT \$0000_0FA8 \$0000_[0-9A-F]{4} jump$/,
    'Cog1  worker n = 1',
    'Cog1  worker n = 2',
    /^Cog1 {2}INIT \$0000_[0-9A-F]{4} \$0000_0000 load$/,   // the worker has stopped, so cog 1 is reused
    'Cog1  pasm x = 123 #$5A = $5A',
  ];
  const bad = want.filter((w, i) => !(w instanceof RegExp ? w.test(lines[i] || '') : lines[i] === w));
  return { ok: bad.length === 0 && lines.length === want.length, lines };
};
if (require.main === module) module.exports().then(r => console.log(r));
