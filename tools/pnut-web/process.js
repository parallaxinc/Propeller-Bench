// Stand-in for Node's `process` in the browser build of PNut-TS: collects what the compiler prints.
const out = { text: '' };
const stream = which => ({
  write(s) { out.text += s; (proc._sink || (() => {}))(which, s); return true; },
  on() { return this; },
  isTTY: false
});
const proc = {
  _out: out,
  _sink: null,
  stdout: stream('out'),
  stderr: stream('err'),
  env: {},
  argv: ['browser', 'pnut-ts.js'],
  execPath: '',
  platform: 'browser',
  version: 'v22.0.0',
  versions: {},
  exitCode: 0,
  cwd: () => '/work',
  exit(code) { const e = new Error('process.exit(' + code + ')'); e.exitCode = code; throw e; },
  on() { return proc; },
  nextTick: (fn, ...a) => queueMicrotask(() => fn(...a)),
  hrtime: Object.assign(() => [0, 0], { bigint: () => BigInt(Math.round(performance.now() * 1e6)) }),
  memoryUsage: () => ({ heapUsed: 0, rss: 0 })
};
module.exports = proc;
