// two Spin cogs starting PASM cogs at the same moment (one scratch copy between them); eight starts in a row
const { make } = require('./harness.js');
const src = `CON _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
VAR long v[8], stk[40], go
PUB main | i
  cognew(second, @stk)
  waitcnt(clkfreq / 100 + cnt)
  go := cnt + 400_000
  waitcnt(go)
  repeat i from 0 to 2
    cognew(@prog, @v[i])
  repeat
PRI second | i
  repeat until go
  waitcnt(go)
  repeat i from 3 to 5
    cognew(@prog, @v[i])
  repeat
DAT
        org 0
prog    add c, #1
        wrlong c, par
        mov t, par
        jmp #prog
c       long 0
t       res 1
`;
(async () => {
  const h = await make({ 'two.spin': src }, 'two.spin', { pasm: true }), s = h.s;
  await s.start([]); await h.sleep(2500);
  const vb = h.map.objects.find(o => /two/i.test(h.map.files[o.file])).vbase, b = await s.rd(vb, 32), v = []; for (let i = 0; i < 8; i++) v.push((b[i * 4] | b[i * 4 + 1] << 8 | b[i * 4 + 2] << 16 | b[i * 4 + 3] << 24) >>> 0);
  await h.sleep(300); const b2 = await s.rd(vb, 24), v2 = []; for (let i = 0; i < 6; i++) v2.push((b2[i * 4] | b2[i * 4 + 1] << 8 | b2[i * 4 + 2] << 16 | b2[i * 4 + 3] << 24) >>> 0);
  console.log('six PASM cogs from two Spin cogs at once: all counting', v2.every((x, i) => x > v[i] && v[i] > 0), v, v2, 'pcogs', [...s.pcogs.keys()], 'retries', s.retries, h.log);
  h.stop();
})().catch(e => { console.error(e); process.exit(1); });
