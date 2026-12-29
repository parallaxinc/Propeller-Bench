// The Propeller Tool's examples both ways: node tools/spasm/p2/suite.js "<Propeller Tool folder>/Examples"
// Each program runs as bytecode and compiled, DEBUG on, in the app's own test_program; the DEBUG text must be the same
// as far as both got (the compiled one gets further). Programs that print the counter or random numbers cannot be compared.
const path = require('path'); const { debugBoth } = require('./dbg.js');
const LIST = [['DEBUG_demo', 20e6], ['DEBUG_Simple_Demo1', 20e6], ['DEBUG_term', 20e6], ['DEBUG_scope', 6e6], ['DEBUG_scope2', 6e6], ['DEBUG_scope3', 6e6], ['DEBUG_Simple_FFT', 3e6], ['DEBUG_FFT_Demo', 20e6],
  ['DEBUG_BITMAP_Doc_Demo', 20e6], ['DEBUG_BITMAP_HSV16_Demo', 20e6], ['DEBUG_BITMAP_polar16_Demo', 6e6], ['DEBUG_logic', 2e6], ['DEBUG_plot_eggbeater', 1e6], ['DEBUG_PLOT_HubRAM', 1e6], ['DEBUG_Simple_Demo2', 2e6], ['floating_point_demo', 30e6]];
(async () => { const dir = process.argv[2]; let ok = 0;
  for (const [n, c] of LIST) { let r; try { r = await debugBoth(path.join(dir, n + '.spin2'), c); } catch (e) { console.log(n.padEnd(28) + 'ERROR ' + e.message); continue; }
    if (r.same) ok++; console.log(n.padEnd(28) + (r.same ? 'the same, ' + r.lines + ' lines' : 'DIFFERENT (' + r.ta.split('\n').length + ' / ' + r.tb.split('\n').length + ' lines' + (r.a.debugOutputTruncated || r.b.debugOutputTruncated ? ', cut short' : '') + ')') + '   ' + r.report.methods.map(m => m.name + ':' + m.where).join(' ')); }
  console.log(ok + ' of ' + LIST.length + ' the same'); process.exit(0); })();
