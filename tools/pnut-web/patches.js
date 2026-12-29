// What P2 Bench changes in the PNut-TS sources for its browser build (tools/build-pnut.js applies these in
// memory; the PNut-TS tree is not touched). Each entry: the file under src/, the exact text to find (it must be
// there exactly once, or the build stops), and what replaces it. The compiled program is not changed by any of
// these: they only make the compiler tell the page more.
//
//  LINE MAP - for "which source line is this address": every byte the compiler appends to an object image is
//  noted as (offset, file, line) in the image's brkSites list, with kind 'line', which then travels through the
//  distiller and the object tree exactly as the DEBUG break sites do. ComposeRam snapshots the top image's list
//  and works out where the image sits in the download; tools/pnut-web/entry.ts returns it as lineMap.
//  SYMBOLS - compile_final leaves every file's DAT / hub symbols and CON values in globalThis.__pnutDatSyms /
//  __pnutConSyms (entry.ts returns them in lineMap.datSymbols / conSymbols), for hover and the simulator's views.
//  PATHS - the Context looks for lib/ and ext/ beside the script (__dirname): '/' in the browser build.
const lineHook = `
    // P2 Bench: note (offset, file, line) of every byte this resolver appends to its image
    (globalThis as any).__pnutLine = (image: any, offset: number) => {
      if (image !== this.objImage) return;
      const el = this.currElement;
      if (!el) return;
      // inside a Spin2 statement the statement's own line counts, not the line of the element being read
      const st = (this as any).__stmt;
      const useSt = st && !this.inlineModeForGetConstant;
      const file = useSt ? st[0] : el.fileId;
      const line = useSt ? st[1] : el.sourceLineNumber;
      const last = image.__lastLine;
      if (last && last.f === file && last.l === line && last.off === offset - 1) {
        last.off = offset;
        return;
      }
      image.__lastLine = { f: file, l: line, off: offset };
      image.addBrkSite({ offset, kind: 'line', origIndex: -1, file, line });
    };
    // P2 Bench (v259-pre4, Solve): note a piece of an expression - the bytes from off0 to here leave ONE value on the
    // stack, and are the text from element idx0 to the last element read. what: 0 a constant, 1 a term, 2 a unary
    // operation, 3 a binary one, 4 parentheses, 5 a ternary. op: a binary operation's operator.
    (this as any).__expr = (idx0: number, off0: number, what: number, op?: SpinElement) => {
      if ((globalThis as any).__pnutLine === undefined || this.objImage.offset <= off0) return;
      const a = this.spinElements[idx0];
      const b = this.spinElements[Math.max(idx0, this.nextElementIndex - 1)];
      if (!a || !b || a.fileId !== b.fileId) return;
      this.objImage.addBrkSite({
        offset: off0,
        kind: 'expr',
        origIndex: -1,
        file: a.fileId,
        line: a.sourceLineNumber,
        x: [this.objImage.offset - off0, a.sourceCharacterOffset, b.sourceLineNumber, b.sourceCharacterOffset, op && op.sourceLineNumber === a.sourceLineNumber ? op.sourceCharacterOffset : -1, what]
      });
    };
`;

module.exports = [
  {
    name: 'line map: a brkSite may be a source line',
    file: 'classes/objectImage.ts',
    find: `  kind: 'spin' | 'pasm';
  origIndex: number;
}`,
    replace: `  kind: 'spin' | 'pasm' | 'line' | 'expr';
  origIndex: number;
  file?: number;
  line?: number;
  x?: number[];
}`
  },
  {
    name: 'line map: every appended byte is reported',
    file: 'classes/objectImage.ts',
    find: `    this._objImageByteAr[this._objOffset++] = byteValue & 0xff;
    this.updateMax();`,
    replace: `    this._objImageByteAr[this._objOffset++] = byteValue & 0xff;
    if ((globalThis as any).__pnutLine) (globalThis as any).__pnutLine(this, this._objOffset - 1);
    this.updateMax();`
  },
  {
    name: 'line map: hook set in compile1',
    file: 'classes/spinResolver.ts',
    find: `    this.overrideSymbolTable = overrideSymbolTable;
    const filename: string = this.srcFile === undefined ? '?unk?' : this.srcFile.fileName;`,
    replace: lineHook + `    this.overrideSymbolTable = overrideSymbolTable;
    const filename: string = this.srcFile === undefined ? '?unk?' : this.srcFile.fileName;`
  },
  {
    name: 'line map: hook set in compile2',
    file: 'classes/spinResolver.ts',
    find: `  public compile2(isTopLevel: boolean) {
`,
    replace: `  public compile2(isTopLevel: boolean) {
` + lineHook
  },
  {
    name: 'line map: the statement being compiled',
    file: 'classes/spinResolver.ts',
    find: `      if (this.currElement.type == eElementType.type_if) {
        // 'if' block?
        this.cb_if();
      } else if (this.currElement.type == eElementType.type_ifnot) {
        // 'ifnot' block?
        this.cb_if();
      } else if (this.currElement.type == eElementType.type_case) {
        // 'case' block?
        this.cb_case();
      } else if (this.currElement.type == eElementType.type_case_fast) {
        // 'case_fast' block?
        this.cb_case_fast();
      } else if (this.currElement.type == eElementType.type_repeat) {
        // 'repeat' block?
        this.cb_repeat();
      } else {
        // no flow control structures, compile instruction
        this.compileInstruction();
        this.getEndOfLine();
      }
`,
    replace: `      const stmtBefore = (this as any).__stmt; // P2 Bench: line map
      (this as any).__stmt = [this.currElement.fileId, this.currElement.sourceLineNumber];
      if (this.currElement.type == eElementType.type_if) {
        // 'if' block?
        this.cb_if();
      } else if (this.currElement.type == eElementType.type_ifnot) {
        // 'ifnot' block?
        this.cb_if();
      } else if (this.currElement.type == eElementType.type_case) {
        // 'case' block?
        this.cb_case();
      } else if (this.currElement.type == eElementType.type_case_fast) {
        // 'case_fast' block?
        this.cb_case_fast();
      } else if (this.currElement.type == eElementType.type_repeat) {
        // 'repeat' block?
        this.cb_repeat();
      } else {
        // no flow control structures, compile instruction
        this.compileInstruction();
        this.getEndOfLine();
      }
      (this as any).__stmt = stmtBefore;
`
  },
  {
    // v1.55.12 replays a block it has already compiled (optimizeBlock's memo) instead of compiling it again.
    // The replayed bytes must not be noted against whatever element is current: the block's own line sites,
    // kept with it, come back right after. Then the run of the last line goes on from the block's end.
    name: 'line map: a replayed block brings its own line sites',
    file: 'classes/spinResolver.ts',
    find: `    for (const byteValue of entry.bytes) {
      this.objImage.appendByte(byteValue);
    }
    for (const site of entry.brkSites) {
      this.objImage.addBrkSite({ ...site });
    }`,
    replace: `    const lineHookWas = (globalThis as any).__pnutLine;
    const replayStart = this.objImage.offset;
    (globalThis as any).__pnutLine = undefined;
    for (const byteValue of entry.bytes) {
      this.objImage.appendByte(byteValue);
    }
    (globalThis as any).__pnutLine = lineHookWas;
    let lastLineSite: BrkSite | undefined = undefined;
    for (const site of entry.brkSites) {
      this.objImage.addBrkSite({ ...site });
      if (site.kind === 'line') lastLineSite = site;
    }
    const replayImage: any = this.objImage;
    if (lastLineSite !== undefined) {
      replayImage.__lastLine = { f: lastLineSite.file, l: lastLineSite.line, off: this.objImage.offset - 1 };
    } else if (replayImage.__lastLine && replayImage.__lastLine.off === replayStart - 1) {
      replayImage.__lastLine.off = this.objImage.offset - 1;
    }`,
    since: '1.55.12'
  },
  {
    // (v259-pre4) SOLVE: which bytes work out which piece of an expression's text (this.__expr, set with the line hook)
    name: 'expressions: a constant one',
    file: 'classes/spinResolver.ts',
    find: `    const tryExpressionResult = this.trySpin2ConExpression(); // XYZZY BUG HERE
    if (tryExpressionResult.isResolved) {
      this.compileConstant(tryExpressionResult.value);
    } else {`,
    replace: `    const exprIdx = this.nextElementIndex;
    const exprOff = this.objImage.offset;
    const tryExpressionResult = this.trySpin2ConExpression(); // XYZZY BUG HERE
    if (tryExpressionResult.isResolved) {
      this.compileConstant(tryExpressionResult.value);
      (this as any).__expr?.(exprIdx, exprOff, 0);
    } else {`
  },
  {
    name: 'expressions: where a sub-expression begins',
    file: 'classes/spinResolver.ts',
    find: `    let currPrecedence: number = entryPrecedence; // PNut [dl] register
`,
    replace: `    let currPrecedence: number = entryPrecedence; // PNut [dl] register
    const exprIdx = this.nextElementIndex;
    const exprOff = this.objImage.offset;
`
  },
  {
    name: 'expressions: a unary operation, parentheses, a term',
    file: 'classes/spinResolver.ts',
    find: `          this.compileSubExpression(savedElement.precedence);
          this.enterExpOp(savedElement);
        }
      } else if (this.currElement.type == eElementType.type_left) {
        // have left parem
        this.compileSubExpression(this.lowestPrecedence);
        this.getRightParen();
      } else {
        this.compileTerm();
      }`,
    replace: `          this.compileSubExpression(savedElement.precedence);
          this.enterExpOp(savedElement);
        }
        (this as any).__expr?.(exprIdx, exprOff, 2);
      } else if (this.currElement.type == eElementType.type_left) {
        // have left parem
        this.compileSubExpression(this.lowestPrecedence);
        this.getRightParen();
        (this as any).__expr?.(exprIdx, exprOff, 4);
      } else {
        this.compileTerm();
        (this as any).__expr?.(exprIdx, exprOff, 1);
      }`
  },
  {
    name: 'expressions: a ternary',
    file: 'classes/spinResolver.ts',
    find: `            this.objImage.appendByte(eByteCode.bc_ternary);
`,
    replace: `            this.objImage.appendByte(eByteCode.bc_ternary);
            (this as any).__expr?.(exprIdx, exprOff, 5, savedElement);
`
  },
  {
    name: 'expressions: a binary operation',
    file: 'classes/spinResolver.ts',
    find: `          // have binary and time to resolve it (prec. match)
          this.compileSubExpression(currPrecedence);
          this.enterExpOp(savedElement);
`,
    replace: `          // have binary and time to resolve it (prec. match)
          this.compileSubExpression(currPrecedence);
          this.enterExpOp(savedElement);
          (this as any).__expr?.(exprIdx, exprOff, 3, savedElement);
`
  },
  {
    name: 'symbols: DAT / hub symbols and CON values of each file',
    file: 'classes/spinResolver.ts',
    find: `  private compile_final() {
`,
    replace: `  private compile_final() {
    // P2 Bench: this file's symbols, for the page
    try {
      const g: any = globalThis;
      const doc = this.srcFile;
      if (doc && g.__pnutDatSyms) {
        const dat: any[] = [];
        const fileName = doc.fileName.split('/').pop() as string;
        for (const sym of this.userSymbolTable) {
          const type: string = eElementType[sym.type] || '';
          const name = String(sym.name).split('_$_')[0].replace(/[\\x00-\\x20]+$/, '');
          if (/^type_(dat|hub)_/.test(type)) {
            dat.push([name, Number(sym.value) >>> 0, type.replace('type_', '')]);
          } else if ((type === 'type_con_int' || type === 'type_con_float') && g.__pnutConSyms) {
            (g.__pnutConSyms[fileName] ||= []).push([name, Number(BigInt.asUintN(32, BigInt(sym.value))), type === 'type_con_float' ? 'float' : 'int']);
          }
        }
        g.__pnutDatSyms[fileName] = dat;
      }
    } catch (e) {
      (globalThis as any).__pnutDatErr = String(e);
    }
`
  },
  {
    name: 'line map: snapshot of the top image before the interpreter goes in front',
    file: 'classes/spin2Parser.ts',
    find: `  public ComposeRam() {
`,
    replace: `  public ComposeRam() {
    // P2 Bench: the line sites of the finished image; base is set below
    (globalThis as any).__pnutLineSnap = { sites: this.objImage.brkSites.filter((s) => s.kind === 'line' || s.kind === 'expr'), base: 0 };
`
  },
  {
    name: 'line map: where the image sits in the download',
    file: 'classes/spin2Parser.ts',
    find: `      throw new Error(\`Internal error: hub load base: image placed at \${placedBase} but hubLoadBase() reports \${this.hubLoadBase()}\`);
    }
`,
    replace: `      throw new Error(\`Internal error: hub load base: image placed at \${placedBase} but hubLoadBase() reports \${this.hubLoadBase()}\`);
    }
    // P2 Bench: site offset + base = offset in the binary (a Spin2 image has its 8-byte header taken off;
    // with DEBUG the debugger and its data are loaded elsewhere and are not in front of the program)
    (globalThis as any).__pnutLineSnap.base =
      placedBase -
      (isPasmMode ? 0 : 8) -
      (isDebugMode ? this.externalFiles.spinDebuggerLength + this.spinResolver.debugData.length : 0) -
      clockSetterBytes;
`
  },
  {
    name: 'line map: line sites travel up the object tree without DEBUG too (cache payload)',
    file: 'classes/compiler.ts',
    find: `const childBrkSites = this.context.compileOptions.enableDebug ? this.objImage.brkSites : [];`,
    replace: `const childBrkSites = this.context.compileOptions.enableDebug ? this.objImage.brkSites : this.objImage.brkSites.filter((s) => s.kind === 'line' || s.kind === 'expr');`
  },
  {
    name: 'line map: line sites travel up the object tree without DEBUG too',
    file: 'classes/compiler.ts',
    find: `this.childImages.recordBrkSitesForFile(this.objectFileCount, this.context.compileOptions.enableDebug ? this.objImage.brkSites : []);`,
    replace: `this.childImages.recordBrkSitesForFile(
              this.objectFileCount,
              this.context.compileOptions.enableDebug ? this.objImage.brkSites : this.objImage.brkSites.filter((s) => s.kind === 'line' || s.kind === 'expr')
            );`
  },
  {
    // (v245) what a system of chips gives each chip: _CHIP_ID=7. Stock: an outside symbol is only defined (1, and
    // not usable as a number in code). With NAME=value it is as  #define NAME value  in the file: a constant in code.
    name: 'symbols from outside: NAME=value is as #define NAME value',
    file: 'classes/spinDocument.ts',
    find: `          const newSymbolName = cliDefinedSymbols[index];
          this.defineSymbol(newSymbolName, 1, eTextSub.SA_NUMBER_NO);`,
    replace: `          let newSymbolName = cliDefinedSymbols[index];
          const eqAt = newSymbolName.indexOf('=');
          if (eqAt > 0) {
            this.defineSymbol(newSymbolName.substring(0, eqAt), newSymbolName.substring(eqAt + 1), eTextSub.SA_TEXT_YES);
            newSymbolName = newSymbolName.substring(0, eqAt);
          } else this.defineSymbol(newSymbolName, 1, eTextSub.SA_NUMBER_NO);`
  },
  {
    name: 'paths: lib/ and ext/ are at the root of the browser file system',
    file: 'utils/context.ts',
    find: `    let possiblePath = path.join(__dirname, '../lib');`,
    replace: `    const __dirname = '/';
    let possiblePath = path.join(__dirname, '../lib');`
  }
];
