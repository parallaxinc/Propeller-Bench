// THE CALL PATH (v259-pre8): a strip over the code, while a debugger has a program - who called the method the cog is stopped in, from the
// cog's first method on the left to where it stands on the right.
//  rogloh, forum #689, 21 Dec 2026: "when you are single stepping you also show the current method call sequence history ... who actually called
//  it, all the way back through all the methods called from the top level". Chip: "Yes! This is a great idea. We need context."
//  The calls are the CHIP'S OWN, read from its stack at each stop (src/p2sim-worker.js spinCalls, src/p1sim-worker.js spin.calls, src/p1debug.js
//  frames on a real P1); nothing is guessed from the text but the words shown: a method's name from its PUB / PRI line, and the object it was
//  called through (video in video.plot) from the line of the call.
//  A caller pressed: its line is shown (blue, not the stop's yellow) and the names there read as THAT CALL'S, until a step or the last name is
//  pressed. The strip stays through the steps - dimmed if the chip runs on - and goes when the debugging ends; the code keeps its place on the
//  screen as it comes and goes.
window.spin2calls = (() => {
  const $ = id => document.getElementById(id), base = n => String(n || '').toLowerCase().replace(/\\/g, '/').split('/').pop();
  let el = null, cur = null, sel = 0, dimT = 0, shown = [], pop = null;
  const text = file => { try { return (window.spin2build.fileText(file) || '').split(/\r?\n/); } catch (e) { return []; } };
  const nameAt = (L, l) => { for (let i = Math.min(l, L.length - 1); i >= 0; i--) { const m = /^\s*(?:PUB|PRI)\s+([A-Za-z_]\w*)/i.exec(L[i] || ''); if (m) return m[1]; } return ''; };
  // calls: innermost first, [{ file, line, mline (0-based) }] -> outermost first, [{ i, name, file, line }]; i: its place in calls
  function words(calls) {
    const T = new Map(), get = f => { if (!T.has(f)) T.set(f, text(f)); return T.get(f); };
    // (v259-pre9) called through a method pointer, the line of the call does not name the object: its name in the OBJ block of a file on the way there
    const objs = f => { const L = [], T = get(f); for (const l of T) { const m = /^\s*(?:OBJ\s+)?([A-Za-z_]\w*)\s*(?:\[\s*([^\]]*?)\s*\])?\s*:\s*"([^"]+)"/i.exec(l); if (!m) continue;
        let n = m[2] === undefined ? 1 : /^\d+$/.test(m[2]) ? +m[2] : NaN; if (Number.isNaN(n) && /^\w+$/.test(m[2])) for (const c of T) { const k = new RegExp('\\b' + m[2] + '\\s*=\\s*(\\d+)\\b', 'i').exec(c.replace(/'.*$/, '')); if (k) { n = +k[1]; break; } }
        L.push({ name: m[1], arr: m[2] !== undefined, n, file: base(m[3]).replace(/\.spin2?$/, '') }); } return L; };
    const objOf = f => { const b = base(f).replace(/\.spin2?$/, ''); for (const u of calls) { const o = objs(u.file).find(o => o.file === b); if (o) return o; } return null; };
    // (v259-pre14) WHICH ONE of an array: the chip's word (src/solve.js ObjWho: inst - the entry in its owner's table, or the way down to it), said by the OBJ blocks
    const named = (c, txt) => { const w = c.inst; let o = '', f = w && w.file; const ext = /\.spin2?$/i.exec(String(f || c.file)); for (const k of (w && w.file && w.path) || []) { let at = 0, hit = null; for (const x of objs(f)) { if (k < at + x.n) { hit = x; break; } at += x.n; if (Number.isNaN(at)) break; } if (!hit) { o = ''; break; } o += (o ? '.' : '') + (hit.arr ? `${hit.name}[${k - at}]` : hit.name); f = hit.file + (ext ? ext[0] : ''); }
      if (o) return o;
      const x = objOf(c.file), nm = txt ? txt.replace(/\[.*$/, '') : x ? x.name : base(c.file).replace(/\.spin2?$/, ''); return w && (x ? x.arr : /\[/.test(txt || '')) ? `${nm}[${w.n}]` : txt || nm + (x && x.arr ? '[]' : ''); };
    const pre = [];      // (what a method of that call's object has before its name: "dev[1].")
    const out = calls.map((c, i) => ({ c, i })).reverse().map(({ c, i }) => { const L = get(c.file), name = (c.mline >= 0 && nameAt(L, c.mline)) || nameAt(L, c.line) || base(c.file), up = calls[i + 1];
      if (!up) pre[i] = ''; else if (c.as !== undefined && pre[c.as] !== undefined) pre[i] = pre[c.as];      // (the same object as a caller on the way: a method of its own, or SEND, RECV or a pointer back into it)
      else if (!c.inst && base(up.file) === base(c.file)) pre[i] = pre[i + 1];
      else { const m = new RegExp('([A-Za-z_]\\w*(?:\\s*\\[[^\\]]*\\])?)\\s*\\.\\s*' + name.replace(/\W/g, '') + '\\b', 'i').exec(String(get(up.file)[up.line] || '').replace(/'.*$/, '')); pre[i] = named(c, m ? m[1].replace(/\s+/g, '') : null) + '.'; }
      return { i, name: pre[i] + name, file: c.file, line: c.line, key: pre[i] + base(c.file) + ':' + c.mline }; });
    return out;
  }
  // a method calling itself, call after call from the same line, is one name with a count: { ...the innermost of them, n, all: [their places] }
  function fold(W) { const out = []; for (const w of W) { const p = out[out.length - 1]; if (p && p.key === w.key && w.key.indexOf(':-') < 0) { p.all.unshift(w); Object.assign(p, w); } else out.push({ ...w, all: [w] }); } return out; }
  let gave = false;
  const room = on => { const sc = window.editor && editor.scroller; if (!el || el.hidden === !on) return; const h0 = el.offsetHeight, at = sc ? sc.scrollTop : 0; el.hidden = !on; const d = el.offsetHeight - h0;
    // (lane 3, comfort G) the code is scrolled by the strip's height so that it stays where the eyes are - ALL OF THAT HEIGHT OR NOT AT ALL: with less to scroll than the strip
    // is high, the part-scroll both moved the code and put its first line half out of sight (a five-line file whose Values boxes made it 17 px taller than the editor was
    // scrolled 17 px: a press where a box had just been was a miss)
    // (v262, lane 3; from lane 2, and the newcomer before: "at Run with the bottom panel already open the strip scrolled a short file 28 px and line 1 went out of sight")
    // AND NEVER AT THE TOP OF THE FILE: with the first line in sight (scrollTop 0) the scroll that keeps the lines in place is what hides line 1 - the file's name and
    // clock, the line a run begins with. There the code goes down by the strip's height instead, at Run, a press of the person's own; scrolled into the file, the lines
    // stay where the eyes are, as before. gave: whether THIS coming of the strip scrolled the code, so that its going takes back exactly what it gave.
    if (sc && d > 0) { gave = at > 0 && at + d <= sc.scrollHeight - sc.clientHeight; if (gave) sc.scrollTop = at + d; } else if (sc && d < 0) { if (gave) sc.scrollTop = Math.max(0, at + d); gave = false; } };
  // (lane 3, comfort A, C and J: THE LIST BEHIND "..." IS LEFT AS EVERY MENU IS) Esc shuts it and the focus is back on the "..." that opened it; a second press on the "..."
  // shuts it (the press shut it and the click opened it again: it could only be shut elsewhere); the arrows go through its names; the "..." says whether it is open
  let popAt = null;
  const shut = back => { if (pop) { pop.remove(); pop = null; removeEventListener('pointerdown', off, true); removeEventListener('keydown', keys, true); if (popAt && popAt.isConnected) { popAt.setAttribute('aria-expanded', 'false'); if (back === true) popAt.focus(); } popAt = null; } };
  const off = e => { if (pop && !pop.contains(e.target) && !(popAt && popAt.contains(e.target))) shut(); };
  const keys = e => { if (!pop) return; if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); shut(true); return; } if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const all = [...pop.querySelectorAll('button')], a = document.activeElement, i = all.indexOf(a); if (i < 0 && a !== popAt) return; e.preventDefault(); e.stopPropagation(); const n = all[i < 0 ? (e.key === 'ArrowDown' ? 0 : all.length - 1) : i + (e.key === 'ArrowDown' ? 1 : -1)]; if (n) n.focus(); else if (popAt) popAt.focus(); };
  function pick(i) { shut(); if (!cur || !cur.calls || !cur.calls[i]) return false; sel = i; cur.select(i); draw(); if (window.spin2map) spin2map.picked(i); return true; }
  function part(g, last) {
    const b = document.createElement('button'), n = g.all.length, k = g.all.findIndex(w => w.i === sel); b.className = 'cpath-m' + (k >= 0 ? ' on' : '') + (last ? ' here' : ''); b.dataset.i = g.i;
    const s = document.createElement('span'); s.textContent = g.name; b.append(s);
    if (n > 1) { const c = document.createElement('span'); c.className = 'cpath-n'; c.textContent = k > 0 ? `${n - k} of ${n}` : '×' + n; b.append(c); }
    const w = k >= 0 ? g.all[k] : g; const l = document.createElement('span'); l.className = 'cpath-l'; l.textContent = w.line >= 0 ? ':' + (w.line + 1) : ''; b.append(l);
    b.title = (last ? 'The cog is here: ' : 'Called from here: ') + `${w.file} line ${w.line + 1}` + (last ? '' : '. Click to see this line, its names with the values this call has') + (n > 1 ? `. ${n} calls of it, one in the other: click again for the one before` : '');
    b.addEventListener('click', () => { const at = g.all.findIndex(x => x.i === sel); pick(at >= 0 ? g.all[(at + 1) % n].i : g.i); });
    return b;
  }
  const sep = () => { const s = document.createElement('i'); s.textContent = '›'; return s; };
  function draw() {
    if (!el || !cur) return;
    if (cur.idle) { const row = el.querySelector('.cpath-row'), tag = document.createElement('b'), n = document.createElement('span'); tag.textContent = (cur.real ? 'REAL P1 · ' : '') + 'call path'; n.className = 'cpath-p'; n.textContent = 'at a stop'; shown = [];
      row.replaceChildren(tag, sep(), n); row.title = 'The call path: when a cog stops, the methods that led there stand here, outermost first. Click one to see its line.'; el.classList.remove('caller'); return; }
    el.querySelector('.cpath-row').removeAttribute('title');
    const row = el.querySelector('.cpath-row'), tag = document.createElement('b'); tag.textContent = (cur.real ? 'REAL P1 · ' : '') + 'cog ' + cur.cog; row.replaceChildren(tag); if (typeof Spin2Editor !== 'undefined' && Spin2Editor.COG_INK) tag.style.setProperty('--cog', Spin2Editor.COG_INK[cur.cog & 7]);      // (v259: the cog's own colour, as its chip in the app map)
    el.classList.toggle('caller', sel > 0);
    if (!cur.calls) { shown = []; const s = document.createElement('span'); s.className = 'cpath-p'; s.textContent = cur.note || 'PASM'; row.append(sep(), s); return; }
    shown = fold(words(cur.calls)); const els = shown.map((g, j) => part(g, j === shown.length - 1));
    if (cur.more) { const s = document.createElement('span'); s.className = 'cpath-p'; s.textContent = '…'; s.title = 'There are more calls before these'; row.append(sep(), s); }
    els.forEach(b => row.append(sep(), b));
    // too long for the width: the middle goes into one "…" - the first name and as many of the last as fit (and the one looked at) stay
    if (row.scrollWidth > row.clientWidth + 1 && els.length > 2) {
      const dots = document.createElement('button'), hid = []; dots.className = 'cpath-m cpath-dots'; els[0].after(sep(), dots);
      const say = () => { dots.textContent = `… ${hid.length} more …`; }; say();
      for (let j = 1; j < els.length - 1 && row.scrollWidth > row.clientWidth + 1; j++) { if (els[j].classList.contains('on')) continue; els[j].previousSibling.remove(); els[j].remove(); hid.push(shown[j]); say(); }
      dots.title = 'The calls between: click for the list. ' + hid.map(g => g.name).join(' › '); dots.setAttribute('aria-haspopup', 'true'); dots.setAttribute('aria-expanded', 'false'); dots.addEventListener('click', () => list(dots, hid));      // (lane 3, D: the hover says first what a press does)
    }
  }
  function list(at, hid) {
    if (pop) { shut(); return; }
    pop = document.createElement('div'); pop.className = 'cpath-pop'; const r = at.getBoundingClientRect();
    for (const g of hid) pop.append(part(g, false)); pop.style.left = Math.min(r.left, innerWidth - 260) + 'px'; pop.style.top = r.bottom + 4 + 'px'; document.body.append(pop); addEventListener('pointerdown', off, true); addEventListener('keydown', keys, true); popAt = at; at.setAttribute('aria-expanded', 'true');
  }
  // a stop. s: { from ('virtual' | 'real'), real, cog, calls (innermost first) or null, note (no calls: what to say), more, select(i): show that call's line }
  function stop(s) { el = el || $('callpath'); if (!el) return; clearTimeout(dimT); shut(); cur = s; sel = s.sel | 0; el.classList.remove('run'); room(true); draw(); if (window.spin2map) spin2map.stop(s, sel); }      // (v259-pre15: and the app map, src/appmap.js - s.cogs: where every cog is, s.toCog(n): show that one)
  // (lane 3, comfort G "nothing moves"; the newcomer, FINDINGS-9 stopper 8: "at every pause the call path's bar comes in over the code and pushes every line down 28 px")
  // THE STRIP'S ROOM IS KEPT WHILE A RUN LIVES: it comes when the run begins - dim, saying what will stand in it - and goes when the run ends, so the first stop moves nothing
  // (a press on a line's number landed a line higher after the stop it made). live(from, real): the run of 'virtual' or 'real' has begun.
  const live = (from, real) => { el = el || $('callpath'); if (!el) return; if (cur && !cur.idle) return; clearTimeout(dimT); shut(); cur = { from, real: !!real, idle: true }; sel = 0; el.classList.add('run'); room(true); draw(); };
  const running = from => { if (!cur || cur.from !== from || cur.idle) return; clearTimeout(dimT); dimT = setTimeout(() => { if (el) el.classList.add('run'); }, 350); if (window.spin2map) spin2map.running(); };
  const end = from => { if (!cur || (from && cur.from !== from)) return; clearTimeout(dimT); shut(); const idle = !!cur.idle; cur = null; sel = 0; room(false); if (window.spin2map && !idle) spin2map.end(); };
  let wT = 0; addEventListener('resize', () => { clearTimeout(wT); wT = setTimeout(draw, 80); });
  return { stop, running, end, live, pick, get sel() { return sel; }, get on() { return !!cur && !cur.idle; },
    // for the assistant and the checks: outermost first, "go line 14 > draw line 20 > video.plot line 21"
    get path() { return cur && cur.calls ? fold(words(cur.calls)).map(g => g.name + (g.all.length > 1 ? ' ×' + g.all.length : '') + ' line ' + (g.line + 1)) : null; } };
})();
