// node tools/spasm/p2/fastfloat.js [seed] [rounds] - the FAST FLOAT switch against the interpreter: +. -. *. on random numbers, within the last bits
// fast float against the interpreter: +. -. *. on random numbers, the difference allowed is the last bits
const H=require('./harness.js');const {compile}=require('./gen.js');
const f32=new Float32Array(1),u32=new Uint32Array(f32.buffer);const fl=b=>{u32[0]=b;return f32[0];};const bits=v=>{f32[0]=v;return u32[0];};
let seed=+(process.argv[2]||1);const rnd=()=>{seed=(seed*1103515245+12345)>>>0;return seed/4294967296;};
const num=()=>{const m=1+rnd(),e=Math.floor(rnd()*(rnd()<0.3?4:40))-(rnd()<0.3?2:20);return Math.fround((rnd()<0.5?-1:1)*m*Math.pow(2,e));};
(async()=>{let bad=0,n=0,worst=0;for(let round=0;round<+(process.argv[3]||6);round++){const N=60,ops=[],xs=[],ys=[];let body='';
for(let k=0;k<N;k++){let x=num(),y=num();if(rnd()<0.15)y=Math.fround(x*(1+ (rnd()-0.5)/8));if(rnd()<0.05)y=x;if(rnd()<0.04)y=0;const op=['+.','-.','*.'][Math.floor(rnd()*3)];xs.push(x);ys.push(y);ops.push(op);body+=`  x := $${bits(x).toString(16)}\n  y := $${bits(y).toString(16)}\n  long[$40000][${k}] := x ${op} y\n`;}
const src=`CON _clkfreq = 20_000_000\nPUB go() | x, y, t0\n  t0 := getct()\n${body}  long[$40FF4] := getct() - t0\n  long[$40FF0] := $600D\n  repeat\n`;
const A=await H.compile('t.spin2',src),pasm=compile({'t.spin2':src},'t.spin2',{fastFloat:true}).pasm,B=await H.compile('t.spin2',pasm);
const done=p=>H.long(p,0x40FF0)===0x600D,pa=H.run(A.binary,done,40e6),pb=H.run(B.binary,done,40e6);if(!done(pb)){console.log('compiled did not finish');return;}
for(let k=0;k<N;k++){const a=fl(H.long(pa,0x40000+4*k)),b=fl(H.long(pb,0x40000+4*k)),tol=Math.max(Math.abs(a),Math.abs(xs[k])*(ops[k]==='*.'?0:1),Math.abs(ys[k])*(ops[k]==='*.'?0:1))*Math.pow(2,-21);n++;const d=Math.abs(a-b);if(a!==0)worst=Math.max(worst,d/Math.abs(a)/ (tol/Math.abs(a)));if(!(d<=tol)){bad++;if(bad<6)console.log('DIFF',xs[k],ops[k],ys[k],'->',a,b);}}
if(round===0)console.log('clocks',H.long(pa,0x40FF4),H.long(pb,0x40FF4));}
console.log(n+' results, '+bad+' outside the last bits; worst '+worst.toFixed(3)+' of the allowance');})();
