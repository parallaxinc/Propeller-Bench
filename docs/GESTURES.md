# Propeller Bench: what each gesture does, on each kind of thing

Lane 1's inventory (24 Dec 2026, v261-pre1; the lanes' own rows of stage 1, v261-pre2, are at the end), for rule C of STYLE-GUIDE section 11: ONE GESTURE MEANS ONE THING,
EVERYWHERE. No one lane can see this, because the kinds of thing are spread over all of them.
HOW IT WAS MADE: a script pressed each kind of thing on the built page with a program paused on four cogs (both
Virtual chips), by click, double click, right click, middle click and wheel, and recorded what changed; the rest is
read from the code. NOT COVERED YET: the breadboard, the Scope and Logic analyzer, the add-ons, the dialogs, the
real P1's bar. EACH LANE ADDS ITS OWN WINDOWS' ROWS to the table in its report, in this same form.

## The standard (what a hand expects)

| gesture       | means                                                                                        |
|---------------|----------------------------------------------------------------------------------------------|
| click         | choose it, go to it, or flip it. Never opens an edit of a value shown for reading             |
| double click  | open it for change                                                                            |
| right click   | the menu of the thing under the pointer. NEVER the browser's own menu over the app's own parts |
| middle click  | close it, where a thing can be closed (a tab); nothing elsewhere                              |
| wheel         | move through what is under the pointer: a list or table scrolls (a memory table by a page),  |
|               | a number field or a drop-down steps its value                                                 |
| drag          | a title bar moves its window; a divider resizes; a tab reorders                               |
| Esc / a press elsewhere | leave, writing nothing                                                              |
| Enter / Tab   | accept / accept and go on to the next                                                         |

A GRID OF CELLS MADE TO BE TYPED INTO (a Memory window, an array's pane) is the one exception to "double click
opens": there a press puts the box on the cell, as in a spreadsheet or a hex editor, because the grid's whole use is
typing. A value shown FOR READING (a box over the code, a row of the debugger's panel) opens on a double click.

## What the app does today

| thing | click | double click | right click | wheel | size | lane |
|---|---|---|---|---|---|---|
| a value's box over the code | flips hex / decimal | opens the field | the name's menu | scrolls the code | 15 px high | 2 |
| an array's box over the code | opens / shuts its pane | (nothing more) | the name's menu | scrolls the code | 15 px high | 2 |
| an array pane's cell | a press opens the field | - | - | - | | 2 |
| a word in the code | puts the caret | selects the word | in a run: the name's menu; else the browser's menu | scrolls | | 2 |
| the gutter beside a line | sets / clears a breakpoint | (sets and clears) | the breakpoint's condition | scrolls | | 2 |
| debugger panel: a value that can be set (P1 Spin panel) | A PRESS OPENS THE FIELD | - | THE BROWSER'S MENU | the panel scrolls | 89 x 16 | 3 |
| debugger panel: a value, a name, a line of code | nothing (a hover) | nothing | THE BROWSER'S MENU | scrolls the panel | 16 px rows | 3 |
| debugger panel: a cog's chip | shows that cog | - | THE BROWSER'S MENU | - | 21 x 18 | 3 |
| call path: a method | goes to that call | - | THE BROWSER'S MENU | - | 50 x 21 | 3 |
| call path: a method's line number | NOTHING SEEN, though the pointer is a hand | - | THE BROWSER'S MENU | - | 14 x 14 | 3 |
| app map: a method's or an object's row | goes to it in the code | - | THE BROWSER'S MENU | scrolls the list | 209 x 21 | 3 |
| a divider | (drag) | puts the usual size back | THE BROWSER'S MENU | - | 6 px | 3 |
| Memory window: a cell | A PRESS OPENS THE BOX (a grid: as meant) | - | THE BROWSER'S MENU | a page | 18 px rows | 4 |
| Memory window: an address, the title bar | nothing | nothing | THE BROWSER'S MENU | a page | | 4 |
| a chip window's cog or pin field | type in it | - | the browser's field menu (right for a field) | steps the cog / the pin | 44 x 20 | 4 |
| Pin map: a pin | nothing (a hover) | nothing | THE BROWSER'S MENU | - | 77 x 38 | 4 |
| the pin strip: a pin | flips the pin's input level | (flips twice) | the pin's analog source box | - | | 4 |
| a window's title bar | (drag moves it) | nothing | THE BROWSER'S MENU | - | | 4 |
| a window's close, detach, dock, "?" marks | does it | - | not tried | - | 18..25 x 18..20 | 4 |
| a tab | shows the file | makes it the top file | the tab's menu | - | 29 px high | 6 |
| a tab: middle click | closes it | | | | | 6 |
| a tab's close mark | closes it | | | | 16 x 16 | 6 |
| a menu's entry | does it | - | not tried | - | 23 px rows | 6 |

## Where the app breaks the standard

1. THE BROWSER'S OWN MENU (Back, Reload, Save as, Inspect) comes up on a right click almost everywhere outside the
   code: the debugger panel, the cog chips, the call path, the app map, the Memory window and the Pin map (cells,
   addresses, title bars), the dividers - every one of those was seen; the other chip windows and the menus were
   not tried and are surely the same. It is not the app's, it offers to reload the page (which ends the run), and it teaches that right click
   is useless outside the editor. THE CURE, IN TWO STEPS:
   a. Everywhere on the app's own parts: no browser menu (one capturing contextmenu handler on the page that lets it
      through only over a text field, selected text, or a link). LANE 6 (src/app.js) - it is one place.
   b. Where the thing under the pointer is a VALUE or an ADDRESS, the right click gives the same menu a value's box
      over the code gives (Change its value..., Show in Memory, Copy its address): the debugger panel's values
      (LANE 3), a Memory window's cell and address, a Pin map's pin, a register row of any chip window (LANE 4).
      values.js nameMenu is the menu to share: LANE 2 makes it callable (window.spin2values.menu(what, x, y)).
2. A VALUE SHOWN FOR READING OPENS ON A PRESS IN ONE PLACE AND A DOUBLE CLICK IN ANOTHER. The box over the code:
   double click (his word, 24 Dec). The same variable's row in the debugger's panel: a single press. So a stray
   click in the panel opens an edit box. FOR CHIP TO DECIDE (see the questions); lanes do not change it yet.
3. A CLICK ON A VALUE FLIPS HEX / DECIMAL over the code, and does nothing on the same value in the panel, in a chip
   window's register row or in a Pin map. FOR CHIP TO DECIDE, with 2.
4. THE CALL PATH'S LINE NUMBER has the hand pointer and its own little target (14 x 14) inside the method's button,
   and a click on it showed no change. LANE 3: either it does something a hover says, or it is not a target.
5. TARGETS UNDER 20 PX (rule B) seen on the way - lane 7's survey will have them all: the call path's line number
   14 x 14, a tab's close mark 16 x 16, a window's detach mark 18 x 20, its close mark 25 x 18, a cog's chip 21 x 18,
   the Memory window's cog arrows 22 x 18, the run bar's buttons 19 high, a value's box over the code 15 high.
6. THE WHEEL over the debugger panel's cog chips, the call path and the tabs does nothing. Over a row of chips or
   tabs a wheel could step to the next one, as it steps a cog field - or do nothing everywhere. Small; lane 3 / 6.

## Questions for Chip (rule C needs his word on these three)

ANSWERED 24 Dec 2026, 20:58: "Q1:agreed, Q2:agreed, Q3:agreed". So: Q1 the panel's values open on a double click and
a click flips hex / decimal (lane 3); Q2 the grids keep the single press; Q3 no browser menu on the app (lane 6) and
the value's menu on every value and address (lanes 3, 4), with the code's own menu outside a run (lane 2). It is
in STYLE-GUIDE section 11, rule C.

Q1. In the debugger's panel, should a value open for change on a DOUBLE click, as its box over the code does, with a
    single click flipping hex / decimal there too? (Today: a single press opens it. My reading: yes - the panel's
    values are shown for reading, like the boxes.)
Q2. A Memory window's cells and an array pane's cells: keep the single press that puts the box on the cell (a grid
    made for typing, like a hex editor)? (My reading: keep.)
Q3. Right click outside the code: no browser menu anywhere on the app, and on any value or address the same menu as
    over the code (Change its value, Show in Memory, Copy its address)? (My reading: yes to both.)

## The lanes' own rows, as the app is in v261-pre2 (stage 1)

These take the place of the rows above for the same things. Lanes 3 and 4 have not handed in theirs yet.

### Lane 2: the editor and Values
| thing | click | double click | right click | wheel | size | lane |
|---|---|---|---|---|---|---|
| a value's box over the code | flips hex / decimal (after 260 ms) | opens the field | the name's menu | scrolls the code | target 20 px high (drawn 15) | 2 |
| an array's box: its [N] | opens / shuts its pane | opens it | the name's menu | scrolls the code | 20 px high | 2 |
| an array pane's cell or row | a press opens the field (a grid) | - | THE BROWSER'S MENU | a page (Shift: two rows) | 20 px rows | 2 |
| an array pane's head | (drag moves it); a press brings it to the front | nothing | THE BROWSER'S MENU | - | | 2 |
| the name menu's entry | does it | - | nothing | - | 25 px rows | 2 |
| a cog's chip by Values | hides / shows that cog's values | (twice) | THE BROWSER'S MENU | - | target 19 x 21 | 2 |
| a word in the code | puts the caret | selects the word | in a run: the name's menu; else THE BROWSER'S MENU | scrolls | | 2 |
| the gutter beside a line | flips the breakpoint (Shift: a watch mark) | flips it twice | the breakpoint's cogs and rule | scrolls | 44 x 23 | 2 |
| the breakpoint menu's cog chip | that cog on / off | (twice) | THE BROWSER'S MENU | - | 20 x 21 | 2 |
| a row of the completion list | puts the name in | - | nothing | scrolls the list | 21 px rows | 2 |
| the minimap | goes there (drag: moves the view) | - | THE BROWSER'S MENU | scrolls the code | 96 px wide | 2 |
| Styles: a kind's row | opens / shuts it | (twice) | THE BROWSER'S MENU | scrolls the list | 27 px rows | 2 |
| Styles: a slider | sets it | - | THE BROWSER'S MENU | not tried | 20 px high | 2 |
| Find / Replace: a button | does it | - | THE BROWSER'S MENU | - | 22 to 24 px | 2 |
| the diagram tools: a tool or part | takes it in the hand (again: puts it down) | - | THE BROWSER'S MENU | - | 20 px and more | 2 |

The right clicks of lane 2's table are read from the code, not each pressed.

### Lane 6: the top bar, files, boxes and help
| thing | click | double click | right click | wheel | size | lane |
|---|---|---|---|---|---|---|
| a menu's button (File...) | opens / shuts its menu | (opens, shuts) | the browser's menu | - | 52 x 24 | 6 |
| a menu's entry | does it; a switch flips and shuts; A- / A+ keep the menu | - | the browser's menu | - | 136..167 x 24 | 6 |
| a tab | shows the file | makes it the top file | the tab's menu | nothing | 29 high | 6 |
| a tab: middle click | closes it (asks if changed) | | | | | 6 |
| a tab's close mark | closes it (asks if changed) | - | the tab's menu (was: CLOSED THE FILE) | - | 20 x 20 (was 16) | 6 |
| a tab: drag | reorders; Esc leaves it | | | | | 6 |
| the + after the tabs | a new file | - | the browser's menu | - | 29 x 29 | 6 |
| the captions VIRTUAL, REAL | shows / puts away that side | (twice) | the browser's menu | - | 87 x 30, 58 x 30 | 6 |
| the port button | the browser's list of ports | - | the browser's menu | - | 66 x 21 | 6 |
| a box's button | does it and closes the box | - | the browser's menu | - | 27 high | 6 |
| a box's backdrop | leaves the box (Cancel) | - | the browser's menu | - | | 6 |
| a message that goes to a line | goes to the line | (goes) | the browser's menu | scrolls the list | 21 high, the list's width | 6 |
| the status line's Insert / Overwrite | flips it | (twice) | the browser's menu | - | 74 x 21 (was 62 x 15) | 6 |
| Getting Started: a topic | shows it | - | the browser's menu | scrolls the list | 216 x 27 | 6 |
| Getting Started: Show me | rings the control; again: takes the ring away | - | the browser's menu | - | 61 x 21 (was 55 x 15) | 6 |
| Knowledge Base: a result | shows the page | - | the browser's menu | scrolls the list | 306 x 92 | 6 |
| AI Access: a tick's whole label | flips it | - | the browser's menu | scrolls the panel | 350 x 102..136 | 6 |
| the AI change bar's summary | opens what changed | - | the browser's menu | - | 22 high (was 18) | 6 |

### What stage 1 changed against the standard
- A RIGHT CLICK ON A TAB'S CLOSE MARK CLOSED THE FILE: it gives the tab's menu now (lane 6).
- A press of the right or the middle button on a row of the completion list put the name in: no more (lane 2).
- A double click on a Breadboard part opens its properties, as its right click does (lane 5).
- The value's menu is callable from any window (window.spin2values.menu): cure 1b waits on lanes 3 and 4, and on
  Chip's answer to Q3; cure 1a (no browser menu on the app's own parts) is lane 6's, on the same answer.
- NEW QUESTION (lane 2), with Q3: once the browser's menu is gone, a word in the code outside a run has no menu at
  all. The code then wants its own (Cut, Copy, Paste, Select all; in a run the name's three entries over them).
