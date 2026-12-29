// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
//  SHARE RUN (v252). Chip, 14 Dec 2026: "Add the 'reproduce this' bundle feature for bug reports." Reports such as
//  RossH's SD2 timing and Christof Eb.'s crystal took real detective work to reproduce. One button saves everything a
//  run of the Virtual P2 or P1 depended on, as one file (.benchrun), and opening the file replays that run exactly.
//
//  It is the record each simulator keeps of its run (src/p2sim-worker.js runSave, src/p1sim-worker.js): what the run started from -
//  the program's image, the crystal, the boot mode and pulls, the breadboard and add-on blocks, PSRAM, flash and the SD
//  card (only their used pages), the hub's random seed - and every input with the system clock it came at (Terminal
//  keys, buttons, pots and switches, pins clicked or given analog sources, Values writes, add-on window controls). The
//  program's files go with it, and the Chips… settings as the panels had them.
//
//  Presented (the two mock-ups of 14 Dec): a Share run button at the end of the run's state row; "Something wrong?
//  Share this run" in the status line where the Bench notices trouble (the baud check: src/vp2.js); a panel that lists
//  what goes in, with a tick to leave out what was typed; and a forum post put on the clipboard. Opening a file (drop
//  it, or File > Open) replays it at full speed with REPLAY in the status line (the details on hover), Keep its
//  settings and ✕, and pauses where it was saved; its settings are for that run only.
//
//  The file: gzip of JSON; byte arrays as { $b64 }. { format: 'propeller-bench-run', v: 1, bench, saved, by, what,
//  chip, top, mode, files: [{ name, text | $b64 }], raw, ui, start, events, mem, at: { clock, instructions, seconds }, typed }
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
(function () {
  'use strict';
  const FORMAT = 'propeller-bench-run';
  const isNode = typeof window === 'undefined';
  // ── the file: JSON with byte arrays as base64, gzipped ──
  const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return isNode ? Buffer.from(u).toString('base64') : btoa(s); };
  const unb64 = t => { if (isNode) return new Uint8Array(Buffer.from(t, 'base64')); const s = atob(t), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
  const toJSON = o => JSON.stringify(o, (k, v) => v instanceof Uint8Array ? { $b64: b64(v) } : v && v.buffer instanceof ArrayBuffer && v.BYTES_PER_ELEMENT === 1 ? { $b64: b64(new Uint8Array(v)) } : v);
  const fromJSON = t => JSON.parse(t, (k, v) => v && typeof v === 'object' && typeof v.$b64 === 'string' && Object.keys(v).length === 1 ? unb64(v.$b64) : v);
  async function gz(text) {
    if (isNode) return new Uint8Array(require('zlib').gzipSync(Buffer.from(text, 'utf8'), { level: 9 }));
    const cs = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
    return new Uint8Array(await new Response(cs).arrayBuffer());
  }
  async function gunzip(bytes) {
    if (bytes[0] !== 0x1F || bytes[1] !== 0x8B) return new TextDecoder().decode(bytes);      // (a file saved as plain JSON)
    if (isNode) return require('zlib').gunzipSync(Buffer.from(bytes)).toString('utf8');
    const ds = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return await new Response(ds).text();
  }
  async function encode(R) { return gz(toJSON(R)); }
  async function decode(bytes) {
    const R = fromJSON(await gunzip(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)));
    if (!R || R.format !== FORMAT) throw new Error('not a Propeller Bench run file');
    if (R.v > 1) throw new Error(`made by a newer Propeller Bench (run file version ${R.v}): update the Bench to open it`);
    return R;
  }
  const isTyping = e => e && (e.type === 'lineIn' || e.type === 'serialIn');
  const fileText = b => typeof b === 'string' ? b : new TextDecoder('latin1').decode(b);
  const SRC = /\.(spin2?|spin|pasm2?|p2asm|inc|def|txt|md|addon\.txt)$/i;
  // the run as a bundle (the page's pieces put together; also used by tests)
  function bundle({ chip, top, mode, sources, raw, ui, start, rec, by, what, bench, typed = true }) {
    const files = [];
    if (sources) for (const [name, b] of Object.entries(sources)) files.push(SRC.test(name) ? { name, text: fileText(b) } : { name, bytes: typeof b === 'string' ? new TextEncoder().encode(b) : new Uint8Array(b) });
    const events = (chip === 'p1' ? rec.inputs : rec.events) || [];
    return { format: FORMAT, v: 1, bench, saved: new Date().toISOString(), by: by || '', what: what || '', chip, top, mode,
      files, raw: raw ? { name: raw.name, bytes: new Uint8Array(raw.bytes) } : null, ui: ui || {}, start,
      events: typed ? events : events.filter(([, e]) => !isTyping(e)), typed: !!typed,
      mem: chip === 'p1' ? { eeprom: rec.eeprom ? new Uint8Array(rec.eeprom) : null } : { flash: rec.flash || [], sd: rec.sd || null, hyper: rec.hyper || null },      // (hyper: the HyperFlash's pages - v258-pre5)
      at: { clock: rec.clock, instructions: rec.instructions, seconds: rec.seconds } };
  }
  // what is in it, in words (the save panel; the REPLAY line's hover)
  function contents(R) {
    const ev = R.events || [], keys = ev.filter(([, e]) => isTyping(e)).reduce((n, [, e]) => n + ((e.bytes && e.bytes.length) || 0), 0), other = ev.filter(([, e]) => !isTyping(e)).length;
    const ui = R.ui || {}, s = R.start || {};
    const kb = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
    const flashB = R.mem && R.mem.flash ? R.mem.flash.length * 4096 : 0, sd = R.mem && R.mem.sd, sdB = sd ? sd.pages.length * 4096 : 0;
    const xt = R.chip === 'p1' ? '' : s.xtal ? `crystal ${s.xtal / 1e6} MHz` : 'crystal as the program says';
    const parts = [];
    parts.push(R.files && R.files.length ? `the program: ${R.files.length} file${R.files.length > 1 ? 's' : ''} (${R.files.map(f => f.name).join(', ')})` : R.raw ? `the program: the binary ${R.raw.name}` : 'the program\'s image');
    parts.push(R.chip === 'p1' ? 'the Virtual P1, its breadboard and add-ons' + (R.mem && R.mem.eeprom ? ', and the EEPROM as the run found it' : '')
      : [xt, s.boot ? 'booted through the ROM' : null, s.psram ? `${s.psram} PSRAM${s.psram > 1 ? 's' : ''}` : null, s.flash ? 'flash' + (flashB ? ` (${kb(flashB)} used)` : ' (blank)') : null, sd ? `SD card (${sd.label}${sdB ? ', ' + kb(sdB) + ' used' : ''})` : null, s.hyper !== undefined && s.hyper !== null && s.hyper >= 0 ? `the HyperRAM / HyperFlash board on P${s.hyper}..P${s.hyper + 15}` + (R.mem && R.mem.hyper && R.mem.hyper.length ? ` (its flash: ${kb(R.mem.hyper.length * 4096)} used)` : '') : null, s.circuit ? 'its breadboard' : null, s.addons && s.addons.length ? `add-on${s.addons.length > 1 ? 's' : ''} ${s.addons.map(a => a.name || a).join(', ')}` : null].filter(Boolean).join(' · '));
    if (keys || !R.typed) parts.push(R.typed ? (keys === 1 ? '1 key typed in the Terminal, at its clock' : `${keys} keys typed in the Terminal, at their clocks`) : 'what was typed in the Terminal: left out');
    if (other) parts.push(`${other} other input${other === 1 ? '' : 's'} (buttons, pots, pins, Values writes, add-on controls), at ${other === 1 ? 'its clock' : 'their clocks'}`);
    parts.push(`saved at ${fmtS(R.at.seconds)} into the run`);
    return { parts, keys, other, ui };
  }
  const fmtS = s => s >= 1 ? s.toFixed(3) + ' s' : s >= 1e-3 ? (s * 1e3).toFixed(3) + ' ms' : (s * 1e6).toFixed(1) + ' µs';
  const fileName = (top, bench) => String(top || 'run').replace(/\.[^.]*$/, '').replace(/[^\w.-]+/g, '_') + '_' + String(bench || '').replace(/[^\w.-]+/g, '') + '_' + new Date().toISOString().slice(0, 10) + '.benchrun';
  const api = { FORMAT, encode, decode, bundle, contents, fileName, fmtS, isTyping };
  if (isNode) { module.exports = api; return; }

  // ═════════════════════════ the page ═════════════════════════
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const vp2 = () => window.spin2vp2 && window.spin2vp2.share;
  const build = () => window.spin2build;
  const benchVer = () => ((document.querySelector('.brand-ver') || {}).textContent || '').trim();
  // ── the button at the end of the run's state row ──
  let btn = null;
  function button(row, show) {
    if (!row) return;
    if (!btn) {
      btn = document.createElement('button'); btn.className = 'rs-share'; btn.type = 'button'; btn.textContent = 'Share run';
      btn.title = 'Save this run so anyone can replay exactly what you saw: the program, the board\'s settings, and every input at its clock. Drop the file on the Bench to replay it.';
      btn.addEventListener('click', () => save());      // (not the event: save takes { what })
    }
    btn.hidden = !show;
    // (v264-pre3: the control row is two lines now, and Share run stands after the state badge again, on its second line - Chip's pictures of 27/28 Dec)
    if (btn.parentNode !== row) row.appendChild(btn);
  }
  function can() { const v = vp2(); return !!(v && v.running() && v.last()); }
  // ── saving: the panel lists what goes in; the file, and a forum post on the clipboard ──
  let pop = null;
  async function save(pre = {}) {
    const v = vp2(); if (!v || !v.last()) { build().setStatus('Share run: start the Virtual P2 or P1 first (Run).', 'err'); return; }
    const rec = await v.record(); const L = v.last();
    if (!rec) { build().setStatus('Share run: the run could not be read - try again.', 'err'); return; }
    const start = {}; for (const k of Object.keys(L.msg)) if (!['type', 'run', 'breakpoints', 'step', 'profile', 'monitors', 'pinWatch', 'xfrWatch', 'cscWatch', 'lineMap', 'map', 'opts', 'replay'].includes(k)) start[k] = L.msg[k];
    let by = ''; try { by = localStorage.getItem('spin2.shareBy') || ''; } catch {}
    const base = { chip: L.chip, top: L.top, mode: L.mode, sources: L.sources, raw: L.raw, ui: L.ui, start, rec, bench: benchVer() };
    const draft = bundle({ ...base, typed: true }), c = contents(draft);
    if (pop) pop.remove();
    pop = document.createElement('div'); pop.className = 'share-pop'; pop.setAttribute('role', 'dialog');
    pop.innerHTML = `<h3>Share this run</h3>
      <p class="sh-sub">One file that anyone can drop on Propeller Bench to replay exactly what you saw, paused where you are now.</p>
      <div class="sh-list"><b>What goes in</b><ul>${c.parts.map(p => `<li>${esc(p)}</li>`).join('')}</ul></div>
      ${c.keys ? `<label class="sh-tick"><input type="checkbox" class="sh-typed" checked> Include what I typed in the Terminal (${c.keys} key${c.keys === 1 ? '' : 's'}) <small>- left out, the run goes differently from the first key on</small></label>` : ''}
      <label class="sh-field">Your name <small>(shown to whoever opens it; optional)</small><input type="text" class="sh-by" maxlength="60" value="${esc(by)}"></label>
      <label class="sh-field">What went wrong? <small>(goes in the file and the forum post; optional)</small><textarea class="sh-what" rows="3" maxlength="2000" placeholder="e.g. after typing ls, Catalyst echoes garbage">${esc(pre.what || '')}</textarea></label>
      <div class="sh-btns"><button class="sh-save main">Save file</button><button class="sh-cancel">Cancel</button></div>
      <p class="sh-note">Saving also puts a forum post on the clipboard: paste it, add a sentence, and attach the file. (The Comment form can't take files.)</p>`;
    document.body.appendChild(pop);
    const q = s => pop.querySelector(s);
    q('.sh-cancel').addEventListener('click', () => { pop.remove(); pop = null; });
    pop.addEventListener('keydown', e => { if (e.key === 'Escape') { pop.remove(); pop = null; } });
    q('.sh-save').addEventListener('click', async () => {
      const typed = q('.sh-typed') ? q('.sh-typed').checked : true, by2 = q('.sh-by').value.trim(), what = q('.sh-what').value.trim();
      try { localStorage.setItem('spin2.shareBy', by2); } catch {}
      const R = bundle({ ...base, typed, by: by2, what }), bytes = await encode(R), name = fileName(L.top, R.bench);
      pop.remove(); pop = null;
      const done = await (window.spin2saveFile ? window.spin2saveFile(name, bytes) : null);
      if (window.spin2saveFile && !done) return;
      const post = `Here's a run of ${L.top} on Propeller Bench ${R.bench}${what ? ':\n\n' + what : '.'}\n\nDrop the attached ${name} on Propeller Bench to replay it exactly (it pauses where I saved it, ${fmtS(R.at.seconds)} in).`;
      let clip = false; try { await navigator.clipboard.writeText(post); clip = true; } catch {}
      build().setStatus(`Saved <b>${esc(name)}</b> (${Math.max(1, Math.round(bytes.length / 1024))} KB)${clip ? ' · a forum post is on the clipboard: paste it, add a sentence, attach the file' : ''}`, 'ok');
      lastSaved = { name, bytes, R };
    });
    setTimeout(() => (q('.sh-what') || q('.sh-save')).focus(), 0);
  }
  let lastSaved = null;
  // ── opening: the files in tabs (unless a tab of that name holds other text: then its image alone), then the replay ──
  let cur = null, opened = null;
  async function open(bytes, fname) {
    let R; try { R = await decode(bytes); } catch (e) { build().setStatus(`${esc(fname || 'The file')}: ${esc(e.message)}`, 'err'); return null; }
    const B = window.PropellerBench, bl = build(), clash = [];
    const P = window.spin2project;
    for (const f of R.files || []) if (f.text != null) { const t = P && P.textOf ? P.textOf(f.name) : null; if (t != null && t.replace(/\r\n/g, '\n') !== f.text.replace(/\r\n/g, '\n')) clash.push(f.name); }
    let opts = { replay: R, mode: R.start && R.start.boot ? 'boot' : 'load' };
    const srcFiles = (R.files || []).filter(f => f.text != null), topFile = srcFiles.find(f => f.name.toLowerCase() === String(R.top).toLowerCase()) || srcFiles[0];
    if (!clash.length && topFile && B && B.open) {
      B.open(topFile.name, topFile.text, { top: true, replace: true });
      for (const f of srcFiles) if (f !== topFile) B.open(f.name, f.text, { top: false, replace: true });
      for (const f of R.files || []) if (f.bytes) bl.addFile(f.name, f.bytes);
      if (B.open) B.open(topFile.name, topFile.text, { top: true, replace: true });
    } else {
      const img = R.raw ? R.raw.bytes : R.start.image;
      opts.raw = { name: R.raw ? R.raw.name : (R.top || 'run') + '.binary', bytes: img };
    }
    cur = { R, clash, seconds: 0 }; opened = R;
    await window.spin2vp2.simulate(opts);
    notice(true);
    return R;
  }
  function who(R) { return (R.by ? R.by + '’s ' : '') + (R.top || 'run'); }
  function notice(force) {
    if (!cur) return;
    const R = cur.R, c = contents(R), rp = vp2() && vp2().replaying();
    const where = cur.done ? 'paused where it was saved' : `replaying… ${fmtS(cur.seconds || 0)} of ${fmtS(R.at.seconds)}`;
    const why = (R.what ? 'What went wrong: ' + R.what + '\n\n' : '') + `A shared run, replayed exactly.\nSaved ${R.saved ? R.saved.slice(0, 16).replace('T', ' ') : ''} with Propeller Bench ${R.bench || '?'}${R.bench && R.bench !== benchVer() ? ' (this is ' + benchVer() + ': a change in the simulator can make it go differently)' : ''}.\n` +
      c.parts.map(p => '· ' + p).join('\n') +
      (cur.clash.length ? `\n\nA tab here holds other text under the same name (${cur.clash.join(', ')}), so the run's image alone is replayed, without its source lines.` : rp && rp.same === false ? '\n\nThe files compile to a different image in this version, so the run\'s own image runs, without source lines.' : '') +
      '\nIts settings are used for this run only. Step, Scope and Values work as usual once it has paused.';
    const B = window.BaudCheck;
    const html = `<span class="rp-tag">REPLAY</span> <span class="rp-what" title="${esc(why)}"><b>${esc(who(R))}</b> · ${esc(R.bench || '')} · ${esc(where)}</span> ` +
      B.act('Keep its settings', () => { const v = vp2(); if (v) v.uiApply(R.ui); build().setStatus('Its settings (Chips…, Boot from…, the Terminal\'s baud) are now yours.', 'ok'); }, 'Make the shared run\'s Chips…, Boot from… and Terminal settings your own') + ' ' +
      B.act('✕', () => ended(true), 'Stop showing the replay: the run is yours from here');
    build().setSticky(html, 'rp', force);
  }
  function progress(s) { if (!cur) return; cur.seconds = s.seconds; if (!progress.t || performance.now() - progress.t > 250) { progress.t = performance.now(); notice(); } }
  function replayed(s) { if (!cur) return; cur.done = true; cur.seconds = s.seconds; setTimeout(() => notice(true), 0); }
  function ended(byPerson) { cur = null; build().setSticky(null); if (byPerson) { const v = vp2(); if (v) v.stopReplay(); build().setStatus('The run is yours from here.', 'ok'); } }
  window.spin2shareRun = { ...api, button, can, save, open, progress, replayed, ended, last: () => lastSaved, current: () => cur, opened: () => opened };
})();
