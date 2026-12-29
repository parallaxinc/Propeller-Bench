// The P1's digital core (dig.v, unchanged) for Verilator: the testbench (p1tb.cpp) drives the two clocks itself -
// clk_pll at twice clk_cog, one of its rising edges with each of clk_cog's, as tim.tdf makes them - and the pins.
module p1tb (
  input         nres,
  input         clk_cog,
  input         clk_pll,
  input  [31:0] pin_in,
  output [31:0] pin_out,
  output [31:0] pin_dir,
  output  [7:0] cfg
);
  wire [7:0] cog_led;
  dig dig_ (.nres(nres), .cfg(cfg), .clk_cog(clk_cog), .clk_pll(clk_pll), .pin_in(pin_in), .pin_out(pin_out), .pin_dir(pin_dir), .cog_led(cog_led));
endmodule
