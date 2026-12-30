#!/usr/bin/env node
// IS THIS COMMIT A RELEASE? (v267+; .github/workflows/checks.yml, the job "release".) A release makes itself on GitHub once the whole suite has
// passed on a commit that says so TWICE:
//   1. the version in index.html (the brand's version chip) is a release's - vNNN, not vNNN-preK; and
//   2. the commit's first line is exactly "Propeller Bench vNNN", with the same NNN.
// and then only if the tag vNNN is not there yet, and docs/release-notes/vNNN.md is (the release page's words).
// Anything else is an ordinary push: the answer says why in a line, and nothing is released.
//   node tools/release-what.js --subject "Propeller Bench v268" [--tags "v266 v267"]     -> lines for $GITHUB_OUTPUT: release=true|false, version=, why=
// what(...) is exported for tests/release-what-checks.js.
const fs = require('fs'), path = require('path');
function versionOf(html) { const m = /class="brand-ver"[^>]*>\s*(v[0-9][0-9A-Za-z.\-]*)\s*</.exec(html) || /title="The version of Propeller Bench you are running">\s*(v[0-9][0-9A-Za-z.\-]*)\s*</.exec(html); return m ? m[1] : ''; }
function what({ html, subject, tags, hasNotes }) {
  const version = versionOf(html || ''), sub = String(subject || '').split('\n')[0].trim();
  const no = why => ({ release: false, version, why });
  if (!version) return no('no version was found in index.html');
  if (!/^v[0-9]+$/.test(version)) return no(version + ' is a test build, not a release');
  if ((tags || []).includes(version)) return no('the tag ' + version + ' is there already: ' + version + ' is released');
  if (sub !== 'Propeller Bench ' + version) return no('the version is ' + version + ', but the commit\'s first line is not "Propeller Bench ' + version + '": not a release commit');
  if (!hasNotes(version)) return { release: false, version, why: 'a release commit for ' + version + ' without docs/release-notes/' + version + '.md: the release page has no words', error: true };
  return { release: true, version, why: 'the suite passed on the release commit of ' + version };
}
module.exports = { what, versionOf };
if (require.main === module) {
  const arg = k => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : undefined; }, root = path.resolve(__dirname, '..');
  const r = what({ html: fs.readFileSync(path.join(root, 'index.html'), 'utf8'), subject: arg('subject') || '', tags: String(arg('tags') || '').split(/\s+/).filter(Boolean), hasNotes: v => fs.existsSync(path.join(root, 'docs', 'release-notes', v + '.md')) });
  console.log('release=' + r.release); console.log('version=' + r.version); console.log('why=' + r.why);
  if (r.error) { console.error('::error::' + r.why); process.exit(1); }
}
