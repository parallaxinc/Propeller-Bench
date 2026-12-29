{{
  Encoder_BLDC_1to1.spin  -  Propeller 1

  Reads a quadrature rotary encoder and turns a 2804 gimbal BLDC to the same
  mechanical angle, 1:1.  Open loop: the motor is driven like a 7-pole-pair
  synchronous motor with three sine voltages (through a DRV8313 or similar
  3-input half-bridge driver), so the rotor sits wherever the encoder says.

  Cogs:  Spin (start-up, power ramp)  -  encoder cog  -  motor cog

  Wiring
    ENC_A, ENC_A+1   encoder A and B (adjacent pins, 3.3 V logic, pulled up)
    PIN_U/V/W        DRV8313 IN1/IN2/IN3
    PIN_EN           DRV8313 EN1..EN3 tied together (high = on)

  On the Virtual P1: Run, then drag the dial in the encoder window and watch
  the rotor in the motor window.
}}

{ addon encoder
  A=P0 B=P1
  ppr=600
}

{ addon motor M1
  IN_A=P8 IN_B=P9 IN_C=P10 EN=P11
}

CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000                  ' 80 MHz

  ENC_A    = 0                          ' encoder A pin;  B is ENC_A + 1
  ENC_CPR  = 2400                       ' encoder counts per rev (4 x PPR)

  PIN_U    = 8
  PIN_V    = 9
  PIN_W    = 10
  PIN_EN   = 11

  POLES    = 7                          ' 2804 pole pairs
  DIR      = -1                         ' 1 or -1: motor direction vs encoder
  POWER    = 30                         ' % of supply applied, 0..95 (holding torque / heat)
  PWM_HZ   = 20_000

  SPAN     = 113_512                    ' largest phase value after the clamp (65535 * sqrt 3)

VAR
  long  pos                             ' encoder position, 0..ENC_CPR-1   (encoder cog writes)
  long  drive                           ' PWM scale                        (Spin writes)

PUB main | k, r, top, i

  ' k = POLES * 2^32 / ENC_CPR : encoder counts -> electrical angle, 2^32 = one turn
  k := 0
  r := POLES // ENC_CPR
  repeat 32
    r <<= 1
    k <<= 1
    if r => ENC_CPR
      r -= ENC_CPR
      k++
  if DIR < 0
    k := -k

  e_cpr  := ENC_CPR
  m_k    := k
  m_tick := clkfreq / PWM_HZ

  cognew(@encoder, @pos)
  cognew(@motor, @pos)

  ' ramp the power up over half a second so the rotor eases onto its pole
  top := ((m_tick * (POWER <# 95) / 100) << 17) / SPAN
  repeat i from 1 to 50
    drive := top * i / 50
    waitcnt(clkfreq / 100 + cnt)

  repeat                                ' nothing more to do here
    waitcnt(clkfreq + cnt)

DAT
'------------------------------------------------------------------------------
' Encoder cog: 4x quadrature decode, position kept 0..CPR-1, written to PAR
'------------------------------------------------------------------------------
              org       0
encoder       mov       e_old, ina
              shr       e_old, #ENC_A
              and       e_old, #3

:loop         mov       e_new, ina
              shr       e_new, #ENC_A
              and       e_new, #3
              cmp       e_new, e_old    wz
        if_z  jmp       #:loop                  ' no change

              mov       e_t, e_new              ' direction = old.bit0 ^ new.bit1
              shr       e_t, #1
              xor       e_t, e_old
              test      e_t, #1         wc
              mov       e_old, e_new
              sumc      e_pos, #1               ' C: down, NC: up

              cmps      e_pos, #0       wc      ' wrap into 0..CPR-1
        if_c  add       e_pos, e_cpr
              cmps      e_pos, e_cpr    wc
        if_nc sub       e_pos, e_cpr

              wrlong    e_pos, par
              jmp       #:loop

e_cpr         long      0                       ' set by Spin
e_pos         long      0
e_old         res       1
e_new         res       1
e_t           res       1

              fit       496

DAT
'------------------------------------------------------------------------------
' Motor cog: every PWM period, position -> electrical angle -> three sines.
' The lowest phase is held at 0 V and the other two get the difference, so
' only two PWM pulses are needed: CTRA and CTRB make them (NCO one-shots),
' steered to whichever two pins need them.
'------------------------------------------------------------------------------
              org       0
motor         mov       outa, m_en
              mov       dira, m_dir
              mov       frqa, #1
              mov       frqb, #1
              mov       m_pwr, par
              add       m_pwr, #4
              mov       m_time, cnt
              add       m_time, m_tick

:loop         waitcnt   m_time, m_tick          ' start of a PWM period
              mov       ctra, m_ca              ' put out the two pulses worked out last period
              mov       phsa, m_na
              mov       ctrb, m_cb
              mov       phsb, m_nb

              rdlong    m_x, par                ' theta = pos * k
              mov       m_y, m_k
              mov       m_th, #0
:mul          shr       m_x, #1         wc,wz
        if_c  add       m_th, m_y
              shl       m_y, #1
        if_nz jmp       #:mul

              mov       sin, m_th               ' three sines, 120 degrees apart
              call      #getsin
              mov       m_u, sin
              add       m_th, m_120
              mov       sin, m_th
              call      #getsin
              mov       m_v, sin
              add       m_th, m_120
              mov       sin, m_th
              call      #getsin
              mov       m_w, sin

              mov       m_x, m_u                ' subtract the lowest: one phase becomes 0
              maxs      m_x, m_v
              maxs      m_x, m_w
              sub       m_u, m_x
              sub       m_v, m_x
              sub       m_w, m_x

              mov       m_ca, m_cu              ' pick the two phases that pulse
              mov       m_a, m_u
              mov       m_cb, m_cw
              mov       m_b, m_w                ' V lowest: U and W
              tjz       m_v, #:scale
              mov       m_cb, m_cv
              mov       m_b, m_v                ' W lowest: U and V
              tjz       m_w, #:scale
              mov       m_ca, m_cw
              mov       m_a, m_w                ' U lowest: W and V

:scale        rdlong    m_p, m_pwr
              mov       m_x, m_a
              call      #scale
              neg       m_na, m_x
              mov       m_x, m_b
              call      #scale
              neg       m_nb, m_x
              jmp       #:loop

' m_x = m_x * m_p >> 17   (phase value -> pulse width in clocks)
scale         mov       m_y, m_p
              mov       m_t, #0
:loop         shr       m_y, #1         wc,wz
        if_c  add       m_t, m_x
              shl       m_x, #1
        if_nz jmp       #:loop
              shr       m_t, #17
              mov       m_x, m_t
scale_ret     ret

' sin = sine of the angle in sin (2^32 = one turn), -65535..+65535, from the ROM table
getsin        shr       sin, #19                ' 13-bit angle
              test      sin, sin_90     wc
              test      sin, sin_180    wz
              negc      sin, sin
              or        sin, sin_table
              shl       sin, #1
              and       sin, sin_addr
              rdword    sin, sin
              negnz     sin, sin
getsin_ret    ret

sin_90        long      $0800
sin_180       long      $1000
sin_table     long      $E000 >> 1
sin_addr      long      $FFFF

m_120         long      $5555_5555              ' 120 degrees
m_en          long      |< PIN_EN
m_dir         long      |< PIN_EN | |< PIN_U | |< PIN_V | |< PIN_W
m_cu          long      %00100 << 26 + PIN_U    ' NCO on each phase pin
m_cv          long      %00100 << 26 + PIN_V
m_cw          long      %00100 << 26 + PIN_W
m_k           long      0                       ' set by Spin
m_tick        long      0                       ' set by Spin
m_ca          long      0
m_cb          long      0
m_na          long      0
m_nb          long      0

m_pwr         res       1
m_time        res       1
m_th          res       1
m_u           res       1
m_v           res       1
m_w           res       1
m_a           res       1
m_b           res       1
m_p           res       1
m_x           res       1
m_y           res       1
m_t           res       1
sin           res       1

              fit       496
