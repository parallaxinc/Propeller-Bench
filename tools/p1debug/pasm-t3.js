// under the PASM build: Spin cogs still start and stop; a PASM program with no room is started plain; coginit of a named cog; the RC clock
const { make, PB } = require('./harness.js'); const fs = require('fs');
(async () => {
  const S1 = fs.readFileSync(PB + '/tests/p1/dbg/session.spin', 'utf8'), LED = fs.readFileSync(PB + '/tests/p1/dbg/session_led.spin', 'utf8');
  let h = await make({ 'session.spin': S1, 'session_led.spin': LED }, 'session.spin', { pasm: true });
  const bl = S1.split('\n').findIndex(l => /t := a \+ b/.test(l)) + 1;
  await h.s.start([['session.spin', bl]]); let st = await h.waitStop();
  console.log('spin stop under the PASM build', st && { cog: st.cog, line: st.line, frames: st.frames.map(f => f.name) }, 'images', h.s.images.length, 'retries', h.s.retries);
  await h.s.stepCog(st.cog, 'out'); await h.sleep(300); st = await h.waitStop(); console.log('  out ->', st && st.line); h.stop();

  const big = `CON _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
VAR long v[4]
PUB main
  coginit(3, @small, @v)
  cognew(@big, @v[1])
  repeat
    v[2]++
DAT
        org 0
small   add c1, #1
        wrlong c1, par
        jmp #small
c1      long 0
        org 0
big     add c2, #1
        wrlong c2, par
        jmp #big
c2      long 0
pad     res 480
`;
  h = await make({ 'big.spin': big }, 'big.spin', { pasm: true }); const s = h.s;
  console.log('images', s.images.map(i => [i.hub, i.top, i.ok, i.why]));
  const ln = big.split('\n').findIndex(l => /wrlong c1/.test(l)) + 1;
  await s.start([['big.spin', ln]]); st = await h.waitStop(x => x.pasm);
  console.log('named cog', st && { cog: st.cog, pc: st.pc, line: st.line }, 'c1', st && await s.preg(st.cog, 3));
  const vb = h.map.objects.find(o => h.map.files[o.file].toLowerCase().startsWith('big')).vbase; const v = async () => { const b = await s.rd(vb, 12); return [0, 4, 8].map(i => (b[i] | b[i + 1] << 8 | b[i + 2] << 16 | b[i + 3] << 24) >>> 0); };
  const a = await v(); await h.sleep(300); const b = await v(); console.log('v (cog 3 held, big running plain, spin running)', a, b, 'pcogs', [...s.pcogs.keys()]);
  await s.setBreakpoints([]); await s.pgo(3); await h.sleep(200); const c = await v(); await h.sleep(200); const d = await v(); console.log('after go', c, d, 'stopped', s.pstopped.size);
  h.stop();

  const rc = fs.readFileSync(__dirname + '/pasm1.spin', 'utf8').replace(/CON[\s\S]*?VAR/, 'VAR');
  h = await make({ 'rc.spin': rc }, 'rc.spin', { pasm: true, freq: 13_700_000 });
  console.log('rc link', h.s.link); const l2 = rc.split('\n').findIndex(l => /wrlong\s+count, par/.test(l)) + 1;
  await h.s.start([['rc.spin', l2]]); st = await h.waitStop(x => x.pasm, 60000); console.log('rc stop', st && { cog: st.cog, pc: st.pc }, st && await h.s.pregs(st.cog, 18, 3), 'retries', h.s.retries, '/', h.s.asked);
  if (st) { await h.s.pstep(st.cog); await h.s.pstep(st.cog); console.log('  pc', st.pc); }
  h.stop();
})().catch(e => { console.error(e); process.exit(1); });
