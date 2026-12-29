# Reproducible cycle count difference in Propeller Bench v233

## Standalone reproducer

Compile HubTimingProbe.spin2 as TOP with PNut-TS 1.55.12, DEBUG enabled,
Spin2 v45. The image configures a 200 MHz system clock. Run the same binary
in Bench v233 and on a P2. The hardware capture used a Prop Plug on COM12,
P2 ROM revision G, and a checksum-confirmed RAM load over 2 Mbaud.

The unchanged binary is HubTimingProbe.spin2.bin, SHA-256
606694d023f955a94271d888f4d5f1f89bc3e8e51a31da6c4b5f8120ef5382bd.
It uses one cog, has no library dependencies, and reads GETCT before and
after each loop. DEBUG output is outside the timed loops.

| Timed loop | Bench v233 cycles | Physical P2 cycles |
| --- | ---: | ---: |
| Aligned LONG store | 51,344 | 51,344 |
| Two BYTEFILL calls | 315,536 | 315,536 |
| Two BYTEMOVE calls | 227,480 | 227,480 |
| Store and copy via LONG addresses at byte offset +3 | 129,168 | 131,208 |

The last loop differs by 2,040 cycles across 256 iterations. The simulator
value repeated exactly on two runs. The hardware value repeated exactly
on three independent RAM loads. All functional checks passed. Separate
read/write/copy loops at offsets 0 through 3, a separate store-then-copy
offset sweep, and a trimmed standalone loop all matched hardware. Keep
the preceding loops and use the provided binary to reproduce the mismatch.
The observed results leave instruction placement and execution context
as possibilities. They do not isolate an individual instruction or
establish that unaligned LONG access is generally timed incorrectly.

## Original J05 workload and worker-local measurements

The original two-worker JSON bounded-array run gave 81,368,376 simulated
cycles and 81,326,896 physical cycles. Five fresh hardware runs reproduced
the same physical count.

The 32-iteration worker-local probes retain the array workload and move
the measurement into the workers. Each test uses the same binary on
both targets. Simulated values repeated exactly twice and physical values
repeated exactly across three RAM loads.

| Timing interval | Bench v233 cycles | Physical P2 cycles |
| --- | ---: | ---: |
| One worker, A's own loop | 25,082,624 | 25,080,320 |
| Two workers, A's own loop | 25,082,624 | 25,080,320 |
| Two workers, B's own loop | 25,999,736 | 25,999,224 |

The worker-local differences remain after excluding the supervisor's
barrier and completion polling. Delta signs vary by workload. The array
workload and standalone probe may have different underlying causes.
