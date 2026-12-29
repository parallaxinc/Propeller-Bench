// The first measurement: the same loops as Spin2 bytecode, as hub-exec PASM and as PASM in the cog, in clocks.
const H = require('./harness.js');
const boot = (body) => `CON _clkfreq = 20_000_000\nPUB go()\n  coginit(${body.includes("orgh") ? "HUBEXEC" : "COGEXEC"} | cogid(), @entry, 0)\nDAT\n${body}`;
const cases = {
  'sum of squares x1000': {
    spin: `PUB go() | i, x, t\n  t := getct()\n  repeat i from 1 to 1000\n    x += i * i\n  t := getct() - t\n  long[$40000] := x\n  long[$40004] := t\n  long[$40FF0] := $600D\n  repeat\n`,
    pasm: `        getct   pr3
        mov     pr0, #0
        mov     pr1, #1
.loop   mov     pr2, pr1
        mul     pr2, pr1
        add     pr0, pr2
        add     pr1, #1
        cmp     pr1, ##1000 wcz
  if_be jmp     #.loop
        getct   pr4
        sub     pr4, pr3
        wrlong  pr0, ##$40000
        wrlong  pr4, ##$40004
        wrlong  ##$600D, ##$40FF0
.stay   jmp     #.stay
` },
  'bit count with ifs x1000': {
    spin: `PUB go() | i, x, t, n\n  t := getct()\n  x := $1234_5678\n  repeat i from 0 to 999\n    if x & 1\n      n++\n    else\n      n += 2\n    x := x ror 1 ^ i\n  t := getct() - t\n  long[$40000] := n + x\n  long[$40004] := t\n  long[$40FF0] := $600D\n  repeat\n`,
    pasm: `        getct   pr3
        mov     pr0, ##$1234_5678
        mov     pr1, #0
        mov     pr2, #0
.loop   testb   pr0, #0 wc
  if_c  add     pr2, #1
  if_nc add     pr2, #2
        ror     pr0, #1
        xor     pr0, pr1
        add     pr1, #1
        cmp     pr1, ##999 wcz
  if_be jmp     #.loop
        getct   pr4
        sub     pr4, pr3
        add     pr2, pr0
        wrlong  pr2, ##$40000
        wrlong  pr4, ##$40004
        wrlong  ##$600D, ##$40FF0
.stay   jmp     #.stay
` },
};
(async () => {
  for (const [name, c] of Object.entries(cases)) {
    const out = [];
    for (const [kind, src] of [['bytecode', 'CON _clkfreq = 20_000_000\n' + c.spin], ['hub-exec', boot('        orgh\nentry\n' + c.pasm)], ['in the cog', boot('        org\nentry\n' + c.pasm)]]) {
      const r = await H.compile('m.spin2', src); const p = H.run(r.binary, p => H.long(p, 0x40FF0) === 0x600D, 40e6);
      out.push(`${kind}: ${H.long(p, 0x40004)} clocks (result ${H.long(p, 0x40000)})`);
    }
    console.log(name + '\n  ' + out.join('\n  '));
  }
})();
