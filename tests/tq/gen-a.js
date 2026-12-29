const path=require('path'),fs=require('fs');const {compile,P2Sim}=require(path.resolve('tests/simrun.js'));
// N loops of a few bodies, the bytes before each varied so each loop's bytecodes start at a different address (mod 4 and mod 32)
const bodies=[
 ['long[@sourceData+3] := i','long[@destData+3] := long[@sourceData+3]'],
 ['long[@sourceData] := i'],
 ['sourceData[i & 15] := destData[(i+1) & 15] + i','destData[i & 7] += 3'],
 ['byte[@sourceData+1] := i','word[@destData+1] := word[@sourceData+3]','k := k * 3 + i'],
];
function src(seed){let s='{Spin2_v45}\nCON\n  _clkfreq = 200_000_000\nVAR\n  LONG sourceData[80], destData[80], k\n\nPUB Main() | r\n';
 const n=12;for(let j=0;j<n;j++)s+=`  r := L${j}()\n  debug("TQ ${seed} ${j} ", udec_(r))\n`;s+='  debug("BENCH DONE")\n\n';
 for(let j=0;j<n;j++){const b=bodies[(j+seed)%bodies.length];const pad=(j*5+seed*3)%7;
  s+=`PRI L${j}() : e | i, t\n`;for(let q=0;q<pad;q++)s+='  k++\n';s+='  t := getct()\n  repeat i from 1 to 256\n';for(const l of b)s+='    '+l+'\n';s+='  e := getct()-t\n\n';}
 return s;}
(async()=>{fs.mkdirSync('/mnt/user-data/outputs/jobs',{recursive:true});for(const seed of [1,2,3,4]){const s=src(seed);fs.writeFileSync(`/tmp/tq${seed}.spin2`,s);const r=await compile(s,{debug:true});fs.writeFileSync(`/mnt/user-data/outputs/jobs/tq${seed}-200.binary`,Buffer.from(r.binary));fs.writeFileSync(`/tmp/tq${seed}.binary`,Buffer.from(r.binary));console.log('tq'+seed,r.binary.length);}})().catch(e=>console.log('ERR',e.message.slice(0,400)));
