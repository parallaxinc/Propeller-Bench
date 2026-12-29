// ─────────────────────────────────────────────────────────────
//  THE SLEEP METER (lane 10, 25 Dec 2026): where a unit's seconds go. Loaded in front of a run -
//      SLEEP_METER=out.json node --require ./tests/flake/sleep-meter.js tests/run.js
//  (tests/flake/slowest.js does that for the slowest units and prints the table) - it counts, for every page:
//    FIXED SLEEPS      page.waitForTimeout(ms): the seconds asked for, how many, and from which line of which test
//    WAITS FOR A THING page.waitForFunction / waitForSelector / waitForEvent ...: the seconds they took
//  A fixed sleep is time every run pays whether the page needed it or not, and under load it is the first thing
//  to be too short; a wait for the thing is neither. What is left of a unit's seconds is work: the page loading,
//  the compilers, the chips, the test's own evaluate calls.
//  It changes nothing of what the run does: each call goes on to playwright's own as it was. Not counted: a sleep
//  made in the page itself (setTimeout inside an evaluate) and Node's own setTimeout in a test.
// ─────────────────────────────────────────────────────────────
const Module = require('module'), fs = require('fs'), path = require('path');
const T = path.join(__dirname, '..') + path.sep;
const tot = { sleeps: 0, sleep_ms: 0, waits: 0, wait_ms: 0, sites: {} };
// the line of a test that asked: the first frame of the stack that is a file of tests/ (not this one). Where that frame
// is a test's own one-line sleep (const wait = ms => pg.waitForTimeout(ms)), the line that CALLED it is the one named,
// with the helper's name: "lane-2-values-checks.js:118 (wait)".
const srcs = new Map(), lineOf = (f, n) => { if (!srcs.has(f)) { try { srcs.set(f, fs.readFileSync(f, 'utf8').split('\n')); } catch (e) { srcs.set(f, []); } } return srcs.get(f)[n - 1] || ''; };
const site = () => { const fr = []; for (const l of String(new Error().stack).split('\n').slice(2)) { const m = /^at (?:async )?(?:([\w$.<>]+) )?\(?((?:\/|[A-Za-z]:\\)[^():]+):(\d+):\d+\)?$/.exec(l.trim()); if (m && m[2].startsWith(T) && !m[2].includes(path.sep + 'flake' + path.sep)) fr.push({ fn: (m[1] || '').split('.').pop(), file: m[2], line: +m[3] }); }
  if (!fr.length) return '?';
  const a = fr[0], b = fr[1], helper = a.fn && /^[\w$]+$/.test(a.fn) && new RegExp('\\b' + a.fn.replace(/\$/g, '\\$') + '\\s*=\\s*(?:async\\s*)?\\(?\\s*[\\w$]*\\s*\\)?\\s*=>\\s*[\\w$.]+\\.waitForTimeout\\(').test(lineOf(a.file, a.line));
  return helper && b ? path.basename(b.file) + ':' + b.line + ' (' + a.fn + ')' : path.basename(a.file) + ':' + a.line; };
// A page's waits are its main frame's (page.waitForTimeout calls the frame's): they are counted at the FRAME, once; of a
// page's own only waitForEvent is counted. (Two waits at once - a click awaited beside the event it causes - are both
// counted for their whole length: the seconds waited can then be more than the clock's.)
function meter(obj, only) {
  const P = obj && Object.getPrototypeOf(obj); if (!P || Object.prototype.hasOwnProperty.call(P, '__metered')) return; Object.defineProperty(P, '__metered', { value: true });
  if (!only && typeof P.waitForTimeout === 'function') { const was = P.waitForTimeout; P.waitForTimeout = function (ms) { const s = site(), e = tot.sites[s] || (tot.sites[s] = { n: 0, ms: 0 }); e.n++; e.ms += +ms || 0; tot.sleeps++; tot.sleep_ms += +ms || 0; return was.apply(this, arguments); }; }
  for (const k of only || ['waitForFunction', 'waitForSelector', 'waitForLoadState', 'waitForURL']) if (typeof P[k] === 'function') { const was = P[k];
    P[k] = function () { const t0 = Date.now(), done = () => { tot.waits++; tot.wait_ms += Date.now() - t0; }; let r; try { r = was.apply(this, arguments); } catch (e) { done(); throw e; } if (r && typeof r.then === 'function') r.then(done, done); else done(); return r; }; }
}
const wrap = (o, k, after) => { const was = o[k]; if (typeof was !== 'function' || was.__m) return; o[k] = async function () { const r = await was.apply(this, arguments); try { after(r); } catch (e) {} return r; }; o[k].__m = true; };
const onPage = p => { meter(p, ['waitForEvent']); try { meter(p.mainFrame()); } catch (e) {} };
const onContext = c => { wrap(c, 'newPage', onPage); try { c.on('page', onPage); } catch (e) {} };
const onBrowser = b => { wrap(b, 'newContext', onContext); wrap(b, 'newPage', onPage); try { b.contexts().forEach(onContext); } catch (e) {} };
const load = Module._load;
Module._load = function (request) {
  const m = load.apply(this, arguments);
  if ((request === 'playwright' || request === 'playwright-core') && m) for (const kind of ['chromium', 'firefox', 'webkit']) { const bt = m[kind]; if (bt) { wrap(bt, 'launch', onBrowser); wrap(bt, 'launchPersistentContext', onContext); } }
  return m;
};
process.on('exit', () => { if (process.env.SLEEP_METER) { try { fs.writeFileSync(process.env.SLEEP_METER, JSON.stringify(tot)); } catch (e) {} } });
