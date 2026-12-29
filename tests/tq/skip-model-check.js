const {run}=require('/tmp/x/model.js');const fs=require('fs');
const hw={};for(const l of fs.readFileSync('/tmp/x/tqx6.hw','latin1').split('\n').filter(Boolean)){const m=l.match(/TQX6 (\w+) (\d+) :: (.*)/);(hw[m[1]]=hw[m[1]]||[])[+m[2]]=m[3].trim().split(/\s+/).map(x=>+x.replace(/_/g,''));}
const X=id=>({op:'x',id});
function build(sec,q){const P={};P[0]={op:'call',tgt:10,rel:false};P[1]={op:'skipf',pat:0,id:9,endAfter:true};P[2]={op:'end'};
 // sbr at 60: c1, retx c2
 P[60]=X(1);P[61]={op:'retx',id:2};
 const S=(seq)=>seq.forEach((I,i)=>{P[20+i]=I;});
 if(sec==='jabs'||sec==='jrel'){P[10]={op:'execf',tgt:20,pat:q<<2};S([X(0),{op:'jmp',tgt:40,rel:sec==='jrel'},X(1),X(2)]);[X(3),X(4),X(5),X(6),{op:'x'},{op:'x'},{op:'retx',id:8}].forEach((I,i)=>P[40+i]=I);}
 else if(sec==='cabs'){P[10]={op:'execf',tgt:20,pat:q<<2};S([X(0),{op:'call',tgt:60},X(3),X(4),X(5),X(6),X(7),{op:'x'},{op:'x'},{op:'retx',id:8}]);}
 else if(sec==='sfst'||sec==='slow'){P[10]={op:sec==='sfst'?'skipf':'skip',pat:q<<2};[X(0),{op:'call',tgt:60},X(3),X(4),X(5),X(6),{op:'x'},{op:'x'},{op:'retx',id:8}].forEach((I,i)=>P[11+i]=I);}
 else if(sec==='cal2'){P[10]={op:'execf',tgt:20,pat:q};S([X(0),X(3),{op:'call',tgt:60},X(4),X(5),{op:'x'},{op:'x'},{op:'x'},{op:'retx',id:8}]);}
 else if(sec==='long'){P[10]={op:'execf',tgt:20,pat:(q<<10)|0b1111111100};S([X(0),{op:'call',tgt:60},X(3),X(3),X(3),X(3),X(3),X(3),X(3),X(3),X(4),X(5),X(6),{op:'x'},{op:'x'},{op:'retx',id:8}]);}
 return P;}
let bad=0,tot=0;for(const sec in hw){const r0=run(build(sec,0),0);const off=hw[sec][0][0]-r0.out.find(o=>o[0]===0)[1];hw[sec].forEach((h,q)=>{const P=build(sec,q);const r=run(P,0);const c=new Array(10).fill(0);for(const [id,t] of r.out)c[id]=t;const m=c.map(v=>v?v+off:0);tot++;if(m.join(' ')!==h.join(' ')){bad++;if(bad<=10)console.log(sec,q,'model',m.join(' '),'| hw',h.join(' '));}});}
console.log('rows that differ:',bad,'of',tot);
