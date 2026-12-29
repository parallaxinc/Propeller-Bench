// ─────────────────────────────────────────────────────────────────────────────
//  The Knowledge Base window (v219; Chip, 25 Nov 2026: "Can they be searched within the app or is it intended that
//  only AI would read them?" - "yes, build that"). The P2 Knowledge Base and the P1 Knowledge Base are in the page
//  as packs (#p2kb-pack / #p1kb-pack: gzip'd JSON { path: text }, nearly all YAML pages) that until now only the
//  assistant searched. Here a person does: a search box over one or both, the results by title with the place the
//  words were found, and the page itself beside them - its keys coloured, the words marked, the paths it names made
//  into links. With nothing typed: the sections, to browse.
//  The packs are read and searched by the assistant's own code (assistant.js _kb / _kb1 / _kbScore): one loader,
//  one ranking - what the person finds is what the assistant finds. The app's own pages (src/kb-extra.js) and the
//  silicon findings are in with them, as they are for the assistant.
//  window.spin2kb: { open(query, chip), close(), toggle(), search(query, chip) → results, isOpen, state }
// ─────────────────────────────────────────────────────────────────────────────
(() => {
  if (typeof document === 'undefined') return;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const termsOf = q => String(q || '').toLowerCase().split(/[^a-z0-9_$%#.]+/).filter(w => w.length > 1);
  const MAX = 60;
  let el = null, docs = { p1: null, p2: null }, loading = null, shown = null, last = { q: '', chip: '', list: [] }, timer = 0, hist = [];
  const chipNow = () => document.body.dataset.chip === 'p1' ? 'p1' : 'p2';
  // the packs, once: the assistant's loaders (they merge the app's own pages and the findings in)
  function load() {
    if (loading) return loading;
    const a = window.spin2assistant;
    return (loading = (async () => {
      const get = async (k, f) => { try { docs[k] = (await f()) || []; } catch (e) { docs[k] = []; docs[k].error = String(e && e.message || e); } };
      await Promise.all([get('p2', async () => { await a._kb(); return a.kbDocs || []; }), get('p1', () => a._kb1())]);
      for (const k of ['p1', 'p2']) for (const d of docs[k]) if (!d.title) d.title = titleOf(d);
    })());
  }
  // a page's name for a person: what it says it is about, else its file's name
  function titleOf(d) {
    const head = d.t.slice(0, 900), m = /^(?:title|instruction|method|command|register|name|topic|operator|directive|object|symbol|keyword|term)\s*:\s*["']?([^\n"']{1,90})/mi.exec(head) || /^#\s+(.{1,90})$/m.exec(head);
    return (m ? m[1].trim() : d.path.split('/').pop().replace(/\.(ya?ml|md)$/, '').replace(/[-_]+/g, ' ')).replace(/\s+/g, ' ');
  }
  const chipsOf = sel => sel === 'both' ? ['p2', 'p1'] : [sel === 'p1' ? 'p1' : 'p2'];
  // the pages for a query, best first: [{ chip, path, title, snippet }]
  function find(q, sel) {
    const terms = termsOf(q), a = window.spin2assistant, out = [];
    if (!terms.length) return out;
    for (const c of chipsOf(sel)) for (const r of a._kbScore(docs[c] || [], terms, MAX)) { const d = docs[c].find(x => x.path === r.path); out.push({ chip: c, path: r.path, title: d.title, snippet: r.snippet, n: d.t.length, sc: score(d, terms) }); }
    if (chipsOf(sel).length > 1) out.sort((x, y) => y.sc - x.sc);
    return out.slice(0, MAX);
  }
  // (two chips' results in one list: the assistant's own measure again, to put them in one order)
  function score(d, terms) {
    let sc = 0; const name = d.lp.split('/').pop().replace(/\.(ya?ml|md)$/, '');
    for (const w of terms) { if (name === w) sc += 40; else if (d.lp.includes(w)) sc += 10; let i = -1, n = 0; while ((i = d.lt.indexOf(w, i + 1)) >= 0 && n < 30) n++; sc += n ? 2 + Math.log2(1 + n) * 3 : 0; }
    return terms.every(w => d.lt.includes(w) || d.lp.includes(w)) ? sc * 1.6 : sc;
  }
  const mark = (html, terms) => terms.length ? html.replace(new RegExp('(' + terms.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi'), '<mark>$1</mark>') : html;
  // the sections of a pack: its top folders (two levels where one folder holds most of it), with how many pages
  function sections(c) {
    const m = new Map();
    for (const d of docs[c] || []) { const p = d.path.split('/'), k = p.length === 1 ? '(top)' : p.length > 2 && /^(language|architecture|community|pasm|spin)$/.test(p[0]) ? p[0] + '/' + p[1] : p[0]; m.set(k, (m.get(k) || 0) + 1); }
    return [...m].sort((x, y) => x[0].localeCompare(y[0]));
  }
  function build() {
    el = document.createElement('div'); el.className = 'sc-win kb-win'; el.id = 'kb-win'; el.hidden = true;
    el.innerHTML = `<div class="vp2-analog-head"><span class="mon-title">Knowledge Base</span>` +
      `<select class="kb-chip" title="Which Knowledge Base: the P2's (Spin2, PASM2, the smart pins, the boards ...), the P1's (Spin, PASM, the counters, the video generator ...), or both at once"><option value="p2">P2</option><option value="p1">P1</option><option value="both">both</option></select>` +
      `<input class="kb-q" type="search" spellcheck="false" placeholder="Search: a word, an instruction, a register ..." title="Search the whole text of every page as you type. Several words: pages with all of them come first">` +
      `<span class="kb-n dim"></span><button class="kb-back" title="The page shown before this one" disabled>◀ Back</button><button class="x" title="Close">✕</button></div>` +
      `<div class="kb-body"><div class="kb-list" tabindex="0"></div><div class="kb-page"><div class="kb-home" hidden></div><div class="kb-path dim"></div><pre class="kb-text"></pre></div></div>`;
    document.body.append(el);
    const q = s => el.querySelector(s);
    q('.x').onclick = close;
    q('.kb-q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 140); });
    q('.kb-q').addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(timer); run().then(() => { const f = q('.kb-list .kb-r'); if (f) f.click(); }); } else if (e.key === 'ArrowDown') { const f = q('.kb-list .kb-r'); if (f) { f.focus(); e.preventDefault(); } } if (e.key !== 'Escape' && !/^F\d{1,2}$/.test(e.key)) e.stopPropagation(); });      // (v261-pre6: the F keys go on to the window, and from it to the app)
    q('.kb-chip').addEventListener('change', run);
    q('.kb-back').onclick = () => { hist.pop(); const h = hist.pop(); if (h) show(h.chip, h.path); };
    q('.kb-list').addEventListener('click', e => { if (e.target.closest('[data-home]')) { shown = null; home(true); for (const r of listEl().querySelectorAll('.kb-r.sel')) r.classList.remove('sel'); return; } const r = e.target.closest('[data-path]'); if (r) show(r.dataset.chip, r.dataset.path); else { const s = e.target.closest('[data-sec]'); if (s) browse(s.dataset.chip, s.dataset.sec); } });
    q('.kb-list').addEventListener('keydown', e => { const r = e.target.closest && e.target.closest('.kb-r'); if (!r) return;
      if (e.key === 'ArrowDown' && r.nextElementSibling) { r.nextElementSibling.focus(); e.preventDefault(); } else if (e.key === 'ArrowUp') { (r.previousElementSibling && r.previousElementSibling.classList.contains('kb-r') ? r.previousElementSibling : q('.kb-q')).focus(); e.preventDefault(); } else if (e.key === 'Enter') r.click(); if (e.key !== 'Escape') e.stopPropagation(); });
    q('.kb-home').addEventListener('click', e => { const r = e.target.closest('[data-path]'); if (r) show(r.dataset.chip, r.dataset.path); });
    q('.kb-home').addEventListener('keydown', e => { const r = e.target.closest && e.target.closest('[data-path]'); if (r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); show(r.dataset.chip, r.dataset.path); } });
    q('.kb-text').addEventListener('click', e => { const a = e.target.closest('a[data-path]'); if (a) { e.preventDefault(); show(a.dataset.chip, a.dataset.path); } });
    // (v261-pre6, lane 6; the newcomer's stopper 5) the F keys are the app's from here too (F9 Run, F5, F7 ...; F1 is this window's own, below): rule C
    el.addEventListener('keydown', e => { if (e.key === 'Escape') close(); if (!/^F\d{1,2}$/.test(e.key) || e.key === 'F1') e.stopPropagation(); });
    // a drag of the title bar moves it (as the other windows)
    let dx = 0, dy = 0, mv = false; const head = q('.vp2-analog-head');
    head.addEventListener('mousedown', e => { if (e.target.closest('button, input, select') || el.classList.contains('docked')) return; const r = el.getBoundingClientRect(); mv = true; dx = e.clientX - r.left; dy = e.clientY - r.top; e.preventDefault(); });
    window.addEventListener('mousemove', e => { if (!mv) return; el.style.left = Math.max(60 - el.offsetWidth, Math.min(window.innerWidth - 60, e.clientX - dx)) + 'px'; el.style.top = Math.max(0, Math.min(window.innerHeight - 40, e.clientY - dy)) + 'px'; el.style.right = 'auto'; });
    window.addEventListener('mouseup', () => { mv = false; });
    el.addEventListener('mousedown', () => { if (window.spin2front) window.spin2front(el); });
    // (v261-pre6: this window's own listener that brought it back into a page made smaller is gone - src/dock.js, lane 4's, does it for every window)
  }
  const listEl = () => el.querySelector('.kb-list');
  // (v264-pre7; Chip, 28 Dec 2026, of the XBYTE guide: "should be somewhat prominent" - of the two pictures: "Go with B") GUIDES WORTH READING: the
  // page pane, empty when the window opens, shows these as cards - a title, one sentence, the page's path; a click opens the guide. They are shown
  // while no page is, and the first row of the list ("Guides worth reading") brings them back at any time. A NEW GUIDE NEEDS ONE LINE HERE. A guide is
  // listed for the chips it is about, and only if that chip's Knowledge Base has the page.
  const FEATURED = { p2: [
    ['Building on XBYTE', 'How to design a bytecode engine for the P2, and what each part costs in clocks. Thirteen programs to run.', 'guides/xbyte-engine-design.md'],
    ['Never wait', 'Several timed jobs in one cog: tasks that look at a port only when a character can be there. Two programs to run.', 'guides/never-wait-task-polling.md'],
  ], p1: [] };
  const featured = sel => chipsOf(sel).flatMap(c => (FEATURED[c] || []).filter(g => (docs[c] || []).some && (docs[c] || []).some(d => d.path === g[2])).map(g => [c, ...g]));
  const TIP = 'Type to search every page. In the editor, F1 looks up the word at the cursor.';
  function home(on) {
    const h = el.querySelector('.kb-home'), sel = el.querySelector('.kb-chip').value, f = on ? featured(sel) : [];
    if (on) h.innerHTML = (f.length ? `<div class="kb-fh">Guides worth reading</div>` + f.map(([c, t, say, p]) => `<div class="kb-card" tabindex="0" role="link" data-chip="${c}" data-path="${esc(p)}" title="Open ${esc(p)}"><b>${esc(t)}</b><span>${esc(say)}</span><i>${esc(p)}</i></div>`).join('') : '') + `<p class="kb-tip dim">${TIP}</p>`;
    h.hidden = !on; el.querySelector('.kb-path').hidden = on; el.querySelector('.kb-text').hidden = on;
    const tip = listEl().querySelector(':scope > .kb-tip'); if (tip && /^Type to search/.test(tip.textContent)) tip.hidden = on;      // (said once: on the home page while it shows)
  }
  // the list: results for what is typed, or the sections
  async function run() {
    await load();
    const q = el.querySelector('.kb-q').value, sel = el.querySelector('.kb-chip').value, terms = termsOf(q), n = el.querySelector('.kb-n');
    const err = chipsOf(sel).map(c => docs[c] && docs[c].error ? `The ${c.toUpperCase()} Knowledge Base could not be read: ${docs[c].error}` : '').filter(Boolean);
    if (!terms.length) {
      last = { q: '', chip: sel, list: [] };
      n.textContent = chipsOf(sel).map(c => `${c.toUpperCase()}: ${(docs[c] || []).length.toLocaleString()} pages`).join(' · ');
      listEl().innerHTML = err.map(e => `<div class="kb-err">${esc(e)}</div>`).join('') + (featured(sel).length ? `<div class="kb-sec kb-homelink" data-home="1" title="The guides to start with, on the page at the right">Guides worth reading</div>` : '') + chipsOf(sel).map(c => `<div class="kb-h">${c.toUpperCase()} Knowledge Base</div>` + sections(c).map(([k, cnt]) => `<div class="kb-sec" data-chip="${c}" data-sec="${esc(k)}">${esc(k)} <span class="dim">${cnt}</span></div>`).join('')).join('') +
        `<div class="kb-tip dim">${TIP}</div>`;
      home(!shown);
      return;
    }
    home(false);
    const list = find(q, sel); last = { q, chip: sel, list };
    n.textContent = list.length ? `${list.length}${list.length === MAX ? '+' : ''} page${list.length === 1 ? '' : 's'}` : 'nothing found';
    const both = sel === 'both';
    listEl().innerHTML = err.map(e => `<div class="kb-err">${esc(e)}</div>`).join('') + (list.length ? list.map(r => `<div class="kb-r" tabindex="0" data-chip="${r.chip}" data-path="${esc(r.path)}"><div class="kb-t">${both ? `<span class="kb-c kb-${r.chip}">${r.chip.toUpperCase()}</span>` : ''}${mark(esc(r.title), terms)}</div><div class="kb-p dim">${mark(esc(r.path), terms)}</div><div class="kb-s">${mark(esc(r.snippet.replace(/\s+/g, ' ').trim()), terms)}</div></div>`).join('')
      : `<div class="kb-tip dim">No page has ${terms.length > 1 ? 'those words' : 'that word'}. Try fewer or other words${sel === 'both' ? '' : ', or the other chip\'s Knowledge Base (the list beside the search box)'}.</div>`);
    listEl().scrollTop = 0;
  }
  // the pages of a section, by name
  function browse(c, sec) {
    const of = d => { const p = d.path.split('/'); return p.length === 1 ? '(top)' : p.length > 2 && /^(language|architecture|community|pasm|spin)$/.test(p[0]) ? p[0] + '/' + p[1] : p[0]; };
    const list = (docs[c] || []).filter(d => of(d) === sec).sort((x, y) => x.path.localeCompare(y.path));
    el.querySelector('.kb-n').textContent = `${list.length} page${list.length === 1 ? '' : 's'}`;
    listEl().innerHTML = `<div class="kb-sec kb-up" data-chip="${c}" data-sec="">◀ the sections</div><div class="kb-h">${c.toUpperCase()} · ${esc(sec)}</div>` + list.map(d => `<div class="kb-r" tabindex="0" data-chip="${c}" data-path="${esc(d.path)}"><div class="kb-t">${esc(d.title)}</div><div class="kb-p dim">${esc(d.path)}</div></div>`).join('');
    listEl().querySelector('.kb-up').addEventListener('click', e => { e.stopPropagation(); run(); });
    listEl().scrollTop = 0;
  }
  // a page: its text, the keys of a YAML page coloured, the words searched for marked, the pages it names linked
  function show(c, path) {
    const d = (docs[c] || []).find(x => x.path === path); if (!d) return;
    home(false);
    shown = { chip: c, path }; hist.push(shown); if (hist.length > 60) hist.shift();
    el.querySelector('.kb-back').disabled = hist.length < 2;
    const terms = termsOf(last.q), md = /\.md$/.test(path), paths = new Map((docs[c] || []).map(x => [x.lp, x.path]));
    const line = l => {
      let h = esc(l);
      if (md) { if (/^#{1,6}\s/.test(l)) h = `<span class="kb-hd">${h}</span>`; }
      else h = h.replace(/^(\s*(?:-\s+)?)([A-Za-z_][\w .\/()+-]{0,48}?)(:)(?=\s|$)/, '$1<span class="kb-k">$2</span>$3').replace(/(^|\s)(#\s.*)$/, '$1<span class="kb-cm">$2</span>');
      // a path to another page of this Knowledge Base (with or without its .yaml)
      h = h.replace(/(^|[\s"'`(>:,])((?:[a-z0-9_-]+\/)+[a-z0-9_-]+)(\.ya?ml|\.md)?(?=$|[\s"'`),.;:&])/gi, (all, pre, p, ext) => { const k = (p + (ext || '')).toLowerCase(), hit = paths.get(k) || paths.get(k + '.yaml') || paths.get(k + '.md'); return hit && hit !== path ? `${pre}<a href="#" data-chip="${c}" data-path="${esc(hit)}" title="Open ${esc(hit)}">${p}${ext || ''}</a>` : all; });
      return mark(h, terms).replace(/<a ([^>]*)>/g, m => m.replace(/<\/?mark>/g, ''));      // (no marks inside a link's own attributes)
    };
    el.querySelector('.kb-path').innerHTML = `<b>${esc(d.title)}</b> · ${c.toUpperCase()} Knowledge Base · ${esc(path)} · ${d.t.length.toLocaleString()} characters` + (/^guides\/propeller-bench\.md$/.test(path) ? ' · this app\'s own guide, as the assistant is given it' : '');
    const pre = el.querySelector('.kb-text'); pre.innerHTML = d.t.split('\n').map(line).join('\n');
    for (const r of listEl().querySelectorAll('.kb-r')) r.classList.toggle('sel', r.dataset.path === path && r.dataset.chip === c);
    // to the first place a searched word is
    const m = pre.querySelector('mark'), pg = el.querySelector('.kb-page');
    pg.scrollTop = m ? Math.max(0, m.offsetTop - pg.clientHeight / 3) : 0;
  }
  function open(query, chip) {
    if (!el) build();
    const was = !el.hidden; el.hidden = false; if (window.spin2front) window.spin2front(el);
    const qi = el.querySelector('.kb-q'), cs = el.querySelector('.kb-chip');
    if (chip === 'p1' || chip === 'p2' || chip === 'both') cs.value = chip; else if (!was) cs.value = chipNow();
    if (typeof query === 'string') qi.value = query;
    listEl().innerHTML = docs.p2 ? listEl().innerHTML : '<div class="kb-tip dim">Reading the Knowledge Bases ...</div>';
    qi.focus(); qi.select();
    return run().then(() => { if (typeof query === 'string' && query && last.list.length) show(last.list[0].chip, last.list[0].path); });
  }
  function close() { if (el) el.hidden = true; if (window.editor && window.editor.focus) try { window.editor.focus(); } catch {} }
  window.spin2kb = {
    open, close, toggle: () => (el && !el.hidden ? close() : open()),
    search: async (query, chip) => { await load(); return find(query, chip || chipNow()).map(r => ({ chip: r.chip, path: r.path, title: r.title })); },
    get isOpen() { return !!el && !el.hidden; },
    get state() { return el ? { open: !el.hidden, chip: el.querySelector('.kb-chip').value, query: el.querySelector('.kb-q').value, results: last.list.map(r => ({ chip: r.chip, path: r.path, title: r.title })), shown, pages: { p1: (docs.p1 || []).length, p2: (docs.p2 || []).length } } : { open: false }; },
  };
})();
