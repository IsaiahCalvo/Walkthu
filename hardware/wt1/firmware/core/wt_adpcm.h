#pragma once
#include <stdint.h>
typedef struct { int16_t pred; uint8_t index; } wt_adpcm_t;
/* encodes n samples (n even) into n/2 bytes, low nibble first */
void wt_adpcm_encode(wt_adpcm_t *st, const int16_t *pcm, int n, uint8_t *out);
void wt_adpcm_decode(wt_adpcm_t *st, const uint8_t *in, int n, int16_t *pcm);
