// (v267+; Chip, 30 Dec 2026: "In the future, will you be able to do this without intervention?" - "full-auto") A RELEASE MAKES ITSELF ON GITHUB: the job
// "release" of .github/workflows/checks.yml, after every share has passed on a push to main, asks tools/release-what.js whether the commit is a release.
// These hold what that script answers - a release only when the commit says so twice - and that the job is there with what it needs.
// No page: plain node. Called from run.js; also alone: node tests/release-what-checks.js
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), { what, versionOf } = require('../tools/release-what.js');
module.exports = async function releaseWhatChecks(ctx, DIST, check) {
  const page = v => `<span class="brand-ver" title="The version of Propeller Bench you are running">${v}</span>`, yes = () => true, no = () => false;
  const real = versionOf(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'));
  check('a release by itself, the version: release-what reads the app\'s version from index.html as the page shows it (vNNN or vNNN-preK)', /^v\d+(-pre\d+)?$/.test(real), real);
  const a = what({ html: page('v300'), subject: 'Propeller Bench v300\n\nNew since v299: ...', tags: ['v298', 'v299'], hasNotes: yes });
  check('a release by itself, the release commit: the version is vNNN, the commit\'s first line is exactly "Propeller Bench vNNN", the tag is not there and the notes are - it is a release', a.release === true && a.version === 'v300', a);
  const cases = [
    ['a test build (v300-pre3), whatever the commit says', what({ html: page('v300-pre3'), subject: 'Propeller Bench v300', tags: ['v299'], hasNotes: yes }), /test build/],
    ['the tag is there already (a later push after the release)', what({ html: page('v300'), subject: 'Propeller Bench v300', tags: ['v299', 'v300'], hasNotes: yes }), /is there already/],
    ['the commit\'s first line says something else', what({ html: page('v300'), subject: 'v300: a fix after the release notes', tags: ['v299'], hasNotes: yes }), /not a release commit/],
    ['the commit names another version than the page', what({ html: page('v300'), subject: 'Propeller Bench v301', tags: ['v299'], hasNotes: yes }), /not a release commit/],
    ['no version in the page', what({ html: '<html></html>', subject: 'Propeller Bench v300', tags: [], hasNotes: yes }), /no version/]];
  check('a release by itself, NOT a release: a test build, a tag that is there already, a commit whose first line is not "Propeller Bench vNNN" or names another version, a page with no version - each answers release: false with why, and none is an error',
    cases.every(([, r, re]) => r.release === false && !r.error && re.test(r.why)), cases.map(([n, r]) => [n, r]));
  const m = what({ html: page('v300'), subject: 'Propeller Bench v300', tags: ['v299'], hasNotes: no });
  check('a release by itself, a release commit WITHOUT ITS NOTES (docs/release-notes/vNNN.md): no release, and it is an error - the run goes red so it is seen', m.release === false && m.error === true && /release-notes\/v300\.md/.test(m.why), m);
  let out = '', code = 0; try { out = execFileSync(process.execPath, [path.join(ROOT, 'tools', 'release-what.js'), '--subject', 'not a release', '--tags', 'v1 v2'], { encoding: 'utf8' }); } catch (e) { code = e.status; out = String(e.stdout); }
  check('a release by itself, the script run as the job runs it: three lines for the job\'s outputs - release=, version=, why= - and it ends well for an ordinary push', code === 0 && /^release=false\nversion=v\d[^\n]*\nwhy=[^\n]+\n$/.test(out), { code, out });
  const yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'checks.yml'), 'utf8'), job = yml.slice(yml.indexOf('\n  release:'));
  check('a release by itself, the job: checks.yml has the job "release" - after the build and every share (needs), only for a push to main, with leave to write the tag and the release (contents: write) and to start the web page (actions: write); it asks release-what, makes the release at the commit with the notes file and the three files of the build the checks ran on, and starts pages.yml on the tag',
    yml.includes('\n  release:') && /needs: \[build, checks\]/.test(job) && /if: github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'/.test(job) && /contents: write/.test(job) && /actions: write/.test(job) && /node tools\/release-what\.js --subject/.test(job) && /steps\.what\.outputs\.release == 'true'/.test(job)
    && /gh release create "\$V" .*--target "\$GITHUB_SHA" --title "Propeller Bench \$V" --notes-file "docs\/release-notes\/\$V\.md" rel\/Propeller_Bench\.html rel\/Propeller_Bench\.mcpb rel\/bench-mcp\.js/.test(job) && /cp dist\/p2-bench\.min\.html rel\/Propeller_Bench\.html/.test(job) && /gh workflow run pages\.yml .*--ref "\$V"/.test(job) && /name: dist/.test(job), job.slice(0, 400));
  const pages = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'pages.yml'), 'utf8');
  check('a release by itself, the web page can be started by the job: pages.yml still takes workflow_dispatch', /\n  workflow_dispatch:/.test(pages), pages.slice(0, 300));
  const rel = real.replace(/-pre\d+$/, ''), last = fs.readdirSync(path.join(ROOT, 'docs', 'release-notes')).filter(f => /^v\d+\.md$/.test(f));
  check('a release by itself, the notes: docs/release-notes holds a vNNN.md, each beginning with the version\'s own name and holding a "New since" part', last.length >= 1 && last.every(f => { const t = fs.readFileSync(path.join(ROOT, 'docs', 'release-notes', f), 'utf8'); return t.startsWith('Propeller Bench ' + f.replace('.md', '')) && /## New since v\d+/.test(t); }), { rel, last });
};
if (require.main === module) (async () => { let bad = 0, n = 0;
  await module.exports(null, '', (name, ok, detail) => { n++; console.log((ok ? 'PASS ' : 'FAIL ') + name.slice(0, 120) + (ok ? '' : '\n     ' + JSON.stringify(detail).slice(0, 1500))); if (!ok) bad++; });
  console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0); })();
