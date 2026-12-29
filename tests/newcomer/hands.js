// Lane 9, the newcomer: a pair of hands and eyes for someone who has never seen the app.
// It keeps ONE page open and takes one-line orders over HTTP, so a walk can be done a step at a time and looked at.
// Real mouse moves and real keys only (page.mouse / page.keyboard); "tip" and "at" only READ what is under the
// pointer (a hover's words cannot be photographed in a headless browser). A fresh profile: "fresh W H [light|dark]".
//   node tests/newcomer/hands.js [port] [pictures' folder]      then:  curl -s localhost:PORT -d 'shot first'
const http = require('http'), path = require('path'), fs = require('fs');
const { chromium } = require('playwright');
const PORT = +process.argv[2] || 7709, PICS = process.argv[3] || path.join(__dirname, 'pictures');
const PAGE = 'file://' + path.resolve(__dirname, '../../dist/p2-bench.html');
fs.mkdirSync(PICS, { recursive: true });
let browser, ctx, page, log = [], pos = [0, 0];
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function fresh(w, h, scheme, board) {   // board: 'p2board' or 'p1board' - the tests' simulated board behind the serial port (tests/fake-p2.js)
  if (ctx) await ctx.close();
  ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme || 'dark', deviceScaleFactor: 1 });
  page = await ctx.newPage(); log = [];
  page.on('pageerror', e => log.push('PAGEERROR ' + e.message));
  page.on('console', m => { if (m.type() === 'error') log.push('console.error ' + m.text().slice(0, 300)); });
  page.on('dialog', d => { log.push('DIALOG ' + d.type() + ': ' + d.message().slice(0, 200)); (d.type() === 'beforeunload' ? d.accept() : d.dismiss()).catch(() => {}); });   // "Leave site?" is answered Leave: a reload is what was asked for
  page.on('filechooser', fc => { log.push('FILECHOOSER (the browser\'s file box) multiple=' + fc.isMultiple()); page._fc = fc; });
  page.on('popup', p => log.push('POPUP ' + p.url()));
  page.on('download', d => log.push('DOWNLOAD ' + d.suggestedFilename()));
  if (board) await page.addInitScript({ path: path.join(__dirname, '..', 'fake-p2.js') });
  if (board === 'p1board') await page.addInitScript({ path: path.join(__dirname, '..', 'lib', 'p1chip.js') });
  await page.goto(PAGE); await sleep(1500);
  if (board === 'p1board') await page.evaluate(() => {   // as tests/p1-realdebug-checks.js: the simulator's own P1 behind the port
    const src = id => document.getElementById(id).textContent;
    const mk = new Function(src('p1rom-src') + '\n' + src('p1sim-src') + '\nreturn { P1, rom: Uint8Array.from(atob(P1_ROM_B64), c => c.charCodeAt(0)) };')();
    // the starter blink.spin has no clock settings: the chip runs on its RC clock and the debugger talks at 19,200 (as the tests' RCFAST case)
    Object.assign(__fakeP2, { chip: 'p1', p1AnyBaud: true, p1Run: (ram, push) => {
      const chip = P1Chip(mk.P1, mk.rom, ram, { baud: window.__chipBaud || 19200, freq: window.__chipFreq || 13700000 }); let on = true; window.__chip = chip;
      const tick = () => { if (!on) return; const t = performance.now(), acc = []; while (performance.now() - t < 12) acc.push(...chip.run(100000)); if (acc.length) push(new Uint8Array(acc)); setTimeout(tick, 0); }; tick();
      return { write: b => chip.write(b), stop: () => { on = false; } };
    } });
  });
  return 'fresh ' + w + 'x' + h + ' ' + (scheme || 'dark') + (board ? ' with a ' + board : '');
}
const AT = `(([x,y])=>{const out=[];let e=document.elementFromPoint(x,y);if(!e)return 'nothing';
  const cs=getComputedStyle(e);let n=e,d=0;
  while(n&&n.nodeType===1&&d<7){const r=n.getBoundingClientRect();
    out.push((d?'  ^ ':'')+n.tagName.toLowerCase()+(n.id?'#'+n.id:'')+(typeof n.className==='string'&&n.className?'.'+n.className.trim().split(/\\s+/).join('.'):'')
      +' ['+Math.round(r.left)+','+Math.round(r.top)+' '+Math.round(r.width)+'x'+Math.round(r.height)+']'
      +(n.getAttribute('title')?'  TITLE="'+n.getAttribute('title')+'"':'')+(n.getAttribute('aria-label')?'  ARIA="'+n.getAttribute('aria-label')+'"':'')
      +(n.disabled?'  DISABLED':'')+(d===0?'  text="'+(n.innerText||n.value||'').replace(/\\s+/g,' ').slice(0,90)+'"  cursor='+cs.cursor:''));
    n=n.parentElement;d++;}
  return out.join('\\n');})`;
async function order(line) {
  const m = line.trim().match(/^(\S+)\s*([\s\S]*)$/); if (!m) return 'empty';
  const cmd = m[1], rest = m[2], a = rest.split(/\s+/), n = a.map(Number);
  switch (cmd) {
    case 'fresh': return fresh(n[0] || 1366, n[1] || 768, a[2], a[3]);
    case 'reload': await page.reload(); await sleep(1500); return 'reloaded (the profile is kept)';
    case 'move': await page.mouse.move(n[0], n[1], { steps: 8 }); pos = [n[0], n[1]]; await sleep(n[2] || 700); return 'moved';
    case 'click': await page.mouse.move(n[0], n[1], { steps: 6 }); pos = [n[0], n[1]]; await sleep(120);
      await page.mouse.click(n[0], n[1], { button: a[2] === 'right' ? 'right' : 'left', clickCount: a[2] === 'double' ? 2 : 1 }); await sleep(450); return 'clicked';
    case 'drag': await page.mouse.move(n[0], n[1], { steps: 5 }); await page.mouse.down(); await page.mouse.move(n[2], n[3], { steps: 14 }); await sleep(150); await page.mouse.up(); pos = [n[2], n[3]]; await sleep(300); return 'dragged';
    case 'down': await page.mouse.down(); return 'down';
    case 'up': await page.mouse.up(); return 'up';
    case 'wheel': await page.mouse.wheel(n[0], n[1]); await sleep(300); return 'wheeled';
    case 'key': for (const k of a) { await page.keyboard.press(k); await sleep(120); } await sleep(250); return 'pressed ' + rest;
    case 'type': await page.keyboard.type(rest.replace(/\\n/g, '\n').replace(/\\t/g, '\t'), { delay: 12 }); await sleep(250); return 'typed';
    case 'wait': await sleep(n[0] || 500); return 'waited';
    case 'shot': { const f = path.join(PICS, a[0] + '.png'); const o = { path: f };
      if (n.length >= 5 && !isNaN(n[4])) o.clip = { x: n[1], y: n[2], width: n[3], height: n[4] };
      await page.screenshot(o); return f; }
    case 'at': case 'tip': return page.evaluate('(' + AT + ')([' + (isNaN(n[0]) ? pos[0] : n[0]) + ',' + (isNaN(n[1]) ? pos[1] : n[1]) + '])');
    case 'focus': return page.evaluate(`(()=>{const e=document.activeElement;if(!e)return 'none';const r=e.getBoundingClientRect();return e.tagName+(e.id?'#'+e.id:'')+'.'+e.className+' ['+Math.round(r.left)+','+Math.round(r.top)+' '+Math.round(r.width)+'x'+Math.round(r.height)+'] "'+(e.innerText||e.value||'').slice(0,60)+'"';})()`);
    case 'log': { const s = log.join('\n') || 'nothing logged'; if (a[0] === 'clear') log = []; return s; }
    case 'cancelfile': if (page._fc) { await page._fc.setFiles([]).catch(e => log.push('cancel: ' + e.message)); page._fc = null; return 'file box left empty'; } return 'no file box is open';
    case 'givefile': if (page._fc) { await page._fc.setFiles(a); page._fc = null; await sleep(600); return 'file given'; } return 'no file box is open';
    case 'read': return page.evaluate(rest);   // reading only: what a hover or a hidden word says
    case 'store': return page.evaluate('JSON.stringify(Object.keys(localStorage).map(k=>k+" ("+localStorage[k].length+")"))');
    case 'bye': setTimeout(() => process.exit(0), 100); return 'bye';
  }
  return 'unknown order: ' + cmd;
}
(async () => {
  browser = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'], args: process.env.NOT_A_ROBOT ? ['--disable-blink-features=AutomationControlled'] : [] });   // NOT_A_ROBOT=1: navigator.webdriver is false, as in a person's browser
  http.createServer((req, res) => { let b = ''; req.on('data', c => b += c); req.on('end', async () => {
    let out = []; for (const line of b.split('\n')) { if (!line.trim()) continue;
      try { out.push(String(await order(line))); } catch (e) { out.push('FAILED ' + line + ': ' + e.message.split('\n')[0]); } }
    res.end(out.join('\n') + '\n'); }); }).listen(PORT, () => console.log('hands ready on ' + PORT));
})();
