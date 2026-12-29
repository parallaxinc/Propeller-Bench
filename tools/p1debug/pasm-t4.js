// a breakpoint on a RET; one on an instruction the program rewrites; both off again and the program is unharmed
const { make } = require('./harness.js'); const fs = require('fs');
const src = fs.readFileSync(__dirname + '/pasm1.spin', 'utf8').replace("  if_nc mov     acc, #0\n", "  if_nc mov     acc, #0\n        movs    patched, #5\npatched mov     n, #0\n");
const L = re => src.split('\n').findIndex(l => re.test(l)) + 1;
(async () => {
  const h = await make({ 'p.spin': src }, 'p.spin', { pasm: true }), s = h.s, im = s.images[0], reg = n => im.lines.find(l => l.label === n).cog;
  console.log('written', [...im.written], 'rets', [...im.rets]);
  await s.start([['p.spin', L(/^twice_ret/)], ['p.spin', L(/^patched/)]]);
  let st = await h.waitStop(x => x.pasm); const c = st.cog;
  const show = async t => console.log(t, 'pc', st.pc, 'line', st.line, 'count dbl', await s.preg(c, reg('count')), await s.preg(c, reg('dbl')), 'cant', st.cant);
  await show('stop 1 (the RET)'); await s.pstep(c); await show('  step'); await s.pstep(c); await show('  step');
  for (let i = 0; i < 3; i++) { await s.pgo(c); st = await h.waitStop(x => x.pasm); await show('go ->'); }
  await s.setBreakpoints([]); console.log('planted after clearing', [...st.planted.keys()], 'twice_ret now', (await s.preg(c, reg('twice_ret'))).toString(16));
  await s.pgo(c); await h.sleep(400); console.log('stopped', s.pstopped.size);
  await s.setBreakpoints([['p.spin', L(/wrlong\s+count, par/)]]); await h.sleep(300); console.log('set while running: stopped', s.pstopped.size, '(it takes effect at its next stop)');
  h.stop();
})().catch(e => { console.error(e); process.exit(1); });
