// v217: three things in the Styles panel (Chip, 25 Nov 2026). Called from run.js; also alone.
//  1 GLASS: four effects in every group's Effects list - Glass gloss, Glass rim, Glass glint (with Drift), Glass tint -
//    drawn over the word's box after the word.
//  2 The six section keywords CON VAR OBJ PUB PRI DAT keep their own colours, background, fade and shimmer, and share
//    one weight, slant and set of effects: only the setting that moved is carried to the other five.
//  3 Comments and Doc comments have a Section selector: colours, fade and shimmer per kind of section; weight, slant
//    and effects once for all sections. An untouched section keeps the general comment look.
const path = require('path');
module.exports = async function styleGlassChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2styles);
  const r = await pg.evaluate(async () => {
    const S = spin2styles, ed = S.ed, o = {}, wait = ms => new Promise(r => setTimeout(r, ms)), G = S.current.groups;
    PropellerBench.open('glass.spin2', "CON  'con note\n  x = 1\n\nPUB go()  'pub note\n  repeat   'again\n\nDAT  'dat note\n  long 0\n", { replace: true }); await wait(200);
    const fieldOf = (box, name) => [...box.querySelectorAll('.sp-field')].find(f => f.querySelector('label').textContent === name);
    const effOf = (box, name) => [...box.querySelectorAll('.sp-effect')].find(e => e.querySelector('.sp-check').textContent.trim().startsWith(name));
    const fire = (el, v, ev) => { if (el.type === 'checkbox') el.checked = v; else el.value = v; el.dispatchEvent(new Event(ev || (el.type === 'checkbox' ? 'change' : 'input'))); };
    // 1 glass
    let box = S._controls(S.byId.k_flow);
    o.names = ['Glass gloss', 'Glass rim', 'Glass glint', 'Glass tint'].map(n => !!effOf(box, n));
    o.off0 = !ed.theme.styles[S.byId.k_flow.keys[0]].glass;
    for (const n of ['Glass gloss', 'Glass rim', 'Glass glint', 'Glass tint']) fire(effOf(box, n).querySelector('input[type=checkbox]'), true);
    const drift = fieldOf(effOf(box, 'Glass glint'), 'Drift').querySelector('input'); fire(drift, 2);
    o.glass = JSON.parse(JSON.stringify(ed.theme.styles[S.byId.k_flow.keys[0]].glass || null));
    const cv = ed.canvas || document.querySelector('canvas'), snap = () => { const d = cv.getContext('2d').getImageData(0, 0, cv.width, Math.min(cv.height, 300)).data; let h = 0; for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]) | 0; return h; };
    ed.requestDraw(); await wait(200); const withGlass = snap();
    for (const n of ['Glass gloss', 'Glass rim', 'Glass glint', 'Glass tint']) fire(effOf(box, n).querySelector('input[type=checkbox]'), false);
    ed.requestDraw(); await wait(200); o.drawn = withGlass !== snap(); o.off1 = !ed.theme.styles[S.byId.k_flow.keys[0]].glass;
    // 2 section keywords
    box = S._controls(S.byId.sec_pub);
    o.heading = [...box.querySelectorAll('.sp-sub')].map(x => x.textContent);
    const b4 = { w: G.sec_dat.weight, glowC: G.sec_dat.glow.color, glowOn: G.sec_dat.glow.on, cols: G.sec_dat.colors.join(), dir: G.sec_dat.dir, sh: G.sec_dat.shimmer };
    fire(fieldOf(box, 'Weight').querySelector('input'), 300); fire(fieldOf(box, 'Slant').querySelector('input'), 7);
    fire(effOf(box, 'Glow').querySelector('input[type=checkbox]'), !b4.glowOn);
    fire(box.querySelector('.sp-stops input'), '#123456');
    o.sec = { b4, w: SECTIONS_W(), slant: ['sec_con', 'sec_var', 'sec_obj', 'sec_pub', 'sec_pri', 'sec_dat'].map(i => G[i].slant), glow: ['sec_con', 'sec_dat'].map(i => G[i].glow.on), glowC: G.sec_dat.glow.color, cols: G.sec_dat.colors.join(), pub0: G.sec_pub.colors[0],
      themeW: ed.theme.styles[S.byId.sec_dat.keys[0]].weight };
    function SECTIONS_W() { return ['sec_con', 'sec_var', 'sec_obj', 'sec_pub', 'sec_pri', 'sec_dat'].map(i => G[i].weight); }
    // 3 comments section by section
    const kinds = () => ed.lex.map(e => e.tokens.filter(t => t.sec).map(t => ed.kindOf(t)).join()).filter(Boolean);
    o.kinds0 = kinds();
    S.cmtSec = 'pub'; box = S._controls(S.byId.t_cmt);
    o.seg = box.querySelector('.sp-seg').textContent; o.segOn = box.querySelector('.sp-seg .on').textContent;
    fire(box.querySelector('.sp-stops input'), '#ff00ff'); fire(fieldOf(box, 'Weight').querySelector('input'), 700);
    const st = ed.theme.styles, f0 = x => [].concat(x.fill)[0];
    o.cm = { kinds: kinds(), pub: [f0(st.comment_pub), st.comment_pub.weight], base: [f0(st.comment), st.comment.weight], con: !!st.comment_con, doc: !!st.docComment_pub, swatch: S._swatchCss('t_cmt').includes('#ff00ff') };
    S.cmtSec = 'dat'; o.swatchDat = S._swatchCss('t_cmt').includes('#ff00ff');
    S.resetGroup('t_cmt'); o.reset = { pub: !!ed.theme.styles.comment_pub, kinds: kinds() };
    return o; });
  check('Styles: every group\'s Effects list has four glass effects - Glass gloss, Glass rim, Glass glint (with a Drift slider) and Glass tint - off to begin with; turned on they reach the editor as the style\'s glass and change what is drawn, and turned off they are gone',
    r.names.every(Boolean) && r.off0 && r.glass && r.glass.gloss && r.glass.rim && r.glass.glint && r.glass.glint.drift === 2 && r.glass.tint && /^#/.test(r.glass.tint.color) && r.drawn && r.off1 && !errs.length, { r: { names: r.names, off0: r.off0, glass: r.glass, drawn: r.drawn, off1: r.off1 }, errs });
  const s = r.sec;
  check('Styles: the six section keywords share one weight, slant and set of effects (under "All section keywords") - a change in PUB reaches CON ... DAT, each keeping the colour of its own glow - while colours stay each keyword\'s own',
    r.heading.includes('All section keywords') && s.w.every(w => w === 300) && s.slant.every(x => x === 7) && s.glow[0] === !s.b4.glowOn && s.glow[1] === !s.b4.glowOn && s.glowC === s.b4.glowC && s.cols === s.b4.cols && s.pub0 === '#123456' && s.themeW === 300, { heading: r.heading, s });
  const c = r.cm;
  check('Styles: Comments has a Section selector CON VAR OBJ PUB PRI DAT - colours set with PUB chosen colour only the comments in PUB sections (the others keep the general look), weight is for every section, the row\'s swatch shows the section being edited, and Reset takes the section colours away',
    r.seg === 'CONVAROBJPUBPRIDAT' && r.segOn === 'PUB' && r.kinds0.every(k => k === 'comment') && c.kinds.join() === 'comment,comment_pub,comment_pub,comment' && c.pub[0] === '#ff00ff' && c.pub[1] === 700 && c.base[0] !== '#ff00ff' && c.base[1] === 700 && !c.con && !c.doc && c.swatch && !r.swatchDat && !r.reset.pub && r.reset.kinds.every(k => k === 'comment'), { seg: r.seg, on: r.segOn, k0: r.kinds0, c, sd: r.swatchDat, reset: r.reset });
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1200, height: 800 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name.slice(0, 110) + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 3000))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
