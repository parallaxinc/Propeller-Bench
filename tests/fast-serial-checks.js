// v208: Chip's fast_serial.spin2 - a byte at sysclock/1 (30 ns at 333 MHz) every 20 ms, the TX pin set up again with
// WRPIN before every byte - "doesn't show anything on the trace and scope". Three faults: the WRPIN emptied the
// pin's unsent-to-the-trace words (the edges of all but the last byte were lost); the Scope searched only its last
// two windows for a trigger (a 30 ns burst every 20 ms was never there) and sampled a long stretch of a transmit
// pin at 4,000 points; and (since v205) live_p2 could not press a button of the shut Tools area.
// Called from run.js; also alone.
const path = require('path'), fs = require('fs');
module.exports = async function fastSerialChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2tools);
  const src = fs.readFileSync(path.join(__dirname, 'fixtures', 'fast_serial.spin2'), 'utf8');
  const r = await pg.evaluate(async src => {
    const B = PropellerBench, L = (a, x) => B.tool('live_p2', { action: a, ...(x || {}) }), o = {};
    B.open('fast_serial.spin2', src, { replace: true }); document.getElementById('bp-debug').checked = true;
    const t = await B.tool('test_program', { clocks: 30000000, debug: true });
    o.ok = t.compiled; o.sent = t.otherSerial && t.otherSerial['25']; o.p25 = (t.pins || []).find(p => p.pin === 25);
    o.edges = (await B.tool('inspect_run', { what: 'pins', pins: [25], max: 60 })).edges.P25;
    spin2tools.show(false);
    o.start = await L('start'); await new Promise(r => setTimeout(r, 1500));
    o.set = (await L('scope_set', { channels: [25], time_div: 2e-8, volts_div: 2, trigger: { channel: 1, edge: 'falling', level: 1.3 }, mode: 'normal' })).set;
    o.win = !!document.querySelector('#sc-win') && document.querySelector('#sc-win').getBoundingClientRect().width > 0; o.tools = spin2tools.shown;
    for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 250)); o.scope = await L('scope'); if (o.scope.triggered) break; }
    await L('stop'); document.getElementById('bp-debug').checked = false; document.querySelector('#sc-win .x, #sc-win .sc-x, #sc-win button[title^="Close"]')?.click(); spin2tools.show(false);
    return o;
  }, src);
  const e = Array.isArray(r.edges) ? r.edges : (r.edges && r.edges.first) || [];
  check('fast_serial.spin2 (a byte at sysclock/1 every 20 ms, WRPIN before each): a private run\'s pin log keeps every byte\'s edges on P25 - five bytes, $00..$04, each from its start bit to its stop bit 9 clocks on - not just the last byte\'s',
    r.ok && r.sent === '<$0><$1><$2><$3><$4>' && r.p25 && r.p25.edges >= 16 && e.filter(x => x[1] === 0).length >= 8 && e.some(x => x[0] > 800000 && x[0] < 900000 && x[1] === 0) && e.some(x => x[0] > 27000000 && x[1] === 0), { sent: r.sent, p25: r.p25, e });
  check('fast_serial.spin2 on the Virtual P2: live_p2 scope_set opens the Scope though the Tools area was shut (it opens), and in Normal mode the Scope triggers on P25\'s falling edge - a 30 ns burst every 20 ms - and shows the byte (0 V to 3.3 V in a 200 ns window)',
    r.set && r.win && r.tools && r.scope && r.scope.triggered && r.scope.channels[0].lowest === 0 && r.scope.channels[0].highest === 3.3 && Math.abs(r.scope.window_seconds - 2e-7) < 1e-9 && !errs.length, { set: r.set, win: r.win, tools: r.tools, scope: r.scope, start: r.start, errs });
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1200, height: 800 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 3000))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
