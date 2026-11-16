#include "wt_adpcm.h"
static const int8_t IDX[16] = {-1,-1,-1,-1,2,4,6,8,-1,-1,-1,-1,2,4,6,8};
static const int16_t STEP[89] = {7,8,9,10,11,12,13,14,16,17,19,21,23,25,28,31,34,37,41,45,50,55,60,66,73,80,88,97,107,118,
 130,143,157,173,190,209,230,253,279,307,337,371,408,449,494,544,598,658,724,796,876,963,1060,1166,1282,1411,1552,1707,
 1878,2066,2272,2499,2749,3024,3327,3660,4026,4428,4871,5358,5894,6484,7132,7845,8630,9493,10442,11487,12635,13899,
 15289,16818,18500,20350,22385,24623,27086,29794,32767};
static uint8_t step1(wt_adpcm_t *s, int x) {
  int step = STEP[s->index], diff = x - s->pred, code = 0;
  if (diff < 0) { code = 8; diff = -diff; }
  int dq = step >> 3;
  if (diff >= step) { code |= 4; diff -= step; dq += step; }
  if (diff >= step >> 1) { code |= 2; diff -= step >> 1; dq += step >> 1; }
  if (diff >= step >> 2) { code |= 1; dq += step >> 2; }
  int p = s->pred + ((code & 8) ? -dq : dq);
  s->pred = p > 32767 ? 32767 : p < -32768 ? -32768 : p;
  int i = s->index + IDX[code]; s->index = i < 0 ? 0 : i > 88 ? 88 : i;
  return (uint8_t)code;
}
static int16_t dec1(wt_adpcm_t *s, uint8_t code) {
  int step = STEP[s->index], dq = step >> 3;
  if (code & 4) dq += step;
  if (code & 2) dq += step >> 1;
  if (code & 1) dq += step >> 2;
  int p = s->pred + ((code & 8) ? -dq : dq);
  s->pred = p > 32767 ? 32767 : p < -32768 ? -32768 : p;
  int i = s->index + IDX[code]; s->index = i < 0 ? 0 : i > 88 ? 88 : i;
  return s->pred;
}
void wt_adpcm_encode(wt_adpcm_t *st, const int16_t *pcm, int n, uint8_t *out) {
  for (int i = 0; i < n; i += 2) {
    /* two statements on purpose: in one expression the compiler may encode the second sample first */
    uint8_t lo = step1(st, pcm[i]);
    uint8_t hi = step1(st, pcm[i + 1]);
    out[i / 2] = (uint8_t)(lo | hi << 4);
  }
}
void wt_adpcm_decode(wt_adpcm_t *st, const uint8_t *in, int n, int16_t *pcm) {
  for (int i = 0; i < n; i += 2) { pcm[i] = dec1(st, in[i / 2] & 15); pcm[i + 1] = dec1(st, in[i / 2] >> 4); }
}
