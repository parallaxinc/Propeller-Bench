// v243-pre14: DETACHED WINDOWS IN REAL BROWSER WINDOWS. The suite's browser has no real windows (resizeBy does nothing
// there), and that hid a fit that ran away to the screen's size (Chip: "It looks like everything goes full-screen when
// detached!"). This runs a WINDOWED Chromium on a virtual screen and detaches every window: each must come out the size
// it had in the page (a little more if its content needs it), with no scroll bars and nothing left over.
// NOT IN THE SUITE (it needs xvfb). Run:  xvfb-run -a -s "-screen 0 2560x1440x24" node tests/popout-real.js
//   DSF=1.25 before it for a display scaled to 125% (Windows). Exit code 1 if a window is wrong.
const path = require('path'); const { chromium } = require('playwright'); let bad = 0;
(async()=>{const b=await chromium.launch({headless:false,args:['--window-size=1500,900'].concat(process.env.DSF?['--force-device-scale-factor='+process.env.DSF]:[])}),ctx=await b.newContext({viewport:null});const pg=await ctx.newPage();
await pg.goto('file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'));await pg.waitForFunction(() => window.PropellerBench && window.spin2pop);
// the test browser opens a popup as big as the main window: make window.open give the size asked for, as Chrome does
await pg.evaluate(()=>{const o=window.open;window.open=function(u,n,f){const w=o.call(window,u,n,f);const m=/width=(\d+),height=(\d+)/.exec(f||'');if(w&&m&&!window.__noSize)w.resizeTo(+m[1]+(w.outerWidth-w.innerWidth),+m[2]+(w.outerHeight-w.innerHeight));return w;};});
// (v260-pre22) WITH A PROGRAM STOPPED: before any run the Hub is 72 px high and nothing wraps - Hub, Executor and Pin map came out twice as tall and this passed
await pg.evaluate(async()=>{await spin2project.openFile({name:'pop.spin2'},new TextEncoder().encode('CON _clkfreq = 20_000_000\nPUB go()\n  repeat\n    pintoggle(0)\n    waitus(50)\n'),{asTop:true});});
await pg.click('#tbg-virtual .tb-sim');await pg.waitForTimeout(2500);await pg.evaluate(()=>document.getElementById('vp2-run').click());await pg.waitForTimeout(500);
await pg.evaluate(()=>{for(const id of ['vp2-events','vp2-decode','vp2-listen','vp2-hub','vp2-pinmap','vp2-scope','vp2-breadboard','vp2-mem','vp2-exec','tb-kb','tb-help']){const x=document.getElementById(id);if(x)x.click();}});await pg.waitForTimeout(1500);
const ids=await pg.evaluate(()=>[...document.querySelectorAll('.sc-win, .bb-win, .gs-win, .kb-win, #buildpanel')].filter(e=>!e.hidden&&e.getBoundingClientRect().width>0&&spin2pop.can(e)).map((e,i)=>{e.dataset.k=i;return [i,e.id||e.className,e.clientWidth,e.clientHeight]}));
for(const [i,name,cw,ch] of ids){
  const [pop]=await Promise.all([ctx.waitForEvent('page'),pg.evaluate(i=>spin2pop.pop(document.querySelector('[data-k="'+i+'"]'))&&1,i)]);
  await new Promise(r=>setTimeout(r,2200));
  const r=await pop.evaluate(()=>{const e=document.body.firstElementChild,d=document.documentElement;return {tall:e.scrollHeight>innerHeight+1&&/auto|scroll/.test(getComputedStyle(e).overflowY),need:e.scrollHeight,bottom:screenY+outerHeight,top:screenY,out:outerHeight,avail:[screen.availTop,screen.availHeight],scr:/auto|scroll/.test(getComputedStyle(e).overflowY),fill:e.classList.contains('pop-fill'),win:[innerWidth,innerHeight],bars:[innerWidth-d.clientWidth, innerHeight-d.clientHeight],over:[d.scrollWidth-d.clientWidth,d.scrollHeight-d.clientHeight]}}).catch(e=>String(e));
  // (v260-pre23) a window that scrolls as a whole: as tall as its content (it was as tall as the page let it be, and scrolled), never past the screen
  const full = r.scr && r.fill, okTall = !full || ((!r.tall || r.out >= r.avail[1] - 2) && r.bottom <= r.avail[0] + r.avail[1] + 1 && r.top >= r.avail[0] - 1), most = full ? Math.max(ch, r.need) : ch;
  const ok = okTall && r && r.win && r.win[0] >= cw - 1 && r.win[0] <= cw + 80 && r.win[1] >= Math.max(160, ch) - 1 && r.win[1] <= Math.max(160, most) + 80 && r.bars[0] === 0 && r.bars[1] === 0 && r.over[0] <= 0 && r.over[1] <= 0; if (!ok) bad++;
  console.log(ok ? 'ok  ' : 'FAIL', name,'in page',cw+'x'+ch,JSON.stringify(r));
  await Promise.all([pop.waitForEvent('close').catch(()=>{}),pop.evaluate(()=>window.close()).catch(()=>{})]);await pg.waitForTimeout(300);
}
await b.close(); console.log(bad ? bad + ' wrong' : 'all the size they were or that their content needs, no scroll bars'); process.exit(bad ? 1 : 0);})();
