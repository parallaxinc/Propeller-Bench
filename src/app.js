// ─────────────────────────────────────────────────────────────────────────────
//  App glue: file load/save (Electron or browser), find bar, status bar.
// ─────────────────────────────────────────────────────────────────────────────

const FONT_URL = 'fonts/JetBrainsMono-Variable.woff2';
// (v267-pre3) the interface font, the app's own (src/style.css's @font-face "Bench UI"): its address for the documents the app makes (an add-on's frame); loaded before the first canvas is drawn with it
const UI_FONT_URL = 'fonts/Inter-Bench.woff2';
window.spin2uifont = { family: 'Bench UI', get url() { return new URL(UI_FONT_URL, document.baseURI).href; } };
try { for (const w of ['400', '600', '700']) document.fonts.load(w + ' 13px "Bench UI"'); } catch (e) {}

// ── text encodings: keep whatever the file came in ──────────────────────────
const Codec = {
  decode(bytes) {
    let encoding = 'utf-8', bom = false, text;
    if (bytes[0] === 0xFF && bytes[1] === 0xFE) { encoding = 'utf-16le'; bom = true; text = new TextDecoder('utf-16le').decode(bytes.subarray(2)); }
    else if (bytes[0] === 0xFE && bytes[1] === 0xFF) { encoding = 'utf-16be'; bom = true; text = new TextDecoder('utf-16be').decode(bytes.subarray(2)); }
    else {
      if (bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) { bom = true; bytes = bytes.subarray(3); }
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
      catch { encoding = 'windows-1252'; text = new TextDecoder('windows-1252').decode(bytes); }
    }
    const crlf = (text.match(/\r\n/g) || []).length, lf = (text.match(/\n/g) || []).length;
    const eol = crlf > 0 && crlf >= lf / 2 ? '\r\n' : (lf ? '\n' : null);
    return { text: text.replace(/\r\n?/g, '\n'), encoding, bom, eol };
  },
  encode(text, { encoding, bom, eol }) {
    text = text.replace(/\n/g, eol || '\n');
    if (encoding === 'utf-16le' || encoding === 'utf-16be') {
      const out = new Uint8Array(2 + text.length * 2);
      const le = encoding === 'utf-16le';
      out[0] = le ? 0xFF : 0xFE; out[1] = le ? 0xFE : 0xFF;
      for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        out[2 + i * 2 + (le ? 0 : 1)] = c & 0xFF;
        out[2 + i * 2 + (le ? 1 : 0)] = c >> 8;
      }
      return out;
    }
    if (encoding === 'windows-1252') {
      if (!Codec._cp1252) {
        const dec = new TextDecoder('windows-1252'), map = new Map();
        for (let b = 0; b < 256; b++) map.set(dec.decode(new Uint8Array([b])), b);
        Codec._cp1252 = map;
      }
      const out = new Uint8Array(text.length);
      for (let i = 0; i < text.length; i++) out[i] = Codec._cp1252.get(text[i]) ?? 0x3F;
      return out;
    }
    const body = new TextEncoder().encode(text);
    if (!bom) return body;
    const out = new Uint8Array(body.length + 3);
    out.set([0xEF, 0xBB, 0xBF]); out.set(body, 3);
    return out;
  },
};

// a small dialog of the page's own: the browser's confirm() / prompt() are blocked inside the claude.ai viewer
// (they return at once, as Cancel), which kept dirty tabs from closing. → the chosen button's key (or the input text
// with key 'ok'), or null for Escape / outside click
// (v261, the comfort audit, lane 6; the interface audit's finding 12) ONE FRAME FOR EVERY BOX THE APP SHOWS - a question (uiAsk),
// Comment, Reset: the same backdrop, ground, edge, corners and buttons (.ui-ask-back / .ui-ask), and the same manners (STYLE-GUIDE 11):
//   A  Esc, or a press outside the box, leaves it and does nothing;
//   J  Tab and Shift+Tab stay in the box; Enter presses the button that has the keyboard, or else the main one; and when the box
//      closes the keyboard is back where it was;
//   M  with several boxes open a key goes to the one in front and to no other.
// → { back, box, close(value) }; onClose(value) is called once, with null for Esc / outside.
const uiBoxes = [];
function uiFrame({ cls = '', html, onClose, enter }) {
  const back = document.createElement('div'); back.className = 'ui-ask-back';
  const box = document.createElement('div'); box.className = 'ui-ask' + (cls ? ' ' + cls : ''); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.tabIndex = -1; back.appendChild(box);
  box.innerHTML = html;
  const from = document.activeElement, me = { back, box, close: null, key: null };
  const stops = () => [...box.querySelectorAll('button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])')].filter(e => !e.disabled && e.offsetParent !== null);
  let open = true;
  me.close = v => { if (!open) return; open = false; back.remove(); const i = uiBoxes.indexOf(me); if (i >= 0) uiBoxes.splice(i, 1);
    try { const top = uiBoxes[uiBoxes.length - 1], menu = from && from.closest && from.closest('#toolbar .tb-menu');
      if (top) { if (!top.box.contains(document.activeElement)) (top.box.querySelector('.ui-ask-input, button.main, button') || top.box).focus(); }      // (the box under it has the keyboard again)
      else if (from && from.isConnected && from !== document.body && from.offsetParent !== null) from.focus({ preventScroll: true });
      else if (menu) menu.querySelector('.tb-menu-btn').focus({ preventScroll: true });                                    // (a row of a menu that has shut: the menu's button)
      else if (window.editor && window.editor.focus) window.editor.focus(); } catch {}
    if (onClose) onClose(v === undefined ? null : v); };
  me.key = e => {
    if (e.key === 'Escape') { e.preventDefault(); me.close(null); }
    else if (e.key === 'Tab') { const s = stops(), at = s.indexOf(document.activeElement); if (!s.length) { e.preventDefault(); return; }
      if (at < 0 || (e.shiftKey && at === 0) || (!e.shiftKey && at === s.length - 1)) { e.preventDefault(); s[e.shiftKey ? s.length - 1 : 0].focus(); } }
    else if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) { const t = e.target; if (t && t.tagName === 'BUTTON' && box.contains(t)) return;      // (the button with the keyboard: its own click)
      if (t && t.tagName === 'TEXTAREA') return; if (enter) { e.preventDefault(); enter(); } }
  };
  back.addEventListener('mousedown', e => { if (e.target === back) me.close(null); });
  // (v261-pre6: the menu of one of the box's own typing boxes - .bench-menu, lane 2's engine, which takes the keyboard when the keyboard opened it - is part of the box)
  const ofBox = n => !!n && (box.contains(n) || !!(n.closest && n.closest('.bench-menu')));
  box.addEventListener('focusout', e => { if (open && uiBoxes[uiBoxes.length - 1] === me && e.relatedTarget && !ofBox(e.relatedTarget)) setTimeout(() => { if (open && uiBoxes[uiBoxes.length - 1] === me && !ofBox(document.activeElement)) { const s = stops(); (s[0] || box).focus(); } }, 0); });
  uiBoxes.push(me); document.body.appendChild(back);
  return me;
}
// (one listener for all the boxes: the key is the front box's, and the page under it hears nothing)
addEventListener('keydown', e => { const me = uiBoxes[uiBoxes.length - 1]; if (!me) return; if (document.querySelector('.bench-menu')) return;      // (a field's own menu is open in the box: the key is the menu's - Esc shuts it, not the box)
  e.stopPropagation(); me.key(e); }, true);
window.benchFrame = uiFrame;
function uiAsk({ title, text = '', buttons, input = null, report = '' }) {      // (v255: report - a longer text in fixed-width letters, scrolled in a wider box)
  return new Promise(resolve => {
    const esc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const pick = b => f.close(b.key === 'ok' && inp ? (inp.value.trim() || null) : b.key);
    const f = uiFrame({ cls: report ? 'wide' : '', onClose: resolve, enter: () => pick(buttons.find(b => b.main) || buttons[0]),
      html: `<div class="ui-ask-title">${esc(title)}</div>` + (text ? `<div class="ui-ask-text">${esc(text)}</div>` : '') +
      (report ? `<pre class="ui-ask-pre">${esc(report)}</pre>` : '') +
      (input !== null ? `<input class="ui-ask-input" spellcheck="false" value="${esc(input)}">` : '') +
      // (v261, lane 6: rule D) every button of a box says in its hover what a press does, and its key (a caller's own words: button.title)
      `<div class="ui-ask-btns">${buttons.map((b, i) => `<button data-i="${i}"${b.main ? ' class="main"' : ''} title="${esc(b.title || (b.main ? b.label + ': the Enter key does this too' : (b.key === 'no' || b.key === 'cancel' || b.key == null) ? 'Change nothing and close this box: the Esc key and a press outside it do this too' : b.label))}">${esc(b.label)}</button>`).join('')}</div>` });
    const box = f.box, inp = box.querySelector('.ui-ask-input');
    box.addEventListener('click', e => { const b = e.target.closest('button'); if (b) pick(buttons[+b.dataset.i]); });
    if (inp) { inp.focus(); const dot = inp.value.lastIndexOf('.'); inp.setSelectionRange(0, dot > 0 ? dot : inp.value.length); }
    else (box.querySelector('button.main') || box.querySelector('button')).focus();
  });
}

// (v242) COMMENT. Chip, 9 Dec 2026: "Is there any way to put a 'Comment' button on the app, so that a user could alert
// me of any problem, by composing a short message that somehow gets sent to me?" - he chose a form service. The app
// has no server: Send posts the message to a Google Form of his (COMMENT_FORM: the form's formResponse address and
// the entry.N name of each of its questions), whose answers collect in his sheet. The answer to such a post cannot
// be read from a page (no-cors), so "Sent" means it went out; Copy report puts the same text on the clipboard for
// where the post cannot go out (no internet, the claude.ai pane) or while no form is set. Sent with it: the version,
// the chip, the browser - and the top file's text only if the person ticks it.
// (Chip's form, 9 Dec 2026: its four questions in the order Message, Contact, Details, Program, as his pre-filled link gave them)
const COMMENT_FORM = { url: 'https://docs.google.com/forms/d/e/1FAIpQLSdyzHbxzFY01YFqkOupWF8iEgJ1H6idkFoRb-sXdgvP6hEfMw/formResponse',
  message: 'entry.1988908992', contact: 'entry.957340027', details: 'entry.475938222', program: 'entry.1840893948' };
function commentBox() {
  if (document.querySelector('.ui-comment')) return;
  const esc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // (the program sent is the file in the editor - the tab in front - under its own name; pre28 asked the editor for
  // getText(), which it has not: the tick sent nothing - Chip, 9 Dec 2026: "I didn't see a file arrive")
  const proj = window.spin2project, top = proj && proj.top, chip = /\.spin$/i.test((top && top.name) || '') ? 'P1' : 'P2';
  const name = (proj && proj.activeName && proj.activeName()) || (top && top.name) || '';
  const ver = (document.querySelector('.brand-ver') || {}).textContent || '', where = location.protocol === 'file:' ? 'opened from a file' : location.hostname;
  const details = `Propeller Bench ${ver.trim()} · ${chip} · ${where}\n${navigator.userAgent}`;
  const prog = () => { try { return String((window.editor && window.editor.text) || '').slice(0, 60000); } catch { return ''; } };
  const can = !!(COMMENT_FORM.url && COMMENT_FORM.message);
  const frame = uiFrame({ cls: 'ui-comment', html: `<div class="ui-ask-title">Comment</div><div class="ui-ask-text">A problem, or an idea, for the maker of Propeller Bench.</div>` +
    `<textarea class="ui-ask-input cm-msg" rows="6" spellcheck="true" placeholder="What happened, and what you expected"></textarea>` +
    `<input class="ui-ask-input cm-who" spellcheck="false" placeholder="Your name or e-mail, if you would like an answer (optional)">` +
    `<label class="cm-prog" title="Send the text of the file in the editor with your message, so the fault can be tried. Not ticked: only the message and the line below go"><input type="checkbox"> Include my program${name ? ' (' + esc(name) + ')' : ''}</label>` +
    `<div class="cm-det" title="This goes with your message">${esc(details).replace(/\n/g, '<br>')}</div>` +
    // (v252) Share run: the form can't take a file, so the run goes on the forum - offered while a virtual run is there
    (window.spin2shareRun && window.spin2shareRun.can() ? `<div class="cm-run">A run of the Virtual chip can go with it: <button data-k="run" title="Save this run as a .benchrun file that replays exactly what you saw - post it on the forum (this form can't take files)">Save a run to go with this</button></div>` : '') +
    `<div class="cm-note"></div>` +
    `<div class="ui-ask-btns">${can ? '<button class="main" data-k="send" title="Send the message to the maker of Propeller Bench, with the line above">Send</button>' : ''}<button data-k="copy"${can ? '' : ' class="main"'} title="Put the same text on the clipboard, to paste into a mail or a forum post: for where the message cannot be sent from here">Copy report</button><button data-k="no" title="Send nothing and close this box: the Esc key and a press outside it do this too">Cancel</button></div>` });
  const box = frame.box;
  const msg = box.querySelector('.cm-msg'), note = box.querySelector('.cm-note');
  const close = () => frame.close(null);
  const report = () => { const who = box.querySelector('.cm-who').value.trim(), withProg = box.querySelector('.cm-prog input').checked;
    return { message: msg.value.trim(), contact: who, details, program: withProg ? '----- ' + name + ' -----\n' + prog() : '' }; };
  const asText = r => r.message + (r.contact ? '\n\nFrom: ' + r.contact : '') + '\n\n' + r.details + (r.program ? '\n\n' + r.program : '');
  box.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return; const k = b.dataset.k;
    if (k === 'no') return close();
    if (k === 'run') { const what = msg.value.trim(); close(); window.spin2shareRun.save({ what }); return; }      // (v252: Share run's panel; the file goes on the forum)
    const r = report(); if (!r.message) { note.textContent = 'Write a few words first.'; msg.focus(); return; }
    if (k === 'copy') { try { await navigator.clipboard.writeText(asText(r)); note.textContent = 'Copied: paste it into a mail or a forum post.'; } catch { note.textContent = 'This browser would not copy from here: select the text and copy it.'; } return; }
    const body = new URLSearchParams(); for (const f of ['message', 'contact', 'details', 'program']) if (COMMENT_FORM[f] && r[f]) body.set(COMMENT_FORM[f], r[f]);
    b.disabled = true; note.textContent = 'Sending…';
    try { await fetch(COMMENT_FORM.url, { method: 'POST', mode: 'no-cors', body }); note.textContent = 'Sent. Thank you.'; setTimeout(close, 1400); }
    catch { b.disabled = false; note.textContent = 'It could not be sent from here (no internet?): use Copy report.'; }
  });
  msg.focus();
}
window.benchComment = commentBox;
document.addEventListener('click', e => { if (e.target && e.target.closest && e.target.closest('#tb-comment')) commentBox(); });      // (closest: a press on the button's picture is a press on the button)

// (v227) A file input to .click(): IN THE PAGE, hidden, until it has answered. One that is only a variable can be
// collected by Safari before the person has chosen, and then its change never comes - dgately, 29 Nov 2026, macOS
// Safari: "Adding files using the Add files... link in the Messages panel is not adding those files", "using the
// File/Open menu does not fix the error", "The only way ... is dropping the files onto the Editor panel".
function pickerInput(opts) {
  for (const old of document.querySelectorAll('input.bench-pick')) old.remove();          // (one whose dialog was cancelled)
  const inp = document.createElement('input'); inp.type = 'file'; inp.className = 'bench-pick'; Object.assign(inp, opts || {});
  inp.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0';
  inp.addEventListener('cancel', () => inp.remove());
  document.body.appendChild(inp);
  return inp;
}
window.pickerInput = pickerInput;
// (v240-pre4) EVERY QUESTION THE APP ASKS IS uiAsk - never the browser's confirm() / prompt(): inside the claude.ai
// pane those are blocked and answer No at once, WITH NOTHING SHOWN (Chip, 7 Dec 2026: "I added them both, but no view" -
// "Add from a file…" had asked with confirm() and been refused unseen). → a promise of true / false; of the text, or null.
window.benchAsk = (title, text, yes) => uiAsk({ title, text: text || '', buttons: [{ key: 'yes', label: yes || 'OK', main: true }, { key: 'no', label: 'Cancel' }] }).then(r => r === 'yes');
// (v268-pre10; Chip, 31 Dec 2026, in Brave, with the browser's box "Upload 16,350 files to this site? This will upload all files from "P2Bench". Only do this
// if you trust the site.": "I tried to "choose folder" to allow another file to open and I got this message.") A FOLDER ASKED FOR THROUGH A FILE INPUT
// (<input webkitdirectory> - the only way where the browser gives a page no folder picker: Brave, Firefox, Safari; and the SD card's Add folder in every
// browser) makes the browser say "upload", count every file under the folder and warn. The app says first, in its own box, what that box means: nothing
// is sent anywhere. why: what the app does with the folder. Resolves true to go on to the browser's picker (the press on its button is the gesture).
window.benchFolderAsk = why => uiAsk({ title: 'The browser will ask to \u201Cupload\u201D the folder', text: 'That is its wording for letting this page read a folder. Nothing is sent anywhere. ' + why + ' Choose the folder itself, not a large one above it: every file under it is counted.',
  buttons: [{ key: 'yes', label: 'Choose folder', main: true, title: 'Go on to the browser\'s folder picker (Enter)' }, { key: 'no', label: 'Cancel' }] }).then(r => r === 'yes');
window.benchChoose = (title, text, buttons, report) => uiAsk({ title, text: text || '', buttons, report: report || '' });      // (v249: more than yes and no - the key of the button pressed)
window.benchAskText = (title, text, value) => uiAsk({ title, text: text || '', input: value == null ? '' : String(value), buttons: [{ key: 'ok', label: 'OK', main: true }, { key: 'no', label: 'Cancel' }] }).then(r => r === 'no' ? null : r);
// ── browser host (used when not running inside Electron) ────────────────────
function makeWebHost() {
  const types = [{ description: 'Spin2 source', accept: { 'text/plain': ['.spin2', '.spin', '.txt'] } }, { description: 'Propeller Bench run (Share run)', accept: { 'application/octet-stream': ['.benchrun'] } }];
  // Open… takes one file or several (each opens in a tab; data files go to the compiler's files)
  const pickViaInput = () => new Promise(resolve => {
    const inp = pickerInput({ multiple: true });
    inp.onchange = async () => {
      const fs = [...inp.files]; inp.remove();
      resolve(fs.length ? await Promise.all(fs.map(async f => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }))) : null);
    };
    inp.click();
  });
  // inside the claude.ai viewer, plain download links are blocked: files go through its 'downloads' capability
  let viewerDl = null;
  try { if (window.claude && window.claude.use) window.claude.use('downloads').then(d => { viewerDl = d; }, () => {}); } catch {}
  // → { name } once handed over, or null if the viewer declined or it failed (the tab then stays unsaved)
  // The viewer saves only some extensions (txt, json, md, zip, ...: not .spin2, .bin or .bmp), so any other file goes
  // in a .zip of its own (name.spin2.zip holding name.spin2), its name and bytes untouched
  const VIEWER_EXT = /\.(gif|png|jpe?g|webp|mp4|webm|txt|json|md|docx|pptx|epub|csv|ttf|html|svg|pdf|xlsx|zip|fig)$/i;
  const viewerName = name => VIEWER_EXT.test(name) ? name : name + '.zip';
  const download = async (name, bytes) => {
    if (viewerDl) {
      const fn = viewerName(name), data = fn === name ? bytes : makeZip([[name, bytes]]);
      try { await viewerDl.save({ filename: fn, data: new Blob([data]) }); return { name }; }
      catch (e) {
        console.warn('download', e);
        const why = e && e.code === 'declined' ? null : e && e.code === 'rate_limited' ? 'Another save is still waiting for an answer: try again in a moment.'
          : `claude.ai didn't save it${e && e.message ? ': ' + e.message : ''}${e && e.code ? ' (' + e.code + ')' : ''}.`;
        if (why) await uiAsk({ title: `${fn} wasn't saved`, text: why, buttons: [{ key: 'ok', label: 'OK', main: true }] });
        return null;
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    a.download = name; document.body.append(a); a.click(); a.remove();      // (in the document: some browsers ignore a click on a link that is not)
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return { name };
  };
  window.spin2saveFile = download;                   // (the simulators' memory images and SD files go out the same way: v182)
  const canFS = 'showOpenFilePicker' in window && window.self === window.top;
  // (v232-pre10) THE FILE WINDOWS OPEN WHERE THE LAST ONE WAS (Chip, 2 Dec 21:31: "every time I go to open or save a file, the browser has no memory of
  // what folder we were last in"). The browser keeps a last folder for each SITE - and a page opened as a file, under a new name at each build, is no
  // site it knows. So the page keeps it: the handle of the last file opened or saved (or folder chosen) is given to the next picker as `startIn` - a
  // file's handle starts it in that file's folder - and is kept in the browser (IndexedDB holds handles) for the next visit. Save As starts at the
  // file's own place when it has one. A handle that no longer answers (the folder is gone) is dropped and the picker opens as it used to.
  const place = (() => {
    let last = null, read = false;
    const db = () => new Promise((res, rej) => { const q = indexedDB.open('spin2-places', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
    const load = async () => { if (read) return last; read = true; try { const d = await db(); last = await new Promise(res => { const r = d.transaction('kv').objectStore('kv').get('last'); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); }); d.close(); } catch (e) {} return last; };
    const seen = h => { if (!h) return; last = h; read = true; db().then(d => { try { d.transaction('kv', 'readwrite').objectStore('kv').put(h, 'last'); } catch (e) {} d.close(); }, () => {}); };
    // pick(fn, opts, own): the picker called with startIn (own: this file's own handle, before the last place); if it will not have that, without
    const pick = async (fn, opts, own) => { const at = own || await load(); if (at) { try { return await fn({ ...opts, id: 'propeller-bench', startIn: at }); } catch (e) { if (e && e.name === 'AbortError') throw e; if (!own) { last = null; } } } return fn({ ...opts, id: 'propeller-bench' }); };
    // (v255-pre7) THE FOLDER CHOSEN FOR THE COMPILER is kept too, under its own key (src/compile.js asks Chrome for it again at a Compile)
    const folder = async () => { try { const d = await db(); const h = await new Promise(res => { const r = d.transaction('kv').objectStore('kv').get('folder'); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); }); d.close(); return h; } catch (e) { return null; } };
    const setFolder = h => { db().then(d => { try { const st = d.transaction('kv', 'readwrite').objectStore('kv'); if (h) st.put(h, 'folder'); else st.delete('folder'); } catch (e) {} d.close(); }, () => {}); };
    return { pick, seen, folder, setFolder, get last() { return last; } };
  })();
  window.spin2place = place;                          // (Choose folder... in the build panel shares it: src/compile.js)
  return {
    isElectron: false,
    platform: navigator.platform.toLowerCase().includes('win') ? 'win32' : 'other',
    async open() {
      if (!canFS) return pickViaInput();
      try {
        const handles = await place.pick(o => window.showOpenFilePicker(o), { types, multiple: true }); if (handles && handles[0]) place.seen(handles[0]);
        return Promise.all(handles.map(async handle => { const f = await handle.getFile(); return { name: f.name, handle, bytes: new Uint8Array(await f.arrayBuffer()) }; }));
      } catch (e) { if (e.name === 'AbortError') return null; return pickViaInput(); }
    },
    async save(file, bytes) {
      if (!file.handle) return this.saveAs(file, bytes);
      const w = await file.handle.createWritable(); await w.write(bytes); await w.close();
      return { name: file.name, handle: file.handle };
    },
    async saveAs(file, bytes) {
      if (!canFS) {        // no file picker here (the claude.ai viewer, Firefox, Safari): ask for the name, then download
        const name = await uiAsk({ title: 'Save As', text: viewerDl ? 'The file goes to your Downloads folder. claude.ai saves only a few kinds of file as they are, so a .spin2 comes zipped (name.spin2.zip). For real Save and Save As, open P2_Bench.html (the packed page, as a file) in Chrome or Edge.'
            : 'The file goes to your Downloads folder under this name: this browser can\'t save a file in place. Chrome and Edge can.', input: file.name,
          buttons: [{ key: 'ok', label: 'Download', main: true }, { key: null, label: 'Cancel' }] });
        if (!name) return null;
        return download(/\.[A-Za-z0-9]+$/.test(name) ? name : name + '.spin2', bytes);
      }
      try {
        const handle = await place.pick(o => window.showSaveFilePicker(o), { suggestedName: file.name, types }, file.handle || null); place.seen(handle);
        const w = await handle.createWritable(); await w.write(bytes); await w.close();
        return { name: handle.name, handle };
      } catch (e) { if (e.name === 'AbortError') return null; return download(file.name, bytes); }
    },
    download,
    async confirmDiscard(name) {
      const r = await uiAsk({ title: `${name} has changes that aren't saved`, text: 'Save them before closing?',
        buttons: [{ key: 'save', label: 'Save', main: true }, { key: 'discard', label: "Don't save" }, { key: 'cancel', label: 'Cancel' }] });
      return r || 'cancel';
    },
    setTitle(t) { document.title = t; },
    setDirty() {},
    onMenu() {},
    closeNow() {},
    async initialFile() { return null; },
    async readDropped(f) { return { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }; },
    async saveBinary(_file, name, bytes) {
      const bin = [{ description: 'P2 binary', accept: { 'application/octet-stream': ['.bin'] } }];
      if (!canFS) return download(name, bytes);
      try {
        const handle = await place.pick(o => window.showSaveFilePicker(o), { suggestedName: name, types: bin }, (_file && _file.handle) || null); place.seen(handle);
        const w = await handle.createWritable(); await w.write(bytes); await w.close();
        return { name: handle.name };
      } catch (e) { if (e.name === 'AbortError') return null; return download(name, bytes); }
    },
  };
}

// ── main ────────────────────────────────────────────────────────────────────
(async function main() {
  let face = new FontFace('Spin2Mono', `url(${FONT_URL})`, { weight: '100 800' });
  try { await face.load(); document.fonts.add(face); } catch (e) { console.warn('font failed to load', e); }
  // (16 Dec 2026; Chip: "Let's do #2" - a line-spacing setting) THE DIAGRAM CHARACTERS FIT THE LINE: the font has a second axis,
  // 'YSQZ' (tools/parallax-glyphs.py): 0 = made for lines of 1.5 x the text size, 1 = for 1.2 x (the Parallax font's own 1 x 2
  // cell). The face is made again with the axis set for the spacing (a canvas takes its font's axes from the face), and the
  // editor measures and draws again. --dg-line: the same spacing for drawings shown as plain text (the Knowledge Base).
  { let now = 0, timer = 0;
    // (v260-pre26) for a detached window (src/popout.js): a face added by script belongs to this page alone - over there the app's font was missing, so
    // its text was in the system's monospace and the Diagram window's part symbols were empty boxes (Chip's picture, 23 Dec 2026)
    window.spin2font = { family: 'Spin2Mono', get url() { return new URL(FONT_URL, document.baseURI).href; }, bytes() { return this._b || (this._b = fetch(FONT_URL).then(r => { if (!r.ok && r.status) throw 0; return r.arrayBuffer(); }).catch(() => null)); }, desc: () => (now ? { weight: '100 800', variationSettings: `"YSQZ" ${now}` } : { weight: '100 800' }) };
    window.spin2fontSquish = (f, set) => {          // f: the line's height as it is, over the text size; set: the setting
      const q = Math.round(Math.max(0, Math.min(1, (1.5 - f) / 0.3)) * 1000) / 1000;
      document.documentElement.style.setProperty('--dg-line', ((set || f) - 0.05).toFixed(3));
      if (q === now) return; now = q; clearTimeout(timer);
      timer = setTimeout(async () => {
        const want = now, nf = new FontFace('Spin2Mono', `url(${FONT_URL})`, { weight: '100 800', variationSettings: `"YSQZ" ${want}` });
        try { await nf.load(); if (want !== now) return; document.fonts.add(nf); document.fonts.delete(face); face = nf; window.dispatchEvent(new Event('spin2font'));
          const e = window.editor; if (e) { e._measureFont(); e._relayoutAll(); } } catch (err) { console.warn('font axis', err); }
      }, 30);
    };
  }

  const host = window.spin2host || makeWebHost();
  document.body.classList.toggle('electron', !!host.isElectron);
  const ed = new Spin2Editor(document.getElementById('editor'));
  // (v233-pre11) the minimap at the editor's right edge (View | Minimap): on unless turned off
  // (v260-pre41, the audit's 28) A SWITCH IN THE VIEW MENU IS A FIXED NAME WITH A TICK WHEN IT IS ON (class on; style.css [data-sw]): it had been said five ways
  const pipesLabel = () => { const b = document.querySelector('#tbm-view [data-cmd="togglePipes"]'); if (b) b.classList.toggle('on', !!ed.showPipes); };
  const mmLabel = () => { const b = document.getElementById('mm-btn'); if (b) b.classList.toggle('on', !!ed.mmOn); };
  { let on = true; try { on = localStorage.getItem('spin2.minimap') !== '0'; } catch {} ed.setMinimap(on); setTimeout(mmLabel, 0); setTimeout(pipesLabel, 0); }
  window.editor = ed;
  const styles = new StyleSettings(ed, document.getElementById('stylepanel'));
  window.spin2styles = styles;
  window.styleSettings = styles;
  // (v227) View | App theme: the whole page's colours (src/style.css, html.app-*); kept in localStorage 'spin2.appTheme'
  { const sel = document.getElementById('app-theme'), IDS = ['dark', 'contrast', 'light', 'light-contrast'];
    const set = (id, keep) => { if (!IDS.includes(id)) id = 'dark'; for (const k of IDS) document.documentElement.classList.toggle('app-' + k, k === id && k !== 'dark'); if (sel) sel.value = id;
      // (v228-pre1) the editor's line-number column follows a LIGHT app theme: its colours are #gutter-ink's in style.css, which the
      // build turns for each theme like every other colour; in the two dark themes the editor theme's own gutter stays
      { const pr = document.getElementById('gutter-ink'), cs = pr && /^light/.test(id) ? getComputedStyle(pr) : null, b = cs && getComputedStyle(pr.firstElementChild);
        ed.gutterInk = cs ? { bg: cs.backgroundColor, text: cs.color, active: b.color } : null; ed.requestDraw(); }
      if (keep) try { localStorage.setItem('spin2.appTheme', id); } catch {} return id; };
    let was = 'dark'; try { was = localStorage.getItem('spin2.appTheme') || 'dark'; } catch {}
    set(was, false);
    if (sel) sel.addEventListener('change', () => set(sel.value, true));
    window.spin2appTheme = { set: id => set(id, true), get: () => IDS.find(k => k !== 'dark' && document.documentElement.classList.contains('app-' + k)) || 'dark', ids: IDS }; }
  // (v227) View | Theme: the looks of Styles in the menu (JonnyMac: "Is there an overall page theme setting?"; Chip: "Some theme options under View would be good")
  { const sel = document.getElementById('view-theme');
    if (sel) { for (const t of styles.themes) { const o = document.createElement('option'); o.value = t.id; o.textContent = t.name; o.title = t.desc; sel.appendChild(o); }
      const show = () => { sel.value = styles.theme; }; (styles.onTheme = styles.onTheme || []).push(show); show();
      sel.addEventListener('change', () => { const id = sel.value, why = styles.themeAsks(id);      // (v240-pre4: asked in the page, not with confirm())
        if (!why) { if (!styles.chooseTheme(id)) show(); return; }
        show(); window.benchAsk('Change the theme?', why, 'Change it').then(ok => { if (ok) styles.chooseTheme(id, () => true); show(); }); }); } }

  const defaultEol = host.platform === 'win32' ? '\r\n' : '\n';
  const $ = id => document.getElementById(id);
  const project = setupProject({ ed, host, $, defaultEol });
  window.spin2project = project;
  if (!host.download) host.download = (name, bytes) => host.saveBinary(project.top || {}, name, bytes);
  const status = {
    pos: $('st-pos'), ins: $('st-ins'), enc: $('st-enc'), eol: $('st-eol'), zoom: $('st-zoom'), block: $('st-block'), diag: $('st-diag'),
  };

  function updateTitle() {
    const file = project.active; if (!file) return;
    const t = `${ed.buf.dirty ? '● ' : ''}${file.name} — Propeller Bench`;
    host.setTitle(t); host.setDirty(project.anyDirty);
    $('tb-name').textContent = (ed.buf.dirty ? '● ' : '') + file.name;
    chipUi();
  }
  // the load buttons say what they do for the chip the top file is for (.spin: a P1, whose "flash" is its EEPROM)
  let chipShown = '', vchipShown = '';
  // (v262-pre7; HIS WORD OF 26 DEC 01:58 on Q6-11: "i agree" - STYLE-GUIDE 11, rule 21; lane 4's finding) THE PAGE HAS TWO CHIPS TO READ:
  //   document.body.dataset.chip    'p1' | 'p2'   THE TOP FILE'S chip (or a held binary image's): Compile, the REAL side, the code's own words. As always.
  //   document.body.dataset.vchip   'p1' | 'p2'   THE VIRTUAL SIDE'S chip: THE RUN'S while a Virtual run lives (spin2vp2.active: running, paused or stopped
  //                                               at a breakpoint), whatever becomes the top file meanwhile; with no run, the top file's. Always set.
  // WHILE A VIRTUAL RUN LIVES, THE VIRTUAL SIDE IS THE RUN'S CHIP. A P2 run alive and a .spin made the top file (New, Open, a tab's double click) turned the
  // Virtual side's tools and words to the P1's over the P2's run. The run is not stopped by a change of the top file; when it ends, vchip is the top file's.
  // In the markup, what shows for one chip only: class p1-only / p2-only by `chip` (src/style.css, as before); class v-p1-only / v-p2-only by `vchip` - for
  // what is the Virtual side's (the top bar's VIRTUAL frame has them; the Tools list is lane 4's and the panel lane 3's to turn).
  // The words this file swaps (data-p1-title, data-p1-text, the Virtual chip's Load flash and Boot) go by the chip of the side they stand on.
  const VIRT = '#tbg-virtual, #vp2-tools, [id^="vp2-"]';
  const swapWords = (p1, virt) => {
    for (const el of document.querySelectorAll('[data-p1-title]')) { if (!!el.closest(VIRT) !== virt) continue; if (el.dataset.p2Title === undefined) el.dataset.p2Title = el.title; const t = p1 ? el.dataset.p1Title : el.dataset.p2Title; if (el.title !== t) el.title = t; }
    for (const el of document.querySelectorAll('[data-p1-text]')) { if (!!el.closest(VIRT) !== virt) continue; if (el.dataset.p2Text === undefined) el.dataset.p2Text = el.textContent; const t = p1 ? el.dataset.p1Text : el.dataset.p2Text; if (el.textContent !== t) el.textContent = t; } };
  function chipUi() {
    // (v219: a binary image held by Load binary... decides while it is held - a P1 image makes this the P1's bench)
    const top = project.top || project.active, held = window.spin2raw && window.spin2raw.image, p1 = held ? !!held.p1 : !!top && /\.spin$/i.test(top.name), c = p1 ? 'p1' : 'p2';
    if (c !== chipShown) { chipShown = c;
      document.body.dataset.chip = c;
      const ram = document.querySelector('[data-cmd="loadRam"]'), fl = document.querySelector('[data-cmd="loadFlash"]');
      if (ram && fl) {
        if (!ram.dataset.p2) { ram.dataset.p2 = ram.title; fl.dataset.p2 = fl.title; }
        fl.textContent = p1 ? 'Load EEPROM' : 'Load Flash';
        ram.title = p1 ? 'Compile and download to the P1\'s RAM (F10): it runs until the next reset' : ram.dataset.p2;
        fl.title = p1 ? 'Compile, program the P1\'s EEPROM, verify it and run (F11): the program then starts at every power-up' : fl.dataset.p2; }
      // any other control with a P1 wording (data-p1-title / data-p1-text) that is not the Virtual side's: swapped with its P2 one
      swapWords(p1, false); }
    vchipUi();
  }
  // the Virtual side's chip, and what follows it. Called with chipUi, when the Run button changes (a run begins or ends) and on the page's own slow tick.
  function vchipUi() {
    const v = window.spin2vp2, st = v && v.active ? v.state : null, c = st ? (st.chip === 'p1' ? 'p1' : 'p2') : (chipShown || 'p2'), p1 = c === 'p1';
    if (c === vchipShown) return; vchipShown = c;
    document.body.dataset.vchip = c;
    // the Virtual chip's Load flash: the P1's EEPROM
    const vf = document.getElementById('vp2-loadflash');
    if (vf) { if (!vf.dataset.p2) { vf.dataset.p2 = vf.title; vf.dataset.p2t = vf.textContent; }
      vf.textContent = p1 ? 'Load EEPROM' : vf.dataset.p2t;
      vf.title = p1 ? 'Compile, write the program into the virtual P1\'s EEPROM (a 24LC256 on P28 / P29), then power on: the ROM\'s booter reads it and starts it' : vf.dataset.p2; }
    const vb = document.getElementById('vp2-boot');
    if (vb) { if (!vb.dataset.p2) vb.dataset.p2 = vb.title; vb.title = p1 ? 'Power-on of the virtual P1: the ROM\'s booter checks P31 for a host, then boots from the EEPROM as it is (Load EEPROM puts a program there)' : vb.dataset.p2; }
    swapWords(p1, true);
    if (window.spin2vp2 && window.spin2vp2.chipChanged) window.spin2vp2.chipChanged();
  }
  window.spin2vchip = () => { vchipUi(); return vchipShown || 'p2'; };
  function updateStatus() {
    const file = project.active; if (!file) return;
    const h = ed.buf.clip(ed.sel.head);
    const selLen = ed.selectionText.length;
    status.pos.textContent = `Ln ${h.line + 1}, Col ${h.ch + 1}` + (selLen ? `  (${selLen} selected)` : '');
    status.ins.textContent = ed.overwrite ? 'Overstrike' : 'Insert'; status.ins.classList.toggle('on', !!ed.overwrite);
    status.block.textContent = (ed.lex[h.line]?.block || '').toUpperCase() + (ed.lex[h.line]?.end?.pasm ? ' · inline PASM' : '');
    status.enc.textContent = file.encoding.toUpperCase() + (file.bom ? ' BOM' : '');
    status.eol.textContent = file.eol === '\r\n' ? 'CRLF' : 'LF';
    status.zoom.textContent = `${ed.fontSize}px`;
    const d = ed.diagnosticAt(h.line);
    // (v261-pre5, lane 6) a word said in the status line (window.benchSay) stands for its few seconds; then the line's own message is back
    if (said && Date.now() < said.until) { status.diag.textContent = said.text; status.diag.title = said.text; status.diag.style.color = said.kind === 'err' ? '' : said.kind === 'warn' ? '#ffb02e' : '#9fb0c6'; return; }
    said = null; { const t = d ? `${d.severity}: ${d.message}` : ''; if (status.diag.title !== t) status.diag.title = t; }      // (v261-pre6: the message's whole words as its hover - it is cut with dots where the line is short)
    status.diag.textContent = d ? `${d.severity}: ${d.message}` : '';
    status.diag.style.color = d && d.severity === 'warning' ? '#ffb02e' : '';
  }
  // (v261-pre5, lane 6: rule L) SAY A WORD IN THE STATUS LINE - for a thing that could not be done and has no window of its own to say so in.
  // window.benchSay(text, 'err' | 'warn' | 'ok', seconds = 7) - red, amber (a thing to know that is no failure), grey. It is cut with dots where the line is short; its hover has all of it.
  let said = null, saidT = 0;
  window.benchSay = (text, kind = 'err', secs = 7) => { said = { text: String(text), kind, until: Date.now() + secs * 1000 }; clearTimeout(saidT); saidT = setTimeout(() => { try { updateStatus(); } catch (x) {} }, secs * 1000 + 30); try { updateStatus(); } catch (x) {} };
  ed.on('cursor', updateStatus);
  status.ins.addEventListener('mousedown', e => { e.preventDefault(); ed.setOverwrite(!ed.overwrite); ed.focus(); });
  ed.on('zoom', updateStatus);
  ed.on('diagnostics', updateStatus);          // (v227) a compile set or cleared the marks: the status bar's message follows at once, not at the cursor's next move
  ed.on('change', () => { updateTitle(); updateStatus(); });

  const build = setupCompiler({ ed, host, getFile: () => project.top, project, $ });
  project.attach(build);
  project.on('active', () => { updateTitle(); updateStatus(); });
  project.on('top', () => { build.reset(); chipUi(); });
  // (v262-pre4, lane 6; lane 8's finding on pre4: "File > Open says other.spin is the TOP file; then a double click on mine.spin2's tab - and the foot still
  // says other.spin is the TOP file") A LINE ABOUT THE TOP FILE THAT IS NO LONGER TRUE IS TAKEN AWAY AT ONCE: "X is the TOP file now: ... To build Y again,
  // double-click its tab." stands only while X is the top file and Y is still open; "... M is still the TOP file ..." only while M is. Whatever changes the
  // top file next says its own line after this (New, Open, a tab's double click).
  { const stale = () => { try { if (!said || !said.text || Date.now() > said.until) return; const t = project.top ? project.top.name : '';
      const now = /^(.+?) is the TOP file now: .*?To build (.+?) again, double-click its tab\.$/.exec(said.text), still = /\. (.+?) is still the TOP file: /.exec(said.text);
      if ((now && (now[1] !== t || !project.byName(now[2]))) || (still && still[1] !== t)) window.benchSay('', 'ok', 0.01); } catch (x) {} };
    project.on('top', stale); project.on('active', stale);
    try { new MutationObserver(stale).observe($('tabs'), { childList: true }); } catch (x) {} }      // (a tab that is closed without being in front fires neither: the row of tabs itself is watched)
  window.spin2build = build;
  // one set of DEBUG windows per P2 in one layer (titles "P2 \u00b7 ..." / "Virtual P2 \u00b7 ..."): the board's and the
  // simulator's windows never share a name, and each one's Stop / Load closes only its own
  const displays = new DebugDisplays($('dbgwins'), { label: 'Virtual P2' });
  const hwDisplays = new DebugDisplays($('dbgwins'), { label: 'P2', shared: displays.shared });
  // DEBUG windows float below the toolbar, so a POS of 0,0 can't cover it
  const placeLayer = () => { $('dbgwins').style.top = $('toolbar').getBoundingClientRect().bottom + 'px'; };
  placeLayer(); addEventListener('resize', placeLayer);
  // "Don't show backtick messages" switches (Terminal and Virtual P2 share one setting; on at first)
  const cmdBoxes = [...document.querySelectorAll('.hide-cmds')];
  for (const b of cmdBoxes) {
    b.checked = !DebugDisplays.showCommands;
    b.addEventListener('change', () => {
      DebugDisplays.showCommands = !b.checked;
      for (const o of cmdBoxes) o.checked = b.checked;
      try { localStorage.setItem('spin2.hideBacktick', b.checked ? '1' : '0'); } catch {}
      window.dispatchEvent(new Event('spin2-show-commands'));
    });
  }
  window.spin2displays = displays; window.spin2hwdisplays = hwDisplays;
  const download = setupDownload({ ed, build, host, $, displays: hwDisplays });
  window.spin2download = download;
  const vp2 = setupVirtualP2({ ed, build, $, displays });
  window.spin2vp2 = vp2;
  const values = setupValues({ ed, $, vp2 });      // (v227) the Values mode: every name's value shown over it (src/values.js)
  window.spin2values = values;
  const assistant = new AssistantPanel({ editor: ed, build, vp2 });   // (v238: no pane - the page's side of the AI tools)
  { const bar = document.getElementById('aichange'); if (bar) { bar.querySelector('.aic-keep').addEventListener('click', () => assistant.keepChanges()); bar.querySelector('.aic-undo').addEventListener('click', () => assistant.undoChanges()); bar.querySelector('.aic-run').addEventListener('click', () => { vp2.simulate(); ed.focus(); }); } }
  // ── (v205) THE FRONT DOOR. The top bar keeps what a first-time user needs - Compile, Virtual P2, Load RAM - and the
  // rest sits in menus (File, Edit, View, Board); the Virtual P2 bar keeps the run's own buttons, and the instruments,
  // the board's chips and the chip-internals windows are in a Tools area that opens with one button and stays as left.
  // The buttons themselves are the same elements with the same ids: only where they sit has changed ──
  { const menus = [...document.querySelectorAll('#toolbar .tb-menu')];
    const B = m => m.querySelector('.tb-menu-btn'), POP = m => m.querySelector('.tb-menu-pop'), isOpen = m => !POP(m).hidden;
    const shut = except => { for (const m of menus) if (m !== except) { POP(m).hidden = true; B(m).setAttribute('aria-expanded', 'false'); } };
    // (v261, lane 6: room; lane 7's walk, seed 2011) A MENU LIES WHOLLY IN THE PAGE: at 1024 px the REAL frame's Board menu opened past the right edge
    // and the page scrolled sideways. It is moved left by what it would overhang, and is never taller than the page under the bar (it scrolls in itself).
    const fit = m => { const p = POP(m); p.style.left = ''; p.style.maxHeight = ''; const r = p.getBoundingClientRect(), over = r.right - (document.documentElement.clientWidth - 4);
      if (over > 0) p.style.left = Math.round(-Math.min(over, r.left - 4)) + 'px'; if (r.bottom > innerHeight - 4) { p.style.maxHeight = Math.max(80, innerHeight - r.top - 6) + 'px'; p.style.overflowY = 'auto'; } else p.style.overflowY = ''; };
    const openMenu = m => { shut(m); if (m.id === 'tbm-edit') editFill(); POP(m).hidden = false; B(m).setAttribute('aria-expanded', 'true'); fit(m); };      // (Edit's Cut, Copy, Paste, Select all are set for the code as it stands now: editFill, below)
    // (v261, the comfort audit, lane 6: rules A, C and J) A MENU BAR AS A HAND EXPECTS IT. With one menu open the pointer over another
    // menu's button opens that one; the keyboard works alone - Down / Up on a menu's button open it and go to its first / last row, the
    // arrows, Home and End move along the rows (a dimmed or hidden row is passed over; the two drop-downs of View are reached with Tab),
    // Right / Left go to the neighbouring menu, Esc shuts and puts the keyboard back on the menu's button, and a menu the keyboard has
    // left (Tab past its last row) shuts.
    const rows = m => [...POP(m).querySelectorAll('button')].filter(r => r.offsetParent !== null && !r.disabled);
    const go = (m, i) => { const r = rows(m); if (r.length) r[((i % r.length) + r.length) % r.length].focus(); };
    const side = (m, d) => { const live = menus.filter(x => B(x).offsetParent !== null), n = live[(live.indexOf(m) + d + live.length) % live.length]; openMenu(n); B(n).focus(); return n; };
    for (const m of menus) {
      const b = B(m), pop = POP(m);
      pop.setAttribute('role', 'menu'); for (const r of pop.querySelectorAll('button')) r.setAttribute('role', r.hasAttribute('data-sw') ? 'menuitemcheckbox' : 'menuitem');
      // (a press that follows the pointer's arrival within 0.4 s was on its way to OPEN this menu - it does not shut what the arrival opened)
      let came = 0;
      b.addEventListener('click', e => { e.stopPropagation(); const fresh = performance.now() - came < 400; came = 0; if (isOpen(m) && !fresh) shut(); else openMenu(m); });
      b.addEventListener('mouseenter', () => { if (!isOpen(m) && menus.some(isOpen)) { const inMenu = document.activeElement && document.activeElement.closest && document.activeElement.closest('#toolbar .tb-menu'); openMenu(m); came = performance.now(); if (inMenu) b.focus(); } });
      pop.addEventListener('click', e => { const t = e.target.closest('button'); if (t && !/^zoom/.test(t.dataset.cmd || '')) shut(); });   // (A- / A+: the menu stays for the next press)
      m.addEventListener('keydown', e => {
        if (e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key, onBtn = e.target === b, row = e.target.closest && e.target.closest('.tb-menu-pop button'), r = rows(m), at = r.indexOf(row);
        if (e.target.tagName === 'SELECT' && k !== 'Escape') return;                       // (a drop-down's arrows are its own)
        if (k === 'ArrowDown') { if (!isOpen(m)) openMenu(m); go(m, onBtn ? 0 : at + 1); }
        else if (k === 'ArrowUp') { if (!isOpen(m)) openMenu(m); go(m, onBtn ? -1 : at - 1); }
        else if (k === 'Home' && isOpen(m)) go(m, 0);
        else if (k === 'End' && isOpen(m)) go(m, -1);
        else if (k === 'ArrowRight' || k === 'ArrowLeft') { if (isOpen(m)) side(m, k === 'ArrowRight' ? 1 : -1); else if (onBtn) { const live = menus.filter(x => B(x).offsetParent !== null); B(live[(live.indexOf(m) + (k === 'ArrowRight' ? 1 : -1) + live.length) % live.length]).focus(); } else return; }      // (v261-pre3: with no menu open, along the menus' buttons - Ctrl+M, then Right)
        else if (k === 'Escape' && isOpen(m)) { shut(); b.focus(); e.stopPropagation(); }
        else return;
        e.preventDefault();
      });
      m.addEventListener('focusout', e => { if (isOpen(m) && e.relatedTarget && !m.contains(e.relatedTarget)) shut(); });
    }
    // (capture, on the window: a part of the page that keeps its presses to itself - a box over the code, a window being dragged - shuts the menu too)
    window.addEventListener('mousedown', e => { if (!e.target.closest || !e.target.closest('#toolbar .tb-menu')) shut(); }, true);
    window.addEventListener('resize', () => { for (const m of menus) if (isOpen(m)) fit(m); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') shut(); });
    // (v226-pre11; Kaio, forum #361) Continue, over the debug view with Step / Over / Out: the bar's Run / Pause, from there
    { const c = $('vp2-continue'), r = $('vp2-run'); if (c && r) c.addEventListener('click', () => r.click()); }
    // (v225) THE TOOLS ARE A LIST DOWN THE LEFT SIDE, beside the code, while the Virtual P2 / P1 panel is open (they were
    // rows of buttons between the editor and the pin trace). On unless the person shuts it with the Tools button; kept.
    const tools = $('vp2-tools'), tb = $('vp2-tools-btn'), panel = $('vp2');
    let want = !window.__noTools; try { const w = localStorage.getItem('spin2.toolsCol'); if (w === '0' || w === '1') want = w === '1'; } catch {}
    // (v260-pre22; the interface audit, finding 35) IT STAYS WHICHEVER BOTTOM TAB SHOWS: once the Virtual tab has brought it, a look at
    // Messages, Listing or the Terminal leaves it, so the editor does not jump sideways. It goes with the bottom panel, or with VIRTUAL's own click.
    let kept = false; const foot = $('buildpanel');
    // (v264-pre5; Chip, 28 Dec 2026: "I have seen the VIRTUAL button and View|Tools actually not work for bringing the P1/P2 virtual tools bar up") TWO FAULTS.
    // 1. The switch turned a wish the person could not see: pressed while the list was not there (no Virtual view yet, the side put away), it turned the
    //    wish OFF and said nothing - after that neither a run nor VIRTUAL brought the list, and the next press only turned the wish on again if the list
    //    could show. NOW THE SWITCH GOES BY WHAT IS SEEN: the list there -> it goes; not there -> it COMES, and the Virtual side with it if that was away.
    //    Its tick says whether the list is there.
    // 2. (since v264-pre4) "the Virtual view is shown" was asked of #vp2's box, which has none while no pane is shown under the control row: with the
    //    four panes put away the list could not come at all. It is asked of the panel and its view now.
    const sync = () => { const away = foot.hidden || document.body.classList.contains('virt-away'); if (!foot.hidden && window.spin2build && window.spin2build.view === 'vp2') kept = true /* (the Virtual view shown is the side shown: a new run after VIRTUAL put it away - the mark "away" is taken off a moment later) */; else if (away) kept = false; const on = want && kept; if (tools.hidden === on) { tools.hidden = !on; window.dispatchEvent(new Event('resize')); } tb.setAttribute('aria-expanded', String(on)); tb.classList.toggle('on', on); };
    const show = on => { want = !!on; try { localStorage.setItem('spin2.toolsCol', want ? '1' : '0'); } catch {}
      if (want && !kept) { document.body.classList.remove('virt-away'); if (foot.hidden && window.spin2build) window.spin2build.setView('vp2'); kept = true; }      // (asked for: it comes, whatever the view)
      sync(); };
    tb.addEventListener('click', () => show(tools.hidden));
    // a tool asked for while the list is shut (a script's click, the assistant's): the list opens, so the tool's own panel has its button to sit by
    document.addEventListener('click', e => { if (!want && e.target.closest && e.target.closest('#vp2-tools')) show(true); }, true);
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(sync).observe(panel);
    for (const x of [panel, foot]) new MutationObserver(sync).observe(x, { attributes: true, attributeFilter: ['hidden'] });
    sync();
    window.spin2tools = { show, sync, get shown() { return want; }, get visible() { return !tools.hidden; } };
  }
  window.spin2assistant = assistant;
  setupBenchApi(assistant);          // window.PropellerBench: the doorway for an outside assistant (a full Claude session in a browser pane)
  // (v238-pre19) THE CAPTIONS VIRTUAL AND REAL ARE SWITCHES (Chip, 6 Dec 2026: "Clicking on VIRTUAL or REAL should toggle all
  // mode-related presentations"; and of the Tools bar staying after Stop: Stop stops the chip, the caption puts its side away).
  //   VIRTUAL  shows / hides the virtual chip's side: its panel under the editor (and with it the Tools bar) and its windows
  //            (Scope, LEDs, Motor, Monitor, the breadboard ...). THE CHIP IS NOT STOPPED by hiding it. A run shows it again.
  //   REAL     shows / hides the Terminal (what the board prints, its port and baud; the real-P1 debugger's bar and panel are in
  //            it) and (v239-pre2) the windows the real side opened (data-side="real": the real P1's Pin map). The board is not touched.
  // The panel under the editor shows one view at a time, so showing one side's view puts the other's away there.
  { const cv = document.querySelector('#tbg-virtual .cap'), cr = document.querySelector('#tbg-real .cap'), B = document.body;
    const vShown = () => build.open && build.view === 'vp2' && !B.classList.contains('virt-away'), rShown = () => build.open && build.view === 'terminal';
    const sync = () => { if (build.open && build.view === 'vp2') B.classList.remove('virt-away'); if (build.open && build.view === 'terminal') B.classList.remove('real-away');   // (the panel on the Virtual view - a new run, its tab clicked - is the side shown: its windows come back)
      for (const [c, on, what] of [[cv, vShown(), 'the virtual chip\'s panel, Tools bar and windows'], [cr, rShown(), 'the real board\'s side: its Terminal, the P1 debugger with it, and the windows the debugger opened']]) { if (!c) continue; c.classList.toggle('off', !on); if (c.getAttribute('role') !== 'button') c.setAttribute('role', 'button'); if (c.getAttribute('aria-pressed') !== String(on)) c.setAttribute('aria-pressed', String(on));      // (v261, lane 6, rule G: written only when it differs - this is on a 400 ms timer and wrote the bar five times a second)
        // (v262-pre3; his word of 22:51, the newcomer's W9: "the word VIRTUAL is dim after Stop") the hover says what lit and dim MEAN - the panels shown or put
        // away, not the chip running or stopped
        const t = (on ? 'Lit: its panels are showing. ' : 'Dim: its panels are put away. ') + 'Click to ' + (on ? 'hide ' : 'show ') + what + (c === cv ? (on ? '. The chip is not stopped by hiding it.' : '.') : '.'); if (c.title !== t) c.title = t; } };
    if (cv) cv.addEventListener('click', () => { if (vShown()) { B.classList.add('virt-away'); build.hide(); } else { B.classList.remove('virt-away'); build.setView('vp2'); } sync(); ed.focus(); });
    if (cr) cr.addEventListener('click', () => { if (rShown()) { B.classList.add('real-away'); build.hide(); } else { B.classList.remove('real-away'); build.setView('terminal'); } sync(); ed.focus(); });
    // (v261, the comfort audit, lane 6: rule J) the two captions are buttons to the keyboard as to the mouse: a stop of Tab, Enter or Space presses
    for (const c of [cv, cr]) if (c) { c.tabIndex = 0; c.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); c.click(); c.focus(); } }); }
    setInterval(() => { sync(); vchipUi(); }, 400); sync();
    // (rule 21) the Run button changes its words when a Virtual run begins or ends (src/vp2.js writes it): the Virtual side's chip is looked at again at once
    { const sim = document.querySelector('#toolbar .tb-sim'); if (sim) { try { new MutationObserver(() => vchipUi()).observe(sim, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] }); } catch (x) {} } } }
  setupAiLink({ $ });                // (v235) the top bar's "Connect to AI": the page dials an AI program's helper on this computer (src/ailink.js)

  // a file opened (Open…, dropped, or from Electron) goes into a tab: see Project.openFile
  function load(meta, bytes, opts) {
    const d = project.openFile(meta, bytes, opts);
    updateTitle(); updateStatus();
    ed.focus();
    return d;
  }
  // several files at once (Open…, or dropped): sources open in tabs, the program first — a file the others don't
  // use (it becomes the top file, unless the top program already uses it) — then its objects; anything else
  // (images, data for FILE) goes to the files the compiler can read
  const isSource = n => /\.(spin2|spin|txt)$/i.test(n);
  // (v262-pre2, lane 6; lane 8's finding, lane 1's order: "a message only") THE TOP FILE CHANGING BY AN OPEN IS SAID, as New says it since v261-pre7. A program
  // that is opened and that the top program does not name BECOMES the top file (Project.openFile) - a person opens a second program to look at it, and Run
  // then builds that one; nothing said so. The status line says it once, in New's own words, with the way back. Nothing of what Open does is changed. It is
  // said only when the file that WAS the top file is still open (the first file opened over the untouched starters takes their place: nothing to go back to).
  const sayTop = was => { try { const now = project.top; if (!was || !now || now === was || !project.docs.includes(was) || !window.benchSay) return;
    window.benchSay(`${now.name} is the TOP file now: Compile, Run and Load build it. To build ${was.name} again, double-click its tab.`, 'ok', 9); } catch (x) {} };
  async function openMany(list) { const was = project.top; try { return await openMany1(list); } finally { sayTop(was); } }
  async function openMany1(list) {
    // (v252) a Share run file: replayed (src/sharerun.js); the rest of the list opens as before
    const runs = list.filter(f => /\.benchrun$/i.test(f.name));
    if (runs.length) { list = list.filter(f => !runs.includes(f)); if (window.spin2shareRun) await window.spin2shareRun.open(runs[0].bytes, runs[0].name); if (!list.length) return; }
    const src = list.filter(f => isSource(f.name)), data = list.filter(f => !isSource(f.name));
    // a file already open with unsaved edits, changed on disk since: load the disk copy, or keep the tab's text
    for (const f of src) {
      const d = project.editedAndChanged(f, f.bytes); if (!d) continue;
      const r = await uiAsk({ title: `${d.name} is already open, with changes that aren't saved`,
        text: 'The file on disk is different. Load it (your edits in the tab are lost; Ctrl+Z brings them back), or keep the tab as it is?',
        buttons: [{ key: 'disk', label: 'Load from disk', main: true }, { key: 'keep', label: 'Keep my edits' }] });
      if (r === 'disk') f.reload = true;
    }
    for (const f of data) build.addFile(f.name, f.bytes);
    if (src.length === 1 && !data.length) { load(src[0], src[0].bytes, { reload: !!src[0].reload }); return; }
    const lat = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return s; };
    const used = new Set();
    for (const f of src) for (const d of spin2Dependencies(lat(f.bytes))) { const n = d.toLowerCase().split(/[\\/]/).pop(); if (n !== f.name.toLowerCase()) used.add(n); }   // (a file may FILE itself)
    let roots = src.filter(f => !used.has(f.name.toLowerCase())), kids = src.filter(f => used.has(f.name.toLowerCase()));
    if (!roots.length) { roots = src.slice(0, 1); kids = src.slice(1); }
    let first = null;
    roots.forEach((f, i) => { const d = load(f, f.bytes, i ? { asTop: false, activate: false, reload: !!f.reload } : { activate: false, reload: !!f.reload }); first = first || d; });
    for (const f of kids) load(f, f.bytes, { child: true, activate: false, reload: !!f.reload });
    project.activate(first || project.byName(src[0] ? src[0].name : '') || project.active);
    updateTitle(); updateStatus(); ed.focus();
    if (data.length && build.last && build.last.missing && build.last.missing.length) build.compile();
  }

  // every changed tab, one by one (Electron's window close)
  async function okToDiscard() {
    for (const d of project.docs.slice()) {
      if (!d.buf.dirty) continue;
      project.activate(d);
      const r = await host.confirmDiscard(d.name);
      if (r === 'save') { if (!(await project.save(d))) return false; } else if (r !== 'discard') return false;
    }
    return true;
  }
  async function save(as) { const r = await project.save(project.active, as); updateTitle(); return r; }

  const findBar = $('findbar'), findInput = $('find-input'), findCount = $('find-count');
  const replaceInput = $('replace-input'), caseBtn = $('find-case'), wordBtn = $('find-word');
  function openFind(focusReplace = false) {
    findBar.hidden = false;
    if (ed.hasSelection && ed.sel.anchor.line === ed.sel.head.line) findInput.value = ed.selectionText;
    ed.setFindQuery(findInput.value); countMatches();
    const box = focusReplace && findInput.value ? replaceInput : findInput;
    box.select(); box.focus();
  }
  function closeFind() { findBar.hidden = true; ed.setFindQuery(''); ed.focus(); }
  function countMatches(extra) {
    const q = findInput.value;
    if (!q) { findCount.textContent = extra || ''; findCount.title = findCount.textContent; return; }
    const n = ed.findAll(q).length;
    // (v261-pre3, lane 6; lane 2's finding) after Replace all it read "replaced 121 · no matches": none are left BECAUSE they were replaced, so it says
    // "replaced 121", and the matches still there only when there are some. The whole text is in its hover (it has 96 px and is cut with dots).
    findCount.textContent = extra ? extra + (n ? ` · ${n} found` : '') : (n ? `${n} found` : 'no matches');
    findCount.title = findCount.textContent;
  }
  function replaceOne() {
    if (!findInput.value) return;
    ed.replaceNext(findInput.value, replaceInput.value);
    countMatches();
  }
  function replaceAll() {
    if (!findInput.value) return;
    replacing = true; let n;
    try { n = ed.replaceAll(findInput.value, replaceInput.value); } finally { replacing = false; }
    countMatches(n ? `replaced ${n}` : '');
  }
  // the count follows the text while the bar is open (edits, undo, another tab)
  let replacing = false, recount = 0;
  ed.on('change', () => {
    if (findBar.hidden || replacing || recount) return;
    recount = requestAnimationFrame(() => { recount = 0; if (!findBar.hidden) countMatches(); });
  });
  findInput.addEventListener('input', () => { ed.setFindQuery(findInput.value); countMatches(); if (findInput.value) ed.findNext(findInput.value); });
  findInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); ed.findNext(findInput.value, e.shiftKey); }
  });
  replaceInput.addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.altKey) { e.preventDefault(); replaceAll(); }
    else if (e.key === 'Enter') { e.preventDefault(); replaceOne(); }
  });
  // (a press with the mouse gives the keyboard back to the Find box; a press by the keyboard - detail 0 - leaves it on the button it is on)
  caseBtn.addEventListener('click', e => {
    ed.setFindCase(!ed.findCase); caseBtn.classList.toggle('on', ed.findCase); caseBtn.setAttribute('aria-pressed', String(!!ed.findCase)); countMatches(); if (e.detail) findInput.focus();
  });
  wordBtn.addEventListener('click', e => {
    ed.setFindWord(!ed.findWord); wordBtn.classList.toggle('on', ed.findWord); wordBtn.setAttribute('aria-pressed', String(!!ed.findWord)); countMatches(); if (e.detail) findInput.focus();
  });
  // (v261-pre3, the comfort audit, lane 6: rules A and J; lane 2's findings) THE BAR'S KEYS ARE THE WHOLE BAR'S. Esc shuts it from any of its fields
  // and buttons (it did only from the two fields). Tab goes through ALL of it in the order it is read and stays in it: Find, Aa, ab, the two arrows,
  // the close mark, Replace with, Replace, Replace all, and round to Find again; Shift+Tab the other way. Before, Tab went between the two boxes
  // only, the buttons were never reached, and from Replace all it left the bar for the page. (Ctrl+H goes straight to Replace with.)
  const findRing = () => [...findBar.querySelectorAll('input, button')].filter(x => !x.disabled && x.offsetParent !== null);
  findBar.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); e.stopPropagation(); closeFind(); return; }
    if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) { const r = findRing(), at = r.indexOf(document.activeElement); e.preventDefault(); r[((at < 0 ? 0 : at + (e.shiftKey ? -1 : 1)) + r.length) % r.length].focus(); return; }
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.code === 'KeyC') { e.preventDefault(); caseBtn.click(); }
    if (e.code === 'KeyW') { e.preventDefault(); wordBtn.click(); }
  });
  $('find-close').addEventListener('click', closeFind);
  $('replace-one').addEventListener('click', replaceOne);
  $('replace-all').addEventListener('click', replaceAll);

  // A binary image taken with the toolbar's "Load binary..." (Chip: "put the Load Binary button up top, so that it
  // could be loaded into a real P2, as well"): while one is held, Load RAM, Load Flash and Virtual P2 use it in place
  // of the program in the editor. Its chip in the toolbar says so; the chip's x, Compile, or running the editor's
  // program on the virtual P2 lets it go. window.spin2raw: { image: { name, bytes } | null, set(bytes, name), clear() }
  const rawHeld = window.spin2raw = { image: null,
    show() { const c = $('tb-binchip'); if (c) { c.hidden = !this.image; if (this.image) $('tb-binname').textContent = `${this.image.name} · ${this.image.bytes.length.toLocaleString()} bytes${this.image.p1 ? ' · P1' : ''}`; } chipUi(); },
    set(bytes, name) { const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes); if (!b.length) return null; const nm = name || 'image.binary', p1 = !!(vp2.isP1Image && vp2.isP1Image(b, nm)); this.image = { name: nm, bytes: b.slice(0, p1 ? 32768 : 0x80000), p1 }; this.show(); return this.image; },
    clear() { if (!this.image) return; this.image = null; this.show(); } };
  { const fi = $('tb-binfile'), cl = $('tb-binclear');
    if (fi) fi.addEventListener('change', async e => { const f = e.target.files && e.target.files[0]; if (!f) return;
      try { const im = rawHeld.set(new Uint8Array(await f.arrayBuffer()), f.name);
        if (!im) build.setStatus('That file is empty.', 'err');
        else build.setStatus(im.p1 ? `${im.name} (${im.bytes.length.toLocaleString()} bytes) is taken - a P1 image: Load RAM, Load EEPROM and Virtual P1 use it now. Its ✕, or Compile, goes back to the program in the editor.`
          : `${im.name} (${im.bytes.length.toLocaleString()} bytes) is taken: Load RAM, Load Flash and Virtual P2 use it now. Its ✕, or Compile, goes back to the program in the editor.`, 'ok'); }
      catch (err) { build.setStatus('Could not read ' + f.name + ': ' + (err && err.message || err), 'err'); } });
    if (cl) cl.addEventListener('click', () => { rawHeld.clear(); build.setStatus('The binary image is let go: Load RAM, Load Flash / EEPROM and the simulator use the program in the editor again.', 'ok'); }); }
  const simHeld = () => vp2.simulate(rawHeld.image ? { raw: rawHeld.image } : {});
  const commands = {
    new() { project.newFile(); updateTitle(); updateStatus(); ed.focus(); },      // (Ctrl+N: the kind the top file is)
    newP2() { project.newFile('.spin2'); updateTitle(); updateStatus(); ed.focus(); },
    newP1() { project.newFile('.spin'); updateTitle(); updateStatus(); ed.focus(); },
    async open() { const r = await host.open(); if (r) await openMany(Array.isArray(r) ? r : [r]); else ed.focus(); },
    openFiles: list => openMany(list),
    save: () => save(false),
    saveAs: () => save(true),
    saveAll: async () => { await project.saveAll(); updateTitle(); },
    closeTab: () => project.close(project.active).then(() => ed.focus()),
    nextTab: (dir = 1) => { const ds = project.docs, i = ds.indexOf(project.active); project.activate(ds[(i + dir + ds.length) % ds.length]); ed.focus(); },
    async close() { if (await okToDiscard()) host.closeNow(); },
    undo: () => { ed.undo(); ed.focus(); },      // (v254: they are in the Edit menu too - Christof Eb.: "I missed undo yesterday")
    editCut: () => editDo(0), editCopy: () => editDo(1), editPaste: () => editDo(2), editAll: () => editDo(3),      // (v262-pre3, rule 7: the code's own four, in the Edit menu)
    redo: () => { ed.redo(); ed.focus(); },
    selectAll: () => ed.selectAll(),
    find: () => openFind(false),
    // (v249-pre4; Chip: "Is the VIRTUAL TOOLS bar the only way to use an add-on? Like the new kind?") the Add-ons window from the Edit menu: an add-on that works with the editor needs no virtual chip
    addons: () => { if (window.spin2addons) window.spin2addons.openList(); },
    diagram: () => { if (window.spin2diagram) window.spin2diagram.open(); },      // (v253) Edit > Diagram…: the Diagram characters window (src/diagram.js)
    replace: () => openFind(true),
    closeFind,
    findNext: () => ed.findNext(findInput.value || ed.findQuery, false),
    findPrev: () => ed.findNext(findInput.value || ed.findQuery, true),
    zoomIn: () => ed.zoom(1),
    zoomOut: () => ed.zoom(-1),
    zoomReset: () => ed.setFontSize(15),
    togglePipes: () => { ed.togglePipes(); pipesLabel(); },
    toggleLiveCurrents: () => { const L = window.spin2liveschem; if (!L) return; L.setAmps(!L.amps); const b = document.getElementById('live-amps-btn'); if (b) b.classList.toggle('on', !!L.amps); },      // (v257-pre14)
    toggleLiveSchematic: () => { const L = window.spin2liveschem; if (!L) return; L.set(!L.on); const b = document.getElementById('live-btn'); if (b) b.classList.toggle('on', !!L.on); },      // (v256-pre12)
    toggleAppMap: () => window.spin2map && window.spin2map.toggle(),      // (v259-pre15)
    toggleMinimap: () => { ed.setMinimap(!ed.mmOn); try { localStorage.setItem('spin2.minimap', ed.mmOn ? '1' : '0'); } catch {} mmLabel(); },
    toggleValues: () => window.spin2values && window.spin2values.toggle(),
    styles: () => styles.toggle(),
    // (v219) the Knowledge Base window; kbWord: the word at the cursor (or a short selection) looked up in it - F1
    kb: () => window.spin2kb && window.spin2kb.toggle(),
    kbWord: () => { if (!window.spin2kb) return; let w = ed.selectionText; if (!w || /\n/.test(w) || w.length > 40) { const r = ed._wordAt(ed.sel.head); w = ed.buf.getRange(r.from, r.to); } w = /[A-Za-z0-9_]/.test(w) ? w.trim() : ''; if (!w && window.spin2help) return window.spin2help.open();
      // (v262-pre3; his word of 25 Dec 22:39, rule 8) THE WORD IS LOOKED UP FOR THE CHIP OF THE FILE IT STANDS IN - a .spin's in the P1's pages, a .spin2's in the
      // P2's - not for the top file's chip: blink.spin in front with blink.spin2 the top file, F1 on waitcnt found a P2 page on compiler messages (lane 8).
      // A file of neither kind (a .txt) leaves the window's choice as it is.
      const n = project.active ? project.active.name : '', chip = /\.spin$/i.test(n) ? 'p1' : /\.spin2$/i.test(n) ? 'p2' : undefined;
      window.spin2kb.open(w || undefined, w ? chip : undefined); },   // (v243: on no word, F1 is Getting Started)
    compile: () => { rawHeld.clear(); return build.compile(); },
    loadBinary: () => { const fi = $('tb-binfile'); if (fi) { fi.value = ''; fi.click(); } },
    toggleBuild: () => build.toggle(),
    loadRam: () => download.loadRam(),
    loadFlash: () => download.loadFlash(),
    terminal: () => build.setView('terminal'),   // (v227-pre27) Board | Terminal and port…: with the bottom panel shut there was no way to the Terminal or its Port… button (Chip, 30 Nov 01:43: "Where is 'port'?")
    simulate: () => simHeld(),
    simToggle: () => vp2.active ? vp2.stop() : simHeld(),
    simStep: () => { if (!vp2.active) vp2.step('into'); },      // (v263-pre7) the top bar's Step: the Virtual chip started stopped at its first line - what F7 does with nothing running. Always the Virtual side's, whichever debugger is in front.
    // (v226: while a real P1 is being debugged, the step keys are its debugger's)
    // (v262-pre1; his finding on v261-pre7 and the rule he took, 25 Dec 2026 15:58 and 17:37: "THE DEBUG KEYS FOLLOW THE DEBUGGER IN FRONT") F5 / F6 / F7 and
    // the bar's keys act on the debugger whose panel is in front (dbgFront, below), and a key that cannot act says why in the status line - it never does
    // nothing silently. They were "the real session's while one lives": a real P1 running free took F7 and did nothing with it.
    debugStep: () => dbgStep('into'), debugOver: () => dbgStep('over'), debugOut: () => dbgStep('out'), debugSolve: () => dbgStep('solve'), debugStepSolve: () => dbgStep('stepsolve'),
    debugClock: () => { const why = dbgWhy('clock'); if (why) return dbgSay(why); return vp2.clock(); },
    debugRun: () => { const why = dbgWhy('run'); if (why) return dbgSay(why); return dbgFront() === 'real' ? window.spin2p1dbg.runPause() : vp2.runPause(); },
    debugP1: () => window.spin2p1dbg && window.spin2p1dbg.start(),
    togglePlain: () => {
      ed.togglePlain();
      const b = $('plain-btn'); if (b) b.classList.toggle('on', !!ed.plain);
    },
    // (v243-pre15) TWO STARTERS, one for each chip: blink.spin (P1) and blink.spin2 (P2, the top file, in front). A page
    // driven by a test program still gets the one starter of before (many units are written on it) unless it sets
    // window.__newStart (tests/start-checks.js).
    // (v243-pre16; Chip: "The two blink programs didn't show up ... they often won't be there. How can I make them appear?")
    // File > Starter programs: both, whenever asked - a tab of that name that is already open is shown as it is
    // (v262-pre3) THE GUIDE'S OWN BUTTON, "Put them in the editor" (Getting Started, topic 1), is the lesson's: its next step says "Run", and means the
    // starter - so it makes blink.spin2 the top file as before, and the status line says so with the way back. Rule 11 is File > Starter programs'.
    startersLesson: () => commands.starters(true),
    starters: lesson => { if (typeof STARTERS === 'undefined') return; const bytes = t => new Uint8Array([...t].map(c => c.charCodeAt(0)));
      // (v262-pre3; his word of 25 Dec 22:51, STYLE-GUIDE 11 rule 11; lane 8's finding) THE STARTERS LEAVE THE TOP FILE BE: they are OPENED, as any file is - a
      // person's own program stays the top file and Run goes on building it. (They took the top file, a P1 program's too, and the app turned to the P2.)
      // UNLESS THE ONLY FILE OPEN IS AN EMPTY Untitled: then blink.spin2 takes its place and is the top file, as before. The status line says what was opened.
      const was = new Set(project.docs.map(d => d.name)), top0 = project.top, only = project.docs.length === 1 ? project.docs[0] : null;
      const lone = lesson === true || !project.docs.length || (!!only && /^Untitled\d*\.spin2?$/i.test(only.name) && !only.buf.text.trim()); let last = null; const names = [];
      for (const f of STARTERS) { const d = load({ name: f.name }, bytes(f.source), { asTop: lone ? true : false }); if (d && !was.has(f.name)) project.starter(d); if (d) names.push(d.name); last = d; }
      if (last) project.activate(last);
      const top1 = project.top;
      if (!lone && top0 && top1 === top0 && names.length && window.benchSay) window.benchSay(`${names.join(' and ')} ${names.length > 1 ? 'are' : 'is'} open. ${top0.name} is still the TOP file: to build a starter, double-click its tab.`, 'ok', 9);
      else sayTop(top0); },
    loadStarter: () => { const bytes = t => new Uint8Array([...t].map(c => c.charCodeAt(0)));
      if (typeof STARTERS !== 'undefined' && (!navigator.webdriver || window.__newStart)) { const ds = STARTERS.map(f => load({ name: f.name }, bytes(f.source), { asTop: true })); for (const d of ds) project.starter(d); return; }
      if (typeof STARTER_SOURCE === 'string') { const d = load({ name: STARTER_NAME }, new Uint8Array([...STARTER_SOURCE].map(c => c.charCodeAt(0))), { asTop: true }); project.starter(d); } },
    loadDemo: () => { if (typeof DEMO_SOURCE === 'string') { load({ name: 'demo.spin2' }, new TextEncoder().encode(DEMO_SOURCE), { asTop: true }); } },
  };
  // (v262-pre3; his word of 25 Dec 22:39, rule 7; the newcomer's W11) THE Edit MENU HAS Cut, Copy, Paste AND Select all - THE CODE'S OWN FOUR, lane 2's: the rows
  // that a right click in the code gives (window.spin2values.codeItems() -> [{ label, can, title, act }] x 4: "Cut" or "Cut this line", "Copy" or "Copy this
  // line", "Paste", "Select all"), in the same words, with the same dimming and hovers and the same answer in the status line when the browser refuses the
  // clipboard. They are set each time the menu opens (editFill) and worked out again at the press (editDo), for the code as it then stands; the keyboard
  // goes back to the code after one.
  // (v262-pre6) THE FOUR ARE LANE 2'S ALONE NOW: spin2values.codeItems() is given out (src/values.js); the copy that stood here until then is gone.
  const editRows = async () => { const V = window.spin2values; return V && typeof V.codeItems === 'function' ? V.codeItems() : null; };
  const EDIT4 = ['edit-cut', 'edit-copy', 'edit-paste', 'edit-all'];
  const editFill = async () => { let rows = null; try { rows = await editRows(); } catch (x) {} if (!rows) return;
    EDIT4.forEach((id, i) => { const b = $(id), r = rows[i]; if (!b || !r) return; if (b.textContent !== r.label) b.textContent = r.label; if (b.disabled !== !r.can) b.disabled = !r.can; if (b.title !== (r.title || '')) b.title = r.title || ''; }); };
  const editDo = async i => { let r = null; try { const rows = await editRows(); r = rows && rows[i]; } catch (x) {} try { if (r && r.can !== false) await r.act(); } finally { ed.focus(); } };
  // WHICH DEBUGGER HAS THE KEYS: 'virtual' | 'real'. ONE SOURCE, lane 3's window.spinPanel.front() (src/debugview.js; in pinmap since v262-pre1): the debugger
  // whose panel was last put in front. Its null - neither is alive - is 'virtual' here: the keys then start the Virtual chip, as they always did.
  // (Until front() was there this read the bottom panel's selected tab; that reading is gone - one function both lanes read.)
  const dbgFront = () => { const sp = window.spinPanel, f = sp && typeof sp.front === 'function' ? sp.front() : null; return f === 'real' ? 'real' : 'virtual'; };
  window.spin2dbgFront = dbgFront;
  // (v263-pre9; Chip, 27 Dec 2026: "your debugging control is always just below the editor pane") THE CONTROL ROW (index.html #ctl-row) AND ITS Details.
  // The row holds the state, the stepping buttons and the status; Details shows or puts away the rest of the panel (its tabs, the pins, the Terminal, the
  // debugger's views) - kept for the next visit ('spin2.details': '0' = shut). The row shows the Virtual chip's controls, or the real P1's debugger's while
  // that debugger is on and is the one in front (ctlSync: looked at four times a second - the two debuggers say nothing when they change places).
  { const row = document.getElementById('ctl-row'), panel = document.getElementById('buildpanel');
    if (row && panel) {
      // ── THE PANES UNDER THE ROW (v264-pre4; Chip, 27 / 28 Dec 2026: "Instead of Details, wouldn't Pins and Terminal buttons suffice"; "all 4 should be showable";
      // "Fixed homes are fine"). Four toggles at the row's right end - Pins, Terminal, Messages, Listing - each shows or puts away its pane: left column
      // Pins over Messages, right column Terminal over Listing; a column with none gives its width to the other; none at all leaves the row alone
      // (class "shut"). Kept in 'spin2.panes'. The tabs' row (.bp-head) is still in the page, not shown: the panel's "view" (compile.js) goes on being the
      // thing the code asks about ("is the Virtual chip's panel in front?"), and it sets what the Terminal pane holds.
      const PK = 'spin2.panes', P = { pins: true, term: true, msgs: false, list: false };
      try { const k = JSON.parse(localStorage.getItem(PK) || 'null'); if (k) for (const n in P) if (typeof k[n] === 'boolean') P[n] = k[n]; else if (localStorage.getItem('spin2.details') === '0') { P.pins = P.term = false; } } catch (e) {}
      const paneEl = n => document.getElementById('pane-' + n), paneBtn = n => document.getElementById('pane-b-' + n);
      const out = n => !!(window.spin2pop && paneEl(n) && window.spin2pop.isOut(paneEl(n)));
      let rdbgWas = false; const realDbg = () => { const b = document.getElementById('p1d-bar'); return !!b && !b.hidden && row.dataset.front === 'real'; };
      let realWas = false; const realFront = () => row.dataset.front === 'real' || !!(window.spin2build && window.spin2build.view === 'terminal');
      const apply = (keep, centre) => { const c = centre && ed.holdCentre ? ed.holdCentre() : null;
        // THE REAL BOARD IN FRONT (its Terminal asked for, or the real P1's debugger): the pins are the Virtual chip's, so their pane stands aside and the
        // Terminal has the width - as it had. (The real P1's own pins come under the row with its debugger's turn - HANDOFF, NEXT.)
        // (v264-pre8) ... but THE REAL P1'S DEBUGGER HAS PINS OF ITS OWN: while it is the one in front the Pins pane holds them (#p1d-pinswrap; the module is
        // told by spin2p1dbg.pins), and the Pins button is an ordinary switch again.
        const real = realFront(), rdbg = real && realDbg(), S = { ...P, pins: P.pins && (!real || rdbg) }; realWas = real; rdbgWas = rdbg;
        panel.classList.toggle('real-dbg', rdbg); if (window.spin2p1dbg && window.spin2p1dbg.pins) window.spin2p1dbg.pins(rdbg && P.pins);
        for (const n in P) { const b = paneBtn(n), e = paneEl(n); if (b) { b.setAttribute('aria-pressed', P[n] ? 'true' : 'false'); b.classList.toggle('on', P[n]); if (n === 'pins') b.classList.toggle('aside', P.pins && real && !rdbg); } if (e && !out(n)) e.classList.toggle('off', !S[n]); }
        const L = (S.pins && !out('pins')) || (S.msgs && !out('msgs')), R = (S.term && !out('term')) || (S.list && !out('list'));
        panel.classList.toggle('no-left', !L); panel.classList.toggle('no-right', !R); panel.classList.toggle('two-left', S.pins && S.msgs && !out('pins') && !out('msgs')); panel.classList.toggle('two-right', P.term && P.list && !out('term') && !out('list'));
        panel.classList.toggle('shut', !L && !R);
        if (keep) { try { localStorage.setItem(PK, JSON.stringify(P)); } catch (e) {} }
        if (window.spin2build && window.spin2build.fill) window.spin2build.fill();      // (the Listing's text and the Messages are written when their panes show)
        if (ed.resize) ed.resize(); window.dispatchEvent(new Event('resize')); try { if (window.spin2vp2 && window.spin2vp2.draw) window.spin2vp2.draw(); } catch (e) {}
        if (c) requestAnimationFrame(() => requestAnimationFrame(() => { ed.scroller.scrollTop = c(); })); };
      const setPane = (n, on, keep = true) => { if (!(n in P)) return; if (on === undefined && out(n)) { window.spin2pop.back(paneEl(n)); apply(false, false); return; }      /* (its button pressed while it is in its own window: it comes back, still shown) */
        on = on === undefined ? !P[n] : !!on; if (out(n) && !on) window.spin2pop.back(paneEl(n)); if (P[n] === on) return; P[n] = on; apply(keep, keep); };
      const touched = {};      // (a pane's button pressed by hand since the app last opened that pane by itself)
      let before = null;      // (what was shown before everything was put away at once - Details' old "shut")
      for (const n in P) { const b = paneBtn(n); if (b) b.addEventListener('click', () => { touched[n] = true; setPane(n); }); }
      window.spin2panes = { touched, get state() { return { ...P }; }, show: (n, on) => setPane(n, on), apply: () => apply(false, false), el: paneEl,
        // which Terminal the pane holds: the real board's when the panel's view is the real one, or no Virtual chip has been in view
        termKind() { const v = window.spin2build && window.spin2build.view, live = !!(window.spin2vp2 && window.spin2vp2.active); return v === 'terminal' ? 'real' : v === 'vp2' || live ? 'virtual' : 'real'; } };      // (a run that has ended leaves what it printed: the pane stays the Virtual chip's until the real Terminal is asked for)
      // Details' old switch, kept for what calls it: open = something is shown; set(false) puts all away and remembers them, set(true) brings them back
      window.spin2details = { get open() { return !panel.classList.contains('shut'); }, set: on => { on = !!on; const any = Object.values(P).some(Boolean); if (on === any) return; if (!on) { before = { ...P }; for (const n in P) P[n] = false; } else { const b = before || { pins: true, term: true, msgs: false, list: false }; for (const n in P) P[n] = !!b[n]; if (!Object.values(P).some(Boolean)) P.pins = P.term = true; } apply(true, true); } };
      apply(false, false);
      // the heights inside a column: the split between its two panes is dragged (kept, 'spin2.split.left' / '.right': the lower pane's share, 0.15 .. 0.85)
      for (const side of ['left', 'right']) { const sp = document.getElementById('split-' + side), col = document.getElementById('col-' + side), low = paneEl(side === 'left' ? 'msgs' : 'list'); if (!sp || !col || !low) continue;
        const K = 'spin2.split.' + side, put = f => { f = Math.max(0.15, Math.min(0.85, f)); low.style.flex = '0 0 ' + (f * 100).toFixed(2) + '%'; return f; }; let f = 0.42; try { f = +localStorage.getItem(K) || 0.42; } catch (e) {} put(f);
        sp.setAttribute('role', 'separator'); sp.setAttribute('aria-orientation', 'horizontal');
        sp.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); sp.setPointerCapture(e.pointerId); sp.classList.add('on'); const r = col.getBoundingClientRect();
          const mv = ev => { f = put((r.bottom - ev.clientY) / Math.max(1, r.height)); window.dispatchEvent(new Event('resize')); };
          const up = () => { sp.classList.remove('on'); sp.removeEventListener('pointermove', mv); sp.removeEventListener('pointerup', up); sp.removeEventListener('pointercancel', up); try { localStorage.setItem(K, String(f)); } catch (e) {} };
          sp.addEventListener('pointermove', mv); sp.addEventListener('pointerup', up); sp.addEventListener('pointercancel', up); });
        sp.addEventListener('dblclick', () => { f = put(0.5); try { localStorage.removeItem(K); } catch (e) {} window.dispatchEvent(new Event('resize')); }); }
      // a pane that went out to its own window, or came back: the columns are set again; the Terminal's holder follows the view and the run
      let outKey = '', kindWas = '';
      const paneSync = () => { const k = ['pins', 'term', 'msgs', 'list'].map(n => out(n) ? '1' : '0').join(''); if (k !== outKey || realFront() !== realWas || (realFront() && realDbg()) !== rdbgWas) { outKey = k; apply(false, false); }
        // the real P1's pins have their own head in the Pins pane: its detach button is the pane's own, pressed from there
        { const h = document.querySelector('#p1d-pinswrap > .bp-pane-head'), src = document.querySelector('#pane-pins .vp2-coghead .pop-btn'); if (h && src && !h.querySelector('.pop-btn')) { const b = src.cloneNode(true); b.classList.add('pop-twin'); b.addEventListener('click', e => { e.stopPropagation(); src.click(); }); h.appendChild(b); } }
        const kind = window.spin2panes.termKind(); if (kind !== kindWas) { kindWas = kind; panel.dataset.term = kind; const t = paneEl('term'); if (t) t.dataset.term = kind; } };      // (on the pane itself too: in its own window it is no longer inside the panel)
      paneSync(); setInterval(paneSync, 250);
      const ctlSync = () => { { const run = window.spin2vp2 && window.spin2vp2.active ? '1' : '0'; if (row.dataset.run !== run) row.dataset.run = run; const t = (document.getElementById('bp-status').textContent || '').trim(), st = !t || /^[\u25B6\u23F8\u25A0]/.test(t) ? 'run' : 'say'; if (row.dataset.st !== st) row.dataset.st = st; } const bar = document.getElementById('p1d-bar'), f = bar && !bar.hidden && dbgFront() === 'real' ? 'real' : 'virtual'; if (row.dataset.front !== f) row.dataset.front = f; };
      ctlSync(); setInterval(ctlSync, 250);

      // ── THE STOPPED COG'S COLUMN (v264; Chip, 27 Dec 2026: "minimizing the horizontal size of this and putting it on the right side of the editor pane";
      // of the whole view: "For normal Spin/Spin2 debugging, this is total overload") - #dbgcol, beside the code: the Virtual chips' debug view.
      // IT COMES AT A RUN'S FIRST STOP AND STAYS UNTIL THE RUN ENDS (the code's width does not jump at every step). AT A SPIN STOP IT SHOWS THE LINE, THE
      // LOCALS AND THE VARS; the pointers, the bytecodes, the registers and the rest are "deep" - shown by "Into: interpreter" or by its "More" row, and
      // always at a stop that is not Spin's (PASM, the interpreter, the DEBUG interrupt).
      (() => {
        const col = $('dbgcol'), grip = $('dbgcol-grip'), vdbg = $('vp2-debug'), rdbg = $('p1d-pane'), idle = $('dbgcol-idle'); if (!col || !vdbg) return;
        // (v264-pre8) THE REAL P1'S STATE IS IN THE SAME COLUMN (#p1d-pane beside #vp2-debug): the column shows the side that is in front - by the row's
        // data-front - from the debugger's first stop until it ends, with the same short view of a Spin stop (the pointers under More) and no "Into" ticks.
        const realSide = () => row.dataset.front === 'real' && !!rdbg, live = () => realSide() ? rdbg : vdbg;
        let dbg = vdbg;
        const KEY = 'spin2.dbgcol', MIN = 196, MAX = 640, own = () => !realSide() && document.body.dataset.vchip === 'p1' ? 216 : 248;      // (the P2's bar has two ticks - interpreter, debug() - and More: 248 px holds them on one line; v269-pre10: the real P1's too - its More stands after its eight cog chips, on their line: 216 px sent it to a line of its own)
        // (v265-pre3) WITH THE APP MAP OPEN THE COLUMN IS THE MAP'S LOWER PART, NOT A SECOND COLUMN. Chip, 28 Dec 2026, with a picture of a map of three
        // names over a screen's height of nothing: "There is always a lot of wasted space in the app map. How can we reclaim it?" - and of my first way
        // (the map takes the height its list needs, a dragged divider, the stopped cog's state below; one side column instead of two, the code wider):
        // "Let's do this." So: while #appmap shows, #dbgcol lives in it (after its foot, under a .pane-split), as wide as the map - which is then at
        // least as wide as this view needs (--am-need: what was this column's own width). Map shut: a column of its own, AT THE LEFT of the code too (v268-pre6; it was at the right, and Chip looked for it at the left: "I was expecting it on the left").
        const amap = $('appmap'), wsp = col.parentNode, asplit = document.createElement('div'); asplit.className = 'pane-split am-split'; asplit.title = 'Drag to share the height between the app map and the stopped cog (double click: the map as tall as its list)';
        const shared = () => col.parentNode === amap; let need0 = 0;
        const wide = w => { w = Math.max(MIN, Math.min(MAX, Math.round(w) || own())); col.style.width = w + 'px'; col.style.flexBasis = w + 'px'; return w; };
        // (the map's least width while the cog's state is in it: what the view needs BY ITSELF - a width its user gave the column at the right is that column's, not the map's, whose own grip makes it wider)
        const mapNeed = n => { need0 = n; if (amap) amap.style.setProperty('--am-need', (n + 1) + 'px'); };      // (+ 1: the map's own rule at its right)
        const AKEY = 'spin2.amsplit', listH = h => { const L = amap.querySelector('.am-list'); if (!h) { amap.classList.remove('am-set'); amap.style.removeProperty('--am-lh'); return 0; }
          const room = amap.clientHeight - (amap.scrollHeight - L.offsetHeight - col.offsetHeight) - 120; h = Math.max(44, Math.min(Math.max(44, room), Math.round(h))); amap.style.setProperty('--am-lh', h + 'px'); amap.classList.add('am-set'); return h; };
        const place = on => { if (!amap) return false; const want = !amap.hidden;
          if (want !== shared()) { const tops = [vdbg, rdbg].map(d => d ? d.scrollTop : 0);
            if (want) { const g = amap.querySelector('.am-grip'); amap.insertBefore(asplit, g); amap.insertBefore(col, g); let k = 0; try { k = +localStorage.getItem(AKEY) || 0; } catch {} if (k) requestAnimationFrame(() => { if (shared()) listH(k); }); }
            else { asplit.remove(); wsp.insertBefore(col, grip); }      // (v268-pre6: the column is at the LEFT of the code, its grip at its right - Chip: "whether or not App Map is active, it's on the left")
            [vdbg, rdbg].forEach((d, i) => { if (d) d.scrollTop = tops[i]; }); if (ed.resize) ed.resize(); window.dispatchEvent(new Event('resize')); }
          const sh = want && on; if (amap.classList.contains('am-share') !== sh) { if (sh && !need0) mapNeed(own()); amap.classList.toggle('am-share', sh); setTimeout(tag, 0); if (ed.resize) ed.resize(); window.dispatchEvent(new Event('resize')); }
          return want; };
        if (amap) { new MutationObserver(() => sync()).observe(amap, { attributes: true, attributeFilter: ['hidden'] });
          asplit.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); asplit.setPointerCapture(e.pointerId); asplit.classList.add('on'); const y0 = e.clientY, was = amap.querySelector('.am-list').offsetHeight; let h = was;
            const mv = ev => { h = listH(was + (ev.clientY - y0)); };
            const up = () => { asplit.classList.remove('on'); asplit.removeEventListener('pointermove', mv); asplit.removeEventListener('pointerup', up); asplit.removeEventListener('pointercancel', up); try { localStorage.setItem(AKEY, String(h)); } catch {} };
            asplit.addEventListener('pointermove', mv); asplit.addEventListener('pointerup', up); asplit.addEventListener('pointercancel', up); });
          asplit.addEventListener('dblclick', () => { listH(0); try { localStorage.removeItem(AKEY); } catch {} }); }
        let w0 = own(), userW = false; try { const k = +localStorage.getItem(KEY); if (k) { w0 = k; userW = true; } } catch {} wide(w0);
        let seen = false, rseen = false;
        const sync = () => { const R = realSide(), side = R ? 'real' : 'virtual'; if (dbg !== live()) { dbg = live(); col.dataset.side = side; tag(); } else if (col.dataset.side !== side) col.dataset.side = side;
          const rAlive = !!rdbg && !$('p1d-bar').hidden; if (rdbg && !rdbg.hidden) rseen = true; if (!rAlive) rseen = false;
          const vShown = !vdbg.hidden, vAlive = !!(window.spin2vp2 && window.spin2vp2.active); if (vShown) seen = true; if (!vAlive) seen = false;
          const shown = !dbg.hidden, alive = R ? rAlive : vAlive;
          const on = (R ? rseen : seen) && alive; if (col.hidden === on) { col.hidden = !on; if (on && !userW) wide(own()); if (ed.resize) ed.resize(); window.dispatchEvent(new Event('resize')); } const sh = place(on); if (grip.hidden !== (!on || sh)) grip.hidden = !on || sh; if (idle.hidden !== shown) idle.hidden = shown; };
        setInterval(sync, 200); for (const d of [vdbg, rdbg]) if (d) new MutationObserver(sync).observe(d, { attributes: true, attributeFilter: ['hidden'] });
        grip.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); grip.setPointerCapture(e.pointerId); const x0 = e.clientX, was = col.getBoundingClientRect().width; let w = was;
          const mv = ev => { w = wide(was + (ev.clientX - x0)); window.dispatchEvent(new Event('resize')); };      // (v268-pre6: the grip is at the column's RIGHT now - a drag to the right widens it)
          const up = () => { userW = true; grip.removeEventListener('pointermove', mv); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up); try { localStorage.setItem(KEY, String(w)); } catch {} };
          grip.addEventListener('pointermove', mv); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up); });
        grip.addEventListener('dblclick', () => { userW = false; wide(own()); try { localStorage.removeItem(KEY); } catch {} window.dispatchEvent(new Event('resize')); });
        // the level: what a Spin stop shows
        const moreBtn = $('dbgcol-more'), moreBar = moreBtn && moreBtn.parentNode;      // (v269-pre10: kept by reference - on the real P1 the button is moved into the chips' row, and out of the page with it at a redraw)
        const into = document.querySelector('#vp2-dbgbar .vp2-into input'); let more = false; try { more = sessionStorage.getItem('spin2.dbgmore') === '1'; } catch {}
        const keep = e => e.matches('.dbg-cogs, .dbg-src') || (e.tagName === 'H4' && /^(Locals|VAR|PASM \u00b7)/i.test(e.textContent) && !/in registers/i.test(e.textContent));      // (PASM ·: the real P1's watched PASM cog, set up by its user)
        let busy = false;
        const tag = () => { if (busy) return; busy = true; try {
          const kids = [...dbg.children], spin = kids.some(e => e.tagName === 'H4' && /^Spin2? pointers/i.test(e.textContent)); let n = 0, firstWw = true;
          for (let i = 0; i < kids.length; i++) { const e = kids[i]; let k = keep(e);
            if (!k && e.classList.contains('ww-lists') && firstWw && kids[i - 1] && kids[i - 1].classList.contains('dbg-src')) k = true;      // (Watched writes, under the line: set from a variable's own menu - Spin's)
            if (e.classList.contains('ww-lists')) firstWw = false;
            if (!k && i && kids[i - 1].tagName === 'H4' && keep(kids[i - 1]) && e.tagName !== 'H4') k = true;      // (a kept heading's table)
            if (e.hasAttribute('data-deep') === k) { if (k) e.removeAttribute('data-deep'); else e.setAttribute('data-deep', ''); } if (!k) n++; }
          const intoOn = !!(into && into.checked) && dbg === vdbg;
          const b = moreBtn, open = more || intoOn, can = spin && n > 0 && kids.length > 0;      // (More stands in the column's bar: it does not move with what the view holds)
          // (v269-pre10; Chip, of a real P1 stopped in a PASM cog: "What's this blank bar above the cog chips for?") THE REAL P1 HAS NO BAR: its "Into" ticks do not
          // exist and More is there only at a Spin stop, so the bar was 27 px of nothing whenever More was not. There More stands at the right end of the cog
          // chips' row - the first line of the view, so it still does not move - and the bar is not shown at all (style.css). The view is drawn anew at every
          // stop (innerHTML), which takes the button out with the old row: it is put into the new row here, before the page is painted.
          if (b) { const row = dbg === rdbg && !dbg.hidden ? dbg.querySelector(':scope > .dbg-cogs') : null, home = row || moreBar; if (home && b.parentNode !== home) { if (row) row.insertBefore(b, row.firstChild); else home.appendChild(b); } }      // (FIRST in the row, shown LAST - style.css `order`: Tab comes to More and then to the chips, as it did when More was in the bar above them, and the chips' group is still one stop followed by the first table)
          if (b) { if (b.hidden === can) b.hidden = !can; const on = String(more || intoOn); if (b.getAttribute('aria-pressed') !== on) b.setAttribute('aria-pressed', on); b.classList.toggle('on', on === 'true'); }
          dbg.classList.toggle('lvl-spin', can && !open);
          // A STOP THAT IS NOT SPIN'S (PASM, the interpreter) has wider tables - the code as the cog holds it: unless its user has set the column's width, it is as
          // wide as they need then (to 600 px), and its own 216 again at a Spin stop. The kind of stop changes it; a step does not.
          if (kids.length && !dbg.hidden && (shared() || !userW)) { const deepStop = !spin, sh = shared(); let need = own();
            if (deepStop) { const was = col.style.width, n0 = need0; if (sh) mapNeed(own()); else wide(own()); need = Math.min(600, Math.max(own(), dbg.scrollWidth + 2 + (dbg.offsetWidth - dbg.clientWidth)));      // (v265-pre3: and its scroll bar's width, when the view is taller than its room)
              col.style.width = was; col.style.flexBasis = was; if (sh) mapNeed(n0); }
            if (sh) { if (Math.abs(need0 - need) > 1) { mapNeed(need); window.dispatchEvent(new Event('resize')); } }
            else if (Math.abs(col.getBoundingClientRect().width - need) > 1) { wide(need); window.dispatchEvent(new Event('resize')); } }
        } finally { busy = false; } };
        for (const d of [vdbg, rdbg]) if (d) new MutationObserver(() => { if (d === dbg) tag(); }).observe(d, { childList: true });
        { const b = moreBtn; if (b) b.addEventListener('click', () => { if (into && into.checked && dbg === vdbg) return; more = !more; try { sessionStorage.setItem('spin2.dbgmore', more ? '1' : '0'); } catch {} tag(); }); }
        if (into) into.addEventListener('change', tag);
        sync();
        window.spin2dbgcol = { tag, sync, get shared() { return shared(); }, set(w) { userW = true; wide(w); window.dispatchEvent(new Event('resize')); }, get width() { return col.getBoundingClientRect().width; } };
      })();
      // IN A NARROW PANEL THE ROW IS TWO LINES (the state and the status over the buttons): by the panel's WIDTH alone, never by what the row says -
      // so nothing moves when a status grows, a note comes or Values brings its chips (the one line needs about 1180 px with the eight chips and Fly).
      const two = () => { row.classList.add('two'); };      // (v264-pre3; Chip, 27 Dec 2026, of the two-line picture: "I think mock-up 3 is best") ALWAYS TWO LINES: the buttons; then the state, the figures and what shows the panes
      two(); if (window.ResizeObserver) new ResizeObserver(two).observe(row); window.addEventListener('resize', two);
      // a tab of the panel pressed, or a view asked for, opens the Details: what was asked for is below the row
    } }
  const vChip = () => (document.body.dataset.vchip || document.body.dataset.chip) === 'p1' ? 'P1' : 'P2';      // (rule 21: the Virtual side's chip - the run's while one lives)
  const dbgSay = text => { if (window.benchSay) window.benchSay(text, 'warn', 7); };
  // (v262-pre1, second part) THE WORDS FOR A KEY THAT CANNOT ACT ARE LANE 3'S, ONE SOURCE: window.spinPanel.keyWords(what) - '' when the key will act now, or
  // the few words why not, for each state of each chip (running free; Out in a PASM cog; a clock step on the real P1). They are said here, in the status
  // line, in amber, and the key does not act. ONE THING IS ADDED when a chip is "running: Pause it first" - where the OTHER debugger's keys are, for the key
  // may have been meant for it (what he met: a real session alive, F7 meant for the Virtual chip).
  const KEY_WHAT = { into: 'step', over: 'over', out: 'out', solve: 'solve', stepsolve: 'stepsolve' };
  const dbgWhy = what => { const sp = window.spinPanel; let w = sp && typeof sp.keyWords === 'function' ? sp.keyWords(what) || '' : ''; if (!w) return '';
    if (!/[.!?]$/.test(w)) w += '.'; if (!/is running/.test(w)) return w; const R = window.spin2p1dbg, real = !!(R && R.active);
    return w + (dbgFront() === 'real' ? ` For the Virtual ${vChip()}, choose its tab.` : real ? ' For the real P1, choose the Terminal tab.' : ''); };
  const dbgStep = kind => { const why = dbgWhy(KEY_WHAT[kind] || 'step'); if (why) return dbgSay(why); return dbgFront() === 'real' ? window.spin2p1dbg.step(kind) : vp2.step(kind); };
  window.spin2commands = commands;
  if (window.spin2map) window.spin2map.install();
  host.onMenu(cmd => commands[cmd] && commands[cmd]());

  // keyboard shortcuts (in Electron the native menu handles most of these first)
  // F8 / F10 / F11 also work while the build panel or terminal has the keyboard
  document.addEventListener('keydown', e => {
    if (e.target.closest && e.target.closest('#editor')) return;   // the editor's own hook handles these
    if (e.key === 'F10' && e.shiftKey) return;                    // (v262-pre1, rule J) Shift+F10 is the keyboard's "menu" everywhere: it was read as F10, and Load RAM went to the real board
    const f = { F8: 'compile', F9: 'simToggle', F10: 'loadRam', F11: 'loadFlash', F5: 'debugRun', F6: e.shiftKey ? 'debugClock' : 'debugOver', F7: e.shiftKey ? 'debugOut' : 'debugStep' }[e.key];
    if (e.key === 'F7' && (e.ctrlKey || e.metaKey) && !e.altKey) { e.preventDefault(); e.shiftKey ? commands.debugStepSolve() : commands.debugSolve(); return; }
    if (f && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); commands[f](); }
  });

  // (v261-pre3, the comfort audit, lane 6: rules C D I J; lane 1's finding on the merged build) ONE LIST OF THE APP'S Ctrl SHORTCUTS, HEARD WHEREVER
  // THE KEYBOARD IS. They were the code's hook alone: with the keyboard in Styles, on a menu's button, on a tab, in the Find bar or in a tool's
  // window, Ctrl+F found nothing and Ctrl+S was the BROWSER'S "save this page". ctrlKey() is the list; the code's hook asks it, and so does one
  // listener on the window (in capture: a window that keeps its keys to itself is heard too, and so is a detached window, whose keys popout.js
  // repeats on this document). What is left alone: a key with no Ctrl; the Virtual chip's terminal pane (there Ctrl+letter is the chip's); a
  // place that takes the key itself FIRST is named in OWN. Under one of the app's boxes a shortcut does nothing, and does not reach the browser.
  // HIS WORD OF 24 Dec 2026, 20:58 ("Two keys: you pick them" - lane 1 picked):
  //   Ctrl+B  the breakpoint of the cursor's line, set or taken off (from anywhere: the line the cursor was last in). Every chip alike: it is the code's.
  //   Ctrl+M  the keyboard goes to the File menu's button; pressed again - or Esc on a button of the bar or on a tab - it goes back where it was.
  let kbFrom = null;
  const barHas = () => { const a = document.activeElement; return !!(a && a.closest && a.closest('#toolbar, #tabs')); };
  const kbBack = () => { for (const p of document.querySelectorAll('#toolbar .tb-menu-pop:not([hidden])')) { p.hidden = true; const b = p.parentNode.querySelector('.tb-menu-btn'); if (b) b.setAttribute('aria-expanded', 'false'); }
    const f = kbFrom; kbFrom = null; try { if (f && f.isConnected && f.offsetParent !== null && !(f.closest && f.closest('#toolbar, #tabs'))) f.focus(); else ed.focus(); } catch (x) { ed.focus(); } };
  const kbMenus = () => { if (barHas()) return kbBack(); const a = document.activeElement; kbFrom = a && a !== document.body ? a : null; const b = document.querySelector('#tbm-file .tb-menu-btn'); if (b) b.focus(); };
  for (const bar of [$('toolbar'), $('tabs')]) if (bar) bar.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.defaultPrevented && !e.ctrlKey && !e.altKey && !e.metaKey && barHas()) { e.preventDefault(); kbBack(); } });
  const ctrlKey = e => {      // -> what the key does (a function), or null: not one of the app's
    const ctrl = e.ctrlKey || e.metaKey, k = (e.key || '').toLowerCase();
    if (e.key === 'F3' && !ctrl && !e.altKey) return () => (e.shiftKey ? commands.findPrev() : commands.findNext());
    if (!ctrl) return null;
    if (k === 's') return () => (e.altKey ? commands.saveAll() : e.shiftKey ? commands.saveAs() : commands.save());
    if (k === 'w' && !host.isElectron && e.altKey) return () => commands.closeTab();
    if (e.altKey) return null;
    if (e.key === 'PageDown') return () => commands.nextTab(1);
    if (e.key === 'PageUp') return () => commands.nextTab(-1);
    if (k === 'o') return () => commands.open();
    if (k === 'n' && !host.isElectron) return () => commands.new();
    if (k === 'f') return () => openFind(false);
    if (k === 'h') return () => openFind(true);
    if (k === 'p' && e.shiftKey) return () => commands.togglePipes();
    if (k === 'u' && e.shiftKey) return () => commands.toggleValues();
    if (k === ',') return () => commands.styles();
    if (k === 'k' && e.shiftKey) return () => commands.kb();
    if (k === 'j') return () => commands.toggleBuild();
    if (k === 'l' && e.shiftKey) return () => commands.togglePlain();
    if (k === 'g') return () => (e.shiftKey ? commands.findPrev() : commands.findNext());
    if (k === 'b' && !e.shiftKey) return () => ed.toggleBreakpoint(ed.sel.head.line);
    if (k === 'm' && !e.shiftKey) return () => kbMenus();
    return null;
  };
  // (a place that takes a Ctrl key for itself: the add-on text box keeps Ctrl+S, "Check and keep")
  const OWN = (e, t) => !!(t.closest('#vp2-serial') || ((e.key || '').toLowerCase() === 's' && t.closest('#ao-text')));
  window.addEventListener('keydown', e => {
    const t = e.target; if (!t || !t.closest || t.closest('#editor') || e.isComposing) return;      // (in the code: its own hook, below)
    const run = ctrlKey(e); if (!run || OWN(e, t)) return;
    e.preventDefault(); if (uiBoxes.length) return;      // (a box is open: the key is nobody's, and not the browser's)
    e.stopPropagation(); run();
  }, true);

  ed.commandHook = e => {
    const ctrl = e.ctrlKey || e.metaKey;
    if (e.key === 'F8') { commands.compile(); return true; }
    if (e.key === 'F10') { commands.loadRam(); return true; }
    if (e.key === 'F9') { commands.simToggle(); return true; }
    if (e.key === 'F11') { commands.loadFlash(); return true; }
    if (e.key === 'F5') { commands.debugRun(); return true; }
    if (e.key === 'F6') { e.shiftKey ? commands.debugClock() : commands.debugOver(); return true; }
    if (e.key === 'F7' && ctrl && !e.altKey) { e.shiftKey ? commands.debugStepSolve() : commands.debugSolve(); return true; }
    if (e.key === 'F7') { e.shiftKey ? commands.debugOut() : commands.debugStep(); return true; }
    if (e.key === 'F1') { if (e.shiftKey && window.spin2help) window.spin2help.open(); else commands.kbWord(); return true; }
    if (e.key === 'Escape' && !findBar.hidden) { closeFind(); return true; }
    const run = ctrlKey(e); if (run) { run(); return true; }
    return false;
  };

  // (v261-pre3, the comfort audit, lane 6: rule C; GESTURES-1 cure 1a; his word of 24 Dec 2026, 20:58 - "Q3: agreed") NO BROWSER MENU ON THE APP. A right
  // click outside the code gave the browser's menu (Back, Reload, Save as, Inspect) almost everywhere: it is not the app's, it offers to reload the
  // page, which ends the run, and it teaches that the right button is useless here. One listener, in capture, on the window - a detached window's
  // right click comes here too (popout.js repeats it on this document and takes our answer back). A thing that has a menu of its own keeps it: this
  // refuses the browser's and stops nothing.
  // (v261-pre5; Chip, 24 Dec 2026 about 22:30: "I think we should provide the copy/cut/paste drop-down where appropriate. This would totally eliminate
  // the default browser drop-down menu.") SO THE EXCEPTIONS ARE GONE: the browser's menu comes nowhere. Where it was let through, the app's own small
  // menu comes instead - window.benchFieldMenu, below: over a box that is typed into (Cut, Copy, Paste, Select all), over a link (Open, Copy its
  // address), over selected text (Copy). (Known, and not to be cured from a page: Firefox shows its own menu at Shift + right click, always.)
  window.spin2browserMenu = () => false;      // (where the browser's menu is let through: nowhere. Kept, so that no caller breaks)
  // (v261-pre6; lane 1, 25 Dec 01:20: "ONE MENU FOR A TYPING BOX, NOT THREE ... the name is window.benchFieldMenu(field, x, y, keys) and its body is lane 2's
  // engine") A box that is typed into: the same test as lane 2's spin2values.textMenu makes (it answers null for a tick box, a button, a slider, a colour, a file)
  const textField = t => { const f = t && t.closest ? t.closest('input, textarea, [contenteditable=""], [contenteditable="true"]') : null; if (!f || f.closest('#editor')) return null;
    return f.tagName !== 'INPUT' || !/^(checkbox|radio|button|submit|reset|range|color|file|image|hidden)$/.test(f.type) ? f : null; };
  // A TERMINAL'S PANE (lane 1's answer to Q6-4): it is typed into, but it is no box - what is typed goes to the board. Its menu has Copy (the selected
  // output) and Paste (the clipboard is sent to the board, as Ctrl+V). The real board's pane says for itself how (src/download.js: benchPaste,
  // benchPasteWhy); the Virtual chips' pane (src/vp2.js, lane 3's) is asked by window.spin2vp2.termPaste(text) (lane 3 gave it at stage 4; without it,
  // by the 'paste' event the pane listens for).
  const termPane = t => { const p = t && t.closest ? t.closest('#term-out, #vp2-serial') : null; return p && (p.id !== 'vp2-serial' || p.classList.contains('term')) ? p : null; };      // (the Virtual chip's pane with its Terminal off is plain output: selected words give Copy, as anywhere)
  const termWhy = p => p.benchPasteWhy ? p.benchPasteWhy() : '';
  const termSend = (p, text) => { if (p.benchPaste) return p.benchPaste(text);
    if (window.spin2vp2 && window.spin2vp2.termPaste) return window.spin2vp2.termPaste(text);
    try { const dt = new DataTransfer(); dt.setData('text/plain', text); p.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); return true; } catch (x) { window.benchSay('The clipboard could not be sent from the menu here: press Ctrl+V in the Terminal.'); return false; } };
  const menusNow = d => { const q = '.bench-menu, .name-menu, .tab-menu, .bb-menu, .ed-bp-menu'; return new Set([...document.querySelectorAll(q), ...(d && d !== document ? d.querySelectorAll(q) : [])]); };
  window.addEventListener('contextmenu', e => { e.preventDefault(); const t = e.target; if (!t || !t.closest || t.closest('#editor') || t.closest('.bench-menu')) return;
    const w = (t.ownerDocument && t.ownerDocument.defaultView) || window; let what = textField(t);
    if (!what) { const pane = termPane(t); if (pane) { let sel = ''; try { const s = w.getSelection(); if (s && !s.isCollapsed && pane.contains(s.anchorNode) && pane.contains(s.focusNode)) sel = String(s); } catch (x) {} what = { term: pane, text: sel }; } }
    if (!what) { const a = t.closest('a[href]'); let sel = ''; try { const s = w.getSelection(); if (s && !s.isCollapsed && s.containsNode(t, true) && !t.closest('canvas, button, select, [role="button"], .tab')) sel = String(s); } catch (x) {}
      what = a ? { link: a } : sel.trim() ? { text: sel } : null; }
    if (!what) return; const keys = e.button !== 2, x = e.clientX, y = e.clientY, d = t.ownerDocument, before = menusNow(d);      // (button 0: the Menu key or Shift+F10 made this event)
    if (keys && before.size) return;                                                             // (... after the menu that the key itself has opened, below)
    setTimeout(() => { for (const m of menusNow(d)) if (!before.has(m)) return;      // (after the thing's own listeners: one that has its own menu has shown it by now, and keeps it)
      if (what.tagName && keys) window.benchFieldMenu(what, undefined, undefined, true); else window.benchFieldMenu(what, x + (what.tagName ? 2 : 0), y + (what.tagName ? 2 : 0), keys); }, 0); }, true);

  // THE APP'S OWN MENU FOR A BOX THAT IS TYPED INTO: window.benchFieldMenu(field, x, y, keys) - ONE SHARED PIECE (STYLE-GUIDE 8), the one name for it.
  // ITS BODY IS LANE 2'S ENGINE, window.spin2values.textMenu (src/values.js), the same that makes the code's own menu: Cut, Copy, Paste, Select all, in the
  // same words, with the same dimming, keys and answers. This is a thin call of it; it answers a promise of the menu's element (null: no typing box).
  // x, y: the pointer, in the field's own window; left out with keys, it opens at the caret.
  // WHAT IS NOT A BOX has three small menus, made by the same engine (window.spin2values.rowsMenu, given out by lane 2 at stage 5 - v261-pre7: this
  // file's own menu-building code is gone); only their rows are this file's:
  //   { link: <a> }                         Open, Copy its address
  //   { text: 'the selected words' }        Copy
  //   { term: a Terminal's pane, text }     Copy (the selected output), Paste (the clipboard is sent to the board)
  // A Terminal's menu leaves the keyboard in the pane, as a box's does (the pane's keys are the board's): the arrows go into the menu, any other key
  // shuts it and is the Terminal's.
  window.benchFieldMenu = (what, x, y, keys) => {
    if (!what) return Promise.resolve(null); const V = window.spin2values;
    // (the element is the engine's, class name-menu bench-menu; it is given the class field-menu too - "the menu of a typing box", whatever makes it - which
    // is the name the lanes' checks know it by)
    if (what.tagName) return V && V.textMenu ? Promise.resolve(V.textMenu(what, x, y, keys)).then(el => { if (el && el.classList) el.classList.add('field-menu'); return el; }) : Promise.resolve(null);
    if (!V || !V.rowsMenu) return Promise.resolve(null);
    const pane = what.term || null, anchor = what.link || pane || document.body, picked = what.text || '';
    const doc = anchor.ownerDocument || document, w = doc.defaultView || window, clip = (w.navigator || navigator).clipboard;
    const write = t => (clip && clip.writeText ? clip.writeText(t) : Promise.reject(new Error('no clipboard'))).catch(() => { let ok = false; try { ok = doc.execCommand('copy'); } catch (x) {} if (!ok) window.benchSay('The browser did not take it for the clipboard: Ctrl+C copies.'); });
    const rows = what.link ? [
      { label: 'Open', title: 'Open ' + what.link.href + ' in a new tab of the browser', act: () => { try { w.open(what.link.href, '_blank', 'noopener'); } catch (x) {} } },
      { label: 'Copy its address', title: 'Its address, to the clipboard: ' + what.link.href, act: () => write(what.link.href) }]
    : pane ? [
      { label: 'Copy', can: !!picked, title: picked ? 'The selected output, to the clipboard (Ctrl+C)' : 'No output is selected: drag over some of it first', act: () => write(picked) },
      { label: 'Paste', can: !termWhy(pane), title: termWhy(pane) || 'Send the clipboard\'s text to the board, as if it were typed (Ctrl+V)',
        act: () => { (clip && clip.readText ? clip.readText() : Promise.reject(new Error('no clipboard'))).then(t => { if (t === '') { window.benchSay('The clipboard has no text.'); return; } termSend(pane, t); try { pane.focus({ preventScroll: true }); } catch (x) {} },
          () => { window.benchSay('The browser did not give the clipboard to the page: click in the Terminal and press Ctrl+V.'); }); } }]
    : [{ label: 'Copy', title: 'The selected text, to the clipboard (Ctrl+C)', act: () => write(picked) }];
    // (v262-pre1) keep: the Terminal's keys are the board's, so the keyboard never goes into its menu - opened by the keyboard too (lane 2's rowsMenu, its stage 15)
    return Promise.resolve(V.rowsMenu(rows, x, y, keys, { doc, keep: !!pane, field: pane && pane.tabIndex >= 0 ? pane : undefined, after: had => { if (had && pane && pane.tabIndex >= 0 && pane.isConnected) { try { pane.focus({ preventScroll: true }); } catch (x) {} } } }));
  };

  // THE MENU KEY, OR Shift+F10, IN A BOX THAT IS TYPED INTO: its menu, at the caret. Taken here, in capture, because F10 alone is a key of the app's (the
  // debugger's step) and Shift+F10 in a box must not be read as it. (In a detached window the key does not come here: the right-click event that the
  // browser makes for it does, above.)
  window.addEventListener('keydown', e => { if (!(e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) || e.ctrlKey || e.altKey || e.metaKey) return; const f = textField(e.target);
    // (v262-pre1) ... AND IN A TERMINAL'S PANE: its Copy / Paste menu, at the pane's corner, the keyboard left in the pane (keep)
    if (!f) { const pane = termPane(e.target); if (!pane) return; e.preventDefault(); e.stopPropagation(); if (menusNow(pane.ownerDocument).size) return;
      const w = pane.ownerDocument.defaultView || window, r = pane.getBoundingClientRect(); let sel = ''; try { const q = w.getSelection(); if (q && !q.isCollapsed && pane.contains(q.anchorNode) && pane.contains(q.focusNode)) sel = String(q); } catch (x) {}
      window.benchFieldMenu({ term: pane, text: sel }, Math.round(r.left) + 12, Math.round(r.top) + 12, true); return; }
    e.preventDefault(); e.stopPropagation(); window.benchFieldMenu(f, undefined, undefined, true); }, true);

  // toolbar (browser only)
  document.querySelectorAll('[data-cmd]').forEach(b => b.addEventListener('click', () => { commands[b.dataset.cmd](); }));

  // drag & drop a file onto the window
  window.addEventListener('dragover', e => e.preventDefault());
  // a .spin2 file opens in the editor; anything else dropped with it (or on its own: images, data, other
  // objects) is added to the files that OBJ and FILE can use
  window.addEventListener('drop', async e => {
    e.preventDefault();
    const files = [...e.dataTransfer.files];
    if (!files.length) return;
    // (v255-pre4; RossH, 17 Dec 2026: "no reload prompt for a file rewritten on disk while open") A DROPPED FILE CAME AS ITS BYTES ONLY - the tab had
    // no file of its own, so nothing looked at the disk for it (v254's question is for a tab that has one). The browser gives a dropped file's handle
    // when it is asked AT the drop (Chrome, Edge): the tab has its file then, as one opened through the file window has - and Save writes it in place.
    const hands = [];
    try { for (const it of [...(e.dataTransfer.items || [])]) if (it.kind === 'file') hands.push(it.getAsFileSystemHandle ? it.getAsFileSystemHandle().catch(() => null) : null); } catch (x) {}
    const hs = hands.length === files.length && window.self === window.top ? await Promise.all(hands) : [];
    const hand = i => hs[i] && hs[i].kind === 'file' && hs[i].name === files[i].name ? hs[i] : null;
    const list = await Promise.all(files.map(async (f, i) => { const r = isSource(f.name) && host.readDropped ? await host.readDropped(f) : { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }; if (r && hand(i) && !r.handle && !r.path) r.handle = hand(i); return r; }));
    const ok = list.filter(Boolean);
    if (ok.some(f => /\.benchrun$/i.test(f.name))) { await openMany(ok); return; }      // (v252: a Share run file)
    if (!ok.some(f => isSource(f.name))) { for (const f of ok) build.addFile(f.name, f.bytes, f.handle); if (build.last && build.last.missing && build.last.missing.length) build.compile(); return; }
    await openMany(ok);
  });

  window.addEventListener('beforeunload', e => { if (!host.isElectron) { project.persist(); if (project.anyDirty && !window.spin2NoUnloadPrompt) { e.preventDefault(); e.returnValue = ''; } } });

  const initial = await host.initialFile();
  if (initial) load(initial, initial.bytes, { asTop: true });
  else if (!project.restore()) commands.loadStarter();
  // (v243-pre16) ... and when all that was kept is ONE EMPTY, UNTOUCHED TAB (every file was closed last time: an empty
  // Untitled is left), the starters come instead of it - "if nothing else is running"
  else if (project.docs.length === 1 && !project.docs[0].buf.dirty && !project.docs[0].path && !project.docs[0].handle && project.docs[0].buf.text.trim() === '') commands.loadStarter();
  updateTitle(); updateStatus();
  ed.focus();
})();

// (v243-pre13; Chip: its hover "mentions handoff.md, which means nothing to a user") the version's hover says what the number is
{ const ve = document.querySelector('.brand-ver'), vt = ve ? ve.textContent.trim() : '', m = /^(v\d+)-pre(\d+)$/.exec(vt);
  if (ve) ve.title = m ? 'Test build ' + m[2] + ' of the coming release ' + m[1] + '. Not a release.' : 'Propeller Bench release ' + vt + '.'; }

// (v256-pre4; Chip, 18 Dec 2026, 17:18: "Why does our Propeller icon keep disappearing in our window tab?" - 19 Dec, 00:35: "Let's do
// this.") THE TAB'S ICON IS TOLD TO THE BROWSER AGAIN whenever the tab comes back into view, is shown again from the back / forward
// cache, or the window gets the focus, and once a few seconds after the page starts. The icons are in the page (data: URLs) and nothing
// in the app takes them away; a page opened from a file has no icon kept for it by Chrome, which shows its plain page icon after
// it puts a tab to sleep or rebuilds its tab strip. Putting fresh <link rel="icon"> elements in the head makes it take them again.
// At most once in 2 s (a pop-out window copies the head's links when they change: src/popout.js).
{ let last = -1e9;
  const reIcon = () => { const now = performance.now(); if (now - last < 2000) return; last = now;
    const old = [...document.head.querySelectorAll('link[rel="icon"]')]; if (!old.length) return;
    for (const n of old) { const c = n.cloneNode(true); n.remove(); document.head.appendChild(c); } };
  window.spin2reIcon = reIcon;
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reIcon(); });
  addEventListener('pageshow', reIcon); addEventListener('focus', reIcon);
  setTimeout(reIcon, 3000); }
