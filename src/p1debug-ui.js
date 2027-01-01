// ─────────────────────────────────────────────────────────────────────────────
//  The real-P1 debugger in the page (v226): the Debug button, the bar over the Terminal and the panel beside it.
//  src/p1debug.js is the debugger itself (the debug build, the session over the wire); this joins it to the editor's
//  breakpoints and line arrow, the hover values (P1DebugView.hover, on a snapshot whose memory is fetched from the
//  chip as it is asked for), the downloader's serial port (spin2download.dbgLink) and the step keys.
//  window.spin2p1dbg: { active, start({ paused }), step(kind), runPause(), end(), state(), session }
// ─────────────────────────────────────────────────────────────────────────────
(() => {
  const $ = id => document.getElementById(id);
  const base = n => String(n || '').toLowerCase().replace(/\\/g, '/').split('/').pop().replace(/\.spin$/, '');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const hex = (v, n = 8) => window.spinPanel.hex(v, n);
  function install() {
    const ed = window.editor, build = window.spin2build, dl = window.spin2download, proj = () => window.spin2project;
    const bar = $('p1d-bar'), pane = $('p1d-pane'), statusEl = $('p1d-status'), runBtn = $('p1d-run');
    if (!bar || !dl || !dl.dbgLink || typeof P1Debug === 'undefined') return;
    let editing = null;
    let S = null, info = null, sel = -1, depth = 0, busy = false, starting = false, prev = {}, pinsOpen = false, cap = null, seq = 0, drawn = -1;      // (drawn: the panel shows the stop that seq counts)
    const source = n => build.fileText(n);
    const bpList = () => !S ? [] : proj() ? proj().breakpoints(S.map.files) : [...ed.breakpoints].map(l => Spin2Editor.bpEntry(info.top, l, ed));
    // (v226-pre11) the watch marks: Shift+click on the number of a PASM line of a P1 program - a blue ring. Given to the session as the breakpoints are
    const wList = () => proj() ? proj().watches(S ? S.map.files : null) : [...ed.watches].map(l => [info ? info.top : '', l + 1]);
    ed.canWatch = line => document.body.dataset.chip !== 'p1' ? 'A watch mark (Shift+click) is for a line of PASM in a P1 program: the debugger for a real P1 then reads that cog live, without stopping it.'
      : !(ed.lex[line] && ed.lex[line].block === 'dat') ? 'A watch mark (Shift+click) goes on a line of PASM, in a DAT block: the cog running that code is then read live, without stopping. A plain click sets a breakpoint.' : true;
    ed.onWatchRefused = t => build.setStatus(t, 'err');
    // ONE WATCH A PROGRAM (Chip: "One is plenty, for now"): a mark set in a DAT block that has one already takes its place - the ring moves
    { const seen = new WeakMap();
      ed.on('breakpoints', () => { const prev = seen.get(ed.buf), cur = ed.watches;
        if (prev) { const added = [...cur].filter(l => !prev.has(l)); if (added.length === 1 && ed.lex[added[0]]) { const a = added[0], bi = ed.lex[a].blockIndex; let any = false; for (const l of [...cur]) if (l !== a && ed.lex[l] && ed.lex[l].block === 'dat' && ed.lex[l].blockIndex === bi) { cur.delete(l); any = true; } if (any) ed.requestDraw(); } }
        seen.set(ed.buf, new Set(cur)); }); }
    // set or clear the mark of a line of an open file -> true (it has one now), false (it has none), or a text: why not
    function markWatch(file, line, on) {
      const p = proj(), d = file && p ? p.docs.find(x => base(x.name) === base(file)) : p ? p.active : null; if (file && p && !d) return file + ' is not open';
      const was = p ? p.active : null; if (p && d && d !== was) p.activate(d);
      let r = ed.watches.has(line - 1); if (r !== !!on) r = ed.toggleWatch(line - 1);
      if (p && was && d !== was) p.activate(was);
      return r;
    }
    const say = (t, kind) => { statusEl.textContent = t; statusEl.title = t; if (kind) build.setStatus(t, kind); };
    const LOST = 'The debugger in the P1 does not answer. It talks on P30 / P31: serial code of the program\'s own that holds P30 high keeps it from being heard (FullDuplexSerial, Parallax Serial Terminal and objects of their shape are passed through the debugger; other serial code is not) - or the P1 was reset, or the program stopped the debugger\'s cog or changed the clock.';
    const fail = e => { const m = e && e.message || String(e); if (m === 'The debugging session is over.') return; if (m === 'NOANSWER') { quiet(); build.setStatus(LOST, 'err'); return; } if (m === 'BUSY') { build.setStatus(BUSY, 'err'); return; } say(m, 'err'); };
    // (v259-pre6) SOLVE's working line, on the silicon: what the session's solver knows of the line the cog shown stands in (st.solve)
    // (v259-pre8) TWO DEBUGGERS AT ONCE - the Virtual P1's and this one: THE KEYS, THE MARKED LINE, THE CALL PATH, THE HOVER AND VALUES ARE OF THE ONE
    // LAST WORKED (Chip, 21 Dec 2026: "The single-step and solver are not working!" - a session left open on the board, stopped where no
    // step ends, had F7 and Ctrl+F7 and hid the Virtual P1's working line). front: this one, unless the Virtual chip was started or worked since.
    // (v262-pre1, lane 3; his finding of 25 Dec) WHICH DEBUGGER IS IN FRONT IS ONE THING NOW, window.spinPanel.front() (src/debugview.js): this one was "in front" whenever
    // no Virtual run was alive, whatever was looked at - a real P1 running free then took F7 and did nothing with it. It is in front when its panel was last put there.
    const mine = () => !!S && window.spinPanel.front() === 'real';
    const setFront = on => window.spinPanel.toFront(on ? 'real' : 'virtual');
    let solved = null; const vSolve = ed.solveView;
    const planOf = (st, f) => { if (!st || st.pasm || depth || !st.solve || !f) return null; let t = ''; try { t = source(f.file) || ''; } catch (e) {} const p = t && SolveView.plan(t.split(/\r?\n/), f.line - 1, st.solve, 'p1'); return p ? { ...p, file: f.file } : null; };
    ed.solveView = () => { if (!mine()) return vSolve ? vSolve() : null; if (!solved || ed.debugLine !== solved.line) return null; const here = (proj() && proj().activeName()) || solved.file; return base(here) === base(solved.file) ? solved : null; };
    // (v259-pre8) the strip over the code: who called whom (src/callpath.js). A caller pressed there is a caller pressed in the panel's list
    const placed = F => { const kids = pb => { const b = S.bin, w = a => b[a] | b[a + 1] << 8, nm = b[pb + 2], K = []; for (let k = 0; k < b[pb + 3]; k++) K.push([w(pb + 4 * (nm + k)), w(pb + 4 * (nm + k) + 2)]); return K; }, w = a => S.bin[a] | S.bin[a + 1] << 8;
      return ObjPlace(ObjWays({ pb: w(6), vb: w(8) }, kids), ObjWho(F.map(q => ({ file: q.file, line: (q.line || 0) - 1, mline: q.method && q.method.line ? q.method.line - 1 : -1, pb: q.pbase & 0xFFFC, vb: q.vbase })), kids)); };
    // (v259-pre15) for the app map: where the stopped cogs are - a running cog's place is not known here
    const cogsAt = () => { const L = []; for (const q of S.stopped.values()) { const f = (q.frames || [])[0]; if (f && f.file) { const p = placed(q.frames.filter(x => x.file))[0]; L.push({ cog: q.cog, file: p.file, line: p.line, way: p.way }); } } for (const q of S.pstopped.values()) if (q.file && q.line) L.push({ cog: q.cog, file: q.file, line: q.line - 1, pasm: true }); return L.sort((a, b) => a.cog - b.cog); };
    const path = st => { if (!window.spin2calls) return; if (!st) { spin2calls.running('real'); return; }
      const F = !st.pasm && Array.isArray(st.frames) ? st.frames : null, ok = F && F.length && F.every(q => q.file);
      spin2calls.stop({ from: 'real', real: true, cog: st.cog, sel: ok ? depth : 0, more: ok && F.length >= 48, note: ok ? '' : st.pasm ? 'PASM' + (st.file ? ` · ${st.file} : ${st.line}` : '') : 'not in a method of the program',
        // (which object each is in: the program's own tables, as they were compiled)
        calls: ok ? placed(F) : null, select: i => { depth = i; shownAt = ''; render(); }, cogs: cogsAt(), toCog: c => { if (S && S.stopOf(c)) { setFront(true); sel = c; depth = 0; shownAt = ''; render(); } } }); };
    // (v260-pre22) A REDRAW IS NOT A MOVE: since pre10 the panel is drawn again after a value is written, and each drawing took the editor back to the
    // stopped line - a value typed on a line further off scrolled away under the hand. The line is shown when the place is a new one, or was asked for.
    let shownAt = '';
    const setLine = st => { if (S && !mine()) return; path(st); let f = st && (st.pasm ? (st.line ? st : null) : st.frames[depth]); solved = planOf(st, f); if (solved && solved.fx.length) { const P = solved; P.wait = Promise.resolve().then(() => SolveView.said(P, q => SolveView.place(q.name) ? S.rd(SolveView.place(q.name).a, SolveView.place(q.name).n).then(b => SolveView.hubValue(b, 0, b.length)) : Promise.resolve(realValue(P.line, q.word, { kind: '', e: 0, rest: q.rest })).then(SolveView.valueOf))).then(() => { if (solved === P) ed.requestDraw(); }); } if (solved && solved.line !== f.line - 1) f = { ...f, line: solved.line + 1 }; { const at = f ? [seq, st.cog, depth, f.file, f.line].join('|') : ''; if (at && at === shownAt) { ed.requestDraw(); return; } shownAt = at; } if (proj()) proj().setDebugLine(f ? f.file : null, f ? f.line - 1 : null, f && !st.pasm && depth === 0 && Array.isArray(st.frames) ? st.frames.map(q => ({ file: q.file, line: (q.line || 0) - 1, mline: q.method && q.method.line ? q.method.line - 1 : -1, id: st.cog + '|' + q.dbase + '|' + q.pbase + '|' + (q.method ? q.method.name || q.method.at : '') })) : null); else ed.setDebugLine(f ? f.line - 1 : null); ed.debugCaller = !!f && !st.pasm && depth > 0; };

    // PASM cogs under the monitor too? (remembered; off: the build is the one without it, 0.5 KB smaller)
    const pasmBox = $('tb-p1pasm');
    const wantPasm = () => pasmBox ? pasmBox.checked : false;
    if (pasmBox) { try { pasmBox.checked = localStorage.getItem('spin2.p1dbg.pasm') === '1'; } catch (e) {} pasmBox.addEventListener('change', () => { try { localStorage.setItem('spin2.p1dbg.pasm', pasmBox.checked ? '1' : '0'); } catch (e) {} }); }
    // (Shift held as the Debug button is clicked: stop at the program's first statement)
    let shift = false; { const tb = $('tb-p1debug'); if (tb) tb.addEventListener('click', e => { shift = e.shiftKey; }, true); }
    // (v230-pre3) THE CAPTURE'S SAMPLES: how many longs of hub memory a download sets aside for them - the person's choice (the list in the
    // Pins part; kept between visits), 200 if they have made none, cut to what the P1's memory holds beside the program
    const wantSamples = () => { let n = 0; try { n = +localStorage.getItem('spin2.p1dbg.samples'); } catch (e) {} return n >= 10 ? Math.round(n) : 200; };
    const setSamples = n => { try { localStorage.setItem('spin2.p1dbg.samples', String(n)); } catch (e) {} };
    async function start({ paused = shift, pasm: asPasm, samples: asSamples } = {}) {
      shift = false;
      if (asPasm !== undefined && pasmBox) pasmBox.checked = !!asPasm;      // (the real_board tool says which build; the box shows it, the person's remembered choice is not changed)
      if (starting) return false;
      starting = true;
      try {
        if (S) quiet();
        const r0 = await build.ensureCompiled({ p1: true });           // the program's own errors, shown as ever
        if (!r0) return false;
        if (r0.chip !== 'p1') { build.setStatus('The debugger on a real chip is for a P1 program (a .spin file); a P2 program has DEBUG and the P2 debugger.', 'err'); return false; }
        const g = await build.gatherTop();
        if (g.missing.length) { build.setStatus('Missing: ' + g.missing.join(', '), 'err'); return false; }
        build.setStatus('Building ' + g.top + ' with the debugger…', 'busy');
        const pasm = wantPasm();
        const asked = asSamples >= 10 ? Math.round(asSamples) : wantSamples(); let samples = asked, b, r, link, fin, probe = false;
        const noBuild = () => { const row = (r.rows || []).find(x => x.severity === 'error'); build.setStatus('With the debugger beside it (about 1.5 KB) the program did not build: ' + (row ? (row.file && row.file !== b.top ? row.file + (row.line ? ' line ' + row.line : '') + ': ' : '') + row.text : 'see Compile'), 'err'); return false; };
        // (the samples asked for may be more than the P1's memory holds beside this program: then it is built with the fewest to learn how
        // many there is room for, and built again with that many)
        for (let fit = 0; ; fit++) {
          b = P1Debug.build(g.top, g.sources, { pasm, samples });
          let built = true;
          for (let pass = 0; pass < 2; pass++) {
            if (b.error) { build.setStatus(b.error, 'err'); return false; }
            r = await build.compileSources(b.sources, b.top, {});
            if (!r.ok) { built = false; break; }
            link = P1Debug.linkFor(r.binary);
            if (link.error) { build.setStatus(link.error, 'err'); return false; }
            if (link.baud === 115200 || pass) break;
            b = P1Debug.build(g.top, g.sources, { baud: link.baud, pasm, samples });
          }
          if (!built) { if (fit === 0 && samples > 10) { probe = true; samples = 10; continue; } return noBuild(); }
          samples = b.samples;
          fin = P1Debug.finish(r.binary, r.map, { pasm });      // (the kernel's image goes into the download's stack space)
          if (fin.error) { const less = samples - Math.ceil((fin.over || 1e9) / 4); if (fit > 2 || less < 10) { build.setStatus(fin.error, 'err'); return false; } samples = less; probe = false; continue; }
          if (probe) { probe = false; const most = Math.min(asked, samples + (fin.free >> 2)); if (most > samples) { samples = most; continue; } }
          break;
        }
        let out = null;
        const s = new P1Debug.Session({ binary: r.binary, map: SolveView.mark(r.map, source, true), shims: b.shims, source, pasm, samples, Solver: typeof Solver !== 'undefined' ? Solver : null, timeout: window.__p1dbgTimeout, scale: window.__p1dbgTimeout ? 14 : 1, autoGap: window.__p1dbgTimeout ? 200 : 0, write: bytes => dl.dbgLink.write(bytes),
          text: bytes => { if (out) out.push(...bytes); }, changed: () => { if (S === s) changed(); }, log: t => console.warn('P1 debugger:', t) });
        const filter = bytes => { lastRx = Date.now(); out = []; s.feed(bytes); const o = out; out = null; return new Uint8Array(o); };      // (lastRx: when the board last spoke - see end())
        const ok = await dl.dbgLink.load({ binary: fin.binary, top: g.top }, link.baud, filter, c => { s.key(c).catch(() => {}); });
        if (!ok) return false;
        if (window.spin2calls && spin2calls.live) spin2calls.live('real', true);      /* (lane 3, G: the call path's room is there from the session's start - src/callpath.js) */
        srcKey = build.sourceKey(g.top); srcTop = g.top; editedNow = false; stepped = false; S = s; window.spinPanel.toFront('real'); info = { top: g.top, size: r.binary.length, plain: r0.binary.length, link, shims: b.shimNames, samples, asked, most: samples + (fin.free >> 2) };      // (most: what the P1's memory would hold for this program - the kernel's parked 2 KB above it stay the stack's)
        sel = -1; stepFor = -1; lastW = null; depth = 0; prev = {}; cap = null;      // (v260-pre25: these four stood behind the comment above since v230-pre3 and did nothing - a new session marked values "changed" against the last one's and kept its capture)
        { const bp = $('buildpanel'); let his = false; try { his = !!localStorage.getItem('spin2.bph'); } catch (e) {} /* (lane 3, comfort I: a height the person dragged is kept - src/sidegrip.js) */ if (bp && bp.offsetHeight < 300 && !his) bp.style.height = Math.max(240, Math.min(window.innerHeight * 0.45, 360)) + 'px'; }      // (room for the panel beside the Terminal)
        pinSeq = -1; pane.innerHTML = ''; pane.hidden = true; bar.hidden = false; render(); if (window.spin2panes) { window.spin2panes.apply(); if (window.spin2panes.state.pins) setPins(true); }
        say('Starting the debugger…');
        s._wantFrom(wList());      // (the watch marks: each PASM cog gets its program's as it starts)
        await s.start(bpList(), { paused });
        let okN = 0;
        const pm = !pasm ? '' : !s.images.length ? ' · PASM: no program with an ORG' : ' · PASM: ' + s.images.map(im => { const L = im.lines.find(x => x.label) || im.lines[0]; return (L.label || 'line ' + L.line) + (im.ok ? (okN++ < 15 ? '' : ' not debugged (the debugger takes fifteen PASM programs: this is one more)') : ' not debugged (' + im.why + ')'); }).join(', ');      // ((v232-pre5) the sixteenth and on were left out without a word)
        // (lane 3; the newcomer, FINDINGS-9: "two sizes for one program - Sending 4,448 bytes to RAM... and then 1,648 bytes") BOTH ARE RIGHT AND THEY WERE NOT TOLD APART: the
        // download's line counts what goes over the wire - this program and, parked beyond it, the kernel that then moves into a cog and costs the program nothing (src/p1debug.js
        // finish). This line says what the program takes OF THE P1'S MEMORY, which is the number to read.
        build.setStatus(`✓ ${g.top} on the P1 with the debugger — ${r.binary.length.toLocaleString()} bytes of its memory (${(r.binary.length - r0.binary.length).toLocaleString()} are the debugger's), ${link.baud.toLocaleString()} baud${link.auto ? ' (an RC clock: the debugger measures its bit time)' : ''}${info.shims.length ? ' · ' + info.shims.join(', ') + ' prints through it' : ''}${pm}${samples < asked ? ` · the capture holds ${samples.toLocaleString()} samples, not ${asked.toLocaleString()}: the P1's memory has no room for more beside this program` : ''}`, 'ok');
        changed();
        return true;
      } catch (e) { fail(e); return false; } finally { starting = false; }
    }
    // the session is dropped without a word to the chip (a reset, a new load, or it never answered)
    function quiet() {
      const was = mine(); if (S) S.close(); S = null; dl.dbgLink.end(); if (window.spin2calls) spin2calls.end('real'); window.spinPanel.frontChanged();
      bar.hidden = true; pane.hidden = true; pinsOpen = false; pinsPut(); if (window.spin2panes) setTimeout(() => window.spin2panes.apply(), 0); { const pb = $('p1d-pins'); if (pb) pb.classList.remove('on'); } if (was) { setLine(null); if (window.spin2vp2 && spin2vp2.repaint) spin2vp2.repaint(); } window.spin2runstate.set(stateRow, null);
    }
    // (lane 3; the newcomer, FINDINGS-9: "after End debugging the Terminal's first line is gone and four lines of junk stand in its place") THE DEBUGGER'S LAST WORDS ARE NOT
    // SHOWN AS TEXT: as the cogs are let go the kernel still reports them, and Values may have a read on the wire - those frames came after the session had let the port go
    // and went into the Terminal as they were (a 16 among them is the Terminal's "clear": the first line went; the rest stood as "p", a box, "H"). The session keeps
    // taking its frames out until the board has been quiet for a moment (150 ms; 1.5 s at most), and only then lets go. Nothing can be pressed meanwhile.
    let lastRx = 0;
    async function end() { const s = S; if (!s) return; busy = true; try { try { await s.detach(); } catch (e) {} const k = window.__p1dbgTimeout ? 4 : 1, t0 = Date.now(); while (S === s && Date.now() - t0 < 1500 * k && Date.now() - Math.max(lastRx, t0) < 150 * k) await new Promise(r => setTimeout(r, 30)); } finally { busy = false; } if (S === s) { quiet(); build.setStatus('Debugging ended: the breakpoints are out and the program runs on (Stop resets the P1).', 'ok'); } }

    function changed() {
      if (!S) return;
      if (S.pnote) { build.setStatus(S.pnote, 'ok'); S.pnote = ''; }
      // (v262, lane 3; HIS WORD OF 26 DEC 00:59, rules 18 and 19) THE PANEL STAYS WITH ITS COG: through a Step of that cog (it is not stopped while it runs to its next
      // statement - the panel went to the first cog that was, and the cog being followed was gone), and under Auto-continue, where the chosen cog is the one watched.
      if (S.stopOf(stepFor)) stepFor = -1;      // (the step is over: it is there again)
      if (!S.stopOf(sel) && !stepHolds() && !(keepOn() && sel >= 0)) { const all = [...S.stopped.keys(), ...S.pstopped.keys()]; sel = all.length ? all[0] : -1; depth = 0; }
      // (rule 19) under Auto-continue a change that is not the watched cog's (another cog stopped, or was sent on) draws nothing: the panel is the watched cog's, and
      // a drawing of it that is under way is not thrown away for it (with eight cogs at one breakpoint it never finished: the panel stayed on "waiting")
      // They are sent on in one request, AT MOST EVERY 40 ms: a cog in a short loop is back at its breakpoint within a millisecond of being sent on, and seven of them
      // would fill the wire - and this page's time - with their stops, leaving the watched cog's drawing to wait its turn among them.
      if (keepOn() && sel >= 0 && (S.stopOf(sel) || null) === lastW) { if (!keepSoon) keepSoon = setTimeout(() => { keepSoon = 0; keepGoing(); }, 40); return; }
      seq++; render().then(keepGoing, () => {});
    }
    let lastW = null, keepSoon = 0;      // (the watched cog's stop at the last drawing: null - it was not stopped)
    // (v226-pre11) KEEP GOING: a stop at one of the person's breakpoints is drawn and the cog sent on by itself (not a stop that a
    // step made, nor one a Pause asked for)
    const keepBox = $('p1d-keep'); let stepped = false, keeping = false, keepRetry = 0;
    // (rule 18) stepFor: the cog whose Step is under way. It holds the panel until that cog stops again. (rule 19) keepOn: Auto-continue is at work - ticked, breakpoints set, and no step or Pause of the person's own standing.
    let stepFor = -1, keptSt = null, keptT = 0; const flashTill = new Array(8).fill(0);
    const stepHolds = () => !!S && sel >= 0 && stepFor === sel;      // (until that cog stops again - changed() - or the person chooses, continues, pauses or ends. Not for a time: with windows alive a Step took longer than any time, and the panel went to another cog)
    const keepOn = () => !!(S && keepBox && keepBox.checked && !stepped && !(S.step && S.step.kind !== 'peek') && S.user.size + S.puser.length > 0);
    // a cog that is not the watched one stopped and was sent on: its chip flashes (so the program is seen to be alive), in the panel as it is and in the next drawing of it
    // (a cog in a short loop stops many times a second: its chip is lit 150 ms and then dark as long at least, so it is seen to flash and not to stand lit)
    const flashAt = new Array(8).fill(-1e9), chipOf = c => pane.querySelector('.dbg-cog[data-cog="' + c + '"]');
    const flash = c => { const now = performance.now(); if (now - flashAt[c] < 320) return; flashAt[c] = now; flashTill[c] = now + 150; const e = chipOf(c); if (e) e.classList.add('hit'); setTimeout(() => { const e2 = chipOf(c); if (e2) e2.classList.remove('hit'); }, 160); };
    async function keepGoing() {
      if (!S || !keepBox || !keepBox.checked || keeping || stepped) return;
      // (v227-pre31) SOMETHING IN THE WAY FOR A MOMENT (a hover's look holding a cog, a draw not finished): TRY AGAIN SOON. Without
      // this the stop that came just then was never sent on - nothing else calls here until the next change, and there is none
      // while the cog waits (found by the check of a hover on a called method's parameter: it stalled after a few stops).
      const again = (ms = 150) => { clearTimeout(keepRetry); keepRetry = setTimeout(keepGoing, ms); };
      if (busy || S.step) { again(); return; }
      const s = S, mineOf = c => { const st = s.stopped.get(c), ps = s.pstopped.get(c); return !!(st && s.userAt(st.at, st.cog)) || !!(ps && s.puserAt(ps)); }, at = () => [...s.stopped.keys(), ...s.pstopped.keys()].filter(mineOf);
      if (!at().length) return;
      // (v262, lane 3; HIS WORD OF 26 DEC 00:59, rule 19) THE CHOSEN COG IS THE ONE WATCHED: the other cogs' stops are sent on at once, without the panel - their chips
      // flash; the watched cog's stop is drawn, stands a moment and is sent on. (All were shown, whichever came: with eight cogs at one breakpoint the cog a person had
      // chosen was on the panel for one stop in four.)
      // Both in one pass, the others first and in one request: with seven cogs coming to the breakpoint again and again there is no moment at which none of them stands
      // there (the watched cog stood 3.8 s waiting for one, measured).
      const others = at().filter(c => c !== sel), w = mineOf(sel); let goW = false;
      if (w && drawn === seq && !editing) { const q = s.stopOf(sel); if (keptSt !== q) { keptSt = q; keptT = performance.now(); } goW = performance.now() - keptT >= 120; }      // (shown, and it has stood its moment)
      const list = goW ? [...others, sel] : others;
      if (list.length) {
        keeping = true;
        try { for (const c of others) flash(c); const sp = list.filter(c => s.stopped.has(c)); if (sp.length) await s.goCogs(sp); for (const c of list) if (s.pstopped.has(c) && S === s) await s.pgo(c); }
        catch (e) { fail(e); } finally { keeping = false; }
      }
      if (S === s && at().length) again(w && !goW ? 50 : 150);      // (the watched cog's moment; cogs that stopped meanwhile)
    }
    // (v227-pre25) THE STATE, for the badge over the bar (src/runstate.js) - the same words as the Virtual chips'
    // (v262, lane 3; his word of 25 Dec 22:39, reading 6: src/runstate.js) THE SESSION'S CODE WAS EDITED: asked a moment after each change of the text, said in the state's
    // row - the same words as on the Virtual chips. The session goes on as it is.
    let srcKey = '', srcTop = '', editedNow = false, editedT = 0;
    ed.on('change', () => { clearTimeout(editedT); editedT = setTimeout(() => { const e = !!S && !!srcTop && build.sourceKey(srcTop) !== srcKey; if (e === editedNow) return; editedNow = e; showState(); }, 300); });
    const stateRow = $('p1d-state'); let stepT = 0, stepTo = 0;      // (v259-pre8: when a step was sent - one that does not come back says what to do)
    function showState() {
      if (!S) { window.spin2runstate.set(stateRow, null); return; }
      const s = S, st = s.stopOf(sel), keep = !!(keepBox && keepBox.checked) && !stepped && !(s.step && s.step.kind !== 'peek');      // (v262: a look that Values takes is not a step - the row said RUNNING for its moment)
      const left = s.byAi ? 'An AI assistant started this session. ' : '';      // (v259-pre8: so nobody wonders who left it)
      const next = st && solved && solved.next ? `next: ${solved.next}${solved.call ? ' (Step & Solve goes into it)' : ''}` : '', can = (left + next).trim();      // (v260-pre29: the buttons and their keys are in each button's hover, not told again here)
      const at = st ? `cog ${st.cog}${st.pasm ? ' (PASM)' : ''} · ${st.file || '?'} line ${st.line || '?'}` : '';
      const mine = st && (st.pasm ? s.puserAt(st) : s.userAt(st.at, st.cog));
      let r;
      if (!s.step && !st && stepHolds()) r = { kind: 'busy', label: 'STEPPING', hint: `Cog ${sel} has not come to its next statement yet. Pause (F5), or click another cog's chip.` };      // (rule 18)
      else if (s.step && s.step.kind !== 'peek' && !st) r = { kind: 'busy', label: s.step.kind === 'pause' ? 'PAUSING' : 'STEPPING', hint: s.step.kind === 'pause' ? 'Each Spin cog stops at its next statement. A PASM cog stops only at a breakpoint.' : performance.now() - stepT > 2000 ? `Cog ${s.step.cog} has come to no next statement yet: it waits, or it is in a loop with nothing in it. Pause (F5), or End debugging; the breakpoints work meanwhile.` : `Cog ${s.step.cog} is running to its next statement.` };
      else if (keep && (mine || !st) && s.user.size + s.puser.length > 0) r = { kind: 'keep', label: 'RUNNING · SHOWING EACH STOP', where: st ? at : sel >= 0 ? 'waiting for cog ' + sel : '', hint: 'Auto-continue: the chosen cog\'s stops are shown and sent on; the others go on (their chips flash). Untick it to stay at a stop · Pause (F5)' };
      else if (st) r = mine ? { kind: 'break', label: 'AT A BREAKPOINT', where: at + (st.bp && st.bp.err ? '' : BpCond.stopText(st.bp)), hint: can } : { kind: 'paused', label: 'PAUSED', where: at + (stepped ? ' · after a step' : ''), hint: can };
      else r = { kind: 'running', label: 'RUNNING', where: 'on the P1',
        hint: 'Pause (F5) stops each Spin cog at its next statement · click a line\'s number for a breakpoint · hover a VAR or DAT name for its value now' };
      if (editedNow) { r.note = window.spin2runstate.EDITED; r.noteTip = window.spin2runstate.editedTip('End debugging, then Debug,'); }
      window.spin2runstate.set(stateRow, r);
    }
    // (v229-pre1) ticked AT a stop at a breakpoint: that stop is sent on too (the badge said RUNNING - SHOWING EACH STOP at once,
    // and nothing ran until Continue was pressed - found on the QuickStart, 1 Dec 2026)
    // (v262, rule 19) ticked or unticked: THE ROW OF CHIPS IS DRAWN ANEW AT ONCE - under Auto-continue every cog's chip is pressed, to choose who is watched, and says so
    // in its hover. (With the panel's next drawing only, a press on a chip right after the tick did nothing: on a busy wire that drawing is a moment away.)
    const chipsNow = () => { const old = S && pane.querySelector('#p1d-cogs'); if (!old) return; const note = old.querySelector('.dbg-cognote'), back = window.spinPanel.hold(pane); old.outerHTML = chips(S, note ? note.textContent : ''); back(); };
    if (keepBox) keepBox.addEventListener('change', () => { showState(); if (S) { shownAt = ''; chipsNow(); render().then(keepGoing, () => {}); } });      // (v262: drawn again - under Auto-continue every cog's chip is pressed, to choose who is watched)
    // (v260-pre29) a stop: THE PLACE IS SAID ONCE, IN THE BADGE. The bar's own line is for what happens (starting, pausing, a cog that does not answer);
    // the panel's title keeps the program's name, or says why a breakpoint's condition could not be worked out
    let saidSeq = -1;      // (once a stop: a drawing after a value was set leaves what the setting said)
    const said = st => { if (saidSeq === seq) return; saidSeq = seq; statusEl.textContent = statusEl.title = ''; build.setStatus(st.bp && st.bp.err ? '⏸ ' + BpCond.stopText(st.bp).replace(/^[\s—·,:-]+/, '') : '⏸ ' + (info ? info.top : st.file || ''), st.bp && st.bp.err ? 'err' : 'busy'); };
    let holdT = 0, holdTill = 0;      // (Solve, a press: what is shown stays until the cog stops again - or half a second is over - so nothing jumps)
    async function render() {
      // (v262, lane 3, G: ONE timer, and none once the cog has stopped - each drawing held back left its own, and each drew the panel once more half a second after
      // the stop had been drawn: the same picture again, but a text marked in it was lost and a hover's hint closed)
      if (S && holdTill && S.stopOf(sel)) { holdTill = 0; clearTimeout(holdT); }      // (it has stopped)
      if (S && holdTill && !S.stopOf(sel)) { const left = holdTill - performance.now(); if (left > 0) { clearTimeout(holdT); holdT = setTimeout(render, left + 5); return; } }
      showState();
      if (!S) return;
      lastW = S.stopOf(sel) || null;
      if (editing) { editing.again = true; return; }      // (a value is being typed into the panel: drawn again when that ends)
      const s = S, st = s.stopOf(sel), stepping = !!s.step, mine = ++render.n, any = c => s.stopOf(c);
      const standing = s.stopped.size + s.pstopped.size > 0 && !(stepping && s.step.kind === 'pause') && !keepOn();      // (rule 18: the shown cog steps and others stand stopped - the button sends them on, so it says so)
      runBtn.textContent = st || standing ? 'Continue' : stepping && s.step.kind === 'pause' ? 'Pausing…' : 'Pause';
      for (const id of ['p1d-step', 'p1d-over', 'p1d-solve', 'p1d-stepsolve', 'p1d-out']) $(id).disabled = !st || busy || (id === 'p1d-out' && !!st.pasm);
      { const kl = $('p1d-keep-label'); if (kl) kl.classList.toggle('na', s.user.size + s.puser.length === 0); }      // (v228-pre6: Auto-continue acts at breakpoints - with none set it is dimmed; it can still be ticked ahead)
      { const wb = $('p1d-watch'); if (wb) { wb.hidden = !s.pasm; wb.disabled = !st || !st.pasm || busy; wb.textContent = st && st.pasm && st.probe ? 'Unwatch' : 'Watch'; } }
      setLine(st || null); showState();      // (again: what Solve does next is known now)
      if (!st) {
        say(stepping ? (s.step.kind === 'pause' ? 'Pausing: each Spin cog stops at its next statement…' : `Cog ${s.step.cog} is running to its next statement…`) : 'Running. Click a line\'s number for a breakpoint; hover a VAR or DAT name for its value now.');
        { const bs = $('bp-status'); if (bs && /^\s*⏸/.test(bs.textContent)) build.setStatus('Running on the P1 with the debugger.', 'ok'); }      // (not the last stop's message)
        const wh = s.pasm && (s.pwatches.length || (s.pwant || []).length) ? watchHtml(s) : '';
        if (wh && !stepping) say('Running, watched: ' + s.pwatches.map(ps => `cog ${ps.cog} (PASM) gives ${ps.probe.regs.length} register${ps.probe.regs.length > 1 ? 's' : ''} as it passes line ${ps.probe.line}`).join('; ') + '. Pause stops it there.');
        // (rules 18 and 19) the cog shown is not stopped, but it is still THE cog: its Step is under way while others stand stopped, or it is the one Auto-continue
        // watches - the row of chips stays, so another cog can be chosen (and, under Auto-continue, the chips of the cogs that stop are seen to flash)
        const row = sel >= 0 && (keepOn() || (stepHolds() && s.stopped.size + s.pstopped.size > 0)) ? chips(s, keepOn() ? 'waiting for cog ' + sel : 'cog ' + sel + ' is stepping') : '';
        pane.hidden = !wh && !row; if (pane.hidden) pane.innerHTML = ''; else { const back = window.spinPanel.hold(pane); pane.innerHTML = row + wh; drawn = seq; if (row) chipsWire(); back(); } pinsPut();
        return;
      }
      if (st.pasm) return renderPasm(s, st, mine);
      const f = st.frames[depth] || st.frames[0];
      // (v260-pre29) the badge says where; the title keeps the file's name, or why a breakpoint's condition could not be worked out
      said(st);
      // (v260-pre29) the same pieces, in the same order, as the Virtual chips' panels (window.spinPanel, src/debugview.js). The call stack is the strip over the code.
      // (v260-pre33) a caller looked at: the pointers are its frame's too (PCURR: where it goes on), the stack's top the cog's; a local array has its elements
      const Q = window.spinPanel, text = f ? (() => { try { return source(f.file) || ''; } catch (e) { return ''; } })() : '', fr = f ? Q.p1Frame(text, f.method.line, f.method.locals) : null;
      let vars = [];
      try { if (f) { for (const x of fr.rows) await s.need(f.dbase + x.off, Math.min(x.count, 8) * 4); vars = await s.vars(st, depth); } } catch (e) { if (S === s) fail(e); return; }
      if (S !== s || mine !== render.n) return;
      const next = {}, chg = (k, t) => { const was = marksOf()[k]; next[k] = t; return was !== undefined && was !== t; }, up = depth > 0 && f ? f : null;
      let h = chips(s, '') + Q.line(f ? srcLine(f.file, f.line) || ' ' : '', f ? `${f.file} line ${f.line}` : '', !!up, 'not in a method of the program');
      h += Q.pointers('p1', st.cog, [['PBASE', (up ? up.pbase : st.pbase) & 0xFFFC], ['PCURR', up ? up.pc + 1 : st.at], ['VBASE', up ? up.vbase : st.vbase], ['DBASE', up ? up.dbase : st.dbase], ['DCURR', st.dcurr]].map(([n, v]) => [n, v & 0xFFFF, !up && chg('q' + st.cog + ':' + n, v)]));
      if (f) {
        const long = a => (s.mem[a] | s.mem[a + 1] << 8 | s.mem[a + 2] << 16 | s.mem[a + 3] << 24) | 0;
        h += Q.head('Locals \u00b7', f.name) + '<table>' + fr.rows.map(x => { const addr = (f.dbase + x.off) & 0xFFFF, one = x.count === 1, vals = []; for (let e = 0; e < Math.min(x.count, 8); e++) vals.push(long(addr + e * 4)); const t = vals.join(', ') + (x.count > vals.length ? ', …' : '');
          return Q.row({ name: x.name, addr, cog: st.cog, idx: one ? '' : `[${x.count}]`, text: t, hx: one ? hex(vals[0]) : '', kind: x.kind, changed: chg('l' + f.dbase + ':' + x.off, t), set: one ? 'h:' + addr + ':4' : '' }); }).join('') + '</table>';
        const where = v => { const m = new RegExp('\\b' + v.name + '\\b', 'i').exec(text); return m ? m.index : 1e9; };      // (in the order declared: the compiler places longs, then words, then bytes)
        if (vars.length) h += Q.head('VAR \u00b7', f.file) + '<table>' + vars.map(v => [where(v), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => { const t = v.values.join(', ') + (v.count > v.values.length ? ', …' : '');
          return Q.row({ name: v.name, addr: v.addr & 0xFFFF, cog: st.cog, idx: v.count > 1 ? `[${v.count}]` : '', text: t, hx: v.count === 1 ? hex(v.values[0], v.size * 2) : '', changed: chg('v' + v.addr, t), set: v.count === 1 ? 'h:' + v.addr + ':' + v.size : '', tip: `hub ${hex(v.addr, 4)}: ${v.count > 1 ? v.count + ' ' : ''}${['', 'byte', 'word', '', 'long'][v.size]}${v.count > 1 ? 's' : ''}` }); }).join('') + '</table>';
      }
      prev = { ...prev, ...next };
      { const back = window.spinPanel.hold(pane); pane.innerHTML = h; pane.hidden = false; drawn = seq; chipsWire(); window.spinPanel.fit(pane); back(); }
      pinsPut();
    }
    // (v260-pre29) the cog chips stand at the top of the panel, as the Virtual chips' do (they were in the bar)
    const KERN = 'cog 7 is the debugger\'s own: its kernel always runs there. It cannot be stopped or looked into; a program that starts or stops cog 7 itself cannot be debugged.';      // (lane 3: every hover of the debugger under 200 characters - STYLE-GUIDE 7)
    // (v262, rules 18 and 19) a cog that stands at a breakpoint of the person's while another cog has the panel has its chip lit (class hit, as on the Virtual chips); under
    // Auto-continue every cog's chip is pressed - to choose whose stops are watched - and one that just stopped and was sent on is lit for a moment
    const chips = (s, note) => { const k = keepOn(), now = performance.now(); return window.spinPanel.cogs([0, 1, 2, 3, 4, 5, 6, 7].map(c => { const q = s.stopOf(c), bp = !!q && c !== sel && (q.pasm ? s.puserAt(q) : s.userAt(q.at, q.cog)), lit = k ? now < flashTill[c] : bp;
      return c === 7 ? { tip: KERN, cls: 'kern', press: false } : { on: !!q, press: true, act: !q && !k ? 'pause this cog alone - the others run on - and show it here' + (s.pcogs.has(c) ? ' (a PASM cog stops at its watch)' : '') : '', cls: lit ? 'hit' : '', tip: `cog ${c}${s.pcogs.has(c) ? ' (PASM)' : ''}: ${q ? 'paused at ' + (q.file || '?') + ' line ' + (q.line || '?') + (bp && !k ? ' - at a breakpoint' : '') : 'not paused'}${k ? (c === sel ? ' - Auto-continue shows this cog\'s stops' : ' - Auto-continue: click to watch this cog\'s stops') : ''}` }; }), sel, note, 'p1d-cogs'); };
    // (v268-pre13; Chip: "I can never go to Cog 1 or Cog 2 until after I hit \"Continue\" and then \"Pause\"" - "Yes, please do.") A PRESS ON THE NUMBER OF A COG
    // THAT IS NOT PAUSED PAUSES THAT COG ALONE AND SHOWS IT: the others are left as they are - running, or stopped where they stand. It did nothing: a real
    // P1's cog can be shown only while it is stopped, and only Pause - which Continue hides while any cog is stopped - stopped the cogs a Step had started.
    const pauseOne = n => act(async s => { build.setStatus(`Pausing cog ${n} alone \u2026`, ''); const r = await s.pauseCog(n); if (S !== s) return;
      if (r === true) { stepped = true; sel = n; stepFor = -1; depth = 0; shownAt = ''; build.setStatus(`Cog ${n} is paused alone; the other cogs are as they were.`, 'ok'); }
      else build.setStatus(r === 'pasm' ? `Cog ${n} runs PASM with no watch: it stops only at a breakpoint, or at a watch (Shift+click a PASM line's number before Debug).` : r === 'busy' ? 'A step is under way: wait for it to end, or press Pause.' : `Cog ${n} did not stop within two seconds: it runs no Spin (not started, or PASM loaded without the PASM box), or it waits that long. The other cogs run on as before.`, 'err'); });
    const chipsWire = () => window.spinPanel.chipsWire(pane, n => { if (!S) return; if (!S.stopOf(n) && !keepOn()) { pauseOne(n); return; } setFront(true); sel = n; stepFor = -1; depth = 0; shownAt = ''; render().then(keepGoing, () => {}); });      // (lane 3: the press is the panel's own - src/debugview.js - and is not lost when the panel is drawn anew under it)
    const srcLine = (file, line) => { let t = ''; try { t = (source(file) || '').split(/\r?\n/)[line - 1] || ''; } catch (e) {} return t.replace(/\t/g, '  ').trim(); };
    // (v260-pre33) the marks of what changed last as long as the stop does: a drawing after a value was set, a caller looked at, another cog shown and this one
    // again, took the drawing before for "the last stop" and the yellow went out. marksOf(): the values as they were before this stop's news (seq)
    let since = {}, sinceSeq = -1; const marksOf = () => { if (sinceSeq !== seq) { sinceSeq = seq; since = prev; } return since; };
    render.n = 0;
    // a PASM cog in its monitor: where it is, the flags, its program's named registers, the cog's own
    const BUSY = 'A PASM cog did not answer: it is inside an instruction that waits (WAITPEQ, WAITVID…), or the program has stopped it (COGSTOP).';
    async function renderPasm(s, ps, mine) {
      said(ps);
      let v = null;
      try { v = await s.pview(ps.cog); } catch (e) { if (S !== s) return; if (e.message === 'BUSY' && !s.pstopped.has(ps.cog)) return;      /* (it was sent on while this was reading: the next drawing has it) */
        if (e.message === 'BUSY') { say(`Cog ${ps.cog} (PASM) is not answering: it is inside an instruction that waits (WAITCNT, WAITPEQ…), or it has been stopped.`); pane.innerHTML = chips(s, 'waiting inside an instruction, or stopped'); chipsWire(); pane.hidden = false; return; } fail(e); return; }
      // (v267; Chip, 29 Dec 2026: "a debug disassembly for the real P1 ... the way the Virtual P1's stopped-cog view shows a PASM cog") THE CODE AS THE COG
      // HOLDS IT: twelve registers about the stop, read from the chip in one request, drawn by the Virtual P1's own function (P1DebugView.codeTable). A place
      // where a breakpoint or a watch is planted shows the PROGRAM'S instruction (ps.planted keeps it; the cog holds the debugger's jump there - v266), and
      // the debugger's own registers at the top of the cog are marked as its own. If the cog does not answer, the view is drawn without the listing.
      let code = '';
      try { const pc = v.pc, im = ps.image; let k0 = -3; if (pc + k0 < 0) k0 = -pc; if (pc + k0 + 11 > 0x1EF) k0 = 0x1EF - 11 - pc; const a0 = pc + k0, longs = await s.pregs(ps.cog, a0, 12);
        if (S !== s || mine !== render.n) return;
        const planted = {}; for (const [a, q] of ps.planted || []) if (a >= a0 && a < a0 + 12) { planted[a] = { raw: longs[a - a0] >>> 0, watch: !!(ps.probe && ps.probe.at === a) }; longs[a - a0] = q.w; }
        const names = {}, rows = im ? im.lines : []; for (const L of rows) if (L.label && L.label[0] !== ':' && names[L.cog] === undefined) names[L.cog] = L.label;
        code = P1DebugView.codeTable({ pc, c: v.c ? 1 : 0, z: v.z ? 1 : 0, names, file: ps.file || '', reg: a => (a >= a0 && a < a0 + 12 ? longs[a - a0] >>> 0 : undefined), planted, own: [ps.probe ? Math.min(ps.probe.base, 0x1E1) : 0x1E1, 0x1EF],
          lineOf: a => { const L = rows.find(x => a >= x.cog && a < x.cog + x.longs); return L ? { line: L.line, data: L.kind !== 'ins' } : null; } });
      } catch (e) { if (S !== s) return; code = ''; }
      if (S !== s || mine !== render.n || !v) return;
      const Q = window.spinPanel, next = {}, chg = (k, t) => { const was = marksOf()[k]; next[k] = t; return was !== undefined && was !== t; };
      let h = chips(s, '') + Q.line(ps.line ? srcLine(ps.file, ps.line) || ' ' : '', ps.line ? `${ps.file} line ${ps.line}` : '') + code + '<h4>PASM</h4><table>'
        + `<tr><td class="n">at</td><td class="v">${hex(v.pc, 3)}</td><td class="h">${esc(v.label)}</td><td class="h"></td></tr>` + Q.row({ name: 'flags', text: 'C=' + (v.c ? 1 : 0) + '  Z=' + (v.z ? 1 : 0), wide: false, changed: chg('pf' + ps.cog, (v.c ? 2 : 0) + (v.z ? 1 : 0)) }) + '</table>';
      // (lane 3, EVERYWHERE ALIKE) A PASM PROGRAM'S NAMED LONG IS THE SAME ROW ON THE THREE CHIPS: the name, its long in hex, the same in decimal, and ITS PLACE in a column of its
      // own (spinPanel.labelRow, as the Virtual P2's and the Virtual P1's DAT labels) under the same head, "DAT labels". It read "acc  1  $00000001" here and
      // "acc  $00000001  1  @$004" on the two Virtual chips, under "Registers" - which on them names the cog's own (PAR, OUTA...): that table is "Registers" here too now.
      // One click turns hex and decimal on all three and the choice is one (the same key). A label of several longs keeps its row of values.
      // (v268-pre12; Chip: "Why does it show \"j\", but not \"bla\"?" - "The Virtual P1 did show it.") EVERY LABEL, in the cog's order: a labelled
      // instruction is a row too - its long and the instruction it is (v.code, src/p1debug.js pview), as the Virtual chips' table has had it.
      const labNames = {}; if (ps.image) for (const L of ps.image.lines) if (L.label && L.label[0] !== ':' && labNames[L.cog] === undefined) labNames[L.cog] = L.label;
      const labs = v.regs.concat((v.code || []).map(k => ({ ...k, ins: true }))).sort((a, b) => a.addr - b.addr);
      if (labs.length) h += Q.head('DAT labels \u00b7', ps.file || '') + '<table>' + labs.map(r => { if (r.ins) { let dis = ''; try { dis = P1Disasm.columns(P1Disasm.disasm(r.value, { names: labNames })).replace(/^\s+/, ''); } catch (e) {} return Q.labelRow({ name: r.name, v: r.value, dis: dis || ' ', place: '@' + hex(r.addr, 3), reg: r.addr, cog: ps.cog, changed: chg('pr' + ps.cog + ':' + r.addr, hex(r.value)), set: 'p:' + ps.cog + ':' + r.addr }); }
        const t = r.values.map(x => String(x | 0)).join(', ') + (r.count > r.values.length ? ', …' : '');
        if (r.count === 1) return Q.labelRow({ name: r.name, v: r.values[0], dis: '', place: '@' + hex(r.addr, 3), reg: r.addr, cog: ps.cog, b0: r.boff, nb: r.bytes, changed: chg('pr' + ps.cog + ':' + r.addr, t), set: 'p:' + ps.cog + ':' + r.addr });
        return Q.labelMany({ name: r.name, count: r.count, values: r.values, reg: r.addr, cog: ps.cog, b0: r.boff, nb: r.bytes, changed: chg('pr' + ps.cog + ':' + r.addr, t) }); }).join('') + '</table>';
      // (v260-pre2) the counters' and the video generator's registers say what they are set to, in words (src/p1win.js sprWords), where a bare number stood
      // (v268, item 1) the cog's own registers: the Virtual P1's table (P1DebugView.sprRows) - the same thirteen rows, notes and hovers
      { const R = {}; for (const [n, x] of v.spr) R[n] = x; h += `<h4>Registers</h4><table>` + P1DebugView.sprRows(R, { cog: ps.cog, freq: (S.bin[0] | S.bin[1] << 8 | S.bin[2] << 16 | S.bin[3] << 24) >>> 0, changed: (n, hx) => chg('ps' + ps.cog + ':' + n, hx), set: n => SPRA[n] ? 'p:' + ps.cog + ':' + SPRA[n] : '' }) + '</table>'; }
      prev = { ...prev, ...next };
      { const back = window.spinPanel.hold(pane); pane.innerHTML = h; pane.hidden = false; drawn = seq; chipsWire(); window.spinPanel.fit(pane); back(); }
      pinsPut();
    }

    // ── (v226-pre11) a value changed from the panel: click it, type the new one (decimal, $hex, %binary), Enter. Esc or a click elsewhere leaves it ──
    const SPRALL = ['PAR', 'CNT', 'INA', 'INB', 'OUTA', 'OUTB', 'DIRA', 'DIRB', 'CTRA', 'CTRB', 'FRQA', 'FRQB', 'PHSA', 'PHSB', 'VCFG', 'VSCL'];      // (v268-pre11: where each of the cog's own registers is - its name goes to the Memory window)
    const SPRA = { OUTA: 0x1F4, DIRA: 0x1F6, CTRA: 0x1F8, CTRB: 0x1F9, FRQA: 0x1FA, FRQB: 0x1FB, PHSA: 0x1FC, PHSB: 0x1FD, VCFG: 0x1FE, VSCL: 0x1FF };
    // (v260-pre33: the field is the panel's own, the same on the three chips - window.spinPanel.edit, src/debugview.js; Tab sets and opens the next)
    // (v261, his word Q1: a value opens on a DOUBLE click, one click flips it hex / decimal, a right click is its menu - the panel's own gestures, src/debugview.js. It opened on the press.)
    window.spinPanel.valueWire(pane, { open: key => { if (S) openSet(key); }, say,
      write: async (key, v, name) => { const [kind, x, y] = key.split(':'); try { await setValue(kind, +x, +y, v); build.setStatus(`${name} set to ${v} (${hex(v >>> 0, kind === 'h' ? +y * 2 : 8)}) in the P1.`, 'ok'); } catch (err) { fail(err); } } });
    // (a press on a value while another is open: that one is left, the panel drawn, and this one opened in the new drawing)
    let leftDrawn = null; const openSet = async key => { if (editing) { const f = pane.querySelector('input.p1d-set'); if (f) f.blur(); if (editing) return; } await leftDrawn;
      const td = [...pane.querySelectorAll('td.val[data-set]')].find(x => x.dataset.set === key); if (!td || !S || editing || busy) return;
      const s = S; editing = { again: false };
      window.spinPanel.edit(pane, td, { num: P1Debug.Session.num, say,
        set: async (key, v, name) => { const [kind, x, y] = key.split(':'); try { if (kind === 'h') await s.setHub(+x, +y, v); else await s.pwrite(+x, +y, v); build.setStatus(`${name} set to ${v} (${hex(v, kind === 'h' ? +y * 2 : 8)}) in the P1.`, 'ok'); } catch (err) { fail(err); } },
        done: () => { const ed0 = editing; editing = null; return leftDrawn = ed0 && S ? render() : null; } });
    };
    async function setValue(kind, a, b, v) { if (!S) return false; if (kind === 'h') await S.setHub(a, b, v); else await S.pwrite(a, b, v); render(); return true; }

    // ── (v226-pre11) a watched PASM cog, running: what it said as it last passed its watch, read again four times a second ──
    const watchVals = new Map();      // cog -> [{ name, addr, value }]
    function watchHtml(s) {
      let h = '';
      // (v232-pre8) a cog that runs a marked program and has NOT its watch yet (the mark was set while it ran: it cannot be reached until it stops) is
      // named here for as long as that is so - the status line said it once, and the next status took it away
      { const wait = []; for (const ps of s.pcogs.values()) { if (s.pstopped.has(ps.cog) || ps.probe || !ps.image) continue; const w = (s.pwant || []).find(p => p.image === ps.image); if (w) wait.push([ps.cog, w.line]); }
        if (wait.length) h += `<div class="dim p1d-wwait">${wait.map(([c, l]) => `cog ${c} runs the program marked on line ${l} and is NOT watched yet`).join('; ')} - a running cog takes its watch when it next stops (a breakpoint in it), or from the start at the next Debug.</div>`; }
      for (const ps of s.pwatches) { const P = ps.probe, V = watchVals.get(ps.cog) || [];
        h += `<h4>PASM · cog ${ps.cog} · running, watched at line ${P.line}</h4><table class="p1d-watch" data-cog="${ps.cog}">` + P.regs.map((r, i) => { const v = V[i] && V[i].addr === r.addr ? V[i].value : null; return `<tr title="register ${hex(r.addr, 3)}: as cog ${ps.cog} last passed line ${P.line}"><td class="n">${esc(r.name)}</td><td class="val" data-w="${i}">${v === null ? '…' : String(v | 0)}</td><td class="h" data-wh="${i}">${v === null ? '' : hex(v)}</td></tr>`; }).join('') + `</table><div class="dim" data-wn="${ps.cog}">Live: read as the cog passes line ${P.line} (which costs it about ${P.clocks} clocks a pass); all of one pass. Pause stops it there.</div>`; }
      return h;
    }
    // (v232-pre5) A COGNEW THAT FOUND NO COG FREE IS SAID. The debugger's kernel has cog 7: a program that needs all eight gets -1 from its last COGNEW
    // under the debugger - and only there - and nothing told of it (Chip, 2 Dec 16:31, of a warning guessed from the source or this: "The runtime
    // solution would be more robust."). The cog that asked leaves a mark in the chip (dbg_fail); it is looked for once a second in a session's first
    // ten seconds, when most programs start their cogs, and every five after - one short exchange - until it is found, and then said: on the status
    // line, on the debugger's bar for as long as the session lasts, and in state() for an AI.
    const COGFAIL = 'A COGNEW found no free cog: that cog was NOT started. The debugger runs in cog 7, so the program has seven cogs here, not eight - without the debugger it would have started.';
    let failS = null, failBorn = 0, failBusy = false, failTick = 0, failFound = null;
    const failShow = () => { let e = $('p1d-cogfail'); const on = !!S && failFound === S; if (!on) { if (e) e.remove(); return; } if (e) return; const bar = $('p1d-bar'); if (!bar) return;
      e = document.createElement('span'); e.id = 'p1d-cogfail'; e.className = 'p1d-cogfail'; e.textContent = '\u26a0 a cog was not started'; e.title = COGFAIL; const end = $('p1d-pins'); if (end && end.parentNode === bar) bar.insertBefore(e, end); else bar.appendChild(e); };
    setInterval(async () => {
      const s = S; if (!s) { if (failS || failFound) { failS = failFound = null; failShow(); } return; }
      if (failS !== s) { failS = s; failBorn = Date.now(); failTick = 0; if (failFound !== s) { failFound = null; failShow(); } }
      if (failFound === s || failBusy || busy || s.step || !s.cogFailed || !(s.failAt >= 0)) return;
      if (Date.now() - failBorn > 10000 && ++failTick % 5) return;
      failBusy = true; try { if (await s.cogFailed() && S === s) { failFound = s; failShow(); build.setStatus(COGFAIL, 'err'); setTimeout(() => { const st = $('bp-status'); if (S === s && st && !/COGNEW found/.test(st.textContent)) build.setStatus(COGFAIL, 'err'); }, 3000); /* (said again if the load's own status came after it: a program starts its cogs in its first milliseconds) */ } } catch (e) {} failBusy = false;
    }, 1000);
    let watchBusy = false;
    setInterval(async () => {
      if (!S || watchBusy || busy || S.step || document.hidden || editing || !S.pasm || !S.pwatches.length) return;
      const s = S; watchBusy = true;
      try { for (const ps of s.pwatches) { const V = await s.pwatched(ps.cog); if (S !== s || !V) return; const was = watchVals.get(ps.cog) || []; watchVals.set(ps.cog, V);
        const t = pane.querySelector(`table.p1d-watch[data-cog="${ps.cog}"]`); if (!t) { if (!s.stopOf(sel)) render(); continue; }
        { const n = pane.querySelector(`[data-wn="${ps.cog}"]`); if (n) n.classList.toggle('stale', !!V.stale); if (n && V.stale) n.textContent = `Cog ${ps.cog} has not passed line ${ps.probe.line} since it was last asked: these are the values it gave then.`; else if (n && /has not passed/.test(n.textContent)) n.textContent = `Live: read as the cog passes line ${ps.probe.line} (which costs it about ${ps.probe.clocks} clocks a pass); all of one pass. Pause stops it there.`; }
        V.forEach((x, i) => { const a = t.querySelector(`[data-w="${i}"]`), b = t.querySelector(`[data-wh="${i}"]`); if (a) { const txt = String(x.value | 0); a.classList.toggle('changed', !!was[i] && was[i].value !== x.value); a.textContent = txt; } if (b) b.textContent = hex(x.value); }); }
      } catch (e) {} finally { watchBusy = false; }
    }, 330);
    // Watch: the stopped PASM cog reports its named registers each time it passes this line, and runs on (the breakpoint here, which would stop it, is taken out); at a stop of a watched cog: the watch is ended
    async function watch(names) {
      if (!S || busy) return false; const s = S, ps = s.pstopped.get(sel); if (!ps) { build.setStatus('Watch is for a PASM cog stopped at a breakpoint - or Shift+click the number of a PASM line before Debug (a blue ring): the cog is then watched there from its start, with no stop.', 'err'); return false; }
      if (!ps.line) { build.setStatus('This cog is not at a line of the program.', 'err'); return false; }
      busy = true;
      try {
        if (ps.probe && !names) { const at = ps.probe.line; markWatch(ps.file, at, false); await marks; watchVals.delete(ps.cog); build.setStatus(`Cog ${ps.cog} (PASM) is no longer watched (the mark on line ${at} is off).`, 'ok'); return true; }
        // the watch is the line's mark (which takes the place of the breakpoint there, that would stop the cog each pass)
        s.watchNames = names && names.length ? names : null;
        if (ps.probe) { markWatch(ps.file, ps.probe.line, false); await marks; }
        const r = markWatch(ps.file, ps.line, true); if (r !== true) { build.setStatus(typeof r === 'string' ? r : 'No watch on this line.', 'err'); return false; }
        await marks;
        const P = ps.probe; if (!P) { if (!/No watch/.test(document.getElementById('bp-status').textContent)) build.setStatus(s.pnote || 'The watch could not be set here.', 'err'); s.pnote = ''; markWatch(ps.file, ps.line, false); await marks; return false; }
        stepped = false; watchVals.delete(ps.cog);
        if (s.pstopped.has(ps.cog)) await s.pgo(ps.cog);
        build.setStatus(`Cog ${ps.cog} (PASM) is watched at line ${P.line}: ${P.regs.map(r => r.name).join(', ')} - live in the panel and on hover; it costs the cog about ${P.clocks} clocks a pass. Pause stops it there.`, 'ok');
        return true;
      } catch (e) { fail(e); return false; } finally { busy = false; if (S) render(); }
    }
    { const wb = $('p1d-watch'); if (wb) wb.addEventListener('click', () => watch()); }

    // ── the pins: now, and a capture over time ──
    let pinNow = null; const SP = '<span class="sp"> </span>';      // (the pins in cells, so the trigger's circles stand over them)
    // the trigger: a circle over each pin, clicked through 0, 1 and x (any); the capture starts when the pins come to be so
    const trig = new Array(32).fill(2), TR = ['0', '1', 'x'], TT = ['low', 'high', 'any'];
    const TN = ['0 (low) - green', '1 (high) - red', 'x (any) - hollow'];
    const trigTip = p => `P${p} is set to ${TN[trig[p]]}.&#10;Click to change: green is 0 (low), red is 1 (high), hollow is x (any).&#10;The capture starts when the green and red pins come to be so, all together.`;
    // (v262, lane 3; HIS WORD OF 25 DEC 22:39, reading 5) THE TRIGGER CHIPS STAND IN TWO ROWS OF SIXTEEN: P31..P16 and, under them, P15..P0 - each row its chips, its pin
    // numbers and its pins' states, a chip over its pin as before. Thirty-two in one row left 9 px for each (the smallest target of the app; a press beside one set its
    // neighbour); in two rows a chip's cell is 20 x 20 px and all of it answers. pinAt(p, line): where pin p's cell stands in the grid (.pins2) - line 1 its chip, 2 the
    // numbers, 3 its state; the lower sixteen three lines further down; a gap's column between the two bytes of a row.
    const pinAt = (p, line) => { const i = 15 - (p & 15); return 'grid-area:' + ((p >= 16 ? 0 : 3) + line) + '/' + (i < 8 ? i + 1 : i + 2); };
    function trigRow() { let h = ''; for (let p = 31; p >= 0; p--) h += `<span class="tr t${TR[trig[p]]}" data-p="${p}" style="${pinAt(p, 1)}" title="${trigTip(p)}"></span>` + (p && p % 8 === 0 ? SP : ''); return h; }
    function trigOf() { let mask = 0, want = 0; for (let p = 0; p < 32; p++) if (trig[p] < 2) { mask |= 1 << p; if (trig[p]) want |= 1 << p; } return { mask: mask >>> 0, want: want >>> 0 }; }
    function trigSay() { const t = []; for (let p = 31; p >= 0; p--) if (trig[p] < 2) t.push('P' + p + '=' + trig[p]); return t.length > 6 ? 'when ' + t.length + ' pins are as set' : t.length ? 'when ' + t.join(' ') : 'at once (click the circles to set a trigger)'; }
    // the 32 pins as digits in four groups; a pin that differs from the reading before is lit
    function pinBits() {
      if (!pinNow) return '…';
      let h = ''; for (let p = 31; p >= 0; p--) { const v = pinNow.ina >>> p & 1, ch = pinWas !== null && (pinWas >>> p & 1) !== v; h += '<span class="c' + (ch ? ' chg' : '') + '" style="' + pinAt(p, 3) + '">' + v + '</span>' + (p && p % 8 === 0 ? SP : ''); }
      return h;
    }
    // while Pins is open the row is read again ten times a second, running or stopped (not in the middle of a step or a capture)
    // (v264-pre8) ... WHILE "Live" IS TICKED (the Pins pane's head; off until its user ticks it, and then remembered - 'spin2.p1dlive'). The Pins pane is shown from the start now, as the Virtual chips'
    // is - and a reading every tenth of a second is not free on the silicon: after any request the kernel holds the program's text back (the Terminal's
    // lines came in bursts), and the wire was never quiet for the 600 ms the look for a cog the program has stopped waits for (src/p1debug.js _pping:
    // found by tests/p1-pasmdebug-checks.js). UNTICKED, THE PINS ARE READ ONCE AT EACH STOP (pinsPut); ticked, as before.
    // (v265-pre2) NO "Live" TICK ANY MORE: THE PINS ARE READ TEN TIMES A SECOND WHILE THE PINS PANE IS OPEN, as the Virtual chips' are. The tick (v264-pre8,
    // off until asked for) was there because that reading dragged the rest of the wire; it does not now (src/p1debug.js pinsIdle - it takes no turn from
    // anything, and slows to two a second while the program prints). Chip, 28 Dec 2026: "And I think there'd be no need for a Live button, then, right?"
    // The Pins button is the switch: pane shut, nothing is read.
    let pinWas = null, pinBusy = false, pinSeq = -1;
    const pinRead = async (idle) => {
      if (!S || !pinsOpen || pinBusy || busy || S.step) return;
      const s = S, row = $('p1d-pinrow'); if (!row) return;
      const ask = idle && s.pinsIdle ? s.pinsIdle() : s.pins(); if (!ask) return;      // (v265-pre2: the Live reading stands aside for everything else on the wire - src/p1debug.js pinsIdle)
      pinBusy = true;
      try { const p = await ask; if (S !== s) return; pinWas = pinNow ? pinNow.ina : null; pinNow = p; const r = $('p1d-pinrow'), x = $('p1d-pinhex'); { const T = window.spin2still; T.put(r, pinBits()); T.text(x, hex(p.ina)); } /* (v261, lane 3 - the robot's finding, G: the two rows were written ten times a second also when no pin had moved; written when they change - window.spin2still) */ } catch (e) {} finally { pinBusy = false; }
    };
    setInterval(() => { if (!document.hidden) pinRead(true); }, 100);
    // (v233) THE PIN MAP ON THE REAL P1: INA as it is now; each stopped Spin cog's DIRA, OUTA, CTRA and CTRB (asked once a stop),
    // a stopped or watched PASM cog's (pread); a cog seen running but not stopped is shown as running, its pins unknown; cog 7
    // is the debugger's kernel, which drives P30 (its serial line). Read twice a second while the window is open.
    const ctrPins = v => { v |= 0; if (v >>> 30 & 1) return 0; const m = v >>> 26 & 15, A = 1 << (v & 31), B = 1 << (v >>> 9 & 31);
      return (m === 2 || m === 4 || m === 6 ? A : m === 3 || m === 5 || m === 7 ? A | B : m === 9 || m === 11 || m === 13 || m === 15 ? B : 0) >>> 0; };
    // (v234) census: true = look first for Spin cogs not met yet (once a window's opening, and each time an AI asks) - a running
    // Spin cog that had never stopped was not in the legend at all. A watched PASM cog that has not passed its watch within the
    // read's wait keeps its LAST reading (stale); a running watched cog is `live` - its pins move between the looks.
    async function pinmapReal(s, census) {
      if (census && !s.stopped.size && !s.pstopped.size) { try { await s.census(); } catch (e) {} }
      const p = await s.pins(), cogs = [], last = s.pmLast || (s.pmLast = new Map());
      for (let c = 0; c < 7; c++) {
        const st = s.stopped.get(c), pw = s.pcogs.get(c), pst = s.pstopped.get(c);
        const rd = U => st ? sregOnce(s, c, U) : pst ? s.preg(c, SREG[U]).catch(() => null) : s.pread(c, SREG[U]);      // (v234: a PASM cog STOPPED at a breakpoint is read as a stopped cog is - pread is the running, watched cog's and gives null for it: on the QuickStart the map said "unknown: running" of a cog standing at its breakpoint)
        let o = null;
        if (st || pst || (pw && pw.probe)) {
          const w = st || pst, where = w && w.file ? { file: w.file, line: w.line } : null, live = !st && !pst, nil = x => x === null || x === undefined;
          let R = { DIRA: await rd('DIRA'), OUTA: await rd('OUTA'), CTRA: await rd('CTRA'), CTRB: await rd('CTRB') }, stale = false;
          if (live) {
            // (v234) A WATCHED COG IS READ REGISTER BY REGISTER, EACH AS THE COG PASSES ITS WATCH - a cog in a slow loop (four passes a
            // second on the QuickStart) is not there for all four in one look, and the map said "unknown" for good. What each look gets
            // is kept, a register at a time; asked by an AI or at the window's opening, the missing ones are tried a few times more.
            const L = last.get(c) || {}; last.set(c, L);
            for (let go = 0; go < (census ? 8 : 0) && ['DIRA', 'OUTA'].some(U => nil(R[U]) && nil(L[U])) && S === s && !s.pstopped.has(c); go++) for (const U of ['DIRA', 'OUTA', 'CTRA', 'CTRB']) if (nil(R[U]) && nil(L[U])) R[U] = await rd(U);
            for (const U in R) { if (nil(R[U])) { if (!nil(L[U])) { R[U] = L[U]; stale = true; } } else L[U] = R[U]; }
            if (nil(R.CTRA)) R.CTRA = 0; if (nil(R.CTRB)) R.CTRB = 0;
          } else last.delete(c);
          const dir = R.DIRA, out = R.OUTA, ca = R.CTRA, cb = R.CTRB;
          o = nil(dir) || nil(out) ? { id: c, on: true, unknown: true, spin: !!st, where }
            : { id: c, on: true, run: true, spin: !!st, live, stale, where, dir: [dir >>> 0, 0], out: [out >>> 0, 0], ctr: [(ctrPins(ca) | ctrPins(cb)) >>> 0, 0], drv: [(dir & out) >>> 0, 0] };
        } else if (s.seen.has(c)) { const w = s.seen.get(c); o = { id: c, on: true, unknown: true, spin: true, where: w && w.file ? { file: w.file, line: w.line } : null }; }
        else if (pw) o = { id: c, on: true, unknown: true, spin: false, where: null };
        if (o) cogs.push(o);
      }
      cogs.push({ id: 7, on: true, run: true, spin: false, note: 'the debugger', dir: [1 << 30 >>> 0, 0], out: [(p.ina & 1 << 30) >>> 0, 0], drv: [(p.ina & 1 << 30) >>> 0, 0] });
      return { kind: 'pinmap', chip: 'p1', real: true, t: p.cnt >>> 0, n: 32, lvl: [p.ina >>> 0, 0], dir: null, out: null, smart: null, cogs };
    }
    let pmBusy = false, pmCensus = false;
    async function pinmapFeed() {
      const W = window.spin2sys; if (!S || !W || !W.isOpen('pinmap') || pmBusy || busy || S.step || document.hidden) return;
      const s = S; pmBusy = true;
      try { const v = await pinmapReal(s, pmCensus); pmCensus = false; if (S === s) W.take({ kind: 'pinmap', view: v, running: !(s.stopped.size || s.pstopped.size) }); } catch (e) {} finally { pmBusy = false; }
    }
    setInterval(pinmapFeed, 500);
    $('p1d-pinmap').addEventListener('click', () => { const W = window.spin2sys; if (!W) return; W.open('pinmap'); { const w = document.getElementById('sy-pinmap'); if (w) w.dataset.side = 'real'; }   /* (v239-pre2) the REAL side's window: its caption puts it away, VIRTUAL's does not */ pmCensus = true; setTimeout(pinmapFeed, 50); });
    // ── (v259; Chip, of what the real P1's debugger lacked beside the Virtual P1's: "Can you build Restart and the Memory window for the real P1") ──
    // THE MEMORY WINDOW, the Virtual P1's own (src/syswin.js p1mem, src/p1win.js memHtml), fed from the board: hub RAM by address, read while the program
    // runs or stands (512 bytes a look, twice a second; the ROM from the page's copy), and the registers of a PASM cog stopped in its monitor - $1F0..$1F2
    // and a counting PHSA / PHSB as the cog reads them. A Spin cog's registers are the ROM interpreter's: not read (his: "Not worth doing"). A value typed
    // there goes to the chip (setHub / pwrite). The marks of what changed stay for as long as a stop lasts.
    let memBusy = false, memAgain = false, memTick = 0, romL = null;
    const romLong = i => { if (!romL) { romL = new Uint32Array(8192); try { const m = /P1_ROM_B64\s*=\s*"([^"]+)"/.exec((document.getElementById('p1rom-src') || {}).textContent || ''), t = m ? atob(m[1]) : ''; for (let k = 0; k + 3 < t.length; k += 4) romL[k >> 2] = (t.charCodeAt(k) | t.charCodeAt(k + 1) << 8 | t.charCodeAt(k + 2) << 16 | t.charCodeAt(k + 3) << 24) >>> 0; } catch (e) {} } return romL[i & 8191] >>> 0; };
    async function memReal(s, w) {
      const m = w.mem || {}, c = w.cog | 0, st = s.stopped.get(c), ps = s.pstopped.get(c), stood = s.stopped.size + s.pstopped.size > 0;
      // (v269-pre2: the audit's 13) AS MANY ROWS AS THE WINDOW HAS (m.rows; sixteen where it says nothing): rows x 16 bytes of the hub - what is shown and no
      // more, in requests of 255 bytes (sixteen rows are two, as before) - or rows x 8 of a cog's registers. A taller window costs the wire in proportion.
      const rows = m.rows >= 4 && m.rows <= 64 ? m.rows | 0 : 16, NB = rows * 16, NL = rows * 8;
      const base = { kind: 'p1mem', chip: 'p1', real: true, cog: c, rows, t: stood ? 'stop' + seq : 'run' + (++memTick), on: !!(st || ps), spin: !!st };
      if (m.space === 'hub') { const addr = Math.max(0, Math.min(0x10000 - NB, (m.addr | 0) & ~3)), n = Math.max(0, Math.min(NB, 0x8000 - addr)), b = n ? await s.rd(addr, n) : new Uint8Array(0), longs = [];      // (v265-pre4: the 256 bytes the window shows, ONE request and its answer - 512 were read, in two or three turns of the wire, and half of them were never shown; a page of the wheel waited that long)
        for (let i = 0; i < NB / 4; i++) { const a = addr + i * 4, k = a - addr; longs.push(a < 0x8000 ? (b[k] | b[k + 1] << 8 | b[k + 2] << 16 | b[k + 3] << 24) >>> 0 : romLong((a - 0x8000) >> 2)); }
        return { ...base, space: 'hub', addr, longs, pc: 0, names: null, ptrs: st ? { PBASE: st.pbase & 0xFFFC, VBASE: st.vbase, DBASE: st.dbase, PCURR: st.pcurr, DCURR: st.dcurr } : null }; }
      // (v265-pre6; Chip, 29 Dec 2026, of "Cog 3 is not stopped in a PASM program. A cog's registers are read while it stands at a breakpoint (Debug with the PASM
      // box ticked) ...": "There should be some info in here about how you can get this display to work, like by setting a breakpoint or a watchpoint in PASM
      // code, right?") WHAT TO DO, as steps, and by what this session is: loaded without the PASM box, or with it and the cog not stopped.
      // (v267-pre13; Chip's order of 30 Dec, item 3) A WATCHED COG THAT RUNS SHOWS ITS REGISTERS LIVE: each is read by the cog itself as it passes its
      // watch (s.plive - sixteen a turn of the line; a cog that comes by seldom fills the window in turns). Not read: PAR, CNT, INA, INB and a counting
      // PHSA / PHSB (view.unread); a place not yet read is unread too. A value typed there is written the same way (s.pliveWrite).
      { const pw = !ps && s.pasm ? s.pcogs.get(c) : null;
        if (pw && pw.probe && pw.gone === true) {
          const addr = Math.max(0, Math.min(0x200 - NL, m.addr | 0)); let L = null; try { L = await s.plive(c, addr, NL); } catch (e) { L = null; }
          const now = s.pstopped.get(c); if (now) return memReal(s, w);      // (it stopped meanwhile: its registers themselves)
          if (L && s.pcogs.get(c) === pw && pw.probe) {
            const names = {}; try { for (const q of pw.image ? s.pnames(pw.image) : []) if (!names[q.addr]) names[q.addr] = q.name; } catch (e) {}
            const planted = {}, unread = {}; for (let i = 0; i < NL; i++) if (L.longs[i] === null) { unread[addr + i] = addr + i >= 0x1F0 && addr + i <= 0x1F3 ? 'spr' : addr + i === 0x1FC || addr + i === 0x1FD ? 'phs' : 'yet'; L.longs[i] = 0; }
            for (const [a, q] of pw.planted || []) if (a >= addr && a < addr + NL) { planted[a] = { raw: L.longs[a - addr] >>> 0, watch: pw.probe.at === a }; L.longs[a - addr] = q.w; delete unread[a]; }
            return { ...base, t: 'live' + (++memTick), on: true, space: 'cog', addr, longs: L.longs.map(x => x >>> 0), pc: -1, names, ptrs: null, planted, own: [Math.min(pw.probe.base, 0x1E1), 0x1EF], live: { line: pw.probe.line, passed: L.passed, read: L.read }, unread };
          }
        } }
      if (!ps) return { ...base, soft: true, error: st ? `Cog ${c} runs Spin: its registers are the ROM interpreter's own and are not read on a real P1.\nIts variables are in hub memory: choose hub in the list above.`
        : !s.pasm ? `Cog ${c}'s registers are not read: this session debugs Spin code only.\nTo see a PASM cog's registers:\n1. Tick PASM, beside + Debug on the top line, and press + Debug again.\n2. Click a line's number in that cog's PASM code: a breakpoint.\n3. When the cog stops there, its registers show here.\nHub memory is read at any time: choose hub in the list above.`
        : `Cog ${c} is not stopped in PASM code. A cog's registers are read while it stands at a stop:\n\u2022 Click a line's number in its PASM code: a breakpoint. The cog stops there, and its registers show here.\n\u2022 Shift+click a line's number: a watch (a blue ring). The cog runs on, and its registers show here live, read each time it passes that line.\nHub memory is read at any time: choose hub in the list above.` };
      const addr = Math.max(0, Math.min(0x200 - NL, m.addr | 0)); let longs;
      try { longs = await s.pregs(c, addr, NL); if (addr + NL > 0x1F0) { for (const a of [0x1F0, 0x1F1, 0x1F2]) longs[a - addr] = await s.psrc(c, a); for (const [ctr, phs] of [[0x1F8, 0x1FC], [0x1F9, 0x1FD]]) if (longs[ctr - addr]) longs[phs - addr] = await s.psrc(c, phs); } }
      catch (e) { if (e && e.message === 'BUSY') return { ...base, soft: true, error: `Cog ${c} does not answer: it has been sent on, or it is inside an instruction that waits.` }; throw e; }
      const names = {}; try { for (const q of ps.image ? s.pnames(ps.image) : []) if (!names[q.addr]) names[q.addr] = q.name; } catch (e) {}
      // (v266-pre1; Chip, 29 Dec 2026, with a picture - "bla nop" at register 0 of a stopped cog, and the window showing 5C7C01DC there: "There's some weird
      // problem. Look at cog register 0.") THE WINDOW SHOWED THE DEBUGGER'S OWN JUMP. A breakpoint or a watch in PASM is planted IN the cog: the instruction at
      // its place is replaced by a jump to the debugger (jmpret dbg_mra, #dbg_mon; a watch: jmp #its stub), and the session keeps the program's word
      // (ps.planted: place -> w) and runs it from there. A write to such a place already went to that kept word (pwrite); the read did not come from it. NOW
      // a planted place shows THE PROGRAM'S INSTRUCTION, marked, with what the cog really holds in its hover; and the registers that are the debugger's - its
      // monitor at $1E1..$1EF and a watch's stub under it - are marked as its own, not the program's.
      const planted = {}; for (const [a, q] of ps.planted || []) if (a >= addr && a < addr + NL) { planted[a] = { raw: longs[a - addr] >>> 0, watch: !!(ps.probe && ps.probe.at === a) }; longs[a - addr] = q.w; }
      const own = [ps.probe ? Math.min(ps.probe.base, 0x1E1) : 0x1E1, 0x1EF];
      return { ...base, space: 'cog', addr, longs: longs.map(x => x >>> 0), pc: ps.pc, names, ptrs: null, planted, own };
    }
    async function memFeed() {
      const W = window.spin2sys, e = document.getElementById('sy-p1mem'); if (!S || !W || !e || e.dataset.side !== 'real' || !W.isOpen('p1mem') || busy || S.step || document.hidden) return;
      if (memBusy) { memAgain = true; return; }      // (v265-pre4: a reading asked for while one is out - the wheel, the scroll bar - is taken the moment that one is in, for where the window is THEN: a turn of the wheel is not kept waiting for the half-second reader)
      const w = W.watching().find(x => x.kind === 'p1mem'); if (!w) return; const s = S; memBusy = true;
      // (v267-pre2) A reading is shown only if the window still stands where it was asked for: one that comes in after the window has moved on
      // (the wheel, the bar, another cog, a place opened) is dropped and the place read anew - it used to put the window back where it had been.
      const at = x => x ? JSON.stringify([x.cog | 0, x.mem || null]) : '', was = at(w);
      try { const v = await memReal(s, w); if (S === s) { if (at(W.watching().find(x => x.kind === 'p1mem')) === was) W.take({ kind: 'p1mem', cog: w.cog, view: v, running: !(s.stopped.size || s.pstopped.size) }); else memAgain = true; } } catch (err) {} finally { memBusy = false; if (memAgain) { memAgain = false; setTimeout(memFeed, 0); } }
    }
    setInterval(memFeed, 500);
    async function memPoke(m) { const s = S; if (!s) return; try { if (m.space === 'hub') { if (m.addr < 0x8000) await s.setHub(m.addr, m.size || 1, m.value); } else if (s.pstopped.get(m.cog)) await s.pwrite(m.cog, m.addr, m.value); else await s.pliveWrite(m.cog, m.addr, m.value); } catch (e) { build.setStatus(String((e && e.message) || e), 'err'); } memFeed(); }      // (v267-pre2: no second reading beside one that is out - memFeed takes it the moment that one is in)
    const memOpen = at => { const W = window.spin2sys; if (!W) return false; const ps = S && S.pstopped.get(sel); W.open('p1mem', sel >= 0 ? sel : 0, at || (ps ? undefined : { space: 'hub' })); const w = document.getElementById('sy-p1mem'); if (w) w.dataset.side = 'real'; setTimeout(memFeed, 50); return true; };
    $('p1d-mem').addEventListener('click', () => memOpen());
    // RESTART: the program loaded again with the debugger, from reset (the Debug button's own act; Shift: stopped at its first statement). The breakpoints are the editor's: they stay.
    $('p1d-restart').addEventListener('click', e => { start({ paused: !!e.shiftKey }); });
    // (v264-pre8; Chip, 28 Dec 2026: "I see that the real P1 debugger is now cramped, right? How can we improve this?" - of the picture: "Build it") THE REAL P1
    // IS LAID OUT AS THE VIRTUAL CHIPS ARE: the cog's state (#p1d-pane) is in the column beside the code; THE PINS ARE IN THE Pins PANE UNDER THE CONTROL ROW
    // (#p1d-pinsbox), shown by the row's Pins button - src/app.js tells this module (spin2p1dbg.pins) - and not at the foot of the state any more.
    function pinsPut() { const box = $('p1d-pinsbox'); if (!box) return; if (!pinsOpen || !S) { if (box.innerHTML) box.innerHTML = ''; return; } const back = window.spinPanel.hold(box); box.innerHTML = pinsHtml(); back(); pinsWire(); }      // (not with Auto-continue: a stop lasts a moment there, and that moment is the hover's and the panel's)
    async function setPins(on) { on = !!on && !!S; if (pinsOpen === on) return; pinsOpen = on; $('p1d-pins').classList.toggle('on', pinsOpen); if (pinsOpen) { try { pinNow = await S.pins(); } catch (e) { fail(e); } } if (S) render(); else pinsPut(); }
    function pinsHtml() {
      let h = '';
      h += `<div class="pins2"><div class="pinrow trigrow" id="p1d-trig">${trigRow()}</div><div class="dim pinrow pinnum">${[[31, 24], [23, 16], [15, 8], [7, 0]].map((g, i) => `<span class="grp" style="grid-area:${i < 2 ? 2 : 5}/${i & 1 ? 10 : 1}/auto/span 8">${g[0]} ${g[1]}</span>`).join(SP)}</div><div class="pinrow" id="p1d-pinrow" title="INA, read at each stop - and ten times a second while Live is ticked. A pin that just changed is lit.">${pinBits()}</div></div><div class="dim" id="p1d-pinhex">${pinNow ? hex(pinNow.ina) : ''}</div>`;
      const most = info ? info.most : 0, has = S ? S.cap : 0, wantN = wantSamples(), sizes = [...new Set([10, 20, 50, 100, 200, 500, 1000, 2000, 4000, wantN, most].filter(n => n >= 10))].sort((x, y) => x - y);
      h += `<div class="p1d-capline" style="margin-top:6px">every <select id="p1d-cap-iv">${[['0.3 µs', 3e-7], ['0.5 µs', 5e-7], ['1 µs', 1e-6], ['2 µs', 2e-6], ['5 µs', 5e-6], ['10 µs', 1e-5], ['20 µs', 2e-5], ['50 µs', 5e-5], ['100 µs', 1e-4], ['200 µs', 2e-4], ['500 µs', 5e-4], ['1 ms', 1e-3], ['2 ms', 2e-3], ['5 ms', 5e-3], ['10 ms', 1e-2]].map(([t, v]) => { const slow = S && Math.round(v * S.link.clkfreq) < 24; const quick = S && !slow && Math.round(v * S.link.clkfreq) < S.fastUnder; return `<option value="${v}"${slow ? ' disabled title="Too fast for this clock: the least is 24 clocks a sample"' : quick ? ` title="Under ${S.fastUnder} clocks a sample: kept in the debugger's own cog - ${S.fastCap} samples at the most"` : ''}${cap && cap.want === v ? ' selected' : (!cap && v === 1e-4 ? ' selected' : '')}>${t}</option>`; }).join('')}</select> <select id="p1d-cap-n" title="How many samples a capture takes (four bytes each, in the P1). More than this download has (${has.toLocaleString()}) takes effect at the next Debug; the P1 has room for ${most.toLocaleString()}.">${sizes.map(n => `<option value="${n}"${most && n > most ? ' disabled' : ''}${n === wantN ? ' selected' : ''}>${n.toLocaleString()}${n === most ? ' (the most)' : ''}</option>`).join('')}</select> samples <button id="p1d-cap-go">Capture</button><br><span class="dim" id="p1d-trigsay" title="The trigger: click a circle over a pin for 0 (low, green), 1 (high, red) or x (any, hollow). The capture starts when the 0 and 1 pins come to match, all together, on that edge. All x: at once.">${trigSay()}</span> <a href="#" id="p1d-trigclr"${trig.some(t => t < 2) ? '' : ' hidden'}>clear</a></div>`;
      if (cap && cap.samples) h += `<canvas id="p1d-cap" height="10"></canvas><div class="dim">${cap.samples.length} samples, ${(cap.seconds * 1e6).toLocaleString('en-US', { maximumFractionDigits: 2 })} µs apart (${(cap.seconds * cap.samples.length * 1e3).toLocaleString('en-US', { maximumFractionDigits: 3 })} ms): the pins that changed${cap.still ? '; the rest stayed as they were' : ''}${cap.waited ? ' - the trigger did not come in 2 s, so this is from then' : ''}${cap.fast ? ` - a fast capture (under ${S ? S.fastUnder : 44} clocks a sample) is kept in the debugger's own cog: ${cap.limit} samples at the most` : cap.asked > cap.samples.length ? ` - this download has room for ${cap.limit.toLocaleString()}: press Debug again for ${cap.asked.toLocaleString()}` : ''}</div>`;
      return h;
    }
    function pinsWire() {
      const go = $('p1d-cap-go'); if (!go) return;
      const tsay = () => { $('p1d-trigsay').textContent = trigSay(); $('p1d-trigclr').hidden = !trig.some(t => t < 2); };
      $('p1d-trig').addEventListener('click', e => { const el = e.target.closest('.tr'); if (!el) return; const p = +el.dataset.p; trig[p] = (trig[p] + 1) % 3; el.className = 'tr t' + TR[trig[p]]; el.title = trigTip(p).replace(/&#10;/g, '\n'); tsay(); });
      $('p1d-trigclr').addEventListener('click', e => { e.preventDefault(); trig.fill(2); $('p1d-trig').innerHTML = trigRow(); tsay(); });
      $('p1d-cap-n').addEventListener('change', e => { setSamples(+e.target.value); });
      go.addEventListener('click', async () => {
        const want = +$('p1d-cap-iv').value, n = +$('p1d-cap-n').value || 0;
        try { const tg = trigOf(); go.disabled = true; pinBusy = true; const c = await S.capture(Math.round(want * S.link.clkfreq), tg.mask, tg.want, 0, n); cap = { ...c, want, asked: n }; pinNow = { ina: c.samples[c.samples.length - 1] }; render(); } catch (e) { fail(e); go.disabled = false; } finally { pinBusy = false; }
      });
      const cv = $('p1d-cap'); if (!cv || !cap || !cap.samples) return;
      const s = cap.samples; let moved = 0; for (let i = 1; i < s.length; i++) moved |= s[i] ^ s[0]; moved >>>= 0;
      const pins = []; for (let p = 31; p >= 0; p--) if (moved >>> p & 1) pins.push(p);
      cap.still = pins.length < 32; if (!pins.length) pins.push(...[31, 30]);
      const W = cv.clientWidth || 320, row = 16, H = pins.length * row + 4, dpr = window.devicePixelRatio || 1;
      cv.width = W * dpr; cv.height = H * dpr; cv.style.height = H + 'px';
      const g = cv.getContext('2d'); g.scale(dpr, dpr); g.font = '10px Bench UI, system-ui'; g.textBaseline = 'middle';
      const x0 = 30, dx = (W - x0 - 2) / s.length;
      pins.forEach((p, k) => { const y = 2 + k * row; g.fillStyle = '#8b93a3'; g.fillText('P' + p, 2, y + row / 2); g.strokeStyle = '#7fd4a0'; g.beginPath();
        for (let i = 0; i < s.length; i++) { const v = s[i] >>> p & 1, yy = y + (v ? 3 : row - 3); if (!i) g.moveTo(x0, yy); else g.lineTo(x0 + i * dx, yy); g.lineTo(x0 + (i + 1) * dx, yy); } g.stroke(); });
    }
    // (the old Pins button is kept, not shown: a press on it is a press on the row's Pins button)
    $('p1d-pins').addEventListener('click', () => { if (!S) return; if (window.spin2panes) window.spin2panes.show('pins', !pinsOpen); else setPins(!pinsOpen); });

    // ── the buttons and keys ──
    async function act(fn) { if (!S || busy) return; setFront(true); busy = true; try { await fn(S); } catch (e) { fail(e); } finally { busy = false; if (S) render(); } }
    const step = kind => act(async s => { if (!s.stopOf(sel) && stepHolds()) return;      /* (v262, rule 18: its Step is still under way - a second press is not a Step of whichever other cog stands stopped) */
      stepped = true; stepT = performance.now(); clearTimeout(stepTo); stepTo = setTimeout(() => { if (S === s && s.step) showState(); }, 2100); if (!s.stopOf(sel)) { const all = [...s.stopped.keys(), ...s.pstopped.keys()]; if (!all.length) return; sel = all[0]; } depth = 0;
      stepFor = sel; if (s.stopped.size + s.pstopped.size > 1) holdTill = Math.max(holdTill || 0, performance.now() + 500 * (s.o.scale || 1));      // (rule 18: the panel is not drawn for another cog while this one steps)
      if (s.pstopped.has(sel)) { if (kind !== 'out') await s.pstep(sel, /solve/.test(kind) ? 'into' : kind); } else if (/solve/.test(kind)) { holdTill = performance.now() + 500 * (s.o.scale || 1); await s.solveCog(sel, { into: kind === 'stepsolve' }); } else await s.stepCog(sel, kind); });
    const runPause = () => act(async s => { stepFor = -1; if (s.stopped.size || s.pstopped.size) { stepped = false; if (s.step) await s.cancelStep(); if (s.stopped.size) await s.go(); for (const c of [...s.pstopped.keys()]) await s.pgo(c); } else if (s.step) await s.cancelStep(); else { stepped = true; for (const ps of s.pwatches) await s.ppause(ps.cog); await s.pause(); } });      // (stepped: a stop that Pause asked for stays, Auto-continue or not)
    runBtn.addEventListener('click', runPause);
    $('p1d-step').addEventListener('click', () => step('into')); $('p1d-over').addEventListener('click', () => step('over')); $('p1d-solve').addEventListener('click', () => step('solve')); $('p1d-stepsolve').addEventListener('click', () => step('stepsolve')); $('p1d-out').addEventListener('click', () => step('out'));
    $('p1d-end').addEventListener('click', end);
    let marks = Promise.resolve();      // (breakpoints and watch marks to the session, one change after another)
    ed.on('breakpoints', () => { const s = S; if (!s) return; marks = marks.then(async () => { if (S !== s) return; await s.setBreakpoints(bpList()); { const kl = $('p1d-keep-label'); if (kl && S === s) kl.classList.toggle('na', s.user.size + s.puser.length === 0); } if (s.pasm) await s.setWatches(wList()); if (S === s && s.pasm) { const n = s.pnotes(); if (s.pnote) { n.unshift(s.pnote); s.pnote = ''; } if (n.length) build.setStatus(n.join(' '), 'ok'); } }).catch(fail); });

    // ── hovering a name: its value in the chip now ──
    const older = ed.debugValue;
    ed.debugValue = (line, word, at) => { const r = realValue(line, word, at), s = S;
      // (v227-pre24) with Auto-continue ticked a stop lasts a moment and the next brings new values, so the tip goes on asking whatever
      // this look found - stopped, running between two stops, or nothing yet (Chip, 30 Nov 00:11: the hover at the breakpoint showed
      // the value of the first look and never a later one: a look that fell on a stop said "not live" and the tip stopped asking)
      const beat = () => !!(s && S === s && keepBox && keepBox.checked && !s.step);
      // (between two stops a PASM cog's register cannot be read: the value of the last stop stays in the tip, no flicker)
      const key = ((proj() && proj().activeName()) || '') + ':' + line + ':' + word;
      return r && typeof r.then === 'function' ? r.then(v => { if (!v || !beat()) return v;
        if (/ = /.test(v.title || '')) { held = { key, v }; return { ...v, live: true }; }
        return held && held.key === key ? { ...held.v, live: true } : { ...v, live: true }; }) : r; };
    let held = null;
    const realValue = (line, word, at) => {
      if (!mine()) return older ? older(line, word, at) : null;
      const s = S, here = (proj() && proj().activeName()) || info.top, rest = at && at.rest !== undefined ? at.rest : at && at.e !== undefined && !/Decl_/.test(at.kind || '') ? (ed.buf.lines[line] || '').slice(at.e) : '';
      const U = String(word).toUpperCase();
      // a PASM cog in its monitor is the one looked at: its program's names and its own registers are its registers
      { const ps = s.pstopped.get(sel);
        if (ps && /^(PAR|CNT|INA|INB|OUTA|OUTB|DIRA|DIRB|CTRA|CTRB|FRQA|FRQB|PHSA|PHSB|VCFG|VSCL)$/.test(U))      // (a name of its program: below, with every cog that runs the program and the hub copy - s.pdecorate)
          return s.pname(sel, word).then(r => r && { title: `${r.name} = ${r.kind === 'ins' || r.kind === 'spr' ? hex(r.value) : String(r.value | 0)}`, detail: r.kind === 'ins' ? ['the instruction in register ' + hex(r.addr, 3)] : [hex(r.value) + ' · register ' + hex(r.addr, 3)], note: `cog ${sel} · stopped` }).catch(() => null); }
      // a cog's own register: a watched PASM cog gives its own as it passes (not PAR: read-only registers cannot be copied this way)
      if (/^(OUTA|DIRA|CTRA|CTRB|FRQA|FRQB|PHSA|PHSB|VCFG|VSCL)$/.test(U) && s.pasm && s.pwatches.length) { const SPRN = { OUTA: 0x1F4, DIRA: 0x1F6, CTRA: 0x1F8, CTRB: 0x1F9, FRQA: 0x1FA, FRQB: 0x1FB, PHSA: 0x1FC, PHSB: 0x1FD, VCFG: 0x1FE, VSCL: 0x1FF };
        return Promise.all(s.pwatches.map(async ps => [ps, await s.pread(ps.cog, SPRN[U])])).then(L => { const f = L.find(x => x[1] !== null); return { title: f ? `${U} = ${hex(f[1])}` : U, detail: L.map(([ps, v]) => `cog ${ps.cog} (PASM): ` + (v === null ? `it has not passed its watch on line ${ps.probe.line}` : hex(v) + (U === 'OUTA' || U === 'DIRA' ? ' · %' + v.toString(2).padStart(32, '0').replace(/(\d{8})(?=\d)/g, '$1_') : ' · ' + (v | 0)))), note: f ? `cog ${f[0].cog} · watched` : 'running', live: !!f }; }).catch(() => null); }
      // (v231-pre3) A STOPPED SPIN COG'S OWN REGISTERS: the cog is handed "mov $005, reg" and runs it where it waits (Session.sreg) - asked now, so a
      // counter's PHS is as it is now. (pre2 had the cog write OUTA and DIRA into its slot at every stop: only those two, and at every stop)
      if (SREG[U] !== undefined && s.stopped.size) { const c = s.stopped.has(sel) ? sel : [...s.stopped.keys()][0];
        const f = fieldOf(line, at); return s.sreg(c, SREG[U]).then(v => v === null ? null : { title: f ? `${word}${f.text} = ${fbits(fieldGet(v, f), f)}` : `${word} = ${hex(v)}`, detail: [(f ? word + ' = ' + hex(v) + ' · ' : '') + '%' + v.toString(2).padStart(32, '0').replace(/(\d{8})(?=\d)/g, '$1_'), ...(f ? [] : [String(v | 0) + ' · register ' + hex(SREG[U], 3)])], note: `cog ${c} · stopped`, sreg: { cog: c, reg: SREG[U] } }).catch(() => null); }
      if (/^(PAR|INB|OUTA|OUTB|DIRA|DIRB|CTRA|CTRB|FRQA|FRQB|PHSA|PHSB|VCFG|VSCL)$/.test(U)) return Promise.resolve({ title: word, detail: ['each cog\'s own register: not readable on a real P1 while the cog runs (a Spin cog\'s are shown when it is stopped; a PASM cog\'s stopped at a breakpoint or watched)'] });
      if (U === 'INA' || U === 'CNT') { const f = U === 'INA' ? fieldOf(line, at) : null; return s.pins().then(p => ({ title: f ? `${word}${f.text} = ${fbits(fieldGet(p.ina, f), f)}` : `${word} = ${hex(U === 'INA' ? p.ina : p.cnt)}`, detail: U === 'INA' ? [(f ? word + ' = ' + hex(p.ina) + ' · ' : '') + '%' + p.ina.toString(2).padStart(32, '0').replace(/(\d{8})(?=\d)/g, '$1_')] : [], note: 'live', live: true })).catch(() => null); }
      const look = (snap, cog) => { try { return P1DebugView.hover(snap, s.map, here, line + 1, word, source, cog, rest); } catch (e) { return null; } };
      // the note, kept short: which cog (and "caller" if the frame is up the stack), then stopped / live / held a moment
      const real = (r, how, live) => r && { ...r, note: how ? String(r.note || '').replace(/live$/, how) : r.note, live };
      // a local of a method, while everything runs: its frame is in whichever cog is running that method
      const m = s.running && !s.step ? s.methodOfLine(here, line + 1) : null;
      if (m && m.file !== s.wrapFile && (U === 'RESULT' || m.locals.some(([n]) => String(n).toUpperCase() === U))) {
        const g = s.seenIn(m);
        if (g) return s.lookup(snap => look(snap, g.cog), g).then(r => real(r, '', true)).catch(() => null);
        if (keepBox && keepBox.checked && (s.user.size || s.puser.length)) return Promise.resolve({ title: word, detail: ['shown at each stop (Auto-continue)'] });   // (v227-pre31: no holding of a cog between the stops - the tip keeps the last stop's value)
        return s.peek(m, look).then(p => p ? real(p.value, 'held a moment', p.bottom)
          : { title: word, detail: ['no cog is in this method now'] }).catch(() => null);
      }
      return s.lookup(snap => look(snap, s.pstopped.has(sel) ? -1 : sel)).then(r => real(r, '', s.running)).then(r => s.pdecorate(r, here, word, rest)).catch(() => null);
    };

    // ── (v227-pre26) VALUES ON THE REAL P1 (Chip, 30 Nov 01:07: "Can you implement the 'values' watch on the P1 real debugger?") ──
    // src/values.js asks this reader in place of the Virtual chip's while a session is on. What the real chip can give:
    //   VAR and DAT in hub         at any time, the program running free (the kernel reads hub memory)
    //   a method's locals          from the frame of the selected stopped cog; while everything runs, from the outermost
    //                              frame of each cog as it was last seen at a stop (it stays where it is while the cog lives)
    //   a PASM cog's registers     a PASM debug build only: a cog stopped in its monitor, or watched (s.pdat / s.pname / s.pread)
    //   INA, CNT                   at any time (s.pins); a Spin cog's own OUTA, DIRA ... cannot be read: a dash
    // read(fn) runs fn(snap) with the hub fetched as fn asks for it (s.lookup: fn runs twice or more, it must not mind).
    // What needs an exchange of its own (registers, pins) cannot be had inside fn: lookup() answers from vcache and notes
    // the want; read() fetches the wants after fn and says "again" when one moved, so the next look follows at once.
    // (v232-pre8) A STOPPED SPIN COG'S OWN REGISTER BELONGS OVER THE LINES OF THE METHODS THAT COG IS IN (the random walk, tests/fuzz/p1-debug-fuzz.js:
    // "dira := 1 << (8 + k)" in a method that cogs 2 and 3 run showed $00000001 - main's DIRA, cog 0 being the stopped cog chosen; and "dira := 1" in
    // main showed cog 2's $00000200). spinOwners: the stopped Spin cogs with the line's method in their call stack, the chosen one first.
    const fileIx = (s, f) => { const b = x => String(x).replace(/^.*[\\/]/, '').toLowerCase(); return s.map.files.findIndex(x => b(x) === b(f)); };
    const spinOwners = (s, file, line) => { const fi = fileIx(s, file); if (fi < 0) return []; let m0 = null; for (const m of s.methods) if (m.file === fi && m.line <= line + 1 && (!m0 || m.line > m0.line)) m0 = m; if (!m0) return [];
      const out = []; for (const st of s.stopped.values()) if ((st.frames || []).some(f => f.method === m0)) out.push(st.cog); return out.sort((x, y) => (y === sel) - (x === sel) || x - y); };
    const lineImage = (s, at, file, line) => { if (!at || !at.instr) return undefined; const p = s.pasmAt(file, line + 1); return p ? p.image : false; };
    const vcache = new Map(); let vwant = new Map();
    // (v231-pre5) A STOPPED SPIN COG'S REGISTER IS ASKED ONCE A STOP: a stopped cog changes nothing of its own - but its counters' PHS, which
    // run on, and what is written from here (writeReg forgets what was kept). It was two exchanges a register at every look: twenty in view,
    // 3.3 s (pre3's note). `seq` counts the stops and steps.
    const sregKept = new Map();
    const sregOnce = (s, c, U) => { const k = c + '|' + U, m = sregKept.get(k); if (m && m.seq === seq && m.s === s && !/^PHS/.test(U)) return m.v;
      return s.sreg(c, SREG[U]).then(v => { if (v !== null && v !== undefined) sregKept.set(k, { seq, s, v }); else sregKept.delete(k); return v; }); };
    const cached = (k, get) => { vwant.set(k, get); return vcache.get(k); };
    const SPRN = { OUTA: 0x1F4, DIRA: 0x1F6, CTRA: 0x1F8, CTRB: 0x1F9, FRQA: 0x1FA, FRQB: 0x1FB, PHSA: 0x1FC, PHSB: 0x1FD, VCFG: 0x1FE, VSCL: 0x1FF };
    // (v228-pre1) THE FIRST SAMPLE (Chip, 30 Nov 08:24: i and k "show grey boxes until I hover over them, then they start
    // updating"). A method's locals can be read while it runs only from a frame some stop has shown; the hover made that
    // stop (s.peek holds the first cog to come by for a moment) and Values did not. Now a local in view whose method has
    // no frame in hand asks for it here: one cog not yet seen is held a moment, its frame noted, and sent on - again at
    // the next look until none comes (two cogs in one method are two samples). A look that brought nothing is not
    // repeated while the method has a frame; with none (no cog is in it, or it is only ever CALLED - its frame comes and
    // goes) it is tried again after 3 s, then 6, 12 ... 60. Not with Auto-continue at work: the stops themselves show it.
    const sampled = new Map(); let sampledFor = null, sampleWant = null;
    const wantSample = (s, here, line, U) => {
      if (!s.running || s.step) return;
      const m = s.methodOfLine(here, line + 1);
      if (m && m.file !== s.wrapFile && m.stmts.length && (U === 'RESULT' || m.locals.some(([n]) => String(n).toUpperCase() === U))) (sampleWant || (sampleWant = new Set())).add(m);
    };
    const sample = s => {
      const want = sampleWant; sampleWant = null;
      if (!want || S !== s || !s.running || s.step || busy || editing || s.peeking || s.settling) return;
      if (keepBox && keepBox.checked && (s.user.size || s.puser.length)) return;
      if (sampledFor !== s) { sampled.clear(); sampledFor = s; }
      const now = Date.now();
      for (const m of want) {
        const was = sampled.get(m);
        if (was && (s.seenIn(m) || now - was.t < was.wait)) continue;
        sampled.set(m, { t: now, wait: Infinity });
        s.peek(m, () => null, 400, true).then(p => { if (S !== s) return;
          // (v229-pre4) A LOOK THAT MET ONLY COGS IT KNOWS (p.seenOnly - a method that is only CALLED, add2 from main's loop: its frame
          // comes and goes, so it never "has a frame") is not worth 3 s, 6 s, 12 s ...: each such look holds every cog that passes
          // the method's statements and the readings are skipped meanwhile - Chip, 1 Dec 04:01: "Why is the P1 real debugger so slow
          // now on 'values'?" (counted on the simulated chip, 40 s: v227 no cog held, v228 16 times, v229-pre3 26). Now it waits 30 s,
          // then 60 ... 5 minutes: a cog that starts later is still found, late. A look nobody came to (no cog in the method) holds
          // nobody and stays at 3 s ... 60 s.
          if (p && !p.seenOnly) sampled.delete(m);
          else if (p) sampled.set(m, { t: Date.now(), wait: Math.min(was && was.seenOnly ? was.wait * 2 : 30000, 300000), seenOnly: true });
          else sampled.set(m, { t: Date.now(), wait: Math.min(was && isFinite(was.wait) && !was.seenOnly ? was.wait * 2 : 3000, 60000) }); }).catch(() => { sampled.delete(m); });
        return;                                              // one at a time: the next look asks for the others
      }
    };
    // (v231-pre3; Chip, 2 Dec: "Something like outa[0..3] should show the proper number of bits") THE BITS NAMED AFTER A REGISTER - reg[a] or reg[a..b],
    // a and b numbers: bit a is the field's top bit, so outa[0..3] is the four bits turned round, as Spin has it
    // (v231-pre5) the bounds may be CON names or sums of them - outa[LED_LO..LED_HI], dira[BASE + 3]: worked out with this file's constants
    // (Spin1Const, as the hover's index is); a bound that is a variable gives no field (the whole register is shown)
    let conC = null, conAt = 0, conOf = null;
    const conMap = () => { const now = performance.now(); if (!conC || conOf !== ed.buf || now - conAt > 1500) { conAt = now; conOf = ed.buf; try { conC = typeof Spin1Const !== 'undefined' && typeof SPIN1_KEYWORDS !== 'undefined' ? Spin1Const.evaluateLines(ed.buf.lines, new Spin2Lexer(SPIN1_KEYWORDS, { p1: true })) : new Map(); } catch (e) { conC = new Map(); } } return conC; };
    const bound = t => { if (/^\d+$/.test(t)) return +t; if (typeof Spin1Const === 'undefined') return null; try { const r = Spin1Const.evaluate(t, n => conMap().get(n) || null); return r && !r.f && Number.isFinite(r.v) ? r.v | 0 : null; } catch (e) { return null; } };
    const fieldOf = (line, at) => { const m = at && at.e !== undefined ? /^\s*\[\s*([^\[\]]+?)\s*\]/.exec((ed.buf.lines[line] || '').slice(at.e)) : null; if (!m) return null; const parts = m[1].split('..'); if (parts.length > 2) return null;
      const a = bound(parts[0].trim()), b = parts.length === 2 ? bound(parts[1].trim()) : a; return a === null || b === null || a < 0 || b < 0 || a > 31 || b > 31 ? null : { a, b, n: Math.abs(a - b) + 1, text: m[0].replace(/\s+/g, '') }; };
    const fieldGet = (v, f) => { let r = 0; const d = f.a <= f.b ? 1 : -1; for (let i = f.a, k = 0; k < f.n; k++, i += d) r = r * 2 + (v >>> i & 1); return r >>> 0; };
    const fieldPut = (v, f, x) => { const d = f.a <= f.b ? 1 : -1; for (let i = f.a, k = 0; k < f.n; k++, i += d) { const bit = x >>> (f.n - 1 - k) & 1; v = bit ? v | 1 << i : v & ~(1 << i); } return v >>> 0; };
    const fbits = (x, f) => '%' + x.toString(2).padStart(f.n, '0');
    /* (Chip, 2 Dec 12:10: "We need to show INB/OUTB/DIRB, too, since they are actually RAM registers that somebody might (ab)use. You might as well just handle all 16") */ const SREG = { PAR: 0x1F0, CNT: 0x1F1, INA: 0x1F2, INB: 0x1F3, OUTA: 0x1F4, OUTB: 0x1F5, DIRA: 0x1F6, DIRB: 0x1F7, CTRA: 0x1F8, CTRB: 0x1F9, FRQA: 0x1FA, FRQB: 0x1FB, PHSA: 0x1FC, PHSB: 0x1FD, VCFG: 0x1FE, VSCL: 0x1FF };
    const vals = {
      get sampled() { return sampled; },
      get active() { return !!S; }, kind: () => 'p1', sel: () => sel,
      file: () => (proj() && proj().activeName()) || info.top,
      last: () => S && { map: S.map },
      // (v255-pre2) FOR AN ADD-ON'S MEMORY PART (src/addonmem.js): the file that runs; one reading of exactly the bytes fn(snap)
      // touches, as read() below makes it but with none of the Values mode's own keeping (its boxes are not disturbed); and the
      // debugger's own places in hub memory (a write there is said, not stopped)
      top: () => info.top,
      async mem(fn) { const s = S; if (!s) return null; if (s.step || busy || editing || s.peeking || s.settling) return { skip: true }; const r = await s.lookup(snap => fn(snap), []); return S === s ? r : null; },
      area: () => (S && S.debugArea ? S.debugArea() : []),
      async write(addr, size, v) { const s = S; if (!s) return false; await s.setHub(addr, size, v); try { if (S === s) { render(); if (typeof memFeed === 'function') memFeed(); } } catch (e) {} return true; },      // (v260-pre10: the panel and an open Memory window show the new value at once)
      async writeReg(t, v) { const s = S; if (!s) return false; if (t.f) { const cur = await s.sreg(t.cog, t.reg); if (cur === null) return false; v = fieldPut(cur, t.f, v >>> 0); } const ok = (await s.sreg(t.cog, t.reg, v >>> 0)) !== null;
        // (v231-pre5) what was written is what the boxes show at the very next look (they showed the old value for one look: the cache answered)
        if (ok) for (const [U, a] of Object.entries(SREG)) if (a === t.reg) { sregKept.delete(t.cog + '|' + U); if (vcache.has('sreg|' + t.cog + '|' + U)) vcache.set('sreg|' + t.cog + '|' + U, v >>> 0); } return ok; },      // (v231-pre3) a stopped Spin cog's own register      // (v231-pre1) the Values mode's writing: a hub write by the kernel, the program running or not
      async read(fn) {
        const s = S; if (!s) return null;
        if (s.step || busy || editing || s.peeking || s.settling) return { skip: true };        // (a step is on its way: the boxes stay as they are)
        vwant = new Map();
        const ghosts = []; if (s.running) for (const st of s.seen.values()) { if (s.stopped.has(st.cog)) continue; const g = s.ghost(st, -1); if (g) ghosts.push(g); }
        let r = await s.lookup(snap => { snap.clock = seq; return fn(snap); }, ghosts);
        if (S !== s) return null;
        let moved = false;
        // (v230) EVERY READING WANTED IS ASKED FOR AT ONCE, and they share a request (the session sends all that wait in one): it was a
        // turn of the line and more for each name - with a watched PASM cog in view 27 exchanges a reading, 2.2 readings a second (the QuickStart, 1 Dec 2026)
        const asked = [...vwant].map(([k, get]) => { let p; try { p = Promise.resolve(get()); } catch (e) { p = Promise.resolve(undefined); } return [k, p.catch(() => undefined)]; });
        for (const [k, p] of asked) { const v = await p; if (S !== s) return null; if (JSON.stringify(vcache.get(k)) !== JSON.stringify(v)) moved = true; vcache.set(k, v); }
        for (const k of [...vcache.keys()]) if (!vwant.has(k)) vcache.delete(k);
        sample(s);
        return r && moved ? { ...r, again: true } : r;
      },
      names(snap, cog) { const s = S; if (!s) return []; try { return P1DebugView.names(snap, s.map, cog, source); } catch (e) { return []; } },
      // (v268, item 8) where a PASM program's name is in the cog that runs it: of a cog that can be read - stopped, or watched - the one asked for, or the shown one first
      regOf(name, cog) { const s = S; if (!s) return null; const want = String(name || '').toLowerCase(), all = [...s.pstopped.values(), ...[...s.pcogs.values()].filter(ps => ps.probe && !s.pstopped.has(ps.cog))], pick = cog !== null && cog !== undefined ? all.filter(ps => ps.cog === cog) : all.sort((a, b) => (b.cog === sel) - (a.cog === sel));
        for (const ps of pick) { const L = ps.image && ps.image.lines.find(x => x.label && x.label.toLowerCase() === want); if (L && L.cog >= 0 && L.cog < 0x1F0) return { cog: ps.cog, addr: L.cog, n: L.kind === 'ins' ? 1 : Math.max(1, Math.min(L.longs || 1, 64)), b0: L.boff | 0, nb: L.bytes | 0 }; } return null; },
      regNames(snap, cog) { const s = S, ps = s && (s.pstopped.get(cog) || s.pcogs.get(cog)), im = ps && ps.image; if (!im) return null; const names = {}; for (const L of im.lines) if (L.label && L.label[0] !== ':') names[L.cog] = names[L.cog] === undefined ? L.label : names[L.cog] + ', ' + L.label; return { names, file: s.map.files[im.file] }; },      // (v268, items 3 and 7: every label of the PASM program, an instruction's too)      // (v260-pre7: the Memory window's names)
      memOpen(cog, addr, n, space, ink, sub) { return memOpen({ space: space === 'cog' ? 'cog' : 'hub', addr, seek: true, n, ink, sub }); },      // (v268-pre11: space 'cog' - a register's name in the panel)
      lookup(snap, line, word, at, file) {
        const s = S; if (!s) return null;
        const here = file || vals.file(), U = String(word).toUpperCase(), rest = at && at.e !== undefined && !/Decl_/.test(at.kind || '') ? (at.rest !== undefined ? at.rest : (ed.buf.lines[line] || '').slice(at.e)) : '';
        const no = { title: word, unreadable: true };
        if (at && at.kind === 'register' && /^(PAR|CNT|INA|INB|OUTA|OUTB|DIRA|DIRB|CTRA|CTRB|FRQA|FRQB|PHSA|PHSB|VCFG|VSCL)$/.test(U)) {
          if (U === 'INA' || U === 'CNT') { const p = cached('pins', () => s.pins()), f = U === 'INA' ? fieldOf(line, at) : null; return p ? { title: `${word} = ${hex(U === 'INA' ? p.ina : p.cnt)}`, detail: [], ...(f ? { bits: f.n, fval: fieldGet(p.ina, f) } : {}) } : no; }
          const img = lineImage(s, at, here, line); if (img !== undefined) {      // (a line of PASM: only a cog that runs its program - not a stopped Spin cog's, not another program's watched cog's)
            const ps = s.pstopped.get(sel); if (ps && ps.image === img) { const v = cached('spr|' + sel + '|' + U, () => s.pname(sel, word).then(r => (r ? r.value : null))); return typeof v === 'number' ? { title: `${word} = ${hex(v)}`, detail: [] } : no; }
            const w = U !== 'PAR' && img ? s.pwatches.find(x => x.image === img) : null; if (!w) return no; const v = cached('wspr|' + w.cog + '|' + U, () => s.pread(w.cog, SPRN[U])); return typeof v === 'number' ? { title: `${word} = ${hex(v)}`, detail: [] } : no; }
          const spinLine = at.instr === false;      // (v232-pre7: over a line of Spin only a Spin cog's own register)
          if (!spinLine && s.pstopped.has(sel)) { const v = cached('spr|' + sel + '|' + U, () => s.pname(sel, word).then(r => (r ? r.value : null))), f = fieldOf(line, at); return typeof v === 'number' ? { title: `${word} = ${hex(v)}`, detail: [], ...(f ? { bits: f.n, fval: fieldGet(v, f) } : {}) } : no; }      // (v231-pre5: reg[a..b] as its bits here too)
          if (SREG[U] !== undefined && s.stopped.size) { const ow = spinLine ? spinOwners(s, here, line) : [s.stopped.has(sel) ? sel : [...s.stopped.keys()][0]]; if (!ow.length) return no; const c = ow[0], v = cached('sreg|' + c + '|' + U, () => sregOnce(s, c, U));      // (v231-pre3) a stopped Spin cog's own: it is asked
            const f = fieldOf(line, at); return typeof v === 'number' ? { title: `${word} = ${hex(v)}`, detail: [], sreg: { cog: c, reg: SREG[U], f }, ...(f ? { bits: f.n, fval: fieldGet(v, f) } : {}) } : no; }
          if (!spinLine && U !== 'PAR' && s.pasm && s.pwatches.length) { const v = cached('wspr|' + U, async () => { for (const ps of s.pwatches) { const x = await s.pread(ps.cog, SPRN[U]); if (x !== null) return x; } return null; }), f = fieldOf(line, at); return typeof v === 'number' ? { title: `${word} = ${hex(v)}`, detail: [], ...(f ? { bits: f.n, fval: fieldGet(v, f) } : {}) } : no; }
          return no;
        }
        let cog = s.pstopped.has(sel) ? -1 : sel;
        if (s.running && !s.step) { const m = s.methodOfLine(here, line + 1);
          if (m && m.file !== s.wrapFile && (U === 'RESULT' || m.locals.some(([n]) => String(n).toUpperCase() === U))) { wantSample(s, here, line, U); const g = s.seenIn(m); if (!g) return no; cog = g.cog; } }
        let r = null; try { r = P1DebugView.hover(snap, s.map, here, line + 1, word, source, cog, rest); } catch (e) { r = null; }
        // a DAT name of a PASM program that a cog runs: its register in that cog (stopped or watched), the hub long being the copy
        if (r && s.pasm && /^DAT /.test((r.detail || [])[0] || '')) {
          const ix = /^\s*\[\s*(\d+)\s*\]/.exec(rest || ''), n = ix ? +ix[1] : 0, L = cached('dat|' + base(here) + '|' + U + '|' + n, () => s.pdat(here, word, n));
          if (L && L.length) { const f = L.find(x => x.value !== null), name = String(r.title).split(' = ')[0], d = r.detail.map(t => t.replace(/^hub (\$[0-9A-F]{4}): /, 'hub copy $1: '));
            r = f ? { ...r, title: `${name} = ${/instruction/.test(r.detail[0]) ? hex(f.value) : f.value | 0}`, detail: d, fromCog: true } : { ...r, title: name, detail: d, unreadable: true }; }
        }
        if ((!r || !/ = /.test(r.title || '')) && !(r && r.unreadable) && window.spin2values && window.spin2values.local && (/^[.:][A-Za-z_]/.test(word || '') || (at && at.instr && /^(?:dat(?:Decl|Ref)_|label$|labelRef$)/.test(at.kind || '')))) r = window.spin2values.local(snap, line, word, here) || r;
        return r;
      },
      // (v227-pre29) each cog's own: a local from every cog whose frame is in hand (stopped, or seen at a stop and running on);
      // a PASM program's name from every cog that runs it and can be read; a stopped or watched PASM cog's own register.
      // [] = it is a cog's own and none can give it now; null = not of that kind (hub: one value)
      // (v232-pre5) A COG'S OWN REGISTER ON A LINE OF PASM IS THAT OF THE COGS THAT RUN THAT PROGRAM (Chip, 2 Dec 16:42, UTV_Lightbar.spin: "dira" in the
      // angle sensor's I2C code wore cogs 3, 4, 5 and 6 - the four motor drivers, which were watched - "It thinks all these cogs are running this code, but
      // only one is."). Every watched cog was asked, whatever program the line was of. lineImage: the PASM program a line of PASM belongs to (false: none
      // that is debugged), or undefined for a line of Spin.
      perCog(snap, line, word, at, file) {
        const s = S; if (!s) return null;
        const kind = (at && at.kind) || '', U = String(word).toUpperCase(), here = file || vals.file(), rest = at && at.e !== undefined && !/Decl_/.test(kind) ? (at.rest !== undefined ? at.rest : (ed.buf.lines[line] || '').slice(at.e)) : '';
        if (/^local/.test(kind)) {
          wantSample(s, here, line, U);
          const out = []; snap.cogs.forEach((c, j) => { if (!c.on) return; let r = null; try { r = P1DebugView.hover(snap, s.map, here, line + 1, word, source, j, rest); } catch (e) { r = null; }
            if (r && / = /.test(r.title || '') && new RegExp('^cog ' + j + '\\b').test(String(r.note || ''))) out.push({ cog: j, r }); });
          return out;
        }
        if (kind === 'register' && !/^(?:INA|CNT)$/.test(U)) {
          const out = [], img = lineImage(s, at, here, line);
          if (at && at.instr === false) { const ow = SREG[U] !== undefined ? spinOwners(s, here, line) : []; if (ow.length > 1) { const f = fieldOf(line, at); for (const c of ow) { const v = cached('sreg|' + c + '|' + U, () => sregOnce(s, c, U)); if (typeof v === 'number') out.push({ cog: c, r: { title: `${word} = ${hex(v)}`, detail: [], ...(f ? { bits: f.n, fval: fieldGet(v, f) } : {}) }, spin: true }); } }      /* (several stopped cogs in this method: each one's, after its number; one: by lookup, where its box can be written) */
            return out; }      // (v232-pre7) A LINE OF SPIN: no PASM cog's register belongs over it (Chip, 18:01, "dira[PIN_MOT_ENA]~~" in Go wearing the four watched motor drivers' DIRA: "Still getting this.") - a stopped Spin cog's own comes by lookup, a running one's is a dash
          if (s.pstopped.has(sel) && (img === undefined || s.pstopped.get(sel).image === img)) { const v = cached('spr|' + sel + '|' + U, () => s.pname(sel, word).then(r => (r ? r.value : null))); if (typeof v === 'number') out.push({ cog: sel, r: { title: `${word} = ${hex(v)}`, detail: [] }, spin: false }); }
          else if (U !== 'PAR' && s.pasm) for (const ps of s.pwatches) { if (img !== undefined && ps.image !== img) continue; const v = cached('wspr|' + ps.cog + '|' + U, () => s.pread(ps.cog, SPRN[U])); if (typeof v === 'number') out.push({ cog: ps.cog, r: { title: `${word} = ${hex(v)}`, detail: [] }, spin: false }); }
          return out;
        }
        if (at && at.instr && /^(?:dat(?:Decl|Ref)_|label$|labelRef$)/.test(kind) && s.pasm) {
          const ix = /^\s*\[\s*(\d+)\s*\]/.exec(rest || ''), n = ix ? +ix[1] : 0, L = cached('dat|' + base(here) + '|' + U + '|' + n, () => s.pdat(here, word, n));
          return (L || []).filter(x => x.value !== null).map(x => ({ cog: x.cog, r: { title: `${word} = ${x.value | 0}`, detail: [], fromCog: true } }));
        }
        return null;
      },
      datAll(file, word, n) { const s = S; if (!s || !s.pasm) return []; const L = cached('dat|' + base(file) + '|' + String(word).toUpperCase() + '|' + n, () => s.pdat(file, word, n)); return (L || []).filter(x => x.value !== null).map(x => ({ cog: x.cog, value: x.value })); },
      // a long of a DAT line by its label, in the cog that runs it: a number; null = a cog runs it but cannot be read now; undefined = no cog's (hub is the place)
      dat(file, word, n) { const s = S; if (!s || !s.pasm) return undefined; const L = cached('dat|' + base(file) + '|' + String(word).toUpperCase() + '|' + n, () => s.pdat(file, word, n)); if (!L || !L.length) return undefined; const f = L.find(x => x.value !== null); return f ? f.value : null; },
    };

    // (v226-pre11, for the real_board tool) the cog looked at; a capture that the panel then shows as one of the person's own
    const select = (cog, d = 0) => { if (!S || !S.stopOf(cog)) return false; setFront(true); sel = cog; depth = Math.max(0, d | 0); shownAt = ''; render(); return true; };
    async function capture(clocks, mask, want, change, count) { if (!S) return null; const s = S; pinBusy = true; try { const c = await s.capture(clocks, mask, want, change, count); if (S === s) { cap = { ...c, want: c.seconds }; pinNow = { ina: c.samples[c.samples.length - 1] }; if (pinsOpen) render(); } return c; } finally { pinBusy = false; } }
    // (v262-pre1, lane 3) THE WORDS FOR A KEY THAT CANNOT ACT HERE NOW (spinPanel.keyWords; his rule: "a key never does nothing silently"): '' when it will act
    const keyWords = what => { const s = S; if (!s) return ''; const stopped = s.stopped.size + s.pstopped.size;
      if (what === 'clock') return 'The real P1 has no clock step: Step is F7 (a clock step is the Virtual chips\')';
      if (what === 'run') return '';
      if (!stopped) return s.step ? '' : 'The real P1 is running: Pause it first - F5';
      if (what === 'out' && s.pstopped.has(s.stopOf(sel) ? sel : [...s.stopped.keys(), ...s.pstopped.keys()][0])) return 'Out is for a Spin method: cog ' + sel + ' runs PASM - Step is F7';
      return ''; };
    window.spin2p1dbg = { memNow: () => { memFeed(); }, pins: setPins, get pinsOpen() { return pinsOpen; }, get front() { return mine(); }, setFront, keyWords, repaint: () => { if (S) { shownAt = ''; render(); } },
      solving(cog) { const st = S && S.stopOf(cog); if (st && cog === sel && solved && ed.debugLine === solved.line) return solved; return st ? planOf(st, st.frames && st.frames[0]) : null; }, pinmap: census => S ? pinmapReal(S, census) : Promise.resolve(null), values: vals, get active() { return !!S; }, get session() { return S; }, get info() { return info; }, start, step, runPause, end, ended: quiet, select, capture, setValue, watch, markWatch, get marks() { return marks; }, get starting() { return starting; }, memFeed, memPoke, memOpen, memView: w => S ? memReal(S, w) : Promise.resolve(null), get sel() { return sel; },
      state: () => !S ? null : { cog_not_started: failFound === S ? COGFAIL : undefined, running: S.running && !S.pstopped.size, stepping: S.step ? S.step.kind : null, sel, seq, drawn, stops: [...S.stopped.values()].map(st => ({ cog: st.cog, file: st.file, line: st.line, stack: st.frames.map(f => f.name) })).concat([...S.pstopped.values()].map(ps => ({ cog: ps.cog, file: ps.file, line: ps.line, pasm: true, pc: ps.pc, stack: [] }))), info, asked: S.asked, retries: S.retries } };
  }
  const wait = () => { if (window.editor && window.editor.buf && window.spin2build && window.spin2download) install(); else setTimeout(wait, 50); };
  wait();
})();
