// (v267-pre12) A STREAMER COMMAND BUFFERED BEHIND ONE THAT NEVER ENDS. Found 30 Dec 2026 while writing a starter program: XINIT of a DDS command with
// a count of $FFFF (for ever), then XCONT of another - which waits in the buffer for ever - and a SECOND XCONT: the run stopped with "The number Infinity
// cannot be converted to a BigInt" (xFlush ran the DDS on a command whose start is Infinity). Fixed in v267-pre9 (src/p2sim.js xFlush); this is its check.
// Called from run.js; also alone.
module.exports = async function ddsQueueChecks(ctx, DIST, check) {
  const SRC = "CON _clkfreq = 20_000_000\nPUB go()\n  coginit(1, @play, 0)\n  repeat\n    waitms(1)\nDAT           org\nplay          wrpin   ##P_DAC_990R_3V | P_OE | 1 << 8, #16\n              dirh    #16\n              setxfrq ##$0800_0000\n              xinit   dds, #0\n              xcont   dds, #0\nagain         waitx   ##20_000\n              add     f, ##1000\n              setxfrq f\n              xcont   dds, #0\n              jmp     #again\nf             long    $0800_0000\ndds           long    X_DDS_GOERTZEL_SINC1 | X_DACS_0_0_0_0 | $FFFF\n";
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto(DIST); await page.waitForFunction(() => window.editor && window.PropellerBench);
  const r = await page.evaluate(async src => { const T = (t, a) => PropellerBench.tool(t, a || {});
    PropellerBench.open('ddsq.spin2', src, { top: true, replace: true }); await new Promise(r => setTimeout(r, 400));
    const a = await T('test_program', { clocks: 400000 }), b = await T('continue_run', { clocks: 400000 }), e = await T('inspect_run', { what: 'pins', pins: [16], max: 400 });
    return { compiled: a.compiled, err: a.error || b.error || null, clocks: b.clocks, cog1: (b.cogs || []).find(c => c.id === 1), edges: ((e.edges || {}).P16 || []).length }; }, SRC);
  check('The streamer, a DDS command buffered behind one that never ends - XINIT of a DDS command for ever, XCONT of another and then XCONT again in a loop: the run goes on through 800,000 clocks with no error (it stopped with "Infinity cannot be converted to a BigInt"), and cog 1 stands waiting at its second XCONT, as on the chip (the buffer never empties)',
    r.compiled === true && !r.err && r.clocks === 800000 && !!r.cog1 && r.cog1.running === true && r.cog1.waiting === true && !errs.length, JSON.stringify(r) + ' ' + errs.join(' | '));
  await page.close();
};
