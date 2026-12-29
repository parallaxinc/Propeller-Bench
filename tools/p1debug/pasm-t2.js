const { make } = require('./harness.js'); const fs = require('fs');
const src = fs.readFileSync(__dirname + '/pasm1.spin', 'utf8'), L = re => src.split('\n').findIndex(l => re.test(l)) + 1;
(async () => {
  const h = await make({ 'pasm1.spin': src }, 'pasm1.spin', { pasm: true }), s = h.s;
  console.log('images', s.images.map(i => ({ hub: i.hub, top: i.top, ok: i.ok, why: i.why, n: i.lines.length, written: [...i.written] })));
  const im = s.images[0], reg = n => im.lines.find(l => l.label === n).cog;
  let t = Date.now(); await s.start([['pasm1.spin', L(/wrlong\s+count, par/)]]);
  let st = await h.waitStop(x => x.pasm); console.log('stop', st && { cog: st.cog, pc: st.pc, line: st.line }, Date.now() - t, 'ms; asked', s.asked, 'retries', s.retries);
  if (!st) { console.log(h.log, 'pcogs', [...s.pcogs.values()]); h.stop(); return; }
  const c = st.cog, show = async tag => { const r = await s.pregs(c, reg('count'), 4), f = await s.pflags(c); console.log(tag, 'pc', st.pc, 'line', st.line, 'count acc dbl n', r.join(' '), 'flags', JSON.stringify(f)); };
  await show('at bp');
  for (let i = 0; i < 14; i++) { await s.pstep(c); await show('step'); }
  console.log('shared in hub', (await s.rd(s.map.objects[0].vbase !== undefined ? 0 : 0, 0), 'n/a'));
  t = Date.now(); await s.pgo(c); st = await h.waitStop(x => x.pasm); await show('after go (' + (Date.now() - t) + ' ms)');
  await s.pgo(c); st = await h.waitStop(x => x.pasm); await show('after go');
  // over the call
  await s.pstep(c); await show('step'); t = Date.now(); await s.pstep(c, 'over'); st = await h.waitStop(x => x.pasm); await show('over (' + (Date.now() - t) + ' ms)');
  console.log('asked', s.asked, 'retries', s.retries, 'log', h.log);
  h.stop();
})().catch(e => { console.error(e); process.exit(1); });
