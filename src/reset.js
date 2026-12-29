// ─────────────────────────────────────────────────────────────
//  RESET PROPELLER BENCH (v238). A user, 5 Dec 2026: "Messing with various options I have several times gotten Propeller
//  Bench into a state where it can't seem to do anything useful, and the only way I have found to get it working again is
//  to clear my browser of anything done in the last few hours (cached data, cookies etc). This seems a little drastic. Is
//  there a simpler way to clear all Propeller Bench user settings back to default values?"
//  TWO WAYS:
//    File > Reset Propeller Bench…   asks which: SETTINGS (everything the page remembers of how it was set - windows and
//                                    their places, the board's chips and pulls, the Scope, the look, AI Access) or
//                                    SETTINGS AND STORED CHIPS (also what the virtual SD card, flash and EEPROM hold).
//    ?reset in the page's address    the first of those BEFORE the page starts, for a page too stuck to reach the menu
//                                    (this file is the first script: nothing has read a setting yet).
//  KEPT ALWAYS: the open files (spin2.tabs), the notes left for the makers (spin2.aiNotes). (Until v237 the Assistant's API key too: v238 has no pane and no key.)
//  The page's storage is shared by every file:// page of the browser, so only the Bench's own keys are touched.
// ─────────────────────────────────────────────────────────────
const BenchReset = (() => {
  const KEEP = new Set(['spin2.tabs', 'spin2.aiNotes']);
  const mine = k => /^(spin2\.|p2-bench\.)/.test(k) && !KEEP.has(k);
  function settings() { let n = 0; try { const ks = []; for (let i = 0; i < localStorage.length; i++) ks.push(localStorage.key(i)); for (const k of ks) if (mine(k)) { localStorage.removeItem(k); n++; } } catch (e) {} return n; }
  const dropDb = name => new Promise(res => { try { const q = indexedDB.deleteDatabase(name); q.onsuccess = q.onerror = q.onblocked = () => res(); } catch (e) { res(); } setTimeout(res, 1500); });
  async function run(chips) { const n = settings(); await dropDb('spin2-places'); if (chips) await dropDb('p2bench-chips'); return n; }
  // ?reset: now, before anything reads a setting; then the address without it
  try { const u = new URL(location.href); if (u.searchParams.has('reset')) { const n = settings(); try { indexedDB.deleteDatabase('spin2-places'); } catch (e) {}
    u.searchParams.delete('reset'); try { history.replaceState(null, '', u.pathname + (u.search || '') + u.hash); } catch (e) {} window.__benchWasReset = n; } } catch (e) {}
  // (v261, the comfort audit, lane 6; the interface audit's finding 12) THE BOX IS THE APP'S OWN (src/app.js uiFrame, as every question
  // and Comment): the same frame, Esc and a press outside leave it, Tab stays in it, the keyboard goes back where it was. It opens
  // with the keyboard on Cancel: what cannot be taken back is not a slip of Enter away (STYLE-GUIDE 11 H).
  function ask() {
    if (document.querySelector('.ui-reset') || !window.benchFrame) return;
    const f = window.benchFrame({ cls: 'ui-reset', html: '<div class="ui-ask-title">Reset Propeller Bench</div><div class="ui-ask-text">Puts the Bench back as it first was. Your open files stay as they are.</div><div class="rs-choices">'
      + '<button data-k="settings" title="Forget how the Bench was set and load the page again. The open files and what the virtual SD card, flash and EEPROM hold are kept. This cannot be taken back."><b>Reset the settings</b><small>Windows and their places, the tools list, the board\'s chips and boot pulls, the Scope and decoders, the look, AI Access. The virtual SD card, flash and EEPROM keep what they hold.</small></button>'
      + '<button data-k="all" title="Forget how the Bench was set, empty the virtual SD card, flash and EEPROM, and load the page again. The open files are kept. This cannot be taken back."><b>Reset the settings and the stored chips</b><small>The same, and the virtual SD card, the flash and the EEPROM are emptied as well.</small></button>'
      + '</div><div class="ui-ask-btns"><button data-k="no" title="Leave everything as it is (Esc)">Cancel</button></div>' });
    f.box.addEventListener('click', async e => { const b = e.target.closest('button'); if (!b) return; const k = b.dataset.k; if (k === 'no') return f.close(null);
      for (const x of f.box.querySelectorAll('button')) x.disabled = true; try { if (window.spin2vp2 && window.spin2vp2.stop) window.spin2vp2.stop(); } catch (x) {}
      await run(k === 'all'); location.reload(); });
    f.box.querySelector('[data-k="no"]').focus();
  }
  document.addEventListener('DOMContentLoaded', () => { const b = document.getElementById('tb-reset'); if (b) b.addEventListener('click', ask); });
  return { ask, run, settings };
})();
