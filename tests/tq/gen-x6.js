// tqx6: skip patterns across JMP (absolute, relative), CALL #\abs, a SKIPF start, SKIP (slow) - every instruction a GETCT.
const fs=require('fs'),path=require('path');const {compile}=require(path.resolve('tests/simrun.js'));
const secs=[
 {name:'jabs',start:'execf',n:16,sh:2,seq:['getct c0','jmp #\\KA','getct c1','getct c2'],far:'KA',farseq:['getct c3','getct c4','getct c5','getct c6','add zz, #1','add zz, #1','_ret_ getct c8']},
 {name:'jrel',start:'execf',n:16,sh:2,seq:['getct c0','jmp #KB','getct c1','getct c2'],far:'KB',farseq:['getct c3','getct c4','getct c5','getct c6','add zz, #1','add zz, #1','_ret_ getct c8']},
 {name:'cabs',start:'execf',n:32,sh:2,seq:['getct c0','call #\\sbr','getct c3','getct c4','getct c5','getct c6','getct c7','add zz, #1','add zz, #1','_ret_ getct c8']},
 {name:'sfst',start:'skipf',n:16,sh:2,seq:['getct c0','call #\\sbr','getct c3','getct c4','getct c5','getct c6','add zz, #1','add zz, #1','_ret_ getct c8']},
 {name:'slow',start:'skip',n:16,sh:2,seq:['getct c0','call #\\sbr','getct c3','getct c4','getct c5','getct c6','add zz, #1','add zz, #1','_ret_ getct c8']},
 {name:'cal2',start:'execf',n:32,sh:0,seq:['getct c0','getct c3','call #\\sbr','getct c4','getct c5','add zz, #1','add zz, #1','add zz, #1','_ret_ getct c8']},
 {name:'long',start:'execf',n:8,sh:2,pre:'%1111111100',seq:['getct c0','call #\\sbr','getct c3','getct c3','getct c3','getct c3','getct c3','getct c3','getct c3','getct c3','getct c4','getct c5','getct c6','add zz, #1','add zz, #1','_ret_ getct c8'],sh2:10},
];
let s=`' tqx6: skip patterns across JMP (absolute, relative), CALL #\\abs, a SKIPF start, SKIP (slow): every instruction a GETCT.
' A row: section, the pattern's number, c0 .. c9 less the first GETCT (0 = did not run).
CON _clkfreq = 200_000_000

PUB go()
  coginit(0, @bench, 0)

DAT             org
bench
`;
secs.forEach((S,k)=>{const L='s'+k;
 s+=`                mov     q, #0
${L}lp           mov     pat, q
                shl     pat, #${S.sh2!==undefined?S.sh2:S.sh}${S.start==='execf'?' + 10':''}
${S.pre?`                or      pat, ##(${S.pre}) << ${S.start==='execf'?10:0}\n`:''}${S.start==='execf'?`                or      pat, #${L}seq\n`:''}                call    #clear
                getct   t0
                call    #${L}do
                getct   c9
                skipf   #0
                call    #fixup
                debug("TQX6 ${S.name} ", udec_(q), " :: ", udec_reg_array_(#c0, #10))
                add     q, #1
                cmp     q, #${S.n}                  wc
        if_c    jmp     #${L}lp
`;});
s+=`                debug("BENCH DONE")
                jmp     #$

clear           mov     n, #9
clr             altd    n, #c0
                mov     0-0, #0
                djnf    n, #clr
                ret
fixup           mov     n, #0
fix             alts    n, #c0
                mov     t, 0-0                  wz
        if_nz   sub     t, t0
                altd    n, #c0
                mov     0-0, t
                incmod  n, #9                   wc
        if_nc   jmp     #fix
                ret
`;
secs.forEach((S,k)=>{const L='s'+k;
 s+=S.start==='execf'?`${L}do            execf   pat\n`:`${L}do            ${S.start}    pat\n`;
 S.seq.forEach((ins,i)=>{const m=ins.match(/^(_ret_ )?(\S+) (.*)$/);s+=`${i===0&&S.start==='execf'?(L+'seq').padEnd(8):'        '}${m[1]?'_ret_   ':'        '}${m[2].padEnd(8)}${m[3]}\n`;});
 if(S.far){s+=`                nop\n                nop\n`;S.farseq.forEach((ins,i)=>{const m=ins.match(/^(_ret_ )?(\S+) (.*)$/);s+=`${i===0?S.far.padEnd(8):'        '}${m[1]?'_ret_   ':'        '}${m[2].padEnd(8)}${m[3]}\n`;});}
});
s+=`sbr             getct   c1
        _ret_   getct   c2
                nop
                nop
pat             long    0
zz              long    0
q               long    0
n               long    0
t               long    0
t0              long    0
c0              long    0
c1              long    0
c2              long    0
c3              long    0
c4              long    0
c5              long    0
c6              long    0
c7              long    0
c8              long    0
c9              long    0
`;
fs.writeFileSync('/tmp/x/tqx6.spin2',s);
compile(s,{debug:true}).then(r=>{fs.writeFileSync('/tmp/x/tqx6.binary',Buffer.from(r.binary));fs.writeFileSync('/mnt/user-data/outputs/jobs/tqx6-200.binary',Buffer.from(r.binary));console.log('ok',r.binary.length);}).catch(e=>{console.log('ERR',e.message.slice(0,500));process.exit(1);});
