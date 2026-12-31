// (v241) The P2 Knowledge Base as this app packs it carries the corrections of tools/kb-corrections.js.
// Kaio, Parallax forum, 7 Dec 2026: the pack said the first instruction after a branch takes at least four clock
// cycles and that "Parallax's documents also give at least five clock cycles". Chip Gracey: "The first part is right.
// The second part is wrong."
// Called from run.js; also alone: node tests/kb-corrections-checks.js
const fs = require('fs'), path = require('path'), zlib = require('zlib');
module.exports = async function kbCorrectionsChecks(ctx, DIST, check) {
  const root = path.join(__dirname, '..'), docs = JSON.parse(zlib.gunzipSync(Buffer.from(fs.readFileSync(path.join(root, 'vendor', 'p2kb.b64'), 'utf8').trim(), 'base64')).toString('utf8'));
  const { CORRECTIONS, apply } = require(path.join(root, 'tools', 'kb-corrections.js'));
  const bare = [], noted = []; let four = 0;
  for (const k of Object.keys(docs)) { const t = docs[k]; let i = -1;
    while ((i = t.indexOf('least five', i + 1)) >= 0) { const x = t.slice(Math.max(0, i - 40), i + 170); (/AN ERROR IN THAT DOCUMENT: four is right|is an error: four is right/.test(x) ? noted : bare).push(k); }
    if (/first instruction following (the|a) branch takes at least four clock cycles/.test(t)) four++; }
  const said = [], again = apply(JSON.parse(JSON.stringify(docs)), s => said.push(s));
  const quotes = Object.keys(docs).filter(k => /four is right \(Chip Gracey, designer of the P2/.test(docs[k])).every(k => !/The "at least five|P2's designer/.test(docs[k]));
  check('the P2 Knowledge Base in the app (v241): the first instruction after a branch takes at least FOUR clock cycles and nowhere is five given as a figure Parallax\'s documents "also give" - each of the 14 places where the pack said or cited five now says it is an error in the Datasheet / Hardware Manual (Chip Gracey, 7 Dec 2026), in words with no quote marks (they sit inside YAML strings); the corrections, run on the pack again, find nothing more to change and say so',
    !bare.length && noted.length === 14 && four >= 4 && CORRECTIONS.length === 13 /* (v263-pre6: and the XBYTE page's two - where PB points, the pointer to the guide; v268-pre2: less the three on a WRPIN with DIR high) */ && said.length === 13 && said.every(s => /NOTHING FOUND/.test(s)) && JSON.stringify(again) === JSON.stringify(docs) && quotes,
    { bare, noted: noted.length, four, said, quotes });
  // (11 Dec 2026) three facts the pack did not have, from a PSRAM report - one of them measured on Chip's P2 (bench115)
  const has = (k, re) => re.test(docs[k] || '');
  const facts = { ret: has('language/pasm2/ret.yaml', /On a PUSH or a POP, which move the stack themselves, the stack moves once and not twice/),
    sync: has('language/spin2/symbols/spin2-builtin-symbols-complete.yaml', /Select synchronous \(clocked\) I\/O\. The pad then passes its output through a clocked register[^"]*a smart pin output goes through that register too/),
    // (v268-pre2, 30 Dec 2026) TAKEN OUT of the pack: "a transition output whose mode is written with DIR already high begins its base period one clock
    // sooner". The Knowledge Base's own bench found the start not repeatable (it depended on the mode the pin had run before) and Chip had it dropped "to
    // keep code generation on the safe side": the three pages say what the Knowledge Base says, and nowhere is an effect of that WRPIN given as a figure.
    wrpin: has('language/pasm2/wrpin.yaml', /gives unpredictable behavior\. To return a pin/),
    pins: has('architecture/smart_pins.yaml', /unpredictable behavior in the newly-selected mode\.(?! One effect)/),
    tr: has('architecture/smart-pins/smart-pin-00101-transition-output.yaml', /first base period boundary is not documented(?!\. The base period)/),
    once: !Object.keys(docs).some(k => /One effect has been measured|one clock sooner than one started by DIRH|with DIR already high, it begins one clock sooner/.test(docs[k])),
    ours: !Object.keys(docs).some(k => /bench ?115|HANDOFF|Propeller Bench bench/.test(docs[k])) };
  check('the P2 Knowledge Base in the app (11 Dec 2026): it now says that _RET_ on a PUSH or a POP moves the stack once; that a P_SYNC_IO pad registers a smart pin output too; and (v268-pre2) it no longer says that a transition output whose mode is written with DIR already high begins its base period one clock sooner - WRPIN, the smart pins page and the transition mode page say what the Knowledge Base says (unpredictable; not documented) - and it names nothing of ours',
    Object.values(facts).every(Boolean), facts);
};
if (require.main === module) (async () => {
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 3000)));   // (21 Dec 2026) LUT sharing against the streamer (cog.sv; docs/p2kb-findings-2026-12-21-lut-sharing.yaml): six places, once each
  const lut = { sharing: has('architecture/lookup_ram.yaml', /not intended to be used together\. The streamer is not stalled and is not told[^]*SETQ2 block RDLONG[^]*one clock after the sender issues it/),
    port: has('architecture/lookup_ram.yaml', /gets priority\. The streamer is not stalled: its read on that clock comes out wrong/),
    setluts: has('language/pasm2/setluts.yaml', /SETLUTS #1 allows them\. With sharing on, each write from the other cog takes this cog LUT second port/),
    setq2: has('language/pasm2/concepts/setq_block_ops.yaml', /cog lookup RAM\. With a paired cog receiving \(SETLUTS #1\), a SETQ2 block RDLONG writes the partner LUT too/),
    dds: has('architecture/streamer/dds-goertzel.yaml', /within a clock\. With SETLUTS #1 in this cog, each LUT write from its paired cog takes the port this mode reads/),
    modes: has('architecture/streamer/modes-reference.yaml', /from S\[3:0\]\)\. In every LUT mode, a write from the paired cog/),
    once: Object.keys(docs).reduce((n, k) => n + docs[k].split('The streamer is not stalled').length - 1, 0) === 2 };
  check('the P2 Knowledge Base in the app (21 Dec 2026): LUT sharing - a write from the paired cog takes the LUT port its streamer reads, the streamer is not stalled and that read comes out wrong, a SETQ2 block load does it nearly every clock; said at the lookup RAM (twice), SETLUTS, SETQ2 block transfers, DDS/Goertzel and the mode reference, once each',
    Object.values(lut).every(Boolean), lut);
};
  await module.exports(null, null, check); console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
