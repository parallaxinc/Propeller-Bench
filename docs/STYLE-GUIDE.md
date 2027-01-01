# Propeller Bench: the style guide

FOR WHOEVER WORKS ON THE APP'S INTERFACE - ANY MODEL. Read this before you add or change anything a person sees.
Chip, 24 Dec 2026: "Because Opus makes things look different, can you also come up with a style guide for the app
development, itself, that can be followed by whatever model is used to drive the app development."
It was written by Fable after the interface audit of 23 Dec (52 findings, five batches, v260-pre21 .. pre39), and
it says what the app looks like NOW. The rule above all the others:

    DO NOT INVENT A LOOK. Find the thing in the app that is most like what you are adding, and make yours the same:
    the same class names, the same sizes, the same words. If you think the app's way is wrong, say so to Chip and
    change it EVERYWHERE in one build - never in one window.

When this guide and the app disagree, the app is right and this guide is to be mended in the same build.
(An ADD-ON's page has its own short version of this: docs/ADDON-RECIPE.md, "THE LOOK IS THE APP'S".)

## 1. The controls - one set, defined once

They are at the end of src/style.css: "(v260-pre21) ONE SET OF CONTROLS AND ONE SCROLL BAR". Every rule is in
:where(), so it has no weight and a window's own rule for a special control still wins.

    :where(.sc-win, .vp2-analog, .vp2-pop) :where(button | select | input)

A NEW KIND OF CONTAINER IS ADDED TO THAT LIST. It is never given button or field rules of its own.

| control        | look                                                                                           |
|----------------|------------------------------------------------------------------------------------------------|
| button         | ground #1d2430, edge 1px #2f3746, words #c8cdd8, corners 4px, 11px Bench UI, padding 2px 8px   |
| button, hover  | words #fff, edge #4b6286. No change of ground, no movement, no shadow                          |
| button, off    | opacity .45, the default pointer. A button that does nothing now is DIMMED IN ITS PLACE (class |
|                | na), never hidden: controls do not move                                                        |
| main button    | ground #243a5c, edge #4d78b8, words #e8f1ff; hover ground #2f4c78. ONE in a window at most: the|
|                | thing the window is for (Send, Convert, Compile, Open)                                         |
| drop-down      | ground #0f1217, edge #2d3440, words #e6e9ef, corners 4px, 11px Bench UI, 20px high             |
| field          | the drop-down's colours; 12px Spin2Mono; 20px high; padding 1px 4px                            |
| focus          | outline 1px #4b78b8, offset 0. Nothing else marks focus                                        |
| focus on a     | ON THE TOP BAR AND THE TABS (coloured grounds, where the 1px mark cannot be seen): outline 2px |
| coloured ground| #4d8dff (Chip, 24 Dec 20:58: agreed). A MAIN BUTTON (button.main) is a coloured ground too: the |
|                | 1px mark is its own edge's colour and cannot be seen on it. Nowhere else                       |
| check, radio,  | the browser's own, in the dark scheme, with accent-color #5a8cff                               |
| slider         |                                                                                                |
| state chip     | .sc-state: 11px, padding 1px 7px, corners 9px. GREEN RUNS (.live #1f4d2e / #9ff0b8), AMBER IS  |
|                | PAUSED (.paused #4a3d16 / #f5d98a), blue is setup or armed (.armed #213a5c / #a9cbff), red is  |
|                | stopped by a fault (.stop #5a2027 / #ffb3bb), grey is no run. One meaning a colour, everywhere |

- Buttons are 20 to 22 px high. No taller button, no square corners, no 13px Arial: if you see the browser's grey
  button, its container is missing from the list above.
- A BUTTON HAS THE SHORT NAME; THE WINDOW IT OPENS HAS THE FULL NAME THAT BEGINS WITH IT (Colorspace... /
  Colorspace Converter). "..." ends a name only when a window, a panel or a dialog opens
  (Styles..., Find / Replace...); a button that only changes what an open panel shows has none (Terminal, Pins).
- A button keeps its width whatever it reads (Run / Pause; Run P2 / Stop P2): give it a min-width.
- The app asks with its own boxes (window.benchAsk / benchAskText). NEVER confirm(), prompt() or alert().

## 2. The scroll bar - one

- Everywhere: 12px wide, a 6px rounded thumb (--sb-thumb #454e5e, hot #6a768b; light themes #b4bcc8 / #8d98a8), a
  clear track, NO ARROWS. It is a global ::-webkit-scrollbar rule; the editor draws the same bar itself.
- NEVER write scrollbar-width or scrollbar-color on an element: in Chrome they switch the app's bar off. They are
  set only under @supports not selector(::-webkit-scrollbar).
- A bar at a list's or a window's own edge is 8px and lives where the right padding was, its room ALWAYS kept
  (scrollbar-gutter: stable; padding-right: 0; overflow-x: hidden): the content is the same width with the bar and
  without it. No sideways bar ever comes for a few pixels.
- A window that scrolls keeps its title bar (position: sticky): only what is under it moves.
- A NEW WINDOW NEEDS NO SCROLL BAR AT ITS OWN SIZE on a 1920 x 1080 screen. Tall windows stop at the screen's height.
- Pictures for Chip are taken with chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] }) - headless
  Chromium hides every bar otherwise, and "sloppy scroll bars" were his word for what he saw.

## 3. Windows

- THE FRAME is .sc-win: ground #101318, edge 1px #2f3746, corners 8px, padding 6px 8px 8px. Every chip window,
  instrument and add-on window uses it. A pop-up under a button is .vp2-pop (ground #161b23, the same edge and
  corners, a shadow 0 8px 24px #0008).
- THE TITLE BAR is .vp2-analog-head: one line, never wraps (a window is at least as wide as its bar); the title
  .mon-title in weight 600; then a dim kind or note; then the state chip; then, at the right in this order, "?"
  (.sy-q, if the window has a paragraph to fold), detach (.pop-btn), dock, close (.x). The whole bar drags the
  window and shows the move pointer.
- Every window can be detached (src/popout.js). For any change to it or to a window's size:
  xvfb-run -a -s "-screen 0 2560x1440x24" node tests/popout-real.js, also DSF=1.25 and 1.5, WITH A PROGRAM STOPPED.
- The foot of a window (.ps-foot) is 11px dim text: what it is, in a few words.
- A WINDOW THAT IS ROWS OF ONE THING IS DRAGGED TALLER FOR MORE ROWS (the audit's 13, v269): the Memory window, and the
  memory in the Flash, PSRAM and HyperRAM windows. The grip is the browser's own at the lower right corner (resize:
  vertical - class sy-rowsz), as the Scope's. The window is never left at the height the hand gave it: it takes as many
  rows as that height holds and is then exactly its rows again - no band of empty ground. The count is kept with the
  window's place. EVERYTHING THAT WAS A NUMBER OF ROWS FOLLOWS IT: a page of the wheel, the arrows and the keys; the
  scroll bar's thumb; where a jump keeps the view; how much is read. A screen too short for the count gives as many
  rows as it holds, without forgetting what was chosen. A window whose content is one fixed unit (the SD card's
  sector, a chip window's diagram) is not resized.
- A paragraph on how to read a drawing folds behind the title bar's "?" (open the first time, remembered).
- A THING THAT IS LOOKED AT FOR MORE THAN A MOMENT IS A WINDOW, NOT A POP-UP (the audit's 21, v269): the P1 board's
  EEPROM was a pop-up under its button - no title bar, no way to move or close it, an empty box when the part was
  empty - while the P2's flash had a window. The same kind of thing on the two chips is the same kind of window: a
  memory part's is the Flash window's pattern (the part and its bus in the caption, what it is doing, its last
  transfers, its memory in rows with the address field and the bar, its files' buttons in the memory's head, the
  part's facts, the foot). A pop-up is for choosing or setting something and leaving.
- The DEBUG displays (.dbgwin) keep their filled title bar: they are the program's own windows. Corners 8px and a
  600 title as every window. A display is as wide as its picture: a longer title is cut with dots (whole in its
  hover) - no strip of the window's ground beside the picture.
- THE APP MAP is one piece by the EDITOR's ground, not the app theme's: its list has the editor theme's colours, and
  its head, filter box, Calls pane and foot take theirs from it (src/appmap.js ink(): --am-bar, --am-rule,
  --am-field, --am-quiet, --am-ink). Write no colour for the map as a number in style.css.
- The Tools lists are fixed (HANDOFF.md, HIS RULES). The list never grows: one Add-ons... entry.

## 4. Nothing moves

Chip's rule, and the one most often broken: FIELDS THAT MOVE ARE WRONG.
- Fixed columns. A table's names are one column as wide as the longest name; values stand in one line from one
  section to the next. A value that can be long is cut with an ellipsis by CSS, whole in its hover.
- A box never changes height. A line of text that can be long is one line, cut with dots, its whole text in the
  title. A list that can be long has a fixed height and scrolls.
- AN EDIT BOX IS AS BIG AS WHAT IT EDITS and lies exactly on it: the typed digits on the value's own columns, in
  the value's font, nothing beside it pushed. It may widen over what follows as more is typed.
- A box over a value OPENS ON THE PRESS (mousedown), not the click: values are drawn anew several times a second
  and a click is lost. Enter writes; Tab writes and opens the next (Shift+Tab the one before); Esc leaves; a press
  anywhere outside leaves. What was typed shows until the next reading says what is there.
- A click's effect that changes a thing's size waits for a possible second click (260 ms).
- NOTHING FLICKERS. A window that is read again and again (twice a second on a real board) writes a part only when
  what it says has changed, and mends a table in place - only the cells that changed are touched (src/syswin.js
  put() and mend()). Never set innerHTML on a timer without that: Chip, 24 Dec, of the real P1's Memory: "This
  window constantly flickers as it redraws." Measure it: a MutationObserver on the window must count nothing while
  the data stands still.
- THE WHEEL over a table of memory moves A PAGE a notch (Shift: the fine step, one row), as the arrows do.
- Controls do not appear and disappear. Show what cannot be used now as dimmed, in its place.
- Setup and live, running and stopped: the same size where it can be. Nothing jumps at Run.
- NO DEAD SPACE: no empty band in a window. If a place is empty until something happens, put one quiet line there
  that says what will come (see "empty places" below).
- AN ANIMATION DRAWS WHAT THE MACHINE CAN DRAW (Chip, 31 Dec 2026, of the Fly trail: "Is there a way to scale the density of trail
  images, so that slow machines don't bog down and stall the user?"). Anything drawn anew at every frame counts what it draws by
  what is seen (the trail: fewer pictures of the name where it is drawn large), times itself, and thins itself when it costs more
  than a few ms of a frame - and fills in again when the machine keeps up (src/project.js TRAIL). A flourish never stalls the hand.
- Motion: 0.12s for a hover or a divider, about 1.1s for a pulse. Anything that loops without end stops under
  prefers-reduced-motion. A thing that slides (the app map's bar, Fly, Solve's room) goes at once with Fly off.

## 5. Type

- An editing field stands OVER the value it writes, in that value's font and height, its digits on the value's digits (a "$" the field
  adds stands to their left); it grows to the right as more is typed. Never at the pointer. (`spin2values.menu({ over: element })`.)
- A PART'S FIELDS (the Breadboard window's form for a part, a use or an add-on; the drawing's part form) are several fields for one
  thing in a picture: they stand AT THAT THING, beside it - 6 px from the part's column, at its right, or at its left where the page has
  no room - with their top at the part's own drawing; never at the pointer, never over the part they change (v267).
- The app's text is the app's own interface font, "Bench UI" (Inter, carried in the file; written in CSS as `"Bench UI", system-ui` so a
  character Inter has not is the system's): 12px in windows, 11px for buttons, drop-downs, feet and hints, 13px for a menu. Never name
  system-ui alone, in a stylesheet or on a canvas.
- FIGURES ARE IN THE APP'S FONT, Spin2Mono (a FontFace made in src/app.js): addresses, hex, values, code, pins.
  Never ui-monospace, Consolas or plain monospace. A detached window is given the face by src/popout.js.
- USE ONLY THESE SIZES: 10, 11, 12, 13, 15 (a dialog's or a big readout's). No half pixels (no 10.5, 11.5, 12.5).
- Weights: 400 text, 500 a value that matters, 600 a title or a heading, 700 the editor's value boxes.
- Section headings in a panel are small capitals-style labels (11px, 600, letter-spacing .04em, a blue-grey
  #9fb4d8), not bigger text.

## 6. Colour

style.css is written in the DARK scheme's colours. The build (tools/app-themes.js) makes the other three themes -
High contrast, Light, Light high contrast - from every colour, by its role (words, edges, surfaces).
- So: WRITE THE DARK COLOUR, and LOOK AT YOUR WORK IN LIGHT TOO before you show it.
- A rule whose selector names html.app-light / html.app-contrast keeps its colours as written: write such a rule
  in the colours it is to have.
- A picture - the editor, an instrument's screen, an LED, a trace - draws its own colours and stays as it is in
  every theme. A form follows the theme.
- THE NAMES (the audit's 42, v269). The palette, the text sizes and the corners have names - a `:root` block at the head of
  src/style.css. NEW WORK WRITES ONLY THE NAMES: `color: var(--fg-text)`, `font: var(--fs-s) var(--ui)`,
  `border-radius: var(--r-ctl)` - never a colour, a size or a corner as a number. THE WHOLE SHEET IS MOVED OVER (v269-pre7), each rule
  keeping exactly the values it had - all but a theme's own rules (`html.app-light ...`), the brain's and the steps of @keyframes,
  whose colours the theme maker keeps as written. AFTER NEW WORK: `node tools/to-names.js` writes by name whatever has a name in its
  property's role (tests/css-names-checks.js fails until it is run). THE PROOF OF A MOVE: `node tools/names-same.js before.css
  src/style.css` - both sheets through the theme maker, every name written out, the same text in the four themes; and of the
  elements a browser has, `node tools/look-same.js` before and after. A COLOUR THAT HAS NO NAME STAYS A NUMBER (v269-pre7: about
  1,300 uses of some 570 colours): giving more of them names means choosing which near-alike greys become one - a change of
  look, Chip's to decide, pictures first.
  A COLOUR'S NAME SAYS ITS ROLE, and the build gives it its colour in the other three themes by that role: `--fg-*` words and
  line art, `--bd-*` an edge, `--bg-*` a surface. SO A NAME IS USED ONLY IN PROPERTIES OF ITS ROLE - a border takes a
  `--bd-*`, never a `--bg-*`, even where the two are the same colour in the Dark scheme (tests/css-names-checks.js holds it).
  If a colour is needed in a second role, it gets a second name.

| name | dark | what |
|------|------|------|
| --bg-win, --bg-pop, --bg-panel | #101318, #161b23, #1b2029 | a window's ground, a pop-up's, a panel's |
| --bg-field, --bg-btn | #0f1217, #1d2430 | a field's or drop-down's ground, a button's |
| --bd-edge, --bd-field, --bd-strong | #2f3746, #2d3440, #3a4150 | an edge, a field's, a strong one |
| --bd-hot, --bd-focus | #4b6286, #4b78b8 | a button's edge under the mouse, the focus mark |
| --fg-text, --fg-bright, --fg-btn, --fg-white | #d6dbe5, #e6e9ef, #c8cdd8, #fff | text, bright text and a field's, a button's words, a value that is THE point |
| --fg-dim, --fg-dimmer | #969eae, #7d8594 | quiet text, a note |
| --fs-xs, --fs-s, --fs-m, --fs-l, --fs-xl | 10, 11, 12, 13, 15 px | the five text sizes |
| --r-ctl, --r-win, --r-pill | 4, 8, 9 px | a control's corner, a window's or pop-up's, a chip's |
| --ui, --mono | "Bench UI", system-ui / "Spin2Mono" | the two font lists |

- THE PALETTE. Use these; do not add a near-copy of one (the audit found 545 colours, 106 near-black greys):

| what                         | dark value                                   |
|------------------------------|----------------------------------------------|
| a window's ground            | #101318                                      |
| a pop-up's / a panel's ground| #161b23, #1b2029                             |
| a field's ground             | #0f1217                                      |
| a button's ground            | #1d2430                                      |
| an edge                      | #2f3746 (a field's #2d3440, a strong one #3a4150) |
| text                         | #d6dbe5; bright #e6e9ef; white only for a value that is THE point |
| quiet text                   | #969eae (dim), #7d8594 (dimmer: a note, "none") |
| the accent (focus, a link)   | #4b78b8; a control's accent-color #5a8cff     |
| good / running               | #9ff0b8 on #1f4d2e                            |
| warning / paused             | #f5d98a on #4a3d16                            |
| an error                     | #ffb3bb, #ffd0d5 on #5a2027                   |
| a name of a status value     | #f0a8ff                                       |
| a value that just changed    | the panel's "changed" mark; in a table #3a5a2a ground |
| a cog                        | Spin2Editor.COG_INK[n & 7] - the same eight colours wherever a cog is shown |

- Corners: 4px a control, 8px a window or pop-up, 9px a chip (a pill). Nothing else.
- Shadows only under what floats over the page (a pop-up, a menu, a tip): 0 8px 24px #0008.

## 7. Words

- A PASM COG'S STOP, THE SAME ORDER ON THE THREE CHIPS (Chip, 1 Jan 2027: "I'm glad you put the special registers last in the
  debug display, with the DAT labels above." - "The virtual P1/P2 need to be arranged like the Real P1."): the cog chips, the
  line, the code in cog RAM, PASM (where it is, the flags), the DAT labels, and the cog's own registers LAST - what its user
  named is nearer than what every cog has. tests/pasm-order-checks.js.
- NO BAR OR ROW THAT CAN STAND EMPTY. A strip kept for controls that one chip or one kind of stop does not have is a blank
  bar to whoever is there (Chip, 1 Jan 2027, of the real P1's column at a PASM stop: "What's this blank bar above the cog chips
  for?"). Its one control goes to a line that is always there (More after the cog chips) - not shown and hidden with the bar,
  which would move everything under it from one stop to the next. tests/real-bar-checks.js.
- A ROW OF BUTTONS THAT NO LONGER FITS A NARROW WINDOW gives up air before it takes a second line: closer buttons, no margin at the
  dividers, a label left out whose control says the same and whose hint says the rest (v269-pre8, the control row under 940 px:
  tests/narrow-row-checks.js). Never a renamed or a missing button, and nothing different at the width where it fitted before.
- SHORT. The text beside a value is a word or two; THE HOVER HINT CARRIES THE EXPLANATION (Chip: "The drop hints
  tell it all. These text descriptions need be very limited.").
- A hover hint: its first sentence says what the thing is or does; under 200 characters. Every button has one.
- Say a thing ONCE. The place of a stop is in the badge only; a window's name is in its title bar only; "setup" /
  "live" is the chip's to say. Do not repeat in the body what the frame already says.
- One word for one thing: paused (a program held), stopped (a run that ended). "node", not "terminal".
- Middle dots between facts (cog 0 . line 26), not long dashes. Sentence case. No exclamation marks.
- HEX IS SHOWN WITH NO UNDERSCORE: $FFFFFFFF, never $FFFF_FFFF (Chip, 24 Dec). BINARY KEEPS ITS GROUPS OF EIGHT
  WITH UNDERSCORES (%00000000_10100101) - his word too, the same day. Input still reads an underscore. The program's own text and DEBUG output are left as they are.
- A table of a name and its value: name, decimal, hex - in that order, everywhere.
- An empty place says so in one dim line, and what would fill it ("No pins have been driven yet.").
- NOTHING A PERSON READS NAMES OUR OWN FILES (HANDOFF.md, the audit, this guide).
- A SWITCH IN A MENU IS A FIXED NAME WITH A TICK WHEN IT IS ON ([data-sw] and class on, as the View menu's). Never
  "on" / "off" in the name, never a name that turns into another. The tick has a place of its own, kept by every
  entry of that menu, so the names stand in one line. A ticked entry is not also filled.
- A switch on a bar (Pins, Values, Fly) is LIT while it is on (#2d4a73, edge #4a78b5, white words).
- A value's box: ONE CLICK flips hex / decimal, a DOUBLE CLICK opens the field, a RIGHT CLICK gives its menu (Chip,
  24 Dec: "a single click is best for toggling between hex and decimal. Double clicks are good for modifying").

## 8. The same thing is the same everywhere

Chip, 23 Dec: "There were probably several places where this was going on. Did you locate them all?"
- THE VIRTUAL P2, THE VIRTUAL P1 AND THE REAL P1 ARE ALIKE: a feature added to one view is given to all three in
  the same build, in the same order, with the same words - and you say so before he has to ask.
- A fix goes to every place that has the fault: grep for the pattern (every createElement('input'), every blur
  handler, every hex()), list what you found, and say which were left alone and why.
- Shared pieces exist so that this costs nothing. USE THEM, and put a change INTO them:
  window.spinPanel (src/debugview.js) - the debugger's panel of all three chips;
  spinPtrText - the five Spin pointers' words (PBASE, PCURR / bytecode, VBASE, DBASE, DCURR / PTRA, in that order);
  src/syswin.js build() - a chip window with a strip; src/sidegrip.js - a dragged divider;
  values.js field() - a box over a value; the control rules of section 1; LOOK in src/addonwin.js for add-ons.
  SINCE STAGE 1 OF THE COMFORT AUDIT (v261-pre2):
  window.spin2values.numIn(text, { bareHex }) - THE one reader of a typed number ($FF, 0xFF, 255, %1111_1111,
    %%3333, 0b..., spaces, underscores, 80,000, "A"; bareHex for an address field): a number or NaN. Do not write another; addonwin.js numOf / markBad (a number's forms
    and a bad value's red box) are its like inside an add-on's frame;
  window.spin2values.menu({ name, text, addr, size, cog, write, why }, x, y, keys) - THE menu of a value or an
    address (Change its value..., Show in Memory, Copy its address), for a right click on one in any window;
  window.benchFrame({ cls, html, onClose, enter }) (src/app.js uiFrame) - THE app's box (its buttons are the one
    set of controls of section 1, the main one first - Chip, 24 Dec 22:11: "go by the guide"): the frame, the backdrop, Esc,
    the Tab ring, the focus going back. Every question, Comment and Reset are made by it; build no backdrop or key
    handler of your own;
  breadboard.js outside() - "a press elsewhere", heard in the page and in a detached window alike (a canvas that
    takes pointerdown swallows the mousedown a plain document listener waits for).
  SINCE STAGE 2 (v261-pre3):
  window.spin2still (src/syswin.js) - NOTHING FLICKERS, for every window: put(node, html, inPlace), mend, text,
    attr, cls, tog, hide, css write a part only when it would say something else (a table's rows are mended as
    rows); bad(input, why) - the red edge of a field that cannot be read, the reason in its hover; numField();
  .bench-menu (src/style.css) - the one SHAPE of a right-click menu (13px, 8px corners, 25px rows, a head, a
    rule); a menu adds it beside its own class and keeps its own colours;
  src/app.js ctrlKey() - THE one list of the app's Ctrl shortcuts, heard wherever the keyboard is; a new shortcut
    goes there and nowhere else; window.spin2browserMenu(target) says where the browser's menu is let through;
  window.spinPanel .cell / .hold / .chipsWire - the debugger panel's row target, its kept focus and scroll over
    a redraw, its chips' one listener;
  a floating window's place is kept by its id (spin2.winPlace, src/syswin.js / dock.js): give a new window an id.
  breadboard.js bar() / fitBar() - a title bar measured as it stands and folded into "More" when its column is
    too narrow: for any window with many buttons in its bar;
  A BOX'S BUTTONS need no rules of their own: <div class="ui-ask-btns">, the main one with class main (the one
    set at 12px, 22 high);
  THE TITLE BAR'S BUTTONS (detach, up / down, dock, close) are 22 x 20, side by side, one hover ground: the rule
    is on .vp2-analog-head - do not size them per window.
- A dragged divider: 6px, a 2 x 28px handle in the middle at rest, blue 0.15s after the mouse arrives, kept in
  localStorage, a double click puts the usual width back.

- A MARK ON A GRID OF VALUES STANDS ON THE VALUE, AND ITS UPRIGHT LINES IN THE MIDDLE OF THE SPACE. Chip, 30 Dec:
  "Why ... does the outline box contain an extra chr space before the value?" and "All these vertical dividers
  and dashed lines need to be placed in the middle of the space character that is between hex bytes."
  - A wider space between groups (the Memory window's two eights) is a cell of its own, never the padding of the
    value after it: a box, a tint or a line on that value would take the space in.
  - The cells are a whole number of pixels wide and begin on whole pixels (a Memory byte: 21 px, its digits 2.8 px
    in), so that the pixel column just left of a cell's edge is the exact middle of the space. Every upright mark
    is drawn there, one pixel wide: a starting line, a box's sides. Boxes that touch share a line.
  - A box is as wide as what it means: a pointer to a long boxes the long's four bytes, a pointer to a byte one.
- A JUMP KEEPS THE VIEW WHERE IT CAN, AND MARKS WHAT IT JUMPED TO. Chip, 31 Dec, of a click on a variable taking the
  Memory window to it: "This will keep the display from reorienting and jumping all around when I successively
  click on adjacent variables. It will also let me see if the variable is above or below the previous memory
  range shown."
  - A list or table that is taken to an item does not put the item first. If the item is already comfortably in
    view (the Memory window: its lines 4 to 12 of 16 - with R rows, line 4 to line R - 4) nothing moves; above that it
    is brought to the upper mark (line 4), below it to the lower (line R - 4); with nothing to keep, to the middle. The two ends of what
    is shown stop the view. A table of bytes begins its lines on round addresses ($xxx0).
  - The jump does not blank what it moves: the old content stands until the new is there (Chip, 31 Dec: "The whole
    memory display flickers when I select a different variable.").
  - What was jumped to is marked until the next press anywhere - there, and where its name stands. The mark is a
    gentle one that moves (a wave of brightness, 25% up and down, travelling at 45 degrees), never a colour that
    could be read as a state.
  - The mark is as much as the name is - a byte, a word, a long, all of an array (Chip, 31 Dec: "it's only shimmering
    one byte ... PASM instructions and LONGs, those are longs. Locals would be longs. VARs could be
    byte/word/long.") - whichever door led there: a click on the name, a pointer, the menu's entry. And it is
    WRITTEN IN THE SYMBOL'S OWN COLOUR, the one it has in the code (Chip, 31 Dec: "could you make the color of
    the bytes that shimmer the same color as the symbol? That would make it way more clear."), on the three chips.
  - A NAMED VALUE WEARS ITS SYMBOL'S COLOUR ALWAYS, not only when it is marked: in the Memory window a variable's
    bytes and its name beside them are written in the colour the symbol has in the code (Chip, 31 Dec: "The hex
    data should always reflect proper colors, along with the names off to the right, whether shimmering is
    happening, or not. That will convey a lot of information to the user."). A state of such a byte (changed) is
    then told by its ground, not by its letters.
  - The mark is exactly the name's own bytes, also where they are part of a larger cell: in a cog's registers a BYTE
    or WORD label marks its own digits of the long (the last digits are the first bytes), not the whole long (Chip,
    31 Dec: "can bytes and words be given individual shimmer effects, within the 32-bit hex values?").
  - The mark's own markup says nothing of time, and it moves by a transform. A window that is drawn again and
    again (a real chip is read twice a second) must leave the mark's element as it is, or the wave starts anew at
    every drawing (Chip, 31 Dec: "This new memory shimmering works haltingly in the real P1 debugger."); a wave
    made new is set on the page's own clock, so all waves are in step.
  - A name goes to its value wherever the value is: a variable to the hub's bytes, A REGISTER OF A PASM COG TO
    THE COG'S REGISTERS (a DAT label in the cog, the cog's own PAR / OUTA / PTRA...). Where a row is many values
    wide (eight longs), the value alone is marked - no names beside the row (Chip, 31 Dec: "just shimmer the
    register, without the names hanging off to the right (since there could be 8 of them, which is too many)").
- A NUMBER THAT STANDS FOR A THING THAT COULD BE SHOWN IS NEVER DEAD: where showing it needs a step first (a real
  P1's cog must be paused to be read), the press takes that step - it pauses that cog alone - and says in its hover
  that it will (Chip, 31 Dec: "I can never go to Cog 1 or Cog 2 until after I hit "Continue" and then "Pause"").
- THE THREE CHIPS SHOW THE SAME THING THE SAME WAY, MADE BY ONE FUNCTION: the P1's Registers table is
  P1DebugView.sprRows for the Virtual and the real chip; a label's row is spinPanel.labelRow, a label of several
  longs spinPanel.labelMany, on all three; a cog's register names come to the Memory window through one door
  (spin2memNames.regs, each chip's regNames). Where two chips drew the same thing with their own code they drifted
  apart (Chip, 31 Dec: "What else is there in this variable-view code that needs tuning up to be complete or make
  all three debug types consistent?" - thirteen things). A short note stands beside a value; its long words are in
  the hover.
- A NAME'S COLOUR IS FOUND BY WHAT THE NAME IS AND IN ITS OWN FILE (editor.symbolColor with kind and text): a VAR and
  a local of one name are two colours; a name of another file is lexed there. The tint and the start line of a
  named value are that colour too - one colour for one thing, not letters by symbol and ground by kind.
- ONE THING, ONE COLOUR, EVERYWHERE IT IS SHOWN: a watch is the blue of its ring in the code's margin (#4aa3ff) in
  every window that marks its place, a breakpoint the red of its dot (Chip, 31 Dec: "I see a red underline is used
  to show a watch point. Could it be blue, like the watch marker in the source code?").
- THE STOPPED COG'S STATE IS AT THE LEFT OF THE CODE, ALWAYS (Chip, 30 Dec: "whether or not App Map is active,
  it's on the left"): the App map's lower part when the map is open, a column of its own in the same place when
  it is shut. A thing a person looks for does not change sides with a switch that is about something else.

## 9. Room

- The app must work on a 1366 x 768 laptop (1366 x 640 inside the browser) and on a 1080p screen at Windows 125%
  (1536 x 740) and 150% (1280 x 590). The top bar is one row down to 1280px. The bottom panel takes no more than
  45% of the page by itself. Look at those sizes when you add to a bar or a panel.
- A bar's row does not wrap at the panel's usual width. If a label makes it wrap, shorten the label.

## 10. How a change to the look is made

1. Look first: open the nearest like thing in the build and measure it (playwright: getComputedStyle,
   getBoundingClientRect). Do not work from memory of what CSS "should" give.
2. Change it. Every control added, moved or renamed is told to the guides (src/kb-extra.js) and, where a person
   sees it, Getting Started (src/help.js).
3. PICTURES FIRST: a before and an after of the REAL build, clipped to the thing, dark and - if colours changed -
   light, sent to Chip. No numbered build until he says so.
4. Run the unit that covers it, and node tests/space-audit.js for the window whose markup or styles changed. A
   new rule of this guide that can be checked gets a check (as tests/addon-look-checks.js, fields-checks.js,
   shortscreen-checks.js do).
5. Say in a few plain lines what changed, WHAT YOU DECIDED YOURSELF ("my readings, his to overturn"), and what was
   not tried (his PC, a real board, a detached window).

## 11. Comfort: the app works the way a hand expects

Chip, 24 Dec 2026: "just don't leave the user with having to remember lots of persnickety tricks to get something
done ... When things DON'T work sensibly, it becomes very taxing on the user's mind and he does not develop the
stone-cold confidence he needs to just make stuff happen. The app's performance has to be solid and reliable. Then,
his brain will meld to it and it will become an extension of himself. That's what we are after."
Every control, old or new, is held to these. A control that fails one is a fault to mend, not a matter of taste.

A. NOTHING TRAPS YOU. Anything you have begun can be left without finishing it and without harm: a press anywhere
   else, or Esc, leaves an edit box, a menu, a pop-up, a drag, a mode. Leaving writes nothing. (The Values box: a
   press elsewhere leaves it - he should not "have to finish up on something he maybe didn't intend to do".)
B. A TARGET IS THE WHOLE THING YOU SEE. If a control has an outline, a ground or a row, a press anywhere inside it
   works - not only on its text or its glyph. No dead margin between a thing's edge and where a press counts. A
   target is at least 20 px high and 20 px wide; a row of a list is pressed anywhere along its width. A divider to
   drag is at least 6 px and shows it can be dragged.
C. ONE GESTURE MEANS ONE THING, EVERYWHERE. A click chooses or flips; a double click opens for change; a right
   click gives the menu of what is under the pointer; the wheel moves through what is under the pointer; a drag of
   a title bar moves the window; Esc leaves; Enter accepts; Tab accepts and goes on. A thing that looks like
   another behaves like it. No control needs a modifier key for its main use.
   HIS WORD ON THE GESTURES (24 Dec 20:58, to docs/GESTURES.md's three questions: "agreed" to each):
   - A VALUE SHOWN FOR READING - a box over the code, a row of the debugger's panel, a register's row - flips
     hex / decimal on a click and opens for change on a DOUBLE click, everywhere.
   - A GRID OF CELLS MADE FOR TYPING (a Memory window, an array's pane) takes the box on a single press.
   - THE BROWSER'S OWN MENU NEVER COMES UP ON THE APP - NOT IN A TEXT FIELD EITHER (he, 24 Dec about 22:30: "I think
     we should provide the copy/cut/paste drop-down where appropriate. This would totally eliminate the default
     browser drop-down menu."): a box that is typed into has the app's own Cut / Copy / Paste / Select all
     (window.benchFieldMenu, src/app.js). A right click on any value or address gives the value's menu
     (window.spin2values.menu); on the code, the code's own, with the same four entries.
   - Two quick presses on a line's number set the breakpoint and take it off ("as is").
   THE KEYS HE LEFT TO LANE 1 ("you pick them"): Ctrl+B - the breakpoint of the cursor's line; Ctrl+M - the
   keyboard on the File menu from anywhere (Esc gives it back to the code). Each is named in a hover.
   EVERY SHORTCUT OF THE APP WORKS WHEREVER THE KEYBOARD IS, not only in the code.
D. NOTHING NEEDS TO BE REMEMBERED. Everything that can be done is on the screen or in the menu of the thing: no
   trick known only from the guide. A hover says what a press will do. What cannot be done now is shown dimmed,
   with the reason in its hover.
E. THE POINTER TELLS THE TRUTH: the hand over what is pressed, the I-beam over text to type in, the move cross on
   what drags, the resize arrows on a divider - and the plain arrow over what does nothing.
F. WHAT YOU ACT ON IS WHAT YOU POINTED AT. Never the first of several, never the last one touched (the two-cog
   box). If the screen redraws under the pointer, a press still lands on what was shown when it began.
G. IT ANSWERS AT ONCE AND STAYS STILL. A press shows within a tenth of a second (a lit state, a spinner's word).
   Nothing flickers, jumps, resizes or reorders by itself; nothing that is being read or pointed at is redrawn
   from under the eye.
H. A MISTAKE COSTS NOTHING. Ctrl+Z takes back anything done to the text or a drawing. What cannot be taken back
   (a board's flash, a file's deletion) asks first, in the app's own box, and says what will be lost.
I. IT IS THE SAME TOMORROW. Sizes, places, switches and the last choices are remembered; a window opens where it
   was. Nothing resets because the program was run again.
J. THE KEYBOARD WORKS ALONE. Every field is reached by Tab in the order it is read; focus is always visible; a
   dialog's main button answers Enter and its cancel Esc; focus goes back where it was when a box closes.
K. IT FORGIVES WHAT IS TYPED: $FF, 0xFF, 255, %1111_1111, with or without spaces or underscores, in any field that
   takes a number. A value that cannot be read turns the box's edge red and says why - it is not thrown away.
L. IT IS SOLID. No error on the page, ever; a board that stops answering is said so in words, and the app goes on.
M. IT WORKS WITH MANY AS WITH ONE. (Chip, 24 Dec: "every type of control/button/display that could possibly occur in
   multiples, like cog-instance-related things, need to be verified not just singly, but with multiples
   instantiated at the same time, so we root out latent user-interface errors.") Whatever can be there more than
   once is tried with SEVERAL AT ONCE and with THE MOST THERE CAN BE: a cog's value in a box (eight cogs in one
   method), a cog's chip, row, tag or colour (all eight cogs running; a real P1's seven beside its debugger), a
   window of a kind open twice (two Memory windows on two cogs, two Scopes), an add-on used twice on one board, an
   object with several instances in the app map, several breakpoints, many tabs, many parts, many watched names,
   several DEBUG displays, all 64 pins (a P1's 32). With many: each one acts on ITSELF and on nothing else (rule
   F); none is cut off, hidden behind another or pushed out of its window; one's state, selection or edit box does
   not show up in another; the layout holds (the row wraps or scrolls as designed, the window is no wider than the
   screen); and it is no slower to answer. PROVED WITH ONE IS NOT PROVED: the Values box took the first cog's value
   for every cog, and nobody saw it until two cogs were in one method.

HOW TO AUDIT A WINDOW AGAINST THESE: press every outline at its four corners and its middle (B); begin every edit,
menu and drag and leave it three ways - Esc, a press elsewhere, a press on another control (A); hover everything
(D, E); watch it for ten seconds with a MutationObserver while its data stands still (G); try it with the keyboard
only (J); type the four number forms into every number field (K); do it all on both Virtual chips and the real P1.
THEN DO IT ALL AGAIN WITH MANY (M): a program with every cog in one method (demos/many/Cogs_In_One_Method.spin and .spin2: seven
cogs for a real P1; eight on a Virtual chip), two windows of each kind open at once, two instances of an add-on and
of an object - and press, edit and leave each ONE of them, checking that only that one answered.

HIS WORDS OF 25 DEC 2026, 22:39 ("all agreed" to ten readings; each is a rule now):
1. THE PORT BUTTON says the short name ("Prop Plug"); its hover carries the rest ("Prop Plug (FTDI) 0403:6015"). A word on the
   top bar is never so long that a bar which fits at 1366 px takes a second row.
2. WHAT CHANGES THE TOP FILE SAYS SO in the status line - File > New and File > Open alike.
3. TAB IN THE DEBUGGER'S PANEL stops once at each group; the arrow keys move inside the group (J).
4. THE PANEL'S ROWS STAY 16 PX TALL - the one exception to the 20 px least height of section 1 - so that eight cogs fit.
5. THE REAL P1'S Pins TRIGGER CHIPS stand in two rows of sixteen.
6. CODE EDITED WHILE ITS PROGRAM RUNS: a short note says "edited since this run began". The run is NOT restarted.
7. THE Edit MENU has Cut, Copy, Paste and Select all (lane 2's spin2values.codeItems()).
8. F1 ON A WORD looks it up for the chip of the FILE THE WORD IS IN, not the top file's.
9. AFTER Load RAM THE PORT STAYS OPEN AND LISTENING ON BOTH CHIPS (the P2's was released unless DEBUG was ticked).
10. THE P2 STARTER has a variable (x := getrnd(), then pinwrite(0 addpins 7, x)) - done in v262-pre3.

HIS WORDS OF 25 DEC 2026, 22:51 ("I agree with 1 through 7"; lane 6's list):
11. File > Starter programs LEAVES THE TOP FILE BE - the starters are opened as any file is - unless the only file open is an
    empty Untitled, when blink.spin2 takes its place and is the top file. The status line says what was opened.
12. EVERY New ALIKE: File > New, the + beside the tabs and Ctrl+N each make the new file the top file.
13. A P1 PROGRAM IN A .spin2 FILE: when the compile fails on plain Spin1 (pub without (), dira[..], outa[..], ~~) the
    message gains a second line: "this looks like a Propeller 1 program: a P1 program is a .spin file". Only on those signs.
14. THE DEBUG KEYS WITH NEITHER DEBUGGER'S TAB IN FRONT go to the debugger that was worked last.
15. "Show me" AND A RING AS WIDE AS THE PAGE: the floating guide goes above it and is made shorter (never under 300 px).
16. Getting Started DOCKED ALONE in its column fills the column's height; beside other docked windows it keeps its own.
17. "Show me" ON A ROW INSIDE A MENU opens the menu and rings the row.

HIS WORD OF 26 DEC 2026, 00:59 ("I agree"; lane 3's two ideas as lane 1 read them):
18. Step STAYS WITH THE COG IT WAS PRESSED FOR, on the Virtual P2, the Virtual P1 and the real P1 alike: while a Step of the
    chosen cog is under way another cog's stop at a breakpoint does not take the panel; it shows by its lit chip and at the
    next Continue. NO box to choose between the two ways.
19. UNDER Auto-continue THE CHOSEN COG IS THE ONE WATCHED: its stops are shown and sent on; the other cogs' stops are sent on
    without taking the panel, BUT THEIR CHIPS FLASH as they stop, and while the chosen cog has not come to a breakpoint the
    state's row says "waiting for cog N". A press on another chip changes who is watched. NO chip "all".
HIS WORD OF 26 DEC 2026, 01:20, HAVING SEEN THE TWO PICTURES ("Proceed with this plan" - B with the two):
20. Getting Started DOCKED KEEPS ITS PLACE AT THE TOP OF ITS COLUMN. While another window shares the column it is SHORT: its
    title bar, THE STEP BEING READ (the first step of a topic, then the one last pressed - its words or its Show me) with its
    Show me, and Back / Next - which THEN GO STEP BY STEP (a topic's last step goes on to the next topic's first). A CLICK ON
    THE SHORT GUIDE'S TITLE BAR OPENS IT WHOLE; another makes it short again. Alone in the column it is whole. A window that
    docks comes into view RIGHT UNDER THE GUIDE (src/dock.js), not under the column's top.

HIS WORD OF 26 DEC 2026, 01:58 ("i agree"; Q6-11, a fault older than the audit):
21. WHILE A VIRTUAL RUN LIVES, THE VIRTUAL SIDE IS THE RUN'S CHIP - its Tools list, its panel's tab, its button - whatever
    becomes the top file meanwhile. Compile and the REAL side follow the top file as always. When the run ends the Virtual side
    turns to the top file's chip. The run is NOT stopped by a change of the top file.
    THE MARK (lane 6, v262-pre8): document.body.dataset.vchip = 'p1' | 'p2', always set - the run's chip while a Virtual run
    lives (window.spin2vp2.active), else the top file's chip; body.dataset.chip stays the top file's. CSS body[data-vchip="p1"];
    classes v-p1-only / v-p2-only; in code window.spin2vchip(). WHAT IS THE VIRTUAL SIDE'S turns by vchip, never by chip.
22. THE TOP LINE NAMES THE CHIP ONCE, AND ITS START BUTTONS GIVE WAY TO ONE Stop (Chip, 27 Dec 2026, settled picture by picture). A badge under the app's
    name says the chip - orange P2, blue P1 - and no button on the line says P1 or P2; the one exception is a Virtual run of the OTHER chip than the top
    file's, which Stop alone names ("Stop P2"). VIRTUAL has Run and Step ("there needs to be some obvious way to start a virtual P1/P2 in Step mode,
    rather than knowing about the obscure F7 technique"): Step starts the chip stopped at its first line. Pressing either REPLACES BOTH WITH ONE Stop OF
    THEIR COMBINED WIDTH ("That will stop everything from jumping around") - a button that is there only to start something goes away once it has, and
    what replaces it takes its room exactly. REAL on a P1: Load RAM | + Debug is ONE BUTTON OF TWO SECTIONS (the option belongs to the act), every section
    and the box beside it at one height, each with the same side spacing as its neighbours. The P2's box that compiles debug() in reads "debug( )" and
    stands after Compile, the button it acts on first. A real board is not started in single step ("I don't think there's much of a need").
23. THE DEBUGGING CONTROLS ARE ALWAYS JUST UNDER THE EDITOR, IN THE CONTROL ROW - TWO LINES (Chip, 27 Dec 2026: "we need a mode where the download status
    and debugging buttons (Continue/Pause, Over, Step, ...) are along the bottom row and the editor has plenty of room above ... your debugging control is
    always just below the editor pane"; his pictures of 27 / 28 Dec). LINE 1, WHAT IS PRESSED: Pause / Continue (one button) | Step, Over, Out (the smallest move to the largest) | Step & Solve, Solve;
    Clock and its count; Restart; Speed; Fly; and at the RIGHT EDGE Values, its cog chips at its left (a button does not move when what belongs to it
    comes). LINE 2, WHAT IS READ: the state badge, Share run, the run's figures; and at the right what shows the panes. A TOGGLE THAT IS ON IS BLUE
    (Values, and the panes' buttons). EVERY CONTROL STANDS WITH WHAT IT ACTS ON, and nowhere else: Trace with the pins (on the cog boxes' line, above the
    circles), "Don't show backtick messages" with the Terminal, the stepping and the run's controls in the row. There is no bar of mixed things.
    Words that change in length stand after the buttons, never before them. The same row on every chip.

## 12. If you are not sure

Ask Chip one short question, or show him two small pictures and let him pick ("Yep, B."). He would rather choose
between two looks than be handed one that does not match the rest.

24. THE ACTIVE TAB'S LINE IS ITS FILE'S CHIP (Chip, 28 Dec 2026): orange a .spin2 (P2), blue a .spin (P1), light gray any other file - the colours of the
    chip badge. Blue alone no longer means "selected" anywhere a chip's colour could be meant.
25. THE STOPPED COG IS A NARROW COLUMN BESIDE THE CODE, AND IT SHOWS WHAT THE LEVEL BEING DEBUGGED NEEDS (Chip, 27 Dec 2026: "For normal Spin/Spin2
    debugging, this is total overload"; "minimizing the horizontal size of this and putting it on the right side of the editor pane"): at a Spin stop the
    line, LOCALS and VAR, a name and one value a row; the interpreter's and PASM's detail only when asked for (More, Into: interpreter) or when the stop
    is PASM's. When the person switches Values, the editor's centre line stays at the centre.
26. UNDER THE ROW ARE FOUR PANES WITH FIXED HOMES, EACH SHOWN BY ITS OWN BUTTON (Chip, 27 / 28 Dec 2026: "Instead of Details, wouldn't Pins and Terminal
    buttons suffice ... Then, we need the Messages, Listing"; "all 4 should be showable"; "There needs to be draggable dividers in this area"; "Fixed
    homes are fine. Remember the detach box"). LEFT: Pins, Messages under them. RIGHT: Terminal, Listing under it. The four buttons end the row's second
    line, blue while on. One pane of a column has the column's height; an empty column gives its width to the other; none shown leaves the row alone.
    Three dividers are dragged (between the columns, and inside each column that holds two); a double click gives the usual share. EVERY PANE HAS A
    DETACH BUTTON IN ITS HEAD'S RIGHT CORNER, after the pane's own buttons. There is one Terminal button: the pane holds the Virtual chip's terminal
    while a Virtual run lives, the real board's otherwise. The app opens a pane by itself only for a compile that failed (Messages), and puts away only
    what it opened itself. A new pane gets a home in one of the two columns and a button in the row - no tabs, no Details.
27. ONE BUTTON WHERE TWO FACES NEVER SHOW TOGETHER (Chip, 28 Dec 2026, of Pause and Continue: "they could become one button with a changing face. The
    button should be sized for the longer word ... so it can change faces without moving anything to its right"). The button is as wide as its longest
    face on every chip; its key is the same for every face (F5).
28. THE THREE CHIPS ARE LAID OUT ALIKE WHILE DEBUGGING (Chip, 28 Dec 2026, of the real P1: "Build it"): the buttons in the control row, the stopped cog's
    state in the column beside the code, the pins in the Pins pane, the Terminal in the Terminal pane. A side has no bar of its own: what only one
    side has (End debugging, Auto-continue; Clock, Speed) stands in the row with the rest, in the left group - Values is at the right edge on every
    chip and nothing moves when its cog chips come. WHAT BELONGS TO THE SERIAL PORT IS THE PORT BUTTON'S MENU on the top line, not a bar.
29. WHAT THE APP ASKS OF A REAL CHIP BY ITSELF TAKES NO TURN FROM ANYTHING ELSE ON ITS WIRE. A reading that repeats (the real P1's pins, ten times a
    second while the Pins pane is open) is asked only when nothing else waits or is out, counts as no "ask" to anything that waits for quiet, and
    slows down while the program prints. Done so, it needs no switch of its own - the pane's button is the switch - and the three chips stay alike.
    (v264 had it as a "Live" tick that started off, because the reading dragged the rest; v265 cured the dragging and took the tick out.) If a
    cost to the chip cannot be removed, THEN it is a switch that starts off.
