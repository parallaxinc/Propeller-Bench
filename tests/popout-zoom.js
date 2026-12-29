// v260-pre26: A DETACHED WINDOW AND THE BROWSER'S ZOOM, in a real browser window (Chip, 23 Dec 2026, a page at 150%: the window "came out small/regular").
// The page is zoomed as Ctrl + does it (an extension's chrome.tabs.setZoom - a test cannot press the browser's own keys), a window is detached, and
// the detached window is zoomed before it opens ('pre': the browser remembers a detached window's zoom) or while it is open ('live').
// NOT IN THE SUITE (it needs xvfb, a window manager and --load-extension). Run:
//   xvfb-run -a -s "-screen 0 2560x1440x24" sh -c 'openbox & sleep 1; node tests/popout-zoom.js dist/p2-bench.html 3 /tmp/z.png exec 1.5 pre'
//   arguments: the page, the page's zoom step (0 = 100%, 1 = 110, 2 = 125, 3 = 150, 4 = 175, 5 = 200), a picture of the screen, the window (dg | exec | kb),
//   the detached window's zoom (1.5), pre | live, and (pre28) its zoom after that. Right: "detached" has device = the page's (a window that grows: its whole content), bars and over 0.
const path = require('path'), EXT = path.join(__dirname, 'lib', 'zoom-ext');
const { chromium } = require('playwright');const cp=require('child_process');
const [,,html0,presses,out,which,popz,when,then]=process.argv;const html=path.resolve(html0);const sh=c=>{try{return cp.execSync(c,{encoding:'utf8'}).trim()}catch(e){return 'ERR '+String(e.stderr||e).slice(0,200)}};
(async()=>{const ctx=await chromium.launchPersistentContext('/tmp/prof-z'+Date.now(),{headless:false,viewport:null,args:['--window-size=1700,1000','--window-position=0,0','--disable-extensions-except='+EXT,'--load-extension='+EXT]});
const pg=ctx.pages()[0];await pg.goto('file://'+html);await pg.waitForFunction(()=>window.PropellerBench&&window.spin2pop);await pg.bringToFront();await pg.evaluate(()=>{const o=window.open;window.open=function(u,n,f){const w=o.call(window,u,n,f);const m=/width=(\d+),height=(\d+)/.exec(f||'');if(w&&m)w.resizeTo(+m[1]+(w.outerWidth-w.innerWidth),+m[2]+(w.outerHeight-w.innerHeight));return w}});await pg.waitForTimeout(500);
const wid=sh('xdotool search --onlyvisible --class chrom | tail -1');
if(+presses){let sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:8000});const z=[1,1.1,1.25,1.5,1.75,2][+presses];console.log('zoom set',await sw.evaluate(async z=>{const ts=await chrome.tabs.query({});for(const t of ts)if(/^file:/.test(t.url||''))await chrome.tabs.setZoom(t.id,z);return ts.map(t=>t.url.slice(0,30))},z));await pg.waitForTimeout(600)}
console.log('main: dpr',await pg.evaluate(()=>[devicePixelRatio,innerWidth,outerWidth]));
await pg.evaluate(async()=>{await spin2project.openFile({name:'t.spin'},new TextEncoder().encode('CON\n  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\nPUB go | i\n  dira[23..16]~~\n  repeat\n    !outa[16]\n    i++\n    waitcnt(clkfreq/10000 + cnt)\n'),{asTop:true})});
let sel;
if(which==='exec'){await pg.click('#tbg-virtual .tb-sim');await pg.waitForTimeout(2000);await pg.click('#vp2-run');await pg.waitForTimeout(500);await pg.click('#vp2-p1exec');await pg.waitForTimeout(900);sel='.sy-p1exec';}
else if(which==='kb'){await pg.click('#tb-kb');await pg.waitForTimeout(800);sel='.kb-win';}
else{await pg.evaluate(()=>{const b=[...document.querySelectorAll('#tbm-edit button')].find(x=>/Diagram/.test(x.textContent));b.click()});await pg.waitForTimeout(800);sel='.dg-win';}
const inpage=await pg.evaluate(s=>{const e=document.querySelector(s),r=e.getBoundingClientRect();return {css:[Math.round(r.width),Math.round(r.height)],device:[Math.round(r.width*devicePixelRatio),Math.round(r.height*devicePixelRatio)],scroll:e.scrollHeight}},sel);
const sw0=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:8000});const setPop=z=>sw0.evaluate(async z=>{for(const t of await chrome.tabs.query({}))if(!/^file:/.test(t.url||''))try{await chrome.tabs.setZoom(t.id,z)}catch(e){}},z);
if(popz&&when==='pre'){const [p0]=await Promise.all([ctx.waitForEvent('page'),pg.evaluate(()=>{window.__w0=window.open('','z0','popup=yes,width=300,height=200')})]);await p0.waitForTimeout(400);await setPop(+popz);await p0.waitForTimeout(400);await p0.close();}
const toasts=[];await pg.exposeFunction('__toast',t=>toasts.push(t));await pg.evaluate(()=>{const o=window.spin2toast;window.spin2toast=function(t){window.__toast(String(t));return o&&o.apply(this,arguments)}});
const [pop]=await Promise.all([ctx.waitForEvent('page'),pg.evaluate(s=>{spin2pop.pop(document.querySelector(s))},sel)]);await pop.waitForTimeout(3500);
if(popz&&when==='live'){await setPop(+popz);await pop.waitForTimeout(3000);}
console.log('toast:',JSON.stringify(toasts));
const r=await pop.evaluate(()=>{const e=document.body.firstElementChild,d=document.documentElement,g=e.querySelector('.dg-g:not(.dg-icon), .ps-v, td');return {dpr:devicePixelRatio,inner:[innerWidth,innerHeight],device:[Math.round(innerWidth*devicePixelRatio),Math.round(innerHeight*devicePixelRatio)],rootZoom:getComputedStyle(d).zoom,bars:[innerWidth-d.clientWidth,innerHeight-d.clientHeight],over:[d.scrollWidth-d.clientWidth,d.scrollHeight-d.clientHeight],elScrolls:e.scrollHeight>e.clientHeight+1,font:(()=>{const c=document.createElement('canvas').getContext('2d');c.font='19px Spin2Mono, monospace';const a=c.measureText('\uF000\uF010\u2500A').width;c.font='19px monospace';return [a,c.measureText('\uF000\uF010\u2500A').width]})(),glyph:(e.querySelector('.dg-g:not(.dg-icon)')||{}).textContent,faces:[...document.fonts].map(f=>f.family+':'+f.status).slice(0,4)}});
console.log('in page',JSON.stringify(inpage));console.log('detached',JSON.stringify(r));
// (v260-pre28) a last argument: the detached window's zoom afterwards (1 = zoomed out again) - its outside is to get smaller with it
if(then){const o0=await pop.evaluate(()=>[outerWidth,outerHeight]);await setPop(+then);await pop.waitForTimeout(3000);console.log('then',then,JSON.stringify(await pop.evaluate(o0=>{const d=document.documentElement;return {outerWas:o0,outer:[outerWidth,outerHeight],inner:[innerWidth,innerHeight],bars:[innerWidth-d.clientWidth,innerHeight-d.clientHeight],content:[document.body.firstElementChild.scrollWidth,document.body.firstElementChild.scrollHeight]}},o0)));}
sh(`python3 -c "from PIL import ImageGrab;ImageGrab.grab(xdisplay='${process.env.DISPLAY}').save('${out}')"`);
await ctx.close()})();
