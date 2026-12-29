const path=require('path'),fs=require('fs');const {compile}=require(path.resolve('tests/simrun.js'));
const bodies=[
 ['k := Helper(i) + k'],
 ['byte[@destData+i] := byte[@sourceData+(i ^ 5)]','k += word[@sourceData+1]'],
 ['if i & 1','  k++','else','  long[@destData+2] := k'],
 ['wordfill(@destData+1, i, 3)','k ^= long[@destData]'],
 ['long[@sourceData+3] := i','long[@destData+3] := long[@sourceData+3]'],
 ['long[@sourceData] := i'],
 ['sourceData[i & 15] := destData[(i+1) & 15] + i','destData[i & 7] += 3'],
 ['byte[@sourceData+1] := i','word[@destData+1] := word[@sourceData+3]','k := k * 3 + i'],
];
function src(seed){let s='{Spin2_v45}\nCON\n  _clkfreq = 200_000_000\nVAR\n  LONG sourceData[80], destData[80], k\n\nPUB Main() | r, n\n';
 const N=10;for(let j=0;j<N;j++)s+=`  debug("TQ ${seed} ${j} ", udec_(L${j}(1)), " ", udec_(L${j}(2)), " ", udec_(L${j}(3)), " ", udec_(L${j}(64)))\n`;s+='  debug("BENCH DONE")\n\nPRI Helper(x) : y\n  y := x * 5 + sourceData[x & 7]\n\n';
 for(let j=0;j<N;j++){const b=bodies[(j+seed)%bodies.length];const pad=(j*3+seed*5)%9;
  s+=`PRI L${j}(n) : e | i, t\n`;for(let q=0;q<pad;q++)s+='  k++\n';s+='  t := getct()\n  repeat i from 1 to n\n';for(const l of b)s+='    '+l+'\n';s+='  e := getct()-t\n\n';}
 return s;}
(async()=>{for(const seed of [21,22,23,24,25,26,27,28]){const s=src(seed);fs.writeFileSync(`/tmp/tq${seed}.spin2`,s);const r=await compile(s,{debug:true});fs.writeFileSync(`/mnt/user-data/outputs/jobs/tq${seed}-200.binary`,Buffer.from(r.binary));fs.writeFileSync(`/tmp/tq${seed}.binary`,Buffer.from(r.binary));console.log('tq'+seed,r.binary.length);}})().catch(e=>console.log('ERR',e.message.slice(0,400)));
