// (v267-pre10) ANY CHARACTER INTO THE EDITOR, WHATEVER THE AI'S PROGRAM DROPS. Chip, 30 Dec 2026: "you need to be able to put anything possible
// into the editor." Seen that day: a chat program dropped the diagram characters (U+F000..) of a schematic on the way into bench_open - the drawing
// arrived as wires with no parts. codes: true in a call: a character may be written \u{F017} in any text sent, and the result writes the characters
// a model may not see the same way. bench_open { path }: a file on the computer, read by the helper. Called from run.js; also alone.
const path = require('path'), fs = require('fs'), os = require('os'), { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), HELPER = process.env.BENCH_HELPER || path.join(ROOT, 'tools', 'bench-mcp.js');
module.exports = async function codesChecks(ctx, DIST, check) {
  const U = n => String.fromCodePoint(n), W = n => '\\u{' + n.toString(16).toUpperCase() + '}';
  // supply - resistor - ground, three cells, as the characters and as their written form
  const draw = sym => ['    ' + sym(0xF017), '    \u2502', ' R1 ' + sym(0xF0BC) + ' 10k', '    \u2502', '    ' + sym(0xF018)].join('\n');
  const real = draw(U), written = draw(W);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codes-')), file = path.join(dir, 'drawn.spin2');
  fs.writeFileSync(file, '{{ schematic one\n' + real + '\n}}\nPUB go()\n  repeat\n', 'utf8');
  const run = list => { const r = spawnSync(process.execPath, [HELPER, 'do', JSON.stringify(list)], { encoding: 'utf8', timeout: 120000 }); try { return JSON.parse(r.stdout).map(x => x.result); } catch (e) { return [{ error: (r.stdout || '') + (r.stderr || '') }]; } };
  const h = run([{ tool: 'read_drawing', args: { text: written, codes: true } }, { tool: 'read_drawing', args: { text: written } },
    { tool: 'get_source', args: { file, codes: true } }, { tool: 'get_source', args: { file } }]);
  const tools = (() => { const r = spawnSync(process.execPath, [HELPER, 'tools'], { encoding: 'utf8', timeout: 60000 }); try { return JSON.parse(r.stdout); } catch (e) { return []; } })();
  const open = tools.find(t => t.name === 'bench_open') || {};
  check('Any character, the helper - with codes: true a drawing written with \\u{F017} for each diagram character is read as its circuit (one resistor between the supply and ground), without it the same text is no drawing; a file of the disk reads back with the diagram characters written that way and the wires as they are, and plainly as the characters themselves; every tool but the guide takes codes, and bench_open takes a path in place of a text',
    h.length === 4 && h[0].ok === true && h[0].parts === 1 && h[0].to_look_at === 0 && h[1].ok === false && h[1].parts === 0
    && /\\u\{F017\}/.test(h[2].text || '') && /\\u\{F0BC\} 10k/.test(h[2].text || '') && (h[2].text || '').includes('\u2502') && !/[\uE000-\uF8FF]/.test(h[2].text || '')
    && (h[3].text || '').includes(U(0xF017)) && !/\\u\{/.test(h[3].text || '')
    && tools.length > 20 && tools.filter(t => t.name !== 'bench_guide').every(t => t.inputSchema && t.inputSchema.properties && t.inputSchema.properties.codes)
    && !!(open.inputSchema && open.inputSchema.properties.path) && !(open.inputSchema.required || []).includes('text'),
    JSON.stringify({ a: h[0] && [h[0].ok, h[0].parts, h[0].to_look_at, h[0].error], b: h[1] && [h[1].ok, h[1].parts], c: h[2] && String(h[2].text || h[2].error).slice(0, 160), n: tools.length }));
  // the page's own way (WebMCP and the helper's page calls use the same two functions)
  const page = await ctx.newPage(); await page.goto(DIST); await page.waitForFunction(() => window.editor && window.PropellerBench && typeof CODES === 'object');
  const p = await page.evaluate(([written, real]) => { const inn = CODES.into({ text: written, edits: [{ find: 'a', replace: '\\u{F0BC}\\u{3A9}' }], n: 5, keep: '\\u{110000} \\u{D800} \\u{}' });
    const back = CODES.out({ text: real + ' \u03A9', image: { base64: '\uF017' }, list: ['\uF018'] });
    return { same: inn.text === real, edit: inn.edits[0].replace === '\uF0BC\u03A9', n: inn.n, keep: inn.keep, back: back.text === written + ' \u03A9', img: back.image.base64 === '\uF017', list: back.list[0] }; }, [written, real]);
  check('Any character, the page - the written form becomes the characters in every text of a call, however deep (an edit\'s replace too), a code that is no character is left as written, numbers are left alone; on the way back only the characters of the private-use range are written by code (a wire and an omega stay themselves) and a picture is left alone',
    p.same && p.edit && p.n === 5 && p.keep === '\\u{110000} \\u{D800} \\u{}' && p.back && p.img && p.list === '\\u{F018}', JSON.stringify(p));
  await page.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}
};
