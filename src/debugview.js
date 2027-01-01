// (v260-pre16; Chip, 23 Dec 2026: "There are five variables here whose descriptions should be harmonized across all these displays." - "The P1's
// PCURR is the P2's bytecode. The P1's DCURR is the P2's PTRA.") ONE WORDING for a Spin cog's five pointers, for the P2's panel, the Virtual P1's
// panel, the P1's Execution window and the real P1's panel. [short, long]: the short goes beside the value, the long is the row's hover.
// The order everywhere: PBASE, PCURR / bytecode, VBASE, DBASE, DCURR / PTRA.
// (v260-pre18; Chip, 23 Dec 2026: "The drop hints tell it all. These text descriptions need be very limited." - his choice, B of two) the note beside the value is a word or two, the same on both chips; the hover has the rest
window.spinPtrText = (function () {
  const T = {
    PBASE: ["object", "The base address of this object's code: its method and OBJ tables, then its DAT, PUBs and PRIs."],
    PCURR: ["next to run", "The address of the next bytecode to run. At a stop on a statement it is the statement's first bytecode, not yet run."],
    VBASE: ["VAR", "The base address of this object instance's VAR variables."],
    DBASE: { p1: ["locals", "The base address of this method's data on the stack: RESULT, then the parameters, then the locals. Just below it is the method-return data."],
             p2: ["locals", "The base address of this method's data on the stack: the parameters, then the results, then the locals. Just below it is the method-return data."] },
    DCURR: { p1: ["stack top", "The top of the stack: the address the next push will write. The top value is the long below it."],
             p2: ["stack top", "The top of the stack: the address the next push will write. The interpreter holds the top value in a cog register, so the long below PTRA is the second value."] } };
  const AKA = { bytecode: 'PCURR', PTRA: 'DCURR' };
  return (chip, name) => { const e = T[AKA[name] || name]; return !e ? ['', ''] : Array.isArray(e) ? e : e[chip === 'p2' ? 'p2' : 'p1']; };
})();
// (v260-pre29) THE INTERFACE AUDIT'S BATCH 3: ONE PANEL FOR THREE CHIPS (Chip, 23 Dec 2026). The Virtual P2's panel, the Virtual P1's and the real P1's are
// made of these pieces, so a section, its heading, its order and its columns are the same in all of them: the cog chips (the cog's number alone - "that lacks
// sufficient context, since there is no association with a source file" - file and line in the hover) with what the cog is doing after them; the line of code;
// the pointers; the locals; VAR; then what only that chip has. WHERE THE COG STANDS is said once, by the badge over the bar; WHO CALLED WHOM by the strip over
// the code (src/callpath.js) - a caller pressed there is the one the panel's line, locals and VAR are of. A hex value has no underscore (his word, 24 Dec 2026: $0000_0000 was at odds with the grids); a
// listing (the code, the DEBUG save buffers) has eight packed digits. The columns' least widths are in style.css (.dbg-panel).
// (v260-pre33) A CALLER LOOKED AT: the pointers are that frame's too - its object, where it goes on, its VAR, its locals; only the stack's top is the cog's, there
// being one stack. A VALUE THAT CAN BE SET IS SET THE SAME WAY IN ALL THREE (edit, below): a click, a number, Enter - Tab sets it and opens the next.
window.spinPanel = (function () {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const hex = (v, n = 8) => '$' + (v >>> 0).toString(16).toUpperCase().padStart(n, '0');      // (v260-pre34; Chip, 24 Dec 2026: no underscore in a hex number the app shows - it was at odds with the arrays' panes and the other grids)
  const packed = v => (v >>> 0).toString(16).toUpperCase().padStart(8, '0');
  const addrHex = a => '$' + (a >>> 0).toString(16).toUpperCase().padStart(a > 0xFFFF ? 5 : 4, '0');
  const go = (cls, addr, cog, text, tip, more) => `<span class="${cls}" data-memgo="${addr}"${more || ''} data-cog="${cog}" role="button" tabindex="0"${tip ? ` title="${esc(tip)}"` : ''}>${esc(text)}</span>`;
  // (v268-pre11; Chip, 31 Dec 2026: "I see that the shimmering doesn't work in PASM for the real P1 debugger or the virtual P1. Could you make it just
  // shimmer the register, without the names hanging off to the right (since there could be 8 of them, which is too many)?") A REGISTER'S NAME IS A LINK
  // TOO - a DAT label that is in the cog, one of the cog's own registers (PAR, OUTA, PTRA...): a click on it is the Memory window on THAT COG'S
  // REGISTERS with the long marked (the wave; no name beside it - a row there is eight longs). It was a link only where the name had a hub address.
  // data-memsp says which space the address is in (cog, or the P2's lut: $200..$3FF); without it a data-memgo is a hub address, as before.
  // regAt(reg, cog, n): the attributes; n - how many longs (a real P1's label of several).
  const regOk = o => o && Number.isInteger(o.reg) && o.reg >= 0 && o.reg < 0x400 && o.cog !== undefined && o.cog !== null;
  // (v269-pre1) o.b0 / o.nb - where in its first register the name's own bytes begin and how many they are (a BYTE or WORD label: k byte 1 is the low two
  // digits of its long, the next byte's label the two above): data-memb / data-memnb, when that is not just whole longs. The Memory window marks those digits.
  const regAt = (reg, n, o) => ` data-memsp="${reg >= 0x200 ? 'lut' : 'cog'}"${n > 1 ? ` data-memn="${n}"` : ''}${o && o.nb > 0 && ((o.b0 | 0) > 0 || o.nb % 4 !== 0) ? ` data-memb="${o.b0 | 0}" data-memnb="${o.nb | 0}"` : ''}`, regTip = (name, reg) => `${name} is ${reg >= 0x200 ? 'in the LUT at' : 'register'} $${reg.toString(16).toUpperCase().padStart(3, '0')} - click: the Memory window, there`;
  const head = (label, name) => `<h4>${esc(label)}${name ? ` <span class="nm">${esc(name)}</span>` : ''}</h4>`;
  // list: [{ on, tip, cls }] by the cog's number; note: what the shown cog is doing, in a place that is always there
  // (lane 3, comfort J and D) a chip that can be pressed is in the Tab order (Enter or Space presses it - the listener is under this object) and its hover ends with what the
  // press does; press: false - it cannot be shown now (a real P1's cog that is not paused, the debugger's own cog 7): its tip says why and it is passed over by Tab
  // (v262, lane 3; his word of 26 Dec 00:59, rule 18) A COG THAT CAME TO A BREAKPOINT WHILE ANOTHER COG'S Step WAS UNDER WAY: its chip is lit (class hit, the breakpoint's
  // red) and its hover says so. cameBy(mask, cog) -> { cls, say } for the chips' list; the same on the Virtual P2 and the Virtual P1 (the real P1's such cog stands stopped
  // at its breakpoint: src/p1debug-ui.js gives its chip the same class).
  const CAME = ' - it came to a breakpoint during the Step and ran on: Continue stops it the next time it comes there';
  const cameBy = (mask, i) => (mask >>> 0) >> i & 1 ? { cls: 'hit', say: CAME } : { say: '' };
  const cogs = (list, sel, note, id) => `<div class="dbg-cogs"${id ? ` id="${id}"` : ''}>` + list.map((c, i) => { const can = c.press !== false; return `<span class="dbg-cog${c.on ? ' on' : ''}${i === sel ? ' sel' : ''}${c.cls ? ' ' + c.cls : ''}" data-cog="${i}"${can ? ` role="button" tabindex="0" aria-pressed="${i === sel}"` : ' aria-disabled="true"'} title="${esc((c.tip || '') + (can ? (i === sel ? ' - the cog shown here' : c.act ? ' - click: ' + c.act : ' - click: show this cog here') : ''))}">${i}</span>`; }).join('') + `<span class="dbg-cognote" title="${esc(note || '')}">${esc(note || '')}</span></div>`;
  // the line of code: always there, so nothing under it moves
  const line = (text, tip, up, none) => `<div class="dbg-src${text ? '' : ' none'}${up ? ' up' : ''}"${tip ? ` title="${esc(tip)}"` : ''}>${esc(text || none || 'not on a line of the program')}</div>`;
  const pointers = (chip, cog, list) => head(chip === 'p2' ? 'Spin2 pointers' : 'Spin pointers') + '<table>' + list.map(([n, v, changed]) => { const [note, long] = spinPtrText(chip, n); return `<tr class="go" data-memgo="${v}" data-memn="${n === 'PCURR' || n === 'bytecode' ? 1 : 4}" data-cog="${cog}" title="${esc(long)} Click: the Memory window, there."><td class="n">${n}</td><td class="v${changed ? ' changed' : ''}">${go('sy-ptr-go', v, cog, addrHex(v))}</td><td class="h">${esc(note)}</td></tr>`; }).join('') + '</table>';
  // one variable: name, decimal, hex, what it is. text / hx: as shown; an array or a structure has no hex and lies over the columns after it
  // wide: a list (an array's elements, a structure's members) - it lies over the columns after it and is cut at the panel's edge, whole in its hover
  // set: 'h:address:bytes' in hub memory, 'p:cog:register' in a PASM cog of the real P1 - what edit() below is given
  // (v261, lane 3 - HIS WORD OF 24 Dec 20:58, Q1: "IN THE DEBUGGER'S PANEL A VALUE OPENS FOR CHANGE ON A DOUBLE CLICK, AND A SINGLE CLICK FLIPS IT HEX / DECIMAL - exactly as its
  // box over the code does") A value shown as a number stands in decimal with its hex beside it; ONE CLICK on its row puts the hex first and the decimal beside it, one more
  // puts them back. It is the NAME that is flipped (as the box flips a name): w in hex is w in hex in every cog's panel and at every stop, and tomorrow ('spin2.panelHex').
  // A DOUBLE CLICK opens the field (it opened on the press); a value that cannot be set flips too, and a double click on it says why. A RIGHT CLICK (Q3) is the value's menu.
  const FLIPS = 'spin2.panelHex', flipped = new Set(); try { for (const k of JSON.parse((typeof localStorage !== 'undefined' && localStorage.getItem(FLIPS)) || '[]')) flipped.add(String(k)); } catch (e) {}
  const TIPSET = ' - Click: hex / decimal \u00b7 double click: change it \u00b7 right click: menu', TIPNO = ' - Click: hex / decimal \u00b7 right click: menu', plain = h => String(h || '').replace(/<[^>]*>/g, '');
  // (lane 3, comfort B: A ROW IS PRESSED ANYWHERE ALONG IT) the name's whole cell goes to the Memory window (not only its letters: a one-letter name was a 7 px target); the
  // rest of the row - the value, its hex, what it is - is the value's field (cell(), below); a row with no field (an array, a structure) goes to the Memory window all along
  const row = o => { const rg = o.addr === undefined && regOk(o), has = o.addr !== undefined || rg, at = rg ? o.reg & 0x1FF : o.addr, more = rg ? regAt(o.reg, o.n, o) : '', tip = !has ? o.name : rg ? regTip(o.name, o.reg) : `${o.name} is at hub ${addrHex(o.addr)} - click: the Memory window, there`, wide = o.wide !== undefined ? o.wide : !o.hx, cls = `v${o.set ? ' val set' : ''}${o.changed ? ' changed' : ''}`, mg = has ? ` data-memgo="${at}"${more} data-cog="${o.cog}"` : '';
    const fk = (String(o.name) + (o.idx || '')).toLowerCase(), num = !wide && !!o.hx, fl = num && flipped.has(fk), why = o.why || 'It has no place in hub memory that can be written from here.', st = esc(`${o.text} (${plain(o.hx)})` + (o.set ? TIPSET : TIPNO + '. It cannot be changed here: ' + why));
    return `<tr${wide && has ? ' class="go"' + mg : ''}${num ? ` data-flip="${esc(fk)}"${o.set ? '' : ` data-why="${esc(why)}"`}` : ''}${o.tip ? ` title="${esc(o.tip)}"` : wide && has ? ` title="${esc(tip)}"` : ''}><td class="n"${has ? mg + ` title="${esc(tip)}"` : ''}>${!has ? esc(o.name) : go('sy-name-go', at, o.cog, o.name, tip, more)}${esc(o.idx || '')}</td>`
      + (wide ? `<td class="${cls} wide" colspan="3" title="${esc(o.text + (has ? ' - click: the Memory window, there' : ''))}">${esc(o.text)}</td>` : `<td class="${cls}"${o.set ? ` data-set="${o.set}"` : ''}${num ? ' tabindex="0"' : ''} title="${num ? st : esc(o.text)}">${fl ? esc(plain(o.hx)) : esc(o.text)}</td><td class="h" title="${o.hxTip ? esc(o.hxTip) : num ? st : ''}">${fl ? esc(o.text) : o.hx || ''}</td><td class="h"${num || o.kind ? ` title="${esc(o.kind || '')}${o.kind && num ? ': ' : ''}${num ? st : ''}"` : ''}>${esc(o.kind || '')}</td>`) + '</tr>'; };
  // (v261, lane 3) A REGISTER OF A PASM COG in the Virtual chips' panels: its hex first and its decimal beside it - or a note of what it says (a counter's mode). It is a
  // value of the panel as any other (his word, Q1 and Q3): one click flips hex / decimal, a right click is its menu, and a double click says why it is not changed here.
  // regRow(name, hexText, value, { changed, note }) - note given: no decimal is shown and nothing flips, the hover and the menu are there all the same.
  const REGWHY = 'One of the chip\'s own registers: it is not written from the panel.';
  const regRow = (name, hx, v, o = {}) => { const fk = 'reg:' + String(name).toLowerCase(), num = o.note === undefined, fl = num && flipped.has(fk), dec = String(v | 0), why = o.why || REGWHY, tip = esc(`${name} = ${hx} (${dec})` + (o.set ? (num ? TIPSET : ' - Double click: change it · right click: menu') : (num ? TIPNO : ' - right click: menu') + '. It cannot be changed here: ' + why));
    // (data-setrow: a register that is written here but has words or nothing where its decimal would be - the real P1's OUTA, DIRA, CTRA... - has no hex / decimal to turn; a
    // double click, Enter and the menu still open it)
    const rg = regOk(o), rt = rg ? regTip(name, o.reg) : '';      // (v268-pre11: its name goes to the Memory window, at the register)
    return `<tr${num ? ` data-flip="${fk}"` : o.set ? ' data-setrow' : ''}${o.set ? '' : ` data-why="${esc(why)}"`}><td class="n"${rg ? ` data-memgo="${o.reg & 0x1FF}"${regAt(o.reg, 1, o)} data-cog="${o.cog}" title="${esc(rt)}"` : ` title="${tip}"`}>${rg ? go('sy-name-go', o.reg & 0x1FF, o.cog, name, rt, regAt(o.reg, 1, o)) : esc(name)}</td><td class="v${o.set ? ' val set' : ''}${o.changed ? ' changed' : ''}"${o.set ? ` data-set="${o.set}"` : ''}${num || o.set ? ' tabindex="0"' : ''} title="${tip}">${fl ? dec : hx}</td><td class="h" title="${num ? tip + (o.noteTip ? '&#10;' + esc(String(o.noteTip)) : '') : esc(String(o.noteTip || o.note))}">${num ? (fl ? hx : dec) : esc(String(o.note))}</td></tr>`; };      // (v268: noteTip - the long words of what the short note says, in its hover)
  // (v261, lane 3 - Chip, 24 Dec: "Do it", and the Virtual P1 to have the table too) A DAT LABEL OF A PASM COG, the same row on both Virtual chips: the name, its long in hex, its
  // decimal - or, where the long is an instruction, the instruction - and ITS PLACE IN A COLUMN OF ITS OWN (@$004 in the cog, hub $01234). The decimal stood in one cell with
  // the place ("1 @$004"), so nothing could flip. A value is a value of the panel as any other: one click hex / decimal, a hover, a right click its menu; a label in hub goes to
  // the Memory window by its name and from the menu. labelRow({ name, v, dis, place, hub, cog, changed }) - dis: the instruction's text ('' for data); hub: its hub address.
  const labelRow = o => { const fk = 'dat:' + String(o.name).toLowerCase(), hx = hex(o.v >>> 0), dec = String(o.v | 0), num = !o.dis, fl = num && flipped.has(fk), has = o.hub !== undefined, why = REGWHY;
    const rg = !has && regOk(o), rt = rg ? `${o.name} is at ${o.place} - click: the Memory window, there` : '';      // (v268-pre11: a label in the cog - its name goes to the Memory window, on the cog's registers)
    const mg = has ? ` data-memgo="${o.hub}" data-memn="${o.n > 0 ? o.n : 4}" data-cog="${o.cog}"` : rg ? ` data-memgo="${o.reg & 0x1FF}"${regAt(o.reg, 1, o)} data-cog="${o.cog}"` : '', tip = esc(`${o.name} = ${hx}${num ? ' (' + dec + ')' : ': ' + o.dis} at ${o.place}` + (o.set ? (num ? TIPSET : ' - double click: change it \u00b7 right click: menu') : (num ? TIPNO : ' - right click: menu') + '. It cannot be changed here: ' + why));
    return `<tr${num ? ` data-flip="${esc(fk)}"` : ''}${o.set ? '' : ` data-why="${esc(why)}"`}><td class="n"${mg} title="${has ? esc(`${o.name} is at ${o.place} - click: the Memory window, there`) : rg ? esc(rt) : tip}">${has ? go('sy-name-go', o.hub, o.cog, o.name, `${o.name} is at ${o.place} - click: the Memory window, there`) : rg ? go('sy-name-go', o.reg & 0x1FF, o.cog, o.name, rt, regAt(o.reg, 1, o)) : esc(o.name)}</td><td class="v${o.set ? ' val set' : ''}${o.changed ? ' changed' : ''}"${o.set ? ` data-set="${o.set}"` : ''} tabindex="0" title="${tip}">${fl ? dec : hx}</td>`
      + (num ? `<td class="h" title="${tip}">${fl ? hx : dec}</td>` : `<td class="dis" title="${esc(o.dis)}">${esc(o.dis)}</td>`) + `<td class="h at" title="${tip}">${esc(o.place)}</td></tr>`; };
  // the value's cell for a press anywhere in its row - but on the name, which goes to the Memory window (a name with no address is part of the field's target too)
  const cell = t => { if (!t || !t.closest || t.closest('input')) return null; const td = t.closest('td.val[data-set]'); if (td) return td; const g = t.closest('[data-memgo]'); if (g && g.tagName !== 'TR') return null; const tr = t.closest('tr'); return tr && tr.parentNode && tr.closest('.dbg-panel') ? tr.querySelector('td.val[data-set]') : null; };
  // THE FIELD OVER A VALUE OF THE PANEL (td.val[data-set]): decimal, $hex or %binary. Enter sets it; Tab sets it and opens the next value's field (Shift+Tab: the
  // one before); Esc or a click elsewhere leaves it. o: { num(text) -> a number or NaN, set(key, value, name) -> a promise (the chip has it, or it has been said
  // why not), done() -> a promise (the panel drawn again), say(text) }. The cell keeps its width (v260-pre9): the field lies in it and pushes nothing.
  const edit = (pane, td, o) => { const was = td.textContent, name = ((td.parentNode.querySelector('.n') || {}).textContent || 'the value').replace(/\[\d*\]$/, ''), at = [...pane.querySelectorAll('td.val[data-set]')].indexOf(td), key = td.dataset.set;
    const inp = document.createElement('input'); inp.className = 'p1d-set'; inp.value = was; inp.spellcheck = false; inp.title = 'The new value: decimal, $hex or %binary. Enter sets it; Tab sets it and goes to the next one, Shift+Tab to the one before; Esc or a click elsewhere leaves it.';
    { const w0 = td.getBoundingClientRect().width; td.style.boxSizing = 'border-box'; td.style.width = td.style.minWidth = td.style.maxWidth = w0.toFixed(2) + 'px'; }
    td.textContent = ''; td.appendChild(inp); inp.focus(); inp.select(); let over = false;
    // (lane 3, comfort A and F: A PRESS ON ANOTHER CONTROL LEAVES THE FIELD AND IS THAT CONTROL'S PRESS) the panel is drawn anew when the field is left, so a cog's chip or a
    // pointer pressed to leave it was gone before the mouse came up and its click never came: the press is kept and given to what is drawn in its place
    // (v261: THE APP'S OWN MENU OF A TYPING BOX - Cut, Copy, Paste, Select all: window.benchFieldMenu, lane 6 - is part of the field: a press on it, and the keyboard going to
    // it, do not leave the field; the menu gives the keyboard back)
    const onMenu = t => !!(t && t.closest && t.closest('.bench-menu'));
    let press = null; const out = e => { if (e.target === inp || inp.disabled || onMenu(e.target)) return; if (!e.button && pane.contains(e.target) && e.target.closest('.dbg-cog, [data-memgo], tr[data-flip]')) { if (press && !press.got) { press.n = 2; return; } /* (the second press of a double click on another value: it opens that one) */ press = { x: e.clientX, y: e.clientY, t: e.target, got: false, n: 1 }; e.target.addEventListener('click', () => { press.got = true; }, { once: true }); } end(0); }; addEventListener('mousedown', out, true);      // (v260-pre36: a press anywhere outside leaves the field - see values.js field())
    const end = async go => { if (over) return; over = true; removeEventListener('mousedown', out, true); await o.done(); if (press && !press.got && !press.t.isConnected) { const n = pane.ownerDocument.elementFromPoint(press.x, press.y), c = n && pane.contains(n) && (n.closest('.dbg-cog[role], [data-memgo]') || n.closest('tr[data-flip]')); if (c) c.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: press.n || 1 })); if (c && press.n > 1) c.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true })); } if (go) { const n = pane.querySelectorAll('td.val[data-set]')[at + go]; if (n && n.isConnected && pane._val && pane._val.open) pane._val.open(n.dataset.set); } };
    // (lane 3, comfort C and H) A FUNCTION KEY IS THE APP'S HERE TOO: F5, F6, F7 leave the field (nothing written) and run or step, as a press on the bar's button does. They
    // were stopped at the field, the app never saw them, and the browser did what it does with them - F5 loaded the page anew, the session gone.
    inp.addEventListener('keydown', async ev => { if (/^F\d+$/.test(ev.key)) { end(0); return; } ev.stopPropagation(); if (ev.key === 'Escape') { end(0); return; } if (ev.key !== 'Enter' && ev.key !== 'Tab') return;
      ev.preventDefault(); const go = ev.key === 'Tab' ? (ev.shiftKey ? -1 : 1) : 0; if (inp.disabled) return; if (go && inp.value === was) { end(go); return; }      // (a Tab over a value left as it was sets nothing)
      // (v261: the app's ONE reader of a typed number - window.spin2values.numIn, src/values.js: $FF, 0xFF, 255, %1111_1111, 0b..., spaces, underscores, 80,000, "A" - and its one sentence)
      const rd = typeof window !== 'undefined' && window.spin2values && window.spin2values.numIn, v = rd ? rd(inp.value) : o.num(inp.value); if (Number.isNaN(v)) { inp.classList.add('bad'); o.say('Not a number: decimal (-5), hex ($1F or 0x1F) or binary (%1010).'); return; }
      inp.disabled = true; await o.set(key, v, name); end(go); });
    inp.addEventListener('blur', e => { if (inp.disabled) return; if (onMenu(e.relatedTarget)) { const back = () => { if (over || !inp.isConnected) return; const a = inp.ownerDocument.activeElement; if (a !== inp && !onMenu(a)) end(0); }; e.relatedTarget.addEventListener('blur', () => setTimeout(back, 0), { once: true }); return; } end(0); });
    for (const t of ['mousedown', 'click', 'dblclick']) inp.addEventListener(t, e => e.stopPropagation()); };
  // a number as it is typed: decimal (a minus allowed), $hex or 0x, %binary, underscores -> a number, or NaN
  const num = t => { const x = String(t).replace(/[\s_]/g, ''); let m; /* (lane 3, comfort K: spaces are forgiven as underscores are) */  if ((m = /^(-?)(?:\$|0x)([0-9a-f]{1,8})$/i.exec(x))) return (m[1] ? -1 : 1) * parseInt(m[2], 16); if ((m = /^(-?)%([01]{1,32})$/.exec(x))) return (m[1] ? -1 : 1) * parseInt(m[2], 2); if (/^-?\d{1,10}$/.test(x)) return parseInt(x, 10); return NaN; };
  // A P1 METHOD'S RESULT, PARAMETERS AND LOCALS, as the P2's panel has them of its own compiler: the compiler's map gives each name its place from DBASE
  // (locals: [[name, offset]], all longs); what each is, and the name given to RESULT, are read off the PUB / PRI line; an array is as long as the way to the
  // next name - the last one as its brackets say (a number, or a CON of the file). -> { method, rows: [{ name, off, count, kind }] }
  const p1Frame = (text, line, locals) => { const L = String(text || '').split(/\r?\n/); let i = Math.min(line - 1, L.length - 1); while (i >= 0 && !/^\s*(?:PUB|PRI)\b/i.test(L[i])) i--;
    const t = i < 0 ? '' : L[i].replace(/'.*$/, '').replace(/\{[^}]*\}/g, ' '), m = /^\s*(?:PUB|PRI)\s+(\w+)\s*(?:\(([^)]*)\))?\s*(?::\s*(\w+))?\s*(?:\|(.*))?$/i.exec(t) || [], par = new Set((m[2] || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean));
    const dims = new Map(); for (const p of (m[4] || '').split(',')) { const d = /^\s*(\w+)\s*\[\s*([^\]]+?)\s*\]/.exec(p); if (!d) continue; let n = /^\d[\d_]*$/.test(d[2]) ? +d[2].replace(/_/g, '') : NaN;
      if (Number.isNaN(n) && /^\w+$/.test(d[2])) for (const c of L) { const k = new RegExp('^\\s*(?:CON\\s+)?(?:.*,\\s*)?' + d[2] + '\\s*=\\s*(\\d[\\d_]*)\\b', 'i').exec(c.replace(/'.*$/, '')); if (k) { n = +k[1].replace(/_/g, ''); break; } } if (n >= 1) dims.set(d[1].toLowerCase(), n); }
    const seen = new Set([0]), S = []; for (const [n, off] of locals || []) if (off > 0 && !seen.has(off)) { seen.add(off); S.push([String(n).toLowerCase(), off]); } S.sort((x, y) => x[1] - y[1]);
    return { method: m[1] || '', rows: [{ name: (m[3] || 'result').toLowerCase(), off: 0, count: 1, kind: 'result' }, ...S.map(([n, off], k) => ({ name: n, off, count: Math.max(1, k + 1 < S.length ? (S[k + 1][1] - off) >> 2 : dims.get(n) || 1), kind: par.has(n) ? 'param' : 'local' }))] }; };
  // the names' column, as wide as the longest name in the panel, in every table of it: the values stand in one line all the way down
  const fit = el => { let n = 9; for (const c of el.querySelectorAll('td.n')) n = Math.max(n, c.textContent.length); el.style.setProperty('--dbg-n', Math.min(n, 24) + 'ch'); };
  // (lane 3, comfort J: THE KEYBOARD WORKS ALONE, AND FOCUS IS NOT LOST) a panel is drawn anew at every stop and every press: what had the focus in it - a cog's chip, a
  // pointer, a name, a value - has it again in the new drawing, and the panel is scrolled where it was. hold(el) before the drawing -> a function to call after it.
  const fkey = a => a.classList.contains('dbg-cog') ? '.dbg-cog[data-cog="' + a.dataset.cog + '"]' : a.tagName === 'TR' && a.dataset.flip ? 'tr[data-flip="' + String(a.dataset.flip).replace(/["\\]/g, '\\$&') + '"]' : a.tagName === 'TD' && !a.dataset.set && a.parentNode.dataset.flip ? 'tr[data-flip="' + String(a.parentNode.dataset.flip).replace(/["\\]/g, '\\$&') + '"] > td.v' : a.dataset.set ? 'td.val[data-set="' + a.dataset.set + '"]' : a.dataset.memgo !== undefined ? '.' + a.className.split(' ')[0] + '[data-memgo="' + a.dataset.memgo + '"]' + (a.dataset.memsp ? '[data-memsp="' + a.dataset.memsp + '"]' : ':not([data-memsp])') : '';
  // (v262, lane 3; HIS WORD OF 25 DEC 22:39, reading 3 - comfort J) TAB IN THE DEBUGGER'S PANEL STOPS ONCE AT EACH GROUP; THE ARROW KEYS MOVE INSIDE IT. A group is the row
  // of cog chips, or one table (the pointers, a method's locals, the VAR of an object, the registers, the DAT labels). The panel had a stop of Tab at every chip, every
  // name and every value - eighteen to twenty-five presses to cross it. ONE thing of each group takes Tab (the one last used there; at first the cog shown, and a table's
  // first); Left / Right and Up / Down go from chip to chip; in a table Up / Down go from row to row (staying on names or on values), Left / Right between a row's name and
  // its value, Home / End to the first and the last. Enter, Space, F2 and the menu key do on the thing that has the ring what they always did.
  // rove(panel) sets that after every redraw (hold) and as the ring moves; it is one piece for the Virtual P2's, the Virtual P1's and the real P1's panel.
  const ROVE = '.dbg-cogs, table:not(.dbg-code)';
  const roveKey = g => { if (g.classList.contains('dbg-cogs')) return 'cogs'; let x = g.previousElementSibling; while (x && x.tagName !== 'H4') x = x.previousElementSibling; return x ? x.textContent.trim() : 'table'; };
  const rove = p => { if (!p || !p.querySelectorAll || typeof document === 'undefined' || p.ownerDocument !== document) return;      /* (a panel drawn into another window's page has no arrow keys of ours: there every stop stays) */
    const act = p.ownerDocument.activeElement, mem = p._rove || (p._rove = {});
    for (const g of p.querySelectorAll(ROVE)) { const items = g.querySelectorAll('[tabindex]'); if (!items.length) continue; const k = roveKey(g); let cur = -1; for (let i = 0; i < items.length; i++) if (items[i] === act) { cur = i; break; }
      if (cur >= 0) mem[k] = cur; else { cur = mem[k]; if (cur === undefined) { cur = 0; if (k === 'cogs') for (let i = 0; i < items.length; i++) if (items[i].classList.contains('sel')) { cur = i; break; } } if (cur >= items.length) cur = items.length - 1; }
      for (let i = 0; i < items.length; i++) { const want = i === cur ? '0' : '-1'; if (items[i].getAttribute('tabindex') !== want) items[i].setAttribute('tabindex', want); } } };
  const hold = el => { const a = el.ownerDocument.activeElement, k = a && a !== el && el.contains(a) && a.tagName !== 'INPUT' ? fkey(a) : '', top = el.scrollTop; return () => { if (el.scrollTop !== top) el.scrollTop = top; if (k) { const n = el.querySelector(k); if (n && el.ownerDocument.activeElement !== n) try { n.focus({ preventScroll: true }); } catch (e) {} } rove(el); }; };
  if (typeof document !== 'undefined') {
    document.addEventListener('focusin', e => { const t = e.target, p = t && t.closest && t.hasAttribute('tabindex') && t.closest('.dbg-panel'); if (p && t.closest(ROVE)) rove(p); });
    document.addEventListener('keydown', e => { const k = e.key; if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.defaultPrevented || !/^(Arrow(Up|Down|Left|Right)|Home|End)$/.test(k)) return;
      const t = e.target; if (!t || !t.closest || !t.hasAttribute('tabindex') || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return; const p = t.closest('.dbg-panel'), g = p && t.closest(ROVE); if (!g) return;
      const items = [...g.querySelectorAll('[tabindex]')], i = items.indexOf(t); if (i < 0) return; let n = null;
      if (g.classList.contains('dbg-cogs')) n = k === 'Home' ? items[0] : k === 'End' ? items[items.length - 1] : items[i + (k === 'ArrowLeft' || k === 'ArrowUp' ? -1 : 1)];
      else { const rowOf = x => x.closest('tr'), rows = [...new Set(items.map(rowOf))], inRow = x => items.filter(y => rowOf(y) === x), r = rows.indexOf(rowOf(t)), mine = inRow(rows[r]), c = mine.indexOf(t), kind = x => x.tagName + '.' + String(x.className).split(' ')[0];
        if (k === 'ArrowLeft' || k === 'ArrowRight') n = mine[c + (k === 'ArrowLeft' ? -1 : 1)];
        else { const to = k === 'Home' ? rows[0] : k === 'End' ? rows[rows.length - 1] : rows[r + (k === 'ArrowUp' ? -1 : 1)]; if (to) { const there = inRow(to); n = there.find(y => kind(y) === kind(t)) || there[Math.min(c, there.length - 1)]; } } }
      e.preventDefault(); if (n && n !== t) { n.focus(); rove(p); } }); }
  // (lane 3, comfort F) the chips' press, for the three chips: the panel says once what a chip pressed does (it was a listener on every chip at every drawing)
  const chipsWire = (el, fn) => { el._cogPress = fn; };
  // the values' gestures, for the three chips: the panel says once how a value is opened and written - { open(key), write(key, value, name) -> a promise, say(text) }
  const valueWire = (el, o) => { el._val = o; };
  const flip = (key, doc) => { if (flipped.has(key)) flipped.delete(key); else flipped.add(key); try { localStorage.setItem(FLIPS, JSON.stringify([...flipped].slice(-300))); } catch (e) {}
    for (const d of new Set([document, doc || document])) for (const tr of d.querySelectorAll('.dbg-panel tr[data-flip]')) { if (tr.dataset.flip !== key) continue; const v = tr.querySelector('td.v'), h = tr.querySelector('td.h'); if (!v || !h || v.querySelector('input')) continue; const a = v.textContent; v.textContent = h.textContent; h.textContent = a; } };
  // (v262-pre1, lane 3; Chip, 25 Dec 15:58 and 17:37: a real P1 debug session alive, a .spin2 made the top file, "F7 to step it on the Virtual P2 - and nothing happened and
  // nothing said why") THE DEBUG KEYS FOLLOW THE DEBUGGER IN FRONT. Two debuggers can be alive at once - the Virtual chip's and the real P1's - and F5 / F6 / F7 act on ONE:
  // the one whose panel was last put in front in the bottom panel.
  //   front()          -> 'virtual' | 'real' | null. null: neither is alive (the keys then start the Virtual chip, as they always did).
  //   toFront(side)    -> puts one in front: Run P2 / Run P1 and every step of the Virtual chip, or choosing the Virtual tab -> 'virtual'; Debug on the REAL side and every
  //                       press on its bar or panel, or choosing its tab (Terminal) while its session is alive -> 'real'. THE OTHER SESSION GOES ON: nothing is stopped.
  //   frontChanged()   -> a run or a session has begun or ended: the mark is set again.
  //   keyWords(what)   -> '' when the key will act now, or the few words for the status line when it cannot ("the real P1 is running: Pause it first - F5").
  //                       what: 'run' (F5) | 'over' (F6) | 'clock' (Shift+F6) | 'step' (F7) | 'out' (Shift+F7) | 'solve' (Ctrl+F7) | 'stepsolve' (Ctrl+Shift+F7).
  // THE PANEL THAT HAS THE KEYS SHOWS IT: its tab in the bottom panel has a small mark (class keys) and its hover ends "F5, F6 and F7 act here".
  // src/app.js (lane 6) asks front() for where a key goes and says keyWords() in the status line; src/p1debug-ui.js's "front" (which src/app.js read until now) is this.
  let side = null;
  const sideAlive = s => s === 'real' ? !!(window.spin2p1dbg && window.spin2p1dbg.active) : !!(window.spin2vp2 && window.spin2vp2.active);
  const front = () => { const r = sideAlive('real'), v = sideAlive('virtual'); if (!r && !v) return null; if (!r) return 'virtual'; return side === 'virtual' ? 'virtual' : 'real'; };
  const TABS = [['virtual', 'vp2'], ['real', 'terminal']], KEYS_TIP = ' · F5, F6 and F7 act here';
  const frontChanged = () => { const f = front(); for (const [s, view] of TABS) { const t = document.querySelector('.bp-tab[data-view="' + view + '"]'); if (!t) continue; const on = f === s;
      if (t.dataset.tip0 === undefined) t.dataset.tip0 = t.title; const want = t.dataset.tip0 + (on ? KEYS_TIP : ''); if (t.classList.contains('keys') !== on) t.classList.toggle('keys', on); if (t.title !== want) t.title = want; } };
  const toFront = s => { if (s !== 'virtual' && s !== 'real') return; const was = front(); side = s; if (front() !== was) { if (window.spin2p1dbg && window.spin2p1dbg.repaint) window.spin2p1dbg.repaint(); if (window.spin2vp2 && window.spin2vp2.repaint) window.spin2vp2.repaint(); } frontChanged(); };
  const keyWords = what => { const f = front(), o = f === 'real' ? window.spin2p1dbg : f === 'virtual' ? window.spin2vp2 : null; return o && o.keyWords ? o.keyWords(what) || '' : ''; };
  // choosing a tab: a press on it, or the panel turning to it by itself (a run that starts shows its tab) - only as a tab BECOMES the one shown, so that the mark's own class
  // does not count as a choice
  if (typeof document !== 'undefined') { const wire = () => { for (const [s, view] of TABS) { const t = document.querySelector('.bp-tab[data-view="' + view + '"]'); if (!t || t._frontWired) continue; t._frontWired = true; let was = t.classList.contains('on');
        const pick = () => { if (s === 'virtual' || sideAlive('real')) toFront(s); };
        t.addEventListener('click', pick); new MutationObserver(() => { const on = t.classList.contains('on'); if (on && !was) pick(); was = on; }).observe(t, { attributes: true, attributeFilter: ['class'] }); } };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire(); }
  // (v268; item 2 of the list of 31 Dec 2026) A LABEL OF SEVERAL LONGS - buf res 8, tab long 1, 2, 3 - IS THE SAME ROW ON THE THREE CHIPS: its name with
  // [n], its first eight values, its register in the hover, and its name a link to the cog's registers where all n longs are marked. The real P1 had
  // this row; the two Virtual chips showed such a label as its first long alone. labelMany({ name, count, values, reg, cog, changed })
  const labelMany = o => { const vals = (o.values || []).slice(0, 8), t = vals.map(x => String(x | 0)).join(', ') + (o.count > vals.length ? ', \u2026' : '');
    return row({ name: o.name, idx: `[${o.count}]`, reg: o.reg, cog: o.cog, n: o.count, b0: o.b0, nb: o.nb, text: t, hx: '', changed: !!o.changed, set: '', tip: `register $${(o.reg >>> 0).toString(16).toUpperCase().padStart(3, '0')}: ${o.count} longs` }); };
  return { esc, hex, packed, head, cogs, line, pointers, row, regRow, labelRow, labelMany, cell, hold, chipsWire, valueWire, flip, flipped, fkey, p1Frame, fit, edit, num, front, toFront, frontChanged, keyWords, rove, cameBy };
})();
if (typeof document !== 'undefined') document.addEventListener('click', e => { const c = e.target && e.target.closest && e.target.closest('.dbg-panel .dbg-cog[role]'), p = c && c.closest('.dbg-panel'); if (!p || !p._cogPress) return;
  // (comfort G: IT ANSWERS AT ONCE) the pressed chip is lit now; its panel follows when the chip has been read (a real P1's first look at a cog took 0.2 s with nothing to show for the press)
  for (const x of p.querySelectorAll('.dbg-cog.sel')) if (x !== c) { x.classList.remove('sel'); x.setAttribute('aria-pressed', 'false'); } c.classList.add('sel'); c.setAttribute('aria-pressed', 'true'); p._cogPress(+c.dataset.cog); });
// (lane 3, comfort F: IF THE SCREEN REDRAWS UNDER THE POINTER, A PRESS STILL LANDS ON WHAT WAS SHOWN WHEN IT BEGAN) a panel is drawn anew while a real P1 shows each stop
// (Auto-continue, a watched cog: several times a second). A chip, a pointer or a name whose drawing was replaced between the mouse going down and coming up got no click: the
// press is remembered, and when the mouse comes up over the same thing in the new drawing, that one is pressed.
if (typeof document !== 'undefined') { let down = null;
  document.addEventListener('mousedown', e => { down = null; if (e.button || !e.target || !e.target.closest) return; const t = e.target.closest('.dbg-cog[role], [data-memgo]') || e.target.closest('tr[data-flip]'), pane = t && t.closest('.dbg-panel'); if (!pane) return; const d = down = { t, pane, key: window.spinPanel.fkey(t), got: false }; t.addEventListener('click', () => { d.got = true; }, { once: true }); }, true);
  document.addEventListener('mouseup', e => { const d = down; down = null; if (!d || e.button || !d.key) return; const x = e.clientX, y = e.clientY; setTimeout(() => { if (d.got || d.t.isConnected) return; const n = d.pane.querySelector(d.key); if (!n) return; const r = n.getBoundingClientRect(); if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) n.click(); }, 0); }, true); }
// (lane 3, comfort J) the panel's keys, for the three chips at once: Enter or Space on a cog's chip presses it; Enter or F2 on a value opens its field (as a press does)
if (typeof document !== 'undefined') document.addEventListener('keydown', e => { const t = e.target; if (!t || !t.closest || !t.closest('.dbg-panel') || e.ctrlKey || e.altKey || e.metaKey) return;
  if ((e.key === 'Enter' || e.key === ' ') && t.classList.contains('dbg-cog') && t.hasAttribute('role')) { e.preventDefault(); t.click(); }
  else if ((e.key === 'Enter' || e.key === 'F2') && t.matches('tr[data-flip] > td.v, tr[data-setrow] > td.v')) { e.preventDefault(); spinValueOpen(t.parentNode); }
  else if (e.key === ' ' && t.matches('tr[data-flip] > td.v')) { e.preventDefault(); window.spinPanel.flip(t.parentNode.dataset.flip, t.ownerDocument); } });
// (v261, lane 3: his word, Q1 and Q3) THE GESTURES OF A VALUE OF THE PANEL, the three chips at once. One click anywhere on its row but its name: hex / decimal, after the 260 ms
// its box over the code waits for a second click. A double click: its field - or, where it cannot be set, why. A right click on a value, a name or a pointer: the value's menu
// (window.spin2values.menu - Change its value..., Show in Memory, Copy its address), with the panel's own way to write it.
function spinValueOpen(tr) { const td = tr.querySelector('td.val[data-set]'), p = tr.closest('.dbg-panel'), V = p && p._val; if (!V) return;
  if (!td) { const t = ((tr.querySelector('.n') || {}).textContent || 'This value') + ' cannot be changed here. ' + (tr.dataset.why || ''); if (V.say) V.say(t); return; } if (V.open) V.open(td.dataset.set); }
if (typeof document !== 'undefined') { let pend = null;
  const rowOf = t => { if (!t || !t.closest || t.closest('input')) return null; const g = t.closest('[data-memgo]'); if (g && g.tagName !== 'TR') return null; const tr = t.closest('tr[data-flip], tr[data-setrow]'); return tr && tr.closest('.dbg-panel') ? tr : null; };
  document.addEventListener('click', e => { if (e.button) return; const tr = rowOf(e.target); if (!tr) return; clearTimeout(pend); pend = null; if (e.detail >= 2) return; const key = tr.dataset.flip, doc = tr.ownerDocument; if (!key) return; pend = setTimeout(() => { pend = null; window.spinPanel.flip(key, doc); }, 260); });
  document.addEventListener('dblclick', e => { const tr = rowOf(e.target); if (!tr) return; clearTimeout(pend); pend = null; e.preventDefault(); spinValueOpen(tr); });
  document.addEventListener('contextmenu', e => { const t = e.target; if (!t || !t.closest || t.closest('input') || !window.spin2values || !window.spin2values.menu) return; const tr = t.closest('.dbg-panel table:not(.dbg-code) tr'); if (!tr) return;
    const n = tr.querySelector('td.n'), vc = tr.querySelector('td.v'), mg = tr.dataset.memgo !== undefined ? tr : tr.querySelector('[data-memgo]'); if (!n || !vc || (!tr.dataset.flip && tr.dataset.setrow === undefined && tr.dataset.why === undefined && !mg)) return;
    const p = tr.closest('.dbg-panel'), V = p._val, td = tr.querySelector('td.val[data-set]'), name = n.textContent.trim(), key = td && td.dataset.set, ptr = !!tr.querySelector('.sy-ptr-go');
    e.preventDefault(); clearTimeout(pend); pend = null;
    window.spin2values.menu({ name, text: vc.textContent, over: vc.querySelector('.val, [data-set]') || vc, addr: mg && !mg.dataset.memsp ? +mg.dataset.memgo : null, n: (() => { const m = tr.dataset.memn || (mg && mg.dataset.memn) || (tr.querySelector('[data-memn]') || { dataset: {} }).dataset.memn, h = /^h:\d+:(\d+)$/.exec(key || ''); return m ? +m : h ? +h[1] : 0; })() /* (v268-pre13: how many bytes Show in Memory marks - a pointer's long or byte, a value's own size) */, reg: mg && mg.dataset.memsp ? { space: mg.dataset.memsp, addr: +mg.dataset.memgo, n: +(mg.dataset.memn || 1), b0: +(mg.dataset.memb || 0), nb: +(mg.dataset.memnb || 0) } : null, cog: mg && mg.dataset.cog !== undefined ? +mg.dataset.cog : undefined,
      write: td && V && V.write ? v => Promise.resolve(V.write(key, v, name.replace(/\[\d*\]$/, ''))).then(() => true) : undefined,
      why: td ? undefined : ptr ? 'One of the interpreter\'s own pointers: it is not changed from here.' : tr.dataset.why || 'An array or a structure is changed in the Memory window: Show in Memory.' }, e.clientX, e.clientY); }); }
// ─────────────────────────────────────────────────────────────────────────────
//  Source-level debugger view: what the Virtual P2 pane shows while a program
//  is stopped. The worker sends a snapshot (see debugState in p2sim-worker.js);
//  this file turns it into names and values using the program's own source:
//    Spin2: parameters, results and locals at DBASE (params, results, then
//           locals in declaration order, packed), VAR at VBASE + 4.
//    PASM:  C/Z, PC, PTRA/PTRB, PA/PB, and every DAT label's cog register.
// ─────────────────────────────────────────────────────────────────────────────
const DebugView = (() => {
  const BLOCK = /^(CON|OBJ|VAR|PUB|PRI|DAT)\b/i;
  const SIZE = { BYTE: 1, WORD: 2, LONG: 4 };
  const DIRECTIVES = new Set(['ORG', 'ORGH', 'ORGF', 'FIT', 'ALIGNW', 'ALIGNL', 'RES', 'BYTE', 'WORD', 'LONG', 'FILE', 'DAT']);
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const stripComment = t => t.replace(/\{[^}]*\}/g, ' ').replace(/'.*$/, '');
  const hexH = a => hex(a, a > 0xFFFF ? 5 : 4);
  const hexA = a => hex(a, a < 0x400 ? 3 : a > 0xFFFF ? 5 : 4);
  const hex = (v, n = 8) => '$' + (v >>> 0).toString(16).toUpperCase().padStart(n, '0');      // (v260-pre34; Chip, 24 Dec 2026: no underscore in a hex number the app shows - it was at odds with the arrays' panes and the other grids)
  const rd = (bytes, off, size) => {
    let v = 0;
    for (let i = 0; i < size; i++) v |= (bytes[off + i] || 0) << (8 * i);
    return size === 4 ? v | 0 : v;
  };

  // "BYTE name[3]" / "name" / "LONG x[4]" → { name, size, count }
  // (v224; findings 1: 'value' put gstate 113 longs after the first VAR when it is 11,117 after) An array's size may be
  // any constant expression - voice[4 * 5], slist[MAX_SPR * 2], store[STORE_LONGS] - and each one that was not plain digits
  // was counted as ONE element, so every VAR after it was read from the wrong place. cons: the file's CON values.
  function count(ex, cons) {
    ex = ex.trim(); if (/^\d+$/.test(ex)) return +ex;
    try { if (cons && typeof Spin2Const !== 'undefined') { const r = Spin2Const.evaluate(ex, n => cons.get(String(n).toLowerCase()) || null); if (r && !r.f && r.v > 0 && r.v < 0x100000) return r.v | 0; } } catch (e) {}
    return null;
  }
  let conKey = null, conMap = null;
  function consOf(lines) {
    const key = lines.join('\n'); if (key === conKey) return conMap;
    conKey = key; conMap = new Map();
    try { if (typeof Spin2Const !== 'undefined' && typeof Spin2Lexer !== 'undefined' && typeof SPIN2_KEYWORDS !== 'undefined') conMap = Spin2Const.evaluateLines(lines, new Spin2Lexer(SPIN2_KEYWORDS)); } catch (e) { conMap = new Map(); }
    return conMap;
  }
  // ──────────────────────────────────────────────────────────────────────────
  // (v228-pre10) SPIN2'S STRUCTURES AND TYPED POINTERS (Chip, 30 Nov 21:53: "For Spin2, we need to handle byte/word/long/struct
  // pointers, as well." 21:57: "And any of those pointers, if expressed in brackets, means the pointer address, not what is
  // being pointed to."). BEFORE THIS A DECLARATION WAS READ AS "[BYTE|WORD|LONG] name[count]" AND NOTHING ELSE: "point pt"
  // was taken for a long named point, "^byte bp" for a long named ^byte - so a structure's size was not counted and EVERY
  // VAR AFTER ONE WAS READ FROM THE WRONG PLACE (a long holding 15 was shown as 1647621), and no structure or pointer had a
  // value at all.
  // HOW THE COMPILER LAYS THEM OUT - found by writing known values and reading hub back (PNut-TS in this app, {Spin2_v51}):
  //   - everything is PACKED in the order it is declared, in VAR (from VBASE + 4) and in a method's frame alike; no alignment
  //   - a pointer (^BYTE / ^WORD / ^LONG / ^structure) is a LONG that holds a hub address
  //   - STRUCT name(member, ...): a member is a LONG unless it has a type of its own - BYTE / WORD / LONG or a structure
  //     defined before; in a STRUCT the type does NOT carry to the next member ("BYTE a, b": b is a long); a member may be
  //     an array; a pointer may not be a member ("Expected )")
  //   - in VAR the type DOES carry across commas, pointer and structure with it ("point p1, p2" - two points;
  //     "^long cp, cq" - two pointers); in a method's locals it does not ("byte la, lb": lb is a long)
  // structsOf(lines) -> Map(name in lower case -> { name, size, members: [{ name, off, size (of one), count, struct, type }] })
  let structKey = null, structMap = null;
  function structsOf(lines) {
    const key = lines.join('\n'); if (key === structKey) return structMap;
    structKey = key; const out = new Map(); let inCon = true, cons = null;      // (a file begins in CON)
    for (const raw of lines) {
      if (BLOCK.test(raw)) inCon = /^CON\b/i.test(raw);
      if (!inCon || !/struct/i.test(raw)) continue;
      const re = /\bSTRUCT\s+(\w+)\s*\(([^)]*)\)/ig, t = stripComment(raw); let m;
      while ((m = re.exec(t))) {
        const members = []; let off = 0;
        for (const part of m[2].split(',')) {
          const pm = /^\s*(?:(\w+)\s+)?(\w+)\s*(?:\[\s*([^\]]*)\])?\s*$/.exec(part); if (!pm) continue;
          const T = pm[1], st = T && !SIZE[T.toUpperCase()] ? out.get(T.toLowerCase()) || null : null; if (T && !SIZE[T.toUpperCase()] && !st) continue;
          if (pm[3] !== undefined && !cons) cons = consOf(lines);
          const n = pm[3] === undefined ? 1 : count(pm[3], cons) || 1, size = st ? st.size : SIZE[(T || 'LONG').toUpperCase()];
          members.push({ name: pm[2], off, size, count: n, struct: st, type: st ? st.name : (T || 'LONG').toUpperCase() }); off += size * n;
        }
        out.set(m[1].toLowerCase(), { name: m[1], size: off, members });
      }
    }
    return (structMap = out);
  }
  // one declaration: "name" / "BYTE name[3]" / "point pt" / "^byte bp" / "^point pp" -> { name, size (of one element; a
  // pointer's: 4), count, type, struct (a structure variable's definition), ptr, psize + pstruct (what a pointer points at),
  // sticky (the type that carries to the next name of a VAR list) }. sticky in: the type carried so far, or null.
  function item(t, sticky, cons, structs) {
    const m = /^\s*(\^)?\s*(?:(\w+)\s+)?(\^?\w+)\s*(?:\[\s*([^\]]*)\])?/i.exec(t);
    if (!m) return null;
    let ptr = !!m[1], base = null, st = null, name = m[3], typed = false;
    if (m[2]) { const T = m[2].toUpperCase(); if (SIZE[T]) { base = T; typed = true; } else if (structs && structs.has(m[2].toLowerCase())) { st = structs.get(m[2].toLowerCase()); typed = true; } else { name = m[2]; ptr = false; } }      // (an unknown first word: taken for the name, as before)
    if (!typed) { ptr = false; if (sticky && typeof sticky === 'object') { ptr = sticky.ptr; base = sticky.base; st = sticky.struct; } else if (typeof sticky === 'string') base = sticky.toUpperCase(); }
    const n = m[4] === undefined ? 1 : count(m[4], cons), tn = st ? st.name : base || 'LONG';
    return { name, size: ptr ? 4 : st ? st.size : SIZE[base || 'LONG'], count: n === null ? 1 : n, unknownCount: n === null, type: ptr ? '^' + tn : tn, struct: ptr ? null : st, ptr,
      psize: ptr ? (st ? st.size : SIZE[base || 'LONG']) : 0, pstruct: ptr ? st : null, sticky: typed ? { ptr, base, struct: st } : sticky || null };
  }
  // a structure's members with what they hold: "x 5, y -5" (a structure inside: in brackets; an array: its length)
  function structText(b, off, st, depth = 0) {
    return st.members.map(m => m.name + ' ' + (m.struct ? (depth > 1 ? '(…)' : '(' + structText(b, off + m.off, m.struct, depth + 1) + ')') : m.count > 1 ? '[' + m.count + ']' : String(rd(b, off + m.off, m.size)))).join(', ');
  }
  // "pt.x" / "pts[1].y" / "sg.b.x" / "[bp]" -> { base, acc: [{ name } | { index: n | null (not a plain number) }], wantPtr }
  function pathOf(word, lines) {
    const pm = /^(\[)?\s*([A-Za-z_]\w*)((?:\s*\[[^\]]*\]|\s*\.\s*\w+)*)\s*(\])?$/.exec(String(word)); if (!pm) return null;
    const acc = [], re = /\[([^\]]*)\]|\.\s*(\w+)/g; let m;
    while ((m = re.exec(pm[3] || ''))) { if (m[2] !== undefined) acc.push({ name: m[2] }); else { const n = count(m[1], /^\s*\d+\s*$/.test(m[1]) ? null : consOf(lines)); acc.push({ index: n === null ? (/^\s*0\s*$/.test(m[1]) ? 0 : null) : n }); } }
    if (/^\s*\[\s*0\s*\]/.test(pm[3] || '') && acc[0] && acc[0].index === null) acc[0].index = 0;
    return { base: pm[2], acc, wantPtr: !!(pm[1] && pm[4]) && !acc.length };
  }
  // A STRUCTURE, A POINTER, OR A PART OF ONE. bytes[v.off]: where the variable is (hub, with v.off its hub address - or a
  // cog's registers for inline PASM, base0 null). A POINTER'S NAME IS WHAT IT POINTS AT, as the code reads it; wantPtr
  // ("[name]") is the address it holds. -> the hover's { title: "label = value", detail, note }, with pointer: the address
  // a pointer holds, and struct: true for a whole structure.
  function deepInfo(hub, label, bytes, v, base0, acc, wantPtr, where) {
    const same = (a, b) => a.toLowerCase() === b.toLowerCase();
    let b = bytes, off = v.off, addr = base0 === null ? null : base0 + v.off, size = v.size, cnt = v.count, st = v.struct, via = '', p = null;
    if (v.ptr) {
      p = rd(bytes, v.off, 4) >>> 0;
      if (wantPtr) return { title: `${label} = ${hexH(p)}`, detail: [`the address this ${v.type} pointer holds${p ? '' : ' (0: it points at nothing yet)'}`, addr !== null ? `the pointer itself is at hub ${hexH(addr)}` : null].filter(Boolean), note: where, pointer: p, isPointer: true };
      if (!p) return { title: `${label} = null`, detail: [`a ${v.type} pointer that holds 0: it points at nothing yet`], note: where, pointer: 0 };
      b = hub; off = p & 0x7FFFF; addr = p; size = v.psize; cnt = 1; st = v.pstruct; via = `${v.type} · points at hub ${hexH(p)}`;
    } else if (wantPtr) return null;
    for (const a of acc) {
      if (a.index !== undefined) { if (a.index === null) return { title: label, detail: ['its index is not a plain number: which element is not known here'], note: where, unreadable: true }; off += a.index * size; if (addr !== null) addr += a.index * size; cnt = 1; }
      else { const m = st && st.members.find(x => same(x.name, a.name)); if (!m) return null; off += m.off; if (addr !== null) addr += m.off; size = m.size; cnt = m.count; st = m.struct; }
    }
    const place = via ? via + (acc.length && addr !== null ? ` · this part at hub ${hexH(addr)}` : '') : addr !== null ? `hub ${hexH(addr)}` : '';
    if (st) return { title: `${label} = ${structText(b, off, st)}`, detail: [`${st.name}${cnt > 1 ? `[${cnt}]: the first of them` : ''} · ${st.size} byte${st.size === 1 ? '' : 's'}`, place].filter(Boolean), note: where, struct: true, ...(p !== null ? { pointer: p } : {}) };
    const r = varInfo(label, b, { off, size, count: cnt, type: { 1: 'BYTE', 2: 'WORD', 4: 'LONG' }[size] || 'LONG', unknownCount: false }, where);
    r.detail = [...(r.detail || []), place].filter(Boolean); r.size = size; if (p !== null) r.pointer = p; return r;
  }
  // the PUB/PRI header for a line, as a list of frame variables with their offsets from DBASE
  function frameFor(lines, line) {
    let i = line - 1;
    while (i >= 0 && !/^(PUB|PRI)\b/i.test(lines[i] || '')) { if (BLOCK.test(lines[i] || '')) return null; i--; }
    if (i < 0) return null;
    const h = stripComment(lines[i]);
    const m = /^(PUB|PRI)\s+(\w+)\s*(?:\(([^)]*)\))?\s*(?::\s*([^|]*))?\s*(?:\|\s*(.*))?$/i.exec(h.trim());
    if (!m) return null;
    const out = [];
    let off = 0;
    const list = s => (s || '').split(',').map(x => x.trim()).filter(Boolean);
    const structs = /[\^]|\w\s+\w/.test(h) ? structsOf(lines) : null;      // (v228-pre10: a typed pointer or a structure among them)
    for (const p of list(m[3])) { const it = item(p, null, null, structs); if (it) { out.push({ ...it, size: 4, struct: null, kind: 'param', off }); off += 4; } }
    for (const r of list(m[4])) { const it = item(r, null, null, structs); if (it) { out.push({ ...it, size: 4, struct: null, kind: 'result', off }); off += 4; } }
    for (const l of list(m[5])) { const it = item(l, null, /\[/.test(l) ? consOf(lines) : null, structs); if (it) { out.push({ ...it, kind: 'local', off }); off += it.size * it.count; } }
    return { method: m[2], line: i + 1, vars: out };
  }
  // VAR variables with their offsets from VBASE (the first long belongs to the object itself)
  function varsOf(lines) {
    const out = [];
    let off = 4, inVar = false, cons = null, lost = false;      // lost: an array before this one has a size that could not be worked out
    for (const raw of lines) {
      if (BLOCK.test(raw)) inVar = /^VAR\b/i.test(raw);
      if (!inVar) continue;
      let t = stripComment(raw).replace(/^VAR\b/i, '');
      let type = null;
      for (const part of t.split(',')) {
        if (/\[/.test(part) && !cons) cons = consOf(lines);
        const it = item(part, type, cons, structsOf(lines));      // (v228-pre10: structures and pointers have their sizes; the type carries across the commas)
        if (it) type = it.sticky;
        if (it && it.name && !SIZE[it.name.toUpperCase()]) { out.push({ ...it, off, lost }); off += it.size * it.count; if (it.unknownCount) lost = true; }
      }
    }
    return out;
  }
  // a variable's value as text and as hex ('' for an array, a structure, a pointer), and whether it changed since the last stop
  function valueOfVar(bytes, v, prev, key) {
    const n = Math.min(v.count, 8), vals = []; let text, hx = '';
    if (v.struct || v.ptr) text = v.struct ? structText(bytes, v.off, v.struct) : '\u2192 ' + hexH(rd(bytes, v.off, 4) >>> 0);      // (v228-pre10) a structure: its members; a pointer: the address it holds
    else { for (let k = 0; k < n; k++) vals.push(rd(bytes, v.off + k * v.size, v.size)); text = v.count > 1 ? vals.join(', ') + (v.count > n || v.unknownCount ? ', \u2026' : '') : String(vals[0]); if (!(v.count > 1)) hx = hex(vals[0], v.size * 2); }
    const was = prev && prev[key]; prev && (prev.next[key] = text);
    return { text, hx, changed: was !== undefined && was !== text };
  }

  // PASM: the cog register each DAT label lives in, using the line map and where the cog's registers came from
  function labelsFor(lines, file, ctx, cog) {
    const m = ctx.lineMap; if (!m || !cog.regSrc) return [];
    const fi = m.files.indexOf(file); if (fi < 0) return [];
    const siteOfLine = new Map();
    const sites = [];
    for (let i = 0; i < m.sites.length; i += 3) sites.push([m.base + m.sites[i], m.sites[i + 1], m.sites[i + 2]]);
    sites.sort((a, b) => a[0] - b[0]);
    sites.forEach((s, k) => { if (s[1] === fi && !siteOfLine.has(s[2])) siteOfLine.set(s[2], { addr: s[0], end: (sites[k + 1] || [s[0] + 4])[0] }); });
    const regOf = a => { for (let r = 0; r < 512; r++) if (cog.regSrc[r] === a) return r; return -1; };
    const out = [];
    let inDat = false, nextReg = -1, hubMode = false;
    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i] || '';
      if (BLOCK.test(raw)) { inDat = /^DAT\b/i.test(raw); nextReg = -1; hubMode = false; }
      if (!inDat) continue;
      const t = stripComment(raw);
      if (/(^|\s)ORGH\b/i.test(t)) hubMode = true; else if (/(^|\s)ORG\b/i.test(t)) { hubMode = false; nextReg = -1; }
      const site = siteOfLine.get(i + 1);
      if (hubMode) {                                   // ORGH code and data: a hub address, not a register
        const lm2 = /^([.\w]+)\s*(\w*)/.exec(t.replace(/^DAT\b\s*/i, ''));
        const lab = /^\S/.test(t) && !/^DAT\b/i.test(t) && lm2 && !DIRECTIVES.has(lm2[1].toUpperCase()) ? lm2[1] : null;
        const rest2 = (lab ? t.replace(/^\S+\s*/, '') : t).trim().split(/\s+/)[0] || '';
        if (lab && site) out.push({ name: lab, hub: site.addr, size: /^BYTE$/i.test(rest2) ? 1 : /^WORD$/i.test(rest2) ? 2 : 4 /* (v268, item 4: what the label names - a click marks that much) */, code: !!rest2 && !/^(BYTE|WORD|LONG|RES|FILE|ORG|ORGH|ORGF|ALIGNW|ALIGNL|FIT)$/i.test(rest2) });
        continue;
      }
      let reg = -1;
      // (v224; findings 2: a_vo0 read 0 while the cog's register held $066E_9604) A register is found by the hub address it
      // was LOADED from. One that the program has since filled from somewhere else - SETQ + RDLONG a_fr0, a_mv0 loads five
      // of a voice's registers from a VAR - no longer points at its own line, was not found, and its hub copy (still 0) was
      // shown as the value. It is where its line puts it: next after the line before, under the same ORG.
      if (site) { reg = regOf(site.addr); if (reg < 0 && nextReg >= 0 && nextReg < 0x1F0) reg = nextReg; if (reg >= 0) nextReg = reg + Math.max(1, (site.end - site.addr) >> 2); }
      const lm = /^([.\w]+)\s*(\w*)\s*([^,\s]*)/.exec(t.replace(/^DAT\b\s*/i, ''));
      const label = /^\S/.test(t) && !/^DAT\b/i.test(t) && lm && !DIRECTIVES.has(lm[1].toUpperCase()) ? lm[1] : null;
      let isRes = false;
      if (!site && lm && /^RES$/i.test(label ? lm[2] : lm[1]) && nextReg >= 0) {   // RES: no bytes, but cog registers
        isRes = true; reg = nextReg; const n = label ? lm[3] : (/RES\s+(\d+)/i.exec(t) || [])[1];
        nextReg += /^\d+$/.test(n || '') ? +n : 1;
      }
      const rest = (label ? t.replace(/^\S+\s*/, '') : t).trim().split(/\s+/)[0] || '';
      const code = !!site && !!rest && !/^(BYTE|WORD|LONG|RES|FILE|ORG|ORGH|ORGF|ALIGNW|ALIGNL|FIT)$/i.test(rest);
      const many = code ? 1 : isRes ? Math.max(1, nextReg - reg) : site ? Math.max(1, (site.end - site.addr) >> 2) : 1;      // (v268, item 2: how many longs the label names)
      if (label && reg >= 0 && reg < 512) out.push({ name: label, reg, code, res: isRes, n: Math.min(many, 0x1F0 - Math.min(reg, 0x1F0)) || 1, nb: !code && !isRes && site && site.end > site.addr ? site.end - site.addr : 0 /* (v269-pre1: the bytes of a line of data - a BYTE label marks its two digits) */ });
    }
    return out;
  }

  // the long at a cog/LUT/hub address as the cog sees it now, where it was loaded from, and the hub copy there
  function codeAt(d, a) {
    const cog = d.cog, win = cog.hubWin, hubL = x => { if (win && x >= win.at && x < win.at + 32 && !((x - win.at) & 3)) return win.longs[(x - win.at) >> 2]; const o = x - d.objBase; return o >= 0 && o + 4 <= d.obj.length ? (d.obj[o] | d.obj[o + 1] << 8 | d.obj[o + 2] << 16 | d.obj[o + 3] << 24) >>> 0 : null; };
    if (a < 0x200 && cog.ctx === 'isr' && cog.live) return { w: cog.live[a] >>> 0, src: -1, orig: null };   // (the interrupt's own code)
    if (a < 0x200) { const src = cog.regSrc[a]; return { w: cog.regs[a] >>> 0, src, orig: src >= 0 ? hubL(src) : null }; }
    if (a < 0x400) { const src = cog.lutSrc[a - 0x200]; return { w: cog.lut[a - 0x200] >>> 0, src, orig: src >= 0 ? hubL(src) : null }; }
    const w = hubL(a); return w === null ? null : { w, src: a, orig: w };
  }
  function regNames(labels) { const m = new Map(); for (const l of labels) { const k = l.hub !== undefined ? l.hub : l.reg; if (!m.has(k)) m.set(k, l.name); } return m; }
  // a row's register operands and their values now: D from bits 17:9, S from bits 8:0 (unless immediate); PTRx
  // expressions give PTRA / PTRB; LOC / CALLD name their register in the encoding; inside the DEBUG interrupt the
  // interrupt's own registers
  const NAMED = { pa: 0x1F6, pb: 0x1F7, ptra: 0x1F8, ptrb: 0x1F9 };
  function operandValues(w, q, cog, names, prevW) {
    const rg = cog.ctx === 'isr' && cog.live ? cog.live : cog.regs, out = [];
    const ops = q.ops.split(/,\s*/), mn = q.mn;
    const show = (r, label) => { const v = rg[r] >>> 0; const nm = (names && names.get && names.get(r)) || Object.keys(NAMED).find(k => NAMED[k] === r) || ''; out.push(`${label}: ${nm ? nm + ' ' : ''}${hexA(r)} = ${hex(v)} (${v | 0})`); };
    ops.forEach((o, i) => {
      if (!o || o.startsWith('#') || /^\\?\$[0-9A-F]{4,}/i.test(o)) return;
      const ptr = /^(?:\+\+|--)?(ptr[ab])/i.exec(o);
      if (ptr) { show(NAMED[ptr[1].toLowerCase()], o); return; }
      if ((mn === 'loc' || mn === 'calld') && i === 0 && NAMED[o.toLowerCase()] !== undefined) { show(NAMED[o.toLowerCase()], 'D'); return; }
      if (i > 1) return;
      const r = i === 0 ? (w >>> 9) & 0x1FF : w & 0x1FF;
      if (i === 1 && ((w >>> 18) & 1) && !/^(loc|calld)$/.test(mn)) return;   // (an immediate S)
      show(r, i === 0 ? 'D' : 'S');
    });
    if (out.length && prevW !== null) {                 // (an ALTx just before changes which register / bits it uses)
      const pd = P2Disasm.disasm(prevW, {}); if (pd && pd.parts && /^alt/.test(pd.parts.mn)) out.push(`(${pd.parts.mn.toUpperCase()} before it changes which register or bits it uses)`);
    }
    return out;
  }
  // does an if_xx condition hold with these flags
  function condMet(cond, cog) {
    const C = !!cog.c, Z = !!cog.z, t = cond.toLowerCase().replace(/^if_/, '');
    const m = { nc_and_nz: !C && !Z, a: !C && !Z, gt: !C && !Z, nc_and_z: !C && Z, nc: !C, ae: !C, ge: !C, c_and_nz: C && !Z, nz: !Z, ne: !Z, c_ne_z: C !== Z, nc_or_nz: !C || !Z, c_and_z: C && Z,
      c_eq_z: C === Z, z: Z, e: Z, nc_or_z: !C || Z, be: C || Z, c: C, b: C, lt: C, c_or_nz: C || !Z, c_or_z: C || Z, le: C || Z, always: true, never: false,
      z_eq_c: C === Z, z_ne_c: C !== Z, nz_and_nc: !C && !Z, z_and_nc: !C && Z, nz_and_c: C && !Z, z_and_c: C && Z, nz_or_nc: !C || !Z, z_or_nc: !C || Z, nz_or_c: C || !Z, z_or_c: C || Z };
    return t in m ? m[t] : true;
  }
  function codeTable(d, names, dataRegs = new Set()) {
    const pc = d.cog.ctx === 'isr' || d.cog.ctx === 'interp' ? d.cog.ipc : d.cog.pc, hubx = pc >= 0x400, stepA = hubx ? 4 : 1;
    let h = `<h4>Code ${hubx ? 'in hub (hub execution)' : pc >= 0x200 ? 'in LUT RAM, as the cog holds it' : 'in cog RAM, as the cog holds it'}</h4><table class="dbg-code">`;
    // which rows ahead the SKIP pattern skips: bit k is the k-th instruction run from here, which is the k-th address
    // until a branch that isn't skipped (a CALL keeps the order: the pattern waits in it and the return lands on the
    // next address); a new pattern (SKIP / SKIPF / EXECF), a REP block's end, a pattern waiting under a CALL or an INT
    // routine end the marking
    // (and behind it, the ones the last step passed over as skipped)
    const sk = d.cog.skip, skipped = new Set(d.cog.passed || []);
    let known = -1; const pcSkipKnown = k => k <= known;
    if (sk && sk.pat && !sk.depth && !sk.held && typeof P2Disasm !== 'undefined') {
      let pat = sk.pat;
      for (let k = 0; k <= 11 && pat; k++) {
        const a = pc + k * stepA, c = codeAt(d, a); if (!c) break;
        const bit = pat & 1; pat >>>= 1; known = k;
        if (bit) { skipped.add(a); continue; }
        const r = P2Disasm.disasm(c.w, { pc: a, names }), q = r.parts, mn = q ? q.mn : '';
        if (q && (q.cond === '_ret_' || /^(jmp|jmprel|ret[ab]?|reti[0-3]|resi[0-3]|[di]j[nz]+f?|djn?[zf]|ijn?z|tjn?[zfsv]|jn?(int|ct[1-3]|se[1-4]|pat|fbw|xmt|xfi|xro|xrl|atn|qmt)|skipf?|execf|rep)$/.test(mn))) break;
        if (sk.repEnd >= 0 && a + stepA === sk.repEnd) break;
      }
    }
    // 12 rows: 3 before the PC, 8 after it - shifted at the ends of cog / LUT RAM and hub so there are always 12 (v145)
    let k0 = -3; if (pc + k0 * stepA < 0) k0 = -Math.floor(pc / stepA); if (!hubx && pc + (k0 + 11) * stepA > 0x3FF) k0 = 0x3FF - 11 - pc;
    for (let k = k0; k <= k0 + 11; k++) {
      const a = pc + k * stepA; if (a < 0 || (!hubx && a >= 0x400)) continue;
      const c = codeAt(d, a), p = codeAt(d, a - stepA);
      if (!c) continue;
      const data = (a < 0x200 || a >= 0x400) && dataRegs.has(a);   // a data label's long: show it as data
      // laid out in the columns of the serial debugger window (P2Disasm.columns, v143)
      const dis = data ? `long    ${hex(c.w)}` : typeof P2Disasm !== 'undefined' ? P2Disasm.columns(P2Disasm.disasm(c.w, { pc: a, prev: p ? p.w : null, names })) : '';
      const mod = !data && c.orig !== null && c.orig !== c.w, skp = skipped.has(a);
      // the row's hint (hover): where it is, the long, what it is now, and what happens to it
      const r = !data && typeof P2Disasm !== 'undefined' ? P2Disasm.disasm(c.w, { pc: a, prev: p ? p.w : null, names }) : null, q = r && r.parts;
      const where = hubx ? `hub ${hexH(a)}` : a >= 0x200 ? `LUT ${hexA(a)} (LUT $${(a - 0x200).toString(16).toUpperCase().padStart(3, '0')})` : `cog register ${hexA(a)}`;
      const tip = [`${where}: ${hex(c.w)}`, data ? 'a data label\'s long' : r ? r.text.replace(/\s+/g, ' ') : ''];
      const fl = d.cog.ctx === 'isr' && d.cog.dbg && d.cog.dbg.isr ? d.cog.dbg.isr : d.cog;   // (inside the interrupt, its own flags)
      // the operands' registers and what they hold now (D is the first operand, S the second; # immediates have none)
      if (q && q.ops) tip.push(...operandValues(c.w, q, d.cog, names, p ? p.w : null));
      if (k === 0) tip.push('the next instruction to run' + (q && q.cond && q.cond !== '_ret_' ? ` - ${q.cond}: ${condMet(q.cond, fl) ? 'its condition holds now, so it runs' : 'its condition fails now, so it does nothing'} (C=${fl.c} Z=${fl.z})` : ''));
      if (q && q.cond === '_ret_') tip.push('_ret_: returns after it (pops the call stack)');
      if (skp) tip.push(k < 0 ? 'skipped: the last step passed over it (its SKIP pattern bit was set)' : `skipped: the ${sk && sk.f ? 'SKIPF / EXECF / XBYTE pattern passes over it - not fetched, no clocks' : 'SKIP pattern passes over it - 2 clocks, doing nothing'}`);
      else if (k >= 0 && sk && sk.pat && !sk.depth && !sk.held && k < 32 && pcSkipKnown(k)) tip.push('runs: its SKIP pattern bit is clear');
      if (mod) tip.push(`modified since it was loaded: the hub copy at ${hex(c.src, 5)} is ${hex(c.orig)} (${P2Disasm.disasm(c.orig, { pc: a, names }).text.replace(/\s+/g, ' ')})`);
      else if (c.src >= 0 && !data) tip.push(`loaded from hub ${hex(c.src, 5)}`);
      h += `<tr class="${k === 0 ? 'cur' : ''}${skp ? ' skip' : ''}" title="${esc(tip.filter(Boolean).join('\n'))}"><td class="h">${k === 0 ? '▶' : ''}</td><td class="h">${hexA(a)}</td><td class="h">${window.spinPanel.packed(c.w)}</td>` +
        `<td class="dis">${esc(dis)}${mod ? ' <span class="mod">modified</span>' : ''}</td></tr>`;
    }
    return h + '</table>';
  }

  // recently changed registers: each stop is diffed against the last one for the same cog (the interrupt's live
  // registers inside the DEBUG interrupt, else the program's), cog registers and LUT, INA / INB left out; the
  // last 12 changes stay listed with how many stops ago they happened. A new cog, a different register set or the
  // clock going backwards starts over. (v146)
  const SPECIAL = { 0x1F0: 'IJMP3', 0x1F1: 'IRET3', 0x1F2: 'IJMP2', 0x1F3: 'IRET2', 0x1F4: 'IJMP1', 0x1F5: 'IRET1', 0x1F6: 'PA', 0x1F7: 'PB',
    0x1F8: 'PTRA', 0x1F9: 'PTRB', 0x1FA: 'DIRA', 0x1FB: 'DIRB', 0x1FC: 'OUTA', 0x1FD: 'OUTB', 0x1FE: 'INA', 0x1FF: 'INB' };
  const RECENT = 12;
  let hist = null;
  function recentChanges(d, rg, set) {
    const cog = d.cog, now = d.clock;
    const fresh = !hist || hist.cog !== cog.id || hist.set !== set || !(now >= hist.clock);
    if (fresh) hist = { cog: cog.id, set, clock: now, stop: 0, regs: rg.slice(), lut: cog.lut.slice(), list: [] };
    else if (now !== hist.clock) {                       // a new stop (the same clock again is just a redraw)
      hist.stop++; hist.clock = now;
      const add = (space, a, v, was) => {
        hist.list = hist.list.filter(e => e.space !== space || e.addr !== a);
        hist.list.unshift({ space, addr: a, was, stop: hist.stop });
      };
      const found = [];
      for (let a = 0; a < 0x1FE; a++) if ((rg[a] >>> 0) !== (hist.regs[a] >>> 0)) found.push(['reg', a, hist.regs[a] >>> 0]);
      for (let a = 0; a < 0x200; a++) if ((cog.lut[a] >>> 0) !== (hist.lut[a] >>> 0)) found.push(['lut', a, hist.lut[a] >>> 0]);
      for (const [sp, a, was] of found.slice(0, RECENT).reverse()) add(sp, a, 0, was);
      hist.more = found.length > RECENT ? found.length : 0;
      hist.list.length = Math.min(hist.list.length, RECENT);
      hist.regs = rg.slice(); hist.lut = cog.lut.slice();
    }
    return hist;
  }
  function recentTable(hs, rg, lut, names) {
    if (!hs.list.length) return '';
    let h = '<h4>Recently changed</h4><table class="dbg-recent">';
    for (const e of hs.list) {
      const v = (e.space === 'reg' ? rg[e.addr] : lut[e.addr]) >>> 0, ago = hs.stop - e.stop;
      const nm = e.space === 'lut' ? `LUT ${hexA(e.addr + 0x200)}` : names.get(e.addr) || SPECIAL[e.addr] || hexA(e.addr);
      const at = e.space === 'lut' ? '' : (names.get(e.addr) || SPECIAL[e.addr] ? ` ${hexA(e.addr)}` : '');
      h += `<tr class="${ago ? 'old' : 'now'}" title="${e.space === 'lut' ? 'LUT' : 'cog register'} ${hexA(e.space === 'lut' ? e.addr + 0x200 : e.addr)}: ${hex(e.was)} -> ${hex(v)}${ago ? ` (${ago} stop${ago > 1 ? 's' : ''} ago)` : ' (this step)'}"><td class="n">${esc(nm)}<span class="h">${at}</span></td><td class="${ago ? '' : 'changed'}">${hex(v)}</td><td class="h">was ${hex(e.was)}</td><td class="h">${ago ? ago + ' ago' : 'this step'}</td></tr>`;
    }
    if (hs.more) h += `<tr class="old"><td colspan="4" class="h">(the last step changed ${hs.more} longs - the first ${RECENT} are listed; the Memory window shows them all)</td></tr>`;
    return h + '</table>';
  }
  function render(el, d, ctx) {
    const cog = d.cog, loc = cog.loc;
    const lines = loc ? (ctx.source(loc.file) || '').split(/\r?\n/) : [];
    const prev = ctx.prev || {}; const keep = { next: {} };
    const pv = { ...prev, next: keep.next };
    // (v260-pre29) the panel's pieces are window.spinPanel's, one set for the three chips; where the cog stands is the badge's to say
    const Q = window.spinPanel, up = cog.up || null, at = up ? up.loc : loc;      // (up: a caller pressed on the call path - src/vp2.js drawPanel: its line, its pointers, its locals, its object's VAR)
    const note = cog.ctx === 'isr' ? `in the DEBUG interrupt, PC ${hexA(cog.ipc)}`
      : cog.ctx === 'interp' ? `in the Spin2 interpreter, PC ${hexA(cog.ipc)}${cog.bc ? `, bytecode ${hex(cog.bc.op, 2)} at ${hexA(cog.bc.addr)}` : ''}` : '';
    let h = Q.cogs(d.cogs.map((c, i) => ({ on: c.on, ...Q.cameBy(d.others, i), tip: `cog ${i}: ${c.on ? (c.loc ? `${c.loc.file} line ${c.loc.line}` : 'running code without source') : 'stopped'}` + Q.cameBy(d.others, i).say })), cog.id, note);
    const lines1 = up ? (ctx.source(at.file) || '').split(/\r?\n/) : lines;
    h += Q.line(at ? (lines1[at.line - 1] || '').replace(/\t/g, '  ').trim() || ' ' : '', at ? `${at.file} line ${at.line}` : '', !!up, cog.on ? '' : `cog ${cog.id} is not running`);
    // (v264: a stop INSIDE the interpreter - a Pause lands there, in waitms - is a Spin stop to its reader unless "Into: interpreter" is ticked: the line,
    // the locals and the VARs, not the interpreter's code. Chip, 27 Dec 2026: "For normal Spin/Spin2 debugging, this is total overload")
    const asSpin = cog.ctx !== 'isr' && (cog.ctx !== 'interp' || !ctx.interp);
    if (loc && loc.kind === 'spin' && asSpin) {
      const f = frameFor(lines1, at.line), db = up ? up.dbase : cog.dbase, vb = up ? up.vbase : cog.vbase, frame = up ? up.frame : cog.frame, V = up ? up.vars : cog.vars;
      // the five a Spin cog has, as the P1's panels list them; on the P2 the stack pointer is PTRA and the bytecode is read through the FIFO (pre13, pre16)
      if (typeof cog.dbase === 'number') h += Q.pointers('p2', cog.id, [['PBASE', up ? up.pbase : cog.pbase], ...(typeof (up ? up.pc : cog.at) === 'number' ? [['bytecode', up ? up.pc : cog.at]] : []), ['VBASE', vb], ['DBASE', db], ['PTRA', cog.regs[0x1F8] >>> 0]].map(([n, v]) => { const a = v & 0xFFFFF, k = 'p:' + cog.id + ':' + n, was = prev[k]; if (!up) keep.next[k] = a; return [n, a, !up && was !== undefined && was !== a]; }));
      const one = (bytes, v, key, base, kind) => { const c = valueOfVar(bytes, v, up ? null : pv, key), many = v.count > 1 || v.unknownCount, addr = typeof base === 'number' && !v.lost ? ((base & 0xFFFFF) + v.off) & 0xFFFFF : undefined;
        return Q.row({ name: v.name, addr, set: addr !== undefined && c.hx ? 'h:' + addr + ':' + v.size : '', cog: cog.id, idx: many ? `[${v.unknownCount ? '' : v.count}]` : '', text: c.text, hx: c.hx, kind, changed: c.changed && !up }); };
      if (f && f.vars.length) h += Q.head('Locals \u00b7', f.method) + '<table>' + f.vars.map(v => one(frame, v, 'f:' + f.method + ':' + v.name, db, v.kind)).join('') + '</table>';
      const vars = varsOf(lines1);
      if (vars.length) h += Q.head('VAR \u00b7', at.file) + '<table>' + vars.filter(v => v.off + v.size * Math.min(v.count, 8) <= V.length).map(v => one(V, v, 'v:' + at.file + ':' + v.name, vb, '')).join('') + '</table>';
    } else if (cog.on) {
      const REGAT = { PTRA: 0x1F8, PTRB: 0x1F9, PA: 0x1F6, PB: 0x1F7 };      // (v261: they can be set from the panel - 'p:cog:register', the simulator's pokeReg; not inside the DEBUG interrupt, whose own they are then)
      const reg = (name, v) => { const s = hex(v); const was = prev[name]; keep.next[name] = s; return Q.regRow(name, s, v, { changed: was !== undefined && was !== s, set: isr ? '' : 'p:' + cog.id + ':' + REGAT[name], reg: REGAT[name], cog: cog.id }); };      // (v261: a register is a value of the panel - it flips, it has its hover and its menu)
      const labs = loc ? labelsFor(lines, loc.file, ctx, cog) : [];
      h += codeTable(d, regNames(labs), new Set(labs.filter(l => !l.code).map(l => l.hub !== undefined ? l.hub : l.reg)));
      // (v269-pre11; Chip, 1 Jan 2027: "The virtual P1/P2 need to be arranged like the Real P1.") THE REAL P1's ORDER AT A PASM STOP: under the code "PASM" - PC and
      // the flags - then the method's variables in registers or the DAT labels, then "Registers" (PTRA, PTRB, PA, PB) and what was lately written, LAST.
      // (It was Registers - PC, C Z and the four - then the lately written, then the labels.)
      h += '<h4>PASM</h4><table>';
      const rpc = cog.ctx === 'isr' || cog.ctx === 'interp' ? cog.ipc : cog.pc;
      h += `<tr><td class="n">PC</td><td class="v">${hexA(rpc)}</td><td class="h">${rpc < 0x200 ? 'cog' : rpc < 0x400 ? 'LUT' : 'hub'}${cog.ctx === 'isr' ? ' · the interrupt\'s (the program\'s is in IRET0, below)' : ''}</td></tr>`;
      // inside the DEBUG interrupt: its own flags and pointer registers (the program's are in IRET0 and its registers)
      const isr = cog.ctx === 'isr' && cog.live && cog.dbg && cog.dbg.isr, rg = isr ? cog.live : cog.regs;
      h += `<tr><td class="n">C Z</td><td class="v">${isr ? cog.dbg.isr.c : cog.c} ${isr ? cog.dbg.isr.z : cog.z}</td><td></td></tr>`;
      h += '</table>';
      const regsH = '<h4>Registers</h4><table>' + reg('PTRA', rg[0x1F8]) + reg('PTRB', rg[0x1F9]) + reg('PA', rg[0x1F6]) + reg('PB', rg[0x1F7]) + '</table>'
        + recentTable(recentChanges(d, rg, isr ? 'isr' : 'prog'), rg, cog.lut, regNames(labs));      // (put after the labels, below)
      // inline PASM inside a method: the method's variables as the registers $1E0+ hold them (not in the interpreter,
      // whose registers those aren't; PR0-PR7 aren't shown - hover a name in the editor for its value. v145)
      const f = loc && asSpin && frameFor(lines, loc.line);
      if (f) {
        const bytes = new Uint8Array(64);
        for (let i = 0; i < 16; i++) { const v = cog.regs[0x1E0 + i] >>> 0; for (let k = 0; k < 4; k++) bytes[i * 4 + k] = (v >>> (8 * k)) & 255; }
        const vs = f.vars.filter(v => v.off + v.size * v.count <= 64);
        if (vs.length) {
          h += Q.head('Locals \u00b7', f.method + ' (in registers)') + '<table>';
          for (const v of vs) { const c = valueOfVar(bytes, v, pv, 'i:' + f.method + ':' + v.name); h += Q.row({ name: v.name, idx: v.count > 1 || v.unknownCount ? `[${v.unknownCount ? '' : v.count}]` : '', text: c.text, hx: c.hx, kind: v.kind, changed: c.changed }); }
          h += '</table>';
        }
      }
      if (loc && !f) {
        const labels = labelsFor(lines, loc.file, ctx, cog);
        if (labels.length) {
          h += '<h4>DAT labels</h4><table>';
          const names = regNames(labels);
          const hubL = a => { const o = a - d.objBase; return o >= 0 && o + 4 <= d.obj.length ? (d.obj[o] | d.obj[o + 1] << 8 | d.obj[o + 2] << 16 | d.obj[o + 3] << 24) >>> 0 : 0; };
          for (const l of labels.slice(0, 200)) {      // (v261: one row for a label on both Virtual chips - Q.labelRow, above)
            if (l.hub !== undefined) { const v = hubL(l.hub), dis = l.code && typeof P2Disasm !== 'undefined' ? P2Disasm.disasm(v, { pc: l.hub, prev: hubL(l.hub - 4), names }).text : ''; h += Q.labelRow({ name: l.name, v, dis, place: 'hub ' + hexA(l.hub), hub: l.hub, n: l.size || 4, cog: cog.id, set: 'h:' + l.hub + ':4' }); continue; }
            const v = cog.regs[l.reg] >>> 0, s = hex(v), key = 'r:' + l.name, was = prev[key]; keep.next[key] = s;
            const dis = l.code && typeof P2Disasm !== 'undefined' ? P2Disasm.disasm(v, { pc: l.reg, prev: l.reg ? cog.regs[l.reg - 1] : null, names }).text : '';
            if (l.n > 1 && !l.code && l.reg < 0x1F0) { const vals = []; for (let q = 0; q < Math.min(l.n, 8); q++) vals.push(cog.regs[l.reg + q] >>> 0); const sm = vals.join(','), km = 'rm:' + l.name, wm = prev[km]; keep.next[km] = sm; h += Q.labelMany({ name: l.name, count: l.n, values: vals, reg: l.reg, cog: cog.id, b0: 0, nb: l.nb, changed: wm !== undefined && wm !== sm }); continue; }
            h += Q.labelRow({ name: l.name, v, dis, place: '@' + hexA(l.reg), reg: l.reg, cog: cog.id, b0: 0, nb: l.nb, changed: was !== undefined && was !== s, set: cog.ctx === 'isr' ? '' : 'p:' + cog.id + ':' + l.reg });
          }
          h += '</table>';
        }
      }
      h += regsH;
    }
    if (cog.dbg && (cog.dbg.enabled || cog.dbg.inDebug)) h += debugSection(cog.dbg, cog.id, ctx);
    { const back = Q.hold(el); el.innerHTML = h; Q.fit(el); back(); }
    el.querySelectorAll('details.dbg-debug').forEach(x => x.addEventListener('toggle', () => { DebugView.debugOpen = x.open; try { localStorage.setItem('spin2.dbgDebugOpen', x.open ? '1' : '0'); } catch (e) {} }));      // (lane 3, comfort I: the section is open or shut tomorrow as it was left)
    Q.chipsWire(el, n => ctx.onSelect(n));
    return keep.next;
  }
  // ── the DEBUG section (v142): the cog's debug registers, as cog.sv has them ──
  // brk_mode (BRK D inside the DEBUG interrupt sets it for after RETI0; entering the interrupt clears it)
  const BRK_BITS = [
    [0, 'MAIN', 'single-step outside the INT1-3 routines'], [1, 'INT1 step', 'single-step inside the INT1 routine'],
    [2, 'INT2 step', 'single-step inside the INT2 routine'], [3, 'INT3 step', 'single-step inside the INT3 routine'],
    [4, 'BRK', 'break on a BRK instruction'], [5, 'INT1 entry', 'break on entering the INT1 routine'],
    [6, 'INT2 entry', 'break on entering the INT2 routine'], [7, 'INT3 entry', 'break on entering the INT3 routine'],
    [8, 'async', 'break on COGBRK from another cog'], [9, 'event', 'break on the event numbered in D[15:12]'],
    [10, 'address', 'break before the instruction at D[31:12]'], [11, 'pins', 'in the interrupt, INA / INB read the pins (not IJMP0 / IRET0)']];
  const SIMULATED = new Set([0, 4, 8, 10, 11]);   // the others are shown, not yet acted on (docs/verilog-vs-simulator.md part 2 row 56)
  const EVENTS = ['INT', 'CT1', 'CT2', 'CT3', 'SE1', 'SE2', 'SE3', 'SE4', 'PAT', 'FBW', 'XMT', 'XFI', 'XRO', 'XRL', 'ATN', 'QMT'];
  const WHY = { coginit: 'COGINIT (the cog\'s start)', brk: 'a BRK instruction', main: 'a MAIN single-step', addr: 'the address breakpoint', async: 'COGBRK from another cog' };
  function debugSection(g, id, ctx) {
    const bits = (v, list) => list.filter(([b]) => (v >>> b) & 1);
    const flag = (v, c, z) => `${hex(v)} <span class="h">C=${c} Z=${z}</span>`;
    const row = (n, v, note = '') => `<tr><td class="n">${n}</td><td>${v}</td><td class="h">${note}</td></tr>`;
    if (DebugView.debugOpen === undefined) { try { DebugView.debugOpen = localStorage.getItem('spin2.dbgDebugOpen') === '1'; } catch (e) { DebugView.debugOpen = false; } }
    const open = g.inDebug || DebugView.debugOpen;
    let h = `<details class="dbg-debug"${open ? ' open' : ''}><summary><h4>DEBUG${g.inDebug ? ' · in the DEBUG interrupt' : ''}</h4></summary><table>`;
    h += row('enabled', g.enabled ? 'yes' : 'no', `cog ${id}'s debug interrupt (HUBSET)` + (g.protect ? ' · hub $FC000-$FFFFF write-protected' : ''));
    if (g.pending) h += row('pending', esc(WHY[g.pending] || g.pending), 'a debug interrupt waits for the next instruction');
    if (g.inDebug) {
      h += row('entered by', esc(WHY[g.why] || g.why || '?') + (g.why === 'async' && g.from >= 0 ? ` (cog ${g.from})` : ''));
      h += row('IRET0 $1FF', hex(g.iret0), `back to ${hexA(g.iret0 & 0xFFFFF)} with C=${g.iret0 >>> 31} Z=${(g.iret0 >>> 30) & 1}`);
      h += row('IJMP0 $1FE', hex(g.ijmp0), 'the interrupt\'s vector');
      const hd = g.held, held = [hd.skip ? `${hd.skipf ? 'SKIPF / EXECF / XBYTE' : 'SKIP'} ${hex(hd.skip)}${hd.depth ? `, CALL depth ${hd.depth}` : ''}` : '', hd.rep ? 'a REP block' : ''].filter(Boolean).join(' · ');
      h += row('held aside', held || 'none', 'the program\'s SKIP / REP state, resumed at RETI0');
      h += row('ISR PC', hexA(g.isr.pc), `C=${g.isr.c} Z=${g.isr.z} · the interrupt's own`);
    }
    // the break condition: inside the interrupt the one its BRK has set, outside the one armed now
    const on = bits(g.brkCond, BRK_BITS);
    h += row(g.inDebug ? 'next break' : 'break armed', hex(g.brkCond), on.length ? on.map(([b, n, t]) => `<span title="${esc(t)}${SIMULATED.has(b) ? '' : ' - shown, not yet simulated'}"${SIMULATED.has(b) ? '' : ' class="dbg-unsim"'}>${n}${b === 10 ? ' ' + hexA((g.brkCond >>> 12) & 0xFFFFF) : b === 9 ? ' ' + EVENTS[(g.brkCond >>> 12) & 15] : ''}</span>`).join(' · ') : 'none');
    if (g.brkCode !== null) h += row('BRK code', hex(g.brkCode, 2), 'the last BRK instruction\'s D[7:0]');
    // GETBRK as the cog would read it now
    const [wcz, wcc, wcz2] = [g.getbrk.wcz, g.getbrk.wc, g.getbrk.wz];
    const v = wcz[0], st = n => ['', '', 'waiting', 'in its routine'][n];
    const wczNote = [v >>> 22 & 1 ? 'converter on' : '', v >>> 21 & 1 ? 'streamer active' : '', v >>> 20 & 1 ? 'WRFAST' : '',
      [1, 2, 3].map(i => { const sel = (v >>> (4 + 4 * i)) & 15, s2 = st((v >>> (2 * i)) & 3); return sel || s2 ? `INT${i} ${sel ? 'on ' + EVENTS[sel] : 'off'}${s2 ? ', ' + s2 : ''}` : ''; }).filter(Boolean).join(', '),
      v & 2 ? 'STALLI' : '', v & 1 ? 'started in hub exec' : '', g.inDebug ? `BRK code ${hex(v >>> 24, 2)}${v >>> 23 & 1 ? ', from COGINIT' : ''}` : ''].filter(Boolean).join(' · ');
    h += row('GETBRK WCZ', flag(...wcz), esc(wczNote));
    const w = wcc[0], evs = EVENTS.filter((_, i) => (w >>> i) & 1);
    h += row('GETBRK WC', flag(...wcc), esc([`CALL depth ${w >>> 28}`, w >>> 27 & 1 ? 'SKIP' : 'SKIPF / EXECF / XBYTE', w >>> 26 & 1 ? 'SETLUTS' : '', w >>> 25 & 1 ? 'XBYTE on the next RET' : '', `XBYTE mode ${hex((w >>> 16) & 0x1FF, 3)}`, evs.length ? 'events ' + evs.join(' ') : 'no events'].filter(Boolean).join(' · ')));
    h += row('GETBRK WZ', flag(...wcz2), wcz2[0] ? 'the SKIP pattern still queued' : 'no pattern queued');
    h += '</table>';
    // registers $000-$00F: the interrupt's own (inside it), the program's as the ROM saved them, and the ISR image
    const regRows = (title, arr, note) => `<h4>${title} <span class="h">${note}</span></h4><table class="dbg-regs16">` +
      [0, 4, 8, 12].map(r => `<tr><td class="n">${hexA(r)}</td>${arr.slice(r, r + 4).map(x => `<td>${window.spinPanel.packed(x)}</td>`).join('')}</tr>`).join('') + '</table>';
    if (g.inDebug) h += regRows('ISR $000-$00F', g.isr.regs, 'the interrupt\'s own registers');
    h += regRows('ROM save buffer', g.save, `hub ${hexH(g.buf)}: the program's $000-$00F while in the interrupt`);
    h += regRows('ISR image', g.image, `hub ${hexH(g.buf + 64)}: loaded into $000-$00F on entry`);
    return h + '</details>';
  }
  // ── hover: the value of a name while stopped ──
  const REGS = { PR0: 0x1D8, PR1: 0x1D9, PR2: 0x1DA, PR3: 0x1DB, PR4: 0x1DC, PR5: 0x1DD, PR6: 0x1DE, PR7: 0x1DF,
    IJMP3: 0x1F0, IRET3: 0x1F1, IJMP2: 0x1F2, IRET2: 0x1F3, IJMP1: 0x1F4, IRET1: 0x1F5,
    PA: 0x1F6, PB: 0x1F7, PTRA: 0x1F8, PTRB: 0x1F9, DIRA: 0x1FA, DIRB: 0x1FB, OUTA: 0x1FC, OUTB: 0x1FD };
  const show = (v, size = 4) => { const n = size === 4 ? v | 0 : v; return [`${n}`, hex(v, size * 2)]; };
  function arrayText(bytes, v) {
    const n = Math.min(v.count, 16), out = [];
    for (let k = 0; k < n; k++) out.push(rd(bytes, v.off + k * v.size, v.size));
    return out.join(', ') + (v.count > n || v.unknownCount ? ', …' : '');
  }
  // (v260-pre7; rogloh, Parallax forum, 22 Dec 2026) a parameter, result or local is in hub memory too - the method's frame at DBASE: where
  // (hubAt), so the Values boxes can write it and the Memory window can go to it, as they do a VAR
  const atHub = (r, dbase, v) => { if (r && typeof dbase === 'number') r.hubAt = (dbase & 0xFFFFF) + v.off; return r; };
  // THE NAMES OF A COG'S MEMORY NOW, for the Memory window: each call's parameters, results and locals at its DBASE (the method the cog is in, then
  // its callers - snap's calls) and the VAR of each object those methods belong to, at its VBASE. [{ addr, size, count, name, kind, of }]
  function names(snap, ctx, cogId) {
    const c = (snap.cogs || []).find(x => x && x.id === cogId), out = []; if (!c || !c.on || !c.loc || c.loc.kind !== 'spin') return out;
    const fr = c.calls && c.calls.length ? c.calls.map(f => ({ file: f.file, line: f.line, db: f.db, vb: f.vb })) : [{ file: c.loc.file, line: c.loc.line, db: c.dbase, vb: c.vbase }], seen = new Set();
    fr[0] = { file: c.loc.file, line: c.loc.line, db: c.dbase, vb: c.vbase };
    fr.forEach((f, depth) => { const lines = (ctx.source(f.file) || '').split(/\r?\n/), F = frameFor(lines, f.line), obj = String(f.file || '').replace(/^.*[\\/]/, '').replace(/\.spin2$/i, '');
      if (F && typeof f.db === 'number') for (const v of F.vars) out.push({ addr: (f.db & 0xFFFFF) + v.off, size: v.size, count: v.count || 1, name: v.name, kind: v.kind, of: F.method + '()', depth, file: f.file, line: f.line });
      if (typeof f.vb === 'number' && !seen.has(f.vb)) { seen.add(f.vb); for (const v of varsOf(lines)) if (!v.lost) out.push({ addr: (f.vb & 0xFFFFF) + v.off, size: v.size, count: v.count || 1, name: v.name, kind: 'VAR', of: obj, depth, file: f.file }); } });
    return out;
  }
  function varInfo(name, bytes, v, where) {
    if (v.count > 1 && v.size === 1) {                   // byte arrays: also as text, up to the first zero
      let t = '', ok = true;
      for (let k = 0; k < Math.min(v.count, 64); k++) { const c = bytes[v.off + k]; if (!c) break; if (c < 32 || c > 126) { ok = false; break; } t += String.fromCharCode(c); }
      if (ok && t.length) return { title: `${name}[] = "${t}"`, detail: [arrayText(bytes, v), `byte array, ${v.count} element${v.count === 1 ? '' : 's'}`], note: where };
    }
    if (v.count > 1 || v.unknownCount) return { title: `${name}[] = ${arrayText(bytes, v)}`, detail: [`${v.type.toLowerCase()} array, ${v.count} element${v.count === 1 ? '' : 's'}${v.unknownCount ? ' (size from a constant)' : ''}`], note: where };
    const val = rd(bytes, v.off, v.size), [d, h] = show(val, v.size);
    return { title: `${name} = ${d}`, detail: [h + (v.size === 4 && val >= 32 && val < 127 ? `  '${String.fromCharCode(val)}'` : '')], note: where };
  }
  // name: the hovered word; hoverLine: its line number (1-based) in file `file`
  function lookup(d, ctx, name, file, hoverLine, labelsOnly) {
    if (!d || !d.cog) return null;
    const cog = d.cog, loc = cog.loc, up = name.toUpperCase();
    const at = `cog ${cog.id} · stopped`;      // (v226: the notes are kept short - the line's arrow says where)
    if (up in REGS) { const [dv, hv] = show(cog.regs[REGS[up]] >>> 0); return { title: `${name} = ${dv}`, detail: [hv], note: at }; }
    if (up === 'INA' || up === 'INB') { const [dv, hv] = show(d.ins[up === 'INA' ? 0 : 1] >>> 0); return { title: `${name} = ${dv}`, detail: [hv], note: at }; }
    if (!loc || loc.file.toLowerCase() !== file.toLowerCase()) return null;     // names only mean something in the stopped object
    const lines = (ctx.source(file) || '').split(/\r?\n/);
    const same = (a, b) => a.toLowerCase() === b.toLowerCase();
    // the stopped method's parameters, results and locals (in registers $1E0+ during inline PASM)
    const f = frameFor(lines, loc.line), hf = frameFor(lines, hoverLine);
    if (labelsOnly && f) return null;
    if (!labelsOnly && f && hf && f.line !== hf.line) {                  // a name in another method: not its running frame
      const v = hf.vars.find(x => same(x.name, name));
      if (v) return { title: name, detail: [`${v.kind} of ${hf.method}()`], note: `not shown: stopped in ${f.method}(), not in ${hf.method}()` };
    }
    if (!labelsOnly && f && hf && f.line === hf.line) {
      const v = f.vars.find(x => same(x.name, name));
      if (v) {
        if (loc.kind === 'pasm') {
          const bytes = new Uint8Array(64);
          for (let i = 0; i < 16; i++) { const r = cog.regs[0x1E0 + i] >>> 0; for (let k = 0; k < 4; k++) bytes[i * 4 + k] = (r >>> (8 * k)) & 255; }
          if (v.off + v.size * v.count <= 64) return varInfo(name, bytes, v, `${v.kind} of ${f.method}(), in a register · ${at}`);
        } else return atHub(varInfo(name, cog.frame, v, `${v.kind} of ${f.method}() · ${at}`), cog.dbase, v);
      }
    }
    if (labelsOnly && loc.kind !== 'pasm') return null;
    if (loc.kind === 'spin') {
      const v = varsOf(lines).find(x => same(x.name, name));
      if (v) return varInfo(name, cog.vars, v, `VAR · ${at}`);
    }
    // DAT names: a cog register for PASM, hub data for Spin2
    if (loc.kind === 'pasm' && !f) {
      const l = labelsFor(lines, file, ctx, cog).find(x => same(x.name, name) && x.hub === undefined);
      if (l) {
        const v = cog.regs[l.reg] >>> 0, [dv, hv] = show(v);
        const all = labelsFor(lines, file, ctx, cog);
        const dis = l.code && typeof P2Disasm !== 'undefined' ? P2Disasm.disasm(v, { pc: l.reg, prev: l.reg ? cog.regs[l.reg - 1] : null, names: regNames(all) }).text.replace(/\s+/g, ' ') : null;
        // the hub long this register was loaded from, if it now holds something else
        const src = cog.regSrc[l.reg], o = src - d.objBase;
        const hubv = src >= 0 && o >= 0 && o + 4 <= d.obj.length ? (d.obj[o] | d.obj[o + 1] << 8 | d.obj[o + 2] << 16 | d.obj[o + 3] << 24) >>> 0 : null;
        // (v227) not for a RES: it has no hub copy - the long its register happened to be loaded from is whatever followed
        // the program's image in hub, and "hub copy at $00BC: -16777214" under a RES was plain wrong
        const hubNote = !l.res && hubv !== null && hubv !== v ? `hub copy at ${hex(src, src > 0xFFFF ? 5 : 4)}: ${l.code && typeof P2Disasm !== 'undefined' ? P2Disasm.disasm(hubv, { pc: l.reg, names: regNames(all) }).text.replace(/\s+/g, ' ') : `${hubv | 0} (${hex(hubv)})`}` : null;
        // where the label was assembled: its cog register and hub address, from the compiler's symbol value
        const li = lines.findIndex((x, i) => new RegExp('^(?:DAT\\s+)?' + name + '\\b', 'i').test(x) && inDat(lines, i));
        const la = li >= 0 ? siteAddr(ctx, file, li + 1) : -1, place = la >= 0 ? placeText(cogRegOf(lines, ctx, file, li, la), 4) : null;
        return dis ? { title: `${name}: ${dis}`, detail: [hv + `  ·  in cog register ${hex(l.reg, 3)}`, place, hubNote], note: at }
          : { title: `${name} = ${dv}`, detail: [hv, `in cog register ${hex(l.reg, 3)}`, place, hubNote], note: at };
      }
    }
    const dat = datHub(lines, file, ctx, name);
    if (dat && d.obj) {
      const off = dat.addr - d.objBase;
      if (off >= 0 && off + dat.size <= d.obj.length) {
        const v = { off, size: dat.size, count: dat.count, type: { 1: 'BYTE', 2: 'WORD', 4: 'LONG' }[dat.size], unknownCount: false };
        const r = varInfo(name, d.obj, v, `DAT in hub at ${hex(dat.addr, dat.addr > 0xFFFF ? 5 : 4)} · ${at}`);
        const li = lines.findIndex((x, i) => i >= 0 && new RegExp('^' + name.replace(/[.$]/g, '\\$&') + '\\b', 'i').test(x) && inDat(lines, i));
        const cr = li >= 0 ? cogRegOf(lines, ctx, file, li, dat.addr) : null;
        if (placeText(cr, dat.size)) r.detail = [...(r.detail || []), placeText(cr, dat.size)];
        if (dat.count === 1) r.detail = [...(r.detail || []), ...cogHolds(d.cog, dat.addr, dat.size, rd(d.obj, off, dat.size))];
        return r;
      }
    }
    return null;
  }
  // a DAT label's hub address and data size, from the line map
  function datHub(lines, file, ctx, name) {
    const m = ctx.lineMap; if (!m) return null;
    const fi = m.files.indexOf(file); if (fi < 0) return null;
    let inDat = false;
    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i] || '';
      if (BLOCK.test(raw)) inDat = /^DAT\b/i.test(raw);
      if (!inDat) continue;
      const mm = /^([.\w]+)\s+(BYTE|WORD|LONG)?\b\s*(.*)$/i.exec(stripComment(raw).replace(/^DAT\s+/i, ''));
      if (!mm || mm[1].toLowerCase() !== name.toLowerCase() || !/^\S/.test(stripComment(raw).replace(/^DAT\s+/i, ''))) continue;
      for (let k = 0; k < m.sites.length; k += 3) if (m.sites[k + 1] === fi && m.sites[k + 2] === i + 1) {
        const size = mm[2] ? SIZE[mm[2].toUpperCase()] : 4;
        let items = 1;
        if (mm[2]) {                                     // count list items; a "string" is one item per character
          items = 0;
          for (const part of mm[3].match(/"[^"]*"|[^,]+/g) || []) { const t = part.trim(); if (!t) continue; items += t.startsWith('"') ? t.length - 2 : 1; }
        }
        return { addr: m.base + m.sites[k], size, count: Math.max(1, items) };
      }
    }
    return null;
  }
  // ── hover on one datum in a DAT data line: its own address, read from memory ──
  // comments blanked out without moving anything, so character positions still line up
  const blank = t => t.replace(/\{\{[\s\S]*?\}\}|\{[^}]*\}/g, m => ' '.repeat(m.length)).replace(/'.*$/, m => ' '.repeat(m.length));
  // inline PASM in a PUB/PRI: the ORG … END lines around line index i, or null
  function inlineRegion(lines, i) {
    let k = i;
    for (; k >= 0; k--) {
      const t = blank(lines[k] || '');
      if (BLOCK.test(lines[k] || '')) return null;
      if (/^\s+END\b/i.test(t) && k < i) return null;
      if (/^\s+ORG(H)?\b/i.test(t)) break;
    }
    if (k < 0 || !/^(PUB|PRI)\b/i.test((() => { for (let j = k; j >= 0; j--) if (BLOCK.test(lines[j] || '')) return lines[j]; return ''; })())) return null;
    let e = k + 1;
    while (e < lines.length && !/^\s+END\b/i.test(blank(lines[e] || '')) && !BLOCK.test(lines[e] || '')) e++;
    return { start: k, end: e };
  }
  // names for disassembling inline PASM: the method's long variables ($1E0 + offset/4) and the region's labels
  function inlineNames(lines, file, ctx, cog, lineIdx) {
    const reg = inlineRegion(lines, lineIdx), names = new Map();
    if (!reg) return null;
    const f = frameFor(lines, lineIdx + 1);
    if (f) for (const v of f.vars) if (!(v.off & 3) && v.off < 64) names.set(0x1E0 + v.off / 4, v.name);
    for (let i = reg.start + 1; i < reg.end; i++) {
      const lm = /^([A-Za-z_]\w*)\b/.exec(blank(lines[i] || ''));
      if (!lm || DIRECTIVES.has(lm[1].toUpperCase())) continue;
      let a = siteAddr(ctx, file, i + 1);
      for (let j = i + 1; a < 0 && j < reg.end; j++) a = siteAddr(ctx, file, j + 1);   // a label on its own line
      const r = a >= 0 && cog && cog.regSrc ? cog.regSrc.indexOf(a) : -1;
      if (r >= 0 && r < 0x200 && !names.has(r)) names.set(r, lm[1]);
    }
    return names;
  }
  // DAT, or the data and code of inline PASM
  const inPasm = (lines, i) => inDat(lines, i) || !!inlineRegion(lines, i);
  function inDat(lines, i) { for (let k = i; k >= 0; k--) if (BLOCK.test(lines[k] || '')) return /^DAT\b/i.test(lines[k]); return false; }
  // the items of a BYTE/WORD/LONG list: [{ s, e, size, count, str, text }] with byte offsets, or null
  function dataItems(raw) {
    const t = blank(raw);
    const head = /^(\s*)(?:DAT\s+)?(?:([.\w]+)\s+)?(BYTE|WORD|LONG)\b/i.exec(t);
    if (!head || (head[2] && /^(BYTE|WORD|LONG)$/i.test(head[2]))) {
      const h2 = /^(\s*)(?:DAT\s+)?(BYTE|WORD|LONG)\b/i.exec(t);
      if (!h2) return null;
      return parseList(t, h2[0].length, SIZE[h2[2].toUpperCase()], null);
    }
    if (head[1].length && head[2]) return null;             // an indented first word isn't a label
    return parseList(t, head[0].length, SIZE[head[3].toUpperCase()], head[2] || null);
  }
  function parseList(t, start, size, label) {
    const items = [];
    let i = start, off = 0;
    while (i < t.length) {
      while (i < t.length && /[\s,]/.test(t[i])) i++;
      if (i >= t.length) break;
      const s0 = i;
      let inQ = false;
      while (i < t.length && (inQ || t[i] !== ',')) { if (t[i] === '"') inQ = !inQ; i++; }
      const text = t.slice(s0, i).trim();
      if (!text) continue;
      let sz = size, body = text;
      const ov = /^(BYTE|WORD|LONG)\s+/i.exec(body);
      if (ov) { sz = SIZE[ov[1].toUpperCase()]; body = body.slice(ov[0].length); }
      if (/^FVARS?\b/i.test(body)) return { label, items, start, stop: true };
      let count = 1;
      const rep = /\[\s*([^\]]*)\]\s*$/.exec(body);
      if (rep) { if (!/^\d+$/.test(rep[1].trim())) { items.push({ s: s0, e: i, size: sz, count: 1, off, text, unknown: true }); return { label, items, start, stop: true }; } count = +rep[1]; body = body.slice(0, rep.index).trim(); }
      const q = /^"([^"]*)"$/.exec(body);
      if (q) {
        const qs = t.indexOf('"', s0);
        items.push({ s: s0, e: i, size: sz, count: q[1].length, off, text, str: q[1], strStart: qs + 1 });
        off += sz * q[1].length;
      } else { items.push({ s: s0, e: i, size: sz, count, off, text: body }); off += sz * count; }
    }
    return { label, items, start };
  }
  function siteAddr(ctx, file, line) {
    const m = ctx.lineMap; if (!m) return -1;
    const fi = m.files.indexOf(file); if (fi < 0) return -1;
    let best = -1;
    for (let k = 0; k < m.sites.length; k += 3) if (m.sites[k + 1] === fi && m.sites[k + 2] === line) { const a = m.base + m.sites[k]; if (best < 0 || a < best) best = a; }
    return best;
  }
  // hovering an instruction: every long its source line assembled to (an AUGS/AUGD and the instruction it
  // extends, for ##), disassembled as the cog that loaded it holds it now, else from hub
  function lineCode(d, ctx, file, line, all) {
    const m = ctx.lineMap; if (!m) return null;
    const fi = m.files.indexOf(file); if (fi < 0) return null;
    const addrs = [];
    for (let k = 0; k < m.sites.length; k += 3) addrs.push(m.base + m.sites[k]);
    const start = siteAddr(ctx, file, line); if (start < 0) return null;
    const end = Math.min(...addrs.filter(a => a > start), start + 16);
    if (end - start < 4 || (end - start) & 3) return null;
    const hubL = a => { const o = a - d.objBase; return o >= 0 && o + 4 <= d.obj.length ? (d.obj[o] | d.obj[o + 1] << 8 | d.obj[o + 2] << 16 | d.obj[o + 3] << 24) >>> 0 : null; };
    const lines = (ctx.source(file) || '').split(/\r?\n/);
    // the cog that loaded this code (into a register or LUT), if any
    let cog = null, base = -1, lut = false;
    for (const c of all || [d.cog]) {
      if (!c || c.on === false || !c.regSrc) continue;
      let r = c.regSrc.indexOf(start);
      if (r >= 0 && r < 0x200) { cog = c; base = r; break; }
      r = c.lutSrc ? c.lutSrc.indexOf(start) : -1;
      if (r >= 0) { cog = c; base = 0x200 + r; lut = true; break; }
    }
    const names = cog ? (inlineNames(lines, file, ctx, cog, line - 1) || regNames(labelsFor(lines, file, ctx, cog))) : null;
    const rows = [];
    let prev = null, last = '', changed = false;
    for (let a = start, k = 0; a < end; a += 4, k++) {
      const h = hubL(a);
      let w = h, where = `hub ${hexH(a)}`;
      if (cog) { const r = base + k; w = r < 0x200 ? cog.regs[r] >>> 0 : cog.lut[r - 0x200] >>> 0; where = `${lut ? 'LUT' : 'reg'} ${hex(r, 3)}`; }
      if (w === null) return null;
      const pc = cog ? base + k : a;
      // each long on its own (an instruction after AUGx shows just its 9-bit field); the title puts them together
      const t = P2Disasm.disasm(w, { pc, prev: null, names }).text.replace(/\s+/g, ' ');
      const mod = h !== null && h !== w;
      changed = changed || mod;
      rows.push(`${where}  ${hex(w)}  ${t}${mod ? `  (modified; hub has ${hex(h)})` : ''}`);
      last = P2Disasm.disasm(w, { pc, prev, names }).text.replace(/\s+/g, ' ');
      prev = w;
    }
    if (typeof P2Disasm === 'undefined') return null;
    return { title: last + (changed ? '   (modified)' : ''), detail: rows, note: (cog ? `as cog ${cog.id} holds it` : 'from hub (no cog has loaded it)') + (rows.length > 1 ? ` · ${rows.length} longs` : '') };
  }
  // under ORG, the cog register a hub address is loaded into: { reg, byte } or null (ORGH data, or unknown)
  function cogRegOf(lines, ctx, file, lineIdx, addr) {
    // from the compiler's own label values: bits 31..20 are the cog address ($FFF = hub data), bits 19..0 the
    // hub offset; the datum is that many bytes past the nearest label at or above it
    const syms = ctx.lineMap && ctx.lineMap.datSymbols && ctx.lineMap.datSymbols[file];
    if (syms) {
      for (let i = lineIdx; i >= 0; i--) {
        const raw = lines[i] || '';
        if (BLOCK.test(raw) && !/^DAT\b/i.test(raw)) break;
        const lm = /^(?:DAT\s+)?([A-Za-z_]\w*)\b/i.exec(blank(raw));
        if (!lm || DIRECTIVES.has(lm[1].toUpperCase()) || (/^DAT\b/i.test(raw) && !/^DAT\s+[A-Za-z_]/i.test(raw))) continue;
        const sym = syms.find(x => x[0] === lm[1].toUpperCase());
        if (!sym) continue;
        const cog = sym[1] >>> 20, la = siteAddr(ctx, file, i + 1);
        if (la < 0) break;
        const off = (sym[1] & 0xFFFFF) + (addr - la);    // the datum's offset in its object's hub image
        if (cog === 0xFFF) return { reg: -1, off, addr };  // hub data
        const total = (sym[1] & 3) + (addr - la);
        const reg = cog + Math.floor(total / 4);
        return reg < 0x400 ? { reg, byte: total & 3, off, addr } : { reg: -1, off, addr };
      }
    }
    let origin = null, start = -1, pending = false, hub = false;
    for (let i = 0; i <= lineIdx; i++) {
      const raw = lines[i] || '';
      if (BLOCK.test(raw) && !/^DAT\b/i.test(raw)) { origin = null; hub = false; continue; }
      const t = blank(raw);
      if (/(^|\s)ORGH\b/i.test(t)) { hub = true; origin = null; continue; }
      const om = /(^|\s)ORG\b\s*([^\s,]*)/i.exec(t);
      if (om && !/(^|\s)ORGF\b/i.test(t)) {
        const v = om[2] || '';
        origin = v === '' ? 0 : /^\$[0-9a-f_]+$/i.test(v) ? parseInt(v.slice(1).replace(/_/g, ''), 16) : /^%[01_]+$/.test(v) ? parseInt(v.slice(1).replace(/_/g, ''), 2) : /^\d+$/.test(v) ? +v : null;
        hub = false; pending = true; start = -1;
      }
      if (pending && !hub && origin !== null) { const a = siteAddr(ctx, file, i + 1); if (a >= 0) { start = a; pending = false; } }
    }
    if (hub || origin === null || start < 0 || addr < start) return null;
    const reg = origin + ((addr - start) >> 2);
    return reg < 0x200 ? { reg, byte: (addr - start) & 3, addr } : null;
  }
  // "cog register $003, byte 2 (under ORG) · from hub $18A2, object offset $0001A" / "hub data · object offset $00028"
  function placeText(cr, size) {
    if (!cr) return null;
    const off = cr.off !== undefined ? `object offset ${hexH(cr.off)}` : '';
    if (cr.reg < 0) return off ? `hub data · ${off}${typeof cr.addr === 'number' ? ' · hub ' + hexH(cr.addr) : ''}` : null;      // (hub $...: where it is - v260-pre33, so a DAT name of a Spin2 program can be gone to and written as a P1's)
    const part = size < 4 ? `, ${size === 1 ? 'byte' : 'word'} ${size === 1 ? cr.byte : cr.byte >> 1}` : '';
    return `cog register ${hex(cr.reg, 3)}${part} (under ORG) · from hub ${hexH(cr.addr)}${off ? ', ' + off : ''}`;
  }
  // what the stopped cog holds for a hub address it loaded (from where its registers came from)
  function cogHolds(cog, addr, size, hubVal, all) {
    const out = [];
    for (const c of all || [cog]) {
      if (!c || !c.regSrc || c.on === false) continue;
      // the register loaded from the long holding addr (inline PASM sits at any byte address in hub)
      let r = -1;
      for (let k = 0; k < 0x200; k++) { const src = c.regSrc[k]; if (src >= 0 && addr >= src && addr + size <= src + 4) { r = k; break; } }
      if (r < 0) continue;
      const sh = (addr - c.regSrc[r]) * 8;
      const cv = size === 4 ? c.regs[r] | 0 : ((c.regs[r] >>> sh) & (size === 1 ? 0xFF : 0xFFFF));
      out.push(`cog ${c.id} holds ${cv} (${hex(cv >>> 0, size * 2)}) in register ${hex(r, 3)}${cv === hubVal ? ', same as hub' : ': differs from hub'}`);
    }
    return out;
  }
  function datumAt(d, ctx, file, line, ch) {
    const lines = (ctx.source(file) || '').split(/\r?\n/), raw = lines[line - 1] || '';
    if (!inPasm(lines, line - 1)) return null;
    const L = dataItems(raw);
    if (!L || ch < L.start) return null;
    const it = L.items.find(x => ch >= x.s && ch < x.e);
    if (!it || it.unknown) return null;
    const base = siteAddr(ctx, file, line);
    if (base < 0) return null;
    let k = 0;                                           // which element: a string's character, else the first
    if (it.str !== undefined) k = Math.max(0, Math.min(it.count - 1, ch - it.strStart));
    const addr = base + it.off + k * it.size;
    const o = addr - d.objBase;
    if (o < 0 || o + it.size > d.obj.length) return null;
    const val = rd(d.obj, o, it.size), u = it.size === 4 ? val >>> 0 : val;
    // name it after the label above (this line's or an earlier one's, across unlabeled continuation lines)
    let name = null;
    for (let i = line - 1; i >= 0; i--) {
      const r = dataItems(lines[i] || '');
      if (!r || !inPasm(lines, i)) break;
      if (r.label) {
        const la = siteAddr(ctx, file, i + 1);
        const baseSize = SIZE[(/\b(BYTE|WORD|LONG)\b/i.exec(blank(lines[i] || '')) || [, 'LONG'])[1].toUpperCase()];
        if (la >= 0) name = it.size === baseSize && (addr - la) % it.size === 0 ? `${r.label}[${(addr - la) / it.size}]` : `@${r.label}+${addr - la}`;
        break;
      }
    }
    const src = it.str !== undefined ? `"${it.str[k]}" (${it.str.charCodeAt(k)})` : it.text;
    const now = it.size === 1 && u >= 32 && u < 127 ? `${u}  '${String.fromCharCode(u)}'` : String(it.size === 4 ? val : u);
    const detail = [hex(u, it.size * 2) + `  ·  ${['', 'byte', 'word', '', 'long'][it.size]} at hub ${hex(addr, addr > 0xFFFF ? 5 : 4)}` + (it.count > 1 && it.str === undefined ? `, first of ${it.count}` : '')];
    const srcVal = it.str !== undefined ? it.str.charCodeAt(k) : (/^-?\d+$/.test(it.text) ? +it.text : /^\$[0-9a-f_]+$/i.test(it.text) ? parseInt(it.text.slice(1).replace(/_/g, ''), 16) : null);
    detail.push(srcVal !== null && srcVal !== (it.size === 4 ? val : u) ? `source says ${src}: changed since loading` : `source: ${src}`);
    // under ORG this datum is (part of) a cog register; if the stopped cog has it loaded, show what it holds
    const cog = d.cog, cr = cogRegOf(lines, ctx, file, line - 1, addr);
    if (placeText(cr, it.size)) detail.push(placeText(cr, it.size));
    detail.push(...cogHolds(cog, addr, it.size, it.size === 4 ? val : u, d.allCogs));
    return { title: `${name || 'datum'} = ${now}`, detail, note: d.note || `cog ${cog.id} · stopped` };
  }
  // ── hover from a whole-chip snapshot (running or stopped) ──
  // snap: { running, hub (all of hub RAM), cogs: [{ id, on, pc, regs, lut, regSrc, lutSrc, loc, pbase, vbase, dbase }],
  //         ins, vbaseOf: { file: [[vbase, samples], …] }, sel (the stopped cog, or -1) }
  function liveLookup(snap, ctx, file, line, ch, word, kind, instr) {
    const hub = snap.hub, same = (a, b) => a && b && a.toLowerCase() === b.toLowerCase();
    const lines = (ctx.source(file) || '').split(/\r?\n/);
    for (const c of snap.cogs) { c.frame = hub.subarray(c.dbase & 0x7FFFF, (c.dbase & 0x7FFFF) + 256); c.vars = hub.subarray(c.vbase & 0x7FFFF, (c.vbase & 0x7FFFF) + 4096); }
    const on = snap.cogs.filter(c => c.on);
    const where = c => c.loc ? `${c.loc.file} line ${c.loc.line}` : 'code without source';
    const noteFor = c => `cog ${c.id}${c.up ? ' · caller' : ''} · ${snap.running ? 'live' : 'stopped'}`;
    const general = snap.running ? 'live' : 'stopped';
    const inFile = c => c.on && c.loc && same(c.loc.file, file);
    // prefer the stopped cog, then a cog running this file's code, then cog 0
    const pick = (test = inFile) => (snap.sel >= 0 && test(snap.cogs[snap.sel]) && snap.cogs[snap.sel]) || on.find(test) || null;
    const d0 = c => ({ cog: c, obj: hub, objBase: 0, ins: snap.ins, allCogs: snap.cogs, note: noteFor(c) });
    // a datum in a DAT list
    if (ch !== undefined) {
      const c = pick() || pick(x => x.on) || snap.cogs[0];
      const r = datumAt({ ...d0(c), note: general }, ctx, file, line, ch);
      if (r) return r;
    }
    // any part of an instruction other than a name with its own value (the mnemonic, a condition, an effect,
    // # / ##, a number): the instruction as simulated memory holds it now
    if (instr && /^(pasmInstr|pasmCond|pasmEffect|pasmImmediate|number)$/.test(kind || '')) {
      const c = pick() || pick(x => x.on) || snap.cogs[0];
      const r = lineCode(d0(c), ctx, file, line, snap.cogs);
      if (r) { r.note = `${r.note} · ${general}`; return r; }
    }
    // (v228-pre10) "pt.x", "pts[1].y", "sg.b.x", "[bp]": a part of a structure, or a pointer's own address
    let acc = [], wantPtr = false; const asked = word;
    if (!/^[A-Za-z_]\w*$/.test(word)) { const po = pathOf(word, lines); if (!po) return null; word = po.base; acc = po.acc; wantPtr = po.wantPtr; }
    const deep = v => !!(v && (v.struct || v.ptr || acc.length || wantPtr));
    // an instruction (or a label starting one): the long(s) its line assembled to
    const codeAfterLabel = () => { const w = (blank(lines[line - 1] || '').replace(/^DAT\b\s*/i, '').replace(/^\S+\s*/, '').split(/\s+/)[0] || '').toUpperCase();
      return !!w && !SIZE[w] && !DIRECTIVES.has(w) && !/^(FVARS?|ALIGN[WL])$/.test(w); };
    if (kind === 'pasmInstr' || (kind === 'label' && /^\S/.test(lines[line - 1] || '') && codeAfterLabel())) {
      const c = pick() || pick(x => x.on) || snap.cogs[0];
      const r = lineCode(d0(c), ctx, file, line, snap.cogs);
      if (r) {
        if (kind !== 'pasmInstr') r.title = `${word}: ${r.title}`;
        r.note = `${r.note} · ${general}`;
        return r;
      }
    }
    // a label in inline PASM (where it's defined, or used): its code, or its data as the cog holds it
    const reg = inlineRegion(lines, line - 1);
    if (reg && (kind === 'label' || kind === 'labelRef')) {
      let li = -1;
      for (let i = reg.start + 1; i < reg.end; i++) if (new RegExp('^' + word + '\\b', 'i').test(lines[i] || '')) { li = i; break; }
      if (li >= 0) {
        const rest = (blank(lines[li]).replace(/^\S+\s*/, '').split(/\s+/)[0] || '').toUpperCase();
        let at = li;                                    // a label alone on its line labels the next line's code
        if (!rest) for (let j = li + 1; j < reg.end; j++) if (siteAddr(ctx, file, j + 1) >= 0) { at = j; break; }
        const c = pick() || pick(x => x.on) || snap.cogs[0];
        if (!SIZE[rest]) {
          const r = lineCode(d0(c), ctx, file, at + 1, snap.cogs);
          if (r) { r.title = `${word}: ${r.title}`; r.note = `${r.note} · ${general}`; return r; }
        } else {
          const a = siteAddr(ctx, file, li + 1), size = SIZE[rest];
          if (a >= 0) {
            const hv = rd(hub, a & 0x7FFFF, size), [dv, hx] = show(size === 4 ? hv : hv >>> 0, size);
            const holds = cogHolds(null, a, size, hv, snap.cogs);
            const cr = cogRegOf(lines, ctx, file, li, a);
            const title = holds.length ? `${word} = ${(/holds (-?\d+)/.exec(holds[0]) || [, dv])[1]}` : `${word} = ${dv}`;
            return { title, detail: [holds.length ? null : hx, cr ? `cog register ${hex(cr.reg, 3)} (inline PASM) · from hub ${hexH(a)}` : `hub ${hexH(a)}`, `hub copy: ${dv} (${hx})`, ...holds].filter(Boolean), note: general };
          }
        }
      }
    }
    const up = word.toUpperCase();
    // hardware registers: the cog running this code
    if (up in REGS || up === 'INA' || up === 'INB') {
      const c = pick() || (snap.sel >= 0 ? snap.cogs[snap.sel] : null) || on[0];
      if (!c) return null;
      const v = up in REGS ? c.regs[REGS[up]] >>> 0 : snap.ins[up === 'INA' ? 0 : 1] >>> 0, [dv, hv] = show(v);
      return { title: `${word} = ${dv}`, detail: [hv], note: noteFor(c) };
    }
    // a method's parameter, result or local: only while some cog is running that method
    const hf = frameFor(lines, line);
    const fv = hf && hf.vars.find(x => same(x.name, word));
    // (v259-pre8) A CALLER'S NAMES: a method that called the one a cog is in (or the call looked at from the call path) has its frame still:
    // the cog as it is in that call - its place, its locals, its object's VAR
    const inCall = (c, test) => { if (!c.on || !c.calls) return null; const w = snap.callPick, L = c.calls, j = w && w.cog === c.id ? L.findIndex(f => f.db === w.db) : -1;
      const k = j >= 0 && test(L[j]) ? j : L.findIndex(test); if (k < 1) return null; const f = L[k];
      return { ...c, loc: { kind: 'spin', file: f.file, line: f.line }, dbase: f.db, vbase: f.vb, up: k, frame: hub.subarray(f.db & 0x7FFFF, (f.db & 0x7FFFF) + 256), vars: hub.subarray(f.vb & 0x7FFFF, (f.vb & 0x7FFFF) + 4096) }; };
    if (fv) {
      const mine = f => same(f.file, file) && (frameFor(lines, f.line) || {}).line === hf.line;
      const runs = on.map(c => { const top = inFile(c) && mine(c.loc), w = snap.callPick; return (top && !(w && w.cog === c.id) ? c : inCall(c, mine)) || (top ? c : null); }).filter(Boolean).sort((a, b) => (a.up ? 1 : 0) - (b.up ? 1 : 0));
      const c = runs.find(x => x.id === snap.sel) || runs[0];
      if (!c) return { title: word, detail: [`${fv.kind} of ${hf.method}()`], note: `no cog is in ${hf.method}() now` };
      const others = runs.length > 1 ? ` · also running on cog${runs.length > 2 ? 's' : ''} ${runs.filter(x => x !== c).map(x => x.id).join(', ')}` : '';
      if (c.loc.kind === 'pasm') {                     // inline PASM: the frame is in registers $1E0+
        const bytes = new Uint8Array(64);
        for (let i = 0; i < 16; i++) { const r = c.regs[0x1E0 + i] >>> 0; for (let k = 0; k < 4; k++) bytes[i * 4 + k] = (r >>> (8 * k)) & 255; }
        if (fv.off + fv.size * fv.count <= 64) return deep(fv) ? deepInfo(hub, asked, bytes, fv, null, acc, wantPtr, `${fv.kind} of ${hf.method}(), in a register · ${noteFor(c)}${others}`) : varInfo(word, bytes, fv, `${fv.kind} of ${hf.method}(), in a register · ${noteFor(c)}${others}`);
        return null;
      }
      if (deep(fv)) return deepInfo(hub, asked, hub, { ...fv, off: (c.dbase & 0x7FFFF) + fv.off }, 0, acc, wantPtr, `${fv.kind} of ${hf.method}() · ${noteFor(c)}${others}`);
      return atHub(varInfo(word, c.frame, fv, `${fv.kind} of ${hf.method}() · ${noteFor(c)}${others}`), c.dbase, fv);
    }
    // VAR: at the VBASE of each instance of this object that has run
    const vv = varsOf(lines).find(x => same(x.name, word));
    if (vv) {
      const seen = new Map();
      for (const c of on) if (inFile(c) && c.loc.kind === 'spin') seen.set(c.vbase >>> 0, 1e9);
      { const k = on.find(c => c.id === snap.sel), u = k && inCall(k, f => same(f.file, file)); if (u && (snap.callPick || !inFile(k))) { seen.clear(); seen.set(u.vbase >>> 0, 1e9); } }      // (the instance the call is in)
      for (const [vb, n] of (snap.vbaseOf[file] || [])) if (!seen.has(vb)) seen.set(vb, n);
      const top = Math.max(0, ...seen.values());
      const inst = [...seen].filter(([, n]) => n >= top * 0.05).map(([vb]) => vb).sort((a, b) => a - b);
      if (!inst.length) return { title: word, detail: ['VAR variable'], note: 'not placed yet: none of this object\'s code has run' };
      if (deep(vv)) return deepInfo(hub, asked, hub, { ...vv, off: (inst[0] & 0x7FFFF) + vv.off }, 0, acc, wantPtr, `VAR at hub ${hexH(inst[0] + vv.off)} · ${general}`);
      const vb = inst[0], r = varInfo(word, hub.subarray(vb & 0x7FFFF, (vb & 0x7FFFF) + 0x10000), vv, `VAR at hub ${hexH(vb + vv.off)}${vv.lost ? ' (uncertain: an earlier array\'s size is unknown)' : ''} · ${general}`);
      if (inst.length > 1) r.detail = [...(r.detail || []), `${inst.length} instances of this object; this is the one with VAR at ${hexH(vb)}. Others: ` +
        inst.slice(1, 5).map(b => `${rd(hub, (b & 0x7FFFF) + vv.off, vv.size)} at ${hexH(b + vv.off)}`).join(', ') + (inst.length > 5 ? ', …' : '')];
      return r;
    }
    // a DAT label: the register of a cog running this file's PASM, else the hub copy
    // (v227) WHICH cog: there may be several running this file's PASM (the HDMI spiral: cog 0 draws, cog 1 is the video
    // driver), and a label is in the registers only of the one that loaded its code. It used to be the first such cog
    // whatever the label - so the video driver's "hsync0 res 1" was looked for in cog 0, which has no such register, and
    // came back with no value (Chip, 29 Nov 2026: "Line 64 should show the hsync0 value"), and its data labels were read
    // from hub instead of from the driver's registers. Now: the stopped cog first, then the cogs that loaded the label's
    // own long (by where their registers came from), then the rest; the first that gives a VALUE is the answer.
    { const dh = datHub(lines, file, ctx, word), holds = c => !!dh && !!c.regSrc && [0, 1, 2, 3].some(b => Array.prototype.indexOf.call(c.regSrc, dh.addr - b) >= 0 && dh.addr - b > 0);
      const cands = on.filter(c => inFile(c) && c.loc.kind === 'pasm').sort((x, y) => (holds(y) - holds(x)) || ((y.id === snap.sel) - (x.id === snap.sel)));
      let first = null;
      for (const pc of cands) {
        const r = lookup({ ...d0(pc), cogs: snap.cogs }, ctx, word, file, line, true);
        if (!r) continue;
        r.note = noteFor(pc);
        if (/ = /.test(r.title || '')) return r;
        first = first || r;
      }
      if (first) return first; }
    const dat = datHub(lines, file, ctx, word);
    if (dat) {
      const off = dat.addr & 0x7FFFF;
      const v = { off, size: dat.size, count: dat.count, type: { 1: 'BYTE', 2: 'WORD', 4: 'LONG' }[dat.size], unknownCount: false };
      const r = varInfo(word, hub, v, `DAT in hub at ${hex(dat.addr, dat.addr > 0xFFFF ? 5 : 4)} · ${general}`);
      const li = lines.findIndex((x, i) => new RegExp('^(?:DAT\\s+)?' + word + '\\b', 'i').test(x) && inDat(lines, i));
      const cr = li >= 0 ? cogRegOf(lines, ctx, file, li, dat.addr) : null;
      if (placeText(cr, dat.size)) r.detail = [...(r.detail || []), placeText(cr, dat.size)];
      if (dat.count === 1) r.detail = [...(r.detail || []), ...cogHolds(null, dat.addr, dat.size, rd(hub, off, dat.size), snap.cogs)];
      return r;
    }
    return null;
  }
  // (v228-pre10) the chain a token at [s, e) of a line stands in - "sg.b.x", "pts[1].y", "mx.arr[2]": -> { start: where its
  // base name begins, end: past a trailing index, chain: its text without spaces, last: nothing more follows by a dot }
  function chainOf(text, s, e) {
    let end = e; const tail = /^(?:\s*\[[^\]\[]*\])+/.exec(text.slice(e)); if (tail) end = e + tail[0].length;
    const head = /([A-Za-z_]\w*(?:\s*\[[^\]\[]*\]|\s*\.\s*\w+)*)$/.exec(text.slice(0, e)); if (!head) return null;
    return { start: head.index, end, chain: text.slice(head.index, end).replace(/\s+/g, ''), last: !/^\s*\./.test(text.slice(end)) };
  }
  return { render, frameFor, varsOf, labelsFor, lookup, datumAt, liveLookup, structsOf, chainOf, names };
})();
