#define KIDFAST
CON
#ifdef KIDFAST
  V = 10
#else
  V = 20
#endif
#ifndef KIDSLOW
  W = 3
#else
  W = 1
#endif
PUB get
  return V + W
PUB twice(x)
  return x * 2 + V
