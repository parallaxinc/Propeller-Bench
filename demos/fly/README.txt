Demo programs for watching the debugger move (the Fly box, on the Virtual panel's step row)

Three levels, small (P2):   Fly_Top.spin2 -> Fly_Mid.spin2 -> Fly_Leaf.spin2
Three levels, real code:    Fly_Parser.spin2 (the top, 556 lines) -> Fly_Ring.spin2 -> Fly_Math.spin2
The same for the P1:        Fly_Parser.spin -> Fly_Ring.spin -> Fly_Math.spin

Open the three files of a set (the top one as TOP), Run, pause, and step with F7 (into), F6 (over),
Shift+F7 (out). A step into another object FLIES between the pages; a step to a far line in the same
file GLIDES there. Untick Fly for a plain jump.
