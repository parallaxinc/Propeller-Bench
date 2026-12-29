// v243-pre14: as popout-real.js, for an add-on's window (its frame grows to its page). Prints what it finds; look for win near the in-page size, bars and over 0.
// Run:  xvfb-run -a -s "-screen 0 2560x1440x24" node tests/popout-real-addon.js
const path=require('path'),fs=require('fs');const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch({headless:false,args:['--window-size=1500,900'].concat(process.env.DSF?['--force-device-scale-factor='+process.env.DSF]:[])}),ctx=await b.newContext({viewport:null});const pg=await ctx.newPage();
await pg.goto('file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'));await pg.waitForFunction(() => window.PropellerBench && window.spin2pop && window.spin2addons);
await pg.evaluate(()=>{const o=window.open;window.open=function(u,n,f){const w=o.call(window,u,n,f);const m=/width=(\d+),height=(\d+)/.exec(f||'');if(w&&m)w.resizeTo(+m[1]+(w.outerWidth-w.innerWidth),+m[2]+(w.outerHeight-w.innerHeight));return w;};});
const EX=fs.readFileSync(path.join(__dirname, 'addons', '74HC595.addon.txt'),'utf8');
await pg.evaluate(s => PropellerBench.tool('addon', { action: 'put', source: s }), EX);
await pg.evaluate(() => PropellerBench.open('sr.spin2', 'PUB go()\n  repeat\n    waitms(100)\n\n{ addon 74HC595\n  SER=P8 SRCLK=P9 RCLK=P10\n}\n', { top: true, replace: true }));
await pg.evaluate(() => PropellerBench.tool('addon', { action: 'window', name: '74HC595' }));await pg.waitForTimeout(1500);
for(const sel of ['.ao-win']){
  const sz=await pg.evaluate(s=>{const e=document.querySelector(s);return [e.clientWidth,e.clientHeight]},sel);
  const [pop]=await Promise.all([ctx.waitForEvent('page'),pg.evaluate(s=>spin2pop.pop(document.querySelector(s))&&1,sel)]);
  await new Promise(r=>setTimeout(r,2500));
  const r=await pop.evaluate(()=>{const e=document.body.firstElementChild,d=document.documentElement;return {fill:e.classList.contains('pop-fill'),win:[innerWidth,innerHeight],bars:[innerWidth-d.clientWidth, innerHeight-d.clientHeight],over:[d.scrollWidth-d.clientWidth,d.scrollHeight-d.clientHeight],inner:[e.scrollWidth-e.clientWidth,e.scrollHeight-e.clientHeight]}}).catch(e=>String(e));
  console.log(sel,'in page',sz.join('x'),JSON.stringify(r));
  await Promise.all([pop.waitForEvent('close').catch(()=>{}),pop.evaluate(()=>window.close()).catch(()=>{})]);await pg.waitForTimeout(400);
}
await b.close();})();
