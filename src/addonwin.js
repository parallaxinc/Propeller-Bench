// (v240-pre4) the app's own question (src/app.js benchAsk: the browser's confirm() / prompt() are refused, unseen, in the claude.ai pane)
const aoAsk = { yes: (t, x, y) => window.benchAsk ? window.benchAsk(t, x, y) : Promise.resolve(window.confirm(t)), text: (t, x, v) => window.benchAskText ? window.benchAskText(t, x, v) : Promise.resolve(window.prompt(t + '\n' + x, v)) };
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
//  ADD-ONS IN THE PAGE (v239-pre5): the person's library of add-ons, each one's { addon } block read for a run, the Add-ons
//  window (what is on the board, what there is), and A WINDOW FOR EACH ADD-ON ON THE BOARD.
//  Chip, 6 Dec 2026: "you just need to offer a recipe to an AI, which, if it follows, it will be able to build its own
//  custom window interface and interact with the simulators." THE WINDOW IS THE ADD-ON'S OWN: its `window` text is a
//  self-contained page (the simulator's thread hands the text over; it is never run here), shown in a sandboxed frame with no network (scripts only; a Content-Security-Policy that lets
//  nothing be fetched). The app gives the page  Bench.on(fn)  - fn(data) at every update, data = { name, addon, t
//  (seconds), running, pins: { NAME: 'P8' }, drives: { NAME: 0 | 1 | null }, nodes: { NAME: { node, volts, amps } } (v239-pre15), view, signals, error }  - and
//  Bench.act(action, args)  - which calls the add-on's act(state, action, args) in the simulator (recorded, so a
//  shared run replays it). An add-on with no window gets a plain one: its view as a table, its actions as buttons.
//  (v239-pre6) ONE WINDOW, TWO FACES. Chip, 6 Dec 2026: "you can bring up a configuration window and then at run time
//  you can bring up a live window ... They could share the same single window, but have multiple purposes". With no run
//  the window is in SETUP: data.mode === 'setup', data.settings (the block's, with the add-on's defaults in), data.view
//  as at power-on - worked out on a private simulator thread with no chip. Bench.set(name, value) writes the setting
//  into the add-on's { addon } block in the program (through the editor: Ctrl+Z takes it back); it holds from
//  the next Run. At Run the same window is LIVE (data.mode === 'live'). The page decides what each face shows.
//  (v239-pre17) Bench.text(lines) writes the add-on's OWN LINES of its block (what is not KEY=VALUE) the same way.
//  The add-on's MODEL never runs here: it runs in the simulator's thread, inside its fence (src/addons.js).
//  THE LIBRARY: localStorage 'spin2.addons' = { key: { name, text, prev, at } } - the add-ons this person has, by name.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const AddonWin = (() => {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const KEY = 'spin2.addons', key = n => String(n).toLowerCase();
  // (v260-pre39, the audit's batch 5: findings 44, 45, 46, 48) WHAT THE APP GIVES EVERY ADD-ON'S PAGE, so an add-on need bring no look of its own:
  //  - the dark scheme (the browser's own parts - a slider, a check box, a scroll bar - are the dark ones), the app's scroll bar and the app's font, Spin2Mono;
  //  - THE APP'S CONTROLS: button, button.main, select, text field, textarea, check box, radio, slider - as in the chip windows (style.css, "ONE SET OF CONTROLS").
  //    Every rule is in :where(), so it has no weight: a page's own rule for a special control (a keypad's keys) still wins;
  //  - the colours as variables (--bg, --fg, --dim, --edge, --field ...), and the app's theme: a page that says Bench.look('form') follows a light app theme
  //    (html.light, the variables turned); a page that does not is a SCREEN and stays dark, as an instrument's face does. data.theme says it either way;
  //  - Bench.fit(width): the frame as tall as what the page shows now.
  const LOOK = `:root{color-scheme:dark;--bg:#101318;--fg:#d6dbe5;--dim:#8a93a3;--edge:#2f3746;--panel:#161a21;--btn:#1d2430;--btn-fg:#c8cdd8;--btn-hot:#4b6286;--field:#0f1217;--field-fg:#e6e9ef;--field-edge:#2d3440;--main:#243a5c;--main-hot:#2f4c78;--main-edge:#4d78b8;--main-fg:#e8f1ff;--accent:#5a8cff;--ok:#9ff0b8;--warn:#f5d98a;--bad:#ffb3bb;--head:#9fb4d8;--lit:#3a5a2a;--sb:#454e5e;--sb-hot:#6a768b;--mono:"Spin2Mono",ui-monospace,Consolas,monospace}` +
    `:root.form.light{color-scheme:light;--bg:#f4f5f7;--fg:#1c2230;--dim:#5d6676;--edge:#c3cad5;--panel:#e9ecf1;--btn:#ffffff;--btn-fg:#273041;--btn-hot:#7d93b8;--field:#ffffff;--field-fg:#141a26;--field-edge:#b9c1ce;--main:#2f62b0;--main-hot:#27539a;--main-edge:#27539a;--main-fg:#ffffff;--accent:#2f62b0;--ok:#16733a;--warn:#7a5600;--bad:#b3261e;--head:#3d5a8a;--lit:#c4ecae;--sb:#b4bcc8;--sb-hot:#8d98a8}` +
    `html,body{margin:0;background:var(--bg);color:var(--fg);font:13px Bench UI, system-ui,sans-serif;text-rendering:geometricPrecision}button,input,select,textarea{text-rendering:geometricPrecision}` +
    `:where(button){background:var(--btn);border:1px solid var(--edge);color:var(--btn-fg);border-radius:4px;font:11px Bench UI, system-ui,sans-serif;padding:2px 8px;cursor:pointer}` +
    `:where(button):hover{color:var(--fg);border-color:var(--btn-hot)}:where(button):disabled{opacity:.45;cursor:default}` +
    `:where(button.main){background:var(--main);border-color:var(--main-edge);color:var(--main-fg);font-size:12px;padding:5px 10px}:where(button.main):hover{background:var(--main);filter:brightness(1.15);color:var(--main-fg);border-color:var(--main-edge)}` +
    `:where(select){background:var(--field);color:var(--field-fg);border:1px solid var(--field-edge);border-radius:4px;padding:1px 3px;font:11px Bench UI, system-ui,sans-serif}` +
    `:where(input:not([type=checkbox],[type=radio],[type=range],[type=file],[type=color],[type=button]),textarea){background:var(--field);color:var(--field-fg);border:1px solid var(--field-edge);border-radius:4px;padding:1px 4px;font:12px var(--mono)}` +
    `:where(select,input,textarea):focus-visible{outline:1px solid var(--accent);outline-offset:0}:where(select,input,textarea):disabled{opacity:.5}` +
    `:where(input[type=checkbox],input[type=radio],input[type=range]){accent-color:var(--accent)}:where(input[type=checkbox],input[type=radio]){margin:0;width:13px;height:13px;vertical-align:-2px}` +
    `:where(input[type=range]){height:14px;margin:0}` +
    `:where(code,pre,kbd,samp){font-family:var(--mono)}` +
    `::-webkit-scrollbar{width:12px;height:12px}::-webkit-scrollbar-track,::-webkit-scrollbar-corner{background:transparent}::-webkit-scrollbar-thumb{background:var(--sb);border-radius:6px;border:3px solid transparent;background-clip:content-box}::-webkit-scrollbar-thumb:hover{background-color:var(--sb-hot)}` +
    `@supports not selector(::-webkit-scrollbar){*{scrollbar-width:thin;scrollbar-color:var(--sb) transparent}}`;
  const fontCss = () => { const u = window.spin2font && String(spin2font.url || ''); const ui = window.spin2uifont && String(spin2uifont.url || ''); return (/^data:/.test(u) ? `@font-face{font-family:"Spin2Mono";src:url(${u}) format("woff2");font-weight:100 800}` : '') + (/^data:/.test(ui) ? `@font-face{font-family:"Bench UI";src:url(${ui}) format("woff2");font-weight:400 800}` : ''); };      // (the built page carries its font as data: the frame's policy lets nothing else in)
  const lightNow = () => /\bapp-light/.test(document.documentElement.className);
  // A FORM HAS THE APP'S OWN COLOURS, whichever of the four themes is on: they are read off a window of the app's (a hidden one, once a theme) and given to the
  // page as its variables, so a form's ground, words, buttons and fields are the window's around it. A screen keeps LOOK's dark ones.
  const themeId = () => (/\bapp-([a-z-]+)/.exec(document.documentElement.className) || [0, 'dark'])[1], varsBy = {};
  const themeVars = () => { const id = themeId(); if (varsBy[id]) return varsBy[id];
    try { const w = document.createElement('div'); w.className = 'sc-win ao-win'; w.style.cssText = 'position:fixed;left:-999px;top:-999px;visibility:hidden';
      w.innerHTML = '<span class="dim"></span><button></button><select></select><input><span class="ao-btns"><button class="ao-open"></button></span>'; document.body.append(w);
      const c = (q, p) => getComputedStyle(q ? w.querySelector(q) : w)[p];
      varsBy[id] = { '--bg': c(0, 'backgroundColor'), '--fg': c(0, 'color'), '--dim': c('.dim', 'color'), '--btn': c('button', 'backgroundColor'), '--btn-fg': c('button', 'color'), '--edge': c('button', 'borderTopColor'),
        '--field': c('select', 'backgroundColor'), '--field-fg': c('select', 'color'), '--field-edge': c('select', 'borderTopColor'), '--main': c('.ao-open', 'backgroundColor'), '--main-fg': c('.ao-open', 'color'), '--main-edge': c('.ao-open', 'borderTopColor') };
      w.remove(); } catch { return null; }
    return varsBy[id]; };
  const frameHead = () => `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:">` +
    `<style>${fontCss()}${LOOK}</style>` +
    `<script>(()=>{const L=[];let last=null,theme='${lightNow() ? 'light' : 'dark'}',vars=${JSON.stringify(themeVars())},form=false;const up=m=>parent.postMessage(m,'*');` +
    `const lookSet=()=>{const e=document.documentElement,c=e.classList;c.toggle('form',form);c.toggle('light',form&&theme==='light');for(const k in (vars||{})){if(form)e.style.setProperty(k,vars[k]);else e.style.removeProperty(k)}};` +
    `const FONT=new Promise(r=>{const t=setTimeout(r,600);try{document.fonts.load('12px Spin2Mono').then(()=>{clearTimeout(t);r()},r)}catch(e){r()}});` +
    `window.Bench={on(f){L.push(f);if(last){try{f(last)}catch(e){up({bench:'addon-err',message:String(e&&e.message||e)})}}},act(action,args){return new Promise(res=>{const id=++rid;RW.set(id,res);up({bench:'addon-act',id:id,action:String(action),args:args||{}})})},store(key,value){return new Promise(res=>{const id=++rid;RW.set(id,res);up({bench:'addon-keep',id:id,op:'store',key:String(key),value:value})})},load(key){return new Promise(res=>{const id=++rid;RW.set(id,res);up({bench:'addon-keep',id:id,op:'load',key:String(key)})})},part(name){return new Promise(res=>{const id=++rid;RW.set(id,res);up({bench:'addon-part',id:id,name:String(name)})})},script(name){return Bench.part(name).then(p=>{if(!p||p.error)return p;const s=document.createElement('script');s.textContent=new TextDecoder().decode(p.bytes)+'\\n//# sourceURL='+p.name;document.head.appendChild(s);return{name:p.name,ran:true}})},set(name,value){up({bench:'addon-set',name:String(name),value:value})},text(value){up({bench:'addon-text',value:String(value==null?'':value)})},size(w,h){up({bench:'addon-size',w:+w||0,h:+h||0})},fit(w){FONT.then(()=>{const b=document.body;let h=0;for(const c of b.querySelectorAll('*')){if(/^(SCRIPT|STYLE|TEMPLATE)$/.test(c.tagName))continue;const r=c.getBoundingClientRect();if(r.width||r.height)h=Math.max(h,r.bottom+scrollY)}h+=parseFloat(getComputedStyle(b).paddingBottom)||0;up({bench:'addon-size',w:+w||0,h:Math.ceil(h)})})},look(kind){form=kind==='form';lookSet();up({bench:'addon-look',form:form})},get theme(){return theme},run(command,args){return new Promise(res=>{const id=++rid;RW.set(id,res);up({bench:'addon-run',id:id,command:String(command),args:args||{}})})},ask(text,data){return new Promise(res=>{const id=++rid;RW.set(id,res);up({bench:'addon-ask',id:id,text:String(text==null?'':text),data:data})})},read(list){return new Promise(res=>{const id=++rid;RW.set(id,res);up({bench:'addon-mem',id:id,op:'read',list:list})})},write(list){return new Promise(res=>{const id=++rid;RW.set(id,res);up({bench:'addon-mem',id:id,op:'write',list:list})})},watch(list,fn,ms){let on=true;const go=()=>{if(!on)return;Bench.read(list).then(r=>{if(!on)return;try{fn(r)}catch(e){up({bench:'addon-err',message:String(e&&e.message||e)})}setTimeout(go,Math.max(50,+ms||250))})};go();return()=>{on=false}},get data(){return last},app(area,op,args){return new Promise(res=>{const id=++rid;RW.set(id,res);up({bench:'addon-app',id:id,area:String(area),op:String(op),args:args})})},say(text,kind){return Bench.app('app','say',{text:text,kind:kind})},send(to,data){return Bench.app('messages','send',{to:String(to),data:data})},onMessage(f){ML.push(f)},result(name,pass,detail){return Bench.app('results','report',{name:name,pass:pass,detail:detail})},results(mine){return Bench.app('results','list',{mine:!!mine})}};const ML=[],grp=(area,ops)=>{const o={};for(const k of ops)o[k]=a=>Bench.app(area,k,a);return o};Bench.build=Object.assign(a=>Bench.app('build','run',a),{state:a=>Bench.app('build','state',a)});Bench.chip=grp('chip',['state','compile','start','restart','run','pause','stop','step','load']);Bench.board=grp('board',['state','load','stop','text','type']);Bench.debug=grp('debug',['breakpoints','where','values']);Bench.terminal=grp('terminal',['send','read','baud']);Bench.scope=grp('scope',['set','read']);Bench.breadboard=grp('breadboard',['read','set']);Bench.files=grp('files',['list','read','write','stat']);Bench.editor=grp('editor',['where','show','note','clear']);Bench.files.watch=(names,fn,ms)=>{let on=true;const seen=new Map(),list=Array.isArray(names)?names.map(String):[String(names)],go=async()=>{if(!on)return;for(const n of list){const r=await Bench.files.stat(n);if(!on)return;if(!r||r.error){if(r&&/does not state|no folder|not ready/.test(r.error)){try{fn({name:n,error:r.error})}catch(e){}on=false;return}seen.delete(n);continue}const was=seen.get(n);if(was!==r.at){seen.set(n,r.at);if(was!==undefined||first){try{fn({name:r.name,at:r.at,size:r.size,first:was===undefined})}catch(e){up({bench:'addon-err',message:String(e&&e.message||e)})}}}}setTimeout(go,Math.max(300,+ms||1000))};let first=false;if(ms&&typeof ms==='object'){first=!!ms.first;ms=ms.ms}go();return()=>{on=false}};Bench.profile=grp('profile',['on','off','read']);let rid=0;const RW=new Map();` +
    `addEventListener('message',e=>{let d=e.data;if(d&&d.bench==='addon-ran'){const f=RW.get(d.id);if(f){RW.delete(d.id);f(d.result)}return}if(d&&d.bench==='addon-msg'){for(const f of ML){try{f(d.msg)}catch(err){up({bench:'addon-err',message:String(err&&err.message||err)})}}return}if(d&&d.bench==='addon-theme'){theme=d.theme==='light'?'light':'dark';if(d.vars&&typeof d.vars==='object')vars=d.vars;lookSet();if(!last)return;d={bench:'addon',data:last}}if(!d||d.bench!=='addon')return;last=d.data;if(last)last.theme=theme;for(const f of L){try{f(last)}catch(err){up({bench:'addon-err',message:String(err&&err.message||err)})}}});` +
    `addEventListener('error',e=>up({bench:'addon-err',message:String(e.message||e)}));addEventListener('load',()=>FONT.then(()=>up({bench:'addon-ready'})));` +
    // (v243-pre8; Chip: "tell the AI creating the addon to size its window to avoid scroll bars. Needs to avoid them when detached, too")
    // THE FRAME GROWS TO ITS PAGE: whenever the page is bigger than the frame (it would get scroll bars), it says what it needs
    `let fq=0;const fitP=()=>{fq=0;const e=document.documentElement,b=document.body;if(!b)return;const w=Math.max(e.scrollWidth,b.scrollWidth),h=Math.max(e.scrollHeight,b.scrollHeight);if(w>innerWidth+1||h>innerHeight+1)up({bench:'addon-size',auto:1,w:Math.max(w,innerWidth),h:Math.max(h,innerHeight)})},fitQ=()=>{if(!fq)fq=setTimeout(fitP,30)};` +
    `addEventListener('load',()=>FONT.then(()=>{fitQ();try{new ResizeObserver(fitQ).observe(document.body);new MutationObserver(fitQ).observe(document.body,{childList:true,subtree:true,attributes:true,characterData:true})}catch(e){}setTimeout(fitQ,300);setTimeout(fitQ,1200)}));addEventListener('resize',fitQ);})();<\/script>`;

  function create({ send, rewatch, topText, editTop, status, isLive, newWorker }) {
    // ── the library ──
    const load = () => { try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch { return {}; } };
    const store = o => { try { localStorage.setItem(KEY, JSON.stringify(o)); return true; } catch { return false; } };
    const lib = {
      list: () => Object.values(load()).sort((a, b) => a.name.localeCompare(b.name)).map(e => ({ name: e.name, describes: (e.meta && e.meta.describes) || VAddons.aboutSays(e.text), pins: (e.meta && e.meta.pins) || VAddons.pinNames(e.text) || [], settings: (e.meta && e.meta.settings) || [], window: e.meta ? !!e.meta.window : /\bwindow\s*:/.test(e.text), chars: e.text.length, at: e.at, previous: !!e.prev })),
      get: n => { const e = load()[key(n)]; return e ? e.text : null; },
      put: (n, text, meta) => { const o = load(), was = o[key(n)]; o[key(n)] = { name: String(n), text: String(text), meta: meta || null, prev: was && was.text !== text ? was.text : was ? was.prev || null : null, at: Date.now() };
        if (!store(o)) return { error: 'the browser\'s storage is full: the add-on was not kept' }; listDraw(); setTimeout(setupAll, 0); setTimeout(textSync, 0); return { name: String(n), replaced: !!was }; },
      remove: n => { const o = load(); if (!o[key(n)]) return false; delete o[key(n)]; store(o); listDraw(); setTimeout(textSync, 0); return true; },
      undo: n => { const o = load(), e = o[key(n)]; if (!e || !e.prev) return false; const t = e.text; e.text = e.prev; e.prev = t; e.at = Date.now(); store(o); listDraw(); setTimeout(setupAll, 0); setTimeout(textSync, 0); return true; },
    };
    // ── the board of a run: the program's { addon } blocks with each add-on's text from the library ──
    function forSource(src) {
      const B = VAddons.parseBlock(src); if (!B.block) return { addons: [], errors: [], block: false };
      const R = VAddons.resolve(B.list, lib.get);
      const C = VAddons.circuits ? VAddons.circuits(src, lib.get) : { errors: [] };      // (v241-pre8) the add-ons that are circuits go to the breadboard (Breadboard.blockOf); what is wrong with their blocks is said here
      return { addons: R.addons, errors: [...B.errors, ...R.errors, ...C.errors], block: true };
    }
    let board = [];                       // (what the last Run sent: name -> its window text is read from here, never from the thread)
    let view = null, running = false;     // (the last 'addons' view from the simulator)
    const wins = new Map();               // instance name -> its window
    // (v260-pre39) the app's theme changed: every add-on's page is told (a form turns with it, a screen may draw by data.theme)
    const themers = new Set(); let themeWas = themeId();
    try { new MutationObserver(() => { const l = themeId(); if (l === themeWas) return; themeWas = l; for (const f of themers) f(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] }); } catch {}
    let listEl = null, actId = 0; const actWait = new Map();
    let ran = false;                      // (a Run has put `board` on the pins, and the simulator is still there)
    const live = () => ran;      // (from Run - forRun - until Stop - afterStop)
    // the add-ons as the top file's block has them now (the setup face's source), or as the run has them
    const setupList = () => { try { return forSource(topText()).addons; } catch { return []; } };
    const current = () => live() ? board : setupList();
    // ── (v249-pre2) THE EDITOR PART (src/addons.js "THE EDITOR PART"): an add-on that works with the editor, the project's
    // files and the clipboard. Its run(command, args, project, tools) is called on the private simulator thread - never in
    // the page - and ANSWERS what it wants done; runEditor (below) does it: a made file into a tab, a file's new text as
    // one edit of the editor (Ctrl+Z), a text onto the clipboard.
    // ENGAGED TWO WAYS (Chip: "agreed"): by an { addon NAME } block in the program - its settings kept there - or from the
    // Add-ons window alone, on the file in front: such a one is LOOSE (no block; its window is its setup face always).
    const loose = new Map();              // key -> { name, type, text, pins, settings } - an add-on opened with no block
    const looseOf = n => { const a = loose.get(key(n)); if (!a) return null; const t = lib.get(a.type); if (t == null) { loose.delete(key(n)); return null; } a.text = t; return a; };
    const instOf = n => current().find(a => key(a.name) === key(n)) || looseOf(n);
    // what an add-on's text declares for the editor: asked of the private thread (its check), kept by the text
    const decls = new Map();
    const declOf = text => { if (!VAddons.editorIn(text)) return []; const got = decls.get(text); if (Array.isArray(got)) return got;
      if (!got) { decls.set(text, 'asked'); askPw({ type: 'ai-addon-check', text }, 20000, 'the check').then(c => { if (decls.size > 80) decls.clear(); decls.set(text, c && Array.isArray(c.editor) ? c.editor : []); listDraw(); }); }
      return []; };
    const EDITS = 'spin2.addonEdits', allowed = () => { try { return JSON.parse(localStorage.getItem(EDITS) || '{}') || {}; } catch { return {}; } };
    const allow = (type, on) => { const o = allowed(); if (on) o[key(type)] = 1; else delete o[key(type)]; try { localStorage.setItem(EDITS, JSON.stringify(o)); } catch {} listDraw(); };
    const P = () => window.spin2project, E = () => window.editor;
    const TEXTFILE = /\.(spin2?|txt|md|p2asm)$/i;
    function projectNow(inst, file) {
      const pr = P(), ed = E(), files = {}; if (!pr) return { file: '', top: '', files: {} };
      for (const d of pr.docs) if (TEXTFILE.test(d.name || '')) files[d.name] = d === pr.active && ed ? ed.text : d.buf.text;
      const front = file && files[file] !== undefined ? file : pr.active ? pr.active.name : '', top = (pr.top || pr.active || {}).name || front;
      const sets = { ...(inst && inst.settings || {}) };
      const here = ed && pr.active && pr.active.name === front, ord = (a, b) => a.line < b.line || (a.line === b.line && a.ch <= b.ch);
      const range = here ? (ord(ed.sel.anchor, ed.sel.head) ? { from: { ...ed.sel.anchor }, to: { ...ed.sel.head } } : { from: { ...ed.sel.head }, to: { ...ed.sel.anchor } }) : { from: { line: 0, ch: 0 }, to: { line: 0, ch: 0 } };      // (v250-pre7) where the selection is: from .. to, in order (the same place twice: nothing is selected)
      return { file: front, top, chip: /\.spin$/i.test(top) ? 'p1' : 'p2', files, range, cursor: ed && pr.active && pr.active.name === front ? { file: front, line: ed.sel.head.line, ch: ed.sel.head.ch } : { file: front, line: 0, ch: 0 },
        selection: ed && pr.active && pr.active.name === front ? String(ed.selectionText || '') : '', settings: sets };
    }
    // (v250-pre6) THE PROJECT'S FILES THAT ARE NOT IN A TAB: what the open files name as OBJ / #include / FILE and the app can
    // find (the added files, the chosen folder, beside the top file) is given too, as text - an add-on that lists a project's
    // methods or renames across it saw only the tabs. project.unopened names them. A change to one opens it in a tab first.
    // (v250-pre6; Chip, 6 Dec 2026: "Would it be possible to have, say, the setup mode able to call back and interact with the AI
    // to do special things that were unanticipated at design time of the add-on?"; 12 Dec, of the list with it: "Let's do
    // these.") AN ADD-ON'S WINDOW ASKS THE PERSON'S AI: Bench.ask(text, data) -> a promise of { answer, data } (or { held }).
    // The connection is one way - the AI calls the Bench - so a question WAITS here: bench_state shows it, addon { action:
    // 'asks' } lists them, addon { action: 'wait' } stands until one comes, addon { action: 'answer', id, text } answers it.
    // One open question an add-on (a new one takes the old one's place), six in all; the person is told in the status line.
    const asks = [], askWait = []; let askN = 0;
    const askDone = (q, result) => { const i = asks.indexOf(q); if (i >= 0) asks.splice(i, 1); try { q.reply(result); } catch {} };
    function askPut(name, type, text, data, reply) {
      text = String(text || '').trim().slice(0, 2000); if (!text) { reply({ held: 'nothing was asked' }); return; }
      let j; try { j = data === undefined ? undefined : JSON.stringify(data); } catch { j = undefined; }
      if (j && j.length > 20000) { reply({ held: 'data is ' + j.length + ' characters: 20,000 at most' }); return; }
      const old = asks.find(q => key(q.from) === key(name)); if (old) askDone(old, { held: 'a newer question took its place' });
      if (asks.length >= 6) { reply({ held: 'six questions are waiting already' }); return; }
      const q = { id: ++askN, from: name, addon: type, text, data: j ? JSON.parse(j) : undefined, at: Date.now(), reply }; asks.push(q);
      status(name + ' asks your AI: ' + (text.length > 90 ? text.slice(0, 88) + '…' : text) + ' - an AI connected to the Bench sees it at its next call', 'ok');
      for (const w of askWait.splice(0)) w();
    }
    const asksNow = () => asks.map(q => ({ id: q.id, from: q.from, addon: q.addon, asks: q.text, data: q.data, waiting_s: Math.round((Date.now() - q.at) / 1000) }));
    function answerAsk(id, text, data) {
      const q = asks.find(x => x.id === (id | 0)) || (id == null && asks.length === 1 ? asks[0] : null); if (!q) return { error: asks.length ? 'no question ' + id + ' is waiting (waiting: ' + asks.map(x => x.id).join(', ') + ')' : 'no question is waiting' };
      askDone(q, { answer: String(text == null ? '' : text).slice(0, 100000), data }); status(q.from + ': your AI answered', 'ok'); return { answered: q.id, to: q.from };
    }
    const waitAsk = ms => asks.length ? Promise.resolve(true) : new Promise(res => { let done = false; const f = v => { if (!done) { done = true; res(v); } }; askWait.push(() => f(true)); setTimeout(() => f(false), Math.max(0, Math.min(55000, ms | 0))); });
    const found = new Map();      // (its name, lower case -> what locate found: for opening it when it is changed)
    async function projectFull(inst, file) {
      const p = projectNow(inst, file), b = window.spin2build; p.unopened = [];
      if (!b || !b.locate || typeof spin2Dependencies !== 'function') return p;
      const have = new Set(Object.keys(p.files).map(n => n.toLowerCase())), queue = Object.entries(p.files); let total = 0;
      while (queue.length && p.unopened.length < 40) {
        const [name, text] = queue.shift(); if (!/\.spin2?$/i.test(name)) continue;
        let deps = []; try { deps = spin2Dependencies(text, /\.spin$/i.test(name) ? '.spin' : '.spin2'); } catch {}
        for (const dep of deps) {
          const base = String(dep).split(/[\\/]/).pop(); if (!TEXTFILE.test(base) || have.has(base.toLowerCase())) continue;
          have.add(base.toLowerCase());
          let f = null; try { f = await b.locate(dep); } catch {}
          if (!f || f.tab || !f.bytes || f.bytes.length > 400000 || (total += f.bytes.length) > 3000000) continue;
          let t; try { t = Codec.decode(f.bytes).text; } catch { continue; }
          p.files[base] = t; p.unopened.push(base); found.set(base.toLowerCase(), f); queue.push([base, t]);
          if (p.unopened.length >= 40) break;
        }
      }
      return p;
    }
    const projectBrief = () => { const pr = P(); if (!pr) return null; const top = (pr.top || pr.active || {}).name || ''; return { file: pr.active ? pr.active.name : '', top, chip: /\.spin$/i.test(top) ? 'p1' : 'p2', files: pr.docs.map(d => d.name).filter(n => TEXTFILE.test(n || '')) }; };
    // a file's new text into its tab: only what changed, through the editor - ONE edit, Ctrl+Z takes it back
    function editDoc(d, text) {
      const pr = P(), ed = E(), front = pr.active === d, old = front ? ed.text : d.buf.text; if (old === text) return false;
      let a = 0; while (a < old.length && a < text.length && old[a] === text[a]) a++;
      let b = 0; while (b < old.length - a && b < text.length - a && old[old.length - 1 - b] === text[text.length - 1 - b]) b++;
      const pos = k => { const before = old.slice(0, k), line = before.split('\n').length - 1; return { line, ch: k - (before.lastIndexOf('\n') + 1) }; };
      const from = pos(a), to = pos(old.length - b), mid = text.slice(a, text.length - b);
      if (front) { ed.setSelection(from, to); if (mid) ed.insertText(mid, null); else ed.deleteRange(from, to); }
      else d.buf.replace(from, to, mid, { anchor: from, head: from });      // (a tab that is not in front: into its own text and its own undo list - no change of tab)
      return true;
    }
    async function copyText(t) {
      try { await navigator.clipboard.writeText(t); return true; } catch {}
      try { const ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;left:-999px;top:0;opacity:0'; document.body.append(ta); const f = document.activeElement; ta.select(); const ok = document.execCommand('copy'); ta.remove(); try { f && f.focus && f.focus(); } catch {} return !!ok; } catch { return false; }
    }
    // ONE COMMAND OF AN ADD-ON'S EDITOR PART. who: an instance on the board, a loose one, or an add-on of the library by
    // its name. press: a person's press began it (a button of its window, a menu entry, the Add-ons window) - then what
    // it asks is done at once. Without a press (its window ran it by itself: the text changed, a tab came to the front)
    // what it shows is given back, but a file made or changed is ASKED ABOUT first, with "Always allow" for that add-on
    // (Chip, 12 Dec 2026: "agree, but also provide an option to not ask in the future").
    let runBusy = 0;
    async function runEditor(who, command, args, opt) {
      opt = opt || {};
      let inst = instOf(who) || current().find(a => key(a.type) === key(who)) || null;      // (by its add-on's name: the one this program's block has, with its settings)
      if (!inst) { const t = lib.get(who); if (t != null) { const e = lib.list().find(x => key(x.name) === key(who)); inst = { name: e ? e.name : who, type: e ? e.name : who, text: t, pins: {}, settings: {} }; } }
      if (!inst) return { error: 'no add-on called ' + who };
      const pr = P(); if (!pr) return { error: 'no editor here' };
      const project = await projectFull(inst, opt.file);
      // (v250-pre7; Chip, 12 Dec 2026: "It should work from either highlighted text in the current window or the clipboard")
      // THE CLIPBOARD'S TEXT, ON A PRESS ONLY, and only for a command that asks: args.clipboard === true -> project.clipboard
      // (null when the browser would not give it: the add-on then offers a box to paste into).
      if (args && args.clipboard === true) { project.clipboard = null; if (opt.press) { try { const t = await navigator.clipboard.readText(); project.clipboard = typeof t === 'string' ? t.slice(0, 400000) : null; } catch {} } }
      const r = await askPw({ type: 'ai-addon-editor', text: inst.text, command, args: args || {}, project }, 8000, 'the command');
      if (!r || r.error) { const msg = r && r.error ? (typeof r.error === 'string' ? r.error : r.error.message) : 'no answer'; if (opt.press) status('Add-on ' + inst.name + ': ' + msg, 'err'); return { error: msg }; }
      const res = r.result || {}, out = { view: res.view, say: res.say };
      const makes = (res.open || []).length + (res.edit || []).length;
      if (!makes && !res.copy) { if (opt.press && res.say) status(inst.name + ': ' + res.say, 'ok'); return out; }
      if (!opt.press) {
        if (!makes) return out;                                    // (the clipboard is filled on a press only)
        if (!allowed()[key(inst.type)]) {
          if (runBusy) return { ...out, held: 'another question is open' };
          runBusy++; let k;
          try { const what = [...(res.edit || []).map(f => 'change ' + f.file), ...(res.open || []).map(f => 'make ' + f.name)].join(', ');
            k = await (window.benchChoose ? window.benchChoose(inst.type + ' wants to ' + what, 'You did not press anything: the add-on asked by itself. A change to a file is one edit in the editor - Ctrl+Z takes it back.', [{ key: 'yes', label: 'Allow', main: true }, { key: 'always', label: 'Always allow ' + inst.type }, { key: 'no', label: 'No' }]) : aoAsk.yes(inst.type + ' wants to ' + what, '', 'Allow').then(ok => ok ? 'yes' : 'no')); }
          finally { runBusy--; }
          if (k === 'always') allow(inst.type, true);
          if (k !== 'yes' && k !== 'always') return { ...out, held: 'not allowed' };
        }
      }
      const front = pr.active, opened = [], edited = [], kept = [];
      // (v250-pre16) Chip, 14 Dec 2026, of the compiler add-ons: "When the compile is done, instead of throwing up the save-file window, just put
      // the file in the editor and make it the top file." A made file's top: true makes it the top file and brings it to the front (the first
      // that says so); its quiet: true leaves out the question about saving it.
      let topName = null; const hush = new Set();
      for (const f of res.open || []) {
        if (f.top && !topName) topName = f.name; if (f.quiet) hush.add(f.name);
        const bytes = new TextEncoder().encode(f.text), have = pr.byName ? pr.byName(f.name) : pr.docs.find(d => d.name.toLowerCase() === f.name.toLowerCase());
        if (have && have.buf.text === f.text) { opened.push(f.name); continue; }
        if (have && pr.editedAndChanged({ name: f.name }, bytes) && !(await aoAsk.yes(f.name + ' is open with edits of yours', inst.type + ' made it anew. Replace what is in its tab?', 'Replace'))) { kept.push(f.name); continue; }
        if (have) { editDoc(have, f.text); opened.push(f.name); continue; }      // (a tab that is there: one edit, so the old text is a Ctrl+Z away)
        try { pr.openFile({ name: f.name }, bytes, { asTop: false, reload: true }); opened.push(f.name); } catch (e) { kept.push(f.name); }
      }
      for (const f of res.edit || []) {
        let d = pr.docs.find(x => x.name === f.file);
        if (!d && (project.unopened || []).includes(f.file)) {      // (a file that was not in a tab: opened as it is on the disk - its Save writes that file - then changed by one edit)
          const got = found.get(f.file.toLowerCase());
          try { if (got) pr.openFile({ name: f.file, handle: got.handle, path: got.path }, got.bytes, { asTop: false, activate: false }); } catch {}
          d = pr.docs.find(x => x.name.toLowerCase() === f.file.toLowerCase());
        }
        if (d && editDoc(d, f.text)) edited.push(f.file);
      }
      const topDoc = topName && opened.includes(topName) ? (pr.byName ? pr.byName(topName) : pr.docs.find(d => d.name.toLowerCase() === topName.toLowerCase())) : null;
      if (topDoc) { try { pr.setTop(topDoc); pr.activate(topDoc); } catch {} }
      else if (front && pr.active !== front && pr.docs.includes(front)) pr.activate(front);      // (the file that was in front stays in front: the made one is a tab beside it)
      let copied; if (res.copy && opt.press) copied = await copyText(res.copy);
      Object.assign(out, { opened, edited, kept: kept.length ? kept : undefined, copied, copy: res.copy && opt.press && !copied ? res.copy : undefined });
      const bits = [res.say, opened.length ? opened.join(', ') + (opened.length > 1 ? ' are in tabs' : ' is in a tab') : '', edited.length ? edited.join(', ') + ' changed (Ctrl+Z takes it back)' : '', copied ? 'the clipboard is filled' : res.copy && opt.press ? 'the clipboard could not be filled' : ''].filter(Boolean);
      status(inst.name + ': ' + (bits.join(' · ') || 'done'), 'ok');
      // "prompt to save the tab": each made file that has no place on the disk yet
      if (opened.length && !opt.quiet) setTimeout(async () => { for (const n of opened) { if (hush.has(n)) continue; const d = pr.docs.find(x => x.name === n); if (!d || d.handle || !d.buf.dirty && d.saved) continue;
        if (await aoAsk.yes('Save ' + n + '?', inst.type + ' made it: it is in a tab, and the program uses it from there. Saving puts it with your files.', 'Save…')) { try { await pr.save(d, true); } catch {} } } }, 50);
      listDraw(); return out;
    }
    // the entries a tab's right-click menu gets: ONE FOR EACH ADD-ON that works with the editor - "NAME…", which opens
    // its window on that tab's file (the tab comes to the front). (v249-pre5; Chip, of three table_maker lines in the
    // menu: "Why do all three appear ...? Is this more efficient than just opening the table maker and checking a
    // box?" - it was not, and a few add-ons would have filled the menu.) An add-on with NO WINDOW has no other way in:
    // its commands marked menu: true are the entries, each working on that tab's file.
    function menuFor(doc) {
      const out = []; if (!doc || !TEXTFILE.test(doc.name || '')) return out;
      // (v250-pre15) an add-on that says it is for one chip (about.chip) is left out of the menu of the other chip's file: a .spin file is the P1's, a .spin2 file the P2's
      const fileChip = /\.spin2$/i.test(doc.name || '') ? 'p2' : /\.spin$/i.test(doc.name || '') ? 'p1' : '';
      for (const e of lib.list()) { const t = lib.get(e.name); if (!VAddons.editorIn(t)) continue;
        const ac = VAddons.aboutChip(t); if (ac && fileChip && ac !== fileChip) continue;
        if (e.window) out.push([e.name + '…', () => { const pr = P(); if (pr && pr.active !== doc && pr.docs.includes(doc)) pr.activate(doc); openTool(e.name); }]);
        else for (const c of declOf(t)) if (c.menu) out.push([e.name + ': ' + (c.says || c.name), () => runEditor(e.name, c.name, {}, { press: true, file: doc.name })]); }
      return out;
    }
    // an add-on's window with no block in the program (Add-ons, Open): on the file in front
    function openTool(type) {
      const e = lib.list().find(x => key(x.name) === key(type)); if (!e) return [];
      const on = current().find(a => key(a.type) === key(e.name)); if (on) return open(on.name);
      loose.set(key(e.name), { name: e.name, type: e.name, text: lib.get(e.name), pins: {}, settings: {} });
      return open(e.name);
    }
    setTimeout(() => { try { for (const e of lib.list()) declOf(lib.get(e.name)); } catch {} }, 1500);      // (the menu's entries are known before the first right-click)
    // (v250-pre13) Chip, 13 Dec 2026: "If we simulate a file with add-on blocks, it would be very nice if they could load
    // them automatically, if they are not loaded." - "defaults are good": an add-on a block names that the person does
    // not have is looked for as NAME.addon.txt where the objects are looked for (the added files, the chosen folder,
    // beside the top file), then inside an Add-ons.zip there, then in an Add-ons folder there; found, checked and of that name, it is put among their
    // add-ons as "Add from a file" would, and the run's status line says so. One they have is never replaced from the disk. One
    // that works with the editor is not taken this way (adding that asks first).
    // one file out of a zip, by its name (whatever folder it is in there): stored or deflated
    async function zipEntry(b, want) {
      const dv = new DataView(b.buffer, b.byteOffset, b.byteLength); let e = b.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) return null;
      const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
      for (let i = 0; i < n && p + 46 <= b.length && dv.getUint32(p, true) === 0x02014b50; i++) {
        const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
        const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
        if (name.split('/').pop().toLowerCase() !== want.toLowerCase()) continue;
        const at = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), data = b.subarray(at, at + csize);
        if (method === 0) return { name, bytes: data };
        if (method !== 8 || typeof DecompressionStream === 'undefined') return null;
        return { name, bytes: new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) };
      }
      return null;
    }
    async function ensure(src) {
      const got = []; let B; try { B = VAddons.parseBlock(src); } catch { return got; }
      const loc = window.spin2build && window.spin2build.locate; if (!B || !B.block || !loc) return got;
      const seen = new Set(), zips = {};
      // (he, 01:51: "The add-on search order should be: folder, Add-ons.zip file in folder, Add-ons sub-folder.")
      const file = async at => { const f = await loc(at); return f ? { bytes: f.bytes, from: f.name } : null; };
      const zip = async (zn, name) => { if (!(zn in zips)) zips[zn] = await loc(zn); const z = zips[zn]; if (!z) return null; const f = await zipEntry(z.bytes, name); return f ? { bytes: f.bytes, from: z.name + ': ' + f.name } : null; };
      for (const a of B.list || []) {
        const type = a && a.type; if (!type || seen.has(type) || lib.get(type) != null) continue; seen.add(type);
        const name = type + '.addon.txt';
        for (const step of [() => file(name), () => zip('Add-ons.zip', name), () => zip('add-ons.zip', name), () => file('Add-ons/' + name), () => file('add-ons/' + name)]) {
          try {
            const f = await step(); if (!f) continue;
            const t = new TextDecoder().decode(f.bytes).replace(/\r\n/g, '\n'), c = VAddons.check(t);
            if (!(c && c.ok) || String(VAddons.aboutName(t) || '').toLowerCase() !== String(type).toLowerCase() || VAddons.editorIn(t)) continue;
            lib.put(VAddons.aboutName(t), t, { from: f.from }); got.push({ name: type, from: f.from }); break;
          } catch {}
        }
      }
      if (got.length) { try { if (listEl && !listEl.hidden) listDraw(); } catch {} }      // (the run's status line says it: src/vp2.js aoNote)
      return got;
    }
    function forRun(src) {
      const r = forSource(src); board = r.addons; ran = true;
      for (const [n, w] of wins) if (!board.some(a => a.name === n) && !loose.has(key(n))) { w.el.remove(); w.gone(); wins.delete(n); }
      for (const [n, w] of wins) { if (board.some(a => a.name === n)) w.reset(); else if (!w.el.hidden) w.setup(); }
      view = null; listDraw();
      return r;
    }
    // ── the setup face: an add-on with no chip, asked of a private simulator thread (never run in the page) ──
    let pw = null, pid = 0; const pwait = new Map();
    const askPw = (msg, ms, what) => new Promise(res => {
      try { if (!pw) { pw = newWorker(); pw.onmessage = e => { const m = e.data; if (m && m.type === 'ai') { const f = pwait.get(m.id); if (f) { pwait.delete(m.id); f(m.result); } } }; } }
      catch (e) { res({ error: { during: what, message: 'no simulator thread here' } }); return; }
      const id = 'ao' + (++pid); pwait.set(id, res); pw.postMessage({ ...msg, id });
      setTimeout(() => { if (pwait.delete(id)) { res({ error: { during: what, message: 'it did not answer (a loop that does not end?)' } }); try { pw.terminate(); } catch {} pw = null; for (const [k, f] of pwait) { pwait.delete(k); f({ error: { during: what, message: 'the thread was stopped' } }); } } }, ms);
    });
    const preview = (text, settings, pins) => askPw({ type: 'ai-addon-preview', text, settings, pins }, 6000, 'the preview');
    function setupAll() { if (live()) { for (const [n, w] of wins) if (!w.el.hidden && loose.has(key(n)) && !board.some(a => a.name === n)) w.setup(); return; } for (const w of wins.values()) if (!w.el.hidden) w.setup(); listDraw(); }
    const textChanged = () => { if (live()) { listDraw(); setupAll(); } else if (watchingAny()) setupAll(); };      // (while it runs the list still follows the text: an add-on added now waits for the next Run)
    const afterStop = () => { ran = false; view = null; setupAll(); };
    const watchingAny = () => (listEl && !listEl.hidden) || [...wins.values()].some(w => !w.el.hidden);
    // a setting from a window into the program's block
    function setSetting(inst, name, value) {
      { const lo = !current().some(a => key(a.name) === key(inst)) && looseOf(inst); if (lo) { lo.settings = { ...lo.settings, [name]: value }; setupAll(); return true; } }      // (v249: opened with no block - the setting holds while its window does)
      const src = topText(), now = VAddons.setInBlock(src, inst, name, value);
      if (now === null) { status('Add-on ' + inst + ': it has no { addon } block in this program, so its setting has nowhere to be kept', 'err'); return false; }
      if (now !== src) editTop(now);
      if (live()) status('Add-on ' + inst + ': ' + name + ' is in its { addon } block - it holds from the next Run', 'ok'); else setupAll();
      return true;
    }
    // (v239-pre19) Chip: "In the LEDs configure window, there's no way to select the I/O pin. I had to edit the text in
    // the editor." - EVERY add-on's window, in setup, has its pins in a row above its own page: a list of the chip's pins
    // for each logic pin, a box for each node's name. A change goes into the block as NAME=Pn (the last word wins over a run).
    function setPin(inst, name, value) {
      const src = topText(), now = value === '' ? VAddons.unsetInBlock(src, inst, name) : VAddons.setInBlock(src, inst, name, value, true);      // ('': an optional pin taken off)
      if (now === null) { status('Add-on ' + inst + ': it has no { addon } block in this program, so its pin has nowhere to be kept', 'err'); return false; }
      if (now !== src) editTop(now);
      setupAll(); return true;
    }
    // (v239-pre17) an add-on's OWN LINES from its window into its block - Bench.text(lines): what is not KEY=VALUE (the
    // leds add-on's shape, drawn and dragged in its setup face). Through the editor: Ctrl+Z takes it back.
    function setText(inst, text) {
      { const lo = !current().some(a => key(a.name) === key(inst)) && looseOf(inst); if (lo) { lo.settings = { ...lo.settings, text: String(text) }; setupAll(); return true; } }
      const src = topText(), now = VAddons.setTextInBlock(src, inst, text);
      if (now === null) { status('Add-on ' + inst + ': it has no { addon } block in this program, so its lines have nowhere to be kept', 'err'); return false; }
      if (now !== src) editTop(now);
      if (live()) status('Add-on ' + inst + ': its block is changed - it holds from the next Run', 'ok'); else setupAll();
      return true;
    }
    const watching = () => live() && watchingAny();
    const ask = msg => new Promise(res => { const id = ++actId; actWait.set(id, res); send({ ...msg, id }); setTimeout(() => { if (actWait.delete(id)) res({ error: 'the simulator did not answer (Run the program first)' }); }, 5000); });
    const act = (name, action, args) => ask({ type: 'addonAct', name, action, args: args || {} });
    // (v255-pre4; RossH) THE WINDOW'S PARTS (src/addons.js partsIn): a file the add-on's text names in parts: [..], for its window. Looked for where
    // the objects are looked for - an open tab is not one; the added files (a file dropped on the page is read again when it is newer), the chosen
    // folder - and what is found there is KEPT by the page (IndexedDB 'spin2-addon-parts': the add-on's name | the file's), so the add-on has its parts on
    // the next visit with no folder chosen; a part found nowhere is answered from what was kept. 16 MB a part at most.
    const partDb = () => new Promise((res, rej) => { const q = indexedDB.open('spin2-addon-parts', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
    const partKept = async (k, bytes) => { try { const db = await partDb(); return await new Promise(res => { const tx = db.transaction('kv', bytes ? 'readwrite' : 'readonly'), st = tx.objectStore('kv'); let got = null;
      if (bytes) st.put(bytes, k); else { const r = st.get(k); r.onsuccess = () => { got = r.result || null; }; } tx.oncomplete = () => { db.close(); res(bytes ? true : got); }; tx.onerror = tx.onabort = () => { db.close(); res(null); }; }); } catch (e) { return null; } };
    async function partOf(type, text, file) {
      const names = VAddons.partsIn(text), nm = names.find(n => n.toLowerCase() === String(file).toLowerCase());
      if (!nm) return { error: (names.length ? file + ' is not one of this add-on\'s parts (' + names.join(', ') + ')' : 'this add-on has no parts: name its files in  parts: [\'' + file + '\']') };
      const k = key(type) + '|' + nm.toLowerCase(); let bytes = null, from = '';
      try { const f = window.spin2build && window.spin2build.locate ? await window.spin2build.locate(nm) : null; if (f && f.bytes && !f.tab) { bytes = f.bytes instanceof Uint8Array ? f.bytes : new Uint8Array(f.bytes); from = 'file'; } } catch (e) {}
      if (bytes && bytes.length > VAddons.PART_BYTES) return { error: nm + ' is ' + bytes.length + ' bytes: a part is 16 MB at most' };
      if (bytes) await partKept(k, bytes.slice()); else { bytes = await partKept(k); from = 'kept'; }      // (v258-pre21: the write awaited - answered before it was done, a reload straight after lost the part: the flaky 'KEEPS' check)
      if (!bytes) return { error: nm + ' was not found: drop it on the page (or choose its folder in the Build panel) - the page keeps it for this add-on from then on' };
      return { name: nm, bytes: bytes.slice(), from };
    }
    const KEEP = 'spin2.addon.kept.', KEEP_MAX = 1000000;
    const keep = (type, op, k, value) => {
      const id = KEEP + key(type); let all = {};
      try { all = JSON.parse(localStorage.getItem(id) || '{}') || {}; } catch (e) { all = {}; }
      if (op === 'load') return Object.prototype.hasOwnProperty.call(all, k) ? all[k] : null;
      if (value === undefined || value === null) delete all[k]; else all[k] = value;
      let t; try { t = JSON.stringify(all); } catch (e) { return { error: 'the value cannot be kept: ' + String(e && e.message || e) }; }
      if (t.length > KEEP_MAX) return { error: 'too much to keep: ' + t.length + ' characters with this (' + KEEP_MAX + ' at most for one add-on)' };
      try { if (t === '{}') localStorage.removeItem(id); else localStorage.setItem(id, t); } catch (e) { return { error: 'the browser did not keep it: ' + String(e && e.message || e) }; }
      return { ok: true, kept: t.length };
    };
    const acted = m => { const f = actWait.get(m.id); if (f) { actWait.delete(m.id); f(m.result); } };
    function take(m) {
      if (!m || m.kind !== 'addons' || !m.view) return;
      view = m.view; running = !!m.running;
      for (const a of view.list || []) { const w = wins.get(a.name); if (w && !w.el.hidden) w.show(a); }
      listDraw();
    }
    // (lane 5, comfort I) A WINDOW OPENS WHERE IT WAS LEFT. ONE KEEPER FOR EACH WINDOW: the Add-ons window and the code window have an id, so lane 4's keeper of every
    // window that has one keeps them (spin2.winPlace, src/dock.js). An add-on's own window has no id (the dock knows them all as one kind, 'window', and an id would
    // split that), so its place is kept here, by its name on the board - localStorage 'spin2.aoPos' = { 'win:name': [left, top] } - and given back when it is made
    const posId = el => el.id ? '' : el.dataset.addon ? 'win:' + key(el.dataset.addon) : '';
    const posOf = () => { try { return JSON.parse(localStorage.getItem('spin2.aoPos') || '{}') || {}; } catch (e) { return {}; } };
    const placed = el => { const at = posOf()[posId(el)]; if (!Array.isArray(at) || !Number.isFinite(at[0]) || !Number.isFinite(at[1])) return false;
      el.style.left = Math.max(0, Math.min(window.innerWidth - 120, at[0])) + 'px'; el.style.top = Math.max(0, Math.min(window.innerHeight - 60, at[1])) + 'px'; el.style.right = 'auto'; return true; };
    // (a right click in a field of one of these windows - a setting's box, a node's name, the code - gives the app's one menu of a typing box, window.benchFieldMenu
    // in src/app.js: nothing of this file's is needed for it)
    const drag = (el, head) => { let dx = 0, dy = 0, mv = false; placed(el);
      el.addEventListener('mousedown', () => window.spin2front && window.spin2front(el));
      head.addEventListener('mousedown', e => { if (e.button || e.target.closest('button, input, select, textarea, label, a')) return; const r = el.getBoundingClientRect(); mv = true; dx = e.clientX - r.left; dy = e.clientY - r.top; e.preventDefault(); el.classList.add('ao-drag');
        { const f = el.ownerDocument.activeElement; if (f && el.contains(f) && /^(INPUT|SELECT)$/.test(f.tagName)) f.blur(); } });      // (lane 5, comfort A: a press on the window's own bar leaves a field too - the drag keeps the browser from doing it)
      window.addEventListener('mousemove', e => { if (!mv) return; el.style.left = Math.max(60 - el.offsetWidth, Math.min(window.innerWidth - 60, e.clientX - dx)) + 'px'; el.style.top = Math.max(0, Math.min(window.innerHeight - 40, e.clientY - dy)) + 'px'; el.style.right = 'auto'; });
      window.addEventListener('mouseup', () => { if (mv && posId(el) && !el.classList.contains('docked') && !el.classList.contains('popped')) { const r = el.getBoundingClientRect(), o = posOf(); o[posId(el)] = [Math.round(r.left), Math.round(r.top)]; try { localStorage.setItem('spin2.aoPos', JSON.stringify(o)); } catch (e) {} }
        mv = false; el.classList.remove('ao-drag'); }); };
    // (lane 5, comfort K) a number typed as $FF, 0xFF, %1111_1111, 2_55, 80,000 or " 255 " is that number - read by the app's ONE reader of a typed number,
    // window.spin2values.numIn (STYLE-GUIDE 8); a setting may also be a fraction (rds=0.24, 1e-3), which that reader of whole numbers does not take: read here.
    // What is not a number is NaN, and is not written.
    const NOTNUM = 'Not a number: decimal (-5 or 0.24), hex ($1F or 0x1F) or binary (%1010).';
    const numOf = t => { const rd = window.spin2values && window.spin2values.numIn, n = rd ? rd(t) : NaN; if (!Number.isNaN(n)) return n; const x = String(t).replace(/[\s_]/g, ''); return x !== '' && Number.isFinite(+x) ? +x : NaN; };
    const markBad = (i, why) => { if (i.dataset.t === undefined) i.dataset.t = i.title || ''; i.classList.add('bad'); i.title = why; };
    const unBad = i => { if (!i.classList || !i.classList.contains('bad')) return; i.classList.remove('bad'); if (i.dataset.t !== undefined) { i.title = i.dataset.t; delete i.dataset.t; } };
    const val = v => v === null || v === undefined ? '<span class="dim">-</span>' : typeof v === 'object' ? `<code>${esc(JSON.stringify(v).slice(0, 400))}</code>` : esc(String(v));

    // (v256-pre8) a message from one add-on's window to another's (Bench.send -> Bench.onMessage): to the add-on of that name on the
    // board, or every use of an add-on of that type; only to a window that is open. -> how many it reached
    function deliver(to, msg) { let n = 0; for (const [nm, w] of wins) { if (w.el.hidden) continue; const i = instOf(nm); if (key(nm) !== key(to) && !(i && key(i.type) === key(to))) continue; if (nm === msg.from) continue; if (w.tell(msg)) n++; } return n; }
    // ── an add-on's own window ──
    // (v260-pre39, the audit's 47) the title says the kind only when it is not the name: "A leds", "M1 memory", but "74HC595" once
    const kindOf = a => a && a.type && key(a.type) !== key(a.name) ? a.type : '';
    function makeWin(name) {
      const a0 = current().find(a => a.name === name) || { name, type: '', text: '' };
      const el = document.createElement('div'); el.className = 'sc-win ao-win'; el.dataset.addon = name;
      el.innerHTML = `<div class="vp2-analog-head"><span class="mon-title">${esc(name)}</span><span class="dim ao-type">${esc(kindOf(a0))}</span><span class="sc-state ao-state"></span><button class="x" title="Close">✕</button></div>` +
        `<div class="ao-err" hidden></div><div class="ao-pins" hidden></div><div class="ao-body"></div><div class="ao-st" hidden></div><div class="ps-foot dim ao-foot"></div>`;
      const k = wins.size % 8; el.style.top = (120 + 30 * k) + 'px'; el.style.right = (90 + 30 * k) + 'px';
      document.body.append(el);
      const q = s => el.querySelector(s); let fr = null, ready = false, last = null, pageErr = null, plainKey = '', asked = false, run = 0, frText = null;
      q('.x').onclick = () => { el.hidden = true; rewatch(); };
      drag(el, q('.vp2-analog-head'));
      // (lane 5, comfort G) NOTHING IS WRITTEN THAT HAS NOT CHANGED: live, a report comes six times a second, and each one wrote the state chip's word and class, the
      // pin row's and the error box's "hidden" anew - 72 writes in 3 s of a view that stood still. A part of the window is written only when what it says changed.
      const put = (n, t) => { if (n.textContent !== t) n.textContent = t; }, cls = (n, c) => { if (n.className !== c) n.className = c; }, hide = (n, h) => { if (n.hidden !== h) n.hidden = h; };
      let pinsKey = '', pinsLast = null;
      function pinsDraw(a, nodes) { pinsLast = a ? [a, nodes] : null;
        const P = q('.ao-pins'), defs = a ? VAddons.pinList(a.text) || [] : [];
        if (!a || !defs.length) { hide(P, true); pinsKey = ''; return; }
        const top = window.spin2project && spin2project.top, n = top && /\.spin$/i.test(top.name || '') ? 32 : 64;
        const k = JSON.stringify([defs, a.pins, Object.entries(nodes).map(([m, x]) => [m, x && x.node]), n]); P.hidden = false;
        if (k === pinsKey || P.contains(document.activeElement)) return; pinsKey = k;
        P.innerHTML = '<span class="dim">pins</span>' + defs.map(d => {
          // (v242) any pin on a chip pin or on a node: a pin that carries volts is a name box (a node's name, or P8); a logic pin
          // is the P list, with "a node" in it - chosen, or on a node already, it is a name box too (empty: back to the list)
          const onNode = nodes[d.name] && nodes[d.name].node || '', kind = d.node ? 'it carries volts' : 'a logic pin on a node: 0 below 1.45 V, 1 above 1.85 V; what it drives is 0 / 3.3 V behind 25 ohm';
          if (d.node || onNode) return `<label title="${esc(d.name)}: ${kind}. The name of the breadboard / scope node it is on (m1, vout, GND, 3V3 ...)${d.node ? ' - or a chip pin (P8)' : ' - emptied, it is back on the list of chip pins'}">${esc(d.name)} <input data-node="${esc(d.name)}"${d.node ? '' : ' data-logic="1"'} value="${esc(onNode)}" placeholder="node" spellcheck="false"></label>`;
          const cur = a.pins && a.pins[d.name] !== undefined ? +a.pins[d.name] : -1; let o = cur < 0 || d.optional ? `<option value=""${cur < 0 ? ' selected' : ''}>–</option>` : '';      // (an optional pin can be taken off again)
          for (let i = 0; i < n; i++) o += `<option value="P${i}"${i === cur ? ' selected' : ''}>P${i}</option>`;
          o += '<option value="~">a node…</option>';
          return `<label title="${esc(d.name)}: the chip's pin it is on (the mouse wheel steps it) - or, last in the list, a breadboard node by its name">${esc(d.name)} <select data-pin="${esc(d.name)}">${o}</select></label>`; }).join('');
      }
      q('.ao-pins').addEventListener('change', e => { const t = e.target; if (live()) return;
        if (t.dataset.pin && t.value === '~') { const i = document.createElement('input'); i.dataset.node = t.dataset.pin; i.dataset.logic = '1'; i.dataset.fresh = '1'; i.placeholder = 'node'; i.spellcheck = false; i.title = t.dataset.pin + ': the name of the breadboard / scope node it is on (m1, vout, GND, 3V3 ...). Left empty (Esc, or a press elsewhere), it is back on its chip pin'; t.replaceWith(i); i.focus(); }      // (a logic pin onto a node: its name box)
        else if (t.dataset.pin) { pinsKey = ''; setPin(name, t.dataset.pin, t.value); }
        else if (t.dataset.node && /^([A-Za-z_][A-Za-z0-9_.]*|3V3)$/i.test(t.value.trim())) { pinsKey = ''; t.blur(); setPin(name, t.dataset.node, t.value.trim()); }
        else if (t.dataset.node && t.dataset.logic && !t.value.trim()) { if (t.dataset.fresh) return; pinsKey = ''; t.blur(); setPin(name, t.dataset.node, ''); }
        else if (t.dataset.node && t.value.trim()) markBad(t, '"' + t.value.trim() + '" is not a node\'s name: a letter first, then letters, digits, _ or . (m1, vout, U1.out) - or GND, 3V3, or a chip pin as P8'); });      // (lane 5, comfort K: it stays in its box, the edge red, the reason in its hover)
      // (lane 5, comfort A) THE PIN ROW'S BOXES ARE LEFT WITHOUT HARM: Esc puts back what a name box said (a fresh one - "a node…" just chosen - gives its drop-down
      // back, the pin where it was); a fresh one left empty by a press elsewhere does the same. Before, the empty box stayed in the drop-down's place.
      const pinsBack = () => { pinsKey = ''; setTimeout(() => { if (pinsLast && !q('.ao-pins').contains(el.ownerDocument.activeElement)) { const f = document.activeElement; if (f && q('.ao-pins').contains(f)) return; pinsDraw(pinsLast[0], pinsLast[1]); } }, 0); };
      q('.ao-pins').addEventListener('keydown', e => { const t = e.target; if (e.key !== 'Escape' || !t.dataset || !t.dataset.node) return; e.preventDefault(); e.stopPropagation(); unBad(t); if (t.dataset.fresh) t.value = ''; else t.value = t.defaultValue; t.blur(); pinsBack(); });
      q('.ao-pins').addEventListener('focusout', e => { const t = e.target; if (t.dataset && t.dataset.fresh && (!t.value.trim() || t.classList.contains('bad'))) pinsBack(); });
      q('.ao-pins').addEventListener('input', e => unBad(e.target));
      q('.ao-pins').addEventListener('wheel', e => { const t = e.target.closest('select'); if (!t || live()) return; e.preventDefault();
        const i = Math.max(0, Math.min(t.options.length - 1, t.selectedIndex + (e.deltaY > 0 ? 1 : -1))); if (i === t.selectedIndex || !t.options[i].value) return; t.selectedIndex = i; t.blur(); t.dispatchEvent(new Event('change', { bubbles: true })); }, { passive: false });
      const post = () => { if (fr && ready && last) fr.contentWindow.postMessage({ bench: 'addon', data: last }, '*'); };
      const themePost = () => { if (fr && ready) { try { fr.contentWindow.postMessage({ bench: 'addon-theme', theme: lightNow() ? 'light' : 'dark', vars: themeVars() }, '*'); } catch {} } };
      themers.add(themePost);
      let autoN = 0;
      const onMsg = e => {
        if (!fr || e.source !== fr.contentWindow || !e.data || typeof e.data.bench !== 'string') return;
        const d = e.data;
        if (d.bench === 'addon-ready') { ready = true; themePost(); post(); }
        else if (d.bench === 'addon-look') { fr.classList.toggle('ao-form', !!d.form); el.classList.toggle('ao-isform', !!d.form); }      // (a form follows the app's theme: its ground is the window's own)
        // (v255-pre4; RossH: "Bench.act returns nothing") Bench.act is a promise of WHAT act() RETURNED (its drive left out, as the addon tool gives it), or { error }
        else if (d.bench === 'addon-act') { const src = fr.contentWindow, id = d.id, back = result => { if (id != null) { try { src.postMessage({ bench: 'addon-ran', id, result: result === undefined ? null : result }, '*'); } catch {} } };
          if (live()) act(name, d.action, d.args).then(back, e => back({ error: String(e && e.message || e) })); else back({ error: 'no program is running: there is no model to act on' }); }      // (in setup there is no model running: nothing to act on)
        // (v255-pre4; RossH) WHAT ITS WINDOW KEEPS: Bench.store(key, value) / Bench.load(key) - kept by the page for this add-on (by its type's name: every use of it and every
        // program has the same), in the browser's storage beside the add-on library; JSON values, 1,000,000 characters in all for one add-on. The frame itself has no storage.
        else if (d.bench === 'addon-part') { const src = fr.contentWindow, id = d.id, back = result => { try { src.postMessage({ bench: 'addon-ran', id, result }, '*'); } catch {} };
          const i = instOf(name); partOf(i ? i.type : name, i ? i.text : lib.get(name), d.name).then(back, e => back({ error: String(e && e.message || e) })); }
        else if (d.bench === 'addon-keep') { const src = fr.contentWindow, id = d.id, back = result => { try { src.postMessage({ bench: 'addon-ran', id, result }, '*'); } catch {} };
          const i = instOf(name); back(keep(i ? i.type : name, d.op, d.key, d.value)); }
        else if (d.bench === 'addon-set') setSetting(name, d.name, d.value);
        else if (d.bench === 'addon-run') {      // (v249) a command of its editor part: a press inside its page (the page has the focus and the browser saw a press) does at once what it asks
          const press = document.activeElement === fr && !!(navigator.userActivation ? navigator.userActivation.isActive : true), src = fr.contentWindow, id = d.id;
          if (el.hidden) { try { src.postMessage({ bench: 'addon-ran', id, result: { held: 'its window is closed' } }, '*'); } catch {} return; }      // (a closed window does nothing)
          runEditor(name, d.command, d.args, { press }).then(result => { try { src.postMessage({ bench: 'addon-ran', id, result }, '*'); } catch {} }); }
        else if (d.bench === 'addon-ask') {      // (v250-pre6) its window asks the person's AI: held here until an AI answers
          const src = fr.contentWindow, id = d.id, back = result => { try { src.postMessage({ bench: 'addon-ran', id, result }, '*'); } catch {} };
          if (el.hidden) back({ held: 'its window is closed' }); else { const i = instOf(name); askPut(name, i ? i.type : name, d.text, d.data, back); } }
        else if (d.bench === 'addon-mem') {      // (v255-pre2) ITS MEMORY PART: its window reads / writes the running program's variables (src/addonmem.js does it, as the Values mode does)
          const src = fr.contentWindow, id = d.id, back = result => { try { src.postMessage({ bench: 'addon-ran', id, result }, '*'); } catch {} };
          const i = instOf(name), text = i ? i.text : lib.get(name), reach = AddonMem.reach(text);
          if (el.hidden) back({ error: 'its window is closed', items: [] });
          else if (!reach) back({ error: 'this add-on has no memory part: put  memory: { }  in it (the program\'s variables by name) or  memory: { anywhere: true }  (hard locations too)', items: [] });
          else (d.op === 'write' ? AddonMem.write(d.list, { anywhere: reach === 'anywhere', name }) : AddonMem.read(d.list, { anywhere: reach === 'anywhere', name })).then(back, e => back({ error: String(e && e.message || e), items: [] })); }
        // (v256-pre8) ITS WINDOW USES THE APP: Bench.chip / board / debug / terminal / scope / breadboard / files / editor / profile, results,
        // messages to another add-on, the status line - a fixed set (src/addonuse.js), each call answered or timed out there
        else if (d.bench === 'addon-app') { const src = fr.contentWindow, id = d.id, back = result => { try { src.postMessage({ bench: 'addon-ran', id, result }, '*'); } catch {} };
          const i = instOf(name), text = i ? i.text : lib.get(name);
          if (el.hidden) back({ error: 'its window is closed' });
          else AddonUse.call({ name, type: i ? i.type : name, text, deliver }, d.area, d.op, d.args).then(back, e => back({ error: String(e && e.message || e) })); }
        else if (d.bench === 'addon-text') setText(name, d.value);      // (v239-pre17) its own lines of its block (a shape, a pattern) from its window
        else if (d.bench === 'addon-size') {
          // (auto: the page is bigger than its frame - the frame only ever grows for that, a few times, so a page that grows with its frame cannot run away;
          //  a detached window has the screen for its limit, not the app's page)
          const popped = el.classList.contains('popped'), maxW = (popped ? screen.availWidth : window.innerWidth) - 60, maxH = (popped ? screen.availHeight : window.innerHeight) - 140;
          if (d.auto) { if (autoN++ >= 12) return; if (d.w <= fr.offsetWidth + 1) d.w = 0; if (d.h <= fr.offsetHeight + 1) d.h = 0; } else autoN = 0;
          if (d.w > 0) fr.style.width = Math.max(160, Math.min(maxW, Math.ceil(d.w))) + 'px'; if (d.h > 0) fr.style.height = Math.max(60, Math.min(maxH, Math.ceil(d.h))) + 'px'; }
        else if (d.bench === 'addon-err') { pageErr = String(d.message).slice(0, 300); errDraw(); }
      };
      window.addEventListener('message', onMsg);
      const errDraw = () => { const e = last && last.error, box = q('.ao-err'), t = e ? (last.mode === 'setup' ? `This add-on does not start: ${e.during} - “${e.message}”.` : `This add-on stopped: its ${e.during} threw “${e.message}”${e.at != null ? ' at ' + (+e.at).toFixed(6) + ' s' : ''}. It is off its pins until the next Run.`) : pageErr ? 'Its window\'s page reported: ' + pageErr : '';
        hide(box, !t); put(box, t); };
      // (a new run: the page stays if its text is the same - asked of the simulator at the run's first view)
      function reset() {
        const a = board.find(x => x.name === name); last = null; pageErr = null; plainKey = ''; asked = false; run++;
        q('.ao-type').textContent = a ? kindOf(a) : '';
        q('.ao-state').textContent = 'starting'; q('.ao-state').className = 'sc-state ao-state'; errDraw(); pinsDraw(null);
      }
      function frame(text) {
        if (fr && frText === text) { post(); return; }
        const body = q('.ao-body'); body.innerHTML = ''; ready = false; frText = text; fr = document.createElement('iframe'); fr.className = 'ao-frame'; fr.setAttribute('sandbox', 'allow-scripts'); fr.srcdoc = frameHead() + text; body.append(fr);
      }
      const noFrame = () => { fr = null; frText = null; ready = false; };
      // THE SETUP FACE: no run - the add-on as the program's block has it, made on a private thread with no chip
      async function setup() {
        const lo = !(live() ? board : setupList()).some(x => key(x.name) === key(name)) ? looseOf(name) : null, a = lo || setupList().find(x => key(x.name) === key(name)), r0 = ++run;
        q('.ao-state').textContent = 'setup'; q('.ao-state').className = 'sc-state ao-state armed'; { const st = q('.ao-st'); st.hidden = true; st.dataset.k = ''; st.innerHTML = ''; }
        if (!a) { pinsDraw(null); noFrame(); last = null; q('.ao-type').textContent = ''; q('.ao-body').innerHTML = '<div class="xs-idle">' + esc(name) + ' has no { addon } block in this program.</div>'; q('.ao-foot').textContent = ''; errDraw(); return; }
        q('.ao-type').textContent = kindOf(a);
        const r = await preview(a.text, a.settings, a.pins); if (r0 !== run || (live() && !lo)) return;
        const appTool = VAddons.usesIn(a.text).length > 0, memTool = (!!AddonMem.reach(a.text) || appTool) && !Object.keys(a.pins || {}).length && !(VAddons.pinList(a.text) || []).length;      // (v255-pre2) a memory part and nothing on the pins: it works on whatever chip runs - there is no setup to it
        if (lo && !(r.editor && r.editor.length) && !memTool) {      // (v249-pre6) a part looked at from the Add-ons window, not in the program: no pins to pick yet - the way to put it in
          const Pn = q('.ao-pins'); Pn.hidden = false; pinsKey = 'preview'; Pn.innerHTML = '<span class="dim">A look at it: it is not in this program yet.</span> <button data-addprog="1" title="Put an { addon } block for it into this program: then its pins can be chosen here">Add to program</button>'; }
        else pinsDraw(a, r.nodes || {});
        last = { name: a.name, addon: a.type, mode: 'setup', t: 0, running: false, pins: Object.fromEntries(Object.entries(a.pins || {}).filter(([n]) => !(r.nodes && r.nodes[n])).map(([n, p]) => [n, 'P' + p])), drives: {}, nodes: r.nodes || {}, view: r.view === undefined ? null : r.view, signals: r.signals || [], settings: r.settings || {}, error: r.error || null, project: projectBrief(), editor: r.editor || undefined, loose: lo ? true : undefined };
        el.classList.toggle('ao-ed', !!(((r.editor && r.editor.length) || memTool) && !Object.keys(last.pins).length && !Object.keys(last.nodes).length));      // (v250-pre11: not the virtual chip's window - style.css virt-away)
        if (memTool && !AddonMem.reach(a.text)) { q('.ao-state').textContent = 'tool'; q('.ao-foot').textContent = 'uses ' + VAddons.usesIn(a.text).join(', ') + (lo ? '' : ' · its { addon } block keeps what it is set to'); }
        else if (memTool) { q('.ao-state').textContent = 'memory'; q('.ao-foot').textContent = `reads and writes ${AddonMem.reach(a.text) === 'anywhere' ? 'any memory' : 'the program\'s variables'} · of the program that runs: on a Virtual chip, or on the real P1 under its debugger${lo ? '' : ' · its { addon } block keeps what it is set to'}`; }
        else if (r.editor && r.editor.length && !Object.keys(last.pins).length && !Object.keys(last.nodes).length) q('.ao-foot').textContent = `works with the editor · ${last.project && last.project.file ? 'in front: ' + last.project.file : 'no file'}${lo ? '' : ' · its { addon } block keeps its settings'}`;
        else q('.ao-foot').textContent = `setup · ${[...Object.entries(last.pins).map(([n, p]) => n + ' ' + p), ...Object.entries(last.nodes).map(([n, x]) => n + ' ' + x.node)].join(', ') || 'no pins'}${Object.keys(last.settings).length ? ' · ' + Object.entries(last.settings).map(([n, v]) => n + '=' + v).join(' ') : ''} · Run to see it live`;
        errDraw();
        if (typeof r.window === 'string') { frame(r.window); post(); return; }
        noFrame(); plain({ view: last.view, signals: last.signals, actions: [] }, r.defs || []);
      }
      function plain(a, defs) {
        // the plain window: the view as a table, the signals, the actions as buttons (drawn anew only when something changed:
        // a button drawn over between press and release never clicks); in setup, the settings to type
        const rows = a.view && typeof a.view === 'object' && !Array.isArray(a.view) ? Object.entries(a.view) : a.view !== null && a.view !== undefined ? [['view', a.view]] : [];
        const html = (defs && defs.length ? `<table class="ps-tab ao-set">${defs.map(d => `<tr><td class="ps-n" style="--c:#f5d98a" title="${esc(d.says || '')}">${esc(d.name)}</td><td class="ps-v"><input data-set="${esc(d.name)}" data-num="${typeof d.default === 'number' ? 1 : 0}" value="${esc(String(last.settings[d.name] ?? ''))}" title="${esc((d.says || '') + (d.min !== undefined ? ' (' + d.min + ' .. ' + d.max + ')' : ''))}"> ${esc(d.unit || '')}</td></tr>`).join('')}</table>` : '') +
          (rows.length ? `<table class="ps-tab">${rows.map(([n, v]) => `<tr><td class="ps-n" style="--c:#8fc3ff">${esc(n)}</td><td class="ps-v">${val(v)}</td></tr>`).join('')}</table>` : '<div class="xs-idle">This add-on has no view.</div>') +
          // (v242-pre8) its STATUS - the internal variables it declares, as they are now - and its newest notes (what it ignored or refused)
          (a.status && Object.keys(a.status).length ? `<table class="ps-tab ao-status" title="Its status: the internal state it declares, read after every call into it. An AI checks a program against these.">${Object.entries(a.status).map(([n, v]) => { const d = (a.statusIs || []).find(x => x.name === n) || {}; return `<tr><td class="ps-n" style="--c:#f0a8ff" title="${esc((d.is || '') + (d.values ? ' (' + d.values.join(', ') + ')' : ''))}">${esc(n)}</td><td class="ps-v">${val(v)}${d.unit ? ' ' + esc(d.unit) : ''}</td></tr>`; }).join('')}</table>` : '') +
          ((a.notes || []).length ? `<div class="ao-notes" title="Its notes: what it ignored or refused, and why - the newest of ${a.history ? a.history.notes : a.notes.length}">${a.notes.map(n => `<div><span>${(+n.t).toFixed(6)} s</span> ${esc(n.note)}</div>`).join('')}</div>` : '') +
          ((a.signals || []).length ? `<table class="ps-tab ao-sig">${a.signals.map(s => `<tr><td class="ps-n" style="--c:#9ff0b8">${esc(s.name)}</td><td class="ps-v">${s.value === null || s.value === undefined ? '-' : esc(String(+(+s.value).toFixed(4)))} ${esc(s.unit || '')}</td></tr>`).join('')}</table>` : '') +
          ((a.actions || []).length ? `<div class="ao-acts">${a.actions.map(x => `<button data-act="${esc(x.name)}" data-args="${esc(JSON.stringify(x.args || null))}" title="${esc(x.says || '')}">${esc(x.name)}</button>`).join('')}</div>` : '');
        if (html !== plainKey && !(document.activeElement && document.activeElement.dataset && document.activeElement.dataset.set && el.contains(document.activeElement))) { plainKey = html; q('.ao-body').innerHTML = html; }
      }
      // (el._addProg: the same from the Add-ons list's Add to program - lane 5, the guide's Add-ons topic walked: with this window open as "a look at it", the
      // list's button put the block into the program and this window went on saying "it is not in this program yet", with its own Add to program still on it)
      el._addProg = fromList => { const lo = looseOf(name); if (!lo) return false; loose.delete(key(name)); if (!fromList) { try { document.activeElement && document.activeElement.blur(); } catch {} } const r = useInProgram(lo.type); pinsKey = ''; if (r && r.name && r.name !== name) { el.hidden = true; open(r.name); } else setupAll();
        // (while a program runs the block is in the program and not on the running board: the window says that, as the list does - it went on saying "not in this program yet")
        if (live() && !el.hidden) { const Pn = q('.ao-pins'); Pn.hidden = false; pinsKey = 'pending'; Pn.innerHTML = '<span class="dim">In the program now, not on the running board: it is there from the next Run.</span>'; }
        return true; };
      el.addEventListener('click', e => { if (e.target.closest('[data-addprog]')) el._addProg(false); });
      // (lane 5, comfort K and A) A SETTING THAT TAKES A NUMBER reads $FF, 0xFF, %1111_1111, 2_55; what is not a number is NOT written and NOT thrown away - it stays
      // in its box, the edge red, the reason in its hover (zz went into the block as count=zz, and the add-on did not start). Esc puts back what the block says.
      el.addEventListener('change', e => { const i = e.target.closest('[data-set]'); if (!i) return; let v = i.value;
        if (i.dataset.num === '1' && i.value.trim() !== '') { v = numOf(i.value); if (Number.isNaN(v)) { markBad(i, NOTNUM + ' Esc puts back what the program says. ' + (i.dataset.t || i.title || '')); return; } }
        unBad(i); setSetting(name, i.dataset.set, v); });
      el.addEventListener('input', e => { const i = e.target.closest && e.target.closest('[data-set]'); if (i) unBad(i); });
      el.addEventListener('keydown', e => { const i = e.target.closest && e.target.closest('[data-set]'); if (!i || e.key !== 'Escape') return; e.preventDefault(); e.stopPropagation(); unBad(i); i.value = String((last && last.settings && last.settings[i.dataset.set]) ?? ''); i.blur(); });
      function show(a) {
        last = { name: a.name, addon: a.type, mode: 'live', settings: a.settings || {}, t: view ? view.secs : 0, running, pins: Object.fromEntries(Object.entries(a.pins || {}).map(([n, p]) => [n, 'P' + p])), drives: a.drives || {}, nodes: a.nodes || {}, view: a.view, signals: a.signals || [], project: projectBrief(), error: a.error || null, status: a.status || null, statusIs: a.statusIs || [], notes: a.notes || [], history: a.history || null };      // (v242-pre8: status, notes - a window of its own may show them)
        pinsDraw(null);
        put(q('.ao-state'), a.error ? 'stopped' : running ? 'live' : 'paused'); cls(q('.ao-state'), 'sc-state ao-state ' + (a.error ? 'stop' : running ? 'live' : 'paused'));
        // (v242-pre8) ITS STATUS UNDER ITS OWN WINDOW: an add-on with a page of its own shows what it likes there - its declared
        // internal state and its newest note are shown here by the app, for every add-on alike (the plain window has them in its table)
        { const st = q('.ao-st'), S = a.window && a.status ? Object.entries(a.status) : [], N = a.window && a.notes && a.notes.length ? a.notes[a.notes.length - 1] : null;
          const h = S.length || N ? (S.length ? '<span class="k">status</span>' + S.map(([n, v]) => { const d = (a.statusIs || []).find(x => x.name === n) || {}; return `<span title="${esc(n + ': ' + (d.is || '') + (d.values ? ' (' + d.values.join(', ') + ')' : ''))}">${esc(n)} <b>${val(v)}</b></span>`; }).join('') : '') +
            (N ? `<div class="n" title="Its newest note - what it ignored or refused, and why - of ${a.history ? a.history.notes : 1}">${(+N.t).toFixed(6)} s: ${esc(N.note)}</div>` : '') : '';
          if (st.dataset.k !== h) { st.dataset.k = h; st.innerHTML = h; st.hidden = !h; } }
        put(q('.ao-foot'), `${(+last.t).toFixed(6)} s · ${[...Object.entries(last.pins).map(([n, p]) => n + ' ' + p), ...Object.entries(last.nodes).map(([n, x]) => n + ' ' + x.node)].join(', ') || 'no pins'} · ${(a.calls || 0).toLocaleString()} calls`);
        errDraw();
        if (a.window && !asked) { asked = true; const r0 = run; ask({ type: 'addonWindow', name }).then(r => { if (r0 === run && r && typeof r.window === 'string') frame(r.window); }); return; }
        if (a.window) { if (fr) post(); return; }
        noFrame(); plain(a, null);
      }
      el.addEventListener('pointerdown', e => { const b = e.target.closest('[data-act]'); if (!b || e.button !== 0) return; e.preventDefault();
        let args = {}; const want = JSON.parse(b.dataset.args || 'null');
        const go = () => act(name, b.dataset.act, args).then(r => { if (r && r.error) status('Add-on ' + name + ': ' + r.error, 'err'); });
        if (want && typeof want === 'object' && Object.keys(want).length) { aoAsk.text(`${b.dataset.act}: its arguments as JSON`, Object.entries(want).map(([n, w]) => n + ': ' + w).join(', '), '{}').then(t => { if (t === null) return; try { args = JSON.parse(t); } catch { status('Add-on: those arguments are not JSON', 'err'); return; } go(); }); return; }
        go(); });
      return { el, show, reset, setup, data: () => last, tell: msg => { if (!fr || !ready) return false; try { fr.contentWindow.postMessage({ bench: 'addon-msg', msg }, '*'); return true; } catch { return false; } }, event: (kind, data) => { if (!fr || !ready) return false; try { fr.contentWindow.postMessage({ bench: 'addon-event', kind, data }, '*'); return true; } catch { return false; } }, gone: () => window.removeEventListener('message', onMsg) };
    }
    function open(name) {
      const cur = current(), names = name ? [name] : cur.map(a => a.name), done = [];
      for (const n of names) {
        const onB = cur.find(a => key(a.name) === key(n)), real = (onB || looseOf(n) || {}).name; if (!real) continue;
        let w = wins.get(real); if (!w) { w = makeWin(real); wins.set(real, w); if (live() && onB) w.reset(); }
        w.el.hidden = false; delete w.el.dataset.side; window.spin2front && window.spin2front(w.el);
        if (live() && onB) { const a = view && (view.list || []).find(x => x.name === real); if (a) w.show(a); } else w.setup();
        done.push(real);
      }
      rewatch();
      return done;
    }

    // ── the Add-ons window: on the board, and the ones there are ──
    function listDraw() {
      if (!listEl || listEl.hidden) return;
      const L = lib.list(), isL = live(), on0 = isL && view && view.list && view.list.length ? view.list : current().map(a => ({ name: a.name, type: a.type, pins: a.pins }));
      // (v239-pre22) Chip, 7 Dec 2026: "I pressed Add to Program and the source code gets modified, but a new box does not
      // appear in this window." - the simulator was running, and the list was the RUNNING board's. Now, while it runs, an
      // add-on whose block is in the program but not on the running board is listed too, as waiting for the next Run.
      const on = !isL ? on0 : on0.concat((() => { try { const have = new Set(on0.map(a => key(a.name))); return setupList().filter(a => !have.has(key(a.name))).map(a => ({ name: a.name, type: a.type, pins: a.pins, pending: true })); } catch { return []; } })());
      const body = listEl.querySelector('.ao-list');
      // (v239-pre15) its nodes: from the run, or - before one - the block's keys that are node pins of the add-on (read from its text, not run)
      const nodesOf = x => x.nodes ? Object.entries(x.nodes).map(([n, v]) => [n, v.node]) : (() => { try { const src = current().find(c => c.name === x.name), PL = src && VAddons.pinList(src.text) || []; return PL.map(q => [q.name, Object.entries(src.settings || {}).find(([k, v]) => k.toLowerCase() === q.name.toLowerCase() && typeof v === 'string' && !/\?/.test(v))]).filter(r => r[1]).map(r => [r[0], r[1][1]]); } catch { return []; } })();
      const inBlock = isL ? new Set((() => { try { return VAddons.parseBlock(topText()).list.map(x => key(x.name)); } catch { return []; } })()) : null;   // (v239-pre7) while it runs: is its block still in the program?
      const html = `<div class="ao-h">On the board${on.length ? (isL ? ' <span class="dim">· running</span>' : ' <span class="dim">· as this program\'s { addon } blocks have them</span>') : ` <span class="dim">· none: a program puts one on with an { addon NAME } block (${L.length ? 'Add to program, below' : 'once you have an add-on: see below'})</span>`}</div>` +      // (lane 5; the newcomer, FINDINGS-9: with no add-on listed there is no Add to program below to point at)
        on.map(a => `<div class="ao-row${a.error ? ' bad' : ''}"><b>${esc(a.name)}</b> <span class="dim">${esc(a.type || '')}</span> <span class="ao-pins">${[...Object.entries(a.pins || {}).map(([n, p]) => esc(n) + ' P' + p), ...nodesOf(a).map(([n, net]) => esc(n) + ' ' + esc(net))].join(', ')}</span>` +
          `${a.error ? `<div class="ao-bad">${esc(a.error.during)}: ${esc(a.error.message)}</div>` : a.warning ? `<div class="ao-bad">${esc(a.warning)}</div>` : ''}` +
          `${a.pending ? '<div class="ao-bad">In the program, not on the running board: it is there from the next Run. Stop the simulator to configure it</div>' : inBlock && !inBlock.has(key(a.name)) ? '<div class="ao-bad">Its { addon } block is out of the program: it is gone at the next Run</div>' : !isL && !Object.keys(a.pins || {}).length && !nodesOf(a).length && !(() => { try { const c = current().find(x => x.name === a.name); return c && (VAddons.editorIn(c.text) || VAddons.memoryIn(c.text) || VAddons.usesIn(c.text).length) && !(VAddons.pinList(c.text) || []).length; } catch { return false; } })() ? '<div class="ao-bad">No pins yet: give each pin its P number in its { addon } block (PIN=P8; a node a name), or Remove it</div>' : ''}` +
          `<span class="ao-btns">${a.pending ? '' : `<button data-open="${esc(a.name)}" title="${isL ? 'Its window: what it is doing now, and its controls. To configure it (its pins, its settings), stop the simulator first' : 'Its window, where it is set up before a run (the same window shows it live during one)'}">${isL ? 'View' : 'Configure'}</button>`}${inBlock && !inBlock.has(key(a.name)) ? '' : `<button data-rm="${esc(a.name)}" title="Take this one off the board: its { addon } block goes out of this program (Ctrl+Z in the editor brings it back)">Remove</button>`}</span></div>`).join('') +
        `<div class="ao-h">Your add-ons${L.length ? ' <span class="dim">· Open shows an add-on\'s window. Add to program puts it into this program: a part on the chip\'s pins, or a tool with its settings kept here</span>' : ' <span class="dim">· none yet</span>'}</div>` +
        L.map(e => `<div class="ao-row"><b>${esc(e.name)}</b> <span class="dim">${esc(e.describes || '')}</span><div class="ao-pins">${e.pins.map(esc).join(' ') || 'no pins'}${e.window ? ' · its own window' : ''}${AddonMem.reach(lib.get(e.name)) === 'anywhere' ? ' · <span class="ao-ed ao-mem" title="This add-on has a memory part with hard locations: while a program runs (on a Virtual chip, or on the real P1 under its debugger) its window can read and write ANY location of the chip\'s hub memory, and the program\'s variables by name">reads and writes any memory</span>' : AddonMem.reach(lib.get(e.name)) ? ' · <span class="ao-ed ao-mem" title="This add-on has a memory part: while a program runs (on a Virtual chip, or on the real P1 under its debugger) its window can read and write the program\'s variables, by their names - no other memory">reads and writes the program\'s variables</span>' : ''}${(u => u.length ? ' · <span class="ao-ed ao-uses" title="What of the app this add-on\'s window uses, as the add-on states it. It ' + esc(u.map(x => x.says).join('; it ')) + '. It gets nothing else of the app.">uses ' + esc(u.map(x => x.name).join(', ')) + '</span>' : '')(AddonUse.saysOf(lib.get(e.name)))}${VAddons.editorIn(lib.get(e.name)) ? ' · <span class="ao-ed" title="This add-on has an editor part: it reads this project\'s files and can make a file, change one (one edit: Ctrl+Z) and fill the clipboard - when you press one of its commands">works with the editor</span>' : ''}${allowed()[key(e.name)] ? ` · <span class="ao-ed">may change files without asking</span> <button class="ao-mini" data-ask="${esc(e.name)}" title="Ask again before this add-on makes or changes a file that no press of yours began">Ask again</button>` : ''}</div>` +
          `<span class="ao-btns">${!VAddons.editorIn(lib.get(e.name)) && VAddons.circuitOf(lib.get(e.name)) == null ? `<button class="ao-open main" data-tool="${esc(e.name)}" title="Its window: as it is in this program if the program has it - if not, a look at it as it starts out (Add to program puts it on the pins)">Open</button>` : ''}${VAddons.editorIn(lib.get(e.name)) ? `${e.window ? `<button class="ao-open main" data-tool="${esc(e.name)}" title="Its window, on the file in front - no { addon } block needed">Open</button>` : ''}${(e.window ? [] : declOf(lib.get(e.name)).filter(c => c.menu)).map(c => `<button data-cmd="${esc(e.name)}" data-c="${esc(c.name)}" title="${esc(c.says || c.name)} - on the file in front">${esc(c.name)}</button>`).join('')}` : ''}<button data-use="${esc(e.name)}" title="Put an { addon } block for it into this program: then give each pin its P number">Add to program</button><button data-src="${esc(e.name)}" title="Its code, in a window: to read, and to change (Check and keep)">View / edit code</button><button data-exp="${esc(e.name)}" title="Write it out as a file (NAME.addon.txt): to keep a copy, move it to another computer, or give it to someone">Export…</button>${e.previous ? `<button data-undo="${esc(e.name)}" title="It was replaced: put back the one before">Put back</button>` : ''}<button data-del="${esc(e.name)}" title="Take it out of your add-ons">Remove</button></span></div>`).join('') +
        `<div class="ao-foot2"><button data-imp="1" title="Add add-ons from files (NAME.addon.txt; several can be chosen at once; the older NAME.addon.js too)">Add from a file…</button><span class="dim">To make one: connect your AI (AI Access) and ask it - “make me an add-on for a …”.</span></div>`;
      if (body.dataset.k !== html) {
        // (lane 5, comfort J) THE FOCUS IS NOT THROWN AWAY BY A REDRAW: a button pressed with the keyboard (Add to program, Remove ...) is drawn anew with the list - the
        // focus goes to the same button of the same add-on, or, when that button is gone with its row, to the window itself: the next Tab goes on from there
        const a = listEl.ownerDocument.activeElement, had = a && body.contains(a) && a.tagName === 'BUTTON' ? Object.entries(a.dataset)[0] : null;      // (its own document: the window may be detached)
        body.dataset.k = html; body.innerHTML = html;
        if (had) { const again = [...body.querySelectorAll('button')].find(b => b.dataset[had[0]] === had[1]); (again || listEl).focus({ preventScroll: true }); }
      }
    }
    function openList() {
      if (!listEl) {
        listEl = document.createElement('div'); listEl.className = 'sc-win ao-win ao-listwin'; listEl.id = 'ao-list'; listEl.tabIndex = -1;
        listEl.innerHTML = `<div class="vp2-analog-head"><span class="mon-title">Add-ons</span><button class="x" title="Close">✕</button></div><div class="ao-list"></div>`;
        document.body.append(listEl);
        listEl.querySelector('.x').onclick = () => { listEl.hidden = true; rewatch(); };
        drag(listEl, listEl.querySelector('.vp2-analog-head'));
        listEl.addEventListener('click', e => {
          const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
          if (d.open) open(d.open);
          else if (d.tool) openTool(d.tool);
          else if (d.cmd) runEditor(d.cmd, d.c, {}, { press: true });
          else if (d.ask) allow(d.ask, false);
          else if (d.rm) removeInst(d.rm);
          else if (d.use) { const w = [...wins.values()].map(x => x.el).find(x => x && !x.hidden && x._addProg && looseOf(x.dataset.addon) && key(looseOf(x.dataset.addon).type) === key(d.use)); if (!(w && w._addProg(true))) useInProgram(d.use); }      // (a window of it open as "a look at it" becomes the program's own)
          else if (d.src) showText(d.src);
          else if (d.exp) { const t = lib.get(d.exp); if (t != null) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/plain' })); a.download = d.exp + '.addon.txt';      // (v239-pre10: .txt - a .js file is run by Windows on a double click and refused by mail)
             a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); } }
          else if (d.undo) lib.undo(d.undo);
          else if (d.del) aoAsk.yes('Take ' + d.del + ' out of your add-ons?', 'Its { addon } blocks in programs stay, and will say the add-on is missing.', 'Take it out').then(ok => { if (ok) lib.remove(d.del); });
          // (v256-pre2; Kaio, the forum's #634, Safari: "If one has used the memory add-on already, adding an additional add-on file doesn't work, the
          // confirmation dialog will not be presented anymore and the selected add-on is not added ... one needs to start the bench again.") THE
          // PICKER'S INPUT IS IN THE DOCUMENT while its dialog is open (pickerInput, src/app.js): it was made and never put in the page, and Safari
          // may collect such an input before the person has chosen - then its change never comes. A fresh page seldom collects anything; a page
          // where an add-on has been running does. The app's other pickers were mended so for dgately's report (29 Nov 2026); this one was not.
          // (lane 5, the guide's Add-ons topic walked cold: "the release's Add-ons folder has several") SEVERAL FILES CAN BE TAKEN IN ONE GO - the chooser took one,
          // so three add-ons were three trips through it and three questions. One question names them all; a file that is no add-on is named and left out.
          else if (d.imp) { const o = { accept: '.txt,.js,.addon', multiple: true }, i = window.pickerInput ? window.pickerInput(o) : Object.assign(document.createElement('input'), { type: 'file' }, o); i.onchange = async () => { const files = [...i.files]; i.remove(); if (!files.length) return;
            const got = [], not = []; for (const f of files) { const t = await f.text(), n = VAddons.aboutName(t) || f.name.replace(/\.addon\.(?:txt|js)$|\.addon$|\.js$|\.txt$/i, '').replace(/ ?\(\d+\)$/, ''); if (VAddons.NAME_OK.test(n) && !got.some(g => key(g.n) === key(n))) got.push({ n, t }); else not.push(f.name); }
            const none = not.length ? (not.length === 1 ? not[0] + ' has' : not.join(', ') + ' have') + ' no add-on name in ' + (not.length === 1 ? 'it' : 'them') : '';
            if (!got.length) { status(files.length === 1 ? 'That file has no add-on name in it' : 'None of those files has an add-on name in it', 'err'); return; }
            const names = got.map(g => '“' + g.n + '”'), list = names.length === 1 ? names[0] : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
            if (!await aoAsk.yes(`Add ${list} to your add-ons?`, 'An add-on is code. It runs fenced off inside the simulator - no network, no files of its own, no serial port - and one that works with the editor can change the files you have open when you press its commands. Only add ones from people you trust.', got.length === 1 ? 'Add it' : 'Add them')) { status(got.length === 1 ? 'Add-on ' + got[0].n + ' was not added' : 'The ' + got.length + ' add-ons were not added', ''); return; }
            const uses = new Set(); for (const g of got) { lib.put(g.n, g.t); for (const u of AddonUse.saysOf(g.t)) uses.add(u.name); }
            status((got.length === 1 ? 'Add-on ' + got[0].n + ' added' : got.length + ' add-ons added: ' + got.map(g => g.n).join(', ')) + (uses.size ? ' - ' + (got.length === 1 ? 'it uses' : 'they use') + ': ' + [...uses].join(', ') + ' (the Add-ons window says what each is)' : '') + (none ? '. ' + none : ''), 'ok'); }; i.click(); }
        });
      }
      listEl.hidden = false; delete listEl.dataset.side; window.spin2front && window.spin2front(listEl); listEl.querySelector('.ao-list').dataset.k = ''; listDraw(); rewatch();
    }
    // (v239-pre9) an add-on's code in a window of its own. (It was sent to the editor as NAME.addon.js, which the editor
    // refuses - only .spin2 and .spin are its files - so the button did nothing. Chip, 6 Dec 2026: "'Text' doesn't do anything.")
    // (v239-pre11) AND THE PERSON CAN CHANGE IT THERE. Chip: "It's nice that we can view the code, but we can't edit it,
    // right?" The window's text is a box to type in; "Check and keep" gives it the check an AI's put gets (in a simulator
    // thread: does it read, is it shaped right, does a first use of each function throw, is the state plain data) and
    // keeps it only when that passes - the one before stays for Put back. Nothing of the add-on runs in the page.
    let textEl = null, textName = null, textKept = '';
    const textDirty = () => !!textEl && !textEl.hidden && textName !== null && textEl.querySelector('.ao-code').value !== textKept;
    const textNote = (kind, lines) => { const b = textEl.querySelector('.ao-chk'); b.className = 'ao-chk ' + kind; b.hidden = !lines.length; b.innerHTML = lines.map(l => '<div>' + esc(l) + '</div>').join(''); };
    const textMark = () => { const d = textDirty(); textEl.querySelector('.ao-edited').hidden = !d; textEl.querySelector('.ao-keep').disabled = !d; textEl.querySelector('.ao-revert').disabled = !d; };
    // (v239-pre12) THE PARTS BY THEIR LABELS: the code's  // == PINS ==  lines (the recipe's LABEL THE PARTS) as a list to jump by
    let jumpT = 0;
    function textJumps() {
      const sel = textEl.querySelector('.ao-jump'), L = VAddons.labels(textEl.querySelector('.ao-code').value);
      const html = L.length ? '<option value="">Go to…</option>' + L.map(l => `<option value="${l.at}">${l.part === 'WINDOW' && l.text.length > 6 || l.part === 'BEHAVIOUR' ? '\u00a0\u00a0' : ''}${esc(l.text)}</option>`).join('') : '<option value="">no labelled parts</option>';
      if (sel.dataset.k !== html) { sel.dataset.k = html; sel.innerHTML = html; } sel.disabled = !L.length; sel.value = '';
    }
    function textGo(at) {
      const c = textEl.querySelector('.ao-code'); let line = 0; for (let i = 0; i < at && i < c.value.length; i++) if (c.value.charCodeAt(i) === 10) line++;
      const lh = parseFloat(getComputedStyle(c).lineHeight) || 17.4; c.focus(); c.setSelectionRange(at, at); c.scrollTop = Math.max(0, line * lh - 6); c.scrollLeft = 0;
    }
    function textLoad(name) { textName = name; textKept = lib.get(name) || ''; textEl.querySelector('.mon-title').textContent = name; const c = textEl.querySelector('.ao-code'); c.value = textKept; c.scrollTop = 0; c.selectionStart = c.selectionEnd = 0; textNote('', []); textMark(); textJumps(); }
    async function textKeep() {
      const name = textName, text = textEl.querySelector('.ao-code').value, btn = textEl.querySelector('.ao-keep'); if (name === null || text === textKept) return { kept: false };
      btn.disabled = true; textNote('wait', ['Checking it…']);
      const c = await askPw({ type: 'ai-addon-check', text }, 20000, 'the check');
      if (textName !== name) return { kept: false };
      const problems = !c ? ['the check did not answer'] : c.error ? [c.error.message || String(c.error)] : c.ok ? [] : (c.problems || ['it did not pass the check']);
      if (c && c.ok && c.about && c.about.name && key(c.about.name) !== key(name)) problems.push('its about.name is now ' + c.about.name + ': this add-on is ' + name + ' - keep that name here (another name would be another add-on: Export…, then Add from a file…)');
      if (problems.length) { textNote('bad', ['Not kept:', ...problems.map(x => '· ' + x)]); textMark(); return { kept: false, problems }; }
      const r = lib.put(name, text, { describes: (c.about && c.about.describes) || '', pins: (c.pins || []).map(x => x.name), settings: (c.settings || []).map(x => x.name), window: !!(c.has && c.has.window) });
      if (r && r.error) { textNote('bad', ['Not kept: ' + r.error]); textMark(); return { kept: false, problems: [r.error] }; }
      textKept = text; textMark();
      textNote('ok', ['Kept. The one before is there for Put back.' + (live() ? ' The program running now has the add-on as it was at its Run: Run again for this one.' : ''), ...(c.warnings || []).map(x => 'Note: ' + x)]);
      status('Add-on ' + name + ' kept', 'ok');
      return { kept: true, warnings: c.warnings || [] };
    }
    // the library changed under an open code window (an AI's put, Put back, Remove)
    function textSync() {
      if (!textEl || textEl.hidden || textName === null) return;
      const now = lib.get(textName);
      if (now === null) { textNote('bad', [textName + ' is no longer among your add-ons. Check and keep would put this text back.']); textKept = ''; textMark(); return; }
      if (now === textKept) return;
      if (!textDirty()) { const n = textName; textLoad(n); textNote('ok', ['It was changed (an AI, or Put back): this is it now.']); }
      else { textKept = now; textMark(); textNote('wait', ['It was changed elsewhere while you were typing. Check and keep puts yours in its place; Revert takes the other one.']); }
    }
    function showText(name, force) {
      if (lib.get(name) == null) { status('There is no add-on called ' + name, 'err'); return false; }
      if (!textEl) {
        textEl = document.createElement('div'); textEl.className = 'sc-win ao-win ao-textwin'; textEl.id = 'ao-text';
        textEl.innerHTML = `<div class="vp2-analog-head"><span class="mon-title"></span><span class="dim ao-type">its code</span><select class="ao-jump" title="Go to one of its labelled parts (the lines  // == PINS ==  in the code)"></select><span class="sc-state ao-edited trig" hidden>edited</span>` +
          `<button class="ao-keep" title="Check it as an AI's add-on is checked, and keep it if it passes. The one before stays for Put back.">Check and keep</button><button class="ao-revert" title="Throw your changes away: back to the add-on as it is kept">Revert</button><button class="ao-copy" title="Copy all of it">Copy</button><button class="x" title="Close">✕</button></div>` +
          `<textarea class="ao-code" spellcheck="false" autocomplete="off" autocapitalize="off" wrap="off" title="The add-on's code. Change it here, then Check and keep (Ctrl+S). Tab indents; Esc, then Tab, leaves the box."></textarea><div class="ao-chk" hidden></div>`;
        document.body.append(textEl);
        const c = textEl.querySelector('.ao-code');
        // (lane 5, comfort I: "the same tomorrow") THE CODE BOX'S HEIGHT, dragged by its corner, IS KEPT (localStorage 'spin2.aoCodeH') and given back when the
        // window is made - never taller than the page lets it be (the stylesheet's own limit, read at that moment)
        { let h0 = 0; try { h0 = +localStorage.getItem('spin2.aoCodeH') || 0; } catch (x) {}
          if (h0 >= 160) c.style.height = Math.max(160, Math.min(h0, window.innerHeight - 260)) + 'px';
          const keepH = () => { const h = parseFloat(c.style.height); if (h >= 160) { try { localStorage.setItem('spin2.aoCodeH', String(Math.round(h))); } catch (x) {} } };
          c.addEventListener('mouseup', keepH); c.addEventListener('pointerup', keepH); }
        textEl.querySelector('.x').onclick = () => { const shut = () => { textEl.hidden = true; textName = null; }; if (!textDirty()) return shut(); aoAsk.yes('Leave your changes to ' + textName + '?', 'They have not been kept (Check and keep).', 'Leave them').then(ok => { if (ok) shut(); }); };
        textEl.querySelector('.ao-copy').onclick = () => { try { navigator.clipboard.writeText(c.value).then(() => status('Copied', 'ok'), () => status('The browser did not let it be copied: select it and press Ctrl+C', 'err')); } catch { status('The browser did not let it be copied: select it and press Ctrl+C', 'err'); } };
        textEl.querySelector('.ao-keep').onclick = () => { textKeep(); };
        textEl.querySelector('.ao-revert').onclick = () => { if (textName !== null) textLoad(textName); };
        c.addEventListener('input', () => { textMark(); clearTimeout(jumpT); jumpT = setTimeout(textJumps, 400); });
        textEl.querySelector('.ao-jump').addEventListener('change', e => { const v = e.target.value; e.target.value = ''; if (v !== '') textGo(+v); });
        // (lane 5, comfort J) THE KEYBOARD IS NOT HELD IN THE BOX: Tab indents, as in any code box - Esc, then Tab (or Shift+Tab), goes on to the next control
        let tabOut = false; c.addEventListener('blur', () => { tabOut = false; });
        c.addEventListener('keydown', e => {
          if (e.key === 'Escape') { tabOut = true; e.stopPropagation(); return; }
          if (e.key === 'Tab' && tabOut) { e.stopPropagation(); return; }
          if (e.key !== 'Shift' && e.key !== 'Control' && e.key !== 'Alt' && e.key !== 'Meta') tabOut = false;
          if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); document.execCommand('insertText', false, '  '); }       // (two spaces, and Ctrl+Z still works)
          else if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) { e.preventDefault(); e.stopPropagation(); textKeep(); }
          else e.stopPropagation();                                                // (the app's own keys - F5, Ctrl+F ... - are not for this box)
        });
        drag(textEl, textEl.querySelector('.vp2-analog-head'));
      }
      if (!force && textDirty() && key(textName) !== key(name)) { aoAsk.yes('Leave your changes to ' + textName + '?', 'They have not been kept (Check and keep).', 'Leave them').then(ok => { if (ok) showText(name, true); }); return false; }      // (asked in the page; on Yes it comes back here with force)
      if (!(textDirty() && key(textName) === key(name))) textLoad(name);
      textEl.hidden = false; delete textEl.dataset.side; window.spin2front && window.spin2front(textEl);
      return true;
    }
    // an { addon NAME } block for an add-on into the top file: after the last one there is, or at the top. The first of
    // its kind goes by the add-on's own name; another gets NAME_2, NAME_3 ...
    function useInProgram(type) {
      const text = lib.get(type); if (text == null) return { error: 'no add-on called ' + type };
      const src = topText(), B = VAddons.findBlocks(src), e = lib.list().find(x => key(x.name) === key(type)) || { name: type, pins: [] }, taken = new Set(B.map(a => key(a.name)));
      let inst = ''; if (taken.has(key(e.name))) { let n = 2; while (taken.has(key(e.name + '_' + n))) n++; inst = e.name + '_' + n; }
      const PL = VAddons.pinList(text) || (e.pins || []).map(n => ({ name: n, node: false }));      // (a pin that carries volts goes on a node: a name, not a P number)
      const blk = VAddons.newBlock(e.name, inst, PL.filter(p => !p.optional).map(p => p.name + (p.node ? '=?' : '=P?')))      /* (an optional pin is left out: the window's pin row adds it) */, last = B.length ? B[B.length - 1] : null;
      if (last) { let at = last.to; if (src[at] === '\r') at++; if (src[at] === '\n') at++; else if (at >= src.length) { editTop(src + '\n' + blk + '\n'); at = -1; } if (at >= 0) editTop(src.slice(0, at) + blk + '\n' + src.slice(at)); }
      else editTop(blk + '\n' + src);
      status('An { addon ' + e.name + ' } block is in the program: give each pin its P number (PIN=P8)' + (PL.some(p => p.node) ? ' and each node a name (OUT1=m1)' : ''), 'ok');
      return { block: blk, name: inst || e.name };
    }
    // (v239-pre7) one add-on off the board: its { addon } block out of the top file (through the editor: Ctrl+Z
    // brings it back). Chip, 6 Dec 2026, of a U2 that Use had added by mistake: "How do I make it go away?"
    function removeInst(name) {
      const src = topText(), now = VAddons.removeFromBlock(src, name);
      if (now === null) { status('Add-on ' + name + ': it has no { addon } block in this program', 'err'); return { error: 'no add-on called ' + name + ' in this program' }; }
      editTop(now);
      if (live()) { status('Add-on ' + name + '\'s { addon } block is out of the program - it is gone at the next Run (Ctrl+Z in the editor brings it back)', 'ok'); listDraw(); }
      else {
        for (const [n, w] of wins) if (key(n) === key(name)) { w.el.remove(); w.gone(); wins.delete(n); }
        status('Add-on ' + name + ' removed: its { addon } block is out of the program (Ctrl+Z in the editor brings it back)', 'ok'); setupAll(); rewatch();
      }
      return { removed: name };
    }
    // (v239-pre17) THE ADD-ONS ON THE BOARD ARE IN THE TOOLS LIST, each by its name: a click opens its window - its setup
    // face before a run (where it is set up: the leds add-on's shape is drawn and dragged there), live during one. Chip,
    // 6 Dec 2026: "It needs to somehow get access to the addon LEDs, maybe through the list in Virtual Tools."
    // (v239-pre25) NO LIST OF THEM IN THE TOOLS LIST. Chip, 7 Dec 2026: "I'm a little hesitant to have a size-changing
    // list under virtual tools." - the Tools list is a fixed map; the one entry, Add-ons…, says how many the program
    // has ("Add-ons… (4)": its data-n, drawn by the style sheet, so its own text stays), and its window is the way in.
    let toolsKey = null;
    function toolsDraw() {
      const b = document.getElementById('vp2-addons'); if (!b) return;
      let n = 0; try { n = current().length; } catch {}
      if (n === toolsKey) return; toolsKey = n;
      if (n) b.dataset.n = String(n); else delete b.dataset.n;
    }
    setInterval(toolsDraw, 1200); setTimeout(toolsDraw, 0);
    const afterLoad = () => { if (watching()) rewatch(); };
    return { lib, list: lib.list, get: lib.get, put: lib.put, remove: lib.remove, undo: lib.undo, forSource, forRun, ensure, take, acted, act, open, openList, watching, afterLoad, afterStop, textChanged, setSetting, setText, toolsDraw, useInProgram, removeInst, showText, runEditor, menuFor, openTool, editorCommands: n => { const t = lib.get(n); return t == null ? null : declOf(t); }, asks: asksNow, answer: answerAsk, waitAsk, results: () => AddonUse.results(), tellAll: (kind, data, pick) => { let n = 0; for (const [nm, w] of wins) { if (w.el.hidden) continue; const i = instOf(nm); if (pick && !pick(nm, i)) continue; if (w.event(kind, data)) n++; } return n; }, projectNow: n => projectFull(n ? instOf(n) || current().find(a => key(a.type) === key(n)) || null : null), textKeep, live, current: () => current().map(a => ({ name: a.name, type: a.type, pins: { ...a.pins }, settings: { ...a.settings } })), data: n => { const w = wins.get(n); return w ? w.data() : null; },
      view: () => view, board: () => board.map(a => ({ name: a.name, type: a.type, pins: { ...a.pins }, settings: { ...a.settings } })), isOpen: n => n ? !!wins.get(n) && !wins.get(n).el.hidden : !!listEl && !listEl.hidden, win: n => wins.get(n) ? wins.get(n).el : null };
  }
  return { create, get FRAME_HEAD() { return frameHead(); } };
})();
