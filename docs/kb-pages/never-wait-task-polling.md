# Never wait: tasks that look at a port only when a character can be there (TASKSPIN, TASKNEXT, POLLCT)

Category: Guides. Aliases: never wait, cooperative polling, task polling, polling by baud rate, baud by baud, due time,
look time, software timer, several serial ports in one cog, multi-port serial, non-blocking serial, non-blocking
receive, serial receive in a task, task turn cost, TASKNEXT cost, POLLCT cost, task switch cost, yield at once,
WAITMS in a task, lost characters.

The existing pages say how Spin2 tasks are started and switched. This page says how to share one cog between several
timed jobs so that no clock is spent waiting, what a task's turn costs, and how far the method goes before characters
are lost. Written 28 Dec 2026 and sent to the P2 Knowledge Base; until it has it, it is here. Section 10 names the
pages to read with each part. THE TWO PROGRAMS ARE ALSO ON guides/never-wait-task-polling-programs.md, each alone and
ready to run with test_program.

The idea is refaQtor's, from the Parallax forum (discussion 178272, "extreme optimization", post 22, 28 Dec 2026), and
he sums it up as "never wait!". Doing the test with POLLCT was Chip Gracey's suggestion. The numbers come from two
programs run for this page in Propeller Bench's simulator and then on a P2. Both are printed whole in sections 8
and 9, each was compiled and run exactly as printed, and the chip and the simulator gave the same figures, digit for
digit, in every one of the 35 runs.

## How to read the evidence tags

- [DOC]: Parallax's documentation, as the named knowledge base page already carries it.
- [SILICON]: measured on a P2 Edge and already in guides/silicon-findings-smart-pins.md.
- [SIM]: run for this page on Propeller Bench's virtual P2 (the v263-pre5 tree; PNut-TS, 200 MHz, DEBUG on, the one
  DEBUG line after the measurement), 28 Dec 2026.
- [CHIP]: the same program, loaded into the RAM of a P2 of Chip Gracey's with DEBUG by Propeller Bench v264-pre4,
  28 Dec 2026. Every figure tagged [SIM] [CHIP] came out the same on both: the turn counts, the looks, the lateness,
  the characters lost and the run's length in clocks.
- [COUNTED]: arithmetic on the lines above.
- [POST]: what refaQtor's post says.

## 1. The idea

Spin2 tasks are cooperative: a cog runs one task until that task calls TASKNEXT, and only then the next one [DOC]
p2an005. So whatever one task waits for, every other task in the cog waits for too. WAITMS, WAITUS, WAITCT and a
REPEAT UNTIL loop with no TASKNEXT inside it all hold the whole cog.

The method turns that round [POST]:

- No task ever waits. Each task knows the clock count at which it is next needed.
- When its turn comes it asks whether that time has come. Not yet: TASKNEXT at once, and nothing else.
- For a serial port the time is not a guess. The baud rate was set by the program, so the program knows how often a
  character can arrive, port by port.
- So there is one task for each baud rate, and it looks at its ports when a character can be there and never sooner.

Every clock that a waiting loop would have burned goes to the other tasks. POLLCT(due) is the question "has that time
come?" in one step, and it is the cheapest way to ask it from Spin2 (section 4).

## 2. Where the look time comes from

A character is FRAME bit times long (10 for start, 8 data and stop), so at a system clock of clkfreq:

    character time = clkfreq / baud * FRAME   clocks

| Baud | Bit, clocks at 200 MHz | Character, clocks | Character, time |
|---|---|---|---|
| 9,600 | 20,833 | 208,330 | 1.04 ms |
| 115,200 | 1,736 | 17,360 | 86.8 us |
| 230,400 | 868 | 8,680 | 43.4 us |
| 460,800 | 434 | 4,340 | 21.7 us |
| 921,600 | 217 | 2,170 | 10.9 us |

Three facts fix the rule:

- The async receive smart pin holds one word. A word that arrives before the last was read replaces it [SILICON],
  the finding "Async receive: a word arriving before the last was read replaces it".
- So when a sender sends back to back, a received word can be read for one character time and no longer [COUNTED].
- A sender cannot deliver more than one character in a character time, so looking more often finds nothing more
  [COUNTED]; section 5 shows what the extra looks cost.

THE RULE: the time between two looks at a port must stay under one character time.

A task cannot look exactly on time, because it gets its turn only when the others give it up. Let P be the planned
time between looks and L the latest a look ever comes after its planned time. Two looks are then never more than
P + L apart [COUNTED], so:

    P + L < one character time

- Once in a character time exactly is the limit, not the setting: it leaves no room for L.
- The program in section 8 plans P as 75 percent of a character time (its constant SHARE).
- A look can only happen on the task's turn, so L can be as long as one round of the other tasks.
- L is not looked up, it is measured. The program keeps the worst it saw for each task and prints it.

## 3. The pattern

The receiver of section 8 without its second port and its report line:

    PRI receiver(baud, pin) | period, due, b
      period := clkfreq / baud * 10 * 75 / 100      ' P: less than a character time
      due := getct()
      repeat
        repeat until pollct(due)                    ' not my time yet:
          tasknext()                                '   give the turn away AT ONCE
        due += period                               ' the next time a character can need me
        if pollct(due)                              ' a whole period behind: start again from now
          due := getct() + period
        if pinread(pin)                             ' a character is waiting
          b := rdpin(pin) >> 24
          ' ... use b, briefly ...
        tasknext()

- POLLCT(due) is TRUE once the counter has passed due, and it handles the counter's wrap [DOC] pollct.yaml. It does
  in one step what GETCT, a subtract and a compare do in three, and section 4 has what that saves.
- POLLCT takes any value, so every task has a due time of its own and a cog can hold as many as it has tasks.
- due += period, not due := getct() + period. The schedule is kept from the plan, so being late once is not carried
  into every later look, and P + L holds as the bound.
- The two lines after it are the way back when a task has been kept out for a whole period or more: it starts a
  fresh schedule and does not run a string of looks to catch up.
- Whatever is done with b is part of this task's turn, and so part of every other task's L. Store it and yield.
- A task that serves several ports of one baud rate keeps one due time and looks at each port in the same turn.
- The ports are opened before the tasks are started, so that no task's first turn is a long one.

## 4. What a turn costs

The task pages and pollct.yaml say "clock count: not documented". Measured with the program in section 9: 2, 6 and 10
tasks take turns for 20,000,000 clocks and the rounds are counted, so the difference between two runs is the cost of
the tasks that were added [SIM] [CHIP].

| A task whose loop is | Clocks a turn | Rounds in 20,000,000 clocks with 2, 6, 10 tasks |
|---|---|---|
| TASKNEXT and nothing else | 128 | 45,455 / 21,009 / 13,662 |
| REPEAT UNTIL POLLCT(due) with the TASKNEXT inside it | 208 | 38,462 / 14,793 / 9,158 |
| IF POLLCT(due), then TASKNEXT | 216 | 37,879 / 14,368 / 8,866 |
| a count, TASKNEXT | 240 to 242 | 35,715 / 13,158 / 8,039 |
| IF GETCT() - due >= 0, then TASKNEXT | 280 | 33,784 / 11,683 / 7,063 |
| the POLLCT1 instruction in in-line PASM, then TASKNEXT | 464 | 25,774 / 7,599 / 4,457 |

- The test itself, over the bare TASKNEXT: 80 clocks as REPEAT UNTIL POLLCT, 152 as GETCT, subtract and compare
  [COUNTED]. POLLCT nearly halves it.
- So a task that is not yet due costs the others 208 clocks: 1.04 us at 200 MHz [COUNTED]. Ten idle port tasks add
  2,080 clocks, 10.4 us, to every sibling's L. That is the price of "IMMEDIATELY tasknext()" [POST].
- The Spin2 method POLLCT and the PASM instructions POLLCT1, 2 and 3 are different things (Chip Gracey, 28 Dec
  2026). The method is given a value and says whether the counter has passed it. An instruction reads and clears
  one of the cog's three counter event flags, which is set when the counter passes the value that ADDCT1, 2 or 3
  last set [DOC] pollct1.yaml. So the method serves any number of due times, and an instruction serves one of three.
- The instruction is 2 clocks in PASM [DOC] pollct1.yaml, but reached from Spin2 through in-line PASM it makes the
  dearest turn here. Its place is a PASM program, where ADDCT1 also does the due += period in the same step.
- The first task, main, alone: 312 clocks a round (its GETCT test, a count and a TASKNEXT that comes straight back);
  64,103 rounds [SIM] [CHIP].
- These figures move by 8 clocks with where the code falls: an earlier arrangement of the same loops gave 216 and
  224 for the two POLLCT forms and 244 to 248 for the count [SIM] only.
- They are Spin2 interpreter costs in clocks, so they scale with the clock frequency in time, not in clocks.

## 5. What it buys

The program in section 8: three receivers and a worker in one cog. Two ports at 115,200 baud share one task, one port
at 9,600 has its own, a worker task counts its passes, and main watches for the end. Three other cogs send 500, 500
and 40 characters back to back, P0 to P1, P4 to P5 and P6 to P7. 200 MHz [SIM] [CHIP].

| | MODE 0: look when due, POLLCT | MODE 3: the same with GETCT | MODE 1: look on every turn | MODE 2: as 0, the worker waits 1 ms a pass |
|---|---|---|---|---|
| Characters received | 500, 500, 40 | 500, 500, 40 | 500, 500, 40 | 43, 43, 40 |
| Breaks in the senders' count | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 43, 43, 0 |
| Looks at each port | 718, 718, 60 | 718, 718, 60 | 3,134, 3,134, 3,134 | 46, 46, 46 |
| Latest look, clocks: fast task, slow task | 980, 931 | 1,172, 1,173 | (every turn is a look) | 193,108, 198,268 |
| Worker passes | 8,071 | 6,234 | 3,134 | 46 |
| Average round, clocks | 1,157 | 1,498 | 2,981 | 201,319 |
| Clocks from start to the last character | 9,339,216 | 9,337,960 | 9,342,240 | 9,260,656 |

- MODE 0 against MODE 1: the same characters with 1,496 looks in place of 9,402, and the worker gets 2.58 times
  the passes [COUNTED].
- MODE 0 against MODE 3: POLLCT in place of GETCT, subtract and compare gives the worker 29 percent more passes and
  brings the latest look down from 1,172 clocks to 980 [COUNTED].
- The rule holds with room in MODE 0: P = 13,020, L = 980, P + L = 14,000, under the 17,360 of a character
  [COUNTED].
- The slow port shows the method best: 60 looks for 40 characters in MODE 0, 3,134 in MODE 1.
- MODE 2: one WAITMS(1) in one sibling and each fast port loses 457 of its 500 characters. Every character that did
  arrive was out of sequence.
- The slow port lost nothing in MODE 2 only because a round, and so the time between its looks, was about 201,300
  clocks and its character is 208,330: about 3 percent from losing too [COUNTED].

## 6. How far it goes

The same program with the fast pair at higher rates [SIM] [CHIP]; P + L [COUNTED]. L is the fast task's.

| Fast baud | Character, clocks | How it looks | P | L | P + L | Sent to each | Lost on each | Worker passes |
|---|---|---|---|---|---|---|---|---|
| 115,200 | 17,360 | POLLCT, SHARE 50 | 8,680 | 976 | 9,656 | 500 | 0, 0 | 7,363 |
| 115,200 | 17,360 | POLLCT, SHARE 75 | 13,020 | 980 | 14,000 | 500 | 0, 0 | 8,071 |
| 115,200 | 17,360 | POLLCT, SHARE 90 | 15,624 | 976 | 16,600 | 500 | 0, 0 | 8,307 |
| 115,200 | 17,360 | every turn | a round: 2,981 | | | 500 | 0, 0 | 3,134 |
| 230,400 | 8,680 | POLLCT, SHARE 75 | 6,510 | 980 | 7,490 | 1,000 | 0, 0 | 6,092 |
| 230,400 | 8,680 | POLLCT, SHARE 50 | 4,340 | 2,604 | 6,944 | 1,000 | 0, 0 | 4,714 |
| 230,400 | 8,680 | GETCT, SHARE 75 | 6,510 | 1,218 | 7,728 | 1,000 | 0, 0 | 4,613 |
| 230,400 | 8,680 | every turn | a round: 3,199 | | | 1,000 | 0, 0 | 2,923 |
| 460,800 | 4,340 | POLLCT, SHARE 75 | 3,255 | 5,127 | 8,382, over | 2,000 | 5, 9 | 2,732 |
| 460,800 | 4,340 | POLLCT, SHARE 50 | 2,170 | 4,716 | 6,886, over | 2,000 | 23, 3 | 2,561 |
| 460,800 | 4,340 | GETCT, SHARE 75 | 3,255 | 5,708 | 8,963, over | 2,000 | 30, 20 | 2,294 |
| 460,800 | 4,340 | every turn | a round: 3,748 | | | 2,000 | 0, 0 | 2,496 |
| 921,600 | 2,170 | POLLCT, SHARE 75 | 1,627 | 4,405 | 6,032, over | 4,000 | 1,880, 1,881 | 2,366 |

- 115,200 and 230,400: inside the rule with real room at SHARE 75 (3,360 and 1,190 clocks to spare).
- At SHARE 75, L is about 1,000 clocks at both rates: a round of the other three tasks.
- POLLCT is worth more as the rate rises: 29 percent more worker passes at 115,200, 32 percent at 230,400.
- 230,400 with SHARE 50 is still inside the rule, but L rose to 2,604. Why was not run down.
- 460,800: the schedule loses characters whatever P is. A round with every task busy is 3,748 clocks, most of a
  character, and since L can be a whole round, no P fits.
- Looking on every turn lost nothing at 460,800 in 2,000 characters, because then the time between looks is just
  the round. That is the ceiling, not a design point: 14 percent of room, and nothing left over for the worker.
- So the schedule pays while a character is several rounds long: 2.58 times the worker passes at 115,200 (a
  character is 5.8 busy rounds), 2.08 times at 230,400 (2.7 rounds), nothing at 460,800 (1.2 rounds) [COUNTED].
- 921,600 loses nearly half of everything.
- Past the ceiling the port needs something quicker than a Spin2 task: a cog of its own, or a PASM receiver.

## 7. The rules

1. No task waits. No WAITMS, WAITUS or WAITCT, and no REPEAT UNTIL loop without a TASKNEXT in it.
2. Each timed task keeps the time it is next needed and asks first: REPEAT UNTIL POLLCT(due), with TASKNEXT inside.
3. Take the time from the device. For a serial port it is the character time, clkfreq / baud * FRAME.
4. Plan the looks closer than that by the worst lateness: P + L under one character time. Start at 75 percent.
5. Keep the schedule with due += period.
6. One task for each baud rate, not for each port.
7. Keep every turn short. Its length is the others' lateness. A long job is cut into pieces with TASKNEXT between
   them, or it goes to another cog.
8. Measure L in the running program and print it. Section 6 is what the check looks like.
9. A character has to be a few busy rounds long. Where it is not, the port does not belong in a Spin2 task.

## 8. The program

Runs as it stands in Propeller Bench (test_program with debug on; 60,000,000 clocks were allowed, and it ends well
inside that) and on a board. No wiring: each receiver listens to the pin below it. MODE, FAST, NFAST and SHARE are
the constants that were changed for the tables above (NFAST 1,000, 2,000 and 4,000 with the higher rates). In MODE 0
as printed it ends with:

    Cog0  MODE = 0, @got = 500 500 40, @gaps = 0 0 0, @looks = 718 718 60, @worst = 980 931, worked = 8_071, t1 = 9_339_216

    {Spin2_v47}
    ' Three serial receivers and a worker in ONE cog, and nothing in it ever waits.
    ' Two tasks, one for each baud rate, look at their ports once in SHARE percent of a character
    ' time - never sooner - and give their turn away at once when it is not their time.
    ' A third task does other work with every clock that is left over.
    ' Three sender cogs stand in for the outside world: each sends its bytes back to back,
    ' and each receiver listens to the pin below it, so no wire is needed.
    '   P0 -> P1 and P4 -> P5 at FAST baud, P6 -> P7 at SLOW baud. P2 and P3 are not used.
    ' MODE 0  look when due, the test done by POLLCT (the way of this page)
    ' MODE 1  look on every turn
    ' MODE 2  as 0, but the worker waits 1 ms on every pass before it yields
    ' MODE 3  as 0, but the test is GETCT, subtract and compare
    ' Compile with DEBUG: one line is printed at the end.
    CON
      _clkfreq = 200_000_000
      MODE     = 0
      FAST     = 115_200
      SLOW     = 9_600
      NFAST    = 500                                ' bytes sent to each fast port
      NSLOW    = 40                                 ' bytes sent to the slow port
      FRAME    = 10                                 ' bit times a character: start, 8 data, stop
      SHARE    = 75                                 ' a look every SHARE percent of a character time
    VAR
      long got[3], gaps[3], want[3], looks[3], worst[2], worked, done[3]
      long stackF[64], stackS[64], stackW[64], stackTx[3 * 64]
    PUB main() | t0, t1
      ' the outside world
      cogspin(NEWCOG, sender(0, FAST, NFAST, 0), @stackTx[0])
      cogspin(NEWCOG, sender(4, FAST, NFAST, 1), @stackTx[64])
      cogspin(NEWCOG, sender(6, SLOW, NSLOW, 2), @stackTx[128])
      ' this cog: the ports are opened first, so that no task's first turn is a long one
      rxOpen(1, FAST)
      rxOpen(5, FAST)
      rxOpen(7, SLOW)
      ' three tasks beside main. Both fast ports are served by one task: one task for a baud rate
      case MODE
        0, 2:
          taskspin(NEWTASK, receiver(FAST, 1, 5, 0), @stackF)
          taskspin(NEWTASK, receiver(SLOW, 7, -1, 2), @stackS)
        1:
          taskspin(NEWTASK, everyTurn(1, 5, 0), @stackF)
          taskspin(NEWTASK, everyTurn(7, -1, 2), @stackS)
        3:
          taskspin(NEWTASK, receiverGetct(FAST, 1, 5, 0), @stackF)
          taskspin(NEWTASK, receiverGetct(SLOW, 7, -1, 2), @stackS)
      if MODE == 2
        taskspin(NEWTASK, workerThatWaits(), @stackW)
      else
        taskspin(NEWTASK, worker(), @stackW)
      t0 := getct()
      repeat until done[0] and done[1] and done[2]  ' main is a task too: test, then yield
        tasknext()
      t1 := getct() - t0
      debug(udec(MODE), udec_long_array(@got, 3), udec_long_array(@gaps, 3), udec_long_array(@looks, 3), udec_long_array(@worst, 2), udec(worked), udec(t1))
      repeat

    PRI receiver(baud, pinA, pinB, slot) | period, due
      period := clkfreq / baud * FRAME * SHARE / 100          ' less than a character time: room to be late in
      due := getct()
      repeat
        repeat until pollct(due)                    ' not my time yet:
          tasknext()                                '   give the turn away AT ONCE
        worst[slot >> 1] #>= getct() - due          ' (for the report: the latest a look has come, fast and slow)
        due += period                               ' the next time a character can need me
        if pollct(due)                              ' a whole period behind: start again from now
          due := getct() + period
        rxLook(pinA, slot)
        if pinB >= 0
          rxLook(pinB, slot + 1)
        tasknext()

    PRI receiverGetct(baud, pinA, pinB, slot) | period, due, now       ' MODE 3: the same without POLLCT
      period := clkfreq / baud * FRAME * SHARE / 100
      due := getct()
      repeat
        now := getct()
        if now - due < 0
          tasknext()
          next
        worst[slot >> 1] #>= now - due
        due += period
        if now - due >= 0
          due := now + period
        rxLook(pinA, slot)
        if pinB >= 0
          rxLook(pinB, slot + 1)
        tasknext()

    PRI everyTurn(pinA, pinB, slot)                 ' MODE 1: no schedule, a look on every turn
      repeat
        rxLook(pinA, slot)
        if pinB >= 0
          rxLook(pinB, slot + 1)
        tasknext()

    PRI rxOpen(pin, baud)
      pinstart(pin, P_ASYNC_RX | P_MINUS1_A, (clkfreq / baud) << 16 | 7, 0)     ' listens to the pin below

    PRI rxLook(pin, slot) | b
      looks[slot]++
      if pinread(pin)                               ' a character is waiting
        b := rdpin(pin) >> 24
        if b <> want[slot]                          ' the senders count 0, 1, 2 ... so a lost character shows
          gaps[slot]++
        want[slot] := (b + 1) & $FF
        got[slot]++

    PRI worker()
      repeat
        worked++                                    ' a small piece of other work
        tasknext()

    PRI workerThatWaits()                           ' MODE 2
      repeat
        worked++
        waitms(1)                                   ' THE MISTAKE: nothing else in this cog runs for 1 ms
        tasknext()

    PRI sender(pin, baud, count, slot) | i
      pinstart(pin, P_ASYNC_TX | P_OE, (clkfreq / baud) << 16 | 7, 0)
      waitms(1)                                     ' (its own cog: it may wait) let the receivers open
      repeat i from 0 to count - 1
        wypin(pin, i & $FF)
        repeat until pinread(pin)                   ' the word has moved on: the next one can be written
      waitms(2)                                     ' the last character out
      done[slot] := 1

## 9. The turn-cost program

TASKS = 2, 6 and 10 with KIND = 0 to 5 gave section 4's table; TASKS = 1 gave main alone. With TASKS = 2 and KIND = 0
as printed:

    Cog0  TASKS = 2, KIND = 0, @n = 35_715 35_716

    {Spin2_v47}
    ' What one turn of a cooperative task costs. TASKS tasks (main is the first) take turns for RUN clocks,
    ' then main prints how many turns each had. So
    '   clocks a round = RUN / n[0]
    ' and two runs with different TASKS give the cost of one more task's turn.
    ' Every added task but KIND 0's only tests a time that never comes, so its count stays 0.
    ' KIND 0  count and yield                           KIND 1  yield and nothing else
    ' KIND 2  GETCT, subtract, compare, yield           KIND 3  POLLCT, yield
    ' KIND 4  REPEAT UNTIL POLLCT with the yield in it  KIND 5  the POLLCT1 instruction in in-line PASM, yield
    ' Compile with DEBUG: one line is printed at the end.
    CON
      _clkfreq = 200_000_000
      TASKS    = 2
      KIND     = 0
      RUN      = 20_000_000
      NEVER    = 2_000_000_000                      ' clocks: 10 s at 200 MHz, far past the end of the run
    VAR
      long n[16], stacks[16 * 64]
    PUB main() | i, t0
      if TASKS > 1                                  ' (REPEAT FROM 1 TO 0 would count down and run twice)
        repeat i from 1 to TASKS - 1
          case KIND
            0: taskspin(NEWTASK, countYield(i), @stacks[i * 64])
            1: taskspin(NEWTASK, yieldOnly(), @stacks[i * 64])
            2: taskspin(NEWTASK, getctTest(i), @stacks[i * 64])
            3: taskspin(NEWTASK, pollctTest(i), @stacks[i * 64])
            4: taskspin(NEWTASK, pollctLoop(i), @stacks[i * 64])
            5: taskspin(NEWTASK, pollct1Test(i), @stacks[i * 64])
      t0 := getct()
      repeat until getct() - t0 >= RUN
        n[0]++
        tasknext()
      debug(udec(TASKS), udec(KIND), udec_long_array(@n, TASKS))
      repeat

    PRI countYield(i)
      repeat
        n[i]++
        tasknext()

    PRI yieldOnly()
      repeat
        tasknext()

    PRI getctTest(i) | due
      due := getct() + NEVER
      repeat
        if getct() - due >= 0
          n[i]++
        tasknext()

    PRI pollctTest(i) | due
      due := getct() + NEVER
      repeat
        if pollct(due)
          n[i]++
        tasknext()

    PRI pollctLoop(i) | due
      due := getct() + NEVER
      repeat
        repeat until pollct(due)
          tasknext()
        n[i]++

    PRI pollct1Test(i) | due, r
      due := getct()
      org
            addct1  due, ##NEVER                    ' the cog's CT1 event: when the counter passes due + NEVER
      end
      repeat
        org
            pollct1 wc                              ' has it passed?
            wrc     r
        end
        if r
          n[i]++
        tasknext()

## 10. The pages to read with each part

| Part | Page |
|---|---|
| Sections 1, 7: the rule that no task waits, and what one WAITMS costs | application-notes/p2an005-cooperative-multitasking-tasks.yaml |
| Sections 2, 3: the look time from the baud rate, P + L, due += period, POLLCT as the test | language/spin2/patterns/implementation/spin2_cooperative_tasking.yaml, which has the fixed-rate task (with GETCT); this page adds where the rate comes from, how late a turn may be, and the cheaper test |
| Section 4: clocks a turn | language/spin2/methods/tasknext.yaml, taskspin.yaml and pollct.yaml say "clock count: not documented"; section 4 has the figures, the same in the simulator and on the chip |
| Section 4: POLLCT the method against POLLCT1 the instruction | language/spin2/methods/pollct.yaml. Its lines "underlying_pasm: POLLCT1/2/3" and "2 clocks each" are about the PASM instructions; the method and the instructions are different things (Chip Gracey, 28 Dec 2026) |
| Section 2: a received word can be read for one character time | architecture/smart-pins/smart-pin-11111-async-serial-receive.yaml |
| Sections 5, 6, 8: the worked program and its limits | this page; the program alone is never-wait-serial on guides/never-wait-task-polling-programs.md |
| Section 9 | turn-cost on the same page |

See also: application-notes/p2an006-sizing-cog-task-stacks.yaml (the 64-long stacks here were not sized);
architecture/smart-pins/smart-pin-11110-async-serial-transmit.yaml; guides/silicon-findings-smart-pins.md.

## 11. Not tried yet

- A second chip or board. One P2 was used; its figures matched the simulator's exactly.
- A sender that is not back to back, a sender whose clock is off by a percent or two, and framing errors.
- The transmit side done the same way: a task that writes a character and comes back one character time later in
  place of REPEAT UNTIL PINREAD. It should follow, but it was not run.
- More than two baud rates in one cog, and more than four tasks with real ports.
- Why L rose at 230,400 with SHARE 50 (section 6). The chip shows the same rise.
- Other devices with a known least time between events (a debounced button, a sensor's conversion time, a display
  frame). The reasoning is the same; only serial receive was run.
- A PASM receiver in the same cog for comparison, and the same job with pin events.
- Whether the Spin2 interpreter uses the CT1 event itself, which would rule POLLCT1 out of in-line PASM altogether.
- Other clock frequencies. The clock counts should carry over; the baud rate each one allows will not.

## 12. Where this came from

- refaQtor, Parallax forum, "extreme optimization", discussion 178272, post 22, 28 Dec 2026: the technique, and the
  observation that the baud rate tells the program when each port can next need it.
- Chip Gracey, 28 Dec 2026: POLLCT for the test, and that the Spin2 method is not the PASM instruction.
- P2 Knowledge Base pages named in the text.
- Simulator runs: Propeller Bench's virtual P2 (v263-pre5 tree, PNut-TS), 28 Dec 2026, by Claude (Fable) for Chip
  Gracey.
- Chip runs: Chip Gracey's P2, loaded through Propeller Bench v264-pre4 (RAM, DEBUG), 28 Dec 2026: 19 runs of the
  turn-cost program and 16 of the three-port program, each the same as the simulator's.
