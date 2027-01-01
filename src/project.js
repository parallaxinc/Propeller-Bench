// ─────────────────────────────────────────────────────────────────────────────
//  Project: the open files, one tab each. The first tab is the top file (Compile, Load and the Virtual P2
//  build it); the others are its objects and anything else opened. Each tab keeps its own text, undo,
//  cursor, scroll, breakpoints and compiler marks (the editor swaps them in: Spin2Editor.useDoc).
//  Ctrl+click an OBJ file name, an object's name or obj.method() to open that object.
//  Saving: back to the file each tab came from (a picked file, a chosen folder or Electron's path); where a
//  page can't write files (the claude.ai viewer, Firefox, Safari) Save downloads the file and Save All
//  downloads the whole project as a .zip. The tabs are also kept in the browser between visits.
// ─────────────────────────────────────────────────────────────────────────────

// a .zip of files, stored (not compressed): [[name, Uint8Array], …] → Uint8Array
function makeZip(files) {
  const crcTable = makeZip.t || (makeZip.t = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })());
  const crc = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const enc = new TextEncoder(), parts = [], central = [];
  const d = new Date(), dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  let off = 0;
  for (const [name, data] of files) {
    const nm = enc.encode(name), c = crc(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, dosTime, true); h.setUint16(12, dosDate, true); h.setUint32(14, c, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true);
    h.setUint16(26, nm.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), nm, data);
    const ce = new DataView(new ArrayBuffer(46));
    ce.setUint32(0, 0x02014b50, true); ce.setUint16(4, 20, true); ce.setUint16(6, 20, true); ce.setUint16(8, 0x0800, true); ce.setUint16(10, 0, true);
    ce.setUint16(12, dosTime, true); ce.setUint16(14, dosDate, true); ce.setUint32(16, c, true); ce.setUint32(20, data.length, true); ce.setUint32(24, data.length, true);
    ce.setUint16(28, nm.length, true); ce.setUint32(42, off, true);
    central.push(new Uint8Array(ce.buffer), nm);
    off += 30 + nm.length + data.length;
  }
  const cdSize = central.reduce((a, b) => a + b.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, off, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)], out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
  let p = 0; for (const a of all) { out.set(a, p); p += a.length; }
  return out;
}

function setupProject({ ed, host, $, defaultEol }) {
  const docs = [];
  let active = null, top = null, build = null, debugAsk = 0;
  const listeners = { active: [], change: [], top: [] };
  const fire = (k, ...a) => { for (const f of listeners[k]) try { f(...a); } catch (e) { console.error(e); } };
  const lc = s => String(s).toLowerCase();
  const tabsEl = $('tabs');
  // (an OBJ name without an extension: .spin in a P1 program - the top file is a .spin -, else .spin2)
  const withExt = n => /\.[A-Za-z0-9]+$/.test(n) ? n : n + (top && /\.spin$/i.test(top.name) ? '.spin' : '.spin2');
  const latin1 = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return s; };

  function make(meta, text, enc = {}) {
    const d = { name: meta.name || 'Untitled.spin2', path: meta.path || null, handle: meta.handle || null,
      encoding: enc.encoding || 'utf-8', bom: !!enc.bom, eol: enc.eol || defaultEol, buf: ed.newBuffer(text), st: null };
    d.buf.whileHidden = () => { render(); persistSoon(); fire('change', d); };
    return d;
  }
  const stateOf = d => d === active ? ed.docState() : (d.st || { buf: d.buf });
  const chipOfDoc = d => /\.spin$/i.test(d.name || '') ? 'p1' : 'p2';
  function activate(d) {
    if (!d || d === active) { render(); return; }
    if (active) active.st = ed.docState();
    active = d; if (ed.setChip) ed.setChip(chipOfDoc(d), false);        // (v218) a .spin file is the P1's Spin: its own words, hover text and arithmetic
    ed.useDoc(d.st || { buf: d.buf }); d.st = null;
    render(); persistSoon(); fire('active', d);
  }
  // (v248-pre1, a trial, changed in pre2 - see below; Chip, 11 Dec 2026: "Imagine stepping through spin code and methods in sub-objects. The current
  // object could fly towards us and pass us and now we're into the code of the other object. When it returns, the sub
  // object code fades in the distance and a new thing descends through the screen.") STEPPING FROM ONE FILE INTO ANOTHER
  // IS A FLIGHT: going in, the page we were on comes at us and past while the other file's page arrives from far off;
  // coming back, the page we leave falls away into the distance and the caller's page comes down from in front of us.
  // Two pictures of the editor (before and after the change of file) moved by the browser's compositor for half a
  // second over the editor, which is already showing the new file underneath: nothing is drawn again while they fly.
  // In or out: flyPath is the files the debugger has gone into, in order - a file already on it is a return.
  // The Fly box (below) turns it off; so does the system's reduced-motion setting.
  let flyPath = [], flyEl = null, flyY = null;
  // (17 Dec 2026; Chip: "can we slow down the transition to take 1 second?" - it was 0.6 s - then "Add a fly-time slider in Style
  // that goes from 0.5 seconds to 2 seconds, with 1 second being the default") HOW LONG A FLIGHT TAKES: Styles > Fly time
  // (theme.flyTime). The glide within a file takes the same ("constrain the entire time to what a parent-child transition takes").
  const flySec = () => Math.max(0.5, Math.min(2, +(ed.theme && ed.theme.flyTime) || 1));
  let lastStack = null, pitTimer = 0, pitRun = 0, pitFinal = null, noFly = false, move;      // (v255-pre5: the stopped cog's calls at the stop before; the pit stops' timer - setDebugLine)
  // (v248-pre8; Chip, 12 Dec 2026: "Sometimes, it may be good to turn this effect off, and instead just show the next
  // editor window and line. Can you put a checkbox that says Fly ... that initially defaults to checked") THE FLY BOX,
  // beside the step buttons: ticked from the start, and it keeps what it was last set to.
  const flyBox = document.getElementById('vp2-fly');
  if (flyBox) { try { if (localStorage.getItem('spin2.fly') === '0') flyBox.checked = false; } catch {}
    flyBox.addEventListener('change', () => { try { localStorage.setItem('spin2.fly', flyBox.checked ? '1' : '0'); } catch {} if (!flyBox.checked && flyEl) { flyEl.remove(); flyEl = null; } }); }
  // (v259-pre16; Chip: "Is there no Fly checkbox for real P1 debugging?") the same box in the real P1 debugger's bar: one setting, two places
  { const b = document.getElementById('p1d-fly'); if (b && flyBox) { b.checked = flyBox.checked; b.addEventListener('change', () => { if (flyBox.checked !== b.checked) flyBox.click(); }); flyBox.addEventListener('change', () => { b.checked = flyBox.checked; }); } }
  // the middle of a line in the editor's view, in CSS pixels from the canvas's top (null: no such line)
  // (v259-pre11: a line's height WITHOUT the room of Solve's working line under it - the flying name's picture was as tall as both, and pressed into the
  // height of the line it came to its letters lay a quarter of a character too high)
  const roomOf = i => (ed._rooms && ed._rooms.get(i)) || 0;
  const flyMid = line => line == null || !ed.tops || ed.tops[line + 1] == null ? null : (ed.tops[line] + ed.tops[line + 1] - roomOf(line)) / 2 - ed.scroller.scrollTop;
  function flyFrom(d) {
    const off = !!flyBox && !flyBox.checked;      // (v248-pre8: the Fly box beside the step buttons; it remembers itself in localStorage spin2.fly)
    const cv = ed.canvas;
    const at = flyPath.indexOf(d), back = at >= 0;
    if (back) flyPath.length = at + 1; else { if (!flyPath.length && active) flyPath.push(active); flyPath.push(d); if (flyPath.length > 64) flyPath = flyPath.slice(-32); }
    if (off || !cv || !cv.width || !cv.animate || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return null;
    // (v248-pre2, his words: "Don't involve the line-number bar. That can stay put, but get new numbering after things
    // transition." Going into a child object: "the foreground text (parent) goes from opaque to completely translucent as
    // it expands to 2x. At the same time, the background text (child) goes from completely translucent to opaque as it
    // expands from 1/2x to 1x, replacing the parent text. The line number bar is blank during the transition, but
    // refilled once the new code settles." Coming back is the same run backwards: the child shrinks to 1/2x and
    // fades, the parent comes from 2x to 1x.)
    // A picture of the text alone, right of the line-number bar; and the bar alone, with nothing in it (its left edge's
    // colour drawn across, its last two pixels - the edge line - as they are).
    const text = gw => { const k = cv.width / (cv.getBoundingClientRect().width || 1), x = Math.round(gw * k), c = document.createElement('canvas'); c.width = Math.max(1, cv.width - x); c.height = cv.height; c.getContext('2d').drawImage(cv, x, 0, c.width, c.height, 0, 0, c.width, c.height); return c; };
    const bar = gw => { const k = cv.width / (cv.getBoundingClientRect().width || 1), w = Math.max(3, Math.round(gw * k)), c = document.createElement('canvas'); c.width = w; c.height = cv.height; const g = c.getContext('2d'); g.drawImage(cv, 1, 0, 1, cv.height, 0, 0, w, cv.height); g.drawImage(cv, w - 2, 0, 2, cv.height, w - 2, 0, 2, cv.height); return c; };
    const r = cv.getBoundingClientRect(); if (r.width < 50 || r.height < 50) return null;
    // (v248-pre3, his words: "The parent text expands from 1X to 8X, remaining left-justified and vertically justified
    // where the active line is, going from 100% to 0% opacity, while, at the same time, the child text goes from 1/8X to
    // 1X, remaining left-justified and vertically justified where the new active line will be, going from 0% to 100%
    // opacity. So, the two transitions completely overlap in time.") Each picture grows or shrinks about its own
    // point: the text's left edge, at the height of its active line. The line we leave has usually been cleared
    // already when the chip ran on (flyY has where it was).
    const yWas = flyMid(ed.debugLine) ?? flyY ?? cv.getBoundingClientRect().height / 2;
    const was = text(ed.gutterW || 0);
    const leaving = active;        // (the file we leave)
    const pathBack = back;
    // (the debugger gave the calls: what this flight is, and its name's box on the page we leave - the call's word, or the declaration's)
    const mv = move; let pre = null;
    try { if (mv && mv.kind === 'call' && leaving && matches(leaving, mv.callFile) && matches(d, mv.declFile)) { const dn = declAt(d.buf.lines, mv.declLine), w = dn && wordAt(mv.callLine, dn.name); if (w) pre = { name: dn.name, rect: w }; }
      else if (mv && mv.kind === 'ret' && leaving && matches(leaving, mv.declFile) && matches(d, mv.callFile)) { const dn = declAt(ed.buf.lines, mv.declLine); if (dn) pre = { name: dn.name, rect: pipeBox(mv.declLine, dn.a, dn.b) }; } } catch { pre = null; }
    return () => {
      if (ed.draw) ed.draw();
      // which way, and whose name: what the debugger's calls say (`move`). A stop with no calls (a PASM cog) or a move that is neither a call nor a return carries no name
      let how = null;
      if (mv !== undefined) { try { if (pre && mv.kind === 'call') { const dn = declAt(ed.buf.lines, mv.declLine); if (dn && dn.name === pre.name) how = { back: false, name: pre.name, P: pre.rect, C: pipeBox(mv.declLine, dn.a, dn.b) }; }
          else if (pre && mv.kind === 'ret') { const w = wordAt(mv.callLine, pre.name); if (w) how = { back: true, name: pre.name, P: w, C: pre.rect }; } } catch { how = null; }
        if (!how && mv.kind !== 'none') how = { back: mv.kind === 'ret', name: null, P: null, C: null }; }
      const back = how ? how.back : pathBack;
      window.__flew = { name: how ? how.name : null, back, exact: mv !== undefined, P: how && how.P, C: how && how.C };      // (for the tests: whose name this flight carries, and which way)
      if (how && how.back !== pathBack) flyPath = how.back || !leaving ? [d] : [leaving, d];      // (the path was wrong: it begins again from what is known)
      const gw = ed.gutterW || 0, now = text(gw), blank = bar(gw); let bg = '#000'; try { const p = now.getContext('2d').getImageData(now.width - 3, now.height - 3, 1, 1).data; bg = `rgb(${p[0]},${p[1]},${p[2]})`; } catch {}
      if (flyEl) flyEl.remove();
      const all = flyEl = document.createElement('div'), box = document.createElement('div');
      all.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;overflow:hidden;pointer-events:none;z-index:40;contain:strict`;
      blank.style.cssText = `position:absolute;left:0;top:0;width:${gw}px;height:100%`;
      box.style.cssText = `position:absolute;left:${gw}px;top:0;right:0;height:100%;overflow:hidden;background:${bg}`;
      // (each picture keeps its own width: the bar may be a digit wider in one file than in the other)
      const yNow = flyMid(ed.debugLine) ?? r.height / 2;
      for (const [c, y] of [[was, yWas], [now, yNow]]) c.style.cssText = `position:absolute;right:0;top:0;width:${c.width / (cv.width / r.width)}px;height:100%;will-change:transform,opacity;transform-origin:0px ${y}px`;
      const T = { duration: Math.round(flySec() * 1000), easing: 'cubic-bezier(.4,0,.2,1)', fill: 'both' };
      const here = { transform: 'none', opacity: 1 }, big = { transform: 'scale(8)', opacity: 0 }, small = { transform: 'scale(0.125)', opacity: 0 };
      // (v255-pre5; Chip, 18 Dec 2026: "Let's change the opacity of the expanding parent code so that it stays opaque longer ... keep it at 100%
      // through the first 70% of expansion, then have it taper to 0% over the last 30%. Also, lets have the child code go from 0% to 100% in
      // the first 30% of the total move, then remain at 100% for the last 70% of the move.") THE TWO PAGES ARE BOTH WHOLE FROM 30% TO 70% of
      // the way (it was: one fading out as the other faded in, the whole way). The sizes go as they did (the middle keyframes stand on the
      // straight line between the ends). Coming back is the same run backwards: the parent comes in over the first 30%, the child goes
      // over the last 30%. For both to be SEEN while both are whole, the parent's page - the one in front, both ways - is laid on by its
      // letters: where it is lighter than what is under it on a dark theme, darker on a light one (its ground is the child's ground).
      const HOLD = 0.7, IN = 0.3, sc = (a, b, u) => 'scale(' + (a + (b - a) * u) + ')';
      const parIn = [here, { transform: sc(1, 8, HOLD), opacity: 1, offset: HOLD }, big], kidIn = [small, { transform: sc(0.125, 1, IN), opacity: 1, offset: IN }, here];
      const parBack = [big, { transform: sc(8, 1, 1 - HOLD), opacity: 1, offset: 1 - HOLD }, here], kidBack = [here, { transform: sc(1, 0.125, 1 - IN), opacity: 1, offset: 1 - IN }, small];
      { let dark = true; try { const m = /rgb\((\d+),(\d+),(\d+)\)/.exec(bg); if (m) dark = 0.299 * m[1] + 0.587 * m[2] + 0.114 * m[3] < 128; } catch {} (back ? now : was).style.mixBlendMode = dark ? 'lighten' : 'darken'; }
      if (back) { box.append(was, now); was.animate(kidBack, T); now.animate(parBack, T); }      // (v248-pre7, back to front both ways: coming back, the child shrinking away is drawn first and the parent coming down from 8x over it - until pre6 the far one was in front)
      else { box.append(now, was); now.animate(kidIn, T); was.animate(parIn, T); }             // (going in: the parent in front grows to 2x and clears, the child behind grows from 1/2x to 1x)
      all.append(blank, box); document.body.appendChild(all); let trailing = false;
      // THE NAME between where the parent calls the method and where the child declares it (nameTrail)
      { const k = cv.width / r.width, name = how && how.name, P = how && how.P, C = how && how.C;
        if (P && C) {
          const pc = document.createElement('canvas'); pc.width = Math.round(r.width * k); pc.height = Math.round(r.height * k); pc.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%';
          all.append(pc);
          const an = box.lastChild.getAnimations()[0], leftOf = c => r.width - c.width / k;
          // each end rides its own picture: the parent's about (its text's left edge, its line), the child's likewise
          const oP = back ? [leftOf(now), yNow] : [leftOf(was), yWas], oC = back ? [leftOf(was), yWas] : [leftOf(now), yNow];
          // (17 Dec 2026, v254-pre17; Chip: "Can we make the flying-into-object animation work a little differently, so that it behaves
          // more like the new glide?") THE NAME AS IN THE GLIDE (nameTrail), in place of the name drawn out into the depth: it
          // leaves the call in the parent's page, lifts to x8 at the middle of the text's width half way, and lands on the
          // declaration in the child's page, whole all the way, its trail back to where it came from - and the other way on
          // a return. The two pages cross as they did (the parent x1 -> x8 and clearing, the child x1/8 -> x1); the name's
          // place "on the page" at a time is its share of the way between where the parent's page had the call THEN and
          // where the child's page had the declaration THEN - so the trail is the way the name has really come across the
          // screen, back to where it stood in the text before the flight (tried first: the two pages as they are NOW, by
          // which the origin flew off the edge with the parent's page at x8 and the trail was a wedge after it). `ease` is
          // the pages' own easing (T.easing), worked out here for any time.
          const sprite = pipeSprite(P, C), layer = document.createElement('canvas'); layer.width = pc.width; layer.height = pc.height;
          const gwN = leftOf(now), midX = gwN + (r.width - gwN - (ed.mmWidth || 0)) / 2, ss = v => v * v * v * (v * (v * 6 - 15) + 10);
          const ease = x => { let u = x; for (let n = 0; n < 8; n++) { const X = 3 * u * (1 - u) * (1 - u) * 0.4 + 3 * u * u * (1 - u) * 0.2 + u * u * u, dX = 3 * (1 - u) * (1 - u) * 0.4 + 6 * u * (1 - u) * (0.2 - 0.4) + 3 * u * u * (1 - 0.2); u -= (X - x) / Math.max(1e-6, dX); u = Math.max(0, Math.min(1, u)); } return 3 * u * u * (1 - u) + u * u * u; };
          const end = (R, o, s_) => ({ cx: o[0] + (R.x + R.w / 2 - o[0]) * s_, cy: o[1] + (R.y + R.h / 2 - o[1]) * s_, s: s_ }), RA = back ? C : P, RB = back ? P : C;
          // (v255-pre5; Chip, 18 Dec 2026: "When going into a child object, the method name gets immediately disoriented because the parent
          // code is growing quickly. Can you make the method trail track from the expanding parent code, instead of the parent code's
          // starting position?") THE TRAIL'S ENDS RIDE THEIR PAGES AS THEY ARE NOW: a place on the way is its share of the way between
          // where the parent's page has the call NOW and where the child's page has the declaration NOW (tNow: this frame's time) - so
          // the trail stays tied to the call in the growing parent. (It was each place where the pages had it THEN, which left the
          // trail's foot where the call had stood before the flight. The foot going off the edge with the parent, the reason for
          // that then, is no matter now: the trail has let go of its origin by half time.)
          let tNow = 0;
          const onPage = tau => { const v = Math.max(0, Math.min(1, tau)), e = ease(Math.max(0, Math.min(1, tNow))), w = ss(v), Pn = end(P, oP, back ? 8 - 7 * e : 1 + 7 * e), Cn = end(C, oC, back ? 1 - 0.875 * e : 0.125 + 0.875 * e), A = back ? Cn : Pn, B = back ? Pn : Cn;
            return { cx: A.cx + (B.cx - A.cx) * w, cy: A.cy + (B.cy - A.cy) * w, s: A.s + (B.s - A.s) * w, w0: RA.w + (RB.w - RA.w) * w, h0: RA.h + (RB.h - RA.h) * w, mix: back ? w : 1 - w }; };
          let tEnd = null; trailing = true;
          const draw = () => {
            if (flyEl !== all) return;
            const e = an && an.effect ? an.effect.getComputedTiming().progress : null;
            if (e != null) { let t = Math.max(0, Math.min(1, (an.currentTime || 0) / T.duration));
              // (v255-pre5) after the landing the trail closes up for half the time again, over the editor itself (the two pictures and the bar's cover put away)
              if (t >= 1) { if (tEnd === null) { tEnd = glideClock(); box.style.display = 'none'; blank.style.display = 'none'; } t = 1 + (glideClock() - tEnd) / T.duration; if (t >= TRAIL_END) { if (flyEl === all) flyEl = null; all.remove(); return; } }
              const g = pc.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, pc.width, pc.height);
              tNow = t; nameTrail(g, layer, k, t, sprite, onPage, r.width, r.height, midX, back ? -1 : 1); }
            requestAnimationFrame(draw);
          };
          draw();
        } }
      if (!window.__flyClock && !trailing) setTimeout(() => { if (flyEl === all) flyEl = null; all.remove(); }, T.duration + 40);      // (with a name the trail's own loop takes it away, half the time later)
      else if (!window.__flyClock) setTimeout(() => { if (flyEl === all) flyEl = null; all.remove(); }, T.duration * TRAIL_END + 400);      // (a film holds the clock and takes the overlay away itself)
    };
  }
  // (17 Dec 2026; Chip: "For the parent-child fly-through, Can we make a 3D rectangular pipe that connects the method names
  // between the parent and child, to show that they are the same? The pipe would be like a 3D rectangle whose near and far
  // sides encompass the child method names where they appear in both the parent and the child. The pipe should go from 0%
  // opacity at the start of the fly-though to 50% at the mid-point to 0% at the completion of the fly-through. The color
  // should relate to the method color pattern, respecting whatever type of transition was established in Styles.")
  // (the name's own place on the screen: its letters' run and its line, top to bottom; `base` = the baseline under the line's top,
  // `px` = the letters' size, `text` as it is written there)
  const pipeBox = (i, a, b) => { const x0 = (ed.gutterW || 0) + ed.padLeft - ed.scroller.scrollLeft, xs = ed.layout(i).xs, top = ed.tops[i] - ed.scroller.scrollTop, h = ed.tops[i + 1] - ed.tops[i] - roomOf(i);
    const tok = ed.lex[i] && ed.lex[i].tokens.find(t => t.s <= a && a < t.e), st = (tok && ed.style(ed.kindOf(tok))) || ed.style('methodDecl') || {};      // (the name's own style THERE: a call in the parent, the declaration in the child)
    return { x: x0 + xs[a], y: top, w: xs[b] - xs[a], h, base: ed._baseline(i) - ed.tops[i], px: ed.fontSize * (ed.lex[i] ? ed.lex[i].scale || 1 : 1), text: ed.buf.lines[i].slice(a, b), st: { fill: st.fill || st.color || '#4aeaff', sweep: st.sweep, weight: st.weight } }; };
  // (v255-pre5; Chip, 18 Dec 2026, 02:04: "There is only one right answer and that is what we must go on. There is no guessing in this
  // process. Maybe we need to maintain a stack of object-method / local-method calls and returns so we never have to guess.") WHERE THE
  // DEBUGGER GIVES THE CALLS (setDebugLine's stack: the chip's own, read at each stop - it cannot be out of step, as a count kept of
  // the steps watched can) NOTHING IS READ FROM THE TEXT TO DECIDE. `move` is what this stop is, from the stop before:
  //   { kind: 'call' | 'ret', callFile, callLine (the line the call is made from), declFile, declLine (where the method is declared) }
  //   { kind: 'none' }   neither (a step within a method, another cog's stop, a first stop): no name flies
  //   undefined          the debugger gave no calls (a PASM cog; the real P2, which has no debugger yet): no name flies
  // The name is the one on declLine; it flies between that name there and the same name on callLine. Not found there: no name.
  const declAt = (lines, line) => { const m = /^(\s*(?:PUB|PRI)\s+)([A-Za-z_]\w*)/i.exec((lines && lines[line]) || ''); return m ? { name: m[2].toLowerCase(), a: m[1].length, b: m[1].length + m[2].length } : null; };
  const wordAt = (line, name) => { try { const code = (ed.buf.lines[line] || '').replace(/'.*$/, ''), re = /[A-Za-z_]\w*/g; let m, hit = null; while ((m = re.exec(code))) if (m[0].toLowerCase() === name && (!hit || (code[m.index - 1] === '.' && !hit.dot))) hit = { a: m.index, b: m.index + m[0].length, dot: code[m.index - 1] === '.' }; return hit ? pipeBox(line, hit.a, hit.b) : null; } catch { return null; } };
  // (17 Dec 2026, of the film of the rectangular pipe: "Would it be possible to just extrude the method name, instead of making a
  // rectangle?") THE NAME ITSELF IS THE PIPE: its letters drawn out from where the parent has them (near, large) to where the
  // child has them (far, small). At `e` of the flight (0..1, eased as the pictures are) each end is where its picture has the
  // name now (sP, sC: the pictures' sizes). The letters are painted once (pipeSprite) and laid down slice upon slice from the
  // far end to the near one, a pixel or less apart - the walls in the dark of the colours, lighter toward us, and the near
  // face in the colours themselves - into a layer of their own, which then goes on at its opacity: 0 at the start, 50% half
  // way, 0 at the end. (ALL OF THAT WAS REPLACED: the name now travels as in the glide - nameTrail. COLOUR: see pipeSprite.)
  // (17 Dec 2026, his: "there may be different color schemes from the child name in the parent object to the child name in the
  // child object. Can you make the color scheme transition along the Z-path where the deepest Z is purely the child's method
  // color scheme and the higher Z is purely the parent's child-method color scheme, with gamma-corrected color transition
  // spread linearly between near and far?") The letters are painted twice - in the name's style where the CHILD declares it
  // and in its style where the PARENT calls it, each laid as its style says - and LEVELS + 1 pictures are made between the two,
  // each pixel mixed IN LINEAR LIGHT (the sRGB curve taken off, mixed, put back), the walls shaded on top of that (0.55 at the
  // far end to 0.8 near us; the near face is the parent's colours as they are). A slice takes the two pictures next to its
  // depth, the nearer one over the farther at the share between them.
  const PIPE_LEVELS = 16;
  function pipeSprite(P, C) {      // (painted at 8x: the name is seen at x8)
    const Z = 8, W = Math.max(2, Math.ceil(P.w * Z)), H = Math.max(2, Math.ceil(P.h * Z)), px = P.px * Z, by = P.base * Z, T = ed.theme || {};
    const paint = st => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }), fill = Array.isArray(st.fill) ? st.fill : [st.fill];
      const y0 = by - (T.gradientTop ?? 0.74) * px, y1 = by + (T.gradientBottom ?? 0.04) * px, gr = st.sweep === 'diag' ? g.createLinearGradient(0, y0, W, y1) : st.sweep ? g.createLinearGradient(0, 0, W, 0) : g.createLinearGradient(0, y0, 0, y1);
      fill.forEach((col, n) => { const [cc, at] = String(col).split('@'), q = ed.constructor.rgb(cc); gr.addColorStop(at !== undefined ? +at : fill.length === 1 ? 0 : n / (fill.length - 1), `rgb(${q.slice(0, 3).map(Math.round).join(',')})`); });
      g.font = `${P.st.weight || 700} ${px}px Spin2Mono, monospace`; g.textBaseline = 'alphabetic'; g.fillStyle = gr;      // (the letters' shape is the parent's for both: only the colours differ)
      const cell = W / Math.max(1, P.text.length); for (let n = 0; n < P.text.length; n++) g.fillText(P.text[n], n * cell, by);      // (a letter to a cell, as the editor sets them)
      return g.getImageData(0, 0, W, H); };
    const kid = paint(C.st).data, par = paint(P.st), pd = par.data;
    const lin = new Float32Array(256), toS = new Uint8Array(4097), back = v => toS[Math.round(v * 4096)];      // (the way back by a table: millions of pixels)
    for (let n = 0; n <= 4096; n++) { const v = n / 4096; toS[n] = Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)); }
    for (let v = 0; v < 256; v++) { const c = v / 255; lin[v] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
    const mk = (u, shade) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), im = g.createImageData(W, H), d = im.data;
      for (let q = 0; q < d.length; q += 4) { const a = pd[q + 3]; if (!a) continue; d[q + 3] = a;
        for (let z = 0; z < 3; z++) d[q + z] = back(Math.min(1, (lin[kid[q + z]] + (lin[pd[q + z]] - lin[kid[q + z]]) * u) * shade)); }
      g.putImageData(im, 0, 0); return c; };
    const faces = []; for (let n = 0; n <= PIPE_LEVELS; n++) faces.push(mk(n / PIPE_LEVELS, 1));      // (at every share between the two schemes: its face as it is)
    return { faces };
  }
  // THE NAME AND ITS TRAIL, for the glide within a file and (v254-pre17) for the flight between files. His words, 17 Dec 2026, as
  // the glide's was made: "make the method name lift off the screen to 4x size at the half-way point, following a bell-curve
  // pattern for 1x to 4x to 1x" - then 8x; "a trail of method-name images that start at 70% opacity behind the method name and
  // decrease to 0% at the point of origin ... The colors used should be proportional to where the method name is between the
  // endpoints"; "It needs to be fluid looking."; "The method name should be 100% opacity at all times. The path to the middle
  // of the screen and back should be smooth with no abrupt changes in direction."; "center justified horizontally".
  // onPage(tau) says where the name is ON THE PAGE at `tau` of the time, as the page is NOW: { cx, cy its middle, s the page's
  // size there, w0 h0 the name's own size at x1, mix 1 = the call's colours .. 0 = the declaration's }. From there the name
  // is LIFTED by a bell over the time: ACROSS toward `midX` (the middle of the text's width), its size from the page's to x8
  // (or what the width lets a long name be); UP AND DOWN it stays at the page's height but for a small swing (one sine over
  // the time: nothing at the start, the middle and the end - so that out and back are not one line run twice), first toward
  // `sgn`. The name is at tau = t, whole, over a soft dark edge. THE TRAIL is one stream: an image every 0.8 of a pixel along
  // the way come (measured at 160 places), opacity nothing at the origin .. 70% at the name, each in its own place's
  // colours, cut out of the layer before it is laid (the nearer hides the farther: they do not add up); it goes out over
  // the last 15% of the time (mine), so that it is not there one frame and gone the next.
  const TRAIL_END = 1.5;      // (the name's trail outlasts the flight by half its time: nameTrail)
  // (v269-pre5) how thin the trail is drawn on this machine: q = 1 every picture the name's size asks for ... 10 a tenth of them (nameTrail, below)
  const TRAIL = { q: 1, n: 0, ms: 0, gap: 0, at: 0, slow: 0, quick: 0, fixed: 0, keep() { try { localStorage.setItem('spin2.trailQ', this.q.toFixed(2)); } catch (e) {} } };
  try { const v = parseFloat(localStorage.getItem('spin2.trailQ')); if (v >= 1 && v <= 10) TRAIL.q = v; } catch (e) {}
  if (typeof window !== 'undefined') window.spin2trail = TRAIL;      // (for the checks, and for a look at what a machine settled on: spin2trail.q, .n pictures in the last frame, .ms)
  function nameTrail(g, layer, k, t, S, onPage, vw, vh, midX, sgn) {
    const T0 = performance.now();
    const bell = v => Math.exp(-((v - 0.5) * (v - 0.5)) / (2 * 0.18 * 0.18)), b0 = bell(0), lift = v => Math.max(0, (bell(v) - b0) / (1 - b0));
    const place = tau => { const q = onPage(tau), la = lift(tau), peak = Math.max(1, Math.min(8, (vw - 16) / Math.max(1, q.w0))), sz = q.s + (peak - q.s) * la;
      const cx = q.cx + (midX - q.cx) * la, cy = q.cy + Math.min(0.1 * vh, 3 * q.h0) * Math.sin(2 * Math.PI * tau) * sgn;
      return { x: cx - q.w0 * sz / 2, y: cy - q.h0 * sz / 2, w: q.w0 * sz, h: q.h0 * sz, z: sz, m: Math.round(Math.max(0, Math.min(1, q.mix)) * PIPE_LEVELS) }; };
    // (v255-pre5; Chip, 17 Dec 2026, 23:40: "I'd like the illuminated trail to begin strongly (70% opacity) from the method call point and
    // then fade to 0% at the point of origination at the half-way point. When the name lands in the actual method declaration, the
    // trail needs to still be full strength at the declaration method name, but 0% at the half-way point. Then, the trail needs to
    // catch up to the destination point, where it is finally at 0%") THE TRAIL IN THREE PARTS, t now running to 1.5 (TRAIL_END):
    //   0 .. 0.5   it reaches from the origin to the name, 70% at the name; at the origin it begins at 70% too and falls to 0 by half time;
    //   0.5 .. 1   its 0% end leaves the origin and follows the name, half the time behind: as the name lands it is where the name was at half time;
    //   1 .. 1.5   the name has landed; the 0% end comes on at the same rate and reaches the name - the trail is gone.
    // (It was: 0% at the origin and 70% at the name all the way, the whole of it fading out in the last 15% of the flight.)
    const tAll = Math.max(0, Math.min(TRAIL_END, t)), zero = Math.max(0, tAll - 0.5), a0 = 0.7 * Math.max(0, 1 - tAll / 0.5); t = Math.min(1, tAll);
    const Lc = layer.getContext('2d'); Lc.setTransform(1, 0, 0, 1, 0, 0); Lc.clearRect(0, 0, layer.width, layer.height); Lc.setTransform(k, 0, 0, k, 0, 0); Lc.imageSmoothingQuality = 'high';
    const lay = (tau, a) => { const R = place(tau), img = S.faces[R.m]; Lc.globalCompositeOperation = 'destination-out'; Lc.globalAlpha = 1; Lc.drawImage(img, R.x, R.y, R.w, R.h); Lc.globalCompositeOperation = 'source-over'; Lc.globalAlpha = a; Lc.drawImage(img, R.x, R.y, R.w, R.h); };
    // (v269-pre5; Chip, 31 Dec 2026: "On some machines, it seems that the computer is really slowed by having to draw all these images for the launch
    // and land animation. I am talking about the illuminated trail, only ... Is there a way to scale the density of trail images, so that slow
    // machines don't bog down and stall the user?") THE TRAIL IS AS DENSE AS IT NEEDS TO BE AND AS THE MACHINE CAN DRAW. It was one picture of the
    // name every 0.8 px of the way, up to 900 of them - each drawn twice - at EVERY frame, whatever the name's size there and however long the frame
    // took. Now the step between two pictures is
    //   (1) BY THE NAME'S SIZE WHERE IT IS: 0.8 px where the name is its own size, and in proportion where it is drawn larger (x0.6 of its
    //       magnification: at x8 a letter's stroke is some 10 px thick, and a picture every 4 px sweeps as smooth a trail as one every 0.8) -
    //       on every machine, with nothing to see of it; and
    //   (2) BY WHAT THE MACHINE MANAGES (TRAIL.q, 1 .. 10): each frame's trail is timed, and so is the time from frame to frame; when the trail
    //       costs more than 4 ms of a frame (or a quarter of a frame that took longer than 28 ms), twice running, the step grows by a third -
    //       down to a tenth of the pictures - and it comes back a tenth at a time while the trail costs under 2 ms. The figure is kept for the next flight and
    //       the next visit (spin2.trailQ), so a slow machine does not have to find it again. A film or a test that holds the clock gets q = 1.
    { const M = 160, pts = [], cum = [0], zs = []; for (let n = 0; n <= M; n++) { const R = place(zero + (t - zero) * n / M); pts.push([R.x + R.w / 2, R.y + R.h / 2]); zs.push(R.z); if (n) cum.push(cum[n - 1] + Math.hypot(pts[n][0] - pts[n - 1][0], pts[n][1] - pts[n - 1][1])); }
      const len = cum[M], Q = TRAIL.fixed || (window.__flyClock ? 1 : TRAIL.q), base = 0.8 / k; let j = 0, d = 0, n = 0;
      if (len > 0.5) for (;;) { while (j < M - 1 && cum[j + 1] < d) j++; const f = (d - cum[j]) / Math.max(1e-6, cum[j + 1] - cum[j]), z = zs[j] + (zs[j + 1] - zs[j]) * Math.max(0, Math.min(1, f));
        d += base * Math.max(1, 0.6 * z) * Q; if (d >= len || ++n > 900) break;
        while (j < M - 1 && cum[j + 1] < d) j++; lay(zero + (t - zero) * (j + (d - cum[j]) / Math.max(1e-6, cum[j + 1] - cum[j])) / M, a0 + (0.7 - a0) * d / len); }
      TRAIL.n = n; }
    Lc.shadowColor = 'rgba(0,0,0,0.9)'; Lc.shadowBlur = 5 * k; lay(t, 1); Lc.shadowColor = 'transparent'; Lc.shadowBlur = 0; Lc.globalAlpha = 1; Lc.globalCompositeOperation = 'source-over';
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.drawImage(layer, 0, 0);
    // the machine's pace (2): this frame's trail in ms, and the time since the last frame of the same flight
    // (the trail's OWN time decides: a frame can be slow for the flight's other work - the two pages growing and shrinking - and thinning the trail
    // would not mend that. The time between frames only adds to it where the trail is a fair share of the frame.)
    { const now = performance.now(), own = now - T0, gap = TRAIL.at && now - TRAIL.at < 250 ? now - TRAIL.at : 0; TRAIL.at = now; TRAIL.ms = own; TRAIL.gap = gap; TRAIL.most = Math.max(TRAIL.most || 0, own); }
    if (!window.__flyClock && !TRAIL.fixed) { const own = TRAIL.ms, gap = TRAIL.gap;
      if (own > 4 || (gap > 28 && own > gap / 4)) TRAIL.slow++; else TRAIL.slow = 0; if (own < 2) TRAIL.quick++; else TRAIL.quick = 0;
      if (TRAIL.slow >= 2 && TRAIL.q < 10) { TRAIL.q = Math.min(10, TRAIL.q * 1.33); TRAIL.slow = 0; TRAIL.keep(); }      // (two slow frames running: not one hiccup)
      else if (TRAIL.quick >= 12 && TRAIL.q > 1) { TRAIL.q = Math.max(1, TRAIL.q / 1.1); TRAIL.quick = 0; TRAIL.keep(); } }
  }
  // (v248-pre9; Chip, 12 Dec 2026: "When a method is called within the same object, we need to start zooming out and
  // accelerate scrolling towards the called method, both zooming in and decelerating as we arrive. This way, there is
  // never any magical jumping around. They can always see the flow relationship ... Nearby methods may need little
  // zooming, while distant methods will need more. It should be a smooth arc of motion and zooming, nothing abrupt.")
  // A STEP TO A LINE OUT OF VIEW IN THE SAME FILE IS A GLIDE: the text draws back, travels to the place and comes in
  // again - one motion, no jump. It happens whenever the debugger's line makes the editor scroll by more than a few
  // lines (a call, a return, a far jump), under the Fly box like the flight between files.
  // THE MOTION PLAN, from the distance D between the old line and the new one (in the text's own pixels):
  //   how far out and the path - see the plan's own comment below (v248-pre13): one arc, not a scale laid over a travel;
  //   how long     - what a flight between files takes (Styles > Fly time; 1 s at first), whatever the distance;
  // WHAT IS DRAWN: the stretch of the file between the two views is drawn once into a strip (the editor draws each
  // screenful, at a size that keeps the strip under 6,000 pixels tall), and each frame is one picture of that strip
  // placed by the plan; the two ends are the editor's own sharp pictures, faded over the strip for the first and last
  // sixth. The line-number bar is blank meanwhile, as in the flight.
  const glideClock = () => (window.__flyClock ? window.__flyClock() : performance.now());      // (a film or a test may hold the clock)
  function glideFrom() {
    const cv = ed.canvas, sc = ed.scroller;
    if (!flyBox || !flyBox.checked || !cv || !cv.width || !sc || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return null;
    const r = cv.getBoundingClientRect(); if (r.width < 50 || r.height < 50) return null;
    const k = cv.width / r.width, sA = sc.scrollTop, yA = flyMid(ed.debugLine) ?? flyY ?? r.height / 2, gwA = ed.gutterW || 0;
    const grab = () => { const gw = ed.gutterW || 0, x = Math.round(gw * k), w = Math.max(1, cv.width - x - Math.round((ed.mmWidth || 0) * k)), c = document.createElement('canvas'); c.width = w; c.height = cv.height; c.getContext('2d').drawImage(cv, x, 0, w, cv.height, 0, 0, w, cv.height); return c; };
    const first = grab();
    // (17 Dec 2026; Chip: "When gliding from one method to another within an object, can you give similar treatment to the calling
    // method name (like the parent in the flying animation) and the method being called (like the child in the flying
    // animation)?") THE NAME DRAWN OUT IN A GLIDE: from the name on the line that calls (the near end, in a call's colours) to
    // the name where PUB / PRI declares it (the far end, in a declaration's) - both lie in the one picture, so it is a band of
    // the letters across the text, not a depth; opacity and the colours' change along it as in the flight. COMING BACK it is
    // the same band, though the step lands on the line after the call.
    // (THE BAND WAS THERE FOR ONE BUILD, v254-pre11: the name now lifts and travels - see the frame, below.)
    const inFile = (R, s) => R && { ...R, x: R.x - gwA, y: R.y + s };      // the screen -> the file: from the text's left edge, down from the file's top
    return () => {
      const sB = sc.scrollTop, lineH = (ed.tops && ed.tops[1]) || 20;
      if ((ed.gutterW || 0) !== gwA) return;
      // (v255-pre5; Chip, 17 Dec 2026: "I would like it to always glide, since it will then always show the method name and the from
      // and to.") A CALL AND A RETURN ALWAYS GLIDE - also when the line they go to is in view already and nothing scrolls (it was:
      // only when the editor scrolled by three lines or more, so a call to a method a few lines off showed no name). A step that
      // is neither and stays in view is still only the line moving. With nothing scrolling, whether a step IS a call or a return
      // is asked strictly (near, below): the line left names the method and the line come to is its first; or the line left is
      // in the method last gone into and the line come to is at that call, in the method that made it.
      const far = Math.abs(sB - sA) >= 3 * lineH;
      if (ed.draw) ed.draw();
      let ext = null; const mv = move;
      if (mv !== undefined) { try { if (mv.kind !== 'none' && active && matches(active, mv.callFile) && matches(active, mv.declFile)) { const dn = declAt(ed.buf.lines, mv.declLine), w = dn && wordAt(mv.callLine, dn.name);
          if (w) ext = { P: inFile(w, sB), C: inFile(pipeBox(mv.declLine, dn.a, dn.b), sB), back: mv.kind === 'ret' }; } } catch { ext = null; } }
      if (!far && !ext) return;
      const viewH = r.height, gw = gwA, last = grab(), yB = flyMid(ed.debugLine) ?? viewH / 2;
      const fA = sA + yA, fB = sB + yB, D = Math.abs(fB - fA), textW = last.width / k;
      // (v248-pre13) THE PATH IS ONE ARC. He, of pre11/12: "We need to reshape the zooming and scrolling. It looks boxy
      // now. It needs to look like an S-curve." It was a scale going down and up (sin^2) laid over a travel
      // (smootherstep): the text shrank, then crossed, then grew - three moves with corners between. Now the place and
      // the scale come from ONE curve, the smooth zoom-and-pan path of van Wijk and Nuij (2003): along it what is seen
      // moves at an even rate, the drawing back and the travel melting into each other, and the whole is run along a
      // smootherstep, so it leaves and arrives at rest. rho sets how readily it draws back for a distance: the scale at
      // the middle is 1 / sqrt(1 + rho^4 D^2 / (4 screen^2)) - with rho^2 = 2, 0.71x for one screen, 0.2x for five - and
      // for a way so long that this would be under 0.1x, rho is taken smaller so that 0.1x is the least.
      // (v248-pre16) BOTH CURVES RUN THE WHOLE TIME. He, of pre13-15: "The zooming and scrolling feel rectilinear. Is this
      // really an S-curve?" Measured, it was not: on that path the scale fell at an even rate, turned sharply at the
      // middle and rose again (a tent), and nine tenths of the travel was in the middle fifth of the time - shrink,
      // dash, grow. Now: the scale is a smooth hump (log scale along sin^2: at rest at the start, the middle and the
      // end), and the travel is laid so that what is SEEN to pass swells and dies along one sine - the travel in the
      // file at each moment is that sine over the scale, summed. So the place is an S over the whole time, and the
      // text never passes faster for being large. The least scale is as before (0.71x for one screen, 0.2x for five, never under 0.1x).
      const W0 = viewH, rr = Math.min(2, 2 * W0 * Math.sqrt(1 / 0.01 - 1) / Math.max(1, D));
      const b0 = rr * D / (2 * W0), ch0 = Math.sqrt(b0 * b0 + 1), L = Math.log(ch0), NU = 240, U = new Float64Array(NU + 1);
      for (let i = 0; i < NU; i++) { const tm = (i + 0.5) / NU, sn = Math.sin(Math.PI * tm); U[i + 1] = U[i] + sn * Math.exp(L * sn * sn); }
      for (let i = 1; i <= NU; i++) U[i] /= U[NU];
      const sMin = 1 / ch0, dur = Math.round(flySec() * 1000);      // (his word, the same night: "constrain the entire time to what a parent-child transition takes" - whatever the distance)
      // the strip: the file from the upper view's top to the lower view's bottom
      const T0 = Math.min(sA, sB), H = Math.max(sA, sB) + viewH - T0, q = Math.min(1, 6000 / (H * k)), tiles = Math.ceil(H / viewH);
      const strip = document.createElement('canvas'); strip.width = Math.max(1, Math.round(last.width * q)); strip.height = Math.max(1, Math.round(H * k * q));
      const sg = strip.getContext('2d'); let bg = '#000'; try { const p = last.getContext('2d').getImageData(last.width - 3, last.height - 3, 1, 1).data; bg = `rgb(${p[0]},${p[1]},${p[2]})`; } catch {}
      sg.fillStyle = bg; sg.fillRect(0, 0, strip.width, strip.height); sg.imageSmoothingQuality = 'high';
      // (at most 40 screenfuls are drawn - about a fifth of a second: of a longer way the middle, crossed at speed and small, is left plain)
      const x0 = Math.round(gw * k), put = top => { sc.scrollTop = top; ed.draw(); const at = sc.scrollTop; sg.drawImage(cv, x0, 0, last.width, cv.height, 0, (at - T0) * k * q, strip.width, cv.height * q); };
      for (let i = 0; i < tiles; i++) { if (tiles > 40 && i >= 20 && i < tiles - 20) continue; put(Math.min(T0 + i * viewH, T0 + H - viewH)); }
      sc.scrollTop = sB; ed.draw();
      try { if (ext) { ext.sprite = pipeSprite(ext.P, ext.C); ext.layer = document.createElement('canvas'); ext.layer.width = last.width; ext.layer.height = last.height; } } catch { ext = null; }
      if (flyEl) flyEl.remove();
      const all = flyEl = document.createElement('div'), blank = document.createElement('canvas'), view = document.createElement('canvas');
      all.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;overflow:hidden;pointer-events:none;z-index:40;contain:strict`;
      { const w = Math.max(3, x0); blank.width = w; blank.height = cv.height; const g = blank.getContext('2d'); g.drawImage(cv, 1, 0, 1, cv.height, 0, 0, w, cv.height); g.drawImage(cv, w - 2, 0, 2, cv.height, w - 2, 0, 2, cv.height); }
      blank.style.cssText = `position:absolute;left:0;top:0;width:${gw}px;height:100%`;
      view.width = last.width; view.height = last.height; view.style.cssText = `position:absolute;left:${gw}px;top:0;width:${textW}px;height:100%`;
      all.append(blank, view); all.dataset.glide = '1'; document.body.appendChild(all);
      const g = view.getContext('2d'); g.imageSmoothingQuality = 'high';
      const t0 = glideClock();
      const frame = () => {
        if (flyEl !== all) { if (ed.mmView) { ed.mmView = null; if (ed._drawMinimap) ed._drawMinimap(); } return; }
        const tT = Math.min(ext ? TRAIL_END : 1, (glideClock() - t0) / dur), t = Math.min(1, tT);
        // (v255-pre5) AFTER THE LANDING the trail still closes up for half the time again: the text is the editor's own by then - the
        // picture is cleared to nothing but the trail, the bar's cover is gone - and a scroll ends it.
        if (tT > 1) { if (sc.scrollTop !== sB) { if (flyEl === all) flyEl = null; all.remove(); return; }
          if (blank.style.display !== 'none') { blank.style.display = 'none'; if (ed.mmView) { ed.mmView = null; if (ed._drawMinimap) ed._drawMinimap(); } }
          g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.clearRect(0, 0, view.width, view.height);
          const A = ext.back ? ext.C : ext.P, B = ext.back ? ext.P : ext.C, trav = v => { const q = Math.max(0, Math.min(1, v)) * NU, n0 = Math.min(NU - 1, q | 0); return U[n0] + (U[n0 + 1] - U[n0]) * (q - n0); };
          const onPage = tau => { const w = trav(tau), w0 = A.w + (B.w - A.w) * w, h0 = A.h + (B.h - A.h) * w; return { cx: A.x + (B.x - A.x) * w + w0 / 2, cy: A.y + (B.y - A.y) * w + h0 / 2 - fB + yB, s: 1, w0, h0, mix: ext.back ? w : 1 - w }; };
          nameTrail(g, ext.layer, k, tT, ext.sprite, onPage, view.width / k, view.height / k, view.width / k / 2, fB >= fA ? 1 : -1);
          if (tT < TRAIL_END) requestAnimationFrame(frame); else { if (flyEl === all) flyEl = null; all.remove(); }
          return; }
        const sn = Math.sin(Math.PI * t), z = D < 1 ? 1 : Math.exp(-L * sn * sn), ui = t * NU, i0 = Math.min(NU - 1, ui | 0), u = U[i0] + (U[i0 + 1] - U[i0]) * (ui - i0);
        const f = fA + (fB - fA) * u, p = yA + (yB - yA) * u, Y = d => ((d - f) * z + p) * k;      // a height in the file -> a row of the picture
        g.fillStyle = bg; g.fillRect(0, 0, view.width, view.height);
        g.globalAlpha = 1; g.drawImage(strip, 0, Y(T0), view.width * z, H * k * z);
        const aA = Math.max(0, 1 - t * 6), aB = Math.max(0, 1 - (1 - t) * 6);
        if (aA > 0) { g.globalAlpha = aA; g.drawImage(first, 0, Y(sA), view.width * z, view.height * z); }
        if (aB > 0) { g.globalAlpha = aB; g.drawImage(last, 0, Y(sB), view.width * z, view.height * z); }
        g.globalAlpha = 1;
        // (17 Dec 2026, of the film of the band from one name to the other: "Let's make the method name lift off the screen to 4x
        // size at the half-way point, following a bell-curve pattern for 1x to 4x to 1x size, from start to finish.") THE NAME
        // LIFTS AND TRAVELS: one name, going from the calling line to the declaration with the view (so it stays about where
        // the eye is while the text passes under it) - or back, on a return - and rising off the text on a bell curve: its
        // own size (not the drawn-back text's) x1 at the start, x4 half way, x1 at the end. It is drawn out from the text
        // under it (the far end: the name as small as the text is just then) up to itself (the near end), so it stands off
        // the page; its colours go from the call's to the declaration's as it travels (in linear light), back the other way.
        // (17 Dec 2026, of that film: "Almost. Can you make a trail of method-name images that start at 70% opacity behind the method
        // name and decrease to 0% at the point of origin. This can happen on both the call and return. The colors used should be
        // proportional to where the method name is between the endpoints. The method name should move to the center of the
        // screen by midpoint.") THE NAME AND ITS TRAIL. A place on the way is `tau` of the flight's time: on the page it is the
        // travel's share of the way from the one name to the other (where the text is NOW - the trail lies on the moving
        // page), and it is lifted by the bell's share from there toward THE MIDDLE OF THE VIEW, growing from the text's
        // size to x8 (it was x4). The name is at tau = t; behind it its images back to the start (see below how many), each in the
        // colours of its own place between the two schemes, its opacity falling evenly from 70% of the name's to nothing at
        // the origin (the name itself is whole, coming and going in the first and last fifth). No walls now: the trail is
        // the depth. An image is cut out of the layer before it is laid (the nearer one hides the farther: they do not add up).
        if (ext) { const A = ext.back ? ext.C : ext.P, B = ext.back ? ext.P : ext.C;
          const trav = v => { const q = Math.max(0, Math.min(1, v)) * NU, n0 = Math.min(NU - 1, q | 0); return U[n0] + (U[n0 + 1] - U[n0]) * (q - n0); };
          // (the name's place ON THE PAGE at `tau` of the time: the travel's share of the way from the one name to the other, where the text is now)
          const onPage = tau => { const w = trav(tau), w0 = A.w + (B.w - A.w) * w, h0 = A.h + (B.h - A.h) * w;
            return { cx: (A.x + (B.x - A.x) * w + w0 / 2) * z, cy: (A.y + (B.y - A.y) * w + h0 / 2 - f) * z + p, s: z, w0, h0, mix: ext.back ? w : 1 - w }; };
          nameTrail(g, ext.layer, k, t, ext.sprite, onPage, view.width / k, view.height / k, view.width / k / 2, fB >= fA ? 1 : -1); }
        // (v248-pre10; he: "can you also slide the minimap box around, too, so there's nothing abrupt?") the minimap's box
        // goes with the view: at the height in the file that is at the top of the picture, as tall as what the picture takes in
        if (ed.mmOn && ed._drawMinimap) { ed.mmView = t < 1 ? { top: f - p / z, h: viewH / z } : null; ed._drawMinimap(); }
        if (t < 1 || ext) requestAnimationFrame(frame); else { if (flyEl === all) flyEl = null; all.remove(); }
      };
      window.__glide = { P: ext && ext.P, C: ext && ext.C, D, sMin, dur, tiles, frame, name: !!ext, exact: mv !== undefined, text: ext && ext.P ? String(ext.P.text || '').toLowerCase() : null, back: !!(ext && ext.back), at: t => { const sn = Math.sin(Math.PI * t), ui = t * NU, i0 = Math.min(NU - 1, ui | 0); return [U[i0] + (U[i0 + 1] - U[i0]) * (ui - i0), Math.exp(-L * sn * sn)]; } };      // (what the plan came to: for the tests and a film)
      frame();
    };
  }
  // (v262-pre4, lane 6; lane 9's walk; his word of 25 Dec 22:39, rule 2: "WHAT CHANGES THE TOP FILE SAYS SO in the status line") A DOUBLE CLICK ON A TAB, and
  // the tab's menu's "Make this the top file", say it as New and Open do - in the same sentence, with the way back. A double click on the tab that IS the
  // top file changes nothing and says nothing.
  function makeTop(d) { const was = top; if (!d || was === d) return; setTop(d);
    try { if (was && docs.includes(was) && window.benchSay) window.benchSay(`${d.name} is the TOP file now: Compile, Run and Load build it. To build ${was.name} again, double-click its tab.`, 'ok', 9); } catch (x) {} }
  function setTop(d) {
    if (!d || d === top) return;
    top = d; docs.splice(docs.indexOf(d), 1); docs.unshift(d);
    render(); persistSoon(); fire('top', d);
  }
  const byName = name => { const n = lc(name), b = lc(String(name).split(/[\\/]/).pop()); return docs.find(d => lc(d.name) === n) || docs.find(d => lc(d.name) === b) || null; };
  const pristine = d => d && !d.buf.dirty && !d.path && !d.handle && (d.buf.text.trim() === '' || d.starter);
  // the files the top one pulls in (by name, through the open tabs and the last build)
  function treeNames() {
    const out = new Set(), q = [top];
    while (q.length) {
      const d = q.shift(); if (!d) continue;
      for (const dep of spin2Dependencies(d.buf.text)) { const k = lc(dep); if (out.has(k)) continue; out.add(k); const c = byName(dep); if (c) q.push(c); }
    }
    if (build && build.last && build.last.lineMap && build.last.lineMap.files) for (const f of build.last.lineMap.files) out.add(lc(f));
    return out;
  }

  // (17 Dec 2026, v254; Christof Eb. on the forum: "it would be good, if the bench would detect, if a source code file was altered
  // from another program and ask, if the file shall be reloaded. This should be done, when the window is activated. FlexProp,
  // Arduino2 and Notepad++ have this feature. In this way an external editor can be used easily") A FILE CHANGED BY ANOTHER
  // PROGRAM. A tab that has its file (opened or saved through the browser's file window: d.handle) keeps the file's time
  // (d.disk: stamp, at open and at each save). When the window comes to the front again every such file is looked at: a
  // later time and other text -> the person is asked, once for that change; Reload puts the file's text in the tab as ONE
  // undo step (Ctrl+Z has the tab's own text again - the more so when it had changes that were not saved, which the
  // question says), the caret's line and the scroll kept. The same text (the other program wrote what the tab has): no
  // question, the tab counts as saved. A tab with no file of its own (a starter, a download, the claude.ai page) is not looked at.
  const stamp = d => { if (d && d.handle && d.handle.getFile) d.handle.getFile().then(f => { d.disk = f.lastModified; }, () => {}); };
  let diskBusy = false;
  async function checkDisk() {
    if (diskBusy) return 0; diskBusy = true; let asked = 0;
    try {
      for (const d of docs.slice()) {
        if (!d.handle || !d.handle.getFile || d.disk == null) continue;
        let f, bytes; try { f = await d.handle.getFile(); if (f.lastModified === d.disk) continue; bytes = new Uint8Array(await f.arrayBuffer()); } catch { continue; }
        d.disk = f.lastModified;                                            // (asked once for this change, whatever the answer)
        if (!docs.includes(d)) continue;
        const dec = Codec.decode(bytes);
        if (dec.text === d.buf.text) { if (d.buf.dirty) { d.buf.markSaved(); render(); persistSoon(); } continue; }
        asked++;
        const dirty = d.buf.dirty, k = !window.benchChoose ? 'keep' : await window.benchChoose(d.name + ' was changed by another program',
          dirty ? 'The file is not what it was, AND this tab has changes that are not saved. Reload takes the file as it is now, in place of the tab\'s text (Ctrl+Z brings the tab\'s text back).'
            : 'The file is not what this tab shows any more. Reload takes it as it is now (Ctrl+Z brings back what the tab had).',
          [{ key: 'reload', label: 'Reload', main: !dirty }, { key: 'keep', label: 'Keep what is here', main: dirty }]);
        if (k !== 'reload' || !docs.includes(d)) continue;
        const z = { line: 0, ch: 0 }, end = { line: d.buf.lines.length - 1, ch: d.buf.lines[d.buf.lines.length - 1].length };
        if (d === active) { const at = ed.sel ? { ...ed.sel.head } : z, top0 = ed.scroller ? ed.scroller.scrollTop : 0;
          ed.setSelection(d.buf.replace(z, end, dec.text, { ...ed.sel }, null));
          const ln = Math.min(at.line, d.buf.lines.length - 1), pos = { line: ln, ch: Math.min(at.ch, d.buf.lines[ln].length) }; ed.setSelection(pos, pos); if (ed.scroller) ed.scroller.scrollTop = top0; }
        else d.buf.replace(z, end, dec.text, { anchor: z, head: z });
        Object.assign(d, { encoding: dec.encoding || d.encoding, bom: !!dec.bom, eol: dec.eol || d.eol }); d.buf.markSaved();
        render(); persistSoon(); fire('change', d);
      }
    } finally { diskBusy = false; }
    return asked;
  }
  window.addEventListener('focus', () => { checkDisk(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkDisk(); });
  // (v255-pre4; RossH) ...and every two seconds while the page is in view: the other program may be one that never takes the front
  // (an AI's file tools, a build script), so the window is not "activated" by its change. A look is the file's time only.
  setInterval(() => { if (!document.hidden && !diskBusy) checkDisk(); }, 2000);

  // open a file in a tab: a file the top one uses opens beside it; any other .spin2 becomes the new top
  // (a pristine starter tab is replaced). Returns the tab.
  // a tab already open under this name with changes that aren't saved, whose file on disk now differs: open asks
  // whether to load the disk copy over them (before, the tab silently kept its own text)
  function editedAndChanged(meta, bytes) {
    const d = byName(meta.name);
    return d && d.buf.dirty && d.buf.text !== Codec.decode(bytes).text ? d : null;
  }
  function openFile(meta, bytes, { asTop, child, activate: act = true, reload = false } = {}) {
    const dec = Codec.decode(bytes);
    let d = byName(meta.name);
    if (d && d.buf.text !== dec.text) {   // (open again: the file as it is now)
      if (!d.buf.dirty) { if (d !== active && d.st) d.st = { ...d.st, breakpoints: new Set(), bpCogs: new Map(), bpRules: new Map(), watches: new Set(), debugLine: null };      // (v228-pre5: other text - a tab that is not shown drops its marks, as the shown one does at a reset; they are kept between visits now, and would come back on lines they were never set on)
        d.buf.setText(dec.text); d.buf.markSaved(); }
      else if (reload) {                  // (over unsaved edits, when asked: one undo step, so Ctrl+Z brings them back)
        const z = { line: 0, ch: 0 }; d.buf.replace(z, { line: d.buf.lines.length, ch: 0 }, dec.text, { anchor: z, head: z }); d.buf.markSaved();
      }
    }
    if (d && (meta.handle || meta.path)) Object.assign(d, { handle: meta.handle || d.handle, path: meta.path || d.path });
    if (d) stamp(d);
    if (!d) {
      d = make(meta, dec.text, dec); stamp(d);
      const replace = docs.length >= 1 && docs.every(pristine) && !child;      // (v243-pre15: there are two starters now - the first file opened takes the place of both)
      const isTop = asTop ?? (replace || (!child && /\.spin2?$/i.test(d.name) && !treeNames().has(lc(d.name))));
      if (replace) { docs.length = 0; active = null; top = null; }
      if (isTop || !top) { docs.unshift(d); top = d; fire('top', d); } else docs.push(d);
    } else if (asTop) setTop(d);
    if (act) activate(d); else render();
    persistSoon();
    return d;
  }
  // (v226-pre11; Chip: "two File|New options - one for a .spin file and one for a .spin2 file") ext: '.spin2' (a P2 program) or
  // '.spin' (a P1 program); none given: the kind the top file is. A new file of the OTHER chip's kind becomes the top file, so
  // the app turns to that chip with it (a new file of the same kind is one more tab, as ever).
  function newFile(ext) {
    const p1Top = !!top && /\.spin$/i.test(top.name);
    if (ext !== '.spin' && ext !== '.spin2') ext = p1Top ? '.spin' : '.spin2';
    let n = 1, name = 'Untitled' + ext;
    while (byName(name)) name = `Untitled${++n}${ext}`;
    const d = make({ name }, '');
    if (!docs.length) { docs.push(d); top = d; } else docs.push(d);
    activate(d);
    // (v261-pre7; Chip, 25 Dec 2026 04:34, to the newcomer's question: "agreed") A NEW FILE IS THE TOP FILE, ALWAYS - New .spin2 as New .spin already was when
    // the top file was a .spin2: the first program a person writes is the one that Compile and Run build. (A file that is OPENED stays an object, as before.)
    // The top file changing is said, once, in the status line - with the way back.
    if (top !== d) { const was = top; setTop(d); try { if (was && window.benchSay) window.benchSay(`${d.name} is the TOP file now: Compile, Run and Load build it. To build ${was.name} again, double-click its tab.`, 'ok', 9); } catch (x) {} }
    return d;
  }
  async function close(d) {
    if (!d) return false;
    if (d.buf.dirty) {
      if (active !== d) activate(d);
      const r = await host.confirmDiscard(d.name);
      if (r === 'save') { if (!(await save(d))) return false; } else if (r !== 'discard') return false;
    }
    const i = docs.indexOf(d); docs.splice(i, 1);
    if (top === d) { top = docs[0] || null; if (top) fire('top', top); }
    if (!docs.length) { const n = make({ name: 'Untitled.spin2' }, ''); docs.push(n); top = n; }
    if (active === d) { active = null; activate(docs[Math.min(i, docs.length - 1)]); }
    render(); persistSoon();
    return true;
  }

  // every tab (asking about unsaved ones); an empty Untitled tab is left, as after closing the last one
  async function closeAll() { for (const o of docs.slice().reverse()) if (!(await close(o))) return false; return true; }

  // ── saving ──
  async function save(d = active, as = false) {
    const bytes = Codec.encode(d.buf.text, d);
    if (!as && d.handle && d.handle.queryPermission) {
      try { if ((await d.handle.queryPermission({ mode: 'readwrite' })) !== 'granted' && (await d.handle.requestPermission({ mode: 'readwrite' })) !== 'granted') as = true; } catch { as = true; }
    }
    let r;
    try {
      if (!as && !canWrite() && host.download) r = await host.download(d.name, bytes);     // (no file access here: Save downloads under the tab's name)
      else r = as || (!d.path && !d.handle) ? await host.saveAs(d, bytes) : await host.save(d, bytes);
    }
    catch (e) { console.warn(e);
      // (v261, the comfort audit, lane 6: rule L) A SAVE THAT FAILED IS SAID SO, with the reason the system gave, before anything else is asked: the file
      // window used to open by itself, with no word of why. The changes stay in the tab; the box's own button is the press the file window needs.
      if (window.benchAsk && !(await window.benchAsk(`${d.name} was not saved`, `It could not be written where it is${e && e.message ? ': ' + String(e.message).replace(/\.$/, '') : ''}. Its changes are still here in the tab. Save it under another name or in another place?`, 'Save As…'))) return false;
      r = await host.saveAs(d, bytes); }
    if (!r) return false;
    const wasTopName = top === d && d.name;
    Object.assign(d, r); d.buf.markSaved(); stamp(d);
    if (d === active && ed.setChip) ed.setChip(chipOfDoc(d));           // (saved under another name: .spin <-> .spin2)
    if (wasTopName && wasTopName !== d.name) fire('top', d);
    render(); persistSoon(); fire('change', d);
    return true;
  }
  const canWrite = () => host.isElectron || ('showSaveFilePicker' in window && window.self === window.top);
  // every changed tab back to its file; where the page can't write files, the whole project as one .zip
  async function saveAll() {
    if (!canWrite()) return downloadZip();
    for (const d of docs.filter(d => d.buf.dirty)) if (!(await save(d))) return false;
    return true;
  }
  async function downloadZip() {
    const files = docs.map(d => [d.name, Codec.encode(d.buf.text, d)]), have = new Set(docs.map(d => lc(d.name)));
    if (build) for (const f of build.extraFiles()) if (!have.has(lc(f.name))) files.push([f.name, f.bytes]);
    const name = (top ? top.name : 'project').replace(/\.[^.]*$/, '') + '.zip';
    if (!(await host.download(name, makeZip(files)))) return false;   // (declined: the tabs stay unsaved)
    for (const d of docs) d.buf.markSaved();
    render(); persistSoon();
    return true;
  }

  // ── opening an object from the code: Ctrl+click ──
  async function openObject(name, symbol, quiet = false) {
    name = withExt(name);
    let d = byName(name);
    if (!d && build) {
      const f = await build.findFile(name);
      if (!f) { if (quiet) return null; build.setStatus(`${name} isn't open or among the files the compiler can read: use <b>Add files…</b>${build.canFolder ? ' or <b>Choose folder…</b>' : ''} (or drop it on the editor)`, 'err'); return null; }
      const meta = { name: f.name || name, handle: f.handle || null, path: null };
      if (!meta.handle && host.readNear && top && top.path) meta.path = top.path.replace(/[^\\/]*$/, '') + meta.name;
      d = openFile(meta, f.bytes, { child: true });
    } else activate(d);
    if (symbol) goToSymbol(symbol);
    return d;
  }
  function goToSymbol(sym) {
    const lines = ed.buf.lines, s = sym.replace(/[^\w]/g, '');
    let at = lines.findIndex(l => new RegExp(`^\\s*(pub|pri)\\s+${s}\\b`, 'i').test(l));
    if (at < 0) at = lines.findIndex(l => new RegExp(`(^|[\\s,])${s}\\s*=`, 'i').test(l));
    if (at < 0) return;
    const pos = { line: at, ch: Math.max(0, lines[at].search(new RegExp(`\\b${s}\\b`, 'i'))) };
    ed.setSelection(pos, pos); ed.scrollIntoView && ed.scrollIntoView(pos);
  }
  // the object file for a name declared in the shown file's OBJ section
  function objFile(objName) {
    let block = '';
    for (const l of ed.buf.lines) {
      const sec = /^(con|var|obj|pub|pri|dat)\b/i.exec(l); if (sec) block = sec[1].toLowerCase();
      if (block !== 'obj') continue;
      const m = new RegExp(`(^|[\\s{}])${objName}\\s*(\\[[^\\]]*\\])?\\s*:\\s*"([^"]+)"`, 'i').exec(l.replace(/^\s*obj\b/i, ''));
      if (m) return m[3];
    }
    return null;
  }
  ed.onCtrlClick = pos => {
    const line = ed.buf.lines[pos.line] || '', ch = pos.ch;
    for (const m of line.matchAll(/"([^"]*)"/g)) if (ch >= m.index && ch <= m.index + m[0].length) {
      if (/^\s*(obj\b|[\w\s\[\]]*:)/i.test(line.slice(0, m.index)) || /\bfile\s*$/i.test(line.slice(0, m.index))) { openObject(m[1]); return true; }
    }
    for (const m of line.matchAll(/([A-Za-z_]\w*)\s*(\[[^\]]*\])?\s*\.\s*([A-Za-z_]\w*)/g)) {
      if (ch < m.index || ch > m.index + m[0].length) continue;
      const f = objFile(m[1]); if (f) { openObject(f, m[3]); return true; }
    }
    const w = /[A-Za-z_]\w*/g; let m;
    while ((m = w.exec(line))) if (ch >= m.index && ch <= m.index + m[0].length) { const f = objFile(m[0]); if (f) { openObject(f); return true; } }
    return false;
  };

  // ── the tab bar ──
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function render() {
    if (!tabsEl) return;
    // (v261, the comfort audit, lane 6: rule J) the keyboard reaches the tabs: the tab in front is one stop of Tab; Left / Right go
    // along them (drawn anew at every change, so the keyboard is put back on the tab in front when it was in the bar)
    const kb = tabsEl.contains(document.activeElement) && document.activeElement.classList.contains('tab');
    tabsEl.innerHTML = docs.map((d, i) => `<div class="tab${d === active ? ' on' : ''}${d === top ? ' top' : ''}${d.buf.dirty ? ' dirty' : ''}" data-chip="${/\.spin2$/i.test(d.name) ? 'p2' : /\.spin$/i.test(d.name) ? 'p1' : ''}" data-i="${i}" role="tab" aria-selected="${d === active}" tabindex="${d === active ? 0 : -1}" title="${esc(d.name)}${d === top ? ' — the top file: Compile, Run and Load build this one' : ' — double-click: make it the top file, the one that Compile, Run and Load build'}${d.buf.dirty ? ' (not saved)' : ''}">` +
      (d === top ? '<span class="tab-top">TOP</span>' : '') + `<span class="tab-name">${esc(d.name)}</span><span class="tab-x" title="Close${d.buf.dirty ? ' (it asks first: the file has changes)' : ''}">✕</span></div>`).join('') +
      `<button class="tab-new" title="New file (Ctrl+N)">+</button>`;
    if (kb) { const on = tabsEl.querySelector('.tab.on'); if (on) on.focus(); }
  }
  // (v261, the comfort audit, lane 6: rules A, D, J, M) THE TAB'S MENU is left with Esc as with a press elsewhere; it opens with the
  // keyboard in it (Down, Up, Home, End, Enter) and gives the keyboard back where it was; every row says in its hover what it
  // does; and it is put wholly in the page, wherever the tab is.
  let menu = null, menuFrom = null;
  const closeMenu = () => { if (!menu) return; const had = menu.contains(document.activeElement), f = menuFrom; menu.remove(); menu = null; menuFrom = null; if (!had) return;
    try { const on = tabsEl && tabsEl.querySelector('.tab.on'); if (f && f.classList && f.classList.contains('tab') && on) on.focus(); else if (f && f.isConnected && f !== document.body) f.focus(); else ed.focus(); } catch {} };
  function tabMenu(d, x, y) {
    closeMenu();
    menuFrom = document.activeElement;
    menu = document.createElement('div'); menu.className = 'tab-menu bench-menu'; menu.setAttribute('role', 'menu'); menu.tabIndex = -1;      // (v261-pre3: .bench-menu is lane 2's one shape for a right-click menu - beside this menu's own class, which keeps its colours)
    const n = esc(d.name);
    const items = [[d === top ? null : 'Make this the top file', () => makeTop(d), 'Compile, Load and the Virtual chip build the top file: make ' + n + ' that file (a double click on the tab does the same)'],
      ['Save', () => save(d), 'Save ' + n], ['Save As…', () => save(d, true), 'Save ' + n + ' under another name'],
      ['Close', () => close(d), 'Close ' + n + (d.buf.dirty ? ': it has changes, so it asks first' : '') + ' (a middle click on the tab does the same)'],
      [docs.length > 1 ? 'Close the others' : null, async () => { for (const o of docs.slice()) if (o !== d && !(await close(o))) break; }, 'Close every tab but ' + n + '. A file with changes asks first'],
      [docs.length > 1 || docs[0].buf.text ? 'Close all' : null, closeAll, 'Close every tab. A file with changes asks first'],
      ['Save All', saveAll, 'Save every changed file'], [canWrite() ? null : 'Download the project (.zip)', downloadZip, 'Every open file in one .zip, for where the page cannot write files'],
      // (v249) the add-ons that work with the editor: each of their commands that asks for a place here, on this tab's file
      ...(() => { try { return window.spin2addons && window.spin2addons.menuFor ? window.spin2addons.menuFor(d) : []; } catch { return []; } })()].filter(i => i[0]);
    menu.innerHTML = items.map((it, i) => `<button data-k="${i}" role="menuitem" title="${it[2] ? it[2] : 'An add-on\'s command, on ' + n}">${it[0]}</button>`).join('');
    menu.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; closeMenu(); items[+b.dataset.k][1](); });
    menu.addEventListener('contextmenu', e => e.preventDefault());
    menu.addEventListener('keydown', e => { const r = [...menu.querySelectorAll('button')], at = r.indexOf(document.activeElement), k = e.key;
      const to = k === 'ArrowDown' ? at + 1 : k === 'ArrowUp' ? (at < 0 ? -1 : at - 1) : k === 'Home' ? 0 : k === 'End' ? -1 : null;
      if (to !== null) { r[((to % r.length) + r.length) % r.length].focus(); e.preventDefault(); e.stopPropagation(); }
      else if (k === 'Escape' || k === 'Tab') { e.preventDefault(); e.stopPropagation(); closeMenu(); }
      else if (k !== 'Enter' && k !== ' ') e.stopPropagation(); });
    document.body.appendChild(menu);
    menu.style.left = Math.max(4, Math.min(innerWidth - menu.offsetWidth - 4, x)) + 'px'; menu.style.top = Math.max(4, Math.min(innerHeight - menu.offsetHeight - 4, y)) + 'px';
    try { menu.focus({ preventScroll: true }); } catch {}
  }
  addEventListener('mousedown', e => { if (menu && !menu.contains(e.target)) closeMenu(); }, true);
  addEventListener('blur', () => closeMenu());
  addEventListener('resize', () => closeMenu());
  if (tabsEl) {
    tabsEl.addEventListener('mousedown', e => {
      if (e.target.closest('.tab-new')) { e.preventDefault(); newFile(); ed.focus(); return; }
      const t = e.target.closest('.tab'); if (!t) return;
      const d = docs[+t.dataset.i]; e.preventDefault();
      // (v261, lane 6: rule C) the close mark answers the LEFT button; the right one is the tab's menu there as on the rest of the tab
      if (e.button === 1 || (e.button === 0 && e.target.closest('.tab-x'))) { close(d).then(() => ed.focus()); return; }
      // (v206) a double-click makes the file the top file. Taken from the second press (e.detail), not from a dblclick
      // event: the first press activates the tab, which draws the tabs again, so a dblclick never found its tab
      if (e.button === 0) { activate(d); if (e.detail === 2) makeTop(d); ed.focus(); if (e.detail < 2) dragStart(d, e); }
    });
    // (v250-pre12) Chip, 13 Dec 2026: "Can you make it so I can drag file tabs to rearrange them?" A press on a tab
    // that moves more than a few pixels carries it: a blue edge on the tab under the pointer shows which side it will
    // go to (the rows too: the tab under the pointer, wherever it is), and the release puts it there. The tabs are
    // drawn anew at every change, so the drag is by the file, not by its element.
    let drag = null;
    const mark = () => { for (const t of tabsEl.querySelectorAll('.tab')) t.classList.remove('drop-before', 'drop-after', 'dragging'); };
    // (v261, lane 6: rule A) A DRAG IS LEFT WITH ESC, and when the page loses the mouse: the marks go and the release moves nothing
    const dragKey = e => { if (e.key === 'Escape' && drag) { const was = drag.on; dragOff(); if (was) { e.preventDefault(); e.stopPropagation(); } } };
    function dragOff() { removeEventListener('mousemove', dragMove, true); removeEventListener('mouseup', dragEnd, true); removeEventListener('keydown', dragKey, true); removeEventListener('blur', dragOff); document.body.classList.remove('tab-dragging'); drag = null; mark(); }
    function dragStart(d, e) { drag = { d, x: e.clientX, y: e.clientY, on: false, to: null, after: false }; addEventListener('mousemove', dragMove, true); addEventListener('mouseup', dragEnd, true); addEventListener('keydown', dragKey, true); addEventListener('blur', dragOff); }
    function dragMove(e) {
      if (!drag) return;
      if (!drag.on) { if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) < 6) return; drag.on = true; document.body.classList.add('tab-dragging'); }
      mark(); const own = tabsEl.querySelector('.tab[data-i="' + docs.indexOf(drag.d) + '"]'); if (own) own.classList.add('dragging');
      const el = document.elementFromPoint(e.clientX, e.clientY), t = el && el.closest ? el.closest('#tabs .tab') : null; drag.to = null;
      if (!t) return; const o = docs[+t.dataset.i]; if (!o || o === drag.d) return;
      const r = t.getBoundingClientRect(); drag.to = o; drag.after = e.clientX > r.left + r.width / 2; t.classList.add(drag.after ? 'drop-after' : 'drop-before');
    }
    function dragEnd() {
      const g = drag; dragOff(); if (!g || !g.on) return;
      if (g.to && docs.includes(g.to) && docs.includes(g.d)) { docs.splice(docs.indexOf(g.d), 1); docs.splice(docs.indexOf(g.to) + (g.after ? 1 : 0), 0, g.d); render(); persistSoon(); }
      ed.focus();
    }
    tabsEl.addEventListener('contextmenu', e => { const t = e.target.closest('.tab'); if (!t) return; e.preventDefault(); tabMenu(docs[+t.dataset.i], e.clientX, e.clientY); });
    // (v261, lane 6: rule J) THE KEYBOARD ON A TAB: Left / Right (Home / End) bring the next file to the front, Enter or Space go to
    // its text, the menu key or Shift+F10 gives the tab's menu under it. Nothing closes a file from here but the menu's Close.
    tabsEl.addEventListener('keydown', e => { const t = e.target.closest && e.target.closest('.tab'); if (!t || e.ctrlKey || e.metaKey || e.altKey) return; const i = +t.dataset.i, k = e.key;
      const to = k === 'ArrowRight' ? (i + 1) % docs.length : k === 'ArrowLeft' ? (i - 1 + docs.length) % docs.length : k === 'Home' ? 0 : k === 'End' ? docs.length - 1 : -1;
      if (to >= 0) { e.preventDefault(); e.stopPropagation(); if (docs[to] !== active) activate(docs[to]); const on = tabsEl.querySelector('.tab.on'); if (on) on.focus(); }
      else if (k === 'Enter' || k === ' ') { e.preventDefault(); e.stopPropagation(); ed.focus(); }
      else if (k === 'ContextMenu' || (k === 'F10' && e.shiftKey)) { e.preventDefault(); e.stopPropagation(); const r = t.getBoundingClientRect(); tabMenu(docs[i], r.left + 8, r.bottom - 2); } });
  }
  ed.on('change', () => { if (active) { const on = tabsEl && tabsEl.querySelector('.tab.on'); if (on && on.classList.contains('dirty') !== active.buf.dirty) render(); } persistSoon(); fire('change', active); });

  // ── kept in the browser between visits ──
  ed.on('breakpoints', () => persistSoon());      // (v228-pre5: a tab's breakpoints, their cogs and rules, and its watch marks are kept with it)
  const KEY = 'spin2.tabs';
  let ptimer = 0;
  function persistSoon() { if (host.isElectron) return; clearTimeout(ptimer); ptimer = setTimeout(persist, 400); }
  function persist() {
    try {
      const data = { v: 1, active: docs.indexOf(active), docs: docs.map(d => ({ name: d.name, text: d.buf.text, encoding: d.encoding, bom: d.bom, eol: d.eol, dirty: d.buf.dirty, top: d === top, starter: !!d.starter, ...marksOf(d) })) };
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch {}
  }
  // (v228-pre5) A TAB'S MARKS ARE KEPT TOO (item (5) of the list after v227): bps - each breakpoint as [line, cogs' mask | 0,
  // every, when] (0-based line; the mask and the rule as src/editor.js keeps them) - and watches - the watch marks' lines.
  // None = the keys are left out. They come back with the tab's text; a line past the text's end is dropped.
  function marksOf(d) {
    const st = stateOf(d), o = {};
    if (st.breakpoints && st.breakpoints.size) o.bps = [...st.breakpoints].sort((a, b) => a - b).map(l => { const k = (st.bpCogs && st.bpCogs.get(l)) || 0, r = st.bpRules && st.bpRules.get(l); return r ? [l, k, r.every, r.when] : k ? [l, k] : [l]; });
    if (st.watches && st.watches.size) o.watches = [...st.watches].sort((a, b) => a - b);
    return o;
  }
  function marksInto(d, s) {
    if (!Array.isArray(s.bps) && !Array.isArray(s.watches)) return;
    const n = d.buf.lineCount, st = { buf: d.buf, breakpoints: new Set(), bpCogs: new Map(), bpRules: new Map(), watches: new Set() };
    for (const b of s.bps || []) { const l = Array.isArray(b) ? b[0] : -1; if (!Number.isInteger(l) || l < 0 || l >= n) continue; st.breakpoints.add(l);
      const k = b[1] & 0xFF; if (k && k !== 0xFF) st.bpCogs.set(l, k);
      const r = typeof BpCond !== 'undefined' ? BpCond.rule({ every: b[2], when: b[3] }) : null; if (r && !(r.when && BpCond.check(r.when))) st.bpRules.set(l, r); }
    for (const l of s.watches || []) if (Number.isInteger(l) && l >= 0 && l < n && !st.breakpoints.has(l)) st.watches.add(l);
    d.st = st;
  }
  function restore() {
    if (host.isElectron) return false;
    let data; try { data = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch {}
    if (!data || !Array.isArray(data.docs) || !data.docs.length) return false;
    docs.length = 0; active = null; top = null;
    for (const s of data.docs) {
      const d = make({ name: s.name }, s.text || '', s); d.starter = !!s.starter; marksInto(d, s);
      if (s.dirty) d.buf.savedVersion = -1;
      docs.push(d); if (s.top) top = d;
    }
    if (!top) top = docs[0];
    if (docs[0] !== top) setTop(top);
    activate(docs[Math.max(0, Math.min(docs.length - 1, data.active))]);
    return true;
  }

  // ── debugger, profile and compiler marks, per file ──
  // the compiler's name for a tab (the top file is built under its own name, made to end in .spin2)
  const compileName = d => d === top && build && build.topName ? build.topName() : d.name;
  const matches = (d, name) => lc(compileName(d)) === lc(name) || lc(d.name) === lc(name);
  function setMarks(field, byFile) {        // byFile: name -> value (null / empty clears)
    for (const d of docs) {
      let v = null; for (const [n, val] of byFile) if (matches(d, n)) v = val;
      if (d === active) { if (field === 'diagnostics') ed.setDiagnostics(v || []); else if (field === 'profile') ed.setProfile(v); }
      else if (d.st) d.st[field] = field === 'diagnostics' ? (v || []) : v;
      else d.st = { buf: d.buf, [field]: field === 'diagnostics' ? (v || []) : v };
    }
  }

  const api = {
    get docs() { return docs; }, get active() { return active; }, get top() { return top; },
    on(k, f) { listeners[k].push(f); },
    attach(b) { build = b; },
    byName, treeNames, activate, setTop, openFile, editedAndChanged, newFile, close, closeAll, save, saveAll, downloadZip, openObject, goToSymbol, restore, persist, compileName,
    starter(d) { d.starter = true; persistSoon(); },
    textOf(name) { const d = byName(name); return d ? d.buf.text : null; },
    // what a build is made of: every tab's text (an edited object changes the program too)
    sourceKey() { return docs.map(d => (d === top ? '*' : '') + d.name + '\u0001' + d.buf.text).join('\u0002'); },
    get anyDirty() { return docs.some(d => d.buf.dirty); },
    checkDisk,                      // (v254) look at the tabs' files for changes made by another program, now (it is done when the window comes to the front)
    // breakpoints of every tab, by the compiler's file names: [[file, line], …], [file, line, cogs] for one that is for some cogs only, [file, line, cogs | 0, every, when] for one with a rule
    breakpoints(files) {
      const out = [];
      for (const d of docs) {
        const f = (files || []).find(n => matches(d, n)) || compileName(d);
        const st = stateOf(d);                                  // (v228-pre2) a third place: the cogs it is for, a mask - only when it is not for all; (v228-pre4) then every and when, its rule
        for (const l of st.breakpoints || []) out.push(Spin2Editor.bpEntry(f, l, st));
      }
      return out;
    },
    breakpointsOf(d) { return stateOf(d).breakpoints || new Set(); },
    // (v226-pre11) the watch marks of every tab, as breakpoints() gives the breakpoints: [[file, line], …]
    watches(files) { const out = []; for (const d of docs) { const f = (files || []).find(n => matches(d, n)) || compileName(d); for (const l of stateOf(d).watches || []) out.push([f, l + 1]); } return out; },
    watchesOf(d) { return stateOf(d).watches || new Set(); },
    // the debugger stopped at file:line (or nowhere): show that file
    // (v255-pre5; Chip, 18 Dec 2026, of a return through two objects at once: "can we briefly stop at the middle method that is returning and
    // do the appropriate name at that point. This means multi-deep method returns make pit stops as they return through objects, flying
    // appropriate method names on the way back at each step.") stack: the stopped cog's calls, innermost first - [{ file, line, id }], id
    // the same for the same call from one stop to the next - from a debugger that knows them (the P1's, virtual and real; the Virtual
    // P2 gives none). When the stop before had a longer one and this one's innermost call is TWO OR MORE levels down in it, the levels
    // gone through are shown one after the other - each the line that call was made from, for the time a flight takes - before this
    // stop's own line. A new stop (or the line cleared) in the meantime ends the stops at once. With the Fly box off: straight there.
    // (v259-pre8) a caller's line, from the call path: no flight, no name, the stop's calls kept; the line is blue. own: back at the stop's own line
    showCall(file, line, own) { if (pitFinal || pitTimer) { clearTimeout(pitTimer); pitRun++; pitFinal = null; } move = { kind: 'none' }; noFly = true; try { this.setDebugLine(file, line, null, true); } finally { noFly = false; } ed.debugCaller = !own; ed.requestDraw(); },
    setDebugLine(file, line, stack, inner) {
      ed.debugCaller = false;
      for (const d of docs) if (d !== active && d.st) d.st.debugLine = null;
      debugAsk++;
      if (!inner) { clearTimeout(pitTimer);
        // (a new stop while the levels of the last return are still being shown: the line that return ended on is put there first, with no
        // flight, so that this step leaves from where the chip really was)
        if (pitFinal) { const pf = pitFinal; pitFinal = null; if (file != null) { noFly = true; try { this.setDebugLine(pf.file, pf.line, null, true); } finally { noFly = false; } } }
        const run = ++pitRun, prev = lastStack, got = Array.isArray(stack) && stack.length ? stack : null;
        if (file != null) lastStack = got;      // (the line cleared while the chip runs on: the calls of the stop before are kept for the next stop)
        const flyOn = !!flyBox && flyBox.checked && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
        const k = file != null && prev && got ? prev.findIndex(f => f.id === got[0].id) : -1;
        const ret = (to, from) => ({ kind: 'ret', callFile: to.file, callLine: to.line, declFile: from.file, declLine: from.mline });      // (out of `from`'s method, back to the line `to` called it from)
        move = file != null && got ? (prev && got.length >= 2 && got[1].id === prev[0].id ? { kind: 'call', callFile: got[1].file, callLine: got[1].line, declFile: got[0].file, declLine: got[0].mline }
          : k >= 1 ? ret(prev[k], prev[k - 1]) : { kind: 'none' }) : undefined;
        const stops = k >= 2 && flyOn && !window.__noPit ? prev.map((f, j) => ({ f, j })).filter(x => x.j >= 1 && x.j < k && x.f.file && x.f.line >= 0 && docs.some(y => matches(y, x.f.file))).slice(0, 6) : [];
        if (stops.length) { const api = this, wait = Math.round(flySec() * 1000) + 200; let i = 0, at = 0;
          const next = () => { if (run !== pitRun) return; if (i < stops.length) { const x = stops[i++]; move = at === x.j - 1 ? ret(x.f, prev[at]) : { kind: 'none' }; at = x.j; api.setDebugLine(x.f.file, x.f.line, null, true); pitTimer = setTimeout(next, window.__pitWait || wait); }
            else { pitFinal = null; move = at === k - 1 ? ret(prev[k], prev[at]) : { kind: 'none' }; api.setDebugLine(file, line, null, true); } };
          pitFinal = { file, line }; debugAsk--; next(); return; } }
      { const y = flyMid(ed.debugLine); if (y != null) flyY = y; }
      if (file == null) { ed.setDebugLine(null); return; }
      // (v249-pre1; he, 12 Dec: "could you make it land so that the next line is roughly in the top 1/3 of the editor
      // screen, when possible, giving space for future steps within the new method, so maybe less scrolling will be
      // needed?") A line that is in view moves nothing, as before; one that is not is put a third of the way down
      // (it was at the top or the bottom edge) - less at the file's two ends, where the browser holds the scroll.
      // Before ed.setDebugLine, whose own scrollIntoView then finds the line in view. The flight lands the same way.
      const third = () => { const sc = ed.scroller, T = ed.tops; if (!sc || !T || T[line] == null) return;
        const top = T[line], bot = T[line + 1] ?? top + 20, vh = sc.clientHeight;
        if (top < sc.scrollTop + 4 || bot > sc.scrollTop + vh - 4) sc.scrollTop = Math.max(0, Math.round(top - vh / 3)); };
      // (v259-pre5) the room for Solve's working line opens smoothly on a step that stays in view, at once under a flight or a glide
      const show = d => { { const sc = ed.scroller, T = ed.tops; ed.roomEase = !noFly && d === active && !!flyBox && flyBox.checked && !(move && move.kind !== 'none') && !!sc && T[line] != null && T[line] >= sc.scrollTop && T[line + 1] <= sc.scrollTop + sc.clientHeight; } const land = noFly ? null : d !== active ? flyFrom(d) : glideFrom(); if (d !== active) activate(d); third(); ed.setDebugLine(line); ed.scrollIntoView && ed.scrollIntoView({ line, ch: 0 }); if (land) land(); };
      const d = docs.find(x => matches(x, file));
      if (d) show(d);
      else { ed.setDebugLine(null); const want = ++debugAsk; openObject(file, null, true).then(o => { if (o && want === debugAsk) show(o); }); }   // (stepped into an object not open yet)
    },
    setDiagnostics(byFile) { setMarks('diagnostics', byFile); },
    setProfiles(byFile) { setMarks('profile', byFile); },
    isActive: name => !!active && matches(active, name),
    activeName: () => active ? compileName(active) : null,
    // jump to file:line (opening the file if it can be found)
    async reveal(file, line) {
      let d = docs.find(x => matches(x, file));
      if (!d) d = await openObject(file);
      if (!d) return;
      activate(d);
      const pos = { line, ch: (ed.buf.lines[line] || '').search(/\S|$/) };
      ed.setSelection(pos, pos); ed.scrollIntoView && ed.scrollIntoView(pos); ed.focus();
    },
    render,
  };
  return api;
}
