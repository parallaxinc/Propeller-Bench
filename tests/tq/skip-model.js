// A model of cog.sv's skip logic and fetch pointer, instruction slot by instruction slot (each slot = 2 clocks).
// prog: array of {op:'x'|'call'|'jmp'|'ret'|'retx'(=_ret_ on a plain instr)|'execf'|'skipf'|'skip', tgt, rel, pat, id}
function run(prog, start, opts = {}) {
  let p = start + 1, ir = start, cancelled = false, skipb = 0, skipk = 0, skipm = 0, t = 0; const stk = [], out = [], log = [];
  const hubx = false; let guard = 0;
  while (guard++ < 200) {
    const I = prog[ir] || { op: 'x' }; const run = !cancelled;
    const skipi = run && (I.op === 'execf' || I.op === 'skipf' || I.op === 'skip'), execfx = run && I.op === 'execf';
    const isCall = run && I.op === 'call', isRet = run && (I.op === 'ret' || I.op === 'retx'), jump = run && (I.op === 'jmp' || I.op === 'execf' || isCall || isRet);
    const retx = run && I.op === 'retx';
    if (run && I.id !== undefined) out.push([I.id, t]);
    if (run && I.op === 'end') break;
    // skip logic at this go
    const d = I.pat >>> 0;
    const skip1 = hubx || (skipi ? I.op === 'skip' : !!skipm) || (run && I.op === 'skipf' && retx) || execfx || (!skipi && skipk !== 0);
    const skip_cancel = skipi ? (I.op === 'execf' ? false : !!(d & 1)) : !!(skipb & 1) && skipk === 0;
    const skipbx = (run && (I.op === 'skip' || I.op === 'skipf')) ? (d >>> 1) : execfx ? (d >>> 0) : (skipb >>> 1);
    const sk0 = (skipbx & 1) && !skip1; let n = 0; if (sk0) { n = 1; while (n < 7 && ((skipbx >>> n) & 1)) n++; }
    const step = 1 + n, shift = n;
    const pOld = p;
    // p
    let pNew;
    if (jump) { if (I.op === 'execf') pNew = I.tgt; else if (isCall || I.op === 'jmp') pNew = I.rel ? pOld + (I.tgt - (ir + 1)) : I.tgt; else pNew = stk.pop(); }
    else pNew = pOld + step;
    if (isCall) stk.push(pOld);
    // skipb / skipk
    const upd = skipi || (!jump && skipk === 0 && skipb !== 0);
    const anyb = skipb !== 0;
    if (upd) skipb = skipbx >>> shift;
    if (skipi) { skipk = 0; skipm = I.op === 'skip' ? 1 : 0; }
    else if ((isCall || isRet) && anyb) { if (isRet && skipk === 0) skipk = 0; else skipk = (skipk + (isCall ? 1 : 15)) & 15; }
    log.push(`${t} ir=${ir}${cancelled ? ' (cancelled)' : ''} ${I.op} p ${pOld}->${pNew} skipb=${skipb.toString(2)} k=${skipk} cancelNext=${jump || (upd || skipi ? skip_cancel : false)}`);
    // next
    const nextCancelled = jump ? true : ((upd || skipi) ? skip_cancel : false);
    // on a jump the instruction in the pipe (fetched from pOld) is flushed; it still has its go
    ir = pOld; p = pNew; cancelled = nextCancelled; t += 2;
    if (jump) { // the flushed slot: its 'go' updates skipb (the "trailing instruction")
    }
  }
  return { out, log };
}
module.exports = { run };
