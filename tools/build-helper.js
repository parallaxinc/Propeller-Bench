// (v235) THE HELPER AS ONE FILE, AND AS A ONE-CLICK PACKAGE.
//   node tools/build-helper.js
//   -> dist/bench-mcp.js           everything in it (the tools, the compilers, the simulators, both Knowledge Bases, the
//                                  MCP library): "node bench-mcp.js" is the MCP server, "node bench-mcp.js help" the command line
//   -> dist/Propeller_Bench.mcpb   the same file with a manifest: Claude Desktop (and other programs that take MCP
//                                  bundles) install it with a double click and run it with their own Node
// Needs (not saved in package.json, as Playwright is not): npm i --no-save esbuild ws @modelcontextprotocol/server @anthropic-ai/mcpb
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const root = path.join(__dirname, '..'), dist = path.join(root, 'dist'), tmp = path.join(dist, '.helper');
fs.mkdirSync(tmp, { recursive: true });
const H = require('./bench-headless.js');
const src = fs.readFileSync(path.join(root, 'tools', 'bench-headless.js'), 'utf8');
const list = name => { const m = new RegExp('const ' + name + ' = (\\[[\\s\\S]*?\\]);').exec(src); return eval(m[1]); };
const WORKER = (() => { const m = /const WORKER_FILES = (\{[\s\S]*?\n\});/.exec(src); return eval('(' + m[1] + ')'); })();
const files = [...new Set([...list('PAGE_FILES'), ...WORKER.p2, ...WORKER.p1, 'src/vboard-worker.js', 'src/sharerun.js', 'vendor/p2kb.b64', 'vendor/p1kb.b64'])];      // (sharerun.js: test_program run_file - v252)
const emb = {}; for (const f of files) emb[f] = fs.readFileSync(path.join(root, f), 'utf8');
const ver = (/class="brand-ver"[^>]*>([^<]+)</.exec(fs.readFileSync(path.join(root, 'index.html'), 'utf8')) || [])[1] || 'v0';
emb['index.html'] = '<span class="brand-ver">' + ver + '</span>';
fs.writeFileSync(path.join(tmp, 'files.json'), JSON.stringify(emb));
fs.writeFileSync(path.join(tmp, 'entry.js'), "global.BENCH_FILES = require('./files.json');\nrequire('../../tools/bench-mcp.js').main();\n");
const out = path.join(dist, 'bench-mcp.js');
// (v238) ONE COPY OF zod IN THE BUNDLE. npm may put a zod 4 under @modelcontextprotocol/server AND under .../core (when
// another package holds the top-level zod at 3, as @anthropic-ai/mcpb does): the helper then carried it twice - 7.7 MB
// against 6.7 MB, found 6 Dec 2026. Every `zod` import is sent to the one copy the MCP server itself resolves.
const zodDir = (() => { for (const d of [path.join(root, 'node_modules', '@modelcontextprotocol', 'server', 'node_modules', 'zod'), path.join(root, 'node_modules', 'zod')]) { try { if (/^4\./.test(JSON.parse(fs.readFileSync(path.join(d, 'package.json'), 'utf8')).version)) return d; } catch (e) {} } return null; })();
require('esbuild').buildSync({ entryPoints: [path.join(tmp, 'entry.js')], bundle: true, ...(zodDir ? { alias: { zod: zodDir } } : {}), platform: 'node', target: 'node20', format: 'cjs', outfile: out, external: ['bufferutil', 'utf-8-validate'], logLevel: 'warning',
  banner: { js: '#!/usr/bin/env node\n// Propeller Bench ' + ver + ' - the helper for an AI (an MCP server, and a command line: "node bench-mcp.js help"). Built by tools/build-helper.js; the source is the Bench\'s.' } });
console.log('wrote dist/bench-mcp.js ' + Math.round(fs.statSync(out).size / 1024) + ' KB');

// the package
const { catalog, HELPER_VERSION } = require('./bench-mcp.js');
const pk = path.join(tmp, 'mcpb'); fs.rmSync(pk, { recursive: true, force: true }); fs.mkdirSync(path.join(pk, 'server'), { recursive: true });
fs.copyFileSync(out, path.join(pk, 'server', 'bench-mcp.js'));
const manifest = {
  manifest_version: '0.3', name: 'propeller-bench', display_name: 'Propeller Bench', version: ver.replace(/^v/, '').replace(/[^0-9].*$/, '') + '.0.' + HELPER_VERSION,
  // (Chip, 23 Dec 2026, of the list of installed extensions: "Can you start putting the helper version number in the text that pops up, so there will be
  // some indication of what is installed?") the helper's number and the Bench it was built with end the one-line description - the line that list shows
  description: 'Write, compile and run Propeller 2 (Spin2 / PASM2) and Propeller 1 (Spin / PASM) programs on clock-exact simulators, with the P2 and P1 Knowledge Bases. Helper ' + HELPER_VERSION + ' (Propeller Bench ' + ver + ').',
  long_description: 'Helper ' + HELPER_VERSION + ', built with Propeller Bench ' + ver + '. Propeller Bench for an AI - for BOTH chips, the Propeller 2 (Spin2 / PASM2) and the Propeller 1 (Spin / PASM), alike. The assistant compiles a program (PNut-TS for the P2, OpenSpin for the P1), runs it on a simulator of that chip held to the silicon clock for clock, and measures what its pins, serial output, registers and memory did - with no board and no window. On either chip it can put a circuit on the pins (the breadboard), and add-ons: devices such as LED strings, a motor or a driver chip, and tools that work with your editor such as a lookup-table maker - which it can also write on request. It can say where the time of a program goes, line by line. It looks instructions, methods and smart-pin modes up in the P2 and P1 Knowledge Bases. With the Propeller Bench page open in a browser and its AI Access switched on, the assistant also works on what you see - your editor, the visible Virtual P2 or Virtual P1 and its windows - and, only with your leave in the page, a real board on the serial port: a real P1 with its debugger, a real P2 through its DEBUG output. Everything runs on this computer.',
  author: { name: 'Parallax Inc.' },
  server: { type: 'node', entry_point: 'server/bench-mcp.js', mcp_config: { command: 'node', args: ['${__dirname}/server/bench-mcp.js', '--dir', '${user_config.folder}'] } },
  tools: catalog().map(t => ({ name: t.name, description: t.description.split(/(?<=[.:]) /)[0].slice(0, 200) })),
  keywords: ['propeller', 'parallax', 'spin2', 'pasm2', 'spin', 'microcontroller', 'simulator'],
  compatibility: { platforms: ['win32', 'darwin', 'linux'], runtimes: { node: '>=20.0.0' } },
  user_config: { folder: { type: 'directory', title: 'Working folder', description: 'Where your Propeller programs are: file names without a full path are looked for here. The assistant can also be given full paths.', required: false, default: '${HOME}' } },
};
fs.writeFileSync(path.join(pk, 'manifest.json'), JSON.stringify(manifest, null, 2));
const icon = path.join(root, 'assets', 'icon.png'); if (fs.existsSync(icon)) { fs.copyFileSync(icon, path.join(pk, 'icon.png')); manifest.icon = 'icon.png'; fs.writeFileSync(path.join(pk, 'manifest.json'), JSON.stringify(manifest, null, 2)); }
const mcpb = path.join(dist, 'Propeller_Bench.mcpb');
let cli = path.join(root, 'node_modules', '@anthropic-ai', 'mcpb', 'dist', 'cli', 'cli.js'); if (!fs.existsSync(cli)) cli = null;
if (!cli) { console.log('no @anthropic-ai/mcpb here: dist/Propeller_Bench.mcpb not made (npm i --no-save @anthropic-ai/mcpb)'); process.exit(0); }
const r = spawnSync(process.execPath, [cli, 'pack', pk, mcpb], { encoding: 'utf8' });
if (r.status !== 0) { console.log(r.stdout + r.stderr); process.exit(1); }
console.log('wrote dist/Propeller_Bench.mcpb ' + Math.round(fs.statSync(mcpb).size / 1024) + ' KB');
