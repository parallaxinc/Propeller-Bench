const path=require('path'),fs=require('fs');const {compileFiles}=require(path.resolve('tests/simrun.js'));
function conv(src,cog){ // Main -> Run in cog `cog`
  let idle='';for(let q=1;q<cog;q++)idle+=`  cogspin(NEWCOG, Idle(), @stk[${q*64}])\n`;
  let s=src.replace(/PUB Main\(\)([^\n]*)\n/,(m,a)=>`PUB Main()\n${idle}  cogspin(NEWCOG, Run(), @stk)\n  repeat\n\nPRI Idle()\n  repeat\n    waitms(1000)\n\nPRI Run()${a}\n`);
  s=s.replace(/\nVAR\n/,'\nVAR\n  LONG stk[64*8]\n');return s;}
(async()=>{const extra={'JSON_Batch.spin2':fs.readFileSync('tests/tq/JSON_Batch.spin2','utf8'),'JsonRuntime.spin2':fs.readFileSync('tests/tq/JsonRuntime.spin2','utf8')};
 const jobs=[[61,'/tmp/tq51.spin2',1],[62,'/tmp/tq51.spin2',2],[63,'/tmp/tq21.spin2',1],[64,'/tmp/tq21.spin2',2],[65,'/tmp/tq31.spin2',1],[66,'/tmp/tq23.spin2',3],[67,'/tmp/tq12.spin2',1],[68,'/tmp/tq34.spin2',5]];
 for(const [n,f,cog] of jobs){const s=conv(fs.readFileSync(f,'utf8'),cog);fs.writeFileSync(`/tmp/tq${n}.spin2`,s);const r=await compileFiles({'a.spin2':s,...extra},'a.spin2',{debug:true});fs.writeFileSync(`/tmp/tq${n}.binary`,Buffer.from(r.binary));fs.writeFileSync(`/mnt/user-data/outputs/jobs/tq${n}-200.binary`,Buffer.from(r.binary));console.log('tq'+n,'cog',cog,r.binary.length);}})().catch(e=>console.log('ERR',e.message.slice(0,500)));
