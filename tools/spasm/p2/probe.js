const B = require('../../bench-headless.js');
(async () => {
  const bench = B.create({ dir: require('os').tmpdir() });
  // (1) Spin2 as bytecode: a sum and a product, shown by DEBUG
  const spin = `CON _clkfreq = 20_000_000
VAR long r[4]
PUB go() | i, x
  x := 0
  repeat i from 1 to 100
    x += i * i
  r[0] := x
  r[1] := x / 7
  debug(udec(r[0]), udec(r[1]))
  repeat
`;
  // (2) the same work as hub-exec PASM that takes the cog over from the interpreter; a watcher cog shows the results
  const pasm = `CON _clkfreq = 20_000_000
VAR long stack[32]
PUB go()
  cogspin(newcog, watch(), @stack)
  coginit(cogid(), @entry, @rslt)
PRI watch()
  repeat until done
  debug(udec(rslt[0]), udec(rslt[1]))
  repeat
DAT
rslt    long    0[2]
done    long    0
        orgh
entry   mov     pr0, #0                 ' x  (hub-exec: the code runs where it lies)
        mov     pr1, #1                 ' i
.loop   mov     pr2, pr1
        mul     pr2, pr1                ' 16 x 16 multiply, 2 clocks
        add     pr0, pr2
        add     pr1, #1
        cmp     pr1, #100       wcz
  if_be jmp     #.loop
        wrlong  pr0, ptra[0]
        qdiv    pr0, #7                 ' the CORDIC divides
        getqx   pr2
        wrlong  pr2, ptra[1]
        wrlong  ##-1, ptra[2]
.stay   jmp     #.stay
`;
  for (const [n, s] of [['bytecode', spin], ['hub-exec PASM', pasm]]) { const r = await bench.tool('test_program', { source: s, clocks: 4000000 }); const t = typeof r === 'string' ? r : JSON.stringify(r); console.log('==', n, '\n' + t.slice(0, 900)); }
  process.exit(0);
})();
