// ─────────────────────────────────────────────────────────────
//  THE LINK TO AN AI'S HELPER (v235; Chip, 5 Dec 2026: "What do you think we should do to maximize the
//  interoperability of our app with any AI?"). An AI program on this computer (Claude Desktop, a coding tool - any that
//  speaks MCP) starts the Bench's helper (tools/bench-mcp.js). The helper compiles and runs programs by itself; with
//  this link it also works on WHAT THE PERSON SEES: the editor, the visible simulator and its windows, the real board.
//  A PAGE CANNOT BE CALLED, SO THE PAGE CALLS: while "Connect to AI" (the Assistant pane's top row) is on, the page dials the helper's
//  ports on this computer (127.0.0.1, five of them: each AI program starts a helper of its own, and each takes the
//  first port that is free) and answers what a helper asks through window.PropellerBench - the same doorway an AI in a
//  browser pane uses, so nothing is done here that is not done there.
//  THE PERSON'S SWITCH: off until they click it (remembered); the real board keeps its own leave ("AI board", the
//  Terminal's bar) whatever comes through here. The helper takes no connection from a web site (it reads the Origin
//  a browser sets), and listens on this computer only.
// ─────────────────────────────────────────────────────────────
function setupAiLink({ $ }) {
  // AI ACCESS (v238; Chip, 5-6 Dec 2026: Connect to AI inside the Assistant pane "is not right. It's a top-line feature, so it
  // should be more prominent" - and of the board's leave beside it: "maybe we need something like AI Access"; then "I agree about
  // an Allow AI button that would have an option for also allowing board access"). ONE BUTTON on the top bar, beside Knowledge
  // Base, and under it the two things an AI may be given, each a tick:
  //   THIS PAGE       an AI program on this computer may work here (the link to its helper: set(), below)
  //   THE REAL BOARD  an AI may use the board on the serial port (src/board-ai.js's leave - its own button, #tb-aib, is
  //                   still there, unseen, and is what the tick turns; the Assistant pane needs this one too)
  // The button says how the link stands; lit while either is on. While the board is allowed the REAL frame shows AI OK (v238-pre4; it was AI ALLOWED).
  const chip = $('tb-ailink');
  if (!chip || typeof WebSocket === 'undefined') return;
  const boardOn = () => !!(window.spin2board && window.spin2board.allowed), isP1 = () => document.body.dataset.chip === 'p1';
  const pop = document.createElement('div'); pop.id = 'ai-access'; pop.hidden = true;
  pop.innerHTML = '<h4>AI Access</h4>'
    + '<label title="A press ticks or unticks it: whether an AI program on this computer may work in this page"><input type="checkbox" id="aia-page"><span><b>This page</b><small>An AI program on this computer (Claude Desktop, a coding tool - any with the Propeller Bench helper) may work here, and another editor may send its program here: your editor, the virtual chip and its windows. What it changes in your files is marked in the editor, with Keep and Undo for you.</small><span class="st" id="aia-st" hidden></span><span class="how" id="aia-how" hidden><b>To connect an AI:</b> it needs the Propeller Bench helper, which comes with the Bench. <b>Claude desktop app</b> (v240: the app\'s menus as of December 2026) - <span class="steps"><b>1</b> In Claude, click your name (bottom left), then Settings. <b>2</b> Desktop app (the last item on the left). <b>3</b> Beside Extensions: Manage. <b>4</b> Advanced settings, then Install Extension… <b>5</b> Choose <i>Propeller_Bench.mcpb</i> (it came with the Bench, beside this page) and click Install. <b>6</b> Close Claude and open it again - and once more if your AI still has the old tools.</span> Then ask Claude, in any chat, to work on your program. (On Windows a double-click on the .mcpb does not install it, and dropping it on a chat only attaches it: use the steps.) <b>Another AI program</b> that speaks MCP: have it run <i>node bench-mcp.js</i>. <b>Waiting</b> means no helper is running yet: an AI program starts its helper when it starts, or when it first uses it - ask your AI something. With two Bench pages open and ticked, the AI works in the one that connected last: untick the other.</span></span></label>'
    + '<label id="aia-bl" title="A press ticks or unticks it: whether an AI may use the real board. Ticking it asks for the board\'s serial port if none is chosen"><input type="checkbox" id="aia-board"><span><b>The real board</b><small id="aia-bt"></small></span></label>'
    + '<label id="aia-sl" title="A press ticks or unticks it. Ticked: the browser asks you which tab to show - choose this one - and an AI can then ask for a picture of this page as you see it, the real pixels. It lasts until you untick it, press the browser\'s Stop sharing, or leave the page. Without it an AI still knows what is open and where (the look tool\'s map), in words"><input type="checkbox" id="aia-see"><span><b>The AI may see this tab</b><small id="aia-seet">A picture of this page as you see it, when it asks. The browser asks you first.</small></span></label>'
    + '<div class="last" id="aia-last" hidden></div>'
    + '<div class="foot">All are off until you tick them. The first two are remembered. <button id="aia-notes" hidden title="Notes that AIs left about this app (what misled them, what was missing): opens them as a file you can save or send to the makers"></button></div>';
  document.body.appendChild(pop);
  // (v261, lane 6: room) the panel is never taller than the page under the bar: on a short screen (1280 x 590, the steps to connect shown) it scrolls in itself - its foot was cut off
  const place = () => { const r = chip.getBoundingClientRect(); pop.style.top = (r.bottom + 6) + 'px'; pop.style.left = Math.max(8, Math.min(r.right - 380, window.innerWidth - 388)) + 'px'; pop.style.maxHeight = Math.max(120, window.innerHeight - r.bottom - 38) + 'px'; };      // (38: the gap above, its padding and edge, a margin below)
  // (v261, the comfort audit, lane 6: rule J) the keyboard goes INTO the panel when it opens (its first box), and back to the brain when it
  // shuts with the keyboard in it; a panel the keyboard has left (Tab past its end) shuts
  const openPop = v => { const had = pop.contains(document.activeElement); pop.hidden = !v; chip.setAttribute('aria-expanded', String(!!v)); if (v) { place(); show(); try { pop.querySelector('#aia-page').focus({ preventScroll: true }); } catch (e) {} } else if (had) { try { chip.focus({ preventScroll: true }); } catch (e) {} } };
  pop.addEventListener('focusout', e => { if (!pop.hidden && e.relatedTarget && !pop.contains(e.relatedTarget) && !chip.contains(e.relatedTarget)) { pop.hidden = true; chip.setAttribute('aria-expanded', 'false'); } });
  const PORTS = [47810, 47811, 47812, 47813, 47814], KEY = 'spin2.aiLink', EVERY = 4000;
  const socks = new Map();                      // port -> { ws, hello } (hello: what the helper said of itself, once it has)
  let on = false, timer = 0, calls = 0;
  const linked = () => [...socks.values()].filter(s => s.hello);
  // (v243-pre9; Chip: "spring color when enabled and pulses big and yellow when active") THE BRAIN PULSES WHILE AN AI IS
  // WORKING IN THE PAGE: from a call until 1.8 s after the last one (a call is over in a moment; an AI at work makes many)
  // (v244-pre3; Chip, 10 Dec 2026: "when it starts a glow cycle, it always goes to completion, rather than abruptly stop
  // because the activity stopped") THE PULSE ENDS ONLY AT THE END OF A CYCLE: 'act' comes off at the first turn of the
  // 1.1 s animation that falls 0.9 s or more after the last call - so one call is one whole cycle, and steady work is
  // one unbroken run of them. Where nothing turns (reduced motion: no animation; a tab in the background) a timer takes
  // it off instead.
  let busyT = 0, busyEnd = 0;
  const busyOff = () => { clearTimeout(busyT); chip.classList.remove('act'); };
  const busy = () => { busyEnd = Date.now() + 900; chip.classList.add('act'); clearTimeout(busyT); busyT = setTimeout(busyOff, 2600); };
  chip.addEventListener('animationiteration', e => { if (e.animationName === 'tb-brain-p' && Date.now() >= busyEnd) busyOff(); });
  const show = () => {
    const L = linked(), who = L.map(s => s.hello.client || 'an AI program').join(', ');
    const b = boardOn(), text = !on ? 'AI Access' : L.length ? 'AI connected' : 'AI: waiting…';
    chip.classList.toggle('on', on && L.length > 0 || !on && b); chip.classList.toggle('asks', on && !L.length);
    // (v243-pre9) the button is a picture, the brain: its words are kept in it unseen (and are its name for a screen reader)
    const words = chip.querySelector('.tb-brain-txt');
    if (words) { if (words.textContent !== text) { words.textContent = text; chip.setAttribute('aria-label', text); } } else if (chip.textContent !== text) chip.textContent = text;
    // (v243-pre12; Chip: "They need to be more to the point. They are way too long and almost confusing.") ONE SHORT LINE:
    // what it is now, then the real board only if an AI may use it; the rest is in the panel a click opens
    // (v261, the comfort audit, lane 6: rule G; lane 7's stillness survey) NOTHING IS WRITTEN THAT HAS NOT CHANGED: this runs on a timer, and it
    // wrote the brain's hover 15 times and the open panel 98 times in ten seconds with nothing new to say. put() writes a thing only when it differs.
    const put = (e, k, v) => { if (e && e[k] !== v) e[k] = v; };
    put(chip, 'title', (!on ? 'AI Access is off. Click to turn it on.' : L.length ? 'AI connected: ' + who + '.' : 'AI Access is on. Waiting for an AI to connect.') + (b ? ' An AI may use the real board.' : ''));
    const mark = $('tb-aimark'); put(mark, 'hidden', !b);
    const rp = $('tb-realport'), sp = window.spin2serial;
    if (rp) {      // the port's name, and the button that chooses it (the browser tells the adapter's kind, never a COM number)
      // (v262-pre3; his word of 25 Dec 22:39, rule 1: "THE PORT BUTTON says the short name; its hover carries the rest") "Prop Plug (FTDI)" is "Prop Plug" here:
      // with the longer words the button was 53 px wider than "no port" and a P1's bar took a second row at 1366 px. The hover says the whole of it, as before.
      const has = !!(sp && sp.port), name = has ? sp.describe().replace(/ [0-9a-f]{4}:[0-9a-f]{4}$/, '').replace(/^Prop Plug \(FTDI\)$/, 'Prop Plug') : 'no port';
      const t = name + ' \u25BE', st = !has ? '' : sp.stuck ? 'stuck' : sp.isOpen ? 'open' : 'chosen';
      if (rp.textContent !== t) rp.textContent = t;
      if (rp.dataset.st !== st) rp.dataset.st = st;
      const tip = !has ? 'No serial port is chosen for the real board. Click to choose it.'
        : 'The real board\'s serial port: ' + sp.describe() + (sp.stuck ? ' - NOT RESPONDING' : sp.isOpen ? ' - open at ' + sp.baud.toLocaleString() + ' baud' : ' - chosen, not open now') + '. Click to choose another. (A browser tells the adapter\'s kind, not its COM number.)';
      if (rp.title !== tip) rp.title = tip;
    }
    if (!pop.hidden) { const A = window.spin2assistant, c = A && A.calls && A.calls[A.calls.length - 1], la = $('aia-last'); put(la, 'hidden', !c); if (c) put(la, 'textContent', 'Last call: ' + (c.done || c.label + '…'));
      const nb = $('aia-notes'), nn = typeof benchNotes === 'function' ? benchNotes().length : 0; put(nb, 'hidden', !nn); if (nn) put(nb, 'textContent', 'AI notes (' + nn + ')');
      put($('aia-page'), 'checked', on); const st = $('aia-st'); put(st, 'hidden', !on); put(st, 'className', 'st' + (L.length ? '' : ' w')); put(st, 'textContent', L.length ? 'Connected: ' + who : 'Waiting for an AI program\'s helper…'); put($('aia-how'), 'hidden', !on || L.length > 0);
      const p1 = isP1(), bx = $('aia-board'); put(bx, 'checked', b); put(bx, 'disabled', false); if ($('aia-bl').classList.contains('dis')) $('aia-bl').classList.remove('dis');      // (v243-pre21: for a P2 program too)
      put($('aia-bt'), 'textContent', p1 ? 'An AI may load programs into the real P1\'s RAM (never its EEPROM), run and debug them, and read its pins. Ticking it asks for the board\'s serial port if none is chosen.' : 'An AI may load programs into the real P2\'s RAM (never its flash), run them with DEBUG and read what they print. Ticking it asks for the board\'s serial port if none is chosen.'); }
  };
  // a file:// page's own folder as a path of this computer (file:///C:/a%20b/x.html -> C:/a b; file:///home/u/x.html -> /home/u)
  const pageFolder = () => { try { if (location.protocol !== 'file:') return ''; let p = decodeURIComponent(location.pathname).replace(/\/[^/]*$/, ''); if (/^\/[A-Za-z]:/.test(p)) p = p.slice(1); return p; } catch (e) { return ''; } };
  const reply = (ws, id, body) => { try { ws.send(JSON.stringify({ id, ...body })); } catch (e) {} };
  async function answer(ws, m) {
    const B = window.PropellerBench;
    try {
      if (!B) throw new Error('the page is not ready yet');
      let r;
      switch (m.call) {
        case 'tool': r = await B.tool(m.name, m.args || {}); break;
        case 'open': r = B.open(m.name, m.text, m.opts || {}); break;
        case 'edit': r = B.edit(m.name, m.edits, m.opts || {}); break;
        case 'send': r = await B.send(m.files, m.opts || {}); break;          // (v246: a program from another editor)
        case 'where': r = await B.where(); break;
        case 'guide': r = await B.guide(); break;
        case 'report': r = B.report(m.text, m.more); break;
        case 'ping': r = { version: B.version, chip: B.chip }; break;
        // (v257-pre11; Macca, of the helper from Spin Tools IDE: "it is an unidirectional comunication, I can't get the source back if the
        // user does some editing in the browser") BACK TO ANOTHER EDITOR: a tab's text, the tabs, and - once asked - each change as it is made
        case 'read': r = B.read(m.name); break;
        case 'files': r = B.files(); break;
        case 'watch': { const s = [...socks.values()].find(x => x.ws === ws); if (s && !s.offs) { const tell = ev => o => { try { ws.send(JSON.stringify({ event: ev, ...o })); } catch (e) {} };
          s.offs = [B.on('change', tell('change')), B.on('show', tell('show'))]; } r = { watching: true }; break; }
        default: throw new Error('the page does not know "' + m.call + '"');
      }
      calls++; show(); busy();
      reply(ws, m.id, { result: r === undefined ? null : r });
    } catch (e) { reply(ws, m.id, { error: String((e && e.message) || e) }); }
  }
  function dial(port) {
    if (!on || socks.has(port)) return;
    let ws; try { ws = new WebSocket('ws://127.0.0.1:' + port + '/propeller-bench'); } catch (e) { return; }
    const s = { ws, hello: null, t0: Date.now() }; socks.set(port, s);
    ws.onopen = () => { try { ws.send(JSON.stringify({ hello: 'propeller-bench', version: (window.PropellerBench || {}).version || '', chip: (window.PropellerBench || {}).chip || '', title: document.title,
      // (v239) the page's own catalog - a page newer than the helper brings its tools - and its folder, when it is a file: the helper works there
      tools: (() => { try { return window.PropellerBench.tools(); } catch (e) { return []; } })(), folder: pageFolder() })); } catch (e) {} };
    ws.onmessage = e => {
      let m; try { m = JSON.parse(e.data); } catch (x) { return; }
      if (m && m.hello === 'propeller-bench-helper') { s.hello = m; show(); return; }
      if (m && m.answer !== undefined) { const w = asked.get(m.answer); if (w) { asked.delete(m.answer); w(m.b64 || null, m); } return; }
      if (!s.hello || !m || !m.call) return;          // (nothing is answered before the helper has said what it is)
      answer(ws, m);
    };
    ws.onclose = ws.onerror = () => { if (s.offs) { for (const f of s.offs) { try { f(); } catch (e) {} } s.offs = null; } if (socks.get(port) === s) { socks.delete(port); show(); if (s.hello && on) { setTimeout(look, 400); setTimeout(look, 1500); } } };      // (a helper went: one left behind it - send --link - is found at once)
  }
  // (v257-pre11; Macca: "it still doesn't ask for missing files") A FILE THE COMPILER IS MISSING is asked of a linked helper that gives
  // files (another editor's: bench link / send, with its --lib folders; hello.files) - after everything the page itself has. -> bytes or null
  const asked = new Map(); let askN = 0;
  async function missing(name, forFile) {
    for (const s of socks.values()) { if (!s.hello || !s.hello.files) continue;
      const n = ++askN, b64 = await new Promise(res => { const t = setTimeout(() => { asked.delete(n); res(null); }, 2000); asked.set(n, v => { clearTimeout(t); res(v); });
        try { s.ws.send(JSON.stringify({ ask: 'file', n, name: String(name), forFile: String(forFile || '') })); } catch (e) { clearTimeout(t); asked.delete(n); res(null); } });
      if (b64) { try { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; } catch (e) {} } }
    return null;
  }
  // (v257-pre11) a dial that neither opened nor failed in 6 s, or a socket found closed, does not keep its port from being tried again
  // (v257-pre12) THE BUILD COMMAND the person gave a linked helper (bench link --build "..."; hello.build is its text): asked to be run
  // - never given. One at a time. -> { code, output, seconds, command, folder } | { error }
  let building = null;
  const builder = () => { for (const s of socks.values()) if (s.hello && typeof s.hello.build === 'string' && s.hello.build) return s; return null; };
  const buildState = () => { const s = builder(); return s ? { ready: true, command: s.hello.build, folder: s.hello.buildDir || '', building: !!building }
    : { ready: false, why: !on ? 'AI Access > This page is not ticked' : linked().length ? 'the helper that is linked was not given a build command: start it as  node bench-mcp.js link --dir FOLDER --build "COMMAND"' : 'no helper is linked: on this computer run  node bench-mcp.js link --dir FOLDER --build "COMMAND"  and leave it running' }; };
  function build() {
    if (building) return Promise.resolve({ error: 'a build is running already' });
    const s = builder(); if (!s) return Promise.resolve({ error: 'no build command is here: ' + buildState().why });
    const n = ++askN; busy();
    return building = new Promise(res => { const done = v => { clearTimeout(t); asked.delete(n); building = null; res(v); }, t = setTimeout(() => done({ error: 'the build did not answer in 20 minutes' }), 1200000);
      asked.set(n, (b64, m) => done(m && m.build ? m.build : { error: 'the helper went away' }));
      const gone = () => { if (asked.has(n)) done({ error: 'the helper went away before the build ended' }); }; s.ws.addEventListener('close', gone, { once: true });
      try { s.ws.send(JSON.stringify({ ask: 'build', n })); } catch (e) { done({ error: 'the helper went away' }); } });
  }
  const look = () => { if (!on) return; for (const [p, s] of [...socks]) { const st = s.ws.readyState; if (st === 3 || (st === 0 && Date.now() - s.t0 > 6000) || (st === 1 && !s.hello && Date.now() - s.t0 > 6000)) {      // (also: open for 6 s and the helper has not said what it is)
      socks.delete(p); try { s.ws.close(); } catch (e) {} } } for (const p of PORTS) dial(p); };
  function set(v) {
    on = !!v; try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) {}
    clearInterval(timer); timer = 0;
    if (on) { look(); timer = setInterval(look, EVERY); }
    else { for (const s of socks.values()) { try { s.ws.close(); } catch (e) {} } socks.clear(); }
    show();
  }
  // ── WebMCP (an experiment of Chrome's: document.modelContext; today behind chrome://flags "Experimental Web Platform
  // features", or an origin trial for a page on a web site). An agent that lives IN the browser is given the same
  // catalog here, each tool through window.PropellerBench.tool. Nothing happens where the browser has no such thing.
  // The API still moves: developer.chrome.com/docs/ai/webmcp/updates - read it before changing this.
  async function webmcp() {
    const mc = typeof document !== 'undefined' && document.modelContext, B = window.PropellerBench;
    if (!mc || typeof mc.registerTool !== 'function' || !B) return 0;
    const READS = ['get_source', 'compile', 'get_listing', 'test_program', 'continue_run', 'check_run', 'inspect_run', 'decode', 'kb_search', 'kb_read', 'bench_state'];
    let n = 0; const text = r => typeof r === 'string' ? r : JSON.stringify(r);
    const reg = async t => { try { await mc.registerTool(t); n++; } catch (e) {} };
    await reg({ name: 'bench_guide', description: 'READ THIS FIRST: how to work with Propeller Bench - the tools, the way to work, the house rules, and the app guide for the chip of the program in the editor.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true }, execute: async () => text(await B.guide()) });
    for (const t of B.tools()) await reg({ name: t.name, description: t.description, inputSchema: { ...(t.inputSchema || { type: 'object' }), properties: { ...((t.inputSchema || {}).properties || {}), codes: CODES.prop } }, annotations: { readOnlyHint: READS.includes(t.name), consequentialHint: t.name === 'real_board' },
      execute: async input => { let a = input; if (typeof a === 'string') { try { a = JSON.parse(a); } catch (e) { a = {}; } } try { const cd = a && a.codes === true; if (cd) { const { codes, ...rest } = CODES.into(a); a = rest; } let r = await B.tool(t.name, a || {}); if (cd) r = CODES.out(r); if (r && r.image) { const { image, ...rest } = r; return text({ ...rest, image: 'left out here: a picture reaches an AI through the helper (an image); this way carries words only' }); } return text(r); } catch (e) { return text({ error: String((e && e.message) || e) }); } } });
    return n;
  }
  let webmcpTools = 0; webmcp().then(n => { webmcpTools = n; }, () => {});
  chip.addEventListener('click', e => { e.stopPropagation(); openPop(pop.hidden); });
  window.addEventListener('mousedown', e => { if (!pop.hidden && !pop.contains(e.target) && !chip.contains(e.target)) openPop(false); }, true);      // (capture: a part of the page that keeps its presses to itself shuts it too)
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !pop.hidden) openPop(false); });
  window.addEventListener('resize', () => { if (!pop.hidden) place(); });
  pop.querySelector('#aia-page').addEventListener('change', e => set(e.target.checked));
  // (v267-pre5) "The AI may see this tab": the tick is the person's press the browser wants; the browser's own box then asks which tab (src/look.js)
  { const see = pop.querySelector('#aia-see'), seet = pop.querySelector('#aia-seet'), L = () => window.spin2look, say = () => { const l = L(); if (!l) return; see.checked = l.allowed; seet.textContent = l.allowed ? 'On: an AI gets this page\'s real picture when it asks. Untick to end it.' : l.why ? 'Not on: ' + l.why + '.' : 'A picture of this page as you see it, when it asks. The browser asks you first.'; };
    see.addEventListener('change', async () => { const l = L(); if (!l) { see.checked = false; return; } if (see.checked) await l.allow(); else l.stop(); say(); });
    if (L()) L().on(say); }
  pop.querySelector('#aia-notes').addEventListener('click', () => { try { window.PropellerBench.open('assistant-notes.md', benchNotesText(), { top: false, replace: true }); openPop(false); } catch (e) {} });
  pop.querySelector('#aia-board').addEventListener('change', e => { const t = $('tb-aib'); if (t && boardOn() !== e.target.checked) t.click(); setTimeout(show, 150); setTimeout(show, 1200); });
  // (v264-pre8) the port button is a menu now - the port's things from the real Terminal's bar are in it. WITH NO PORT CHOSEN ITS PRESS STILL ASKS FOR ONE AT ONCE (one
  // press, as it was): the menu is for a port that is there.
  { const rp = $('tb-realport'), tc = $('term-choose'); if (rp && tc) rp.addEventListener('click', e => { const sp = window.spin2serial; if (sp && sp.port) return; e.stopImmediatePropagation(); e.preventDefault();
      for (const p of document.querySelectorAll('#toolbar .tb-menu-pop:not([hidden])')) { p.hidden = true; const b = p.parentNode.querySelector('.tb-menu-btn'); if (b) b.setAttribute('aria-expanded', 'false'); }      // (a menu that was open shuts, as at a press on any other menu's button)
      tc.click(); setTimeout(show, 0); }, true);
    if (tc) tc.addEventListener('click', () => setTimeout(show, 0)); }   // the Terminal's own Choose port, from the top bar
  setInterval(show, 700);          // (the board's leave and the port are another file's: looked at, not listened to)
  window.spin2ailink = { get on() { return on; }, socks: () => [...socks].map(([p, s]) => ({ port: p, state: s.ws.readyState, hello: !!s.hello, ms: Date.now() - s.t0 })), missing, build, buildState, show, busy, open: openPop, get webmcp() { return webmcpTools; }, get linked() { return linked().map(s => ({ client: s.hello.client || '', helper: s.hello.version || '' })); }, set, PORTS };
  let was = false; try { was = localStorage.getItem(KEY) === '1'; } catch (e) {}
  if (was) set(true); else show();
}
