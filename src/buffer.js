// ─────────────────────────────────────────────────────────────────────────────
//  Text buffer with undo/redo.   Positions are {line, ch}.
// ─────────────────────────────────────────────────────────────────────────────

const Pos = {
  cmp: (a, b) => (a.line - b.line) || (a.ch - b.ch),
  eq:  (a, b) => a.line === b.line && a.ch === b.ch,
  min: (a, b) => (Pos.cmp(a, b) <= 0 ? a : b),
  max: (a, b) => (Pos.cmp(a, b) >= 0 ? a : b),
};

class TextBuffer {
  constructor(text = '') {
    this.lines = text.split('\n');
    this.undoStack = [];
    this.redoStack = [];
    this.listeners = [];
    this.version = 0;
    this.savedVersion = 0;
    this._lastGroup = null;
  }

  get text() { return this.lines.join('\n'); }
  get lineCount() { return this.lines.length; }
  get dirty() { return this.version !== this.savedVersion; }
  markSaved() { this.savedVersion = this.version; this._emit(null); }
  onChange(fn) { this.listeners.push(fn); }
  _emit(change) {
    for (const fn of this.listeners) { try { fn(change); } catch (e) { console.error(e); } }
  }

  clip(p) {
    const line = Math.max(0, Math.min(this.lines.length - 1, p.line));
    return { line, ch: Math.max(0, Math.min(this.lines[line].length, p.ch)) };
  }

  getRange(a, b) {
    a = this.clip(a); b = this.clip(b);
    const from = Pos.min(a, b), to = Pos.max(a, b);
    if (from.line === to.line) return this.lines[from.line].slice(from.ch, to.ch);
    const out = [this.lines[from.line].slice(from.ch)];
    for (let l = from.line + 1; l < to.line; l++) out.push(this.lines[l]);
    out.push(this.lines[to.line].slice(0, to.ch));
    return out.join('\n');
  }

  // raw replace — returns the end position of the inserted text
  _replace(from, to, text) {
    const first = this.lines[from.line].slice(0, from.ch);
    const last = this.lines[to.line].slice(to.ch);
    const ins = text.split('\n');
    const newLines = ins.map((s, i) => (i === 0 ? first : '') + s);
    newLines[newLines.length - 1] += last;
    const removedCount = to.line - from.line + 1;
    this.lines.splice(from.line, removedCount, ...newLines);
    const end = { line: from.line + ins.length - 1, ch: (ins.length === 1 ? from.ch : 0) + ins[ins.length - 1].length };
    this.version++;
    this._emit({ fromLine: from.line, removedLines: removedCount, addedLines: newLines.length });
    return end;
  }

  // Edit with undo.  `group` lets consecutive typing merge into one undo step.
  replace(from, to, text, selBefore, group = null) {
    from = this.clip(from); to = this.clip(to);
    if (Pos.cmp(from, to) > 0) [from, to] = [to, from];
    const removed = this.getRange(from, to);
    const end = this._replace(from, to, text);
    const op = { from, removed, inserted: text, end };
    const now = Date.now();
    const last = this.undoStack[this.undoStack.length - 1];
    if (group && last && this._lastGroup === group && now - last.time < 1200 &&
        Pos.eq(last.ops[last.ops.length - 1].end, from) && !/\s/.test(text) === !/\s/.test(last.ops[last.ops.length - 1].inserted)) {
      last.ops.push(op); last.time = now; last.selAfter = { anchor: end, head: end };
    } else {
      this.undoStack.push({ ops: [op], selBefore, selAfter: { anchor: end, head: end }, time: now });
      if (this.undoStack.length > 2000) this.undoStack.shift();
    }
    this._lastGroup = group;
    this.redoStack.length = 0;
    return end;
  }

  // Several edits as one undo step.  edits: [{from, to, text}] in any order.
  replaceMany(edits, selBefore, selAfter) {
    edits = edits.slice().sort((a, b) => Pos.cmp(b.from, a.from));   // bottom-up keeps positions valid
    const ops = [];
    for (const e of edits) {
      const removed = this.getRange(e.from, e.to);
      const end = this._replace(e.from, e.to, e.text);
      ops.push({ from: e.from, removed, inserted: e.text, end });
    }
    this.undoStack.push({ ops, selBefore, selAfter, time: Date.now() });
    this._lastGroup = null;
    this.redoStack.length = 0;
  }

  undo() {
    const step = this.undoStack.pop();
    if (!step) return null;
    for (let i = step.ops.length - 1; i >= 0; i--) {
      const op = step.ops[i];
      op.end = this._endOf(op.from, op.inserted);
      this._replace(op.from, op.end, op.removed);
    }
    this.redoStack.push(step);
    this._lastGroup = null;
    return step.selBefore;
  }

  redo() {
    const step = this.redoStack.pop();
    if (!step) return null;
    for (const op of step.ops) {
      const to = this._endOf(op.from, op.removed);
      op.end = this._replace(op.from, to, op.inserted);
    }
    this.undoStack.push(step);
    this._lastGroup = null;
    return step.selAfter;
  }

  _endOf(from, text) {
    const parts = text.split('\n');
    return { line: from.line + parts.length - 1, ch: (parts.length === 1 ? from.ch : 0) + parts[parts.length - 1].length };
  }

  setText(text) {
    this.lines = text.split('\n');
    this.undoStack = []; this.redoStack = [];
    this.version++; this.savedVersion = this.version;
    this._emit({ fromLine: 0, removedLines: Infinity, addedLines: this.lines.length, reset: true });
  }
}
